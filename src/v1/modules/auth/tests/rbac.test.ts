import { describe, expect, it } from "vitest";
import { can } from "../../../../shared/constants/permissions.js";

describe("role permissions", () => {
  it("keeps emergency reads scoped to emergency staff and doctors", () => {
    expect(can("emergency_staff", "emergencyRead")).toBe(true);
    expect(can("doctor", "emergencyRead")).toBe(true);
    expect(can("patient", "emergencyRead")).toBe(false);
  });

  it("allows only super admins to approve hospitals", () => {
    expect(can("super_admin", "approveHospitals")).toBe(true);
    expect(can("hospital_admin", "approveHospitals")).toBe(false);
  });
});
