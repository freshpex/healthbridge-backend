import { ConsentShareModel, PatientModel } from "../../database/models.js";
import type { AuthUser } from "../interfaces/authenticated-request.js";
import { ApiError } from "../utils/http.js";

export const ensurePatientAccess = async (actor: AuthUser, patientId: string, scope = "records") => {
  if (actor.role === "super_admin") return;
  if (actor.role === "patient" && actor.patientId === patientId) return;

  const patient = await PatientModel.findById(patientId).lean();
  if (!patient) throw new ApiError(404, "Patient not found", "PATIENT_NOT_FOUND");
  const hospitalIds = (patient.hospitalIds ?? []).map(String);

  if ((actor.role === "doctor" || actor.role === "hospital_admin") && actor.hospitalId && hospitalIds.includes(actor.hospitalId)) {
    return;
  }

  if ((actor.role === "doctor" || actor.role === "hospital_admin") && actor.hospitalId) {
    const consent = await ConsentShareModel.findOne({
      patientId,
      toHospitalId: actor.hospitalId,
      status: "active",
      scopes: { $in: [scope, "critical"] },
      $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }]
    } as any).lean();
    if (consent) return;
  }

  throw new ApiError(403, "No consent or relationship grants access to this patient", "PATIENT_ACCESS_DENIED");
};
