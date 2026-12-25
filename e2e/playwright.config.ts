import { defineConfig } from "@playwright/test";

const DB = "postgresql://cava:cava_local_only@localhost:54329/cava_e2e";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  timeout: 120_000,
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3000", trace: "off", launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } },
  webServer: [
    { command: "pnpm --filter @cava/api dev:issuer", url: "http://127.0.0.1:4010/jwks.json", reuseExistingServer: true, timeout: 120_000, env: { AUTH0_AUDIENCE: "https://api.cava.local" } },
    {
      command: "pnpm --filter @cava/api exec tsx src/server.ts",
      url: "http://localhost:8080/api/v1/health/live",
      reuseExistingServer: true,
      timeout: 180_000,
      env: {
        NODE_ENV: "development", PORT: "8080", DATABASE_URL: DB, REDIS_URL: "redis://localhost:63799", LOG_LEVEL: "warn",
        AUTH0_DOMAIN: "dev-issuer.local", AUTH0_AUDIENCE: "https://api.cava.local",
        AUTH_DEV_JWKS_URL: "http://127.0.0.1:4010/jwks.json", AUTH_DEV_ISSUER: "http://127.0.0.1:4010/", CORS_ORIGIN: "http://localhost:3000", GRAPH_PATH: process.env.E2E_GRAPH ?? "",
      },
    },
    { command: "pnpm exec serve apps/web/out -l 3000 --no-clipboard", url: "http://localhost:3000/", reuseExistingServer: true, timeout: 60_000 },
  ],
});
