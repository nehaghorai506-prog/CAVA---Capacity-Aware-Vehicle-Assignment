import { resolve } from "node:path";
import { createPool } from "../apps/api/src/db/pool";
import { migrate } from "../apps/api/src/db/migrate";
import { DEMO_EMAILS, seedDemo } from "../apps/api/src/seed/demo";

export const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export default async function globalSetup() {
  const admin = createPool("postgresql://cava:cava_local_only@localhost:54329/postgres");
  await admin.query("DROP DATABASE IF EXISTS cava_e2e WITH (FORCE)");
  await admin.query("CREATE DATABASE cava_e2e");
  await admin.end();
  const db = createPool("postgresql://cava:cava_local_only@localhost:54329/cava_e2e");
  await migrate(db, resolve(import.meta.dirname, "../supabase/migrations"));
  await seedDemo(db, { date: todayIST(), ...DEMO_EMAILS, region: (process.env.E2E_REGION as "kolkata" | "navi-mumbai" | "demo-grid" | undefined) ?? "demo-grid" });
  await db.end();
}
