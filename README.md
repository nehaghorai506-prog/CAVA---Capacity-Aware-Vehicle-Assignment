<div align="center">

# CAVA

### Capacity-Aware Vehicle Assignment

**Plan the load. Keep the day honest.**

Assign delivery orders to vehicles without ever passing a vehicle's limit. A coordinator confirms every plan, drivers see only their own stops, and when a van breaks down the plan says plainly what no longer fits.

Next.js 16 · React 19 · Fastify 5 · PostgreSQL (Supabase) · Redis · WebSockets · Auth0 · MapLibre GL + mapcn · OpenStreetMap

</div>

---

## Contents

1. [What CAVA does](#1-what-cava-does)
2. [The rules it never breaks](#2-the-rules-it-never-breaks)
3. [Who uses it](#3-who-uses-it)
4. [A day in CAVA, end to end](#4-a-day-in-cava-end-to-end)
5. [Architecture](#5-architecture)
6. [How planning works](#6-how-planning-works)
7. [Maps and routing on real roads](#7-maps-and-routing-on-real-roads)
8. [Real-time updates](#8-real-time-updates)
9. [Sign-in and access control](#9-sign-in-and-access-control)
10. [Data model and safety in the database](#10-data-model-and-safety-in-the-database)
11. [The interface](#11-the-interface)
12. [Repository layout](#12-repository-layout)
13. [Run it locally](#13-run-it-locally)
14. [Demo data and the demo director](#14-demo-data-and-the-demo-director)
15. [Tests and checks](#15-tests-and-checks)
16. [Deployment (Render + Vercel)](#16-deployment-render--vercel)
17. [Configuration reference](#17-configuration-reference)
18. [API at a glance](#18-api-at-a-glance)
19. [Honest limits](#19-honest-limits)
20. [Team, credits and licences](#20-team-credits-and-licences)

---

## 1. What CAVA does

Small and mid-sized delivery teams still plan loads by hand. A vehicle gets overloaded, an order is forgotten, a breakdown at noon turns the afternoon into phone calls. CAVA turns a day's orders into **safe vehicle loads**, lets a coordinator **review and confirm** the plan, shows each driver **only their own stops**, streams progress **live**, and **re-plans honestly** after a breakdown.

| You have | CAVA gives you |
| --- | --- |
| Orders with whole-kilogram weights and optional time windows | A draft plan where no vehicle exceeds its capacity |
| Vehicles with usable capacity and linked drivers | Stop sequences over real shortest road paths |
| A coordinator | One-click, one-transaction confirmation; nothing is live before it |
| Drivers on phones | Their own stops, a route map, "Mark delivered", "Report breakdown" |
| A breakdown mid-day | A re-plan that keeps delivered work, excludes the broken vehicle, and lists what cannot fit, with the reason |

## 2. The rules it never breaks

These are enforced in the planner, the API **and** the database, so a bug in one layer cannot break them.

1. **No overload, ever.** Weights and capacities are integer kilograms. A move that would overload a vehicle is refused with the exact excess ("Auto C would carry 240 kg. Its limit is 200 kg. Remove 40 kg.") and the draft does not change. A deferred database trigger refuses any saved load that does not match its stops or passes capacity.
2. **A person confirms every plan and every re-plan.** Suggestions are drafts. Confirmation is one transaction with an advisory lock per service date.
3. **Drivers see only their own vehicle.** REST, routes and WebSocket rooms are scoped on the server. Asking for another vehicle's data returns 404.
4. **Delivered work is permanent.** A breakdown releases only that vehicle's undelivered orders.
5. **Nothing is forced in.** An order that fits nowhere is shown as unassigned with a plain reason and numbers.
6. **Estimates are labelled.** Distances and times are estimates on the road network, never "live traffic".

## 3. Who uses it

| Role | Sees | Does |
| --- | --- | --- |
| **Coordinator** | Orders, fleet, every plan, live activity, routes | Suggests, adjusts and confirms plans; re-plans after breakdowns; marks vehicles repaired |
| **Driver** | Only their own vehicle and stops | Marks stops delivered, reports a breakdown, plays their route |
| **Admin** | Everything a coordinator sees, plus users and the audit trail | Pre-provisions people by email and role, links drivers to vehicles |

There is no public sign-up. An admin adds an email and role first; the person's first verified sign-in links their Auth0 identity to that profile.

## 4. A day in CAVA, end to end

```mermaid
sequenceDiagram
    actor C as Coordinator
    participant W as Web (static, Vercel)
    participant A as API (Fastify, Render)
    participant DB as Postgres (Supabase)
    actor D as Driver (phone)
    C->>W: Sign in with Google (Auth0)
    W->>A: GET /me (access token)
    A->>DB: Resolve profile by Auth0 sub, link on first sign-in
    C->>A: POST /plans/suggest
    A->>A: Dijkstra distance matrix + greedy baseline + genetic algorithm
    A->>DB: Save draft (capacity checked by trigger)
    C->>A: PATCH /plans/:id/moves (overload is refused, draft unchanged)
    C->>A: POST /plans/:id/confirm
    A->>DB: One transaction: lock date, supersede, assign orders, audit
    A-->>D: WebSocket plan.confirmed (own stops only)
    D->>A: POST /orders/:id/delivered
    A-->>C: WebSocket order.delivered
    D->>A: POST /vehicles/:id/breakdown
    A-->>C: WebSocket vehicle.breakdown
    C->>A: Re-plan, confirm, mark repaired
```

The Kolkata demo, with real numbers:

| Step | State |
| --- | --- |
| Start | 6 orders, 820 kg: O1 180, O2 220, O3 90, O4 150, O5 120, O6 60. Fleet: Van A 500, Van B 300, Auto C 200 (1,000 kg) |
| Confirmed plan (sample) | Van A O2/O4/O5 = 490 kg · Van B O1/O3 = 270 kg · Auto C O6 = 60 kg |
| O2 delivered, Van B breaks down | O1 and O3 return to pending; O2 stays delivered; Van A keeps O4/O5 |
| Re-plan | Auto C takes O3 → 150 kg. O1 (180 kg) fits nowhere: Auto C would be 240 kg, Van A 670 kg. **O1 is listed as unassigned with the reason.** |
| Repair | Van B is available again; nothing is auto-assigned |

## 5. Architecture

```mermaid
flowchart LR
    subgraph Browser
      WEB["Next.js 16 static export<br/>React 19 · Tailwind · mapcn/MapLibre<br/>Auth0 SPA SDK (PKCE)"]
    end
    subgraph Render
      API["Fastify 5 API<br/>REST /api/v1 + WebSocket /api/v1/ws<br/>planner · Dijkstra · RBAC · audit"]
    end
    AUTH0["Auth0<br/>Google + email/password"]
    PG[("Supabase Postgres<br/>RLS on, no browser access")]
    REDIS[("Redis<br/>rate limits · cache")]
    OSM["OpenStreetMap graph<br/>built offline, shipped as JSON"]
    WEB -- "Bearer access token" --> API
    WEB <-- "auth frame, events" --> API
    WEB -- "loginWithRedirect" --> AUTH0
    API -- "JWKS (RS256)" --> AUTH0
    API --> PG
    API --> REDIS
    OSM -. "loaded at start" .-> API
```

- **Web** is a pure static export: no server actions, no route handlers, no secrets. It talks to the API over HTTPS and WSS.
- **API** is the only component with database credentials. It verifies Auth0 access tokens itself (cached JWKS, exact issuer and audience, RS256 only) and reads roles from CAVA profiles, never from token claims.
- **Postgres** is the source of truth. Row Level Security is on and all privileges are revoked from `anon` and `authenticated`, so the browser cannot query it even with a Supabase token.
- **Redis** holds rate-limit counters. If it is down, the API falls back to in-process limits and keeps working.
- **Events** are published only after the transaction commits.

## 6. How planning works

`apps/api/src/algorithms/planner.ts` is a pure function of orders, vehicles, a distance matrix and a seed.

1. **Distance matrix.** One Dijkstra run from the depot and from each order's nearest road node gives integer metres between every pair (at most 41 runs). No Dijkstra inside the genetic loop.
2. **Greedy baseline.** Heaviest order first, cheapest feasible insertion. Capacity-safe by construction.
3. **Genetic algorithm.** Population 48, up to 120 generations, stop after 30 generations without improvement or 4 seconds. Tournament selection, elitism, order-preserving crossover, relocate/swap/insert mutations. Every child passes through a **repair** step that removes overloads before it is scored.
4. **Fitness** is lexicographic: serve more orders → disturb fewer already-planned orders (on a re-plan) → travel fewer metres → use fewer vehicles.
5. The best result is **never worse than the greedy baseline**, and both are shown side by side.
6. Unserved orders get a reason: `ORDER_TOO_HEAVY`, `NO_VEHICLE_AVAILABLE` (with each vehicle's free kilograms), or `ROUTE_UNREACHABLE`.
7. Limits: 40 orders and 8 vehicles per run. Same seed and input give the same plan unless the 4 s cap stops it.

A property test checks 500 random inputs: no vehicle is ever overloaded, and every order appears exactly once (on a vehicle or unassigned).

## 7. Maps and routing on real roads

| Graph | Use | Size |
| --- | --- | --- |
| `osm-kolkata-v1` | **Default.** Central Kolkata from BBD Bagh to Gariahat, the Hooghly bank to Tangra. Depot at Moulali | 12,004 nodes · 28,711 directed edges |
| `osm-navi-mumbai-v1` | Navi Mumbai (Vashi to Kharghar) | 4,152 nodes · 9,046 directed edges |
| `demo-grid-v1` | Simulated 9×9 grid for the landing animation and unit tests | 81 nodes · 288 directed edges |

- `scripts/build-osm-graph.mjs` downloads drivable roads from the Overpass API **once, offline**, respects one-way streets and roundabouts, assigns speeds by road class, keeps the largest strongly connected component, and stores each edge's real road geometry. The API never calls Overpass at runtime.
- Orders snap to the nearest road node (2 km limit on real roads). Routes are depot → stops → depot, each leg a Dijkstra shortest path drawn along the real road shape.
- The route player shows Dijkstra's search (an even sample of settled nodes on long searches), then draws the route; pause, skip and speed controls; a leg table is always available; a static SVG preview replaces the map when WebGL is missing; under reduced motion it jumps straight to the final route.
- Basemap: CARTO dark tiles shown in greyscale, with OpenStreetMap and CARTO attribution always on screen.

Build another city:

```bash
node scripts/build-osm-graph.mjs --bbox 22.510,88.330,22.590,88.400 \
  --version osm-kolkata-v1 --depot 22.5585,88.3650 --depot-label "Depot (Moulali, Kolkata)"
```

## 8. Real-time updates

- One WebSocket per tab at `/api/v1/ws`. The **first frame** carries the Auth0 access token (never the URL). The server answers `hello` with the role and, for drivers, the linked vehicle.
- Rooms are chosen by the server: `workspace` for admins and coordinators, `driver:{vehicleId}` for drivers. There is no client subscribe message, so a driver cannot join another vehicle's room.
- Events: `order.created/updated/deleted`, `vehicle.updated`, `plan.draft.updated`, `plan.confirmed` (drivers get only their own stops), `plan.superseded`, `order.delivered`, `vehicle.breakdown`, `incident.repaired`, `resync.required`, `heartbeat`.
- Heartbeat every 25 s; exponential back-off reconnect; every `hello` triggers a REST resync, so a missed event never leaves stale data.
- Relinking a driver or disabling a user sends `resync.required` and closes the old socket with code 4003.

## 9. Sign-in and access control

- **Auth0** is the only identity provider: Google for staff, the Auth0 database (email and password) for drivers. The SPA uses Authorization Code with PKCE through `@auth0/auth0-react`.
- The API verifies **RS256** access tokens for the audience `https://api.cava.local` against the tenant JWKS, with exact issuer, audience and expiry checks.
- **First sign-in** links the Auth0 `sub` to a pre-provisioned profile by verified email. The email comes from a namespaced claim added by a Post-Login Action, or from Auth0's `/userinfo` when the claim is absent.
- Clear refusals: `USER_NOT_PROVISIONED`, `USER_DISABLED`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_LINK_CONFLICT`, each with its own screen.
- Roles are read from `profiles` on every request. A role claim in the token is ignored.
- At least one active admin must always remain.

## 10. Data model and safety in the database

Ten tables in `supabase/migrations/0001_schema.sql`: `profiles`, `vehicles`, `orders`, `plans`, `plan_stops`, `plan_vehicle_loads`, `plan_unassigned`, `incidents`, `audit_events`, `planning_jobs`.

| Guarantee | How |
| --- | --- |
| Integer kilograms, capacity > 0 | `integer` columns with `CHECK` constraints |
| One confirmed plan and one open draft per day | Partial unique indexes |
| No saved overload | Row check `load_kg <= capacity` and a deferred trigger comparing the stored load with the sum of stop weights |
| Order state is consistent | `CHECK` constraints tying status to assignment fields |
| Only pending orders can be edited | Trigger |
| Legal plan transitions only | Trigger (`draft → confirmed/abandoned`, `confirmed → superseded`) |
| One open incident per vehicle, one vehicle per driver | Partial unique indexes |
| Audit is append-only | Triggers refuse `UPDATE`, `DELETE`, `TRUNCATE` |
| Browser cannot read anything | RLS on every table, privileges revoked from `anon` and `authenticated` |
| No lost updates | `version` columns with optimistic checks; input fingerprints mark stale drafts |

## 11. The interface

**"Night Depot: Smoke & Chalk"**: strict monochrome, from pure black to white with neutral greys only. Status is carried by text, icons, borders, hatching and hazard stripes, never by colour. A colour scan in CI fails the build if any hue appears in the source.

- **Landing** with an animated real Dijkstra search and an interactive capacity demo; **sign-in** with a lazy Three.js "smoke yard" and Lenis on one column only.
- **Dashboard**: day-at-a-glance strip, next action, live operations map with every route, fleet load rails and live activity.
- **Allocation**: draft vehicle cards with load rails (near-limit hatching at 85 %, "Full" at 100 %, hazard preview for refused overloads), keyboard move and reorder, drag and drop, comparison with the greedy baseline, confirm and discard.
- **Routes** player, **Breakdown** recovery, **Orders**, **Fleet** (admins link drivers), **Users**, and a phone-first **Driver** view with 48 px touch targets.
- Grouped navigation with badges, breadcrumb, previous/next day stepper, Ctrl/Cmd+K command palette, mobile bottom bar.
- Accessibility: visible focus rings, real labels, focus-trapped dialogs, `role="meter"` load rails with spoken values, reduced-motion support, no horizontal scroll at 360 px.

## 12. Repository layout

```text
apps/
  api/            Fastify API: src/{algorithms,domain,services,ws,db,seed}, test/, dev/ (local tools)
  web/            Next.js static app: src/{app,components,lib,styles}
packages/
  shared/         Zod schemas, error codes, constants shared by api and web
supabase/
  migrations/     SQL schema, triggers, RLS and revokes
data/graphs/      Road networks (OpenStreetMap Kolkata and Navi Mumbai, simulated grid)
scripts/          build-osm-graph, build-graph, seed-demo, hue-scan, secrets-scan
e2e/              Playwright end-to-end tests
docs/             Product, architecture, API, data, security, testing and demo documents
render.yaml       Render blueprint for the API and Key Value
vercel.json       Vercel build, output and security headers for the web app
```

## 13. Run it locally

Requirements: Node.js 20.9+, pnpm 10, Docker (for local Postgres and Redis).

```bash
corepack enable
pnpm install
pnpm db:up                       # Postgres :54329 and Valkey :63799 in Docker
pnpm migrate                     # apply supabase/migrations to DATABASE_URL
pnpm seed:demo -- --date 2026-12-25 --region kolkata
pnpm --filter @cava/api dev      # API on http://localhost:8080/api/v1
pnpm --filter @cava/web dev      # Web on http://localhost:3000
```

Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local`, then fill in your values. Env files are git-ignored. In the Auth0 SPA application, set the callback, logout and web origin to `http://localhost:3000`, and authorize the application for your API.

## 14. Demo data and the demo director

- `scripts/seed-demo.ts --region kolkata | navi-mumbai | demo-grid` creates the six demo orders at real localities (customers are fictional), the three vehicles, and the profiles. It never creates Auth0 users and never writes an Auth0 `sub`.
- **Demo director** (from `apps/api`), for recording:

| Command | What it does |
| --- | --- |
| `pnpm demo fresh` | Deletes every order, plan and incident (asks you to type DELETE), seeds fresh orders |
| `pnpm demo run` | Signs the drivers in through Auth0, then plays them live: deliveries and a breakdown, while you plan, re-plan and repair in the browser |
| `pnpm demo status` | Prints today's orders, plans and incidents |

- Scripts: [6-minute demo](docs/DEMO_SCRIPT_6MIN.md) · [full runbook](docs/DEMO_RUNBOOK.md).

## 15. Tests and checks

| Check | Command | Covers |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | Strict TypeScript across the monorepo |
| Lint | `pnpm lint` | ESLint, React hooks rules |
| API, database, WebSocket | `pnpm --filter @cava/api test` | 80 tests: planner property test, Dijkstra, constraints and RLS, auth and linking, rules, concurrency, rate limits, WebSocket scoping, routing, full demo on both real road networks |
| Web | `pnpm --filter @cava/web test` | Load rail and text reveal |
| End to end | `pnpm e2e` | 8 Playwright journeys in a real browser: landing, dashboard, palette, suggest, overload refusal, confirm, driver at 360 px, live delivery, breakdown, re-plan, route playback, repair, responsive, reduced motion |
| Colour | `pnpm scan:hue` | No hue anywhere in the web source |
| Secrets | `pnpm scan:secrets` | No secret-shaped values in tracked files or the built bundle |

CI (`.github/workflows/ci.yml`) runs install, typecheck, lint, tests and the web build against Postgres and Valkey services.

## 16. Deployment (Render + Vercel)

| Piece | Where | Notes |
| --- | --- | --- |
| API `cava-api` | Render web service (blueprint in `render.yaml`) | Build `pnpm --filter @cava/api build`, start `pnpm --filter @cava/api start`, health `/api/v1/health/live`, `GRAPH_PATH=data/graphs/osm-kolkata-v1.json` |
| Redis | Render Key Value `cava-kv`, or any Redis URL | Optional; the API degrades without it |
| Database | Supabase Postgres | Apply migrations with `pnpm migrate` |
| Web `cava-web` | Vercel, root `vercel.json` | Install `corepack enable && pnpm install --frozen-lockfile`, build `pnpm --filter @cava/web build`, output `apps/web/out` |

Order: migrate the database → deploy the API and set its environment → deploy the web app with `NEXT_PUBLIC_*` → add the Vercel origin to the Auth0 callback, logout and web origin lists and to the API's `CORS_ORIGIN` → smoke test `/health/ready` and a sign-in. CLI deploys (`render`, `vercel`) come later.

## 17. Configuration reference

**API** (`apps/api/.env`)

| Name | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `REDIS_URL` | Redis URL (optional) |
| `AUTH0_DOMAIN`, `AUTH0_AUDIENCE` | Auth0 tenant and API identifier |
| `AUTH0_EMAIL_CLAIM`, `AUTH0_EMAIL_VERIFIED_CLAIM` | Namespaced claims from the Post-Login Action (defaults provided) |
| `CORS_ORIGIN` | Comma-separated allowed web origins |
| `GRAPH_PATH` | Road network file |
| `PORT`, `LOG_LEVEL`, `NODE_ENV` | Runtime |

**Web** (`apps/web/.env.local`). All values are public by design.

| Name | Meaning |
| --- | --- |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL` | API origin and WebSocket URL |
| `NEXT_PUBLIC_AUTH0_DOMAIN`, `NEXT_PUBLIC_AUTH0_CLIENT_ID`, `NEXT_PUBLIC_AUTH0_AUDIENCE` | Auth0 SPA settings |
| `NEXT_PUBLIC_AUTH0_DB_FALLBACK` | Show "or use email" on the sign-in page |

## 18. API at a glance

Base path `/api/v1`. Bearer Auth0 access token on every route except health. Errors use one envelope: `{ "error": { "code", "message", "details", "requestId" } }`.

| Area | Routes |
| --- | --- |
| Identity | `GET /me` · `GET/POST /users` · `PATCH /users/:id` · `PUT /vehicles/:id/driver` |
| Fleet and orders | `GET/POST /vehicles` · `PATCH /vehicles/:id` · `GET/POST /orders` · `PATCH/DELETE /orders/:id` |
| Planning | `POST /plans/suggest` · `GET /plans/current` · `GET /plans/:id` · `PATCH /plans/:id/moves` · `POST /plans/:id/discard` · `POST /plans/:id/confirm` · `GET /plans/:id/compare` |
| Routing | `GET /plans/:id/vehicles/:vid/route` · `GET /plans/:id/vehicles/:vid/trace` |
| Day of delivery | `GET /driver/stops` · `POST /orders/:id/delivered` · `POST /vehicles/:id/breakdown` · `POST /incidents/:id/repaired` |
| Overview | `GET /dashboard` · `GET /audit` · `GET /health/live` · `GET /health/ready` |

Full contract: [docs/15-api-contract.md](docs/15-api-contract.md). Events: [docs/16-real-time-events.md](docs/16-real-time-events.md).

## 19. Honest limits

- Travel times are estimates from road-class speeds, not live traffic.
- Time windows are recorded and warned about, not enforced.
- One road network per API instance (choose it with `GRAPH_PATH`).
- At most 40 orders and 8 vehicles per planning run.
- The landing page animation runs on a simulated grid; the working app uses real roads.

## 20. Team, credits and licences

**Team Innoventix**: Tiyasa Banerjee, Neha Ghorai, Sambit Das, Soumyajit Mondal.

- Road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the Open Database Licence. The graph files in `data/graphs/osm-*` are derived from it.
- Basemap tiles © [CARTO](https://carto.com/attributions).
- Map components from [mapcn](https://www.mapcn.dev) on [MapLibre GL JS](https://maplibre.org).
- Demo customers, plates and people are fictional. The addresses are real Kolkata localities.
