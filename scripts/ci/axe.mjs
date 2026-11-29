// axe-core on every built page at 1440x900 and 390x844 (issue #380).
// Fails on serious or critical violations; prints moderate and minor ones as warnings.
// Needs _site/ (npm run build:site) and Chromium (CHROMIUM_PATH, or the Playwright chromium).
import { createRequire } from "node:module";
import http from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { splitViolations } from "./axe-filter.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const SITE = resolve("_site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const PAGES = [
  ["landing-2d", "?theatre=2d&judge=0"],
  ["landing-3d", "?judge=0"],
  ["for-teams", "for-teams.html"],
  ["manual", "manual.html"],
  ["war-room", "war-room.html"],
  ["graveyard", "graveyard/graveyard.html"],
  ["autopsy", "autopsy.html"],
  ["404", "404.html"],
];
const SIZES = [[1440, 900], [390, 844]];

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = join(SITE, p);
  if (!f.startsWith(SITE) || !existsSync(f)) { res.statusCode = 404; return res.end(); }
  res.setHeader("content-type", TYPES[extname(f)] ?? "application/octet-stream");
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
const report = [];
let failed = 0;
try {
  for (const [name, path] of PAGES) {
    for (const [w, h] of SIZES) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await page.goto(base + path, { waitUntil: "load" });
      await page.waitForTimeout(1500);
      // CSP allows only same-origin scripts, so axe is injected through the automation channel, not a <script> tag.
      await page.evaluate(AXE);
      const res = await page.evaluate(() => globalThis.axe.run(document, { resultTypes: ["violations"] }));
      await page.close();
      const { blocking, warnings } = splitViolations(res.violations);
      const tag = `${name} ${w}x${h}`;
      for (const v of blocking) console.log(`FAIL ${tag}: ${v.impact} ${v.id} (${v.nodes.length}) ${v.help}`);
      for (const v of warnings) console.log(`warn ${tag}: ${v.impact} ${v.id} (${v.nodes.length}) ${v.help}`);
      if (blocking.length === 0 && warnings.length === 0) console.log(`ok   ${tag}`);
      failed += blocking.length;
      report.push({ page: name, size: `${w}x${h}`, violations: res.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")) })) });
    }
  }
} finally {
  await browser.close();
  server.close();
}
mkdirSync("out/visual-qa", { recursive: true });
writeFileSync("out/visual-qa/axe.json", JSON.stringify(report, null, 2));
console.log(failed === 0 ? "axe: no serious or critical violations" : `axe: ${failed} serious or critical violation(s)`);
process.exit(failed === 0 ? 0 : 1);
