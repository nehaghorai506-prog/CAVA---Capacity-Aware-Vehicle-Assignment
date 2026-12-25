# 12 — System architecture

## Purpose

Show how the browser, Auth0, the Node API, Supabase Postgres, Redis and the map fit together, and where each rule is enforced.

## Depends on

Documents 04–11 and [design.md](design.md).

## Main content

### Context

```mermaid
flowchart LR
    U[Coordinator / Admin / Driver] -->|HTTPS| WEB[Next.js static SPA<br/>Vercel Hobby]
    WEB -->|OIDC redirect + tokens| AUTH0[Auth0 tenant<br/>Google social + optional DB]
    WEB -->|REST /api/v1 + Bearer access token| API[Node.js + TypeScript API<br/>Render Free Web Service]
    WEB <-->|WSS + auth frame| API
    AUTH0 -.->|ID token via Supabase Third-Party Auth| SUPA[(Supabase<br/>Postgres + Data API)]
    API -->|SQL over TLS, pooled| SUPA
    API -->|cache, rate limits, short state| KV[(Render Key Value<br/>Redis-compatible, 25 MB)]
    WEB -->|lazy tiles/graph assets local| WEB
```

**Solid lines are the normal CAVA path.** The dotted Auth0 → Supabase path exists because the Supabase project's Third-Party Auth integration is enabled (D-06). CAVA does not use the Supabase Data API from the browser for application data in the pilot; it remains locked down by default-deny RLS and revoked table privileges. Auth0 is still the identity provider for both paths, so CAVA can add RLS-protected reads later without changing identity.

### Responsibilities

| Part | Owns | Must not own |
| --- | --- | --- |
| Next.js SPA (`apps/web`) | Screens, Auth0 redirect, token retrieval, local UI state, WebSocket client, map and animation rendering | Business rules, capacity checks, role decisions, DB credentials |
| Auth0 | Sign-in, Google federation, token signing, refresh rotation, Universal Login | CAVA roles or business permissions |
| Node API (`apps/api`) | Auth token verification, RBAC, validation, capacity rules, GA, Dijkstra, transactions, WebSocket hub, audit, logging | Long-running background jobs beyond one request |
| Supabase Postgres | Permanent records, constraints, transactions, RLS for direct Data API | Application UI logic |
| Render Key Value | Cache of drafts/routes/user lookup, rate-limit counters, short-lived planning metadata | Source of truth for drafts, assignments or audit |
| Vercel (Hobby) | Serving the static Next.js export from `apps/web/out` | Server-side secrets, SSR sessions, Next.js functions or a Render static site |
| Render Free Web Service | Running the API and WebSockets on one instance | Background workers or cron (not available free) |

### Chosen stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js App Router, static export, React, TypeScript, Tailwind CSS, shadcn/ui, mapcn on MapLibre GL |
| Identity | Auth0 SPA application (Authorization Code + PKCE), Google social connection, optional database connection |
| API | Node.js, TypeScript, Fastify, `ws`, `jose`, `pg`, `zod`, `ioredis`, `pino` |
| Database | Supabase Postgres (direct SQL from API, pooled) |
| Cache | Render Key Value (Valkey/Redis-compatible) |
| Planning | Genetic algorithm in TypeScript inside the API process |
| Routing | Dijkstra over a versioned graph file; simulated 9×9 grid in Phase 2 |
| Maps | mapcn on MapLibre GL; blank canvas with simulated grid in Phase 2 |
| Hosting | Vercel Hobby (static Next.js frontend) + one Render free web service + one Render free Key Value; Supabase Free project; Auth0 Free tenant |

### Internal API shape

```mermaid
flowchart TD
    R[REST request / WS auth frame] --> A[Auth middleware<br/>verify Auth0 token, load active profile]
    A --> P[RBAC guard<br/>role + ownership]
    P --> V[Zod validation<br/>payload + version]
    V --> S[Domain service]
    S --> DB[(Postgres transaction)]
    S --> RD[(Redis cache / limiter, optional)]
    S --> GA[GA planner or Dijkstra engine]
    S --> AU[Audit writer]
    DB --> S
    S --> E[WS hub]
    E --> C[Permitted rooms only]
```

Every mutation runs in one of these layers in this order: authenticate → authorise → validate → load current state → enforce business rule in a transaction → write audit → commit → publish best-effort event to WebSocket rooms → respond. The database commit is success. An event send failure never rolls back committed data; clients resync on reconnect.

### Module map (proposed repository)

```text
cava/
  apps/
    web/                         # Next.js static export
      src/app/                   # routes: sign in, callback, dashboard, fleet, orders, ...
      src/components/ui/         # shadcn + mapcn map.tsx
      src/components/domain/     # LoadRail, DraftVehicleCard, RoutePlayer, ...
      src/components/brand/      # optional Three.js sign-in stage, Lenis ledger
      src/lib/                   # api client, auth0 wrapper, ws client, formatters
      src/styles/tokens.css
      next.config.ts             # output: "export"
    api/
      src/server.ts
      src/config.ts
      src/plugins/               # auth, cors, request-id, error handler
      src/routes/                # REST route registration
      src/middleware/            # requireRole, requireOwnVehicle
      src/domain/                # orders, vehicles, plans, driver, breakdown rules
      src/services/              # transactions, audit, dashboard, user linking
      src/algorithms/            # ga/, greedy/, dijkstra/, graph loader
      src/ws/                    # hub, rooms, event serialisers
      src/db/                    # pool, migrations runner helper, queries
      test/
  packages/
    shared/                      # Zod schemas, DTOs, IDs, error codes, shared constants
  data/
    graphs/demo-grid-v1.json     # simulated grid + metadata + hash
  supabase/
    migrations/                  # SQL schema, functions, RLS, seed reference data
    config.toml                  # local Supabase config; hosted Auth0 uses Dashboard
  scripts/
    seed-demo.ts
    export-backup.ts
    check-db-size.ts
  docs/
  vercel.json                    # Vercel build/output + security headers for apps/web
  render.yaml                    # optional Render blueprint for API + Key Value only
  pnpm-workspace.yaml
```

The frontend and backend are separate apps with separate build and deploy commands. `packages/shared` prevents schema drift between them. No application code exists yet; this tree is the target for Document 27.

### Request path example: confirm plan

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Auth0
    participant API as Node API
    participant DB as Supabase Postgres
    participant KV as Render Key Value
    participant WS as WS hub

    B->>A: getAccessTokenSilently()
    A-->>B: access token (aud = CAVA API)
    B->>API: POST /plans/{id}/confirm + Bearer token + version
    API->>API: verify iss/aud/exp/alg via Auth0 JWKS
    API->>DB: SELECT profile WHERE auth0_sub = sub AND is_active
    API->>DB: BEGIN; advisory lock service_date
    API->>DB: SELECT draft FOR UPDATE; check version, fingerprint, status
    API->>DB: lock vehicles; SUM(order weight) per vehicle; compare capacity
    API->>DB: supersede old plan; confirm draft; update orders; write loads/audit; COMMIT
    API->>KV: invalidate draft/route cache keys (optional)
    API->>WS: publish EVT-007 scoped payloads
    WS-->>B: plan.confirmed (coordinator) / own stops (driver)
    API-->>B: 200 { data: confirmed plan }
```

### Auth0 in the architecture

- Auth0 is the only component that checks a password or a Google login. CAVA never sees a password.
- The SPA uses the Auth0 SPA SDK (`@auth0/auth0-react`) with Authorization Code + PKCE. It requests an **API access token** for `AUTH0_AUDIENCE`, used only against the Node API and WebSocket.
- The Supabase Third-Party Auth integration accepts Auth0 **ID tokens** with the literal claim `role: "authenticated"` and resolves the tenant's signing keys. CAVA's server does not use this path for its own SQL connection.
- The API trusts the token's `sub` only as an identity key. The CAVA role always comes from `profiles.role`, so disabling a user or changing a role takes effect on the next request without waiting for a token to expire. Details: Document 17.
- Auth0 Management API is not needed for normal sign-in or for role changes. Admin user creation is a CAVA profile pre-provisioning step; the Auth0 identity binds on first verified sign-in.

### Data ownership and consistency

| Data | Source of truth | Cache | Notes |
| --- | --- | --- | --- |
| Profiles, roles, driver links | Postgres | none | Role checked per request |
| Vehicles, orders | Postgres | none | Version column for optimistic locking |
| Plans, stops, loads, unassigned | Postgres | draft summary in Redis ≤ 30 min | Redis never required |
| Draft move display | Postgres | `plan:draft:{date}` | Cache-aside; rebuild from DB on miss |
| Route + trace | Deterministic graph computation | `route:{planId}:{vehicleId}` ≤ 1 h | Recomputable from graph file version |
| Rate-limit counters | Redis | none | In-process fallback if Redis is down |
| WebSocket rooms | API process memory | none | Single instance; reconnect + REST resync |
| Audit | Postgres | none | Append-only |
| Auth identity | Auth0 | API JWKS cache | Key rotation may take time to appear |

### Synchronisation model

1. Every committed mutation publishes an event to permitted rooms.
2. Events are hints, not the source of truth. Each event carries entity IDs and a small payload.
3. The client updates from the event when it can, and otherwise refetches the affected REST resource.
4. On reconnect, the client refetches a snapshot before applying new events. No event replay log exists.
5. The driver room is derived from the vehicle linked to the driver's profile at auth time. A relink closes that socket and requires reconnect.

### Failure boundaries

- **Auth0 down:** new sign-ins fail; existing API tokens remain valid until expiry (≤ 15 min); role checks still require Postgres.
- **Postgres down:** writes and protected reads fail; health readiness returns 503. WebSocket connects but sends a degraded state.
- **Redis down:** reads and writes continue; rate limiting falls back to the API process; route/draft cache misses rebuild from Postgres or graph.
- **API asleep:** first request or WebSocket wakes it in about 1 minute (R1); UI shows waking state and retries.
- **API restart:** WebSocket clients reconnect; in-memory rooms are lost; Postgres and Auth0 are unaffected. A planning run cut off by restart leaves no draft and is marked failed in `planning_jobs` if the row was written before starting.

### Deployment topology

```mermaid
flowchart LR
    subgraph Vercel
      WEB[Project cava-web<br/>Static Next.js export]
    end
    subgraph Render
      API[Web Service: cava-api<br/>0.1 CPU / 512 MB]
      KV[(Key Value: cava-kv<br/>25 MB, no persistence)]
      API -->|internal URL, same region| KV
    end
    subgraph Auth0
      T[Tenant dev-c2ahg5e8qz7sbd55.jp<br/>SPA + Google + API]
    end
    subgraph Supabase
      P[(Postgres project<br/>500 MB free)]
    end
    Browser --> WEB
    Browser --> T
    Browser -->|REST + WSS| API
    API -->|pooler/TLS| P
```

The Vercel static frontend avoids a second Render free web service. Only `cava-api` consumes the 750 free instance hours; one always-on service for 31 days is about 744 hours, so there is almost no spare budget for a second always-on free compute service (R1). Vercel serves the build output from `apps/web/out`.

### Architecture constraints

- No paid traffic service; Phase 2 graph and blank map canvas need no API key.
- No free background worker; no cron dependency for correctness.
- Single API instance: no Redis pub/sub needed for WebSocket fan-out. If the API ever scales to more than one instance, add Redis pub/sub or a shared bus first (future).
- The database is the only permanent store. Local filesystem is ephemeral on Render (R1).
- Max 40 orders and 8 vehicles per planning run; 10-connection DB pool; 512 MB instance RAM. Graph and GA data structures must stay small.

## Decisions

| ID | Decision |
| --- | --- |
| D-38 | Next.js is statically exported; there is no Next.js server or route handler in production. |
| D-39 | Fastify, `ws`, `jose`, `pg`, `zod`, `ioredis`, `pino` are the API libraries. |
| D-40 | The API uses direct pooled SQL to Supabase; the browser never uses Supabase Data API for app data. |
| D-41 | Events are best-effort hints; Postgres is truth and reconnect resyncs by REST. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-23 | A single API instance serves all WebSocket clients. |
| A-37 | Supabase pooler connection remains available and stable enough for a 10-connection pool. |
| A-38 | The Auth0 tenant signing keys are RS256 and exposed through OIDC discovery. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-42 | Should Phase 3 add RLS-protected browser reads through Supabase Data API? | No; keep the API as the single data path. |
| OQ-43 | Will the team use a Render Blueprint (`render.yaml`) or dashboard setup for the API and Key Value? | Blueprint for API + KV only; secrets in Render dashboard. Vercel is configured separately. |
| OQ-44 | Should the API use Supabase's Supavisor transaction pooler or direct connection? | Pooler on port 6543 if supported by the project; verify connection limits. |

## Done checklist

- [x] Every part of the stack has a clear responsibility.
- [x] Auth0, Supabase Third-Party Auth and Node RBAC roles are separated.
- [x] Source-of-truth and cache ownership are explicit.
- [x] Proposed separate folder structure for frontend and backend exists.
- [x] Free-tier limits shape the topology.
- [x] No browser access to application tables in the pilot.
