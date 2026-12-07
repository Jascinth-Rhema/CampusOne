import { requireRole } from "@/lib/session";

export default async function EventsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole([
    "SUPER_ADMIN",
    "CAMPUS_ADMIN",
    "HOD",
    "FACULTY_STAFF",
    "EVENT_COORDINATOR",
    "STUDENT",
  ]);
  return children;
}
