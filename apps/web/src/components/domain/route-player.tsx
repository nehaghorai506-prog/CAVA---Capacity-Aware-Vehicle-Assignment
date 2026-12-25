"use client";

import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GraphFile, RouteData, TraceData } from "@/lib/types";
import { km, minutes } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Map, MapMarker, MarkerContent, useMap } from "../ui/map";
import { Button } from "../ui/button";
import { Select } from "../ui/field";

const COLORS = { canvas: "#050607", grid: "#2C3335", explored: "#D5DAD9", under: "#000000", route: "#FFFFFF" };
export const GRID_BOUNDS: [[number, number], [number, number]] = [[73.0, 19.0], [73.08, 19.08]];

export function hasWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
export function usePrefersReducedMotion(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const f = () => setR(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return r;
}

export interface MapMeta { kind: "grid" | "osm"; label: string; attribution: string | null; graphVersion: string; nodeCount?: number; speedKph?: number }

/** Frame with the persistent labels required on every map screenshot: what the roads are, where they come from. */
export function MapFrame({ children, meta, className }: { children: ReactNode; meta: MapMeta; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-panel border border-graphite bg-canvas", className)}>
      {children}
      <span className="pointer-events-none absolute left-3 top-3 z-10 max-w-[70%] rounded-control border border-graphite bg-ash px-2 py-1 text-[12px] leading-4">{meta.label}</span>
      <span className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-control border border-graphite bg-ash px-2 py-1 font-mono text-[12px] leading-4 text-fog">
        {meta.kind === "grid" ? `${meta.nodeCount ?? 81} nodes · graph ${meta.graphVersion} · estimated ${meta.speedKph ?? 25} km/h` : `${meta.attribution ?? "© OpenStreetMap contributors"} · © CARTO · graph ${meta.graphVersion}`}
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------- geometry helpers */

type Pt = [number, number];
const hav = (a: Pt, b: Pt) => {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b[1] - a[1]) / 2) ** 2 + Math.cos(r(a[1])) * Math.cos(r(b[1])) * Math.sin(r(b[0] - a[0]) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};
export function fullPath(route: RouteData): Pt[] {
  const out: Pt[] = [];
  const add = (p: Pt[]) => p.forEach((c, i) => { if (!(i === 0 && out.length)) out.push(c); });
  route.stops.forEach((s) => add(s.path));
  if (route.returnLeg) add(route.returnLeg.path);
  return out;
}
export function sliceAt(path: Pt[], fraction: number): Pt[] {
  if (path.length < 2 || fraction <= 0) return [];
  if (fraction >= 1) return path;
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1]! + hav(path[i - 1]!, path[i]!));
  const target = cum[cum.length - 1]! * fraction;
  let i = 1;
  while (i < cum.length - 1 && cum[i]! < target) i++;
  const seg = cum[i]! - cum[i - 1]!;
  const t = seg === 0 ? 0 : (target - cum[i - 1]!) / seg;
  const a = path[i - 1]!, b = path[i]!;
  return [...path.slice(0, i), [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]];
}
export function boundsOf(points: Pt[]): [[number, number], [number, number]] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of points) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [[w, s], [e, n]];
}
export const metaOf = (r: RouteData | TraceData, graph?: GraphFile | null): MapMeta => ({
  kind: r.kind, label: r.label, attribution: r.attribution, graphVersion: r.graphVersion, nodeCount: graph?.nodes.length, speedKph: graph?.speedKph,
});

/* ---------------------------------------------------------------- map layers */

interface Frame { settled: number; progress: number }

/** Keeps the WebGL canvas the size of its frame (tabs, sheets and late layout would otherwise leave it short). */
export function AutoResize() {
  const { map } = useMap();
  useEffect(() => {
    if (!map) return;
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);
    const t = window.setTimeout(() => map.resize(), 250);
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, [map]);
  return null;
}

function RouteLayers({ graph, trace, route, frame }: { graph: GraphFile | null; trace: TraceData; route: RouteData; frame: Frame }) {
  const { map, isLoaded } = useMap();
  const flat = useMemo(() => trace.legs.flatMap((l) => l.trace), [trace]);
  const coordOf = useMemo(() => new globalThis.Map(flat.map((t) => [t.nodeId, [t.lng, t.lat] as Pt])), [flat]);
  const path = useMemo(() => fullPath(route), [route]);
  const ready = useRef(false);

  useEffect(() => {
    if (!map || !isLoaded) return;
    const fc = (features: unknown[]) => ({ type: "FeatureCollection" as const, features });
    const add = (id: string, data: unknown) => { if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: data as never }); };
    const layer = (l: Record<string, unknown>) => { if (!map.getLayer(l.id as string)) map.addLayer(l as never); };
    if (route.kind === "grid" && graph) {
      const nodes = new globalThis.Map(graph.nodes.map((n) => [n.id, n]));
      add("grid", fc(graph.edges.filter((e) => e.from < e.to).map((e) => {
        const a = nodes.get(e.from)!, b = nodes.get(e.to)!;
        return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[a.lng, a.lat], [b.lng, b.lat]] } };
      })));
      layer({ id: "grid-roads", type: "line", source: "grid", paint: { "line-color": COLORS.grid, "line-width": 2 } });
    }
    ["explored", "settled", "frontier", "route", "head"].forEach((id) => add(id, fc([])));
    layer({ id: "explored-edges", type: "line", source: "explored", paint: { "line-color": COLORS.explored, "line-width": 2, "line-opacity": 0.55 } });
    layer({ id: "settled-nodes", type: "circle", source: "settled", paint: { "circle-color": COLORS.explored, "circle-radius": route.kind === "osm" ? 2.5 : 3.5 } });
    layer({ id: "frontier-ring", type: "circle", source: "frontier", paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": 8, "circle-stroke-color": COLORS.route, "circle-stroke-width": 2 } });
    layer({ id: "route-under", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": COLORS.under, "line-width": 10 } });
    layer({ id: "route-line", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": COLORS.route, "line-width": 5 } });
    layer({ id: "route-head", type: "circle", source: "head", paint: { "circle-color": COLORS.route, "circle-radius": 6, "circle-stroke-color": COLORS.under, "circle-stroke-width": 2 } });
    const b = route.kind === "grid" ? GRID_BOUNDS : boundsOf(path.length ? path : [[route.depot.lng, route.depot.lat]]);
    map.fitBounds(b, { padding: 56, duration: 0, maxZoom: 16 });
    ready.current = true;
  }, [map, isLoaded, graph, route.kind, path, route.depot]);

  useEffect(() => {
    if (!map || !isLoaded || !ready.current) return;
    const set = (id: string, features: unknown[]) => (map.getSource(id) as { setData?: (d: unknown) => void } | undefined)?.setData?.({ type: "FeatureCollection", features });
    const seen = flat.slice(0, frame.settled);
    const edges: unknown[] = [];
    const pts: unknown[] = [];
    const uniq = new Set<string>();
    for (const t of seen) {
      const n = coordOf.get(t.nodeId);
      if (!n) continue;
      if (!uniq.has(t.nodeId)) { uniq.add(t.nodeId); pts.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: n } }); }
      const v = t.viaNodeId ? coordOf.get(t.viaNodeId) : null;
      if (v) edges.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [v, n] } });
    }
    set("explored", edges); set("settled", pts);
    const last = seen[seen.length - 1];
    const ln = last ? coordOf.get(last.nodeId) : null;
    set("frontier", frame.progress > 0 || !ln ? [] : [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: ln } }]);
    const part = sliceAt(path, frame.progress);
    set("route", part.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: part } }] : []);
    const head = part[part.length - 1];
    set("head", head && frame.progress > 0 && frame.progress < 1 ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: head } }] : []);
  }, [map, isLoaded, flat, coordOf, path, frame]);

  return null;
}

/* ---------------------------------------------------------------- player */

type Phase = "idle" | "searching" | "drawing" | "done";

export function RoutePlayer({ route, trace, graph, vehicleName }: { route: RouteData; trace: TraceData; graph: GraphFile | null; vehicleName: string }) {
  const reduced = usePrefersReducedMotion();
  const [webgl, setWebgl] = useState<boolean | null>(null);
  useEffect(() => setWebgl(hasWebGL()), []);

  const flat = useMemo(() => trace.legs.flatMap((l) => l.trace), [trace]);
  const N = flat.length;
  const perNode = Math.min(40, 4000 / Math.max(N, 1));
  const SEARCH_MS = N * perNode;
  const DRAW_MS = 3000;
  const meta = metaOf(route, graph);

  const [phase, setPhase] = useState<Phase>("idle");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [frame, setFrame] = useState<Frame>({ settled: 0, progress: 0 });
  const clock = useRef({ t: 0, last: 0, raf: 0 });
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const finish = useCallback(() => {
    cancelAnimationFrame(clock.current.raf);
    setPlaying(false); setPhase("done"); setFrame({ settled: N, progress: 1 });
  }, [N]);

  const tick = useCallback((now: number) => {
    const c = clock.current;
    const dt = Math.min(64, now - c.last) * speedRef.current;
    c.last = now; c.t += dt;
    if (c.t < SEARCH_MS) {
      setPhase("searching");
      setFrame({ settled: Math.min(N, Math.floor(c.t / perNode)), progress: 0 });
    } else if (c.t < SEARCH_MS + DRAW_MS) {
      setPhase("drawing");
      setFrame({ settled: N, progress: (c.t - SEARCH_MS) / DRAW_MS });
    } else { finish(); return; }
    c.raf = requestAnimationFrame(tick);
  }, [N, SEARCH_MS, perNode, finish]);

  const play = () => {
    if (reduced) { finish(); return; } // reduced motion: no animation, jump to the final path
    if (phase === "done") clock.current.t = 0;
    clock.current.last = performance.now();
    setPlaying(true);
    clock.current.raf = requestAnimationFrame(tick);
  };
  const pause = () => { cancelAnimationFrame(clock.current.raf); setPlaying(false); };
  const replay = () => { cancelAnimationFrame(clock.current.raf); clock.current.t = 0; setFrame({ settled: 0, progress: 0 }); setPhase("idle"); play(); };
  useEffect(() => () => cancelAnimationFrame(clock.current.raf), []);
  useEffect(() => { cancelAnimationFrame(clock.current.raf); clock.current.t = 0; setPlaying(false); setPhase("idle"); setFrame({ settled: 0, progress: 0 }); }, [route, trace]);

  const realTotal = useMemo(() => trace.legs.reduce((a, l) => a + (l.settledTotal ?? l.trace.length), 0), [trace]);
  const uniqueSettled = useMemo(() => {
    if (realTotal > N && N > 0) return Math.round((frame.settled / N) * realTotal); // sampled trace: report the real count
    return new Set(flat.slice(0, frame.settled).map((t) => t.nodeId)).size;
  }, [flat, frame.settled, realTotal, N]);
  const total = graph?.nodes.length ?? route.nodeCount ?? uniqueSettled;
  const status =
    phase === "idle" ? "Press Play to watch the search, then the route." :
    phase === "searching" ? `Search: ${uniqueSettled} node visits of ${total} road nodes${realTotal > N ? " (sampled view)" : ""}` :
    `Path: ${route.stops.length} stop${route.stops.length === 1 ? "" : "s"} · ${km(route.totalDistanceM)}`;

  return (
    <div className="flex flex-col gap-3">
      {webgl === false ? (
        <RouteFallback route={route} graph={graph} settled={frame.settled} flat={flat} progress={phase === "done" ? 1 : frame.progress} />
      ) : (
        <MapFrame meta={meta} className={cn("h-[min(60dvh,560px)] min-h-[320px]", route.kind === "osm" && "map-mono")}>
          {webgl ? (
            <Map blank={route.kind === "grid"} theme="dark" className="size-full" attributionControl={false} dragRotate={false} pitchWithRotate={false} touchPitch={false} center={[route.depot.lng, route.depot.lat]} zoom={route.kind === "grid" ? 10.8 : 12}>
              <AutoResize />
              <RouteLayers graph={graph} trace={trace} route={route} frame={frame} />
              <MapMarker longitude={route.depot.lng} latitude={route.depot.lat}>
                <MarkerContent><div className="grid size-7 place-items-center bg-white font-display text-[14px] text-black" aria-label="Depot">D</div></MarkerContent>
              </MapMarker>
              {route.stops.map((s) => (
                <MapMarker key={s.orderId} longitude={s.lng} latitude={s.lat}>
                  <MarkerContent><div className="grid size-7 place-items-center rounded-full border-2 border-white bg-charcoal font-display text-[14px] text-white" aria-label={`Stop ${s.stopSequence}: ${s.orderCode}`}>{s.stopSequence}</div></MarkerContent>
                </MapMarker>
              ))}
            </Map>
          ) : null}
        </MapFrame>
      )}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Route controls for ${vehicleName}`}>
        {playing ? (
          <Button variant="primary" onClick={pause}><Pause className="size-4" aria-hidden />Pause</Button>
        ) : (
          <Button variant="primary" onClick={play}><Play className="size-4" aria-hidden />{reduced ? "Show route" : phase === "done" ? "Play again" : "Play route search"}</Button>
        )}
        <Button variant="secondary" onClick={finish} disabled={phase === "done" && !playing}><SkipForward className="size-4" aria-hidden />Skip</Button>
        <Button variant="ghost" onClick={replay} aria-label="Restart"><RotateCcw className="size-4" aria-hidden />Restart</Button>
        <label className="ml-auto flex items-center gap-2 text-[12px] text-smoke">
          Speed
          <Select aria-label="Playback speed" className="h-8 w-20" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            <option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option>
          </Select>
        </label>
      </div>
      <p className="font-mono text-[12px] text-fog" role="status" aria-live="polite">{status}</p>
      {reduced ? <p className="text-[12px] text-smoke">Reduced motion is on. The final route is shown without animation.</p> : null}
      {trace.traceTruncated ? <p className="text-[12px] text-smoke">The search is long on real roads, so an even sample of the settled nodes is shown for each leg.</p> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- fallbacks and tables */

export function RouteFallback({ route, graph, settled, flat, progress }: { route: RouteData; graph: GraphFile | null; settled: number; flat: { nodeId: string; lat: number; lng: number }[]; progress: number }) {
  const W = 480, H = 480, pad = 30;
  const full = fullPath(route);
  const b = route.kind === "grid" ? GRID_BOUNDS : boundsOf(full.length ? full : [[route.depot.lng, route.depot.lat]]);
  const spanX = Math.max(b[1][0] - b[0][0], 1e-6), spanY = Math.max(b[1][1] - b[0][1], 1e-6);
  const x = (lng: number) => pad + ((lng - b[0][0]) / spanX) * (W - 2 * pad);
  const y = (lat: number) => H - pad - ((lat - b[0][1]) / spanY) * (H - 2 * pad);
  const nodeById = graph ? new globalThis.Map(graph.nodes.map((n) => [n.id, n])) : null;
  const path = sliceAt(full, progress);
  const seen = new Set(flat.slice(0, settled).map((t) => t.nodeId));
  const at = new globalThis.Map(flat.map((t) => [t.nodeId, t]));
  return (
    <MapFrame meta={metaOf(route, graph)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Static preview of the road network and route" className="mx-auto block h-auto w-full max-w-[560px]">
        <rect width={W} height={H} fill={COLORS.canvas} />
        {graph && nodeById ? graph.edges.filter((e) => e.from < e.to).map((e) => {
          const a = nodeById.get(e.from)!, c = nodeById.get(e.to)!;
          return <line key={`${e.from}-${e.to}`} x1={x(a.lng)} y1={y(a.lat)} x2={x(c.lng)} y2={y(c.lat)} stroke={COLORS.grid} strokeWidth={1.5} />;
        }) : null}
        {[...seen].map((id) => { const n = at.get(id); return n ? <circle key={id} cx={x(n.lng)} cy={y(n.lat)} r={3} fill={COLORS.explored} /> : null; })}
        {path.length > 1 ? <polyline points={path.map((p) => `${x(p[0])},${y(p[1])}`).join(" ")} fill="none" stroke={COLORS.under} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {path.length > 1 ? <polyline points={path.map((p) => `${x(p[0])},${y(p[1])}`).join(" ")} fill="none" stroke={COLORS.route} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" /> : null}
        <rect x={x(route.depot.lng) - 12} y={y(route.depot.lat) - 12} width={24} height={24} fill="#FFFFFF" />
        <text x={x(route.depot.lng)} y={y(route.depot.lat) + 5} textAnchor="middle" fontSize={14} fontWeight={700} fill="#000000">D</text>
        {route.stops.map((s) => (
          <g key={s.orderId}>
            <circle cx={x(s.lng)} cy={y(s.lat)} r={13} fill="#141719" stroke="#FFFFFF" strokeWidth={2} />
            <text x={x(s.lng)} y={y(s.lat) + 4} textAnchor="middle" fontSize={12} fontWeight={700} fill="#FFFFFF">{s.stopSequence}</text>
          </g>
        ))}
      </svg>
      <p className="px-3 pb-12 pt-2 text-[12px] text-smoke">This device cannot draw the interactive map, so a static preview is shown. The leg table below has the same route.</p>
    </MapFrame>
  );
}

export function LegTable({ route }: { route: RouteData }) {
  const rows = route.stops.map((s, i) => ({ key: s.orderId, from: i === 0 ? "Depot" : route.stops[i - 1]!.orderCode, to: s.orderCode, d: s.distanceFromPrevM, t: s.durationFromPrevS }));
  if (route.returnLeg) rows.push({ key: "return", from: route.stops.at(-1)?.orderCode ?? "Depot", to: "Depot", d: route.returnLeg.distanceM, t: route.returnLeg.durationS });
  return (
    <div className="overflow-x-auto rounded-panel border border-graphite bg-charcoal">
      <table className="w-full min-w-[340px] text-[14px]">
        <caption className="sr-only">Route legs, estimated distance and duration</caption>
        <thead><tr className="bg-ash text-left text-[12px] uppercase text-smoke"><th scope="col" className="px-3 py-2">Leg</th><th scope="col" className="px-3 py-2 text-right">Distance</th><th scope="col" className="px-3 py-2 text-right">Est. time</th></tr></thead>
        <tbody className="font-mono">
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-graphite"><td className="px-3 py-2 font-sans">{r.from} → {r.to}</td><td className="px-3 py-2 text-right">{km(r.d)}</td><td className="px-3 py-2 text-right">{minutes(r.t)}</td></tr>
          ))}
          <tr className="border-t border-white"><td className="px-3 py-2 font-sans font-semibold">Total</td><td className="px-3 py-2 text-right font-semibold">{km(route.totalDistanceM)}</td><td className="px-3 py-2 text-right font-semibold">{minutes(route.estimatedDurationS)}</td></tr>
        </tbody>
      </table>
      {route.unreachable.length ? <p className="dashed-edge m-3 px-2 py-1 text-[12px]">Partial route: {route.unreachable.map((u) => u.orderCode).join(", ")} could not be reached on the road network.</p> : null}
    </div>
  );
}
