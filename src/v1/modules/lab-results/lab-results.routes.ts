import { Router } from "express";
import { z } from "zod";
import { LabRequestModel, LabResultModel, LaboratoryModel, PatientModel } from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import type { AuthUser } from "../../../shared/interfaces/authenticated-request.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const labResultsRouter = Router();

const objectIdString = z.string().min(1, "ID is required");
const labResultStatusSchema = z.enum(["normal", "abnormal", "critical"]);
const labRequestStatusSchema = z.enum(["requested", "accepted", "in_progress", "completed", "rejected"]);
const listLabResultsQuerySchema = z.object({
  patientId: objectIdString.optional(),
  status: labResultStatusSchema.optional(),
  hospitalId: objectIdString.optional(),
  laboratoryId: objectIdString.optional(),
  search: z.string().trim().max(120).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});

const createRequestSchema = z.object({
  patientId: objectIdString,
  hospitalId: objectIdString.optional(),
  laboratoryId: objectIdString.optional(),
  testName: z.string().trim().min(2, "Test name is required"),
  priority: z.enum(["routine", "urgent", "stat"]).default("routine"),
  clinicalNotes: z.string().trim().max(2000).optional()
});

const requestStatusUpdateSchema = z.object({
  status: labRequestStatusSchema,
  rejectionReason: z.string().trim().max(1000).optional(),
  clinicalNotes: z.string().trim().max(2000).optional()
});

const createResultSchema = z.object({
  requestId: objectIdString.optional(),
  patientId: objectIdString.optional(),
  hospitalId: objectIdString.optional(),
  laboratoryId: objectIdString.optional(),
  testName: z.string().trim().min(2, "Test name is required").optional(),
  result: z.string().trim().min(1, "Result is required").max(5000),
  unit: z.string().trim().max(100).optional(),
  referenceRange: z.string().trim().max(200).optional(),
  status: labResultStatusSchema.default("normal"),
  notes: z.string().trim().max(2000).optional(),
  collectedAt: z.coerce.date().optional()
}).refine((value) => Boolean(value.requestId) || (Boolean(value.patientId) && Boolean(value.testName)), {
  message: "Either requestId or patientId and testName are required"
});

const updateResultSchema = z.object({
  result: z.string().trim().min(1).max(5000).optional(),
  unit: z.string().trim().max(100).optional(),
  referenceRange: z.string().trim().max(200).optional(),
  status: labResultStatusSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
  collectedAt: z.coerce.date().optional()
}).refine((value) => Object.keys(value).length > 0, { message: "At least one result field is required" });

const allowedRequestTransitions: Record<string, string[]> = {
  requested: ["accepted", "rejected"],
  accepted: ["in_progress", "rejected"],
  in_progress: ["completed", "rejected"],
  completed: [],
  rejected: []
};

const getLaboratoryForUser = async (actor: AuthUser) => {
  const laboratory = await LaboratoryModel.findOne({ userId: actor.id, isActive: true }).lean();
  if (!laboratory) throw new ApiError(403, "Active laboratory profile is required", "LABORATORY_PROFILE_REQUIRED");
  return laboratory;
};

const patientBelongsToHospital = async (patientId: string, hospitalId: string) => {
  const patient = await PatientModel.findById(patientId).lean();
  if (!patient) throw new ApiError(404, "Patient not found", "PATIENT_NOT_FOUND");
  return (patient.hospitalIds ?? []).map(String).includes(hospitalId);
};

export const ensureLaboratoryCanManage = async (
  actor: AuthUser,
  resource: { patientId: unknown; hospitalId: unknown; laboratoryId?: unknown },
  requirePatientScope = false
) => {
  if (actor.role !== "laboratory") return undefined;

  const laboratory = await getLaboratoryForUser(actor);
  const labId = String(laboratory._id);
  const resourceLabId = resource.laboratoryId ? String(resource.laboratoryId) : undefined;
  const resourceHospitalId = resource.hospitalId ? String(resource.hospitalId) : undefined;
  const assignedToLab = resourceLabId === labId;
  const sameHospital = Boolean(laboratory.hospitalId && resourceHospitalId && String(laboratory.hospitalId) === resourceHospitalId);

  if (!assignedToLab && !sameHospital) {
    throw new ApiError(403, "Laboratory is not assigned to this request or hospital scope", "LAB_SCOPE_DENIED");
  }

  if (requirePatientScope && sameHospital) {
    const inScope = await patientBelongsToHospital(String(resource.patientId), String(laboratory.hospitalId));
    if (!inScope) throw new ApiError(403, "Patient is outside this laboratory hospital scope", "LAB_PATIENT_SCOPE_DENIED");
  }

  return laboratory;
};

const ensureRequestTransition = (from: string, to: string) => {
  if (from === to) return;
  if (!allowedRequestTransitions[from]?.includes(to)) {
    throw new ApiError(400, `Cannot transition lab request from ${from} to ${to}`, "INVALID_LAB_REQUEST_STATUS_TRANSITION");
  }
};

labResultsRouter.get("/", authenticate, asyncHandler(async (req, res) => {
  const query = validate(listLabResultsQuerySchema, req.query);
  const patientId = query.patientId ?? req.user?.patientId;
  const filter: Record<string, unknown> = {};

  if (query.status) filter.status = query.status;
  if (query.hospitalId) filter.hospitalId = query.hospitalId;
  if (query.laboratoryId) filter.laboratoryId = query.laboratoryId;
  if (query.search) filter.testName = { $regex: query.search, $options: "i" };
  if (query.dateFrom || query.dateTo) {
    filter.collectedAt = {
      ...(query.dateFrom ? { $gte: query.dateFrom } : {}),
      ...(query.dateTo ? { $lte: query.dateTo } : {})
    };
  }

  if (req.user?.role === "laboratory") {
    const laboratory = await getLaboratoryForUser(req.user);
    filter.$or = laboratory.hospitalId ? [{ laboratoryId: laboratory._id }, { hospitalId: laboratory.hospitalId }] : [{ laboratoryId: laboratory._id }];
    if (patientId) filter.patientId = patientId;
    const data = await LabResultModel.find(filter).sort({ collectedAt: -1 }).limit(query.limit).lean();
    await writeAuditLog({ actor: req.user, patientId: patientId || undefined, action: "lab_results.list", resourceType: "lab_result", metadata: { filters: query } });
    return res.json({ data });
  }

  if (!patientId) throw new ApiError(400, "patientId is required", "VALIDATION_ERROR");
  await ensurePatientAccess(req.user!, patientId, "labs");
  filter.patientId = patientId;
  const data = await LabResultModel.find(filter).sort({ collectedAt: -1 }).limit(query.limit).lean();
  await writeAuditLog({ actor: req.user, patientId, action: "lab_results.list", resourceType: "lab_result", metadata: { filters: query } });
  res.json({ data });
}));

labResultsRouter.get("/requests", authenticate, authorize("doctor", "hospital_admin", "super_admin", "laboratory"), asyncHandler(async (req, res) => {
  const patientId = req.query.patientId ? String(req.query.patientId) : undefined;
  const filter: Record<string, unknown> = {};

  if (req.user?.role === "laboratory") {
    const laboratory = await getLaboratoryForUser(req.user);
    filter.$or = laboratory.hospitalId ? [{ laboratoryId: laboratory._id }, { hospitalId: laboratory.hospitalId }] : [{ laboratoryId: laboratory._id }];
    if (patientId) filter.patientId = patientId;
  } else if (patientId) {
    await ensurePatientAccess(req.user!, patientId, "labs");
    filter.patientId = patientId;
  } else if (req.user?.role === "hospital_admin" || req.user?.role === "doctor") {
    filter.hospitalId = req.user.hospitalId;
  }

  const data = await LabRequestModel.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ data });
}));

labResultsRouter.post("/requests", authenticate, authorize("doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(createRequestSchema, req.body);
  await ensurePatientAccess(req.user!, body.patientId, "labs");
  const request = await LabRequestModel.create({ ...body, hospitalId: body.hospitalId ?? req.user?.hospitalId, requestedByUserId: req.user?.id });
  await writeAuditLog({ actor: req.user, patientId: body.patientId, action: "lab_request.create", resourceType: "lab_request", resourceId: String(request._id) });
  res.status(201).json({ data: request });
}));

labResultsRouter.patch("/requests/:id/status", authenticate, authorize("doctor", "hospital_admin", "super_admin", "laboratory"), asyncHandler(async (req, res) => {
  const body = validate(requestStatusUpdateSchema, req.body);
  const request = await LabRequestModel.findById(String(req.params.id));
  if (!request) throw new ApiError(404, "Lab request not found", "LAB_REQUEST_NOT_FOUND");

  if (req.user?.role === "laboratory") {
    await ensureLaboratoryCanManage(req.user, request, true);
    if (!["accepted", "in_progress", "completed", "rejected"].includes(body.status)) {
      throw new ApiError(400, "Laboratories may only accept, progress, complete, or reject requests", "INVALID_LAB_REQUEST_STATUS");
    }
  } else {
    await ensurePatientAccess(req.user!, String(request.patientId), "labs");
  }

  const previousStatus = request.status;
  ensureRequestTransition(previousStatus, body.status);
  request.status = body.status;
  if (body.status === "accepted") request.acceptedAt = new Date();
  if (body.status === "rejected") request.rejectedAt = new Date();
  if (body.status === "completed") request.completedAt = new Date();
  if (body.rejectionReason !== undefined) request.rejectionReason = body.rejectionReason;
  if (body.clinicalNotes !== undefined) request.clinicalNotes = body.clinicalNotes;
  await request.save();

  if (body.status === "accepted" || body.status === "rejected") {
    await writeAuditLog({
      actor: req.user,
      patientId: String(request.patientId),
      action: `lab_request.${body.status}`,
      resourceType: "lab_request",
      resourceId: String(request._id),
      reason: body.rejectionReason,
      metadata: { previousStatus }
    });
  }

  res.json({ data: request });
}));

labResultsRouter.post("/", authenticate, authorize("doctor", "hospital_admin", "super_admin", "laboratory"), asyncHandler(async (req, res) => {
  const body = validate(createResultSchema, req.body);
  const request = body.requestId ? await LabRequestModel.findById(body.requestId) : null;
  if (body.requestId && !request) throw new ApiError(404, "Lab request not found", "LAB_REQUEST_NOT_FOUND");

  if (request && ["completed", "rejected"].includes(request.status)) {
    throw new ApiError(400, "Cannot upload results for a completed or rejected lab request", "LAB_REQUEST_CLOSED");
  }

  const payload = {
    patientId: request ? String(request.patientId) : body.patientId!,
    hospitalId: request ? String(request.hospitalId) : (body.hospitalId ?? req.user?.hospitalId),
    laboratoryId: request?.laboratoryId ? String(request.laboratoryId) : body.laboratoryId,
    requestId: body.requestId,
    testName: request ? request.testName : body.testName!,
    result: body.result,
    unit: body.unit,
    referenceRange: body.referenceRange,
    status: body.status,
    notes: body.notes,
    collectedAt: body.collectedAt,
    uploadedByUserId: req.user?.id
  };

  if (!payload.hospitalId) throw new ApiError(400, "hospitalId is required", "VALIDATION_ERROR");

  if (req.user?.role === "laboratory") {
    const laboratory = await ensureLaboratoryCanManage(req.user, payload, true);
    payload.laboratoryId = payload.laboratoryId ?? String(laboratory?._id);
  } else {
    await ensurePatientAccess(req.user!, payload.patientId, "labs");
  }

  const result = await LabResultModel.create(payload);
  const previousRequestStatus = request?.status;
  if (request) {
    request.status = "completed";
    request.completedAt = new Date();
    await request.save();
  }
  await writeAuditLog({ actor: req.user, patientId: payload.patientId, action: "lab_result.upload", resourceType: "lab_result", resourceId: String(result._id), metadata: { requestId: body.requestId, previousRequestStatus } });
  res.status(201).json({ data: result });
}));

labResultsRouter.patch("/:id", authenticate, authorize("doctor", "hospital_admin", "super_admin", "laboratory"), asyncHandler(async (req, res) => {
  const body = validate(updateResultSchema, req.body);
  const result = await LabResultModel.findById(String(req.params.id));
  if (!result) throw new ApiError(404, "Lab result not found", "LAB_RESULT_NOT_FOUND");

  if (req.user?.role === "laboratory") {
    await ensureLaboratoryCanManage(req.user, result, true);
  } else {
    await ensurePatientAccess(req.user!, String(result.patientId), "labs");
  }

  Object.assign(result, body, { uploadedByUserId: req.user?.id });
  await result.save();
  await writeAuditLog({ actor: req.user, patientId: String(result.patientId), action: "lab_result.update", resourceType: "lab_result", resourceId: String(result._id) });
  res.json({ data: result });
}));
