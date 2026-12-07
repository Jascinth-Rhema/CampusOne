import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, getCampusSettings } from "@/lib/session";
import { db, halls, hallBookings } from "@/db";
import { and, asc, eq, inArray } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

function getTodayInTz(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getCampusSettings();
  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date")?.trim() || getTodayInTz(settings?.timeZone || "Asia/Kolkata");
  const startTime = searchParams.get("startTime")?.trim() || "";
  const endTime = searchParams.get("endTime")?.trim() || "";

  const [allHalls, dateBookings] = await Promise.all([
    db.select().from(halls).orderBy(asc(halls.block), asc(halls.hallName)),
    db
      .select()
      .from(hallBookings)
      .where(
        and(
          eq(hallBookings.date, date),
          inArray(hallBookings.status, ["PENDING", "APPROVED"])
        )
      )
      .orderBy(asc(hallBookings.startTime)),
  ]);

  const enriched = allHalls.map((h) => {
    const slots = dateBookings
      .filter((b) => b.hallId === h.id)
      .map((b) => ({
        id: b.id,
        startTime: b.startTime,
        endTime: b.endTime,
        status: b.status,
        purpose: b.purpose,
        requesterName: b.requesterName,
        requesterDepartment: b.requesterDepartment,
      }));

    let isAvailableForRange = true;
    let conflictingSlot: (typeof slots)[number] | null = null;
    if (startTime && endTime && startTime < endTime) {
      conflictingSlot =
        slots.find((s) => s.startTime < endTime && s.endTime > startTime) ?? null;
      isAvailableForRange = !conflictingSlot;
    }

    return {
      ...h,
      slots,
      isAvailableForRange,
      conflictingSlot,
    };
  });

  return NextResponse.json({ halls: enriched, date });
}

const hallSchema = z.object({
  id: z.string().optional(),
  hallName: z.string().min(1),
  block: z.string().min(1),
  capacity: z.coerce.number().int().min(1),
  facilities: z.array(z.string()).optional().default([]),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = hallSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const block = parsed.data.block.trim();
  const hallName = parsed.data.hallName.trim();
  const dup = await db
    .select({ id: halls.id })
    .from(halls)
    .where(and(eq(halls.block, block), eq(halls.hallName, hallName)))
    .limit(1);
  if (dup[0]) {
    return NextResponse.json(
      { error: `Hall "${hallName}" already exists in block "${block}"` },
      { status: 409 }
    );
  }

  const id = crypto.randomUUID();
  const [created] = await db
    .insert(halls)
    .values({
      id,
      hallName,
      block,
      capacity: parsed.data.capacity,
      facilities: parsed.data.facilities.map((s) => s.trim()).filter(Boolean),
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "HALL_CREATED",
    module: "HALLS",
    targetType: "hall",
    targetId: id,
    details: { hallName, block },
  });

  return NextResponse.json({ hall: created }, { status: 201 });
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

  await db.delete(halls).where(eq(halls.id, id));
  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "HALL_DELETED",
    module: "HALLS",
    targetType: "hall",
    targetId: id,
  });

  return NextResponse.json({ success: true });
}
