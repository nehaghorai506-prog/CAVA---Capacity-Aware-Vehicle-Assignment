// Runs the API against the hosted Supabase and Redis described in apps/api/.env.hosted (git-ignored).
import { spawn } from "node:child_process";
process.env.DOTENV_CONFIG_PATH = ".env.hosted";
spawn("npx", ["tsx", "src/server.ts"], { stdio: "inherit", shell: true, env: process.env }).on("exit", (c) => process.exit(c ?? 0));
