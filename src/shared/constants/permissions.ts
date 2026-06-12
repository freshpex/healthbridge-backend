import type { Role } from "./roles.js";

type PermissionMap = Record<
  | "viewOwnRecords"
  | "manageHospitalRecords"
  | "manageLabResults"
  | "manageHospitalStaff"
  | "approveHospitals"
  | "emergencyRead"
  | "viewAuditLogs",
  Role[]
>;

export const permissions: PermissionMap = {
  viewOwnRecords: ["patient"],
  manageHospitalRecords: ["doctor", "hospital_admin"],
  manageLabResults: ["laboratory", "hospital_admin", "doctor"],
  manageHospitalStaff: ["hospital_admin"],
  approveHospitals: ["super_admin"],
  emergencyRead: ["emergency_staff", "doctor"],
  viewAuditLogs: ["patient", "hospital_admin", "super_admin"]
};

export const can = (role: Role, permission: keyof typeof permissions) =>
  permissions[permission].includes(role);
