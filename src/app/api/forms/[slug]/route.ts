import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/session";
import {
  db,
  events,
  eventRegistrations,
  eventFeedbackForms,
  eventFeedbackResponses,
  user,
  students,
} from "@/db";
import { and, eq, ilike, or, sql } from "drizzle-orm";
import { createNotification } from "@/lib/notifications";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;

  // Check if slug belongs to an Event Registration Form
  const evRows = await db
    .select()
    .from(events)
    .where(eq(events.registrationFormSlug, slug))
    .limit(1);

  if (evRows[0]) {
    const ev = evRows[0];
    const session = await getServerSession();
    return NextResponse.json({
      kind: "registration",
      eligibility: {
        loggedIn: Boolean(session),
        isStudent: session?.user.role === "STUDENT",
        isActive: Boolean(session?.user.isActive),
        user: session
          ? {
              name: session.user.name,
              email: session.user.email,
              rollNumber: session.user.rollNumber,
              departmentName: session.user.departmentName,
            }
          : null,
      },
      event: {
        id: ev.id,
        title: ev.title,
        description: ev.description,
        type: ev.type,
        department: ev.department,
        date: ev.date,
        startTime: ev.startTime,
        endTime: ev.endTime,
        hallName: ev.hallName,
        participationMode: ev.participationMode,
        teamSizeMin: ev.teamSizeMin,
        teamSizeMax: ev.teamSizeMax,
        organiserName: ev.organiserName,
        organiserContact: ev.organiserContact,
        status: ev.status,
      },
    });
  }

  // Otherwise check Feedback Form
  const fbRows = await db
    .select()
    .from(eventFeedbackForms)
    .where(eq(eventFeedbackForms.slug, slug))
    .limit(1);

  if (fbRows[0]) {
    const fb = fbRows[0];
    const [ev] = await db
      .select()
      .from(events)
      .where(eq(events.id, fb.eventId))
      .limit(1);
    return NextResponse.json({
      kind: "feedback",
      feedbackForm: fb,
      event: ev
        ? {
            id: ev.id,
            title: ev.title,
            date: ev.date,
            department: ev.department,
          }
        : null,
    });
  }

  return NextResponse.json({ error: "Form not found" }, { status: 404 });
}

const registrationSchema = z.object({
  name: z.string().min(2),
  rollNumber: z.string().min(1),
  department: z.string().min(1),
  year: z.string().min(1),
  email: z.string().email(),
  phone: z.string().min(5),
  teamName: z.string().optional().nullable(),
  teamSize: z.coerce.number().int().min(1).optional().default(1),
  teamMembers: z
    .array(
      z.object({
        name: z.string().min(1),
        rollNumber: z.string().min(1),
        department: z.string().min(1),
        year: z.string().min(1),
      })
    )
    .optional()
    .default([]),
  leaderContact: z.string().optional().nullable(),
});

const feedbackSchema = z.object({
  respondentName: z.string().optional().nullable(),
  respondentEmail: z.string().optional().nullable(),
  overallRating: z.coerce.number().int().min(1).max(5),
  questionRatings: z.record(z.string(), z.number()).optional().default({}),
  openAnswers: z.record(z.string(), z.string()).optional().default({}),
  comments: z.string().optional().nullable(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const session = await getServerSession();
  const body = await req.json();

  // Registration submission
  const evRows = await db
    .select()
    .from(events)
    .where(eq(events.registrationFormSlug, slug))
    .limit(1);

  if (evRows[0]) {
    const ev = evRows[0];
    if (ev.status !== "APPROVED") {
      return NextResponse.json(
        { error: "Registrations are closed for this event" },
        { status: 400 }
      );
    }

    if (!session) {
      return NextResponse.json(
        { error: "Please log in with your student account to register." },
        { status: 401 }
      );
    }
    if (session.user.role !== "STUDENT" || !session.user.isActive) {
      return NextResponse.json(
        { error: "Only active eligible students may use the built-in registration form." },
        { status: 403 }
      );
    }

    const parsed = registrationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid registration details" },
        { status: 400 }
      );
    }

    const d = parsed.data;

    // If the student roster is populated, verify the submitted roll number belongs to an eligible student
    const [{ totalStudents }] = await db
      .select({ totalStudents: sql<number>`count(*)::int` })
      .from(students);
    if (totalStudents > 0) {
      const rosterHit = await db
        .select({ id: students.id })
        .from(students)
        .where(ilike(students.rollNumber, d.rollNumber.trim()))
        .limit(1);
      if (!rosterHit[0]) {
        return NextResponse.json(
          {
            error: `Roll number "${d.rollNumber.trim()}" was not found in the eligible student roster.`,
          },
          { status: 400 }
        );
      }
    }
    if (ev.participationMode === "team") {
      if (!d.teamName?.trim()) {
        return NextResponse.json(
          { error: "Team name is required for team events" },
          { status: 400 }
        );
      }
      if (d.teamSize < ev.teamSizeMin || d.teamSize > ev.teamSizeMax) {
        return NextResponse.json(
          {
            error: `Team size must be between ${ev.teamSizeMin} and ${ev.teamSizeMax}`,
          },
          { status: 400 }
        );
      }
    }

    // Prevent duplicate roll number or email registration for same event
    const dup = await db
      .select({ id: eventRegistrations.id })
      .from(eventRegistrations)
      .where(
        and(
          eq(eventRegistrations.eventId, ev.id),
          or(
            eq(eventRegistrations.rollNumber, d.rollNumber.trim()),
            eq(eventRegistrations.email, d.email.trim().toLowerCase())
          )!
        )
      )
      .limit(1);

    if (dup[0]) {
      return NextResponse.json(
        { error: "This roll number or email is already registered for the event" },
        { status: 409 }
      );
    }

    // Link logged-in student userId
    const linkedUserId = session.user.id;

    const id = crypto.randomUUID();
    const qrToken = `EVQR-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;

    const [created] = await db
      .insert(eventRegistrations)
      .values({
        id,
        eventId: ev.id,
        userId: linkedUserId,
        name: d.name.trim(),
        rollNumber: d.rollNumber.trim(),
        department: d.department.trim(),
        year: d.year.trim(),
        email: d.email.trim().toLowerCase(),
        phone: d.phone.trim(),
        teamName: ev.participationMode === "team" ? d.teamName?.trim() || null : null,
        teamSize: ev.participationMode === "team" ? d.teamSize : 1,
        teamMembers: ev.participationMode === "team" ? d.teamMembers : [],
        leaderContact:
          ev.participationMode === "team"
            ? d.leaderContact?.trim() || d.phone.trim()
            : null,
        qrToken,
        attendanceStatus: "REGISTERED",
      })
      .returning();

    await createNotification({
      userId: ev.organiserId,
      title: `New event registration: ${ev.title}`,
      message: `${created.name} (${created.rollNumber}, ${created.department}) registered${created.teamName ? ` as team "${created.teamName}"` : ""}.`,
      type: "info",
      link: "/events",
    });

    return NextResponse.json({ kind: "registration", registration: created }, { status: 201 });
  }

  // Feedback submission
  const fbRows = await db
    .select()
    .from(eventFeedbackForms)
    .where(eq(eventFeedbackForms.slug, slug))
    .limit(1);

  if (fbRows[0]) {
    const fb = fbRows[0];
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid feedback payload" },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(eventFeedbackResponses)
      .values({
        id: crypto.randomUUID(),
        eventId: fb.eventId,
        feedbackFormId: fb.id,
        respondentName: parsed.data.respondentName?.trim() || session?.user.name || null,
        respondentEmail: parsed.data.respondentEmail?.trim() || session?.user.email || null,
        overallRating: parsed.data.overallRating,
        questionRatings: parsed.data.questionRatings,
        openAnswers: parsed.data.openAnswers,
        comments: parsed.data.comments?.trim() || null,
      })
      .returning();

    return NextResponse.json({ kind: "feedback", response: created }, { status: 201 });
  }

  return NextResponse.json({ error: "Form not found" }, { status: 404 });
}
