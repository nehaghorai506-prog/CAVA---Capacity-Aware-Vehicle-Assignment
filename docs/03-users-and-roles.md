# 03 — Users and roles

## Purpose

Define who uses CAVA, what each role needs, and what each role may do.

## Depends on

[01-product-vision.md](01-product-vision.md), [02-research-and-evidence.md](02-research-and-evidence.md).

## Main content

### Roles at a glance

CAVA has three roles. A user has exactly one role.

| Role | One-line job | Home screen | Device |
| --- | --- | --- | --- |
| Admin | Sets up the system and can run the day. | Dashboard, plus User management | Desktop |
| Coordinator | Runs the delivery day. | Dashboard | Desktop or tablet |
| Driver | Delivers the stops and reports problems. | Driver view | Phone |

### Role: Admin

**Goal:** make sure the right people can sign in and drivers are linked to the right vehicles.

**Needs**
- Create a CAVA user record with an email, name and role before the person's first sign-in. The person's login itself is owned by Auth0.
- Change a role or disable a CAVA account. Disabling must block the API on the next request even if the Auth0 session is still valid.
- Link a driver to one vehicle, or remove the link.
- See all coordinator screens and step in when needed.
- Review the audit trail.

**Pain points (assumed, not researched)**
- Setting up accounts should not need a database console.
- A disabled driver must lose access quickly.
- A driver linked to the wrong vehicle could see the wrong stops.

**What admin must not do**
- Bypass capacity rules.
- Confirm an overloaded plan.
- Read a driver's stops through the driver endpoint when acting as a driver. An admin can view routes through coordinator endpoints for any vehicle; that is a different permission.

### Role: Coordinator

**Goal:** turn today's orders into a confirmed, capacity-safe plan, and keep it current.

**Needs**
- Add and fix vehicles and orders before planning.
- See invalid or missing data before it causes a bad plan.
- Ask CAVA for a suggested plan.
- Move orders between vehicles and see loads update immediately.
- Understand why an order is not in the plan.
- Confirm a plan or re-plan.
- See which vehicle has which stops and the route for each vehicle.
- Handle a breakdown and mark a vehicle repaired.
- See live updates from drivers and other coordinators (if more than one is signed in).

**Pain points (evidence)**
- "Sometimes it becomes difficult to assign all the delivery orders because every vehicle has a different carrying capacity." — P1 (E-01)

**What coordinator must not do**
- Confirm a plan above capacity.
- Mark a delivered order as pending again.
- Delete an order that is assigned or delivered.
- Create admin users or change roles.
- Set a vehicle to `breakdown` except through the breakdown flow.

### Role: Driver

**Goal:** deliver the stops for one vehicle and report problems quickly.

**Needs**
- See the vehicle and its stop list for today, in order.
- See customer, address and weight for each of their own stops.
- Open a route view on a map.
- Mark a stop delivered.
- Report a breakdown for their own vehicle.
- See changes without refreshing.

**Pain points (evidence)**
- "When there is heavy traffic or a customer is unavailable, I have to change my delivery route, which takes extra time." — P2 (E-02)

**What driver must not do**
- See another vehicle or another driver's orders.
- Add, edit or delete orders or vehicles.
- Suggest or confirm a plan.
- Mark a vehicle repaired.
- Open coordinator dashboard, audit or user management.

### Permission matrix

This matrix is the product rule. [17-auth-and-rbac.md](17-auth-and-rbac.md) maps it to endpoints, and the server enforces it.

| Action | Admin | Coordinator | Driver | Rule |
| --- | --- | --- | --- | --- |
| Create users and set roles | Yes | No | No | FR-003 |
| Disable users | Yes | No | No | FR-003 |
| Link driver to vehicle | Yes | No | No | FR-004 |
| Add vehicles | Yes | Yes | No | FR-010 |
| Edit or deactivate vehicles | Yes | Yes | No | FR-011, FR-013 |
| Add, edit and delete pending orders | Yes | Yes | No | FR-020, FR-021 |
| Record time windows | Yes | Yes | No | FR-024 |
| Suggest a plan | Yes | Yes | No | FR-030 |
| Move orders in a draft | Yes | Yes | No | FR-033 |
| Confirm a plan or re-plan | Yes | Yes | No | FR-034, FR-035 |
| Discard a draft | Yes | Yes | No | FR-038 |
| See all vehicles and orders | Yes | Yes | No | — |
| See a route | Any | Any | Own vehicle only, confirmed plan only | BR-005 |
| See dashboard | Yes | Yes | No | FR-080 |
| See user management | Yes | No | No | FR-005 |
| Mark an order delivered | Any assigned order | Any assigned order | Own vehicle only | BR-006, BR-019 |
| Report a breakdown | Any vehicle | Any vehicle | Own vehicle only | FR-052 |
| Mark a vehicle repaired | Yes | Yes | No | FR-061 |
| Read audit trail | Yes | No | No | FR-090 |

"Any" means any order or vehicle in the single workspace. The pilot has one workspace (D-09).

### Role interactions

```mermaid
flowchart LR
  Admin[Admin] -->|creates accounts| Users[(Users)]
  Admin -->|links| Link[Driver to vehicle]
  Admin -->|can also run| Day[Delivery day]
  Coord[Coordinator] --> Day
  Day -->|suggest, adjust, confirm| Plan[Confirmed plan]
  Plan -->|own stops only| Driver[Driver]
  Driver -->|delivered| Coord
  Driver -->|breakdown| Coord
  Coord -->|re-plan and confirm| Plan
```

### What each role sees first

| Role | First screen | First useful question answered |
| --- | --- | --- |
| Admin | Dashboard | "Is today set up and running?" |
| Coordinator | Dashboard | "What is waiting, what can carry it, what is wrong, what next?" |
| Driver | Driver view | "What are my stops and which is next?" |

### Context and constraints from the brief

- Target teams are small and mid-sized retailers, distributors, and delivery teams in busy Indian urban areas (E-03).
- The coordinator works at a desk; the driver works on a phone, often outdoors.
- The pilot assumes a coordinator can use a modern browser and a driver has a phone browser and mobile data (A-06, A-09).
- These are design assumptions, not researched usage facts.

### Scenarios used in later tests

| Scenario | Actor | Goal | Result |
| --- | --- | --- | --- |
| S-01 | Admin | Add a coordinator and three drivers | Accounts exist; drivers can sign in |
| S-02 | Admin | Link driver Ravi to Van A | Ravi sees only Van A stops |
| S-03 | Coordinator | Add six orders and three vehicles | All valid data visible |
| S-04 | Coordinator | Suggest and confirm a plan | Drivers see their stops |
| S-05 | Coordinator | Try to overload Auto C with O1 | Move refused; no confirmation |
| S-06 | Driver | Mark O2 delivered | Status changes; dashboard updates |
| S-07 | Driver | Report Van B breakdown | Van B orders return to pending |
| S-08 | Coordinator | Re-plan after breakdown | O3 fits Auto C; O1 flagged |
| S-09 | Coordinator | Mark Van B repaired | Vehicle available; orders wait for a plan |

### Access anti-patterns

- Do not decide permissions only in the browser. The API checks every request and the WebSocket checks every subscription.
- Do not use a single "staff" role for admin and coordinator. User management is admin-only.
- Do not let a driver request another vehicle's route by changing an ID. Ownership is checked against the driver's linked vehicle.
- Do not treat "driver" as "any authenticated user". Driver access is tied to one vehicle and its confirmed stops.

## Decisions

| ID | Decision |
| --- | --- |
| D-06 | Auth0 verifies identity. Roles come from `profiles`, checked by the API on every request. |
| D-11 | Only Google is enabled as an Auth0 social connection. A new Auth0 user gets access only after a CAVA profile is pre-provisioned and linked. |
| D-09 | Single workspace; no organisation switching. |
| D-13 | A driver is linked to at most one vehicle at a time. |
| D-14 | Admin can use coordinator screens, but user management is admin-only. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-01 | One coordinator runs 5–40 orders and 1–8 vehicles per day. |
| A-04 | A driver is linked to one vehicle at a time. |
| A-09 | Drivers can use a phone browser in the field. |
| A-13 | One admin account is enough for the pilot. Additional admins are allowed but not required. |
| A-14 | Coordinators do not need to create users; the admin does this. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-11 | Can a driver swap vehicles during the same day? | No. A re-link by admin closes the driver's socket and requires reconnect. |
| OQ-12 | Should coordinators see the audit trail for their own actions? | No. Admin-only in the pilot. |
| OQ-13 | Are individual driver accounts shared on one device? | Assume one driver per account; sign-out is explicit. |

## Done checklist

- [x] Three roles are defined with jobs, needs and limits.
- [x] A full permission matrix exists and matches the brief.
- [x] Scenarios map roles to demo actions.
- [x] Research evidence and assumptions are kept separate.
- [x] Driver isolation is stated as a product rule, not just a UI choice.
