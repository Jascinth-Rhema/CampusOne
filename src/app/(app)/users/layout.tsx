import { requireRole } from "@/lib/session";

export default async function UsersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(["SUPER_ADMIN", "CAMPUS_ADMIN", "HOD"]);
  return children;
}
