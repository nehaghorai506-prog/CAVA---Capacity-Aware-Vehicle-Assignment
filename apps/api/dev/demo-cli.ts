// CAVA demo director: run while you record the coordinator screen.
//
//   pnpm --filter @cava/api demo -- fresh            wipe every plan, order and incident, then seed fresh Kolkata orders
//   pnpm --filter @cava/api demo -- run              step-by-step live demo (drivers act from here, you act in the UI)
//   pnpm --filter @cava/api demo -- status           print today's orders, plans and incidents
//
/* eslint-disable @typescript-eslint/no-explicit-any -- loose JSON from the API in a dev tool */
// It talks to the same API the browser uses (http://localhost:8080 by default), with real Auth0 tokens for the
// three email/password drivers, so every driver action reaches the coordinator screen over the WebSocket.
// Uses apps/api/.env.hosted for the database, and .secrets/test-user-password.txt for the shared driver password.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { chromium } from "@playwright/test";
import { createPool, type Db } from "../src/db/pool";
import { seedDemo, type DemoRegion } from "../src/seed/demo";

const ROOT = resolve(import.meta.dirname, "../../..");
const API = process.env.CAVA_API ?? "http://localhost:8080/api/v1";
const WEB = process.env.CAVA_WEB ?? "http://localhost:3000";
const ENV_FILE = resolve(ROOT, "apps/api", process.env.CAVA_ENV_FILE ?? ".env.hosted");
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const PEOPLE = {
  admin: "sambit.official2006@gmail.com",
  coordinator: "cdevargho@gmail.com",
  coordinator2: "devarghochakraborty7@gmail.com",
  driverA: "cdevargho+driver1@gmail.com",
  driverB: "cdevargho+driver2@gmail.com",
  driverC: "cdevargho+driver3@gmail.com",
};

/* ------------------------------------------------------------------ output */
const B = "\x1b[1m", D = "\x1b[2m", R = "\x1b[0m";
const say = (s: string) => console.log(s);
const step = (n: number, title: string) => say(`\n${B}── ${n}. ${title}${R}`);
const ok = (s: string) => say(`   ✓ ${s}`);
const info = (s: string) => say(`   ${D}${s}${R}`);
const fail = (s: string) => say(`   ✗ ${s}`);

/* ------------------------------------------------------------------ database */
function db(): Db {
  const m = /^DATABASE_URL=(.*)$/m.exec(readFileSync(ENV_FILE, "utf8"));
  if (!m) throw new Error(`DATABASE_URL missing in ${ENV_FILE}`);
  return createPool(m[1]!.trim());
}

async function wipeAndSeed(pool: Db, date: string, region: DemoRegion) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("DELETE FROM plan_stops");
    await c.query("DELETE FROM plan_unassigned");
    await c.query("DELETE FROM plan_vehicle_loads");
    await c.query("UPDATE incidents SET plan_id = NULL");
    await c.query("DELETE FROM incidents");
    await c.query("DELETE FROM planning_jobs");
    const o = await c.query("DELETE FROM orders");
    const p = await c.query("DELETE FROM plans");
    await c.query("UPDATE vehicles SET status = 'available' WHERE status = 'breakdown'");
    await c.query("COMMIT");
    ok(`removed ${o.rowCount} orders and ${p.rowCount} plans (audit history is kept; it is append-only)`);
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  await seedDemo(pool, {
    date, region, adminEmail: PEOPLE.admin, coordinatorEmail: PEOPLE.coordinator, extraCoordinatorEmails: [PEOPLE.coordinator2],
    driverAEmail: PEOPLE.driverA, driverBEmail: PEOPLE.driverB, driverCEmail: PEOPLE.driverC,
  });
  ok(`seeded 6 fresh ${region} orders for ${date} (820 kg) and the fleet Van A 500 kg, Van B 300 kg, Auto C 200 kg`);
}

async function status(pool: Db, date: string) {
  const orders = (await pool.query(
    `SELECT o.order_code, o.weight_kg, o.status, v.name AS vehicle, o.address_text FROM orders o LEFT JOIN vehicles v ON v.id = o.assigned_vehicle_id
      WHERE o.service_date = $1 ORDER BY o.order_code`, [date])).rows;
  const plans = (await pool.query(`SELECT version_no, status, trigger_type, served_count, unassigned_count FROM plans WHERE service_date = $1 ORDER BY version_no`, [date])).rows;
  const inc = (await pool.query(`SELECT v.name, i.status FROM incidents i JOIN vehicles v ON v.id = i.vehicle_id ORDER BY i.reported_at`)).rows;
  console.table(orders);
  if (plans.length) console.table(plans); else info("no plans yet");
  if (inc.length) console.table(inc); else info("no incidents");
}

/** Waits until the database shows a confirmed plan newer than `afterVersion`. */
async function waitForConfirmed(pool: Db, date: string, afterVersion: number, label: string): Promise<number> {
  info(`waiting for you to ${label} in the browser… (Ctrl+C to stop)`);
  for (;;) {
    const r = (await pool.query(`SELECT version_no FROM plans WHERE service_date = $1 AND status = 'confirmed'`, [date])).rows[0];
    if (r && r.version_no > afterVersion) { ok(`plan v${r.version_no} confirmed`); return r.version_no; }
    await new Promise((s) => setTimeout(s, 1500));
  }
}

/* ------------------------------------------------------------------ real Auth0 tokens for drivers */
async function driverToken(email: string, password: string): Promise<string> {
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${WEB}/login`);
    await page.getByRole("button", { name: "or use email" }).click();
    await page.getByRole("button", { name: "Sign in with email" }).click();
    await page.waitForURL(/auth0\.com/, { timeout: 30000 });
    await page.locator('input[name="username"], input[name="email"]').first().fill(email);
    const pw = page.locator('input[name="password"]');
    if (!(await pw.isVisible().catch(() => false))) await page.getByRole("button", { name: /continue/i }).first().click();
    await pw.fill(password);
    await page.locator('button[type="submit"]:visible').first().click();
    await page.waitForURL(/localhost:3000\/drive/, { timeout: 60000 });
    for (let i = 0; i < 40; i++) {
      const tok = await page.evaluate(() => {
        for (const k of Object.keys(localStorage)) if (k.startsWith("@@auth0spajs@@") && !k.includes("@@user@@")) {
          try { const v = JSON.parse(localStorage.getItem(k)!); if (v?.body?.access_token) return v.body.access_token as string; } catch { /* next */ }
        }
        return null;
      });
      if (tok) return tok;
      await page.waitForTimeout(250);
    }
    throw new Error("signed in, but no access token was cached");
  } finally { await browser.close(); }
}

async function call<T = any>(tok: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${tok}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
}

async function deliverNext(tok: string, who: string, date: string): Promise<void> {
  const v = (await call(tok, "GET", `/driver/stops?serviceDate=${date}`)).body.data;
  const next = v?.stops?.find((s: any) => s.status !== "delivered");
  if (!next) { fail(`${who} (${v?.vehicle?.name ?? "no vehicle"}) has no undelivered stop`); return; }
  const r = await call(tok, "POST", `/orders/${next.orderId}/delivered`, {});
  if (r.status === 200) ok(`${who} on ${v.vehicle.name} marked ${next.orderCode} (${next.customerName}, ${next.addressText}) delivered`);
  else fail(`${who}: ${r.status} ${r.body?.error?.code} ${r.body?.error?.message}`);
}

/* ------------------------------------------------------------------ the run */
async function run(pool: Db, date: string, rl: ReturnType<typeof createInterface>) {
  const pause = async (q: string) => { await rl.question(`   ${B}▶ ${q}${R} [Enter] `); };
  const password = readFileSync(resolve(ROOT, ".secrets/test-user-password.txt"), "utf8");

  step(0, "Check the stack");
  const h = (await fetch(`${API}/health/ready`).then((r) => r.json()).catch(() => null)) as { status: string; checks: Record<string, string> } | null;
  if (!h) { fail(`API not reachable at ${API}. Start it: pnpm --filter @cava/api dev:hosted`); return; }
  ok(`API ${h.status}: postgres ${h.checks.postgres}, redis ${h.checks.redis}, road graph ${h.checks.graph}`);
  const web = await fetch(`${WEB}/login`).then((r) => r.status).catch(() => 0);
  if (web !== 200) { fail(`web not reachable at ${WEB}. Start it: pnpm --filter @cava/web dev`); return; }
  ok(`web ${WEB} up`);

  step(1, "Sign the three drivers in through Auth0 (email and password)");
  const [tA, tB, tC] = await Promise.all([driverToken(PEOPLE.driverA, password), driverToken(PEOPLE.driverB, password), driverToken(PEOPLE.driverC, password)]);
  for (const [t, n] of [[tA, "Ravi"], [tB, "Meera"], [tC, "Arjun"]] as const) {
    const me = (await call(t, "GET", "/me")).body.data;
    ok(`${n}: ${me.email} → ${me.vehicle?.name ?? "no vehicle"}`);
  }

  step(2, "Coordinator: plan and confirm (you, in the browser)");
  info(`open ${WEB}, sign in with Google as ${PEOPLE.coordinator}`);
  info("Dashboard → Suggest plan → Allocation: try Move order onto Auto C past 200 kg (refused) → Confirm plan");
  const v1 = await waitForConfirmed(pool, date, 0, "confirm the first plan");
  await status(pool, date);

  step(3, "Ravi delivers his first stop (watch the dashboard update live)");
  await pause("deliver now");
  await deliverNext(tA, "Ravi", date);

  step(4, "Meera's Van B breaks down (watch the hazard alert appear live)");
  await pause("report the breakdown now");
  const vb = (await call(tB, "GET", `/driver/stops?serviceDate=${date}`)).body.data.vehicle;
  const bd = await call(tB, "POST", `/vehicles/${vb.id}/breakdown`, { note: "Clutch failed near Sealdah" });
  if (bd.status === 200) ok(`Van B breakdown reported; ${bd.body.data.releasedOrderIds.length} orders back to pending`);
  else fail(`${bd.status} ${bd.body?.error?.code}`);

  step(5, "Coordinator: re-plan and confirm (you, in the browser)");
  info("Dashboard → Re-plan → check the Unassigned order and its reason → Confirm plan");
  await waitForConfirmed(pool, date, v1, "confirm the re-plan");
  await status(pool, date);

  step(6, "Arjun delivers on Auto C, Ravi delivers again");
  await pause("deliver now");
  await deliverNext(tC, "Arjun", date);
  await deliverNext(tA, "Ravi", date);

  step(7, "Coordinator: Breakdown → Mark repaired (you, in the browser)");
  info("waiting for the incident to be resolved…");
  for (;;) {
    const open = (await pool.query(`SELECT 1 FROM incidents WHERE status = 'open'`)).rowCount;
    if (!open) { ok("Van B is repaired and available"); break; }
    await new Promise((s) => setTimeout(s, 1500));
  }
  await status(pool, date);
  say(`\n${B}Demo complete.${R}`);
}

async function main() {
  const cmd = process.argv.slice(2).filter((a) => a !== "--")[0] ?? "run";
  const region = (process.env.CAVA_REGION ?? "kolkata") as DemoRegion;
  const date = process.env.CAVA_DATE ?? today();
  const pool = db();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (cmd === "fresh") {
      say(`${B}Fresh start for ${date} (${region}).${R} This deletes every order, plan and incident in the database at ${ENV_FILE.split(/[\\/]/).pop()}.`);
      const yes = process.argv.includes("--yes") || (await rl.question("   Type DELETE to continue: ")).trim() === "DELETE";
      if (!yes) { info("nothing changed"); return; }
      await wipeAndSeed(pool, date, region);
      await status(pool, date);
    } else if (cmd === "status") await status(pool, date);
    else if (cmd === "run") await run(pool, date, rl);
    else say("usage: demo fresh [--yes] | demo run | demo status");
  } finally { rl.close(); await pool.end(); }
}

main().catch((e) => { console.error(e); process.exit(1); });
