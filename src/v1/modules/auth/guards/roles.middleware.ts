import type { RequestHandler } from "express";
import type { Role } from "../../../../shared/constants/roles.js";
import { ApiError } from "../../../../shared/utils/http.js";

export const authorize =
  (...allowed: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) {
      next(new ApiError(401, "Authentication required", "UNAUTHENTICATED"));
      return;
    }
    if (!allowed.includes(req.user.role)) {
      next(new ApiError(403, "You do not have permission for this action", "FORBIDDEN"));
      return;
    }
    next();
  };
