import { createHmac } from "node:crypto";

const OLD_PUBLIC_DEFAULT = "your-secret-key-change-in-production";

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
  return url;
}

/**
 * Key used to sign session cookies.
 *
 * JWT_SECRET wins when it is set. Otherwise the key is derived from DATABASE_URL,
 * which is already secret and always present. The first release fell back to a
 * constant that is printed in the public repository, which let anyone forge a
 * login; that constant is refused here.
 */
export function signingKey(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured !== OLD_PUBLIC_DEFAULT && configured.length >= 16) return configured;
  return createHmac("sha256", databaseUrl()).update("validcheck/session-key/v1").digest("hex");
}

export const googleConfig = () => {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
};

export const emailConfig = () => {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  return key && from ? { key, from } : null;
};

/** Public address of the site, without a trailing slash. */
export function siteUrl(request: Request): string {
  const configured = (process.env.APP_URL || process.env.FRONTEND_URL)?.trim();
  if (configured && /^https?:\/\//.test(configured)) return configured.replace(/\/+$/, "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(request.url).origin;
}

export const isHttps = (request: Request) =>
  (request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol).startsWith("https");
