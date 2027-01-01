"use client";

import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useEvent } from "@/components/event";
import { Qr } from "@/components/qr";
import { Button, Check, Empty, Failed, Field, Loading, Select } from "@/components/ui";
import { api } from "@/lib/client";
import type { FullGuest } from "@/lib/types";

/** Sizes in millimetres. Sheets hold several badges; a label printer feeds one per page. */
const PAPER = {
  a4: { name: "A4 sheet, 8 badges (95 × 68 mm)", page: "A4", margin: "12.5mm 10mm", w: 95, h: 68, columns: 2, per: 8 },
  letter: { name: "US Letter sheet, 6 badges (4 × 3 in)", page: "letter", margin: "25.4mm 6.35mm", w: 101.6, h: 76.2, columns: 2, per: 6 },
  label: { name: "Label roll, 62 × 100 mm", page: "100mm 62mm", margin: "0", w: 100, h: 62, columns: 1, per: 1 },
  small: { name: "Label roll, 36 × 89 mm", page: "89mm 36mm", margin: "0", w: 89, h: 36, columns: 1, per: 1 },
};
const BATCH = 200;

export default function BadgesPage() {
  const { slug, access } = useEvent();
  const only = useSearchParams().get("guest");
  const guests = useQuery({ queryKey: ["guests", slug], queryFn: () => api<FullGuest[]>(`/events/${slug}/guests`) });
  const [paper, setPaper] = useState<keyof typeof PAPER>("a4");
  const [who, setWho] = useState("all");
  const [qr, setQr] = useState(true);
  const [batch, setBatch] = useState(0);
  if (!access) return null;
  if (guests.isPending) return <Loading label="Loading guests" />;
  if (!guests.data) return <Failed error={guests.error} retry={() => guests.refetch()} />;
  const { event } = access;
  const p = PAPER[paper];
  const people = guests.data
    .filter((g) => g.status === "CONFIRMED" && (only ? g.id === only : who === "all" || (who === "due" ? !g.arrivedAt : g.ticketType === who)))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!people.length && who === "all") return <Empty title="No badges to print">Badges are made from confirmed guests. Add some guests first.</Empty>;
  const shown = people.slice(batch * BATCH, (batch + 1) * BATCH);
  const pages = Array.from({ length: Math.ceil(shown.length / p.per) }, (_, i) => shown.slice(i * p.per, (i + 1) * p.per));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <style>{`@page { size: ${p.page}; margin: ${p.margin}; } @media print { main { padding: 0 !important; max-width: none !important; } }`}</style>
      <div className="no-print grid gap-5">
        <div className="grid items-end gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Paper"><Select value={paper} onChange={(e) => setPaper(e.target.value as keyof typeof PAPER)}>{Object.entries(PAPER).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</Select></Field>
          {!only && (
            <Field label="Who">
              <Select value={who} onChange={(e) => { setWho(e.target.value); setBatch(0); }}>
                <option value="all">Everyone with a place</option><option value="due">Not arrived yet</option>
                {event.settings.ticketTypes.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
              </Select>
            </Field>
          )}
          {people.length > BATCH && (
            <Field label="Batch"><Select value={batch} onChange={(e) => setBatch(Number(e.target.value))}>
              {Array.from({ length: Math.ceil(people.length / BATCH) }, (_, i) => <option key={i} value={i}>{i * BATCH + 1} to {Math.min(people.length, (i + 1) * BATCH)}</option>)}
            </Select></Field>
          )}
        </div>
        <Check label="Include the ticket QR code" hint="So staff can scan a badge for re-entry. Anyone who photographs the code can open that ticket page, which shows the guest's name." checked={qr} onChange={(e) => setQr(e.target.checked)} />
        <div className="flex flex-wrap items-center gap-4">
          <Button look="main" disabled={!shown.length} onClick={() => window.print()}><Printer className="size-4" aria-hidden /> Print {shown.length} {shown.length === 1 ? "badge" : "badges"}</Button>
          <p className="text-sm text-soft">In the print window, set the scale to 100% and turn off headers and footers.</p>
        </div>
      </div>
      <div className="overflow-x-auto print:overflow-visible" role="region" aria-label="Badge preview" tabIndex={0}>
        {pages.map((group, i) => (
          <div key={i} className="mb-6 grid w-max gap-0 bg-white text-black print:mb-0" style={{ gridTemplateColumns: `repeat(${p.columns}, ${p.w}mm)`, breakAfter: i < pages.length - 1 ? "page" : undefined }}>
            {group.map((g) => <Badge key={g.id} guest={g} title={event.title} qr={qr && g.code ? `${window.location.origin}/t/${g.code}` : null} w={p.w} h={p.h} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

function Badge({ guest, title, qr, w, h }: { guest: FullGuest; title: string; qr: string | null; w: number; h: number }) {
  // Shrink long names to fit; the widest word decides, since words don't break.
  const room = w - 10 - (qr ? h * 0.45 : 0);
  const longest = Math.max(...guest.name.split(/\s+/).map((word) => word.length));
  const size = Math.min(h * 0.2, (room / Math.max(longest, 1)) * 1.3, guest.name.length > 24 ? h * 0.14 : 99);
  return (
    <div className="flex flex-col overflow-hidden border border-dashed border-neutral-300 print:border-transparent" style={{ width: `${w}mm`, height: `${h}mm`, padding: "4mm 5mm" }}>
      <p className="truncate font-semibold" style={{ fontSize: `${Math.max(2.6, h * 0.055)}mm` }}>{title}</p>
      <div className="flex min-h-0 flex-1 items-center gap-[3mm]">
        <p className="sign min-w-0 flex-1" style={{ fontSize: `${size}mm` }}>{guest.name}</p>
        {qr && <div style={{ width: `${h * 0.45}mm`, flex: "none" }}><Qr value={qr} label={`Ticket for ${guest.name}`} /></div>}
      </div>
      {guest.ticketType && <p className="truncate font-bold" style={{ fontSize: `${Math.max(3, h * 0.07)}mm` }}>{guest.ticketType}</p>}
    </div>
  );
}
