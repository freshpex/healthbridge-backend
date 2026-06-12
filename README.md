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
| Hospital Admin | `admin@citycare.test` |
| Doctor | `doctor@mercy.test` |
| Doctor | `omar@mercy.test` |
| Doctor | `simone@citycare.test` |
| Doctor | `hannah@lakeview.test` |
| Patient | `patient@healthbridge.test` |
| Patient | `marcus@healthbridge.test` |
| Patient | `nora@healthbridge.test` |
| Patient | `theo@healthbridge.test` |
| Patient | `grace@healthbridge.test` |
| Emergency Staff | `emt@healthbridge.test` |

Seeded emergency codes include `HB-PRIMARY01`, `HB-REED02`, `HB-NORA03`, `HB-THEO04`, and `HB-GRACE`.

## Uploads

Set Cloudinary variables in `.env` to store uploaded medical documents in Cloudinary:

```txt
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_FOLDER=healthbridge
```

If those values are omitted, the API writes uploads to local development storage.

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
