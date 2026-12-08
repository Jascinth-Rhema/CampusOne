"use client";

import * as React from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  Users,
  Building2,
  UserPlus,
  Bell,
  ArrowRight,
  ArrowUpRight,
  ClockAlert,
  QrCode,
  Sparkles,
  Wrench,
  CalendarCheck2,
  ShieldCheck,
  Settings,
  FileSpreadsheet,
  Box,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ROLE_META } from "@/lib/roles";
import type { UserRole } from "@/db/schema";
import { formatRelativeTime } from "@/lib/utils";

interface DashboardData {
  stats: {
    totalUsers: number;
    totalDepartments: number;
    pendingInvites: number;
    unreadNotifications: number;
  };
  roleBreakdown: Array<{ role: UserRole; count: number }>;
  recentActivity: Array<{
    id: string;
    actorName: string;
    action: string;
    module: string;
    createdAt: string;
  }>;
  myNotifications: Array<{
    id: string;
    title: string;
    message: string;
    type: string;
    read: boolean;
    createdAt: string;
  }>;
}

function getGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

function getQuickActions(role: UserRole) {
  switch (role) {
    case "SUPER_ADMIN":
      return [
        { label: "Invite User", href: "/users/invites", icon: UserPlus },
        { label: "Manage Users", href: "/users", icon: Users },
        { label: "Campus Settings", href: "/settings", icon: Settings },
        { label: "Audit Logs", href: "/audit-logs", icon: ShieldCheck },
      ];
    case "CAMPUS_ADMIN":
      return [
        { label: "Invite User", href: "/users/invites", icon: UserPlus },
        { label: "Bulk Import", href: "/import", icon: FileSpreadsheet },
        { label: "Audit Logs", href: "/audit-logs", icon: ShieldCheck },
        { label: "3D Campus Map", href: "/campus-map", icon: Box },
      ];
    case "HOD":
      return [
        { label: "Department Users", href: "/users", icon: Users },
        { label: "Hall Approvals", href: "/halls", icon: CalendarCheck2 },
        { label: "Gate Passes", href: "/gate-pass", icon: QrCode },
        { label: "Latecomers", href: "/latecomers", icon: ClockAlert },
      ];
    case "FACULTY_STAFF":
      return [
        { label: "Book a Hall", href: "/halls", icon: CalendarCheck2 },
        { label: "Find Classroom", href: "/classrooms", icon: Building2 },
        { label: "Raise Complaint", href: "/complaints", icon: Wrench },
        { label: "Create Event", href: "/events", icon: Sparkles },
      ];
    case "STUDENT":
      return [
        { label: "Apply Gate Pass", href: "/gate-pass", icon: QrCode },
        { label: "Browse Events", href: "/events", icon: Sparkles },
        { label: "My Late Records", href: "/latecomers", icon: ClockAlert },
        { label: "Classrooms", href: "/classrooms", icon: Building2 },
      ];
    case "SECURITY":
      return [
        { label: "Gate Pass Desk", href: "/gate-pass", icon: QrCode },
        { label: "Record Latecomer", href: "/latecomers", icon: ClockAlert },
        { label: "Import Latecomers", href: "/import", icon: FileSpreadsheet },
        { label: "3D Campus Map", href: "/campus-map", icon: Box },
      ];
    case "MAINTENANCE":
      return [
        { label: "Assigned Complaints", href: "/complaints", icon: Wrench },
        { label: "3D Campus Map", href: "/campus-map", icon: Box },
      ];
    case "EVENT_COORDINATOR":
      return [
        { label: "Manage Events", href: "/events", icon: Sparkles },
        { label: "Book Venue Hall", href: "/halls", icon: CalendarCheck2 },
        { label: "3D Campus Map", href: "/campus-map", icon: Box },
      ];
  }
}

export default function DashboardPage() {
  const [me, setMe] = React.useState<{
    name: string;
    role: UserRole;
    departmentName?: string | null;
  } | null>(null);
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    Promise.all([
      fetch("/api/me").then((r) => r.json()),
      fetch("/api/dashboard").then((r) => r.json()),
    ])
      .then(([meRes, dashRes]) => {
        if (meRes?.user) setMe(meRes.user);
        if (dashRes?.stats) setData(dashRes);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading || !me) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-72 lg:col-span-2 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  const roleMeta = ROLE_META[me.role];
  const quickActions = getQuickActions(me.role);
  const chartData = (data?.roleBreakdown ?? []).map((r) => ({
    role: ROLE_META[r.role]?.shortLabel ?? r.role,
    users: r.count,
  }));

  const isAdmin = me.role === "SUPER_ADMIN" || me.role === "CAMPUS_ADMIN";

  const kpis = isAdmin
    ? [
        {
          label: "Active Accounts",
          value: data?.stats.totalUsers ?? 0,
          hint: "Authenticated portal users",
          icon: Users,
          tone: "blue" as const,
        },
        {
          label: "Departments",
          value: data?.stats.totalDepartments ?? 0,
          hint: "Add via Bulk Import",
          icon: Building2,
          tone: "green" as const,
        },
        {
          label: "Pending Invites",
          value: data?.stats.pendingInvites ?? 0,
          hint: "7-day invite links",
          icon: UserPlus,
          tone: "amber" as const,
        },
        {
          label: "Notifications",
          value: data?.stats.unreadNotifications ?? 0,
          hint: "Unread system alerts",
          icon: Bell,
          tone: "blue" as const,
        },
      ]
    : [
        {
          label: "Role Workspace",
          value: roleMeta.shortLabel,
          hint: me.departmentName || "Campus-wide scope",
          icon: ShieldCheck,
          tone: "blue" as const,
        },
        {
          label: "Departments Ready",
          value: data?.stats.totalDepartments ?? 0,
          hint: "Master data count",
          icon: Building2,
          tone: "green" as const,
        },
        {
          label: "Needs Attention",
          value: data?.myNotifications.filter((n) => !n.read).length ?? 0,
          hint: "Unread action alerts",
          icon: Bell,
          tone: "amber" as const,
        },
        {
          label: "Quick Shortcuts",
          value: quickActions.length,
          hint: "Role-allowed modules",
          icon: Sparkles,
          tone: "green" as const,
        },
      ];

  return (
    <div className="space-y-6">
      {/* Greeting Banner — Solid Maroon */}
      <div className="rounded-xl bg-[var(--banner)] border border-[var(--banner-border)] px-5 py-4 text-white shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white">
                {roleMeta.label}
              </span>
              {me.departmentName && (
                <span className="rounded-md bg-[var(--accent)] px-2.5 py-0.5 text-xs font-semibold text-[#1F1A1D]">
                  Dept: {me.departmentName}
                </span>
              )}
            </div>
            <h1 className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-tight">
              {getGreeting()}, {me.name}
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-[#F6E9EE] max-w-2xl">
              {roleMeta.description}
            </p>
          </div>
          {quickActions[0] && (
            <Button
              asChild
              variant="gold"
              className="shrink-0"
            >
              <Link href={quickActions[0].href}>
                {React.createElement(quickActions[0].icon, { className: "h-4 w-4" })}
                {quickActions[0].label}
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const hasPositive = typeof kpi.value === "number" && kpi.value > 0;
          const tintClass =
            kpi.tone === "green"
              ? "bg-[var(--success-soft)] text-[var(--success)]"
              : kpi.tone === "amber"
              ? "bg-[var(--warning-soft)] text-[var(--warning)]"
              : "bg-[var(--info-soft)] text-[var(--info)]";
          return (
            <Card key={kpi.label} className="h-full min-h-[112px]">
              <CardContent className="p-5 flex items-start justify-between gap-3 h-full">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">
                    {kpi.label}
                  </p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <p className="text-2xl font-semibold tracking-tight tabular-nums">
                      {kpi.value}
                    </p>
                    {hasPositive && (
                      <span className="inline-flex items-center text-[11px] font-medium text-[var(--success)]">
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{kpi.hint}</p>
                </div>
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-full shrink-0 ${tintClass}`}
                >
                  <kpi.icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Main Grid: Chart + Needs Attention */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Campus Overview</CardTitle>
            <CardDescription>
              Live account distribution by role (operational tables start empty until you add or import data)
            </CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                No chart data available yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="role"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                      borderRadius: "8px",
                      color: "var(--foreground)",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="users"
                    fill="var(--chart-primary)"
                    radius={[6, 6, 0, 0]}
                    name="Active Accounts"
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>
              Direct shortcuts for {roleMeta.label}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {quickActions.map((act) => (
              <Link
                key={act.href + act.label}
                href={act.href}
                className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5 text-sm font-medium hover:bg-secondary transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <act.icon className="h-4 w-4 text-primary" />
                  {act.label}
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Needs Your Attention + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Needs your attention</CardTitle>
            <CardDescription>
              Pending alerts, approvals, and unread notifications
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!data?.myNotifications.length ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Everything is caught up. Notifications will appear here automatically.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.myNotifications.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-border p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{n.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {n.message}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <StatusBadge
                        status={n.read ? "INFO" : "PENDING"}
                        label={n.read ? "Read" : "Unread"}
                      />
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        {formatRelativeTime(n.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>
              {isAdmin
                ? "Live audit trail of system actions"
                : "Your latest portal updates"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isAdmin ? (
              !data?.recentActivity.length ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No audit events recorded yet. Actions like invites, user updates, and settings changes will appear here.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.recentActivity.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {log.actorName} —{" "}
                          <span className="font-mono text-xs text-primary">
                            {log.action}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Module: {log.module}
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {formatRelativeTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                Operational feed populates automatically as you submit requests, scan passes, or register for events.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
