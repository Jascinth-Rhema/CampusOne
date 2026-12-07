"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Building2,
  Search,
  RefreshCw,
  Plus,
  Upload,
  Sparkles,
  Users,
  Clock,
  Calendar,
  X,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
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

interface TimetableSlot {
  id: string;
  room: string;
  day: string;
  startTime: string;
  endTime: string;
  className: string;
  faculty: string;
}

interface ClassroomItem {
  id: string;
  blockName: string;
  floor: string;
  roomNumberOrName: string;
  type: string;
  seatingCapacity: number;
  facilities: string[];
  departmentOwner: string | null;
  status: "FREE" | "BUSY";
  currentClass: string | null;
  currentFaculty: string | null;
  freeFrom: string | null;
  nextClassTime: string | null;
  todaySlots: TimetableSlot[];
  weeklySlots: TimetableSlot[];
}

interface ClassroomsResponse {
  rooms: ClassroomItem[];
  summary: { total: number; free: number; busy: number; matching: number };
  meta: {
    blocks: string[];
    floors: string[];
    types: string[];
    facilities: string[];
    nowDay: string;
    nowTime: string;
    today: string;
  };
}

export default function ClassroomsPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [data, setData] = React.useState<ClassroomsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  // Filters & smart search
  const [smartSearch, setSmartSearch] = React.useState("");
  const [blockFilter, setBlockFilter] = React.useState("ALL");
  const [floorFilter, setFloorFilter] = React.useState("ALL");
  const [typeFilter, setTypeFilter] = React.useState("ALL");
  const [facilityFilter, setFacilityFilter] = React.useState("ALL");
  const [minCapacity, setMinCapacity] = React.useState("");
  const [freeNowOnly, setFreeNowOnly] = React.useState(false);

  // Selected room timetable dialog
  const [selectedRoom, setSelectedRoom] = React.useState<ClassroomItem | null>(null);

  // Add room dialog (Admins)
  const [addOpen, setAddOpen] = React.useState(false);
  const [savingRoom, setSavingRoom] = React.useState(false);
  const [formBlock, setFormBlock] = React.useState("");
  const [formFloor, setFormFloor] = React.useState("");
  const [formRoomName, setFormRoomName] = React.useState("");
  const [formType, setFormType] = React.useState("classroom");
  const [formCap, setFormCap] = React.useState("60");
  const [formFacilities, setFormFacilities] = React.useState("");
  const [formDeptOwner, setFormDeptOwner] = React.useState("");

  const loadRooms = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (smartSearch.trim()) params.set("smart", smartSearch.trim());
      if (blockFilter !== "ALL") params.set("block", blockFilter);
      if (floorFilter !== "ALL") params.set("floor", floorFilter);
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (facilityFilter !== "ALL") params.set("facility", facilityFilter);
      if (minCapacity.trim()) params.set("minCapacity", minCapacity.trim());
      if (freeNowOnly) params.set("freeNow", "true");

      const res = await fetch(`/api/classrooms?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as ClassroomsResponse;
        setData(json);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [smartSearch, blockFilter, floorFilter, typeFilter, facilityFilter, minCapacity, freeNowOnly]);

  React.useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((m) => {
        if (m?.user?.role) setRole(m.user.role);
      });
  }, []);

  React.useEffect(() => {
    const initTimer = setTimeout(() => void loadRooms(), 0);
    // Auto-refresh every minute
    const timer = setInterval(() => {
      void loadRooms();
    }, 60_000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [loadRooms]);

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setSavingRoom(true);
    try {
      const res = await fetch("/api/classrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blockName: formBlock,
          floor: formFloor,
          roomNumberOrName: formRoomName,
          type: formType,
          seatingCapacity: Number(formCap),
          facilities: formFacilities
            .split(/[;,]/)
            .map((s) => s.trim())
            .filter(Boolean),
          departmentOwner: formDeptOwner || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to add classroom");
        return;
      }
      toast.success(`Added ${formBlock} - ${formRoomName}`);
      setAddOpen(false);
      setFormBlock("");
      setFormFloor("");
      setFormRoomName("");
      setFormFacilities("");
      setFormDeptOwner("");
      await loadRooms();
    } finally {
      setSavingRoom(false);
    }
  }

  const isAdmin = role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN";

  // Group rooms: Block -> Floor -> Rooms
  const groupedBlocks = React.useMemo(() => {
    const rooms = data?.rooms ?? [];
    const blockMap = new Map<string, Map<string, ClassroomItem[]>>();
    for (const r of rooms) {
      if (!blockMap.has(r.blockName)) blockMap.set(r.blockName, new Map());
      const floorMap = blockMap.get(r.blockName)!;
      if (!floorMap.has(r.floor)) floorMap.set(r.floor, []);
      floorMap.get(r.floor)!.push(r);
    }
    return Array.from(blockMap.entries()).map(([blockName, floorMap]) => ({
      blockName,
      floors: Array.from(floorMap.entries()).map(([floor, items]) => ({
        floor,
        items,
      })),
    }));
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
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
            <Building2 className="h-6 w-6 text-primary" />
            Classroom Availability
          </h1>
          <p className="text-sm text-muted-foreground">
            Real-time Free/Busy status from timetable & bookings ({data?.meta.nowDay} at{" "}
            <span className="font-mono font-semibold">{data?.meta.nowTime}</span> • auto-refreshes every 60s)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void loadRooms()} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {isAdmin && (
            <>
              <Button variant="outline" asChild>
                <Link href="/import?dataset=classrooms">
                  <Upload className="h-4 w-4" />
                  Import CSV
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/import?dataset=timetables">
                  <Calendar className="h-4 w-4" />
                  Import Timetable
                </Link>
              </Button>
              <Button onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Room
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Live Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Total Rooms</p>
              <p className="mt-1 text-2xl font-bold">{data?.summary.total ?? 0}</p>
            </div>
            <Building2 className="h-6 w-6 text-primary" />
          </CardContent>
        </Card>
        <Card className="border-emerald-500/30">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Free Right Now</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {data?.summary.free ?? 0}
              </p>
            </div>
            <StatusBadge status="FREE" />
          </CardContent>
        </Card>
        <Card className="border-red-500/30">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Busy (In Class)</p>
              <p className="mt-1 text-2xl font-bold text-red-600">
                {data?.summary.busy ?? 0}
              </p>
            </div>
            <StatusBadge status="BUSY" />
          </CardContent>
        </Card>
      </div>

      {/* Smart Search + Filters */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="relative">
            <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
            <Input
              value={smartSearch}
              onChange={(e) => setSmartSearch(e.target.value)}
              placeholder='Smart search: e.g. "free room with projector for 60 students now" or "lab computers wi-fi"'
              className="pl-9 pr-9"
            />
            {smartSearch && (
              <button
                type="button"
                onClick={() => setSmartSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-center">
            <Select value={blockFilter} onValueChange={setBlockFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Blocks" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Blocks</SelectItem>
                {(data?.meta.blocks ?? []).map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={floorFilter} onValueChange={setFloorFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Floors" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Floors</SelectItem>
                {(data?.meta.floors ?? []).map((f) => (
                  <SelectItem key={f} value={f}>
                    Floor {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Types</SelectItem>
                <SelectItem value="classroom">Classroom</SelectItem>
                <SelectItem value="lab">Lab</SelectItem>
                <SelectItem value="seminar room">Seminar Room</SelectItem>
              </SelectContent>
            </Select>

            <Select value={facilityFilter} onValueChange={setFacilityFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All Facilities" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Facilities</SelectItem>
                {(data?.meta.facilities ?? []).map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Input
              type="number"
              min={0}
              value={minCapacity}
              onChange={(e) => setMinCapacity(e.target.value)}
              placeholder="Min capacity"
            />

            <label className="flex items-center justify-between rounded-xl border border-input px-3 h-10 text-sm cursor-pointer">
              <span>Free now</span>
              <Switch checked={freeNowOnly} onCheckedChange={setFreeNowOnly} />
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Building View: Block -> Floor -> Room Tiles */}
      {data?.summary.total === 0 ? (
        <EmptyState
          icon={<Building2 className="h-7 w-7" />}
          title="No classrooms or labs added yet"
          description="Add rooms manually or bulk import Classrooms & Timetables from CSV to see live Free/Busy availability."
          onAdd={isAdmin ? () => setAddOpen(true) : undefined}
          addLabel="Add Classroom"
          importHref={isAdmin ? "/import?dataset=classrooms" : undefined}
          importLabel="Import Classrooms CSV"
        />
      ) : groupedBlocks.length === 0 ? (
        <EmptyState
          icon={<Search className="h-7 w-7" />}
          title="No rooms match your search or filters"
          description="Try lowering the capacity requirement or clearing the smart search."
        />
      ) : (
        <div className="space-y-6">
          {groupedBlocks.map((blk) => (
            <Card key={blk.blockName}>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between text-lg">
                  <span>{blk.blockName}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {blk.floors.reduce((acc, f) => acc + f.items.length, 0)} rooms across{" "}
                    {blk.floors.length} floor(s)
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {blk.floors.map((fl) => (
                  <div key={fl.floor} className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Floor {fl.floor}
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {fl.items.map((room) => (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => setSelectedRoom(room)}
                          className={`text-left rounded-2xl border p-4 transition-all hover:shadow-md cursor-pointer ${
                            room.status === "FREE"
                              ? "border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20"
                              : "border-red-500/40 bg-red-50/40 dark:bg-red-950/20"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-base">
                                {room.roomNumberOrName}
                              </p>
                              <p className="text-xs capitalize text-muted-foreground">
                                {room.type} •{" "}
                                <span className="inline-flex items-center gap-1">
                                  <Users className="h-3 w-3" />
                                  {room.seatingCapacity}
                                </span>
                              </p>
                            </div>
                            <StatusBadge status={room.status} />
                          </div>

                          {room.status === "BUSY" ? (
                            <div className="mt-3 rounded-xl bg-red-500/10 p-2.5 text-xs space-y-0.5">
                              <p className="font-semibold text-red-700 dark:text-red-300 truncate">
                                {room.currentClass}
                              </p>
                              <p className="text-muted-foreground truncate">
                                Faculty: {room.currentFaculty}
                              </p>
                              <p className="font-medium text-red-700 dark:text-red-300 flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                Free from {room.freeFrom}
                              </p>
                            </div>
                          ) : (
                            <div className="mt-3 rounded-xl bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                              {room.nextClassTime
                                ? `Next class: ${room.nextClassTime}`
                                : "Available for remaining classes today"}
                            </div>
                          )}

                          {room.facilities.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1">
                              {room.facilities.slice(0, 4).map((f) => (
                                <span
                                  key={f}
                                  className="rounded-md bg-background/80 border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                                >
                                  {f}
                                </span>
                              ))}
                              {room.facilities.length > 4 && (
                                <span className="text-[10px] text-muted-foreground">
                                  +{room.facilities.length - 4}
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Room Timetable Modal */}
      <Dialog
        open={Boolean(selectedRoom)}
        onOpenChange={(open) => !open && setSelectedRoom(null)}
      >
        <DialogContent className="max-w-xl">
          {selectedRoom && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between pr-6">
                  <span>
                    {selectedRoom.blockName} — {selectedRoom.roomNumberOrName}
                  </span>
                  <StatusBadge status={selectedRoom.status} />
                </DialogTitle>
                <DialogDescription>
                  Floor {selectedRoom.floor} • {selectedRoom.type} • Capacity{" "}
                  {selectedRoom.seatingCapacity}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {selectedRoom.facilities.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedRoom.facilities.map((f) => (
                      <span
                        key={f}
                        className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-medium"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}

                <div>
                  <h4 className="text-sm font-semibold mb-2">Weekly Timetable</h4>
                  {selectedRoom.weeklySlots.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      No timetable classes linked to this room yet.
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-1.5">
                      {selectedRoom.weeklySlots.map((slot) => (
                        <div
                          key={slot.id}
                          className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-bold mr-2">{slot.day}</span>
                            <span className="font-mono text-muted-foreground">
                              {slot.startTime}–{slot.endTime}
                            </span>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold">{slot.className}</p>
                            <p className="text-muted-foreground">{slot.faculty}</p>
                          </div>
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

      {/* Add Classroom Dialog (Admins) */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Classroom or Lab</DialogTitle>
            <DialogDescription>
              Room number must be unique within its block.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateRoom} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Block Name</Label>
                <Input
                  required
                  value={formBlock}
                  onChange={(e) => setFormBlock(e.target.value)}
                  placeholder="e.g. IT Block"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Floor</Label>
                <Input
                  required
                  value={formFloor}
                  onChange={(e) => setFormFloor(e.target.value)}
                  placeholder="e.g. 1"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Room Number / Name</Label>
                <Input
                  required
                  value={formRoomName}
                  onChange={(e) => setFormRoomName(e.target.value)}
                  placeholder="e.g. IT-101"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select value={formType} onValueChange={setFormType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="classroom">Classroom</SelectItem>
                    <SelectItem value="lab">Lab</SelectItem>
                    <SelectItem value="seminar room">Seminar Room</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Capacity</Label>
                <Input
                  type="number"
                  min={1}
                  required
                  value={formCap}
                  onChange={(e) => setFormCap(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Facilities (semicolon or comma separated)</Label>
              <Input
                value={formFacilities}
                onChange={(e) => setFormFacilities(e.target.value)}
                placeholder="Projector; Wi-Fi; AC; Smart Board"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Department Owner (optional)</Label>
              <Input
                value={formDeptOwner}
                onChange={(e) => setFormDeptOwner(e.target.value)}
                placeholder="e.g. CSE"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingRoom}>
                {savingRoom ? "Saving..." : "Save Classroom"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
