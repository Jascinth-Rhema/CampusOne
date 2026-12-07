import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, getCampusSettings } from "@/lib/session";
import { db, campusSettings } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const settingsUpdateSchema = z.object({
  campusName: z.string().min(2).max(120),
  supportEmail: z.string().email(),
  timeZone: z.string().min(2),
  academicYear: z.string().min(4).max(30),
  maintenanceMode: z.boolean(),
  emailOnInvite: z.boolean(),
  useGoogleForms: z.boolean().optional().default(true),
  lateThresholdCount: z.number().int().min(1).max(30),
  lateThresholdDays: z.number().int().min(1).max(365),
  defaultStudentPassword: z.string().min(6),
  geofenceType: z.enum(["circle", "polygon"]),
  geofenceCenterLat: z.number().nullable(),
  geofenceCenterLng: z.number().nullable(),
  geofenceRadiusMeters: z.number().int().min(50).max(10000),
  geofencePolygon: z.array(z.object({ lat: z.number(), lng: z.number() })),
  geofenceZones: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
      type: z.string().min(1),
      lat: z.number(),
      lng: z.number(),
      radiusMeters: z.number().int().min(10).max(5000),
      maxCapacity: z.number().int().min(1).max(10000),
    })
  ),
  classPeriods: z.array(
    z.object({
      id: z.string(),
      name: z.string().min(1),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
      days: z.array(z.string()),
    })
  ),
});

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const settings = await getCampusSettings();
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({
      campusName: settings.campusName,
      supportEmail: settings.supportEmail,
      timeZone: settings.timeZone,
      academicYear: settings.academicYear,
      maintenanceMode: settings.maintenanceMode,
      useGoogleForms: settings.useGoogleForms,
      geofenceType: settings.geofenceType,
      geofenceCenterLat: settings.geofenceCenterLat,
      geofenceCenterLng: settings.geofenceCenterLng,
      geofenceRadiusMeters: settings.geofenceRadiusMeters,
      geofencePolygon: settings.geofencePolygon,
      geofenceZones: settings.geofenceZones,
      classPeriods: settings.classPeriods,
    });
  }
  return NextResponse.json(settings);
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = settingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid settings" },
      { status: 400 }
    );
  }

  await db
    .update(campusSettings)
    .set({
      ...parsed.data,
      updatedAt: new Date(),
    })
    .where(eq(campusSettings.id, "default"));

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "SETTINGS_UPDATED",
    module: "SETTINGS",
    targetType: "campus_settings",
    targetId: "default",
    details: {
      campusName: parsed.data.campusName,
      maintenanceMode: parsed.data.maintenanceMode,
      emailOnInvite: parsed.data.emailOnInvite,
      lateThresholdCount: parsed.data.lateThresholdCount,
      lateThresholdDays: parsed.data.lateThresholdDays,
      zonesCount: parsed.data.geofenceZones.length,
      periodsCount: parsed.data.classPeriods.length,
    },
  });

  const updated = await getCampusSettings();
  return NextResponse.json(updated);
}
