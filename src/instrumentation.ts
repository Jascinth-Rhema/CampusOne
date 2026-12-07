export async function register() {
  // On Vercel serverless deployments, background jobs run via vercel.json Cron (/api/cron/maintenance).
  // Locally / persistent Node runtimes keep interval sweeps active automatically.
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL) {
    const { validateRequiredEnv } = await import("@/lib/env");
    validateRequiredEnv();

    const g = globalThis as unknown as { __gatePassCronStarted?: boolean };
    if (!g.__gatePassCronStarted) {
      g.__gatePassCronStarted = true;
      const { runGatePassMaintenance } = await import("@/lib/gate-pass");
      const { runGoogleFormsPeriodicSync } = await import("@/lib/google-forms");
      setInterval(() => {
        void runGatePassMaintenance(true).catch(() => {});
      }, 60_000);
      setInterval(() => {
        void runGoogleFormsPeriodicSync(true).catch(() => {});
      }, 5 * 60_000);
    }
  }
}
