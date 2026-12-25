import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DATE, makeEnv, type Env } from "./helpers";

let env: Env;
const state: Record<string, any> = {};
beforeAll(async () => { env = await makeEnv("cava_t_flow"); });
afterAll(async () => { await env.close(); });

async function orderIds(): Promise<Record<string, string>> {
  const r = await env.call("GET", `/orders?serviceDate=${DATE}&limit=100`, env.tok.coordinator);
  return Object.fromEntries(r.body.data.map((o: any) => [o.orderCode, o.id]));
}

/** Put orders on the exact vehicles of the sample plan using only capacity-safe moves. */
async function arrange(planId: string, target: Record<string, string[]>) {
  const ids = await orderIds();
  const plan = (await env.call("GET", `/plans/${planId}`, env.tok.coordinator)).body.data;
  let version = plan.version;
  const vid = Object.fromEntries(plan.vehicles.map((v: any) => [v.name, v.vehicleId]));
  const move = async (code: string, to: string | null) => {
    const r = await env.call("PATCH", `/plans/${planId}/moves`, env.tok.coordinator, { orderId: ids[code], toVehicleId: to, version });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    version = r.body.data.version;
  };
  for (const code of Object.keys(ids)) {
    const on = plan.vehicles.some((v: any) => v.stops.some((s: any) => s.orderCode === code));
    if (on) await move(code, null);
  }
  for (const [name, codes] of Object.entries(target)) for (const c of codes) await move(c, vid[name]);
  return version;
}

describe("demo scenario (docs/28)", () => {
  it("suggests a capacity-safe draft that serves all six orders (TC-020)", async () => {
    const r = await env.call("POST", "/plans/suggest", env.tok.coordinator, { serviceDate: DATE, seed: 20261225 });
    expect(r.status).toBe(201);
    const p = r.body.data;
    expect(p.servedCount).toBe(6);
    expect(p.unassigned).toHaveLength(0);
    expect(p.distanceBasis).toBe("graph");
    expect(p.graphVersion).toBe("demo-grid-v1");
    for (const v of p.vehicles) expect(v.loadKg).toBeLessThanOrEqual(v.capacityKg);
    expect(p.comparison.ga.totalDistanceM).toBeLessThanOrEqual(p.comparison.greedy.totalDistanceM);
    state.planId = p.planId;
  });

  it("refuses an overload move with exact kilograms and leaves the draft unchanged (TC-030)", async () => {
    const version = await arrange(state.planId, { "Van A": ["O2", "O5", "O4"], "Van B": ["O3", "O1"], "Auto C": ["O6"] });
    const before = (await env.call("GET", `/plans/${state.planId}`, env.tok.coordinator)).body.data;
    const loads = Object.fromEntries(before.vehicles.map((v: any) => [v.name, v.loadKg]));
    expect(loads).toEqual({ "Van A": 490, "Van B": 270, "Auto C": 60 });
    const ids = await orderIds();
    const autoC = before.vehicles.find((v: any) => v.name === "Auto C").vehicleId;
    const r = await env.call("PATCH", `/plans/${state.planId}/moves`, env.tok.coordinator, { orderId: ids.O1, toVehicleId: autoC, version });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("CAPACITY_EXCEEDED");
    expect(r.body.error.details).toMatchObject({ vehicleName: "Auto C", capacityKg: 200, currentLoadKg: 60, orderWeightKg: 180, projectedLoadKg: 240, excessKg: 40 });
    expect(r.body.error.message).toBe("Auto C would carry 240 kg. Its limit is 200 kg. Remove 40 kg.");
    const after = (await env.call("GET", `/plans/${state.planId}`, env.tok.coordinator)).body.data;
    expect(after.version).toBe(version);
    expect(after.vehicles.find((v: any) => v.name === "Auto C").loadKg).toBe(60);
    state.version = version;
  });

  it("rejects a stale version, then confirms atomically; a repeat confirm is idempotent (TC-031, TC-033)", async () => {
    const stale = await env.call("POST", `/plans/${state.planId}/confirm`, env.tok.coordinator, { version: state.version - 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("VERSION_CONFLICT");
    const ok = await env.call("POST", `/plans/${state.planId}/confirm`, env.tok.coordinator, { version: state.version });
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe("confirmed");
    const again = await env.call("POST", `/plans/${state.planId}/confirm`, env.tok.coordinator, { version: state.version });
    expect(again.status).toBe(200);
    const orders = (await env.call("GET", `/orders?serviceDate=${DATE}&limit=100`, env.tok.coordinator)).body.data;
    expect(orders.every((o: any) => o.status === "assigned")).toBe(true);
    const n = (await env.db.query(`SELECT COUNT(*)::int AS n FROM plans WHERE service_date = $1 AND status = 'confirmed'`, [DATE])).rows[0].n;
    expect(n).toBe(1);
  });

  it("shows each driver only their own vehicle and stops (TC-007)", async () => {
    const a = (await env.call("GET", `/driver/stops?serviceDate=${DATE}`, env.tok.driverA)).body.data;
    expect(a.vehicle.name).toBe("Van A");
    expect(a.stops.map((s: any) => s.orderCode).sort()).toEqual(["O2", "O4", "O5"]);
    const b = (await env.call("GET", `/driver/stops?serviceDate=${DATE}`, env.tok.driverB)).body.data;
    expect(b.stops.map((s: any) => s.orderCode).sort()).toEqual(["O1", "O3"]);
    const serialised = JSON.stringify(a);
    for (const code of ["O1", "O3", "O6", "Van B", "Auto C"]) expect(serialised).not.toContain(code);
    const coord = await env.call("GET", `/driver/stops?serviceDate=${DATE}`, env.tok.coordinator);
    expect(coord.status).toBe(403);
    expect(coord.body.error.code).toBe("DRIVER_ONLY");
  });

  it("returns 404 for another driver's order and route (TC-050)", async () => {
    const ids = await orderIds();
    const foreign = await env.call("POST", `/orders/${ids.O1}/delivered`, env.tok.driverA, {});
    expect(foreign.status).toBe(404);
    const vanB = env.ids.vanB!;
    const route = await env.call("GET", `/plans/${state.planId}/vehicles/${vanB}/route`, env.tok.driverA);
    expect(route.status).toBe(404);
    const own = await env.call("GET", `/plans/${state.planId}/vehicles/${env.ids.vanA}/route`, env.tok.driverA);
    expect(own.status).toBe(200);
    expect(own.body.data.simulated).toBe(true);
    expect(own.body.data.label).toContain("Simulated road grid");
    const o = await env.db.query(`SELECT status FROM orders WHERE order_code = 'O1'`);
    expect(o.rows[0].status).toBe("assigned");
  });

  it("marks O2 delivered idempotently (TC-008, TC-050)", async () => {
    const ids = await orderIds();
    const first = await env.call("POST", `/orders/${ids.O2}/delivered`, env.tok.driverA, {});
    expect(first.status).toBe(200);
    expect(first.body.data.idempotent).toBe(false);
    const second = await env.call("POST", `/orders/${ids.O2}/delivered`, env.tok.driverA, {});
    expect(second.body.data.idempotent).toBe(true);
    expect(second.body.data.deliveredAt).toBe(first.body.data.deliveredAt);
    const audits = (await env.db.query(`SELECT COUNT(*)::int AS n FROM audit_events WHERE action = 'order.delivered'`)).rows[0].n;
    expect(audits).toBe(1);
  });

  it("breakdown releases only Van B's undelivered orders and is idempotent (TC-051)", async () => {
    const r = await env.call("POST", `/vehicles/${env.ids.vanB}/breakdown`, env.tok.driverB, { note: "clutch failed" });
    expect(r.status).toBe(200);
    expect(r.body.data.releasedOrderIds).toHaveLength(2);
    expect(r.body.data.idempotent).toBe(false);
    state.incidentId = r.body.data.incidentId;
    const again = await env.call("POST", `/vehicles/${env.ids.vanB}/breakdown`, env.tok.driverB, {});
    expect(again.body.data.idempotent).toBe(true);
    expect(again.body.data.incidentId).toBe(state.incidentId);
    const rows = (await env.db.query(`SELECT order_code, status FROM orders ORDER BY order_code`)).rows;
    const by = Object.fromEntries(rows.map((x) => [x.order_code, x.status]));
    expect(by).toEqual({ O1: "pending", O2: "delivered", O3: "pending", O4: "assigned", O5: "assigned", O6: "assigned" });
    const foreign = await env.call("POST", `/vehicles/${env.ids.vanA}/breakdown`, env.tok.driverB, {});
    expect(foreign.status).toBe(404);
    const dash = (await env.call("GET", `/dashboard?serviceDate=${DATE}`, env.tok.coordinator)).body.data;
    expect(dash.nextAction.kind).toBe("replan");
    expect(dash.alerts[0].code).toBe("BREAKDOWN_OPEN");
  });

  it("re-plan: Auto C = O6 + O3 = 150 kg, O1 unassigned, Van B excluded, Van A untouched at 490 (TC-054)", async () => {
    const r = await env.call("POST", `/plans/suggest`, env.tok.coordinator, { serviceDate: DATE, seed: 7 });
    expect(r.status).toBe(201);
    const p = r.body.data;
    expect(p.triggerType).toBe("replan");
    const by = Object.fromEntries(p.vehicles.map((v: any) => [v.name, v]));
    expect(by["Van B"]).toBeUndefined();
    expect(by["Auto C"].stops.map((s: any) => s.orderCode).sort()).toEqual(["O3", "O6"]);
    expect(by["Auto C"].loadKg).toBe(150);
    expect(by["Van A"].loadKg).toBe(490);
    expect(by["Van A"].stops.map((s: any) => s.orderCode).sort()).toEqual(["O2", "O4", "O5"]);
    expect(by["Van A"].stops.find((s: any) => s.orderCode === "O2").status).toBe("delivered");
    expect(p.unassigned.map((u: any) => u.orderCode)).toEqual(["O1"]);
    expect(p.unassigned[0].reasonCode).toBe("NO_VEHICLE_AVAILABLE");
    state.replan = p;
    // live assignments do not change until confirmation
    const o = await env.db.query(`SELECT status FROM orders WHERE order_code = 'O3'`);
    expect(o.rows[0].status).toBe("pending");
  });

  it("confirm re-plan: supersedes the old plan, O1 stays pending, drivers see new stops (TC-033, TC-054)", async () => {
    const r = await env.call("POST", `/plans/${state.replan.planId}/confirm`, env.tok.coordinator, { version: state.replan.version });
    expect(r.status).toBe(200);
    const statuses = (await env.db.query(`SELECT status, COUNT(*)::int AS n FROM plans GROUP BY status ORDER BY status`)).rows;
    expect(Object.fromEntries(statuses.map((x) => [x.status, x.n]))).toMatchObject({ confirmed: 1, superseded: 1 });
    const c = (await env.call("GET", `/driver/stops?serviceDate=${DATE}`, env.tok.driverC)).body.data;
    expect(c.stops.map((s: any) => s.orderCode).sort()).toEqual(["O3", "O6"]);
    const a = (await env.call("GET", `/driver/stops?serviceDate=${DATE}`, env.tok.driverA)).body.data;
    expect(a.stops.find((s: any) => s.orderCode === "O2").status).toBe("delivered");
    const o1 = await env.db.query(`SELECT status, assigned_vehicle_id FROM orders WHERE order_code = 'O1'`);
    expect(o1.rows[0]).toEqual({ status: "pending", assigned_vehicle_id: null });
  });

  it("mark repaired frees Van B without assigning orders; audit trail exists (TC-052, TC-073)", async () => {
    const r = await env.call("POST", `/incidents/${state.incidentId}/repaired`, env.tok.coordinator, {});
    expect(r.status).toBe(200);
    expect(r.body.data.vehicleStatus).toBe("available");
    const dup = await env.call("POST", `/incidents/${state.incidentId}/repaired`, env.tok.coordinator, {});
    expect(dup.body.error.code).toBe("INCIDENT_ALREADY_RESOLVED");
    const o1 = await env.db.query(`SELECT status FROM orders WHERE order_code = 'O1'`);
    expect(o1.rows[0].status).toBe("pending");
    const audit = await env.call("GET", `/audit?limit=100`, env.tok.admin);
    const actions = audit.body.data.map((a: any) => a.action);
    for (const a of ["plan.suggested", "plan.confirmed", "plan.replan_confirmed", "order.delivered", "vehicle.breakdown_reported", "vehicle.repaired", "user.identity_linked"]) expect(actions).toContain(a);
    const denied = await env.call("GET", `/audit`, env.tok.coordinator);
    expect(denied.status).toBe(403);
  });
});
