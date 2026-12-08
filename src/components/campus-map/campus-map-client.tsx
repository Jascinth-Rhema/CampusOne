"use client";

import * as React from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  Box,
  RotateCcw,
  Layers,
  Search,
  Users,
  Sun,
  Moon,
  RefreshCw,
  Flag,
  Wrench,
  Building2,
  TrendingUp,
  TrendingDown,
  Save,
  SlidersHorizontal,
  Move,
  Link2,
  Plus,
  CalendarCheck2,
  X,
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
import { Switch } from "@/components/ui/switch";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ThreeCampusScene,
  type HoverInfo,
} from "@/components/campus-map/three-campus-scene";
import type {
  CampusBlockConfigEntry,
  CampusMapBlockData,
  CampusMapSnapshot,
  CrowdLevel,
} from "@/lib/campus-map";

function crowdBarClass(level: CrowdLevel): string {
  switch (level) {
    case "GREEN":
      return "bg-emerald-600";
    case "AMBER":
      return "bg-amber-500";
    case "RED":
      return "bg-red-600";
    default:
      return "bg-slate-400";
  }
}

function crowdLabelText(level: CrowdLevel): string {
  switch (level) {
    case "GREEN":
      return "Few students";
    case "AMBER":
      return "Moderate";
    case "RED":
      return "Crowded";
    default:
      return "No data yet";
  }
}

export function CampusMapClient({
  initialBlockId,
  initialRoomQuery,
}: {
  initialBlockId?: string;
  initialRoomQuery?: string;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const [snapshot, setSnapshot] = React.useState<CampusMapSnapshot | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [selectedBlockId, setSelectedBlockId] = React.useState<string | null>(
    initialBlockId || null
  );
  const [selectedFloor, setSelectedFloor] = React.useState<number | null>(null);
  const [viewMode, setViewMode] = React.useState<"3d" | "2d">("3d");
  const [resetSignal, setResetSignal] = React.useState(0);
  const [hoverInfo, setHoverInfo] = React.useState<HoverInfo | null>(null);
  const [searchTerm, setSearchTerm] = React.useState(initialRoomQuery || "");

  const [layerRooms, setLayerRooms] = React.useState(true);
  const [layerEvents, setLayerEvents] = React.useState(true);
  const [layerComplaints, setLayerComplaints] = React.useState(true);
  const [layerOutside, setLayerOutside] = React.useState(true);

  // Edit layout mode (drag buildings & save)
  const [editLayoutMode, setEditLayoutMode] = React.useState(false);
  const [pendingPositions, setPendingPositions] = React.useState<
    Record<string, { posX: number; posZ: number }>
  >({});
  const [savingLayout, setSavingLayout] = React.useState(false);

  // Block rename / floors inline edit
  const [nameDraft, setNameDraft] = React.useState("");
  const [floorDraft, setFloorDraft] = React.useState<number>(6);
  const [savingBlock, setSavingBlock] = React.useState(false);

  // Blocks Master Data & "Map to building" Dialog
  const [manageOpen, setManageOpen] = React.useState(false);
  const [configEdits, setConfigEdits] = React.useState<
    Record<
      string,
      { name: string; floorsCount: number; mappedToBuildingId: string | null }
    >
  >({});
  const [newBlockName, setNewBlockName] = React.useState("");
  const [newBlockFloors, setNewBlockFloors] = React.useState(6);
  const [newBlockMappedTo, setNewBlockMappedTo] = React.useState<string>("NONE");
  const [creatingBlock, setCreatingBlock] = React.useState(false);

  const prevRedBlocksRef = React.useRef<Set<string>>(new Set());
  const firstLoadDoneRef = React.useRef(false);

  const loadSnapshot = React.useCallback(async () => {
    try {
      const res = await fetch("/api/campus-map", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as CampusMapSnapshot;

      const currentRed = new Set<string>();
      for (const b of data.blocks) {
        if (b.crowdLevel === "RED") {
          currentRed.add(b.id);
          if (firstLoadDoneRef.current && !prevRedBlocksRef.current.has(b.id)) {
            toast.error(
              `Crowd Alert: ${b.name} turned RED (${b.pctFull}% capacity, ${b.occupancyCount} people)`
            );
          }
        }
      }
      prevRedBlocksRef.current = currentRed;
      firstLoadDoneRef.current = true;
      setSnapshot(data);

      const editMap: Record<
        string,
        { name: string; floorsCount: number; mappedToBuildingId: string | null }
      > = {};
      for (const cfg of data.allBlockConfigs ?? []) {
        editMap[cfg.id] = {
          name: cfg.name,
          floorsCount: cfg.floorsCount,
          mappedToBuildingId: cfg.mappedToBuildingId,
        };
      }
      setConfigEdits(editMap);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const initTimer = setTimeout(() => void loadSnapshot(), 0);
    const timer = setInterval(() => {
      if (!editLayoutMode) {
        void loadSnapshot();
      }
    }, 20000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [loadSnapshot, editLayoutMode]);

  const effectiveBlocks: CampusMapBlockData[] = React.useMemo(() => {
    if (!snapshot) return [];
    return snapshot.blocks.map((b) => {
      const moved = pendingPositions[b.id];
      return moved ? { ...b, posX: moved.posX, posZ: moved.posZ } : b;
    });
  }, [snapshot, pendingPositions]);

  const selectedBlock: CampusMapBlockData | null = React.useMemo(
    () => effectiveBlocks.find((b) => b.id === selectedBlockId) ?? null,
    [effectiveBlocks, selectedBlockId]
  );

  React.useEffect(() => {
    if (!selectedBlock) return;
    const t = setTimeout(() => {
      setNameDraft(selectedBlock.name);
      setFloorDraft(selectedBlock.floorsCount);
    }, 0);
    return () => clearTimeout(t);
  }, [selectedBlock]);

  const activeFloorObj = React.useMemo(() => {
    if (!selectedBlock || !selectedFloor) return null;
    return (
      selectedBlock.floors.find((f) => f.floorNumber === selectedFloor) ?? null
    );
  }, [selectedBlock, selectedFloor]);

  const searchMatches = React.useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q || !snapshot) return { blocks: [], rooms: [] };
    const matchedBlocks = snapshot.blocks.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.shortCode.toLowerCase().includes(q) ||
        (b.landmarkCode ?? "").toLowerCase() === q ||
        b.mappedAliases.some((a) => a.toLowerCase().includes(q))
    );
    const matchedRooms: Array<{
      blockId: string;
      blockName: string;
      floorNumber: number;
      roomNumberOrName: string;
      status: "FREE" | "BUSY";
    }> = [];
    if (!snapshot.readOnlyStudent) {
      for (const b of snapshot.blocks) {
        for (const fl of b.floors) {
          for (const r of fl.rooms) {
            if (r.roomNumberOrName.toLowerCase().includes(q)) {
              matchedRooms.push({
                blockId: b.id,
                blockName: b.name,
                floorNumber: fl.floorNumber,
                roomNumberOrName: r.roomNumberOrName,
                status: r.status,
              });
            }
          }
        }
      }
    }
    return { blocks: matchedBlocks, rooms: matchedRooms.slice(0, 8) };
  }, [searchTerm, snapshot]);

  async function saveSelectedBlockDetails() {
    if (!selectedBlock) return;
    setSavingBlock(true);
    try {
      const res = await fetch("/api/campus-map/blocks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedBlock.id,
          name: nameDraft.trim() || selectedBlock.name,
          floorsCount: floorDraft,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to update block");
        return;
      }
      toast.success(`Updated ${json.block.name} (${json.block.floorsCount} floors)`);
      await loadSnapshot();
    } finally {
      setSavingBlock(false);
    }
  }

  async function saveLayoutPositions() {
    const entries = Object.entries(pendingPositions);
    if (entries.length === 0) {
      setEditLayoutMode(false);
      return;
    }
    setSavingLayout(true);
    try {
      const res = await fetch("/api/campus-map/layout", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          positions: entries.map(([id, coords]) => ({
            id,
            posX: coords.posX,
            posZ: coords.posZ,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to save layout");
        return;
      }
      toast.success(`Saved positions for ${json.savedCount} building(s)`);
      setPendingPositions({});
      setEditLayoutMode(false);
      await loadSnapshot();
    } finally {
      setSavingLayout(false);
    }
  }

  async function saveMappingRow(cfg: CampusBlockConfigEntry) {
    const draft = configEdits[cfg.id];
    if (!draft) return;
    const res = await fetch("/api/campus-map/blocks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: cfg.id,
        name: draft.name.trim() || cfg.name,
        floorsCount: draft.floorsCount,
        mappedToBuildingId: draft.mappedToBuildingId,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Failed to update block mapping");
      return;
    }
    toast.success(`Saved "${json.block.name}"`);
    await loadSnapshot();
  }

  async function handleCreateDataBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!newBlockName.trim()) return;
    setCreatingBlock(true);
    try {
      const res = await fetch("/api/campus-map/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newBlockName.trim(),
          floorsCount: newBlockFloors,
          mappedToBuildingId: newBlockMappedTo === "NONE" ? null : newBlockMappedTo,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to add block");
        return;
      }
      toast.success(`Added block "${json.block.name}"`);
      setNewBlockName("");
      setNewBlockFloors(6);
      setNewBlockMappedTo("NONE");
      await loadSnapshot();
    } finally {
      setCreatingBlock(false);
    }
  }

  function handleResetView() {
    setSelectedBlockId(null);
    setSelectedFloor(null);
    setViewMode("3d");
    setResetSignal((n) => n + 1);
  }

  if (loading || !snapshot) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        Loading SDNB Vaishnav College 3D Campus Map...
      </div>
    );
  }

  const physicalTargets = (snapshot.allBlockConfigs ?? []).filter(
    (c) => !c.mappedToBuildingId
  );

  return (
    <div className="space-y-5">
      {/* Header & View Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Box className="h-6 w-6 text-[var(--accent)]" />
            SDNB Vaishnav College — 3D Campus Map
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {snapshot.readOnlyStudent
              ? "Read-only live campus crowd levels across blocks and sports grounds."
              : "Aerial college campus layout with live crowd heatmaps, Module 2 rooms, hall/event venues, gate pass counts & open complaint pins."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {snapshot.canEditLayout && !editLayoutMode && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setManageOpen(true)}
              >
                <Link2 className="h-4 w-4" />
                Blocks &amp; Mapping
              </Button>
              <Button
                type="button"
                variant="gold"
                size="sm"
                onClick={() => {
                  setEditLayoutMode(true);
                  setSelectedBlockId(null);
                  setSelectedFloor(null);
                }}
              >
                <Move className="h-4 w-4" />
                Edit layout
              </Button>
            </>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setViewMode((v) => (v === "3d" ? "2d" : "3d"))}
          >
            <Layers className="h-4 w-4" />
            {viewMode === "3d" ? "Top-Down 2D" : "Isometric 3D"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleResetView}
          >
            <RotateCcw className="h-4 w-4" />
            Reset view
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            aria-label="Toggle Night/Day mode"
            title={isDark ? "Switch to Day View" : "Switch to Night View"}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadSnapshot()}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Edit Layout Banner */}
      {editLayoutMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent)] bg-[var(--accent)]/10 px-4 py-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2 font-medium">
            <Move className="h-4 w-4 text-[var(--accent)]" />
            <span>
              Edit layout mode active: drag any building directly across the campus ground to adjust its position, then save.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPendingPositions({});
                setEditLayoutMode(false);
              }}
            >
              <X className="h-4 w-4" />
              Cancel
            </Button>
            <Button
              type="button"
              variant="gold"
              size="sm"
              disabled={savingLayout}
              onClick={saveLayoutPositions}
            >
              <Save className="h-4 w-4" />
              {savingLayout
                ? "Saving..."
                : `Save Layout (${Object.keys(pendingPositions).length} moved)`}
            </Button>
          </div>
        </div>
      )}

      {/* Search & Layer Controls */}
      <Card>
        <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-3" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search landmark (A–N), block, or room..."
              className="pl-9"
            />
            {searchTerm.trim() &&
              (searchMatches.blocks.length > 0 ||
                searchMatches.rooms.length > 0) && (
                <div className="absolute left-0 right-0 top-11 z-40 rounded-xl border border-border bg-popover p-1.5 shadow-lg space-y-1">
                  {searchMatches.blocks.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setSelectedBlockId(b.id);
                        setSelectedFloor(null);
                        setSearchTerm("");
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs hover:bg-secondary cursor-pointer"
                    >
                      <span className="font-semibold flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: b.colorHex }}
                        />
                        {b.landmarkCode ? `${b.landmarkCode}: ` : ""}
                        {b.name}
                      </span>
                      <span className="text-muted-foreground">
                        {b.floorsCount}F •{" "}
                        {b.crowdLevel === "NO_DATA" ? "No data yet" : `${b.pctFull}%`}
                      </span>
                    </button>
                  ))}
                  {searchMatches.rooms.map((rm, idx) => (
                    <button
                      key={`${rm.blockId}-${rm.roomNumberOrName}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedBlockId(rm.blockId);
                        setSelectedFloor(rm.floorNumber);
                        setSearchTerm("");
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs hover:bg-secondary cursor-pointer"
                    >
                      <span>
                        <strong>{rm.roomNumberOrName}</strong> ({rm.blockName} • Fl{" "}
                        {rm.floorNumber})
                      </span>
                      <StatusBadge status={rm.status} />
                    </button>
                  ))}
                </div>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            {!snapshot.readOnlyStudent && (
              <>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Switch checked={layerRooms} onCheckedChange={setLayerRooms} />
                  <span>Rooms Free/Busy</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Switch checked={layerEvents} onCheckedChange={setLayerEvents} />
                  <span>Events &amp; Halls</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Switch
                    checked={layerOutside}
                    onCheckedChange={setLayerOutside}
                  />
                  <span>Geo-fence &amp; People Outside</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Switch
                    checked={layerComplaints}
                    onCheckedChange={setLayerComplaints}
                  />
                  <span>Complaints</span>
                </label>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Main Layout: 3D Scene + Live Side Panel */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          <div className="relative">
            <ThreeCampusScene
              blocks={effectiveBlocks}
              selectedBlockId={selectedBlockId}
              selectedFloor={selectedFloor}
              viewMode={viewMode}
              resetSignal={resetSignal}
              isDark={isDark}
              editLayoutMode={editLayoutMode}
              layers={{
                rooms: !snapshot.readOnlyStudent && layerRooms,
                events: !snapshot.readOnlyStudent && layerEvents,
                complaints: !snapshot.readOnlyStudent && layerComplaints,
              }}
              onSelectBlock={(id) => {
                setSelectedBlockId(id);
                setSelectedFloor(null);
              }}
              onSelectFloor={(id, fl) => {
                setSelectedBlockId(id);
                setSelectedFloor(fl);
              }}
              onMoveBlock={(id, posX, posZ) => {
                setPendingPositions((prev) => ({
                  ...prev,
                  [id]: { posX, posZ },
                }));
              }}
              onHover={setHoverInfo}
            />

            {/* Floating Hover Card */}
            {hoverInfo && !editLayoutMode && (
              <div
                className="pointer-events-none hidden sm:block absolute z-30 w-64 rounded-xl border border-border bg-card/95 p-3 shadow-xl backdrop-blur-xs text-xs space-y-2"
                style={{
                  left: Math.min(Math.max(12, hoverInfo.x + 14), 420),
                  top: Math.max(12, hoverInfo.y - 20),
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: hoverInfo.block.colorHex }}
                    />
                    {hoverInfo.block.landmarkCode
                      ? `${hoverInfo.block.landmarkCode}: `
                      : ""}
                    {hoverInfo.block.name}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {hoverInfo.block.crowdLevel === "NO_DATA"
                      ? "No data yet"
                      : `${hoverInfo.block.pctFull}%`}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  Students/People now:{" "}
                  <strong>{hoverInfo.block.occupancyCount}</strong> /{" "}
                  {hoverInfo.block.capacity}
                  {hoverInfo.floorNumber ? ` • Fl ${hoverInfo.floorNumber}` : ""}
                </p>
                <div className="space-y-1">
                  {hoverInfo.block.floors.map((f) => (
                    <div key={f.floorNumber} className="flex items-center gap-2">
                      <span className="w-8 text-[10px] text-muted-foreground">
                        Fl {f.floorNumber}
                      </span>
                      <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                        <div
                          className={`h-full rounded-full ${crowdBarClass(f.crowdLevel)}`}
                          style={{
                            width:
                              f.crowdLevel === "NO_DATA"
                                ? "10%"
                                : `${Math.max(8, f.pctFull)}%`,
                          }}
                        />
                      </div>
                      <span className="w-12 text-right text-[10px] tabular-nums">
                        {f.crowdLevel === "NO_DATA" ? "No data" : `${f.pctFull}%`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Legend */}
          <Card>
            <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-muted-foreground">Crowd:</span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  Few (&lt;{snapshot.thresholds.amberThresholdPct}%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  Moderate ({snapshot.thresholds.amberThresholdPct}–
                  {snapshot.thresholds.redThresholdPct - 1}%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
                  Crowded (&ge;{snapshot.thresholds.redThresholdPct}%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                  No data yet
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                <span>Drag: Rotate (or Move in Edit Layout)</span>
                <span>Scroll: Zoom</span>
                <span>Tap building: Floors &amp; Rooms</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Side Panel */}
        <div className="lg:col-span-4 space-y-4">
          {!snapshot.readOnlyStudent && layerOutside && (
            <Card>
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">
                    Students Currently Outside Campus
                  </p>
                  <p className="text-2xl font-semibold tabular-nums mt-0.5">
                    {snapshot.studentsOutsideCount ?? 0}
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--warning-soft)] text-[var(--warning)]">
                  <Users className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          )}

          {/* Selected Block & Floor Inspector */}
          {selectedBlock ? (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: selectedBlock.colorHex }}
                      />
                      {selectedBlock.landmarkCode
                        ? `${selectedBlock.landmarkCode}: `
                        : ""}
                      {selectedBlock.name}
                    </CardTitle>
                    <CardDescription className="text-xs mt-1">
                      {selectedBlock.crowdLevel === "NO_DATA"
                        ? "No data yet"
                        : `${selectedBlock.occupancyCount} / ${selectedBlock.capacity} (${selectedBlock.pctFull}% • ${crowdLabelText(selectedBlock.crowdLevel)})`}
                    </CardDescription>
                    {selectedBlock.mappedAliases.length > 0 && (
                      <p className="text-[11px] text-[var(--primary)] font-medium mt-0.5">
                        Linked blocks: {selectedBlock.mappedAliases.join(", ")}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleResetView}
                  >
                    Close
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {!selectedBlock.hasMasterData && (
                  <div className="rounded-lg border border-dashed border-border p-3 text-muted-foreground">
                    No data yet for {selectedBlock.name}. Add classrooms, halls, or crowd zones in{" "}
                    <Link href="/import" className="underline text-primary">
                      Bulk Import &amp; Data
                    </Link>
                    .
                  </div>
                )}

                {snapshot.canEditFloors && (
                  <div className="rounded-lg border border-border p-2.5 bg-muted/30 space-y-2">
                    <Label className="text-xs flex items-center gap-1.5 font-semibold">
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Block Master Details (Rename / Floors)
                    </Label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Input
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        className="h-8 text-xs flex-1 min-w-[130px]"
                        placeholder="Block name"
                      />
                      <Input
                        type="number"
                        min={1}
                        max={15}
                        value={floorDraft}
                        onChange={(e) => setFloorDraft(Number(e.target.value || 1))}
                        className="h-8 w-14 text-xs"
                        title="Floors count"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={savingBlock}
                        onClick={saveSelectedBlockDetails}
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save
                      </Button>
                    </div>
                  </div>
                )}

                {layerEvents && selectedBlock.eventsToday.length > 0 && (
                  <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-2.5 space-y-1">
                    <p className="font-semibold flex items-center gap-1.5 text-[#1F1A1D] dark:text-[#F3EDEF]">
                      <Flag className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Events Today ({selectedBlock.eventsToday.length})
                    </p>
                    {selectedBlock.eventsToday.map((ev) => (
                      <p key={ev.id} className="text-muted-foreground">
                        • {ev.title} ({ev.startTime}–{ev.endTime}
                        {ev.hallName ? ` • ${ev.hallName}` : ""})
                      </p>
                    ))}
                  </div>
                )}

                {layerEvents && selectedBlock.hallBookingsToday.length > 0 && (
                  <div className="rounded-lg border border-border p-2.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold flex items-center gap-1.5">
                        <CalendarCheck2 className="h-3.5 w-3.5 text-primary" />
                        Hall Bookings Today ({selectedBlock.hallBookingsToday.length})
                      </p>
                      <Link href="/halls" className="text-[11px] underline text-primary">
                        Book Hall
                      </Link>
                    </div>
                    {selectedBlock.hallBookingsToday.map((bk) => (
                      <p key={bk.id} className="text-muted-foreground">
                        • {bk.hallName}: {bk.purpose} ({bk.startTime}–{bk.endTime})
                      </p>
                    ))}
                  </div>
                )}

                {!snapshot.readOnlyStudent &&
                  layerComplaints &&
                  selectedBlock.complaintPins.length > 0 && (
                    <div className="rounded-lg border border-red-500/30 bg-[var(--danger-soft)] p-2.5 space-y-1">
                      <p className="font-semibold flex items-center gap-1.5 text-[var(--danger)]">
                        <Wrench className="h-3.5 w-3.5" />
                        Open Complaints ({selectedBlock.complaintPins.length})
                      </p>
                      {selectedBlock.complaintPins.map((p) => (
                        <p key={p.id}>
                          • Fl {p.floorNumber} ({p.roomNumberOrName}): {p.title} [
                          {p.priority}]
                        </p>
                      ))}
                    </div>
                  )}

                {/* Per-floor breakdown */}
                <div className="space-y-1.5">
                  <p className="font-semibold text-muted-foreground">
                    Tap a floor to inspect rooms (1 – {selectedBlock.floorsCount})
                  </p>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {selectedBlock.floors.map((fl) => (
                      <button
                        key={fl.floorNumber}
                        type="button"
                        onClick={() => setSelectedFloor(fl.floorNumber)}
                        className={`w-full rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                          selectedFloor === fl.floorNumber
                            ? "border-[var(--accent)] bg-[var(--accent)]/10"
                            : "border-border hover:bg-secondary"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{fl.label}</span>
                          <span className="text-muted-foreground tabular-nums">
                            {fl.roomsCount} rooms ({fl.freeCount} Free / {fl.busyCount} Busy) •{" "}
                            {fl.crowdLevel === "NO_DATA"
                              ? "No data yet"
                              : `${fl.pctFull}%`}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full ${crowdBarClass(fl.crowdLevel)}`}
                            style={{
                              width:
                                fl.crowdLevel === "NO_DATA"
                                  ? "8%"
                                  : `${Math.max(8, fl.pctFull)}%`,
                            }}
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Selected Floor Rooms */}
                {activeFloorObj && (
                  <div className="border-t border-border pt-3 space-y-2">
                    <p className="font-semibold flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                      {selectedBlock.name} — {activeFloorObj.label} Rooms
                    </p>
                    {activeFloorObj.rooms.length === 0 ? (
                      <p className="text-muted-foreground">
                        No data yet for {activeFloorObj.label}.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                        {activeFloorObj.rooms.map((rm) => (
                          <div
                            key={rm.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border p-2"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold truncate">
                                {rm.roomNumberOrName}
                              </p>
                              <p className="text-[11px] text-muted-foreground truncate">
                                {rm.type} • Cap {rm.seatingCapacity}
                                {rm.currentClass ? ` • ${rm.currentClass}` : ""}
                              </p>
                            </div>
                            <StatusBadge status={rm.status} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Campus Landmarks (A–N)</CardTitle>
                <CardDescription className="text-xs">
                  Select any building or landmark to inspect floors, live rooms, events, and complaints.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs max-h-64 overflow-y-auto">
                {effectiveBlocks.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBlockId(b.id)}
                    className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-left hover:bg-secondary transition-colors cursor-pointer"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: b.colorHex }}
                    />
                    <span className="truncate font-medium">
                      {b.landmarkCode ? `${b.landmarkCode}: ` : ""}
                      {b.name}
                    </span>
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Most / Least Crowded Rankings */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Live Crowd Ranking</CardTitle>
              <CardDescription className="text-xs">
                Ranked live across campus buildings (auto-refreshes every 20s)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="most">
                <TabsList className="w-full grid grid-cols-2">
                  <TabsTrigger value="most" className="text-xs">
                    <TrendingUp className="h-3.5 w-3.5 mr-1" />
                    Most Crowded
                  </TabsTrigger>
                  <TabsTrigger value="least" className="text-xs">
                    <TrendingDown className="h-3.5 w-3.5 mr-1" />
                    Least Crowded
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="most" className="space-y-1.5 pt-2 max-h-60 overflow-y-auto">
                  {snapshot.mostCrowded.map((b, idx) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBlockId(b.id)}
                      className="flex w-full items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-secondary cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-muted-foreground w-5">
                          {idx + 1}.
                        </span>
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: b.colorHex }}
                        />
                        <span className="truncate font-medium">
                          {b.landmarkCode ? `${b.landmarkCode}: ` : ""}
                          {b.name}
                        </span>
                      </span>
                      <span className="tabular-nums font-semibold shrink-0">
                        {b.crowdLevel === "NO_DATA"
                          ? "No data yet"
                          : `${b.pctFull}% (${b.occupancyCount})`}
                      </span>
                    </button>
                  ))}
                </TabsContent>

                <TabsContent value="least" className="space-y-1.5 pt-2 max-h-60 overflow-y-auto">
                  {snapshot.leastCrowded.map((b, idx) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBlockId(b.id)}
                      className="flex w-full items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-secondary cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-muted-foreground w-5">
                          {idx + 1}.
                        </span>
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: b.colorHex }}
                        />
                        <span className="truncate font-medium">
                          {b.landmarkCode ? `${b.landmarkCode}: ` : ""}
                          {b.name}
                        </span>
                      </span>
                      <span className="tabular-nums font-semibold shrink-0">
                        {b.crowdLevel === "NO_DATA"
                          ? "No data yet"
                          : `${b.pctFull}% (${b.occupancyCount})`}
                      </span>
                    </button>
                  ))}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Manage Blocks & "Map to building" Modal */}
      <Dialog open={manageOpen} onOpenChange={setManageOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Blocks Master Data &amp; Map-to-Building Links</DialogTitle>
            <DialogDescription>
              Rename blocks, adjust floor counts, or map logical blocks (like Day Block → Aided Block) onto buildings on the campus map. Unlinked blocks appear as standalone default buildings.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleCreateDataBlock}
            className="rounded-xl border border-border bg-muted/30 p-3 space-y-2.5"
          >
            <Label className="text-xs font-semibold flex items-center gap-1.5">
              <Plus className="h-3.5 w-3.5" />
              Add Data Block
            </Label>
            <div className="flex flex-wrap gap-2 items-center">
              <Input
                value={newBlockName}
                onChange={(e) => setNewBlockName(e.target.value)}
                placeholder="New block name (e.g. Research Wing)"
                className="flex-1 min-w-[160px] h-8 text-xs"
              />
              <Input
                type="number"
                min={1}
                max={15}
                value={newBlockFloors}
                onChange={(e) => setNewBlockFloors(Number(e.target.value || 6))}
                className="w-16 h-8 text-xs"
                title="Floors"
              />
              <Select value={newBlockMappedTo} onValueChange={setNewBlockMappedTo}>
                <SelectTrigger className="w-[210px] h-8 text-xs">
                  <SelectValue placeholder="Map to building" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Standalone default building</SelectItem>
                  {physicalTargets.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      Map → {t.landmarkCode ? `${t.landmarkCode}: ` : ""}
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="submit" size="sm" disabled={creatingBlock}>
                Add
              </Button>
            </div>
          </form>

          <div className="space-y-2">
            {(snapshot.allBlockConfigs ?? []).map((cfg) => {
              const draft = configEdits[cfg.id] ?? {
                name: cfg.name,
                floorsCount: cfg.floorsCount,
                mappedToBuildingId: cfg.mappedToBuildingId,
              };
              return (
                <div
                  key={cfg.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2.5 text-xs"
                >
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: cfg.colorHex }}
                  />
                  <span className="font-mono text-[11px] w-7 text-muted-foreground">
                    {cfg.landmarkCode || cfg.shortCode}
                  </span>
                  <Input
                    value={draft.name}
                    onChange={(e) =>
                      setConfigEdits((prev) => ({
                        ...prev,
                        [cfg.id]: { ...draft, name: e.target.value },
                      }))
                    }
                    className="h-8 flex-1 min-w-[140px] text-xs"
                  />
                  <Input
                    type="number"
                    min={1}
                    max={15}
                    value={draft.floorsCount}
                    onChange={(e) =>
                      setConfigEdits((prev) => ({
                        ...prev,
                        [cfg.id]: {
                          ...draft,
                          floorsCount: Number(e.target.value || 1),
                        },
                      }))
                    }
                    className="h-8 w-14 text-xs"
                    title="Floors"
                  />
                  <Select
                    value={draft.mappedToBuildingId ?? "NONE"}
                    onValueChange={(v) =>
                      setConfigEdits((prev) => ({
                        ...prev,
                        [cfg.id]: {
                          ...draft,
                          mappedToBuildingId: v === "NONE" ? null : v,
                        },
                      }))
                    }
                  >
                    <SelectTrigger className="w-[210px] h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">
                        Standalone building on map
                      </SelectItem>
                      {physicalTargets
                        .filter((t) => t.id !== cfg.id)
                        .map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            Map to: {t.landmarkCode ? `${t.landmarkCode}: ` : ""}
                            {t.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void saveMappingRow(cfg)}
                  >
                    Save
                  </Button>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
