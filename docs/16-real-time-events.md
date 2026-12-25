# 16 — Real-time events

## Purpose

Define what the server sends over WebSockets, to whom, and how clients recover when the socket drops.

## Depends on

Documents 08–09, [15-api-contract.md](15-api-contract.md), [17-auth-and-rbac.md](17-auth-and-rbac.md).

## Main content

### Connection and protocol

- URL: `wss://<api-origin>/api/v1/ws` (local: `ws://localhost:8787/api/v1/ws`). The token is **not** in the URL.
- Transport: JSON text frames over `ws`. One socket per browser tab. Maximum inbound message 4 KB (except auth frame 8 KB), outbound event ≤ 16 KB in the pilot.
- First message within 5 seconds after open must be:
```json
{ "type": "auth", "token": "<Auth0 access token for CAVA API>" }
```
- On success, the server resolves the profile exactly as for REST (Auth0 `sub` → active `profiles` row) and replies:
```json
{ "type": "hello", "eventId": "evt_uuid", "connectionId": "uuid", "role": "coordinator", "userId": "uuid", "vehicleId": null, "serverTime": "2026-12-25T04:30:00Z", "protocolVersion": 1 }
```
For a driver, `vehicleId` is the linked vehicle. If no profile or disabled, close 4403. If token invalid, close 4401. If no auth frame in 5 s, close 4408. If a second `auth` frame arrives, close 4400. Close codes are application-defined; clients treat any close as reconnect unless reason is account disabled.

- **Rooms**
  - `workspace`: authenticated admin and coordinator sockets. Receives all workspace events for the current service date (events carry `serviceDate`; clients filter or ignore other dates).
  - `driver:{vehicleId}`: an authenticated driver socket whose profile is linked to that vehicle. Receives only the driver-scoped events in the table below.
  - There is no client-controlled subscribe message. Room choice is made by the server from the profile. This prevents a driver from joining another vehicle's room by sending an ID.

- **Heartbeat and sleep:** client sends `{ "type": "heartbeat", "t": 1735100000000 }` every 25 s while the tab is visible and the socket is open; the server replies `{ "type": "heartbeat", "t": ..., "serverTime": "..." }` (EVT-013). This also keeps the Render free service awake while the page is open because inbound WebSocket messages count as traffic (R1, R4). When the tab is hidden, the browser may throttle timers; the service can sleep, and reconnect handles it. A socket with no inbound message for 75 s may be closed by the server with 4408.

- **Event shape**
```json
{
  "type": "order.delivered",
  "eventId": "uuid",
  "occurredAt": "2026-12-25T07:12:03.412Z",
  "serviceDate": "2026-12-25",
  "payload": { "orderId": "uuid", "orderCode": "O2", "vehicleId": "uuid", "status": "delivered", "deliveredAt": "2026-12-25T07:12:03Z" }
}
```
`eventId` is a UUID for tracing, not an ordering cursor. Delivery is at-most-once and best-effort after commit. Clients must not assume they receive every event.

### Event catalogue

| ID | `type` | Trigger | Workspace room | Driver room | Payload keys |
| --- | --- | --- | --- | --- | --- |
| EVT-001 | `hello` | Successful auth frame | — | — | `connectionId`, `role`, `userId`, `vehicleId`, `serverTime`, `protocolVersion` |
| EVT-002 | `order.created` | Order added | Yes | No | `orderId`, `orderCode`, `status`, `serviceDate`, `version` |
| EVT-003 | `order.updated` | Pending order edited | Yes | No | `orderId`, `orderCode`, `status`, `version` |
| EVT-004 | `order.deleted` | Pending order deleted | Yes | No | `orderId`, `orderCode`, `serviceDate` |
| EVT-005 | `vehicle.updated` | Vehicle add/edit/status change/driver link change | Yes | No | `vehicleId`, `name`, `status`, `capacityKg`, `version`, `change` (`created`, `updated`, `driver_linked`, `driver_unlinked`) |
| EVT-006 | `plan.draft.updated` | Suggest, move, discard | Yes | No | `planId`, `serviceDate`, `status`, `version`, `servedCount`, `unassignedCount`, `changedBy` |
| EVT-007 | `plan.confirmed` | Confirm initial or re-plan | Yes | Own vehicle only | Workspace: `planId`, `serviceDate`, `versionNo`, `confirmedAt`, `servedCount`, `unassignedCount`, `supersedesPlanId`. Driver: `serviceDate`, `planId`, `planConfirmedAt`, `vehicleId`, `stops` (own stops only, same DTO as API-050), `routeSummary` |
| EVT-008 | `plan.superseded` | A previously confirmed plan is replaced | Yes | No | `planId`, `serviceDate`, `supersededByPlanId` |
| EVT-009 | `order.delivered` | Mark delivered | Yes | Owning driver only (and admin/coordinator in workspace) | `orderId`, `orderCode`, `vehicleId`, `status`, `deliveredAt` |
| EVT-010 | `vehicle.breakdown` | Breakdown reported | Yes | Own vehicle only | `incidentId`, `vehicleId`, `status`, `releasedOrderIds`, `reportedAt`. Driver payload uses only own vehicle details. |
| EVT-011 | `incident.repaired` | Incident resolved | Yes | Owning driver only | `incidentId`, `vehicleId`, `vehicleStatus`, `resolvedAt` |
| EVT-012 | `resync.required` | Driver link changed, role changed, account disabled, or server cannot scope reliable incremental update | Yes (if role changed) | Old/new driver as relevant | `reason` (`driver_unlinked`, `role_changed`, `account_disabled`, `permission_changed`), `at` |
| EVT-013 | `heartbeat` | Client heartbeat | — | — | Echoes `t`, plus `serverTime` |

Client → server message types other than `auth` and `heartbeat`: none. Unknown types are ignored with a debug log; malformed JSON closes 4400 after one warning.

### Who receives what

| Event type | Admin socket | Coordinator socket | Driver A (Van A) | Driver B (Van B) |
| --- | --- | --- | --- | --- |
| `order.created/updated/deleted` | Yes | Yes | No | No |
| `vehicle.updated` | Yes | Yes | No | No |
| `plan.draft.updated` | Yes | Yes | No | No |
| `plan.confirmed` | Yes | Yes | Only if stop/fleet change affects Van A, payload is Van A stops only | Only if Van B, own stops only |
| `order.delivered` (Van A order) | Yes | Yes | Yes, if driver A delivered or owns it | No |
| `vehicle.breakdown` (Van B) | Yes | Yes | No | Yes, own vehicle only |
| `incident.repaired` (Van B) | Yes | Yes | No | Yes |
| `resync.required` | If role changes | If role changes | If unlinked/disabled | If unlinked/disabled |

Admin and coordinator share the workspace room because both may run the day. A driver never receives `order.created`, `vehicle.updated`, draft events, another vehicle's `plan.confirmed`, or another vehicle's events. The server filters `plan.confirmed` for a driver so the frame never includes other vehicles' stops.

### Publishing rules

1. Publish only after the database transaction commits.
2. Build the driver payload from the driver's own vehicle only. Never publish a workspace payload to a driver room and let the browser filter.
3. If a publish fails, log `ws_publish_failed` with `eventId` and entity IDs. Do not fail the HTTP request.
4. Publish one event per affected room; do not broadcast to all sockets and filter on the client.
5. On driver-vehicle relink or user disable/role change, publish EVT-012 to affected sockets, then close them with 4003 (`resync_required`) after a short flush. The client reconnects and resyncs; the new driver room comes from the new profile/vehicle.
6. Event payloads contain no auth tokens, no addresses/customer names except in the driver's own `plan.confirmed` stop DTO, and no other PII. Driver `order.delivered` has code and IDs, not customer details.

### Client behaviour

- Maintain a single `ConnectionManager` per tab. States: `connecting` → `live` → `reconnecting` → `offline`. The badge shows the state.
- On open, send the auth frame with a fresh token from `getAccessTokenSilently()`; wait for `hello`. On 4401, fetch a fresh token once and reconnect; if still refused, sign out to Sign in. On 4403, route to `/no-access`.
- On any disconnect after `live`, show `Reconnecting`; retry with exponential backoff 1 s, 2 s, 4 s, 8 s, 16 s, capped at 30 s, plus jitter. Browser `online` event triggers an immediate retry.
- After every successful `hello`, **resync before applying buffered events**: refetch the current REST snapshot for the active screen (and a global "live version" key such as dashboard summary + own stops). Buffer incoming events during the refetch, then apply only events newer than the snapshot start; if in doubt, refetch the affected resource. Simpler rule for the pilot: ignore events received before the resync completes and refetch affected resources on `resync.required`.
- `plan.confirmed` for a driver replaces the local stop DTO with the payload after comparing `planConfirmedAt`. If payload and REST disagree, REST wins on the next refetch.
- Event handlers should be idempotent: setting status to delivered twice is harmless; a `vehicle.breakdown` for an unknown vehicle triggers a dashboard refetch.
- Do not use event timestamps to order across entities. Use REST versions and statuses for correctness.

### Example sequence: delivery

```mermaid
sequenceDiagram
    participant D as Driver A browser
    participant API as Node API
    participant DB as Postgres
    participant WS as WS hub
    participant C as Coordinator browser

    D->>API: POST /orders/{O2}/delivered
    API->>DB: BEGIN; check own assigned order; set delivered; audit; COMMIT
    API->>WS: publish EVT-009 to workspace and driver:A
    WS-->>C: order.delivered {orderId, orderCode:O2, ...}
    WS-->>D: order.delivered {orderId, orderCode:O2, ...}
    WS-->>B: nothing (Driver B room not addressed)
    API-->>D: 200 delivered
    C->>C: update row/card; refetch dashboard summary if needed
```

### Example sequence: driver relink

```mermaid
sequenceDiagram
    participant Admin
    participant API
    participant DB as Postgres
    participant WS as WS hub
    participant Old as Driver socket (Van A)
    participant New as Driver socket (unlinked)

    Admin->>API: PUT /vehicles/{VanB}/driver {driverUserId: Ravi}
    API->>DB: BEGIN; unlink Ravi from Van A; link Ravi to Van B; audit; COMMIT
    API->>WS: EVT-005 workspace; EVT-012 old and new driver sockets
    WS-->>Old: resync.required {reason: driver_unlinked}
    WS-->>New: resync.required {reason: driver_linked}
    WS-->>Old: close 4003
    WS-->>New: close 4003
    Note over Old,New: Client reconnects, auth frame, new hello has vehicleId = Van B; REST resync shows Van B stops only
```

### Failure behaviour summary

| Situation | Server | Client |
| --- | --- | --- |
| Redis unavailable | No effect on WS; rooms and events are in-process | No change; REST may be slower |
| API process restarts | Sockets close; no replay | Backoff reconnect, then resync |
| Render free service sleeps | Socket closes after idle if no inbound messages; first reconnect wakes service in ~1 min | Waking banner + retry, then resync |
| Client misses events while offline | No replay log | Snapshot refetch after `hello` |
| Driver link changes | EVT-012 + close 4003 | Reconnect and resync; never keep old vehicle data |
| Auth token expires mid-session | Socket stays connected until next auth check or server policy; REST calls get new token per request | Refresh token before each reconnect; on 4401 fetch fresh token once; close on repeated failure |
| Slow client cannot keep up | Server drops the socket if buffered amount exceeds 1 MB | Reconnect and resync; no partial state |

Server-side token expiry on an already-authenticated socket: the server does not proactively kill sockets at JWT expiry (the profile check already happened), but every REST call revalidates. On reconnect, the token must be valid. Disabling a profile triggers EVT-012 and closes its sockets immediately where the change happened on this API instance. This is acceptable because there is one API instance in the pilot. If a token is revoked in Auth0 but the profile stays active, REST rejects it within 15 minutes at most because access tokens are short-lived.

### WebSocket test requirements

- TC-060: no auth frame → 4408; bad token → 4401; driver cannot receive workspace events or other vehicle events.
- TC-061: delivery reaches coordinator and own driver within 2 s; other driver receives nothing.
- TC-062: reconnect resync leaves no stale delivered state or duplicate rows.
- TC-063: Redis flush does not change WS event scoping.

## Decisions

| ID | Decision |
| --- | --- |
| D-31 | No event replay; reconnect resyncs from REST. |
| D-49 | Rooms are server-assigned from profile/vehicle; clients cannot subscribe to arbitrary rooms. |
| D-50 | Client sends a JSON heartbeat every 25 s; server closes idle sockets after 75 s. |
| D-51 | Driver `plan.confirmed` payload carries only the driver's own stops. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-23 | A single API instance means in-process rooms see every event. |
| A-48 | Message volume in the pilot is small (< 10 events/min typically), so per-room fan-out is cheap. |
| A-49 | A 25 s heartbeat does not itself count as abusive traffic on Render. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-55 | Should workspace events be filtered by service date on the server or client? | Server includes `serviceDate`; client ignores dates not selected. Server may filter once selected date is sent, but there is no subscribe message in pilot. |
| OQ-56 | Should admin receive driver-room events through workspace only? | Yes; admin/coordinator workspace already receives all events. |
| OQ-57 | Should the heartbeat interval be increased to save mobile battery? | Keep 25 s for pilot; test on phones. |

## Done checklist

- [x] Connection, auth frame, close codes and heartbeat are defined.
- [x] Every event has an ID, trigger, recipients and payload keys.
- [x] Driver room isolation is server-enforced and tested.
- [x] Reconnect uses snapshot resync, not replay.
- [x] Free-tier sleep and WebSocket traffic rules are considered.
