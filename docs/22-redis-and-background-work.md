# 22 — Redis and background work

## Purpose

Define what CAVA caches, for how long, what happens without it, and why there is no background worker or job queue.

## ## Depends on

[12-system-architecture.md](12-system-architecture.md), [13-tech-decisions.md](13-tech-decisions.md), [19-genetic-algorithm.md](19-genetic-algorithm.md), [20-routing-and-dijkstra.md](20-routing-and-dijkstra.md).

## Main content

### 1. What Render Key Value gives CAVA

Render Key Value is a managed Redis-compatible store. New instances run Valkey 8 and work with Redis clients such as `ioredis` (R2). The Free instance has:

| Limit | Value | Source |
| --- | --- | --- |
| Memory | 25 MB | R1, R3 |
| Connections | 50 | R3 |
| Instances per workspace | 1 free | R1 |
| Persistence | None; in-memory only; data lost on restart or upgrade | R1, R2 |
| High availability | None promised; may restart for maintenance | R1 |

Consequences:
- Redis is **never** the only copy of anything that matters. Postgres holds drafts, assignments, plans and audit.
- No queue, job claim, distributed lock or session is stored only in Redis.
- `maxmemory-policy` is `allkeys-lru` (recommended for caches in R2), so an unexpected memory spike evicts cache keys instead of failing writes.
- External access stays disabled; the API connects through the internal URL in the same Render region.

### 2. Key catalogue

All keys use the prefix `cava:v1:`. Values are JSON strings unless noted. Every key has a TTL. No key contains emails, customer names or addresses.

| Key pattern | Type | TTL | Max value | Source of truth | Miss behaviour | Invalidated when |
| --- | --- | --- | --- | --- | --- | --- |
| `cava:v1:draft:{serviceDate}` | string (plan draft summary + stops + loads) | 30 min (1800 s) | 64 KB | `plans`, `plan_stops`, `plan_vehicle_loads`, `plan_unassigned` | Rebuild from Postgres by date (open draft); if none, store a short negative marker for 30 s? — no negative caching; just return null | Suggest, move, discard, confirm, supersede |
| `cava:v1:route:{planId}:{vehicleId}` | string (route response including trace if cached) | 60 min (3600 s) | 200 KB | Deterministic graph + confirmed plan | Recompute Dijkstra; if plan is not confirmed, do not cache | Plan superseded, breakdown on that vehicle, plan discarded (if draft), graph version change |
| `cava:v1:ratelimit:suggest:{userId}` | counter | 60 s window | small | none | Start at 0 | Expires |
| `cava:v1:ratelimit:write:{userId}` | counter | 60 s window | small | none | Start at 0 | Expires |

Notes:
- **Draft cache is an optimisation, not the draft.** The service still writes the draft to Postgres inside the suggest/move transaction. A cache miss simply reads the current open draft from Postgres. A Redis flush therefore loses nothing (TC-063).
- **Route cache key includes plan and vehicle IDs.** A plan version never changes its stops after confirmation, so the cache is safe until the plan is superseded or the vehicle's assignment changes. Include `graphVersion` in the cached value and compare before returning.
- **Trace and route are cached together** in a single JSON value for API-041. API-040 may use the same value; if only route metrics are needed, a smaller value can be stored. Keep one key per vehicle per plan for simplicity.
- **Rate limit keys** are counters incremented with `INCR` and `EXPIRE` set on first increment; use `PTTL` to return `Retry-After`. Keys are by profile UUID, not email.
- No key stores JWTs, JWKS, Auth0 subjects, order customer data or driver stop lists. Stop codes and order IDs in a draft summary are acceptable; customer names are not. If the draft cache needs stop details for fast display, store only order IDs/codes/weights and fetch display data from Postgres when rendering; in the pilot the plan JSON from the API is the display payload, so keep cache payload to `planId`, version, vehicle loads, order IDs, codes, sequence, unassigned reasons.

### 3. Read/write pattern

```text
read_current_plan(serviceDate):
    cached = tryRedis(GET draft:date)            # 300 ms timeout
    if cached valid and version matches: return cached
    plan = load_open_draft_from_postgres(date)
    if plan: tryRedis(SETEX key 1800 json)
    return plan

invalidate_draft(date):
    tryRedis(DEL draft:date)
```

- All cache calls have a short timeout (300 ms connect/command). A cache error is logged at `warn` with a stable code and the request continues.
- Invalidation happens after the Postgres commit. If the `DEL` fails, the next write updates the cache or it expires within 30 minutes; confirm/move always re-read from Postgres inside the transaction, so a stale cache can never authorise an overload or confirm a stale draft.
- A route cache is written only for a confirmed plan. It is invalidated on supersede, breakdown (vehicle-specific key) and graph version change.

### 4. Connection and memory budget

- One `ioredis` client for commands (lazy connect, `maxRetriesPerRequest: 1`, `enableOfflineQueue: false`, connect timeout 1 s). Optionally a second subscriber connection only if future scaling requires pub/sub; not in the pilot.
- API resource limits: `maxmemory-policy allkeys-lru`; target live usage ≤ 20 MB of 25 MB (NFR-020). A 64 KB draft × a few open days plus 200 KB routes × a handful of vehicles is far under 1 MB. Rate-limit counters are tiny. If usage grows unexpectedly, inspect key sizes with `SCAN`/`MEMORY USAGE` from a trusted admin session, not from the API.
- Connection budget: 50 total. API uses at most 2; local dev/admin use a few; monitoring disabled; a single instance keeps this well below the cap.
- Eviction: `allkeys-lru` means even a TTL'd key can be evicted; the code must tolerate any missing key.

### 5. Rate limiting

| Scope | Key | Limit | Window | On exceed |
| --- | --- | --- | --- | --- |
| Plan suggestion | `ratelimit:suggest:{userId}` | 5 requests | 60 s | 429 `RATE_LIMITED`, `Retry-After` |
| All API writes (POST/PATCH/PUT/DELETE) | `ratelimit:write:{userId}` | 120 requests | 60 s | 429 `RATE_LIMITED`, `Retry-After` |

- Auth/login limits are handled by Auth0/Google; CAVA does not build a login limiter.
- Read requests are not limited beyond server capacity in the pilot; the free instance itself bounds throughput.
- If Redis is unavailable, use an in-process fixed-window counter per API instance with the same limits and log `rate_limit_degraded`. This is less strict across instances, but the pilot is single-instance. Do not fail-open without any limiter.
- The limiter checks after authentication so the key is a profile UUID. Unauthenticated floods are rejected by token verification before hitting business logic.

### 6. No background worker and no job queue

Render does not offer a free background worker or cron instance (R1; the free service types are web service, static site, Postgres and Key Value). Therefore:

- **Planning runs inside `POST /plans/suggest`.** The HTTP request is held open for the GA. The 4,000 ms cap plus margins keeps it bounded. A `planning_jobs` row records start/finish/status for observability; it is not a queue.
- **Routing runs inside route/trace/suggest requests.** No deferred route precomputation. Route responses are cached in Redis.
- **Audit, WebSocket publishes, and cache writes happen in the request.** WebSocket publish is best-effort after commit; a failure does not fail the HTTP response.
- **No scheduled cleanup, no automatic backup, no expiry emails.** Manual operator scripts handle backup/export, audit pruning if needed, and stale `planning_jobs` marking at startup.
- **No timers that mutate business state.** The only timer-like behaviour is request timeouts and WebSocket heartbeat timeout.
- **Startup sweep:** on API boot, mark any `planning_jobs` rows with `finished_at IS NULL` as `failed` with `error_code = 'PROCESS_RESTARTED'`. This is observability only; no business row is half-written because suggestions are committed in a single transaction at the end.

If the team later wants background work, the options are a paid Render worker plus a Redis-backed queue (with `noeviction` and persistence), or a managed queue service. That is out of scope for Phase 1–2 and would change the hosting budget.

### 7. What must never depend on Redis

| Operation | Without Redis |
| --- | --- |
| Sign in | Unaffected; Auth0 + API token verification |
| Profile/role check | Unaffected; read from Postgres |
| Add/edit order or vehicle | Unaffected; write Postgres |
| Suggest plan | Unaffected (slower if no draft cache) |
| Move/discard/confirm | Unaffected; always re-read Postgres in transaction |
| Driver stop list | Unaffected; read Postgres |
| Mark delivered / breakdown / repair | Unaffected; write Postgres |
| WebSocket events | Unaffected; rooms are in-process |
| Route request | Recompute from graph; slower but correct |
| Rate limiting | Falls back to in-process limiter; log warning |

TC-063 verifies this list by flushing Redis during a seeded day and repeating reads, moves, confirm and delivery.

### 8. Cache failure modes

| Failure | Detection | Behaviour |
| --- | --- | --- |
| Redis unreachable at request start | `ioredis` connect error / timeout | Skip cache, use DB/graph, log warning once per 30 s; continue |
| Cache returns corrupt JSON | JSON parse or schema validation fails | Delete key best-effort, rebuild from DB/graph |
| Stale draft value (version mismatch) | Compare cached `version` with DB draft read in transaction | Ignore cached value; DB wins |
| Cache evicts a key | `GET` returns null | Rebuild on demand |
| Redis restarts empty | All keys miss | Rebuild; rate-limit windows reset (acceptable) |
| Memory full with allkeys-lru | Evictions; `INFO` shows evicted keys | No write errors; monitor; reduce TTL/value sizes if needed |

### 9. Observability

Log at `info`: `cache_hit`, `cache_miss`, `cache_set`, `cache_del` with key family (not raw values), duration. Log at `warn`: `cache_unavailable`, `rate_limit_degraded`. Do not log Redis URL or credentials. Metrics from logs: hit ratio for draft/route, Redis error count, 429 count.

## Decisions

| ID | Decision |
| --- | --- |
| D-70 | Redis stores only draft summaries, confirmed route/trace results and rate-limit counters. |
| D-71 | No background worker or queue; planning and routing are inline and bounded. |
| D-72 | Redis failures degrade latency/limits but never correctness. |
| D-73 | TTLs: draft 30 min, route 60 min, rate-limit windows 60 s; LRU eviction policy. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-67 | One always-on free web service plus one Render Key Value fits the free plan and region needs. |
| A-68 | Request latency of a same-region Redis call is a few milliseconds; a 300 ms timeout is safe. |
| A-69 | Draft and route payloads remain well under 64 KB and 200 KB for pilot limits. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-77 | Should route cache include trace for all vehicles or only on demand? | Cache the response for API-041 (with trace) and derive API-040 from it. |
| OQ-78 | Is a 30-minute draft TTL long enough for a coordinator who leaves a draft open over lunch? | Cache miss just reloads from Postgres; TTL does not expire the draft. |
| OQ-79 | If the pilot grows past 40 orders, is a paid worker justified? | Reassess after measuring inline planning on Render. |

## Done checklist

- [x] Every key has a type, TTL, size, owner and invalidation rule.
- [x] Cache is never the source of truth.
- [x] Free Key Value limits are respected (25 MB, 50 connections, no persistence).
- [x] Background work is explicitly absent and the free-tier reason is stated.
- [x] Rate-limit fallback and cache failure modes are defined.
