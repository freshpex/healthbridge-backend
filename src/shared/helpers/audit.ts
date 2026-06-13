import { AuditLogModel } from "../../database/models.js";
import type { AuthUser } from "../interfaces/authenticated-request.js";

export const writeAuditLog = async (input: {
  actor?: AuthUser;
  patientId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  reason?: string;
  ipAddress?: string;
  emergency?: boolean;
  metadata?: Record<string, unknown>;
}) => {
  await AuditLogModel.create({
    actorUserId: input.actor?.id,
    actorRole: input.actor?.role ?? "system",
    patientId: input.patientId,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? input.patientId ?? input.actor?.id ?? input.resourceType,
    reason: input.reason,
    ipAddress: input.ipAddress,
    emergency: input.emergency ?? false,
    metadata: input.metadata
  });
};
