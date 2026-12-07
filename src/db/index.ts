import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";
import { validateRequiredEnv } from "@/lib/env";

// Retry transient HTTPS socket/cold-start errors on Neon serverless HTTP endpoint
neonConfig.fetchFunction = async (input: RequestInfo | URL, init?: RequestInit) => {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetch(input, init);
    } catch (err) {
      lastErr = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
};

validateRequiredEnv();
const sql = neon(process.env.DATABASE_URL || "postgresql://localhost:5432/campusone");

export const db = drizzle(sql, { schema });
export * from "./schema";
