import crypto from "node:crypto";
import {
  db,
  gatePasses,
  gateSettings,
  locationPings,
  latecomers,
  user,
  type GatePassType,
  type UserRole,
} from "@/db";
import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import {
  createNotification,
  notifyDepartmentHod,
  notifyRoles,
} from "@/lib/notifications";
import { getCampusSettings } from "@/lib/session";
import { logAudit } from "@/lib/audit";

// ---------------------------------------------------------------------------
// SMS Provider Interface + Stub
// ---------------------------------------------------------------------------

export interface SmsMessagePayload {
  to: string;
  body: string;
}

export interface SmsProvider {
  send(payload: SmsMessagePayload): Promise<{ sent: boolean; provider: string }>;
}

class StubSmsProvider implements SmsProvider {
  async send(payload: SmsMessagePayload) {
    console.info(`[SMS-STUB] To=${payload.to} | ${payload.body}`);
    return { sent: true, provider: "stub" };
  }
}

export const smsProvider: SmsProvider = new StubSmsProvider();

export async function notifyParentOnPassApproved(input: {
  studentName: string;
  passNumber: string;
  parentContact: string | null | undefined;
  outTimeRequested: Date;
}) {
  if (!input.parentContact?.trim()) return;
  await smsProvider.send({
    to: input.parentContact.trim(),
    body: `CampusOne: Gate pass ${input.passNumber} for ${input.studentName} has been approved for exit around ${input.outTimeRequested.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}.`,
  });
}

// ---------------------------------------------------------------------------
// Gate Settings Helper
// ---------------------------------------------------------------------------

export async function getGateSettings() {
  const rows = await db
    .select()
    .from(gateSettings)
    .where(eq(gateSettings.id, "default"))
    .limit(1);

  if (rows[0]) return rows[0];

  const [created] = await db
    .insert(gateSettings)
    .values({
      id: "default",
      gateOpenTime: "06:00",
      gateCloseTime: "22:00",
      maxPassDurationHours: 12,
      gpsMaxAccuracyM: 50,
      qrRotationSeconds: 30,
      campusCenterLat: null,
      campusCenterLng: null,
      defaultZoom: 16,
    })
    .onConflictDoNothing()
    .returning();

  if (created) return created;

  const fallback = await db
    .select()
    .from(gateSettings)
    .where(eq(gateSettings.id, "default"))
    .limit(1);
  return fallback[0];
}

// ---------------------------------------------------------------------------
// Rotating HMAC QR Tokens
// ---------------------------------------------------------------------------

export function signGateQrToken(
  passId: string,
  qrSecret: string,
  rotationSeconds = 30,
  nowMs = Date.now()
): { token: string; slot: number; expiresInSeconds: number; expiresAt: number } {
  const stepMs = Math.max(5, rotationSeconds) * 1000;
  const slot = Math.floor(nowMs / stepMs);
  const expiresAt = (slot + 1) * stepMs;
  const expiresInSeconds = Math.max(1, Math.ceil((expiresAt - nowMs) / 1000));
  const master =
    process.env.QR_SIGNING_SECRET ||
    process.env.BETTER_AUTH_SECRET ||
    "campusone-qr-master";
  const sig = crypto
    .createHmac("sha256", `${qrSecret}:${master}`)
    .update(`${passId}:${slot}`)
    .digest("hex")
    .slice(0, 20);
  return {
    token: `GPQR.${passId}.${slot}.${sig}`,
    slot,
    expiresInSeconds,
    expiresAt,
  };
}

export function verifyGateQrToken(
  token: string,
  passId: string,
  qrSecret: string,
  rotationSeconds = 30,
  nowMs = Date.now()
): { valid: boolean; reason?: string } {
  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 4 || parts[0] !== "GPQR") {
    return { valid: false, reason: "Invalid or malformed QR token format" };
  }
  const [, tokenPassId, slotStr, sig] = parts;
  if (tokenPassId !== passId) {
    return { valid: false, reason: "QR token does not match pass" };
  }
  const slot = Number(slotStr);
  if (!Number.isInteger(slot)) {
    return { valid: false, reason: "Invalid QR token timestamp slot" };
  }

  const stepMs = Math.max(5, rotationSeconds) * 1000;
  const currentSlot = Math.floor(nowMs / stepMs);
  // Allow current slot or 1 previous slot (for scan right across rotation boundary)
  if (slot < currentSlot - 1 || slot > currentSlot + 1) {
    return {
      valid: false,
      reason: "QR code expired (screenshots are rejected — refresh live pass)",
    };
  }

  const master =
    process.env.QR_SIGNING_SECRET ||
    process.env.BETTER_AUTH_SECRET ||
    "campusone-qr-master";
  const expected = crypto
    .createHmac("sha256", `${qrSecret}:${master}`)
    .update(`${passId}:${slot}`)
    .digest("hex")
    .slice(0, 20);

  if (
    sig.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  ) {
    return { valid: false, reason: "Invalid QR signature (spoofed token)" };
  }

  return { valid: true };
}

export function parsePassIdFromTokenOrNumber(raw: string): {
  passId?: string;
  passNumber?: string;
} {
  const t = raw.trim();
  if (t.startsWith("GPQR.")) {
    const parts = t.split(".");
    if (parts.length === 4) return { passId: parts[1] };
  }
  if (/^GP-\d{4}-/i.test(t)) {
    return { passNumber: t.toUpperCase() };
  }
  return { passId: t };
}

// ---------------------------------------------------------------------------
// Pass Number Generation
// ---------------------------------------------------------------------------

export async function generateNextPassNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(gatePasses);
  const seq = (count ?? 0) + 1;
  const suffix = crypto.randomBytes(1).toString("hex").toUpperCase();
  return `GP-${year}-${String(seq).padStart(5, "0")}${suffix}`;
}

// ---------------------------------------------------------------------------
// Approval Chain Authorization
// Student -> Class Advisor (FACULTY_STAFF) or HOD
// Staff -> HOD
// HOD -> Campus Administrator
// Super Admin -> Everything
// ---------------------------------------------------------------------------

export async function getRequesterRole(requesterId: string): Promise<UserRole> {
  const rows = await db
    .select({ role: user.role })
    .from(user)
    .where(eq(user.id, requesterId))
    .limit(1);
  return rows[0]?.role ?? "STUDENT";
}

export function canUserApprovePass(input: {
  actor: { id: string; role: UserRole; departmentName?: string | null };
  pass: {
    requesterId: string;
    requesterType: "student" | "staff";
    departmentName: string | null;
  };
  requesterRole: UserRole;
}): boolean {
  const { actor, pass, requesterRole } = input;
  if (actor.role === "SUPER_ADMIN") return true;
  if (pass.requesterId === actor.id) return false;

  const actorDept = actor.departmentName?.trim().toLowerCase() ?? "";
  const passDept = pass.departmentName?.trim().toLowerCase() ?? "";
  const sameDept = !actorDept || !passDept || actorDept === passDept;

  if (requesterRole === "STUDENT" || pass.requesterType === "student") {
    return (
      (actor.role === "FACULTY_STAFF" && sameDept) ||
      (actor.role === "HOD" && sameDept)
    );
  }
  if (requesterRole === "HOD") {
    return actor.role === "CAMPUS_ADMIN";
  }
  // Other staff roles (FACULTY_STAFF, SECURITY, MAINTENANCE, EVENT_COORDINATOR)
  return (
    (actor.role === "HOD" && sameDept) ||
    (actor.role === "CAMPUS_ADMIN" && !passDept)
  );
}

// ---------------------------------------------------------------------------
// Background Maintenance Jobs (Expire passes, Overdue alerts, Prune >24h pings)
// ---------------------------------------------------------------------------

let lastMaintenanceAt = 0;

export async function runGatePassMaintenance(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastMaintenanceAt < 30_000) {
    return { skipped: true, expiredCount: 0, overdueCount: 0, prunedPings: 0 };
  }
  lastMaintenanceAt = nowMs;

  const now = new Date(nowMs);
  const oneHourAgo = new Date(nowMs - 60 * 60 * 1000);
  const twentyFourHoursAgo = new Date(nowMs - 24 * 60 * 60 * 1000);

  // 1. Mark approved passes whose outTimeRequested + 1 hour has elapsed as expired
  const expirable = await db
    .select()
    .from(gatePasses)
    .where(
      and(
        eq(gatePasses.status, "approved"),
        lt(gatePasses.outTimeRequested, oneHourAgo)
      )
    );

  for (const p of expirable) {
    await db
      .update(gatePasses)
      .set({
        status: "expired",
        expiredNotifiedAt: now,
        updatedAt: now,
      })
      .where(eq(gatePasses.id, p.id));

    await createNotification({
      userId: p.requesterId,
      title: "Gate pass expired",
      message: `Gate pass ${p.passNumber} expired because it was not used within 1 hour of the requested exit time.`,
      type: "warning",
      link: `/gate-pass/${p.id}`,
    });
  }

  // 2. Mark 'out' passes past expectedReturnTime as 'overdue' & send notifications
  const overdueCandidates = await db
    .select()
    .from(gatePasses)
    .where(
      and(
        eq(gatePasses.status, "out"),
        lt(gatePasses.expectedReturnTime, now)
      )
    );

  const campusSettings = await getCampusSettings();

  for (const p of overdueCandidates) {
    await db
      .update(gatePasses)
      .set({
        status: "overdue",
        overdueNotifiedAt: now,
        updatedAt: now,
      })
      .where(eq(gatePasses.id, p.id));

    await createNotification({
      userId: p.requesterId,
      title: "Gate pass overdue",
      message: `Your gate pass ${p.passNumber} is overdue! Expected return has passed. Return to campus immediately.`,
      type: "error",
      link: `/gate-pass/${p.id}`,
    });

    if (p.approverId) {
      await createNotification({
        userId: p.approverId,
        title: "Approved gate pass overdue",
        message: `${p.requesterName} (${p.passNumber}) has not returned by expected time.`,
        type: "warning",
        link: `/gate-pass/${p.id}`,
      });
    }

    if (p.departmentName) {
      await notifyDepartmentHod(p.departmentName, {
        title: "Department gate pass overdue",
        message: `${p.requesterName} (${p.passNumber}) is overdue on gate pass.`,
        type: "warning",
        link: `/gate-pass/${p.id}`,
      });
    }

    await notifyRoles(["SECURITY"], {
      title: "Overdue gate pass alert",
      message: `${p.requesterName} (${p.passNumber}) is overdue to return.`,
      type: "error",
      link: "/gate-pass/scan",
    });

    // Students also count toward repeated-offender threshold used by Latecomer module
    if (p.requesterType === "student" && p.rollNumber && p.departmentName) {
      const windowDays = campusSettings.lateThresholdDays ?? 30;
      const threshold = campusSettings.lateThresholdCount ?? 3;
      const cutoffDate = new Date(nowMs - windowDays * 86400 * 1000);
      const cutoffDateStr = cutoffDate.toISOString().slice(0, 10);

      const [{ lateCnt }] = await db
        .select({ lateCnt: sql<number>`count(*)::int` })
        .from(latecomers)
        .where(
          and(
            eq(latecomers.rollNumber, p.rollNumber),
            gte(latecomers.date, cutoffDateStr)
          )
        );
      const [{ overdueCnt }] = await db
        .select({ overdueCnt: sql<number>`count(*)::int` })
        .from(gatePasses)
        .where(
          and(
            eq(gatePasses.requesterId, p.requesterId),
            inArray(gatePasses.status, ["overdue"]),
            gte(gatePasses.createdAt, cutoffDate)
          )
        );

      const combined = (lateCnt ?? 0) + (overdueCnt ?? 0);
      if (combined >= threshold) {
        await notifyDepartmentHod(p.departmentName, {
          title: "Repeated offender alert (Late + Overdue)",
          message: `${p.requesterName} (${p.rollNumber}) reached ${combined} late/overdue incidents in the last ${windowDays} days.`,
          type: "error",
          link: "/gate-pass/reports",
        });
      }
    }

    await logAudit({
      actorId: null,
      actorName: "System Scheduler",
      action: "GATE_PASS_OVERDUE",
      module: "GATE_PASS",
      targetType: "gate_pass",
      targetId: p.id,
      details: { passNumber: p.passNumber },
    });
  }

  // 3. Delete LocationPings older than 24 hours
  await db
    .delete(locationPings)
    .where(lt(locationPings.createdAt, twentyFourHoursAgo));

  void isNull;

  return {
    skipped: false,
    expiredCount: expirable.length,
    overdueCount: overdueCandidates.length,
    prunedPings: 1,
  };
}

export const PASS_TYPE_LABELS: Record<GatePassType, string> = {
  early_leave: "Early Leave",
  medical: "Medical",
  official_duty: "Official Duty",
  personal: "Personal",
  emergency: "Emergency",
};
