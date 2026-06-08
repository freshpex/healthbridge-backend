import { Router } from "express";
import { z } from "zod";
import { LabResultModel } from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const labResultsRouter = Router();

const schema = z.object({
  patientId: z.string(),
  hospitalId: z.string().optional(),
  testName: z.string(),
  result: z.string(),
  unit: z.string().optional(),
  referenceRange: z.string().optional(),
  status: z.enum(["normal", "abnormal", "critical"]).default("normal"),
  collectedAt: z.coerce.date().optional()
});

labResultsRouter.get("/", authenticate, asyncHandler(async (req, res) => {
  const patientId = String(req.query.patientId ?? req.user?.patientId ?? "");
  await ensurePatientAccess(req.user!, patientId, "labs");
  const data = await LabResultModel.find({ patientId }).sort({ collectedAt: -1 }).lean();
  await writeAuditLog({ actor: req.user, patientId, action: "lab_results.list", resourceType: "lab_result" });
  res.json({ data });
}));

labResultsRouter.post("/", authenticate, authorize("doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(schema, req.body);
  await ensurePatientAccess(req.user!, body.patientId, "labs");
  const result = await LabResultModel.create({ ...body, hospitalId: body.hospitalId ?? req.user?.hospitalId });
  await writeAuditLog({ actor: req.user, patientId: body.patientId, action: "lab_result.create", resourceType: "lab_result", resourceId: String(result._id) });
  res.status(201).json({ data: result });
}));
