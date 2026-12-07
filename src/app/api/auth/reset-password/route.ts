import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "better-auth/crypto";
import { db, account, user, verification } from "@/db";
import { and, eq, gt } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const schema = z.object({
  token: z.string().min(10),
  password: z.string().min(6, "Password must be at least 6 characters"),
  confirmPassword: z.string(),
});

export async function POST(req: Request) {
  const rl = checkRateLimit(`reset-pw:${getClientIp(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many password reset attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return NextResponse.json({ error: "Passwords do not match" }, { status: 400 });
  }

  const verRows = await db
    .select()
    .from(verification)
    .where(
      and(
        eq(verification.value, parsed.data.token),
        gt(verification.expiresAt, new Date())
      )
    )
    .limit(1);

  const ver = verRows[0];
  if (!ver || !ver.identifier.startsWith("reset:")) {
    return NextResponse.json(
      { error: "Reset link is invalid or has expired." },
      { status: 400 }
    );
  }

  const email = ver.identifier.slice("reset:".length);
  const userRows = await db
    .select()
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  if (!userRows[0]) {
    return NextResponse.json({ error: "Account not found." }, { status: 404 });
  }

  const newHash = await hashPassword(parsed.data.password);
  const accRows = await db
    .select()
    .from(account)
    .where(
      and(eq(account.userId, userRows[0].id), eq(account.providerId, "credential"))
    )
    .limit(1);

  if (accRows[0]) {
    await db
      .update(account)
      .set({ password: newHash, updatedAt: new Date() })
      .where(eq(account.id, accRows[0].id));
  } else {
    await db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userRows[0].id,
      providerId: "credential",
      userId: userRows[0].id,
      password: newHash,
    });
  }

  await db
    .update(user)
    .set({ mustChangePassword: false, updatedAt: new Date() })
    .where(eq(user.id, userRows[0].id));

  await db.delete(verification).where(eq(verification.id, ver.id));

  await logAudit({
    actorId: userRows[0].id,
    actorName: userRows[0].name,
    actorEmail: userRows[0].email,
    actorRole: userRows[0].role,
    action: "PASSWORD_RESET_COMPLETED",
    module: "AUTH",
    targetType: "user",
    targetId: userRows[0].id,
  });

  return NextResponse.json({ success: true });
}
