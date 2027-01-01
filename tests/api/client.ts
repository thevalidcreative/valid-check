import { NextRequest } from "next/server";

type Module = Partial<Record<"GET" | "POST" | "PATCH" | "DELETE", (r: NextRequest, c: { params: Promise<Record<string, string>> }) => Promise<Response>>>;
const modules = import.meta.glob<Module>("../../src/app/api/**/route.ts");
const routes = Object.entries(modules).map(([file, load]) => {
  const path = file.replace("../../src/app", "").replace("/route.ts", "");
  const names = [...path.matchAll(/\[(\w+)\]/g)].map((m) => m[1]);
  const pattern = new RegExp(`^${path.replace(/\[\w+\]/g, "([^/]+)")}$`);
  return { path, names, pattern, load };
});
export const allRoutes = routes.map(({ path, load }) => ({ path, load }));

export interface Reply<T = any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  status: number;
  data: T;
  error?: string;
  code?: string;
  fields?: Record<string, string>;
  text: string;
  headers: Headers;
}

/** A browser-like client: keeps cookies and calls the real route handlers. */
export class Client {
  cookies = new Map<string, string>();
  constructor(public ip = `10.${rnd()}.${rnd()}.${rnd()}`) {}

  async call(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const full = new URL(url, "http://localhost:3000");
    // Static routes win over [param] ones, as they do in Next.js.
    const hit = routes.filter((r) => r.pattern.test(full.pathname)).sort((a, b) => a.names.length - b.names.length)[0];
    if (!hit) throw new Error(`No route for ${full.pathname}`);
    const handler = (await hit.load())[method];
    if (!handler) throw new Error(`No ${method} on ${hit.path}`);
    const values = hit.pattern.exec(full.pathname)!.slice(1).map(decodeURIComponent);
    const request = new NextRequest(full, {
      method,
      headers: {
        host: "localhost:3000",
        "x-real-ip": this.ip,
        ...(method !== "GET" ? { origin: "http://localhost:3000" } : {}),
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const response = await handler(request, { params: Promise.resolve(Object.fromEntries(hit.names.map((n, i) => [n, values[i]]))) });
    for (const c of response.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(";");
      const i = pair.indexOf("=");
      if (attrs.some((a) => a.trim().toLowerCase() === "max-age=0")) this.cookies.delete(pair.slice(0, i));
      else this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const text = await response.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {}
    return { ...(json as object), status: response.status, data: json.data, text, headers: response.headers };
  }
  get = (url: string) => this.call("GET", url);
  post = (url: string, body: unknown = {}) => this.call("POST", url, body);
  patch = (url: string, body: unknown) => this.call("PATCH", url, body);
  del = (url: string) => this.call("DELETE", url);
}

const rnd = () => Math.floor(Math.random() * 254) + 1;
let n = 0;
export const unique = (prefix: string) => `${prefix}-${process.pid}-${Date.now().toString(36)}-${n++}`;
export const PASSWORD = "correct horse battery";

export async function organiser(name = "Olu Organiser"): Promise<Client & { email: string }> {
  const client = new Client() as Client & { email: string };
  client.email = `${unique("org")}@example.test`;
  const res = await client.post("/api/auth/signup", { email: client.email, name, password: PASSWORD });
  if (res.status !== 200) throw new Error(`signup failed: ${res.text}`);
  return client;
}

export const today = () => new Date().toISOString().slice(0, 10);
export async function makeEvent(owner: Client, over: Record<string, unknown> = {}): Promise<string> {
  const slug = unique("event");
  const res = await owner.post("/api/events", { title: "Test event", slug, eventDate: today(), ...over });
  if (res.status !== 200) throw new Error(`create failed: ${res.text}`);
  return slug;
}
export const person = (fullName = "Ada Guest") => ({ fullName, email: `${unique("guest")}@example.test` });

export async function doorClient(owner: Client, slug: string, role: "SCANNER" | "LEAD" | "KIOSK"): Promise<Client> {
  const link = await owner.post(`/api/events/${slug}/access`, { label: `${role} phone`, role, days: 1 });
  const client = new Client();
  const joined = await client.post("/api/join", { token: link.data.url.split("#")[1] });
  if (joined.status !== 200) throw new Error(joined.text);
  return client;
}
