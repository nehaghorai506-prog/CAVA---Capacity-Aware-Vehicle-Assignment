import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { DATE, confirmedPlan, makeEnv, token, type Env } from "./helpers";
import { DEMO_EMAILS } from "../src/seed/demo";

let env: Env;
let url: string;
beforeAll(async () => {
  env = await makeEnv("cava_t_ws");
  await env.app.listen({ port: 0, host: "127.0.0.1" });
  const addr = env.app.server.address();
  url = `ws://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}/api/v1/ws`;
});
afterAll(async () => { await env.close(); });

interface Client { ws: WebSocket; msgs: any[]; closed: Promise<number>; hello: Promise<any> }
function connect(tok: string | null, opts: { sendAuth?: boolean } = {}): Client {
  const ws = new WebSocket(url);
  const msgs: any[] = [];
  let resolveHello!: (m: any) => void;
  const hello = new Promise<any>((r) => { resolveHello = r; });
  const closed = new Promise<number>((r) => ws.on("close", (code) => r(code)));
  ws.on("message", (d) => { const m = JSON.parse(d.toString()); msgs.push(m); if (m.type === "hello") resolveHello(m); });
  ws.on("open", () => { if (opts.sendAuth !== false && tok) ws.send(JSON.stringify({ type: "auth", token: tok })); });
  return { ws, msgs, closed, hello };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const types = (c: Client) => c.msgs.map((m) => m.type);

describe("WebSocket auth and scoping (TC-060..TC-062)", () => {
  it("authenticates with the first frame, and a driver hello carries only their vehicle", async () => {
    const c = connect(env.tok.coordinator);
    const h = await c.hello;
    expect(h).toMatchObject({ role: "coordinator", vehicleId: null, protocolVersion: 1 });
    const d = connect(env.tok.driverA);
    const hd = await d.hello;
    expect(hd.role).toBe("driver");
    expect(hd.vehicleId).toBe(env.ids.vanA);
    d.ws.send(JSON.stringify({ type: "heartbeat", t: 123 }));
    await wait(150);
    expect(d.msgs.find((m) => m.type === "heartbeat")).toMatchObject({ t: 123 });
    c.ws.close(); d.ws.close();
  });
  it("closes 4401 for a bad token, 4403 for an unprovisioned user, 4400 for a second auth frame", async () => {
    const bad = connect("garbage");
    expect(await bad.closed).toBe(4401);
    const stranger = connect(await token({ sub: "google-oauth2|zz", email: "stranger@example.com", verified: true }));
    expect(await stranger.closed).toBe(4403);
    const twice = connect(env.tok.admin);
    await twice.hello;
    twice.ws.send(JSON.stringify({ type: "auth", token: env.tok.admin }));
    expect(await twice.closed).toBe(4400);
  });
  it("closes 4408 when no auth frame arrives within 5 seconds", async () => {
    const idle = connect(null, { sendAuth: false });
    expect(await idle.closed).toBe(4408);
  }, 15000);

  it("delivers events only to the right rooms", async () => {
    const coord = connect(env.tok.coordinator);
    const a = connect(env.tok.driverA);
    const b = connect(env.tok.driverB);
    const c = connect(env.tok.driverC);
    await Promise.all([coord.hello, a.hello, b.hello, c.hello]);

    const plan = await confirmedPlan(env);
    await wait(200);
    expect(types(coord)).toEqual(expect.arrayContaining(["plan.draft.updated", "plan.confirmed"]));
    for (const d of [a, b, c]) {
      expect(types(d)).not.toContain("plan.draft.updated");
      const conf = d.msgs.find((m) => m.type === "plan.confirmed");
      expect(conf, "driver gets own plan.confirmed").toBeTruthy();
      const vid = d === a ? env.ids.vanA : d === b ? env.ids.vanB : env.ids.autoC;
      expect(conf.payload.vehicleId).toBe(vid);
      const own = plan.vehicles.find((v: any) => v.vehicleId === vid).stops.map((s: any) => s.orderCode).sort();
      expect(conf.payload.stops.map((s: any) => s.orderCode).sort()).toEqual(own);
    }

    // find an order on Van A and deliver it as driver A
    const ordA = plan.vehicles.find((v: any) => v.vehicleId === env.ids.vanA).stops[0];
    [a, b, c, coord].forEach((x) => (x.msgs.length = 0));
    const r = await env.call("POST", `/orders/${ordA.orderId}/delivered`, env.tok.driverA, {});
    expect(r.status).toBe(200);
    await wait(200);
    expect(types(coord)).toContain("order.delivered");
    expect(types(a)).toContain("order.delivered");
    expect(types(b)).not.toContain("order.delivered");
    expect(types(c)).not.toContain("order.delivered");

    // breakdown on Van B reaches Van B's driver and the workspace only
    [a, b, c, coord].forEach((x) => (x.msgs.length = 0));
    await env.call("POST", `/vehicles/${env.ids.vanB}/breakdown`, env.tok.driverB, { note: "flat" });
    await wait(200);
    expect(types(b)).toContain("vehicle.breakdown");
    expect(types(coord)).toContain("vehicle.breakdown");
    expect(types(a)).not.toContain("vehicle.breakdown");
    expect(types(c)).not.toContain("vehicle.breakdown");
    const driverPayload = b.msgs.find((m) => m.type === "vehicle.breakdown").payload;
    expect(driverPayload.releasedOrderIds).toBeUndefined();

    // no frame ever carries another vehicle's customer data to a driver socket
    for (const d of [a, c]) expect(JSON.stringify(d.msgs)).not.toMatch(/Van B|customerName/);

    // relinking closes the old driver socket with 4003 after resync.required
    [a].forEach((x) => (x.msgs.length = 0));
    const closedA = a.closed;
    const unlink = await env.call("PUT", `/vehicles/${env.ids.vanA}/driver`, env.tok.admin, { driverUserId: null });
    expect(unlink.status).toBe(200);
    expect(await closedA).toBe(4003);
    expect(types(a)).toContain("resync.required");
    for (const x of [coord, b, c]) x.ws.close();
  });

  it("closes a disabled user's socket", async () => {
    const t = env.tok.coordinator;
    const sock = connect(t);
    await sock.hello;
    const users = (await env.call("GET", "/users", env.tok.admin)).body.data;
    const u = users.find((x: any) => x.email === DEMO_EMAILS.coordinatorEmail);
    await env.call("PATCH", `/users/${u.id}`, env.tok.admin, { isActive: false, version: u.version });
    expect(await sock.closed).toBe(4003);
    const again = connect(t);
    expect(await again.closed).toBe(4403);
    void DATE;
  });
});
