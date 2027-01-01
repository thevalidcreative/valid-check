import { describe, expect, it, vi, afterEach } from "vitest";
import { toIcs } from "@/lib/calendar";
import { csvCell, guessColumns, parseCsv, toCsv } from "@/lib/csv";
import { safeNext, sameName, slugify, ticketCode } from "@/lib/format";
import { distanceMetres } from "@/lib/geo";
import { createEventSchema, signupSchema } from "@/lib/schemas";
import { maskIp } from "@/lib/server/http";
import { sendConfirmation } from "@/lib/server/email";

describe("CSV", () => {
  it("reads quotes, commas, line breaks, Windows endings, a BOM and semicolons", () => {
    expect(parseCsv('\uFEFFName,Email\r\n"Doe, ""JD"" Jane",a@b.co\r\n\r\n"Two\nlines",c@d.co')).toEqual([
      ["Name", "Email"], ['Doe, "JD" Jane', "a@b.co"], ["Two\nlines", "c@d.co"],
    ]);
    expect(parseCsv("Name;Email\nA;b@c.co\n")).toEqual([["Name", "Email"], ["A", "b@c.co"]]);
  });
  it("round-trips", () => {
    const rows = [["a,b", 'say "hi"', "x\ny"], ["é", "", "1"]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
  it("defuses formulas but leaves phone numbers alone", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("-2+3+cmd|' /C calc'!A0")).toMatch(/^'/);
    expect(csvCell("+234 801 234 5678")).toBe("+234 801 234 5678");
  });
  it("guesses columns from common headings", () => {
    expect(guessColumns(["E-mail", "First Name", "Surname", "Mobile", "Ticket type"])).toEqual({ email: 0, firstName: 1, lastName: 2, phone: 3, ticketType: 4 });
    expect(guessColumns(["full_name", "email_address"])).toEqual({ fullName: 0, email: 1 });
  });
});

describe("tickets and links", () => {
  it("accepts a ticket link or a bare code, and nothing else", () => {
    const code = "AbC_123-xyzAbC_123-xyz";
    expect(ticketCode(`https://site.example/t/${code}`)).toBe(code);
    expect(ticketCode(`https://site.example/t/${code}?utm=1`)).toBe(code);
    expect(ticketCode(` ${code}\n`)).toBe(code);
    for (const bad of ["", "hello", "https://site.example/other", "WIFI:S:Guest;T:WPA;P:password1234567;;"]) expect(ticketCode(bad)).toBeNull();
  });
  it("only redirects within the site", () => {
    expect(safeNext("/join")).toBe("/join");
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil", "javascript:alert(1)", null]) expect(safeNext(bad)).toBe("/dashboard");
  });
  it("matches names loosely but not emptily", () => {
    expect(sameName(" JOSÉ  García", "jose garcia")).toBe(true);
    expect(sameName("Jo", "Joe")).toBe(false);
    expect(sameName("", "")).toBe(false);
  });
  it("makes web addresses the server accepts", () => {
    for (const title of ["Ünïcode & Friends — 2027!", "A".repeat(200), "x - y"]) expect(slugify(title)).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

it("measures distance", () => {
  expect(distanceMetres(51.5007, -0.1246, 51.5014, -0.1419)).toBeCloseTo(1200, -2);
  expect(distanceMetres(0, 0, 0, 0)).toBe(0);
});

it("masks addresses", () => {
  expect(maskIp("203.0.113.57")).toBe("203.0.113.0");
  expect(maskIp("2001:db8:85a3::8a2e:370:7334")).toBe("2001:db8:85a3::");
  expect(maskIp("unknown")).toBeNull();
});

it("writes calendar files with real times and safe text", () => {
  const ics = toIcs(
    { id: "1", title: "Talks, tea; and\nmore", eventDate: "2027-06-10T00:00:00Z", startTime: "2027-06-10T09:00:00Z", endTime: "2027-06-10T17:00:00Z", isRecurring: true, recurrencePattern: "WEEKLY", recurrenceEnd: "2027-06-24T00:00:00Z", description: "é".repeat(100) },
    "Africa/Lagos", "https://x.example/checkin/a",
  );
  expect(ics).toContain("DTSTART:20270610T080000Z");
  expect(ics).toContain("SUMMARY:Talks\\, tea\\; and\\nmore");
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
  for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
});

it("rejects impossible dates and over-long passwords", () => {
  expect(createEventSchema.safeParse({ title: "x", slug: "abc", eventDate: "2027-02-31" }).success).toBe(false);
  expect(signupSchema.safeParse({ email: "a@b.co", name: "A", password: "é".repeat(40) }).success).toBe(false);
});

describe("email", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const mail = { to: "a@b.co", name: "<b>Ada</b>", eventTitle: "Talks\r\nBcc: x", when: "Today", ticketUrl: "https://x.example/t/1", waitlisted: false };
  it("stays off without a provider", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await sendConfirmation(mail)).toBe("off");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("sends escaped content, and survives a provider failure", async () => {
    vi.stubEnv("RESEND_API_KEY", "test");
    vi.stubEnv("EMAIL_FROM", "Door <door@example.test>");
    const fetch = vi.fn().mockResolvedValueOnce(new Response("{}")).mockRejectedValueOnce(new Error("down"));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendConfirmation(mail)).toBe("sent");
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.html).not.toContain("<b>Ada");
    expect(body.subject).not.toMatch(/[\r\n]/);
    expect(await sendConfirmation(mail)).toBe("failed");
  });
});
