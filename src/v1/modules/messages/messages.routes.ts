import { Router } from "express";
import { z } from "zod";
import {
  AuditLogModel,
  ConsentShareModel,
  EmergencyCaseModel,
  HospitalModel,
  LabResultModel,
  LaboratoryModel,
  MessageConversationModel,
  MessageModel,
  PatientModel,
  UserModel
} from "../../../database/models.js";
import { ensurePatientAccess } from "../../../shared/guards/scope.js";
import type { AuthUser } from "../../../shared/interfaces/authenticated-request.js";
import { ApiError, asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";

export const messagesRouter = Router();

const conversationSchema = z.object({
  participantUserIds: z.array(z.string()).min(1),
  patientId: z.string().optional(),
  hospitalId: z.string().optional(),
  subject: z.string().min(1).max(200).optional()
});

const createMessageSchema = z.object({
  recipientUserId: z.string().min(1),
  patientId: z.string().optional(),
  body: z.string().min(1)
});

const activeConsentFilter = (patientId: string) => ({
  patientId,
  status: "active",
  $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }]
});

const doctorCanAccessPatient = async (actor: AuthUser, patientId: string) => {
  try {
    await ensurePatientAccess(actor, patientId, "records");
    return true;
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode !== 403) throw error;
  }

  try {
    await ensurePatientAccess(actor, patientId, "appointments");
    return true;
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode !== 403) throw error;
    return false;
  }
};

const patientCanMessageStaff = async (actor: AuthUser, participant: any, patientId: string, hospitalId?: string) => {
  const patient = await PatientModel.findById(patientId).lean();
  if (!patient) throw new ApiError(404, "Patient not found", "PATIENT_NOT_FOUND");

  const patientHospitalIds = (patient.hospitalIds ?? []).map(String);
  const participantHospitalId = participant.hospitalId ? String(participant.hospitalId) : hospitalId;
  if (participantHospitalId && patientHospitalIds.includes(participantHospitalId)) return true;

  const consent = await ConsentShareModel.findOne({
    ...activeConsentFilter(patientId),
    $and: [
      { $or: [{ toDoctorId: participant._id }, { toDoctorId: String(participant._id) }, { toHospitalId: participantHospitalId }] },
      { scopes: { $in: ["records", "appointments", "critical"] } }
    ]
  } as any).lean();

  return Boolean(consent);
};

const hospitalAdminCanMessageUser = async (actor: AuthUser, participant: any) => {
  if (!actor.hospitalId) return false;
  if (participant.hospitalId && String(participant.hospitalId) === actor.hospitalId) return true;

  if (participant.patientId) {
    const patient = await PatientModel.findById(participant.patientId).lean();
    if ((patient?.hospitalIds ?? []).map(String).includes(actor.hospitalId)) return true;
  }

  const hospital = await HospitalModel.findOne({
    _id: actor.hospitalId,
    $or: [{ staffIds: participant._id }, { staffIds: String(participant._id) }, { connectedPatientIds: participant.patientId }]
  } as any).lean();

  return Boolean(hospital);
};

const laboratoryCanMessageUser = async (actor: AuthUser, participant: any, patientId?: string, hospitalId?: string) => {
  const lab = await LaboratoryModel.findOne({ userId: actor.id, isActive: true } as any).lean();
  const labHospitalId = lab?.hospitalId ? String(lab.hospitalId) : actor.hospitalId;

  if (participant.hospitalId && labHospitalId && String(participant.hospitalId) === labHospitalId) return true;
  if (hospitalId && labHospitalId && hospitalId === labHospitalId) return true;

  const scopedPatientId = participant.patientId ? String(participant.patientId) : patientId;
  if (!scopedPatientId) return false;

  if (labHospitalId) {
    const patient = await PatientModel.findById(scopedPatientId).lean();
    if ((patient?.hospitalIds ?? []).map(String).includes(labHospitalId)) return true;
  }

  const assignedLabResult = await LabResultModel.findOne({
    patientId: scopedPatientId,
    $or: [
      { laboratoryId: lab?._id },
      { uploadedByUserId: actor.id },
      ...(labHospitalId ? [{ hospitalId: labHospitalId }] : [])
    ]
  } as any).lean();

  return Boolean(assignedLabResult);
};

const emergencyStaffCanMessageUser = async (actor: AuthUser, participant: any, patientId?: string) => {
  const scopedPatientId = participant.patientId ? String(participant.patientId) : patientId;
  if (!scopedPatientId) return false;

  const assignedCase = await EmergencyCaseModel.findOne({
    patientId: scopedPatientId,
    assignedStaffUserIds: actor.id,
    status: { $in: ["assigned", "active", "requested", "triaged", "dispatched", "en_route", "arrived"] }
  } as any).lean();
  if (assignedCase) return true;

  const activeEmergencyAccess = await AuditLogModel.findOne({
    actorUserId: actor.id,
    patientId: scopedPatientId,
    emergency: true,
    action: "emergency.access"
  } as any).lean();

  return Boolean(activeEmergencyAccess);
};

export const canMessageParticipant = async (
  actor: AuthUser,
  participantUserId: string,
  patientId?: string,
  hospitalId?: string
) => {
  if (actor.id === participantUserId) return true;
  if (actor.role === "super_admin") return true;

  const participant = await UserModel.findById(participantUserId).lean();
  if (!participant?.isActive) throw new ApiError(404, "Participant not found", "PARTICIPANT_NOT_FOUND");

  if (actor.role === "patient") {
    if (!actor.patientId) return false;
    if (!["doctor", "hospital_admin"].includes(participant.role)) return false;
    return patientCanMessageStaff(actor, participant, actor.patientId, hospitalId);
  }

  if (actor.role === "doctor") {
    const scopedPatientId = participant.patientId ? String(participant.patientId) : patientId;
    if (!scopedPatientId || participant.role !== "patient") return false;
    return doctorCanAccessPatient(actor, scopedPatientId);
  }

  if (actor.role === "hospital_admin") {
    return hospitalAdminCanMessageUser(actor, participant);
  }

  if (actor.role === "laboratory") {
    return laboratoryCanMessageUser(actor, participant, patientId, hospitalId);
  }

  if (actor.role === "emergency_staff") {
    return emergencyStaffCanMessageUser(actor, participant, patientId);
  }

  return false;
};

export const ensureCanMessageParticipants = async (actor: AuthUser, participantUserIds: string[], patientId?: string, hospitalId?: string) => {
  for (const participantUserId of participantUserIds) {
    const allowed = await canMessageParticipant(actor, participantUserId, patientId, hospitalId);
    if (!allowed) {
      throw new ApiError(403, "Not authorized to message this participant", "MESSAGE_PARTICIPANT_FORBIDDEN");
    }
  }
};

messagesRouter.get(
  "/conversations",
  authenticate,
  asyncHandler(async (req, res) => {
    const conversations = await MessageConversationModel.find({ participantUserIds: req.user!.id } as any)
      .sort({ updatedAt: -1 })
      .lean();

    const authorized = [];
    for (const conversation of conversations) {
      const participantIds = (conversation.participantUserIds ?? []).map(String).filter((id: string) => id !== req.user!.id);
      try {
        await ensureCanMessageParticipants(req.user!, participantIds, String(conversation.patientId ?? "") || undefined, String(conversation.hospitalId ?? "") || undefined);
        authorized.push(conversation);
      } catch (error) {
        if (!(error instanceof ApiError) || error.statusCode !== 403) throw error;
      }
    }

    res.json({ data: authorized });
  })
);

messagesRouter.get("/contacts", authenticate, asyncHandler(async (req, res) => {
  const actor = req.user!;
  let candidates: any[] = [];

  if (actor.role === "patient") {
    const patient = await PatientModel.findById(actor.patientId).lean();
    const hospitalIds = (patient?.hospitalIds ?? []).map(String);
    candidates = hospitalIds.length
      ? await UserModel.find({ hospitalId: { $in: hospitalIds }, role: { $in: ["doctor", "hospital_admin"] }, isActive: true })
          .select("_id name email role hospitalId patientId")
          .sort({ role: 1, name: 1 })
          .lean()
      : [];
  } else if (actor.role === "doctor" || actor.role === "hospital_admin") {
    const patients = actor.hospitalId ? await PatientModel.find({ hospitalIds: actor.hospitalId }).select("userId").lean() : [];
    const patientUserIds = patients.map((patient) => patient.userId).filter(Boolean);
    candidates = await UserModel.find({
      isActive: true,
      _id: { $ne: actor.id },
      $or: [{ hospitalId: actor.hospitalId }, { _id: { $in: patientUserIds } }]
    }).select("_id name email role hospitalId patientId").sort({ role: 1, name: 1 }).lean();
  } else if (actor.role === "laboratory") {
    candidates = actor.hospitalId
      ? await UserModel.find({ hospitalId: actor.hospitalId, isActive: true, _id: { $ne: actor.id } }).select("_id name email role hospitalId patientId").sort({ role: 1, name: 1 }).lean()
      : [];
  } else if (actor.role === "emergency_staff") {
    candidates = await UserModel.find({ role: { $in: ["doctor", "hospital_admin"] }, isActive: true }).select("_id name email role hospitalId patientId").sort({ role: 1, name: 1 }).limit(100).lean();
  } else if (actor.role === "super_admin") {
    candidates = await UserModel.find({ isActive: true, _id: { $ne: actor.id } }).select("_id name email role hospitalId patientId").sort({ role: 1, name: 1 }).limit(200).lean();
  }

  res.json({ data: candidates.map((user) => ({ id: String(user._id), name: user.name, email: user.email, role: user.role, hospitalId: user.hospitalId ? String(user.hospitalId) : undefined, patientId: user.patientId ? String(user.patientId) : undefined })) });
}));

messagesRouter.post(
  "/conversations",
  authenticate,
  asyncHandler(async (req, res) => {
    const body = validate(conversationSchema, req.body);
    const participantUserIds = Array.from(new Set([req.user!.id, ...body.participantUserIds]));
    const otherParticipantIds = participantUserIds.filter((id) => id !== req.user!.id);

    await ensureCanMessageParticipants(req.user!, otherParticipantIds, body.patientId, body.hospitalId);

    const conversation = await MessageConversationModel.create({
      participantUserIds,
      patientId: body.patientId,
      hospitalId: body.hospitalId,
      subject: body.subject
    });

    res.status(201).json({ data: conversation });
  })
);

messagesRouter.get("/", authenticate, asyncHandler(async (req, res) => {
  const userId = req.user?.id;
  const data = await MessageModel.find({ $or: [{ senderUserId: userId }, { recipientUserId: userId }] }).sort({ createdAt: -1 }).lean();
  res.json({ data });
}));

messagesRouter.post("/", authenticate, asyncHandler(async (req, res) => {
  const body = validate(createMessageSchema, req.body);
  const recipient = await UserModel.findById(body.recipientUserId).lean();
  if (!recipient?.isActive) throw new ApiError(404, "Participant not found", "PARTICIPANT_NOT_FOUND");
  const allowed = await canMessageParticipant(req.user!, body.recipientUserId, body.patientId, recipient.hospitalId ? String(recipient.hospitalId) : undefined);
  if (!allowed) throw new ApiError(403, "Participants are not authorized to message each other", "UNAUTHORIZED_PARTICIPANTS");
  const message = await MessageModel.create({ senderUserId: req.user?.id, recipientUserId: body.recipientUserId, patientId: body.patientId, body: body.body });
  res.status(201).json({ data: message });
}));
