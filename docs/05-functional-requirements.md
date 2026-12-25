# 05 — Functional requirements

## Purpose

List what CAVA must do. Each requirement is testable, has a priority, and links to a user story and a test.

## Depends on

[03-users-and-roles.md](03-users-and-roles.md), [04-scope-and-phases.md](04-scope-and-phases.md).

## Main content

### Reading the tables

- **Priority:** P0 = needed for the demo; P1 = needed for a safe pilot; P2 = later.
- **Phase:** Phase 1 safe allocation, Phase 2 routing and recovery.
- **Story / tests:** the identifiers are defined in [07-user-stories.md](07-user-stories.md) and [24-test-strategy.md](24-test-strategy.md). The full matrix is [traceability.md](traceability.md).

### A. Identity and users

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-001 | An active user must sign in through Auth0 (Google, or an optional email/password fallback) and receive an Auth0 session. The Home screen depends on the CAVA role in the user's profile. A verified Auth0 identity with no active CAVA profile must be refused. | All | 1 / P0 | US-001 | TC-001, TC-002 |
| FR-002 | A user must be able to sign out. After sign-out, the access token and WebSocket session must no longer work. | All | 1 / P0 | US-001 | TC-003 |
| FR-003 | An admin must be able to create a CAVA user record with email, name and one role (admin, coordinator or driver), change that role, and disable or re-enable the record. The Auth0 login is bound on first verified sign-in with the same email. Duplicate emails and self-disable of the last active admin must be refused. | Admin | 1 / P0 | US-002 | TC-004, TC-005 |
| FR-004 | An admin must be able to link a driver to one vehicle and remove the link. A driver cannot be linked to two vehicles. A non-driver cannot be linked. | Admin | 1 / P0 | US-003 | TC-006 |
| FR-005 | An admin must be able to list users with role, active state and linked vehicle. | Admin | 1 / P0 | US-003 | TC-004 |

### B. Vehicles

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-010 | An admin or coordinator must be able to add a vehicle with a unique name, optional registration number, usable capacity in integer kg, and status. New vehicles start `available`. | Admin, coordinator | 1 / P0 | US-004 | TC-010 |
| FR-011 | An admin or coordinator must be able to edit a vehicle's name, registration and capacity, or set it `inactive`. A capacity below the vehicle's current confirmed load must be refused. Deactivation clears the driver link after checking no confirmed trip is active. | Admin, coordinator | 1 / P0 | US-004 | TC-010 |
| FR-012 | The API must reject missing or invalid vehicle data with field-level errors: blank name, capacity ≤ 0 or > 100 000 kg, duplicate registration, or duplicate driver link. | Admin, coordinator | 1 / P0 | US-004 | TC-011, TC-012 |
| FR-013 | The system must keep vehicle status in `available`, `breakdown` or `inactive`. Only the breakdown flow sets `breakdown`. A repaired vehicle becomes `available` through the incident flow. Inactive and broken vehicles are excluded from planning. | Admin, coordinator | 1 / P1 | US-004, US-019 | TC-010, TC-034 |

### C. Orders

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-020 | An admin or coordinator must be able to add a delivery order with a unique order code, service date, customer name, address text, latitude, longitude, integer weight in kg, and optional time window. New orders start `pending`. | Admin, coordinator | 1 / P0 | US-005 | TC-013 |
| FR-021 | An admin or coordinator must be able to edit or delete an order only while it is `pending`. An assigned or delivered order must return 409. | Admin, coordinator | 1 / P0 | US-006 | TC-015 |
| FR-022 | The API must reject invalid order data with field-level errors: blank customer or address, weight ≤ 0 or > 50 000 kg, latitude outside −90..90, longitude outside −180..180, duplicate order code, or a window with only one end or end ≤ start. | Admin, coordinator | 1 / P0 | US-005 | TC-011, TC-014 |
| FR-023 | An admin or coordinator must be able to list orders for a service date with status, text search on order code or customer, and cursor pagination. | Admin, coordinator | 1 / P0 | US-007 | TC-016 |
| FR-024 | Time windows are optional. If present, both `windowStart` and `windowEnd` are stored as local `HH:mm`. The draft must warn when the estimated stop sequence falls outside the window, but must not reject or re-sequence for it until Phase 3. | Admin, coordinator | 1 / P1 | US-005 | TC-013, TC-017 |

### D. Planning

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-030 | An admin or coordinator must be able to request a suggested plan for a service date. The API must run the genetic algorithm and return a draft with stops per eligible vehicle, loads, free capacity, metrics, seed and unassigned orders. | Admin, coordinator | 1 / P0 | US-008 | TC-020, TC-038 |
| FR-031 | The planner must never produce a load above a vehicle's `capacity_kg`. Capacity is checked during chromosome repair, before the draft is stored, and again at confirmation. | System | 1 / P0 | US-008 | TC-020, TC-023 |
| FR-032 | Every order that is not carried must be listed with a reason code and a plain message: `ORDER_TOO_HEAVY`, `NO_VEHICLE_AVAILABLE`, `ROUTE_UNREACHABLE`, or `NOT_PLANNED_LIMIT`. No unassigned order may be hidden. | System | 1 / P0 | US-009 | TC-021, TC-022, TC-027, TC-054 |
| FR-033 | An admin or coordinator must be able to move an order within a draft to another vehicle or to the unassigned list, and reorder stops. A move that would exceed capacity or use an ineligible vehicle must be refused with no change. | Admin, coordinator | 1 / P0 | US-010 | TC-028, TC-029 |
| FR-034 | An admin or coordinator must be able to confirm a draft. Confirmation must be one database transaction: recheck capacity, vehicles and input freshness; supersede the old confirmed plan; mark the draft confirmed; set order assignments. If any check fails, nothing changes. | Admin, coordinator | 1 / P0 | US-011 | TC-031, TC-032, TC-033, TC-034, TC-036 |
| FR-035 | An admin or coordinator must be able to request a re-plan. It starts from all pending orders and all undelivered orders on the active confirmed plan for unaffected vehicles, excludes delivered orders and broken/inactive vehicles, and changes live assignments only when confirmed. | Admin, coordinator | 2 / P1 | US-013 | TC-035, TC-054 |
| FR-036 | The suggestion response must include greedy-baseline results and the difference between the GA result and that baseline. | Admin, coordinator | 1 / P1 | US-014 | TC-024, TC-037 |
| FR-037 | A planning run must accept at most 40 undelivered orders and 8 eligible vehicles, use population 48, at most 120 generations, and a 4 000 ms emergency wall-clock cap. It must store the random seed and the stopping reason. Same seed and input must give the same plan unless stopped by the time cap. | System | 1 / P0 | US-008 | TC-025, TC-026, TC-096 |
| FR-038 | An admin or coordinator must be able to discard an open draft. The active confirmed plan, if any, must remain unchanged. | Admin, coordinator | 1 / P1 | US-012 | TC-030 |

### E. Routing and animation data

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-040 | For each vehicle on a confirmed plan, the API must compute the stop-to-stop paths and depot return with Dijkstra over the active road graph, in the plan's stop order. | System | 2 / P0 | US-015 | TC-040 |
| FR-041 | The route response must include a bounded Dijkstra search trace so the map can animate settled nodes and the final path. The client must offer play, pause and skip, and must not autoplay under reduced-motion settings. | System / UI | 2 / P0 | US-015 | TC-041, TC-044 |
| FR-042 | The route response must show per-leg distance, total distance, estimated duration, stop sequence, graph version and distance basis. It must show a persistent "Simulated road grid" label while Phase 2 is active. | System / UI | 2 / P0 | US-015 | TC-043 |
| FR-043 | If a stop cannot be snapped to a usable graph node or no path exists, the API must return `ROUTE_UNREACHABLE` for that leg and must not crash or invent a path. The vehicle route shows the warning; the affected order is flagged. | System | 2 / P1 | US-015 | TC-042 |

### F. Driver

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-050 | A driver must see the linked vehicle and today's stops from the active confirmed plan, in sequence, with customer, address, weight, status and delivery state. The response must not include any other vehicle or order. | Driver | 1 / P0 | US-016 | TC-007 |
| FR-051 | A driver must be able to mark an order delivered only if it is assigned to their linked vehicle on the active confirmed plan. The action is idempotent. Admin and coordinator may mark any assigned order delivered. | Driver, admin, coordinator | 1 / P0 | US-017 | TC-008, TC-050 |
| FR-052 | A driver must be able to report a breakdown for their linked vehicle with an optional note. Admin and coordinator may report for any vehicle. The call creates an open incident and applies BR-008. | Driver, admin, coordinator | 2 / P0 | US-018 | TC-051, TC-052 |

### G. Breakdown and repair

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-060 | The breakdown action must set the vehicle to `breakdown` and return only its undelivered assigned orders to `pending`. Delivered orders stay delivered. Other vehicles keep their assignments. The active plan stays active and shows that a re-plan is needed. | System | 2 / P0 | US-018 | TC-051 |
| FR-061 | An admin or coordinator must be able to resolve an open incident and mark the vehicle repaired. The vehicle becomes `available`; pending orders are not assigned automatically. | Admin, coordinator | 2 / P0 | US-019 | TC-053 |

### H. Real-time sync and dashboard

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-070 | The server must send every committed change event listed in Document 16 to permitted rooms only. Coordinator and admin receive workspace events. A driver receives only events for their own linked vehicle and stops. | System | 1 / P0 | US-020 | TC-007, TC-060, TC-061 |
| FR-071 | A client whose WebSocket drops must reconnect automatically and resync from REST before applying new events. The UI must show "Live", "Reconnecting" or "Offline" honestly. | System / UI | 1 / P0 | US-021 | TC-062, TC-063 |
| FR-080 | The dashboard must show pending order count, available vehicle count, planned load against available capacity, open incidents, unassigned count, and each vehicle's load and free capacity for the selected service date. | Admin, coordinator | 1 / P0 | US-022 | TC-070, TC-101 |
| FR-081 | The dashboard must show actionable alerts for an open breakdown, a draft with unassigned orders, orders missing an optional time window (advisory), and an open re-plan need. | Admin, coordinator | 1 / P0 | US-022 | TC-071 |
| FR-082 | The dashboard must show one next action selected by the rule table in Document 10: add vehicle, add orders, suggest plan, review/confirm draft, re-plan, or no action. | Admin, coordinator | 1 / P0 | US-022 | TC-072 |

### I. Audit, operations and seed

| ID | Requirement | Role | Phase / priority | Story | Tests |
| --- | --- | --- | --- | --- | --- |
| FR-090 | The API must write an immutable audit row for sign-in-relevant admin changes, plan suggestion, plan confirm, re-plan confirm, discard, breakdown, repair, order delivery and role change. Admin can list audit rows; no API path updates or deletes them. | Admin (read) | 1 / P1 | US-023 | TC-073 |
| FR-091 | The API must expose unauthenticated liveness and readiness endpoints. Readiness must check Postgres and report Redis state as degraded or ok; an absent Redis must not make a healthy database look dead. | System | 1 / P1 | US-026 | TC-090 |
| FR-092 | An operator must be able to load a deterministic demo seed (vehicles, orders, users, simulated graph) without paid services and without sending real email. The seed is idempotent for a fresh demo date. | Operator | 1 / P0 | US-027 | TC-093 |

## Decisions

| ID | Decision |
| --- | --- |
| D-01 | FR-035, FR-040–FR-043, FR-052, FR-060 and FR-061 are Phase 2 but part of the demo build. |
| D-03 | FR-024 records windows; enforcement waits for Phase 3. |
| D-07 | Planning runs inline with caps in FR-037. |
| D-16 | Phase 1 uses estimated distance; Phase 2 uses the graph distance matrix for fitness and Dijkstra for displayed routes. |
| D-17 | Accounting is a single workspace; no organisation field in API shapes. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-01 | Pilot order and vehicle counts fit the caps in FR-037. |
| A-18 | A service day has one depot; routes start and end there. |
| A-19 | Drivers can refresh the page; no offline delivery marking is required. |
| A-20 | One admin can be created by seed/operator. Last-admin protection is enough for the pilot. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-17 | Should coordinators be able to create users? | No; admin only. |
| OQ-18 | Should a coordinator be able to edit a pending order that is in an open draft? | Yes, but the draft becomes stale and cannot be confirmed until re-suggested (TC-036). |
| OQ-19 | Is order code unique per workspace or per service date? | Per workspace in the pilot. |
| OQ-20 | Should the dashboard include cost or fuel estimates? | No. Not in scope. |

## Done checklist

- [x] Every requirement has an ID, a role, a phase, a priority, a story and a test.
- [x] Capacity, confirmation and driver isolation appear as testable requirements.
- [x] Phase 2 requirements are separated from Phase 1.
- [x] Limits and failure cases are stated, not implied.
- [x] All requirements link to [traceability.md](traceability.md).
