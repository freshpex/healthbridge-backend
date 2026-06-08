import type { RequestHandler } from "express";
import { UserModel } from "../../../../database/models.js";
import { ApiError } from "../../../../shared/utils/http.js";
import { verifyAccessToken } from "../services/token.service.js";

export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new ApiError(401, "Missing bearer token", "UNAUTHENTICATED");
    }

    const payload = verifyAccessToken(header.slice("Bearer ".length));
    const user = await UserModel.findById(payload.id).lean();
    if (!user?.isActive) {
      throw new ApiError(401, "Inactive or missing user", "UNAUTHENTICATED");
    }

    req.user = {
      id: String(user._id),
      email: user.email,
      role: user.role,
      hospitalId: user.hospitalId ? String(user.hospitalId) : undefined,
      patientId: user.patientId ? String(user.patientId) : undefined
    };
    next();
  } catch (error) {
    next(error instanceof ApiError ? error : new ApiError(401, "Invalid token", "UNAUTHENTICATED"));
  }
};
