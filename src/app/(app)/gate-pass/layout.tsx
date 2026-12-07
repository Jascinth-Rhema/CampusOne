import { requireRole } from "@/lib/session";
import { ALL_ROLES } from "@/lib/roles";

export default async function GatePassLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireRole(ALL_ROLES);
  return children;
}
