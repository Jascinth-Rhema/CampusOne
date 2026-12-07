import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "better-auth/crypto";
import { db, invites, user, account } from "@/db";
import { eq } from "drizzle-orm";
import { ROLE_META } from "@/lib/roles";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { auth } from "@/lib/auth";

const acceptSchema = z.object({
  password: z.string().min(6, "Password must be at least 6 characters"),
  confirmPassword: z.string(),
});

async function getValidInvite(token: string) {
  const rows = await db
    .select()
    .from(invites)
    .where(eq(invites.token, token))
    .limit(1);
  const inv = rows[0];
  if (!inv) return { error: "Invite link is invalid.", status: 404 as const };
  if (inv.status === "ACCEPTED") {
    return { error: "This invite link has already been used.", status: 410 as const };
  }
  if (inv.status === "REVOKED") {
    return { error: "This invite link has been revoked.", status: 410 as const };
  }
  if (inv.status === "EXPIRED" || inv.expiresAt.getTime() < Date.now()) {
    if (inv.status === "PENDING") {
      await db
        .update(invites)
        .set({ status: "EXPIRED" })
        .where(eq(invites.id, inv.id));
    }
    return { error: "This invite link has expired.", status: 410 as const };
  }
  return { invite: inv };
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const result = await getValidInvite(token);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  const { invite } = result;
  return NextResponse.json({
    name: invite.name,
    email: invite.email,
    role: invite.role,
    roleLabel: ROLE_META[invite.role].label,
    departmentName: invite.departmentName,
    expiresAt: invite.expiresAt,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const result = await getValidInvite(token);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  const { invite } = result;

  const body = await req.json();
  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid password" },
      { status: 400 }
    );
  }
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return NextResponse.json({ error: "Passwords do not match" }, { status: 400 });
  }

  const existingUser = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, invite.email))
    .limit(1);
  if (existingUser[0]) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  const newUserId = crypto.randomUUID();
  const passwordHash = await hashPassword(parsed.data.password);

  // Create user strictly from the server-stored invite role & department
  await db.insert(user).values({
    id: newUserId,
    name: invite.name,
    email: invite.email,
    emailVerified: true,
    role: invite.role,
    departmentName: invite.departmentName,
    mustChangePassword: false,
    isActive: true,
  });

  await db.insert(account).values({
    id: crypto.randomUUID(),
    accountId: newUserId,
    providerId: "credential",
    userId: newUserId,
    password: passwordHash,
  });

  await db
    .update(invites)
    .set({
      status: "ACCEPTED",
      acceptedUserId: newUserId,
      acceptedAt: new Date(),
    })
    .where(eq(invites.id, invite.id));

  await logAudit({
    actorId: newUserId,
    actorName: invite.name,
    actorEmail: invite.email,
    actorRole: invite.role,
    action: "INVITE_ACCEPTED",
    module: "INVITES",
    targetType: "invite",
    targetId: invite.id,
    details: {
      role: invite.role,
      department: invite.departmentName,
      invitedBy: invite.invitedByName,
    },
  });

  await createNotification({
    userId: invite.invitedById,
    title: "Invite accepted",
    message: `${invite.name} (${ROLE_META[invite.role].label}) joined CampusOne using your invite.`,
    type: "success",
    link: "/users/invites",
  });

  // Automatically log the new user in via Better Auth and return Set-Cookie headers
  const signInRes = await auth.api.signInEmail({
    body: {
      email: invite.email,
      password: parsed.data.password,
    },
    asResponse: true,
  });

  const res = NextResponse.json({
    success: true,
    role: invite.role,
    redirectTo: "/dashboard",
  });

  const setCookie = signInRes.headers.get("set-cookie");
  if (setCookie) {
    res.headers.set("set-cookie", setCookie);
  }

  return res;
}
