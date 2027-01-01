import { NextResponse } from "next/server";
import { checkPassword, hashPassword, requireOrganizer, startSession } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";
import { ApiError, parseBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/rate-limit";
import { passwordSchema } from "@/lib/schemas";

export const POST = route(async (request) => {
  const organizer = await requireOrganizer(request);
  await limit(request, "password", 10, 900, organizer.id);
  const { currentPassword, newPassword } = await parseBody(request, passwordSchema);
  if (organizer.passwordHash && !(await checkPassword(currentPassword ?? "", organizer.passwordHash)))
    throw new ApiError(400, "Your current password isn't right.", "INVALID", { currentPassword: "That isn't your current password" });
  const updated = await prisma.organizer.update({
    where: { id: organizer.id },
    data: { passwordHash: await hashPassword(newPassword) },
  });
  // Every other session stops working; this one gets a fresh cookie.
  return startSession(request, NextResponse.json({ data: { ok: true } }), updated);
});
