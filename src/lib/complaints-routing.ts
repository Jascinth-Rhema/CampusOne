import { db, complaints, staff, user } from "@/db";
import type { ComplaintCategory } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import {
  CATEGORY_ROUTE_KEYWORDS,
  getCategoryRoutingDepartment,
} from "./complaints-constants";

/**
 * Picks the best active Maintenance Staff member by matching category/department
 * keywords against staff designations/departments and user departmentName,
 * breaking ties by lowest current open ticket count.
 */
export async function findBestMaintenanceAssignee(
  category: ComplaintCategory,
  departmentName?: string
): Promise<{
  assignedToId: string;
  assignedToName: string;
  assignedDepartment: string;
} | null> {
  const maintUsers = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      departmentName: user.departmentName,
    })
    .from(user)
    .where(and(eq(user.role, "MAINTENANCE"), eq(user.isActive, true)));

  if (maintUsers.length === 0) return null;

  const staffRows = await db
    .select({
      email: staff.email,
      userId: staff.userId,
      department: staff.department,
      designation: staff.designation,
    })
    .from(staff);

  const openRows = await db
    .select({ assignedToId: complaints.assignedToId })
    .from(complaints)
    .where(
      inArray(complaints.status, ["SUBMITTED", "ASSIGNED", "IN_PROGRESS", "REOPENED"])
    );

  const loadMap = new Map<string, number>();
  for (const r of openRows) {
    if (r.assignedToId) {
      loadMap.set(r.assignedToId, (loadMap.get(r.assignedToId) ?? 0) + 1);
    }
  }

  const catKeywords = CATEGORY_ROUTE_KEYWORDS[category] ?? [];
  const deptNorm = (departmentName ?? "").trim().toLowerCase();

  let best = maintUsers[0];
  let bestScore = -1;
  let bestLoad = Number.MAX_SAFE_INTEGER;

  for (const m of maintUsers) {
    const sMatch = staffRows.find(
      (s) =>
        s.userId === m.id ||
        (s.email && s.email.toLowerCase() === m.email.toLowerCase())
    );
    const haystack = [
      m.departmentName ?? "",
      sMatch?.department ?? "",
      sMatch?.designation ?? "",
      m.name,
    ]
      .join(" ")
      .toLowerCase();

    let score = 0;
    for (const kw of catKeywords) {
      if (haystack.includes(kw)) score += 10;
    }
    if (deptNorm && haystack.includes(deptNorm)) {
      score += 5;
    }
    const load = loadMap.get(m.id) ?? 0;

    if (score > bestScore || (score === bestScore && load < bestLoad)) {
      best = m;
      bestScore = score;
      bestLoad = load;
    }
  }

  return {
    assignedToId: best.id,
    assignedToName: best.name,
    assignedDepartment: getCategoryRoutingDepartment(category),
  };
}
