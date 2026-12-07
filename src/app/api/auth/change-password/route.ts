import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { getServerSession } from "@/lib/session";
import { db, account, user } from "@/db";
import { and, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const schema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(6, "Password must be at least 6 characters"),
  confirmPassword: z.string(),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  if (parsed.data.newPassword !== parsed.data.confirmPassword) {
    return NextResponse.json(
      { error: "Passwords do not match" },
      { status: 400 }
    );
  }

  const credAcc = await db
    .select()
    .from(account)
    .where(
      and(
        eq(account.userId, session.user.id),
        eq(account.providerId, "credential")
      )
    )
    .limit(1);

  if (!credAcc[0] || !credAcc[0].password) {
    return NextResponse.json(
      { error: "Credential account not found" },
      { status: 404 }
    );
  }

  // If not forced password change, require verifying current password
  if (!session.user.mustChangePassword) {
    if (!parsed.data.currentPassword) {
      return NextResponse.json(
        { error: "Current password is required" },
        { status: 400 }
      );
    }
    const valid = await verifyPassword({
      hash: credAcc[0].password,
      password: parsed.data.currentPassword,
    });
    if (!valid) {
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 400 }
      );
    }
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(account)
    .set({ password: newHash, updatedAt: new Date() })
    .where(eq(account.id, credAcc[0].id));

  await db
    .update(user)
    .set({ mustChangePassword: false, updatedAt: new Date() })
    .where(eq(user.id, session.user.id));

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "PASSWORD_CHANGED",
    module: "AUTH",
    targetType: "user",
    targetId: session.user.id,
  });

  return NextResponse.json({ success: true });
}
