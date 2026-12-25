import type { Graph } from "./graph";

interface HeapItem { d: number; id: string }
class MinHeap {
  private a: HeapItem[] = [];
  get size() { return this.a.length; }
  private less(x: HeapItem, y: HeapItem) { return x.d < y.d || (x.d === y.d && x.id < y.id); }
  push(it: HeapItem) {
    const a = this.a; a.push(it);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!this.less(a[i]!, a[p]!)) break; [a[i], a[p]] = [a[p]!, a[i]!]; i = p; }
  }
  pop(): HeapItem | undefined {
    const a = this.a; if (!a.length) return undefined;
    const top = a[0]!; const last = a.pop()!;
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && this.less(a[l]!, a[m]!)) m = l;
        if (r < a.length && this.less(a[r]!, a[m]!)) m = r;
        if (m === i) break; [a[i], a[m]] = [a[m]!, a[i]!]; i = m;
      }
    }
    return top;
  }
}

export interface Settled { nodeId: string; distanceM: number; viaNodeId: string | null }
export interface DijkstraResult {
  dist: Map<string, number>;
  prev: Map<string, string | null>;
  settled: Settled[];
  reachedTarget: boolean;
}

/** Single-source Dijkstra. With a target, stops as soon as the target is settled. */
export function dijkstra(graph: Graph, source: string, target?: string): DijkstraResult {
  const dist = new Map<string, number>([[source, 0]]);
  const prev = new Map<string, string | null>([[source, null]]);
  const done = new Set<string>();
  const settled: Settled[] = [];
  const heap = new MinHeap();
  heap.push({ d: 0, id: source });
  let reachedTarget = false;
  for (let it = heap.pop(); it; it = heap.pop()) {
    if (done.has(it.id) || it.d > (dist.get(it.id) ?? Infinity)) continue;
    done.add(it.id);
    settled.push({ nodeId: it.id, distanceM: it.d, viaNodeId: prev.get(it.id) ?? null });
    if (it.id === target) { reachedTarget = true; break; }
    for (const e of graph.adj.get(it.id) ?? []) {
      const nd = it.d + e.distanceM;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, it.id); heap.push({ d: nd, id: e.to }); }
    }
  }
  return { dist, prev, settled, reachedTarget };
}

export function pathTo(res: DijkstraResult, target: string): string[] | null {
  if (!res.dist.has(target)) return null;
  const out: string[] = [];
  for (let c: string | null | undefined = target; c != null; c = res.prev.get(c)) out.push(c);
  return out.reverse();
}

export interface Leg { fromNodeId: string; toNodeId: string; distanceM: number; durationS: number; nodeIds: string[]; settled: Settled[] }

export function shortestLeg(graph: Graph, from: string, to: string): Leg | null {
  const res = dijkstra(graph, from, to);
  if (!res.reachedTarget) return null;
  const nodeIds = pathTo(res, to)!;
  let durationS = 0;
  for (let i = 1; i < nodeIds.length; i++) durationS += graph.adj.get(nodeIds[i - 1]!)!.find((e) => e.to === nodeIds[i])!.durationS;
  return { fromNodeId: from, toNodeId: to, distanceM: res.dist.get(to)!, durationS, nodeIds, settled: res.settled };
}

/** Integer distance matrix over a list of snapped nodes; null where unreachable. */
export function distanceMatrix(graph: Graph, nodeIds: string[]): (number | null)[][] {
  return nodeIds.map((src) => {
    const r = dijkstra(graph, src);
    return nodeIds.map((dst) => (r.dist.has(dst) ? r.dist.get(dst)! : null));
  });
}