import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import type { JWTVerifyGetKey } from "jose";
import { ZodError, type ZodTypeAny, z } from "zod";
import {
  API_PREFIX, AppError, ERROR_STATUS, breakdownSchema, deliveredSchema, driverLinkSchema, moveSchema, orderCreateSchema, orderPatchSchema,
  repairSchema, serviceDate as serviceDateSchema, suggestSchema, userCreateSchema, userPatchSchema, uuid, vehicleCreateSchema, vehiclePatchSchema,
  versionBodySchema, type ErrorCode, type UserRole,
} from "@cava/shared";
import type { Config } from "./config";
import type { Actor, Ctx } from "./context";
import type { Db } from "./db/pool";
import type { Graph } from "./algorithms/graph";
import { createCache, type Cache } from "./services/redis";
import { RateLimiter } from "./services/rate-limit";
import { createRemoteJWKSet } from "jose";
import { createVerifier, remoteJwks, resolveActor, type UserinfoFetcher } from "./services/auth";
import { createHub } from "./ws/hub";
import { todayIST, ORDER_SELECT } from "./domain/common";
import { createUser, getUser, listUsers, patchUser } from "./domain/users";
import { createVehicle, getVehicle, listVehicles, patchVehicle, setVehicleDriver } from "./domain/vehicles";
import { createOrder, deleteOrder, listOrders, patchOrder } from "./domain/orders";
import { compareDto, confirmPlan, currentPlans, discardPlan, loadPlan, movePlan, suggestPlan } from "./domain/plans";
import { driverView, markDelivered, markRepaired, reportBreakdown } from "./domain/driver";
import { routeFor, traceFor } from "./domain/routing";
import { dashboard } from "./domain/dashboard";

export interface AppDeps {
  config: Config;
  db: Db;
  graph: Graph | null;
  graphError?: string | null;
  cache?: Cache;
  jwks?: JWTVerifyGetKey;
  userinfo?: UserinfoFetcher;
  version?: string;
}

declare module "fastify" {
  interface FastifyRequest { actor: Actor | null }
}

function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join(".") || "_"] ??= i.message;
  throw new AppError("VALIDATION_FAILED", "Some fields are not valid.", { fields });
}

const idParam = (v: unknown): string => {
  const r = uuid.safeParse(v);
  if (!r.success) throw new AppError("NOT_FOUND", "Not found.");
  return r.data;
};
const dateQuery = (v: unknown, fallback?: string): string => {
  if (v === undefined && fallback) return fallback;
  const r = serviceDateSchema.safeParse(v);
  if (!r.success) throw new AppError("VALIDATION_FAILED", "serviceDate must be a real date as YYYY-MM-DD.", { fields: { serviceDate: "Use YYYY-MM-DD" } });
  return r.data;
};

export async function buildApp(deps: AppDeps): Promise<{ app: FastifyInstance; ctx: Ctx }> {
  const { config, db } = deps;
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: { paths: ["req.headers.authorization", "req.headers.cookie", "headers.authorization", "token", "*.token", "*.password"], censor: "[redacted]" },
    },
    genReqId: (req) => (typeof req.headers["x-request-id"] === "string" && /^[\w-]{8,64}$/.test(req.headers["x-request-id"]) ? req.headers["x-request-id"] : randomUUID()),
    bodyLimit: config.BODY_LIMIT_BYTES,
    trustProxy: true,
  });

  const cache = deps.cache ?? createCache(config.REDIS_URL, app.log);
  const hub = createHub(app.log);
  const limiter = new RateLimiter(cache);
  const verify = deps.jwks || config.authConfigured
    ? createVerifier({
        issuer: config.AUTH_DEV_ISSUER ?? `https://${config.AUTH0_DOMAIN}/`, audience: config.AUTH0_AUDIENCE, emailClaim: config.AUTH0_EMAIL_CLAIM,
        emailVerifiedClaim: config.AUTH0_EMAIL_VERIFIED_CLAIM, jwks: deps.jwks ?? (config.AUTH_DEV_JWKS_URL ? createRemoteJWKSet(new URL(config.AUTH_DEV_JWKS_URL), { cooldownDuration: 1000 }) : remoteJwks(config.AUTH0_DOMAIN)),
      })
    : async () => { throw new AppError("SERVICE_UNAVAILABLE", "Sign-in is not configured on this server yet."); };

  const ctx: Ctx = { db, config, graph: deps.graph, graphError: deps.graphError ?? null, hub, limiter, cache, verify, userinfo: deps.userinfo, log: app.log };

  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id", "Retry-After"],
    credentials: false,
    maxAge: 600,
  });

  app.decorateRequest("actor", null);
  app.addHook("onRequest", async (req, reply) => {
    reply.header("X-Request-Id", req.id);
    reply.header("Cache-Control", "no-store");
    reply.header("X-Content-Type-Options", "nosniff");
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string; validation?: unknown }, req, reply) => {
    let code: ErrorCode = "INTERNAL_ERROR";
    let message = "Something went wrong on our side. Try again.";
    let details: Record<string, unknown> | undefined;
    let status = 500;
    if (err instanceof AppError) {
      code = err.code; message = err.message; details = err.details; status = err.status;
    } else if (err instanceof ZodError) {
      code = "VALIDATION_FAILED"; message = "Some fields are not valid."; status = 422;
      details = { fields: Object.fromEntries(err.issues.map((i) => [i.path.join(".") || "_", i.message])) };
    } else if (err.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") {
      code = "UNSUPPORTED_MEDIA_TYPE"; message = "Send JSON with Content-Type: application/json."; status = 415;
    } else if (err.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      code = "BAD_REQUEST"; message = "The request body is too large."; status = 413;
    } else if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
      code = "BAD_REQUEST"; message = "The request could not be read."; status = 400;
    } else {
      const pg = err as { code?: string; message?: string };
      if (pg.code === "23514" && pg.message?.startsWith("CAPACITY_EXCEEDED")) { code = "CAPACITY_EXCEEDED"; message = "A vehicle would be over capacity. Nothing was saved."; status = 422; }
      else req.log.error({ err: { message: err.message, code: pg.code, stack: err.stack } }, "unhandled_error");
    }
    if (status === 429 && details?.retryAfterS) reply.header("Retry-After", String(details.retryAfterS));
    void ERROR_STATUS;
    reply.status(status).send({ error: { code, message, ...(details ? { details } : {}), requestId: req.id } });
  });
  app.setNotFoundHandler((req, reply) => {
    reply.status(404).send({ error: { code: "NOT_FOUND", message: "Not found.", requestId: req.id } });
  });

  /* ---------------- auth helpers ---------------- */
  async function authenticate(req: FastifyRequest): Promise<Actor> {
    const h = req.headers.authorization;
    if (!h) throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
    const m = /^Bearer (.+)$/.exec(h);
    if (!m) throw new AppError("TOKEN_INVALID", "The sign-in token is not valid.");
    const t = await ctx.verify(m[1]!);
    return resolveActor(ctx, t, req.id);
  }
  hub.attach(app.server, async (token) => resolveActor(ctx, await ctx.verify(token)));

  type Handler = (req: FastifyRequest, reply: FastifyReply, actor: Actor) => Promise<unknown>;
  function route(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, roles: UserRole[] | "any", handler: Handler, opts: { status?: number; limit?: [string, number, number] } = {}) {
    app.route({
      method, url: `${API_PREFIX}${path}`,
      handler: async (req, reply) => {
        await limiter.hit(`ip:${req.ip}`, 600, 60);
        const actor = await authenticate(req);
        req.actor = actor;
        if (roles !== "any" && !roles.includes(actor.role)) throw new AppError("FORBIDDEN", "You do not have access to this action.");
        if (method !== "GET") await limiter.hit(`w:${actor.id}`, 120, 60);
        if (opts.limit) await limiter.hit(`${opts.limit[0]}:${actor.id}`, opts.limit[1], opts.limit[2]);
        const out = await handler(req, reply, actor);
        return reply.status(opts.status ?? 200).send(out);
      },
    });
  }
  const STAFF: UserRole[] = ["admin", "coordinator"];
  const body = (req: FastifyRequest) => req.body ?? {};
  const q = (req: FastifyRequest) => (req.query ?? {}) as Record<string, string | undefined>;
  const p = (req: FastifyRequest) => req.params as Record<string, string>;
  const ok = (data: unknown, meta?: unknown) => (meta ? { data, meta } : { data });

  /* ---------------- health ---------------- */
  app.get(`${API_PREFIX}/health/live`, async () => ({ status: "ok", service: "cava-api", version: deps.version ?? "0.1.0", time: new Date().toISOString() }));
  app.get(`${API_PREFIX}/health/ready`, async (_req, reply) => {
    let pgOk = true;
    try { await Promise.race([db.query("SELECT 1"), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 1000))]); } catch { pgOk = false; }
    const redis = await cache.ping();
    const graph = ctx.graph ? "ok" : "fail";
    const status = !pgOk ? "fail" : redis === "ok" && graph === "ok" ? "ok" : "degraded";
    return reply.status(pgOk ? 200 : 503).send({ status, checks: { postgres: pgOk ? "ok" : "fail", redis, graph } });
  });

  /* ---------------- identity & users ---------------- */
  route("GET", "/me", "any", async (_r, _p, a) => ok(a));
  route("GET", "/users", ["admin"], async (req) => { const r = await listUsers(db, q(req)); return ok(r.data, r.meta); });
  route("POST", "/users", ["admin"], async (req, _p, a) => ok(await createUser(ctx, a, parse(userCreateSchema, body(req)), req.id)), { status: 201 });
  route("PATCH", "/users/:userId", ["admin"], async (req, _p, a) => {
    const id = idParam(p(req).userId);
    return ok(await patchUser(ctx, a, id, parse(userPatchSchema, body(req)), req.id));
  });
  route("PUT", "/vehicles/:vehicleId/driver", ["admin"], async (req, _p, a) => ok(await setVehicleDriver(ctx, a, idParam(p(req).vehicleId), parse(driverLinkSchema, body(req)).driverUserId, req.id)));

  /* ---------------- vehicles ---------------- */
  route("GET", "/vehicles", STAFF, async (req) => { const r = await listVehicles(db, q(req)); return ok(r.data, r.meta); });
  route("POST", "/vehicles", STAFF, async (req, _p, a) => ok(await createVehicle(ctx, a, parse(vehicleCreateSchema, body(req)), req.id)), { status: 201 });
  route("PATCH", "/vehicles/:vehicleId", STAFF, async (req, _p, a) => ok(await patchVehicle(ctx, a, idParam(p(req).vehicleId), parse(vehiclePatchSchema, body(req)), req.id)));
  route("GET", "/vehicles/:vehicleId", STAFF, async (req) => {
    const v = await getVehicle(db, idParam(p(req).vehicleId));
    if (!v) throw new AppError("NOT_FOUND", "Vehicle not found.");
    return ok(v);
  });

  /* ---------------- orders ---------------- */
  route("GET", "/orders", STAFF, async (req) => {
    const query = q(req);
    if (query.serviceDate) dateQuery(query.serviceDate);
    const r = await listOrders(ctx, query);
    return ok(r.data, r.meta);
  });
  route("POST", "/orders", STAFF, async (req, _p, a) => ok(await createOrder(ctx, a, parse(orderCreateSchema, body(req)), req.id)), { status: 201 });
  route("PATCH", "/orders/:orderId", STAFF, async (req, _p, a) => ok(await patchOrder(ctx, a, idParam(p(req).orderId), parse(orderPatchSchema, body(req)), req.id)));
  route("DELETE", "/orders/:orderId", STAFF, async (req, _p, a) => {
    const version = Number(q(req).version);
    if (!Number.isInteger(version) || version < 1) throw new AppError("VALIDATION_FAILED", "version is required.", { fields: { version: "Required" } });
    return ok(await deleteOrder(ctx, a, idParam(p(req).orderId), version, req.id));
  });
  route("POST", "/orders/:orderId/delivered", ["admin", "coordinator", "driver"], async (req, _p, a) => {
    parse(deliveredSchema, req.body ?? {});
    return ok(await markDelivered(ctx, a, idParam(p(req).orderId), req.id));
  });

  /* ---------------- planning ---------------- */
  route("POST", "/plans/suggest", STAFF, async (req, _p, a) => {
    if (!ctx.graph) throw new AppError("ROUTING_UNAVAILABLE", "Routing data is unavailable, so plans cannot be suggested right now.");
    const i = parse(suggestSchema, body(req));
    const dto = await suggestPlan(ctx, a, { serviceDate: i.serviceDate, seed: i.seed }, req.id);
    return ok(dto, { planningJobId: null });
  }, { status: 201, limit: ["suggest", 5, 60] });
  route("GET", "/plans/current", STAFF, async (req) => ok(await currentPlans(ctx, dateQuery(q(req).serviceDate))));
  route("GET", "/plans/:planId", STAFF, async (req) => {
    const dto = await loadPlan(db, idParam(p(req).planId), { withStale: true, graphVersion: ctx.graph?.version });
    if (!dto) throw new AppError("NOT_FOUND", "Plan not found.");
    return ok(dto);
  });
  route("PATCH", "/plans/:planId/moves", STAFF, async (req, _p, a) => ok(await movePlan(ctx, a, idParam(p(req).planId), parse(moveSchema, body(req)), req.id)));
  route("POST", "/plans/:planId/discard", STAFF, async (req, _p, a) => ok(await discardPlan(ctx, a, idParam(p(req).planId), parse(versionBodySchema, body(req)).version, req.id)));
  route("POST", "/plans/:planId/confirm", STAFF, async (req, _p, a) => ok(await confirmPlan(ctx, a, idParam(p(req).planId), parse(versionBodySchema, body(req)).version, req.id)));
  route("GET", "/plans/:planId/compare", STAFF, async (req) => {
    const dto = await loadPlan(db, idParam(p(req).planId));
    if (!dto) throw new AppError("NOT_FOUND", "Plan not found.");
    return ok(compareDto(dto));
  });

  /* ---------------- routing ---------------- */
  route("GET", "/plans/:planId/vehicles/:vehicleId/route", ["admin", "coordinator", "driver"], async (req, _p, a) => ok(await routeFor(ctx, a, idParam(p(req).planId), idParam(p(req).vehicleId))));
  route("GET", "/plans/:planId/vehicles/:vehicleId/trace", ["admin", "coordinator", "driver"], async (req, _p, a) => {
    const r = await traceFor(ctx, a, idParam(p(req).planId), idParam(p(req).vehicleId));
    return ok(r.data, r.meta);
  });

  /* ---------------- driver, incidents ---------------- */
  route("GET", "/driver/stops", ["driver", "admin", "coordinator"], async (req, _p, a) => {
    if (a.role !== "driver") throw new AppError("DRIVER_ONLY", "Only drivers have a stops list.");
    return ok(await driverView(db, a, dateQuery(q(req).serviceDate, todayIST()), ctx.graph?.simulated ?? true));
  });
  route("POST", "/vehicles/:vehicleId/breakdown", ["admin", "coordinator", "driver"], async (req, _p, a) => {
    const i = parse(breakdownSchema, body(req));
    return ok(await reportBreakdown(ctx, a, idParam(p(req).vehicleId), i.note, req.id));
  });
  route("POST", "/incidents/:incidentId/repaired", STAFF, async (req, _p, a) => {
    parse(repairSchema, req.body ?? {});
    return ok(await markRepaired(ctx, a, idParam(p(req).incidentId), req.id));
  });

  /* ---------------- dashboard, audit ---------------- */
  route("GET", "/dashboard", STAFF, async (req) => ok(await dashboard(ctx, dateQuery(q(req).serviceDate))));
  route("GET", "/audit", ["admin"], async (req) => {
    const qq = q(req);
    const limit = Math.min(100, Math.max(1, Number(qq.limit ?? 50) || 50));
    const args: unknown[] = [];
    const where: string[] = [];
    if (qq.action) { args.push(qq.action); where.push(`a.action = $${args.length}`); }
    if (qq.serviceDate) { args.push(dateQuery(qq.serviceDate)); where.push(`a.service_date = $${args.length}::date`); }
    if (qq.cursor) { const n = Number(Buffer.from(qq.cursor, "base64url").toString()); if (Number.isInteger(n)) { args.push(n); where.push(`a.id < $${args.length}`); } }
    args.push(limit + 1);
    const rows = (await db.query(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.service_date, a.metadata, a.request_id, a.created_at, p.id AS actor_id, p.full_name, p.role
         FROM audit_events a LEFT JOIN profiles p ON p.id = a.actor_id ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY a.id DESC LIMIT $${args.length}`, args)).rows;
    const page = rows.slice(0, limit);
    return ok(
      page.map((r) => ({ id: r.id, actor: r.actor_id ? { id: r.actor_id, fullName: r.full_name, role: r.role } : null, action: r.action, entityType: r.entity_type, entityId: r.entity_id, serviceDate: r.service_date, metadata: r.metadata, requestId: r.request_id, createdAt: r.created_at.toISOString() })),
      { nextCursor: rows.length > limit ? Buffer.from(String(page[page.length - 1]!.id)).toString("base64url") : null },
    );
  });

  app.addHook("onClose", async () => { hub.close(); await cache.close(); });
  void ORDER_SELECT;
  void getUser;
  return { app, ctx };
}
