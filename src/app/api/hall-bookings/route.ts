import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, halls, hallBookings } from "@/db";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { notifyDepartmentHod, notifyRoles } from "@/lib/notifications";

const ALLOWED_VIEW_ROLES = [
  "SUPER_ADMIN",
  "CAMPUS_ADMIN",
  "HOD",
  "FACULTY_STAFF",
  "EVENT_COORDINATOR",
];

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_VIEW_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status")?.trim() || "";
  const hallId = searchParams.get("hallId")?.trim() || "";
  const month = searchParams.get("month")?.trim() || ""; // YYYY-MM

  const conds = [];
  if (status && status !== "ALL") {
    conds.push(
      eq(
        hallBookings.status,
        status as "PENDING" | "APPROVED" | "DECLINED" | "CANCELLED"
      )
    );
  }
  if (hallId && hallId !== "ALL") {
    conds.push(eq(hallBookings.hallId, hallId));
  }
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    conds.push(gte(hallBookings.date, `${month}-01`));
    conds.push(lte(hallBookings.date, `${month}-31`));
  }

  const rows = await db
    .select()
    .from(hallBookings)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(hallBookings.date), desc(hallBookings.startTime))
    .limit(500);

  const isAdmin = ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role);
  const isHod = session.user.role === "HOD";
  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";

  // Role-scoped visible bookings + calendar items
  const scoped = rows.filter((b) => {
    if (isAdmin) return true;
    if (b.requesterId === session.user.id) return true;
    if (b.status === "APPROVED") return true;
    if (isHod) {
      if (!myDept) return true;
      return (b.requesterDepartment?.trim().toLowerCase() ?? "") === myDept;
    }
    return false;
  });

  const withFlags = scoped.map((b) => {
    const canDecide =
      b.status === "PENDING" &&
      (isAdmin ||
        (isHod &&
          (!myDept ||
            !b.requesterDepartment ||
            b.requesterDepartment.trim().toLowerCase() === myDept)));
    const canCancel =
      (b.status === "PENDING" || b.status === "APPROVED") &&
      (isAdmin || b.requesterId === session.user.id);
    return { ...b, canDecide, canCancel };
  });

  return NextResponse.json({
    bookings: withFlags,
    pendingQueueCount: withFlags.filter((b) => b.canDecide).length,
    approvedCount: withFlags.filter((b) => b.status === "APPROVED").length,
  });
}

const createBookingSchema = z.object({
  hallId: z.string().min(1),
  purpose: z.string().min(3, "Purpose must be at least 3 characters"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Start time must be HH:mm"),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "End time must be HH:mm"),
  expectedParticipants: z.coerce.number().int().min(1),
  department: z.string().optional().nullable(),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_VIEW_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = createBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const { hallId, purpose, date, startTime, endTime, expectedParticipants, department } =
    parsed.data;

  if (startTime >= endTime) {
    return NextResponse.json(
      { error: "End time must be after start time" },
      { status: 400 }
    );
  }

  const hallRows = await db.select().from(halls).where(eq(halls.id, hallId)).limit(1);
  const hall = hallRows[0];
  if (!hall) {
    return NextResponse.json({ error: "Selected hall not found" }, { status: 404 });
  }

  // Strictly block overlapping PENDING or APPROVED bookings
  const existingOnDate = await db
    .select()
    .from(hallBookings)
    .where(
      and(
        eq(hallBookings.hallId, hallId),
        eq(hallBookings.date, date),
        inArray(hallBookings.status, ["PENDING", "APPROVED"])
      )
    );

  const conflict = existingOnDate.find(
    (b) => b.startTime < endTime && b.endTime > startTime
  );
  if (conflict) {
    return NextResponse.json(
      {
        error: `Already booked: ${hall.hallName} is ${conflict.status.toLowerCase()} from ${conflict.startTime} to ${conflict.endTime} on ${date}.`,
      },
      { status: 409 }
    );
  }

  const requesterDept =
    session.user.departmentName?.trim() || department?.trim() || null;

  const id = crypto.randomUUID();
  const [created] = await db
    .insert(hallBookings)
    .values({
      id,
      hallId: hall.id,
      hallName: hall.hallName,
      block: hall.block,
      requesterId: session.user.id,
      requesterName: session.user.name,
      requesterEmail: session.user.email,
      requesterDepartment: requesterDept,
      purpose: purpose.trim(),
      date,
      startTime,
      endTime,
      expectedParticipants,
      status: "PENDING",
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "HALL_BOOKING_REQUESTED",
    module: "HALLS",
    targetType: "hall_booking",
    targetId: id,
    details: { hallName: hall.hallName, date, startTime, endTime, requesterDept },
  });

  if (requesterDept) {
    await notifyDepartmentHod(requesterDept, {
      title: "New hall booking approval request",
      message: `${session.user.name} requested ${hall.hallName} on ${date} (${startTime}–${endTime}) for "${purpose.trim()}".`,
      type: "info",
      link: "/halls",
    });
  } else {
    await notifyRoles(["HOD"], {
      title: "New hall booking approval request",
      message: `${session.user.name} requested ${hall.hallName} on ${date} (${startTime}–${endTime}).`,
      type: "info",
      link: "/halls",
    });
  }

  await notifyRoles(["CAMPUS_ADMIN"], {
    title: "New hall booking submitted",
    message: `${session.user.name} requested ${hall.hallName} on ${date} (${startTime}–${endTime}).`,
    type: "info",
    link: "/halls",
  });

  return NextResponse.json({ booking: created }, { status: 201 });
}
