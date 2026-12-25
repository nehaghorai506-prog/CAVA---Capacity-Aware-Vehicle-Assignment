import { randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { API_PREFIX, AppError, EVENT_TYPES, WS_CLOSE, type EventType } from "@cava/shared";
import type { Actor } from "../context";

interface Conn { id: string; ws: WebSocket; actor: Actor; lastSeen: number }

export interface Hub {
  attach(server: Server, authenticate: (token: string) => Promise<Actor>): void;
  toWorkspace(type: EventType, serviceDate: string | null, payload: Record<string, unknown>): void;
  toDriver(vehicleId: string, type: EventType, serviceDate: string | null, payload: Record<string, unknown>): void;
  /** Tell a user's sockets to resync, then close them with 4003. */
  resyncUser(userId: string, reason: string): void;
  connectionsFor(userId: string): number;
  close(): void;
}

export function createHub(log: { warn: (o: object, m: string) => void; debug: (o: object, m: string) => void }): Hub {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  const conns = new Set<Conn>();
  let sweep: NodeJS.Timeout | undefined;

  const frame = (type: string, serviceDate: string | null, payload: Record<string, unknown>) =>
    JSON.stringify({ type, eventId: randomUUID(), occurredAt: new Date().toISOString(), serviceDate, payload });
  const safeSend = (c: Conn, data: string, evt: string) => {
    try { if (c.ws.readyState === c.ws.OPEN) c.ws.send(data); } catch (e) { log.warn({ evt, err: (e as Error).message }, "ws_publish_failed"); }
  };

  function onSocket(ws: WebSocket, authenticate: (t: string) => Promise<Actor>) {
    let conn: Conn | null = null;
    let authed = false;
    const timer = setTimeout(() => { if (!authed) ws.close(WS_CLOSE.timeout, "auth_timeout"); }, 5000);
    ws.on("message", async (raw, isBinary) => {
      if (isBinary) return ws.close(WS_CLOSE.badFrame, "binary_not_supported");
      let msg: { type?: string; token?: string; t?: number };
      try { msg = JSON.parse(raw.toString()); } catch { return ws.close(WS_CLOSE.badFrame, "malformed_json"); }
      if (!authed) {
        if (msg.type !== "auth" || typeof msg.token !== "string") return ws.close(WS_CLOSE.unauthenticated, "auth_required");
        authed = true;
        clearTimeout(timer);
        try {
          const actor = await authenticate(msg.token);
          conn = { id: randomUUID(), ws, actor, lastSeen: Date.now() };
          conns.add(conn);
          ws.send(JSON.stringify({
            type: EVENT_TYPES.hello, eventId: randomUUID(), connectionId: conn.id, role: actor.role, userId: actor.id,
            vehicleId: actor.role === "driver" ? (actor.vehicle?.id ?? null) : null, serverTime: new Date().toISOString(), protocolVersion: 1,
          }));
        } catch (e) {
          const code = e instanceof AppError && (e.code === "USER_DISABLED" || e.code === "USER_NOT_PROVISIONED" || e.code === "ACCOUNT_LINK_CONFLICT" || e.code === "EMAIL_NOT_VERIFIED") ? WS_CLOSE.forbidden : WS_CLOSE.unauthenticated;
          ws.close(code, code === WS_CLOSE.forbidden ? "forbidden" : "unauthenticated");
        }
        return;
      }
      if (msg.type === "auth") return ws.close(WS_CLOSE.badFrame, "second_auth");
      if (conn) conn.lastSeen = Date.now();
      if (msg.type === "heartbeat") ws.send(JSON.stringify({ type: EVENT_TYPES.heartbeat, t: msg.t ?? null, serverTime: new Date().toISOString() }));
    });
    ws.on("close", () => { clearTimeout(timer); if (conn) conns.delete(conn); });
    ws.on("error", () => { if (conn) conns.delete(conn); });
  }

  return {
    attach(server, authenticate) {
      server.on("upgrade", (req: IncomingMessage, socket: Duplex, head) => {
        const path = (req.url ?? "").split("?")[0];
        if (path !== `${API_PREFIX}/ws`) { socket.destroy(); return; }
        wss.handleUpgrade(req, socket, head, (ws) => onSocket(ws, authenticate));
      });
      sweep = setInterval(() => {
        const cutoff = Date.now() - 75_000;
        for (const c of conns) if (c.lastSeen < cutoff) c.ws.close(WS_CLOSE.timeout, "idle");
      }, 15_000);
      sweep.unref();
    },
    toWorkspace(type, serviceDate, payload) {
      const data = frame(type, serviceDate, payload);
      for (const c of conns) if (c.actor.role === "admin" || c.actor.role === "coordinator") safeSend(c, data, type);
    },
    toDriver(vehicleId, type, serviceDate, payload) {
      const data = frame(type, serviceDate, payload);
      for (const c of conns) if (c.actor.role === "driver" && c.actor.vehicle?.id === vehicleId) safeSend(c, data, type);
    },
    resyncUser(userId, reason) {
      for (const c of [...conns]) {
        if (c.actor.id !== userId) continue;
        safeSend(c, frame(EVENT_TYPES.resyncRequired, null, { reason, at: new Date().toISOString() }), "resync");
        setTimeout(() => c.ws.close(WS_CLOSE.resync, "resync_required"), 50);
      }
    },
    connectionsFor(userId) { let n = 0; for (const c of conns) if (c.actor.id === userId) n++; return n; },
    close() { if (sweep) clearInterval(sweep); for (const c of conns) c.ws.terminate(); wss.close(); },
  };
}