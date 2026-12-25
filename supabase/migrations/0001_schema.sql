-- CAVA schema (docs/14-data-model.md). Idempotent per database via schema_migrations runner.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role AS ENUM ('admin','coordinator','driver');
CREATE TYPE vehicle_status AS ENUM ('available','breakdown','inactive');
CREATE TYPE order_status AS ENUM ('pending','assigned','delivered');
CREATE TYPE plan_status AS ENUM ('draft','confirmed','superseded','abandoned');
CREATE TYPE incident_status AS ENUM ('open','resolved');
CREATE TYPE unassigned_reason AS ENUM ('ORDER_TOO_HEAVY','NO_VEHICLE_AVAILABLE','ROUTE_UNREACHABLE','NOT_PLANNED_LIMIT');

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TABLE profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth0_sub text,
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 320),
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 120),
  role user_role NOT NULL,
  phone text CHECK (phone IS NULL OR char_length(phone) <= 20),
  is_active boolean NOT NULL DEFAULT true,
  linked_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_sub_shape CHECK (auth0_sub IS NULL OR auth0_sub ~ '^[a-zA-Z0-9_-]+\|[A-Za-z0-9_.-]+$')
);
CREATE UNIQUE INDEX profiles_email_lower_unique ON profiles (lower(email));
CREATE UNIQUE INDEX profiles_auth0_sub_unique ON profiles (auth0_sub) WHERE auth0_sub IS NOT NULL;
CREATE INDEX profiles_role_active ON profiles (role) WHERE is_active;
CREATE TRIGGER profiles_updated BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  registration_no text CHECK (registration_no IS NULL OR (char_length(registration_no) BETWEEN 1 AND 24 AND registration_no = upper(registration_no))),
  capacity_kg integer NOT NULL CHECK (capacity_kg BETWEEN 1 AND 100000),
  status vehicle_status NOT NULL DEFAULT 'available',
  driver_user_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX vehicles_name_unique ON vehicles (name);
CREATE UNIQUE INDEX vehicles_registration_unique ON vehicles (registration_no) WHERE registration_no IS NOT NULL;
CREATE UNIQUE INDEX vehicles_one_per_driver ON vehicles (driver_user_id) WHERE driver_user_id IS NOT NULL;
CREATE INDEX vehicles_status ON vehicles (status);
CREATE TRIGGER vehicles_updated BEFORE UPDATE ON vehicles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE FUNCTION vehicles_driver_must_be_driver() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.driver_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM profiles WHERE id = NEW.driver_user_id AND role = 'driver') THEN
    RAISE EXCEPTION 'DRIVER_ROLE_REQUIRED' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'inactive' THEN NEW.driver_user_id = NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER vehicles_driver_check BEFORE INSERT OR UPDATE ON vehicles FOR EACH ROW EXECUTE FUNCTION vehicles_driver_must_be_driver();

CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_date date NOT NULL,
  version_no integer NOT NULL CHECK (version_no >= 1),
  status plan_status NOT NULL DEFAULT 'draft',
  parent_plan_id uuid REFERENCES plans(id),
  trigger_type text NOT NULL CHECK (trigger_type IN ('initial','replan')),
  algorithm text NOT NULL DEFAULT 'ga_v1',
  seed integer NOT NULL,
  distance_basis text NOT NULL CHECK (distance_basis IN ('haversine','graph')),
  graph_version text,
  input_fingerprint text NOT NULL,
  draft_version integer NOT NULL DEFAULT 1,
  served_count integer NOT NULL CHECK (served_count >= 0),
  unassigned_count integer NOT NULL CHECK (unassigned_count >= 0),
  total_distance_m integer NOT NULL CHECK (total_distance_m >= 0),
  baseline_distance_m integer,
  baseline_served_count integer,
  baseline_vehicles_used integer,
  vehicles_used integer,
  fitness bigint,
  stopped_by text CHECK (stopped_by IN ('generations','stall','time_budget')),
  duration_ms integer,
  created_by uuid NOT NULL REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by uuid REFERENCES profiles(id),
  confirmed_at timestamptz,
  superseded_at timestamptz,
  abandoned_at timestamptz,
  UNIQUE (service_date, version_no),
  CONSTRAINT plans_confirm_fields CHECK ((confirmed_by IS NULL) = (confirmed_at IS NULL))
);
CREATE UNIQUE INDEX plans_one_confirmed_per_date ON plans (service_date) WHERE status = 'confirmed';
CREATE UNIQUE INDEX plans_one_draft_per_date ON plans (service_date) WHERE status = 'draft';
CREATE INDEX plans_date_status ON plans (service_date, status);

CREATE FUNCTION plans_transition_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> NEW.status AND NOT (
       (OLD.status = 'draft' AND NEW.status IN ('confirmed','abandoned'))
    OR (OLD.status = 'confirmed' AND NEW.status = 'superseded')) THEN
    RAISE EXCEPTION 'PLAN_INVALID_TRANSITION % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  IF NEW.service_date <> OLD.service_date OR NEW.seed <> OLD.seed OR NEW.version_no <> OLD.version_no THEN
    RAISE EXCEPTION 'PLAN_IDENTITY_IMMUTABLE' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER plans_transition BEFORE UPDATE ON plans FOR EACH ROW EXECUTE FUNCTION plans_transition_guard();

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text NOT NULL CHECK (order_code ~ '^[A-Z0-9-]{1,24}$'),
  service_date date NOT NULL,
  customer_name text NOT NULL CHECK (char_length(customer_name) BETWEEN 1 AND 120),
  address_text text NOT NULL CHECK (char_length(address_text) BETWEEN 1 AND 300),
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  weight_kg integer NOT NULL CHECK (weight_kg BETWEEN 1 AND 50000),
  window_start time,
  window_end time,
  status order_status NOT NULL DEFAULT 'pending',
  assigned_vehicle_id uuid REFERENCES vehicles(id),
  assigned_plan_id uuid REFERENCES plans(id),
  delivered_at timestamptz,
  delivered_by uuid REFERENCES profiles(id),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_code_unique UNIQUE (order_code),
  CONSTRAINT orders_window_pair CHECK ((window_start IS NULL) = (window_end IS NULL)),
  CONSTRAINT orders_window_order CHECK (window_start IS NULL OR window_end > window_start),
  CONSTRAINT orders_pending_state CHECK (status <> 'pending' OR (assigned_vehicle_id IS NULL AND assigned_plan_id IS NULL AND delivered_at IS NULL)),
  CONSTRAINT orders_assigned_state CHECK (status <> 'assigned' OR (assigned_vehicle_id IS NOT NULL AND assigned_plan_id IS NOT NULL AND delivered_at IS NULL)),
  CONSTRAINT orders_delivered_state CHECK (status <> 'delivered' OR (assigned_vehicle_id IS NOT NULL AND assigned_plan_id IS NOT NULL AND delivered_at IS NOT NULL))
);
CREATE INDEX orders_date_status ON orders (service_date, status);
CREATE INDEX orders_vehicle ON orders (assigned_vehicle_id);
CREATE INDEX orders_keyset ON orders (service_date, created_at DESC, id DESC);
CREATE INDEX orders_plan ON orders (assigned_plan_id);
CREATE TRIGGER orders_updated BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Only pending orders may change business fields (BR pending-only edits).
CREATE FUNCTION orders_pending_only_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'pending' AND (
       NEW.order_code <> OLD.order_code OR NEW.weight_kg <> OLD.weight_kg OR NEW.lat <> OLD.lat OR NEW.lng <> OLD.lng
    OR NEW.service_date <> OLD.service_date OR NEW.customer_name <> OLD.customer_name OR NEW.address_text <> OLD.address_text) THEN
    RAISE EXCEPTION 'ORDER_NOT_PENDING' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_pending_edit BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION orders_pending_only_edit();

CREATE TABLE plan_stops (
  plan_id uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  order_id uuid NOT NULL REFERENCES orders(id),
  stop_sequence integer NOT NULL CHECK (stop_sequence >= 1),
  leg_distance_m integer CHECK (leg_distance_m IS NULL OR leg_distance_m >= 0),
  leg_duration_s integer CHECK (leg_duration_s IS NULL OR leg_duration_s >= 0),
  stop_key bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (plan_id, order_id),
  CONSTRAINT plan_stops_seq_unique UNIQUE (plan_id, vehicle_id, stop_sequence) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX plan_stops_vehicle ON plan_stops (vehicle_id);

CREATE TABLE plan_vehicle_loads (
  plan_id uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  load_kg integer NOT NULL CHECK (load_kg >= 0),
  capacity_kg_snapshot integer NOT NULL CHECK (capacity_kg_snapshot >= 1),
  stop_count integer NOT NULL CHECK (stop_count >= 0),
  route_distance_m integer CHECK (route_distance_m IS NULL OR route_distance_m >= 0),
  route_duration_s integer CHECK (route_duration_s IS NULL OR route_duration_s >= 0),
  PRIMARY KEY (plan_id, vehicle_id),
  CONSTRAINT plan_load_within_capacity CHECK (load_kg <= capacity_kg_snapshot)
);

CREATE TABLE plan_unassigned (
  plan_id uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES orders(id),
  reason_code unassigned_reason NOT NULL,
  detail text NOT NULL CHECK (char_length(detail) <= 300),
  PRIMARY KEY (plan_id, order_id)
);

-- Deferred guard: stored load equals sum of stop weights; an order is never both stopped and unassigned.
CREATE FUNCTION check_plan_vehicle_load() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s integer; n integer;
BEGIN
  SELECT COALESCE(SUM(o.weight_kg),0), COUNT(*) INTO s, n
    FROM plan_stops ps JOIN orders o ON o.id = ps.order_id
   WHERE ps.plan_id = NEW.plan_id AND ps.vehicle_id = NEW.vehicle_id;
  IF NEW.load_kg <> s OR NEW.stop_count <> n THEN
    RAISE EXCEPTION 'PLAN_LOAD_MISMATCH stored=% actual=%', NEW.load_kg, s USING ERRCODE = '23514';
  END IF;
  IF s > NEW.capacity_kg_snapshot THEN
    RAISE EXCEPTION 'CAPACITY_EXCEEDED load=% cap=%', s, NEW.capacity_kg_snapshot USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_plan_loads_consistent AFTER INSERT OR UPDATE ON plan_vehicle_loads
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_plan_vehicle_load();

-- Stops must have a load row (so no stop can bypass the capacity guard).
CREATE FUNCTION check_stop_has_load() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM plan_vehicle_loads l WHERE l.plan_id = NEW.plan_id AND l.vehicle_id = NEW.vehicle_id) THEN
    RAISE EXCEPTION 'STOP_WITHOUT_LOAD_ROW' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM plan_unassigned u WHERE u.plan_id = NEW.plan_id AND u.order_id = NEW.order_id) THEN
    RAISE EXCEPTION 'ORDER_BOTH_ASSIGNED_AND_UNASSIGNED' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_stop_has_load AFTER INSERT OR UPDATE ON plan_stops
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_stop_has_load();

CREATE TABLE incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES vehicles(id),
  plan_id uuid REFERENCES plans(id),
  type text NOT NULL DEFAULT 'breakdown' CHECK (type IN ('breakdown')),
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  status incident_status NOT NULL DEFAULT 'open',
  reported_by uuid NOT NULL REFERENCES profiles(id),
  reported_at timestamptz NOT NULL DEFAULT now(),
  resolved_by uuid REFERENCES profiles(id),
  resolved_at timestamptz,
  CONSTRAINT incidents_resolved_pair CHECK ((resolved_by IS NULL) = (resolved_at IS NULL))
);
CREATE UNIQUE INDEX incidents_one_open_per_vehicle ON incidents (vehicle_id) WHERE status = 'open';
CREATE INDEX incidents_status ON incidents (status, reported_at DESC);
CREATE INDEX incidents_plan ON incidents (plan_id);

CREATE TABLE audit_events (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  service_date date,
  metadata jsonb NOT NULL DEFAULT '{}',
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_created ON audit_events (created_at DESC, id DESC);
CREATE INDEX audit_entity ON audit_events (entity_type, entity_id);
CREATE INDEX audit_date ON audit_events (service_date, created_at DESC);
CREATE INDEX audit_actor ON audit_events (actor_id);

CREATE FUNCTION audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'AUDIT_APPEND_ONLY' USING ERRCODE = '23514'; END $$;
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION audit_append_only();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_events FOR EACH STATEMENT EXECUTE FUNCTION audit_append_only();

CREATE TABLE planning_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_date date NOT NULL,
  requested_by uuid NOT NULL REFERENCES profiles(id),
  status text NOT NULL CHECK (status IN ('succeeded','failed','timed_out')),
  plan_id uuid REFERENCES plans(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL,
  duration_ms integer CHECK (duration_ms >= 0),
  error_code text,
  detail jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX planning_jobs_date ON planning_jobs (service_date, started_at DESC);

-- Last-active-admin guard.
CREATE FUNCTION guard_last_admin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.role = 'admin' AND OLD.is_active) AND (NEW.role <> 'admin' OR NOT NEW.is_active) THEN
    IF NOT EXISTS (SELECT 1 FROM profiles WHERE role = 'admin' AND is_active AND id <> OLD.id) THEN
      RAISE EXCEPTION 'LAST_ADMIN' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER profiles_last_admin BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION guard_last_admin();

-- RLS on, no privileges for browser roles (D-45). Roles exist on Supabase; created NOLOGIN locally.
DO $$
DECLARE t text; r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', r); END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['profiles','vehicles','orders','plans','plan_stops','plan_vehicle_loads','plan_unassigned','incidents','audit_events','planning_jobs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
  REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
  REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
END $$;