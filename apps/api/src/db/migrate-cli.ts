import "dotenv/config";
import { resolve } from "node:path";
import { createPool } from "./pool";
import { migrate } from "./migrate";

const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const db = createPool(url);
const applied = await migrate(db, resolve(process.cwd(), "../../supabase/migrations"));
console.log(applied.length ? `applied: ${applied.join(", ")}` : "up to date");
await db.end();