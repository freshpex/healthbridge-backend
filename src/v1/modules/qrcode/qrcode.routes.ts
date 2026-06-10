import { Router } from "express";
import { PatientModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { ApiError, asyncHandler } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const qrcodeRouter = Router();

// Generate QR code data URL using qrserver.com (free service, no dependencies needed)
const generateQRCodeDataUrl = (text: string): string => {
  const encoded = encodeURIComponent(text);
  return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encoded}`;
};

// Generate emergency code if not exists
const getOrCreateEmergencyCode = async (patientId: string): Promise<string> => {
  const patient = await PatientModel.findById(patientId).lean();
  if (patient?.emergencyCode) {
    return patient.emergencyCode;
  }
  const newCode = `HB${Date.now().toString().slice(-8).toUpperCase()}`;
  await PatientModel.findByIdAndUpdate(patientId, { emergencyCode: newCode });
  return newCode;
};

qrcodeRouter.get(
  "/emergency",
  authenticate,
  authorize("patient"),
  asyncHandler(async (req, res) => {
    const patient = await PatientModel.findById(req.user?.patientId);
    if (!patient) throw new ApiError(404, "Patient not found", "PATIENT_NOT_FOUND");

    let code = patient.emergencyCode;
    if (!code) {
      code = await getOrCreateEmergencyCode(String(req.user?.patientId));
    }

    const qrCodeUrl = generateQRCodeDataUrl(code);

    await writeAuditLog({
      actor: req.user,
      patientId: req.user?.patientId,
      action: "qrcode.generate",
      resourceType: "qrcode",
      metadata: { code }
    });

    res.json({
      data: {
        code,
        qrCodeUrl,
        shortCode: code.slice(-4),
        instructions: "Share this QR code or short code with emergency staff. They can scan or enter it to access your critical medical information.",
        expiresAt: null
      }
    });
  })
);

// Generate QR code for downloading
qrcodeRouter.get(
  "/emergency/image",
  authenticate,
  authorize("patient"),
  asyncHandler(async (req, res) => {
    const patient = await PatientModel.findById(req.user?.patientId);
    if (!patient) throw new ApiError(404, "Patient not found", "PATIENT_NOT_FOUND");

    let code = patient.emergencyCode;
    if (!code) {
      code = await getOrCreateEmergencyCode(String(req.user?.patientId));
    }

    // Return redirect to QR code image
    const qrCodeUrl = generateQRCodeDataUrl(code);
    res.redirect(qrCodeUrl);
  })
);

// Generate QR for profile link (for sharing with hospitals)
qrcodeRouter.get(
  "/profile",
  authenticate,
  authorize("patient"),
  asyncHandler(async (req, res) => {
    const profileLink = `${process.env.FRONTEND_URL ?? "http://localhost:5173"}/patient/${req.user?.patientId}`;
    const qrCodeUrl = generateQRCodeDataUrl(profileLink);

    await writeAuditLog({
      actor: req.user,
      patientId: req.user?.patientId,
      action: "qrcode.profile.generate",
      resourceType: "qrcode"
    });

    res.json({
      data: {
        link: profileLink,
        qrCodeUrl,
        instructions: "Share this QR code to allow hospitals to request access to your medical profile."
      }
    });
  })
);
