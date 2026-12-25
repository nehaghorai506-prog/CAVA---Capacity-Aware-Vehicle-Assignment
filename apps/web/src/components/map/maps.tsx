"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dijkstraRun, type SearchStep } from "@/lib/grid-search";
import type { GraphFile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Map, MapMarker, MarkerContent, useMap } from "../ui/map";
import { AutoResize, hasWebGL, usePrefersReducedMotion } from "../domain/route-player";

export const MAP_COLORS = { canvas: "#050607", grid: "#2C3335", explored: "#D5DAD9", under: "#000000", route: "#FFFFFF" } as const;
export const GRID_LABEL = "Simulated road grid — not live streets or traffic";
type Pt = [number, number];
const DASH: number[][] = [[1, 0], [3, 2], [1, 2], [4, 2, 1, 2]];

const fc = (features: unknown[]) => ({ type: "FeatureCollection" as const, features });
const line = (coords: Pt[]) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } });
const point = (c: Pt) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: c } });

/** Shared canvas: dark blank basemap with the 81-node simulated grid on top. */
function useGridBase(graph: GraphFile | null, padding: number | { top: number; bottom: number; left: number; right: number }) {
  const { map, isLoaded } = useMap();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!graph) return;
    if (!map || !isLoaded || map.getSource("grid")) { if (map?.getSource("grid")) setReady(true); return; }
    const nodes = new globalThis.Map(graph.nodes.map((n) => [n.id, n]));
    const feats = graph.edges.filter((e) => e.from < e.to).map((e) => line([[nodes.get(e.from)!.lng, nodes.get(e.from)!.lat], [nodes.get(e.to)!.lng, nodes.get(e.to)!.lat]]));
    map.addSource("grid", { type: "geojson", data: fc(feats) as never });
    map.addLayer({ id: "grid-roads", type: "line", source: "grid", paint: { "line-color": MAP_COLORS.grid, "line-width": 2 } });
    map.fitBounds([[73.0, 19.0], [73.08, 19.08]], { padding, duration: 0 });
    setReady(true);
  }, [map, isLoaded, graph, padding]);
  return { map, ready };
}

function setData(map: ReturnType<typeof useMap>["map"], id: string, features: unknown[]) {
  (map?.getSource(id) as { setData?: (d: unknown) => void } | undefined)?.setData?.(fc(features));
}

/* ------------------------------------------------------------------ operations map (dashboard) */

export interface OpsVehicle {
  id: string; name: string; index: number;
  path: Pt[]; // lng/lat polyline, depot -> stops -> depot
  stops: { orderId: string; code: string; seq: number; lat: number; lng: number; delivered: boolean }[];
}

function OsmFit({ bounds, padding }: { bounds: [[number, number], [number, number]]; padding: { top: number; bottom: number; left: number; right: number } }) {
  const { map, isLoaded } = useMap();
  const key = bounds.flat().join(",");
  useEffect(() => { if (map && isLoaded) map.fitBounds(bounds, { padding, duration: 0, maxZoom: 15 }); }, [map, isLoaded, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function OpsLayers({ graph, depot, vehicles, selectedId, onSelect, padding }: { graph: GraphFile | null; depot: { lat: number; lng: number; label: string }; vehicles: OpsVehicle[]; selectedId: string | null; onSelect: (id: string) => void; padding: { top: number; bottom: number; left: number; right: number } }) {
  const gridBase = useGridBase(graph, padding);
  const { map, isLoaded } = useMap();
  const ready = graph ? gridBase.ready : isLoaded;
  useEffect(() => {
    if (!map || !ready) return;
    for (const l of map.getStyle().layers ?? []) if (l.id.startsWith("ops-")) map.removeLayer(l.id);
    for (const id of Object.keys(map.getStyle().sources ?? {})) if (id.startsWith("ops-")) map.removeSource(id);
    vehicles.forEach((v) => {
      if (v.path.length < 2) return;
      const sel = v.id === selectedId;
      map.addSource(`ops-${v.id}`, { type: "geojson", data: fc([line(v.path)]) as never });
      map.addLayer({ id: `ops-under-${v.id}`, type: "line", source: `ops-${v.id}`, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": MAP_COLORS.under, "line-width": sel ? 10 : 6 } });
      map.addLayer({
        id: `ops-line-${v.id}`, type: "line", source: `ops-${v.id}`, layout: { "line-cap": "butt", "line-join": "round" },
        paint: { "line-color": MAP_COLORS.route, "line-width": sel ? 5 : 3, "line-opacity": sel || !selectedId ? 1 : 0.45, ...(v.index % DASH.length ? { "line-dasharray": DASH[v.index % DASH.length] } : {}) },
      });
    });
  }, [map, ready, vehicles, selectedId]);
  return (
    <>
      <MapMarker longitude={depot.lng} latitude={depot.lat}><MarkerContent><div className="grid size-7 place-items-center bg-white font-display text-[14px] text-black" aria-label={depot.label}>D</div></MarkerContent></MapMarker>
      {vehicles.flatMap((v) => v.stops.map((s) => (
        <MapMarker key={s.orderId} longitude={s.lng} latitude={s.lat} onClick={() => onSelect(v.id)}>
          <MarkerContent>
            <button type="button" aria-label={`${v.name} stop ${s.seq}: ${s.code}${s.delivered ? ", delivered" : ""}`}
              className={cn("grid size-7 place-items-center rounded-full border-2 border-white font-display text-[13px]", s.delivered ? "bg-white text-black" : "bg-charcoal text-white", selectedId && v.id !== selectedId && "opacity-50")}>
              {s.seq}
            </button>
          </MarkerContent>
        </MapMarker>
      )))}
    </>
  );
}

/** All vehicles on one map. Vehicles differ by line pattern and number, never by hue. */
export function OpsMap({ graph, meta, vehicles, selectedId, onSelect, className }: { graph: GraphFile | null; meta: { kind: "grid" | "osm"; label: string; attribution: string | null; version: string; nodeCount: number; bounds: [[number, number], [number, number]] | null; depot: { lat: number; lng: number; label: string } }; vehicles: OpsVehicle[]; selectedId: string | null; onSelect: (id: string) => void; className?: string }) {
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(hasWebGL()), []);
  const padding = useMemo(() => ({ top: 56, bottom: 56, left: 40, right: 40 }), []);
  const fit = useMemo<[[number, number], [number, number]]>(() => {
    const pts = vehicles.flatMap((v) => [...v.path, ...v.stops.map((s) => [s.lng, s.lat] as [number, number])]);
    pts.push([meta.depot.lng, meta.depot.lat]);
    if (pts.length === 1 && meta.bounds) return meta.bounds;
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    return [[w, s], [e, n]];
  }, [vehicles, meta.depot, meta.bounds]);
  return (
    <div className={cn("relative overflow-hidden rounded-panel border border-graphite bg-canvas", meta.kind === "osm" && "map-mono", className)}>
      {gl ? (
        <Map blank={meta.kind === "grid"} theme="dark" className="size-full" attributionControl={false} dragRotate={false} pitchWithRotate={false} touchPitch={false} center={[meta.depot.lng, meta.depot.lat]} zoom={meta.kind === "grid" ? 10.8 : 12}>
          <AutoResize />
          {meta.kind === "osm" ? <OsmFit bounds={fit} padding={padding} /> : null}
          <OpsLayers graph={meta.kind === "grid" ? graph : null} depot={meta.depot} vehicles={vehicles} selectedId={selectedId} onSelect={onSelect} padding={padding} />
        </Map>
      ) : gl === false ? <p className="p-6 text-[14px] text-smoke">This device cannot draw the interactive map. Open Routes for the leg table.</p> : null}
      <span className="pointer-events-none absolute left-3 top-3 z-10 max-w-[70%] rounded-control border border-graphite bg-ash px-2 py-1 text-[12px] leading-4">{meta.label}</span>
      <ul className="absolute bottom-3 left-3 z-10 flex flex-wrap gap-x-3 gap-y-1 rounded-control border border-graphite bg-ash px-2 py-1 text-[12px] leading-4" aria-label="Line legend">
        {vehicles.map((v) => (
          <li key={v.id}>
            <button type="button" onClick={() => onSelect(v.id)} aria-pressed={selectedId === v.id} className={cn("flex items-center gap-2", selectedId === v.id ? "text-white" : "text-smoke hover:text-white")}>
              <svg width="28" height="6" aria-hidden><line x1="0" x2="28" y1="3" y2="3" stroke="#FFFFFF" strokeWidth="2.5" strokeDasharray={(DASH[v.index % DASH.length] ?? [1, 0]).map((d) => d * 4).join(" ")} /></svg>
              {v.name}
            </button>
          </li>
        ))}
        {vehicles.length === 0 ? <li className="text-smoke">No routes yet</li> : null}
      </ul>
      <span className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-control border border-graphite bg-ash px-2 py-1 font-mono text-[12px] leading-4 text-fog">{meta.kind === "grid" ? `${meta.nodeCount} nodes · ${meta.version}` : `${meta.attribution ?? "© OpenStreetMap contributors"} · © CARTO`}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ hero map (landing) */

const HERO_STOPS = ["r2c6", "r5c1", "r7c3"];
const HERO_LABELS = ["O2", "O5", "O4"];

function HeroLayers({ graph, onProgress }: { graph: GraphFile; onProgress: (p: { settled: number; phase: "search" | "route"; km: number }) => void }) {
  const pad = useMemo(() => {
    const w = typeof window === "undefined" ? 1280 : window.innerWidth;
    return w >= 1024 ? { top: 90, bottom: 110, left: Math.round(w * 0.5), right: 48 } : { top: 40, bottom: 120, left: 24, right: 24 };
  }, []);
  const { map, ready } = useGridBase(graph, pad);
  const reduced = usePrefersReducedMotion();
  const cb = useRef(onProgress);
  cb.current = onProgress;
  const nodes = useMemo(() => new globalThis.Map(graph.nodes.map((n) => [n.id, n])), [graph]);
  const run = useMemo(() => {
    const seq = [graph.depotNodeId, ...HERO_STOPS, graph.depotNodeId];
    const legs = seq.slice(1).map((to, i) => dijkstraRun(graph, seq[i]!, to)!);
    const steps: SearchStep[] = legs.flatMap((l) => l.steps);
    const path: Pt[] = [];
    legs.forEach((l) => l.path.forEach((id, i) => { if (!(i === 0 && path.length)) path.push([nodes.get(id)!.lng, nodes.get(id)!.lat]); }));
    return { steps, path, meters: legs.reduce((a, l) => a + l.distanceM, 0) };
  }, [graph, nodes]);

  useEffect(() => {
    if (!map || !ready) return;
    const add = (id: string) => { if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: fc([]) as never }); };
    ["h-explored", "h-settled", "h-frontier", "h-route", "h-head"].forEach(add);
    const layer = (l: Record<string, unknown>) => { if (!map.getLayer(l.id as string)) map.addLayer(l as never); };
    layer({ id: "h-explored", type: "line", source: "h-explored", paint: { "line-color": MAP_COLORS.explored, "line-width": 2, "line-opacity": 0.5 } });
    layer({ id: "h-settled", type: "circle", source: "h-settled", paint: { "circle-color": MAP_COLORS.explored, "circle-radius": 3.5 } });
    layer({ id: "h-frontier", type: "circle", source: "h-frontier", paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": 9, "circle-stroke-color": MAP_COLORS.route, "circle-stroke-width": 2 } });
    layer({ id: "h-under", type: "line", source: "h-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": MAP_COLORS.under, "line-width": 10 } });
    layer({ id: "h-line", type: "line", source: "h-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": MAP_COLORS.route, "line-width": 5 } });
    layer({ id: "h-head", type: "circle", source: "h-head", paint: { "circle-color": MAP_COLORS.route, "circle-radius": 6, "circle-stroke-color": MAP_COLORS.under, "circle-stroke-width": 2 } });

    const cum = [0];
    for (let i = 1; i < run.path.length; i++) {
      const a = run.path[i - 1]!, b = run.path[i]!;
      cum.push(cum[i - 1]! + Math.hypot((b[0] - a[0]) * 105, (b[1] - a[1]) * 111));
    }
    const total = cum[cum.length - 1]!;
    const slice = (f: number): Pt[] => {
      if (f <= 0) return [];
      if (f >= 1) return run.path;
      const target = total * f;
      let i = 1;
      while (i < cum.length - 1 && cum[i]! < target) i++;
      const t = (target - cum[i - 1]!) / Math.max(cum[i]! - cum[i - 1]!, 1e-9);
      const a = run.path[i - 1]!, b = run.path[i]!;
      return [...run.path.slice(0, i), [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]];
    };
    const draw = (settled: number, progress: number) => {
      const seen = run.steps.slice(0, settled);
      const uniq = new Set<string>();
      const pts: unknown[] = [], edges: unknown[] = [];
      for (const s of seen) {
        const n = nodes.get(s.nodeId)!;
        if (!uniq.has(s.nodeId)) { uniq.add(s.nodeId); pts.push(point([n.lng, n.lat])); }
        if (s.via) { const v = nodes.get(s.via)!; edges.push(line([[v.lng, v.lat], [n.lng, n.lat]])); }
      }
      setData(map, "h-explored", edges); setData(map, "h-settled", pts);
      const last = seen[seen.length - 1];
      setData(map, "h-frontier", last && progress === 0 ? [point([nodes.get(last.nodeId)!.lng, nodes.get(last.nodeId)!.lat])] : []);
      const part = slice(progress);
      setData(map, "h-route", part.length > 1 ? [line(part)] : []);
      setData(map, "h-head", part.length > 1 && progress < 1 ? [point(part[part.length - 1]!)] : []);
      cb.current({ settled: uniq.size, phase: progress > 0 ? "route" : "search", km: (run.meters * progress) / 1000 });
    };

    if (reduced) { draw(run.steps.length, 1); return; }
    const SEARCH = Math.min(3600, run.steps.length * 22), DRAW = 3200, HOLD = 2600;
    let raf = 0, start = performance.now(), running = true;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const t = now - start;
      if (t < SEARCH) draw(Math.floor((t / SEARCH) * run.steps.length), 0);
      else if (t < SEARCH + DRAW) draw(run.steps.length, (t - SEARCH) / DRAW);
      else if (t < SEARCH + DRAW + HOLD) draw(run.steps.length, 1);
      else start = now;
    };
    const go = () => { if (!running || document.hidden) return; cancelAnimationFrame(raf); start = performance.now(); raf = requestAnimationFrame(frame); };
    const vis = () => (document.hidden ? cancelAnimationFrame(raf) : go());
    document.addEventListener("visibilitychange", vis);
    go();
    return () => { running = false; cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", vis); };
  }, [map, ready, run, nodes, reduced]);

  return (
    <>
      <MapMarker longitude={73.04} latitude={19.04}><MarkerContent><div className="grid size-7 place-items-center bg-white font-display text-[14px] text-black" aria-label="Depot">D</div></MarkerContent></MapMarker>
      {HERO_STOPS.map((id, i) => (
        <MapMarker key={id} longitude={nodes.get(id)!.lng} latitude={nodes.get(id)!.lat}>
          <MarkerContent><div className="grid size-8 place-items-center rounded-full border-2 border-white bg-charcoal font-mono text-[11px] font-medium text-white" aria-label={`Stop ${HERO_LABELS[i]}`}>{HERO_LABELS[i]}</div></MarkerContent>
        </MapMarker>
      ))}
    </>
  );
}

/** Landing hero map: the real grid and a looping real Dijkstra search for Van A's sample route. */
export function HeroMap({ graph, onProgress, className }: { graph: GraphFile; onProgress: (p: { settled: number; phase: "search" | "route"; km: number }) => void; className?: string }) {
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(hasWebGL()), []);
  return (
    <div className={cn("relative overflow-hidden bg-canvas", className)} role="img" aria-label="Animated search across a simulated road grid, finding a three-stop route from the depot">
      {gl ? (
        <Map blank theme="dark" className="size-full" attributionControl={false} dragPan={false} dragRotate={false} scrollZoom={false} doubleClickZoom={false} touchZoomRotate={false} keyboard={false} center={[73.04, 19.04]} zoom={10.8}>
          <HeroLayers graph={graph} onProgress={onProgress} />
        </Map>
      ) : null}
    </div>
  );
}
