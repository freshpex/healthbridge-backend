import { describe, expect, it } from "vitest";
import type { AuthUser } from "../../../shared/interfaces/authenticated-request.js";
import {
  emergencyCaseStatusTransitionAudit,
  isEmergencyCaseDirectlyAuthorized,
  type EmergencyCaseLike
} from "./emergency-cases.access.js";

const patient = { id: "user-patient", email: "p@example.com", role: "patient", patientId: "patient-1" } satisfies AuthUser;
const emergencyStaff = { id: "ems-1", email: "ems@example.com", role: "emergency_staff", hospitalId: "service-1" } satisfies AuthUser;
const doctor = { id: "doctor-1", email: "d@example.com", role: "doctor", hospitalId: "hospital-1" } satisfies AuthUser;
const admin = { id: "admin-1", email: "a@example.com", role: "hospital_admin", hospitalId: "hospital-1" } satisfies AuthUser;
const superAdmin = { id: "super-1", email: "s@example.com", role: "super_admin" } satisfies AuthUser;

const emergencyCase = {
  patientId: "patient-1",
  hospitalId: "hospital-1",
  assignedUserId: "ems-1",
  assignedServiceId: "service-1",
  createdByUserId: "user-patient"
} satisfies EmergencyCaseLike;

describe("emergency case role access", () => {
  it("lets patients view their own emergency cases only", () => {
    expect(isEmergencyCaseDirectlyAuthorized(patient, emergencyCase)).toBe(true);
    expect(isEmergencyCaseDirectlyAuthorized({ ...patient, patientId: "patient-2" }, emergencyCase)).toBe(false);
  });

  it("lets emergency staff view assigned or service-authorized cases", () => {
    expect(isEmergencyCaseDirectlyAuthorized(emergencyStaff, emergencyCase)).toBe(true);
    expect(isEmergencyCaseDirectlyAuthorized({ ...emergencyStaff, id: "ems-2", hospitalId: "service-2" }, emergencyCase)).toBe(false);
  });

  it("lets hospital-scoped roles and super admins view authorized cases", () => {
    expect(isEmergencyCaseDirectlyAuthorized(doctor, emergencyCase)).toBe(true);
    expect(isEmergencyCaseDirectlyAuthorized(admin, emergencyCase)).toBe(true);
    expect(isEmergencyCaseDirectlyAuthorized({ ...doctor, hospitalId: "hospital-2" }, emergencyCase)).toBe(false);
    expect(isEmergencyCaseDirectlyAuthorized(superAdmin, emergencyCase)).toBe(true);
  });
});

describe("emergency case status updates", () => {
  it("marks status changes for audit logging", () => {
    expect(emergencyCaseStatusTransitionAudit("requested", "in_progress")).toEqual({
      changed: true,
      action: "emergency_case.status_change",
      metadata: { fromStatus: "requested", toStatus: "in_progress" }
    });
  });

  it("keeps non-status updates on the normal audit action", () => {
    expect(emergencyCaseStatusTransitionAudit("assigned", "assigned")).toEqual({
      changed: false,
      action: "emergency_case.update",
      metadata: { fromStatus: "assigned", toStatus: "assigned" }
    });
  });
});
