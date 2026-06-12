import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../database/connection.js";
import {
  AppointmentModel,
  AuditLogModel,
  ConsentShareModel,
  DoctorModel,
  HospitalModel,
  LabResultModel,
  MedicalRecordModel,
  PatientModel,
  PrescriptionModel,
  RecordRequestModel,
  UploadModel,
  UserModel
} from "../database/models.js";

const id = (hex: string) => new mongoose.Types.ObjectId(hex);
const password = "Password123!";

await connectDatabase();
await Promise.all([
  UserModel.deleteMany({}),
  HospitalModel.deleteMany({}),
  PatientModel.deleteMany({}),
  DoctorModel.deleteMany({}),
  MedicalRecordModel.deleteMany({}),
  LabResultModel.deleteMany({}),
  PrescriptionModel.deleteMany({}),
  AppointmentModel.deleteMany({}),
  ConsentShareModel.deleteMany({}),
  AuditLogModel.deleteMany({}),
  UploadModel.deleteMany({}),
  RecordRequestModel.deleteMany({})
]);

const passwordHash = await bcrypt.hash(password, 12);
const hospitalIds = {
  mercy: id("665000000000000000000001"),
  citycare: id("665000000000000000000002"),
  lakeview: id("665000000000000000000003")
};

const [mercy, citycare, lakeview] = await HospitalModel.insertMany([
  {
    _id: hospitalIds.mercy,
    name: "Mercy General Hospital",
    status: "approved",
    address: "100 Wellness Ave",
    city: "Boston",
    state: "MA",
    contactEmail: "admin@mercy.test",
    specialties: ["Cardiology", "Emergency", "Pulmonology"]
  },
  {
    _id: hospitalIds.citycare,
    name: "CityCare Medical Center",
    status: "approved",
    address: "42 Harbor Road",
    city: "New York",
    state: "NY",
    contactEmail: "admin@citycare.test",
    specialties: ["Neurology", "Labs", "Imaging"]
  },
  {
    _id: hospitalIds.lakeview,
    name: "Lakeview Children's Hospital",
    status: "approved",
    address: "8 Lakeside Parkway",
    city: "Chicago",
    state: "IL",
    contactEmail: "admin@lakeview.test",
    specialties: ["Pediatrics", "Urgent Care", "Family Medicine"]
  }
]);

const users = await UserModel.insertMany([
  { name: "Avery Platform", email: "superadmin@healthbridge.test", passwordHash, role: "super_admin" },
  { name: "Morgan Hayes", email: "admin@mercy.test", passwordHash, role: "hospital_admin", hospitalId: mercy._id },
  { name: "Riley Chen", email: "admin@citycare.test", passwordHash, role: "hospital_admin", hospitalId: citycare._id },
  { name: "Dr. Priya Nair", email: "doctor@mercy.test", passwordHash, role: "doctor", hospitalId: mercy._id },
  { name: "Dr. Omar Alvarez", email: "omar@mercy.test", passwordHash, role: "doctor", hospitalId: mercy._id },
  { name: "Dr. Simone Wright", email: "simone@citycare.test", passwordHash, role: "doctor", hospitalId: citycare._id },
  { name: "Dr. Hannah Kim", email: "hannah@lakeview.test", passwordHash, role: "doctor", hospitalId: lakeview._id },
  { name: "Sam Rivera EMT", email: "emt@healthbridge.test", passwordHash, role: "emergency_staff" }
]);

const [superAdmin, mercyAdmin, cityAdmin, priya, omar, simone, hannah, emergencyUser] = users;

await DoctorModel.insertMany([
  { userId: priya._id, hospitalId: mercy._id, specialty: "Pulmonology", licenseNumber: "MA-PLM-2044", department: "Respiratory Care" },
  { userId: omar._id, hospitalId: mercy._id, specialty: "Cardiology", licenseNumber: "MA-CAR-1992", department: "Heart Center" },
  { userId: simone._id, hospitalId: citycare._id, specialty: "Neurology", licenseNumber: "NY-NEU-3308", department: "Neurosciences" },
  { userId: hannah._id, hospitalId: lakeview._id, specialty: "Pediatrics", licenseNumber: "IL-PED-5517", department: "Pediatric Care" }
]);

const patientSeeds = [
  {
    _id: id("665000000000000000000101"),
    name: "Elena Brooks",
    email: "patient@healthbridge.test",
    dob: "1989-04-14",
    bloodGroup: "A+",
    allergies: ["Penicillin", "Latex"],
    chronicConditions: ["Asthma"],
    currentMedications: ["Albuterol inhaler", "Cetirizine 10mg"],
    emergencyContact: { name: "Jordan Brooks", relationship: "Spouse", phone: "+1 555 0134" },
    hospitalIds: [mercy._id],
    code: "HB-PRIMARY01"
  },
  {
    _id: id("665000000000000000000102"),
    name: "Marcus Reed",
    email: "marcus@healthbridge.test",
    dob: "1977-10-03",
    bloodGroup: "O-",
    allergies: ["Shellfish"],
    chronicConditions: ["Hypertension"],
    currentMedications: ["Lisinopril 10mg"],
    emergencyContact: { name: "Tanya Reed", relationship: "Sister", phone: "+1 555 0148" },
    hospitalIds: [mercy._id, citycare._id],
    code: "HB-REED02"
  },
  {
    _id: id("665000000000000000000103"),
    name: "Nora Patel",
    email: "nora@healthbridge.test",
    dob: "1994-02-19",
    bloodGroup: "B+",
    allergies: ["Sulfa drugs"],
    chronicConditions: ["Migraine"],
    currentMedications: ["Sumatriptan"],
    emergencyContact: { name: "Ishan Patel", relationship: "Father", phone: "+1 555 0180" },
    hospitalIds: [citycare._id],
    code: "HB-NORA03"
  },
  {
    _id: id("665000000000000000000104"),
    name: "Theo Williams",
    email: "theo@healthbridge.test",
    dob: "2016-08-07",
    bloodGroup: "AB+",
    allergies: ["Peanuts"],
    chronicConditions: ["Type 1 diabetes"],
    currentMedications: ["Insulin lispro"],
    emergencyContact: { name: "Maya Williams", relationship: "Mother", phone: "+1 555 0162" },
    hospitalIds: [lakeview._id],
    code: "HB-THEO04"
  },
  {
    _id: id("665000000000000000000105"),
    name: "Grace Chen",
    email: "grace@healthbridge.test",
    dob: "1968-12-22",
    bloodGroup: "O+",
    allergies: [],
    chronicConditions: ["Atrial fibrillation"],
    currentMedications: ["Apixaban 5mg"],
    emergencyContact: { name: "Leo Chen", relationship: "Son", phone: "+1 555 0151" },
    hospitalIds: [mercy._id, citycare._id],
    code: "HB-GRACE"
  }
];

const patientUsers = await UserModel.insertMany(
  patientSeeds.map((patient) => ({
    name: patient.name,
    email: patient.email,
    passwordHash,
    role: "patient",
    patientId: patient._id
  }))
);

const patients = await PatientModel.insertMany(
  patientSeeds.map((patient, index) => ({
    _id: patient._id,
    userId: patientUsers[index]._id,
    fullName: patient.name,
    dateOfBirth: new Date(patient.dob),
    bloodGroup: patient.bloodGroup,
    allergies: patient.allergies,
    chronicConditions: patient.chronicConditions,
    currentMedications: patient.currentMedications,
    emergencyContact: patient.emergencyContact,
    hospitalIds: patient.hospitalIds,
    emergencyAccessEnabled: true,
    emergencyCode: patient.code
  }))
);

await HospitalModel.findByIdAndUpdate(mercy._id, {
  $addToSet: {
    staffIds: { $each: [mercyAdmin._id, priya._id, omar._id] },
    connectedPatientIds: { $each: patients.filter((patient) => patient.hospitalIds.map(String).includes(String(mercy._id))).map((patient) => patient._id) }
  }
});
await HospitalModel.findByIdAndUpdate(citycare._id, {
  $addToSet: {
    staffIds: { $each: [cityAdmin._id, simone._id] },
    connectedPatientIds: { $each: patients.filter((patient) => patient.hospitalIds.map(String).includes(String(citycare._id))).map((patient) => patient._id) }
  }
});
await HospitalModel.findByIdAndUpdate(lakeview._id, {
  $addToSet: {
    staffIds: { $each: [hannah._id] },
    connectedPatientIds: { $each: patients.filter((patient) => patient.hospitalIds.map(String).includes(String(lakeview._id))).map((patient) => patient._id) }
  }
});

const recordTemplates = patients.flatMap((patient, index) => [
  {
    patientId: patient._id,
    hospitalId: patient.hospitalIds[0],
    doctorId: index === 3 ? hannah._id : index === 2 ? simone._id : priya._id,
    type: "diagnosis",
    title: `${patient.chronicConditions[0] ?? "Preventive care"} care plan`,
    summary: `Care plan reviewed for ${patient.fullName}; active medications and emergency profile confirmed.`,
    diagnosisCodes: index === 3 ? ["E10.9"] : ["Z00.00"],
    critical: index === 0 || index === 3 || index === 4,
    recordDate: new Date("2026-05-20")
  },
  {
    patientId: patient._id,
    hospitalId: patient.hospitalIds[0],
    doctorId: index === 3 ? hannah._id : omar._id,
    type: "visit",
    title: "Follow-up visit",
    summary: "Vitals stable. Medication list reconciled and follow-up appointment scheduled.",
    diagnosisCodes: [],
    critical: false,
    recordDate: new Date("2026-06-01")
  }
]);

await MedicalRecordModel.insertMany(recordTemplates);
await LabResultModel.insertMany(
  patients.map((patient, index) => ({
    patientId: patient._id,
    hospitalId: patient.hospitalIds[0],
    testName: index === 3 ? "Glucose Panel" : "CBC Panel",
    result: index === 3 ? "Elevated fasting glucose" : "Within normal range",
    unit: index === 3 ? "mg/dL" : "",
    referenceRange: index === 3 ? "70-100" : "Standard adult range",
    status: index === 3 ? "abnormal" : "normal",
    collectedAt: new Date("2026-06-02")
  }))
);
await PrescriptionModel.insertMany(
  patients.map((patient, index) => ({
    patientId: patient._id,
    hospitalId: patient.hospitalIds[0],
    doctorId: index === 3 ? hannah._id : priya._id,
    medication: patient.currentMedications[0] ?? "Daily multivitamin",
    dosage: index === 3 ? "Per sliding scale" : "As directed",
    frequency: index === 3 ? "Before meals" : "Daily or as needed",
    active: true
  }))
);
await AppointmentModel.insertMany(
  patients.map((patient, index) => ({
    patientId: patient._id,
    hospitalId: patient.hospitalIds[0],
    doctorId: index === 3 ? hannah._id : index === 2 ? simone._id : priya._id,
    reason: index === 0 ? "Pulmonary follow-up" : "Continuity of care review",
    scheduledAt: new Date(Date.UTC(2026, 6, 14 + index, 14, 0, 0))
  }))
);

await ConsentShareModel.insertMany([
  { patientId: patients[0]._id, fromHospitalId: mercy._id, toHospitalId: citycare._id, toDoctorId: simone._id, scopes: ["profile", "records", "labs"], status: "active", expiresAt: new Date("2026-12-31") },
  { patientId: patients[3]._id, fromHospitalId: lakeview._id, toHospitalId: mercy._id, scopes: ["critical", "prescriptions"], status: "active", expiresAt: new Date("2026-09-30") },
  { patientId: patients[4]._id, fromHospitalId: citycare._id, toHospitalId: mercy._id, scopes: ["profile", "records", "appointments"], status: "revoked", revokedAt: new Date("2026-05-11") }
]);

await UploadModel.insertMany([
  { patientId: patients[0]._id, uploadedByUserId: patientUsers[0]._id, fileName: "asthma-action-plan.pdf", mimeType: "application/pdf", size: 245000, path: "seed/asthma-action-plan.pdf", provider: "local", category: "personal_document" },
  { patientId: patients[3]._id, uploadedByUserId: patientUsers[3]._id, fileName: "insulin-card.png", mimeType: "image/png", size: 88000, path: "seed/insulin-card.png", provider: "local", category: "image" }
]);

await RecordRequestModel.insertMany([
  { patientId: patients[1]._id, hospitalId: citycare._id, status: "fulfilled", notes: "Transferred cardiology records for second opinion." },
  { patientId: patients[2]._id, hospitalId: citycare._id, status: "in_review", notes: "Patient requested neurology imaging sync." }
]);

await AuditLogModel.insertMany([
  { actorUserId: priya._id, actorRole: "doctor", patientId: patients[0]._id, action: "medical_records.list", resourceType: "medical_record", reason: "Routine pulmonary follow-up" },
  { actorUserId: emergencyUser._id, actorRole: "emergency_staff", patientId: patients[0]._id, action: "emergency.access", resourceType: "patient", reason: "EMS response", emergency: true },
  { actorUserId: patientUsers[0]._id, actorRole: "patient", patientId: patients[0]._id, action: "consent.share", resourceType: "consent_share" },
  { actorUserId: cityAdmin._id, actorRole: "hospital_admin", patientId: patients[1]._id, action: "patient.connection.verify", resourceType: "hospital" },
  { actorUserId: hannah._id, actorRole: "doctor", patientId: patients[3]._id, action: "prescription.create", resourceType: "prescription" }
]);

console.log("Seed complete");
console.table([
  { role: "Super Admin", email: superAdmin.email, password },
  { role: "Hospital Admin", email: mercyAdmin.email, password },
  { role: "Hospital Admin", email: cityAdmin.email, password },
  { role: "Doctor", email: priya.email, password },
  { role: "Doctor", email: omar.email, password },
  { role: "Doctor", email: simone.email, password },
  { role: "Doctor", email: hannah.email, password },
  { role: "Patient", email: patientUsers[0].email, password, emergencyCode: patients[0].emergencyCode },
  { role: "Patient", email: patientUsers[1].email, password, emergencyCode: patients[1].emergencyCode },
  { role: "Patient", email: patientUsers[2].email, password, emergencyCode: patients[2].emergencyCode },
  { role: "Patient", email: patientUsers[3].email, password, emergencyCode: patients[3].emergencyCode },
  { role: "Patient", email: patientUsers[4].email, password, emergencyCode: patients[4].emergencyCode },
  { role: "Emergency Staff", email: emergencyUser.email, password }
]);

await disconnectDatabase();
