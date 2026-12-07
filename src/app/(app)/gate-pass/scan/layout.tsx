import { requireRole } from "@/lib/session";

export default async function GateScanLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"]);
  return children;
}
