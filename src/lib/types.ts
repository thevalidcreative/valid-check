import type { Question } from "./schemas";

export type Schedule = { state: "OPEN" | "UPCOMING" | "ENDED"; sessionKey: string; message: string; nextStart: string | null };
export type Outcome = "ADMITTED" | "REENTRY" | "ALREADY_IN" | "NO_REENTRY" | "WAITLISTED" | "CANCELLED" | "UNKNOWN";
export type TicketTypeView = { id?: string; name: string; capacity: number | null };

export interface EventSummary {
  id: string; slug: string; title: string; eventDate: string; startTime: string | null; isActive: boolean; isRecurring: boolean;
  recurrencePattern: string | null; capacity: number | null; locationName: string | null; shared: boolean; registered: number; arrived: number; schedule: Schedule;
}
export interface EventDetail {
  id: string; slug: string; title: string; description: string | null; eventDate: string; startTime: string | null; endTime: string | null;
  capacity: number | null; isActive: boolean; isRecurring: boolean; recurrencePattern: string | null; recurrenceEnd: string | null;
  collectPhone: boolean; collectDOB: boolean; allowSelfRegistration: boolean; requireLocation: boolean; locationName: string | null;
  latitude: number | null; longitude: number | null; radius: number | null; successMessage: string | null;
  settings: {
    timezone: string; selfCheckIn: boolean; allowReentry: boolean; waitlistEnabled: boolean; sendConfirmations: boolean;
    questions: Question[]; consentText: string | null; retentionDays: number | null; ticketTypes: TicketTypeView[];
  };
  schedule: Schedule;
  eraseDue: string | null;
}
export interface EventAccess { event: EventDetail; role: "OWNER" | "MANAGER" | "VIEWER"; upgraded: boolean }

export interface Guest {
  id: string; name: string; ticketType: string | null; status: "CONFIRMED" | "WAITLISTED" | "CANCELLED"; picture: string | null;
  inside: boolean; arrivedAt: string | null; leftAt: string | null;
}
export interface FullGuest extends Guest {
  email: string; phone: string | null; dateOfBirth: string | null; answers: Record<string, string | boolean>; source: string;
  code: string | null; registeredAt: string; consentAt: string | null; entries: number;
}
export interface Live {
  registered: number; waitlisted: number; arrived: number; inside: number; capacity: number | null;
  arrivals: { at: string; count: number }[];
  byTicket: { name: string; capacity: number | null; registered: number; arrived: number }[];
  session: string; sessions: string[];
  recent: { id: string; guestId: string; name: string; in: string; out: string | null; method: string | null; by: string | null }[];
}
export interface PublicEvent {
  title: string; slug: string; description: string | null; eventDate: string; startTime: string | null; endTime: string | null; timezone: string;
  isActive: boolean; isRecurring: boolean; recurrencePattern: string | null; recurrenceEnd: string | null; locationName: string | null;
  requireLocation: boolean; allowSelfRegistration: boolean; selfCheckIn: boolean; collectPhone: boolean; collectDOB: boolean;
  questions: Question[]; ticketTypes: { id: string; name: string }[]; consentText: string | null; retentionDays: number | null;
  schedule: Schedule; tickets: boolean; google?: boolean; you?: { email: string; name: string } | null;
}
export interface DoorEvent {
  title: string; slug: string; timezone: string; capacity: number | null; allowReentry: boolean; collectPhone: boolean; collectDOB: boolean;
  questions: Question[]; ticketTypes: { id: string; name: string }[]; consentText: string | null;
}
export interface DoorGuest extends Guest { hash: string | null }
export interface DoorData {
  event: DoorEvent; schedule: Schedule; session: string; actor: string; canWalkIn: boolean; canUndo: boolean; guests: DoorGuest[];
}
