const REQUIRED_SERVER_VARS = ["DATABASE_URL", "BETTER_AUTH_SECRET"] as const;

let validated = false;

/**
 * Validates that required server environment variables are configured.
 * Skipped only during Next.js static build compilation phase when DB/runtime env may not be attached.
 */
export function validateRequiredEnv(): void {
  if (validated) return;
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }

  const missing: string[] = [];
  for (const key of REQUIRED_SERVER_VARS) {
    const val = process.env[key];
    if (!val || !val.trim()) {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `[CampusOne Startup Error] Missing required environment variable(s): ${missing.join(
        ", "
      )}. Copy .env.example to .env (or configure Vercel Environment Variables) and restart.`
    );
  }

  validated = true;
}

export function getRequiredEnv(name: "DATABASE_URL" | "BETTER_AUTH_SECRET"): string {
  validateRequiredEnv();
  return process.env[name]!;
}
