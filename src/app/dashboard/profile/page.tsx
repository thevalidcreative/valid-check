"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/components/shell";
import { Button, Failed, Field, Input, Loading, Note } from "@/components/ui";
import { ApiFail, api, failMessage } from "@/lib/client";

const ACTIONS: Record<string, string> = {
  EVENT_CREATED: "Created an event", EVENT_UPDATED: "Changed event settings", EVENT_DELETED: "Deleted an event", CHECK_IN: "Checked someone in", REENTRY: "Let someone back in",
  CHECK_OUT: "Checked someone out", CHECK_IN_UNDONE: "Undid a check-in", GUEST_ADDED: "Added a guest", GUEST_UPDATED: "Changed a guest", GUEST_ERASED: "Erased a guest",
  GUESTS_IMPORTED: "Imported guests", ATTENDEES_ERASED: "Erased every guest", EXPORTED: "Exported a list", LINK_CREATED: "Created an access link", LINK_REVOKED: "Turned off an access link",
  MEMBER_JOINED: "A team member joined", MEMBER_REMOVED: "Removed a team member",
};
interface Log { items: { id: string; action: string; metadata: Record<string, unknown> | null; createdAt: string }[]; page: number; pages: number }

function useForm(save: (body: Record<string, string>) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setProblem(null);
    try {
      await save(Object.fromEntries(new FormData(form)) as Record<string, string>);
      form.reset();
    } catch (error) {
      setProblem({ message: failMessage(error), fields: error instanceof ApiFail ? error.fields : {} });
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, onSubmit };
}

export default function ProfilePage() {
  const me = useMe();
  const client = useQueryClient();
  const removed = useSearchParams().get("password") === "removed";
  const [page, setPage] = useState(1);
  const log = useQuery({ queryKey: ["audit", page], queryFn: () => api<Log>(`/audit?page=${page}`), placeholderData: (old) => old });
  const refresh = () => client.invalidateQueries({ queryKey: ["me"] });
  const name = useForm(async (body) => { await api("/account", { method: "PATCH", body }); await refresh(); toast("Name saved"); });
  const password = useForm(async (body) => { await api("/account/password", { body }); await refresh(); toast("Password saved. Other devices have been signed out"); });
  const user = me.data?.user;
  if (!user) return null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10">
      <h1>Account and activity</h1>
      {removed && !user.hasPassword && <Note tone="wait">Someone had set a password for this email without proving it was theirs. Now that you&rsquo;ve signed in with Google, that password no longer works. If it was you, set it again below.</Note>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
        <div className="grid content-start gap-10">
          <form key={user.name} className="grid gap-4" noValidate onSubmit={name.onSubmit}>
            <h2>Your details</h2>
            <p className="text-soft [overflow-wrap:anywhere]">You sign in as {user.email}.</p>
            <Field label="Name" error={name.problem?.fields.name ?? (name.problem?.message)}><Input name="name" defaultValue={user.name ?? ""} autoComplete="name" /></Field>
            <Button type="submit" busy={name.busy} className="justify-self-start">Save name</Button>
          </form>
          <form className="grid gap-4" noValidate onSubmit={password.onSubmit}>
            <h2>{user.hasPassword ? "Change your password" : "Set a password"}</h2>
            <input type="hidden" name="username" autoComplete="username" value={user.email} readOnly />
            {user.hasPassword && <Field label="Current password" error={password.problem?.fields.currentPassword}><Input name="currentPassword" type="password" autoComplete="current-password" /></Field>}
            <Field label="New password" hint="At least 10 characters. Your other devices will be signed out." error={password.problem?.fields.newPassword}><Input name="newPassword" type="password" autoComplete="new-password" /></Field>
            {password.problem && !Object.keys(password.problem.fields).length && <Note tone="stop">{password.problem.message}</Note>}
            <Button type="submit" busy={password.busy} className="justify-self-start">Save password</Button>
          </form>
        </div>
        <section className="grid content-start gap-4">
          <h2>Activity on your events</h2>
          {log.isPending ? <Loading label="Loading activity" /> : !log.data ? <Failed error={log.error} retry={() => log.refetch()} /> : log.data.items.length === 0 ? <p className="text-soft">Nothing yet. Changes to your events are listed here.</p> : (
            <>
              <ul className="divide-y divide-line border-y border-line">
                {log.data.items.map((i) => {
                  const by = typeof i.metadata?.by === "string" ? i.metadata.by : null;
                  return (
                    <li key={i.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
                      <span>{ACTIONS[i.action] ?? i.action.toLowerCase().replaceAll("_", " ")}{by && <span className="text-soft">, by {by}</span>}</span>
                      <time dateTime={i.createdAt} className="num text-sm text-soft">{new Date(i.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time>
                    </li>
                  );
                })}
              </ul>
              {log.data.pages > 1 && (
                <div className="flex items-center justify-between gap-3">
                  <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button>
                  <span className="num text-sm text-soft">Page {log.data.page} of {log.data.pages}</span>
                  <Button disabled={page >= log.data.pages} onClick={() => setPage(page + 1)}>Older</Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
