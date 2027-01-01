import { NextResponse } from "next/server";
import { newToken, setCookie, sign } from "@/lib/server/auth";
import { googleConfig, siteUrl } from "@/lib/server/env";
import { ApiError, route } from "@/lib/server/http";

/** Starts Google sign-in: for organisers, or for an attendee proving their address (?event=slug). */
export const GET = route(async (request) => {
  const google = googleConfig();
  if (!google) throw new ApiError(404, "Google sign-in isn't set up on this site.", "OFF");
  const slug = request.nextUrl.searchParams.get("event") ?? "";
  const nextPath = request.nextUrl.searchParams.get("next") ?? "";
  const state = newToken();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: google.id,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce: state,
    redirect_uri: `${siteUrl(request)}/api/auth/google/callback`,
    prompt: "select_account",
  }).toString();
  const response = NextResponse.redirect(url);
  // The callback only accepts a reply matching the browser that started.
  setCookie(request, response, "vc_oauth", sign("oauth", { state, slug, next: nextPath }, 600), 600);
  return response;
});
