# 19 — Genetic algorithm

## Purpose

Define how CAVA builds a suggested plan, how it scores one, how capacity is kept safe, and how it compares with a simple greedy baseline.

## Depends on

Documents 05–08, [14-data-model.md](14-data-model.md), [20-routing-and-dijkstra.md](20-routing-and-dijkstra.md).

## Main content

### 1. What the planner receives

For one service date:

- Eligible vehicles: `status = 'available'`, each with integer `capacity_kg`. Broken and inactive vehicles are excluded.
- Orders to plan:
  - initial suggestion: all `pending` orders for the date;
  - re-plan: all `pending` orders **plus** all undelivered orders assigned on the active confirmed plan **to vehicles that are still available**. Delivered orders are excluded. Orders on a broken vehicle are already `pending` by BR-008.
- A distance matrix `D` over depot + orders:
  - `distance_basis = "haversine"` in Phase 1: straight-line distance × 1.3, rounded to integer metres, labelled "Estimated distance (haversine × 1.3)";
  - `distance_basis = "graph"` in Phase 2: shortest-path distances from Dijkstra over `demo-grid-v1` among depot + all orders (at most 41 Dijkstra runs). Edge durations use a fixed 25 km/h estimated speed.
- Estimated duration for a leg = `round(distance_m / (25_000 / 3600))` seconds. This is an estimate, not traffic-aware.

The GA does not query the database or HTTP. It receives plain arrays and returns a plain result. It is a pure function of inputs, seed and optional wall-clock budget.

### 2. Limits

| Limit | Value |
| --- | --- |
| Orders per planning run | ≤ 40 |
| Eligible vehicles per run | ≤ 8 |
| Population | 48 |
| Maximum generations | 120 |
| No-improvement stall limit | 30 generations |
| Emergency wall-clock cap | 4,000 ms |
| Seed | 32-bit unsigned integer, stored on the plan |

Over-limit requests fail before the GA starts with 422 `PLAN_LIMIT_EXCEEDED` (FR-037, NFR-002). The limits are chosen for a 0.1 CPU / 512 MB free instance; they are targets and must be tested (TC-038, TC-096).

### 3. Encoding (chromosome)

A chromosome has two parallel parts:

1. **`assign[orderIndex]`** — vehicle index `0..m-1`, or `-1` for unassigned.
2. **`seq[v]`** — an ordered list of order indices assigned to vehicle `v`.

Example with 3 vehicles and 6 orders:

```text
assign = [1, 0, 1, 0, 0, 2]        # order index -> vehicle index
seq[0] = [O2, O4, O5]              # Van A
seq[1] = [O1, O3]                  # Van B
seq[2] = [O6]                      # Auto C
unassigned = []
```

Every order appears in exactly one of: one `seq[v]`, or `unassigned`. `assign` is kept consistent with `seq`; tests assert this invariant.

### 4. Hard capacity repair

Before any chromosome is evaluated, `repair(chromosome)` runs:

```text
load[v] = sum(weight of orders in seq[v]) for all v

for each order o, in a deterministic order (chromosome order):
    if o is already placed in some seq[v] and load[v] <= capacity[v]: continue
    remove o from its current seq (if any)
    candidates = vehicles v with load[v] + weight[o] <= capacity[v]
    if candidates is empty:
        unassigned.add(o); assign[o] = -1
    else:
        choose candidate with smallest (load[v] + weight[o] > capacity[v] * 0.85 ? 1 : 0,
                                         current route insertion cost, v)
        append o to seq[v]; load[v] += weight[o]; assign[o] = v
```

- The repair can move an order to a different vehicle when its assigned vehicle is full.
- After repair, **no `load[v]` can exceed `capacity[v]`**. `evaluate()` also asserts this and throws an internal error if violated; no overloaded chromosome is ever returned or written.
- Orders that fit nowhere stay in `unassigned`. They are not dropped silently.
- No repair decision depends on wall-clock time.

### 5. Fitness

Fitness is lexicographic:

1. **Serve more orders.** `servedCount` is maximised.
2. **Travel fewer metres.** For equal served count, `totalDistanceM` is minimised.
3. **Use fewer vehicles.** For equal distance, use fewer vehicles with at least one stop.

For the pilot bounds, the integer score is:

```text
fitness = servedCount * 1_000_000_000
        - totalDistanceM * 100
        - vehiclesUsed
```

This works while `totalDistanceM × 100 < 1_000_000_000` (under 10,000 km per plan). The pilot cap and simulated graph keep routes far below that. The evaluator also compares the tuple directly in tests. Higher is better. `fitness` is stored as `bigint` in Postgres.

For one chromosome, the cost of each vehicle's trip is computed from the sequence **depot → seq[v][0] → … → seq[v][last] → depot** using matrix `D`. Empty vehicles add zero distance and are not counted in `vehiclesUsed`.

**Why serve count comes first:** the coordinator's first question is "what can be carried?" Distance is a secondary efficiency goal. An unserved order must be visibly flagged (BR-010), never hidden to make distance look better.

**Not in the pilot fitness:** time windows (recorded only), driver preferences, tolls, fuel, live traffic, customer priority. They are not silently approximated.

### 6. Greedy baseline

The baseline is simple, deterministic and capacity-safe:

```text
eligible orders = sort by weight_kg DESC, then order_code ASC
load[v] = 0 for all vehicles
for each order o:
    feasibleVehicles = [v : load[v] + weight[o] <= capacity[v]]
    if none: unassigned.add(o); continue
    for each feasible v, for each insertion position p in seq[v] (including end):
        delta(v,p) = route cost of seq[v] with o inserted at p - route cost of seq[v]
    choose (v,p) with smallest delta; tie-break smallest v then smallest p
    insert o at p; load[v] += weight[o]
```

It returns `servedCount`, `totalDistanceM`, `vehiclesUsed`, and the set of unassigned orders. It does not try to be optimal.

**Comparison with GA:**
- The GA evaluates the greedy baseline first and puts it into the initial population.
- The GA keeps a `bestEver` individual. It starts as the greedy individual and is replaced only by a strictly better fitness.
- Therefore the GA result is **never worse than the greedy baseline for the same inputs and matrix**. This is by construction, not a hope.
- The UI shows both. On the fixed test cases, the team reports the measured improvement; no improvement percentage is claimed before measurement. Test TC-024 checks "not worse" and determinism; TC-037 checks the comparison numbers.

### 7. Initial population (48)

| Count | Individual |
| --- | --- |
| 1 | Greedy baseline |
| 15 | Randomised greedy: orders in a random permutation, each placed at the least-cost feasible position |
| 32 | Random assignment + random sequences, then repair |

The seed drives a small deterministic PRNG (for example mulberry32). The same seed and inputs produce the same initial population.

### 8. Selection, crossover and mutation

- **Selection:** tournament of 3 uniformly selected individuals; highest fitness wins; ties keep the first.
- **Elitism:** the best 2 individuals are copied unchanged into the next generation.
- **Crossover** (applied with probability 0.9 to a pair of parents; otherwise copy parents):
  - Assignment: uniform per order from parent A or B with 50% each.
  - Sequence: for each vehicle, take the parent-A subsequence of orders assigned to it by the child, then fill remaining positions with the parent-B order. Remove duplicates. This is a simple order-preserving crossover.
  - Run `repair` on the child.
- **Mutation** (per child, apply one operator chosen by random number):
  - 45%: relocate a random placed order to a random different vehicle (or unassigned with 10% of these cases), at a random position;
  - 30%: swap two random positions in one vehicle's sequence (or two random orders' positions across vehicles);
  - 15%: move a random unassigned order to a random feasible vehicle at a random position;
  - 10%: no mutation.
  - Run `repair` after the operator.
- **Replacement:** the next generation is the 2 elites plus the best 46 unique offspring by fitness (duplicate check optional; use stable tie-break by creation index). If fewer than 48 valid offspring exist, fill with repaired copies of the best parent with fresh mutation.

No operator may write outside the plan data or call external services.

### 9. Stopping rule and result

Stop at the first of:

1. 120 generations completed → `stopped_by = "generations"`;
2. 30 generations with no strict improvement in `bestEver` → `stopped_by = "stall"`;
3. wall-clock elapsed ≥ 4,000 ms → `stopped_by = "time_budget"`.

Return:

```text
{
  plan: { vehicles: [{vehicleIndex, orderIndices, loadKg, stops}], unassigned: [{orderIndex, reasonCode}] },
  seed, generationsRun, fitness, servedCount, unassignedCount, totalDistanceM, vehiclesUsed,
  stoppedBy, durationMs,
  baseline: { servedCount, totalDistanceM, vehiclesUsed, unassignedCount },
  distanceBasis, graphVersion
}
```

**Determinism:** for the same inputs and seed, the result must be identical when stopped by `generations` or `stall`. If stopped by `time_budget`, the number of completed generations can differ by machine and load, so bit-for-bit determinism is not promised; the seed and `stopped_by` are still recorded. TC-025 uses a small input that stops by generations/stall. `Date.now()` is used only for the emergency cap and for `durationMs`, never inside fitness or selection.

### 10. Infeasible orders and reasons

Unassigned orders are assigned a reason after the final chromosome is repaired and evaluated:

| Reason | When |
| --- | --- |
| `ORDER_TOO_HEAVY` | `weight_kg > max(capacity of eligible vehicles)` |
| `NO_VEHICLE_AVAILABLE` | The order fits in at least one vehicle on its own, but no feasible placement remains in the best plan (remaining capacity or route constraint) |
| `ROUTE_UNREACHABLE` | The stop cannot be snapped or no graph path exists in Phase 2; the order is removed from the route before GA scoring and listed unassigned |
| `NOT_PLANNED_LIMIT` | Reserved for an order omitted because of an explicit planning-limit cutoff; normal over-limit requests are rejected before GA, so this should not appear in valid runs |

`detail` is a plain sentence with numbers: for example "O1 is 180 kg. The largest available vehicle carries 200 kg, but only 140 kg remains on Auto C in this plan." It is generated from actual final loads.

**Overall plan is infeasible** when `unassignedCount > 0`. The coordinator can still review and confirm the feasible part, or move orders and re-suggest. An infeasible order is never forced onto a vehicle. If an over-capacity move is attempted, it is refused, not repaired, at the draft stage (BR-002).

### 11. Demo example

Vehicles: Van A 500 kg, Van B 300 kg, Auto C 200 kg. Orders: O1 180, O2 220, O3 90, O4 150, O5 120, O6 60. Total 820 kg, capacity 1,000 kg.

- Greedy sorts O2 (220), O1 (180), O4 (150), O5 (120), O3 (90), O6 (60) and places each where it adds the least route distance while fitting.
- GA starts from that result and searches other assignments such as Van A {O2, O4, O5} = 490, Van B {O1, O3} = 270, Auto C {O6} = 60. The exact suggestion depends on distances and seed; it is not hard-coded.
- Breakdown of Van B after O2 is delivered: O1 and O3 become pending. Re-plan candidates are O6 (still assigned to Auto C), O4, O5 (still on Van A), O1 and O3. O2 is excluded because it is delivered. Van B is excluded because it is broken.
- Van A stays at 490 kg (10 kg free). Auto C keeps O6 at 60 kg (140 kg free).
- O1 (180 kg) fits nowhere: Auto C would reach 240 kg (over 200) and Van A would reach 670 kg (over 500). O3 (90 kg) fits Auto C: 60 + 90 = 150 kg, 50 kg free. It does not fit Van A.
- Result: Auto C carries O6 and O3 at 150 kg; O1 is the only unassigned order, with `NO_VEHICLE_AVAILABLE`. The brief's sample plan is therefore the natural capacity-safe re-plan. The exact stop order may vary.

### 12. Reference pseudocode

```text
function suggest(input, seed, nowFn):
    if input.orders.length > 40 or input.vehicles.length > 8: throw PLAN_LIMIT_EXCEEDED
    if input.vehicles.length == 0: throw NO_ELIGIBLE_VEHICLES
    if input.orders.length == 0: throw NO_ORDERS_TO_PLAN
    D = buildDistanceMatrix(input)              # haversine or graph Dijkstra matrix
    rng = mulberry32(seed)
    unreachable = markUnreachable(input, D)     # removed with ROUTE_UNREACHABLE
    planOrders = input.orders excluding unreachable
    greedy = greedyBaseline(planOrders, input.vehicles, D)
    population = [greedy] + randomisedGreedy(...) + randomRepaired(...)
    evaluate all; bestEver = greedy (strictly better replaces it)
    started = nowFn()
    for generation in 1..120:
        if generation - bestGeneration > 30: stoppedBy = "stall"; break
        if nowFn() - started >= 4000: stoppedBy = "time_budget"; break
        children = []
        while children.length < 46:
            p1 = tournament(population, rng); p2 = tournament(population, rng)
            child = rng() < 0.9 ? crossover(p1, p2, rng) : clone(p1)
            mutate(child, rng)
            repair(child, input.vehicles, D)
            evaluate(child, D)
            children.push(child)
        population = top2(population) + top46(children)
        update bestEver, bestGeneration
    else: stoppedBy = "generations"
    return buildResult(bestEver, greedy, seed, stoppedBy, ...)
```

### 13. Tests and acceptance

- TC-020: demo dataset returns a valid capacity-safe draft.
- TC-021, TC-022, TC-027: infeasible and shortfall cases.
- TC-023: property-based 500 random inputs — every returned vehicle load ≤ capacity and every input order appears exactly once across stops/unassigned.
- TC-024: GA fitness ≥ baseline fitness for every fixed test case; baseline included.
- TC-025: same seed/inputs give identical plan when not time-capped.
- TC-026, TC-096: limits and 4 s cap cleanup.
- TC-037: comparison metrics recomputed independently.
- TC-054: breakdown re-plan excludes broken vehicle and delivered orders; with O6 retained on Auto C, O3 fits (150 kg) and O1 is unassigned.

Coverage target for `algorithms/ga`: ≥ 90% lines, part of NFR-017.

### 14. Performance and memory notes

- One evaluation is O(n × m) for load and O(n) for route cost: with n = 40, m = 8, tiny.
- Worst case about 48 × 120 ≈ 5,760 evaluations; plus repairs. On a normal laptop this is milliseconds to a few hundred milliseconds. On Render's 0.1 CPU it may take seconds; the 4 s cap is a guard, not a promise that 40 orders complete all 120 generations. Reduce the caps if measurements show timeouts.
- Memory is dominated by the distance matrix (≤ 41×41 numbers) and 48 chromosomes (≤ 40 ints each). Far below 512 MB.
- Dijkstra for the matrix is at most 41 runs on an 81-node graph in Phase 2. Do not call Dijkstra per chromosome.

## Decisions

| ID | Decision |
| --- | --- |
| D-59 | Fitness is lexicographic: served count, then distance, then vehicles used. |
| D-60 | Greedy baseline is always in the initial population and `bestEver` never starts below it. |
| D-61 | GA is pure and deterministic except when the wall-clock cap stops it; seed and stop reason are stored. |
| D-62 | The demo re-plan keeps O6 on Auto C, adds O3 (150 kg total) and flags O1 as unassigned; the UI never forces an infeasible order in. |
| D-63 | Phase 2 GA uses a precomputed graph distance matrix, not per-chromosome Dijkstra. |

## Assumptions

| ID | Assumption | If wrong |
| --- | --- | --- |
| A-57 | Maximising served order count before distance matches coordinator priorities. | Make priority weights explicit and update fitness; revalidate tests. |
| A-58 | Integer distance metres and round-to-nearest are precise enough for comparison. | Use consistent rounding; never compare floats. |
| A-59 | 4 s cap on 0.1 CPU still yields useful plans for 40 orders because the baseline is always available. | Lower input caps or move planning to a paid instance/worker. |
| A-60 | A 25 km/h average speed is acceptable for estimated durations on the simulated grid. | Adjust constant and label; do not imply traffic awareness. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-67 | Should the coordinator be able to pin an order to a vehicle before suggesting? | No; manual move after suggestion is enough for pilot. |
| OQ-68 | Should the demo explain why O1 cannot fit rather than only showing the flag? | Yes; show the on-screen loads: Auto C 60 + 90 = 150, Van A 490 + 180 > 500, Van B broken. |
| OQ-69 | Should a re-plan from a breakdown preserve unaffected vehicle stop order as a soft preference? | Not required; GA can reorder all undelivered orders. |

## Done checklist

- [x] Encoding, repair, fitness, baseline and operators are defined.
- [x] Capacity is a hard invariant at every layer.
- [x] Infeasible orders and reasons are explicit; demo nuance is recorded.
- [x] Stopping rule, determinism limits and seed are defined.
- [x] Comparison with greedy is honest and testable.
- [x] Limits fit free-instance constraints and are marked as targets.
