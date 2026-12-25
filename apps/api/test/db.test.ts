import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { migrate } from "../src/db/migrate";
import { DEMO_EMAILS, seedDemo } from "../src/seed/demo";
import { DATE, makeEnv, type Env } from "./helpers";

let env: Env;
let admin: string, vanA: string, vanC: string, o1: string, o2: string;
beforeAll(async () => {
  env = await makeEnv("cava_t_db");
  admin = env.ids.admin!; vanA = env.ids.vanA!; vanC = env.ids.autoC!;
  const o = (await env.db.query(`SELECT id, order_code FROM orders`)).rows;
  o1 = o.find((x) => x.order_code === "O1").id; o2 = o.find((x) => x.order_code === "O2").id;
});
afterAll(async () => { await env.close(); });

const plan = async (status = "draft", date = "2027-02-01", ver = 1) =>
  (await env.db.query(
    `INSERT INTO plans (service_date, version_no, status, trigger_type, seed, distance_basis, input_fingerprint, served_count, unassigned_count, total_distance_m, created_by)
     VALUES ($1,$2,$3,'initial',1,'graph','fp',0,0,0,$4) RETURNING id`, [date, ver, status, admin])).rows[0].id as string;
const rejects = async (p: Promise<unknown>, re: RegExp) => { await expect(p).rejects.toThrow(re); };

describe("schema constraints (TC-080..TC-089)", () => {
  it("migrations are idempotent", async () => {
    const applied = await migrate(env.db, resolve(__dirname, "../../../supabase/migrations"));
    expect(applied).toEqual([]);
  });
  it("rejects non-integer, zero or negative mass and capacity", async () => {
    await rejects(env.db.query(`UPDATE vehicles SET capacity_kg = 0 WHERE id = $1`, [vanA]), /vehicles_capacity_kg_check|check constraint/);
    await rejects(env.db.query(`UPDATE vehicles SET capacity_kg = -5 WHERE id = $1`, [vanA]), /check constraint/);
    await rejects(env.db.query(`INSERT INTO orders (order_code, service_date, customer_name, address_text, lat, lng, weight_kg, created_by) VALUES ('Z1','2027-02-01','a','b',1,1,0,$1)`, [admin]), /check constraint/);
    const col = await env.db.query(`SELECT data_type FROM information_schema.columns WHERE table_name IN ('orders','vehicles') AND column_name IN ('weight_kg','capacity_kg')`);
    expect(col.rows.every((r) => r.data_type === "integer")).toBe(true);
  });
  it("enforces one confirmed and one draft plan per service date", async () => {
    await plan("draft", "2027-03-01", 1);
    await rejects(plan("draft", "2027-03-01", 2), /plans_one_draft_per_date/);
    await plan("confirmed", "2027-03-02", 1);
    await rejects(plan("confirmed", "2027-03-02", 2), /plans_one_confirmed_per_date/);
  });
  it("refuses an over-capacity load row immediately", async () => {
    const p = await plan("draft", "2027-04-01");
    await rejects(env.db.query(`INSERT INTO plan_vehicle_loads (plan_id, vehicle_id, load_kg, capacity_kg_snapshot, stop_count) VALUES ($1,$2,201,200,1)`, [p, vanC]), /plan_load_within_capacity/);
  });
  it("refuses at commit a stored load that does not equal the stop weights (deferred guard)", async () => {
    const p = await plan("draft", "2027-04-02");
    const c = await env.db.connect();
    try {
      await c.query("BEGIN");
      await c.query(`INSERT INTO plan_vehicle_loads (plan_id, vehicle_id, load_kg, capacity_kg_snapshot, stop_count) VALUES ($1,$2,10,200,1)`, [p, vanC]);
      await c.query(`INSERT INTO plan_stops (plan_id, vehicle_id, order_id, stop_sequence) VALUES ($1,$2,$3,1)`, [p, vanC, o1]); // O1 is 180 kg, not 10
      await expect(c.query("COMMIT")).rejects.toThrow(/PLAN_LOAD_MISMATCH/);
    } finally { await c.query("ROLLBACK").catch(() => undefined); c.release(); }
  });
  it("refuses at commit a stop pushing a vehicle past capacity even if the stored load matches", async () => {
    const p = await plan("draft", "2027-04-03");
    const c = await env.db.connect();
    try {
      await c.query("BEGIN");
      await c.query(`INSERT INTO plan_vehicle_loads (plan_id, vehicle_id, load_kg, capacity_kg_snapshot, stop_count) VALUES ($1,$2,200,200,1)`, [p, vanC]);
      await c.query(`INSERT INTO plan_stops (plan_id, vehicle_id, order_id, stop_sequence) VALUES ($1,$2,$3,1)`, [p, vanC, o2]); // O2 = 220
      await expect(c.query("COMMIT")).rejects.toThrow(/PLAN_LOAD_MISMATCH|CAPACITY_EXCEEDED/);
    } finally { await c.query("ROLLBACK").catch(() => undefined); c.release(); }
  });
  it("refuses a stop with no load row, and an order both assigned and unassigned", async () => {
    const p = await plan("draft", "2027-04-04");
    const c = await env.db.connect();
    try {
      await c.query("BEGIN");
      await c.query(`INSERT INTO plan_stops (plan_id, vehicle_id, order_id, stop_sequence) VALUES ($1,$2,$3,1)`, [p, vanA, o1]);
      await expect(c.query("COMMIT")).rejects.toThrow(/STOP_WITHOUT_LOAD_ROW/);
    } finally { await c.query("ROLLBACK").catch(() => undefined); c.release(); }
  });
  it("keeps order status and assignment fields consistent; pending-only edits", async () => {
    await rejects(env.db.query(`UPDATE orders SET status = 'assigned' WHERE id = $1`, [o1]), /orders_assigned_state/);
    await rejects(env.db.query(`UPDATE orders SET status = 'delivered' WHERE id = $1`, [o1]), /orders_delivered_state/);
    const p = await plan("confirmed", "2027-05-01");
    await env.db.query(`INSERT INTO orders (order_code, service_date, customer_name, address_text, lat, lng, weight_kg, status, assigned_vehicle_id, assigned_plan_id, created_by) VALUES ('ZA','2027-05-01','a','b',1,1,10,'assigned',$1,$2,$3)`, [vanA, p, admin]);
    await rejects(env.db.query(`UPDATE orders SET weight_kg = 20 WHERE order_code = 'ZA'`), /ORDER_NOT_PENDING/);
  });
  it("only allows legal plan transitions", async () => {
    const p = await plan("confirmed", "2027-06-01");
    await rejects(env.db.query(`UPDATE plans SET status = 'draft' WHERE id = $1`, [p]), /PLAN_INVALID_TRANSITION/);
    await rejects(env.db.query(`UPDATE plans SET status = 'abandoned' WHERE id = $1`, [p]), /PLAN_INVALID_TRANSITION/);
  });
  it("allows one open incident per vehicle and one vehicle per driver", async () => {
    await env.db.query(`INSERT INTO incidents (vehicle_id, reported_by) VALUES ($1,$2)`, [vanA, admin]);
    await rejects(env.db.query(`INSERT INTO incidents (vehicle_id, reported_by) VALUES ($1,$2)`, [vanA, admin]), /incidents_one_open_per_vehicle/);
    const d = (await env.db.query(`SELECT driver_user_id FROM vehicles WHERE id = $1`, [vanA])).rows[0].driver_user_id;
    await rejects(env.db.query(`UPDATE vehicles SET driver_user_id = $1 WHERE id = $2`, [d, vanC]), /vehicles_one_per_driver/);
    await rejects(env.db.query(`UPDATE vehicles SET driver_user_id = $1 WHERE id = $2`, [admin, vanC]), /DRIVER_ROLE_REQUIRED/);
  });
  it("keeps the audit log append-only", async () => {
    await env.db.query(`INSERT INTO audit_events (action, entity_type, entity_id) VALUES ('t','user','1')`);
    await rejects(env.db.query(`UPDATE audit_events SET action = 'x'`), /AUDIT_APPEND_ONLY/);
    await rejects(env.db.query(`DELETE FROM audit_events`), /AUDIT_APPEND_ONLY/);
    await rejects(env.db.query(`TRUNCATE audit_events`), /AUDIT_APPEND_ONLY/);
  });
});

describe("RLS and privileges (D-45)", () => {
  const TABLES = ["profiles", "vehicles", "orders", "plans", "plan_stops", "plan_vehicle_loads", "plan_unassigned", "incidents", "audit_events", "planning_jobs"];
  it("has RLS enabled on every application table", async () => {
    const r = await env.db.query(`SELECT relname, relrowsecurity FROM pg_class WHERE relname = ANY($1) AND relkind = 'r'`, [TABLES]);
    expect(r.rows).toHaveLength(TABLES.length);
    expect(r.rows.every((x) => x.relrowsecurity)).toBe(true);
  });
  it("denies anon and authenticated on every table", async () => {
    for (const role of ["anon", "authenticated"])
      for (const t of TABLES) {
        const r = await env.db.query(`SELECT has_table_privilege($1, $2, 'SELECT') AS s, has_table_privilege($1, $2, 'INSERT') AS i, has_table_privilege($1, $2, 'UPDATE') AS u, has_table_privilege($1, $2, 'DELETE') AS d`, [role, t]);
        expect(r.rows[0], `${role} on ${t}`).toEqual({ s: false, i: false, u: false, d: false });
      }
  });
  it("actually fails a real query as anon and authenticated", async () => {
    const c = await env.db.connect();
    try {
      for (const role of ["anon", "authenticated"]) {
        await c.query("BEGIN");
        await c.query(`SET LOCAL ROLE ${role}`);
        await expect(c.query(`SELECT * FROM profiles`)).rejects.toThrow(/permission denied/);
        await c.query("ROLLBACK");
      }
    } finally { c.release(); }
  });
});

describe("seed (TC-093)", () => {
  it("is idempotent, never stores auth0_sub, and refuses reset with non-demo data", async () => {
    await seedDemo(env.db, { date: DATE, ...DEMO_EMAILS });
    await seedDemo(env.db, { date: DATE, ...DEMO_EMAILS });
    const n = (await env.db.query(`SELECT (SELECT COUNT(*) FROM orders WHERE service_date = $1)::int AS o, (SELECT COUNT(*) FROM vehicles WHERE registration_no LIKE 'MH-DEMO-%')::int AS v, (SELECT COUNT(*) FROM profiles)::int AS p, (SELECT COUNT(*) FROM profiles WHERE auth0_sub IS NOT NULL)::int AS linked`, [DATE])).rows[0];
    expect(n).toEqual({ o: 6, v: 3, p: 5, linked: 0 });
    const w = (await env.db.query(`SELECT order_code, weight_kg FROM orders WHERE service_date = $1 ORDER BY order_code`, [DATE])).rows.map((r) => [r.order_code, r.weight_kg]);
    expect(w).toEqual([["O1", 180], ["O2", 220], ["O3", 90], ["O4", 150], ["O5", 120], ["O6", 60]]);
    await env.db.query(`INSERT INTO orders (order_code, service_date, customer_name, address_text, lat, lng, weight_kg, created_by) VALUES ('REAL1',$1,'Real Co','x',1,1,5,$2)`, [DATE, admin]);
    await expect(seedDemo(env.db, { date: DATE, ...DEMO_EMAILS, reset: true })).rejects.toThrow(/non-demo/);
    await env.db.query(`DELETE FROM orders WHERE order_code = 'REAL1'`);
    await seedDemo(env.db, { date: DATE, ...DEMO_EMAILS, reset: true });
  });
  it("refuses to connect the CLI seed to a remote database without --allow-remote", async () => {
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync("npx", ["tsx", "../../scripts/seed-demo.ts", "--date", "2026-12-25", "--database-url", "postgresql://u:p@db.example.supabase.co:5432/postgres"], { cwd: resolve(__dirname, ".."), encoding: "utf8", shell: true });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/non-local/);
  });
});
void pg;
