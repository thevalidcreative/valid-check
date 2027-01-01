import type { NextRequest } from "next/server";
import type { Question } from "../schemas";
import { prisma, schemaReady, type CheckInPage, type EventSettings, type TicketType } from "./db";
import { currentOrganizer, sha256 } from "./auth";
import { ApiError, needsUpdate, notFound } from "./http";

export type Role = "OWNER" | "MANAGER" | "VIEWER" | "LEAD" | "SCANNER" | "KIOSK";

/** What each role may do. Anything not listed is refused. */
const ALLOWED = {
  viewGuests: ["OWNER", "MANAGER", "VIEWER"],
  edit: ["OWNER", "MANAGER"],
  manageAccess: ["OWNER"],
  deleteEvent: ["OWNER"],
  door: ["OWNER", "MANAGER", "LEAD", "SCANNER"],
  walkIn: ["OWNER", "MANAGER", "LEAD"],
  undo: ["OWNER", "MANAGER", "LEAD"],
  kiosk: ["OWNER", "MANAGER", "LEAD", "KIOSK"],
} satisfies Record<string, Role[]>;
export type Permission = keyof typeof ALLOWED;

export const can = (role: Role, permission: Permission) => (ALLOWED[permission] as Role[]).includes(role);

export type Settings = Omit<EventSettings, "checkInPageId" | "updatedAt" | "questions"> & {
  questions: Question[];
  ticketTypes: TicketType[];
};
export type EventRecord = CheckInPage & { settings: Settings };

const DEFAULTS: Settings = {
  timezone: "UTC",
  selfCheckIn: true,
  allowReentry: true,
  waitlistEnabled: false,
  sendConfirmations: false,
  questions: [],
  consentText: null,
  retentionDays: null,
  ticketTypes: [],
};

export async function loadEvent(slug: string): Promise<EventRecord | null> {
  if (!(await schemaReady())) {
    const page = await prisma.checkInPage.findUnique({ where: { slug } });
    return page && { ...page, settings: DEFAULTS };
  }
  const page = await prisma.checkInPage.findUnique({
    where: { slug },
    include: { settings: true, ticketTypes: { orderBy: { position: "asc" } } },
  });
  if (!page) return null;
  const { settings, ticketTypes, ...event } = page;
  return {
    ...event,
    settings: {
      ...DEFAULTS,
      ...(settings ?? {}),
      questions: (settings?.questions as unknown as Question[] | undefined) ?? [],
      ticketTypes,
    },
  };
}

export const doorCookie = (eventId: string) => `vc_door_${eventId}`;

export interface Access {
  event: EventRecord;
  role: Role;
  /** Shown in the activity log. */
  actor: string;
}

/** Who is asking, for this event? Organisers by session, door staff by link. */
export async function findAccess(request: NextRequest, event: EventRecord): Promise<Access | null> {
  const organizer = await currentOrganizer(request);
  const actor = organizer?.name || organizer?.email || "Organiser";
  if (organizer && organizer.id === event.organizerId) return { event, role: "OWNER", actor };
  if (!(await schemaReady())) return null;

  if (organizer) {
    const member = await prisma.eventMember.findUnique({
      where: { checkInPageId_organizerId: { checkInPageId: event.id, organizerId: organizer.id } },
    });
    if (member) return { event, role: member.role as Role, actor };
  }
  const token = request.cookies.get(doorCookie(event.id))?.value;
  if (token) {
    const link = await prisma.accessLink.findUnique({ where: { tokenHash: sha256(token) } });
    const live = link && link.checkInPageId === event.id && !link.revokedAt && link.expiresAt > new Date();
    if (live && ["SCANNER", "LEAD", "KIOSK"].includes(link.role))
      return { event, role: link.role as Role, actor: link.label };
  }
  return null;
}

/**
 * Every organiser and staff route starts here. Strangers get the same 404 for an
 * event that exists and one that doesn't.
 */
export async function authorize(
  request: NextRequest,
  slug: string,
  permission: Permission,
  { needsSchema = true } = {},
): Promise<Access> {
  const event = await loadEvent(slug);
  const access = event && (await findAccess(request, event));
  if (!access) {
    const signedIn = (await currentOrganizer(request)) || request.cookies.getAll().some((c) => c.name.startsWith("vc_door_"));
    if (!signedIn) throw new ApiError(401, "Sign in to continue.", "SIGN_IN");
    throw notFound();
  }
  if (!can(access.role, permission)) throw new ApiError(403, "Your access doesn't include this.", "FORBIDDEN");
  if (needsSchema && !(await schemaReady())) throw needsUpdate();
  return access;
}
