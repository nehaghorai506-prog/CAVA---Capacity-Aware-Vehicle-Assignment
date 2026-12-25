"use client";

import { useEffect, useState } from "react";
import { get } from "@/lib/api";
import type { GraphFile, RouteData, TraceData } from "@/lib/types";
import { AlertBanner, Skeleton } from "./status";
import { LegTable, RoutePlayer } from "./route-player";

const graphCache = new Map<string, Promise<GraphFile>>();
/** Static grid file shipped with the web build. Real-road graphs stay on the server; the browser only gets route geometry. */
export const loadGraphFile = (version = "demo-grid-v1") => {
  let p = graphCache.get(version);
  if (!p) {
    p = fetch(`/maps/${version}.json`).then((r) => { if (!r.ok) throw new Error("Grid file missing"); return r.json() as Promise<GraphFile>; });
    p.catch(() => graphCache.delete(version));
    graphCache.set(version, p);
  }
  return p;
};

/** Route, trace and (for the simulated grid) the grid for one vehicle on one plan, with the animated player and the leg table. */
export function RouteView({ planId, vehicleId, vehicleName, refreshKey }: { planId: string; vehicleId: string; vehicleName: string; refreshKey?: string }) {
  const [state, setState] = useState<{ route: RouteData; trace: TraceData; graph: GraphFile | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setState(null); setError(null);
    (async () => {
      const [r, t] = await Promise.all([get<RouteData>(`/plans/${planId}/vehicles/${vehicleId}/route`), get<TraceData>(`/plans/${planId}/vehicles/${vehicleId}/trace`)]);
      const graph = r.data.kind === "grid" ? await loadGraphFile(r.data.graphVersion) : null;
      if (live) setState({ route: r.data, trace: t.data, graph });
    })().catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [planId, vehicleId, refreshKey]);

  if (error) return <AlertBanner severity="danger">{error}</AlertBanner>;
  if (!state) return <Skeleton className="h-96" />;
  if (state.route.stops.length === 0) return <AlertBanner severity="info">{vehicleName} has no undelivered stops on this plan, so there is no route to show.</AlertBanner>;
  return (
    <div className="flex flex-col gap-4">
      <RoutePlayer route={state.route} trace={state.trace} graph={state.graph} vehicleName={vehicleName} />
      <LegTable route={state.route} />
    </div>
  );
}
