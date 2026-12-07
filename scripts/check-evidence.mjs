#!/usr/bin/env node
/** 核验证据文件真实存在、是有效 PNG、日志含 PASS 标记；结果写 docs/checks/evidence.log。 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "docs", "checks");

// AC1/AC2/AC3 是模拟器真机截图，尺寸随机型变化，只要求落在 iPhone 逻辑宽度白名单且长宽比接近真机；
// 六张截图必须同一尺寸（同一次会话同一机型），避免混入不同批次。
const SIM_WIDTHS = [309, 320, 375, 390, 393, 414, 428, 430, 433];
const PNG_REQUIREMENTS = [
  ["ac1-default.png", 0, 0],
  ["ac1-playing.png", 0, 0],
  ["ac1-empty.png", 0, 0],
  ["ac1-error.png", 0, 0],
  ["ac2-page3.png", 0, 0],
  ["ac3-after-play-tap.png", 0, 0],
  ["ac4-iphone-se-320x568.png", 320, 568],
  ["ac4-iphone15promax-430x932.png", 430, 932],
  ["ac4-iphone-se-320x568-playing.png", 320, 568],
  ["ac4-iphone15promax-430x932-playing.png", 430, 932],
];

const LOG_REQUIREMENTS = [
  ["ac-states.log", /result = PASS/],
  ["ac2-pagination.log", /result = PASS/],
  ["ac3-play-stay.log", /result = PASS/],
  ["ac4-layout.log", /overall = PASS/],
  ["typecheck.log", /exit_code = 0/],
  ["test.log", /exit_code = 0/],
];

// AC3 的唯一凭据是录屏：必须是真 mp4（ftyp/moov/mdat 齐全），时长 >= 8s，字节数 >= 50KB。
const VIDEO_REQUIREMENTS = [["ac3-play-stay.mp4", 500000, 20]];

function pngSize(file) {
  const buffer = readFileSync(file);
  if (buffer.length < 24 || buffer.toString("ascii", 1, 4) !== "PNG") return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function mp4Info(file) {
  const buffer = readFileSync(file);
  const text = buffer.toString("latin1");
  if (buffer.length < 1024 || text.slice(4, 8) !== "ftyp") return null;
  if (!text.includes("moov") || !text.includes("mdat") || !text.includes("avc1")) return null;
  const at = text.indexOf("mvhd");
  if (at < 0) return null;
  const head = at + 4;
  const version = buffer[head];
  let timescale;
  let duration;
  if (version === 1) {
    timescale = buffer.readUInt32BE(head + 20);
    duration = Number(buffer.readBigUInt64BE(head + 24));
  } else {
    timescale = buffer.readUInt32BE(head + 12);
    duration = buffer.readUInt32BE(head + 16);
  }
  if (!timescale) return null;
  return { seconds: Math.round((duration / timescale) * 100) / 100, timescale };
}

const rows = [];
let failed = 0;
const simDims = new Set();

for (const [name, width, height] of PNG_REQUIREMENTS) {
  const file = join(OUT, name);
  if (!existsSync(file)) {
    rows.push("MISSING png=" + name);
    failed += 1;
    continue;
  }
  const bytes = statSync(file).size;
  const size = pngSize(file);
  const isSim = width === 0;
  let dimOk;
  if (isSim) {
    dimOk =
      size !== null &&
      SIM_WIDTHS.includes(size.width) &&
      size.height / size.width > 1.9 &&
      size.height / size.width < 2.25;
    if (dimOk) simDims.add(size.width + "x" + size.height);
  } else {
    dimOk = size !== null && size.width === width && (height === 0 || size.height === height);
  }
  const ok = bytes > 20000 && dimOk;
  if (!ok) failed += 1;
  rows.push((ok ? "OK   " : "FAIL ") + "png=" + name + " bytes=" + bytes + " size=" + (size ? size.width + "x" + size.height : "invalid") + (isSim ? " (模拟器真机截图)" : ""));
}

if (simDims.size > 1) {
  rows.push("FAIL 模拟器截图尺寸不一致：" + [...simDims].join(", "));
  failed += 1;
} else if (simDims.size === 1) {
  rows.push("simulator_device = " + [...simDims][0] + "（6 张 AC1/AC2/AC3 截图同尺寸）");
}

for (const [name, minBytes, minSeconds] of VIDEO_REQUIREMENTS) {
  const file = join(OUT, name);
  if (!existsSync(file)) {
    rows.push("MISSING video=" + name);
    failed += 1;
    continue;
  }
  const bytes = statSync(file).size;
  const info = mp4Info(file);
  const ok = info !== null && bytes >= minBytes && info.seconds >= minSeconds;
  if (!ok) failed += 1;
  rows.push((ok ? "OK   " : "FAIL ") + "video=" + name + " bytes=" + bytes + " duration=" + (info ? info.seconds + "s" : "invalid") + " (h264 录屏)");
}

for (const [name, pattern] of LOG_REQUIREMENTS) {
  const file = join(OUT, name);
  if (!existsSync(file)) {
    rows.push("MISSING log=" + name);
    failed += 1;
    continue;
  }
  const text = readFileSync(file, "utf8");
  const ok = pattern.test(text);
  if (!ok) failed += 1;
  rows.push((ok ? "OK   " : "FAIL ") + "log=" + name + " bytes=" + statSync(file).size + " marker=" + pattern);
}

const testLog = existsSync(join(OUT, "test.log")) ? readFileSync(join(OUT, "test.log"), "utf8") : "";
const matched = /Tests\s+(\d+) passed/.exec(testLog);
const passedTests = matched ? Number(matched[1]) : 0;
rows.push("tests_passed = " + passedTests);
if (passedTests < 30) failed += 1;

const header = [
  "[2640] 证据文件核验",
  "generated_at = " + new Date().toISOString(),
  "png_expected = " + PNG_REQUIREMENTS.length,
  "logs_expected = " + LOG_REQUIREMENTS.length,
  "videos_expected = " + VIDEO_REQUIREMENTS.length,
  "",
].join("\n");
const text = header + rows.join("\n") + "\n\nresult = " + (failed === 0 ? "PASS" : "FAIL") + "\nfailed = " + failed + "\n";
writeFileSync(join(OUT, "evidence.log"), text, "utf8");
process.stdout.write(text);
if (failed > 0) process.exitCode = 1;
