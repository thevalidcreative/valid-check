"use client";

import { Printer } from "lucide-react";
import { useEvent } from "@/components/event";
import { Qr } from "@/components/qr";
import { Button } from "@/components/ui";

export default function Poster() {
  const { slug, access } = useEvent();
  if (!access) return null;
  const { event } = access;
  const url = `${window.location.origin}/checkin/${slug}`;
  return (
    <div className="grid gap-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-lg text-soft">Put this at the entrance. Guests scan it with their phone camera.</p>
        <Button look="main" onClick={() => window.print()}><Printer className="size-4" aria-hidden /> Print</Button>
      </div>
      <div className="mx-auto grid w-full max-w-2xl justify-items-center gap-8 rounded-lg border border-line bg-white p-8 text-center text-black sm:p-14 print:border-0">
        <p className="sign text-4xl [overflow-wrap:anywhere] sm:text-5xl">{event.title}</p>
        <Qr value={url} label="QR code for the event page" className="w-full max-w-sm" />
        <p className="sign text-3xl">{event.settings.selfCheckIn ? "Scan to check in" : "Scan to register"}</p>
        <p className="break-all">{url}</p>
      </div>
    </div>
  );
}
