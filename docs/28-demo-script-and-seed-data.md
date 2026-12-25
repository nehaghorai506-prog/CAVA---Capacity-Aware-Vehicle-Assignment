# 28 — Demo script and seed data

## Purpose

Give a repeatable demo using fictional data, with nothing more than a browser, the deployed free-tier stack and Auth0 sign-in.

## Depends on

Documents 17, 19–21, 25, 27.

## Main content

### 1. Demo shape

- **Length:** about 8–10 minutes.
- **Roles shown:** coordinator (desktop), driver (phone-sized window or second browser), admin only if needed for user linking.
- **Data:** 3 vehicles, 6 orders, 1 depot, simulated 9×9 graph.
- **Auth:** Auth0 sign-in. Google is the only social button. Optional email/password fallback if enabled.
- **Core message:** the plan is capacity-safe, a human confirms it, drivers see only their own stops, live updates reach the right people, and CAVA tells the truth when an order cannot be carried.

### 2. Seed data

#### 2.1 CAVA profiles (pre-provisioned)

| Role | Name | Email example | Auth0 identity | Linked vehicle |
| --- | --- | --- | --- | --- |
| Admin | Demo Admin | `cava.admin@example.com` | Google or Auth0 database demo user | — |
| Coordinator | Asha Rao | `cava.coordinator@example.com` | Google or Auth0 database demo user | — |
| Driver | Ravi Kumar | `cava.driver.a@example.com` | Google or Auth0 database demo user | Van A |
| Driver | Meera Nair | `cava.driver.b@example.com` | Google or Auth0 database demo user | Van B |
| Driver | Arjun Das | `cava.driver.c@example.com` | Google or Auth0 database demo user | Auto C |

Replace these emails with the team's real test Google accounts in the seed env/arguments before first sign-in. The profile email must match the Google account email exactly. Do not use real customer emails. If using Google-only, create separate browser profiles or incognito windows for each role. If using the Auth0 database fallback, the operator creates matching Auth0 users (Doc 17 Step 4.6) and shares temporary passwords out of band; **no passwords go in this document or the repo**.

`scripts/seed-demo.ts --date=YYYY-MM-DD` creates/updates these CAVA profiles by email, inserts vehicles, orders, links drivers, and prints IDs. It does not create Auth0 users or passwords. It never stores an `auth0_sub`; binding happens on first sign-in. If a profile already has a different `auth0_sub`, the seed must not overwrite it.

#### 2.2 Vehicles

| Name | Registration example | Capacity kg | Driver | Initial status |
| --- | --- | --- | --- | --- |
| Van A | MH-DEMO-01 | 500 | Ravi Kumar | available |
| Van B | MH-DEMO-02 | 300 | Meera Nair | available |
| Auto C | MH-DEMO-03 | 200 | Arjun Das | available |

Total capacity = 1,000 kg. Registrations are fictional; adjust to valid-looking demo text. Capacity is the usable capacity for the pilot (A-26).

#### 2.3 Orders and coordinates

| Code | Customer (fictional) | Address (fictional) | Node | Lat | Lng | Window | Weight kg |
| --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | Sharma Stores | 12 Market Road, Demo Nagar | `r1c2` | 19.0100 | 73.0200 | 09:00–11:00 | 180 |
| O2 | Mehta Mart | 221 Lake Road, Demo Nagar | `r2c6` | 19.0200 | 73.0600 | — | 220 |
| O3 | Iyer Hardware | 8 Station Lane, Demo Nagar | `r6c7` | 19.0600 | 73.0700 | — | 90 |
| O4 | Khan Pharmacy | 44 Park Street, Demo Nagar | `r7c3` | 19.0700 | 73.0300 | 12:00–14:00 | 150 |
| O5 | Nair Books | 5 School Road, Demo Nagar | `r5c1` | 19.0500 | 73.0100 | — | 120 |
| O6 | Das Electricals | 19 Temple Street, Demo Nagar | `r3c5` | 19.0300 | 73.0500 | — | 60 |

Total weight = 180 + 220 + 90 + 150 + 120 + 60 = **820 kg** against **1,000 kg** capacity. "Demo Nagar" is fictional; coordinates are for the simulated map only. Time windows are recorded and produce advisory warnings only.

#### 2.4 Depot

`r4c4`, 19.0400 N, 73.0400 E, label "Depot (Demo Nagar)". Graph `demo-grid-v1`: 81 nodes, 144 undirected roads, 288 directed edges, estimated speed 25 km/h.

#### 2.5 Expected valid plan (one example, not fixed)

| Vehicle | Orders | Load | Free |
| --- | --- | --- | --- |
| Van A | O2, O4, O5 | 490 kg | 10 kg |
| Van B | O1, O3 | 270 kg | 30 kg |
| Auto C | O6 | 60 kg | 140 kg |

The GA result depends on distances, seed and timing. It may order stops differently, or place orders differently but still validly. **Do not claim the GA returns this exact table unless it does on the demo run.** If needed, move orders manually to match it before the safety-block step.

#### 2.6 Reset for a fresh run

The demo is cleanest with a fresh service date (`DEMO_DATE`) and no open draft or confirmed plan. To reset the same date in a non-production database, run `scripts/seed-demo.ts --date=YYYY-MM-DD --reset-demo-date` (only deletes draft/abandoned/superseded plans, incidents, and orders for that date created by the demo marker, then recreates them). It must refuse if it detects non-demo data. Back up first. The reset must not touch Auth0 identities or profiles' `auth0_sub` links.

### 3. Pre-demo checklist

- [ ] API is awake: open Dashboard 2 minutes before the demo, or call `/health/ready`.
- [ ] Seed loaded for the chosen demo date; Dashboard shows 6 pending orders, 3 available vehicles, 0 incidents, no active draft.
- [ ] Auth0: Google button works with the coordinator's test account; driver test account linked to Van A; fallback accounts (if used) work.
- [ ] Admin has linked drivers correctly; no unexpected second coordinator tab is open on the draft.
- [ ] Supabase Auth0 Third-Party Auth still shows ENABLED with `dev-c2ahg5e8qz7sbd55.jp`; only Google social is on.
- [ ] Project is not paused; Redis is reported `ok`/`degraded` but not blocking.
- [ ] Manual backup/export taken if needed.
- [ ] Browser zoom at 100%; desktop window ≥ 1280 px; second window sized like a phone (~390 px) for Driver view.
- [ ] All test accounts use fictional records only.

### 4. Demo script

| Step | Time | Who / screen | Action | What to see / say | Fallback |
| --- | --- | --- | --- | --- | --- |
| 1 | 0:00–0:45 | Coordinator browser → Sign in | Open app, press **Continue with Google**, sign in as coordinator. | Auth0 Universal Login shows Google; land on Dashboard. Say CAVA roles come from CAVA, not from the Google account. | If server sleeps, show "Waking the server" and use the wait to explain free-tier sleep; retry. |
| 2 | 0:45–1:45 | Admin (optional tab) → User management / Driver window | Show 3 drivers and links: Ravi→Van A, Meera→Van B, Arjun→Auto C. In second window, sign in as Ravi via auth.cava.driver.a and open Driver view. | Driver sees "No confirmed stops yet" and only Van A. No other vehicle is listed. | If no second Google session, use a separate browser profile; if first link is pending, check admin pre-provisioned the same email. |
| 3 | 1:45–2:45 | Coordinator → Dashboard / Delivery orders | Show 6 pending orders totaling 820 kg and 3 available vehicles totaling 1,000 kg. Point out O1's stored window. Do not add invalid data live unless showing validation; the six orders are already seeded. | Capacity total fits by 180 kg. Time window is recorded but not enforced (warned). | If seed is missing, run reset before demo; do not improvise live data. |
| 4 | 2:45–3:45 | Coordinator → Vehicle allocation | Press **Suggest plan**. Wait for the draft. | Show per-vehicle Load rails (load/free kg), stop order, unassigned list (0), comparison strip with distance basis "Graph distances · demo-grid-v1", seed and stopping reason. | If >5 s, say planning is running; if it times out, show the honest error and retry. Do not claim a result you did not see. |
| 5 | 3:45–5:00 | Coordinator → Vehicle allocation | Safety block: find Auto C with O6 (60 kg, 140 free). Try to drag/move **O1 (180 kg)** onto Auto C. | Move is refused: "Auto C would carry 240 kg. Its limit is 200 kg. Remove 40 kg." Draft unchanged (version unchanged). Do not confirm overload. Then move O1 back/leave as is. | If O1 is already not on Van B in the returned plan, use another over-capacity move that is clear from the rail, e.g. O2 onto Auto C (60+220=280 > 200). The point is the refusal, not the exact order. |
| 6 | 5:00–6:00 | Coordinator → Vehicle allocation | Adjust draft if desired to match the sample plan (Van A O2/O4/O5, Van B O1/O3, Auto C O6). Press **Confirm plan**; confirm dialog names date and "Drivers will see this plan immediately." | Plan becomes confirmed; orders become assigned; buttons disable; driver window updates live (Ravi sees O2, O4, O5 in order). | If a 409 appears, it means state changed; reload and redo. Show it as the stale-write guard if it happens. |
| 7 | 6:00–7:00 | Ravi's Driver window | Point out only Van A stops; open route; press **Play route search** (or if reduced motion is on, press Play and note static skip). | Map shows 81-node grid, persistent "Simulated road grid — not live streets or traffic" label, Dijkstra settled nodes in fog grey, then white path from depot through stops and back; totals in leg table. | If WebGL unavailable, use SVG/leg table fallback and say so. If network slow, let it finish; do not fake. |
| 8 | 7:00–8:00 | Ravi's Driver window → mark O2 delivered | Press **Mark delivered** on O2. | O2 moves to Delivered with timestamp; Coordinator Dashboard pending/assigned and progress update live within 2 s. O2 remains in history; Ravi cannot undo. | If socket disconnected, badge shows Reconnecting; it resyncs. Demonstrate offline/reconnect only if needed. |
| 9 | 8:00–9:00 | Meera's Driver window → Report breakdown | Sign in as Meera (Van B) and press **Report breakdown**; add note "clutch failed"; confirm. | Van B becomes breakdown; incident opens; O1 and O3 return to pending; O2 stays delivered on Van A; Van A's stops are untouched. Coordinator Dashboard shows alert and next action Re-plan. | If Meera's driver window isn't open, coordinator can report for Van B from Breakdown recovery; the rule is same. |
| 10 | 9:00–10:30 | Coordinator → Vehicle allocation / Breakdown recovery | Press **Re-plan** / **Suggest plan** for the date. Show the draft: Van B excluded, delivered O2 excluded, O6 kept on Auto C, O3 added to Auto C (150 kg), O1 in Unassigned with its reason. If a valid draft differs in stop order, explain the same loads from the screen; do not hand-edit loads. Press **Confirm plan**. | Auto C: O6 + O3 = 150 kg, 50 kg free. Van A unchanged at 490 kg. O1 (180 kg) fits nowhere: Auto C would be 240 kg and Van A would be 670 kg; Van B is broken. Say: "CAVA does not force O1 in. It shows it unassigned, and the coordinator confirms the feasible part." After confirm, live stops update only for Auto C. | If GA somehow leaves O3 out, move O3 to Auto C manually (60+90=150) and confirm; if it tries to add O1, the server must refuse (60+180=240 > 200). Never claim a plan that is not shown. |
| 11 | 10:30–11:00 | Coordinator → Breakdown recovery | Press **Mark repaired** for Van B. | Incident resolves; Van B available again; no orders auto-assigned. Next action for pending O1 can be Re-plan for a later trip/repaired vehicle. | Stop here or press Suggest plan again to show O1 can be planned on repaired Van B with a new confirmation. |

**Demo honesty notes:**
- The GA suggestion before the breakdown may differ from the sample; adjust manually or present the returned valid plan.
- The GA might theoretically leave O6 or different orders unassigned only if the data is inconsistent; with 820 kg vs 1,000 kg and these weights, a valid plan serving all 6 exists. Tests assert the demo scenario returns 6 served when the dataset is unchanged. If a run does not, it is a defect, not something to hide.
- Travel distances and durations are simulated/estimated. Say so every time the map is shown.
- The interface is monochrome by design: warnings and danger use icons, borders and hatch, not colour. Text reveals finish in under a second; with reduced motion on, content appears at once.
- All customer names, addresses, registrations and coordinates are fictional.
- Never read passwords or tokens aloud; never show the Auth0 Action secret/Google client secret on screen.

### 5. What the viewer should remember

1. Capacity is a hard limit, and the refusal gives exact kilograms.
2. A person confirms every plan and every re-plan.
3. A driver sees only their own vehicle and stops.
4. A delivery reaches the coordinator live; event names and server checks make it safe.
5. A breakdown keeps delivered work, returns only affected orders, and re-planning is honest about an order that cannot fit.
6. The route is a labelled simulation of Dijkstra's search, not a claim about real traffic.

### 6. Demo failure playbook

| Failure | What to say | What to do |
| --- | --- | --- |
| Cold start | "The free API wakes in about a minute. The screen is telling us it is waking." | Wait for retry; use the time to explain free-tier limits. |
| Auth0/Google login fails | "Sign-in is down; the CAVA API still rejects unverified requests." | Check Auth0 logs; use pre-created fallback account if configured; otherwise reschedule the sign-in portion. |
| GA returns a different plan | "This is a valid suggestion from the same data. Let me show the loads." | Use returned plan; adjust manually if needed. |
| Stale conflict on confirm | "Another tab changed this draft, so CAVA refused to overwrite it." | Reload, redo; this is a feature, not a crash. |
| Map/WebGL fails | "This device has no WebGL; we use the accessible route summary." | Show leg table and fallback; route still reviewable. |
| Driver socket offline | "The badge shows Reconnecting; REST resync will catch up." | Reconnect; if it persists, use another device/window. |
| Breakdown/re-plan edge case | "CAVA shows what fits; one order cannot be carried today." | Walk through loads on screen; do not force a fake plan. |

### 7. Seed and reset commands (targets for Iteration 3/6)

```bash
pnpm seed:demo -- --date 2026-12-25 --coordinator-email cava.coordinator@example.com \
  --driver-a-email cava.driver.a@example.com --driver-b-email cava.driver.b@example.com \
  --driver-c-email cava.driver.c@example.com --admin-email cava.admin@example.com
# Clean demo-date reset in a non-production DB, after backup:
pnpm seed:demo -- --date 2026-12-25 --reset-demo-date
```

Seed guarantees: idempotent for the same date (no duplicate order codes/vehicles), refuses to run if the database has real-looking non-demo data for the date and `--reset-demo-date` is passed, never creates Auth0 users, never sets `auth0_sub`, never calls paid services. Tests: TC-093.

### 8. Planned evaluation (separate from the scripted demo)

If three dispatch coordinators are available, run five planning scenarios each, including deliberately overloaded cases. Record overload flags, capacity errors, completion count and whether they can explain feasibility. Targets are in Doc 02/24 (TC-100, TC-101). If fewer than three take part, report the real number and do not claim the target was met.

## Decisions

| ID | Decision |
| --- | --- |
| D-91 | All demo customers/addresses/registrations are fictional; demo emails are replaced by team test accounts at seed time. |
| D-92 | Seed creates CAVA profiles only; Auth0 identities are created separately or bound on first Google sign-in. |
| D-93 | Demo re-plan keeps O6 on Auto C, adds O3 (150 kg) and leaves O1 unassigned; the coordinator confirms the feasible part. |
| D-94 | The demo never forces the GA to return one exact plan; the presenter explains the plan actually shown. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-84 | Separate Google accounts or two browser profiles are available for coordinator and drivers. |
| A-85 | Presenter can run a desktop browser and a second phone-sized window side by side or on two devices. |
| A-86 | The demo environment is warmed and seeded shortly before the audience arrives. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-95 | Use Google-only for demo, or enable Auth0 database fallback for driver accounts? | Google-only if separate test accounts are easy; otherwise enable fallback per Doc 17. |
| OQ-96 | Is the demo live over a hotspot or a stable network? | Hotspot backup; avoid first cold start on stage. |
| OQ-97 | Should the last step also show O1 planned on repaired Van B? | Optional 60-second extension if time allows. |

## Done checklist

- [x] Seed data matches the brief's weights and totals.
- [x] Auth0 demo sign-in steps and pre-provisioning are explicit; no passwords in docs.
- [x] Demo script has expected results, safety block, live update, animation and breakdown.
- [x] Re-plan ambiguity (O1 vs O3) and the Auto C + O6 correction are stated honestly.
- [x] Failure playbook and pre-demo checklist exist.
