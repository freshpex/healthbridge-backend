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
| Hospitals | GET | `/hospitals/:id/patients` | Doctor, hospital admin, super admin |
| Hospitals | GET | `/hospitals/:id/staff` | Hospital admin, super admin |
| Patients | GET/PATCH | `/patients/me` | Patient |
| Patients | GET | `/patients/me/dashboard` | Patient |
| Patients | POST | `/patients/me/connect-hospitals` | Patient |
| Patients | POST | `/patients/me/sync-requests` | Patient |
| Doctors | GET/POST | `/doctors` | Hospital admin, super admin |
| Records | GET/POST | `/medical-records` | Patient scoped, doctor/admin create |
| Labs | GET/POST | `/lab-results` | Patient scoped, doctor/admin create |
| Prescriptions | GET/POST | `/prescriptions` | Patient scoped, doctor/admin create |
| Appointments | GET/POST | `/appointments` | Patient scoped, doctor/admin create |
| Consent | POST | `/consent-sharing` | Patient |
| Consent | PATCH | `/consent-sharing/:id/revoke` | Patient |
| Emergency | POST | `/emergency-access/enable` | Patient |
| Emergency | POST | `/emergency-access/resolve` | Emergency staff, doctor |
| Audit | GET | `/audit-logs?patientId=...` | Patient/admin/super admin |
| Uploads | POST | `/uploads` | Authenticated, patient scoped |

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
  "code": "HB-PRIMARY01",
  "reason": "Unconscious patient at ER intake"
}
```

The response returns only critical information first: full name, blood group, allergies, chronic conditions, current medications, emergency contact, and recent critical records. Every emergency resolution writes an audit log.

Interactive docs are available at `/api/docs`; OpenAPI JSON is available at `/api/v1/openapi.json`.
