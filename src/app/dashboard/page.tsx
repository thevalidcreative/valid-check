"use client";

import { useQuery } from "@tanstack/react-query";
import { MapPin, Plus, Repeat, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Empty, Failed, Loading } from "@/components/ui";
import { api } from "@/lib/client";
import { dateIn } from "@/lib/format";
import type { EventSummary } from "@/lib/types";

const GROUPS = [
  ["OPEN", "Happening now"],
  ["UPCOMING", "Coming up"],
  ["ENDED", "Finished"],
] as const;

export default function EventsPage() {
  const events = useQuery({ queryKey: ["events"], queryFn: () => api<EventSummary[]>("/events") });
  const [search, setSearch] = useState("");
  const shown = (events.data ?? []).filter((e) => e.title.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Your events</h1>
        <Link href="/dashboard/create" className="btn btn-main"><Plus className="size-5" aria-hidden /> New event</Link>
      </div>
      {events.isPending ? <Loading label="Loading events" /> : events.error ? <Failed error={events.error} retry={() => events.refetch()} /> : events.data.length === 0 ? (
        <Empty title="Create your first event" action={<Link href="/dashboard/create" className="btn btn-main">New event</Link>}>
          You need a name and a date. You can add tickets, questions and staff afterwards.
        </Empty>
      ) : (
        <>
          {events.data.length > 5 && (
            <label className="relative max-w-sm">
              <span className="sr-only">Search events</span>
              <Search className="absolute left-3 top-3 size-5 text-soft" aria-hidden />
              <input className="field !pl-10" type="search" placeholder="Search events" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          )}
          {shown.length === 0 && <p className="text-soft">No events match &ldquo;{search}&rdquo;.</p>}
          {GROUPS.map(([state, title]) => {
            const list = shown.filter((e) => e.schedule.state === state);
            if (state === "UPCOMING") list.reverse(); // soonest first
            return list.length > 0 && (
              <section key={state} className="grid gap-4">
                <h2>{title}</h2>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((e) => <li key={e.id}><EventStub event={e} /></li>)}</ul>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

function EventStub({ event: e }: { event: EventSummary }) {
  return (
    <Link href={`/dashboard/events/${e.slug}`} className="stub panel flex h-full flex-col no-underline hover:border-edge">
      <div className="grid flex-1 content-start gap-2 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-soft">
          {e.isRecurring && <Repeat className="size-4" aria-label="Repeats" />}
          {dateIn(e.eventDate)}{e.startTime && `, ${e.startTime}`}
        </p>
        <h3 className="text-lg [overflow-wrap:anywhere]">{e.title}</h3>
        {e.locationName && <p className="flex items-center gap-1.5 text-sm text-soft"><MapPin className="size-4 shrink-0" aria-hidden />{e.locationName}</p>}
        {(!e.isActive || e.shared) && (
          <p className="flex gap-2">{!e.isActive && <span className="tag">Switched off</span>}{e.shared && <span className="tag">Shared with you</span>}</p>
        )}
      </div>
      <div className="stub-tear" />
      <p className="num flex items-baseline gap-1.5 p-4"><span className="sign text-2xl">{e.arrived}</span><span className="text-soft">arrived of {e.registered} registered</span></p>
    </Link>
  );
}
