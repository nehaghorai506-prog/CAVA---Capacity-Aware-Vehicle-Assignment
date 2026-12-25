# 25 — Deployment and environments

## Purpose

Describe how CAVA is deployed and configured on Vercel, Render, Supabase and Auth0 free tiers, and how to roll back.

## Depends on

Documents 12–14, 17, 22, 24, references R1–R8, R13, R18–R20, R23–R25.

## Main content

### 1. Environments

| Environment | Web | API | Database | Cache | Auth |
| --- | --- | --- | --- | --- | --- |
| Local | `http://localhost:3000` (Next dev or static export preview) | `http://localhost:8787` | Local Postgres container | Local Redis/Valkey container | Auth0 dev SPA `CAVA Web` with localhost callback URLs, or local test JWKS for unit/integration |
| Staging / demo (free) | Vercel Hobby project `cava-web` (production URL `https://<cava-web-host>`, usually `*.vercel.app`) | Render Free Web Service `cava-api` | Supabase Free project | Render Key Value Free `cava-kv` | Auth0 tenant `dev-c2ahg5e8qz7sbd55.jp` with Vercel callback/logout/web-origin URLs |
| Production | Out of scope for pilot | Out of scope | Out of scope | Out of scope | Out of scope |

No separate staging and production paid environments. The demo environment is the staging environment. Use a separate Supabase project if you need isolated testing; Supabase Free allows two active projects (R5), but avoid burning resources. Do not test destructive seed/restore on a project holding the only copy of demo data without a backup.

**Hosting split:** the static Next.js export is on **Vercel**. The Node API and Key Value cache stay on **Render**. Supabase stays the database, and Auth0 stays the identity provider. Do not create a Render static site for the web app and do not add a Next.js server runtime.

### 2. Hosting inventory and free limits

| Service | Plan | Limits used | Source |
| --- | --- | --- | --- |
| Vercel project `cava-web` | Hobby | Serves the static Next.js export from `apps/web/out`; 100 deployments per day, 45-minute build limit per deployment, 100 MB source upload limit for CLI builds, per-project environment variables. Bandwidth/fair-use allowance not verified in this doc. | R23, R24, R25 |
| Render Web Service `cava-api` | Free | 0.1 CPU / 512 MB RAM; sleeps after 15 min without inbound HTTP or new WebSocket messages; wakes in ~1 minute; ephemeral filesystem; 750 instance hours per workspace per month | R1, R4 |
| Render Key Value `cava-kv` | Free | 25 MB, 50 connections, one per workspace, no persistence, internal URL, same region as API | R1, R2, R3 |
| Supabase project | Free | 500 MB DB, 5 GB egress, shared CPU/500 MB RAM, 2 active projects, pauses after a week of low activity | R5, R6 |
| Auth0 tenant | Free | Up to 25,000 MAU, unlimited social connections, 1 custom domain, no credit card | R20 |
| Google OAuth client | Free | OAuth consent screen; testing-mode test users; basic profile/email scopes | R16 |

**One always-on Render free web service uses about 744 hours in a 31-day month, close to the 750-hour allowance (R1).** Only `cava-api` consumes those hours. The frontend is a static export on Vercel, so it adds no Render web service. Check Vercel Hobby fair-use terms for the project type before the demo; if the project is classed as commercial, Hobby may not be allowed.

### 3. Deploy order

```mermaid
flowchart LR
    A[Create Supabase project] --> B[Run migrations + checks]
    B --> C[Create Render Key Value]
    C --> D[Create Render web service API]
    D --> E[Set API env + deploy]
    E --> F[Seed demo data]
    B --> G[Create Auth0 API, SPA, Action, Google]
    F --> H[Create Vercel project web]
    G --> H
    H --> I[Update Auth0 URLs + API CORS to Vercel host]
    I --> J[Smoke tests + demo warm-up]
```

1. **Supabase:** create/choose the project (record region). Keep the Auth0 Third-Party Auth integration enabled with domain `dev-c2ahg5e8qz7sbd55.jp` (already set). Apply migrations from `supabase/migrations` with the operator DB connection. Enable RLS and revoke `anon`/`authenticated` privileges. Verify direct access is denied.
2. **Render Key Value:** create `cava-kv`, plan Free, same region as the API, `maxmemory-policy = allkeys-lru`, persistence off (only option on free). Copy the internal URL for `REDIS_URL`. Do not enable external access.
3. **Render Web Service (API):** create `cava-api` from the repo, runtime Node, root directory repository root. Build command: `corepack enable && pnpm install --frozen-lockfile && pnpm --filter @cava/api build` (adjust package names to match repo). Start command: `node apps/api/dist/server.js`. Health check path: `/api/v1/health/ready` (or live). Set env vars (Section 4). Choose Free plan. Record the real URL `https://<api-host>`; this becomes `AUTH0_AUDIENCE=https://<api-host>/api/v1` (match exactly with Auth0 API identifier). If you change the hostname later, update Auth0 API identifier and all clients together.
4. **Migrations:** run them before deploying the API version that needs them (expand/contract pattern). Do not run migrations automatically from the web process in the pilot; use an operator step or pre-deploy command with the direct DB URL. Free Render web services may restart; migrations must be idempotent via the migration tool.
5. **Seed data:** run `scripts/seed-demo.ts` against the hosted DB from a trusted machine with env set (demo date parameter). It creates CAVA profiles and business data only. Auth0 identities are created separately (Doc 17 Step 4.6) or users sign in with Google.
6. **Auth0:** complete Document 17 (API, SPA, Post-Login Action, Google connection only, optional DB fallback). Add Vercel callback/logout/web-origin URLs after the production hostname is known. Keep `http://localhost:3000` for local development.
7. **Vercel project (web):** import the repository at https://vercel.com/new. Use plan **Hobby**, project name `cava-web`. Root Directory: repository root. Framework preset: **Next.js** (the app uses `output: "export"`). Install Command: `corepack enable && pnpm install --frozen-lockfile`. Build Command: `pnpm --filter @cava/web build`. Output Directory: `apps/web/out`. Do not enable a Node.js server runtime, serverless functions or Vercel Cron for CAVA. Set `NEXT_PUBLIC_*` env vars for Production (and Preview if previews will be tested). Env vars are baked into the static build; changing one requires a new deployment. The first successful production deployment gives the canonical URL `https://<cava-web-host>`; record it. If the project uses a custom domain, add that host to Auth0 and API CORS too.
8. **Routing on Vercel:** Next.js export emits static files for routes (`/dashboard`, `/callback`, `/drive`, etc.). Vercel serves these as clean URLs; verify deep links on refresh. Do not add a rewrite of `/api/*` to Render; the browser calls the API origin directly. Add a fallback to `/index.html` only if a real deep-link 404 appears, and test it after adding.
9. **Headers/CSP:** set security headers in a repository-root `vercel.json` `headers` block (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS). Do not use `_headers`; Vercel does not read it. CSP must allow `self`, the API origin (`https://<api-host>` / `wss://<api-host>`), and the Auth0 domain; no `unsafe-eval` in production. Verify headers with `curl -I https://<cava-web-host>`. If Vercel rejects a header rule, document the working alternative and keep the gap visible.
10. **Post-deploy smoke test:** `/health/live`, `/health/ready`, sign in with Google and fallback, `/me` for each role, seed data visible, suggest, confirm, driver stops, route player, breakdown, re-plan, audit, backup export. Check the browser console for CORS or CSP errors.

### 4. Environment variables

| Variable | Service | Value / example | Secret |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_AUTH0_DOMAIN` | Vercel build | `dev-c2ahg5e8qz7sbd55.jp` | No |
| `NEXT_PUBLIC_AUTH0_CLIENT_ID` | Vercel build | Auth0 SPA client ID | No |
| `NEXT_PUBLIC_AUTH0_AUDIENCE` | Vercel build | same as API `AUTH0_AUDIENCE` | No |
| `NEXT_PUBLIC_API_URL` | Vercel build | `https://<api-host>/api/v1` | No |
| `NEXT_PUBLIC_WS_URL` | Vercel build | `wss://<api-host>/api/v1/ws` | No |
| `AUTH0_DOMAIN` | API | `dev-c2ahg5e8qz7sbd55.jp` | No |
| `AUTH0_ISSUER` | API | exact issuer from OIDC discovery, normally `https://dev-c2ahg5e8qz7sbd55.jp/` | No |
| `AUTH0_AUDIENCE` | API | `https://<api-host>/api/v1` | No |
| `AUTH0_EMAIL_CLAIM` | API | `https://cava.innoventix.app/claims/email` | No |
| `AUTH0_EMAIL_VERIFIED_CLAIM` | API | `https://cava.innoventix.app/claims/email_verified` | No |
| `AUTH0_JWKS_URI` | API local/test only | optional override; unset in deployed | No |
| `DATABASE_URL` | API | Supabase Postgres pooled connection string with TLS (`sslmode=require` or project-required mode) | **Yes** |
| `DATABASE_POOL_MAX` | API | `10` | No |
| `DIRECT_DATABASE_URL` | Operator / migrations only | direct/session connection for migrations/seed/backup, not the web service | **Yes** |
| `REDIS_URL` | API | Render Key Value internal URL (`redis://...`) | **Yes** |
| `CORS_ORIGIN` | API | exact Vercel production origin `https://<cava-web-host>` (local adds `http://localhost:3000`; add a preview origin only if that preview is explicitly tested) | No |
| `PORT` | API | Render sets it automatically; local 8787 | No |
| `LOG_LEVEL` | API | `info` | No |
| `NODE_ENV` | API | `production` | No |
| `GRAPH_DIR` | API | default `data/graphs` in repo | No |
| `DEMO_DATE` | Seed script | e.g. `2026-12-25` | No |

Rules: secrets live in Render env or a local `.env.local` ignored by git. Vercel receives only `NEXT_PUBLIC_*` values; these are public by design. Never prefix a secret with `NEXT_PUBLIC_`. Never commit `.env*` files. Rotate `DATABASE_URL` password if exposed. Auth0 client secret and Management API secrets are not needed in Phase 1; if added later, API-only. Vercel Preview deployments have their own URLs; do not add wildcard callback URLs without checking Auth0's wildcard rules. If preview sign-in is needed, add that exact preview URL to Auth0 and `CORS_ORIGIN`.

### 5. Build and start commands (indicative)

```bash
# Repository root
corepack enable
pnpm install --frozen-lockfile

# API
pnpm --filter @cava/api build
pnpm --filter @cava/api start            # node apps/api/dist/server.js, uses PORT

# Web (static export)
pnpm --filter @cava/web build            # emits apps/web/out
npx serve apps/web/out                   # optional local static preview

# Database operator steps (from trusted machine)
pnpm db:migrate                          # uses DIRECT_DATABASE_URL
pnpm seed:demo -- --date 2026-12-25      # uses DIRECT_DATABASE_URL, idempotent for date
pnpm backup:export -- --out ./backups/   # manual export
```

Package names and scripts are targets for Document 27; adjust to match the actual workspace. Do not run `seed:demo` against a database with real customer data.

### 6. Database connection and migrations

- API connects through Supabase's connection pooler (transaction mode) with `pg`, pool max 10, `statement_timeout` ~5 s for normal queries, idle timeout. Confirm pooler port/host in the Supabase dashboard and record here during Phase 0. If advisory transaction locks or prepared statements behave unexpectedly, test and switch to session mode if needed.
- Migrations use a direct or session connection, run one at a time, forward-only, reviewed in PRs. Include indexes and constraints in the same migration as the column. Never edit an applied migration; add a new one.
- RLS and privilege statements are part of migrations. After applying, run the RLS test (TC-080) against the hosted project.
- Free Supabase has no automatic backups in the plan table (R5 pricing details; confirm in dashboard). The manual export script is the backup.

### 7. Free-tier operations and limits

- **API sleep:** API sleeps after 15 min without inbound HTTP or WS messages and wakes in about a minute (R1). The SPA shows a waking state and retries. A WebSocket page open with heartbeat may keep it awake; do not run a synthetic keep-alive loop from a server just to defeat sleep during normal use. For the demo, open the app a minute early to warm the API.
- **Vercel builds/deployments:** Hobby allows 100 deployments per day; a build may run up to 45 minutes (R23). Keep the build small. Env changes need a new production deployment. Use production deployments for the demo; preview URLs are for build checks unless added to Auth0 and CORS.
- **Vercel bandwidth/fair use:** the exact outbound bandwidth allowance is not verified in R23; check the Vercel dashboard usage panel before the demo. Do not stream large files from the web app; static JS, fonts and the demo graph JSON are small.
- **Render bandwidth/build minutes:** real allowances depend on the workspace plan; not verified. Watch Render billing/included usage before heavy demos. Free outbound bandwidth exhaustion can suspend free services if no payment method is on file (R1).
- **Service-initiated traffic:** Render may suspend a free service that makes uncommonly high outbound traffic (R1). Normal DB/cache traffic is expected; avoid bulk exports through the web service.
- **Key Value restart:** all keys can disappear at any time. CAVA tolerates this (Doc 22).
- **Supabase pause:** projects pause after a week of low activity (R6). Use the project a few times a week before the demo; restore from dashboard if paused.
- **Auth0 Free:** 25,000 MAU and unlimited social connections are far above pilot need (R20). Auth0 tenant domain may be a dev tenant; production would need its own tenant and custom domain, out of scope.
- **Region:** put Render web service and Key Value in the same region for internal networking (R2); choose Supabase region close to users and the API for latency. Vercel serves the static frontend from its edge network; its project region does not affect API-to-DB latency. Record actual regions.

### 8. Rollback and roll-forward

- **Web:** Vercel keeps previous deployments. Roll back by promoting a previous production deployment in the Vercel dashboard, or redeploy the previous commit. Env changes need a rebuild. Do not roll back the domain without updating Auth0 callback URLs if the host changes.
- **API:** redeploy previous commit on Render. Free services may restart at any time; keep the current and previous build healthy.
- **Database:** forward-only. A bad migration gets a new compensating migration; restore from manual export only for data loss and only after stopping the API. No automatic down migration in production.
- **Auth0 config:** changing API identifier or callback URLs can break sign-in; record current values in the team runbook before edits. The Supabase integration must keep the same Auth0 domain.
- **Graph version:** keep old `demo-grid-v1.json` and checksum until all plans using it are superseded; route response includes version so the client can detect mismatch.

### 9. Release checklist

- [ ] CI passes: typecheck, lint, unit, DB, API integration.
- [ ] Manual export saved before deploy if schema/data changes.
- [ ] Migrations applied via operator connection; RLS/privilege test passes.
- [ ] API env updated; `/health/ready` shows Postgres ok, Redis ok/degraded, graph ok.
- [ ] Vercel build uses Production env; production deployment promoted; `vercel.json` security headers present; deep links work.
- [ ] Vercel production origin added to Auth0 callback/logout/web-origin URLs and API `CORS_ORIGIN`.
- [ ] Auth0 checklist in Doc 17 passes (Google only, Action claims, API audience).
- [ ] Smoke test all roles; driver isolation; overload refusal; confirm; breakdown re-plan.
- [ ] Supabase Auth0 Third-Party integration still enabled with the same domain.
- [ ] No secrets in git diff or frontend bundle; CSP header present.
- [ ] Demo dry run completed; backup path recorded.

## Decisions

| ID | Decision |
| --- | --- |
| D-95 | The web frontend is a static Next.js export hosted on Vercel (Hobby); no Next.js server runtime or Vercel Functions. |
| D-81 | One free Render web service (API) plus Render Key Value; the static frontend is on Vercel, not Render. |
| D-82 | Migrations, seed and backup are operator commands, not automatic web processes. |
| D-83 | Auth0 API identifier matches the final API base URL including `/api/v1`. |
| D-84 | Production deployment is out of scope for the pilot; free tiers are for demo/staging only. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-76 | Render service names and regions are illustrative until the team creates them. |
| A-77 | Supabase pooler supports the transaction patterns used (advisory xact locks, deferred triggers). |
| A-78 | Vercel applies `vercel.json` headers to the static export as expected; verify with `curl -I` after the first deploy. |
| A-87 | The team's Vercel Hobby use fits Vercel's plan terms for a non-commercial pilot; verify in the Vercel dashboard. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-86 | Which Render and Supabase regions will the team choose? | Closest to users; same Render region for API and KV. |
| OQ-87 | Will the team use a Render Blueprint (`render.yaml`) or dashboard-only setup for the API and Key Value? | Blueprint for API + KV only; secrets in Render dashboard. Vercel is always configured in its own dashboard/`vercel.json`. |
| OQ-88 | Who holds the Supabase owner account and backup files? | Team lead; shared securely. |
| OQ-99 | Which Vercel production hostname (default `*.vercel.app` or custom domain) will be used in Auth0 callback URLs and API `CORS_ORIGIN`? | Default production `*.vercel.app` URL unless a domain is added. |

## Done checklist

- [x] Environment matrix and deploy order are explicit.
- [x] Current free-tier limits are cited and turned into actions.
- [x] Frontend hosting is Vercel; Render runs only API and Key Value.
- [x] Auth0 setup dependencies point to Document 17.
- [x] Secrets and public env vars are separated.
- [x] Rollback and release checklist are defined.
