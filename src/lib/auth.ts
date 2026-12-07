import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";

  const isProd = process.env.NODE_ENV === "production";
  export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 6,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 120,
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: isProd ? 20 : 120,
      },
    },
  },
  advanced: {
    useSecureCookies: isProd,
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
    },
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: true,
        defaultValue: "STUDENT",
        input: false,
      },
      departmentId: {
        type: "string",
        required: false,
        input: false,
      },
      departmentName: {
        type: "string",
        required: false,
        input: false,
      },
      rollNumber: {
        type: "string",
        required: false,
        input: false,
      },
      employeeId: {
        type: "string",
        required: false,
        input: false,
      },
      phone: {
        type: "string",
        required: false,
        input: false,
      },
      designation: {
        type: "string",
        required: false,
        input: false,
      },
      mustChangePassword: {
        type: "boolean",
        required: true,
        defaultValue: false,
        input: false,
      },
      isActive: {
        type: "boolean",
        required: true,
        defaultValue: true,
        input: false,
      },
      locationConsent: {
        type: "boolean",
        required: true,
        defaultValue: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (sessionData) => {
          const rows = await db
            .select({ isActive: schema.user.isActive })
            .from(schema.user)
            .where(eq(schema.user.id, sessionData.userId))
            .limit(1);
          if (!rows[0] || !rows[0].isActive) {
            return false;
          }
          return { data: sessionData };
        },
      },
    },
  },
  trustedOrigins: (request) => {
    const origins = new Set<string>([
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ]);
    if (process.env.BETTER_AUTH_URL) origins.add(process.env.BETTER_AUTH_URL);
    if (process.env.NEXT_PUBLIC_APP_URL) origins.add(process.env.NEXT_PUBLIC_APP_URL);
    if (process.env.VERCEL_URL) origins.add(`https://${process.env.VERCEL_URL}`);
    const origin = request?.headers.get("origin");
    if (
      origin &&
      (origin.startsWith("http://localhost:") ||
        origin.startsWith("http://127.0.0.1:"))
    ) {
      origins.add(origin);
    }
    return Array.from(origins);
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
