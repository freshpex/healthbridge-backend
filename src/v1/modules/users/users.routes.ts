import { Router } from "express";
import { UserModel } from "../../../database/models.js";
import { asyncHandler } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const usersRouter = Router();

usersRouter.get(
  "/",
  authenticate,
  authorize("super_admin"),
  asyncHandler(async (_req, res) => {
    const users = await UserModel.find().select("-passwordHash -refreshTokenHash").sort({ createdAt: -1 }).lean();
    res.json({ data: users });
  })
);

usersRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.user?.id).select("-passwordHash -refreshTokenHash").lean();
    res.json({ data: user });
  })
);
