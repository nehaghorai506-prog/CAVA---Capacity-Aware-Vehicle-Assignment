// Fails if the web source contains a colour outside the documented monochrome palette.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ALLOWED = new Set(["000000", "08090a", "141719", "1e2325", "2c3335", "9ea7a6", "d5dad9", "ffffff", "050607", "000", "fff"]);
const HUES = /\b(?:bg|text|border|fill|stroke|ring|from|via|to|outline|shadow|accent|decoration|divide)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|stone|neutral)-\d{2,3}\b/;
const root = process.argv[2] ?? "apps/web/src";
const bad = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!/\.(tsx?|css)$/.test(f)) continue;
    readFileSync(p, "utf8").split("\n").forEach((line, i) => {
      for (const m of line.matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) if (!ALLOWED.has(m[1].slice(0, 6).toLowerCase()) && !ALLOWED.has(m[1].toLowerCase())) bad.push(`${p}:${i + 1} ${m[0]}`);
      for (const m of line.matchAll(/0x([0-9a-fA-F]{6})\b/g)) if (!ALLOWED.has(m[1].toLowerCase())) bad.push(`${p}:${i + 1} 0x${m[1]}`);
      for (const m of line.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/g)) if (!(m[1] === m[2] && m[2] === m[3])) bad.push(`${p}:${i + 1} ${m[0]})`);
      const h = line.match(HUES);
      if (h) bad.push(`${p}:${i + 1} ${h[0]}`);
    });
  }
})(root);
if (bad.length) { console.error("Hue scan FAILED:\n" + bad.join("\n")); process.exit(1); }
console.log(`Hue scan passed: no colour outside the monochrome palette in ${root}`);
