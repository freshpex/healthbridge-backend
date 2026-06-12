import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { EmergencyCaseModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";
import {
  assertCanMutateEmergencyCase,
  assertCanViewEmergencyCase,
  buildEmergencyCaseScopeQuery,
  emergencyCasePriorities,
  emergencyCaseStatuses,
  emergencyCaseStatusTransitionAudit
} from "./emergency-cases.access.js";

export const emergencyCasesRouter = Router();

const objectId = z.string().refine((value) => mongoose.Types.ObjectId.isValid(value), "Invalid id");
const createCaseSchema = z.object({
  patientId: objectId.optional(),
  priority: z.enum(emergencyCasePriorities).default("high"),
  location: z.string().trim().min(2),
  reason: z.string().trim().min(3),
  hospitalId: objectId.optional(),
  assignedUserId: objectId.optional(),
  assignedServiceId: objectId.optional(),
  notes: z.string().trim().max(4000).optional(),
  auditMetadata: z.record(z.string(), z.unknown()).optional()
});

const listCasesSchema = z.object({
  patientId: objectId.optional(),
  status: z.enum(emergencyCaseStatuses).optional(),
  priority: z.enum(emergencyCasePriorities).optional()
});

const updateCaseSchema = z.object({
  status: z.enum(emergencyCaseStatuses).optional(),
  priority: z.enum(emergencyCasePriorities).optional(),
  location: z.string().trim().min(2).optional(),
  reason: z.string().trim().min(3).optional(),
  hospitalId: objectId.nullish(),
  notes: z.string().trim().max(4000).optional(),
  auditMetadata: z.record(z.string(), z.unknown()).optional()
});

const assignCaseSchema = z.object({
  assignedUserId: objectId.optional(),
  assignedServiceId: objectId.optional(),
  hospitalId: objectId.optional(),
  notes: z.string().trim().max(4000).optional()
}).refine((value) => value.assignedUserId || value.assignedServiceId || value.hospitalId, "At least one assignee or service is required");

const dispatchStatuses = ["assigned", "dispatched", "arrived", "cleared"] as const;
const dispatchCaseSchema = z.object({
  dispatchStatus: z.enum(dispatchStatuses),
  dispatchNotes: z.string().trim().max(4000).optional()
});

const getCaseOr404 = async (id: string) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new ApiError(400, "Invalid emergency case id", "INVALID_ID");
  const emergencyCase = await EmergencyCaseModel.findById(id);
  if (!emergencyCase) throw new ApiError(404, "Emergency case not found", "EMERGENCY_CASE_NOT_FOUND");
  return emergencyCase;
};

emergencyCasesRouter.post("/", authenticate, authorize("patient", "emergency_staff", "doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(createCaseSchema, req.body);
  const patientId = req.user?.role === "patient" ? req.user.patientId : body.patientId;
  if (!patientId) throw new ApiError(400, "patientId is required", "PATIENT_REQUIRED");

  const emergencyCase = await EmergencyCaseModel.create({
    ...body,
    patientId,
    hospitalId: body.hospitalId ?? (req.user?.role === "doctor" || req.user?.role === "hospital_admin" ? req.user.hospitalId : undefined),
    assignedServiceId: body.assignedServiceId ?? (req.user?.role === "emergency_staff" ? req.user.hospitalId : undefined),
    createdByUserId: req.user?.id,
    updatedByUserId: req.user?.id,
    statusHistory: [{ toStatus: "requested", changedByUserId: req.user?.id, reason: body.reason, notes: body.notes }]
  });

  await writeAuditLog({
    actor: req.user,
    patientId,
    action: "emergency_case.create",
    resourceType: "emergency_case",
    resourceId: String(emergencyCase._id),
    reason: body.reason,
    ipAddress: req.ip,
    emergency: true,
    metadata: { status: emergencyCase.status, priority: emergencyCase.priority }
  });

  res.status(201).json({ data: emergencyCase });
}));

emergencyCasesRouter.get("/assigned", authenticate, authorize("emergency_staff", "doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const scopeQuery = await buildEmergencyCaseScopeQuery(req.user!);
  const data = await EmergencyCaseModel.find(scopeQuery)
    .populate("patientId", "fullName bloodGroup emergencyContact")
    .populate("hospitalId", "name city state")
    .populate("assignedUserId", "name email role")
    .populate("assignedResponderId", "name email role")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.json({ data });
}));

emergencyCasesRouter.get("/", authenticate, asyncHandler(async (req, res) => {
  const query = validate(listCasesSchema, req.query);
  const scopeQuery = await buildEmergencyCaseScopeQuery(req.user!);
  const requestedFilters: Record<string, unknown> = {};
  if (query.patientId) requestedFilters.patientId = query.patientId;
  if (query.status) requestedFilters.status = query.status;
  if (query.priority) requestedFilters.priority = query.priority;
  const filters = Object.keys(requestedFilters).length > 0 ? { $and: [scopeQuery, requestedFilters] } : scopeQuery;

  const data = await EmergencyCaseModel.find(filters).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ data });
}));

emergencyCasesRouter.get("/:id", authenticate, asyncHandler(async (req, res) => {
  const emergencyCase = await getCaseOr404(String(req.params.id));
  await assertCanViewEmergencyCase(req.user!, emergencyCase);
  res.json({ data: emergencyCase });
}));

emergencyCasesRouter.patch("/:id/status", authenticate, authorize("emergency_staff", "doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(z.object({ status: z.enum(emergencyCaseStatuses), notes: z.string().trim().max(4000).optional() }), req.body);
  const emergencyCase = await getCaseOr404(String(req.params.id));
  await assertCanMutateEmergencyCase(req.user!, emergencyCase);

  const fromStatus = emergencyCase.status as (typeof emergencyCaseStatuses)[number];
  if (body.notes !== undefined) emergencyCase.notes = body.notes;
  if (body.status !== emergencyCase.status) {
    emergencyCase.statusHistory ??= [];
    emergencyCase.statusHistory.push({ fromStatus: emergencyCase.status, toStatus: body.status, changedByUserId: req.user?.id, changedAt: new Date(), notes: body.notes });
    emergencyCase.status = body.status;
  }
  if (body.status === "resolved") emergencyCase.resolvedAt = new Date();
  emergencyCase.updatedByUserId = req.user?.id as any;
  await emergencyCase.save();

  const statusAudit = emergencyCaseStatusTransitionAudit(fromStatus, emergencyCase.status as (typeof emergencyCaseStatuses)[number]);
  await writeAuditLog({ actor: req.user, patientId: String(emergencyCase.patientId), action: statusAudit.action, resourceType: "emergency_case", resourceId: String(emergencyCase._id), reason: body.notes, ipAddress: req.ip, emergency: true, metadata: statusAudit.metadata });
  res.json({ data: emergencyCase });
}));

emergencyCasesRouter.patch("/:id/dispatch", authenticate, authorize("emergency_staff", "doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(dispatchCaseSchema, req.body);
  const emergencyCase = await getCaseOr404(String(req.params.id));
  await assertCanMutateEmergencyCase(req.user!, emergencyCase);

  emergencyCase.dispatchStatus = body.dispatchStatus;
  emergencyCase.dispatchNotes = body.dispatchNotes ?? emergencyCase.dispatchNotes;
  if (body.dispatchStatus === "dispatched") {
    emergencyCase.status = "dispatched";
    emergencyCase.dispatchedAt = new Date();
  }
  if (body.dispatchStatus === "arrived") emergencyCase.status = "arrived";
  if (body.dispatchStatus === "cleared") emergencyCase.status = "resolved";
  emergencyCase.updatedByUserId = req.user?.id as any;
  await emergencyCase.save();

  await writeAuditLog({ actor: req.user, patientId: String(emergencyCase.patientId), action: "emergency_case.dispatch", resourceType: "emergency_case", resourceId: String(emergencyCase._id), reason: body.dispatchNotes, ipAddress: req.ip, emergency: true, metadata: { dispatchStatus: body.dispatchStatus, status: emergencyCase.status } });
  res.json({ data: emergencyCase });
}));

emergencyCasesRouter.patch("/:id", authenticate, asyncHandler(async (req, res) => {
  const body = validate(updateCaseSchema, req.body);
  const emergencyCase = await getCaseOr404(String(req.params.id));
  await assertCanMutateEmergencyCase(req.user!, emergencyCase);

  const fromStatus = emergencyCase.status as (typeof emergencyCaseStatuses)[number];
  if (body.priority) emergencyCase.priority = body.priority;
  if (body.location) emergencyCase.location = body.location;
  if (body.reason) emergencyCase.reason = body.reason;
  if (body.notes !== undefined) emergencyCase.notes = body.notes;
  if (body.hospitalId !== undefined) emergencyCase.hospitalId = (body.hospitalId || undefined) as any;
  if (body.auditMetadata) emergencyCase.auditMetadata = { ...(emergencyCase.auditMetadata ?? {}), ...body.auditMetadata };
  if (body.status && body.status !== emergencyCase.status) {
    emergencyCase.statusHistory ??= [];
    emergencyCase.statusHistory.push({
      fromStatus: emergencyCase.status,
      toStatus: body.status,
      changedByUserId: req.user?.id,
      changedAt: new Date(),
      reason: body.reason,
      notes: body.notes
    });
    emergencyCase.status = body.status;
  }
  emergencyCase.updatedByUserId = req.user?.id as any;
  await emergencyCase.save();

  const statusAudit = emergencyCaseStatusTransitionAudit(fromStatus, emergencyCase.status as (typeof emergencyCaseStatuses)[number]);
  await writeAuditLog({
    actor: req.user,
    patientId: String(emergencyCase.patientId),
    action: statusAudit.action,
    resourceType: "emergency_case",
    resourceId: String(emergencyCase._id),
    reason: body.reason,
    ipAddress: req.ip,
    emergency: true,
    metadata: { ...statusAudit.metadata, priority: emergencyCase.priority }
  });

  res.json({ data: emergencyCase });
}));

emergencyCasesRouter.patch("/:id/assign", authenticate, authorize("emergency_staff", "doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(assignCaseSchema, req.body);
  const emergencyCase = await getCaseOr404(String(req.params.id));
  await assertCanMutateEmergencyCase(req.user!, emergencyCase);

  emergencyCase.assignedUserId = (body.assignedUserId ?? emergencyCase.assignedUserId) as any;
  emergencyCase.assignedServiceId = (body.assignedServiceId ?? body.hospitalId ?? emergencyCase.assignedServiceId) as any;
  emergencyCase.hospitalId = (body.hospitalId ?? emergencyCase.hospitalId) as any;
  emergencyCase.notes = body.notes ?? emergencyCase.notes;
  emergencyCase.updatedByUserId = req.user?.id as any;
  if (emergencyCase.status === "requested" || emergencyCase.status === "triaged") {
    emergencyCase.statusHistory ??= [];
    emergencyCase.statusHistory.push({ fromStatus: emergencyCase.status, toStatus: "assigned", changedByUserId: req.user?.id, changedAt: new Date(), notes: body.notes });
    emergencyCase.status = "assigned";
  }
  await emergencyCase.save();

  await writeAuditLog({
    actor: req.user,
    patientId: String(emergencyCase.patientId),
    action: "emergency_case.assign",
    resourceType: "emergency_case",
    resourceId: String(emergencyCase._id),
    reason: body.notes,
    ipAddress: req.ip,
    emergency: true,
    metadata: { assignedUserId: body.assignedUserId, assignedServiceId: body.assignedServiceId ?? body.hospitalId, status: emergencyCase.status }
  });

  res.json({ data: emergencyCase });
}));
