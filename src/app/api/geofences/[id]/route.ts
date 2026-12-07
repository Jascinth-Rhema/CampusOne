import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, geoFences } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const patchSchema = z.object({
  name: z.string().min(1).optional(),
  type: z.enum(["campus_boundary", "gate"]).optional(),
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
    return NextResponse.json({ error: "Invalid update fields" }, { status: 400 });
  }

  const [updated] = await db
    .update(geoFences)
    .set({
      ...(parsed.data.name ? { name: parsed.data.name.trim() } : {}),
      ...(parsed.data.type ? { type: parsed.data.type } : {}),
      ...(typeof parsed.data.isActive === "boolean"
        ? { isActive: parsed.data.isActive }
        : {}),
      ...(parsed.data.polygon ? { polygon: parsed.data.polygon } : {}),
      updatedAt: new Date(),
    })
    .where(eq(geoFences.id, id))
    .returning();

  if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ geofence: updated });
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
  await db.delete(geoFences).where(eq(geoFences.id, id));
  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "GEOFENCE_DELETED",
    module: "GATE_PASS",
    targetType: "geo_fence",
    targetId: id,
  });

  return NextResponse.json({ success: true });
}
