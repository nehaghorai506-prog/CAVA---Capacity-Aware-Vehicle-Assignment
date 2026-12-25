import { Redis } from "ioredis";

export interface Cache {
  ping(): Promise<"ok" | "degraded">;
  incrWindow(key: string, windowS: number): Promise<number | null>;
  close(): Promise<void>;
}

export function createCache(url: string | undefined, log: { warn: (o: object, m: string) => void }): Cache {
  if (!url) return { ping: async () => "degraded", incrWindow: async () => null, close: async () => undefined };
  const r = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 1500, retryStrategy: (n) => Math.min(n * 500, 5000) });
  let warned = false;
  r.on("error", (e: Error) => { if (!warned) { warned = true; log.warn({ err: e.message }, "redis_unavailable"); } });
  r.on("ready", () => { warned = false; });
  r.connect().catch(() => undefined);
  const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
  return {
    async ping() { try { await withTimeout(r.ping(), 500); return "ok"; } catch { return "degraded"; } },
    async incrWindow(key, windowS) {
      try {
        const n = await withTimeout(r.incr(key), 300);
        if (n === 1) await withTimeout(r.expire(key, windowS), 300);
        return n;
      } catch { return null; }
    },
    async close() { r.disconnect(); },
  };
}