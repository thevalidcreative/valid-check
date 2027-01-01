import type { NextRequest } from "next/server";
import { distanceMetres } from "../geo";
import { localDateKey, sessionStatus } from "../schedule";
import type { EventRecord } from "./access";
import { audit } from "./audit";
import { prisma, schemaReady, type Tx } from "./db";
import { inEventLock, type GuestRecord } from "./guests";
import { ApiError, clientIp, maskIp } from "./http";

export type Method = "SELF" | "SCAN" | "MANUAL" | "KIOSK" | "WALK_IN";
export type Outcome = "ADMITTED" | "REENTRY" | "ALREADY_IN" | "NO_REENTRY" | "WAITLISTED" | "CANCELLED";

export interface AdmitResult {
  outcome: Outcome;
  checkInId?: string;
  /** When they came in: now, or earlier for ALREADY_IN. */
  at?: Date;
  overCapacity?: boolean;
}

export const admitted = (o: Outcome) => o === "ADMITTED" || o === "REENTRY";

interface Entry {
  id: string;
  attendeeId: string;
  checkedInAt: Date;
  detail?: { sessionKey: string; checkedOutAt: Date | null } | null;
}

/** Does this entry count towards the given session? Entries from the first release have no detail row. */
export const inSession = (event: EventRecord, entry: Entry, sessionKey: string) =>
  !event.isRecurring ||
  (entry.detail?.sessionKey ?? localDateKey(entry.checkedInAt, event.settings.timezone)) === sessionKey;

async function entriesOf(tx: Tx, event: EventRecord, attendeeId: string | undefined, sessionKey: string): Promise<Entry[]> {
  const rows = await tx.checkIn.findMany({
    where: {
      checkInPageId: event.id,
      ...(attendeeId ? { attendeeId } : {}),
      // A session spans at most two dates; the margin covers every time zone.
      ...(event.isRecurring
        ? { checkedInAt: { gte: new Date(Date.parse(sessionKey) - 86_400_000), lte: new Date(Date.parse(sessionKey) + 3 * 86_400_000) } }
        : {}),
    },
    orderBy: { checkedInAt: "desc" },
    include: (await schemaReady()) ? { detail: true } : undefined,
  });
  return (rows as Entry[]).filter((r) => inSession(event, r, sessionKey));
}

/** One person's state right now, without loading the whole event. */
export async function isInside(event: EventRecord, attendeeId: string): Promise<boolean> {
  const { sessionKey } = sessionStatus(event, event.settings.timezone, new Date());
  return (await entriesOf(prisma, event, attendeeId, sessionKey)).some((e) => !e.detail?.checkedOutAt);
}

export interface AdmitOptions {
  method: Method;
  actor?: string;
  clientId?: string;
  /** When the scan happened, for scans made offline. */
  at?: Date;
  /** Attendees checking themselves in are held to capacity; staff get a warning instead. */
  enforceCapacity?: boolean;
  request?: NextRequest;
}

/** Offline scans may arrive late, but not from the future or the distant past. */
function trustedTime(at: Date | undefined): Date {
  const now = Date.now();
  if (!at || isNaN(at.getTime())) return new Date(now);
  return new Date(Math.min(now, Math.max(at.getTime(), now - 7 * 86_400_000)));
}

export async function admitIn(
  tx: Tx,
  event: EventRecord,
  person: { attendeeId: string; status?: GuestRecord["status"]; id?: string },
  options: AdmitOptions,
): Promise<AdmitResult> {
  if (person.status === "WAITLISTED") return { outcome: "WAITLISTED" };
  if (person.status === "CANCELLED") return { outcome: "CANCELLED" };
  const ready = await schemaReady();
  const at = trustedTime(options.at);

  if (ready && options.clientId) {
    // The scanner resends until it hears back, so the same scan can arrive twice.
    const replay = await tx.checkInDetail.findUnique({ where: { clientId: options.clientId }, include: { checkIn: true } });
    if (replay && replay.checkIn.attendeeId === person.attendeeId)
      return { outcome: "ADMITTED", checkInId: replay.checkInId, at: replay.checkIn.checkedInAt };
  }

  const { sessionKey } = sessionStatus(event, event.settings.timezone, at);
  const mine = await entriesOf(tx, event, person.attendeeId, sessionKey);
  const inside = mine.find((e) => !e.detail?.checkedOutAt);
  if (inside) return { outcome: "ALREADY_IN", checkInId: inside.id, at: inside.checkedInAt };
  if (mine.length && !event.settings.allowReentry) return { outcome: "NO_REENTRY", at: mine[0].checkedInAt };

  let overCapacity = false;
  if (event.capacity && !mine.length) {
    const arrived = new Set((await entriesOf(tx, event, undefined, sessionKey)).map((e) => e.attendeeId)).size;
    overCapacity = arrived >= event.capacity;
    if (overCapacity && options.enforceCapacity)
      throw new ApiError(409, event.isRecurring ? "Today's session is full." : "This event is full.", "FULL");
  }

  const entry = await tx.checkIn.create({
    data: {
      checkInPageId: event.id,
      attendeeId: person.attendeeId,
      checkedInAt: at,
      // Only self check-ins: for staff scans this would describe the scanner.
      ipAddress: options.method === "SELF" && options.request ? maskIp(clientIp(options.request)) : null,
      ...(ready
        ? { detail: { create: { sessionKey, method: options.method, actor: options.actor ?? null, clientId: options.clientId ?? null } } }
        : {}),
    },
  });
  await audit(event, mine.length ? "REENTRY" : "CHECK_IN", { method: options.method, by: options.actor ?? "attendee", registration: person.id ?? null }, tx);
  return { outcome: mine.length ? "REENTRY" : "ADMITTED", checkInId: entry.id, at, overCapacity };
}

export const admit = (event: EventRecord, person: Parameters<typeof admitIn>[2], options: AdmitOptions) =>
  inEventLock(event.id, (tx) => admitIn(tx, event, person, options));

export async function checkOut(event: EventRecord, guest: GuestRecord, actor: string): Promise<Date> {
  return inEventLock(event.id, async (tx) => {
    const { sessionKey } = sessionStatus(event, event.settings.timezone, new Date());
    const inside = (await entriesOf(tx, event, guest.attendeeId, sessionKey)).find((e) => !e.detail?.checkedOutAt);
    if (!inside) throw new ApiError(409, "They aren't checked in.", "NOT_IN");
    const now = new Date();
    await tx.checkInDetail.upsert({
      where: { checkInId: inside.id },
      update: { checkedOutAt: now },
      create: { checkInId: inside.id, sessionKey, method: "MANUAL", checkedOutAt: now },
    });
    await audit(event, "CHECK_OUT", { by: actor, registration: guest.id }, tx);
    return now;
  });
}

/** Takes back a mistaken check-in. */
export async function undoEntry(event: EventRecord, guest: GuestRecord, actor: string) {
  await inEventLock(event.id, async (tx) => {
    const { sessionKey } = sessionStatus(event, event.settings.timezone, new Date());
    const [latest] = await entriesOf(tx, event, guest.attendeeId, sessionKey);
    if (!latest) throw new ApiError(409, "They aren't checked in.", "NOT_IN");
    if (latest.detail?.checkedOutAt) await tx.checkInDetail.update({ where: { checkInId: latest.id }, data: { checkedOutAt: null } });
    else await tx.checkIn.delete({ where: { id: latest.id } });
    await audit(event, "CHECK_IN_UNDONE", { by: actor, registration: guest.id }, tx);
  });
}

/** Self check-in is held to the event's hours. Door staff can admit people at any time. */
export function requireOpen(event: EventRecord) {
  if (!event.isActive) throw new ApiError(403, "Check-in is switched off for this event.", "INACTIVE");
  const status = sessionStatus(event, event.settings.timezone, new Date());
  if (status.state !== "OPEN") throw new ApiError(403, status.message, status.state);
}

/**
 * Compares the position the phone reports with the venue. Anyone can make a
 * browser report any position, so this discourages casual remote check-ins and
 * proves nothing. The interface says so.
 */
export function requireNearby(event: EventRecord, latitude?: number, longitude?: number) {
  if (!event.requireLocation || event.latitude === null || event.longitude === null) return;
  if (latitude === undefined || longitude === undefined)
    throw new ApiError(403, "Share your location to check in, or ask a member of staff.", "LOCATION_NEEDED");
  const away = distanceMetres(event.latitude, event.longitude, latitude, longitude);
  const radius = event.radius ?? 100;
  if (away > radius)
    throw new ApiError(403, `Your phone reports that you're outside the venue area. Move closer, or ask a member of staff.`, "TOO_FAR");
}

