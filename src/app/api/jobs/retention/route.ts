import { handleSchedule } from "@vercel/schedules";
import { runRetention } from "@/lib/server/guests";

/**
 * Daily erase of attendee data past its retention date. vercel.json makes this a
 * private function: only Vercel's scheduler can call it, and it has no public URL.
 */
export const POST = handleSchedule(async () => {
  const { events, people } = await runRetention();
  console.log(`[retention] erased ${people} people across ${events} events`);
});
