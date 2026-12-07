import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, gatePasses } from "@/db";
import { eq } from "drizzle-orm";
import {
  getGateSettings,
  runGatePassMaintenance,
  signGateQrToken,
} from "@/lib/gate-pass";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.user.isActive) {
    return NextResponse.json({ error: "Inactive account" }, { status: 403 });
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

  if (
    pass.requesterId !== session.user.id &&
    !["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!["approved", "out", "overdue"].includes(pass.status)) {
    return NextResponse.json(
      { error: `QR code unavailable because pass status is ${pass.status}` },
      { status: 400 }
    );
  }

  const settings = await getGateSettings();
  const signed = signGateQrToken(
    pass.id,
    pass.qrSecret,
    settings.qrRotationSeconds
  );

  return NextResponse.json({
    ...signed,
    rotationSeconds: settings.qrRotationSeconds,
    passNumber: pass.passNumber,
    status: pass.status,
  });
}
