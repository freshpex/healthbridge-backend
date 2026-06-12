import { ConsentShareModel, PatientModel } from "../../../database/models.js";
import type { AuthUser } from "../../../shared/interfaces/authenticated-request.js";
import { ApiError } from "../../../shared/utils/http.js";

export const emergencyCaseStatuses = ["requested", "triaged", "assigned", "in_progress", "dispatched", "en_route", "arrived", "active", "resolved", "cancelled"] as const;
export const emergencyCasePriorities = ["low", "medium", "high", "critical"] as const;

export type EmergencyCaseStatus = (typeof emergencyCaseStatuses)[number];
export type EmergencyCasePriority = (typeof emergencyCasePriorities)[number];
export type EmergencyCaseLike = {
  patientId?: unknown;
  hospitalId?: unknown;
  assignedUserId?: unknown;
  assignedServiceId?: unknown;
  createdByUserId?: unknown;
};

type CaseScopeQuery = Record<string, unknown>;

const stringId = (value: unknown) => (value ? String(value) : undefined);

export const emergencyCaseStatusTransitionAudit = (fromStatus: EmergencyCaseStatus, toStatus: EmergencyCaseStatus) => ({
  changed: fromStatus !== toStatus,
  action: fromStatus === toStatus ? "emergency_case.update" : "emergency_case.status_change",
  metadata: { fromStatus, toStatus }
});

export const isEmergencyCaseDirectlyAuthorized = (actor: AuthUser, emergencyCase: EmergencyCaseLike) => {
  const patientId = stringId(emergencyCase.patientId);
  const hospitalId = stringId(emergencyCase.hospitalId);
  const assignedUserId = stringId(emergencyCase.assignedUserId);
  const assignedServiceId = stringId(emergencyCase.assignedServiceId);
  const createdByUserId = stringId(emergencyCase.createdByUserId);

  if (actor.role === "super_admin") return true;
  if (actor.role === "patient") return !!actor.patientId && actor.patientId === patientId;
  if (actor.role === "emergency_staff") {
    return actor.id === assignedUserId || actor.id === createdByUserId || (!!actor.hospitalId && (actor.hospitalId === assignedServiceId || actor.hospitalId === hospitalId));
  }
  if (actor.role === "doctor" || actor.role === "hospital_admin") {
    return !!actor.hospitalId && (actor.hospitalId === hospitalId || actor.hospitalId === assignedServiceId);
  }
  return false;
};

export const buildEmergencyCaseScopeQuery = async (actor: AuthUser): Promise<CaseScopeQuery> => {
  if (actor.role === "super_admin") return {};
  if (actor.role === "patient") {
    if (!actor.patientId) throw new ApiError(403, "Patient account is not linked to a patient profile", "PATIENT_PROFILE_REQUIRED");
    return { patientId: actor.patientId };
  }

  if (actor.role === "emergency_staff") {
    const clauses: CaseScopeQuery[] = [{ assignedUserId: actor.id }, { createdByUserId: actor.id }];
    if (actor.hospitalId) clauses.push({ assignedServiceId: actor.hospitalId }, { hospitalId: actor.hospitalId });
    return { $or: clauses };
  }

  if (actor.role === "doctor" || actor.role === "hospital_admin") {
    if (!actor.hospitalId) throw new ApiError(403, "Hospital scoped account is not linked to a hospital", "HOSPITAL_SCOPE_REQUIRED");
    const [patients, shares] = await Promise.all([
      PatientModel.find({ hospitalIds: actor.hospitalId }).select("_id").lean(),
      ConsentShareModel.find({
        toHospitalId: actor.hospitalId,
        status: "active",
        scopes: { $in: ["emergency", "critical", "records"] },
        $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }]
      }).select("patientId").lean()
    ]);
    const patientIds = [...patients.map((patient) => String(patient._id)), ...shares.map((share) => String(share.patientId))];
    return { $or: [{ hospitalId: actor.hospitalId }, { assignedServiceId: actor.hospitalId }, { patientId: { $in: patientIds } }] };
  }

  throw new ApiError(403, "Role cannot access emergency cases", "EMERGENCY_CASE_ACCESS_DENIED");
};

export const assertCanViewEmergencyCase = async (actor: AuthUser, emergencyCase: EmergencyCaseLike) => {
  if (isEmergencyCaseDirectlyAuthorized(actor, emergencyCase)) return;
  if ((actor.role === "doctor" || actor.role === "hospital_admin") && actor.hospitalId && emergencyCase.patientId) {
    const [patient, consent] = await Promise.all([
      PatientModel.findOne({ _id: emergencyCase.patientId, hospitalIds: actor.hospitalId }).select("_id").lean(),
      ConsentShareModel.findOne({
        patientId: emergencyCase.patientId,
        toHospitalId: actor.hospitalId,
        status: "active",
        scopes: { $in: ["emergency", "critical", "records"] },
        $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }]
      }).select("_id").lean()
    ]);
    if (patient || consent) return;
  }
  throw new ApiError(403, "You are not authorized to access this emergency case", "EMERGENCY_CASE_ACCESS_DENIED");
};

export const assertCanMutateEmergencyCase = async (actor: AuthUser, emergencyCase: EmergencyCaseLike) => {
  await assertCanViewEmergencyCase(actor, emergencyCase);
  if (actor.role === "patient" && actor.patientId === stringId(emergencyCase.patientId)) return;
  if (["doctor", "hospital_admin", "emergency_staff", "super_admin"].includes(actor.role)) return;
  throw new ApiError(403, "Role cannot update emergency cases", "EMERGENCY_CASE_UPDATE_DENIED");
};
