import { Router } from "express";
import { z } from "zod";
import { MedicalRecordModel, PatientModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const emergencyAccessRouter = Router();

emergencyAccessRouter.post("/enable", authenticate, authorize("patient"), asyncHandler(async (req, res) => {
  const code = `HB-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const patient = await PatientModel.findByIdAndUpdate(req.user?.patientId, { emergencyAccessEnabled: true, emergencyCode: code }, { new: true });
  await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "emergency.enable", resourceType: "patient", resourceId: req.user?.patientId });
  res.json({ data: { code: patient?.emergencyCode } });
}));

emergencyAccessRouter.post("/disable", authenticate, authorize("patient"), asyncHandler(async (req, res) => {
  await PatientModel.findByIdAndUpdate(req.user?.patientId, { emergencyAccessEnabled: false });
  await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "emergency.disable", resourceType: "patient", resourceId: req.user?.patientId });
  res.json({ data: { disabled: true } });
}));

emergencyAccessRouter.post("/resolve", authenticate, authorize("emergency_staff", "doctor"), asyncHandler(async (req, res) => {
  const body = validate(z.object({ code: z.string().min(4), reason: z.string().min(3) }), req.body);
  const patient = await PatientModel.findOne({ emergencyCode: body.code, emergencyAccessEnabled: true }).lean();
  if (!patient) throw new ApiError(404, "Emergency code is invalid or disabled", "EMERGENCY_CODE_INVALID");
  const criticalRecords = await MedicalRecordModel.find({ patientId: patient._id, critical: true }).sort({ recordDate: -1 }).limit(5).lean();
  await writeAuditLog({ actor: req.user, patientId: String(patient._id), action: "emergency.access", resourceType: "patient", resourceId: String(patient._id), reason: body.reason, ipAddress: req.ip, emergency: true });
  res.json({
    data: {
      fullName: patient.fullName,
      bloodGroup: patient.bloodGroup,
      allergies: patient.allergies,
      chronicConditions: patient.chronicConditions,
      currentMedications: patient.currentMedications,
      emergencyContact: patient.emergencyContact,
      recentCriticalRecords: criticalRecords
    }
  });
}));
