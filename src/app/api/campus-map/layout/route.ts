import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, campusBlocks } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";

const saveLayoutSchema = z.object({
  positions: z
    .array(
      z.object({
        id: z.string().min(1),
        posX: z.number().min(-40).max(40),
        posZ: z.number().min(-40).max(40),
      })
    )
    .min(1),
});

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["CAMPUS_ADMIN", "SUPER_ADMIN"].includes(session.user.role)) {
    return NextResponse.json(
      { error: "Only Campus Admin or Super Admin can save campus layout." },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = saveLayoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid layout coordinates" },
      { status: 400 }
    );
  }

  const now = new Date();
  for (const item of parsed.data.positions) {
    await db
      .update(campusBlocks)
      .set({
        posX: Number(item.posX.toFixed(2)),
        posZ: Number(item.posZ.toFixed(2)),
        updatedAt: now,
      })
      .where(eq(campusBlocks.id, item.id));
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "CAMPUS_LAYOUT_SAVED",
    module: "CAMPUS_MAP",
    targetType: "campus_layout",
    targetId: "sdnb-campus",
    details: { updatedCount: parsed.data.positions.length },
  });

  return NextResponse.json({
    savedCount: parsed.data.positions.length,
  });
}
