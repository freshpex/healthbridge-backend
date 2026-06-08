import { Router } from "express";
import { z } from "zod";
import { AppointmentModel } from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const appointmentsRouter = Router();

const schema = z.object({
  patientId: z.string(),
  hospitalId: z.string().optional(),
  doctorId: z.string().optional(),
  reason: z.string(),
  scheduledAt: z.coerce.date(),
  status: z.enum(["scheduled", "completed", "cancelled"]).default("scheduled")
});

appointmentsRouter.get("/", authenticate, asyncHandler(async (req, res) => {
  const patientId = String(req.query.patientId ?? req.user?.patientId ?? "");
  await ensurePatientAccess(req.user!, patientId, "appointments");
  const data = await AppointmentModel.find({ patientId }).sort({ scheduledAt: 1 }).lean();
  res.json({ data });
}));

appointmentsRouter.post("/", authenticate, authorize("doctor", "hospital_admin", "super_admin"), asyncHandler(async (req, res) => {
  const body = validate(schema, req.body);
  await ensurePatientAccess(req.user!, body.patientId, "appointments");
  const appointment = await AppointmentModel.create({ ...body, hospitalId: body.hospitalId ?? req.user?.hospitalId, doctorId: body.doctorId ?? req.user?.id });
  await writeAuditLog({ actor: req.user, patientId: body.patientId, action: "appointment.create", resourceType: "appointment", resourceId: String(appointment._id) });
  res.status(201).json({ data: appointment });
}));
