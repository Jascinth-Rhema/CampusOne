import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, importBatches } from "@/db";
import { desc, eq } from "drizzle-orm";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rows =
    session.user.role === "SECURITY"
      ? await db
          .select()
          .from(importBatches)
          .where(eq(importBatches.dataset, "latecomers"))
          .orderBy(desc(importBatches.createdAt))
          .limit(50)
      : await db
          .select()
          .from(importBatches)
          .orderBy(desc(importBatches.createdAt))
          .limit(50);

  return NextResponse.json({ history: rows });
}
