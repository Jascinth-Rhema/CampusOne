"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  MapPin,
  AlertTriangle,
  Clock,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GatePassNav, PASS_TYPE_LABELS } from "@/components/gate-pass/gate-pass-nav";
import type { GatePassType, UserRole } from "@/db/schema";

const STEPS = ["Type", "Time", "Reason & GPS", "Review"] as const;

export default function NewGatePassPage() {
  const router = useRouter();
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [step, setStep] = React.useState(0);

  const [gateOpenTime, setGateOpenTime] = React.useState("06:00");
  const [gateCloseTime, setGateCloseTime] = React.useState("22:00");
  const [maxDurationHours, setMaxDurationHours] = React.useState(12);
  const [gpsMaxAccuracyM, setGpsMaxAccuracyM] = React.useState(50);
  const [hasBoundary, setHasBoundary] = React.useState(false);

  // Form values
  const [passType, setPassType] = React.useState<GatePassType>("early_leave");
  const [parentContact, setParentContact] = React.useState("");
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [outTime, setOutTime] = React.useState(() => {
    const dt = new Date(Date.now() + 15 * 60 * 1000);
    return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
  });
  const [notReturningToday, setNotReturningToday] = React.useState(false);
  const [returnTime, setReturnTime] = React.useState(() => {
    const dt = new Date(Date.now() + 135 * 60 * 1000);
    return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
  });
  const [reason, setReason] = React.useState("");

  // GPS capture
  const [gpsLat, setGpsLat] = React.useState<number | null>(null);
  const [gpsLng, setGpsLng] = React.useState<number | null>(null);
  const [gpsAcc, setGpsAcc] = React.useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = React.useState(false);
  const [gpsError, setGpsError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    Promise.all([
      fetch("/api/me").then((r) => r.json()),
      fetch("/api/gate-settings").then((r) => r.json()),
      fetch("/api/geofences").then((r) => r.json()),
    ]).then(([meRes, gsRes, gfRes]) => {
      if (meRes?.user?.role) setRole(meRes.user.role);
      if (gsRes?.settings) {
        setGateOpenTime(gsRes.settings.gateOpenTime);
        setGateCloseTime(gsRes.settings.gateCloseTime);
        setMaxDurationHours(gsRes.settings.maxPassDurationHours);
        setGpsMaxAccuracyM(gsRes.settings.gpsMaxAccuracyM);
      }
      const fences = (gfRes?.geofences ?? []) as Array<{ type: string; isActive: boolean }>;
      setHasBoundary(
        fences.some((f) => f.type === "campus_boundary" && f.isActive)
      );
    });
  }, []);

  function captureGps() {
    if (!navigator.geolocation) {
      setGpsError("Geolocation is not supported in this browser");
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(pos.coords.latitude);
        setGpsLng(pos.coords.longitude);
        setGpsAcc(Math.round(pos.coords.accuracy));
        setGpsLoading(false);
        if (pos.coords.accuracy > gpsMaxAccuracyM) {
          setGpsError(
            `GPS accuracy (${Math.round(pos.coords.accuracy)}m) exceeds ${gpsMaxAccuracyM}m. Move to open sky and retry.`
          );
        } else {
          toast.success(
            `Location captured (±${Math.round(pos.coords.accuracy)}m)`
          );
        }
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(err.message || "Could not get GPS location");
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  }

  const [nowMs, setNowMs] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Live Step 2 time validation
  const outDateObj = new Date(`${date}T${outTime}:00`);
  const returnDateObj = !notReturningToday
    ? new Date(`${date}T${returnTime}:00`)
    : null;

  const timeValidationError = React.useMemo(() => {
    if (Number.isNaN(outDateObj.getTime())) return "Invalid out time";
    if (outDateObj.getTime() < nowMs - 5 * 60 * 1000) {
      return "Out time cannot be in the past";
    }
    if (outTime < gateOpenTime || outTime > gateCloseTime) {
      return `Out time must be within gate hours (${gateOpenTime}–${gateCloseTime})`;
    }
    if (returnDateObj) {
      if (returnDateObj.getTime() <= outDateObj.getTime()) {
        return "Expected return time must be after out time";
      }
      const hours =
        (returnDateObj.getTime() - outDateObj.getTime()) / (3600 * 1000);
      if (hours > maxDurationHours) {
        return `Duration (${hours.toFixed(1)}h) exceeds max ${maxDurationHours}h`;
      }
    }
    return null;
  }, [outDateObj, returnDateObj, outTime, gateOpenTime, gateCloseTime, maxDurationHours, nowMs]);

  async function handleSubmit() {
    setSubmitting(true);
    try {
      const res = await fetch("/api/gate-passes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passType,
          reason: reason.trim(),
          outTimeRequested: outDateObj.toISOString(),
          expectedReturnTime: returnDateObj ? returnDateObj.toISOString() : null,
          parentContact: parentContact.trim() || null,
          lat: gpsLat,
          lng: gpsLng,
          accuracy: gpsAcc,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to request gate pass");
        return;
      }
      toast.success(`Gate pass ${json.pass.passNumber} submitted!`);
      router.push(`/gate-pass/${json.pass.id}`);
    } finally {
      setSubmitting(false);
    }
  }

  const isStudent = role === "STUDENT";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Request Gate Pass</h1>
        <p className="text-sm text-muted-foreground">
          Complete the 4-step request form. Requests are validated against gate hours, duration, and campus geo-fence.
        </p>
      </div>

      <GatePassNav role={role} />

      {/* Stepper Bar */}
      <div className="grid grid-cols-4 gap-2">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => idx < step && setStep(idx)}
            className={`rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold text-left transition-all ${
              idx === step
                ? "border-primary bg-primary/10 text-primary"
                : idx < step
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                : "border-border text-muted-foreground"
            }`}
          >
            <span className="mr-1.5">{idx + 1}.</span>
            {label}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            Step {step + 1}: {STEPS[step]}
          </CardTitle>
          <CardDescription>
            Gate hours: {gateOpenTime}–{gateCloseTime} • Max duration: {maxDurationHours}h
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {step === 0 && (
            <div className="space-y-4">
              <Label>Select Pass Type</Label>
              <div className="grid gap-3 sm:grid-cols-3">
                {(Object.keys(PASS_TYPE_LABELS) as GatePassType[]).map((t) => {
                  const urgent = t === "emergency" || t === "medical";
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setPassType(t)}
                      className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                        passType === t
                          ? "border-primary ring-2 ring-primary/20 bg-primary/5"
                          : urgent
                          ? "border-red-500/30 hover:bg-red-500/5"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <p className="font-semibold text-sm flex items-center justify-between">
                        {PASS_TYPE_LABELS[t]}
                        {urgent && (
                          <span className="text-[10px] font-bold uppercase text-red-600">
                            Priority
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {t === "emergency"
                          ? "Urgent exit — pinned to top for immediate review"
                          : t === "medical"
                          ? "Health or clinic visit — pinned to top"
                          : t === "official_duty"
                          ? "Academic, event, or off-campus duty"
                          : t === "early_leave"
                          ? "Leaving before end of day"
                          : "Personal errand"}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5 max-w-md">
                <Label>
                  Parent / Guardian Contact {isStudent ? "(required for students)" : "(optional)"}
                </Label>
                <Input
                  value={parentContact}
                  onChange={(e) => setParentContact(e.target.value)}
                  placeholder="e.g. +91 9876543210"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => {
                    if (isStudent && !parentContact.trim()) {
                      toast.error("Please enter parent contact phone");
                      return;
                    }
                    setStep(1);
                  }}
                >
                  Next: Time
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Date</Label>
                  <Input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Out Time Requested</Label>
                  <Input
                    type="time"
                    value={outTime}
                    onChange={(e) => setOutTime(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Expected Return Time</Label>
                  <Input
                    type="time"
                    value={returnTime}
                    disabled={notReturningToday}
                    onChange={(e) => setReturnTime(e.target.value)}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={notReturningToday}
                  onChange={(e) => setNotReturningToday(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Not returning today
              </label>

              {timeValidationError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{timeValidationError}</span>
                </div>
              )}

              <div className="flex justify-between">
                <Button type="button" variant="outline" onClick={() => setStep(0)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button
                  type="button"
                  disabled={Boolean(timeValidationError)}
                  onClick={() => setStep(2)}
                >
                  Next: Reason &amp; GPS
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Reason for Leaving Campus</Label>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Provide a clear reason (e.g. Medical checkup at City Clinic)..."
                  rows={3}
                />
              </div>

              <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-primary" />
                      Campus Location Verification{" "}
                      {hasBoundary ? "(Required)" : "(Optional — no boundary drawn yet)"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Prevents submitting passes from outside campus. Accuracy must be ≤ {gpsMaxAccuracyM}m.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={captureGps}
                    disabled={gpsLoading}
                  >
                    {gpsLoading ? "Locating..." : "Capture My GPS"}
                  </Button>
                </div>

                {gpsLat != null && gpsLng != null && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 font-mono">
                    Captured: {gpsLat.toFixed(6)}, {gpsLng.toFixed(6)} (±{gpsAcc}m)
                  </p>
                )}
                {gpsError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{gpsError}</p>
                )}
              </div>

              <div className="flex justify-between">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    if (reason.trim().length < 3) {
                      toast.error("Please enter a valid reason (min 3 characters)");
                      return;
                    }
                    if (hasBoundary && (gpsLat == null || gpsLng == null)) {
                      toast.error("Please capture your campus GPS location first");
                      return;
                    }
                    setStep(3);
                  }}
                >
                  Next: Review
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-2 text-sm">
                <p>
                  <strong>Pass Type:</strong> {PASS_TYPE_LABELS[passType]}
                </p>
                <p className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <strong>Window:</strong> {date} at {outTime} →{" "}
                  {notReturningToday ? "Not returning today" : returnTime}
                </p>
                <p>
                  <strong>Reason:</strong> {reason}
                </p>
                {parentContact && (
                  <p>
                    <strong>Parent Contact:</strong> {parentContact}
                  </p>
                )}
                {gpsLat != null && (
                  <p className="text-xs text-muted-foreground font-mono">
                    GPS: {gpsLat.toFixed(5)}, {gpsLng?.toFixed(5)} (±{gpsAcc}m)
                  </p>
                )}
              </div>

              <div className="flex justify-between">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={handleSubmit}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? "Submitting..." : "Submit Gate Pass Request"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
