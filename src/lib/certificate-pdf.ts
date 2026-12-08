"use client";

import jsPDF from "jspdf";
import QRCode from "qrcode";
import type { CertificateTemplateConfig } from "@/db/schema";
import { loadHorizontalLogoDataUrl } from "@/lib/pdf-brand";

export interface CertificateRenderInput {
  certificateCode: string;
  participantName: string;
  rollNumber: string;
  department: string;
  eventTitle: string;
  eventDate: string;
  template: CertificateTemplateConfig;
  verifyBaseUrl: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [122, 31, 61];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export async function renderCertificatePdfBlob(
  input: CertificateRenderInput
): Promise<Blob> {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const W = doc.internal.pageSize.getWidth(); // 297
  const H = doc.internal.pageSize.getHeight(); // 210
  const [r, g, b] = hexToRgb(input.template.themeColor || "#7A1F3D");

  // Outer frame & warm cream parchment background
  doc.setFillColor(250, 247, 245);
  doc.rect(0, 0, W, H, "F");

  doc.setDrawColor(r, g, b);
  doc.setLineWidth(2.4);
  doc.rect(10, 10, W - 20, H - 20);

  doc.setDrawColor(201, 162, 39);
  doc.setLineWidth(0.7);
  doc.rect(14, 14, W - 28, H - 28);

  // Header brand / logo image & text
  const logoData = await loadHorizontalLogoDataUrl();
  if (logoData) {
    try {
      doc.addImage(logoData, "PNG", W / 2 - 26, 17, 52, 10.4);
    } catch {
      // fallback cleanly to text
    }
  }
  doc.setTextColor(r, g, b);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(
    (input.template.logoText || "CampusOne").toUpperCase(),
    W / 2,
    logoData ? 33 : 28,
    { align: "center" }
  );

  // Certificate Title
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(28);
  doc.text(
    input.template.title || "Certificate of Participation",
    W / 2,
    46,
    { align: "center" }
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(13);
  doc.setTextColor(71, 85, 105);
  doc.text("This is proudly presented to", W / 2, 62, { align: "center" });

  // Recipient Name
  doc.setFont("helvetica", "bold");
  doc.setFontSize(26);
  doc.setTextColor(r, g, b);
  doc.text(input.participantName, W / 2, 79, { align: "center" });

  // Underline
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.5);
  doc.line(70, 84, W - 70, 84);

  // Details
  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Roll No: ${input.rollNumber}   •   Department: ${input.department}`,
    W / 2,
    95,
    { align: "center" }
  );

  doc.setFontSize(13);
  doc.text("for actively participating in", W / 2, 110, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(input.eventTitle, W / 2, 123, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.setTextColor(71, 85, 105);
  doc.text(`Held on ${input.eventDate}`, W / 2, 134, { align: "center" });

  // Seal badge in center-bottom
  doc.setDrawColor(r, g, b);
  doc.setLineWidth(1);
  doc.circle(W / 2, 166, 15, "S");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(r, g, b);
  doc.text((input.template.sealText || "VERIFIED").slice(0, 14), W / 2, 167, {
    align: "center",
  });

  // Signatory 1 (left)
  doc.setDrawColor(100, 116, 139);
  doc.line(34, 168, 96, 168);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(input.template.signatory1Name || "Event Coordinator", 65, 175, {
    align: "center",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(input.template.signatory1Title || "Coordinator", 65, 181, {
    align: "center",
  });

  // Signatory 2 (right-center)
  doc.line(180, 168, 240, 168);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(input.template.signatory2Name || "Head of Department", 210, 175, {
    align: "center",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(input.template.signatory2Title || "HOD", 210, 181, {
    align: "center",
  });

  // Verification QR on bottom-right
  const verifyUrl = `${input.verifyBaseUrl}/verify-certificate/${encodeURIComponent(
    input.certificateCode
  )}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 240,
    margin: 1,
    color: { dark: "#1f1a1d", light: "#ffffff" },
  });
  doc.addImage(qrDataUrl, "PNG", W - 46, H - 46, 26, 26);

  doc.setFont("courier", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`ID: ${input.certificateCode}`, 24, H - 18);
  doc.text("Scan QR to verify", W - 33, H - 17, { align: "center" });

  return doc.output("blob");
}
