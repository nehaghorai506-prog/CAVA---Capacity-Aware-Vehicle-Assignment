# 24 — Test strategy

## Purpose

Define what is tested, at which level, with which tools, and how each requirement is proven.

## Depends on

Documents 05–23.

## Main content

### 1. What "done" means

- Every FR and NFR maps to at least one user story and one test case (see [traceability.md](traceability.md)).
- Every business rule maps to at least one test.
- A test case is "planned" until it runs and records a result. No test result is claimed in this package.
- Tests run without paid services. Tests use fictional data, never real customer records.

### 2. Test levels and tools

| Level | Scope | Tools | Runs |
| --- | --- | --- | --- |
| Unit | Pure domain functions, GA, greedy, Dijkstra, graph validation, fingerprint, Zod schemas | Vitest; fast-check for properties | Every commit / PR |
| Database | Migrations on empty DB; constraints, partial unique indexes, deferred load trigger, RLS/privilege state | Vitest + `pg` against local Postgres (Docker) or CI service container | Every PR |
| API integration | Fastify routes with real Postgres and Redis containers; local test JWKS signing tokens with the same `jose` verification code | Vitest + Fastify `inject`; local JWKS server/fixture | Every PR |
| End-to-end | Browser flows against a built frontend + API + DB | Playwright; Auth0 test tenant with database test users; axe-core for accessibility | Nightly / pre-demo, and before each phase exit |
| Manual / UAT | Google button, Auth0 linking, visual review, three-coordinator evaluation | Checklist; test script; three participants if available | Phase exits; planned evaluation |
| Soak / free-tier check | Cold start, 15-minute sleep, long WebSocket with heartbeat, Redis restart, Render instance memory/CPU | Deployed staging environment; Render logs; manual timing | Before demo |

CI provider: GitHub Actions (free for public repos; private minutes depend on account — not verified here). Service containers: `postgres:16` (or the major version matching Supabase; verify) and `redis:7` (or Valkey). Supabase-specific behaviour such as the pooler and Third-Party Auth is verified in the deployed staging project, not assumed from local Postgres.

Auth0 in tests:
- Unit/integration tests sign short-lived RS256 test tokens with a local key. The API accepts `AUTH0_JWKS_URI`/test issuer overrides only in test config; production config uses the tenant's OIDC discovery. The same verification function runs in both.
- Real Auth0 is tested in staging: Google sign-in is a manual step; email/password database test users can be automated in Playwright if the team enables the fallback connection. If not enabled, E2E login is a manual setup step and the test is marked blocked, not passed.
- The Supabase Third-Party Auth link is tested in staging with an ID token from Auth0; expected result is "token recognised as authenticated, table access denied" (Doc 17). Do not grant tables to make this test "pass" differently.

### 3. Test data

- Seed from Doc 28: 5 CAVA profiles (1 admin, 1 coordinator, 3 drivers), 3 vehicles, 6 orders, 9×9 graph.
- Deterministic IDs and dates from `scripts/seed-demo.ts`; each test creates its own isolated service date or schema/database to avoid cross-test collisions.
- Auth0 subjects in test fixtures: `google-oauth2|test-coordinator` etc.; never real Google IDs.
- Customer names and addresses are fictional ("Sharma Stores", "221 Lake Road, Demo Nagar").
- Property tests generate random weights, capacities, coordinates on the grid, and ensure at least one feasible/infeasible mix.

### 4. Test case catalogue

| TC | Test | Level | Covers | Story |
| --- | --- | --- | --- | --- |
| TC-001 | Valid Auth0 sign-in for a pre-provisioned active profile lands on role home; invalid login shows generic error; first verified sign-in binds `auth0_sub`; unknown email reaches "Access not set up" | E2E + integration | FR-001, BR-025 | US-001 |
| TC-002 | Missing, malformed, wrong-issuer, wrong-audience, wrong-alg, expired, or bad-signature tokens return 401 and safe error codes | Integration | FR-001, NFR-009 | US-001, US-024 |
| TC-003 | Sign-out ends the CAVA socket; a signed-out token cannot be refreshed and API calls with no token fail | Integration + E2E | FR-002, NFR-009 | US-001 |
| TC-004 | Admin creates a coordinator/driver; duplicate email refused; disable blocks next request; role change applies next request; last active admin protected; identity link conflict handling | Integration + E2E | FR-003, FR-005, BR-025 | US-002 | 
| TC-005 | Coordinator and driver are refused on all admin endpoints (403) | Integration | FR-003, NFR-008 | US-024 |
| TC-006 | Link driver to vehicle; second vehicle refused; non-driver refused; unlink; relink triggers EVT-012 and old socket close; first-login email mismatch/conflict refused | Integration | FR-004, NFR-008, BR-022, BR-025 | US-003 |
| TC-007 | Driver API-050 and WS receive only own linked vehicle and own stops; another vehicle's IDs are absent | Integration + E2E | FR-050, FR-070, NFR-008 | US-016 |
| TC-008 | Driver cannot mark another vehicle's order or a pending order delivered (404/409); coordinator can mark any assigned order | Integration | FR-051, NFR-008 | US-024 |
| TC-010 | Add/edit/deactivate vehicle; inactive cleared driver link; inactive and breakdown vehicles excluded from suggestion; capacity below confirmed load refused | Integration | FR-010, FR-011, FR-013 | US-004 |
| TC-011 | Field-level validation for vehicle and order inputs (blank, out-of-range, non-integer, bad enum) returns 422 and stores nothing | Unit + integration | FR-012, FR-022, BR-001, BR-014 | US-004, US-005 |
| TC-012 | Duplicate vehicle name/registration and invalid registration format refused | Integration | FR-012 | US-004 |
| TC-013 | Add order with and without time window; default status pending; service date defaults correctly in Asia/Kolkata | Integration | FR-020, FR-024, BR-016 | US-005 |
| TC-014 | Reject zero/negative/non-integer weight, coordinate out of range, one-ended window, end ≤ start; coordinate bounds | Unit + integration | FR-022, BR-003, BR-014 | US-005 |
| TC-015 | Pending order can be edited/deleted; assigned and delivered return 409 and stay unchanged | Integration | FR-021, BR-007 | US-006 |
| TC-016 | Order list filters by date/status/search and paginates with cursor; no duplicates across pages | Integration | FR-023 | US-007 |
| TC-017 | Window is stored and returned; stop sequence outside window produces a warning, not rejection/reorder | Unit + integration | FR-024, BR-017 | US-005 |
| TC-020 | Demo dataset suggestion returns a valid plan, serves all 6 orders within capacities, has required fields and is a draft; existing open draft is abandoned | Unit + integration | FR-030, FR-031, NFR-007, BR-018 | US-008 |
| TC-021 | Order heavier than every eligible vehicle is unassigned with `ORDER_TOO_HEAVY` | Unit + integration | FR-032, BR-010 | US-009 |
| TC-022 | Total capacity shortfall serves the maximum feasible number found, lists remaining with reasons, never overloads; one-order-short case | Unit + integration | FR-032, BR-010 | US-009 |
| TC-023 | Property test: 500 random inputs — every returned vehicle load ≤ capacity; every order in stops or unassigned exactly once | Unit (fast-check) | FR-031, NFR-007 | US-008 |
| TC-024 | On fixed cases GA is never worse than seeded greedy baseline; baseline present in initial population; repeated runs with same seed equal | Unit | FR-036, FR-037 | US-014 |
| TC-025 | Same seed + inputs give identical plan for runs stopped by generations/stall; `stopped_by` recorded | Unit | FR-037 | US-008 |
| TC-026 | 41 orders or 9 eligible vehicles returns 422 `PLAN_LIMIT_EXCEEDED` before GA | Integration | FR-037, NFR-002 | US-008 |
| TC-027 | All orders too heavy yields empty-draft vehicles and all orders unassigned, not an error unless no vehicles/orders | Unit + integration | FR-032, BR-010 | US-009 |
| TC-028 | Manual move within capacity and reorder update stops, sequence, loads and version | Integration | FR-033 | US-010 |
| TC-029 | Manual move over capacity returns 422 `CAPACITY_EXCEEDED` with exact excess and no state change; to inactive/broken refused | Integration | FR-033, BR-002, NFR-007 | US-010 |
| TC-030 | Discard draft marks abandoned; previous confirmed plan stays active; no order assignment changes | Integration | FR-038, BR-018 | US-012 |
| TC-031 | Confirm valid initial draft commits plan, orders, loads, audit atomically; response and DB agree | Integration + E2E | FR-034, BR-004, BR-011–BR-013, NFR-003 | US-011 |
| TC-032 | Tampered/stale overloaded draft and direct DB-trigger violation cannot confirm; database check rejects | Integration + DB | FR-034, BR-002, NFR-007 | US-011 |
| TC-033 | Concurrent confirms: one 200, one 409; one confirmed plan; duplicate confirm safe/409; version conflict | Integration | FR-034, BR-011, BR-012, NFR-019 | US-011 |
| TC-034 | Draft containing vehicle now inactive/breakdown cannot confirm; no partial change | Integration | FR-034, BR-009 | US-011 |
| TC-035 | Re-plan includes pending and unaffected undelivered orders, excludes delivered and broken/inactive vehicle; old plan superseded only on confirm; orders assigned only then | Integration + E2E | FR-035, BR-012 | US-013 |
| TC-036 | Stale draft after order/vehicle edit or old version returns 409 `PLAN_STALE`/`VERSION_CONFLICT`; nothing changes | Integration | FR-034, NFR-019, BR-020 | US-025 |
| TC-037 | Compare response equals independent recomputation of greedy and GA metrics; distance basis and graph version shown | Unit + integration | FR-036 | US-014 |
| TC-038 | Suggest on demo dataset completes within 5 s warm on local constrained run; repeated times logged; failure reported honestly | Performance | FR-030, NFR-002 | US-008 |
| TC-040 | Dijkstra known shortest path and distance on hand-built grid and demo graph; matches reference | Unit | FR-040, NFR-004 | US-015 |
| TC-041 | Trace settlement order valid, distances non-decreasing, predecessor chain reaches target, no duplicate settlement; path concatenation correct | Unit + integration | FR-041, NFR-004 | US-015 |
| TC-042 | Unreachable stop / over-limit snap returns 200 partial or 422 with no fake path; API and map show warning | Unit + integration + E2E | FR-043 | US-015 |
| TC-043 | Route starts/ends at depot, stops in sequence, totals equal legs, `simulated:true`, label text present in API and UI | Unit + integration + E2E | FR-042, BR-021 | US-015 |
| TC-044 | With reduced motion, route view shows full static path and Play makes no incremental animation; status text present | E2E | FR-041, NFR-011 | US-015 |
| TC-050 | Mark delivered on own assigned order succeeds; repeat returns original time and no second audit; audit row exists | Integration | FR-051, BR-019 | US-017 |
| TC-051 | Breakdown sets vehicle breakdown, releases only undelivered assigned orders, keeps delivered and other vehicles, opens incident, audit | Integration | FR-052, FR-060, BR-008 | US-018 |
| TC-052 | Driver breakdown for another vehicle → 404; coordinator can report for any vehicle; inactive vehicle refused | Integration | FR-052, NFR-008 | US-018 |
| TC-053 | Repair resolves incident, vehicle available; no auto-assignment; driver gets 403; repeat repair 409 | Integration | FR-061 | US-019 |
| TC-054 | Breakdown + re-plan on demo: Van B excluded, O2 delivered excluded, O6 retained on Auto C, O3 added to Auto C (150 kg), O1 unassigned with reason; live assignments change only on confirm | Unit + integration + E2E | FR-035, FR-032 | US-013 |
| TC-060 | WS requires auth frame; bad/expired token closes 4401; no frame 4408; driver cannot join workspace; driver receives only own-room events; unknown origin rejected | Integration | FR-070, NFR-008, NFR-009 | US-020 |
| TC-061 | Delivery event reaches coordinator and owning driver within 2 s; other driver receives nothing | Integration + E2E | FR-070, NFR-005 | US-020 |
| TC-062 | Drop socket, reconnect, refetch snapshot: no stale delivered state, no duplicates; events during gap reflected by snapshot | E2E | FR-071 | US-021 |
| TC-063 | Flush Redis mid-day; allocation reloads draft from DB, move/confirm/delivery still work; rate limiter degrades gracefully with warning | Integration + E2E | NFR-006, NFR-020, BR-015 | US-021 |
| TC-070 | Dashboard counts/loads match DB queries for seeded day, after confirm, after delivery, after breakdown | Integration | FR-080 | US-022 |
| TC-071 | Dashboard alerts list open breakdown, draft unassigned, missing-window advisory; none for normal day | Integration | FR-081 | US-022 |
| TC-072 | Next-action rules in order for no vehicle, no orders, open breakdown with pending work, open draft, pending no plan, pending with plan, no action; after full-delivery breakdown shows repair action (D-77) | Unit + integration | FR-082 | US-022 |
| TC-073 | Audit rows for create/role/disable/link, vehicle/order change, suggest, discard, confirm, delivery, breakdown, repair; admin-only read; no update/delete route | Integration | FR-090, BR-023 | US-023 |
| TC-074 | Error envelope shape, request ID echoes, logs contain no tokens/emails/names/addresses; 500 hides stack | Integration + log inspection | NFR-009, NFR-010, NFR-014 | US-026 |
| TC-080 | Direct Supabase Data API call with Auth0 ID token is recognised/denied without table access; anon has none; RLS enabled and privileges revoked in migration tests | Integration (staging) + DB | NFR-008, NFR-009, BR-024 | US-024 |
| TC-081 | Cross-user IDOR attempts on orders, routes, incidents, users refused (404/403) | Integration | NFR-008 | US-024 |
| TC-082 | SQL injection strings treated as data; oversized JSON rejected 413; unknown origin blocked by CORS; CSP present in deployed headers | Integration + deployment check | NFR-009 | US-024 |
| TC-083 | Suggest >5/min/user and writes >120/min/user return 429 with Retry-After; Redis-down fallback still limits | Integration | NFR-018 | US-024 |
| TC-084 | Keyboard-only pass through sign-in, dashboard, allocation, driver delivery; axe-core reports no critical/serious issues on main screens | E2E + manual | NFR-011 | US-022 |
| TC-085 | 360 px driver view and 1280 px dispatch show no horizontal scroll; WebGL-disabled map shows fallback leg table/SVG | E2E + manual | NFR-012, NFR-013 | US-016 |
| TC-090 | `/health/live` 200; `/health/ready` 200 with Postgres ok, Redis degraded/ok; Postgres fail → 503; pilot DB size under 100 MB target via query | Integration + manual | FR-091, NFR-014, NFR-021 | US-026 |
| TC-091 | Cold-start test: let free service sleep >15 min; UI shows waking state and recovers; no duplicate write | Manual on staging | NFR-006 | US-021 |
| TC-092 | Manual export then restore into fresh database; row counts and key rows match; file contains PII and is handled securely | Manual | NFR-015 | US-026 |
| TC-093 | Seed on fresh DB is deterministic and idempotent for same demo date; no paid service calls; no real PII or secrets | Script test | FR-092, NFR-022 | US-027 |
| TC-094 | Domain/algorithm packages meet ≥ 80% line coverage; strict typecheck and lint pass | CI | NFR-016, NFR-017 | US-027 |
| TC-095 | Warm p95 read ≤ 500 ms and list of 40 orders works; measured in constrained local environment and staging, recorded | Performance | NFR-001 | US-007 |
| TC-096 | GA time-budget trigger returns `stoppedBy=time_budget` with valid plan; hard timeout path leaves no draft and marks job failed; restart sweep works | Unit + integration | FR-037, NFR-002 | US-008 |
| TC-100 | Planned UAT: five overload scenarios; every overload flagged; participants complete ≥4/5 without capacity error | UAT (planned) | NFR-007 | US-010, US-011 |
| TC-101 | Planned UAT: participants explain feasibility using load/free/capacity; feedback recorded | UAT (planned) | FR-080 | US-022 |

### 5. Phase gates

| Gate | Required tests | Additional evidence |
| --- | --- | --- |
| Phase 0 exit | Typecheck, lint, unit smoke, migration fresh DB, health endpoints | Static deploy + API health reachable |
| Phase 1 exit | TC-001–TC-038 (Phase 1 subset), TC-050, TC-060–TC-063, TC-070–TC-074, TC-080–TC-096 | Warm demo scenario; Auth0 Google test sign-in; Redis flush drill |
| Phase 2 exit | TC-040–TC-044, TC-051–TC-054, TC-085, full E2E demo | Animation visual review; screenshot of labels; cold-start drill |
| Demo readiness | Full suite plus TC-091, TC-092, dry run twice | Backup file, Auth0 checklist in Doc 17, Google-only confirmation |

### 6. Test environment

- Local: Postgres + Redis containers, API on 8787, web on 3000, test JWKS. No secrets from production.
- CI: unit + integration + DB containers; Playwright job against locally built apps with test JWKS and test-only seeded sessions? Decision: CI browser tests use the API with test JWKS and a test Auth0-shaped token injected via a Playwright fixture into the web app's Auth0 SDK mock? This is complex. Simpler and safer: CI runs build, unit, DB, API integration (largest coverage). Browser E2E (Playwright) runs against **staging** with Auth0 test users, before phase exits and demo, not on every PR. Document this clearly. If Auth0 test database users are not configured, E2E is blocked, not passed.
- Staging/demo: Vercel (static Next.js web) + Render API + Render Key Value + Supabase + Auth0 tenant as configured.

### 7. Entry/exit criteria and defect rules

- A test is not skipped silently. Skip reasons are recorded (`blocked`, `not run`, `environment missing`).
- A failed capacity, confirmation, isolation or stale-write test blocks the phase. No waivers.
- A flaky test is fixed or quarantined with an issue ID; it cannot be counted as passing.
- Security tests TC-080–TC-083 are release-blocking.
- Planned UAT is reported with participant count and results; if fewer than three coordinators take part, the target is not claimed as met.

### 8. Coverage and quality targets

- ≥ 80% line coverage for `packages/shared` (schemas/rules if placed there), `apps/api/src/domain`, `apps/api/src/algorithms` (NFR-017); GA target ≥ 90% per Doc 19.
- Every FR/NFR/BR row in [traceability.md](traceability.md) has at least one TC.
- Mutation testing is optional, not required for the pilot.
- Performance numbers must state environment (local laptop vs Render API vs staging on Vercel + Render). Local timing is not evidence of Render speed or Vercel delivery.

## Decisions

| ID | Decision |
| --- | --- |
| D-78 | CI runs build + unit + DB + API integration; Auth0-dependent browser E2E runs in staging. |
| D-79 | Auth0 is tested with local RS256 test JWKS in CI and with the real tenant in staging; Google login is a manual staging check. |
| D-80 | Any capacity, confirmation, driver-isolation or stale-write failure blocks the phase. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-73 | A Docker-capable local machine is available for Postgres/Redis test containers; otherwise use CI. |
| A-74 | Staging Auth0 database test users can be created if browser E2E automation is wanted. |
| A-75 | GitHub Actions or an equivalent CI is available; provider limits are unverified here. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-83 | Should E2E be automated with Auth0 database test users, or stay manual for Google? | Automate fallback if enabled; Google remains manual. |
| OQ-84 | Do we add a test-only auth bypass for CI browser tests? | No. Avoid test backdoors; keep browser E2E in staging. |
| OQ-85 | Can three coordinators be scheduled for TC-100/TC-101? | If not, report the actual number of participants. |

## Done checklist

- [x] Every TC referenced elsewhere is defined here.
- [x] Test levels, tools, data, environments and gates are set.
- [x] Auth0/Supabase-specific verification is described honestly.
- [x] UAT targets are marked planned, not results.
- [x] Blocking failures and skip rules are explicit.
