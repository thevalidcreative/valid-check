"use client";

import { useState, type ReactNode } from "react";
import { Button, Check, Field, Input, Note, Select } from "@/components/ui";
import { ApiFail, failMessage } from "@/lib/client";
import type { PublicEvent } from "@/lib/types";

type Needs = Pick<PublicEvent, "collectPhone" | "collectDOB" | "questions" | "ticketTypes" | "consentText">;
export interface PersonValues {
  fullName: string;
  email: string;
  phone?: string;
  dateOfBirth?: string;
  ticketTypeId?: string | null;
  answers: Record<string, string | boolean>;
  consent?: boolean;
}

/** One form for every way a person is added: on their own phone, at the door, at a kiosk, or by an organiser. */
export function PersonForm({ event, initial, lockEmail, organiser, shared, submitLabel, onSubmit, children, consentLabel, big }: {
  event: Needs;
  initial?: Partial<PersonValues>;
  lockEmail?: boolean;
  /** Organisers may leave attendee-only answers blank, and don't consent for other people. */
  organiser?: boolean;
  /** A device used for many people must not suggest one person's details to the next. */
  shared?: boolean;
  submitLabel: string;
  onSubmit: (values: PersonValues) => Promise<void>;
  children?: ReactNode;
  consentLabel?: string;
  big?: boolean;
}) {
  const [values, setValues] = useState<PersonValues>({ fullName: "", email: "", phone: "", dateOfBirth: "", ticketTypeId: "", answers: {}, consent: false, ...initial });
  const [problem, setProblem] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<PersonValues>) => setValues((v) => ({ ...v, ...change }));
  const answer = (id: string, value: string | boolean) => setValues((v) => ({ ...v, answers: { ...v.answers, [id]: value } }));
  const err = problem?.fields ?? {};
  const required = !organiser;
  const fill = (kind: string) => (organiser || shared ? "off" : kind);

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        setBusy(true);
        setProblem(null);
        try {
          await onSubmit(values);
        } catch (error) {
          setProblem({ message: failMessage(error), fields: error instanceof ApiFail ? error.fields : {} });
          requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Full name" error={err.fullName}>
        <Input autoComplete={fill("name")} value={values.fullName} onChange={(e) => set({ fullName: e.target.value })} required />
      </Field>
      <Field label="Email" error={err.email}>
        <Input type="email" inputMode="email" autoCapitalize="none" autoComplete={fill("email")} value={values.email} readOnly={lockEmail} onChange={(e) => set({ email: e.target.value })} required />
      </Field>
      {(event.collectPhone || organiser) && (
        <Field label="Phone" optional={!required || !event.collectPhone} error={err.phone}>
          <Input type="tel" autoComplete={fill("tel")} value={values.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
      )}
      {event.collectDOB && (
        <Field label="Date of birth" optional={!required} error={err.dateOfBirth}>
          <Input type="date" autoComplete={fill("bday")} value={values.dateOfBirth ?? ""} onChange={(e) => set({ dateOfBirth: e.target.value })} />
        </Field>
      )}
      {event.ticketTypes.length > 0 && (
        <Field label="Ticket type" optional={!required} error={err.ticketTypeId}>
          <Select value={values.ticketTypeId ?? ""} onChange={(e) => set({ ticketTypeId: e.target.value })}>
            <option value="">{required ? "Choose one" : "None"}</option>
            {event.ticketTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
      )}
      {event.questions.map((q) =>
        q.type === "checkbox" ? (
          <Check key={q.id} label={q.label} error={err[`answers.${q.id}`]} checked={values.answers[q.id] === true} onChange={(e) => answer(q.id, e.target.checked)} />
        ) : (
          <Field key={q.id} label={q.label} optional={!q.required || organiser} error={err[`answers.${q.id}`]}>
            {q.type === "choice" ? (
              <Select value={String(values.answers[q.id] ?? "")} onChange={(e) => answer(q.id, e.target.value)}>
                <option value="">Choose one</option>
                {q.options.map((o) => <option key={o}>{o}</option>)}
              </Select>
            ) : (
              <Input value={String(values.answers[q.id] ?? "")} onChange={(e) => answer(q.id, e.target.value)} />
            )}
          </Field>
        ),
      )}
      {event.consentText && !organiser && (
        <Check
          label={consentLabel ?? "I agree"}
          hint={<span className="whitespace-pre-line">{event.consentText}</span>}
          error={err.consent}
          checked={!!values.consent}
          onChange={(e) => set({ consent: e.target.checked })}
        />
      )}
      {children}
      {problem && !Object.keys(err).length && <Note tone="stop">{problem.message}</Note>}
      <Button type="submit" look="main" big={big} busy={busy}>{submitLabel}</Button>
    </form>
  );
}
