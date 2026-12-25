import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DATE, makeEnv, type Env } from "./helpers";

const CITIES = [
  { version: "osm-navi-mumbai-v1", region: "navi-mumbai" as const, db: "cava_t_osm_nm" },
  { version: "osm-kolkata-v1", region: "kolkata" as const, db: "cava_t_osm_kol" },
];

for (const city of CITIES) {
const FILE = resolve(__dirname, `../../../data/graphs/${city.version}.json`);
const run = existsSync(FILE) ? describe : describe.skip;

run(`real OpenStreetMap roads: ${city.region}`, () => {
  let env: Env;
  beforeAll(async () => { env = await makeEnv(city.db, true, { graphPath: FILE, region: city.region }); });
  afterAll(async () => { await env?.close(); });
  it("serves the demo scenario with the same capacity outcome as the grid", async () => {
    const co = env.tok.coordinator;
    const s = await env.call("POST", "/plans/suggest", co, { serviceDate: DATE, seed: 20261225 });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
    let plan = s.body.data;
    expect(plan.servedCount).toBe(6);
    expect(plan.graphVersion).toBe(city.version);
    for (const v of plan.vehicles) expect(v.loadKg).toBeLessThanOrEqual(v.capacityKg);

    const orders = (await env.call("GET", `/orders?serviceDate=${DATE}&limit=100`, co)).body.data as { id: string; orderCode: string }[];
    const id = Object.fromEntries(orders.map((o) => [o.orderCode, o.id]));
    const vid = Object.fromEntries(plan.vehicles.map((v: any) => [v.name, v.vehicleId]));
    const move = async (code: string, to: string | null) => {
      const r = await env.call("PATCH", `/plans/${plan.planId}/moves`, co, { orderId: id[code], toVehicleId: to, version: plan.version });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      plan = r.body.data;
    };
    for (const c of Object.keys(id)) await move(c, null);
    for (const [v, codes] of Object.entries({ "Van A": ["O2", "O5", "O4"], "Van B": ["O3", "O1"], "Auto C": ["O6"] })) for (const c of codes) await move(c, vid[v]);
    expect(plan.vehicles.map((v: any) => [v.name, v.loadKg])).toEqual(expect.arrayContaining([["Van A", 490], ["Van B", 270], ["Auto C", 60]]));
    expect((await env.call("POST", `/plans/${plan.planId}/confirm`, co, { version: plan.version })).status).toBe(200);

    // route on real roads: geometry follows the road polyline, labels say OpenStreetMap
    const r = (await env.call("GET", `/plans/${plan.planId}/vehicles/${vid["Van A"]}/route`, env.tok.driverA)).body.data;
    expect(r).toMatchObject({ kind: "osm", simulated: false, graphVersion: city.version, routeStatus: "complete" });
    expect(r.attribution).toContain("OpenStreetMap");
    expect(r.label).not.toMatch(/simulated/i);
    const pts = r.stops.reduce((a: number, s: any) => a + s.path.length, 0) + r.returnLeg.path.length;
    expect(pts).toBeGreaterThan(r.stops.length * 4);
    expect(r.totalDistanceM).toBe(r.stops.reduce((a: number, s: any) => a + s.distanceFromPrevM, 0) + r.returnLeg.distanceM);
    expect(r.totalDistanceM).toBeGreaterThan(3000);
    const t = (await env.call("GET", `/plans/${plan.planId}/vehicles/${vid["Van A"]}/trace`, env.tok.driverA)).body;
    expect(t.data.kind).toBe("osm");
    expect(t.data.legs[0].trace[0]).toMatchObject({ distanceM: 0, viaNodeId: null });
    expect(typeof t.data.legs[0].trace[0].lat).toBe("number");
    expect(t.meta.totalNodes).toBeGreaterThan(1000);

    // deliver O2, break down Van B, re-plan: Auto C = O6 + O3, O1 unassigned
    expect((await env.call("POST", `/orders/${id.O2}/delivered`, env.tok.driverA, {})).status).toBe(200);
    expect((await env.call("POST", `/vehicles/${vid["Van B"]}/breakdown`, env.tok.driverB, {})).status).toBe(200);
    const re = (await env.call("POST", "/plans/suggest", co, { serviceDate: DATE, seed: 7 })).body.data;
    const by = Object.fromEntries(re.vehicles.map((v: any) => [v.name, v]));
    expect(by["Van B"]).toBeUndefined();
    expect(by["Auto C"].stops.map((x: any) => x.orderCode).sort()).toEqual(["O3", "O6"]);
    expect(by["Auto C"].loadKg).toBe(150);
    expect(by["Van A"].loadKg).toBe(490);
    expect(re.unassigned.map((u: any) => u.orderCode)).toEqual(["O1"]);
  }, 60000);

  it("reports the road network on the dashboard", async () => {
    const d = (await env.call("GET", `/dashboard?serviceDate=${DATE}`, env.tok.coordinator)).body.data;
    expect(d.graph).toMatchObject({ kind: "osm", simulated: false });
    expect(d.graph.nodeCount).toBeGreaterThan(1000);
  });
});
}
