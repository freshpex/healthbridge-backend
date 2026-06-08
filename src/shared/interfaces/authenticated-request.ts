import type { Request } from "express";
import type { Role } from "../constants/roles.js";

export interface AuthUser {
  id: string;
  role: Role;
  email: string;
  hospitalId?: string;
  patientId?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
