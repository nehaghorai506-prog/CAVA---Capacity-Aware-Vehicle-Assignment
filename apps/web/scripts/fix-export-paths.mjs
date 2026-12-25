// Next.js 16 static export on Windows writes segment payloads as nested folders
// (login/__next.login/__PAGE__.txt) while the client requests dotted names
// (login/__next.login.__PAGE__.txt). See vercel/next.js#85374. Linux builds (Vercel) are unaffected,
// so this copies each nested file to its dotted name and is a no-op when nothing is nested.
import { copyFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const OUT = "out";
let fixed = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const parts = relative(OUT, p).split(sep);
    const i = parts.findIndex((s) => s.startsWith("__next."));
    if (i < 0 || i === parts.length - 1) continue;
    const target = join(OUT, ...parts.slice(0, i), parts.slice(i).join("."));
    if (!existsSync(target)) { copyFileSync(p, target); fixed++; }
  }
}
if (existsSync(OUT)) walk(OUT);
console.log(fixed ? `export paths: ${fixed} segment payloads copied to dotted names` : "export paths: nothing to fix");
