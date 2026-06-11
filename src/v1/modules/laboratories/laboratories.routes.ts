import { Router } from "express";
import { LaboratoryModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { asyncHandler } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const laboratoriesRouter = Router();

// List laboratories with optional status filter and pagination
laboratoriesRouter.get(
  "/",
  authenticate,
  authorize("super_admin", "hospital_admin"),
  asyncHandler(async (req, res) => {
    const status = (req.query.status as string) || undefined;
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10));
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || "20"), 10)));
    const skip = (page - 1) * limit;

    const filter: any = {};
    if (status) filter.isActive = status === "active";
    // hospital admins only see labs for their hospital
    if (req.user?.role === "hospital_admin") {
      filter.hospitalId = req.user.hospitalId;
    }

    const [items, total] = await Promise.all([
      LaboratoryModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      LaboratoryModel.countDocuments(filter)
    ]);

    res.json({ data: items, meta: { page, limit, total } });
  })
);

// Approve a laboratory
laboratoriesRouter.patch(
  "/:id/approve",
  authenticate,
  authorize("super_admin", "hospital_admin"),
  asyncHandler(async (req, res) => {
    const lab = await LaboratoryModel.findById(String(req.params.id));
    if (!lab) return res.status(404).json({ error: "Laboratory not found" });

    // If standalone lab, only super_admin may approve
    if (lab.isStandalone && req.user?.role !== "super_admin") {
      return res.status(403).json({ error: "Only super admins may approve standalone laboratories" });
    }

    // If hospital lab, hospital_admin for that hospital or super_admin may approve
    if (!lab.isStandalone && req.user?.role === "hospital_admin" && String(req.user.hospitalId) !== String(lab.hospitalId)) {
      return res.status(403).json({ error: "Cannot approve laboratories for another hospital" });
    }

    lab.isActive = true;
    await lab.save();
    await writeAuditLog({ actor: req.user, action: "laboratory.approve", resourceType: "laboratory", resourceId: String(lab._id) });
    res.json({ data: lab });
  })
);

export default laboratoriesRouter;
