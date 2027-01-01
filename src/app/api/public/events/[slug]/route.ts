import { schemaReady } from "@/lib/server/db";
import { googleConfig } from "@/lib/server/env";
import { route } from "@/lib/server/http";
import { googleGuest, requireEvent } from "@/lib/server/public";
import { publicEventView } from "@/lib/server/views";

export const GET = route(async (request, { slug }) => {
  const event = await requireEvent(slug);
  const known = googleGuest(request, slug);
  return { ...publicEventView(event, await schemaReady()), google: !!googleConfig(), you: known && { email: known.email, name: known.name } };
});
