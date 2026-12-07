import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, campusZones } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const patchSchema = z.object({
  name: z.string().min(1).optional(),
  capacity: z.coerce.number().int().min(1).optional(),
  amberThresholdPct: z.coerce.number().int().min(1).max(99).optional(),
  redThresholdPct: z.coerce.number().int().min(2).max(100).optional(),
  isActive: z.boolean().optional(),
  polygon: z
    .object({
      type: z.literal("Polygon"),
      coordinates: z.array(z.array(z.array(z.number()).min(2))).min(1),
    })
    .optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid zone update" }, { status: 400 });
  }

  const [updated] = await db
    .update(campusZones)
    .set({
      ...(parsed.data.name ? { name: parsed.data.name.trim() } : {}),
      ...(parsed.data.capacity != null ? { capacity: parsed.data.capacity } : {}),
      ...(parsed.data.amberThresholdPct != null
        ? { amberThresholdPct: parsed.data.amberThresholdPct }
        : {}),
      ...(parsed.data.redThresholdPct != null
        ? { redThresholdPct: parsed.data.redThresholdPct }
        : {}),
      ...(typeof parsed.data.isActive === "boolean"
        ? { isActive: parsed.data.isActive }
        : {}),
      ...(parsed.data.polygon ? { polygon: parsed.data.polygon } : {}),
      updatedAt: new Date(),
    })
    .where(eq(campusZones.id, id))
    .returning();

  if (!updated) return NextResponse.json({ error: "Zone not found" }, { status: 404 });
  return NextResponse.json({ zone: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  await db.delete(campusZones).where(eq(campusZones.id, id));
  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "CAMPUS_ZONE_DELETED",
    module: "GATE_PASS",
    targetType: "campus_zone",
    targetId: id,
  });

  return NextResponse.json({ success: true });
}
