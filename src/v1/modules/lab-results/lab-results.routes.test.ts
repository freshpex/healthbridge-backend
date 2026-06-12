import { beforeEach, describe, expect, it, vi } from "vitest";

const findOneMock = vi.fn();
const findByIdMock = vi.fn();

vi.mock("../../../database/models.js", () => ({
  LabRequestModel: {},
  LabResultModel: {},
  LaboratoryModel: { findOne: findOneMock },
  PatientModel: { findById: findByIdMock }
}));

vi.mock("../../../shared/guards/scope.js", () => ({ ensurePatientAccess: vi.fn() }));
vi.mock("../../../shared/helpers/audit.js", () => ({ writeAuditLog: vi.fn() }));
vi.mock("../auth/guards/auth.middleware.js", () => ({ authenticate: vi.fn((_req, _res, next) => next()) }));
vi.mock("../auth/guards/roles.middleware.js", () => ({ authorize: vi.fn(() => (_req: unknown, _res: unknown, next: () => void) => next()) }));

const { ensureLaboratoryCanManage } = await import("./lab-results.routes.js");

const laboratoryUser = {
  id: "user-lab-1",
  email: "lab@example.com",
  role: "laboratory" as const
};

describe("laboratory lab-result authorization", () => {
  beforeEach(() => {
    findOneMock.mockReset();
    findByIdMock.mockReset();
  });

  it("rejects result uploads for unrelated patients outside the laboratory hospital scope", async () => {
    findOneMock.mockReturnValue({ lean: () => Promise.resolve({ _id: "lab-1", userId: "user-lab-1", hospitalId: "hospital-1", isActive: true }) });
    findByIdMock.mockReturnValue({ lean: () => Promise.resolve({ _id: "patient-2", hospitalIds: ["hospital-2"] }) });

    await expect(
      ensureLaboratoryCanManage(
        laboratoryUser,
        { patientId: "patient-2", hospitalId: "hospital-1", laboratoryId: undefined },
        true
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "LAB_PATIENT_SCOPE_DENIED" });
  });

  it("rejects uploads for unassigned requests outside the laboratory hospital scope", async () => {
    findOneMock.mockReturnValue({ lean: () => Promise.resolve({ _id: "lab-1", userId: "user-lab-1", hospitalId: "hospital-1", isActive: true }) });

    await expect(
      ensureLaboratoryCanManage(
        laboratoryUser,
        { patientId: "patient-3", hospitalId: "hospital-2", laboratoryId: "lab-2" },
        true
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "LAB_SCOPE_DENIED" });
  });

  it("allows requests assigned directly to the laboratory record", async () => {
    findOneMock.mockReturnValue({ lean: () => Promise.resolve({ _id: "lab-1", userId: "user-lab-1", isActive: true }) });

    await expect(
      ensureLaboratoryCanManage(
        laboratoryUser,
        { patientId: "patient-1", hospitalId: "hospital-2", laboratoryId: "lab-1" },
        true
      )
    ).resolves.toMatchObject({ _id: "lab-1" });
    expect(findByIdMock).not.toHaveBeenCalled();
  });
});
