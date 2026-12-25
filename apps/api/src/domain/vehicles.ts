import { AppError, EVENT_TYPES } from "@cava/shared";
import type { Actor, Ctx } from "../context";
import { withTx, type Db } from "../db/pool";
import { audit } from "../services/audit";
import { decodeCursor, encodeCursor, pageLimit } from "./common";

interface VRow { id: string; name: string; registration_no: string | null; capacity_kg: number; status: string; driver_user_id: string | null; version: number; d_name: string | null; plan_load: number | null }
const dto = (r: VRow) => ({
  id: r.id, name: r.name, registrationNo: r.registration_no, capacityKg: r.capacity_kg, status: r.status,
  driver: r.driver_user_id ? { id: r.driver_user_id, fullName: r.d_name } : null, version: r.version, activePlanLoadKg: r.plan_load ?? 0,
});
const SEL = `SELECT v.*, p.full_name AS d_name,
  (SELECT l.load_kg FROM plan_vehicle_loads l JOIN plans pl ON pl.id = l.plan_id AND pl.status = 'confirmed' WHERE l.vehicle_id = v.id ORDER BY pl.service_date DESC LIMIT 1) AS plan_load
  FROM vehicles v LEFT JOIN profiles p ON p.id = v.driver_user_id`;

export async function getVehicle(db: Db, id: string) {
  const r = await db.query<VRow>(`${SEL} WHERE v.id = $1`, [id]);
  return r.rows[0] ? dto(r.rows[0]) : null;
}

export async function listVehicles(db: Db, q: { status?: string; limit?: string; cursor?: string }) {
  const limit = pageLimit(q.limit);
  const cur = decodeCursor(q.cursor);
  const args: unknown[] = [];
  const where: string[] = [];
  if (q.status) { args.push(q.status); where.push(`v.status = $${args.length}::vehicle_status`); }
  if (cur) { args.push(cur[0], cur[1]); where.push(`(v.name, v.id) > ($${args.length - 1}::text, $${args.length}::uuid)`); }
  args.push(limit + 1);
  const rows = (await db.query<VRow>(`${SEL} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY v.name, v.id LIMIT $${args.length}`, args)).rows;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { data: page.map(dto), meta: { nextCursor: rows.length > limit && last ? encodeCursor([last.name, last.id]) : null } };
}

const uniqueMap = (e: unknown): never => {
  const c = e as { code?: string; constraint?: string };
  if (c.code === "23505") {
    if (c.constraint === "vehicles_name_unique") throw new AppError("VEHICLE_NAME_EXISTS", "A vehicle with this name already exists.");
    if (c.constraint === "vehicles_registration_unique") throw new AppError("REGISTRATION_EXISTS", "A vehicle with this registration already exists.");
    if (c.constraint === "vehicles_one_per_driver") throw new AppError("DRIVER_ALREADY_LINKED", "This driver is already linked to another vehicle.");
  }
  throw e;
};

async function assertDriver(tx: { query: Db["query"] }, driverUserId: string) {
  const d = (await tx.query<{ role: string; is_active: boolean }>(`SELECT role, is_active FROM profiles WHERE id = $1`, [driverUserId])).rows[0];
  if (!d || d.role !== "driver" || !d.is_active) throw new AppError("NOT_A_DRIVER", "That user is not an active driver.");
}

export async function createVehicle(ctx: Ctx, actor: Actor, input: { name: string; registrationNo?: string; capacityKg: number; driverUserId?: string }, requestId: string) {
  const id = await withTx(ctx.db, async (tx) => {
    if (input.driverUserId) await assertDriver(tx, input.driverUserId);
    try {
      const r = await tx.query<{ id: string }>(`INSERT INTO vehicles (name, registration_no, capacity_kg, driver_user_id, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [input.name, input.registrationNo ?? null, input.capacityKg, input.driverUserId ?? null, actor.id]);
      await audit(tx, { actorId: actor.id, action: "vehicle.created", entityType: "vehicle", entityId: r.rows[0]!.id, requestId, metadata: { capacityKg: input.capacityKg } });
      return r.rows[0]!.id;
    } catch (e) { return uniqueMap(e); }
  });
  const v = (await getVehicle(ctx.db, id))!;
  ctx.hub.toWorkspace(EVENT_TYPES.vehicleUpdated, null, { vehicleId: id, name: v.name, status: v.status, capacityKg: v.capacityKg, version: v.version, change: "created" });
  return v;
}

export async function patchVehicle(
  ctx: Ctx, actor: Actor, id: string,
  input: { name?: string; registrationNo?: string | null; capacityKg?: number; status?: string; version: number }, requestId: string,
) {
  await withTx(ctx.db, async (tx) => {
    const cur = (await tx.query<{ status: string; capacity_kg: number; version: number }>(`SELECT status, capacity_kg, version FROM vehicles WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!cur) throw new AppError("NOT_FOUND", "Vehicle not found.");
    if (cur.version !== input.version) throw new AppError("VERSION_CONFLICT", "This vehicle was changed by someone else. Reload and try again.");
    if (input.status === "breakdown") throw new AppError("CANNOT_SET_BREAKDOWN", "Report a breakdown from the breakdown action, not by editing the vehicle.");
    if (cur.status === "breakdown" && input.status && input.status !== "breakdown") throw new AppError("VEHICLE_BREAKDOWN_OPEN", "Mark the breakdown repaired before changing this vehicle's status.");
    // Undelivered confirmed load for this vehicle.
    const committed = (await tx.query<{ n: number }>(
      `SELECT COALESCE(SUM(o.weight_kg),0)::int AS n FROM orders o JOIN plans p ON p.id = o.assigned_plan_id AND p.status = 'confirmed'
        WHERE o.assigned_vehicle_id = $1 AND o.status = 'assigned'`, [id])).rows[0]!.n;
    if (input.status === "inactive" && cur.status !== "inactive" && committed > 0)
      throw new AppError("VEHICLE_IN_ACTIVE_PLAN", "This vehicle still has undelivered orders on the confirmed plan. Re-plan first.", { undeliveredKg: committed });
    if (input.capacityKg !== undefined && input.capacityKg < committed)
      throw new AppError("VEHICLE_IN_ACTIVE_PLAN", `Capacity cannot go below ${committed} kg, the undelivered load on the confirmed plan.`, { undeliveredKg: committed });
    try {
      await tx.query(
        `UPDATE vehicles SET name = COALESCE($2, name), registration_no = CASE WHEN $3::boolean THEN $4 ELSE registration_no END,
           capacity_kg = COALESCE($5, capacity_kg), status = COALESCE($6::vehicle_status, status), version = version + 1 WHERE id = $1`,
        [id, input.name ?? null, input.registrationNo !== undefined, input.registrationNo ?? null, input.capacityKg ?? null, input.status ?? null],
      );
    } catch (e) { uniqueMap(e); }
    await audit(tx, { actorId: actor.id, action: "vehicle.updated", entityType: "vehicle", entityId: id, requestId, metadata: { status: input.status, capacityKg: input.capacityKg } });
  });
  const v = (await getVehicle(ctx.db, id))!;
  ctx.hub.toWorkspace(EVENT_TYPES.vehicleUpdated, null, { vehicleId: id, name: v.name, status: v.status, capacityKg: v.capacityKg, version: v.version, change: "updated" });
  return v;
}

export async function setVehicleDriver(ctx: Ctx, actor: Actor, vehicleId: string, driverUserId: string | null, requestId: string) {
  const affected = await withTx(ctx.db, async (tx) => {
    const cur = (await tx.query<{ driver_user_id: string | null }>(`SELECT driver_user_id FROM vehicles WHERE id = $1 FOR UPDATE`, [vehicleId])).rows[0];
    if (!cur) throw new AppError("NOT_FOUND", "Vehicle not found.");
    if (driverUserId) await assertDriver(tx, driverUserId);
    try {
      await tx.query(`UPDATE vehicles SET driver_user_id = $2, version = version + 1 WHERE id = $1`, [vehicleId, driverUserId]);
    } catch (e) { uniqueMap(e); }
    await audit(tx, { actorId: actor.id, action: driverUserId ? "vehicle.driver_linked" : "vehicle.driver_unlinked", entityType: "vehicle", entityId: vehicleId, requestId, metadata: { driverUserId } });
    return [cur.driver_user_id, driverUserId].filter((x): x is string => !!x);
  });
  for (const u of new Set(affected)) ctx.hub.resyncUser(u, "driver_unlinked");
  const v = (await getVehicle(ctx.db, vehicleId))!;
  ctx.hub.toWorkspace(EVENT_TYPES.vehicleUpdated, null, { vehicleId, name: v.name, status: v.status, capacityKg: v.capacityKg, version: v.version, change: driverUserId ? "driver_linked" : "driver_unlinked" });
  return v;
}