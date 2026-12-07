"use client";

import * as React from "react";
import Link from "next/link";
import "leaflet/dist/leaflet.css";
import { Layers, RefreshCw, AlertTriangle, MapPin, AlertCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  DEFAULT_MAP_TILE_MODE,
  MAP_TILE_PROVIDERS,
  type MapTileMode,
} from "@/lib/map-tiles";
import type { GeoJsonPolygon } from "@/db/schema";

export interface OccupancyZoneStat {
  id: string;
  name: string;
  polygon: GeoJsonPolygon;
  capacity: number;
  amberThresholdPct: number;
  redThresholdPct: number;
  count: number;
  pctFull: number;
  level: "green" | "amber" | "red";
  label: "Normal" | "Medium" | "Crowded";
  color: string;
}

export interface GeoFenceItem {
  id: string;
  name: string;
  type: "campus_boundary" | "gate";
  polygon: GeoJsonPolygon;
  isActive: boolean;
}

export interface OccupancySnapshot {
  timestamp: string;
  settings: {
    campusCenterLat: number | null;
    campusCenterLng: number | null;
    defaultZoom: number;
  };
  fences: GeoFenceItem[];
  zones: OccupancyZoneStat[];
  currentlyOutCount: number;
  overdueCount: number;
  overduePasses: Array<{
    id: string;
    passNumber: string;
    requesterName: string;
    departmentName: string | null;
    expectedReturnTime: string | null;
  }>;
}

function toLatLngRing(poly: GeoJsonPolygon): Array<[number, number]> {
  const ring = poly.coordinates?.[0] ?? [];
  return ring.map(([lng, lat]) => [lat, lng]);
}

export function LiveCrowdMap({
  snapshot,
  onRefresh,
  isAdmin,
}: {
  snapshot: OccupancySnapshot;
  onRefresh: () => void;
  isAdmin: boolean;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<import("leaflet").Map | null>(null);
  const layerGroupRef = React.useRef<import("leaflet").LayerGroup | null>(null);
  const tileRef = React.useRef<import("leaflet").TileLayer | null>(null);
  const leafletRef = React.useRef<typeof import("leaflet") | null>(null);
  const fallbackAttemptedRef = React.useRef(false);

  const [mapReady, setMapReady] = React.useState(false);
  const [tileMode, setTileMode] = React.useState<MapTileMode>(DEFAULT_MAP_TILE_MODE);
  const [tileError, setTileError] = React.useState<string | null>(null);
  const [showZones, setShowZones] = React.useState(true);
  const [showGates, setShowGates] = React.useState(true);
  const [showBoundary, setShowBoundary] = React.useState(true);

  const hasCenter =
    snapshot.settings.campusCenterLat != null &&
    snapshot.settings.campusCenterLng != null;

  React.useEffect(() => {
    if (!hasCenter || !containerRef.current || mapRef.current) return;
    let cancelled = false;

    async function init() {
      const leafletMod = await import("leaflet");
      const L =
        (leafletMod as unknown as { default?: typeof import("leaflet") }).default ??
        leafletMod;
      if (cancelled || !containerRef.current) return;
      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        center: [
          snapshot.settings.campusCenterLat!,
          snapshot.settings.campusCenterLng!,
        ],
        zoom: snapshot.settings.defaultZoom || 16,
      });
      mapRef.current = map;
      layerGroupRef.current = L.layerGroup().addTo(map);
      setMapReady(true);

      setTimeout(() => map.invalidateSize(), 150);
    }

    void init();

    const ro =
      typeof ResizeObserver !== "undefined" && containerRef.current
        ? new ResizeObserver(() => mapRef.current?.invalidateSize())
        : null;
    if (ro && containerRef.current) ro.observe(containerRef.current);

    return () => {
      cancelled = true;
      ro?.disconnect();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
        tileRef.current = null;
        setMapReady(false);
      }
    };
  }, [
    hasCenter,
    snapshot.settings.campusCenterLat,
    snapshot.settings.campusCenterLng,
    snapshot.settings.defaultZoom,
  ]);

  // Esri World Imagery (default) + Street (MapTiler if keyed, else Esri World Street Map)
  React.useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!mapReady || !map || !L) return;

    if (tileRef.current) map.removeLayer(tileRef.current);

    const provider = MAP_TILE_PROVIDERS[tileMode];
    const layer = L.tileLayer(provider.url, {
      attribution: provider.attribution,
      maxZoom: provider.maxZoom,
    });

    layer.on("tileerror", () => {
      setTileError("Map tiles unavailable, switch layer");
      if (!fallbackAttemptedRef.current) {
        fallbackAttemptedRef.current = true;
        setTileMode((prev) => (prev === "satellite" ? "street" : "satellite"));
      }
    });

    layer.on("load", () => {
      if (!fallbackAttemptedRef.current) {
        setTileError(null);
      }
    });

    tileRef.current = layer.addTo(map);
    setTimeout(() => map.invalidateSize(), 100);
  }, [mapReady, tileMode]);

  // Draw polygons (aggregate zone occupancy ONLY — zero individual people/dots)
  React.useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const group = layerGroupRef.current;
    if (!mapReady || !map || !L || !group) return;

    group.clearLayers();
    const esc = (s: string) =>
      s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    for (const f of snapshot.fences) {
      if (f.type === "campus_boundary" && !showBoundary) continue;
      if (f.type === "gate" && !showGates) continue;
      const latlngs = toLatLngRing(f.polygon);
      if (latlngs.length < 3) continue;

      L.polygon(latlngs, {
        color: f.type === "campus_boundary" ? "#4F46E5" : "#0D9488",
        weight: f.type === "campus_boundary" ? 2.5 : 3,
        fillOpacity: f.type === "campus_boundary" ? 0.05 : 0.2,
        dashArray: f.type === "campus_boundary" ? "6 4" : undefined,
      })
        .bindTooltip(
          `${esc(f.name)} (${f.type === "campus_boundary" ? "Boundary" : "Gate"})`
        )
        .addTo(group);
    }

    if (showZones) {
      for (const z of snapshot.zones) {
        const latlngs = toLatLngRing(z.polygon);
        if (latlngs.length < 3) continue;

        const poly = L.polygon(latlngs, {
          color: z.color,
          weight: 2.5,
          fillColor: z.color,
          fillOpacity: 0.3,
        })
          .bindTooltip(
            `<strong>${esc(z.name)}</strong><br/>Headcount: ~${z.count} / ${z.capacity} (${z.pctFull}%)<br/>Status: ${esc(z.label)}`,
            { sticky: true }
          )
          .addTo(group);

        const centerPt = poly.getBounds().getCenter();
        const badgeIcon = L.divIcon({
          className: "zone-crowd-pill",
          html: `<div style="background:${z.color};color:#fff;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:700;white-space:nowrap;border:1.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);">${esc(z.name)}: ${z.count}/${z.capacity} (${z.pctFull}%)</div>`,
          iconSize: [140, 22],
          iconAnchor: [70, 11],
        });
        L.marker(centerPt, { icon: badgeIcon, interactive: false }).addTo(group);
      }
    }
  }, [mapReady, snapshot, showZones, showGates, showBoundary]);

  function handleSwitchLayer() {
    fallbackAttemptedRef.current = false;
    setTileError(null);
    setTileMode((m) => (m === "satellite" ? "street" : "satellite"));
  }

  if (!hasCenter) {
    return (
      <Card>
        <CardContent className="py-14 text-center space-y-3">
          <MapPin className="h-10 w-10 mx-auto text-primary" />
          <h3 className="text-lg font-semibold">Campus coordinates not configured yet</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            The Campus Administrator must set the campus center coordinates and draw the campus boundary, gates, and zones before the live map can render.
          </p>
          {isAdmin && (
            <Button asChild>
              <Link href="/gate-pass/zones">Configure Zones &amp; Map Center</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  const redZones = snapshot.zones.filter((z) => z.level === "red");

  return (
    <div className="space-y-4">
      {redZones.length > 0 && (
        <div className="rounded-2xl border border-red-500/50 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 shrink-0 animate-pulse" />
          <span>
            <strong>Crowded Zone Alert:</strong>{" "}
            {redZones
              .map((z) => `${z.name} (${z.count}/${z.capacity} • ${z.pctFull}%)`)
              .join(", ")}
          </span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <CardTitle>Live Campus Crowd Map</CardTitle>
              <CardDescription>
                Aggregate zone occupancy only (last 5 min). Green &lt;60% • Amber 60–84% • Red ≥85%.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleSwitchLayer}
              >
                <Layers className="h-4 w-4" />
                {tileMode === "satellite" ? "Street" : "Satellite"}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={onRefresh}>
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-3 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showZones}
                  onChange={(e) => setShowZones(e.target.checked)}
                  className="accent-primary"
                />
                Zones ({snapshot.zones.length})
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showGates}
                  onChange={(e) => setShowGates(e.target.checked)}
                  className="accent-primary"
                />
                Gates
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBoundary}
                  onChange={(e) => setShowBoundary(e.target.checked)}
                  className="accent-primary"
                />
                Campus Boundary
              </label>
            </div>

            {tileError && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {tileError}
                </span>
                <button
                  type="button"
                  onClick={handleSwitchLayer}
                  className="font-semibold underline cursor-pointer"
                >
                  Switch to {tileMode === "satellite" ? "Street" : "Satellite"}
                </button>
              </div>
            )}

            <div
              ref={containerRef}
              className="h-[480px] w-full rounded-2xl border border-border overflow-hidden z-0"
            />
          </CardContent>
        </Card>

        <div className="lg:col-span-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Currently Out</p>
                <p className="mt-1 text-2xl font-bold text-blue-600">
                  {snapshot.currentlyOutCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Overdue</p>
                <p className="mt-1 text-2xl font-bold text-red-600">
                  {snapshot.overdueCount}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                Zones Sorted by % Full
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 max-h-60 overflow-y-auto">
              {snapshot.zones.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No zones drawn yet.
                </p>
              ) : (
                snapshot.zones.map((z) => (
                  <div
                    key={z.id}
                    className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold">{z.name}</p>
                      <p className="text-muted-foreground">
                        {z.count} / {z.capacity} ({z.pctFull}%)
                      </p>
                    </div>
                    <StatusBadge
                      status={
                        z.level === "red"
                          ? "CROWDED"
                          : z.level === "amber"
                          ? "MEDIUM"
                          : "NORMAL"
                      }
                      label={z.label}
                    />
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                Overdue Passes ({snapshot.overdueCount})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 max-h-48 overflow-y-auto">
              {snapshot.overduePasses.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No overdue passes right now.
                </p>
              ) : (
                snapshot.overduePasses.map((p) => (
                  <Link
                    key={p.id}
                    href={`/gate-pass/${p.id}`}
                    className="block rounded-xl border border-red-500/40 bg-red-500/5 px-3 py-2 text-xs hover:bg-red-500/10"
                  >
                    <p className="font-semibold text-red-700 dark:text-red-300">
                      {p.requesterName} ({p.passNumber})
                    </p>
                    <p className="text-muted-foreground">
                      {p.departmentName || "No dept"} • Due{" "}
                      {p.expectedReturnTime
                        ? new Date(p.expectedReturnTime).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"}
                    </p>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
