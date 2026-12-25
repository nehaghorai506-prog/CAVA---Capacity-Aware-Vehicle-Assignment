# 27 — Build plan

## Purpose

State what is coded first, in which order, and what proves each step is done.

## Depends on

Documents 04–26.

## Main content

### 1. Ground rules

- Start from [START_PROMPT.md](START_PROMPT.md), then continue with [NEXT_PROMPT.md](NEXT_PROMPT.md) once Phase 0 is partly done. Do not start feature coding until the foundation checks pass; the fixed decisions are Auth0 (D-06), Next.js static export on Vercel (D-05, D-95) and the monochrome design (D-08, D-96).
- Build one feature at a time with its tests. A feature is not done when only the happy path works.
- Keep `docs/` updated when a decision changes. IDs are stable.
- No production customer data at any point.
- Work in short-lived branches; merge only with green CI.

### 2. Suggested ownership (team of four)

| Role | Main areas | Backup |
| --- | --- | --- |
| Lead / integrator | Architecture, Auth0 setup, deployment, reviews, demo dry runs | Any member |
| Backend / data | Postgres migrations, domain services, GA, Dijkstra, transactions | Lead |
| Frontend | Next.js screens, design system, mapcn animation, accessibility | Any member |
| QA / docs | Test cases, Playwright/axe, seed, demo script, traceability upkeep | Frontend |

All members review capacity/transaction code and the Auth0 checklist. Specific names are for the team to assign during kickoff.

### 3. Repository and build setup (Iteration 0)

Target tree is in [12-system-architecture.md](12-system-architecture.md). Create the workspace, packages and scripts before feature work.

| Order | Work item | Tests / evidence |
| --- | --- | --- |
| 0.1 | pnpm workspace: `apps/web`, `apps/api`, `packages/shared`; strict TypeScript configs; lint/format | CI typecheck + lint on empty apps |
| 0.2 | API skeleton: Fastify, env validation, request ID, error envelope, Pino redaction, CORS allowlist, body limit | Health tests, error envelope test (TC-074 partial) |
| 0.3 | Postgres migration runner; local Postgres/Redis via containers; CI service containers | Fresh migration test |
| 0.4 | Deploy static "hello" frontend to Vercel and API health endpoints to Render; create Render Key Value and Supabase project | Staging smoke (TC-090 partial); record Vercel production host and header check |
| 0.5 | Auth0 baseline: API, SPA, Action, Google connection per Doc 17; no app code yet beyond env placeholders | Auth0 checklist items; no secrets committed |
| 0.6 | GitHub Actions CI; issue labels and docs review rhythm | CI green |

**Exit:** deployed shell responds; Auth0 tenant ready; migrations run from empty database; no product feature yet.

### 4. Iteration plan

#### Iteration 1 — Identity, roles and master data (about week 2)

Build order:
1. **Auth verification and profile resolution** (`jose`, JWKS cache, issuer/audience checks, test JWKS override) → TC-002. Build `/me` with first-login link (BR-025) → TC-001.
2. **Profiles migration + RLS/revoke** → TC-080 database subset.
3. **Admin user endpoints** (pre-provision, list, role/disable, driver link) → TC-004, TC-005, TC-006.
4. **Vehicles endpoints + validation** → TC-010–TC-012.
5. **Orders endpoints + validation + list** → TC-013–TC-017.
6. **Frontend shell**: Auth0Provider, sign-in, callback, no-access, protected layout, user management, fleet, orders screens with loading/empty/error states → TC-001, TC-004, TC-085 partial.
7. **Seed v1**: profiles, vehicles, orders, graph placeholder → TC-093 partial.

**Exit:** admin can pre-provision; coordinator can add/edit vehicles and orders; driver sign-in links and reaches an empty driver view; API tests green.

#### Iteration 2 — Safe planning core (about week 3)

1. **Shared code**: distance helper, fingerprint, schemas, error codes.
2. **Greedy baseline** → TC-024 partial.
3. **GA** (encoding, repair, fitness, operators, stopping) → TC-020–TC-025, TC-027, TC-096 unit.
4. **Suggest endpoint** with open-draft replacement, planning job row, comparison → TC-020, TC-026, TC-038.
5. **Move endpoint** with capacity, version, fingerprint, rollback → TC-028, TC-029, TC-036.
6. **Confirm endpoint** with advisory lock, supersede-then-confirm, order assignment, load snapshots, deferred DB trigger → TC-031–TC-034, TC-036, TC-037.
7. **Discard and current-plan endpoints** → TC-030.
8. **Allocation screen** with Load rail, draft cards, move picker, compare strip, Confirm dialog, error/stale banners → TC-028–TC-032, TC-036, TC-037, TC-100 partial.
9. **Database capacity trigger and constraint tests** → TC-032, TC-023 DB.

**Exit:** demo dataset can be suggested, adjusted, confirmed; overload and stale cases visibly refused; no driver/WS yet.

#### Iteration 3 — Driver, live sync, dashboard and audit (about week 4)

1. **Driver stops and delivered endpoints** with ownership and idempotency → TC-007, TC-008, TC-050.
2. **Audit writer and admin audit endpoint** → TC-073.
3. **WebSocket hub** with auth frame, rooms, heartbeat, event catalogue, close codes → TC-060, TC-061.
4. **Publish hooks** in order/vehicle/plan/delivery services; relink/disable → EVT-012 and close → TC-006, TC-060.
5. **Dashboard endpoint** with counts, alerts, next action (including D-77 full-delivery breakdown nuance) → TC-070–TC-072.
6. **Frontend**: Driver view, WS client/reconnect/resync, dashboard cards/rails/map placeholder, audit screen, real-time query invalidation, connection badge → TC-007, TC-061–TC-063, TC-070, TC-072, TC-084, TC-085.
7. **Auth0 staging login**: Google manual + optional database test users for Playwright → TC-001 staging.

**Exit:** two browsers see a delivery live; driver has only own stops; dashboard and audit work; E2E happy day passes in staging (TC-081, TC-082 API tests can land here too).

#### Iteration 4 — Simulated routes and map animation (about week 5)

1. **Graph generator + demo-grid-v1 JSON + checksum test** → graph validation unit tests.
2. **Dijkstra + trace + matrix builder** → TC-040, TC-041, TC-042 unit.
3. **Route/trace endpoints** with ownership and confirmed-plan checks → TC-040–TC-043 integration; driver own route.
4. **Use graph distance matrix in suggest** when Phase 2 enabled; keep Phase 1 haversine path tested → TC-020, TC-024, TC-037.
5. **mapcn install** in Tailwind/shadcn project; static grid; markers; route; fallback.
6. **RoutePlayer** states, adaptive timing, reduced motion, pause/skip, leg table → TC-041, TC-044, TC-085.
7. **Driver route view** and **Dashboard map preview** (lazy) → TC-007, TC-043.

**Exit:** Van A route plays search and path; labels always visible; no external tile requests; fallback works. Record animation screenshot in staging.

#### Iteration 5 — Breakdown and recovery (about week 6)

1. **Breakdown endpoint + incident transaction** → TC-051, TC-052.
2. **Repair endpoint** → TC-053.
3. **Re-plan behaviour** in suggest and confirm; exclusion rules; reasons → TC-035, TC-054.
4. **Breakdown recovery screen** and driver breakdown sheet → TC-052, TC-054.
5. **Failure hardening**: stale inputs, confirm races, relink, full-delivery breakdown next action, Redis flush, cold-start/waking UX, startup sweep, offline write disable → TC-033, TC-036, TC-062, TC-063, TC-091, TC-096.
6. **Demo dry run #1**.

**Exit:** embedded demo scenario (Van B breakdown → O3 fits Auto C / O1 flagged or explained variant) works end to end; recovery drills from Doc 23 pass.

#### Iteration 6 — Hardening, backup, demo (about week 7)

1. Full API test pass and staged E2E suite; fix or document.
2. Security review against Doc 18: CSP, CORS, secrets scan, Auth0 checklist, RLS test, driver IDOR tests.
3. Backup export/restore drill (TC-092); DB size check.
4. Cold-start soak, long heartbeat soak, Render free API restart drill (TC-091).
5. Accessibility and responsive checks; visual review at 360/768/1280/1440; confirm design.md acceptance list.
6. Docs sync: update traceability, demo script, open decisions.
7. Demo dry run #2 with an outside reviewer; record timings and gaps.
8. Planned evaluation with coordinators if available (TC-100, TC-101); report honestly.

**Exit:** demo checklist in Doc 25 complete; final review in traceability signed off.

### 5. Feature order at a glance

**First:** repo, CI, DB migrations, Auth0 verification + `/me`, profiles/vehicles/orders.
**Then:** greedy + GA, suggest, moves, confirm, database capacity guard.
**Then:** driver stops/delivered, WebSocket hub, dashboard, audit.
**Then:** simulated graph, Dijkstra, route UI, animation.
**Then:** breakdown/re-plan, recovery UX, hardening.
**Last:** backup, soak, evaluation, demo.

Do not start map animation before confirm and capacity guard are correct. Do not start breakdown before delivery and ownership checks are correct. Do not start Auth0 UI before `/me` and role resolution work with test JWKS.

### 6. Definition of done for each feature

- [ ] Acceptance criteria in the linked story pass.
- [ ] Linked TC is written and passes at its required level; new TC IDs added to Doc 24 and traceability if needed.
- [ ] Error, empty, loading and stale paths are handled, not only happy path.
- [ ] RBAC and ownership are checked server-side.
- [ ] Audit row is written where BR-023 requires.
- [ ] No secrets or PII in logs, code, fixtures or docs.
- [ ] Accessibility basics (labels, focus, keyboard) hold.
- [ ] Docs updated for any changed contract.
- [ ] CI green; deployed staging smoke checked for user-visible features.

### 7. Schedule and risks

Seven iterations of roughly one week for a four-person student team is a planning target, not a commitment. If time slips:

1. Keep Phase 1 and the confirmation/capacity core. Cut dashboard preview map before cutting driver isolation.
2. Keep the simulated graph and one animation, cut speed controls and compare UI polish.
3. Keep breakdown recovery; cut Phase 3 entirely (already out of demo).
4. Never cut tests for capacity, confirmation, driver isolation or stale writes.

| Risk | Early signal | Response |
| --- | --- | --- |
| Auth0/Google config takes longer than expected | Sign-in fails in Iteration 1 | Use Auth0 database test users for demo while fixing Google; keep Auth0 as identity provider |
| mapcn API differs from docs/version | Install or first render fails | Pin a known version; fall back to MapLibre GL directly for layers if the copied component blocks progress; keep blank canvas |
| GA too slow on free instance | `stoppedBy=time_budget` often | Reduce limits or start with demo 6 orders; baseline remains safe |
| Next.js static export issues with Auth0 callback or env | Callback loop or routing 404 | Use static `/callback` page, test deep links early; Vite fallback would need team approval (D-05) |
| Free service cold starts disrupt demo | First request > 10 s | Warm before demo; keep waking UX honest |
| Team evaluation unavailable | No coordinators booked by Iteration 5 | Report evaluation as not run; do not claim targets met |

### 8. Immediate next actions after doc approval

1. OQ-01 is resolved: Next.js static export on Vercel (D-05, D-95). Confirm OQ-58 (Render API hostname), OQ-60 (database fallback for demo drivers) and the Vercel production hostname (OQ-99).
2. Create Auth0 API/SPA/Action/Google per Doc 17; record actual issuer/audience.
3. Create Render Key Value and the Render API service; create the Vercel web project and the Supabase project; record regions and hosts.
4. Start Iteration 0. No feature coding before `/health/ready` and `/me` design are settled.

## Decisions

| ID | Decision |
| --- | --- |
| D-88 | Build in seven iterations; Phase 1 features before Phase 2 maps and breakdown. |
| D-89 | One feature at a time with its tests; no big-bang integration. |
| D-90 | Auth0 test JWKS for CI; real Auth0 and Google in staging. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-81 | Four team members can contribute through the seven iterations. |
| A-82 | Team has access to the Auth0 tenant, Supabase project, Render workspace (API + Key Value) and Vercel account from the start. |
| A-83 | Documentation approval arrives before coding starts (per master prompt). |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-92 | Who owns each role in the build? | Team assigns at kickoff. |
| OQ-93 | Is a one-week-per-iteration target realistic with coursework? | Re-estimate after Iteration 1; adjust scope, not quality gates. |
| OQ-94 | Will the team use pnpm or npm? | pnpm workspace as written; npm workspaces acceptable if setup is simpler. |

## Done checklist

- [x] Coding order is explicit and follows dependencies.
- [x] Each iteration has build items, tests and an exit.
- [x] Auth0, mapcn and breakdown dependencies are sequenced early enough.
- [x] Scope-cut order protects capacity, confirmation and isolation.
- [x] No application code is written in this docs task.
