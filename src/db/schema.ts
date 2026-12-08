import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  doublePrecision,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type UserRole =
  | "SUPER_ADMIN"
  | "CAMPUS_ADMIN"
  | "HOD"
  | "FACULTY_STAFF"
  | "STUDENT"
  | "SECURITY"
  | "MAINTENANCE"
  | "EVENT_COORDINATOR";

export interface GeofenceZoneConfig {
  id: string;
  name: string;
  type: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  maxCapacity: number;
}

export interface ClassPeriodConfig {
  id: string;
  name: string;
  startTime: string; // HH:mm (24h)
  endTime: string;   // HH:mm (24h)
  days: string[];    // ["Mon", "Tue", ...]
}

// ---------------------------------------------------------------------------
// BETTER AUTH CORE TABLES + CUSTOM CAMPUS FIELDS
// ---------------------------------------------------------------------------

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    // CampusOne fields
    role: text("role").$type<UserRole>().notNull().default("STUDENT"),
    departmentId: text("department_id"),
    departmentName: text("department_name"),
    rollNumber: text("roll_number"),
    employeeId: text("employee_id"),
    phone: text("phone"),
    designation: text("designation"),
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    locationConsent: boolean("location_consent").notNull().default(false),
  },
  (table) => [
    index("user_role_idx").on(table.role),
    index("user_department_idx").on(table.departmentName),
  ]
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)]
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ---------------------------------------------------------------------------
// PART 1: SETTINGS, INVITES, NOTIFICATIONS, AUDIT LOGS, DEPARTMENTS SHELL
// ---------------------------------------------------------------------------

export const departments = pgTable("departments", {
  id: text("id").primaryKey(),
  departmentCode: text("department_code").notNull().unique(),
  departmentName: text("department_name").notNull(),
  hodName: text("hod_name"),
  hodEmail: text("hod_email"),
  importBatchId: text("import_batch_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const campusSettings = pgTable("campus_settings", {
  id: text("id").primaryKey(), // always "default"
  campusName: text("campus_name").notNull().default("CampusOne"),
  supportEmail: text("support_email").notNull().default("support@campus.com"),
  timeZone: text("time_zone").notNull().default("Asia/Kolkata"),
  academicYear: text("academic_year").notNull().default("2026-2027"),
  maintenanceMode: boolean("maintenance_mode").notNull().default(false),
  emailOnInvite: boolean("email_on_invite").notNull().default(false),
  useGoogleForms: boolean("use_google_forms").notNull().default(true),
  lateThresholdCount: integer("late_threshold_count").notNull().default(3),
  lateThresholdDays: integer("late_threshold_days").notNull().default(30),
  defaultStudentPassword: text("default_student_password")
    .notNull()
    .default("Student@123"),
  geofenceType: text("geofence_type").notNull().default("circle"), // circle | polygon
  geofenceCenterLat: doublePrecision("geofence_center_lat"),
  geofenceCenterLng: doublePrecision("geofence_center_lng"),
  geofenceRadiusMeters: integer("geofence_radius_meters").notNull().default(350),
  geofencePolygon: jsonb("geofence_polygon")
    .$type<Array<{ lat: number; lng: number }>>()
    .notNull()
    .default([]),
  geofenceZones: jsonb("geofence_zones")
    .$type<GeofenceZoneConfig[]>()
    .notNull()
    .default([]),
  classPeriods: jsonb("class_periods")
    .$type<ClassPeriodConfig[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const invites = pgTable(
  "invites",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    role: text("role").$type<UserRole>().notNull(),
    departmentName: text("department_name"),
    token: text("token").notNull().unique(),
    status: text("status")
      .$type<"PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED">()
      .notNull()
      .default("PENDING"),
    invitedById: text("invited_by_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    invitedByName: text("invited_by_name").notNull(),
    acceptedUserId: text("accepted_user_id"),
    expiresAt: timestamp("expires_at").notNull(),
    acceptedAt: timestamp("accepted_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("invites_email_idx").on(table.email),
    index("invites_status_idx").on(table.status),
  ]
);

export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    message: text("message").notNull(),
    type: text("type")
      .$type<"info" | "success" | "warning" | "error">()
      .notNull()
      .default("info"),
    read: boolean("read").notNull().default(false),
    link: text("link"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("notifications_user_read_idx").on(table.userId, table.read),
    index("notifications_created_idx").on(table.createdAt),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id"),
    actorName: text("actor_name").notNull(),
    actorEmail: text("actor_email"),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    module: text("module").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    details: jsonb("details").$type<Record<string, unknown>>().default({}),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_module_idx").on(table.module),
    index("audit_logs_action_idx").on(table.action),
    index("audit_logs_created_idx").on(table.createdAt),
  ]
);

// ---------------------------------------------------------------------------
// PART 2: MASTER DATA & BULK IMPORT TABLES
// ---------------------------------------------------------------------------

export type DatasetKey =
  | "departments"
  | "students"
  | "staff"
  | "latecomers"
  | "classrooms"
  | "halls"
  | "timetables";

export const students = pgTable(
  "students",
  {
    id: text("id").primaryKey(),
    rollNumber: text("roll_number").notNull().unique(),
    fullName: text("full_name").notNull(),
    department: text("department").notNull(),
    year: text("year").notNull(),
    section: text("section").notNull(),
    phone: text("phone"),
    email: text("email"),
    parentPhone: text("parent_phone"),
    userId: text("user_id"),
    importBatchId: text("import_batch_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("students_dept_idx").on(table.department),
    index("students_year_sec_idx").on(table.year, table.section),
    index("students_batch_idx").on(table.importBatchId),
  ]
);

export const staff = pgTable(
  "staff",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id").notNull().unique(),
    fullName: text("full_name").notNull(),
    department: text("department").notNull(),
    designation: text("designation"),
    phone: text("phone"),
    email: text("email"),
    userId: text("user_id"),
    importBatchId: text("import_batch_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("staff_dept_idx").on(table.department),
    index("staff_batch_idx").on(table.importBatchId),
  ]
);

export const latecomers = pgTable(
  "latecomers",
  {
    id: text("id").primaryKey(),
    rollNumber: text("roll_number").notNull(),
    studentName: text("student_name"),
    department: text("department").notNull(),
    year: text("year"),
    section: text("section"),
    date: text("date").notNull(), // YYYY-MM-DD
    arrivalTime: text("arrival_time").notNull(), // HH:mm
    reason: text("reason"),
    status: text("status")
      .$type<"LATE_RECORDED" | "ID_COLLECTED" | "ID_RETURNED">()
      .notNull()
      .default("LATE_RECORDED"),
    idCardCollected: boolean("id_card_collected").notNull().default(false),
    idCardCollectedTime: text("id_card_collected_time"),
    idCardReturned: boolean("id_card_returned").notNull().default(false),
    idCardReturnedTime: text("id_card_returned_time"),
    recordedById: text("recorded_by_id"),
    importBatchId: text("import_batch_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("latecomers_roll_idx").on(table.rollNumber),
    index("latecomers_dept_idx").on(table.department),
    index("latecomers_date_idx").on(table.date),
    index("latecomers_status_idx").on(table.status),
    index("latecomers_batch_idx").on(table.importBatchId),
  ]
);

export const classrooms = pgTable(
  "classrooms",
  {
    id: text("id").primaryKey(),
    blockName: text("block_name").notNull(),
    floor: text("floor").notNull(),
    roomNumberOrName: text("room_number_or_name").notNull(),
    type: text("type").notNull().default("classroom"), // classroom | lab | seminar room
    seatingCapacity: integer("seating_capacity").notNull(),
    facilities: jsonb("facilities").$type<string[]>().notNull().default([]),
    departmentOwner: text("department_owner"),
    importBatchId: text("import_batch_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("classrooms_block_room_uidx").on(
      table.blockName,
      table.roomNumberOrName
    ),
    index("classrooms_block_idx").on(table.blockName),
    index("classrooms_batch_idx").on(table.importBatchId),
  ]
);

export const halls = pgTable(
  "halls",
  {
    id: text("id").primaryKey(),
    hallName: text("hall_name").notNull(),
    block: text("block").notNull(),
    capacity: integer("capacity").notNull(),
    facilities: jsonb("facilities").$type<string[]>().notNull().default([]),
    importBatchId: text("import_batch_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("halls_block_name_uidx").on(table.block, table.hallName),
    index("halls_batch_idx").on(table.importBatchId),
  ]
);

export const timetables = pgTable(
  "timetables",
  {
    id: text("id").primaryKey(),
    room: text("room").notNull(),
    day: text("day").notNull(), // Mon, Tue, Wed, Thu, Fri, Sat, Sun
    startTime: text("start_time").notNull(), // HH:mm
    endTime: text("end_time").notNull(), // HH:mm
    className: text("class_name").notNull(),
    faculty: text("faculty").notNull(),
    importBatchId: text("import_batch_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("timetables_room_day_idx").on(table.room, table.day),
    index("timetables_batch_idx").on(table.importBatchId),
  ]
);

export const importBatches = pgTable(
  "import_batches",
  {
    id: text("id").primaryKey(),
    dataset: text("dataset").$type<DatasetKey>().notNull(),
    fileName: text("file_name").notNull(),
    duplicateMode: text("duplicate_mode").$type<"skip" | "update">().notNull(),
    totalRows: integer("total_rows").notNull().default(0),
    insertedCount: integer("inserted_count").notNull().default(0),
    updatedCount: integer("updated_count").notNull().default(0),
    skippedCount: integer("skipped_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    createdUserIds: jsonb("created_user_ids").$type<string[]>().notNull().default([]),
    status: text("status").$type<"COMPLETED" | "UNDONE">().notNull().default("COMPLETED"),
    importedById: text("imported_by_id").notNull(),
    importedByName: text("imported_by_name").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    undoneAt: timestamp("undone_at"),
  },
  (table) => [index("import_batches_created_idx").on(table.createdAt)]
);

// ---------------------------------------------------------------------------
// PART 3: HALL BOOKINGS (MODULE 3)
// ---------------------------------------------------------------------------

export const hallBookings = pgTable(
  "hall_bookings",
  {
    id: text("id").primaryKey(),
    hallId: text("hall_id")
      .notNull()
      .references(() => halls.id, { onDelete: "cascade" }),
    hallName: text("hall_name").notNull(),
    block: text("block").notNull(),
    requesterId: text("requester_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    requesterName: text("requester_name").notNull(),
    requesterEmail: text("requester_email").notNull(),
    requesterDepartment: text("requester_department"),
    purpose: text("purpose").notNull(),
    date: text("date").notNull(), // YYYY-MM-DD
    startTime: text("start_time").notNull(), // HH:mm
    endTime: text("end_time").notNull(), // HH:mm
    expectedParticipants: integer("expected_participants").notNull(),
    status: text("status")
      .$type<"PENDING" | "APPROVED" | "DECLINED" | "CANCELLED">()
      .notNull()
      .default("PENDING"),
    decidedById: text("decided_by_id"),
    decidedByName: text("decided_by_name"),
    decisionReason: text("decision_reason"),
    decidedAt: timestamp("decided_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("hall_bookings_hall_date_idx").on(table.hallId, table.date),
    index("hall_bookings_status_idx").on(table.status),
    index("hall_bookings_dept_idx").on(table.requesterDepartment),
  ]
);

// ---------------------------------------------------------------------------
// PART 4: GATE PASSES & GEO-FENCING (MODULE 4)
// ---------------------------------------------------------------------------

export type GatePassStatus =
  | "pending"
  | "approved"
  | "declined"
  | "cancelled"
  | "out"
  | "returned"
  | "expired"
  | "overdue";

export type GatePassType =
  | "early_leave"
  | "medical"
  | "official_duty"
  | "personal"
  | "emergency";

export interface GeoJsonPolygon {
  type: "Polygon";
  coordinates: number[][][];
}

export const gatePasses = pgTable(
  "gate_passes",
  {
    id: text("id").primaryKey(),
    passNumber: text("pass_number").notNull().unique(), // e.g. GP-2026-000123
    requesterId: text("requester_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    requesterName: text("requester_name").notNull(),
    requesterEmail: text("requester_email").notNull(),
    requesterPhoto: text("requester_photo"),
    rollNumber: text("roll_number"),
    requesterType: text("requester_type")
      .$type<"student" | "staff">()
      .notNull(),
    departmentId: text("department_id"),
    departmentName: text("department_name"),
    classGroupId: text("class_group_id"),
    passType: text("pass_type").$type<GatePassType>().notNull(),
    reason: text("reason").notNull(),
    parentContact: text("parent_contact"),
    outTimeRequested: timestamp("out_time_requested").notNull(),
    expectedReturnTime: timestamp("expected_return_time"),
    status: text("status")
      .$type<GatePassStatus>()
      .notNull()
      .default("pending"),
    approverId: text("approver_id"),
    approverName: text("approver_name"),
    decisionReason: text("decision_reason"),
    approvedAt: timestamp("approved_at"),
    qrSecret: text("qr_secret").notNull(),
    actualOutTime: timestamp("actual_out_time"),
    actualInTime: timestamp("actual_in_time"),
    outScannedBy: text("out_scanned_by"),
    inScannedBy: text("in_scanned_by"),
    overdueNotifiedAt: timestamp("overdue_notified_at"),
    expiredNotifiedAt: timestamp("expired_notified_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("gate_passes_requester_idx").on(table.requesterId),
    index("gate_passes_status_idx").on(table.status),
    index("gate_passes_dept_idx").on(table.departmentName),
    index("gate_passes_out_req_idx").on(table.outTimeRequested),
  ]
);

export const geoFences = pgTable(
  "geo_fences",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    type: text("type").$type<"campus_boundary" | "gate">().notNull(),
    polygon: jsonb("polygon").$type<GeoJsonPolygon>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdById: text("created_by_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("geo_fences_type_idx").on(table.type, table.isActive)]
);

export const campusZones = pgTable(
  "campus_zones",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    polygon: jsonb("polygon").$type<GeoJsonPolygon>().notNull(),
    capacity: integer("capacity").notNull(),
    amberThresholdPct: integer("amber_threshold_pct").notNull().default(60),
    redThresholdPct: integer("red_threshold_pct").notNull().default(85),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("campus_zones_active_idx").on(table.isActive)]
);

export const locationPings = pgTable(
  "location_pings",
  {
    id: text("id").primaryKey(),
    userHash: text("user_hash").notNull(),
    zoneId: text("zone_id"),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    accuracyM: doublePrecision("accuracy_m").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("location_pings_user_hash_idx").on(table.userHash),
    index("location_pings_zone_idx").on(table.zoneId),
    index("location_pings_created_idx").on(table.createdAt),
  ]
);

export const gateLogs = pgTable(
  "gate_logs",
  {
    id: text("id").primaryKey(),
    gatePassId: text("gate_pass_id")
      .notNull()
      .references(() => gatePasses.id, { onDelete: "cascade" }),
    passNumber: text("pass_number").notNull(),
    direction: text("direction").$type<"out" | "in">().notNull(),
    scannedBy: text("scanned_by").notNull(),
    scannedByName: text("scanned_by_name").notNull(),
    scannerLat: doublePrecision("scanner_lat"),
    scannerLng: doublePrecision("scanner_lng"),
    scannerAccuracyM: doublePrecision("scanner_accuracy_m"),
    manualOverride: boolean("manual_override").notNull().default(false),
    overrideReason: text("override_reason"),
    result: text("result").$type<"allowed" | "rejected">().notNull(),
    rejectReason: text("reject_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("gate_logs_pass_idx").on(table.gatePassId),
    index("gate_logs_created_idx").on(table.createdAt),
  ]
);

export const gateSettings = pgTable("gate_settings", {
  id: text("id").primaryKey(), // always "default"
  gateOpenTime: text("gate_open_time").notNull().default("06:00"),
  gateCloseTime: text("gate_close_time").notNull().default("22:00"),
  maxPassDurationHours: integer("max_pass_duration_hours").notNull().default(12),
  gpsMaxAccuracyM: integer("gps_max_accuracy_m").notNull().default(50),
  qrRotationSeconds: integer("qr_rotation_seconds").notNull().default(30),
  campusCenterLat: doublePrecision("campus_center_lat"),
  campusCenterLng: doublePrecision("campus_center_lng"),
  defaultZoom: integer("default_zoom").notNull().default(16),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// PART 5: COLLEGE EVENT MANAGEMENT (MODULE 5)
// ---------------------------------------------------------------------------

export type EventStatus = "PENDING" | "APPROVED" | "REJECTED" | "CLOSED";
export type EventAttendanceStatus = "REGISTERED" | "PRESENT" | "ABSENT";

export interface TeamMemberInfo {
  name: string;
  rollNumber: string;
  department: string;
  year: string;
}

export interface CertificateTemplateConfig {
  title: string;
  signatory1Name: string;
  signatory1Title: string;
  signatory2Name: string;
  signatory2Title: string;
  logoText: string;
  sealText: string;
  themeColor: string;
}

export interface ExamDepartmentRange {
  department: string;
  startRoll: string;
  endRoll: string;
}

export interface ExamBenchAssignment {
  benchNumber: number;
  row: number;
  col: number;
  seats: Array<{
    seatIndex: number;
    rollNumber: string;
    department: string;
  }>;
}

export const events = pgTable(
  "events",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    type: text("type").notNull(),
    department: text("department").notNull(),
    date: text("date").notNull(), // YYYY-MM-DD
    startTime: text("start_time").notNull(), // HH:mm
    endTime: text("end_time").notNull(), // HH:mm
    expectedParticipants: integer("expected_participants").notNull(),
    participationMode: text("participation_mode")
      .$type<"individual" | "team">()
      .notNull()
      .default("individual"),
    teamSizeMin: integer("team_size_min").notNull().default(1),
    teamSizeMax: integer("team_size_max").notNull().default(1),
    organiserId: text("organiser_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organiserName: text("organiser_name").notNull(),
    organiserEmail: text("organiser_email").notNull(),
    organiserContact: text("organiser_contact").notNull(),
    status: text("status")
      .$type<EventStatus>()
      .notNull()
      .default("PENDING"),
    decidedById: text("decided_by_id"),
    decidedByName: text("decided_by_name"),
    decisionReason: text("decision_reason"),
    decidedAt: timestamp("decided_at"),
    hallId: text("hall_id"),
    hallName: text("hall_name"),
    hallBookingId: text("hall_booking_id"),
    registrationFormSlug: text("registration_form_slug").unique(),
    registrationProvider: text("registration_provider")
      .$type<"google_form" | "builtin">()
      .notNull()
      .default("builtin"),
    registrationFormUrl: text("registration_form_url"),
    registrationResponsesUrl: text("registration_responses_url"),
    googleRegFormId: text("google_reg_form_id"),
    googleRegResponderUri: text("google_reg_responder_uri"),
    googleRegEditUrl: text("google_reg_edit_url"),
    googleRegError: text("google_reg_error"),
    googleFbFormId: text("google_fb_form_id"),
    googleFbResponderUri: text("google_fb_responder_uri"),
    googleFbEditUrl: text("google_fb_edit_url"),
    googleFbError: text("google_fb_error"),
    lastSyncedAt: timestamp("last_synced_at"),
    reminder1dSent: boolean("reminder_1d_sent").notNull().default(false),
    reminder1hSent: boolean("reminder_1h_sent").notNull().default(false),
    closedAt: timestamp("closed_at"),
    certificateTemplate: jsonb("certificate_template")
      .$type<CertificateTemplateConfig>()
      .notNull()
      .default({
        title: "Certificate of Participation",
        signatory1Name: "Event Coordinator",
        signatory1Title: "Coordinator",
        signatory2Name: "Head of Department",
        signatory2Title: "HOD",
        logoText: "CampusOne",
        sealText: "VERIFIED",
        themeColor: "#7A1F3D",
      }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("events_dept_idx").on(table.department),
    index("events_date_idx").on(table.date),
    index("events_status_idx").on(table.status),
  ]
);

export const eventRegistrations = pgTable(
  "event_registrations",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    name: text("name").notNull(),
    rollNumber: text("roll_number").notNull(),
    department: text("department").notNull(),
    year: text("year").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    teamName: text("team_name"),
    teamSize: integer("team_size").notNull().default(1),
    teamMembers: jsonb("team_members")
      .$type<TeamMemberInfo[]>()
      .notNull()
      .default([]),
    leaderContact: text("leader_contact"),
    qrToken: text("qr_token").notNull().unique(),
    attendanceStatus: text("attendance_status")
      .$type<EventAttendanceStatus>()
      .notNull()
      .default("REGISTERED"),
    attendanceMarkedAt: timestamp("attendance_marked_at"),
    attendanceMarkedById: text("attendance_marked_by_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("event_reg_event_idx").on(table.eventId),
    index("event_reg_roll_idx").on(table.rollNumber),
    index("event_reg_dept_idx").on(table.department),
  ]
);

export const eventFeedbackForms = pgTable("event_feedback_forms", {
  id: text("id").primaryKey(),
  eventId: text("event_id")
    .notNull()
    .unique()
    .references(() => events.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  provider: text("provider")
    .$type<"google_form" | "builtin">()
    .notNull()
    .default("builtin"),
  formUrl: text("form_url").notNull(),
  topics: jsonb("topics").$type<string[]>().notNull().default([]),
  ratingQuestions: jsonb("rating_questions")
    .$type<string[]>()
    .notNull()
    .default([]),
  openQuestions: jsonb("open_questions").$type<string[]>().notNull().default([]),
  sentToCount: integer("sent_to_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const eventFeedbackResponses = pgTable(
  "event_feedback_responses",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    feedbackFormId: text("feedback_form_id")
      .notNull()
      .references(() => eventFeedbackForms.id, { onDelete: "cascade" }),
    respondentName: text("respondent_name"),
    respondentEmail: text("respondent_email"),
    overallRating: integer("overall_rating").notNull(),
    questionRatings: jsonb("question_ratings")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    openAnswers: jsonb("open_answers")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    comments: text("comments"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("event_fb_resp_event_idx").on(table.eventId)]
);

export const certificates = pgTable(
  "certificates",
  {
    id: text("id").primaryKey(),
    certificateCode: text("certificate_code").notNull().unique(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    registrationId: text("registration_id")
      .notNull()
      .references(() => eventRegistrations.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    participantName: text("participant_name").notNull(),
    rollNumber: text("roll_number").notNull(),
    department: text("department").notNull(),
    eventTitle: text("event_title").notNull(),
    eventDate: text("event_date").notNull(),
    templateSnapshot: jsonb("template_snapshot")
      .$type<CertificateTemplateConfig>()
      .notNull(),
    issuedAt: timestamp("issued_at").notNull().defaultNow(),
  },
  (table) => [
    index("certificates_event_idx").on(table.eventId),
    index("certificates_user_idx").on(table.userId),
    index("certificates_roll_idx").on(table.rollNumber),
  ]
);

export const examSeatingCharts = pgTable(
  "exam_seating_charts",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id"),
    title: text("title").notNull(),
    roomName: text("room_name").notNull(),
    totalBenches: integer("total_benches").notNull(),
    columns: integer("columns").notNull().default(3),
    seatsPerBench: integer("seats_per_bench").notNull().default(2),
    departmentRanges: jsonb("department_ranges")
      .$type<ExamDepartmentRange[]>()
      .notNull(),
    grid: jsonb("grid").$type<ExamBenchAssignment[]>().notNull(),
    createdById: text("created_by_id").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("exam_seating_created_idx").on(table.createdAt)]
);

export type ComplaintCategory =
  | "Electrical"
  | "Plumbing"
  | "IT/Network"
  | "Furniture"
  | "Cleaning"
  | "Civil"
  | "Lab equipment"
  | "Other";

export type ComplaintPriority = "HIGH" | "LOW";

export type ComplaintStatus =
  | "SUBMITTED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED"
  | "REOPENED";

export const complaints = pgTable(
  "complaints",
  {
    id: text("id").primaryKey(),
    ticketNumber: text("ticket_number").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    category: text("category").$type<ComplaintCategory>().notNull(),
    blockName: text("block_name").notNull(),
    floor: text("floor").notNull(),
    roomNumberOrName: text("room_number_or_name").notNull(),
    classroomId: text("classroom_id"),
    departmentName: text("department_name").notNull(),
    priority: text("priority").$type<ComplaintPriority>().notNull().default("LOW"),
    status: text("status").$type<ComplaintStatus>().notNull().default("SUBMITTED"),
    photos: jsonb("photos").$type<string[]>().notNull().default([]),
    afterPhotos: jsonb("after_photos").$type<string[]>().notNull().default([]),
    complainantId: text("complainant_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    complainantName: text("complainant_name").notNull(),
    complainantEmail: text("complainant_email").notNull(),
    assignedToId: text("assigned_to_id"),
    assignedToName: text("assigned_to_name"),
    assignedDepartment: text("assigned_department"),
    resolutionNotes: text("resolution_notes"),
    resolvedAt: timestamp("resolved_at"),
    closedAt: timestamp("closed_at"),
    reopenedCount: integer("reopened_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("complaints_status_idx").on(table.status),
    index("complaints_category_idx").on(table.category),
    index("complaints_priority_idx").on(table.priority),
    index("complaints_dept_idx").on(table.departmentName),
    index("complaints_complainant_idx").on(table.complainantId),
    index("complaints_assigned_idx").on(table.assignedToId),
    index("complaints_block_idx").on(table.blockName),
  ]
);

export const complaintTimeline = pgTable(
  "complaint_timeline",
  {
    id: text("id").primaryKey(),
    complaintId: text("complaint_id")
      .notNull()
      .references(() => complaints.id, { onDelete: "cascade" }),
    status: text("status").$type<ComplaintStatus>().notNull(),
    actorId: text("actor_id").notNull(),
    actorName: text("actor_name").notNull(),
    actorRole: text("actor_role").notNull(),
    note: text("note"),
    photos: jsonb("photos").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("complaint_timeline_complaint_idx").on(table.complaintId),
    index("complaint_timeline_created_idx").on(table.createdAt),
  ]
);

// ---------------------------------------------------------------------------
// PART 7: 3D CAMPUS MAP BLOCKS
// ---------------------------------------------------------------------------

export type CampusBuildingKind =
  | "academic"
  | "garden"
  | "auditorium"
  | "stadium"
  | "football_ground"
  | "handball_court"
  | "hostel"
  | "parking"
  | "canteen"
  | "library"
  | "admin"
  | "default";

export const campusBlocks = pgTable("campus_blocks", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  shortCode: text("short_code").notNull(),
  landmarkCode: text("landmark_code"), // A..N on aerial campus map, null for unmapped/auxiliary
  buildingKind: text("building_kind")
    .$type<CampusBuildingKind>()
    .notNull()
    .default("academic"),
  mappedToBuildingId: text("mapped_to_building_id"), // e.g. day-block -> aided-block
  isLandmark: boolean("is_landmark").notNull().default(true),
  colorHex: text("color_hex").notNull(),
  floorsCount: integer("floors_count").notNull().default(6),
  capacity: integer("capacity").notNull().default(450),
  posX: doublePrecision("pos_x").notNull(),
  posZ: doublePrecision("pos_z").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
