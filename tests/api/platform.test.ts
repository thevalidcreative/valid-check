import pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { urlFor } from "../databases";
import { Client, allRoutes, doorClient, makeEvent, organiser, PASSWORD, person, today } from "./client";

process.env.DATABASE_URL = urlFor("validcheck_test");
delete process.env.JWT_SECRET;

const db = async () => (await import("@/lib/server/db")).prisma;
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe("sign-in and sessions", () => {
  it("signs in with the right password only, and ignores email case", async () => {
    const o = await organiser();
    const c = new Client();
    expect((await c.post("/api/auth/login", { email: o.email, password: "wrong password" })).status).toBe(401);
    expect((await c.post("/api/auth/login", { email: o.email.toUpperCase(), password: PASSWORD })).status).toBe(200);
    expect((await c.get("/api/auth/me")).data.user.email).toBe(o.email);
  });

  it("never returns password hashes or tokens", async () => {
    const o = await organiser();
    const me = await o.get("/api/auth/me");
    expect(me.text).not.toMatch(/passwordHash|\$2b\$/);
    expect(Object.keys(me.data.user).sort()).toEqual(["email", "hasPassword", "id", "name", "picture"]);
  });

  it("rejects tokens signed with the first release's public default key", async () => {
    const o = await organiser();
    const { user } = (await o.get("/api/auth/me")).data;
    const jwt = (await import("jsonwebtoken")).default;
    const c = new Client();
    for (const secret of ["your-secret-key-change-in-production", ""]) {
      const forged = secret
        ? jwt.sign({ id: user.id, sub: user.id, email: user.email, mark: "" }, secret, { audience: "session" })
        : jwt.sign({ sub: user.id }, null as unknown as string, { algorithm: "none", audience: "session" });
      c.cookies.set("token", forged);
      c.cookies.set("vc_session", forged);
      expect((await c.get("/api/events")).status).toBe(401);
    }
  });

  it("signs out other devices when the password changes", async () => {
    const o = await organiser();
    const other = new Client();
    await other.post("/api/auth/login", { email: o.email, password: PASSWORD });
    expect((await o.post("/api/account/password", { currentPassword: "nope", newPassword: "another good one" })).status).toBe(400);
    expect((await o.post("/api/account/password", { currentPassword: PASSWORD, newPassword: "another good one" })).status).toBe(200);
    expect((await o.get("/api/events")).status).toBe(200);
    expect((await other.get("/api/events")).status).toBe(401);
  });

  it("limits password guessing", async () => {
    const o = await organiser();
    const c = new Client();
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await c.post("/api/auth/login", { email: o.email, password: "guess" })).status);
    expect(codes.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(codes[11]).toBe(429);
  });

  it("refuses writes from another site", async () => {
    const o = await organiser();
    const res = await o.call("POST", "/api/auth/logout", {}, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
  });
});

describe("who can see what", () => {
  let owner: Client, stranger: Client, slug: string, guestId: string, code: string;
  beforeAll(async () => {
    owner = await organiser();
    stranger = await organiser("Stranger");
    slug = await makeEvent(owner);
    const added = await owner.post(`/api/events/${slug}/guests`, person("Secret Person"));
    guestId = added.data.id;
    code = added.data.code;
  });

  const probes = (): ["GET" | "POST" | "PATCH" | "DELETE", string, unknown?][] => [
    ["GET", `/api/events/${slug}`],
    ["PATCH", `/api/events/${slug}`, { title: "Hacked" }],
    ["DELETE", `/api/events/${slug}`],
    ["GET", `/api/events/${slug}/live`],
    ["GET", `/api/events/${slug}/guests`],
    ["POST", `/api/events/${slug}/guests`, person()],
    ["PATCH", `/api/events/${slug}/guests/${guestId}`, { fullName: "Hacked" }],
    ["DELETE", `/api/events/${slug}/guests/${guestId}`],
    ["POST", `/api/events/${slug}/import`, { rows: [{ fullName: "A", email: "a@b.co" }] }],
    ["GET", `/api/events/${slug}/export`],
    ["POST", `/api/events/${slug}/erase`],
    ["GET", `/api/events/${slug}/access`],
    ["POST", `/api/events/${slug}/access`, { label: "x", role: "LEAD" }],
    ["DELETE", `/api/events/${slug}/access/${guestId}`],
    ["GET", `/api/door/${slug}`],
    ["POST", `/api/door/${slug}/scan`, { code }],
    ["POST", `/api/door/${slug}/sync`, { scans: [{ code }] }],
    ["POST", `/api/door/${slug}/guest/${guestId}`, { action: "undo" }],
    ["POST", `/api/door/${slug}/walk-in`, person()],
    ["GET", `/api/kiosk/${slug}`],
    ["POST", `/api/kiosk/${slug}`, { action: "ticket", code }],
  ];

  it("probes every protected event route there is", () => {
    const shape = (p: string) => p.replace(slug, "[slug]").replace(guestId, "[id]");
    const probed = new Set(probes().map(([, p]) => shape(p)));
    const protectedRoutes = allRoutes.map((r) => r.path).filter((p) => /^\/api\/(events|door|kiosk)\/\[slug\]/.test(p));
    expect(protectedRoutes.filter((p) => !probed.has(p))).toEqual([]);
  });

  it("refuses anonymous callers on every one", async () => {
    for (const [method, url, body] of probes()) {
      const res = await new Client().call(method, url, body);
      expect([method, url, res.status]).toEqual([method, url, 401]);
      expect(res.text).not.toContain("Secret Person");
    }
  });

  it("gives another organiser the same 404 as a missing event", async () => {
    for (const [method, url, body] of probes()) {
      const res = await stranger.call(method, url, body);
      expect([method, url, res.status]).toEqual([method, url, 404]);
      expect(res.error).toBe((await stranger.get("/api/events/does-not-exist")).error);
    }
    expect((await owner.get(`/api/events/${slug}/guests`)).data).toHaveLength(1);
  });

  it("can't reach a guest of one event through another", async () => {
    const mine = await makeEvent(stranger);
    expect((await stranger.patch(`/api/events/${mine}/guests/${guestId}`, { fullName: "X" })).status).toBe(404);
    expect((await stranger.del(`/api/events/${mine}/guests/${guestId}`)).status).toBe(404);
    expect((await stranger.post(`/api/door/${mine}/scan`, { code })).data).toEqual({ outcome: "UNKNOWN" });
  });

  it("keeps people off the public event page", async () => {
    const res = await new Client().get(`/api/public/events/${slug}`);
    expect(res.status).toBe(200);
    expect(res.text).not.toMatch(/Secret|@example|organizerId|latitude|capacity|registered/);
  });

  it("shows a name but no contact details on a ticket", async () => {
    const res = await new Client().get(`/api/public/tickets/${code}`);
    expect(res.data.name).toBe("Secret Person");
    expect(res.text).not.toContain("@example");
    expect((await new Client().get(`/api/public/tickets/${"x".repeat(22)}`)).status).toBe(404);
  });

  it("gives the same answer for a wrong name and an unknown email", async () => {
    const p = person("Real Name");
    await owner.post(`/api/events/${slug}/guests`, p);
    const c = new Client();
    const wrongName = await c.post(`/api/public/events/${slug}/check-in`, { email: p.email, fullName: "Wrong" });
    const wrongEmail = await c.post(`/api/public/events/${slug}/check-in`, { email: "nobody@example.test", fullName: "Real Name" });
    expect(wrongName.text).toBe(wrongEmail.text);
    expect(wrongName.status).toBe(404);
  });
});

describe("staff links and teams", () => {
  it("limits each role to its job, and hides contact details at the door", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner);
    const p = person("Door Guest");
    const { code } = (await owner.post(`/api/events/${slug}/guests`, p)).data;
    const scanner = await doorClient(owner, slug, "SCANNER");
    const lead = await doorClient(owner, slug, "LEAD");
    const kiosk = await doorClient(owner, slug, "KIOSK");

    const list = await scanner.get(`/api/door/${slug}`);
    expect(list.text).toContain("Door Guest");
    expect(list.text).not.toContain(p.email);
    expect(list.text).not.toContain(code);

    expect((await scanner.post(`/api/door/${slug}/walk-in`, person())).status).toBe(403);
    expect((await scanner.get(`/api/events/${slug}/guests`)).status).toBe(403);
    expect((await kiosk.get(`/api/door/${slug}`)).status).toBe(403);
    expect((await lead.post(`/api/door/${slug}/walk-in`, person("Walk In"))).data.outcome).toBe("ADMITTED");
    expect((await lead.get(`/api/events/${slug}/export`)).status).toBe(403);
    expect((await lead.del(`/api/events/${slug}`)).status).toBe(403);

    const other = await makeEvent(owner);
    expect((await lead.get(`/api/door/${other}`)).status).toBe(404);
  });

  it("stops working as soon as the link is turned off", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner);
    const scanner = await doorClient(owner, slug, "SCANNER");
    const { links } = (await owner.get(`/api/events/${slug}/access`)).data;
    expect(JSON.stringify(links)).not.toMatch(/token/i);
    await owner.del(`/api/events/${slug}/access/${links[0].id}`);
    expect((await scanner.get(`/api/door/${slug}`)).status).toBe(404);
  });

  it("adds team members once per invite, with viewer and manager rights", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner);
    const invite = async (role: string) => (await owner.post(`/api/events/${slug}/access`, { label: role, role })).data.url.split("#")[1];
    const token = await invite("VIEWER");
    expect((await new Client().post("/api/join", { token })).status).toBe(401);
    const viewer = await organiser("Viewer");
    expect((await viewer.post("/api/join", { token })).status).toBe(200);
    expect((await (await organiser()).post("/api/join", { token })).status).toBe(410);

    expect((await viewer.get(`/api/events/${slug}/guests`)).status).toBe(200);
    expect((await viewer.patch(`/api/events/${slug}`, { title: "No" })).status).toBe(403);
    expect((await viewer.get("/api/events")).data.map((e: { slug: string }) => e.slug)).toContain(slug);

    const manager = await organiser("Manager");
    await manager.post("/api/join", { token: await invite("MANAGER") });
    expect((await manager.patch(`/api/events/${slug}`, { title: "Renamed" })).data.title).toBe("Renamed");
    expect((await manager.del(`/api/events/${slug}`)).status).toBe(403);
    expect((await manager.get(`/api/events/${slug}/access`)).status).toBe(403);

    const { members } = (await owner.get(`/api/events/${slug}/access`)).data;
    await owner.del(`/api/events/${slug}/access/${members.find((m: { role: string }) => m.role === "MANAGER").id}`);
    expect((await manager.get(`/api/events/${slug}`)).status).toBe(404);
  });
});

describe("events", () => {
  it("saves every field on create (the first release dropped location, registration and message)", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner, {
      allowSelfRegistration: false, requireLocation: true, latitude: 6.5, longitude: 3.4, radius: 250, locationName: "Hall", successMessage: "Hi",
      startTime: "09:30", endTime: "17:00", settings: { timezone: "Africa/Lagos", retentionDays: 30 },
    });
    const { event } = (await owner.get(`/api/events/${slug}`)).data;
    expect(event).toMatchObject({ allowSelfRegistration: false, requireLocation: true, latitude: 6.5, radius: 250, successMessage: "Hi", startTime: "09:30", endTime: "17:00" });
    expect(event.settings).toMatchObject({ timezone: "Africa/Lagos", retentionDays: 30 });
  });

  it("changes only what was sent, and can clear a field", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner, { description: "Keep me", capacity: 50, startTime: "09:00" });
    await owner.patch(`/api/events/${slug}`, { title: "New", startTime: null, settings: { allowReentry: false } });
    const { event } = (await owner.get(`/api/events/${slug}`)).data;
    expect(event).toMatchObject({ title: "New", description: "Keep me", capacity: 50, startTime: null });
    expect(event.settings).toMatchObject({ allowReentry: false, selfCheckIn: true, timezone: "UTC" });
  });

  it("rejects bad input with a message per field", async () => {
    const owner = await organiser();
    const res = await owner.post("/api/events", { title: "", slug: "Bad Slug", eventDate: "2027-02-31", isRecurring: true });
    expect(res.status).toBe(400);
    expect(Object.keys(res.fields!)).toEqual(expect.arrayContaining(["title", "slug"]));
    const taken = await makeEvent(owner);
    expect((await owner.post("/api/events", { title: "X", slug: taken, eventDate: today() })).status).toBe(409);
    expect((await owner.patch(`/api/events/${taken}`, { requireLocation: true })).status).toBe(400);
  });

  it("erases attendees along with the event", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner);
    const p = person();
    await owner.post(`/api/events/${slug}/guests`, p);
    await owner.del(`/api/events/${slug}`);
    expect(await (await db()).attendee.count({ where: { email: p.email } })).toBe(0);
  });
});

describe("registration", () => {
  it("enforces questions, ticket types and consent, and records the exact wording", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner, {
      settings: {
        consentText: "I agree to be contacted", ticketTypes: [{ name: "VIP", capacity: 1 }, { name: "General" }],
        questions: [{ id: "diet", label: "Diet", type: "choice", options: ["Vegan", "Any"], required: true }, { id: "note", label: "Note", type: "text" }],
      },
    });
    const pub = new Client();
    const { ticketTypes } = (await pub.get(`/api/public/events/${slug}`)).data;
    const bare = await pub.post(`/api/public/events/${slug}/register`, person());
    expect(Object.keys(bare.fields!).sort()).toEqual(["answers.diet", "consent", "ticketTypeId"]);
    const good = { ...person(), consent: true, ticketTypeId: ticketTypes[0].id, answers: { diet: "Vegan", hacked: "x" } };
    expect((await pub.post(`/api/public/events/${slug}/register`, { ...good, answers: { diet: "Meat" } })).status).toBe(400);
    expect((await pub.post(`/api/public/events/${slug}/register`, good)).status).toBe(200);
    // VIP is now full, General isn't.
    expect((await pub.post(`/api/public/events/${slug}/register`, { ...good, ...person() })).code).toBe("FULL");
    expect((await pub.post(`/api/public/events/${slug}/register`, { ...good, ...person(), ticketTypeId: ticketTypes[1].id })).status).toBe(200);
    const row = await (await db()).registration.findFirst({ where: { attendee: { email: good.email } } });
    expect(row).toMatchObject({ consentText: "I agree to be contacted", answers: { diet: "Vegan" } });
    expect(row!.consentAt).toBeInstanceOf(Date);
  });

  it("never oversells when people register at the same moment, and moves the waiting list up", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner, { capacity: 3, settings: { waitlistEnabled: true } });
    const people = Array.from({ length: 10 }, (_, i) => person(`Guest ${i}`));
    const results = await Promise.all(people.map((p) => new Client().post(`/api/public/events/${slug}/register`, p)));
    expect(results.map((r) => r.status)).toEqual(Array(10).fill(200));
    expect(results.filter((r) => !r.data.waitlisted)).toHaveLength(3);

    const waiting = results.filter((r) => r.data.waitlisted);
    expect((await new Client().get(`/api/public/tickets/${waiting[0].data.ticket}`)).data.waitingPlace).toBeGreaterThan(0);
    expect((await owner.post(`/api/door/${slug}/scan`, { code: waiting[0].data.ticket })).data.outcome).toBe("WAITLISTED");

    await new Client().del(`/api/public/tickets/${results.find((r) => !r.data.waitlisted)!.data.ticket}`);
    let live = (await owner.get(`/api/events/${slug}/live`)).data;
    expect([live.registered, live.waitlisted]).toEqual([3, 6]);
    await owner.patch(`/api/events/${slug}`, { capacity: 5 });
    live = (await owner.get(`/api/events/${slug}/live`)).data;
    expect([live.registered, live.waitlisted]).toEqual([5, 4]);
  });

  it("makes everything that takes a place wait its turn", async () => {
    // Races pass by luck. Holding the lock from outside shows each route really queues for it.
    const owner = await organiser();
    const slug = await makeEvent(owner, { capacity: 1 });
    const guest = person("Early Guest");
    const { ticket } = (await new Client().post(`/api/public/events/${slug}/register`, guest)).data;
    const db = new pg.Client({ connectionString: urlFor("validcheck_test") });
    await db.connect();
    await db.query("BEGIN");
    await db.query(`SELECT pg_advisory_xact_lock(hashtextextended((SELECT "id" FROM "CheckInPage" WHERE "slug" = $1), 0))`, [slug]);
    const finished: string[] = [];
    const calls = {
      register: new Client().post(`/api/public/events/${slug}/register`, person()),
      "walk-in": owner.post(`/api/door/${slug}/walk-in`, person()),
      "self check-in": new Client().post(`/api/public/events/${slug}/check-in`, { ticket }),
      scan: owner.post(`/api/door/${slug}/scan`, { code: ticket }),
    };
    const all = Promise.all(Object.entries(calls).map(([name, call]) => call.then((r) => { finished.push(name); return r; })));
    await new Promise((r) => setTimeout(r, 700));
    expect(finished).toEqual([]);
    await db.query("COMMIT");
    await db.end();
    const [register, walkIn, self, scan] = await all;
    expect([register.code, walkIn.code]).toEqual(["FULL", "FULL"]);
    expect([self.data.outcome, scan.data.outcome].sort()).toEqual(["ADMITTED", "ALREADY_IN"]);
  });

  it("refuses a second registration for the same email, whatever its case", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner);
    const p = person();
    expect((await new Client().post(`/api/public/events/${slug}/register`, p)).status).toBe(200);
    const again = await new Client().post(`/api/public/events/${slug}/register`, { ...p, email: p.email.toUpperCase() });
    expect(again.code).toBe("ALREADY_REGISTERED");
    expect(again.text).not.toContain("ticket");
  });

  it("closes when the organiser says so or the event is over", async () => {
    const owner = await organiser();
    const closed = await makeEvent(owner, { allowSelfRegistration: false });
    const off = await makeEvent(owner, { isActive: false });
    const past = await makeEvent(owner, { eventDate: day(-10) });
    for (const s of [closed, off, past]) expect((await new Client().post(`/api/public/events/${s}/register`, person())).status).toBe(403);
  });

  it("imports good rows and explains the rest", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner, { settings: { ticketTypes: [{ name: "VIP" }] } });
    const p = person("First");
    const res = await owner.post(`/api/events/${slug}/import`, {
      rows: [
        { fullName: p.fullName, email: p.email, ticketType: "vip" },
        { fullName: "Dup", email: p.email.toUpperCase() },
        { fullName: "Bad", email: "nope" },
        { fullName: "", email: "x@example.test" },
        { fullName: "Odd", email: person().email, ticketType: "Gold" },
      ],
    });
    expect(res.data.added).toBe(1);
    expect(res.data.skipped.map((s: { row: number }) => s.row)).toEqual([2, 3, 4, 5]);
  });
});

describe("the door", () => {
  const setup = async (over: Record<string, unknown> = {}) => {
    const owner = await organiser();
    const slug = await makeEvent(owner, over);
    const { id, code } = (await owner.post(`/api/events/${slug}/guests`, person("Ada Lovelace"))).data;
    return { owner, slug, id, code };
  };

  it("lets a ticket in once, even when four phones scan it together", async () => {
    const { owner, slug, code } = await setup();
    const phones = await Promise.all([1, 2, 3, 4].map(() => doorClient(owner, slug, "SCANNER")));
    const results = await Promise.all(phones.map((p) => p.post(`/api/door/${slug}/scan`, { code: `https://site.example/t/${code}` })));
    expect(results.map((r) => r.data.outcome).sort()).toEqual(["ADMITTED", "ALREADY_IN", "ALREADY_IN", "ALREADY_IN"]);
    expect((await owner.get(`/api/events/${slug}/live`)).data).toMatchObject({ arrived: 1, inside: 1 });
  });

  it("checks out, allows re-entry, and counts the person once", async () => {
    const { owner, slug, id, code } = await setup();
    await owner.post(`/api/door/${slug}/scan`, { code });
    expect((await owner.post(`/api/door/${slug}/guest/${id}`, { action: "checkout" })).status).toBe(200);
    expect((await owner.post(`/api/door/${slug}/guest/${id}`, { action: "checkout" })).status).toBe(409);
    expect((await owner.get(`/api/events/${slug}/live`)).data).toMatchObject({ arrived: 1, inside: 0 });
    expect((await owner.post(`/api/door/${slug}/scan`, { code })).data.outcome).toBe("REENTRY");
    expect((await owner.get(`/api/events/${slug}/live`)).data).toMatchObject({ arrived: 1, inside: 1 });
  });

  it("blocks re-entry when it's switched off, and can undo a mistake", async () => {
    const { owner, slug, id, code } = await setup({ settings: { allowReentry: false } });
    await owner.post(`/api/door/${slug}/scan`, { code });
    await owner.post(`/api/door/${slug}/guest/${id}`, { action: "checkout" });
    expect((await owner.post(`/api/door/${slug}/scan`, { code })).data.outcome).toBe("NO_REENTRY");
    await owner.post(`/api/door/${slug}/guest/${id}`, { action: "undo" });
    await owner.post(`/api/door/${slug}/guest/${id}`, { action: "undo" });
    expect((await owner.get(`/api/events/${slug}/live`)).data.arrived).toBe(0);
  });

  it("syncs offline scans with their own times, and a resend changes nothing", async () => {
    const { owner, slug, code } = await setup();
    const at = new Date(Date.now() - 3_600_000).toISOString();
    const scans = [
      { code, clientId: crypto.randomUUID(), at },
      { code, clientId: crypto.randomUUID(), at: new Date().toISOString() },
      { code: "unknownunknownunknown1", clientId: crypto.randomUUID(), at },
    ];
    const first = await owner.post(`/api/door/${slug}/sync`, { scans });
    expect(first.data.results.map((r: { outcome: string }) => r.outcome)).toEqual(["ADMITTED", "ALREADY_IN", "UNKNOWN"]);
    const again = await owner.post(`/api/door/${slug}/sync`, { scans });
    expect(again.data.results[0].outcome).toBe("ADMITTED");
    const live = (await owner.get(`/api/events/${slug}/live`)).data;
    expect(live.recent).toHaveLength(1);
    expect(live.recent[0].in).toBe(at);
  });

  it("doesn't trust scan times from the future", async () => {
    const { owner, slug, code } = await setup();
    await owner.post(`/api/door/${slug}/scan`, { code, clientId: crypto.randomUUID(), at: "2099-01-01T00:00:00.000Z" });
    const [entry] = (await owner.get(`/api/events/${slug}/live`)).data.recent;
    expect(Date.parse(entry.in)).toBeLessThanOrEqual(Date.now());
  });

  it("counts a repeating event afresh each session", async () => {
    const { owner, slug, code } = await setup({ isRecurring: true, recurrencePattern: "DAILY", eventDate: day(-5) });
    const at = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await owner.post(`/api/door/${slug}/sync`, { scans: [{ code, clientId: crypto.randomUUID(), at }] });
    expect((await owner.post(`/api/door/${slug}/scan`, { code })).data.outcome).toBe("ADMITTED");
    expect((await owner.post(`/api/door/${slug}/scan`, { code })).data.outcome).toBe("ALREADY_IN");
    const live = (await owner.get(`/api/events/${slug}/live`)).data;
    expect(live.sessions).toHaveLength(2);
    expect(live.arrived).toBe(1);
  });

  it("runs the kiosk without revealing who is registered", async () => {
    const { owner, slug, code } = await setup();
    const p = person("Grace Hopper");
    await owner.post(`/api/events/${slug}/guests`, p);
    const kiosk = await doorClient(owner, slug, "KIOSK");
    expect((await kiosk.post(`/api/kiosk/${slug}`, { action: "ticket", code })).data).toEqual({ outcome: "ADMITTED", name: "Ada" });
    expect((await kiosk.post(`/api/kiosk/${slug}`, { action: "lookup", email: p.email, fullName: "No" })).status).toBe(404);
    expect((await kiosk.post(`/api/kiosk/${slug}`, { action: "lookup", email: p.email, fullName: "grace hopper" })).data.outcome).toBe("ADMITTED");
    expect((await kiosk.post(`/api/kiosk/${slug}`, { action: "walkin", ...person("New Here") })).data).toMatchObject({ outcome: "ADMITTED", name: "New" });
  });
});

describe("self check-in", () => {
  it("works by ticket, and by name and email, inside the event's hours", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner, { successMessage: "Welcome in" });
    const a = person("Zoë O'Neil");
    const { ticket } = (await new Client().post(`/api/public/events/${slug}/register`, a)).data;
    const first = await new Client().post(`/api/public/events/${slug}/check-in`, { email: a.email, fullName: "zoe oneil" });
    expect(first.status).toBe(404); // the apostrophe separates words
    const ok = await new Client().post(`/api/public/events/${slug}/check-in`, { email: a.email, fullName: "zoe o neil" });
    expect(ok.data).toMatchObject({ outcome: "ADMITTED", message: "Welcome in" });
    expect((await new Client().post(`/api/public/events/${slug}/check-in`, { ticket })).data.outcome).toBe("ALREADY_IN");
    expect((await new Client().get(`/api/public/tickets/${ticket}`)).data.inside).toBe(true);

    const future = await makeEvent(owner, { eventDate: day(20) });
    const reg = await new Client().post(`/api/public/events/${future}/register`, { ...person(), checkIn: true });
    expect(reg.data.checkIn.done).toBe(false);
    expect((await new Client().post(`/api/public/events/${future}/check-in`, { ticket: reg.data.ticket })).status).toBe(403);
  });

  it("registers and checks in together on the day", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner);
    const res = await new Client().post(`/api/public/events/${slug}/register`, { ...person(), checkIn: true });
    expect(res.data.checkIn).toEqual({ done: true });
  });

  it("checks the reported distance, including at zero coordinates", async () => {
    const owner = await organiser();
    // The first release treated latitude 0 as missing.
    const slug = await makeEvent(owner, { requireLocation: true, latitude: 0, longitude: 0, radius: 100 });
    const { ticket } = (await new Client().post(`/api/public/events/${slug}/register`, person())).data;
    const go = (at: object) => new Client().post(`/api/public/events/${slug}/check-in`, { ticket, ...at });
    expect((await go({})).code).toBe("LOCATION_NEEDED");
    expect((await go({ latitude: 1, longitude: 1 })).code).toBe("TOO_FAR");
    expect((await go({ latitude: 0, longitude: 0 })).data.outcome).toBe("ADMITTED");
  });

  it("can be left to staff only", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner, { settings: { selfCheckIn: false } });
    const { ticket } = (await new Client().post(`/api/public/events/${slug}/register`, person())).data;
    expect((await new Client().post(`/api/public/events/${slug}/check-in`, { ticket })).code).toBe("STAFF_ONLY");
  });
});

describe("privacy controls", () => {
  it("lets attendees erase themselves", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner);
    const p = person();
    const { ticket } = (await new Client().post(`/api/public/events/${slug}/register`, { ...p, checkIn: true })).data;
    expect((await new Client().del(`/api/public/tickets/${ticket}`)).status).toBe(200);
    expect((await new Client().get(`/api/public/tickets/${ticket}`)).status).toBe(404);
    expect(await (await db()).attendee.count({ where: { email: p.email } })).toBe(0);
    expect((await owner.get("/api/audit")).text).not.toContain(p.email);
  });

  it("erases only events past their retention date", async () => {
    const owner = await organiser();
    const old = await makeEvent(owner, { eventDate: day(-40), settings: { retentionDays: 30 } });
    const recent = await makeEvent(owner, { eventDate: day(-10), settings: { retentionDays: 30 } });
    const kept = await makeEvent(owner, { eventDate: day(-400) });
    for (const s of [old, recent, kept]) await owner.post(`/api/events/${s}/guests`, person());
    const { runRetention } = await import("@/lib/server/guests");
    await runRetention();
    const left = async (s: string) => (await owner.get(`/api/events/${s}/guests`)).data.length;
    expect([await left(old), await left(recent), await left(kept)]).toEqual([0, 1, 1]);
  });

  it("splits an attendee the first release shared between organisers", async () => {
    const prisma = await db();
    const [a, b] = [await organiser("A"), await organiser("B")];
    const [slugA, slugB] = [await makeEvent(a), await makeEvent(b)];
    const shared = await prisma.attendee.create({ data: { ...person("Shared Person") } });
    for (const slug of [slugA, slugB]) {
      const page = await prisma.checkInPage.findUniqueOrThrow({ where: { slug } });
      await prisma.checkIn.create({ data: { checkInPageId: page.id, attendeeId: shared.id } });
    }
    const [guest] = (await a.get(`/api/events/${slugA}/guests`)).data;
    expect(guest).toMatchObject({ name: "Shared Person", source: "LEGACY", entries: 1, inside: true });
    await a.patch(`/api/events/${slugA}/guests/${guest.id}`, { fullName: "Edited By A" });
    expect((await b.get(`/api/events/${slugB}/guests`)).data[0].name).toBe("Shared Person");
    expect((await a.get(`/api/events/${slugA}/guests`)).data[0]).toMatchObject({ name: "Edited By A", entries: 1 });
    await a.del(`/api/events/${slugA}/guests/${guest.id}`);
    expect((await b.get(`/api/events/${slugB}/guests`)).data).toHaveLength(1);
  });

  it("exports without letting a name run as a spreadsheet formula", async () => {
    const owner = await organiser();
    const slug = await makeEvent(owner);
    await new Client().post(`/api/public/events/${slug}/register`, { ...person('=HYPERLINK("http://evil")'), checkIn: true });
    for (const kind of ["guests", "entries"]) {
      const csv = (await owner.get(`/api/events/${slug}/export?kind=${kind}`)).text;
      expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    }
  });

  it("turns on row level security for every table", async () => {
    const rows = await (await db()).$queryRaw<{ relname: string }[]>`
      SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity AND relname <> '_prisma_migrations'`;
    expect(rows).toEqual([]);
  });
});

it("does not leak internals when something breaks", async () => {
  const c = new Client();
  expect((await c.call("POST", "/api/auth/login", "{not json")).status).toBe(400);
  const { route } = await import("@/lib/server/http");
  const { NextRequest } = await import("next/server");
  const broken = route(async () => { throw new Error("connection to postgres://user:pw@host failed"); });
  const res = await broken(new NextRequest("http://localhost:3000/x"), { params: Promise.resolve({}) });
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain("postgres");
});
