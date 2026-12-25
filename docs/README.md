# CAVA documentation

**Product:** CAVA — Capacity-Aware Vehicle Assignment  
**Team:** Innoventix — Tiyasa Banerjee, Neha Ghorai, Sambit Das, Soumyajit Mondal  
**Package date:** 24 December 2026  
**Status:** Documentation baseline for review. No application code exists yet.

CAVA is a web application for dispatch coordinators in small and mid-sized delivery teams. It turns a day's orders into safe vehicle loads, confirms a plan, shows drivers their stops, and re-plans when a vehicle breaks down.

## How to read this package

Read in number order. Every document has the same parts: purpose, depends on, main content, decisions, assumptions, open questions, and a done checklist.

The single source for requirement-to-story-to-test links is [traceability.md](traceability.md). The visual build contract is [design.md](design.md). External facts and their limits are in [references.md](references.md). The prompt to start the build in another LLM is [START_PROMPT.md](START_PROMPT.md). The continuation prompt for the next build session is [NEXT_PROMPT.md](NEXT_PROMPT.md).

| Group | Documents | Main question |
| --- | --- | --- |
| A. Product | 01–04 | Why, for whom, and in which release? |
| B. Behaviour | 05–09 | What must it do, and what may never break? |
| C. Interface | 10–11, `design.md` | What does each screen show and how does it look? |
| D. Platform | 12–18 | How do the parts connect, store data, and stay safe? |
| E. Algorithms and recovery | 19–23 | How are plans, paths and failures handled? |
| F. Delivery | 24–28 | How do we test, ship, operate, build and demo it? |

## Decisions that control the whole package

These decisions settle the four questions in the brief and two conflicts inside it.

| ID | Decision | Why | Status |
| --- | --- | --- | --- |
| D-01 | The demo scope is **Phase 1 + Phase 2**. Phase 1 is safe load allocation. Phase 2 adds simulated Dijkstra routing, animation and breakdown recovery. Phase 3 adds real road data and time-window enforcement. | Assignment 5 left route optimisation out of the first prototype. The brief also asks for routing and breakdown recovery. Treating them as the second iteration keeps both true. | Agreed for docs; review with team |
| D-02 | Phase 2 routing uses a **simulated 9×9 road grid**. It is drawn on a blank map canvas and labelled "Simulated road grid". It is not real streets. Phase 3 uses an OpenStreetMap-derived graph. | The demo must work with no paid traffic service. A simulated graph is deterministic, small and honest when labelled. | Agreed for docs |
| D-03 | Time windows are **stored and shown as warnings**, but not enforced by the planner in Phase 1–2. Phase 3 adds them to the fitness function. | The brief lists customer time windows as a later feature. | Agreed for docs |
| D-04 | All mass uses **integer kilograms (kg)**. No other unit is accepted in the pilot. | One unit removes conversion errors. Demo loads are whole kg. | Agreed |
| D-05 | The frontend is **Next.js (App Router) with static export**, in a separate `apps/web` folder, hosted on **Vercel**. The Node API is in `apps/api` on Render. | The team confirmed Next.js and Vercel. A static export avoids a Next.js server and fits Vercel Hobby. This changes the earlier "React + Vite" and Render static site lines. | Agreed |
| D-06 | Identity comes from **Auth0**. The Next.js SPA signs in through Auth0 (Google social, optional email/password fallback). The Node API verifies the Auth0 **access token** on every request and reads the CAVA role from `profiles`. Supabase Third-Party Auth trusts the same Auth0 tenant for **ID tokens** with `role: authenticated`. Browsers do not query application tables directly. | Auth0 owns sign-in. CAVA owns roles and capacity rules. One enforcement point in the API. | Agreed; replaces Supabase Auth |
| D-07 | Planning and routing run **inside the API request**. There is no background worker or job queue. | Render has no free background worker (R1). The pilot input is capped at 40 orders and 8 vehicles. | Agreed |
| D-08 | The visual direction is **"Night Depot: Smoke & Chalk"**: a strict monochrome dispatch desk of pure black, smoked charcoal and maximum white, with a calibrated load gauge as its signature and short text reveals on headings. Three.js and Lenis appear only in the sign-in brand panel. | Gives a distinct identity grounded in the depot, without slowing daily screens. | Agreed for docs |
| D-09 | The pilot is **one workspace** per deployment. There is no multi-tenant organisation model. | The brief describes one dispatch team. Multi-tenancy adds rules that are not requested. | Assumption; confirm |
| D-10 | Phase 1–2 are a **pilot on free tiers**, not a production service. Render says not to use free instances for production (R1). | Free services sleep, free Key Value loses state on restart, and free Supabase projects pause after low activity. | Accepted risk |
| D-11 | **Auth0 is the only identity provider.** Only **Google** is enabled as a social connection. Email/password remains an optional Auth0 database fallback for demo accounts. CAVA users are pre-provisioned by email and role before first sign-in. | This follows the team's Auth0 decision. Pre-provisioning keeps public sign-up from creating staff access. | Agreed for docs |
| D-95 | The static Next.js frontend is hosted on **Vercel** (Hobby). The API and Key Value cache stay on Render; Supabase stays the database. No Render static site and no Next.js server runtime. | The team chose Vercel for the frontend. Vercel serves static output well and removes frontend load from Render's single free service. | Agreed |
| D-96 | The UI is **strict monochrome "Smoke & Chalk"**: pure black `#000000`, ink `#08090A`, charcoal `#141719`, ash `#1E2325`, graphite `#2C3335`, neutral smoke/fog greys and maximum white `#FFFFFF`. No hue. Headings and key copy use blur-to-clear text reveals over a neutral smoke field. | The team asked for smoky charcoal, black, maximum white, text reveals and a monochromatic system. | Agreed for docs |

## Conflicts found in the source material

| ID | Conflict | Resolution |
| --- | --- | --- |
| C-01 | Assignment 5 puts route optimisation outside the first prototype. The brief's daily flow and demo include Dijkstra, map animation and breakdown re-planning. | D-01: Phase 2 is part of the demo build, after Phase 1. |
| C-02 | The stack line says React + Vite. The later instruction says Next.js. | D-05: Next.js static export is the working choice. Vite is rejected for the frontend. |
| C-03 | "What is in this version" lists simulated routing and animation in the first version. The paragraph below calls it a second iteration. | Treated as the same statement: Phase 1 is allocation; Phase 2 is routing and recovery. |
| C-04 | The master prompt says "attach Assignments 1 to 5". The full assignments are not in the workspace or this chat. Only quoted excerpts of P1 and P2 are available. | Document 02 uses only the available excerpts. Nothing else is attributed to the assignments. |
| C-05 | "Usable capacity" and "capacity" both appear. | One stored value, `capacity_kg`. It is the usable capacity. There is no second capacity field. |
| C-06 | Earlier drafts of Documents 01–09 assumed Supabase Auth. The latest instruction says Auth0, and the Supabase project already has the Auth0 Third-Party Auth integration enabled. | D-06 and D-11: Auth0 is the identity provider; Supabase Auth is not used for CAVA sign-in. Document 17 is the setup authority. |

## Package index

| No. | Document | Depends on |
| --- | --- | --- |
| 01 | [Product vision](01-product-vision.md) | — |
| 02 | [Research and evidence](02-research-and-evidence.md) | 01 |
| 03 | [Users and roles](03-users-and-roles.md) | 01–02 |
| 04 | [Scope and phases](04-scope-and-phases.md) | 01–03 |
| 05 | [Functional requirements](05-functional-requirements.md) | 03–04 |
| 06 | [Non-functional requirements](06-non-functional-requirements.md) | 04–05 |
| 07 | [User stories and acceptance criteria](07-user-stories.md) | 03–05 |
| 08 | [Business rules](08-business-rules.md) | 05, 07 |
| 09 | [User flows and state machines](09-flows-and-state-machines.md) | 07–08 |
| 10 | [Screens and wireframes](10-screens-and-wireframes.md) | 07–09, `design.md` |
| 11 | [Design system](11-design-system.md) | 10, `design.md` |
| 12 | [System architecture](12-system-architecture.md) | 04–11 |
| 13 | [Tech decisions](13-tech-decisions.md) | 12 |
| 14 | [Data model](14-data-model.md) | 05–09, 12–13 |
| 15 | [API contract](15-api-contract.md) | 08–09, 14 |
| 16 | [Real-time events](16-real-time-events.md) | 08, 14–15 |
| 17 | [Authentication and RBAC](17-auth-and-rbac.md) | 03, 08, 15–16 |
| 18 | [Security and privacy](18-security-and-privacy.md) | 14–17 |
| 19 | [Genetic algorithm](19-genetic-algorithm.md) | 05–08, 14 |
| 20 | [Routing and Dijkstra](20-routing-and-dijkstra.md) | 05–08, 19 |
| 21 | [Maps and animation](21-maps-and-animation.md) | 10–11, 20, `design.md` |
| 22 | [Redis and background work](22-redis-and-background-work.md) | 12–13, 19–20 |
| 23 | [Failure and recovery](23-failure-and-recovery.md) | 09, 14–22 |
| 24 | [Test strategy](24-test-strategy.md) | 05–23 |
| 25 | [Deployment and environments](25-deployment-and-environments.md) | 12–14, 22 |
| 26 | [Logging and operations](26-logging-and-operations.md) | 22–25 |
| 27 | [Build plan](27-build-plan.md) | 04–26 |
| 28 | [Demo script and seed data](28-demo-script-and-seed-data.md) | 19–21, 25, 27 |
| — | [Design contract](design.md) | 07, 10–11, 21 |
| — | [Traceability matrix](traceability.md) | 05–07, 24 |
| — | [References](references.md) | 02, 13, 25 |
| — | [Start prompt for the build agent](START_PROMPT.md) | README, 05–08, 12–28, `design.md` |
| — | [Next build prompt (continuation)](NEXT_PROMPT.md) | START_PROMPT, 14–28, `design.md` |

## Shared conventions

- **IDs are stable.** `FR-###` functional requirement, `NFR-###` non-functional requirement, `BR-###` business rule, `US-###` user story, `TC-###` test case, `API-###` endpoint, `EVT-###` WebSocket event, `D-##` decision, `A-##` assumption, `OQ-##` open question, `C-##` conflict.
- **Priority:** P0 = needed for the demo; P1 = needed for a safe pilot; P2 = later.
- **Phase:** Phase 1 = safe allocation; Phase 2 = routing and recovery; Phase 3 = real roads, enforcement and scale.
- **Dates and time:** timestamps are stored in UTC (`timestamptz`). A service day is a date in `Asia/Kolkata`. Time windows are local `HH:mm`.
- **Mass:** integer kg everywhere.
- **Status language:** "must" is a requirement; "should" is a strong preference; "may" is optional.
- **Research:** the only user evidence is two quoted lines from P1 and P2. All other beliefs are assumptions.

## Source date for external limits

External limits and library facts were checked on 24 December 2026 from official pages. Free tiers change. Recheck them before deployment. Items that could not be verified are named in [references.md](references.md).

## Final-review summary

The package covers all 28 documents, the design contract, a DTCG token file, references and a full traceability matrix. See the end of [traceability.md](traceability.md) for contradictions, gaps and the go/no-go checklist.
