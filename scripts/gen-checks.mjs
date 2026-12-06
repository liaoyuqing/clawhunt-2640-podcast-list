#!/usr/bin/env node
/** 生成 AC 台账：领域函数现算 + AC4 几何量测结果合并 -> docs/checks/ac-states.log */
import { build } from "esbuild";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "docs", "checks");
mkdirSync(OUT, { recursive: true });

const tmp = mkdtempSync(join(tmpdir(), "checks-2640-"));
const bundle = join(tmp, "checks.mjs");
await build({
  entryPoints: [join(ROOT, "scripts", "checks-entry.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  outfile: bundle,
  logLevel: "silent",
});
const mod = await import(pathToFileURL(bundle).href + "?v=" + Date.now());
rmSync(tmp, { recursive: true, force: true });

const rows = mod.rows();

const metricsFile = join(OUT, "ac4-metrics.json");
if (existsSync(metricsFile)) {
  const metrics = JSON.parse(readFileSync(metricsFile, "utf8"));
  Object.keys(metrics).forEach((key) => {
    const item = metrics[key];
    const cardMax = Math.max.apply(null, item.cardRights);
    const pass = item.scrollWidth <= item.clientWidth && item.maxRight <= item.viewportWidth + 0.5;
    rows.push({ ac: "AC4", check: key + ".viewport", expected: item.viewportWidth + "x" + item.viewportHeight, actual: item.viewportWidth + "x" + item.viewportHeight, evidence: item.screenshot });
    rows.push({ ac: "AC4", check: key + ".scrollWidth", expected: "<= " + item.clientWidth, actual: String(item.scrollWidth), evidence: item.screenshot, pass: item.scrollWidth <= item.clientWidth });
    rows.push({ ac: "AC4", check: key + ".cardRightMax", expected: "<= " + item.viewportWidth, actual: String(cardMax), evidence: item.screenshot, pass: cardMax <= item.viewportWidth + 0.5 });
    rows.push({ ac: "AC4", check: key + ".pass", expected: "true", actual: String(pass), evidence: item.screenshot });
  });
}

let failed = 0;
const lines = [];
rows.forEach((item) => {
  const pass = item.pass === undefined ? String(item.expected) === String(item.actual) : item.pass;
  if (!pass) failed += 1;
  lines.push("[" + item.ac + "] check=" + item.check + " | expected=" + item.expected + " | actual=" + item.actual + " | pass=" + pass + " | evidence=" + item.evidence);
});

const byAc = {};
rows.forEach((item) => { byAc[item.ac] = (byAc[item.ac] || 0) + 1; });
const header = [
  "[2640] 播客列表页 · 验收状态台账",
  "generated_at = " + new Date().toISOString(),
  "node = " + process.version,
  "checks.total = " + rows.length,
  "checks.failed = " + failed,
  Object.keys(byAc).map((ac) => ac + ".rows = " + byAc[ac]).join("\n"),
  "",
].join("\n");
const text = header + lines.join("\n") + "\n\nresult = " + (failed === 0 ? "PASS" : "FAIL") + "\n";
writeFileSync(join(OUT, "ac-states.log"), text, "utf8");
process.stdout.write("checks=" + rows.length + " failed=" + failed + " -> docs/checks/ac-states.log\n");
if (failed > 0) process.exitCode = 1;
