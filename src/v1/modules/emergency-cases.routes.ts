import { Router } from "express";
import { z } from "zod";
import { EmergencyCaseModel } from "../../database/models.js";
import { writeAuditLog } from "../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../shared/utils/http.js";
import type { AuthUser } from "../../shared/interfaces/authenticated-request.js";
import { authenticate } from "./auth/guards/auth.middleware.js";
import { authorize } from "./auth/guards/roles.middleware.js";

export const emergencyCasesRouter = Router();

const assignedEmergencyFilter = (user: AuthUser | undefined): Record<string, unknown> => {
  if (!user) return { _id: { $exists: false } };
  if (user.role === "super_admin") return {};
  if (user.hospitalId) return { $or: [{ assignedResponderId: user.id }, { hospitalId: user.hospitalId }] };
  return { $or: [{ assignedResponderId: user.id }, { status: { $in: ["requested", "triaged", "dispatched", "en_route"] } }] };
};

const getAssignedCase = async (id: string, user: AuthUser | undefined) => {
  const item = await (EmergencyCaseModel as any).findOne({ _id: id, ...assignedEmergencyFilter(user) });
  if (!item) throw new ApiError(404, "Emergency case not found", "EMERGENCY_CASE_NOT_FOUND");
  return item;
};

emergencyCasesRouter.get("/assigned", authenticate, authorize("emergency_staff", "doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const data = await (EmergencyCaseModel as any).find(assignedEmergencyFilter(req.user))
    .populate("patientId", "fullName bloodGroup emergencyContact")
    .populate("hospitalId", "name city state")
    .populate("assignedResponderId", "name email role")
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ data });
}));

emergencyCasesRouter.patch("/:id/status", authenticate, authorize("emergency_staff", "doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(z.object({ status: z.enum(["requested", "triaged", "dispatched", "en_route", "arrived", "resolved", "cancelled"]), notes: z.string().optional() }), req.body);
  const item = await getAssignedCase(String(req.params.id), req.user);
  item.status = body.status;
  item.notes = body.notes ?? item.notes;
  if (body.status === "resolved") item.resolvedAt = new Date();
  await item.save();
  await writeAuditLog({ actor: req.user, patientId: String(item.patientId), action: "emergency_case.status", resourceType: "emergency_case", resourceId: String(item._id), emergency: true, metadata: body });
  res.json({ data: item });
}));

emergencyCasesRouter.patch("/:id/dispatch", authenticate, authorize("emergency_staff", "doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(z.object({ dispatchStatus: z.enum(["assigned", "dispatched", "arrived", "cleared"]), dispatchNotes: z.string().optional() }), req.body);
  const item = await getAssignedCase(String(req.params.id), req.user);
  item.dispatchStatus = body.dispatchStatus;
  item.dispatchNotes = body.dispatchNotes ?? item.dispatchNotes;
  if (body.dispatchStatus === "dispatched") {
    item.status = "dispatched";
    item.dispatchedAt = new Date();
  }
  await item.save();
  await writeAuditLog({ actor: req.user, patientId: String(item.patientId), action: "emergency_case.dispatch", resourceType: "emergency_case", resourceId: String(item._id), emergency: true, metadata: body });
  res.json({ data: item });
}));
