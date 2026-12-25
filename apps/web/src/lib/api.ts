import type { ErrorCode } from "@cava/shared";
import { env } from "./env";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | "NETWORK",
    message: string,
    readonly details?: Record<string, unknown>,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type TokenGetter = () => Promise<string>;
let getToken: TokenGetter | null = null;
export function setTokenGetter(fn: TokenGetter | null) {
  getToken = fn;
}
export async function currentToken(): Promise<string> {
  if (!getToken) throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue.");
  return getToken();
}

/** Tiny store so the shell can show "Waking the server" while a GET retries. */
let waking = false;
const wakeSubs = new Set<(v: boolean) => void>();
export const wakeStore = {
  get: () => waking,
  subscribe(fn: (v: boolean) => void) {
    wakeSubs.add(fn);
    return () => void wakeSubs.delete(fn);
  },
};
function setWaking(v: boolean) {
  if (waking === v) return;
  waking = v;
  wakeSubs.forEach((f) => f(v));
}

export interface ApiResult<T> { data: T; meta?: { nextCursor?: string | null; [k: string]: unknown } }

const TIMEOUT_MS = 20_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T>(method: string, path: string, body?: unknown, opts: { signal?: AbortSignal } = {}): Promise<ApiResult<T>> {
  const token = await currentToken();
  const attempts = method === "GET" ? 4 : 1;
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    opts.signal?.addEventListener("abort", () => ctrl.abort(), { once: true });
    try {
      const res = await fetch(`${env.apiUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
        cache: "no-store",
      });
      clearTimeout(timer);
      setWaking(false);
      const json = res.status === 204 ? null : await res.json().catch(() => null);
      if (!res.ok) {
        const e = json?.error;
        throw new ApiError(res.status, e?.code ?? "INTERNAL_ERROR", e?.message ?? "The server could not complete that request.", e?.details, e?.requestId);
      }
      return json as ApiResult<T>;
    } catch (e) {
      clearTimeout(timer);
      if (e instanceof ApiError) throw e;
      if (opts.signal?.aborted) throw e;
      lastErr = e;
      if (i < attempts - 1) {
        setWaking(true);
        await sleep(Math.min(2000 * 2 ** i, 12_000));
      }
    }
  }
  setWaking(false);
  throw new ApiError(0, "NETWORK", "Connection lost. Check your network and reload.", { cause: String((lastErr as Error)?.message ?? lastErr) });
}

export const get = <T>(path: string, signal?: AbortSignal) => api<T>("GET", path, undefined, { signal });
export const post = <T>(path: string, body: unknown = {}) => api<T>("POST", path, body);
export const patch = <T>(path: string, body: unknown) => api<T>("PATCH", path, body);
export const put = <T>(path: string, body: unknown) => api<T>("PUT", path, body);
export const del = <T>(path: string) => api<T>("DELETE", path);
