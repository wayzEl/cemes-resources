# Franchise Portal – Technical Handover

## 1) System Architecture
- Frontend: React (Vite) single page app under `Cemes/client/` built to `dist/public/`.
- Backend: Cloudflare Pages Functions under `Cemes/functions/` providing API routes (cashflow, live KPIs, withdrawals, branch/RO metrics, snapshot triggers).
- Data Layer:
  - Primary: Neon PostgreSQL via `POSTGRES_URL` (production) using `PostgresStorage` in `functions/_shared/storage.ts`.
  - Optional local/edge store: Cloudflare D1 (`D1Storage`) exists but production is Neon-first.
- Shared Types/Schema: `Cemes/shared/schema.ts` (imported as `../../shared/schema.js` in functions) defines tables like `collections`, `disbursements`, `withdrawals`, `openingBalances`, `dailySnapshotLog`, `loans`, `users`, `agents`, etc.
- External Integrations:
  - CEMES portal APIs (collections, disbursements, withdrawals, monitor metrics).
  - Regional Officer revenue endpoint (see Memories): `https://api.cemesportal.com/api/Cemes/GetFRANCHISEMonthToDateIncomePerBranchRO?BranchId=50`.

Key backend logic references:
- Opening balance chain and daily snapshots: `functions/_shared/storage.ts` (`calculateDynamicOpeningBalance()`, `logSnapshotRun()`).
- Branch resolution and fallbacks: `D1Storage.getAllBranches()` and hardcoded list within `storage.ts`.
- Cron/update flow: Cloudflare cron Worker described in `CLOUDFLARE_CRON_SETUP.md`.

## 2) Hosting & Deployment
- Platform: Cloudflare Pages (recommended and currently used).
- Config: `Cemes/wrangler.toml`
  - `name = "cemes"`
  - `pages_build_output_dir = "dist/public"`
  - `compatibility_date = "2025-07-28"`, flags: `nodejs_compat`
  - D1 binding configured; prod DB is Neon via env var `POSTGRES_URL`.
- Build/Deploy commands (see `Cemes/package.json` and deployment docs):
  - Build: `npm run build:cloudflare` (calls `build-for-deployment.js` to produce `dist/public` and include functions)
  - Deploy: `npx wrangler pages deploy dist/public`
  - Dev: `wrangler pages dev --proxy 5173 --compatibility-date=2025-07-28`
- Alternate config: `netlify.toml` exists for legacy/testing; Cloudflare Pages is the source of truth.
- Known deployment notes:
  - Ensure functions are included in build output (`dist/public/functions`) to avoid `/api/*` serving the SPA shell. See `DEPLOYMENT.md` and prior deployment summaries.

## 3) Source Code & Access
- Repository: This workspace (`Cemes/`) is the monorepo root for app, functions, scripts and ops assets.
- Structure (selected):
  - `client/` – UI components and pages
  - `functions/` – API routes and shared backend (`functions/_shared/*`)
  - `scripts/` – operational scripts (e.g., compute opening balances)
  - `analysis-reports/` – CSV, MD output for audits
  - `backups/` and `remote-backup.sql` – DB exports and backups
  - `dist/public/` – deployable bundle
- Credentials & environment:
  - `.env` (local dev only) – do not commit secrets
  - Cloudflare Pages Project → Settings → Environment Variables hold production `POSTGRES_URL`, `GEMINI_API_KEY`, `NODE_ENV`.
  - Access matrix and rotation plan in `docs/Credentials_and_Access_Matrix.md` (this handover).

## 4) Data Management
- Primary database: Neon PostgreSQL (external). Connection via `POSTGRES_URL`.
- Core tables (via `shared/schema` used by `PostgresStorage`):
  - `collections`, `disbursements`, `withdrawals` – daily transaction facts
  - `openingBalances` – branch/entity base balances with `effectiveDate`
  - `dailySnapshotLog` – per-day aggregates and closing balances
  - `loans`, `users`, `agents`, `aiInsights`, `syncTracker`
- Data flow:
  - Live data pulled from CEMES APIs; daily snapshots generated and logged (`logSnapshotRun()`), opening→closing balance chaining handled by `calculateDynamicOpeningBalance()` with snapshot-first, then admin-set OB fallback.
- Backups & Restore SOP:
  1) Backups: 
     - Automated/adhoc SQL dumps stored under repository root (e.g., `remote-backup.sql`, `database-backup-*.sql`).
     - For production, use Neon backup features or scheduled `pg_dump` from CI.
  2) Create backup:
     - `pg_dump --no-owner --format=custom $POSTGRES_URL > cemes_$(date +%F).dump`
  3) Restore to a new database:
     - `pg_restore --no-owner --clean --if-exists --dbname $POSTGRES_URL cemes_YYYY-MM-DD.dump`
  4) Verification:
     - Run `Cemes/test-postgres-storage.js`, `test-snapshot-trigger.js`, and selected `test-cashflow-apis.ts` to validate endpoints and balances.
- Archival:
  - Keep generated CSV/HTML reports in `analysis-reports/` with date suffixes.
  - Store raw/temporary backfill artifacts under `temp_backfill_data/`.
  - Rotate and compress logs in `Cemes/logs/` and clear `server.log` regularly.

## 5) Security & Compliance
- Roles:
  - Investor: read-only access to dashboards, reports, KPIs.
  - Admin: can set opening balances, trigger rebuilds/backfills, manage branches and credentials.
- Authentication & Access:
  - Frontend behind login in production (see client auth and `users` table). Demo credentials must be disabled in prod.
  - Secrets managed in Cloudflare Pages project settings, never in repo.
- Auditability:
  - `dailySnapshotLog` records snapshot runs including opening, totals, net and closing balances per branch/day.
  - `syncTracker` records sync windows per data type.
  - Operational change logs stored in repo MD reports (e.g., `VALIDATION_REPORT.md`, `FIX_*` docs).
- Compliance posture (from `DATA_INTEGRITY_REPORT.md` and roadmaps):
  - Primary source of truth should be internal DB; external APIs used for validation.
  - Implement monitoring and immutable logs for SOX/IFRS-style traceability.

## 6) Known Risks & Operational Notes
- Neon compute quota can cause 500s; upgrade plan or optimize queries in heavy endpoints (see `functions/api/cashflow/historical.ts` and notes in deployment memories).
- Branch identifiers: prefer canonical branch names; avoid numeric IDs that don’t match CEMES semantics.
- On deploys, verify that `/api/*` routes return JSON (not `index.html`). Use `wrangler pages deploy dist/public` from `Cemes/`.

## 7) Runbooks (Quick)
- Build: `npm run build:cloudflare`
- Deploy: `npx wrangler pages deploy dist/public`
- Tail logs: `wrangler tail --format=pretty`
- Trigger manual update (if exposed): `POST /api/trigger-update` or Worker URL per `CLOUDFLARE_CRON_SETUP.md`

## 8) Appendices
- Docs: `DEPLOYMENT.md`, `CLOUDFLARE_CRON_SETUP.md`, `TECHNICAL_IMPROVEMENT_PLAN.md`, `DASHBOARD_DOCUMENTATION.md`
- Key files: `wrangler.toml`, `netlify.toml` (legacy), `functions/_shared/storage.ts`, build scripts in project root.
