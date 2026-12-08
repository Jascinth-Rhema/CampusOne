"use client";

import * as React from "react";
import { Camera, QrCode, AlertCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

export function QrScannerDialog({
  open,
  onOpenChange,
  title = "Scan QR Code",
  description = "Point the camera at the QR code or enter the code manually below.",
  placeholder = "Enter code or roll number (e.g. 22CS001)",
  onScan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  placeholder?: string;
  onScan: (value: string) => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [detectorSupported, setDetectorSupported] = React.useState(true);
  const [manualCode, setManualCode] = React.useState("");

  React.useEffect(() => {
    if (!open) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      queueMicrotask(() => setCameraError(null));
      return;
    }

    let cancelled = false;
    let rafId = 0;

    async function startCamera() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraError("Camera access is not available in this browser context.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: {
              formats: string[];
            }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;

        if (!BarcodeDetectorCtor) {
          setDetectorSupported(false);
          return;
        }

        const detector = new BarcodeDetectorCtor({
          formats: ["qr_code", "code_128", "code_39"],
        });

        const tick = async () => {
          if (cancelled) return;
          if (
            videoRef.current &&
            videoRef.current.readyState >= 2 &&
            videoRef.current.videoWidth > 0
          ) {
            try {
              const codes = await detector.detect(videoRef.current);
              const hit = codes.find((c) => Boolean(c.rawValue?.trim()));
              if (hit?.rawValue) {
                onScan(hit.rawValue.trim());
                onOpenChange(false);
                return;
              }
            } catch {
              // ignore transient detect error
            }
          }
          rafId = window.setTimeout(() => {
            if (!cancelled) void tick();
          }, 300);
        };
        void tick();
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? `Camera unavailable (${err.message}). Use manual code input below.`
            : "Camera unavailable. Use manual code input below."
        );
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId) window.clearTimeout(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, onScan, onOpenChange]);

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onScan(cleaned);
    setManualCode("");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-xl border border-border bg-slate-950 aspect-video flex items-center justify-center">
            {cameraError ? (
              <div className="p-4 text-center text-xs text-slate-300 space-y-2">
                <AlertCircle className="h-7 w-7 mx-auto text-amber-400" />
                <p>{cameraError}</p>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-36 w-36 rounded-2xl border-2 border-[#E3C04A]/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
                </div>
                {!detectorSupported && (
                  <div className="absolute bottom-2 left-2 right-2 rounded-lg bg-black/75 px-3 py-1.5 text-[11px] text-amber-200 flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Auto QR decoding requires Chromium BarcodeDetector; type the code below if needed.
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <Label htmlFor="manual-qr-input">Manual code / QR fallback</Label>
            <div className="flex gap-2">
              <Input
                id="manual-qr-input"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={placeholder}
              />
              <Button type="submit">Apply</Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
