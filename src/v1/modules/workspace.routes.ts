import { Router } from "express";
import { AppointmentModel, EmergencyCaseModel, HospitalModel, LabRequestModel, LaboratoryModel, UserModel } from "../../database/models.js";
import { asyncHandler } from "../../shared/utils/http.js";
import { authenticate } from "./auth/guards/auth.middleware.js";
import { authorize } from "./auth/guards/roles.middleware.js";

export const workspaceRouter = Router();

workspaceRouter.get("/admin/operations", authenticate, authorize("super_admin"), asyncHandler(async (_req, res) => {
  const [totalUsers, activeUsers, hospitalCount, hospitals, pendingHospitals, pendingLabs, staff, appointmentsByStatus, emergencyByStatus, labByStatus, upcomingAppointments] = await Promise.all([
    UserModel.countDocuments(),
    UserModel.countDocuments({ isActive: true }),
    HospitalModel.countDocuments(),
    HospitalModel.find().sort({ createdAt: -1 }).limit(25).lean(),
    HospitalModel.find({ status: "pending" }).sort({ createdAt: -1 }).limit(25).lean(),
    LaboratoryModel.find({ isActive: false }).sort({ createdAt: -1 }).limit(25).lean(),
    UserModel.find().select("-passwordHash -refreshTokenHash").sort({ createdAt: -1 }).limit(25).lean(),
    AppointmentModel.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    EmergencyCaseModel.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    LabRequestModel.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    AppointmentModel.find().populate("patientId", "fullName").populate("hospitalId", "name").sort({ scheduledAt: 1 }).limit(10).lean()
  ]);

  res.json({
    data: {
      statistics: {
        totalUsers,
        activeUsers,
        hospitals: hospitalCount,
        pendingApprovals: pendingHospitals.length + pendingLabs.length,
        appointmentsByStatus,
        emergencyCasesByStatus: emergencyByStatus,
        labRequestsByStatus: labByStatus
      },
      pendingApprovals: { hospitals: pendingHospitals, laboratories: pendingLabs },
      users: staff,
      hospitals,
      appointments: upcomingAppointments
    }
  });
}));
