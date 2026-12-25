# 11 — Design system

## Purpose

Turn the visual direction into reusable rules for colour, type, spacing, components, motion and text reveals. The full build contract with component anatomy, copy and reconstruction notes is [design.md](design.md).

## Depends on

[10-screens-and-wireframes.md](10-screens-and-wireframes.md), [design.md](design.md).

## Main content

### Direction in one paragraph

**Night Depot: Smoke & Chalk** treats CAVA as an overnight dispatch desk in strict monochrome: pure black, smoked charcoal, maximum white and neutral greys. No hue is allowed. A low-opacity smoke field sits over the shell; crisp white type and calibrated gauges carry the meaning. Its memorable element is the **Load rail**, with a hatched near-limit zone. Headings and key copy use a short blur-to-clear **text reveal**. Three.js and Lenis are confined to the sign-in brand panel. Daily screens stay quiet, fast and readable.

The direction follows the frontend-design skill: name the subject (a depot before dawn), pick a specific audience (dispatchers and drivers in busy Indian cities), and use the subject's own materials (load limits, bay markings, smoke and lamp light) instead of a generic dashboard look. No existing visual source was supplied, so the anydesign extraction workflow is not used.

### Design tokens

The ready-to-import token file is [design-tokens.json](design-tokens.json). The table below is the human summary.

| Token | Value | Use |
| --- | --- | --- |
| `color.black` | `#000000` | Deepest background, text on white fills |
| `color.ink` | `#08090A` | App background and shell base |
| `color.charcoal` | `#141719` | Cards, tables, side panels |
| `color.ash` | `#1E2325` | Inputs, hover rows, map controls |
| `color.graphite` | `#2C3335` | Dividers, borders, empty rail track |
| `color.smoke` | `#9EA7A6` | Secondary text, muted labels |
| `color.fog` | `#D5DAD9` | Strong secondary text, explored map edges |
| `color.white` | `#FFFFFF` | Primary text, primary action, final route |
| `color.mapCanvas` | `#050607` | Simulated map canvas |
| `map.gridRoad` | `#2C3335` | Unexplored grid roads |
| `map.exploredEdge` | `#D5DAD9` | Settled/explored edges |
| `map.route` | `#FFFFFF` | Final route and progress |
| `map.routeUnderStroke` | `#000000` | Route under-stroke for separation |
| `font.display` | Barlow Condensed 600/700 | Screen titles, big counts, map stop numbers |
| `font.body` | IBM Plex Sans 400/500/600 | Body, labels, buttons |
| `font.mono` | IBM Plex Mono 500 | kg values, order codes, timestamps, seeds |
| `radius.control` | 6px | Buttons, inputs, chips |
| `radius.panel` | 10px | Cards, dialogs, map frames |
| `space.unit` | 4px | 4/8/12/16/24/32/48/64 scale |
| `motion.fast` | 120ms | Hover, focus, pressed |
| `motion.base` | 200ms | Banners, dialogs |
| `motion.reveal` | 480ms | Text reveal duration |
| `motion.revealStagger` | 60ms | Stagger between revealed lines/items (max 8) |
| `motion.revealDistance` | 10px | Text reveal upward travel |
| `motion.revealBlur` | 6px | Text reveal starting blur |
| `motion.route` | 3,000ms default | Path reveal after search; user-skippable |
| `motion.smokeDrift` | 24,000ms | Sign-in smoke drift only (reduced motion: off) |

**Monochrome law:** status and hierarchy never use hue. Use text, icon, fill, border, pattern and type weight. A scan of `apps/web/src` must show only black, white and neutral greys.

### Contrast check (computed from the tokens)

| Foreground / background | Ratio | AA text (4.5:1) | AA large (3:1) |
| --- | --- | --- | --- |
| White on Black | 21.00:1 | Pass | Pass |
| White on Ink | 19.93:1 | Pass | Pass |
| White on Charcoal | 18.01:1 | Pass | Pass |
| White on Ash | 15.88:1 | Pass | Pass |
| Fog on Ink | 14.10:1 | Pass | Pass |
| Fog on Charcoal | 12.74:1 | Pass | Pass |
| Fog on Ash | 11.24:1 | Pass | Pass |
| Smoke on Ink | 8.10:1 | Pass | Pass |
| Smoke on Charcoal | 7.32:1 | Pass | Pass |
| Smoke on Ash | 6.45:1 | Pass | Pass |
| Black on White | 21.00:1 | Pass | Pass |

`graphite` on `charcoal` is 1.40:1 and is a border/track only, never text or the only status cue. Focus rings are white, 2 px solid, 2 px offset, with a 1 px black inner outline so they remain visible on white fills. Map labels use white or fog on solid ash/charcoal chips with a border; map layers use literal hex values.

### Type scale

| Role | Face | Size / line-height | Weight | Notes |
| --- | --- | --- | --- | --- |
| Screen title | Barlow Condensed | 36/40 px, uppercase, tracking 0.02em | 700 | One per screen; text reveal on mount |
| Section title | Barlow Condensed | 24/28 px, uppercase | 600 | Card group headings; reveal on first view |
| Big count | Barlow Condensed | 48/48 px, tabular numerals | 700 | Dashboard question cards |
| Body | IBM Plex Sans | 16/24 px | 400 | Base |
| UI label | IBM Plex Sans | 14/20 px | 500 | Buttons, fields, nav |
| Caption | IBM Plex Sans | 12/16 px | 500 | Helper and meta text |
| Data | IBM Plex Mono | 14/20 px | 500 | kg, codes, distances, seeds |
| Data small | IBM Plex Mono | 12/16 px | 500 | Table cells with IDs |

Use `font-variant-numeric: tabular-nums` for all numbers. Do not use Barlow Condensed for paragraphs or long labels. Load fonts through `next/font/google` so they are self-hosted at build time; no external font request at runtime.

### Layout and spacing

- 4 px base unit. Component internal padding: 12 px compact, 16 px default, 24 px section.
- Desktop page: 232 px nav, header 64 px, content gutters 32 px, max content width 1,600 px. Use a 12-column grid; gap 24 px.
- Dashboard: top question cards are four equal columns (2×2 below 1280 px). Main area is 7 columns of load rails and 5 columns of map preview. Next action spans all 12 columns.
- Allocation: left 7 columns vehicle stacks; right 5 columns sticky summary, comparison and Confirm plan. On tablets the summary moves below.
- Mobile driver: 16 px gutters, single column, 48 px minimum touch target, bottom action sits above the safe-area inset.
- No giant decorative hero inside the app. The sign-in panel is the only brand stage.
- Smoke field: neutral radial gradients over ink on the shell; panels are solid charcoal. The gradient must not sit behind body text and must stay below 6% white opacity.

### Text reveal system

Use one `Reveal` component built on CSS and `IntersectionObserver`; do not add an animation library.

| Property | Value |
| --- | --- |
| Start | `opacity: 0`, `translateY(10px)`, `blur(6px)` |
| End | `opacity: 1`, `translateY(0)`, `blur(0)` |
| Duration / easing | 480 ms, `cubic-bezier(.22,1,.36,1)` |
| Stagger | 60 ms per item, capped at 8 items |
| Trigger | Once per element when 20% visible (or on mount for first viewport) |
| Applies to | Page titles, section titles, first-mount dashboard card labels/counts, allocation summary heading, sign-in headline and ledger lines, empty-state headings, dialog titles |
| Never applies to | Table rows, fields/form labels, live kg values, load rails, map labels, toasts, socket-driven updates, repeated date/plan switches |
| No-JS fallback | Visible by default; add the pre-reveal class only after hydration |
| Reduced motion | No blur, translate or stagger; all text visible at once; no observers installed |

Headings stay as real DOM text. If headline words are split into spans for stagger, keep the parent accessible name intact and preserve normal spaces for screen readers.

### Component inventory

| Component | Variants | Key rules |
| --- | --- | --- |
| `Button` | primary (white/black), danger (outlined white + alert icon + hazard strip), secondary (ash/graphite), ghost, icon | Sentence case; one white primary per region; loading keeps width; disabled has text reason nearby, not tooltip-only |
| `TextField` / `NumberField` | text, kg, coordinate, time | Label above; unit suffix; field error below with `aria-describedby`; never placeholder-only labels |
| `Select` / `TimeWindow` | single, time range | Native select for pilot; window optional with clear "Add time window" control |
| `StatusBadge` | pending, assigned, delivered, available, breakdown, inactive, draft, confirmed, superseded, unassigned | Text always present; optional icon; fill/border/pattern from the status table; no hue |
| `LoadRail` | horizontal, compact, large; normal, near-limit, overload, empty | See anatomy below |
| `QuestionCard` | four dashboard cards | Label above, big count, one-line context; reveal on first mount only |
| `AlertBanner` | warning, danger, info, stale | Icon, sentence, one action; no colour tint; warning = dashed left border, danger = white double border + hazard strip |
| `NextActionBar` | with primary action, no-action | Full-width strip at dashboard bottom; white top edge when action exists |
| `DataTable` | orders, fleet, users, audit | Sticky header, row hover ash, right-aligned numeric columns, mobile card fallback |
| `Dialog` / `Sheet` | confirm, move picker, breakdown | Focus trap, Esc closes, title is the action; danger confirm names the entity and uses outlined danger button |
| `DraftVehicleCard` | with move menu | Shows load rail, free kg, ordered stops, remove/reorder controls |
| `CompareStrip` | baseline vs GA | Three metrics; difference labelled "distance saved" or "more served"; never hides basis |
| `MapFrame` | dispatch, driver, preview | Border, 10 px radius, "Simulated road grid" chip top-left, controls avoid it |
| `RoutePlayer` | collapsed, playing, paused, done | Play/Pause/Skip/Speed; reduced-motion shows static path; announced state text |
| `DriverStopCard` | next, upcoming, delivered | Sequence number, code, customer, address, weight, state, one primary action |
| `EmptyState` | each screen | One sentence and one action; heading may reveal once |
| `Toast` | success, failure | Short; success = white check icon; failure = alert icon + hatch bar; always includes a retry path or points to banner |
| `ConnectionBadge` | live, reconnecting, offline | Icon plus text; live solid white dot; reconnecting hollow white ring pulsing slowly; offline hollow smoke slash, no pulse |
| `Reveal` | heading, body line, grouped items | CSS-only scroll reveal; runs once; respects reduced motion and no-JS |
| `SmokeField` | shell, sign-in brand | Static neutral gradient on shell; slow drift on sign-in only, paused off-screen/reduced motion |
| `SignInBrandPanel` | full, reduced | Three.js monochrome yard only when allowed; static SVG fallback otherwise |

### Signature: Load rail anatomy

```text
VAN A                                   490 / 500 kg   10 kg free
+---------------------------------------------------------------+  +--+
|####|####|####|####|####|####|####|####|####|####|####|####|## |  |  |
+---------------------------------------------------------------+  +--+
0%                 25%                 50%                75%   85% 100%
^ safe            ^ quarter marks                          ^ near-limit tick
```

- Width is fluid. Height is 10 px compact, 16 px default, 24 px large.
- Track is `ash`. Filled part is `white` between 0 and 84% of capacity, `white` with a 45° black hatch at 85–99% ("Near limit" + alert icon), and black/white hazard stripes only in the refused-overload preview. Overload can be shown in a rejected move preview; it is never a saved state.
- Tick marks exist at 0, 25, 50, 75 and 85%. The 85% tick is labelled "Near limit" when active. Why 85%? It is a display threshold chosen by the team, not a researched safety rule (A-34). Actual safety is always 100% capacity.
- Always show `load / capacity kg` and `free kg` as text in IBM Plex Mono. Screen readers get `aria-label="Van A load 490 of 500 kilograms, 10 kilograms free"` and `role="meter"` with `aria-valuemin/max/now`.
- A vehicle with zero load shows an empty track and "0 / 500 kg · 500 kg free"; it is not hidden.
- The rail appears on Dashboard, Allocation, and as a thin cue on Fleet cards. It does not appear on driver cards; drivers see weight, not capacity utilisation.

### Data and map visual language

- Loads use bars and numbers, not pie charts.
- Route lines: white (`#FFFFFF`) for the selected vehicle's final route with a black under-stroke; fog (`#D5DAD9`) for Dijkstra settled nodes; white ring for the frontier; unexplored grid roads in graphite (`#2C3335`) on map canvas `#050607`. Stop markers are charcoal circles with a 2 px white ring and white numbers; the next stop has a double white outer ring; the depot is a white square marked "D".
- During search animation, settled nodes appear as small fog dots with a 300 ms fade; the frontier is a slightly larger white ring. The final route then draws in white over 3 s. Only one animation runs at a time.
- No 3D charts, no animated counters, no colour, no decorative gradients directly behind working text. Smoke gradients belong to the shell/sign-in only.

### Motion rules

| Moment | Motion | Reduced motion |
| --- | --- | --- |
| Hover/press | 120 ms border/fill change | Same |
| Dialog/banner | 200 ms fade + 8 px translate | Opacity only or instant |
| Text reveal on headings/key copy | 480 ms blur/translate/fade, 60 ms stagger, once per element | Instant, fully visible, no observers |
| Dashboard data update | Text changes in place; no reveal re-trigger | Instant |
| Route search | Settled nodes in Dijkstra order, ~30–50 ms per settled node, capped at 4 s total; then final path | Static full search result and full path |
| Live delivery | Row moves to Delivered with 200 ms state change; no confetti | Instant |
| Sign-in smoke drift | Slow ≥ 24 s neutral fog drift, paused off-screen | Static gradient, no animation |
| Sign-in Three.js | Slow ambient lamp/fog, paused off-screen | Static SVG fallback, no animation |
| Lenis | Scroll only inside the sign-in day-ledger panel | Native scroll, Lenis not loaded |

`prefers-reduced-motion: reduce` disables text reveals, autoplay on the map, smoke drift and Three.js, and turns off Lenis. A "Play search" press is an explicit user action; under reduced motion it jumps straight to the final path with a status message.

### Three.js and Lenis: bounded use

- **Where:** sign-in brand panel only, on screens ≥ 1024 px.
- **Three.js scene:** an abstract low-poly depot yard at night: stacked crates in charcoal, low grey fog, a single white spot light, thin white/fog load rails, one white route line. Strictly monochrome. No text in WebGL, no external models or textures, no post-processing or bloom. One `requestAnimationFrame` loop, device pixel ratio capped at 1.5, paused when the tab is hidden and when the panel is off-screen.
- **Lenis:** smooth scroll only inside the tall day-ledger column of the brand panel. Never on `/dashboard`, `/allocation`, `/orders`, `/drive`, or any scrollable table. Native keyboard and touch scrolling remain.
- **Loading:** dynamic import after the sign-in form is interactive. Three.js chunk is lazy and must not block sign-in. If it fails, the static SVG fallback stays.
- **Performance budget:** lazy Three.js chunk target ≤ 220 KB gzip; total sign-in JS (without Three) ≤ 180 KB gzip. Measure in build output; these are targets.
- **Why this risk:** it gives CAVA a recognisable first impression tied to loading a depot at night, while keeping the working screens fast for low-power devices. The risk is bounded to one non-essential panel.

### Map styling with mapcn

- mapcn's `Map` component wraps MapLibre GL and needs Tailwind and shadcn/ui (R9, R10). The component is copied into `apps/web/src/components/ui/map.tsx` and owned by the project.
- Phase 2 uses the `blank` canvas option, not street tiles: no paid service, no API key, and no accidental claim of real streets. Draw the simulated grid with `MapGeoJSON`; draw stops with `MapMarker`; draw the active route with `MapRoute`; animate progress with `progress` and `RouteProgress` (R11).
- Map canvas background `#050607`. Grid roads `#2C3335` at 2 px; explored edges `#D5DAD9`; route `#FFFFFF` at 5 px with a 10 px black under-stroke for contrast. Stop markers are React components and can use theme classes; WebGL layers need literal hex colours, as mapcn's styling guide notes (R12).
- No custom map style URL or remote tile provider is loaded in Phase 2. Phase 3 may use a free MapLibre-compatible style with attribution (for example OpenFreeMap or CARTO/OSM); verify terms before use.

### Tailwind / shadcn mapping

- Define CSS variables on `:root` for the tokens and expose them through Tailwind's theme (for example `bg-ink`, `bg-charcoal`, `text-white`, `text-fog`, `text-smoke`, `border-graphite`, `bg-ash`). Use literal hex values for mapcn paint props.
- shadcn/ui components are copied into the repo and restyled. Remove default shadcn purple/slate accent variables; map any accent variable to white/black so a stray default cannot introduce a hue.
- Use `lucide-react` icons at 16 or 20 px, stroke 1.75. Icons never replace a text label on primary actions.

### Accessibility rules

- All controls reachable by keyboard in visual order. Focus ring white 2 px, offset 2 px, with a black inner outline, never removed.
- Every input has a persistent label, error text linked with `aria-describedby`, and an invalid state with `aria-invalid`.
- Dialogs and sheets trap focus, return focus to the trigger, and close on Esc.
- Load rail uses `role="meter"`. Live updates use a polite `aria-live` region for status changes; the route animation has a text status.
- Tables have real `<th scope="col">` headers. Mobile order rows become cards with labels, not a scrollable table.
- Text contrast meets 4.5:1 per the table above. Status never relies on shade; every badge/banner includes text and an icon or pattern.
- Text reveals never hide content permanently, never delay interaction, and are disabled under reduced motion or when JS fails.
- Tests: TC-044 (reduced motion), TC-084 (keyboard/axe), TC-085 (responsive).

### Design QA checklist for each screen

- [ ] One clear primary action; it uses the same verb as the resulting toast.
- [ ] Capacity state is readable without colour (there is no colour).
- [ ] Loading, empty, error, stale and offline states exist where relevant.
- [ ] 360 px driver and 1280 px dispatch layouts do not overflow.
- [ ] Focus order and visible focus pass.
- [ ] No animation plays when reduced motion is set, except an explicit Play action; text reveals are instant.
- [ ] Text reveals run once on headings/key copy and do not re-run on live updates.
- [ ] No unverified claim appears in copy (for example "real roads" or "live traffic").

## Decisions

| ID | Decision |
| --- | --- |
| D-08 | Night Depot direction and Load rail signature. |
| D-96 | Design is strict monochrome "Smoke & Chalk": pure black, smoked charcoal, maximum white and neutral greys only; text reveals on headings/key copy; smoky shell. |
| D-35 | Use mapcn's blank canvas with simulated grid in Phase 2. |
| D-36 | Three.js and Lenis are optional, lazy, sign-in-only enhancements with static fallbacks. |
| D-37 | Fonts are self-hosted through `next/font`; map colours are literal hex values. |
| D-97 | Text reveal uses CSS + IntersectionObserver, not an animation library. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-34 | An 85% "near limit" visual cue helps coordinators see tight loads. It is a design threshold, not a safety rule. |
| A-35 | The sign-in brand panel does not harm task speed for returning users. |
| A-36 | Auth0 Universal Login handles its own hosted-page styling; CAVA only styles the button that starts it. |
| A-88 | Monochrome warning/danger treatments remain distinguishable through icon, border and hatch in testing. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-34 | Should the team use an Auth0 custom domain to match a CAVA-owned login URL? | No for pilot; use the tenant domain in the screenshot. |
| OQ-35 | Is the ambient Three.js scene worth its bundle cost on low-end laptops? | Keep lazy and limited to sign-in; remove it if sign-in LCP exceeds target. |
| OQ-36 | Is an 85% cue meaningful to coordinators? | Test in evaluation; do not call it a safety rule. |
| OQ-98 | Do users distinguish warning and danger without hue? | Test in evaluation; adjust border, hatch and icon weight, never add hue. |

## Done checklist

- [x] Tokens exist as a human table and as [design-tokens.json](design-tokens.json).
- [x] Contrast is computed for the main text/background pairs.
- [x] Components, states and copy rules are defined.
- [x] The Load rail has anatomy, states and accessibility notes.
- [x] Text reveal and smoke field contracts are defined.
- [x] Three.js and Lenis are bounded, lazy, and disabled for reduced motion.
- [x] mapcn use follows the current docs: blank canvas, literal paint colours, route progress child.
- [x] The palette is strict monochrome; no accent hue remains.
