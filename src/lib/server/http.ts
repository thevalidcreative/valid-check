import { NextRequest, NextResponse } from "next/server";
import { ZodError, type z } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "ERROR",
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const needsUpdate = () =>
  new ApiError(503, "This feature needs a database update that hasn't been applied yet.", "UPDATE_NEEDED");
export const notFound = (what = "Event") => new ApiError(404, `${what} not found.`, "NOT_FOUND");

type Params = Record<string, string>;
type Handler = (request: NextRequest, params: Params) => Promise<Response | object | null>;

/** Cookies are SameSite=Lax; this also refuses cross-site writes outright. */
function assertSameOrigin(request: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {}
  if (originHost !== host) throw new ApiError(403, "This request came from another site.", "CROSS_SITE");
}

/** Wraps a route: origin check, JSON envelope, no caching, and errors that don't leak internals. */
export function route(handler: Handler) {
  return async (request: NextRequest, context: { params: Promise<Params> }): Promise<Response> => {
    let response: Response;
    try {
      assertSameOrigin(request);
      const result = await handler(request, (await context.params) ?? {});
      response = result instanceof Response ? result : NextResponse.json({ data: result });
    } catch (error) {
      response = toResponse(error);
    }
    if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "no-store");
    return response;
  };
}

function toResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    const res = NextResponse.json({ error: error.message, code: error.code, fields: error.fields }, { status: error.status });
    if (error.status === 429) res.headers.set("Retry-After", "60");
    return res;
  }
  if (error instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) fields[issue.path.join(".")] ??= issue.message;
    return NextResponse.json({ error: Object.values(fields)[0] ?? "Check the form.", code: "INVALID", fields }, { status: 400 });
  }
  const code = (error as { code?: string } | null)?.code;
  if (code === "P2002") return NextResponse.json({ error: "That already exists.", code: "CONFLICT" }, { status: 409 });
  // The message can contain SQL or connection details: log it, never return it.
  console.error("[api]", error);
  return NextResponse.json({ error: "Something went wrong on our side. Try again.", code: "INTERNAL" }, { status: 500 });
}

export async function readJson(request: NextRequest, maxBytes = 200_000): Promise<unknown> {
  const text = await request.text();
  if (text.length > maxBytes) throw new ApiError(413, "That's too much data to send at once.", "TOO_LARGE");
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw new ApiError(400, "The request wasn't valid JSON.", "INVALID");
  }
}

export async function parseBody<T extends z.ZodType>(request: NextRequest, schema: T, maxBytes?: number): Promise<z.output<T>> {
  return schema.parse(await readJson(request, maxBytes));
}

export function clientIp(request: NextRequest): string {
  // On Vercel both headers are set by the platform and can't be supplied by the caller.
  return request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}

/** Keeps the network, drops the device: 203.0.113.57 -> 203.0.113.0 */
export function maskIp(ip: string): string | null {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip.replace(/\.\d+$/, ".0");
  if (ip.includes(":")) return ip.split(":").slice(0, 3).join(":") + "::";
  return null;
}
