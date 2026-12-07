import type { DatasetKey, UserRole } from "@/db/schema";

export interface DatasetColumnDef {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
  type?: "string" | "number" | "date" | "time" | "boolean" | "email" | "semicolon_list";
}

export interface DatasetConfig {
  key: DatasetKey;
  label: string;
  description: string;
  uniqueDescription: string;
  columns: DatasetColumnDef[];
  allowedImportRoles: UserRole[];
  allowedViewRoles: UserRole[];
}

export const DATASET_CONFIGS: Record<DatasetKey, DatasetConfig> = {
  departments: {
    key: "departments",
    label: "Departments",
    description: "Academic and administrative departments with HOD info",
    uniqueDescription: "Unique by department_code",
    allowedImportRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
    allowedViewRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"],
    columns: [
      { key: "department_code", label: "department_code", required: true, aliases: ["code", "dept_code", "department code", "dept code"] },
      { key: "department_name", label: "department_name", required: true, aliases: ["name", "dept_name", "department", "department name"] },
      { key: "hod_name", label: "hod_name", required: false, aliases: ["hod", "head", "hod name"] },
      { key: "hod_email", label: "hod_email", required: false, aliases: ["email", "hod email"], type: "email" },
    ],
  },
  students: {
    key: "students",
    label: "Students",
    description: "Student directory (automatically creates student login accounts with forced password change)",
    uniqueDescription: "Unique by roll_number",
    allowedImportRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
    allowedViewRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "SECURITY"],
    columns: [
      { key: "roll_number", label: "roll_number", required: true, aliases: ["roll", "rollno", "roll_no", "roll number", "usn", "reg_no"] },
      { key: "full_name", label: "full_name", required: true, aliases: ["name", "student_name", "full name", "student name"] },
      { key: "department", label: "department", required: true, aliases: ["dept", "branch", "department_name"] },
      { key: "year", label: "year", required: true, aliases: ["yr", "academic_year", "semester", "sem"] },
      { key: "section", label: "section", required: true, aliases: ["sec", "division", "div"] },
      { key: "phone", label: "phone", required: false, aliases: ["mobile", "contact", "student_phone", "phone_number"] },
      { key: "email", label: "email", required: false, aliases: ["mail", "student_email", "email_id"], type: "email" },
      { key: "parent_phone", label: "parent_phone", required: false, aliases: ["parent_mobile", "guardian_phone", "parent phone", "parent_contact"] },
    ],
  },
  staff: {
    key: "staff",
    label: "Staff",
    description: "Faculty and campus staff master directory",
    uniqueDescription: "Unique by employee_id",
    allowedImportRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
    allowedViewRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"],
    columns: [
      { key: "employee_id", label: "employee_id", required: true, aliases: ["emp_id", "staff_id", "employee id", "id"] },
      { key: "full_name", label: "full_name", required: true, aliases: ["name", "staff_name", "faculty_name", "full name"] },
      { key: "department", label: "department", required: true, aliases: ["dept", "department_name"] },
      { key: "designation", label: "designation", required: false, aliases: ["title", "role", "position"] },
      { key: "phone", label: "phone", required: false, aliases: ["mobile", "contact", "phone_number"] },
      { key: "email", label: "email", required: false, aliases: ["mail", "staff_email", "email_id"], type: "email" },
    ],
  },
  latecomers: {
    key: "latecomers",
    label: "Latecomers",
    description: "Late arrival logs (department auto-filled from student record; notifies HOD on threshold)",
    uniqueDescription: "Unique check by roll_number + date + arrival_time",
    allowedImportRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"],
    allowedViewRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "SECURITY"],
    columns: [
      { key: "roll_number", label: "roll_number", required: true, aliases: ["roll", "roll_no", "roll number", "usn"] },
      { key: "date", label: "date", required: true, aliases: ["arrival_date", "late_date"], type: "date" },
      { key: "arrival_time", label: "arrival_time", required: true, aliases: ["time", "arrival time", "in_time"], type: "time" },
      { key: "reason", label: "reason", required: false, aliases: ["remarks", "note"] },
      { key: "id_card_collected", label: "id_card_collected", required: false, aliases: ["id_collected", "collected"], type: "boolean" },
      { key: "id_card_collected_time", label: "id_card_collected_time", required: false, aliases: ["collected_time"], type: "time" },
      { key: "id_card_returned", label: "id_card_returned", required: false, aliases: ["id_returned", "returned"], type: "boolean" },
      { key: "id_card_returned_time", label: "id_card_returned_time", required: false, aliases: ["returned_time"], type: "time" },
    ],
  },
  classrooms: {
    key: "classrooms",
    label: "Classrooms & Labs",
    description: "Rooms, labs, and seminar rooms grouped by block & floor",
    uniqueDescription: "Unique by room_number_or_name within a block_name",
    allowedImportRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
    allowedViewRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF"],
    columns: [
      { key: "block_name", label: "block_name", required: true, aliases: ["block", "building", "block name"] },
      { key: "floor", label: "floor", required: true, aliases: ["floor_no", "level"] },
      { key: "room_number_or_name", label: "room_number_or_name", required: true, aliases: ["room", "room_no", "room_number", "room_name", "room number"] },
      { key: "type", label: "type", required: true, aliases: ["room_type", "category"] },
      { key: "seating_capacity", label: "seating_capacity", required: true, aliases: ["capacity", "seats", "seating capacity"], type: "number" },
      { key: "facilities", label: "facilities", required: false, aliases: ["amenities", "equipment"], type: "semicolon_list" },
    ],
  },
  halls: {
    key: "halls",
    label: "Halls",
    description: "Auditoriums and seminar halls available for booking & events",
    uniqueDescription: "Unique by hall_name within a block",
    allowedImportRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
    allowedViewRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF", "EVENT_COORDINATOR"],
    columns: [
      { key: "hall_name", label: "hall_name", required: true, aliases: ["name", "hall", "hall name"] },
      { key: "block", label: "block", required: true, aliases: ["block_name", "location", "building"] },
      { key: "capacity", label: "capacity", required: true, aliases: ["seating_capacity", "seats"], type: "number" },
      { key: "facilities", label: "facilities", required: false, aliases: ["amenities", "equipment"], type: "semicolon_list" },
    ],
  },
  timetables: {
    key: "timetables",
    label: "Timetable",
    description: "Scheduled classes per room, day, and time slot",
    uniqueDescription: "Unique by room + day + start_time",
    allowedImportRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN"],
    allowedViewRoles: ["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF"],
    columns: [
      { key: "room", label: "room", required: true, aliases: ["room_number", "room_name", "classroom"] },
      { key: "day", label: "day", required: true, aliases: ["weekday", "day_of_week"] },
      { key: "start_time", label: "start_time", required: true, aliases: ["start", "from", "start time"], type: "time" },
      { key: "end_time", label: "end_time", required: true, aliases: ["end", "to", "end time"], type: "time" },
      { key: "class", label: "class", required: true, aliases: ["class_name", "course", "subject", "batch"] },
      { key: "faculty", label: "faculty", required: true, aliases: ["teacher", "instructor", "staff"] },
    ],
  },
};

export const DATASET_KEYS = Object.keys(DATASET_CONFIGS) as DatasetKey[];

export function canImportDataset(role: UserRole, dataset: DatasetKey): boolean {
  return DATASET_CONFIGS[dataset].allowedImportRoles.includes(role);
}

export function canViewDataset(role: UserRole, dataset: DatasetKey): boolean {
  return DATASET_CONFIGS[dataset].allowedViewRoles.includes(role);
}

export function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function autoMapHeaders(
  fileHeaders: string[],
  dataset: DatasetKey
): Record<string, string> {
  const cfg = DATASET_CONFIGS[dataset];
  const mapping: Record<string, string> = {};
  const normalizedFileHeaders = fileHeaders.map((h) => ({
    original: h,
    norm: normalizeHeader(h),
    clean: h.trim().toLowerCase(),
  }));

  for (const col of cfg.columns) {
    const exact = normalizedFileHeaders.find(
      (fh) => fh.norm === col.key || fh.clean === col.key.replace(/_/g, " ")
    );
    if (exact) {
      mapping[col.key] = exact.original;
      continue;
    }
    const aliasMatch = normalizedFileHeaders.find((fh) =>
      col.aliases.some(
        (al) => fh.norm === normalizeHeader(al) || fh.clean === al.toLowerCase()
      )
    );
    if (aliasMatch) {
      mapping[col.key] = aliasMatch.original;
    }
  }
  return mapping;
}

/**
 * Accepts DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, YYYY/MM/DD, and Excel serial dates.
 * Returns normalized YYYY-MM-DD or null.
 */
export function parseFlexibleDate(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number" && Number.isFinite(val)) {
    // Excel serial date (days since 1899-12-30)
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const da = Number(m[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
    }
    return null;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const da = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
    }
    return null;
  }

  return null;
}

/**
 * Accepts 12h (e.g. 9:30 AM, 01:15 pm) and 24h (e.g. 9:30, 14:45, 14:45:00),
 * and Excel fractional day numbers (0..1). Returns normalized HH:mm or null.
 */
export function parseFlexibleTime(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number" && Number.isFinite(val)) {
    const frac = val % 1;
    const totalMinutes = Math.round(frac * 24 * 60);
    const hh = Math.floor(totalMinutes / 60) % 24;
    const mm = totalMinutes % 60;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
  const s = String(val).trim();
  if (!s) return null;

  // 12-hour format
  const m12 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (m12) {
    let hh = Number(m12[1]);
    const mm = Number(m12[2]);
    const ampm = m12[3].toUpperCase();
    if (hh < 1 || hh > 12 || mm < 0 || mm > 59) return null;
    if (ampm === "PM" && hh !== 12) hh += 12;
    if (ampm === "AM" && hh === 12) hh = 0;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }

  // 24-hour format
  const m24 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const hh = Number(m24[1]);
    const mm = Number(m24[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }

  return null;
}

export function parseFlexibleBoolean(val: unknown): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const s = String(val ?? "").trim().toLowerCase();
  return ["true", "yes", "y", "1", "collected", "returned"].includes(s);
}

const DAY_MAP: Record<string, string> = {
  mon: "Mon",
  monday: "Mon",
  tue: "Tue",
  tuesday: "Tue",
  wed: "Wed",
  wednesday: "Wed",
  thu: "Thu",
  thursday: "Thu",
  fri: "Fri",
  friday: "Fri",
  sat: "Sat",
  saturday: "Sat",
  sun: "Sun",
  sunday: "Sun",
};

export function normalizeDay(val: unknown): string | null {
  const s = String(val ?? "").trim().toLowerCase();
  return DAY_MAP[s] ?? null;
}

export function getDuplicateKey(
  dataset: DatasetKey,
  row: Record<string, string>
): string {
  switch (dataset) {
    case "departments":
      return (row.department_code ?? "").trim().toUpperCase();
    case "students":
      return (row.roll_number ?? "").trim().toUpperCase();
    case "staff":
      return (row.employee_id ?? "").trim().toUpperCase();
    case "latecomers": {
      const d = parseFlexibleDate(row.date) ?? row.date ?? "";
      const t = parseFlexibleTime(row.arrival_time) ?? row.arrival_time ?? "";
      return `${(row.roll_number ?? "").trim().toUpperCase()}__${d}__${t}`;
    }
    case "classrooms":
      return `${(row.block_name ?? "").trim().toUpperCase()}__${(row.room_number_or_name ?? "").trim().toUpperCase()}`;
    case "halls":
      return `${(row.block ?? "").trim().toUpperCase()}__${(row.hall_name ?? "").trim().toUpperCase()}`;
    case "timetables": {
      const day = normalizeDay(row.day) ?? row.day ?? "";
      const st = parseFlexibleTime(row.start_time) ?? row.start_time ?? "";
      return `${(row.room ?? "").trim().toUpperCase()}__${day}__${st}`;
    }
  }
}

export function validateMappedRow(
  dataset: DatasetKey,
  row: Record<string, string>
): Record<string, string> {
  const cfg = DATASET_CONFIGS[dataset];
  const errors: Record<string, string> = {};

  for (const col of cfg.columns) {
    const val = (row[col.key] ?? "").trim();
    if (col.required && !val) {
      errors[col.key] = `${col.label} is required`;
      continue;
    }
    if (!val) continue;

    if (col.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      errors[col.key] = "Invalid email format";
    } else if (col.type === "number") {
      const n = Number(val);
      if (!Number.isFinite(n) || n <= 0) {
        errors[col.key] = "Must be a positive number";
      }
    } else if (col.type === "date") {
      if (!parseFlexibleDate(val)) {
        errors[col.key] = "Use DD-MM-YYYY or YYYY-MM-DD";
      }
    } else if (col.type === "time") {
      if (!parseFlexibleTime(val)) {
        errors[col.key] = "Use 24h (14:30) or 12h (2:30 PM)";
      }
    }
  }

  if (dataset === "timetables" && !errors.day) {
    if (!normalizeDay(row.day)) {
      errors.day = "Use Mon–Sun";
    }
  }
  if (dataset === "timetables" && !errors.start_time && !errors.end_time) {
    const st = parseFlexibleTime(row.start_time);
    const et = parseFlexibleTime(row.end_time);
    if (st && et && st >= et) {
      errors.end_time = "End time must be after start time";
    }
  }

  return errors;
}
