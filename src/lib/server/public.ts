import { after } from "next/server";
import type { NextRequest } from "next/server";
import type { EventRecord } from "./access";
import { unsign } from "./auth";
import { loadEvent } from "./access";
import { sendConfirmation } from "./email";
import { emailConfig, siteUrl } from "./env";
import type { GuestRecord } from "./guests";
import { notFound } from "./http";
import { whenText } from "./views";

export async function requireEvent(slug: string): Promise<EventRecord> {
  const event = await loadEvent(slug);
  if (!event) throw notFound();
  return event;
}

export const GOOGLE_GUEST_COOKIE = "vc_guest";
export interface GoogleGuest {
  email: string;
  name: string;
  picture?: string;
  slug: string;
}
/** An attendee who proved their address with Google, for this event only. */
export function googleGuest(request: NextRequest, slug: string): GoogleGuest | null {
  const guest = unsign<GoogleGuest>("guest", request.cookies.get(GOOGLE_GUEST_COOKIE)?.value);
  return guest?.slug === slug ? guest : null;
}

/** Queues a confirmation after the response. Returns whether one will be attempted. */
export function confirmByEmail(request: NextRequest, event: EventRecord, guest: GuestRecord): boolean {
  if (!event.settings.sendConfirmations || !emailConfig()) return false;
  const mail = {
    to: guest.attendee.email,
    name: guest.attendee.fullName,
    eventTitle: event.title,
    when: whenText(event),
    ticketUrl: `${siteUrl(request)}/t/${guest.code}`,
    waitlisted: guest.status === "WAITLISTED",
  };
  after(() => sendConfirmation(mail));
  return true;
}
