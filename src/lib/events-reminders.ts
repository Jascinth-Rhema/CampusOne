import { db, events } from "@/db";
import { eq } from "drizzle-orm";
import { createNotification } from "@/lib/notifications";

export async function runEventReminderSweep(timeZone: string) {
  const approved = await db
    .select()
    .from(events)
    .where(eq(events.status, "APPROVED"));

  const nowMs = Date.now();
  let sent = 0;

  for (const ev of approved) {
    const eventStartMs = new Date(`${ev.date}T${ev.startTime}:00`).getTime();
    if (Number.isNaN(eventStartMs)) continue;
    const diffMin = (eventStartMs - nowMs) / 60000;

    if (diffMin > 60 && diffMin <= 24 * 60 && !ev.reminder1dSent) {
      await db
        .update(events)
        .set({ reminder1dSent: true })
        .where(eq(events.id, ev.id));
      await createNotification({
        userId: ev.organiserId,
        title: "Event reminder (1 day left)",
        message: `"${ev.title}" starts tomorrow (${ev.date} at ${ev.startTime}).`,
        type: "info",
        link: "/events",
      });
      sent++;
    } else if (diffMin > 0 && diffMin <= 60 && !ev.reminder1hSent) {
      await db
        .update(events)
        .set({ reminder1hSent: true })
        .where(eq(events.id, ev.id));
      await createNotification({
        userId: ev.organiserId,
        title: "Event reminder (1 hour left)",
        message: `"${ev.title}" starts in less than 1 hour (${ev.startTime}). Prepare QR attendance.`,
        type: "warning",
        link: "/events",
      });
      sent++;
    }
  }
  void timeZone;
  return { remindersSent: sent };
}
