import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, notifications } from "@/db";
import { and, desc, eq } from "drizzle-orm";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const items = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, session.user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(30);

  const unreadCount = items.filter((n) => !n.read).length;
  return NextResponse.json({ notifications: items, unreadCount });
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  if (body.markAll) {
    await db
      .update(notifications)
      .set({ read: true })
      .where(eq(notifications.userId, session.user.id));
  } else if (typeof body.id === "string") {
    await db
      .update(notifications)
      .set({ read: true })
      .where(
        and(
          eq(notifications.id, body.id),
          eq(notifications.userId, session.user.id)
        )
      );
  }

  return NextResponse.json({ success: true });
}
