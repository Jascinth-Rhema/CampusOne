import { db, notifications, user } from "@/db";
import type { UserRole } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";

export type NotificationType = "info" | "success" | "warning" | "error";

export async function createNotification(input: {
  userId: string;
  title: string;
  message: string;
  type?: NotificationType;
  link?: string | null;
}) {
  try {
    await db.insert(notifications).values({
      id: crypto.randomUUID(),
      userId: input.userId,
      title: input.title,
      message: input.message,
      type: input.type ?? "info",
      read: false,
      link: input.link ?? null,
    });
  } catch (err) {
    console.error("Failed to create notification:", err);
  }
}

export async function notifyRoles(
  roles: UserRole[],
  payload: {
    title: string;
    message: string;
    type?: NotificationType;
    link?: string | null;
  }
) {
  try {
    const recipients = await db
      .select({ id: user.id })
      .from(user)
      .where(inArray(user.role, roles));
    if (recipients.length === 0) return;

    await db.insert(notifications).values(
      recipients.map((r) => ({
        id: crypto.randomUUID(),
        userId: r.id,
        title: payload.title,
        message: payload.message,
        type: payload.type ?? "info",
        read: false,
        link: payload.link ?? null,
      }))
    );
  } catch (err) {
    console.error("Failed to notify roles:", err);
  }
}

export async function notifyDepartmentHod(
  departmentName: string,
  payload: {
    title: string;
    message: string;
    type?: NotificationType;
    link?: string | null;
  }
) {
  try {
    const hods = await db
      .select({ id: user.id, departmentName: user.departmentName })
      .from(user)
      .where(eq(user.role, "HOD"));
    const matching = hods.filter(
      (h) =>
        h.departmentName &&
        h.departmentName.trim().toLowerCase() === departmentName.trim().toLowerCase()
    );
    if (matching.length === 0) return;

    await db.insert(notifications).values(
      matching.map((h) => ({
        id: crypto.randomUUID(),
        userId: h.id,
        title: payload.title,
        message: payload.message,
        type: payload.type ?? "warning",
        read: false,
        link: payload.link ?? null,
      }))
    );
  } catch (err) {
    console.error("Failed to notify HOD:", err);
  }
}
