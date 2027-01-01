"use client";

import { Crosshair, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Check, Field, Input, Note, Select, Textarea } from "@/components/ui";
import { ApiFail, failMessage } from "@/lib/client";
import { slugify } from "@/lib/format";
import type { Question } from "@/lib/schemas";
import type { EventDetail } from "@/lib/types";

export type EventValues = Omit<EventDetail, "id" | "schedule" | "eraseDue">;

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const localToday = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const blankEvent = (): EventValues => ({
  slug: "", title: "", description: "", eventDate: localToday(), startTime: "", endTime: "", capacity: null, isActive: true, isRecurring: false,
  recurrencePattern: null, recurrenceEnd: null, collectPhone: false, collectDOB: false, allowSelfRegistration: true, requireLocation: false,
  locationName: "", latitude: null, longitude: null, radius: 100, successMessage: "",
  settings: {
    timezone: localZone(), selfCheckIn: true, allowReentry: true, waitlistEnabled: false, sendConfirmations: false,
    questions: [], consentText: "", retentionDays: null, ticketTypes: [],
  },
});

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="grid gap-6 border-t border-line pt-8 first:border-0 first:pt-0 lg:grid-cols-[15rem_1fr]">
      <div><h2>{title}</h2>{hint && <p className="mt-1.5 text-sm text-soft">{hint}</p>}</div>
      <div className="grid gap-5">{children}</div>
    </section>
  );
}

const num = (v: string) => (v === "" ? null : Number(v));
const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];

export function EventForm({ initial, upgraded, emailReady, submitLabel, onSubmit, create }: {
  initial: EventValues; upgraded: boolean; emailReady: boolean; submitLabel: string; onSubmit: (v: EventValues) => Promise<void>; create?: boolean;
}) {
  const [v, setV] = useState(initial);
  const [slugEdited, setSlugEdited] = useState(!create);
  const [problem, setProblem] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState<"" | "busy" | "failed">("");
  const form = useRef<HTMLFormElement>(null);
  const s = v.settings;
  const err = problem?.fields ?? {};
  const set = (change: Partial<EventValues>) => setV((old) => ({ ...old, ...change }));
  const setS = (change: Partial<EventValues["settings"]>) => setV((old) => ({ ...old, settings: { ...old.settings, ...change } }));
  const setQ = (i: number, change: Partial<Question>) => setS({ questions: s.questions.map((q, n) => (n === i ? { ...q, ...change } : q)) });

  useEffect(() => {
    if (problem) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problem]);

  return (
    <form
      ref={form}
      noValidate
      className="grid gap-8"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setProblem(null);
        try {
          await onSubmit(v);
        } catch (error) {
          setProblem({ message: failMessage(error), fields: error instanceof ApiFail ? error.fields : {} });
        } finally {
          setBusy(false);
        }
      }}
    >
      <Section title="The event">
        <Field label="Name" error={err.title}>
          <Input value={v.title} onChange={(e) => set({ title: e.target.value, ...(slugEdited ? {} : { slug: slugify(e.target.value) }) })} />
        </Field>
        <Field label="Web address" hint={create ? "Guests open this page to register and check in." : "Changing this breaks links you've already shared. Tickets keep working."} error={err.slug}>
          <Input value={v.slug} autoCapitalize="none" spellCheck={false} onChange={(e) => { setSlugEdited(true); set({ slug: e.target.value.toLowerCase() }); }} />
        </Field>
        <Field label="Description" optional error={err.description}><Textarea value={v.description ?? ""} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Venue" optional error={err.locationName}><Input value={v.locationName ?? ""} onChange={(e) => set({ locationName: e.target.value })} /></Field>
      </Section>

      <Section title="Date and time" hint="Self check-in opens and closes at these times. Staff can let people in at any time.">
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label={v.isRecurring ? "First date" : "Date"} error={err.eventDate}><Input type="date" value={v.eventDate} onChange={(e) => set({ eventDate: e.target.value })} /></Field>
          <Field label="Starts" optional error={err.startTime}><Input type="time" value={v.startTime ?? ""} onChange={(e) => set({ startTime: e.target.value })} /></Field>
          <Field label="Ends" optional error={err.endTime}><Input type="time" value={v.endTime ?? ""} onChange={(e) => set({ endTime: e.target.value })} /></Field>
        </div>
        {v.startTime && v.endTime && v.endTime <= v.startTime && <p className="text-sm text-soft">This ends the next day at {v.endTime}.</p>}
        {upgraded && (
          <Field label="Time zone" error={err["settings.timezone"]}>
            <Select value={s.timezone} onChange={(e) => setS({ timezone: e.target.value })}>
              {[...new Set([s.timezone, "UTC", ...zones])].map((z) => <option key={z}>{z}</option>)}
            </Select>
          </Field>
        )}
        <Check label="This event repeats" checked={v.isRecurring} onChange={(e) => set({ isRecurring: e.target.checked, recurrencePattern: e.target.checked ? (v.recurrencePattern ?? "WEEKLY") : null })} />
        {v.isRecurring && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="How often" error={err.recurrencePattern}>
              <Select value={v.recurrencePattern ?? "WEEKLY"} onChange={(e) => set({ recurrencePattern: e.target.value })}>
                <option value="DAILY">Every day</option><option value="WEEKLY">Every week</option><option value="MONTHLY">Every month, on this date</option>
              </Select>
            </Field>
            <Field label="Last date" optional error={err.recurrenceEnd}><Input type="date" value={v.recurrenceEnd ?? ""} onChange={(e) => set({ recurrenceEnd: e.target.value })} /></Field>
          </div>
        )}
      </Section>

      <Section title="Registration">
        {!create && <Check label="The event page is on" hint="When off, nobody can register or check themselves in. Staff can still scan." checked={v.isActive} onChange={(e) => set({ isActive: e.target.checked })} />}
        <Check label="Anyone with the link can register" hint="Turn this off for an invitation-only list." checked={v.allowSelfRegistration} onChange={(e) => set({ allowSelfRegistration: e.target.checked })} />
        <Field label="Capacity" optional hint={v.isRecurring ? "For a repeating event, this is the limit for each session." : "Registration stops when this many people are confirmed."} error={err.capacity}>
          <Input type="number" min={1} inputMode="numeric" className="max-w-40" value={v.capacity ?? ""} onChange={(e) => set({ capacity: num(e.target.value) })} />
        </Field>
        {upgraded && (
          <>
            <Check label="Keep a waiting list" hint="When you're full, people can join a queue. They move up by themselves when a place opens." checked={s.waitlistEnabled} onChange={(e) => setS({ waitlistEnabled: e.target.checked })} />
            <fieldset className="grid gap-3">
              <legend className="mb-1 font-semibold">Ticket types <span className="font-normal text-soft">(optional)</span></legend>
              {s.ticketTypes.map((t, i) => (
                <div key={t.id ?? i} className="flex items-start gap-2">
                  <Field label={<span className="sr-only">Ticket type {i + 1} name</span>} error={err[`settings.ticketTypes.${i}.name`]} className="flex-1">
                    <Input placeholder="Name, such as General" value={t.name} onChange={(e) => setS({ ticketTypes: s.ticketTypes.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) })} />
                  </Field>
                  <Field label={<span className="sr-only">Ticket type {i + 1} limit</span>} error={err[`settings.ticketTypes.${i}.capacity`]} className="w-28">
                    <Input type="number" min={1} placeholder="No limit" value={t.capacity ?? ""} onChange={(e) => setS({ ticketTypes: s.ticketTypes.map((x, n) => (n === i ? { ...x, capacity: num(e.target.value) } : x)) })} />
                  </Field>
                  <Button look="bare" className="mt-1.5" aria-label={`Remove ticket type ${t.name || i + 1}`} onClick={() => setS({ ticketTypes: s.ticketTypes.filter((_, n) => n !== i) })}><Trash2 className="size-5" aria-hidden /></Button>
                </div>
              ))}
              {err["settings.ticketTypes"] && <p className="text-sm font-semibold text-stop">{err["settings.ticketTypes"]}</p>}
              <Button className="justify-self-start" onClick={() => setS({ ticketTypes: [...s.ticketTypes, { name: "", capacity: null }] })}><Plus className="size-4" aria-hidden /> Add ticket type</Button>
            </fieldset>
          </>
        )}
      </Section>

      <Section title="What to ask" hint="Name and email are always asked. Collect only what you'll use.">
        <Check label="Phone number" checked={v.collectPhone} onChange={(e) => set({ collectPhone: e.target.checked })} />
        <Check label="Date of birth" checked={v.collectDOB} onChange={(e) => set({ collectDOB: e.target.checked })} />
        {upgraded && (
          <div className="grid gap-4">
            {s.questions.map((q, i) => (
              <fieldset key={q.id} className="grid gap-4 rounded-md border border-line p-4">
                <legend className="px-1 font-semibold">Question {i + 1}</legend>
                <Field label="Question" error={err[`settings.questions.${i}.label`]}><Input value={q.label} onChange={(e) => setQ(i, { label: e.target.value })} /></Field>
                <Field label="Answer type">
                  <Select value={q.type} onChange={(e) => setQ(i, { type: e.target.value as Question["type"] })}>
                    <option value="text">Short text</option><option value="choice">Pick one from a list</option><option value="checkbox">Tick box</option>
                  </Select>
                </Field>
                {q.type === "choice" && (
                  <Field label="Choices" hint="One per line" error={err[`settings.questions.${i}.options`]}>
                    <Textarea defaultValue={q.options.join("\n")} onChange={(e) => setQ(i, { options: e.target.value.split("\n").map((o) => o.trim()).filter(Boolean) })} />
                  </Field>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Check label="Required" checked={q.required} onChange={(e) => setQ(i, { required: e.target.checked })} />
                  <Button look="bare" onClick={() => setS({ questions: s.questions.filter((_, n) => n !== i) })}><Trash2 className="size-4" aria-hidden /> Remove</Button>
                </div>
              </fieldset>
            ))}
            <Button className="justify-self-start" onClick={() => setS({ questions: [...s.questions, { id: crypto.randomUUID().slice(0, 8), label: "", type: "text", options: [], required: false }] })}><Plus className="size-4" aria-hidden /> Add question</Button>
          </div>
        )}
      </Section>

      <Section title="Check-in">
        {upgraded && (
          <>
            <Check label="Guests can check themselves in" hint="On their own phone, during the event's hours. Turn this off if only staff should let people in." checked={s.selfCheckIn} onChange={(e) => setS({ selfCheckIn: e.target.checked })} />
            <Check label="Guests can leave and come back" hint="Staff check them out, and the same ticket lets them in again." checked={s.allowReentry} onChange={(e) => setS({ allowReentry: e.target.checked })} />
          </>
        )}
        <Check
          label="Ask for location at self check-in"
          hint="Compares the position the guest's phone reports with the venue. It discourages checking in from home, but a determined person can fake it, so don't rely on it as proof."
          checked={v.requireLocation}
          onChange={(e) => set({ requireLocation: e.target.checked })}
        />
        {v.requireLocation && (
          <div className="grid gap-4 rounded-md border border-line p-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Latitude" error={err.latitude}><Input type="number" step="any" value={v.latitude ?? ""} onChange={(e) => set({ latitude: num(e.target.value) })} /></Field>
              <Field label="Longitude" error={err.longitude}><Input type="number" step="any" value={v.longitude ?? ""} onChange={(e) => set({ longitude: num(e.target.value) })} /></Field>
              <Field label="Within (metres)" error={err.radius}><Input type="number" min={20} value={v.radius ?? ""} onChange={(e) => set({ radius: num(e.target.value) })} /></Field>
            </div>
            <Button
              className="justify-self-start"
              busy={locating === "busy"}
              onClick={() => {
                setLocating("busy");
                navigator.geolocation.getCurrentPosition(
                  (p) => { set({ latitude: +p.coords.latitude.toFixed(6), longitude: +p.coords.longitude.toFixed(6) }); setLocating(""); },
                  () => setLocating("failed"),
                  { enableHighAccuracy: true, timeout: 15_000 },
                );
              }}
            ><Crosshair className="size-4" aria-hidden /> Use where I am now</Button>
            {locating === "failed" && <p className="text-sm font-semibold text-stop">Your browser didn&rsquo;t share a location. Type the coordinates instead.</p>}
          </div>
        )}
        <Field label="Message after check-in" optional hint="Such as a room name or the Wi-Fi password." error={err.successMessage}>
          <Input value={v.successMessage ?? ""} onChange={(e) => set({ successMessage: e.target.value })} />
        </Field>
      </Section>

      {upgraded && (
        <Section title="Privacy and email">
          <Field label="Consent wording" optional hint="Guests must tick a box next to this to register. The wording and time are saved with each registration." error={err["settings.consentText"]}>
            <Textarea value={s.consentText ?? ""} onChange={(e) => setS({ consentText: e.target.value })} />
          </Field>
          <Field
            label="Erase guest details after" optional
            hint={v.isRecurring && !v.recurrenceEnd ? "Days after the last date. This series has no last date, so nothing will be erased automatically." : "Days after the event ends. Leave blank to keep them until you erase them."}
            error={err["settings.retentionDays"]}
          >
            <Input type="number" min={1} max={3650} className="max-w-40" value={s.retentionDays ?? ""} onChange={(e) => setS({ retentionDays: num(e.target.value) })} />
          </Field>
          <Check
            label="Email guests their ticket"
            hint={emailReady ? "Sent when someone registers." : "Email isn't set up on this site, so nothing is sent. Guests still see their ticket on screen. The README explains how to add a provider."}
            checked={s.sendConfirmations} disabled={!emailReady && !s.sendConfirmations}
            onChange={(e) => setS({ sendConfirmations: e.target.checked })}
          />
        </Section>
      )}

      {problem && <Note tone="stop">{problem.message}</Note>}
      <div className="sticky bottom-0 -mx-4 border-t border-line bg-bg/95 px-4 py-3 sm:static sm:mx-0 sm:px-0 sm:py-6">
        <Button type="submit" look="main" big busy={busy} className="w-full sm:w-auto">{submitLabel}</Button>
      </div>
    </form>
  );
}
