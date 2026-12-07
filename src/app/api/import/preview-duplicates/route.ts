import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import {
  db,
  departments,
  students,
  staff,
  latecomers,
  classrooms,
  halls,
  timetables,
  type DatasetKey,
} from "@/db";
import { DATASET_KEYS, getDuplicateKey } from "@/lib/import-datasets";

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json();
  const dataset = body.dataset as DatasetKey;
  if (!(DATASET_KEYS as string[]).includes(dataset)) {
    return NextResponse.json({ error: "Invalid dataset" }, { status: 400 });
  }
  const rows = (body.rows ?? []) as Array<Record<string, string>>;

  const existingKeys = new Set<string>();
  if (dataset === "departments") {
    const all = await db.select({ code: departments.departmentCode }).from(departments);
    all.forEach((r) => existingKeys.add(r.code.toUpperCase()));
  } else if (dataset === "students") {
    const all = await db.select({ roll: students.rollNumber }).from(students);
    all.forEach((r) => existingKeys.add(r.roll.toUpperCase()));
  } else if (dataset === "staff") {
    const all = await db.select({ emp: staff.employeeId }).from(staff);
    all.forEach((r) => existingKeys.add(r.emp.toUpperCase()));
  } else if (dataset === "latecomers") {
    const all = await db
      .select({ roll: latecomers.rollNumber, date: latecomers.date, time: latecomers.arrivalTime })
      .from(latecomers);
    all.forEach((r) =>
      existingKeys.add(`${r.roll.toUpperCase()}__${r.date}__${r.time}`)
    );
  } else if (dataset === "classrooms") {
    const all = await db
      .select({ block: classrooms.blockName, room: classrooms.roomNumberOrName })
      .from(classrooms);
    all.forEach((r) =>
      existingKeys.add(`${r.block.toUpperCase()}__${r.room.toUpperCase()}`)
    );
  } else if (dataset === "halls") {
    const all = await db
      .select({ block: halls.block, name: halls.hallName })
      .from(halls);
    all.forEach((r) =>
      existingKeys.add(`${r.block.toUpperCase()}__${r.name.toUpperCase()}`)
    );
  } else if (dataset === "timetables") {
    const all = await db
      .select({ room: timetables.room, day: timetables.day, st: timetables.startTime })
      .from(timetables);
    all.forEach((r) =>
      existingKeys.add(`${r.room.toUpperCase()}__${r.day}__${r.st}`)
    );
  }

  const seenInFile = new Set<string>();
  const duplicateIndices: number[] = [];

  rows.forEach((row, idx) => {
    const k = getDuplicateKey(dataset, row);
    if (!k) return;
    if (existingKeys.has(k) || seenInFile.has(k)) {
      duplicateIndices.push(idx);
    }
    seenInFile.add(k);
  });

  return NextResponse.json({ duplicateIndices });
}
