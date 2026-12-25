import { AppError, EVENT_TYPES } from "@cava/shared";
import type { Actor, Ctx } from "../context";
import { withTx } from "../db/pool";
import { audit } from "../services/audit";
import { decodeCursor, encodeCursor, ORDER_SELECT, orderDto, pageLimit, type OrderRow } from "./common";

export async function getOrder(ctx: Ctx, id: string) {
  const r = await ctx.db.query<OrderRow>(`${ORDER_SELECT} WHERE o.id = $1`, [id]);
  return r.rows[0] ? orderDto(r.rows[0]) : null;
}

export async function listOrders(ctx: Ctx, q: { serviceDate?: string; status?: string; q?: string; limit?: string; cursor?: string }) {
  const limit = pageLimit(q.limit);
  const cur = decodeCursor(q.cursor);
  const args: unknown[] = [];
  const where: string[] = [];
  if (q.serviceDate) { args.push(q.serviceDate); where.push(`o.service_date = $${args.length}::date`); }
  if (q.status) {
    if (!["pending", "assigned", "delivered"].includes(q.status)) throw new AppError("VALIDATION_FAILED", "Unknown status filter.", { fields: { status: "pending, assigned or delivered" } });
    args.push(q.status); where.push(`o.status = $${args.length}::order_status`);
  }
  if (q.q) { args.push(`%${q.q.replace(/[%_\\]/g, "\\$&")}%`); where.push(`(o.order_code ILIKE $${args.length} OR o.customer_name ILIKE $${args.length} OR o.address_text ILIKE $${args.length})`); }
  if (cur) { args.push(cur[0], cur[1]); where.push(`(o.created_at, o.id) < ($${args.length - 1}::timestamptz, $${args.length}::uuid)`); }
  args.push(limit + 1);
  const rows = (await ctx.db.query<OrderRow & { created_at: Date }>(`${ORDER_SELECT} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY o.created_at DESC, o.id DESC LIMIT $${args.length}`, args)).rows;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { data: page.map(orderDto), meta: { nextCursor: rows.length > limit && last ? encodeCursor([last.created_at.toISOString(), last.id]) : null } };
}

type OrderInput = {
  orderCode: string; serviceDate: string; customerName: string; addressText: string; lat: number; lng: number; weightKg: number;
  windowStart?: string | null; windowEnd?: string | null;
};

export async function createOrder(ctx: Ctx, actor: Actor, i: OrderInput, requestId: string) {
  const id = await withTx(ctx.db, async (tx) => {
    try {
      const r = await tx.query<{ id: string }>(
        `INSERT INTO orders (order_code, service_date, customer_name, address_text, lat, lng, weight_kg, window_start, window_end, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [i.orderCode, i.serviceDate, i.customerName, i.addressText, i.lat, i.lng, i.weightKg, i.windowStart ?? null, i.windowEnd ?? null, actor.id],
      );
      await audit(tx, { actorId: actor.id, action: "order.created", entityType: "order", entityId: r.rows[0]!.id, serviceDate: i.serviceDate, requestId, metadata: { orderCode: i.orderCode, weightKg: i.weightKg } });
      return r.rows[0]!.id;
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw new AppError("ORDER_CODE_EXISTS", "An order with this code already exists.");
      throw e;
    }
  });
  const o = (await getOrder(ctx, id))!;
  ctx.hub.toWorkspace(EVENT_TYPES.orderCreated, o.serviceDate, { orderId: o.id, orderCode: o.orderCode, status: o.status, serviceDate: o.serviceDate, version: o.version });
  return o;
}

export async function patchOrder(ctx: Ctx, actor: Actor, id: string, i: Partial<OrderInput> & { version: number }, requestId: string) {
  await withTx(ctx.db, async (tx) => {
    const cur = (await tx.query<OrderRow>(`SELECT * FROM orders WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!cur) throw new AppError("NOT_FOUND", "Order not found.");
    if (cur.status !== "pending") throw new AppError("ORDER_NOT_EDITABLE", "Only pending orders can be edited.");
    if (cur.version !== i.version) throw new AppError("VERSION_CONFLICT", "This order was changed by someone else. Reload and try again.");
    const clearWindow = i.windowStart === null && i.windowEnd === null;
    try {
      await tx.query(
        `UPDATE orders SET order_code = COALESCE($2, order_code), service_date = COALESCE($3::date, service_date), customer_name = COALESCE($4, customer_name),
           address_text = COALESCE($5, address_text), lat = COALESCE($6, lat), lng = COALESCE($7, lng), weight_kg = COALESCE($8, weight_kg),
           window_start = CASE WHEN $11::boolean THEN NULL WHEN $9::text IS NOT NULL THEN $9::time ELSE window_start END,
           window_end = CASE WHEN $11::boolean THEN NULL WHEN $10::text IS NOT NULL THEN $10::time ELSE window_end END,
           version = version + 1 WHERE id = $1`,
        [id, i.orderCode ?? null, i.serviceDate ?? null, i.customerName ?? null, i.addressText ?? null, i.lat ?? null, i.lng ?? null, i.weightKg ?? null, i.windowStart ?? null, i.windowEnd ?? null, clearWindow],
      );
    } catch (e) {
      const c = e as { code?: string; constraint?: string };
      if (c.code === "23505") throw new AppError("ORDER_CODE_EXISTS", "An order with this code already exists.");
      if (c.code === "23514" && c.constraint === "orders_window_order") throw new AppError("WINDOW_INVALID", "The window end must be after the window start.");
      throw e;
    }
    await audit(tx, { actorId: actor.id, action: "order.updated", entityType: "order", entityId: id, serviceDate: i.serviceDate ?? cur.service_date, requestId });
  });
  const o = (await getOrder(ctx, id))!;
  ctx.hub.toWorkspace(EVENT_TYPES.orderUpdated, o.serviceDate, { orderId: o.id, orderCode: o.orderCode, status: o.status, version: o.version });
  return o;
}

export async function deleteOrder(ctx: Ctx, actor: Actor, id: string, version: number, requestId: string) {
  const gone = await withTx(ctx.db, async (tx) => {
    const cur = (await tx.query<OrderRow>(`SELECT * FROM orders WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!cur) throw new AppError("NOT_FOUND", "Order not found.");
    if (cur.status !== "pending") throw new AppError("ORDER_NOT_EDITABLE", "Only pending orders can be deleted.");
    if (cur.version !== version) throw new AppError("VERSION_CONFLICT", "This order was changed by someone else. Reload and try again.");
    const inDraft = await tx.query(`SELECT 1 FROM plan_stops ps JOIN plans p ON p.id = ps.plan_id AND p.status = 'draft' WHERE ps.order_id = $1`, [id]);
    if (inDraft.rowCount) {
      // Drafts are never edited by deleting rows under them: refuse until the draft is discarded or re-suggested.
      throw new AppError("ORDER_NOT_EDITABLE", "This order is in an open draft. Discard or re-suggest the draft first.");
    }
    await tx.query(`DELETE FROM plan_unassigned WHERE order_id = $1 AND plan_id IN (SELECT id FROM plans WHERE status IN ('draft','abandoned'))`, [id]);
    try {
      await tx.query(`DELETE FROM orders WHERE id = $1`, [id]);
    } catch (e) {
      if ((e as { code?: string }).code === "23503") throw new AppError("ORDER_NOT_EDITABLE", "This order is referenced by plan history and cannot be deleted.");
      throw e;
    }
    await audit(tx, { actorId: actor.id, action: "order.deleted", entityType: "order", entityId: id, serviceDate: cur.service_date, requestId, metadata: { orderCode: cur.order_code } });
    return cur;
  });
  ctx.hub.toWorkspace(EVENT_TYPES.orderDeleted, gone.service_date, { orderId: id, orderCode: gone.order_code, serviceDate: gone.service_date });
  return { id, deleted: true };
}