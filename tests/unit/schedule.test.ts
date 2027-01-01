import { describe, expect, it } from "vitest";
import { finalEnd, sessionStatus, toInstant, wallClock, type Schedule } from "@/lib/schedule";

const event = (over: Partial<Schedule> = {}): Schedule => ({
  eventDate: "2027-06-10T00:00:00Z", startTime: "2027-06-10T09:00:00Z", endTime: "2027-06-10T17:00:00Z", isRecurring: false, ...over,
});
const at = (iso: string, e = event(), tz = "UTC") => sessionStatus(e, tz, new Date(iso));

describe("a single event", () => {
  it("opens and closes on time", () => {
    expect(at("2027-06-10T08:59:59Z").state).toBe("UPCOMING");
    expect(at("2027-06-10T09:00:00Z").state).toBe("OPEN");
    expect(at("2027-06-10T17:00:00Z").state).toBe("ENDED");
    expect(at("2027-06-01T12:00:00Z").message).toBe("Check-in opens on Thu, 10 Jun 2027 at 09:00.");
  });
  it("uses the event's time zone, not the server's", () => {
    // 09:00 in Lagos is 08:00 UTC; 09:00 in New York (summer) is 13:00 UTC.
    expect(at("2027-06-10T08:00:00Z", event(), "Africa/Lagos").state).toBe("OPEN");
    expect(at("2027-06-10T12:59:00Z", event(), "America/New_York").state).toBe("UPCOMING");
    expect(at("2027-06-10T13:00:00Z", event(), "America/New_York").state).toBe("OPEN");
  });
  it("can run past midnight and still counts as the first day", () => {
    const party = event({ startTime: "2027-06-10T21:00:00Z", endTime: "2027-06-10T02:00:00Z" });
    expect(at("2027-06-11T01:30:00Z", party)).toMatchObject({ state: "OPEN", sessionKey: "2027-06-10" });
    expect(at("2027-06-11T02:00:00Z", party).state).toBe("ENDED");
  });
  it("lasts all day without times", () => {
    const day = event({ startTime: null, endTime: null });
    expect(at("2027-06-10T00:00:00Z", day).state).toBe("OPEN");
    expect(at("2027-06-10T23:59:59Z", day).state).toBe("OPEN");
  });
});

describe("a series", () => {
  const weekly = event({ isRecurring: true, recurrencePattern: "WEEKLY", recurrenceEnd: "2027-06-24T00:00:00Z" });
  it("opens on matching days between its start and end", () => {
    expect(at("2027-06-03T10:00:00Z", weekly).state).toBe("UPCOMING");
    expect(at("2027-06-17T10:00:00Z", weekly)).toMatchObject({ state: "OPEN", sessionKey: "2027-06-17" });
    expect(at("2027-06-18T10:00:00Z", weekly).message).toBe("Check-in opens on Thu, 24 Jun 2027 at 09:00.");
    expect(at("2027-07-01T10:00:00Z", weekly).state).toBe("ENDED");
  });
  it("skips months without the date", () => {
    const monthly = event({ eventDate: "2027-01-31T00:00:00Z", isRecurring: true, recurrencePattern: "MONTHLY" });
    expect(at("2027-02-01T10:00:00Z", monthly).nextStart?.toISOString()).toBe("2027-03-31T09:00:00.000Z");
  });
  it("has no final end when it's open-ended", () => {
    expect(finalEnd(event({ isRecurring: true, recurrencePattern: "DAILY" }))).toBeNull();
    expect(finalEnd(weekly)?.toISOString()).toBe("2027-06-24T17:00:00.000Z");
  });
});

it("converts between wall clock and real time across a daylight saving change", () => {
  for (const wall of ["2027-03-28T00:30:00Z", "2027-03-28T03:30:00Z", "2027-10-31T12:00:00Z"]) {
    const instant = toInstant(new Date(wall), "Europe/London");
    expect(wallClock(instant, "Europe/London").toISOString()).toBe(new Date(wall).toISOString());
  }
});
