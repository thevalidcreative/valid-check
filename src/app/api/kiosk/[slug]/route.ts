import { z } from "zod";
import { sameName } from "@/lib/format";
import { authorize } from "@/lib/server/access";
import { admitIn, admitted, requireOpen } from "@/lib/server/checkin";
import { scan } from "@/lib/server/door";
import { findByEmail, inEventLock, registerIn } from "@/lib/server/guests";
import { ApiError, parseBody, route } from "@/lib/server/http";
import { publicEventView } from "@/lib/server/views";
import { emailField, personSchema } from "@/lib/schemas";

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ticket"), code: z.string().max(500) }),
  z.object({ action: z.literal("lookup"), email: emailField, fullName: z.string().trim().max(120) }),
  personSchema.extend({ action: z.literal("walkin") }),
]);

export const GET = route(async (request, { slug }) => {
  const { event } = await authorize(request, slug, "kiosk");
  return publicEventView(event, true);
});

/** An unattended device: it answers about the person in front of it and never lists anyone. */
export const POST = route(async (request, { slug }) => {
  const access = await authorize(request, slug, "kiosk");
  const { event, actor } = access;
  requireOpen(event);
  const body = await parseBody(request, bodySchema);
  const firstName = (full: string) => full.split(/\s+/)[0];

  if (body.action === "ticket") {
    const result = await scan(access, { code: body.code }, "KIOSK");
    return { outcome: result.outcome, name: result.guest && firstName(result.guest.name) };
  }
  return inEventLock(event.id, async (tx) => {
    let guest;
    if (body.action === "lookup") {
      guest = await findByEmail(event, body.email, tx);
      if (!guest || !sameName(guest.attendee.fullName, body.fullName))
        throw new ApiError(404, "We couldn't find that name and email together. Check both, or ask a member of staff.", "NO_MATCH");
    } else {
      if (!event.allowSelfRegistration) throw new ApiError(403, "Registration is closed. Ask a member of staff.", "CLOSED");
      guest = (await registerIn(tx, event, body, "KIOSK")).guest;
    }
    const { outcome } = await admitIn(tx, event, guest, { method: "KIOSK", actor, enforceCapacity: true });
    return { outcome, name: firstName(guest.attendee.fullName), message: admitted(outcome) ? event.successMessage : null };
  });
});
