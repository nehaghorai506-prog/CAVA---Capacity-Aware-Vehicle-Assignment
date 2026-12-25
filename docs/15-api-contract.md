# 15 — API contract

## Purpose

Define every REST endpoint, its inputs, outputs, errors and allowed roles.

## Depends on

Documents 08–09, [14-data-model.md](14-data-model.md), [17-auth-and-rbac.md](17-auth-and-rbac.md).

## Main content

### Conventions

- Base path: `/api/v1` on the Node API origin. Example local base: `http://localhost:8787/api/v1`.
- Auth: `Authorization: Bearer <Auth0 access token>` for the CAVA API audience. The token is never accepted from a query parameter. Missing/invalid/expired token → 401.
- `Content-Type: application/json` for bodies. Request IDs are returned in the `X-Request-Id` header and in error bodies.
- Success envelope: `{ "data": ..., "meta": ... }` where `meta` is present for lists or planning stats.
- Error envelope: `{ "error": { "code": "MACHINE_CODE", "message": "Plain sentence.", "details": {}, "requestId": "..." } }`.
- JSON fields are camelCase. Timestamps are ISO 8601 UTC. `serviceDate` is `YYYY-MM-DD` in Asia/Kolkata. `windowStart`/`windowEnd` are `HH:mm` local. Mass fields are integers in kg.
- Mutating requests carry `version` (order/vehicle/user) or `version` for a plan draft, which maps to `plans.draft_version`. A mismatch returns 409 `VERSION_CONFLICT`.
- Pagination: `limit` (1–100, default 50) and `cursor` (opaque base64url of last sort key + id). Response `meta.nextCursor` is null at the end.
- Rate limits: 120 writes/min/user and 5 plan suggestions/min/user at the API (429 `RATE_LIMITED` plus `Retry-After`). Auth0/Google handle their own login rate limits.
- No endpoint uses Supabase Auth sessions. The browser does not call Supabase Data API for CAVA data.
- Idempotent actions: repeat delivery returns the original result; repeat breakdown while an incident is open returns the existing incident; repeat confirm with a now-confirmed plan returns 200 with that plan if the caller's version matches, otherwise 409. `clientEventId` is an optional UUID for tracing and logs, not a dedupe store.

### Authentication errors on protected endpoints

| HTTP | Code | When |
| --- | --- | --- |
| 401 | `UNAUTHENTICATED` | No bearer token |
| 401 | `TOKEN_INVALID` | Signature, issuer or audience check fails |
| 401 | `TOKEN_EXPIRED` | `exp` in the past |
| 403 | `USER_NOT_PROVISIONED` | Verified Auth0 identity has no pre-provisioned CAVA profile |
| 403 | `USER_DISABLED` | Matching profile has `is_active = false` |
| 409 | `ACCOUNT_LINK_CONFLICT` | Email matches a profile already linked to a different Auth0 `sub` |
| 403 | `FORBIDDEN` | Active profile lacks the role for the action |
| 404 | `NOT_FOUND` | Resource does not exist **or** is outside the caller's scope (for example a driver's other-vehicle route) |

`GET /me` performs the first-sign-in link. Every protected endpoint performs the same profile resolution; `/me` is simply the first call the SPA makes.

### Endpoint index

| API | Method and path | Roles | Purpose |
| --- | --- | --- | --- |
| API-001 | `GET /me` | Any active | Resolve/link profile, return role and linked vehicle |
| API-002 | `GET /users` | Admin | List CAVA users |
| API-003 | `POST /users` | Admin | Pre-provision a CAVA user |
| API-004 | `PATCH /users/{userId}` | Admin | Change name, role or active state |
| API-005 | `PUT /vehicles/{vehicleId}/driver` | Admin | Set or clear the linked driver |
| API-010 | `GET /vehicles` | Admin, coordinator; driver own only via driver DTO | List vehicles |
| API-011 | `POST /vehicles` | Admin, coordinator | Add vehicle |
| API-012 | `PATCH /vehicles/{vehicleId}` | Admin, coordinator | Edit vehicle or set available/inactive |
| API-020 | `GET /orders` | Admin, coordinator | List/filter orders |
| API-021 | `POST /orders` | Admin, coordinator | Add order |
| API-022 | `PATCH /orders/{orderId}` | Admin, coordinator | Edit pending order |
| API-023 | `DELETE /orders/{orderId}` | Admin, coordinator | Delete pending order |
| API-030 | `POST /plans/suggest` | Admin, coordinator | Run GA and return a draft |
| API-031 | `GET /plans/current?serviceDate=` | Admin, coordinator | Current confirmed plan and open draft, if any |
| API-032 | `GET /plans/{planId}` | Admin, coordinator | Full plan with stops, loads, unassigned |
| API-033 | `PATCH /plans/{planId}/moves` | Admin, coordinator | Move/reorder in an open draft |
| API-034 | `POST /plans/{planId}/discard` | Admin, coordinator | Abandon an open draft |
| API-035 | `POST /plans/{planId}/confirm` | Admin, coordinator | Atomically confirm a draft |
| API-036 | `GET /plans/{planId}/compare` | Admin, coordinator | GA vs greedy comparison |
| API-040 | `GET /plans/{planId}/vehicles/{vehicleId}/route` | Admin, coordinator; driver own confirmed only | Dijkstra route for one vehicle |
| API-041 | `GET /plans/{planId}/vehicles/{vehicleId}/trace` | Admin, coordinator; driver own confirmed only | Search trace + final path for animation |
| API-050 | `GET /driver/stops?serviceDate=` | Driver only | Own linked vehicle and stops |
| API-051 | `POST /orders/{orderId}/delivered` | Admin, coordinator; driver own assigned only | Mark delivered |
| API-052 | `POST /vehicles/{vehicleId}/breakdown` | Admin, coordinator; driver own only | Report breakdown |
| API-053 | `POST /incidents/{incidentId}/repaired` | Admin, coordinator | Resolve incident, vehicle available |
| API-060 | `GET /dashboard?serviceDate=` | Admin, coordinator | Summary cards, alerts, next action |
| API-061 | `GET /audit` | Admin | Audit trail, newest first |
| API-070 | `GET /health/live` | Public | Process liveness |
| API-071 | `GET /health/ready` | Public | Postgres/Redis readiness summary |

### A. Identity and users

**API-001 `GET /me`** — request: no body. Response 200:
```json
{ "data": { "id": "uuid", "email": "ravi@example.com", "fullName": "Ravi Kumar", "role": "driver", "isActive": true, "authLinked": true, "vehicle": { "id": "uuid", "name": "Van A" } } }
```
Errors: 401, 403 `USER_NOT_PROVISIONED`/`USER_DISABLED`, 409 `ACCOUNT_LINK_CONFLICT` (email already linked to another `sub`). First link requires `email_verified = true`; otherwise 403 `EMAIL_NOT_VERIFIED`. A missing profile returns no data about other users.

**API-002 `GET /users?role=&status=&limit=&cursor=`** — roles: admin. Response 200 list of `{ id, email, fullName, role, isActive, authLinked, linkedAt, vehicle: { id, name } | null, version }`, meta pagination. Errors: 401, 403.

**API-003 `POST /users`** — roles: admin. Request:
```json
{ "email": "meera@example.com", "fullName": "Meera Nair", "role": "driver" }
```
Response 201 with the user object, `authLinked: false`. This creates a CAVA profile only; it does not create an Auth0 password. Errors: 422 `VALIDATION_FAILED`, 409 `EMAIL_EXISTS` (duplicate lowercased email), 403.

**API-004 `PATCH /users/{userId}`** — roles: admin. Request any of `{ fullName?, role?, isActive?, version }`. Response 200 updated user. Errors: 409 `VERSION_CONFLICT`, 422 `VALIDATION_FAILED`, 409 `LAST_ADMIN` if disabling/demoting the last active admin, 409 `DRIVER_HAS_VEHICLE` when changing a linked driver's role (unlink vehicle first), 404. Disabling does not need Auth0 Management API; the API rejects the next request because it reads `is_active` from `profiles`.

**API-005 `PUT /vehicles/{vehicleId}/driver`** — roles: admin. Request `{ "driverUserId": "uuid-or-null" }`. If non-null, the profile must be an active driver and not linked to another vehicle. Response 200 vehicle with driver summary. Errors: 422 `NOT_A_DRIVER`, 409 `DRIVER_ALREADY_LINKED`, 404. A change publishes EVT-012 to the old and new driver sockets and EVT-005 to workspace.

### B. Vehicles

**API-010 `GET /vehicles?status=&limit=&cursor=`** — admin/coordinator list all; driver may call only to read own linked vehicle? To keep one surface, drivers use `/driver/stops`; API-010 returns 403 for drivers. Response list `{ id, name, registrationNo, capacityKg, status, driver: { id, fullName } | null, version, activePlanLoadKg }`. Errors: 401, 403.

**API-011 `POST /vehicles`** — request `{ name, registrationNo?, capacityKg, driverUserId? }` (driverUserId normally set through API-005; if provided must pass same checks). Response 201 vehicle. Errors: 422 `VALIDATION_FAILED`, 409 `VEHICLE_NAME_EXISTS`/`REGISTRATION_EXISTS`/`DRIVER_ALREADY_LINKED`.

**API-012 `PATCH /vehicles/{vehicleId}`** — request `{ name?, registrationNo?, capacityKg?, status?, version }`, where `status` is only `available` or `inactive`. Response 200. Errors: 422 `VALIDATION_FAILED`, 409 `VERSION_CONFLICT`, 409 `VEHICLE_IN_ACTIVE_PLAN` (deactivate/lower capacity below undelivered confirmed load), 409 `VEHICLE_BREAKDOWN_OPEN` (reactivate without repair), 409 `CANNOT_SET_BREAKDOWN` (use breakdown endpoint), 404.

### C. Orders

**API-020 `GET /orders?serviceDate=&status=&q=&limit=&cursor=`** — admin/coordinator. Response list `{ id, orderCode, serviceDate, customerName, addressText, lat, lng, weightKg, windowStart, windowEnd, status, assignedVehicle: { id, name } | null, version, deliveredAt }`. Errors: 422 bad date/filter, 403. Customer and address are returned here because the role needs them.

**API-021 `POST /orders`** — request:
```json
{ "orderCode": "O1", "serviceDate": "2026-12-25", "customerName": "Sharma Stores", "addressText": "12 Market Road, Demo Nagar", "lat": 19.01, "lng": 73.02, "weightKg": 180, "windowStart": "09:00", "windowEnd": "11:00" }
```
`windowStart`/`windowEnd` optional; both or neither. Response 201 order. Errors: 422 `VALIDATION_FAILED` with `fields: { weightKg: "...", windowEnd: "..." }`; 409 `ORDER_CODE_EXISTS`.

**API-022 `PATCH /orders/{orderId}`** — request any editable field plus `version`. Only `pending` orders. Response 200; version increments. An open draft for that date becomes stale by fingerprint (no direct edit to draft). Errors: 409 `ORDER_NOT_EDITABLE` (assigned/delivered), 409 `VERSION_CONFLICT`, 422. Deleting via **API-023 `DELETE /orders/{orderId}`** requires `?version=` and only pending; response 200 `{ "data": { "id": "...", "deleted": true } }`; same errors. Delete is blocked if the order is on an active confirmed plan or delivered.

### D. Planning

**API-030 `POST /plans/suggest`** — request `{ "serviceDate": "2026-12-25", "seed": 20261225, "trigger": "auto" }`. `seed` optional (server chooses and returns if omitted); `trigger` is derived by server (`initial` when no confirmed plan, else `replan`). Server loads eligible vehicles (`available`), pending orders, and for a re-plan all undelivered orders on the active plan for unaffected vehicles; excludes delivered orders and broken/inactive vehicles. Response 201:
```json
{ "data": { "planId": "uuid", "serviceDate": "2026-12-25", "version": 1, "versionNo": 1, "status": "draft", "triggerType": "initial", "seed": 20261225, "distanceBasis": "graph", "graphVersion": "demo-grid-v1", "stoppedBy": "generations", "durationMs": 412, "servedCount": 6, "unassignedCount": 0, "totalDistanceM": 8420, "vehicles": [{ "vehicleId": "uuid", "name": "Van A", "capacityKg": 500, "loadKg": 490, "freeKg": 10, "stops": [{ "orderId": "uuid", "orderCode": "O2", "stopSequence": 1 }] }], "unassigned": [], "comparison": { "greedy": { "servedCount": 6, "totalDistanceM": 9800, "vehiclesUsed": 3 }, "ga": { "servedCount": 6, "totalDistanceM": 8420, "vehiclesUsed": 3 } } }, "meta": { "planningJobId": "uuid" } }
```
Errors: 422 `VALIDATION_FAILED`, 422 `PLAN_LIMIT_EXCEEDED` (more than 40 undelivered orders or 8 eligible vehicles), 409 `NO_ELIGIBLE_VEHICLES` or `NO_ORDERS_TO_PLAN`, 429 `RATE_LIMITED`, 503 `PLANNING_TIMEOUT` (no draft saved). Existing open draft is abandoned in the same transaction (BR-018). A dynamically generated draft response includes full stops per vehicle; abbreviated above for space.

**API-031 `GET /plans/current?serviceDate=`** — response `{ confirmedPlan: Plan | null, openDraft: Plan | null, replanNeeded: boolean }`. `replanNeeded` is derived (Doc 09). Errors: 422 bad date.

**API-032 `GET /plans/{planId}`** — full plan with `stops` per vehicle, loads, unassigned, comparison; any status readable by admin/coordinator. Response includes `version` (draft lock version). Errors: 404.

**API-033 `PATCH /plans/{planId}/moves`** — request:
```json
{ "orderId": "uuid-of-O1", "toVehicleId": "uuid-of-AutoC", "toIndex": 1, "version": 3, "reason": "manual_move" }
```
`toVehicleId: null` moves to unassigned (optionally `unassignedReason`: `NO_VEHICLE_AVAILABLE` only in manual moves). `toIndex` optional; default append. Reorder within the same vehicle is allowed with `toVehicleId` equal to current vehicle. Response 200 updated plan (at least vehicles/loads/unassigned, `version` incremented). Errors: 422 `CAPACITY_EXCEEDED` with `details { vehicleId, vehicleName, capacityKg, currentLoadKg, orderWeightKg, projectedLoadKg, excessKg }`; 409 `VEHICLE_NOT_AVAILABLE`; 409 `ORDER_NOT_MOVABLE` (delivered or not in draft scope); 409 `PLAN_STALE`; 409 `DRAFT_NOT_OPEN`; 409 `VERSION_CONFLICT`; 404. A failed move changes nothing. This endpoint does not accept a precomputed load; it recomputes from `orders.weight_kg`.

**API-034 `POST /plans/{planId}/discard`** — request `{ "version": 3 }`. Response 200 `{ "data": { "planId": "...", "status": "abandoned" } }`. Errors: 409 `DRAFT_NOT_OPEN`/`VERSION_CONFLICT`.

**API-035 `POST /plans/{planId}/confirm`** — request `{ "version": 3 }`. Response 200 confirmed plan with `status: "confirmed"`, `confirmedAt`, `versionNo`, loads and stops. Errors: 422 `CAPACITY_EXCEEDED` (details as above, including which vehicle/order), 409 `VEHICLE_NOT_AVAILABLE`, 409 `PLAN_STALE` (fingerprint changed), 409 `VERSION_CONFLICT`, 409 `DRAFT_NOT_OPEN`, 404. First plan confirmation publishes EVT-007; re-plan also publishes EVT-008 for the old plan to workspace and EVT-007 to workspace and affected drivers. If two confirms race, the second gets 409; only one plan is confirmed.

**API-036 `GET /plans/{planId}/compare`** — response:
```json
{ "data": { "planId": "uuid", "distanceBasis": "graph", "graphVersion": "demo-grid-v1", "greedy": { "servedCount": 6, "unassignedCount": 0, "totalDistanceM": 9800, "vehiclesUsed": 3 }, "ga": { "servedCount": 6, "unassignedCount": 0, "totalDistanceM": 8420, "vehiclesUsed": 3 }, "delta": { "servedCount": 0, "totalDistanceM": -1380, "vehiclesUsed": 0 } } }
```
Errors: 404, 409 `COMPARISON_UNAVAILABLE` for a draft created before baseline was introduced (not expected in Phase 1+).

### E. Routing

**API-040 `GET /plans/{planId}/vehicles/{vehicleId}/route`** — no body. For admin/coordinator, any plan they can read; for driver, only the active confirmed plan for their linked vehicle. Response 200:
```json
{ "data": { "planId": "uuid", "vehicleId": "uuid", "graphVersion": "demo-grid-v1", "distanceBasis": "graph", "simulated": true, "label": "Simulated road grid — not live streets or traffic", "depot": { "nodeId": "r4c4", "lat": 19.04, "lng": 73.04, "label": "Depot (Demo Nagar)" }, "stops": [{ "orderId": "uuid", "orderCode": "O2", "stopSequence": 1, "nodeId": "r2c6", "lat": 19.02, "lng": 73.06, "distanceFromPrevM": 2800, "durationFromPrevS": 403, "path": [[73.04, 19.04], [73.05, 19.04]] }], "returnLeg": { "distanceM": 2600, "durationS": 374, "path": [[73.06, 19.02], [73.04, 19.04]] }, "totalDistanceM": 8420, "estimatedDurationS": 1213, "estimatedSpeedKph": 25, "unreachable": [] } }
```
Errors: 404 (not found or driver not owner), 409 `PLAN_NOT_CONFIRMED`, 422 `ROUTE_UNREACHABLE` at plan level only if the entire route cannot be built; per-leg failures appear in `unreachable` with 200 and `routeStatus: "partial"`. `simulated: true` is always present in Phase 2.

**API-041 `GET /plans/{planId}/vehicles/{vehicleId}/trace`** — same roles and ownership as API-040. Response 200 adds:
```json
{ "data": { "graphVersion": "demo-grid-v1", "trace": [{ "nodeId": "r4c4", "distanceM": 0, "viaNodeId": null }, { "nodeId": "r4c5", "distanceM": 1100, "viaNodeId": "r4c4" }], "traceTruncated": false, "paths": [{ "fromNodeId": "r4c4", "toNodeId": "r2c6", "nodeIds": ["r4c4", "..."], "coordinates": [[73.04, 19.04], ["..."]] }] }, "meta": { "settledCount": 34, "totalNodes": 81 } }
```
The trace is for the **full vehicle trip** in stop order (depot → stop 1 → stop 2 → … → depot), or per-leg traces in `legs` when the API chooses per-leg playback; the final contract is fixed at the start of Phase 2 and covered by TC-041. Trace is capped at 500 entries and 250 KB; when capped, `traceTruncated: true`. Errors: 404, 409 `PLAN_NOT_CONFIRMED`, 503 `ROUTING_UNAVAILABLE`.

### F. Driver

**API-050 `GET /driver/stops?serviceDate=YYYY-MM-DD`** — driver only. `serviceDate` defaults to today in Asia/Kolkata. Response:
```json
{ "data": { "serviceDate": "2026-12-25", "vehicle": { "id": "uuid", "name": "Van A", "capacityKg": 500, "status": "available" }, "planId": "uuid-or-null", "planConfirmedAt": "2026-12-25T04:30:00Z", "routeSummary": { "totalDistanceM": 8420, "estimatedDurationS": 1213, "simulated": true }, "stops": [{ "orderId": "uuid", "orderCode": "O2", "stopSequence": 1, "customerName": "Mehta Mart", "addressText": "221 Lake Road, Demo Nagar", "weightKg": 220, "status": "assigned", "deliveredAt": null }] } }
```
If no vehicle is linked, 200 with `vehicle: null` and `stops: []`. If vehicle is linked but no confirmed plan, `planId: null`, `stops: []`. Never includes other vehicles/orders. Errors: 403 `DRIVER_ONLY`, 422 bad date.

**API-051 `POST /orders/{orderId}/delivered`** — request `{ "clientEventId": "uuid-optional" }`. Driver: order must be on the active confirmed plan for the linked vehicle. Admin/coordinator: any assigned order. Response 200 `{ "data": { "orderId": "...", "status": "delivered", "deliveredAt": "2026-12-25T07:12:03Z", "deliveredBy": "uuid", "idempotent": false } }`; repeat gives `idempotent: true` and the original timestamp. Errors: 404 (driver not owner/not found), 409 `ORDER_NOT_ASSIGNED`/`PLAN_NOT_CONFIRMED`, 403 role, 409 version if supplied? No version required because action is monotonic and idempotent.

**API-052 `POST /vehicles/{vehicleId}/breakdown`** — request `{ "note": "clutch failed", "clientEventId": "uuid-optional" }`; note optional ≤ 300 chars. Driver may target only own linked vehicle; admin/coordinator any vehicle. Response 200 `{ "data": { "incidentId": "uuid", "vehicleId": "uuid", "status": "open", "releasedOrderIds": ["uuid", "uuid"], "idempotent": false } }`. Repeat while incident open returns same incident, `idempotent: true`, no extra release. Errors: 404 (driver not owner), 409 `VEHICLE_INACTIVE`, 403.

### G. Repair, dashboard, audit, health

**API-053 `POST /incidents/{incidentId}/repaired`** — admin/coordinator. Request `{ "note": "optional" }` (or empty body). Response 200 `{ "data": { "incidentId": "...", "status": "resolved", "vehicleId": "...", "vehicleStatus": "available", "resolvedAt": "...", "resolvedBy": "uuid" } }`. Does not assign orders. Errors: 409 `INCIDENT_ALREADY_RESOLVED`, 404, 403.

**API-060 `GET /dashboard?serviceDate=`** — admin/coordinator. Response:
```json
{ "data": { "serviceDate": "2026-12-25", "cards": { "pendingOrders": 0, "availableVehicles": 3, "totalVehicles": 3, "plannedLoadKg": 820, "plannedCapacityKg": 1000, "openIncidents": 0, "unassignedInDraft": 0 }, "vehicles": [{ "id": "uuid", "name": "Van A", "capacityKg": 500, "loadKg": 490, "freeKg": 10, "status": "available", "stopCodes": ["O2", "O4", "O5"] }], "alerts": [{ "code": "BREAKDOWN_OPEN", "severity": "danger", "message": "Van B broke down. 2 orders are back in pending.", "action": "Re-plan" }], "nextAction": { "kind": "suggest_plan", "label": "Suggest plan", "reason": "Night Depot has 6 pending orders waiting." }, "draft": { "planId": "uuid-or-null", "status": "draft" }, "confirmedPlanId": "uuid-or-null", "replanNeeded": false } }
```
Counts are computed from the selected date. `plannedLoadKg` is load on the active confirmed plan; if no confirmed plan, 0 and cards say so. Errors: 422, 403.

**API-061 `GET /audit?limit=&cursor=&action=&serviceDate=`** — admin only. Response list `{ id, actor: { id, fullName, role } | null, action, entityType, entityId, serviceDate, metadata, requestId, createdAt }`. No update/delete endpoints. Errors: 403.

**API-070 `GET /health/live`** — public, no auth. Response 200 `{ "status": "ok", "service": "cava-api", "version": "x.y.z", "time": "..." }`; no DB call. **API-071 `GET /health/ready`** — public. Checks `SELECT 1` with 1 s timeout and Redis `PING` with 500 ms timeout (non-fatal). 200 `{ "status": "ok" | "degraded", "checks": { "postgres": "ok" | "fail", "redis": "ok" | "degraded" } }`; 503 if Postgres fails. Never returns connection strings or error stacks. 5-second response cache if needed under abuse; keep endpoints simple.

### Error code summary

| HTTP | Codes |
| --- | --- |
| 400 | `BAD_REQUEST`, `VALIDATION_FAILED` (malformed JSON) |
| 401 | `UNAUTHENTICATED`, `TOKEN_INVALID`, `TOKEN_EXPIRED` |
| 403 | `FORBIDDEN`, `USER_NOT_PROVISIONED`, `USER_DISABLED`, `EMAIL_NOT_VERIFIED`, `DRIVER_ONLY` |
| 404 | `NOT_FOUND` (also used for out-of-scope resources) |
| 409 | `VERSION_CONFLICT`, `PLAN_STALE`, `DRAFT_NOT_OPEN`, `VEHICLE_NOT_AVAILABLE`, `VEHICLE_IN_ACTIVE_PLAN`, `VEHICLE_BREAKDOWN_OPEN`, `CANNOT_SET_BREAKDOWN`, `ORDER_NOT_EDITABLE`, `ORDER_NOT_MOVABLE`, `ORDER_NOT_ASSIGNED`, `INCIDENT_ALREADY_RESOLVED`, `DRIVER_ALREADY_LINKED`, `INVALID_STATE`, `LAST_ADMIN`, `ACCOUNT_LINK_CONFLICT` |
| 422 | `VALIDATION_FAILED`, `WINDOW_INVALID`, `CAPACITY_EXCEEDED`, `PLAN_LIMIT_EXCEEDED`, `NOT_A_DRIVER` |
| 429 | `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR` |
| 503 | `PLANNING_TIMEOUT`, `ROUTING_UNAVAILABLE`, `SERVICE_UNAVAILABLE` |

### CORS and headers

- Allowed origins: `http://localhost:3000` for local, and the exact Vercel production origin (`https://<cava-web-host>`) for deployed environments. Add a Vercel preview origin only when that specific preview is being tested. Methods: GET, POST, PATCH, PUT, DELETE, OPTIONS. Headers: Authorization, Content-Type, X-Request-Id. Credentials: not needed (no cookies). Do not use `*` in deployed environments.
- Responses include `Cache-Control: no-store` for authenticated data.
- Auth0 access tokens are fetched per request from the SDK; API does not accept tokens from cookies or URLs.

## Decisions

| ID | Decision |
| --- | --- |
| D-46 | `version` in the API maps to `orders.version`, `vehicles.version`, `profiles.version`, or `plans.draft_version`. |
| D-47 | Driver out-of-scope resources return 404; role-level failures return 403. |
| D-48 | Readiness reports Redis as degraded but returns 503 only when Postgres fails. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-45 | Auth0 access token audience equals the API base URL without a trailing slash; confirm in Auth0 API settings. |
| A-46 | A 40-order snapshot fits comfortably in one response under free instance bandwidth. |
| A-47 | Clients send `Content-Type: application/json`; unsupported types return 415. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-52 | Should `GET /vehicles` allow drivers to read their own vehicle? | No; driver DTO comes from API-050. |
| OQ-53 | Should admin be able to unlink an Auth0 identity from a profile? | Not via API in pilot; operator SQL for recovery. |
| OQ-54 | Should API-041 return one full-trip trace or per-leg traces? | Fixed at Phase 2 kickoff; contract tests lock the choice. |

## Done checklist

- [x] Every endpoint has method, path, roles, request, response and errors.
- [x] Auth0 bearer authentication is the only scheme.
- [x] Capacity, overload and stale errors include actionable details.
- [x] Driver isolation is enforced in endpoint contracts.
- [x] API IDs match Documents 16, 17 and 24.
