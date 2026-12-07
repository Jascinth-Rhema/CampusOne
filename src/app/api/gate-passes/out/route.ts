import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, gatePasses } from "@/db";
import { desc, inArray } from "drizzle-orm";
import { runGatePassMaintenance } from "@/lib/gate-pass";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY", "HOD"].includes(
      session.user.role
    )
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await runGatePassMaintenance();

  const rows = await db
    .select()
    .from(gatePasses)
    .where(inArray(gatePasses.status, ["out", "overdue"]))
    .orderBy(desc(gatePasses.actualOutTime));

  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";
  const filtered =
    session.user.role === "HOD" && myDept
      ? rows.filter((p) => (p.departmentName?.trim().toLowerCase() ?? "") === myDept)
      : rows;

  return NextResponse.json({
    passes: filtered.map(({ qrSecret: _omit, ...safe }) => {
      void _omit;
      return safe;
    }),
  });
}
