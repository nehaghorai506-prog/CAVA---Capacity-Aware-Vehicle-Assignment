# 08 — Business rules

## Purpose

State the rules that can never be broken. Requirements and screens may change; these rules hold.

## Depends on

[05-functional-requirements.md](05-functional-requirements.md), [07-user-stories.md](07-user-stories.md).

## Main content

### Rule register

| ID | Rule | Why | Enforced at | Test |
| --- | --- | --- | --- | --- |
| BR-001 | A vehicle's usable capacity is its `capacity_kg`. There is no second capacity field. All mass is integer kg. | One unit, one number, no conversion ambiguity. | Database check, API validation, UI input | TC-011, TC-014 |
| BR-002 | No draft load and no confirmed plan may exceed a vehicle's `capacity_kg`. A move that would exceed it is refused; a confirm that would exceed it is refused. | Hard rule 1 in the brief; core problem. | GA repair, move endpoint, confirm transaction, `plan_vehicle_loads` check and deferred trigger | TC-020, TC-023, TC-029, TC-032 |
| BR-003 | Missing or invalid order or vehicle data must be flagged. The system never silently guesses a weight, capacity, coordinate or location. | A bad input must not become a bad plan. | API validation 422; UI field errors | TC-011, TC-012, TC-014 |
| BR-004 | Every plan and every re-plan must be confirmed by an admin or coordinator. No suggestion becomes live automatically. | Hard rule 3; human accountability. | Confirm endpoint; plan status transition | TC-031, TC-035 |
| BR-005 | A driver sees only their linked vehicle, its stops on the active confirmed plan, and their own events. | Hard rule 5; privacy. | Driver endpoints, route ownership check, WebSocket room policy | TC-007, TC-060, TC-081 |
| BR-006 | A driver may mark only their own assigned order delivered. Admin and coordinator may mark any assigned order delivered. | Clear ownership. | Delivery endpoint authorisation | TC-008, TC-050 |
| BR-007 | Only `pending` orders may be edited or deleted. Delivered is terminal. | Do not rewrite history or lose proof of delivery. | Order update/delete checks | TC-015 |
| BR-008 | A breakdown returns only that vehicle's undelivered assigned orders to `pending`. Delivered orders remain delivered; other vehicles keep their assignments. | Preserve completed work and unaffected routes. | Transaction in FR-060 | TC-051 |
| BR-009 | Only `available` vehicles may be planned or confirmed. `breakdown` and `inactive` vehicles are excluded. | A broken or retired vehicle cannot carry orders. | GA candidate list, move check, confirm check | TC-010, TC-034 |
| BR-010 | An order that fits nowhere is reported as unassigned with a reason. It is never forced onto a vehicle or hidden. | Honesty; hard rule about feasibility. | GA result, draft storage, UI | TC-021, TC-022, TC-027, TC-054 |
| BR-011 | A service date has at most one active confirmed plan. | Drivers and dashboard read one plan. | Partial unique index on `plans(service_date) WHERE status = 'confirmed'` | TC-031, TC-033 |
| BR-012 | A previous confirmed plan becomes `superseded` only in the same transaction that confirms the new plan. | No gap with zero plans; no two active plans. | Confirm transaction | TC-031, TC-035 |
| BR-013 | Confirmation is all-or-nothing. If any capacity, vehicle eligibility, staleness or write check fails, nothing changes. | Partial confirmation is unsafe. | Postgres transaction; rollback on error | TC-031, TC-032, TC-034, TC-036 |
| BR-014 | All mass is stored and exchanged as integer kilograms. No pounds, grams or decimals in the pilot. | Prevents rounding and unit mismatch. | Database type `integer`; API schema; UI | TC-011, TC-014 |
| BR-015 | Postgres is the only source of truth. Redis holds cache, rate limits and short-lived state only. Losing all Redis keys must not lose a draft or block confirmation. | Free Key Value is in-memory only (R1). | Architecture; cache-aside code; TC-063 | TC-063 |
| BR-016 | A service date and time windows use `Asia/Kolkata`. Timestamps are stored in UTC (`timestamptz`). "Today" is computed on the server in `Asia/Kolkata`. | A delivery day is local; logs are comparable in UTC. | API date helper; DB types | TC-013, TC-050 |
| BR-017 | Time windows are optional. If supplied, both ends are required and end must be after start. In Phase 1–2 they are recorded and warned on, not enforced. | Scope decision D-03. | Validation, draft warning | TC-014, TC-017 |
| BR-018 | A service date has at most one open draft. A new suggestion abandons the previous open draft in the same transaction. | Avoid two coordinators reviewing different drafts unknowingly. | Partial unique index on `plans(service_date) WHERE status = 'draft'`; suggest transaction | TC-020, TC-030 |
| BR-019 | Marking a delivered order delivered again is accepted when it is already delivered by the same authorised action and returns the original `delivered_at`. | Retries over a bad mobile connection must not break the day. | Delivery endpoint idempotency | TC-050 |
| BR-020 | A mutation with an old `version` must fail with 409 and change nothing. | Two people must not silently overwrite each other. | Version checks in update/confirm/move SQL | TC-033, TC-036 |
| BR-021 | Routes and travel times in Phase 2 are labelled simulated and estimated. CAVA must not call them real roads or live traffic. | Honest demo; hard rule 4. | Route response fields; persistent UI badge | TC-043 |
| BR-022 | A driver is linked to at most one vehicle. Deactivating a vehicle clears its driver link. Relinking a driver closes their live subscription and requires reconnect. | Prevent stale access to old stops. | Unique index; service logic; EVT-012 | TC-006, TC-060 |
| BR-023 | Critical actions write an audit row: user create/role change/disable/identity link, vehicle change, order change, suggest, discard, confirm, delivery, breakdown, repair. Audit rows are append-only. | Accountability after the demo. | Service transaction; database privileges | TC-073 |
| BR-024 | Every action is authorised on the server from the user's active CAVA profile, not from a hidden button, a request body role, Auth0 app metadata or user-editable metadata. | Role-based access must survive direct API calls. | Auth middleware; profile lookup per request | TC-005, TC-008, TC-080, TC-081 |
| BR-025 | An Auth0 identity is linked to a CAVA profile only when the Auth0 email is verified and exactly matches one pre-provisioned, active, unlinked profile. A conflict is refused, never auto-merged. | Prevent account takeover and accidental role grants. | First-request linking transaction; unique indexes | TC-004, TC-006 |

### Decision table: moving an order in a draft

| Draft state | Target | Capacity after move | Vehicle state | Result |
| --- | --- | --- | --- | --- |
| Open, current version | Another vehicle | ≤ capacity | available | Allowed; preserve order in target at requested position or append |
| Open, current version | Another vehicle | > capacity | available | Refused 422 `CAPACITY_EXCEEDED` |
| Open, current version | Another vehicle | any | breakdown/inactive | Refused 409 `VEHICLE_NOT_AVAILABLE` |
| Open, current version | Unassigned | n/a | n/a | Allowed; order gets reason `NO_VEHICLE_AVAILABLE` unless caller gives a supported reason |
| Open, stale version | any | any | any | Refused 409 `VERSION_CONFLICT` |
| Confirmed/abandoned | any | any | any | Refused 409 `DRAFT_NOT_OPEN` |
| Draft where order was deleted or changed | any | any | any | Draft is stale; 409 `PLAN_STALE` |

### Decision table: confirming a draft

| Condition | Result |
| --- | --- |
| Draft open, version current, fingerprint current, all loads ≤ capacity, all vehicles available, every order included once | Confirmed |
| Any load > capacity | 422 `CAPACITY_EXCEEDED`, no change |
| Any planned vehicle not `available` | 409 `VEHICLE_NOT_AVAILABLE`, no change |
| Inputs changed since suggestion (order edit, vehicle edit, active plan changed) | 409 `PLAN_STALE`, no change |
| Version mismatch | 409 `VERSION_CONFLICT`, no change |
| Another confirm for the same date commits first | 409 `PLAN_STALE` or `VERSION_CONFLICT`, no change |
| Draft abandoned/discarded | 409 `DRAFT_NOT_OPEN`, no change |

### Decision table: breakdown

| Order state | Vehicle | Result |
| --- | --- | --- |
| delivered | broken vehicle | Stays delivered |
| assigned | broken vehicle | Becomes pending; `assigned_vehicle_id` and `assigned_plan_id` cleared |
| pending | any | Stays pending |
| assigned | other vehicle | Stays assigned |

### Decision table: role on delivery and breakdown

| Caller | Mark delivered | Report breakdown | Mark repaired |
| --- | --- | --- | --- |
| Admin | Any assigned order | Any vehicle | Any open incident |
| Coordinator | Any assigned order | Any vehicle | Any open incident |
| Driver | Own linked vehicle's assigned orders only | Own linked vehicle only | Refused 403 |

### Rules that are deliberately not enforced yet

- Time windows are not used to reject a plan or reorder stops in Phase 1–2 (BR-017).
- Driver working hours and shift lengths are not modelled.
- Vehicle fuel or toll cost is not modelled.
- Order priority is not modelled; the GA maximises served order count, then reduces distance (Doc 19).
- Customer signatures, photos and proof of delivery are not collected.

## Decisions

| ID | Decision |
| --- | --- |
| D-26 | Capacity is also guarded by a database constraint trigger, not only by service code. |
| D-27 | One open draft per service date; one confirmed plan per service date. |
| D-28 | "Delivered" can be set by coordinator/admin as well as the owning driver, but never undone through the driver flow. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-26 | Every vehicle's `capacity_kg` is the usable capacity after safety reserves. The team enters that value directly. |
| A-27 | A single depot and a single service date per order are sufficient. |
| A-28 | No overnight time windows; end must be after start on the same day. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-26 | Could a vehicle have a "usable capacity" lower than its rated capacity? | Not in the pilot; coordinator enters the usable number. |
| OQ-27 | Should deleting an order in the active plan be possible after confirmation? | No; only pending edits/deletes. Re-plan handles the rest. |
| OQ-28 | Is a note required for every breakdown? | Optional in the pilot. |

## Done checklist

- [x] Every hard rule in the brief has a numbered rule.
- [x] Rules name where they are enforced and which tests prove them.
- [x] Decision tables cover overload, stale data, confirmation and breakdown.
- [x] Deferred rules are listed as deferred, not forgotten.
- [x] Driver isolation and human confirmation are non-negotiable.
