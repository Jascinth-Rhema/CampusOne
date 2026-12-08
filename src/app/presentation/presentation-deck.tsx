"use client";

import * as React from "react";
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BellRing,
  Bot,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ClockAlert,
  Cloud,
  Database,
  DoorOpen,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  GraduationCap,
  Grid2x2,
  Hammer,
  HardDrive,
  HeartHandshake,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Navigation,
  Printer,
  QrCode,
  Radar,
  RefreshCw,
  ScanLine,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TimerOff,
  TrendingUp,
  UserCheck,
  UserCog,
  Users,
  Wrench,
  X,
} from "lucide-react";

export type ModuleStatus = "Done" | "In progress";

export interface TeamMember {
  name: string;
  role: string;
}

export interface ModuleBuildItem {
  id: string;
  name: string;
  status: ModuleStatus;
  note: string;
}

export interface PresentationConfig {
  appName: string;
  tagline: string;
  collegeName: string;
  departmentName: string;
  academicYear: string;
  liveUrl: string;
  teamMembers: TeamMember[];
  moduleStatuses: ModuleBuildItem[];
}

interface SlideMeta {
  id: string;
  shortTitle: string;
  section: string;
}

const SLIDE_META: SlideMeta[] = [
  { id: "title", shortTitle: "Title", section: "01" },
  { id: "problem", shortTitle: "The Problem", section: "02" },
  { id: "solution", shortTitle: "Our Solution", section: "03" },
  { id: "modules", shortTitle: "The 6 Modules", section: "04" },
  { id: "roles", shortTitle: "8 User Roles", section: "05" },
  { id: "tech-stack", shortTitle: "Tech Stack", section: "06" },
  { id: "architecture", shortTitle: "Architecture", section: "07" },
  { id: "status", shortTitle: "What We Built", section: "08" },
  { id: "innovations", shortTitle: "Key Innovations", section: "09" },
  { id: "security", shortTitle: "Security & Privacy", section: "10" },
  { id: "impact", shortTitle: "Impact", section: "11" },
  { id: "future", shortTitle: "Future Scope", section: "12" },
  { id: "demo", shortTitle: "Live Demo & Thanks", section: "13" },
];

function SlideShell({
  index,
  total,
  badge,
  title,
  subtitle,
  children,
  isTitle = false,
}: {
  index: number;
  total: number;
  badge?: string;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  isTitle?: boolean;
}) {
  return (
    <section
      className="print-slide relative flex h-full w-full flex-col justify-between overflow-y-auto px-6 py-6 sm:px-10 sm:py-8 lg:px-14 lg:py-9 print:h-auto print:min-h-[185mm] print:overflow-visible print:bg-white print:px-8 print:py-6 print:text-slate-900"
      aria-label={title ?? `Slide ${index + 1}`}
    >
      {/* Top Header */}
      {!isTitle ? (
        <header className="mb-4 flex shrink-0 items-start justify-between gap-4 border-b border-white/15 pb-3 print:border-[#E7DFDB]">
          <div className="space-y-1">
            {badge && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-[#FBF5DD]/12 px-3 py-0.5 text-xs font-semibold uppercase tracking-wider text-[#FBF5DD] print:border-[#7A1F3D]/40 print:bg-[#FAF7F5] print:text-[#7A1F3D]">
                {badge}
              </span>
            )}
            {title && (
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl print:text-slate-900">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="max-w-3xl text-sm text-[#F6E9EE] print:text-slate-600">
                {subtitle}
              </p>
            )}
          </div>
          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.svg"
              alt="CampusOne"
              className="h-7 w-7 rounded-md"
            />
            <span className="text-xs font-semibold tracking-wide text-[#F6E9EE]/85 print:text-[#7A1F3D]">
              CampusOne
            </span>
          </div>
        </header>
      ) : (
        <div className="shrink-0" />
      )}

      {/* Main Content */}
      <div className="my-auto flex flex-1 flex-col justify-center py-1">
        {children}
      </div>

      {/* Footer */}
      <footer className="mt-4 flex shrink-0 items-center justify-between border-t border-white/15 pt-2.5 text-[11px] text-[#F6E9EE]/70 print:border-slate-200 print:text-slate-500">
        <span>CampusOne · SDNB Vaishnav College for Women</span>
        <span>
          Slide {String(index + 1).padStart(2, "0")} /{" "}
          {String(total).padStart(2, "0")}
        </span>
      </footer>
    </section>
  );
}

export function PresentationDeck({
  config,
  liveQrDataUrl,
}: {
  config: PresentationConfig;
  liveQrDataUrl: string;
}) {
  const [current, setCurrent] = React.useState(0);
  const [showOverview, setShowOverview] = React.useState(false);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const total = SLIDE_META.length;

  const goTo = React.useCallback(
    (idx: number) => {
      setCurrent(Math.max(0, Math.min(total - 1, idx)));
    },
    [total]
  );

  const next = React.useCallback(() => {
    setCurrent((prev) => Math.min(total - 1, prev + 1));
  }, [total]);

  const prev = React.useCallback(() => {
    setCurrent((prev) => Math.max(0, prev - 1));
  }, []);

  const toggleFullscreen = React.useCallback(async () => {
    if (typeof document === "undefined") return;
    try {
      if (!document.fullscreenElement) {
        await (containerRef.current ?? document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser policy
    }
  }, []);

  React.useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "Escape") {
        setShowOverview(false);
        return;
      }
      if (
        e.key === "ArrowRight" ||
        e.key === "ArrowDown" ||
        e.key === "PageDown" ||
        e.key === " "
      ) {
        e.preventDefault();
        next();
      } else if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowUp" ||
        e.key === "PageUp"
      ) {
        e.preventDefault();
        prev();
      } else if (e.key === "Home") {
        e.preventDefault();
        goTo(0);
      } else if (e.key === "End") {
        e.preventDefault();
        goTo(total - 1);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [next, prev, goTo, total, toggleFullscreen]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (t) {
      touchStartRef.current = { x: t.clientX, y: t.clientY };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const end = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !end) return;
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      if (dx < 0) next();
      else prev();
    }
  };

  const progressPct = ((current + 1) / total) * 100;

  const slides: React.ReactNode[] = [
    /* 1. Title */
    <SlideShell key="title" index={0} total={total} isTitle>
      <div className="relative mx-auto flex w-full max-w-5xl flex-col items-center text-center">
        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-white/20 bg-[#3A0C1B]/80 px-5 py-3 shadow-lg backdrop-blur-sm print:border-[#E7DFDB] print:bg-[#FAF7F5]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-horizontal-light.svg"
            alt={config.appName}
            className="h-10 w-auto print:hidden"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-horizontal.svg"
            alt={config.appName}
            className="hidden h-10 w-auto print:block"
          />
        </div>

        <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#E3C04A]/45 bg-[#E3C04A]/18 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-[#FBF5DD] print:border-[#C9A227] print:bg-[#FBF5DD] print:text-[#7A1F3D]">
          <GraduationCap className="h-3.5 w-3.5" />
          {config.collegeName}
        </span>

        <h1 className="bg-gradient-to-r text-white text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl print:text-[#7A1F3D]">
          {config.tagline}
        </h1>

        <p className="mt-3 max-w-2xl text-sm text-[#F6E9EE] sm:text-base print:text-slate-600">
          {config.departmentName} · Academic Year {config.academicYear}
        </p>

        <div className="mt-8 grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {config.teamMembers.map((m) => (
            <div
              key={m.name}
              className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-left backdrop-blur-sm print:border-slate-200 print:bg-slate-50"
            >
              <p className="text-sm font-semibold text-white print:text-slate-900">
                {m.name}
              </p>
              <p className="mt-0.5 text-xs text-[#F6E9EE]/80 print:text-slate-600">
                {m.role}
              </p>
            </div>
          ))}
        </div>
      </div>
    </SlideShell>,

    /* 2. The Problem */
    <SlideShell
      key="problem"
      index={1}
      total={total}
      badge="02 · The Problem"
      title="Campus Operations Run on Disconnected Manual Tools"
      subtitle="Daily workflows across paper registers, WhatsApp groups, and standalone spreadsheets create blind spots."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            icon: ClockAlert,
            title: "Lost Latecomer Logs & ID Cards",
            desc: "Paper gate registers and physical ID cards handed in by late students get misplaced or go untracked.",
          },
          {
            icon: Building2,
            title: "No Real-Time Room Visibility",
            desc: "Staff and students lack live visibility into which classrooms or labs are free versus busy right now.",
          },
          {
            icon: CalendarCheck2,
            title: "Hall Booking Clashes",
            desc: "Seminar halls and auditoriums risk double-bookings across departments with slow manual approvals.",
          },
          {
            icon: DoorOpen,
            title: "Unverified Gate Exits",
            desc: "Paper gate passes and static slips can be forged or shared with no live campus security verification.",
          },
          {
            icon: Sparkles,
            title: "Scattered Event Workflows",
            desc: "Event signups, attendance sheets, feedback, and certificates live across separate tools with manual effort.",
          },
          {
            icon: Wrench,
            title: "Untracked Complaints",
            desc: "Electrical, plumbing, and IT issues reported verbally or on chat lack routing, status history, or proof.",
          },
        ].map((p) => (
          <div
            key={p.title}
            className="flex flex-col gap-2.5 rounded-2xl border border-white/15 bg-white/5 p-5 backdrop-blur-sm print:border-slate-200 print:bg-slate-50"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500/25 to-amber-500/20 text-rose-300 ring-1 ring-rose-400/30 print:bg-rose-50 print:text-rose-700">
              <p.icon className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-white print:text-slate-900">
              {p.title}
            </h3>
            <p className="text-xs leading-relaxed text-[#F6E9EE]/85 sm:text-sm print:text-slate-600">
              {p.desc}
            </p>
          </div>
        ))}
      </div>
    </SlideShell>,

    /* 3. Our Solution */
    <SlideShell
      key="solution"
      index={2}
      total={total}
      badge="03 · Our Solution"
      title="One Unified, Real-Time, QR-Driven Campus Platform"
      subtitle="CampusOne replaces scattered registers and chats with a single role-aware web application."
    >
      <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-center rounded-3xl border border-[#E3C04A]/45 bg-[#631831] p-7 text-center shadow-xl lg:col-span-5 print:border-[#7A1F3D]/40 print:bg-[#FAF7F5]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.svg"
            alt="CampusOne"
            className="mb-3 h-14 w-14 rounded-2xl shadow-md"
          />
          <h3 className="text-2xl font-bold text-white print:text-[#7A1F3D]">
            CampusOne Core
          </h3>
          <p className="mt-2 text-sm text-[#F6E9EE] print:text-slate-700">
            Single PostgreSQL source of truth powering every department, gate,
            hall, and event in real time.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {["6 Modules", "8 User Roles", "Rotating QR", "Live GPS Map"].map(
              (tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-[#E3C04A]/40 bg-[#E3C04A]/18 px-3 py-1 text-xs font-semibold text-[#F6E9EE] print:border-[#7A1F3D]/40 print:bg-white print:text-[#7A1F3D]"
                >
                  {tag}
                </span>
              )
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:col-span-7">
          {[
            {
              icon: Layers,
              title: "6 Integrated Modules",
              desc: "Latecomers, Classrooms, Hall Booking, Gate Pass, Events, and Complaints share one database.",
            },
            {
              icon: Users,
              title: "8 Role Dashboards",
              desc: "Every student, faculty member, HOD, guard, technician, and admin sees only their workflows.",
            },
            {
              icon: QrCode,
              title: "QR-Driven Verification",
              desc: "Rotating HMAC gate pass QR codes and event check-in QR scanning from any camera.",
            },
            {
              icon: Activity,
              title: "Real-Time Awareness",
              desc: "Live classroom timetables, zone crowd occupancy, overdue pass alerts, and audit logs.",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-2xl border border-white/15 bg-white/5 p-5 print:border-slate-200 print:bg-slate-50"
            >
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-[#7A1F3D] text-[#E3C04A] ring-1 ring-[#E3C04A]/40 print:bg-[#F6E9EE] print:text-[#7A1F3D]">
                <card.icon className="h-4 w-4" />
              </div>
              <h4 className="text-base font-semibold text-white print:text-slate-900">
                {card.title}
              </h4>
              <p className="mt-1 text-xs leading-relaxed text-[#F6E9EE]/85 sm:text-sm print:text-slate-600">
                {card.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </SlideShell>,

    /* 4. The 6 Modules */
    <SlideShell
      key="modules"
      index={3}
      total={total}
      badge="04 · Core Modules"
      title="Six Connected Operational Modules"
      subtitle="Purpose-built workflows tailored to college administration, faculty, security, and students."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            num: "01",
            icon: ClockAlert,
            title: "Latecomer Management",
            line1: "Instant roll/QR arrival logging with ID card collection & return tracking.",
            line2: "Auto-flags repeat latecomers to HODs with PDF and Excel reporting.",
          },
          {
            num: "02",
            icon: Building2,
            title: "Classroom Information",
            line1: "Live Block → Floor → Room Free/Busy availability across departments.",
            line2: "Computed directly from uploaded timetables and active bookings.",
          },
          {
            num: "03",
            icon: CalendarCheck2,
            title: "Hall Booking",
            line1: "Conflict-free auditorium and seminar hall booking with monthly calendar.",
            line2: "Routes requests to HODs and Campus Admins for fast approval.",
          },
          {
            num: "04",
            icon: QrCode,
            title: "Gate Pass with Geo-Fencing",
            line1: "Approval chain + rotating HMAC-SHA256 QR passes scanned at the gate.",
            line2: "GPS boundary check via Turf.js plus live crowd map and overdue alerts.",
          },
          {
            num: "05",
            icon: Sparkles,
            title: "Event Management",
            line1: "Proposals, HOD approval, built-in/Google Forms, and QR attendance.",
            line2: "Includes feedback forms, verifiable PDF certificates, and exam seating.",
          },
          {
            num: "06",
            icon: Wrench,
            title: "Complaint Management",
            line1: "Photo-backed maintenance complaints auto-routed by issue category.",
            line2: "Tracks assignment, resolution SLA timeline, and exportable reports.",
          },
        ].map((m) => (
          <div
            key={m.num}
            className="flex flex-col justify-between rounded-2xl border border-white/15 bg-white/5 p-5 print:border-slate-200 print:bg-slate-50"
          >
            <div>
              <div className="mb-3 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7A1F3D] text-[#E3C04A] ring-1 ring-[#E3C04A]/40 shadow-sm">
                  <m.icon className="h-5 w-5" />
                </div>
                <span className="font-mono text-xs font-bold text-[#E3C04A] print:text-[#7A1F3D]">
                  MODULE {m.num}
                </span>
              </div>
              <h3 className="text-base font-semibold text-white print:text-slate-900">
                {m.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#F6E9EE] print:text-slate-700">
                {m.line1}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#F6E9EE]/70 print:text-slate-600">
                {m.line2}
              </p>
            </div>
          </div>
        ))}
      </div>
    </SlideShell>,

    /* 5. The 8 User Roles */
    <SlideShell
      key="roles"
      index={4}
      total={total}
      badge="05 · Access Control"
      title="Eight Role-Based Dashboards & Scoped Permissions"
      subtitle="Server-verified access control ensures every user sees relevant data and actions."
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: ShieldCheck,
            role: "Super Admin",
            scope: "Full System",
            can: "Manage users, master CSV imports, system settings, audit logs & all modules.",
          },
          {
            icon: UserCog,
            role: "Campus Administrator",
            scope: "Institution-wide",
            can: "Monitor operations, approve HOD passes, manage zones & 3D campus layout.",
          },
          {
            icon: Building2,
            role: "HOD",
            scope: "Department-scoped",
            can: "Approve department gate passes, hall bookings & events; review repeat latecomers.",
          },
          {
            icon: GraduationCap,
            role: "Faculty / Staff",
            scope: "Department / Class",
            can: "Mentor-approve student passes, book halls, propose events & file complaints.",
          },
          {
            icon: Sparkles,
            role: "Event Coordinator",
            scope: "Events",
            can: "Run approved events, QR attendance check-in, feedback & PDF certificates.",
          },
          {
            icon: ScanLine,
            role: "Security Personnel",
            scope: "Gates & Crowd Map",
            can: "Scan rotating gate QR codes, log latecomers, track ID cards & live crowd alerts.",
          },
          {
            icon: Hammer,
            role: "Maintenance Staff",
            scope: "Assigned Tickets",
            can: "Inspect routed complaints, update repair progress & upload resolution notes.",
          },
          {
            icon: UserCheck,
            role: "Student",
            scope: "Self-service",
            can: "Request gate passes, display live QR, register for events & verify certificates.",
          },
        ].map((r) => (
          <div
            key={r.role}
            className="rounded-2xl border border-white/15 bg-white/5 p-4 print:border-slate-200 print:bg-slate-50"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#7A1F3D] text-[#E3C04A] ring-1 ring-[#E3C04A]/40 print:bg-[#F6E9EE] print:text-[#7A1F3D]">
                <r.icon className="h-4 w-4" />
              </div>
              <span className="rounded-md bg-[#E3C04A]/20 px-2 py-0.5 text-[10px] font-semibold text-[#FBF5DD] print:bg-[#FBF5DD] print:text-[#1F1A1D]">
                {r.scope}
              </span>
            </div>
            <h3 className="text-sm font-bold text-white print:text-slate-900">
              {r.role}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#F6E9EE]/85 print:text-slate-600">
              {r.can}
            </p>
          </div>
        ))}
      </div>
    </SlideShell>,

    /* 6. Technology Stack */
    <SlideShell
      key="tech-stack"
      index={5}
      total={total}
      badge="06 · Technology Stack"
      title="Modern Web, Geospatial & Security Stack"
      subtitle="Built end-to-end in TypeScript on Next.js App Router and serverless PostgreSQL."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            icon: Globe,
            group: "Frontend",
            items: [
              "Next.js 16 (App Router + Turbopack)",
              "React 19 & TypeScript",
              "Tailwind CSS 4 & shadcn/ui (Radix)",
              "Recharts & Three.js (3D Map)",
            ],
          },
          {
            icon: Database,
            group: "Backend & Database",
            items: [
              "Next.js API Route Handlers",
              "Neon Serverless PostgreSQL",
              "Drizzle ORM & Drizzle Kit",
              "Zod schema validation",
            ],
          },
          {
            icon: ShieldCheck,
            group: "Auth & Security",
            items: [
              "Better Auth (httpOnly cookies)",
              "8-role RBAC enforcement",
              "Server-side audit logs",
              "Sliding-window rate limiting",
            ],
          },
          {
            icon: MapPin,
            group: "Maps & Geo",
            items: [
              "Leaflet interactive maps",
              "Turf.js point-in-polygon fence",
              "Esri satellite & street tiles",
              "Optional MapTiler street layer",
            ],
          },
          {
            icon: QrCode,
            group: "QR & Documents",
            items: [
              "Rotating HMAC-SHA256 QR tokens",
              "html5-qrcode camera scanner",
              "jsPDF certificates & reports",
              "PapaParse & SheetJS (CSV/XLSX)",
            ],
          },
          {
            icon: Cloud,
            group: "Deployment",
            items: [
              "Vercel hosting & HTTPS edge",
              "Vercel Cron Jobs (/api/cron)",
              "Vercel Blob photo uploads",
              "/api/health DB readiness probe",
            ],
          },
        ].map((g) => (
          <div
            key={g.group}
            className="rounded-2xl border border-white/15 bg-white/5 p-5 print:border-slate-200 print:bg-slate-50"
          >
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#7A1F3D] text-[#E3C04A] ring-1 ring-[#E3C04A]/40">
                <g.icon className="h-4 w-4" />
              </div>
              <h3 className="text-base font-bold text-white print:text-slate-900">
                {g.group}
              </h3>
            </div>
            <ul className="space-y-1.5 text-xs text-[#F6E9EE] sm:text-sm print:text-slate-700">
              {g.items.map((it) => (
                <li key={it} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E3C04A] print:bg-[#7A1F3D]" />
                  <span>{it}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </SlideShell>,

    /* 7. Architecture Diagram */
    <SlideShell
      key="architecture"
      index={6}
      total={total}
      badge="07 · Architecture"
      title="System Architecture & Service Flow"
      subtitle="Clean request pipeline from client browsers through Next.js, Better Auth, Neon Postgres, and side engines."
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-6">
        {/* Core Horizontal Flow */}
        <div className="grid w-full grid-cols-1 items-center gap-3 lg:grid-cols-7">
          <div className="rounded-2xl border border-white/20 bg-white/10 p-4 text-center lg:col-span-1 print:border-[#7A1F3D]/40 print:bg-[#FAF7F5]">
            <Smartphone className="mx-auto mb-2 h-7 w-7 text-[#E3C04A] print:text-[#7A1F3D]" />
            <p className="text-xs font-bold text-white print:text-slate-900">
              Browser / Mobile
            </p>
            <p className="mt-1 text-[11px] text-[#F6E9EE]/80 print:text-slate-600">
              8 Role UIs + Camera
            </p>
          </div>

          <div className="flex justify-center">
            <ArrowRight className="hidden h-6 w-6 text-[#E3C04A] lg:block print:text-[#7A1F3D]" />
            <ArrowDown className="h-5 w-5 text-[#E3C04A] lg:hidden print:text-[#7A1F3D]" />
          </div>

          <div className="rounded-2xl border-2 border-[#E3C04A] bg-[#7A1F3D] p-4 text-center shadow-lg lg:col-span-1 print:border-[#7A1F3D] print:bg-[#F6E9EE]">
            <Server className="mx-auto mb-2 h-7 w-7 text-white print:text-[#7A1F3D]" />
            <p className="text-xs font-bold text-white print:text-slate-900">
              Next.js App
            </p>
            <p className="mt-1 text-[11px] text-[#F6E9EE] print:text-slate-700">
              UI + API Routes
            </p>
          </div>

          <div className="flex justify-center">
            <ArrowRight className="hidden h-6 w-6 text-[#E3C04A] lg:block print:text-[#7A1F3D]" />
            <ArrowDown className="h-5 w-5 text-[#E3C04A] lg:hidden print:text-[#7A1F3D]" />
          </div>

          <div className="rounded-2xl border border-white/20 bg-white/10 p-4 text-center lg:col-span-1 print:border-[#7A1F3D]/40 print:bg-[#FAF7F5]">
            <KeyRound className="mx-auto mb-2 h-7 w-7 text-[#E3C04A] print:text-[#7A1F3D]" />
            <p className="text-xs font-bold text-white print:text-slate-900">
              Better Auth
            </p>
            <p className="mt-1 text-[11px] text-[#F6E9EE]/80 print:text-slate-600">
              Sessions + RBAC
            </p>
          </div>

          <div className="flex justify-center">
            <ArrowRight className="hidden h-6 w-6 text-[#E3C04A] lg:block print:text-[#7A1F3D]" />
            <ArrowDown className="h-5 w-5 text-[#E3C04A] lg:hidden print:text-[#7A1F3D]" />
          </div>

          <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-4 text-center lg:col-span-1 print:border-emerald-400 print:bg-emerald-50">
            <Database className="mx-auto mb-2 h-7 w-7 text-emerald-300 print:text-emerald-700" />
            <p className="text-xs font-bold text-white print:text-slate-900">
              Neon PostgreSQL
            </p>
            <p className="mt-1 text-[11px] text-emerald-100/80 print:text-slate-600">
              Drizzle ORM Tables
            </p>
          </div>
        </div>

        {/* Vertical connector from Next.js API hub */}
        <div className="flex items-center gap-2 text-xs font-medium text-[#F6E9EE]/85 print:text-[#7A1F3D]">
          <ArrowDown className="h-4 w-4" />
          <span>API Side Engines invoked inside Next.js Route Handlers</span>
          <ArrowDown className="h-4 w-4" />
        </div>

        {/* Side Branches */}
        <div className="grid w-full max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/20 bg-white/5 p-5 print:border-[#7A1F3D] print:bg-[#FAF7F5]">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7A1F3D] text-[#E3C04A] print:bg-[#F6E9EE] print:text-[#7A1F3D]">
                <Navigation className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white print:text-slate-900">
                  Geo-Fence Engine
                </h4>
                <p className="text-xs text-[#F6E9EE] print:text-slate-700">
                  Turf.js point-in-polygon + Leaflet + Esri Satellite
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-xs text-[#F6E9EE]/85 print:text-slate-600">
              Validates exit coordinates against campus gate polygons and
              computes anonymized zone crowd heatmaps.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E3C04A]/45 bg-white/5 p-5 print:border-[#E3C04A] print:bg-[#FBF5DD]">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E3C04A] text-[#1F1A1D] print:bg-[#FBF5DD] print:text-[#1F1A1D]">
                <QrCode className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white print:text-slate-900">
                  QR Verification Service
                </h4>
                <p className="text-xs text-[#F6E9EE] print:text-slate-700">
                  HMAC-SHA256 rotating slots + html5-qrcode scanner
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-xs text-[#F6E9EE]/85 print:text-slate-600">
              Signs time-windowed `GPQR` tokens every 30s and verifies them
              with constant-time signature checks at scan.
            </p>
          </div>
        </div>
      </div>
    </SlideShell>,

    /* 8. What We Built */
    <SlideShell
      key="status"
      index={7}
      total={total}
      badge="08 · Implementation Status"
      title="What We Have Built So Far"
      subtitle="Live module and foundation status driven directly from PRESENTATION_CONFIG."
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {config.moduleStatuses.map((mod) => {
            const isDone = mod.status === "Done";
            return (
              <div
                key={mod.id}
                className="flex flex-col justify-between rounded-2xl border border-white/15 bg-white/5 p-4 print:border-slate-200 print:bg-slate-50"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isDone
                          ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/35 print:bg-emerald-100 print:text-emerald-800"
                          : "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/35 print:bg-amber-100 print:text-amber-800"
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      {mod.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white print:text-slate-900">
                    {mod.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#F6E9EE]/85 print:text-slate-600">
                    {mod.note}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Foundation Highlights Strip */}
        <div className="rounded-2xl border border-white/15 bg-[#3A0C1B]/75 px-5 py-3.5 print:border-[#E7DFDB] print:bg-[#FAF7F5]">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#FBF5DD] print:text-[#7A1F3D]">
            Foundation Included &amp; Verified
          </p>
          <div className="flex flex-wrap gap-2 text-xs text-[#F6E9EE] print:text-slate-700">
            {[
              "8 Real Role Logins",
              "Role Dashboards",
              "Invite & Join Links",
              "Settings & Campus Config",
              "Audit Logs",
              "CSV Import with Duplicate Preview & Undo",
            ].map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 print:border-[#E7DFDB] print:bg-white"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300 print:text-emerald-700" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>
    </SlideShell>,

    /* 9. Key Innovations */
    <SlideShell
      key="innovations"
      index={8}
      total={total}
      badge="09 · Key Innovations"
      title="Engineering Choices Built for Real Campus Edge Cases"
      subtitle="Focused safeguards that prevent fraud, protect student privacy, and cut admin overhead."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            icon: QrCode,
            title: "Rotating QR Anti-Screenshot",
            desc: "Tokens rotate on timed HMAC-SHA256 slots (default 30s) so static screenshots expire immediately.",
          },
          {
            icon: TimerOff,
            title: "Privacy-First Crowd GPS",
            desc: "Location pings store HMAC-hashed user IDs, expose aggregate zone counts only, and auto-prune after 24 hours.",
          },
          {
            icon: Clock3,
            title: "Class-Period Pass Blocking",
            desc: "Configured class schedules block non-emergency student gate pass requests during active lecture hours.",
          },
          {
            icon: Radar,
            title: "Red-Zone Crowd Alerts",
            desc: "Live zone density thresholds turn amber/red and alert Security Personnel on high occupancy.",
          },
          {
            icon: FileSpreadsheet,
            title: "CSV Bulk Import + Undo",
            desc: "Header mapping, duplicate preview validation, and one-click batch rollback for large rosters & timetables.",
          },
          {
            icon: Building2,
            title: "Department-Scoped Data",
            desc: "HOD workflows scope approvals, latecomers, and complaints strictly to their assigned department.",
          },
        ].map((inn) => (
          <div
            key={inn.title}
            className="rounded-2xl border border-white/15 bg-white/5 p-5 print:border-slate-200 print:bg-slate-50"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#7A1F3D] text-[#E3C04A] ring-1 ring-[#E3C04A]/40 print:bg-[#FBF5DD] print:text-[#7A1F3D]">
              <inn.icon className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-white print:text-slate-900">
              {inn.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#F6E9EE]/85 sm:text-sm print:text-slate-600">
              {inn.desc}
            </p>
          </div>
        ))}
      </div>
    </SlideShell>,

    /* 10. Security & Privacy */
    <SlideShell
      key="security"
      index={9}
      total={total}
      badge="10 · Security & Privacy"
      title="Defense in Depth & Student Privacy Guarantees"
      subtitle="Verified security controls enforced on the server before any data is read or mutated."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            icon: Lock,
            title: "Server-Side RBAC",
            desc: "Every API route verifies Better Auth session, active status, role hierarchy, and prevents self-approval.",
          },
          {
            icon: FileText,
            title: "Immutable Audit Trail",
            desc: "Logins, password changes, pass decisions, QR scans, imports, and API syncs write to audit_logs.",
          },
          {
            icon: ShieldAlert,
            title: "Hashed Location Pings",
            desc: "User identifiers in location_pings are HMAC-SHA256 hashed and automatically deleted after 24 hours.",
          },
          {
            icon: HeartHandshake,
            title: "Opt-In Location Consent",
            desc: "Explicit user locationConsent check is required before any live crowd telemetry ping is recorded.",
          },
          {
            icon: ShieldCheck,
            title: "Production-Clean Auth",
            desc: "No demo data or demo login hints in production; HTTPS redirects, secure httpOnly cookies, and rate limiting.",
          },
          {
            icon: KeyRound,
            title: "Zero Secret Leakage",
            desc: "QR signing keys, reset tokens, and credentials never leave server handlers in production responses.",
          },
        ].map((sec) => (
          <div
            key={sec.title}
            className="rounded-2xl border border-white/15 bg-white/5 p-5 print:border-slate-200 print:bg-slate-50"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35 print:bg-emerald-100 print:text-emerald-700">
              <sec.icon className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-white print:text-slate-900">
              {sec.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#F6E9EE]/85 sm:text-sm print:text-slate-600">
              {sec.desc}
            </p>
          </div>
        ))}
      </div>
    </SlideShell>,

    /* 11. Impact */
    <SlideShell
      key="impact"
      index={10}
      total={total}
      badge="11 · Impact"
      title="Operational Value Across Every Campus Stakeholder"
      subtitle="Practical qualitative improvements over manual registers, chats, and disconnected spreadsheets."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            icon: FileText,
            title: "Less Paperwork",
            desc: "Replaces paper registers, physical pass books, and manually typed reports.",
          },
          {
            icon: ScanLine,
            title: "Faster Gate Checks",
            desc: "Guards scan live QR tokens instantly instead of flipping through daily ledgers.",
          },
          {
            icon: ShieldCheck,
            title: "Safer Campus",
            desc: "Geo-fenced exit verification, overdue pass escalation, and tracked student IDs.",
          },
          {
            icon: Activity,
            title: "Real-Time Visibility",
            desc: "Instant view of free classrooms, hall availability, zone density, and open issues.",
          },
          {
            icon: HardDrive,
            title: "One Source of Truth",
            desc: "Every department, student, and staff workflow reads from a single audited database.",
          },
        ].map((imp) => (
          <div
            key={imp.title}
            className="flex flex-col items-start rounded-2xl border border-white/15 bg-white/5 p-5 print:border-slate-200 print:bg-slate-50"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#7A1F3D] text-[#E3C04A] ring-1 ring-[#E3C04A]/40">
              <imp.icon className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-white print:text-slate-900">
              {imp.title}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#F6E9EE]/85 sm:text-sm print:text-slate-600">
              {imp.desc}
            </p>
          </div>
        ))}
      </div>
    </SlideShell>,

    /* 12. Future Scope */
    <SlideShell
      key="future"
      index={11}
      total={total}
      badge="12 · Future Scope"
      title="Planned Roadmap Beyond Core CampusOne"
      subtitle="Next-phase capabilities designed to extend accessibility, parent engagement, and intelligence."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            icon: Bot,
            title: "Bilingual Voice AI",
            desc: "Tamil and English voice assistant for quick campus queries, schedules, and pass status.",
          },
          {
            icon: MessageSquareText,
            title: "WhatsApp & SMS Alerts",
            desc: "Automated live exit, latecomer, and emergency notifications to guardians.",
          },
          {
            icon: Users,
            title: "Parent Portal",
            desc: "Dedicated guardian view to review approved gate passes and arrival notifications.",
          },
          {
            icon: Smartphone,
            title: "Mobile App (PWA)",
            desc: "Installable offline-ready progressive web app with native push notifications.",
          },
          {
            icon: BarChart3,
            title: "Predictive Analytics",
            desc: "Forecast peak canteen crowd surges, room demand, and recurring latecomer patterns.",
          },
        ].map((fut) => (
          <div
            key={fut.title}
            className="flex flex-col justify-between rounded-2xl border border-white/20 bg-white/5 p-5 print:border-slate-200 print:bg-slate-50"
          >
            <div>
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#E3C04A] text-[#1F1A1D] ring-1 ring-[#E3C04A]/40 print:bg-[#FBF5DD] print:text-[#7A1F3D]">
                <fut.icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-white print:text-slate-900">
                {fut.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#F6E9EE]/85 sm:text-sm print:text-slate-600">
                {fut.desc}
              </p>
            </div>
            <span className="mt-4 inline-flex w-fit items-center gap-1 rounded-full border border-white/20 bg-[#FBF5DD]/12 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FBF5DD] print:border-[#E7DFDB] print:bg-[#FAF7F5] print:text-[#7A1F3D]">
              <TrendingUp className="h-3 w-3" />
              Planned
            </span>
          </div>
        ))}
      </div>
    </SlideShell>,

    /* 13. Live Demo & Thank You */
    <SlideShell
      key="demo"
      index={12}
      total={total}
      badge="13 · Live Demo & Thank You"
      title="Gate Pass Live Walkthrough"
      subtitle="Scan the live deployment QR or follow the 5-step end-to-end campus exit flow."
    >
      <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
        {/* Left: Live QR + Demo Steps */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/20 bg-white/5 p-4 sm:flex-row print:border-slate-200 print:bg-slate-50">
            <div className="shrink-0 rounded-xl bg-white p-2 shadow-sm print:border print:border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={liveQrDataUrl}
                alt={`QR code for ${config.liveUrl}`}
                className="h-28 w-28 rounded-lg"
              />
            </div>
            <div className="space-y-1.5 text-center sm:text-left">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 print:bg-emerald-100 print:text-emerald-800">
                Live Deployment Link
              </span>
              <p className="font-mono text-xs text-[#F6E9EE] sm:text-sm print:text-slate-800">
                {config.liveUrl}
              </p>
              <a
                href={config.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C9A227] px-3 py-1.5 text-xs font-semibold text-[#1F1A1D] shadow-sm hover:opacity-95 print:hidden"
              >
                Open Live App
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
            {[
              { step: "1", label: "Student Applies", sub: "Pass request + time" },
              { step: "2", label: "HOD Approves", sub: "Instant notification" },
              { step: "3", label: "Rotating QR", sub: "30s HMAC token" },
              { step: "4", label: "Security Scans", sub: "QR + GPS gate check" },
              { step: "5", label: "Live Map", sub: "Out count updated" },
            ].map((s) => (
              <div
                key={s.step}
                className="rounded-xl border border-white/15 bg-white/5 p-3 text-center print:border-slate-200 print:bg-slate-50"
              >
                <div className="mx-auto mb-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#C9A227] text-xs font-bold text-[#1F1A1D]">
                  {s.step}
                </div>
                <p className="text-xs font-bold text-white print:text-slate-900">
                  {s.label}
                </p>
                <p className="mt-0.5 text-[11px] text-[#F6E9EE]/80 print:text-slate-600">
                  {s.sub}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Thank You & Team */}
        <div className="flex flex-col justify-between rounded-3xl border border-[#E3C04A]/45 bg-[#631831] p-6 lg:col-span-5 print:border-[#7A1F3D]/40 print:bg-[#FAF7F5]">
          <div>
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#E3C04A]/20 px-3 py-1 text-xs font-semibold text-[#FBF5DD] print:bg-[#FBF5DD] print:text-[#1F1A1D]">
              <BellRing className="h-3.5 w-3.5" />
              Questions &amp; Feedback Welcome
            </div>
            <h3 className="text-3xl font-extrabold tracking-tight text-white print:text-[#7A1F3D]">
              Thank You!
            </h3>
            <p className="mt-1 text-sm text-[#F6E9EE] print:text-slate-700">
              {config.collegeName}
            </p>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {config.teamMembers.map((m) => (
              <div
                key={m.name}
                className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 print:border-[#E7DFDB] print:bg-white"
              >
                <p className="text-xs font-bold text-white print:text-slate-900">
                  {m.name}
                </p>
                <p className="text-[11px] text-[#F6E9EE]/85 print:text-slate-600">
                  {m.role}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SlideShell>,
  ];

  return (
    <>
      <style jsx global>{`
        @media print {
          @page {
            size: landscape;
            margin: 8mm;
          }
          html,
          body {
            background: #ffffff !important;
            color: #0f172a !important;
            height: auto !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .print-slide {
            break-after: page;
            page-break-after: always;
          }
          .print-slide:last-child {
            break-after: auto;
            page-break-after: auto;
          }
        }
      `}</style>

      <div
        ref={containerRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#4B1124] text-white select-none print:block print:h-auto print:w-full print:overflow-visible print:bg-white print:bg-none print:text-slate-900"
      >
        {/* Subtle maroon & gold ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden print:hidden"
        >
          <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-[#7A1F3D]/30 blur-3xl" />
          <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-[#C9A227]/15 blur-3xl" />
        </div>

        {/* Top Progress Bar */}
        <div className="relative z-20 h-1.5 w-full bg-white/10 print:hidden">
          <div
            className="h-full bg-[#E3C04A] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Interactive Screen View (Single Active Slide) */}
        <div className="relative z-10 flex-1 overflow-hidden print:hidden">
          {slides[current]}
        </div>

        {/* Print View (All Slides Rendered Sequentially) */}
        <div className="hidden print:block">{slides}</div>

        {/* Floating Bottom Controls */}
        <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#360B19]/95 px-4 py-2.5 backdrop-blur-md sm:px-6 print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOverview((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F6E9EE] hover:bg-white/10"
              aria-label="Open slide overview"
            >
              <Grid2x2 className="h-3.5 w-3.5" />
              <span>
                {String(current + 1).padStart(2, "0")} /{" "}
                {String(total).padStart(2, "0")}
              </span>
              <span className="hidden text-[#E3C04A] sm:inline">
                · {SLIDE_META[current]?.shortTitle}
              </span>
            </button>
          </div>

          {/* Center Prev / Dots / Next */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prev}
              disabled={current === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Previous slide"
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            <div className="hidden items-center gap-1 md:flex">
              {SLIDE_META.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={`Go to slide ${idx + 1}: ${s.shortTitle}`}
                  title={`${idx + 1}. ${s.shortTitle}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === current
                      ? "w-6 bg-[#E3C04A]"
                      : "w-2 bg-white/25 hover:bg-white/45"
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={next}
              disabled={current === total - 1}
              className="inline-flex items-center gap-1 rounded-lg bg-[#C9A227] px-3 py-1.5 text-xs font-semibold text-[#1F1A1D] shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Next slide"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Right Actions: Fullscreen + Print/PDF */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#F6E9EE] hover:bg-white/10"
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              title="Toggle fullscreen (F)"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3C04A]/50 bg-[#E3C04A]/18 px-3 py-1.5 text-xs font-semibold text-[#F6E9EE] hover:bg-[#C9A227]/30"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save as PDF</span>
            </button>
          </div>
        </div>

        {/* Slide Jump Overview Overlay */}
        {showOverview && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm print:hidden">
            <div className="w-full max-w-3xl rounded-2xl border border-white/20 bg-[#3D0D1D] p-5 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-bold text-white">
                  Jump to Slide
                </h3>
                <button
                  type="button"
                  onClick={() => setShowOverview(false)}
                  className="rounded-lg p-1 text-[#FBF5DD] hover:bg-white/10"
                  aria-label="Close slide overview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {SLIDE_META.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      goTo(idx);
                      setShowOverview(false);
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                      idx === current
                        ? "border-[#E3C04A] bg-[#E3C04A]/20 text-white"
                        : "border-white/10 bg-white/5 text-[#F6E9EE] hover:bg-white/10"
                    }`}
                  >
                    <span className="font-mono text-xs font-bold text-[#E3C04A]">
                      {s.section}
                    </span>
                    <span className="truncate text-xs font-semibold">
                      {s.shortTitle}
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-4 flex items-center justify-between text-[11px] text-[#F6E9EE]/75">
                <span className="inline-flex items-center gap-1">
                  <ArrowLeft className="h-3 w-3" />
                  <ArrowRight className="h-3 w-3" />
                  Arrow keys, Space, or swipe to navigate
                </span>
                <span>Press F for Fullscreen</span>
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
