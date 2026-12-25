import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { AppError } from "@cava/shared";
import type { Actor, Ctx } from "../context";
import { audit } from "./audit";
import { withTx } from "../db/pool";

export interface VerifiedToken { sub: string; email?: string; emailVerified: boolean; payload: JWTPayload; raw: string }
export type UserinfoFetcher = (accessToken: string) => Promise<{ email?: string; email_verified?: boolean } | null>;

/** Auth0 /userinfo (official endpoint). Used only when the access token carries no email claim. */
export function auth0Userinfo(domain: string): UserinfoFetcher {
  return async (accessToken) => {
    try {
      const r = await fetch(`https://${domain}/userinfo`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(4000) });
      return r.ok ? ((await r.json()) as { email?: string; email_verified?: boolean }) : null;
    } catch { return null; }
  };
}
export type TokenVerifier = (token: string) => Promise<VerifiedToken>;

export function createVerifier(opts: {
  issuer: string; audience: string; emailClaim: string; emailVerifiedClaim: string; jwks: JWTVerifyGetKey;
}): TokenVerifier {
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, opts.jwks, {
        issuer: opts.issuer, audience: opts.audience, algorithms: ["RS256"], clockTolerance: 5,
      });
      if (!payload.sub) throw new AppError("TOKEN_INVALID", "The sign-in token is not valid.");
      const email = payload[opts.emailClaim];
      const verified = payload[opts.emailVerifiedClaim];
      return { sub: payload.sub, email: typeof email === "string" ? email : undefined, emailVerified: verified === true, payload, raw: token };
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (e instanceof errors.JWTExpired) throw new AppError("TOKEN_EXPIRED", "Your sign-in has expired. Sign in again.");
      throw new AppError("TOKEN_INVALID", "The sign-in token is not valid.");
    }
  };
}

export function remoteJwks(domain: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(`https://${domain}/.well-known/jwks.json`), { cooldownDuration: 30_000, cacheMaxAge: 600_000 });
}

interface Row { id: string; email: string; full_name: string; role: Actor["role"]; is_active: boolean; auth0_sub: string | null; version: number; v_id: string | null; v_name: string | null }
const SELECT = `SELECT p.id, p.email, p.full_name, p.role, p.is_active, p.auth0_sub, p.version, v.id AS v_id, v.name AS v_name
  FROM profiles p LEFT JOIN vehicles v ON v.driver_user_id = p.id AND v.status <> 'inactive'`;

const toActor = (r: Row): Actor => ({
  id: r.id, email: r.email, fullName: r.full_name, role: r.role, isActive: r.is_active, authLinked: r.auth0_sub !== null,
  version: r.version, vehicle: r.v_id ? { id: r.v_id, name: r.v_name! } : null,
});

/** Resolve the CAVA profile for a verified token; binds the Auth0 sub on first verified sign-in. */
export async function resolveActor(ctx: Ctx, t: VerifiedToken, requestId?: string): Promise<Actor> {
  const bySub = await ctx.db.query<Row>(`${SELECT} WHERE p.auth0_sub = $1`, [t.sub]);
  if (bySub.rows[0]) {
    const a = toActor(bySub.rows[0]);
    if (!a.isActive) throw new AppError("USER_DISABLED", "This account has been disabled. Ask an administrator.");
    return a;
  }
  if (!t.email && ctx.userinfo) {
    const ui = await ctx.userinfo(t.raw);
    if (ui?.email) { t = { ...t, email: ui.email, emailVerified: ui.email_verified === true }; }
  }
  if (!t.email) throw new AppError("EMAIL_CLAIM_MISSING", "Sign-in did not include an email address.");
  if (!t.emailVerified) throw new AppError("EMAIL_NOT_VERIFIED", "Verify your email address with your sign-in provider, then try again.");
  const email = t.email.trim().toLowerCase();
  const byEmail = await ctx.db.query<Row>(`${SELECT} WHERE lower(p.email) = $1`, [email]);
  const row = byEmail.rows[0];
  if (!row) throw new AppError("USER_NOT_PROVISIONED", "This account has not been set up in CAVA. Ask an administrator.");
  if (row.auth0_sub && row.auth0_sub !== t.sub) throw new AppError("ACCOUNT_LINK_CONFLICT", "This email is already linked to a different sign-in account.");
  if (!row.is_active) throw new AppError("USER_DISABLED", "This account has been disabled. Ask an administrator.");
  const linked = await withTx(ctx.db, async (tx) => {
    const u = await tx.query(`UPDATE profiles SET auth0_sub = $2, linked_at = now(), version = version + 1 WHERE id = $1 AND auth0_sub IS NULL RETURNING id`, [row.id, t.sub]);
    if (u.rowCount === 1) await audit(tx, { actorId: row.id, action: "user.identity_linked", entityType: "user", entityId: row.id, requestId, metadata: { provider: t.sub.split("|")[0] } });
    return u.rowCount === 1;
  }).catch((e: { code?: string }) => {
    if (e.code === "23505") throw new AppError("ACCOUNT_LINK_CONFLICT", "This sign-in account is already linked to another CAVA user.");
    throw e;
  });
  if (!linked) {
    const again = await ctx.db.query<Row>(`${SELECT} WHERE p.id = $1`, [row.id]);
    if (again.rows[0]!.auth0_sub !== t.sub) throw new AppError("ACCOUNT_LINK_CONFLICT", "This email is already linked to a different sign-in account.");
    return toActor(again.rows[0]!);
  }
  const fresh = await ctx.db.query<Row>(`${SELECT} WHERE p.id = $1`, [row.id]);
  return toActor(fresh.rows[0]!);
}