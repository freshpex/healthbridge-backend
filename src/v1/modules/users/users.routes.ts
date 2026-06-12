import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import {
  AppointmentModel,
  DoctorModel,
  EmergencyCaseModel,
  HospitalModel,
  LabResultModel,
  LaboratoryModel,
  MedicalRecordModel,
  MessageConversationModel,
  MessageModel,
  NotificationModel,
  PatientModel,
  PrescriptionModel,
  UserModel
} from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const usersRouter = Router();

const accountSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  avatarUrl: z.union([z.string().url(), z.literal("")]).optional(),
  notificationPreferences: z.object({
    email: z.boolean().optional(),
    sms: z.boolean().optional(),
    push: z.boolean().optional(),
    clinicalAlerts: z.boolean().optional(),
    appointmentReminders: z.boolean().optional(),
    appointments: z.boolean().optional(),
    labResults: z.boolean().optional(),
    emergencyAlerts: z.boolean().optional(),
    marketing: z.boolean().optional()
  }).optional(),
  patientProfile: z.object({
    fullName: z.string().min(2).optional(),
    dateOfBirth: z.coerce.date().optional(),
    gender: z.string().optional(),
    address: z.string().optional(),
    bloodGroup: z.string().optional(),
    allergies: z.array(z.string()).optional(),
    chronicConditions: z.array(z.string()).optional(),
    currentMedications: z.array(z.string()).optional(),
    emergencyContact: z.object({ name: z.string().optional(), relationship: z.string().optional(), phone: z.string().optional() }).optional()
  }).optional(),
  doctorProfile: z.object({
    specialty: z.string().optional(),
    licenseNumber: z.string().optional(),
    department: z.string().optional(),
    acceptingAppointments: z.boolean().optional(),
    availability: z.union([
      z.array(z.object({ day: z.string(), start: z.string(), end: z.string() })),
      z.string()
    ]).optional(),
    hospitalAffiliation: z.string().optional()
  }).optional(),
  labProfile: z.object({
    labName: z.string().optional(),
    department: z.string().optional(),
    certificationNumber: z.string().optional(),
    testCapabilities: z.array(z.string()).optional()
  }).optional(),
  hospitalProfile: z.object({
    name: z.string().min(2).optional(),
    address: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    contactEmail: z.string().email().optional(),
    specialties: z.array(z.string()).optional()
  }).optional(),
  emergencyProfile: z.object({
    organizationName: z.string().optional(),
    serviceArea: z.string().optional(),
    certificationNumber: z.string().optional(),
    dispatchContact: z.string().optional()
  }).optional(),
  profile: z.record(z.string(), z.unknown()).optional()
});

const passwordSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8) });

const publicUserProjection = "-passwordHash -refreshTokenHash";

const sanitizeUser = <T extends Record<string, any> | null | undefined>(user: T) => {
  if (!user) return user;
  const safe = { ...user };
  delete safe.passwordHash;
  delete safe.refreshTokenHash;
  return safe;
};

const pickAllowed = (source: Record<string, unknown> | undefined, allowed: string[]) => {
  const update: Record<string, unknown> = {};
  for (const field of allowed) {
    if (source && Object.prototype.hasOwnProperty.call(source, field)) update[field] = source[field];
  }
  return update;
};

const profileForUser = async (user: NonNullable<Express.Request["user"]>) => {
  const account = sanitizeUser(await UserModel.findById(user.id).select(publicUserProjection).lean());
  const [patientProfile, doctorProfile, labProfile, hospitalProfile] = await Promise.all([
    user.patientId ? PatientModel.findById(user.patientId).populate("hospitalIds", "name city state status specialties contactEmail").lean() : undefined,
    user.role === "doctor" ? DoctorModel.findOne({ userId: user.id }).lean() : undefined,
    user.role === "laboratory" ? LaboratoryModel.findOne({ userId: user.id }).lean() : undefined,
    user.hospitalId ? HospitalModel.findById(user.hospitalId).lean() : undefined
  ]);
  const profile = patientProfile ?? doctorProfile ?? labProfile ?? hospitalProfile ?? null;
  return { account, profile, patientProfile, doctorProfile, labProfile, hospitalProfile };
};

usersRouter.get(
  "/",
  authenticate,
  authorize("super_admin"),
  asyncHandler(async (_req, res) => {
    const users = await UserModel.find().select(publicUserProjection).sort({ createdAt: -1 }).lean();
    res.json({ data: users.map(sanitizeUser) });
  })
);

usersRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ data: await profileForUser(req.user!) });
  })
);

usersRouter.patch(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const body = validate(accountSchema, req.body);
    if (body.email) {
      const exists = await UserModel.exists({ email: body.email.toLowerCase(), _id: { $ne: req.user?.id } });
      if (exists) throw new ApiError(409, "Email already registered", "EMAIL_EXISTS");
    }
    const userPatch: Record<string, unknown> = {};
    for (const key of ["name", "email", "phone", "notificationPreferences"] as const) {
      if (body[key] !== undefined) userPatch[key] = body[key];
    }
    if (body.avatarUrl !== undefined) userPatch.avatarUrl = body.avatarUrl || undefined;
    if (req.user?.role === "emergency_staff" && body.emergencyProfile) userPatch.emergencyProfile = body.emergencyProfile;
    if (Object.keys(userPatch).length) await UserModel.findByIdAndUpdate(req.user?.id, userPatch, { new: true });
    if (req.user?.role === "patient" && (body.patientProfile || body.profile)) {
      const patientProfile = body.patientProfile ?? pickAllowed(body.profile, ["fullName", "dateOfBirth", "bloodGroup", "allergies", "chronicConditions", "currentMedications", "emergencyContact", "emergencyAccessEnabled"]);
      await PatientModel.findByIdAndUpdate(req.user.patientId, patientProfile, { new: true });
      if (patientProfile.fullName) {
        await UserModel.findByIdAndUpdate(req.user.id, { name: patientProfile.fullName }, { new: true });
      }
    }
    if (req.user?.role === "doctor" && (body.doctorProfile || body.profile)) {
      const rawDoctorProfile = body.doctorProfile ?? pickAllowed(body.profile, ["specialty", "department"]);
      const doctorProfile = typeof rawDoctorProfile.availability === "string"
        ? { ...rawDoctorProfile, availabilityText: rawDoctorProfile.availability, availability: undefined }
        : rawDoctorProfile;
      await DoctorModel.findOneAndUpdate({ userId: req.user.id }, doctorProfile, { new: true });
    }
    if (req.user?.role === "laboratory" && (body.labProfile || body.profile)) {
      await LaboratoryModel.findOneAndUpdate({ userId: req.user.id }, body.labProfile ?? pickAllowed(body.profile, ["labName", "department", "testCapabilities"]), { new: true });
    }
    if ((req.user?.role === "hospital_admin" || req.user?.role === "super_admin") && (body.hospitalProfile || body.profile) && req.user.hospitalId) {
      await HospitalModel.findByIdAndUpdate(req.user.hospitalId, body.hospitalProfile ?? pickAllowed(body.profile, ["name", "address", "city", "state", "contactEmail", "specialties"]), { new: true });
    }
    await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "account.profile.update", resourceType: "user", resourceId: req.user?.id });
    res.json({ data: await profileForUser(req.user!) });
  })
);

usersRouter.post(
  "/me/change-password",
  authenticate,
  asyncHandler(async (req, res) => {
    const body = validate(passwordSchema, req.body);
    const user = await UserModel.findById(req.user?.id);
    if (!user || !(await bcrypt.compare(body.currentPassword, user.passwordHash))) throw new ApiError(401, "Current password is incorrect", "BAD_CURRENT_PASSWORD");
    user.passwordHash = await bcrypt.hash(body.newPassword, 12);
    user.refreshTokenHash = undefined;
    await user.save();
    await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "account.password.change", resourceType: "user", resourceId: req.user?.id });
    res.status(204).send();
  })
);

usersRouter.get(
  "/me/notifications",
  authenticate,
  asyncHandler(async (req, res) => {
    const notifications = await NotificationModel.find({ userId: req.user?.id }).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ data: notifications });
  })
);

usersRouter.patch(
  "/me/notifications/:id/read",
  authenticate,
  asyncHandler(async (req, res) => {
    const notification = await NotificationModel.findOneAndUpdate({ _id: req.params.id, userId: req.user?.id }, { readAt: new Date() }, { new: true });
    if (!notification) throw new ApiError(404, "Notification not found", "NOTIFICATION_NOT_FOUND");
    res.json({ data: notification });
  })
);

usersRouter.get(
  "/me/workspace",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = req.user!;

    if (user.role === "laboratory") {
      const laboratory = await LaboratoryModel.findOne({ userId: user.id }).lean();
      const laboratoryId = laboratory?._id;
      const hospitalId = laboratory?.hospitalId ?? user.hospitalId;
      const labResultFilter = {
        $or: [
          ...(laboratoryId ? [{ laboratoryId }] : []),
          { uploadedByUserId: user.id },
          ...(hospitalId ? [{ hospitalId }] : [])
        ]
      };
      const [labResults, notifications] = await Promise.all([
        LabResultModel.find(labResultFilter).sort({ collectedAt: -1 }).limit(100).lean(),
        NotificationModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(25).lean()
      ]);
      const profile = { account: sanitizeUser(user), labProfile: laboratory };
      return res.json({ data: { profile, patients: [], staff: [], doctors: [], appointments: [], records: [], labResults, prescriptions: [], notifications, messages: [], hospitals: [], laboratories: laboratory ? [laboratory] : [], emergencyCases: [] } });
    }

    if (user.role === "emergency_staff") {
      const hospitalScopedFilter = user.hospitalId ? { hospitalId: user.hospitalId } : {};
      const emergencyCaseFilter = user.hospitalId
        ? { $or: [{ assignedUserId: user.id }, { assignedResponderId: user.id }, { assignedServiceId: user.hospitalId }, { hospitalId: user.hospitalId }] }
        : { $or: [{ assignedUserId: user.id }, { assignedResponderId: user.id }, { createdByUserId: user.id }] };
      const [emergencyCases, appointments, records, labResults, notifications] = await Promise.all([
        EmergencyCaseModel.find(emergencyCaseFilter).sort({ createdAt: -1 }).limit(100).lean(),
        user.hospitalId ? AppointmentModel.find(hospitalScopedFilter).sort({ scheduledAt: 1 }).limit(100).lean() : [],
        user.hospitalId ? MedicalRecordModel.find(hospitalScopedFilter).sort({ recordDate: -1 }).limit(100).lean() : [],
        user.hospitalId ? LabResultModel.find(hospitalScopedFilter).sort({ collectedAt: -1 }).limit(100).lean() : [],
        NotificationModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(25).lean()
      ]);
      const profile = { account: sanitizeUser(user) };
      return res.json({ data: { profile, patients: [], staff: [], doctors: [], appointments, records, labResults, prescriptions: [], notifications, messages: [], hospitals: [], laboratories: [], emergencyCases } });
    }

    const hospitalFilter = user.role === "super_admin" ? {} : user.hospitalId ? { hospitalId: user.hospitalId } : {};
    const patientFilter = user.role === "patient" ? { patientId: user.patientId } : user.role === "super_admin" ? {} : user.hospitalId ? { hospitalId: user.hospitalId } : {};
    const conversationIds = await MessageConversationModel.find({ participantUserIds: user.id } as any).distinct("_id");
    const [profile, patients, staff, doctors, appointments, records, labResults, prescriptions, notifications, messages, hospitals, laboratories] = await Promise.all([
      profileForUser(user),
      user.role === "patient" ? [] : user.role === "super_admin" ? PatientModel.find().sort({ fullName: 1 }).limit(100).lean() : PatientModel.find({ hospitalIds: user.hospitalId }).sort({ fullName: 1 }).limit(100).lean(),
      user.hospitalId || user.role === "super_admin" ? UserModel.find(user.role === "super_admin" ? {} : { hospitalId: user.hospitalId }).select(publicUserProjection).sort({ role: 1, name: 1 }).limit(100).lean() : [],
      user.hospitalId || user.role === "super_admin" ? DoctorModel.find(hospitalFilter).sort({ specialty: 1 }).limit(100).lean() : [],
      AppointmentModel.find(patientFilter).sort({ scheduledAt: 1 }).limit(100).lean(),
      MedicalRecordModel.find(patientFilter).sort({ recordDate: -1 }).limit(100).lean(),
      LabResultModel.find(patientFilter).sort({ collectedAt: -1 }).limit(100).lean(),
      PrescriptionModel.find(patientFilter).sort({ createdAt: -1 }).limit(100).lean(),
      NotificationModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(25).lean(),
      MessageModel.find({ conversationId: { $in: conversationIds } }).sort({ createdAt: -1 }).limit(50).lean(),
      user.role === "super_admin" ? HospitalModel.find().sort({ name: 1 }).limit(100).lean() : [],
      user.role === "super_admin" || user.role === "hospital_admin" ? LaboratoryModel.find(user.role === "super_admin" ? {} : user.hospitalId ? { hospitalId: user.hospitalId } : { userId: user.id }).sort({ labName: 1 }).limit(100).lean() : []
    ]);
    res.json({ data: { profile, patients, staff: staff.map(sanitizeUser), doctors, appointments, records, labResults, prescriptions, notifications, messages, hospitals, laboratories } });
  })
);

