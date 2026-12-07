import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, gatePasses, latecomers, user } from "@/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  canUserApprovePass,
  notifyParentOnPassApproved,
  runGatePassMaintenance,
} from "@/lib/gate-pass";
import { createNotification, notifyRoles } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";

const APPROVER_ROLES = ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF"];

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!APPROVER_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await runGatePassMaintenance();

  const { searchParams } = new URL(req.url);
  const deptFilter = searchParams.get("department")?.trim() || "";
  const typeFilter = searchParams.get("type")?.trim() || "";
  const dateFilter = searchParams.get("date")?.trim() || "";

  const pendingRows = await db
    .select()
    .from(gatePasses)
    .where(eq(gatePasses.status, "pending"))
    .orderBy(desc(gatePasses.createdAt));

  // Fetch requester roles for approval chain routing
  const requesterIds = Array.from(new Set(pendingRows.map((p) => p.requesterId)));
  const roleMap = new Map<string, (typeof user.$inferSelect)["role"]>();
  if (requesterIds.length > 0) {
    const reqUsers = await db
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(inArray(user.id, requesterIds));
    for (const u of reqUsers) roleMap.set(u.id, u.role);
  }

  const eligible = pendingRows.filter((p) => {
    const rRole = roleMap.get(p.requesterId) ?? "STUDENT";
    if (!canUserApprovePass({ actor: session.user, pass: p, requesterRole: rRole })) {
      return false;
    }
    if (
      deptFilter &&
      deptFilter !== "ALL" &&
      (p.departmentName ?? "").toLowerCase() !== deptFilter.toLowerCase()
    ) {
      return false;
    }
    if (typeFilter && typeFilter !== "ALL" && p.passType !== typeFilter) {
      return false;
    }
    if (dateFilter && p.outTimeRequested.toISOString().slice(0, 10) !== dateFilter) {
      return false;
    }
    return true;
  });

  // Pin emergency & medical passes to the top
  const priorityWeight = (t: string) =>
    t === "emergency" ? 2 : t === "medical" ? 1 : 0;
  eligible.sort((a, b) => {
    const wDiff = priorityWeight(b.passType) - priorityWeight(a.passType);
    if (wDiff !== 0) return wDiff;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  // Attach requester latecomer & past pass history counts
  const enriched = await Promise.all(
    eligible.map(async (p) => {
      const [{ pastPassCount }] = await db
        .select({ pastPassCount: sql<number>`count(*)::int` })
        .from(gatePasses)
        .where(eq(gatePasses.requesterId, p.requesterId));

      let latecomerCount = 0;
      if (p.rollNumber) {
        const [{ lateCnt }] = await db
          .select({ lateCnt: sql<number>`count(*)::int` })
          .from(latecomers)
          .where(eq(latecomers.rollNumber, p.rollNumber));
        latecomerCount = lateCnt ?? 0;
      }

      const { qrSecret: _omit, ...safe } = p;
      void _omit;
      return {
        ...safe,
        pastPassCount: Math.max(0, (pastPassCount ?? 1) - 1),
        latecomerCount,
      };
    })
  );

  return NextResponse.json({ approvals: enriched });
}

// Bulk approve non-emergency passes
export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!APPROVER_ROLES.includes(session.user.role) || !session.user.isActive) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const ids = Array.isArray(body.ids) ? (body.ids as string[]) : [];
  if (ids.length === 0) {
    return NextResponse.json({ error: "No pass IDs provided" }, { status: 400 });
  }

  const targets = await db
    .select()
    .from(gatePasses)
    .where(and(inArray(gatePasses.id, ids), eq(gatePasses.status, "pending")));

  const approvedNumbers: string[] = [];
  const skippedEmergency: string[] = [];

  for (const p of targets) {
    if (p.passType === "emergency") {
      skippedEmergency.push(p.passNumber);
      continue;
    }
    const rUsers = await db
      .select({ role: user.role })
      .from(user)
      .where(eq(user.id, p.requesterId))
      .limit(1);
    const rRole = rUsers[0]?.role ?? "STUDENT";
    if (!canUserApprovePass({ actor: session.user, pass: p, requesterRole: rRole })) {
      continue;
    }

    await db
      .update(gatePasses)
      .set({
        status: "approved",
        approverId: session.user.id,
        approverName: session.user.name,
        approvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(gatePasses.id, p.id));

    approvedNumbers.push(p.passNumber);

    await createNotification({
      userId: p.requesterId,
      title: "Gate pass approved",
      message: `Gate pass ${p.passNumber} was approved by ${session.user.name}.`,
      type: "success",
      link: `/gate-pass/${p.id}`,
    });

    if (p.requesterType === "student") {
      await notifyParentOnPassApproved({
        studentName: p.requesterName,
        passNumber: p.passNumber,
        parentContact: p.parentContact,
        outTimeRequested: p.outTimeRequested,
      });
    }
  }

  if (approvedNumbers.length > 0) {
    await notifyRoles(["SECURITY"], {
      title: "Bulk gate passes approved",
      message: `${approvedNumbers.length} gate pass(es) approved by ${session.user.name}.`,
      type: "info",
      link: "/gate-pass/scan",
    });

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "GATE_PASS_BULK_APPROVED",
      module: "GATE_PASS",
      details: { approvedNumbers, skippedEmergency },
    });
  }

  return NextResponse.json({
    approvedCount: approvedNumbers.length,
    approvedNumbers,
    skippedEmergency,
  });
}
