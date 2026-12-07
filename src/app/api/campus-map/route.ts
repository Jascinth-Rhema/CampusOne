import { NextResponse } from "next/server";
import { getServerSession, getCampusSettings } from "@/lib/session";
import {
  db,
  campusBlocks,
  campusZones,
  classrooms,
  complaints,
  eventRegistrations,
  events,
  gatePasses,
  hallBookings,
  halls,
  locationPings,
  timetables,
} from "@/db";
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  DEFAULT_CAMPUS_BLOCKS,
  matchBlockName,
  parseFloorNumber,
  resolveCrowdLevel,
  type CampusBlockConfigEntry,
  type CampusMapBlockData,
  type CampusMapComplaintPin,
  type CampusMapEventItem,
  type CampusMapFloor,
  type CampusMapHallBookingItem,
  type CampusMapSnapshot,
} from "@/lib/campus-map";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function getNowParts(timeZone: string) {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(now);
  const day =
    DAYS.find((d) => weekdayShort.toLowerCase().startsWith(d.toLowerCase())) ??
    "Mon";
  return { date, time, day };
}

function normalizeRoomKey(val: string) {
  return val.trim().toLowerCase().replace(/\s+/g, " ");
}

function roomMatchesSlot(
  room: { blockName: string; roomNumberOrName: string },
  slotRoom: string
) {
  const s = normalizeRoomKey(slotRoom);
  const r = normalizeRoomKey(room.roomNumberOrName);
  const b = normalizeRoomKey(room.blockName);
  return (
    s === r ||
    s === `${b} ${r}` ||
    s === `${b}-${r}` ||
    s === `${b}:${r}`
  );
}

/**
 * Ensures all SDNB Vaishnav College aerial landmarks and preserved app blocks exist.
 * Upgrades legacy 7-block coordinates once when `aided-block` is first added,
 * without overwriting subsequent manual layout adjustments by Campus Admin.
 */
export async function ensureCampusBlocksInitialized() {
  const existing = await db.select().from(campusBlocks);
  const existingIds = new Set(existing.map((r) => r.id));

  await db
    .insert(campusBlocks)
    .values(
      DEFAULT_CAMPUS_BLOCKS.map((b) => ({
        id: b.id,
        name: b.name,
        shortCode: b.shortCode,
        landmarkCode: b.landmarkCode,
        buildingKind: b.buildingKind,
        mappedToBuildingId: b.mappedToBuildingId,
        isLandmark: b.isLandmark,
        colorHex: b.colorHex,
        floorsCount: b.floorsCount,
        capacity: b.capacity,
        posX: b.posX,
        posZ: b.posZ,
      }))
    )
    .onConflictDoNothing();

  // One-time aerial position + link upgrade for the 7 legacy blocks when new landmarks first appear
  if (!existingIds.has("aided-block") && existingIds.size > 0) {
    const legacyAlignIds = [
      "it-block",
      "garden-block",
      "canteen",
      "golden-jubilee-block",
      "hostel",
      "day-block",
      "evening-block",
    ];
    for (const id of legacyAlignIds) {
      if (!existingIds.has(id)) continue;
      const spec = DEFAULT_CAMPUS_BLOCKS.find((s) => s.id === id);
      if (!spec) continue;
      await db
        .update(campusBlocks)
        .set({
          name: spec.name,
          landmarkCode: spec.landmarkCode,
          buildingKind: spec.buildingKind,
          mappedToBuildingId: spec.mappedToBuildingId,
          isLandmark: spec.isLandmark,
          posX: spec.posX,
          posZ: spec.posZ,
          floorsCount:
            id === "garden-block" || id === "canteen"
              ? spec.floorsCount
              : existing.find((e) => e.id === id)?.floorsCount ?? spec.floorsCount,
        })
        .where(eq(campusBlocks.id, id));
    }
  }
}

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureCampusBlocksInitialized();

  const settings = await getCampusSettings();
  const nowParts = getNowParts(settings?.timeZone || "Asia/Kolkata");
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
  const role = session.user.role;
  const readOnlyStudent = role === "STUDENT";
  const canEdit = role === "CAMPUS_ADMIN" || role === "SUPER_ADMIN";

  const [
    blockRows,
    zoneRows,
    pingRows,
    classroomRows,
    timetableRows,
    hallRows,
    bookingRows,
    eventRows,
    presentRegRows,
    outPassesCountRows,
    openComplaintRows,
  ] = await Promise.all([
    db.select().from(campusBlocks),
    db.select().from(campusZones).where(eq(campusZones.isActive, true)),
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
      .from(classrooms)
      .orderBy(asc(classrooms.floor), asc(classrooms.roomNumberOrName)),
    db.select().from(timetables).where(eq(timetables.day, nowParts.day)),
    db.select().from(halls),
    db
      .select()
      .from(hallBookings)
      .where(
        and(
          eq(hallBookings.date, nowParts.date),
          eq(hallBookings.status, "APPROVED")
        )
      ),
    db
      .select()
      .from(events)
      .where(and(eq(events.date, nowParts.date), eq(events.status, "APPROVED"))),
    db
      .select({ eventId: eventRegistrations.eventId })
      .from(eventRegistrations)
      .where(eq(eventRegistrations.attendanceStatus, "PRESENT")),
    readOnlyStudent
      ? Promise.resolve([])
      : db
          .select({ c: sql<number>`count(*)::int` })
          .from(gatePasses)
          .where(
            and(
              inArray(gatePasses.status, ["out", "overdue"]),
              eq(gatePasses.requesterType, "student")
            )
          ),
    readOnlyStudent
      ? Promise.resolve([])
      : db
          .select()
          .from(complaints)
          .where(
            inArray(complaints.status, [
              "SUBMITTED",
              "ASSIGNED",
              "IN_PROGRESS",
              "REOPENED",
            ])
          ),
  ]);

  const pingMap = new Map<string, number>();
  for (const p of pingRows) {
    if (p.zoneId) pingMap.set(p.zoneId, p.distinctUsers ?? 0);
  }

  const eventPresentMap = new Map<string, number>();
  for (const r of presentRegRows) {
    eventPresentMap.set(r.eventId, (eventPresentMap.get(r.eventId) ?? 0) + 1);
  }

  const orderIdx = new Map(DEFAULT_CAMPUS_BLOCKS.map((b, i) => [b.id, i]));
  const sortedConfigs: CampusBlockConfigEntry[] = [...blockRows]
    .sort((a, b) => (orderIdx.get(a.id) ?? 99) - (orderIdx.get(b.id) ?? 99))
    .map((b) => ({
      id: b.id,
      name: b.name,
      shortCode: b.shortCode,
      landmarkCode: b.landmarkCode ?? null,
      buildingKind: b.buildingKind ?? "academic",
      mappedToBuildingId: b.mappedToBuildingId ?? null,
      isLandmark: Boolean(b.isLandmark),
      colorHex: b.colorHex,
      floorsCount: b.floorsCount,
      capacity: b.capacity,
      posX: b.posX,
      posZ: b.posZ,
    }));

  // Map each visible physical/unlinked building to the data blocks linked into it
  const validBuildingIds = new Set(
    sortedConfigs
      .filter((b) => !b.mappedToBuildingId)
      .map((b) => b.id)
  );

  const visibleBuildings = sortedConfigs.filter(
    (b) => !b.mappedToBuildingId || !validBuildingIds.has(b.mappedToBuildingId)
  );

  const defaultAmber = zoneRows[0]?.amberThresholdPct ?? 60;
  const defaultRed = zoneRows[0]?.redThresholdPct ?? 85;

  const matchesTargetOrAlias = (
    rawText: string | null | undefined,
    target: CampusBlockConfigEntry,
    aliases: CampusBlockConfigEntry[]
  ) => {
    if (matchBlockName(rawText, target)) return true;
    return aliases.some((al) => matchBlockName(rawText, al));
  };

  const builtBlocks: CampusMapBlockData[] = visibleBuildings.map((b) => {
    const linkedAliases = sortedConfigs.filter(
      (other) => other.mappedToBuildingId === b.id
    );

    const matchedZones = zoneRows.filter((z) =>
      matchesTargetOrAlias(z.name, b, linkedAliases)
    );
    const primaryZone = matchedZones[0];
    const amberPct = primaryZone?.amberThresholdPct ?? defaultAmber;
    const redPct = primaryZone?.redThresholdPct ?? defaultRed;
    const zonePingCount = matchedZones.reduce(
      (s, z) => s + (pingMap.get(z.id) ?? 0),
      0
    );

    const blockRooms = classroomRows.filter((r) =>
      matchesTargetOrAlias(r.blockName, b, linkedAliases)
    );
    const blockHalls = hallRows.filter(
      (h) =>
        matchesTargetOrAlias(h.block, b, linkedAliases) ||
        matchesTargetOrAlias(h.hallName, b, linkedAliases)
    );
    const blockHallIds = new Set(blockHalls.map((h) => h.id));

    const blockBookingsToday = bookingRows.filter(
      (bk) =>
        blockHallIds.has(bk.hallId) ||
        matchesTargetOrAlias(bk.hallName, b, linkedAliases)
    );
    const activeBookingsNow = blockBookingsToday.filter(
      (bk) => bk.startTime <= nowParts.time && bk.endTime > nowParts.time
    );

    const blockEventsToday: CampusMapEventItem[] = eventRows
      .filter(
        (ev) =>
          (ev.hallId && blockHallIds.has(ev.hallId)) ||
          matchesTargetOrAlias(ev.hallName, b, linkedAliases) ||
          matchesTargetOrAlias(ev.department, b, linkedAliases)
      )
      .map((ev) => ({
        id: ev.id,
        title: ev.title,
        date: ev.date,
        startTime: ev.startTime,
        endTime: ev.endTime,
        hallName: ev.hallName,
        status: ev.status,
        presentCount: eventPresentMap.get(ev.id) ?? 0,
      }));

    const liveEventAttendance = blockEventsToday
      .filter((ev) => ev.startTime <= nowParts.time && ev.endTime > nowParts.time)
      .reduce((s, ev) => s + ev.presentCount, 0);

    const floorsCount = Math.max(1, Math.min(15, b.floorsCount));

    const floors: CampusMapFloor[] = [];
    for (let fl = 1; fl <= floorsCount; fl++) {
      const floorRawRooms = blockRooms.filter(
        (r) => parseFloorNumber(r.floor, floorsCount) === fl
      );

      const mappedRooms = readOnlyStudent
        ? []
        : floorRawRooms.map((room) => {
            const todaySlots = timetableRows.filter((s) =>
              roomMatchesSlot(room, s.room)
            );
            const activeSlot = todaySlots.find(
              (s) => s.startTime <= nowParts.time && s.endTime > nowParts.time
            );
            const activeBooking = !activeSlot
              ? activeBookingsNow.find((bk) => roomMatchesSlot(room, bk.hallName))
              : undefined;
            const isBusy = Boolean(activeSlot || activeBooking);
            return {
              id: room.id,
              roomNumberOrName: room.roomNumberOrName,
              type: room.type,
              seatingCapacity: room.seatingCapacity,
              facilities: room.facilities,
              status: (isBusy ? "BUSY" : "FREE") as "FREE" | "BUSY",
              currentClass: activeSlot?.className ?? activeBooking?.purpose ?? null,
              currentFaculty:
                activeSlot?.faculty ?? activeBooking?.requesterName ?? null,
              freeFrom: activeSlot?.endTime ?? activeBooking?.endTime ?? null,
            };
          });

      // Even in Student view we still compute occupancy counts cleanly
      let floorBusyCount = 0;
      let floorFreeCount = 0;
      let floorBusyOccupancy = 0;
      for (const room of floorRawRooms) {
        const todaySlots = timetableRows.filter((s) =>
          roomMatchesSlot(room, s.room)
        );
        const isBusy = Boolean(
          todaySlots.find(
            (s) => s.startTime <= nowParts.time && s.endTime > nowParts.time
          ) ||
            activeBookingsNow.find((bk) => roomMatchesSlot(room, bk.hallName))
        );
        if (isBusy) {
          floorBusyCount++;
          floorBusyOccupancy += Math.round(room.seatingCapacity * 0.75);
        } else {
          floorFreeCount++;
        }
      }

      const floorZonePings =
        zonePingCount > 0
          ? fl === 1
            ? Math.ceil(zonePingCount / floorsCount)
            : Math.floor(zonePingCount / floorsCount)
          : 0;
      const floorEventCrowd = fl === 1 ? liveEventAttendance : 0;
      const floorHallBookingCrowd =
        fl === 1 && floorBusyCount === 0
          ? activeBookingsNow.reduce((sum, bk) => sum + bk.expectedParticipants, 0)
          : 0;

      const floorOccupancy =
        floorBusyOccupancy + floorZonePings + floorEventCrowd + floorHallBookingCrowd;

      const roomsCap = floorRawRooms.reduce((s, r) => s + r.seatingCapacity, 0);
      const zonesCapSum = matchedZones.reduce((s, z) => s + z.capacity, 0);
      const zoneFloorCap =
        zonesCapSum > 0 ? Math.max(1, Math.round(zonesCapSum / floorsCount)) : 0;
      const hallFloorCap =
        fl === 1 ? blockHalls.reduce((s, h) => s + h.capacity, 0) : 0;

      const floorCapacity =
        roomsCap || hallFloorCap || zoneFloorCap || Math.round(b.capacity / floorsCount);
      const floorHasData =
        floorRawRooms.length > 0 ||
        matchedZones.length > 0 ||
        floorOccupancy > 0 ||
        (fl === 1 && (blockHalls.length > 0 || blockBookingsToday.length > 0 || blockEventsToday.length > 0));

      const floorCrowd = resolveCrowdLevel({
        hasAnyData: floorHasData,
        occupancyCount: floorOccupancy,
        capacity: floorCapacity,
        amberThresholdPct: amberPct,
        redThresholdPct: redPct,
      });

      const floorComplaints: CampusMapComplaintPin[] = readOnlyStudent
        ? []
        : openComplaintRows
            .filter(
              (cmp) =>
                matchesTargetOrAlias(cmp.blockName, b, linkedAliases) &&
                parseFloorNumber(cmp.floor, floorsCount) === fl
            )
            .map((cmp) => ({
              id: cmp.id,
              ticketNumber: cmp.ticketNumber,
              title: cmp.title,
              category: cmp.category,
              priority: cmp.priority,
              status: cmp.status,
              floorNumber: fl,
              roomNumberOrName: cmp.roomNumberOrName,
            }));

      floors.push({
        floorNumber: fl,
        label: `Floor ${fl}`,
        roomsCount: floorRawRooms.length,
        freeCount: floorFreeCount,
        busyCount: floorBusyCount,
        occupancyCount: floorOccupancy,
        capacity: floorCapacity,
        pctFull: floorCrowd.pctFull,
        crowdLevel: floorCrowd.crowdLevel,
        rooms: mappedRooms,
        complaintPins: floorComplaints,
      });
    }

    const totalRoomsCap = blockRooms.reduce((s, r) => s + r.seatingCapacity, 0);
    const totalHallsCap = blockHalls.reduce((s, h) => s + h.capacity, 0);
    const zonesCapTotal = matchedZones.reduce((s, z) => s + z.capacity, 0);
    const effectiveCapacity =
      totalRoomsCap + totalHallsCap || zonesCapTotal || b.capacity;

    const busyRoomPeople = floors.reduce(
      (sum, fl) =>
        sum +
        Math.max(
          0,
          fl.occupancyCount -
            (zonePingCount > 0 ? Math.floor(zonePingCount / floorsCount) : 0) -
            (fl.floorNumber === 1 ? liveEventAttendance : 0)
        ),
      0
    );

    const totalOccupancy =
      zonePingCount +
      Math.max(
        0,
        blockRooms.reduce((sum, room) => {
          const isBusy =
            timetableRows.some(
              (s) =>
                roomMatchesSlot(room, s.room) &&
                s.startTime <= nowParts.time &&
                s.endTime > nowParts.time
            ) ||
            activeBookingsNow.some((bk) => roomMatchesSlot(room, bk.hallName));
          return sum + (isBusy ? Math.round(room.seatingCapacity * 0.75) : 0);
        }, 0)
      ) +
      activeBookingsNow
        .filter((bk) => !blockRooms.some((rm) => roomMatchesSlot(rm, bk.hallName)))
        .reduce((sum, bk) => sum + bk.expectedParticipants, 0) +
      liveEventAttendance;

    void busyRoomPeople;

    const hasMasterData =
      blockRooms.length > 0 ||
      blockHalls.length > 0 ||
      matchedZones.length > 0 ||
      blockBookingsToday.length > 0 ||
      blockEventsToday.length > 0;

    const blockCrowd = resolveCrowdLevel({
      hasAnyData: hasMasterData || totalOccupancy > 0,
      occupancyCount: totalOccupancy,
      capacity: effectiveCapacity,
      amberThresholdPct: amberPct,
      redThresholdPct: redPct,
    });

    const allPins = floors.flatMap((fl) => fl.complaintPins);

    const safeBookings: CampusMapHallBookingItem[] = readOnlyStudent
      ? []
      : blockBookingsToday.map((bk) => ({
          id: bk.id,
          hallName: bk.hallName,
          purpose: bk.purpose,
          startTime: bk.startTime,
          endTime: bk.endTime,
          expectedParticipants: bk.expectedParticipants,
          requesterName: bk.requesterName,
        }));

    return {
      id: b.id,
      name: b.name,
      shortCode: b.shortCode,
      landmarkCode: b.landmarkCode,
      buildingKind: b.buildingKind,
      mappedToBuildingId: b.mappedToBuildingId,
      mappedAliases: linkedAliases.map((a) => a.name),
      isLandmark: b.isLandmark,
      colorHex: b.colorHex,
      floorsCount,
      posX: b.posX,
      posZ: b.posZ,
      occupancyCount: totalOccupancy,
      capacity: effectiveCapacity,
      pctFull: blockCrowd.pctFull,
      crowdLevel: blockCrowd.crowdLevel,
      amberThresholdPct: amberPct,
      redThresholdPct: redPct,
      hasMasterData,
      roomsTotal: blockRooms.length,
      roomsFree: floors.reduce((s, fl) => s + fl.freeCount, 0),
      roomsBusy: floors.reduce((s, fl) => s + fl.busyCount, 0),
      hallsCount: blockHalls.length,
      hasEventToday: readOnlyStudent ? false : blockEventsToday.length > 0,
      eventsToday: readOnlyStudent ? [] : blockEventsToday,
      hallBookingsToday: safeBookings,
      activeBookingsCount: readOnlyStudent ? 0 : blockBookingsToday.length,
      openComplaintsCount: allPins.length,
      complaintPins: allPins,
      floors,
    };
  });

  const rankedDesc = [...builtBlocks]
    .map((b) => ({
      id: b.id,
      name: b.name,
      landmarkCode: b.landmarkCode,
      occupancyCount: b.occupancyCount,
      capacity: b.capacity,
      pctFull: b.pctFull,
      crowdLevel: b.crowdLevel,
      colorHex: b.colorHex,
    }))
    .sort((a, b) => b.pctFull - a.pctFull || b.occupancyCount - a.occupancyCount);

  const rankedAsc = [...rankedDesc].sort(
    (a, b) => a.pctFull - a.pctFull || a.occupancyCount - b.occupancyCount
  );

  const studentsOutsideCount = readOnlyStudent
    ? null
    : outPassesCountRows[0]?.c ?? 0;

  const snapshot: CampusMapSnapshot = {
    timestamp: new Date().toISOString(),
    readOnlyStudent,
    canEditFloors: canEdit,
    canEditLayout: canEdit,
    studentsOutsideCount,
    thresholds: {
      amberThresholdPct: defaultAmber,
      redThresholdPct: defaultRed,
    },
    blocks: builtBlocks,
    allBlockConfigs: sortedConfigs,
    mostCrowded: rankedDesc,
    leastCrowded: rankedAsc,
  };

  return NextResponse.json(snapshot);
}
