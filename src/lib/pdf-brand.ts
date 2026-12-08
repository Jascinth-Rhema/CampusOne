"use client";

import type jsPDF from "jspdf";

let cachedLogoDataUrl: string | null = null;

export async function loadHorizontalLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/logo-horizontal.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

export async function addCampusOnePdfHeader(
  doc: jsPDF,
  reportTitle: string,
  subtitle?: string
): Promise<number> {
  const logo = await loadHorizontalLogoDataUrl();
  if (logo) {
    try {
      doc.addImage(logo, "PNG", 14, 8, 46, 9.2);
    } catch {
      // ignore image fallback
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(122, 31, 61);
  doc.text(`CampusOne — ${reportTitle}`, logo ? 64 : 14, 14.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(91, 82, 86);
  doc.text(
    subtitle || "SDNB Vaishnav College for Women",
    logo ? 64 : 14,
    20
  );
  return 26;
}
