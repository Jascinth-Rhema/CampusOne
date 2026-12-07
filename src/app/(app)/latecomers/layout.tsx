import { requireRole } from "@/lib/session";

export default async function LatecomersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD", "SECURITY", "STUDENT"]);
  return children;
}
