import { AppError } from "@cava/shared";
import type { Actor, Ctx } from "../context";
import { withTx, type Db } from "../db/pool";
import { audit } from "../services/audit";
import { decodeCursor, encodeCursor, pageLimit } from "./common";

interface UserRow { id: string; email: string; full_name: string; role: string; is_active: boolean; auth0_sub: string | null; linked_at: Date | null; version: number; v_id: string | null; v_name: string | null; created_at: Date }
const userDto = (r: UserRow) => ({
  id: r.id, email: r.email, fullName: r.full_name, role: r.role, isActive: r.is_active, authLinked: r.auth0_sub !== null,
  linkedAt: r.linked_at ? r.linked_at.toISOString() : null, vehicle: r.v_id ? { id: r.v_id, name: r.v_name } : null, version: r.version,
});
const SEL = `SELECT p.*, v.id AS v_id, v.name AS v_name FROM profiles p LEFT JOIN vehicles v ON v.driver_user_id = p.id`;

export async function getUser(db: Db, id: string) {
  const r = await db.query<UserRow>(`${SEL} WHERE p.id = $1`, [id]);
  return r.rows[0] ? userDto(r.rows[0]) : null;
}

export async function listUsers(db: Db, q: { role?: string; status?: string; limit?: string; cursor?: string }) {
  const limit = pageLimit(q.limit);
  const cur = decodeCursor(q.cursor);
  const args: unknown[] = [];
  const where: string[] = [];
  if (q.role) { args.push(q.role); where.push(`p.role = $${args.length}::user_role`); }
  if (q.status === "active") where.push("p.is_active");
  if (q.status === "disabled") where.push("NOT p.is_active");
  if (cur) { args.push(cur[0], cur[1]); where.push(`(p.created_at, p.id) < ($${args.length - 1}::timestamptz, $${args.length}::uuid)`); }
  args.push(limit + 1);
  const rows = (await db.query<UserRow>(`${SEL} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY p.created_at DESC, p.id DESC LIMIT $${args.length}`, args)).rows;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { data: page.map(userDto), meta: { nextCursor: rows.length > limit && last ? encodeCursor([last.created_at.toISOString(), last.id]) : null } };
}

export async function createUser(ctx: Ctx, actor: Actor, input: { email: string; fullName: string; role: "admin" | "coordinator" | "driver" }, requestId: string) {
  return withTx(ctx.db, async (tx) => {
    try {
      const r = await tx.query<{ id: string }>(`INSERT INTO profiles (email, full_name, role) VALUES ($1,$2,$3) RETURNING id`, [input.email.trim(), input.fullName, input.role]);
      await audit(tx, { actorId: actor.id, action: "user.created", entityType: "user", entityId: r.rows[0]!.id, requestId, metadata: { role: input.role } });
      return r.rows[0]!.id;
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw new AppError("EMAIL_EXISTS", "A user with this email already exists.");
      throw e;
    }
  }).then((id) => getUser(ctx.db, id));
}

export async function patchUser(ctx: Ctx, actor: Actor, id: string, input: { fullName?: string; role?: string; isActive?: boolean; version: number }, requestId: string) {
  const out = await withTx(ctx.db, async (tx) => {
    const cur = (await tx.query<{ role: string; is_active: boolean; version: number }>(`SELECT role, is_active, version FROM profiles WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!cur) throw new AppError("NOT_FOUND", "User not found.");
    if (cur.version !== input.version) throw new AppError("VERSION_CONFLICT", "This user was changed by someone else. Reload and try again.");
    if (input.role && input.role !== cur.role && cur.role === "driver") {
      const linked = await tx.query(`SELECT 1 FROM vehicles WHERE driver_user_id = $1`, [id]);
      if (linked.rowCount) throw new AppError("DRIVER_HAS_VEHICLE", "Unlink this driver from their vehicle before changing the role.");
    }
    try {
      await tx.query(
        `UPDATE profiles SET full_name = COALESCE($2, full_name), role = COALESCE($3::user_role, role), is_active = COALESCE($4, is_active), version = version + 1 WHERE id = $1`,
        [id, input.fullName ?? null, input.role ?? null, input.isActive ?? null],
      );
    } catch (e) {
      if ((e as { message?: string }).message?.includes("LAST_ADMIN")) throw new AppError("LAST_ADMIN", "At least one active admin must remain.");
      throw e;
    }
    await audit(tx, { actorId: actor.id, action: input.role && input.role !== cur.role ? "user.role_changed" : input.isActive === false ? "user.disabled" : "user.updated", entityType: "user", entityId: id, requestId, metadata: { role: input.role, isActive: input.isActive } });
    return { roleChanged: !!input.role && input.role !== cur.role, disabled: input.isActive === false && cur.is_active };
  });
  if (out.roleChanged || out.disabled) ctx.hub.resyncUser(id, out.disabled ? "account_disabled" : "role_changed");
  return getUser(ctx.db, id);
}