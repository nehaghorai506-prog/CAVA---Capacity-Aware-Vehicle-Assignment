import { AppError } from "@cava/shared";
import type { Actor, Ctx } from "../context";
import { shortestLeg, type Leg } from "../algorithms/dijkstra";
import { pathCoordinates, snap, type Graph } from "../algorithms/graph";

const TRACE_CAP = 500;

interface Stop { order_id: string; order_code: string; stop_sequence: number; lat: number; lng: number }

async function resolve(ctx: Ctx, actor: Actor, planId: string, vehicleId: string) {
  if (!ctx.graph) throw new AppError("ROUTING_UNAVAILABLE", "Routing data is unavailable right now.");
  const plan = (await ctx.db.query<{ id: string; status: string }>(`SELECT id, status FROM plans WHERE id = $1`, [planId])).rows[0];
  if (!plan) throw new AppError("NOT_FOUND", "Plan not found.");
  if (actor.role === "driver") {
    if (plan.status !== "confirmed" || actor.vehicle?.id !== vehicleId) throw new AppError("NOT_FOUND", "Plan not found.");
  }
  const load = (await ctx.db.query(`SELECT 1 FROM plan_vehicle_loads WHERE plan_id = $1 AND vehicle_id = $2`, [planId, vehicleId])).rowCount;
  if (!load) throw new AppError("NOT_FOUND", "Vehicle is not part of this plan.");
  const stops = (await ctx.db.query<Stop>(
    `SELECT ps.order_id, o.order_code, ps.stop_sequence, o.lat, o.lng FROM plan_stops ps JOIN orders o ON o.id = ps.order_id
      WHERE ps.plan_id = $1 AND ps.vehicle_id = $2 AND o.status <> 'delivered' ORDER BY ps.stop_sequence`, [planId, vehicleId])).rows;
  return { graph: ctx.graph, stops };
}

const coords = (g: Graph, nodeIds: string[]) => pathCoordinates(g, nodeIds);
const meta = (g: Graph) => ({ graphVersion: g.version, kind: g.kind, simulated: g.simulated, label: g.label, attribution: g.attribution ?? null, bounds: g.bounds ?? null, nodeCount: g.nodes.length });

interface Built { legs: Leg[]; stopsOut: unknown[]; returnLeg: Leg | null; unreachable: { orderId: string; orderCode: string; reason: string }[]; totalM: number; totalS: number; points: { stop: Stop; node: string }[] }

function build(g: Graph, stops: Stop[]): Built {
  const points: { stop: Stop; node: string }[] = [];
  const unreachable: Built["unreachable"] = [];
  for (const s of stops) {
    const sn = snap(g, s.lat, s.lng);
    if (!sn) unreachable.push({ orderId: s.order_id, orderCode: s.order_code, reason: `No road within ${g.snapLimitM} m.` });
    else points.push({ stop: s, node: sn.nodeId });
  }
  const legs: Leg[] = [];
  const stopsOut: unknown[] = [];
  let prev = g.depotNodeId;
  for (const p of points) {
    const leg = shortestLeg(g, prev, p.node);
    if (!leg) { unreachable.push({ orderId: p.stop.order_id, orderCode: p.stop.order_code, reason: "No path on the road grid." }); continue; }
    legs.push(leg);
    const n = g.byId.get(p.node)!;
    stopsOut.push({
      orderId: p.stop.order_id, orderCode: p.stop.order_code, stopSequence: p.stop.stop_sequence, nodeId: p.node, lat: n.lat, lng: n.lng,
      distanceFromPrevM: leg.distanceM, durationFromPrevS: leg.durationS, path: coords(g, leg.nodeIds),
    });
    prev = p.node;
  }
  const returnLeg = legs.length ? shortestLeg(g, prev, g.depotNodeId) : null;
  const all = returnLeg ? [...legs, returnLeg] : legs;
  return { legs, stopsOut, returnLeg, unreachable, totalM: all.reduce((a, l) => a + l.distanceM, 0), totalS: all.reduce((a, l) => a + l.durationS, 0), points };
}

const depotDto = (g: Graph) => { const n = g.byId.get(g.depotNodeId)!; return { nodeId: n.id, lat: n.lat, lng: n.lng, label: g.depotLabel }; };

export async function routeFor(ctx: Ctx, actor: Actor, planId: string, vehicleId: string) {
  const { graph, stops } = await resolve(ctx, actor, planId, vehicleId);
  const b = build(graph, stops);
  return {
    planId, vehicleId, ...meta(graph), distanceBasis: "graph",
    routeStatus: b.unreachable.length ? "partial" : "complete", depot: depotDto(graph), stops: b.stopsOut,
    returnLeg: b.returnLeg ? { distanceM: b.returnLeg.distanceM, durationS: b.returnLeg.durationS, path: coords(graph, b.returnLeg.nodeIds) } : null,
    totalDistanceM: b.totalM, estimatedDurationS: b.totalS, estimatedSpeedKph: graph.speedKph ?? Math.round(graph.meanKph), unreachable: b.unreachable,
  };
}

/** Per-leg exploration traces (OQ-54 decision: one Dijkstra search per leg, played in order). */
export async function traceFor(ctx: Ctx, actor: Actor, planId: string, vehicleId: string) {
  const { graph, stops } = await resolve(ctx, actor, planId, vehicleId);
  const b = build(graph, stops);
  const all = b.returnLeg ? [...b.legs, b.returnLeg] : b.legs;
  // Every leg gets a fair share of the 500-entry cap. When a leg's search is longer than its share,
  // keep an even sample in settle order (always the first and the target) so each leg still shows its spread.
  const share = Math.max(2, Math.floor(TRACE_CAP / Math.max(all.length, 1)));
  let truncated = false;
  const legs = all.map((l, i) => {
    let picked = l.settled;
    if (picked.length > share) {
      truncated = true;
      const step = (picked.length - 1) / (share - 1);
      picked = Array.from({ length: share }, (_, k) => l.settled[Math.round(k * step)]!);
    }
    return {
      legIndex: i, fromNodeId: l.fromNodeId, toNodeId: l.toNodeId, distanceM: l.distanceM, durationS: l.durationS, nodeIds: l.nodeIds,
      coordinates: coords(graph, l.nodeIds), settledTotal: l.settled.length,
      trace: picked.map((s) => { const n = graph.byId.get(s.nodeId)!; return { ...s, lat: n.lat, lng: n.lng }; }),
    };
  });
  return {
    data: { ...meta(graph), legs, traceTruncated: truncated, unreachable: b.unreachable },
    meta: { settledCount: legs.reduce((a, l) => a + l.settledTotal, 0), sampledCount: legs.reduce((a, l) => a + l.trace.length, 0), totalNodes: graph.nodes.length, nodeCount: graph.nodes.length },
  };
}
