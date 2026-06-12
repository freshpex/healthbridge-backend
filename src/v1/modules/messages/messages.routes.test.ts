import { afterEach, describe, expect, it, vi } from "vitest";
import { AuditLogModel, ConsentShareModel, EmergencyCaseModel, LabResultModel, LaboratoryModel, PatientModel, UserModel } from "../../../database/models.js";
import type { AuthUser } from "../../../shared/interfaces/authenticated-request.js";
import { ensureCanMessageParticipants } from "./messages.routes.js";

const leanDoc = (doc: unknown) => ({ lean: vi.fn().mockResolvedValue(doc) });

const patientActor: AuthUser = {
  id: "patient-user-id",
  email: "patient@example.com",
  role: "patient",
  patientId: "patient-id"
};

const labActor: AuthUser = {
  id: "lab-user-id",
  email: "lab@example.com",
  role: "laboratory",
  hospitalId: "lab-hospital-id"
};

const emergencyActor: AuthUser = {
  id: "emergency-user-id",
  email: "emergency@example.com",
  role: "emergency_staff"
};

describe("canMessageParticipant", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("denies a patient messaging an unrelated doctor", async () => {
    vi.spyOn(UserModel, "findById").mockReturnValue(leanDoc({
      _id: "doctor-user-id",
      role: "doctor",
      hospitalId: "doctor-hospital-id",
      isActive: true
    }) as any);
    vi.spyOn(PatientModel, "findById").mockReturnValue(leanDoc({
      _id: "patient-id",
      hospitalIds: ["connected-hospital-id"]
    }) as any);
    vi.spyOn(ConsentShareModel, "findOne").mockReturnValue(leanDoc(null) as any);

    await expect(ensureCanMessageParticipants(patientActor, ["doctor-user-id"])).rejects.toMatchObject({ statusCode: 403, code: "MESSAGE_PARTICIPANT_FORBIDDEN" });
  });

  it("denies a laboratory messaging an unrelated patient", async () => {
    vi.spyOn(UserModel, "findById").mockReturnValue(leanDoc({
      _id: "patient-user-id",
      role: "patient",
      patientId: "patient-id",
      isActive: true
    }) as any);
    vi.spyOn(LaboratoryModel, "findOne").mockReturnValue(leanDoc({
      _id: "lab-id",
      userId: "lab-user-id",
      hospitalId: "lab-hospital-id",
      isActive: true
    }) as any);
    vi.spyOn(PatientModel, "findById").mockReturnValue(leanDoc({
      _id: "patient-id",
      hospitalIds: ["other-hospital-id"]
    }) as any);
    vi.spyOn(LabResultModel, "findOne").mockReturnValue(leanDoc(null) as any);

    await expect(ensureCanMessageParticipants(labActor, ["patient-user-id"])).rejects.toMatchObject({ statusCode: 403, code: "MESSAGE_PARTICIPANT_FORBIDDEN" });
  });

  it("denies emergency staff messaging an unassigned patient", async () => {
    vi.spyOn(UserModel, "findById").mockReturnValue(leanDoc({
      _id: "patient-user-id",
      role: "patient",
      patientId: "patient-id",
      isActive: true
    }) as any);
    vi.spyOn(EmergencyCaseModel, "findOne").mockReturnValue(leanDoc(null) as any);
    vi.spyOn(AuditLogModel, "findOne").mockReturnValue(leanDoc(null) as any);

    await expect(ensureCanMessageParticipants(emergencyActor, ["patient-user-id"])).rejects.toMatchObject({ statusCode: 403, code: "MESSAGE_PARTICIPANT_FORBIDDEN" });
  });
});
