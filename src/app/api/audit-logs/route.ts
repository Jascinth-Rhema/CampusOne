import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, auditLogs } from "@/db";
import { and, desc, eq, ilike, or } from "drizzle-orm";

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const moduleFilter = searchParams.get("module")?.trim() ?? "";
  const actionFilter = searchParams.get("action")?.trim() ?? "";
  const q = searchParams.get("q")?.trim() ?? "";
  const format = searchParams.get("format");

  const conditions = [];
  if (moduleFilter && moduleFilter !== "ALL") {
    conditions.push(eq(auditLogs.module, moduleFilter));
  }
  if (actionFilter && actionFilter !== "ALL") {
    conditions.push(eq(auditLogs.action, actionFilter));
  }
  if (q) {
    conditions.push(
      or(
        ilike(auditLogs.actorName, `%${q}%`),
        ilike(auditLogs.actorEmail, `%${q}%`),
        ilike(auditLogs.action, `%${q}%`),
        ilike(auditLogs.module, `%${q}%`)
      )!
    );
  }

  const rows = await db
    .select()
    .from(auditLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLogs.createdAt))
    .limit(format === "csv" ? 2000 : 200);

  if (format === "csv") {
    const header = [
      "Timestamp",
      "Actor Name",
      "Actor Email",
      "Actor Role",
      "Module",
      "Action",
      "Target Type",
      "Target ID",
      "Details",
    ];
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csvRows = [
      header.join(","),
      ...rows.map((r) =>
        [
          r.createdAt.toISOString(),
          r.actorName,
          r.actorEmail ?? "",
          r.actorRole ?? "",
          r.module,
          r.action,
          r.targetType ?? "",
          r.targetId ?? "",
          JSON.stringify(r.details ?? {}),
        ]
          .map(escape)
          .join(",")
      ),
    ];
    return new NextResponse(csvRows.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="campusone-audit-logs.csv"`,
      },
    });
  }

  return NextResponse.json({ logs: rows });
}
