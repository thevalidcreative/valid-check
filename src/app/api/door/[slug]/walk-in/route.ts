import { authorize } from "@/lib/server/access";
import { admitIn } from "@/lib/server/checkin";
import { inEventLock, registerIn } from "@/lib/server/guests";
import { parseBody, route } from "@/lib/server/http";
import { confirmByEmail } from "@/lib/server/public";
import { personSchema } from "@/lib/schemas";

/** Registers someone at the door and lets them in, in one step. */
export const POST = route(async (request, { slug }) => {
  const { event, actor } = await authorize(request, slug, "walkIn");
  const input = await parseBody(request, personSchema);
  const { guest, result } = await inEventLock(event.id, async (tx) => {
    const { guest } = await registerIn(tx, event, input, "WALK_IN");
    return { guest, result: await admitIn(tx, event, guest, { method: "WALK_IN", actor }) };
  });
  return { outcome: result.outcome, id: guest.id, name: guest.attendee.fullName, code: guest.code, emailed: confirmByEmail(request, event, guest) };
});
