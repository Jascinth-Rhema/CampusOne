"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Sparkles,
  Plus,
  Calendar as CalendarIcon,
  Check,
  XCircle,
  ChevronLeft,
  ChevronRight,
  QrCode,
  Award,
  ArrowRight,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QrCodeDisplay } from "@/components/ui/qr-code-display";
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
import { EventDetailPanel } from "@/components/events/event-detail-panel";
import { ExamSeatingPanel } from "@/components/events/exam-seating-panel";
import { renderCertificatePdfBlob } from "@/lib/certificate-pdf";
import type { CertificateTemplateConfig, EventStatus, UserRole } from "@/db/schema";

interface EventSummaryItem {
  id: string;
  title: string;
  description: string;
  type: string;
  department: string;
  date: string;
  startTime: string;
  endTime: string;
  expectedParticipants: number;
  participationMode: "individual" | "team";
  teamSizeMin: number;
  teamSizeMax: number;
  organiserId: string;
  organiserName: string;
  organiserContact: string;
  status: EventStatus;
  decisionReason: string | null;
  hallName: string | null;
  registrationFormSlug: string | null;
  registrationFormUrl: string | null;
  registrationCount: number;
  presentCount: number;
  absentCount: number;
  certificateCount: number;
  myRegistration: {
    id: string;
    qrToken: string;
    attendanceStatus: string;
  } | null;
  myCertificate: {
    id: string;
    certificateCode: string;
    participantName: string;
    rollNumber: string;
    department: string;
    eventTitle: string;
    eventDate: string;
    templateSnapshot: CertificateTemplateConfig;
  } | null;
}

export default function EventsPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [userId, setUserId] = React.useState<string>("");
  const [eventsList, setEventsList] = React.useState<EventSummaryItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [selectedEventId, setSelectedEventId] = React.useState<string | null>(null);

  // Create Event modal state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [evType, setEvType] = React.useState("Technical");
  const [department, setDepartment] = React.useState("");
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = React.useState("10:00");
  const [endTime, setEndTime] = React.useState("13:00");
  const [expectedParticipants, setExpectedParticipants] = React.useState("60");
  const [participationMode, setParticipationMode] = React.useState<
    "individual" | "team"
  >("individual");
  const [teamSizeMin, setTeamSizeMin] = React.useState("2");
  const [teamSizeMax, setTeamSizeMax] = React.useState("4");
  const [organiserContact, setOrganiserContact] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // HOD reject dialog
  const [rejectTarget, setRejectTarget] = React.useState<EventSummaryItem | null>(
    null
  );
  const [rejectReason, setRejectReason] = React.useState("");
  const [decidingId, setDecidingId] = React.useState<string | null>(null);

  // Monthly calendar
  const [calMonth, setCalMonth] = React.useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const today = React.useMemo(() => new Date().toISOString().slice(0, 10), []);

  const loadEvents = React.useCallback(async () => {
    try {
      const [meRes, evRes] = await Promise.all([
        fetch("/api/me"),
        fetch("/api/events", { cache: "no-store" }),
      ]);
      if (meRes.ok) {
        const m = await meRes.json();
        if (m?.user) {
          setRole(m.user.role);
          setUserId(m.user.id);
          if (!department && m.user.departmentName) {
            setDepartment(m.user.departmentName);
          }
        }
      }
      if (evRes.ok) {
        setEventsList((await evRes.json()).events ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [department]);

  React.useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          type: evType,
          department,
          date,
          startTime,
          endTime,
          expectedParticipants: Number(expectedParticipants),
          participationMode,
          teamSizeMin: Number(teamSizeMin),
          teamSizeMax: Number(teamSizeMax),
          organiserContact,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to submit event");
        return;
      }
      toast.success("Event submitted to HOD for approval");
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      await loadEvents();
    } finally {
      setSubmitting(false);
    }
  }

  async function decideEvent(
    ev: EventSummaryItem,
    action: "approve" | "reject",
    reason?: string
  ) {
    setDecidingId(ev.id);
    try {
      const res = await fetch(`/api/events/${ev.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Decision failed");
        return;
      }
      toast.success(
        action === "approve"
          ? "Event approved & registration form generated!"
          : "Event rejected"
      );
      setRejectTarget(null);
      setRejectReason("");
      await loadEvents();
    } finally {
      setDecidingId(null);
    }
  }

  function shiftMonth(delta: number) {
    const [y, m] = calMonth.split("-").map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    setCalMonth(
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`
    );
  }

  const calendarGrid = React.useMemo(() => {
    const [y, m] = calMonth.split("-").map(Number);
    const first = new Date(y, m - 1, 1).getDay();
    const days = new Date(y, m, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < first; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= days; d++) {
      cells.push({
        dateStr: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        dayNum: d,
      });
    }
    return cells;
  }, [calMonth]);

  if (loading || !role) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  if (selectedEventId) {
    return (
      <EventDetailPanel
        eventId={selectedEventId}
        onBack={() => {
          setSelectedEventId(null);
          void loadEvents();
        }}
      />
    );
  }

  const canApprove = ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"].includes(role);
  const canUseSeating = role !== "STUDENT";
  const pendingApprovals = eventsList.filter((e) => e.status === "PENDING");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" />
            College Event Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Create &amp; approve events, book free halls, auto-generate registration &amp; feedback forms, scan QR attendance, issue certificates, and build exam seating.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Create Event
        </Button>
      </div>

      <Tabs defaultValue="events">
        <TabsList>
          <TabsTrigger value="events">Events ({eventsList.length})</TabsTrigger>
          {canApprove && (
            <TabsTrigger value="approvals">
              Approvals Queue ({pendingApprovals.length})
            </TabsTrigger>
          )}
          <TabsTrigger value="calendar">Event Calendar</TabsTrigger>
          {canUseSeating && <TabsTrigger value="seating">Exam Seating</TabsTrigger>}
        </TabsList>

        {/* EVENTS DIRECTORY */}
        <TabsContent value="events">
          {eventsList.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="h-7 w-7" />}
              title="No college events created yet"
              description="Students or staff can submit an event proposal for HOD approval, venue booking, registration, QR attendance, and certificates."
              onAdd={() => setCreateOpen(true)}
              addLabel="Create Event"
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {eventsList.map((ev) => {
                const isManager =
                  ev.organiserId === userId || role !== "STUDENT";
                return (
                  <Card key={ev.id} className="hover:shadow-md transition-shadow">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">{ev.title}</CardTitle>
                          <CardDescription>
                            {ev.type} • {ev.department} • {ev.date} ({ev.startTime}–
                            {ev.endTime})
                          </CardDescription>
                        </div>
                        <StatusBadge status={ev.status} />
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {ev.description}
                      </p>
                      <div className="flex flex-wrap gap-2 text-xs">
                        <span className="rounded-lg bg-secondary px-2 py-1">
                          Venue: {ev.hallName || "TBD"}
                        </span>
                        <span className="rounded-lg bg-secondary px-2 py-1">
                          Registered: {ev.registrationCount}
                        </span>
                        {ev.certificateCount > 0 && (
                          <span className="rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-1">
                            Certificates: {ev.certificateCount}
                          </span>
                        )}
                      </div>

                      {/* Student personal registration QR + Certificate */}
                      {ev.myRegistration && (
                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 flex items-center justify-between gap-3">
                          <div className="text-xs space-y-1">
                            <p className="font-semibold flex items-center gap-1">
                              <QrCode className="h-3.5 w-3.5 text-primary" />
                              Your Entry Pass ({ev.myRegistration.attendanceStatus})
                            </p>
                            <p className="font-mono">{ev.myRegistration.qrToken}</p>
                            {ev.myCertificate && (
                              <Button
                                size="sm"
                                className="mt-1"
                                onClick={async () => {
                                  const cert = ev.myCertificate!;
                                  const blob = await renderCertificatePdfBlob({
                                    certificateCode: cert.certificateCode,
                                    participantName: cert.participantName,
                                    rollNumber: cert.rollNumber,
                                    department: cert.department,
                                    eventTitle: cert.eventTitle,
                                    eventDate: cert.eventDate,
                                    template: cert.templateSnapshot,
                                    verifyBaseUrl: window.location.origin,
                                  });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = url;
                                  a.download = `${cert.certificateCode}.pdf`;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                              >
                                <Award className="h-3.5 w-3.5" />
                                Download My Certificate
                              </Button>
                            )}
                          </div>
                          <QrCodeDisplay value={ev.myRegistration.qrToken} size={84} />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {ev.registrationFormUrl && ev.status === "APPROVED" && (
                          <Button size="sm" variant="outline" asChild>
                            <Link href={ev.registrationFormUrl} target="_blank">
                              Register Form
                            </Link>
                          </Button>
                        )}
                        {isManager && (
                          <Button
                            size="sm"
                            onClick={() => setSelectedEventId(ev.id)}
                          >
                            Manage Event
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* HOD APPROVALS QUEUE */}
        {canApprove && (
          <TabsContent value="approvals">
            {pendingApprovals.length === 0 ? (
              <EmptyState
                icon={<Check className="h-7 w-7" />}
                title="No pending event proposals"
                description="Submitted student or staff events awaiting approval will appear here."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {pendingApprovals.map((ev) => (
                  <Card key={ev.id}>
                    <CardContent className="p-5 space-y-3">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-bold text-base">{ev.title}</p>
                          <p className="text-xs text-muted-foreground">
                            By {ev.organiserName} ({ev.department}) • {ev.date}{" "}
                            {ev.startTime}–{ev.endTime}
                          </p>
                        </div>
                        <StatusBadge status="PENDING" />
                      </div>
                      <p className="text-xs">{ev.description}</p>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="flex-1"
                          disabled={decidingId === ev.id}
                          onClick={() => decideEvent(ev, "approve")}
                        >
                          <Check className="h-4 w-4" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="flex-1"
                          disabled={decidingId === ev.id}
                          onClick={() => {
                            setRejectTarget(ev);
                            setRejectReason("");
                          }}
                        >
                          <XCircle className="h-4 w-4" />
                          Reject
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        )}

        {/* EVENT CALENDAR */}
        <TabsContent value="calendar">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="flex items-center gap-2">
                <CalendarIcon className="h-5 w-5 text-primary" />
                Event Calendar — {calMonth}
              </CardTitle>
              <div className="flex gap-2">
                <Button
                  size="icon"
                  variant="outline"
                  onClick={() => shiftMonth(-1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="outline" onClick={() => shiftMonth(1)}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-muted-foreground mb-2">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {calendarGrid.map((cell, idx) => {
                  if (!cell.dateStr) {
                    return (
                      <div
                        key={`e-${idx}`}
                        className="min-h-[90px] rounded-xl bg-muted/20"
                      />
                    );
                  }
                  const dayEvents = eventsList.filter(
                    (e) => e.date === cell.dateStr
                  );
                  return (
                    <div
                      key={cell.dateStr}
                      className={`min-h-[90px] rounded-xl border p-1.5 space-y-1 ${
                        cell.dateStr === today
                          ? "border-primary bg-primary/5"
                          : "border-border bg-card"
                      }`}
                    >
                      <span className="text-xs font-bold">{cell.dayNum}</span>
                      <div className="space-y-1">
                        {dayEvents.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => setSelectedEventId(ev.id)}
                            className={`w-full text-left rounded-md px-1.5 py-0.5 text-[10px] font-medium truncate cursor-pointer ${
                              ev.status === "APPROVED"
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : ev.status === "PENDING"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : ev.status === "CLOSED"
                                ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                : "bg-red-500/15 text-red-700 dark:text-red-300"
                            }`}
                          >
                            {ev.startTime} {ev.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* EXAM SEATING ARRANGEMENT */}
        {canUseSeating && (
          <TabsContent value="seating">
            <ExamSeatingPanel />
          </TabsContent>
        )}
      </Tabs>

      {/* CREATE EVENT MODAL */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Create College Event</DialogTitle>
            <DialogDescription>
              Submit an event proposal for HOD approval. Once approved, a registration form &amp; QR code are automatically generated.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateEvent} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Event Title</Label>
                <Input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Cloud Native Hackathon 2026"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select value={evType} onValueChange={setEvType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Technical">Technical</SelectItem>
                    <SelectItem value="Workshop">Workshop</SelectItem>
                    <SelectItem value="Seminar">Seminar</SelectItem>
                    <SelectItem value="Cultural">Cultural</SelectItem>
                    <SelectItem value="Hackathon">Hackathon</SelectItem>
                    <SelectItem value="Sports">Sports</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Input
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g. CSE"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label>Start</Label>
                  <Input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>End</Label>
                  <Input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Expected Participants</Label>
                <Input
                  type="number"
                  min={1}
                  required
                  value={expectedParticipants}
                  onChange={(e) => setExpectedParticipants(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Organiser Contact</Label>
                <Input
                  required
                  value={organiserContact}
                  onChange={(e) => setOrganiserContact(e.target.value)}
                  placeholder="+91 9876543210"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Participation Mode</Label>
                <Select
                  value={participationMode}
                  onValueChange={(v) =>
                    setParticipationMode(v as "individual" | "team")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="individual">Individual</SelectItem>
                    <SelectItem value="team">Team</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {participationMode === "team" && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label>Team Min</Label>
                    <Input
                      type="number"
                      min={1}
                      value={teamSizeMin}
                      onChange={(e) => setTeamSizeMin(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Team Max</Label>
                    <Input
                      type="number"
                      min={1}
                      value={teamSizeMax}
                      onChange={(e) => setTeamSizeMax(e.target.value)}
                    />
                  </div>
                </div>
              )}
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Description</Label>
                <Textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe event objectives, speakers, and target audience..."
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Proposal"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* REJECT REASON MODAL */}
      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => !open && setRejectTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Event Proposal</DialogTitle>
            <DialogDescription>
              A reason is required when rejecting &quot;{rejectTarget?.title}&quot;.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Reason for rejecting this event..."
            rows={3}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!rejectReason.trim() || decidingId === rejectTarget?.id}
              onClick={() =>
                rejectTarget && decideEvent(rejectTarget, "reject", rejectReason)
              }
            >
              Confirm Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
