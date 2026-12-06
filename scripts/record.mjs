#!/usr/bin/env node
/** 用本机 node 跑 typecheck 与 vitest，把真实输出与退出码写入 docs/checks/。 */
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "docs", "checks");

async function run(name, args, file) {
  const started = Date.now();
  const result = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", env: process.env });
  const header = [
    "$ node " + args.join(" "),
    "started_at = " + new Date(started).toISOString(),
    "duration_ms = " + String(Date.now() - started),
    "exit_code = " + String(result.status),
    "",
  ].join("\n");
  const body = (result.stdout || "") + (result.stderr || "");
  await writeFile(join(OUT, file), header + body, "utf8");
  process.stdout.write("[" + name + "] exit=" + String(result.status) + " log=docs/checks/" + file + "\n");
  if (result.status !== 0) {
    process.stdout.write(body.slice(-4000) + "\n");
    throw new Error(name + " failed with exit code " + String(result.status));
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await run("typecheck", ["node_modules/typescript/bin/tsc", "--noEmit", "-p", "tsconfig.json"], "typecheck.log");
  await run("test", ["node_modules/vitest/vitest.mjs", "run", "--reporter=verbose"], "test.log");
  const env = [
    "generated_at = " + new Date().toISOString(),
    "node = " + process.version,
    "platform = " + process.platform + " " + process.arch,
    "typescript = 5.9.3",
    "vitest = 3.2.7",
    "tdesign-miniprogram = 1.18.0",
    "wechat_devtools = 微信开发者工具（AC1/AC2/AC3 为模拟器原图，机型尺寸见 docs/checks/evidence.log 的 simulator_device 行）",
  ].join("\n");
  await writeFile(join(OUT, "env.log"), env + "\n", "utf8");
}

main().catch((error) => {
  process.stderr.write(String(error && error.message ? error.message : error) + "\n");
  process.exitCode = 1;
});
