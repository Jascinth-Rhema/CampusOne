import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { db, events, eventRegistrations } from "@/db";
import { and, eq, or } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

function extractToken(raw: string): string {
  const t = raw.trim();
  if (t.startsWith("{")) {
    try {
      const obj = JSON.parse(t);
      if (obj.qrToken) return String(obj.qrToken).trim();
    } catch {
      // ignore
    }
  }
  return t;
}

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

  const canScan =
    ev.organiserId === session.user.id ||
    ["SUPER_ADMIN", "CAMPUS_ADMIN", "EVENT_COORDINATOR", "FACULTY_STAFF", "HOD"].includes(
      session.user.role
    );
  if (!canScan) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rl = checkRateLimit(
    `event-scan:${id}:${session.user.id}:${getClientIp(req)}`,
    60,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attendance scans. Please wait briefly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  if (ev.status !== "APPROVED") {
    return NextResponse.json(
      { error: `Attendance scanning is only open when event status is APPROVED (currently ${ev.status})` },
      { status: 400 }
    );
  }

  const body = await req.json();
  const code = extractToken(String(body.qrToken || body.code || ""));
  if (!code) {
    return NextResponse.json(
      { error: "QR token or roll number is required" },
      { status: 400 }
    );
  }

  const regRows = await db
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventId, id),
        or(
          eq(eventRegistrations.qrToken, code),
          eq(eventRegistrations.rollNumber, code)
        )!
      )
    )
    .limit(1);

  const reg = regRows[0];
  if (!reg) {
    return NextResponse.json(
      { error: `No registration found for "${code}" in this event` },
      { status: 404 }
    );
  }

  if (reg.attendanceStatus === "PRESENT") {
    return NextResponse.json({
      registration: reg,
      alreadyPresent: true,
      message: `${reg.name} (${reg.rollNumber}) is already marked PRESENT`,
    });
  }

  const [updated] = await db
    .update(eventRegistrations)
    .set({
      attendanceStatus: "PRESENT",
      attendanceMarkedAt: new Date(),
      attendanceMarkedById: session.user.id,
    })
    .where(eq(eventRegistrations.id, reg.id))
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "EVENT_ATTENDANCE_PRESENT",
    module: "EVENTS",
    targetType: "event_registration",
    targetId: reg.id,
    details: { eventId: id, rollNumber: reg.rollNumber },
  });

  return NextResponse.json({
    registration: updated,
    alreadyPresent: false,
    message: `Marked ${updated.name} (${updated.rollNumber}) as PRESENT`,
  });
}
