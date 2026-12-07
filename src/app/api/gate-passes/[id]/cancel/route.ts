import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, gatePasses } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

export async function PATCH(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
    session.user.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      { error: "Only the requester can cancel this pass" },
      { status: 403 }
    );
  }

  if (pass.status !== "pending") {
    return NextResponse.json(
      { error: "Only pending gate pass requests can be cancelled" },
      { status: 400 }
    );
  }

  const [updated] = await db
    .update(gatePasses)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(gatePasses.id, id))
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "GATE_PASS_CANCELLED",
    module: "GATE_PASS",
    targetType: "gate_pass",
    targetId: id,
    details: { passNumber: pass.passNumber },
  });

  return NextResponse.json({ pass: updated });
}
