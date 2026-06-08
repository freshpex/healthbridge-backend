# HealthBridge API

Base URL: `http://localhost:4000/api/v1`

Authentication uses JWT bearer access tokens and refresh tokens. Send protected requests with:

```http
Authorization: Bearer <accessToken>
```

## Key Endpoints

| Area | Method | Path | Roles |
| --- | --- | --- | --- |
| Auth | POST | `/auth/signup` | Patient, hospital admin registration |
| Auth | POST | `/auth/login` | All users |
| Hospitals | GET | `/hospitals` | Public |
| Hospitals | PATCH | `/hospitals/:id/approve` | Super admin |
| Patients | GET/PATCH | `/patients/me` | Patient |
| Records | GET/POST | `/medical-records` | Patient scoped, doctor/admin create |
| Labs | GET/POST | `/lab-results` | Patient scoped, doctor/admin create |
| Prescriptions | GET/POST | `/prescriptions` | Patient scoped, doctor/admin create |
| Consent | POST | `/consent-sharing` | Patient |
| Consent | PATCH | `/consent-sharing/:id/revoke` | Patient |
| Emergency | POST | `/emergency-access/enable` | Patient |
| Emergency | POST | `/emergency-access/resolve` | Emergency staff, doctor |
| Audit | GET | `/audit-logs?patientId=...` | Patient/admin/super admin |

## Example Login

```json
{
  "email": "patient@healthbridge.test",
  "password": "Password123!"
}
```

## Example Emergency Resolve

```json
{
  "code": "HB-DEMO01",
  "reason": "Unconscious patient at ER intake"
}
```

The response returns only critical information first: full name, blood group, allergies, chronic conditions, current medications, emergency contact, and recent critical records. Every emergency resolution writes an audit log.

Interactive docs are available at `/api/docs`; OpenAPI JSON is available at `/api/v1/openapi.json`.
