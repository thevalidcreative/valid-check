"use client";

import { CloudOff, LogOut, RefreshCw, ScanLine, Search, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Look } from "@/components/answer";
import { Camera } from "@/components/camera";
import { PersonForm } from "@/components/person-form";
import { ThemeButton } from "@/components/shell";
import { Button, Dialog, Face, Loading, Note } from "@/components/ui";
import { api, failMessage } from "@/lib/client";
import { doorStore, letIn } from "@/lib/door-store";
import { ticketCode, timeIn } from "@/lib/format";
import type { DoorGuest, Outcome } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDoor, type Shown } from "./use-door";

const WORDS: Record<Outcome, [Look, string]> = {
  ADMITTED: ["go", "Let in"],
  REENTRY: ["go", "Back in"],
  ALREADY_IN: ["signal", "Already in"],
  NO_REENTRY: ["stop", "Used before"],
  WAITLISTED: ["stop", "Waiting list"],
  CANCELLED: ["stop", "Cancelled"],
  UNKNOWN: ["stop", "Not on the list"],
};
const PAINT: Record<Look, string> = { go: "bg-go text-bg", signal: "bg-signal text-on-signal", stop: "bg-stop text-bg" };

let sound: AudioContext | null = null;
/** A rising tone for yes, two low ones for anything else, so staff can keep their eyes on the queue. */
function signal(good: boolean) {
  try {
    navigator.vibrate?.(good ? 80 : [120, 80, 120]);
    sound ??= new AudioContext();
    if (sound.state === "suspended") void sound.resume();
    for (const [i, pitch] of (good ? [660, 990] : [220, 180]).entries()) {
      const tone = sound.createOscillator();
      const volume = sound.createGain();
      const from = sound.currentTime + i * (good ? 0.09 : 0.2);
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.15, from);
      volume.gain.exponentialRampToValueAtTime(0.001, from + 0.16);
      tone.connect(volume).connect(sound.destination);
      tone.start(from);
      tone.stop(from + 0.17);
    }
  } catch {} // Sound is a bonus. Some browsers refuse it until the first tap.
}

const clean = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function Door({ slug }: { slug: string }) {
  const door = useDoor(slug);
  const { data, queue, conflicts, blocked, online } = door;
  const [tab, setTab] = useState<"scan" | "search" | "walkin">("scan");
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const turn = useRef(0);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const kept = (e: MessageEvent) => { if (e.data?.type === "kept") setOfflineReady(true); };
    navigator.serviceWorker.addEventListener("message", kept);
    void (async () => {
      await navigator.serviceWorker.register("/sw.js");
      const { active } = await navigator.serviceWorker.ready;
      const files = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => u.startsWith(`${location.origin}/_next/static/`));
      active?.postMessage({ type: "keep", urls: [location.origin + location.pathname, ...new Set(files)] });
    })().catch(() => {});
    return () => navigator.serviceWorker.removeEventListener("message", kept);
  }, []);

  // When access ends, the saved names go too, unless scans are still waiting to be sent.
  const ended = !!blocked && !queue.length;
  useEffect(() => { if (ended) void doorStore.forget(slug).catch(() => {}); }, [ended, slug]);

  const present = (result: Shown) => {
    setShown(result);
    signal(letIn(result.outcome));
  };
  const admit = async (input: { text: string } | { id: string }) => {
    const mine = ++turn.current;
    setBusy("admit");
    try {
      const result = await door.admit(input);
      if (mine === turn.current) present(result);
    } catch (error) {
      toast(failMessage(error));
    } finally {
      if (mine === turn.current) setBusy("");
    }
  };
  const act = async (id: string, action: "checkout" | "undo", done: string) => {
    setBusy(action);
    try {
      await door.act(id, action);
      setShown(null);
      toast(done);
    } catch (error) {
      toast(failMessage(error));
    } finally {
      setBusy("");
    }
  };

  // A yes clears itself so the next person can be scanned; anything else waits to be read.
  const clear = useEffectEvent((key: string) => setShown((s) => (s?.key === key ? null : s)));
  useEffect(() => {
    if (!shown || !letIn(shown.outcome)) return;
    const timer = setTimeout(() => clear(shown.key), 5000);
    return () => clearTimeout(timer);
  }, [shown]);

  if (ended) {
    return (
      <main className="wrap grid max-w-lg content-center gap-5 py-16">
        <h1>You don&rsquo;t have access to this door</h1>
        <p className="text-soft">The link may have expired or been turned off. Ask the organiser for a new one. The guest list has been removed from this phone.</p>
        <Link href={`/auth?next=/door/${slug}`} className="btn btn-line justify-self-start">Sign in as an organiser</Link>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="wrap max-w-lg py-16">
        {online ? <Loading label="Loading the guest list" /> : <Note tone="stop" action={<Button onClick={door.catchUp}>Try again</Button>}>This phone has no saved guest list yet. Connect to the internet once to download it.</Note>}
      </main>
    );
  }

  const { event } = data;
  const inside = data.guests.filter((g) => g.inside).length;
  const tabs = [["scan", "Scan", ScanLine], ["search", "Find", Search], ...(data.canWalkIn ? [["walkin", "Walk-in", UserPlus]] : [])] as [typeof tab, string, typeof ScanLine][];

  return (
    <div className="mx-auto flex h-dvh max-w-2xl flex-col">
      <header className="flex items-center gap-2 border-b border-line bg-panel px-4 py-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate !text-lg">{event.title}</h1>
          <p className="num text-sm text-soft">{inside} inside{event.capacity ? ` of ${event.capacity}` : ""}</p>
        </div>
        <Button look="bare" aria-label="Refresh the guest list" onClick={async () => { await door.catchUp(); }}><RefreshCw className="size-5" aria-hidden /></Button>
        <ThemeButton />
        <Button look="bare" aria-label="Leave this door" onClick={() => setLeaving(true)}><LogOut className="size-5" aria-hidden /></Button>
      </header>

      <div role="status" className="empty:hidden">
        {blocked ? <p className="bg-stop-wash px-4 py-2 font-semibold text-stop">Your access has ended. {queue.length} {queue.length === 1 ? "scan hasn't" : "scans haven't"} been sent. Ask the organiser for a new link and open it on this phone.</p>
          : !online ? (
            <p className="flex items-center gap-2 bg-wait-wash px-4 py-2 font-semibold text-wait">
              <CloudOff className="size-5 shrink-0" aria-hidden />
              <span>Offline. Using the list saved at {timeIn(new Date(door.savedAt), event.timezone)}.{queue.length > 0 && ` ${queue.length} to send.`}</span>
            </p>
          ) : queue.length > 0 ? <p className="bg-wait-wash px-4 py-2 font-semibold text-wait">Sending {queue.length} saved {queue.length === 1 ? "scan" : "scans"}</p> : null}
      </div>

      {conflicts.length > 0 && (
        <details open className="max-h-[40dvh] shrink-0 overflow-y-auto border-b border-line bg-panel px-4 py-3">
          <summary className="font-bold">{conflicts.length} offline {conflicts.length === 1 ? "scan needs" : "scans need"} a look</summary>
          <ul className="divide-y divide-line">
            {conflicts.map((c) => (
              <li key={c.clientId} className="flex items-center justify-between gap-3 py-2">
                <span><strong>{c.name}</strong>, let in at {timeIn(c.at, event.timezone)}. {
                  c.outcome === "ALREADY_IN" ? `The same ticket was used at ${c.earlier ? timeIn(c.earlier, event.timezone) : "another door"}.`
                    : c.outcome === "UNKNOWN" ? "That ticket isn't for this event."
                    : c.outcome === "WAITLISTED" ? "They're on the waiting list."
                    : c.outcome === "CANCELLED" ? "Their ticket was cancelled." : "They had already used their ticket."}</span>
                <Button onClick={() => door.dismiss(c.clientId)} aria-label={`Done with ${c.name}`}>Done</Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <main id="main" className="relative min-h-0 flex-1 overflow-y-auto">
        {tab === "scan" && (
          <div className="flex h-full flex-col gap-3 p-4">
            <Camera className="min-h-0 flex-1" onCode={(text) => void admit({ text })} />
            <p className="text-center text-sm text-soft">
              {data.schedule.state === "OPEN" ? "Point the camera at a ticket." : `${data.schedule.message} You can still scan.`}
              {!door.storage ? " This browser can't save scans, so stay online." : offlineReady ? " Ready to work offline." : ""}
            </p>
          </div>
        )}
        {tab === "search" && <Find guests={data.guests} timezone={event.timezone} onPick={(g) => setShown({ key: `view-${g.id}`, outcome: "ADMITTED", guest: g })} onCode={(text) => void admit({ text })} />}
        {tab === "walkin" && (
          <div className="p-4 pb-10">
            <h2 className="mb-4">Add someone at the door</h2>
            {!online && <Note tone="wait" className="mb-4">Walk-ins need a connection. Scanning still works.</Note>}
            <PersonForm
              shared big
              event={event}
              consentLabel="They've read this and agree"
              submitLabel="Add and let in"
              onSubmit={async (values) => {
                const r = await api<{ outcome: Outcome; id: string; name: string }>(`/door/${slug}/walk-in`, { body: values });
                present({ key: crypto.randomUUID(), outcome: r.outcome, guest: { id: r.id, name: r.name, ticketType: event.ticketTypes.find((t) => t.id === values.ticketTypeId)?.name ?? null, picture: null } });
                setTab("scan");
                void door.refresh();
              }}
            />
          </div>
        )}
        {shown && (shown.key.startsWith("view-") ? (
          <GuestSheet
            guest={data.guests.find((g) => g.id === shown.guest!.id)} timezone={event.timezone} canUndo={data.canUndo} busy={busy} onClose={() => setShown(null)}
            onAdmit={(id) => void admit({ id })} onAct={act}
          />
        ) : (
          <Result
            shown={shown} timezone={event.timezone} canUndo={data.canUndo} busy={busy} savedAt={door.savedAt}
            onNext={() => setShown(null)} onAct={act}
            onLetIn={async () => { try { present(await door.admitUnknown(shown)); } catch { toast("This phone couldn't save the scan. Write it down."); } }}
            onFind={() => { setShown(null); setTab("search"); }}
          />
        ))}
      </main>

      <nav aria-label="Door" className="grid auto-cols-fr grid-flow-col border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]">
        {tabs.map(([id, name, Icon]) => (
          <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); setShown(null); }}
            className={cn("grid min-h-16 content-center justify-items-center gap-0.5 border-t-4 border-transparent font-semibold -outline-offset-4", tab === id ? "border-signal" : "text-soft")}>
            <Icon className="size-6" aria-hidden />{name}
          </button>
        ))}
      </nav>

      <Dialog open={leaving} onClose={() => setLeaving(false)} title="Leave this door?" description={queue.length ? `${queue.length} ${queue.length === 1 ? "scan hasn't" : "scans haven't"} been sent yet and will be lost. Connect to the internet first if you can.` : "The guest list is removed from this phone. Open your link again to come back."}>
        <Button look={queue.length ? "stop" : "main"} busy={busy === "leave"} onClick={async () => {
          setBusy("leave");
          try {
            await api(`/door/${slug}`, { method: "DELETE" });
            await doorStore.forget(slug).catch(() => {});
            window.location.replace("/");
          } catch (error) {
            toast(failMessage(error));
            setBusy("");
          }
        }}>{queue.length ? "Leave and lose them" : "Leave"}</Button>
        <Button onClick={() => setLeaving(false)}>Stay</Button>
      </Dialog>
    </div>
  );
}

function Result({ shown, timezone, canUndo, busy, savedAt, onNext, onAct, onLetIn, onFind }: {
  shown: Shown; timezone: string; canUndo: boolean; busy: string; savedAt: number;
  onNext: () => void; onAct: (id: string, action: "checkout" | "undo", done: string) => void; onLetIn: () => void; onFind: () => void;
}) {
  const [look, word] = WORDS[shown.outcome];
  const g = shown.guest;
  const button = "btn btn-big border-current bg-transparent";
  const note =
    shown.outcome === "ALREADY_IN" && shown.at ? `Came in at ${timeIn(shown.at, timezone)}`
    : shown.outcome === "NO_REENTRY" ? "This event doesn't allow re-entry"
    : shown.outcome === "WAITLISTED" ? "They don't have a place yet"
    : shown.outcome === "CANCELLED" ? "This ticket was cancelled"
    : shown.unknownCode ? `Offline, and not in the list saved at ${timeIn(new Date(savedAt), timezone)}. They may have registered since.`
    : shown.outcome === "UNKNOWN" ? "This isn't a ticket for this event"
    : shown.overCapacity ? "You're over capacity"
    : shown.offline ? "Saved on this phone, to be sent later" : "";
  return (
    <div role="alert" data-outcome={shown.outcome} className={cn("absolute inset-0 z-10 flex flex-col overflow-y-auto p-6", PAINT[look])}>
      <div className="my-auto grid gap-4 py-4">
        <p className="sign text-[clamp(3.25rem,17vw,6.5rem)]">{word}</p>
        {g && (
          <div className="flex items-center gap-4">
            {g.picture && <Face name={g.name} picture={g.picture} size="size-20" />}
            <p><span className="block text-3xl font-bold [overflow-wrap:anywhere]">{g.name}</span>{g.ticketType && <span className="text-xl font-semibold">{g.ticketType}</span>}</p>
          </div>
        )}
        {note && <p className="text-xl font-semibold">{note}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-big flex-1 bg-bg text-ink" onClick={onNext}>Next</button>
        {letIn(shown.outcome) && g && canUndo && <button type="button" className={button} disabled={!!busy} onClick={() => onAct(g.id, "undo", `${g.name}: check-in undone`)}>Undo</button>}
        {shown.outcome === "ALREADY_IN" && g && <button type="button" className={button} disabled={!!busy} onClick={() => onAct(g.id, "checkout", `${g.name} checked out`)}>Check out</button>}
        {shown.unknownCode && <button type="button" className={button} onClick={onLetIn}>Let in, check later</button>}
        {shown.outcome === "UNKNOWN" && <button type="button" className={button} onClick={onFind}>Find by name</button>}
      </div>
    </div>
  );
}

function Find({ guests, timezone, onPick, onCode }: { guests: DoorGuest[]; timezone: string; onPick: (g: DoorGuest) => void; onCode: (text: string) => void }) {
  const [text, setText] = useState("");
  const index = useMemo(() => guests.map((g) => ({ g, key: clean(g.name) })).sort((a, b) => a.key.localeCompare(b.key)), [guests]);
  const words = clean(text).split(/\s+/).filter(Boolean);
  const found = index.filter(({ key }) => words.every((w) => key.includes(w)));
  return (
    <div className="grid gap-3 p-4">
      <form role="search" onSubmit={(e) => {
        e.preventDefault();
        // Handheld scanners type the code and press Enter.
        if (!found.length && ticketCode(text)) { onCode(text); setText(""); }
      }}>
        <label className="sr-only" htmlFor="door-search">Guest name</label>
        <input id="door-search" type="search" className="field !min-h-14 !text-lg" placeholder="Guest name" autoComplete="off" autoCapitalize="none" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
      </form>
      {found.length === 0 ? <p className="py-6 text-center text-soft">{guests.length ? "Nobody by that name. Try part of it." : "Nobody has registered yet."}</p> : (
        <ul className="divide-y divide-line">
          {found.slice(0, 60).map(({ g }) => (
            <li key={g.id}>
              <button type="button" onClick={() => onPick(g)} className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
                <Face name={g.name} picture={g.picture} />
                <span className="min-w-0 flex-1"><span className="block truncate text-lg font-semibold">{g.name}</span>{g.ticketType && <span className="text-sm text-soft">{g.ticketType}</span>}</span>
                <State guest={g} timezone={timezone} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {found.length > 60 && <p className="text-center text-sm text-soft">{found.length - 60} more. Type more of the name.</p>}
    </div>
  );
}

function State({ guest: g, timezone }: { guest: DoorGuest; timezone: string }) {
  if (g.status === "WAITLISTED") return <span className="tag tag-wait">Waiting list</span>;
  if (g.status === "CANCELLED") return <span className="tag tag-stop">Cancelled</span>;
  if (g.inside) return <span className="tag tag-go num">In since {timeIn(g.arrivedAt!, timezone)}</span>;
  if (g.leftAt) return <span className="tag num">Left {timeIn(g.leftAt, timezone)}</span>;
  return <span className="tag">Not arrived</span>;
}

function GuestSheet({ guest: g, timezone, canUndo, busy, onClose, onAdmit, onAct }: {
  guest?: DoorGuest; timezone: string; canUndo: boolean; busy: string; onClose: () => void; onAdmit: (id: string) => void;
  onAct: (id: string, action: "checkout" | "undo", done: string) => void;
}) {
  if (!g) return null;
  return (
    <Dialog open onClose={onClose} title={g.name} description={g.ticketType ?? undefined}>
      <div><State guest={g} timezone={timezone} /></div>
      {g.inside ? <Button look="main" big busy={busy === "checkout"} onClick={() => onAct(g.id, "checkout", `${g.name} checked out`)}>Check out</Button>
        : g.status === "CONFIRMED" ? <Button look="main" big busy={busy === "admit"} onClick={() => onAdmit(g.id)}>Let in</Button>
        : <p className="text-soft">Only the organiser can give them a place.</p>}
      {canUndo && g.arrivedAt && <Button busy={busy === "undo"} onClick={() => onAct(g.id, "undo", `${g.name}: last entry undone`)}>Undo {g.inside ? "check-in" : "check-out"}</Button>}
    </Dialog>
  );
}
