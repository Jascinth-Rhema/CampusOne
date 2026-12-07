"use client";

import * as React from "react";
import QRCode from "qrcode";
import { Download } from "lucide-react";
import { Button } from "./button";

export function QrCodeDisplay({
  value,
  size = 180,
  label,
  downloadName,
}: {
  value: string;
  size?: number;
  label?: string;
  downloadName?: string;
}) {
  const [dataUrl, setDataUrl] = React.useState<string>("");

  React.useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="animate-pulse rounded-xl bg-muted"
      />
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="rounded-2xl border border-border bg-white p-2.5 shadow-xs">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={dataUrl}
          alt={label ?? "QR Code"}
          width={size}
          height={size}
          className="rounded-lg"
        />
      </div>
      {label && <p className="text-xs text-muted-foreground">{label}</p>}
      {downloadName && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const a = document.createElement("a");
            a.href = dataUrl;
            a.download = `${downloadName}.png`;
            a.click();
          }}
        >
          <Download className="h-3.5 w-3.5" />
          Download QR
        </Button>
      )}
    </div>
  );
}
