import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import {
  db,
  complaints,
  complaintTimeline,
  classrooms,
  user,
} from "@/db";
import { and, asc, desc, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { createNotification, notifyRoles } from "@/lib/notifications";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
} from "@/lib/complaints-constants";
import { findBestMaintenanceAssignee } from "@/lib/complaints-routing";

const ALLOWED_VIEW_ROLES = [
  "SUPER_ADMIN",
  "CAMPUS_ADMIN",
  "HOD",
  "FACULTY_STAFF",
  "MAINTENANCE",
];

const createComplaintSchema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters").max(160),
  description: z.string().min(5, "Description is required").max(3000),
  category: z.enum(COMPLAINT_CATEGORIES as [typeof COMPLAINT_CATEGORIES[number], ...typeof COMPLAINT_CATEGORIES[number][]]),
  blockName: z.string().min(1, "Block is required"),
  floor: z.string().min(1, "Floor is required"),
  roomNumberOrName: z.string().min(1, "Room or location is required"),
  classroomId: z.string().optional().nullable(),
  priority: z.enum(COMPLAINT_PRIORITIES as [typeof COMPLAINT_PRIORITIES[number], ...typeof COMPLAINT_PRIORITIES[number][]]).default("LOW"),
  photos: z.array(z.string()).max(10).optional().default([]),
});

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_VIEW_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get("status")?.trim() || "ALL";
  const categoryFilter = searchParams.get("category")?.trim() || "ALL";
  const priorityFilter = searchParams.get("priority")?.trim() || "ALL";
  const deptFilter = searchParams.get("department")?.trim() || "ALL";
  const q = searchParams.get("q")?.trim().toLowerCase() || "";

  const [allRows, classroomRows, maintRows] = await Promise.all([
    db.select().from(complaints).orderBy(desc(complaints.createdAt)).limit(1000),
    db
      .select({
        id: classrooms.id,
        blockName: classrooms.blockName,
        floor: classrooms.floor,
        roomNumberOrName: classrooms.roomNumberOrName,
        type: classrooms.type,
        departmentOwner: classrooms.departmentOwner,
      })
      .from(classrooms)
      .orderBy(asc(classrooms.blockName), asc(classrooms.floor), asc(classrooms.roomNumberOrName)),
    ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"].includes(session.user.role)
      ? db
          .select({
            id: user.id,
            name: user.name,
            email: user.email,
            departmentName: user.departmentName,
          })
          .from(user)
          .where(and(eq(user.role, "MAINTENANCE"), eq(user.isActive, true)))
      : Promise.resolve([]),
  ]);

  const role = session.user.role;
  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";

  const roleScoped = allRows.filter((c) => {
    if (role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN") return true;
    if (role === "MAINTENANCE") return c.assignedToId === session.user.id;
    if (role === "FACULTY_STAFF") return c.complainantId === session.user.id;
    if (role === "HOD") {
      if (c.complainantId === session.user.id) return true;
      if (!myDept) return true;
      return c.departmentName.trim().toLowerCase() === myDept;
    }
    return false;
  });

  const filtered = roleScoped.filter((c) => {
    if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
    if (categoryFilter !== "ALL" && c.category !== categoryFilter) return false;
    if (priorityFilter !== "ALL" && c.priority !== priorityFilter) return false;
    if (
      deptFilter !== "ALL" &&
      c.departmentName.trim().toLowerCase() !== deptFilter.toLowerCase()
    ) {
      return false;
    }
    if (q) {
      const hay = `${c.ticketNumber} ${c.title} ${c.description} ${c.category} ${c.blockName} ${c.floor} ${c.roomNumberOrName} ${c.complainantName} ${c.assignedToName ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({
    complaints: filtered,
    locations: classroomRows,
    maintenanceStaff: maintRows,
    counts: {
      total: roleScoped.length,
      open: roleScoped.filter((c) =>
        ["SUBMITTED", "ASSIGNED", "IN_PROGRESS", "REOPENED"].includes(c.status)
      ).length,
      inProgress: roleScoped.filter((c) => c.status === "IN_PROGRESS").length,
      resolved: roleScoped.filter((c) =>
        ["RESOLVED", "CLOSED"].includes(c.status)
      ).length,
      highPriority: roleScoped.filter((c) => c.priority === "HIGH").length,
    },
  });
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "FACULTY_STAFF") {
    return NextResponse.json(
      { error: "Only Faculty/Staff can raise complaints (students and other roles cannot)." },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = createComplaintSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid complaint data" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  let deptName = session.user.departmentName?.trim() || "";
  if (d.classroomId) {
    const [cls] = await db
      .select({ departmentOwner: classrooms.departmentOwner })
      .from(classrooms)
      .where(eq(classrooms.id, d.classroomId))
      .limit(1);
    if (!deptName && cls?.departmentOwner) {
      deptName = cls.departmentOwner;
    }
  }
  if (!deptName) deptName = "General";

  const id = crypto.randomUUID();
  const year = new Date().getFullYear();
  const ticketNumber = `CMP-${year}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  const assignee = await findBestMaintenanceAssignee(d.category, deptName);
  const initialStatus = assignee ? "ASSIGNED" : "SUBMITTED";

  const [created] = await db
    .insert(complaints)
    .values({
      id,
      ticketNumber,
      title: d.title.trim(),
      description: d.description.trim(),
      category: d.category,
      blockName: d.blockName.trim(),
      floor: d.floor.trim(),
      roomNumberOrName: d.roomNumberOrName.trim(),
      classroomId: d.classroomId || null,
      departmentName: deptName,
      priority: d.priority,
      status: initialStatus,
      photos: d.photos,
      afterPhotos: [],
      complainantId: session.user.id,
      complainantName: session.user.name,
      complainantEmail: session.user.email,
      assignedToId: assignee?.assignedToId ?? null,
      assignedToName: assignee?.assignedToName ?? null,
      assignedDepartment: assignee?.assignedDepartment ?? null,
    })
    .returning();

  await db.insert(complaintTimeline).values({
    id: crypto.randomUUID(),
    complaintId: id,
    status: "SUBMITTED",
    actorId: session.user.id,
    actorName: session.user.name,
    actorRole: session.user.role,
    note: `Complaint submitted for ${d.blockName.trim()}, Floor ${d.floor.trim()}, ${d.roomNumberOrName.trim()} (${d.priority} priority).`,
    photos: d.photos,
  });

  if (assignee) {
    await db.insert(complaintTimeline).values({
      id: crypto.randomUUID(),
      complaintId: id,
      status: "ASSIGNED",
      actorId: session.user.id,
      actorName: "System Auto-Router",
      actorRole: "SYSTEM",
      note: `Auto-routed to ${assignee.assignedToName} (${assignee.assignedDepartment}).`,
      photos: [],
    });

    await createNotification({
      userId: assignee.assignedToId,
      title: `${d.priority === "HIGH" ? "[HIGH PRIORITY] " : ""}New complaint assigned: ${ticketNumber}`,
      message: `${d.title.trim()} — ${d.blockName.trim()}, Floor ${d.floor.trim()}, ${d.roomNumberOrName.trim()} (${d.category}).`,
      type: d.priority === "HIGH" ? "error" : "warning",
      link: "/complaints",
    });
  } else {
    await notifyRoles(["CAMPUS_ADMIN", "SUPER_ADMIN"], {
      title: `Unassigned complaint: ${ticketNumber}`,
      message: `${d.title.trim()} (${d.category}) requires maintenance assignment.`,
      type: "warning",
      link: "/complaints",
    });
  }

  if (d.priority === "HIGH") {
    await notifyRoles(["CAMPUS_ADMIN", "SUPER_ADMIN"], {
      title: `High-priority complaint raised: ${ticketNumber}`,
      message: `${d.title.trim()} at ${d.blockName.trim()}, Floor ${d.floor.trim()}, ${d.roomNumberOrName.trim()} by ${session.user.name}.`,
      type: "error",
      link: "/complaints",
    });
  }

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "COMPLAINT_CREATED",
    module: "COMPLAINTS",
    targetType: "complaint",
    targetId: id,
    details: {
      ticketNumber,
      category: d.category,
      priority: d.priority,
      location: `${d.blockName} / ${d.floor} / ${d.roomNumberOrName}`,
      assignedToId: assignee?.assignedToId ?? null,
    },
  });

  return NextResponse.json({ complaint: created }, { status: 201 });
}
