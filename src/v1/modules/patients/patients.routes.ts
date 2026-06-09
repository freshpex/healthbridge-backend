import { Router } from "express";
import { z } from "zod";
import {
  AppointmentModel,
  AuditLogModel,
  ConsentShareModel,
  HospitalModel,
  LabResultModel,
  MedicalRecordModel,
  PatientModel,
  PrescriptionModel,
  RecordRequestModel,
  UploadModel
} from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const patientsRouter = Router();

const profileSchema = z.object({
  bloodGroup: z.string().optional(),
  allergies: z.array(z.string()).optional(),
  chronicConditions: z.array(z.string()).optional(),
  currentMedications: z.array(z.string()).optional(),
  emergencyContact: z.object({ name: z.string(), relationship: z.string(), phone: z.string() }).optional()
});

patientsRouter.get(
  "/me",
  authenticate,
  authorize("patient"),
  asyncHandler(async (req, res) => {
    const patient = await PatientModel.findById(req.user?.patientId).populate("hospitalIds", "name city state status").lean();
    res.json({ data: patient });
  })
);

patientsRouter.get(
  "/me/dashboard",
  authenticate,
  authorize("patient"),
  asyncHandler(async (req, res) => {
    const patientId = String(req.user?.patientId);
    const [profile, records, labResults, prescriptions, appointments, shares, auditLogs, uploads] = await Promise.all([
      PatientModel.findById(patientId).populate("hospitalIds", "name city state status specialties contactEmail").lean(),
      MedicalRecordModel.find({ patientId }).sort({ recordDate: -1 }).lean(),
      LabResultModel.find({ patientId }).sort({ collectedAt: -1 }).lean(),
      PrescriptionModel.find({ patientId }).sort({ createdAt: -1 }).lean(),
      AppointmentModel.find({ patientId }).sort({ scheduledAt: 1 }).lean(),
      ConsentShareModel.find({ patientId }).sort({ createdAt: -1 }).lean(),
      AuditLogModel.find({ patientId }).sort({ createdAt: -1 }).limit(50).lean(),
      UploadModel.find({ patientId }).sort({ createdAt: -1 }).lean()
    ]);
    if (!profile) throw new ApiError(404, "Patient not found", "PATIENT_NOT_FOUND");
    await writeAuditLog({ actor: req.user, patientId, action: "patient.dashboard.read", resourceType: "patient", resourceId: patientId, ipAddress: req.ip });
    res.json({
      data: {
        profile,
        records,
        labResults,
        prescriptions,
        appointments,
        shares,
        auditLogs,
        uploads
      }
    });
  })
);

patientsRouter.patch(
  "/me",
  authenticate,
  authorize("patient"),
  asyncHandler(async (req, res) => {
    const body = validate(profileSchema, req.body);
    const patient = await PatientModel.findByIdAndUpdate(req.user?.patientId, body, { new: true });
    await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "patient.profile.update", resourceType: "patient", resourceId: req.user?.patientId });
    res.json({ data: patient });
  })
);

patientsRouter.get(
  "/:id",
  authenticate,
  authorize("patient", "doctor", "hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const patientId = String(req.params.id);
    await ensurePatientAccess(req.user!, patientId, "profile");
    const patient = await PatientModel.findById(patientId).populate("hospitalIds", "name city state").lean();
    if (!patient) throw new ApiError(404, "Patient not found", "PATIENT_NOT_FOUND");
    await writeAuditLog({ actor: req.user, patientId, action: "patient.profile.read", resourceType: "patient", resourceId: patientId, ipAddress: req.ip });
    res.json({ data: patient });
  })
);

patientsRouter.post(
  "/me/connect-hospitals",
  authenticate,
  authorize("patient"),
  asyncHandler(async (req, res) => {
    const body = validate(z.object({ hospitalIds: z.array(z.string()).min(1) }), req.body);
    const approved = await HospitalModel.find({ _id: { $in: body.hospitalIds }, status: "approved" }).lean();
    if (approved.length !== body.hospitalIds.length) throw new ApiError(400, "All hospitals must be approved", "HOSPITAL_NOT_APPROVED");
    await PatientModel.findByIdAndUpdate(req.user?.patientId, { $addToSet: { hospitalIds: { $each: body.hospitalIds } } });
    await HospitalModel.updateMany({ _id: { $in: body.hospitalIds } }, { $addToSet: { connectedPatientIds: req.user?.patientId } });
    await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "patient.hospital.connect", resourceType: "hospital", metadata: { hospitalIds: body.hospitalIds } });
    res.json({ data: { connected: body.hospitalIds } });
  })
);

patientsRouter.post(
  "/me/sync-requests",
  authenticate,
  authorize("patient"),
  asyncHandler(async (req, res) => {
    const body = validate(z.object({ hospitalId: z.string(), notes: z.string().optional() }), req.body);
    const request = await RecordRequestModel.create({ patientId: req.user?.patientId, hospitalId: body.hospitalId, notes: body.notes });
    await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "records.sync.request", resourceType: "record_request", resourceId: String(request._id) });
    res.status(201).json({ data: request });
  })
);
