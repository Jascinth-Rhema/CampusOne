import { NextResponse } from "next/server";
import { getCampusSettings } from "@/lib/session";
import { runGatePassMaintenance } from "@/lib/gate-pass";
import { runGoogleFormsPeriodicSync } from "@/lib/google-forms";
import { runEventReminderSweep } from "@/lib/events-reminders";

export const dynamic = "force-dynamic";

function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization");
  if (secret) {
    return authHeader === `Bearer ${secret}`;
  }
  // In production on Vercel without CRON_SECRET, only allow Vercel's own cron header
  if (process.env.NODE_ENV === "production") {
    return Boolean(req.headers.get("x-vercel-cron"));
  }
  return true;
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getCampusSettings();
  const [gatePass, eventReminders, googleForms] = await Promise.all([
    runGatePassMaintenance(true),
    runEventReminderSweep(settings?.timeZone || "Asia/Kolkata"),
    runGoogleFormsPeriodicSync(true),
  ]);

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    gatePass,
    eventReminders,
    googleForms,
  });
}
