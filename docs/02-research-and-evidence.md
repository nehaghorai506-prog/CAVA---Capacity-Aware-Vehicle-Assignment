# 02 — Research and evidence

## Purpose

Separate what the team knows from what it believes. Every design choice must point to evidence or a named assumption.

## Depends on

[01-product-vision.md](01-product-vision.md).

## Main content

### Evidence available in this workspace

The workspace contains the product brief and the later setup message. It does **not** contain the files for Assignments 1 to 5. The master prompt asks for them to be attached, but they are absent. This document therefore uses only the quoted excerpts reproduced in the brief.

| ID | Evidence | Source | Type | Confidence |
| --- | --- | --- | --- | --- |
| E-01 | "Sometimes it becomes difficult to assign all the delivery orders because every vehicle has a different carrying capacity." | P1, dispatch coordinator, quoted in brief | Direct quote; selection and method unknown | Medium for P1's view; not generalisable |
| E-02 | "When there is heavy traffic or a customer is unavailable, I have to change my delivery route, which takes extra time." | P2, delivery driver, quoted in brief | Direct quote; selection and method unknown | Medium for P2's view; not generalisable |
| E-03 | CAVA targets small and mid-sized retailers, distributors and delivery teams in busy Indian urban areas. | Brief context | Team-defined target segment | High as intent; not market evidence |
| E-04 | Assignment 5 placed advanced optimisation and alternate routing outside the first prototype. | Brief's scope paragraph | Team decision, not user evidence | High as a project fact |
| E-05 | Sample vehicles are 500 kg, 300 kg and 200 kg; sample orders total 820 kg. | Brief demo | Constructed example | High; arithmetic checked |

### What the evidence tells us

**From E-01 (coordinator):** the hard part is fitting different orders into vehicles with different capacities. A tool that only draws a route does not answer P1's question. Feasibility must be visible: load, free space, and what does not fit.

**From E-02 (driver):** route changes cost time, and changes happen during the day. A driver needs a current stop list, not a paper plan that no longer matches the road. This supports live updates and breakdown re-planning.

**From E-03 and E-04:** the project is a pilot, not a finished commercial product. Scope must stay small enough for a student team on free tiers.

### What the evidence does not tell us

The following are **unknown**. They must not be presented as findings.

- How many people were interviewed, how they were selected, or what questions were asked.
- Whether P1 and P2 are the same organisation or two different organisations.
- How often overloads happen today.
- How long manual planning takes.
- Whether coordinators already use spreadsheets, WhatsApp, ERP software or paper.
- Whether drivers have smartphones, data plans, or mounts in vehicles.
- Whether customers care about time windows in the target segment.
- What the actual vehicle capacities and order weights are.
- Whether a 2-second live update is fast enough for users.
- Whether the planned three-coordinator evaluation has happened. It has not.

### Evidence strength

| Claim | Strength | Handling |
| --- | --- | --- |
| Different vehicle capacities make order assignment difficult for P1. | One direct quote | Treat as a real problem for at least one coordinator. Do not generalise a frequency. |
| Route changes cost a driver extra time. | One direct quote | Treat as a design need. Do not quantify minutes saved. |
| Coordinators need a confirm step. | No direct quote | Team design choice from the hard rule in the brief. Mark as assumption A-07. |
| Drivers should see only their own stops. | No direct quote | Privacy and role rule from the brief. Not a research finding. |
| A genetic algorithm gives useful plans. | No user evidence | Engineering choice. Compare against a greedy baseline in tests. |
| Simulated roads are acceptable for the demo. | Project constraint | From the "no paid traffic service" rule. Mark the map as simulated. |
| Time windows can wait. | Project scope choice | Brief lists them as later. Assumption A-08. |

### Assumptions register

| ID | Assumption | Why we hold it | How we would test it |
| --- | --- | --- | --- |
| A-01 | One coordinator handles 5–40 orders and 1–8 vehicles per day. | Matches the demo and free-instance limits. | Count orders in the evaluation; ask about peak days. |
| A-02 | Most orders are known before the first trip. | The brief describes morning planning. | Ask coordinators how often orders arrive mid-day. |
| A-03 | One depot per workspace. | Every route in the brief starts and ends at one depot. | Ask whether vehicles start from other places. |
| A-04 | A driver is linked to one vehicle at a time. | Fits the simple driver view. | Ask whether drivers swap vehicles within a day. |
| A-05 | Whole-kilogram weights are enough. | All sample data uses whole kg. | Inspect real order sheets. |
| A-06 | Dispatch users have a browser with WebGL2. | mapcn uses MapLibre GL and WebGL. | Test on the team's laptops and lab machines. |
| A-07 | Coordinators want to confirm each plan. | Hard rule in the brief. | Ask in evaluation; observe the demo. |
| A-08 | Time-window enforcement can wait until Phase 3. | Brief lists customer time windows as later. | Ask whether missed windows cause penalties today. |
| A-09 | Drivers can use a phone browser in the field. | Brief asks for a simple phone screen. | Test with drivers on their own phones. |
| A-10 | A simulated grid is clear enough to show Dijkstra. | Demo cannot use paid traffic. | Ask viewers whether the "Simulated" label is clear. |
| A-11 | A 2-second live update is visibly live. | Common UI expectation, not from research. | Measure in user tests and observe. |
| A-12 | Users will accept a cold-start wait after 15 idle minutes. | Render free services sleep (R1). | Tell testers in advance and time the first request. |

### Planned evaluation

The brief sets these targets for testing, not results:

- Ask three dispatch coordinators, if available, to complete five planning scenarios.
- Every deliberately overloaded case must be flagged.
- No plan above capacity can be confirmed.
- Each participant completes at least four of five scenarios without a capacity error.
- Each participant can explain why a suggested plan is feasible.

The evaluation maps to TC-100 and TC-101. If three coordinators are not available, record how many took part and do not claim the target was met.

### Research gaps to close before Phase 3

1. Get the full Assignments 1–5 into the project record with method notes.
2. Confirm whether all participants are from one organisation.
3. Observe one real morning planning session.
4. Check real order weight precision (0.5 kg? grams?).
5. Check driver phone and network conditions.
6. Check whether time windows have penalties.

## Decisions

| ID | Decision |
| --- | --- |
| D-03 | Time windows are recorded, not enforced, until Phase 3. |
| D-04 | Integer kilograms for the pilot. |
| D-02 | Simulated road graph for the demo, labelled as simulated. |
| D-12 | Missing assignment files are not reconstructed or paraphrased. Only available quotes are used. |

## Assumptions

The assumption register above (A-01 to A-12) is the complete list for this document. Each is labelled where it affects later documents.

## Open questions

| ID | Question |
| --- | --- |
| OQ-06 | Where are the full Assignments 1–5, and can they be added to `docs/source/`? |
| OQ-07 | How many people took part in the original research, and how were they chosen? |
| OQ-08 | Were P1 and P2 from the same organisation? |
| OQ-09 | What planning tools and order formats do they use today? |
| OQ-10 | Do drivers have reliable mobile data during routes? |

## Done checklist

- [x] Every quoted line is attributed and not extended.
- [x] Missing assignments are stated plainly.
- [x] Unknowns are separated from evidence.
- [x] Assumptions have IDs and a way to test them.
- [x] Evaluation targets are marked as planned, not achieved.
- [x] No numbers, quotes or findings are invented.
