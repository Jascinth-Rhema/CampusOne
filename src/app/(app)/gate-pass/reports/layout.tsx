import { requireRole } from "@/lib/session";

export default async function GateReportsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"]);
  return children;
}
