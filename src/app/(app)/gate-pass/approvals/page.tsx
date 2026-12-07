"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Check,
  XCircle,
  AlertTriangle,
  Clock,
  CheckSquare,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GatePassNav, PASS_TYPE_LABELS } from "@/components/gate-pass/gate-pass-nav";
import type { GatePassType, UserRole } from "@/db/schema";

interface ApprovalItem {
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
  pastPassCount: number;
  latecomerCount: number;
}

export default function GatePassApprovalsPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [items, setItems] = React.useState<ApprovalItem[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [deptFilter, setDeptFilter] = React.useState("ALL");
  const [typeFilter, setTypeFilter] = React.useState("ALL");
  const [dateFilter, setDateFilter] = React.useState("");

  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [bulkLoading, setBulkLoading] = React.useState(false);
  const [decidingId, setDecidingId] = React.useState<string | null>(null);

  const [declineTarget, setDeclineTarget] = React.useState<ApprovalItem | null>(
    null
  );
  const [declineReason, setDeclineReason] = React.useState("");

  const loadQueue = React.useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (deptFilter !== "ALL") params.set("department", deptFilter);
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (dateFilter) params.set("date", dateFilter);

      const res = await fetch(`/api/gate-passes/approvals?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        setItems(json.approvals ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [deptFilter, typeFilter, dateFilter]);

  React.useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((m) => {
        if (m?.user?.role) setRole(m.user.role);
      });
  }, []);

  React.useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function decideOne(
    item: ApprovalItem,
    decision: "approve" | "decline",
    reason?: string
  ) {
    setDecidingId(item.id);
    try {
      const res = await fetch(`/api/gate-passes/${item.id}/decision`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Decision failed");
        return;
      }
      toast.success(
        decision === "approve"
          ? `Approved ${item.passNumber}`
          : `Declined ${item.passNumber}`
      );
      setDeclineTarget(null);
      setDeclineReason("");
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
      await loadQueue();
    } finally {
      setDecidingId(null);
    }
  }

  async function handleBulkApprove() {
    if (selectedIds.length === 0) return;
    setBulkLoading(true);
    try {
      const res = await fetch("/api/gate-passes/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Bulk approve failed");
        return;
      }
      toast.success(`Approved ${json.approvedCount} pass(es)`);
      setSelectedIds([]);
      await loadQueue();
    } finally {
      setBulkLoading(false);
    }
  }

  const depts = Array.from(
    new Set(items.map((i) => i.departmentName).filter((x): x is string => Boolean(x)))
  ).sort();

  const nonEmergencyIds = items
    .filter((i) => i.passType !== "emergency")
    .map((i) => i.id);

  if (loading) {
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Gate Pass Approvals</h1>
          <p className="text-sm text-muted-foreground">
            Emergency &amp; Medical passes are pinned to the top. Decline requires a reason.
          </p>
        </div>
        {selectedIds.length > 0 && (
          <Button onClick={handleBulkApprove} disabled={bulkLoading}>
            <CheckSquare className="h-4 w-4" />
            {bulkLoading
              ? "Approving..."
              : `Bulk Approve (${selectedIds.length})`}
          </Button>
        )}
      </div>

      <GatePassNav role={role} />

      <Card>
        <CardContent className="p-4 grid gap-3 sm:grid-cols-4 items-center">
          <Select value={deptFilter} onValueChange={setDeptFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All Departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Departments</SelectItem>
              {depts.map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Types</SelectItem>
              {(Object.keys(PASS_TYPE_LABELS) as GatePassType[]).map((t) => (
                <SelectItem key={t} value={t}>
                  {PASS_TYPE_LABELS[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />

          {nonEmergencyIds.length > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setSelectedIds((prev) =>
                  prev.length === nonEmergencyIds.length ? [] : nonEmergencyIds
                )
              }
            >
              {selectedIds.length === nonEmergencyIds.length
                ? "Clear Selection"
                : "Select All Non-Emergency"}
            </Button>
          )}
        </CardContent>
      </Card>

      {items.length === 0 ? (
        <EmptyState
          icon={<Check className="h-7 w-7" />}
          title="No pending gate passes in your queue"
          description="Pending requests from your class group, department, or HODs will appear here."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => {
            const isPriority =
              item.passType === "emergency" || item.passType === "medical";
            const checked = selectedIds.includes(item.id);
            return (
              <Card
                key={item.id}
                className={
                  isPriority
                    ? "border-red-500/60 bg-red-50/30 dark:bg-red-950/15"
                    : undefined
                }
              >
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      {item.passType !== "emergency" && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, item.id]
                                : prev.filter((x) => x !== item.id)
                            )
                          }
                          className="mt-1 h-4 w-4 accent-primary"
                          aria-label={`Select ${item.passNumber}`}
                        />
                      )}
                      <div>
                        <p className="font-bold text-base flex items-center gap-2">
                          {item.requesterName}
                          {isPriority && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              <AlertTriangle className="h-3 w-3" />
                              {item.passType === "emergency" ? "EMERGENCY" : "MEDICAL"}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-mono">{item.passNumber}</span> •{" "}
                          {item.rollNumber || item.requesterEmail} •{" "}
                          {item.departmentName || item.requesterType}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status="PENDING" />
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-lg bg-secondary px-2 py-1 font-medium">
                      Past Passes: {item.pastPassCount}
                    </span>
                    <span className="rounded-lg bg-secondary px-2 py-1 font-medium">
                      Latecomer Count: {item.latecomerCount}
                    </span>
                  </div>

                  <div className="rounded-xl bg-muted/50 p-3 text-xs space-y-1">
                    <p className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>
                        Out: {new Date(item.outTimeRequested).toLocaleString()} • Return:{" "}
                        {item.expectedReturnTime
                          ? new Date(item.expectedReturnTime).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "Not returning today"}
                      </span>
                    </p>
                    <p>
                      <strong>Reason:</strong> {item.reason}
                    </p>
                    {item.parentContact && (
                      <p>
                        <strong>Parent Phone:</strong> {item.parentContact}
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      className="flex-1"
                      disabled={decidingId === item.id}
                      onClick={() => decideOne(item, "approve")}
                    >
                      <Check className="h-4 w-4" />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="flex-1"
                      disabled={decidingId === item.id}
                      onClick={() => {
                        setDeclineTarget(item);
                        setDeclineReason("");
                      }}
                    >
                      <XCircle className="h-4 w-4" />
                      Decline
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(declineTarget)}
        onOpenChange={(open) => !open && setDeclineTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline Gate Pass</DialogTitle>
            <DialogDescription>
              A reason is required when declining {declineTarget?.requesterName}&apos;s pass ({declineTarget?.passNumber}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Reason</Label>
            <Textarea
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Explain why this request is declined..."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclineTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!declineReason.trim() || decidingId === declineTarget?.id}
              onClick={() =>
                declineTarget && decideOne(declineTarget, "decline", declineReason)
              }
            >
              Confirm Decline
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
