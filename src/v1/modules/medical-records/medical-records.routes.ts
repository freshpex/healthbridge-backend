import { Router } from "express";
import { z } from "zod";
import { MedicalRecordModel } from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const medicalRecordsRouter = Router();

const recordSchema = z.object({
  patientId: z.string(),
  hospitalId: z.string().optional(),
  type: z.enum(["visit", "diagnosis", "imaging", "surgery", "emergency", "document"]),
  title: z.string().min(2),
  summary: z.string().min(3),
  diagnosisCodes: z.array(z.string()).default([]),
  critical: z.boolean().default(false),
  recordDate: z.coerce.date().optional()
});

medicalRecordsRouter.get(
  "/",
  authenticate,
  asyncHandler(async (req, res) => {
    const patientId = String(req.query.patientId ?? req.user?.patientId ?? "");
    await ensurePatientAccess(req.user!, patientId, "records");
    const records = await MedicalRecordModel.find({ patientId }).sort({ recordDate: -1 }).lean();
    await writeAuditLog({ actor: req.user, patientId, action: "medical_records.list", resourceType: "medical_record", ipAddress: req.ip });
    res.json({ data: records });
  })
);

medicalRecordsRouter.post(
  "/",
  authenticate,
  authorize("doctor", "hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const body = validate(recordSchema, req.body);
    await ensurePatientAccess(req.user!, body.patientId, "records");
    const record = await MedicalRecordModel.create({ ...body, hospitalId: body.hospitalId ?? req.user?.hospitalId, doctorId: req.user?.role === "doctor" ? req.user.id : undefined });
    await writeAuditLog({ actor: req.user, patientId: body.patientId, action: "medical_record.create", resourceType: "medical_record", resourceId: String(record._id) });
    res.status(201).json({ data: record });
  })
);
