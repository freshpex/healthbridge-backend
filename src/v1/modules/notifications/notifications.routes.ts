import { Router } from "express";
import { NotificationModel } from "../../../database/models.js";
import { ApiError, asyncHandler } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";

export const notificationsRouter = Router();

notificationsRouter.get("/", authenticate, asyncHandler(async (req, res) => {
  const data = await NotificationModel.find({ userId: req.user?.id }).sort({ createdAt: -1 }).lean();
  res.json({ data });
}));

notificationsRouter.patch("/:id/read", authenticate, asyncHandler(async (req, res) => {
  const notification = await NotificationModel.findOneAndUpdate(
    { _id: req.params.id, userId: req.user?.id },
    { readAt: new Date() },
    { new: true }
  ).lean();
  if (!notification) throw new ApiError(404, "Notification not found", "NOTIFICATION_NOT_FOUND");
  res.json({ data: notification });
}));
