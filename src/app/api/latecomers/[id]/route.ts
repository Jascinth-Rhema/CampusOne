import { NextResponse } from "next/server";
import { getServerSession, getCampusSettings } from "@/lib/session";
import { db, latecomers, students } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const rows = await db
    .select()
    .from(latecomers)
    .where(eq(latecomers.id, id))
    .limit(1);
  const rec = rows[0];
  if (!rec) {
    return NextResponse.json({ error: "Record not found" }, { status: 404 });
  }

  const body = await req.json();
  const action = body.action as "collect_id" | "return_id";
  const settings = await getCampusSettings();
  const nowTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: settings?.timeZone || "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());

  const stu = await db
    .select({ userId: students.userId })
    .from(students)
    .where(eq(students.rollNumber, rec.rollNumber))
    .limit(1);

  if (action === "collect_id") {
    const [updated] = await db
      .update(latecomers)
      .set({
        idCardCollected: true,
        idCardCollectedTime: nowTime,
        status: "ID_COLLECTED",
        updatedAt: new Date(),
      })
      .where(eq(latecomers.id, id))
      .returning();

    if (stu[0]?.userId) {
      await createNotification({
        userId: stu[0].userId,
        title: "Your ID card was collected",
        message: `Security collected your ID card at ${nowTime} on ${rec.date}.`,
        type: "warning",
        link: "/latecomers",
      });
    }

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "ID_CARD_COLLECTED",
      module: "LATECOMERS",
      targetType: "latecomer",
      targetId: id,
      details: { rollNumber: rec.rollNumber, time: nowTime },
    });

    return NextResponse.json({ record: updated });
  }

  if (action === "return_id") {
    const [updated] = await db
      .update(latecomers)
      .set({
        idCardCollected: true,
        idCardReturned: true,
        idCardReturnedTime: nowTime,
        status: "ID_RETURNED",
        updatedAt: new Date(),
      })
      .where(eq(latecomers.id, id))
      .returning();

    if (stu[0]?.userId) {
      await createNotification({
        userId: stu[0].userId,
        title: "Your ID card has been returned",
        message: `Security returned your ID card at ${nowTime}.`,
        type: "success",
        link: "/latecomers",
      });
    }

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "ID_CARD_RETURNED",
      module: "LATECOMERS",
      targetType: "latecomer",
      targetId: id,
      details: { rollNumber: rec.rollNumber, time: nowTime },
    });

    return NextResponse.json({ record: updated });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
