import type { ComplaintCategory, ComplaintPriority, ComplaintStatus } from "@/db/schema";

export const COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  "Electrical",
  "Plumbing",
  "IT/Network",
  "Furniture",
  "Cleaning",
  "Civil",
  "Lab equipment",
  "Other",
];

export const COMPLAINT_PRIORITIES: ComplaintPriority[] = ["HIGH", "LOW"];

export const COMPLAINT_STATUSES: ComplaintStatus[] = [
  "SUBMITTED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
  "REOPENED",
];

export const CATEGORY_ROUTE_KEYWORDS: Record<ComplaintCategory, string[]> = {
  Electrical: ["electrical", "electric", "power", "wiring", "hvac", "ac"],
  Plumbing: ["plumbing", "plumber", "water", "pipe", "sanitary"],
  "IT/Network": ["it", "network", "wifi", "computer", "system", "hardware", "projector"],
  Furniture: ["furniture", "carpenter", "wood", "bench", "desk"],
  Cleaning: ["cleaning", "housekeeping", "janitor", "sanitation"],
  Civil: ["civil", "building", "masonry", "paint", "structure"],
  "Lab equipment": ["lab", "equipment", "instrument", "electronics", "mechanical"],
  Other: ["general", "maintenance", "facility", "campus"],
};

export function getCategoryRoutingDepartment(category: ComplaintCategory): string {
  switch (category) {
    case "Electrical":
      return "Electrical Maintenance";
    case "Plumbing":
      return "Plumbing & Water";
    case "IT/Network":
      return "IT & Network Support";
    case "Furniture":
      return "Carpentry & Furniture";
    case "Cleaning":
      return "Housekeeping & Sanitation";
    case "Civil":
      return "Civil & Infrastructure";
    case "Lab equipment":
      return "Lab Technical Maintenance";
    default:
      return "General Maintenance";
  }
}
