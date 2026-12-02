# EVERSOIL CERTIFICATION DASHBOARD
*Code repo for the EverSoil producer portal + public QR verification page. Business context (why this exists, rollout status, what's next): `ExternalHardDrive\2015_Desktop\Soil-To-Soul\Eversoil\CLAUDE.md`, section 1J.*
*Root CLAUDE.md has identity/tooling/guardrails — see there, not here.*

## What this is
Producer-facing certification portal (`/portal/*`, authenticated) + public QR verification page (`/verify/:lotId`, no auth) for EverSoil Coalition.

## Structure
Monorepo, two independent apps — `apps/web` (frontend) and `apps/api` (backend). No root-level install/run script; each app is installed and run separately.

## Stack — web
React + Vite + Tailwind + TypeScript.
Commands (from `apps/web`): `npm install`, `npm run dev` (Vite dev server), `npm run build` (typecheck + build), `npm run preview`.

## Stack — api
Node/Express + Prisma + Postgres + Redis (BullMQ), TypeScript.
Commands (from `apps/api`): `npm install`, `npm run dev` (tsx watch), `npm run build`, `npm run db:generate` / `db:migrate` / `db:studio` / `db:seed`.
**Not runnable end-to-end yet** — no Postgres/Redis instance stood up; this is why the dashboard still runs on demo data.

## Repo & deploy
- github.com/ssentianin/eversoil-dashboard (public, no secrets — .env is gitignored)
- Every push to `main` auto-deploys live to eversoil-dashboard.vercel.app (web app only). Treat a push to `main` as a production deploy — say so before doing it.

## Chain of data custody - NON-NEGOTIABLE (Dec 2, 2026)
Read README > "Chain of data custody" before touching the API, schema or importers. EverSoil never authors data: results come only from SnapLands, Miraterra, the van Vliet lab and HRI over per-supplier credentials; result and audit tables are append-only at the database level (no UPDATE/DELETE path for any role); corrections are new supplier records; every record is hash-chained. Staff CSV import is sandbox-only and never reaches `/verify` or a certification decision. Source: EverSoil Certification Standard v1.1, section 8A.

## Don'ts
Never commit or paste a real API key, DB connection string, or token in plaintext (a GitHub PAT was exposed this way June 29 — revoked, don't repeat).

## Gotchas
Only the Dashboard page is built — Soil/Lots/Animals/Nutrients/Certification tabs are placeholder nav with no pages yet.

## Local CSV test tool
`local-test-tool/app.py` — Flask + SQLite, no dependencies beyond Flask. Run with `python app.py`, then open `http://localhost:5050`. Expects Snaplands or Van Vliet lab CSVs and reports which expected columns are present/missing — purely a sandbox for confirming real column names, not connected to the real importer yet.
