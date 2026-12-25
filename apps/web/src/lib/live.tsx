"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { currentToken } from "./api";
import { env } from "./env";
import { useSession } from "./session";

export type ConnState = "connecting" | "live" | "reconnecting" | "offline";
export interface LiveEvent { type: string; eventId?: string; serviceDate?: string | null; payload?: Record<string, unknown> }
type Handler = (e: LiveEvent) => void;

export interface LoggedEvent extends LiveEvent { at: number; id: string }
interface LiveCtx { state: ConnState; subscribe: (h: Handler) => () => void; log: LoggedEvent[] }
const Ctx = createContext<LiveCtx>({ state: "offline", subscribe: () => () => undefined, log: [] });
export const useLive = () => useContext(Ctx);

const BACKOFF = [1000, 2000, 4000, 8000, 16000, 30000];

/** One socket per tab: auth frame first, heartbeat every 25 s, backoff reconnect, resync on every hello. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { status, me } = useSession();
  const [state, setState] = useState<ConnState>("connecting");
  const [log, setLog] = useState<LoggedEvent[]>([]);
  const handlers = useRef(new Set<Handler>());
  const emit = useCallback((e: LiveEvent) => {
    handlers.current.forEach((h) => h(e));
    if (e.type !== "resync" && e.type !== "resync.required" && e.type !== "plan.draft.updated")
      setLog((l) => {
        const id = e.eventId ?? `${Date.now()}-${Math.random()}`;
        if (l.some((x) => x.id === id)) return l; // the same event can arrive twice across a reconnect
        return [{ ...e, at: Date.now(), id }, ...l].slice(0, 30);
      });
  }, []);
  const subscribe = useCallback((h: Handler) => { handlers.current.add(h); return () => void handlers.current.delete(h); }, []);

  useEffect(() => {
    if (status !== "ready" || !me) return;
    let ws: WebSocket | null = null;
    let closedByUs = false;
    let attempt = 0;
    let hb: ReturnType<typeof setInterval> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let wasLive = false;
    let tokenRetried = false;

    const schedule = () => {
      if (closedByUs) return;
      setState(wasLive ? "reconnecting" : "connecting");
      const base = BACKOFF[Math.min(attempt, BACKOFF.length - 1)]!;
      attempt++;
      retry = setTimeout(open, base + Math.random() * 400);
    };

    const open = async () => {
      if (closedByUs) return;
      let token: string;
      try { token = await currentToken(); } catch { schedule(); return; }
      if (closedByUs) return; // unmounted while the token was loading (React strict mode remounts): do not open a second socket
      ws = new WebSocket(env.wsUrl);
      ws.onopen = () => ws?.send(JSON.stringify({ type: "auth", token }));
      ws.onmessage = (m) => {
        let msg: LiveEvent & { t?: number };
        try { msg = JSON.parse(String(m.data)); } catch { return; }
        if (msg.type === "hello") {
          attempt = 0; wasLive = true; tokenRetried = false;
          setState("live");
          hb = setInterval(() => { if (document.visibilityState === "visible" && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "heartbeat", t: Date.now() })); }, 25_000);
          emit({ type: "resync" }); // refetch REST snapshots before trusting events
          return;
        }
        if (msg.type === "heartbeat") return;
        emit(msg);
      };
      ws.onclose = (ev) => {
        if (hb) clearInterval(hb);
        if (closedByUs) return;
        if (ev.code === 4403) { window.location.href = "/no-access"; return; }
        if (ev.code === 4401 && tokenRetried) { setState("offline"); return; }
        if (ev.code === 4401) tokenRetried = true;
        if (ev.code === 4003) emit({ type: "resync.required" });
        schedule();
      };
      ws.onerror = () => ws?.close();
    };

    const online = () => { if (ws?.readyState !== WebSocket.OPEN) { clearTimeout(retry); attempt = 0; void open(); } };
    window.addEventListener("online", online);
    void open();
    return () => {
      closedByUs = true;
      window.removeEventListener("online", online);
      if (hb) clearInterval(hb);
      clearTimeout(retry);
      ws?.close();
    };
  }, [status, me, emit]);

  const value = useMemo(() => ({ state, subscribe, log }), [state, subscribe, log]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Load a REST resource; refetch on resync or on listed live events. */
export function useResource<T>(load: () => Promise<T>, deps: unknown[], refetchOn: string[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const seq = useRef(0);
  const { subscribe } = useLive();

  const reload = useCallback(async (quiet = false) => {
    const mine = ++seq.current;
    if (!quiet) setLoading(true);
    try {
      const v = await loadRef.current();
      if (mine === seq.current) { setData(v); setError(null); }
    } catch (e) {
      if (mine === seq.current) setError(e as Error);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = subscribe((e) => {
      if (e.type === "resync" || e.type === "resync.required" || refetchOn.includes(e.type)) {
        clearTimeout(t);
        t = setTimeout(() => void reload(true), 150);
      }
    });
    return () => { off(); clearTimeout(t); };
  }, [subscribe, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  return { data, error, loading, reload };
}
