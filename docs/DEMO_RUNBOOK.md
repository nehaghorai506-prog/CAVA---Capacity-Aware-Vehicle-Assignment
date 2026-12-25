# CAVA demo runbook (hosted, real Kolkata roads)

How to run and record the CAVA demo on the real stack: Auth0 sign-in, hosted Supabase Postgres, hosted Redis, the WebSocket hub, and OpenStreetMap roads for central Kolkata. This file complements [28-demo-script-and-seed-data.md](28-demo-script-and-seed-data.md); where the map differs, this file reflects what is built.

## 1. What is real and what is estimated

| Part | Real | Notes |
| --- | --- | --- |
| Sign-in | Auth0 Universal Login, Google and email/password | Roles come from CAVA profiles, never from Auth0 |
| Data | Supabase Postgres (hosted) | RLS on, no browser access to tables |
| Cache and rate limits | Upstash Redis (hosted) | API keeps working if Redis is down |
| Live updates | WebSocket from the API | Rooms scoped by role and driver vehicle |
| Roads | OpenStreetMap, central Kolkata (BBD Bagh to Gariahat, Howrah bank to Tangra), 12,004 nodes, 28,711 directed edges | Built offline by `scripts/build-osm-graph.mjs`; one-way streets respected. Navi Mumbai graph also available |
| Depot | Moulali, Kolkata | Set with `--depot` when building the graph |
| Orders | Bentinck Street, Gariahat, Park Street, College Street, Bhowanipore, Sealdah | Real localities, fictional customers; same weights as docs/28 |
| Fleet | Van A 500 kg, Van B 300 kg, Auto C 200 kg, plates `WB-DEMO-0n` | Fictional plates |
| Basemap | CARTO dark tiles, shown in greyscale | Attribution stays on screen |
| Travel time | Estimated from road class speeds | Not live traffic; say so on camera |
| Landing hero map | Simulated 9×9 grid | Marketing animation only |

## 2. Accounts

| Role | Sign in with | Vehicle |
| --- | --- | --- |
| Admin | Google: sambit.official2006@gmail.com | — |
| Coordinator | Google: cdevargho@gmail.com | — |
| Coordinator 2 | Google: devarghochakraborty7@gmail.com | — |
| Driver (Ravi) | Email: cdevargho+driver1@gmail.com | Van A, 500 kg |
| Driver (Meera) | Email: cdevargho+driver2@gmail.com | Van B, 300 kg |
| Driver (Arjun) | Email: cdevargho+driver3@gmail.com | Auto C, 200 kg |

The driver password lives only in `.secrets/test-user-password.txt` (git-ignored). Never show it on screen.

## 3. Before recording

1. Start the stack: `pnpm --filter @cava/api dev:hosted` and `pnpm --filter @cava/web dev`. Check `http://localhost:8080/api/v1/health/ready` shows `postgres ok`, `redis ok`, `graph ok`.
2. Reset the demo date for a clean run (deletes only demo orders, plans and incidents for that date, keeps sign-in links), from `apps/api`:
   `node dev/seed-hosted.mjs YYYY-MM-DD kolkata --reset`
   Use today's date in Asia/Kolkata, because the driver view shows today.
3. Open one browser profile per role: coordinator at 1440 px, driver at about 390 px (phone emulation is fine). Sign in to each before you start recording.
4. Recorder: 1440×900 at 30 fps for the coordinator window; capture the driver window side by side or picture-in-picture.

## 3a. Command-line director (recommended for recording)

Run the drivers from a terminal while you record only the coordinator window. Every driver action goes through the real API with a real Auth0 token, so the coordinator screen updates live over the WebSocket.

| Command (from `apps/api`) | What it does |
| --- | --- |
| `pnpm demo fresh` | Deletes every order, plan and incident (asks you to type DELETE), then seeds the six fresh Kolkata orders and resets the fleet |
| `pnpm demo run` | Signs the three drivers in through Auth0, then walks the story: waits for you to confirm, delivers for Ravi, breaks down Van B, waits for your re-plan, delivers for Arjun and Ravi, waits for Mark repaired |
| `pnpm demo status` | Prints today's orders, plans and incidents |

## 4. Shot list (about 9 minutes)

| # | Window | Click | Say / show |
| --- | --- | --- | --- |
| 1 | Landing `/` | Scroll to **Capacity is a hard limit**, click **Move O1 (180 kg) onto Auto C** | The refusal names the exact 40 kg; nothing changes |
| 2 | Landing → **Sign in** → **Continue with Google** | Coordinator | Roles come from CAVA, not Google |
| 3 | Dashboard | Point at the glance row, the map, **Fleet**, **Live activity** | 6 pending, 820 kg; real Kolkata roads from Moulali, estimated times |
| 4 | Dashboard | Press Ctrl/Cmd+K, type "fleet" | Fast navigation; then back to Dashboard |
| 5 | Dashboard → **Suggest plan** | Opens Allocation | Load rails, compare strip: "Road distances · OpenStreetMap", seed, stop reason |
| 6 | Allocation | **Move order** on any order onto **Auto C** until it would pass 200 kg | Refusal text with exact kg; the draft is unchanged |
| 7 | Allocation | **Confirm plan** → dialog **Confirm plan** | Drivers see it immediately |
| 8 | Driver (Van A) | Stops list updates live; open **Map** → **Play route search** | Dijkstra search on real roads, then the route; leg table below |
| 9 | Driver (Van A) | **Mark delivered** on the first stop | Coordinator glance row shows Delivered 1 and a Live activity line, no reload |
| 10 | Driver (Van B) | **Report breakdown** → note → **Report breakdown** | Coordinator gets the hazard alert live |
| 11 | Coordinator | **Re-plan** → review → **Confirm plan** | Broken van excluded, delivered order kept; anything that cannot fit is listed as unassigned with its reason |
| 12 | Coordinator | **Breakdown** → **Mark repaired** | Vehicle available again; nothing auto-assigned |
| 13 | Admin (optional) | **Users** | Pre-provisioned people and link status |

Which orders end up unassigned in step 11 depends on the plan from step 5. With the documented sample loads (Van A O2/O4/O5, Van B O1/O3, Auto C O6) the re-plan gives Auto C = O6 + O3 = 150 kg and leaves O1 unassigned. To show exactly that, use **Move order** in step 6 to arrange the sample loads before confirming.

## 5. Things to say every time a map is on screen

- "These are real OpenStreetMap roads in Kolkata. Distances and times are estimates, not live traffic."
- On the landing page: "This animation runs on a simulated grid."

## 6. If something goes wrong

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Waking the server" | Cold API or database | Wait; it retries |
| Badge says Reconnecting | WebSocket dropped | It reconnects and refetches; no action |
| "This changed on another screen" | Stale draft or version | Click Reload, then redo |
| Access not set up, with a code | Profile or Auth0 setting | The code on the page names the cause |
| Readiness shows 503 for a moment | Hosted Postgres took over 1 s | Retry; it is a readiness probe only |

## Acceptance criteria

- Every step in section 4 can be performed by clicking in the UI, with no terminal.
- Live updates in steps 7, 9 and 10 arrive without a page reload.
- No screen shows a hue; real-road maps show OpenStreetMap and CARTO attribution.

## Related documents

- [28-demo-script-and-seed-data.md](28-demo-script-and-seed-data.md)
- [20-routing-and-dijkstra.md](20-routing-and-dijkstra.md)
- [25-deployment-and-environments.md](25-deployment-and-environments.md)
