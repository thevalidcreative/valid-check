import { authorize } from "@/lib/server/access";
import { route } from "@/lib/server/http";
import { loadAttendance, summarise } from "@/lib/server/views";

export const GET = route(async (request, { slug }) => {
  const { event } = await authorize(request, slug, "viewGuests", { needsSchema: false });
  const asked = request.nextUrl.searchParams.get("session");
  const attendance = await loadAttendance(event, asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : null);
  return {
    ...summarise(event, attendance),
    session: attendance.session,
    sessions: attendance.sessions,
    recent: attendance.entries.slice(0, 200),
  };
});
