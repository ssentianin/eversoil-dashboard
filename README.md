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

### Chain of data custody (governs everything below)
*Source: EverSoil Certification Standard v1.1, section 8A (Dec 2, 2026). Scott: "the chain of data custody is as important as the results themselves. We cannot have the ability to manipulate any data."*

**Rule zero: EverSoil reads the data; it never authors it.** No EverSoil staff member, admin or producer can create, change or delete a measured result, and the system must make that impossible, not just against policy.

Technical suppliers (each the only party that can write its own results):
| Supplier | Data | Standard ref |
|---|---|---|
| SnapLands | Land EKG assessment (verifier) | 6, 7B.3 |
| Miraterra | Soil analysis (soil laboratory) | 6 |
| van Vliet lab, Utah State | Lot nutrients + metals (approved laboratory) | 7.1-7.3 |
| Health Research Institute | Lot residues: glyphosate, pesticides, herbicides (approved laboratory) | 7.3A |

Requirements (each maps to an 8A clause):
1. **Direct delivery (8A.2).** Results arrive only by an authenticated feed from the supplier's own system: one credential per supplier (API key or OAuth client, or mTLS), scoped to WRITE ITS OWN `sourceSystem` ONLY. No admin import endpoint, no staff upload, no producer upload for any result a certification decision rests on.
2. **Append-only (8A.3).** Result tables have no UPDATE or DELETE path: enforce in the database (revoke UPDATE/DELETE from the app role; trigger that rejects them), not only in the API. A correction is a new record from the same supplier with `supersedesId` + `correctionReason`; the original stays and both are shown.
3. **Provenance on every record (8A.4):** `sourceSystem`, supplier's own `sampleId` / `siteId` and `verificationId`, `ranchId`, `lotId` or `landUnitId`, `collectedAt`, `analyzedAt`, `method`, `receivedAt` (server time), the raw payload as received, and `payloadSha256`. Where the supplier signs its payload, store and verify the signature.
4. **Tamper-evident seal (8A.4).** Each record also stores `prevHash` and `recordHash = sha256(prevHash + payloadSha256 + receivedAt)` per supplier stream (a hash chain). A nightly job re-verifies the chain and alerts on any break. Optionally publish the daily chain head so outsiders can check it. No blockchain.
5. **Read-only access + access log (8A.5).** Admin and producer roles are read-only on results. Every read and every action is written to an append-only `AuditEvent` (who, what, when, from where), with the same DB-level protections.
6. **Sample custody (8A.6).** A `CustodyRecord` per soil or meat sample: collector, place, time, seal ID, lab received-at, seal intact (y/n). Submitted by the collector and confirmed by the lab via its feed. A result whose sample custody is broken or missing is flagged and **excluded from certification decisions** (still stored and shown).
7. **Public page shows results exactly as received (8A.7)** on `/verify/:lotId`: supplier named, collected / analyzed / received dates, and any correction history. No rounding or relabelling beyond units.
8. **Audit export (8A.8).** Board, accreditation body or buyer's auditor can export a lot's records, hashes and access log; a standalone script re-verifies the chain from the export.

Ingestion is **idempotent** on the supplier's own sample ID (a repeat delivery is acknowledged, not duplicated).

### Legacy CSV import - NOT allowed for certification data
The original Phase 1 design had staff upload Snaplands / Van Vliet CSVs (`POST /api/admin/import/soil`, `/nutrient`, with `ingestedBy` = staff user). **That breaks 8A.2 and is retired for any data a certification decision rests on.** Until a supplier's API exists, the interim path is **supplier-pushed files**: the supplier uploads through its own authenticated account (or a per-supplier upload endpoint/SFTP), the file is hashed on receipt and enters the same append-only chain as `ingestionMethod: SUPPLIER_FILE`. Staff-uploaded CSVs may only feed demo or sandbox data, are marked `ingestionMethod: STAFF_SANDBOX`, and can never appear on `/verify` or in a certification decision. The existing `routes/admin/import.ts` and `csvParser.ts` parsers can be reused behind the supplier endpoint.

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
| 1 (now) | Custody backbone first: append-only result store + hash chain + audit log + per-supplier credentials; supplier-pushed files (SnapLands, Miraterra, van Vliet, HRI) + public `/verify` page → QR codes on Carter Country Meats packaging |
| 2 | Producer portal (read-only results) + check-in submission + sample custody records + data export (CSV/Excel) |
| 3 | Multi-ranch onboarding + admin ranch management (admins never write results) |
| 4 | Live API feeds from each supplier replace supplier-pushed files; audit export + standalone chain verifier |
| 5 | Benchmarking across ranch network + public ranch directory |
