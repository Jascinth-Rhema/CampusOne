import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession, getCampusSettings } from "@/lib/session";
import {
  db,
  events,
  eventRegistrations,
  eventFeedbackForms,
  certificates,
} from "@/db";
import { desc, eq } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import { runEventReminderSweep } from "@/lib/events-reminders";
import { runGoogleFormsPeriodicSync } from "@/lib/google-forms";
import {
  createNotification,
  notifyDepartmentHod,
  notifyRoles,
} from "@/lib/notifications";

const ALLOWED_ROLES = [
  "SUPER_ADMIN",
  "CAMPUS_ADMIN",
  "HOD",
  "FACULTY_STAFF",
  "EVENT_COORDINATOR",
  "STUDENT",
];

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await getCampusSettings();
  await runEventReminderSweep(settings?.timeZone || "Asia/Kolkata");
  await runGoogleFormsPeriodicSync().catch(() => {});

  const [allEvents, allRegs, allFeedbackForms, allCerts] = await Promise.all([
    db.select().from(events).orderBy(desc(events.date), desc(events.createdAt)),
    db.select().from(eventRegistrations),
    db.select().from(eventFeedbackForms),
    db.select().from(certificates),
  ]);

  const role = session.user.role;
  const myDept = session.user.departmentName?.trim().toLowerCase() ?? "";

  const scopedEvents = allEvents.filter((ev) => {
    if (["SUPER_ADMIN", "CAMPUS_ADMIN", "EVENT_COORDINATOR", "FACULTY_STAFF"].includes(role)) {
      return true;
    }
    if (ev.organiserId === session.user.id) return true;
    if (role === "HOD") {
      if (!myDept) return true;
      return (
        ev.department.trim().toLowerCase() === myDept ||
        ev.status === "APPROVED" ||
        ev.status === "CLOSED"
      );
    }
    if (role === "STUDENT") {
      return ev.status === "APPROVED" || ev.status === "CLOSED";
    }
    return false;
  });

  const enriched = scopedEvents.map((ev) => {
    const regs = allRegs.filter((r) => r.eventId === ev.id);
    const fbForm = allFeedbackForms.find((f) => f.eventId === ev.id) ?? null;
    const evCerts = allCerts.filter((c) => c.eventId === ev.id);
    const myReg =
      regs.find(
        (r) =>
          r.userId === session.user.id ||
          r.email.toLowerCase() === session.user.email.toLowerCase() ||
          (session.user.rollNumber &&
            r.rollNumber.toLowerCase() === session.user.rollNumber.toLowerCase())
      ) ?? null;

    const myCert = myReg
      ? evCerts.find((c) => c.registrationId === myReg.id) ?? null
      : null;

    const eventHasEnded =
      ev.status === "CLOSED" ||
      Date.now() >= new Date(`${ev.date}T${ev.endTime}:00`).getTime();

    return {
      ...ev,
      googleFbResponderUri: eventHasEnded ? ev.googleFbResponderUri : null,
      eventHasEnded,
      registrationCount: regs.length,
      presentCount: regs.filter((r) => r.attendanceStatus === "PRESENT").length,
      absentCount: regs.filter((r) => r.attendanceStatus === "ABSENT").length,
      feedbackForm: fbForm,
      certificateCount: evCerts.length,
      myRegistration: myReg,
      myCertificate: myCert,
    };
  });

  return NextResponse.json({ events: enriched });
}

const createEventSchema = z.object({
  title: z.string().min(3, "Event title is required"),
  description: z.string().min(5, "Description is required"),
  type: z.string().min(2),
  department: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  expectedParticipants: z.coerce.number().int().min(1),
  participationMode: z.enum(["individual", "team"]).default("individual"),
  teamSizeMin: z.coerce.number().int().min(1).default(1),
  teamSizeMax: z.coerce.number().int().min(1).default(1),
  organiserContact: z.string().min(5, "Organiser contact is required"),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ALLOWED_ROLES.includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = createEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid event payload" },
      { status: 400 }
    );
  }

  if (parsed.data.startTime >= parsed.data.endTime) {
    return NextResponse.json(
      { error: "End time must be after start time" },
      { status: 400 }
    );
  }
  if (
    parsed.data.participationMode === "team" &&
    parsed.data.teamSizeMin > parsed.data.teamSizeMax
  ) {
    return NextResponse.json(
      { error: "Team min size cannot exceed max size" },
      { status: 400 }
    );
  }

  const id = crypto.randomUUID();
  const [created] = await db
    .insert(events)
    .values({
      id,
      title: parsed.data.title.trim(),
      description: parsed.data.description.trim(),
      type: parsed.data.type.trim(),
      department: parsed.data.department.trim(),
      date: parsed.data.date,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      expectedParticipants: parsed.data.expectedParticipants,
      participationMode: parsed.data.participationMode,
      teamSizeMin:
        parsed.data.participationMode === "team" ? parsed.data.teamSizeMin : 1,
      teamSizeMax:
        parsed.data.participationMode === "team" ? parsed.data.teamSizeMax : 1,
      organiserId: session.user.id,
      organiserName: session.user.name,
      organiserEmail: session.user.email,
      organiserContact: parsed.data.organiserContact.trim(),
      status: "PENDING",
    })
    .returning();

  await logAudit({
    actorId: session.user.id,
    actorName: session.user.name,
    actorEmail: session.user.email,
    actorRole: session.user.role,
    action: "EVENT_CREATED",
    module: "EVENTS",
    targetType: "event",
    targetId: id,
    details: { title: created.title, department: created.department, date: created.date },
  });

  await createNotification({
    userId: session.user.id,
    title: "Event submitted for HOD approval",
    message: `Your event "${created.title}" on ${created.date} was sent to the ${created.department} HOD for review.`,
    type: "info",
    link: "/events",
  });

  await notifyDepartmentHod(created.department, {
    title: "New event approval request",
    message: `${session.user.name} submitted "${created.title}" (${created.date}, ${created.startTime}–${created.endTime}).`,
    type: "info",
    link: "/events",
  });

  await notifyRoles(["CAMPUS_ADMIN"], {
    title: "New event created",
    message: `"${created.title}" submitted by ${session.user.name} (${created.department}).`,
    type: "info",
    link: "/events",
  });

  return NextResponse.json({ event: created }, { status: 201 });
}
