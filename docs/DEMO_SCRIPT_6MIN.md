# CAVA — 6-minute demo script

## Purpose

A timed, word-for-word script for a 6-minute screen recording of CAVA running on real Kolkata roads, with real sign-in, hosted data and live updates. It is the short cut of [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md), which holds the setup, accounts and troubleshooting.

## Scope

Covers what to show, what to click and what to say, minute by minute. Excludes deployment and setup; see [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md) and [25-deployment-and-environments.md](25-deployment-and-environments.md).

## Before you press record (2 minutes, off camera)

1. Start the stack: `pnpm db:up` (only if you use local services), `pnpm --filter @cava/api dev:hosted`, `pnpm --filter @cava/web dev`.
2. Fresh data: from `apps/api`, run `pnpm demo fresh` and type `DELETE`. You get six pending Kolkata orders (820 kg) and three available vehicles (1,000 kg).
3. In a terminal next to the browser, run `pnpm demo run`. Wait until it prints the three driver sign-ins and "waiting for you to confirm the first plan".
4. Browser at 1440×900, zoom 100%, signed in with Google as the coordinator. Open the Dashboard. Close other tabs.
5. Recorder: browser window plus the terminal (side by side, or terminal as a small overlay).

## Script

| Time | Screen | Do | Say |
| --- | --- | --- | --- |
| 0:00–0:30 | Landing `/` | Let the hero map animate. Scroll to the capacity demo, click **Move O1 (180 kg) onto Auto C** | "CAVA assigns deliveries to vehicles and never lets a vehicle go over its limit. Here a 180 kg order would put Auto C at 240 kg. CAVA refuses, names the 40 kg, and changes nothing." |
| 0:30–0:50 | Login → Dashboard | Click **Sign in** (already signed in, it opens the console) | "Sign-in is Auth0, with Google for staff and email and password for drivers. What a person may do comes from CAVA, not from the Google account." |
| 0:50–1:30 | Dashboard | Point at the glance row, the map, the fleet panel | "Today in Kolkata: six orders, 820 kilograms, three vehicles with 1,000 kilograms of capacity. The map is real OpenStreetMap roads from our depot at Moulali. Times are estimates, not live traffic." |
| 1:30–2:10 | Dashboard → Allocation | Click **Suggest plan** | "A genetic algorithm builds the draft over real shortest paths. It is never worse than the greedy baseline shown here, and nothing is live until a person confirms it." |
| 2:10–2:40 | Allocation | **Move order** on a stop onto **Auto C** until it would pass 200 kg, click **Move order** | "If I try to overload Auto C, CAVA says exactly how many kilograms over it would be. The draft is unchanged. The database enforces the same rule." |
| 2:40–3:00 | Allocation | **Confirm plan** → dialog **Confirm plan** | "One click, one transaction. Drivers see their own stops immediately." Terminal prints "plan v… confirmed". |
| 3:00–3:30 | Terminal → Dashboard | Press Enter in the terminal (Ravi delivers) | "Ravi, driving Van A, marks his first stop delivered from his phone. Watch the dashboard: delivered goes up and the activity feed updates over the WebSocket, with no reload." |
| 3:30–4:00 | Terminal → Dashboard | Press Enter (Van B breaks down) | "Now Van B breaks down near Sealdah. The alert appears at once. Only Van B's undelivered orders go back to pending. Everything already delivered stays delivered." |
| 4:00–4:50 | Dashboard → Allocation | Click **Re-plan**. Point at **Unassigned** and its reason. **Confirm plan** | "Re-planning works with what is left: Van B is excluded and delivered work is kept. One order no longer fits anywhere, and CAVA says so with the numbers instead of forcing it onto a vehicle. I confirm the part that fits." |
| 4:50–5:20 | Terminal → Routes | Press Enter (Arjun and Ravi deliver). Open **Routes**, pick **Auto C**, **Play route search** | "Here is Dijkstra searching the Kolkata road network, then the route Auto C will drive, leg by leg." |
| 5:20–5:45 | Breakdown | **Mark repaired** | "When Van B is fixed, it is available again. Nothing is reassigned automatically. The coordinator stays in charge." Terminal prints "Demo complete". |
| 5:45–6:00 | Dashboard | Hold on the final dashboard | "Capacity is a hard limit, a person confirms every plan, drivers see only their own work, and the plan is honest about what does not fit. That is CAVA." |

## If something goes wrong on camera

| Symptom | Say | Do |
| --- | --- | --- |
| Draft gives a different split | "This is a valid plan from the same data." | Continue; the refusal and confirmation still work. Use **Move order** to show any overload. |
| "This changed on another screen" | "CAVA refused to overwrite a newer version." | Click **Reload**, repeat the step. |
| Badge shows Reconnecting | "The live link dropped; it resyncs by itself." | Wait two seconds. |

## Acceptance criteria

- The recording is 6:00 or less and shows each step in the script.
- Every live update (delivery, breakdown, re-plan) appears without a page reload.
- No secret, token or password appears on screen.

## Related documents

- [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md)
- [28-demo-script-and-seed-data.md](28-demo-script-and-seed-data.md)
- [20-routing-and-dijkstra.md](20-routing-and-dijkstra.md)
