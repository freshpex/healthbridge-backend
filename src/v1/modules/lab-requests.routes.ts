import { Router } from "express";
import { z } from "zod";
import { LabRequestModel, LaboratoryModel } from "../../database/models.js";
import { writeAuditLog } from "../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../shared/utils/http.js";
import type { AuthUser } from "../../shared/interfaces/authenticated-request.js";
import { authenticate } from "./auth/guards/auth.middleware.js";
import { authorize } from "./auth/guards/roles.middleware.js";

export const labRequestsRouter = Router();

const updateSchema = z.object({
  status: z.enum(["accepted", "rejected", "in_progress", "completed", "cancelled"]).optional(),
  notes: z.string().optional(),
  rejectionReason: z.string().optional(),
  resultSummary: z.string().optional()
});

const findCurrentLab = async (userId?: string) => {
  if (!userId) return null;
  return LaboratoryModel.findOne({ userId }).lean();
};

const assignedFilter = async (user: AuthUser | undefined): Promise<Record<string, unknown>> => {
  const lab = await findCurrentLab(user?.id);
  if (!lab) return { _id: { $exists: false } };
  return { $or: [{ laboratoryId: lab._id }, { hospitalId: lab.hospitalId }] };
};

const getAssignedRequest = async (id: string, user: AuthUser | undefined) => {
  const filter = await assignedFilter(user);
  const request = await (LabRequestModel as any).findOne({ _id: id, ...filter });
  if (!request) throw new ApiError(404, "Lab request not found", "LAB_REQUEST_NOT_FOUND");
  return request;
};

labRequestsRouter.get("/assigned", authenticate, authorize("laboratory", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const filter = req.user?.role === "super_admin" ? {} : await assignedFilter(req.user);
  const data = await (LabRequestModel as any).find(filter)
    .populate("patientId", "fullName bloodGroup")
    .populate("hospitalId", "name city state")
    .populate("laboratoryId", "labName")
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ data });
}));

labRequestsRouter.patch("/:id/accept", authenticate, authorize("laboratory", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const request = req.user?.role === "super_admin" ? await (LabRequestModel as any).findById(String(req.params.id)) : await getAssignedRequest(String(req.params.id), req.user);
  if (!request) throw new ApiError(404, "Lab request not found", "LAB_REQUEST_NOT_FOUND");
  request.status = "accepted";
  request.acceptedAt = new Date();
  await request.save();
  await writeAuditLog({ actor: req.user, patientId: String(request.patientId), action: "lab_request.accept", resourceType: "lab_request", resourceId: String(request._id) });
  res.json({ data: request });
}));

labRequestsRouter.patch("/:id/reject", authenticate, authorize("laboratory", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(z.object({ rejectionReason: z.string().optional(), notes: z.string().optional() }), req.body);
  const request = req.user?.role === "super_admin" ? await (LabRequestModel as any).findById(String(req.params.id)) : await getAssignedRequest(String(req.params.id), req.user);
  if (!request) throw new ApiError(404, "Lab request not found", "LAB_REQUEST_NOT_FOUND");
  request.status = "rejected";
  request.rejectionReason = body.rejectionReason;
  request.notes = body.notes ?? request.notes;
  await request.save();
  await writeAuditLog({ actor: req.user, patientId: String(request.patientId), action: "lab_request.reject", resourceType: "lab_request", resourceId: String(request._id) });
  res.json({ data: request });
}));

labRequestsRouter.patch("/:id/status", authenticate, authorize("laboratory", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(updateSchema, req.body);
  const request = req.user?.role === "super_admin" ? await (LabRequestModel as any).findById(String(req.params.id)) : await getAssignedRequest(String(req.params.id), req.user);
  if (!request) throw new ApiError(404, "Lab request not found", "LAB_REQUEST_NOT_FOUND");
  Object.assign(request, body);
  if (body.status === "completed") request.completedAt = new Date();
  await request.save();
  await writeAuditLog({ actor: req.user, patientId: String(request.patientId), action: "lab_request.update", resourceType: "lab_request", resourceId: String(request._id), metadata: body });
  res.json({ data: request });
}));
