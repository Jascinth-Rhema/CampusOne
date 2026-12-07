import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, events, eventRegistrations, certificates } from "@/db";
import { and, eq } from "drizzle-orm";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";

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

  const canIssue =
    ev.organiserId === session.user.id ||
    ["SUPER_ADMIN", "CAMPUS_ADMIN", "EVENT_COORDINATOR", "FACULTY_STAFF", "HOD"].includes(
      session.user.role
    );
  if (!canIssue) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Optional template override in body
  let template = ev.certificateTemplate;
  try {
    const body = await req.json();
    if (body?.template) {
      template = {
        title: String(body.template.title || template.title),
        signatory1Name: String(
          body.template.signatory1Name || template.signatory1Name
        ),
        signatory1Title: String(
          body.template.signatory1Title || template.signatory1Title
        ),
        signatory2Name: String(
          body.template.signatory2Name || template.signatory2Name
        ),
        signatory2Title: String(
          body.template.signatory2Title || template.signatory2Title
        ),
        logoText: String(body.template.logoText || template.logoText),
        sealText: String(body.template.sealText || template.sealText),
        themeColor: String(body.template.themeColor || template.themeColor),
      };
      await db
        .update(events)
        .set({ certificateTemplate: template, updatedAt: new Date() })
        .where(eq(events.id, id));
    }
  } catch {
    // empty body ok
  }

  const presentRegs = await db
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventId, id),
        eq(eventRegistrations.attendanceStatus, "PRESENT")
      )
    );

  if (presentRegs.length === 0) {
    return NextResponse.json(
      { error: "No participants have been marked PRESENT yet" },
      { status: 400 }
    );
  }

  const existingCerts = await db
    .select()
    .from(certificates)
    .where(eq(certificates.eventId, id));

  const issued: typeof existingCerts = [];
  const year = new Date().getFullYear();

  for (const reg of presentRegs) {
    const existing = existingCerts.find((c) => c.registrationId === reg.id);
    if (existing) {
      const [updated] = await db
        .update(certificates)
        .set({ templateSnapshot: template })
        .where(eq(certificates.id, existing.id))
        .returning();
      issued.push(updated);
      continue;
    }

    const certCode = `CERT-${year}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const [created] = await db
      .insert(certificates)
      .values({
        id: crypto.randomUUID(),
        certificateCode: certCode,
        eventId: id,
        registrationId: reg.id,
        userId: reg.userId,
        participantName: reg.name,
        rollNumber: reg.rollNumber,
        department: reg.department,
        eventTitle: ev.title,
        eventDate: ev.date,
        templateSnapshot: template,
      })
      .returning();
    issued.push(created);

    if (reg.userId) {
      await createNotification({
        userId: reg.userId,
        title: `Certificate ready: ${ev.title}`,
        message: `Your certificate (${certCode}) is ready to download in Events.`,
        type: "success",
        link: "/events",
      });
    }
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "EVENT_CERTIFICATES_GENERATED",
    module: "EVENTS",
    targetType: "event",
    targetId: id,
    details: { count: issued.length },
  });

  return NextResponse.json({
    certificates: issued,
    generatedCount: issued.length,
  });
}
