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
    phone: { type: String },
    avatarUrl: { type: String },
    notificationPreferences: {
      email: { type: Boolean, default: true },
      sms: { type: Boolean, default: false },
      push: { type: Boolean, default: true },
      clinicalAlerts: { type: Boolean, default: true },
      appointmentReminders: { type: Boolean, default: true },
      appointments: { type: Boolean, default: true },
      labResults: { type: Boolean, default: true },
      emergencyAlerts: { type: Boolean, default: true },
      marketing: { type: Boolean, default: false }
    },
    emergencyProfile: {
      organizationName: String,
      serviceArea: String,
      certificationNumber: String,
      dispatchContact: String
    },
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
    gender: { type: String },
    address: { type: String },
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
    department: { type: String, required: true },
    availability: [{ day: String, start: String, end: String }],
    availabilityText: { type: String },
    acceptingAppointments: { type: Boolean, default: true },
    hospitalAffiliation: { type: String }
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

const emergencyStaffRequestSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true },
    organizationName: { type: String, required: true, trim: true },
    emergencyRole: { type: String, required: true, trim: true },
    certificationNumber: { type: String, required: true, trim: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    reviewedByUserId: { type: objectId, ref: "User" },
    reviewedAt: Date,
    userId: { type: objectId, ref: "User" },
    rejectionReason: String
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

const labRequestSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    hospitalId: { type: objectId, ref: "Hospital", required: true, index: true },
    laboratoryId: { type: objectId, ref: "Laboratory", index: true },
    requestedByUserId: { type: objectId, ref: "User", index: true },
    testName: { type: String, required: true, trim: true },
    priority: { type: String, enum: ["routine", "urgent", "stat"], default: "routine", index: true },
    clinicalNotes: String,
    notes: String,
    status: { type: String, enum: ["requested", "accepted", "in_progress", "completed", "rejected", "cancelled"], default: "requested", index: true },
    rejectionReason: String,
    resultSummary: String,
    dueAt: Date,
    acceptedAt: Date,
    rejectedAt: Date,
    completedAt: Date
  },
  { timestamps: true }
);

const labResultSchema = new Schema(
  {
    requestId: { type: objectId, ref: "LabRequest", index: true },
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
    status: { type: String, enum: ["requested", "scheduled", "accepted", "completed", "cancelled", "rejected", "reschedule_requested"], default: "requested" },
    requestedByUserId: { type: objectId, ref: "User" },
    notes: String
  },
  { timestamps: true }
);

const consentShareSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    fromHospitalId: { type: objectId, ref: "Hospital" },
    toHospitalId: { type: objectId, ref: "Hospital", required: true },
    toDoctorId: { type: objectId, ref: "User" },
    scopes: [{ type: String, enum: ["profile", "records", "labs", "prescriptions", "appointments", "critical", "emergency"] }],
    expiresAt: Date,
    revokedAt: Date,
    status: { type: String, enum: ["active", "revoked", "expired"], default: "active", index: true }
  },
  { timestamps: true }
);

const emergencyCaseSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    status: { type: String, enum: ["requested", "triaged", "assigned", "in_progress", "dispatched", "en_route", "arrived", "active", "resolved", "cancelled"], default: "requested", index: true },
    priority: { type: String, enum: ["low", "medium", "high", "critical"], default: "high", index: true },
    severity: { type: String, enum: ["low", "medium", "high", "critical"], default: "high", index: true },
    location: { type: String },
    reason: { type: String },
    chiefComplaint: { type: String },
    hospitalId: { type: objectId, ref: "Hospital", index: true },
    assignedUserId: { type: objectId, ref: "User", index: true },
    assignedServiceId: { type: objectId, ref: "Hospital", index: true },
    assignedResponderId: { type: objectId, ref: "User", index: true },
    assignedStaffUserIds: [{ type: objectId, ref: "User" }],
    createdByUserId: { type: objectId, ref: "User", index: true },
    updatedByUserId: { type: objectId, ref: "User" },
    notes: { type: String },
    dispatchStatus: { type: String, enum: ["unassigned", "assigned", "dispatched", "arrived", "cleared"], default: "unassigned", index: true },
    dispatchNotes: { type: String },
    statusHistory: [{
      fromStatus: String,
      toStatus: String,
      changedByUserId: { type: objectId, ref: "User" },
      changedAt: { type: Date, default: Date.now },
      reason: String,
      notes: String
    }],
    auditMetadata: Schema.Types.Mixed,
    resolvedAt: Date,
    dispatchedAt: Date
  },
  { timestamps: true }
);

const notificationSchema = new Schema(
  {
    userId: { type: objectId, ref: "User", required: true, index: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    type: { type: String, default: "system", index: true },
    readAt: Date
  },
  { timestamps: true }
);

const messageSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", required: true, index: true },
    senderUserId: { type: objectId, ref: "User", required: true, index: true },
    recipientUserId: { type: objectId, ref: "User", required: true, index: true },
    body: { type: String, required: true },
    readAt: Date
  },
  { timestamps: true }
);

const messageConversationSchema = new Schema(
  {
    participantUserIds: [{ type: objectId, ref: "User", required: true, index: true }],
    patientId: { type: objectId, ref: "Patient", index: true },
    hospitalId: { type: objectId, ref: "Hospital", index: true },
    subject: { type: String, trim: true },
    lastMessageAt: { type: Date, index: true }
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

const auditLogSchema = new Schema(
  {
    actorUserId: { type: objectId, ref: "User", index: true },
    actorRole: { type: String, enum: [...roles, "system"], required: true, index: true },
    patientId: { type: objectId, ref: "Patient", index: true },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, required: true },
    metadata: Schema.Types.Mixed,
    emergency: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

const uploadSchema = new Schema(
  {
    patientId: { type: objectId, ref: "Patient", index: true },
    userId: { type: objectId, ref: "User", required: true, index: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    provider: { type: String, enum: ["cloudinary", "local"], default: "local" },
    secureUrl: String,
    category: { type: String, default: "personal_document", index: true }
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.User || mongoose.model("User", userSchema);
export const HospitalModel = mongoose.models.Hospital || mongoose.model("Hospital", hospitalSchema);
export const PatientModel = mongoose.models.Patient || mongoose.model("Patient", patientSchema);
export const DoctorModel = mongoose.models.Doctor || mongoose.model("Doctor", doctorSchema);
export const LaboratoryModel = mongoose.models.Laboratory || mongoose.model("Laboratory", laboratorySchema);
export const EmergencyStaffRequestModel = mongoose.models.EmergencyStaffRequest || mongoose.model("EmergencyStaffRequest", emergencyStaffRequestSchema);
export const MedicalRecordModel = mongoose.models.MedicalRecord || mongoose.model("MedicalRecord", medicalRecordSchema);
export const LabRequestModel = mongoose.models.LabRequest || mongoose.model("LabRequest", labRequestSchema);
export const LabResultModel = mongoose.models.LabResult || mongoose.model("LabResult", labResultSchema);
export const PrescriptionModel = mongoose.models.Prescription || mongoose.model("Prescription", prescriptionSchema);
export const AppointmentModel = mongoose.models.Appointment || mongoose.model("Appointment", appointmentSchema);
export const ConsentShareModel = mongoose.models.ConsentShare || mongoose.model("ConsentShare", consentShareSchema);
export const EmergencyCaseModel = mongoose.models.EmergencyCase || mongoose.model("EmergencyCase", emergencyCaseSchema);
export const NotificationModel = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
export const MessageConversationModel = mongoose.models.MessageConversation || mongoose.model("MessageConversation", messageConversationSchema);
export const MessageModel = mongoose.models.Message || mongoose.model("Message", messageSchema);
export const RecordRequestModel = mongoose.models.RecordRequest || mongoose.model("RecordRequest", recordRequestSchema);
export const AuditLogModel = mongoose.models.AuditLog || mongoose.model("AuditLog", auditLogSchema);
export const UploadModel = mongoose.models.Upload || mongoose.model("Upload", uploadSchema);
