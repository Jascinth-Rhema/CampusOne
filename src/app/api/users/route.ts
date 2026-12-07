import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "better-auth/crypto";
import { getServerSession } from "@/lib/session";
import { db, user, account, departments, type UserRole } from "@/db";
import { ALL_ROLES, ROLE_META } from "@/lib/roles";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const createUserSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(ALL_ROLES as [UserRole, ...UserRole[]]),
  departmentName: z.string().optional().nullable(),
  rollNumber: z.string().optional().nullable(),
  employeeId: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  designation: z.string().optional().nullable(),
  mustChangePassword: z.boolean().optional(),
});

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const roleFilter = searchParams.get("role")?.trim() ?? "";
  const deptFilter = searchParams.get("department")?.trim() ?? "";
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 25)));
  const offset = (page - 1) * limit;

  const conditions = [];
  if (session.user.role === "HOD") {
    if (session.user.departmentName) {
      conditions.push(eq(user.departmentName, session.user.departmentName));
    } else {
      return NextResponse.json({
        users: [],
        total: 0,
        page,
        limit,
        departments: [],
      });
    }
  } else if (deptFilter && deptFilter !== "ALL") {
    conditions.push(eq(user.departmentName, deptFilter));
  }

  if (roleFilter && roleFilter !== "ALL") {
    conditions.push(eq(user.role, roleFilter as UserRole));
  }

  if (q) {
    conditions.push(
      or(
        ilike(user.name, `%${q}%`),
        ilike(user.email, `%${q}%`),
        ilike(user.rollNumber, `%${q}%`),
        ilike(user.employeeId, `%${q}%`)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, countRows, deptRows] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        departmentName: user.departmentName,
        rollNumber: user.rollNumber,
        employeeId: user.employeeId,
        phone: user.phone,
        designation: user.designation,
        mustChangePassword: user.mustChangePassword,
        isActive: user.isActive,
        createdAt: user.createdAt,
      })
      .from(user)
      .where(whereClause)
      .orderBy(desc(user.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(user)
      .where(whereClause),
    db.select({ id: departments.id, name: departments.departmentName, code: departments.departmentCode }).from(departments),
  ]);

  return NextResponse.json({
    users: rows,
    total: countRows[0]?.count ?? 0,
    page,
    limit,
    departments: deptRows,
  });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid user data" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const email = data.email.trim().toLowerCase();

  if (ROLE_META[data.role].needsDepartment && !data.departmentName?.trim()) {
    return NextResponse.json(
      { error: `Department is required for ${ROLE_META[data.role].label}` },
      { status: 400 }
    );
  }

  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (existing[0]) {
    return NextResponse.json(
      { error: "A user with this email already exists" },
      { status: 409 }
    );
  }

  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(data.password);

  await db.insert(user).values({
    id: userId,
    name: data.name.trim(),
    email,
    emailVerified: true,
    role: data.role,
    departmentName: data.departmentName?.trim() || null,
    rollNumber: data.rollNumber?.trim() || null,
    employeeId: data.employeeId?.trim() || null,
    phone: data.phone?.trim() || null,
    designation: data.designation?.trim() || null,
    mustChangePassword: data.mustChangePassword ?? true,
    isActive: true,
  });

  await db.insert(account).values({
    id: crypto.randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
  });

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "USER_CREATED",
    module: "USERS",
    targetType: "user",
    targetId: userId,
    details: { email, role: data.role, department: data.departmentName ?? null },
  });

  return NextResponse.json({ success: true, id: userId }, { status: 201 });
}
