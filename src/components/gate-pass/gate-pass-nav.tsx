"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  QrCode,
  Plus,
  CheckSquare,
  ScanLine,
  Map as MapIcon,
  Shapes,
  BarChart3,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { GatePassType, UserRole } from "@/db/schema";

export const PASS_TYPE_LABELS: Record<GatePassType, string> = {
  early_leave: "Early Leave",
  medical: "Medical",
  official_duty: "Official Duty",
  personal: "Personal",
  emergency: "Emergency",
};

interface TabDef {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[] | "ALL";
}

const TABS: TabDef[] = [
  { href: "/gate-pass", label: "My Passes", icon: QrCode, roles: "ALL" },
  { href: "/gate-pass/new", label: "Request Pass", icon: Plus, roles: "ALL" },
  {
    href: "/gate-pass/approvals",
    label: "Approvals",
    icon: CheckSquare,
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF"],
  },
  {
    href: "/gate-pass/scan",
    label: "Gate Scanner",
    icon: ScanLine,
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"],
  },
  {
    href: "/gate-pass/map",
    label: "Live Map",
    icon: MapIcon,
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"],
  },
  {
    href: "/gate-pass/zones",
    label: "Zones & Geo-Fences",
    icon: Shapes,
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
  },
  {
    href: "/gate-pass/reports",
    label: "Reports",
    icon: BarChart3,
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"],
  },
];

export function GatePassNav({ role }: { role: UserRole | null }) {
  const pathname = usePathname();
  if (!role) return null;

  const visible = TABS.filter(
    (t) => t.roles === "ALL" || t.roles.includes(role)
  );

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-card p-1.5 shadow-xs">
      {visible.map((t) => {
        const active =
          t.href === "/gate-pass"
            ? pathname === "/gate-pass"
            : pathname.startsWith(t.href);
        const Icon = t.icon;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium transition-colors",
              active
                ? "campus-gradient text-white shadow-xs"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{t.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

export function getGateStatusChip(status: string): {
  tone: "green" | "red" | "amber" | "blue";
  label: string;
  pulse?: boolean;
} {
  switch (status) {
    case "pending":
      return { tone: "amber", label: "Pending" };
    case "approved":
      return { tone: "green", label: "Approved" };
    case "declined":
      return { tone: "red", label: "Declined" };
    case "out":
      return { tone: "blue", label: "Out" };
    case "overdue":
      return { tone: "red", label: "Overdue", pulse: true };
    case "returned":
      return { tone: "green", label: "Returned" };
    case "expired":
      return { tone: "red", label: "Expired" };
    case "cancelled":
      return { tone: "amber", label: "Cancelled" };
    default:
      return { tone: "blue", label: status };
  }
}
