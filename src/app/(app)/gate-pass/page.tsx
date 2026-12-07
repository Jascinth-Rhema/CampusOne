"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  QrCode,
  Plus,
  Clock,
  Ban,
  ShieldCheck,
  ArrowRight,
  Navigation,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { GatePassNav, getGateStatusChip } from "@/components/gate-pass/gate-pass-nav";
import type { GatePassStatus, GatePassType, UserRole } from "@/db/schema";

interface GatePassRow {
  id: string;
  passNumber: string;
  requesterName: string;
  requesterType: "student" | "staff";
  departmentName: string | null;
  passType: GatePassType;
  reason: string;
  outTimeRequested: string;
  expectedReturnTime: string | null;
  status: GatePassStatus;
  approverName: string | null;
  decisionReason: string | null;
  createdAt: string;
}

export default function MyGatePassesPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [passes, setPasses] = React.useState<GatePassRow[]>([]);
  const [consent, setConsent] = React.useState<boolean>(false);
  const [loading, setLoading] = React.useState(true);
  const [cancellingId, setCancellingId] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    try {
      const [meRes, gpRes, gsRes] = await Promise.all([
        fetch("/api/me", { cache: "no-store" }),
        fetch("/api/gate-passes?mine=1", { cache: "no-store" }),
        fetch("/api/gate-settings", { cache: "no-store" }),
      ]);
      if (meRes.ok) {
        const m = await meRes.json();
        if (m?.user?.role) setRole(m.user.role);
      }
      if (gpRes.ok) {
        const g = await gpRes.json();
        setPasses(g.passes ?? []);
      }
      if (gsRes.ok) {
        const s = await gsRes.json();
        setConsent(Boolean(s.locationConsent));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCancel(id: string) {
    setCancellingId(id);
    try {
      const res = await fetch(`/api/gate-passes/${id}/cancel`, {
        method: "PATCH",
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not cancel pass");
        return;
      }
      toast.success("Gate pass cancelled");
      await loadData();
    } finally {
      setCancellingId(null);
    }
  }

  async function handleConsentToggle(next: boolean) {
    const res = await fetch("/api/location-ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ consent: next }),
    });
    if (res.ok) {
      setConsent(next);
      toast.success(
        next ? "Location sharing enabled" : "Location sharing disabled"
      );
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <QrCode className="h-6 w-6 text-primary" />
            Gate Pass Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Request exit passes, display rotating gate QR codes, and manage your campus passes.
          </p>
        </div>
        <Button asChild>
          <Link href="/gate-pass/new">
            <Plus className="h-4 w-4" />
            Request Pass
          </Link>
        </Button>
      </div>

      <GatePassNav role={role} />

      {/* Privacy & Location Sharing Consent Prompt */}
      <Card className="border-indigo-500/30 bg-indigo-50/30 dark:bg-indigo-950/15">
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-xl campus-gradient-soft flex items-center justify-center text-primary shrink-0 mt-0.5">
              <Navigation className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold flex items-center gap-2">
                Campus Crowd &amp; Geo-Fence Location Consent
                <StatusBadge
                  status={consent ? "APPROVED" : "PENDING"}
                  label={consent ? "Opted In" : "Not Shared"}
                />
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Your coordinates are hashed, used ONLY for aggregate zone crowd counts (never plotted individually on any map), and auto-deleted after 24 hours. Opt out anytime here or in Profile.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant={consent ? "outline" : "default"}
            onClick={() => handleConsentToggle(!consent)}
            className="shrink-0"
          >
            {consent ? "Opt Out" : "I Consent — Enable"}
          </Button>
        </CardContent>
      </Card>

      {passes.length === 0 ? (
        <EmptyState
          icon={<QrCode className="h-7 w-7" />}
          title="No gate passes yet"
          description="Need to leave campus during working hours? Submit a pass request and show the rotating QR at the gate once approved."
          addHref="/gate-pass/new"
          addLabel="Request Pass"
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {passes.map((p) => {
            const chip = getGateStatusChip(p.status);
            return (
              <Card key={p.id} className="hover:shadow-md transition-shadow">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base font-mono">
                        {p.passNumber}
                      </CardTitle>
                      <CardDescription className="capitalize">
                        {p.passType.replace("_", " ")} •{" "}
                        {new Date(p.outTimeRequested).toLocaleDateString()}
                      </CardDescription>
                    </div>
                    <StatusBadge
                      status={p.status}
                      tone={chip.tone}
                      label={chip.label}
                      className={chip.pulse ? "animate-pulse" : undefined}
                    />
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-xl bg-muted/40 p-3 text-xs space-y-1">
                    <p className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>
                        Out:{" "}
                        {new Date(p.outTimeRequested).toLocaleString([], {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}{" "}
                        • Return:{" "}
                        {p.expectedReturnTime
                          ? new Date(p.expectedReturnTime).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "Not returning today"}
                      </span>
                    </p>
                    <p>
                      <strong>Reason:</strong> {p.reason}
                    </p>
                    {p.decisionReason && (
                      <p className="text-red-600 dark:text-red-400 font-medium">
                        Decision note ({p.approverName}): {p.decisionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/gate-pass/${p.id}`}>
                        {["approved", "out", "overdue"].includes(p.status) ? (
                          <>
                            <QrCode className="h-4 w-4" />
                            Show Rotating QR
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="h-4 w-4" />
                            View Details
                          </>
                        )}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>

                    {p.status === "pending" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600"
                        disabled={cancellingId === p.id}
                        onClick={() => handleCancel(p.id)}
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
