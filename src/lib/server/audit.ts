import { prisma, type Prisma, type Tx } from "./db";

/**
 * Written to the owner's log. Never put names, emails or answers in `details`:
 * the log outlives the attendees it refers to.
 */
export async function audit(
  event: { organizerId: string; id?: string; slug?: string },
  action: string,
  details: Prisma.InputJsonObject = {},
  db: Tx = prisma,
) {
  await db.auditLog.create({
    data: {
      organizerId: event.organizerId,
      action,
      metadata: { ...(event.slug ? { event: event.slug } : {}), ...details },
    },
  });
}
