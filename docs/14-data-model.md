# 14 — Data model

## Purpose

Define the database tables, fields, types, constraints, indexes and access rules.

## Depends on

Documents 05–09, [12-system-architecture.md](12-system-architecture.md), [13-tech-decisions.md](13-tech-decisions.md), [17-auth-and-rbac.md](17-auth-and-rbac.md).

## Main content

### Conventions

- Schema: `public` for CAVA tables; Supabase's `auth` schema is not used for CAVA users. Auth0 is the identity store.
- Primary keys are UUIDs (`gen_random_uuid()`), except `audit_events.id` (bigserial).
- Timestamps are `timestamptz` (UTC). Dates are `date` for the service day in `Asia/Kolkata`. Time windows are `time` without zone, local.
- Mass is `integer` kilograms. Capacity and weight are never decimals in the pilot.
- Every mutable row has `version integer NOT NULL DEFAULT 1`. Updates increment it and use `WHERE id = $1 AND version = $2`.
- `lower(email)` uniqueness is enforced with a unique index on `lower(email)`.
- No `ON DELETE CASCADE` from profiles to business history; use `ON DELETE RESTRICT` or `SET NULL` so audit and history stay.

### Relationship diagram

```mermaid
erDiagram
    PROFILES ||--o| VEHICLES : "driver linked to at most one"
    PROFILES ||--o{ ORDERS : creates
    PROFILES ||--o{ PLANS : creates
    PROFILES ||--o{ PLANS : confirms
    PROFILES ||--o{ INCIDENTS : reports
    PROFILES ||--o{ AUDIT_EVENTS : acts
    PLANS ||--o{ PLAN_STOPS : contains
    VEHICLES ||--o{ PLAN_STOPS : carries
    ORDERS ||--o{ PLAN_STOPS : placed_in
    ORDERS ||--o| PLAN_UNASSIGNED : "left_out"
    PLANS ||--o{ PLAN_UNASSIGNED : lists
    PLANS ||--o{ PLAN_VEHICLE_LOADS : snapshots
    VEHICLES ||--o{ PLAN_VEHICLE_LOADS : loaded
    VEHICLES ||--o{ INCIDENTS : has
    PLANS ||--o{ INCIDENTS : affected_by
    ORDERS ||--o{ AUDIT_EVENTS : referenced_by
```

`orders.assigned_plan_id` and `orders.assigned_vehicle_id` point to the active confirmed assignment only. Drafts hold proposed assignments in `plan_stops`.

### 1. `profiles`

A CAVA user. The Auth0 identity is linked by `auth0_sub`.

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | CAVA user ID |
| `auth0_sub` | `text` | NULL allowed, UNIQUE | Auth0 `sub` such as `google-oauth2|123...`; NULL until first verified sign-in |
| `email` | `text` | NOT NULL; length 3–320; unique index on `lower(email)` | Must match Auth0 email for first link |
| `full_name` | `text` | NOT NULL; length 1–120 | Display name; from admin, optionally updated from Auth0 on link |
| `role` | `user_role` enum | NOT NULL | `admin`, `coordinator`, `driver` |
| `phone` | `text` | NULL; length ≤ 20 | Optional; not shown to drivers |
| `is_active` | `boolean` | NOT NULL DEFAULT true | False blocks every request |
| `linked_at` | `timestamptz` | NULL | Set when `auth0_sub` is bound |
| `version` | `integer` | NOT NULL DEFAULT 1 | Optimistic lock for admin edits |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` | Updated by trigger |

Constraints:
- `CHECK (auth0_sub IS NULL OR auth0_sub ~ '^[a-zA-Z0-9_-]+\\|[A-Za-z0-9_-]+$')` (basic shape guard; Auth0 sub formats can vary, verify at build).
- `CHECK (char_length(trim(full_name)) BETWEEN 1 AND 120)`.
- At least one active admin is enforced in the service transaction for role change/disable; the database can also use a deferred constraint trigger. Keep both for safety.
- A `driver` may be linked to at most one vehicle via the partial unique index on `vehicles.driver_user_id`.

Indexes: `UNIQUE (lower(email))`, `UNIQUE (auth0_sub) WHERE auth0_sub IS NOT NULL`, `(role) WHERE is_active`.

Access (via API): admin reads all; any active user reads own profile via `/me`. Direct `anon`/`authenticated` Data API: no privileges.

### 2. `vehicles`

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `name` | `text` | NOT NULL; 1–80 chars; unique per workspace | "Van A" |
| `registration_no` | `text` | NULL; unique where not null; uppercase 1–24 chars | Optional |
| `capacity_kg` | `integer` | NOT NULL; `CHECK (capacity_kg BETWEEN 1 AND 100000)` | Usable capacity; the only capacity field |
| `status` | `vehicle_status` enum | NOT NULL DEFAULT `'available'` | `available`, `breakdown`, `inactive` |
| `driver_user_id` | `uuid` | NULL; REFERENCES `profiles(id)` ON DELETE SET NULL | At most one vehicle per driver via unique partial index |
| `version` | `integer` | NOT NULL DEFAULT 1 | Optimistic lock |
| `created_by` | `uuid` | NOT NULL; REFERENCES `profiles(id)` | |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` | |

Indexes: `UNIQUE (name)`; `UNIQUE (registration_no) WHERE registration_no IS NOT NULL`; `UNIQUE (driver_user_id) WHERE driver_user_id IS NOT NULL`; `(status)`.

Triggers and checks:
- `driver_user_id` must reference a profile with `role = 'driver'` (constraint trigger or service check plus trigger).
- Deactivating a vehicle clears `driver_user_id` in the same transaction.
- Generic API edits may set only `available` ↔ `inactive`. Setting `breakdown` is allowed only through the incident transaction. Reactivating a breakdown vehicle without resolving its incident is refused.
- Lowering `capacity_kg` below the sum of undelivered stops on the active confirmed plan is refused.
- Deactivating a vehicle with undelivered assignments on the active confirmed plan is refused; coordinator must re-plan first.

Access: admin/coordinator full via API; driver may read only the linked vehicle via driver endpoints. Direct Data API: none.

### 3. `orders`

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `order_code` | `text` | NOT NULL; UNIQUE; 1–24 chars, uppercase letters/digits/hyphen | `O1` |
| `service_date` | `date` | NOT NULL | Delivery day, Asia/Kolkata |
| `customer_name` | `text` | NOT NULL; 1–120 chars | PII; not logged |
| `address_text` | `text` | NOT NULL; 1–300 chars | PII; not logged |
| `lat`, `lng` | `double precision` | NOT NULL; lat −90..90, lng −180..180 | Must be finite |
| `weight_kg` | `integer` | NOT NULL; `CHECK (weight_kg BETWEEN 1 AND 50000)` | One unit |
| `window_start`, `window_end` | `time` | NULL; both-or-none; `window_end > window_start` | Recorded, not enforced (BR-017) |
| `status` | `order_status` enum | NOT NULL DEFAULT `'pending'` | `pending`, `assigned`, `delivered` |
| `assigned_vehicle_id` | `uuid` | NULL; REFERENCES `vehicles(id)` | Set only for `assigned`/`delivered` |
| `assigned_plan_id` | `uuid` | NULL; REFERENCES `plans(id)` | Active confirmed plan or the plan that delivered it |
| `delivered_at`, `delivered_by` | `timestamptz`, `uuid` | NULL; `delivered_by` REFERENCES `profiles(id)` | Required when delivered |
| `version` | `integer` | NOT NULL DEFAULT 1 | Optimistic lock |
| `created_by` | `uuid` | NOT NULL; REFERENCES `profiles(id)` | |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` | |

State checks:
- `status = 'pending'` ⇒ `assigned_vehicle_id IS NULL AND assigned_plan_id IS NULL AND delivered_at IS NULL`.
- `status = 'assigned'` ⇒ `assigned_vehicle_id IS NOT NULL AND assigned_plan_id IS NOT NULL AND delivered_at IS NULL`.
- `status = 'delivered'` ⇒ `assigned_vehicle_id IS NOT NULL AND assigned_plan_id IS NOT NULL AND delivered_at IS NOT NULL`.
- `CHECK ((window_start IS NULL) = (window_end IS NULL))`; `CHECK (window_start IS NULL OR window_end > window_start)`.

Indexes: `UNIQUE (order_code)`; `(service_date, status)`; `(assigned_vehicle_id)`; `(service_date, created_at DESC, id DESC)` for keyset pagination; `(assigned_plan_id)`.

Access: admin/coordinator full via API; driver receives only own-vehicle stop DTOs. Direct Data API: none.

### 4. `plans`

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `service_date` | `date` | NOT NULL | |
| `version_no` | `integer` | NOT NULL; ≥ 1 | Sequence per date; UNIQUE `(service_date, version_no)` |
| `status` | `plan_status` enum | NOT NULL DEFAULT `'draft'` | `draft`, `confirmed`, `superseded`, `abandoned` |
| `parent_plan_id` | `uuid` | NULL; REFERENCES `plans(id)` | The active plan this draft replaced, if any |
| `trigger_type` | `text` | NOT NULL; `CHECK IN ('initial','replan')` | |
| `algorithm` | `text` | NOT NULL DEFAULT `'ga_v1'` | |
| `seed` | `integer` | NOT NULL | Stored PRNG seed |
| `distance_basis` | `text` | NOT NULL; `IN ('haversine','graph')` | `haversine` in Phase 1; `graph` in Phase 2 |
| `graph_version` | `text` | NULL | e.g. `demo-grid-v1` when graph basis |
| `input_fingerprint` | `text` | NOT NULL | SHA-256 hex over input state; used for staleness |
| `draft_version` | `integer` | NOT NULL DEFAULT 1 | Increments on every draft move/edit; confirm/move require it |
| `served_count` | `integer` | NOT NULL; ≥ 0 | |
| `unassigned_count` | `integer` | NOT NULL; ≥ 0 | |
| `total_distance_m` | `integer` | NOT NULL; ≥ 0 | GA result distance |
| `baseline_distance_m` | `integer` | NULL | Greedy baseline |
| `baseline_served_count` | `integer` | NULL | |
| `fitness` | `bigint` | NULL | GA score |
| `stopped_by` | `text` | `IN ('generations','stall','time_budget')` | |
| `duration_ms` | `integer` | NULL | Planning time |
| `created_by` | `uuid` | NOT NULL; REFERENCES `profiles(id)` | |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` | |
| `confirmed_by`, `confirmed_at` | `uuid`, `timestamptz` | NULL | Both set on confirm |
| `superseded_at`, `abandoned_at` | `timestamptz` | NULL | Set on transition |

Indexes:
- `UNIQUE (service_date, version_no)`.
- `UNIQUE (service_date) WHERE status = 'draft'` — one open draft per day (BR-018).
- `UNIQUE (service_date) WHERE status = 'confirmed'` — one active plan per day (BR-011).
- `(service_date, status)`.

Transitions (service transaction only): `draft → confirmed`, `draft → abandoned`, `confirmed → superseded`. A plan row's identity fields never change after creation except status, confirmation and supersede fields. Input staleness means a draft whose `input_fingerprint` differs from the current computed fingerprint cannot be confirmed.

Fingerprint inputs: sorted `(order.id, version, status, service_date, weight_kg, lat, lng)` for undelivered orders on the date; sorted `(vehicle.id, version, capacity_kg, status, driver_user_id)` for eligible vehicles; active confirmed plan ID; graph version (if graph basis). The API recomputes it at every move and confirm. Exact serialization is in `packages/shared` and covered by tests.

Access: admin/coordinator full via API. Driver never reads plan rows directly. Direct Data API: none.

### 5. `plan_stops`

Proposed or confirmed stop sequence for one vehicle in one plan.

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `plan_id` | `uuid` | NOT NULL; REFERENCES `plans(id)` ON DELETE CASCADE | |
| `vehicle_id` | `uuid` | NOT NULL; REFERENCES `vehicles(id)` | |
| `order_id` | `uuid` | NOT NULL; REFERENCES `orders(id)` | |
| `stop_sequence` | `integer` | NOT NULL; ≥ 1 | 1-based order in the vehicle's trip |
| `leg_distance_m` | `integer` | NULL; ≥ 0 | From previous stop/depot to this stop; nullable for draft before compute |
| `leg_duration_s` | `integer` | NULL; ≥ 0 | Estimated |
| `stop_key` | `bigint` | GENERATED ALWAYS AS IDENTITY | Surrogate for stable updates |

Constraints:
- `PRIMARY KEY (plan_id, order_id)` — one order at most once per plan.
- `UNIQUE (plan_id, vehicle_id, stop_sequence) DEFERRABLE INITIALLY DEFERRED` — supports reorder within a transaction.
- No duplicate order across vehicles within one plan (PK covers it).
- A plan stop references an order only while that order is not delivered? A delivered order should not be added to a new draft; service enforces. Database cannot easily express cross-table; confirm transaction checks.
- Trigger `assert_plan_stop_rules`: on insert/update of a draft, `stop_sequence` and `vehicle_id` must belong to the plan. Capacity is checked via `plan_vehicle_loads`.

Access: through plan endpoints only. Direct Data API: none.

### 6. `plan_vehicle_loads`

Snapshot of load and route summary per vehicle in a plan.

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `plan_id` | `uuid` | NOT NULL; REFERENCES `plans(id)` ON DELETE CASCADE | |
| `vehicle_id` | `uuid` | NOT NULL; REFERENCES `vehicles(id)` | |
| `load_kg` | `integer` | NOT NULL; ≥ 0 | Sum of order weights |
| `capacity_kg_snapshot` | `integer` | NOT NULL; ≥ 1 | Capacity at suggestion/confirm time |
| `stop_count` | `integer` | NOT NULL; ≥ 0 | |
| `route_distance_m` | `integer` | NULL; ≥ 0 | |
| `route_duration_s` | `integer` | NULL; ≥ 0 | Estimated |

Constraints:
- `PRIMARY KEY (plan_id, vehicle_id)`.
- `CHECK (load_kg <= capacity_kg_snapshot)` — immediate, row-level capacity guard (BR-002).
- `load_kg` equals the sum of `orders.weight_kg` for that plan and vehicle, checked by deferred constraint trigger `check_plan_vehicle_load()` at COMMIT. The service also checks in SQL before writing. Three layers: GA repair, service check, DB check.

Access: through plan/dashboard endpoints. Direct Data API: none.

### 7. `plan_unassigned`

Orders deliberately not carried by a plan.

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `plan_id` | `uuid` | NOT NULL; REFERENCES `plans(id)` ON DELETE CASCADE | |
| `order_id` | `uuid` | NOT NULL; REFERENCES `orders(id)` | |
| `reason_code` | `unassigned_reason` enum | NOT NULL | `ORDER_TOO_HEAVY`, `NO_VEHICLE_AVAILABLE`, `ROUTE_UNREACHABLE`, `NOT_PLANNED_LIMIT` |
| `detail` | `text` | NOT NULL; ≤ 300 chars | Plain message with numbers where possible |

`PRIMARY KEY (plan_id, order_id)`. An order must appear in either `plan_stops` or `plan_unassigned`, never both, never neither for a draft/confirmed plan. Enforced by deferred constraint trigger on plan commit (or by service plus a consistency check query before confirm; prefer trigger). The same order cannot be unassigned and assigned in one plan.

Access: through plan endpoints. Direct Data API: none.

### 8. `incidents`

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `vehicle_id` | `uuid` | NOT NULL; REFERENCES `vehicles(id)` | |
| `plan_id` | `uuid` | NULL; REFERENCES `plans(id)` | Active confirmed plan at report time, if any |
| `type` | `text` | NOT NULL DEFAULT `'breakdown'`; `CHECK (type IN ('breakdown'))` | Only breakdown in pilot |
| `note` | `text` | NULL; ≤ 300 chars | Optional |
| `status` | `incident_status` enum | NOT NULL DEFAULT `'open'` | `open`, `resolved` |
| `reported_by` | `uuid` | NOT NULL; REFERENCES `profiles(id)` | |
| `reported_at` | `timestamptz` | NOT NULL DEFAULT `now()` | |
| `resolved_by`, `resolved_at` | `uuid`, `timestamptz` | NULL | Both set together |

Indexes: `UNIQUE (vehicle_id) WHERE status = 'open'`; `(status, reported_at DESC)`; `(plan_id)`. Check resolved fields both null or both set.

Access: admin/coordinator via API; driver can create one only for own linked vehicle and read own vehicle incidents (not required for UI). Direct Data API: none.

### 9. `audit_events`

| Column | Type | Constraints / default | Notes |
| --- | --- | --- | --- |
| `id` | `bigserial` | PK | |
| `actor_id` | `uuid` | NULL; REFERENCES `profiles(id)` ON DELETE SET NULL | Null for system events |
| `action` | `text` | NOT NULL | e.g. `plan.confirmed`, `vehicle.breakdown_reported`, `user.created`, `user.identity_linked` |
| `entity_type` | `text` | NOT NULL | `user`, `vehicle`, `order`, `plan`, `incident` |
| `entity_id` | `text` | NOT NULL | UUID as text, or plan/date composite key |
| `service_date` | `date` | NULL | For day filtering |
| `metadata` | `jsonb` | NOT NULL DEFAULT `'{}'` | No secrets; no full PII |
| `request_id` | `text` | NULL | Correlates with logs |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` | |

Indexes: `(created_at DESC, id DESC)`; `(entity_type, entity_id)`; `(service_date, created_at DESC)`; `(actor_id)`.
Access: insert via API service; select via admin API only. No update/delete grants or API. Direct Data API: none.

### 10. `planning_jobs`

Observability for inline planning runs. Not a queue.

| Column | Type | Constraints / default |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `service_date` | `date` | NOT NULL |
| `requested_by` | `uuid` | NOT NULL; REFERENCES `profiles(id)` |
| `status` | `text` | NOT NULL; `IN ('succeeded','failed','timed_out')` |
| `plan_id` | `uuid` | NULL; REFERENCES `plans(id)` ON DELETE SET NULL |
| `started_at`, `finished_at` | `timestamptz` | NOT NULL |
| `duration_ms` | `integer` | ≥ 0 |
| `error_code` | `text` | NULL |
| `detail` | `jsonb` | NOT NULL DEFAULT `'{}'`, no PII |

Index: `(service_date, started_at DESC)`. Rows older than 30 days may be pruned manually; not required for demo. If the process dies mid-run, no draft is committed; the row may remain `failed` via a startup sweep (`UPDATE planning_jobs SET status='failed', error_code='PROCESS_RESTARTED', finished_at=now() WHERE finished_at IS NULL`). Do not rely on this for correctness.

### Enums

```sql
CREATE TYPE user_role AS ENUM ('admin','coordinator','driver');
CREATE TYPE vehicle_status AS ENUM ('available','breakdown','inactive');
CREATE TYPE order_status AS ENUM ('pending','assigned','delivered');
CREATE TYPE plan_status AS ENUM ('draft','confirmed','superseded','abandoned');
CREATE TYPE incident_status AS ENUM ('open','resolved');
CREATE TYPE unassigned_reason AS ENUM ('ORDER_TOO_HEAVY','NO_VEHICLE_AVAILABLE','ROUTE_UNREACHABLE','NOT_PLANNED_LIMIT');
```

### Critical SQL fragments

```sql
-- One active confirmed plan and one open draft per service date
CREATE UNIQUE INDEX plans_one_confirmed_per_date
  ON plans (service_date) WHERE status = 'confirmed';
CREATE UNIQUE INDEX plans_one_draft_per_date
  ON plans (service_date) WHERE status = 'draft';

-- One vehicle per driver, one open incident per vehicle
CREATE UNIQUE INDEX vehicles_one_per_driver
  ON vehicles (driver_user_id) WHERE driver_user_id IS NOT NULL;
CREATE UNIQUE INDEX incidents_one_open_per_vehicle
  ON incidents (vehicle_id) WHERE status = 'open';

-- Capacity row guard
ALTER TABLE plan_vehicle_loads
  ADD CONSTRAINT plan_load_within_capacity
  CHECK (load_kg >= 0 AND load_kg <= capacity_kg_snapshot);

-- Auth0 subject is optional until first sign-in, unique once present
CREATE UNIQUE INDEX profiles_auth0_sub_unique
  ON profiles (auth0_sub) WHERE auth0_sub IS NOT NULL;
```

Deferred constraint trigger logic (pseudo-SQL):

```sql
CREATE CONSTRAINT TRIGGER trg_plan_loads_consistent
AFTER INSERT OR UPDATE ON plan_vehicle_loads
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_plan_vehicle_load();

-- check_plan_vehicle_load() raises an exception unless:
--   NEW.load_kg = COALESCE(SUM(o.weight_kg) for plan_stops of NEW.plan_id, NEW.vehicle_id), and
--   NEW.load_kg <= NEW.capacity_kg_snapshot.
-- The service always writes plan_vehicle_loads in the same transaction as its stops.
-- A similar deferred check ensures plan_stops and plan_unassigned partition all eligible orders.
```

Note: Postgres constraint triggers cannot be `DEFERRABLE` on `AFTER UPDATE OF`? They can be `CREATE CONSTRAINT TRIGGER ... AFTER INSERT OR UPDATE ... DEFERRABLE INITIALLY DEFERRED`. The exact migration must be tested against the target Postgres version.

### Row access policies for direct Data API

CAVA's API uses a **server-only database role** with table privileges through the pooled connection string. That role is not exposed to browsers. The Supabase Auth0 integration is configured, but application tables are **closed by default** to the Data API:

```sql
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
-- repeat for vehicles, orders, plans, plan_stops, plan_vehicle_loads,
-- plan_unassigned, incidents, audit_events, planning_jobs
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
-- No permissive policies are created for anon or authenticated.
-- auth0_sub is the stable Auth0 subject if a read policy is added later, e.g.:
--   USING (auth0_sub = auth.jwt() ->> 'sub')
```

If the browser ever calls Supabase Data API with an Auth0 ID token, Supabase maps it to the `authenticated` Postgres role only when the ID token has the literal `role: "authenticated"` claim added by the Auth0 Action (R8). Because no table privileges are granted, that request is still denied. This is intentional defence in depth.

| Table | Admin (API) | Coordinator (API) | Driver (API) | Direct `anon` / `authenticated` |
| --- | --- | --- | --- | --- |
| `profiles` | Read all; create/update via admin endpoints | Read own `/me` | Read own `/me` | Denied |
| `vehicles` | Read/write; link driver via admin | Read/create/edit/status available–inactive | Own linked vehicle only (driver DTO) | Denied |
| `orders` | Read/write pending; deliver any | Read/create/edit/delete pending; deliver any | Own assigned stops only; mark delivered | Denied |
| `plans`, `plan_stops`, `plan_vehicle_loads`, `plan_unassigned` | Read/suggest/move/confirm/discard | Same | No direct rows; own stops via `/driver/stops` | Denied |
| `incidents` | Read/report/repair | Read/report/repair | Report own vehicle; no list endpoint | Denied |
| `audit_events` | Read via audit endpoint | No | No | Denied; append-only |
| `planning_jobs` | No direct UI | No direct UI | No | Denied; operator reads via SQL/metrics |

### Data volume estimate (target, not measured)

For 40 orders and 8 vehicles: `plan_stops` ≤ 40 rows per plan; `plan_vehicle_loads` ≤ 8; `plan_unassigned` ≤ 40. At 10 plans/day and 250 working days, under 150k plan rows/year. Audit and JSON metadata dominate. Target database size remains well under 100 MB (NFR-021). Seed data is a few dozen rows.

## Decisions

| ID | Decision |
| --- | --- |
| D-42 | `profiles.auth0_sub` is the only identity link; Supabase `auth.users` is not referenced. |
| D-43 | Drafts and active assignments are separated: orders hold only active assignment; drafts use `plan_stops`. |
| D-44 | Capacity is enforced by GA repair, service check and DB row/deferred checks. |
| D-45 | Application tables have RLS enabled and privileges revoked from `anon` and `authenticated`. |

## Assumptions

| ID | Assumption |
| --- | --- |
| A-42 | Auth0 `email_verified` is available in the access token claim added by the Action. |
| A-43 | Constraint triggers behave as expected on the chosen Supabase Postgres version; verify with migration tests. |
| A-44 | One service date's inputs fit in a SHA-256 fingerprint computed in the API. |

## Open questions

| ID | Question | Default |
| --- | --- | --- |
| OQ-49 | Should draft updates keep a full revision history table? | No; audit rows and superseded plans are enough for pilot. |
| OQ-50 | Should delivered orders be archived after a period? | Not in pilot. |
| OQ-51 | Is `citext` available and preferred over a lower(email) index? | Use lower(email) index; fewer extensions. |

## Done checklist

- [x] Every table has fields, types, constraints, indexes and access.
- [x] Auth0 linking fields exist and do not reference Supabase Auth users.
- [x] Capacity has database-level enforcement in addition to service rules.
- [x] One draft and one confirmed plan per day are enforced by indexes.
- [x] Direct browser table access is denied even though Auth0–Supabase is enabled.
- [x] Seed data model and demo mapping are consistent with Document 28.
