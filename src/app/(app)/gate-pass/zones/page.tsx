"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Shapes, Trash2, Save, MapPin, AlertTriangle, RefreshCw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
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
import { GatePassNav } from "@/components/gate-pass/gate-pass-nav";
import type { GeoJsonPolygon, UserRole } from "@/db/schema";

const ZonePolygonEditor = dynamic(
  () =>
    import("@/components/gate-pass/zone-polygon-editor").then(
      (m) => m.ZonePolygonEditor
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[480px] w-full rounded-2xl" />,
  }
);

interface GeoFenceRow {
  id: string;
  name: string;
  type: "campus_boundary" | "gate";
  polygon: GeoJsonPolygon;
  isActive: boolean;
}

interface CampusZoneRow {
  id: string;
  name: string;
  polygon: GeoJsonPolygon;
  capacity: number;
  amberThresholdPct: number;
  redThresholdPct: number;
  isActive: boolean;
}

interface GateSettingsState {
  gateOpenTime: string;
  gateCloseTime: string;
  maxPassDurationHours: number;
  gpsMaxAccuracyM: number;
  qrRotationSeconds: number;
  campusCenterLat: number | null;
  campusCenterLng: number | null;
  defaultZoom: number;
}

export default function ZonesAndSettingsPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [fences, setFences] = React.useState<GeoFenceRow[]>([]);
  const [zones, setZones] = React.useState<CampusZoneRow[]>([]);
  const [settings, setSettings] = React.useState<GateSettingsState>({
    gateOpenTime: "06:00",
    gateCloseTime: "22:00",
    maxPassDurationHours: 12,
    gpsMaxAccuracyM: 50,
    qrRotationSeconds: 30,
    campusCenterLat: null,
    campusCenterLng: null,
    defaultZoom: 16,
  });
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [savingSettings, setSavingSettings] = React.useState(false);

  // Drawn polygon modal state
  const [drawnPoly, setDrawnPoly] = React.useState<GeoJsonPolygon | null>(null);
  const [shapeKind, setShapeKind] = React.useState<
    "campus_boundary" | "gate" | "zone"
  >("zone");
  const [shapeName, setShapeName] = React.useState("");
  const [zoneCap, setZoneCap] = React.useState("100");
  const [amberPct, setAmberPct] = React.useState("60");
  const [redPct, setRedPct] = React.useState("85");
  const [savingShape, setSavingShape] = React.useState(false);

  // Current viewport center for quick "Use Map Center"
  const [viewportCenter, setViewportCenter] = React.useState<{
    lat: number;
    lng: number;
    zoom: number;
  } | null>(null);

  const loadAll = React.useCallback(async () => {
    setLoadError(null);
    try {
      const [meRes, gfRes, zRes, gsRes] = await Promise.all([
        fetch("/api/me", { cache: "no-store" }),
        fetch("/api/geofences", { cache: "no-store" }),
        fetch("/api/zones", { cache: "no-store" }),
        fetch("/api/gate-settings", { cache: "no-store" }),
      ]);

      const failures: string[] = [];
      if (meRes.ok) {
        const m = await meRes.json();
        if (m?.user?.role) setRole(m.user.role);
      } else {
        failures.push(`/api/me (${meRes.status})`);
      }

      if (gfRes.ok) {
        setFences((await gfRes.json()).geofences ?? []);
      } else {
        failures.push(`/api/geofences (${gfRes.status})`);
      }

      if (zRes.ok) {
        setZones((await zRes.json()).zones ?? []);
      } else {
        failures.push(`/api/zones (${zRes.status})`);
      }

      if (gsRes.ok) {
        const s = (await gsRes.json()).settings;
        if (s) setSettings(s);
      } else {
        failures.push(`/api/gate-settings (${gsRes.status})`);
      }

      if (failures.length > 0) {
        setLoadError(
          `Could not load some zone data (${failures.join(", ")}). Please retry.`
        );
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Network error loading zones: ${err.message}. Please retry.`
          : "Could not reach the server to load zones. Please retry."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const t = setTimeout(() => void loadAll(), 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/gate-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to save gate settings");
        return;
      }
      setSettings(json.settings);
      toast.success("Gate settings saved");
    } catch {
      toast.error("Network error saving gate settings");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveDrawnShape(e: React.FormEvent) {
    e.preventDefault();
    if (!drawnPoly || !shapeName.trim()) return;
    setSavingShape(true);
    try {
      if (shapeKind === "zone") {
        const res = await fetch("/api/zones", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: shapeName.trim(),
            polygon: drawnPoly,
            capacity: Number(zoneCap),
            amberThresholdPct: Number(amberPct),
            redThresholdPct: Number(redPct),
          }),
        });
        const j = await res.json();
        if (!res.ok) {
          toast.error(j.error || "Failed to save campus zone");
          return;
        }
        toast.success(`Saved zone "${shapeName}"`);
      } else {
        const res = await fetch("/api/geofences", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: shapeName.trim(),
            type: shapeKind,
            polygon: drawnPoly,
          }),
        });
        const j = await res.json();
        if (!res.ok) {
          toast.error(j.error || "Failed to save geo-fence");
          return;
        }
        toast.success(`Saved geo-fence "${shapeName}"`);
      }
      setDrawnPoly(null);
      setShapeName("");
      await loadAll();
    } catch {
      toast.error("Network error saving polygon");
    } finally {
      setSavingShape(false);
    }
  }

  async function deleteFence(id: string) {
    try {
      const res = await fetch(`/api/geofences/${id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Failed to delete geo-fence");
        return;
      }
      toast.success("Geo-fence deleted");
      await loadAll();
    } catch {
      toast.error("Network error deleting geo-fence");
    }
  }

  async function deleteZone(id: string) {
    try {
      const res = await fetch(`/api/zones/${id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Failed to delete campus zone");
        return;
      }
      toast.success("Campus zone deleted");
      await loadAll();
    } catch {
      toast.error("Network error deleting campus zone");
    }
  }

  if (loading) {
    return <Skeleton className="h-[600px] rounded-2xl" />;
  }

  const combinedShapes = [
    ...fences.map((f) => ({
      id: f.id,
      name: f.name,
      kind: f.type,
      polygon: f.polygon,
    })),
    ...zones.map((z) => ({
      id: z.id,
      name: z.name,
      kind: "zone" as const,
      polygon: z.polygon,
    })),
  ];

  const editorLat = settings.campusCenterLat ?? 12.9716;
  const editorLng = settings.campusCenterLng ?? 77.5946;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Shapes className="h-6 w-6 text-primary" />
          Geo-Fences, Zones &amp; Gate Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Use the Leaflet polygon tool to draw the campus boundary, gates, and crowd zones, then configure gate hours &amp; thresholds.
        </p>
      </div>

      <GatePassNav role={role} />

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setLoading(true);
              void loadAll();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Polygon Drawer Map */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Interactive Campus Polygon Editor</CardTitle>
            <CardDescription>
              Click points on the map to outline a Campus Boundary, Gate, or Crowd Zone, then click &quot;Save zone&quot;.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              if (viewportCenter) {
                setSettings((s) => ({
                  ...s,
                  campusCenterLat: viewportCenter.lat,
                  campusCenterLng: viewportCenter.lng,
                  defaultZoom: viewportCenter.zoom,
                }));
                toast.info("Updated center coordinates from current map view — click Save Settings below.");
              }
            }}
          >
            <MapPin className="h-4 w-4" />
            Use Map Center
          </Button>
        </CardHeader>
        <CardContent>
          <ZonePolygonEditor
            centerLat={editorLat}
            centerLng={editorLng}
            zoom={settings.defaultZoom || 16}
            shapes={combinedShapes}
            onPolygonDrawn={(poly) => {
              setDrawnPoly(poly);
              setShapeName("");
            }}
            onMapCenterChanged={(lat, lng, z) =>
              setViewportCenter({ lat, lng, zoom: z })
            }
          />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Saved Geo-Fences */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Campus Boundaries &amp; Gates ({fences.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {fences.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">
                No zones yet — draw the campus boundary and gate polygons on the map above first.
              </p>
            ) : (
              fences.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-semibold">{f.name}</p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {f.type.replace("_", " ")}
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-red-600"
                    onClick={() => deleteFence(f.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Saved Campus Zones */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Campus Crowd Zones ({zones.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {zones.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">
                No crowd zones drawn yet. Draw a polygon above and choose &quot;Campus Zone&quot;.
              </p>
            ) : (
              zones.map((z) => (
                <div
                  key={z.id}
                  className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-semibold">{z.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Cap: {z.capacity} • Amber: {z.amberThresholdPct}% • Red:{" "}
                      {z.redThresholdPct}%
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-red-600"
                    onClick={() => deleteZone(z.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Gate Settings Form */}
      <Card>
        <CardHeader>
          <CardTitle>Gate Hours, QR Rotation &amp; GPS Settings</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveSettings} className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Gate Open Time</Label>
              <Input
                type="time"
                value={settings.gateOpenTime}
                onChange={(e) =>
                  setSettings({ ...settings, gateOpenTime: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Gate Close Time</Label>
              <Input
                type="time"
                value={settings.gateCloseTime}
                onChange={(e) =>
                  setSettings({ ...settings, gateCloseTime: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Max Pass Duration (Hours)</Label>
              <Input
                type="number"
                min={1}
                max={72}
                value={settings.maxPassDurationHours}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    maxPassDurationHours: Number(e.target.value || 12),
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>GPS Max Accuracy (m)</Label>
              <Input
                type="number"
                min={5}
                max={500}
                value={settings.gpsMaxAccuracyM}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    gpsMaxAccuracyM: Number(e.target.value || 50),
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>QR Rotation (Seconds)</Label>
              <Input
                type="number"
                min={10}
                max={300}
                value={settings.qrRotationSeconds}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    qrRotationSeconds: Number(e.target.value || 30),
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Campus Center Latitude</Label>
              <Input
                type="number"
                step="any"
                placeholder="Set by Campus Admin"
                value={settings.campusCenterLat ?? ""}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    campusCenterLat: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Campus Center Longitude</Label>
              <Input
                type="number"
                step="any"
                placeholder="Set by Campus Admin"
                value={settings.campusCenterLng ?? ""}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    campusCenterLng: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Default Zoom</Label>
              <Input
                type="number"
                min={10}
                max={20}
                value={settings.defaultZoom}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    defaultZoom: Number(e.target.value || 16),
                  })
                }
              />
            </div>
            <div className="sm:col-span-4 flex justify-end">
              <Button type="submit" disabled={savingSettings}>
                <Save className="h-4 w-4" />
                {savingSettings ? "Saving..." : "Save Gate Settings"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Save Drawn Polygon Modal */}
      <Dialog
        open={Boolean(drawnPoly)}
        onOpenChange={(open) => !open && setDrawnPoly(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save Drawn Polygon</DialogTitle>
            <DialogDescription>
              Choose whether this polygon defines the campus boundary, a security gate, or a crowd-monitored zone.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveDrawnShape} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Polygon Type</Label>
              <Select
                value={shapeKind}
                onValueChange={(v) =>
                  setShapeKind(v as "campus_boundary" | "gate" | "zone")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="campus_boundary">
                    Campus Boundary (GeoFence)
                  </SelectItem>
                  <SelectItem value="gate">Security Gate (GeoFence)</SelectItem>
                  <SelectItem value="zone">
                    Campus Crowd Zone (Green/Amber/Red)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input
                required
                value={shapeName}
                onChange={(e) => setShapeName(e.target.value)}
                placeholder={
                  shapeKind === "campus_boundary"
                    ? "Main Campus Boundary"
                    : shapeKind === "gate"
                    ? "Main Gate"
                    : "e.g. Canteen / Garden Block"
                }
              />
            </div>
            {shapeKind === "zone" && (
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Capacity</Label>
                  <Input
                    type="number"
                    min={1}
                    value={zoneCap}
                    onChange={(e) => setZoneCap(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Amber %</Label>
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    value={amberPct}
                    onChange={(e) => setAmberPct(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Red %</Label>
                  <Input
                    type="number"
                    min={2}
                    max={100}
                    value={redPct}
                    onChange={(e) => setRedPct(e.target.value)}
                  />
                </div>
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDrawnPoly(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingShape}>
                {savingShape ? "Saving..." : "Save Polygon"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
