import { requireRole } from "@/lib/session";

export default async function ImportLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "SECURITY"]);
  return children;
}
