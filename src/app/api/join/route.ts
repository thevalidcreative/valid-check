import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/lib/server/audit";
import { doorCookie } from "@/lib/server/access";
import { requireOrganizer, setCookie, sha256 } from "@/lib/server/auth";
import { prisma, schemaReady } from "@/lib/server/db";
import { ApiError, needsUpdate, parseBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/rate-limit";

/** Trades a link for access: a cookie for door staff, membership for team invites. */
export const POST = route(async (request) => {
  if (!(await schemaReady())) throw needsUpdate();
  await limit(request, "join", 60, 600);
  const { token } = await parseBody(request, z.object({ token: z.string().min(20).max(100) }));
  const link = await prisma.accessLink.findUnique({ where: { tokenHash: sha256(token) }, include: { checkInPage: true } });
  if (!link || link.revokedAt || link.expiresAt < new Date())
    throw new ApiError(410, "This link has expired or been turned off. Ask the organiser for a new one.", "LINK_GONE");
  const event = link.checkInPage;
  const now = new Date();

  if (link.role === "VIEWER" || link.role === "MANAGER") {
    const organizer = await requireOrganizer(request);
    if (organizer.id !== event.organizerId) {
      await prisma.$transaction(async (tx) => {
        // Invites work once: claim it first, so two people can't both use it.
        const claimed = await tx.accessLink.updateMany({ where: { id: link.id, revokedAt: null }, data: { revokedAt: now, lastUsedAt: now } });
        if (!claimed.count) throw new ApiError(410, "This invite has already been used.", "LINK_GONE");
        const id = { checkInPageId: event.id, organizerId: organizer.id };
        await tx.eventMember.upsert({ where: { checkInPageId_organizerId: id }, update: { role: link.role }, create: { ...id, role: link.role } });
        await audit(event, "MEMBER_JOINED", { role: link.role }, tx);
      });
    }
    return { goto: `/dashboard/events/${event.slug}` };
  }

  await prisma.accessLink.update({ where: { id: link.id }, data: { lastUsedAt: now } });
  const response = NextResponse.json({ data: { goto: link.role === "KIOSK" ? `/kiosk/${event.slug}` : `/door/${event.slug}` } });
  setCookie(request, response, doorCookie(event.id), token, Math.ceil((link.expiresAt.getTime() - now.getTime()) / 1000));
  return response;
});
