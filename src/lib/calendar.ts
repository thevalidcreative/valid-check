import { dateKey, sessionWindow, toInstant, type Schedule } from "./schedule";

interface CalendarEvent extends Schedule {
  id: string;
  title: string;
  description?: string | null;
  locationName?: string | null;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Lines longer than 75 octets must be folded (RFC 5545, section 3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = new TextEncoder().encode(ch).length;
    if (bytes + size > 74) {
      out.push(current);
      current = " ";
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n");
}

/**
 * Times are written in UTC, so they're right in every calendar app. The trade-off
 * is that a series crossing a daylight saving change repeats at the same UTC time.
 * For that reason a series lists each date explicitly instead of using RRULE.
 */
export function toIcs(event: CalendarEvent, tz: string, url: string, now = new Date()): string {
  const DAY = 86_400_000;
  const first = Date.parse(dateKey(new Date(event.eventDate)));
  const last = event.recurrenceEnd ? Date.parse(dateKey(new Date(event.recurrenceEnd))) : first + 365 * DAY;
  const days: number[] = [];
  for (let d = new Date(first); d.getTime() <= (event.isRecurring ? last : first) && days.length < 120; ) {
    const sameDate = event.recurrencePattern !== "MONTHLY" || d.getUTCDate() === new Date(first).getUTCDate();
    if (sameDate) days.push(d.getTime());
    d = new Date(d.getTime() + (event.recurrencePattern === "WEEKLY" ? 7 : 1) * DAY);
  }

  const allDay = !event.startTime;
  const blocks = days.flatMap((day) => {
    const { start, end } = sessionWindow(event, day);
    const times = allDay
      ? [`DTSTART;VALUE=DATE:${dateKey(new Date(day)).replace(/-/g, "")}`, `DTEND;VALUE=DATE:${dateKey(new Date(day + DAY)).replace(/-/g, "")}`]
      : [`DTSTART:${stamp(toInstant(new Date(start), tz))}`, `DTEND:${stamp(toInstant(new Date(end), tz))}`];
    return [
      "BEGIN:VEVENT",
      `UID:${event.id}-${dateKey(new Date(day))}@validcheck`,
      `DTSTAMP:${stamp(now)}`,
      ...times,
      `SUMMARY:${esc(event.title)}`,
      ...(event.description ? [`DESCRIPTION:${esc(event.description)}`] : []),
      ...(event.locationName ? [`LOCATION:${esc(event.locationName)}`] : []),
      `URL:${url}`,
      "END:VEVENT",
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ValidCheck//EN", "CALSCALE:GREGORIAN", ...blocks, "END:VCALENDAR", ""]
    .map(fold)
    .join("\r\n");
}
