import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../database/connection.js";
import {
  AppointmentModel,
  ConsentShareModel,
  DoctorModel,
  HospitalModel,
  LabResultModel,
  MedicalRecordModel,
  PatientModel,
  PrescriptionModel,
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
  ConsentShareModel.deleteMany({})
]);

const hash = await bcrypt.hash(password, 12);
const mercyId = id("665000000000000000000001");
const cityId = id("665000000000000000000002");
const patientObjectId = id("665000000000000000000101");

const [mercy, city] = await HospitalModel.create([
  { _id: mercyId, name: "Mercy General Hospital", status: "approved", address: "100 Wellness Ave", city: "Boston", state: "MA", contactEmail: "admin@mercy.test", specialties: ["Cardiology", "Emergency", "Pulmonology"] },
  { _id: cityId, name: "CityCare Medical Center", status: "approved", address: "42 Harbor Road", city: "New York", state: "NY", contactEmail: "admin@citycare.test", specialties: ["Neurology", "Labs", "Imaging"] }
]);

const superAdmin = await UserModel.create({ name: "Avery Platform", email: "superadmin@healthbridge.test", passwordHash: hash, role: "super_admin" });
const hospitalAdmin = await UserModel.create({ name: "Morgan Hayes", email: "admin@mercy.test", passwordHash: hash, role: "hospital_admin", hospitalId: mercy._id });
const doctorUser = await UserModel.create({ name: "Dr. Priya Nair", email: "doctor@mercy.test", passwordHash: hash, role: "doctor", hospitalId: mercy._id });
const emergencyUser = await UserModel.create({ name: "Sam Rivera EMT", email: "emt@healthbridge.test", passwordHash: hash, role: "emergency_staff" });
const patientUser = await UserModel.create({ name: "Elena Brooks", email: "patient@healthbridge.test", passwordHash: hash, role: "patient", patientId: patientObjectId });

const patient = await PatientModel.create({
  _id: patientObjectId,
  userId: patientUser._id,
  fullName: "Elena Brooks",
  dateOfBirth: new Date("1989-04-14"),
  bloodGroup: "A+",
  allergies: ["Penicillin", "Latex"],
  chronicConditions: ["Asthma"],
  currentMedications: ["Albuterol inhaler", "Cetirizine 10mg"],
  emergencyContact: { name: "Jordan Brooks", relationship: "Spouse", phone: "+1 555 0134" },
  hospitalIds: [mercy._id],
  emergencyAccessEnabled: true,
  emergencyCode: "HB-DEMO01"
});

await DoctorModel.create({ userId: doctorUser._id, hospitalId: mercy._id, specialty: "Pulmonology", licenseNumber: "MA-PLM-2044", department: "Respiratory Care" });
await HospitalModel.updateMany({ _id: { $in: [mercy._id] } }, { $addToSet: { connectedPatientIds: patient._id, staffIds: { $each: [hospitalAdmin._id, doctorUser._id] } } });

await MedicalRecordModel.create([
  { patientId: patient._id, hospitalId: mercy._id, doctorId: doctorUser._id, type: "diagnosis", title: "Asthma care plan", summary: "Controlled persistent asthma. Continue rescue inhaler and annual pulmonary review.", diagnosisCodes: ["J45.30"], critical: true, recordDate: new Date("2026-03-12") },
  { patientId: patient._id, hospitalId: mercy._id, doctorId: doctorUser._id, type: "visit", title: "Annual wellness visit", summary: "Vitals stable, no acute concerns. Updated allergy profile.", critical: false, recordDate: new Date("2026-05-20") }
]);

await LabResultModel.create({ patientId: patient._id, hospitalId: mercy._id, testName: "CBC Panel", result: "Within normal range", status: "normal", collectedAt: new Date("2026-05-21") });
await PrescriptionModel.create({ patientId: patient._id, hospitalId: mercy._id, doctorId: doctorUser._id, medication: "Albuterol", dosage: "90 mcg", frequency: "2 puffs as needed", active: true });
await AppointmentModel.create({ patientId: patient._id, hospitalId: mercy._id, doctorId: doctorUser._id, reason: "Pulmonary follow-up", scheduledAt: new Date("2026-07-18T14:00:00.000Z") });
await ConsentShareModel.create({ patientId: patient._id, fromHospitalId: mercy._id, toHospitalId: city._id, scopes: ["profile", "records", "labs"], status: "active", expiresAt: new Date("2026-12-31") });

console.log("Seed complete");
console.table([
  { role: "Super Admin", email: superAdmin.email, password },
  { role: "Hospital Admin", email: hospitalAdmin.email, password },
  { role: "Doctor", email: doctorUser.email, password },
  { role: "Patient", email: patientUser.email, password, emergencyCode: patient.emergencyCode },
  { role: "Emergency Staff", email: emergencyUser.email, password }
]);

await disconnectDatabase();
