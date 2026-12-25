# Traceability matrix and final review

**Status:** Documentation baseline. All tests are planned; none has run because no application code exists yet. This matrix is the single source for requirement → story → test links.

## 1. How to read this matrix

- `FR` functional requirement, `NFR` non-functional requirement, `BR` business rule, `US` user story, `TC` test case.
- A row passes review only when both the story and at least one test exist and are defined in Documents 05–07 and 24.
- Auth0/Supabase identity rules are covered by BR-024, BR-025 and TC-001, TC-002, TC-004, TC-006, TC-080.

## 2. Functional requirements (40)

| Requirement | User story | Tests |
| --- | --- | --- |
| FR-001 Auth0 sign-in and role home | US-001 | TC-001, TC-002 |
| FR-002 Sign out and session end | US-001 | TC-003 |
| FR-003 Admin pre-provisions/changes/disables CAVA user | US-002 | TC-004, TC-005 |
| FR-004 Admin links driver to one vehicle | US-003 | TC-006 |
| FR-005 Admin lists users and links | US-003 | TC-004 |
| FR-010 Add vehicle | US-004 | TC-010 |
| FR-011 Edit/deactivate vehicle | US-004 | TC-010 |
| FR-012 Validate vehicle data | US-004 | TC-011, TC-012 |
| FR-013 Vehicle status and eligibility | US-004, US-019 | TC-010, TC-034 |
| FR-020 Add order | US-005 | TC-013 |
| FR-021 Edit/delete pending order only | US-006 | TC-015 |
| FR-022 Validate order data | US-005 | TC-011, TC-014 |
| FR-023 List/filter/paginate orders | US-007 | TC-016 |
| FR-024 Record time windows and warn | US-005 | TC-013, TC-017 |
| FR-030 Suggest plan with GA | US-008 | TC-020, TC-038 |
| FR-031 Capacity-safe planner | US-008 | TC-020, TC-023 |
| FR-032 Show unassigned orders and reasons | US-009 | TC-021, TC-022, TC-027, TC-054 |
| FR-033 Move/reorder in draft with capacity guard | US-010 | TC-028, TC-029 |
| FR-034 Confirm plan atomically | US-011 | TC-031, TC-032, TC-033, TC-034, TC-036 |
| FR-035 Re-plan | US-013 | TC-035, TC-054 |
| FR-036 Compare GA vs greedy baseline | US-014 | TC-024, TC-037 |
| FR-037 Planning limits, seed, stopping | US-008 | TC-025, TC-026, TC-096 |
| FR-038 Discard draft | US-012 | TC-030 |
| FR-040 Dijkstra route | US-015 | TC-040 |
| FR-041 Route search trace and animation data | US-015 | TC-041, TC-044 |
| FR-042 Route metrics and simulated label | US-015 | TC-043 |
| FR-043 Unreachable stop handling | US-015 | TC-042 |
| FR-050 Driver own stops only | US-016 | TC-007 |
| FR-051 Mark delivered | US-017 | TC-008, TC-050 |
| FR-052 Report breakdown | US-018 | TC-051, TC-052 |
| FR-060 Breakdown releases own undelivered orders | US-018 | TC-051 |
| FR-061 Mark repaired | US-019 | TC-053 |
| FR-070 Role-scoped real-time events | US-020 | TC-007, TC-060, TC-061 |
| FR-071 Reconnect and resync | US-021 | TC-062, TC-063 |
| FR-080 Dashboard summary | US-022 | TC-070, TC-101 |
| FR-081 Dashboard alerts | US-022 | TC-071 |
| FR-082 Dashboard next action | US-022 | TC-072 |
| FR-090 Audit trail | US-023 | TC-073 |
| FR-091 Health endpoints | US-026 | TC-090 |
| FR-092 Deterministic demo seed | US-027 | TC-093 |

## 3. Non-functional requirements (22)

| Requirement | User story | Tests |
| --- | --- | --- |
| NFR-001 Warm read latency | US-007 | TC-095 |
| NFR-002 Planning time budget | US-008 | TC-026, TC-038, TC-096 |
| NFR-003 Confirm latency | US-011 | TC-031 |
| NFR-004 Routing time and trace size | US-015 | TC-040, TC-041 |
| NFR-005 Live event latency ≤ 2 s | US-020 | TC-061 |
| NFR-006 Recovery after restart/cold start | US-021 | TC-063, TC-091 |
| NFR-007 Zero overloads | US-011 | TC-020, TC-023, TC-029, TC-032, TC-100 |
| NFR-008 Server-enforced RBAC and driver isolation | US-024 | TC-005, TC-006, TC-007, TC-008, TC-052, TC-060, TC-080, TC-081 |
| NFR-009 Token/transport protection | US-024 | TC-002, TC-003, TC-060, TC-074, TC-080, TC-082 |
| NFR-010 Log redaction and data minimisation | US-024 | TC-074 |
| NFR-011 Accessibility (WCAG 2.2 AA practices) | US-022 | TC-044, TC-084 |
| NFR-012 Responsive 360 px / 1280 px | US-016 | TC-085 |
| NFR-013 Named browser support and WebGL fallback | US-016 | TC-085 |
| NFR-014 JSON logs and health | US-026 | TC-074, TC-090 |
| NFR-015 Manual backup/restore | US-026 | TC-092 |
| NFR-016 Strict TypeScript and pure domain | US-027 | TC-094 |
| NFR-017 Tests and coverage | US-027 | TC-094 |
| NFR-018 Rate limiting | US-024 | TC-083 |
| NFR-019 Optimistic locking and stale writes | US-025 | TC-033, TC-036 |
| NFR-020 Redis cache-only behaviour and budget | US-021 | TC-063 |
| NFR-021 Database size target | US-026 | TC-090 |
| NFR-022 No paid service in demo | US-027 | TC-093 |

## 4. Business rules (25)

| Rule | Related user stories | Tests |
| --- | --- | --- |
| BR-001 Capacity = `capacity_kg`, integer kg | US-004, US-005 | TC-011, TC-014 |
| BR-002 No draft or confirmed plan above capacity | US-008, US-010, US-011 | TC-020, TC-023, TC-029, TC-032 |
| BR-003 Flag invalid data; never guess | US-004, US-005 | TC-011, TC-012, TC-014 |
| BR-004 Human confirmation for every plan and re-plan | US-011, US-013 | TC-031, TC-035 |
| BR-005 Driver sees only own vehicle and stops | US-016, US-024 | TC-007, TC-060, TC-081 |
| BR-006 Delivery permission | US-017, US-024 | TC-008, TC-050 |
| BR-007 Pending-only edits; delivered terminal | US-006 | TC-015 |
| BR-008 Breakdown release scope | US-018 | TC-051 |
| BR-009 Only available vehicles planned/confirmed | US-004, US-011 | TC-010, TC-034 |
| BR-010 Unassigned orders are shown with reason | US-009, US-013 | TC-021, TC-022, TC-027, TC-054 |
| BR-011 One active confirmed plan per date | US-011 | TC-031, TC-033 |
| BR-012 Supersede only with new confirmation | US-011, US-013 | TC-031, TC-035 |
| BR-013 Confirm all-or-nothing | US-011 | TC-031, TC-032, TC-034, TC-036 |
| BR-014 Integer kg only | US-004, US-005 | TC-011, TC-014 |
| BR-015 Postgres source of truth; Redis optional | US-021 | TC-063 |
| BR-016 Service date/time zone rules | US-005, US-016 | TC-013, TC-050 |
| BR-017 Time windows recorded, not enforced | US-005 | TC-014, TC-017 |
| BR-018 One open draft per date | US-008, US-012 | TC-020, TC-030 |
| BR-019 Delivery is idempotent | US-017 | TC-050 |
| BR-020 Stale version refused | US-025 | TC-033, TC-036 |
| BR-021 Simulated routes labelled simulated | US-015 | TC-043 |
| BR-022 One vehicle per driver; relink closes socket | US-016 | TC-006, TC-060 |
| BR-023 Append-only audit for critical actions | US-023 | TC-073 |
| BR-024 Server-side authorisation from active profile | US-024 | TC-005, TC-008, TC-080, TC-081 |
| BR-025 Auth0 identity links only by verified unique email | US-001, US-002 | TC-001, TC-004, TC-006 |

## 5. User story coverage (27)

| Story | Requirements | Tests |
| --- | --- | --- |
| US-001 | FR-001, FR-002, BR-025 | TC-001, TC-002, TC-003 |
| US-002 | FR-003 | TC-004, TC-005 |
| US-003 | FR-004, FR-005 | TC-004, TC-006 |
| US-004 | FR-010, FR-011, FR-012, FR-013 | TC-010, TC-011, TC-012 |
| US-005 | FR-020, FR-022, FR-024 | TC-011, TC-013, TC-014, TC-017 |
| US-006 | FR-021 | TC-015 |
| US-007 | FR-023 | TC-016, TC-095 |
| US-008 | FR-030, FR-031, FR-037 | TC-020, TC-023, TC-025, TC-026, TC-038, TC-096 |
| US-009 | FR-032 | TC-021, TC-022, TC-027 |
| US-010 | FR-033 | TC-028, TC-029, TC-100 |
| US-011 | FR-034 | TC-031, TC-032, TC-033, TC-034, TC-036, TC-100 |
| US-012 | FR-038 | TC-030 |
| US-013 | FR-035 | TC-035, TC-054 |
| US-014 | FR-036 | TC-024, TC-037 |
| US-015 | FR-040, FR-041, FR-042, FR-043 | TC-040, TC-041, TC-042, TC-043, TC-044 |
| US-016 | FR-050, NFR-012, NFR-013 | TC-007, TC-085 |
| US-017 | FR-051 | TC-008, TC-050 |
| US-018 | FR-052, FR-060 | TC-051, TC-052 |
| US-019 | FR-061 | TC-053 |
| US-020 | FR-070 | TC-007, TC-060, TC-061 |
| US-021 | FR-071, NFR-006, NFR-020 | TC-062, TC-063, TC-091 |
| US-022 | FR-080, FR-081, FR-082, NFR-011 | TC-070, TC-071, TC-072, TC-084, TC-101 |
| US-023 | FR-090 | TC-073 |
| US-024 | NFR-008, NFR-009, NFR-010, NFR-018, BR-024 | TC-005, TC-006, TC-007, TC-008, TC-052, TC-060, TC-074, TC-080, TC-081, TC-082, TC-083 |
| US-025 | NFR-019 | TC-033, TC-036 |
| US-026 | FR-091, NFR-014, NFR-015, NFR-021 | TC-074, TC-090, TC-092 |
| US-027 | FR-092, NFR-016, NFR-017, NFR-022 | TC-093, TC-094 |

## 6. Test case index (69)

All 69 cases are defined in [24-test-strategy.md](24-test-strategy.md): TC-001–008, TC-010–017, TC-020–038, TC-040–044, TC-050–054, TC-060–063, TC-070–074, TC-080–085, TC-090–096, TC-100–101. Every TC traces back to at least one requirement and story in the tables above. TC-100 and TC-101 are planned UAT and have not been run. Manual/soak cases (TC-080 staging, TC-091, TC-092) need the deployed environment; CI-only checks do not prove them.

## 7. Final review

### 7.1 Coverage result

| Set | Count | Mapped to story and test |
| --- | --- | --- |
| Functional requirements | 40 | Yes |
| Non-functional requirements | 22 | Yes |
| Business rules | 25 | Yes |
| User stories | 27 | Yes |
| Test cases | 69 | Yes (all planned, none run) |
| API endpoints | 29 | Yes, all have allowed roles and errors |
| WebSocket events | 13 | Yes, all have recipients and payload keys |

### 7.2 Contradictions found and resolved during writing

| ID | Issue | Resolution |
| --- | --- | --- |
| R-01 | Brief stack says React + Vite; later instructions say Next.js and Vercel. | ADR-01 / D-05 / D-95: Next.js static export hosted on Vercel. Resolved with the team; OQ-01 closed. |
| R-02 | Assignment 5 excludes routing from the first prototype; the brief's demo includes it. | D-01: Phase 1 safe allocation, Phase 2 routing and breakdown recovery; demo = Phase 1 + Phase 2. |
| R-03 | Earlier docs 01–09 used Supabase Auth; later instruction requires Auth0 and screenshot shows Supabase Auth0 integration enabled. | D-06, D-11, Document 17. Supabase Auth removed from CAVA sign-in. |
| R-04 | Auth0 custom `role` claims do not work in access tokens for Supabase; Supabase needs the literal claim in the ID token. | Two-token design: API access token for Node, ID token with `role: authenticated` for Supabase only (R8, R17). |
| R-05 | Auth0 email claim is not in an API access token by default; first-login profile linking needs a verified email. | Post-Login Action adds namespaced `email` and `email_verified` claims to the access token (Document 17 Step 4.4). |
| R-06 | Demo re-plan arithmetic was stated two ways (Auto C load 0 vs O6 retained). | Corrected: O6 stays on Auto C (60 kg). O3 fits at 150 kg; O1 does not fit anywhere and is unassigned. Documents 19, 24 and 28 now agree. |
| R-07 | Next-action rule sent a full-delivery breakdown to "Re-plan" even with no pending orders. | Document 10 rule order now requires pending work for Re-plan; otherwise "Mark repaired" (D-77, TC-072). |
| R-08 | "Supabase for backend and Auth0 for auth" could imply two database access paths. | D-40, D-54: Node API uses direct pooled Postgres; browser uses no Supabase Data API; tables denied by default. |
| R-09 | Free Render Postgres expires after 30 days, conflicting with "permanent records". | Supabase is the only permanent database; Render Postgres not used. |
| R-10 | Design skill default warns against generic near-black + bright accent; the user asked for smoky charcoal, black, maximum white, text reveals and a monochrome system. | Night Depot: Smoke & Chalk uses pure black, smoked charcoal, maximum white and neutral greys only; no hue. Headings/key copy use blur-to-clear text reveals over a smoke field. Three.js/Lenis are limited to sign-in and labelled optional (D-96). |

### 7.3 Gaps and open items before coding or demo

| ID | Gap | Impact | Owner / next step |
| --- | --- | --- | --- |
| G-01 | OQ-01 is resolved (Next.js static export on Vercel). The final Vercel production hostname is still unknown | Callback URLs and CORS use a placeholder until the first deploy | Create the Vercel project early in Iteration 0; record the host (G-15) |
| G-02 | Actual Render API hostname is unknown; Auth0 API audience and SPA env depend on it | Wrong audience breaks all API calls | Create Render service early in Iteration 0, then update Auth0 API identifier and env |
| G-03 | Auth0 tenant internals (RS256, Action, Google, refresh rotation) are unverified; screenshot only proves Supabase side enabled | Sign-in, Supabase integration or refresh can fail | Complete Document 17 checklist and test one real Google login before feature work |
| G-04 | Supabase pooler compatibility with advisory xact locks/deferred triggers untested | Confirm transaction may fail on hosted DB | Test on staging in Iteration 1/2 |
| G-05 | Full Assignments 1–5 are missing | Research evidence is two quotes only | Add originals to `docs/source/` if available |
| G-06 | No automatic backups on free tiers | Data loss risk | Run manual export before demo and schema changes |
| G-07 | Render free sleep, stable WebSocket under heartbeat and 0.1 CPU GA speed are unmeasured | Demo interruption or slow plan | Soak tests TC-091, TC-038 in staging before demo |
| G-08 | mapcn prop/API compatibility and bundle cost unverified; Three.js scene not built | Might need component adjustment or removing brand scene | Prototype mapcn blank map early in Iteration 4 |
| G-09 | Browser E2E depends on Auth0 test users in staging | E2E may be blocked | Decide OQ-60/OQ-83; fallback database test users or manual Google check |
| G-10 | Design has not been rendered or user-tested; 85% near-limit cue is an assumption | Visual issues found late | Visual review at 360/768/1280/1440 in Iteration 6; validate with users |
| G-11 | UAT with three coordinators not scheduled | Success targets cannot be claimed | Schedule before Phase 2 exit or report as not run |
| G-12 | Privacy notice/retention not decided; DPDP review not done | Cannot use real customer data yet | Use fictional demo data; get review before real pilot |
| G-13 | No background worker; large future inputs exceed inline caps | Scaling limitation, not a demo blocker | Keep 40/8 caps; revisit paid worker in Phase 3 |
| G-14 | Auth0 Custom Domain / production tenant not set up | Dev tenant only; okay for pilot | Not required for demo; record as future |
| G-15 | Vercel Hobby bandwidth/fair-use allowance and `vercel.json` header behaviour are not verified for the team's project; frontend hostname unknown | Possible plan or CSP issue found late; Auth0/CORS need the final host | Create the Vercel project early; check usage panel and `curl -I` headers after first deploy; record production host |

### 7.4 Review verdict

**Ready for team review and for Iteration 0 after OQ-58 and OQ-99 are settled.** OQ-01 is resolved: the frontend is Next.js static export on Vercel. The package covers all 28 requested documents, the design contract and tokens, references, and a complete requirement → story → test matrix. It does not claim that any feature is built or tested. The highest-risk items are Auth0/Supabase live configuration (G-03), the final API hostname/audience (G-02), mapcn compatibility (G-08), unmeasured free-tier behaviour (G-07) and Vercel host/headers (G-15). These are scheduled early in [27-build-plan.md](27-build-plan.md) and in [START_PROMPT.md](START_PROMPT.md).

### 7.5 Sign-off checklist

- [ ] Product owner accepts D-01, D-02, D-03, D-04.
- [x] D-05 agreed: Next.js static export, hosted on Vercel (D-95).
- [ ] Team accepts D-06/D-11 (Auth0 + Google only) and the pre-provisioning flow.
- [ ] Auth0 checklist in Document 17 is completed with real tenant values.
- [ ] Supabase Auth0 integration domain matches the tenant and a live ID token test is recorded.
- [ ] Render API hostname and Vercel production hostname are recorded; Auth0 URLs and CORS match.
- [ ] Design contract (Smoke & Chalk monochrome + text reveals) and open questions OQ-37–OQ-41 and OQ-98 reviewed.
- [ ] No application code starts before this sign-off (master prompt working method).
