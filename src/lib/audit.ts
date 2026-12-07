import { db, auditLogs } from "@/db";
import type { UserRole } from "@/db/schema";

export interface LogAuditInput {
  actorId?: string | null;
  actorName: string;
  actorEmail?: string | null;
  actorRole?: UserRole | string | null;
  action: string;
  module: string;
  targetType?: string | null;
  targetId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function logAudit(input: LogAuditInput) {
  try {
    await db.insert(auditLogs).values({
      id: crypto.randomUUID(),
      actorId: input.actorId ?? null,
      actorName: input.actorName,
      actorEmail: input.actorEmail ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action,
      module: input.module,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      details: input.details ?? {},
      ipAddress: input.ipAddress ?? null,
    });
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}
