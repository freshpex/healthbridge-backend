import { Router } from "express";
import { z } from "zod";
import { HospitalModel, PatientModel, UserModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const hospitalsRouter = Router();

const hospitalSchema = z.object({
  name: z.string().min(2),
  address: z.string().min(3),
  city: z.string().min(2),
  state: z.string().min(2),
  contactEmail: z.string().email(),
  specialties: z.array(z.string()).default([])
});

hospitalsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const hospitals = await HospitalModel.find({ status: { $ne: "suspended" } }).sort({ name: 1 }).lean();
    res.json({ data: hospitals });
  })
);

hospitalsRouter.post(
  "/",
  authenticate,
  authorize("super_admin"),
  asyncHandler(async (req, res) => {
    const data = validate(hospitalSchema, req.body);
    const hospital = await HospitalModel.create({ ...data, status: "approved" });
    await writeAuditLog({ actor: req.user, action: "hospital.create", resourceType: "hospital", resourceId: String(hospital._id) });
    res.status(201).json({ data: hospital });
  })
);

hospitalsRouter.patch(
  "/:id/approve",
  authenticate,
  authorize("super_admin"),
  asyncHandler(async (req, res) => {
    const hospital = await HospitalModel.findByIdAndUpdate(req.params.id, { status: "approved" }, { new: true });
    if (!hospital) throw new ApiError(404, "Hospital not found", "HOSPITAL_NOT_FOUND");
    await writeAuditLog({ actor: req.user, action: "hospital.approve", resourceType: "hospital", resourceId: String(hospital._id) });
    res.json({ data: hospital });
  })
);

hospitalsRouter.get(
  "/:id/patients",
  authenticate,
  authorize("doctor", "hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const hospitalId = String(req.params.id);
    if (req.user?.role !== "super_admin" && req.user?.hospitalId !== hospitalId) {
      throw new ApiError(403, "Cannot view another hospital's patients", "FORBIDDEN");
    }
    const patients = await PatientModel.find({ hospitalIds: hospitalId } as any).sort({ fullName: 1 }).lean();
    res.json({ data: patients });
  })
);

hospitalsRouter.post(
  "/:id/verify-patient/:patientId",
  authenticate,
  authorize("hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const hospitalId = String(req.params.id);
    const patientId = String(req.params.patientId);
    if (req.user?.role !== "super_admin" && req.user?.hospitalId !== hospitalId) throw new ApiError(403, "Forbidden", "FORBIDDEN");
    await PatientModel.findByIdAndUpdate(patientId, { $addToSet: { hospitalIds: hospitalId } });
    await HospitalModel.findByIdAndUpdate(hospitalId, { $addToSet: { connectedPatientIds: patientId } });
    await writeAuditLog({ actor: req.user, patientId, action: "patient.connection.verify", resourceType: "hospital", resourceId: hospitalId });
    res.json({ data: { verified: true } });
  })
);

hospitalsRouter.get(
  "/:id/staff",
  authenticate,
  authorize("hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const hospitalId = String(req.params.id);
    if (req.user?.role !== "super_admin" && req.user?.hospitalId !== hospitalId) throw new ApiError(403, "Forbidden", "FORBIDDEN");
    const staff = await UserModel.find({ hospitalId }).select("-passwordHash -refreshTokenHash").lean();
    res.json({ data: staff });
  })
);
