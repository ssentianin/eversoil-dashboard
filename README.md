# EverSoil Certification Dashboard

Production-ready MVP — two front-ends on one API:
- `/portal/*` — authenticated producer portal (ranchers + EverSoil admins)
- `/verify/:lotId` — public QR-scan verification page (no login)

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + TailwindCSS + React Query + Zustand |
| Offline | Service Worker (Workbox) + IndexedDB + Background Sync API |
| Backend | Node.js + Express + TypeScript |
| ORM | Prisma 5 |
| Database | PostgreSQL 16 |
| Cache/Queue | Redis + BullMQ |
| File storage | AWS S3 (photos, lab PDFs, CSV archives) |
| Auth | JWT + refresh tokens |

## Quickstart

```bash
# 1. Clone and install
cp .env.example .env   # fill in secrets

# 2. Start Postgres + Redis
docker-compose up db redis -d

# 3. Run API
cd apps/api
npm install
npm run db:generate
npm run db:migrate
npm run dev

# 4. Run web app
cd apps/web
npm install
npm run dev
```

## Key architectural decisions

### Offline photo upload
Ranchers in remote areas often have no connectivity. The flow:
1. Check-in form stores photos in **IndexedDB** with GPS + metadata
2. **Service Worker** (Background Sync) uploads them when connectivity returns
3. API receives multipart POST → streams to S3 → records in DB with file hash
4. SW notifies the client with a `CHECKIN_SYNC_SUCCESS` message → React Query invalidates

### Trust architecture
Every lab record carries:
- `rawFileHash` (SHA-256 of the source file)
- `sourceSystem` (Snaplands / VanVlietLab)
- `ingestionMethod` (CSV_IMPORT / API)
- `ingestedAt` timestamp + `ingestedBy` staff user
- Lab's own `verificationId`

This means every data point on the public verify page is traceable to a specific file import by a specific staff member.

### CSV import (Phase 1)
Two separate parsers — one per lab — mapped to each lab's existing export format:
- `POST /api/admin/import/soil` — Snaplands CSV
- `POST /api/admin/import/nutrient` — Van Vliet CSV

Imports are **idempotent** — re-uploading the same file is safe (duplicate check on lab's own sample ID).

### Row-level security
Every API endpoint enforces `ranch_id` scoping. Ranchers never see another ranch's data. Admins bypass via role check.

## File structure

```
eversoil-dashboard/
├── docker-compose.yml
├── .env.example
├── apps/
│   ├── api/
│   │   ├── prisma/schema.prisma       ← Full data model (9 entities)
│   │   └── src/
│   │       ├── index.ts               ← Express app + middleware
│   │       ├── config.ts              ← Zod-validated env
│   │       ├── middleware/
│   │       │   ├── auth.ts            ← JWT + ranch_id scope enforcement
│   │       │   └── errorHandler.ts
│   │       ├── routes/
│   │       │   ├── verify.ts          ← Public QR verify endpoint
│   │       │   ├── checkins.ts        ← Multipart photo upload
│   │       │   └── admin/import.ts    ← Snaplands + VanVliet CSV import
│   │       └── services/
│   │           ├── storage.ts         ← S3 upload + signed URLs + sharp resize
│   │           └── csvParser.ts       ← Two per-lab CSV parsers with validation
│   └── web/
│       └── src/
│           ├── service-worker.ts      ← Workbox: precache + BG sync for checkins
│           ├── lib/
│           │   ├── offlineDb.ts       ← IndexedDB queue for offline photos
│           │   └── api.ts             ← Typed fetch wrapper
│           ├── hooks/
│           │   └── useOfflineSync.ts  ← Online status + sync trigger + submitCheckin()
│           └── pages/
│               ├── verify/VerifyPage.tsx    ← Public QR scan page
│               ├── portal/Dashboard.tsx     ← Rancher dashboard home
│               └── portal/checkins/NewCheckin.tsx  ← Offline-capable photo upload
```

## Deploying to production

1. **Database**: Supabase (managed Postgres) or AWS RDS
2. **API**: Railway, Render, or ECS Fargate — `docker-compose` works as-is
3. **Web**: Vercel or Cloudflare Pages (static build, proxy `/api` to the API server)
4. **S3**: Create bucket with private ACL; pre-signed URLs handle access
5. **Redis**: Upstash (serverless Redis, free tier sufficient for MVP)
6. **Domain**: `app.eversoil.org` (portal) + `eversoil.org/verify/:lotId` (public)

## Phase roadmap

| Phase | What ships |
|---|---|
| 1 (now) | CSV import + public `/verify` page → QR codes on Carter Country Meats packaging |
| 2 | Producer portal + check-in submission + data export (CSV/Excel) |
| 3 | Multi-ranch onboarding + admin ranch management |
| 4 | Live API integration (Snaplands + Van Vliet, replace CSV uploads) |
| 5 | Benchmarking across ranch network + public ranch directory |
