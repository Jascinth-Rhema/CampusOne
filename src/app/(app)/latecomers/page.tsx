"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { addCampusOnePdfHeader } from "@/lib/pdf-brand";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  ClockAlert,
  QrCode,
  Search,
  CreditCard,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Download,
  UserCheck,
  AlertTriangle,
  Upload,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { QrScannerDialog } from "@/components/qr-scanner-dialog";
import type { UserRole } from "@/db/schema";

interface StudentLookupItem {
  id: string;
  rollNumber: string;
  fullName: string;
  department: string;
  year: string;
  section: string;
}

interface LatecomerRecord {
  id: string;
  rollNumber: string;
  studentName: string | null;
  department: string;
  year: string | null;
  section: string | null;
  date: string;
  arrivalTime: string;
  reason: string | null;
  status: "LATE_RECORDED" | "ID_COLLECTED" | "ID_RETURNED";
  idCardCollected: boolean;
  idCardCollectedTime: string | null;
  idCardReturned: boolean;
  idCardReturnedTime: string | null;
}

interface LatecomersResponse {
  records: LatecomerRecord[];
  pendingReturns: LatecomerRecord[];
  today: string;
  facets?: {
    departments: string[];
    years: string[];
    sections: string[];
  };
  analytics: {
    total: number;
    todayCount: number;
    pendingReturnCount: number;
    departmentChart: Array<{ department: string; count: number }>;
    trendChart: Array<{ date: string; count: number }>;
    arrivalDistribution: Array<{ hour: string; count: number }>;
    topRepeatOffenders: Array<{
      rollNumber: string;
      studentName: string;
      department: string;
      count: number;
    }>;
  };
}

export default function LatecomersPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [data, setData] = React.useState<LatecomersResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  // Filters
  const [search, setSearch] = React.useState("");
  const [deptFilter, setDeptFilter] = React.useState("ALL");
  const [yearFilter, setYearFilter] = React.useState("ALL");
  const [sectionFilter, setSectionFilter] = React.useState("ALL");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");

  // Record latecomer state (Security / Admins)
  const [lookupQuery, setLookupQuery] = React.useState("");
  const [lookupResults, setLookupResults] = React.useState<StudentLookupItem[]>([]);
  const [selectedStudent, setSelectedStudent] = React.useState<StudentLookupItem | null>(null);
  const [reason, setReason] = React.useState("");
  const [collectIdNow, setCollectIdNow] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [updatingId, setUpdatingId] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (deptFilter !== "ALL") params.set("department", deptFilter);
      if (yearFilter !== "ALL") params.set("year", yearFilter);
      if (sectionFilter !== "ALL") params.set("section", sectionFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const res = await fetch(`/api/latecomers?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as LatecomersResponse;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [search, deptFilter, yearFilter, sectionFilter, statusFilter, fromDate, toDate]);

  React.useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((m) => {
        if (m?.user?.role) setRole(m.user.role);
      });
  }, []);

  React.useEffect(() => {
    const t = setTimeout(() => void loadData(), 0);
    return () => clearTimeout(t);
  }, [loadData]);

  React.useEffect(() => {
    if (!lookupQuery.trim() || selectedStudent?.rollNumber === lookupQuery.trim()) {
      const ct = setTimeout(() => setLookupResults([]), 0);
      return () => clearTimeout(ct);
    }
    const t = setTimeout(async () => {
      const res = await fetch(
        `/api/latecomers/lookup?q=${encodeURIComponent(lookupQuery.trim())}`
      );
      if (res.ok) {
        const json = await res.json();
        setLookupResults(json.students ?? []);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [lookupQuery, selectedStudent]);

  async function handleQrScan(raw: string) {
    const res = await fetch(`/api/latecomers/lookup?q=${encodeURIComponent(raw)}`);
    if (!res.ok) {
      toast.error("Could not look up scanned QR code");
      return;
    }
    const json = await res.json();
    const list = (json.students ?? []) as StudentLookupItem[];
    if (list.length === 0) {
      toast.error(`No student matched "${raw}" in master data`);
      return;
    }
    setSelectedStudent(list[0]);
    setLookupQuery(list[0].rollNumber);
    setLookupResults([]);
    toast.success(`Selected ${list[0].fullName} (${list[0].rollNumber})`);
  }

  async function handleRecordLate(e: React.FormEvent) {
    e.preventDefault();
    const roll = selectedStudent?.rollNumber || lookupQuery.trim();
    if (!roll) {
      toast.error("Please search or scan a student roll number");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/latecomers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rollNumber: roll,
          reason: reason.trim() || null,
          collectIdCard: collectIdNow,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to record latecomer");
        return;
      }
      toast.success(
        collectIdNow
          ? `Recorded late arrival and collected ID card for ${json.record.studentName}`
          : `Recorded late arrival for ${json.record.studentName}`
      );
      setSelectedStudent(null);
      setLookupQuery("");
      setReason("");
      setCollectIdNow(false);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleIdAction(id: string, action: "collect_id" | "return_id") {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/latecomers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to update ID status");
        return;
      }
      toast.success(
        action === "collect_id"
          ? "Marked ID card collected & notified student"
          : "Marked ID card returned & notified student"
      );
      await loadData();
    } finally {
      setUpdatingId(null);
    }
  }

  function exportExcel() {
    const rows = data?.records ?? [];
    if (rows.length === 0) {
      toast.error("No records to export");
      return;
    }
    const sheetData = rows.map((r) => ({
      "Roll Number": r.rollNumber,
      "Student Name": r.studentName ?? "",
      Department: r.department,
      Year: r.year ?? "",
      Section: r.section ?? "",
      Date: r.date,
      "Arrival Time": r.arrivalTime,
      Status: r.status,
      "ID Collected": r.idCardCollected ? "Yes" : "No",
      "Collected Time": r.idCardCollectedTime ?? "",
      "ID Returned": r.idCardReturned ? "Yes" : "No",
      "Returned Time": r.idCardReturnedTime ?? "",
      Reason: r.reason ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Latecomers");
    XLSX.writeFile(wb, `campusone-latecomers-${data?.today ?? "report"}.xlsx`);
    toast.success("Downloaded Excel report");
  }

  async function exportPdf() {
    const rows = data?.records ?? [];
    if (rows.length === 0) {
      toast.error("No records to export");
      return;
    }
    const doc = new jsPDF({ orientation: "landscape" });
    const startY = await addCampusOnePdfHeader(
      doc,
      "Latecomer Report",
      `Generated on ${new Date().toLocaleString()} | Records: ${rows.length}`
    );

    autoTable(doc, {
      startY: startY + 2,
      head: [
        [
          "Roll No",
          "Name",
          "Department",
          "Yr/Sec",
          "Date",
          "Arrival",
          "Status",
          "ID Collected",
          "ID Returned",
          "Reason",
        ],
      ],
      body: rows.map((r) => [
        r.rollNumber,
        r.studentName ?? "-",
        r.department,
        `${r.year ?? "-"}/${r.section ?? "-"}`,
        r.date,
        r.arrivalTime,
        r.status,
        r.idCardCollected ? r.idCardCollectedTime || "Yes" : "No",
        r.idCardReturned ? r.idCardReturnedTime || "Yes" : "No",
        r.reason ?? "-",
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [122, 31, 61] },
    });
    doc.save(`campusone-latecomers-${data?.today ?? "report"}.pdf`);
    toast.success("Downloaded PDF report");
  }

  const canRecord =
    role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN" || role === "SECURITY";
  const canImport =
    role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN" || role === "SECURITY";
  const isStudent = role === "STUDENT";

  if (loading || !role) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    );
  }

  // Student personal view
  if (isStudent) {
    const myRecords = data?.records ?? [];
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Late Arrival & ID Card Status</h1>
          <p className="text-sm text-muted-foreground">
            Track your recorded late arrivals and whether your ID card is held or returned by Security.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="p-5">
              <p className="text-xs text-muted-foreground">Total Late Records</p>
              <p className="mt-1 text-2xl font-bold">{myRecords.length}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <p className="text-xs text-muted-foreground">ID Card With Security</p>
              <p className="mt-1 text-2xl font-bold text-amber-600">
                {data?.pendingReturns.length ?? 0}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <p className="text-xs text-muted-foreground">Returned ID Cards</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {myRecords.filter((r) => r.idCardReturned).length}
              </p>
            </CardContent>
          </Card>
        </div>

        {myRecords.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-7 w-7" />}
            title="No late arrival records"
            description="You have a clean attendance record. Any late arrival or ID card collection recorded by Security will appear here."
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Your Late Arrival History</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Arrival Time</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">ID Collected</th>
                    <th className="py-2.5 pr-4">ID Returned</th>
                    <th className="py-2.5">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {myRecords.map((r) => (
                    <tr key={r.id} className="border-b border-border/60">
                      <td className="py-3 pr-4 font-medium">{r.date}</td>
                      <td className="py-3 pr-4 font-mono text-xs">{r.arrivalTime}</td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {r.idCardCollected ? `Yes (${r.idCardCollectedTime || "-"})` : "No"}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {r.idCardReturned ? `Yes (${r.idCardReturnedTime || "-"})` : "No"}
                      </td>
                      <td className="py-3 text-muted-foreground">{r.reason || "—"}</td>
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

  const analytics = data?.analytics;
  const records = data?.records ?? [];
  const pendingReturns = data?.pendingReturns ?? [];
  const departments = data?.facets?.departments ?? [];
  const years = data?.facets?.years ?? [];
  const sections = data?.facets?.sections ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ClockAlert className="h-6 w-6 text-primary" />
            Latecomer Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Scan ID QR or search roll numbers, track ID card collection/return, and monitor repeat latecomers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canRecord && (
            <Button variant="outline" onClick={() => setScannerOpen(true)}>
              <QrCode className="h-4 w-4" />
              Scan ID QR
            </Button>
          )}
          {canImport && (
            <Button variant="outline" asChild>
              <Link href="/import?dataset=latecomers">
                <Upload className="h-4 w-4" />
                Import CSV
              </Link>
            </Button>
          )}
          <Button variant="outline" onClick={exportExcel}>
            <FileSpreadsheet className="h-4 w-4" />
            Excel
          </Button>
          <Button onClick={exportPdf}>
            <FileText className="h-4 w-4" />
            PDF
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Today&apos;s Latecomers</p>
              <p className="mt-1 text-2xl font-bold">{analytics?.todayCount ?? 0}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{data?.today}</p>
            </div>
            <div className="h-10 w-10 rounded-xl campus-gradient-soft flex items-center justify-center text-primary">
              <ClockAlert className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Pending ID Returns</p>
              <p className="mt-1 text-2xl font-bold text-amber-600">
                {analytics?.pendingReturnCount ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Cards held at gate</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600">
              <CreditCard className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Filtered Records</p>
              <p className="mt-1 text-2xl font-bold">{analytics?.total ?? 0}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Scoped to your role</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-600">
              <UserCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Repeat Offenders (3+)</p>
              <p className="mt-1 text-2xl font-bold text-red-600">
                {analytics?.topRepeatOffenders.filter((o) => o.count >= 3).length ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">HOD alerted automatically</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-red-500/10 flex items-center justify-center text-red-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Record Late Arrival Form (Security / Admins) */}
      {canRecord && (
        <Card>
          <CardHeader>
            <CardTitle>Record Late Arrival</CardTitle>
            <CardDescription>
              Date, arrival time, and department are captured automatically from the student record.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRecordLate} className="grid gap-4 md:grid-cols-12 items-end">
              <div className="md:col-span-4 space-y-1.5 relative">
                <Label>Student Roll Number or Name</Label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={lookupQuery}
                      onChange={(e) => {
                        setLookupQuery(e.target.value);
                        setSelectedStudent(null);
                      }}
                      placeholder="Search roll no (e.g. 22CS001)..."
                      className="pl-9"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setScannerOpen(true)}
                    title="Scan ID QR"
                  >
                    <QrCode className="h-4 w-4" />
                  </Button>
                </div>
                {lookupResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-[72px] z-30 rounded-xl border border-border bg-popover p-1 shadow-xl">
                    {lookupResults.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedStudent(s);
                          setLookupQuery(s.rollNumber);
                          setLookupResults([]);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary cursor-pointer"
                      >
                        <div>
                          <p className="font-semibold">{s.fullName}</p>
                          <p className="text-xs text-muted-foreground">
                            {s.rollNumber} • {s.department} ({s.year}-{s.section})
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <Label>Detected Student & Dept</Label>
                <div className="h-10 rounded-xl border border-border bg-muted/50 px-3 flex items-center text-sm truncate">
                  {selectedStudent ? (
                    <span className="font-medium truncate">
                      {selectedStudent.fullName} ({selectedStudent.department})
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      Select from lookup or QR scan
                    </span>
                  )}
                </div>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <Label htmlFor="late-reason">Reason (optional)</Label>
                <Input
                  id="late-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Bus delay"
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-2">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={collectIdNow}
                    onChange={(e) => setCollectIdNow(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  Collect ID Card
                </label>
                <Button type="submit" disabled={submitting} className="w-full">
                  {submitting ? "Saving..." : "Record Late"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="records">
        <TabsList>
          <TabsTrigger value="records">All Records ({records.length})</TabsTrigger>
          <TabsTrigger value="pending">
            Pending ID Returns ({pendingReturns.length})
          </TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="reports">Reports & Export</TabsTrigger>
        </TabsList>

        {/* TAB 1: ALL RECORDS */}
        <TabsContent value="records" className="space-y-4">
          <Card>
            <CardContent className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="lg:col-span-2 relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search roll no, student, reason..."
                  className="pl-9"
                />
              </div>
              {role !== "HOD" && (
                <Select value={deptFilter} onValueChange={setDeptFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Department" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Departments</SelectItem>
                    {departments.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  <SelectItem value="LATE_RECORDED">Late Recorded</SelectItem>
                  <SelectItem value="ID_COLLECTED">ID Collected</SelectItem>
                  <SelectItem value="ID_RETURNED">ID Returned</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
              />
            </CardContent>
          </Card>

          {records.length === 0 ? (
            <EmptyState
              icon={<ClockAlert className="h-7 w-7" />}
              title="No latecomer records yet"
              description="Record late arrivals above using roll number search or ID QR scan, or bulk import past records via CSV."
              importHref={canImport ? "/import?dataset=latecomers" : undefined}
              importLabel="Import Latecomers CSV"
            />
          ) : (
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                      <th className="p-3">Student</th>
                      <th className="p-3">Department</th>
                      <th className="p-3">Date & Time</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">ID Timeline</th>
                      <th className="p-3">Reason</th>
                      {canRecord && <th className="p-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((r) => (
                      <tr key={r.id} className="border-b border-border/60 hover:bg-muted/20">
                        <td className="p-3">
                          <p className="font-semibold">{r.studentName || r.rollNumber}</p>
                          <p className="text-xs font-mono text-muted-foreground">
                            {r.rollNumber}
                          </p>
                        </td>
                        <td className="p-3 text-xs">
                          <p className="font-medium">{r.department}</p>
                          <p className="text-muted-foreground">
                            Yr {r.year || "-"} • Sec {r.section || "-"}
                          </p>
                        </td>
                        <td className="p-3 text-xs">
                          <p className="font-medium">{r.date}</p>
                          <p className="font-mono text-muted-foreground">{r.arrivalTime}</p>
                        </td>
                        <td className="p-3">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {r.idCardCollected && (
                            <p>Collected: {r.idCardCollectedTime || "Yes"}</p>
                          )}
                          {r.idCardReturned && (
                            <p className="text-emerald-600 dark:text-emerald-400">
                              Returned: {r.idCardReturnedTime || "Yes"}
                            </p>
                          )}
                          {!r.idCardCollected && !r.idCardReturned && <span>—</span>}
                        </td>
                        <td className="p-3 text-xs text-muted-foreground max-w-[180px] truncate">
                          {r.reason || "—"}
                        </td>
                        {canRecord && (
                          <td className="p-3 text-right space-x-2 whitespace-nowrap">
                            {r.status === "LATE_RECORDED" && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={updatingId === r.id}
                                onClick={() => handleIdAction(r.id, "collect_id")}
                              >
                                Collect ID
                              </Button>
                            )}
                            {r.status === "ID_COLLECTED" && (
                              <Button
                                size="sm"
                                disabled={updatingId === r.id}
                                onClick={() => handleIdAction(r.id, "return_id")}
                              >
                                Mark Returned
                              </Button>
                            )}
                            {r.status === "ID_RETURNED" && (
                              <span className="text-xs text-emerald-600 font-medium">
                                Completed
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* TAB 2: PENDING RETURNS */}
        <TabsContent value="pending">
          {pendingReturns.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-7 w-7" />}
              title="No pending ID card returns"
              description="All collected student ID cards have been returned."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pendingReturns.map((r) => (
                <Card key={r.id} className="border-amber-500/40">
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">{r.studentName || r.rollNumber}</p>
                        <p className="text-xs font-mono text-muted-foreground">
                          {r.rollNumber} • {r.department}
                        </p>
                      </div>
                      <StatusBadge status="ID_COLLECTED" />
                    </div>
                    <div className="rounded-xl bg-muted/50 p-3 text-xs space-y-1">
                      <p>
                        <span className="text-muted-foreground">Late Date:</span> {r.date} at{" "}
                        {r.arrivalTime}
                      </p>
                      <p>
                        <span className="text-muted-foreground">ID Collected At:</span>{" "}
                        {r.idCardCollectedTime || r.arrivalTime}
                      </p>
                      {r.reason && (
                        <p>
                          <span className="text-muted-foreground">Reason:</span> {r.reason}
                        </p>
                      )}
                    </div>
                    {canRecord && (
                      <Button
                        className="w-full"
                        disabled={updatingId === r.id}
                        onClick={() => handleIdAction(r.id, "return_id")}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Mark ID Returned
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: ANALYTICS */}
        <TabsContent value="analytics" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Department-wise Latecomers</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                {!analytics?.departmentChart.length ? (
                  <p className="text-sm text-muted-foreground pt-20 text-center">
                    No data yet.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.departmentChart}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="department" tick={{ fontSize: 11 }} />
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
                <CardTitle>Daily Late Arrival Trend</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                {!analytics?.trendChart.length ? (
                  <p className="text-sm text-muted-foreground pt-20 text-center">
                    No data yet.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analytics.trendChart}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="count"
                        stroke="var(--chart-accent)"
                        strokeWidth={2.5}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Arrival-Time Distribution</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                {!analytics?.arrivalDistribution.length ? (
                  <p className="text-sm text-muted-foreground pt-20 text-center">
                    No data yet.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.arrivalDistribution}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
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
                <CardTitle>Top Repeat Offenders</CardTitle>
                <CardDescription>
                  Students with highest late counts (HOD notified at threshold)
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!analytics?.topRepeatOffenders.length ? (
                  <p className="text-sm text-muted-foreground py-8 text-center">
                    No repeat records yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {analytics.topRepeatOffenders.map((stu) => (
                      <div
                        key={stu.rollNumber}
                        className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                      >
                        <div>
                          <p className="font-semibold">{stu.studentName}</p>
                          <p className="text-xs text-muted-foreground">
                            {stu.rollNumber} • {stu.department}
                          </p>
                        </div>
                        <StatusBadge
                          status={stu.count >= 3 ? "HIGH" : "MEDIUM"}
                          label={`${stu.count} times`}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 4: REPORTS */}
        <TabsContent value="reports">
          <Card>
            <CardHeader>
              <CardTitle>Filter & Export Reports</CardTitle>
              <CardDescription>
                Filter by date range, department, year, and section, then export as PDF or Excel.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="space-y-1.5">
                  <Label>From Date</Label>
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>To Date</Label>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                  />
                </div>
                {role !== "HOD" && (
                  <div className="space-y-1.5">
                    <Label>Department</Label>
                    <Select value={deptFilter} onValueChange={setDeptFilter}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Departments</SelectItem>
                        {departments.map((d) => (
                          <SelectItem key={d} value={d}>
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label>Year</Label>
                  <Select value={yearFilter} onValueChange={setYearFilter}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Years</SelectItem>
                      {years.map((y) => (
                        <SelectItem key={y} value={y}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Section</Label>
                  <Select value={sectionFilter} onValueChange={setSectionFilter}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Sections</SelectItem>
                      {sections.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-4">
                <p className="text-sm">
                  Matching records ready for export:{" "}
                  <span className="font-bold">{records.length}</span>
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={exportExcel}>
                    <Download className="h-4 w-4" />
                    Export Excel (.xlsx)
                  </Button>
                  <Button onClick={exportPdf}>
                    <Download className="h-4 w-4" />
                    Export PDF
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <QrScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        title="Scan Student ID Card QR"
        description="Scan a student's ID QR code or enter their roll number manually."
        placeholder="e.g. 22CS001 or STUDENT:22CS001"
        onScan={handleQrScan}
      />
    </div>
  );
}
