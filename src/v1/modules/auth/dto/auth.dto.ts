import { z } from "zod";
import { roles } from "../../../../shared/constants/roles.js";

export const signupSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(roles).default("patient"),
  hospitalIds: z.array(z.string()).optional(),
  hospital: z
    .object({
      name: z.string().min(2),
      address: z.string().min(3),
      city: z.string().min(2),
      state: z.string().min(2),
      contactEmail: z.string().email(),
      specialties: z.array(z.string()).default([])
    })
    .optional(),
  specialty: z.string().optional(),
  licenseNumber: z.string().optional(),
  department: z.string().optional(),
  labName: z.string().optional(),
  certificationNumber: z.string().optional(),
  testCapabilities: z.array(z.string()).optional(),
  hospitalId: z.string().optional()
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20)
});


export const emergencyStaffRequestSchema = z.object({
  fullName: z.string().min(2),
  organizationName: z.string().min(2),
  emergencyRole: z.string().min(2),
  certificationNumber: z.string().min(3),
  email: z.string().email(),
  password: z.string().min(8),
  phone: z.string().min(5)
});

export const emergencyStaffRequestReviewSchema = z.object({
  reason: z.string().min(2).optional()
});
