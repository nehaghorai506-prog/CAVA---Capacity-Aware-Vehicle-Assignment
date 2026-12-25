// Seeds the hosted database named in .env.hosted. Usage: node dev/seed-hosted.mjs <date> <region> [--reset]
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
const url = /^DATABASE_URL=(.*)$/m.exec(readFileSync(".env.hosted", "utf8"))[1].trim();
const [date, region, reset] = process.argv.slice(2);
const args = ["tsx", "../../scripts/seed-demo.ts", "--date", date, "--region", region, "--allow-remote",
  "--admin-email", "sambit.official2006@gmail.com", "--coordinator-email", "cdevargho@gmail.com", "--extra-coordinator-email", "devarghochakraborty7@gmail.com",
  "--driver-a-email", "cdevargho+driver1@gmail.com", "--driver-b-email", "cdevargho+driver2@gmail.com", "--driver-c-email", "cdevargho+driver3@gmail.com"];
if (reset === "--reset") args.push("--reset-demo-date");
const r = spawnSync("npx", args, { stdio: "inherit", shell: true, env: { ...process.env, SEED_DATABASE_URL: url } });
process.exit(r.status ?? 1);
