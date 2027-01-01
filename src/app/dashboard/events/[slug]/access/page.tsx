"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CopyButton, useEvent } from "@/components/event";
import { Qr } from "@/components/qr";
import { Button, Failed, Field, Input, Loading, Note, Select } from "@/components/ui";
import { ApiFail, api, failMessage } from "@/lib/client";
import { dateIn } from "@/lib/format";

const ROLES = {
  SCANNER: ["Scanner", "Scan, search by name and check out. Sees names, not contact details."],
  LEAD: ["Door lead", "Everything a scanner does, plus walk-ins, undoing mistakes and the kiosk."],
  KIOSK: ["Kiosk", "For a tablet at the entrance. Guests check themselves in, and it never shows the list."],
  VIEWER: ["Viewer", "Needs an account. Sees the live dashboard and the full guest list, and can export it."],
  MANAGER: ["Manager", "Needs an account. Also edits the event and its guests. Can't delete it or manage staff."],
} as const;
type RoleId = keyof typeof ROLES;
interface AccessList {
  links: { id: string; label: string; role: RoleId; expiresAt: string; lastUsedAt: string | null }[];
  members: { id: string; role: RoleId; name: string | null; email: string }[];
}

export default function AccessPage() {
  const { slug } = useEvent();
  const list = useQuery({ queryKey: ["access", slug], queryFn: () => api<AccessList>(`/events/${slug}/access`) });
  const [role, setRole] = useState<RoleId>("SCANNER");
  const [made, setMade] = useState<{ url: string; role: RoleId; label: string } | null>(null);
  const [problem, setProblem] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [busy, setBusy] = useState("");
  const [asking, setAsking] = useState("");

  const remove = async (id: string) => {
    setBusy(id);
    setProblem(null);
    try {
      await api(`/events/${slug}/access/${id}`, { method: "DELETE" });
      setAsking("");
      await list.refetch();
    } catch (error) {
      setProblem({ message: failMessage(error), fields: {} });
    } finally {
      setBusy("");
    }
  };
  const row = (id: string, name: string, detail: string, action: string) => (
    <li key={id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0"><p className="font-semibold [overflow-wrap:anywhere]">{name}</p><p className="text-sm text-soft">{detail}</p></div>
      {asking === id ? (
        <div className="flex gap-2"><Button look="stop" busy={busy === id} onClick={() => remove(id)}>{action}</Button><Button onClick={() => setAsking("")}>Keep</Button></div>
      ) : <Button onClick={() => setAsking(id)} aria-label={`${action} ${name}`}>{action}</Button>}
    </li>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
      <section className="grid content-start gap-5">
        <h2>Give someone access</h2>
        {made ? (
          <div className="panel grid gap-4 p-5">
            <p><strong>{made.label}</strong> can now open this link. Copy it now, because it can&rsquo;t be shown again.</p>
            <Qr value={made.url} label={`Access link for ${made.label}`} className="w-52 rounded-md" />
            <p className="break-all rounded-md bg-sunk p-3 text-sm">{made.url}</p>
            <div className="flex flex-wrap gap-2"><CopyButton text={made.url} look="main" /><Button onClick={() => setMade(null)}>Done</Button></div>
            <p className="text-sm text-soft">{made.role === "VIEWER" || made.role === "MANAGER" ? "It works once, for the first person who signs in with it." : "Anyone who has the link can use it until it expires or you turn it off."}</p>
          </div>
        ) : (
          <form className="grid gap-5" noValidate onSubmit={async (e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            setBusy("new");
            setProblem(null);
            try {
              const { url } = await api<{ url: string }>(`/events/${slug}/access`, { body: { ...body, role } });
              setMade({ url, role, label: body.label });
              list.refetch();
            } catch (error) {
              setProblem({ message: failMessage(error), fields: error instanceof ApiFail ? error.fields : {} });
            } finally {
              setBusy("");
            }
          }}>
            <Field label="Who is it for?" hint="Shown next to the entries they make." error={problem?.fields.label}><Input name="label" placeholder="Main entrance" maxLength={80} /></Field>
            <fieldset className="grid gap-2">
              <legend className="mb-1 font-semibold">What can they do?</legend>
              {(Object.keys(ROLES) as RoleId[]).map((id) => (
                <label key={id} className="flex gap-3 rounded-md border border-line bg-panel p-3 has-[:checked]:border-ink">
                  <input type="radio" name="role" value={id} checked={role === id} onChange={() => setRole(id)} className="mt-0.5" />
                  <span><span className="font-semibold">{ROLES[id][0]}</span><span className="block text-sm text-soft">{ROLES[id][1]}</span></span>
                </label>
              ))}
            </fieldset>
            <Field label="Link works for"><Select name="days" defaultValue="7" className="max-w-40"><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></Select></Field>
            {problem && !Object.keys(problem.fields).length && <Note tone="stop">{problem.message}</Note>}
            <Button type="submit" look="main" busy={busy === "new"} className="justify-self-start">Create link</Button>
          </form>
        )}
      </section>
      <section className="grid content-start gap-5">
        <h2>Who has access</h2>
        {list.isPending ? <Loading label="Loading access" /> : !list.data ? <Failed error={list.error} retry={() => list.refetch()} /> : !list.data.links.length && !list.data.members.length ? (
          <p className="text-soft">Only you, so far.</p>
        ) : (
          <ul className="panel divide-y divide-line">
            {list.data.members.map((m) => row(m.id, m.name || m.email, `${ROLES[m.role][0]}, ${m.email}`, "Remove"))}
            {list.data.links.map((l) => row(l.id, l.label, `${ROLES[l.role][0]} link, until ${dateIn(l.expiresAt)}${l.lastUsedAt ? "" : ", not opened yet"}`, "Turn off"))}
          </ul>
        )}
      </section>
    </div>
  );
}
