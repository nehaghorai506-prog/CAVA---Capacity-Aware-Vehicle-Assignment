# 23 — Failure and recovery

## Purpose

Define what CAVA does when people collide, connections drop, caches empty, servers restart, or a vehicle breaks down during a delivery.

## Depends on

Documents 09, 14–22.

## Main content

### 1. Failure principles

1. **Postgres commits are the truth.** A success response means the transaction committed.
2. **Refuse rather than guess.** When freshness, capacity or ownership is uncertain, return a conflict and reload.
3. **Never lose delivered work.** Delivered is terminal; breakdown only releases what is still undelivered.
4. **No half plan is live.** A failed confirm leaves the previous confirmed plan active.
5. **Tell the user what happened and what to do next.** Every failure has a plain message and an action.
6. **Recovery is resync, not replay.** REST snapshots rebuild state after any socket or server loss.

### 2. Failure matrix

| Scenario | What can go wrong | Detection | Behaviour | Recovery | Test |
| --- | --- | --- | --- | --- | --- |
| Two coordinators move/edit the same draft | Lost update | `plans.draft_version` mismatch | Second move gets 409 `VERSION_CONFLICT`; no change | UI banner "This changed on another screen." Reload draft; reapply if still wanted | TC-036 |
| Coordinator A edits an order while B has a draft open | Draft based on old weight/status | `input_fingerprint` mismatch at move/confirm | 409 `PLAN_STALE`; open draft remains but cannot be confirmed | Discard/re-suggest or reload. UI explains inputs changed | TC-036 |
| Two coordinators confirm at the same time | Double active plan | Advisory lock per service date + partial unique index + version | First commits; second gets 409 `PLAN_STALE` or `VERSION_CONFLICT`; only one confirmed plan | Reload current plan; one coordinator sees it already confirmed | TC-033 |
| Driver delivers order while coordinator confirms a re-plan moving it | Order marked delivered on old plan vs moved in new draft | Confirm locks order rows/checks status and version; delivered orders excluded from re-plan | If delivery commits first, confirm gets 409 `PLAN_STALE` because inputs changed; if confirm first, delivery checks the new active plan and owning vehicle | Coordinator reloads/re-suggests; delivered state preserved in either case | TC-035, TC-036, TC-050 |
| Same driver marks delivered twice (double tap / retry) | Duplicate event or error | Status already delivered and actor authorised | 200 with `idempotent: true` and original `delivered_at`; one audit row or duplicate audit? — only first transition writes audit; repeat does not | None | TC-050 |
| Driver reports breakdown twice | Duplicate release/incident | Open incident unique per vehicle | 200 with same incident, `idempotent: true`, no extra release | None | TC-051 |
| Breakdown and delivery race on same vehicle | Delivered after breakdown? | Breakdown transaction locks vehicle + undelivered orders; delivery locks order/plan | Serialised: delivery first → stays delivered, breakdown releases only remaining; breakdown first → order becomes pending and delivery returns 409 `ORDER_NOT_ASSIGNED`/`PLAN_NOT_CONFIRMED` | Driver sees updated stop list via event or resync | TC-051 |
| Driver reports breakdown while order is already delivered | Releasing delivered order | Status check in transaction | Delivered order stays delivered; only `assigned` undelivered orders released | None | TC-051 |
| Driver linked to another vehicle during a session | Old socket sees old stops | Auth resolves vehicle from profile; API-005 publishes EVT-012 and closes old sockets 4003 | Old socket cannot receive Van A events after relink; REST route/delivery for old vehicle returns 404 | Client reconnects after 4003, sends fresh auth; new `hello` has new vehicleId; REST resync shows only new stops | TC-006, TC-060 |
| WebSocket drops (Wi-Fi/cell handoff, laptop sleep, Render idle) | Missed events | `onclose`/`onerror`, heartbeat missed | UI badge `Reconnecting`; exponential backoff 1–30 s + jitter; writes that need live state disabled or show retry; REST still usable | On `hello`, refetch active snapshot; buffer/ignore old events; on `resync.required`, refetch; no event replay | TC-062, TC-091 |
| Redis restarts or is flushed | Draft/route cache missing; rate-limit counters reset | Cache miss/connection error | Rebuild draft from Postgres; recompute routes; limiter falls back in-process; all writes/confirm unchanged | Automatic; log `cache_unavailable`/`rate_limit_degraded` | TC-063 |
| Redis unavailable at startup | Cache errors | Connect timeout/retries | API starts; cache calls fail fast; readiness shows Redis `degraded`, still 200 if Postgres ok | Auto-reconnect by `ioredis`; no manual action | TC-063, TC-090 |
| API restarts mid-suggest | No draft committed; job row unfinished | Process gone; HTTP connection reset; startup sweep marks `planning_jobs.failed` | Client sees network error; no partial plan or order assignment | UI says "Planning was interrupted. Try again." Retry suggest with same or new seed | TC-096 |
| API restarts after confirm commit but before event send | Clients miss event | Socket closes | Data is committed in Postgres; no event is replayed | Clients reconnect and resync by REST; confirmed plan and driver stops are visible | TC-062 |
| Render free service asleep | First request hangs ~1 minute; old sockets closed | Request timeout / WS close / Render loading page | UI shows "Waking the server. This can take about a minute." and retries; no write is auto-retried without idempotency | First retry succeeds; suggest may be retried safely (creates new draft; old open draft abandoned); delivery/breakdown idempotent | TC-091 |
| Render restarts free web service unexpectedly | In-flight requests lost, sockets drop | Connection reset | Same as API restart; no local files relied on | Reconnect + resync; confirm response may be unknown → reload current plan before retrying | TC-091 |
| Postgres unavailable | Reads/writes fail | Query error/timeout; `/health/ready` 503 | API returns 503 `SERVICE_UNAVAILABLE` for DB-dependent calls; no partial writes; WebSocket auth fails closed (no profile) → close 4403? — better 1011 server error; clients retry | Backoff and retry; operator checks Supabase status and project not paused; if paused, restore in Supabase dashboard | TC-090 |
| Supabase Free project paused after low activity | All DB calls fail | Readiness `postgres: fail` | 503; UI banner "Service database is unavailable. Try again later." | Project owner restores from Supabase dashboard; then retry. Keep project active before demo (R6) | Ops checklist |
| Auth0/Google unavailable | New sign-ins fail; existing tokens may still work until exp | Auth SDK errors; API JWKS fetch failures if uncached | Existing users continue until token expiry/refresh failure; expired users see Sign in error with retry; no fallback password in CAVA itself | Retry sign-in; check Auth0 status; optional Auth0 database fallback only if configured | TC-001, TC-002 |
| Auth0 key rotation | API/Supabase may reject tokens temporarily | Signature/key id errors | API refetches JWKS on unknown `kid` (rate-limited); Supabase may take up to 30 min (R13) | Avoid rotations during demo; if rotated, retry sign-in after propagation | Ops note |
| Auth0 session valid but CAVA profile disabled | Disabled user still has token | API profile lookup | 403 `USER_DISABLED`; WS closes 4403 on connect or EVT-012 on change | User contacts admin; admin re-enables profile | TC-004 |
| Two users edit the same order | Lost update | `orders.version` mismatch | Second PATCH gets 409 `VERSION_CONFLICT` | UI shows current values and Reload; user reapplies | TC-036 |
| Admin lowers vehicle capacity while a draft exists | Old draft can overload on confirm | Draft fingerprint includes vehicle version/capacity; confirm rechecks loads | Move/confirm gets 409 `PLAN_STALE` or 422 `CAPACITY_EXCEEDED`; no overload confirmed | Re-suggest or move orders; reload | TC-032, TC-036 |
| Mark repaired while a draft exists | Draft uses old vehicle status | Confirm rechecks vehicle state | Broken vehicle in draft → confirm 409 `VEHICLE_NOT_AVAILABLE`; repair does not auto-assign | Re-suggest after repair if wanted | TC-034, TC-053 |
| Planning exceeds time cap | No draft created, request delayed | GA returns `stoppedBy=time_budget` or timeout | GA returns best-so-far with `stoppedBy=time_budget`; draft saved with that flag. Hard timeout aborts with 503 `PLANNING_TIMEOUT`, no draft | Retry or reduce orders; coordinator sees basis/stop reason | TC-096 |
| Route graph missing/corrupt | No route | Startup/graph validation, readiness | Route endpoints 503 `ROUTING_UNAVAILABLE`; suggest in Phase 2 does not silently switch basis | Operator restores graph file version; redeploy | TC-042 |
| Unreachable stop | No path | Dijkstra/snap | `unreachable[]`, `routeStatus: partial`, no fake line; order flagged `ROUTE_UNREACHABLE` | Coordinator can move order/unassign/re-plan; Phase 3 fix graph area | TC-042 |
| Browser closed mid-write | Unknown whether server committed | No response | Next load reads Postgres; for confirm/delivery/breakdown, reload current plan/stops first | UI shows actual state; do not blindly duplicate; if duplicate, idempotent semantics handle delivery/breakdown; confirm with stale version returns 409 | TC-031, TC-050 |
| Clock skew on client | Wrong "today" / timers | Server computes serviceDate default in Asia/Kolkata | Driver stops default date comes from server; client time only for display | None | TC-013 |
| Local storage token stolen (XSS) | Session hijack | Security monitoring | Not automatically detectable; CSP/redaction/review are preventive | Sign out/clear Auth0 sessions, rotate keys, patch XSS; see Doc 18 | Security review |

### 3. Two people editing at once — detailed rules

**Draft moves:** every move sends the draft `version`. The transaction locks the plan row, checks status = `draft` and version = expected, recomputes fingerprint, applies the move in one transaction, increments version and commits. A second move based on the old version gets 409 and changes nothing. The UI reloads and shows the new state.

**Order edit vs draft:** editing a pending order does not edit a draft, but it changes the date's input fingerprint. An open draft created before the edit becomes stale. Suggestion/move/confirm compare the stored fingerprint to a freshly computed one. If different, 409 `PLAN_STALE`. The coordinator can discard/re-suggest, or reload and reapply. This avoids confirming a plan built on an old weight or removed order.

**Confirm vs confirm:** the transaction takes `pg_advisory_xact_lock(hashtext('cava:plan:' || service_date))` before reading plan state. Both confirms serialise. The first supersedes any old confirmed plan and confirms the draft. The second then finds no open draft (or a status/version mismatch) and returns 409. The partial unique indexes enforce the invariant even if application code is wrong.

**Order delivery vs re-plan:** a re-plan draft does not change order rows. When it is confirmed, each included order row is locked and checked: it must still be undelivered and its version must match the fingerprint. If a driver marked it delivered after the suggestion, confirm returns 409 `PLAN_STALE` and nothing changes. Delivered work is never moved.

### 4. Breakdown during delivery — detailed transaction

`POST /vehicles/{id}/breakdown` (driver own or admin/coordinator any) runs in one transaction:

1. Lock the vehicle row `FOR UPDATE`; check status is not `inactive`; if an open incident exists, return it idempotently (no side effects).
2. Update vehicle status to `breakdown` and increment version.
3. Find all `assigned` orders on the active confirmed plan for this vehicle. Lock those order rows `FOR UPDATE`.
4. For each: set `status='pending'`, `assigned_vehicle_id=NULL`, `assigned_plan_id=NULL`, increment version. Do **not** touch `delivered` orders.
5. Insert the incident row (open, reported_by, note, plan_id).
6. Insert audit row `vehicle.breakdown_reported` with released order IDs.
7. Commit. Then publish EVT-005 (vehicle updated), EVT-010 (breakdown, released IDs) to workspace and the owning driver's room.
8. Invalidate route cache keys for that vehicle on the active plan and draft cache for the date.

The active plan stays `confirmed`; `replanNeeded` is derived from open incident and pending orders. Unaffected vehicles keep their stops. Re-plan draft can use all pending orders plus undelivered orders of unaffected available vehicles. Only after the coordinator confirms does the new plan supersede the old one and reassign orders.

**What if the driver reports a breakdown after all stops are delivered?** Allowed. Incident opens, no orders are released, vehicle becomes `breakdown`, `replanNeeded` may be true because of the open incident (rule 3 in dashboard includes open breakdown with no open draft → Re-plan; even with no pending orders, the dashboard may show re-plan; better next-action rule: if no pending orders and no confirmed plan gap, show "Mark vehicle repaired" or no re-plan? Our rule order says open breakdown → Re-plan, which would suggest a re-plan with zero orders and return `NO_ORDERS_TO_PLAN`. That is a gap. Refine next action: alert open breakdown; next action is `Re-plan` only when the incident has released/pending orders or `replanNeeded` from pending orders; otherwise action is "Mark repaired" (opens Breakdown recovery). Document 10 rule 3 should read: "Open breakdown incident AND (pending orders exist OR undelivered assigned orders remain on the affected vehicle)" → Re-plan; else alert "Mark vehicle repaired". We will note this in Doc 24 traceability gap/fix. For Doc 23, state this nuance.)

### 5. Lost connection

- **REST lost:** fetch fails with network error. Writes are not auto-retried by the client except where the action is idempotent and the UI can show a retry button. Reads show cached last screen with Offline badge and retry.
- **WS lost:** badge changes, reconnect with backoff, resync on hello. Events are at-most-once; correctness comes from REST refetch.
- **Auth token expiry while offline:** on reconnect, fetch a fresh access token via Auth0 SDK (`getAccessTokenSilently`); if refresh fails (rotation reuse or Auth0 down), show Sign in again. Do not loop endlessly; after a 4401/4403, stop after one fresh-token retry.
- **Offline delivery marking** is not supported in the pilot (A-19). The button is disabled with "Reconnect to mark delivered." This avoids local queues and duplicate/conflicting updates.

### 6. Cache restart

A Redis flush/restart is a non-event for data: Postgres remains. The first read rebuilds. If a move happens while Redis is down, Postgres commit succeeds; the draft cache is skipped. When Redis returns, a stale draft cache cannot exist because the instance started empty; if Redis only blips, cached `version` mismatch causes DB read. Rate-limit windows reset, which is acceptable and logged.

### 7. Server restart and cold start

- Render free web services sleep after 15 minutes without inbound HTTP or new WebSocket messages; wake takes about one minute (R1). The SPA shows a "Waking the server" state on the first slow request, with periodic retry and a visible explanation. It does not silently spin or show a generic error.
- On restart, WebSocket rooms are empty; clients reconnect and resync. The API startup sweep closes unfinished `planning_jobs` as failed. No draft is half-created because suggest commits all or nothing at the end.
- If a confirm response is lost due to restart, the client must reload the plan list before retrying. The current plan endpoint reveals whether the confirm committed. Confirm is not blindly retried with the stale version.
- Filesystem is ephemeral (R1); nothing relies on local files written at runtime. The graph file and seed are part of the build/deploy.

### 8. Database outage and Supabase pause

`/health/ready` returns 503 when Postgres fails. Protected endpoints return 503 `SERVICE_UNAVAILABLE`; no partial data. WebSocket auth fails closed without profile lookup. The operator checks Supabase status, project pause state (R6) and connection limits; restores the project; the API pool reconnects. Because free projects can pause after low activity, the demo operator should open the app or run a harmless readiness check on days before the demo, but avoid pretending this is a production monitor.

### 9. User-facing recovery messages

| Situation | Message | Action |
| --- | --- | --- |
| Stale version | "This changed on another screen. Reload to see the current version." | Reload |
| Stale inputs | "Orders or vehicles changed after this draft was made. Suggest a new plan." | Suggest new plan / Discard |
| Overload | "Auto C would carry 240 kg. Its limit is 200 kg. Remove 40 kg." | Choose another vehicle |
| Server waking | "Waking the server. This can take about a minute." | Automatic retry, no duplicate clicks |
| Offline | "Connection lost. Reconnecting…" | Automatic retry; writes disabled |
| Planning interrupted | "Planning was interrupted. Try again." | Suggest plan again |
| Route unavailable | "No simulated road path reaches this stop. The stop is flagged." | Move/unassign/re-plan; show leg table |
| Plan already confirmed | "This draft is no longer open. The plan is already confirmed." | Reload current plan |
| Access not set up | "Your sign-in worked, but CAVA access is not set up yet. Ask your admin to add your email." | Sign out or contact admin |

### 10. Recovery drills before demo

1. Start a suggest, kill the API, restart: no draft, job failed, retry works.
2. Confirm as two browser tabs on the same draft with the same version: one 200, one 409, one confirmed plan.
3. Mark two orders delivered, then report breakdown: delivered stay delivered.
4. Stop Redis (or flush keys): reload allocation, move an order, confirm; everything works.
5. Disconnect network on driver phone, reconnect: no duplicate delivery, state catches up.
6. Let the free API sleep 15+ minutes, then load dashboard: waking state appears and recovers.
7. Relink a driver to another vehicle while their socket is open: old socket closes; new view shows only the new vehicle's stops.

## Decisions

| ID | Decision |
| --- | --- |
| D-74 | Optimistic versions + fingerprint + per-date advisory lock handle concurrent mutations. |
| D-75 | Confirm/delivery/breakdown are safe to retry only through explicit reload/idempotent endpoints; no blind auto-retry for confirm. |
| D-76 | No offline write queue for drivers in the pilot. |
| D-77 | On full-delivery breakdown, no re-plan is suggested unless pending work exists; the next action is to mark repaired. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-70 | One API instance makes socket closing on disable/relink immediate and complete. |
| A-71 | Postgres advisory locks are available through the chosen Supabase pooler mode; verify transaction pooler supports session advisory xact locks (they are transaction-scoped and should). |
| A-72 | A lost confirm response is resolved by reload, not by an idempotency key store. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-80 | Should confirm accept an idempotency key stored in Postgres to make uncertain retries fully safe? | Not in pilot; reload-before-retry. Consider if demo network is unreliable. |
| OQ-81 | Should the next-action rule show "Mark repaired" when all stops are delivered and the incident is open? | Yes; refine Document 10 rule order accordingly. |
| OQ-82 | Should drivers be able to mark delivery offline? | No; disabled until reconnect. |

## Done checklist

- [x] Concurrent edits, double confirm, breakdown races and relink are covered.
- [x] Lost connection, cold start, cache restart and API restart have defined behaviour.
- [x] Breakdown during delivery is specified as a transaction with order-level scope.
- [x] Database outage and Supabase pause are addressed.
- [x] Recovery drills and user messages are listed.
