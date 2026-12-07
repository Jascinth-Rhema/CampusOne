import type { ExamBenchAssignment, ExamDepartmentRange } from "@/db/schema";

/**
 * Expands an alphanumeric roll number range like "22CS001" .. "22CS025"
 * into ordered roll numbers preserving zero-padding.
 */
export function expandRollRange(startRoll: string, endRoll: string): string[] {
  const s = startRoll.trim();
  const e = endRoll.trim();
  if (!s || !e) return [];

  const m1 = s.match(/^(.*?)(\d+)$/);
  const m2 = e.match(/^(.*?)(\d+)$/);
  if (!m1 || !m2 || m1[1].toUpperCase() !== m2[1].toUpperCase()) {
    return s === e ? [s] : [s, e];
  }

  const prefix = m1[1];
  const n1 = parseInt(m1[2], 10);
  const n2 = parseInt(m2[2], 10);
  const padLen = Math.max(m1[2].length, m2[2].length);
  const low = Math.min(n1, n2);
  const high = Math.max(n1, n2);

  // Guard against accidental huge range > 2000 per dept
  const maxCount = Math.min(high - low + 1, 2000);
  const out: string[] = [];
  for (let i = 0; i < maxCount; i++) {
    out.push(`${prefix}${String(low + i).padStart(padLen, "0")}`);
  }
  return out;
}

/**
 * Generates an exam seating chart mixing up to 4 different departments per bench,
 * ordered by roll number within each department.
 */
export function generateExamSeatingGrid(input: {
  totalBenches: number;
  columns: number;
  seatsPerBench: number;
  departmentRanges: ExamDepartmentRange[];
}): {
  grid: ExamBenchAssignment[];
  totalStudents: number;
  assignedCount: number;
  unassignedCount: number;
} {
  const cols = Math.max(1, Math.min(8, input.columns || 3));
  const seatsPerBench = Math.max(1, Math.min(4, input.seatsPerBench || 3));

  const queues = input.departmentRanges
    .map((dr) => ({
      department: dr.department.trim(),
      rolls: expandRollRange(dr.startRoll, dr.endRoll),
    }))
    .filter((q) => q.department && q.rolls.length > 0);

  const totalStudents = queues.reduce((sum, q) => sum + q.rolls.length, 0);
  const grid: ExamBenchAssignment[] = [];
  let assignedCount = 0;

  for (let b = 1; b <= input.totalBenches; b++) {
    const row = Math.floor((b - 1) / cols) + 1;
    const col = ((b - 1) % cols) + 1;
    const seats: ExamBenchAssignment["seats"] = [];

    // Rotate starting department per bench so all departments mix evenly across benches
    const activeDepts = queues.filter((q) => q.rolls.length > 0);
    if (activeDepts.length > 0) {
      const startOffset = (b - 1) % activeDepts.length;
      const orderedDepts = [
        ...activeDepts.slice(startOffset),
        ...activeDepts.slice(0, startOffset),
      ];

      // Pick up to `seatsPerBench` (max 4) distinct departments first
      for (let s = 0; s < seatsPerBench; s++) {
        const deptQueue = orderedDepts.find(
          (q) =>
            q.rolls.length > 0 &&
            !seats.some((existing) => existing.department === q.department)
        );
        if (deptQueue) {
          seats.push({
            seatIndex: s + 1,
            rollNumber: deptQueue.rolls.shift()!,
            department: deptQueue.department,
          });
          assignedCount++;
        } else {
          // If fewer distinct departments remain than seats on bench, leave extra seat empty
          // unless strictly 1 department was entered
          if (queues.length === 1 && queues[0].rolls.length > 0) {
            seats.push({
              seatIndex: s + 1,
              rollNumber: queues[0].rolls.shift()!,
              department: queues[0].department,
            });
            assignedCount++;
          }
        }
      }
    }

    grid.push({
      benchNumber: b,
      row,
      col,
      seats,
    });
  }

  return {
    grid,
    totalStudents,
    assignedCount,
    unassignedCount: Math.max(0, totalStudents - assignedCount),
  };
}

export function buildBuiltInFormInfo(slug: string, eventId: string) {
  const googleConnected = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim());
  return {
    provider: "builtin" as const,
    googleConnected,
    formUrl: `/forms/${slug}`,
    responsesUrl: `/events?eventId=${eventId}`,
    setupNote: googleConnected
      ? "Google Forms integration is configured via service account. Both external Google Forms and the logged-in student-only built-in form are supported."
      : "Google Forms API is not configured (.env GOOGLE_SERVICE_ACCOUNT_JSON missing) — using the built-in CampusOne registration form for logged-in eligible students.",
  };
}

export const DEFAULT_FEEDBACK_TOPICS = [
  "Content Quality",
  "Speaker / Organiser Clarity",
  "Venue & Facilities",
  "Schedule & Time Management",
];

export const DEFAULT_RATING_QUESTIONS = [
  "How satisfied are you with the overall event?",
  "How useful was the session content?",
  "How well was the event organized?",
];

export const DEFAULT_OPEN_QUESTIONS = [
  "What did you enjoy most about this event?",
  "What suggestions do you have for future events?",
];
