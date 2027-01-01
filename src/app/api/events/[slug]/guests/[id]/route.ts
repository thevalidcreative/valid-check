import { z } from "zod";
import { authorize } from "@/lib/server/access";
import { audit } from "@/lib/server/audit";
import { prisma } from "@/lib/server/db";
import { erasePeople, findByEmail, inEventLock, ownAttendee, promoteWaiting } from "@/lib/server/guests";
import { ApiError, notFound, parseBody, route } from "@/lib/server/http";
import { checkAnswers, personSchema } from "@/lib/schemas";

const changeSchema = personSchema.omit({ consent: true }).partial().extend({ status: z.enum(["CONFIRMED", "WAITLISTED", "CANCELLED"]).optional() });

export const PATCH = route(async (request, { slug, id }) => {
  const { event, actor } = await authorize(request, slug, "edit");
  const change = await parseBody(request, changeSchema);
  const guest = await prisma.registration.findFirst({ where: { id, checkInPageId: event.id }, include: { attendee: true } });
  if (!guest) throw notFound("Guest");
  if (change.ticketTypeId && !event.settings.ticketTypes.some((t) => t.id === change.ticketTypeId))
    throw new ApiError(400, "Choose a ticket type from the list.", "INVALID");

  const moved = await inEventLock(event.id, async (tx) => {
    if (change.email && change.email !== guest.attendee.email.toLowerCase()) {
      const other = await findByEmail(event, change.email, tx);
      if (other && other.id !== guest.id) throw new ApiError(409, "Another guest already uses this email.", "ALREADY_REGISTERED");
    }
    const attendeeId = await ownAttendee(tx, guest);
    await tx.attendee.update({
      where: { id: attendeeId },
      data: {
        fullName: change.fullName,
        email: change.email,
        // null clears the field; undefined leaves it alone.
        phone: change.phone,
        dateOfBirth: change.dateOfBirth === undefined ? undefined : change.dateOfBirth && new Date(change.dateOfBirth),
      },
    });
    await tx.registration.update({
      where: { id: guest.id },
      data: {
        ticketTypeId: change.ticketTypeId,
        status: change.status,
        answers: change.answers ? checkAnswers(event.settings.questions, change.answers).clean : undefined,
      },
    });
    const promoted = change.status === "CANCELLED" || change.ticketTypeId !== undefined ? await promoteWaiting(tx, event) : 0;
    await audit(event, "GUEST_UPDATED", { by: actor, registration: guest.id, ...(change.status ? { status: change.status } : {}), promoted }, tx);
    return promoted;
  });
  return { ok: true, promoted: moved };
});

/** Erases the person's details and entries for this event for good. */
export const DELETE = route(async (request, { slug, id }) => {
  const { event, actor } = await authorize(request, slug, "edit");
  const guest = await prisma.registration.findFirst({ where: { id, checkInPageId: event.id } });
  if (!guest) throw notFound("Guest");
  const promoted = await inEventLock(event.id, async (tx) => {
    await erasePeople(tx, event.id, [guest.attendeeId]);
    await audit(event, "GUEST_ERASED", { by: actor }, tx);
    return promoteWaiting(tx, event);
  });
  return { ok: true, promoted };
});
