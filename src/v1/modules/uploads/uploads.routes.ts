import { existsSync, mkdirSync } from "node:fs";
import multer from "multer";
import { Router } from "express";
import { env } from "../../../config/env.js";
import { UploadModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";

if (!existsSync(env.uploadDir)) mkdirSync(env.uploadDir, { recursive: true });
const upload = multer({ dest: env.uploadDir, limits: { fileSize: 10 * 1024 * 1024 } });

export const uploadsRouter = Router();

uploadsRouter.post("/", authenticate, upload.single("file"), asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, "A file is required", "FILE_REQUIRED");
  const patientId = String(req.body.patientId ?? req.user?.patientId ?? "");
  const document = await UploadModel.create({
    patientId,
    uploadedByUserId: req.user?.id,
    fileName: req.file.originalname,
    mimeType: req.file.mimetype,
    size: req.file.size,
    path: req.file.path,
    category: req.body.category ?? "personal_document"
  });
  await writeAuditLog({ actor: req.user, patientId, action: "upload.create", resourceType: "upload", resourceId: String(document._id) });
  res.status(201).json({ data: document });
}));
