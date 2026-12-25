import { AppError, EVENT_TYPES } from "@cava/shared";
import type { Actor, Ctx } from "../context";
import { withTx } from "../db/pool";
import { audit } from "../services/audit";
import { lockDate, type Q } from "./common";

/** Stops for one vehicle on the active confirmed plan. Contains only that vehicle's data. */
export async function driverStopsFor(q: Q, vehicleId: string, serviceDate: string, simulated = true) {
  const v = (await q.query<{ id: string; name: string; capacity_kg: number; status: string }>(`SELECT id, name, capacity_kg, status FROM vehicles WHERE id = $1`, [vehicleId])).rows[0];
  if (!v) return { serviceDate, vehicleId, vehicle: null, planId: null, planConfirmedAt: null, routeSummary: null, stops: [] };
  const plan = (await q.query<{ id: string; confirmed_at: Date | null }>(`SELECT id, confirmed_at FROM plans WHERE service_date = $1 AND status = 'confirmed'`, [serviceDate])).rows[0];
  const vehicle = { id: v.id, name: v.name, capacityKg: v.capacity_kg, status: v.status };
  if (!plan) return { serviceDate, vehicleId, vehicle, planId: null, planConfirmedAt: null, routeSummary: null, stops: [] };
  const stops = (await q.query<{ order_id: string; order_code: string; stop_sequence: number; customer_name: string; address_text: string; weight_kg: number; status: string; delivered_at: Date | null }>(
    `SELECT ps.order_id, o.order_code, ps.stop_sequence, o.customer_name, o.address_text, o.weight_kg, o.status, o.delivered_at
       FROM plan_stops ps JOIN orders o ON o.id = ps.order_id WHERE ps.plan_id = $1 AND ps.vehicle_id = $2 ORDER BY ps.stop_sequence`, [plan.id, vehicleId])).rows;
  const load = (await q.query<{ route_distance_m: number | null; route_duration_s: number | null }>(`SELECT route_distance_m, route_duration_s FROM plan_vehicle_loads WHERE plan_id = $1 AND vehicle_id = $2`, [plan.id, vehicleId])).rows[0];
  return {
    serviceDate, vehicleId, vehicle, planId: plan.id, planConfirmedAt: plan.confirmed_at ? plan.confirmed_at.toISOString() : null,
    routeSummary: { totalDistanceM: load?.route_distance_m ?? 0, estimatedDurationS: load?.route_duration_s ?? 0, simulated },
    stops: stops.map((s) => ({
      orderId: s.order_id, orderCode: s.order_code, stopSequence: s.stop_sequence, customerName: s.customer_name, addressText: s.address_text,
      weightKg: s.weight_kg, status: s.status, deliveredAt: s.delivered_at ? s.delivered_at.toISOString() : null,
    })),
  };
}

/** API-050 shape (no vehicleId key). */
export async function driverView(q: Q, actor: Actor, serviceDate: string, simulated = true) {
  const v = (await q.query<{ id: string }>(`SELECT id FROM vehicles WHERE driver_user_id = $1 AND status <> 'inactive'`, [actor.id])).rows[0];
  if (!v) return { serviceDate, vehicle: null, planId: null, planConfirmedAt: null, routeSummary: null, stops: [] };
  const { vehicleId: _vehicleId, ...rest } = await driverStopsFor(q, v.id, serviceDate, simulated);
  void _vehicleId;
  return rest;
}

export async function markDelivered(ctx: Ctx, actor: Actor, orderId: string, requestId: string) {
  const out = await withTx(ctx.db, async (tx) => {
    const o = (await tx.query<{ id: string; order_code: string; status: string; assigned_vehicle_id: string | null; assigned_plan_id: string | null; delivered_at: Date | null; delivered_by: string | null; service_date: string; plan_status: string | null }>(
      `SELECT o.id, o.order_code, o.status, o.assigned_vehicle_id, o.assigned_plan_id, o.delivered_at, o.delivered_by, o.service_date, p.status AS plan_status
         FROM orders o LEFT JOIN plans p ON p.id = o.assigned_plan_id WHERE o.id = $1 FOR UPDATE OF o`, [orderId])).rows[0];
    if (!o) throw new AppError("NOT_FOUND", "Order not found.");
    if (actor.role === "driver") {
      if (!actor.vehicle || o.assigned_vehicle_id !== actor.vehicle.id) throw new AppError("NOT_FOUND", "Order not found.");
    }
    if (o.status === "delivered") return { o, idempotent: true, at: o.delivered_at! };
    if (o.status !== "assigned" || o.plan_status !== "confirmed") throw new AppError("ORDER_NOT_ASSIGNED", "This order is not assigned on a confirmed plan.");
    const at = (await tx.query<{ at: Date }>(`UPDATE orders SET status = 'delivered', delivered_at = now(), delivered_by = $2, version = version + 1 WHERE id = $1 RETURNING delivered_at AS at`, [orderId, actor.id])).rows[0]!.at;
    await audit(tx, { actorId: actor.id, action: "order.delivered", entityType: "order", entityId: orderId, serviceDate: o.service_date, requestId, metadata: { orderCode: o.order_code } });
    return { o, idempotent: false, at };
  });
  if (!out.idempotent) {
    const payload = { orderId, orderCode: out.o.order_code, vehicleId: out.o.assigned_vehicle_id, status: "delivered", deliveredAt: out.at.toISOString() };
    ctx.hub.toWorkspace(EVENT_TYPES.orderDelivered, out.o.service_date, payload);
    if (out.o.assigned_vehicle_id) ctx.hub.toDriver(out.o.assigned_vehicle_id, EVENT_TYPES.orderDelivered, out.o.service_date, payload);
  }
  return { orderId, status: "delivered" as const, deliveredAt: out.at.toISOString(), deliveredBy: out.o.delivered_by ?? actor.id, idempotent: out.idempotent };
}

export async function reportBreakdown(ctx: Ctx, actor: Actor, vehicleId: string, note: string | undefined, requestId: string) {
  if (actor.role === "driver" && actor.vehicle?.id !== vehicleId) throw new AppError("NOT_FOUND", "Vehicle not found.");
  // Take the date locks first (sorted) so we never wait on confirm while holding order locks.
  const dates = (await ctx.db.query<{ d: string }>(`SELECT DISTINCT service_date::text AS d FROM orders WHERE assigned_vehicle_id = $1 AND status = 'assigned' ORDER BY 1`, [vehicleId])).rows.map((r) => r.d);
  const out = await withTx(ctx.db, async (tx) => {
    for (const d of dates) await lockDate(tx, d);
    const v = (await tx.query<{ id: string; status: string; name: string }>(`SELECT id, status, name FROM vehicles WHERE id = $1 FOR UPDATE`, [vehicleId])).rows[0];
    if (!v) throw new AppError("NOT_FOUND", "Vehicle not found.");
    if (v.status === "inactive") throw new AppError("VEHICLE_INACTIVE", "This vehicle is inactive.");
    const open = (await tx.query<{ id: string; reported_at: Date }>(`SELECT id, reported_at FROM incidents WHERE vehicle_id = $1 AND status = 'open'`, [vehicleId])).rows[0];
    if (open) return { incidentId: open.id, released: [] as { id: string; code: string }[], idempotent: true, reportedAt: open.reported_at, date: dates[0] ?? null };
    const plan = (await tx.query<{ id: string; service_date: string }>(
      `SELECT DISTINCT p.id, p.service_date::text AS service_date FROM plan_vehicle_loads l JOIN plans p ON p.id = l.plan_id AND p.status = 'confirmed' WHERE l.vehicle_id = $1 ORDER BY 2 DESC LIMIT 1`, [vehicleId])).rows[0];
    const released = (await tx.query<{ id: string; order_code: string }>(
      `UPDATE orders SET status = 'pending', assigned_vehicle_id = NULL, assigned_plan_id = NULL, version = version + 1
        WHERE assigned_vehicle_id = $1 AND status = 'assigned' RETURNING id, order_code`, [vehicleId])).rows;
    await tx.query(`UPDATE vehicles SET status = 'breakdown', version = version + 1 WHERE id = $1`, [vehicleId]);
    const inc = (await tx.query<{ id: string; reported_at: Date }>(`INSERT INTO incidents (vehicle_id, plan_id, note, reported_by) VALUES ($1,$2,$3,$4) RETURNING id, reported_at`, [vehicleId, plan?.id ?? null, note ?? null, actor.id])).rows[0]!;
    await audit(tx, { actorId: actor.id, action: "vehicle.breakdown_reported", entityType: "incident", entityId: inc.id, serviceDate: plan?.service_date ?? null, requestId, metadata: { vehicleId, released: released.length } });
    return { incidentId: inc.id, released: released.map((r) => ({ id: r.id, code: r.order_code })), idempotent: false, reportedAt: inc.reported_at, date: plan?.service_date ?? dates[0] ?? null };
  });
  if (!out.idempotent) {
    const payload = { incidentId: out.incidentId, vehicleId, status: "open", releasedOrderIds: out.released.map((r) => r.id), reportedAt: out.reportedAt.toISOString() };
    ctx.hub.toWorkspace(EVENT_TYPES.vehicleBreakdown, out.date, payload);
    ctx.hub.toDriver(vehicleId, EVENT_TYPES.vehicleBreakdown, out.date, { incidentId: out.incidentId, vehicleId, status: "open", reportedAt: payload.reportedAt });
  }
  return { incidentId: out.incidentId, vehicleId, status: "open" as const, releasedOrderIds: out.released.map((r) => r.id), idempotent: out.idempotent };
}

export async function markRepaired(ctx: Ctx, actor: Actor, incidentId: string, requestId: string) {
  const out = await withTx(ctx.db, async (tx) => {
    const inc = (await tx.query<{ id: string; vehicle_id: string; status: string }>(`SELECT id, vehicle_id, status FROM incidents WHERE id = $1 FOR UPDATE`, [incidentId])).rows[0];
    if (!inc) throw new AppError("NOT_FOUND", "Incident not found.");
    if (inc.status === "resolved") throw new AppError("INCIDENT_ALREADY_RESOLVED", "This incident is already resolved.");
    const r = (await tx.query<{ resolved_at: Date }>(`UPDATE incidents SET status = 'resolved', resolved_by = $2, resolved_at = now() WHERE id = $1 RETURNING resolved_at`, [incidentId, actor.id])).rows[0]!;
    await tx.query(`UPDATE vehicles SET status = 'available', version = version + 1 WHERE id = $1 AND status = 'breakdown'`, [inc.vehicle_id]);
    await audit(tx, { actorId: actor.id, action: "vehicle.repaired", entityType: "incident", entityId: incidentId, requestId, metadata: { vehicleId: inc.vehicle_id } });
    return { vehicleId: inc.vehicle_id, at: r.resolved_at };
  });
  const payload = { incidentId, vehicleId: out.vehicleId, vehicleStatus: "available", resolvedAt: out.at.toISOString() };
  ctx.hub.toWorkspace(EVENT_TYPES.incidentRepaired, null, payload);
  ctx.hub.toDriver(out.vehicleId, EVENT_TYPES.incidentRepaired, null, payload);
  return { incidentId, status: "resolved" as const, vehicleId: out.vehicleId, vehicleStatus: "available" as const, resolvedAt: out.at.toISOString(), resolvedBy: actor.id };
}
