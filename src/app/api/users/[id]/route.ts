import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "better-auth/crypto";
import { getServerSession } from "@/lib/session";
import { db, user, account, session as sessionTable, type UserRole } from "@/db";
import { ALL_ROLES } from "@/lib/roles";
import { and, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const patchUserSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  role: z.enum(ALL_ROLES as [UserRole, ...UserRole[]]).optional(),
  departmentName: z.string().nullable().optional(),
  rollNumber: z.string().nullable().optional(),
  employeeId: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  designation: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  resetPassword: z.string().min(6).optional(),
  mustChangePassword: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await db.select().from(user).where(eq(user.id, id)).limit(1);
  if (!existing[0]) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (id === session.user.id && data.isActive === false) {
    return NextResponse.json(
      { error: "You cannot deactivate your own Super Admin account" },
      { status: 400 }
    );
  }

  const updateFields: Record<string, unknown> = { updatedAt: new Date() };
  if (data.name !== undefined) updateFields.name = data.name.trim();
  if (data.role !== undefined) updateFields.role = data.role;
  if (data.departmentName !== undefined)
    updateFields.departmentName = data.departmentName?.trim() || null;
  if (data.rollNumber !== undefined)
    updateFields.rollNumber = data.rollNumber?.trim() || null;
  if (data.employeeId !== undefined)
    updateFields.employeeId = data.employeeId?.trim() || null;
  if (data.phone !== undefined) updateFields.phone = data.phone?.trim() || null;
  if (data.designation !== undefined)
    updateFields.designation = data.designation?.trim() || null;
  if (data.isActive !== undefined) updateFields.isActive = data.isActive;
  if (data.mustChangePassword !== undefined)
    updateFields.mustChangePassword = data.mustChangePassword;

  if (data.resetPassword) {
    const newHash = await hashPassword(data.resetPassword);
    const acc = await db
      .select()
      .from(account)
      .where(and(eq(account.userId, id), eq(account.providerId, "credential")))
      .limit(1);
    if (acc[0]) {
      await db
        .update(account)
        .set({ password: newHash, updatedAt: new Date() })
        .where(eq(account.id, acc[0].id));
    } else {
      await db.insert(account).values({
        id: crypto.randomUUID(),
        accountId: id,
        providerId: "credential",
        userId: id,
        password: newHash,
      });
    }
    updateFields.mustChangePassword = true;
  }

  await db.update(user).set(updateFields).where(eq(user.id, id));

  if (data.isActive === false) {
    await db.delete(sessionTable).where(eq(sessionTable.userId, id));
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: data.resetPassword
      ? "USER_PASSWORD_RESET"
      : data.role && data.role !== existing[0].role
      ? "USER_ROLE_CHANGED"
      : "USER_UPDATED",
    module: "USERS",
    targetType: "user",
    targetId: id,
    details: {
      targetEmail: existing[0].email,
      previousRole: existing[0].role,
      newRole: data.role ?? existing[0].role,
      isActive: data.isActive ?? existing[0].isActive,
      passwordReset: Boolean(data.resetPassword),
    },
  });

  return NextResponse.json({ success: true });
}
