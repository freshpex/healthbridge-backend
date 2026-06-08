import { Router } from "express";
import { AuditLogModel } from "../../../database/models.js";
import { ApiError, asyncHandler } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const auditLogsRouter = Router();

auditLogsRouter.get("/", authenticate, authorize("patient", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const patientId = String(req.query.patientId ?? req.user?.patientId ?? "");
  if (req.user?.role === "patient" && req.user.patientId !== patientId) throw new ApiError(403, "Forbidden", "FORBIDDEN");
  const filter = req.user?.role === "super_admin" ? (patientId ? { patientId } : {}) : { patientId };
  const logs = await AuditLogModel.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  res.json({ data: logs });
}));
