"use client";

import * as React from "react";
import { toast } from "sonner";
import { Camera, ImagePlus, Trash2, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result));
      img.onload = () => {
        const maxDim = 1024;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function PhotoUploader({
  photos,
  onChange,
  maxPhotos = 6,
  label = "Attach Photos",
}: {
  photos: string[];
  onChange: (next: string[]) => void;
  maxPhotos?: number;
  label?: string;
}) {
  const galleryInputRef = React.useRef<HTMLInputElement | null>(null);
  const cameraFallbackRef = React.useRef<HTMLInputElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);

  const stopCameraStream = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => stopCameraStream();
  }, [stopCameraStream]);

  async function openCameraModal() {
    if (photos.length >= maxPhotos) {
      toast.error(`Maximum ${maxPhotos} photos allowed`);
      return;
    }
    setCameraError(null);
    setCameraOpen(true);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Direct camera streaming is unavailable in this browser. Use device capture below."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError(
        "Could not access camera directly (permission denied or no webcam found). Use the capture file input below."
      );
    }
  }

  function closeCameraModal() {
    stopCameraStream();
    setCameraOpen(false);
  }

  async function uploadDataUrl(dataUrl: string): Promise<string> {
    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl, folder: "complaints" }),
      });
      if (res.ok) {
        const j = (await res.json()) as { url?: string };
        if (j.url) return j.url;
      }
    } catch {
      // keep inline fallback cleanly
    }
    return dataUrl;
  }

  async function captureSnapshot() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      toast.error("Camera preview is not ready yet");
      return;
    }
    const maxDim = 1024;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
    const storedUrl = await uploadDataUrl(dataUrl);
    onChange([...photos, storedUrl].slice(0, maxPhotos));
    toast.success("Photo captured");
    closeCameraModal();
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = maxPhotos - photos.length;
    if (remaining <= 0) {
      toast.error(`Maximum ${maxPhotos} photos allowed`);
      return;
    }
    const chosen = Array.from(files).slice(0, remaining);
    const encoded: string[] = [];
    for (const file of chosen) {
      if (!file.type.startsWith("image/")) {
        toast.error(`Skipped non-image file: ${file.name}`);
        continue;
      }
      try {
        const compressed = await compressImageFile(file);
        encoded.push(await uploadDataUrl(compressed));
      } catch {
        toast.error(`Could not read ${file.name}`);
      }
    }
    if (encoded.length > 0) {
      onChange([...photos, ...encoded].slice(0, maxPhotos));
    }
  }

  function removeAt(idx: number) {
    onChange(photos.filter((_, i) => i !== idx));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          {label} ({photos.length}/{maxPhotos})
        </span>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openCameraModal}
            disabled={photos.length >= maxPhotos}
          >
            <Camera className="h-4 w-4" />
            Take photo
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => galleryInputRef.current?.click()}
            disabled={photos.length >= maxPhotos}
          >
            <ImagePlus className="h-4 w-4" />
            Choose from files/gallery
          </Button>
        </div>
      </div>

      {/* Hidden inputs */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraFallbackRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
          closeCameraModal();
        }}
      />

      {photos.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
          {photos.map((src, i) => (
            <div
              key={`${i}-${src.slice(0, 24)}`}
              className="group relative aspect-square overflow-hidden rounded-xl border border-border bg-muted/30"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`Attachment ${i + 1}`}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                aria-label={`Remove photo ${i + 1}`}
                onClick={() => removeAt(i)}
                className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white hover:bg-red-600 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={cameraOpen}
        onOpenChange={(open) => {
          if (!open) closeCameraModal();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Take Photo with Camera</DialogTitle>
            <DialogDescription>
              Capture an image directly from your device camera.
            </DialogDescription>
          </DialogHeader>
          {cameraError ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-center space-y-3">
              <VideoOff className="h-8 w-8 text-amber-600 mx-auto" />
              <p className="text-xs text-muted-foreground">{cameraError}</p>
              <Button
                type="button"
                size="sm"
                onClick={() => cameraFallbackRef.current?.click()}
              >
                <Camera className="h-4 w-4" />
                Open Native Camera / File Capture
              </Button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-black aspect-video">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={closeCameraModal}>
              Cancel
            </Button>
            {!cameraError && (
              <Button type="button" onClick={captureSnapshot}>
                <Camera className="h-4 w-4" />
                Capture Photo
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
