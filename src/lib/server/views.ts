import { localDateKey, sessionStatus } from "../schedule";
import type { EventRecord } from "./access";
import { inSession } from "./checkin";
import { prisma, schemaReady, type Attendee, type Registration } from "./db";
import { adoptLegacyGuests, eraseDueAt } from "./guests";

export interface EntryView {
  id: string;
  guestId: string;
  name: string;
  in: Date;
  out: Date | null;
  method: string | null;
  by: string | null;
  session: string;
}

export interface GuestView {
  id: string;
  name: string;
  ticketType: string | null;
  status: "CONFIRMED" | "WAITLISTED" | "CANCELLED";
  picture: string | null;
  inside: boolean;
  arrivedAt: Date | null;
  leftAt: Date | null;
}
export interface FullGuestView extends GuestView {
  email: string;
  phone: string | null;
  dateOfBirth: string | null;
  answers: Record<string, string | boolean>;
  source: string;
  code: string | null;
  registeredAt: Date;
  consentAt: Date | null;
  entries: number;
}

type Row = { registration: Registration | null; attendee: Attendee };

export interface Attendance {
  guests: FullGuestView[];
  /** Entries in the chosen session, newest first. */
  entries: EntryView[];
  /** Every session that has entries, newest first. */
  sessions: string[];
  session: string;
}

/** Loads one event's people and entries, and works out who is inside. */
export async function loadAttendance(event: EventRecord, chosen?: string | null): Promise<Attendance> {
  const ready = await schemaReady();
  const tz = event.settings.timezone;
  const session = chosen || sessionStatus(event, tz, new Date()).sessionKey;

  if (ready) await adoptLegacyGuests(event.id);
  const checkIns = await prisma.checkIn.findMany({
    where: { checkInPageId: event.id },
    orderBy: { checkedInAt: "desc" },
    include: ready ? { detail: true } : undefined,
  }) as (Awaited<ReturnType<typeof prisma.checkIn.findMany>>[number] & {
    detail?: { sessionKey: string; checkedOutAt: Date | null; method: string; actor: string | null } | null;
  })[];

  const rows: Row[] = ready
    ? (
        await prisma.registration.findMany({
          where: { checkInPageId: event.id },
          include: { attendee: true },
          orderBy: { createdAt: "desc" },
        })
      ).map(({ attendee, ...registration }) => ({ registration, attendee }))
    : (await prisma.attendee.findMany({ where: { checkIns: { some: { checkInPageId: event.id } } } })).map((attendee) => ({ registration: null, attendee }));

  const keyOf = (c: (typeof checkIns)[number]) => c.detail?.sessionKey ?? localDateKey(c.checkedInAt, tz);
  const mine = new Map<string, typeof checkIns>();
  for (const c of checkIns) {
    const list = mine.get(c.attendeeId);
    if (list) list.push(c);
    else mine.set(c.attendeeId, [c]);
  }
  const typeName = new Map(event.settings.ticketTypes.map((t) => [t.id, t.name]));

  const guests = rows.map(({ registration: r, attendee: a }): FullGuestView => {
    const all = mine.get(a.id) ?? [];
    const now = all.filter((c) => inSession(event, c, session));
    const open = now.find((c) => !c.detail?.checkedOutAt);
    return {
      id: r?.id ?? a.id,
      name: a.fullName,
      email: a.email,
      phone: a.phone,
      dateOfBirth: a.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      picture: a.picture,
      ticketType: (r?.ticketTypeId && typeName.get(r.ticketTypeId)) || null,
      status: r?.status ?? "CONFIRMED",
      source: r?.source ?? "LEGACY",
      answers: (r?.answers as FullGuestView["answers"]) ?? {},
      code: r?.code ?? null,
      registeredAt: r?.createdAt ?? a.createdAt,
      consentAt: r?.consentAt ?? null,
      inside: !!open,
      arrivedAt: now.length ? now[now.length - 1].checkedInAt : null,
      leftAt: !open && now.length ? (now[0].detail?.checkedOutAt ?? null) : null,
      entries: all.length,
    };
  });

  const guestOf = new Map(rows.map((r) => [r.attendee.id, { id: r.registration?.id ?? r.attendee.id, name: r.attendee.fullName }]));
  const entries = checkIns
    .filter((c) => inSession(event, c, session))
    .map((c): EntryView => ({
      id: c.id,
      guestId: guestOf.get(c.attendeeId)?.id ?? "",
      name: guestOf.get(c.attendeeId)?.name ?? "Unknown",
      in: c.checkedInAt,
      out: c.detail?.checkedOutAt ?? null,
      method: c.detail?.method ?? null,
      by: c.detail?.actor ?? null,
      session: keyOf(c),
    }));
  const sessions = event.isRecurring ? [...new Set([session, ...checkIns.map(keyOf)])].sort().reverse() : [session];
  return { guests, entries, sessions, session };
}

/** What door staff see: enough to recognise and admit someone, no contact details. */
export const doorView = ({ id, name, ticketType, status, picture, inside, arrivedAt, leftAt }: GuestView): GuestView => ({
  id, name, ticketType, status, picture, inside, arrivedAt, leftAt,
});

const BUCKET = 15 * 60_000;
export function summarise(event: EventRecord, a: Attendance) {
  const confirmed = a.guests.filter((g) => g.status === "CONFIRMED");
  const arrived = a.guests.filter((g) => g.arrivedAt);

  // First arrivals only, so re-entries don't inflate the trend.
  const counts = new Map<number, number>();
  for (const g of arrived) {
    const slot = Math.floor(g.arrivedAt!.getTime() / BUCKET) * BUCKET;
    counts.set(slot, (counts.get(slot) ?? 0) + 1);
  }
  const slots = [...counts.keys()].sort((x, y) => x - y);
  const arrivals: { at: Date; count: number }[] = [];
  if (slots.length) {
    const last = slots[slots.length - 1];
    // At most a day of bars; a longer span keeps its most recent part.
    for (let t = Math.max(slots[0], last - 95 * BUCKET); t <= last; t += BUCKET) arrivals.push({ at: new Date(t), count: counts.get(t) ?? 0 });
  }
  const byTicket = event.settings.ticketTypes.map((t) => ({
    name: t.name,
    capacity: t.capacity,
    registered: confirmed.filter((g) => g.ticketType === t.name).length,
    arrived: arrived.filter((g) => g.ticketType === t.name).length,
  }));
  return {
    registered: confirmed.length,
    waitlisted: a.guests.filter((g) => g.status === "WAITLISTED").length,
    arrived: arrived.length,
    inside: a.guests.filter((g) => g.inside).length,
    capacity: event.capacity,
    arrivals,
    byTicket,
  };
}

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const clock = (d: Date | null) => d?.toISOString().slice(11, 16) ?? null;

/** The event as its organisers see and edit it. */
export function eventView(event: EventRecord) {
  const { settings, organizerId: _owner, ...e } = event;
  void _owner;
  const due = eraseDueAt(event);
  return {
    ...e,
    eventDate: day(e.eventDate)!,
    recurrenceEnd: day(e.recurrenceEnd),
    startTime: clock(e.startTime),
    endTime: clock(e.endTime),
    settings: { ...settings, ticketTypes: settings.ticketTypes.map(({ id, name, capacity }) => ({ id, name, capacity })) },
    schedule: sessionStatus(event, settings.timezone, new Date()),
    eraseDue: day(due),
  };
}

/** The event as anyone with the link sees it. No counts, no owner, no venue coordinates. */
export function publicEventView(event: EventRecord, ready: boolean) {
  const { settings: s } = event;
  return {
    title: event.title,
    slug: event.slug,
    description: event.description,
    eventDate: day(event.eventDate)!,
    startTime: clock(event.startTime),
    endTime: clock(event.endTime),
    timezone: s.timezone,
    isActive: event.isActive,
    isRecurring: event.isRecurring,
    recurrencePattern: event.recurrencePattern,
    recurrenceEnd: day(event.recurrenceEnd),
    locationName: event.locationName,
    requireLocation: event.requireLocation,
    allowSelfRegistration: event.allowSelfRegistration,
    selfCheckIn: s.selfCheckIn,
    collectPhone: event.collectPhone,
    collectDOB: event.collectDOB,
    questions: s.questions,
    ticketTypes: s.ticketTypes.map(({ id, name }) => ({ id, name })),
    consentText: s.consentText,
    retentionDays: s.retentionDays,
    schedule: sessionStatus(event, s.timezone, new Date()),
    tickets: ready,
  };
}

export function whenText(event: EventRecord): string {
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "full" }).format(event.eventDate);
  const time = event.startTime ? `, ${clock(event.startTime)}${event.endTime ? ` to ${clock(event.endTime)}` : ""}` : "";
  const repeat = event.isRecurring ? ` (repeats ${event.recurrencePattern?.toLowerCase()})` : "";
  return `${date}${time}${repeat} (${event.settings.timezone})`;
}
