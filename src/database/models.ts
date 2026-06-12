import mongoose, { Schema } from "mongoose";
import { roles } from "../shared/constants/roles.js";

const objectId = Schema.Types.ObjectId;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: roles, required: true, index: true },
    hospitalId: { type: objectId, ref: "Hospital", index: true },
    patientId: { type: objectId, ref: "Patient", index: true },
    refreshTokenHash: { type: String },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

const hospitalSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    status: { type: String, enum: ["pending", "approved", "suspended"], default: "pending", index: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    specialties: [{ type: String }],
    contactEmail: { type: String, required: true },
    connectedPatientIds: [{ type: objectId, ref: "Patient", index: true }],
    staffIds: [{ type: objectId, ref: "User" }]
  },
  { timestamps: true }
);

const patientSchema = new Schema(
  {
    userId: { type: objectId, ref: "User", required: true, unique: true },
    fullName: { type: String, required: true, index: true },
    dateOfBirth: { type: Date },
    bloodGroup: { type: String, default: "O+" },
    allergies: [{ type: String }],
    chronicConditions: [{ type: String }],
    currentMedications: [{ type: String }],
    emergencyContact: {
      name: String,
      relationship: String,
      phone: String
    },
    hospitalIds: [{ type: objectId, ref: "Hospital", index: true }],
    emergencyAccessEnabled: { type: Boolean, default: false },
    emergencyCode: { type: String, unique: true, sparse: true, index: true }
  },
  { timestamps: true }
);

const doctorSchema = new Schema(
  {
    userId: { type: objectId, ref: "User", required: true, unique: true },
    hospitalId: { type: objectId, ref: "Hospital", required: true, index: true },
    specialty: { type: String, required: true },
    licenseNumber: { type: String, required: true, unique: true },
    department: { type: String, required: true }
  },
  { timestamps: true }
);

const laboratorySchema = new Schema(
  {
    userId: { type: objectId, ref: "User", required: true, unique: true },
    hospitalId: { type: objectId, ref: "Hospital", index: true },
    labName: { type: String, required: true },
    certificationNumber: { type: String, required: true, unique: true },
    department: { type: String, required: true },
    testCapabilities: [{ type: String }],
    isStandalone: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: true, index: true }
  },
  { timestamps: true }
);

const medicalRecordSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    hospitalId: { type: objectId, ref: "Hospital", required: true, index: true },
    doctorId: { type: objectId, ref: "User" },
    type: { type: String, enum: ["visit", "diagnosis", "imaging", "surgery", "emergency", "document"], required: true },
    title: { type: String, required: true },
    summary: { type: String, required: true },
    diagnosisCodes: [{ type: String }],
    attachments: [{ fileName: String, url: String, mimeType: String }],
    critical: { type: Boolean, default: false, index: true },
    recordDate: { type: Date, default: Date.now, index: true }
  },
  { timestamps: true }
);

const labResultSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    hospitalId: { type: objectId, ref: "Hospital", required: true, index: true },
    laboratoryId: { type: objectId, ref: "Laboratory", index: true },
    testName: { type: String, required: true },
    result: { type: String, required: true },
    unit: String,
    referenceRange: String,
    status: { type: String, enum: ["normal", "abnormal", "critical"], default: "normal", index: true },
    notes: String,
    collectedAt: { type: Date, default: Date.now },
    uploadedByUserId: { type: objectId, ref: "User", index: true }
  },
  { timestamps: true }
);

const prescriptionSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    hospitalId: { type: objectId, ref: "Hospital", required: true },
    doctorId: { type: objectId, ref: "User" },
    medication: { type: String, required: true },
    dosage: { type: String, required: true },
    frequency: { type: String, required: true },
    startDate: { type: Date, default: Date.now },
    endDate: Date,
    active: { type: Boolean, default: true, index: true }
  },
  { timestamps: true }
);

const appointmentSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    hospitalId: { type: objectId, ref: "Hospital", required: true },
    doctorId: { type: objectId, ref: "User" },
    reason: { type: String, required: true },
    scheduledAt: { type: Date, required: true, index: true },
    status: { type: String, enum: ["scheduled", "completed", "cancelled"], default: "scheduled" }
  },
  { timestamps: true }
);

const consentShareSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    fromHospitalId: { type: objectId, ref: "Hospital" },
    toHospitalId: { type: objectId, ref: "Hospital", required: true },
    toDoctorId: { type: objectId, ref: "User" },
    scopes: [{ type: String, enum: ["profile", "records", "labs", "prescriptions", "appointments", "critical"] }],
    expiresAt: Date,
    revokedAt: Date,
    status: { type: String, enum: ["active", "revoked", "expired"], default: "active", index: true }
  },
  { timestamps: true }
);

const auditLogSchema = new Schema(
  {
    actorUserId: { type: objectId, ref: "User", index: true },
    actorRole: { type: String, required: true },
    patientId: { type: objectId, ref: "Patient", index: true },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true },
    resourceId: { type: objectId },
    reason: String,
    ipAddress: String,
    emergency: { type: Boolean, default: false, index: true },
    metadata: Schema.Types.Mixed
  },
  { timestamps: true }
);

const uploadSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true },
    uploadedByUserId: { type: objectId, ref: "User", required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    path: { type: String, required: true },
    secureUrl: { type: String },
    provider: { type: String, enum: ["cloudinary", "local"], default: "local", index: true },
    publicId: { type: String, index: true },
    category: { type: String, enum: ["personal_document", "insurance", "image", "other"], default: "personal_document" }
  },
  { timestamps: true }
);

const recordRequestSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    hospitalId: { type: objectId, ref: "Hospital", required: true, index: true },
    status: { type: String, enum: ["requested", "in_review", "fulfilled", "rejected"], default: "requested" },
    notes: String
  },
  { timestamps: true }
);

export const UserModel = mongoose.model("User", userSchema);
export const HospitalModel = mongoose.model("Hospital", hospitalSchema);
export const PatientModel = mongoose.model("Patient", patientSchema);
export const DoctorModel = mongoose.model("Doctor", doctorSchema);
export const LaboratoryModel = mongoose.model("Laboratory", laboratorySchema);
export const MedicalRecordModel = mongoose.model("MedicalRecord", medicalRecordSchema);
export const LabResultModel = mongoose.model("LabResult", labResultSchema);
export const PrescriptionModel = mongoose.model("Prescription", prescriptionSchema);
export const AppointmentModel = mongoose.model("Appointment", appointmentSchema);
export const ConsentShareModel = mongoose.model("ConsentShare", consentShareSchema);
export const AuditLogModel = mongoose.model("AuditLog", auditLogSchema);
export const UploadModel = mongoose.model("Upload", uploadSchema);
export const RecordRequestModel = mongoose.model("RecordRequest", recordRequestSchema);
