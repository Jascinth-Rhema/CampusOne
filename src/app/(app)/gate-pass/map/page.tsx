"use client";

import * as React from "react";
import { toast } from "sonner";
import { Map as MapIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { GatePassNav } from "@/components/gate-pass/gate-pass-nav";
import {
  LiveCrowdMap,
  type OccupancySnapshot,
} from "@/components/gate-pass/live-crowd-map";
import type { UserRole } from "@/db/schema";

function playRedAlertBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // ignore
  }
}

export default function LiveCrowdMapPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [snapshot, setSnapshot] = React.useState<OccupancySnapshot | null>(null);
  const [loading, setLoading] = React.useState(true);
  const prevRedIdsRef = React.useRef<Set<string>>(new Set());

  const processSnapshot = React.useCallback((snap: OccupancySnapshot) => {
    setSnapshot(snap);
    setLoading(false);

    const nextRedIds = new Set(
      snap.zones.filter((z) => z.level === "red").map((z) => z.id)
    );
    const newlyRed = snap.zones.filter(
      (z) => z.level === "red" && !prevRedIdsRef.current.has(z.id)
    );
    if (newlyRed.length > 0) {
      playRedAlertBeep();
      toast.error(
        `Crowded zone alert: ${newlyRed
          .map((z) => `${z.name} (${z.pctFull}%)`)
          .join(", ")}`
      );
    }
    prevRedIdsRef.current = nextRedIds;
  }, []);

  const fetchSnapshot = React.useCallback(async () => {
    try {
      const res = await fetch("/api/zones/occupancy", { cache: "no-store" });
      if (res.ok) {
        const snap = (await res.json()) as OccupancySnapshot;
        processSnapshot(snap);
      }
    } finally {
      setLoading(false);
    }
  }, [processSnapshot]);

  React.useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((m) => {
        if (m?.user?.role) setRole(m.user.role);
      });
    void fetchSnapshot();

    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined") {
      es = new EventSource("/api/zones/occupancy?stream=1");
      es.addEventListener("zones:occupancy", (evt) => {
        try {
          const snap = JSON.parse((evt as MessageEvent).data) as OccupancySnapshot;
          processSnapshot(snap);
        } catch {
          // ignore
        }
      });
    }

    // Fallback poll every 20 seconds
    const poll = setInterval(() => {
      void fetchSnapshot();
    }, 20_000);

    return () => {
      es?.close();
      clearInterval(poll);
    };
  }, [fetchSnapshot, processSnapshot]);

  const isAdmin = role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <MapIcon className="h-6 w-6 text-primary" />
          Live Campus Crowd Map
        </h1>
        <p className="text-sm text-muted-foreground">
          Real-time aggregate zone occupancy (no individual locations exposed). Automatically refreshes live.
        </p>
      </div>

      <GatePassNav role={role} />

      {loading || !snapshot ? (
        <Skeleton className="h-[520px] rounded-2xl" />
      ) : (
        <LiveCrowdMap
          snapshot={snapshot}
          onRefresh={() => void fetchSnapshot()}
          isAdmin={isAdmin}
        />
      )}
    </div>
  );
}
