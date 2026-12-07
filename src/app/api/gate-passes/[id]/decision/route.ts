import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, gatePasses } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { createNotification, notifyRoles } from "@/lib/notifications";
import {
  canUserApprovePass,
  getRequesterRole,
  notifyParentOnPassApproved,
} from "@/lib/gate-pass";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.user.isActive) {
    return NextResponse.json({ error: "Inactive user" }, { status: 403 });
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

  if (pass.status !== "pending") {
    return NextResponse.json(
      { error: `Gate pass is already ${pass.status}` },
      { status: 400 }
    );
  }

  const requesterRole = await getRequesterRole(pass.requesterId);
  if (!canUserApprovePass({ actor: session.user, pass, requesterRole })) {
    return NextResponse.json(
      { error: "You are not authorized to decide this gate pass" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const decision = (body.decision || body.action) as "approve" | "decline";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (decision === "decline") {
    if (!reason) {
      return NextResponse.json(
        { error: "A reason is required when declining a gate pass" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(gatePasses)
      .set({
        status: "declined",
        approverId: session.user.id,
        approverName: session.user.name,
        decisionReason: reason,
        updatedAt: new Date(),
      })
      .where(eq(gatePasses.id, id))
      .returning();

    await createNotification({
      userId: pass.requesterId,
      title: "Gate pass declined",
      message: `Gate pass ${pass.passNumber} was declined by ${session.user.name}. Reason: ${reason}`,
      type: "error",
      link: `/gate-pass/${id}`,
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "GATE_PASS_DECLINED",
      module: "GATE_PASS",
      targetType: "gate_pass",
      targetId: id,
      details: { passNumber: pass.passNumber, reason },
    });

    return NextResponse.json({ pass: updated });
  }

  if (decision === "approve") {
    const [updated] = await db
      .update(gatePasses)
      .set({
        status: "approved",
        approverId: session.user.id,
        approverName: session.user.name,
        decisionReason: reason || null,
        approvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(gatePasses.id, id))
      .returning();

    await createNotification({
      userId: pass.requesterId,
      title: "Gate pass approved",
      message: `Gate pass ${pass.passNumber} is approved! Open your pass to display the rotating QR at the gate.`,
      type: "success",
      link: `/gate-pass/${id}`,
    });

    if (pass.requesterType === "student") {
      await notifyParentOnPassApproved({
        studentName: pass.requesterName,
        passNumber: pass.passNumber,
        parentContact: pass.parentContact,
        outTimeRequested: pass.outTimeRequested,
      });
    }

    await notifyRoles(["SECURITY"], {
      title: "Gate pass approved",
      message: `${pass.requesterName} (${pass.passNumber}) approved for exit.`,
      type: "info",
      link: "/gate-pass/scan",
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "GATE_PASS_APPROVED",
      module: "GATE_PASS",
      targetType: "gate_pass",
      targetId: id,
      details: { passNumber: pass.passNumber },
    });

    return NextResponse.json({ pass: updated });
  }

  return NextResponse.json({ error: "Invalid decision" }, { status: 400 });
}
