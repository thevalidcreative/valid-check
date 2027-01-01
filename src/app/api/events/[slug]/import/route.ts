import { randomUUID } from "node:crypto";
import { authorize } from "@/lib/server/access";
import { audit } from "@/lib/server/audit";
import { inEventLock, newTicketCode } from "@/lib/server/guests";
import { parseBody, route } from "@/lib/server/http";
import { checkAnswers, emailField, importSchema, nameField } from "@/lib/schemas";

/** Adds good rows and reports the rest, so one bad address doesn't block a whole list. */
export const POST = route(async (request, { slug }) => {
  const { event, actor } = await authorize(request, slug, "edit");
  const { rows } = await parseBody(request, importSchema, 4_000_000);
  const types = new Map(event.settings.ticketTypes.map((t) => [t.name.toLowerCase(), t.id]));
  const skipped: { row: number; reason: string }[] = [];

  const added = await inEventLock(event.id, async (tx) => {
    const existing = await tx.registration.findMany({
      where: { checkInPageId: event.id, status: { not: "CANCELLED" } },
      select: { attendee: { select: { email: true } } },
    });
    const seen = new Set(existing.map((r) => r.attendee.email.toLowerCase()));
    const people = [];
    for (const [i, row] of rows.entries()) {
      const skip = (reason: string) => skipped.push({ row: i + 1, reason });
      const name = nameField.safeParse(row.fullName);
      const email = emailField.safeParse(row.email);
      const typeName = row.ticketType?.trim();
      const ticketTypeId = typeName ? types.get(typeName.toLowerCase()) : undefined;
      if (!name.success) skip(name.error.issues[0].message);
      else if (!email.success) skip(email.error.issues[0].message);
      else if (seen.has(email.data)) skip("Already on the guest list");
      else if (typeName && !ticketTypeId) skip(`There's no ticket type called "${typeName.slice(0, 60)}"`);
      else {
        seen.add(email.data);
        people.push({
          attendee: { id: randomUUID(), fullName: name.data, email: email.data, phone: row.phone?.trim().slice(0, 30) || null },
          registration: {
            checkInPageId: event.id,
            ticketTypeId: ticketTypeId ?? null,
            code: newTicketCode(),
            source: "IMPORT",
            answers: checkAnswers(event.settings.questions, row.answers).clean,
          },
        });
      }
    }
    await tx.attendee.createMany({ data: people.map((p) => p.attendee) });
    await tx.registration.createMany({ data: people.map((p) => ({ ...p.registration, attendeeId: p.attendee.id })) });
    await audit(event, "GUESTS_IMPORTED", { by: actor, added: people.length, skipped: skipped.length }, tx);
    return people.length;
  });
  return { added, skipped };
});
