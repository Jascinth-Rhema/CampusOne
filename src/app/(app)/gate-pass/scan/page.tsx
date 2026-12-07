"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  ScanLine,
  LogOut as ExitIcon,
  LogIn as ReturnIcon,
  ShieldAlert,
  CheckCircle2,
  XOctagon,
  WifiOff,
  RefreshCw,
  MapPin,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GatePassNav } from "@/components/gate-pass/gate-pass-nav";
import type { UserRole } from "@/db/schema";

interface ScanPassSummary {
  id: string;
  passNumber: string;
  requesterName: string;
  requesterEmail: string;
  requesterPhoto: string | null;
  rollNumber: string | null;
  departmentName: string | null;
  passType: string;
  status: string;
  expectedReturnTime: string | null;
  actualOutTime: string | null;
}

interface OfflineQueuedScan {
  id: string;
  token: string;
  direction: "out" | "in";
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  queuedAt: string;
}

const OFFLINE_KEY = "campusone_offline_gate_scans";

function playTone(ok: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? "sine" : "sawtooth";
    osc.frequency.setValueAtTime(ok ? 880 : 220, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.16 : 0.3));
  } catch {
    // ignore audio block
  }
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate(ok ? [80] : [120, 60, 120]);
  }
}

export default function SecurityGateScannerPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [direction, setDirection] = React.useState<"out" | "in">("out");
  const [manualInput, setManualInput] = React.useState("");
  const [cameraActive, setCameraActive] = React.useState(false);

  const [lat, setLat] = React.useState<number | null>(null);
  const [lng, setLng] = React.useState<number | null>(null);
  const [accuracy, setAccuracy] = React.useState<number | null>(null);

  const [scanResult, setScanResult] = React.useState<{
    ok: boolean;
    message: string;
    pass?: ScanPassSummary;
  } | null>(null);
  const [scanning, setScanning] = React.useState(false);

  // Manual override dialog
  const [overrideOpen, setOverrideOpen] = React.useState(false);
  const [overrideToken, setOverrideToken] = React.useState("");
  const [overrideReason, setOverrideReason] = React.useState("");

  // Offline queue
  const [offlineQueue, setOfflineQueue] = React.useState<OfflineQueuedScan[]>([]);
  const [isOnline, setIsOnline] = React.useState(true);

  // Out & Overdue lists
  const [outPasses, setOutPasses] = React.useState<ScanPassSummary[]>([]);
  const [overduePasses, setOverduePasses] = React.useState<ScanPassSummary[]>([]);

  const scannerInstanceRef = React.useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);

  const loadLists = React.useCallback(async () => {
    const [outRes, ovRes] = await Promise.all([
      fetch("/api/gate-passes/out", { cache: "no-store" }),
      fetch("/api/gate-passes/overdue", { cache: "no-store" }),
    ]);
    if (outRes.ok) setOutPasses((await outRes.json()).passes ?? []);
    if (ovRes.ok) setOverduePasses((await ovRes.json()).passes ?? []);
  }, []);

  React.useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((m) => {
        if (m?.user?.role) setRole(m.user.role);
      });
    const initTimer = setTimeout(() => {
      void loadLists();
      try {
        const saved = JSON.parse(localStorage.getItem(OFFLINE_KEY) || "[]");
        if (Array.isArray(saved)) setOfflineQueue(saved);
      } catch {
        // ignore
      }
      setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    }, 0);
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener("online", onUp);
    window.addEventListener("offline", onDown);
    return () => {
      clearTimeout(initTimer);
      window.removeEventListener("online", onUp);
      window.removeEventListener("offline", onDown);
    };
  }, [loadLists]);

  const refreshGps = React.useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        setAccuracy(Math.round(pos.coords.accuracy));
      },
      () => {},
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  React.useEffect(() => {
    refreshGps();
  }, [refreshGps]);

  const submitScan = React.useCallback(
    async (
      tokenValue: string,
      opts?: { manualOverride?: boolean; overrideReason?: string; dir?: "out" | "in" }
    ) => {
      const dir = opts?.dir ?? direction;
      if (!tokenValue.trim()) {
        toast.error("Scan or enter a QR token / pass number");
        return;
      }

      // Offline safeguard: never allow exit when unverified offline; queue scan locally
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const nextItem: OfflineQueuedScan = {
          id: crypto.randomUUID(),
          token: tokenValue.trim(),
          direction: dir,
          lat,
          lng,
          accuracy,
          queuedAt: new Date().toISOString(),
        };
        const nextQueue = [...offlineQueue, nextItem];
        setOfflineQueue(nextQueue);
        localStorage.setItem(OFFLINE_KEY, JSON.stringify(nextQueue));
        playTone(false);
        setScanResult({
          ok: false,
          message:
            "Scanner offline — exit refused because pass status cannot be verified. Scan queued for sync.",
        });
        return;
      }

      setScanning(true);
      try {
        const res = await fetch("/api/gate-scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: tokenValue.trim(),
            direction: dir,
            lat,
            lng,
            accuracy,
            manualOverride: opts?.manualOverride ?? false,
            overrideReason: opts?.overrideReason ?? "",
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          playTone(false);
          setScanResult({
            ok: false,
            message: json.error || "Scan rejected",
            pass: json.pass,
          });
          return;
        }
        playTone(true);
        setScanResult({
          ok: true,
          message:
            dir === "out"
              ? `EXIT ALLOWED — ${json.pass.passNumber}`
              : `RETURN RECORDED — ${json.pass.passNumber}`,
          pass: json.pass,
        });
        setManualInput("");
        await loadLists();
      } catch {
        playTone(false);
        setScanResult({
          ok: false,
          message: "Network failure — cannot verify pass status. Exit refused.",
        });
      } finally {
        setScanning(false);
      }
    },
    [direction, lat, lng, accuracy, offlineQueue, loadLists]
  );

  // Start/stop html5-qrcode camera scanner
  React.useEffect(() => {
    if (!cameraActive) {
      if (scannerInstanceRef.current) {
        scannerInstanceRef.current
          .stop()
          .then(() => scannerInstanceRef.current?.clear())
          .catch(() => {});
        scannerInstanceRef.current = null;
      }
      return;
    }

    let cancelled = false;
    async function startHtml5Qr() {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (cancelled) return;
      const qr = new Html5Qrcode("gate-qr-reader");
      scannerInstanceRef.current = qr;
      try {
        await qr.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decodedText) => {
            setCameraActive(false);
            void submitScan(decodedText);
          },
          () => {}
        );
      } catch (err) {
        toast.error(
          err instanceof Error
            ? `Camera error: ${err.message}`
            : "Could not start camera"
        );
        setCameraActive(false);
      }
    }

    void startHtml5Qr();
    return () => {
      cancelled = true;
      if (scannerInstanceRef.current) {
        scannerInstanceRef.current
          .stop()
          .then(() => scannerInstanceRef.current?.clear())
          .catch(() => {});
        scannerInstanceRef.current = null;
      }
    };
  }, [cameraActive, submitScan]);

  async function syncOfflineQueue() {
    if (offlineQueue.length === 0) return;
    const remaining: OfflineQueuedScan[] = [];
    let synced = 0;
    for (const q of offlineQueue) {
      try {
        const res = await fetch("/api/gate-scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: q.token,
            direction: q.direction,
            lat: q.lat,
            lng: q.lng,
            accuracy: q.accuracy,
          }),
        });
        if (res.ok || res.status === 400 || res.status === 409) synced++;
        else remaining.push(q);
      } catch {
        remaining.push(q);
      }
    }
    setOfflineQueue(remaining);
    localStorage.setItem(OFFLINE_KEY, JSON.stringify(remaining));
    toast.info(`Processed ${synced} queued scan(s); ${remaining.length} remaining.`);
    await loadLists();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ScanLine className="h-6 w-6 text-primary" />
            Security Gate Scanner
          </h1>
          <p className="text-sm text-muted-foreground">
            Verify rotating gate QR codes inside an active gate geo-fence.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={refreshGps}>
            <MapPin className="h-4 w-4" />
            {lat != null ? `GPS ±${accuracy}m` : "Acquire GPS"}
          </Button>
          {offlineQueue.length > 0 && (
            <Button type="button" size="sm" onClick={syncOfflineQueue}>
              <RefreshCw className="h-4 w-4" />
              Sync Offline ({offlineQueue.length})
            </Button>
          )}
        </div>
      </div>

      <GatePassNav role={role} />

      {!isOnline && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <WifiOff className="h-4 w-4" />
          Offline mode detected — exits are refused until connectivity returns.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Scanner Panel */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Gate QR Verification</CardTitle>
            <CardDescription>
              Choose direction, open camera or paste rotating QR token.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={direction === "out" ? "default" : "outline"}
                onClick={() => setDirection("out")}
                className="h-12"
              >
                <ExitIcon className="h-4 w-4" />
                Allow Exit (OUT)
              </Button>
              <Button
                type="button"
                variant={direction === "in" ? "default" : "outline"}
                onClick={() => setDirection("in")}
                className="h-12"
              >
                <ReturnIcon className="h-4 w-4" />
                Mark Returned (IN)
              </Button>
            </div>

            <div className="space-y-2">
              <div
                id="gate-qr-reader"
                className="w-full rounded-2xl overflow-hidden bg-slate-950 min-h-[220px]"
              />
              <Button
                type="button"
                variant={cameraActive ? "destructive" : "secondary"}
                className="w-full"
                onClick={() => setCameraActive((c) => !c)}
              >
                {cameraActive ? "Stop Camera Scanner" : "Open Mobile Camera Scanner"}
              </Button>
            </div>

            <div className="space-y-2 pt-2 border-t border-border">
              <Label>Rotating QR Payload or Pass Number</Label>
              <div className="flex gap-2">
                <Input
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="GPQR.<id>.<slot>.<sig> or GP-2026-..."
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  disabled={scanning}
                  onClick={() => submitScan(manualInput)}
                >
                  Verify
                </Button>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full text-amber-700 dark:text-amber-300"
                onClick={() => {
                  setOverrideToken(manualInput);
                  setOverrideReason("");
                  setOverrideOpen(true);
                }}
              >
                <ShieldAlert className="h-4 w-4" />
                Manual Override (Requires Reason — Flagged to Admin)
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Big Green / Red Result Card */}
        <div className="lg:col-span-6 space-y-6">
          {scanResult && (
            <Card
              className={
                scanResult.ok
                  ? "border-emerald-500 bg-emerald-500/10"
                  : "border-red-500 bg-red-500/10"
              }
            >
              <CardContent className="p-6 space-y-4">
                <div className="flex items-center gap-3">
                  {scanResult.ok ? (
                    <CheckCircle2 className="h-10 w-10 text-emerald-600 shrink-0" />
                  ) : (
                    <XOctagon className="h-10 w-10 text-red-600 shrink-0" />
                  )}
                  <div>
                    <p
                      className={`text-lg font-bold ${
                        scanResult.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"
                      }`}
                    >
                      {scanResult.ok ? "SCAN ALLOWED" : "SCAN REJECTED"}
                    </p>
                    <p className="text-sm font-medium">{scanResult.message}</p>
                  </div>
                </div>

                {scanResult.pass && (
                  <div className="flex items-center gap-3 rounded-xl bg-background/80 p-3 border border-border">
                    <div className="h-12 w-12 rounded-xl campus-gradient text-white font-bold flex items-center justify-center shrink-0 overflow-hidden">
                      {scanResult.pass.requesterPhoto ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={scanResult.pass.requesterPhoto}
                          alt={scanResult.pass.requesterName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        scanResult.pass.requesterName.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="text-xs space-y-0.5">
                      <p className="font-bold text-sm">
                        {scanResult.pass.requesterName}
                      </p>
                      <p className="text-muted-foreground">
                        {scanResult.pass.rollNumber || scanResult.pass.requesterEmail} •{" "}
                        {scanResult.pass.departmentName || "Campus"}
                      </p>
                      <p className="font-mono text-primary">
                        {scanResult.pass.passNumber}
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Currently Out & Overdue Lists */}
          <Card>
            <CardContent className="p-4">
              <Tabs defaultValue="out">
                <TabsList className="w-full">
                  <TabsTrigger value="out" className="flex-1">
                    Currently Out ({outPasses.length})
                  </TabsTrigger>
                  <TabsTrigger value="overdue" className="flex-1">
                    Overdue ({overduePasses.length})
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="out" className="space-y-2 max-h-72 overflow-y-auto">
                  {outPasses.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-6">
                      Nobody is currently outside on a gate pass.
                    </p>
                  ) : (
                    outPasses.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold">
                            {p.requesterName} ({p.passNumber})
                          </p>
                          <p className="text-muted-foreground">
                            {p.departmentName || "—"} • Out at{" "}
                            {p.actualOutTime
                              ? new Date(p.actualOutTime).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </p>
                        </div>
                        <StatusBadge
                          status={p.status === "overdue" ? "OVERDUE" : "OUT"}
                          label={p.status === "overdue" ? "Overdue" : "Out"}
                        />
                      </div>
                    ))
                  )}
                </TabsContent>
                <TabsContent value="overdue" className="space-y-2 max-h-72 overflow-y-auto">
                  {overduePasses.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-6">
                      No overdue passes right now.
                    </p>
                  ) : (
                    overduePasses.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border border-red-500/40 bg-red-500/5 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-red-700 dark:text-red-300">
                            {p.requesterName} ({p.passNumber})
                          </p>
                          <p className="text-muted-foreground">
                            Due:{" "}
                            {p.expectedReturnTime
                              ? new Date(p.expectedReturnTime).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </p>
                        </div>
                        <StatusBadge status="OVERDUE" className="animate-pulse" />
                      </div>
                    ))
                  )}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={overrideOpen} onOpenChange={setOverrideOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Security Manual Override</DialogTitle>
            <DialogDescription>
              Use only when GPS or QR scanning fails at the gate. Every manual override requires a reason and flags Campus Admin.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Pass Number or QR Token</Label>
              <Input
                value={overrideToken}
                onChange={(e) => setOverrideToken(e.target.value)}
                placeholder="e.g. GP-2026-00001A"
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label>Override Reason (Required)</Label>
              <Textarea
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Device GPS signal blocked under gate shed; verified student ID card physically."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOverrideOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!overrideToken.trim() || !overrideReason.trim()}
              onClick={() => {
                setOverrideOpen(false);
                void submitScan(overrideToken, {
                  manualOverride: true,
                  overrideReason,
                });
              }}
            >
              Execute Override ({direction.toUpperCase()})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
