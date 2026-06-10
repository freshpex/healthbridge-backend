import { Router } from "express";
import { z } from "zod";
import { HospitalModel } from "../../../database/models.js";
import { writeAuditLog } from "../../../shared/helpers/audit.js";
import { asyncHandler, validate } from "../../../shared/utils/http.js";
import { authenticate } from "../auth/guards/auth.middleware.js";

export const hospitalFinderRouter = Router();

// Simple distance calculation (Haversine formula)
// For production, integrate with a proper geolocation service
const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371; // Earth's radius in kilometers
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// Mock hospital locations for MVP
const hospitalLocations: Record<string, { lat: number; lon: number }> = {
  cityview: { lat: 40.7128, lon: -74.006 },
  lakeside: { lat: 40.758, lon: -73.9855 },
  metro: { lat: 40.7489, lon: -73.9680 },
  riverside: { lat: 40.7614, lon: -73.9776 },
  central: { lat: 40.7505, lon: -73.9972 }
};

hospitalFinderRouter.get(
  "/nearby",
  asyncHandler(async (req, res) => {
    const body = validate(
      z.object({
        latitude: z.coerce.number(),
        longitude: z.coerce.number(),
        radius: z.coerce.number().default(10),
        specialty: z.string().optional(),
        limit: z.coerce.number().default(10)
      }),
      { ...req.query, ...req.body }
    );

    const hospitals = await HospitalModel.find({ status: "approved" }).lean();

    const withDistance = hospitals
      .map((hospital) => {
        const location = hospitalLocations[(hospital.name ?? "").toLowerCase().replace(/\s+/g, "").slice(0, 10)];
        const distance = location ? calculateDistance(body.latitude, body.longitude, location.lat, location.lon) : 999;
        return { ...hospital, distance };
      })
      .filter((hospital) => hospital.distance <= body.radius)
      .filter((hospital) => !body.specialty || (hospital.specialties ?? []).some((s) => s.toLowerCase().includes(body.specialty!.toLowerCase())))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, body.limit);

    res.json({
      data: withDistance.map((h) => ({
        id: String(h._id),
        name: h.name,
        city: h.city,
        state: h.state,
        address: h.address,
        specialties: h.specialties,
        distance: Math.round(h.distance * 10) / 10,
        contactEmail: h.contactEmail
      }))
    });
  })
);

hospitalFinderRouter.get(
  "/search",
  asyncHandler(async (req, res) => {
    const body = validate(
      z.object({
        query: z.string().min(1),
        specialty: z.string().optional(),
        city: z.string().optional()
      }),
      req.query
    );

    const filter: any = { status: "approved" };

    if (body.query) {
      filter.$or = [
        { name: { $regex: body.query, $options: "i" } },
        { city: { $regex: body.query, $options: "i" } },
        { state: { $regex: body.query, $options: "i" } }
      ];
    }

    if (body.specialty) {
      filter.specialties = { $elemMatch: { $regex: body.specialty, $options: "i" } };
    }

    if (body.city) {
      filter.city = { $regex: body.city, $options: "i" };
    }

    const hospitals = await HospitalModel.find(filter).sort({ name: 1 }).limit(20).lean();

    res.json({
      data: hospitals.map((h) => ({
        id: String(h._id),
        name: h.name,
        city: h.city,
        state: h.state,
        address: h.address,
        specialties: h.specialties,
        contactEmail: h.contactEmail
      }))
    });
  })
);

hospitalFinderRouter.get("/:id/details", asyncHandler(async (req, res) => {
  const hospital = await HospitalModel.findById(req.params.id).populate("staffIds", "name email role").lean();
  if (!hospital) {
    return res.status(404).json({ error: "Hospital not found" });
  }

  res.json({
    data: {
      id: String(hospital._id),
      name: hospital.name,
      city: hospital.city,
      state: hospital.state,
      address: hospital.address,
      specialties: hospital.specialties,
      contactEmail: hospital.contactEmail,
      status: hospital.status,
      connectedPatients: hospital.connectedPatientIds?.length ?? 0,
      staff: hospital.staffIds
    }
  });
}));
