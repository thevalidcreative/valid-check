"use client";

import { Printer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/event";
import { PersonForm } from "@/components/person-form";
import { Qr } from "@/components/qr";
import { Button, Dialog, Note } from "@/components/ui";
import { api, failMessage } from "@/lib/client";
import { dateIn, timeIn } from "@/lib/format";
import type { EventDetail, FullGuest, Outcome } from "@/lib/types";

export function GuestState({ guest: g, timezone }: { guest: FullGuest; timezone: string }) {
  if (g.status === "WAITLISTED") return <span className="tag tag-wait">Waiting list</span>;
  if (g.status === "CANCELLED") return <span className="tag tag-stop">Cancelled</span>;
  if (g.inside) return <span className="tag tag-go num">In since {timeIn(g.arrivedAt!, timezone)}</span>;
  if (g.leftAt) return <span className="tag num">Left {timeIn(g.leftAt, timezone)}</span>;
  return <span className="tag">Not arrived</span>;
}

const SOURCE: Record<string, string> = { SELF: "registered themselves", ORGANIZER: "added by an organiser", IMPORT: "imported", WALK_IN: "walk-in", KIOSK: "registered at a kiosk", LEGACY: "from before tickets" };

export function GuestDialog({ guest: g, event, canEdit, onClose, onChange }: {
  guest: FullGuest; event: EventDetail; canEdit: boolean; onClose: () => void; onChange: () => void;
}) {
  const [view, setView] = useState<"" | "edit" | "erase">("");
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const tz = event.settings.timezone;
  const url = g.code && `${window.location.origin}/t/${g.code}`;

  const act = async (name: string, work: () => Promise<string>, close = false) => {
    setBusy(name);
    setProblem("");
    try {
      toast(await work());
      onChange();
      if (close) onClose();
    } catch (error) {
      setProblem(failMessage(error));
    } finally {
      setBusy("");
    }
  };
  const moved = (n: number) => (n ? `. ${n} ${n === 1 ? "person" : "people"} moved up from the waiting list` : "");
  const setStatus = (status: FullGuest["status"], done: string) =>
    act(status, async () => done + moved((await api<{ promoted: number }>(`/events/${event.slug}/guests/${g.id}`, { method: "PATCH", body: { status } })).promoted));

  const answers = event.settings.questions.filter((q) => g.answers[q.id] !== undefined && g.answers[q.id] !== "");
  const facts: [string, React.ReactNode][] = [
    ["Email", <a key="e" href={`mailto:${g.email}`}>{g.email}</a>],
    ...(g.phone ? [["Phone", g.phone] as [string, string]] : []),
    ...(g.dateOfBirth ? [["Date of birth", dateIn(g.dateOfBirth)] as [string, string]] : []),
    ...(g.ticketType ? [["Ticket type", g.ticketType] as [string, string]] : []),
    ["Registered", `${dateIn(g.registeredAt, tz)}, ${SOURCE[g.source] ?? g.source}`],
    ...(g.consentAt ? [["Agreed to terms", `${dateIn(g.consentAt, tz)}, ${timeIn(g.consentAt, tz)}`] as [string, string]] : []),
    ...answers.map((q): [string, string] => [q.label, typeof g.answers[q.id] === "boolean" ? (g.answers[q.id] ? "Yes" : "No") : String(g.answers[q.id])]),
  ];

  return (
    <Dialog open onClose={onClose} title={view === "edit" ? `Edit ${g.name}` : g.name} wide>
      {view === "edit" ? (
        <PersonForm
          organiser
          event={{ ...event, questions: event.settings.questions, ticketTypes: event.settings.ticketTypes as { id: string; name: string }[], consentText: null }}
          initial={{ fullName: g.name, email: g.email, phone: g.phone ?? "", dateOfBirth: g.dateOfBirth ?? "", ticketTypeId: event.settings.ticketTypes.find((t) => t.name === g.ticketType)?.id ?? "", answers: g.answers }}
          submitLabel="Save changes"
          onSubmit={async ({ consent: _, dateOfBirth, ...values }) => {
            void _;
            await api(`/events/${event.slug}/guests/${g.id}`, { method: "PATCH", body: { ...values, ...(event.collectDOB ? { dateOfBirth } : {}) } });
            toast("Saved");
            onChange();
            setView("");
          }}
        />
      ) : (
        <div className="grid gap-5">
          <div><GuestState guest={g} timezone={tz} /></div>
          <div className="grid gap-5 sm:grid-cols-[1fr_11rem]">
            <dl className="grid content-start gap-3">
              {facts.map(([name, value]) => <div key={name}><dt className="text-sm text-soft">{name}</dt><dd className="[overflow-wrap:anywhere]">{value}</dd></div>)}
            </dl>
            {url && g.status !== "CANCELLED" && (
              <div className="grid content-start gap-2">
                <Qr value={url} label={`Ticket for ${g.name}`} className="w-44 rounded-md sm:w-full" />
                <CopyButton text={url} label="Copy ticket link" />
              </div>
            )}
          </div>
          {problem && <Note tone="stop">{problem}</Note>}
          {canEdit && (view === "erase" ? (
            <Note tone="stop">
              <p className="font-semibold">Erase {g.name}?</p>
              <p>Their details and entry times are deleted for good. To keep a record, cancel them instead.</p>
              <div className="mt-3 flex gap-2">
                <Button look="stop" busy={busy === "erase"} onClick={() => act("erase", async () => `${g.name} erased${moved((await api<{ promoted: number }>(`/events/${event.slug}/guests/${g.id}`, { method: "DELETE" })).promoted)}`, true)}>Erase</Button>
                <Button onClick={() => setView("")}>Keep</Button>
              </div>
            </Note>
          ) : (
            <div className="flex flex-wrap gap-2 border-t border-line pt-5">
              {g.status === "CONFIRMED" && (g.inside ? (
                <Button look="main" busy={busy === "out"} onClick={() => act("out", async () => { await api(`/door/${event.slug}/guest/${g.id}`, { body: { action: "checkout" } }); return `${g.name} checked out`; })}>Check out</Button>
              ) : (
                <Button look="main" busy={busy === "in"} onClick={() => act("in", async () => {
                  const { outcome } = await api<{ outcome: Outcome }>(`/door/${event.slug}/scan`, { body: { registrationId: g.id, clientId: crypto.randomUUID() } });
                  return outcome === "NO_REENTRY" ? `${g.name} has already used this ticket` : `${g.name} is checked in`;
                })}>Check in</Button>
              ))}
              {g.status !== "CONFIRMED" && <Button look="main" busy={busy === "CONFIRMED"} onClick={() => setStatus("CONFIRMED", `${g.name} has a place`)}>Give them a place</Button>}
              <Button onClick={() => setView("edit")}>Edit</Button>
              {g.status === "CONFIRMED" && <Link href={`/dashboard/events/${event.slug}/badges?guest=${g.id}`} className="btn btn-line"><Printer className="size-4" aria-hidden /> Badge</Link>}
              {g.status !== "CANCELLED" && <Button busy={busy === "CANCELLED"} onClick={() => setStatus("CANCELLED", `${g.name} cancelled`)}>Cancel their ticket</Button>}
              <Button look="stop" onClick={() => setView("erase")}><Trash2 className="size-4" aria-hidden /> Erase</Button>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
