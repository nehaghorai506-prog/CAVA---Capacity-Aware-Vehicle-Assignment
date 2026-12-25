# 06 — Non-functional requirements

## Purpose

Set how fast, safe, reliable, usable and maintainable CAVA must be. Each target is measurable and has a test.

## Depends on

[04-scope-and-phases.md](04-scope-and-phases.md), [05-functional-requirements.md](05-functional-requirements.md).

## Main content

### Reading the targets

A target is not a result. API performance targets apply to a warm Render free instance (0.1 CPU, 512 MB RAM — R1) unless stated. Static frontend assets are served by Vercel (R23); browser timings name the Vercel deployment. The cold-start delay is handled separately in NFR-006. Tests measure against a local environment that is at least as constrained where possible; a local result is labelled as local, not as Render or Vercel evidence.

### Performance

| ID | Requirement | Target | How verified | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| NFR-001 | Warm read requests must feel quick. | p95 ≤ 500 ms for list requests of 40 orders; p95 ≤ 1 000 ms for writes, excluding TLS and cold start. | API benchmark in TC-095; logs record `durationMs`. | US-007 | TC-095 |
| NFR-002 | Planning must finish or stop within a bounded time. | Demo dataset p95 ≤ 5 s; hard planning cap 4 000 ms plus ≤ 1 500 ms overhead; over-limit input returns 422 before starting. | TC-038, TC-026, TC-096. | US-008 | TC-038, TC-026, TC-096 |
| NFR-003 | Confirmation must be fast and atomic. | p95 ≤ 1 200 ms warm. | TC-031 timing plus logs. | US-011 | TC-031 |
| NFR-004 | Routing must be bounded. | p95 ≤ 300 ms per vehicle route on the 81-node simulated graph; trace response ≤ 250 KB. | TC-040, TC-041. | US-015 | TC-040, TC-041 |
| NFR-005 | Live events must arrive quickly. | p95 ≤ 2 s from database commit to permitted client while connected. | TC-061. | US-020 | TC-061 |

### Reliability and recovery

| ID | Format | Requirement | How verified | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| NFR-006 | Recovery | No committed data may be lost on API restart, cache restart or Render cold start. After a request wakes a sleeping service, the UI must show a waking state and usable screens must load within 90 s. | TC-063, TC-091; restart drill. | US-021 | TC-063, TC-091 |
| NFR-007 | Capacity safety | There must be zero confirmed or stored draft vehicle loads above `capacity_kg`. This is a correctness invariant, not a percentage target. | TC-020, TC-023, TC-029, TC-032, TC-100. | US-011 | TC-020, TC-023, TC-029, TC-032, TC-100 |
| NFR-020 | Cache budget | Redis is optional for correctness. The app must keep working for reads, drafts and confirmation when Redis is empty or down. Cache usage target ≤ 20 MB of the 25 MB free instance; every key has a TTL ≤ 1 h except rate-limit windows ≤ 15 min. | TC-063; key audit in Doc 22. | US-021 | TC-063 |
| NFR-021 | Database budget | Pilot database size target ≤ 100 MB against the 500 MB Supabase Free quota. | TC-090 readiness/metrics; SQL size query. | US-026 | TC-090 |
| NFR-015 | Backup | A manual export/restore procedure must exist and be run before every demo. Automatic backups are not assumed on free tiers. | TC-092. | US-026 | TC-092 |

### Security and privacy

| ID | Requirement | Target | How verified | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| NFR-008 | Authorisation must be enforced on the server for every protected REST endpoint and every WebSocket subscription. A driver must receive zero rows and zero events for another vehicle. | Zero unauthorised successes in tests, including changed IDs. | TC-005, TC-006, TC-007, TC-008, TC-052, TC-060, TC-080, TC-081. | US-024 | TC-005, TC-006, TC-007, TC-008, TC-052, TC-060, TC-080, TC-081 |
| NFR-009 | Transport and tokens must be protected. | HTTPS/WSS only outside localhost; Auth0 API access token lifetime ≤ 15 min; rotating refresh tokens with reuse detection; JWT never placed in a URL or query string; no secret in the browser bundle or logs; Auth0 client secret and Management API secrets stay server-side. | TC-002, TC-003, TC-060, TC-074, TC-080, TC-082. | US-024 | TC-002, TC-003, TC-060, TC-074, TC-080, TC-082 |
| NFR-010 | Personal data must be minimised and redacted. | Logs never contain passwords, tokens, auth headers, full addresses or customer names; only IDs and counts. | TC-074. | US-024 | TC-074 |
| NFR-018 | Abuse must be rate-limited. | Sign-in attempts 10/min/IP via Supabase; API writes 120/min/user and suggestion 5/min/user at the Node layer; excess returns 429 with `Retry-After`. | TC-083. | US-024 | TC-083 |
| NFR-019 | Conflicting writes must be detected. | Every mutable entity carries a version; stale mutation returns 409; no silent overwrite. | TC-033, TC-036. | US-025 | TC-033, TC-036 |

### Usability and accessibility

| ID | Requirement | Target | How verified | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| NFR-011 | Main screens should meet WCAG 2.2 AA practices for the pilot. | Keyboard reachable controls, visible focus, 4.5:1 text contrast, status not shown by colour alone, reduced motion respected. | TC-044, TC-084; design.md contrast table. | US-022 | TC-044, TC-084 |
| NFR-012 | Layouts must work at phone and desk widths. | Driver view usable at 360 px wide; coordinator screens usable at 1280 px and above without horizontal page scroll. | TC-085. | US-016 | TC-085 |
| NFR-013 | Supported browsers must be named. | Current and previous major versions of Chrome, Edge, Firefox and Safari; WebGL2 needed for map animation; non-WebGL map fallback is a list plus static path summary. | TC-085; manual check in release checklist. | US-016 | TC-085 |

### Maintainability and operations

| ID | Requirement | Target | How verified | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| NFR-014 | The service must be observable. | JSON logs to stdout with `requestId`, `event`, `durationMs`, `outcome`; no secrets. `/health/live` and `/health/ready` exist. | TC-074, TC-090. | US-026 | TC-074, TC-090 |
| NFR-016 | Code must be type-safe and modular. | TypeScript strict; domain rules and algorithms in pure functions with no HTTP or database imports; shared types in one package. | TC-094; review checklist. | US-027 | TC-094 |
| NFR-017 | Tests must cover every requirement. | Unit + integration + E2E + UAT per Doc 24; ≥ 80% line coverage in domain and algorithm packages (not the whole repo). | TC-094; traceability matrix has no empty cell. | US-027 | TC-094 |
| NFR-022 | The demo must not depend on paid services. | Demo flow works with simulated graph and no paid traffic service; no paid API key required. | TC-093; demo dry run. | US-027 | TC-093 |

### Design constraints from hosting

- Render Free web services (the API) use 0.1 CPU and 512 MB RAM (R1). Planning must not allocate large matrices; see Doc 19. The static frontend is on Vercel.
- A Free service sleeps after 15 minutes without inbound HTTP or WebSocket messages and wakes in about 1 minute (R1). The UI must treat a cold start as expected, not as a crash.
- Free Render Key Value has 25 MB and 50 connections, is in-memory only, and loses data on restart (R1, R2, R3). This is why Redis is not a source of truth.
- Supabase Free has 500 MB database, shared CPU, 500 MB RAM, 5 GB egress, and pauses after a week of low activity (R5, R6). The demo project must be opened or used regularly.
- Supabase Free includes 2 million Realtime messages and 200 peak connections (R5), but CAVA does not use Supabase Realtime for app events. The Node server owns WebSockets.
- Auth0 Free supports up to 25,000 monthly active users and unlimited social connections (R20). Auth0 signs users in; CAVA still stores its own roles and audit rows.

### Performance budget summary

| Operation | Target | Hard limit |
| --- | --- | --- |
| GA suggest, demo 6 orders / 3 vehicles | p95 ≤ 5 s warm | 4 000 ms GA + 1 500 ms overhead |
| GA input | — | 40 orders, 8 vehicles |
| Confirm plan | p95 ≤ 1.2 s | 5 s timeout → 503/500 with retry |
| Route request | p95 ≤ 300 ms | 2 s; trace ≤ 250 KB |
| Live event | p95 ≤ 2 s | UI resync on reconnect |
| WebSocket message | — | 16 KB server→client in pilot; larger changes trigger resync |
| Redis payload | — | ≤ 20 MB total, ≤ 64 KB per draft cache entry |

### What is not promised

- No uptime SLA. Free instances may restart at any time and are not for production (R1).
- No guarantee that the genetic algorithm finds the best possible plan. It returns the best plan found in the budget.
- No live traffic and no real-road accuracy in Phase 2.
- No automatic backups on free tiers.
- No measured user-time savings. The brief's targets are planned checks.

## Decisions

| ID | Decision |
| --- | --- |
| D-21 | Performance targets apply to a warm instance; cold start has its own UX requirement. |
| D-22 | Redis failures degrade features, not correctness. |
| D-23 | Coverage target applies to domain and algorithm packages, not generated UI code. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-21 | 0.1 CPU can run a 48-population GA within 4 s for 40 orders. This is a design target; it must be measured, and input limits reduced if false. |
| A-22 | Auth0 and the Supabase project are available and the Supabase Free project is not paused during the demo. |
| A-23 | A single API instance serves all WebSocket clients; no cross-instance fan-out is needed on free hosting. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-21 | Is 5 s acceptable for a suggestion, or should the UI block longer with progress? | 5 s plus a "Planning…" state and cancel-safe timeout. |
| OQ-22 | What level of uptime is expected after the pilot? | None on free tiers; move to paid before real use. |
| OQ-23 | Should audit rows be deleted after 90 days? | Keep for pilot; manual cleanup later. |

## Done checklist

- [x] Each NFR has a numeric target or a binary invariant.
- [x] Hosting limits are cited and turned into product behaviour.
- [x] Security, privacy and driver isolation are testable.
- [x] Cold start and cache loss are treated as expected conditions.
- [x] No uptime or performance result is claimed before measurement.
