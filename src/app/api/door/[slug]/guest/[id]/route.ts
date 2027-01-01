import { z } from "zod";
import { authorize } from "@/lib/server/access";
import { checkOut, undoEntry } from "@/lib/server/checkin";
import { findGuest } from "@/lib/server/door";
import { notFound, parseBody, route } from "@/lib/server/http";

export const POST = route(async (request, { slug, id }) => {
  const { action } = await parseBody(request, z.object({ action: z.enum(["checkout", "undo"]) }));
  const access = await authorize(request, slug, action === "undo" ? "undo" : "door");
  const guest = await findGuest(access, { id });
  if (!guest) throw notFound("Guest");
  if (action === "undo") await undoEntry(access.event, guest, access.actor);
  else await checkOut(access.event, guest, access.actor);
  return { ok: true };
});
