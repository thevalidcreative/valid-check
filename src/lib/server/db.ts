import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "../../../prisma/generated/client";
import { databaseUrl } from "./env";

export { Prisma };
export type {
  CheckInPage,
  Registration,
  Attendee,
  Organizer,
  EventSettings,
  TicketType,
} from "../../../prisma/generated/client";

const store = globalThis as unknown as { vcPrisma?: PrismaClient; vcReady?: { value: boolean; until: number } };

function client(): PrismaClient {
  store.vcPrisma ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl() }) });
  return store.vcPrisma;
}

/** Connects on first use, so `next build` needs no database. */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_, prop) {
    const c = client();
    const value = Reflect.get(c, prop);
    return typeof value === "function" ? value.bind(c) : value;
  },
});

export type Tx = Prisma.TransactionClient;

/**
 * True once the event platform migration has been applied.
 *
 * The release may reach a live site before its owner has migrated the database.
 * Until then the app runs in "basic" mode: sign-in, events, and on-the-day
 * registration and check-in work from the original tables, and the rest says
 * it needs the update.
 */
export async function schemaReady(): Promise<boolean> {
  const cached = store.vcReady;
  if (cached && (cached.value || cached.until > Date.now())) return cached.value;
  // RateLimit is the last table the migration creates; Prisma applies the file as one batch.
  const rows = await prisma.$queryRaw<{ ok: boolean }[]>`
    SELECT to_regclass('"RateLimit"') IS NOT NULL AND to_regclass('"Registration"') IS NOT NULL AS ok`;
  store.vcReady = { value: !!rows[0]?.ok, until: Date.now() + 20_000 };
  return store.vcReady.value;
}

/** Serialises work on one event, so capacity and double check-in rules can't race. */
export const lockEvent = (tx: Tx, eventId: string) =>
  tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${eventId}, 0))) AS l`;
