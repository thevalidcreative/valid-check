import { randomBytes } from "node:crypto";
import { checkAnswers, type PersonInput } from "../schemas";
import { finalEnd, wallClock } from "../schedule";
import { loadEvent, type EventRecord } from "./access";
import { audit } from "./audit";
import { lockEvent, prisma, schemaReady, type Attendee, type Registration, type Tx } from "./db";
import { ApiError } from "./http";

export type GuestRecord = Registration & { attendee: Attendee };
export type Source = "SELF" | "ORGANIZER" | "IMPORT" | "WALK_IN" | "KIOSK";

const LONG_TX = { maxWait: 10_000, timeout: 20_000 };
export const inEventLock = <T>(eventId: string, work: (tx: Tx) => Promise<T>) =>
  prisma.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    return work(tx);
  }, LONG_TX);

/** 128 random bits: can't be guessed, and small enough for a quick-to-scan QR. */
export const newTicketCode = () => randomBytes(16).toString("base64url");

/**
 * People who checked in through the first release have no registration. Give them
 * one the first time the event is opened, so every screen sees a single list.
 */
export async function adoptLegacyGuests(eventId: string, db: Tx = prisma) {
  await db.$executeRaw`
    INSERT INTO "Registration" ("id", "checkInPageId", "attendeeId", "code", "source", "createdAt")
    SELECT gen_random_uuid()::text, c."checkInPageId", c."attendeeId",
           replace(gen_random_uuid()::text, '-', ''), 'LEGACY', min(c."checkedInAt")
    FROM "CheckIn" c
    WHERE c."checkInPageId" = ${eventId}
      AND NOT EXISTS (SELECT 1 FROM "Registration" r WHERE r."checkInPageId" = c."checkInPageId" AND r."attendeeId" = c."attendeeId")
    GROUP BY c."checkInPageId", c."attendeeId"
    ON CONFLICT DO NOTHING`;
}

export async function findByEmail(event: EventRecord, email: string, db: Tx = prisma): Promise<GuestRecord | null> {
  const found = await db.registration.findMany({
    where: { checkInPageId: event.id, attendee: { email: { equals: email, mode: "insensitive" } } },
    include: { attendee: true },
    orderBy: { createdAt: "asc" },
  });
  return found.find((r) => r.status !== "CANCELLED") ?? null;
}

/** Spots left for a ticket type and the event. A series has no overall limit: its capacity applies per session. */
async function isFull(tx: Tx, event: EventRecord, ticketTypeId: string | null): Promise<boolean> {
  const confirmed = (where: object) =>
    tx.registration.count({ where: { checkInPageId: event.id, status: "CONFIRMED", ...where } });
  if (event.capacity && !event.isRecurring && (await confirmed({})) >= event.capacity) return true;
  const type = event.settings.ticketTypes.find((t) => t.id === ticketTypeId);
  return !!type?.capacity && (await confirmed({ ticketTypeId })) >= type.capacity;
}

export interface RegisterResult {
  guest: GuestRecord;
  waitlisted: boolean;
}

export function validatePerson(event: EventRecord, input: PersonInput, source: Source) {
  const { settings } = event;
  const byOrganiser = source === "ORGANIZER" || source === "IMPORT";
  const fields: Record<string, string> = {};
  if (!byOrganiser) {
    if (event.collectPhone && !input.phone) fields.phone = "Enter a phone number";
    if (event.collectDOB && !input.dateOfBirth) fields.dateOfBirth = "Enter a date of birth";
    if (settings.consentText && !input.consent) fields.consent = "Tick the box to agree before registering";
  }
  if (input.ticketTypeId && !settings.ticketTypes.some((t) => t.id === input.ticketTypeId))
    fields.ticketTypeId = "Choose a ticket type from the list";
  if (!byOrganiser && settings.ticketTypes.length && !input.ticketTypeId) fields.ticketTypeId = "Choose a ticket type";
  const { clean, problems } = checkAnswers(settings.questions, input.answers);
  if (!byOrganiser) for (const [id, msg] of Object.entries(problems)) fields[`answers.${id}`] = msg;
  const first = Object.values(fields)[0];
  if (first) throw new ApiError(400, first, "INVALID", fields);
  return clean;
}

export async function registerIn(
  tx: Tx,
  event: EventRecord,
  input: PersonInput,
  source: Source,
  picture?: string | null,
): Promise<RegisterResult> {
  const answers = validatePerson(event, input, source);
  if (await findByEmail(event, input.email, tx))
    throw new ApiError(409, "This email address is already registered for the event.", "ALREADY_REGISTERED");

  const byOrganiser = source === "ORGANIZER" || source === "IMPORT";
  const full = !byOrganiser && (await isFull(tx, event, input.ticketTypeId ?? null));
  if (full && !event.settings.waitlistEnabled)
    throw new ApiError(409, input.ticketTypeId ? "No places are left for this ticket type." : "This event is full.", "FULL");

  const agreed = !byOrganiser && event.settings.consentText;
  const guest = await tx.registration.create({
    data: {
      checkInPage: { connect: { id: event.id } },
      // Always a new Attendee: a record is never shared between events or organisers.
      attendee: {
        create: {
          email: input.email,
          fullName: input.fullName,
          phone: input.phone ?? null,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
          picture: picture ?? null,
        },
      },
      ...(input.ticketTypeId ? { ticketType: { connect: { id: input.ticketTypeId } } } : {}),
      code: newTicketCode(),
      status: full ? "WAITLISTED" : "CONFIRMED",
      source,
      answers,
      consentText: agreed || null,
      consentAt: agreed ? new Date() : null,
    },
    include: { attendee: true },
  });
  return { guest, waitlisted: full };
}

export const register = (event: EventRecord, input: PersonInput, source: Source, picture?: string | null) =>
  inEventLock(event.id, (tx) => registerIn(tx, event, input, source, picture));

/** Gives freed places to the people who have waited longest. Returns how many moved up. */
export async function promoteWaiting(tx: Tx, event: EventRecord): Promise<number> {
  const waiting = await tx.registration.findMany({
    where: { checkInPageId: event.id, status: "WAITLISTED" },
    orderBy: { createdAt: "asc" },
    select: { id: true, ticketTypeId: true },
  });
  let moved = 0;
  for (const person of waiting) {
    if (await isFull(tx, event, person.ticketTypeId)) continue;
    await tx.registration.update({ where: { id: person.id }, data: { status: "CONFIRMED" } });
    moved++;
  }
  return moved;
}

/**
 * Before editing someone, make sure the record belongs to this event alone. The
 * first release shared one Attendee row between every organiser using the same
 * email address, so an edit here would otherwise show up in somebody else's list.
 */
export async function ownAttendee(tx: Tx, guest: GuestRecord): Promise<string> {
  const shared = await tx.attendee.count({
    where: {
      id: guest.attendeeId,
      OR: [
        { checkIns: { some: { checkInPageId: { not: guest.checkInPageId } } } },
        { registrations: { some: { checkInPageId: { not: guest.checkInPageId } } } },
      ],
    },
  });
  if (!shared) return guest.attendeeId;
  const { email, fullName, phone, dateOfBirth, picture, createdAt } = guest.attendee;
  const copy = await tx.attendee.create({ data: { email, fullName, phone, dateOfBirth, picture, createdAt } });
  await tx.checkIn.updateMany({
    where: { checkInPageId: guest.checkInPageId, attendeeId: guest.attendeeId },
    data: { attendeeId: copy.id },
  });
  await tx.registration.update({ where: { id: guest.id }, data: { attendeeId: copy.id } });
  return copy.id;
}

/** Erases people from one event, and altogether when no other event refers to them. */
export async function erasePeople(tx: Tx, eventId: string, attendeeIds: string[]) {
  await tx.checkIn.deleteMany({ where: { checkInPageId: eventId, attendeeId: { in: attendeeIds } } });
  if (await schemaReady()) {
    await tx.registration.deleteMany({ where: { checkInPageId: eventId, attendeeId: { in: attendeeIds } } });
    await tx.attendee.deleteMany({ where: { id: { in: attendeeIds }, checkIns: { none: {} }, registrations: { none: {} } } });
  } else {
    await tx.attendee.deleteMany({ where: { id: { in: attendeeIds }, checkIns: { none: {} } } });
  }
}

export async function everyoneIn(tx: Tx, eventId: string): Promise<string[]> {
  const entered = await tx.checkIn.findMany({ where: { checkInPageId: eventId }, select: { attendeeId: true }, distinct: ["attendeeId"] });
  const registered = (await schemaReady())
    ? await tx.registration.findMany({ where: { checkInPageId: eventId }, select: { attendeeId: true } })
    : [];
  return [...new Set([...entered, ...registered].map((r) => r.attendeeId))];
}

export async function eraseEveryone(event: EventRecord, reason: "RETENTION" | "REQUEST"): Promise<number> {
  return inEventLock(event.id, async (tx) => {
    const ids = await everyoneIn(tx, event.id);
    if (!ids.length) return 0;
    await erasePeople(tx, event.id, ids);
    await audit(event, "ATTENDEES_ERASED", { count: ids.length, reason }, tx);
    return ids.length;
  });
}

/** When this event's attendee data is due to be erased, or null if never. */
export function eraseDueAt(event: EventRecord): Date | null {
  const end = event.settings.retentionDays && finalEnd(event);
  return end ? new Date(end.getTime() + event.settings.retentionDays! * 86_400_000) : null;
}

/** Erases attendee data for every event past its retention date. Safe to run repeatedly. */
export async function runRetention(now = new Date()): Promise<{ events: number; people: number }> {
  const result = { events: 0, people: 0 };
  if (!(await schemaReady())) return result;
  const candidates = await prisma.checkInPage.findMany({
    where: {
      settings: { retentionDays: { not: null } },
      OR: [{ registrations: { some: {} } }, { checkIns: { some: {} } }],
    },
    select: { slug: true },
  });
  for (const { slug } of candidates) {
    const event = await loadEvent(slug);
    const due = event && eraseDueAt(event);
    if (!due || due > wallClock(now, event.settings.timezone)) continue;
    const people = await eraseEveryone(event, "RETENTION");
    if (people) result.events++;
    result.people += people;
  }
  await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date(now.getTime() - 86_400_000) } } });
  return result;
}

