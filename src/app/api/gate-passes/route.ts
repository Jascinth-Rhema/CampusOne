import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, getCampusSettings } from "@/lib/session";
import { db, gatePasses, geoFences, students, user } from "@/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import {
  createNotification,
  notifyDepartmentHod,
  notifyRoles,
} from "@/lib/notifications";
import { isPointInsideAnyFence } from "@/lib/geofence";
import {
  generateNextPassNumber,
  getGateSettings,
  runGatePassMaintenance,
} from "@/lib/gate-pass";

function isWithinGateHours(
  dt: Date,
  openTime: string,
  closeTime: string,
  timeZone: string
): boolean {
  const hhmm = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(dt);
  return hhmm >= openTime && hhmm <= closeTime;
}

function isDuringClassPeriod(
  dt: Date,
  classPeriods: Array<{
    name: string;
    startTime: string;
    endTime: string;
    days: string[];
  }>,
  timeZone: string
) {
  if (!classPeriods.length) return null;
  const hhmm = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(dt);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(dt);
  for (const p of classPeriods) {
    const dayMatch =
      p.days.length === 0 ||
      p.days.some((d) => d.toLowerCase().startsWith(weekday.toLowerCase()));
    if (dayMatch && p.startTime <= hhmm && p.endTime > hhmm) {
      return p;
    }
  }
  return null;
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.user.isActive) {
    return NextResponse.json(
      { error: "Inactive accounts cannot access gate passes" },
      { status: 403 }
    );
  }

  await runGatePassMaintenance();

  const { searchParams } = new URL(req.url);
  const mineOnly = searchParams.get("mine") === "1";

  const rows = await db
    .select()
    .from(gatePasses)
    .orderBy(desc(gatePasses.createdAt))
    .limit(500);

  const role = session.user.role;
  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";

  const scoped = rows.filter((p) => {
    if (mineOnly) return p.requesterId === session.user.id;
    if (role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN") return true;
    if (p.requesterId === session.user.id) return true;
    if (role === "SECURITY") {
      return ["approved", "out", "returned", "overdue", "expired"].includes(
        p.status
      );
    }
    if (role === "HOD" || role === "FACULTY_STAFF") {
      if (role === "FACULTY_STAFF" && p.requesterType !== "student") {
        return false;
      }
      if (!myDept) return true;
      return (p.departmentName?.trim().toLowerCase() ?? "") === myDept;
    }
    return false;
  });

  return NextResponse.json({ passes: scoped });
}

const createSchema = z.object({
  passType: z.enum([
    "early_leave",
    "medical",
    "official_duty",
    "personal",
    "emergency",
  ]),
  reason: z.string().min(3, "Reason must be at least 3 characters"),
  outTimeRequested: z.string().min(10, "Valid out time is required"),
  expectedReturnTime: z.string().nullable().optional(),
  parentContact: z.string().optional().nullable(),
  classGroupId: z.string().optional().nullable(),
  lat: z.number().optional().nullable(),
  lng: z.number().optional().nullable(),
  accuracy: z.number().optional().nullable(),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.user.isActive) {
    return NextResponse.json(
      { error: "Inactive users cannot request gate passes" },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const outDt = new Date(parsed.data.outTimeRequested);
  if (Number.isNaN(outDt.getTime())) {
    return NextResponse.json(
      { error: "Invalid outTimeRequested format" },
      { status: 400 }
    );
  }

  // Must not be in the past (5-minute tolerance for form submission)
  if (outDt.getTime() < Date.now() - 5 * 60 * 1000) {
    return NextResponse.json(
      { error: "Out time cannot be in the past" },
      { status: 400 }
    );
  }

  const [campusSettings, gSettings] = await Promise.all([
    getCampusSettings(),
    getGateSettings(),
  ]);

  const tz = campusSettings?.timeZone || "Asia/Kolkata";

  // Check gate hours
  if (
    !isWithinGateHours(
      outDt,
      gSettings.gateOpenTime,
      gSettings.gateCloseTime,
      tz
    )
  ) {
    return NextResponse.json(
      {
        error: `Requested out time must be within gate hours (${gSettings.gateOpenTime}–${gSettings.gateCloseTime}).`,
      },
      { status: 400 }
    );
  }

  // Validate expected return time & max duration
  let returnDt: Date | null = null;
  if (parsed.data.expectedReturnTime) {
    returnDt = new Date(parsed.data.expectedReturnTime);
    if (Number.isNaN(returnDt.getTime())) {
      return NextResponse.json(
        { error: "Invalid expectedReturnTime format" },
        { status: 400 }
      );
    }
    if (returnDt.getTime() <= outDt.getTime()) {
      return NextResponse.json(
        { error: "Expected return time must be after out time" },
        { status: 400 }
      );
    }
    const maxHours = gSettings.maxPassDurationHours ?? 12;
    const diffHours = (returnDt.getTime() - outDt.getTime()) / (3600 * 1000);
    if (diffHours > maxHours) {
      return NextResponse.json(
        {
          error: `Pass duration (${diffHours.toFixed(1)}h) exceeds max allowed ${maxHours} hours.`,
        },
        { status: 400 }
      );
    }
  }

  // No other active pass
  const existingActive = await db
    .select({ id: gatePasses.id, passNumber: gatePasses.passNumber, status: gatePasses.status })
    .from(gatePasses)
    .where(
      and(
        eq(gatePasses.requesterId, session.user.id),
        inArray(gatePasses.status, ["pending", "approved", "out", "overdue"])
      )
    )
    .limit(1);

  if (existingActive[0]) {
    return NextResponse.json(
      {
        error: `You already have an active pass (${existingActive[0].passNumber} — ${existingActive[0].status}).`,
      },
      { status: 409 }
    );
  }

  // Class period check (for students if configured in campus settings, unless emergency)
  const isStudent = session.user.role === "STUDENT";
  if (isStudent && parsed.data.passType !== "emergency") {
    const activePeriod = isDuringClassPeriod(
      outDt,
      campusSettings?.classPeriods ?? [],
      tz
    );
    if (activePeriod) {
      return NextResponse.json(
        {
          error: `Pass refused during active class period "${activePeriod.name}" (${activePeriod.startTime}–${activePeriod.endTime}).`,
        },
        { status: 400 }
      );
    }
  }

  // Geo-fence check: if active campus_boundary polygons exist, requester must be inside
  const boundaries = await db
    .select()
    .from(geoFences)
    .where(and(eq(geoFences.type, "campus_boundary"), eq(geoFences.isActive, true)));

  if (boundaries.length > 0) {
    const { lat, lng, accuracy } = parsed.data;
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      return NextResponse.json(
        {
          error:
            "Campus location verification is required to submit a gate pass request.",
        },
        { status: 400 }
      );
    }
    const maxAcc = gSettings.gpsMaxAccuracyM ?? 50;
    if (typeof accuracy === "number" && accuracy > maxAcc) {
      return NextResponse.json(
        {
          error: `GPS accuracy (${Math.round(accuracy)}m) is worse than ${maxAcc}m. Please move to open sky and retry.`,
        },
        { status: 400 }
      );
    }
    if (!isPointInsideAnyFence(lat, lng, boundaries)) {
      return NextResponse.json(
        {
          error:
            "Gate pass requests can only be submitted from inside the campus boundary.",
        },
        { status: 403 }
      );
    }
  }

  let stuRow: typeof students.$inferSelect | undefined;
  if (isStudent) {
    const s = await db
      .select()
      .from(students)
      .where(eq(students.userId, session.user.id))
      .limit(1);
    stuRow = s[0];
  }

  const parentContact =
    parsed.data.parentContact?.trim() || stuRow?.parentPhone || null;
  if (isStudent && !parentContact) {
    return NextResponse.json(
      { error: "Parent contact phone is required for student gate passes" },
      { status: 400 }
    );
  }

  const deptName = stuRow?.department || session.user.departmentName || null;
  const classGroup =
    parsed.data.classGroupId?.trim() ||
    (stuRow ? `${stuRow.year}-${stuRow.section}` : null);

  const id = crypto.randomUUID();
  const passNumber = await generateNextPassNumber();
  const qrSecret = crypto.randomBytes(24).toString("hex");

  const [created] = await db
    .insert(gatePasses)
    .values({
      id,
      passNumber,
      requesterId: session.user.id,
      requesterName: session.user.name,
      requesterEmail: session.user.email,
      requesterPhoto: session.user.image || null,
      rollNumber: stuRow?.rollNumber || session.user.rollNumber || null,
      requesterType: isStudent ? "student" : "staff",
      departmentId: session.user.departmentId || null,
      departmentName: deptName,
      classGroupId: classGroup,
      passType: parsed.data.passType,
      reason: parsed.data.reason.trim(),
      parentContact,
      outTimeRequested: outDt,
      expectedReturnTime: returnDt,
      status: "pending",
      qrSecret,
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "GATE_PASS_REQUESTED",
    module: "GATE_PASS",
    targetType: "gate_pass",
    targetId: id,
    details: { passNumber, passType: parsed.data.passType, deptName },
  });

  // Notify correct approver(s)
  const urgentTag =
    parsed.data.passType === "emergency" || parsed.data.passType === "medical"
      ? "[PRIORITY] "
      : "";

  if (isStudent) {
    const advisors = await db
      .select({ id: user.id, departmentName: user.departmentName })
      .from(user)
      .where(inArray(user.role, ["FACULTY_STAFF"]));
    for (const adv of advisors) {
      if (
        !deptName ||
        !adv.departmentName ||
        adv.departmentName.trim().toLowerCase() === deptName.trim().toLowerCase()
      ) {
        await createNotification({
          userId: adv.id,
          title: `${urgentTag}New student gate pass request`,
          message: `${session.user.name} (${passNumber}) requested ${parsed.data.passType.replace("_", " ")} pass.`,
          type: urgentTag ? "warning" : "info",
          link: "/gate-pass/approvals",
        });
      }
    }
    if (deptName) {
      await notifyDepartmentHod(deptName, {
        title: `${urgentTag}New student gate pass request`,
        message: `${session.user.name} (${passNumber}) requested ${parsed.data.passType.replace("_", " ")} pass.`,
        type: urgentTag ? "warning" : "info",
        link: "/gate-pass/approvals",
      });
    } else {
      await notifyRoles(["HOD"], {
        title: `${urgentTag}New student gate pass request`,
        message: `${session.user.name} (${passNumber}) requested a gate pass.`,
        type: urgentTag ? "warning" : "info",
        link: "/gate-pass/approvals",
      });
    }
  } else if (session.user.role === "HOD") {
    await notifyRoles(["CAMPUS_ADMIN"], {
      title: `${urgentTag}HOD gate pass request`,
      message: `${session.user.name} (${passNumber}) requested ${parsed.data.passType.replace("_", " ")} pass.`,
      type: urgentTag ? "warning" : "info",
      link: "/gate-pass/approvals",
    });
  } else {
    // Staff pass -> HOD (or Campus Admin if no dept)
    if (deptName) {
      await notifyDepartmentHod(deptName, {
        title: `${urgentTag}Staff gate pass request`,
        message: `${session.user.name} (${passNumber}) requested ${parsed.data.passType.replace("_", " ")} pass.`,
        type: urgentTag ? "warning" : "info",
        link: "/gate-pass/approvals",
      });
    } else {
      await notifyRoles(["CAMPUS_ADMIN"], {
        title: `${urgentTag}Staff gate pass request`,
        message: `${session.user.name} (${passNumber}) requested a gate pass.`,
        type: urgentTag ? "warning" : "info",
        link: "/gate-pass/approvals",
      });
    }
  }

  return NextResponse.json({ pass: created }, { status: 201 });
}
