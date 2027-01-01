import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import QRCode from "qrcode";

export const BASIC = "http://localhost:3101";
let counter = 0;
export const unique = (word: string) => `${word}-${process.pid}-${Date.now().toString(36)}-${++counter}`;

/** Every test fails on a page error, a console error or a blocked resource, unless it says which to expect. */
export const test = base.extend<{ allowErrors: { like: RegExp[] }; context: BrowserContext }>({
  // An object, because Playwright reads a bare array as [value, options].
  allowErrors: [{ like: [] }, { option: true }],
  context: async ({ context, allowErrors }, provide) => {
    const errors: string[] = [];
    watch(context, errors, allowErrors.like);
    await context.setExtraHTTPHeaders({ "x-real-ip": `10.${[1, 2, 3].map(() => Math.floor(Math.random() * 250)).join(".")}` });
    await provide(context);
    expect(errors, "browser errors").toEqual([]);
  },
});
export { expect };
export function watch(context: BrowserContext, errors: string[], allow: RegExp[] = []) {
  const note = (text: string) => { if (!allow.some((a) => a.test(text))) errors.push(text); };
  context.on("weberror", (e) => note(e.error().message));
  context.on("console", (m) => { if (m.type() === "error") note(m.text()); });
}

export function caller(page: Page, origin = "http://localhost:3100") {
  return async function call<T = Record<string, never>>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await page.request.fetch(`${origin}/api${path}`, { method, data: body, headers: { origin } });
    const json = await r.json();
    if (!r.ok()) throw new Error(`${method} ${path}: ${r.status()} ${JSON.stringify(json)}`);
    return json.data;
  };
}
export type Call = ReturnType<typeof caller>;

/** Signs in a new organiser, without going through the form. */
export async function organiser(page: Page, origin?: string) {
  const call = caller(page, origin);
  await call("POST", "/auth/signup", { name: "Test Organiser", email: `${unique("org")}@example.com`, password: "a-long-test-password" });
  return call;
}
export const today = () => new Date().toISOString().slice(0, 10);
export async function makeEvent(call: Call, change: Record<string, unknown> = {}) {
  const slug = unique("event");
  await call("POST", "/events", { title: "Spring Supper", slug, eventDate: today(), ...change });
  return slug;
}
export async function addGuest(call: Call, slug: string, fullName: string, more: Record<string, unknown> = {}) {
  return call<{ id: string; code: string }>("POST", `/events/${slug}/guests`, { fullName, email: `${unique("guest")}@example.com`, ...more });
}
export const staffLink = async (call: Call, slug: string, role: string, label = "Main door") =>
  (await call<{ url: string }>("POST", `/events/${slug}/access`, { label, role, days: 1 })).url;

/** A camera recording that shows each code for two seconds with a pause between them. */
export function cameraFilm(path: string, codes: string[]) {
  const [w, h, fps] = [640, 480, 5];
  const grey = Buffer.alloc((w * h) / 2, 128);
  const frame = (code: string | null) => {
    const y = Buffer.alloc(w * h, 200);
    if (code) {
      const { modules } = QRCode.create(code, { errorCorrectionLevel: "M" });
      const size = Math.floor(400 / (modules.size + 8));
      const [left, top] = [w, h].map((n) => Math.floor((n - size * modules.size) / 2));
      for (let a = -4 * size; a < (modules.size + 4) * size; a++)
        for (let b = -4 * size; b < (modules.size + 4) * size; b++) {
          const [my, mx] = [Math.floor(a / size), Math.floor(b / size)];
          const dark = my >= 0 && mx >= 0 && my < modules.size && mx < modules.size && modules.get(my, mx);
          y[(top + a) * w + left + b] = dark ? 20 : 235;
        }
    }
    return Buffer.concat([Buffer.from("FRAME\n"), y, grey]);
  };
  const parts = [Buffer.from(`YUV4MPEG2 W${w} H${h} F${fps}:1 Ip A1:1 C420\n`)];
  for (const code of codes) {
    const [on, off] = [frame(code), frame(null)];
    for (let i = 0; i < 2 * fps; i++) parts.push(on);
    for (let i = 0; i < 3 * fps; i++) parts.push(off);
  }
  mkdirSync(".e2e", { recursive: true });
  writeFileSync(path, Buffer.concat(parts));
}
