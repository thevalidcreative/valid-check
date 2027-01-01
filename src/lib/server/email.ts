import { emailConfig } from "./env";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface ConfirmationEmail {
  to: string;
  name: string;
  eventTitle: string;
  when: string;
  ticketUrl: string;
  waitlisted: boolean;
}

/** Sends through Resend. Does nothing, and says so, when no provider is configured. */
export async function sendConfirmation(mail: ConfirmationEmail): Promise<"sent" | "off" | "failed"> {
  const config = emailConfig();
  if (!config) return "off";
  const subject = mail.waitlisted ? `You're on the waiting list for ${mail.eventTitle}` : `Your ticket for ${mail.eventTitle}`;
  const lead = mail.waitlisted
    ? "You're on the waiting list. This page shows your place, and becomes your ticket if a spot opens."
    : "You're registered. Open your ticket and have the QR code ready at the door.";
  const text = `Hi ${mail.name},\n\n${lead}\n\n${mail.eventTitle}\n${mail.when}\n\n${mail.ticketUrl}\n\nAnyone with this link can use your ticket, so keep it to yourself.`;
  const html = `<p>Hi ${escapeHtml(mail.name)},</p><p>${lead}</p><p><strong>${escapeHtml(mail.eventTitle)}</strong><br>${escapeHtml(mail.when)}</p><p><a href="${escapeHtml(mail.ticketUrl)}">Open my ticket</a></p><p>Anyone with this link can use your ticket, so keep it to yourself.</p>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.from, to: [mail.to], subject: subject.replace(/[\r\n]+/g, " "), text, html }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("[email] provider answered", res.status);
    return res.ok ? "sent" : "failed";
  } catch (error) {
    console.error("[email] not sent:", (error as Error).name);
    return "failed";
  }
}
