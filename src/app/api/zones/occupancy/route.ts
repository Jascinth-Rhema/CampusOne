import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, campusZones, gatePasses, geoFences, locationPings } from "@/db";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getZoneCrowdStatus } from "@/lib/geofence";
import { getGateSettings, runGatePassMaintenance } from "@/lib/gate-pass";

export async function buildOccupancySnapshot() {
  await runGatePassMaintenance();

  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);

  const [zones, fences, settings, pingCounts, outAndOverdue] = await Promise.all([
    db.select().from(campusZones).where(eq(campusZones.isActive, true)),
    db.select().from(geoFences).where(eq(geoFences.isActive, true)),
    getGateSettings(),
    db
      .select({
        zoneId: locationPings.zoneId,
        distinctUsers: sql<number>`count(distinct ${locationPings.userHash})::int`,
      })
      .from(locationPings)
      .where(gte(locationPings.createdAt, fiveMinAgo))
      .groupBy(locationPings.zoneId),
    db
      .select()
      .from(gatePasses)
      .where(inArray(gatePasses.status, ["out", "overdue"]))
      .orderBy(desc(gatePasses.actualOutTime)),
  ]);

  const countMap = new Map<string, number>();
  for (const row of pingCounts) {
    if (row.zoneId) countMap.set(row.zoneId, row.distinctUsers ?? 0);
  }

  // Aggregate counts ONLY — zero individual user coords or IDs exposed
  const zoneStats = zones
    .map((z) => {
      const count = countMap.get(z.id) ?? 0;
      const crowd = getZoneCrowdStatus(
        count,
        z.capacity,
        z.amberThresholdPct,
        z.redThresholdPct
      );
      return {
        id: z.id,
        name: z.name,
        polygon: z.polygon,
        capacity: z.capacity,
        amberThresholdPct: z.amberThresholdPct,
        redThresholdPct: z.redThresholdPct,
        count,
        pctFull: crowd.pctFull,
        level: crowd.level,
        label: crowd.label,
        color: crowd.color,
      };
    })
    .sort((a, b) => b.pctFull - a.pctFull);

  const overdueList = outAndOverdue
    .filter((p) => p.status === "overdue")
    .map(({ qrSecret: _omit, ...safe }) => {
      void _omit;
      return safe;
    });

  return {
    channel: "zones:occupancy",
    timestamp: new Date().toISOString(),
    settings: {
      campusCenterLat: settings.campusCenterLat,
      campusCenterLng: settings.campusCenterLng,
      defaultZoom: settings.defaultZoom,
    },
    fences,
    zones: zoneStats,
    currentlyOutCount: outAndOverdue.length,
    overdueCount: overdueList.length,
    overduePasses: overdueList,
  };
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"].includes(session.user.role)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const wantStream =
    searchParams.get("stream") === "1" ||
    req.headers.get("accept")?.includes("text/event-stream");

  if (!wantStream) {
    const snapshot = await buildOccupancySnapshot();
    return NextResponse.json(snapshot);
  }

  // Real-time Server-Sent Events stream (fallback polling every 20s also available on client)
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const push = async () => {
        try {
          const snap = await buildOccupancySnapshot();
          controller.enqueue(
            encoder.encode(`event: zones:occupancy\ndata: ${JSON.stringify(snap)}\n\n`)
          );
        } catch {
          // ignore transient db errors on tick
        }
      };

      await push();
      timer = setInterval(push, 8000);
    },
    cancel() {
      if (timer) clearInterval(timer);
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
