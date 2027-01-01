import { requireOrganizer } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";
import { route } from "@/lib/server/http";

export const GET = route(async (request) => {
  const organizer = await requireOrganizer(request);
  const page = Math.max(1, Math.min(10_000, Number(request.nextUrl.searchParams.get("page")) || 1));
  const size = 50;
  const where = { organizerId: organizer.id };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * size, take: size, select: { id: true, action: true, metadata: true, createdAt: true } }),
    prisma.auditLog.count({ where }),
  ]);
  return { items, page, pages: Math.max(1, Math.ceil(total / size)), total };
});
