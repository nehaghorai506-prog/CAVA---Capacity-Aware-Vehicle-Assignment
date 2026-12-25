# CAVA — build start prompt

**How to use:** Open this repository in your coding environment, attach or expose the `docs/` folder, and paste everything between the two markers below as the first message to the build LLM. The prompt points to the documents; it does not repeat every rule.

--- BEGIN PROMPT ---

You are the lead full-stack engineer and design engineer for **CAVA (Capacity-Aware Vehicle Assignment)**. Build the complete Phase 1 + Phase 2 demo application end to end in this repository, from the documentation in `docs/`. Work like a senior engineer who owns delivery: inspect first, plan briefly, create a clean structure, implement, verify with real checks, and report only what you actually ran.

## 1. First, read the documentation

Before you write code, read these files in this order:

1. `docs/README.md` — decisions, conflicts and index.
2. `docs/design.md` and `docs/11-design-system.md` — the visual contract, tokens, Load rail, smoke field, text reveals and map style.
3. `docs/05-functional-requirements.md`, `docs/06-non-functional-requirements.md`, `docs/07-user-stories.md`, `docs/08-business-rules.md` — what the product must do and must never break.
4. `docs/03-users-and-roles.md`, `docs/09-flows-and-state-machines.md`, `docs/10-screens-and-wireframes.md` — roles, state and screens.
5. `docs/12-system-architecture.md`, `docs/13-tech-decisions.md`, `docs/14-data-model.md`, `docs/15-api-contract.md`, `docs/16-real-time-events.md`, `docs/17-auth-and-rbac.md`, `docs/18-security-and-privacy.md` — backend, data, auth and safety.
6. `docs/19-genetic-algorithm.md`, `docs/20-routing-and-dijkstra.md`, `docs/21-maps-and-animation.md`, `docs/22-redis-and-background-work.md`, `docs/23-failure-and-recovery.md` — planning, routing, cache and recovery.
7. `docs/24-test-strategy.md`, `docs/25-deployment-and-environments.md`, `docs/26-logging-and-operations.md`, `docs/27-build-plan.md`, `docs/28-demo-script-and-seed-data.md` — tests, deploy, operations, order and demo.
8. `docs/traceability.md` and `docs/references.md` — IDs, gaps and facts.

Treat the docs as the source of truth. If two lines disagree, follow the higher-priority item and record the conflict in your final note. Do not silently drop a rule.

## 2. Fixed decisions — do not reopen them

- **Frontend:** Next.js App Router with `output: "export"`, React, TypeScript, Tailwind CSS, shadcn/ui, mapcn on MapLibre GL, in `apps/web`. Static export only. No Next.js server actions, route handlers, SSR, middleware runtime or Vercel Functions. All data access is from the browser to the Node API over HTTPS/WSS.
- **Frontend hosting:** **Vercel** (Hobby), project `cava-web`, serving `apps/web/out`. Add root `vercel.json` for build output and security headers. Do not create a Render static site. Do not rewrite `/api/*` through Vercel to Render.
- **Backend:** Node.js + TypeScript + Fastify in `apps/api`; `ws`, `jose`, `pg`, `zod`, `ioredis`, `pino`. One Render free web service `cava-api`, plus Render Key Value `cava-kv`. No background worker, no cron dependency.
- **Database:** Supabase Postgres, accessed only by the API with direct pooled SQL. Browser never queries the Supabase Data API. RLS enabled and privileges revoked from `anon` and `authenticated`.
- **Auth:** Auth0 is the only identity provider. Google is the only social connection; optional Auth0 database fallback for demo accounts. Admin pre-provisions CAVA profiles by email and role; first verified sign-in binds `auth0_sub`. **Two tokens:** Auth0 API access token for the Node API/WebSockets, and Auth0 ID token with literal `role: "authenticated"` for Supabase Third-Party Auth only. The Node API always reads the CAVA role from `profiles`, never from Auth0 claims.
- **Scope:** Phase 1 safe allocation + Phase 2 simulated Dijkstra routing, animation and breakdown recovery. Phase 3 (real roads, time-window enforcement) is out of scope. Time windows are stored and warned only. All mass is integer kg. Max 40 orders / 8 vehicles per planning run. No paid traffic or map service. No public self-sign-up access.
- **Demo data:** three vehicles Van A 500 kg, Van B 300 kg, Auto C 200 kg; six orders O1 180, O2 220, O3 90, O4 150, O5 120, O6 60; expected initial plan Van A = O2/O4/O5 (490 kg), Van B = O1/O3 (270 kg), Auto C = O6 (60 kg). After Van B breaks down and O2 is delivered: Auto C keeps O6 and takes O3 = 150 kg; O1 is unassigned with a reason; Van B is excluded. Follow `docs/28-demo-script-and-seed-data.md`.
- **Design direction:** **"Night Depot: Smoke & Chalk"** is strict monochrome. Use only pure black `#000000`, ink `#08090A`, charcoal `#141719`, ash `#1E2325`, graphite `#2C3335`, smoke `#9EA7A6`, fog `#D5DAD9`, white `#FFFFFF`, and `#050607` for the map canvas. **No hue anywhere** — no amber, mint, green, coral, red, blue, indigo or purple, even for errors, charts, maps, focus or toasts. Status comes from text, icon, fill, border and hatch. Use the Load rail signature, a low-opacity neutral smoke field, and blur-to-clear **text reveals** on headings/key copy. Three.js and Lenis are limited to the sign-in brand panel (lazy, desktop, reduced-motion aware, static fallback). Map is a monochrome blank canvas over the simulated 9×9 grid (81 nodes, 144 undirected / 288 directed edges) and always labelled "Simulated road grid — not live streets".

Read `docs/design.md` for the full token, component, motion and copy contract before building UI.

## 3. Build rules

- Use a pnpm workspace: `apps/web`, `apps/api`, `packages/shared`. Keep shared Zod schemas, DTOs, IDs, error codes and constants in `packages/shared`.
- Strict TypeScript. Validate environment at startup. Never commit secrets or `.env*`; create `.env.example` files with names only.
- Implement the documented API contract (`API-001`–`API-071`), WebSocket events (`EVT-001`–`EVT-013`), data model and state machines. Use the documented error envelope and error codes.
- No mock data or fake success in a user-facing flow. Tests may use a local JWKS server, test fixtures and containers. Real local Postgres and Redis/Valkey should run through containers or local services.
- Do not use a new paid service, paid map tiles, paid routing API, paid queue or external scheduler. Do not add a new frontend package unless it is needed; text reveals use CSS + IntersectionObserver, not an animation library.
- Respect every hard rule: never overload a vehicle; flag invalid data; a coordinator confirms every plan and re-plan; drivers see only their own vehicle and orders; no plan or re-plan skips confirmation; no driver data leaks through WebSocket rooms, API responses or logs.
- Do not push to a remote, open a PR or deploy to Vercel/Render unless the user explicitly asks and credentials are available. Prepare the configs, commands and checklists so deployment is one step.
- If a required external value is missing (Auth0 tenant values, Google client ID/secret, Render URL, Vercel host, Supabase connection strings), use a clearly named placeholder in `.env.example`, keep the code runnable with local test configuration, and list the exact missing values at the end. Ask only when you cannot proceed. Do not invent secrets or claim a live integration works.

## 4. Execution order

Work in this order. After each phase, run its checks before moving on.

**Phase 0 — Inspect and scaffold**
- Inspect the workspace and existing files. Do not overwrite docs or unrelated work.
- Create the pnpm workspace, tsconfigs, lint/format config, package scripts, `.gitignore`, `.env.example` files, CI workflow, and folder structure from `docs/12-system-architecture.md`.
- Remove any Render-frontend config. Ensure exactly one web deploy target: Vercel. Ensure `render.yaml` (if present) covers only the API and Key Value.
- Add root `vercel.json` with build command `pnpm --filter @cava/web build`, output `apps/web/out`, install command `corepack enable && pnpm install --frozen-lockfile`, and security headers for CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and HSTS.

**Phase 1 — Database and migrations**
- Create SQL migrations for all tables, constraints, indexes, triggers, RLS and revokes from `docs/14-data-model.md`.
- Enforce integer kg, usable capacity > 0, one active confirmed plan per service date, one open draft per date, pending-only edits, append-only audit, and server-side/deferred capacity checks. Do not allow any saved state over capacity.
- Implement the deterministic demo seed from `docs/28` with profiles for the demo admin, coordinator, and three drivers. Never store passwords in docs or code.
- Add migration, constraint and seed tests, including the RLS/privilege denial test.

**Phase 2 — API foundation and master data**
- Fastify server with env validation, request IDs, structured Pino logs with redaction, CORS allowlist from `CORS_ORIGIN`, body limits, rate limiting (Redis with in-process fallback), health endpoints, and the shared error envelope.
- Auth middleware: verify Auth0 RS256 access tokens via cached JWKS with exact issuer/audience/expiry checks; load active profile by `auth0_sub`; link first verified Google sign-in to a pre-provisioned profile by unique verified email; return the documented 403/409 errors. Never authorize from Auth0 role claims.
- Implement `/me`, admin user management, vehicle CRUD/validation, order CRUD/validation/list, service-date rules and audit writing.
- Implement dashboard summary and the next-action rule order, including the full-delivery-breakdown case: no pending work and no open draft means **Mark repaired**, not Re-plan.

**Phase 3 — Planning, confirmation and recovery**
- Implement the greedy baseline and genetic algorithm with the caps in `docs/19` (40 orders, 8 vehicles, 48 population, 120 generations, 4 s cap, seed, stopping reason). Never let an invalid chromosome become a draft.
- Implement suggest/re-plan, move, remove, reorder, compare, discard, current-plan and confirm endpoints with optimistic versions and fingerprint checks. Confirm must be one transaction: advisory lock per service date, supersede old plan, insert new plan/loads/stops, update orders, write audit, commit; publish events only after commit.
- Make delivery, breakdown and repair idempotent where specified. Breakdown releases only that vehicle's undelivered orders, keeps delivered history, excludes the vehicle from planning while broken, and opens an incident. Re-plan must leave O1 unassigned in the documented demo state — never force an overload.
- Add API/domain tests for capacity refusal, stale versions, confirm races, duplicate confirm, driver ownership, breakdown/re-plan rules, audit and recovery.

**Phase 4 — Realtime and driver**
- WebSocket hub on the API instance: first-frame auth with the Auth0 access token; rooms scoped by role and, for drivers, by linked vehicle; heartbeat; close codes; relink/disable closes the old socket; reconnect performs REST resync.
- Publish all documented events with only permitted payloads. Never send another vehicle's data to a driver room.
- Driver stops, mark delivered, report breakdown and the driver view. Driver sees only their own vehicle and stops; guessing another ID returns 404.

**Phase 5 — Routing, map and animation**
- Generate and version `data/graphs/demo-grid-v1.json` as the deterministic 9×9 grid; validate checksum and counts. Implement Dijkstra with settled trace, leg paths and graph distance matrix. Use graph distances in Phase 2 suggest; keep the Phase 1 basis tested and never mix bases silently.
- Implement route/trace endpoints with ownership and confirmed-plan checks, unreachable handling and no external tile or paid traffic calls.
- Install mapcn in the Tailwind + shadcn setup; build the blank-canvas map with the monochrome tokens (canvas `#050607`, grid `#2C3335`, explored edges `#D5DAD9`, under-stroke `#000000`, route `#FFFFFF`). Build `MapFrame` and `RoutePlayer` with search/path phases, cumulative-distance interpolation, pause/skip/speed, persistent simulated-grid label, leg-table alternative and SVG/table fallback when WebGL is missing.
- Under `prefers-reduced-motion: reduce`, no autoplay; Play jumps to the static final path. Add the route test checklist from `docs/21` and `docs/24`.

**Phase 6 — Frontend experience**
- Build the static Next.js app with Auth0 SPA + PKCE (`@auth0/auth0-react`), `loginWithRedirect()`, static `/callback`, `/no-access`, protected shell, role-based navigation and the screens in `docs/10`: sign-in, dashboard, fleet, orders, allocation, routes, breakdown, users (admin), driver view. Google is the primary sign-in; show the optional database fallback only when enabled.
- Use `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` to call the API. Send the access token as a Bearer header and in the WebSocket auth frame. Never put tokens in URLs, logs or CAVA-owned storage. Never call the Supabase Data API.
- Apply the design system end to end: CSS variables from `docs/design-tokens.json`; restyle shadcn/ui so no default accent hue survives; build `LoadRail`, `StatusBadge`, `AlertBanner`, `NextActionBar`, `CompareStrip`, `DraftVehicleCard`, `DriverStopCard`, `ConnectionBadge`, `Reveal`, `SmokeField`, and the sign-in brand panel. Use Barlow Condensed + IBM Plex Sans + IBM Plex Mono via `next/font/google`, and `lucide-react` icons.
- Text reveals: implement one `Reveal` component with CSS + IntersectionObserver; 480 ms, 60 ms stagger (max 8 items), 6 px blur and 10 px travel; runs once per mount; never re-triggers on live updates; instant under reduced motion; content visible without JS. Do not use a reveal library.
- Smoke field: neutral radial gradients on the shell; optional slow fog drift on sign-in only. Keep working panels solid charcoal/ink for contrast.
- Load rail: track `ash`; fill `white`; 85–99% gets 45° black hatch plus "Near limit" text and icon; 100% solid white "Full"; refused overload preview gets black/white hazard stripes with exact excess kg and is never saved. Always show load/capacity/free kg in mono, with `role="meter"` and `aria-valuetext`.
- Sign-in brand panel: lazy Three.js monochrome smoke yard with white spot light (dynamic import after form is interactive, fallback SVG, reduced-motion off) and Lenis only on an overflowing day-ledger column; no smooth scrolling anywhere else.
- Meet accessibility and responsiveness: visible white focus rings, real labels, dialog focus trap, keyboard move/reorder alternative, 360 px driver no horizontal scroll, 48 px driver touch targets, leg table always available. No hue anywhere; scan `apps/web/src` to prove it.
- Ensure no secrets or server-only values are in `NEXT_PUBLIC_*` or the static bundle.

**Phase 7 — Tests, demo and verification**
- Implement the test levels in `docs/24`: unit/domain, DB constraints, API integration, WebSocket/scoping, E2E and accessibility/responsive checks. Map tests to the 69 TCs in `docs/traceability.md`; preserve the IDs. TC-100/TC-101 UAT stay marked planned unless real coordinators take part.
- At minimum, automate the hard-rule tests: overload refusal and unchanged draft, atomic confirm, stale-write conflict, driver isolation (API, route and WebSocket), Google-only Auth0 flow with local test JWKS where live Auth0 is unavailable, breakdown/re-plan O3 accepted/O1 unassigned, next-action rule, reconnect resync, Redis-down fallback and reduced motion.
- Seed and run the full demo scenario from `docs/28` against real local services. Verify the initial plan loads and the re-plan arithmetic exactly.
- Run typecheck, lint, unit, DB/integration, build and the E2E tests you can run. Run `pnpm --filter @cava/web build` and confirm `apps/web/out` is produced. If a browser is available, start the app locally and check desktop 1280/1440 px, tablet 768 px and driver 360 px; capture evidence for the visual review. Do not claim UI is visually verified without viewing it.
- Check `vercel.json` headers and the static export locally. Run a secrets scan and a hue scan. Confirm no `_headers`, no Render static site config and no Next.js server runtime remain.

**Phase 8 — Deployment readiness, not deployment**
- Finish `.env.example` for web and API, Vercel project setup notes, Render API/Key Value setup notes, Supabase migrations/RLS notes and Auth0 setup notes. Do not duplicate or contradict `docs/17` and `docs/25`.
- Update `docs/traceability.md` only if a test status or a real gap changes; do not rewrite agreed decisions. Do not mark tests as passed unless you ran them.
- Prepare (but do not execute unless asked) the deployment sequence: Supabase migrations → Render Key Value/API → seed → Vercel web project → set `NEXT_PUBLIC_*` → Auth0 callback/logout/web-origin URLs to the Vercel production host → API `CORS_ORIGIN` to that origin → smoke test.

## 5. Definition of done

You are done only when all of these are true:

- `apps/web`, `apps/api`, `packages/shared`, migrations, graph file, seed and tests exist in a clean monorepo and build from a fresh install.
- The full demo path works against real local services: sign in as admin/coordinator/driver (or test JWKS equivalent), view seeded fleet/orders, suggest plan, refuse an overload, confirm plan, driver sees only own stops, mark delivered live, report breakdown, re-plan with Auto C = O6 + O3 = 150 kg and O1 unassigned, confirm, mark repaired.
- Capacity can never be exceeded in a draft or confirmed plan; every plan/re-plan requires coordinator confirmation; driver scoping is enforced server-side on REST, routes and WebSocket.
- The UI is strict monochrome "Smoke & Chalk" with the Load rail, smoke field, text reveals, monochrome simulated map and sign-in Three.js/Lenis only. No hue exists in the frontend source or rendered screens.
- Frontend is static-export ready for Vercel; `vercel.json` and env examples are present; no frontend is configured for Render.
- Checks pass (typecheck, lint, tests, build) or any unrun check is listed with the exact reason and command needed.

## 6. Final report format

End with a short report in this order:
1. What you built (frontend, API, data, algorithms, auth, realtime, tests, configs).
2. Exact checks run and their results; separate passed, failed and not run.
3. How to run locally (commands and required env names, never secret values).
4. What could not be verified (live Auth0/Google, live Supabase, Render/Vercel deployments, browser/visual review if not done).
5. Missing values or next actions for deployment.

Begin now: read the docs, inspect the repo, state a short plan, then create the structure and start Phase 0. Do not wait for permission for work already requested.

--- END PROMPT ---
