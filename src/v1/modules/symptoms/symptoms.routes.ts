import { Router } from "express";
import { z } from "zod";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";
import { authorize } from "../auth/guards/roles.middleware.js";

export const symptomsRouter = Router();

// Rule-based symptom assessment (without OpenAI for MVP)
// This can be easily extended with OpenAI API integration
const assessSymptoms = (symptoms: string[]): { conditions: string[]; urgency: "low" | "medium" | "high"; recommendations: string[] } => {
  const lowerSymptoms = symptoms.map((s) => s.toLowerCase());
  const riskFactors = {
    high: ["chest pain", "difficulty breathing", "severe headache", "loss of consciousness", "severe bleeding", "difficulty speaking", "numbness", "paralysis"],
    medium: ["fever", "persistent cough", "severe abdominal pain", "vomiting blood", "shortness of breath", "severe dizziness", "confusion"]
  };

  let urgency: "low" | "medium" | "high" = "low";
  const matchedConditions = new Set<string>();
  const recommendations: string[] = [];

  // Check for high-urgency symptoms
  if (lowerSymptoms.some((s) => riskFactors.high.some((risk) => s.includes(risk)))) {
    urgency = "high";
    recommendations.push("Seek emergency care immediately at the nearest hospital");
    recommendations.push("Call emergency services if symptoms persist");
  } else if (lowerSymptoms.some((s) => riskFactors.medium.some((risk) => s.includes(risk)))) {
    urgency = "medium";
    recommendations.push("Visit an urgent care center or hospital");
    recommendations.push("Do not drive yourself if experiencing confusion or dizziness");
  } else {
    urgency = "low";
    recommendations.push("Schedule an appointment with your primary care physician");
    recommendations.push("Monitor symptoms closely over the next 24-48 hours");
  }

  // Rule-based condition mapping
  if (lowerSymptoms.some((s) => s.includes("cough") || s.includes("fever") || s.includes("sore"))) {
    matchedConditions.add("Upper Respiratory Infection");
    if (urgency === "low") recommendations.push("Get adequate rest and hydration");
    if (urgency === "low") recommendations.push("Consider over-the-counter cold remedies");
  }

  if (lowerSymptoms.some((s) => s.includes("chest") || s.includes("heart"))) {
    matchedConditions.add("Possible Cardiac Issue");
    if (urgency === "low") recommendations.push("Avoid strenuous activities");
  }

  if (lowerSymptoms.some((s) => s.includes("headache") || s.includes("migraine"))) {
    matchedConditions.add("Headache / Migraine");
    if (urgency === "low") recommendations.push("Rest in a quiet, dark environment");
  }

  if (lowerSymptoms.some((s) => s.includes("abdominal") || s.includes("stomach") || s.includes("digestive"))) {
    matchedConditions.add("Gastrointestinal Issue");
    if (urgency === "low") recommendations.push("Avoid heavy or fatty foods");
  }

  if (lowerSymptoms.some((s) => s.includes("joint") || s.includes("pain") || s.includes("muscle"))) {
    matchedConditions.add("Musculoskeletal Pain");
    if (urgency === "low") recommendations.push("Apply ice/heat and rest the affected area");
  }

  // Default if no conditions matched
  if (matchedConditions.size === 0) {
    matchedConditions.add("Consultation Recommended");
    recommendations.push("Consult with a healthcare provider for professional evaluation");
  }

  return {
    conditions: Array.from(matchedConditions),
    urgency,
    recommendations
  };
};

symptomsRouter.post(
  "/assess",
  authenticate,
  authorize("patient", "doctor", "hospital_admin"),
  asyncHandler(async (req, res) => {
    const body = validate(
      z.object({
        symptoms: z.array(z.string()).min(1),
        notes: z.string().optional()
      }),
      req.body
    );

    const assessment = assessSymptoms(body.symptoms);

    await writeAuditLog({
      actor: req.user,
      patientId: req.user?.patientId,
      action: "symptom.assessment",
      resourceType: "symptom_check",
      metadata: { symptoms: body.symptoms, assessment }
    });

    res.json({
      data: {
        symptoms: body.symptoms,
        assessment,
        timestamp: new Date().toISOString(),
        note: "This is an AI-assisted assessment, not a diagnosis. Always consult a healthcare provider."
      }
    });
  })
);

// Future: OpenAI Integration
// This endpoint structure is ready for OpenAI API integration
symptomsRouter.post(
  "/assess/with-openai",
  authenticate,
  authorize("patient", "doctor", "hospital_admin"),
  asyncHandler(async (req, res) => {
    const body = validate(
      z.object({
        symptoms: z.array(z.string()).min(1),
        notes: z.string().optional(),
        useOpenAI: z.boolean().default(false)
      }),
      req.body
    );

    // For MVP, return rule-based assessment
    // In production, integrate with OpenAI API here
    const assessment = assessSymptoms(body.symptoms);

    await writeAuditLog({
      actor: req.user,
      patientId: req.user?.patientId,
      action: "symptom.assessment.openai",
      resourceType: "symptom_check",
      metadata: { symptoms: body.symptoms, useOpenAI: body.useOpenAI }
    });

    res.json({
      data: {
        symptoms: body.symptoms,
        assessment,
        timestamp: new Date().toISOString(),
        note: "This assessment uses rule-based logic. OpenAI integration coming soon."
      }
    });
  })
);
