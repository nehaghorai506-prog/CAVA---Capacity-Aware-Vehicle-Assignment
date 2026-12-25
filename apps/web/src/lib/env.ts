// NEXT_PUBLIC_* values are inlined at build time. Nothing here is secret.
const raw = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/api/v1",
  wsUrl: process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8080/api/v1/ws",
  auth0Domain: process.env.NEXT_PUBLIC_AUTH0_DOMAIN ?? "",
  auth0ClientId: process.env.NEXT_PUBLIC_AUTH0_CLIENT_ID ?? "",
  auth0Audience: process.env.NEXT_PUBLIC_AUTH0_AUDIENCE ?? "",
  dbFallback: process.env.NEXT_PUBLIC_AUTH0_DB_FALLBACK === "true",
};

const isPlaceholder = (v: string) => !v || v.startsWith("<") || v.includes("not-yet-created");

export const env = {
  ...raw,
  apiUrl: raw.apiUrl.replace(/\/$/, ""),
  auth0Configured: !isPlaceholder(raw.auth0Domain) && !isPlaceholder(raw.auth0ClientId) && !isPlaceholder(raw.auth0Audience),
};
