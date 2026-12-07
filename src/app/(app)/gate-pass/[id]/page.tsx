"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Sun,
  CheckCircle2,
  Clock,
  Ban,
  ShieldAlert,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { QrCodeDisplay } from "@/components/ui/qr-code-display";
import { GatePassNav, getGateStatusChip } from "@/components/gate-pass/gate-pass-nav";
import type { GatePassStatus, GatePassType, UserRole } from "@/db/schema";

interface PassDetail {
  id: string;
  passNumber: string;
  requesterName: string;
  requesterEmail: string;
  rollNumber: string | null;
  requesterType: "student" | "staff";
  departmentName: string | null;
  passType: GatePassType;
  reason: string;
  parentContact: string | null;
  outTimeRequested: string;
  expectedReturnTime: string | null;
  status: GatePassStatus;
  approverName: string | null;
  decisionReason: string | null;
  approvedAt: string | null;
  actualOutTime: string | null;
  actualInTime: string | null;
  createdAt: string;
}

interface GateLogItem {
  id: string;
  direction: "out" | "in";
  scannedByName: string;
  manualOverride: boolean;
  overrideReason: string | null;
  result: "allowed" | "rejected";
  rejectReason: string | null;
  createdAt: string;
}

export default function GatePassDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [pass, setPass] = React.useState<PassDetail | null>(null);
  const [logs, setLogs] = React.useState<GateLogItem[]>([]);
  const [canCancel, setCanCancel] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  // Rotating QR state
  const [qrToken, setQrToken] = React.useState<string>("");
  const [rotationSeconds, setRotationSeconds] = React.useState(30);
  const [secondsLeft, setSecondsLeft] = React.useState(30);
  const [fullScreenQr, setFullScreenQr] = React.useState(false);

  const loadDetail = React.useCallback(async () => {
    try {
      const [meRes, pRes] = await Promise.all([
        fetch("/api/me"),
        fetch(`/api/gate-passes/${params.id}`, { cache: "no-store" }),
      ]);
      if (meRes.ok) {
        const m = await meRes.json();
        if (m?.user?.role) setRole(m.user.role);
      }
      if (pRes.ok) {
        const d = await pRes.json();
        setPass(d.pass);
        setLogs(d.logs ?? []);
        setCanCancel(Boolean(d.canCancel));
        setRotationSeconds(d.qrRotationSeconds ?? 30);
      }
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  const refreshQr = React.useCallback(async () => {
    const res = await fetch(`/api/gate-passes/${params.id}/qr-token`, {
      cache: "no-store",
    });
    if (res.ok) {
      const json = await res.json();
      setQrToken(json.token);
      setSecondsLeft(json.expiresInSeconds);
      setRotationSeconds(json.rotationSeconds || 30);
    }
  }, [params.id]);

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  React.useEffect(() => {
    if (!pass || !["approved", "out", "overdue"].includes(pass.status)) return;
    const t = setTimeout(() => void refreshQr(), 0);
    return () => clearTimeout(t);
  }, [pass, refreshQr]);

  // Countdown tick every second + auto-refresh on 0
  React.useEffect(() => {
    if (!qrToken) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void refreshQr();
          return rotationSeconds;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [qrToken, rotationSeconds, refreshQr]);

  async function handleCancel() {
    if (!pass) return;
    const res = await fetch(`/api/gate-passes/${pass.id}/cancel`, {
      method: "PATCH",
    });
    if (res.ok) {
      toast.success("Gate pass cancelled");
      await loadDetail();
    } else {
      const j = await res.json();
      toast.error(j.error || "Cancel failed");
    }
  }

  if (loading) {
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  if (!pass) {
    return (
      <Card>
        <CardContent className="py-12 text-center space-y-3">
          <p className="font-semibold">Gate pass not found or access denied.</p>
          <Button variant="outline" onClick={() => router.push("/gate-pass")}>
            Back to My Passes
          </Button>
        </CardContent>
      </Card>
    );
  }

  const chip = getGateStatusChip(pass.status);
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round((secondsLeft / Math.max(1, rotationSeconds)) * 100))
  );
  const circumference = 2 * Math.PI * 18;
  const strokeDashoffset = circumference * (1 - progressPct / 100);

  const timelineSteps = [
    {
      label: "Requested",
      time: pass.createdAt,
      done: true,
    },
    {
      label: pass.status === "declined" ? "Declined" : "Approved",
      time: pass.approvedAt,
      done: ["approved", "out", "returned", "overdue", "expired", "declined"].includes(
        pass.status
      ),
    },
    {
      label: "Exited Gate",
      time: pass.actualOutTime,
      done: Boolean(pass.actualOutTime),
    },
    {
      label: "Returned",
      time: pass.actualInTime,
      done: Boolean(pass.actualInTime),
    },
  ];

  const qrPanel = qrToken ? (
    <div
      className={
        fullScreenQr
          ? "fixed inset-0 z-50 flex flex-col items-center justify-center bg-white text-slate-900 p-6"
          : "flex flex-col items-center gap-3 rounded-2xl border border-emerald-500/40 bg-white dark:bg-slate-950 p-6"
      }
    >
      <div className="flex items-center justify-between w-full max-w-sm">
        <span className="font-mono font-bold text-sm">{pass.passNumber}</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setFullScreenQr((f) => !f)}
        >
          {fullScreenQr ? (
            <>
              <Minimize2 className="h-4 w-4" />
              Exit Full Screen
            </>
          ) : (
            <>
              <Maximize2 className="h-4 w-4" />
              Full Screen
            </>
          )}
        </Button>
      </div>

      <QrCodeDisplay value={qrToken} size={fullScreenQr ? 260 : 210} />

      {/* Countdown Ring */}
      <div className="flex items-center gap-3">
        <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44">
          <circle
            cx="22"
            cy="22"
            r="18"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.15"
            strokeWidth="4"
          />
          <circle
            cx="22"
            cy="22"
            r="18"
            fill="none"
            stroke="#4F46E5"
            strokeWidth="4"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
          />
        </svg>
        <div className="text-xs">
          <p className="font-bold">Rotates in {secondsLeft}s</p>
          <p className="text-muted-foreground">
            Live anti-screenshot rotating token
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 rounded-xl bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">
        <Sun className="h-3.5 w-3.5 shrink-0" />
        <span>Tip: Increase screen brightness before scanning at the gate.</span>
      </div>
    </div>
  ) : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/gate-pass">
            <ArrowLeft className="h-4 w-4" />
            Back to Passes
          </Link>
        </Button>
        {canCancel && (
          <Button variant="destructive" size="sm" onClick={handleCancel}>
            <Ban className="h-4 w-4" />
            Cancel Request
          </Button>
        )}
      </div>

      <GatePassNav role={role} />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardTitle className="font-mono text-xl">
                    {pass.passNumber}
                  </CardTitle>
                  <CardDescription>
                    {pass.requesterName} ({pass.rollNumber || pass.requesterEmail}) •{" "}
                    {pass.departmentName || pass.requesterType}
                  </CardDescription>
                </div>
                <StatusBadge
                  status={pass.status}
                  tone={chip.tone}
                  label={chip.label}
                  className={chip.pulse ? "animate-pulse" : undefined}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Timeline */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {timelineSteps.map((st) => (
                  <div
                    key={st.label}
                    className={`rounded-xl border p-3 text-xs ${
                      st.done
                        ? "border-emerald-500/40 bg-emerald-500/5"
                        : "border-border opacity-60"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {st.done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" />
                      )}
                      {st.label}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      {st.time
                        ? new Date(st.time).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-border p-4 text-sm space-y-1.5">
                <p>
                  <strong>Pass Type:</strong> {pass.passType.replace("_", " ")}
                </p>
                <p>
                  <strong>Out Time Requested:</strong>{" "}
                  {new Date(pass.outTimeRequested).toLocaleString()}
                </p>
                <p>
                  <strong>Expected Return:</strong>{" "}
                  {pass.expectedReturnTime
                    ? new Date(pass.expectedReturnTime).toLocaleString()
                    : "Not returning today"}
                </p>
                <p>
                  <strong>Reason:</strong> {pass.reason}
                </p>
                {pass.approverName && (
                  <p>
                    <strong>Reviewed By:</strong> {pass.approverName}
                  </p>
                )}
                {pass.decisionReason && (
                  <p className="text-red-600 font-medium">
                    <strong>Decision Reason:</strong> {pass.decisionReason}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Gate Scan Logs ({logs.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {logs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No gate scans recorded yet.</p>
              ) : (
                logs.map((l) => (
                  <div
                    key={l.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold uppercase">
                        {l.direction} — {l.result}
                        {l.manualOverride && (
                          <span className="ml-2 inline-flex items-center gap-1 text-amber-600">
                            <ShieldAlert className="h-3 w-3" />
                            Manual Override
                          </span>
                        )}
                      </p>
                      <p className="text-muted-foreground">
                        By {l.scannedByName} •{" "}
                        {new Date(l.createdAt).toLocaleString()}
                      </p>
                      {(l.rejectReason || l.overrideReason) && (
                        <p className="text-red-600">
                          {l.rejectReason || `Override: ${l.overrideReason}`}
                        </p>
                      )}
                    </div>
                    <StatusBadge
                      status={l.result === "allowed" ? "APPROVED" : "REJECTED"}
                      label={l.result}
                    />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-5">
          {qrPanel || (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                Rotating QR code appears once this gate pass is approved.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
