import type { ReactNode } from "react";
import type { Outcome } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Look = "go" | "signal" | "stop";
const STYLE: Record<Look, string> = { go: "bg-go text-bg", signal: "bg-signal text-on-signal", stop: "bg-stop text-bg" };

/** What a guest is told. Staff wording lives with the scanner. */
export const GUEST_WORDS: Record<Outcome, [Look, string, string]> = {
  ADMITTED: ["go", "You're in", "Show this to staff if they ask."],
  REENTRY: ["go", "Welcome back", "Show this to staff if they ask."],
  ALREADY_IN: ["signal", "Already checked in", "You don't need to do anything else."],
  NO_REENTRY: ["stop", "Ticket already used", "This event doesn't allow re-entry. Ask a member of staff."],
  WAITLISTED: ["signal", "On the waiting list", "You don't have a place yet. Ask a member of staff."],
  CANCELLED: ["stop", "Ticket cancelled", "Ask a member of staff."],
  UNKNOWN: ["stop", "Not on the list", "Ask a member of staff."],
};

export function Answer({ look, word, children, className }: { look: Look; word: string; children?: ReactNode; className?: string }) {
  return (
    <div role="status" className={cn("grid gap-2 rounded-lg px-6 py-8", STYLE[look], className)}>
      <p className="sign text-4xl sm:text-5xl">{word}</p>
      {children && <div className="text-lg font-medium">{children}</div>}
    </div>
  );
}
