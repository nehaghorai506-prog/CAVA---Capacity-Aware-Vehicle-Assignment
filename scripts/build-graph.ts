import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDemoGrid, loadGraph } from "../apps/api/src/algorithms/graph";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const file = buildDemoGrid();
loadGraph(file); // throws if invalid
const body = JSON.stringify(file);
for (const p of ["data/graphs/demo-grid-v1.json", "apps/web/public/maps/demo-grid-v1.json"]) {
  const out = resolve(root, p);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, body + "\n");
  console.log("wrote", p, file.nodes.length, "nodes", file.edges.length, "directed edges", file.sha256);
}