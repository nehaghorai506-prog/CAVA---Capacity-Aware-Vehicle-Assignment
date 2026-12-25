# 09 — User flows and state machines

## Purpose

Show how orders, plans, vehicles and incidents change state, and how a full delivery day and a breakdown move through the system.

## Depends on

[07-user-stories.md](07-user-stories.md), [08-business-rules.md](08-business-rules.md).

## Main content

### 1. Order states

```mermaid
stateDiagram-v2
    [*] --> pending: coordinator adds order
    pending --> assigned: plan confirmed (includes order)
    pending --> pending: draft leaves order unassigned
    assigned --> delivered: owning driver or admin/coordinator marks delivered
    assigned --> assigned: new confirmed re-plan moves order to another vehicle
    assigned --> pending: breakdown of assigned vehicle (undelivered)
    delivered --> [*]
```

| Transition | Trigger | Guard | Side effects | Event |
| --- | --- | --- | --- | --- |
| create → `pending` | Add order | Valid data | Audit row | EVT-002 |
| `pending` → `assigned` | Confirm plan/re-plan | Order in confirmed plan; vehicle available; load ≤ capacity | Set `assigned_vehicle_id`, `assigned_plan_id` | EVT-007 |
| `assigned` → `delivered` | Mark delivered | Caller is owning driver or admin/coordinator; plan confirmed | Set `delivered_at`, `delivered_by` | EVT-009 |
| `assigned` → `pending` | Report breakdown | Order is undelivered and on the broken vehicle | Clear assignment fields | EVT-010 |
| `assigned` → `assigned` | Confirm re-plan | Order included in new plan for another vehicle | Change assignment and plan | EVT-007 |
| `delivered` → `delivered` | Repeat delivery call | Already delivered | None; return original time | none |

Rules: BR-006, BR-007, BR-008, BR-019. A `pending` order has no vehicle assignment. A delivered order never returns to another state.

### 2. Plan states

```mermaid
stateDiagram-v2
    [*] --> draft: suggest plan
    draft --> abandoned: discard or replaced by a newer suggestion
    draft --> confirmed: coordinator confirms
    confirmed --> superseded: coordinator confirms a new plan
    confirmed --> confirmed: breakdown (plan stays active; re-plan needed is derived)
    abandoned --> [*]
    superseded --> [*]
```

| State | Meaning | Visible to drivers? |
| --- | --- | --- |
| `draft` | Suggestion under review. Does not change live order assignment. | No |
| `confirmed` | Active plan for the service date. There is at most one. | Yes, own stops only |
| `superseded` | Was active; replaced by a newer confirmed plan. Kept for history. | No |
| `abandoned` | Draft discarded or replaced by a newer draft. Kept for history. | No |

**Derived flag: `replanNeeded`.** It is true when a confirmed plan exists for the date and either (a) there are pending orders, or (b) an open breakdown incident exists for a planned vehicle. It is not a stored plan state. This lets one confirmed plan stay active for unaffected vehicles while a breakdown is handled.

**One open draft, one confirmed plan.** Partial unique indexes enforce `one draft per service_date` and `one confirmed plan per service_date` (BR-011, BR-018).

**Order of operations at confirmation:** lock the service date, lock the draft, check version and fingerprint, recheck loads and vehicle states, mark old confirmed plan `superseded`, mark draft `confirmed`, update orders, write audit and load snapshots, commit. Any error rolls the whole block back.

### 3. Vehicle states

```mermaid
stateDiagram-v2
    [*] --> available: vehicle added
    available --> inactive: coordinator deactivates
    inactive --> available: coordinator reactivates
    available --> breakdown: breakdown reported
    breakdown --> available: incident marked repaired
```

| Transition | Caller | Guard | Notes |
| --- | --- | --- | --- |
| new → `available` | Admin/coordinator | Valid capacity | Driver link optional |
| `available` → `inactive` | Admin/coordinator | No undelivered assignments on active plan | Driver link cleared; excluded from planning |
| `inactive` → `available` | Admin/coordinator | Valid data | No driver link until admin links one |
| `available` → `breakdown` | Driver (own vehicle), admin/coordinator (any) | No other open incident; vehicle not inactive | Creates incident; releases undelivered orders |
| `breakdown` → `available` | Admin/coordinator | Open incident exists | Resolves incident; does not auto-assign orders |

A vehicle cannot go directly from `breakdown` to `inactive`; repair first. A driver link survives a breakdown. A breakdown on a vehicle with no active assignments is still allowed; it still blocks planning.

### 4. Incident states

```mermaid
stateDiagram-v2
    [*] --> open: breakdown reported
    open --> resolved: coordinator/admin marks repaired
    resolved --> [*]
```

There is at most one open incident per vehicle. Reporting a second breakdown while one is open returns the existing incident (idempotent success) and emits no duplicate release.

### 5. Full-day flow

```mermaid
flowchart TD
    A[Admin creates users and links drivers] --> B[Coordinator adds vehicles and orders]
    B --> C{Data valid?}
    C -- No --> C1[Show field errors; nothing saved]
    C1 --> B
    C -- Yes --> D[Coordinator presses Suggest plan]
    D --> E[API runs greedy baseline and GA]
    E --> F[Draft: loads, stops, unassigned orders]
    F --> G{Coordinator satisfied?}
    G -- Move order --> H{Within capacity?}
    H -- No --> H1[Refuse; show excess kg] --> G
    H -- Yes --> G
    G -- Discard --> D
    G -- Confirm --> I{Fresh and feasible?}
    I -- No --> I1[Refuse; reload state] --> G
    I -- Yes --> J[Plan confirmed; orders assigned]
    J --> K[Drivers see own stops live]
    K --> L[Drivers mark delivered]
    L --> M[Dashboard updates live]
    M --> N{Breakdown?}
    N -- No --> O[Day ends]
    N -- Yes --> P[Broken vehicle orders become pending]
    P --> Q[Coordinator requests re-plan]
    Q --> F
```

### 6. Breakdown and re-plan sequence

```mermaid
sequenceDiagram
    actor D as Driver (Van B)
    participant W as Web app
    participant API as Node API
    participant DB as Supabase Postgres
    participant WS as WebSocket hub
    actor C as Coordinator
    participant D2 as Driver (Auto C)

    D->>W: Report breakdown
    W->>API: POST /vehicles/{VanB}/breakdown (version, note, clientEventId)
    API->>DB: BEGIN; lock vehicle and active plan
    API->>DB: Create incident; set vehicle breakdown; O1,O3 pending
    API->>DB: Audit row; COMMIT
    API->>WS: Publish EVT-010 and EVT-005
    WS-->>C: vehicle.breakdown (workspace)
    WS-->>D: vehicle.breakdown (own vehicle)
    Note over C: Dashboard shows breakdown and next action: Re-plan
    C->>API: POST /plans/suggest (serviceDate)
    API->>DB: Load pending + undelivered assigned orders, eligible vehicles
    API->>API: Baseline, GA, unassigned reasons
    API->>DB: Save draft (O3 in Auto C, O1 unassigned ORDER_TOO_HEAVY)
    API-->>C: Draft with warning, old plan still active
    C->>API: POST /plans/{draft}/confirm (version)
    API->>DB: BEGIN; supersede old; confirm new; assign orders; COMMIT
    API->>WS: Publish EVT-007
    WS-->>C: plan.confirmed
    WS-->>D2: plan.confirmed (only Auto C stops)
    Note over D2: O3 appears as the new stop; O1 is not shown to any driver
```

### 7. Racing confirmation

```mermaid
sequenceDiagram
    actor C1 as Coordinator A
    actor C2 as Coordinator B
    participant API as Node API
    participant DB as Postgres

    C1->>API: Confirm draft v4, version 4
    C2->>API: Confirm draft v4, version 4
    API->>DB: Tx1 takes advisory lock for service date
    API->>DB: Tx2 waits on same lock
    API->>DB: Tx1 rechecks, confirms, commits
    API-->>C1: 200 confirmed
    API->>DB: Tx2 acquires lock, sees status confirmed, no open draft
    API-->>C2: 409 VERSION_CONFLICT or DRAFT_NOT_OPEN
```

The service-date advisory lock plus row version check makes racing confirms safe. No double active plan.

### 8. Live state resync

```mermaid
sequenceDiagram
    participant B as Browser
    participant API as Node API
    participant WS as WebSocket hub
    participant DB as Postgres

    B->>WS: Connect; send auth frame (JWT)
    WS->>WS: Verify token and active profile
    WS-->>B: EVT-001 hello
    B->>API: GET snapshot (dashboard, orders, current plan, own stops)
    API->>DB: Read committed state
    API-->>B: Snapshot + asOf
    WS-->>B: New events after hello
    Note over B,WS: Socket drops
    B->>B: Show Reconnecting; exponential backoff
    B->>WS: Reconnect + auth
    WS-->>B: hello
    B->>API: Refetch snapshot
    B->>B: Apply only events newer than snapshot asOf
```

Events are hints to refresh; REST is truth. CAVA does not replay missed WebSocket events (see Doc 16).

### 9. Screen navigation by role

```mermaid
flowchart LR
    Login[Sign in] --> Role{Role?}
    Role -- Admin --> Dash[Admin dashboard]
    Role -- Coordinator --> Dash
    Role -- Driver --> DriverView[Driver view]
    Dash --> Fleet[Fleet overview]
    Dash --> Orders[Delivery orders]
    Dash --> Alloc[Vehicle allocation]
    Dash --> Routes[Route optimisation]
    Dash --> Recovery[Breakdown recovery]
    Dash --> Users[User management]
    DriverView --> OwnRoute[Own route]
```

## Decisions

| ID | Decision |
| --- | --- |
| D-29 | `replanNeeded` is derived; the active plan stays `confirmed` during a breakdown. |
| D-30 | Repeated breakdown or delivery requests are idempotent and do not duplicate side effects. |
| D-31 | Events are not replayed; reconnect always resyncs by REST. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-29 | Readable snapshots fit in one REST response for 40 orders and 8 vehicles. |
| A-30 | The API runs as a single instance, so an in-process WebSocket hub sees every event. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-29 | Should an admin be able to re-open a resolved incident? | No; report a new breakdown if needed. |
| OQ-30 | Should a re-plan draft include orders that are pending for reasons unrelated to the breakdown? | Yes; all pending orders for the date are eligible. |

## Done checklist

- [x] Order, plan, vehicle and incident states are drawn.
- [x] Guards, side effects and events are listed.
- [x] Breakdown and re-plan flow keeps unaffected vehicles working.
- [x] Concurrent confirmation is handled.
- [x] Reconnect uses REST resync, not event replay.
