// Offline build step (docs/20 section 8): OpenStreetMap roads -> CAVA graph JSON.
// Runs once on a developer machine. The API never calls Overpass at request time.
// Usage: node scripts/build-osm-graph.mjs [--bbox south,west,north,east] [--version osm-navi-mumbai-v1] [--depot lat,lng] [--depot-label "Depot (…)"]
// Kolkata: --bbox 22.510,88.330,22.590,88.400 --version osm-kolkata-v1 --depot 22.5585,88.3650 --depot-label "Depot (Moulali, Kolkata)"
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const [S, W, N, E] = arg("bbox", "19.0,73.0,19.08,73.08").split(",").map(Number);
const VERSION = arg("version", "osm-navi-mumbai-v1");
const [DLAT, DLNG] = arg("depot", "19.04,73.04").split(",").map(Number);
const DEPOT = { lat: DLAT, lng: DLNG, label: arg("depot-label", "Depot (Navi Mumbai)") };
const CLASSES = "motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link";
const SPEED = { motorway: 60, trunk: 50, primary: 40, secondary: 35, tertiary: 30, unclassified: 25, residential: 25, living_street: 15 };

const hav = (a, b) => {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};
const speedFor = (hw) => SPEED[hw.replace("_link", "")] ?? 25;

const query = `[out:json][timeout:180];(way["highway"~"^(${CLASSES})$"]["access"!~"private|no"]["motor_vehicle"!~"no|private"](${S},${W},${N},${E}););out body;>;out skel qt;`;
console.log("querying Overpass for", S, W, N, E);
let res;
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://lz4.overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
outer: for (let round = 0; round < 3; round++) {
  for (const url of MIRRORS) {
    try {
      res = await fetch(url, { method: "POST", headers: { "User-Agent": "cava-graph-builder/1.0 (offline build)", "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: "data=" + encodeURIComponent(query) });
      if (res.ok) break outer;
      console.log(url, res.status);
    } catch (e) { console.log(url, e.message); }
  }
  await new Promise((r) => setTimeout(r, 8000));
}
if (!res?.ok) { console.error("Overpass unavailable"); process.exit(1); }
const osm = await res.json();

const coord = new Map();
const ways = [];
for (const el of osm.elements) {
  if (el.type === "node") coord.set(el.id, [el.lat, el.lon]);
  else if (el.type === "way") ways.push(el);
}
console.log("raw:", coord.size, "nodes,", ways.length, "ways");

// intersections = nodes used by 2+ ways or that are way endpoints
const uses = new Map();
for (const w of ways) w.nodes.forEach((n, i) => uses.set(n, (uses.get(n) ?? 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1)));
const isKey = (n) => (uses.get(n) ?? 0) >= 2;

const directed = new Map(); // "a>b" -> edge (keep shortest)
const add = (a, b, distanceM, durationS, geom) => {
  if (a === b) return;
  const k = `${a}>${b}`;
  const cur = directed.get(k);
  if (!cur || cur.distanceM > distanceM) directed.set(k, { a, b, distanceM, durationS, geom });
};
for (const w of ways) {
  const hw = w.tags?.highway ?? "residential";
  const oneway = w.tags?.oneway;
  const round = w.tags?.junction === "roundabout";
  const oneForward = oneway === "yes" || oneway === "1" || oneway === "true" || round;
  const oneBackward = oneway === "-1";
  const fwd = !oneBackward;
  const bwd = !oneForward;
  const speed = speedFor(hw) / 3.6;
  let start = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    if (!isKey(w.nodes[i]) && i !== w.nodes.length - 1) continue;
    const seg = w.nodes.slice(start, i + 1).filter((n) => coord.has(n));
    start = i;
    if (seg.length < 2) continue;
    let len = 0;
    for (let j = 1; j < seg.length; j++) len += hav(coord.get(seg[j - 1]), coord.get(seg[j]));
    const d = Math.max(1, Math.round(len));
    const t = Math.max(1, Math.round(d / speed));
    const geom = seg.map((n) => [Number(coord.get(n)[1].toFixed(5)), Number(coord.get(n)[0].toFixed(5))]);
    const a = seg[0], b = seg[seg.length - 1];
    if (fwd) add(a, b, d, t, geom);
    if (bwd) add(b, a, d, t, geom.slice().reverse());
  }
}
console.log("directed edges before SCC:", directed.size);

// largest strongly connected component (iterative Kosaraju)
const out = new Map(), inn = new Map();
for (const e of directed.values()) { (out.get(e.a) ?? out.set(e.a, []).get(e.a)).push(e.b); (inn.get(e.b) ?? inn.set(e.b, []).get(e.b)).push(e.a); }
const nodesAll = [...new Set([...out.keys(), ...inn.keys()])];
const seen = new Set(), order = [];
for (const s of nodesAll) {
  if (seen.has(s)) continue;
  const st = [[s, 0]]; seen.add(s);
  while (st.length) {
    const top = st[st.length - 1];
    const nb = out.get(top[0]) ?? [];
    if (top[1] < nb.length) { const n = nb[top[1]++]; if (!seen.has(n)) { seen.add(n); st.push([n, 0]); } }
    else { order.push(top[0]); st.pop(); }
  }
}
const comp = new Map();
let best = [], cid = 0;
for (const s of order.reverse()) {
  if (comp.has(s)) continue;
  const members = [], st = [s]; comp.set(s, cid);
  while (st.length) { const n = st.pop(); members.push(n); for (const p of inn.get(n) ?? []) if (!comp.has(p)) { comp.set(p, cid); st.push(p); } }
  if (members.length > best.length) best = members;
  cid++;
}
const keep = new Set(best);
const kept = [...directed.values()].filter((e) => keep.has(e.a) && keep.has(e.b));
console.log("largest SCC:", keep.size, "nodes,", kept.length, "directed edges");
if (keep.size > 25000) { console.error("graph too large (>25,000 nodes). Reduce --bbox."); process.exit(1); }

const sorted = [...keep].sort((x, y) => x - y);
const idOf = new Map(sorted.map((n, i) => [n, `n${i}`]));
const nodes = sorted.map((n) => ({ id: idOf.get(n), lat: Number(coord.get(n)[0].toFixed(6)), lng: Number(coord.get(n)[1].toFixed(6)) }));
const edges = kept
  .map((e) => ({ from: idOf.get(e.a), to: idOf.get(e.b), distanceM: e.distanceM, durationS: e.durationS, geom: e.geom }))
  .sort((x, y) => (x.from === y.from ? (x.to < y.to ? -1 : 1) : x.from < y.from ? -1 : 1));

// depot snaps to the nearest kept node
let depot = nodes[0], bd = Infinity;
for (const n of nodes) { const d = hav([DEPOT.lat, DEPOT.lng], [n.lat, n.lng]); if (d < bd) { bd = d; depot = n; } }
console.log("depot snapped", Math.round(bd), "m to", depot.id);

const file = {
  version: VERSION, kind: "osm", simulated: false,
  label: "OpenStreetMap roads — estimated distance and time, not live traffic",
  attribution: "© OpenStreetMap contributors",
  sha256: createHash("sha256").update(JSON.stringify({ nodes, edges })).digest("hex"),
  speedKph: null, depotNodeId: depot.id, depotLabel: DEPOT.label,
  bounds: [[W, S], [E, N]], nodes, edges,
};
mkdirSync(dirname("data/graphs/x"), { recursive: true });
const body = JSON.stringify(file);
writeFileSync(`data/graphs/${VERSION}.json`, body + "\n");
console.log(`wrote data/graphs/${VERSION}.json`, (body.length / 1e6).toFixed(2), "MB", nodes.length, "nodes", edges.length, "edges");
