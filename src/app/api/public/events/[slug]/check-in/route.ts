import { sameName, ticketCode } from "@/lib/format";
import { admit, admitted, requireNearby, requireOpen } from "@/lib/server/checkin";
import { prisma, schemaReady } from "@/lib/server/db";
import { adoptLegacyGuests, findByEmail, type GuestRecord } from "@/lib/server/guests";
import { ApiError, parseBody, route } from "@/lib/server/http";
import { googleGuest, requireEvent } from "@/lib/server/public";
import { limit } from "@/lib/server/rate-limit";
import { publicCheckInSchema } from "@/lib/schemas";

const noMatch = () =>
  new ApiError(404, "We couldn't find that name and email together. Check both, or ask a member of staff.", "NO_MATCH");

/**
 * Self check-in, with a ticket or with a matching name and email. The reply never
 * says which half was wrong and never returns details the caller didn't send.
 */
export const POST = route(async (request, { slug }) => {
  await limit(request, "self-check-in", 300, 600);
  const event = await requireEvent(slug);
  const { ticket, email, fullName, latitude, longitude } = await parseBody(request, publicCheckInSchema);
  if (!event.settings.selfCheckIn) throw new ApiError(403, "Staff check people in at this event. Have your ticket ready.", "STAFF_ONLY");
  requireOpen(event);

  let person: { attendeeId: string; id?: string; status?: GuestRecord["status"] } | null = null;
  const code = ticket && ticketCode(ticket);
  if (await schemaReady()) {
    await adoptLegacyGuests(event.id);
    if (code) person = await prisma.registration.findFirst({ where: { code, checkInPageId: event.id } });
    else if (email) {
      await limit(request, "self-check-in-email", 10, 600, `${event.id}|${email}`);
      const guest = await findByEmail(event, email);
      const proven = googleGuest(request, slug)?.email === email;
      if (guest && (proven || sameName(guest.attendee.fullName, fullName ?? ""))) person = guest;
    }
  } else if (email) {
    await limit(request, "self-check-in-email", 10, 600, `${event.id}|${email}`);
    const before = await prisma.attendee.findMany({
      where: { email: { equals: email, mode: "insensitive" }, checkIns: { some: { checkInPageId: event.id } } },
    });
    const proven = googleGuest(request, slug)?.email === email;
    const match = before.find((a) => proven || sameName(a.fullName, fullName ?? ""));
    if (match) person = { attendeeId: match.id };
  }
  if (!person) throw noMatch();
  // After the match, so the distance check can't be used to test for names.
  requireNearby(event, latitude, longitude);
  const { outcome, at } = await admit(event, person, { method: "SELF", enforceCapacity: true, request });
  return { outcome, at, message: admitted(outcome) ? event.successMessage : null };
});
