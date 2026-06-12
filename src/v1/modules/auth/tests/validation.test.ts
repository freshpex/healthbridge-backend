import { describe, expect, it } from "vitest";
import { emergencyStaffRequestSchema, signupSchema } from "../dto/auth.dto.js";

describe("auth validation", () => {
  it("requires strong signup basics", () => {
    const parsed = signupSchema.safeParse({
      name: "Elena",
      email: "elena@example.com",
      password: "Password123!",
      role: "patient",
      hospitalIds: []
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects short passwords", () => {
    expect(signupSchema.safeParse({ name: "E", email: "nope", password: "x" }).success).toBe(false);
  });

  it("validates emergency staff approval requests", () => {
    const parsed = emergencyStaffRequestSchema.safeParse({
      fullName: "Sam Rivera",
      organizationName: "City EMS",
      emergencyRole: "Paramedic",
      certificationNumber: "EMS-123",
      email: "sam@example.com",
      password: "Password123!",
      phone: "+1 555 0100"
    });

    expect(parsed.success).toBe(true);
    expect(emergencyStaffRequestSchema.safeParse({ fullName: "S", email: "nope" }).success).toBe(false);
  });
});
