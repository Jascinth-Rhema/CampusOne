import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";
import { db, user, invites, classrooms, campusBlocks } from "@/db";
import { ilike, or } from "drizzle-orm";
import { getNavForRole } from "@/lib/roles";

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  if (!q) return NextResponse.json({ results: [] });

  const results: Array<{
    type: string;
    title: string;
    subtitle: string;
    href: string;
  }> = [];

  // Search allowed navigation pages
  const nav = getNavForRole(session.user.role);
  for (const item of nav) {
    if (item.label.toLowerCase().includes(q.toLowerCase())) {
      results.push({
        type: "Page",
        title: item.label,
        subtitle: item.href,
        href: item.href,
      });
    }
  }

  // Search Campus Blocks (3D Map) & Rooms
  const qLower = q.toLowerCase();
  const matchedBlocks = await db
    .select({ id: campusBlocks.id, name: campusBlocks.name, floorsCount: campusBlocks.floorsCount })
    .from(campusBlocks)
    .where(ilike(campusBlocks.name, `%${q}%`))
    .limit(7);

  for (const b of matchedBlocks) {
    results.push({
      type: "Block",
      title: b.name,
      subtitle: `3D Campus Map • ${b.floorsCount} floors`,
      href: `/campus-map?block=${encodeURIComponent(b.id)}`,
    });
  }

  const matchedRooms = await db
    .select({
      id: classrooms.id,
      blockName: classrooms.blockName,
      floor: classrooms.floor,
      roomNumberOrName: classrooms.roomNumberOrName,
    })
    .from(classrooms)
    .where(
      or(
        ilike(classrooms.roomNumberOrName, `%${q}%`),
        ilike(classrooms.blockName, `%${q}%`)
      )!
    )
    .limit(5);

  for (const rm of matchedRooms) {
    results.push({
      type: "Room",
      title: `${rm.roomNumberOrName} (${rm.blockName})`,
      subtitle: `Floor ${rm.floor} • View on 3D Campus Map`,
      href: `/campus-map?room=${encodeURIComponent(rm.roomNumberOrName)}`,
    });
  }

  // Admin user & invite search
  if (["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"].includes(session.user.role)) {
    const matchedUsers = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        departmentName: user.departmentName,
      })
      .from(user)
      .where(or(ilike(user.name, `%${q}%`), ilike(user.email, `%${q}%`))!)
      .limit(5);

    for (const u of matchedUsers) {
      if (
        session.user.role === "HOD" &&
        u.departmentName !== session.user.departmentName
      ) {
        continue;
      }
      results.push({
        type: "User",
        title: u.name,
        subtitle: `${u.email} • ${u.role}`,
        href: "/users",
      });
    }
  }

  if (["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(session.user.role)) {
    const matchedInvites = await db
      .select({
        name: invites.name,
        email: invites.email,
        status: invites.status,
      })
      .from(invites)
      .where(or(ilike(invites.name, `%${q}%`), ilike(invites.email, `%${q}%`))!)
      .limit(5);
    for (const inv of matchedInvites) {
      results.push({
        type: "Invite",
        title: inv.name,
        subtitle: `${inv.email} • ${inv.status}`,
        href: "/users/invites",
      });
    }
  }

  return NextResponse.json({ results: results.slice(0, 12) });
}
