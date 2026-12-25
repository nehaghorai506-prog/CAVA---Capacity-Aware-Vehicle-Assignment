import { DEMO_EMAILS, seedDemo } from "../apps/api/src/seed/demo";
import { createPool } from "../apps/api/src/db/pool";

const args = new Map<string, string>();
const argv = process.argv.slice(2).filter((a) => a !== "--");
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (!a.startsWith("--")) continue;
  const [k, v] = a.slice(2).split("=");
  args.set(k!, v ?? (argv[i + 1] && !argv[i + 1]!.startsWith("--") ? argv[++i]! : "true"));
}
const date = args.get("date");
if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { console.error("Usage: pnpm seed:demo -- --date YYYY-MM-DD [--region demo-grid|navi-mumbai|kolkata] [--reset-demo-date] [--database-url ...] [--allow-remote]"); process.exit(2); }
const url = args.get("database-url") ?? process.env.SEED_DATABASE_URL ?? "postgresql://cava:cava_local_only@localhost:54329/cava";
const remote = !/@(localhost|127\.0\.0\.1)[:/]/.test(url);
if (remote && !args.has("allow-remote")) { console.error("Refusing to seed a non-local database without --allow-remote."); process.exit(2); }
const db = createPool(url);
const ids = await seedDemo(db, {
  date,
  adminEmail: args.get("admin-email") ?? DEMO_EMAILS.adminEmail,
  coordinatorEmail: args.get("coordinator-email") ?? DEMO_EMAILS.coordinatorEmail,
  driverAEmail: args.get("driver-a-email") ?? DEMO_EMAILS.driverAEmail,
  driverBEmail: args.get("driver-b-email") ?? DEMO_EMAILS.driverBEmail,
  driverCEmail: args.get("driver-c-email") ?? DEMO_EMAILS.driverCEmail,
  extraCoordinatorEmails: (args.get("extra-coordinator-email") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  region: (args.get("region") ?? "demo-grid") as "demo-grid" | "navi-mumbai" | "kolkata",
  reset: args.has("reset-demo-date"),
});
console.log("seeded", date, ids);
await db.end();