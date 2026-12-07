import { requireRole } from "@/lib/session";

export default async function GatePassApprovalsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "FACULTY_STAFF"]);
  return children;
}
