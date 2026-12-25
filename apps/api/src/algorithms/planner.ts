import { NEAR_LIMIT_RATIO, PLAN_LIMITS, type UnassignedReason } from "@cava/shared";
import { mulberry32 } from "./rng";

export interface PVehicle { id: string; name: string; capacityKg: number; committedKg: number }
export interface POrder { id: string; code: string; weightKg: number; prevVehicleId: string | null }
export interface PlanInput {
  vehicles: PVehicle[];
  orders: POrder[];
  /** D[0] is the depot; D[i + 1] is order i. Integer metres. */
  D: number[][];
  seed: number;
  now?: () => number;
}
export interface Chromosome { seq: number[][]; un: number[] }
export interface Score { served: number; distanceM: number; used: number; disruption: number; fitness: number }
export interface Unassigned { orderIndex: number; reasonCode: UnassignedReason; detail: string }
export interface PlanResult {
  vehicles: { vehicleIndex: number; orderIndices: number[]; loadKg: number }[];
  unassigned: Unassigned[];
  seed: number;
  generationsRun: number;
  fitness: number;
  servedCount: number;
  unassignedCount: number;
  totalDistanceM: number;
  vehiclesUsed: number;
  stoppedBy: "generations" | "stall" | "time_budget";
  durationMs: number;
  baseline: { servedCount: number; unassignedCount: number; totalDistanceM: number; vehiclesUsed: number; fitness: number };
}

export class PlanLimitError extends Error {}

/** Fitness: serve more, then disrupt fewer already-planned orders, then travel less, then use fewer vehicles. */
const W_SERVED = 1e12;
const W_DISRUPT = 1e10;

class Ctx {
  readonly eff: number[];
  readonly n: number;
  readonly m: number;
  readonly prev: number[];
  constructor(readonly input: PlanInput) {
    this.n = input.orders.length;
    this.m = input.vehicles.length;
    this.eff = input.vehicles.map((v) => v.capacityKg - v.committedKg);
    const idx = new Map(input.vehicles.map((v, i) => [v.id, i]));
    this.prev = input.orders.map((o) => (o.prevVehicleId != null ? (idx.get(o.prevVehicleId) ?? -1) : -1));
  }
  w(o: number) { return this.input.orders[o]!.weightKg; }
  d(a: number, b: number) { return this.input.D[a]![b]!; } // 0 = depot, o + 1 = order o
  tripCost(seq: number[]): number {
    if (!seq.length) return 0;
    let c = this.d(0, seq[0]! + 1);
    for (let i = 1; i < seq.length; i++) c += this.d(seq[i - 1]! + 1, seq[i]! + 1);
    return c + this.d(seq[seq.length - 1]! + 1, 0);
  }
  /** Cheapest insertion of order o into seq: [position, extra metres]. */
  bestInsert(seq: number[], o: number): [number, number] {
    let bestP = 0, bestD = Infinity;
    for (let p = 0; p <= seq.length; p++) {
      const a = p === 0 ? 0 : seq[p - 1]! + 1;
      const b = p === seq.length ? 0 : seq[p]! + 1;
      const delta = this.d(a, o + 1) + this.d(o + 1, b) - this.d(a, b);
      if (delta < bestD) { bestD = delta; bestP = p; }
    }
    return [bestP, bestD];
  }
  load(seq: number[]) { let s = 0; for (const o of seq) s += this.w(o); return s; }
}

function evaluate(c: Ctx, ch: Chromosome): Score {
  let distanceM = 0, used = 0;
  for (let v = 0; v < c.m; v++) {
    const s = ch.seq[v]!;
    if (c.load(s) > c.eff[v]!) throw new Error("INTERNAL: overloaded chromosome reached evaluation");
    if (s.length) { used++; distanceM += c.tripCost(s); }
  }
  let disruption = 0;
  const placed = new Map<number, number>();
  ch.seq.forEach((s, v) => s.forEach((o) => placed.set(o, v)));
  for (let o = 0; o < c.n; o++) if (c.prev[o]! >= 0 && placed.get(o) !== c.prev[o]) disruption++;
  const served = c.n - ch.un.length;
  return { served, distanceM, used, disruption, fitness: served * W_SERVED - disruption * W_DISRUPT - distanceM * 100 - used };
}

/** Make a chromosome capacity-safe and complete: every order exactly once in a sequence or in `un`. */
function repair(c: Ctx, ch: Chromosome): void {
  const seen = new Set<number>();
  const pool: number[] = [];
  const loads: number[] = [];
  for (let v = 0; v < c.m; v++) {
    let load = 0;
    const kept: number[] = [];
    for (const o of ch.seq[v] ?? []) {
      if (seen.has(o) || o < 0 || o >= c.n) continue;
      seen.add(o);
      if (load + c.w(o) <= c.eff[v]!) { kept.push(o); load += c.w(o); } else pool.push(o);
    }
    ch.seq[v] = kept;
    loads[v] = load;
  }
  for (const o of ch.un) if (!seen.has(o) && o >= 0 && o < c.n) { seen.add(o); pool.push(o); }
  for (let o = 0; o < c.n; o++) if (!seen.has(o)) pool.push(o);
  ch.un = [];
  for (const o of pool) {
    let best = -1, bestKey: [number, number, number] | null = null, bestPos = 0;
    for (let v = 0; v < c.m; v++) {
      const after = loads[v]! + c.w(o);
      if (after > c.eff[v]!) continue;
      const [pos, cost] = c.bestInsert(ch.seq[v]!, o);
      const key: [number, number, number] = [after > c.eff[v]! * NEAR_LIMIT_RATIO ? 1 : 0, cost, v];
      if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] < bestKey[1] || (key[1] === bestKey[1] && key[2] < bestKey[2])))) {
        best = v; bestKey = key; bestPos = pos;
      }
    }
    if (best < 0) ch.un.push(o);
    else { ch.seq[best]!.splice(bestPos, 0, o); loads[best]! += c.w(o); }
  }
}

function greedyPlace(c: Ctx, order: number[]): Chromosome {
  const ch: Chromosome = { seq: Array.from({ length: c.m }, () => []), un: [] };
  const loads = new Array<number>(c.m).fill(0);
  for (const o of order) {
    let bv = -1, bp = 0, bd = Infinity;
    for (let v = 0; v < c.m; v++) {
      if (loads[v]! + c.w(o) > c.eff[v]!) continue;
      const [p, d] = c.bestInsert(ch.seq[v]!, o);
      if (d < bd) { bd = d; bv = v; bp = p; }
    }
    if (bv < 0) ch.un.push(o);
    else { ch.seq[bv]!.splice(bp, 0, o); loads[bv]! += c.w(o); }
  }
  return ch;
}

const clone = (ch: Chromosome): Chromosome => ({ seq: ch.seq.map((s) => s.slice()), un: ch.un.slice() });

interface Ind { ch: Chromosome; s: Score }
const better = (a: Score, b: Score) => a.fitness > b.fitness;

function shuffle<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j]!, arr[i]!]; }
  return arr;
}

function crossover(c: Ctx, a: Chromosome, b: Chromosome, rng: () => number): Chromosome {
  const va = new Array<number>(c.n).fill(-1), vb = new Array<number>(c.n).fill(-1);
  a.seq.forEach((s, v) => s.forEach((o) => (va[o] = v)));
  b.seq.forEach((s, v) => s.forEach((o) => (vb[o] = v)));
  const child = new Array<number>(c.n);
  for (let o = 0; o < c.n; o++) child[o] = rng() < 0.5 ? va[o]! : vb[o]!;
  const out: Chromosome = { seq: Array.from({ length: c.m }, () => []), un: [] };
  for (let v = 0; v < c.m; v++) {
    const taken = new Set<number>();
    for (const src of [a.seq[v]!, b.seq[v]!]) for (const o of src) if (child[o] === v && !taken.has(o)) { taken.add(o); out.seq[v]!.push(o); }
  }
  for (let o = 0; o < c.n; o++) if (child[o]! < 0) out.un.push(o);
  return out;
}

function mutate(c: Ctx, ch: Chromosome, rng: () => number): void {
  const r = rng();
  const placed: [number, number][] = [];
  ch.seq.forEach((s, v) => s.forEach((o) => placed.push([v, o])));
  const remove = (o: number) => { for (const s of ch.seq) { const i = s.indexOf(o); if (i >= 0) { s.splice(i, 1); return; } } const j = ch.un.indexOf(o); if (j >= 0) ch.un.splice(j, 1); };
  if (r < 0.45 && placed.length) {
    const [, o] = placed[Math.floor(rng() * placed.length)]!;
    remove(o);
    if (rng() < 0.1) ch.un.push(o);
    else { const v = Math.floor(rng() * c.m); const s = ch.seq[v]!; s.splice(Math.floor(rng() * (s.length + 1)), 0, o); }
  } else if (r < 0.75 && placed.length > 1) {
    const [v1, o1] = placed[Math.floor(rng() * placed.length)]!;
    const [v2, o2] = placed[Math.floor(rng() * placed.length)]!;
    const i1 = ch.seq[v1]!.indexOf(o1), i2 = ch.seq[v2]!.indexOf(o2);
    ch.seq[v1]![i1] = o2; ch.seq[v2]![i2] = o1;
  } else if (r < 0.9 && ch.un.length) {
    const o = ch.un.splice(Math.floor(rng() * ch.un.length), 1)[0]!;
    const v = Math.floor(rng() * c.m); const s = ch.seq[v]!;
    s.splice(Math.floor(rng() * (s.length + 1)), 0, o);
  }
}

export function summarise(c: Ctx, ch: Chromosome): Score { return evaluate(c, ch); }

export function greedyBaseline(input: PlanInput): { ch: Chromosome; score: Score } {
  const c = new Ctx(input);
  const order = input.orders.map((_, i) => i).sort((x, y) => input.orders[y]!.weightKg - input.orders[x]!.weightKg || (input.orders[x]!.code < input.orders[y]!.code ? -1 : 1));
  const ch = greedyPlace(c, order);
  return { ch, score: evaluate(c, ch) };
}

export function explain(c: Ctx, ch: Chromosome): Unassigned[] {
  const maxCap = Math.max(...c.input.vehicles.map((v) => v.capacityKg));
  const free = c.input.vehicles.map((v, i) => ({ name: v.name, free: c.eff[i]! - c.load(ch.seq[i]!) }));
  return [...ch.un].sort((a, b) => a - b).map((o) => {
    const ord = c.input.orders[o]!;
    if (ord.weightKg > maxCap)
      return { orderIndex: o, reasonCode: "ORDER_TOO_HEAVY" as const, detail: `${ord.code} is ${ord.weightKg} kg. The largest available vehicle carries ${maxCap} kg.` };
    const list = free.map((f) => `${f.name} has ${f.free} kg free`).join(", ");
    return { orderIndex: o, reasonCode: "NO_VEHICLE_AVAILABLE" as const, detail: `${ord.code} is ${ord.weightKg} kg. No available vehicle has that much room left: ${list}.` };
  });
}

export function planRoutes(input: PlanInput): PlanResult {
  if (input.orders.length > PLAN_LIMITS.maxOrders || input.vehicles.length > PLAN_LIMITS.maxVehicles) throw new PlanLimitError("PLAN_LIMIT_EXCEEDED");
  const now = input.now ?? Date.now;
  const started = now();
  const c = new Ctx(input);
  const rng = mulberry32(input.seed);
  const idx = input.orders.map((_, i) => i);

  const g = greedyBaseline(input);
  const baseline = { servedCount: g.score.served, unassignedCount: c.n - g.score.served, totalDistanceM: g.score.distanceM, vehiclesUsed: g.score.used, fitness: g.score.fitness };

  let pop: Ind[] = [{ ch: g.ch, s: g.score }];
  for (let i = 0; i < 15; i++) { const ch = greedyPlace(c, shuffle(idx.slice(), rng)); pop.push({ ch, s: evaluate(c, ch) }); }
  while (pop.length < PLAN_LIMITS.population) {
    const ch: Chromosome = { seq: Array.from({ length: c.m }, () => []), un: [] };
    for (const o of shuffle(idx.slice(), rng)) ch.seq[Math.floor(rng() * c.m)]!.push(o);
    repair(c, ch);
    pop.push({ ch, s: evaluate(c, ch) });
  }
  const sortPop = (p: Ind[]) => p.map((x, i) => ({ x, i })).sort((a, b) => b.x.s.fitness - a.x.s.fitness || a.i - b.i).map((e) => e.x);
  pop = sortPop(pop);

  let best = pop[0]!;
  if (!better(best.s, g.score)) best = { ch: g.ch, s: g.score };
  let bestGen = 0, gen = 0;
  let stoppedBy: PlanResult["stoppedBy"] = "generations";
  const tournament = () => {
    let w = pop[Math.floor(rng() * pop.length)]!;
    for (let k = 1; k < 3; k++) { const x = pop[Math.floor(rng() * pop.length)]!; if (better(x.s, w.s)) w = x; }
    return w;
  };

  for (gen = 1; gen <= PLAN_LIMITS.maxGenerations; gen++) {
    if (gen - 1 - bestGen >= PLAN_LIMITS.stallGenerations) { stoppedBy = "stall"; gen--; break; }
    if (now() - started >= PLAN_LIMITS.wallClockMs) { stoppedBy = "time_budget"; gen--; break; }
    const kids: Ind[] = [];
    while (kids.length < PLAN_LIMITS.population - 2) {
      const p1 = tournament(), p2 = tournament();
      const ch = rng() < 0.9 ? crossover(c, p1.ch, p2.ch, rng) : clone(p1.ch);
      mutate(c, ch, rng);
      repair(c, ch);
      kids.push({ ch, s: evaluate(c, ch) });
    }
    pop = sortPop([...pop.slice(0, 2), ...sortPop(kids).slice(0, PLAN_LIMITS.population - 2)]);
    if (better(pop[0]!.s, best.s)) { best = pop[0]!; bestGen = gen; }
  }
  if (gen > PLAN_LIMITS.maxGenerations) gen = PLAN_LIMITS.maxGenerations;

  // Final safety net: never return an overloaded plan.
  const final = clone(best.ch);
  const score = evaluate(c, final);
  return {
    vehicles: final.seq.map((s, v) => ({ vehicleIndex: v, orderIndices: s.slice(), loadKg: c.load(s) })),
    unassigned: explain(c, final),
    seed: input.seed,
    generationsRun: gen,
    fitness: score.fitness,
    servedCount: score.served,
    unassignedCount: c.n - score.served,
    totalDistanceM: score.distanceM,
    vehiclesUsed: score.used,
    stoppedBy,
    durationMs: Math.max(0, now() - started),
    baseline,
  };
}

/** Recompute loads and distance for an arbitrary assignment (used by draft moves and tests). */
export function scoreAssignment(input: PlanInput, seq: number[][]): { loads: number[]; distanceM: number; feasible: boolean } {
  const c = new Ctx(input);
  const loads = seq.map((s) => c.load(s));
  return { loads, distanceM: seq.reduce((a, s) => a + c.tripCost(s), 0), feasible: loads.every((l, v) => l <= c.eff[v]!) };
}

export { Ctx as PlanContext };
