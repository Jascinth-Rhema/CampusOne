import { requireRole } from "@/lib/session";

export default async function ComplaintsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole([
    "SUPER_ADMIN",
    "CAMPUS_ADMIN",
    "HOD",
    "FACULTY_STAFF",
    "MAINTENANCE",
  ]);
  return children;
}
