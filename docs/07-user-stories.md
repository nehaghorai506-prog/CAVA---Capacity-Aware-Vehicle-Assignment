# 07 — User stories and acceptance criteria

## Purpose

Describe each valuable action from a user's point of view, and define when it is done. These stories connect requirements to tests.

## Depends on

[03-users-and-roles.md](03-users-and-roles.md), [05-functional-requirements.md](05-functional-requirements.md).

## Main content

### Status

Stories are **not built**. Tests in Doc 24 are planned until run.

### Story map

| Area | Stories |
| --- | --- |
| Access and setup | US-001 to US-003 |
| Data entry | US-004 to US-007 |
| Planning | US-008 to US-014 |
| Routing | US-015 |
| Driver | US-016 to US-018 |
| Recovery and live sync | US-019 to US-021, US-025 |
| Insight and operations | US-022 to US-027 |

### A. Access and setup

| ID | Story | Acceptance criteria | Requirements | Tests |
| --- | --- | --- | --- | --- |
| US-001 | As an active user, I want to sign in and land on my role's home screen, so that I start in the right place. | **Given** a verified Auth0 sign-in whose email matches an active pre-provisioned CAVA profile, **when** I sign in, **then** admin/coordinator land on Dashboard and driver lands on Driver view. A verified Auth0 user with no CAVA profile sees "Access not set up" and cannot enter. Invalid login shows a generic Auth0 error. **When** I sign out, my CAVA socket closes and I return to Sign in. | FR-001, FR-002 | TC-001, TC-002, TC-003 |
| US-002 | As an admin, I want to create a CAVA user and choose a role, so that each person gets the right access when they sign in. | **Given** I am admin, **when** I create a user with email, name and role, **then** the user appears as "Not signed in yet". After that person signs in through Auth0 with the same verified email, their account links once and they get the chosen role. A duplicate email or a second Auth0 identity for an already-linked email returns a clear conflict. Disabling a record blocks the next API request even if the Auth0 session is still valid. A coordinator or driver cannot call this endpoint. I cannot disable the last active admin. | FR-003 | TC-004, TC-005 |
| US-003 | As an admin, I want to link a driver to one vehicle, so the driver sees the correct stops. | **Given** an active driver and a vehicle, **when** I link them, **then** the list shows that link. Linking the same driver to a second vehicle is refused. Linking a non-driver is refused. Removing the link closes the driver's live subscription with `resync.required` on reconnect. | FR-004, FR-005 | TC-004, TC-006 |

### B. Data entry

| ID | Story | Acceptance criteria | Requirements | Tests |
| --- | --- | --- | --- | --- |
| US-004 | As a coordinator, I want to add and correct vehicles, so that planning uses today's real capacity. | **Given** a valid name and capacity of 1–100 000 kg, **when** I save, **then** the vehicle is listed as `available`. Invalid fields return field errors. Duplicate registration is refused. I can edit details or set the vehicle inactive; an inactive or broken vehicle is excluded from planning. Lowering capacity below its current confirmed load is refused. | FR-010, FR-011, FR-012, FR-013 | TC-010, TC-011, TC-012 |
| US-005 | As a coordinator, I want to add an order with a location and weight, so that it can be planned. | **Given** valid order data, **when** I save, **then** the order is `pending` and appears for its service date. Weight is a positive whole number of kg. Coordinates are valid. An optional time window needs both ends and end after start. Missing or invalid fields show field errors and nothing is saved. | FR-020, FR-022, FR-024 | TC-011, TC-013, TC-014, TC-017 |
| US-006 | As a coordinator, I want to edit or delete a pending order, so that I can fix mistakes before planning or before a confirmed plan takes it. | **Given** a pending order, **when** I edit or delete it, **then** the change is saved with a new version. **Given** an assigned or delivered order, **when** I try, **then** the API returns 409 and explains that a re-plan is needed for assigned orders. | FR-021 | TC-015 |
| US-007 | As a coordinator, I want to search and filter orders, so that I can find an order quickly on a busy day. | **Given** 40 orders, **when** I filter by status or search order code/customer, **then** only matching orders for the date appear, newest first, with a cursor for more. | FR-023 | TC-016, TC-095 |

### C. Planning

| ID | Story | Acceptance criteria | Requirements | Tests |
| --- | --- | --- | --- | --- |
| US-008 | As a coordinator, I want CAVA to suggest a plan, so that I get a capacity-safe starting point. | **Given** at least one pending order and one eligible vehicle, **when** I press Suggest plan, **then** I get a draft showing vehicles, ordered stops, load, free kg, unassigned orders, seed and stopping reason. No vehicle is over capacity. The run respects the input limits and returns within target or reports a timeout. Same seed and inputs give the same plan unless the time cap stopped it. | FR-030, FR-031, FR-037 | TC-020, TC-023, TC-025, TC-026, TC-038, TC-096 |
| US-009 | As a coordinator, I want to see which orders cannot be carried and why, so that I can act honestly. | **Given** an order heavier than every vehicle, **when** I suggest a plan, **then** it appears in Unassigned with `ORDER_TOO_HEAVY` and a plain message. **Given** total capacity is short, **then** as many orders as possible are served and the rest are listed. No unassigned order is hidden. | FR-032 | TC-021, TC-022, TC-027 |
| US-010 | As a coordinator, I want to move an order in the draft and be stopped from overloading, so that I can adjust the plan safely. | **Given** a draft, **when** I move an order to a vehicle with enough free kg, **then** loads update. **When** the move would make load > capacity, **then** it is refused with a message that names the vehicle, current load, order weight and capacity; the draft does not change. Unassigned moves are allowed. | FR-033 | TC-028, TC-029, TC-100 |
| US-011 | As a coordinator, I want to confirm the plan, so that drivers receive their instructions. | **Given** a current, feasible draft, **when** I confirm, **then** in one transaction the old confirmed plan is superseded, the draft becomes confirmed, and orders become assigned. Drivers' stops and dashboard update live. A stale draft, ineligible vehicle, overload or second concurrent confirm is refused with no partial change. | FR-034 | TC-031, TC-032, TC-033, TC-034, TC-036 |
| US-012 | As a coordinator, I want to discard a draft, so that a bad suggestion does not get in the way. | **Given** an open draft, **when** I discard it, **then** it becomes abandoned and no order assignment changes. The previous confirmed plan, if any, stays active. | FR-038 | TC-030 |
| US-013 | As a coordinator, I want to re-plan after a change, so that pending and undelivered work gets a new safe plan. | **Given** a breakdown or changed orders, **when** I request a re-plan, **then** the draft uses pending orders and undelivered orders from unaffected vehicles, excludes delivered orders and broken/inactive vehicles, and does not change live assignments until I confirm. On confirm, only the new plan is active. | FR-035 | TC-035, TC-054 |
| US-014 | As a coordinator, I want to compare the suggestion with a simple greedy plan, so that I can judge whether the algorithm helps. | **Given** a suggestion, **when** I view comparison, **then** both results show served count, unassigned count, total distance and vehicle count, with the difference and the distance basis. The GA result is never worse than the baseline because the baseline is seeded into the population. | FR-036 | TC-024, TC-037 |

### D. Routing

| ID | Story | Acceptance criteria | Requirements | Tests |
| --- | --- | --- | --- | --- |
| US-015 | As a coordinator, I want to see each vehicle's route and watch the path search, so that I can check the trip before it goes out. | **Given** a confirmed plan and a vehicle, **when** I open Route optimisation, **then** I see depot → ordered stops → depot, distance per leg, total distance, estimated duration and a visible "Simulated road grid" label. **When** I press Play, settled nodes appear in Dijkstra order, then the final path draws. Pause, skip and reduced-motion static view work. An unreachable stop shows a warning, not a fake path. | FR-040–FR-043 | TC-040–TC-044 |

### E. Driver

| ID | Story | Acceptance criteria | Requirements | Tests |
| --- | --- | --- | --- | --- |
| US-016 | As a driver, I want to see only my vehicle and my stops, so that I know where to go without seeing other work. | **Given** I am linked to Van A and Van A has a confirmed plan, **when** I open Driver view, **then** I see Van A and only its stops in order. I cannot get another vehicle's stops even by changing an ID or subscribing to a room. The layout works at 360 px. | FR-050 | TC-007, TC-085 |
| US-017 | As a driver, I want to mark a stop delivered, so that the coordinator sees progress. | **Given** my own assigned stop, **when** I press Mark delivered, **then** status becomes `delivered` with server time and actor. Pressing again is harmless and keeps the first delivery time. I cannot mark another vehicle's order or a pending order. | FR-051 | TC-008, TC-050 |
| US-018 | As a driver, I want to report a breakdown, so that my undelivered stops can be re-planned. | **Given** I am linked to Van B, **when** I report a breakdown, **then** an open incident exists, Van B is `breakdown`, only its undelivered assigned orders become `pending`, delivered orders stay delivered, and other vehicles keep their assignments. I cannot report for another vehicle. | FR-052, FR-060 | TC-051, TC-052 |

### F. Recovery and live sync

| ID | Story | Acceptance criteria | Requirements | Tests |
| --- | --- | --- | --- | --- |
| US-019 | As a coordinator, I want to mark a broken vehicle repaired, so that it can be planned again. | **Given** an open incident, **when** I mark it repaired, **then** the incident is resolved, the vehicle is `available`, and pending orders remain pending until I confirm a new plan. A driver cannot do this. | FR-061 | TC-053 |
| US-020 | As an allowed user, I want changes to appear live, so that I do not work from an old screen. | **Given** I am connected, **when** a delivery, plan confirmation, breakdown, repair or data change is committed, **then** the event reaches permitted rooms within 2 s. A driver never receives workspace-only events or another vehicle's events. | FR-070 | TC-007, TC-060, TC-061 |
| US-021 | As a user, I want to recover from a lost connection or a sleeping server, so that I do not lose or duplicate work. | **Given** my socket drops, **then** the badge shows Reconnecting, the client retries with backoff, and after reconnect it refetches the snapshot before applying new events. A cold server shows "Waking server…" and retries rather than failing permanently. A Redis flush does not lose my draft. | FR-071 | TC-062, TC-063, TC-091 |
| US-025 | As a coordinator, I want a clear message when someone else changed the data first, so that I do not overwrite their work. | **Given** I opened a draft or order at version 3 and another user saved version 4, **when** I save or confirm with version 3, **then** the API returns 409 with the current version, and the UI offers to reload. Nothing is overwritten. | NFR-019, FR-034 | TC-033, TC-036 |

### G. Insight and operations

| ID | Story | Acceptance criteria | Requirements | Tests |
| --- | --- | --- | --- | --- |
| US-022 | As a coordinator, I want a dashboard with loads and a next action, so that I know the state of the day at a glance. | **Given** the seed day, **then** pending counts, vehicle capacity, planned load, open incidents and unassigned count match the database. Each vehicle shows load and free kg without relying on colour alone. Alerts list breakdown, unassigned and missing-window advisories. Next action follows the rule table. The page updates live. | FR-080, FR-081, FR-082 | TC-070, TC-071, TC-072, TC-084, TC-101 |
| US-023 | As an admin, I want an audit trail of critical actions, so that I can see who confirmed, broke, repaired or delivered what. | **Given** actions have happened, **when** I open audit, **then** rows show actor, action, entity, time and request ID, newest first. Coordinators and drivers cannot read audit. No API deletes or edits audit rows. | FR-090 | TC-073 |
| US-024 | As a system owner, I want wrong-role or wrong-owner requests refused by the server, so that hidden buttons are not the only protection. | **Given** a driver token calling an admin, coordinator or another driver's resource, **then** the API returns 403 or 404 without leaking the row. Direct browser access to app tables is denied. Rate limits return 429. | NFR-008, NFR-009, NFR-018 | TC-005–TC-008, TC-052, TC-060, TC-080–TC-083 |
| US-026 | As an operator, I want health checks, logs and a backup/restore path, so that I can notice and fix problems. | **Given** the deployed API, **when** I call `/health/live`, **then** it returns 200 if the process is alive. `/health/ready` returns 200 when Postgres is reachable and identifies Redis as ok or degraded. Logs include request IDs and no secrets. Export and restore reproduce row counts. | FR-091, NFR-014, NFR-015, NFR-021 | TC-074, TC-090, TC-092 |
| US-027 | As a developer, I want a deterministic seed and repeatable tests, so that the demo and checks are trustworthy. | **Given** a fresh database, **when** I run the seed, **then** the demo users, vehicles, orders and graph exist and a second run does not duplicate them. The suite runs without paid services. Domain and algorithm coverage is ≥ 80%. | FR-092, NFR-016, NFR-017, NFR-022 | TC-093, TC-094 |

### Detailed example: US-010 overload refusal

```gherkin
Scenario: Moving O1 to Auto C would overload it
  Given the demo draft has Auto C with load 60 kg and capacity 200 kg
  And O1 weighs 180 kg
  When the coordinator moves O1 from Van B to Auto C
  Then the API responds 422 with code CAPACITY_EXCEEDED
  And details are { vehicleId: Auto C, capacityKg: 200, currentLoadKg: 60, orderWeightKg: 180, projectedLoadKg: 240, excessKg: 40 }
  And the draft stays at version 3 with Auto C load 60 kg
```

### Detailed example: US-011 confirmation

```gherkin
Scenario: Coordinator confirms a feasible draft
  Given a current draft at version 4 with no overload and only available vehicles
  When the coordinator confirms it with version 4
  Then the old confirmed plan, if any, becomes superseded
  And the draft becomes the only confirmed plan for the service date
  And each included order is assigned to its planned vehicle
  And EVT-007 plan.confirmed is sent to the workspace room
  And the owning driver receives only its own stops
```

### Detailed example: US-018 breakdown

```gherkin
Scenario: Van B breaks down during loading
  Given the active plan assigns O1 and O3 to Van B, and O2 to Van A
  And O2 is already delivered
  When Van B's driver reports a breakdown
  Then Van B becomes breakdown and an open incident exists
  And O1 and O3 become pending
  And O2 stays delivered and assigned to Van A
  And a re-plan draft can put O3 in Auto C and mark O1 ORDER_TOO_HEAVY
  And live assignments change only after the coordinator confirms that draft
```

## Decisions

| ID | Decision |
| --- | --- |
| D-24 | Acceptance uses Given/When/Then for behaviour, with exact error codes where the API defines them. |
| D-25 | US-025 and US-026 are enabling stories; they still need the same evidence as user-facing stories. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-24 | "Today" means the service date in Asia/Kolkata, not the browser's local zone. |
| A-25 | A coordinator may have more than one tab open; stale-write protection applies across tabs and users. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-24 | Should a driver be able to undo "delivered" by mistake? | No; coordinator/admin corrects through a controlled action in Phase 3 if needed. |
| OQ-25 | Should a driver see customer phone numbers? | No. Only name and address text in the pilot. |

## Done checklist

- [x] Every FR has at least one story.
- [x] Every story has testable acceptance criteria and linked tests.
- [x] Overload, confirmation, breakdown and isolation have detailed examples.
- [x] Planned evaluation is not presented as a completed result.
- [x] Non-functional needs are covered by US-024 to US-027.
