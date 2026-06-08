import { Router } from "express";
import { z } from "zod";
import { PrescriptionModel } from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const prescriptionsRouter = Router();

const schema = z.object({
  patientId: z.string(),
  hospitalId: z.string().optional(),
  medication: z.string(),
  dosage: z.string(),
  frequency: z.string(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  active: z.boolean().default(true)
});

prescriptionsRouter.get("/", authenticate, asyncHandler(async (req, res) => {
  const patientId = String(req.query.patientId ?? req.user?.patientId ?? "");
  await ensurePatientAccess(req.user!, patientId, "prescriptions");
  const data = await PrescriptionModel.find({ patientId }).sort({ createdAt: -1 }).lean();
  await writeAuditLog({ actor: req.user, patientId, action: "prescriptions.list", resourceType: "prescription" });
  res.json({ data });
}));

prescriptionsRouter.post("/", authenticate, authorize("doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(schema, req.body);
  await ensurePatientAccess(req.user!, body.patientId, "prescriptions");
  const prescription = await PrescriptionModel.create({ ...body, hospitalId: body.hospitalId ?? req.user?.hospitalId, doctorId: req.user?.id });
  await writeAuditLog({ actor: req.user, patientId: body.patientId, action: "prescription.create", resourceType: "prescription", resourceId: String(prescription._id) });
  res.status(201).json({ data: prescription });
}));
