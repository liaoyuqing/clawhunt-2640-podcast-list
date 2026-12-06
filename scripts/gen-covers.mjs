#!/usr/bin/env node
/**
 * 生成 8 张 240x240 的抽象封面（纯几何图形，不含文字）。
 * 只为交付演示提供本地素材，不引用任何外部图片。
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "miniprogram", "assets");
const SIZE = 240;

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

const PALETTES = [
  [[14, 59, 54], [201, 162, 39]],
  [[24, 52, 73], [156, 196, 188]],
  [[54, 38, 30], [214, 166, 92]],
  [[30, 58, 44], [198, 214, 160]],
  [[40, 34, 52], [206, 176, 196]],
  [[16, 48, 61], [120, 190, 196]],
  [[58, 44, 24], [232, 198, 128]],
  [[26, 42, 36], [176, 196, 190]],
];

function mix(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function paint(palette, seed) {
  const [dark, light] = palette;
  const rgba = Buffer.alloc(SIZE * SIZE * 4);
  const cx = SIZE * (0.3 + 0.1 * (seed % 3));
  const cy = SIZE * (0.62 - 0.08 * (seed % 4));
  const ringR = SIZE * 0.28;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const i = (y * SIZE + x) * 4;
      const t = (x / SIZE) * 0.55 + (y / SIZE) * 0.45;
      const base = [0, 1, 2].map((c) => mix(dark[c], light[c], t * 0.55));
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const ring = Math.abs(dist - ringR) < 3.2 ? 1 : 0;
      const halo = dist < ringR * 0.5 ? 0.22 : 0;
      const diag = Math.abs((x - y * 0.6) - SIZE * 0.18) < 2 ? 1 : 0;
      const glow = Math.min(1, ring + halo + diag * 0.8);
      rgba[i] = Math.round(base[0] + (255 - base[0]) * glow * 0.7);
      rgba[i + 1] = Math.round(base[1] + (244 - base[1]) * glow * 0.66);
      rgba[i + 2] = Math.round(base[2] + (222 - base[2]) * glow * 0.6);
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  for (let index = 0; index < 8; index += 1) {
    const name = "cover-0" + String(index + 1) + ".png";
    const png = encodePng(SIZE, SIZE, paint(PALETTES[index], index));
    await writeFile(join(OUT, name), png);
    process.stdout.write(name + " " + SIZE + "x" + SIZE + " " + png.length + " bytes\n");
  }
}

main().catch((error) => {
  process.stderr.write(String(error && error.stack ? error.stack : error) + "\n");
  process.exitCode = 1;
});
