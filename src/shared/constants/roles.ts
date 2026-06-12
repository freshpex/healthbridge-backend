export const roles = [
  "patient",
  "doctor",
  "hospital_admin",
  "super_admin",
  "emergency_staff",
  "laboratory"
] as const;

export type Role = (typeof roles)[number];

export const roleLabels: Record<Role, string> = {
  patient: "Patient",
  doctor: "Doctor",
  hospital_admin: "Hospital Admin",
  super_admin: "Super Admin",
  emergency_staff: "Emergency Medical Staff",
  laboratory: "Laboratory"
};
