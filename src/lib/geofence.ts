import crypto from "node:crypto";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point, polygon as turfPolygon } from "@turf/helpers";
import type { GeoJsonPolygon } from "@/db/schema";

export function isPointInGeoJsonPolygon(
  lat: number,
  lng: number,
  poly: GeoJsonPolygon | null | undefined
): boolean {
  if (!poly || poly.type !== "Polygon" || !Array.isArray(poly.coordinates) || !poly.coordinates[0]) {
    return false;
  }
  const ring = poly.coordinates[0];
  if (ring.length < 4) return false;
  try {
    // Ensure closed ring
    const closedRing =
      ring[0][0] === ring[ring.length - 1][0] &&
      ring[0][1] === ring[ring.length - 1][1]
        ? ring
        : [...ring, ring[0]];
    const pt = point([lng, lat]);
    const polyFeature = turfPolygon([closedRing]);
    return booleanPointInPolygon(pt, polyFeature);
  } catch {
    return false;
  }
}

export function isPointInsideAnyFence(
  lat: number,
  lng: number,
  fences: Array<{ polygon: GeoJsonPolygon; isActive: boolean }>
): boolean {
  return fences.some((f) => f.isActive && isPointInGeoJsonPolygon(lat, lng, f.polygon));
}

export function findZoneForPoint<
  T extends { id: string; name: string; polygon: GeoJsonPolygon; isActive: boolean }
>(lat: number, lng: number, zones: T[]): T | null {
  for (const z of zones) {
    if (!z.isActive) continue;
    if (isPointInGeoJsonPolygon(lat, lng, z.polygon)) {
      return z;
    }
  }
  return null;
}

export function hashUserId(userId: string): string {
  const secret = process.env.BETTER_AUTH_SECRET || "campusone-ping-salt";
  return crypto
    .createHmac("sha256", secret)
    .update(userId)
    .digest("hex");
}

export function getZoneCrowdStatus(
  count: number,
  capacity: number,
  amberThresholdPct = 60,
  redThresholdPct = 85
): {
  pctFull: number;
  level: "green" | "amber" | "red";
  label: "Normal" | "Medium" | "Crowded";
  color: string;
} {
  const cap = Math.max(1, capacity);
  const pctFull = Math.round((count / cap) * 100);
  if (pctFull >= redThresholdPct) {
    return { pctFull, level: "red", label: "Crowded", color: "#ef4444" };
  }
  if (pctFull >= amberThresholdPct) {
    return { pctFull, level: "amber", label: "Medium", color: "#f59e0b" };
  }
  return { pctFull, level: "green", label: "Normal", color: "#10b981" };
}
