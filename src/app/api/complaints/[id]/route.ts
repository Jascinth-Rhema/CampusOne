import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, complaints, complaintTimeline, user } from "@/db";
import type { ComplaintStatus } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { createNotification, notifyRoles } from "@/lib/notifications";

const ALLOWED_ROLES = [
  "SUPER_ADMIN",
  "CAMPUS_ADMIN",
  "HOD",
  "FACULTY_STAFF",
  "MAINTENANCE",
];

function canViewComplaint(
  c: typeof complaints.$inferSelect,
  session: NonNullable<Awaited<ReturnType<typeof getServerSession>>>
): boolean {
  const role = session.user.role;
  if (role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN") return true;
  if (role === "MAINTENANCE") return c.assignedToId === session.user.id;
  if (role === "FACULTY_STAFF") return c.complainantId === session.user.id;
  if (role === "HOD") {
    if (c.complainantId === session.user.id) return true;
    const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";
    if (!myDept) return true;
    return c.departmentName.trim().toLowerCase() === myDept;
  }
  return false;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const [c] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!c) {
    return NextResponse.json({ error: "Complaint not found" }, { status: 404 });
  }
  if (!canViewComplaint(c, session)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const timeline = await db
    .select()
    .from(complaintTimeline)
    .where(eq(complaintTimeline.complaintId, id))
    .orderBy(asc(complaintTimeline.createdAt));

  return NextResponse.json({ complaint: c, timeline });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const [c] = await db.select().from(complaints).where(eq(complaints.id, id)).limit(1);
  if (!c) {
    return NextResponse.json({ error: "Complaint not found" }, { status: 404 });
  }
  if (!canViewComplaint(c, session)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const action = String(body.action || "");
  const role = session.user.role;
  const isAdmin = ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(role);

  if (action === "reassign") {
    if (!isAdmin && role !== "HOD") {
      return NextResponse.json({ error: "Only Admins or HOD can reassign complaints" }, { status: 403 });
    }
    const assigneeId = String(body.assignedToId || "").trim();
    if (!assigneeId) {
      return NextResponse.json({ error: "Select a maintenance staff member" }, { status: 400 });
    }
    const [assignee] = await db
      .select({ id: user.id, name: user.name, role: user.role, isActive: user.isActive })
      .from(user)
      .where(eq(user.id, assigneeId))
      .limit(1);
    if (!assignee || assignee.role !== "MAINTENANCE" || !assignee.isActive) {
      return NextResponse.json({ error: "Selected user is not an active Maintenance Staff account" }, { status: 400 });
    }

    const nextStatus: ComplaintStatus =
      c.status === "SUBMITTED" || c.status === "REOPENED" ? "ASSIGNED" : c.status;

    const [updated] = await db
      .update(complaints)
      .set({
        assignedToId: assignee.id,
        assignedToName: assignee.name,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id))
      .returning();

    const note = body.note?.trim()
      ? `Reassigned to ${assignee.name}: ${body.note.trim()}`
      : `Reassigned to ${assignee.name} by ${session.user.name}.`;

    await db.insert(complaintTimeline).values({
      id: crypto.randomUUID(),
      complaintId: id,
      status: nextStatus,
      actorId: session.user.id,
      actorName: session.user.name,
      actorRole: role,
      note,
      photos: [],
    });

    await createNotification({
      userId: assignee.id,
      title: `Complaint assigned: ${c.ticketNumber}`,
      message: `"${c.title}" (${c.blockName}, ${c.roomNumberOrName}) assigned to you.`,
      type: c.priority === "HIGH" ? "error" : "info",
      link: "/complaints",
    });

    await createNotification({
      userId: c.complainantId,
      title: `Complaint ${c.ticketNumber} assigned`,
      message: `Your complaint "${c.title}" was assigned to ${assignee.name}.`,
      type: "info",
      link: "/complaints",
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: role,
      action: "COMPLAINT_REASSIGNED",
      module: "COMPLAINTS",
      targetType: "complaint",
      targetId: id,
      details: { ticketNumber: c.ticketNumber, assignedToId: assignee.id },
    });

    const timeline = await db
      .select()
      .from(complaintTimeline)
      .where(eq(complaintTimeline.complaintId, id))
      .orderBy(asc(complaintTimeline.createdAt));

    return NextResponse.json({ complaint: updated, timeline });
  }

  if (action === "update_status") {
    const canMaintUpdate =
      (role === "MAINTENANCE" && c.assignedToId === session.user.id) || isAdmin;
    if (!canMaintUpdate) {
      return NextResponse.json(
        { error: "Only the assigned Maintenance Staff (or Admin) can update status" },
        { status: 403 }
      );
    }

    const nextStatus = String(body.status || "") as ComplaintStatus;
    if (!["IN_PROGRESS", "RESOLVED"].includes(nextStatus)) {
      return NextResponse.json(
        { error: "Maintenance status updates must be IN_PROGRESS or RESOLVED" },
        { status: 400 }
      );
    }

    const note = typeof body.resolutionNotes === "string" ? body.resolutionNotes.trim() : "";
    const afterPhotos = Array.isArray(body.afterPhotos)
      ? body.afterPhotos.map((p: unknown) => String(p)).slice(0, 10)
      : [];

    const mergedAfterPhotos =
      afterPhotos.length > 0 ? [...c.afterPhotos, ...afterPhotos] : c.afterPhotos;

    const [updated] = await db
      .update(complaints)
      .set({
        status: nextStatus,
        resolutionNotes: note || c.resolutionNotes,
        afterPhotos: mergedAfterPhotos,
        resolvedAt: nextStatus === "RESOLVED" ? new Date() : c.resolvedAt,
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id))
      .returning();

    await db.insert(complaintTimeline).values({
      id: crypto.randomUUID(),
      complaintId: id,
      status: nextStatus,
      actorId: session.user.id,
      actorName: session.user.name,
      actorRole: role,
      note:
        note ||
        (nextStatus === "IN_PROGRESS"
          ? "Work started on this complaint."
          : "Marked complaint as Resolved."),
      photos: afterPhotos,
    });

    await createNotification({
      userId: c.complainantId,
      title: `Complaint ${c.ticketNumber} ${nextStatus === "IN_PROGRESS" ? "In Progress" : "Resolved"}`,
      message:
        nextStatus === "RESOLVED"
          ? `"${c.title}" was marked Resolved by ${session.user.name}. Please confirm & close or reopen if needed.`
          : `"${c.title}" is now In Progress (${session.user.name}).`,
      type: nextStatus === "RESOLVED" ? "success" : "info",
      link: "/complaints",
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: role,
      action: "COMPLAINT_STATUS_UPDATED",
      module: "COMPLAINTS",
      targetType: "complaint",
      targetId: id,
      details: { ticketNumber: c.ticketNumber, nextStatus, hasAfterPhotos: afterPhotos.length > 0 },
    });

    const timeline = await db
      .select()
      .from(complaintTimeline)
      .where(eq(complaintTimeline.complaintId, id))
      .orderBy(asc(complaintTimeline.createdAt));

    return NextResponse.json({ complaint: updated, timeline });
  }

  if (action === "confirm_close") {
    if (c.complainantId !== session.user.id && !isAdmin) {
      return NextResponse.json(
        { error: "Only the complainant (or Admin) can confirm closure" },
        { status: 403 }
      );
    }
    if (c.status !== "RESOLVED") {
      return NextResponse.json(
        { error: "Only Resolved complaints can be confirmed closed" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(complaints)
      .set({
        status: "CLOSED",
        closedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id))
      .returning();

    await db.insert(complaintTimeline).values({
      id: crypto.randomUUID(),
      complaintId: id,
      status: "CLOSED",
      actorId: session.user.id,
      actorName: session.user.name,
      actorRole: role,
      note: body.note?.trim() || "Resolution confirmed by complainant; ticket closed.",
      photos: [],
    });

    if (c.assignedToId) {
      await createNotification({
        userId: c.assignedToId,
        title: `Complaint closed: ${c.ticketNumber}`,
        message: `${session.user.name} confirmed resolution for "${c.title}".`,
        type: "success",
        link: "/complaints",
      });
    }

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: role,
      action: "COMPLAINT_CLOSED",
      module: "COMPLAINTS",
      targetType: "complaint",
      targetId: id,
      details: { ticketNumber: c.ticketNumber },
    });

    const timeline = await db
      .select()
      .from(complaintTimeline)
      .where(eq(complaintTimeline.complaintId, id))
      .orderBy(asc(complaintTimeline.createdAt));

    return NextResponse.json({ complaint: updated, timeline });
  }

  if (action === "reopen") {
    if (c.complainantId !== session.user.id && !isAdmin) {
      return NextResponse.json(
        { error: "Only the complainant (or Admin) can reopen a complaint" },
        { status: 403 }
      );
    }
    if (!["RESOLVED", "CLOSED"].includes(c.status)) {
      return NextResponse.json(
        { error: "Only Resolved or Closed complaints can be reopened" },
        { status: 400 }
      );
    }
    const reason = String(body.note || "").trim();
    if (!reason) {
      return NextResponse.json(
        { error: "Please provide a reason for reopening the complaint" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(complaints)
      .set({
        status: "REOPENED",
        closedAt: null,
        reopenedCount: c.reopenedCount + 1,
        updatedAt: new Date(),
      })
      .where(eq(complaints.id, id))
      .returning();

    await db.insert(complaintTimeline).values({
      id: crypto.randomUUID(),
      complaintId: id,
      status: "REOPENED",
      actorId: session.user.id,
      actorName: session.user.name,
      actorRole: role,
      note: reason,
      photos: [],
    });

    if (c.assignedToId) {
      await createNotification({
        userId: c.assignedToId,
        title: `Complaint reopened: ${c.ticketNumber}`,
        message: `"${c.title}" was reopened by ${session.user.name}: ${reason}`,
        type: "warning",
        link: "/complaints",
      });
    }
    if (c.priority === "HIGH") {
      await notifyRoles(["CAMPUS_ADMIN", "SUPER_ADMIN"], {
        title: `High-priority complaint reopened: ${c.ticketNumber}`,
        message: `"${c.title}" reopened: ${reason}`,
        type: "error",
        link: "/complaints",
      });
    }

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: role,
      action: "COMPLAINT_REOPENED",
      module: "COMPLAINTS",
      targetType: "complaint",
      targetId: id,
      details: { ticketNumber: c.ticketNumber, reason },
    });

    const timeline = await db
      .select()
      .from(complaintTimeline)
      .where(eq(complaintTimeline.complaintId, id))
      .orderBy(asc(complaintTimeline.createdAt));

    return NextResponse.json({ complaint: updated, timeline });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
