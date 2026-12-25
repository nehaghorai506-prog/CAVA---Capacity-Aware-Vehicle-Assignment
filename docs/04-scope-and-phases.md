# 04 — Scope and phases

## Purpose

Set what is inside and outside each release, and settle the scope conflict in the source material.

## Depends on

[01-product-vision.md](01-product-vision.md), [02-research-and-evidence.md](02-research-and-evidence.md), [03-users-and-roles.md](03-users-and-roles.md).

## Main content

### The scope conflict, settled

The brief contains two statements:

1. Assignment 5 placed advanced optimisation and alternate routing outside the first prototype.
2. The demo and daily flow include Dijkstra, animated paths and breakdown re-planning. The brief calls this a "second iteration added to the prototype".

**Resolution (D-01):** build the demo in two increments.

- **Phase 1 — Safe allocation:** accounts, vehicles, orders, genetic-algorithm planning, manual moves, confirmation, driver stops, live sync, dashboard.
- **Phase 2 — Route and recover:** simulated road graph, Dijkstra routes and animation, breakdown recovery and re-plan.
- **Demo build = Phase 1 + Phase 2.**
- **Phase 3 — Real roads and enforcement:** OpenStreetMap-derived graph, time-window fitness, larger limits. Later.

This keeps Assignment 5's caution (no complex routing in the very first prototype) while meeting the brief's full demo.

### Release table

| Capability | Phase 1 | Phase 2 | Phase 3 | Notes |
| --- | --- | --- | --- | --- |
| Sign in, roles, user management | Yes | — | — | Auth0 (Google), API RBAC; Supabase Third-Party Auth enabled for ID tokens |
| Vehicles and orders | Yes | — | — | Integer kg; validation |
| Genetic algorithm load planning | Yes | Route-aware fitness | More orders | Capacity hard limit from the start |
| Greedy baseline comparison | Yes | Recompute on graph | — | FR-036 |
| Manual draft moves and overload block | Yes | — | — | FR-033 |
| Confirm plan and re-plan | Yes | Breakdown re-plan | — | FR-034, FR-035 |
| Driver stop list and delivered button | Yes | — | — | Own stops only |
| Live WebSocket updates | Yes | Route events not needed | — | EVT table |
| Dashboard and alerts | Yes | Breakdown alerts | — | FR-080–FR-082 |
| Simulated road graph and Dijkstra | No | Yes | — | D-02 |
| Animated path search on map | No | Yes | — | FR-041 |
| Breakdown recovery | No | Yes | — | FR-052, FR-060, FR-061 |
| Real OSM road graph | No | No | Yes | Attribution required |
| Time-window enforcement | Warn only | Warn only | Yes | D-03 |
| Driver GPS tracking | No | No | No | Out of scope |
| Live traffic | No | No | No | Out of scope |
| Customer notifications | No | No | No | Out of scope |
| Native mobile app | No | No | No | Phone browser only |

### Phase 0 — Foundation (before feature work)

**Outcome:** a deployable shell with no delivery features.

- Repository with `apps/web`, `apps/api`, `packages/shared`, `supabase`.
- Local Postgres and Redis.
- CI: typecheck, lint, unit tests.
- Empty Next.js app builds as a static export and deploys on Vercel.
- API deploys with `/health/live` and `/health/ready`.
- Database migration tool works forward and on a fresh database.

**Exit:** a signed-in user can call `GET /me` and see a stub profile in a deployed environment.

### Phase 1 — Safe allocation (MVP)

**Outcome:** the coordinator can run a day for 5–40 orders and up to 8 vehicles, without routing.

**In scope**
- FR-001 to FR-005 (identity and users).
- FR-010 to FR-013 (vehicles).
- FR-020 to FR-024 (orders).
- FR-030 to FR-038 (planning with estimated distance).
- FR-050, FR-051 (driver stops and delivered).
- FR-070, FR-071 (live updates and resync).
- FR-080 to FR-082 (dashboard).
- FR-090 to FR-092 (audit, health, seed).
- Breakdown can be reported; in Phase 1 it releases orders but full re-plan flow and route view are Phase 2. To avoid a half-feature, the team may enable FR-052/FR-060 in Phase 2. Phase 1 exit demo uses no breakdown.

**Fitness distance basis:** straight-line haversine distance × 1.3 as a labelled road estimate. The factor is an assumption (A-15), not measured road data.

**Exit**
- Demo data loads.
- Suggestion returns a capacity-safe draft.
- An overloaded move is refused.
- Confirmation works atomically.
- A driver sees only their stops.
- A delivery updates the coordinator's dashboard live.
- TC-001 to TC-038, TC-050, TC-060 to TC-095 in the Phase 1 subset pass.

### Phase 2 — Route and recover

**Outcome:** every confirmed stop has a simulated road path; the search is shown; a breakdown can be recovered.

**In scope**
- FR-040 to FR-043 (Dijkstra and animation data).
- FR-052, FR-060, FR-061 (breakdown and repair).
- FR-035 re-plan from a breakdown, including unassigned reasons.
- Route-aware GA fitness using graph distances (distance matrix precomputed with Dijkstra).
- Map screen, animation and fallback.
- TC-040 to TC-044, TC-051 to TC-054, map/E2E tests.

**Out of scope**
- Real streets as the routing basis. Basemap tiles are not used for simulated grid labels beyond the blank canvas.
- Live traffic.
- Time-window penalties.

**Exit**
- Demo script in [28-demo-script-and-seed-data.md](28-demo-script-and-seed-data.md) runs end to end.
- Dijkstra trace animates for Van A.
- Van B breakdown returns O1 and O3 to pending.
- Re-plan puts O3 in Auto C and flags O1.

### Phase 3 — Real roads and enforcement (later)

**Outcome:** CAVA routes on real roads for one selected city area and respects time windows.

**Candidate scope**
- OSM-derived road graph for a chosen area.
- OSM attribution on the map and in docs.
- Time-window penalty in fitness and warnings at confirmation.
- Larger order limits, possibly a paid instance and worker.
- Manual backup schedule.
- Real depot city selected with the team.

**Explicitly still out:** live traffic, GPS tracking, customer notifications, payments, multi-tenancy.

### Feature-by-feature boundary

| Feature | In demo? | Phase | Reason |
| --- | --- | --- | --- |
| Capacity-safe allocation | Yes | 1 | Core problem, E-01 |
| Manual override of suggestion | Yes | 1 | Coordinator owns the decision |
| Confirmation gate | Yes | 1 | Hard rule |
| Driver live stop list | Yes | 1 | Core daily flow |
| User management and RBAC | Yes | 1 | Needed for roles |
| Estimated distance | Yes | 1 | Simple, transparent baseline |
| Simulated Dijkstra routing | Yes | 2 | Brief demo; no paid traffic |
| Route search animation | Yes | 2 | Brief demo |
| Breakdown recovery | Yes | 2 | Brief daily flow |
| Real roads | No | 3 | Data source and licence work |
| Time-window enforcement | No | 3 | Listed as later in brief |
| Driver GPS | No | Never in this plan | Not requested for pilot |
| Customer notifications | No | Never in this plan | Not requested for pilot |

### Scope guardrails

- Every Phase 1 story can ship without map tiles, routing, or Redis persistence.
- Redis is never the only copy of a draft. A cache loss must not block confirmation (BR-015, NFR-020).
- No free background worker is assumed. Planning and routing run in the API request (D-07).
- No phase adds a second always-on free web service. Next.js is statically exported (D-05).
- Adding an "advanced" feature to Phase 2 requires removing something else or moving the exit date.

## Decisions

| ID | Decision |
| --- | --- |
| D-01 | Phase 1 + Phase 2 form the demo scope. |
| D-02 | Phase 2 routing is simulated. Phase 3 is real OSM. |
| D-03 | Time windows are recorded only until Phase 3. |
| D-07 | No background worker; inline planning and routing. |
| D-15 | Phase 1 uses haversine × 1.3 as a labelled estimated distance. |

## Assumptions

| ID | Assumption | If wrong |
| --- | --- | --- |
| A-01 | 5–40 orders and up to 8 vehicles per day. | Limits and performance targets change. |
| A-15 | A 1.3 road factor is a reasonable estimate for Phase 1. | Plans improve when Phase 2 uses graph distances; show basis in UI. |
| A-16 | The demo can be completed in one continuous session after the API is warm. | Use the cold-start step in the demo script. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-14 | Should breakdown reporting appear in Phase 1 or wait for Phase 2? | Wait for Phase 2 so the feature is complete. |
| OQ-15 | Does the evaluation count as Phase 2 exit or a separate activity? | Separate planned activity, after Phase 2. |
| OQ-16 | Which city area for Phase 3? | Open; not needed for demo. |

## Done checklist

- [x] The Assignment 5 conflict has a written resolution.
- [x] Each phase has an outcome and an exit test.
- [x] In-scope and out-of-scope items are explicit.
- [x] No paid service is needed for the demo.
- [x] Later features do not leak into the demo as hidden promises.
