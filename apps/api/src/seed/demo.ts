import type { Db } from "../db/pool";
import { withTx } from "../db/pool";

export type DemoRegion = "demo-grid" | "navi-mumbai" | "kolkata";

export interface SeedOptions {
  date: string;
  adminEmail: string; coordinatorEmail: string; driverAEmail: string; driverBEmail: string; driverCEmail: string;
  /** Additional coordinators (for example a second Google account). They get no vehicle. */
  extraCoordinatorEmails?: string[];
  /** Which city the six demo orders and three vehicles belong to. Default: the simulated grid. */
  region?: DemoRegion;
  reset?: boolean;
}

export const DEMO_EMAILS = {
  adminEmail: "cava.admin@example.com", coordinatorEmail: "cava.coordinator@example.com",
  driverAEmail: "cava.driver.a@example.com", driverBEmail: "cava.driver.b@example.com", driverCEmail: "cava.driver.c@example.com",
};

type Row = readonly [code: string, customer: string, address: string, lat: number, lng: number, kg: number, from: string | null, to: string | null];

/** Weights and windows are identical in every region, so the capacity story (docs/28) is the same everywhere. Customers are fictional. */
const ORDERS: Record<DemoRegion, readonly Row[]> = {
  "demo-grid": [
    ["O1", "Sharma Stores", "12 Market Road, Demo Nagar", 19.01, 73.02, 180, "09:00", "11:00"],
    ["O2", "Mehta Mart", "221 Lake Road, Demo Nagar", 19.02, 73.06, 220, null, null],
    ["O3", "Iyer Hardware", "8 Station Lane, Demo Nagar", 19.06, 73.07, 90, null, null],
    ["O4", "Khan Pharmacy", "44 Park Street, Demo Nagar", 19.07, 73.03, 150, "12:00", "14:00"],
    ["O5", "Nair Books", "5 School Road, Demo Nagar", 19.05, 73.01, 120, null, null],
    ["O6", "Das Electricals", "19 Temple Street, Demo Nagar", 19.03, 73.05, 60, null, null],
  ],
  "navi-mumbai": [
    ["O1", "Sharma Stores", "Sector 17, Vashi, Navi Mumbai", 19.01, 73.02, 180, "09:00", "11:00"],
    ["O2", "Mehta Mart", "Sector 10, Kharghar, Navi Mumbai", 19.02, 73.06, 220, null, null],
    ["O3", "Iyer Hardware", "Kalamboli Node, Navi Mumbai", 19.06, 73.07, 90, null, null],
    ["O4", "Khan Pharmacy", "Sanpada, Navi Mumbai", 19.07, 73.03, 150, "12:00", "14:00"],
    ["O5", "Nair Books", "Nerul West, Navi Mumbai", 19.05, 73.01, 120, null, null],
    ["O6", "Das Electricals", "CBD Belapur, Navi Mumbai", 19.03, 73.05, 60, null, null],
  ],
  kolkata: [
    ["O1", "Sharma Stores", "Bentinck Street, BBD Bagh, Kolkata 700001", 22.5675, 88.3515, 180, "09:00", "11:00"],
    ["O2", "Mehta Mart", "Rashbehari Avenue, Gariahat, Kolkata 700019", 22.5180, 88.3655, 220, null, null],
    ["O3", "Iyer Hardware", "Park Street, Kolkata 700016", 22.5530, 88.3580, 90, null, null],
    ["O4", "Khan Pharmacy", "College Street, Boipara, Kolkata 700073", 22.5760, 88.3630, 150, "12:00", "14:00"],
    ["O5", "Nair Books", "Sarat Bose Road, Bhowanipore, Kolkata 700020", 22.5300, 88.3530, 120, null, null],
    ["O6", "Das Electricals", "Mahatma Gandhi Road, Sealdah, Kolkata 700009", 22.5710, 88.3690, 60, null, null],
  ],
};
/** Registration prefixes are fictional demo plates for the region. */
const PLATE: Record<DemoRegion, string> = { "demo-grid": "MH-DEMO", "navi-mumbai": "MH-DEMO", kolkata: "WB-DEMO" };
const DEMO_VEHICLES = ["Van A", "Van B", "Auto C"];
const CODES = ORDERS["demo-grid"].map((o) => o[0]);

/** Creates/updates demo profiles, vehicles and orders. Never writes auth0_sub, never creates Auth0 users. */
export async function seedDemo(db: Db, o: SeedOptions): Promise<Record<string, string>> {
  const region = o.region ?? "demo-grid";
  return withTx(db, async (tx) => {
    if (o.reset) {
      const foreign = await tx.query(`SELECT order_code FROM orders WHERE service_date = $1 AND order_code <> ALL($2)`, [o.date, CODES]);
      if (foreign.rowCount) throw new Error(`Refusing to reset ${o.date}: it has non-demo orders (${foreign.rows.map((r) => r.order_code).join(", ")}).`);
      await tx.query(`DELETE FROM plan_stops WHERE plan_id IN (SELECT id FROM plans WHERE service_date = $1)`, [o.date]);
      await tx.query(`DELETE FROM plan_unassigned WHERE plan_id IN (SELECT id FROM plans WHERE service_date = $1)`, [o.date]);
      await tx.query(`UPDATE incidents SET plan_id = NULL WHERE plan_id IN (SELECT id FROM plans WHERE service_date = $1)`, [o.date]);
      await tx.query(`DELETE FROM orders WHERE service_date = $1 AND order_code = ANY($2)`, [o.date, CODES]);
      await tx.query(`DELETE FROM incidents WHERE vehicle_id IN (SELECT id FROM vehicles WHERE name = ANY($1))`, [DEMO_VEHICLES]);
      await tx.query(`DELETE FROM planning_jobs WHERE service_date = $1`, [o.date]);
      await tx.query(`DELETE FROM plans WHERE service_date = $1`, [o.date]);
      await tx.query(`UPDATE vehicles SET status = 'available' WHERE name = ANY($1)`, [DEMO_VEHICLES]);
    }
    const upsertProfile = async (email: string, name: string, role: string) => {
      const r = await tx.query<{ id: string }>(
        `INSERT INTO profiles (email, full_name, role) VALUES ($1,$2,$3::user_role)
         ON CONFLICT (lower(email)) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`, [email, name, role]);
      return r.rows[0]!.id;
    };
    const admin = await upsertProfile(o.adminEmail, "Demo Admin", "admin");
    await upsertProfile(o.coordinatorEmail, "Asha Rao", "coordinator");
    for (const [i, email] of (o.extraCoordinatorEmails ?? []).entries()) await upsertProfile(email, `Coordinator ${i + 2}`, "coordinator");
    const dA = await upsertProfile(o.driverAEmail, "Ravi Kumar", "driver");
    const dB = await upsertProfile(o.driverBEmail, "Meera Nair", "driver");
    const dC = await upsertProfile(o.driverCEmail, "Arjun Das", "driver");
    const vehicle = async (name: string, n: number, cap: number, driver: string) => {
      const r = await tx.query<{ id: string }>(
        `INSERT INTO vehicles (name, registration_no, capacity_kg, driver_user_id, created_by) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (name) DO UPDATE SET capacity_kg = EXCLUDED.capacity_kg, registration_no = EXCLUDED.registration_no RETURNING id`,
        [name, `${PLATE[region]}-0${n}`, cap, driver, admin]);
      return r.rows[0]!.id;
    };
    const vA = await vehicle("Van A", 1, 500, dA);
    const vB = await vehicle("Van B", 2, 300, dB);
    const vC = await vehicle("Auto C", 3, 200, dC);
    const clash = await tx.query(`SELECT order_code FROM orders WHERE order_code = ANY($1) AND service_date <> $2`, [CODES, o.date]);
    if (clash.rowCount) throw new Error(`Demo order codes already exist on another date. Reset that date first.`);
    for (const [code, cust, addr, lat, lng, w, ws, we] of ORDERS[region])
      await tx.query(
        `INSERT INTO orders (order_code, service_date, customer_name, address_text, lat, lng, weight_kg, window_start, window_end, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (order_code) DO NOTHING`, [code, o.date, cust, addr, lat, lng, w, ws, we, admin]);
    return { admin, vanA: vA, vanB: vB, autoC: vC };
  });
}
