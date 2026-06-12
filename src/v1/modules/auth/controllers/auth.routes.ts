import bcrypt from "bcryptjs";
import { Router } from "express";
import {
  HospitalModel,
  PatientModel,
  UserModel,
  LaboratoryModel,
  EmergencyStaffRequestModel
} from "../../../../database/models.js";
import { writeAuditLog } from "../../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../../shared/utils/http.js";
import { authenticate } from "../guards/auth.middleware.js";
import { authorize } from "../guards/roles.middleware.js";
import { emergencyStaffRequestSchema, emergencyStaffRequestReviewSchema, loginSchema, refreshSchema, signupSchema } from "../dto/auth.dto.js";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../services/token.service.js";

export const authRouter = Router();

const serializeUser = (user: any) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
  hospitalId: user.hospitalId ? String(user.hospitalId) : undefined,
  patientId: user.patientId ? String(user.patientId) : undefined
});


const serializeEmergencyStaffRequest = (request: any) => ({
  id: String(request._id),
  fullName: request.fullName,
  organizationName: request.organizationName,
  emergencyRole: request.emergencyRole,
  certificationNumber: request.certificationNumber,
  email: request.email,
  phone: request.phone,
  status: request.status,
  reviewedAt: request.reviewedAt,
  userId: request.userId ? String(request.userId) : undefined
});

const issueTokens = async (user: any) => {
  const authUser = serializeUser(user);
  const accessToken = signAccessToken(authUser);
  const refreshToken = signRefreshToken(authUser);
  user.refreshTokenHash = await bcrypt.hash(refreshToken, 12);
  await user.save();
  return { accessToken, refreshToken, user: authUser };
};


authRouter.post(
  "/emergency-staff/requests",
  asyncHandler(async (req, res) => {
    const body = validate(emergencyStaffRequestSchema, req.body);
    const normalizedEmail = body.email.toLowerCase();
    const existingUser = await UserModel.exists({ email: normalizedEmail });
    if (existingUser) throw new ApiError(409, "Email already registered", "EMAIL_EXISTS");

    const existingRequest = await EmergencyStaffRequestModel.exists({ email: normalizedEmail, status: "pending" });
    if (existingRequest) throw new ApiError(409, "Emergency staff request is already pending", "REQUEST_PENDING");

    const passwordHash = await bcrypt.hash(body.password, 12);
    const request = await EmergencyStaffRequestModel.create({
      fullName: body.fullName,
      organizationName: body.organizationName,
      emergencyRole: body.emergencyRole,
      certificationNumber: body.certificationNumber,
      email: normalizedEmail,
      phone: body.phone,
      passwordHash
    });

    await writeAuditLog({
      action: "emergency_staff.request",
      resourceType: "emergency_staff_request",
      resourceId: String(request._id),
      ipAddress: req.ip,
      metadata: { organizationName: body.organizationName, emergencyRole: body.emergencyRole }
    });

    res.status(202).json({ data: serializeEmergencyStaffRequest(request) });
  })
);

authRouter.get(
  "/emergency-staff/requests",
  authenticate,
  authorize("super_admin"),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const filter: Record<string, string> = status ? { status } : {};
    const requests = await EmergencyStaffRequestModel.find(filter as any).sort({ createdAt: -1 }).lean();
    res.json({ data: requests.map(serializeEmergencyStaffRequest) });
  })
);

authRouter.patch(
  "/emergency-staff/requests/:id/approve",
  authenticate,
  authorize("super_admin"),
  asyncHandler(async (req, res) => {
    const request = await EmergencyStaffRequestModel.findById(req.params.id);
    if (!request) throw new ApiError(404, "Emergency staff request not found", "REQUEST_NOT_FOUND");
    if (request.status !== "pending") throw new ApiError(400, "Emergency staff request has already been reviewed", "REQUEST_ALREADY_REVIEWED");

    const existingUser = await UserModel.exists({ email: request.email });
    if (existingUser) throw new ApiError(409, "Email already registered", "EMAIL_EXISTS");

    const user = await UserModel.create({
      name: request.fullName,
      email: request.email,
      passwordHash: request.passwordHash,
      role: "emergency_staff"
    });

    request.status = "approved";
    request.reviewedByUserId = req.user?.id as any;
    request.reviewedAt = new Date();
    request.userId = user._id;
    await request.save();

    await writeAuditLog({ actor: req.user, action: "emergency_staff.approve", resourceType: "emergency_staff_request", resourceId: String(request._id) });
    res.status(201).json({ data: serializeEmergencyStaffRequest(request) });
  })
);

authRouter.patch(
  "/emergency-staff/requests/:id/reject",
  authenticate,
  authorize("super_admin"),
  asyncHandler(async (req, res) => {
    const body = validate(emergencyStaffRequestReviewSchema, req.body);
    const request = await EmergencyStaffRequestModel.findById(req.params.id);
    if (!request) throw new ApiError(404, "Emergency staff request not found", "REQUEST_NOT_FOUND");
    if (request.status !== "pending") throw new ApiError(400, "Emergency staff request has already been reviewed", "REQUEST_ALREADY_REVIEWED");

    request.status = "rejected";
    request.reviewedByUserId = req.user?.id as any;
    request.reviewedAt = new Date();
    request.rejectionReason = body.reason;
    await request.save();

    await writeAuditLog({ actor: req.user, action: "emergency_staff.reject", resourceType: "emergency_staff_request", resourceId: String(request._id), reason: body.reason });
    res.json({ data: serializeEmergencyStaffRequest(request) });
  })
);

authRouter.post(
  "/signup",
  asyncHandler(async (req, res) => {
    const body = validate(signupSchema, req.body);
    const exists = await UserModel.exists({ email: body.email.toLowerCase() });
    if (exists) throw new ApiError(409, "Email already registered", "EMAIL_EXISTS");

    // Allowed self-registration roles
    const selfRegistrationRoles = ["patient", "hospital_admin", "laboratory"];
    if (!selfRegistrationRoles.includes(body.role)) {
      throw new ApiError(400, "Doctors and emergency staff are invited by a hospital admin", "INVITE_REQUIRED");
    }

    const requestedHospitalIds = body.role === "patient" ? (body.hospitalIds ?? []) : [];
    if (requestedHospitalIds.length > 0) {
      const approved = await HospitalModel.find({ _id: { $in: requestedHospitalIds }, status: "approved" }).select("_id").lean();
      if (approved.length !== requestedHospitalIds.length) {
        throw new ApiError(400, "Patients can only connect to approved hospitals", "HOSPITAL_NOT_APPROVED");
      }
    }

    const passwordHash = await bcrypt.hash(body.password, 12);
    const user = await UserModel.create({ name: body.name, email: body.email, passwordHash, role: body.role });

    if (body.role === "patient") {
      const patient = await PatientModel.create({
        userId: user._id,
        fullName: body.name,
        hospitalIds: requestedHospitalIds,
        allergies: ["Penicillin"],
        chronicConditions: ["Asthma"],
        currentMedications: ["Albuterol inhaler"],
        emergencyContact: { name: "Jordan Lee", relationship: "Spouse", phone: "+1 555 0100" },
        emergencyCode: `HB-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
      });
      user.patientId = patient._id;
      await HospitalModel.updateMany({ _id: { $in: requestedHospitalIds } }, { $addToSet: { connectedPatientIds: patient._id } });
    }

    if (body.role === "hospital_admin") {
      if (!body.hospital) throw new ApiError(400, "Hospital registration data is required", "HOSPITAL_REQUIRED");
      const hospital = await HospitalModel.create({ ...body.hospital, status: "pending" });
      user.hospitalId = hospital._id;
      hospital.staffIds = [user._id];
      await hospital.save();
    }

    if (body.role === "laboratory") {
      if (!body.labName || !body.certificationNumber || !body.department) {
        throw new ApiError(400, "Lab name, certification number, and department are required", "MISSING_LAB_INFO");
      }
      
      const isStandalone = !body.hospitalId;
      let hospital = null;
      
      if (!isStandalone) {
        hospital = await HospitalModel.findById(body.hospitalId);
        if (!hospital) throw new ApiError(404, "Hospital not found", "HOSPITAL_NOT_FOUND");
      }
      
      await LaboratoryModel.create({
        userId: user._id,
        hospitalId: body.hospitalId || undefined,
        labName: body.labName,
        certificationNumber: body.certificationNumber,
        department: body.department,
        testCapabilities: body.testCapabilities ?? [],
        isStandalone: isStandalone,
        isActive: false  // Pending approval
      });
      
      if (hospital) {
        user.hospitalId = hospital._id;
        if (!hospital.staffIds) hospital.staffIds = [];
        hospital.staffIds.push(user._id);
        await hospital.save();
      }
    }

    await user.save();
    await writeAuditLog({ actor: serializeUser(user), patientId: user.patientId ? String(user.patientId) : undefined, action: "auth.signup", resourceType: "user", resourceId: String(user._id) });
    res.status(201).json({ data: await issueTokens(user) });
  })
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const body = validate(loginSchema, req.body);
    const user = await UserModel.findOne({ email: body.email.toLowerCase() });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      throw new ApiError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }
    await writeAuditLog({ actor: serializeUser(user), patientId: user.patientId ? String(user.patientId) : undefined, action: "auth.login", resourceType: "user", resourceId: String(user._id), ipAddress: req.ip });
    res.json({ data: await issueTokens(user) });
  })
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const body = validate(refreshSchema, req.body);
    const payload = verifyRefreshToken(body.refreshToken);
    const user = await UserModel.findById(payload.id);
    if (!user?.refreshTokenHash || !(await bcrypt.compare(body.refreshToken, user.refreshTokenHash))) {
      throw new ApiError(401, "Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }
    res.json({ data: await issueTokens(user) });
  })
);

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ data: req.user });
  })
);

authRouter.post(
  "/logout",
  authenticate,
  asyncHandler(async (req, res) => {
    await UserModel.findByIdAndUpdate(req.user?.id, { $unset: { refreshTokenHash: "" } });
    res.status(204).send();
  })
);
