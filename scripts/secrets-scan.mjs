// Fails if tracked-looking files contain secret-shaped values, or if built output has test/secret strings.
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PATTERNS = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, "Supabase secret key"],
  [/postgres(?:ql)?:\/\/[^:\s/]+:(?!<|cava_local_only)[^@\s]{3,}@/, "database URL with password"],
  [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, "JWT-shaped token"],
  [/AUTH0_(?:CLIENT_)?SECRET\s*=\s*\S+/, "Auth0 secret"],
  [/UPSTASH_REDIS_REST_TOKEN|QSTASH_(?:TOKEN|CURRENT_SIGNING_KEY)/, "Upstash/QStash credential name"],
];
const files = execSync("git ls-files --cached --others --exclude-standard", { encoding: "utf8" }).split("\n").filter(Boolean)
  .filter((f) => !/^(docs\/|pnpm-lock\.yaml|scripts\/secrets-scan\.mjs)/.test(f) && existsSync(f) && statSync(f).isFile());
const bad = [];
for (const f of files) {
  let t; try { t = readFileSync(f, "utf8"); } catch { continue; }
  for (const [re, label] of PATTERNS) if (re.test(t)) bad.push(`${f}: ${label}`);
}
const out = "apps/web/out";
if (existsSync(out)) {
  (function walk(d) {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.(js|html|json|css|txt)$/.test(n)) continue;
      const t = readFileSync(p, "utf8");
      for (const needle of ["cava.test.token", "sb_secret", "AUTH0_SECRET", "service_role", "supabase.co"]) if (t.includes(needle)) bad.push(`${p}: contains "${needle}"`);
    }
  })(out);
}
if (bad.length) { console.error("Secrets scan FAILED:\n" + bad.join("\n")); process.exit(1); }
console.log(`Secrets scan passed (${files.length} files, built output ${existsSync(out) ? "checked" : "absent"}).`);
