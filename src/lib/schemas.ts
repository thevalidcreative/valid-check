import { z } from "zod";
import { isTimeZone } from "./schedule";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-06-30")
  // Date.parse turns 31 February into 3 March; comparing the round trip catches it.
  .refine((d) => !isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), "That date doesn't exist");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 09:30");
const blankToNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), schema.nullable());

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address"));
export const nameField = z.string().trim().min(1, "Enter a name").max(120, "That name is too long");
const passwordField = z
  .string()
  .min(10, "Use at least 10 characters")
  // bcrypt ignores everything after 72 bytes, so refuse rather than silently truncate.
  .refine((p) => new TextEncoder().encode(p).length <= 72, "Use at most 72 characters");

export const loginSchema = z.object({ email: emailField, password: z.string().min(1, "Enter your password").max(200) });
export const signupSchema = z.object({ email: emailField, password: passwordField, name: nameField });
export const passwordSchema = z.object({ currentPassword: z.string().max(200).optional(), newPassword: passwordField });

export const questionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_-]{1,40}$/i),
    label: z.string().trim().min(1, "Give the question some text").max(200),
    type: z.enum(["text", "choice", "checkbox"]),
    options: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
    required: z.boolean().default(false),
  })
  .refine((q) => q.type !== "choice" || q.options.length >= 2, { message: "Give at least two choices", path: ["options"] });
export type Question = z.infer<typeof questionSchema>;

export const ticketTypeSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Name the ticket type").max(60),
  capacity: blankToNull(z.coerce.number().int().min(1).max(100_000)),
});

const eventFields = z.object({
  title: z.string().trim().min(1, "Give the event a name").max(200),
  slug: z
    .string()
    .trim()
    .min(3, "Use at least 3 characters")
    .max(80)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens"),
  description: blankToNull(z.string().trim().max(1000)),
  eventDate: date,
  startTime: blankToNull(time),
  endTime: blankToNull(time),
  capacity: blankToNull(z.coerce.number().int().min(1).max(100_000)),
  isActive: z.boolean(),
  isRecurring: z.boolean(),
  recurrencePattern: blankToNull(z.enum(["DAILY", "WEEKLY", "MONTHLY"])),
  recurrenceEnd: blankToNull(date),
  collectPhone: z.boolean(),
  collectDOB: z.boolean(),
  allowSelfRegistration: z.boolean(),
  requireLocation: z.boolean(),
  locationName: blankToNull(z.string().trim().max(200)),
  latitude: blankToNull(z.coerce.number().min(-90).max(90)),
  longitude: blankToNull(z.coerce.number().min(-180).max(180)),
  radius: blankToNull(z.coerce.number().int().min(20).max(50_000)),
  successMessage: blankToNull(z.string().trim().max(300)),
});

export const settingsSchema = z.object({
  timezone: z.string().refine(isTimeZone, "Choose a time zone from the list"),
  selfCheckIn: z.boolean(),
  allowReentry: z.boolean(),
  waitlistEnabled: z.boolean(),
  sendConfirmations: z.boolean(),
  questions: z.array(questionSchema).max(20).refine((qs) => new Set(qs.map((q) => q.id)).size === qs.length, "Question ids must be unique"),
  consentText: blankToNull(z.string().trim().max(2000)),
  retentionDays: blankToNull(z.coerce.number().int().min(1).max(3650)),
  ticketTypes: z
    .array(ticketTypeSchema)
    .max(30)
    .refine((ts) => new Set(ts.map((t) => t.name.toLowerCase())).size === ts.length, "Ticket types need different names"),
});

type EventLike = Partial<z.infer<typeof eventFields>>;
/** Rules that involve more than one field. Returns field -> message. */
export function eventProblems(e: EventLike): Record<string, string> {
  const out: Record<string, string> = {};
  if (e.isRecurring && !e.recurrencePattern) out.recurrencePattern = "Choose how often it repeats";
  if (e.isRecurring && e.recurrenceEnd && e.eventDate && e.recurrenceEnd < e.eventDate)
    out.recurrenceEnd = "The series can't end before it starts";
  if (e.requireLocation && (e.latitude == null || e.longitude == null))
    out.latitude = "Set the venue position, or turn off the location check";
  return out;
}

export const createEventSchema = eventFields.extend({ settings: settingsSchema.partial().optional() }).partial({
  description: true, startTime: true, endTime: true, capacity: true, isActive: true, isRecurring: true,
  recurrencePattern: true, recurrenceEnd: true, collectPhone: true, collectDOB: true, allowSelfRegistration: true,
  requireLocation: true, locationName: true, latitude: true, longitude: true, radius: true, successMessage: true,
});
/**
 * blankToNull turns a missing key into null, which on an update would wipe a field
 * the caller never mentioned. Callers must therefore keep only keys that were sent.
 */
export const updateEventSchema = eventFields.extend({ settings: settingsSchema.partial() }).partial();

export const personSchema = z.object({
  fullName: nameField,
  email: emailField,
  phone: blankToNull(z.string().trim().max(30).regex(/^[+\d\s().-]*$/, "Use digits, spaces and + only")).optional(),
  dateOfBirth: blankToNull(date.refine((d) => d <= new Date().toISOString().slice(0, 10) && d > "1900", "Check the date of birth")).optional(),
  ticketTypeId: blankToNull(z.uuid()).optional(),
  answers: z.record(z.string().max(40), z.union([z.string().max(1000), z.boolean()])).optional(),
  consent: z.boolean().optional(),
});
export type PersonInput = z.infer<typeof personSchema>;

const coords = { latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional() };
export const publicRegisterSchema = personSchema.extend({ ...coords, checkIn: z.boolean().optional() });
export const publicCheckInSchema = z.object({
  ticket: z.string().max(64).optional(),
  email: emailField.optional(),
  fullName: z.string().trim().max(120).optional(),
  ...coords,
});

export const scanSchema = z
  .object({
    code: z.string().trim().max(500).optional(),
    registrationId: z.uuid().optional(),
    clientId: z.uuid().optional(),
    at: z.iso.datetime().optional(),
  })
  .refine((s) => !!s.code !== !!s.registrationId, "Send a code or a registrationId");
export const syncSchema = z.object({ scans: z.array(scanSchema).min(1).max(200) });

export const importSchema = z.object({
  rows: z
    .array(z.object({ fullName: z.string(), email: z.string(), phone: z.string().optional(), ticketType: z.string().optional(), answers: z.record(z.string(), z.string()).optional() }))
    .min(1, "There are no rows to import")
    .max(5000, "Import at most 5,000 people at a time"),
});

export const linkSchema = z.object({
  label: z.string().trim().min(1, "Give the link a name").max(80),
  role: z.enum(["SCANNER", "LEAD", "KIOSK", "VIEWER", "MANAGER"]),
  days: z.coerce.number().int().min(1).max(90).default(7),
});

/** Checks answers against the organiser's questions. Throws nothing; returns problems. */
export function checkAnswers(questions: Question[], answers: Record<string, string | boolean> = {}) {
  const clean: Record<string, string | boolean> = {};
  const problems: Record<string, string> = {};
  for (const q of questions) {
    const raw = answers[q.id];
    if (q.type === "checkbox") {
      const ticked = raw === true || raw === "true" || raw === "yes" || raw === "Yes";
      if (q.required && !ticked) problems[q.id] = "Tick this box to continue";
      else clean[q.id] = ticked;
      continue;
    }
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) {
      if (q.required) problems[q.id] = "Answer this question";
    } else if (q.type === "choice" && !q.options.includes(value)) problems[q.id] = "Choose one of the options";
    else clean[q.id] = value;
  }
  return { clean, problems };
}
