import type { Metadata } from "next";
import QRCode from "qrcode";
import {
  PresentationDeck,
  type PresentationConfig,
} from "./presentation-deck";

/**
 * Edit this single config object to customize team members, college details,
 * the live deployment link (auto-encoded as the Slide 13 QR code), and each
 * module's status ("Done" | "In progress").
 */
export const PRESENTATION_CONFIG: PresentationConfig = {
  appName: "CampusOne",
  tagline: "One campus. Every operation. Real time.",
  collegeName: "SDNB Vaishnav College for Women",
  departmentName: "Department of Computer Science",
  academicYear: "2025 – 2026",
  liveUrl: "https://campusone.vercel.app",
  teamMembers: [
    { name: "Team Member 1", role: "Full-Stack & Architecture" },
    { name: "Team Member 2", role: "Geo-Fencing, Maps & QR" },
    { name: "Team Member 3", role: "Modules & UI Engineering" },
    { name: "Team Member 4", role: "Database, Security & QA" },
  ],
  moduleStatuses: [
    {
      id: "foundation",
      name: "Auth, 8 Role Dashboards & CSV Import",
      status: "Done",
      note: "Better Auth logins, invites, audit logs, settings & bulk import with undo",
    },
    {
      id: "latecomer",
      name: "Latecomer Management",
      status: "Done",
      note: "Roll/QR entry, ID card tracking, repeat HOD alerts & PDF/Excel export",
    },
    {
      id: "classroom",
      name: "Classroom Information",
      status: "Done",
      note: "Block -> Floor -> Room Free/Busy view powered by timetable & bookings",
    },
    {
      id: "hall-booking",
      name: "Hall Booking",
      status: "Done",
      note: "Conflict-checked auditorium & hall requests with HOD approval & calendar",
    },
    {
      id: "gate-pass",
      name: "Gate Pass & Geo-Fencing",
      status: "Done",
      note: "Rotating HMAC QR, camera scanner, Turf.js GPS fence & live crowd map",
    },
    {
      id: "events",
      name: "Event Management",
      status: "Done",
      note: "Approvals, built-in & Google Forms sync, QR check-in, PDF certificates & seating",
    },
    {
      id: "complaints",
      name: "Complaint Management",
      status: "Done",
      note: "Photo upload, category auto-routing, resolution timeline & reports",
    },
    {
      id: "campus-3d",
      name: "3D Campus Map & External Gateways",
      status: "In progress",
      note: "Three.js aerial campus map built; SMS webhook & production keys pending rollout",
    },
  ],
};

export const metadata: Metadata = {
  title: "Presentation — CampusOne",
  description:
    "Public CampusOne project deck for SDNB Vaishnav College for Women — One campus. Every operation. Real time.",
};

export default async function PresentationPage() {
  const liveQrDataUrl = await QRCode.toDataURL(PRESENTATION_CONFIG.liveUrl, {
    width: 320,
    margin: 2,
    color: { dark: "#7a1f3d", light: "#ffffff" },
  });

  return (
    <PresentationDeck
      config={PRESENTATION_CONFIG}
      liveQrDataUrl={liveQrDataUrl}
    />
  );
}
