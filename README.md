# HealthBridge Backend

Express + TypeScript + MongoDB API for HealthBridge.

## Setup

```bash
npm install
cp .env.example .env
npm run seed
npm run dev
```

MongoDB can run locally with Docker:

```bash
docker run --name healthbridge-mongo -p 27017:27017 -d mongo:7
```

## Test Credentials

All seeded users use `Password123!`.

| Role | Email |
| --- | --- |
| Super Admin | `superadmin@healthbridge.test` |
| Hospital Admin | `admin@mercy.test` |
| Doctor | `doctor@mercy.test` |
| Patient | `patient@healthbridge.test` |
| Emergency Staff | `emt@healthbridge.test` |

Seeded emergency code: `HB-DEMO01`.

## Commands

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run audit
```

## Deployment

Set the `.env` values in your host, use a managed MongoDB deployment, run `npm run build`, then start with `npm start`. Put the API behind HTTPS, keep JWT secrets in a secret manager, and configure `API_ORIGIN` to the deployed web/mobile origins.
