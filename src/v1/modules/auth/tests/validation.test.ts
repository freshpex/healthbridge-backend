import { describe, expect, it } from "vitest";
import { signupSchema } from "../dto/auth.dto.js";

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
});
