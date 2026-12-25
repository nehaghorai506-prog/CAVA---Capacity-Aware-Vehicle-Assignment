import type { GraphFile } from "./types";

export interface SearchStep { nodeId: string; via: string | null; distanceM: number }
export interface SearchRun { steps: SearchStep[]; path: string[]; distanceM: number }

/** Plain Dijkstra over the shipped grid file. Used by the landing hero to show the real search; the API runs the authoritative one. */
export function dijkstraRun(graph: GraphFile, from: string, to: string): SearchRun | null {
  const adj = new Map<string, { to: string; d: number }[]>();
  for (const e of graph.edges) (adj.get(e.from) ?? adj.set(e.from, []).get(e.from)!).push({ to: e.to, d: e.distanceM });
  for (const l of adj.values()) l.sort((a, b) => (a.to < b.to ? -1 : 1));
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string | null>([[from, null]]);
  const done = new Set<string>();
  const open: { d: number; id: string }[] = [{ d: 0, id: from }];
  const steps: SearchStep[] = [];
  while (open.length) {
    open.sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1));
    const cur = open.shift()!;
    if (done.has(cur.id)) continue;
    done.add(cur.id);
    steps.push({ nodeId: cur.id, via: prev.get(cur.id) ?? null, distanceM: cur.d });
    if (cur.id === to) break;
    for (const e of adj.get(cur.id) ?? []) {
      const nd = cur.d + e.d;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, cur.id); open.push({ d: nd, id: e.to }); }
    }
  }
  if (!done.has(to)) return null;
  const path: string[] = [];
  for (let c: string | null | undefined = to; c != null; c = prev.get(c)) path.push(c);
  return { steps, path: path.reverse(), distanceM: dist.get(to)! };
}
