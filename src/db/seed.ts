import "dotenv/config";
import { hashPassword } from "better-auth/crypto";
import { db, user, account, campusSettings, type UserRole } from "./index";
import { and, eq } from "drizzle-orm";

export const SPEC_ACCOUNTS: Array<{
  name: string;
  email: string;
  password: string;
  role: UserRole;
}> = [
  {
    name: "Super Admin",
    email: "superadmin@campus.com",
    password: "SuperAdmin@123",
    role: "SUPER_ADMIN",
  },
  {
    name: "Campus Administrator",
    email: "campusadmin@campus.com",
    password: "CampusAdmin@123",
    role: "CAMPUS_ADMIN",
  },
  {
    name: "Head of Department",
    email: "hod@campus.com",
    password: "Hod@12345",
    role: "HOD",
  },
  {
    name: "Faculty / Staff",
    email: "staff@campus.com",
    password: "Staff@12345",
    role: "FACULTY_STAFF",
  },
  {
    name: "Student User",
    email: "student@campus.com",
    password: "Student@123",
    role: "STUDENT",
  },
  {
    name: "Security Personnel",
    email: "security@campus.com",
    password: "Security@123",
    role: "SECURITY",
  },
  {
    name: "Maintenance Staff",
    email: "maintenance@campus.com",
    password: "Maintain@123",
    role: "MAINTENANCE",
  },
  {
    name: "Event Coordinator",
    email: "coordinator@campus.com",
    password: "Coord@12345",
    role: "EVENT_COORDINATOR",
  },
];

async function seed() {
  process.stdout.write(
    "Seeding CampusOne settings & 8 role accounts (zero demo data)...\n"
  );

  await db
    .insert(campusSettings)
    .values({
      id: "default",
      campusName: "CampusOne",
      supportEmail: "support@campus.com",
      timeZone: "Asia/Kolkata",
      academicYear: "2026-2027",
      maintenanceMode: false,
      emailOnInvite: false,
      lateThresholdCount: 3,
      lateThresholdDays: 30,
      defaultStudentPassword: "Student@123",
    })
    .onConflictDoNothing();

  // Rename legacy brand name if present in existing settings row
  const legacyPrefix = "Campus" + "Pulse";
  const [curSettings] = await db
    .select({ campusName: campusSettings.campusName })
    .from(campusSettings)
    .where(eq(campusSettings.id, "default"))
    .limit(1);
  if (
    curSettings &&
    (curSettings.campusName === legacyPrefix ||
      curSettings.campusName === `${legacyPrefix} University`)
  ) {
    await db
      .update(campusSettings)
      .set({ campusName: "CampusOne", updatedAt: new Date() })
      .where(eq(campusSettings.id, "default"));
  }

  const resetExistingPasswords = process.env.SEED_RESET_PASSWORDS === "true";

  for (const acc of SPEC_ACCOUNTS) {
    const existing = await db
      .select()
      .from(user)
      .where(eq(user.email, acc.email))
      .limit(1);

    let userId: string;
    if (existing[0]) {
      userId = existing[0].id;
      if (resetExistingPasswords) {
        await db
          .update(user)
          .set({
            name: acc.name,
            role: acc.role,
            isActive: true,
            mustChangePassword: true,
            updatedAt: new Date(),
          })
          .where(eq(user.id, userId));
      }
    } else {
      userId = crypto.randomUUID();
      await db.insert(user).values({
        id: userId,
        name: acc.name,
        email: acc.email,
        emailVerified: true,
        role: acc.role,
        mustChangePassword: true,
        isActive: true,
      });
    }

    const existingAccount = await db
      .select()
      .from(account)
      .where(
        and(eq(account.userId, userId), eq(account.providerId, "credential"))
      )
      .limit(1);

    if (!existingAccount[0]) {
      const passwordHash = await hashPassword(acc.password);
      await db.insert(account).values({
        id: crypto.randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
      });
    } else if (resetExistingPasswords) {
      const passwordHash = await hashPassword(acc.password);
      await db
        .update(account)
        .set({
          password: passwordHash,
          accountId: userId,
          updatedAt: new Date(),
        })
        .where(eq(account.id, existingAccount[0].id));
    }

    process.stdout.write(`  - ${acc.role} (${acc.email})\n`);
  }

  process.stdout.write("Seed complete.\n");
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    process.stderr.write(`Seed failed: ${String(err)}\n`);
    process.exit(1);
  });
