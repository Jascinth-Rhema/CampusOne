"use client";

import * as React from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { BarChart3, Download } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { GatePassNav } from "@/components/gate-pass/gate-pass-nav";
import type { UserRole } from "@/db/schema";

interface ReportsResponse {
  summary: {
    totalPasses: number;
    overdueCount: number;
    currentlyOutCount: number;
    avgTimeOutMinutes: number;
  };
  perDay: Array<{ date: string; count: number }>;
  perDepartment: Array<{ department: string; count: number }>;
  perType: Array<{ type: string; count: number }>;
  topRequesters: Array<{
    requesterId: string;
    name: string;
    department: string;
    count: number;
    overdue: number;
  }>;
}

export default function GatePassReportsPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [data, setData] = React.useState<ReportsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");

  const loadReports = React.useCallback(async () => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const res = await fetch(`/api/gate-passes/reports?${params.toString()}`, {
      cache: "no-store",
    });
    if (res.ok) setData(await res.json());
    setLoading(false);
  }, [from, to]);

  React.useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((m) => {
        if (m?.user?.role) setRole(m.user.role);
      });
  }, []);

  React.useEffect(() => {
    const t = setTimeout(() => void loadReports(), 0);
    return () => clearTimeout(t);
  }, [loadReports]);

  if (loading) return <Skeleton className="h-96 rounded-2xl" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" />
            Gate Pass Reports
          </h1>
          <p className="text-sm text-muted-foreground">
            Passes per day/department/type, average time out, overdue count, and repeat requesters.
          </p>
        </div>
        <Button asChild>
          <a href="/api/gate-passes/export.csv">
            <Download className="h-4 w-4" />
            Export CSV
          </a>
        </Button>
      </div>

      <GatePassNav role={role} />

      <Card>
        <CardContent className="p-4 grid gap-4 sm:grid-cols-2 max-w-lg">
          <div className="space-y-1">
            <Label className="text-xs">From Date</Label>
            <Input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">To Date</Label>
            <Input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Total Passes</p>
            <p className="mt-1 text-2xl font-bold">
              {data?.summary.totalPasses ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Average Time Out</p>
            <p className="mt-1 text-2xl font-bold">
              {data?.summary.avgTimeOutMinutes ?? 0} min
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Currently Out</p>
            <p className="mt-1 text-2xl font-bold text-blue-600">
              {data?.summary.currentlyOutCount ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Overdue Passes</p>
            <p className="mt-1 text-2xl font-bold text-red-600">
              {data?.summary.overdueCount ?? 0}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Passes per Day</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            {!data?.perDay.length ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">
                No pass data yet.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.perDay}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="var(--chart-primary)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Passes by Department</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            {!data?.perDepartment.length ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">
                No department data yet.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.perDepartment}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="var(--chart-accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Passes by Type</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            {!data?.perType.length ? (
              <p className="text-sm text-muted-foreground pt-20 text-center">
                No type breakdown yet.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.perType}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="type" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="var(--chart-slate)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top Repeat Requesters</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {!data?.topRequesters.length ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                No repeat requesters yet.
              </p>
            ) : (
              data.topRequesters.map((r) => (
                <div
                  key={r.requesterId}
                  className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold">{r.name}</p>
                    <p className="text-muted-foreground">{r.department}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status="INFO" label={`${r.count} passes`} />
                    {r.overdue > 0 && (
                      <StatusBadge
                        status="OVERDUE"
                        label={`${r.overdue} overdue`}
                      />
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
