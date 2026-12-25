// Serve the MapLibre worker from our own origin (CSP allows only self; no CDN fetch).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("maplibre-gl/package.json")) + "/dist";
mkdirSync("public/maps", { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  try { copyFileSync(join(dist, f), join("public/maps", f)); } catch { /* optional file */ }
}
console.log("maplibre worker copied to public/maps");
