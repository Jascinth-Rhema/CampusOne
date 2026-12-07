import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, events, eventFeedbackForms, eventRegistrations } from "@/db";
import { and, eq } from "drizzle-orm";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import {
  DEFAULT_FEEDBACK_TOPICS,
  DEFAULT_OPEN_QUESTIONS,
  DEFAULT_RATING_QUESTIONS,
} from "@/lib/events";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const evRows = await db.select().from(events).where(eq(events.id, id)).limit(1);
  const ev = evRows[0];
  if (!ev) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const canManage =
    ev.organiserId === session.user.id ||
    ["SUPER_ADMIN", "CAMPUS_ADMIN", "EVENT_COORDINATOR", "FACULTY_STAFF", "HOD"].includes(
      session.user.role
    );
  if (!canManage) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const topics =
    Array.isArray(body.topics) && body.topics.length > 0
      ? body.topics.map((s: unknown) => String(s).trim()).filter(Boolean)
      : DEFAULT_FEEDBACK_TOPICS;
  const ratingQuestions =
    Array.isArray(body.ratingQuestions) && body.ratingQuestions.length > 0
      ? body.ratingQuestions.map((s: unknown) => String(s).trim()).filter(Boolean)
      : DEFAULT_RATING_QUESTIONS;
  const openQuestions =
    Array.isArray(body.openQuestions) && body.openQuestions.length > 0
      ? body.openQuestions.map((s: unknown) => String(s).trim()).filter(Boolean)
      : DEFAULT_OPEN_QUESTIONS;

  const slug = `fb-${ev.id.slice(0, 8)}`;
  const formUrl = `/forms/${slug}`;

  const existing = await db
    .select()
    .from(eventFeedbackForms)
    .where(eq(eventFeedbackForms.eventId, id))
    .limit(1);

  const presentParticipants = await db
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventId, id),
        eq(eventRegistrations.attendanceStatus, "PRESENT")
      )
    );

  let formRow;
  if (existing[0]) {
    const [updated] = await db
      .update(eventFeedbackForms)
      .set({
        topics,
        ratingQuestions,
        openQuestions,
        sentToCount: presentParticipants.length,
      })
      .where(eq(eventFeedbackForms.id, existing[0].id))
      .returning();
    formRow = updated;
  } else {
    const [created] = await db
      .insert(eventFeedbackForms)
      .values({
        id: crypto.randomUUID(),
        eventId: id,
        slug,
        provider: "builtin",
        formUrl,
        topics,
        ratingQuestions,
        openQuestions,
        sentToCount: presentParticipants.length,
      })
      .returning();
    formRow = created;
  }

  // Send feedback link to all PRESENT participants who have user accounts
  for (const p of presentParticipants) {
    if (p.userId) {
      await createNotification({
        userId: p.userId,
        title: `Share feedback for ${ev.title}`,
        message: `Thank you for attending "${ev.title}". Submit your event feedback here.`,
        type: "info",
        link: formUrl,
      });
    }
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "EVENT_FEEDBACK_FORM_SENT",
    module: "EVENTS",
    targetType: "event",
    targetId: id,
    details: { slug, sentToCount: presentParticipants.length },
  });

  const eventHasEnded =
    ev.status === "CLOSED" ||
    Date.now() >= new Date(`${ev.date}T${ev.endTime}:00`).getTime();

  return NextResponse.json({
    feedbackForm: formRow,
    googleFeedbackUrl: eventHasEnded ? ev.googleFbResponderUri : null,
    eventHasEnded,
    sentToPresentCount: presentParticipants.length,
  });
}
