import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { createPool } from "./db/pool";
import { loadGraph, type Graph, type GraphFile } from "./algorithms/graph";
import { auth0Userinfo } from "./services/auth";

const config = loadConfig();
const db = createPool(config.DATABASE_URL);

function findGraph(): string | null {
  const candidates = [config.GRAPH_PATH, resolve(process.cwd(), "data/graphs/demo-grid-v1.json"), resolve(process.cwd(), "../../data/graphs/demo-grid-v1.json")];
  return candidates.find((p): p is string => !!p && existsSync(p)) ?? null;
}

let graph: Graph | null = null;
let graphError: string | null = null;
const gp = findGraph();
try {
  if (!gp) throw new Error("graph file not found");
  graph = loadGraph(JSON.parse(readFileSync(gp, "utf8")) as GraphFile);
} catch (e) {
  graphError = (e as Error).message;
}

const userinfo = config.authConfigured && !config.AUTH_DEV_JWKS_URL ? auth0Userinfo(config.AUTH0_DOMAIN) : undefined;
const { app } = await buildApp({ config, db, graph, graphError, userinfo });
if (graphError) app.log.error({ graphError }, "graph_unavailable");
if (!config.authConfigured) app.log.warn("AUTH0_AUDIENCE/AUTH0_DOMAIN are placeholders: protected routes answer 503 until real Auth0 values are set");

const stop = async () => { await app.close(); await db.end(); process.exit(0); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

await db.query("SELECT 1"); // fail fast if the database is unreachable
await app.listen({ port: config.PORT, host: "0.0.0.0" });