"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  CalendarCheck2,
  Plus,
  Upload,
  Check,
  XCircle,
  Ban,
  Users,
  Clock,
  ChevronLeft,
  ChevronRight,
  Building2,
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
import type { UserRole } from "@/db/schema";

interface HallSlot {
  id: string;
  startTime: string;
  endTime: string;
  status: "PENDING" | "APPROVED";
  purpose: string;
  requesterName: string;
  requesterDepartment: string | null;
}

interface HallItem {
  id: string;
  hallName: string;
  block: string;
  capacity: number;
  facilities: string[];
  slots: HallSlot[];
  isAvailableForRange: boolean;
  conflictingSlot: HallSlot | null;
}

interface HallBookingItem {
  id: string;
  hallId: string;
  hallName: string;
  block: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  requesterDepartment: string | null;
  purpose: string;
  date: string;
  startTime: string;
  endTime: string;
  expectedParticipants: number;
  status: "PENDING" | "APPROVED" | "DECLINED" | "CANCELLED";
  decidedByName: string | null;
  decisionReason: string | null;
  canDecide: boolean;
  canCancel: boolean;
}

export default function HallsPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [hallsList, setHallsList] = React.useState<HallItem[]>([]);
  const [bookings, setBookings] = React.useState<HallBookingItem[]>([]);
  const [loading, setLoading] = React.useState(true);

  const today = React.useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selectedDate, setSelectedDate] = React.useState(today);
  const [selectedHallId, setSelectedHallId] = React.useState("");
  const [startTime, setStartTime] = React.useState("10:00");
  const [endTime, setEndTime] = React.useState("12:00");
  const [participants, setParticipants] = React.useState("60");
  const [purpose, setPurpose] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // Calendar month YYYY-MM
  const [calMonth, setCalMonth] = React.useState(() => new Date().toISOString().slice(0, 7));

  // Decline modal state (reason required!)
  const [declineTarget, setDeclineTarget] = React.useState<HallBookingItem | null>(null);
  const [declineReason, setDeclineReason] = React.useState("");
  const [decidingId, setDecidingId] = React.useState<string | null>(null);

  // Add Hall modal (Admins)
  const [addHallOpen, setAddHallOpen] = React.useState(false);
  const [newHallName, setNewHallName] = React.useState("");
  const [newHallBlock, setNewHallBlock] = React.useState("");
  const [newHallCap, setNewHallCap] = React.useState("150");
  const [newHallFac, setNewHallFac] = React.useState("");
  const [savingHall, setSavingHall] = React.useState(false);

  // Approved / All filter
  const [listStatusFilter, setListStatusFilter] = React.useState("APPROVED");

  const loadAll = React.useCallback(async () => {
    try {
      const [hRes, bRes] = await Promise.all([
        fetch(
          `/api/halls?date=${encodeURIComponent(selectedDate)}&startTime=${encodeURIComponent(
            startTime
          )}&endTime=${encodeURIComponent(endTime)}`,
          { cache: "no-store" }
        ),
        fetch("/api/hall-bookings", { cache: "no-store" }),
      ]);
      if (hRes.ok) {
        const hJson = await hRes.json();
        const list = (hJson.halls ?? []) as HallItem[];
        setHallsList(list);
        if (!selectedHallId && list.length > 0) {
          setSelectedHallId(list[0].id);
        }
      }
      if (bRes.ok) {
        const bJson = await bRes.json();
        setBookings(bJson.bookings ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedDate, startTime, endTime, selectedHallId]);

  React.useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((m) => {
        if (m?.user?.role) setRole(m.user.role);
      });
  }, []);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSubmitBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedHallId) {
      toast.error("Please select a hall first");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/hall-bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hallId: selectedHallId,
          date: selectedDate,
          startTime,
          endTime,
          expectedParticipants: Number(participants),
          purpose,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Booking failed");
        return;
      }
      toast.success("Hall booking request submitted to HOD for approval");
      setPurpose("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecision(
    booking: HallBookingItem,
    action: "approve" | "decline" | "cancel",
    reason?: string
  ) {
    setDecidingId(booking.id);
    try {
      const res = await fetch(`/api/hall-bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Action failed");
        return;
      }
      toast.success(
        action === "approve"
          ? "Hall booking approved"
          : action === "decline"
          ? "Hall booking declined"
          : "Hall booking cancelled & slot freed"
      );
      setDeclineTarget(null);
      setDeclineReason("");
      await loadAll();
    } finally {
      setDecidingId(null);
    }
  }

  async function handleCreateHall(e: React.FormEvent) {
    e.preventDefault();
    setSavingHall(true);
    try {
      const res = await fetch("/api/halls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hallName: newHallName,
          block: newHallBlock,
          capacity: Number(newHallCap),
          facilities: newHallFac
            .split(/[;,]/)
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to add hall");
        return;
      }
      toast.success(`Added hall ${newHallName}`);
      setAddHallOpen(false);
      setNewHallName("");
      setNewHallBlock("");
      setNewHallFac("");
      await loadAll();
    } finally {
      setSavingHall(false);
    }
  }

  function shiftMonth(delta: number) {
    const [y, m] = calMonth.split("-").map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    setCalMonth(
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`
    );
  }

  const isAdmin = role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN";
  const selectedHall = hallsList.find((h) => h.id === selectedHallId) ?? null;
  const approvalQueue = bookings.filter((b) => b.canDecide);
  const filteredBookings =
    listStatusFilter === "ALL"
      ? bookings
      : bookings.filter((b) => b.status === listStatusFilter);

  // Build Monthly Calendar Cells
  const calendarGrid = React.useMemo(() => {
    const [y, m] = calMonth.split("-").map(Number);
    const firstDay = new Date(y, m - 1, 1);
    const startWeekday = firstDay.getDay(); // 0 Sun..6 Sat
    const daysInMonth = new Date(y, m, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ dateStr, dayNum: d });
    }
    return cells;
  }, [calMonth]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <CalendarCheck2 className="h-6 w-6 text-primary" />
            Hall Booking
          </h1>
          <p className="text-sm text-muted-foreground">
            Live Free/Booked hall timelines, overlap blocking, HOD approvals, and monthly schedule.
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/import?dataset=halls">
                <Upload className="h-4 w-4" />
                Import Halls CSV
              </Link>
            </Button>
            <Button onClick={() => setAddHallOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Hall
            </Button>
          </div>
        )}
      </div>

      {hallsList.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-7 w-7" />}
          title="No seminar halls or auditoriums added yet"
          description="Add halls manually or bulk import them via CSV before submitting booking requests."
          onAdd={isAdmin ? () => setAddHallOpen(true) : undefined}
          addLabel="Add Hall"
          importHref={isAdmin ? "/import?dataset=halls" : undefined}
          importLabel="Import Halls CSV"
        />
      ) : (
        <Tabs defaultValue="book">
          <TabsList>
            <TabsTrigger value="book">Book a Hall</TabsTrigger>
            <TabsTrigger value="approvals">
              Approvals Queue ({approvalQueue.length})
            </TabsTrigger>
            <TabsTrigger value="approved">
              Bookings ({bookings.length})
            </TabsTrigger>
            <TabsTrigger value="calendar">Monthly Calendar</TabsTrigger>
            <TabsTrigger value="directory">Halls ({hallsList.length})</TabsTrigger>
          </TabsList>

          {/* TAB 1: BOOK HALL + LIVE TIMELINE */}
          <TabsContent value="book" className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Request a Hall</CardTitle>
                <CardDescription>
                  Requests route to your HOD for approval. Overlapping slots are automatically blocked.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmitBooking} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Select Hall</Label>
                    <Select value={selectedHallId} onValueChange={setSelectedHallId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose a hall..." />
                      </SelectTrigger>
                      <SelectContent>
                        {hallsList.map((h) => (
                          <SelectItem key={h.id} value={h.id}>
                            {h.hallName} ({h.block} • Cap {h.capacity})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Date</Label>
                      <Input
                        type="date"
                        required
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Expected Participants</Label>
                      <Input
                        type="number"
                        min={1}
                        required
                        value={participants}
                        onChange={(e) => setParticipants(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Start Time</Label>
                      <Input
                        type="time"
                        required
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>End Time</Label>
                      <Input
                        type="time"
                        required
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                      />
                    </div>
                  </div>

                  {selectedHall && (
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        selectedHall.isAvailableForRange
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
                      }`}
                    >
                      {selectedHall.isAvailableForRange ? (
                        <span className="font-semibold">
                          Free: {selectedHall.hallName} is available on {selectedDate} ({startTime}–
                          {endTime}).
                        </span>
                      ) : (
                        <span className="font-semibold">
                          Already booked ({selectedHall.conflictingSlot?.startTime}–
                          {selectedHall.conflictingSlot?.endTime} •{" "}
                          {selectedHall.conflictingSlot?.status})
                        </span>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label>Purpose</Label>
                    <Textarea
                      required
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                      placeholder="e.g. Guest Lecture on Cloud Computing"
                      rows={3}
                    />
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={submitting || (selectedHall ? !selectedHall.isAvailableForRange : false)}
                  >
                    {submitting ? "Submitting..." : "Submit Booking Request"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Live Availability Timeline */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Live Availability Timeline — {selectedDate}</CardTitle>
                <CardDescription>
                  Free vs Booked slots for your chosen time ({startTime}–{endTime})
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {hallsList.map((hall) => (
                  <div
                    key={hall.id}
                    onClick={() => setSelectedHallId(hall.id)}
                    className={`rounded-2xl border p-4 transition-all cursor-pointer ${
                      hall.id === selectedHallId
                        ? "border-primary ring-2 ring-primary/20"
                        : "border-border hover:bg-muted/30"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold">{hall.hallName}</p>
                        <p className="text-xs text-muted-foreground">
                          {hall.block} • Capacity {hall.capacity}
                        </p>
                      </div>
                      <StatusBadge
                        status={hall.isAvailableForRange ? "FREE" : "BUSY"}
                        label={hall.isAvailableForRange ? "Free for slot" : "Already booked"}
                      />
                    </div>

                    {hall.slots.length === 0 ? (
                      <p className="mt-3 text-xs text-emerald-600 dark:text-emerald-400">
                        All day free — no pending or approved bookings on {selectedDate}.
                      </p>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {hall.slots.map((s) => (
                          <div
                            key={s.id}
                            className={`rounded-xl border px-3 py-1.5 text-xs ${
                              s.status === "APPROVED"
                                ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
                                : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            <span className="font-mono font-bold">
                              {s.startTime}–{s.endTime}
                            </span>{" "}
                            • {s.status} ({s.purpose})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: HOD APPROVAL QUEUE */}
          <TabsContent value="approvals">
            {approvalQueue.length === 0 ? (
              <EmptyState
                icon={<Check className="h-7 w-7" />}
                title="No pending hall approvals"
                description="Pending booking requests awaiting your decision will appear here."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {approvalQueue.map((b) => (
                  <Card key={b.id}>
                    <CardContent className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-base">{b.hallName}</p>
                          <p className="text-xs text-muted-foreground">
                            {b.block} • Requested by {b.requesterName}
                            {b.requesterDepartment ? ` (${b.requesterDepartment})` : ""}
                          </p>
                        </div>
                        <StatusBadge status={b.status} />
                      </div>
                      <p className="text-sm">{b.purpose}</p>
                      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {b.date} • {b.startTime}–{b.endTime}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {b.expectedParticipants} participants
                        </span>
                      </div>
                      <div className="flex gap-2 pt-2">
                        <Button
                          size="sm"
                          disabled={decidingId === b.id}
                          onClick={() => handleDecision(b, "approve")}
                          className="flex-1"
                        >
                          <Check className="h-4 w-4" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={decidingId === b.id}
                          onClick={() => {
                            setDeclineTarget(b);
                            setDeclineReason("");
                          }}
                          className="flex-1"
                        >
                          <XCircle className="h-4 w-4" />
                          Decline
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* TAB 3: APPROVED & ALL BOOKINGS */}
          <TabsContent value="approved" className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                View approved bookings or cancel your own booking to free the slot.
              </p>
              <Select value={listStatusFilter} onValueChange={setListStatusFilter}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="APPROVED">Approved Bookings</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="DECLINED">Declined</SelectItem>
                  <SelectItem value="CANCELLED">Cancelled</SelectItem>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {filteredBookings.length === 0 ? (
              <EmptyState
                icon={<CalendarCheck2 className="h-7 w-7" />}
                title="No bookings match this filter"
                description="Submit a new hall booking request or change the status filter."
              />
            ) : (
              <Card>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                        <th className="p-3">Hall</th>
                        <th className="p-3">Date & Slot</th>
                        <th className="p-3">Requester</th>
                        <th className="p-3">Purpose</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Notes / Reason</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredBookings.map((b) => (
                        <tr key={b.id} className="border-b border-border/60">
                          <td className="p-3">
                            <p className="font-semibold">{b.hallName}</p>
                            <p className="text-xs text-muted-foreground">{b.block}</p>
                          </td>
                          <td className="p-3 text-xs">
                            <p className="font-medium">{b.date}</p>
                            <p className="font-mono text-muted-foreground">
                              {b.startTime}–{b.endTime}
                            </p>
                          </td>
                          <td className="p-3 text-xs">
                            <p className="font-medium">{b.requesterName}</p>
                            <p className="text-muted-foreground">
                              {b.requesterDepartment || "—"}
                            </p>
                          </td>
                          <td className="p-3 text-xs max-w-[220px]">{b.purpose}</td>
                          <td className="p-3">
                            <StatusBadge status={b.status} />
                          </td>
                          <td className="p-3 text-xs text-muted-foreground max-w-[200px]">
                            {b.decisionReason || (b.decidedByName ? `By ${b.decidedByName}` : "—")}
                          </td>
                          <td className="p-3 text-right">
                            {b.canCancel && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={decidingId === b.id}
                                onClick={() => handleDecision(b, "cancel")}
                              >
                                <Ban className="h-3.5 w-3.5" />
                                Cancel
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
          </TabsContent>

          {/* TAB 4: MONTHLY CALENDAR */}
          <TabsContent value="calendar" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Monthly Hall Calendar — {calMonth}</CardTitle>
                  <CardDescription>
                    Shows Approved (green), Pending (amber), and Declined (red) bookings
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="icon" onClick={() => shiftMonth(-1)}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="icon" onClick={() => shiftMonth(1)}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-muted-foreground mb-2">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                    <div key={d} className="py-1">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {calendarGrid.map((cell, idx) => {
                    if (!cell.dateStr) {
                      return (
                        <div
                          key={`empty-${idx}`}
                          className="min-h-[96px] rounded-xl bg-muted/20"
                        />
                      );
                    }
                    const dayBookings = bookings.filter(
                      (b) => b.date === cell.dateStr && b.status !== "CANCELLED"
                    );
                    return (
                      <div
                        key={cell.dateStr}
                        className={`min-h-[96px] rounded-xl border p-1.5 flex flex-col gap-1 ${
                          cell.dateStr === today
                            ? "border-primary bg-primary/5"
                            : "border-border bg-card"
                        }`}
                      >
                        <span className="text-xs font-bold">{cell.dayNum}</span>
                        <div className="space-y-1 overflow-y-auto max-h-20">
                          {dayBookings.map((b) => (
                            <div
                              key={b.id}
                              title={`${b.hallName} (${b.startTime}–${b.endTime}) — ${b.status}: ${b.purpose}`}
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium truncate ${
                                b.status === "APPROVED"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : b.status === "PENDING"
                                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  : "bg-red-500/15 text-red-700 dark:text-red-300"
                              }`}
                            >
                              {b.startTime} {b.hallName}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 5: DIRECTORY */}
          <TabsContent value="directory">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {hallsList.map((h) => (
                <Card key={h.id}>
                  <CardContent className="p-5 space-y-2.5">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-bold text-base">{h.hallName}</p>
                        <p className="text-xs text-muted-foreground">{h.block}</p>
                      </div>
                      <span className="rounded-lg bg-secondary px-2 py-0.5 text-xs font-semibold">
                        Cap: {h.capacity}
                      </span>
                    </div>
                    {h.facilities.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {h.facilities.map((f) => (
                          <span
                            key={f}
                            className="rounded-md border border-border px-2 py-0.5 text-[11px] text-muted-foreground"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      )}

      {/* Required Decline Reason Dialog */}
      <Dialog
        open={Boolean(declineTarget)}
        onOpenChange={(open) => !open && setDeclineTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline Hall Booking</DialogTitle>
            <DialogDescription>
              A reason is required when declining {declineTarget?.requesterName}&apos;s request for{" "}
              {declineTarget?.hallName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="decline-reason">Decline Reason</Label>
            <Textarea
              id="decline-reason"
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Explain why this booking request is declined..."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclineTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!declineReason.trim() || decidingId === declineTarget?.id}
              onClick={() =>
                declineTarget && handleDecision(declineTarget, "decline", declineReason)
              }
            >
              Confirm Decline
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Hall Modal (Admins) */}
      <Dialog open={addHallOpen} onOpenChange={setAddHallOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Hall / Auditorium</DialogTitle>
            <DialogDescription>
              Hall name must be unique within its block.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateHall} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Hall Name</Label>
              <Input
                required
                value={newHallName}
                onChange={(e) => setNewHallName(e.target.value)}
                placeholder="e.g. Main Auditorium"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Block / Location</Label>
                <Input
                  required
                  value={newHallBlock}
                  onChange={(e) => setNewHallBlock(e.target.value)}
                  placeholder="e.g. Central Block"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Capacity</Label>
                <Input
                  type="number"
                  min={1}
                  required
                  value={newHallCap}
                  onChange={(e) => setNewHallCap(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Facilities (semicolon or comma separated)</Label>
              <Input
                value={newHallFac}
                onChange={(e) => setNewHallFac(e.target.value)}
                placeholder="Projector; Audio System; AC; Stage Lighting"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddHallOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingHall}>
                {savingHall ? "Saving..." : "Save Hall"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
