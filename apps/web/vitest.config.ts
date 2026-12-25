import { defineConfig } from "vitest/config";
import { resolve } from "node:path";
export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": resolve(__dirname, "src") } },
  test: { environment: "jsdom", include: ["test/**/*.test.{ts,tsx}"], css: false },
});