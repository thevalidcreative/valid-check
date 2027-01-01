import { authorize } from "@/lib/server/access";
import { audit } from "@/lib/server/audit";
import { prisma } from "@/lib/server/db";
import { route } from "@/lib/server/http";

/** Turns off a link, or removes a team member. Takes effect on their next request. */
export const DELETE = route(async (request, { slug, id }) => {
  const { event } = await authorize(request, slug, "manageAccess");
  const links = await prisma.accessLink.updateMany({ where: { id, checkInPageId: event.id, revokedAt: null }, data: { revokedAt: new Date() } });
  const members = links.count ? { count: 0 } : await prisma.eventMember.deleteMany({ where: { organizerId: id, checkInPageId: event.id } });
  if (links.count || members.count) await audit(event, links.count ? "LINK_REVOKED" : "MEMBER_REMOVED");
  return { ok: true };
});
