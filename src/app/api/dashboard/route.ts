import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import {
  db,
  user,
  invites,
  notifications,
  auditLogs,
  departments,
  students,
  staff,
  classrooms,
  halls,
} from "@/db";
import { desc, eq, sql } from "drizzle-orm";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [
    [{ totalUsers }],
    [{ totalDepartments }],
    [{ totalStudents }],
    [{ totalStaff }],
    [{ totalClassrooms }],
    [{ totalHalls }],
    [{ pendingInvites }],
    [{ unreadNotifications }],
  ] = await Promise.all([
    db.select({ totalUsers: sql<number>`count(*)::int` }).from(user),
    db.select({ totalDepartments: sql<number>`count(*)::int` }).from(departments),
    db.select({ totalStudents: sql<number>`count(*)::int` }).from(students),
    db.select({ totalStaff: sql<number>`count(*)::int` }).from(staff),
    db.select({ totalClassrooms: sql<number>`count(*)::int` }).from(classrooms),
    db.select({ totalHalls: sql<number>`count(*)::int` }).from(halls),
    db
      .select({ pendingInvites: sql<number>`count(*)::int` })
      .from(invites)
      .where(eq(invites.status, "PENDING")),
    db
      .select({ unreadNotifications: sql<number>`count(*)::int` })
      .from(notifications)
      .where(eq(notifications.userId, session.user.id)),
  ]);

  const recentActivity = ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)
    ? await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(8)
    : [];

  const myNotifications = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, session.user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(6);

  const roleBreakdown = await db
    .select({
      role: user.role,
      count: sql<number>`count(*)::int`,
    })
    .from(user)
    .groupBy(user.role);

  return NextResponse.json({
    stats: {
      totalUsers,
      totalDepartments,
      totalStudents,
      totalStaff,
      totalClassrooms,
      totalHalls,
      pendingInvites,
      unreadNotifications,
    },
    roleBreakdown,
    recentActivity,
    myNotifications,
  });
}
