import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { prisma, schemaReady } from "./db";
import { ApiError, clientIp } from "./http";

const memory = new Map<string, { count: number; resetAt: number }>();

/**
 * Fixed-window limiter. Counts live in PostgreSQL so every server instance
 * shares them; before the database update they fall back to this process only.
 *
 * Limits are set per action. A single per-address limit would lock out a venue,
 * where hundreds of attendees share one Wi-Fi address.
 */
export async function limit(request: NextRequest, action: string, max: number, windowSeconds: number, subject?: string) {
  const key = createHash("sha256")
    .update(`${action}|${subject ?? clientIp(request)}`)
    .digest("hex");
  const count = (await schemaReady()) ? await hitDatabase(key, windowSeconds) : hitMemory(key, windowSeconds);
  if (count > max) throw new ApiError(429, "Too many attempts. Wait a few minutes and try again.", "RATE_LIMITED");
}

async function hitDatabase(key: string, windowSeconds: number): Promise<number> {
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, (now() AT TIME ZONE 'UTC') + make_interval(secs => ${windowSeconds}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" < (now() AT TIME ZONE 'UTC') THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < (now() AT TIME ZONE 'UTC') THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;
  return rows[0].count;
}

function hitMemory(key: string, windowSeconds: number): number {
  const now = Date.now();
  if (memory.size > 10_000) for (const [k, v] of memory) if (v.resetAt < now) memory.delete(k);
  const entry = memory.get(key);
  if (!entry || entry.resetAt < now) {
    memory.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return 1;
  }
  return ++entry.count;
}
