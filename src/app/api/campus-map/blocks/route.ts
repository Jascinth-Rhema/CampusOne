import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import { db, campusBlocks } from "@/db";
import { eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { ensureCampusBlocksInitialized } from "../route";

const createBlockSchema = z.object({
  name: z.string().min(2).max(80),
  shortCode: z.string().min(2).max(8).optional(),
  floorsCount: z.coerce.number().int().min(1).max(15).default(6),
  capacity: z.coerce.number().int().min(10).max(10000).default(400),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#64748B"),
  mappedToBuildingId: z.string().nullable().optional().default(null),
});

const updateBlockSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).max(80).optional(),
  floorsCount: z.coerce.number().int().min(1).max(15).optional(),
  capacity: z.coerce.number().int().min(10).max(10000).optional(),
  mappedToBuildingId: z.string().nullable().optional(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["CAMPUS_ADMIN", "SUPER_ADMIN"].includes(session.user.role)) {
    return NextResponse.json(
      { error: "Only Campus Admin or Super Admin can add blocks." },
      { status: 403 }
    );
  }

  await ensureCampusBlocksInitialized();

  const body = await req.json();
  const parsed = createBlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid block data" },
      { status: 400 }
    );
  }

  const slugId = parsed.data.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || `blk-${crypto.randomUUID().slice(0, 6)}`;

  const existing = await db
    .select({ id: campusBlocks.id })
    .from(campusBlocks)
    .where(eq(campusBlocks.name, parsed.data.name.trim()))
    .limit(1);
  if (existing[0]) {
    return NextResponse.json(
      { error: "A block with this name already exists" },
      { status: 409 }
    );
  }

  const [created] = await db
    .insert(campusBlocks)
    .values({
      id: `${slugId}-${crypto.randomUUID().slice(0, 4)}`,
      name: parsed.data.name.trim(),
      shortCode: (
        parsed.data.shortCode ||
        parsed.data.name.replace(/[^a-zA-Z]/g, "").slice(0, 3) ||
        "BLK"
      ).toUpperCase(),
      landmarkCode: null,
      buildingKind: "default",
      mappedToBuildingId: parsed.data.mappedToBuildingId || null,
      isLandmark: false,
      colorHex: parsed.data.colorHex,
      floorsCount: parsed.data.floorsCount,
      capacity: parsed.data.capacity,
      posX: -17.0,
      posZ: 12.5,
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "CAMPUS_BLOCK_CREATED",
    module: "CAMPUS_MAP",
    targetType: "campus_block",
    targetId: created.id,
    details: { name: created.name, mappedToBuildingId: created.mappedToBuildingId },
  });

  return NextResponse.json({ block: created }, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!["CAMPUS_ADMIN", "SUPER_ADMIN"].includes(session.user.role)) {
    return NextResponse.json(
      { error: "Only Campus Admin or Super Admin can edit blocks." },
      { status: 403 }
    );
  }

  await ensureCampusBlocksInitialized();

  const body = await req.json();
  const parsed = updateBlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid block update" },
      { status: 400 }
    );
  }

  const [existing] = await db
    .select()
    .from(campusBlocks)
    .where(eq(campusBlocks.id, parsed.data.id))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Block not found" }, { status: 404 });
  }

  if (parsed.data.mappedToBuildingId === existing.id) {
    return NextResponse.json(
      { error: "A block cannot be mapped to itself" },
      { status: 400 }
    );
  }

  const [updated] = await db
    .update(campusBlocks)
    .set({
      ...(parsed.data.name !== undefined ? { name: parsed.data.name.trim() } : {}),
      ...(parsed.data.floorsCount !== undefined
        ? { floorsCount: parsed.data.floorsCount }
        : {}),
      ...(parsed.data.capacity !== undefined
        ? { capacity: parsed.data.capacity }
        : {}),
      ...(parsed.data.mappedToBuildingId !== undefined
        ? { mappedToBuildingId: parsed.data.mappedToBuildingId }
        : {}),
      ...(parsed.data.colorHex !== undefined
        ? { colorHex: parsed.data.colorHex }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(campusBlocks.id, existing.id))
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "CAMPUS_BLOCK_UPDATED",
    module: "CAMPUS_MAP",
    targetType: "campus_block",
    targetId: existing.id,
    details: {
      previousName: existing.name,
      name: updated.name,
      floorsCount: updated.floorsCount,
      mappedToBuildingId: updated.mappedToBuildingId,
    },
  });

  return NextResponse.json({ block: updated });
}
