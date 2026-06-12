import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMiddleware } from "../../../../shared/middlewares/error.middleware.js";
import type { AuthUser } from "../../../../shared/interfaces/authenticated-request.js";

const ids = {
  labUser: "lab-user-1",
  lab: "lab-1",
  emergencyUser: "emergency-user-1",
  patientOne: "patient-1",
  patientTwo: "patient-2",
  hospitalOne: "hospital-1",
  hospitalTwo: "hospital-2"
};

const testUsers: Record<string, AuthUser> = {
  lab: { id: ids.labUser, email: "standalone-lab@example.test", role: "laboratory" },
  emergency: { id: ids.emergencyUser, email: "emt@example.test", role: "emergency_staff" }
};

type Document = Record<string, unknown>;

const collections: Record<string, Document[]> = {
  users: [],
  patients: [],
  laboratories: [],
  records: [],
  labResults: [],
  prescriptions: [],
  appointments: [],
  recordRequests: [],
  auditLogs: [],
  emergencyCases: [],
  notifications: []
};

const matchesFilter = (document: Document, filter?: Document): boolean => {
  if (!filter || Object.keys(filter).length === 0) return true;

  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or" && Array.isArray(expected)) {
      return expected.some((option) => matchesFilter(document, option as Document));
    }

    if (expected && typeof expected === "object" && "$in" in (expected as Document)) {
      return ((expected as { $in: unknown[] }).$in).includes(document[key]);
    }

    const actual = document[key];
    if (Array.isArray(actual)) return actual.includes(expected);
    return actual === expected;
  });
};

const makeQuery = (documents: Document[]) => ({
  sort: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  lean: vi.fn(async () => documents)
});

const makeFindOneQuery = (document: Document | undefined) => ({
  lean: vi.fn(async () => document ?? null)
});

const makeModel = (collectionName: keyof typeof collections) => ({
  find: vi.fn((filter?: Document) => makeQuery(collections[collectionName].filter((document) => matchesFilter(document, filter)))),
  findOne: vi.fn((filter?: Document) => makeFindOneQuery(collections[collectionName].find((document) => matchesFilter(document, filter)))),
  findById: vi.fn((id: string) => makeFindOneQuery(collections[collectionName].find((document) => document._id === id)))
});

vi.mock("../../auth/guards/auth.middleware.js", () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    const token = req.headers.authorization?.replace("Bearer ", "") ?? "";
    req.user = testUsers[token];
    next();
  }
}));

vi.mock("../../auth/guards/roles.middleware.js", () => ({
  authorize: () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next()
}));

vi.mock("../../../../database/models.js", () => ({
  UserModel: makeModel("users"),
  PatientModel: makeModel("patients"),
  LaboratoryModel: makeModel("laboratories"),
  MedicalRecordModel: makeModel("records"),
  LabResultModel: makeModel("labResults"),
  PrescriptionModel: makeModel("prescriptions"),
  AppointmentModel: makeModel("appointments"),
  RecordRequestModel: makeModel("recordRequests"),
  AuditLogModel: makeModel("auditLogs"),
  EmergencyCaseModel: makeModel("emergencyCases"),
  NotificationModel: makeModel("notifications")
}));

const { usersRouter } = await import("../users.routes.js");

const createTestApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/users", usersRouter);
  app.use(errorMiddleware);
  return app;
};

describe("GET /api/v1/users/me/workspace", () => {
  beforeEach(() => {
    collections.users = [];
    collections.patients = [
      { _id: ids.patientOne, fullName: "Assigned Patient" },
      { _id: ids.patientTwo, fullName: "Unrelated Patient" }
    ];
    collections.laboratories = [{ _id: ids.lab, userId: ids.labUser, isStandalone: true }];
    collections.records = [{ _id: "record-unrelated", patientId: ids.patientTwo, hospitalId: ids.hospitalTwo }];
    collections.labResults = [
      { _id: "lab-result-assigned", patientId: ids.patientOne, laboratoryId: ids.lab, uploadedByUserId: ids.labUser },
      { _id: "lab-result-unrelated", patientId: ids.patientTwo, hospitalId: ids.hospitalTwo }
    ];
    collections.prescriptions = [{ _id: "prescription-unrelated", patientId: ids.patientTwo, hospitalId: ids.hospitalTwo }];
    collections.appointments = [{ _id: "appointment-unrelated", patientId: ids.patientTwo, hospitalId: ids.hospitalTwo }];
    collections.recordRequests = [{ _id: "record-request-unrelated", patientId: ids.patientTwo, hospitalId: ids.hospitalTwo }];
    collections.auditLogs = [];
    collections.emergencyCases = [
      { _id: "own-emergency-case", assignedUserId: ids.emergencyUser, patientId: ids.patientOne },
      { _id: "other-emergency-case", assignedUserId: "different-emergency-user", patientId: ids.patientTwo }
    ];
  });

  it("does not expose unrelated clinical data to a standalone laboratory user", async () => {
    const response = await request(createTestApp())
      .get("/api/v1/users/me/workspace")
      .set("Authorization", "Bearer lab")
      .expect(200);

    expect(response.body.data.records).toEqual([]);
    expect(response.body.data.prescriptions).toEqual([]);
    expect(response.body.data.appointments).toEqual([]);
    expect(response.body.data.labResults).toHaveLength(1);
    expect(response.body.data.labResults[0]._id).toBe("lab-result-assigned");
    expect(response.body.data.labResults.map((result: Document) => result.patientId)).not.toContain(ids.patientTwo);
  });

  it("does not expose unrelated clinical data to an emergency staff user", async () => {
    const response = await request(createTestApp())
      .get("/api/v1/users/me/workspace")
      .set("Authorization", "Bearer emergency")
      .expect(200);

    expect(response.body.data.records).toEqual([]);
    expect(response.body.data.labResults).toEqual([]);
    expect(response.body.data.prescriptions).toEqual([]);
    expect(response.body.data.appointments).toEqual([]);
    expect(response.body.data.emergencyCases).toHaveLength(1);
    expect(response.body.data.emergencyCases[0]._id).toBe("own-emergency-case");
    expect(response.body.data.emergencyCases.map((emergencyCase: Document) => emergencyCase.patientId)).not.toContain(ids.patientTwo);
  });
});
