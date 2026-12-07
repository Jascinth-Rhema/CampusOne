import type { UserRole } from "@/db/schema";

export const ALL_ROLES: UserRole[] = [
  "SUPER_ADMIN",
  "CAMPUS_ADMIN",
  "HOD",
  "FACULTY_STAFF",
  "EVENT_COORDINATOR",
  "SECURITY",
  "MAINTENANCE",
  "STUDENT",
];

export const ROLE_META: Record<
  UserRole,
  {
    label: string;
    shortLabel: string;
    level: number;
    badgeClass: string;
    needsDepartment: boolean;
    description: string;
  }
> = {
  SUPER_ADMIN: {
    label: "Super Admin",
    shortLabel: "Super Admin",
    level: 8,
    badgeClass:
      "bg-slate-900 text-white border-slate-700 dark:bg-sky-950/70 dark:text-sky-200 dark:border-sky-800",
    needsDepartment: false,
    description: "Full system control, users, master data, imports, settings & all reports",
  },
  CAMPUS_ADMIN: {
    label: "Campus Administrator",
    shortLabel: "Campus Admin",
    level: 7,
    badgeClass:
      "bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
    needsDepartment: false,
    description: "Monitor all modules, approve requests, all reports & imports",
  },
  HOD: {
    label: "HOD",
    shortLabel: "HOD",
    level: 6,
    badgeClass:
      "bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800",
    needsDepartment: true,
    description: "Department monitoring, approvals (halls, events, gate passes) & repeat-latecomer alerts",
  },
  FACULTY_STAFF: {
    label: "Faculty / Staff",
    shortLabel: "Faculty",
    level: 5,
    badgeClass:
      "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
    needsDepartment: true,
    description: "Submit requests, manage events, book halls, raise complaints, mentor gate pass approvals",
  },
  EVENT_COORDINATOR: {
    label: "Event Coordinator",
    shortLabel: "Coordinator",
    level: 4,
    badgeClass:
      "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800",
    needsDepartment: false,
    description: "Manage events, registrations, QR attendance, feedback & certificates",
  },
  SECURITY: {
    label: "Security Personnel",
    shortLabel: "Security",
    level: 3,
    badgeClass:
      "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
    needsDepartment: false,
    description: "Verify gate QR, track entry/exit, record latecomers, collect/return ID cards & live campus map",
  },
  MAINTENANCE: {
    label: "Maintenance Staff",
    shortLabel: "Maintenance",
    level: 2,
    badgeClass:
      "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
    needsDepartment: false,
    description: "View and resolve assigned campus maintenance complaints",
  },
  STUDENT: {
    label: "Student",
    shortLabel: "Student",
    level: 1,
    badgeClass:
      "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
    needsDepartment: true,
    description: "Apply for gate pass, register for events, view own late records, ID status & certificates",
  },
};

export function getInvitableRoles(inviterRole: UserRole): UserRole[] {
  if (inviterRole === "SUPER_ADMIN") {
    return ALL_ROLES;
  }
  if (inviterRole === "CAMPUS_ADMIN") {
    // Campus Administrator can invite non-admin roles (strictly below CAMPUS_ADMIN)
    return ALL_ROLES.filter((r) => ROLE_META[r].level < ROLE_META.CAMPUS_ADMIN.level);
  }
  return [];
}

export function canInviteRole(inviterRole: UserRole, targetRole: UserRole): boolean {
  return getInvitableRoles(inviterRole).includes(targetRole);
}

export type NavModuleKey =
  | "dashboard"
  | "latecomers"
  | "classrooms"
  | "halls"
  | "gatepass"
  | "events"
  | "complaints"
  | "blueprint"
  | "master_data"
  | "users"
  | "invites"
  | "audit_logs"
  | "settings";

export interface NavItem {
  key: NavModuleKey;
  label: string;
  href: string;
  icon: string;
  group: "core" | "modules" | "admin";
  roles: UserRole[];
  comingSoonInPart?: number;
}

export const NAV_ITEMS: NavItem[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: "LayoutDashboard",
    group: "core",
    roles: ALL_ROLES,
  },
  {
    key: "latecomers",
    label: "Latecomers",
    href: "/latecomers",
    icon: "ClockAlert",
    group: "modules",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "SECURITY", "STUDENT"],
  },
  {
    key: "classrooms",
    label: "Classrooms",
    href: "/classrooms",
    icon: "Building2",
    group: "modules",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF", "STUDENT"],
  },
  {
    key: "halls",
    label: "Hall Booking",
    href: "/halls",
    icon: "CalendarCheck2",
    group: "modules",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF", "EVENT_COORDINATOR"],
  },
  {
    key: "gatepass",
    label: "Gate Pass & Map",
    href: "/gate-pass",
    icon: "QrCode",
    group: "modules",
    roles: ALL_ROLES,
  },
  {
    key: "events",
    label: "Events",
    href: "/events",
    icon: "Sparkles",
    group: "modules",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF", "EVENT_COORDINATOR", "STUDENT"],
  },
  {
    key: "complaints",
    label: "Complaints",
    href: "/complaints",
    icon: "Wrench",
    group: "modules",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF", "MAINTENANCE"],
  },
  {
    key: "blueprint",
    label: "3D Campus Map",
    href: "/campus-map",
    icon: "Box",
    group: "modules",
    roles: ALL_ROLES,
  },
  {
    key: "master_data",
    label: "Bulk Import & Data",
    href: "/import",
    icon: "FileSpreadsheet",
    group: "admin",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "SECURITY"],
  },
  {
    key: "users",
    label: "Users",
    href: "/users",
    icon: "Users",
    group: "admin",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"],
  },
  {
    key: "invites",
    label: "Invites",
    href: "/users/invites",
    icon: "UserPlus",
    group: "admin",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
  },
  {
    key: "audit_logs",
    label: "Audit Logs",
    href: "/audit-logs",
    icon: "ShieldCheck",
    group: "admin",
    roles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
  },
  {
    key: "settings",
    label: "Settings",
    href: "/settings",
    icon: "Settings",
    group: "admin",
    roles: ["SUPER_ADMIN"],
  },
];

export function getNavForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
