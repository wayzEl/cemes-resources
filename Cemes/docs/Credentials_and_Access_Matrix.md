# Credentials & Access Matrix

Fill in the blanks and store this document in a private location. Do not commit secrets to the repository.

## 1) Roles
- Investor (read-only dashboards)
- Admin (configure opening balances, run backfills/snapshots, manage deployments)

## 2) Systems & Access

| System | Purpose | Environment | Access | Owners | Notes |
|-------|---------|-------------|--------|--------|-------|
| Cloudflare Pages (Project: cemes) | Hosting frontend + Functions | Production/Preview | Admin: [NAME/EMAIL], Viewer: [NAME/EMAIL] | Platform Admins | Env vars set here (see below) |
| Cloudflare Workers (Cron Worker) | Scheduled updates | Production | Admin: [NAME/EMAIL] | Platform Admins | See `CLOUDFLARE_CRON_SETUP.md` |
| Neon PostgreSQL | Primary DB | Production/Staging | Admin: [NAME/EMAIL], Read-only: [NAME/EMAIL] | Data Platform | Monitor compute quota |
| GitHub/Git Provider | Source code | Main/Dev | Maintainer: [NAME/EMAIL] | Eng Lead | PR reviews required for prod |
| CEMES Portal APIs | External data source | Prod | API access via IP/keys | Ops | Endpoint: `/api/Cemes/...` |
| CEMES Monitor APIs | Communications dashboard | Prod | Public (no auth) | Ops | Base: `https://monitor.cemesportal.com/api/v1/dashboard` |

## 3) Secrets & Configuration

Location of production secrets:
- Cloudflare Pages → Project → Settings → Environment Variables
  - `POSTGRES_URL`: Neon PostgreSQL connection string
  - `NODE_ENV`: `production`
  - `GEMINI_API_KEY`: if AI features are enabled

Local development:
- `.env` file (never commit). Use sample:
```
POSTGRES_URL=postgresql://<user>:<pass>@<host>/<db>?sslmode=require
NODE_ENV=development
```

Rotation policy:
- Rotate DB credentials every 90 days or upon staff changes.
- Rotate API keys on suspected exposure.
- Restrict access by least privilege (read-only for Investor use cases).

## 4) Endpoints & Sensitive Routes
- Backend APIs hosted under Cloudflare Pages Functions at `/api/*`.
- Critical endpoints to validate post-deploy:
  - `/api/cashflow/live-kpis` (should return JSON with `dataSource` info)
  - `/api/cashflow/rolling-balance?branch=<BRANCH_NAME>` (ensure branch by name, e.g. `TALA`)
  - Any admin-only mutation routes (opening balances set/update)

## 5) External Integrations Reference
- RO Revenue (Executive dashboard):
  - `https://api.cemesportal.com/api/Cemes/GetFRANCHISEMonthToDateIncomePerBranchRO?BranchId=<ENTITY_UNIT>`
  - Used to compute month-to-date RO performance. Confirm correct `BranchId` mapping.
- Collections/Disbursements/Withdrawals:
  - Called within `functions/_shared/storage.ts` (`getExternalTransactionTotals()`) via `https://mybranch.cemesportal.com/api/cemes/...` endpoints.

## 6) Operational Contacts
- Engineering Lead: [NAME, EMAIL]
- On-call (Primary): [NAME, EMAIL, PHONE]
- On-call (Secondary): [NAME, EMAIL, PHONE]
- Data/DB Owner: [NAME, EMAIL]
- Product/Investor Relations: [NAME, EMAIL]

## 7) Access Grant/Revocation SOP
- Request access via ticket with role justification.
- Approvals: Eng Lead + Data Owner.
- Provisioning steps:
  - Cloudflare: add user to project with least privilege.
  - Neon: create role/user; assign read-only unless admin needed.
  - Repo: add to appropriate team; enforce 2FA.
- Revocation within 24 hours of offboarding; rotate affected credentials.
