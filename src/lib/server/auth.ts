import { createHash, createHmac, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import type { NextRequest, NextResponse } from "next/server";
import { prisma, type Organizer } from "./db";
import { isHttps, signingKey } from "./env";
import { ApiError } from "./http";

const COOKIE = "vc_session";
const WEEK = 7 * 24 * 60 * 60;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = (bytes = 24) => randomBytes(bytes).toString("base64url");
export const hashPassword = (p: string) => bcrypt.hash(p, 12);

/** Changes when the password does, which signs out every other device. */
const passwordMark = (o: Pick<Organizer, "id" | "passwordHash">) =>
  createHmac("sha256", signingKey()).update(`${o.id}|${o.passwordHash ?? ""}`).digest("base64url").slice(0, 16);

/** Spends the same time whether or not the account exists. */
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO7ZpZ5Zp3bJ1xq3h6vN6Yw1m3m0aG9lK";
export async function checkPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  const ok = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return ok && !!hash;
}

export function sign(purpose: string, payload: object, seconds: number): string {
  return jwt.sign(payload, signingKey(), { algorithm: "HS256", expiresIn: seconds, audience: purpose });
}
export function unsign<T>(purpose: string, token: string | undefined): T | null {
  if (!token) return null;
  try {
    return jwt.verify(token, signingKey(), { algorithms: ["HS256"], audience: purpose }) as T;
  } catch {
    return null;
  }
}

export function setCookie(request: NextRequest, response: NextResponse, name: string, value: string, maxAge: number) {
  response.cookies.set(name, value, { httpOnly: true, sameSite: "lax", secure: isHttps(request), path: "/", maxAge });
}

export function startSession(request: NextRequest, response: NextResponse, organizer: Organizer) {
  setCookie(request, response, COOKIE, sign("session", { sub: organizer.id, mark: passwordMark(organizer) }, WEEK), WEEK);
  return response;
}
export function endSession(request: NextRequest, response: NextResponse) {
  setCookie(request, response, COOKIE, "", 0);
  // Cookie from the first release, signed with a key that was public.
  setCookie(request, response, "token", "", 0);
  return response;
}

export async function currentOrganizer(request: NextRequest): Promise<Organizer | null> {
  const claims = unsign<{ sub: string; mark: string }>("session", request.cookies.get(COOKIE)?.value);
  if (!claims) return null;
  const organizer = await prisma.organizer.findUnique({ where: { id: claims.sub } });
  return organizer && passwordMark(organizer) === claims.mark ? organizer : null;
}

export async function requireOrganizer(request: NextRequest): Promise<Organizer> {
  const organizer = await currentOrganizer(request);
  if (!organizer) throw new ApiError(401, "Sign in to continue.", "SIGN_IN");
  return organizer;
}
