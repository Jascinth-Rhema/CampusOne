import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, getCampusSettings } from "@/lib/session";
import { db, classrooms, timetables, hallBookings } from "@/db";
import { and, asc, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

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
  const normalizedDay =
    DAYS.find((d) => weekdayShort.toLowerCase().startsWith(d.toLowerCase())) ?? "Mon";
  return { date, time, day: normalizedDay };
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

interface SmartParsed {
  freeNow: boolean;
  minCapacity: number | null;
  type: string | null;
  requiredFacilities: string[];
  textTokens: string[];
}

const FACILITY_ALIASES: Array<{ keywords: string[]; canonical: string }> = [
  { keywords: ["projector", "proj"], canonical: "projector" },
  { keywords: ["smart board", "smartboard", "interactive board"], canonical: "smart board" },
  { keywords: ["wi-fi", "wifi", "wireless", "internet"], canonical: "wi-fi" },
  { keywords: ["ac", "air conditioning", "air-conditioning", "cooled"], canonical: "ac" },
  { keywords: ["computers", "computer", "pc", "desktops", "systems"], canonical: "computers" },
  { keywords: ["audio", "speaker", "speakers", "mic", "microphone", "sound"], canonical: "audio" },
];

function parseSmartQuery(raw: string): SmartParsed {
  const q = raw.toLowerCase().trim();
  const freeNow = /\b(free|available|empty|vacant|now)\b/.test(q);

  let minCapacity: number | null = null;
  const capMatch =
    q.match(/(?:for|capacity|seats?|students?|people|>=?)\s*(\d{1,4})/) ||
    q.match(/(\d{2,4})\s*(?:students?|seats?|people|cap)/);
  if (capMatch) {
    minCapacity = Number(capMatch[1]);
  }

  let type: string | null = null;
  if (/\bseminar\b/.test(q)) type = "seminar room";
  else if (/\blabs?\b/.test(q)) type = "lab";
  else if (/\bclassrooms?\b/.test(q)) type = "classroom";

  const requiredFacilities: string[] = [];
  for (const entry of FACILITY_ALIASES) {
    if (entry.keywords.some((kw) => q.includes(kw))) {
      requiredFacilities.push(entry.canonical);
    }
  }

  const stopWords = new Set([
    "free",
    "available",
    "empty",
    "vacant",
    "now",
    "room",
    "rooms",
    "classroom",
    "classrooms",
    "lab",
    "labs",
    "seminar",
    "with",
    "for",
    "students",
    "student",
    "seats",
    "seat",
    "capacity",
    "and",
    "or",
    "in",
    "a",
    "an",
    "the",
    "show",
    "find",
    "me",
    "having",
    "has",
    "wifi",
    "wi-fi",
    "projector",
    "ac",
    "computers",
    "computer",
    "smart",
    "board",
    "smartboard",
    "audio",
    "system",
  ]);

  const textTokens = q
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !stopWords.has(t) && !/^\d+$/.test(t));

  return { freeNow, minCapacity, type, requiredFacilities, textTokens };
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getCampusSettings();
  const nowParts = getNowParts(settings?.timeZone || "Asia/Kolkata");
  const { searchParams } = new URL(req.url);

  const day = searchParams.get("day")?.trim() || nowParts.day;
  const time = searchParams.get("time")?.trim() || nowParts.time;
  const date = searchParams.get("date")?.trim() || nowParts.date;

  const blockFilter = searchParams.get("block")?.trim() || "";
  const floorFilter = searchParams.get("floor")?.trim() || "";
  const typeFilter = searchParams.get("type")?.trim() || "";
  const minCapacityParam = Number(searchParams.get("minCapacity") || 0);
  const facilityFilter = searchParams.get("facility")?.trim() || "";
  const freeNowParam = searchParams.get("freeNow") === "true";
  const smartQuery = searchParams.get("smart")?.trim() || "";

  const [allRooms, daySlots, approvedBookings] = await Promise.all([
    db
      .select()
      .from(classrooms)
      .orderBy(asc(classrooms.blockName), asc(classrooms.floor), asc(classrooms.roomNumberOrName)),
    db.select().from(timetables).where(eq(timetables.day, day)).orderBy(asc(timetables.startTime)),
    db
      .select()
      .from(hallBookings)
      .where(and(eq(hallBookings.date, date), eq(hallBookings.status, "APPROVED"))),
  ]);

  const allSlots = await db.select().from(timetables).orderBy(asc(timetables.day), asc(timetables.startTime));

  const enriched = allRooms.map((room) => {
    const todaySlots = daySlots
      .filter((s) => roomMatchesSlot(room, s.room))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    const weeklySlots = allSlots.filter((s) => roomMatchesSlot(room, s.room));

    const activeSlot = todaySlots.find(
      (s) => s.startTime <= time && s.endTime > time
    );

    const activeBooking = !activeSlot
      ? approvedBookings.find(
          (b) =>
            roomMatchesSlot(room, b.hallName) &&
            b.startTime <= time &&
            b.endTime > time
        )
      : undefined;

    let freeFrom: string | null = null;
    if (activeSlot) {
      let end = activeSlot.endTime;
      for (const s of todaySlots) {
        if (s.startTime <= end && s.endTime > end) {
          end = s.endTime;
        }
      }
      freeFrom = end;
    } else if (activeBooking) {
      freeFrom = activeBooking.endTime;
    }

    const nextSlot = !activeSlot && !activeBooking
      ? todaySlots.find((s) => s.startTime > time) ?? null
      : null;

    const status: "FREE" | "BUSY" = activeSlot || activeBooking ? "BUSY" : "FREE";

    return {
      ...room,
      status,
      currentClass: activeSlot?.className ?? activeBooking?.purpose ?? null,
      currentFaculty: activeSlot?.faculty ?? activeBooking?.requesterName ?? null,
      freeFrom,
      nextClassTime: nextSlot ? `${nextSlot.startTime} (${nextSlot.className})` : null,
      todaySlots,
      weeklySlots,
    };
  });

  // Collect facets before filtering
  const blocks = Array.from(new Set(allRooms.map((r) => r.blockName))).sort();
  const floors = Array.from(new Set(allRooms.map((r) => r.floor))).sort();
  const types = Array.from(new Set(allRooms.map((r) => r.type))).sort();
  const allFacilities = Array.from(
    new Set(allRooms.flatMap((r) => r.facilities ?? []))
  ).sort();

  const smart = smartQuery ? parseSmartQuery(smartQuery) : null;

  const filtered = enriched.filter((r) => {
    if (blockFilter && blockFilter !== "ALL" && r.blockName !== blockFilter) {
      return false;
    }
    if (floorFilter && floorFilter !== "ALL" && r.floor !== floorFilter) {
      return false;
    }
    if (
      typeFilter &&
      typeFilter !== "ALL" &&
      r.type.toLowerCase() !== typeFilter.toLowerCase()
    ) {
      return false;
    }
    if (minCapacityParam > 0 && r.seatingCapacity < minCapacityParam) {
      return false;
    }
    if (facilityFilter && facilityFilter !== "ALL") {
      const hasFac = (r.facilities ?? []).some((f) =>
        f.toLowerCase().includes(facilityFilter.toLowerCase())
      );
      if (!hasFac) return false;
    }
    if (freeNowParam && r.status !== "FREE") {
      return false;
    }

    if (smart) {
      if (smart.freeNow && r.status !== "FREE") return false;
      if (smart.minCapacity && r.seatingCapacity < smart.minCapacity) return false;
      if (smart.type && r.type.toLowerCase() !== smart.type.toLowerCase()) {
        return false;
      }
      if (smart.requiredFacilities.length > 0) {
        const roomFacs = (r.facilities ?? []).map((f) => f.toLowerCase()).join(" ");
        for (const reqFac of smart.requiredFacilities) {
          const alias = FACILITY_ALIASES.find((a) => a.canonical === reqFac);
          const matched = alias
            ? alias.keywords.some((kw) => roomFacs.includes(kw))
            : roomFacs.includes(reqFac);
          if (!matched) return false;
        }
      }
      if (smart.textTokens.length > 0) {
        const haystack = [
          r.blockName,
          r.floor,
          r.roomNumberOrName,
          r.type,
          r.departmentOwner ?? "",
          ...(r.facilities ?? []),
        ]
          .join(" ")
          .toLowerCase();
        const allMatch = smart.textTokens.every((t) => haystack.includes(t));
        if (!allMatch) return false;
      }
    }

    return true;
  });

  return NextResponse.json({
    rooms: filtered,
    summary: {
      total: enriched.length,
      free: enriched.filter((r) => r.status === "FREE").length,
      busy: enriched.filter((r) => r.status === "BUSY").length,
      matching: filtered.length,
    },
    meta: {
      blocks,
      floors,
      types,
      facilities: allFacilities,
      nowDay: day,
      nowTime: time,
      today: date,
    },
  });
}

const roomSchema = z.object({
  id: z.string().optional(),
  blockName: z.string().min(1),
  floor: z.string().min(1),
  roomNumberOrName: z.string().min(1),
  type: z.string().min(1).default("classroom"),
  seatingCapacity: z.coerce.number().int().min(1),
  facilities: z.array(z.string()).optional().default([]),
  departmentOwner: z.string().optional().nullable(),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = roomSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const blockName = parsed.data.blockName.trim();
  const roomNumberOrName = parsed.data.roomNumberOrName.trim();
  const dup = await db
    .select({ id: classrooms.id })
    .from(classrooms)
    .where(
      and(
        eq(classrooms.blockName, blockName),
        eq(classrooms.roomNumberOrName, roomNumberOrName)
      )
    )
    .limit(1);

  if (dup[0]) {
    return NextResponse.json(
      { error: `Room "${roomNumberOrName}" already exists in "${blockName}"` },
      { status: 409 }
    );
  }

  const id = crypto.randomUUID();
  const [created] = await db
    .insert(classrooms)
    .values({
      id,
      blockName,
      floor: parsed.data.floor.trim(),
      roomNumberOrName,
      type: parsed.data.type.trim().toLowerCase(),
      seatingCapacity: parsed.data.seatingCapacity,
      facilities: parsed.data.facilities.map((s) => s.trim()).filter(Boolean),
      departmentOwner: parsed.data.departmentOwner?.trim() || null,
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "CLASSROOM_CREATED",
    module: "CLASSROOMS",
    targetType: "classroom",
    targetId: id,
    details: { blockName, roomNumberOrName },
  });

  return NextResponse.json({ room: created }, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = roomSchema.safeParse(body);
  if (!parsed.success || !parsed.data.id) {
    return NextResponse.json({ error: "Valid id and fields required" }, { status: 400 });
  }

  const [updated] = await db
    .update(classrooms)
    .set({
      blockName: parsed.data.blockName.trim(),
      floor: parsed.data.floor.trim(),
      roomNumberOrName: parsed.data.roomNumberOrName.trim(),
      type: parsed.data.type.trim().toLowerCase(),
      seatingCapacity: parsed.data.seatingCapacity,
      facilities: parsed.data.facilities.map((s) => s.trim()).filter(Boolean),
      departmentOwner: parsed.data.departmentOwner?.trim() || null,
      updatedAt: new Date(),
    })
    .where(eq(classrooms.id, parsed.data.id))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Classroom not found" }, { status: 404 });
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "CLASSROOM_UPDATED",
    module: "CLASSROOMS",
    targetType: "classroom",
    targetId: updated.id,
  });

  return NextResponse.json({ room: updated });
}

export async function DELETE(req: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  await db.delete(classrooms).where(eq(classrooms.id, id));
  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "CLASSROOM_DELETED",
    module: "CLASSROOMS",
    targetType: "classroom",
    targetId: id,
  });

  return NextResponse.json({ success: true });
}
