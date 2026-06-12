import bcrypt from "bcryptjs";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../../../app.module.js";
import { signAccessToken } from "../../auth/services/token.service.js";

vi.setConfig({ testTimeout: 15_000 });

type Role = "patient" | "doctor" | "hospital_admin" | "laboratory" | "emergency_staff" | "super_admin";

type UserDoc = {
  _id: string;
  id?: string;
  name: string;
  email: string;
  role: Role;
  passwordHash?: string;
  refreshTokenHash?: string;
  hospitalId?: string;
  patientId?: string;
  isActive: boolean;
  save?: () => Promise<UserDoc>;
};

const mocked = vi.hoisted(() => {
  const state = {
    users: [] as UserDoc[],
    patients: [] as any[],
    doctors: [] as any[],
    laboratories: [] as any[],
    hospitals: [] as any[],
    records: [] as any[],
    labs: [] as any[],
    prescriptions: [] as any[],
    appointments: [] as any[],
    messages: [] as any[],
    conversations: [] as any[],
    notifications: [] as any[],
    auditLogs: [] as any[],
    emergencyCases: [] as any[]
  };

  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
  const matches = (doc: any, filter: any = {}) => {
    if (!filter || !Object.keys(filter).length) return true;
    if (filter.$or) return filter.$or.some((sub: any) => matches(doc, sub));
    return Object.entries(filter).every(([key, value]) => {
      const actual = doc[key];
      if (Array.isArray(actual)) return actual.map(String).includes(String(value));
      return String(actual) === String(value);
    });
  };

  const query = <T>(value: T) => ({
    select: vi.fn().mockReturnThis(),
    populate: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    distinct: vi.fn(async (field: string) => Array.from(new Set((Array.isArray(value) ? value : []).map((item: any) => item[field])))),
    lean: vi.fn(async () => clone(value)),
    then: (resolve: (value: T) => unknown) => Promise.resolve(value).then(resolve)
  });

  const withSave = (user: UserDoc): UserDoc => ({
    ...user,
    save: vi.fn(async function (this: UserDoc) {
      const index = state.users.findIndex((item) => item._id === user._id);
      state.users[index] = { ...state.users[index], passwordHash: this.passwordHash, refreshTokenHash: this.refreshTokenHash };
      return this;
    })
  });

  const model = (collectionName: keyof typeof state) => ({
    find: vi.fn((filter?: any) => query((state[collectionName] as any[]).filter((doc) => matches(doc, filter)))),
    findById: vi.fn((id: string) => query((state[collectionName] as any[]).find((doc) => String(doc._id) === String(id)) ?? null)),
    findOne: vi.fn((filter: any) => query((state[collectionName] as any[]).find((doc) => matches(doc, filter)) ?? null)),
    findByIdAndUpdate: vi.fn((id: string, update: any) => {
      const collection = state[collectionName] as any[];
      const index = collection.findIndex((doc) => String(doc._id) === String(id));
      if (index >= 0) collection[index] = { ...collection[index], ...update };
      return query(index >= 0 ? collection[index] : null);
    }),
    findOneAndUpdate: vi.fn((filter: any, update: any) => {
      const collection = state[collectionName] as any[];
      const index = collection.findIndex((doc) => matches(doc, filter));
      if (index >= 0) collection[index] = { ...collection[index], ...update };
      return query(index >= 0 ? collection[index] : null);
    }),
    create: vi.fn(async (doc: any) => {
      const created = { _id: `${String(collectionName)}-${(state[collectionName] as any[]).length + 1}`, ...doc };
      (state[collectionName] as any[]).push(created);
      return created;
    }),
    exists: vi.fn(async () => null),
    updateMany: vi.fn(async () => ({ modifiedCount: 0 }))
  });

  const UserModel = model("users");
  UserModel.findById = vi.fn((id: string) => {
    const user = state.users.find((doc) => String(doc._id) === String(id));
    return query(user ? withSave(user) : null);
  });

  const PatientModel = model("patients");
  const DoctorModel = model("doctors");
  const LaboratoryModel = model("laboratories");
  const HospitalModel = model("hospitals");
  const MedicalRecordModel = model("records");
  const LabResultModel = model("labs");
  const PrescriptionModel = model("prescriptions");
  const AppointmentModel = model("appointments");
  AppointmentModel.findById = vi.fn((id: string) => {
    const appointment = state.appointments.find((doc) => String(doc._id) === String(id));
    if (!appointment) return query(null);
    const doc = {
      ...appointment,
      save: vi.fn(async function (this: any) {
        const index = state.appointments.findIndex((item) => item._id === appointment._id);
        state.appointments[index] = { ...state.appointments[index], status: this.status, scheduledAt: this.scheduledAt };
        return this;
      })
    };
    return query(doc);
  });

  const models = {
    UserModel,
    PatientModel,
    DoctorModel,
    LaboratoryModel,
    HospitalModel,
    MedicalRecordModel,
    LabResultModel,
    PrescriptionModel,
    AppointmentModel,
    MessageModel: model("messages"),
    MessageConversationModel: model("conversations"),
    NotificationModel: model("notifications"),
    AuditLogModel: model("auditLogs"),
    EmergencyCaseModel: model("emergencyCases"),
    ConsentShareModel: model("auditLogs"),
    UploadModel: model("auditLogs"),
    RecordRequestModel: model("auditLogs")
  };
  return { state, models };
});

const state = mocked.state;
vi.mock("../../../../database/models.js", () => mocked.models);

const app = createApp();
const tokenFor = (user: UserDoc) => signAccessToken({ id: user._id, email: user.email, role: user.role, hospitalId: user.hospitalId, patientId: user.patientId });
const authGet = (path: string, user: UserDoc) => request(app).get(path).set("Authorization", `Bearer ${tokenFor(user)}`);
const authPost = (path: string, user: UserDoc) => request(app).post(path).set("Authorization", `Bearer ${tokenFor(user)}`);
const authPatch = (path: string, user: UserDoc) => request(app).patch(path).set("Authorization", `Bearer ${tokenFor(user)}`);

beforeEach(async () => {
  vi.clearAllMocks();
  Object.assign(state, {
    users: [], patients: [], doctors: [], laboratories: [], hospitals: [], records: [], labs: [], prescriptions: [], appointments: [], messages: [], conversations: [], notifications: [], auditLogs: [], emergencyCases: []
  });

  state.hospitals.push({ _id: "hospital-a", name: "A Hospital" }, { _id: "hospital-b", name: "B Hospital" });
  state.users.push(
    { _id: "patient-user", name: "Pat", email: "pat@example.com", role: "patient", patientId: "patient-a", isActive: true, passwordHash: await bcrypt.hash("OldPass123!", 4), refreshTokenHash: "refresh-hash" },
    { _id: "doctor-user", name: "Doc", email: "doc@example.com", role: "doctor", hospitalId: "hospital-a", isActive: true, passwordHash: "hash" },
    { _id: "admin-user", name: "Admin", email: "admin@example.com", role: "hospital_admin", hospitalId: "hospital-a", isActive: true, passwordHash: "hash" },
    { _id: "lab-user", name: "Lab", email: "lab@example.com", role: "laboratory", hospitalId: "hospital-a", isActive: true, passwordHash: "hash" },
    { _id: "emergency-user", name: "ER", email: "er@example.com", role: "emergency_staff", hospitalId: "hospital-a", isActive: true, passwordHash: "hash" },
    { _id: "super-user", name: "Super", email: "super@example.com", role: "super_admin", isActive: true, passwordHash: "hash" },
    { _id: "outsider-doctor", name: "Other", email: "other@example.com", role: "doctor", hospitalId: "hospital-b", isActive: true, passwordHash: "hash" }
  );
  state.patients.push({ _id: "patient-a", userId: "patient-user", fullName: "Pat Person", hospitalIds: ["hospital-a"], allergies: [] }, { _id: "patient-b", userId: "other-patient", fullName: "Other Patient", hospitalIds: ["hospital-b"] });
  state.doctors.push({ _id: "doctor-profile", userId: "doctor-user", hospitalId: "hospital-a", specialty: "Cardiology", department: "Heart" }, { _id: "emergency-profile", userId: "emergency-user", hospitalId: "hospital-a", specialty: "Emergency", department: "ER" });
  state.laboratories.push({ _id: "lab-profile", userId: "lab-user", hospitalId: "hospital-a", labName: "Main Lab", department: "Pathology", isStandalone: false });
  state.records.push({ _id: "record-a", patientId: "patient-a", hospitalId: "hospital-a" }, { _id: "record-b", patientId: "patient-b", hospitalId: "hospital-b" });
  state.labs.push({ _id: "lab-a", patientId: "patient-a", hospitalId: "hospital-a" }, { _id: "lab-b", patientId: "patient-b", hospitalId: "hospital-b" });
  state.prescriptions.push({ _id: "rx-a", patientId: "patient-a", hospitalId: "hospital-a" }, { _id: "rx-b", patientId: "patient-b", hospitalId: "hospital-b" });
  state.appointments.push({ _id: "appt-a", patientId: "patient-a", hospitalId: "hospital-a", doctorId: "doctor-user", status: "requested", scheduledAt: "2026-06-12T10:00:00.000Z" }, { _id: "appt-b", patientId: "patient-b", hospitalId: "hospital-b", doctorId: "outsider-doctor", status: "requested", scheduledAt: "2026-06-12T10:00:00.000Z" });
  state.notifications.push({ _id: "note-a", userId: "patient-user", title: "Mine", body: "Hi", type: "info" }, { _id: "note-b", userId: "doctor-user", title: "Theirs", body: "Hi", type: "info" });
});

describe("current user account routes", () => {
  it("returns the current account and role profile without password hashes", async () => {
    const response = await authGet("/api/v1/users/me", state.users[0]).expect(200);

    expect(response.body.data.account).toMatchObject({ _id: "patient-user", email: "pat@example.com", role: "patient" });
    expect(response.body.data.profile).toMatchObject({ _id: "patient-a", fullName: "Pat Person" });
    expect(response.body.data.account.passwordHash).toBeUndefined();
    expect(response.body.data.account.refreshTokenHash).toBeUndefined();
  });

  it("patches only fields allowed for the current role", async () => {
    await authPatch("/api/v1/users/me", state.users[0]).send({ name: "Pat Updated", email: "new@example.com", role: "super_admin", profile: { fullName: "Pat Updated", bloodGroup: "A+", licenseNumber: "BAD" } }).expect(200);
    expect(state.users.find((user) => user._id === "patient-user")).toMatchObject({ name: "Pat Updated", email: "new@example.com", role: "patient" });
    expect(state.patients.find((patient) => patient._id === "patient-a")).toMatchObject({ fullName: "Pat Updated", bloodGroup: "A+" });
    expect(state.patients.find((patient) => patient._id === "patient-a")?.licenseNumber).toBeUndefined();

    await authPatch("/api/v1/users/me", state.users[1]).send({ profile: { specialty: "Neurology", licenseNumber: "BAD" } }).expect(200);
    expect(state.doctors.find((doctor) => doctor.userId === "doctor-user")).toMatchObject({ specialty: "Neurology" });
    expect(state.doctors.find((doctor) => doctor.userId === "doctor-user")?.licenseNumber).toBeUndefined();

    await authPatch("/api/v1/users/me", state.users[2]).send({ profile: { city: "Boston", status: "suspended" } }).expect(200);
    expect(state.hospitals.find((hospital) => hospital._id === "hospital-a")).toMatchObject({ city: "Boston" });
    expect(state.hospitals.find((hospital) => hospital._id === "hospital-a")?.status).toBeUndefined();

    await authPatch("/api/v1/users/me", state.users[3]).send({ profile: { labName: "Updated Lab", certificationNumber: "BAD" } }).expect(200);
    expect(state.laboratories.find((lab) => lab.userId === "lab-user")).toMatchObject({ labName: "Updated Lab" });
    expect(state.laboratories.find((lab) => lab.userId === "lab-user")?.certificationNumber).toBeUndefined();
  });

  it("rejects a bad current password and invalidates refresh token on a successful password change", async () => {
    await authPost("/api/v1/users/me/change-password", state.users[0]).send({ currentPassword: "wrong", newPassword: "NewPass123!" }).expect(401);
    expect(state.users[0].refreshTokenHash).toBe("refresh-hash");

    await authPost("/api/v1/users/me/change-password", state.users[0]).send({ currentPassword: "OldPass123!", newPassword: "NewPass123!" }).expect(204);
    expect(state.users[0].refreshTokenHash).toBeUndefined();
    expect(await bcrypt.compare("NewPass123!", state.users[0].passwordHash!)).toBe(true);
  });

  it.each([
    ["patient", "patient-user", ["record-a"], ["record-b"]],
    ["doctor", "doctor-user", ["record-a"], ["record-b"]],
    ["hospital_admin", "admin-user", ["record-a"], ["record-b"]],
    ["emergency_staff", "emergency-user", ["record-a"], ["record-b"]],
    ["laboratory", "lab-user", ["lab-a"], ["lab-b"]],
    ["super_admin", "super-user", ["patient-a", "patient-b"], []]
  ])("returns scoped workspace data for %s", async (_role, userId, includedIds, excludedIds) => {
    const user = state.users.find((item) => item._id === userId)!;
    const response = await authGet("/api/v1/users/me/workspace", user).expect(200);
    const serialized = JSON.stringify(response.body.data);

    for (const id of includedIds) expect(serialized).toContain(id);
    for (const id of excludedIds) expect(serialized).not.toContain(id);
    expect(serialized).not.toContain("passwordHash");
  });
});

describe("messages, appointments, and notifications", () => {
  it("rejects messages between unauthorized participants", async () => {
    await authPost("/api/v1/messages", state.users[0]).send({ recipientUserId: "outsider-doctor", patientId: "patient-a", body: "hello" }).expect(403);
    await authPost("/api/v1/messages", state.users[0]).send({ recipientUserId: "doctor-user", patientId: "patient-a", body: "hello" }).expect(201);
  });

  it("supports patient appointment request, cancel, and reschedule plus provider accept, reject, and complete authorization", async () => {
    const create = await authPost("/api/v1/appointments", state.users[0]).send({ patientId: "patient-a", hospitalId: "hospital-a", doctorId: "doctor-user", reason: "Checkup", scheduledAt: "2026-06-20T10:00:00.000Z" }).expect(201);
    expect(create.body.data.status).toBe("requested");

    const createdId = create.body.data._id;
    await authPatch(`/api/v1/appointments/${createdId}/reschedule`, state.users[0]).send({ scheduledAt: "2026-06-21T10:00:00.000Z" }).expect(200);
    await authPatch(`/api/v1/appointments/${createdId}/cancel`, state.users[0]).send().expect(200);

    await authPatch("/api/v1/appointments/appt-a/accept", state.users[6]).send().expect(403);
    await authPatch("/api/v1/appointments/appt-a/accept", state.users[1]).send().expect(200);
    expect(state.appointments.find((appointment) => appointment._id === "appt-a")?.status).toBe("accepted");
    await authPatch("/api/v1/appointments/appt-a/reject", state.users[1]).send().expect(200);
    expect(state.appointments.find((appointment) => appointment._id === "appt-a")?.status).toBe("rejected");
    await authPatch("/api/v1/appointments/appt-a/complete", state.users[1]).send().expect(200);
    expect(state.appointments.find((appointment) => appointment._id === "appt-a")?.status).toBe("completed");
  });

  it("lists notifications and marks them read only for their owner", async () => {
    const list = await authGet("/api/v1/notifications", state.users[0]).expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]._id).toBe("note-a");

    await authPatch("/api/v1/notifications/note-b/read", state.users[0]).send().expect(404);
    await authPatch("/api/v1/notifications/note-a/read", state.users[0]).send().expect(200);
    expect(state.notifications.find((notification) => notification._id === "note-a")?.readAt).toBeTruthy();
  });
});
