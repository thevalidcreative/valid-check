import { toCsv } from "@/lib/csv";
import { dateIn, timeIn } from "@/lib/format";
import { authorize } from "@/lib/server/access";
import { audit } from "@/lib/server/audit";
import { siteUrl } from "@/lib/server/env";
import { route } from "@/lib/server/http";
import { prisma, schemaReady } from "@/lib/server/db";
import { loadAttendance } from "@/lib/server/views";

export const GET = route(async (request, { slug }) => {
  const { event, actor } = await authorize(request, slug, "viewGuests", { needsSchema: false });
  const tz = event.settings.timezone;
  const entries = request.nextUrl.searchParams.get("kind") === "entries";
  const when = (d: Date | null) => (d ? `${dateIn(d, tz)} ${timeIn(d, tz)}` : "");
  const attendance = await loadAttendance(event);
  let rows: unknown[][];

  if (entries) {
    const ready = await schemaReady();
    const all = await prisma.checkIn.findMany({
      where: { checkInPageId: event.id },
      orderBy: { checkedInAt: "asc" },
      include: { attendee: true, ...(ready ? { detail: true } : {}) },
    });
    rows = [
      ["Name", "Email", "Checked in", "Checked out", "Method", "Checked in by", "Time zone"],
      ...all.map((c) => {
        const d = (c as unknown as { detail?: { checkedOutAt: Date | null; method: string; actor: string | null } | null }).detail;
        return [c.attendee.fullName, c.attendee.email, when(c.checkedInAt), when(d?.checkedOutAt ?? null), d?.method ?? "", d?.actor ?? "", tz];
      }),
    ];
  } else {
    const { questions } = event.settings;
    rows = [
      ["Name", "Email", "Phone", "Date of birth", "Ticket type", "Status", "Registered", "Agreed to terms", "Times entered", ...questions.map((q) => q.label), "Ticket link"],
      ...attendance.guests.map((g) => [
        g.name, g.email, g.phone, g.dateOfBirth, g.ticketType, g.status, when(g.registeredAt), when(g.consentAt), g.entries,
        ...questions.map((q) => (typeof g.answers[q.id] === "boolean" ? (g.answers[q.id] ? "Yes" : "No") : g.answers[q.id])),
        g.code ? `${siteUrl(request)}/t/${g.code}` : "",
      ]),
    ];
  }
  await audit(event, "EXPORTED", { by: actor, kind: entries ? "entries" : "guests", rows: rows.length - 1 });
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${event.slug}-${entries ? "entries" : "guests"}.csv"`,
    },
  });
});
