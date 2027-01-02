// 교토 히가시야마 1.3km: 실제 지도(OSM)와 5m 표고(国土地理院)대로 기요미즈데라에서 지온인까지 골목·마치야·절·산을 다시 지음.
// 좌표는 모델 로컬 m, x 동 · z 남. © OpenStreetMap contributors (ODbL)
// GLB는 본당을 분홍 상자로, 집을 모두 같은 흰 상자로 그리고 산비탈에 없는 호수를 두었음.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex, boxAt, tileTex } from './gwanghwamun-gate.js?v=375';
import { getBotanicalAtlasTexture, getBotanicalTreeTemplates, getBotanicalMaterials } from './tree-upgrade.js?v=375';
import { SMALL, BAY, FLOOR, pts, resample, offsetLine, inPoly, facade, shopTex, dropCutTrees, createKit } from './jp-city-kit.js?v=375';
import { createRoofKit } from './jp-roof-kit.js?v=375';
import { KYOTO as D } from './data/kyoto.js?v=375';
import { buildKyotoLife } from './kyoto-life.js?v=375';

const [X0, Z0, X1, Z1] = D.box, CELL = D.cell, NX = D.nx, NZ = D.nz, SIZE = Z1 - Z0;
const I0 = 78, J0 = 111, IN = 110; // 기요미즈데라·야사카탑 둘레만 고해상도 바닥
const inBox = (x, z, m = 0) => x > X0 - m && x < X1 + m && z > Z0 - m && z < Z1 + m;

// ── 높이
const HG = new Float32Array((NX + 1) * (NZ + 1));
{ let k = 0; for (let j = 0; j <= NZ; j++) for (let i = 0, v = 0; i <= NX; i++, k++) { v += D.dh[k]; HG[k] = v / 10; } }
const EL = D.elev, ES = (EL.x1 - EL.x0) / (EL.n - 1);
function elevRaw(x, z) { // GLB 땅과 같은 성긴 표고
  const u = THREE.MathUtils.clamp((x - EL.x0) / ES, 0, EL.n - 1.001), v = THREE.MathUtils.clamp((z - EL.x0) / ES, 0, EL.n - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h = EL.h, k = j * EL.n + i;
  return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + EL.n] * (1 - a) + h[k + EL.n + 1] * a) * b) / 10;
}
for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { // 가장자리에서 GLB 땅과 이어지게
  const x = X0 + i * CELL, z = Z0 + j * CELL, e = 1 - Math.min(1, Math.min(x - X0, X1 - x, z - Z0, Z1 - z) / 60), k = j * (NX + 1) + i;
  HG[k] = HG[k] * (1 - e) + (elevRaw(x, z) + 0.4) * e;
}
export function groundY(x, z) {
  const u = (x - X0) / CELL, v = (z - Z0) / CELL;
  if (u < 0 || v < 0 || u >= NX || v >= NZ) return elevRaw(x, z) + 0.4;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * (NX + 1) + i;
  return (HG[k] * (1 - a) + HG[k + 1] * a) * (1 - b) + (HG[k + NX + 1] * (1 - a) + HG[k + NX + 2] * a) * b;
}

const dpts = (f) => { const o = [[f[0] / 10, f[1] / 10]]; let x = f[0], z = f[1]; for (let i = 2; i < f.length; i += 2) { x += f[i]; z += f[i + 1]; o.push([x / 10, z / 10]); } return o; };
const boxOf = (q) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of q) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } return [a, b, c, d]; };
const ROADS = D.roads.map(([cls, w, lanes, one, layer, f]) => ({ cls, w: w / 10, lanes, one, layer, q: pts(f) }));
const PATHS = D.paths.map(([w, layer, cross, steps, f]) => ({ w: w / 10, layer, cross, steps, q: pts(f) }));
const GREEN = D.green.map(([k, f]) => ({ k, q: pts(f) }));
const PONDS = D.waters.map((f) => ({ q: pts(f) })).filter((w) => w.q.every(([x, z]) => inBox(x, z, -5)));
for (const w of PONDS) { let lo = 1e9; for (const p of w.q) lo = Math.min(lo, groundY(p[0], p[1])); w.y = lo - 0.35; w.box = boxOf(w.q); }
const MIEIDO = [412, -970, 478, -906]; // 지온인 미에이도 자리는 따로 지음
const HOUSES = D.houses.map(([x, z, w, d, a, lv, st]) => { const A = (a * Math.PI) / 1800, c = Math.cos(A), s = Math.sin(A); return { x: x / 10, z: z / 10, w: w / 10, d: d / 10, a: A, c, s, lv, st }; })
  .filter((h) => !(h.x > MIEIDO[0] && h.x < MIEIDO[2] && h.z > MIEIDO[1] && h.z < MIEIDO[3]) && !(Math.hypot(h.x - 320, h.z + 345) < 9));
const corner = (h, u, v) => [h.x + u * h.c + v * h.s, h.z - u * h.s + v * h.c]; // 집 안 좌표 → 세계
for (const h of HOUSES) h.q = [[-h.w / 2, h.d / 2], [h.w / 2, h.d / 2], [h.w / 2, -h.d / 2], [-h.w / 2, -h.d / 2]].map(([u, v]) => corner(h, u, v));
const BLOCKS = D.blocks.map(([id, h, f]) => ({ id, h: h / 10, q: dpts(f) }));
const HERO = Object.values(D.hero).map(pts);
// 묘지 비탈: 기요미즈데라 아래 오타니 묘지, 료젠 고코쿠 신사 묘역
const GRAVES = [[[-30, 268], [70, 252], [215, 262], [330, 246], [372, 300], [340, 380], [200, 392], [60, 384], [10, 330]], [[372, -545], [470, -540], [500, -470], [478, -390], [430, -395], [385, -470]], [[415, -335], [492, -318], [470, -232], [418, -238]]];

// ── 1m 칸 지도: 1 건물, 2 길, 3 연못, 4 산책로
const OW = X1 - X0, OH = Z1 - Z0, OCC = new Uint8Array(OW * OH);
export const occ = (x, z) => { const i = Math.floor(x - X0), j = Math.floor(z - Z0); return i < 0 || j < 0 || i >= OW || j >= OH ? 1 : OCC[j * OW + i]; };
const stampLine = (q, w, v) => { for (const [x, z] of resample(q, 1.5)) for (let j = Math.floor(z - w - Z0); j <= z + w - Z0; j++) for (let i = Math.floor(x - w - X0); i <= x + w - X0; i++) if (i >= 0 && j >= 0 && i < OW && j < OH && Math.hypot(i + 0.5 + X0 - x, j + 0.5 + Z0 - z) <= w) OCC[j * OW + i] = v; };
const stampPoly = (q, v) => { const [a, b, c, d] = boxOf(q); for (let j = Math.max(0, Math.floor(b - Z0)); j <= Math.min(OH - 1, d - Z0); j++) for (let i = Math.max(0, Math.floor(a - X0)); i <= Math.min(OW - 1, c - X0); i++) if (inPoly(i + 0.5 + X0, j + 0.5 + Z0, q)) OCC[j * OW + i] = v; };
for (const p of PATHS) if (!p.layer) stampLine(p.q, p.w / 2 + 0.4, 4);
for (const w of PONDS) stampPoly(w.q, 3);
for (const r of ROADS) if (!r.layer) stampLine(r.q, r.w / 2 + 0.3, 2);
for (const h of HOUSES) stampPoly(h.q, 1);
for (const b of BLOCKS) stampPoly(b.q, 1);
for (const q of HERO) stampPoly(q, 1);
stampPoly([[MIEIDO[0], MIEIDO[1]], [MIEIDO[2], MIEIDO[1]], [MIEIDO[2], MIEIDO[3]], [MIEIDO[0], MIEIDO[3]]], 1);

// 산: 집과 큰길에서 떨어진 비탈. 6m 칸 거리지도로 가려냄
const WILD = new Float32Array((NX + 1) * (NZ + 1));
{
  const far = new Float32Array(WILD.length).fill(99), W = NX + 1;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) for (const [a, b] of [[1, 1], [4, 4], [1, 4], [4, 1]]) { const o = occ(X0 + i * CELL + a, Z0 + j * CELL + b); if (o === 1 || o === 2) far[j * W + i] = 0; }
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const k = j * W + i; if (i) far[k] = Math.min(far[k], far[k - 1] + 6); if (j) far[k] = Math.min(far[k], far[k - W] + 6, i ? far[k - W - 1] + 8.5 : 99, i < NX ? far[k - W + 1] + 8.5 : 99); }
  for (let j = NZ; j >= 0; j--) for (let i = NX; i >= 0; i--) { const k = j * W + i; if (i < NX) far[k] = Math.min(far[k], far[k + 1] + 6); if (j < NZ) far[k] = Math.min(far[k], far[k + W] + 6, i ? far[k + W - 1] + 8.5 : 99, i < NX ? far[k + W + 1] + 8.5 : 99); }
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const k = j * W + i, x = X0 + i * CELL, z = Z0 + j * CELL; WILD[k] = x > 270 && far[k] > 10 && HG[k] > 42 && !GRAVES.some((q) => inPoly(x, z, q)) ? 1 : 0; }
  for (const a of GREEN) if (a.k === 2) { const [x0, z0, x1, z1] = boxOf(a.q); for (let j = Math.max(0, Math.ceil((z0 - Z0) / CELL)); j <= Math.min(NZ, (z1 - Z0) / CELL); j++) for (let i = Math.max(0, Math.ceil((x0 - X0) / CELL)); i <= Math.min(NX, (x1 - X0) / CELL); i++) if (inPoly(X0 + i * CELL, Z0 + j * CELL, a.q)) WILD[j * W + i] = 1; }
}
const wild = (x, z) => { const i = Math.round((x - X0) / CELL), j = Math.round((z - Z0) / CELL); return i >= 0 && j >= 0 && i <= NX && j <= NZ ? WILD[j * (NX + 1) + i] : 0; };

// ── 바닥 그림
function paintGround(x0, z0, size, px, fine) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d'), s = px / size, r = rng(21), T = (q) => { g.beginPath(); q.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); }, F = (q, col) => { T(q); g.closePath(); g.fillStyle = col; g.fill(); };
  const low = document.createElement('canvas');
  low.width = NX + 1; low.height = NZ + 1;
  const lg = low.getContext('2d'), im = lg.createImageData(NX + 1, NZ + 1);
  for (let k = 0; k < WILD.length; k++) { // 산은 낙엽 섞인 흙, 절 마당은 흰 자갈, 동네는 회색 흙바닥
    const v = r() * 10 - 5, i = k % (NX + 1), x = X0 + i * CELL, col = WILD[k] ? [84, 74, 50] : x > 150 ? [144, 135, 116] : [126, 121, 110];
    for (let a = 0; a < 3; a++) im.data[k * 4 + a] = col[a] + v;
    im.data[k * 4 + 3] = 255;
  }
  lg.putImageData(im, 0, 0);
  g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
  g.imageSmoothingEnabled = true;
  g.drawImage(low, X0 - CELL / 2, Z0 - CELL / 2, (NX + 1) * CELL, (NZ + 1) * CELL);
  g.lineJoin = g.lineCap = 'round';
  for (const [k, col] of [[3, '#7f8650'], [1, '#6c7845'], [2, '#5b5636']]) for (const a of GREEN) if (a.k === k) F(a.q, col);
  for (const q of GRAVES) F(q, '#8d897c');
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < px * (fine ? 16 : 9); i++) { const v = r() < 0.5 ? 0 : 255, w = (0.3 + r() * 2.2) * s; g.fillStyle = `rgba(${v},${v},${v},${0.02 + r() * 0.045})`; g.fillRect(r() * px, r() * px, w, w); }
  g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
  for (let i = 0; i < 60000; i++) { const x = x0 + r() * size, z = z0 + r() * size; if (!wild(x, z)) continue; g.fillStyle = ['rgba(150,62,26,.5)', 'rgba(176,112,34,.45)', 'rgba(60,66,34,.5)', 'rgba(120,40,24,.45)'][Math.floor(r() * 4)]; const w = 0.25 + r() * 0.5; g.fillRect(x, z, w, w); } // 낙엽
  const line = (q, w, col) => { T(q); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  for (const p of PATHS) if (!p.layer && !p.cross) line(p.q, p.w + 0.4, '#8f8777');
  for (const p of PATHS) if (!p.layer && !p.cross) line(p.q, p.w, p.steps ? '#989287' : '#a1967f');
  for (const rd of ROADS) if (!rd.layer) line(rd.q, rd.w + (rd.cls === 1 ? 5.6 : 0.7), rd.cls === 1 ? '#a5a198' : '#a9a498');
  for (const cls of [2, 3, 1]) for (const rd of ROADS) if (rd.cls === cls && !rd.layer) line(rd.q, rd.w, cls === 1 ? '#3f4144' : cls === 3 ? '#9a9287' : '#5b5c5e');
  // 돌길: 판석 이음매
  g.lineCap = 'butt';
  const joints = (q, w, gap, col, lw) => { const l = resample(q, gap); g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [bx, bz] = l[i], L = Math.hypot(bx - ax, bz - az) || 1, nx = (-(bz - az) / L) * w * 0.5, nz = ((bx - ax) / L) * w * 0.5; if (bx < x0 || bz < z0 || bx > x0 + size || bz > z0 + size) continue; g.moveTo(bx - nx, bz - nz); g.lineTo(bx + nx, bz + nz); } g.stroke(); };
  for (const rd of ROADS) if (rd.cls === 3 && !rd.layer) { joints(rd.q, rd.w, fine ? 0.62 : 1.8, 'rgba(58,52,46,.55)', fine ? 0.07 : 0.16); for (const o of [-0.25, 0, 0.25]) line(offsetLine(rd.q, o * rd.w), fine ? 0.06 : 0.12, 'rgba(58,52,46,.4)'); for (const e of [-0.46, 0.46]) line(offsetLine(rd.q, e * rd.w), 0.32, '#77716a'); }
  for (const p of PATHS) if (p.steps && !p.layer && fine) joints(p.q, p.w, 0.4, 'rgba(52,46,40,.6)', 0.08);
  // 차선과 건널목
  const deg = new Map(), key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
  for (const rd of ROADS) if (!rd.layer) rd.q.forEach((p, i) => { if (rd.cls === 1) deg.set(key(p), (deg.get(key(p)) || 0) + (i && i < rd.q.length - 1 ? 2 : 1)); });
  const knots = [...deg].filter(([, n]) => n > 2).map(([a]) => a.split(',').map(Number));
  for (const rd of ROADS) {
    if (rd.cls !== 1 || rd.lanes < 2 || rd.layer) continue;
    let run = [];
    for (const p of [...resample(rd.q, 2), null]) {
      if (p && !knots.some((n) => Math.hypot(n[0] - p[0], n[1] - p[1]) < rd.w * 0.5 + 5)) { run.push(p); continue; }
      if (run.length > 4) for (let l = 1; l < rd.lanes; l++) { const mid = !rd.one && l === rd.lanes / 2; g.setLineDash(mid ? [] : [4, 5]); line(offsetLine(run, (l / rd.lanes - 0.5) * (rd.w - 1)), fine ? 0.17 : 0.3, mid ? '#d8a531' : '#dcdcd6'); }
      run = [];
    }
  }
  g.setLineDash([0.55, 0.55]);
  for (const p of PATHS) if (p.cross) for (const a of resample(p.q, 1).reduce((o, q) => { if (occ(q[0], q[1]) === 2) o[o.length - 1].push(q); else if (o[o.length - 1].length) o.push([]); return o; }, [[]])) if (a.length > 2) line(a, 3.4, '#e4e4df');
  g.setLineDash([]);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false;
  return t;
}
function glowMap(x0, z0, size, lamps, wide) {
  const t = canvasTex(1024, 1024, (g) => {
    const s = 1024 / size;
    g.fillStyle = '#040506'; g.fillRect(0, 0, 1024, 1024);
    g.globalCompositeOperation = 'lighter';
    const blob = (x, z, r, c, a) => { const X = (x - x0) * s, Y = (z - z0) * s; if (X < -r * s || Y < -r * s || X > 1024 + r * s || Y > 1024 + r * s) return; const l = g.createRadialGradient(X, Y, 0, X, Y, r * s); l.addColorStop(0, `rgba(${c},${a})`); l.addColorStop(0.45, `rgba(${c},${a * 0.36})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(X - r * s, Y - r * s, 2 * r * s, 2 * r * s); };
    for (const [x, z, r] of wide) blob(x, z, r, '255,214,160', 0.4);
    for (const [x, z] of lamps) blob(x, z, 11, '255,196,128', 0.36);
    for (const rd of ROADS) if (!rd.layer) for (const [x, z] of resample(rd.q, rd.cls === 3 ? 9 : 20)) blob(x, z, rd.cls === 3 ? 8 : 9, '255,190,120', rd.cls === 3 ? 0.2 : 0.1);
  });
  t.flipY = false;
  return t;
}

// ── 무늬
// 마치야 앞면 8가지. 한 장 = 8칸 × 두 층 (한 칸 5.4m, 높이 5.8m)
const NOREN = ['#23395c', '#7a2a24', '#3c5a46', '#d9d2c0', '#4a3a5c', '#23395c', '#8a5a26', '#2b2b2e'], KANJI = ['茶', '漬物', '京菓子', '扇', '陶', '湯葉', '抹茶', '香'];
function machiyaTex(emi) {
  return canvasTex(2048, 512, (g) => {
    const r = rng(33);
    g.fillStyle = emi ? '#000' : '#4a3527'; g.fillRect(0, 0, 2048, 512);
    for (let i = 0; i < 8; i++) {
      const x = i * 256, R = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(x + a, b, w, h); }, wall = ['#d8cbb0', '#c9a878', '#e4ddcc', '#b99a6e', '#d9c7a0', '#e2d8c2', '#c4a67c', '#cdbb9a'][i], glow = ['#ffc873', '#ffb95c', '#ffd08a'][i % 3];
      if (!emi) { R(6, 0, 244, 226, wall); for (let k = 0; k < 40; k++) R(8 + r() * 230, r() * 220, 4 + r() * 22, 2 + r() * 8, `rgba(90,70,45,${r() * 0.08})`); }
      // 2층: 무시코 창(세로 흙살) 또는 살창 + 발
      if (i % 3 === 0) { for (const a of [36, 140]) { R(a, 70, 80, 96, emi ? '#5b3c18' : '#2a221c'); for (let k = 0; k < 7; k++) R(a + 4 + k * 11, 70, 6, 96, emi ? '#000' : wall); } } else {
        R(26, 58, 204, 128, emi ? glow : '#1f2022'); if (emi) { g.globalAlpha = 0.55; R(26, 58, 204, 128, '#000'); g.globalAlpha = 1; }
        for (let k = 0; k < 19; k++) R(28 + k * 11, 58, 4, 128, emi ? '#000' : '#5a3d2b');
        if (i % 3 === 1) { R(30, 54, 94, 96, emi ? '#6a4a1e' : '#b8a06a'); R(132, 54, 94, 96, emi ? '#6a4a1e' : '#b8a06a'); for (let k = 0; k < 24; k++) R(30, 54 + k * 4, 196, 1, emi ? '#000' : 'rgba(70,52,24,.55)'); }
      }
      if (!emi) { R(0, 0, 9, 512, '#2f2219'); R(247, 0, 9, 512, '#2f2219'); R(0, 226, 256, 14, '#2f2219'); R(0, 0, 256, 8, '#2f2219'); }
      // 1층: 가게 문턱, 센본고시(촘촘한 살), 포렴
      const shop = i % 2 === 0, dx = shop ? 14 : 150, dw = shop ? 148 : 88;
      R(dx, 262, dw, 232, emi ? glow : '#31281f');
      if (!emi) for (let k = 0; k < 9; k++) R(dx + 6 + r() * (dw - 30), 340 + r() * 110, 14 + r() * 18, 14 + r() * 26, `hsl(${15 + r() * 60},${30 + r() * 30}%,${34 + r() * 26}%)`);
      else { g.globalAlpha = 0.35; for (let k = 0; k < 9; k++) R(dx + 6 + r() * (dw - 30), 350 + r() * 110, 14 + r() * 18, 14 + r() * 26, '#3a1d08'); g.globalAlpha = 1; }
      const lx = shop ? 172 : 14, lw = shop ? 70 : 128;
      R(lx, 262, lw, 190, emi ? '#7a5222' : '#1d1916'); for (let k = 0; k < lw / 7; k++) R(lx + k * 7, 262, 4, 190, emi ? '#000' : '#6b4630');
      R(lx, 452, lw, 44, emi ? '#000' : '#574232');
      g.globalAlpha = emi ? 0.5 : 1; for (let k = 0; k < 4; k++) R(dx + 3 + (k * (dw - 6)) / 4, 262, (dw - 6) / 4 - 3, 62, NOREN[i]); g.globalAlpha = 1;
      g.fillStyle = i === 3 ? '#3a2c22' : '#f3eee0'; g.font = 'bold 34px "Yu Mincho","Noto Serif JP",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; if (!emi) g.fillText(KANJI[i], x + dx + dw / 2, 294);
      if (!emi) R(0, 496, 256, 16, '#8c867b');
    }
  });
}
// 옆·뒷벽: 아래 그을린 삼나무 판자, 위 흙벽
function sideTex(emi) {
  return canvasTex(512, 512, (g) => {
    const r = rng(44);
    g.fillStyle = emi ? '#000' : '#cdbd9d'; g.fillRect(0, 0, 512, 512);
    if (!emi) { for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(80,62,40,${r() * 0.07})`; g.fillRect(r() * 512, r() * 250, 8 + r() * 50, 3 + r() * 16); } g.fillStyle = '#43342a'; g.fillRect(0, 236, 512, 276); for (let x = 0; x < 512; x += 21) { const v = 48 + r() * 26; g.fillStyle = `rgb(${v + 14},${v + 3},${v - 8})`; g.fillRect(x, 240, 18, 272); } g.fillStyle = '#33271f'; g.fillRect(0, 230, 512, 12); }
    for (const [x, y, w, h, on] of [[70, 70, 96, 92, 1], [340, 84, 74, 70, 0], [120, 312, 88, 84, 0], [372, 300, 60, 96, 1]]) { g.fillStyle = emi ? (on ? '#d99a4c' : '#000') : '#2b2b2c'; g.fillRect(x, y, w, h); g.fillStyle = emi ? '#000' : '#6a4d38'; for (let k = 0; k <= 4; k++) g.fillRect(x + (k * w) / 4 - 2, y, 4, h); g.fillRect(x - 4, y - 5, w + 8, 6); }
  });
}
// 절 벽: 기둥 + 흰 벽 + 살문. 한 장 = 2칸(6m) × 1층
function hallTex(post, panel, emi) {
  return canvasTex(512, 256, (g) => {
    g.fillStyle = emi ? '#000' : panel; g.fillRect(0, 0, 512, 256);
    for (const x of [0, 256]) {
      g.fillStyle = emi ? '#d08a3c' : '#3a2e24'; g.fillRect(x + 34, 64, 188, 176);
      g.fillStyle = emi ? '#000' : x ? '#8d7355' : post;
      for (let k = 0; k <= 12; k++) g.fillRect(x + 34 + k * 15.4, 64, 5, 176);
      for (let k = 0; k <= 8; k++) g.fillRect(x + 34, 64 + k * 22, 188, x ? 5 : 3);
      if (!emi) { g.fillStyle = post; g.fillRect(x - 11, 0, 22, 256); g.fillRect(x + 122, 60, 12, 184); }
    }
    if (!emi) { g.fillStyle = post; g.fillRect(501, 0, 11, 256); g.fillRect(0, 0, 512, 16); g.fillRect(0, 46, 512, 14); g.fillRect(0, 240, 512, 16); }
  });
}
// 노송나무 껍질 지붕(히와다부키)
function hiwadaTex() {
  return canvasTex(256, 256, (g) => {
    const r = rng(55);
    g.fillStyle = '#5b4a3c'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 5) { const v = 62 + r() * 26; g.fillStyle = `rgb(${v + 22},${v + 8},${v - 4})`; g.fillRect(0, y, 256, 3); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '30,22,16' : '150,128,102'},${r() * 0.22})`; g.fillRect(r() * 256, r() * 256, 2 + r() * 8, 2); }
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(92,104,58,.16)'; g.fillRect(r() * 256, r() * 256, 20 + r() * 50, 8 + r() * 18); }
  });
}
function wallStoneTex() { // 비탈 축대
  return canvasTex(512, 512, (g) => {
    const r = rng(66);
    g.fillStyle = '#4c4840'; g.fillRect(0, 0, 512, 512);
    for (let y = 0, h; y < 512; y += h) { h = Math.min(512 - y, 44 + r() * 30); for (let x = 0, w; x < 512; x += w) { w = 46 + r() * 70; if (512 - x - w < 40) w = 512 - x; const v = 112 + r() * 48; g.fillStyle = `rgb(${v + 4},${v},${v - 10})`; g.fillRect(x + 2, y + 2, w - 4, h - 4); g.fillStyle = 'rgba(255,250,235,.1)'; g.fillRect(x + 3, y + 3, w - 7, 3); if (r() < 0.2) { g.fillStyle = 'rgba(78,96,50,.3)'; g.fillRect(x + 3, y + h * 0.4, w - 6, h * 0.55); } } }
  });
}

function clearOld(model, cut) {
  cut(model, /_Landmarks\b/, () => true);
  cut(model, /_Water\b/, (x, y, z) => inBox(x, z) || x > -640); // 산비탈·골목에 뜬 물은 실제로 없음
  cut(model, /_(Terrain|Roads|Sidewalks|Trails|Bridges|Rails|Parking|ParkingLines|Vehicles|Bldgs|Roofs|TreeTrunks|TreeCanopies)\b/, (x, y, z) => inBox(x, z));
  dropCutTrees(model);
  // 구역 밖: 서쪽·북쪽 동네는 초원 대신 시가지 바닥색, 동쪽 산은 그대로
  model.traverse((o) => {
    if (!o.isMesh || !/_Terrain$/.test(o.name || '')) return;
    const p = o.geometry.attributes.position, c = o.geometry.attributes.color;
    if (!c) return;
    for (let i = 0; i < p.count; i++) if (p.getX(i) < 420 && p.getY(i) < 48) { const v = 0.2 + (((p.getX(i) * 7 + p.getZ(i) * 13) | 0) % 5) * 0.006; c.setXYZ(i, v, v * 0.98, v * 0.93); }
    c.needsUpdate = true;
  });
}

// 집 수천 채용: 재질·구역별 배열에 바로 쌓음
function batcher() {
  const bins = new Map();
  let cur = null;
  const B = { bins, use(k) { if (!bins.has(k)) bins.set(k, { p: [], n: [], u: [], c: [] }); cur = bins.get(k); return B; },
    quad(a, b, c, d, u, col) { // a b c d 반시계(앞에서 봤을 때), u = [u0,v0,u1,v1]
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const L = Math.hypot(nx, ny, nz);
      if (L < 1e-5) return;
      nx /= L; ny /= L; nz /= L;
      cur.p.push(...a, ...b, ...c, ...a, ...c, ...d);
      cur.u.push(u[0], u[1], u[2], u[1], u[2], u[3], u[0], u[1], u[2], u[3], u[0], u[3]);
      for (let i = 0; i < 6; i++) { cur.n.push(nx, ny, nz); cur.c.push(col[0], col[1], col[2]); }
    },
    tri(a, b, c, u, col) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz);
      if (L < 1e-5) return;
      cur.p.push(...a, ...b, ...c); cur.u.push(...u);
      for (let i = 0; i < 3; i++) { cur.n.push(nx / L, ny / L, nz / L); cur.c.push(col[0], col[1], col[2]); }
    } };
  return B;
}

export function buildKyoto(model, cut) {
  clearOld(model, cut);
  const DS = { side: THREE.DoubleSide }, M = (name, color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ name: 'Kyo' + name, color, roughness, ...extra });
  const lit = (name, map, color = '#ffffff', extra = {}) => M(name, color, 0.78, { map, emissive: '#ffe2b8', emissiveMap: map, emissiveIntensity: 0, ...extra });
  const two = (name, a, b, extra = {}) => M(name, '#ffffff', 0.8, { map: a, emissive: '#ffffff', emissiveMap: b, emissiveIntensity: 0, ...extra });
  const fac = (name, kind, seed) => { const [map, emi] = facade(kind, seed); return two(name, map, emi, { vertexColors: true }); };
  const px = SMALL ? 2048 : 4096, kawara = tileTex(), VC = { vertexColors: true };
  const mats = {
    ground: M('Ground', '#ffffff', 0.95, { map: paintGround(X0, Z0, SIZE, px, false) }), groundIn: M('GroundIn', '#ffffff', 0.95, { map: paintGround(X0 + I0 * CELL, Z0 + J0 * CELL, CELL * IN, px, true) }),
    machiya: two('Machiya', machiyaTex(false), machiyaTex(true), VC), side: two('HouseSide', sideTex(false), sideTex(true), VC), tileroof: M('HouseRoof', '#ffffff', 0.72, { map: kawara, ...VC, ...DS }), trim: M('HouseTrim', '#ffffff', 0.85, VC), footing: M('Footing', '#ffffff', 0.95, { map: wallStoneTex(), ...VC }),
    tile: fac('Tile', 'tile', 32), strip: fac('Strip', 'strip', 33), brown: fac('Brown', 'brown', 34), white: fac('White', 'white', 36), roof: M('Roof', '#8d8a84', 0.95), shop: two('Shop', shopTex(false), shopTex(true)), concrete: M('Concrete', '#a6a49d', 0.9, DS), asphalt: M('Asphalt', '#46484b', 0.9, DS),
    kawara: M('Kawara', '#ffffff', 0.7, { map: kawara, ...DS }), hiwada: lit('Hiwada', hiwadaTex(), '#ffffff', DS), ridge: M('Ridge', '#3a3d42', 0.75), bark: M('BarkTrim', '#4b392c', 0.85, DS), under: M('EaveUnder', '#6e5138', 0.9, { ...DS, emissive: '#ffb765', emissiveIntensity: 0 }), underRed: M('EaveUnderRed', '#b5482f', 0.85, { ...DS, emissive: '#ff9a5a', emissiveIntensity: 0 }),
    plaster: M('Plaster', '#ece6d8', 0.88, { ...DS, emissive: '#ffe0b0', emissiveIntensity: 0 }), leaf: M('GoldLeaf', '#d9a63e', 0.35, { metalness: 0.7, emissive: '#ffc75f', emissiveIntensity: 0 }), copingstone: M('Coping', '#a8a194', 0.95, DS), rampart: M('Rampart', '#ffffff', 0.95, { map: wallStoneTex(), ...DS }), granite: M('Granite', '#aaa498', 0.9), riser: M('Riser', '#6f6a60', 0.95),
    hallWood: two('HallWood', hallTex('#4f3828', '#e6dfcf', false), hallTex('', '', true)), hallRed: two('HallRed', hallTex('#b9412b', '#efe9dc', false), hallTex('', '', true)), hallDark: two('HallDark', hallTex('#4a3526', '#6d4f37', false), hallTex('', '', true)),
    wood: M('Wood', '#5b4230', 0.88, { emissive: '#ffb469', emissiveIntensity: 0 }), dark: M('DarkWood', '#33271f', 0.85), red: M('Vermilion', '#c2442c', 0.7, { emissive: '#ff7a48', emissiveIntensity: 0 }), white1: M('Kannon', '#e9e7e0', 0.7, { emissive: '#fff1dc', emissiveIntensity: 0 }), bronze: M('Bronze', '#4c5c50', 0.5, { metalness: 0.5 }), deck: M('Deck', '#8f7760', 0.9, { ...DS, emissive: '#ffcf96', emissiveIntensity: 0 }),
    lamp: M('Lamp', '#fff0d2', 0.5, { emissive: '#ffc47a', emissiveIntensity: 0 }), chochin: M('RedLantern', '#c93a26', 0.6, { emissive: '#ff4a22', emissiveIntensity: 0 }), steel: M('Steel', '#4c5257', 0.5, { metalness: 0.4 }), pond: M('Pond', '#33443a', 0.25, { metalness: 0.1 })
  };
  const K = createKit({ mats, tinted: new Set(['tile', 'strip', 'brown', 'white']), noShadow: /ground|pond|coping|asphalt/ }), { overlays, scope, quad, cap, orient, walls, strip, smooth } = K;
  const city = scope('KyotoCity', false), put = city.put, at = (x, y, z, yaw = 0) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const box = (S, mat, F, w, h, d, x, y, z) => { const g = boxAt(w, h, d, x, y, z); if (mat === 'rampart') { const u = g.attributes.uv; for (let i = 0; i < 24; i++) u.setXY(i, (u.getX(i) * (i < 8 ? d : w)) / 6, (u.getY(i) * (i > 7 && i < 16 ? d : h)) / 6); } S.put(mat, g, F); };
  const { skirt, gable, irimoya, wbox, stoneBase } = createRoofKit(box);
  const KAWARA = { tile: 'kawara', trim: 'ridge', ridge: 'ridge', barge: 'dark' }, HIWADA = { tile: 'hiwada', trim: 'bark', ridge: 'bark', barge: 'bark' };
  const lampsAt = [];

  // ── 바닥
  for (const inner of [false, true]) {
    const pos = [], uv = [], nor = [], v = new THREE.Vector3(), x0 = inner ? X0 + I0 * CELL : X0, z0 = inner ? Z0 + J0 * CELL : Z0, S = inner ? CELL * IN : SIZE;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      if ((i >= I0 && i < I0 + IN && j >= J0 && j < J0 + IN) !== inner) continue;
      for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        const x = X0 + (i + a) * CELL, z = Z0 + (j + b) * CELL;
        pos.push(x, HG[(j + b) * (NX + 1) + i + a], z); uv.push((x - x0) / S, (z - z0) / S);
        v.set(groundY(x - 4, z) - groundY(x + 4, z), 8, groundY(x, z - 4) - groundY(x, z + 4)).normalize(); nor.push(v.x, v.y, v.z);
      }
    }
    const g = new THREE.BufferGeometry();
    for (const [n, a, k] of [['position', pos, 3], ['uv', uv, 2], ['normal', nor, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    put(inner ? 'groundIn' : 'ground', g);
  }
  for (const w of PONDS) { // 연못: 바닥보다 조금 위로 물을 채우고 돌로 두름
    let hi = -1e9; for (const p of w.q) hi = Math.max(hi, groundY(p[0], p[1]));
    for (let x = w.box[0]; x < w.box[2]; x += 3) for (let z = w.box[1]; z < w.box[3]; z += 3) if (inPoly(x, z, w.q)) hi = Math.max(hi, groundY(x, z));
    cap(city, 'pond', w.q, hi + 0.12);
    w.q.forEach((a, i) => { const b = w.q[(i + 1) % w.q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), y = Math.min(groundY(a[0], a[1]), groundY(b[0], b[1])); if (L > 0.3) box(city, 'granite', at((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0])), L + 0.3, hi + 0.35 - y + 0.5, 0.7, 0, (hi + 0.35 + y - 0.5) / 2, 0); });
  }

  // ── 돌계단: 지도에 계단으로 적힌 길을 모두 단으로
  const stairs = (S, q, w) => {
    const len = q.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]) : 0), 0), dh = Math.abs(groundY(...q[0]) - groundY(...q[q.length - 1]));
    const l = resample(q, THREE.MathUtils.clamp((len * 0.17) / (dh + 0.01), 0.34, 0.95)), a = offsetLine(l, -w / 2), b = offsetLine(l, w / 2), ys = smooth(l.map(([x, z], i) => Math.max(groundY(x, z), groundY(...a[i]), groundY(...b[i]))), 4); // 폭 안에서 가장 높은 땅에 맞춤
    for (let i = 1; i < l.length; i++) {
      const y0 = ys[i - 1] + 0.1, y1 = ys[i] + 0.1, top = Math.max(y0, y1), A = [a[i - 1], b[i - 1], b[i], a[i]];
      cap(S, 'granite', A, top);
      const k = y1 > y0 ? i - 1 : i, lo = Math.min(y0, y1) - 0.12;
      for (const [p, n] of [[a[k], b[k]], [b[k], a[k]]]) quad(S, 'riser', p, n, lo, top);
      for (const e of [a, b]) for (const [p, n] of [[e[i - 1], e[i]], [e[i], e[i - 1]]]) quad(S, 'granite', p, n, Math.min(top - 0.5, groundY(...p) - 0.3, groundY(...n) - 0.3), top);
    }
    return { l, ys, a, b };
  };
  const SANNEN = [];
  for (const p of PATHS) if (p.steps && !p.layer && p.q.every(([x, z]) => inBox(x, z, -6))) { if (p.w > 4 && p.q[0][1] > 0) SANNEN.push(p); else stairs(city, p.q, p.w); }

  // ── 집
  const TOWN = Array.from({ length: 9 }, () => batcher()), NIGHTHOUSE = [], hang = [];
  const TINT = [[1, 1, 1], [0.86, 0.82, 0.78], [1, 0.93, 0.84], [0.78, 0.72, 0.68], [0.94, 0.9, 0.9]], RT = [[1, 1, 1], [1.18, 1.18, 1.2], [0.86, 0.88, 0.92], [1.3, 1.26, 1.2], [1.08, 1.02, 0.96]], DW = [0.2, 0.13, 0.09], WHITE = [1, 1, 1];
  const house = (h, seed) => {
    const r = rng(seed), third = (v, n) => THREE.MathUtils.clamp(Math.floor((v / n) * 3), 0, 2), B = TOWN[third(h.z - Z0, OH) * 3 + third(h.x - X0, OW)], tint = TINT[Math.floor(r() * 5)], rt = RT[Math.floor(r() * 5)];
    const P = (u, y, v) => [h.x + u * h.c + v * h.s, y, h.z - u * h.s + v * h.c], ph = h.q.map(([x, z]) => groundY(x, z)), y0 = (ph[0] + ph[1]) / 2 + 0.05, lo = Math.min(...ph) - 0.4;
    const parts = h.d > 11 && h.d > h.w * 1.15 ? [[h.d / 2 - 8.6, h.d / 2, true]] : [[-h.d / 2, h.d / 2, true]];
    for (let v = parts[0][0]; v > -h.d / 2 + 0.5;) { const n = Math.max(-h.d / 2, v - 9.5); parts.push([n < -h.d / 2 + 3 ? -h.d / 2 : n, v, false]); v = parts[parts.length - 1][0]; }
    const H0 = h.lv > 1 ? 5.3 + r() * 0.7 : 3.1 + r() * 0.4, street = h.st === 1, v0 = Math.floor(r() * 8), wx = h.w / 2;
    if (y0 - lo > 0.7) { B.use('footing'); h.q.forEach((a, i) => { const b = h.q[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]); B.quad([a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], y0 + 0.1, b[1]], [a[0], y0 + 0.1, a[1]], [0, lo / 6, L / 6, y0 / 6], WHITE); }); }
    for (const [za, zb, front] of parts) {
      const H = y0 + H0 - (front ? 0 : 0.5 + r() * 0.8), dd = zb - za, along = front || h.w > dd * 0.8, run = (along ? dd : h.w) / 2, rise = Math.min(3.4, run * (0.42 + r() * 0.06)), o = 0.55, g = 0.3, zm = (za + zb) / 2, vt = H0 > 4.5 ? 1 : 0.53, sc = 5.8;
      // 벽
      if (front && street) { const n = Math.max(1, Math.round(h.w / 5.4)), cut1 = h.w < 4 ? h.w / 5.4 : n; B.use('machiya').quad(P(-wx, y0, zb), P(wx, y0, zb), P(wx, H, zb), P(-wx, H, zb), [v0 / 8, 0, (v0 + cut1) / 8, vt], tint); } else if (front) B.use('side').quad(P(-wx, y0, zb), P(wx, y0, zb), P(wx, H, zb), P(-wx, H, zb), [v0 * 0.3, 0, v0 * 0.3 + h.w / sc, vt], tint);
      B.use('side');
      B.quad(P(wx, y0, za), P(-wx, y0, za), P(-wx, H, za), P(wx, H, za), [0, 0, h.w / sc, vt], tint);
      B.quad(P(wx, y0, zb), P(wx, y0, za), P(wx, H, za), P(wx, H, zb), [0.2, 0, 0.2 + dd / sc, vt], tint);
      B.quad(P(-wx, y0, za), P(-wx, y0, zb), P(-wx, H, zb), P(-wx, H, za), [0.5, 0, 0.5 + dd / sc, vt], tint);
      if (along) { B.tri(P(wx, H, zb), P(wx, H, za), P(wx, H + rise, zm), [0, 0.8, 0.5, 0.8, 0.25, 0.99], tint); B.tri(P(-wx, H, za), P(-wx, H, zb), P(-wx, H + rise, zm), [0, 0.8, 0.5, 0.8, 0.25, 0.99], tint); } else { B.tri(P(-wx, H, zb), P(wx, H, zb), P(0, H + rise, zb), [0, 0.8, 0.5, 0.8, 0.25, 0.99], tint); B.tri(P(wx, H, za), P(-wx, H, za), P(0, H + rise, za), [0, 0.8, 0.5, 0.8, 0.25, 0.99], tint); }
      // 지붕: 두 비탈 + 처마 끝 + 용마루
      const k = rise / run, e = H - k * o + 0.12, top = H + rise + 0.12, len = (along ? h.w / 2 : dd / 2) + g, sl = Math.hypot(run + o, rise + k * o) / 2.4, Q = along ? (s, t, y) => P(s, y, zm + t) : (s, t, y) => P(t, y, zm - s);
      for (const s of [1, -1]) {
        const A = Q(-len * s, (run + o) * s, e), b = Q(len * s, (run + o) * s, e), c = Q(len * s, 0, top), d = Q(-len * s, 0, top), dn = (p) => [p[0], p[1] - 0.2, p[2]];
        B.use('tileroof').quad(A, b, c, d, [0, 0, (2 * len) / 2.4, sl], rt);
        B.use('trim').quad(dn(A), dn(b), b, A, [0, 0, 1, 1], DW); B.quad(dn(b), dn(c), c, b, [0, 0, 1, 1], DW); B.quad(dn(d), dn(A), A, d, [0, 0, 1, 1], DW);
      }
      const RG = [rt[0] * 0.075, rt[1] * 0.08, rt[2] * 0.09], rw = 0.2, a1 = Q(-len, rw, top - 0.08), b1 = Q(len, rw, top - 0.08), a2 = Q(-len, -rw, top - 0.08), b2 = Q(len, -rw, top - 0.08), up = (p) => [p[0], p[1] + 0.38, p[2]];
      B.use('trim').quad(a1, b1, up(b1), up(a1), [0, 0, 1, 1], RG); B.quad(b2, a2, up(a2), up(b2), [0, 0, 1, 1], RG); B.quad(up(a1), up(b1), up(b2), up(a2), [0, 0, 1, 1], RG); B.quad(b1, b2, up(b2), up(b1), [0, 0, 1, 1], RG); B.quad(a2, a1, up(a1), up(a2), [0, 0, 1, 1], RG);
      // 1층 처마(히사시)
      if (front && street && h.lv > 1) {
        const yh = y0 + 3.05, A = P(-wx - 0.1, yh - 0.42, zb + 1.05), b = P(wx + 0.1, yh - 0.42, zb + 1.05), c = P(wx + 0.1, yh, zb), d = P(-wx - 0.1, yh, zb), dn = (p) => [p[0], p[1] - 0.14, p[2]];
        B.use('tileroof').quad(A, b, c, d, [0, 0, h.w / 2.4, 0.46], rt); B.use('trim').quad(dn(A), dn(b), b, A, [0, 0, 1, 1], DW);
        if (h.w > 3.4 && r() < 0.3) hang.push([...P(wx * 0.62, yh - 0.95, zb + 0.72), r() < (h.x < -150 ? 0.75 : 0.2)]);
      }
    }
  };
  const temple = (S, h, wall = 'hallWood', st = KAWARA, F = at(h.x, Math.max(...h.q.map(([x, z]) => groundY(x, z))) + 0.05, h.z, h.a)) => {
    const m = Math.min(h.w, h.d), H = THREE.MathUtils.clamp(2.6 + m * 0.13, 2.8, 6.4), lo = Math.min(...h.q.map(([x, z]) => groundY(x, z))) - F.elements[13] - 0.5, w = h.w * 0.86, d = h.d * 0.86;
    box(S, 'granite', F, h.w * 0.94, 0.55 - lo, h.d * 0.94, 0, (0.55 + lo) / 2, 0);
    wbox(S, wall, F, w, d, 0.5, H + 0.3, 6, 4.4);
    if (m < 5) gable(S, F, h.w * 1.02, h.d * 1.05, H, m * 0.36, st, 0.4); else irimoya(S, F, h.w * 1.06, h.d * 1.06, H, Math.min(9, m * 0.4), st, 0.35 + m * 0.02, 8, 2);
  };
  HOUSES.forEach((h, i) => {
    if (h.st === 2 && Math.min(h.w, h.d) > 3) { const shrine = h.x > -110 && h.x < 60 && h.z > -800 && h.z < -690; temple(city, h, shrine ? 'hallRed' : 'hallWood', shrine || (h.x > 560 && h.z > 160 && h.z < 270) ? HIWADA : KAWARA); return; }
    if (h.st === 3) { const y = Math.max(...h.q.map(([x, z]) => groundY(x, z))), F = at(h.x, y, h.z, h.a); for (const s of [-1, 1]) for (const t of [-1, 1]) box(city, 'wood', F, 0.26, 3.6, 0.26, s * h.w * 0.4, 1.3, t * h.d * 0.4); gable(city, F, h.w + 0.4, h.d + 0.4, 2.9, Math.min(3, h.d * 0.3), KAWARA, 0.3); return; }
    house(h, i * 7919 + 13);
  });
  // 현대 건물: 교토 경관 규제처럼 낮고 차분한 색
  const MAIN = ROADS.filter((r) => r.cls === 1 && !r.layer).flatMap((r) => resample(r.q, 6)), nearMain = (x, z, d) => MAIN.some((p) => Math.abs(p[0] - x) < d && Math.abs(p[1] - z) < d);
  const WALLS = [[0.9, 0.82, 0.7], [0.78, 0.7, 0.62], [0.92, 0.9, 0.86], [0.66, 0.58, 0.52], [0.84, 0.8, 0.74]];
  for (const b of BLOCKS) {
    const r = rng(b.id % 99991), q = orient(b.q), bb = boxOf(q), cx = (bb[0] + bb[2]) / 2, cz = (bb[1] + bb[3]) / 2;
    let lo = 1e9, av = 0; for (const p of q) { const y = groundY(p[0], p[1]); lo = Math.min(lo, y); av += y / q.length; }
    K.tint = WALLS[Math.floor(r() * WALLS.length)];
    const y1 = av + b.h, shop = b.h > 8 && nearMain(cx, cz, 32) && r() < 0.6 ? 4 : 0;
    if (shop) walls(city, 'shop', q, av, av + shop, 4.4, 0.5, 0);
    walls(city, ['tile', 'white', 'strip', 'brown', 'tile', 'brown'][Math.floor(r() * 6)], q, av + shop, y1 + 0.7, BAY, FLOOR, Math.floor(r() * 8));
    if (lo < av - 0.05) walls(city, 'concrete', q, lo - 0.5, av);
    cap(city, 'roof', q, y1);
    const w = Math.min(bb[2] - bb[0], bb[3] - bb[1]);
    if (w > 8) for (let k = 0; k < 2; k++) { const x = cx + (r() - 0.5) * w * 0.4, z = cz + (r() - 0.5) * w * 0.4; if (inPoly(x, z, q)) put('concrete', boxAt(2.5 + r() * 3, 2, 2 + r() * 3, x, y1 + 1, z)); }
  }
  K.tint = [1, 1, 1];

  // ── 명소 도구
  // 겹지붕 문루(로몬): 아래층 기둥·널문, 가운데 난간 마루, 위층, 지붕. F 앞면 = +z
  const romon = (S, F, w, d, H, st, red, baysX = 3, both = false) => {
    const P = red ? 'red' : 'wood', wall = red ? 'hallRed' : 'hallDark', u = red ? 'underRed' : 'under', h1 = H * (both ? 0.33 : 0.4), bw = w * 0.74, bd = d * 0.62;
    box(S, 'granite', F, w * 0.92, 1.4, d * 0.92, 0, 0, 0);
    for (let i = 0; i <= baysX; i++) for (const z of [-bd / 2, 0, bd / 2]) S.put(P, new THREE.CylinderGeometry(w * 0.021 + 0.1, w * 0.021 + 0.12, h1, 10).translate((i / baysX - 0.5) * bw, h1 / 2 + 0.6, z), F);
    const side = Math.max(1, Math.floor(baysX / 3)); // 양 끝 칸은 금강역사 방, 가운데는 뚫림
    for (const s of [-1, 1]) { const cw = (bw * side) / baysX; box(S, red ? 'plaster' : 'dark', F, cw - 0.3, h1 * 0.92, bd - 0.4, s * (bw / 2 - cw / 2), h1 / 2 + 0.6, 0); for (let k = 0; k < 7; k++) for (const t of [-1, 1]) box(S, P, F, 0.12, h1 * 0.7, 0.14, s * (bw / 2 - cw / 2) + (k / 6 - 0.5) * (cw - 0.6), h1 * 0.42 + 0.6, t * (bd / 2 - 0.1)); }
    box(S, P, F, bw + 0.6, 0.55, bd + 0.6, 0, h1 + 0.6, 0);
    for (const z of [-1, 1]) for (let i = 0; i <= baysX * 2; i++) box(S, P, F, 0.34, 0.7, 0.9, (i / (baysX * 2) - 0.5) * bw, h1 + 1.1, z * (bd / 2 + 0.35)); // 공포
    if (both) { skirt(S, F, w, d, bw * 0.92, bd * 0.9, h1 + 1.2, h1 + 3.6, 0.8, st); }
    const y2 = h1 + (both ? 3.7 : 1.6), h2 = H * 0.66;
    box(S, P, F, bw + 1.9, 0.28, bd + 1.9, 0, y2, 0);
    for (const s of [-1, 1]) for (const yy of [0.55, 0.95]) { box(S, P, F, bw + 1.9, 0.12, 0.12, 0, y2 + yy, s * (bd / 2 + 0.88)); box(S, P, F, 0.12, 0.12, bd + 1.9, s * (bw / 2 + 0.88), y2 + yy, 0); }
    wbox(S, wall, F, bw * 0.94, bd * 0.92, y2, h2 + 0.5, 6, 4.2);
    for (const z of [-1, 1]) for (let i = 0; i <= baysX * 2; i++) box(S, P, F, 0.34, 0.8, 1.1, (i / (baysX * 2) - 0.5) * bw * 0.94, h2 + 0.1, z * (bd / 2 + 0.3));
    box(S, u, F, w * 0.9, 0.15, d * 0.86, 0, h2 + 0.5, 0);
    irimoya(S, F, w * 1.06, d * 1.08, h2 + 0.2, H - h2, st, 0.9);
  };
  // 목탑: 층마다 벽·난간·처마, 꼭대기 쇠탑 장식(상륜)
  const pagoda = (S, F, { n, eave, body, y, step, roofH, top, st, red }) => {
    const P = red ? 'red' : 'wood', wall = red ? 'hallRed' : 'hallWood';
    box(S, 'granite', F, body[0] + 3.4, 1.6, body[0] + 3.4, 0, 0.2, 0);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), b = body[0] + (body[1] - body[0]) * t, e = eave[0] + (eave[1] - eave[0]) * t, f = i ? y + (i - 1) * step + roofH * 0.8 : 1, ey = y + i * step, last = i === n - 1;
      wbox(S, wall, F, b, b, f, ey + 0.4, b / 1.5, 9, false);
      for (const s of [-1, 1]) for (const k of [-0.5, -0.17, 0.17, 0.5]) { box(S, P, F, 0.34, ey - f + 0.2, 0.34, k * b, (ey + f) / 2, s * b * 0.5); box(S, P, F, 0.34, ey - f + 0.2, 0.34, s * b * 0.5, (ey + f) / 2, k * b); box(S, P, F, 0.4, 0.8, (e - b) * 0.36, k * b, ey - 0.25, s * (b / 2 + (e - b) * 0.16)); box(S, P, F, (e - b) * 0.36, 0.8, 0.4, s * (b / 2 + (e - b) * 0.16), ey - 0.25, k * b); }
      if (i) for (const s of [-1, 1]) for (const yy of [0.35, 0.75]) { box(S, P, F, b + 1.5, 0.1, 0.1, 0, f + yy, s * (b / 2 + 0.7)); box(S, P, F, 0.1, 0.1, b + 1.5, s * (b / 2 + 0.7), f + yy, 0); }
      const nb = last ? 0.5 : body[0] + (body[1] - body[0]) * ((i + 1) / (n - 1)) + 1.2;
      skirt(S, F, e, e, nb, nb, ey, ey + (last ? roofH * 2.1 : roofH), 0.75, st, 10, 4);
      if (!last) for (const s of [-1, 1]) for (const k of [-1, 1]) S.put('leaf', new THREE.CylinderGeometry(0.09, 0.16, 0.42, 6).translate(s * e * 0.505, ey + 0.35, k * e * 0.505), F); // 풍경
    }
    const s0 = y + (n - 1) * step + roofH * 2.1 - 0.2, sh = top - s0;
    box(S, 'bronze', F, 1.2, 0.8, 1.2, 0, s0 + 0.4, 0); S.put('bronze', new THREE.CylinderGeometry(0.09, 0.14, sh, 8).translate(0, s0 + sh / 2, 0), F);
    for (let k = 0; k < 9; k++) S.put('bronze', new THREE.TorusGeometry(0.72 - k * 0.045, 0.1, 6, 16).rotateX(Math.PI / 2).translate(0, s0 + sh * (0.22 + k * 0.062), 0), F);
    S.put('leaf', new THREE.SphereGeometry(0.28, 10, 8).translate(0, top - 0.3, 0), F); S.put('leaf', new THREE.SphereGeometry(0.22, 10, 8).translate(0, top - 1.1, 0), F);
  };
  const torii = (S, F, w, h, mat = 'granite') => { for (const s of [-1, 1]) S.put(mat, new THREE.CylinderGeometry(w * 0.055, w * 0.07, h, 14).rotateZ(s * 0.03).translate((s * w) / 2, h / 2, 0), F); box(S, mat, F, w * 1.5, h * 0.08, w * 0.13, 0, h * 1.0, 0); box(S, mat, F, w * 1.24, h * 0.06, w * 0.09, 0, h * 0.8, 0); box(S, mat, F, w * 0.09, h * 0.14, w * 0.07, 0, h * 0.9, 0); };
  const fit = (x, z, r = 5) => Math.max(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => groundY(x + a, z + b)));

  // ── 기요미즈데라 본당과 무대: 못 없이 짜 맞춘 기둥이 13m 아래 비탈에서 받침
  {
    const S = scope('KyotoStage', true), posts = scope('KyotoStagePosts', false), yaw = 0.161, y = 86.9, F = at(590.15, y, 201.6, yaw), W2 = (u, v) => [590.15 + u * Math.cos(yaw) + v * Math.sin(yaw), 201.6 - u * Math.sin(yaw) + v * Math.cos(yaw)], G = F.clone().multiply(at(0, 0, 15.6));
    box(S, 'deck', F, 37.6, 0.4, 37, 0, -0.2, 18.5); box(S, 'deck', F, 19, 0.4, 5.6, 0, -0.2, 39.6);
    wbox(S, 'hallDark', G, 32, 25, 0, 6.6, 6, 6.6);
    skirt(S, G, 41, 33, 12.5, 1.6, 6.1, 17.4, 1.3, HIWADA, 18, 8);
    box(S, 'bark', G, 14, 1.3, 1.5, 0, 17.7, 0); for (const s of [-1, 1]) box(S, 'bark', G, 0.7, 2.1, 1.9, s * 6.9, 17.8, 0);
    for (let k = 0; k < 6; k++) box(S, 'leaf', G, 0.5, 0.5, 1.56, (k - 2.5) * 2.2, 17.75, 0);
    skirt(S, G, 41.5, 34, 33, 25.6, 4.6, 6.4, 0.5, HIWADA, 12, 3); // 아래 겹처마(모코시)
    for (const s of [-1, 1]) { // 무대 양옆 날개채: 앞(남쪽)으로 박공
      const N = F.clone().multiply(at(s * 13.3, 0, 29.6));
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) box(S, 'wood', N, 0.5, 5, 0.5, a * 4.6, 2.5, b * 5.4);
      irimoya(S, N, 12.6, 15.6, 4.7, 6.2, HIWADA, 0.8, 12, 4);
    }
    // 난간
    const rail = (a, b) => { const A = W2(...a), B = W2(...b), L = Math.hypot(B[0] - A[0], B[1] - A[1]), R = at((A[0] + B[0]) / 2, y, (A[1] + B[1]) / 2, -Math.atan2(B[1] - A[1], B[0] - A[0])); for (const h of [0.45, 0.8, 1.15]) box(S, 'wood', R, L + 0.4, 0.14, 0.14, 0, h, 0); for (let i = 0; i <= Math.round(L / 1.9); i++) box(S, 'wood', R, 0.2, 1.35, 0.2, (i / Math.round(L / 1.9) - 0.5) * L, 0.6, 0); };
    for (const [a, b] of [[[-18.6, 36.9], [-9.4, 36.9]], [[-9.4, 36.9], [-9.4, 42.2]], [[-9.4, 42.2], [9.4, 42.2]], [[9.4, 42.2], [9.4, 36.9]], [[9.4, 36.9], [18.6, 36.9]], [[-18.6, 24], [-18.6, 36.9]], [[18.6, 24], [18.6, 36.9]]]) rail(a, b);
    // 받침 기둥과 가로 꿸대
    const xs = [-18, -13.6, -9.1, -5.5, -1.8, 1.8, 5.5, 9.1, 13.6, 18], zs = [15, 19.5, 24, 28.5, 32.6, 36.6, 39.3, 41.9], bot = (u, v) => groundY(...W2(u, v)) - y;
    for (const v of zs) for (const u of xs) { if (v > 37 && Math.abs(u) > 9.2) continue; const b = bot(u, v) - 0.6; if (b > -1) continue; posts.put('wood', new THREE.CylinderGeometry(0.36, 0.42, -b - 0.4, 8).translate(u, (b - 0.4) / 2, v), F); }
    for (let h = -1.1; h > -16; h -= 2.3) {
      for (const v of zs) { const on = xs.filter((u) => (v < 37 || Math.abs(u) < 9.2) && bot(u, v) < h - 0.3); if (on.length > 1) box(posts, 'wood', F, on[on.length - 1] - on[0] + 1.4, 0.42, 0.24, (on[0] + on[on.length - 1]) / 2, h, v); }
      for (const u of xs) { const on = zs.filter((v) => (v < 37 || Math.abs(u) < 9.2) && bot(u, v) < h - 0.3); if (on.length > 1) box(posts, 'wood', F, 0.24, 0.42, on[on.length - 1] - on[0] + 1.4, u, h - 0.5, (on[0] + on[on.length - 1]) / 2); }
    }
    lampsAt.push(W2(-10, 44), W2(10, 44), W2(0, 48));
  }

  // ── 인왕문·서문·삼중탑·종루
  {
    const S = scope('KyotoNiomon', true), yf = Math.atan2(-0.909, -0.416);
    romon(S, at(441.2, fit(441, 152, 3), 152.7, yf), 15.7, 11.8, 14.2, HIWADA, true);
    romon(S, at(467.3, fit(467, 185, 3), 185.6, yf + 0.04), 12.6, 9.8, 11.4, HIWADA, true);
    pagoda(S, at(486.6, fit(486, 191, 4), 193, -0.33), { n: 3, eave: [12.6, 11], body: [6.2, 5.1], y: 6.4, step: 6.3, roofH: 2.5, top: 30.6, st: KAWARA, red: true });
    const B = at(468.6, fit(468, 162, 3), 162.4, -0.42); for (const s of [-1, 0, 1]) for (const t of [-1, 1]) box(S, 'red', B, 0.5, 5, 0.5, s * 3, 2.4, t * 2.6); irimoya(S, B, 11, 10, 4.9, 4.4, KAWARA, 0.7, 10, 3); S.put('bronze', new THREE.CylinderGeometry(0.75, 0.95, 2.3, 14).translate(0, 3, 0), B);
  }

  // ── 산넨자카: 46단 돌계단과 손잡이
  {
    const S = scope('KyotoSannen', true);
    for (const p of SANNEN) { const t = stairs(S, p.q, p.w); t.l.forEach(([x, z], i) => { if (i % 5 === 0) put('steel', boxAt(0.07, 1, 0.07, x, t.ys[i] + 0.6, z)); if (i % 5 === 0 && t.l[i + 5]) { const n = t.l[i + 5]; quad(city, 'concrete', [x, z], n, t.ys[i] + 1.05, t.ys[i] + 1.12, 0, 1, 0, 1, t.ys[i + 5] + 1.05, t.ys[i + 5] + 1.12); } }); }
  }

  // ── 야사카탑(호칸지): 46m, 칠하지 않은 나무와 기와
  pagoda(scope('KyotoYasakaPagoda', true), at(68, fit(68, -195, 5), -195.6, -0.03), { n: 5, eave: [13.6, 10.4], body: [6.6, 4.9], y: 7, step: 6.1, roofH: 2.5, top: 46, st: KAWARA, red: false });

  // ── 야사카 신사: 시조 거리 끝 서루문, 춤추는 전각(등롱), 본전, 남루문
  {
    const S = scope('KyotoYasakaShrine', true), gy = fit(-86, -771, 3);
    romon(S, at(-88.4, gy, -771.4, -Math.PI / 2 - 0.05), 12.4, 8.6, 11.6, HIWADA, true);
    for (const s of [-1, 1]) { const F = at(-87.8, gy, -771.4 + s * 10.6, -Math.PI / 2 - 0.05); wbox(S, 'hallRed', F, 8.4, 4, 0.2, 3.8, 6, 3.6); gable(S, F, 9.2, 6.6, 3.6, 2.1, HIWADA, 0.4); }
    romon(S, at(1, fit(1, -700, 3), -700.6, 0.08), 15, 9.6, 11.6, HIWADA, true);
    const m = at(3.4, fit(3, -734, 5), -733.8, 0.08); // 무전
    box(S, 'granite', m, 13, 1.6, 12, 0, 0.1, 0); for (const s of [-1, -0.34, 0.34, 1]) for (const t of [-1, -0.34, 0.34, 1]) if (Math.abs(s) === 1 || Math.abs(t) === 1) box(S, 'wood', m, 0.4, 4.4, 0.4, s * 4.8, 3, t * 4.4);
    irimoya(S, m, 14.5, 13.4, 5, 5.4, HIWADA, 0.9);
    for (let k = 0; k < 3; k++) for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { S.put('lamp', new THREE.CylinderGeometry(0.26, 0.26, 0.72, 7).translate((i - 5.5) * 0.86, 4.7 - k * 0.86, s * 4.75), m); S.put('lamp', new THREE.CylinderGeometry(0.26, 0.26, 0.72, 7).translate(s * 5.15, 4.7 - k * 0.86, (i - 5.5) * 0.78), m); }
    const h = at(6.4, fit(6, -762, 10), -763, 0.08); // 본전
    box(S, 'granite', h, 32, 1.4, 25, 0, 0.1, 0); wbox(S, 'hallRed', h, 27, 19, 0.8, 6.8, 6, 6); irimoya(S, h, 34, 27, 6.4, 10, HIWADA, 1.2);
    irimoya(S, h.clone().multiply(at(0, 0, 13.4)), 13, 7.4, 5, 3.6, HIWADA, 0.7, 10, 3); for (const s of [-1, 1]) for (const t of [0.4, 1]) box(S, 'red', h, 0.45, 4.6, 0.45, s * t * 4.6, 2.9, 15.8);
    torii(S, at(-1.5, groundY(-1, -672), -672, 0.06), 6.8, 9.4);
  }

  // ── 지온인 산몬: 높이 24m, 앞으로 넓은 돌계단
  {
    const S = scope('KyotoSanmon', true), yf = Math.atan2(-0.977, -0.215), y = fit(302, -889, 6), F = at(301.9, y, -889.3, yf);
    romon(S, F, 38, 24.4, 24, KAWARA, false, 5, true);
    for (const s of [-1, 1]) { const N = F.clone().multiply(at(s * 23.4, 0, 0)); box(S, 'granite', N, 8.6, 1.4, 11, 0, 0, 0); wbox(S, 'hallDark', N, 6.6, 8.6, 0.6, 5.4, 6, 4.6); gable(S, N, 9.4, 11.4, 5.2, 3.6, KAWARA, 0.5); }
    const lo = groundY(301.9 - 0.977 * 26, -889.3 - 0.215 * 26) - y, n = Math.max(4, Math.round(-lo / 0.2)); for (let k = 0; k < n; k++) box(S, 'granite', F, 30, 0.6, 0.46, 0, 0.3 - k * 0.2, 11.6 + k * 0.42);
    // 미에이도(어영당)
    const h = at(444.6, fit(445, -937, 20), -937.6, 0.06); box(city, 'granite', h, 56, 2.4, 50, 0, 0.1, 0); wbox(city, 'hallWood', h, 45, 36, 1.2, 9, 6, 7.6); irimoya(city, h, 60, 52, 8.4, 18.5, KAWARA, 1.8);
  }

  // ── 료젠 관음: 24m 흰 좌상 (서쪽을 봄)
  {
    const F = at(320, fit(320, -345, 6), -345, -Math.PI / 2), W = (g) => put('white1', g, F);
    box(city, 'hallWood', F, 16, 6, 13, 0, 3, 0); W(new THREE.CylinderGeometry(6.6, 7.4, 1.4, 24).translate(0, 6.6, 0));
    W(new THREE.LatheGeometry([[0, 0], [6.2, 0], [6.4, 1.2], [5.2, 2.6], [3.6, 4.6], [3.3, 7], [3.5, 9], [2.6, 10.4], [1.1, 11], [1.05, 11.6], [0, 11.6]].map(([a, b]) => new THREE.Vector2(a, b)), 24).scale(1, 1, 0.78).translate(0, 7.2, 0));
    W(new THREE.SphereGeometry(1.75, 20, 16).scale(0.92, 1.18, 0.95).translate(0, 20.2, 0.3)); W(new THREE.SphereGeometry(2.3, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(1, 1.3, 0.95).translate(0, 20.6, -0.45)); W(new THREE.ConeGeometry(0.9, 2, 12).translate(0, 23.3, -0.2));
    for (const s of [-1, 1]) { W(new THREE.CapsuleGeometry(1, 4.4, 6, 12).rotateZ(s * 0.32).rotateX(-0.35).translate(s * 3, 13.2, 1.2)); W(new THREE.SphereGeometry(2.4, 14, 10).scale(1.5, 0.62, 1.2).translate(s * 3, 8.8, 2.2)); }
  }

  // ── 고조 고가도로
  {
    const L = ROADS.filter((r) => r.layer && r.cls === 1).map((r) => ({ w: r.w, q: r.q }));
    for (let hit = true; hit;) { hit = false; out: for (const a of L) for (const b of L) { const e = a.q[a.q.length - 1]; if (a !== b && Math.hypot(e[0] - b.q[0][0], e[1] - b.q[0][1]) < 0.5) { a.q = [...a.q, ...b.q.slice(1)]; L.splice(L.indexOf(b), 1); hit = true; break out; } } }
    for (const l of L) {
      const q = resample(l.q, 6), n = q.length - 1; if (n < 6 || !q.some(([x, z]) => inBox(x, z, -20))) continue;
      const ys = smooth(q.map(([x, z], i) => groundY(x, z) + 0.2 + 6.4 * THREE.MathUtils.smoothstep(Math.min(i, n - i + 4) * 6, 0, 70)), 5), w = l.w + 1.2;
      strip(city, 'asphalt', q, ys, w, 8); strip(city, 'concrete', q, ys.map((v) => v - 1), w, 8);
      for (const s of [-w / 2, w / 2]) { const e = offsetLine(q, s); for (let i = 1; i <= n; i++) quad(city, 'concrete', e[i - 1], e[i], ys[i - 1] - 1, ys[i - 1] + 0.9, 0, 1, 0, 1, ys[i] - 1, ys[i] + 0.9); }
      q.forEach((p, i) => { const g = groundY(p[0], p[1]); if (i % 4 === 2 && ys[i] - g > 3) put('concrete', boxAt(1.5, ys[i] - g, 1.5, p[0], (ys[i] - 1 + g) / 2, p[1])); });
    }
  }

  // ── 등불·가로등·묘석·나무
  const r = rng(77), used = new Map();
  const free = (x, z, d) => { const cx = Math.floor(x / 6), cz = Math.floor(z / 6); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const u of used.get(`${cx + a},${cz + b}`) || []) if (Math.hypot(u[0] - x, u[1] - z) < d) return false; const k = `${cx},${cz}`; if (!used.has(k)) used.set(k, []); used.get(k).push([x, z]); return true; };
  const andon = (x, z) => { const y = groundY(x, z); put('dark', boxAt(0.12, 1.5, 0.12, x, y + 0.75, z)); put('lamp', boxAt(0.34, 0.5, 0.34, x, y + 1.75, z)); put('dark', boxAt(0.46, 0.08, 0.46, x, y + 2.04, z)); lampsAt.push([x, z]); };
  for (const rd of ROADS) if (rd.cls === 3 && !rd.layer) for (const s of [-1, 1]) offsetLine(resample(rd.q, 17), s * (rd.w / 2 + 0.15)).forEach(([x, z], i) => { if (inBox(x, z, -6) && i % 2 === (s > 0 ? 0 : 1) && occ(x, z) !== 1 && free(x, z, 7)) andon(x, z); });
  for (const p of PATHS) if (!p.layer && !p.cross && p.q[0][0] > 380 && p.q[0][1] > 60 && p.q[0][1] < 330) offsetLine(resample(p.q, 15), p.w / 2 + 0.3).forEach(([x, z]) => { if (inBox(x, z, -6) && occ(x, z) !== 1 && free(x, z, 8)) andon(x, z); });
  const street = [];
  for (const rd of ROADS) if (rd.cls === 1 && !rd.layer) for (const s of [-1, 1]) offsetLine(resample(rd.q, 14), s * (rd.w / 2 + 1.5)).forEach(([x, z], i) => { if (!inBox(x, z, -8) || [1, 2].includes(occ(x, z)) || !free(x, z, 9)) return; if (i % 3 === 0) { const y = groundY(x, z); put('steel', new THREE.CylinderGeometry(0.07, 0.12, 7.4, 6).translate(x, y + 3.7, z)); put('lamp', new THREE.SphereGeometry(0.28, 8, 6).translate(x, y + 7.4, z)); lampsAt.push([x, z]); } else street.push([x, z, 0.42 + r() * 0.16]); });
  for (const [x, y, z, red] of hang) put(red ? 'chochin' : 'lamp', new THREE.CylinderGeometry(0.2, 0.2, 0.62, 7).translate(x, y, z));

  const momiji = [], broad = [], cedar = [], pine = [], open = (x, z) => Math.hypot(x - 224, z - 28) > 26 && !inPoly(x, z, [[388, 116], [396, 112], [456, 140], [434, 172]]) && ![1, 2, 3, 4].includes(occ(x, z)) && ![1, 2].includes(occ(x + 1.7, z)) && ![1, 2].includes(occ(x - 1.7, z)) && ![1, 2].includes(occ(x, z + 1.7)) && ![1, 2].includes(occ(x, z - 1.7));
  const D0 = SMALL ? 1.5 : 1, stageView = (x, z) => x > 555 && x < 640 && z > 238 && z < 282; // 무대 앞은 낮은 단풍만
  for (let z = Z0 + 6; z < Z1 - 4; z += 5.6 * D0) for (let x = X0 + 6; x < X1 - 4; x += 5.6 * D0) {
    const X = x + (r() - 0.5) * 6, Z = z + (r() - 0.5) * 6;
    if (!wild(X, Z) || !open(X, Z) || !free(X, Z, 3.9)) continue;
    const near = Math.hypot(X - 580, (Z - 235) * 1.1), p = r();
    if (stageView(X, Z)) { momiji.push([X, Z, 0.5 + r() * 0.2]); continue; }
    if (near < 150 ? p < 0.62 : near < 260 ? p < 0.3 : p < 0.13) momiji.push([X, Z, 0.85 + r() * 0.45]);
    else if (p > (X > 560 ? 0.5 : 0.8)) cedar.push([X, Z, 0.8 + r() * 0.55]); else broad.push([X, Z, 0.85 + r() * 0.5]);
  }
  const scatter = (q, step, fn) => { const [a, b, c, d] = boxOf(q); for (let z = b; z < d; z += step) for (let x = a; x < c; x += step) { const X = x + r() * step, Z = z + r() * step; if (inBox(X, Z, -6) && inPoly(X, Z, q) && open(X, Z)) fn(X, Z); } };
  for (const a of GREEN) if (a.k === 1 || a.k === 3) scatter(a.q, (a.k === 3 ? 13 : 7.5) * D0, (x, z) => { if (free(x, z, 5.5)) { const p = r(); (p < 0.4 ? momiji : p < 0.62 ? pine : broad).push([x, z, 0.62 + r() * 0.32]); } });
  const graves = [];
  for (const q of GRAVES) scatter(q, SMALL ? 4.4 : 2.7, (x, z) => { if (!wild(x, z)) graves.push([x, z, 0.8 + r() * 0.5]); });

  const wide = [[592, 250, 46], [486, 193, 26], [441, 150, 24], [68, -196, 28], [3, -734, 28], [6, -755, 30], [-90, -771, 24], [300, -889, 36]];
  for (const [k, x, z, s] of [['ground', X0, Z0, SIZE], ['groundIn', X0 + I0 * CELL, Z0 + J0 * CELL, CELL * IN]]) { mats[k].emissiveMap = glowMap(x, z, s, lampsAt, wide); mats[k].emissive.set('#ffffff'); mats[k].emissiveIntensity = 0; }
  for (const S of overlays) S.flush();
  TOWN.forEach((B, n) => { for (const [k, b] of B.bins) { const g = new THREE.BufferGeometry(); for (const [name, a, c] of [['position', b.p, 3], ['normal', b.n, 3], ['uv', b.u, 2], ['color', b.c, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, c)); const m = new THREE.Mesh(g, mats[k]); m.name = `KyotoTown${n}_${k}`; m.castShadow = k !== 'trim' && k !== 'footing'; m.receiveShadow = true; city.root.add(m); } });

  const plant = (name, geo, mat, list, k, tone, shadow = true, y = -0.1) => {
    if (!list.length) return;
    const I = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D(), c = new THREE.Color();
    I.name = name;
    I.userData.sharedTreeAsset = mat === heroMat || mat === leafMat;
    list.forEach(([x, z, s], i) => { d.position.set(x, groundY(x, z) + y, z); d.rotation.set(0, r() * 6.3, 0); d.scale.setScalar(s * k); d.updateMatrix(); I.setMatrixAt(i, d.matrix); I.setColorAt(i, tone(c)); });
    I.castShadow = shadow && !SMALL; I.receiveShadow = true;
    I.computeBoundingSphere();
    city.root.add(I);
  };
  const T = getBotanicalTreeTemplates(), { heroMat } = getBotanicalMaterials(), leafMat = autumnMat();
  // 단풍 색
  const FALL = [[0.42, 0.05, 0.028], [0.5, 0.12, 0.03], [0.5, 0.21, 0.045], [0.33, 0.032, 0.03], [0.45, 0.29, 0.06]], WOOD = [[0.1, 0.15, 0.045], [0.14, 0.18, 0.05], [0.2, 0.19, 0.05], [0.3, 0.2, 0.05]];
  const tone = (list) => (c) => { const a = list[Math.floor(r() * list.length)], v = 1.5 + r() * 0.6; return c.setRGB(a[0] * v, a[1] * v, a[2] * v); };
  plant('KyotoMomiji', T.mountainOak, leafMat, momiji, 1.6, tone(FALL));
  plant('KyotoWoods', T.mountainOak, leafMat, broad, 1.7, tone(WOOD), false);
  plant('KyotoCedar', T.mountainFir, leafMat, cedar, 1.5, tone([[0.07, 0.13, 0.055], [0.09, 0.15, 0.06]]), false);
  const green = (c) => { const v = 1.4 + r() * 0.5; return c.setRGB(v, v, v * 0.8); };
  plant('KyotoPines', T.urbanPine, heroMat, pine, 1.25, green);
  plant('KyotoStreetTrees', T.urbanZelkova, heroMat, street, 1.2, green);
  plant('KyotoGraves', mergeGeometries([boxAt(0.95, 0.4, 0.95, 0, 0.2, 0), boxAt(0.6, 0.35, 0.6, 0, 0.55, 0), boxAt(0.34, 0.95, 0.34, 0, 1.2, 0)]), M('Grave', '#ffffff', 0.85), graves, 1, (c) => { const v = 0.2 + r() * 0.24; return c.setRGB(v, v, v * 0.97); }, false, 0);

  const life = buildKyotoLife({ roads: ROADS, paths: PATHS, groundY, occ, box: D.box, small: SMALL });
  city.root.add(life.root);

  overlays[0].setNight = (b) => {
    const L = THREE.MathUtils.smoothstep(b, 0.2, 0.85), set = (v, ...k) => { for (const n of k) mats[n].emissiveIntensity = v * L; };
    set(0.95, 'machiya', 'shop'); set(0.5, 'side'); set(0.55, 'tile', 'strip', 'brown', 'white'); set(0.7, 'ground', 'groundIn'); set(1.7, 'lamp'); set(1.5, 'chochin');
    set(0.95, 'hallWood', 'hallRed', 'hallDark'); set(0.055, 'wood', 'deck'); set(0.2, 'red'); set(0.3, 'under', 'underRed'); set(0.3, 'plaster'); set(0.12, 'hiwada'); set(0.45, 'leaf'); set(0.3, 'white1');
    life.setNight(b);
  };
  overlays[0].tick = (dt, t) => life.tick(dt, t);
  return overlays.map((S) => ({ root: S.root, setNight: S.setNight || (() => {}), tick: S.tick, highlight: S.highlight }));
}

// 가을 나무: 공용 나무의 잎 무늬를 흑백으로 바꿔 심을 때 단풍색을 곱함. 한 번 만들어 계속 씀
let autumn = null;
function autumnMat() {
  if (autumn) return autumn;
  const src = getBotanicalAtlasTexture().image, map = canvasTex(src.width, src.height, (g, w, h) => {
    g.drawImage(src, 0, 0);
    const im = g.getImageData(0, 0, w, h), d = im.data;
    for (let k = 0; k < d.length; k += 4) { const v = Math.min(255, Math.max(d[k], d[k + 1], d[k + 2]) * 1.35 + 34); d[k] = d[k + 1] = d[k + 2] = v; }
    g.putImageData(im, 0, 0);
  });
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  autumn = new THREE.MeshStandardMaterial({ name: 'KyoAutumn', map, alphaTest: 0.3, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 });
  autumn.userData.sharedMat = true;
  return autumn;
}
