import { Router } from "express";
import { z } from "zod";
import { AppointmentModel, HospitalModel, NotificationModel, UserModel } from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";

export const appointmentsRouter = Router();

const appointmentStatuses = ["requested", "scheduled", "accepted", "completed", "cancelled", "rejected", "reschedule_requested"] as const;
const providerOnlyStatuses = new Set<(typeof appointmentStatuses)[number]>(["accepted", "completed", "rejected"]);
const patientPatchStatuses = new Set<(typeof appointmentStatuses)[number]>(["cancelled", "reschedule_requested"]);

const createSchema = z.object({
  patientId: z.string().optional(),
  hospitalId: z.string().min(1, "Hospital is required").optional(),
  doctorId: z.string().min(1, "Doctor is required").optional(),
  reason: z.string().min(2),
  scheduledAt: z.coerce.date(),
  status: z.enum(appointmentStatuses).optional(),
  notes: z.string().optional()
});

const updateSchema = z.object({
  scheduledAt: z.coerce.date().optional(),
  reason: z.string().min(2).optional(),
  status: z.enum(appointmentStatuses).optional(),
  doctorId: z.string().optional(),
  notes: z.string().optional()
}).refine((body) => Object.keys(body).length > 0, "At least one appointment field is required");

const ensureHospitalAndDoctor = async (hospitalId: string, doctorId?: string) => {
  const hospital = await HospitalModel.findById(hospitalId).lean();
  if (!hospital) throw new ApiError(404, "Hospital not found for appointment booking", "HOSPITAL_NOT_FOUND");

  if (doctorId) {
    const doctor = await UserModel.findOne({ _id: doctorId, role: "doctor", hospitalId }).lean();
    if (!doctor) throw new ApiError(404, "Doctor not found for the selected hospital", "DOCTOR_NOT_FOUND");
  }
};

appointmentsRouter.get("/", authenticate, asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.user?.role === "patient") filter.patientId = req.user.patientId;
  else if (req.query.patientId) {
    await ensurePatientAccess(req.user!, String(req.query.patientId), "appointments");
    filter.patientId = String(req.query.patientId);
  } else if (req.user?.role !== "super_admin" && req.user?.hospitalId) {
    filter.hospitalId = req.user.hospitalId;
  }

  const data = await AppointmentModel.find(filter).sort({ scheduledAt: 1 }).lean();
  res.json({ data });
}));

appointmentsRouter.post("/", authenticate, asyncHandler(async (req, res) => {
  const body = validate(createSchema, req.body);
  const isPatient = req.user?.role === "patient";
  const patientId = isPatient ? req.user?.patientId : body.patientId;
  const hospitalId = body.hospitalId ?? req.user?.hospitalId;
  const doctorId = body.doctorId ?? (req.user?.role === "doctor" ? req.user.id : undefined);

  if (!patientId) throw new ApiError(400, "Patient context is required for appointment booking", "PATIENT_REQUIRED");
  if (!hospitalId) throw new ApiError(400, "Hospital is required for appointment booking", "HOSPITAL_REQUIRED");
  if (isPatient && body.patientId && body.patientId !== patientId) throw new ApiError(403, "Patients can only book their own appointments", "FORBIDDEN");
  if (isPatient && body.status && body.status !== "requested") throw new ApiError(403, "Patients cannot set provider-only appointment statuses", "APPOINTMENT_STATUS_FORBIDDEN");
  if (!isPatient && body.status && providerOnlyStatuses.has(body.status) && req.user?.role !== "doctor" && req.user?.role !== "hospital_admin" && req.user?.role !== "super_admin") {
    throw new ApiError(403, "You do not have permission for this appointment status", "APPOINTMENT_STATUS_FORBIDDEN");
  }

  await ensurePatientAccess(req.user!, patientId, "appointments");
  await ensureHospitalAndDoctor(hospitalId, doctorId);

  const status = isPatient ? "requested" : body.status ?? "scheduled";
  const appointment = await AppointmentModel.create({
    patientId,
    hospitalId,
    doctorId,
    reason: body.reason,
    scheduledAt: body.scheduledAt,
    status,
    requestedByUserId: req.user?.id,
    notes: body.notes
  });

  await writeAuditLog({ actor: req.user, patientId, action: "appointment.create", resourceType: "appointment", resourceId: String(appointment._id) });
  if (appointment.doctorId) {
    await NotificationModel.create({ userId: appointment.doctorId, title: "Appointment update", body: `Appointment ${appointment.status} for ${appointment.reason}`, type: "appointment" });
  }

  res.status(201).json({ data: appointment });
}));

appointmentsRouter.patch("/:id", authenticate, asyncHandler(async (req, res) => {
  const body = validate(updateSchema, req.body);
  const appointment = await AppointmentModel.findById(req.params.id);
  if (!appointment) throw new ApiError(404, "Appointment not found", "APPOINTMENT_NOT_FOUND");

  const patientId = String(appointment.patientId);
  await ensurePatientAccess(req.user!, patientId, "appointments");

  const isPatient = req.user?.role === "patient";
  if (isPatient) {
    if (req.user?.patientId !== patientId) throw new ApiError(403, "Patients can only update their own appointments", "FORBIDDEN");
    if (body.status && !patientPatchStatuses.has(body.status)) throw new ApiError(403, "Patients can only cancel or request a reschedule", "APPOINTMENT_STATUS_FORBIDDEN");
    if (!body.status && body.scheduledAt) body.status = "reschedule_requested";
    if (body.status === "reschedule_requested" && !body.scheduledAt) throw new ApiError(400, "A new date is required to request a reschedule", "SCHEDULED_AT_REQUIRED");
    if (body.doctorId !== undefined || body.notes !== undefined) throw new ApiError(403, "Patients cannot change appointment assignment or notes", "FORBIDDEN");
  }

  if (body.doctorId !== undefined) {
    await ensureHospitalAndDoctor(String(appointment.hospitalId), body.doctorId);
    appointment.doctorId = body.doctorId;
  }
  if (body.reason !== undefined) appointment.reason = body.reason;
  if (body.scheduledAt !== undefined) appointment.scheduledAt = body.scheduledAt;
  if (body.status !== undefined) appointment.status = body.status;
  if (body.notes !== undefined) appointment.notes = body.notes;

  await appointment.save();
  await writeAuditLog({ actor: req.user, patientId, action: "appointment.update", resourceType: "appointment", resourceId: String(appointment._id), metadata: { status: appointment.status } });
  if (appointment.doctorId) {
    await NotificationModel.create({ userId: appointment.doctorId, title: "Appointment update", body: `Appointment ${appointment.status} for ${appointment.reason}`, type: "appointment" });
  }

  res.json({ data: appointment });
}));

const loadAppointment = async (id: string) => {
  const appointment = await AppointmentModel.findById(id);
  if (!appointment) throw new ApiError(404, "Appointment not found", "APPOINTMENT_NOT_FOUND");
  return appointment;
};

const isProviderForAppointment = (user: NonNullable<Express.Request["user"]>, appointment: any) => {
  if (user.role === "super_admin") return true;
  if (user.role === "doctor" && String(appointment.doctorId ?? "") === String(user.id)) return true;
  if ((user.role === "doctor" || user.role === "hospital_admin") && user.hospitalId && String(appointment.hospitalId) === String(user.hospitalId)) return true;
  return false;
};

const assertAppointmentActionAccess = (user: NonNullable<Express.Request["user"]>, appointment: any) => {
  if (user.role === "patient") {
    if (String(user.patientId) !== String(appointment.patientId)) throw new ApiError(403, "Forbidden", "FORBIDDEN");
    return;
  }
  if (!isProviderForAppointment(user, appointment)) throw new ApiError(403, "Forbidden", "FORBIDDEN");
};

appointmentsRouter.patch("/:id/cancel", authenticate, asyncHandler(async (req, res) => {
  const appointment = await loadAppointment(String(req.params.id));
  assertAppointmentActionAccess(req.user!, appointment);
  appointment.status = "cancelled";
  await appointment.save();
  res.json({ data: appointment });
}));

appointmentsRouter.patch("/:id/reschedule", authenticate, asyncHandler(async (req, res) => {
  const body = validate(z.object({ scheduledAt: z.coerce.date() }), req.body);
  const appointment = await loadAppointment(String(req.params.id));
  assertAppointmentActionAccess(req.user!, appointment);
  appointment.scheduledAt = body.scheduledAt;
  if (req.user?.role === "patient") appointment.status = "reschedule_requested";
  await appointment.save();
  res.json({ data: appointment });
}));

for (const [path, status] of [["accept", "accepted"], ["reject", "rejected"], ["complete", "completed"]] as const) {
  appointmentsRouter.patch(`/:id/${path}`, authenticate, asyncHandler(async (req, res) => {
    const appointment = await loadAppointment(String(req.params.id));
    if (!isProviderForAppointment(req.user!, appointment)) throw new ApiError(403, "Forbidden", "FORBIDDEN");
    appointment.status = status;
    await appointment.save();
    res.json({ data: appointment });
  }));
}
