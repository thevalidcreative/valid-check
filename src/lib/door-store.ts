import type { DoorData, DoorGuest, Outcome } from "./types";

/** A scan waiting to be sent. Its clientId makes resending harmless. */
export interface Queued { clientId: string; slug: string; at: string; code?: string; registrationId?: string; name: string; told: Outcome }
/** A synced scan where the server disagreed with what this phone had told staff. */
export interface Conflict { clientId: string; slug: string; name: string; at: string; outcome: Outcome; earlier?: string }
export interface SavedList { data: DoorData; savedAt: number }

let opening: Promise<IDBDatabase> | null = null;
const open = () =>
  (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("validcheck-door", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("lists");
      request.result.createObjectStore("queue", { keyPath: "clientId" });
      request.result.createObjectStore("conflicts", { keyPath: "clientId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opening = null; reject(request.error); };
  }));

async function run<T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction(store, mode);
  return new Promise((resolve, reject) => {
    const request = work(tx.objectStore(store));
    // Wait for the commit, not just the request: a scan must survive the phone dying.
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
const mine = <T extends { slug: string; at: string }>(rows: T[], slug: string) => rows.filter((r) => r.slug === slug).sort((a, b) => a.at.localeCompare(b.at));

export const doorStore = {
  list: (slug: string) => run<SavedList | undefined>("lists", "readonly", (s) => s.get(slug)),
  saveList: (slug: string, list: SavedList) => run("lists", "readwrite", (s) => s.put(list, slug)),
  queue: async (slug: string) => mine(await run<Queued[]>("queue", "readonly", (s) => s.getAll()), slug),
  enqueue: (scan: Queued) => run("queue", "readwrite", (s) => s.put(scan)),
  dequeue: (clientId: string) => run("queue", "readwrite", (s) => s.delete(clientId)),
  conflicts: async (slug: string) => mine(await run<Conflict[]>("conflicts", "readonly", (s) => s.getAll()), slug),
  addConflict: (c: Conflict) => run("conflicts", "readwrite", (s) => s.put(c)),
  clearConflict: (clientId: string) => run("conflicts", "readwrite", (s) => s.delete(clientId)),
  /** Removes everything about one event from this device. */
  async forget(slug: string) {
    await run("lists", "readwrite", (s) => s.delete(slug));
    for (const q of await doorStore.queue(slug)) await doorStore.dequeue(q.clientId);
    for (const c of await doorStore.conflicts(slug)) await doorStore.clearConflict(c.clientId);
  },
};

export async function hashCode(code: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The same rules the server applies, for when it can't be asked. */
export function decide(guest: DoorGuest | undefined, allowReentry: boolean): Outcome {
  if (!guest) return "UNKNOWN";
  if (guest.status !== "CONFIRMED") return guest.status;
  if (guest.inside) return "ALREADY_IN";
  if (guest.arrivedAt) return allowReentry ? "REENTRY" : "NO_REENTRY";
  return "ADMITTED";
}
export const letIn = (o: Outcome) => o === "ADMITTED" || o === "REENTRY";

/** A fresh list from the server doesn't know about scans still waiting here. */
export function withQueue(data: DoorData, queue: Queued[]): DoorData {
  const waiting = new Map(queue.filter((q) => letIn(q.told) && q.registrationId).map((q) => [q.registrationId!, q.at]));
  if (!waiting.size) return data;
  return { ...data, guests: data.guests.map((g) => (waiting.has(g.id) && !g.inside ? { ...g, inside: true, arrivedAt: g.arrivedAt ?? waiting.get(g.id)!, leftAt: null } : g)) };
}
