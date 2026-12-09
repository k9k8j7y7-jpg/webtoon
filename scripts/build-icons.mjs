// 이지툰 아이콘 일괄 생성 (187)
// 원본: frontend/brand-src/icon-source.png(public 밖 — 배포 안 됨) (둥근 사각 + 흰 배경 + 아래 그림자)
// 실행: node scripts/build-icons.mjs   (sharp = frontend devDependency)
//
// 1) 둥근 사각 경계(채도 기준 측정)로 크롭 + 사각 밖 투명 → brand-src/icon-master.png (1024)
// 2) favicon.ico(16·32·48) / favicon-16·32.png / apple-touch-icon 180 / PWA 192·512 /
//    maskable 192·512(안전 영역 여백) / 로고 96 / 푸시 badge 96(흰 단색 실루엣)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FRONT = join(ROOT, 'frontend');
const require = createRequire(join(FRONT, 'package.json'));
const sharp = require('sharp');

const PUB = join(FRONT, 'public');
const BRAND = join(FRONT, 'brand-src');
const SRC = join(BRAND, 'icon-source.png');
const ICONS = join(PUB, 'icons');
mkdirSync(ICONS, { recursive: true });

const MASKABLE_BG = '#0A0F1D'; // manifest theme_color와 동일
const APPLE_BG = '#FFFFFF';     // iOS는 투명 미지원 → 원본 배경색(흰) 위에 여백 두고 배치

// ── 1. 둥근 사각 경계 측정 ───────────────────────────────
const { data, info } = await sharp(SRC).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, C = info.channels;
const sat = (x, y) => {
  const i = (y * W + x) * C;
  return Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
};
let x0 = W, y0 = H, x1 = 0, y1 = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (sat(x, y) > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
}
const side = Math.min(x1 - x0 + 1, y1 - y0 + 1);
// 모서리 반경: 상단에서 40px 내려간 행의 좌측 여백으로 원 반경 역산
let left40 = 0;
for (let x = x0; x < x1; x++) if (sat(x, y0 + 40) > 60) { left40 = x - x0; break; }
// 원 위의 점 (left, dy): (r-left)^2 + (r-dy)^2 = r^2  →  r = (left+dy) + sqrt(2·left·dy)
const dy = 40, l = left40;
const radius = (l + dy) + Math.sqrt(2 * l * dy);
const INSET = 2; // 흰 배경과 섞인 가장자리 픽셀 제거
const cx = x0 + INSET, cy = y0 + INSET, cs = side - INSET * 2, cr = radius - INSET;
console.log(`source ${W}x${H}, square x=${x0} y=${y0} side=${side}, radius≈${radius.toFixed(1)}`);

const maskSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${cs}" height="${cs}">` +
  `<rect x="0" y="0" width="${cs}" height="${cs}" rx="${cr}" ry="${cr}" fill="#fff"/></svg>`,
);
const masterBuf = await sharp(SRC)
  .extract({ left: cx, top: cy, width: cs, height: cs })
  .ensureAlpha()
  .composite([{ input: maskSvg, blend: 'dest-in' }])
  .png()
  .toBuffer();
const master = await sharp(masterBuf).resize(1024, 1024).png().toBuffer();
await sharp(master).toFile(join(BRAND, 'icon-master.png'));

// ── 2. 파생 파일 ─────────────────────────────────────────
const out = (name) => join(ICONS, name);
const plain = (size) => sharp(master).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
const padded = async (size, scale, bg) => {
  const inner = Math.round(size * scale);
  const icon = await sharp(master).resize(inner, inner).png().toBuffer();
  const off = Math.round((size - inner) / 2);
  return sharp({ create: { width: size, height: size, channels: 4, background: bg } })
    .composite([{ input: icon, left: off, top: off }])
    .png({ compressionLevel: 9 })
    .toBuffer();
};

const files = {
  'favicon-16.png': await plain(16),
  'favicon-32.png': await plain(32),
  'icon-192.png': await plain(192),         // PWA any + 푸시 알림 icon
  'icon-512.png': await plain(512),
  'logo-96.png': await plain(96),           // 헤더·로그인·404·로딩 로고(표시 24~64px)
  // maskable: 안전 영역(지름 80%) 안에 둥근 사각이 들어가도록 70%
  'icon-192-maskable.png': await padded(192, 0.70, MASKABLE_BG),
  'icon-512-maskable.png': await padded(512, 0.70, MASKABLE_BG),
  'apple-touch-icon.png': await padded(180, 0.84, APPLE_BG),
};
for (const [name, buf] of Object.entries(files)) writeFileSync(out(name), buf);

// favicon.ico (PNG 내장 ICO: 16·32·48)
const icoSizes = [16, 32, 48];
const pngs = await Promise.all(icoSizes.map(plain));
const header = Buffer.alloc(6 + 16 * pngs.length);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
let offset = header.length;
pngs.forEach((p, i) => {
  const e = 6 + i * 16, s = icoSizes[i];
  header.writeUInt8(s === 256 ? 0 : s, e); header.writeUInt8(s === 256 ? 0 : s, e + 1);
  header.writeUInt8(0, e + 2); header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(p.length, e + 8); header.writeUInt32LE(offset, e + 12);
  offset += p.length;
});
writeFileSync(join(PUB, 'favicon.ico'), Buffer.concat([header, ...pngs]));

// ── 3. 푸시 badge 96: 캐릭터 "T" 흰 단색 실루엣 ───────────
// 둥근 사각 안에서 밝고 채도 낮은 픽셀(= T 몸통) → 가장 큰 연결 덩어리 → 구멍(눈·입) 메움
const BS = 256;
const { data: md, info: mi } = await sharp(master).resize(BS, BS).raw().toBuffer({ resolveWithObject: true });
const mc = mi.channels;
const on = new Uint8Array(BS * BS);
for (let i = 0; i < BS * BS; i++) {
  const r = md[i * mc], g = md[i * mc + 1], b = md[i * mc + 2], a = md[i * mc + 3];
  const s = Math.max(r, g, b) - Math.min(r, g, b);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  on[i] = a > 200 && s < 70 && lum > 170 ? 1 : 0;
}
const label = new Int32Array(BS * BS).fill(-1);
let best = -1, bestSize = 0;
const flood = (start, id, grid, match) => {
  const stack = [start]; label[start] = id; let n = 0;
  while (stack.length) {
    const p = stack.pop(); n++;
    const x = p % BS, y = (p - x) / BS;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= BS || ny >= BS) continue;
      const q = ny * BS + nx;
      if (label[q] === -1 && grid[q] === match) { label[q] = id; stack.push(q); }
    }
  }
  return n;
};
for (let i = 0, id = 0; i < BS * BS; i++) {
  if (on[i] && label[i] === -1) { const n = flood(i, id, on, 1); if (n > bestSize) { bestSize = n; best = id; } id++; }
}
const tMask = new Uint8Array(BS * BS);
for (let i = 0; i < BS * BS; i++) tMask[i] = label[i] === best ? 1 : 0;
// 구멍 메우기: 바깥 테두리에서 닿지 않는 0 영역 → 1
label.fill(-1);
for (let i = 0; i < BS; i++) for (const p of [i, (BS - 1) * BS + i, i * BS, i * BS + BS - 1]) {
  if (!tMask[p] && label[p] === -1) flood(p, 0, tMask, 0);
}
for (let i = 0; i < BS * BS; i++) if (!tMask[i] && label[i] === -1) tMask[i] = 1;
// T 경계 박스 기준 정사각 크롭 + 여백 → 96
let bx0 = BS, by0 = BS, bx1 = 0, by1 = 0;
for (let i = 0; i < BS * BS; i++) if (tMask[i]) {
  const x = i % BS, y = (i - x) / BS;
  if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
}
const rgba = Buffer.alloc(BS * BS * 4);
for (let i = 0; i < BS * BS; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 255; rgba[i * 4 + 3] = tMask[i] ? 255 : 0; }
const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1, bside = Math.max(bw, bh);
const pad = Math.round(bside * 0.12);
const full = bside + pad * 2;
const tCrop = await sharp(rgba, { raw: { width: BS, height: BS, channels: 4 } })
  .extract({ left: bx0, top: by0, width: bw, height: bh }).png().toBuffer();
// sharp는 resize를 composite보다 먼저 적용 → 합성 후 버퍼로 끊고 축소
const badgeFull = await sharp({ create: { width: full, height: full, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([{ input: tCrop, left: pad + Math.round((bside - bw) / 2), top: pad + Math.round((bside - bh) / 2) }])
  .png()
  .toBuffer();
await sharp(badgeFull)
  .resize(96, 96)
  .png({ compressionLevel: 9 })
  .toFile(out('badge-96.png'));

console.log('written:', [...Object.keys(files), 'badge-96.png', 'public/favicon.ico', 'brand-src/icon-master.png'].join(', '));
