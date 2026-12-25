# 26 — Logging and operations

## Purpose

Define how the team notices and fixes problems in the demo and staging environment.

## Depends on

Documents 22–25.

## Main content

### 1. Operating model

The pilot runs on free tiers with no paid monitoring or on-call rotation. Operations are:

- **Structured logs** from the API to stdout, visible in Render Logs.
- **Health endpoints** for quick checks.
- **Vendor dashboards** for Render, Supabase and Auth0.
- **Manual runbooks** before and during demos.
- **A small operator checklist** for each session.

No uptime SLA is promised. Render free API and Key Value instances may restart and sleep (R1); Vercel serves the static frontend without an uptime SLA; Supabase free projects may pause after low activity (R6).

### 2. Log format

One JSON object per line, stdout/stderr, using Pino. Example request log:

```json
{
  "level": "info",
  "time": "2026-12-25T04:31:02.114Z",
  "service": "cava-api",
  "version": "0.1.0",
  "requestId": "6f1c...",
  "event": "http_request",
  "method": "POST",
  "route": "/api/v1/plans/:planId/confirm",
  "status": 200,
  "durationMs": 184,
  "profileId": "uuid-of-coordinator",
  "role": "coordinator",
  "planId": "uuid",
  "serviceDate": "2026-12-25"
}
```

Required fields: `time`, `level`, `event`, `requestId` when in a request, `durationMs` for timed operations, `outcome` (`ok`, `refused`, `failed`). Allowed identifiers: profile UUID, role, entity UUIDs, service date, order code, numeric counts, error code, graph/plan version. Never: names, emails, phone numbers, addresses, tokens, auth headers, query strings that may contain search text, secrets, full request bodies.

### 3. Key events

| Event | Level | When | Fields |
| --- | --- | --- | --- |
| `server_started` | info | API boot | port, version, graphVersion, redisConfigured |
| `http_request` | info | Each completed request | requestId, method, route template, status, durationMs, profileId, role |
| `request_failed` | error | Unhandled error | requestId, code, internal message (redacted stack only in logs, never response) |
| `auth_refused` | warn | Token/profile failure | reason code, requestId (not token) |
| `profile_linked` | info | First Auth0 sign-in link | profileId, auth0SubHash? — use profileId + `linked: true`; no email |
| `plan_suggested` | info | GA run completed | jobId, planId, serviceDate, seed, servedCount, unassignedCount, stoppedBy, durationMs, distanceBasis |
| `plan_confirmed` | info | Confirm commit | planId, serviceDate, versionNo, profileId, replacesPlanId, servedCount |
| `plan_stale` | warn | Confirm/move refused for stale input | planId, reason |
| `capacity_refused` | info | Move refused | planId, vehicleId, orderId, excessKg — no customer data |
| `vehicle_breakdown_reported` | warn | Incident created | incidentId, vehicleId, releasedCount, profileId |
| `vehicle_repaired` | info | Incident resolved | incidentId, vehicleId, profileId |
| `order_delivered` | info | Delivery marked | orderId, orderCode, vehicleId, profileId |
| `ws_connected` | info | Auth frame succeeded | connectionId, role, room (`workspace` or `driver:<vehicleId>`), profileId |
| `ws_closed` | info | Socket close | connectionId, code, reason |
| `ws_publish_failed` | warn | Event send failed after commit | eventId, type, roomCount |
| `cache_unavailable` | warn | Redis error (rate-limited log) | operation, code |
| `rate_limit_degraded` | warn | In-process fallback active | scope |
| `rate_limited` | info | 429 returned | scope, retryAfter |
| `backup_exported` | info | Operator export | table counts only, no rows |
| `startup_sweep` | info | Stale planning jobs marked failed | count |

Do not log driver stop payloads, customer names, addresses, token claims or request bodies.

### 4. Health endpoints

| Endpoint | Purpose | Checks | Response |
| --- | --- | --- | --- |
| `GET /api/v1/health/live` | Is the process alive? | None | 200 `{ status: "ok", service, version, time }` |
| `GET /api/v1/health/ready` | Can it serve? | Postgres `SELECT 1` (1 s timeout); Redis `PING` (500 ms, non-fatal); graph file loaded/valid | 200 if Postgres ok (`status: ok` if all ok, `degraded` if Redis or graph not needed? Graph missing in Phase 2 should make routes unavailable; mark `graph: "fail"` and status `degraded`, still 200 for non-route use; 503 only if Postgres fails) |

Readiness response example:

```json
{ "status": "degraded", "checks": { "postgres": "ok", "redis": "degraded", "graph": "ok" }, "time": "2026-12-25T04:31:02Z" }
```

Never return connection strings, SQL errors, env values or stack traces. Health endpoints are public but reveal only service status.

### 5. Where to look

| Problem area | Where | What to check |
| --- | --- | --- |
| API errors, crashes, slow requests | Render → `cava-api` → Logs | `request_failed`, `http_request` duration and status, `server_started` (restarts), cold start |
| API resource limits | Render service metrics / events | Restarts, memory, CPU, instance hours |
| Key Value health | Render → `cava-kv` → Metrics / Logs | Active connections, memory, restarts/evictions |
| Frontend deploy/build | Vercel → project `cava-web` → Deployments / Build Logs | Build command, env `NEXT_PUBLIC_*` baked at build, output `apps/web/out`, domain and header check |
| Database size/usage | Supabase Dashboard → Reports/Database | DB size under 100 MB target; active connections; query performance |
| Free project pausing | Supabase Dashboard / account email | Project active before demo (R6) |
| Sign-in failures | Auth0 Dashboard → Monitoring → Logs | Failed login, callback mismatch, Action errors, Google connection |
| Google consent | Google Cloud Console | OAuth client redirect URIs, test users, consent screen state |
| Supabase third-party auth | Supabase Authentication → Third-Party Auth | Auth0 integration still enabled with `dev-c2ahg5e8qz7sbd55.jp` |

Render log retention, Render bandwidth allowances and Supabase Free backup details were not confirmed from the pages checked (R1). Do not promise a retention period; save what you need for the demo from the dashboard before it rolls over.

### 6. Runbooks

#### R-01 Service returns a Render loading page or times out on first request

1. Expect a cold start of about one minute after 15 idle minutes (R1).
2. Wait and retry once; check Render Events/Logs for a restart.
3. The UI shows "Waking the server"; do not ask the user to refresh repeatedly.
4. If the API is up but requests fail, call `/health/live` and `/health/ready`.
5. If instance hours are exhausted (suspended until next month), stop; use a new workspace/free service only if the team decides, and record the change. Do not upgrade plan without approval.

#### R-02 API 503 from Postgres

1. Call `/health/ready`; check `postgres`.
2. Open Supabase Dashboard: project paused? restoring? connection limits?
3. If paused, restore project (owner). If connection limit, check for stuck connections/restarts.
4. Check Render logs for `DATABASE_URL` errors, TLS or pool exhaustion. No credentials in logs.
5. After recovery, retry a read, then a confirm with reload-first behaviour.

#### R-03 Redis unavailable or flushed

1. `/health/ready` shows `redis: degraded`; API should keep working.
2. Check Render Key Value events/restarts and API logs for `cache_unavailable`.
3. No data restore is needed; caches rebuild. If rate limiting falls back, expect `rate_limit_degraded`.
4. If Redis errors flood logs, verify the 30 s warning throttle; consider pointing `REDIS_URL` to nothing only as a deliberate temporary config change? Not needed; `ioredis` retries.

#### R-04 Planning too slow or times out

1. Check `plan_suggested` logs: `durationMs`, `stoppedBy`, order count, vehicle count.
2. If many runs hit `time_budget` or `PLANNING_TIMEOUT`, reduce planning input caps (hard limit 40/8) in config and docs, or move to a paid instance.
3. Never remove the 4 s cap silently. The greedy baseline still gives a safe plan even if generations are few.
4. If the API restarts mid-run, startup sweep marks the job failed; ask user to retry.

#### R-05 Driver cannot see stops

1. Check `/me` for role and linked vehicle in User management.
2. Confirm the driver's email matched the pre-provisioned profile and `auth0_sub` is linked. If Auth0 works but `/me` returns 403, add/fix the CAVA profile (admin) or resolve link conflict (operator SQL).
3. Confirm the service date and that a plan is `confirmed` for today.
4. Check WS logs for `ws_connected` room `driver:<vehicleId>`; old socket should close on relink.
5. If the plan is still draft, drivers correctly see none.

#### R-06 Sign-in fails at Auth0 or callback

1. Auth0 Monitoring → Logs: look for callback URL mismatch, invalid connection, Action error, token exchange error.
2. Compare Auth0 SPA callback/logout/web-origin values with the deployed host.
3. Check Google connection is enabled for `CAVA Web`; Google OAuth redirect URI is `https://dev-c2ahg5e8qz7sbd55.jp/login/callback`.
4. Check the Post-Login Action is deployed and in Login flow.
5. If the API returns 401, compare `iss`/`aud` in the access token with API env and OIDC discovery. Never paste real tokens into public sites.

#### R-07 Two confirmations conflict or plan is stale

1. This is expected safe behaviour, not a crash.
2. Ask the second coordinator to reload; the active plan is visible on Dashboard/Allocation.
3. If input changed (order/vehicle edit), discard and re-suggest; do not try to force confirm.

#### R-08 Database size approaching 100 MB

1. Run `scripts/check-db-size.ts` or SQL size query.
2. Identify large tables (`planning_jobs`, `audit_events`, old `superseded`/`abandoned` plans). Export backup first.
3. For demo, reset seed on a new service date or clean test data per retention decision, never delete active business rows ad hoc.
4. Supabase quota is 500 MB (R5); the 100 MB target leaves headroom.

### 7. Operator checklists

**Before a demo (T-30 minutes):**
- [ ] Open the app and Dashboard to wake the API; confirm `/health/ready`.
- [ ] Auth0: Google test accounts ready; CAVA profiles active and linked or ready for first link; Supabase integration still enabled; only Google social connection on.
- [ ] Seed date correct; 3 vehicles available; 6 pending orders in fresh state (no leftover draft/confirmed plan from rehearsal).
- [ ] Save a manual backup/export if the current state matters.
- [ ] Check Render instance hours, Supabase project not paused, Key Value running.
- [ ] Confirm backup of previous demo data not left on screen.
- [ ] Close extra tabs to avoid a second coordinator session editing.

**During demo:**
- [ ] If the server sleeps, show the waking state honestly; do not claim instant response.
- [ ] If GA returns a different valid plan than Doc 28's sample, use the returned plan or manually move as scripted; never fake numbers.
- [ ] Watch the Live/Reconnecting badge; do not hide a reconnect.

**After demo:**
- [ ] Export backup if data is needed.
- [ ] Reset demo data for the next run (or use a new date).
- [ ] Record any failures with request IDs in the team log.
- [ ] Sign out test accounts on shared devices; clear demo browser profiles.

### 8. What "noticed" means without paid alerts

- Render sends email for some platform events; team should monitor the account inbox.
- Auth0 Monitoring logs are checked before demos.
- Supabase pause warning emails go to project owner (R6); check.
- For continuous real use, add uptime monitoring and log drains (some are paid/limited). Not part of the pilot.

## Decisions

| ID | Decision |
| --- | --- |
| D-85 | Logs are JSON to stdout; no separate log database in the pilot. |
| D-86 | Readiness treats Postgres as critical and Redis/graph as degradations where appropriate. |
| D-87 | Demo failures are recorded with request IDs, not hidden. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-79 | Render's log viewer is enough to debug pilot issues; retention is unverified. |
| A-80 | The team checks the account inboxes for Render, Supabase and Auth0 notices. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-89 | Should the team add a free external uptime ping? | No third-party dependency for pilot; manual warm-up only. |
| OQ-90 | Where should demo incident notes be stored? | Team project log/spreadsheet, not in this repo. |
| OQ-91 | Who owns Supabase and Render billing/account access? | Team lead (OQ-88). |

## Done checklist

- [x] Log schema, events and redaction are defined.
- [x] Health semantics and vendor dashboards are mapped.
- [x] Runbooks cover cold start, DB, Redis, planning, driver, Auth0 and stale confirm.
- [x] Pre/during/post-demo checklists exist.
- [x] Gaps in paid monitoring are stated, not hidden.
