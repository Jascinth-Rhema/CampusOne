"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Search,
  Download,
  Plus,
  Edit3,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { DatasetKey, UserRole } from "@/db/schema";
import {
  DATASET_CONFIGS,
  DATASET_KEYS,
  canImportDataset,
  canViewDataset,
} from "@/lib/import-datasets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function toFormValues(
  dataset: DatasetKey,
  row?: Record<string, unknown>
): Record<string, string> {
  if (!row) return {};
  switch (dataset) {
    case "departments":
      return {
        department_code: String(row.departmentCode ?? ""),
        department_name: String(row.departmentName ?? ""),
        hod_name: String(row.hodName ?? ""),
        hod_email: String(row.hodEmail ?? ""),
      };
    case "students":
      return {
        roll_number: String(row.rollNumber ?? ""),
        full_name: String(row.fullName ?? ""),
        department: String(row.department ?? ""),
        year: String(row.year ?? ""),
        section: String(row.section ?? ""),
        phone: String(row.phone ?? ""),
        email: String(row.email ?? ""),
        parent_phone: String(row.parentPhone ?? ""),
      };
    case "staff":
      return {
        employee_id: String(row.employeeId ?? ""),
        full_name: String(row.fullName ?? ""),
        department: String(row.department ?? ""),
        designation: String(row.designation ?? ""),
        phone: String(row.phone ?? ""),
        email: String(row.email ?? ""),
      };
    case "latecomers":
      return {
        roll_number: String(row.rollNumber ?? ""),
        date: String(row.date ?? ""),
        arrival_time: String(row.arrivalTime ?? ""),
        reason: String(row.reason ?? ""),
        id_card_collected: row.idCardCollected ? "yes" : "no",
        id_card_collected_time: String(row.idCardCollectedTime ?? ""),
        id_card_returned: row.idCardReturned ? "yes" : "no",
        id_card_returned_time: String(row.idCardReturnedTime ?? ""),
      };
    case "classrooms":
      return {
        block_name: String(row.blockName ?? ""),
        floor: String(row.floor ?? ""),
        room_number_or_name: String(row.roomNumberOrName ?? ""),
        type: String(row.type ?? "classroom"),
        seating_capacity: String(row.seatingCapacity ?? ""),
        facilities: Array.isArray(row.facilities) ? row.facilities.join(";") : "",
      };
    case "halls":
      return {
        hall_name: String(row.hallName ?? ""),
        block: String(row.block ?? ""),
        capacity: String(row.capacity ?? ""),
        facilities: Array.isArray(row.facilities) ? row.facilities.join(";") : "",
      };
    case "timetables":
      return {
        room: String(row.room ?? ""),
        day: String(row.day ?? ""),
        start_time: String(row.startTime ?? ""),
        end_time: String(row.endTime ?? ""),
        class: String(row.className ?? ""),
        faculty: String(row.faculty ?? ""),
      };
  }
}

export function MasterDataBrowser({
  userRole,
  onGoToImport,
  refreshSignal,
}: {
  userRole: UserRole;
  onGoToImport: (dataset: DatasetKey) => void;
  refreshSignal: number;
}) {
  const viewableDatasets = React.useMemo(
    () => DATASET_KEYS.filter((k) => canViewDataset(userRole, k)),
    [userRole]
  );

  const [dataset, setDataset] = React.useState<DatasetKey>(
    viewableDatasets[0] ?? "students"
  );
  const [rows, setRows] = React.useState<Array<Record<string, unknown>>>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);

  const [q, setQ] = React.useState("");
  const [departmentFilter, setDepartmentFilter] = React.useState("");
  const [yearFilter, setYearFilter] = React.useState("");
  const [sectionFilter, setSectionFilter] = React.useState("");

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formVals, setFormVals] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);

  const cfg = DATASET_CONFIGS[dataset];
  const canEdit = canImportDataset(userRole, dataset);
  const limit = 25;

  const loadRows = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (q.trim()) params.set("q", q.trim());
      if (departmentFilter.trim()) params.set("department", departmentFilter.trim());
      if (yearFilter.trim()) params.set("year", yearFilter.trim());
      if (sectionFilter.trim()) params.set("section", sectionFilter.trim());

      const res = await fetch(`/api/master-data/${dataset}?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRows(data.rows ?? []);
        setTotal(data.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [dataset, page, q, departmentFilter, yearFilter, sectionFilter, refreshSignal]);

  React.useEffect(() => {
    const t = setTimeout(() => void loadRows(), 0);
    return () => clearTimeout(t);
  }, [loadRows]);

  function openAdd() {
    setEditingId(null);
    setFormVals({});
    setModalOpen(true);
  }

  function openEdit(row: Record<string, unknown>) {
    setEditingId(String(row.id));
    setFormVals(toFormValues(dataset, row));
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const method = editingId ? "PATCH" : "POST";
      const payload = editingId ? { ...formVals, id: editingId } : formVals;
      const res = await fetch(`/api/master-data/${dataset}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Save failed");
        return;
      }
      toast.success(editingId ? "Record updated" : "Record added");
      setModalOpen(false);
      loadRows();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/master-data/${dataset}?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Delete failed");
      return;
    }
    toast.success("Record deleted");
    loadRows();
  }

  function exportCsv() {
    const params = new URLSearchParams({ format: "csv" });
    if (q.trim()) params.set("q", q.trim());
    if (departmentFilter.trim()) params.set("department", departmentFilter.trim());
    if (yearFilter.trim()) params.set("year", yearFilter.trim());
    if (sectionFilter.trim()) params.set("section", sectionFilter.trim());
    window.location.href = `/api/master-data/${dataset}?${params.toString()}`;
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-4">
      {/* Dataset Tabs & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Select
          value={dataset}
          onValueChange={(v) => {
            setDataset(v as DatasetKey);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {viewableDatasets.map((k) => (
              <SelectItem key={k} value={k}>
                {DATASET_CONFIGS[k].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          {canEdit && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onGoToImport(dataset)}
              >
                Import CSV/XLSX
              </Button>
              <Button type="button" size="sm" onClick={openAdd}>
                <Plus className="h-4 w-4" />
                Add {cfg.label}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 grid sm:grid-cols-4 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder={`Search ${cfg.label.toLowerCase()}...`}
              className="pl-9"
            />
          </div>
          {userRole !== "HOD" && (
            <Input
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter department (exact)"
            />
          )}
          {(dataset === "students" || dataset === "latecomers") && (
            <div className="grid grid-cols-2 gap-2">
              <Input
                value={yearFilter}
                onChange={(e) => {
                  setYearFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Year"
              />
              <Input
                value={sectionFilter}
                onChange={(e) => {
                  setSectionFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Section"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Table / Empty state */}
      {loading ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Loading {cfg.label}...
          </CardContent>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState
          title={`No ${cfg.label} records yet`}
          description={`Start by adding a ${cfg.label.toLowerCase()} record manually or importing your real CSV/Excel dataset.`}
          onAdd={canEdit ? openAdd : undefined}
          addLabel={`Add ${cfg.label}`}
          onImport={canEdit ? () => onGoToImport(dataset) : undefined}
          importLabel="Import CSV"
        />
      ) : (
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              {cfg.label} ({total.toLocaleString()})
            </CardTitle>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>
                Page {page} of {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  {cfg.columns.map((c) => (
                    <th key={c.key} className="px-4 py-3 text-left font-semibold whitespace-nowrap">
                      {c.label}
                    </th>
                  ))}
                  {canEdit && (
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const mapped = toFormValues(dataset, r);
                  return (
                    <tr key={String(r.id)} className="hover:bg-muted/20">
                      {cfg.columns.map((c) => (
                        <td key={c.key} className="px-4 py-2.5 whitespace-nowrap text-xs">
                          {mapped[c.key] || "—"}
                        </td>
                      ))}
                      {canEdit && (
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => openEdit(r)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDelete(String(r.id))}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Manual Add / Edit Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingId ? `Edit ${cfg.label}` : `Add ${cfg.label}`}
            </DialogTitle>
            <DialogDescription>{cfg.uniqueDescription}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            {cfg.columns.map((c) => (
              <div key={c.key} className="space-y-1">
                <Label className="text-xs">
                  {c.label} {c.required && <span className="text-red-500">*</span>}
                </Label>
                <Input
                  required={c.required}
                  value={formVals[c.key] ?? ""}
                  onChange={(e) =>
                    setFormVals((prev) => ({ ...prev, [c.key]: e.target.value }))
                  }
                  placeholder={
                    c.type === "date"
                      ? "DD-MM-YYYY or YYYY-MM-DD"
                      : c.type === "time"
                      ? "09:30 AM or 14:30"
                      : c.type === "semicolon_list"
                      ? "Projector;Wi-Fi;AC"
                      : ""
                  }
                />
              </div>
            ))}
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
