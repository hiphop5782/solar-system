// 오사카성 둘레 1.5km: 실제 지도(OSM)와 5m 표고(国土地理院)대로 성·해자 돌담·공원·도로·강·철도·건물을 다시 지음.
// 좌표는 모델 로컬 m, x 동 · z 남. © OpenStreetMap contributors (ODbL)
// GLB는 공원 전체를 모래밭으로, 해자를 돌담 없는 물웅덩이로 그리고 망루·문을 비워 두었음.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex, boxAt, tileTex } from './gwanghwamun-gate.js?v=374';
import { getBotanicalTreeTemplates, getBotanicalMaterials } from './tree-upgrade.js?v=374';
import { SMALL, BAY, FLOOR, pts, resample, offsetLine, inPoly, facade, shopTex, trackTex, dropCutTrees, createKit } from './jp-city-kit.js?v=374';
import { createRoofKit } from './jp-roof-kit.js?v=374';
import { OSAKA as D } from './data/osaka.js?v=374';
import { buildOsakaLife } from './osaka-life.js?v=374';

const [X0, Z0, X1, Z1] = D.box, CELL = D.cell, NX = D.nx, NZ = D.nz;
const SIZE = Z1 - Z0; // 바깥 바닥 그림은 정사각형 한 장
const I0 = 36, J0 = 103, IN = 110; // 성 안쪽만 고해상도 바닥
const inBox = (x, z, m = 0) => x > X0 - m && x < X1 + m && z > Z0 - m && z < Z1 + m;

// ── 높이
const HG = new Float32Array((NX + 1) * (NZ + 1));
{
  let k = 0;
  for (let j = 0; j <= NZ; j++) for (let i = 0, v = 0; i <= NX; i++, k++) { v += D.dh[k]; HG[k] = v / 10; }
}
const EL = D.elev, ES = (EL.x1 - EL.x0) / (EL.n - 1);
function elevRaw(x, z) { // GLB 땅과 같은 성긴 표고
  const u = THREE.MathUtils.clamp((x - EL.x0) / ES, 0, EL.n - 1.001), v = THREE.MathUtils.clamp((z - EL.x0) / ES, 0, EL.n - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h = EL.h, k = j * EL.n + i;
  return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + EL.n] * (1 - a) + h[k + EL.n + 1] * a) * b) / 10;
}
for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { // 가장자리에서 GLB 땅과 이어지게
  const x = X0 + i * CELL, z = Z0 + j * CELL, e = 1 - Math.min(1, Math.min(x - X0, X1 - x, z - Z0, Z1 - z) / 70), k = j * (NX + 1) + i;
  HG[k] = Math.max(0.9, HG[k] * (1 - e) + (elevRaw(x, z) + 0.3) * e);
}
// 배수지 언덕과 천수대는 따로 지으므로 바닥은 본성 높이로 평평하게
for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = X0 + i * CELL, z = Z0 + j * CELL; if (x > -40 && x < 120 && z > -56 && z < 78) HG[j * (NX + 1) + i] = 29.2; }
export function groundY(x, z) {
  const u = (x - X0) / CELL, v = (z - Z0) / CELL;
  if (u < 0 || v < 0 || u >= NX || v >= NZ) return elevRaw(x, z) + 0.4;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * (NX + 1) + i;
  return (HG[k] * (1 - a) + HG[k + 1] * a) * (1 - b) + (HG[k + NX + 1] * (1 - a) + HG[k + NX + 2] * a) * b;
}

const ROADS = D.roads.map(([cls, w, lanes, one, layer, f]) => ({ cls, w: w / 10, lanes, one, layer, q: pts(f) }));
const PATHS = D.paths.map(([w, layer, cross, steps, f]) => ({ w: w / 10, layer, cross, steps, q: pts(f) })).filter((p) => !p.q.every(([x, z]) => x > -32 && x < 20 && z > -36 && z < 50)); // 천수대 안쪽 통로는 뺌
const BLDS = D.buildings.map(([id, h, kind, f]) => ({ id, h: h / 10, kind, q: pts(f) })).filter((b) => b.id === 34619038 || !b.q.every(([x, z]) => x > -32 && x < 20 && z > -36 && z < 50)); // 천수대 위 조각은 천수각에서 한꺼번에 지음
const GREEN = D.green.map(([k, id, f]) => ({ k, id, q: pts(f) }));
const WATERS = D.waters.map(([k, y, f]) => ({ k, y: k === 3 ? 13.6 : k === 2 ? null : y / 10, q: pts(f) }));
const boxOf = (q) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of q) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } return [a, b, c, d]; };
// 본성(혼마루): 안쪽 해자 안
const HONMARU = [[-69, -85], [-64, -100], [-31, -105], [-31, -145], [28, -172], [90, -152], [138, -122], [142, -75], [142, -20], [125, 65], [112, 215], [105, 229], [-91, 236], [-96, 206], [-124, 201], [-124, 80], [-70, 38], [-70, -10]];
const CASTLE = [[-405, -90], [-300, -150], [-245, -215], [-110, -320], [0, -300], [190, -190], [262, -40], [315, 110], [385, 205], [385, 262], [210, 268], [190, 400], [130, 418], [-60, 400], [-240, 350], [-240, 270], [-275, 200], [-310, 60], [-355, 45]];

// 해자 둘레: 물가 선에서 높이만큼 바깥으로 벌어진 돌담 윗선. 한 번 계산해 구멍·돌담에 같이 씀
for (const w of WATERS) {
  w.box = boxOf(w.q);
  if (w.k === 2) { let lo = 1e9; for (const p of w.q) lo = Math.min(lo, groundY(p[0], p[1])); w.y = lo - 0.5; }
  const q = [];
  w.q.forEach((a, i) => { const b = w.q[(i + 1) % w.q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / (w.k ? 9 : 14))); for (let k = 0; k < n; k++) q.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
  const N = q.length, nrm = q.map((p, i) => {
    const a = q[(i + N - 1) % N], b = q[(i + 1) % N], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const n1 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1], n2 = [(b[1] - p[1]) / l2, -(b[0] - p[0]) / l2], s = [n1[0] + n2[0], n1[1] + n2[1]], d = (s[0] * n1[0] + s[1] * n1[1]) || 1;
    return [s[0] / Math.max(0.75, d), s[1] / Math.max(0.75, d)];
  });
  w.low = q;
  w.top = q.map((p, i) => {
    const h = Math.max(0.4, groundY(p[0] + nrm[i][0] * 6, p[1] + nrm[i][1] * 6) - w.y), e = w.k === 1 || w.k === 3 ? THREE.MathUtils.clamp(h * 0.27, 0.6, 6) : 0.35;
    return [p[0] + nrm[i][0] * e, p[1] + nrm[i][1] * e];
  });
  w.nrm = nrm;
}
export const inWater = (x, z) => WATERS.some((w) => x > w.box[0] && z > w.box[1] && x < w.box[2] && z < w.box[3] && inPoly(x, z, w.q));

// ── 1m 칸 지도: 1 건물, 2 차도, 3 물·해자, 4 산책로
const OW = X1 - X0, OH = Z1 - Z0, OCC = new Uint8Array(OW * OH);
export const occ = (x, z) => { const i = Math.floor(x - X0), j = Math.floor(z - Z0); return i < 0 || j < 0 || i >= OW || j >= OH ? 1 : OCC[j * OW + i]; };
const stampLine = (q, w, v) => { for (const [x, z] of resample(q, 1.5)) for (let j = Math.floor(z - w - Z0); j <= z + w - Z0; j++) for (let i = Math.floor(x - w - X0); i <= x + w - X0; i++) if (i >= 0 && j >= 0 && i < OW && j < OH && Math.hypot(i + 0.5 + X0 - x, j + 0.5 + Z0 - z) <= w) OCC[j * OW + i] = v; };
const stampPoly = (q, v) => { const [a, b, c, d] = boxOf(q); for (let j = Math.max(0, Math.floor(b - Z0)); j <= Math.min(OH - 1, d - Z0); j++) for (let i = Math.max(0, Math.floor(a - X0)); i <= Math.min(OW - 1, c - X0); i++) if (inPoly(i + 0.5 + X0, j + 0.5 + Z0, q)) OCC[j * OW + i] = v; };
for (const p of PATHS) if (!p.layer) stampLine(p.q, p.w / 2 + 0.6, 4);
for (const w of WATERS) stampPoly(w.top, 3);
for (const r of ROADS) if (r.q.some(([x, z]) => inBox(x, z))) stampLine(r.q, r.w / 2 + 0.4, 2);
for (const a of GREEN) if (a.k === 4) stampPoly(a.q, 4);
stampPoly([[18, -46], [108, -46], [108, 66], [18, 66]], 1);
for (const b of BLDS) { b.box = boxOf(b.q); stampPoly(b.q, 1); }

// ── 바닥 그림
function paintGround(x0, z0, size, px, fine) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d'), s = px / size, r = rng(12);
  const grain = (n, a) => { g.setTransform(1, 0, 0, 1, 0, 0); for (let i = 0; i < n; i++) { const v = r() < 0.5 ? 0 : 255, w = (0.4 + r() * 2.6) * s; g.fillStyle = `rgba(${v},${v},${v},${a * (0.4 + r())})`; g.fillRect(r() * px, r() * px, w, w); } g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s); };
  const T = (q) => { g.beginPath(); q.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); };
  const F = (q, col) => { T(q); g.closePath(); g.fillStyle = col; g.fill(); };
  g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
  g.lineJoin = g.lineCap = 'round';
  g.fillStyle = '#8f8d87';
  g.fillRect(x0, z0, size, size);
  for (const a of GREEN) if (a.k === 3) F(a.q, '#66743f');
  F(HONMARU, '#a4977c');
  for (const [k, col] of [[1, '#6d8142'], [2, '#4d5f35'], [4, '#a98d64']]) for (const a of GREEN) if (a.k === k) F(a.q, col);
  // 니시노마루: 넓은 잔디밭
  const nishi = GREEN.find((a) => a.id === 159278501);
  if (nishi) F(nishi.q, '#76904a');
  grain(px * (fine ? 14 : 8), 0.05);
  for (const f of D.plaza) F(pts(f), '#aea592');
  F([[-36, -44], [18, -44], [18, 50], [-36, 50]], '#a4977c');
  for (const p of PATHS) if (!p.layer && !p.cross) { T(p.q); g.lineWidth = p.w + 0.5; g.strokeStyle = '#8f8772'; g.stroke(); }
  for (const p of PATHS) if (!p.layer && !p.cross) { T(p.q); g.lineWidth = p.w; g.strokeStyle = p.steps ? '#a9a498' : '#b3a78e'; g.stroke(); }
  if (fine) { g.strokeStyle = 'rgba(70,62,50,.5)'; g.lineWidth = 0.12; for (const p of PATHS) if (p.steps) for (const [a, b] of resample(p.q, 0.7).map((q, i, l) => [q, l[Math.min(l.length - 1, i + 1)]])) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * p.w * 0.5, nz = ((b[0] - a[0]) / L) * p.w * 0.5; g.beginPath(); g.moveTo(a[0] - nx, a[1] - nz); g.lineTo(a[0] + nx, a[1] + nz); g.stroke(); } }
  for (const cls of [2, 1]) for (const rd of ROADS) if (rd.cls === cls && !rd.layer) { T(rd.q); g.lineWidth = rd.w + (cls === 1 ? 6.5 : 0.8); g.strokeStyle = cls === 1 ? '#a19e95' : '#bdb9ae'; g.stroke(); }
  for (const cls of [2, 1]) for (const rd of ROADS) if (rd.cls === cls && cls === 1) { T(rd.q); g.lineWidth = rd.w + 0.6; g.strokeStyle = '#c3c0b8'; g.stroke(); }
  for (const cls of [2, 1]) for (const rd of ROADS) if (rd.cls === cls) { T(rd.q); g.lineWidth = rd.w; g.strokeStyle = cls === 1 ? '#3c3e41' : '#54565a'; g.stroke(); }
  // 차선
  const deg = new Map(), key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
  for (const rd of ROADS) if (rd.cls === 1) rd.q.forEach((p, i) => deg.set(key(p), (deg.get(key(p)) || 0) + (i && i < rd.q.length - 1 ? 2 : 1)));
  const knots = [...deg].filter(([, n]) => n > 2).map(([a]) => a.split(',').map(Number));
  g.lineCap = 'butt';
  for (const rd of ROADS) {
    if (rd.cls !== 1 || rd.lanes < 2) continue;
    let run = [];
    for (const p of [...resample(rd.q, 2), null]) {
      if (p && !knots.some((n) => Math.hypot(n[0] - p[0], n[1] - p[1]) < rd.w * 0.5 + 6)) { run.push(p); continue; }
      if (run.length > 4) for (let l = 1; l < rd.lanes; l++) { const mid = !rd.one && l === rd.lanes / 2; T(offsetLine(run, (l / rd.lanes - 0.5) * (rd.w - 1.2))); g.setLineDash(mid ? [] : [4, 5]); g.strokeStyle = mid ? '#d8a531' : '#dcdcd6'; g.lineWidth = fine ? 0.17 : 0.3; g.stroke(); }
      run = [];
    }
  }
  g.strokeStyle = '#e4e4df';
  g.setLineDash([0.55, 0.55]);
  for (const p of PATHS) if (p.cross) for (const a of resample(p.q, 1).reduce((o, q) => { if (occ(q[0], q[1]) === 2) o[o.length - 1].push(q); else if (o[o.length - 1].length) o.push([]); return o; }, [[]])) if (a.length > 2) { T(a); g.lineWidth = 3.6; g.stroke(); }
  g.setLineDash([]);
  // 모리노미야 차량기지: 나란한 선로
  g.lineCap = 'butt';
  for (const [w, col] of [[4.6, '#7a7267'], [2.6, '#8f877b'], [1.45, '#3f3a35'], [1.15, '#8f877b']]) for (const f of D.yard) { T(pts(f)); g.lineWidth = w; g.strokeStyle = col; g.stroke(); }
  // 물·해자는 뚫어 둠 (돌담과 물이 그 안에 보임)
  g.globalCompositeOperation = 'destination-out';
  for (const w of WATERS) F(w.top, '#000');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.flipY = false;
  return t;
}
function glowMap(x0, z0, size, lamps) {
  const px = 1024;
  const t = canvasTex(px, px, (g) => {
    const s = px / size;
    g.fillStyle = '#040506';
    g.fillRect(0, 0, px, px);
    g.globalCompositeOperation = 'lighter';
    const blob = (x, z, r, c, a) => { const X = (x - x0) * s, Y = (z - z0) * s, l = g.createRadialGradient(X, Y, 0, X, Y, r * s); l.addColorStop(0, `rgba(${c},${a})`); l.addColorStop(0.45, `rgba(${c},${a * 0.36})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(X - r * s, Y - r * s, 2 * r * s, 2 * r * s); };
    blob(-4, -8, 62, '255,240,214', 0.42);
    for (const [x, z] of lamps) blob(x, z, 15, '255,212,156', 0.34);
    for (const rd of ROADS) if (rd.cls === 2) for (const [x, z] of resample(rd.q, 22)) blob(x, z, 9, '255,205,150', 0.1);
  });
  t.flipY = false;
  return t;
}

// ── 무늬
// 성 돌담: 크기가 제각각인 큰 화강암. 한 장 = 12m
function ishigakiTex() {
  return canvasTex(1024, 1024, (g) => {
    const r = rng(61);
    g.fillStyle = '#4a443b'; g.fillRect(0, 0, 1024, 1024);
    let y = 0;
    while (y < 1024) {
      const h = Math.min(1024 - y, 78 + r() * 74);
      let x = 0;
      while (x < 1024) {
        let w = 80 + r() * 170;
        if (1024 - x - w < 70) w = 1024 - x;
        const l = 128 + r() * 56, k = r() * 12, j = () => (r() - 0.5) * 14;
        g.fillStyle = `rgb(${l + k},${l + 1},${l - 14})`;
        g.beginPath();
        g.moveTo(x + 7 + j() * 0.4, y + 6 + j() * 0.4); g.lineTo(x + w / 2, y + 4 + j() * 0.5); g.lineTo(x + w - 6 + j() * 0.4, y + 6 + j() * 0.4);
        g.lineTo(x + w - 5, y + h / 2 + j()); g.lineTo(x + w - 8 + j() * 0.4, y + h - 5); g.lineTo(x + w / 2 + j(), y + h - 3); g.lineTo(x + 6, y + h - 6 + j() * 0.4); g.closePath();
        g.fill();
        for (let i = 0; i < 26; i++) { const v = r() < 0.6 ? 30 : 240; g.fillStyle = `rgba(${v},${v},${v - 12},${0.04 + r() * 0.07})`; g.fillRect(x + 8 + r() * (w - 22), y + 7 + r() * (h - 18), 3 + r() * 16, 2 + r() * 9); }
        g.fillStyle = 'rgba(255,250,235,.13)'; g.fillRect(x + 9, y + 7, w - 18, 4);
        if (r() < 0.12) { g.fillStyle = 'rgba(74,92,48,.28)'; g.fillRect(x + 8, y + h * 0.5, w - 16, h * 0.45); }
        x += w;
      }
      y += h;
    }
  });
}
// 흰 회벽 + 세로 살창. 한 장 = 2칸(7.2m) × 1층
function shikkuiTex(board) {
  return canvasTex(512, 256, (g) => {
    const r = rng(8);
    g.fillStyle = '#efece3'; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(120,112,96,${r() * 0.05})`; g.fillRect(r() * 512, r() * 256, 4 + r() * 40, 2 + r() * 14); }
    g.fillStyle = '#d5d0c3'; g.fillRect(0, 38, 512, 7); g.fillRect(0, 186, 512, 7);
    for (const x of [58, 314]) {
      g.fillStyle = '#c4beb0'; g.fillRect(x - 8, 62, 156, 112);
      g.fillStyle = '#23262a'; g.fillRect(x, 70, 140, 96);
      g.fillStyle = '#e6e2d6'; for (let i = 0; i < 6; i++) g.fillRect(x + 12 + i * 22, 70, 11, 96);
    }
    if (board) { g.fillStyle = '#2a2622'; g.fillRect(0, 196, 512, 60); g.fillStyle = '#3b362f'; for (let y = 200; y < 256; y += 14) g.fillRect(0, y, 512, 2); }
  });
}
// 천수각 맨 위층: 검은 옻칠에 금박 호랑이와 학
function goldTex() {
  return canvasTex(1024, 512, (g) => {
    g.fillStyle = '#17130f'; g.fillRect(0, 0, 1024, 512);
    const gold = '#e2b13c', au = (x, y, w, h) => { g.fillStyle = gold; g.fillRect(x, y, w, h); };
    // 위: 창과 금 난간못 장식, 학
    for (let i = 0; i < 4; i++) { g.fillStyle = '#3a3128'; g.fillRect(110 + i * 215, 78, 160, 190); g.fillStyle = '#f2e3bd'; for (let k = 0; k < 5; k++) g.fillRect(120 + i * 215 + k * 30, 90, 20, 166); }
    for (const x of [16, 1000]) au(x - 6, 0, 14, 512);
    au(0, 40, 1024, 9); au(0, 286, 1024, 10); au(0, 496, 1024, 12);
    for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(32 + i * 64, 62, 7, 0, 7); g.fillStyle = gold; g.fill(); }
    const tiger = (cx, f) => { // 웅크린 호랑이
      g.save(); g.translate(cx, 408); g.scale(f, 1); g.fillStyle = gold;
      g.beginPath(); g.ellipse(0, 0, 118, 40, -0.08, 0, 7); g.fill();
      g.beginPath(); g.ellipse(120, -28, 42, 36, 0.2, 0, 7); g.fill();
      for (const [x, y] of [[96, -62], [140, -60]]) { g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); }
      for (const [x, a] of [[-92, 0.25], [-52, -0.15], [58, 0.1], [96, -0.3]]) { g.save(); g.translate(x, 22); g.rotate(a); g.fillRect(-13, 0, 27, 56); g.fillRect(-13, 46, 40, 13); g.restore(); }
      g.lineWidth = 15; g.lineCap = 'round'; g.strokeStyle = gold; g.beginPath(); g.moveTo(-108, -10); g.bezierCurveTo(-170, -20, -150, -84, -192, -76); g.stroke();
      g.strokeStyle = '#17130f'; g.lineWidth = 8; for (let k = -4; k < 5; k++) { g.beginPath(); g.moveTo(k * 24, -40); g.quadraticCurveTo(k * 24 + 12, -12, k * 24 - 4, 14); g.stroke(); }
      g.fillStyle = '#17130f'; g.beginPath(); g.arc(132, -34, 5, 0, 7); g.fill(); g.fillRect(140, -18, 20, 5);
      g.restore();
    };
    tiger(290, 1); tiger(734, -1);
  });
}
function copperTex() {
  return canvasTex(256, 256, (g) => {
    const r = rng(14);
    g.fillStyle = '#6f9d8b'; g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) { const l = g.createLinearGradient(x, 0, x + 32, 0); l.addColorStop(0, '#4f7a6b'); l.addColorStop(0.3, '#9cc5b3'); l.addColorStop(0.55, '#79a796'); l.addColorStop(1, '#56826f'); g.fillStyle = l; g.fillRect(x, 0, 32, 256); }
    for (let y = 0; y < 256; y += 43) { g.fillStyle = 'rgba(40,70,60,.35)'; g.fillRect(0, y, 256, 3); }
    for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '210,235,222' : '60,86,74'},${r() * 0.16})`; g.fillRect(r() * 256, r() * 256, 3 + r() * 9, 8 + r() * 50); }
  });
}

function clearOld(model, cut) {
  const near = BLDS.filter((b) => !b.q.every(([x, z]) => inBox(x, z)));
  cut(model, /_Landmarks\b/, () => true);
  cut(model, /_(Water|Terrain|Roads|Sidewalks|Trails|Bridges|Rails|Parking|ParkingLines|Vehicles)\b/, (x, y, z) => inBox(x, z));
  cut(model, /_(Bldgs|Roofs|TreeTrunks|TreeCanopies)\b/, (x, y, z) => inBox(x, z) || near.some((b) => x > b.box[0] - 1 && z > b.box[1] - 1 && x < b.box[2] + 1 && z < b.box[3] + 1 && inPoly(x, z, b.q)));
  dropCutTrees(model);
  // 구역 밖: 초원 대신 시가지 바닥색
  model.traverse((o) => {
    if (!o.isMesh || !/_Terrain$/.test(o.name || '')) return;
    const p = o.geometry.attributes.position, c = o.geometry.attributes.color;
    if (!c) return;
    for (let i = 0; i < p.count; i++) { const v = 0.21 + (((p.getX(i) * 7 + p.getZ(i) * 13) | 0) % 5) * 0.006; c.setXYZ(i, v, v * 0.98, v * 0.94); }
    c.needsUpdate = true;
  });
}

export function buildOsaka(model, cut) {
  let glbWater = null;
  model.traverse((o) => { if (o.isMesh && /_Water\b/.test(`${o.name} ${o.parent?.name || ''}`) && !glbWater) glbWater = Array.isArray(o.material) ? o.material[0] : o.material; });
  clearOld(model, cut);
  const M = (name, color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ name: 'Osk' + name, color, roughness, ...extra });
  const DS = { side: THREE.DoubleSide };
  const fac = (name, kind, seed) => { const [map, emi] = facade(kind, seed); return M(name, '#ffffff', 0.62, { map, emissive: '#ffffff', emissiveMap: emi, emissiveIntensity: 0 }); };
  const lit = (name, map, color = '#ffffff', extra = {}) => M(name, color, 0.75, { map, emissive: '#fff1d8', emissiveMap: map, emissiveIntensity: 0, ...extra });
  const px = SMALL ? 2048 : 4096, stone = ishigakiTex(), copper = copperTex(), kawara = tileTex();
  const mats = {
    ground: M('Ground', '#ffffff', 0.94, { map: paintGround(X0, Z0, SIZE, px, false), alphaTest: 0.5 }),
    groundIn: M('GroundIn', '#ffffff', 0.94, { map: paintGround(X0 + I0 * CELL, Z0 + J0 * CELL, CELL * IN, px, true), alphaTest: 0.5 }),
    curtain: fac('CurtainGlass', 'curtain', 31), tile: fac('Tile', 'tile', 32), strip: fac('Strip', 'strip', 33), brown: fac('Brown', 'brown', 34), dark: fac('DarkGlass', 'dark', 35), white: fac('White', 'white', 36),
    shop: M('Shop', '#ffffff', 0.7, { map: shopTex(false), emissive: '#ffffff', emissiveMap: shopTex(true), emissiveIntensity: 0 }),
    roof: M('Roof', '#b3b1ab', 0.95), roofBox: M('RoofBox', '#c2c3c0', 0.8), concrete: M('Concrete', '#a6a49d', 0.9, DS), bank: M('Bank', '#8d8b84', 0.95, DS),
    rampart: lit('Rampart', stone, '#ffffff', DS), base: lit('TenshuBase', stone), copingstone: M('Coping', '#a39b8b', 0.95, DS),
    shikkui: lit('Shikkui', shikkuiTex(false)), yagura: lit('Yagura', shikkuiTex(true)), plaster: M('Plaster', '#efece4', 0.85, { emissive: '#fff1d8', emissiveIntensity: 0, ...DS }), gold: lit('GoldTiger', goldTex(), '#ffffff', { roughness: 0.4 }), leaf: M('GoldLeaf', '#e6b545', 0.28, { metalness: 0.75, emissive: '#ffcf66', emissiveIntensity: 0 }),
    copper: lit('CopperRoof', copper, '#ffffff', DS), copperTrim: M('CopperTrim', '#4d7466', 0.6, DS), kawara: M('Kawara', '#ffffff', 0.7, { map: kawara, ...DS }), ridge: M('Ridge', '#3d4046', 0.75), under: M('EaveUnder', '#d9d4c7', 0.9, { ...DS, emissive: '#fff1d8', emissiveIntensity: 0 }),
    wood: M('Wood', '#5a4331', 0.85), iron: M('Iron', '#24262a', 0.55, { metalness: 0.4 }), black: M('Lacquer', '#17130f', 0.45), granite: M('Granite', '#a8a296', 0.85), bronze: M('Bronze', '#4f6a5c', 0.55, { metalness: 0.4 }),
    track: M('Track', '#ffffff', 0.95, { map: trackTex(), ...DS }), asphalt: M('Asphalt', '#46484b', 0.9, DS), line: M('Line', '#dfdfd9', 0.8), sound: M('Sound', '#b9bdbd', 0.8, DS), steel: M('Steel', '#59626a', 0.5, { metalness: 0.5 }), deck: M('Deck', '#a99a80', 0.9, DS),
    lamp: M('Lamp', '#fff4df', 0.4, { emissive: '#ffdca6', emissiveIntensity: 0 }), lawn: M('Lawn', '#5d7540', 0.95, DS), hall: M('HallRoof', '#8fa9a2', 0.5, { metalness: 0.25, emissive: '#cfe6dc', emissiveIntensity: 0 }), pane: M('PaneGlass', '#7d99a8', 0.12, { ...DS, emissive: '#ffe3b4', emissiveIntensity: 0 }),
    water: glbWater || M('Water', '#1d3a4a', 0.12, { metalness: 0.2 }), moat: M('Moat', '#2f4a41', 0.38, { metalness: 0.05 })
  };
  const K = createKit({ mats, tinted: new Set(['curtain', 'tile', 'strip', 'brown', 'dark', 'white', 'roof', 'roofBox']), noShadow: /ground|line|track|water|moat|lawn|coping/ });
  const { overlays, scope, quad, cap, orient, walls, strip, smooth } = K;
  const city = scope('OsakaCity', false), put = city.put;
  const box = (S, mat, F, w, h, d, x, y, z) => {
    const g = boxAt(w, h, d, x, y, z);
    if (mat === 'rampart') { const u = g.attributes.uv; for (let i = 0; i < 24; i++) u.setXY(i, (u.getX(i) * (i < 8 ? d : w)) / 12, (u.getY(i) * (i > 7 && i < 16 ? d : h)) / 12); }
    S.put(mat, g, F);
  };
  const at = (x, y, z, yaw = 0) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const base = (q) => { let lo = 1e9, s = 0; for (const p of q) { const h = groundY(p[0], p[1]); lo = Math.min(lo, h); s += h; } return [lo, s / q.length]; };

  // ── 바닥
  for (const inner of [false, true]) {
    const pos = [], uv = [], x0 = inner ? X0 + I0 * CELL : X0, z0 = inner ? Z0 + J0 * CELL : Z0, S = inner ? CELL * IN : SIZE;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      if ((i >= I0 && i < I0 + IN && j >= J0 && j < J0 + IN) !== inner) continue;
      for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        const x = X0 + (i + a) * CELL, z = Z0 + (j + b) * CELL;
        pos.push(x, HG[(j + b) * (NX + 1) + i + a], z);
        uv.push((x - x0) / S, (z - z0) / S);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(smoothNormals(pos), 3));
    put(inner ? 'groundIn' : 'ground', g);
  }
  function smoothNormals(pos) {
    const n = new Float32Array(pos.length), v = new THREE.Vector3();
    for (let i = 0; i < pos.length; i += 3) { const x = pos[i], z = pos[i + 2]; v.set(groundY(x - 4, z) - groundY(x + 4, z), 8, groundY(x, z - 4) - groundY(x, z + 4)).normalize(); n[i] = v.x; n[i + 1] = v.y; n[i + 2] = v.z; }
    return n;
  }

  // ── 물과 돌담
  const clip = (q) => { // 네모 밖 물은 GLB 것을 그대로 씀
    for (const [ax, lim, s] of [[0, X0, 1], [0, X1, -1], [1, Z0, 1], [1, Z1, -1]]) {
      const o = [];
      q.forEach((a, i) => { const b = q[(i + 1) % q.length], da = (a[ax] - lim) * s, db = (b[ax] - lim) * s; if (da >= 0) o.push(a); if (da >= 0 !== db >= 0) { const k = da / (da - db); o.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); } });
      q = o;
    }
    return q;
  };
  for (const w of WATERS) {
    const q = clip(w.k === 0 ? w.top : w.low);
    if (q.length < 3) continue;
    cap(city, w.k === 3 ? 'lawn' : w.k === 0 ? 'water' : 'moat', q, w.y);
    const N = w.low.length, castle = w.k === 1 || w.k === 3, mat = castle ? 'rampart' : 'bank', rows = castle ? [0, 0.3, 0.62, 1] : [0, 1];
    let d = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, a = w.low[i], b = w.low[j], A = w.top[i], B = w.top[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, m = w.nrm[i];
      d += L;
      if (!inBox(mx, mz) || L < 0.02) continue;
      if (w.k === 0 && WATERS.some((o) => o !== w && o.k === 0 && inPoly(mx + m[0] * 2, mz + m[1] * 2, o.q))) continue; // 이어진 강 조각 사이엔 벽이 없음
      const ya = Math.max(w.y + 0.3, groundY(A[0], A[1])) + 0.04, yb = Math.max(w.y + 0.3, groundY(B[0], B[1])) + 0.04, pos = [], uv = [];
      const P = (lo, hi, y1, f) => { const k = 1 - Math.pow(1 - f, 1.75); return [lo[0] + (hi[0] - lo[0]) * k, w.y - 0.6 + (y1 - w.y + 0.6) * f, lo[1] + (hi[1] - lo[1]) * k]; };
      for (let k = 1; k < rows.length; k++) {
        const v = [P(a, A, ya, rows[k - 1]), P(b, B, yb, rows[k - 1]), P(b, B, yb, rows[k]), P(a, A, ya, rows[k])], u = [(d - L) / 12, d / 12, d / 12, (d - L) / 12];
        for (const n of [0, 2, 1, 0, 3, 2]) { pos.push(...v[n]); uv.push(u[n], v[n][1] / 12); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      put(mat, g);
      const e = castle ? 0.9 : 0.6, C = [A[0] + m[0] * e, A[1] + m[1] * e], n2 = w.nrm[j], E = [B[0] + n2[0] * e, B[1] + n2[1] * e], c = new THREE.BufferGeometry();
      const yc = Math.max(ya - 0.04, groundY(C[0], C[1])) + 0.14, ye = Math.max(yb - 0.04, groundY(E[0], E[1])) + 0.14;
      c.setAttribute('position', new THREE.Float32BufferAttribute([A[0], ya + 0.1, A[1], E[0], ye, E[1], B[0], yb + 0.1, B[1], A[0], ya + 0.1, A[1], C[0], yc, C[1], E[0], ye, E[1]], 3));
      c.computeVertexNormals();
      if (c.attributes.normal.getY(0) < 0) { const p = c.attributes.position; for (const s of [0, 3]) { const t = [p.getX(s + 1), p.getY(s + 1), p.getZ(s + 1)]; p.setXYZ(s + 1, p.getX(s + 2), p.getY(s + 2), p.getZ(s + 2)); p.setXYZ(s + 2, ...t); } c.computeVertexNormals(); }
      put('copingstone', c);
    }
  }

  // ── 기와지붕 도구. 모두 F(제자리 행렬) 안의 좌표
  const { skirt, gable, irimoya, wbox, stoneBase } = createRoofKit(box);
  const DARK = { tile: 'kawara', trim: 'ridge', ridge: 'ridge', barge: 'plaster' }, GREENROOF = { tile: 'copper', trim: 'copperTrim', ridge: 'copperTrim', gold: true };
  // 가장 긴 변을 기준으로 한 네모: [가운데 x, z, 폭, 깊이, 방향]
  const obb = (q) => {
    let best = 0, yaw = 0;
    q.forEach((a, i) => { const b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]); } });
    const c = Math.cos(yaw), s = Math.sin(yaw), u = q.map(([x, z]) => [x * c - z * s, x * s + z * c]), [a, b, e, f] = boxOf(u), m = [(a + e) / 2, (b + f) / 2];
    return [m[0] * c + m[1] * s, -m[0] * s + m[1] * c, e - a, f - b, yaw];
  };
  // 성 망루: 흰 회벽 두 층에 검은 기와
  const yagura = (S, [x, z, w, d, yaw], y, H, tiers = 2) => {
    const F = at(x, y, z, yaw);
    box(S, 'rampart', F, w + 0.6, 1.6, d + 0.6, 0, 0.1, 0);
    if (tiers === 1) { wbox(S, 'yagura', F, w, d, 0.9, H * 0.62); irimoya(S, F, w + 3, d + 3, H * 0.6, H * 0.4, DARK, 0.6); return; }
    const h1 = H * 0.36, w2 = w * 0.78, d2 = d * 0.78;
    wbox(S, 'yagura', F, w, d, 0.9, h1 + 0.3);
    skirt(S, F, w + 3, d + 3, w2 - 0.2, d2 - 0.2, h1, h1 + H * 0.11, 0.6, DARK);
    wbox(S, 'shikkui', F, w2, d2, h1 + H * 0.06, H * 0.73);
    const [f, iw] = irimoya(S, F, w2 + 3, d2 + 3, H * 0.71, H * 0.29, DARK, 0.6);
    for (const s of [-1, 1]) box(S, 'ridge', f, 0.5, 1.3, 0.35, (s * iw) / 2, H + 0.9, 0);
  };
  // 흰 담(塀): 기와를 얹은 성벽 위 담장
  const dobei = (S, q) => {
    for (let i = 1; i < q.length; i++) {
      const line = resample([q[i - 1], q[i]], 6);
      for (let k = 1; k < line.length; k++) {
        const a = line[k - 1], b = line[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]), y = Math.min(groundY(a[0], a[1]), groundY(b[0], b[1])), F = at((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0]));
        box(S, 'rampart', F, L + 0.1, 1.3, 0.8, 0, 0.35, 0);
        box(S, 'plaster', F, L + 0.06, 1.9, 0.42, 0, 1.9, 0);
        box(S, 'iron', F, 0.32, 0.42, 0.46, 0, 2.0, 0);
        S.put('kawara', new THREE.CylinderGeometry(0.75, 0.75, L + 0.1, 3, 1).rotateX(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.62, 1).translate(0, 3.05, 0), F);
      }
    }
  };
  // 고려문: 굵은 기둥 둘 + 무거운 문짝 + 기와지붕
  const korai = (S, x, z, yaw, w, H) => {
    const y = groundY(x, z), F = at(x, y, z, yaw);
    for (const s of [-1, 1]) { box(S, 'wood', F, 0.95, H * 0.72, 0.8, (s * w) / 2, H * 0.36, 0); box(S, 'iron', F, 1.02, 0.5, 0.86, (s * w) / 2, 0.5, 0); box(S, 'wood', F, 0.55, H * 0.55, 0.5, (s * w) / 2, H * 0.28, -2.6); irimoya2(S, F.clone().multiply(at((s * w) / 2, 0, -1.6, Math.PI / 2)), 4, 2.2, H * 0.52, 0.9); }
    for (const s of [-1, 1]) { const leaf = F.clone().multiply(at(s * (w / 2 - 0.4), 0, -0.3, s * 1.25)); box(S, 'wood', leaf, w * 0.45, H * 0.6, 0.2, -s * w * 0.225, H * 0.31, 0); for (const yy of [0.12, 0.3, 0.48]) box(S, 'iron', leaf, w * 0.45, 0.22, 0.26, -s * w * 0.225, H * yy, 0); }
    box(S, 'wood', F, w + 2.4, 1.0, 0.9, 0, H * 0.68, 0);
    box(S, 'plaster', F, w + 1.4, 0.7, 0.5, 0, H * 0.75, 0);
    gable(S, F, w + 5, 5.4, H * 0.78, H * 0.24, DARK, 0.9);
  };
  const irimoya2 = (S, F, w, d, y0, h) => gable(S, F, w, d, y0, h, DARK, 0.3);

  // ── 오사카성 천수각: 돌 받침 13.3m + 5층 지붕, 용마루 물고기까지 54.8m
  {
    const S = scope('OsakaTenshu', true), G = 29.2, F = at(-4.2, G, -8.1, -0.092), st = GREENROOF, b = 13.3;
    stoneBase(S, F, 37.5, 42, 31.4, 35.4, -1.2, b, 'base');
    // 작은 천수대와 앞 계단 (남쪽)
    const P = at(-9.4, G, 25.4, -0.092);
    stoneBase(S, P, 26, 26, 23.4, 24, -1, 6.6, 'base');
    for (let k = 0; k < 22; k++) box(S, 'granite', P, 8.4, 0.34, 0.62, 4, 6.45 - k * 0.3, 12.3 + k * 0.55);
    for (const s of [-1, 1]) for (let k = 0; k < 8; k++) box(S, 'granite', P, 0.7, 0.9, 1.6, 4 + s * 4.4, 6.6 - k * 0.83, 12.6 + k * 1.52);
    for (let k = 0; k < 12; k++) box(S, 'granite', P, 6, 0.3, 0.5, 5, 6.5 + k * 0.28, -9.2 - k * 0.42);
    // 현관
    box(S, 'black', F, 6.4, 5, 0.4, 0, b - 2.4, 18.4); box(S, 'leaf', F, 6.7, 0.3, 0.5, 0, b + 0.1, 18.45);
    gable(S, F.clone().multiply(at(0, 0, 18.4, Math.PI / 2)), 6, 9, b + 0.4, 2.6, st);
    const T = [ // 벽 폭·깊이, 벽 아래·위, 처마 폭·깊이, 지붕 안쪽 폭·깊이·높이
      [27.6, 31.4, b - 0.2, 19.6, 32.6, 36.4, 22.8, 26.6, 23],
      [22.9, 26.7, 22.4, 26.6, 27.8, 31.6, 18.4, 22, 29.8],
      [18.5, 22.1, 29.2, 33, 23.2, 26.8, 14.6, 17.2, 35.8],
      [14.7, 17.3, 35.2, 38.9, 19, 21.6, 11.6, 13.4, 41.2]
    ];
    for (const [w, d, y0, y1, We, De, Wi, Di, yi] of T) {
      wbox(S, 'shikkui', F, w, d, y0, y1 + 0.3, 7.2, 3.6);
      skirt(S, F, We, De, Wi, Di, y1, yi, 0.95, st);
      for (const s of [-1, 1]) for (const t of [-1, 1]) box(S, 'leaf', F, 0.5, 0.42, 0.5, (s * We) / 2 * 1.02, y1 + 0.85, (t * De) / 2 * 1.02); // 처마 끝 금장식
    }
    // 지붕마다 얹힌 삼각 박공: [면(0 남 1 동 2 북 3 서), 옆으로, 폭, 높이, 바닥 y, 바깥 끝, 길이]
    const side = (i) => F.clone().multiply(new THREE.Matrix4().makeRotationY((i * Math.PI) / 2));
    for (const [i, off, w, h, y, out, len] of [
      [1, -7, 8.4, 4.2, 20.1, 15.4, 5], [1, 7, 8.4, 4.2, 20.1, 15.4, 5], [3, -7, 8.4, 4.2, 20.1, 15.4, 5], [3, 7, 8.4, 4.2, 20.1, 15.4, 5],
      [0, 0, 14.5, 6.6, 27.1, 15, 6.5], [2, 0, 14.5, 6.6, 27.1, 15, 6.5],
      [1, 0, 12.5, 5.6, 33.4, 11, 5.5], [3, 0, 12.5, 5.6, 33.4, 11, 5.5],
      [0, 0, 7.4, 2.5, 39.2, 10.4, 4.5], [2, 0, 7.4, 2.5, 39.2, 10.4, 4.5]
    ]) gable(S, side(i).multiply(at(off, 0, out - len / 2, Math.PI / 2)), len, w, y, h, st, 0.8);
    // 맨 위층: 난간을 두른 전망 마루, 검은 옻칠과 금 호랑이
    box(S, 'black', F, 14.6, 0.5, 16.2, 0, 41.2, 0);
    for (const s of [-1, 1]) { for (const y of [41.9, 42.5]) { box(S, 'black', F, 14.6, 0.16, 0.16, 0, y, s * 8); box(S, 'black', F, 0.16, 0.16, 16.2, s * 7.2, y, 0); } for (let k = -4; k <= 4; k++) { box(S, 'leaf', F, 0.2, 1.4, 0.2, k * 1.8, 42, s * 8); box(S, 'leaf', F, 0.2, 1.4, 0.2, s * 7.2, 42, k * 2); } }
    wbox(S, 'gold', F, 11.2, 12.8, 41.2, 47, 1, 1, true);
    skirt(S, F, 16.4, 18, 9.6, 8.2, 46.7, 49.2, 1.1, st);
    gable(S, F, 10.8, 8.8, 49.1, 3.6, st);
    for (const s of [-1, 1]) { // 금 샤치호코
      const Q = F.clone().multiply(at(s * 4.9, 53, 0, s > 0 ? Math.PI : 0));
      S.put('leaf', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[1.0, 0.35, 0], [0.35, 0.3, 0], [-0.1, 0.8, 0], [0.05, 1.5, 0], [0.5, 2, 0]].map((p) => new THREE.Vector3(...p))), 12, 0.36, 7), Q);
      S.put('leaf', new THREE.ConeGeometry(0.62, 1.1, 4).scale(1, 1, 0.3).rotateZ(-0.6).translate(0.75, 2.15, 0), Q);
      S.put('leaf', new THREE.SphereGeometry(0.5, 8, 6).translate(1, 0.42, 0), Q);
    }
  }

  // 천수각 동쪽 배수지: 돌로 두른 네모난 잔디 언덕
  { const F = at(63, 29.2, 10, -0.05); stoneBase(city, F, 88, 108, 82, 102, -0.6, 7.6); box(city, 'lawn', F, 80.5, 0.5, 100.5, 0, 7.6, 0); }

  // ── 오테몬: 고려문 → 네모 마당 → 다몬야구라
  {
    const S = scope('OsakaOtemon', true);
    korai(S, -260.8, 247.5, -Math.PI / 2, 6.4, 8.6);
    const y = groundY(-245, 235);
    for (const [r, gate] of [[[-243, 215.2, 41, 13.6, 0.05], true], [[-225.4, 243, 58, 9.6, -Math.PI / 2 + 0.07], false]]) {
      const [x, z, w, d, yaw] = r, F = at(x, y, z, yaw);
      if (gate) { for (const s of [-1, 1]) box(S, 'rampart', F, (w - 8) / 2, 5.4, d - 0.6, s * (w / 4 + 2), 2.4, 0); for (const s of [-1, 1]) { box(S, 'iron', F, 3.8, 5, 0.3, s * 1.95, 2.5, d / 2 - 1.6); box(S, 'wood', F, 0.8, 5.2, 0.8, s * 4.1, 2.6, d / 2 - 0.4); } box(S, 'black', F, 8, 5.2, 0.2, 0, 2.6, 0); box(S, 'wood', F, 9.4, 0.8, d, 0, 5.2, 0); } else box(S, 'rampart', F, w, 5.4, d - 0.6, 0, 2.4, 0);
      wbox(S, 'yagura', F, w, d, 5.1, 10.4);
      irimoya(S, F, w + 3, d + 3, 10.1, 4.9, DARK, 0.6);
    }
    dobei(S, [[-261, 242.6], [-261.5, 226]]);
    dobei(S, [[-261, 252.6], [-260.5, 262], [-232, 273]]);
  }
  // 망루들
  for (const [id, H, t] of [[48123162, 15, 2], [48123165, 16.5, 2], [48229768, 15.5, 2], [360013203, 16, 2]]) { const b = BLDS.find((o) => o.id === id); if (b) { const o = obb(b.q), y = base(b.q)[1]; if (id === 360013203) { o[2] = 16; o[3] = 14.5; } yagura(city, o, y, H, t); } }
  dobei(city, [[-234, 279], [-235, 340], [-171, 345]]);
  dobei(city, [[-148, 363], [-60, 384], [120, 401], [180, 398]]);

  // ── 사쿠라몬과 타코이시
  {
    const S = scope('OsakaSakuramon', true), y = groundY(-18.5, 226);
    korai(S, -18.4, 231.6, 0, 6.2, 8.8);
    dobei(S, [[-24.5, 231], [-88, 233]]); dobei(S, [[-12.4, 231], [100, 226]]);
    // 문 안쪽 마당 돌담. 가운데가 높이 5.5m · 폭 11.7m 타코이시
    const F = at(4, y, 208, 0);
    box(S, 'rampart', F, 34, 6.6, 5, 0, 3.1, 0);
    box(S, 'copingstone', F, 34.2, 0.3, 5.2, 0, 6.5, 0);
    for (const [x, w, h] of [[-4, 11.7, 5.5], [5.6, 6.6, 5], [-12.6, 5, 4.6], [12.6, 6.4, 4.4]]) S.put('granite', new THREE.IcosahedronGeometry(1, 3).scale(w * 0.62, h * 0.62, 0.7).translate(x, h / 2, 2.4), F);
  }
  // 아오야몬
  { const F = at(209, groundY(209, -147), -147, -0.84); for (const s of [-1, 1]) box(city, 'rampart', F, 7, 5, 9, s * 7.5, 2, 0); box(city, 'iron', F, 8, 4.8, 0.4, 0, 2.4, 1); wbox(city, 'yagura', F, 21, 8.4, 4.4, 8.6); irimoya(city, F, 24, 11.4, 8.4, 4.2, DARK, 0.6); }

  // ── 고쿠라쿠바시: 안쪽 해자를 건너 북쪽에서 천수각으로
  const DECK = []; // [x, z, 반폭, y]: 차·사람이 다리 위로 다니게
  const deckY = (x, z) => { let y = -1e9; for (const d of DECK) if (Math.abs(d[0] - x) < d[2] + 1.5 && Math.abs(d[1] - z) < d[2] + 1.5 && d[3] > y) y = d[3]; return y; };
  {
    const S = scope('OsakaGokuraku', true), rail = scope('OsakaGokurakuRail', false), a = [80.5, -208.5], b = [52.5, -147.5], q = resample([a, b], 3), ya = groundY(...a) + 0.1, yb = groundY(...b) + 0.1, n = q.length - 1;
    const ys = q.map((_, i) => ya + (yb - ya) * (i / n) + Math.sin((i / n) * Math.PI) * 1.5), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    strip(S, 'deck', q, ys, 5.4, 4);
    for (const s of [-2.7, 2.7]) {
      const e = offsetLine(q, s);
      for (let i = 1; i < q.length; i++) { quad(S, 'wood', e[i - 1], e[i], ys[i - 1] - 1, ys[i - 1] + 0.1, 0, 1, 0, 1, ys[i] - 1, ys[i] + 0.1); for (const h of [0.55, 1.05]) quad(rail, 'wood', e[i - 1], e[i], ys[i - 1] + h, ys[i - 1] + h + 0.16, 0, 1, 0, 1, ys[i] + h, ys[i] + h + 0.16); }
      e.forEach((p, i) => { rail.put('wood', boxAt(0.3, 1.5, 0.3, p[0], ys[i] + 0.6, p[1])); if (i % 3 === 0) rail.put('leaf', new THREE.SphereGeometry(0.24, 8, 6).scale(1, 1.35, 1).translate(p[0], ys[i] + 1.62, p[1])); });
    }
    q.forEach((p, i) => { DECK.push([p[0], p[1], 2.7, ys[i]]); if (i % 4 !== 2) return; for (const s of [-1.9, 0, 1.9]) rail.put('wood', new THREE.CylinderGeometry(0.34, 0.4, ys[i] - 5.4, 8).translate(p[0] + Math.sin(yaw) * s, (ys[i] + 5) / 2 - 0.4, p[1] + Math.cos(yaw) * s)); });
  }

  // ── 호코쿠 신사: 본전·배전 + 도리이 + 히데요시 동상
  {
    const S = scope('OsakaHokoku', true), y = groundY(92, 335), F = at(92, y, 336, 0.02);
    box(S, 'granite', F, 34, 1, 24, 0, 0.3, 0);
    wbox(S, 'shikkui', F, 20, 9, 0.8, 5.2); irimoya(S, F, 26, 15, 5, 6.2, GREENROOF, 0.8);
    const R = F.clone().multiply(at(0, 0, -9, 0)); // 앞(북쪽) 배전: 기둥만 있는 참배 지붕
    for (let k = -2; k <= 2; k++) for (const z of [-2.6, 2.6]) box(S, 'wood', R, 0.42, 4.6, 0.42, k * 3.4, 2.8, z);
    irimoya(S, R, 19, 9.4, 5, 4.4, GREENROOF, 0.7);
    const t = at(64, groundY(64, 306), 306, Math.PI / 2 + 0.2); // 돌 도리이
    for (const s of [-1, 1]) S.put('granite', new THREE.CylinderGeometry(0.42, 0.52, 7.4, 12).rotateZ(s * 0.035).translate(s * 3.1, 3.7, 0), t);
    box(S, 'granite', t, 9.6, 0.62, 0.8, 0, 7.5, 0); box(S, 'granite', t, 8, 0.5, 0.55, 0, 6.1, 0); box(S, 'granite', t, 0.6, 0.9, 0.5, 0, 6.8, 0);
    const h = at(56, groundY(56, 316), 316, -0.6);
    box(S, 'granite', h, 3.2, 2.4, 3.2, 0, 1.2, 0);
    S.put('bronze', new THREE.CylinderGeometry(0.62, 0.85, 2.5, 12).scale(1.1, 1, 0.75).translate(0, 3.6, 0), h); for (const s of [-1, 1]) { S.put('bronze', new THREE.CylinderGeometry(0.2, 0.52, 1.7, 8).rotateZ(s * 0.42).translate(s * 0.95, 4.05, 0.1), h); box(S, 'bronze', h, 0.55, 0.4, 1.0, s * 0.4, 2.55, 0.25); } S.put('bronze', new THREE.SphereGeometry(0.42, 12, 10).translate(0, 5.35, 0), h); S.put('bronze', new THREE.CylinderGeometry(0.2, 0.42, 0.8, 8).translate(0, 5.95, -0.05), h)
  }

  // ── 오사카성 홀: 성 돌담을 닮은 화강암 벽 + 낮은 타원 지붕
  {
    const S = scope('OsakaJoHall', true), av = groundY(384, -262);
    const cx = 384, cz = -262, F = at(cx, av, cz, 0.78), ell = (k, y, n = 56) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * 62 * k, y, Math.sin(a) * 52 * k); });
    const ring = (mat, A, B) => { const pos = [], uv = []; A.forEach((p, i) => { const j = (i + 1) % A.length, v = [p, A[j], B[j], B[i]]; for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(v[k].x, v[k].y, v[k].z); uv.push(((k === 1 || k === 2 ? i + 1 : i) * 6.4) / 12, v[k].y / 12); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); S.put(mat, g, F); };
    ring('rampart', ell(1.03, -3), ell(0.97, 8.4)); ring('pane', ell(0.93, 8), ell(0.93, 11.4)); ring('hall', ell(0.97, 8.4), ell(0.93, 8.4));
    let p = ell(1.0, 11.2); ring('hall', ell(0.93, 11.2), p);
    for (const [k, y] of [[0.99, 12.4], [0.86, 15.6], [0.68, 18.2], [0.46, 20], [0.24, 21], [0.02, 21.3]]) { const n = ell(k, y); ring('hall', p, n); p = n; }
    for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, c = new THREE.CatmullRomCurve3([[0.99, 12.5], [0.86, 15.8], [0.68, 18.4], [0.46, 20.2], [0.24, 21.2]].map(([k, y]) => new THREE.Vector3(Math.cos(a) * 62 * k, y, Math.sin(a) * 52 * k))); S.put('concrete', new THREE.TubeGeometry(c, 8, 0.28, 4), F); }
  }

  // ── 건물
  const SPECIAL = new Set([34619038, 303446394, 303446384, 48123162, 48123163, 48123164, 48123165, 48229768, 48229767, 303446367, 303446402, 360013203, 176303041]);
  const thin = (q) => { let a = 0, l = 0; q.forEach((p, i) => { const n = q[(i + 1) % q.length]; a += p[0] * n[1] - n[0] * p[1]; l += Math.hypot(n[0] - p[0], n[1] - p[1]); }); return Math.abs(a) / l < 1.3; };
  const MAIN = ROADS.filter((r) => r.cls === 1).flatMap((r) => resample(r.q, 6));
  const nearMain = (x, z, d) => MAIN.some((p) => Math.abs(p[0] - x) < d && Math.abs(p[1] - z) < d);
  const ROOFS = [[0.62, 0.62, 0.6], [0.78, 0.77, 0.74], [0.5, 0.52, 0.53], [0.42, 0.55, 0.47], [0.66, 0.5, 0.42], [0.88, 0.87, 0.84]];
  const WALLS = [[1, 0.97, 0.9], [0.93, 0.84, 0.72], [0.82, 0.83, 0.85], [1, 1, 1], [0.88, 0.76, 0.68], [0.74, 0.76, 0.72], [0.96, 0.9, 0.8]];
  const TOWER = { 176306972: 'curtain', 176306975: 'curtain', 41758955: 'curtain', 164671597: 'white', 42031164: 'strip', 793842034: 'dark', 42031352: 'white', 34596708: 'brown', 87365327: 'tile' };
  BLDS.forEach((b) => {
    if (SPECIAL.has(b.id) || b.h < 2.2 || thin(b.q)) return;
    const r = rng(b.id % 99991), v = r(), [bx, bz] = [(b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2], q = orient(b.q), [lo, av] = base(q);
    if (b.h < 9.5 && inPoly(bx, bz, CASTLE) && b.id !== 34596708) { // 성 안 작은 건물은 일본식
      const o = obb(b.q), F = at(o[0], av, o[1], o[4]), H = Math.min(4, b.h * 0.6);
      if (b.kind === 'roof') for (const s of [-1, 1]) for (const t of [-1, 1]) box(city, 'wood', F, 0.3, H, 0.3, (s * o[2]) / 2.3, H / 2, (t * o[3]) / 2.3); else wbox(city, 'yagura', F, o[2], o[3], -0.6, H, 7.2, 4);
      irimoya(city, F, o[2] + 1.8, o[3] + 1.8, H - 0.2, Math.min(4.5, 1 + Math.min(o[2], o[3]) * 0.3), DARK, 0.35);
      return;
    }
    const mat = TOWER[b.id] || (b.kind === 'apartments' || b.kind === 'house' ? (v < 0.6 ? 'tile' : 'brown') : b.h > 60 ? (v < 0.6 ? 'curtain' : 'dark') : ['tile', 'white', 'strip', 'brown', 'dark', 'tile', 'white', 'strip'][Math.floor(v * 8)]);
    K.tint = b.h > 60 || TOWER[b.id] ? [0.95, 0.95, 0.96] : WALLS[Math.floor(r() * WALLS.length)];
    const y1 = av + b.h, shop = b.h > 8 && nearMain(bx, bz, 34) && r() < 0.45 ? 4.2 : 0;
    if (shop) walls(city, 'shop', q, av, av + shop, 4.4, 4.2 / 8, 0);
    walls(city, mat, q, av + shop, y1 + 0.8, BAY, FLOOR, Math.floor(r() * 8));
    if (lo < av - 0.05) walls(city, 'concrete', q, lo - 0.5, av);
    K.tint = ROOFS[Math.floor(r() * ROOFS.length)];
    cap(city, 'roof', q, y1);
    const w = Math.min(b.box[2] - b.box[0], b.box[3] - b.box[1]);
    if (b.h > 8 && w > 7) for (let k = 0; k < Math.min(4, 1 + w / 14); k++) { const x = bx + (r() - 0.5) * w * 0.5, z = bz + (r() - 0.5) * w * 0.5, H = 1.6 + r() * 2.4; if (inPoly(x, z, q)) put('roofBox', boxAt(2.4 + r() * 4, H, 2 + r() * 3, x, y1 + H / 2, z)); }
    K.tint = [1, 1, 1];
  });

  // ── 다리
  const ends = new Set(PATHS.filter((p) => p.layer && !p.steps).flatMap((p) => p.q.map((a) => `${Math.round(a[0])},${Math.round(a[1])}`)));
  const isTop = (p) => ends.has(`${Math.round(p[0])},${Math.round(p[1])}`);
  const bridge = (q0, w, foot, steps) => {
    const q = resample(q0, 5), n = q.length - 1;
    if (n < 1 || !q.some(([x, z]) => inBox(x, z, -6))) return;
    const wet = q.filter((p) => inWater(p[0], p[1])).length > n * 0.25, a = groundY(...q[0]) + 0.12, b = groundY(...q[n]) + 0.12, up = foot && !wet ? 5.6 : 0;
    const A = a + (steps ? (isTop(q[0]) ? 5.6 : 0) : up), B = b + (steps ? (isTop(q[n]) ? 5.6 : 0) : up), ys = q.map((_, i) => A + (B - A) * (i / n) + (wet ? Math.sin((i / n) * Math.PI) * Math.min(3, n * 0.16) : 0));
    strip(city, foot ? 'deck' : 'asphalt', q, ys, w, 6);
    strip(city, 'concrete', q, ys.map((y) => y - 0.9), w, 6);
    for (const s of [-w / 2, w / 2]) { const e = offsetLine(q, s); for (let i = 1; i <= n; i++) { quad(city, 'concrete', e[i - 1], e[i], ys[i - 1] - 0.9, ys[i - 1] + 0.25, 0, 1, 0, 1, ys[i] - 0.9, ys[i] + 0.25); quad(city, 'sound', e[i - 1], e[i], ys[i - 1] + 0.95, ys[i - 1] + 1.1, 0, 1, 0, 1, ys[i] + 0.95, ys[i] + 1.1); put('steel', boxAt(0.12, 1.1, 0.12, e[i][0], ys[i] + 0.55, e[i][1])); } }
    q.forEach((p, i) => { DECK.push([p[0], p[1], w / 2, ys[i]]); if (i % 5 !== 2 || steps || occ(p[0], p[1]) === 2 && !wet) return; const g = wet ? -1 : groundY(p[0], p[1]) - 0.5; if (ys[i] - g > 2) put('concrete', boxAt(foot ? 0.9 : 2.2, ys[i] - 0.9 - g, foot ? 0.9 : 2.2, p[0], (ys[i] - 0.9 + g) / 2, p[1])); });
  };
  for (const rd of ROADS) if (rd.layer) bridge(rd.q, rd.w + (rd.cls === 1 ? 4 : 1.4), false, false);
  for (const p of PATHS) if (p.layer && !(Math.hypot(p.q[0][0] - 78, p.q[0][1] + 203) < 3)) bridge(p.q, Math.max(3, p.w), true, !!p.steps);

  // ── 철도와 고속도로
  const line = (list, up) => list.map(([k, layer, f]) => ({ k, layer, q: resample(pts(f), 8) })).map((l) => ({ ...l, ys: l.q.map(([x, z]) => (inBox(x, z) ? groundY(x, z) : elevRaw(x, z)) + up(l.layer, x, z)) }));
  const joinAll = (list) => { // 끝이 맞닿는 조각을 이어 높이를 매끄럽게
    const L = [...list];
    for (let hit = true; hit;) { hit = false; out: for (let i = 0; i < L.length; i++) for (let j = 0; j < L.length; j++) { if (i === j || L[i].k !== L[j].k) continue; const a = L[i].q, b = L[j].q, e = a[a.length - 1]; if (Math.hypot(e[0] - b[0][0], e[1] - b[0][1]) > 0.4 || a.length < 2 || b.length < 2) continue; const u = a[a.length - 2]; if ((e[0] - u[0]) * (b[1][0] - b[0][0]) + (e[1] - u[1]) * (b[1][1] - b[0][1]) < 0) continue; L[i] = { k: L[i].k, layer: 0, q: [...a, ...b.slice(1)], ys: [...L[i].ys, ...L[j].ys.slice(1)] }; L.splice(j, 1); hit = true; break out; } }
    return L.filter((l) => l.q.length > 3).map((l) => ({ ...l, ys: smooth(l.ys, 7) }));
  };
  const chop = (l, m) => { let best = [], run = []; l.q.forEach((p, i) => { if (inBox(p[0], p[1], m)) { run.push(i); if (run.length > best.length) best = run; } else run = []; }); return { ...l, q: best.map((i) => l.q[i]), ys: best.map((i) => l.ys[i]) }; };
  const rails = joinAll(line(D.rails, (l) => (l > 1 ? 9 : l ? 6.5 : 0.5))).map((l) => chop(l, 12)).filter((l) => l.q.length > 4);
  const over = ([x, z]) => occ(x, z) === 2 || occ(x, z) === 3;
  for (const { q, ys } of rails) {
    strip(city, 'track', q, ys, 4.2, 5);
    for (const s of [-2.1, 2.1]) { const e = offsetLine(q, s); for (let i = 1; i < q.length; i++) { const g = groundY(q[i][0], q[i][1]), high = ys[i] - g > 3 || over(q[i]) || over(q[i - 1]); quad(city, 'concrete', e[i - 1], e[i], high ? ys[i - 1] - 1.4 : g - 1.5, ys[i - 1] + (high ? 0.7 : 0.05), 0, 1, 0, 1, high ? ys[i] - 1.4 : g - 1.5, ys[i] + (high ? 0.7 : 0.05)); } }
    q.forEach((p, i) => { const g = groundY(p[0], p[1]); if (i % 3 === 1 && ys[i] - g > 3) { if (!over(p)) put('concrete', boxAt(1.3, ys[i] - g, 1.3, p[0], (ys[i] - 1.2 + g) / 2, p[1])); } if (i % 5 === 0) { const e = offsetLine(q, 2.5)[i]; put('steel', boxAt(0.22, 6.6, 0.22, e[0], ys[i] + 3, e[1])); put('steel', boxAt(0.12, 0.12, 0.12, p[0], ys[i] + 5.9, p[1])); } });
    strip(city, 'concrete', q, ys.map((y) => y - 1.2), 4.2, 5);
  }
  const expy = joinAll(line(D.expy.map(([l, k, f]) => [k, l, f]), (l) => (l > 2 ? 10.5 : l ? 5 : 0.35))).map((l) => chop(l, 12)).filter((l) => l.q.length > 3);
  for (const { k, q, ys } of expy) {
    const w = k ? 8.6 : 5.4;
    strip(city, 'asphalt', q, ys, w, 10); strip(city, 'concrete', q, ys.map((y) => y - 1.4), w, 10);
    for (const s of [-w / 2, w / 2]) { const e = offsetLine(q, s); for (let i = 1; i < q.length; i++) { quad(city, 'concrete', e[i - 1], e[i], ys[i - 1] - 1.4, ys[i - 1] + 0.9, 0, 1, 0, 1, ys[i] - 1.4, ys[i] + 0.9); if (ys[i] - groundY(...q[i]) > 6) quad(city, 'sound', e[i - 1], e[i], ys[i - 1] + 0.9, ys[i - 1] + 2.4, 0, 1, 0, 1, ys[i] + 0.9, ys[i] + 2.4); } }
    q.forEach((p, i) => { if (k && i % 2 === 0 && i + 1 < q.length) { const n = q[i + 1]; put('line', boxAt(4.5, 0.03, 0.18, 0, 0, 0), at((p[0] + n[0]) / 2, (ys[i] + ys[i + 1]) / 2 + 0.05, (p[1] + n[1]) / 2, -Math.atan2(n[1] - p[1], n[0] - p[0]))); } const g = groundY(p[0], p[1]); if (i % 4 === 0 && ys[i] - g > 4.5) put('concrete', boxAt(1.9, ys[i] - g - 0.6, 1.9, p[0], (ys[i] - 1.6 + g) / 2, p[1])); });
  }

  // ── 가로등·나무
  const r = rng(77), trees = [], pines = [], sakura = [], lampsAt = [], used = new Map();
  const free = (x, z, d) => { const cx = Math.floor(x / 6), cz = Math.floor(z / 6); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const u of used.get(`${cx + a},${cz + b}`) || []) if (Math.hypot(u[0] - x, u[1] - z) < d) return false; const k = `${cx},${cz}`; if (!used.has(k)) used.set(k, []); used.get(k).push([x, z]); return true; };
  const lampPost = (x, z, h) => { const y = groundY(x, z); put('steel', new THREE.CylinderGeometry(0.07, 0.12, h, 6).translate(x, y + h / 2, z)); put('lamp', new THREE.SphereGeometry(0.3, 8, 6).translate(x, y + h, z)); lampsAt.push([x, z]); };
  for (const rd of ROADS) if (rd.cls === 1 && !rd.layer) for (const s of [-1, 1]) offsetLine(resample(rd.q, 15), s * (rd.w / 2 + 1.7)).forEach(([x, z], i) => { if (!inBox(x, z, -8) || [1, 2, 3].includes(occ(x, z)) || expy.some((e) => e.q.some((o) => Math.hypot(o[0] - x, o[1] - z) < 7)) || !free(x, z, 10)) return; if (i % 3 === 0) lampPost(x, z, 8); else trees.push([x, z, 0.45 + r() * 0.2]); });
  for (const p of PATHS) if (!p.layer && p.w > 3.5) offsetLine(resample(p.q, 26), p.w / 2 + 1).forEach(([x, z]) => { if (inBox(x, z, -8) && !occ(x, z) && free(x, z, 12)) lampPost(x, z, 4.6); });
  const clearView = (x, z) => x > 48 && x < 122 && z > 276 && z < 330; // 신사 앞마당은 비워 둠
  const scatter = (q, step, fn) => { const [a, b, c, d] = boxOf(q); for (let z = b; z < d; z += step) for (let x = a; x < c; x += step) { const X = x + r() * step, Z = z + r() * step; if (inBox(X, Z, -6) && !clearView(X, Z) && inPoly(X, Z, q) && !occ(X, Z) && !occ(X + 1.6, Z) && !occ(X - 1.6, Z) && !occ(X, Z + 1.6) && !occ(X, Z - 1.6)) fn(X, Z); } };
  const D0 = SMALL ? 1.7 : 1;
  for (const a of GREEN) {
    if (a.id === 159278501) scatter(a.q, 15 * D0, (x, z) => { if (!(Math.abs(x + 262) < 48 && Math.abs(z - 10) < 62) && free(x, z, 9)) sakura.push([x, z, 0.85 + r() * 0.4]); });
    else if (a.id === 163566553) scatter(a.q, 7.5 * D0, (x, z) => { if (free(x, z, 5)) sakura.push([x, z, 0.42 + r() * 0.2]); });
    else if (a.k === 2) scatter(a.q, 8.4 * D0, (x, z) => { if (free(x, z, 5.4)) (r() < (inPoly(x, z, CASTLE) ? 0.35 : 0.12) ? pines : trees).push([x, z, 0.6 + r() * 0.42]); });
    else if (a.k === 1) scatter(a.q, 19 * D0, (x, z) => { if (free(x, z, 9)) trees.push([x, z, 0.5 + r() * 0.35]); });
  }
  for (let i = 0; i < 46; i++) { const x = 28 + r() * 70, z = -34 + r() * 88; if (free(x, z, 9)) trees.push([x, z, 0.6 + r() * 0.3, 7.8]); }
  scatter(HONMARU, 21 * D0, (x, z) => { if (!(x > 18 && x < 110 && z > -48 && z < 68) && Math.hypot(x + 4, z + 8) > 48 && Math.hypot(x + 5, z - 34) > 34 && free(x, z, 10)) (r() < 0.45 ? pines : r() < 0.5 ? sakura : trees).push([x, z, 0.6 + r() * 0.3]); });

  for (const [k, x, z, s] of [['ground', X0, Z0, SIZE], ['groundIn', X0 + I0 * CELL, Z0 + J0 * CELL, CELL * IN]]) { mats[k].emissiveMap = glowMap(x, z, s, lampsAt); mats[k].emissive.set('#ffffff'); mats[k].emissiveIntensity = 0; }
  for (const S of overlays) S.flush();
  const plant = (name, geo, mat, list, k, tone) => {
    if (!list.length) return;
    const I = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D(), c = new THREE.Color();
    I.name = name;
    I.userData.sharedTreeAsset = mat === getBotanicalMaterials().heroMat;
    list.forEach(([x, z, s, up = 0], i) => { d.position.set(x, groundY(x, z) + up - 0.1, z); d.rotation.set(0, r() * 6.3, 0); d.scale.setScalar(s * k); d.updateMatrix(); I.setMatrixAt(i, d.matrix); I.setColorAt(i, tone(c)); });
    I.castShadow = !SMALL;
    I.receiveShadow = true;
    I.computeBoundingSphere();
    city.root.add(I);
  };
  const T = getBotanicalTreeTemplates(), { heroMat } = getBotanicalMaterials(), green = (c) => { const v = 1.5 + r() * 0.5; return c.setRGB(v * (0.95 + r() * 0.2), v, v * 0.8); };
  plant('OsakaTrees', T.urbanZelkova, heroMat, trees, 1.45, green);
  plant('OsakaPines', T.urbanPine, heroMat, pines, 1.3, green);
  const bloomMat = M('Blossom', '#ffffff', 0.9, { vertexColors: true, emissive: '#ffc9da', emissiveIntensity: 0 });
  plant('OsakaSakura', blossomGeo(), bloomMat, sakura, 1, (c) => { const v = 0.92 + r() * 0.1; return c.setRGB(v, v * (0.9 + r() * 0.08), v * 0.96); });

  const life = buildOsakaLife({ roads: ROADS, paths: PATHS, rails, expy, roadY: (x, z) => Math.max(groundY(x, z), deckY(x, z)), small: SMALL });
  city.root.add(life.root);

  overlays[0].setNight = (b) => {
    const L = THREE.MathUtils.smoothstep(b, 0.2, 0.85);
    for (const k of ['curtain', 'tile', 'strip', 'brown', 'dark', 'white']) mats[k].emissiveIntensity = 0.62 * L;
    mats.shop.emissiveIntensity = 0.08 + 0.95 * L;
    mats.ground.emissiveIntensity = mats.groundIn.emissiveIntensity = 0.55 * L;
    mats.lamp.emissiveIntensity = 1.9 * L;
    mats.shikkui.emissiveIntensity = 0.62 * L; mats.yagura.emissiveIntensity = 0.4 * L; mats.plaster.emissiveIntensity = 0.36 * L; mats.under.emissiveIntensity = 0.42 * L;
    mats.gold.emissiveIntensity = 0.6 * L; mats.leaf.emissiveIntensity = 0.5 * L; mats.copper.emissiveIntensity = 0.3 * L; mats.base.emissiveIntensity = 0.32 * L; mats.rampart.emissiveIntensity = 0.1 * L;
    mats.hall.emissiveIntensity = 0.1 * L; mats.pane.emissiveIntensity = 0.7 * L; bloomMat.emissiveIntensity = 0.12 * L;
    life.setNight(b);
  };
  overlays[0].tick = (dt, t) => life.tick(dt, t);
  return overlays.map((S) => ({ root: S.root, setNight: S.setNight || (() => {}), tick: S.tick, highlight: S.highlight }));
}

// 벚나무: 줄기 + 뭉게뭉게한 꽃 덩어리
function blossomGeo() {
  const r = rng(5), parts = [], tint = (g, f) => { const n = g.index ? g.toNonIndexed() : g, p = n.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3); n.setAttribute('color', new THREE.BufferAttribute(c, 3)); n.deleteAttribute('uv'); return n; };
  parts.push(tint(new THREE.CylinderGeometry(0.16, 0.3, 2.8, 6).translate(0, 1.4, 0), () => [0.13, 0.09, 0.07]));
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, d = i ? 1.2 + r() * 1.3 : 0, s = 1.25 + r() * 0.75, g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const h = 0.82 + 0.36 * Math.abs(Math.sin(p.getX(k) * 7.1 + p.getY(k) * 5.3 + p.getZ(k) * 9.7 + i)); p.setXYZ(k, p.getX(k) * h, p.getY(k) * h * 0.72, p.getZ(k) * h); }
    g.scale(s, s, s).translate(Math.cos(a) * d, 3.5 + r() * 1.3, Math.sin(a) * d);
    g.computeVertexNormals();
    parts.push(tint(g, (x, y, z) => { const v = 0.78 + 0.2 * Math.abs(Math.sin(x * 6 + z * 8 + y * 5)), u = Math.min(1, Math.max(0, (y - 2.4) / 3)); return [v, v * (0.5 + 0.16 * u), v * (0.6 + 0.14 * u)]; }));
  }
  return mergeGeometries(parts);
}
