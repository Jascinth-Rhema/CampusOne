import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { db, gatePasses, gateLogs, geoFences, user } from "@/db";
import { and, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { createNotification, notifyRoles } from "@/lib/notifications";
import { isPointInsideAnyFence } from "@/lib/geofence";
import {
  getGateSettings,
  parsePassIdFromTokenOrNumber,
  runGatePassMaintenance,
  verifyGateQrToken,
} from "@/lib/gate-pass";

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.user.isActive) {
    return NextResponse.json({ error: "Account is inactive" }, { status: 403 });
  }
  if (!["SECURITY", "CAMPUS_ADMIN", "SUPER_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rl = checkRateLimit(
    `gate-scan:${session.user.id}:${getClientIp(req)}`,
    45,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many gate scan requests. Please wait a few seconds." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  await runGatePassMaintenance();

  const body = await req.json();
  const rawToken = String(body.token || "").trim();
  const direction = body.direction as "out" | "in";
  const lat = typeof body.lat === "number" ? body.lat : null;
  const lng = typeof body.lng === "number" ? body.lng : null;
  const accuracy = typeof body.accuracy === "number" ? body.accuracy : null;
  const manualOverride = Boolean(body.manualOverride);
  const overrideReason =
    typeof body.overrideReason === "string" ? body.overrideReason.trim() : "";

  if (!rawToken) {
    return NextResponse.json(
      { error: "QR token or pass number is required" },
      { status: 400 }
    );
  }
  if (direction !== "out" && direction !== "in") {
    return NextResponse.json(
      { error: 'Direction must be "out" or "in"' },
      { status: 400 }
    );
  }

  const parsedRef = parsePassIdFromTokenOrNumber(rawToken);
  const passRows = parsedRef.passId
    ? await db
        .select()
        .from(gatePasses)
        .where(eq(gatePasses.id, parsedRef.passId))
        .limit(1)
    : await db
        .select()
        .from(gatePasses)
        .where(eq(gatePasses.passNumber, parsedRef.passNumber!))
        .limit(1);

  const pass = passRows[0];
  if (!pass) {
    return NextResponse.json(
      { error: "Gate pass not found for scanned code" },
      { status: 404 }
    );
  }

  const writeGateLog = async (
    result: "allowed" | "rejected",
    rejectReason?: string
  ) => {
    await db.insert(gateLogs).values({
      id: crypto.randomUUID(),
      gatePassId: pass.id,
      passNumber: pass.passNumber,
      direction,
      scannedBy: session.user.id,
      scannedByName: session.user.name,
      scannerLat: lat,
      scannerLng: lng,
      scannerAccuracyM: accuracy,
      manualOverride,
      overrideReason: manualOverride ? overrideReason : null,
      result,
      rejectReason: rejectReason ?? null,
    });
  };

  // Helper for rejected response with requester card info
  const rejectScan = async (reason: string, statusCode = 400) => {
    await writeGateLog("rejected", reason);
    const { qrSecret: _omit, ...safePass } = pass;
    void _omit;
    return NextResponse.json(
      { error: reason, rejected: true, pass: safePass },
      { status: statusCode }
    );
  };

  // Inactive requester cannot use pass
  const reqUsers = await db
    .select({ isActive: user.isActive })
    .from(user)
    .where(eq(user.id, pass.requesterId))
    .limit(1);
  if (!reqUsers[0]?.isActive) {
    return rejectScan("Requester account is inactive", 403);
  }

  const settings = await getGateSettings();

  // GPS + Gate geo-fence verification (unless manual override with typed reason)
  if (manualOverride) {
    if (!overrideReason) {
      return NextResponse.json(
        { error: "Manual override requires a typed reason" },
        { status: 400 }
      );
    }
  } else {
    if (lat == null || lng == null || accuracy == null) {
      return rejectScan(
        "GPS location unavailable or denied. Enable GPS or use Manual Override with a reason.",
        400
      );
    }
    const maxAcc = settings.gpsMaxAccuracyM ?? 50;
    if (accuracy > maxAcc) {
      return rejectScan(
        `GPS accuracy too poor (${Math.round(accuracy)}m > ${maxAcc}m). Move to open sky or use Manual Override.`,
        400
      );
    }
    const gates = await db
      .select()
      .from(geoFences)
      .where(and(eq(geoFences.type, "gate"), eq(geoFences.isActive, true)));

    if (gates.length === 0) {
      return rejectScan(
        "No active gate geo-fence configured yet — Campus Admin must draw a gate fence at /gate-pass/zones (or use Manual Override).",
        403
      );
    }
    if (!isPointInsideAnyFence(lat, lng, gates)) {
      return rejectScan(
        "Scanner device is outside an active campus gate geo-fence.",
        403
      );
    }
  }

  // Verify rotating HMAC QR token (unless manual override using passNumber)
  if (rawToken.startsWith("GPQR.")) {
    const tokenCheck = verifyGateQrToken(
      rawToken,
      pass.id,
      pass.qrSecret,
      settings.qrRotationSeconds
    );
    if (!tokenCheck.valid) {
      return rejectScan(tokenCheck.reason || "Invalid rotating QR token", 400);
    }
  } else if (!manualOverride) {
    return rejectScan(
      "Rotating QR token required (screenshotted or static pass numbers require Manual Override with reason).",
      400
    );
  }

  const now = new Date();

  if (direction === "out") {
    // Idempotent duplicate exit guard
    if (
      (pass.status === "out" || pass.status === "overdue") &&
      pass.actualOutTime
    ) {
      const tStr = pass.actualOutTime.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      });
      return rejectScan(`Already scanned out at ${tStr}`, 409);
    }
    if (pass.status === "returned") {
      return rejectScan("Pass has already been used for exit and return", 409);
    }
    if (pass.status === "expired") {
      return rejectScan("Gate pass has expired", 400);
    }
    if (pass.status !== "approved") {
      return rejectScan(`Pass status is "${pass.status}", not approved`, 400);
    }

    // Time window: 15 min before outTimeRequested until 1 hour after it
    const windowStart = new Date(pass.outTimeRequested.getTime() - 15 * 60 * 1000);
    const windowEnd = new Date(pass.outTimeRequested.getTime() + 60 * 60 * 1000);
    if (now < windowStart) {
      return rejectScan(
        `Too early: exit opens 15 minutes before ${pass.outTimeRequested.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`,
        400
      );
    }
    if (now > windowEnd) {
      await db
        .update(gatePasses)
        .set({ status: "expired", updatedAt: now })
        .where(eq(gatePasses.id, pass.id));
      return rejectScan(
        "Pass expired (more than 1 hour past requested exit time)",
        400
      );
    }

    const [updated] = await db
      .update(gatePasses)
      .set({
        status: "out",
        actualOutTime: now,
        outScannedBy: session.user.id,
        updatedAt: now,
      })
      .where(eq(gatePasses.id, pass.id))
      .returning();

    await writeGateLog("allowed");

    await createNotification({
      userId: pass.requesterId,
      title: "Gate exit recorded",
      message: `Exit allowed at gate for pass ${pass.passNumber}.`,
      type: "info",
      link: `/gate-pass/${pass.id}`,
    });

    if (manualOverride) {
      await notifyRoles(["CAMPUS_ADMIN"], {
        title: "Security manual override used (EXIT)",
        message: `${session.user.name} used Manual Override for ${pass.passNumber}. Reason: ${overrideReason}`,
        type: "warning",
        link: `/gate-pass/${pass.id}`,
      });
    }

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: manualOverride ? "GATE_SCAN_MANUAL_OVERRIDE" : "GATE_SCAN_EXIT",
      module: "GATE_PASS",
      targetType: "gate_pass",
      targetId: pass.id,
      details: { passNumber: pass.passNumber, direction: "out", overrideReason },
    });

    const { qrSecret: _omit, ...safe } = updated;
    void _omit;
    return NextResponse.json({ allowed: true, direction: "out", pass: safe });
  }

  // direction === "in"
  if (pass.status === "returned" && pass.actualInTime) {
    const tStr = pass.actualInTime.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
    return rejectScan(`Already scanned in at ${tStr}`, 409);
  }
  if (pass.status !== "out" && pass.status !== "overdue") {
    return rejectScan(
      `Cannot mark returned when pass status is "${pass.status}"`,
      400
    );
  }

  const [updated] = await db
    .update(gatePasses)
    .set({
      status: "returned",
      actualInTime: now,
      inScannedBy: session.user.id,
      updatedAt: now,
    })
    .where(eq(gatePasses.id, pass.id))
    .returning();

  await writeGateLog("allowed");

  await createNotification({
    userId: pass.requesterId,
    title: "Campus return recorded",
    message: `Welcome back! Pass ${pass.passNumber} marked returned.`,
    type: "success",
    link: `/gate-pass/${pass.id}`,
  });

  if (manualOverride) {
    await notifyRoles(["CAMPUS_ADMIN"], {
      title: "Security manual override used (RETURN)",
      message: `${session.user.name} used Manual Override for ${pass.passNumber}. Reason: ${overrideReason}`,
      type: "warning",
      link: `/gate-pass/${pass.id}`,
    });
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: manualOverride ? "GATE_SCAN_MANUAL_OVERRIDE" : "GATE_SCAN_RETURN",
    module: "GATE_PASS",
    targetType: "gate_pass",
    targetId: pass.id,
    details: { passNumber: pass.passNumber, direction: "in", overrideReason },
  });

  const { qrSecret: _omit, ...safe } = updated;
  void _omit;
  return NextResponse.json({ allowed: true, direction: "in", pass: safe });
}
