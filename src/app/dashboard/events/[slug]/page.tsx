"use client";

import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Arrivals } from "@/components/arrivals";
import { CopyButton, useEvent } from "@/components/event";
import { Qr } from "@/components/qr";
import { Failed, Loading, Note } from "@/components/ui";
import { api } from "@/lib/client";
import { dateIn, timeIn } from "@/lib/format";
import type { EventDetail, Live } from "@/lib/types";

const METHOD: Record<string, string> = { SELF: "Own phone", SCAN: "Scanned", MANUAL: "By name", KIOSK: "Kiosk", WALK_IN: "Walk-in" };

function Meter({ value, of, label }: { value: number; of: number; label: string }) {
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={Math.min(value, of)} className="h-3 overflow-hidden rounded bg-sunk">
      <div className="h-full rounded bg-bar" style={{ width: `${Math.min(100, (value / of) * 100)}%` }} />
    </div>
  );
}

export default function Overview() {
  const { slug, access } = useEvent();
  const [session, setSession] = useState("");
  const live = useQuery({
    queryKey: ["live", slug, session],
    queryFn: () => api<Live>(`/events/${slug}/live${session ? `?session=${session}` : ""}`),
    refetchInterval: 5_000,
  });
  if (!access) return null;
  const { event } = access;
  const d = live.data;
  if (!d) return live.error ? <Failed error={live.error} retry={() => live.refetch()} /> : <Loading label="Loading arrivals" />;
  const limit = d.capacity ?? d.registered;
  const left = d.arrived - d.inside;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-8">
        {live.error && <Note tone="wait">Live updates have stopped. These numbers are from {timeIn(new Date(live.dataUpdatedAt), event.settings.timezone)}. Trying again.</Note>}
        {d.sessions.length > 1 && (
          <label className="flex flex-wrap items-center gap-3 font-semibold">
            Session
            <select className="field !w-auto" value={session || d.session} onChange={(e) => setSession(e.target.value)}>
              {d.sessions.map((s) => <option key={s} value={s}>{dateIn(s)}</option>)}
            </select>
          </label>
        )}
        <section aria-label="Attendance" className="panel grid gap-6 p-5 sm:grid-cols-[auto_1fr] sm:items-end sm:gap-10 sm:p-7">
          <p>
            <span className="sign num block text-7xl sm:text-8xl">{d.inside}</span>
            <span className="text-lg font-semibold">inside now</span>
          </p>
          <div className="grid gap-3">
            <p className="num"><strong className="text-xl">{d.arrived}</strong> arrived {d.capacity ? `of ${d.capacity} places` : `of ${d.registered} registered`}</p>
            {limit > 0 && <Meter value={d.arrived} of={limit} label="Arrived" />}
            <p className="num text-soft">
              {[d.capacity ? `${d.registered} registered` : "", left > 0 ? `${left} left again` : "", d.waitlisted ? `${d.waitlisted} on the waiting list` : ""].filter(Boolean).join(", ") || (d.registered ? "" : "Nobody has registered yet.")}
            </p>
            {d.capacity !== null && d.arrived >= d.capacity && <p className="tag tag-wait justify-self-start">{d.arrived > d.capacity ? `${d.arrived - d.capacity} over capacity` : "At capacity"}</p>}
          </div>
        </section>

        <section className="grid gap-4">
          <h2>When people arrived</h2>
          {d.arrivals.length ? <Arrivals data={d.arrivals} timezone={event.settings.timezone} /> : <p className="text-soft">Arrivals appear here, in 15-minute steps, once the first person checks in.</p>}
        </section>

        {d.byTicket.length > 0 && (
          <section className="grid gap-4">
            <h2>By ticket type</h2>
            <ul className="grid gap-4">
              {d.byTicket.map((t) => (
                <li key={t.name} className="grid gap-1.5">
                  <div className="flex flex-wrap justify-between gap-x-4">
                    <span className="font-semibold">{t.name}</span>
                    <span className="num text-soft">{t.arrived} arrived of {t.registered} registered{t.capacity ? `, ${t.capacity} places` : ""}</span>
                  </div>
                  {t.registered > 0 && <Meter value={t.arrived} of={t.registered} label={`${t.name} arrived`} />}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="grid gap-3">
          <h2>Latest entries</h2>
          {d.recent.length === 0 ? <p className="text-soft">Nobody has checked in yet.</p> : (
            <ul className="divide-y divide-line border-y border-line">
              {d.recent.slice(0, 20).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.name}</p>
                    <p className="text-sm text-soft">{[r.method && METHOD[r.method], r.by].filter(Boolean).join(", ")}</p>
                  </div>
                  <p className="num shrink-0 text-right">{timeIn(r.in, event.settings.timezone)}{r.out && <span className="block text-sm text-soft">left {timeIn(r.out, event.settings.timezone)}</span>}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <Share event={event} />
    </div>
  );
}

function Share({ event }: { event: EventDetail }) {
  const url = `${window.location.origin}/checkin/${event.slug}`;
  return (
    <aside className="stub panel content-start self-start">
      <div className="grid gap-4 p-5">
        <h2>Share with guests</h2>
        <Qr value={url} label={`QR code for the ${event.title} page`} className="w-full max-w-60 justify-self-center rounded-md" />
        <p className="break-all text-sm">{url}</p>
      </div>
      <div className="stub-tear" />
      <div className="grid gap-2 p-5">
        <CopyButton text={url} />
        <Link href={`/dashboard/events/${event.slug}/poster`} className="btn btn-line"><Printer className="size-4" aria-hidden /> Print a poster</Link>
        <p className="mt-1 text-sm text-soft">{event.schedule.message}</p>
      </div>
    </aside>
  );
}
