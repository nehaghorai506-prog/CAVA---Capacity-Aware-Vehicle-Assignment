import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { createPool, type Db } from "../src/db/pool";
import { migrate } from "../src/db/migrate";
import { loadGraph, type GraphFile } from "../src/algorithms/graph";
import { DEMO_EMAILS, seedDemo } from "../src/seed/demo";

export const ISSUER = "https://cava-test.auth0.local/";
export const AUDIENCE = "https://api.cava.test";
export const EMAIL_CLAIM = "https://cava.innoventix.app/claims/email";
export const VERIFIED_CLAIM = "https://cava.innoventix.app/claims/email_verified";
export const DATE = "2026-12-25";
const BASE = process.env.TEST_DATABASE_URL ?? "postgresql://cava:cava_local_only@localhost:54329/cava_test";

export async function freshDatabase(name: string): Promise<string> {
  const admin = new pg.Client({ connectionString: BASE.replace(/\/[^/]+$/, "/postgres") });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  return BASE.replace(/\/[^/]+$/, `/${name}`);
}

export const keys = await (async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test-1", alg: "RS256", use: "sig" } as JWK;
  const other = await generateKeyPair("RS256");
  return { privateKey, otherPrivate: other.privateKey, jwks: createLocalJWKSet({ keys: [jwk] }) };
})();

export async function token(opts: { sub: string; email?: string; verified?: boolean; exp?: string | number; aud?: string; iss?: string; wrongKey?: boolean; extra?: Record<string, unknown> }): Promise<string> {
  const claims: Record<string, unknown> = { ...(opts.extra ?? {}) };
  if (opts.email !== undefined) claims[EMAIL_CLAIM] = opts.email;
  if (opts.verified !== undefined) claims[VERIFIED_CLAIM] = opts.verified;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test-1" })
    .setSubject(opts.sub).setIssuer(opts.iss ?? ISSUER).setAudience(opts.aud ?? AUDIENCE)
    .setIssuedAt().setExpirationTime(opts.exp ?? "1h")
    .sign(opts.wrongKey ? keys.otherPrivate : keys.privateKey);
}

export interface Env {
  app: FastifyInstance; db: Db; ids: Record<string, string>;
  tok: Record<"admin" | "coordinator" | "driverA" | "driverB" | "driverC", string>;
  call: (method: string, url: string, tok?: string | null, body?: unknown) => Promise<{ status: number; body: any; headers: Record<string, unknown> }>;
  close: () => Promise<void>;
}

export async function makeEnv(dbName: string, seed = true, extra: { userinfo?: import("../src/services/auth").UserinfoFetcher; graphPath?: string; region?: import("../src/seed/demo").DemoRegion } = {}): Promise<Env> {
  const url = await freshDatabase(dbName);
  const db = createPool(url);
  await migrate(db, resolve(__dirname, "../../../supabase/migrations"));
  const ids = seed ? await seedDemo(db, { date: DATE, ...DEMO_EMAILS, region: extra.region }) : {};
  const config = loadConfig({
    NODE_ENV: "test", DATABASE_URL: url, AUTH0_DOMAIN: "cava-test.auth0.local", AUTH0_AUDIENCE: AUDIENCE,
    CORS_ORIGIN: "http://localhost:3000", LOG_LEVEL: "silent",
  } as NodeJS.ProcessEnv);
  const graph = loadGraph(JSON.parse(readFileSync(extra.graphPath ?? resolve(__dirname, "../../../data/graphs/demo-grid-v1.json"), "utf8")) as GraphFile);
  const { app } = await buildApp({ config, db, graph, jwks: keys.jwks, userinfo: extra.userinfo });
  await app.ready();
  const mk = (n: string, email: string) => token({ sub: `google-oauth2|${n}`, email, verified: true });
  const tok = {
    admin: await mk("admin", DEMO_EMAILS.adminEmail), coordinator: await mk("coord", DEMO_EMAILS.coordinatorEmail),
    driverA: await mk("drva", DEMO_EMAILS.driverAEmail), driverB: await mk("drvb", DEMO_EMAILS.driverBEmail), driverC: await mk("drvc", DEMO_EMAILS.driverCEmail),
  };
  const call: Env["call"] = async (method, u, tk, body) => {
    const res = await app.inject({
      method: method as "GET", url: `/api/v1${u}`,
      headers: { ...(tk ? { authorization: `Bearer ${tk}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      payload: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let parsed: any = null;
    try { parsed = res.body ? JSON.parse(res.body) : null; } catch { parsed = res.body; }
    return { status: res.statusCode, body: parsed, headers: res.headers };
  };
  return { app, db, ids, tok, call, close: async () => { await app.close(); await db.end(); } };
}
export async function confirmedPlan(env: Env, seed = 20261225) {
  const s = await env.call("POST", "/plans/suggest", env.tok.coordinator, { serviceDate: DATE, seed });
  if (s.status !== 201) throw new Error(`suggest failed ${JSON.stringify(s.body)}`);
  const c = await env.call("POST", `/plans/${s.body.data.planId}/confirm`, env.tok.coordinator, { version: s.body.data.version });
  if (c.status !== 200) throw new Error(`confirm failed ${JSON.stringify(c.body)}`);
  return c.body.data;
}