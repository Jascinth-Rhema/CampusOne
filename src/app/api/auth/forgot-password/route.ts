import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { db, user, verification } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const schema = z.object({
  email: z.string().email(),
});

export async function POST(req: Request) {
  const rl = checkRateLimit(`forgot-pw:${getClientIp(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many password reset requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid email is required" }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email, isActive: user.isActive })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  if (!rows[0] || !rows[0].isActive) {
    // Return generic success to prevent user enumeration
    return NextResponse.json({
      success: true,
      message: "If an account with that email exists, a reset link has been generated.",
    });
  }

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await db.insert(verification).values({
    id: crypto.randomUUID(),
    identifier: `reset:${email}`,
    value: token,
    expiresAt,
  });

  await logAudit({
    actorId: rows[0].id,
    actorName: rows[0].name,
    actorEmail: rows[0].email,
    action: "PASSWORD_RESET_REQUESTED",
    module: "AUTH",
    targetType: "user",
    targetId: rows[0].id,
  });

  if (process.env.NODE_ENV !== "production") {
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const resetUrl = `${baseUrl}/reset-password?token=${token}`;
    return NextResponse.json({
      success: true,
      message:
        "Password reset link generated. Because email delivery is not configured in development, use the secure link below within 1 hour.",
      resetUrl,
    });
  }

  return NextResponse.json({
    success: true,
    message:
      "If an active account exists for this email, password reset instructions have been processed. Contact the CampusOne IT administrator if email delivery is not configured.",
  });
}
