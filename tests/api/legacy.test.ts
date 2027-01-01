import { expect, it } from "vitest";
import { urlFor } from "../databases";
import { Client, makeEvent, organiser, person, today } from "./client";

// The new release against a database the owner hasn't migrated yet.
process.env.DATABASE_URL = urlFor("validcheck_legacy");

it("keeps the live site's main flow working before the migration", async () => {
  const owner = await organiser();
  expect((await owner.get("/api/auth/me")).data.upgraded).toBe(false);
  const slug = await makeEvent(owner, { allowSelfRegistration: true, capacity: 2 });
  expect((await owner.get("/api/events")).data[0]).toMatchObject({ slug, registered: 0 });

  const p = person("Basic Mode");
  const reg = await new Client().post(`/api/public/events/${slug}/register`, p);
  expect(reg.data).toMatchObject({ outcome: "ADMITTED" });
  expect((await new Client().post(`/api/public/events/${slug}/register`, p)).code).toBe("ALREADY_REGISTERED");
  expect((await new Client().post(`/api/public/events/${slug}/check-in`, { email: p.email, fullName: "basic mode" })).data.outcome).toBe("ALREADY_IN");

  await new Client().post(`/api/public/events/${slug}/register`, person());
  const late = person();
  expect((await new Client().post(`/api/public/events/${slug}/register`, late)).code).toBe("FULL");
  const { prisma } = await import("@/lib/server/db");
  expect(await prisma.attendee.count({ where: { email: late.email } })).toBe(0);

  const live = (await owner.get(`/api/events/${slug}/live`)).data;
  expect(live).toMatchObject({ arrived: 2, inside: 2, registered: 2 });
  expect((await owner.get(`/api/events/${slug}/guests`)).data).toHaveLength(2);
  expect((await owner.get(`/api/events/${slug}/export`)).text).toContain(p.email);
  expect((await owner.patch(`/api/events/${slug}`, { title: "Renamed" })).data.title).toBe("Renamed");
  expect((await owner.del(`/api/events/${slug}`)).status).toBe(200);
  expect(await prisma.attendee.count({ where: { email: p.email } })).toBe(0);
});

it("says clearly when a feature needs the migration", async () => {
  const owner = await organiser();
  const slug = await makeEvent(owner);
  for (const res of [
    await owner.post(`/api/events/${slug}/guests`, person()),
    await owner.get(`/api/door/${slug}`),
    await owner.get(`/api/events/${slug}/access`),
    await owner.patch(`/api/events/${slug}`, { settings: { timezone: "Africa/Lagos" } }),
    await new Client().get(`/api/public/tickets/${"a".repeat(22)}`),
  ]) expect([res.status, res.code]).toEqual([503, "UPDATE_NEEDED"]);
});

it("still keeps organisers apart", async () => {
  const [a, b] = [await organiser(), await organiser()];
  const slug = await makeEvent(a);
  expect((await b.get(`/api/events/${slug}/guests`)).status).toBe(404);
  expect((await new Client().get(`/api/events/${slug}/guests`)).status).toBe(401);
});

it("works on the migrated database with rows written before the migration", async () => {
  const { prisma } = await import("@/lib/server/db");
  const owner = await organiser();
  const slug = await makeEvent(owner, { eventDate: today() });
  await new Client().post(`/api/public/events/${slug}/register`, person("Before Migration"));
  const before = await prisma.checkIn.count();

  const pg = (await import("pg")).default;
  const { readFileSync } = await import("node:fs");
  const { PLATFORM_MIGRATION } = await import("../databases");
  const raw = new pg.Client({ connectionString: urlFor("validcheck_legacy") });
  await raw.connect();
  await raw.query(readFileSync(`prisma/migrations/${PLATFORM_MIGRATION}/migration.sql`, "utf8"));
  await raw.end();
  (globalThis as unknown as { vcReady?: unknown }).vcReady = undefined; // what 20 seconds would do

  expect((await owner.get("/api/auth/me")).data.upgraded).toBe(true);
  const [guest] = (await owner.get(`/api/events/${slug}/guests`)).data;
  expect(guest).toMatchObject({ name: "Before Migration", source: "LEGACY", inside: true });
  expect(guest.code).toMatch(/^[a-f0-9]{32}$/);
  expect((await owner.post(`/api/door/${slug}/scan`, { code: guest.code })).data.outcome).toBe("ALREADY_IN");
  expect(await prisma.checkIn.count()).toBe(before);
});
