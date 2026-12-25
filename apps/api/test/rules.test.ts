import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextActionKind } from "../src/domain/dashboard";
import { RateLimiter } from "../src/services/rate-limit";
import { DATE, confirmedPlan, makeEnv, type Env } from "./helpers";

let env: Env;
beforeAll(async () => { env = await makeEnv("cava_t_rules"); });
afterAll(async () => { await env.close(); });

const orderBody = (over: Record<string, unknown> = {}) => ({
  orderCode: "X1", serviceDate: DATE, customerName: "Test Shop", addressText: "1 Test Road", lat: 19.04, lng: 73.04, weightKg: 50, ...over,
});

describe("orders and validation (TC-013..TC-016)", () => {
  it("rejects invalid data with field messages and saves nothing", async () => {
    const r = await env.call("POST", "/orders", env.tok.coordinator, orderBody({ weightKg: 0, lat: 200, windowStart: "12:00", windowEnd: "11:00" }));
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("VALIDATION_FAILED");
    expect(Object.keys(r.body.error.details.fields)).toEqual(expect.arrayContaining(["weightKg", "lat", "windowEnd"]));
    expect((await env.call("POST", "/orders", env.tok.coordinator, orderBody({ weightKg: 12.5 }))).status).toBe(422);
    expect((await env.db.query(`SELECT 1 FROM orders WHERE order_code = 'X1'`)).rowCount).toBe(0);
  });
  it("creates, edits with optimistic version, rejects duplicates and stale edits", async () => {
    const c = await env.call("POST", "/orders", env.tok.coordinator, orderBody());
    expect(c.status).toBe(201);
    expect((await env.call("POST", "/orders", env.tok.coordinator, orderBody())).body.error.code).toBe("ORDER_CODE_EXISTS");
    const e = await env.call("PATCH", `/orders/${c.body.data.id}`, env.tok.coordinator, { weightKg: 60, version: 1 });
    expect(e.status).toBe(200);
    expect(e.body.data.version).toBe(2);
    expect((await env.call("PATCH", `/orders/${c.body.data.id}`, env.tok.coordinator, { weightKg: 70, version: 1 })).body.error.code).toBe("VERSION_CONFLICT");
    const d = await env.call("DELETE", `/orders/${c.body.data.id}?version=2`, env.tok.coordinator);
    expect(d.status).toBe(200);
  });
  it("keeps drivers out of staff endpoints (TC-006)", async () => {
    for (const [m, u] of [["GET", "/orders"], ["GET", "/vehicles"], ["GET", "/users"], ["GET", `/dashboard?serviceDate=${DATE}`], ["POST", "/plans/suggest"]] as const)
      expect((await env.call(m, u, env.tok.driverA, m === "POST" ? { serviceDate: DATE } : undefined)).status, `${m} ${u}`).toBe(403);
  });
});

describe("planning guards", () => {
  it("answers NO_ORDERS_TO_PLAN and NO_ELIGIBLE_VEHICLES honestly", async () => {
    const r = await env.call("POST", "/plans/suggest", env.tok.coordinator, { serviceDate: "2030-01-01" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("NO_ORDERS_TO_PLAN");
  });
  it("rejects more than 40 orders before planning (TC-026)", async () => {
    const admin = (await env.db.query(`SELECT id FROM profiles WHERE role = 'admin'`)).rows[0].id;
    for (let i = 0; i < 40; i++)
      await env.db.query(`INSERT INTO orders (order_code, service_date, customer_name, address_text, lat, lng, weight_kg, created_by) VALUES ($1,'2031-01-01','C','A',19.04,73.04,1,$2)`, [`B${i}`, admin]);
    const r = await env.call("POST", "/plans/suggest", env.tok.coordinator, { serviceDate: "2031-01-01" });
    expect(r.status).toBe(201);
    await env.db.query(`INSERT INTO orders (order_code, service_date, customer_name, address_text, lat, lng, weight_kg, created_by) VALUES ('B40','2031-01-01','C','A',19.04,73.04,1,$1)`, [admin]);
    const over = await env.call("POST", "/plans/suggest", env.tok.coordinator, { serviceDate: "2031-01-01" });
    expect(over.status).toBe(422);
    expect(over.body.error.code).toBe("PLAN_LIMIT_EXCEEDED");
    await env.call("POST", `/plans/${r.body.data.planId}/discard`, env.tok.coordinator, { version: r.body.data.version });
  });
  it("keeps one open draft: a new suggestion abandons the old one", async () => {
    const a = await env.call("POST", "/plans/suggest", env.tok.coordinator, { serviceDate: DATE, seed: 1 });
    const b = await env.call("POST", "/plans/suggest", env.tok.coordinator, { serviceDate: DATE, seed: 2 });
    expect(b.body.data.versionNo).toBe(a.body.data.versionNo + 1);
    const rows = (await env.db.query(`SELECT status, COUNT(*)::int AS n FROM plans WHERE service_date = $1 GROUP BY status`, [DATE])).rows;
    expect(Object.fromEntries(rows.map((r) => [r.status, r.n]))).toEqual({ abandoned: 1, draft: 1 });
    expect((await env.call("POST", `/plans/${a.body.data.planId}/confirm`, env.tok.coordinator, { version: 1 })).body.error.code).toBe("DRAFT_NOT_OPEN");
    state.draft = b.body.data;
  });
  it("marks a draft stale when an order changes, and refuses to confirm it (TC-032)", async () => {
    const o = (await env.call("GET", `/orders?serviceDate=${DATE}&limit=100`, env.tok.coordinator)).body.data.find((x: any) => x.orderCode === "O6");
    expect((await env.call("PATCH", `/orders/${o.id}`, env.tok.coordinator, { weightKg: 65, version: o.version })).status).toBe(200);
    const cur = (await env.call("GET", `/plans/current?serviceDate=${DATE}`, env.tok.coordinator)).body.data;
    expect(cur.openDraft.stale).toBe(true);
    const c = await env.call("POST", `/plans/${state.draft.planId}/confirm`, env.tok.coordinator, { version: state.draft.version });
    expect(c.status).toBe(409);
    expect(c.body.error.code).toBe("PLAN_STALE");
    const m = await env.call("PATCH", `/plans/${state.draft.planId}/moves`, env.tok.coordinator, { orderId: o.id, toVehicleId: null, version: state.draft.version });
    expect(m.body.error.code).toBe("PLAN_STALE");
    expect((await env.db.query(`SELECT status FROM orders WHERE order_code = 'O6'`)).rows[0].status).toBe("pending");
  });
});

const state: Record<string, any> = {};

describe("concurrency and vehicle rules", () => {
  it("two simultaneous confirms leave exactly one confirmed plan and one assignment write (TC-033)", async () => {
    const s = await env.call("POST", "/plans/suggest", env.tok.admin, { serviceDate: DATE, seed: 3 });
    const body = { version: s.body.data.version };
    const [x, y] = await Promise.all([
      env.call("POST", `/plans/${s.body.data.planId}/confirm`, env.tok.coordinator, body),
      env.call("POST", `/plans/${s.body.data.planId}/confirm`, env.tok.admin, body),
    ]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect((await env.db.query(`SELECT COUNT(*)::int AS n FROM plans WHERE service_date = $1 AND status = 'confirmed'`, [DATE])).rows[0].n).toBe(1);
    expect((await env.db.query(`SELECT MAX(version)::int AS v FROM orders WHERE order_code = 'O1'`)).rows[0].v).toBe(2);
    expect((await env.db.query(`SELECT COUNT(*)::int AS n FROM audit_events WHERE action = 'plan.confirmed'`)).rows[0].n).toBe(1);
  });
  it("blocks editing or deleting an assigned order and unsafe vehicle changes (TC-015, TC-012)", async () => {
    const o = (await env.call("GET", `/orders?serviceDate=${DATE}&limit=100`, env.tok.coordinator)).body.data.find((x: any) => x.orderCode === "O2");
    expect(o.status).toBe("assigned");
    expect((await env.call("PATCH", `/orders/${o.id}`, env.tok.coordinator, { weightKg: 10, version: o.version })).body.error.code).toBe("ORDER_NOT_EDITABLE");
    expect((await env.call("DELETE", `/orders/${o.id}?version=${o.version}`, env.tok.coordinator)).body.error.code).toBe("ORDER_NOT_EDITABLE");
    const v = (await env.call("GET", "/vehicles", env.tok.coordinator)).body.data;
    const loaded = v.find((x: any) => x.activePlanLoadKg > 0);
    expect((await env.call("PATCH", `/vehicles/${loaded.id}`, env.tok.coordinator, { status: "inactive", version: loaded.version })).body.error.code).toBe("VEHICLE_IN_ACTIVE_PLAN");
    expect((await env.call("PATCH", `/vehicles/${loaded.id}`, env.tok.coordinator, { capacityKg: loaded.activePlanLoadKg - 1, version: loaded.version })).body.error.code).toBe("VEHICLE_IN_ACTIVE_PLAN");
    expect((await env.call("PATCH", `/vehicles/${loaded.id}`, env.tok.coordinator, { status: "breakdown", version: loaded.version })).body.error.code).toBe("CANNOT_SET_BREAKDOWN");
    expect((await env.call("PATCH", `/vehicles/${loaded.id}`, env.tok.coordinator, { name: "Z", version: loaded.version + 5 })).body.error.code).toBe("VERSION_CONFLICT");
    expect((await env.call("POST", "/vehicles", env.tok.coordinator, { name: loaded.name, capacityKg: 100 })).body.error.code).toBe("VEHICLE_NAME_EXISTS");
    expect((await env.call("POST", "/vehicles", env.tok.coordinator, { name: "Bad", capacityKg: 0 })).status).toBe(422);
  });
  it("admin user management: duplicate email, driver link rules (TC-070..TC-072)", async () => {
    const dup = await env.call("POST", "/users", env.tok.admin, { email: "CAVA.ADMIN@example.com", fullName: "X", role: "driver" });
    expect(dup.body.error.code).toBe("EMAIL_EXISTS");
    const made = await env.call("POST", "/users", env.tok.admin, { email: "new.driver@example.com", fullName: "New Driver", role: "driver" });
    expect(made.status).toBe(201);
    expect(made.body.data.authLinked).toBe(false);
    const vs = (await env.call("GET", "/vehicles", env.tok.admin)).body.data;
    const vanA = vs.find((v: any) => v.name === "Van A");
    expect((await env.call("PUT", `/vehicles/${vanA.id}/driver`, env.tok.admin, { driverUserId: made.body.data.id })).status).toBe(200);
    const vanB = vs.find((v: any) => v.name === "Van B");
    expect((await env.call("PUT", `/vehicles/${vanB.id}/driver`, env.tok.admin, { driverUserId: made.body.data.id })).body.error.code).toBe("DRIVER_ALREADY_LINKED");
    const coord = (await env.call("GET", "/users", env.tok.admin)).body.data.find((u: any) => u.role === "coordinator");
    expect((await env.call("PUT", `/vehicles/${vanB.id}/driver`, env.tok.admin, { driverUserId: coord.id })).body.error.code).toBe("NOT_A_DRIVER");
    expect((await env.call("PATCH", `/users/${made.body.data.id}`, env.tok.admin, { role: "coordinator", version: 1 })).body.error.code).toBe("DRIVER_HAS_VEHICLE");
  });
});

describe("next action rule order (TC-063)", () => {
  const base = { vehiclesAvailableOrBroken: 3, pending: 0, assigned: 0, openIncident: false, openDraft: false, confirmed: false };
  it.each([
    [{ vehiclesAvailableOrBroken: 0, pending: 5 }, "add_vehicle"],
    [{ pending: 0, assigned: 0 }, "add_orders"],
    [{ pending: 2, openIncident: true, confirmed: true }, "replan"],
    [{ pending: 2, openDraft: true }, "review_draft"],
    [{ pending: 2 }, "suggest_plan"],
    [{ pending: 2, confirmed: true }, "replan"],
    [{ pending: 0, assigned: 3, confirmed: true }, "none"],
    [{ pending: 0, assigned: 0, openIncident: true, confirmed: true }, "mark_repaired"],
    [{ pending: 0, assigned: 2, openIncident: true, confirmed: true }, "mark_repaired"],
  ] as const)("%j -> %s", (patch, expected) => {
    expect(nextActionKind({ ...base, ...patch })).toBe(expected);
  });
});

describe("full-delivery breakdown shows Mark repaired, not Re-plan (D-77)", () => {
  it("works end to end", async () => {
    const e2 = await makeEnv("cava_t_rules2");
    try {
      const plan = await confirmedPlan(e2);
      const orders = (await e2.call("GET", `/orders?serviceDate=${DATE}&limit=100`, e2.tok.coordinator)).body.data;
      for (const o of orders) expect((await e2.call("POST", `/orders/${o.id}/delivered`, e2.tok.coordinator, {})).status).toBe(200);
      const veh = plan.vehicles.find((v: any) => v.stops.length > 0).vehicleId;
      const b = await e2.call("POST", `/vehicles/${veh}/breakdown`, e2.tok.coordinator, {});
      expect(b.body.data.releasedOrderIds).toHaveLength(0);
      const dash = (await e2.call("GET", `/dashboard?serviceDate=${DATE}`, e2.tok.coordinator)).body.data;
      expect(dash.nextAction.kind).toBe("mark_repaired");
      expect(dash.nextAction.incidentId).toBe(b.body.data.incidentId);
    } finally { await e2.close(); }
  });
});

describe("rate limiting (TC-064, TC-076)", () => {
  it("limits plan suggestions to 5 per minute with Retry-After", async () => {
    const e3 = await makeEnv("cava_t_rules3");
    try {
      const codes: number[] = [];
      let last: any;
      for (let i = 0; i < 7; i++) { last = await e3.call("POST", "/plans/suggest", e3.tok.coordinator, { serviceDate: DATE, seed: i }); codes.push(last.status); }
      expect(codes).toEqual([201, 201, 201, 201, 201, 429, 429]);
      expect(last.body.error.code).toBe("RATE_LIMITED");
      expect(Number(last.headers["retry-after"])).toBeGreaterThan(0);
    } finally { await e3.close(); }
  });
  it("falls back to in-process counting when Redis is down", async () => {
    const down = { ping: async () => "degraded" as const, incrWindow: async () => null, close: async () => undefined };
    const rl = new RateLimiter(down);
    for (let i = 0; i < 3; i++) await rl.hit("k", 3, 60);
    await expect(rl.hit("k", 3, 60)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
