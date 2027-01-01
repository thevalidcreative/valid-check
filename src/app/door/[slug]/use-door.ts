"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFail, api } from "@/lib/client";
import { decide, doorStore, hashCode, letIn, withQueue, type Conflict, type Queued } from "@/lib/door-store";
import { ticketCode } from "@/lib/format";
import type { DoorData, DoorGuest, Outcome } from "@/lib/types";

export interface Shown {
  key: string;
  outcome: Outcome;
  guest?: Pick<DoorGuest, "id" | "name" | "ticketType" | "picture">;
  at?: string;
  overCapacity?: boolean;
  /** Decided on this phone, without the server. */
  offline?: boolean;
  /** Offline and not on the saved list: staff may let them in and have it checked later. */
  unknownCode?: string;
}
interface ServerResult { outcome: Outcome; at?: string; overCapacity?: boolean; guest?: Shown["guest"]; clientId?: string }

const REFRESH = 20_000;
const RETRY = 10_000;
const SCAN_TIMEOUT = 4_000;

export function useDoor(slug: string) {
  const [data, setData] = useState<DoorData | null>(null);
  const [savedAt, setSavedAt] = useState(0);
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<Queued[]>([]);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [blocked, setBlocked] = useState<ApiFail | null>(null);
  const [storage, setStorage] = useState(true);
  const live = useRef<DoorData | null>(null);
  const liveAt = useRef(0);
  const syncing = useRef(false);
  const onlineNow = useRef(true);
  /** Counts local changes, so a list requested before one can't overwrite it. */
  const changes = useRef(0);

  const show = useCallback((next: DoorData, at: number) => {
    live.current = next;
    liveAt.current = at;
    setData(next);
    setSavedAt(at);
  }, []);
  const connection = useCallback((up: boolean) => {
    onlineNow.current = up;
    setOnline(up);
  }, []);
  const refused = useCallback((error: unknown) => {
    if (!(error instanceof ApiFail)) return;
    if (error.offline || error.status >= 500) connection(false);
    else {
      connection(true);
      if ([401, 403, 404].includes(error.status)) setBlocked(error);
    }
  }, [connection]);

  const refresh = useCallback(async () => {
    const before = changes.current;
    try {
      const fresh = await api<DoorData>(`/door/${slug}`, { timeout: 15_000 });
      connection(true);
      setBlocked(null);
      if (before !== changes.current) return;
      const at = Date.now();
      const next = withQueue(fresh, await doorStore.queue(slug).catch(() => []));
      show(next, at);
      await doorStore.saveList(slug, { data: next, savedAt: at }).catch(() => setStorage(false));
    } catch (error) {
      refused(error);
    }
  }, [slug, show, connection, refused]);

  const sync = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    try {
      for (;;) {
        const waiting = (await doorStore.queue(slug)).slice(0, 100);
        if (!waiting.length) break;
        const { results } = await api<{ results: ServerResult[] }>(`/door/${slug}/sync`, {
          body: { scans: waiting.map(({ clientId, at, code, registrationId }) => ({ clientId, at, ...(registrationId ? { registrationId } : { code }) })) },
          timeout: 30_000,
        });
        connection(true);
        setBlocked(null);
        for (const r of results) {
          const sent = waiting.find((w) => w.clientId === r.clientId);
          if (!sent) continue;
          // Staff let this person in, but the server had a reason not to: say so once.
          if (!letIn(r.outcome))
            await doorStore.addConflict({ clientId: sent.clientId, slug, name: r.guest?.name ?? sent.name, at: sent.at, outcome: r.outcome, earlier: r.at });
          await doorStore.dequeue(sent.clientId);
        }
        changes.current++;
      }
      setQueue([]);
      setConflicts(await doorStore.conflicts(slug));
    } catch (error) {
      refused(error);
      setQueue(await doorStore.queue(slug).catch(() => []));
    } finally {
      syncing.current = false;
    }
  }, [slug, connection, refused]);

  const catchUp = useCallback(async () => {
    if ((await doorStore.queue(slug).catch(() => [])).length) await sync();
    await refresh();
  }, [slug, sync, refresh]);

  useEffect(() => {
    let over = false;
    void (async () => {
      const [list, q, c] = await Promise.all([doorStore.list(slug), doorStore.queue(slug), doorStore.conflicts(slug)]).catch(() => {
        setStorage(false);
        return [undefined, [] as Queued[], [] as Conflict[]] as const;
      });
      if (over) return;
      if (list && !live.current) show(list.data, list.savedAt);
      setQueue([...q]);
      setConflicts([...c]);
      await catchUp();
    })();
    const up = () => void catchUp();
    const down = () => connection(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    let waited = 0;
    const timer = setInterval(() => {
      waited += RETRY;
      if (document.hidden) return;
      if (!onlineNow.current || waited >= REFRESH) {
        waited = 0;
        void catchUp();
      }
    }, RETRY);
    return () => {
      over = true;
      clearInterval(timer);
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, [slug, show, catchUp, connection]);

  const patch = useCallback((id: string, change: Partial<DoorGuest>) => {
    if (!live.current) return;
    changes.current++;
    const next = { ...live.current, guests: live.current.guests.map((g) => (g.id === id ? { ...g, ...change } : g)) };
    show(next, liveAt.current);
    void doorStore.saveList(slug, { data: next, savedAt: liveAt.current }).catch(() => {});
  }, [slug, show]);

  const keep = useCallback(async (item: Queued) => {
    await doorStore.enqueue(item);
    setQueue(await doorStore.queue(slug));
  }, [slug]);

  /** Admits by ticket or by name. Asks the server first and falls back to the saved list. */
  const admit = useCallback(async (input: { text: string } | { id: string }): Promise<Shown> => {
    const clientId = crypto.randomUUID();
    const at = new Date().toISOString();
    const code = "text" in input ? ticketCode(input.text) : null;
    if ("text" in input && !code) return { key: clientId, outcome: "UNKNOWN" };
    const registrationId = "id" in input ? input.id : undefined;

    if (onlineNow.current) {
      try {
        const r = await api<ServerResult>(`/door/${slug}/scan`, { body: { clientId, at, ...(registrationId ? { registrationId } : { code }) }, timeout: SCAN_TIMEOUT });
        if (r.guest && letIn(r.outcome)) patch(r.guest.id, { inside: true, arrivedAt: r.at ?? at, leftAt: null });
        if (r.guest && r.outcome === "ALREADY_IN") patch(r.guest.id, { inside: true, arrivedAt: r.at ?? at });
        return { key: clientId, ...r };
      } catch (error) {
        refused(error);
        if (!(error instanceof ApiFail) || !(error.offline || error.status >= 500)) throw error;
      }
    }
    // The timed-out request may still arrive. Queueing the same clientId makes that safe.
    const hash = code && (await hashCode(code));
    const guest = live.current?.guests.find((g) => (registrationId ? g.id === registrationId : g.hash === hash));
    const outcome = decide(guest, live.current?.event.allowReentry ?? true);
    if (!guest) return { key: clientId, outcome, offline: true, unknownCode: code ?? undefined };
    if (letIn(outcome)) {
      await keep({ clientId, slug, at, registrationId: guest.id, name: guest.name, told: outcome });
      patch(guest.id, { inside: true, arrivedAt: guest.arrivedAt ?? at, leftAt: null });
    }
    return { key: clientId, outcome, guest, at: outcome === "ALREADY_IN" || outcome === "NO_REENTRY" ? (guest.arrivedAt ?? undefined) : at, offline: true };
  }, [slug, patch, keep, refused]);

  const admitUnknown = useCallback(async (shown: Shown): Promise<Shown> => {
    await keep({ clientId: shown.key, slug, at: new Date().toISOString(), code: shown.unknownCode, name: "Ticket not on this phone's list", told: "ADMITTED" });
    return { key: `${shown.key}-in`, outcome: "ADMITTED", offline: true };
  }, [slug, keep]);

  const act = useCallback(async (id: string, action: "checkout" | "undo") => {
    const waiting = (await doorStore.queue(slug).catch(() => [])).find((q) => q.registrationId === id);
    if (action === "undo" && waiting && !syncing.current) {
      // Not sent yet, so taking it back needs no connection.
      await doorStore.dequeue(waiting.clientId);
      setQueue(await doorStore.queue(slug));
      patch(id, { inside: false, arrivedAt: waiting.told === "REENTRY" ? waiting.at : null });
      return;
    }
    if (waiting) await sync();
    await api(`/door/${slug}/guest/${id}`, { body: { action } });
    if (action === "checkout") patch(id, { inside: false, leftAt: new Date().toISOString() });
    await refresh();
  }, [slug, patch, sync, refresh]);

  const dismiss = useCallback(async (clientId: string) => {
    await doorStore.clearConflict(clientId);
    setConflicts(await doorStore.conflicts(slug));
  }, [slug]);

  return { data, savedAt, online, queue, conflicts, blocked, storage, admit, admitUnknown, act, dismiss, catchUp, refresh };
}
