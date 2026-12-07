import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, gatePasses } from "@/db";
import { desc } from "drizzle-orm";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rows = await db
    .select()
    .from(gatePasses)
    .orderBy(desc(gatePasses.createdAt))
    .limit(5000);

  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";
  const scoped =
    session.user.role === "HOD" && myDept
      ? rows.filter((p) => (p.departmentName?.trim().toLowerCase() ?? "") === myDept)
      : rows;

  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = [
    "pass_number",
    "requester_name",
    "requester_type",
    "roll_number",
    "department",
    "pass_type",
    "status",
    "out_time_requested",
    "expected_return_time",
    "actual_out_time",
    "actual_in_time",
    "approver",
    "decision_reason",
    "reason",
  ].join(",");

  const lines = scoped.map((p) =>
    [
      p.passNumber,
      p.requesterName,
      p.requesterType,
      p.rollNumber ?? "",
      p.departmentName ?? "",
      p.passType,
      p.status,
      p.outTimeRequested.toISOString(),
      p.expectedReturnTime?.toISOString() ?? "",
      p.actualOutTime?.toISOString() ?? "",
      p.actualInTime?.toISOString() ?? "",
      p.approverName ?? "",
      p.decisionReason ?? "",
      p.reason,
    ]
      .map(esc)
      .join(",")
  );

  return new NextResponse([header, ...lines].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="campusone-gate-passes.csv"',
    },
  });
}
