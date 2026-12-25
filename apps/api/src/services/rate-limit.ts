import { AppError } from "@cava/shared";
import type { Cache } from "./redis";

/** Fixed-window limiter: Redis when healthy, in-process otherwise. */
export class RateLimiter {
  private mem = new Map<string, { n: number; reset: number }>();
  constructor(private cache: Cache, private now: () => number = Date.now) {}

  async hit(key: string, limit: number, windowS: number): Promise<void> {
    const bucket = Math.floor(this.now() / (windowS * 1000));
    const redisN = await this.cache.incrWindow(`rl:${key}:${bucket}`, windowS);
    let n: number;
    if (redisN !== null) n = redisN;
    else {
      const cur = this.mem.get(key);
      const t = this.now();
      if (!cur || cur.reset <= t) this.mem.set(key, { n: 1, reset: t + windowS * 1000 });
      else cur.n++;
      n = this.mem.get(key)!.n;
      if (this.mem.size > 5000) for (const [k, v] of this.mem) if (v.reset <= t) this.mem.delete(k);
    }
    if (n > limit) {
      const retry = windowS - Math.floor((this.now() % (windowS * 1000)) / 1000);
      throw new AppError("RATE_LIMITED", "Too many requests. Wait a moment and try again.", { retryAfterS: retry });
    }
  }
}