import type { z } from "zod";
import { eventProblems, type createEventSchema, type settingsSchema, type updateEventSchema } from "../schemas";
import { loadEvent, type EventRecord } from "./access";
import { prisma, schemaReady, type Prisma, type Tx } from "./db";
import { inEventLock, promoteWaiting } from "./guests";
import { ApiError, needsUpdate } from "./http";

type Create = z.output<typeof createEventSchema>;
type Update = z.output<typeof updateEventSchema>;
type SettingsInput = Partial<z.output<typeof settingsSchema>>;

const wallDate = (d: string) => new Date(`${d}T00:00:00.000Z`);
const wallTime = (d: string, t: string | null | undefined) => (t ? new Date(`${d}T${t}:00.000Z`) : null);

function check(event: Parameters<typeof eventProblems>[0]) {
  const fields = eventProblems(event);
  const first = Object.values(fields)[0];
  if (first) throw new ApiError(400, first, "INVALID", fields);
}

async function slugFree(slug: string, exceptId?: string) {
  const taken = await prisma.checkInPage.findUnique({ where: { slug }, select: { id: true } });
  if (taken && taken.id !== exceptId)
    throw new ApiError(409, "Another event already uses this web address.", "SLUG_TAKEN", { slug: "Already taken. Try another" });
}

export async function createEvent(organizerId: string, input: Create) {
  check(input);
  await slugFree(input.slug);
  const ready = await schemaReady();
  const { settings, eventDate, startTime, endTime, recurrenceEnd, ...rest } = input;
  await prisma.$transaction(async (tx) => {
    const page = await tx.checkInPage.create({
      data: {
        ...rest,
        organizerId,
        eventDate: wallDate(eventDate),
        startTime: wallTime(eventDate, startTime),
        endTime: wallTime(eventDate, endTime),
        recurrenceEnd: recurrenceEnd ? wallDate(recurrenceEnd) : null,
      },
    });
    if (ready) await saveSettings(tx, page.id, settings ?? {});
  });
}

async function saveSettings(tx: Tx, eventId: string, { ticketTypes, questions, ...rest }: SettingsInput) {
  const data = { ...rest, ...(questions ? { questions: questions as unknown as Prisma.InputJsonValue } : {}) };
  await tx.eventSettings.upsert({ where: { checkInPageId: eventId }, update: data, create: { ...data, checkInPageId: eventId } });
  if (!ticketTypes) return;
  const keep = ticketTypes.flatMap((t) => (t.id ? [t.id] : []));
  // Removing a type leaves its guests registered, without a type.
  await tx.ticketType.deleteMany({ where: { checkInPageId: eventId, id: { notIn: keep } } });
  for (const [position, { id, name, capacity }] of ticketTypes.entries()) {
    if (id) await tx.ticketType.updateMany({ where: { id, checkInPageId: eventId }, data: { name, capacity, position } });
    else await tx.ticketType.create({ data: { checkInPageId: eventId, name, capacity, position } });
  }
}

/** `sent` names the keys the caller included, so a missing key never clears a field. */
export async function updateEvent(event: EventRecord, parsed: Update, sent: Record<string, unknown>): Promise<EventRecord> {
  const given = Object.fromEntries(Object.entries(parsed).filter(([k]) => k in sent)) as Update;
  const day = (d: Date | null) => d?.toISOString().slice(0, 10);
  const time = (d: Date | null) => d?.toISOString().slice(11, 16);
  const current = {
    ...event,
    eventDate: day(event.eventDate)!,
    startTime: time(event.startTime) ?? null,
    endTime: time(event.endTime) ?? null,
    recurrenceEnd: day(event.recurrenceEnd) ?? null,
  };
  const { settings, ...fields } = given;
  const merged = { ...current, ...fields };
  check(merged as Parameters<typeof eventProblems>[0]);
  if (fields.slug && fields.slug !== event.slug) await slugFree(fields.slug, event.id);
  const ready = await schemaReady();
  if (settings && !ready) throw needsUpdate();

  const sentSettings = (sent.settings ?? {}) as Record<string, unknown>;
  const cleanSettings = Object.fromEntries(Object.entries(settings ?? {}).filter(([k]) => k in sentSettings)) as SettingsInput;

  await inEventLock(event.id, async (tx) => {
    const { eventDate, startTime, endTime, recurrenceEnd, ...rest } = fields;
    void [eventDate, startTime, endTime, recurrenceEnd];
    await tx.checkInPage.update({
      where: { id: event.id },
      data: {
        ...rest,
        eventDate: wallDate(merged.eventDate),
        startTime: wallTime(merged.eventDate, merged.startTime),
        endTime: wallTime(merged.eventDate, merged.endTime),
        recurrenceEnd: merged.recurrenceEnd ? wallDate(merged.recurrenceEnd) : null,
      },
    });
    if (settings) await saveSettings(tx, event.id, cleanSettings);
  });
  let updated = (await loadEvent(merged.slug))!;
  // More room, or a bigger ticket type, may free places for people who are waiting.
  if (ready && !updated.isRecurring) {
    await inEventLock(event.id, (tx) => promoteWaiting(tx, updated));
    updated = (await loadEvent(merged.slug))!;
  }
  return updated;
}
