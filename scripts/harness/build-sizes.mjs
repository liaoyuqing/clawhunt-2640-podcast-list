#!/usr/bin/env node
/**
 * 多尺寸视口渲染 harness：iPhone SE(320x568) 与 iPhone 15 Pro Max(430x932)。
 *
 * 微信开发者工具只能按模拟器固定尺寸截图，不能指定这两个真机视口，
 * 因此这里用 Chromium 直接渲染真实的 WXML/WXSS（按 750rpx 换算 rpx），
 * 量出 scrollWidth/clientWidth、卡片右边界与迷你播放器边界，并输出 PNG。
 */
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const MP = join(ROOT, "miniprogram");
const OUT = join(ROOT, "docs", "checks");
mkdirSync(OUT, { recursive: true });

const SIZES = [
  { key: "se", label: "iPhone SE", width: 320, height: 568, file: "ac4-iphone-se-320x568.png" },
  { key: "promax", label: "iPhone 15 Pro Max", width: 430, height: 932, file: "ac4-iphone15promax-430x932.png" },
];

function chromePath() {
  const base = join(process.env.LOCALAPPDATA || "", "ms-playwright");
  if (!existsSync(base)) return null;
  const dirs = readdirSync(base)
    .filter((name) => name.startsWith("chromium-"))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const dir of dirs) {
    for (const rel of ["chrome-win64/chrome.exe", "chrome-win/chrome.exe"]) {
      const candidate = join(base, dir, rel);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function parseWxml(source) {
  const root = { tag: "root", attrs: {}, children: [] };
  const stack = [root];
  let i = 0;
  while (i < source.length) {
    if (source[i] === "<") {
      if (source.startsWith("<!--", i)) {
        const close = source.indexOf("-->", i);
        i = close < 0 ? source.length : close + 3;
        continue;
      }
      const end = source.indexOf(">", i);
      if (end < 0) break;
      let raw = source.slice(i + 1, end).trim();
      if (raw.startsWith("/")) {
        stack.pop();
        i = end + 1;
        continue;
      }
      const selfClosing = raw.endsWith("/");
      if (selfClosing) raw = raw.slice(0, -1).trim();
      const match = /^([A-Za-z][\w-]*)([\s\S]*)$/.exec(raw);
      if (!match) { i = end + 1; continue; }
      const attrs = {};
      const re = /([:\w-]+)(?:="([^"]*)")?/g;
      let found;
      while ((found = re.exec(match[2]))) {
        attrs[found[1]] = found[2] === undefined ? "" : found[2];
      }
      const node = { tag: match[1], attrs, children: [] };
      stack[stack.length - 1].children.push(node);
      if (!selfClosing) stack.push(node);
      i = end + 1;
    } else {
      const next = source.indexOf("<", i);
      const text = source.slice(i, next < 0 ? source.length : next);
      if (text.trim()) stack[stack.length - 1].children.push({ text });
      i = next < 0 ? source.length : next;
    }
  }
  return root;
}

function evaluate(expression, scope) {
  try {
    return new Function("scope", "with (scope) { return (" + expression + "); }")(scope);
  } catch {
    return "";
  }
}

function interpolate(template, scope) {
  return String(template).replace(/\{\{([\s\S]*?)\}\}/g, (_, expression) => {
    const value = evaluate(expression, scope);
    return value === undefined || value === null ? "" : String(value);
  });
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function dataUri(src) {
  if (!src || !src.startsWith("/assets/")) return src || "";
  const file = join(MP, src.replace(/^\//, ""));
  if (!existsSync(file)) return src;
  return "data:image/png;base64," + readFileSync(file).toString("base64");
}

const SHIMS = {
  "t-button": 'display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 14px;border-radius:16px;border:1px solid #F4F6F4;background:#F4F6F4;color:#0E3B36;font-size:13px;box-sizing:border-box',
  "t-tag": 'display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:3px;background:#F7EFD9;color:#8A6A16;font-size:11px;box-sizing:border-box',
  "t-progress": 'display:block;width:100%;height:3px;background:#E6E2D6;border-radius:2px',
  "t-skeleton": 'display:block;height:34px;background:#EEF1EF;border-radius:4px',
  "t-empty": 'display:block;padding:24px 12px;text-align:center;color:#8A9994;font-size:13px',
  "t-loading": 'display:inline-block;width:14px;height:14px;border-radius:50%;background:#CFD8D4',
};

const TAG_MAP = { view: "div", text: "span", image: "img", button: "button", block: "span" };

function componentHtml(tag, scope) {
  const wxml = readFileSync(join(MP, "components", tag, "index.wxml"), "utf8");
  return renderNode(parseWxml(wxml), scope);
}

function renderNode(node, scope) {
  if (node.text !== undefined) return escapeHtml(interpolate(node.text, scope));
  if (node.tag === "root") return node.children.map((child) => renderNode(child, scope)).join("");

  const attrs = node.attrs || {};
  const forExpr = attrs["wx:for"];
  if (forExpr !== undefined) {
    const list = evaluate(forExpr.replace(/^\{\{|\}\}$/g, ""), scope);
    if (!Array.isArray(list)) return "";
    const itemName = attrs["wx:for-item"] || "item";
    const indexName = attrs["wx:for-index"] || "index";
    const loopAttrs = Object.assign({}, attrs);
    delete loopAttrs["wx:for"];
    delete loopAttrs["wx:for-item"];
    delete loopAttrs["wx:for-index"];
    delete loopAttrs["wx:key"];
    return list.map((entry, index) => {
      const inner = Object.assign({}, scope);
      inner[itemName] = entry;
      inner[indexName] = index;
      return renderNode({ tag: node.tag, attrs: loopAttrs, children: node.children }, inner);
    }).join("");
  }

  if (attrs["wx:if"] !== undefined) {
    const condition = evaluate(attrs["wx:if"].replace(/^\{\{|\}\}$/g, ""), scope);
    if (!condition) return "";
  }
  if (attrs["wx:elif"] !== undefined) {
    const condition = evaluate(attrs["wx:elif"].replace(/^\{\{|\}\}$/g, ""), scope);
    if (!condition) return "";
  }

  if (node.tag === "mini-player") return componentHtml("mini-player", scope);

  const tag = TAG_MAP[node.tag] || "div";
  if (node.tag === "block") return node.children.map((child) => renderNode(child, scope)).join("");

  const pieces = [];
  const classAttr = attrs.class ? interpolate(attrs.class, scope) : "";
  if (classAttr) pieces.push("class=\"" + escapeHtml(classAttr) + "\"");
  if (attrs.id) pieces.push("id=\"" + escapeHtml(interpolate(attrs.id, scope)) + "\"");
  if (attrs["data-id"]) pieces.push("data-id=\"" + escapeHtml(interpolate(attrs["data-id"], scope)) + "\"");

  if (node.tag === "image") {
    const src = interpolate(attrs.src || "", scope);
    pieces.push("src=\"" + dataUri(src) + "\"");
    pieces.push("alt=\"\"");
    return "<img " + pieces.join(" ") + ">";
  }

  const children = node.children.map((child) => renderNode(child, scope)).join("");
  if (SHIMS[node.tag]) {
    const text = node.tag === "t-empty" ? escapeHtml(attrs.description || "") : children;
    const extra = node.tag === "t-button" && attrs.variant === "outline" ? ";background:transparent" : "";
    return "<span " + pieces.concat(["style=\"" + SHIMS[node.tag] + extra + "\""]).join(" ") + ">" + text + "</span>";
  }
  return "<" + tag + " " + pieces.join(" ") + ">" + children + "</" + tag + ">";
}

function convertCss(source, width) {
  const ratio = width / 750;
  return source
    .replace(/(-?[\d.]+)rpx/g, (_, value) => String(Number((Number(value) * ratio).toFixed(3))) + "px")
    .replace(/(^|\n)\s*page\s*\{/g, "$1body {");
}

function buildHtml(view, width) {
  const wxml = readFileSync(join(MP, "pages", "podcast", "index.wxml"), "utf8");
  const wxss = readFileSync(join(MP, "pages", "podcast", "index.wxss"), "utf8");
  const appWxss = readFileSync(join(MP, "app.wxss"), "utf8");
  const miniWxss = readFileSync(join(MP, "components", "mini-player", "index.wxss"), "utf8");
  const body = renderNode(parseWxml(wxml), view);
  const css = convertCss(appWxss + "\n" + wxss + "\n" + miniWxss, width);
  const reset = [
    "html, body { margin: 0; padding: 0; background: #F4F6F4; }",
    "body { width: " + width + "px; overflow-x: hidden; }",
    "img { max-width: 100%; display: block; }",
    "button { border: none; font-family: inherit; }",
    "* { box-sizing: border-box; }",
  ].join("\n");
  const script = [
    "window.__metrics = null;",
    "function measure() {",
    "  var de = document.documentElement;",
    "  var all = document.querySelectorAll(\"*\");",
    "  var maxRight = 0; var offender = \"\";",
    "  for (var i = 0; i < all.length; i += 1) {",
    "    var box = all[i].getBoundingClientRect();",
    "    if (box.width === 0 && box.height === 0) continue;",
    "    if (box.right > maxRight) { maxRight = box.right; offender = String(all[i].className || all[i].tagName); }",
    "  }",
    "  function rights(selector) {",
    "    var nodes = document.querySelectorAll(selector);",
    "    var out = [];",
    "    for (var k = 0; k < nodes.length; k += 1) { out.push(Number(nodes[k].getBoundingClientRect().right.toFixed(2))); }",
    "    return out;",
    "  }",
    "  var mini = document.querySelector(\".mini\");",
    "  var miniBox = mini ? mini.getBoundingClientRect() : null;",
    "  window.__metrics = {",
    "    viewportWidth: window.innerWidth,",
    "    viewportHeight: window.innerHeight,",
    "    scrollWidth: de.scrollWidth,",
    "    clientWidth: de.clientWidth,",
    "    bodyScrollWidth: document.body.scrollWidth,",
    "    docHeight: de.scrollHeight,",
    "    maxRight: Number(maxRight.toFixed(2)),",
    "    offender: offender,",
    "    cardCount: document.querySelectorAll(\".card\").length,",
    "    cardRights: rights(\".card\"),",
    "    playRights: rights(\".card-play\"),",
    "    miniLeft: miniBox ? Number(miniBox.left.toFixed(2)) : null,",
    "    miniRight: miniBox ? Number(miniBox.right.toFixed(2)) : null,",
    "    miniVisible: !!mini",
    "  };",
    "  var pre = document.getElementById(\"metrics\");",
    "  if (pre) pre.textContent = JSON.stringify(window.__metrics);",
    "  try { window.parent.postMessage(JSON.stringify(window.__metrics), \"*\"); } catch (error) {}",
    "}",
    "window.addEventListener(\"load\", function () { setTimeout(measure, 400); });",
  ].join("\n");
  return "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<title>2640 podcast list " + width + "px</title>\n<style>\n" + reset + "\n" + css + "\n</style>\n</head>\n<body>\n" + body + "\n<pre id=\"metrics\" style=\"display:none\"></pre>\n<script>\n" + script + "\n</script>\n</body>\n</html>";
}

function buildWrapper(innerName, width, height) {
  const style = [
    "html, body { margin: 0; padding: 0; background: #FFFFFF; }",
    "iframe { display: block; width: " + width + "px; height: " + height + "px; border: 0; }",
  ].join("\n");
  const script = [
    "window.addEventListener(\"message\", function (event) {",
    "  var pre = document.getElementById(\"metrics\");",
    "  if (pre && typeof event.data === \"string\" && event.data.charAt(0) === \"{\") { pre.textContent = event.data; }",
    "});",
  ].join("\n");
  return "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n<title>2640 " + width + "x" + height + " wrapper</title>\n<style>\n" + style + "\n</style>\n</head>\n<body>\n<iframe id=\"stage\" src=\"" + innerName + "\"></iframe>\n<pre id=\"metrics\" style=\"display:none\"></pre>\n<script>\n" + script + "\n</script>\n</body>\n</html>";
}

function runChrome(chrome, htmlPath, extra, hostW, hostH) {
  const profile = mkdtempSync(join(tmpdir(), "podcast-profile-"));
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-sandbox",
    "--no-first-run",
    "--disable-extensions",
    "--allow-file-access-from-files",
    "--force-device-scale-factor=1",
    "--window-size=" + hostW + "," + hostH,
    "--user-data-dir=" + profile,
    "--virtual-time-budget=6000",
    ...extra,
  ];
  const result = spawnSync(chrome, [...args, pathToFileURL(htmlPath).href], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  rmSync(profile, { recursive: true, force: true });
  if (result.status !== 0) {
    throw new Error("chromium exited " + result.status + ": " + String(result.stderr || "").slice(0, 800));
  }
  return { stdout: String(result.stdout || ""), stderr: String(result.stderr || "") };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function decodePng(file) {
  const buffer = readFileSync(file);
  let offset = 8;
  let header = null;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === "IHDR") {
      header = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
  }
  if (!header) throw new Error("PNG 缺少 IHDR");
  const channels = header.color === 6 ? 4 : header.color === 2 ? 3 : 0;
  if (header.depth !== 8 || header.interlace !== 0 || channels === 0) {
    throw new Error("不支持的 PNG 格式: " + JSON.stringify(header));
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = header.width * channels;
  const pixels = Buffer.alloc(stride * header.height);
  for (let y = 0; y < header.height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const source = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const current = pixels.subarray(y * stride, (y + 1) * stride);
    const previous = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? current[x - channels] : 0;
      const up = previous ? previous[x] : 0;
      const upLeft = previous && x >= channels ? previous[x - channels] : 0;
      let value = source[x];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else if (filter !== 0) {
        throw new Error("未知 PNG 行过滤器: " + filter);
      }
      current[x] = value & 0xff;
    }
  }
  const rgba = Buffer.alloc(header.width * header.height * 4);
  for (let i = 0; i < header.width * header.height; i += 1) {
    rgba[i * 4] = pixels[i * channels];
    rgba[i * 4 + 1] = pixels[i * channels + 1];
    rgba[i * 4 + 2] = pixels[i * channels + 2];
    rgba[i * 4 + 3] = channels === 4 ? pixels[i * channels + 3] : 255;
  }
  return { width: header.width, height: header.height, rgba };
}

function cropPng(source, target, width, height) {
  const image = decodePng(source);
  if (image.width < width || image.height < height) {
    throw new Error("主图小于裁切区域: " + image.width + "x" + image.height);
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    image.rgba.copy(rgba, y * width * 4, y * image.width * 4, y * image.width * 4 + width * 4);
  }
  writeFileSync(target, encodePng(width, height, rgba));
}

function pngSize(file) {
  const buffer = readFileSync(file);
  if (buffer.length < 24 || buffer.toString("ascii", 1, 4) !== "PNG") return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), bytes: buffer.length };
}

async function main() {
  const chrome = chromePath();
  if (!chrome) throw new Error("未找到 ms-playwright 的 Chromium");

  const tmp = mkdtempSync(join(tmpdir(), "podcast-harness-"));
  const bundle = join(tmp, "harness.mjs");
  await build({
    entryPoints: [join(ROOT, "scripts", "harness", "harness-entry.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    outfile: bundle,
    logLevel: "silent",
  });
  const mod = await import(pathToFileURL(bundle).href + "?v=" + Date.now());
  rmSync(tmp, { recursive: true, force: true });

  const summary = [];
  const allMetrics = {};
  for (const size of SIZES) {
    for (const scenario of ["default", "playing"]) {
      const payload = mod.harness(scenario);
      const tag = size.key + "-" + scenario;
      const htmlFile = join(OUT, "ac4-render-" + tag + ".html");
      writeFileSync(htmlFile, buildHtml(payload.view, size.width), "utf8");
      const wrapperFile = join(OUT, "ac4-wrapper-" + tag + ".html");
      writeFileSync(wrapperFile, buildWrapper("ac4-render-" + tag + ".html", size.width, size.height), "utf8");
      const png = scenario === "default"
        ? join(OUT, size.file)
        : join(OUT, size.file.replace(".png", "-playing.png"));
      const rawPng = join(OUT, "ac4-raw-" + tag + ".png");
      runChrome(chrome, wrapperFile, ["--screenshot=" + rawPng], Math.max(size.width + 260, 700), size.height + 120);
      cropPng(rawPng, png, size.width, size.height);
      unlinkSync(rawPng);
      const img = pngSize(png);
      if (!img || img.width !== size.width || img.height !== size.height) {
        throw new Error("截图尺寸不符: " + JSON.stringify(img));
      }

      const dom = runChrome(chrome, wrapperFile, ["--dump-dom"], Math.max(size.width + 260, 700), size.height + 120);
      const matched = /<pre id="metrics"[^>]*>([\s\S]*?)<\/pre>/.exec(dom.stdout);
      if (!matched || !matched[1].trim()) throw new Error("未读到几何数据: " + tag);
      const metrics = JSON.parse(matched[1].replace(/&quot;/g, '"'));
      metrics.scenario = scenario;
      metrics.size = size.label;
      metrics.screenshot = "docs/checks/" + png.split(/[\\/]/).pop();
      metrics.bytes = img.bytes;
      allMetrics[tag] = metrics;

      const noHScroll = metrics.scrollWidth <= metrics.clientWidth;
      const noOverflow = metrics.maxRight <= metrics.viewportWidth + 0.5;
      const cardInside = metrics.cardRights.every((right) => right <= metrics.viewportWidth + 0.5);
      const playInside = metrics.playRights.every((right) => right <= metrics.viewportWidth + 0.5);
      const miniInside = metrics.miniRight === null || metrics.miniRight <= metrics.viewportWidth + 0.5;
      const pass = noHScroll && noOverflow && cardInside && playInside && miniInside;
      summary.push({
        tag,
        label: size.label,
        scenario,
        viewport: size.width + "x" + size.height,
        scrollWidth: metrics.scrollWidth,
        clientWidth: metrics.clientWidth,
        maxRight: metrics.maxRight,
        cardRightMax: Math.max.apply(null, metrics.cardRights),
        playRightMax: Math.max.apply(null, metrics.playRights),
        miniRight: metrics.miniRight,
        cards: metrics.cardCount,
        pass,
      });
    }
  }

  writeFileSync(join(OUT, "ac4-metrics.json"), JSON.stringify(allMetrics, null, 2) + "\n", "utf8");
  const lines = [
    "[2640] 播客列表页 · iPhone SE / iPhone 15 Pro Max 溢出量测",
    "generated_at = " + new Date().toISOString(),
    "renderer = Chromium (ms-playwright) + 真实 WXML/WXSS（750rpx 视口换算）",
    "criteria = scrollWidth <= clientWidth 且 所有元素右边界 <= 视口宽度",
    "",
  ];
  summary.forEach((row) => {
    lines.push(
      "[AC4] size=" + row.label + " viewport=" + row.viewport + " scenario=" + row.scenario +
      " | scrollWidth=" + row.scrollWidth + " clientWidth=" + row.clientWidth +
      " | card_right_max=" + row.cardRightMax + " play_right_max=" + row.playRightMax +
      " | mini_right=" + (row.miniRight === null ? "n/a" : row.miniRight) +
      " | cards=" + row.cards + " | pass=" + row.pass,
    );
  });
  lines.push("", "overall = " + (summary.every((row) => row.pass) ? "PASS" : "FAIL"));
  const text = lines.join("\n") + "\n";
  writeFileSync(join(OUT, "ac4-layout.log"), text, "utf8");
  process.stdout.write(text);
  if (!summary.every((row) => row.pass)) process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(String(error && error.stack ? error.stack : error) + "\n");
  process.exitCode = 1;
});
