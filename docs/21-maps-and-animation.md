# 21 — Maps and animation

## Purpose

Define how the simulated road grid, stops, route and Dijkstra search are drawn and animated with mapcn on MapLibre GL.

## Depends on

[10-screens-and-wireframes.md](10-screens-and-wireframes.md), [11-design-system.md](11-design-system.md), [design.md](design.md), [20-routing-and-dijkstra.md](20-routing-and-dijkstra.md).

## Main content

### 1. Library facts and setup

mapcn provides copy-paste React map components built on MapLibre GL, styled with Tailwind CSS and designed for shadcn/ui (R9). Current docs say to install with `npx shadcn@latest add @mapcn/map` in a project that already has Tailwind and shadcn/ui; this installs `maplibre-gl@^6` and adds the map component (R10). The component files are then owned by the project.

CAVA setup:
- Next.js app has Tailwind CSS and shadcn/ui initialised.
- Run `npx shadcn@latest add @mapcn/map` once; generated components live in `apps/web/src/components/ui/map.tsx` and related files. Commit them.
- Use a client component (`"use client"`) for map screens; MapLibre needs `window`. In static export, there is no server rendering of map internals; guard with dynamic import or a mounted flag.
- mapcn's `Map` accepts `styles` for a MapLibre style URL/object, or `blank` for a tile-less canvas for custom layers (R9 API reference). CAVA Phase 2 uses `blank` plus own GeoJSON. Do not load the default Carto basemap, because a real street map under a simulated grid would confuse users and add an external tile dependency.
- Styling: markers, popups and controls are React components styled with Tailwind theme classes. Routes, arcs, GeoJSON and dots draw on WebGL and need literal colour values, not CSS variables; mapcn's styling guide says to read `resolvedTheme` from `useMap` for per-theme colours (R12). CAVA is dark-only for the pilot, so pass literal hex values from the design tokens.
- Routes: `MapRoute` draws a line through coordinates; `progress` (0–1) with a `RouteProgress` child paints the covered part, and `RouteMarker` can pin a start, end, progress or fractional marker (R11). mapcn states a plain `MapRoute` goes straight between points; to follow roads, pass coordinates from a routing service. In CAVA those coordinates come from our own Dijkstra legs, not from an external service.

Minimal composition (illustrative; exact props may change with the installed mapcn version):

```tsx
<Map ref={mapRef} blank center={[73.04, 19.04]} zoom={11.2}>
  <MapGeoJSON data={gridGeoJson} fillPaint={{}} linePaint={{ "line-color": "#2C3335", "line-width": 2 }} />
  <MapRoute coordinates={fullPath} color="#000000" width={10} opacity={0.9} />
  <MapRoute coordinates={fullPath} progress={progress} color="#FFFFFF" width={5}>
    <RouteProgress color="#FFFFFF" width={5} />
    <RouteMarker at="progress">{/* vehicle marker */}</RouteMarker>
  </MapRoute>
  {stops.map((s, i) => (
    <MapMarker key={s.orderId} longitude={s.lng} latitude={s.lat}>{/* numbered marker */}</MapMarker>
  ))}
</Map>
```

`MapGeoJSON`'s actual paint prop names must be checked in the installed component; the literal-colour principle comes from R12. Do not guess prop names at build time.

### 2. Screen states

Route optimisation (coordinator/admin) and Driver view (own route) share `RoutePlayer` and `MapFrame`.

| State | Map shows | Controls |
| --- | --- | --- |
| No confirmed plan / no stops | EmptyState message, no map animation | Link to Allocation (coordinator); none for driver |
| Idle / full route | All grid roads, depot, numbered stops, full white path; no animation | Play search, speed 1×, map zoom controls |
| Searching | Grid roads, settled nodes in fog grey, current frontier as a white ring, status "Search: 34 of 81 nodes settled" | Pause, Skip |
| Path drawing | Search result remains at low emphasis; white path grows from depot through stops and back; progress marker moves | Pause, Skip |
| Done | Full path, settled-node count in a chip, status "Path: 3 stops · 8.4 km · ~21 min" | Replay, Skip hidden |
| Unreachable leg | Completed legs drawn; warning panel names stop/leg; no line for failed leg | Retry |
| WebGL unavailable | SVG static preview or list fallback with leg table and labels | No animation; leg list |
| Reduced motion | Final full path and all stops immediately; search dots shown statically if Play pressed | Play remains an explicit action |

Persistent overlays: top-left chip **"Simulated road grid — not live streets"**; bottom-left data line "81 nodes · demo-grid-v1 · estimated 25 km/h"; top-right zoom controls. These are HTML overlays, not map layers, so they stay readable and accessible.

### 3. Drawing the grid

- Fetch `/maps/demo-grid-v1.json` (static copy of the versioned graph) as a GeoJSON FeatureCollection built once by a helper. Lines use edge geometry `[from.lng, from.lat] → [to.lng, to.lat]`; avoid duplicate undirected lines by drawing only edges where `from < to` or by de-duplicating coordinate pairs. For 81 nodes, the static grid is 144 line segments; this is trivial.
- Depot marker: 28 px white square with black "D"; label "Depot". Stop markers: 28 px charcoal circles with a 2 px white ring and white sequence number; next stop on driver view gets a double white outer ring. Use `MapMarker` React components (not WebGL symbols) so text and focus states are accessible.
- Node dots for search animation: a GeoJSON circle layer updated by a React state `settledCount` (a sliced FeatureCollection) or React markers for small counts. For 81 nodes, either is fine; avoid re-creating the whole map on every tick. Use a memoised layer child and update only the data prop. For Phase 3 with thousands of edges, use a WebGL source/layer and throttle updates to animation frames.
- Fit bounds once per selected vehicle after path data loads; don't refight on every animation frame. Add 12% padding. If the user zooms/pans, do not override until they click "Fit route".

### 4. Dijkstra search animation

Inputs: `trace` array in settlement order, each `{ nodeId, distanceM, viaNodeId }`; final `paths` with coordinates per leg; `totalNodes` (81). UI state machine: `idle → searching → drawing → done`, with `paused`, `skipped`, `error` handled as flags.

Timing:
- Search phase: total duration `min(4000 ms, max(1200 ms, trace.length × 40 ms))`. Step = searchDuration / trace.length. For the 81-node graph, max about 3.2 s. On each step, add the next settled node to the visible set and move the frontier ring. Update a small status line (not a live region every frame; announce at start, at 25/50/75% optional, and at finish to avoid screen-reader spam).
- Path phase: 3,000 ms (design token `motion.routeDraw`). Progress goes 0→1 with `requestAnimationFrame` and ease-in-out (cubic). Coordinates are interpolated along the final polyline by cumulative segment length in metres, not by index, so unequal grid segments do not speed up or slow down visually. A vehicle marker follows the interpolated point; leg boundaries update a subtle "Leg 2 of 4" text.
- Speed selector: 1×, 2×, 4× for the path phase and inversely for search step duration? Simpler: 1×, 2× only; multiply progress rate, keep search phase at its planned duration. Document in UI tooltip. Skip completes search and path instantly.
- Pause freezes the timeline; resume continues from the same progress. Changing vehicle or leaving the screen cancels the `requestAnimationFrame` loop and resets state.
- If the trace is empty or `traceTruncated`, show the full final path immediately and the message "Search detail was shortened. Final path shown."
- Only one player runs at a time. On coordinator screens, switching vehicle stops the old animation.

`requestAnimationFrame` loop (client only, abbreviated):

```ts
function tick(now: number) {
  if (paused) return;
  const dt = now - last; last = now;
  if (phase === "search") {
    searchElapsed += dt * speed;
    const n = Math.min(trace.length, Math.floor(searchElapsed / searchStepMs));
    setSettledCount(n);
    if (n >= trace.length) { phase = "drawing"; last = now; }
  } else if (phase === "drawing") {
    drawElapsed += dt * speed;
    setProgress(Math.min(1, easeInOut(drawElapsed / 3000)));
    if (drawElapsed >= 3000) { phase = "done"; setDone(true); return; }
  }
  raf = requestAnimationFrame(tick);
}
```

Use `performance.now()` via rAF timestamp first argument; cancel on unmount and on `visibilitychange`? On hidden tab, rAF pauses automatically; on return, dt would be huge. Clamp `dt` to 100 ms so the animation does not jump to the end after a hidden period.

### 5. Accessibility and motion

- Respect `prefers-reduced-motion: reduce`: load final path and stop list statically; do not autoplay. Play is an explicit user action and still runs if pressed, or jumps instantly if the user has reduced motion? Decision: under reduced motion, pressing Play jumps straight to the final drawn path without incremental animation, with status "Animation skipped (reduced motion)." This is the safest interpretation.
- Map has a text alternative: the leg table ("Depot → O2 2.8 km; O2 → O4 ...; total 8.4 km") is always present, not hidden on mobile. A screen reader user can complete the route review without the visual map.
- Controls are real `<button>` elements with accessible names ("Play route search", "Pause route search", "Skip animation", "Replay route"). Progress status is a polite `aria-live` region updated at phase changes and final completion, not every frame.
- Marker labels are text, not colour-only. Stop sequence numbers match the stop list; next stop has text "Next" in driver view.
- Keyboard: map zoom controls are focusable; a "Fit route" and "Skip animation" button are reachable before the map in DOM order? Place controls above or immediately after map with logical tab order; at minimum, ensure no keyboard trap inside the map canvas. MapLibre provides its own keyboard handling for its canvas; document that canvas interaction is optional because the leg table covers the same information.
- Contrast: white route `#FFFFFF` on map canvas `#050607` is about 19.8:1; settled nodes use fog `#D5DAD9` on `#050607` (about 14:1); frontier ring is white. Chip text uses white/fog on solid ash with a border. Never use hue; avoid thin 1 px lines.

### 6. Fallback and performance

- WebGL detection: try creating the map in a small error boundary. If `Map` fails to construct (no WebGL2, context lost, worker script blocked), swap to `RouteFallback`: static SVG built from the same coordinates (simple equirectangular projection scaled to a viewBox) plus the leg table and labels. This is not an interactive map but keeps the feature usable. A "Map unavailable on this device" caption is honest.
- Bundle: mapcn/MapLibre is route-level code-split (dynamic import with a loading skeleton). It is not loaded on Dashboard until the map preview scrolls into view? Simpler: the dashboard preview can be the static SVG/grid or lazy map; choose lazy map with `IntersectionObserver` and fall back to an iframe-free placeholder panel. Keep `/routes` and `/drive` map chunks lazy. Target initial JS for non-map screens ≤ 180 KB gzip excluding shared framework? Set real budgets at build; these are targets.
- Rendering: keep trace in a `useMemo`; update GeoJSON data only when settled count changes and batch at most one state update per animation frame. Stop at 81 markers; for larger input, cull off-screen markers or use clustered WebGL points in Phase 3.
- Four map-heavy views are not shown at once; one player mounted at a time.
- The map is strictly monochrome (black canvas, graphite grid, fog/white route and markers). No external requests from the map in Phase 2 (no tiles, glyphs, sprites). Fonts for map labels come from HTML overlays/markers; WebGL symbol layers with glyph URLs are avoided to keep the blank canvas fully offline. If a MapLibre style needs a glyphs URL for symbol text, use HTML markers for all text instead.
- Graph file version mismatch between `/maps/demo-grid-v1.json` and route response `graphVersion`: show a high-contrast alert panel (white border, warning icon, hazard strip) with "Map and route versions differ. Reload." and do not animate.

### 7. Dashboard map preview

- Shows the selected confirmed vehicle's depot, stops and static final path, or an EmptyState if no confirmed plan. No animation. Tapping "Open routes" goes to `/routes?vehicle=...`.
- Under the hood it may reuse the same `MapFrame` and `MapRoute` without `RouteProgress`, lazy-loaded only if a confirmed plan exists. If the map chunk has not loaded, show a black/charcoal panel with stop codes and "Open routes" button, not an empty hole.

### 8. Driver view

- Uses the same map and player, but the vehicle is fixed to the driver's linked vehicle and the API enforces ownership. No vehicle selector. Stops show only own stops. The driver map has a larger Play button (48 px) and a "Stops" segmented control that keeps the list one tap away.
- The driver's route request uses API-040/041 with planId and vehicleId from API-050; the server checks ownership and confirmed status. A driver without a plan sees the EmptyState, no map fetch.

### 9. Three.js and Lenis (sign-in only)

- This screen is not a map screen. See [design.md](design.md) §9 for scene, performance budget and fallback. Summary: `three` is dynamically imported only on the sign-in brand panel at ≥ 1024 px and motion allowed; Lenis smooth-scrolls only the overflowing day-ledger column; both are skipped under reduced motion; the Google sign-in button works before either loads.

### 10. Test checklist

- TC-041: trace order and final path; player reaches Done and exposes status.
- TC-042: unreachable leg UI shows warning and no fake path.
- TC-043: totals, labels, depot start/end.
- TC-044: reduced motion loads final path statically; Play does not animate.
- TC-085: WebGL fallback renders leg table/SVG; no blank map at 360 px.
- Manual visual check: no overlap between "Simulated road grid" chip and zoom controls at 360, 768, 1280 px.
- Manual network check: Phase 2 map makes no external tile/glyph requests.

## Decisions

| ID | Decision |
| --- | --- |
| D-35 | mapcn blank canvas + own GeoJSON grid in Phase 2. |
| D-67 | Search animation uses the server's settled trace; path uses cumulative-distance interpolation of the final polyline. |
| D-68 | Under reduced motion, Play jumps to the final path; no incremental animation. |
| D-69 | Leg table is always present as a text alternative; WebGL failure uses SVG + table fallback. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-64 | The installed mapcn version exposes `blank`, `MapGeoJSON`, `MapRoute`, `RouteProgress`, `RouteMarker`, `MapMarker` and `useMap` as documented on 24 December 2026; verify at install. |
| A-65 | Target dispatch laptops and phones support WebGL2; fallback covers the rest. |
| A-66 | 81 nodes/144 lines can be drawn without measurable frame drops on target devices. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-74 | Is the dashboard preview worth loading a second map chunk, or should it stay a static SVG? | Lazy map; if bundle or performance suffers, use static SVG. |
| OQ-75 | Should the player support 4× speed? | 1× and 2× only in pilot. |
| OQ-76 | Should the driver's Play button autoplay the route once? | No; explicit Play only. |

## Done checklist

- [x] Library setup follows current mapcn docs.
- [x] Map layers, labels and animation phases are specified.
- [x] Search trace, path interpolation and controls are defined.
- [x] Accessibility, reduced motion, WebGL fallback and offline assets are covered.
- [x] Only bounded Three.js/Lenis use remains on sign-in.
