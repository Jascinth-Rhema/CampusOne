import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, invites, user, type UserRole } from "@/db";
import { ALL_ROLES, ROLE_META, canInviteRole } from "@/lib/roles";
import { and, desc, eq, lt } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const createInviteSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  role: z.enum(ALL_ROLES as [UserRole, ...UserRole[]]),
  departmentName: z.string().optional().nullable(),
});

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Mark any expired PENDING invites
  await db
    .update(invites)
    .set({ status: "EXPIRED" })
    .where(and(eq(invites.status, "PENDING"), lt(invites.expiresAt, new Date())));

  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get("status")?.toUpperCase();

  const rows = await db
    .select()
    .from(invites)
    .orderBy(desc(invites.createdAt));

  const filtered =
    statusFilter && statusFilter !== "ALL"
      ? rows.filter((r) => r.status === statusFilter)
      : rows;

  return NextResponse.json({ invites: filtered });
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
  const parsed = createInviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid invite details" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (!canInviteRole(session.user.role, data.role)) {
    return NextResponse.json(
      { error: `You are not permitted to invite role ${ROLE_META[data.role].label}` },
      { status: 403 }
    );
  }

  if (ROLE_META[data.role].needsDepartment && !data.departmentName?.trim()) {
    return NextResponse.json(
      { error: `Department is required when inviting ${ROLE_META[data.role].label}` },
      { status: 400 }
    );
  }

  const email = data.email.trim().toLowerCase();
  const existingUser = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (existingUser[0]) {
    return NextResponse.json(
      { error: "A user with this email already exists in CampusOne" },
      { status: 409 }
    );
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  const id = crypto.randomUUID();

  const [created] = await db
    .insert(invites)
    .values({
      id,
      name: data.name.trim(),
      email,
      role: data.role,
      departmentName: data.departmentName?.trim() || null,
      token,
      status: "PENDING",
      invitedById: session.user.id,
      invitedByName: session.user.name,
      expiresAt,
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "INVITE_CREATED",
    module: "INVITES",
    targetType: "invite",
    targetId: id,
    details: {
      inviteeEmail: email,
      role: data.role,
      department: data.departmentName ?? null,
    },
  });

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return NextResponse.json(
    {
      invite: created,
      joinUrl: `${baseUrl}/join/${token}`,
    },
    { status: 201 }
  );
}
