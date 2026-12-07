import { NextResponse } from "next/server";
import crypto from "crypto";
import { getServerSession } from "@/lib/session";
import { db, invites } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const rows = await db.select().from(invites).where(eq(invites.id, id)).limit(1);
  if (!rows[0]) {
    return NextResponse.json({ error: "Invite not found" }, { status: 404 });
  }

  const invite = rows[0];
  const body = await req.json();
  const action = body.action as "resend" | "revoke";

  if (action === "revoke") {
    if (invite.status === "ACCEPTED") {
      return NextResponse.json(
        { error: "Cannot revoke an already accepted invite" },
        { status: 400 }
      );
    }
    await db
      .update(invites)
      .set({ status: "REVOKED", revokedAt: new Date() })
      .where(eq(invites.id, id));

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "INVITE_REVOKED",
      module: "INVITES",
      targetType: "invite",
      targetId: id,
      details: { inviteeEmail: invite.email },
    });

    return NextResponse.json({ success: true });
  }

  if (action === "resend") {
    if (invite.status === "ACCEPTED") {
      return NextResponse.json(
        { error: "Invite was already accepted" },
        { status: 400 }
      );
    }
    const newToken = crypto.randomBytes(32).toString("hex");
    const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await db
      .update(invites)
      .set({
        token: newToken,
        status: "PENDING",
        expiresAt: newExpiry,
        revokedAt: null,
      })
      .where(eq(invites.id, id));

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name,
      actorEmail: session.user.email,
      actorRole: session.user.role,
      action: "INVITE_RESENT",
      module: "INVITES",
      targetType: "invite",
      targetId: id,
      details: { inviteeEmail: invite.email },
    });

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    return NextResponse.json({
      success: true,
      token: newToken,
      joinUrl: `${baseUrl}/join/${newToken}`,
      expiresAt: newExpiry,
    });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
