import { requireRole } from "@/lib/session";

export default async function ClassroomsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF", "STUDENT"]);
  return children;
}
