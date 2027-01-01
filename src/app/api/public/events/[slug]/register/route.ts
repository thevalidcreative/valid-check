import { admit, admitted, requireNearby, requireOpen } from "@/lib/server/checkin";
import { prisma, schemaReady } from "@/lib/server/db";
import { register, validatePerson } from "@/lib/server/guests";
import { ApiError, parseBody, route } from "@/lib/server/http";
import { confirmByEmail, googleGuest, requireEvent } from "@/lib/server/public";
import { limit } from "@/lib/server/rate-limit";
import { sessionStatus } from "@/lib/schedule";
import { publicRegisterSchema } from "@/lib/schemas";

export const POST = route(async (request, { slug }) => {
  await limit(request, "register", 300, 600);
  const event = await requireEvent(slug);
  const input = await parseBody(request, publicRegisterSchema);
  if (!event.isActive) throw new ApiError(403, "Registration is switched off for this event.", "INACTIVE");
  if (!event.allowSelfRegistration) throw new ApiError(403, "This event is by invitation. Ask the organiser to add you.", "CLOSED");
  const known = googleGuest(request, slug);
  const picture = known?.email === input.email ? known.picture : null;

  if (!(await schemaReady())) {
    // Basic mode has no tickets, so registering and arriving are one step, as in the first release.
    requireOpen(event);
    requireNearby(event, input.latitude, input.longitude);
    validatePerson(event, input, "SELF");
    const before = await prisma.attendee.findFirst({
      where: { email: { equals: input.email, mode: "insensitive" }, checkIns: { some: { checkInPageId: event.id } } },
    });
    if (before) throw new ApiError(409, "This email address is already registered for the event.", "ALREADY_REGISTERED");
    const attendee = await prisma.attendee.create({
      data: { email: input.email, fullName: input.fullName, phone: input.phone ?? null, dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null, picture },
    });
    try {
      const { outcome } = await admit(event, { attendeeId: attendee.id }, { method: "SELF", enforceCapacity: true, request });
      return { outcome, message: event.successMessage };
    } catch (error) {
      await prisma.attendee.delete({ where: { id: attendee.id } });
      throw error;
    }
  }

  if (sessionStatus(event, event.settings.timezone, new Date()).state === "ENDED")
    throw new ApiError(403, "This event has finished.", "ENDED");
  const { guest, waitlisted } = await register(event, input, "SELF", picture);
  const emailed = confirmByEmail(request, event, guest);

  // Arriving and registering together is the common case at a door, so try it, but
  // keep the registration if check-in isn't possible yet.
  let checkIn: { done: boolean; reason?: string } = { done: false };
  if (input.checkIn && !waitlisted && event.settings.selfCheckIn) {
    try {
      requireOpen(event);
      requireNearby(event, input.latitude, input.longitude);
      const { outcome } = await admit(event, guest, { method: "SELF", enforceCapacity: true, request });
      checkIn = { done: admitted(outcome) };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      checkIn = { done: false, reason: error.message };
    }
  }
  return { ticket: guest.code, waitlisted, emailed, checkIn, message: checkIn.done ? event.successMessage : null };
});
