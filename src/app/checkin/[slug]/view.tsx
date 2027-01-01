"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, useSyncExternalStore } from "react";
import { Answer, GUEST_WORDS } from "@/components/answer";
import { PersonForm } from "@/components/person-form";
import { EventWhen, savedTicket, TicketView, type SelfResult } from "@/components/ticket";
import { Button, Check, Failed, Field, Input, Loading, Note } from "@/components/ui";
import { ApiFail, api, failMessage } from "@/lib/client";
import { locate } from "@/lib/locate";
import type { PublicEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

type Registered = { ticket?: string; waitlisted?: boolean; emailed?: boolean; checkIn?: { done: boolean; reason?: string }; message: string | null; outcome?: SelfResult["outcome"] };

export function CheckIn({ slug }: { slug: string }) {
  return <Suspense><View slug={slug} /></Suspense>;
}

function View({ slug }: { slug: string }) {
  const query = useQuery({ queryKey: ["public", slug], queryFn: () => api<PublicEvent>(`/public/events/${slug}`), refetchInterval: 60_000 });
  const failed = useSearchParams().get("error");
  const saved = useSyncExternalStore(() => () => {}, () => savedTicket.get(slug), () => null);
  const [mode, setMode] = useState<"" | "register" | "find">("");
  const [done, setDone] = useState<Registered | null>(null);
  const [result, setResult] = useState<SelfResult | null>(null);
  const [here, setHere] = useState(false);

  if (query.isPending) return <Loading label="Loading event" />;
  if (!query.data) {
    return query.error instanceof ApiFail && query.error.status === 404
      ? <Note tone="stop">There&rsquo;s no event at this address. Check the link, or ask the organiser for a new one.</Note>
      : <Failed error={query.error} retry={() => query.refetch()} />;
  }
  const e = query.data;
  const open = e.schedule.state === "OPEN";

  if (done?.ticket) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <Note tone="go">
          <strong>{done.waitlisted ? "You're on the waiting list." : "You're registered."}</strong>{" "}
          {done.emailed ? "We're emailing your ticket link too." : "Save this page or copy the link, because it isn't emailed to you."}
        </Note>
        <TicketView code={done.ticket} result={done.checkIn?.done ? { outcome: "ADMITTED", message: done.message } : null} notice={done.checkIn?.reason} />
      </div>
    );
  }
  if (result) {
    const [look, word, note] = GUEST_WORDS[result.outcome];
    return <div className="grid gap-5"><Answer look={look} word={word}>{result.message ?? note}</Answer><p className="text-soft">{e.title}</p></div>;
  }

  // Without tickets (before the database update), registering is checking in.
  const canRegister = e.isActive && e.allowSelfRegistration && (e.tickets ? e.schedule.state !== "ENDED" : open);
  const canFind = e.isActive && e.selfCheckIn && open;
  const view = mode || (canRegister ? "register" : canFind ? "find" : "");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-7">
      <div className="grid gap-3">
        <h1 className="[overflow-wrap:anywhere]">{e.title}</h1>
        <EventWhen event={e} />
        {e.description && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{e.description}</p>}
      </div>
      {failed && <Note tone="stop">Google sign-in didn&rsquo;t finish. Try again, or fill in the form.</Note>}
      {saved && e.tickets && <Note action={<Link className="btn btn-main" href={`/t/${saved}`}>Open my ticket</Link>}>This phone has a ticket for this event.</Note>}
      {!e.isActive ? <Note tone="wait">The organiser has switched this page off.</Note> : !open && <Note>{e.schedule.message}</Note>}
      {e.isActive && !e.allowSelfRegistration && e.schedule.state !== "ENDED" && <p className="text-soft">This event is by invitation. {canFind ? "If you're on the guest list, check in below." : "Open the ticket link the organiser gave you, or show it at the door."}</p>}

      {canRegister && canFind && (
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-sunk p-1" role="group" aria-label="What do you need to do?">
          {([["register", "I'm new"], ["find", "I've registered"]] as const).map(([id, name]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setMode(id)} className={cn("min-h-11 rounded-md font-semibold", view === id && "bg-panel shadow-sm")}>{name}</button>
          ))}
        </div>
      )}
      {(view === "register" || view === "find") && e.google && !e.you && (
        <a href={`/api/auth/google?event=${encodeURIComponent(slug)}`} className="btn btn-line">Use my Google name and email</a>
      )}

      {view === "register" && (
        <PersonForm
          key={e.you?.email ?? "blank"}
          big
          event={e}
          initial={e.you ? { fullName: e.you.name, email: e.you.email } : undefined}
          lockEmail={!!e.you}
          submitLabel={e.tickets && !here ? "Register" : "Check in"}
          onSubmit={async (values) => {
            const arriving = !e.tickets || here;
            const coords = arriving && e.requireLocation ? await locate() : {};
            const answer = await api<Registered>(`/public/events/${slug}/register`, { body: { ...values, checkIn: here, ...coords } });
            if (answer.ticket) {
              savedTicket.set(slug, answer.ticket);
              setDone(answer);
            } else setResult({ outcome: answer.outcome ?? "ADMITTED", message: answer.message });
            window.scrollTo(0, 0);
          }}
        >
          {e.tickets && canFind && <Check label="I'm at the event now" hint="Check me in as soon as I register." checked={here} onChange={(x) => setHere(x.target.checked)} />}
          <p className="text-sm text-soft">
            The organiser of {e.title} receives these details.{" "}
            {e.retentionDays ? `They're erased ${e.retentionDays} ${e.retentionDays === 1 ? "day" : "days"} after the event. ` : ""}
            {e.requireLocation && (here || !e.tickets) ? "Your browser will ask for your location, which is compared with the venue and not saved. " : ""}
            <Link href="/privacy">Privacy</Link>
          </p>
        </PersonForm>
      )}
      {view === "find" && <Find event={e} onResult={(r) => { setResult(r); window.scrollTo(0, 0); }} />}
    </div>
  );
}

function Find({ event: e, onResult }: { event: PublicEvent; onResult: (r: SelfResult) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  return (
    <form noValidate className="grid gap-5" onSubmit={async (x) => {
      x.preventDefault();
      const body = Object.fromEntries(new FormData(x.currentTarget));
      setBusy(true);
      setProblem(null);
      try {
        const coords = e.requireLocation ? await locate() : {};
        onResult(await api<SelfResult>(`/public/events/${e.slug}/check-in`, { body: { ...body, ...coords } }));
      } catch (error) {
        setProblem({ message: failMessage(error), fields: error instanceof ApiFail ? error.fields : {} });
      } finally {
        setBusy(false);
      }
    }}>
      <Field label="Email you registered with" error={problem?.fields.email}><Input name="email" type="email" autoComplete="email" autoCapitalize="none" defaultValue={e.you?.email} /></Field>
      <Field label="Full name" hint="As you wrote it when you registered." error={problem?.fields.fullName}><Input name="fullName" autoComplete="name" defaultValue={e.you?.name} /></Field>
      {e.requireLocation && <p className="text-sm text-soft">Your browser will ask for your location. It&rsquo;s compared with the venue and not saved.</p>}
      {problem && !Object.keys(problem.fields).length && <Note tone="stop">{problem.message}</Note>}
      <Button type="submit" look="main" big busy={busy}>Check in</Button>
    </form>
  );
}
