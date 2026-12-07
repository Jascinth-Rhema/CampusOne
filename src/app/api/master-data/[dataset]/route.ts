import { NextResponse } from "next/server";
import { hashPassword } from "better-auth/crypto";
import { getServerSession, getCampusSettings } from "@/lib/session";
import {
  db,
  departments,
  students,
  staff,
  latecomers,
  classrooms,
  halls,
  timetables,
  user,
  account,
  type DatasetKey,
} from "@/db";
import {
  DATASET_KEYS,
  canImportDataset,
  canViewDataset,
  normalizeDay,
  parseFlexibleBoolean,
  parseFlexibleDate,
  parseFlexibleTime,
  validateMappedRow,
} from "@/lib/import-datasets";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

function isDatasetKey(val: string): val is DatasetKey {
  return (DATASET_KEYS as string[]).includes(val);
}

export async function GET(
  req: Request,
  context: { params: Promise<{ dataset: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { dataset } = await context.params;
  if (!isDatasetKey(dataset)) {
    return NextResponse.json({ error: "Invalid dataset" }, { status: 400 });
  }
  if (!canViewDataset(session.user.role, dataset)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const department = searchParams.get("department")?.trim() ?? "";
  const year = searchParams.get("year")?.trim() ?? "";
  const section = searchParams.get("section")?.trim() ?? "";
  const format = searchParams.get("format");
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = format === "csv" ? 5000 : Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 25)));
  const offset = format === "csv" ? 0 : (page - 1) * limit;

  const isHod = session.user.role === "HOD";
  const effectiveDept = isHod
    ? session.user.departmentName ?? "__NONE__"
    : department && department !== "ALL"
    ? department
    : "";

  let rows: Record<string, unknown>[] = [];
  let total = 0;

  if (dataset === "departments") {
    const conds = [];
    if (effectiveDept) conds.push(eq(departments.departmentName, effectiveDept));
    if (q) {
      conds.push(
        or(
          ilike(departments.departmentCode, `%${q}%`),
          ilike(departments.departmentName, `%${q}%`),
          ilike(departments.hodName, `%${q}%`)
        )!
      );
    }
    const where = conds.length ? and(...conds) : undefined;
    const [data, cnt] = await Promise.all([
      db.select().from(departments).where(where).orderBy(desc(departments.createdAt)).limit(limit).offset(offset),
      db.select({ c: sql<number>`count(*)::int` }).from(departments).where(where),
    ]);
    rows = data;
    total = cnt[0]?.c ?? 0;
  } else if (dataset === "students") {
    const conds = [];
    if (effectiveDept) conds.push(eq(students.department, effectiveDept));
    if (year && year !== "ALL") conds.push(eq(students.year, year));
    if (section && section !== "ALL") conds.push(eq(students.section, section));
    if (q) {
      conds.push(
        or(
          ilike(students.rollNumber, `%${q}%`),
          ilike(students.fullName, `%${q}%`),
          ilike(students.email, `%${q}%`)
        )!
      );
    }
    const where = conds.length ? and(...conds) : undefined;
    const [data, cnt] = await Promise.all([
      db.select().from(students).where(where).orderBy(desc(students.createdAt)).limit(limit).offset(offset),
      db.select({ c: sql<number>`count(*)::int` }).from(students).where(where),
    ]);
    rows = data;
    total = cnt[0]?.c ?? 0;
  } else if (dataset === "staff") {
    const conds = [];
    if (effectiveDept) conds.push(eq(staff.department, effectiveDept));
    if (q) {
      conds.push(
        or(
          ilike(staff.employeeId, `%${q}%`),
          ilike(staff.fullName, `%${q}%`),
          ilike(staff.email, `%${q}%`)
        )!
      );
    }
    const where = conds.length ? and(...conds) : undefined;
    const [data, cnt] = await Promise.all([
      db.select().from(staff).where(where).orderBy(desc(staff.createdAt)).limit(limit).offset(offset),
      db.select({ c: sql<number>`count(*)::int` }).from(staff).where(where),
    ]);
    rows = data;
    total = cnt[0]?.c ?? 0;
  } else if (dataset === "latecomers") {
    const conds = [];
    if (effectiveDept) conds.push(eq(latecomers.department, effectiveDept));
    if (year && year !== "ALL") conds.push(eq(latecomers.year, year));
    if (section && section !== "ALL") conds.push(eq(latecomers.section, section));
    if (q) {
      conds.push(
        or(
          ilike(latecomers.rollNumber, `%${q}%`),
          ilike(latecomers.studentName, `%${q}%`),
          ilike(latecomers.reason, `%${q}%`)
        )!
      );
    }
    const where = conds.length ? and(...conds) : undefined;
    const [data, cnt] = await Promise.all([
      db.select().from(latecomers).where(where).orderBy(desc(latecomers.createdAt)).limit(limit).offset(offset),
      db.select({ c: sql<number>`count(*)::int` }).from(latecomers).where(where),
    ]);
    rows = data;
    total = cnt[0]?.c ?? 0;
  } else if (dataset === "classrooms") {
    const conds = [];
    if (effectiveDept) conds.push(eq(classrooms.departmentOwner, effectiveDept));
    if (q) {
      conds.push(
        or(
          ilike(classrooms.blockName, `%${q}%`),
          ilike(classrooms.roomNumberOrName, `%${q}%`),
          ilike(classrooms.type, `%${q}%`)
        )!
      );
    }
    const where = conds.length ? and(...conds) : undefined;
    const [data, cnt] = await Promise.all([
      db.select().from(classrooms).where(where).orderBy(desc(classrooms.createdAt)).limit(limit).offset(offset),
      db.select({ c: sql<number>`count(*)::int` }).from(classrooms).where(where),
    ]);
    rows = data;
    total = cnt[0]?.c ?? 0;
  } else if (dataset === "halls") {
    const conds = [];
    if (q) {
      conds.push(
        or(ilike(halls.hallName, `%${q}%`), ilike(halls.block, `%${q}%`))!
      );
    }
    const where = conds.length ? and(...conds) : undefined;
    const [data, cnt] = await Promise.all([
      db.select().from(halls).where(where).orderBy(desc(halls.createdAt)).limit(limit).offset(offset),
      db.select({ c: sql<number>`count(*)::int` }).from(halls).where(where),
    ]);
    rows = data;
    total = cnt[0]?.c ?? 0;
  } else if (dataset === "timetables") {
    const conds = [];
    if (q) {
      conds.push(
        or(
          ilike(timetables.room, `%${q}%`),
          ilike(timetables.className, `%${q}%`),
          ilike(timetables.faculty, `%${q}%`)
        )!
      );
    }
    const where = conds.length ? and(...conds) : undefined;
    const [data, cnt] = await Promise.all([
      db.select().from(timetables).where(where).orderBy(desc(timetables.createdAt)).limit(limit).offset(offset),
      db.select({ c: sql<number>`count(*)::int` }).from(timetables).where(where),
    ]);
    rows = data;
    total = cnt[0]?.c ?? 0;
  }

  if (format === "csv") {
    const headers = rows[0]
      ? Object.keys(rows[0]).filter((k) => k !== "importBatchId" && k !== "userId")
      : [];
    const esc = (v: unknown) => {
      const s = Array.isArray(v) ? v.join(";") : String(v ?? "");
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => esc(r[h])).join(",")),
    ];
    return new NextResponse(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="campusone-${dataset}.csv"`,
      },
    });
  }

  return NextResponse.json({ rows, total, page, limit });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ dataset: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { dataset } = await context.params;
  if (!isDatasetKey(dataset)) {
    return NextResponse.json({ error: "Invalid dataset" }, { status: 400 });
  }
  if (!canImportDataset(session.user.role, dataset)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json()) as Record<string, string>;
  const errs = validateMappedRow(dataset, body);
  if (Object.keys(errs).length > 0) {
    return NextResponse.json(
      { error: Object.values(errs).join("; ") },
      { status: 400 }
    );
  }

  const id = crypto.randomUUID();

  if (dataset === "departments") {
    const code = body.department_code.trim();
    const dup = await db
      .select({ id: departments.id })
      .from(departments)
      .where(eq(departments.departmentCode, code))
      .limit(1);
    if (dup[0]) {
      return NextResponse.json(
        { error: `Department code "${code}" already exists` },
        { status: 409 }
      );
    }
    await db.insert(departments).values({
      id,
      departmentCode: code,
      departmentName: body.department_name.trim(),
      hodName: body.hod_name?.trim() || null,
      hodEmail: body.hod_email?.trim().toLowerCase() || null,
    });
  } else if (dataset === "students") {
    const roll = body.roll_number.trim();
    const dup = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.rollNumber, roll))
      .limit(1);
    if (dup[0]) {
      return NextResponse.json(
        { error: `Student with roll number "${roll}" already exists` },
        { status: 409 }
      );
    }
    const settings = await getCampusSettings();
    const email = (
      body.email?.trim() || `${roll.toLowerCase()}@student.campus.local`
    ).toLowerCase();
    const existingUser = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    let userId = existingUser[0]?.id ?? null;
    if (!userId) {
      userId = crypto.randomUUID();
      const passHash = await hashPassword(
        settings?.defaultStudentPassword || "Student@123"
      );
      await db.insert(user).values({
        id: userId,
        name: body.full_name.trim(),
        email,
        emailVerified: true,
        role: "STUDENT",
        departmentName: body.department.trim(),
        rollNumber: roll,
        phone: body.phone?.trim() || null,
        mustChangePassword: true,
        isActive: true,
      });
      await db.insert(account).values({
        id: crypto.randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passHash,
      });
    }
    await db.insert(students).values({
      id,
      rollNumber: roll,
      fullName: body.full_name.trim(),
      department: body.department.trim(),
      year: body.year.trim(),
      section: body.section.trim(),
      phone: body.phone?.trim() || null,
      email,
      parentPhone: body.parent_phone?.trim() || null,
      userId,
    });
  } else if (dataset === "staff") {
    const empId = body.employee_id.trim();
    const dup = await db
      .select({ id: staff.id })
      .from(staff)
      .where(eq(staff.employeeId, empId))
      .limit(1);
    if (dup[0]) {
      return NextResponse.json(
        { error: `Staff employee_id "${empId}" already exists` },
        { status: 409 }
      );
    }
    await db.insert(staff).values({
      id,
      employeeId: empId,
      fullName: body.full_name.trim(),
      department: body.department.trim(),
      designation: body.designation?.trim() || null,
      phone: body.phone?.trim() || null,
      email: body.email?.trim().toLowerCase() || null,
    });
  } else if (dataset === "latecomers") {
    const roll = body.roll_number.trim();
    const stu = await db
      .select()
      .from(students)
      .where(eq(students.rollNumber, roll))
      .limit(1);
    if (!stu[0]) {
      return NextResponse.json(
        { error: `Student with roll number "${roll}" not found` },
        { status: 404 }
      );
    }
    const collected = parseFlexibleBoolean(body.id_card_collected);
    const returned = parseFlexibleBoolean(body.id_card_returned);
    await db.insert(latecomers).values({
      id,
      rollNumber: roll,
      studentName: stu[0].fullName,
      department: stu[0].department,
      year: stu[0].year,
      section: stu[0].section,
      date: parseFlexibleDate(body.date)!,
      arrivalTime: parseFlexibleTime(body.arrival_time)!,
      reason: body.reason?.trim() || null,
      status: returned ? "ID_RETURNED" : collected ? "ID_COLLECTED" : "LATE_RECORDED",
      idCardCollected: collected || returned,
      idCardCollectedTime: body.id_card_collected_time
        ? parseFlexibleTime(body.id_card_collected_time)
        : null,
      idCardReturned: returned,
      idCardReturnedTime: body.id_card_returned_time
        ? parseFlexibleTime(body.id_card_returned_time)
        : null,
      recordedById: session.user.id,
    });
  } else if (dataset === "classrooms") {
    const block = body.block_name.trim();
    const roomNo = body.room_number_or_name.trim();
    const dup = await db
      .select({ id: classrooms.id })
      .from(classrooms)
      .where(
        and(
          eq(classrooms.blockName, block),
          eq(classrooms.roomNumberOrName, roomNo)
        )
      )
      .limit(1);
    if (dup[0]) {
      return NextResponse.json(
        { error: `Room "${roomNo}" already exists in block "${block}"` },
        { status: 409 }
      );
    }
    await db.insert(classrooms).values({
      id,
      blockName: block,
      floor: body.floor.trim(),
      roomNumberOrName: roomNo,
      type: body.type.trim().toLowerCase(),
      seatingCapacity: Math.round(Number(body.seating_capacity)),
      facilities: (body.facilities ?? "")
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean),
    });
  } else if (dataset === "halls") {
    const block = body.block.trim();
    const hallName = body.hall_name.trim();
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
    await db.insert(halls).values({
      id,
      hallName,
      block,
      capacity: Math.round(Number(body.capacity)),
      facilities: (body.facilities ?? "")
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean),
    });
  } else if (dataset === "timetables") {
    await db.insert(timetables).values({
      id,
      room: body.room.trim(),
      day: normalizeDay(body.day)!,
      startTime: parseFlexibleTime(body.start_time)!,
      endTime: parseFlexibleTime(body.end_time)!,
      className: body.class.trim(),
      faculty: body.faculty.trim(),
    });
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "MASTER_DATA_CREATED",
    module: "IMPORTS",
    targetType: dataset,
    targetId: id,
  });

  return NextResponse.json({ success: true, id }, { status: 201 });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ dataset: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { dataset } = await context.params;
  if (!isDatasetKey(dataset)) {
    return NextResponse.json({ error: "Invalid dataset" }, { status: 400 });
  }
  if (!canImportDataset(session.user.role, dataset)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json()) as Record<string, string>;
  const id = body.id;
  if (!id) return NextResponse.json({ error: "Record id required" }, { status: 400 });

  const errs = validateMappedRow(dataset, body);
  if (Object.keys(errs).length > 0) {
    return NextResponse.json(
      { error: Object.values(errs).join("; ") },
      { status: 400 }
    );
  }

  if (dataset === "departments") {
    await db
      .update(departments)
      .set({
        departmentCode: body.department_code.trim(),
        departmentName: body.department_name.trim(),
        hodName: body.hod_name?.trim() || null,
        hodEmail: body.hod_email?.trim().toLowerCase() || null,
        updatedAt: new Date(),
      })
      .where(eq(departments.id, id));
  } else if (dataset === "students") {
    await db
      .update(students)
      .set({
        rollNumber: body.roll_number.trim(),
        fullName: body.full_name.trim(),
        department: body.department.trim(),
        year: body.year.trim(),
        section: body.section.trim(),
        phone: body.phone?.trim() || null,
        email: body.email?.trim().toLowerCase() || null,
        parentPhone: body.parent_phone?.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(students.id, id));
  } else if (dataset === "staff") {
    await db
      .update(staff)
      .set({
        employeeId: body.employee_id.trim(),
        fullName: body.full_name.trim(),
        department: body.department.trim(),
        designation: body.designation?.trim() || null,
        phone: body.phone?.trim() || null,
        email: body.email?.trim().toLowerCase() || null,
        updatedAt: new Date(),
      })
      .where(eq(staff.id, id));
  } else if (dataset === "latecomers") {
    const collected = parseFlexibleBoolean(body.id_card_collected);
    const returned = parseFlexibleBoolean(body.id_card_returned);
    await db
      .update(latecomers)
      .set({
        date: parseFlexibleDate(body.date)!,
        arrivalTime: parseFlexibleTime(body.arrival_time)!,
        reason: body.reason?.trim() || null,
        status: returned ? "ID_RETURNED" : collected ? "ID_COLLECTED" : "LATE_RECORDED",
        idCardCollected: collected || returned,
        idCardReturned: returned,
        updatedAt: new Date(),
      })
      .where(eq(latecomers.id, id));
  } else if (dataset === "classrooms") {
    await db
      .update(classrooms)
      .set({
        blockName: body.block_name.trim(),
        floor: body.floor.trim(),
        roomNumberOrName: body.room_number_or_name.trim(),
        type: body.type.trim().toLowerCase(),
        seatingCapacity: Math.round(Number(body.seating_capacity)),
        facilities: (body.facilities ?? "")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean),
        updatedAt: new Date(),
      })
      .where(eq(classrooms.id, id));
  } else if (dataset === "halls") {
    await db
      .update(halls)
      .set({
        hallName: body.hall_name.trim(),
        block: body.block.trim(),
        capacity: Math.round(Number(body.capacity)),
        facilities: (body.facilities ?? "")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean),
        updatedAt: new Date(),
      })
      .where(eq(halls.id, id));
  } else if (dataset === "timetables") {
    await db
      .update(timetables)
      .set({
        room: body.room.trim(),
        day: normalizeDay(body.day)!,
        startTime: parseFlexibleTime(body.start_time)!,
        endTime: parseFlexibleTime(body.end_time)!,
        className: body.class.trim(),
        faculty: body.faculty.trim(),
        updatedAt: new Date(),
      })
      .where(eq(timetables.id, id));
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ dataset: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { dataset } = await context.params;
  if (!isDatasetKey(dataset)) {
    return NextResponse.json({ error: "Invalid dataset" }, { status: 400 });
  }
  if (!canImportDataset(session.user.role, dataset)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  if (dataset === "departments") {
    await db.delete(departments).where(eq(departments.id, id));
  } else if (dataset === "students") {
    const stu = await db
      .select({ userId: students.userId })
      .from(students)
      .where(eq(students.id, id))
      .limit(1);
    await db.delete(students).where(eq(students.id, id));
    if (stu[0]?.userId) {
      await db.delete(user).where(eq(user.id, stu[0].userId));
    }
  } else if (dataset === "staff") {
    await db.delete(staff).where(eq(staff.id, id));
  } else if (dataset === "latecomers") {
    await db.delete(latecomers).where(eq(latecomers.id, id));
  } else if (dataset === "classrooms") {
    await db.delete(classrooms).where(eq(classrooms.id, id));
  } else if (dataset === "halls") {
    await db.delete(halls).where(eq(halls.id, id));
  } else if (dataset === "timetables") {
    await db.delete(timetables).where(eq(timetables.id, id));
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "MASTER_DATA_DELETED",
    module: "IMPORTS",
    targetType: dataset,
    targetId: id,
  });

  return NextResponse.json({ success: true });
}
