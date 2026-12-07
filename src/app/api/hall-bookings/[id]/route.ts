import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, hallBookings } from "@/db";
import { and, eq, inArray, ne } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { createNotification, notifyDepartmentHod, notifyRoles } from "@/lib/notifications";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const rows = await db
    .select()
    .from(hallBookings)
    .where(eq(hallBookings.id, id))
    .limit(1);
  const booking = rows[0];
  if (!booking) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  const body = await req.json();
  const action = body.action as "approve" | "decline" | "cancel";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  const isAdmin = ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role);
  const isHod = session.user.role === "HOD";
  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";
  const bookingDept = booking.requesterDepartment?.trim().toLowerCase() ?? "";

  if (action === "approve" || action === "decline") {
    const allowedApprover =
      isAdmin || (isHod && (!myDept || !bookingDept || myDept === bookingDept));
    if (!allowedApprover) {
      return NextResponse.json(
        { error: "Only the requester's HOD or Admin can decide this booking" },
        { status: 403 }
      );
    }
    if (booking.status !== "PENDING") {
      return NextResponse.json(
        { error: `Booking is already ${booking.status.toLowerCase()}` },
        { status: 400 }
      );
    }

    if (action === "decline") {
      if (!reason) {
        return NextResponse.json(
          { error: "A decline reason is required" },
          { status: 400 }
        );
      }

      const [updated] = await db
        .update(hallBookings)
        .set({
          status: "DECLINED",
          decidedById: session.user.id,
          decidedByName: session.user.name,
          decisionReason: reason,
          decidedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(hallBookings.id, id))
        .returning();

      await createNotification({
        userId: booking.requesterId,
        title: "Hall booking declined",
        message: `Your request for ${booking.hallName} on ${booking.date} (${booking.startTime}–${booking.endTime}) was declined. Reason: ${reason}`,
        type: "error",
        link: "/halls",
      });

      await logAudit({
        actorId: session.user.id,
        actorName: session.user.name,
        actorEmail: session.user.email,
        actorRole: session.user.role,
        action: "HALL_BOOKING_DECLINED",
        module: "HALLS",
        targetType: "hall_booking",
        targetId: id,
        details: { hallName: booking.hallName, reason },
      });

      return NextResponse.json({ booking: updated });
    }

    // Approve: verify no overlapping APPROVED booking
    const otherApproved = await db
      .select()
      .from(hallBookings)
      .where(
        and(
          eq(hallBookings.hallId, booking.hallId),
          eq(hallBookings.date, booking.date),
          ne(hallBookings.id, id),
          inArray(hallBookings.status, ["APPROVED"])
        )
      );
    const conflict = otherApproved.find(
      (b) => b.startTime < booking.endTime && b.endTime > booking.startTime
    );
    if (conflict) {
      return NextResponse.json(
        {
          error: `Already booked: conflicts with approved slot ${conflict.startTime}–${conflict.endTime}`,
        },
        { status: 409 }
      );
    }

    const [updated] = await db
      .update(hallBookings)
      .set({
        status: "APPROVED",
        decidedById: session.user.id,
        decidedByName: session.user.name,
        decisionReason: reason || null,
        decidedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(hallBookings.id, id))
      .returning();

    await createNotification({
      userId: booking.requesterId,
      title: "Hall booking approved",
      message: `${booking.hallName} is confirmed for ${booking.date} (${booking.startTime}–${booking.endTime}).`,
      type: "success",
      link: "/halls",
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "HALL_BOOKING_APPROVED",
      module: "HALLS",
      targetType: "hall_booking",
      targetId: id,
      details: { hallName: booking.hallName, date: booking.date },
    });

    return NextResponse.json({ booking: updated });
  }

  if (action === "cancel") {
    if (!isAdmin && booking.requesterId !== session.user.id) {
      return NextResponse.json(
        { error: "You can only cancel your own booking" },
        { status: 403 }
      );
    }
    if (!["PENDING", "APPROVED"].includes(booking.status)) {
      return NextResponse.json(
        { error: "Only pending or approved bookings can be cancelled" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(hallBookings)
      .set({
        status: "CANCELLED",
        decisionReason: reason || "Cancelled by requester",
        updatedAt: new Date(),
      })
      .where(eq(hallBookings.id, id))
      .returning();

    if (booking.requesterDepartment) {
      await notifyDepartmentHod(booking.requesterDepartment, {
        title: "Hall booking cancelled",
        message: `${booking.requesterName} cancelled ${booking.hallName} on ${booking.date} (${booking.startTime}–${booking.endTime}). The slot is now free.`,
        type: "info",
        link: "/halls",
      });
    } else {
      await notifyRoles(["HOD"], {
        title: "Hall booking cancelled",
        message: `${booking.requesterName} cancelled ${booking.hallName} on ${booking.date} (${booking.startTime}–${booking.endTime}).`,
        type: "info",
        link: "/halls",
      });
    }

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "HALL_BOOKING_CANCELLED",
      module: "HALLS",
      targetType: "hall_booking",
      targetId: id,
      details: { hallName: booking.hallName, date: booking.date },
    });

    return NextResponse.json({ booking: updated });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
