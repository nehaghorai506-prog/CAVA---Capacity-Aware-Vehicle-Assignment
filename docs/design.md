# CAVA design contract — "Night Depot: Smoke & Chalk"

**Status:** Design baseline for the frontend build. No UI has been built or visually reviewed yet.  
**Applies to:** Next.js (App Router, static export) frontend in `apps/web`, deployed on Vercel.  
**Skill basis:** This is a new design, not an extraction from an existing visual source. The `frontend-design` skill was used to set direction, typography, layout, motion and one signature element. The `anydesign` image/site analysis workflow is not applicable because no reference image or site exists.

## 1. The idea

**Subject:** a dispatch desk at a small urban depot before dawn.  
**Audience:** a coordinator who has 40 orders to fit into 8 vehicles, and a driver reading a phone in daylight.  
**Single job of the product:** make the load limit and the next safe action unmistakable, then get the plan out of the way.

"Night Depot: Smoke & Chalk" is a strict monochrome control room. Surfaces move from smoked charcoal to pure black. Type is maximum white. There is no hue anywhere: no amber, mint, coral, blue, green or red. Status is carried by words, icons, weight, fill, border style and line pattern. The atmosphere is a smoke field: soft, neutral charcoal gradients over black, with sharp white type and clear rules. The signature is a calibrated **Load rail** with a near-limit hatch. Text reveals bring headings and key lines in from blur to clear focus, like a lamp finding a label in a dark depot.

**One signature:** the **Load rail**. A calibrated gauge with quarter marks and a near-limit tick, always paired with exact `kg` numbers. It appears wherever a capacity decision happens. Nothing else competes for attention.

**One controlled risk:** the sign-in brand panel uses a small Three.js "smoke yard" scene and Lenis-driven day-ledger scroll. This is the only 3D or smooth-scroll moment. It is lazy-loaded, desktop-only, reduced-motion aware, and absent from every operational screen.

**Colour rule:** pure black `#000000`, smoked charcoal `#141719`, and maximum white `#FFFFFF` are the anchor colours. Every other colour token is a neutral grey between them. Adding a hue is a defect.

## 2. Colour tokens

| Token | Hex | Role | Notes |
| --- | --- | --- | --- |
| `color.black` | `#000000` | Deepest background, text on white | Pure black; required anchor |
| `color.ink` | `#08090A` | App background and shell base | Near-black smoked base |
| `color.charcoal` | `#141719` | Cards, tables, sidebars | Smoke charcoal surface |
| `color.ash` | `#1E2325` | Inputs, hover, map controls | Third surface level |
| `color.graphite` | `#2C3335` | Borders, dividers, rail track | Non-text; 1 px, or 2 px when focus is not involved |
| `color.smoke` | `#9EA7A6` | Secondary text, captions, explored edges | 6.45:1 or better on all surfaces |
| `color.fog` | `#D5DAD9` | Strong secondary text, quiet fills | 11.24:1 or better on all surfaces |
| `color.white` | `#FFFFFF` | Primary text, primary action fill, final route | Maximum white; 15.88:1 or better on all surfaces |
| `color.mapCanvas` | `#050607` | Simulated map background | Blacker than charcoal |

**Computed contrast (WCAG):**

| Pair | Ratio | Use |
| --- | --- | --- |
| White on Black | 21.00:1 | Primary buttons, inverted panels |
| White on Ink | 19.93:1 | Body and headings |
| White on Charcoal | 18.01:1 | Cards, tables |
| White on Ash | 15.88:1 | Inputs, hover, chips |
| Fog on Ink | 14.10:1 | Secondary body text |
| Fog on Charcoal | 12.74:1 | Captions on cards |
| Fog on Ash | 11.24:1 | Secondary text on raised surfaces |
| Smoke on Ink | 8.10:1 | Muted labels |
| Smoke on Charcoal | 7.32:1 | Meta text |
| Smoke on Ash | 6.45:1 | Meta text on inputs/hover |
| Black on White | 21.00:1 | Text on primary fills |

Rules:
- Use black text on white fills. Use white or fog text on ink, charcoal and ash.
- `graphite` is a border and track colour, not text. Its contrast on charcoal is 1.40:1, so it never carries meaning alone.
- No hue. Do not add amber, yellow, mint, green, coral, red, blue or purple, including in charts, maps, icons, focus rings or toasts.
- Smoke texture is built only from neutral black-to-charcoal gradients and optional 2–3% white grain. It sits on the app shell and sign-in stage. Dense working surfaces stay solid charcoal or ink so text contrast is stable.
- Focus ring is white, 2 px solid, 2 px offset, with a 1 px black inner outline so it stays visible on white fills.
- Status is always shown by text plus at least one of: icon, fill/outline, pattern, or shape. Never by shade alone.

### Status language in monochrome

| State | Visual treatment |
| --- | --- |
| Pending / waiting | Transparent or ink fill, 1 px graphite border, hollow circle, text "Pending" |
| Assigned / in progress | Ash fill, 1 px white border, arrow icon, text "Assigned" |
| Delivered / confirmed / available / live | White fill, black text, check icon, text label |
| Draft | Ash fill, dashed white border, pencil icon, text "Draft" |
| Near limit (85–99%) | White fill with 45° black hatch, `!` icon, text "Near limit" |
| Warning / missing window | Solid charcoal panel, 3 px dashed white/smoke left border, alert icon, text |
| Breakdown / unassigned / error | Black panel, 2 px white border, white/black hazard stripe strip, alert triangle, text |
| Inactive / superseded / offline | Charcoal fill, smoke text, dash or slash icon, text |

## 3. Typography

| Role | Face | Weight | Sizes | Use |
| --- | --- | --- | --- | --- |
| Display | **Barlow Condensed** | 600, 700 | 36/40, 24/28, 48/48 px | Screen titles, section titles, big counts. Uppercase; tracking 0.02em. Short phrases only. |
| Body and UI | **IBM Plex Sans** | 400, 500, 600 | 16/24, 14/20, 12/16 px | Paragraphs, labels, buttons, nav, errors |
| Data | **IBM Plex Mono** | 500 | 14/20, 12/16 px | kg values, order codes, distances, seeds, timestamps |

Implementation: load through `next/font/google` (self-hosted at build), with `display: "swap"`. Use `font-variant-numeric: tabular-nums`. Numeric table columns are right-aligned. The display face never sets sentences longer than about 8 words in the working UI. Auth0's hosted login page is styled by Auth0; CAVA only styles the "Continue with Google" button that starts the redirect.

Why this pairing: Barlow Condensed carries the stencil/signage voice of a depot without becoming a novelty; IBM Plex Sans keeps dense forms readable at 14 px; IBM Plex Mono makes weights and seeds easy to compare down a column.

## 4. Spacing, shape, elevation

- Base unit 4 px. Scale: 4, 8, 12, 16, 24, 32, 48, 64.
- Radius: 6 px for controls and chips, 10 px for panels, cards, dialogs and map frames. No fully rounded pills except tiny status dots.
- Borders: 1 px `graphite` on charcoal panels. Use borders, not drop shadows, for structure.
- Elevation: only dialogs, sheets, popovers and toasts get a shadow (`0 18px 48px rgba(0,0,0,.6)`), plus a 1 px white/graphite border. Cards do not float.
- Focused inputs: 1 px white border plus 2 px white focus ring at 2 px offset. Error inputs keep a white border with a 2 px hazard-stripe left edge and show an icon and text below.
- Touch targets: at least 44×44 px for dispatch, 48×48 px on driver view.

## 5. Layout

### Desktop (≥ 1280 px)

```text
+--------------------------------------------------------------------------+
| CAVA | Dashboard  Fleet  Orders  Allocation  Routes  Breakdown  Users    |
|      |                                   [● Live]  Asha · Coordinator  Exit |
+------+-------------------------------------------------------------------+
| 232  |  content max 1600, gutters 32, 12-col grid, gap 24                 |
| nav  |                                                                   |
+------+-------------------------------------------------------------------+
```

- The shell sits on an ink base with a faint static smoke field (two or three large, low-opacity neutral radial gradients). Sidebar and header are charcoal; content panels are charcoal with 1 px graphite borders. No gradient sits directly behind body copy.
- Header 64 px. Left nav 232 px with a 3 px white bar on the active item and white text.
- Dashboard: four question cards across the top. Below, 7 columns of vehicle load rails and 5 columns of map preview. A full-width Next action bar sits under both. Alerts stack above the bar when present.
- Allocation: 7 columns of draft vehicle cards; 5-column sticky summary containing compare strip, totals and Confirm plan.
- Orders and Fleet: full-width data table with a filter row above. Toolbar right side holds one primary button ("Add order" / "Add vehicle").
- Routes: 8-column map and 4-column route detail/leg table, with vehicle selector in the page header.
- At 1024–1279 px the nav becomes an icon rail (72 px) and two-column groups may become one. Below 1024 px dispatch screens are usable but not the primary target; tables become cards.

### Driver (360 px and up)

Single column, 16 px gutters, ink/smoke background. Header holds CAVA wordmark, "Van A · Ravi" and the connection badge. A segmented control switches Map and Stops. The next undelivered stop is visually first, marked by a 3 px white left edge, and has a full-width 48 px white "Mark delivered" button with black text. "Report breakdown" is a quiet outlined button pinned at the bottom, separated from the primary action by a dashed divider. No tab bar with more than three destinations.

### Sign in

Two panels on ≥ 1024 px: a 58% left brand stage in ink with a slow charcoal smoke field and a right form panel in charcoal (maximum 440 px form width). The brand stage contains the headline "Plan the load. Keep the day honest.", the Three.js smoke yard scene as a background layer, and the three-step day ledger. The form has one white button: "Continue with Google". An "or use email" disclosure shows the optional password fallback only if enabled. On narrower screens the brand stage becomes a compact header and Three.js is not loaded.

**Text reveal:** on sign-in, headline lines and ledger lines reveal in sequence (blur 6 px → 0, translate 10 px → 0, opacity 0 → 1). The Google button is visible and clickable immediately; it never waits for a reveal or for Three.js.

## 6. Signature component: Load rail

```text
Auto C                               60 / 200 kg      140 kg free
+----------------+----------------+----------------+----------------+--------+
|####|           |                |                |                |        |
+----------------+----------------+----------------+----------------+--------+
0              25%              50%              75%             85%     100%
                                                                  ^ near limit
```

**Anatomy**
1. Vehicle name (body, 14/20, 600) on the left; data line (`load / capacity kg · free kg`) on the right in mono.
2. Track: `ash`, height 16 px default (10 compact, 24 large), 3 px radius so it reads as a gauge, not a pill.
3. Fill: white from 0 to 84%. At 85–99%, white with 45° black hatch at 8 px spacing, plus a `Near limit` text chip with alert icon. 100% is safe and shown as solid white with "Full · 0 kg free" text. Above 100% appears only in a rejected preview as a black-and-white hazard stripe with the excess in kg; it is never a saved state.
4. Quarter ticks at 0/25/50/75% in `graphite`; the 85% tick is taller and becomes white only when the rail is in the near-limit zone.
5. No tick labels under the rail in tables; a legend row under the first rail on the dashboard explains "quarter marks · near limit 85%". On allocation cards, ticks are always visible.

**Why 85%?** A design cue to draw attention to tight loads. The only legal limit is 100% of `capacity_kg`. This is assumption A-34.

**States:** empty (0 kg, "500 kg free"), normal, near-limit (85–99%), full (100%), refused-overload preview (>100%, only in an error message or move picker). Refused moves never mutate a rail in place; the draft rail stays unchanged and an alert shows the numbers.

**Accessibility:** wrapper `role="meter"` with `aria-valuemin=0`, `aria-valuemax=capacity`, `aria-valuenow=load`, `aria-valuetext="490 of 500 kilograms, 10 kilograms free"`, and a visible text line. Do not encode status with pattern alone; add "Near limit" or "Full" as text. The rail is not used on driver screens; drivers see order weight and no other vehicle's capacity.

## 7. Components

| Component | Look | Required states |
| --- | --- | --- |
| Button | 40 px high (48 on driver), 6 px radius, 16 px horizontal padding. Primary: white fill, black text. Danger: black/charcoal fill, 2 px white border, white text, alert triangle and a 3 px hazard stripe on the left edge. Secondary: ash with 1 px graphite border. Ghost: transparent. Label uses sentence case and names the outcome. Confirm uses primary, never a second accent colour. | default, hover (white border or lighter ash), active (translateY 1px), focus, loading (spinner + same width), disabled (40% opacity plus visible reason text nearby) |
| TextField / NumberField | Ink or ash background, 1 px graphite, 40 px high; label above in 14/20; helper or error below in 12/16. Unit (`kg`) as a fixed suffix inside the field for mass. | default, focus, filled, error, disabled |
| Select | Native select in the pilot, same height as input, chevron 16 px. | default, focus, error |
| StatusBadge | 12 px sans, 600, uppercase, 4 px radius, 1 px border; treatment from the status table in §2; text always present, plus dot/icon. | pending, assigned, delivered, available, breakdown, inactive, draft, confirmed, superseded, unassigned |
| QuestionCard | Charcoal, 1 px graphite, 16 px padding; label uppercase 12/16 smoke, count 48/48 display, context 12/16 smoke. Label and count use one reveal on first mount. | loading skeleton, zero value (still shown), alert value |
| AlertBanner | Ink or charcoal panel with border style from the status table, icon 20 px, one sentence, optional action link on the right. No colour tint. | warning, danger, info, stale |
| NextActionBar | Charcoal panel with a 3 px white top edge when action exists; small "NEXT ACTION" label, one sentence, primary button on the right. When no action: smoke text, no button. | action, no action, loading |
| DataTable | Header 12/16 uppercase smoke on ash, rows 48 px, hover ash, 1 px graphite divider, numeric right aligned. No zebra stripes. | loading skeleton rows, empty, error banner above, row focus |
| Dialog / Sheet | Charcoal panel, 10 px radius, 1 px white/graphite border, 24 px padding, overlay `rgba(0,0,0,.78)`. Title in display face. Actions right-aligned; destructive action uses the danger button and names the consequence. Sheet slides from bottom on mobile. | open, submitting, error |
| DraftVehicleCard | Charcoal panel containing Load rail, numbered stop chips (`O2`, `O4`), move/reorder controls, and a header with hazard strip when broken/unassigned. | normal, near-limit, full, selected, drag target (keyboard alternative: Move up/down buttons) |
| CompareStrip | Two rows: "Greedy baseline" and "GA suggestion", columns for served, distance, vehicles, with a mono delta chip. A small line names the distance basis: "Graph distances · Simulated grid v1" or "Haversine estimate × 1.3". | normal, GA equals baseline, GA worse (should not happen; would show outlined alert "Check run") |
| MapFrame | 10 px radius, 1 px graphite, map canvas `#050607`, overlays as ash chips with a white/graphite border. Top-left chip always reads "Simulated road grid — not live streets". | loading, ready, unreachable stop, WebGL fallback |
| RoutePlayer | Controls row: Play/Pause, Skip, speed selector. Status text under controls: "Search: 34 of 81 nodes settled" then "Path: 3 stops · 8.4 km". | idle, searching, path drawing, done, reduced-motion, error |
| DriverStopCard | Sequence number in a 32 px charcoal square with white border and display type; order code and customer; address 2 lines max with full text available; weight in mono; state. Next card has a 3 px white left edge. | next, upcoming, delivered, submitting |
| EmptyState | Small line drawing or icon from lucide in smoke, one heading, one sentence, one button if an action applies. No large illustration. | each screen |
| Toast | Bottom right on desktop, top under header on mobile; ash panel with 1 px white/graphite border, 4 s auto-dismiss, white check icon for success, alert icon plus hatch bar for failure. | success, failure |
| ConnectionBadge | Icon 8 px + text. Live: solid white dot + "Live"; Reconnecting: hollow white ring with slow pulse + "Reconnecting"; Offline: hollow smoke ring with slash, no pulse + "Offline". | live, reconnecting, offline |
| `Reveal` | Text reveal wrapper for headings and key copy. CSS class toggled by IntersectionObserver; no animation library. See §11. | hidden-until-observed, revealed, reduced-motion, no-JS fallback |

Component source: shadcn/ui primitives are copied into `apps/web/src/components/ui`, restyled with the tokens above. mapcn's `Map` and map components live in the same folder. Icons are `lucide-react` at 16 or 20 px, stroke 1.75. No icon-only buttons without an accessible label.

## 8. Map design

- Use mapcn with MapLibre GL. Phase 2 uses the `blank` map canvas, not a street basemap. The grid is a GeoJSON overlay with 81 nodes and 144 undirected edges (288 directed edges).
- Map layers, bottom to top: canvas `#050607`; grid road lines `#2C3335`, 2 px; explored edges `#D5DAD9`, 2 px, 55% opacity; final route under-stroke `#000000`, 10 px; final route `#FFFFFF`, 5 px; depot marker; stop markers; vehicle progress marker.
- Stops are React markers: 28 px charcoal circles with a 2 px white ring and white number. The next stop gets a double outer white ring. Depot is a 28 px white square with black "D" and label "Depot".
- Search animation: settled nodes appear in the server's trace order as fog `#D5DAD9` dots. The current frontier gets a white ring. Timing adapts to the trace length so the search lasts at most 4 s; the default is 40 ms per settled node. After search, the path draws over 3 s using mapcn's `MapRoute` / `RouteProgress` with literal white colour and a `RouteMarker` at progress. `Skip` immediately completes both phases. `Pause` freezes the state.
- Persistent labels: the top-left chip "Simulated road grid — not live streets"; a bottom-left data line "81 nodes · graph demo-grid-v1 · estimated 25 km/h". These remain visible during animation and in screenshots.
- Fallback: if MapLibre cannot create a WebGL context, replace the map with a leg table and a static SVG polyline preview plus the same labels. Never show a blank black rectangle.
- Do not use live traffic colours, congestion reds, or ETA claims. Distances are metres on the simulated grid; durations are estimated from a fixed speed. The whole map is monochrome.

## 9. Sign-in brand stage: Three.js and Lenis

**Three.js scene ("the smoke yard")**
- A 6×4 grid of low charcoal crates of differing heights, arranged like pallets in a depot bay. A single white spot light sits above the centre and cuts a soft pool through low-lying grey fog. Three thin white/fog load-rail lines glow on the front of the nearest crates. One subtle white path line moves from the left edge toward the centre. Background is ink; fog and particles hide the edges. No logos, no text, no colour.
- Geometry is generated in code; no models, textures, HDRIs or external assets. Renderer: `antialias: true`, `powerPreference: "low-power"`, pixel ratio capped at 1.5. Camera has a slow 20-second drift (a few pixels), not an orbit. Pause on `document.hidden` and when the stage is not intersecting. No post-processing or bloom.
- `three` is imported with dynamic `import()` inside a client component after the sign-in form is interactive. If WebGL is unavailable, an inline static SVG of the same crates and white lamp renders instead. If the chunk fails to load, keep the fallback; do not show an error.

**Lenis**
- Only the day-ledger column in the brand stage uses Lenis (wheel and touch smoothing). It is a tall list of three numbered steps, so it actually overflows at shorter viewport heights. If the list does not overflow, Lenis is not initialised. There is no smooth scrolling on any app route. Keyboard PageDown/Arrow keys and native scrollbar remain functional; Lenis must not prevent them. Under reduced motion, do not load Lenis.

**Performance guard**
- Lazy Three.js chunk target ≤ 220 KB gzip. Sign-in main JS target ≤ 180 KB gzip. If either fails, drop the 3D scene or Lenis before shipping; never trade sign-in usability for decoration. These are targets to measure at build time.

## 10. Copy

- Voice: calm, exact, plain. Name the object and the number. Prefer active voice.
- Primary labels: "Continue with Google", "Sign in with email", "Suggest plan", "Confirm plan", "Discard draft", "Move order", "Mark delivered", "Report breakdown", "Mark repaired", "Add vehicle", "Add order", "Reload".
- Success toasts: "Plan confirmed", "Draft discarded", "Order marked delivered", "Breakdown reported", "Vehicle marked repaired", "Order moved".
- Capacity error: "Auto C would carry 240 kg. Its limit is 200 kg. Remove 40 kg." (Code `CAPACITY_EXCEEDED`.)
- Stale error: "This changed on another screen. Reload to see the current version." Button: "Reload".
- Auth: if sign-in works at Auth0 but no CAVA profile exists: heading "Access not set up"; body "Your sign-in worked, but CAVA access is not set up yet. Ask your admin to add your email." No role or admin email is exposed.
- Empty dashboard: "No vehicles yet." / "Add a vehicle to start planning." CTA "Add vehicle".
- Offline: "Connection lost. Reconnecting…" and "Showing the last loaded stops." Do not use "Oops" or "Something went wrong".
- Labelling: "Simulated road grid", "Estimated duration", "Estimated distance", "Planned target". Never "Real-time traffic" or "Shortest route in the city".

## 11. Implementation notes (Next.js static export on Vercel)

- Next.js App Router with `output: "export"`. All data access is client-side against the Node API. No Next.js server actions, route handlers, functions or secrets. The frontend is hosted on **Vercel**; the API and Key Value stay on Render. Never put the Render API behind a Vercel rewrite as a server proxy: the browser calls the API origin directly with CORS.
- Vercel build: root directory is the repository root; install command `corepack enable && pnpm install --frozen-lockfile`; build command `pnpm --filter @cava/web build`; output directory `apps/web/out`. Set `NEXT_PUBLIC_*` variables in the Vercel project for Production (and Preview only when that preview URL is added to Auth0 and CORS). Env changes need a new deployment. Security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS) are configured in a root `vercel.json` `headers` block, not `_headers`. See Document 25.
- `Auth0Provider` wraps the app in a client `providers.tsx`. Use `@auth0/auth0-react` (Auth0 SPA SDK under the hood), Authorization Code with PKCE. Configure `domain`, `clientId`, `authorizationParams.audience`, `scope: "openid profile email offline_access"`, `useRefreshTokens`, `cacheLocation: "localstorage"` for pilot persistence across reloads. This storage choice has an XSS risk; pair it with a strict CSP, no third-party scripts, no `dangerouslySetInnerHTML`, and short token lifetime. If the team rejects localStorage, switch to memory and accept a new sign-in on reload (OQ-37).
- Never request the Auth0 Management API from the browser. No Auth0 client secret belongs in `NEXT_PUBLIC_*`.
- The sign-in page calls `loginWithRedirect()`. `/callback` is a static page that lets the Auth0 SDK finish the redirect, then routes by `GET /me`. A signed-in Auth0 user without a CAVA profile goes to `/no-access`.
- Tokens: the access token for the CAVA API is fetched with `getAccessTokenSilently()` and cached in memory per request. Never put it in a URL or log it. For a WebSocket, send it as the first message after connect (EVT auth frame), not in the socket URL.
- Tailwind CSS is required by mapcn and shadcn. Expose tokens as CSS variables and Tailwind theme values. For map layers, pass literal hex values (mapcn's styling guide notes that CSS variables do not reach WebGL layers).
- Suggested folder ownership: `src/app/(auth)` sign-in and callback; `src/app/(app)` dashboard, fleet, orders, allocation, routes, breakdown, users; `src/app/drive` driver; `src/components/ui` shadcn and mapcn; `src/components/domain` LoadRail, DraftVehicleCard, RoutePlayer and other CAVA components; `src/components/motion` Reveal and SmokeField; `src/lib` API client, auth, WebSocket, formatting; `src/styles/tokens.css`.
- Fonts: `next/font/google` Barlow Condensed (600, 700), IBM Plex Sans (400, 500, 600), IBM Plex Mono (500). Self-hosted.
- Icons: `lucide-react`.

### Text reveal implementation contract

- Use one small `Reveal` component and CSS variables. Do not add Framer Motion or another animation package for this.
- Initial state: `opacity: 0; transform: translateY(10px); filter: blur(6px)`. Revealed state: `opacity: 1; transform: none; filter: blur(0)`. Duration 480 ms, easing `cubic-bezier(.22,1,.36,1)`. Stagger is 60 ms per line or item, capped at 8 items (480 ms max stagger).
- Apply to: page titles, section titles, the four dashboard question labels/counts on first mount, allocation summary heading, sign-in headline and ledger lines, empty-state heading, dialog title. Do not apply to table rows, form labels, live load-rail values, map labels, toasts, or every card on every update.
- Trigger once per element with `IntersectionObserver` (`threshold: 0.2`, `rootMargin: "0px 0px -8% 0px"`). An element in the first viewport reveals on mount after one frame. Elements below the fold reveal when they enter. Use `animation-fill-mode: both`; content is never permanently hidden if JS fails: only add the pre-reveal class after hydration (`document.documentElement.classList.add("js")`).
- Live data updates must not re-trigger a reveal. Changing service date, planner result, or socket events updates text in place (opacity 200 ms if needed).
- Under `prefers-reduced-motion: reduce`: no blur, translate, or stagger; all content is visible at once, and observers are not installed.
- Headline text stays as real DOM text (no canvas, no split into images). If using word spans, mark the wrapper with the full accessible label or keep whitespace intact so screen readers read one sentence.

### Smoke field implementation contract

- Two neutral radial gradients on the app shell: `radial-gradient(ellipse at 12% -10%, rgba(255,255,255,.055), transparent 42%)` and `radial-gradient(ellipse at 88% 112%, rgba(255,255,255,.035), transparent 46%)`, over `color.ink`. Optional grain at ≤ 3% opacity, generated in CSS or a tiny inline SVG, never animated on operational screens.
- Sign-in brand stage may add one slow, low-amplitude drift of a fog layer (≥ 24 s), paused off-screen and under reduced motion. No smoke animation behind forms or tables.
- Smoke never lowers text contrast: content panels are solid `charcoal` or `ink`.

### Suggested file tree (frontend, for Document 27)

```text
apps/web/
  src/app/layout.tsx
  src/app/page.tsx                 # sign in
  src/app/callback/page.tsx        # Auth0 callback
  src/app/no-access/page.tsx
  src/app/(app)/layout.tsx         # protected shell + smoke field
  src/app/(app)/dashboard/page.tsx
  src/app/(app)/fleet/page.tsx
  src/app/(app)/orders/page.tsx
  src/app/(app)/allocation/page.tsx
  src/app/(app)/routes/page.tsx
  src/app/(app)/breakdown/page.tsx
  src/app/(app)/users/page.tsx
  src/app/drive/page.tsx
  src/components/ui/               # shadcn + mapcn (map.tsx)
  src/components/motion/reveal.tsx
  src/components/motion/smoke-field.tsx
  src/components/domain/load-rail.tsx
  src/components/domain/route-player.tsx
  src/components/brand/depot-scene.tsx
  src/components/brand/day-ledger.tsx
  src/lib/api.ts
  src/lib/ws.ts
  src/lib/auth.ts
  src/styles/tokens.css
  tailwind.config.ts
  next.config.ts
vercel.json                        # root: web build, output, security headers
```

## 12. Do's and Don'ts

**Do**
- Do use pure black, smoked charcoal and maximum white as the anchor colours, with neutral greys only.
- Do pair every rail, badge, map line and alert with text or a number.
- Do keep one white primary action per region; use outlined danger, secondary or ghost for everything else.
- Do show `load / capacity kg` and `free kg` wherever a load appears.
- Do use the display face only for short headings and big counts.
- Do use text reveals on page/section headings and key copy, once per mount, with a reduced-motion instant path.
- Do keep the "Simulated road grid — not live streets" label visible on every route view.
- Do make the next undelivered stop the largest, clearest thing on the driver screen.
- Do keep the sign-in brand stage lazy and removable; the Google button must work before Three.js or reveals finish.
- Do show exact excess kilograms in a refused move.
- Do use plain error copy with the next action.

**Don't**
- Don't add any hue. No amber, yellow, mint, green, coral, red, blue, indigo or purple anywhere, even for alerts or charts.
- Don't use colour semantics at all: warnings use icon + dashed border; danger uses icon + white border + hazard stripes.
- Don't make the load rail a pill or a donut; it is a calibrated gauge.
- Don't animate dashboard values, table rows, live status, or socket updates with text reveals; don't add confetti.
- Don't use Three.js, Lenis, parallax or scroll-jacking on dashboard, allocation, orders, routes or driver screens.
- Don't call the simulated route real, live, fastest or traffic-aware.
- Don't put text directly on a busy smoke gradient; solid panels protect contrast.
- Don't put Auth0 tokens in URLs, localStorage keys owned by CAVA, logs or error reports. (The Auth0 SDK manages its own cache; CAVA code must not copy tokens elsewhere.)
- Don't show a driver any vehicle other than their linked vehicle, even as a disabled option.
- Don't use default shadcn/slate styling or Tailwind's default indigo as an accent.
- Don't deploy the frontend on Render or add a Next.js server/SSR runtime. Vercel serves the static export.

## 13. Open questions and confidence

| ID | Question | Default |
| --- | --- | --- |
| OQ-37 | Is `cacheLocation: "localstorage"` acceptable for Auth0 SPA sessions across reloads? | Yes for pilot, with CSP and no third-party scripts; otherwise memory + re-login on reload. |
| OQ-38 | Should Auth0 use a custom domain (for example `login.cava.example`) instead of the tenant domain? | Not in pilot. If added, update Google OAuth redirect URI and Auth0 SDK domain together. |
| OQ-39 | Is the 85% near-limit cue useful to coordinators? | Treat as a visual cue, validate in the planned evaluation, remove if it confuses. |
| OQ-40 | Should the brand stage use Three.js at all if build size/LCP regresses? | No. It is optional and should be cut first. |
| OQ-41 | Is Barlow Condensed available under the chosen font licence for the team's use? | Both Barlow Condensed and IBM Plex are open fonts (SIL Open Font License); confirm before release. |
| OQ-98 | Does the monochrome system still make warnings and danger instantly distinct in user testing? | Test in evaluation; adjust border, hatch and icon weight, never add hue. |

**Confidence:** contrast values are computed from the listed hex values; layout and copy are design decisions, not user-tested facts; the Auth0, mapcn, Vercel and Render facts are from official pages checked on 24 December 2026 [R1, R9–R12, R20, R23, R24]. No screenshot or browser rendering has been reviewed; the next step after code is a visual review at 360 px, 768 px, 1280 px and 1440 px.

## 14. Build acceptance for the design

- [ ] Tokens in [design-tokens.json](design-tokens.json) match the implemented CSS variables.
- [ ] A code scan finds no hue-based colour token or hard-coded accent in `apps/web/src` (only black, white and neutral greys).
- [ ] Load rail passes the text, role and state rules above.
- [ ] Text reveals run on headings and key copy, do not re-run on live updates, and are instant under reduced motion.
- [ ] Smoke field is neutral, low-opacity, and never sits directly behind body copy.
- [ ] Keyboard-only run of Sign in → Dashboard → Allocation → Confirm flow works.
- [ ] At 360 px, driver view has no horizontal scroll and every action is ≥ 48 px.
- [ ] `prefers-reduced-motion` stops sign-in animation, Three.js drift and route autoplay.
- [ ] Every map route view shows the simulated-grid label.
- [ ] Sign in still works with Three.js chunk blocked and before text reveals finish.
- [ ] No UI screen uses Supabase Auth; all sign-in starts at Auth0.
- [ ] Frontend deploys as a static export on Vercel; `vercel.json` headers are present; no frontend secret is in the bundle.
