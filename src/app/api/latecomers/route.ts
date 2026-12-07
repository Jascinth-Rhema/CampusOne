import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, getCampusSettings } from "@/lib/session";
import { db, latecomers, students } from "@/db";
import { and, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { createNotification, notifyDepartmentHod } from "@/lib/notifications";

function getNowInTz(timeZone: string) {
  const now = new Date();
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now); // YYYY-MM-DD
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now); // HH:mm
  return { date: dateParts, time: timeParts };
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const allowed = ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "SECURITY", "STUDENT"];
  if (!allowed.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await getCampusSettings();
  const { date: today } = getNowInTz(settings?.timeZone || "Asia/Kolkata");
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const department = searchParams.get("department")?.trim() ?? "";
  const year = searchParams.get("year")?.trim() ?? "";
  const section = searchParams.get("section")?.trim() ?? "";
  const status = searchParams.get("status")?.trim() ?? "";
  const from = searchParams.get("from")?.trim() ?? "";
  const to = searchParams.get("to")?.trim() ?? "";

  const conds = [];

  if (session.user.role === "STUDENT") {
    let myRoll = session.user.rollNumber;
    if (!myRoll) {
      const stu = await db
        .select({ rollNumber: students.rollNumber })
        .from(students)
        .where(eq(students.userId, session.user.id))
        .limit(1);
      myRoll = stu[0]?.rollNumber ?? "__NONE__";
    }
    conds.push(eq(latecomers.rollNumber, myRoll));
  } else if (session.user.role === "HOD") {
    conds.push(
      eq(latecomers.department, session.user.departmentName ?? "__NONE__")
    );
  } else if (department && department !== "ALL") {
    conds.push(eq(latecomers.department, department));
  }

  if (year && year !== "ALL") conds.push(eq(latecomers.year, year));
  if (section && section !== "ALL") conds.push(eq(latecomers.section, section));
  if (status && status !== "ALL") {
    conds.push(
      eq(
        latecomers.status,
        status as "LATE_RECORDED" | "ID_COLLECTED" | "ID_RETURNED"
      )
    );
  }
  if (from) conds.push(gte(latecomers.date, from));
  if (to) conds.push(lte(latecomers.date, to));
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
  const rows = await db
    .select()
    .from(latecomers)
    .where(where)
    .orderBy(desc(latecomers.date), desc(latecomers.arrivalTime))
    .limit(500);

  // Compute live analytics from the scoped rows
  const todayCount = rows.filter((r) => r.date === today).length;
  const pendingReturns = rows.filter(
    (r) => r.idCardCollected && !r.idCardReturned
  );

  const deptCountsMap = new Map<string, number>();
  const dailyMap = new Map<string, number>();
  const timeBucketMap = new Map<string, number>();
  const studentCountsMap = new Map<
    string,
    { rollNumber: string; studentName: string; department: string; count: number }
  >();

  for (const r of rows) {
    deptCountsMap.set(r.department, (deptCountsMap.get(r.department) ?? 0) + 1);
    dailyMap.set(r.date, (dailyMap.get(r.date) ?? 0) + 1);
    const hour = r.arrivalTime.slice(0, 2) + ":00";
    timeBucketMap.set(hour, (timeBucketMap.get(hour) ?? 0) + 1);
    const existingStu = studentCountsMap.get(r.rollNumber);
    if (existingStu) {
      existingStu.count++;
    } else {
      studentCountsMap.set(r.rollNumber, {
        rollNumber: r.rollNumber,
        studentName: r.studentName || r.rollNumber,
        department: r.department,
        count: 1,
      });
    }
  }

  const departmentChart = Array.from(deptCountsMap.entries()).map(
    ([departmentName, count]) => ({ department: departmentName, count })
  );
  const trendChart = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, count]) => ({ date, count }));
  const arrivalDistribution = Array.from(timeBucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([hour, count]) => ({ hour, count }));
  const topRepeatOffenders = Array.from(studentCountsMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const departmentsList = Array.from(new Set(rows.map((r) => r.department).filter(Boolean))).sort();
  const yearsList = Array.from(
    new Set(rows.map((r) => r.year).filter((y): y is string => Boolean(y)))
  ).sort();
  const sectionsList = Array.from(
    new Set(rows.map((r) => r.section).filter((s): s is string => Boolean(s)))
  ).sort();

  return NextResponse.json({
    records: rows,
    pendingReturns,
    today,
    facets: {
      departments: departmentsList,
      years: yearsList,
      sections: sectionsList,
    },
    analytics: {
      total: rows.length,
      todayCount,
      pendingReturnCount: pendingReturns.length,
      departmentChart,
      trendChart,
      arrivalDistribution,
      topRepeatOffenders,
    },
  });
}

const createSchema = z.object({
  rollNumber: z.string().min(1),
  reason: z.string().optional().nullable(),
  collectIdCard: z.boolean().optional().default(false),
  date: z.string().optional(),
  arrivalTime: z.string().optional(),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  let roll = parsed.data.rollNumber.trim();
  if (roll.startsWith("STUDENT:")) roll = roll.slice("STUDENT:".length).trim();

  const stuRows = await db
    .select()
    .from(students)
    .where(eq(students.rollNumber, roll))
    .limit(1);
  const stu = stuRows[0];
  if (!stu) {
    return NextResponse.json(
      { error: `Student with roll number "${roll}" not found in master data` },
      { status: 404 }
    );
  }

  const settings = await getCampusSettings();
  const nowTz = getNowInTz(settings?.timeZone || "Asia/Kolkata");
  const date = parsed.data.date?.trim() || nowTz.date;
  const arrivalTime = parsed.data.arrivalTime?.trim() || nowTz.time;
  const collected = Boolean(parsed.data.collectIdCard);

  const id = crypto.randomUUID();
  const [created] = await db
    .insert(latecomers)
    .values({
      id,
      rollNumber: stu.rollNumber,
      studentName: stu.fullName,
      department: stu.department,
      year: stu.year,
      section: stu.section,
      date,
      arrivalTime,
      reason: parsed.data.reason?.trim() || null,
      status: collected ? "ID_COLLECTED" : "LATE_RECORDED",
      idCardCollected: collected,
      idCardCollectedTime: collected ? arrivalTime : null,
      idCardReturned: false,
      recordedById: session.user.id,
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: collected ? "LATECOMER_AND_ID_COLLECTED" : "LATECOMER_RECORDED",
    module: "LATECOMERS",
    targetType: "latecomer",
    targetId: id,
    details: { rollNumber: stu.rollNumber, department: stu.department, date, arrivalTime },
  });

  if (stu.userId) {
    await createNotification({
      userId: stu.userId,
      title: collected ? "Your ID card was collected" : "Late arrival recorded",
      message: collected
        ? `Security recorded your late arrival at ${arrivalTime} on ${date} and collected your ID card.`
        : `Your late arrival was recorded at ${arrivalTime} on ${date}.`,
      type: "warning",
      link: "/latecomers",
    });
  }

  // Repeated latecomer threshold monitoring
  const threshold = settings?.lateThresholdCount ?? 3;
  const windowDays = settings?.lateThresholdDays ?? 30;
  const cutoff = new Date(Date.now() - windowDays * 86400 * 1000)
    .toISOString()
    .slice(0, 10);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(latecomers)
    .where(
      and(eq(latecomers.rollNumber, stu.rollNumber), gte(latecomers.date, cutoff))
    );

  if ((count ?? 0) >= threshold) {
    await notifyDepartmentHod(stu.department, {
      title: "Repeated latecomer alert",
      message: `${stu.fullName} (${stu.rollNumber}) reached ${count} late arrivals in the last ${windowDays} days.`,
      type: "warning",
      link: "/latecomers",
    });
  }

  return NextResponse.json({ record: created }, { status: 201 });
}
