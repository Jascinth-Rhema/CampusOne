import { requireRole } from "@/lib/session";
import { ComplaintsClient } from "@/components/complaints/complaints-client";

export default async function ComplaintsPage() {
  const session = await requireRole([
    "SUPER_ADMIN",
    "CAMPUS_ADMIN",
    "HOD",
    "FACULTY_STAFF",
    "MAINTENANCE",
  ]);

  return (
    <ComplaintsClient
      userId={session.user.id}
      userRole={session.user.role}
    />
  );
}
