"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useEvent } from "@/components/event";
import { EventForm } from "@/components/event-form";
import { useMe } from "@/components/shell";
import { Button, Dialog, Field, Input, Note } from "@/components/ui";
import { api, failMessage } from "@/lib/client";
import { dateIn } from "@/lib/format";
import type { EventDetail } from "@/lib/types";

export default function SettingsPage() {
  const { slug, access } = useEvent();
  const me = useMe();
  const router = useRouter();
  const client = useQueryClient();
  const [confirm, setConfirm] = useState<"erase" | "delete" | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (!access) return null;
  const { event, role, upgraded } = access;
  const { id: _id, schedule: _s, eraseDue, ...values } = event;
  void _id;
  void _s;
  const close = () => { setConfirm(null); setTyped(""); setProblem(""); };

  return (
    <div className="grid gap-12">
      {eraseDue && <Note>Guest details will be erased automatically on {dateIn(eraseDue)}.</Note>}
      <EventForm
        initial={values}
        upgraded={upgraded}
        emailReady={!!me.data?.email}
        submitLabel="Save changes"
        onSubmit={async (v) => {
          const { settings, ...basics } = v;
          const saved = await api<EventDetail>(`/events/${slug}`, { method: "PATCH", body: upgraded ? { ...basics, settings } : basics });
          client.setQueryData(["event", saved.slug], { ...access, event: saved });
          client.invalidateQueries({ queryKey: ["events"] });
          toast("Saved");
          if (saved.slug !== slug) router.replace(`/dashboard/events/${saved.slug}/settings`);
        }}
      />
      {role === "OWNER" && (
        <section className="grid gap-5 border-t border-line pt-8 lg:grid-cols-[15rem_1fr] lg:gap-6">
          <h2>Erase and delete</h2>
          <div className="grid gap-4">
            {upgraded && (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-md"><p className="font-semibold">Erase every guest</p><p className="text-sm text-soft">Deletes everyone&rsquo;s details and entry times. The event stays.</p></div>
                <Button look="stop" onClick={() => setConfirm("erase")}>Erase guests</Button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-md"><p className="font-semibold">Delete the event</p><p className="text-sm text-soft">Deletes the event, its guests and its staff links. Tickets stop working.</p></div>
              <Button look="stop" onClick={() => setConfirm("delete")}>Delete event</Button>
            </div>
          </div>
        </section>
      )}
      <Dialog
        open={!!confirm} onClose={close}
        title={confirm === "delete" ? "Delete this event?" : "Erase every guest?"}
        description="This can't be undone. Export the guest list first if you might need it."
      >
        <form className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setProblem("");
          try {
            if (confirm === "delete") {
              await api(`/events/${slug}`, { method: "DELETE" });
              client.invalidateQueries({ queryKey: ["events"] });
              toast(`${event.title} deleted`);
              router.replace("/dashboard");
            } else {
              const { erased } = await api<{ erased: number }>(`/events/${slug}/erase`, { body: {} });
              client.invalidateQueries();
              toast(`${erased} ${erased === 1 ? "guest" : "guests"} erased`);
              close();
            }
          } catch (error) {
            setProblem(failMessage(error));
          } finally {
            setBusy(false);
          }
        }}>
          <Field label={<>Type <strong className="select-all">{event.title}</strong> to confirm</>}><Input autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
          {problem && <Note tone="stop">{problem}</Note>}
          <Button type="submit" look="stop" busy={busy} disabled={typed.trim() !== event.title.trim()}>{confirm === "delete" ? "Delete event" : "Erase guests"}</Button>
        </form>
      </Dialog>
    </div>
  );
}
