"use client";

import * as React from "react";
import "leaflet/dist/leaflet.css";
import {
  Undo2,
  Trash2,
  Check,
  Layers,
  MousePointerClick,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_MAP_TILE_MODE,
  MAP_TILE_PROVIDERS,
  type MapTileMode,
} from "@/lib/map-tiles";
import type { GeoJsonPolygon } from "@/db/schema";

interface ExistingShape {
  id: string;
  name: string;
  kind: "campus_boundary" | "gate" | "zone";
  polygon: GeoJsonPolygon;
}

type LatLngPoint = [number, number];

export function ZonePolygonEditor({
  centerLat,
  centerLng,
  zoom,
  shapes,
  onPolygonDrawn,
  onMapCenterChanged,
}: {
  centerLat: number;
  centerLng: number;
  zoom: number;
  shapes: ExistingShape[];
  onPolygonDrawn: (polygon: GeoJsonPolygon) => void;
  onMapCenterChanged?: (lat: number, lng: number, z: number) => void;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<import("leaflet").Map | null>(null);
  const shapesLayerRef = React.useRef<import("leaflet").LayerGroup | null>(null);
  const draftLayerRef = React.useRef<import("leaflet").LayerGroup | null>(null);
  const tileRef = React.useRef<import("leaflet").TileLayer | null>(null);
  const leafletRef = React.useRef<typeof import("leaflet") | null>(null);
  const fallbackAttemptedRef = React.useRef(false);

  const [ready, setReady] = React.useState(false);
  const [tileMode, setTileMode] = React.useState<MapTileMode>(DEFAULT_MAP_TILE_MODE);
  const [tileError, setTileError] = React.useState<string | null>(null);
  const [points, setPoints] = React.useState<LatLngPoint[]>([]);

  const onCenterRef = React.useRef(onMapCenterChanged);
  React.useEffect(() => {
    onCenterRef.current = onMapCenterChanged;
  }, [onMapCenterChanged]);

  React.useEffect(() => {
    let cancelled = false;
    async function init() {
      if (!containerRef.current || mapRef.current) return;
      const leafletMod = await import("leaflet");
      const L =
        (leafletMod as unknown as { default?: typeof import("leaflet") }).default ??
        leafletMod;
      if (cancelled || !containerRef.current) return;

      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        center: [centerLat, centerLng],
        zoom,
      });
      mapRef.current = map;
      shapesLayerRef.current = L.layerGroup().addTo(map);
      draftLayerRef.current = L.layerGroup().addTo(map);

      map.on("click", (e: import("leaflet").LeafletMouseEvent) => {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        setPoints((prev) => [...prev, [lat, lng]]);
      });

      map.on("moveend", () => {
        if (!onCenterRef.current) return;
        const c = map.getCenter();
        onCenterRef.current(
          Number(c.lat.toFixed(6)),
          Number(c.lng.toFixed(6)),
          map.getZoom()
        );
      });

      setReady(true);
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
        shapesLayerRef.current = null;
        draftLayerRef.current = null;
        tileRef.current = null;
        setReady(false);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!ready || !map || !L) return;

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
  }, [ready, tileMode]);

  React.useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const group = shapesLayerRef.current;
    if (!ready || !map || !L || !group) return;

    group.clearLayers();
    for (const s of shapes) {
      const ring = s.polygon.coordinates?.[0] ?? [];
      if (ring.length < 3) continue;
      const latlngs = ring.map(([lng, lat]) => [lat, lng] as LatLngPoint);
      const color =
        s.kind === "campus_boundary"
          ? "#4F46E5"
          : s.kind === "gate"
          ? "#0D9488"
          : "#F59E0B";
      L.polygon(latlngs, {
        color,
        weight: 2.5,
        fillColor: color,
        fillOpacity: s.kind === "campus_boundary" ? 0.08 : 0.22,
        dashArray: s.kind === "campus_boundary" ? "6 4" : undefined,
      })
        .bindTooltip(`${s.name} (${s.kind.replace("_", " ")})`)
        .addTo(group);
    }
  }, [ready, shapes]);

  React.useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const draft = draftLayerRef.current;
    if (!ready || !map || !L || !draft) return;

    draft.clearLayers();

    if (points.length >= 3) {
      L.polygon(points, {
        color: "#4F46E5",
        weight: 2.5,
        fillColor: "#4F46E5",
        fillOpacity: 0.22,
      }).addTo(draft);
    } else if (points.length === 2) {
      L.polyline(points, {
        color: "#4F46E5",
        weight: 2.5,
        dashArray: "5 4",
      }).addTo(draft);
    }

    points.forEach((pt, idx) => {
      const handleIcon = L.divIcon({
        className: "campus-vertex-handle",
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#4F46E5;color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 5px rgba(0,0,0,0.35);cursor:grab;">${idx + 1}</div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      const marker = L.marker(pt, {
        draggable: true,
        icon: handleIcon,
      }).addTo(draft);

      marker.on("dragend", () => {
        const nextPos = marker.getLatLng();
        const nextLat = Number(nextPos.lat.toFixed(6));
        const nextLng = Number(nextPos.lng.toFixed(6));
        setPoints((prev) =>
          prev.map((existing, i) => (i === idx ? [nextLat, nextLng] : existing))
        );
      });
    });
  }, [ready, points]);

  function handleSaveZone() {
    if (points.length < 3) return;
    const ring = points.map(([lat, lng]) => [lng, lat]);
    ring.push([...ring[0]]);
    const geoJson: GeoJsonPolygon = {
      type: "Polygon",
      coordinates: [ring],
    };
    onPolygonDrawn(geoJson);
    setPoints([]);
  }

  function handleSwitchLayer() {
    fallbackAttemptedRef.current = false;
    setTileError(null);
    setTileMode((m) => (m === "satellite" ? "street" : "satellite"));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-2.5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <MousePointerClick className="h-4 w-4 text-primary shrink-0" />
          <span>
            Click map to add points ({points.length} added{points.length >= 3 ? " — drag markers to adjust" : " — need at least 3"})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleSwitchLayer}
          >
            <Layers className="h-3.5 w-3.5" />
            {tileMode === "satellite" ? "Street" : "Satellite"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={points.length === 0}
            onClick={() => setPoints((prev) => prev.slice(0, -1))}
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo last point
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={points.length === 0}
            onClick={() => setPoints([])}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={points.length < 3}
            onClick={handleSaveZone}
          >
            <Check className="h-3.5 w-3.5" />
            Save zone
          </Button>
        </div>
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
        className="h-[440px] w-full rounded-2xl border border-border overflow-hidden z-0 cursor-crosshair"
      />
    </div>
  );
}
