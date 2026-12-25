import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCache } from "../src/services/redis";
import { DATE, makeEnv, type Env } from "./helpers";

let env: Env;
beforeAll(async () => { env = await makeEnv("cava_t_routing"); });
afterAll(async () => { await env.close(); });

describe("routes and traces (TC-040..TC-046)", () => {
  it("returns a labelled simulated route and a deterministic per-leg trace for a confirmed plan", async () => {
    const draft = (await env.call("POST", "/plans/suggest", env.tok.coordinator, { serviceDate: DATE, seed: 11 })).body.data;
    const vehicle = draft.vehicles.find((v: any) => v.stops.length > 0);
    // a driver cannot read a draft route, even their own vehicle
    const driverTok = vehicle.vehicleId === env.ids.vanA ? env.tok.driverA : vehicle.vehicleId === env.ids.vanB ? env.tok.driverB : env.tok.driverC;
    expect((await env.call("GET", `/plans/${draft.planId}/vehicles/${vehicle.vehicleId}/route`, driverTok)).status).toBe(404);
    expect((await env.call("GET", `/plans/${draft.planId}/vehicles/${vehicle.vehicleId}/route`, env.tok.coordinator)).status).toBe(200);
    await env.call("POST", `/plans/${draft.planId}/confirm`, env.tok.coordinator, { version: draft.version });

    const r = await env.call("GET", `/plans/${draft.planId}/vehicles/${vehicle.vehicleId}/route`, driverTok);
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ simulated: true, graphVersion: "demo-grid-v1", distanceBasis: "graph", routeStatus: "complete", estimatedSpeedKph: 25 });
    expect(r.body.data.label).toBe("Simulated road grid — not live streets or traffic");
    expect(r.body.data.depot.nodeId).toBe("r4c4");
    expect(r.body.data.stops.length).toBe(vehicle.stops.length);
    const sum = r.body.data.stops.reduce((a: number, s: any) => a + s.distanceFromPrevM, 0) + r.body.data.returnLeg.distanceM;
    expect(sum).toBe(r.body.data.totalDistanceM);
    expect(r.body.data.totalDistanceM).toBe(vehicle.routeDistanceM);

    const t1 = await env.call("GET", `/plans/${draft.planId}/vehicles/${vehicle.vehicleId}/trace`, driverTok);
    const t2 = await env.call("GET", `/plans/${draft.planId}/vehicles/${vehicle.vehicleId}/trace`, driverTok);
    expect(t1.status).toBe(200);
    expect(t1.body.data.legs).toEqual(t2.body.data.legs);
    expect(t1.body.data.legs[0].trace[0]).toMatchObject({ nodeId: "r4c4", distanceM: 0, viaNodeId: null, lat: 19.04, lng: 73.04 });
    expect(t1.body.meta.totalNodes).toBe(81);

    const other = [env.ids.vanA, env.ids.vanB, env.ids.autoC].find((id) => id !== vehicle.vehicleId)!;
    expect((await env.call("GET", `/plans/${draft.planId}/vehicles/${other}/route`, driverTok)).status).toBe(404);
    expect((await env.call("GET", `/plans/${draft.planId}/vehicles/not-a-uuid/route`, driverTok)).status).toBe(404);
  });
});

describe("Redis cache (TC-075, TC-076)", () => {
  it("talks to the local Valkey, and degrades quietly when it is unreachable", async () => {
    const log = { warn: () => undefined };
    const up = createCache(process.env.TEST_REDIS_URL ?? "redis://localhost:63799", log);
    await new Promise((r) => setTimeout(r, 300));
    expect(await up.ping()).toBe("ok");
    const a = await up.incrWindow(`test:${Date.now()}`, 5);
    expect(a).toBe(1);
    await up.close();
    const down = createCache("redis://127.0.0.1:1", log);
    expect(await down.ping()).toBe("degraded");
    expect(await down.incrWindow("x", 5)).toBeNull();
    await down.close();
  });
});
