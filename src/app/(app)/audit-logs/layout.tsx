import { requireRole } from "@/lib/session";

export default async function AuditLogsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(["SUPER_ADMIN", "CAMPUS_ADMIN"]);
  return children;
}
