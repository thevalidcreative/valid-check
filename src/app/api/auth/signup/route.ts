import { NextResponse } from "next/server";
import { hashPassword, startSession } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";
import { ApiError, parseBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/rate-limit";
import { signupSchema } from "@/lib/schemas";

export const POST = route(async (request) => {
  await limit(request, "signup", 20, 3600);
  const { email, name, password } = await parseBody(request, signupSchema);
  const existing = await prisma.organizer.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (existing) throw new ApiError(409, "An account with this email already exists. Sign in instead.", "EXISTS", { email: "Already has an account" });
  const organizer = await prisma.organizer.create({ data: { email, name, passwordHash: await hashPassword(password) } });
  return startSession(request, NextResponse.json({ data: { ok: true } }), organizer);
});
