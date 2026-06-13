import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { DoctorModel, HospitalModel, PatientModel, UserModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const hospitalsRouter = Router();

const personnelSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(["doctor", "hospital_admin"]),
  phone: z.string().trim().optional(),
  specialty: z.string().trim().min(2).optional(),
  licenseNumber: z.string().trim().min(2).optional(),
  department: z.string().trim().min(2).optional()
}).superRefine((value, ctx) => {
  if (value.role === "doctor") {
    (["specialty", "licenseNumber", "department"] as const).forEach((field) => {
      if (!value[field]) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: `${field} is required for doctors` });
    });
  }
});

const personnelUpdateSchema = z.object({
  name: z.string().trim().min(2).optional(),
  phone: z.string().trim().optional(),
  isActive: z.boolean().optional(),
  specialty: z.string().trim().min(2).optional(),
  department: z.string().trim().min(2).optional(),
  acceptingAppointments: z.boolean().optional()
}).refine((value) => Object.keys(value).length > 0, { message: "At least one personnel field is required" });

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
  "/:id/staff",
  authenticate,
  authorize("hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const hospitalId = String(req.params.id);
    if (req.user?.role !== "super_admin" && req.user?.hospitalId !== hospitalId) throw new ApiError(403, "Forbidden", "FORBIDDEN");
    const hospital = await HospitalModel.findById(hospitalId);
    if (!hospital) throw new ApiError(404, "Hospital not found", "HOSPITAL_NOT_FOUND");
    const data = validate(personnelSchema, req.body);
    if (await UserModel.exists({ email: data.email.toLowerCase() })) throw new ApiError(409, "Email already registered", "EMAIL_EXISTS");
    const user = await UserModel.create({ name: data.name, email: data.email.toLowerCase(), passwordHash: await bcrypt.hash(data.password, 12), role: data.role, hospitalId, phone: data.phone });
    if (data.role === "doctor") {
      await DoctorModel.create({ userId: user._id, hospitalId, specialty: data.specialty, licenseNumber: data.licenseNumber, department: data.department, acceptingAppointments: true });
    }
    hospital.staffIds = [...(hospital.staffIds ?? []), user._id];
    await hospital.save();
    await writeAuditLog({ actor: req.user, action: "hospital.staff.create", resourceType: "user", resourceId: String(user._id) });
    res.status(201).json({ data: { id: String(user._id), name: user.name, email: user.email, role: user.role, hospitalId: String(user.hospitalId), phone: user.phone } });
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


hospitalsRouter.patch(
  "/:id/staff/:staffId",
  authenticate,
  authorize("hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const hospitalId = String(req.params.id);
    const staffId = String(req.params.staffId);
    if (req.user?.role !== "super_admin" && req.user?.hospitalId !== hospitalId) throw new ApiError(403, "Forbidden", "FORBIDDEN");
    const body = validate(personnelUpdateSchema, req.body);
    const staff = await UserModel.findOne({ _id: staffId, hospitalId }).select("-passwordHash -refreshTokenHash");
    if (!staff) throw new ApiError(404, "Hospital personnel not found", "PERSONNEL_NOT_FOUND");
    if (body.name !== undefined) staff.name = body.name;
    if (body.phone !== undefined) staff.phone = body.phone;
    if (body.isActive !== undefined) staff.isActive = body.isActive;
    await staff.save();
    if (staff.role === "doctor") {
      await DoctorModel.findOneAndUpdate(
        { userId: staff._id, hospitalId },
        { ...(body.specialty !== undefined ? { specialty: body.specialty } : {}), ...(body.department !== undefined ? { department: body.department } : {}), ...(body.acceptingAppointments !== undefined ? { acceptingAppointments: body.acceptingAppointments } : {}) },
        { new: true }
      );
    }
    await writeAuditLog({ actor: req.user, action: body.isActive === false ? "hospital.staff.deactivate" : "hospital.staff.update", resourceType: "user", resourceId: staffId });
    res.json({ data: { id: String(staff._id), name: staff.name, email: staff.email, role: staff.role, hospitalId: String(staff.hospitalId), phone: staff.phone, isActive: staff.isActive } });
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
