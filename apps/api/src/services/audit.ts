import type { Tx, Db } from "../db/pool";

export interface AuditInput {
  actorId: string | null;
  action: string;
  entityType: "user" | "vehicle" | "order" | "plan" | "incident";
  entityId: string;
  serviceDate?: string | null;
  metadata?: Record<string, unknown>;
  requestId?: string | null;
}

export async function audit(q: Tx | Db, a: AuditInput): Promise<void> {
  await q.query(
    `INSERT INTO audit_events (actor_id, action, entity_type, entity_id, service_date, metadata, request_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [a.actorId, a.action, a.entityType, a.entityId, a.serviceDate ?? null, JSON.stringify(a.metadata ?? {}), a.requestId ?? null],
  );
}