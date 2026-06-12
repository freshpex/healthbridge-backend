export const openApiDocument = {
  openapi: "3.0.0",
  info: {
    title: "HealthBridge API",
    version: "1.0.0",
    description: "Secure healthcare data exchange API for patients, hospitals, doctors, admins, consent sharing, emergency access, and audit logs."
  },
  servers: [{ url: "http://localhost:4000/api/v1" }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" }
    },
    schemas: {
      LoginRequest: { example: { email: "patient@healthbridge.test", password: "Password123!" } },
      EmergencyResolveRequest: { example: { code: "HB-PRIMARY01", reason: "Unconscious patient at ER intake" } },
      ConsentShareRequest: {
        example: {
          toHospitalId: "665000000000000000000002",
          scopes: ["profile", "records", "labs"],
          expiresAt: "2026-12-31T23:59:59.000Z"
        }
      },
      MedicalRecordCreateRequest: {
        example: {
          patientId: "665000000000000000000101",
          type: "diagnosis",
          title: "Asthma follow-up",
          summary: "Stable. Continue inhaler as needed.",
          critical: false
        }
      }
    }
  },
  paths: {
    "/auth/signup": { post: { summary: "Create patient or hospital admin account" } },
    "/auth/login": { post: { summary: "Login and receive access/refresh tokens" } },
    "/hospitals": { get: { summary: "List registered hospitals" }, post: { summary: "Super admin creates an approved hospital" } },
    "/patients/me": { get: { summary: "Current patient medical profile" }, patch: { summary: "Update patient profile" } },
    "/patients/me/dashboard": { get: { summary: "Current patient profile, records, labs, prescriptions, appointments, shares, uploads, and audit logs" } },
    "/patients/me/connect-hospitals": { post: { summary: "Connect current patient to approved hospitals" } },
    "/patients/me/sync-requests": { post: { summary: "Request hospital record sync" } },
    "/hospitals/{id}/patients": { get: { summary: "List connected patients for a hospital" } },
    "/hospitals/{id}/staff": { get: { summary: "List hospital staff" } },
    "/hospitals/{id}/approve": { patch: { summary: "Super admin approves pending hospital" } },
    "/doctors": { get: { summary: "List doctors by role scope" }, post: { summary: "Hospital admin invites doctor" } },
    "/medical-records": { get: { summary: "List records with patient/consent scoping" }, post: { summary: "Doctor or hospital admin uploads record" } },
    "/lab-results": { get: { summary: "List lab results" }, post: { summary: "Create lab result" } },
    "/prescriptions": { get: { summary: "List prescriptions" }, post: { summary: "Create prescription" } },
    "/appointments": { get: { summary: "List appointments" }, post: { summary: "Create appointment" } },
    "/consent-sharing": { get: { summary: "List active/revoked shares" }, post: { summary: "Share records with hospital/doctor" } },
    "/consent-sharing/{id}/revoke": { patch: { summary: "Revoke shared access" } },
    "/emergency-access/enable": { post: { summary: "Enable patient emergency code" } },
    "/emergency-access/resolve": { post: { summary: "Emergency staff resolves code and sees critical information" } },
    "/audit-logs": { get: { summary: "Patient/admin access history" } },
    "/uploads": { post: { summary: "Upload personal medical document" } }
  }
};
