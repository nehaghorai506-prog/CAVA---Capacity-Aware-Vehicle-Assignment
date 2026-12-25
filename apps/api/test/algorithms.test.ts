import { describe, expect, it } from "vitest";
import { buildDemoGrid, loadGraph, snap } from "../src/algorithms/graph";
import { dijkstra, distanceMatrix, shortestLeg } from "../src/algorithms/dijkstra";
import { greedyBaseline, planRoutes, type PlanInput } from "../src/algorithms/planner";
import { mulberry32 } from "../src/algorithms/rng";

const graph = loadGraph(buildDemoGrid());
const NODE: Record<string, string> = { O1: "r1c2", O2: "r2c6", O3: "r6c7", O4: "r7c3", O5: "r5c1", O6: "r3c5" };
const W: Record<string, number> = { O1: 180, O2: 220, O3: 90, O4: 150, O5: 120, O6: 60 };

function input(codes: string[], vehicles: PlanInput["vehicles"], prev: Record<string, string> = {}, seed = 20261225): PlanInput {
  const nodes = [graph.depotNodeId, ...codes.map((c) => NODE[c]!)];
  const D = distanceMatrix(graph, nodes) as number[][];
  return {
    vehicles,
    orders: codes.map((c) => ({ id: c, code: c, weightKg: W[c]!, prevVehicleId: prev[c] ?? null })),
    D, seed, now: () => 0,
  };
}
const V = [
  { id: "A", name: "Van A", capacityKg: 500, committedKg: 0 },
  { id: "B", name: "Van B", capacityKg: 300, committedKg: 0 },
  { id: "C", name: "Auto C", capacityKg: 200, committedKg: 0 },
];

describe("demo graph (TC-040)", () => {
  it("has 81 nodes, 288 directed edges, exact grid distances and a stable checksum", () => {
    expect(graph.nodes).toHaveLength(81);
    expect(graph.edges).toHaveLength(288);
    expect(buildDemoGrid().sha256).toBe(graph.sha256);
    const e = graph.edges.filter((x) => x.from === "r4c4" && x.to === "r4c5");
    expect(e[0]!.distanceM).toBeGreaterThan(1000);
    expect(e[0]!.distanceM).toBeLessThan(1120);
  });
  it("rejects a tampered graph", () => {
    const g = buildDemoGrid();
    g.edges[0]!.distanceM += 1;
    expect(() => loadGraph(g)).toThrow(/checksum/);
  });
  it("snaps seed orders exactly", () => {
    expect(snap(graph, 19.02, 73.06)?.nodeId).toBe("r2c6");
    expect(snap(graph, 25, 80)).toBeNull();
  });
});

describe("dijkstra (TC-041)", () => {
  it("finds a Manhattan-length path on the grid and a deterministic trace", () => {
    const leg = shortestLeg(graph, "r4c4", "r2c6")!;
    expect(leg.nodeIds[0]).toBe("r4c4");
    expect(leg.nodeIds.at(-1)).toBe("r2c6");
    expect(leg.nodeIds).toHaveLength(5);
    expect(leg.settled[0]).toEqual({ nodeId: "r4c4", distanceM: 0, viaNodeId: null });
    expect(shortestLeg(graph, "r4c4", "r2c6")!.settled).toEqual(leg.settled);
    expect(leg.distanceM).toBe(dijkstra(graph, "r4c4").dist.get("r2c6"));
  });
  it("matrix is symmetric on an undirected grid", () => {
    const m = distanceMatrix(graph, ["r4c4", "r1c2", "r7c3"]) as number[][];
    expect(m[0]![1]).toBe(m[1]![0]);
    expect(m[2]![2]).toBe(0);
  });
});

describe("planner (TC-020..TC-027)", () => {
  const all = ["O1", "O2", "O3", "O4", "O5", "O6"];
  it("serves all six demo orders without overload", () => {
    const r = planRoutes(input(all, V));
    expect(r.servedCount).toBe(6);
    expect(r.unassigned).toHaveLength(0);
    r.vehicles.forEach((v) => expect(v.loadKg).toBeLessThanOrEqual(V[v.vehicleIndex]!.capacityKg));
    const placed = r.vehicles.flatMap((v) => v.orderIndices).sort();
    expect(placed).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("is never worse than greedy and is deterministic for a seed", () => {
    const i = input(all, V);
    const r1 = planRoutes(i), r2 = planRoutes(i);
    expect(r1.fitness).toBeGreaterThanOrEqual(greedyBaseline(i).score.fitness);
    expect(r1.vehicles).toEqual(r2.vehicles);
    expect(r1.stoppedBy).not.toBe("time_budget");
  });
  it("flags an order heavier than every vehicle, never forcing it in", () => {
    const i = input(["O2"], [{ id: "C", name: "Auto C", capacityKg: 200, committedKg: 0 }]);
    const r = planRoutes(i);
    expect(r.servedCount).toBe(0);
    expect(r.unassigned[0]!.reasonCode).toBe("ORDER_TOO_HEAVY");
  });
  it("demo re-plan: Van B broken, O2 delivered on Van A => Auto C = O6+O3, O1 unassigned", () => {
    const vehicles = [
      { id: "A", name: "Van A", capacityKg: 500, committedKg: 220 },
      { id: "C", name: "Auto C", capacityKg: 200, committedKg: 0 },
    ];
    const i = input(["O1", "O3", "O4", "O5", "O6"], vehicles, { O4: "A", O5: "A", O6: "C" });
    const r = planRoutes(i);
    const codes = (v: number) => r.vehicles[v]!.orderIndices.map((x) => i.orders[x]!.code).sort();
    expect(codes(0)).toEqual(["O4", "O5"]);
    expect(codes(1)).toEqual(["O3", "O6"]);
    expect(r.vehicles[1]!.loadKg).toBe(150);
    expect(r.unassigned.map((u) => i.orders[u.orderIndex]!.code)).toEqual(["O1"]);
    expect(r.unassigned[0]!.reasonCode).toBe("NO_VEHICLE_AVAILABLE");
  });
  it("property: 500 random inputs never overload and always partition orders", () => {
    const rng = mulberry32(7);
    for (let t = 0; t < 500; t++) {
      const n = 1 + Math.floor(rng() * 8), m = 1 + Math.floor(rng() * 3);
      const nodes = Array.from({ length: n }, () => `r${Math.floor(rng() * 9)}c${Math.floor(rng() * 9)}`);
      const D = distanceMatrix(graph, [graph.depotNodeId, ...nodes]) as number[][];
      const inp: PlanInput = {
        vehicles: Array.from({ length: m }, (_, k) => ({ id: `v${k}`, name: `V${k}`, capacityKg: 100 + Math.floor(rng() * 400), committedKg: 0 })),
        orders: nodes.map((_, k) => ({ id: `o${k}`, code: `O${k}`, weightKg: 10 + Math.floor(rng() * 300), prevVehicleId: null })),
        D, seed: t, now: () => 0,
      };
      const r = planRoutes(inp);
      r.vehicles.forEach((v) => expect(v.loadKg).toBeLessThanOrEqual(inp.vehicles[v.vehicleIndex]!.capacityKg));
      const all = [...r.vehicles.flatMap((v) => v.orderIndices), ...r.unassigned.map((u) => u.orderIndex)].sort((a, b) => a - b);
      expect(all).toEqual(nodes.map((_, k) => k));
    }
  }, 120000);
  it("rejects more than 40 orders or 8 vehicles", () => {
    const many = Array.from({ length: 41 }, (_, k) => ({ id: `o${k}`, code: `O${k}`, weightKg: 1, prevVehicleId: null }));
    expect(() => planRoutes({ vehicles: V, orders: many, D: [[0]], seed: 1 })).toThrow();
  });
});