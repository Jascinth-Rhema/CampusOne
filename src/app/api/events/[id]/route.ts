import { NextResponse } from "next/server";
import { getServerSession, getCampusSettings } from "@/lib/session";
import {
  db,
  events,
  eventRegistrations,
  eventFeedbackForms,
  eventFeedbackResponses,
  certificates,
  halls,
  hallBookings,
} from "@/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { buildBuiltInFormInfo } from "@/lib/events";
import {
  provisionGoogleFormsForEvent,
  runGoogleFormsPeriodicSync,
  syncEventGoogleResponses,
} from "@/lib/google-forms";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  await runGoogleFormsPeriodicSync().catch(() => {});

  const rows = await db.select().from(events).where(eq(events.id, id)).limit(1);
  const ev = rows[0];
  if (!ev) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const [regs, fbForms, fbResps, certs] = await Promise.all([
    db
      .select()
      .from(eventRegistrations)
      .where(eq(eventRegistrations.eventId, id))
      .orderBy(desc(eventRegistrations.createdAt)),
    db
      .select()
      .from(eventFeedbackForms)
      .where(eq(eventFeedbackForms.eventId, id))
      .limit(1),
    db
      .select()
      .from(eventFeedbackResponses)
      .where(eq(eventFeedbackResponses.eventId, id))
      .orderBy(desc(eventFeedbackResponses.createdAt)),
    db
      .select()
      .from(certificates)
      .where(eq(certificates.eventId, id))
      .orderBy(desc(certificates.issuedAt)),
  ]);

  const role = session.user.role;
  const isOrganiserOrManager =
    ev.organiserId === session.user.id ||
    ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "EVENT_COORDINATOR", "FACULTY_STAFF"].includes(
      role
    );

  // Department-wise registration & attendance counts
  const deptMap = new Map<
    string,
    { department: string; registered: number; present: number; absent: number }
  >();
  for (const r of regs) {
    const cur = deptMap.get(r.department) ?? {
      department: r.department,
      registered: 0,
      present: 0,
      absent: 0,
    };
    cur.registered++;
    if (r.attendanceStatus === "PRESENT") cur.present++;
    if (r.attendanceStatus === "ABSENT") cur.absent++;
    deptMap.set(r.department, cur);
  }

  const presentCount = regs.filter((r) => r.attendanceStatus === "PRESENT").length;
  const absentCount = regs.filter((r) => r.attendanceStatus === "ABSENT").length;

  const avgRating =
    fbResps.length > 0
      ? Number(
          (
            fbResps.reduce((s, r) => s + r.overallRating, 0) / fbResps.length
          ).toFixed(2)
        )
      : 0;

  // Students can only download/view their own certificate
  const visibleCerts =
    role === "STUDENT" && ev.organiserId !== session.user.id
      ? certs.filter(
          (c) =>
            c.userId === session.user.id ||
            (session.user.rollNumber &&
              c.rollNumber.toLowerCase() === session.user.rollNumber.toLowerCase())
        )
      : certs;

  const visibleRegs =
    role === "STUDENT" && ev.organiserId !== session.user.id
      ? regs.filter(
          (r) =>
            r.userId === session.user.id ||
            r.email.toLowerCase() === session.user.email.toLowerCase()
        )
      : regs;

  const eventHasEnded =
    ev.status === "CLOSED" ||
    Date.now() >= new Date(`${ev.date}T${ev.endTime}:00`).getTime();

  const safeEvent = eventHasEnded
    ? ev
    : { ...ev, googleFbResponderUri: null };

  return NextResponse.json({
    event: safeEvent,
    eventHasEnded,
    isOrganiserOrManager,
    googleStatus: buildBuiltInFormInfo(ev.registrationFormSlug || "", ev.id),
    registrations: visibleRegs,
    stats: {
      totalRegistered: regs.length,
      presentCount,
      absentCount,
      departmentBreakdown: Array.from(deptMap.values()),
    },
    feedbackForm: fbForms[0] ?? null,
    feedbackAnalytics: isOrganiserOrManager
      ? {
          responseCount: fbResps.length,
          averageRating: avgRating,
          responses: fbResps,
        }
      : null,
    certificates: visibleCerts,
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  await runGoogleFormsPeriodicSync().catch(() => {});

  const rows = await db.select().from(events).where(eq(events.id, id)).limit(1);
  const ev = rows[0];
  if (!ev) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const body = await req.json();
  const action = body.action as
    | "approve"
    | "reject"
    | "book_hall"
    | "sync_responses"
    | "close_event"
    | "update_template";

  const role = session.user.role;
  const isAdmin = ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(role);
  const isHod = role === "HOD";
  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";
  const evDept = ev.department.trim().toLowerCase();

  if (action === "approve" || action === "reject") {
    const canDecide = isAdmin || (isHod && (!myDept || myDept === evDept));
    if (!canDecide) {
      return NextResponse.json(
        { error: "Only the department HOD or Admin can approve/reject this event" },
        { status: 403 }
      );
    }
    if (ev.status !== "PENDING") {
      return NextResponse.json(
        { error: `Event is already ${ev.status.toLowerCase()}` },
        { status: 400 }
      );
    }

    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (action === "reject") {
      if (!reason) {
        return NextResponse.json(
          { error: "A reason is required when rejecting an event" },
          { status: 400 }
        );
      }

      const [updated] = await db
        .update(events)
        .set({
          status: "REJECTED",
          decidedById: session.user.id,
          decidedByName: session.user.name,
          decisionReason: reason,
          decidedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(events.id, id))
        .returning();

      await createNotification({
        userId: ev.organiserId,
        title: "Event rejected",
        message: `Your event "${ev.title}" was rejected by ${session.user.name}. Reason: ${reason}`,
        type: "error",
        link: "/events",
      });

      await logAudit({
        actorId: session.user.id,
        actorName: session.user.name,
        actorEmail: session.user.email,
        actorRole: role,
        action: "EVENT_REJECTED",
        module: "EVENTS",
        targetType: "event",
        targetId: id,
        details: { title: ev.title, reason },
      });

      return NextResponse.json({ event: updated });
    }

    // Approve & auto-generate built-in form + optional Google Forms (Registration & Feedback)
    const slug = `ev-${ev.id.slice(0, 8)}`;
    const formInfo = buildBuiltInFormInfo(slug, ev.id);
    const settings = await getCampusSettings();

    let googleRegFormId: string | null = null;
    let googleRegResponderUri: string | null = null;
    let googleRegEditUrl: string | null = null;
    let googleRegError: string | null = null;
    let googleFbFormId: string | null = null;
    let googleFbResponderUri: string | null = null;
    let googleFbEditUrl: string | null = null;
    let googleFbError: string | null = null;

    if (settings?.useGoogleForms) {
      const provisioned = await provisionGoogleFormsForEvent({
        event: ev,
        actor: {
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
          role: session.user.role,
        },
      });
      if (provisioned.regForm) {
        googleRegFormId = provisioned.regForm.formId;
        googleRegResponderUri = provisioned.regForm.responderUri;
        googleRegEditUrl = provisioned.regForm.editUrl;
      } else {
        googleRegError = provisioned.regError;
      }
      if (provisioned.fbForm) {
        googleFbFormId = provisioned.fbForm.formId;
        googleFbResponderUri = provisioned.fbForm.responderUri;
        googleFbEditUrl = provisioned.fbForm.editUrl;
      } else {
        googleFbError = provisioned.fbError;
      }
    } else {
      googleRegError = "Use Google Forms is turned OFF in Campus Settings — using built-in form.";
      googleFbError = "Use Google Forms is turned OFF in Campus Settings — using built-in form.";
    }

    const [updated] = await db
      .update(events)
      .set({
        status: "APPROVED",
        decidedById: session.user.id,
        decidedByName: session.user.name,
        decisionReason: reason || null,
        decidedAt: new Date(),
        registrationFormSlug: slug,
        registrationProvider: googleRegFormId ? "google_form" : formInfo.provider,
        registrationFormUrl: formInfo.formUrl,
        registrationResponsesUrl: formInfo.responsesUrl,
        googleRegFormId,
        googleRegResponderUri,
        googleRegEditUrl,
        googleRegError,
        googleFbFormId,
        googleFbResponderUri,
        googleFbEditUrl,
        googleFbError,
        updatedAt: new Date(),
      })
      .where(eq(events.id, id))
      .returning();

    await createNotification({
      userId: ev.organiserId,
      title: "Event approved & registration form ready",
      message: googleRegFormId
        ? `"${ev.title}" was approved! Google Form + Campus built-in form & QR are ready.`
        : `"${ev.title}" was approved by ${session.user.name}. Shareable registration form & QR are ready.`,
      type: "success",
      link: "/events",
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: role,
      action: "EVENT_APPROVED",
      module: "EVENTS",
      targetType: "event",
      targetId: id,
      details: { title: ev.title, slug, googleRegFormId, googleFbFormId },
    });

    return NextResponse.json({ event: updated });
  }

  // Remaining actions require organiser or staff/coordinator/admin
  const canManage =
    ev.organiserId === session.user.id ||
    ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "EVENT_COORDINATOR", "FACULTY_STAFF"].includes(
      role
    );
  if (!canManage) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (action === "book_hall") {
    const hallId = String(body.hallId || "").trim();
    if (!hallId) {
      return NextResponse.json({ error: "hallId is required" }, { status: 400 });
    }
    const hallRows = await db
      .select()
      .from(halls)
      .where(eq(halls.id, hallId))
      .limit(1);
    const hall = hallRows[0];
    if (!hall) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }

    const existing = await db
      .select()
      .from(hallBookings)
      .where(
        and(
          eq(hallBookings.hallId, hallId),
          eq(hallBookings.date, ev.date),
          inArray(hallBookings.status, ["PENDING", "APPROVED"])
        )
      );

    const conflict = existing.find(
      (b) => b.startTime < ev.endTime && b.endTime > ev.startTime
    );
    if (conflict) {
      return NextResponse.json(
        {
          error: `Already booked: ${hall.hallName} has a conflicting ${conflict.status.toLowerCase()} booking (${conflict.startTime}–${conflict.endTime}).`,
        },
        { status: 409 }
      );
    }

    const bookingId = crypto.randomUUID();
    await db.insert(hallBookings).values({
      id: bookingId,
      hallId: hall.id,
      hallName: hall.hallName,
      block: hall.block,
      requesterId: session.user.id,
      requesterName: session.user.name,
      requesterEmail: session.user.email,
      requesterDepartment: ev.department,
      purpose: `Event: ${ev.title}`,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      expectedParticipants: ev.expectedParticipants,
      status: ev.status === "APPROVED" ? "APPROVED" : "PENDING",
      decidedById: ev.status === "APPROVED" ? session.user.id : null,
      decidedByName: ev.status === "APPROVED" ? "Auto-booked via Event" : null,
      decidedAt: ev.status === "APPROVED" ? new Date() : null,
    });

    const [updated] = await db
      .update(events)
      .set({
        hallId: hall.id,
        hallName: `${hall.hallName} (${hall.block})`,
        hallBookingId: bookingId,
        updatedAt: new Date(),
      })
      .where(eq(events.id, id))
      .returning();

    await createNotification({
      userId: ev.organiserId,
      title: "Event venue confirmed",
      message: `${hall.hallName} (${hall.block}) booked for "${ev.title}" on ${ev.date} (${ev.startTime}–${ev.endTime}).`,
      type: "success",
      link: "/events",
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: role,
      action: "EVENT_HALL_BOOKED",
      module: "EVENTS",
      targetType: "event",
      targetId: id,
      details: { hallName: hall.hallName, bookingId },
    });

    return NextResponse.json({ event: updated });
  }

  if (action === "sync_responses") {
    const syncResult = await syncEventGoogleResponses(id, {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: session.user.role,
    });
    const [updated] = await db
      .select()
      .from(events)
      .where(eq(events.id, id))
      .limit(1);
    const regs = await db
      .select()
      .from(eventRegistrations)
      .where(eq(eventRegistrations.eventId, id));
    return NextResponse.json({
      event: updated,
      syncedCount: regs.length,
      syncResult,
    });
  }

  if (action === "close_event") {
    const regs = await db
      .select()
      .from(eventRegistrations)
      .where(eq(eventRegistrations.eventId, id));

    await db
      .update(eventRegistrations)
      .set({ attendanceStatus: "ABSENT" })
      .where(
        and(
          eq(eventRegistrations.eventId, id),
          eq(eventRegistrations.attendanceStatus, "REGISTERED")
        )
      );

    const [updated] = await db
      .update(events)
      .set({ status: "CLOSED", closedAt: new Date(), updatedAt: new Date() })
      .where(eq(events.id, id))
      .returning();

    const presentCount = regs.filter((r) => r.attendanceStatus === "PRESENT").length;
    const absentCount = regs.length - presentCount;

    await createNotification({
      userId: ev.organiserId,
      title: "Event closed — attendance summary",
      message: `"${ev.title}" closed: ${presentCount} Present, ${absentCount} Absent out of ${regs.length} registered.`,
      type: "info",
      link: "/events",
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: role,
      action: "EVENT_CLOSED",
      module: "EVENTS",
      targetType: "event",
      targetId: id,
      details: { presentCount, absentCount, total: regs.length },
    });

    return NextResponse.json({ event: updated, presentCount, absentCount });
  }

  if (action === "update_template") {
    const tpl = body.template;
    if (!tpl || typeof tpl !== "object") {
      return NextResponse.json({ error: "Invalid template" }, { status: 400 });
    }
    const [updated] = await db
      .update(events)
      .set({
        certificateTemplate: {
          title: String(tpl.title || "Certificate of Participation"),
          signatory1Name: String(tpl.signatory1Name || "Event Coordinator"),
          signatory1Title: String(tpl.signatory1Title || "Coordinator"),
          signatory2Name: String(tpl.signatory2Name || "Head of Department"),
          signatory2Title: String(tpl.signatory2Title || "HOD"),
          logoText: String(tpl.logoText || "CampusOne"),
          sealText: String(tpl.sealText || "VERIFIED"),
          themeColor: String(tpl.themeColor || "#7A1F3D"),
        },
        updatedAt: new Date(),
      })
      .where(eq(events.id, id))
      .returning();

    return NextResponse.json({ event: updated });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
