// Generates PLACEHOLDER PNG app icons (no dependencies) until the real Scale logo is added:
// warm black square, flame-gradient circle, black play triangle.
// Run with: npm run icons
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x0b, 0x09, 0x07];
const BLACK = [0, 0, 0];
// Flame gradient, top-left to bottom-right: amber, orange, ember red.
const STOPS = [[0, [0xff, 0xc9, 0x3c]], [0.55, [0xff, 0x8a, 0x1e]], [1, [0xf2, 0x50, 0x1d]]];
function flame(x, y) {
  const t = Math.min(1, Math.max(0, (x + y - 0.3) / 1.4));
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i];
    const [t0, c0] = STOPS[i - 1];
    if (t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return c0.map((v, j) => v + (c1[j] - v) * k);
    }
  }
  return STOPS[STOPS.length - 1][1];
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const S = 4; // supersampling for smooth edges
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const p = pixel((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size);
          r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; a += p[3];
        }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? Math.round(r / a) : 0;
      raw[o + 1] = a ? Math.round(g / a) : 0;
      raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round((a / (S * S)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Play triangle pointing right, centred slightly right of middle so it looks balanced.
function inTriangle(x, y, scale) {
  const cx = 0.5 + 0.035 * scale, h = 0.34 * scale, w = 0.3 * scale;
  const left = cx - w / 2, right = cx + w / 2;
  if (x < left || x > right) return false;
  const t = (x - left) / w;
  return Math.abs(y - 0.5) <= (h / 2) * (1 - t);
}

function design({ circle, roundedBg }) {
  return (x, y) => {
    if (roundedBg) {
      const r = 0.22, dx = Math.max(r - x, x - (1 - r), 0), dy = Math.max(r - y, y - (1 - r), 0);
      if (dx * dx + dy * dy > r * r) return [0, 0, 0, 0];
    }
    const d = Math.hypot(x - 0.5, y - 0.5);
    if (d <= circle) return inTriangle(x, y, circle / 0.344) ? [...BLACK, 1] : [...flame(x, y), 1];
    return [...BG, 1];
  };
}

const out = new URL('../public/icons/', import.meta.url);
writeFileSync(new URL('icon-192.png', out), png(192, design({ circle: 0.344, roundedBg: false })));
writeFileSync(new URL('icon-512.png', out), png(512, design({ circle: 0.344, roundedBg: false })));
// Maskable: keep the artwork inside the 80% safe zone.
writeFileSync(new URL('icon-maskable-512.png', out), png(512, design({ circle: 0.28, roundedBg: false })));
// iOS rounds corners itself, so a full square.
writeFileSync(new URL('apple-touch-icon.png', out), png(180, design({ circle: 0.344, roundedBg: false })));
console.log('icons written');
