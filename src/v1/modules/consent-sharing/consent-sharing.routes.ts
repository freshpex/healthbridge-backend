import { Router } from "express";
import { z } from "zod";
import { ConsentShareModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const consentSharingRouter = Router();

const shareSchema = z.object({
  toHospitalId: z.string(),
  toDoctorId: z.string().optional(),
  fromHospitalId: z.string().optional(),
  scopes: z.array(z.enum(["profile", "records", "labs", "prescriptions", "appointments", "critical"])).min(1),
  expiresAt: z.coerce.date().optional()
});

consentSharingRouter.get("/", authenticate, authorize("patient"), asyncHandler(async (req, res) => {
  const data = await ConsentShareModel.find({ patientId: req.user?.patientId }).sort({ createdAt: -1 }).lean();
  res.json({ data });
}));

consentSharingRouter.post("/", authenticate, authorize("patient"), asyncHandler(async (req, res) => {
  const body = validate(shareSchema, req.body);
  const share = await ConsentShareModel.create({ ...body, patientId: req.user?.patientId, status: "active" });
  await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "consent.share", resourceType: "consent_share", resourceId: String(share._id), metadata: { scopes: body.scopes } });
  res.status(201).json({ data: share });
}));

consentSharingRouter.patch("/:id/revoke", authenticate, authorize("patient"), asyncHandler(async (req, res) => {
  const share = await ConsentShareModel.findOneAndUpdate(
    { _id: req.params.id, patientId: req.user?.patientId },
    { status: "revoked", revokedAt: new Date() },
    { new: true }
  );
  if (!share) throw new ApiError(404, "Consent share not found", "CONSENT_NOT_FOUND");
  await writeAuditLog({ actor: req.user, patientId: req.user?.patientId, action: "consent.revoke", resourceType: "consent_share", resourceId: String(share._id) });
  res.json({ data: share });
}));
