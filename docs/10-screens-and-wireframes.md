# 10 — Screens and wireframes

## Purpose

Show what is on each screen, which role can open it, and what the user can do there.

## Depends on

[07-user-stories.md](07-user-stories.md), [08-business-rules.md](08-business-rules.md), [09-flows-and-state-machines.md](09-flows-and-state-machines.md), [design.md](design.md).

## Main content

### Screen map

| Screen | Route (Next.js) | Admin | Coordinator | Driver | Primary job |
| --- | --- | --- | --- | --- | --- |
| Sign in | `/` | Yes | Yes | Yes | Authenticate through Auth0 |
| Auth callback | `/callback` | Yes | Yes | Yes | Handle Auth0 redirect; no visible content |
| Dashboard | `/dashboard` | Yes | Yes | No | Answer "what is waiting, what can carry it, what is wrong, what next?" |
| Fleet overview | `/fleet` | Yes | Yes | No | See and add vehicles; spot problems |
| Delivery orders | `/orders` | Yes | Yes | No | Add, edit, delete and filter orders |
| Vehicle allocation | `/allocation` | Yes | Yes | No | Review draft, move orders, confirm plan |
| Route optimisation | `/routes` | Yes | Yes | No | Inspect each vehicle's route and animated search |
| Breakdown recovery | `/breakdown` | Yes | Yes | No | Report, re-plan, mark repaired |
| User management | `/users` | Yes | No | No | Pre-provision CAVA users and link drivers |
| Driver view | `/drive` | No | No | Yes | See own stops, mark delivered, report breakdown |
| Not authorised | `/no-access` | Yes | Yes | Yes | Explain missing CAVA profile or wrong role |

A driver who opens a coordinator route gets `/no-access`, not a blank screen. All data still comes from the API; route guards only improve navigation.

### Shell (admin and coordinator)

```text
+----------------------------------------------------------------------------+
| CAVA  | Dashboard  Fleet  Orders  Allocation  Routes  Breakdown  Users   |
|       |                                  [Live dot]  Asha (Coordinator) Sign out |
+--------+-------------------------------------------------------------------+
| nav    |  <main>                                                           |
| 232px  |  max-width 1600px; page header; content                           |
+--------+-------------------------------------------------------------------+
```

- The header is 64 px high. The left nav is 232 px on ≥ 1280 px, a collapsible rail at 1024–1279 px, and a bottom sheet menu below 1024 px.
- "Users" appears only for admin. Driver never sees this shell.
- Connection state is always visible: **Live** (solid white dot), **Reconnecting** (hollow white ring, slow pulse), **Offline** (hollow smoke ring with slash, no pulse). Text is always present.
- The shell uses ink with a faint neutral smoke field. Page titles and section headings use the text reveal once on mount; data updates do not replay it.

### 1. Sign in (`/`)

```text
+---------------------------------------+------------------------------------+
| NIGHT DEPOT brand panel (ink)          | Sign in card (surface)             |
| Three.js smoke yard, white light      | "Start the dispatch day"           |
| "Plan the load. Keep the day honest."  | [ Continue with Google ]  (white)  |
| Day ledger (Lenis scroll):             | or                                 |
| 01 Load 800 kg into 3 vehicles         | Email [..................]         |
| 02 Confirm a plan your drivers can see | Password [..............]          |
| 03 Re-plan before the day breaks       | [ Sign in with email ]   (quiet)   |
| "Simulated routing in the demo"        | Trouble signing in? Ask your admin.|
+---------------------------------------+------------------------------------+
```

- The Google button calls Auth0 Universal Login with `connection: "google-oauth2"` only if the team wants to skip the Auth0 prompt. With one social connection, the Auth0 page can show Google directly.
- The email/password form calls Auth0 database login and is hidden if that connection is off. It is not a Supabase Auth form.
- After Auth0 redirects to `/callback`, the app calls `GET /me`. No CAVA profile → `/no-access` with "Your sign-in worked, but CAVA access is not set up yet."
- Three.js and Lenis are limited to the left brand panel (≥ 1024 px, motion allowed). The form never waits for them.

### 2. Dashboard (`/dashboard`)

```text
+----------------------------------------------------------------------------+
| Dashboard                         Service date [ 25 Dec 2026 v ]  Refresh |
+----------------+----------------+----------------+-------------------------+
| PENDING ORDERS | VEHICLES FREE  | PLANNED LOAD   | ALERTS                  |
| 3              | 2 / 3          | 760 / 1,000 kg | 2 open                  |
+----------------+----------------+----------------+-------------------------+
| Vehicle load rails                         | Map / route preview          |
| Van A  O2 O4 O5       490 / 500 kg  [|||||]- | Simulated road grid, blank   |
| Van B  O1 O3          270 / 300 kg  [||||-]  | map canvas; depot + stops     |
| Auto C O6              60 / 200 kg  [|------] | or "No confirmed plan yet"    |
+--------------------------------------------+---------------------------------+
| NEXT ACTION  [ Suggest plan ]  or  [ Review draft ]  or  [ Re-plan ]       |
+----------------------------------------------------------------------------+
| Alerts: Van B breakdown — 2 orders back in pending   [ Open recovery → ]   |
+----------------------------------------------------------------------------+
```

- Four question cards first: waiting, can carry, going wrong, what next.
- The load rail is the signature component; every vehicle has a numeric load and free kg as text.
- Alerts are stacked by priority using icon, border and hatch, never colour. Missing-window notices are advisory with a dashed border.
- Next action follows the rule table below. Empty state when there are no vehicles: "Add a vehicle to start planning." CTA: Add vehicle.

### Next action rule order

| Order | Condition | Next action |
| --- | --- | --- |
| 1 | No available or breakdown vehicles | Add vehicle |
| 2 | No pending or assigned orders for the date | Add orders |
| 3 | Open breakdown incident AND pending orders exist (work was released or already waiting); no open draft | Re-plan |
| 4 | Open draft exists | Review draft |
| 5 | Pending orders exist, no confirmed plan for date | Suggest plan |
| 6 | Pending orders exist and a confirmed plan exists | Re-plan |
| 7 | Draft has unassigned orders and is still open | Review draft |
| 8 | Open breakdown incident with no pending orders and no open draft | Mark repaired (opens Breakdown recovery) |
| 9 | Otherwise | "No action needed" |

### 3. Fleet overview (`/fleet`)

```text
| Fleet                                                    [ + Add vehicle ] |
| [ All ] [ Available ] [ Breakdown ] [ Inactive ]                           |
| Van A      MH-12-AB   500 kg   available   Driver: Ravi     Edit           |
| Van B      MH-12-CD   300 kg   breakdown   Driver: Meera    Edit / View    |
| Auto C     MH-12-EF   200 kg   available   Driver: —        Edit           |
```

Add/edit drawer fields: name, registration (optional), usable capacity kg, status (available/inactive only in the generic form), linked driver shown read-only with "Change in Users". Errors sit under fields. Breakdown status links to Breakdown recovery.

### 4. Delivery orders (`/orders`)

```text
| Delivery orders            Service date [ 25 Dec ]        [ + Add order ] |
| [ Search code or customer ] [ Status v ]                                   |
| Code  Customer       Weight  Window      Status     Vehicle   Actions      |
| O1    Sharma Stores  180 kg  09:00–11:00 pending    —         Edit Delete   |
| O2    Mehta Mart     220 kg  —           assigned   Van A     View          |
```

- Add/edit modal: order code, service date, customer, address, latitude, longitude, weight kg, optional window start/end.
- Delete confirms inline. Assigned/delivered rows hide Edit/Delete and explain "Re-plan to change this order."
- Pending rows with no window show a small "No window" advisory chip, not an error.

### 5. Vehicle allocation (`/allocation`)

```text
| Vehicle allocation     Draft v4 · seed 20261225 · Graph distances  [Discard] |
+----------------------------------------------------------------------------+
| Van A  [load rail] 490 / 500 kg   10 kg free    O2  O4  O5                |
| Van B  [load rail] 270 / 300 kg   30 kg free    O1  O3                    |
| Auto C [load rail]  60 / 200 kg  140 kg free    O6                        |
| Unassigned (0)                                                             |
+----------------------------------------------------------------------------+
| [ Move order v ] [ Remove from vehicle ] [ Reorder ]    [ Compare ]        |
| Baseline greedy: 6 served / 820 kg / 9.8 km  |  GA: 6 served / 8.4 km (-14%) |
+----------------------------------------------------------------------------+
| [ Confirm plan ]  disabled when stale, overloaded, or no valid draft       |
+----------------------------------------------------------------------------+
```

- A move opens a small destination picker. The picker disables a vehicle that cannot take the order and shows why: "Auto C: 140 kg free, needs 180 kg (40 kg short)."
- If a race occurs, the server's 422/409 is shown in a fixed error banner; the draft reloads.
- Confirmation dialog: date, served count, unassigned count, distance and "Drivers will see this plan immediately." Button: **Confirm plan**.
- Discard dialog: "Discard this draft? The last confirmed plan stays active."

### 6. Route optimisation (`/routes`)

```text
| Route optimisation   Plan confirmed 25 Dec  v3   Vehicle [ Van A v ]       |
+----------------------------------------------------+-----------------------+
| Map (mapcn + MapLibre, blank canvas)               | Van A · 3 stops       |
| [Simulated road grid v1]  [expanded nodes 34]      | 1 O2 Mehta Mart 15 min|
| grid roads, depot, numbered stops, white route     | 2 O4 ...              |
|                                                     | 3 O5 ...              |
|                                                     | Total 8.4 km · ~21 min|
| [ ▶ Play search ] [ Pause ] [ Skip ] [ Speed 1x ]  | Legs table            |
| "Search: 34 of 81 nodes settled"                    |                       |
+----------------------------------------------------+-----------------------+
| Persistent label: Simulated road grid — not live streets or traffic        |
```

- Initial view shows the full path and stops. "Play search" animates the Dijkstra settlement, then draws the final path.
- If a stop is unreachable, a high-contrast alert panel (white border, warning icon, hazard strip) names the stop and leg; no line is drawn for that leg.
- Driver's own route reuses the map and player without the vehicle picker or other vehicles.

### 7. Breakdown recovery (`/breakdown`)

```text
| Breakdown recovery         [ Report breakdown ]                           |
| Open incidents                                                             |
| Van B · reported 10:42 by Meera · note "clutch failed"   [ Mark repaired ]|
| Affected orders: O1 pending, O3 pending                                    |
| [ Suggest re-plan ]                                                        |
| Resolved incidents (collapsed)                                             |
```

- "Report breakdown" lets admin/coordinator choose vehicle + optional note. Driver gets the same action on own vehicle in Driver view.
- A vehicle with an open draft shows "A draft is waiting. Review it before re-planning."
- Resolved rows show who repaired and when.

### 8. User management (`/users`, admin only)

```text
| Users                                                      [ + Add user ] |
| Name           Email                    Role          Linked vehicle  Auth0 |
| Asha Rao       asha@example.com         coordinator   —               Linked |
| Ravi Kumar     ravi@example.com         driver        Van A           Linked |
| Meera Nair     meera@example.com        driver        —               Not signed in |
```

- Add user: email, full name, role. Save creates only the CAVA profile. Helper text: "Ask the person to sign in with Google using this exact email. Only an admin can grant access."
- No password field and no Auth0 secret appears in this screen. Changing a driver's vehicle is a select showing vehicles not linked to another driver.
- Action: change role, disable/re-enable, unlink vehicle. Last-admin protection shows an inline error.

### 9. Driver view (`/drive`)

```text
+--------------------------------------+
| CAVA   Van A · Ravi       [Live]     |
| 2 of 3 delivered              Sign out |
+--------------------------------------+
| [ Map ]  [ Stops ]                   |
| Route: 3 stops · 8.4 km · ~21 min    |
| Simulated road grid                  |
| [ ▶ Play route ]                     |
+--------------------------------------+
| 1  O2  Mehta Mart            assigned|  <- next stop, white edge
|    221 Lake Road, Demo Nagar         |
|    220 kg                            |
|    [ Mark delivered ]  (white, 48px)|
| 2  O4  ...                           |
| 3  O5  ...                           |
+--------------------------------------+
| [ Report breakdown ]  (outlined, quiet) |
+--------------------------------------+
```

- One column, 360 px minimum, 48 px touch targets, sticky delivered action for the next stop.
- "Mark delivered" confirms inline; repeat presses are disabled while in flight. On success, the card moves to Delivered.
- "Report breakdown" opens a sheet with optional note and "This returns your undelivered stops to the coordinator." It does not mark stops delivered.
- Empty states: no vehicle linked ("Your account is not linked to a vehicle yet."); no confirmed plan ("No confirmed stops yet."); offline ("Showing the last loaded stops. Reconnecting…").

### Shared states

| State | Behaviour |
| --- | --- |
| Loading | Skeleton blocks in the shape of the final content; never a full-page spinner after first load |
| Cold start | Banner "Waking the server. This can take about a minute." with retry progress; no duplicate writes |
| Empty | One sentence explaining the empty state and one primary action |
| Error | Inline banner with error code, plain message and retry; field errors stay under fields |
| Stale | Banner "This changed on another screen." with Reload |
| Offline | Badge Offline/Reconnecting; actions that write are disabled until reconnected or show a retry |

### Copy rules

- Buttons name the result: "Suggest plan", "Confirm plan", "Mark delivered", "Report breakdown". The toast repeats the past tense: "Plan confirmed", "Order marked delivered".
- Capacity errors state the numbers: "Auto C would carry 240 kg. Its limit is 200 kg. Remove 40 kg."
- Never say "Error occurred" or "Something went wrong" alone. Say what failed and what to do next.
- Do not use "Submit", "OK", or "Proceed" as primary actions.

## Decisions

| ID | Decision |
| --- | --- |
| D-32 | Sign in is an Auth0 Universal Login redirect from the Next.js static SPA. |
| D-33 | Dashboard next action follows the ordered rule table, not ad hoc conditions. |
| D-34 | Driver view shows its own map player and one primary action per stop. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-31 | Auth0 Universal Login can display the Google button for this tenant. |
| A-32 | A phone at 360 px is the smallest supported driver width. |
| A-33 | Dispatch desks are at least 1280 px wide; tablets use the collapsed nav. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-31 | Should the Sign in page show the email/password fallback in production? | Hidden when Auth0 database connection is disabled. |
| OQ-32 | Should the dashboard map preview show all vehicles or the selected one? | Selected confirmed vehicle; default first with stops. |
| OQ-33 | Does the driver need customer phone numbers? | No. |

## Done checklist

- [x] All nine requested screens and Auth0 callback exist.
- [x] Each screen states its role, content and actions.
- [x] Every primary action has an ID, a state and an error path.
- [x] Capacity, overload and stale data appear in the UI.
- [x] Driver screen is designed for one hand and a small phone.
- [x] Sign-in is Auth0, not Supabase Auth.
