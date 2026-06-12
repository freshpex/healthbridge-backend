import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../../shared/utils/http.js";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findById: vi.fn(),
  hospitalFindById: vi.fn(),
  userFindOne: vi.fn(),
  ensurePatientAccess: vi.fn(),
  writeAuditLog: vi.fn()
}));

vi.mock("../../../../database/models.js", () => ({
  AppointmentModel: {
    create: mocks.create,
    findById: mocks.findById,
    find: vi.fn(() => ({ sort: vi.fn(() => ({ lean: vi.fn(async () => []) })) }))
  },
  HospitalModel: { findById: mocks.hospitalFindById },
  UserModel: { findOne: mocks.userFindOne }
}));

vi.mock("../../../../shared/guards/scope.js", () => ({
  ensurePatientAccess: mocks.ensurePatientAccess
}));

vi.mock("../../../../shared/helpers/audit.js", () => ({
  writeAuditLog: mocks.writeAuditLog
}));

vi.mock("../../auth/guards/auth.middleware.js", () => ({
  authenticate: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    const role = req.headers.authorization?.replace("Bearer ", "") || "patient";
    req.user = role === "doctor"
      ? { id: "doctor-user-1", email: "doc@example.com", role: "doctor", hospitalId: "hospital-1" }
      : { id: "patient-user-1", email: "pat@example.com", role: "patient", patientId: "patient-1" };
    next();
  }
}));

const { appointmentsRouter } = await import("../appointments.routes.js");

const createTestApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/appointments", appointmentsRouter);
  app.use((error: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    void next;
    if (error instanceof ApiError) {
      res.status(error.statusCode).json({ message: error.message, code: error.code });
      return;
    }
    res.status(500).json({ message: error.message });
  });
  return app;
};

describe("patient appointment flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hospitalFindById.mockReturnValue({ lean: vi.fn(async () => ({ _id: "hospital-1", name: "City" })) });
    mocks.userFindOne.mockReturnValue({ lean: vi.fn(async () => ({ _id: "doctor-user-1", role: "doctor", hospitalId: "hospital-1" })) });
    mocks.ensurePatientAccess.mockResolvedValue(undefined);
  });

  it("lets patients create requested appointments without provider-only statuses", async () => {
    mocks.create.mockResolvedValue({ _id: "appointment-1", patientId: "patient-1", hospitalId: "hospital-1", reason: "Checkup", scheduledAt: new Date("2026-07-01T12:00:00.000Z"), status: "requested" });

    const response = await request(createTestApp())
      .post("/appointments")
      .set("Authorization", "Bearer patient")
      .send({ hospitalId: "hospital-1", doctorId: "doctor-user-1", reason: "Checkup", scheduledAt: "2026-07-01T12:00:00.000Z" });

    expect(response.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ patientId: "patient-1", hospitalId: "hospital-1", doctorId: "doctor-user-1", status: "requested" }));
  });

  it("rejects patient attempts to create accepted appointments", async () => {
    const response = await request(createTestApp())
      .post("/appointments")
      .set("Authorization", "Bearer patient")
      .send({ hospitalId: "hospital-1", reason: "Checkup", scheduledAt: "2026-07-01T12:00:00.000Z", status: "accepted" });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("APPOINTMENT_STATUS_FORBIDDEN");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("returns clear errors for missing hospital IDs", async () => {
    const response = await request(createTestApp())
      .post("/appointments")
      .set("Authorization", "Bearer patient")
      .send({ reason: "Checkup", scheduledAt: "2026-07-01T12:00:00.000Z" });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("HOSPITAL_REQUIRED");
  });

  it("lets patients cancel their own appointments", async () => {
    const appointment = { _id: "appointment-1", patientId: "patient-1", status: "requested", reason: "Checkup", scheduledAt: new Date("2026-07-01T12:00:00.000Z"), save: vi.fn(async function (this: any) { return this; }) };
    mocks.findById.mockResolvedValue(appointment);

    const response = await request(createTestApp())
      .patch("/appointments/appointment-1")
      .set("Authorization", "Bearer patient")
      .send({ status: "cancelled" });

    expect(response.status).toBe(200);
    expect(appointment.status).toBe("cancelled");
    expect(appointment.save).toHaveBeenCalled();
  });

  it("lets patients request reschedules with a new date", async () => {
    const appointment = { _id: "appointment-1", patientId: "patient-1", status: "requested", reason: "Checkup", scheduledAt: new Date("2026-07-01T12:00:00.000Z"), save: vi.fn(async function (this: any) { return this; }) };
    mocks.findById.mockResolvedValue(appointment);

    const response = await request(createTestApp())
      .patch("/appointments/appointment-1")
      .set("Authorization", "Bearer patient")
      .send({ status: "reschedule_requested", scheduledAt: "2026-07-03T15:00:00.000Z" });

    expect(response.status).toBe(200);
    expect(appointment.status).toBe("reschedule_requested");
    expect(appointment.scheduledAt.toISOString()).toBe("2026-07-03T15:00:00.000Z");
  });
});
