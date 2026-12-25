# 01 — Product vision

## Purpose

State why CAVA exists, what it changes for a dispatch team, and what "better" means. This document sets the direction for every later choice.

## Depends on

Nothing. It uses the quoted evidence in the brief and the decisions in [README](README.md).

## Main content

### The one-line idea

CAVA is a web application that helps a dispatch coordinator put the right orders in the right vehicle, never overload it, show each driver where to go, and re-plan when something goes wrong.

CAVA stands for **Capacity-Aware Vehicle Assignment**.

### The problem

A small distributor in a busy city has several orders and several vehicles. Each vehicle carries a different amount. Every morning, someone must decide which vehicle takes which order and in which order the stops happen.

During the day, a vehicle can break down, a driver can be stuck in traffic, or a customer can be unavailable. The plan on paper becomes wrong. The coordinator needs to know:

1. Is this plan possible with today's vehicles?
2. What is not carried, and why?
3. What should happen next?

The brief records two voices from the team's research:

> "Sometimes it becomes difficult to assign all the delivery orders because every vehicle has a different carrying capacity." — P1, dispatch coordinator

> "When there is heavy traffic or a customer is unavailable, I have to change my delivery route, which takes extra time." — P2, delivery driver

Only these two excerpts are available in this workspace. No other quote, count or research finding is used. See [02-research-and-evidence.md](02-research-and-evidence.md).

### The how-might-we question

How might we help dispatch coordinators understand whether a delivery plan is feasible, and adjust it in time when conditions change?

### What CAVA does about it

| Need | CAVA response | Proof point |
| --- | --- | --- |
| Orders have different weights; vehicles have different usable capacities. | A planner assigns orders to vehicles and refuses every overload. | BR-001, BR-002, FR-031, FR-034 |
| "Does everything fit?" is hard to answer by hand. | Every suggestion shows load, free space and orders that do not fit. | FR-030, FR-032, FR-080 |
| A suggestion is not a decision. | A coordinator or admin confirms every plan and every re-plan. | BR-004, FR-034 |
| Drivers need only their own stops. | A driver sees one vehicle, its stops and two actions: delivered and breakdown. | BR-005, FR-050–FR-052 |
| Plans change during the day. | A breakdown returns undelivered orders to pending and starts a re-plan. | FR-035, FR-052, FR-060 |
| "Where is the vehicle going?" is unclear. | Dijkstra finds each leg on a road graph, and the search is animated on the map. | FR-040–FR-042 |
| People work from different screens. | Every committed change reaches permitted users over WebSockets. | FR-070, FR-071 |

### Who the product is for

- **Dispatch coordinator:** runs the day, enters orders and vehicles, asks for a plan, adjusts it and confirms it.
- **Fleet supervisor / admin:** sets up users, roles and driver-vehicle links, and can do everything a coordinator can do.
- **Driver:** delivers, sees only their own stops, marks deliveries and reports breakdowns.

The brief describes small and mid-sized retailers, distributors and delivery teams in busy Indian urban areas. The pilot is one workspace per deployment (D-09).

### Vision statement

For dispatch coordinators who plan multi-stop deliveries by hand, CAVA is a capacity-safe planning desk that makes feasibility visible before a vehicle leaves the depot. Unlike a spreadsheet or a routing-only tool, CAVA treats capacity as a hard limit, keeps a human confirmation step, and tells the truth when an order cannot be carried.

### Product principles

1. **Capacity is a hard limit, not a score.** No suggestion, move or confirmation may exceed a vehicle's usable capacity.
2. **A person confirms the plan.** CAVA suggests; a coordinator or admin decides. This applies to re-plans too.
3. **Say what cannot be done.** An order that fits nowhere is shown as unassigned with a reason. It is never forced onto a vehicle.
4. **One source of truth.** Postgres holds permanent state. Redis caches drafts and limits. A cache restart must not lose work.
5. **The server is the guard.** Hiding a button is not security. Every request and every WebSocket subscription is checked on the server.
6. **Drivers see only their own work.** A driver never receives another vehicle's stops, even in real time.
7. **Honest labels.** Simulated roads say "Simulated". Estimated travel time says "Estimated". Planned targets are not reported as results.
8. **Quiet screens, visible exceptions.** The dashboard shows what is waiting, what can carry it, what is wrong and what to do next.

### Success signals for the pilot

These are targets for testing, not results.

| Signal | Target | Source |
| --- | --- | --- |
| Overloads caught | Every deliberately overloaded case is flagged. | Brief's evaluation plan |
| Confirmation safety | No plan above capacity can be confirmed. | Brief; NFR-007 |
| Coordinator task completion | Each participant completes at least 4 of 5 planning scenarios without a capacity error. | Brief; planned with three dispatch coordinators if available |
| Understanding | A participant can explain why a suggested plan is feasible. | Brief; TC-101 |
| Honest infeasibility | An order that fits nowhere is flagged, not forced. | Demo step 5; FR-032 |
| Live sync | A delivery update appears for the coordinator within 2 seconds while connected. | NFR-005 target |
| Planning time | Suggestion returns within the target time on the free instance, or says it timed out. | NFR-002 |

No participant has been tested yet. The research step is planned, not complete.

### What CAVA is not

- It is not a paid routing or live-traffic service.
- It is not a driver GPS tracking product in this scope.
- It is not a customer notification or proof-of-delivery image system.
- It is not a production-grade always-on service on free tiers.
- It is not an automatic dispatch system. A person confirms.

### Business goals

- Replace the manual "who carries what" spreadsheet with a checked draft.
- Make capacity problems visible before confirmation.
- Reduce the time to produce a workable first plan.
- Give drivers a clear, small stop list on a phone.
- Recover from a breakdown without losing delivered work or overloading another vehicle.

### Non-goals for the pilot

- Optimising fuel, tolls or live traffic.
- Enforcing customer time windows.
- Multi-depot, multi-organisation or multi-currency operation.
- Native mobile apps.
- Payments, invoicing or customer accounts.

## Decisions

| ID | Decision |
| --- | --- |
| D-01 | Demo scope is Phase 1 safe allocation plus Phase 2 simulated routing and breakdown recovery. |
| D-02 | Phase 2 uses a labelled simulated road grid, not real streets. |
| D-03 | Time windows are recorded and warned on, not enforced in the pilot. |
| D-04 | Integer kilograms only. |
| D-08 | Visual direction is "Night Depot: Smoke & Chalk", a strict monochrome system with text reveals. |
| D-09 | One workspace per deployment for the pilot. |

## Assumptions

| ID | Assumption | If wrong |
| --- | --- | --- |
| A-01 | A single coordinator runs one service day at a time for 5–40 orders and 1–8 vehicles. | Raise planning limits and move work to a paid instance or worker. |
| A-02 | Orders are known before the trip starts; same-day additions are possible but not high-volume. | Add order intake and incremental planning rules. |
| A-03 | One depot per workspace. | Routes and data model need a depot table and selection. |
| A-04 | A driver is linked to at most one vehicle at a time. | Replace the unique link with a shift assignment table. |
| A-05 | Whole-kilogram order weights are enough for the pilot. | Move to a fixed decimal mass type and update validation. |
| A-06 | A browser with WebGL2 is available for dispatch screens. | Map shows a list fallback; route still usable as text. |

## Open questions

| ID | Question | Default in these docs |
| --- | --- | --- |
| OQ-01 | Does the team accept D-05 (Next.js static export) over the earlier Vite line? | Resolved: Next.js static export is approved; frontend deploys on Vercel (D-05, D-95). |
| OQ-02 | Is the team satisfied with Phase 1 + Phase 2 as the demo build, with Phase 3 later? | Yes, as written in D-01. |
| OQ-03 | What real depot city and small real road area should Phase 3 use? | Not needed for Phase 2; leave open. |
| OQ-04 | Will three dispatch coordinators be available for the planned evaluation? | If not, report the test as not run. |
| OQ-05 | Should the pilot support more than one workspace on one deployment? | No, single workspace. |

## Done checklist

- [x] Problem and users are stated from the brief.
- [x] Only quoted research is used; all other beliefs are marked as assumptions.
- [x] The product promise names capacity safety, human confirmation and honest infeasibility.
- [x] Success signals are labelled as targets, not results.
- [x] Non-goals keep the scope small.
- [x] Decisions and open questions are recorded.
