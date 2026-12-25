import type { Ctx } from "../context";

export type NextActionKind = "add_vehicle" | "mark_repaired" | "replan" | "review_draft" | "suggest_plan" | "add_orders" | "none";

export interface NextActionInput {
  vehiclesAvailableOrBroken: number;
  pending: number;
  assigned: number;
  openIncident: boolean;
  openDraft: boolean;
  confirmed: boolean;
}

/** Rule order from docs/10, plus the full-delivery breakdown case (docs/23 D-77). */
export function nextActionKind(i: NextActionInput): NextActionKind {
  if (i.vehiclesAvailableOrBroken === 0) return "add_vehicle";
  if (i.openIncident && i.pending === 0 && !i.openDraft) return "mark_repaired";
  if (i.pending === 0 && i.assigned === 0) return "add_orders";
  if (i.openIncident && i.pending > 0 && !i.openDraft) return "replan";
  if (i.openDraft) return "review_draft";
  if (i.pending > 0 && !i.confirmed) return "suggest_plan";
  if (i.pending > 0 && i.confirmed) return "replan";
  return "none";
}

const LABEL: Record<NextActionKind, string> = {
  add_vehicle: "Add vehicle", mark_repaired: "Mark repaired", replan: "Re-plan", review_draft: "Review draft",
  suggest_plan: "Suggest plan", add_orders: "Add orders", none: "Monitor deliveries",
};

export async function dashboard(ctx: Ctx, serviceDate: string) {
  const q = ctx.db;
  const ord = (await q.query<{ pending: number; assigned: number; delivered: number; pending_kg: number }>(
    `SELECT COUNT(*) FILTER (WHERE status = 'pending')::int AS pending, COUNT(*) FILTER (WHERE status = 'assigned')::int AS assigned,
            COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered, COALESCE(SUM(weight_kg) FILTER (WHERE status = 'pending'),0)::int AS pending_kg
       FROM orders WHERE service_date = $1`, [serviceDate])).rows[0]!;
  const confirmed = (await q.query<{ id: string }>(`SELECT id FROM plans WHERE service_date = $1 AND status = 'confirmed'`, [serviceDate])).rows[0]?.id ?? null;
  const draft = (await q.query<{ id: string; unassigned_count: number; input_fingerprint: string }>(`SELECT id, unassigned_count, input_fingerprint FROM plans WHERE service_date = $1 AND status = 'draft'`, [serviceDate])).rows[0] ?? null;
  const veh = (await q.query<{ id: string; name: string; capacity_kg: number; status: string; load_kg: number | null; codes: string[] | null }>(
    `SELECT v.id, v.name, v.capacity_kg, v.status, l.load_kg,
            (SELECT array_agg(o.order_code ORDER BY ps.stop_sequence) FROM plan_stops ps JOIN orders o ON o.id = ps.order_id WHERE ps.plan_id = $1 AND ps.vehicle_id = v.id) AS codes
       FROM vehicles v LEFT JOIN plan_vehicle_loads l ON l.vehicle_id = v.id AND l.plan_id = $1
      WHERE v.status <> 'inactive' ORDER BY v.name`, [confirmed])).rows;
  const incidents = (await q.query<{ id: string; vehicle_name: string }>(
    `SELECT i.id, v.name AS vehicle_name FROM incidents i JOIN vehicles v ON v.id = i.vehicle_id WHERE i.status = 'open' ORDER BY i.reported_at`)).rows;

  const available = veh.filter((v) => v.status === "available");
  const nextKind = nextActionKind({
    vehiclesAvailableOrBroken: veh.length, pending: ord.pending, assigned: ord.assigned, openIncident: incidents.length > 0, openDraft: !!draft, confirmed: !!confirmed,
  });
  const reasons: Record<NextActionKind, string> = {
    add_vehicle: "Add a vehicle to start planning.",
    mark_repaired: `${incidents[0]?.vehicle_name ?? "A vehicle"} is broken and no work is waiting. Mark it repaired when it is back.`,
    replan: `${ord.pending} pending order${ord.pending === 1 ? "" : "s"} (${ord.pending_kg} kg) need a vehicle.`,
    review_draft: draft && draft.unassigned_count > 0 ? `The draft leaves ${draft.unassigned_count} order${draft.unassigned_count === 1 ? "" : "s"} unassigned. Review it before confirming.` : "A draft plan is waiting for your review.",
    suggest_plan: `${ord.pending} pending order${ord.pending === 1 ? "" : "s"} (${ord.pending_kg} kg) are waiting.`,
    add_orders: "No orders for this date yet.",
    none: "Every order is assigned. Watch deliveries come in.",
  };
  const alerts: { code: string; severity: "danger" | "warning" | "info"; message: string; action: string }[] = [];
  for (const i of incidents)
    alerts.push({
      code: "BREAKDOWN_OPEN", severity: "danger",
      message: `${i.vehicle_name} broke down.${ord.pending ? ` ${ord.pending} order${ord.pending === 1 ? " is" : "s are"} back in pending.` : ""}`,
      action: ord.pending ? "Re-plan" : "Mark repaired",
    });
  if (draft && draft.unassigned_count > 0)
    alerts.push({ code: "UNASSIGNED_IN_DRAFT", severity: "warning", message: `${draft.unassigned_count} order${draft.unassigned_count === 1 ? "" : "s"} in the draft cannot be carried.`, action: "Review draft" });

  return {
    serviceDate,
    cards: {
      pendingOrders: ord.pending, assignedOrders: ord.assigned, deliveredOrders: ord.delivered, pendingWeightKg: ord.pending_kg,
      availableVehicles: available.length, totalVehicles: veh.length, availableCapacityKg: available.reduce((a, v) => a + v.capacity_kg, 0),
      plannedLoadKg: veh.reduce((a, v) => a + (v.load_kg ?? 0), 0), plannedCapacityKg: confirmed ? veh.filter((v) => v.load_kg !== null).reduce((a, v) => a + v.capacity_kg, 0) : 0,
      openIncidents: incidents.length, unassignedInDraft: draft?.unassigned_count ?? 0,
    },
    vehicles: veh.map((v) => ({ id: v.id, name: v.name, capacityKg: v.capacity_kg, loadKg: v.load_kg ?? 0, freeKg: v.capacity_kg - (v.load_kg ?? 0), status: v.status, stopCodes: v.codes ?? [] })),
    alerts,
    nextAction: { kind: nextKind, label: LABEL[nextKind], reason: reasons[nextKind], incidentId: nextKind === "mark_repaired" ? (incidents[0]?.id ?? null) : null },
    draft: { planId: draft?.id ?? null, status: draft ? "draft" : null },
    confirmedPlanId: confirmed,
    replanNeeded: !!confirmed && ord.pending > 0,
    openIncidents: incidents.map((i) => ({ id: i.id, vehicleName: i.vehicle_name })),
    graph: ctx.graph ? { version: ctx.graph.version, kind: ctx.graph.kind, simulated: ctx.graph.simulated, label: ctx.graph.label, attribution: ctx.graph.attribution ?? null, bounds: ctx.graph.bounds ?? null, nodeCount: ctx.graph.nodes.length, depot: (() => { const n = ctx.graph!.byId.get(ctx.graph!.depotNodeId)!; return { lat: n.lat, lng: n.lng, label: ctx.graph!.depotLabel }; })() } : null,
  };
}
