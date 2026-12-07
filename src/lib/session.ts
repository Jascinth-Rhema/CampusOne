import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { db, campusSettings, user as userTable } from "@/db";
import type { UserRole } from "@/db/schema";
import { eq } from "drizzle-orm";

export interface CampusSessionUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  role: UserRole;
  departmentId?: string | null;
  departmentName?: string | null;
  rollNumber?: string | null;
  employeeId?: string | null;
  phone?: string | null;
  designation?: string | null;
  mustChangePassword: boolean;
  isActive: boolean;
  locationConsent: boolean;
}

export async function getServerSession(): Promise<{
  user: CampusSessionUser;
  sessionId: string;
} | null> {
  const hdrs = await headers();
  const res = await auth.api.getSession({ headers: hdrs });
  if (!res || !res.user) return null;

  // Fetch authoritative user record from DB so role/isActive changes apply immediately
  const dbUsers = await db
    .select()
    .from(userTable)
    .where(eq(userTable.id, res.user.id))
    .limit(1);

  const dbUser = dbUsers[0];
  if (!dbUser || !dbUser.isActive) return null;

  return {
    sessionId: res.session.id,
    user: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      image: dbUser.image,
      role: dbUser.role,
      departmentId: dbUser.departmentId,
      departmentName: dbUser.departmentName,
      rollNumber: dbUser.rollNumber,
      employeeId: dbUser.employeeId,
      phone: dbUser.phone,
      designation: dbUser.designation,
      mustChangePassword: dbUser.mustChangePassword,
      isActive: dbUser.isActive,
      locationConsent: dbUser.locationConsent,
    },
  };
}

export async function requireSession(options?: { allowMustChange?: boolean }) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  if (!options?.allowMustChange && session.user.mustChangePassword) {
    redirect("/change-password");
  }
  return session;
}

export async function requireRole(allowedRoles: UserRole[]) {
  const session = await requireSession();
  if (!allowedRoles.includes(session.user.role)) {
    redirect("/dashboard?error=unauthorized");
  }
  return session;
}

export async function getCampusSettings() {
  const rows = await db
    .select()
    .from(campusSettings)
    .where(eq(campusSettings.id, "default"))
    .limit(1);
  if (rows[0]) return rows[0];

  const [created] = await db
    .insert(campusSettings)
    .values({ id: "default" })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const fallback = await db
    .select()
    .from(campusSettings)
    .where(eq(campusSettings.id, "default"))
    .limit(1);
  return fallback[0];
}
