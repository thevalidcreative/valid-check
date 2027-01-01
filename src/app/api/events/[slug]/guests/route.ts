import { authorize } from "@/lib/server/access";
import { audit } from "@/lib/server/audit";
import { register } from "@/lib/server/guests";
import { parseBody, route } from "@/lib/server/http";
import { confirmByEmail } from "@/lib/server/public";
import { loadAttendance } from "@/lib/server/views";
import { personSchema } from "@/lib/schemas";

export const GET = route(async (request, { slug }) => {
  const { event } = await authorize(request, slug, "viewGuests", { needsSchema: false });
  return (await loadAttendance(event)).guests;
});

export const POST = route(async (request, { slug }) => {
  const { event, actor } = await authorize(request, slug, "edit");
  const input = await parseBody(request, personSchema);
  const { guest } = await register(event, input, "ORGANIZER");
  await audit(event, "GUEST_ADDED", { by: actor, registration: guest.id });
  return { id: guest.id, code: guest.code, emailed: confirmByEmail(request, event, guest) };
});
