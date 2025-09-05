# Support & Maintenance Plan

## 1) Objectives
- Ensure the Franchise Portal (frontend + API) is reliable, secure, and performant.
- Maintain data integrity for cashflow, snapshots, and opening balances.
- Provide clear SLAs and on-call/incident processes.

## 2) Scope
- Cloudflare Pages Functions APIs under `Cemes/functions/`
- Frontend React app under `Cemes/client/`
- Neon PostgreSQL database (primary data store)
- Scheduled updates via Cloudflare Cron Worker (see `CLOUDFLARE_CRON_SETUP.md`)

## 3) Service Levels (SLA targets)
- Availability (API + UI): 99.5% monthly
- Incident response time:
  - Critical (P1) – 15 minutes acknowledgement, 2 hours mitigation
  - High (P2) – 1 hour acknowledgement, 6 hours mitigation
  - Medium (P3) – 4 hours acknowledgement, 2 business days mitigation
  - Low (P4) – Next sprint
- Data currency:
  - Live KPIs: ≤ 60 seconds to reflect new data (subject to source API latency)
  - Daily snapshots: available by 01:00 UTC next day

## 4) Monitoring & Observability
- Cloudflare Workers logs: `wrangler tail --format=pretty`
- API health checks: set synthetic checks to `/api/cashflow/live-kpis` and `/api/cashflow/rolling-balance?branch=TALA` (or known branch)
- Error budget & alerts:
  - Trigger alerts on 5xx rate > 1% over 5 minutes
  - Trigger alerts on P95 latency > 2s over 5 minutes
- Database:
  - Monitor Neon compute time quota; alert when ≥ 80% of limit (ref: past quota exhaustion incidents)

## 5) Routine Operations
- Daily
  - Review Cloudflare logs for errors/timeouts
  - Verify snapshot success in `dailySnapshotLog` via quick query or API-based report
- Weekly
  - Validate opening balances vs finance anchors (spot checks)
  - Export and archive `analysis-reports/*` updates with date suffix
- Monthly
  - Rotate API keys and DB credentials per policy
  - Review performance and optimize heavy queries (historical endpoints)

## 6) Incident Response
- Detection
  - Alerts from health checks / Cloudflare / Neon
  - User reports via support channel
- Initial triage
  - Confirm if `/api/*` returns JSON or SPA shell (common deploy misconfig)
  - Check Neon status and quotas
  - Reproduce with `Cemes/test-cashflow-apis.ts` or `test-dashboard-apis.ts`
- Mitigation playbooks
  - Functions not active: redeploy from `Cemes/` using `npm run build:cloudflare` then `npx wrangler pages deploy dist/public`
  - Neon quota exceeded: temporarily scale plan; reduce query load; disable heavy historical queries; pre-aggregate if needed
  - Branch mapping issues: confirm branch name vs numeric ID; prefer names (e.g., `TALA` instead of `39`)
- Communication
  - P1/P2: post incident channel updates every 30–60 minutes
  - Publish postmortem with timeline, root cause, and prevention actions

## 7) Change Management
- Versioning: tag releases per deployment
- Pre-deploy checklist
  - Secrets present in Cloudflare env: `POSTGRES_URL`, `NODE_ENV`, `GEMINI_API_KEY` (if used)
  - Build artifacts include `dist/public/functions`
  - Smoke test locally: `wrangler pages dev --proxy 5173`
- Post-deploy validation
  - Hit `/api/cashflow/live-kpis` and `/api/cashflow/rolling-balance` for known-good branch
  - Verify UI routes don’t 404

## 8) Data Management SOPs
- Backups
  - Nightly Neon backup (platform default) + optional `pg_dump` to secure storage
  - Keep rolling 7 daily, 4 weekly, 3 monthly backups
- Restore
  - Provision staging DB
  - `pg_restore` dump into staging, run validation scripts
  - Swap connection string upon sign-off
- Archival
  - Keep `analysis-reports/` and `temp_backfill_data/` under retention schedule (e.g., 12 months)

## 9) Security & Access
- Roles
  - Investor: read-only dashboards
  - Admin: can set opening balances and run maintenance
- Secret management
  - Cloudflare Pages project settings for production secrets
  - No secrets in repo; `.env` only for local dev
- Audit
  - Use `dailySnapshotLog`, `syncTracker`, and git-based change logs for traceability

## 10) Appendices
- Runbooks
  - Build: `npm run build:cloudflare`
  - Deploy: `npx wrangler pages deploy dist/public`
  - Tail logs: `wrangler tail --format=pretty`
- References
  - `wrangler.toml`, `DEPLOYMENT.md`, `CLOUDFLARE_CRON_SETUP.md`, `functions/_shared/storage.ts`
