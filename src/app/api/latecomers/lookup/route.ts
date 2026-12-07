import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, students } from "@/db";
import { ilike, or } from "drizzle-orm";

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  let q = searchParams.get("q")?.trim() ?? "";
  if (!q) return NextResponse.json({ students: [] });

  // Support QR payload formats like "STUDENT:22CS001" or JSON {"rollNumber":"..."}
  if (q.startsWith("STUDENT:")) {
    q = q.slice("STUDENT:".length).trim();
  } else if (q.startsWith("{")) {
    try {
      const parsed = JSON.parse(q);
      if (parsed.rollNumber) q = String(parsed.rollNumber).trim();
    } catch {
      // treat as plain text
    }
  }

  const rows = await db
    .select()
    .from(students)
    .where(
      or(
        ilike(students.rollNumber, `%${q}%`),
        ilike(students.fullName, `%${q}%`),
        ilike(students.email, `%${q}%`)
      )!
    )
    .limit(10);

  return NextResponse.json({ students: rows });
}
