import { AppError, TIMEZONE } from "@cava/shared";
import type { Db, Tx } from "../db/pool";

export type Q = Db | Tx;

export const todayIST = (): string => new Date().toLocaleDateString("en-CA", { timeZone: TIMEZONE });
export const hhmm = (t: string | null): string | null => (t ? t.slice(0, 5) : null);

export function encodeCursor(parts: (string | number)[]): string {
  return Buffer.from(JSON.stringify(parts)).toString("base64url");
}
export function decodeCursor(c: string | undefined): (string | number)[] | null {
  if (!c) return null;
  try {
    const v = JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
    if (Array.isArray(v)) return v;
  } catch { /* fall through */ }
  throw new AppError("VALIDATION_FAILED", "The page cursor is not valid.", { fields: { cursor: "Invalid cursor" } });
}
export function pageLimit(v: unknown): number {
  const n = v === undefined ? 50 : Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 100) throw new AppError("VALIDATION_FAILED", "limit must be between 1 and 100.", { fields: { limit: "1-100" } });
  return n;
}

/** Take a per-service-date transaction advisory lock (serialises plan changes for the day). */
export async function lockDate(tx: Tx, serviceDate: string): Promise<void> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`cava:plan:${serviceDate}`]);
}

export interface OrderRow {
  id: string; order_code: string; service_date: string; customer_name: string; address_text: string; lat: number; lng: number;
  weight_kg: number; window_start: string | null; window_end: string | null; status: string; assigned_vehicle_id: string | null;
  assigned_plan_id: string | null; delivered_at: Date | null; version: number; v_name?: string | null;
}
export const orderDto = (r: OrderRow) => ({
  id: r.id, orderCode: r.order_code, serviceDate: r.service_date, customerName: r.customer_name, addressText: r.address_text,
  lat: r.lat, lng: r.lng, weightKg: r.weight_kg, windowStart: hhmm(r.window_start), windowEnd: hhmm(r.window_end), status: r.status,
  assignedVehicle: r.assigned_vehicle_id ? { id: r.assigned_vehicle_id, name: r.v_name ?? null } : null,
  version: r.version, deliveredAt: r.delivered_at ? r.delivered_at.toISOString() : null,
});
export const ORDER_SELECT = `SELECT o.*, v.name AS v_name FROM orders o LEFT JOIN vehicles v ON v.id = o.assigned_vehicle_id`;