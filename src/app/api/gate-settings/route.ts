import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, gateSettings } from "@/db";
import { eq } from "drizzle-orm";
import { getGateSettings } from "@/lib/gate-pass";
import { logAudit } from "@/lib/audit";

const updateSchema = z.object({
  gateOpenTime: z.string().regex(/^\d{2}:\d{2}$/),
  gateCloseTime: z.string().regex(/^\d{2}:\d{2}$/),
  maxPassDurationHours: z.coerce.number().int().min(1).max(72),
  gpsMaxAccuracyM: z.coerce.number().int().min(5).max(500),
  qrRotationSeconds: z.coerce.number().int().min(10).max(300),
  campusCenterLat: z.number().nullable(),
  campusCenterLng: z.number().nullable(),
  defaultZoom: z.coerce.number().int().min(10).max(20),
});

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const settings = await getGateSettings();
  return NextResponse.json({
    settings,
    locationConsent: session.user.locationConsent,
  });
}

export async function PUT(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid gate settings" },
      { status: 400 }
    );
  }

  await getGateSettings();
  const [updated] = await db
    .update(gateSettings)
    .set({
      ...parsed.data,
      updatedAt: new Date(),
    })
    .where(eq(gateSettings.id, "default"))
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "GATE_SETTINGS_UPDATED",
    module: "GATE_PASS",
    targetType: "gate_settings",
    targetId: "default",
    details: parsed.data,
  });

  return NextResponse.json({ settings: updated });
}
