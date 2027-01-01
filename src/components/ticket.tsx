"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, MapPin } from "lucide-react";
import { useState } from "react";
import { Answer, GUEST_WORDS } from "@/components/answer";
import { CopyButton } from "@/components/event";
import { Qr } from "@/components/qr";
import { Button, Dialog, Failed, Loading, Note } from "@/components/ui";
import { ApiFail, api, failMessage } from "@/lib/client";
import { dateIn } from "@/lib/format";
import { locate } from "@/lib/locate";
import type { Outcome, PublicEvent } from "@/lib/types";

interface Ticket {
  name: string; ticketType: string | null; status: "CONFIRMED" | "WAITLISTED" | "CANCELLED"; waitingPlace: number | null; inside: boolean; event: PublicEvent;
}
export type SelfResult = { outcome: Outcome; message: string | null };

export const savedTicket = {
  key: (slug: string) => `ticket:${slug}`,
  get: (slug: string) => { try { return localStorage.getItem(savedTicket.key(slug)); } catch { return null; } },
  set: (slug: string, code: string) => { try { localStorage.setItem(savedTicket.key(slug), code); } catch {} },
  clear: (slug: string) => { try { localStorage.removeItem(savedTicket.key(slug)); } catch {} },
};

const REPEATS: Record<string, string> = { DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month" };
export function EventWhen({ event: e }: { event: PublicEvent }) {
  return (
    <div className="grid gap-1">
      <p className="num font-semibold">
        {e.isRecurring && e.recurrencePattern ? `${REPEATS[e.recurrencePattern]} from ${dateIn(e.eventDate)}` : dateIn(e.eventDate)}
        {e.startTime && `, ${e.startTime}${e.endTime ? ` to ${e.endTime}` : ""}`}
        {e.startTime && <span className="font-normal text-soft"> ({e.timezone.replaceAll("_", " ")} time)</span>}
      </p>
      {e.locationName && <p className="flex items-center gap-1.5 text-soft"><MapPin className="size-4 shrink-0" aria-hidden />{e.locationName}</p>}
    </div>
  );
}

export function TicketView({ code, result: initial, notice }: { code: string; result?: SelfResult | null; notice?: string | null }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["ticket", code], queryFn: () => api<Ticket>(`/public/tickets/${code}`), refetchInterval: 20_000 });
  const [result, setResult] = useState(initial ?? null);
  const [problem, setProblem] = useState(notice ?? "");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [gone, setGone] = useState(false);

  if (gone) return <Note tone="go">Your details have been erased and this ticket no longer works.</Note>;
  if (query.isPending) return <Loading label="Loading your ticket" />;
  if (!query.data) {
    const missing = query.error instanceof ApiFail && query.error.status === 404;
    return missing ? <Note tone="stop">This ticket doesn&rsquo;t exist any more. It may have been erased, or the link may be incomplete.</Note> : <Failed error={query.error} retry={() => query.refetch()} />;
  }
  const t = query.data;
  const { event } = t;
  const url = `${window.location.origin}/t/${code}`;
  const canCheckIn = t.status === "CONFIRMED" && !t.inside && event.isActive && event.selfCheckIn && event.schedule.state === "OPEN";

  const checkIn = async () => {
    setBusy(true);
    setProblem("");
    try {
      const coords = event.requireLocation ? await locate() : {};
      setResult(await api<SelfResult>(`/public/events/${event.slug}/check-in`, { body: { ticket: code, ...coords } }));
      client.invalidateQueries({ queryKey: ["ticket", code] });
    } catch (error) {
      setProblem(failMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const words = result && GUEST_WORDS[result.outcome];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {words ? <Answer look={words[0]} word={words[1]}>{result.message ?? words[2]}</Answer> : t.inside ? <Answer look="go" word="Checked in">Keep this ticket in case you go out and come back.</Answer> : null}
      {problem && <Note tone="wait">{problem}</Note>}
      {query.error && <Note>You&rsquo;re offline. Your ticket still works at the door.</Note>}

      <article className="stub panel">
        <div className="grid gap-4 p-6">
          <h1 className="[overflow-wrap:anywhere]">{event.title}</h1>
          <EventWhen event={event} />
        </div>
        <div className="stub-tear" />
        <div className="grid justify-items-center gap-4 p-6 text-center">
          {t.status === "CONFIRMED" ? (
            <Qr value={url} label="Your ticket code" className="w-full max-w-64 rounded-md" />
          ) : t.status === "WAITLISTED" ? (
            <Note tone="wait" className="text-left"><strong>You&rsquo;re on the waiting list</strong>{t.waitingPlace ? `, number ${t.waitingPlace} in line` : ""}. If a place opens, this page turns into your ticket, so check back here.</Note>
          ) : <Note tone="stop" className="text-left">This ticket was cancelled. Contact the organiser if that&rsquo;s a mistake.</Note>}
          <p><span className="sign block text-2xl [overflow-wrap:anywhere]">{t.name}</span>{t.ticketType && <span className="text-soft">{t.ticketType}</span>}</p>
        </div>
      </article>

      {canCheckIn && (
        <div className="grid gap-2">
          <Button look="main" big busy={busy} onClick={checkIn}>I&rsquo;m here, check me in</Button>
          {event.requireLocation && <p className="text-sm text-soft">Your browser will ask for your location. It&rsquo;s compared with the venue and not saved.</p>}
        </div>
      )}
      {!canCheckIn && !t.inside && t.status === "CONFIRMED" && <p className="text-soft">{event.selfCheckIn && event.isActive ? `${event.schedule.message} Save this page so you have your ticket with you.` : "Show this code to staff at the entrance."}</p>}

      <div className="flex flex-wrap gap-2">
        <CopyButton text={url} label="Copy ticket link" />
        {t.status !== "CANCELLED" && <a className="btn btn-line" href={`/api/public/events/${event.slug}/calendar`}><CalendarPlus className="size-4" aria-hidden /> Add to calendar</a>}
        <Button look="bare" onClick={() => setAsking(true)}>Give up my place</Button>
      </div>

      <Dialog open={asking} onClose={() => setAsking(false)} title="Give up your place?" description="This cancels your ticket and erases your details and entry times from this event. It can't be undone.">
        <Button look="stop" busy={busy} onClick={async () => {
          setBusy(true);
          try {
            await api(`/public/tickets/${code}`, { method: "DELETE" });
            savedTicket.clear(event.slug);
            setGone(true);
          } catch (error) {
            setProblem(failMessage(error));
          } finally {
            setBusy(false);
            setAsking(false);
          }
        }}>Cancel my ticket and erase my details</Button>
        <Button onClick={() => setAsking(false)}>Keep my ticket</Button>
      </Dialog>
    </div>
  );
}
