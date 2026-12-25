import { createHash } from "node:crypto";
import { GRAPH } from "@cava/shared";
import { durationS, haversineM } from "./geo";

export interface GNode { id: string; row?: number; col?: number; lat: number; lng: number }
export interface GEdge { from: string; to: string; distanceM: number; durationS: number; geom?: [number, number][] }
export type GraphKind = "grid" | "osm";
export interface GraphFile {
  version: string; label: string; kind?: GraphKind; simulated: boolean; attribution?: string; sha256: string; speedKph: number | null;
  depotNodeId: string; depotLabel: string; bounds?: [[number, number], [number, number]]; nodes: GNode[]; edges: GEdge[];
}
export interface AdjEdge { to: string; distanceM: number; durationS: number; geom?: [number, number][] }
export interface Graph extends GraphFile {
  kind: GraphKind;
  adj: Map<string, AdjEdge[]>;
  byId: Map<string, GNode>;
  /** Largest distance a stop may sit from the nearest road node before it is treated as unreachable. */
  snapLimitM: number;
  /** Mean speed implied by the edges, used for display when speedKph is not fixed. */
  meanKph: number;
}

const r4 = (n: number) => Number(n.toFixed(4));
export const nodeId = (row: number, col: number) => `r${row}c${col}`;

export function checksum(nodes: GNode[], edges: GEdge[]): string {
  return createHash("sha256").update(JSON.stringify({ nodes, edges })).digest("hex");
}

export function buildDemoGrid(): GraphFile {
  const nodes: GNode[] = [];
  for (let row = 0; row < GRAPH.rows; row++)
    for (let col = 0; col < GRAPH.cols; col++)
      nodes.push({ id: nodeId(row, col), row, col, lat: r4(19 + row * 0.01), lng: r4(73 + col * 0.01) });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: GEdge[] = [];
  const add = (a: GNode, b: GNode) => {
    const d = Math.round(haversineM(a.lat, a.lng, b.lat, b.lng));
    edges.push({ from: a.id, to: b.id, distanceM: d, durationS: durationS(d) });
    edges.push({ from: b.id, to: a.id, distanceM: d, durationS: durationS(d) });
  };
  for (let row = 0; row < GRAPH.rows; row++)
    for (let col = 0; col < GRAPH.cols; col++) {
      const a = byId.get(nodeId(row, col))!;
      if (col < GRAPH.cols - 1) add(a, byId.get(nodeId(row, col + 1))!);
      if (row < GRAPH.rows - 1) add(a, byId.get(nodeId(row + 1, col))!);
    }
  return {
    version: GRAPH.version, label: GRAPH.label, kind: "grid", simulated: true, sha256: checksum(nodes, edges),
    speedKph: GRAPH.speedKph, depotNodeId: GRAPH.depotNodeId, depotLabel: GRAPH.depotLabel, nodes, edges,
  };
}

/** Validates the file and builds adjacency. Throws with a readable reason when invalid. */
export function loadGraph(file: GraphFile): Graph {
  const kind: GraphKind = file.kind ?? "grid";
  if (!file.version) throw new Error("graph has no version");
  if (file.version === GRAPH.version) {
    if (file.nodes.length !== GRAPH.nodeCount) throw new Error(`expected ${GRAPH.nodeCount} nodes, got ${file.nodes.length}`);
    if (file.edges.length !== GRAPH.directedEdges) throw new Error(`expected ${GRAPH.directedEdges} directed edges, got ${file.edges.length}`);
  } else if (kind === "osm") {
    if (file.nodes.length < 2 || file.nodes.length > 25000) throw new Error(`OSM graph size ${file.nodes.length} is outside 2..25000 nodes`);
    if (file.edges.length > 60000) throw new Error(`OSM graph has ${file.edges.length} directed edges (limit 60000 without review)`);
  } else throw new Error(`unknown graph ${file.version}`);
  const byId = new Map<string, GNode>();
  for (const n of file.nodes) {
    if (byId.has(n.id)) throw new Error(`duplicate node ${n.id}`);
    if (!Number.isFinite(n.lat) || !Number.isFinite(n.lng)) throw new Error(`bad coordinates on ${n.id}`);
    byId.set(n.id, n);
  }
  if (!byId.has(file.depotNodeId)) throw new Error("depot node is not in the graph");
  if (checksum(file.nodes, file.edges) !== file.sha256) throw new Error("graph checksum mismatch");
  const adj = new Map<string, AdjEdge[]>();
  const radj = new Map<string, string[]>();
  for (const n of file.nodes) { adj.set(n.id, []); radj.set(n.id, []); }
  const seen = new Set<string>();
  let dist = 0, secs = 0;
  for (const e of file.edges) {
    if (!byId.has(e.from) || !byId.has(e.to)) throw new Error(`edge references missing node ${e.from}->${e.to}`);
    if (!Number.isInteger(e.distanceM) || e.distanceM <= 0) throw new Error(`edge ${e.from}->${e.to} has bad distance`);
    const k = `${e.from}>${e.to}`;
    if (seen.has(k)) throw new Error(`duplicate edge ${k}`);
    seen.add(k);
    adj.get(e.from)!.push({ to: e.to, distanceM: e.distanceM, durationS: e.durationS, geom: e.geom });
    radj.get(e.to)!.push(e.from);
    dist += e.distanceM; secs += e.durationS;
  }
  if (kind === "grid") for (const e of file.edges) if (!seen.has(`${e.to}>${e.from}`)) throw new Error(`missing reverse edge for ${e.from}->${e.to}`);
  for (const list of adj.values()) list.sort((a, b) => (a.to < b.to ? -1 : 1));
  // strong connectivity through the depot: everything reachable from it, and it reachable from everything
  const reach = (start: string, next: (id: string) => string[]) => {
    const vis = new Set([start]);
    const st = [start];
    while (st.length) for (const to of next(st.pop()!)) if (!vis.has(to)) { vis.add(to); st.push(to); }
    return vis.size;
  };
  if (reach(file.depotNodeId, (id) => adj.get(id)!.map((e) => e.to)) !== file.nodes.length || reach(file.depotNodeId, (id) => radj.get(id)!) !== file.nodes.length)
    throw new Error("graph is not strongly connected");
  return { ...file, kind, adj, byId, snapLimitM: kind === "osm" ? 2000 : 500, meanKph: secs > 0 ? (dist / secs) * 3.6 : 25 };
}

/** Nearest node by haversine; null when farther than the graph's snap limit. */
export function snap(graph: Graph, lat: number, lng: number, limitM = graph.snapLimitM): { nodeId: string; distanceM: number } | null {
  let best: { nodeId: string; distanceM: number } | null = null;
  for (const n of graph.nodes) {
    const d = haversineM(lat, lng, n.lat, n.lng);
    if (!best || d < best.distanceM || (d === best.distanceM && n.id < best.nodeId)) best = { nodeId: n.id, distanceM: d };
  }
  return best && best.distanceM <= limitM ? best : null;
}

/** [lng, lat] polyline for a node path. Uses the stored road geometry on OSM graphs. */
export function pathCoordinates(graph: Graph, nodeIds: string[]): [number, number][] {
  const out: [number, number][] = [];
  const push = (c: [number, number]) => { const l = out[out.length - 1]; if (!l || l[0] !== c[0] || l[1] !== c[1]) out.push(c); };
  const first = graph.byId.get(nodeIds[0]!);
  if (first) push([first.lng, first.lat]);
  for (let i = 1; i < nodeIds.length; i++) {
    const edge = graph.adj.get(nodeIds[i - 1]!)?.find((e) => e.to === nodeIds[i]);
    if (edge?.geom?.length) edge.geom.forEach((c) => push(c));
    else { const n = graph.byId.get(nodeIds[i]!)!; push([n.lng, n.lat]); }
  }
  return out;
}
