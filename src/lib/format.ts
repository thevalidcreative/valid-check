/** Only ever send people to a page on this site after signing in. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?![/\\])[\w\-./?=&%]*$/.test(next) ? next : "/dashboard";
}

/** Accepts a ticket link or the bare code. */
export function ticketCode(scanned: string): string | null {
  const text = scanned.trim();
  const fromUrl = /\/t\/([A-Za-z0-9_-]{16,64})(?:[/?#].*)?$/.exec(text)?.[1];
  return fromUrl ?? (/^[A-Za-z0-9_-]{16,64}$/.test(text) ? text : null);
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export const slugify = (title: string) =>
  title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");

export const sameName = (a: string, b: string) => {
  const clean = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return clean(a) !== "" && clean(a) === clean(b);
};

export const timeIn = (d: string | Date, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(d));
export const dateIn = (d: string | Date, tz = "UTC") =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(d));
