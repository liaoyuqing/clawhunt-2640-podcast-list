#!/usr/bin/env node
/**
 * 用本机微信开发者工具为 AC1 四态、AC2 三页、AC3 播放不跳转取证。
 *
 * 前置：开发者工具已启动并登录；USERPROFILE 指向登录用户目录；隔离位空闲。
 * 用法：node scripts/capture.mjs    （WECHATIDE_CLIENT 指定隔离位，默认 dsh-4）
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const project = resolve(here, "..");
const checksDir = join(project, "docs", "checks");
mkdirSync(checksDir, { recursive: true });

const CLIENT = process.env.WECHATIDE_CLIENT || "dsh-4";
const DEVTOOLS = "E:\\微信web开发者工具";
const SKIP_EXE = new Set(["node.exe", "node-18.exe", "wxfilewatcher.exe", "wxfilewatcher_x64.exe", "notification_helper.exe", "wechatdevtools.exe"]);

function findElectron() {
  if (process.env.WECHATIDE_ELECTRON) return process.env.WECHATIDE_ELECTRON;
  for (const name of readdirSync(DEVTOOLS)) {
    if (!name.toLowerCase().endsWith(".exe") || SKIP_EXE.has(name.toLowerCase())) continue;
    const full = join(DEVTOOLS, name);
    if (statSync(full).size > 50_000_000) return full;
  }
  throw new Error("找不到开发者工具 Electron 可执行文件");
}

const ELECTRON = findElectron();
const SKILL_INDEX = join(DEVTOOLS, "resources", "app.asar.unpacked", "js", "common", "cli", "skill-index.js");
const BOOTSTRAP_JS =
  "const e=process.argv[1],a=process.argv.slice(2).filter(function(x){return x!=='--electron'});" +
  "if(!process.env.cwd)process.env.cwd=process.cwd();" +
  "process.argv=[process.execPath,e,'--electron'].concat(a);require(e)";
const env = {
  ...process.env,
  USERPROFILE: process.env.USERPROFILE || "C:\\Users\\Administrator",
  ELECTRON_RUN_AS_NODE: "1",
};
const PAGE = "pages/podcast/index";

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function run(tool, args) {
  const result = spawnSync(ELECTRON, ["-e", BOOTSTRAP_JS, SKILL_INDEX, "-c", CLIENT, tool, ...args], {
    encoding: "utf8",
    env,
    cwd: project,
    maxBuffer: 32 * 1024 * 1024,
    timeout: 180000,
  });
  const raw = String(result.stdout || "") + String(result.stderr || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, raw: raw.slice(0, 600) };
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return { ok: false, raw: raw.slice(0, 600) };
  }
}

const log = [];
function record(line) {
  log.push(line);
  process.stdout.write(line + "\n");
}

function shotPath(name) {
  return join(checksDir, name + ".png");
}

async function openPage(query, waitMs) {
  const applied = query === "" ? "state=default" : query;
  const open = run("simulator_open_page", ["--project", project, "--page", PAGE, "--query", applied]);
  record("open_page query=\"" + applied + "\" ok=" + (open.ok === true));
  await sleep(waitMs || 9000);
  return open;
}

async function screenshot(name, selector, note) {
  const file = shotPath(name);
  let res = { ok: false };
  let bytes = 0;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const args = ["--project", project, "--path", file, "--optimize", "false", "--wait", String(2 + attempt)];
    if (selector) args.push("--wait-for-selector", selector);
    res = run("simulator_screenshot", args);
    bytes = existsSync(file) ? statSync(file).size : 0;
    if (res.ok === true && bytes > 20000) {
      record("SHOT_OK   " + name + " bytes=" + bytes + " size=" + (res.result?.imageWidth || "?") + "x" + (res.result?.imageHeight || "?") + " attempt=" + attempt + " note=" + note);
      return { ok: true, bytes, name };
    }
    record("SHOT_RETRY " + name + " attempt=" + attempt + " bytes=" + bytes + " " + JSON.stringify(res).slice(0, 200));
    await sleep(2500);
  }
  record("SHOT_FAIL " + name + " bytes=" + bytes + " note=" + note);
  return { ok: false, bytes, name };
}

function evaluate(js) {
  const res = run("automation_evaluate", ["--project", project, "--fn-source", js]);
  if (res.ok !== true) return { ok: false, detail: JSON.stringify(res).slice(0, 400) };
  let value = res.result;
  for (let depth = 0; depth < 4; depth += 1) {
    if (value && typeof value === "object" && value.result !== undefined) {
      value = value.result;
      continue;
    }
    break;
  }
  return { ok: true, value };
}

const PAGE_STATE_FN =
  "function(){return new Promise(function(resolve){var pages=getCurrentPages();var p=pages[pages.length-1];" +
  "var seen={};var views=(p&&p.data&&p.data.views)||[];for(var i=0;i<views.length;i+=1){seen[views[i].id]=true;}" +
  "var base={route:p?p.route:'(none)',stack:pages.length,length:views.length,unique:Object.keys(seen).length," +
  "loadState:p?p.data.loadState:'',hasMore:p?p.data.hasMore:false,total:p?p.data.total:0," +
  "playingId:p?p.data.playingId:'',isPlaying:p?p.data.isPlaying:false,hasTrack:p?p.data.hasTrack:false,miniRect:null,miniComponent:false};" +
  "var comp=p&&p.selectComponent?p.selectComponent('#mini-player'):null;base.miniComponent=!!comp;" +
  "if(!comp){resolve(base);return;}" +
  "var q=wx.createSelectorQuery().in(comp);q.select('.mini').boundingClientRect(function(r){" +
  "base.miniRect=r?{width:r.width,height:r.height,top:r.top,left:r.left}:null;resolve(base);}).exec();});}"

async function main() {
  let failed = 0;
  const imported = run("project_import", ["--project", project]);
  record("project_import ok=" + (imported.ok === true) + " " + JSON.stringify(imported).slice(0, 200));
  const opened = run("open_project_window", ["--project", project]);
  record("open_project_window ok=" + (opened.ok === true) + " " + JSON.stringify(opened).slice(0, 200));
  await sleep(5000);

  // ---- AC1 四态 ----
  const states = [
    { name: "ac1-default", query: "", selector: "#episode-list", note: "默认列表：栏目切换 + 订阅占位 + 节目卡" },
    { name: "ac1-playing", query: "state=playing", selector: "#mini-player", note: "播放中：卡片暂停图标 + 动效 + 迷你播放器" },
    { name: "ac1-empty", query: "state=empty", selector: ".state", note: "空状态：新节目准备中" },
    { name: "ac1-error", query: "state=error", selector: ".state", note: "加载失败：重新加载按钮" },
  ];
  const shots = [];
  for (const state of states) {
    await openPage(state.query, 4000);
    const shot = await screenshot(state.name, state.selector, state.note);
    shots.push(shot);
    if (!shot.ok) failed += 1;
  }

  // ---- AC3 点播放按钮仍停在列表页 ----
  await openPage("", 4000);
  const before = evaluate(PAGE_STATE_FN);
  record("AC3 before " + JSON.stringify(before));
  const tap = run("automation_element_action", ["--project", project, "--action", "tap", "--selector", ".card-play", "--wait", "1"]);
  record("AC3 tap ok=" + (tap.ok === true) + " " + JSON.stringify(tap).slice(0, 240));
  await sleep(4000);
  const after = evaluate(PAGE_STATE_FN);
  record("AC3 after " + JSON.stringify(after));
  record("AC3 mini_player host note 组件宿主节点无布局尺寸，尺寸以内部 .mini 的 boundingClientRect 为准");
  const tapShot = await screenshot("ac3-after-play-tap", "#mini-player", "点击首卡播放按钮后仍在列表页，底部出现迷你播放器");
  const consoleTap = run("get_simulator_console", ["--project", project, "--command", "grep -n navigated"]);
  const consoleRaw = JSON.stringify(consoleTap);
  const consolePlay = run("get_simulator_console", ["--project", project, "--command", "grep -n podcast"]);
  const consolePlayText = typeof consolePlay.result === "string" ? consolePlay.result : JSON.stringify(consolePlay);
  const routeBefore = before.ok ? before.value.route : "(unknown)";
  const routeAfter = after.ok ? after.value.route : "(unknown)";
  const stackAfter = after.ok ? after.value.stack : -1;
  const playingId = after.ok ? after.value.playingId : "";
  const hasTrack = after.ok ? after.value.hasTrack : false;
  const miniRect = after.ok ? after.value.miniRect : null;
  const miniVisible = !!(miniRect && (miniRect.width > 0 || miniRect.height > 0));
  const navigatedText = typeof consoleTap.result === "string" ? consoleTap.result : consoleRaw;
  const hasNavigateLog = navigatedText.indexOf("navigated") >= 0;
  const navigated = hasNavigateLog && navigatedText.indexOf('navigated\\":true') < 0 ? false : true;
  const pass3 = routeBefore === "pages/podcast/index" && routeAfter === "pages/podcast/index" && stackAfter === 1 && playingId !== "" && hasTrack === true && miniVisible && navigated === false && tapShot.ok;
  const ac3 = [
    "[2640] AC3 点播放按钮仍停留在列表页、迷你播放器出现",
    "generated_at = " + new Date().toISOString(),
    "page = " + PAGE + "（未带 state 参数）",
    "action = automation_element_action tap selector=.card-play（真实点击第一个卡片的播放按钮）",
    "route_before = " + routeBefore,
    "route_after = " + routeAfter,
    "page_stack_after = " + stackAfter,
    "playing_id = " + playingId,
    "has_track = " + hasTrack,
    "mini_player_rect_inner = " + JSON.stringify(miniRect) + "（组件内部 .mini 的 boundingClientRect；宿主节点无布局尺寸）",
    "navigate_log_navigated_false = " + (navigated === false),
    "console_navigated_excerpt = " + consoleRaw.slice(0, 600),
    "console_play_excerpt = " + consolePlayText.slice(-900),
    "screenshot = docs/checks/ac3-after-play-tap.png (" + tapShot.bytes + " bytes)",
    "result = " + (pass3 ? "PASS" : "FAIL"),
  ].join("\n") + "\n";
  writeFileSync(join(checksDir, "ac3-play-stay.log"), ac3, "utf8");
  record("AC3 result=" + (pass3 ? "PASS" : "FAIL") + " route_after=" + routeAfter + " stack=" + stackAfter + " playingId=" + playingId);
  if (!pass3) failed += 1;

  // ---- AC2 触底加载 3 页 ----
  await openPage("", 4000);
  const steps = [];
  let initialValue = {};
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const initial = evaluate(PAGE_STATE_FN);
    initialValue = initial.ok ? initial.value : {};
    if ((initialValue.length || 0) > 0) break;
    record("AC2 initial retry attempt=" + attempt + " length=" + (initialValue.length || 0));
    await sleep(1500);
  }
  steps.push({ round: 0, value: initialValue });
  record("AC2 initial length=" + initialValue.length + " unique=" + initialValue.unique + " hasMore=" + initialValue.hasMore);
  for (let round = 1; round <= 3; round += 1) {
    run("automation_viewport_action", ["--project", project, "--action", "pageScrollTo", "--scroll-top", "0"]);
    await sleep(1200);
    const scrolled = run("automation_viewport_action", ["--project", project, "--action", "pageScrollTo", "--scroll-top", "99999"]);
    record("AC2 scroll round=" + round + " ok=" + (scrolled.ok === true));
    await sleep(5200);
    const state = evaluate(PAGE_STATE_FN);
    const value = state.ok ? state.value : {};
    steps.push({ round, value });
    record("AC2 round=" + round + " length=" + value.length + " unique=" + value.unique + " hasMore=" + value.hasMore + " total=" + value.total);
  }
  const ac2Shot = await screenshot("ac2-page3", "#episode-list", "触底加载三页后列表底部：共 25 期");
  const last = steps[steps.length - 1].value;
  const lengths = steps.map((step) => step.value.length);
  const pass2 =
    lengths[0] === 10 &&
    lengths.length >= 4 &&
    lengths.slice(1).includes(20) &&
    Math.max(...lengths) === 25 &&
    last.length === 25 &&
    last.unique === 25 &&
    last.hasMore === false &&
    ac2Shot.ok;
  const ac2 = [
    "[2640] AC2 触底加载 3 页共 25 条且无重复（开发者工具实测）",
    "generated_at = " + new Date().toISOString(),
    "page = " + PAGE,
    "action = automation_viewport_action pageScrollTo 0 -> 99999，触发 onReachBottom（第 0 轮为未滚动首屏）",
    steps.map((step) => "round=" + step.round + " length=" + step.value.length + " unique=" + step.value.unique + " total=" + step.value.total + " hasMore=" + step.value.hasMore + " loadState=" + step.value.loadState).join("\n"),
    "final_length = " + last.length,
    "final_unique_ids = " + last.unique,
    "has_more = " + last.hasMore,
    "screenshot = docs/checks/ac2-page3.png (" + ac2Shot.bytes + " bytes)",
    "note = 同一断言在单元测试 tests/podcast-page.spec.ts 中另有覆盖（断言 id 集合与 length）",
    "result = " + (pass2 ? "PASS" : "FAIL"),
  ].join("\n") + "\n";
  writeFileSync(join(checksDir, "ac2-pagination.log"), ac2, "utf8");
  record("AC2 result=" + (pass2 ? "PASS" : "FAIL") + " lengths=" + JSON.stringify(lengths));
  if (!pass2) failed += 1;

  const consoleErrors = run("get_simulator_console", ["--project", project, "--command", "error"]);
  record("console errors " + JSON.stringify(consoleErrors).slice(0, 600));
  writeFileSync(join(checksDir, "console-errors.log"), JSON.stringify(consoleErrors, null, 2) + "\n", "utf8");

  record("");
  record("states=" + states.length + " shot_ok=" + shots.filter((shot) => shot.ok).length + " fail=" + failed);
  writeFileSync(join(checksDir, "capture.log"), log.join("\n") + "\n", "utf8");
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  process.stderr.write(String(error && error.stack ? error.stack : error) + "\n");
  process.exitCode = 1;
});
