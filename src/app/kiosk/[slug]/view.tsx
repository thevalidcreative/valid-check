"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { Answer, GUEST_WORDS } from "@/components/answer";
import { Camera } from "@/components/camera";
import { PersonForm } from "@/components/person-form";
import { useMe } from "@/components/shell";
import { Button, Failed, Field, Input, Loading, Note } from "@/components/ui";
import { ApiFail, api, failMessage } from "@/lib/client";
import type { Outcome, PublicEvent } from "@/lib/types";

type View = "home" | "ticket" | "lookup" | "walkin";
interface Done { outcome: Outcome; name?: string; message?: string | null }
const IDLE = 60_000;

export function Kiosk({ slug }: { slug: string }) {
  const event = useQuery({ queryKey: ["kiosk", slug], queryFn: () => api<PublicEvent>(`/kiosk/${slug}`), refetchInterval: 60_000 });
  const me = useMe();
  const [view, setView] = useState<View>("home");
  const [done, setDone] = useState<Done | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const home = () => { setView("home"); setDone(null); setProblem(""); };
  const reset = useEffectEvent(home);
  // Never leave one guest's details on screen for the next.
  useEffect(() => {
    if (view === "home" && !done) return;
    let timer = setTimeout(() => reset(), done ? 7_000 : IDLE);
    if (done) return () => clearTimeout(timer);
    const again = () => { clearTimeout(timer); timer = setTimeout(() => reset(), IDLE); };
    window.addEventListener("pointerdown", again);
    window.addEventListener("keydown", again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", again);
      window.removeEventListener("keydown", again);
    };
  }, [view, done]);

  if (!event.data) {
    const refused = event.error instanceof ApiFail && !event.error.offline && event.error.status < 500;
    return <main className="wrap max-w-lg py-16">{event.isPending ? <Loading label="Starting the kiosk" /> : refused ? <Note tone="stop">This kiosk&rsquo;s link has expired or been turned off. Ask the organiser for a new one.</Note> : <Failed error={event.error} retry={() => event.refetch()} />}</main>;
  }
  const e = event.data;
  const open = e.isActive && e.schedule.state === "OPEN";
  const send = async (body: object) => {
    setProblem("");
    setDone(await api<Done>(`/kiosk/${slug}`, { body }));
  };

  return (
    <div className="flex min-h-dvh flex-col">
      {me.data?.user && <aside aria-label="Warning for organisers"><Note tone="wait" className="rounded-none">You&rsquo;re signed in as an organiser on this device. Before leaving it with guests, sign out and open a kiosk link instead.</Note></aside>}
      <main className="wrap flex !max-w-2xl flex-1 flex-col justify-center gap-8 py-8">
        {done ? (
          <button type="button" onClick={home} className="w-full rounded-lg text-left">
            <Answer look={GUEST_WORDS[done.outcome][0]} word={GUEST_WORDS[done.outcome][1]} className="min-h-[50dvh] content-center">
              {done.name && <p className="text-3xl font-bold">{done.name}</p>}
              <p>{done.message ?? (done.outcome === "ADMITTED" || done.outcome === "REENTRY" ? "Enjoy the event." : GUEST_WORDS[done.outcome][2])}</p>
            </Answer>
            <span className="mt-4 block text-center text-soft">Tap for the next person</span>
          </button>
        ) : (
          <>
            <div className="flex items-start gap-3">
              {view !== "home" && <Button look="line" big aria-label="Back" onClick={home}><ArrowLeft className="size-6" aria-hidden /></Button>}
              <h1 className="self-center !text-4xl [overflow-wrap:anywhere] sm:!text-5xl">{view === "home" ? e.title : view === "ticket" ? "Show your ticket" : view === "lookup" ? "Find your name" : "Register"}</h1>
            </div>
            {!open ? <Note tone="wait" className="text-lg">{e.isActive ? e.schedule.message : "Check-in is switched off. Ask a member of staff."}</Note> : (
              <>
                {view === "home" && (
                  <div className="grid gap-4">
                    <Button look="main" big className="!min-h-24 !text-2xl" onClick={() => setView("ticket")}>I have a ticket</Button>
                    <Button big className="!min-h-20 !text-xl" onClick={() => setView("lookup")}>I registered but have no ticket</Button>
                    {e.allowSelfRegistration && <Button big className="!min-h-20 !text-xl" onClick={() => setView("walkin")}>I haven&rsquo;t registered</Button>}
                  </div>
                )}
                {view === "ticket" && (
                  <>
                    <Camera facing="user" className="aspect-square max-h-[60dvh] w-full" onCode={async (code) => {
                      if (busy) return;
                      setBusy(true);
                      try { await send({ action: "ticket", code }); } catch (error) { setProblem(failMessage(error)); } finally { setBusy(false); }
                    }} />
                    <p className="text-center text-lg">Hold the QR code on your phone or paper up to the camera.</p>
                  </>
                )}
                {view === "lookup" && (
                  <form noValidate autoComplete="off" className="grid gap-5" onSubmit={async (x) => {
                    x.preventDefault();
                    setBusy(true);
                    try { await send({ action: "lookup", ...Object.fromEntries(new FormData(x.currentTarget)) }); } catch (error) { setProblem(failMessage(error)); } finally { setBusy(false); }
                  }}>
                    <Field label="Email you registered with"><Input name="email" type="email" autoComplete="off" autoCapitalize="none" /></Field>
                    <Field label="Full name"><Input name="fullName" autoComplete="off" /></Field>
                    <Button type="submit" look="main" big busy={busy}>Check in</Button>
                  </form>
                )}
                {view === "walkin" && <PersonForm shared big event={e} submitLabel="Register and check in" onSubmit={(values) => send({ action: "walkin", ...values })} />}
                {problem && <Note tone="stop">{problem}</Note>}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
