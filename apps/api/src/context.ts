import type { FastifyBaseLogger } from "fastify";
import type { UserRole } from "@cava/shared";
import type { Config } from "./config";
import type { Db } from "./db/pool";
import type { Graph } from "./algorithms/graph";
import type { Hub } from "./ws/hub";
import type { RateLimiter } from "./services/rate-limit";
import type { Cache } from "./services/redis";
import type { TokenVerifier, UserinfoFetcher } from "./services/auth";

export interface Actor {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  authLinked: boolean;
  version: number;
  vehicle: { id: string; name: string } | null;
}

export interface Ctx {
  db: Db;
  config: Config;
  graph: Graph | null;
  graphError: string | null;
  hub: Hub;
  limiter: RateLimiter;
  cache: Cache;
  verify: TokenVerifier;
  userinfo?: UserinfoFetcher;
  log: FastifyBaseLogger;
}

export interface Req {
  actor: Actor | null;
  requestId: string;
}