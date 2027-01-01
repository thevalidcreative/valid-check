import { NextResponse } from "next/server";
import { authorize, can, doorCookie, loadEvent } from "@/lib/server/access";
import { setCookie, sha256 } from "@/lib/server/auth";
import { notFound, route } from "@/lib/server/http";
import { doorView, loadAttendance } from "@/lib/server/views";
import { sessionStatus } from "@/lib/schedule";

/**
 * Guest list for the scanner, kept on the device so scanning works offline.
 * Ticket codes are sent as hashes: the list can recognise a ticket but can't be
 * used to make one.
 */
export const GET = route(async (request, { slug }) => {
  const { event, role, actor } = await authorize(request, slug, "door");
  const attendance = await loadAttendance(event);
  return {
    event: {
      title: event.title,
      slug: event.slug,
      timezone: event.settings.timezone,
      capacity: event.capacity,
      allowReentry: event.settings.allowReentry,
      collectPhone: event.collectPhone,
      collectDOB: event.collectDOB,
      questions: event.settings.questions,
      ticketTypes: event.settings.ticketTypes.map(({ id, name }) => ({ id, name })),
      consentText: event.settings.consentText,
    },
    schedule: sessionStatus(event, event.settings.timezone, new Date()),
    session: attendance.session,
    actor,
    canWalkIn: can(role, "walkIn"),
    canUndo: can(role, "undo"),
    guests: attendance.guests.map((g) => ({ ...doorView(g), hash: g.code && sha256(g.code) })),
  };
});

/** Signs this device out of the door. */
export const DELETE = route(async (request, { slug }) => {
  const event = await loadEvent(slug);
  if (!event) throw notFound();
  const response = NextResponse.json({ data: { ok: true } });
  setCookie(request, response, doorCookie(event.id), "", 0);
  return response;
});
