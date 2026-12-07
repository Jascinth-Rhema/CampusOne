import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, gatePasses } from "@/db";
import { desc } from "drizzle-orm";
import { runGatePassMaintenance } from "@/lib/gate-pass";

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await runGatePassMaintenance();

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from")?.trim() || "";
  const to = searchParams.get("to")?.trim() || "";
  const dept = searchParams.get("department")?.trim() || "";
  const type = searchParams.get("type")?.trim() || "";

  const all = await db
    .select()
    .from(gatePasses)
    .orderBy(desc(gatePasses.createdAt))
    .limit(2000);

  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";

  const filtered = all.filter((p) => {
    if (session.user.role === "HOD" && myDept) {
      if ((p.departmentName?.trim().toLowerCase() ?? "") !== myDept) return false;
    } else if (dept && dept !== "ALL") {
      if ((p.departmentName?.trim().toLowerCase() ?? "") !== dept.toLowerCase()) {
        return false;
      }
    }
    if (type && type !== "ALL" && p.passType !== type) return false;
    const dStr = p.outTimeRequested.toISOString().slice(0, 10);
    if (from && dStr < from) return false;
    if (to && dStr > to) return false;
    return true;
  });

  const perDayMap = new Map<string, number>();
  const perDeptMap = new Map<string, number>();
  const perTypeMap = new Map<string, number>();
  const repeaterMap = new Map<
    string,
    { requesterId: string; name: string; department: string; count: number; overdue: number }
  >();

  let durationSumMin = 0;
  let durationCount = 0;
  let overdueCount = 0;

  for (const p of filtered) {
    const day = p.outTimeRequested.toISOString().slice(0, 10);
    perDayMap.set(day, (perDayMap.get(day) ?? 0) + 1);

    const dName = p.departmentName || "Unassigned";
    perDeptMap.set(dName, (perDeptMap.get(dName) ?? 0) + 1);

    perTypeMap.set(p.passType, (perTypeMap.get(p.passType) ?? 0) + 1);

    if (p.status === "overdue") overdueCount++;

    if (p.actualOutTime && p.actualInTime) {
      const mins = Math.max(
        0,
        Math.round((p.actualInTime.getTime() - p.actualOutTime.getTime()) / 60000)
      );
      durationSumMin += mins;
      durationCount++;
    }

    const rep = repeaterMap.get(p.requesterId);
    if (rep) {
      rep.count++;
      if (p.status === "overdue") rep.overdue++;
    } else {
      repeaterMap.set(p.requesterId, {
        requesterId: p.requesterId,
        name: p.requesterName,
        department: dName,
        count: 1,
        overdue: p.status === "overdue" ? 1 : 0,
      });
    }
  }

  return NextResponse.json({
    summary: {
      totalPasses: filtered.length,
      overdueCount,
      currentlyOutCount: filtered.filter(
        (p) => p.status === "out" || p.status === "overdue"
      ).length,
      avgTimeOutMinutes:
        durationCount > 0 ? Math.round(durationSumMin / durationCount) : 0,
    },
    perDay: Array.from(perDayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count })),
    perDepartment: Array.from(perDeptMap.entries()).map(([department, count]) => ({
      department,
      count,
    })),
    perType: Array.from(perTypeMap.entries()).map(([type, count]) => ({
      type,
      count,
    })),
    topRequesters: Array.from(repeaterMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    passes: filtered.map(({ qrSecret: _omit, ...safe }) => {
      void _omit;
      return safe;
    }),
  });
}
