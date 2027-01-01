import { NextResponse } from "next/server";
import { checkPassword, startSession } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";
import { ApiError, clientIp, parseBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/rate-limit";
import { loginSchema } from "@/lib/schemas";

export const POST = route(async (request) => {
  const { email, password } = await parseBody(request, loginSchema);
  await limit(request, "login-ip", 60, 900);
  await limit(request, "login-pair", 10, 900, `${email}|${clientIp(request)}`);
  await limit(request, "login-email", 60, 900, email);
  const organizer = await prisma.organizer.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  // Checked even when there is no account, so the response time gives nothing away.
  if (!(await checkPassword(password, organizer?.passwordHash)) || !organizer)
    throw new ApiError(401, "That email and password don't match.", "BAD_LOGIN");
  return startSession(request, NextResponse.json({ data: { ok: true } }), organizer);
});
