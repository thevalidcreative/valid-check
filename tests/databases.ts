import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

/** A PostgreSQL server the tests may create and drop databases on. Never a real one. */
export const SERVER = process.env.TEST_DATABASE_SERVER ?? "postgresql://vc:vc@localhost:5432";
export const urlFor = (name: string) => `${SERVER}/${name}`;
export const PLATFORM_MIGRATION = "20270101170000_event_platform";

export async function recreate(name: string) {
  if (!/^validcheck_(test|legacy|e2e|basic)$/.test(name)) throw new Error(`Refusing to recreate ${name}`);
  const admin = new pg.Client({ connectionString: `${SERVER}/postgres` });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
}

export function migrate(name: string) {
  execFileSync("npx", ["prisma", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: urlFor(name) }, stdio: "pipe" });
}

/** The database as the first release left it. */
export async function migrateLegacy(name: string) {
  const db = new pg.Client({ connectionString: urlFor(name) });
  await db.connect();
  for (const dir of readdirSync("prisma/migrations").sort()) {
    if (dir >= PLATFORM_MIGRATION) continue;
    await db.query(readFileSync(`prisma/migrations/${dir}/migration.sql`, "utf8"));
  }
  await db.end();
}
