"use client";

import * as React from "react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { addCampusOnePdfHeader } from "@/lib/pdf-brand";
import {
  Wrench,
  Plus,
  Search,
  MapPin,
  Clock,
  CheckCircle2,
  RotateCcw,
  FileSpreadsheet,
  FileText,
  AlertTriangle,
  UserCheck,
  BarChart3,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { PhotoUploader } from "@/components/complaints/photo-uploader";
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
} from "@/lib/complaints-constants";
import type {
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  UserRole,
} from "@/db/schema";

interface ComplaintRecord {
  id: string;
  ticketNumber: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  blockName: string;
  floor: string;
  roomNumberOrName: string;
  classroomId: string | null;
  departmentName: string;
  priority: ComplaintPriority;
  status: ComplaintStatus;
  photos: string[];
  afterPhotos: string[];
  complainantId: string;
  complainantName: string;
  complainantEmail: string;
  assignedToId: string | null;
  assignedToName: string | null;
  assignedDepartment: string | null;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  reopenedCount: number;
  createdAt: string;
  updatedAt: string;
}

interface TimelineEntry {
  id: string;
  complaintId: string;
  status: ComplaintStatus;
  actorId: string;
  actorName: string;
  actorRole: string;
  note: string | null;
  photos: string[];
  createdAt: string;
}

interface ClassroomLocation {
  id: string;
  blockName: string;
  floor: string;
  roomNumberOrName: string;
  type: string;
  departmentOwner: string | null;
}

interface MaintStaffMember {
  id: string;
  name: string;
  email: string;
  departmentName: string | null;
}

interface ReportResponse {
  summary: {
    total: number;
    resolved: number;
    pending: number;
    inProgress: number;
    highPriority: number;
    lowPriority: number;
    avgResolutionHours: number;
  };
  byCategory: Array<{
    category: string;
    count: number;
    resolved: number;
    open: number;
  }>;
  byDepartment: Array<{
    department: string;
    count: number;
    resolved: number;
    open: number;
  }>;
  rows: Array<{
    id: string;
    ticketNumber: string;
    title: string;
    category: string;
    departmentName: string;
    blockName: string;
    floor: string;
    roomNumberOrName: string;
    priority: string;
    status: string;
    complainantName: string;
    assignedToName: string | null;
    createdAt: string;
    resolvedAt: string | null;
  }>;
}

export function ComplaintsClient({
  userId,
  userRole,
}: {
  userId: string;
  userRole: UserRole;
}) {
  const canCreate = userRole === "FACULTY_STAFF";
  const isAdmin = ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(userRole);
  const canReassign = isAdmin || userRole === "HOD";

  const [loading, setLoading] = React.useState(true);
  const [items, setItems] = React.useState<ComplaintRecord[]>([]);
  const [locations, setLocations] = React.useState<ClassroomLocation[]>([]);
  const [maintStaff, setMaintStaff] = React.useState<MaintStaffMember[]>([]);
  const [counts, setCounts] = React.useState({
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    highPriority: 0,
  });

  // Filters
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [categoryFilter, setCategoryFilter] = React.useState("ALL");
  const [priorityFilter, setPriorityFilter] = React.useState("ALL");

  // Raise dialog
  const [createOpen, setCreateOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<ComplaintCategory>("Electrical");
  const [priority, setPriority] = React.useState<ComplaintPriority>("LOW");
  const [selectedBlock, setSelectedBlock] = React.useState("");
  const [selectedFloor, setSelectedFloor] = React.useState("");
  const [selectedClassroomId, setSelectedClassroomId] = React.useState("");
  const [customLocationMode, setCustomLocationMode] = React.useState(false);
  const [customBlock, setCustomBlock] = React.useState("");
  const [customFloor, setCustomFloor] = React.useState("");
  const [customRoom, setCustomRoom] = React.useState("");
  const [photos, setPhotos] = React.useState<string[]>([]);

  // Detail modal
  const [detailOpen, setDetailOpen] = React.useState(false);
  const [activeComplaint, setActiveComplaint] =
    React.useState<ComplaintRecord | null>(null);
  const [timeline, setTimeline] = React.useState<TimelineEntry[]>([]);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [reassignId, setReassignId] = React.useState("");
  const [maintStatus, setMaintStatus] = React.useState<"IN_PROGRESS" | "RESOLVED">(
    "IN_PROGRESS"
  );
  const [resolutionNotes, setResolutionNotes] = React.useState("");
  const [afterPhotos, setAfterPhotos] = React.useState<string[]>([]);
  const [reopenReason, setReopenReason] = React.useState("");
  const [acting, setActing] = React.useState(false);

  // Reports state
  const [repFrom, setRepFrom] = React.useState("");
  const [repTo, setRepTo] = React.useState("");
  const [repCategory, setRepCategory] = React.useState("ALL");
  const [repDept, setRepDept] = React.useState("ALL");
  const [repPriority, setRepPriority] = React.useState("ALL");
  const [reportData, setReportData] = React.useState<ReportResponse | null>(null);
  const [reportLoading, setReportLoading] = React.useState(false);

  const loadComplaints = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (categoryFilter !== "ALL") qs.set("category", categoryFilter);
      if (priorityFilter !== "ALL") qs.set("priority", priorityFilter);
      if (search.trim()) qs.set("q", search.trim());
      const res = await fetch(`/api/complaints?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        toast.error(j.error || "Failed to load complaints");
        return;
      }
      const data = await res.json();
      setItems(data.complaints ?? []);
      setLocations(data.locations ?? []);
      setMaintStaff(data.maintenanceStaff ?? []);
      setCounts(
        data.counts ?? {
          total: 0,
          open: 0,
          inProgress: 0,
          resolved: 0,
          highPriority: 0,
        }
      );
      if ((data.locations ?? []).length === 0) {
        setCustomLocationMode(true);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, priorityFilter, search]);

  React.useEffect(() => {
    const t = setTimeout(() => void loadComplaints(), 0);
    return () => clearTimeout(t);
  }, [loadComplaints]);

  const loadReports = React.useCallback(async () => {
    setReportLoading(true);
    try {
      const qs = new URLSearchParams();
      if (repFrom) qs.set("fromDate", repFrom);
      if (repTo) qs.set("toDate", repTo);
      if (repCategory !== "ALL") qs.set("category", repCategory);
      if (repDept !== "ALL") qs.set("department", repDept);
      if (repPriority !== "ALL") qs.set("priority", repPriority);
      const res = await fetch(`/api/complaints/reports?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setReportData(await res.json());
      }
    } finally {
      setReportLoading(false);
    }
  }, [repFrom, repTo, repCategory, repDept, repPriority]);

  React.useEffect(() => {
    const t = setTimeout(() => void loadReports(), 0);
    return () => clearTimeout(t);
  }, [loadReports]);

  // Cascading master data blocks -> floors -> rooms
  const blocks = React.useMemo(
    () => Array.from(new Set(locations.map((l) => l.blockName))).sort(),
    [locations]
  );

  const floors = React.useMemo(() => {
    if (!selectedBlock) return [];
    return Array.from(
      new Set(
        locations
          .filter((l) => l.blockName === selectedBlock)
          .map((l) => l.floor)
      )
    ).sort();
  }, [locations, selectedBlock]);

  const rooms = React.useMemo(() => {
    if (!selectedBlock || !selectedFloor) return [];
    return locations.filter(
      (l) => l.blockName === selectedBlock && l.floor === selectedFloor
    );
  }, [locations, selectedBlock, selectedFloor]);

  async function handleRaiseSubmit(e: React.FormEvent) {
    e.preventDefault();
    let blockName = customBlock.trim();
    let floor = customFloor.trim();
    let roomNumberOrName = customRoom.trim();
    let classroomId: string | null = null;

    if (!customLocationMode && locations.length > 0) {
      const roomObj = rooms.find((r) => r.id === selectedClassroomId);
      if (!roomObj) {
        toast.error("Please select Block, Floor, and Room from master data");
        return;
      }
      blockName = roomObj.blockName;
      floor = roomObj.floor;
      roomNumberOrName = roomObj.roomNumberOrName;
      classroomId = roomObj.id;
    } else if (!blockName || !floor || !roomNumberOrName) {
      toast.error("Please fill Block, Floor, and Room/Location");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/complaints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          category,
          priority,
          blockName,
          floor,
          roomNumberOrName,
          classroomId,
          photos,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to submit complaint");
        return;
      }
      toast.success(
        `Complaint ${data.complaint.ticketNumber} submitted${
          data.complaint.assignedToName
            ? ` and auto-routed to ${data.complaint.assignedToName}`
            : ""
        }`
      );
      setTitle("");
      setDescription("");
      setCategory("Electrical");
      setPriority("LOW");
      setSelectedBlock("");
      setSelectedFloor("");
      setSelectedClassroomId("");
      setCustomBlock("");
      setCustomFloor("");
      setCustomRoom("");
      setPhotos([]);
      setCreateOpen(false);
      await loadComplaints();
      await loadReports();
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetail(c: ComplaintRecord) {
    setActiveComplaint(c);
    setReassignId(c.assignedToId || "");
    setMaintStatus(c.status === "IN_PROGRESS" ? "RESOLVED" : "IN_PROGRESS");
    setResolutionNotes(c.resolutionNotes || "");
    setAfterPhotos([]);
    setReopenReason("");
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/complaints/${c.id}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setActiveComplaint(data.complaint);
        setTimeline(data.timeline ?? []);
      }
    } finally {
      setDetailLoading(false);
    }
  }

  async function patchActiveComplaint(
    payload: Record<string, unknown>,
    successMsg: string
  ) {
    if (!activeComplaint) return;
    setActing(true);
    try {
      const res = await fetch(`/api/complaints/${activeComplaint.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Action failed");
        return;
      }
      toast.success(successMsg);
      setActiveComplaint(data.complaint);
      setTimeline(data.timeline ?? []);
      setAfterPhotos([]);
      setReopenReason("");
      await loadComplaints();
      await loadReports();
    } finally {
      setActing(false);
    }
  }

  function exportReportExcel() {
    if (!reportData || reportData.rows.length === 0) {
      toast.error("No complaint data to export");
      return;
    }
    const sheetRows = reportData.rows.map((r) => ({
      Ticket: r.ticketNumber,
      Title: r.title,
      Category: r.category,
      Department: r.departmentName,
      Location: `${r.blockName} / Fl ${r.floor} / ${r.roomNumberOrName}`,
      Priority: r.priority,
      Status: r.status,
      Complainant: r.complainantName,
      AssignedTo: r.assignedToName || "Unassigned",
      Created: new Date(r.createdAt).toLocaleString(),
      ResolvedAt: r.resolvedAt ? new Date(r.resolvedAt).toLocaleString() : "",
    }));
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Complaints");
    XLSX.writeFile(
      wb,
      `complaints-report-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  }

  async function exportReportPdf() {
    if (!reportData) return;
    const doc = new jsPDF({ orientation: "landscape" });
    const s = reportData.summary;
    const startY = await addCampusOnePdfHeader(
      doc,
      "Complaint Analytics Report",
      `Total: ${s.total} | Resolved: ${s.resolved} | Pending: ${s.pending} | In Progress: ${s.inProgress} | High: ${s.highPriority} | Low: ${s.lowPriority} | Avg Resolution: ${s.avgResolutionHours} hrs`
    );
    autoTable(doc, {
      startY: startY + 2,
      head: [
        [
          "Ticket",
          "Title",
          "Category",
          "Location",
          "Priority",
          "Status",
          "Complainant",
          "Assignee",
          "Created",
        ],
      ],
      body: reportData.rows.map((r) => [
        r.ticketNumber,
        r.title,
        r.category,
        `${r.blockName} Fl ${r.floor} ${r.roomNumberOrName}`,
        r.priority,
        r.status,
        r.complainantName,
        r.assignedToName || "Unassigned",
        r.createdAt.slice(0, 10),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [122, 31, 61] },
    });
    doc.save(`complaints-report-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  const uniqueDepts = React.useMemo(() => {
    const set = new Set<string>();
    for (const c of items) set.add(c.departmentName);
    if (reportData) {
      for (const d of reportData.byDepartment) set.add(d.department);
    }
    return Array.from(set).sort();
  }, [items, reportData]);

  const canMaintAct =
    activeComplaint &&
    ((userRole === "MAINTENANCE" && activeComplaint.assignedToId === userId) ||
      isAdmin);

  const canComplainantConfirmOrReopen =
    activeComplaint &&
    (activeComplaint.complainantId === userId || isAdmin);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Wrench className="h-6 w-6 text-primary" />
            Complaint Management
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {userRole === "MAINTENANCE"
              ? "View complaints assigned to you, update work progress, and upload resolution photos."
              : userRole === "FACULTY_STAFF"
              ? "Raise facility or IT complaints with camera/gallery photos and track live maintenance updates."
              : "Monitor complaints, reassign maintenance technicians, and export resolution reports."}
          </p>
        </div>

        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Raise Complaint
          </Button>
        ) : (
          <div className="rounded-xl border border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
            Only Faculty/Staff accounts can raise new complaints.
          </div>
        )}
      </div>

      {/* KPI cards */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Visible</p>
            <p className="text-2xl font-bold mt-1">{counts.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Open / Assigned</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{counts.open}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">In Progress</p>
            <p className="text-2xl font-bold text-blue-600 mt-1">{counts.inProgress}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Resolved / Closed</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">
              {counts.resolved}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">High Priority</p>
            <p className="text-2xl font-bold text-red-600 mt-1">
              {counts.highPriority}
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="tickets">
        <TabsList>
          <TabsTrigger value="tickets">Complaints Queue</TabsTrigger>
          <TabsTrigger value="reports">Reports &amp; Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="tickets" className="space-y-4">
          <Card>
            <CardContent className="p-4 flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-3" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ticket, location, title, or assignee..."
                  className="pl-9"
                />
              </div>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[155px]">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  {COMPLAINT_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st.replace("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Categories</SelectItem>
                  {COMPLAINT_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={priorityFilter} onValueChange={setPriorityFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="All Priorities" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Priorities</SelectItem>
                  {COMPLAINT_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          {loading ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                Loading complaints...
              </CardContent>
            </Card>
          ) : items.length === 0 ? (
            <Card>
              <CardContent className="py-14 text-center space-y-2">
                <Wrench className="h-9 w-9 text-muted-foreground mx-auto opacity-60" />
                <p className="font-semibold">No complaints found</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {canCreate
                    ? 'Click "Raise Complaint" to report an electrical, plumbing, IT, furniture, lab, or facility issue.'
                    : "Complaints matching your role and filters will appear here once submitted."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {items.map((c) => (
                <Card
                  key={c.id}
                  onClick={() => void openDetail(c)}
                  className="cursor-pointer hover:border-primary/50 transition-colors"
                >
                  <CardContent className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {c.ticketNumber} • {c.category}
                        </span>
                        <h3 className="font-semibold text-base leading-snug mt-0.5">
                          {c.title}
                        </h3>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <StatusBadge status={c.status} />
                        <StatusBadge status={c.priority} />
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {c.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground border-t border-border/60">
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {c.blockName}, Fl {c.floor}, {c.roomNumberOrName}
                      </span>
                      <span className="flex items-center gap-1">
                        <UserCheck className="h-3.5 w-3.5" />
                        {c.assignedToName || "Unassigned"}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* REPORTS & ANALYTICS */}
        <TabsContent value="reports" className="space-y-6">
          <Card>
            <CardContent className="p-4 flex flex-wrap gap-3 items-end justify-between">
              <div className="flex flex-wrap gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">From Date</Label>
                  <Input
                    type="date"
                    value={repFrom}
                    onChange={(e) => setRepFrom(e.target.value)}
                    className="w-[150px]"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">To Date</Label>
                  <Input
                    type="date"
                    value={repTo}
                    onChange={(e) => setRepTo(e.target.value)}
                    className="w-[150px]"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Category</Label>
                  <Select value={repCategory} onValueChange={setRepCategory}>
                    <SelectTrigger className="w-[150px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All</SelectItem>
                      {COMPLAINT_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Department</Label>
                  <Select value={repDept} onValueChange={setRepDept}>
                    <SelectTrigger className="w-[150px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All</SelectItem>
                      {uniqueDepts.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Priority</Label>
                  <Select value={repPriority} onValueChange={setRepPriority}>
                    <SelectTrigger className="w-[120px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All</SelectItem>
                      <SelectItem value="HIGH">HIGH</SelectItem>
                      <SelectItem value="LOW">LOW</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={exportReportExcel}
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Export Excel
                </Button>
                <Button type="button" size="sm" onClick={exportReportPdf}>
                  <FileText className="h-4 w-4" />
                  Export PDF
                </Button>
              </div>
            </CardContent>
          </Card>

          {reportLoading || !reportData ? (
            <p className="text-sm text-muted-foreground">Loading analytics...</p>
          ) : (
            <>
              <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground">Total Received</p>
                    <p className="text-xl font-bold mt-1">{reportData.summary.total}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground">Resolved</p>
                    <p className="text-xl font-bold text-emerald-600 mt-1">
                      {reportData.summary.resolved}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground">Pending</p>
                    <p className="text-xl font-bold text-amber-600 mt-1">
                      {reportData.summary.pending}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground">In Progress</p>
                    <p className="text-xl font-bold text-blue-600 mt-1">
                      {reportData.summary.inProgress}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground">High vs Low</p>
                    <p className="text-xl font-bold mt-1">
                      <span className="text-red-600">
                        {reportData.summary.highPriority}
                      </span>{" "}
                      /{" "}
                      <span className="text-emerald-600">
                        {reportData.summary.lowPriority}
                      </span>
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground">Avg Resolution</p>
                    <p className="text-xl font-bold mt-1">
                      {reportData.summary.avgResolutionHours}h
                    </p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <BarChart3 className="h-4 w-4 text-primary" />
                      Category-wise Complaints
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {reportData.byCategory.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No complaints in selected range.
                      </p>
                    ) : (
                      reportData.byCategory.map((row) => {
                        const pct = Math.max(
                          6,
                          Math.round(
                            (row.count / Math.max(1, reportData.summary.total)) * 100
                          )
                        );
                        return (
                          <div key={row.category} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-medium">{row.category}</span>
                              <span className="text-muted-foreground">
                                {row.count} ({row.resolved} resolved, {row.open} open)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[var(--chart-primary)]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <BarChart3 className="h-4 w-4 text-primary" />
                      Department-wise Breakdown
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {reportData.byDepartment.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No complaints in selected range.
                      </p>
                    ) : (
                      reportData.byDepartment.map((row) => {
                        const pct = Math.max(
                          6,
                          Math.round(
                            (row.count / Math.max(1, reportData.summary.total)) * 100
                          )
                        );
                        return (
                          <div key={row.department} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-medium">{row.department}</span>
                              <span className="text-muted-foreground">
                                {row.count} ({row.resolved} resolved, {row.open} open)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[var(--chart-accent)]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* RAISE COMPLAINT MODAL */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Raise a Facility / Maintenance Complaint</DialogTitle>
            <DialogDescription>
              Complaints are automatically routed to the matching Maintenance Staff by category and department. High priority complaints alert Campus Administrators immediately.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRaiseSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Title</Label>
                <Input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Projector power cable faulty in Seminar Hall"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as ComplaintCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMPLAINT_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select
                  value={priority}
                  onValueChange={(v) => setPriority(v as ComplaintPriority)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOW">LOW (Standard)</SelectItem>
                    <SelectItem value="HIGH">HIGH (Urgent / Safety / Exam)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Master Data Location */}
            <div className="rounded-xl border border-border p-3.5 space-y-3 bg-muted/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold">
                  Location (Block, Floor &amp; Room from Master Data)
                </Label>
                {locations.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setCustomLocationMode((v) => !v)}
                  >
                    {customLocationMode
                      ? "Pick from Master Data"
                      : "Enter Custom Location"}
                  </Button>
                )}
              </div>

              {!customLocationMode && locations.length > 0 ? (
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Block</Label>
                    <Select
                      value={selectedBlock}
                      onValueChange={(v) => {
                        setSelectedBlock(v);
                        setSelectedFloor("");
                        setSelectedClassroomId("");
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select block" />
                      </SelectTrigger>
                      <SelectContent>
                        {blocks.map((b) => (
                          <SelectItem key={b} value={b}>
                            {b}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Floor</Label>
                    <Select
                      value={selectedFloor}
                      onValueChange={(v) => {
                        setSelectedFloor(v);
                        setSelectedClassroomId("");
                      }}
                      disabled={!selectedBlock}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select floor" />
                      </SelectTrigger>
                      <SelectContent>
                        {floors.map((f) => (
                          <SelectItem key={f} value={f}>
                            {f}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Room</Label>
                    <Select
                      value={selectedClassroomId}
                      onValueChange={setSelectedClassroomId}
                      disabled={!selectedFloor}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select room" />
                      </SelectTrigger>
                      <SelectContent>
                        {rooms.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.roomNumberOrName} ({r.type})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <Input
                    required
                    placeholder="Block (e.g. IT Block)"
                    value={customBlock}
                    onChange={(e) => setCustomBlock(e.target.value)}
                  />
                  <Input
                    required
                    placeholder="Floor (e.g. 2)"
                    value={customFloor}
                    onChange={(e) => setCustomFloor(e.target.value)}
                  />
                  <Input
                    required
                    placeholder="Room / Area"
                    value={customRoom}
                    onChange={(e) => setCustomRoom(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the exact issue..."
              />
            </div>

            <PhotoUploader
              photos={photos}
              onChange={setPhotos}
              label="Issue Photos (Camera or Gallery)"
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Complaint"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DETAIL & TIMELINE MODAL */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          {activeComplaint && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                  <div>
                    <p className="text-xs font-mono text-muted-foreground">
                      {activeComplaint.ticketNumber} • {activeComplaint.category}
                    </p>
                    <DialogTitle className="text-lg mt-0.5">
                      {activeComplaint.title}
                    </DialogTitle>
                  </div>
                  <div className="flex gap-1.5">
                    <StatusBadge status={activeComplaint.priority} />
                    <StatusBadge status={activeComplaint.status} />
                  </div>
                </div>
                <DialogDescription>
                  Location: {activeComplaint.blockName}, Floor {activeComplaint.floor},{" "}
                  {activeComplaint.roomNumberOrName} • Raised by{" "}
                  {activeComplaint.complainantName} ({activeComplaint.departmentName})
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5 text-sm">
                <div className="rounded-xl border border-border p-3.5 space-y-2 bg-muted/20">
                  <p>{activeComplaint.description}</p>
                  <div className="flex flex-wrap gap-4 text-xs text-muted-foreground pt-1">
                    <span>
                      Assigned:{" "}
                      <strong>
                        {activeComplaint.assignedToName || "Pending Assignment"}
                      </strong>
                      {activeComplaint.assignedDepartment
                        ? ` (${activeComplaint.assignedDepartment})`
                        : ""}
                    </span>
                    <span>
                      Submitted:{" "}
                      {new Date(activeComplaint.createdAt).toLocaleString()}
                    </span>
                    {activeComplaint.resolvedAt && (
                      <span>
                        Resolved:{" "}
                        {new Date(activeComplaint.resolvedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                {/* Before Photos */}
                {activeComplaint.photos.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">
                      Submitted Photos ({activeComplaint.photos.length})
                    </Label>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {activeComplaint.photos.map((src, i) => (
                        <a
                          key={i}
                          href={src}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="aspect-square overflow-hidden rounded-xl border border-border"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={src}
                            alt={`Complaint photo ${i + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* After Photos */}
                {activeComplaint.afterPhotos.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      After-Resolution Photos ({activeComplaint.afterPhotos.length})
                    </Label>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {activeComplaint.afterPhotos.map((src, i) => (
                        <a
                          key={i}
                          href={src}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="aspect-square overflow-hidden rounded-xl border border-emerald-500/40"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={src}
                            alt={`After resolution ${i + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Admin Reassign */}
                {canReassign && maintStaff.length > 0 && (
                  <div className="rounded-xl border border-border p-3.5 space-y-2">
                    <Label className="text-xs font-semibold">
                      Reassign Maintenance Staff
                    </Label>
                    <div className="flex flex-wrap gap-2">
                      <Select value={reassignId} onValueChange={setReassignId}>
                        <SelectTrigger className="max-w-xs">
                          <SelectValue placeholder="Choose technician" />
                        </SelectTrigger>
                        <SelectContent>
                          {maintStaff.map((m) => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.name} {m.departmentName ? `(${m.departmentName})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={acting || !reassignId}
                        onClick={() =>
                          void patchActiveComplaint(
                            { action: "reassign", assignedToId: reassignId },
                            "Complaint reassigned"
                          )
                        }
                      >
                        Assign Technician
                      </Button>
                    </div>
                  </div>
                )}

                {/* Maintenance Progress / Resolve */}
                {canMaintAct &&
                  ["SUBMITTED", "ASSIGNED", "IN_PROGRESS", "REOPENED"].includes(
                    activeComplaint.status
                  ) && (
                    <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4 space-y-3">
                      <Label className="text-xs font-semibold">
                        Maintenance Update &amp; Resolution
                      </Label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">
                            Next Status
                          </Label>
                          <Select
                            value={maintStatus}
                            onValueChange={(v) =>
                              setMaintStatus(v as "IN_PROGRESS" | "RESOLVED")
                            }
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="IN_PROGRESS">IN PROGRESS</SelectItem>
                              <SelectItem value="RESOLVED">RESOLVED</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-[11px] text-muted-foreground">
                            Resolution / Work Notes
                          </Label>
                          <Textarea
                            rows={2}
                            value={resolutionNotes}
                            onChange={(e) => setResolutionNotes(e.target.value)}
                            placeholder="Describe work done or parts replaced..."
                          />
                        </div>
                      </div>
                      <PhotoUploader
                        photos={afterPhotos}
                        onChange={setAfterPhotos}
                        label='Add "After" Photos'
                      />
                      <Button
                        type="button"
                        disabled={acting}
                        onClick={() =>
                          void patchActiveComplaint(
                            {
                              action: "update_status",
                              status: maintStatus,
                              resolutionNotes,
                              afterPhotos,
                            },
                            `Status updated to ${maintStatus}`
                          )
                        }
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Save Update
                      </Button>
                    </div>
                  )}

                {/* Complainant Confirm Close or Reopen */}
                {canComplainantConfirmOrReopen &&
                  ["RESOLVED", "CLOSED"].includes(activeComplaint.status) && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
                      <Label className="text-xs font-semibold">
                        Complainant Verification
                      </Label>
                      {activeComplaint.status === "RESOLVED" && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-muted-foreground">
                            Satisfied with the fix? Confirm closure to finalize this ticket.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            disabled={acting}
                            onClick={() =>
                              void patchActiveComplaint(
                                { action: "confirm_close" },
                                "Complaint confirmed and closed"
                              )
                            }
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Confirm &amp; Close
                          </Button>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
                        <Input
                          value={reopenReason}
                          onChange={(e) => setReopenReason(e.target.value)}
                          placeholder="Not resolved? Enter reason to reopen..."
                          className="flex-1 min-w-[200px]"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={acting || !reopenReason.trim()}
                          onClick={() =>
                            void patchActiveComplaint(
                              { action: "reopen", note: reopenReason.trim() },
                              "Complaint reopened"
                            )
                          }
                        >
                          <RotateCcw className="h-4 w-4" />
                          Reopen
                        </Button>
                      </div>
                    </div>
                  )}

                {/* Status Timeline */}
                <div className="space-y-2.5">
                  <Label className="text-xs font-semibold flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Status Timeline
                  </Label>
                  {detailLoading ? (
                    <p className="text-xs text-muted-foreground">Loading timeline...</p>
                  ) : timeline.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No updates yet.</p>
                  ) : (
                    <div className="space-y-2 border-l-2 border-border pl-4 ml-1.5">
                      {timeline.map((step) => (
                        <div key={step.id} className="space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={step.status} />
                            <span className="font-semibold">{step.actorName}</span>
                            <span className="text-muted-foreground">
                              ({step.actorRole}) •{" "}
                              {new Date(step.createdAt).toLocaleString()}
                            </span>
                          </div>
                          {step.note && (
                            <p className="text-muted-foreground">{step.note}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
