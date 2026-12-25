import { z } from "zod";

const placeholder = (v: string) => v.startsWith("<") || v.includes("not-yet-created");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().optional(),
  AUTH0_DOMAIN: z.string().min(1),
  AUTH0_AUDIENCE: z.string().min(1),
  AUTH0_EMAIL_CLAIM: z.string().default("https://cava.innoventix.app/claims/email"),
  AUTH0_EMAIL_VERIFIED_CLAIM: z.string().default("https://cava.innoventix.app/claims/email_verified"),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  GRAPH_PATH: z.string().optional(),
  BODY_LIMIT_BYTES: z.coerce.number().int().default(65536),
  // Local end-to-end only: verify tokens from a local issuer (scripts/dev-issuer.ts). Refused in production.
  AUTH_DEV_JWKS_URL: z.string().url().optional(),
  AUTH_DEV_ISSUER: z.string().optional(),
});

export type Config = z.infer<typeof schema> & { corsOrigins: string[]; authConfigured: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env, opts: { requireRealAuth?: boolean } = {}): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${msg}`);
  }
  const c = parsed.data;
  const authConfigured = (!placeholder(c.AUTH0_AUDIENCE) && !placeholder(c.AUTH0_DOMAIN)) || (!!c.AUTH_DEV_JWKS_URL && !!c.AUTH_DEV_ISSUER && !placeholder(c.AUTH0_AUDIENCE));
  if (opts.requireRealAuth && !authConfigured)
    throw new Error("AUTH0_AUDIENCE is still a placeholder. Create an Auth0 API and set its identifier before using real Auth0 sign-in.");
  if (c.NODE_ENV === "production" && (c.AUTH_DEV_JWKS_URL || c.AUTH_DEV_ISSUER)) throw new Error("AUTH_DEV_* must not be set in production");
  const corsOrigins = c.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean);
  if (c.NODE_ENV === "production" && corsOrigins.some((o) => o === "*"))
    throw new Error("CORS_ORIGIN must not be * in production");
  return { ...c, corsOrigins, authConfigured };
}