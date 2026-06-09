import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import multer from "multer";
import { Router } from "express";
import { env } from "../../../config/env.js";
import { UploadModel } from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";

if (!existsSync(env.uploadDir)) mkdirSync(env.uploadDir, { recursive: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const cloudinaryEnabled = Boolean(env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret);

if (cloudinaryEnabled) {
  cloudinary.config({
    cloud_name: env.cloudinaryCloudName,
    api_key: env.cloudinaryApiKey,
    api_secret: env.cloudinaryApiSecret
  });
}

const uploadBufferToCloudinary = (file: Express.Multer.File, patientId: string) =>
  new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `${env.cloudinaryFolder}/patients/${patientId}`,
        resource_type: "auto",
        use_filename: true,
        unique_filename: true
      },
      (error, result) => {
        if (error || !result) reject(error ?? new Error("Cloudinary upload failed"));
        else resolve(result);
      }
    );
    stream.end(file.buffer);
  });

const writeLocalFallback = (file: Express.Multer.File, patientId: string) => {
  const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
  const relativePath = join(patientId, safeName);
  const absoluteDir = join(env.uploadDir, patientId);
  if (!existsSync(absoluteDir)) mkdirSync(absoluteDir, { recursive: true });
  const absolutePath = join(absoluteDir, safeName);
  writeFileSync(absolutePath, file.buffer);
  return { path: relativePath, secureUrl: absolutePath };
};

export const uploadsRouter = Router();

uploadsRouter.post("/", authenticate, upload.single("file"), asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, "A file is required", "FILE_REQUIRED");
  const patientId = String(req.body.patientId ?? req.user?.patientId ?? "");
  await ensurePatientAccess(req.user!, patientId, "records");
  const uploaded = cloudinaryEnabled
    ? await uploadBufferToCloudinary(req.file, patientId)
    : undefined;
  const local = uploaded ? undefined : writeLocalFallback(req.file, patientId);
  const document = await UploadModel.create({
    patientId,
    uploadedByUserId: req.user?.id,
    fileName: req.file.originalname,
    mimeType: req.file.mimetype,
    size: req.file.size,
    path: uploaded?.secure_url ?? local?.path,
    secureUrl: uploaded?.secure_url ?? local?.secureUrl,
    provider: uploaded ? "cloudinary" : "local",
    publicId: uploaded?.public_id,
    category: req.body.category ?? "personal_document"
  });
  await writeAuditLog({ actor: req.user, patientId, action: "upload.create", resourceType: "upload", resourceId: String(document._id) });
  res.status(201).json({ data: document });
}));
