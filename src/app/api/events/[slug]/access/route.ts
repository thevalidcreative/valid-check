import { authorize } from "@/lib/server/access";
import { audit } from "@/lib/server/audit";
import { newToken, sha256 } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";
import { siteUrl } from "@/lib/server/env";
import { ApiError, parseBody, route } from "@/lib/server/http";
import { linkSchema } from "@/lib/schemas";

export const GET = route(async (request, { slug }) => {
  const { event } = await authorize(request, slug, "manageAccess");
  const [links, members] = await Promise.all([
    prisma.accessLink.findMany({
      where: { checkInPageId: event.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, label: true, role: true, expiresAt: true, lastUsedAt: true },
    }),
    prisma.eventMember.findMany({
      where: { checkInPageId: event.id },
      orderBy: { createdAt: "asc" },
      select: { role: true, organizer: { select: { id: true, name: true, email: true } } },
    }),
  ]);
  return { links, members: members.map((m) => ({ role: m.role, ...m.organizer })) };
});

/** The link is returned once. Only its hash is stored, so it can't be shown again. */
export const POST = route(async (request, { slug }) => {
  const { event } = await authorize(request, slug, "manageAccess");
  const { label, role, days } = await parseBody(request, linkSchema);
  const active = await prisma.accessLink.count({ where: { checkInPageId: event.id, revokedAt: null, expiresAt: { gt: new Date() } } });
  if (active >= 100) throw new ApiError(409, "This event already has 100 active links. Turn some off first.", "LIMIT");
  const token = newToken();
  const link = await prisma.accessLink.create({
    data: { checkInPageId: event.id, label, role, tokenHash: sha256(token), expiresAt: new Date(Date.now() + days * 86_400_000) },
  });
  await audit(event, "LINK_CREATED", { label, role });
  // After the #, so it never reaches server logs or Referer headers.
  return { id: link.id, url: `${siteUrl(request)}/join#${token}` };
});
