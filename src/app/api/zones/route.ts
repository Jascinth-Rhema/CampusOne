import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, campusZones } from "@/db";
import { asc, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const zoneSchema = z.object({
  name: z.string().min(1),
  polygon: z.object({
    type: z.literal("Polygon"),
    coordinates: z.array(z.array(z.array(z.number()).min(2))).min(1),
  }),
  capacity: z.coerce.number().int().min(1),
  amberThresholdPct: z.coerce.number().int().min(1).max(99).optional().default(60),
  redThresholdPct: z.coerce.number().int().min(2).max(100).optional().default(85),
  isActive: z.boolean().optional().default(true),
});

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdmin = ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role);
  const rows = isAdmin
    ? await db.select().from(campusZones).orderBy(asc(campusZones.name))
    : await db
        .select()
        .from(campusZones)
        .where(eq(campusZones.isActive, true))
        .orderBy(asc(campusZones.name));

  return NextResponse.json({ zones: rows });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = zoneSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid zone payload" },
      { status: 400 }
    );
  }
  if (parsed.data.amberThresholdPct >= parsed.data.redThresholdPct) {
    return NextResponse.json(
      { error: "Amber threshold % must be lower than Red threshold %" },
      { status: 400 }
    );
  }

  const id = crypto.randomUUID();
  const [created] = await db
    .insert(campusZones)
    .values({
      id,
      name: parsed.data.name.trim(),
      polygon: parsed.data.polygon,
      capacity: parsed.data.capacity,
      amberThresholdPct: parsed.data.amberThresholdPct,
      redThresholdPct: parsed.data.redThresholdPct,
      isActive: parsed.data.isActive,
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "CAMPUS_ZONE_CREATED",
    module: "GATE_PASS",
    targetType: "campus_zone",
    targetId: id,
    details: { name: created.name, capacity: created.capacity },
  });

  return NextResponse.json({ zone: created }, { status: 201 });
}
