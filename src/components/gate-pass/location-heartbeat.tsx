"use client";

import * as React from "react";

export function LocationHeartbeat({ enabled }: { enabled: boolean }) {
  React.useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || !navigator.geolocation) {
      return;
    }

    const sendPing = () => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            await fetch("/api/location-ping", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
              }),
            });
          } catch {
            // ignore transient network errors
          }
        },
        () => {
          // ignore denied/unavailable GPS in background
        },
        { enableHighAccuracy: true, maximumAge: 30_000, timeout: 10_000 }
      );
    };

    sendPing();
    const timer = setInterval(sendPing, 60_000);
    return () => clearInterval(timer);
  }, [enabled]);

  return null;
}
