import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, complaints } from "@/db";
import { desc } from "drizzle-orm";

const ALLOWED_REPORT_ROLES = [
  "SUPER_ADMIN",
  "CAMPUS_ADMIN",
  "HOD",
  "FACULTY_STAFF",
  "MAINTENANCE",
];

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_REPORT_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const fromDate = searchParams.get("fromDate")?.trim() || "";
  const toDate = searchParams.get("toDate")?.trim() || "";
  const category = searchParams.get("category")?.trim() || "ALL";
  const department = searchParams.get("department")?.trim() || "ALL";
  const priority = searchParams.get("priority")?.trim() || "ALL";

  const rows = await db
    .select()
    .from(complaints)
    .orderBy(desc(complaints.createdAt))
    .limit(2000);

  const role = session.user.role;
  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";

  const scoped = rows.filter((c) => {
    if (role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN") return true;
    if (role === "MAINTENANCE") return c.assignedToId === session.user.id;
    if (role === "FACULTY_STAFF") return c.complainantId === session.user.id;
    if (role === "HOD") {
      if (c.complainantId === session.user.id) return true;
      if (!myDept) return true;
      return c.departmentName.trim().toLowerCase() === myDept;
    }
    return false;
  });

  const filtered = scoped.filter((c) => {
    const createdDay = c.createdAt.toISOString().slice(0, 10);
    if (fromDate && createdDay < fromDate) return false;
    if (toDate && createdDay > toDate) return false;
    if (category !== "ALL" && c.category !== category) return false;
    if (
      department !== "ALL" &&
      c.departmentName.trim().toLowerCase() !== department.toLowerCase()
    ) {
      return false;
    }
    if (priority !== "ALL" && c.priority !== priority) return false;
    return true;
  });

  const total = filtered.length;
  const resolved = filtered.filter((c) =>
    ["RESOLVED", "CLOSED"].includes(c.status)
  ).length;
  const pending = filtered.filter((c) =>
    ["SUBMITTED", "ASSIGNED", "REOPENED"].includes(c.status)
  ).length;
  const inProgress = filtered.filter((c) => c.status === "IN_PROGRESS").length;
  const highPriority = filtered.filter((c) => c.priority === "HIGH").length;
  const lowPriority = filtered.filter((c) => c.priority === "LOW").length;

  const resolutionDurationsHrs: number[] = [];
  for (const c of filtered) {
    if (c.resolvedAt) {
      const diffMs = c.resolvedAt.getTime() - c.createdAt.getTime();
      if (diffMs >= 0) {
        resolutionDurationsHrs.push(diffMs / 3600000);
      }
    }
  }
  const avgResolutionHours =
    resolutionDurationsHrs.length > 0
      ? Number(
          (
            resolutionDurationsHrs.reduce((a, b) => a + b, 0) /
            resolutionDurationsHrs.length
          ).toFixed(1)
        )
      : 0;

  const catMap = new Map<
    string,
    { category: string; count: number; resolved: number; open: number }
  >();
  const deptMap = new Map<
    string,
    { department: string; count: number; resolved: number; open: number }
  >();

  for (const c of filtered) {
    const isRes = c.status === "RESOLVED" || c.status === "CLOSED";
    const ce = catMap.get(c.category) ?? {
      category: c.category,
      count: 0,
      resolved: 0,
      open: 0,
    };
    ce.count++;
    if (isRes) ce.resolved++;
    else ce.open++;
    catMap.set(c.category, ce);

    const de = deptMap.get(c.departmentName) ?? {
      department: c.departmentName,
      count: 0,
      resolved: 0,
      open: 0,
    };
    de.count++;
    if (isRes) de.resolved++;
    else de.open++;
    deptMap.set(c.departmentName, de);
  }

  return NextResponse.json({
    summary: {
      total,
      resolved,
      pending,
      inProgress,
      highPriority,
      lowPriority,
      avgResolutionHours,
    },
    byCategory: Array.from(catMap.values()).sort((a, b) => b.count - a.count),
    byDepartment: Array.from(deptMap.values()).sort((a, b) => b.count - a.count),
    rows: filtered.map((c) => ({
      id: c.id,
      ticketNumber: c.ticketNumber,
      title: c.title,
      category: c.category,
      departmentName: c.departmentName,
      blockName: c.blockName,
      floor: c.floor,
      roomNumberOrName: c.roomNumberOrName,
      priority: c.priority,
      status: c.status,
      complainantName: c.complainantName,
      assignedToName: c.assignedToName,
      createdAt: c.createdAt,
      resolvedAt: c.resolvedAt,
    })),
  });
}
