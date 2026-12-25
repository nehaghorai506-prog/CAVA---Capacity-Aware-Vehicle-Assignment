import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEMO_EMAILS } from "../src/seed/demo";
import { AUDIENCE, ISSUER, makeEnv, token, type Env } from "./helpers";

let env: Env;
beforeAll(async () => { env = await makeEnv("cava_t_auth"); });
afterAll(async () => { await env.close(); });

describe("Auth0 token verification (TC-001..TC-006)", () => {
  it("requires a bearer token", async () => {
    const r = await env.call("GET", "/me");
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
    expect(r.body.error.requestId).toBeTruthy();
    expect(r.headers["x-request-id"]).toBe(r.body.error.requestId);
  });
  it("rejects garbage, wrong signature, wrong audience, wrong issuer", async () => {
    expect((await env.call("GET", "/me", "not-a-jwt")).body.error.code).toBe("TOKEN_INVALID");
    const t = (o: Parameters<typeof token>[0]) => token({ email: DEMO_EMAILS.adminEmail, verified: true, ...o });
    expect((await env.call("GET", "/me", await t({ sub: "google-oauth2|x", wrongKey: true }))).body.error.code).toBe("TOKEN_INVALID");
    expect((await env.call("GET", "/me", await t({ sub: "google-oauth2|x", aud: "https://other" }))).body.error.code).toBe("TOKEN_INVALID");
    expect((await env.call("GET", "/me", await t({ sub: "google-oauth2|x", iss: "https://evil.example/" }))).body.error.code).toBe("TOKEN_INVALID");
  });
  it("rejects an expired token", async () => {
    const r = await env.call("GET", "/me", await token({ sub: "google-oauth2|x", email: DEMO_EMAILS.adminEmail, verified: true, exp: Math.floor(Date.now() / 1000) - 600 }));
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("TOKEN_EXPIRED");
  });
  it("does not trust unverified or missing email, or unknown users", async () => {
    expect((await env.call("GET", "/me", await token({ sub: "google-oauth2|u1", email: DEMO_EMAILS.adminEmail, verified: false }))).body.error.code).toBe("EMAIL_NOT_VERIFIED");
    expect((await env.call("GET", "/me", await token({ sub: "google-oauth2|u2" }))).body.error.code).toBe("EMAIL_CLAIM_MISSING");
    const r = await env.call("GET", "/me", await token({ sub: "google-oauth2|u3", email: "stranger@example.com", verified: true }));
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("USER_NOT_PROVISIONED");
    const linked = await env.db.query(`SELECT COUNT(*)::int AS n FROM profiles WHERE auth0_sub IS NOT NULL`);
    expect(linked.rows[0].n).toBe(0);
  });
  it("links the first verified sign-in by email, case-insensitively, once", async () => {
    const t = await token({ sub: "google-oauth2|drv-a", email: DEMO_EMAILS.driverAEmail.toUpperCase(), verified: true });
    const r = await env.call("GET", "/me", t);
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ role: "driver", authLinked: true, vehicle: { name: "Van A" } });
    const again = await env.call("GET", "/me", await token({ sub: "google-oauth2|drv-a" })); // email claim not needed once linked
    expect(again.status).toBe(200);
    const other = await env.call("GET", "/me", await token({ sub: "google-oauth2|someone-else", email: DEMO_EMAILS.driverAEmail, verified: true }));
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe("ACCOUNT_LINK_CONFLICT");
  });
  it("takes the role from CAVA profiles, never from Auth0 claims", async () => {
    const t = await token({ sub: "google-oauth2|drv-b", email: DEMO_EMAILS.driverBEmail, verified: true, extra: { role: "admin", "https://cava.innoventix.app/claims/role": "admin" } });
    const me = await env.call("GET", "/me", t);
    expect(me.body.data.role).toBe("driver");
    expect((await env.call("GET", "/users", t)).status).toBe(403);
  });
  it("blocks disabled users on the next request and protects the last admin (TC-072)", async () => {
    const admin = await env.call("GET", "/me", env.tok.admin);
    const self = admin.body.data;
    const list = (await env.call("GET", "/users", env.tok.admin)).body.data;
    const adminRow = list.find((u: any) => u.id === self.id);
    const last = await env.call("PATCH", `/users/${self.id}`, env.tok.admin, { isActive: false, version: adminRow.version });
    expect(last.status).toBe(409);
    expect(last.body.error.code).toBe("LAST_ADMIN");
    const c = list.find((u: any) => u.email === DEMO_EMAILS.coordinatorEmail);
    await env.call("GET", "/me", env.tok.coordinator);
    const fresh = (await env.call("GET", "/users", env.tok.admin)).body.data.find((u: any) => u.id === c.id);
    const off = await env.call("PATCH", `/users/${c.id}`, env.tok.admin, { isActive: false, version: fresh.version });
    expect(off.status).toBe(200);
    const blocked = await env.call("GET", "/dashboard?serviceDate=2026-12-25", env.tok.coordinator);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("USER_DISABLED");
  });
  it("answers health without auth and never leaks internals (API-070/071)", async () => {
    const live = await env.call("GET", "/health/live");
    expect(live.body.status).toBe("ok");
    const ready = await env.call("GET", "/health/ready");
    expect(ready.status).toBe(200);
    expect(ready.body.checks.postgres).toBe("ok");
    expect(ready.body.checks.graph).toBe("ok");
    expect(ready.body.status).toBe("degraded"); // no Redis in this test app
    expect(JSON.stringify(ready.body)).not.toMatch(/postgres(ql)?:\/\//);
  });
  it("applies the CORS allowlist and no-store caching", async () => {
    const ok = await env.app.inject({ method: "OPTIONS", url: "/api/v1/me", headers: { origin: "http://localhost:3000", "access-control-request-method": "GET" } });
    expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    const bad = await env.app.inject({ method: "OPTIONS", url: "/api/v1/me", headers: { origin: "https://evil.example", "access-control-request-method": "GET" } });
    expect(bad.headers["access-control-allow-origin"]).toBeUndefined();
    const me = await env.call("GET", "/me", env.tok.admin);
    expect(me.headers["cache-control"]).toBe("no-store");
    void ISSUER; void AUDIENCE;
  });
});

describe("email from Auth0 /userinfo when the token has no email claim", () => {
  it("links the first sign-in using the verified userinfo email, and still refuses unverified ones", async () => {
    const e = await makeEnv("cava_t_auth_ui", true, {
      userinfo: async (tok) => (tok.length > 0 ? { email: DEMO_EMAILS.coordinatorEmail, email_verified: true } : null),
    });
    try {
      const ok = await e.call("GET", "/me", await token({ sub: "google-oauth2|ui-1" }));
      expect(ok.status).toBe(200);
      expect(ok.body.data.role).toBe("coordinator");
    } finally { await e.close(); }
    const e2 = await makeEnv("cava_t_auth_ui2", true, { userinfo: async () => ({ email: DEMO_EMAILS.adminEmail, email_verified: false }) });
    try {
      const bad = await e2.call("GET", "/me", await token({ sub: "google-oauth2|ui-2" }));
      expect(bad.body.error.code).toBe("EMAIL_NOT_VERIFIED");
    } finally { await e2.close(); }
  });
});