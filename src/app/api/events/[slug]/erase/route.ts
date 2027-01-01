import { authorize } from "@/lib/server/access";
import { eraseEveryone } from "@/lib/server/guests";
import { route } from "@/lib/server/http";

/** Erases every attendee of this event now, keeping the event itself. */
export const POST = route(async (request, { slug }) => {
  const { event } = await authorize(request, slug, "deleteEvent");
  return { erased: await eraseEveryone(event, "REQUEST") };
});
