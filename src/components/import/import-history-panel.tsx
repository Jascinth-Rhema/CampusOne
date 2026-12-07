"use client";

import * as React from "react";
import { toast } from "sonner";
import { History, RotateCcw } from "lucide-react";
import type { DatasetKey } from "@/db/schema";
import { DATASET_CONFIGS } from "@/lib/import-datasets";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/utils";

interface BatchItem {
  id: string;
  dataset: DatasetKey;
  fileName: string;
  duplicateMode: string;
  totalRows: number;
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  status: "COMPLETED" | "UNDONE";
  importedByName: string;
  createdAt: string;
}

export function ImportHistoryPanel({
  onUndone,
}: {
  onUndone?: () => void;
}) {
  const [history, setHistory] = React.useState<BatchItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [undoing, setUndoing] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/import/history");
      if (res.ok) {
        const data = await res.json();
        setHistory(data.history ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function undoBatch(batchId?: string) {
    setUndoing(batchId ?? "latest");
    try {
      const res = await fetch("/api/import/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(batchId ? { batchId } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Undo failed");
        return;
      }
      toast.success("Import batch undone and inserted records removed");
      load();
      onUndone?.();
    } finally {
      setUndoing(null);
    }
  }

  const hasCompleted = history.some((h) => h.status === "COMPLETED");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <History className="h-5 w-5 text-primary" />
            Import History
          </h2>
          <p className="text-xs text-muted-foreground">
            Track bulk uploads and undo inserted records cleanly if needed
          </p>
        </div>
        {hasCompleted && (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={undoing !== null}
            onClick={() => undoBatch()}
          >
            <RotateCcw className="h-4 w-4" />
            Undo Last Import
          </Button>
        )}
      </div>

      {loading ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Loading import history...
          </CardContent>
        </Card>
      ) : history.length === 0 ? (
        <EmptyState
          title="No bulk imports recorded yet"
          description="Completed CSV and Excel imports will appear here with row counts and an Undo option."
        />
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Recent Batches ({history.length})</CardTitle>
            <CardDescription>Last 50 bulk imports</CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">File &amp; Dataset</th>
                  <th className="px-4 py-3 text-left font-semibold">Counts</th>
                  <th className="px-4 py-3 text-left font-semibold">Imported By</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map((b) => (
                  <tr key={b.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-xs">{b.fileName}</p>
                      <p className="text-xs text-muted-foreground">
                        {DATASET_CONFIGS[b.dataset]?.label ?? b.dataset} •{" "}
                        {formatDateTime(b.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="text-emerald-600 font-medium">
                        +{b.insertedCount}
                      </span>{" "}
                      /{" "}
                      <span className="text-blue-600">{b.updatedCount} upd</span> /{" "}
                      <span className="text-amber-600">{b.skippedCount} skip</span> /{" "}
                      <span className="text-red-600">{b.failedCount} fail</span>
                    </td>
                    <td className="px-4 py-3 text-xs">{b.importedByName}</td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={b.status === "COMPLETED" ? "ACTIVE" : "REVOKED"}
                        label={b.status === "COMPLETED" ? "Completed" : "Undone"}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {b.status === "COMPLETED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={undoing !== null}
                          onClick={() => undoBatch(b.id)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Undo
                        </Button>
                      )}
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
