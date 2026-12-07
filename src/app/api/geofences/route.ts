import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, geoFences } from "@/db";
import { asc, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const fenceSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["campus_boundary", "gate"]),
  polygon: z.object({
    type: z.literal("Polygon"),
    coordinates: z.array(z.array(z.array(z.number()).min(2))).min(1),
  }),
  isActive: z.boolean().optional().default(true),
});

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdmin = ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role);
  const rows = isAdmin
    ? await db.select().from(geoFences).orderBy(asc(geoFences.type), asc(geoFences.name))
    : await db
        .select()
        .from(geoFences)
        .where(eq(geoFences.isActive, true))
        .orderBy(asc(geoFences.type), asc(geoFences.name));

  return NextResponse.json({ geofences: rows });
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
  const parsed = fenceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid GeoJSON polygon" },
      { status: 400 }
    );
  }

  const id = crypto.randomUUID();
  const [created] = await db
    .insert(geoFences)
    .values({
      id,
      name: parsed.data.name.trim(),
      type: parsed.data.type,
      polygon: parsed.data.polygon,
      isActive: parsed.data.isActive,
      createdById: session.user.id,
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "GEOFENCE_CREATED",
    module: "GATE_PASS",
    targetType: "geo_fence",
    targetId: id,
    details: { name: created.name, type: created.type },
  });

  return NextResponse.json({ geofence: created }, { status: 201 });
}
