import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import {
  db,
  importBatches,
  departments,
  students,
  staff,
  latecomers,
  classrooms,
  halls,
  timetables,
  user,
} from "@/db";
import { canImportDataset } from "@/lib/import-datasets";
import { desc, eq, inArray } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  let targetBatchId = typeof body.batchId === "string" ? body.batchId : null;

  if (!targetBatchId) {
    const latest = await db
      .select()
      .from(importBatches)
      .where(eq(importBatches.status, "COMPLETED"))
      .orderBy(desc(importBatches.createdAt))
      .limit(1);
    targetBatchId = latest[0]?.id ?? null;
  }

  if (!targetBatchId) {
    return NextResponse.json(
      { error: "No completed import found to undo" },
      { status: 404 }
    );
  }

  const rows = await db
    .select()
    .from(importBatches)
    .where(eq(importBatches.id, targetBatchId))
    .limit(1);
  const batch = rows[0];
  if (!batch) {
    return NextResponse.json({ error: "Import batch not found" }, { status: 404 });
  }
  if (batch.status === "UNDONE") {
    return NextResponse.json(
      { error: "This import batch has already been undone" },
      { status: 400 }
    );
  }
  if (!canImportDataset(session.user.role, batch.dataset)) {
    return NextResponse.json(
      { error: "You are not authorized to undo this dataset import" },
      { status: 403 }
    );
  }

  switch (batch.dataset) {
    case "departments":
      await db.delete(departments).where(eq(departments.importBatchId, batch.id));
      break;
    case "students":
      await db.delete(students).where(eq(students.importBatchId, batch.id));
      if (batch.createdUserIds.length > 0) {
        await db.delete(user).where(inArray(user.id, batch.createdUserIds));
      }
      break;
    case "staff":
      await db.delete(staff).where(eq(staff.importBatchId, batch.id));
      break;
    case "latecomers":
      await db.delete(latecomers).where(eq(latecomers.importBatchId, batch.id));
      break;
    case "classrooms":
      await db.delete(classrooms).where(eq(classrooms.importBatchId, batch.id));
      break;
    case "halls":
      await db.delete(halls).where(eq(halls.importBatchId, batch.id));
      break;
    case "timetables":
      await db.delete(timetables).where(eq(timetables.importBatchId, batch.id));
      break;
  }

  await db
    .update(importBatches)
    .set({ status: "UNDONE", undoneAt: new Date() })
    .where(eq(importBatches.id, batch.id));

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "BULK_IMPORT_UNDONE",
    module: "IMPORTS",
    targetType: batch.dataset,
    targetId: batch.id,
    details: { fileName: batch.fileName, dataset: batch.dataset },
  });

  return NextResponse.json({ success: true, batchId: batch.id });
}
