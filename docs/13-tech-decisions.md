# 13 — Tech decisions

## Purpose

Record why each major tool was chosen, what was rejected, and what remains unverified.

## Depends on

[12-system-architecture.md](12-system-architecture.md).

## Main content

### Decision log

| ADR | Decision | Alternatives rejected | Why | Consequence |
| --- | --- | --- | --- | --- |
| ADR-01 | **Next.js App Router with static export on Vercel** for the web app | Vite SPA; Next.js with SSR on a Node server; Render static site | Team confirmed Next.js and Vercel. Static export fits Vercel Hobby, removes frontend load from Render's single free service, and still supports client-side Auth0, WebSockets and mapcn. | No server actions, route handlers, Vercel Functions or secrets in Next.js. All data access is REST/WS from the browser. This changes the earlier Vite and Render static site lines (D-05, D-95). |
| ADR-02 | **Node.js + TypeScript + Fastify** for the API | Express; NestJS; Next.js API routes | Fastify has typed schemas, low overhead and clean plugin structure. Keeping the API separate gives one place for RBAC, transactions, GA and WS. Next.js API routes would make deployment heavier and mix UI and domain code. NestJS adds structure not needed for one small service. | One free web service. Separate `apps/api`. |
| ADR-03 | **Auth0** as identity provider | Supabase Auth; self-hosted auth; social login in app code | Team instruction. Auth0 handles Google and optional email/password through Universal Login, issues asymmetric JWTs and supports refresh rotation. Supabase Auth is no longer used for CAVA sign-in. | Two token types (API access token and ID token) must not be confused. Auth0 Free limit applies (R20). |
| ADR-04 | **Supabase Third-Party Auth with Auth0** | Custom OIDC integration; JWT translation; no integration | Already enabled in the project screenshot with Auth0 domain `dev-c2ahg5e8qz7sbd55.jp`. Supabase documents first-class Auth0 support. It accepts Auth0 ID tokens with literal `role: "authenticated"` (R8). | Auth0 Action must add `role: authenticated` to the **ID token** only. Supabase signing-key changes may take up to 30 minutes to propagate (R13). |
| ADR-05 | **Direct pooled Postgres** from the API (`pg`), not Supabase Data API for writes | Supabase JS client with service role; PostgREST RPC | Confirm plan needs a multi-statement transaction, row locks and a deferred capacity check. Direct SQL in one transaction is clearer and testable. | DB credentials stay server-side. RLS and revoked grants keep the Data API unavailable to browsers. |
| ADR-06 | **Role-based access in Node middleware + Postgres constraints** | Trust Auth0 role claims; RLS alone | Capacity and state rules span multiple rows and requests; RLS cannot express the workflow. Auth0 tokens prove identity only. CAVA role is loaded from `profiles` on each request. | Disable and role change take effect on next request. RLS remains a second line for direct Data API. |
| ADR-07 | **Google as the only Auth0 social connection**, with optional database fallback | Multiple social providers; passwordless email only | Team asked for Google only. Google covers most target users, and a database fallback supports demo accounts. | Google Cloud OAuth credentials must be configured; no GitHub/Facebook/Microsoft buttons. |
| ADR-08 | **Pre-provisioned CAVA users linked on first verified sign-in** | Open self-sign-up; Auth0 Management API auto-create; invitations | Staff tools must not grant access to any Google account that happens to sign in. Admin creates email + role; first Auth0 sign-in binds `sub`. | Admin must add the user before first sign-in. No Auth0 Management API secret is needed in Phase 1. |
| ADR-09 | **Genetic algorithm in TypeScript, run inline** | Python worker; paid queue; OR-Tools; greedy only | No free background worker (R1). GA is the requested planner and the dataset is small. A greedy baseline is seeded into the population. | Caps: 40 orders, 8 vehicles, 48 population, 120 generations, 4 s cap. GA is not guaranteed optimal. |
| ADR-10 | **Dijkstra in TypeScript over a versioned graph file** | A*; paid routing API; OSRM public demo; NetworkX service | Brief requires Dijkstra and an animated search. A small simulated graph is deterministic, needs no paid service and exposes the search order. | Phase 2 uses an 81-node grid labelled simulated. Real OSM graph is Phase 3. Public OSRM demo is rejected: third-party availability, usage limits and not a demo-safe dependency. |
| ADR-11 | **Phase 0/1 estimated distance, Phase 2 graph distance matrix** | Haversine only; Dijkstra inside every GA evaluation | Phase 1 needs no graph. Phase 2 precomputes shortest distances among depot and orders (≤ 42 sources) once per planning run, so GA does not call Dijkstra per chromosome. | Distance basis is shown in API and UI; never mix silently. |
| ADR-12 | **mapcn on MapLibre GL, blank canvas** | Google Maps; Mapbox GL; Leaflet; CARTO default tiles for simulated grid | mapcn is the team's chosen React/MapLibre component set. Blank canvas avoids implying real streets under a simulated graph and needs no tile API key. `MapRoute` and `RouteProgress` support progress animation (R11). | Must use Tailwind and shadcn; map layer paint uses literal colours (R12). mapcn components are copied into the repo. |
| ADR-13 | **Render Key Value (Valkey/Redis-compatible), in-memory only** | No cache; Upstash Redis; Redis Cloud | Same-region internal URL, Redis-compatible client, free 25 MB / 50 connections (R1, R2, R3). | No persistence. Cache-aside only. Rate limiting falls back in-process. No queue. |
| ADR-14 | **Vercel static frontend + one free Render web service + Render Key Value + Supabase Free + Auth0 Free** | Render static site for web; Railway; Fly.io; Render Postgres | Team chose Vercel for the frontend; Render hosts the API and cache; Supabase is the database. Render Free Postgres expires after 30 days (R1), so Supabase is the only permanent database. | API sleeps after 15 idle min and wakes in ~1 min. One Render free service consumes almost all 750 monthly instance hours. Vercel serves `apps/web/out`; the API is called directly from the browser. |
| ADR-15 | **No background worker, no cron dependency** | Render worker (not free); Vercel Cron/Functions; setTimeout queue in process; external scheduler | R1 confirms only Render web services, static sites, Postgres and Key Value have free instances, and Vercel is used only for static web output. | Planning and route computation happen during the request. A restart cancels an unfinished suggest; client retries. |
| ADR-16 | **Optimistic locking with integer versions + advisory lock per service date** | Last-write-wins; pessimistic locks for all edits | Two coordinators must not overwrite each other. Version checks catch edits; a short transaction advisory lock serialises confirms. | Stale requests return 409. UI reloads current state. |
| ADR-17 | **WebSocket hub in API process (`ws`)** | Supabase Realtime; polling only | Server-side room scoping is needed for driver isolation and simple single-instance hosting. Supabase Realtime is not used for app events; it is kept out to avoid a second auth/claim path. | Single API instance only. Reconnect + REST resync, no event replay. |
| ADR-18 | **Next.js static SPA with Auth0 SDK token storage in localStorage for pilot** | Memory-only tokens; backend-for-frontend cookie session | Memory-only loses the session on every reload unless silent auth works; third-party cookie blocking affects iframe renewal (R14). Refresh token rotation with persistent storage keeps drivers signed in. | XSS risk accepted with strict CSP, no third-party scripts, short token lifetime, rotating refresh tokens. Revisit before production. |
| ADR-19 | **Design direction "Night Depot: Smoke & Chalk"**: strict monochrome black/charcoal/white, neutral smoke field, blur-to-clear text reveals; Three.js and Lenis only on sign-in | Generic dark dashboard; coloured accent palette; global smooth scroll; no 3D | Team asked for smoky charcoal, black, maximum white and a monochrome system with text reveals. The direction has no hue and keeps daily screens quiet. | Text reveals use CSS + IntersectionObserver, not an extra library. Lazy Three.js chunk, static fallback, reduced-motion respected. Drop the enhancement if performance targets fail. |
| ADR-20 | **Tailwind CSS + shadcn/ui + lucide-react** | CSS Modules; MUI; Chakra | mapcn requires Tailwind and shadcn (R9, R10). shadcn code is owned locally and easy to theme with tokens. | Components are copied, not installed as a sealed kit. |

### Version policy

- Pin exact dependency versions in the lockfile when implementation starts. Do not write version numbers into these docs from memory.
- mapcn's current documentation lists `maplibre-gl@^6` as its dependency and requires a Tailwind + shadcn/ui project (R10). Check compatibility with the chosen Next.js/React version at build start.
- Next.js is used only for static export; deploy the output to Vercel and avoid features that require a server runtime (including Vercel Functions).
- Auth0 SDK choice: `@auth0/auth0-react` for React integration over the Auth0 SPA SDK. It must use Authorization Code + PKCE, not implicit flow.
- Node.js: use the current LTS at build start; Render supports native Node runtimes.

### Facts checked on 24 December 2026

| Fact | Source | Value used here |
| --- | --- | --- |
| Vercel Hobby (web) | R23, R24 | Static Next.js export; 100 deployments per day; 45-minute build limit per deployment; 100 MB source upload for CLI deployments; `NEXT_PUBLIC_` env baked at build; env change needs redeploy |
| Render free web service (API) | R1 | 0.1 CPU / 512 MB; sleeps after 15 min without inbound HTTP or WS message; wakes in ~1 minute; 750 instance hours per workspace per month; ephemeral disk |
| Render free workers/cron | R1 | Only web services, static sites, Postgres and Key Value have free instances; no free background worker |
| Render WebSocket idle rule | R4 | Inbound WebSocket messages count as traffic; first documented in a 24 Feb 2026 changelog |
| Render Key Value free | R1, R2, R3 | 25 MB, 50 connections, one per workspace, in-memory only, no persistence; Valkey 8 on new instances |
| Supabase Free | R5, R6 | 2 active projects, 500 MB DB, 5 GB egress, 1 GB storage, shared CPU/500 MB RAM; pauses after low activity over 7 days |
| Auth0 Free | R20 | Up to 25,000 MAU, unlimited social connections, 1 custom domain, no credit card |
| Auth0 + Supabase | R8, R13 | First-class Auth0 third-party integration; asymmetric JWT with `kid`; literal `role: authenticated` in ID token; HS256 and PS256 Auth0 algorithms unsupported; key rotation may take up to 30 minutes |
| Auth0 SPA SDK | R14 | PKCE; tokens in memory by default; localStorage opt-in has XSS risk; rotating refresh tokens need `offline_access` and tenant configuration |
| mapcn | R9–R12 | Copy-paste React map components on MapLibre GL; Tailwind + shadcn; blank canvas supported; `MapRoute` + `RouteProgress` for progress; CSS variables do not reach WebGL layers |

### What could not be verified

- Exact Vercel Hobby outbound bandwidth/fair-use allowance and whether the team's project meets Vercel Hobby plan terms. Check the Vercel dashboard; R23 does not list a bandwidth figure.
- Exact Render outbound bandwidth and build-minute allowances for the API's current workspace plan. Console limits were not accessible.
- Vercel `vercel.json` header/CSP behaviour on the chosen project must be verified after the first deploy. Render log retention period is not confirmed in R1.
- Exact Render free service behaviour under a very long WebSocket connection with only application heartbeats; the docs say inbound WS messages count, but a soak test is still required.
- Auth0 tenant's actual signing algorithm, token lifetimes, refresh rotation settings and Google connection configuration. The screenshot shows only the Supabase side.
- Whether the tenant domain `dev-c2ahg5e8qz7sbd55.jp` is a regional tenant domain that behaves like `*.jp.auth0.com` for OIDC discovery. Verify `https://dev-c2ahg5e8qz7sbd55.jp/.well-known/openid-configuration` from the tenant's docs page before coding.
- Auth0 Management API scopes on the free plan and whether the team wants admin-driven Auth0 user creation later.
- Supabase pooler connection limits on the Free plan and the best port for this project.
- Current Next.js, React, Fastify and mapcn version compatibility. Pin at build start.
- Actual GA speed on 0.1 CPU; the 4 s cap and population 48 are targets to test.
- Whether a 3-coordinator evaluation can be arranged.

### Rejected options in detail

- **Supabase Auth:** no longer the identity provider. Auth0 was requested and the Supabase side is already linked. Keeping both would create two user directories and two token checks.
- **Paid routing API (Google Directions, Mapbox, TomTom):** violates the no-paid-traffic rule and adds keys, quotas and terms to the demo.
- **OSRM public demo server:** useful for a later real-road test, but it is a shared community service with no availability promise and is not needed for Phase 2. Phase 3 should use a self-hosted or offline OSM-derived graph.
- **Render static site:** the team chose Vercel for the frontend, and the API already lives on Render. A second frontend host would split the runbook and CORS setup for no gain.
- **Render Postgres:** free databases expire after 30 days (R1). Supabase is the single permanent store per the brief.
- **Background worker or queue:** no free worker on Render; complexity is not justified at 40 orders.

## Decisions

The ADR table is the decision record (ADR-01 to ADR-20). Key IDs: D-05, D-06, D-07, D-11, D-38 to D-41.

## Assumptions

| ID | Assumption |
| --- | --- |
| A-39 | Auth0 Free plan is enough for the pilot and evaluation (far fewer than 25,000 MAU). |
| A-40 | Supabase Data API remains unused by the browser, so RLS policy work is limited to deny-by-default in the pilot. |
| A-41 | Tailwind and shadcn are acceptable frontend foundations because mapcn requires them. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-45 | Use memory-only Auth0 tokens and re-login on refresh, or localStorage for pilot persistence? | localStorage with rotation and CSP (OQ-37). |
| OQ-46 | Should admin user creation later call Auth0 Management API? | No in pilot; documented as an extension. |
| OQ-47 | Which package manager? | pnpm workspace; choose npm if the team prefers no extra tooling. |
| OQ-48 | Is a custom domain needed for Auth0? | No. |

## Done checklist

- [x] Every major technology has a reason and a rejected alternative.
- [x] Auth0/Supabase link and token split are explicit.
- [x] Free-tier facts are cited with dates.
- [x] Unverified items are listed instead of guessed.
- [x] Next.js vs Vite conflict is resolved in writing.
