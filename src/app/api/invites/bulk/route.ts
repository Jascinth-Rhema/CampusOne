import { NextResponse } from "next/server";
import crypto from "crypto";
import { getServerSession } from "@/lib/session";
import { db, invites, user, type UserRole } from "@/db";
import { ALL_ROLES, ROLE_META, canInviteRole } from "@/lib/roles";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const ROLE_ALIASES: Record<string, UserRole> = {
  SUPER_ADMIN: "SUPER_ADMIN",
  "SUPER ADMIN": "SUPER_ADMIN",
  CAMPUS_ADMIN: "CAMPUS_ADMIN",
  "CAMPUS ADMIN": "CAMPUS_ADMIN",
  "CAMPUS ADMINISTRATOR": "CAMPUS_ADMIN",
  HOD: "HOD",
  FACULTY_STAFF: "FACULTY_STAFF",
  "FACULTY/STAFF": "FACULTY_STAFF",
  "FACULTY / STAFF": "FACULTY_STAFF",
  FACULTY: "FACULTY_STAFF",
  STAFF: "FACULTY_STAFF",
  STUDENT: "STUDENT",
  SECURITY: "SECURITY",
  "SECURITY PERSONNEL": "SECURITY",
  MAINTENANCE: "MAINTENANCE",
  "MAINTENANCE STAFF": "MAINTENANCE",
  EVENT_COORDINATOR: "EVENT_COORDINATOR",
  "EVENT COORDINATOR": "EVENT_COORDINATOR",
};

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const csvText = typeof body.csvText === "string" ? body.csvText : "";
  if (!csvText.trim()) {
    return NextResponse.json({ error: "CSV content is empty" }, { status: 400 });
  }

  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l: string) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return NextResponse.json(
      { error: "CSV must include header row (name,email,role,department) and at least one data row" },
      { status: 400 }
    );
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
  const nameIdx = headers.indexOf("name");
  const emailIdx = headers.indexOf("email");
  const roleIdx = headers.indexOf("role");
  const deptIdx = headers.indexOf("department");

  if (nameIdx === -1 || emailIdx === -1 || roleIdx === -1) {
    return NextResponse.json(
      { error: "CSV header must contain name, email, role (and optional department)" },
      { status: 400 }
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const created: Array<{
    name: string;
    email: string;
    role: string;
    department: string;
    joinUrl: string;
  }> = [];
  const errors: Array<{ row: number; email: string; reason: string }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const name = (cols[nameIdx] ?? "").trim();
    const email = (cols[emailIdx] ?? "").trim().toLowerCase();
    const rawRole = (cols[roleIdx] ?? "").trim().toUpperCase();
    const dept = deptIdx >= 0 ? (cols[deptIdx] ?? "").trim() : "";

    const role = ROLE_ALIASES[rawRole] ?? (ALL_ROLES.includes(rawRole as UserRole) ? (rawRole as UserRole) : undefined);

    if (!name || !email || !email.includes("@")) {
      errors.push({ row: i + 1, email, reason: "Missing valid name or email" });
      continue;
    }
    if (!role) {
      errors.push({ row: i + 1, email, reason: `Unknown role "${cols[roleIdx]}"` });
      continue;
    }
    if (!canInviteRole(session.user.role, role)) {
      errors.push({
        row: i + 1,
        email,
        reason: `Not allowed to invite ${ROLE_META[role].label}`,
      });
      continue;
    }
    if (ROLE_META[role].needsDepartment && !dept) {
      errors.push({
        row: i + 1,
        email,
        reason: `Department is required for ${ROLE_META[role].label}`,
      });
      continue;
    }

    const existing = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    if (existing[0]) {
      errors.push({ row: i + 1, email, reason: "User already exists" });
      continue;
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await db.insert(invites).values({
      id: crypto.randomUUID(),
      name,
      email,
      role,
      departmentName: dept || null,
      token,
      status: "PENDING",
      invitedById: session.user.id,
      invitedByName: session.user.name,
      expiresAt,
    });

    created.push({
      name,
      email,
      role: ROLE_META[role].label,
      department: dept,
      joinUrl: `${baseUrl}/join/${token}`,
    });
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "BULK_INVITE_CREATED",
    module: "INVITES",
    details: { createdCount: created.length, errorCount: errors.length },
  });

  return NextResponse.json({ created, errors });
}
