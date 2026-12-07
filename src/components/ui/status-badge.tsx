import * as React from "react";
import { Badge } from "./badge";
import { cn } from "@/lib/utils";

type StatusTone = "green" | "red" | "amber" | "blue";

const STATUS_MAP: Record<string, { tone: StatusTone; label: string }> = {
  // Green
  FREE: { tone: "green", label: "Free" },
  APPROVED: { tone: "green", label: "Approved" },
  RESOLVED: { tone: "green", label: "Resolved" },
  CLOSED: { tone: "green", label: "Closed" },
  PRESENT: { tone: "green", label: "Present" },
  ACCEPTED: { tone: "green", label: "Accepted" },
  ACTIVE: { tone: "green", label: "Active" },
  RETURNED: { tone: "green", label: "Returned" },
  ID_RETURNED: { tone: "green", label: "ID Returned" },
  NORMAL: { tone: "green", label: "Normal" },
  LOW: { tone: "green", label: "Low" },

  // Red
  BUSY: { tone: "red", label: "Busy" },
  REJECTED: { tone: "red", label: "Rejected" },
  DECLINED: { tone: "red", label: "Declined" },
  HIGH: { tone: "red", label: "High priority" },
  CROWDED: { tone: "red", label: "Crowded" },
  ABSENT: { tone: "red", label: "Absent" },
  EXPIRED: { tone: "red", label: "Expired" },
  REVOKED: { tone: "red", label: "Revoked" },
  INACTIVE: { tone: "red", label: "Inactive" },
  OVERDUE: { tone: "red", label: "Overdue" },

  // Amber
  PENDING: { tone: "amber", label: "Pending" },
  MEDIUM: { tone: "amber", label: "Medium" },
  ID_COLLECTED: { tone: "amber", label: "ID Collected" },
  LATE_RECORDED: { tone: "amber", label: "Late Recorded" },
  REOPENED: { tone: "amber", label: "Reopened" },
  OUT: { tone: "amber", label: "Currently Out" },

  // Blue
  IN_PROGRESS: { tone: "blue", label: "In progress" },
  ASSIGNED: { tone: "blue", label: "Assigned" },
  SUBMITTED: { tone: "blue", label: "Submitted" },
  INFO: { tone: "blue", label: "Info" },
};

const DOT_COLORS: Record<StatusTone, string> = {
  green: "bg-emerald-500",
  red: "bg-red-500",
  amber: "bg-amber-500",
  blue: "bg-blue-500",
};

export function StatusBadge({
  status,
  label,
  tone,
  className,
}: {
  status: string;
  label?: string;
  tone?: StatusTone;
  className?: string;
}) {
  const key = status.toUpperCase().replace(/[\s-]+/g, "_");
  const mapped = STATUS_MAP[key];
  const resolvedTone = tone ?? mapped?.tone ?? "blue";
  const resolvedLabel = label ?? mapped?.label ?? status;

  return (
    <Badge variant={resolvedTone} className={cn("font-medium", className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", DOT_COLORS[resolvedTone])} />
      <span>{resolvedLabel}</span>
    </Badge>
  );
}
