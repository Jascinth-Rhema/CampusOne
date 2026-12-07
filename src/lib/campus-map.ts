import type { CampusBuildingKind } from "@/db/schema";

export type CrowdLevel = "NO_DATA" | "GREEN" | "AMBER" | "RED";

export interface DefaultBlockSpec {
  id: string;
  name: string;
  shortCode: string;
  landmarkCode: string | null;
  buildingKind: CampusBuildingKind;
  mappedToBuildingId: string | null;
  isLandmark: boolean;
  colorHex: string;
  floorsCount: number;
  capacity: number;
  posX: number;
  posZ: number;
  aliases: string[];
}

/**
 * SDNB Vaishnav College aerial campus layout specification.
 * Coordinates map to the Three.js campus ground plane (X left-to-right, Z back-to-front).
 */
export const DEFAULT_CAMPUS_BLOCKS: DefaultBlockSpec[] = [
  // Academic Cluster (Left & Center around Central Garden)
  {
    id: "it-block",
    name: "IT Block",
    shortCode: "IT",
    landmarkCode: "A",
    buildingKind: "academic",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#9333EA",
    floorsCount: 7,
    capacity: 500,
    posX: -12.5,
    posZ: -3.5,
    aliases: ["it block", "information technology", "it", "computer", "cse"],
  },
  {
    id: "aided-block",
    name: "Aided Block",
    shortCode: "AID",
    landmarkCode: "B",
    buildingKind: "academic",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#3B82F6",
    floorsCount: 7,
    capacity: 520,
    posX: -5.0,
    posZ: -4.2,
    aliases: ["aided block", "aided", "main block"],
  },
  {
    id: "autonomous-science-block",
    name: "Autonomous & Science Block",
    shortCode: "SCI",
    landmarkCode: "C",
    buildingKind: "academic",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#0284C7",
    floorsCount: 7,
    capacity: 520,
    posX: -12.5,
    posZ: 2.2,
    aliases: ["autonomous & science block", "autonomous", "science block", "science"],
  },
  {
    id: "smart-block",
    name: "Smart Block",
    shortCode: "SMT",
    landmarkCode: "D",
    buildingKind: "academic",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#0D9488",
    floorsCount: 6,
    capacity: 450,
    posX: -12.5,
    posZ: 8.0,
    aliases: ["smart block", "smart"],
  },
  {
    id: "commerce-block",
    name: "Commerce Block",
    shortCode: "COM",
    landmarkCode: "E",
    buildingKind: "academic",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#F97316",
    floorsCount: 6,
    capacity: 460,
    posX: -5.0,
    posZ: 8.0,
    aliases: ["commerce block", "commerce"],
  },
  {
    id: "block-f",
    name: "Academic Block F",
    shortCode: "BKF",
    landmarkCode: "F",
    buildingKind: "academic",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#6366F1",
    floorsCount: 6,
    capacity: 420,
    posX: 2.0,
    posZ: -3.0,
    aliases: ["academic block f", "block f"],
  },
  // Right Wing (Golden Jubilee + Main Auditorium)
  {
    id: "golden-jubilee-block",
    name: "Golden Jubilee Block",
    shortCode: "GJB",
    landmarkCode: "G",
    buildingKind: "academic",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#F59E0B",
    floorsCount: 7,
    capacity: 600,
    posX: 10.5,
    posZ: 0.5,
    aliases: ["golden jubilee block", "golden jubilee", "jubilee"],
  },
  // Central Garden
  {
    id: "garden-block",
    name: "Garden",
    shortCode: "GDN",
    landmarkCode: "H",
    buildingKind: "garden",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#10B981",
    floorsCount: 1,
    capacity: 300,
    posX: -5.0,
    posZ: 1.5,
    aliases: ["garden", "garden block", "fountain", "central garden"],
  },
  // Main Auditorium (Red domed landmark on right side)
  {
    id: "main-auditorium",
    name: "Main Auditorium",
    shortCode: "AUD",
    landmarkCode: "I",
    buildingKind: "auditorium",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#DC2626",
    floorsCount: 1,
    capacity: 800,
    posX: 16.5,
    posZ: 1.5,
    aliases: ["main auditorium", "auditorium", "mini auditorium", "seminar hall"],
  },
  // Back Sports & Hostel Wing
  {
    id: "indoor-stadium",
    name: "Indoor Stadium",
    shortCode: "STD",
    landmarkCode: "J",
    buildingKind: "stadium",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#0EA5E9",
    floorsCount: 1,
    capacity: 400,
    posX: 11.5,
    posZ: -11.5,
    aliases: ["indoor stadium", "stadium"],
  },
  {
    id: "football-ground",
    name: "Football Ground",
    shortCode: "FTB",
    landmarkCode: "K",
    buildingKind: "football_ground",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#16A34A",
    floorsCount: 1,
    capacity: 600,
    posX: -5.0,
    posZ: -11.5,
    aliases: ["football ground", "football", "ground", "running track"],
  },
  {
    id: "handball-court",
    name: "Handball Court",
    shortCode: "HND",
    landmarkCode: "L",
    buildingKind: "handball_court",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#EA580C",
    floorsCount: 1,
    capacity: 150,
    posX: 4.5,
    posZ: -12.5,
    aliases: ["handball court", "handball"],
  },
  {
    id: "hostel",
    name: "Students' Hostel",
    shortCode: "HST",
    landmarkCode: "M",
    buildingKind: "hostel",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#EC4899",
    floorsCount: 6,
    capacity: 550,
    posX: 17.5,
    posZ: -8.5,
    aliases: ["students' hostel", "hostel", "residence"],
  },
  // Front Gate, Admin, Library & Parking
  {
    id: "parking",
    name: "Parking",
    shortCode: "PRK",
    landmarkCode: "N",
    buildingKind: "parking",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#475569",
    floorsCount: 1,
    capacity: 250,
    posX: 12.5,
    posZ: 13.5,
    aliases: ["parking", "two-wheeler", "four-wheeler", "bike bay"],
  },
  {
    id: "canteen",
    name: "Canteen",
    shortCode: "CNT",
    landmarkCode: null,
    buildingKind: "canteen",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#EAB308",
    floorsCount: 1,
    capacity: 350,
    posX: 2.0,
    posZ: 2.5,
    aliases: ["canteen", "cafeteria", "food court"],
  },
  {
    id: "library",
    name: "Library",
    shortCode: "LIB",
    landmarkCode: null,
    buildingKind: "library",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#14B8A6",
    floorsCount: 2,
    capacity: 300,
    posX: -5.5,
    posZ: 13.5,
    aliases: ["library", "central library", "reading hall"],
  },
  {
    id: "admin-block",
    name: "Admin Block",
    shortCode: "ADM",
    landmarkCode: null,
    buildingKind: "admin",
    mappedToBuildingId: null,
    isLandmark: true,
    colorHex: "#1E40AF",
    floorsCount: 2,
    capacity: 200,
    posX: 1.5,
    posZ: 13.5,
    aliases: ["admin block", "administration", "principal office"],
  },
  // Existing logical app blocks preserved and linked to landmarks by default
  {
    id: "day-block",
    name: "Day Block",
    shortCode: "DAY",
    landmarkCode: null,
    buildingKind: "default",
    mappedToBuildingId: "aided-block",
    isLandmark: false,
    colorHex: "#2563EB",
    floorsCount: 7,
    capacity: 500,
    posX: -17.5,
    posZ: 8.5,
    aliases: ["day block", "day"],
  },
  {
    id: "evening-block",
    name: "Evening Block",
    shortCode: "EVE",
    landmarkCode: null,
    buildingKind: "default",
    mappedToBuildingId: "commerce-block",
    isLandmark: false,
    colorHex: "#FB923C",
    floorsCount: 6,
    capacity: 450,
    posX: -17.5,
    posZ: 2.5,
    aliases: ["evening block", "evening"],
  },
];

export interface CampusMapRoom {
  id: string;
  roomNumberOrName: string;
  type: string;
  seatingCapacity: number;
  facilities: string[];
  status: "FREE" | "BUSY";
  currentClass: string | null;
  currentFaculty: string | null;
  freeFrom: string | null;
}

export interface CampusMapComplaintPin {
  id: string;
  ticketNumber: string;
  title: string;
  category: string;
  priority: "HIGH" | "LOW";
  status: string;
  floorNumber: number;
  roomNumberOrName: string;
}

export interface CampusMapFloor {
  floorNumber: number;
  label: string;
  roomsCount: number;
  freeCount: number;
  busyCount: number;
  occupancyCount: number;
  capacity: number;
  pctFull: number;
  crowdLevel: CrowdLevel;
  rooms: CampusMapRoom[];
  complaintPins: CampusMapComplaintPin[];
}

export interface CampusMapEventItem {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  hallName: string | null;
  status: string;
  presentCount: number;
}

export interface CampusMapHallBookingItem {
  id: string;
  hallName: string;
  purpose: string;
  startTime: string;
  endTime: string;
  expectedParticipants: number;
  requesterName: string;
}

export interface CampusBlockConfigEntry {
  id: string;
  name: string;
  shortCode: string;
  landmarkCode: string | null;
  buildingKind: CampusBuildingKind;
  mappedToBuildingId: string | null;
  isLandmark: boolean;
  colorHex: string;
  floorsCount: number;
  capacity: number;
  posX: number;
  posZ: number;
}

export interface CampusMapBlockData {
  id: string;
  name: string;
  shortCode: string;
  landmarkCode: string | null;
  buildingKind: CampusBuildingKind;
  mappedToBuildingId: string | null;
  mappedAliases: string[];
  isLandmark: boolean;
  colorHex: string;
  floorsCount: number;
  posX: number;
  posZ: number;
  occupancyCount: number;
  capacity: number;
  pctFull: number;
  crowdLevel: CrowdLevel;
  amberThresholdPct: number;
  redThresholdPct: number;
  hasMasterData: boolean;
  roomsTotal: number;
  roomsFree: number;
  roomsBusy: number;
  hallsCount: number;
  hasEventToday: boolean;
  eventsToday: CampusMapEventItem[];
  hallBookingsToday: CampusMapHallBookingItem[];
  activeBookingsCount: number;
  openComplaintsCount: number;
  complaintPins: CampusMapComplaintPin[];
  floors: CampusMapFloor[];
}

export interface CampusMapSnapshot {
  timestamp: string;
  readOnlyStudent: boolean;
  canEditFloors: boolean;
  canEditLayout: boolean;
  studentsOutsideCount: number | null;
  thresholds: {
    amberThresholdPct: number;
    redThresholdPct: number;
  };
  blocks: CampusMapBlockData[];
  allBlockConfigs: CampusBlockConfigEntry[];
  mostCrowded: Array<{
    id: string;
    name: string;
    landmarkCode: string | null;
    occupancyCount: number;
    capacity: number;
    pctFull: number;
    crowdLevel: CrowdLevel;
    colorHex: string;
  }>;
  leastCrowded: Array<{
    id: string;
    name: string;
    landmarkCode: string | null;
    occupancyCount: number;
    capacity: number;
    pctFull: number;
    crowdLevel: CrowdLevel;
    colorHex: string;
  }>;
}

export function matchBlockName(
  rawText: string | null | undefined,
  block: { id: string; name: string; shortCode: string }
): boolean {
  const norm = (rawText ?? "").trim().toLowerCase();
  if (!norm) return false;
  const spec = DEFAULT_CAMPUS_BLOCKS.find((b) => b.id === block.id);
  const blockNameLower = block.name.toLowerCase();
  if (norm === blockNameLower || norm.includes(blockNameLower)) return true;
  if (norm === block.shortCode.toLowerCase()) return true;
  if (spec) {
    return spec.aliases.some((al) => norm === al || norm.includes(al));
  }
  return false;
}

export function parseFloorNumber(
  rawFloor: string | null | undefined,
  maxFloors: number
): number {
  const s = (rawFloor ?? "").trim().toLowerCase();
  if (!s) return 1;
  if (s === "g" || s.startsWith("ground") || s === "0") return 1;
  const numMatch = s.match(/\d+/);
  if (numMatch) {
    const n = Number(numMatch[0]);
    if (n <= 0) return 1;
    return Math.min(maxFloors, n);
  }
  const wordMap: Record<string, number> = {
    first: 1,
    second: 2,
    third: 3,
    fourth: 4,
    fifth: 5,
    sixth: 6,
    seventh: 7,
  };
  for (const [word, num] of Object.entries(wordMap)) {
    if (s.includes(word)) return Math.min(maxFloors, num);
  }
  return 1;
}

export function resolveCrowdLevel(input: {
  hasAnyData: boolean;
  occupancyCount: number;
  capacity: number;
  amberThresholdPct: number;
  redThresholdPct: number;
}): { pctFull: number; crowdLevel: CrowdLevel } {
  if (!input.hasAnyData && input.occupancyCount === 0) {
    return { pctFull: 0, crowdLevel: "NO_DATA" };
  }
  const cap = Math.max(1, input.capacity);
  const pctFull = Math.min(100, Math.round((input.occupancyCount / cap) * 100));
  if (pctFull >= input.redThresholdPct) {
    return { pctFull, crowdLevel: "RED" };
  }
  if (pctFull >= input.amberThresholdPct) {
    return { pctFull, crowdLevel: "AMBER" };
  }
  return { pctFull, crowdLevel: "GREEN" };
}
