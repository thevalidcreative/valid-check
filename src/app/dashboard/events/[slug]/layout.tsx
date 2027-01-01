"use client";

import { ExternalLink, ScanLine } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEvent } from "@/components/event";
import { Failed, Loading } from "@/components/ui";
import { dateIn } from "@/lib/format";
import { cn } from "@/lib/utils";

const REPEATS: Record<string, string> = { DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month" };

export default function EventLayout({ children }: { children: React.ReactNode }) {
  const { slug, query, access } = useEvent();
  const path = usePathname();
  if (query.error && !access) return <Failed error={query.error} retry={() => query.refetch()} />;
  if (!access) return <Loading label="Loading event" />;
  const { event, role, upgraded } = access;
  const base = `/dashboard/events/${slug}`;
  const tabs = [
    ["", "Overview"],
    ["/guests", "Guests"],
    ...(upgraded ? [["/badges", "Badges"]] : []),
    ...(upgraded && role === "OWNER" ? [["/access", "Staff"]] : []),
    ...(role !== "VIEWER" ? [["/settings", "Settings"]] : []),
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <div className="no-print grid grid-cols-[minmax(0,1fr)] gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="[overflow-wrap:anywhere]">{event.title}</h1>
            <p className="mt-2 text-soft">
              {event.isRecurring && event.recurrencePattern ? `${REPEATS[event.recurrencePattern]} from ${dateIn(event.eventDate)}` : dateIn(event.eventDate)}
              {event.startTime && `, ${event.startTime}${event.endTime ? ` to ${event.endTime}` : ""}`}
              {event.locationName && `, ${event.locationName}`}
              {!event.isActive && <span className="tag tag-wait ml-2">Switched off</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/checkin/${slug}`} target="_blank" className="btn btn-line"><ExternalLink className="size-4" aria-hidden /> Guest page</a>
            {upgraded && role !== "VIEWER" && <Link href={`/door/${slug}`} className="btn btn-main"><ScanLine className="size-5" aria-hidden /> Scan tickets</Link>}
          </div>
        </div>
        <nav aria-label="Event" className="-mx-4 flex overflow-x-auto border-b border-line px-2 sm:mx-0 sm:gap-1 sm:px-0">
          {tabs.map(([to, name]) => {
            const here = path === base + to;
            return (
              <Link key={to} href={base + to} aria-current={here ? "page" : undefined}
                className={cn("-mb-px border-b-4 border-transparent px-2 py-3 sm:px-3 font-semibold no-underline -outline-offset-2", here ? "border-signal" : "text-soft hover:text-ink")}>
                {name}
              </Link>
            );
          })}
        </nav>
      </div>
      {children}
    </div>
  );
}
