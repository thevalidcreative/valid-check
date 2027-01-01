import { loadEvent } from "@/lib/server/access";
import { audit } from "@/lib/server/audit";
import { isInside } from "@/lib/server/checkin";
import { prisma, schemaReady } from "@/lib/server/db";
import { erasePeople, inEventLock, promoteWaiting } from "@/lib/server/guests";
import { ApiError, needsUpdate, notFound, route } from "@/lib/server/http";
import { limit } from "@/lib/server/rate-limit";
import { publicEventView } from "@/lib/server/views";

async function findTicket(code: string) {
  if (!(await schemaReady())) throw needsUpdate();
  const guest = await prisma.registration.findUnique({
    where: { code },
    include: { attendee: { select: { fullName: true } }, ticketType: { select: { name: true } }, checkInPage: { select: { slug: true } } },
  });
  const event = guest && (await loadEvent(guest.checkInPage.slug));
  if (!event) throw notFound("Ticket");
  return { guest, event };
}

/** The unguessable code is the credential. The page shows a name, never contact details. */
export const GET = route(async (request, { code }) => {
  await limit(request, "ticket", 600, 600);
  const { guest, event } = await findTicket(code);
  const place =
    guest.status === "WAITLISTED"
      ? 1 + (await prisma.registration.count({ where: { checkInPageId: event.id, status: "WAITLISTED", ticketTypeId: guest.ticketTypeId, createdAt: { lt: guest.createdAt } } }))
      : null;
  return {
    name: guest.attendee.fullName,
    ticketType: guest.ticketType?.name ?? null,
    status: guest.status,
    waitingPlace: place,
    inside: await isInside(event, guest.attendeeId),
    event: publicEventView(event, true),
  };
});

/** Lets attendees withdraw and erase their own details without asking anyone. */
export const DELETE = route(async (request, { code }) => {
  await limit(request, "ticket-delete", 20, 600);
  const { guest, event } = await findTicket(code);
  await inEventLock(event.id, async (tx) => {
    const still = await tx.registration.findUnique({ where: { id: guest.id } });
    if (!still) throw new ApiError(404, "Ticket not found.", "NOT_FOUND");
    await erasePeople(tx, event.id, [still.attendeeId]);
    await audit(event, "GUEST_ERASED", { by: "attendee" }, tx);
    await promoteWaiting(tx, event);
  });
  return { ok: true };
});
