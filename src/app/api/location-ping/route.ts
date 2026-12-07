import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, campusZones, locationPings, user } from "@/db";
import { and, eq, gte, sql } from "drizzle-orm";
import {
  findZoneForPoint,
  getZoneCrowdStatus,
  hashUserId,
} from "@/lib/geofence";
import { getGateSettings, runGatePassMaintenance } from "@/lib/gate-pass";
import { notifyRoles } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.user.isActive) {
    return NextResponse.json({ error: "Account inactive" }, { status: 403 });
  }

  await runGatePassMaintenance();

  const body = await req.json();

  // Explicit opt-in / opt-out consent handling
  if (typeof body.consent === "boolean") {
    const uHash = hashUserId(session.user.id);
    await db
      .update(user)
      .set({ locationConsent: body.consent, updatedAt: new Date() })
      .where(eq(user.id, session.user.id));

    if (!body.consent) {
      await db.delete(locationPings).where(eq(locationPings.userHash, uHash));
    }

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: body.consent
        ? "LOCATION_CONSENT_OPTED_IN"
        : "LOCATION_CONSENT_OPTED_OUT",
      module: "GATE_PASS",
    });

    return NextResponse.json({ locationConsent: body.consent });
  }

  if (!session.user.locationConsent) {
    return NextResponse.json(
      { error: "Location consent is required before sending pings" },
      { status: 403 }
    );
  }

  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const accuracy = Number(body.accuracy);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(accuracy)
  ) {
    return NextResponse.json(
      { error: "Valid lat, lng, and accuracy are required" },
      { status: 400 }
    );
  }

  const settings = await getGateSettings();
  const maxAcc = settings.gpsMaxAccuracyM ?? 50;
  if (accuracy > maxAcc) {
    return NextResponse.json(
      {
        error: `GPS accuracy (${Math.round(accuracy)}m) exceeds ${maxAcc}m limit. Please move to open sky.`,
      },
      { status: 400 }
    );
  }

  const activeZones = await db
    .select()
    .from(campusZones)
    .where(eq(campusZones.isActive, true));

  const matchedZone = findZoneForPoint(lat, lng, activeZones);
  const uHash = hashUserId(session.user.id);

  await db.insert(locationPings).values({
    id: crypto.randomUUID(),
    userHash: uHash,
    zoneId: matchedZone?.id ?? null,
    lat,
    lng,
    accuracyM: accuracy,
  });

  // Check if zone turned RED (crowded) in last 5 minutes
  let zoneStatus: ReturnType<typeof getZoneCrowdStatus> | null = null;
  if (matchedZone) {
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    const [{ distinctCount }] = await db
      .select({
        distinctCount: sql<number>`count(distinct ${locationPings.userHash})::int`,
      })
      .from(locationPings)
      .where(
        and(
          eq(locationPings.zoneId, matchedZone.id),
          gte(locationPings.createdAt, fiveMinAgo)
        )
      );
    const count = distinctCount ?? 0;
    zoneStatus = getZoneCrowdStatus(
      count,
      matchedZone.capacity,
      matchedZone.amberThresholdPct,
      matchedZone.redThresholdPct
    );
    if (zoneStatus.level === "red") {
      await notifyRoles(["SECURITY", "CAMPUS_ADMIN"], {
        title: `Zone crowded: ${matchedZone.name}`,
        message: `${matchedZone.name} reached ${count}/${matchedZone.capacity} (${zoneStatus.pctFull}% full).`,
        type: "error",
        link: "/gate-pass/map",
      });
    }
  }

  return NextResponse.json({
    recorded: true,
    zoneId: matchedZone?.id ?? null,
    zoneName: matchedZone?.name ?? null,
    zoneStatus,
  });
}
