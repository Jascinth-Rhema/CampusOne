"use client";

import * as React from "react";
import { ShieldCheck, Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";

interface AuditRow {
  id: string;
  actorName: string;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  module: string;
  targetType: string | null;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export default function AuditLogsPage() {
  const [logs, setLogs] = React.useState<AuditRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [q, setQ] = React.useState("");
  const [moduleFilter, setModuleFilter] = React.useState("ALL");

  const loadLogs = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (moduleFilter !== "ALL") params.set("module", moduleFilter);
      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, moduleFilter]);

  React.useEffect(() => {
    const t = setTimeout(() => void loadLogs(), 0);
    return () => clearTimeout(t);
  }, [loadLogs]);

  function exportCsv() {
    const params = new URLSearchParams({ format: "csv" });
    if (q.trim()) params.set("q", q.trim());
    if (moduleFilter !== "ALL") params.set("module", moduleFilter);
    window.location.href = `/api/audit-logs?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            Audit Logs
          </h1>
          <p className="text-sm text-muted-foreground">
            Filterable history of security, user, invite, approval, and settings actions
          </p>
        </div>
        <Button variant="outline" onClick={exportCsv}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search actor, email, or action..."
              className="pl-9"
            />
          </div>
          <Select value={moduleFilter} onValueChange={setModuleFilter}>
            <SelectTrigger className="w-full sm:w-52">
              <SelectValue placeholder="All modules" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Modules</SelectItem>
              <SelectItem value="AUTH">Auth</SelectItem>
              <SelectItem value="USERS">Users</SelectItem>
              <SelectItem value="INVITES">Invites</SelectItem>
              <SelectItem value="SETTINGS">Settings</SelectItem>
              <SelectItem value="IMPORTS">Imports</SelectItem>
              <SelectItem value="LATECOMERS">Latecomers</SelectItem>
              <SelectItem value="HALLS">Halls</SelectItem>
              <SelectItem value="GATE_PASS">Gate Pass</SelectItem>
              <SelectItem value="EVENTS">Events</SelectItem>
              <SelectItem value="COMPLAINTS">Complaints</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {loading ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Loading audit logs...
          </CardContent>
        </Card>
      ) : logs.length === 0 ? (
        <EmptyState
          title="No audit events match your filter"
          description="Key campus operations (invites, joins, user updates, settings changes, approvals) are logged here automatically."
        />
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Audit Trail ({logs.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Timestamp</th>
                  <th className="px-4 py-3 text-left font-semibold">Actor</th>
                  <th className="px-4 py-3 text-left font-semibold">Module</th>
                  <th className="px-4 py-3 text-left font-semibold">Action</th>
                  <th className="px-4 py-3 text-left font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{log.actorName}</p>
                      <p className="text-xs text-muted-foreground">
                        {log.actorEmail || log.actorRole || "System"}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{log.module}</td>
                    <td className="px-4 py-3 font-mono text-xs text-primary">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs truncate">
                      {JSON.stringify(log.details ?? {})}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
