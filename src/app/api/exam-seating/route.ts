import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, examSeatingCharts } from "@/db";
import { desc, eq } from "drizzle-orm";
import { generateExamSeatingGrid } from "@/lib/events";
import { logAudit } from "@/lib/audit";

const ALLOWED_ROLES = [
  "SUPER_ADMIN",
  "CAMPUS_ADMIN",
  "HOD",
  "FACULTY_STAFF",
  "EVENT_COORDINATOR",
];

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const charts = await db
    .select()
    .from(examSeatingCharts)
    .orderBy(desc(examSeatingCharts.createdAt))
    .limit(50);

  return NextResponse.json({ charts });
}

const createSchema = z.object({
  title: z.string().min(2),
  roomName: z.string().min(1),
  totalBenches: z.coerce.number().int().min(1).max(500),
  columns: z.coerce.number().int().min(1).max(8).default(3),
  seatsPerBench: z.coerce.number().int().min(1).max(4).default(3),
  eventId: z.string().optional().nullable(),
  departmentRanges: z
    .array(
      z.object({
        department: z.string().min(1),
        startRoll: z.string().min(1),
        endRoll: z.string().min(1),
      })
    )
    .min(1),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid exam seating payload" },
      { status: 400 }
    );
  }

  const result = generateExamSeatingGrid({
    totalBenches: parsed.data.totalBenches,
    columns: parsed.data.columns,
    seatsPerBench: parsed.data.seatsPerBench,
    departmentRanges: parsed.data.departmentRanges,
  });

  const id = crypto.randomUUID();
  const [created] = await db
    .insert(examSeatingCharts)
    .values({
      id,
      eventId: parsed.data.eventId || null,
      title: parsed.data.title.trim(),
      roomName: parsed.data.roomName.trim(),
      totalBenches: parsed.data.totalBenches,
      columns: parsed.data.columns,
      seatsPerBench: parsed.data.seatsPerBench,
      departmentRanges: parsed.data.departmentRanges,
      grid: result.grid,
      createdById: session.user.id,
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "EXAM_SEATING_GENERATED",
    module: "EVENTS",
    targetType: "exam_seating_chart",
    targetId: id,
    details: {
      roomName: created.roomName,
      totalBenches: created.totalBenches,
      assignedCount: result.assignedCount,
    },
  });

  return NextResponse.json(
    {
      chart: created,
      stats: {
        totalStudents: result.totalStudents,
        assignedCount: result.assignedCount,
        unassignedCount: result.unassignedCount,
      },
    },
    { status: 201 }
  );
}

export async function DELETE(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  await db.delete(examSeatingCharts).where(eq(examSeatingCharts.id, id));
  return NextResponse.json({ success: true });
}
