import { createHash, randomInt } from "node:crypto";
import { AppError, EVENT_TYPES, PLAN_LIMITS, type UnassignedReason } from "@cava/shared";
import type { Actor, Ctx } from "../context";
import { withTx, type Tx } from "../db/pool";
import { distanceMatrix, shortestLeg } from "../algorithms/dijkstra";
import { snap, type Graph } from "../algorithms/graph";
import { durationS } from "../algorithms/geo";
import { planRoutes, PlanLimitError, type PlanInput } from "../algorithms/planner";
import { audit } from "../services/audit";
import { hhmm, lockDate, type Q } from "./common";
import { driverStopsFor } from "./driver";

/* ------------------------------------------------------------------ fingerprint */

export async function computeFingerprint(q: Q, serviceDate: string): Promise<string> {
  const orders = (await q.query(
    `SELECT id, version, status, service_date::text AS d, weight_kg, lat, lng FROM orders WHERE service_date = $1 AND status <> 'delivered' ORDER BY id`, [serviceDate])).rows;
  const vehicles = (await q.query(
    `SELECT id, version, capacity_kg, status, driver_user_id FROM vehicles WHERE status = 'available' ORDER BY id`)).rows;
  const confirmed = (await q.query<{ id: string }>(`SELECT id FROM plans WHERE service_date = $1 AND status = 'confirmed'`, [serviceDate])).rows[0]?.id ?? null;
  const payload = JSON.stringify({
    o: orders.map((r) => [r.id, r.version, r.status, r.d, r.weight_kg, r.lat, r.lng]),
    v: vehicles.map((r) => [r.id, r.version, r.capacity_kg, r.status, r.driver_user_id]),
    c: confirmed,
  });
  return createHash("sha256").update(payload).digest("hex");
}

/* ------------------------------------------------------------------ DTO */

interface PlanRow {
  id: string; service_date: string; version_no: number; status: string; parent_plan_id: string | null; trigger_type: string; seed: number;
  distance_basis: string; graph_version: string | null; input_fingerprint: string; draft_version: number; served_count: number; unassigned_count: number;
  total_distance_m: number; baseline_distance_m: number | null; baseline_served_count: number | null; baseline_vehicles_used: number | null;
  vehicles_used: number | null; fitness: number | null; stopped_by: string | null; duration_ms: number | null; created_at: Date;
  confirmed_at: Date | null;
}

const fmt = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export async function loadPlan(q: Q, planId: string, opts: { withStale?: boolean; graphVersion?: string } = {}) {
  const p = (await q.query<PlanRow>(`SELECT * FROM plans WHERE id = $1`, [planId])).rows[0];
  if (!p) return null;
  const loads = (await q.query<{ vehicle_id: string; name: string; v_status: string; capacity_kg: number; load_kg: number; stop_count: number; route_distance_m: number | null; route_duration_s: number | null; driver_user_id: string | null }>(
    `SELECT l.vehicle_id, v.name, v.status AS v_status, l.capacity_kg_snapshot AS capacity_kg, l.load_kg, l.stop_count, l.route_distance_m, l.route_duration_s, v.driver_user_id
       FROM plan_vehicle_loads l JOIN vehicles v ON v.id = l.vehicle_id WHERE l.plan_id = $1 ORDER BY v.name`, [planId])).rows;
  const stops = (await q.query<{ vehicle_id: string; order_id: string; stop_sequence: number; leg_distance_m: number | null; leg_duration_s: number | null; order_code: string; weight_kg: number; customer_name: string; address_text: string; status: string; delivered_at: Date | null; window_start: string | null; window_end: string | null; lat: number; lng: number }>(
    `SELECT ps.vehicle_id, ps.order_id, ps.stop_sequence, ps.leg_distance_m, ps.leg_duration_s, o.order_code, o.weight_kg, o.customer_name, o.address_text, o.status, o.delivered_at, o.window_start, o.window_end, o.lat, o.lng
       FROM plan_stops ps JOIN orders o ON o.id = ps.order_id WHERE ps.plan_id = $1 ORDER BY ps.vehicle_id, ps.stop_sequence`, [planId])).rows;
  const un = (await q.query<{ order_id: string; order_code: string; weight_kg: number; reason_code: UnassignedReason; detail: string; customer_name: string; address_text: string }>(
    `SELECT u.order_id, o.order_code, o.weight_kg, u.reason_code, u.detail, o.customer_name, o.address_text FROM plan_unassigned u JOIN orders o ON o.id = u.order_id WHERE u.plan_id = $1 ORDER BY o.order_code`, [planId])).rows;

  const vehicles = loads.map((l) => {
    let clock = 9 * 60;
    let k = 0;
    const own = stops.filter((s) => s.vehicle_id === l.vehicle_id);
    const dto = own.map((s) => {
      let eta: string | null = null;
      let warning: string | null = null;
      if (s.status !== "delivered") {
        clock += Math.round((s.leg_duration_s ?? 0) / 60);
        eta = fmt(clock + 5 * k);
        k++;
        const end = hhmm(s.window_end);
        if (end && eta > end) warning = `Estimated arrival ${eta} is after the ${end} window end.`;
      }
      return {
        orderId: s.order_id, orderCode: s.order_code, stopSequence: s.stop_sequence, weightKg: s.weight_kg, customerName: s.customer_name,
        addressText: s.address_text, status: s.status, deliveredAt: s.delivered_at ? s.delivered_at.toISOString() : null,
        legDistanceM: s.leg_distance_m, legDurationS: s.leg_duration_s, windowStart: hhmm(s.window_start), windowEnd: hhmm(s.window_end),
        estimatedArrival: eta, windowWarning: warning, lat: s.lat, lng: s.lng,
      };
    });
    return {
      vehicleId: l.vehicle_id, name: l.name, status: l.v_status, capacityKg: l.capacity_kg, loadKg: l.load_kg, freeKg: l.capacity_kg - l.load_kg,
      stopCount: l.stop_count, routeDistanceM: l.route_distance_m, routeDurationS: l.route_duration_s, stops: dto,
    };
  });

  let stale = false;
  if (opts.withStale && p.status === "draft") stale = (await computeFingerprint(q, p.service_date)) !== p.input_fingerprint || (!!opts.graphVersion && !!p.graph_version && p.graph_version !== opts.graphVersion);

  return {
    planId: p.id, serviceDate: p.service_date, version: p.draft_version, versionNo: p.version_no, status: p.status, triggerType: p.trigger_type, seed: p.seed,
    distanceBasis: p.distance_basis, graphVersion: p.graph_version, stoppedBy: p.stopped_by, durationMs: p.duration_ms, servedCount: p.served_count,
    unassignedCount: p.unassigned_count, totalDistanceM: p.total_distance_m, parentPlanId: p.parent_plan_id, createdAt: p.created_at.toISOString(),
    confirmedAt: p.confirmed_at ? p.confirmed_at.toISOString() : null, stale, vehicles,
    unassigned: un.map((u) => ({ orderId: u.order_id, orderCode: u.order_code, weightKg: u.weight_kg, customerName: u.customer_name, addressText: u.address_text, reasonCode: u.reason_code, detail: u.detail })),
    comparison: p.baseline_distance_m === null ? null : {
      greedy: { servedCount: p.baseline_served_count, unassignedCount: p.served_count + p.unassigned_count - (p.baseline_served_count ?? 0), totalDistanceM: p.baseline_distance_m, vehiclesUsed: p.baseline_vehicles_used },
      ga: { servedCount: p.served_count, unassignedCount: p.unassigned_count, totalDistanceM: p.total_distance_m, vehiclesUsed: p.vehicles_used },
    },
  };
}
export type PlanDto = NonNullable<Awaited<ReturnType<typeof loadPlan>>>;

/* ------------------------------------------------------------------ helpers */

function requireGraph(ctx: Ctx): Graph {
  if (!ctx.graph) throw new AppError("ROUTING_UNAVAILABLE", "Routing data is unavailable, so plans cannot be suggested right now.");
  return ctx.graph;
}

function nodeFor(graph: Graph, lat: number, lng: number): string | null {
  return snap(graph, lat, lng)?.nodeId ?? null;
}

/** Leg distances for an ordered node list: depot -> n1 -> ... -> nk -> depot. */
function trip(graph: Graph, nodes: string[]): { legs: { distanceM: number; durationS: number }[]; totalM: number; totalS: number } {
  const seq = [graph.depotNodeId, ...nodes, graph.depotNodeId];
  const legs: { distanceM: number; durationS: number }[] = [];
  for (let i = 1; i < seq.length; i++) {
    const l = shortestLeg(graph, seq[i - 1]!, seq[i]!);
    legs.push(l ? { distanceM: l.distanceM, durationS: l.durationS } : { distanceM: 0, durationS: 0 });
  }
  const used = nodes.length ? legs : [];
  return { legs: used, totalM: used.reduce((a, l) => a + l.distanceM, 0), totalS: used.reduce((a, l) => a + l.durationS, 0) };
}

async function abandonOpenDrafts(tx: Tx, serviceDate: string): Promise<string[]> {
  const r = await tx.query<{ id: string }>(`UPDATE plans SET status = 'abandoned', abandoned_at = now() WHERE service_date = $1 AND status = 'draft' RETURNING id`, [serviceDate]);
  const ids = r.rows.map((x) => x.id);
  if (ids.length) {
    await tx.query(`DELETE FROM plan_stops WHERE plan_id = ANY($1)`, [ids]);
    await tx.query(`DELETE FROM plan_unassigned WHERE plan_id = ANY($1)`, [ids]);
    await tx.query(`DELETE FROM plan_vehicle_loads WHERE plan_id = ANY($1)`, [ids]);
  }
  return ids;
}

/* ------------------------------------------------------------------ suggest */

interface VRow { id: string; name: string; capacity_kg: number }
interface ORow { id: string; order_code: string; weight_kg: number; lat: number; lng: number; status: string; assigned_vehicle_id: string | null; delivered_at: Date | null }

export async function suggestPlan(ctx: Ctx, actor: Actor, input: { serviceDate: string; seed?: number }, requestId: string) {
  const graph = requireGraph(ctx);
  const seed = input.seed ?? randomInt(0, 2 ** 31);
  const started = new Date();
  const planId = await withTx(ctx.db, async (tx) => {
    await lockDate(tx, input.serviceDate);
    const confirmed = (await tx.query<{ id: string }>(`SELECT id FROM plans WHERE service_date = $1 AND status = 'confirmed'`, [input.serviceDate])).rows[0]?.id ?? null;
    const vehicles = (await tx.query<VRow>(`SELECT id, name, capacity_kg FROM vehicles WHERE status = 'available' ORDER BY name, id`)).rows;
    const pending = (await tx.query<ORow>(`SELECT id, order_code, weight_kg, lat, lng, status, assigned_vehicle_id, delivered_at FROM orders WHERE service_date = $1 AND status = 'pending' ORDER BY order_code`, [input.serviceDate])).rows;
    const kept = confirmed
      ? (await tx.query<ORow>(
          `SELECT o.id, o.order_code, o.weight_kg, o.lat, o.lng, o.status, o.assigned_vehicle_id, o.delivered_at FROM orders o
             JOIN vehicles v ON v.id = o.assigned_vehicle_id AND v.status = 'available'
            WHERE o.assigned_plan_id = $1 AND o.status = 'assigned' ORDER BY o.order_code`, [confirmed])).rows
      : [];
    const delivered = confirmed
      ? (await tx.query<ORow>(`SELECT id, order_code, weight_kg, lat, lng, status, assigned_vehicle_id, delivered_at FROM orders WHERE assigned_plan_id = $1 AND status = 'delivered' ORDER BY delivered_at, order_code`, [confirmed])).rows
      : [];
    const toPlan = [...pending.map((o) => ({ ...o, prev: null as string | null })), ...kept.map((o) => ({ ...o, prev: o.assigned_vehicle_id }))];

    if (toPlan.length > PLAN_LIMITS.maxOrders || vehicles.length > PLAN_LIMITS.maxVehicles)
      throw new AppError("PLAN_LIMIT_EXCEEDED", `A planning run takes at most ${PLAN_LIMITS.maxOrders} orders and ${PLAN_LIMITS.maxVehicles} vehicles.`, { orders: toPlan.length, vehicles: vehicles.length });
    if (!vehicles.length) throw new AppError("NO_ELIGIBLE_VEHICLES", "No vehicle is available to plan with.");
    if (!toPlan.length) throw new AppError("NO_ORDERS_TO_PLAN", "There are no undelivered orders to plan for this date.");

    // snap + matrix over reachable orders
    const nodeOf = toPlan.map((o) => nodeFor(graph, o.lat, o.lng));
    const unreachable: number[] = [];
    const reach: number[] = [];
    const full = distanceMatrix(graph, [graph.depotNodeId, ...nodeOf.map((n) => n ?? graph.depotNodeId)]);
    toPlan.forEach((_, i) => {
      if (nodeOf[i] === null || full[0]![i + 1] === null) unreachable.push(i); else reach.push(i);
    });
    const D = [0, ...reach.map((i) => i + 1)].map((a) => [0, ...reach.map((i) => i + 1)].map((b) => full[a]![b] as number));
    const committed = new Map<string, number>();
    for (const d of delivered) committed.set(d.assigned_vehicle_id!, (committed.get(d.assigned_vehicle_id!) ?? 0) + d.weight_kg);
    const pin: PlanInput = {
      vehicles: vehicles.map((v) => ({ id: v.id, name: v.name, capacityKg: v.capacity_kg, committedKg: committed.get(v.id) ?? 0 })),
      orders: reach.map((i) => ({ id: toPlan[i]!.id, code: toPlan[i]!.order_code, weightKg: toPlan[i]!.weight_kg, prevVehicleId: toPlan[i]!.prev })),
      D, seed,
    };
    let res;
    try { res = planRoutes(pin); }
    catch (e) { if (e instanceof PlanLimitError) throw new AppError("PLAN_LIMIT_EXCEEDED", "Too many orders or vehicles for one planning run."); throw e; }
    // A committed load must never push a vehicle past capacity even before planning.
    for (const v of pin.vehicles) if (v.committedKg > v.capacityKg) throw new AppError("CAPACITY_EXCEEDED", `${v.name} is already over capacity.`);

    await abandonOpenDrafts(tx, input.serviceDate);
    const versionNo = (await tx.query<{ n: number }>(`SELECT COALESCE(MAX(version_no),0)::int + 1 AS n FROM plans WHERE service_date = $1`, [input.serviceDate])).rows[0]!.n;
    const fingerprint = await computeFingerprint(tx, input.serviceDate);
    const plan = (await tx.query<{ id: string }>(
      `INSERT INTO plans (service_date, version_no, status, parent_plan_id, trigger_type, algorithm, seed, distance_basis, graph_version, input_fingerprint,
         served_count, unassigned_count, total_distance_m, baseline_distance_m, baseline_served_count, baseline_vehicles_used, vehicles_used, fitness, stopped_by, duration_ms, created_by)
       VALUES ($1,$2,'draft',$3,$4,'ga_v1',$5,'graph',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [input.serviceDate, versionNo, confirmed, confirmed ? "replan" : "initial", seed, graph.version, fingerprint,
        res.servedCount, res.unassignedCount + unreachable.length, res.totalDistanceM, res.baseline.totalDistanceM, res.baseline.servedCount, res.baseline.vehiclesUsed,
        res.vehiclesUsed, res.fitness, res.stoppedBy, res.durationMs, actor.id])).rows[0]!.id;

    // Loads and stops: every eligible vehicle, plus any vehicle that already delivered orders on the active plan.
    const loadVehicles = new Map<string, { name: string; capacity: number }>(vehicles.map((v) => [v.id, { name: v.name, capacity: v.capacity_kg }]));
    for (const d of delivered) if (!loadVehicles.has(d.assigned_vehicle_id!)) {
      const v = (await tx.query<VRow>(`SELECT id, name, capacity_kg FROM vehicles WHERE id = $1`, [d.assigned_vehicle_id])).rows[0]!;
      loadVehicles.set(v.id, { name: v.name, capacity: v.capacity_kg });
    }
    const planned = new Map<string, number[]>(); // vehicleId -> indices into toPlan
    res.vehicles.forEach((rv) => planned.set(vehicles[rv.vehicleIndex]!.id, rv.orderIndices.map((k) => reach[k]!)));
    for (const [vid, meta] of loadVehicles) {
      const own = delivered.filter((d) => d.assigned_vehicle_id === vid);
      const idxs = planned.get(vid) ?? [];
      const nodes = idxs.map((i) => nodeOf[i]!);
      const t = trip(graph, nodes);
      let seq = 1;
      for (const d of own) await tx.query(`INSERT INTO plan_stops (plan_id, vehicle_id, order_id, stop_sequence) VALUES ($1,$2,$3,$4)`, [plan, vid, d.id, seq++]);
      for (let k = 0; k < idxs.length; k++)
        await tx.query(`INSERT INTO plan_stops (plan_id, vehicle_id, order_id, stop_sequence, leg_distance_m, leg_duration_s) VALUES ($1,$2,$3,$4,$5,$6)`,
          [plan, vid, toPlan[idxs[k]!]!.id, seq++, t.legs[k]!.distanceM, t.legs[k]!.durationS]);
      const loadKg = own.reduce((a, d) => a + d.weight_kg, 0) + idxs.reduce((a, i) => a + toPlan[i]!.weight_kg, 0);
      await tx.query(
        `INSERT INTO plan_vehicle_loads (plan_id, vehicle_id, load_kg, capacity_kg_snapshot, stop_count, route_distance_m, route_duration_s) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [plan, vid, loadKg, meta.capacity, own.length + idxs.length, t.totalM, t.totalS]);
    }
    for (const u of res.unassigned) {
      const o = toPlan[reach[u.orderIndex]!]!;
      await tx.query(`INSERT INTO plan_unassigned (plan_id, order_id, reason_code, detail) VALUES ($1,$2,$3,$4)`, [plan, o.id, u.reasonCode, u.detail]);
    }
    for (const i of unreachable) {
      const o = toPlan[i]!;
      await tx.query(`INSERT INTO plan_unassigned (plan_id, order_id, reason_code, detail) VALUES ($1,$2,'ROUTE_UNREACHABLE',$3)`, [plan, o.id, `${o.order_code} is not within ${graph.snapLimitM} m of the road network.`]);
    }
    await tx.query(`INSERT INTO planning_jobs (service_date, requested_by, status, plan_id, started_at, finished_at, duration_ms, detail) VALUES ($1,$2,'succeeded',$3,$4,now(),$5,$6)`,
      [input.serviceDate, actor.id, plan, started, res.durationMs, JSON.stringify({ seed, stoppedBy: res.stoppedBy, generations: res.generationsRun })]);
    await audit(tx, { actorId: actor.id, action: "plan.suggested", entityType: "plan", entityId: plan, serviceDate: input.serviceDate, requestId, metadata: { seed, served: res.servedCount, unassigned: res.unassignedCount, stoppedBy: res.stoppedBy } });
    return plan;
  });
  const dto = (await loadPlan(ctx.db, planId))!;
  ctx.hub.toWorkspace(EVENT_TYPES.planDraftUpdated, dto.serviceDate, { planId, serviceDate: dto.serviceDate, status: dto.status, version: dto.version, servedCount: dto.servedCount, unassignedCount: dto.unassignedCount, changedBy: actor.id });
  return dto;
}

/* ------------------------------------------------------------------ move */

export async function movePlan(
  ctx: Ctx, actor: Actor, planId: string,
  input: { orderId: string; toVehicleId: string | null; toIndex?: number; version: number }, requestId: string,
) {
  const graph = requireGraph(ctx);
  const date = await withTx(ctx.db, async (tx) => {
    const found = (await tx.query<{ service_date: string }>(`SELECT service_date FROM plans WHERE id = $1`, [planId])).rows[0];
    if (!found) throw new AppError("NOT_FOUND", "Plan not found.");
    await lockDate(tx, found.service_date);
    const p = (await tx.query<PlanRow>(`SELECT * FROM plans WHERE id = $1 FOR UPDATE`, [planId])).rows[0]!;
    if (p.status !== "draft") throw new AppError("DRAFT_NOT_OPEN", "This plan is not an open draft.");
    if (p.draft_version !== input.version) throw new AppError("VERSION_CONFLICT", "This draft was changed by someone else. Reload and try again.");
    if ((await computeFingerprint(tx, p.service_date)) !== p.input_fingerprint || (p.graph_version && p.graph_version !== graph.version)) throw new AppError("PLAN_STALE", "Orders, vehicles or the road data changed since this draft was made. Suggest a new plan.");

    const o = (await tx.query<{ id: string; order_code: string; weight_kg: number; status: string; lat: number; lng: number }>(`SELECT id, order_code, weight_kg, status, lat, lng FROM orders WHERE id = $1`, [input.orderId])).rows[0];
    if (!o) throw new AppError("NOT_FOUND", "Order not found.");
    if (o.status === "delivered") throw new AppError("ORDER_NOT_MOVABLE", "Delivered orders cannot be moved.");
    const cur = (await tx.query<{ vehicle_id: string }>(`SELECT vehicle_id FROM plan_stops WHERE plan_id = $1 AND order_id = $2`, [planId, o.id])).rows[0];
    const wasUn = (await tx.query(`SELECT 1 FROM plan_unassigned WHERE plan_id = $1 AND order_id = $2`, [planId, o.id])).rowCount === 1;
    if (!cur && !wasUn) throw new AppError("ORDER_NOT_MOVABLE", "This order is not part of the draft.");

    const loads = new Map((await tx.query<{ vehicle_id: string; name: string; status: string; cap: number; load: number }>(
      `SELECT l.vehicle_id, v.name, v.status, l.capacity_kg_snapshot AS cap, l.load_kg AS load FROM plan_vehicle_loads l JOIN vehicles v ON v.id = l.vehicle_id WHERE l.plan_id = $1`, [planId])).rows.map((r) => [r.vehicle_id, r]));
    const target = input.toVehicleId ? loads.get(input.toVehicleId) : null;
    if (input.toVehicleId) {
      if (!target) throw new AppError("NOT_FOUND", "Vehicle not found in this draft.");
      if (target.status !== "available") throw new AppError("VEHICLE_NOT_AVAILABLE", `${target.name} is not available.`);
      if (cur?.vehicle_id !== input.toVehicleId) {
        const projected = target.load + o.weight_kg;
        if (projected > target.cap)
          throw new AppError("CAPACITY_EXCEEDED", `${target.name} would carry ${projected} kg. Its limit is ${target.cap} kg. Remove ${projected - target.cap} kg.`, {
            vehicleId: input.toVehicleId, vehicleName: target.name, capacityKg: target.cap, currentLoadKg: target.load, orderWeightKg: o.weight_kg, projectedLoadKg: projected, excessKg: projected - target.cap,
          });
      }
    }

    // rebuild affected vehicle sequences
    const affected = new Set<string>();
    if (cur) affected.add(cur.vehicle_id);
    if (input.toVehicleId) affected.add(input.toVehicleId);
    for (const vid of affected) {
      const rows = (await tx.query<{ order_id: string; status: string; weight_kg: number; lat: number; lng: number }>(
        `SELECT ps.order_id, o.status, o.weight_kg, o.lat, o.lng FROM plan_stops ps JOIN orders o ON o.id = ps.order_id WHERE ps.plan_id = $1 AND ps.vehicle_id = $2 ORDER BY ps.stop_sequence`, [planId, vid])).rows;
      let list = rows.filter((r) => r.order_id !== o.id);
      if (vid === input.toVehicleId) {
        const fixed = list.filter((r) => r.status === "delivered").length;
        const at = Math.min(Math.max(input.toIndex ?? list.length, fixed), list.length);
        list = [...list.slice(0, at), { order_id: o.id, status: o.status, weight_kg: o.weight_kg, lat: o.lat, lng: o.lng }, ...list.slice(at)];
      }
      await tx.query(`DELETE FROM plan_stops WHERE plan_id = $1 AND vehicle_id = $2`, [planId, vid]);
      const undelivered = list.filter((r) => r.status !== "delivered");
      const t = trip(graph, undelivered.map((r) => nodeFor(graph, r.lat, r.lng) ?? graph.depotNodeId));
      let seq = 1, k = 0;
      for (const r of list) {
        if (r.status === "delivered") await tx.query(`INSERT INTO plan_stops (plan_id, vehicle_id, order_id, stop_sequence) VALUES ($1,$2,$3,$4)`, [planId, vid, r.order_id, seq++]);
        else { const leg = t.legs[k++]!; await tx.query(`INSERT INTO plan_stops (plan_id, vehicle_id, order_id, stop_sequence, leg_distance_m, leg_duration_s) VALUES ($1,$2,$3,$4,$5,$6)`, [planId, vid, r.order_id, seq++, leg.distanceM, leg.durationS]); }
      }
      await tx.query(`UPDATE plan_vehicle_loads SET load_kg = $3, stop_count = $4, route_distance_m = $5, route_duration_s = $6 WHERE plan_id = $1 AND vehicle_id = $2`,
        [planId, vid, list.reduce((a, r) => a + r.weight_kg, 0), list.length, t.totalM, t.totalS]);
    }
    if (wasUn && input.toVehicleId) await tx.query(`DELETE FROM plan_unassigned WHERE plan_id = $1 AND order_id = $2`, [planId, o.id]);
    if (!input.toVehicleId && cur) {
      await tx.query(`INSERT INTO plan_unassigned (plan_id, order_id, reason_code, detail) VALUES ($1,$2,'NO_VEHICLE_AVAILABLE',$3)`, [planId, o.id, `${o.order_code} was taken off its vehicle by the coordinator.`]);
    }
    const tot = (await tx.query<{ served: number; dist: number; used: number }>(
      `SELECT (SELECT COUNT(*) FROM plan_stops s JOIN orders o ON o.id = s.order_id WHERE s.plan_id = $1 AND o.status <> 'delivered')::int AS served,
              COALESCE((SELECT SUM(route_distance_m) FROM plan_vehicle_loads WHERE plan_id = $1),0)::int AS dist,
              (SELECT COUNT(*) FROM (SELECT s.vehicle_id FROM plan_stops s JOIN orders o ON o.id = s.order_id WHERE s.plan_id = $1 AND o.status <> 'delivered' GROUP BY 1) x)::int AS used`, [planId])).rows[0]!;
    const unCount = (await tx.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM plan_unassigned WHERE plan_id = $1`, [planId])).rows[0]!.n;
    await tx.query(`UPDATE plans SET draft_version = draft_version + 1, served_count = $2, unassigned_count = $3, total_distance_m = $4, vehicles_used = $5 WHERE id = $1`, [planId, tot.served, unCount, tot.dist, tot.used]);
    return p.service_date;
  });
  const dto = (await loadPlan(ctx.db, planId))!;
  ctx.hub.toWorkspace(EVENT_TYPES.planDraftUpdated, date, { planId, serviceDate: date, status: dto.status, version: dto.version, servedCount: dto.servedCount, unassignedCount: dto.unassignedCount, changedBy: actor.id });
  void requestId;
  return dto;
}

/* ------------------------------------------------------------------ discard */

export async function discardPlan(ctx: Ctx, actor: Actor, planId: string, version: number, requestId: string) {
  const date = await withTx(ctx.db, async (tx) => {
    const found = (await tx.query<{ service_date: string }>(`SELECT service_date FROM plans WHERE id = $1`, [planId])).rows[0];
    if (!found) throw new AppError("NOT_FOUND", "Plan not found.");
    await lockDate(tx, found.service_date);
    const p = (await tx.query<PlanRow>(`SELECT * FROM plans WHERE id = $1 FOR UPDATE`, [planId])).rows[0]!;
    if (p.status !== "draft") throw new AppError("DRAFT_NOT_OPEN", "This plan is not an open draft.");
    if (p.draft_version !== version) throw new AppError("VERSION_CONFLICT", "This draft was changed by someone else. Reload and try again.");
    await abandonOpenDrafts(tx, p.service_date);
    await audit(tx, { actorId: actor.id, action: "plan.discarded", entityType: "plan", entityId: planId, serviceDate: p.service_date, requestId });
    return p.service_date;
  });
  ctx.hub.toWorkspace(EVENT_TYPES.planDraftUpdated, date, { planId, serviceDate: date, status: "abandoned", version, servedCount: 0, unassignedCount: 0, changedBy: actor.id });
  return { planId, status: "abandoned" as const };
}

/* ------------------------------------------------------------------ confirm */

export async function confirmPlan(ctx: Ctx, actor: Actor, planId: string, version: number, requestId: string) {
  const out = await withTx(ctx.db, async (tx) => {
    const found = (await tx.query<{ service_date: string }>(`SELECT service_date FROM plans WHERE id = $1`, [planId])).rows[0];
    if (!found) throw new AppError("NOT_FOUND", "Plan not found.");
    const date = found.service_date;
    await lockDate(tx, date);
    const p = (await tx.query<PlanRow>(`SELECT * FROM plans WHERE id = $1 FOR UPDATE`, [planId])).rows[0]!;
    if (p.status === "confirmed") {
      if (p.draft_version === version) return { date, idempotent: true, supersedes: null as string | null, oldVehicles: [] as string[] };
      throw new AppError("VERSION_CONFLICT", "This plan was already confirmed with a different version.");
    }
    if (p.status !== "draft") throw new AppError("DRAFT_NOT_OPEN", "This plan is not an open draft.");
    if (p.draft_version !== version) throw new AppError("VERSION_CONFLICT", "This draft was changed by someone else. Reload and try again.");
    if ((await computeFingerprint(tx, date)) !== p.input_fingerprint || (p.graph_version && ctx.graph && p.graph_version !== ctx.graph.version)) throw new AppError("PLAN_STALE", "Orders, vehicles or the road data changed since this draft was made. Suggest a new plan.");

    await tx.query(`SELECT id FROM orders WHERE id IN (SELECT order_id FROM plan_stops WHERE plan_id = $1 UNION SELECT order_id FROM plan_unassigned WHERE plan_id = $1) ORDER BY id FOR UPDATE`, [planId]);
    // Re-verify capacity from source rows, not from the stored snapshot.
    const sums = (await tx.query<{ vehicle_id: string; name: string; status: string; cap: number; load: number; undelivered: number }>(
      `SELECT ps.vehicle_id, v.name, v.status, v.capacity_kg AS cap, SUM(o.weight_kg)::int AS load,
              COUNT(*) FILTER (WHERE o.status <> 'delivered')::int AS undelivered
         FROM plan_stops ps JOIN orders o ON o.id = ps.order_id JOIN vehicles v ON v.id = ps.vehicle_id WHERE ps.plan_id = $1 GROUP BY ps.vehicle_id, v.name, v.status, v.capacity_kg`, [planId])).rows;
    for (const s of sums) {
      if (s.undelivered > 0 && s.status !== "available") throw new AppError("VEHICLE_NOT_AVAILABLE", `${s.name} is not available.`, { vehicleId: s.vehicle_id });
      if (s.load > s.cap)
        throw new AppError("CAPACITY_EXCEEDED", `${s.name} would carry ${s.load} kg. Its limit is ${s.cap} kg. Remove ${s.load - s.cap} kg.`, {
          vehicleId: s.vehicle_id, vehicleName: s.name, capacityKg: s.cap, projectedLoadKg: s.load, excessKg: s.load - s.cap,
        });
    }
    const old = (await tx.query<{ id: string }>(`UPDATE plans SET status = 'superseded', superseded_at = now() WHERE service_date = $1 AND status = 'confirmed' RETURNING id`, [date])).rows[0]?.id ?? null;
    const oldVehicles = old ? (await tx.query<{ vehicle_id: string }>(`SELECT vehicle_id FROM plan_vehicle_loads WHERE plan_id = $1`, [old])).rows.map((r) => r.vehicle_id) : [];
    await tx.query(`UPDATE plans SET status = 'confirmed', confirmed_by = $2, confirmed_at = now() WHERE id = $1`, [planId, actor.id]);
    await tx.query(
      `UPDATE orders o SET status = (CASE WHEN o.status = 'delivered' THEN 'delivered' ELSE 'assigned' END)::order_status,
              assigned_vehicle_id = ps.vehicle_id, assigned_plan_id = $1, version = o.version + 1
         FROM plan_stops ps WHERE ps.plan_id = $1 AND ps.order_id = o.id`, [planId]);
    await tx.query(
      `UPDATE orders o SET status = 'pending', assigned_vehicle_id = NULL, assigned_plan_id = NULL, version = o.version + 1
         FROM plan_unassigned u WHERE u.plan_id = $1 AND u.order_id = o.id AND o.status = 'assigned'`, [planId]);
    await audit(tx, { actorId: actor.id, action: old ? "plan.replan_confirmed" : "plan.confirmed", entityType: "plan", entityId: planId, serviceDate: date, requestId, metadata: { supersedes: old, served: p.served_count, unassigned: p.unassigned_count } });
    return { date, idempotent: false, supersedes: old, oldVehicles };
  });

  const dto = (await loadPlan(ctx.db, planId))!;
  if (!out.idempotent) {
    ctx.hub.toWorkspace(EVENT_TYPES.planConfirmed, out.date, {
      planId, serviceDate: out.date, versionNo: dto.versionNo, confirmedAt: dto.confirmedAt, servedCount: dto.servedCount, unassignedCount: dto.unassignedCount, supersedesPlanId: out.supersedes,
    });
    if (out.supersedes) ctx.hub.toWorkspace(EVENT_TYPES.planSuperseded, out.date, { planId: out.supersedes, serviceDate: out.date, supersededByPlanId: planId });
    const vids = new Set([...dto.vehicles.map((v) => v.vehicleId), ...out.oldVehicles]);
    for (const vid of vids) {
      const stops = await driverStopsFor(ctx.db, vid, out.date, ctx.graph?.simulated ?? true);
      ctx.hub.toDriver(vid, EVENT_TYPES.planConfirmed, out.date, { ...stops });
    }
  }
  return dto;
}

export function compareDto(dto: PlanDto) {
  if (!dto.comparison) throw new AppError("COMPARISON_UNAVAILABLE", "No baseline comparison was stored for this plan.");
  const { greedy, ga } = dto.comparison;
  return {
    planId: dto.planId, distanceBasis: dto.distanceBasis, graphVersion: dto.graphVersion, greedy, ga,
    delta: { servedCount: ga.servedCount! - greedy.servedCount!, totalDistanceM: ga.totalDistanceM - greedy.totalDistanceM, vehiclesUsed: (ga.vehiclesUsed ?? 0) - (greedy.vehiclesUsed ?? 0) },
  };
}

export async function currentPlans(ctx: Ctx, serviceDate: string) {
  const c = (await ctx.db.query<{ id: string }>(`SELECT id FROM plans WHERE service_date = $1 AND status = 'confirmed'`, [serviceDate])).rows[0];
  const d = (await ctx.db.query<{ id: string }>(`SELECT id FROM plans WHERE service_date = $1 AND status = 'draft'`, [serviceDate])).rows[0];
  const pend = (await ctx.db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM orders WHERE service_date = $1 AND status = 'pending'`, [serviceDate])).rows[0]!.n;
  return {
    confirmedPlan: c ? await loadPlan(ctx.db, c.id) : null,
    openDraft: d ? await loadPlan(ctx.db, d.id, { withStale: true, graphVersion: ctx.graph?.version }) : null,
    replanNeeded: !!c && pend > 0,
  };
}

void durationS;
