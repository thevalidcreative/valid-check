import { NextResponse } from "next/server";
import { setCookie, sign, startSession, unsign } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";
import { googleConfig, siteUrl } from "@/lib/server/env";
import { route } from "@/lib/server/http";
import { GOOGLE_GUEST_COOKIE, type GoogleGuest } from "@/lib/server/public";
import { safeNext } from "@/lib/format";

interface IdToken {
  iss: string;
  aud: string;
  exp: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export const GET = route(async (request) => {
  const base = siteUrl(request);
  const saved = unsign<{ state: string; slug: string; next: string }>("oauth", request.cookies.get("vc_oauth")?.value);
  const back = saved?.slug ? `/checkin/${encodeURIComponent(saved.slug)}` : "/auth";
  const fail = () => {
    const res = NextResponse.redirect(`${base}${back}?error=google`);
    setCookie(request, res, "vc_oauth", "", 0);
    return res;
  };

  const google = googleConfig();
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (!google || !saved || !code || params.get("state") !== saved.state) return fail();

  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: google.id,
        client_secret: google.secret,
        code,
        grant_type: "authorization_code",
        redirect_uri: `${base}/api/auth/google/callback`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return fail();
    const { id_token } = (await res.json()) as { id_token?: string };
    if (!id_token) return fail();
    // This token came straight from Google over TLS, so OpenID Connect allows checking
    // its claims without its signature (Core 1.0, section 3.1.3.7).
    const claims = JSON.parse(Buffer.from(id_token.split(".")[1], "base64url").toString()) as IdToken;
    const valid =
      ["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) &&
      claims.aud === google.id &&
      claims.exp * 1000 > Date.now() &&
      claims.nonce === saved.state &&
      claims.email &&
      claims.email_verified === true;
    if (!valid) return fail();
    const email = claims.email!.toLowerCase();

    if (saved.slug) {
      const guest: GoogleGuest = { email, name: claims.name ?? "", picture: claims.picture, slug: saved.slug };
      const response = NextResponse.redirect(`${base}${back}`);
      setCookie(request, response, GOOGLE_GUEST_COOKIE, sign("guest", guest, 3600), 3600);
      setCookie(request, response, "vc_oauth", "", 0);
      return response;
    }

    const existing = await prisma.organizer.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
    // Sign-up doesn't prove an address, so whoever set this password may not own it. The
    // first time the owner arrives through Google, drop it, which also ends its sessions.
    const unproven = !!existing?.passwordHash && !existing.picture;
    const organizer = existing
      ? await prisma.organizer.update({
          where: { id: existing.id },
          data: { name: existing.name ?? claims.name, picture: claims.picture ?? existing.picture, ...(unproven ? { passwordHash: null } : {}) },
        })
      : await prisma.organizer.create({ data: { email, name: claims.name, picture: claims.picture } });
    const response = NextResponse.redirect(`${base}${unproven ? "/dashboard/profile?password=removed" : safeNext(saved.next)}`);
    setCookie(request, response, "vc_oauth", "", 0);
    return startSession(request, response, organizer);
  } catch (error) {
    console.error("[google]", (error as Error).name);
    return fail();
  }
});
