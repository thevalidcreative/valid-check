import { authorize } from "@/lib/server/access";
import { audit } from "@/lib/server/audit";
import { schemaReady } from "@/lib/server/db";
import { updateEvent } from "@/lib/server/events";
import { erasePeople, everyoneIn, inEventLock } from "@/lib/server/guests";
import { ApiError, readJson, route } from "@/lib/server/http";
import { eventView } from "@/lib/server/views";
import { updateEventSchema } from "@/lib/schemas";

export const GET = route(async (request, { slug }) => {
  const { event, role } = await authorize(request, slug, "viewGuests", { needsSchema: false });
  return { event: eventView(event), role, upgraded: await schemaReady() };
});

export const PATCH = route(async (request, { slug }) => {
  const { event, actor } = await authorize(request, slug, "edit", { needsSchema: false });
  const body = await readJson(request);
  if (!body || typeof body !== "object") throw new ApiError(400, "Nothing to change.", "INVALID");
  const updated = await updateEvent(event, updateEventSchema.parse(body), body as Record<string, unknown>);
  await audit(updated, "EVENT_UPDATED", { by: actor });
  return eventView(updated);
});

export const DELETE = route(async (request, { slug }) => {
  const { event } = await authorize(request, slug, "deleteEvent", { needsSchema: false });
  await inEventLock(event.id, async (tx) => {
    const people = await everyoneIn(tx, event.id);
    await erasePeople(tx, event.id, people);
    await tx.checkInPage.delete({ where: { id: event.id } });
    await audit(event, "EVENT_DELETED", { people: people.length }, tx);
  });
  return { ok: true };
});
