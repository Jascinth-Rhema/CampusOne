import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, gatePasses, gateLogs } from "@/db";
import { desc, eq } from "drizzle-orm";
import {
  canUserApprovePass,
  getGateSettings,
  getRequesterRole,
  runGatePassMaintenance,
} from "@/lib/gate-pass";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await runGatePassMaintenance();

  const { id } = await context.params;
  const rows = await db
    .select()
    .from(gatePasses)
    .where(eq(gatePasses.id, id))
    .limit(1);
  const pass = rows[0];
  if (!pass) {
    return NextResponse.json({ error: "Gate pass not found" }, { status: 404 });
  }

  const requesterRole = await getRequesterRole(pass.requesterId);
  const canApprove =
    pass.status === "pending" &&
    canUserApprovePass({ actor: session.user, pass, requesterRole });

  const isAllowedViewer =
    session.user.role === "SUPER_ADMIN" ||
    session.user.role === "CAMPUS_ADMIN" ||
    session.user.role === "SECURITY" ||
    pass.requesterId === session.user.id ||
    canApprove ||
    (session.user.role === "HOD" &&
      (!session.user.departmentName ||
        !pass.departmentName ||
        session.user.departmentName.trim().toLowerCase() ===
          pass.departmentName.trim().toLowerCase()));

  if (!isAllowedViewer) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [logs, settings] = await Promise.all([
    db
      .select()
      .from(gateLogs)
      .where(eq(gateLogs.gatePassId, pass.id))
      .orderBy(desc(gateLogs.createdAt)),
    getGateSettings(),
  ]);

  const { qrSecret: _omit, ...safePass } = pass;
  void _omit;

  return NextResponse.json({
    pass: safePass,
    logs,
    qrRotationSeconds: settings.qrRotationSeconds,
    canApprove,
    canCancel:
      pass.status === "pending" &&
      (pass.requesterId === session.user.id ||
        session.user.role === "SUPER_ADMIN"),
  });
}
