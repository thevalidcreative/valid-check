"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Search, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useEvent } from "@/components/event";
import { GuestDialog, GuestState } from "@/components/guest-dialog";
import { ImportDialog } from "@/components/import-dialog";
import { PersonForm } from "@/components/person-form";
import { Button, Dialog, Empty, Face, Failed, Loading, Note } from "@/components/ui";
import { api } from "@/lib/client";
import type { FullGuest } from "@/lib/types";

const FILTERS: [string, string, (g: FullGuest) => boolean][] = [
  ["all", "Everyone", () => true],
  ["in", "Inside", (g) => g.inside],
  ["due", "Not arrived", (g) => g.status === "CONFIRMED" && !g.arrivedAt],
  ["waiting", "Waiting list", (g) => g.status === "WAITLISTED"],
  ["cancelled", "Cancelled", (g) => g.status === "CANCELLED"],
];

export default function GuestsPage() {
  const { slug, access } = useEvent();
  const client = useQueryClient();
  const guests = useQuery({ queryKey: ["guests", slug], queryFn: () => api<FullGuest[]>(`/events/${slug}/guests`), refetchInterval: 15_000 });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(100);
  const [dialog, setDialog] = useState<"add" | "import" | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  if (!access) return null;
  const { event, role, upgraded } = access;
  const canEdit = upgraded && role !== "VIEWER";
  const refresh = () => client.invalidateQueries({ predicate: (q) => ["guests", "live", "events"].includes(String(q.queryKey[0])) });

  if (guests.isPending) return <Loading label="Loading guests" rows={6} />;
  if (!guests.data) return <Failed error={guests.error} retry={() => guests.refetch()} />;
  const all = guests.data;
  const words = search.trim().toLowerCase();
  const passes = FILTERS.find((f) => f[0] === filter)![2];
  const shown = all.filter((g) => passes(g) && (!words || `${g.name} ${g.email} ${g.ticketType ?? ""}`.toLowerCase().includes(words)));
  const open = all.find((g) => g.id === openId);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <>
            <Button look="main" onClick={() => setDialog("add")}><Plus className="size-5" aria-hidden /> Add guest</Button>
            <Button onClick={() => setDialog("import")}><Upload className="size-4" aria-hidden /> Import a spreadsheet</Button>
          </>
        )}
        {all.length > 0 && (
          <>
            <a className="btn btn-line" href={`/api/events/${slug}/export?kind=guests`} download><Download className="size-4" aria-hidden /> Export guests</a>
            <a className="btn btn-line" href={`/api/events/${slug}/export?kind=entries`} download><Download className="size-4" aria-hidden /> Export entries</a>
          </>
        )}
      </div>
      {!upgraded && <Note>People appear here after they check in. Adding, importing and editing guests needs the database update.</Note>}

      {all.length === 0 ? (
        <Empty title="No guests yet">{upgraded ? "Share the event page so people can register, add them yourself, or import a spreadsheet." : "Share the event page so people can check in."}</Empty>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <label className="relative min-w-60 flex-1">
              <span className="sr-only">Search guests</span>
              <Search className="absolute left-3 top-3 size-5 text-soft" aria-hidden />
              <input type="search" className="field !pl-10" placeholder="Name, email or ticket type" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(100); }} />
            </label>
            <label>
              <span className="sr-only">Show</span>
              <select className="field !w-auto" value={filter} onChange={(e) => { setFilter(e.target.value); setLimit(100); }}>
                {FILTERS.map(([id, name, test]) => <option key={id} value={id}>{name} ({all.filter(test).length})</option>)}
              </select>
            </label>
          </div>
          {guests.error && <Note tone="wait">This list may be out of date. Trying to reconnect.</Note>}
          {shown.length === 0 ? <p className="py-8 text-center text-soft">Nobody matches. Try a shorter search or show everyone.</p> : (
            <ul className="panel divide-y divide-line">
              {shown.slice(0, limit).map((g) => (
                <li key={g.id}>
                  <button type="button" onClick={() => setOpenId(g.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left -outline-offset-2 hover:bg-sunk">
                    <Face name={g.name} picture={g.picture} />
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="block truncate font-semibold">{g.name}</span>
                      <span className="block truncate text-sm text-soft">{g.email}</span>
                    </span>
                    {g.ticketType && <span className="hidden text-sm sm:block sm:w-40 sm:truncate">{g.ticketType}</span>}
                    <span className="sm:w-36 sm:text-right"><GuestState guest={g} timezone={event.settings.timezone} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {shown.length > limit && <Button className="justify-self-center" onClick={() => setLimit(limit + 200)}>Show more ({shown.length - limit} left)</Button>}
        </>
      )}

      <Dialog open={dialog === "add"} onClose={() => setDialog(null)} title="Add a guest">
        <PersonForm
          organiser
          event={{ ...event, questions: event.settings.questions, ticketTypes: event.settings.ticketTypes as { id: string; name: string }[], consentText: null }}
          submitLabel="Add guest"
          onSubmit={async (values) => {
            const added = await api<{ emailed: boolean }>(`/events/${slug}/guests`, { body: values });
            toast(`${values.fullName} added${added.emailed ? ". Their ticket is on its way by email" : ""}`);
            setDialog(null);
            refresh();
          }}
        />
      </Dialog>
      {dialog === "import" && <ImportDialog event={event} onClose={() => setDialog(null)} onDone={refresh} />}
      {open && <GuestDialog key={open.id} guest={open} event={event} canEdit={canEdit} onClose={() => setOpenId(null)} onChange={refresh} />}
    </div>
  );
}
