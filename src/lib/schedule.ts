/**
 * When is an event open, and which session does "now" belong to?
 *
 * Event dates and times are stored as wall-clock values in UTC fields: a 09:00
 * start is stored as 09:00Z whatever the event's time zone. To compare them with
 * the real time we convert "now" into the same wall-clock form. This matches how
 * the first release stored them, so old events need no conversion.
 */
export interface Schedule {
  eventDate: Date | string;
  startTime?: Date | string | null;
  endTime?: Date | string | null;
  isRecurring: boolean;
  recurrencePattern?: string | null;
  recurrenceEnd?: Date | string | null;
}

export type SessionStatus = {
  state: "OPEN" | "UPCOMING" | "ENDED";
  /** Local date (YYYY-MM-DD) an entry made now is counted against. */
  sessionKey: string;
  message: string;
  /** Wall-clock start of the next session, when there is one. */
  nextStart: Date | null;
};

const DAY = 86_400_000;

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The wall clock in `tz`, expressed in the UTC fields of a Date. */
export function wallClock(now: Date, tz: string): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(now)
      .map((p) => [p.type, Number(p.value)]),
  );
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second),
  );
}

/** The real instant of a wall-clock value in `tz`. */
export function toInstant(wall: Date, tz: string): Date {
  let guess = new Date(wall);
  // Two passes settle the offset, including next to a daylight saving change.
  for (let i = 0; i < 2; i++) {
    guess = new Date(guess.getTime() + (wall.getTime() - wallClock(guess, tz).getTime()));
  }
  return guess;
}

export const dateKey = (wall: Date) => wall.toISOString().slice(0, 10);
export const localDateKey = (instant: Date, tz: string) => dateKey(wallClock(instant, tz));

const midnight = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
const timeOfDay = (d: Date) => d.getTime() - midnight(d);

export function formatWallDate(d: Date | string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(d));
}

export function formatWallTime(d: Date | string) {
  return new Date(d).toISOString().slice(11, 16);
}

export function occursOn(event: Schedule, day: number): boolean {
  const first = midnight(new Date(event.eventDate));
  if (!event.isRecurring) return day === first;
  if (day < first) return false;
  if (event.recurrenceEnd && day > midnight(new Date(event.recurrenceEnd))) return false;
  const d = new Date(day);
  const origin = new Date(first);
  if (event.recurrencePattern === "WEEKLY") return d.getUTCDay() === origin.getUTCDay();
  if (event.recurrencePattern === "MONTHLY") return d.getUTCDate() === origin.getUTCDate();
  return true;
}

/** Wall-clock window for the session starting on `day`. May end after midnight. */
export function sessionWindow(event: Schedule, day: number): { start: number; end: number } {
  const start = day + (event.startTime ? timeOfDay(new Date(event.startTime)) : 0);
  let end = event.endTime ? day + timeOfDay(new Date(event.endTime)) : day + DAY;
  if (end <= start) end += DAY;
  return { start, end };
}

export function sessionStatus(event: Schedule, tz: string, now: Date): SessionStatus {
  const wall = wallClock(now, tz).getTime();
  const today = midnight(new Date(wall));

  // Yesterday's session first: it may run past midnight.
  for (const day of [today - DAY, today]) {
    if (!occursOn(event, day)) continue;
    const { start, end } = sessionWindow(event, day);
    if (wall >= start && wall < end) {
      return { state: "OPEN", sessionKey: dateKey(new Date(day)), message: "Check-in is open.", nextStart: null };
    }
  }

  const fallbackKey = dateKey(event.isRecurring ? new Date(today) : new Date(event.eventDate));
  const from = Math.max(today, midnight(new Date(event.eventDate)));
  for (let day = from; day <= from + 366 * DAY; day += DAY) {
    if (!occursOn(event, day)) continue;
    const { start } = sessionWindow(event, day);
    if (start > wall) {
      const s = new Date(start);
      const time = event.startTime ? ` at ${formatWallTime(s)}` : "";
      return {
        state: "UPCOMING",
        sessionKey: fallbackKey,
        message:
          day === today
            ? `Check-in opens today${time}.`
            : `Check-in opens on ${formatWallDate(s)}${time}.`,
        nextStart: s,
      };
    }
    if (!event.isRecurring) break;
  }
  return {
    state: "ENDED",
    sessionKey: fallbackKey,
    message: event.isRecurring ? "This series has ended." : "Check-in for this event has closed.",
    nextStart: null,
  };
}

/** The last wall-clock moment of the event, or null for a series with no end. */
export function finalEnd(event: Schedule): Date | null {
  if (event.isRecurring && !event.recurrenceEnd) return null;
  const last = midnight(new Date(event.isRecurring ? event.recurrenceEnd! : event.eventDate));
  return new Date(sessionWindow(event, last).end);
}
