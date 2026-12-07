import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  db,
  events,
  eventRegistrations,
  eventFeedbackForms,
  eventFeedbackResponses,
  students,
} from "@/db";
import { and, eq, ilike, or } from "drizzle-orm";
import { logAudit } from "@/lib/audit";
import {
  DEFAULT_FEEDBACK_TOPICS,
  DEFAULT_OPEN_QUESTIONS,
  DEFAULT_RATING_QUESTIONS,
} from "@/lib/events";

interface ServiceAccountJson {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/forms.body",
  "https://www.googleapis.com/auth/forms.responses.readonly",
  "https://www.googleapis.com/auth/drive",
].join(" ");

export function loadGoogleServiceAccount(): {
  account: ServiceAccountJson | null;
  ownerEmail: string | null;
  error?: string;
} {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || "";
  const ownerEmail = process.env.GOOGLE_FORMS_OWNER_EMAIL?.trim() || null;

  if (!raw) {
    return {
      account: null,
      ownerEmail,
      error:
        "GOOGLE_SERVICE_ACCOUNT_JSON is not configured in .env — using CampusOne built-in forms.",
    };
  }

  try {
    let parsedRaw = raw;
    if (!raw.startsWith("{")) {
      const resolved = path.isAbsolute(raw) ? raw : path.resolve(/*turbopackIgnore: true*/ process.cwd(), raw);
      if (!fs.existsSync(resolved)) {
        return {
          account: null,
          ownerEmail,
          error: `Service account file not found at "${raw}" — using built-in forms.`,
        };
      }
      parsedRaw = fs.readFileSync(resolved, "utf8");
    }
    const sa = JSON.parse(parsedRaw) as ServiceAccountJson;
    if (!sa.client_email || !sa.private_key) {
      return {
        account: null,
        ownerEmail,
        error: "GOOGLE_SERVICE_ACCOUNT_JSON missing client_email or private_key.",
      };
    }
    return { account: sa, ownerEmail };
  } catch (err) {
    return {
      account: null,
      ownerEmail,
      error:
        err instanceof Error
          ? `Invalid GOOGLE_SERVICE_ACCOUNT_JSON: ${err.message}`
          : "Invalid GOOGLE_SERVICE_ACCOUNT_JSON.",
    };
  }
}

function base64Url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function getGoogleAccessToken(sa: ServiceAccountJson): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";

  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: GOOGLE_SCOPES,
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    })
  );

  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  const signature = base64Url(signer.sign(sa.private_key));
  const assertion = `${signingInput}.${signature}`;

  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const json = (await res.json()) as {
    access_token?: string;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || `OAuth token failed (${res.status})`
    );
  }
  return json.access_token;
}

async function auditGoogleApi(
  actor: { id?: string | null; name?: string; email?: string | null; role?: string | null } | undefined,
  ok: boolean,
  endpoint: string,
  details: Record<string, unknown>
) {
  await logAudit({
    actorId: actor?.id ?? null,
    actorName: actor?.name ?? "System",
    actorEmail: actor?.email ?? null,
    actorRole: actor?.role ?? null,
    action: ok ? "GOOGLE_FORMS_API_CALL" : "GOOGLE_FORMS_API_FAILURE",
    module: "EVENTS",
    targetType: "google_forms",
    details: { endpoint, ok, ...details },
  });
}

interface FormCreateResult {
  formId: string;
  responderUri: string;
  editUrl: string;
}

async function createGoogleFormWithItems(input: {
  token: string;
  ownerEmail: string | null;
  title: string;
  description: string;
  requests: Array<Record<string, unknown>>;
  eventId: string;
  actor?: { id?: string | null; name?: string; email?: string | null; role?: string | null };
}): Promise<FormCreateResult> {
  // 1. Create empty form
  const createRes = await fetch("https://forms.googleapis.com/v1/forms", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      info: {
        title: input.title,
        documentTitle: input.title,
      },
    }),
  });
  const createdJson = (await createRes.json()) as {
    formId?: string;
    responderUri?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !createdJson.formId) {
    const msg = createdJson.error?.message || `forms.create failed (${createRes.status})`;
    await auditGoogleApi(input.actor, false, "forms.create", {
      eventId: input.eventId,
      title: input.title,
      error: msg,
    });
    throw new Error(msg);
  }
  const formId = createdJson.formId;
  const responderUri =
    createdJson.responderUri || `https://docs.google.com/forms/d/${formId}/viewform`;
  const editUrl = `https://docs.google.com/forms/d/${formId}/edit`;

  await auditGoogleApi(input.actor, true, "forms.create", {
    eventId: input.eventId,
    formId,
    title: input.title,
  });

  // 2. Batch update questions & description
  const batchRequests = [
    {
      updateFormInfo: {
        info: { description: input.description },
        updateMask: "description",
      },
    },
    ...input.requests,
  ];
  const batchRes = await fetch(
    `https://forms.googleapis.com/v1/forms/${formId}:batchUpdate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ requests: batchRequests }),
    }
  );
  if (!batchRes.ok) {
    const errJson = (await batchRes.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    const msg = errJson.error?.message || `forms.batchUpdate failed (${batchRes.status})`;
    await auditGoogleApi(input.actor, false, "forms.batchUpdate", {
      eventId: input.eventId,
      formId,
      error: msg,
    });
    throw new Error(msg);
  }
  await auditGoogleApi(input.actor, true, "forms.batchUpdate", {
    eventId: input.eventId,
    formId,
    questionCount: input.requests.length,
  });

  // 3. Share with GOOGLE_FORMS_OWNER_EMAIL as writer (editor) via Drive API
  if (input.ownerEmail) {
    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${formId}/permissions?sendNotificationEmail=false`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          role: "writer",
          type: "user",
          emailAddress: input.ownerEmail,
        }),
      }
    );
    if (!driveRes.ok) {
      const errJson = (await driveRes.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      await auditGoogleApi(input.actor, false, "drive.permissions.create", {
        eventId: input.eventId,
        formId,
        ownerEmail: input.ownerEmail,
        error: errJson.error?.message || `HTTP ${driveRes.status}`,
      });
    } else {
      await auditGoogleApi(input.actor, true, "drive.permissions.create", {
        eventId: input.eventId,
        formId,
        ownerEmail: input.ownerEmail,
      });
    }
  }

  return { formId, responderUri, editUrl };
}

function textQuestionRequest(title: string, required: boolean, index: number, paragraph = false) {
  return {
    createItem: {
      item: {
        title,
        questionItem: {
          question: {
            required,
            textQuestion: { paragraph },
          },
        },
      },
      location: { index },
    },
  };
}

function scaleQuestionRequest(title: string, required: boolean, index: number) {
  return {
    createItem: {
      item: {
        title,
        questionItem: {
          question: {
            required,
            scaleQuestion: {
              low: 1,
              high: 5,
              lowLabel: "Poor",
              highLabel: "Excellent",
            },
          },
        },
      },
      location: { index },
    },
  };
}

export async function provisionGoogleFormsForEvent(input: {
  event: typeof events.$inferSelect;
  actor: { id: string; name: string; email: string; role: string };
}): Promise<{
  regForm: FormCreateResult | null;
  fbForm: FormCreateResult | null;
  regError: string | null;
  fbError: string | null;
}> {
  const { account, ownerEmail, error } = loadGoogleServiceAccount();
  if (!account) {
    await auditGoogleApi(input.actor, false, "google.auth.config", {
      eventId: input.event.id,
      error: error || "Missing credentials",
    });
    return {
      regForm: null,
      fbForm: null,
      regError: error || "Google Service Account not configured.",
      fbError: error || "Google Service Account not configured.",
    };
  }

  let accessToken: string;
  try {
    accessToken = await getGoogleAccessToken(account);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to obtain Google OAuth token";
    await auditGoogleApi(input.actor, false, "google.oauth.token", {
      eventId: input.event.id,
      error: msg,
    });
    return {
      regForm: null,
      fbForm: null,
      regError: `Google authentication failed: ${msg}`,
      fbError: `Google authentication failed: ${msg}`,
    };
  }

  const ev = input.event;
  const regQuestions: Array<Record<string, unknown>> = [
    textQuestionRequest("Full Name", true, 0),
    textQuestionRequest("Roll Number", true, 1),
    textQuestionRequest("Department", true, 2),
    textQuestionRequest("Year", true, 3),
    textQuestionRequest("Phone", true, 4),
    textQuestionRequest("Email", true, 5),
  ];

  if (ev.participationMode === "team") {
    regQuestions.push(
      textQuestionRequest("Team Name", true, 6),
      textQuestionRequest(
        `Number of Members (${ev.teamSizeMin}–${ev.teamSizeMax})`,
        true,
        7
      ),
      textQuestionRequest(
        "Team Members (Name, Roll Number, Department, Year per line)",
        true,
        8,
        true
      )
    );
  }

  let regForm: FormCreateResult | null = null;
  let regError: string | null = null;
  try {
    regForm = await createGoogleFormWithItems({
      token: accessToken,
      ownerEmail,
      title: `${ev.title} – Registration`,
      description: `${ev.description}\nDate: ${ev.date} (${ev.startTime}–${ev.endTime}) | Department: ${ev.department}`,
      requests: regQuestions,
      eventId: ev.id,
      actor: input.actor,
    });
  } catch (err) {
    regError = err instanceof Error ? err.message : "Failed to create Google Registration Form";
  }

  // Second form: Feedback (responder link published only after event ends)
  const fbQuestions: Array<Record<string, unknown>> = [
    textQuestionRequest("Roll Number", false, 0),
    textQuestionRequest("Your Name (optional)", false, 1),
    scaleQuestionRequest("Overall Event Rating", true, 2),
    ...DEFAULT_RATING_QUESTIONS.map((q, idx) =>
      scaleQuestionRequest(q, false, 3 + idx)
    ),
    ...DEFAULT_OPEN_QUESTIONS.map((q, idx) =>
      textQuestionRequest(q, false, 3 + DEFAULT_RATING_QUESTIONS.length + idx, true)
    ),
    textQuestionRequest(
      `Additional Comments (Topics: ${DEFAULT_FEEDBACK_TOPICS.join(", ")})`,
      false,
      3 + DEFAULT_RATING_QUESTIONS.length + DEFAULT_OPEN_QUESTIONS.length,
      true
    ),
  ];

  let fbForm: FormCreateResult | null = null;
  let fbError: string | null = null;
  try {
    fbForm = await createGoogleFormWithItems({
      token: accessToken,
      ownerEmail,
      title: `${ev.title} – Feedback`,
      description: `Feedback for ${ev.title} (${ev.date}). Thank you for participating!`,
      requests: fbQuestions,
      eventId: ev.id,
      actor: input.actor,
    });
  } catch (err) {
    fbError = err instanceof Error ? err.message : "Failed to create Google Feedback Form";
  }

  return { regForm, fbForm, regError, fbError };
}

interface GoogleFormSchema {
  items?: Array<{
    title?: string;
    questionItem?: { question?: { questionId?: string } };
  }>;
}

interface GoogleFormResponseItem {
  responseId: string;
  lastSubmittedTime?: string;
  respondentEmail?: string;
  answers?: Record<
    string,
    {
      textAnswers?: { answers?: Array<{ value?: string }> };
    }
  >;
}

async function fetchFormQuestionsAndResponses(
  token: string,
  formId: string,
  eventId: string,
  actor?: { id?: string | null; name?: string; email?: string | null; role?: string | null }
) {
  const [schemaRes, respRes] = await Promise.all([
    fetch(`https://forms.googleapis.com/v1/forms/${formId}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
    fetch(`https://forms.googleapis.com/v1/forms/${formId}/responses`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  ]);

  if (!schemaRes.ok || !respRes.ok) {
    const msg = `Google Forms sync failed (schema ${schemaRes.status}, responses ${respRes.status})`;
    await auditGoogleApi(actor, false, "forms.responses.list", {
      eventId,
      formId,
      error: msg,
    });
    throw new Error(msg);
  }

  const schemaJson = (await schemaRes.json()) as GoogleFormSchema;
  const respJson = (await respRes.json()) as {
    responses?: GoogleFormResponseItem[];
  };

  await auditGoogleApi(actor, true, "forms.responses.list", {
    eventId,
    formId,
    count: respJson.responses?.length ?? 0,
  });

  const qTitleById = new Map<string, string>();
  for (const item of schemaJson.items ?? []) {
    const qId = item.questionItem?.question?.questionId;
    if (qId && item.title) {
      qTitleById.set(qId, item.title.toLowerCase());
    }
  }

  return {
    qTitleById,
    responses: respJson.responses ?? [],
  };
}

function getAnswerByTitle(
  resp: GoogleFormResponseItem,
  qTitleById: Map<string, string>,
  keyword: string
): string {
  for (const [qId, title] of qTitleById.entries()) {
    if (title.includes(keyword.toLowerCase())) {
      const val = resp.answers?.[qId]?.textAnswers?.answers?.[0]?.value;
      if (val) return val.trim();
    }
  }
  return "";
}

export async function syncEventGoogleResponses(
  eventId: string,
  actor?: { id?: string | null; name?: string; email?: string | null; role?: string | null }
): Promise<{
  syncedRegistrations: number;
  ignoredUnknownRolls: number;
  skippedDuplicates: number;
  syncedFeedback: number;
  error?: string;
}> {
  const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  const ev = evRows[0];
  if (!ev) {
    return {
      syncedRegistrations: 0,
      ignoredUnknownRolls: 0,
      skippedDuplicates: 0,
      syncedFeedback: 0,
      error: "Event not found",
    };
  }

  if (!ev.googleRegFormId && !ev.googleFbFormId) {
    await db
      .update(events)
      .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
      .where(eq(events.id, eventId));
    return {
      syncedRegistrations: 0,
      ignoredUnknownRolls: 0,
      skippedDuplicates: 0,
      syncedFeedback: 0,
    };
  }

  const { account, error } = loadGoogleServiceAccount();
  if (!account) {
    return {
      syncedRegistrations: 0,
      ignoredUnknownRolls: 0,
      skippedDuplicates: 0,
      syncedFeedback: 0,
      error,
    };
  }

  let token: string;
  try {
    token = await getGoogleAccessToken(account);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Google OAuth failed";
    await auditGoogleApi(actor, false, "google.oauth.sync", {
      eventId,
      error: msg,
    });
    return {
      syncedRegistrations: 0,
      ignoredUnknownRolls: 0,
      skippedDuplicates: 0,
      syncedFeedback: 0,
      error: msg,
    };
  }

  let syncedRegistrations = 0;
  let ignoredUnknownRolls = 0;
  let skippedDuplicates = 0;
  let syncedFeedback = 0;

  if (ev.googleRegFormId) {
    try {
      const { qTitleById, responses } = await fetchFormQuestionsAndResponses(
        token,
        ev.googleRegFormId,
        eventId,
        actor
      );

      for (const r of responses) {
        const roll = getAnswerByTitle(r, qTitleById, "roll number");
        if (!roll) {
          ignoredUnknownRolls++;
          continue;
        }

        // Verify roll number exists in students master table
        const stuRows = await db
          .select()
          .from(students)
          .where(ilike(students.rollNumber, roll))
          .limit(1);
        const stu = stuRows[0];
        if (!stu) {
          ignoredUnknownRolls++;
          continue;
        }

        const email = (
          getAnswerByTitle(r, qTitleById, "email") ||
          r.respondentEmail ||
          stu.email ||
          `${stu.rollNumber.toLowerCase()}@student.campus.local`
        ).toLowerCase();

        // Skip duplicates
        const dup = await db
          .select({ id: eventRegistrations.id })
          .from(eventRegistrations)
          .where(
            and(
              eq(eventRegistrations.eventId, eventId),
              or(
                ilike(eventRegistrations.rollNumber, stu.rollNumber),
                eq(eventRegistrations.email, email)
              )!
            )
          )
          .limit(1);

        if (dup[0]) {
          skippedDuplicates++;
          continue;
        }

        const name = getAnswerByTitle(r, qTitleById, "full name") || stu.fullName;
        const dept = getAnswerByTitle(r, qTitleById, "department") || stu.department;
        const year = getAnswerByTitle(r, qTitleById, "year") || stu.year;
        const phone = getAnswerByTitle(r, qTitleById, "phone") || stu.phone || "";
        const teamName = getAnswerByTitle(r, qTitleById, "team name") || null;

        await db.insert(eventRegistrations).values({
          id: crypto.randomUUID(),
          eventId,
          userId: stu.userId,
          name,
          rollNumber: stu.rollNumber,
          department: dept,
          year,
          email,
          phone,
          teamName,
          teamSize: teamName ? ev.teamSizeMin : 1,
          teamMembers: [],
          qrToken: `EVQR-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
          attendanceStatus: "REGISTERED",
        });
        syncedRegistrations++;
      }
    } catch (err) {
      return {
        syncedRegistrations,
        ignoredUnknownRolls,
        skippedDuplicates,
        syncedFeedback,
        error: err instanceof Error ? err.message : "Registration sync error",
      };
    }
  }

  if (ev.googleFbFormId) {
    try {
      const { qTitleById, responses } = await fetchFormQuestionsAndResponses(
        token,
        ev.googleFbFormId,
        eventId,
        actor
      );

      if (responses.length > 0) {
        let fbForm = (
          await db
            .select()
            .from(eventFeedbackForms)
            .where(eq(eventFeedbackForms.eventId, eventId))
            .limit(1)
        )[0];

        if (!fbForm) {
          const [created] = await db
            .insert(eventFeedbackForms)
            .values({
              id: crypto.randomUUID(),
              eventId,
              slug: `fb-${ev.id.slice(0, 8)}`,
              provider: "google_form",
              formUrl: ev.googleFbResponderUri || `/forms/fb-${ev.id.slice(0, 8)}`,
              topics: DEFAULT_FEEDBACK_TOPICS,
              ratingQuestions: DEFAULT_RATING_QUESTIONS,
              openQuestions: DEFAULT_OPEN_QUESTIONS,
            })
            .returning();
          fbForm = created;
        }

        const existingResps = await db
          .select()
          .from(eventFeedbackResponses)
          .where(eq(eventFeedbackResponses.eventId, eventId));

        for (const r of responses) {
          const marker = `gf:${r.responseId}`;
          if (existingResps.some((e) => e.respondentEmail === marker)) {
            continue;
          }
          const ratingStr = getAnswerByTitle(r, qTitleById, "overall event rating");
          const rating = Math.min(5, Math.max(1, Number(ratingStr) || 5));
          const name = getAnswerByTitle(r, qTitleById, "your name") || null;
          const comments =
            getAnswerByTitle(r, qTitleById, "additional comments") || null;

          await db.insert(eventFeedbackResponses).values({
            id: crypto.randomUUID(),
            eventId,
            feedbackFormId: fbForm.id,
            respondentName: name,
            respondentEmail: marker,
            overallRating: rating,
            comments,
          });
          syncedFeedback++;
        }
      }
    } catch {
      // non-fatal for feedback sync
    }
  }

  await db
    .update(events)
    .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
    .where(eq(events.id, eventId));

  return {
    syncedRegistrations,
    ignoredUnknownRolls,
    skippedDuplicates,
    syncedFeedback,
  };
}

let lastGoogleSyncAt = 0;
export async function runGoogleFormsPeriodicSync(force = false) {
  const now = Date.now();
  if (!force && now - lastGoogleSyncAt < 5 * 60 * 1000) return;
  lastGoogleSyncAt = now;

  const { account } = loadGoogleServiceAccount();
  if (!account) return;

  const activeEvents = await db
    .select({ id: events.id, googleRegFormId: events.googleRegFormId, googleFbFormId: events.googleFbFormId })
    .from(events);

  for (const ev of activeEvents) {
    if (ev.googleRegFormId || ev.googleFbFormId) {
      await syncEventGoogleResponses(ev.id).catch(() => {});
    }
  }
}
