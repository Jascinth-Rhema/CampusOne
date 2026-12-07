import { NextResponse } from "next/server";
import { z } from "zod";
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
  importBatches,
  user,
  account,
  type DatasetKey,
} from "@/db";
import {
  DATASET_KEYS,
  canImportDataset,
  normalizeDay,
  parseFlexibleBoolean,
  parseFlexibleDate,
  parseFlexibleTime,
  validateMappedRow,
} from "@/lib/import-datasets";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { notifyDepartmentHod } from "@/lib/notifications";

const batchSchema = z.object({
  batchId: z.string().optional().nullable(),
  dataset: z.enum(DATASET_KEYS as [DatasetKey, ...DatasetKey[]]),
  fileName: z.string().min(1),
  duplicateMode: z.enum(["skip", "update"]),
  totalRows: z.number().int().min(0),
  rowOffset: z.number().int().min(0).default(0),
  isFirstBatch: z.boolean().default(false),
  isLastBatch: z.boolean().default(false),
  rows: z.array(z.record(z.string(), z.string())).max(600),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = batchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid batch payload" },
      { status: 400 }
    );
  }

  const {
    dataset,
    fileName,
    duplicateMode,
    totalRows,
    rowOffset,
    isFirstBatch,
    isLastBatch,
    rows,
  } = parsed.data;

  if (!canImportDataset(session.user.role, dataset)) {
    return NextResponse.json(
      { error: `Role ${session.user.role} cannot import ${dataset}` },
      { status: 403 }
    );
  }

  const batchId = parsed.data.batchId || crypto.randomUUID();
  if (isFirstBatch || !parsed.data.batchId) {
    await db
      .insert(importBatches)
      .values({
        id: batchId,
        dataset,
        fileName,
        duplicateMode,
        totalRows,
        importedById: session.user.id,
        importedByName: session.user.name,
        status: "COMPLETED",
      })
      .onConflictDoNothing();
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const createdUserIds: string[] = [];
  const errors: Array<{ rowNumber: number; identifier: string; reason: string }> = [];

  try {
    if (dataset === "departments") {
      const existing = await db.select().from(departments);
      const byCode = new Map(existing.map((d) => [d.departmentCode.toUpperCase(), d]));
      const toInsert: Array<typeof departments.$inferInsert> = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const errs = validateMappedRow("departments", r);
        if (Object.keys(errs).length > 0) {
          failed++;
          errors.push({
            rowNumber: rowOffset + i + 2,
            identifier: r.department_code || r.department_name || "",
            reason: Object.values(errs).join("; "),
          });
          continue;
        }
        const code = r.department_code.trim();
        const existingRow = byCode.get(code.toUpperCase());
        if (existingRow) {
          if (duplicateMode === "skip") {
            skipped++;
          } else {
            await db
              .update(departments)
              .set({
                departmentName: r.department_name.trim(),
                hodName: r.hod_name?.trim() || null,
                hodEmail: r.hod_email?.trim().toLowerCase() || null,
                updatedAt: new Date(),
              })
              .where(eq(departments.id, existingRow.id));
            updated++;
          }
        } else {
          const item: typeof departments.$inferInsert = {
            id: crypto.randomUUID(),
            departmentCode: code,
            departmentName: r.department_name.trim(),
            hodName: r.hod_name?.trim() || null,
            hodEmail: r.hod_email?.trim().toLowerCase() || null,
            importBatchId: batchId,
          };
          toInsert.push(item);
          byCode.set(code.toUpperCase(), item as typeof existing[number]);
          inserted++;
        }
      }
      if (toInsert.length > 0) {
        await db.insert(departments).values(toInsert);
      }
    } else if (dataset === "students") {
      const settings = await getCampusSettings();
      const defaultPassHash = await hashPassword(
        settings?.defaultStudentPassword || "Student@123"
      );
      const rolls = rows
        .map((r) => (r.roll_number ?? "").trim())
        .filter(Boolean);
      const existingStudents =
        rolls.length > 0
          ? await db.select().from(students).where(inArray(students.rollNumber, rolls))
          : [];
      const byRoll = new Map(existingStudents.map((s) => [s.rollNumber.toUpperCase(), s]));

      const candidateEmails = rows
        .map((r) =>
          (r.email?.trim() || `${(r.roll_number ?? "").trim()}@student.campus.local`).toLowerCase()
        )
        .filter(Boolean);
      const existingUsers =
        candidateEmails.length > 0
          ? await db
              .select({ id: user.id, email: user.email })
              .from(user)
              .where(inArray(user.email, candidateEmails))
          : [];
      const userByEmail = new Map(existingUsers.map((u) => [u.email.toLowerCase(), u.id]));

      const studentsToInsert: Array<typeof students.$inferInsert> = [];
      const usersToInsert: Array<typeof user.$inferInsert> = [];
      const accountsToInsert: Array<typeof account.$inferInsert> = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const errs = validateMappedRow("students", r);
        if (Object.keys(errs).length > 0) {
          failed++;
          errors.push({
            rowNumber: rowOffset + i + 2,
            identifier: r.roll_number || r.full_name || "",
            reason: Object.values(errs).join("; "),
          });
          continue;
        }
        const roll = r.roll_number.trim();
        const email = (
          r.email?.trim() || `${roll.toLowerCase()}@student.campus.local`
        ).toLowerCase();
        const existingRow = byRoll.get(roll.toUpperCase());

        if (existingRow) {
          if (duplicateMode === "skip") {
            skipped++;
          } else {
            await db
              .update(students)
              .set({
                fullName: r.full_name.trim(),
                department: r.department.trim(),
                year: r.year.trim(),
                section: r.section.trim(),
                phone: r.phone?.trim() || null,
                email,
                parentPhone: r.parent_phone?.trim() || null,
                updatedAt: new Date(),
              })
              .where(eq(students.id, existingRow.id));
            if (existingRow.userId) {
              await db
                .update(user)
                .set({
                  name: r.full_name.trim(),
                  departmentName: r.department.trim(),
                  phone: r.phone?.trim() || null,
                  updatedAt: new Date(),
                })
                .where(eq(user.id, existingRow.userId));
            }
            updated++;
          }
        } else {
          let linkedUserId = userByEmail.get(email) ?? null;
          if (!linkedUserId) {
            linkedUserId = crypto.randomUUID();
            usersToInsert.push({
              id: linkedUserId,
              name: r.full_name.trim(),
              email,
              emailVerified: true,
              role: "STUDENT",
              departmentName: r.department.trim(),
              rollNumber: roll,
              phone: r.phone?.trim() || null,
              mustChangePassword: true,
              isActive: true,
            });
            accountsToInsert.push({
              id: crypto.randomUUID(),
              accountId: linkedUserId,
              providerId: "credential",
              userId: linkedUserId,
              password: defaultPassHash,
            });
            userByEmail.set(email, linkedUserId);
            createdUserIds.push(linkedUserId);
          }

          const newStudent: typeof students.$inferInsert = {
            id: crypto.randomUUID(),
            rollNumber: roll,
            fullName: r.full_name.trim(),
            department: r.department.trim(),
            year: r.year.trim(),
            section: r.section.trim(),
            phone: r.phone?.trim() || null,
            email,
            parentPhone: r.parent_phone?.trim() || null,
            userId: linkedUserId,
            importBatchId: batchId,
          };
          studentsToInsert.push(newStudent);
          byRoll.set(roll.toUpperCase(), newStudent as typeof existingStudents[number]);
          inserted++;
        }
      }

      if (usersToInsert.length > 0) {
        await db.insert(user).values(usersToInsert);
        await db.insert(account).values(accountsToInsert);
      }
      if (studentsToInsert.length > 0) {
        await db.insert(students).values(studentsToInsert);
      }
    } else if (dataset === "staff") {
      const empIds = rows.map((r) => (r.employee_id ?? "").trim()).filter(Boolean);
      const existingStaff =
        empIds.length > 0
          ? await db.select().from(staff).where(inArray(staff.employeeId, empIds))
          : [];
      const byEmp = new Map(existingStaff.map((s) => [s.employeeId.toUpperCase(), s]));
      const toInsert: Array<typeof staff.$inferInsert> = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const errs = validateMappedRow("staff", r);
        if (Object.keys(errs).length > 0) {
          failed++;
          errors.push({
            rowNumber: rowOffset + i + 2,
            identifier: r.employee_id || r.full_name || "",
            reason: Object.values(errs).join("; "),
          });
          continue;
        }
        const empId = r.employee_id.trim();
        const existingRow = byEmp.get(empId.toUpperCase());
        if (existingRow) {
          if (duplicateMode === "skip") {
            skipped++;
          } else {
            await db
              .update(staff)
              .set({
                fullName: r.full_name.trim(),
                department: r.department.trim(),
                designation: r.designation?.trim() || null,
                phone: r.phone?.trim() || null,
                email: r.email?.trim().toLowerCase() || null,
                updatedAt: new Date(),
              })
              .where(eq(staff.id, existingRow.id));
            updated++;
          }
        } else {
          const item: typeof staff.$inferInsert = {
            id: crypto.randomUUID(),
            employeeId: empId,
            fullName: r.full_name.trim(),
            department: r.department.trim(),
            designation: r.designation?.trim() || null,
            phone: r.phone?.trim() || null,
            email: r.email?.trim().toLowerCase() || null,
            importBatchId: batchId,
          };
          toInsert.push(item);
          byEmp.set(empId.toUpperCase(), item as typeof existingStaff[number]);
          inserted++;
        }
      }
      if (toInsert.length > 0) {
        await db.insert(staff).values(toInsert);
      }
    } else if (dataset === "latecomers") {
      const rolls = rows.map((r) => (r.roll_number ?? "").trim()).filter(Boolean);
      const studentRows =
        rolls.length > 0
          ? await db.select().from(students).where(inArray(students.rollNumber, rolls))
          : [];
      const studentByRoll = new Map(
        studentRows.map((s) => [s.rollNumber.toUpperCase(), s])
      );
      const existingLate =
        rolls.length > 0
          ? await db
              .select()
              .from(latecomers)
              .where(inArray(latecomers.rollNumber, rolls))
          : [];
      const byKey = new Map(
        existingLate.map((l) => [
          `${l.rollNumber.toUpperCase()}__${l.date}__${l.arrivalTime}`,
          l,
        ])
      );
      const toInsert: Array<typeof latecomers.$inferInsert> = [];
      const touchedStudents = new Set<string>();

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const errs = validateMappedRow("latecomers", r);
        if (Object.keys(errs).length > 0) {
          failed++;
          errors.push({
            rowNumber: rowOffset + i + 2,
            identifier: r.roll_number || "",
            reason: Object.values(errs).join("; "),
          });
          continue;
        }
        const roll = r.roll_number.trim();
        const studentRec = studentByRoll.get(roll.toUpperCase());
        if (!studentRec) {
          failed++;
          errors.push({
            rowNumber: rowOffset + i + 2,
            identifier: roll,
            reason: `Student with roll_number "${roll}" not found (needed to auto-fill department)`,
          });
          continue;
        }

        const normDate = parseFlexibleDate(r.date)!;
        const normTime = parseFlexibleTime(r.arrival_time)!;
        const collected = parseFlexibleBoolean(r.id_card_collected);
        const returned = parseFlexibleBoolean(r.id_card_returned);
        const collectedTime = r.id_card_collected_time
          ? parseFlexibleTime(r.id_card_collected_time)
          : null;
        const returnedTime = r.id_card_returned_time
          ? parseFlexibleTime(r.id_card_returned_time)
          : null;
        const status: "LATE_RECORDED" | "ID_COLLECTED" | "ID_RETURNED" = returned
          ? "ID_RETURNED"
          : collected
          ? "ID_COLLECTED"
          : "LATE_RECORDED";

        const key = `${roll.toUpperCase()}__${normDate}__${normTime}`;
        const existingRow = byKey.get(key);
        if (existingRow) {
          if (duplicateMode === "skip") {
            skipped++;
          } else {
            await db
              .update(latecomers)
              .set({
                reason: r.reason?.trim() || null,
                status,
                idCardCollected: collected || returned,
                idCardCollectedTime: collectedTime,
                idCardReturned: returned,
                idCardReturnedTime: returnedTime,
                updatedAt: new Date(),
              })
              .where(eq(latecomers.id, existingRow.id));
            updated++;
          }
        } else {
          const item: typeof latecomers.$inferInsert = {
            id: crypto.randomUUID(),
            rollNumber: roll,
            studentName: studentRec.fullName,
            department: studentRec.department,
            year: studentRec.year,
            section: studentRec.section,
            date: normDate,
            arrivalTime: normTime,
            reason: r.reason?.trim() || null,
            status,
            idCardCollected: collected || returned,
            idCardCollectedTime: collectedTime,
            idCardReturned: returned,
            idCardReturnedTime: returnedTime,
            recordedById: session.user.id,
            importBatchId: batchId,
          };
          toInsert.push(item);
          byKey.set(key, item as typeof existingLate[number]);
          touchedStudents.add(roll);
          inserted++;
        }
      }

      if (toInsert.length > 0) {
        await db.insert(latecomers).values(toInsert);

        // Threshold alert to HODs
        const settings = await getCampusSettings();
        const threshold = settings?.lateThresholdCount ?? 3;
        const windowDays = settings?.lateThresholdDays ?? 30;
        const cutoff = new Date(Date.now() - windowDays * 86400 * 1000)
          .toISOString()
          .slice(0, 10);

        for (const roll of touchedStudents) {
          const stu = studentByRoll.get(roll.toUpperCase());
          if (!stu) continue;
          const [{ count }] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(latecomers)
            .where(
              and(eq(latecomers.rollNumber, roll), gte(latecomers.date, cutoff))
            );
          if ((count ?? 0) >= threshold) {
            await notifyDepartmentHod(stu.department, {
              title: "Repeated latecomer alert",
              message: `${stu.fullName} (${stu.rollNumber}) has ${count} late arrivals in the last ${windowDays} days.`,
              type: "warning",
              link: "/latecomers",
            });
          }
        }
      }
    } else if (dataset === "classrooms") {
      const existing = await db.select().from(classrooms);
      const byKey = new Map(
        existing.map((c) => [
          `${c.blockName.toUpperCase()}__${c.roomNumberOrName.toUpperCase()}`,
          c,
        ])
      );
      const toInsert: Array<typeof classrooms.$inferInsert> = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const errs = validateMappedRow("classrooms", r);
        if (Object.keys(errs).length > 0) {
          failed++;
          errors.push({
            rowNumber: rowOffset + i + 2,
            identifier: `${r.block_name || ""} ${r.room_number_or_name || ""}`.trim(),
            reason: Object.values(errs).join("; "),
          });
          continue;
        }
        const block = r.block_name.trim();
        const roomNo = r.room_number_or_name.trim();
        const facs = (r.facilities ?? "")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean);
        const key = `${block.toUpperCase()}__${roomNo.toUpperCase()}`;
        const existingRow = byKey.get(key);

        if (existingRow) {
          if (duplicateMode === "skip") {
            skipped++;
          } else {
            await db
              .update(classrooms)
              .set({
                floor: r.floor.trim(),
                type: r.type.trim().toLowerCase(),
                seatingCapacity: Math.round(Number(r.seating_capacity)),
                facilities: facs,
                updatedAt: new Date(),
              })
              .where(eq(classrooms.id, existingRow.id));
            updated++;
          }
        } else {
          const item: typeof classrooms.$inferInsert = {
            id: crypto.randomUUID(),
            blockName: block,
            floor: r.floor.trim(),
            roomNumberOrName: roomNo,
            type: r.type.trim().toLowerCase(),
            seatingCapacity: Math.round(Number(r.seating_capacity)),
            facilities: facs,
            importBatchId: batchId,
          };
          toInsert.push(item);
          byKey.set(key, item as typeof existing[number]);
          inserted++;
        }
      }
      if (toInsert.length > 0) {
        await db.insert(classrooms).values(toInsert);
      }
    } else if (dataset === "halls") {
      const existing = await db.select().from(halls);
      const byKey = new Map(
        existing.map((h) => [`${h.block.toUpperCase()}__${h.hallName.toUpperCase()}`, h])
      );
      const toInsert: Array<typeof halls.$inferInsert> = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const errs = validateMappedRow("halls", r);
        if (Object.keys(errs).length > 0) {
          failed++;
          errors.push({
            rowNumber: rowOffset + i + 2,
            identifier: r.hall_name || "",
            reason: Object.values(errs).join("; "),
          });
          continue;
        }
        const block = r.block.trim();
        const hallName = r.hall_name.trim();
        const facs = (r.facilities ?? "")
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean);
        const key = `${block.toUpperCase()}__${hallName.toUpperCase()}`;
        const existingRow = byKey.get(key);

        if (existingRow) {
          if (duplicateMode === "skip") {
            skipped++;
          } else {
            await db
              .update(halls)
              .set({
                capacity: Math.round(Number(r.capacity)),
                facilities: facs,
                updatedAt: new Date(),
              })
              .where(eq(halls.id, existingRow.id));
            updated++;
          }
        } else {
          const item: typeof halls.$inferInsert = {
            id: crypto.randomUUID(),
            hallName,
            block,
            capacity: Math.round(Number(r.capacity)),
            facilities: facs,
            importBatchId: batchId,
          };
          toInsert.push(item);
          byKey.set(key, item as typeof existing[number]);
          inserted++;
        }
      }
      if (toInsert.length > 0) {
        await db.insert(halls).values(toInsert);
      }
    } else if (dataset === "timetables") {
      const existing = await db.select().from(timetables);
      const byKey = new Map(
        existing.map((t) => [
          `${t.room.toUpperCase()}__${t.day}__${t.startTime}`,
          t,
        ])
      );
      const toInsert: Array<typeof timetables.$inferInsert> = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const errs = validateMappedRow("timetables", r);
        if (Object.keys(errs).length > 0) {
          failed++;
          errors.push({
            rowNumber: rowOffset + i + 2,
            identifier: `${r.room || ""} ${r.day || ""}`.trim(),
            reason: Object.values(errs).join("; "),
          });
          continue;
        }
        const room = r.room.trim();
        const day = normalizeDay(r.day)!;
        const startTime = parseFlexibleTime(r.start_time)!;
        const endTime = parseFlexibleTime(r.end_time)!;
        const key = `${room.toUpperCase()}__${day}__${startTime}`;
        const existingRow = byKey.get(key);

        if (existingRow) {
          if (duplicateMode === "skip") {
            skipped++;
          } else {
            await db
              .update(timetables)
              .set({
                endTime,
                className: r.class.trim(),
                faculty: r.faculty.trim(),
                updatedAt: new Date(),
              })
              .where(eq(timetables.id, existingRow.id));
            updated++;
          }
        } else {
          const item: typeof timetables.$inferInsert = {
            id: crypto.randomUUID(),
            room,
            day,
            startTime,
            endTime,
            className: r.class.trim(),
            faculty: r.faculty.trim(),
            importBatchId: batchId,
          };
          toInsert.push(item);
          byKey.set(key, item as typeof existing[number]);
          inserted++;
        }
      }
      if (toInsert.length > 0) {
        await db.insert(timetables).values(toInsert);
      }
    }

    // Accumulate batch counters
    const currentBatch = await db
      .select()
      .from(importBatches)
      .where(eq(importBatches.id, batchId))
      .limit(1);

    const prev = currentBatch[0];
    const mergedUserIds = [
      ...(prev?.createdUserIds ?? []),
      ...createdUserIds,
    ];

    await db
      .update(importBatches)
      .set({
        insertedCount: (prev?.insertedCount ?? 0) + inserted,
        updatedCount: (prev?.updatedCount ?? 0) + updated,
        skippedCount: (prev?.skippedCount ?? 0) + skipped,
        failedCount: (prev?.failedCount ?? 0) + failed,
        createdUserIds: mergedUserIds,
      })
      .where(eq(importBatches.id, batchId));

    if (isLastBatch) {
      await logAudit({
        actorId: session.user.id,
        actorName: session.user.name,
        actorEmail: session.user.email,
        actorRole: session.user.role,
        action: "BULK_IMPORT_COMPLETED",
        module: "IMPORTS",
        targetType: dataset,
        targetId: batchId,
        details: {
          dataset,
          fileName,
          totalRows,
          inserted: (prev?.insertedCount ?? 0) + inserted,
          updated: (prev?.updatedCount ?? 0) + updated,
          skipped: (prev?.skippedCount ?? 0) + skipped,
          failed: (prev?.failedCount ?? 0) + failed,
        },
      });
    }

    return NextResponse.json({
      batchId,
      inserted,
      updated,
      skipped,
      failed,
      errors,
    });
  } catch (err) {
    console.error("Batch import error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Batch failed" },
      { status: 500 }
    );
  }
}
