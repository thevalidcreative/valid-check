import type { z } from "zod";
import { ticketCode } from "../format";
import type { scanSchema } from "../schemas";
import type { Access } from "./access";
import { admit, type Method, type Outcome } from "./checkin";
import { prisma } from "./db";
import { adoptLegacyGuests, type GuestRecord } from "./guests";

export interface ScanResult {
  outcome: Outcome | "UNKNOWN";
  at?: Date;
  overCapacity?: boolean;
  guest?: { id: string; name: string; ticketType: string | null; picture: string | null };
}

export async function findGuest(access: Access, where: { code: string } | { id: string }): Promise<GuestRecord | null> {
  return prisma.registration.findFirst({ where: { ...where, checkInPageId: access.event.id }, include: { attendee: true } });
}

/** A ticket for a different event reads as unknown, without saying what it is for. */
export async function scan(access: Access, input: z.output<typeof scanSchema>, method: Method = input.code ? "SCAN" : "MANUAL"): Promise<ScanResult> {
  const { event, actor } = access;
  const code = input.code && ticketCode(input.code);
  let guest: GuestRecord | null = null;
  if (input.registrationId) {
    await adoptLegacyGuests(event.id);
    guest = await findGuest(access, { id: input.registrationId });
  } else if (code) guest = await findGuest(access, { code });
  if (!guest) return { outcome: "UNKNOWN" };

  const result = await admit(event, guest, {
    method,
    actor,
    clientId: input.clientId,
    at: input.at ? new Date(input.at) : undefined,
    enforceCapacity: method === "KIOSK",
  });
  return {
    outcome: result.outcome,
    at: result.at,
    overCapacity: result.overCapacity,
    guest: {
      id: guest.id,
      name: guest.attendee.fullName,
      ticketType: event.settings.ticketTypes.find((t) => t.id === guest.ticketTypeId)?.name ?? null,
      picture: guest.attendee.picture,
    },
  };
}
