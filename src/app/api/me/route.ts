import { NextResponse } from "next/server";
import { getServerSession, getCampusSettings } from "@/lib/session";
import { db, notifications } from "@/db";
import { and, eq, sql } from "drizzle-orm";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getCampusSettings();
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, session.user.id),
        eq(notifications.read, false)
      )
    );

  return NextResponse.json({
    user: session.user,
    unreadNotifications: count ?? 0,
    campusName: settings?.campusName ?? "CampusOne",
    timeZone: settings?.timeZone ?? "Asia/Kolkata",
    maintenanceMode: settings?.maintenanceMode ?? false,
  });
}
