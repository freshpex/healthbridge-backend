import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { DoctorModel, HospitalModel, UserModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const doctorsRouter = Router();

const inviteDoctorSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  hospitalId: z.string().optional(),
  specialty: z.string().min(2),
  licenseNumber: z.string().min(3),
  department: z.string().min(2)
});

doctorsRouter.get(
  "/",
  authenticate,
  authorize("hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const filter = req.user?.role === "super_admin" ? {} : { hospitalId: req.user?.hospitalId };
    const doctors = await DoctorModel.find(filter).populate("userId", "name email role").lean();
    res.json({ data: doctors });
  })
);

doctorsRouter.post(
  "/",
  authenticate,
  authorize("hospital_admin", "super_admin"),
  asyncHandler(async (req, res) => {
    const body = validate(inviteDoctorSchema, req.body);
    if (!req.user?.hospitalId && req.user?.role !== "super_admin") throw new ApiError(400, "Hospital context missing", "HOSPITAL_REQUIRED");
    const hospitalId = req.user?.hospitalId ?? body.hospitalId;
    if (!hospitalId) throw new ApiError(400, "Hospital context is required for doctor invitation", "HOSPITAL_REQUIRED");
    const exists = await UserModel.exists({ email: body.email.toLowerCase() });
    if (exists) throw new ApiError(409, "Email already registered", "EMAIL_EXISTS");
    const passwordHash = await bcrypt.hash(body.password, 12);
    const user = await UserModel.create({ name: body.name, email: body.email, passwordHash, role: "doctor", hospitalId });
    const doctor = await DoctorModel.create({ userId: user._id, hospitalId, specialty: body.specialty, licenseNumber: body.licenseNumber, department: body.department });
    await HospitalModel.findByIdAndUpdate(hospitalId, { $addToSet: { staffIds: user._id } });
    await writeAuditLog({ actor: req.user, action: "doctor.invite", resourceType: "doctor", resourceId: String(doctor._id) });
    res.status(201).json({ data: doctor });
  })
);
