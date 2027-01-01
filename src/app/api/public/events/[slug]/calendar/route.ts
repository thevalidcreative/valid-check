import { toIcs } from "@/lib/calendar";
import { siteUrl } from "@/lib/server/env";
import { route } from "@/lib/server/http";
import { requireEvent } from "@/lib/server/public";

export const GET = route(async (request, { slug }) => {
  const event = await requireEvent(slug);
  return new Response(toIcs(event, event.settings.timezone, `${siteUrl(request)}/checkin/${event.slug}`), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${event.slug}.ics"` },
  });
});
