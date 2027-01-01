import { requireOrganizer } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { prisma, schemaReady } from "@/lib/server/db";
import { createEvent } from "@/lib/server/events";
import { ApiError, parseBody, route } from "@/lib/server/http";
import { createEventSchema } from "@/lib/schemas";
import { loadEvent } from "@/lib/server/access";
import { eventView } from "@/lib/server/views";

export const GET = route(async (request) => {
  const organizer = await requireOrganizer(request);
  const ready = await schemaReady();
  const pages = await prisma.checkInPage.findMany({
    where: ready ? { OR: [{ organizerId: organizer.id }, { members: { some: { organizerId: organizer.id } } }] } : { organizerId: organizer.id },
    orderBy: { eventDate: "desc" },
    select: {
      id: true, slug: true, title: true, eventDate: true, startTime: true, endTime: true, isActive: true, isRecurring: true,
      recurrencePattern: true, recurrenceEnd: true, capacity: true, locationName: true, organizerId: true,
      ...(ready ? { settings: { select: { timezone: true } }, _count: { select: { registrations: { where: { status: "CONFIRMED" as const } } } } } : {}),
    },
  });
  const arrived = await prisma.checkIn.groupBy({ by: ["checkInPageId", "attendeeId"], where: { checkInPageId: { in: pages.map((p) => p.id) } } });
  const counts = new Map<string, number>();
  for (const row of arrived) counts.set(row.checkInPageId, (counts.get(row.checkInPageId) ?? 0) + 1);
  const { sessionStatus } = await import("@/lib/schedule");
  return pages.map((p) => {
    const extra = p as unknown as { settings?: { timezone: string } | null; _count?: { registrations: number } };
    const timezone = extra.settings?.timezone ?? "UTC";
    const people = counts.get(p.id) ?? 0;
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      eventDate: p.eventDate.toISOString().slice(0, 10),
      startTime: p.startTime?.toISOString().slice(11, 16) ?? null,
      isActive: p.isActive,
      isRecurring: p.isRecurring,
      recurrencePattern: p.recurrencePattern,
      capacity: p.capacity,
      locationName: p.locationName,
      shared: p.organizerId !== organizer.id,
      registered: Math.max(extra._count?.registrations ?? 0, people),
      arrived: people,
      schedule: sessionStatus(p, timezone, new Date()),
    };
  });
});

export const POST = route(async (request) => {
  const organizer = await requireOrganizer(request);
  const input = await parseBody(request, createEventSchema);
  const owned = await prisma.checkInPage.count({ where: { organizerId: organizer.id } });
  if (owned >= 500) throw new ApiError(409, "You've reached the limit of 500 events. Delete an old one first.", "LIMIT");
  await createEvent(organizer.id, input);
  const event = (await loadEvent(input.slug))!;
  await audit(event, "EVENT_CREATED");
  return eventView(event);
});
