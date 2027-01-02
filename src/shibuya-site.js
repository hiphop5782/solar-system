// 시부야 중심부(반경 450m): 실제 지도(OSM)대로 바닥·도로·횡단보도·건물·JR 고가·긴자선·수도고속도로와 명소를 다시 지음.
// 좌표는 모델 로컬 m, x 동 · z 남. © OpenStreetMap contributors (ODbL)
// GLB는 땅속으로 복개된 시부야강을 호수로, 고가인 야마노테선을 도로와 같은 높이로 그리고 역 둘레 건물을 비워 두었음.
import * as THREE from 'three';
import { rng, canvasTex, boxAt } from './gwanghwamun-gate.js?v=376';
import { getBotanicalTreeTemplates, getBotanicalMaterials } from './tree-upgrade.js?v=376';
import { SMALL, BAY, FLOOR, pts, resample, offsetLine, inPoly, facade, shopTex, labelTex, trackTex, dropCutTrees, createKit } from './jp-city-kit.js?v=376';
import { SHIBUYA as D } from './data/shibuya.js?v=376';
import { buildShibuyaLife } from './shibuya-life.js?v=376';

const [CX, CZ, R] = D.c;
const CELL = 6.5, NC = 142, GX0 = CX - (CELL * NC) / 2, GZ0 = CZ - (CELL * NC) / 2;
const I0 = 40, J0 = 46, IN = 40; // 교차로 둘레만 고해상도 바닥
const RAIL_Y = 8.4, GINZA_Y = 15.2;

// ── 표고: 73m 격자라 둘레 평균으로 꺾임을 없앰. +0.45 는 GLB 도로 높이와 맞춘 값
const EL = D.elev, ES = (EL.x1 - EL.x0) / (EL.n - 1);
function elevRaw(x, z) {
  const u = THREE.MathUtils.clamp((x - EL.x0) / ES, 0, EL.n - 1.001), v = THREE.MathUtils.clamp((z - EL.x0) / ES, 0, EL.n - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h = EL.h, k = j * EL.n + i;
  return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + EL.n] * (1 - a) + h[k + EL.n + 1] * a) * b) / 10;
}
function elevSmooth(x, z) {
  let s = 0;
  for (const dx of [-26, 0, 26]) for (const dz of [-26, 0, 26]) s += elevRaw(x + dx, z + dz);
  return s / 9;
}
const HG = new Float32Array((NC + 1) * (NC + 1));
for (let j = 0; j <= NC; j++) for (let i = 0; i <= NC; i++) {
  const x = GX0 + i * CELL, z = GZ0 + j * CELL, e = Math.min(1, Math.max(0, (Math.hypot(x - CX, z - CZ) - R + 90) / 90));
  HG[j * (NC + 1) + i] = 0.45 + elevSmooth(x, z) * (1 - e) + elevRaw(x, z) * e;
}
export function groundY(x, z) {
  const u = (x - GX0) / CELL, v = (z - GZ0) / CELL;
  if (u < 0 || v < 0 || u >= NC || v >= NC) return elevRaw(x, z) + 0.45;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * (NC + 1) + i;
  return (HG[k] * (1 - a) + HG[k + 1] * a) * (1 - b) + (HG[k + NC + 1] * (1 - a) + HG[k + NC + 2] * a) * b;
}

const ROADS = D.roads.map(([cls, w, lanes, one, f]) => ({ cls, w: w / 10, lanes, one, q: pts(f) }));
const BLDS = D.buildings.map(([id, h, name, kind, f]) => ({ id, h: h / 10, name, kind, q: pts(f) }));
// 스크램블 교차로: 네 변 + 대각선 둘 [x0,z0,x1,z1,폭]
export const SCRAMBLE = [[-29, -13, -27, 13, 7], [-22, -19, 10, -17, 7], [15, -14, 13, 14, 8], [-22, 17, 8, 20, 7], [-23, -14, 9, 14, 7.5], [11, -13, -19, 14, 5]];
export const SCR = { x: -7, z: 0 };

// ── 1m 칸 지도: 1 건물, 2 차도 (가로등·나무·사람이 엉뚱한 곳에 서지 않게)
const OC = 924, OCC = new Uint8Array(OC * OC), OX = CX - OC / 2, OZ = CZ - OC / 2;
export const occ = (x, z) => { const i = Math.floor(x - OX), j = Math.floor(z - OZ); return i < 0 || j < 0 || i >= OC || j >= OC ? 1 : OCC[j * OC + i]; };
for (const r of ROADS) {
  if (r.cls > 2) continue;
  for (const [x, z] of resample(r.q, 1.5)) {
    const w = r.w / 2;
    for (let j = Math.floor(z - w - OZ); j <= z + w - OZ; j++) for (let i = Math.floor(x - w - OX); i <= x + w - OX; i++) {
      if (i >= 0 && j >= 0 && i < OC && j < OC && Math.hypot(i + 0.5 + OX - x, j + 0.5 + OZ - z) <= w) OCC[j * OC + i] = 2;
    }
  }
}
for (const b of BLDS) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of b.q) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  b.box = [x0, z0, x1, z1];
  for (let j = Math.max(0, Math.floor(z0 - OZ)); j <= Math.min(OC - 1, z1 - OZ); j++) for (let i = Math.max(0, Math.floor(x0 - OX)); i <= Math.min(OC - 1, x1 - OX); i++) {
    if (inPoly(i + 0.5 + OX, j + 0.5 + OZ, b.q)) OCC[j * OC + i] = 1;
  }
}

// ── 바닥 그림: 길을 전부 한 장에 겹쳐 그리므로 도로끼리 어긋나거나 뜨지 않음
function paintGround(x0, z0, size, px, fine) {
  const c = document.createElement('canvas'), m = document.createElement('canvas');
  c.width = c.height = m.width = m.height = px;
  const g = c.getContext('2d'), k = m.getContext('2d'), s = px / size, r = rng(11);
  g.fillStyle = '#8b8984';
  g.fillRect(0, 0, px, px);
  for (let i = 0; i < px * (fine ? 9 : 5); i++) {
    const v = r() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${0.02 + r() * 0.04})`;
    const w = (0.5 + r() * 2.4) * s;
    g.fillRect(r() * px, r() * px, w, w);
  }
  const T = (q) => { g.beginPath(); q.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); };
  for (const x of [g, k]) { x.setTransform(s, 0, 0, s, -x0 * s, -z0 * s); x.lineJoin = 'round'; x.lineCap = 'round'; }
  // 보도블록 줄눈
  if (fine) {
    g.strokeStyle = 'rgba(40,38,36,.16)';
    g.lineWidth = 0.05;
    g.beginPath();
    for (let a = 0; a <= size; a += 1.2) { g.moveTo(x0 + a, z0); g.lineTo(x0 + a, z0 + size); g.moveTo(x0, z0 + a); g.lineTo(x0 + size, z0 + a); }
    g.stroke();
  }
  for (const f of D.parks) { T(pts(f)); g.fillStyle = '#4c6a38'; g.fill(); }
  // 하치코 앞 광장: 붉은 기운의 화강석
  T([[-3, 22], [40, 20], [42, 60], [-8, 60], [-10, 50]]);
  g.fillStyle = 'rgba(150,120,104,.45)';
  g.fill();
  const byCls = [4, 3, 2, 1];
  for (const cls of byCls) for (const rd of ROADS) if (rd.cls === cls && cls < 3) { T(rd.q); g.lineWidth = rd.w + (cls === 1 ? 7 : 3.4); g.strokeStyle = cls === 1 ? '#9b9890' : '#928f88'; g.stroke(); }
  for (const cls of byCls) for (const rd of ROADS) if (rd.cls === cls && cls !== 3) { T(rd.q); g.lineWidth = rd.w + 0.55; g.strokeStyle = '#c3c0b8'; g.stroke(); }
  for (const cls of byCls) for (const rd of ROADS) {
    if (rd.cls !== cls) continue;
    T(rd.q);
    g.lineWidth = rd.w;
    g.strokeStyle = { 1: '#3b3d40', 2: '#46484a', 3: '#a08a78', 4: '#55565a' }[cls];
    g.stroke();
    if (cls < 3) { k.beginPath(); rd.q.forEach(([x, z], i) => (i ? k.lineTo(x, z) : k.moveTo(x, z))); k.lineWidth = rd.w - 0.3; k.strokeStyle = '#fff'; k.stroke(); }
  }
  // 교차로 안쪽은 넓은 아스팔트
  const X = [[-30, -11], [-14, -17], [-2, -20], [12, -17], [22, -8], [22, 6], [12, 13], [4, 19], [-12, 20], [-24, 12], [-32, 8]];
  for (const x of [g, k]) { x.beginPath(); X.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = x === g ? '#3b3d40' : '#fff'; x.fill(); }
  // 차선: 갈림목에서 떨어진 구간만
  const deg = new Map(), key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
  for (const rd of ROADS) if (rd.cls === 1) rd.q.forEach((p, i) => deg.set(key(p), (deg.get(key(p)) || 0) + (i && i < rd.q.length - 1 ? 2 : 1)));
  const knots = [...deg].filter(([, n]) => n > 2).map(([a]) => a.split(',').map(Number));
  g.lineCap = 'butt';
  for (const rd of ROADS) {
    if (rd.cls !== 1 || rd.lanes < 2) continue;
    const q = resample(rd.q, 2).map((p) => (knots.some((n) => Math.hypot(n[0] - p[0], n[1] - p[1]) < rd.w * 0.5 + 6) || Math.hypot(p[0] - SCR.x, p[1] - SCR.z) < 37 ? null : p));
    const runs = [];
    let run = [];
    for (const p of [...q, null]) { if (p) run.push(p); else { if (run.length > 4) runs.push(run); run = []; } }
    for (const a of runs) for (let l = 1; l < rd.lanes; l++) {
      const mid = !rd.one && l === rd.lanes / 2;
      T(offsetLine(a, (l / rd.lanes - 0.5) * (rd.w - 1.2)));
      g.setLineDash(mid ? [] : [3, 4]);
      g.strokeStyle = mid ? '#d8a531' : '#dcdcd6';
      g.lineWidth = fine ? 0.16 : 0.24;
      g.stroke();
    }
  }
  g.setLineDash([]);
  // 횡단보도: 차도 위에 걸친 부분만 남김
  const zc = document.createElement('canvas');
  zc.width = zc.height = px;
  const zg = zc.getContext('2d');
  zg.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
  zg.strokeStyle = '#e9e9e4';
  const zebra = (q, w) => { zg.beginPath(); q.forEach(([x, z], i) => (i ? zg.lineTo(x, z) : zg.moveTo(x, z))); zg.lineWidth = w; zg.setLineDash([0.5, 0.5]); zg.stroke(); };
  for (const f of D.crossings) { const q = pts(f); if (!q.some(([x, z]) => Math.hypot(x - SCR.x, z - SCR.z) < 33)) zebra(q, 4); }
  for (const [a, b, c1, d, w] of SCRAMBLE) zebra([[a, b], [c1, d]], w);
  zg.setTransform(1, 0, 0, 1, 0, 0);
  zg.globalCompositeOperation = 'destination-in';
  zg.drawImage(m, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(zc, 0, 0);
  m.width = zc.width = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.flipY = false;
  return t;
}

// 세로 간판·옥상 간판 모음 (상표 없이 업종 이름만)
const SIGN = [['カラオケ', '#e2307a'], ['居酒屋', '#d8341f'], ['ラーメン', '#f0b21a'], ['焼肉', '#c8281c'], ['寿司', '#1f6fb8'], ['純喫茶', '#6b4424'], ['くすり', '#1c9a4b'], ['ホテル', '#4a57d0'],
  ['質', '#e8571c'], ['酒場', '#a01f2c'], ['古着', '#1f9aa0'], ['音楽館', '#7a2fc0'], ['映画', '#23272e'], ['占い', '#8d3fae'], ['薬局', '#12885a'], ['書店', '#275a9a']];
function signTex() {
  return canvasTex(2048, 1024, (g) => {
    SIGN.forEach(([t, col], i) => {
      const x = (i % 16) * 128;
      g.fillStyle = col;
      g.fillRect(x, 0, 128, 512);
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.lineWidth = 6;
      g.strokeRect(x + 8, 8, 112, 496);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const n = t.length, f = Math.min(92, 440 / n);
      g.font = `bold ${f}px "Yu Gothic","Noto Sans JP",sans-serif`;
      for (let k = 0; k < n; k++) {
        const y = 256 + (k - (n - 1) / 2) * f * 1.12;
        if (t[k] === 'ー') { g.save(); g.translate(x + 64, y); g.rotate(Math.PI / 2); g.fillText('ー', 0, 0); g.restore(); } else g.fillText(t[k], x + 64, y);
      }
    });
    for (let i = 0; i < 8; i++) { // 가로 간판 (512×256 여덟 칸)
      const x = (i % 4) * 512, y = 512 + Math.floor(i / 4) * 256, [t, col] = SIGN[(i * 5 + 1) % 16], l = g.createLinearGradient(x, y, x + 512, y + 256);
      l.addColorStop(0, col);
      l.addColorStop(1, SIGN[(i * 3 + 7) % 16][1]);
      g.fillStyle = l;
      g.fillRect(x, y, 512, 256);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `bold ${Math.min(150, 440 / t.length)}px "Yu Gothic","Noto Sans JP",sans-serif`;
      g.fillText(t, x + 256, y + 132);
    }
  });
}
// 전광판 화면 여섯 장: 몇 초마다 다음 장으로
function screenTex() {
  const t = canvasTex(1536, 1024, (g) => {
    const F = [['#ff2f7d', '#5b2bff', '渋谷', 'SHIBUYA'], ['#00c2ff', '#0a2a7a', 'TOKYO', '東京'], ['#ffb300', '#ff3d00', '音楽', 'MUSIC NIGHT'], ['#12d6a0', '#064a6b', 'ハチ公', 'HACHIKO'], ['#f4f4f8', '#b9c4ff', '夜景', 'CITY LIGHTS'], ['#9b2cff', '#ff5ab8', '祭', 'MATSURI']];
    const r = rng(77);
    F.forEach(([a, b, t1, t2], i) => {
      const x = (i % 3) * 512, y = Math.floor(i / 3) * 512;
      g.save();
      g.beginPath(); g.rect(x, y, 512, 512); g.clip();
      const l = g.createLinearGradient(x, y, x + 512, y + 512);
      l.addColorStop(0, a); l.addColorStop(1, b);
      g.fillStyle = l;
      g.fillRect(x, y, 512, 512);
      for (let k = 0; k < 16; k++) { g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.16})`; g.beginPath(); g.arc(x + r() * 512, y + r() * 512, 20 + r() * 110, 0, 7); g.fill(); }
      g.fillStyle = i === 4 ? '#1b2250' : '#fff';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `900 ${Math.min(210, 460 / Math.max(2, t1.length * (t1 === 'TOKYO' ? 0.68 : 1)))}px "Yu Gothic","Noto Sans JP",sans-serif`;
      g.fillText(t1, x + 256, y + 225);
      g.font = 'bold 50px "Yu Gothic",sans-serif';
      g.fillText(t2, x + 256, y + 392);
      g.restore();
    });
  });
  t.repeat.set(1 / 3, 1 / 2);
  return t;
}
// GLB 정리: 중심부 + 도시 전체의 가짜 강·지상 철로·고속도로 상판
function clearOld(model, cut) {
  const inR = (x, z) => Math.hypot(x - CX, z - CZ) < R;
  const near = BLDS.filter((b) => !b.q.every(([x, z]) => inR(x, z)));
  const hit = (x, z) => inR(x, z) || near.some((b) => x > b.box[0] - 1 && z > b.box[1] - 1 && x < b.box[2] + 1 && z < b.box[3] + 1 && inPoly(x, z, b.q));
  cut(model, /_(Water|Rails)\b/, () => true);
  cut(model, /_Landmarks\b/, (x, y, z) => inR(x, z));
  cut(model, /_(Terrain|Roads|Sidewalks|Trails|Parking|ParkingLines|Vehicles)\b/, (x, y, z) => inR(x, z));
  cut(model, /_(Bldgs|Roofs|TreeTrunks|TreeCanopies)\b/, (x, y, z) => hit(x, z));
  dropCutTrees(model);
  const ex = D.expy.filter(([k]) => k).flatMap(([, f]) => resample(pts(f), 9));
  cut(model, /_Bridges\b/, (x, y, z) => inR(x, z) || ex.some((p) => Math.abs(p[0] - x) < 13 && Math.abs(p[1] - z) < 13));
  // 강바닥으로 파인 땅을 메우고, 공원이 아닌 풀밭은 도시 바닥색으로
  const parks = D.parks.map(pts).filter((q) => q.length > 4);
  const boxes = parks.map((q) => [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))]);
  model.traverse((o) => {
    if (!o.isMesh || !/_Terrain$/.test(o.name || '')) return;
    const p = o.geometry.attributes.position, c = o.geometry.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), e = elevRaw(x, z);
      if (p.getY(i) < e - 0.3) p.setY(i, e - 0.05);
      if (!c) continue;
      const green = parks.some((q, k) => x > boxes[k][0] && z > boxes[k][1] && x < boxes[k][2] && z < boxes[k][3] && inPoly(x, z, q));
      if (!green) { const v = 0.2 + (((x * 7 + z * 13) | 0) % 5) * 0.006; c.setXYZ(i, v, v * 0.98, v * 0.94); }
    }
    p.needsUpdate = true;
    if (c) c.needsUpdate = true;
    o.geometry.computeVertexNormals();
  });
}

// 밤 바닥에 번지는 빛 (전광판·가게·가로등)
function glowMap(x0, z0, size, px, lampsAt) {
  return canvasTex(px, px, (g) => {
    const s = px / size;
    g.fillStyle = '#050608';
    g.fillRect(0, 0, px, px);
    g.globalCompositeOperation = 'lighter';
    const blob = (x, z, r, c, a) => { const X = (x - x0) * s, Y = (z - z0) * s, l = g.createRadialGradient(X, Y, 0, X, Y, r * s); l.addColorStop(0, `rgba(${c},${a})`); l.addColorStop(0.45, `rgba(${c},${a * 0.38})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(X - r * s, Y - r * s, 2 * r * s, 2 * r * s); };
    for (const [x, z, r, c, a] of [[-14, -14, 34, '90,190,255', 0.5], [14, -6, 30, '255,90,190', 0.42], [-42, 8, 30, '150,110,255', 0.45], [-20, -18, 16, '255,200,120', 0.4], [0, 2, 42, '255,225,190', 0.3], [22, -16, 14, '255,190,110', 0.4], [18, 26, 26, '255,205,150', 0.24], [-130, -2, 22, '255,70,100', 0.4], [-1, 52, 13, '255,214,160', 0.5]]) blob(x, z, r, c, a);
    for (const rd of ROADS) if (rd.cls === 3) for (const [x, z] of resample(rd.q, 7)) if (Math.hypot(x, z) < 240) blob(x, z, 8, '255,190,120', 0.24);
    for (const [x, z] of lampsAt) blob(x, z, 13, '255,214,160', 0.34);
    for (const rd of ROADS) if (rd.cls === 2) for (const [x, z] of resample(rd.q, 16)) blob(x, z, 8, '255,200,140', 0.12);
  });
}

export function buildShibuya(model, cut) {
  clearOld(model, cut);
  const M = (name, color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ name: 'Sby' + name, color, roughness, ...extra });
  const DS = { side: THREE.DoubleSide };
  const fac = (name, kind, seed, tint = '#ffffff', extra = {}) => { const [map, emi] = facade(kind, seed); return M(name, tint, 0.62, { map, emissive: '#ffffff', emissiveMap: emi, emissiveIntensity: 0, ...extra }); };
  const lit = (name, map, extra = {}) => M(name, '#ffffff', 0.5, { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0, ...extra });
  const scr = screenTex();
  const screens = [0, 1, 2].map((i) => { const t = i ? scr.clone() : scr; return lit('Screen' + i, t); });
  const mats = {
    ground: M('Ground', '#ffffff', 0.9, { map: paintGround(GX0, GZ0, CELL * NC, SMALL ? 2048 : 4096, false) }),
    groundIn: M('GroundIn', '#ffffff', 0.86, { map: paintGround(GX0 + I0 * CELL, GZ0 + J0 * CELL, CELL * IN, SMALL ? 2048 : 4096, true) }),
    curtain: fac('CurtainGlass', 'curtain', 21), tile: fac('Tile', 'tile', 22), strip: fac('Strip', 'strip', 23), brown: fac('Brown', 'brown', 24), dark: fac('DarkGlass', 'dark', 25), white: fac('White', 'white', 26),
    shop: M('Shop', '#ffffff', 0.7, { map: shopTex(false), emissive: '#ffffff', emissiveMap: shopTex(true), emissiveIntensity: 0 }),
    sign: lit('Sign', signTex()),
    s0: screens[0], s1: screens[1], s2: screens[2],
    frame: M('Frame', '#17191c', 0.6), roof: M('Roof', '#b3b1ab', 0.95), roofBox: M('RoofBox', '#c2c3c0', 0.8), silver: M('Silver', '#c9ced3', 0.32, { metalness: 0.65 }),
    concrete: M('Concrete', '#a3a19b', 0.9, DS), stone: M('Stone', '#8f857a', 0.95, DS), track: M('Track', '#ffffff', 0.95, { map: trackTex(), ...DS }), girder: M('Girder', '#5f7f86', 0.6, DS), steel: M('Steel', '#59626a', 0.5, { metalness: 0.5 }),
    whiteRoof: M('WhiteRoof', '#eef0f1', 0.45, { ...DS, emissive: '#ffe6c4', emissiveIntensity: 0 }), asphalt: M('Asphalt', '#46484b', 0.9, DS), line: M('Line', '#dfdfd9', 0.8), sound: M('Sound', '#b9bdbd', 0.8, DS),
    lamp: M('Lamp', '#fff4df', 0.4, { emissive: '#ffdca6', emissiveIntensity: 0 }), bronze: M('Bronze', '#6a5233', 0.45, { metalness: 0.45, emissive: '#b98a4e', emissiveIntensity: 0 }), granite: M('Granite', '#8b8782', 0.8, { emissive: '#ffd9a8', emissiveIntensity: 0 }), hedge: M('Hedge', '#3f6330', 0.95), lawn: M('Lawn', '#5b8042', 0.95),
    wood: M('Wood', '#a98a66', 0.8), pane: M('PaneGlass', '#bcd4df', 0.12, { transparent: true, opacity: 0.32, ...DS }),
    l109: lit('L109', labelTex(1024, 256, '#d8dbde', '#d5102a', 'SHIBUYA 109', '900 118px "Arial Black",Arial,sans-serif')),
    ad109: lit('Ad109', labelTex(512, 1024, '#e4003f', '#ffffff', '渋谷', '900 190px "Yu Gothic",sans-serif')),
    gate: lit('Gate', labelTex(1024, 192, '#14202e', '#ffd84a', '渋谷センター街', 'bold 124px "Yu Gothic",sans-serif')),
    station: lit('Station', labelTex(1024, 128, '#ffffff', '#1c7c3c', 'JR 渋谷駅  Shibuya Station', 'bold 84px "Yu Gothic",Arial,sans-serif')),
    plate: lit('Plate', labelTex(512, 128, '#4c3a26', '#ead9a8', '忠犬ハチ公', 'bold 88px "Yu Mincho",serif'))
  };
  const K = createKit({ mats, tinted: new Set(['curtain', 'tile', 'strip', 'brown', 'dark', 'white', 'roof', 'roofBox']) });
  const { overlays, scope, quad, cap, orient, walls, inset, strip, smooth } = K;
  const city = scope('ShibuyaCity', false), put = city.put;
  const base = (q) => { let lo = 1e9, s = 0; for (const p of q) { const h = groundY(p[0], p[1]); lo = Math.min(lo, h); s += h; } return [lo, s / q.length]; };

  // ── 바닥
  for (const inner of [false, true]) {
    const pos = [], uv = [], x0 = inner ? GX0 + I0 * CELL : GX0, z0 = inner ? GZ0 + J0 * CELL : GZ0, S = inner ? CELL * IN : CELL * NC;
    for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
      const isIn = i >= I0 && i < I0 + IN && j >= J0 && j < J0 + IN;
      if (isIn !== inner) continue;
      const x = GX0 + i * CELL, z = GZ0 + j * CELL;
      if (Math.hypot(x + CELL / 2 - CX, z + CELL / 2 - CZ) > R + 6) continue;
      for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        pos.push(x + a * CELL, HG[(j + b) * (NC + 1) + i + a], z + b * CELL);
        uv.push((x + a * CELL - x0) / S, (z + b * CELL - z0) / S);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    put(inner ? 'groundIn' : 'ground', g);
  }

  // ── 건물
  const thin = (q) => { let a = 0, l = 0; q.forEach((p, i) => { const n = q[(i + 1) % q.length]; a += p[0] * n[1] - n[0] * p[1]; l += Math.hypot(n[0] - p[0], n[1] - p[1]); }); return Math.abs(a) / l < 1.3; }; // 담장처럼 가는 윤곽은 건물이 아님
  const byId = (id) => BLDS.find((b) => b.id === id);
  const SPECIAL = new Set([55895868, 136691386, 617560918, 204091879, 810356690, 904652357, 19370681, 1333409445, 142438895, 155807211, 142438894, 155807210, 155807209, 1335178869, 858994297]);
  const MAIN = [];
  for (const rd of ROADS) if (rd.cls === 1 || rd.cls === 3) for (const p of resample(rd.q, 5)) MAIN.push(p);
  const nearMain = (x, z, d) => MAIN.some((p) => Math.abs(p[0] - x) < d && Math.abs(p[1] - z) < d);
  const signs = (S, b, q, y, h, r) => {
    let left = b.h > 60 ? 1 : 3;
    q.forEach((a, i) => {
      const c = q[(i + 1) % q.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (left < 1 || L < 4.5) return;
      const dx = (c[0] - a[0]) / L, dz = (c[1] - a[1]) / L, nx = -dz, nz = dx, mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      if (!nearMain(mx + nx * 9, mz + nz * 9, 9) || Math.hypot(mx, mz) > 330) return;
      left--;
      if (r() < 0.8) { // 벽에서 튀어나온 세로 간판
        const k = Math.floor(r() * 16), H = Math.min(h - 6, 6 + r() * 8), y0 = y + 4.8 + r() * Math.max(0, h - 6 - H) * 0.5, s = 0.9, px = a[0] + dx * s, pz = a[1] + dz * s;
        for (const f of [-0.14, 0.14]) {
          const A = [px + nx * 0.2 + dx * f, pz + nz * 0.2 + dz * f], B = [px + nx * 1.7 + dx * f, pz + nz * 1.7 + dz * f];
          if (f > 0) quad(S, 'sign', B, A, y0, y0 + H, k / 16, (k + 1) / 16, 0.5, 1); else quad(S, 'sign', A, B, y0, y0 + H, k / 16, (k + 1) / 16, 0.5, 1);
        }
        put('frame', boxAt(1.56, H + 0.2, 0.24, 0, 0, 0), new THREE.Matrix4().makeRotationY(Math.atan2(-nz, nx)).setPosition(px + nx * 0.95, y0 + H / 2, pz + nz * 0.95));
      }
      if (r() < 0.45 && L > 7 && h > 12) { // 벽면 가로 간판
        const k = Math.floor(r() * 8), W = Math.min(L * 0.8, 13), H = W * 0.42, y0 = y + h - H - 1.6, A = [mx - (dx * W) / 2 + nx * 0.25, mz - (dz * W) / 2 + nz * 0.25], B = [mx + (dx * W) / 2 + nx * 0.25, mz + (dz * W) / 2 + nz * 0.25];
        const u = (k % 4) / 4, v = 0.25 - Math.floor(k / 4) * 0.25;
        quad(S, 'sign', A, B, y0, y0 + H, u, u + 0.25, v, v + 0.25);
      }
    });
  };
  const ROOFS = [[0.62, 0.62, 0.6], [0.78, 0.77, 0.74], [0.5, 0.52, 0.53], [0.42, 0.55, 0.47], [0.66, 0.5, 0.42], [0.88, 0.87, 0.84], [0.56, 0.58, 0.62]];
  const WALLS = [[1, 0.97, 0.9], [0.93, 0.84, 0.72], [0.82, 0.83, 0.85], [1, 1, 1], [0.88, 0.76, 0.68], [0.74, 0.76, 0.72], [0.96, 0.9, 0.8], [0.7, 0.68, 0.68]];
  const building = (S, b, mat, r) => {
    const q = orient(b.q), [lo, av] = base(q), y1 = av + b.h, shop = b.h > 5 ? av + 4.2 : av + b.h;
    if (b.h > 5) { walls(S, 'shop', q, av, shop, 4.4, 4.2 / 8, 0); walls(S, mat, q, shop, y1 + 0.9, BAY, FLOOR, Math.floor(r() * 8)); if (lo < av - 0.05) walls(S, 'concrete', q, lo - 0.4, av); }
    else walls(S, 'concrete', q, lo - 0.4, y1);
    const wall = K.tint, rt = ROOFS[Math.floor(r() * ROOFS.length)];
    K.tint = rt;
    cap(S, 'roof', q, y1);
    const c = q.reduce((s, p) => [s[0] + p[0] / q.length, s[1] + p[1] / q.length], [0, 0]), w = Math.min(b.box[2] - b.box[0], b.box[3] - b.box[1]);
    if (b.h > 8 && w > 7) for (let k = 0; k < Math.min(4, 1 + w / 14); k++) {
      const x = c[0] + (r() - 0.5) * w * 0.5, z = c[1] + (r() - 0.5) * w * 0.5;
      if (!inPoly(x, z, q)) continue;
      if (r() < 0.25) put('roofBox', new THREE.CylinderGeometry(1.2, 1.2, 2.4, 10).translate(x, y1 + 1.6, z));
      else { const H = 1.6 + r() * 2.2; put('roofBox', boxAt(2.4 + r() * 3.4, H, 2 + r() * 2.6, x, y1 + H / 2, z)); }
    }
    K.tint = wall;
    if (b.h > 9) signs(S, b, q, av, b.h, r);
    return [q, av, y1];
  };
  const TOWER = { 521438304: 'dark', 55588118: 'white', 1200029947: 'curtain', 1200029949: 'curtain', 1238520570: 'white', 55441040: 'tile', 55441047: 'strip', 1031373713: 'curtain', 451564412: 'white', 87250190: 'white', 1246201081: 'white', 55896465: 'white', 116806281: 'white', 60739635: 'dark' };
  BLDS.forEach((b, i) => {
    if (SPECIAL.has(b.id) || b.h < 2.5 || thin(b.q)) return;
    const r = rng(b.id % 99991), v = r();
    const mat = TOWER[b.id] || (b.kind === 'apartments' || b.kind === 'house' ? (v < 0.5 ? 'tile' : 'brown') : b.h > 45 ? (v < 0.6 ? 'curtain' : 'dark') : ['tile', 'white', 'strip', 'brown', 'dark', 'tile', 'white', 'strip'][Math.floor(v * 8)]);
    K.tint = b.h > 60 ? [0.94, 0.95, 0.95] : WALLS[Math.floor(r() * WALLS.length)];
    building(city, b, mat, r);
    K.tint = [1, 1, 1];
  });

  // 벽 바깥에 붙는 전광판. a→b 는 바깥에서 볼 때 왼쪽→오른쪽
  const screen = (S, mat, a, b, y0, y1, n = 1, i = 0) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    const A = [a[0] + nx * 0.5, a[1] + nz * 0.5], B = [b[0] + nx * 0.5, b[1] + nz * 0.5];
    quad(S, mat, A, B, y0, y1, i / n, (i + 1) / n);
    put('frame', boxAt(L + 0.5, y1 - y0 + 0.8, 0.4, 0, 0, 0), new THREE.Matrix4().makeRotationY(-Math.atan2(b[1] - a[1], b[0] - a[0])).setPosition((a[0] + b[0]) / 2 + nx * 0.24, (y0 + y1) / 2, (a[1] + b[1]) / 2 + nz * 0.24));
  };
  // QFRONT: 유리 곡면 정면에 큰 화면
  {
    const b = byId(136691386), q = orient(b.q), [lo, av] = base(q);
    walls(city, 'shop', q, lo - 0.3, av + 4.6, 4.4, 4.2 / 8);
    walls(city, 'curtain', q, av + 4.6, av + b.h + 1);
    cap(city, 'roof', q, av + b.h);
    const f = [[-25.7, -29.7], [-19.8, -29], [-13.7, -30], [-8, -31.3]], tot = 18;
    let u = 0;
    for (let i = 0; i < 3; i++) {
      const a = f[i], c = f[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = -(c[1] - a[1]) / L, nz = (c[0] - a[0]) / L;
      quad(city, 's0', [a[0] + nx * 0.35, a[1] + nz * 0.35], [c[0] + nx * 0.35, c[1] + nz * 0.35], av + 13, av + 34, u / tot, (u + L) / tot);
      u += L;
    }
  }
  // 역 앞 빌딩·MAGNET 전광판
  screen(city, 's1', [-47.8, 19.2], [-55, 10.2], 18, 30);
  screen(city, 's2', [-57, 9.9], [-71.5, 9.6], 20, 31);
  screen(city, 's2', [16.8, -19.2], [23.3, -10.7], 17, 31);
  screen(city, 's1', [24.5, -10.2], [40, -9.5], 22, 32);

  // ── SHIBUYA 109: 은빛 원통 + 몸체
  {
    const S = scope('Shibuya109', true), b = byId(55895868), q = orient(b.q), av = base(q)[1], cx = -141.1, cz = -6, H = 41;
    walls(S, 'shop', q, av - 1.5, av + 4.4, 4.4, 4.2 / 8);
    walls(S, 'silver', q, av + 4.4, av + b.h);
    cap(S, 'roof', q, av + b.h - 0.4);
    S.put('silver', new THREE.CylinderGeometry(6.5, 6.5, H - 5, 40, 1, true).translate(cx, av + 5 + (H - 5) / 2, cz));
    S.put('pane', new THREE.CylinderGeometry(6.2, 6.2, 5, 32, 1, true).translate(cx, av + 2.5, cz));
    for (let y = 8; y < H; y += 3.6) S.put('steel', new THREE.TorusGeometry(6.52, 0.07, 4, 40).rotateX(Math.PI / 2).translate(cx, av + y, cz));
    S.put('roof', new THREE.CylinderGeometry(6.4, 6.4, 0.3, 32).translate(cx, av + H - 0.6, cz));
    // 간판은 교차로(동쪽)를 봄
    S.put('l109', new THREE.CylinderGeometry(6.75, 6.75, 4.6, 32, 1, true, Math.PI / 2 - 1.15, 2.3).translate(cx, av + H - 3, cz));
    S.put('ad109', new THREE.CylinderGeometry(6.72, 6.72, 19, 24, 1, true, Math.PI / 2 - 0.75, 1.5).translate(cx, av + 21.5, cz));
    screen(S, 's1', [-144.8, -16.8], [-152.3, -11.3], av + 10, av + 26);
    for (const e of [[[-181.5, 14.3], [-139.8, 1]]]) quad(S, 'curtain', [e[0][0] + 0.1, e[0][1] + 0.3], [e[1][0] + 0.1, e[1][1] + 0.3], av + 8, av + 29, 0, 1.6, 0, 0.75);
  }

  // ── 시부야 스크램블 스퀘어 229.7m + 옥상 전망대 '시부야 스카이'
  {
    const S = scope('ShibuyaSky', true), b = byId(617560918), q = orient(b.q), av = base(q)[1], top = av + 229.7, t = inset(q, 0.9);
    walls(S, 'shop', q, av - 1, av + 5, 4.4, 4.2 / 8);
    walls(S, 'white', q, av + 5, av + 58);
    cap(S, 'roof', q, av + 58);
    walls(S, 'curtain', t, av + 58, top - 9, 3.2, 4.4);
    walls(S, 'pane', t, top - 9, top + 1.4);
    cap(S, 'wood', t, top - 1.2);
    cap(S, 'roof', t, top - 9);
    // 외벽 세로 흰 살
    t.forEach((a, i) => {
      const c = t[(i + 1) % t.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.round(L / 6.4);
      for (let k = 0; k <= n; k++) if (L > 4) S.put('silver', boxAt(0.32, top - av - 60, 0.32, a[0] + ((c[0] - a[0]) * k) / n, (av + 58 + top - 2) / 2, a[1] + ((c[1] - a[1]) * k) / n));
      if (L > 4) S.put('silver', boxAt(L, 0.25, 0.25, 0, 0, 0), new THREE.Matrix4().makeRotationY(-Math.atan2(c[1] - a[1], c[0] - a[0])).setPosition((a[0] + c[0]) / 2, top + 1.4, (a[1] + c[1]) / 2));
    });
    const c = t.reduce((s, p) => [s[0] + p[0] / t.length, s[1] + p[1] / t.length], [0, 0]);
    // 하늘 전망대: 헬리패드 · 잔디 의자 · 승강 탑
    S.put('roof', new THREE.CylinderGeometry(10.5, 10.5, 0.5, 40).translate(c[0] + 4, top - 0.6, c[1] + 6));
    S.put('line', new THREE.RingGeometry(8.6, 9.1, 40).rotateX(-Math.PI / 2).translate(c[0] + 4, top - 0.3, c[1] + 6));
    for (const [w, d, x, z] of [[0.7, 6, -2, 0], [0.7, 6, 2, 0], [4, 0.7, 0, 0]]) S.put('line', boxAt(w, 0.04, d, c[0] + 4 + x, top - 0.3, c[1] + 6 + z));
    S.put('white', boxAt(13, 5, 9, c[0] - 9, top + 1.3, c[1] - 11));
    for (let k = 0; k < 6; k++) S.put('lawn', boxAt(3, 0.45, 1.6, c[0] - 16 + k * 0.6, top - 0.95, c[1] + 2 + k * 3));
  }
  // ── 히카리에: 어긋나게 쌓은 세 덩어리
  {
    const S = scope('ShibuyaHikarie', true), b = byId(204091879), q = orient(b.q), av = base(q)[1];
    const Q = [[232, 64], [293, 44], [309, 68], [240, 92]], box = (k, dx, dz) => orient(inset(Q, k).map(([x, z]) => [x + dx, z + dz]));
    walls(S, 'shop', q, av - 6, av + 5, 4.4, 4.2 / 8);
    walls(S, 'white', q, av + 5, av + 34); cap(S, 'roof', q, av + 34);
    for (const [k, dx, dz, y0, y1, m] of [[1.06, 0, 0, 34, 66, 'curtain'], [0.98, 3, -2, 66, 96, 'white'], [0.92, 0, 1, 96, 182.5, 'curtain']]) { const p = box(k, dx, dz); walls(S, m, p, av + y0, av + y1); cap(S, 'roof', p, av + y1); }
  }

  // ── 철도: 네 줄 고가. 도로 위는 다리, 나머지는 돌·콘크리트 옹벽
  const BIG = ROADS.filter((r) => r.cls <= 2).flatMap((r) => resample(r.q, 4).map((p) => [p[0], p[1], r.w / 2 + 2.5]));
  const overRoad = (x, z) => BIG.some((p) => Math.abs(p[0] - x) < p[2] && Math.abs(p[1] - z) < p[2] && Math.hypot(p[0] - x, p[1] - z) < p[2]);
  const inBox = (p) => Math.abs(p[0]) < 1055 && Math.abs(p[1]) < 1055;
  const jr = D.jr.map((f) => resample(pts(f), 8).filter(inBox)).filter((q) => q.length > 20).map((q) => {
    const ys = smooth(q.map(([x, z]) => Math.max(RAIL_Y, elevRaw(x, z) + 1.6)), 14);
    return { q, ys };
  });
  for (const { q, ys } of jr) {
    strip(city, 'track', q, ys, 4.6, 5);
    for (const s of [-2.3, 2.3]) {
      const e = offsetLine(q, s);
      for (let i = 1; i < q.length; i++) {
        const br = Math.hypot(q[i][0] - CX, q[i][1] - CZ) < R + 20 && (overRoad(q[i][0], q[i][1]) || overRoad(q[i - 1][0], q[i - 1][1]));
        const f = br ? null : Math.min(groundY(e[i][0], e[i][1]), groundY(e[i - 1][0], e[i - 1][1])) - 1.2;
        if (br) quad(city, 'girder', e[i - 1], e[i], ys[i - 1] - 1.5, ys[i - 1] + 0.7, 0, 1, 0, 1, ys[i] - 1.5, ys[i] + 0.7);
        else quad(city, 'stone', e[i - 1], e[i], f, ys[i - 1] + 0.12, 0, 1, 0, 1, f, ys[i] + 0.12);
      }
    }
    const br = [];
    q.forEach((p, i) => { if (Math.hypot(p[0] - CX, p[1] - CZ) < R + 20 && overRoad(p[0], p[1])) br.push(i); });
    for (const i of br) put('concrete', boxAt(4.5, 0.5, 8.4, q[i][0], ys[i] - 1.1, q[i][1]));
  }
  // 전차선 문형 기둥
  const jrAt = (z) => { const o = []; for (const { q, ys } of jr) for (let i = 1; i < q.length; i++) { const a = q[i - 1][1], b = q[i][1]; if (a > z !== b > z) { const k = (z - a) / (b - a); o.push([q[i - 1][0] + (q[i][0] - q[i - 1][0]) * k, ys[i]]); break; } } return o; };
  for (let z = -1020; z < 1040; z += 42) {
    if (z > 15 && z < 205) continue; // 역 건물 안
    const a = jrAt(z);
    if (a.length < 2) continue;
    const x0 = Math.min(...a.map((p) => p[0])) - 2.6, x1 = Math.max(...a.map((p) => p[0])) + 2.6, y = a[0][1];
    if (x1 - x0 > 60) continue;
    for (const x of [x0, x1]) put('steel', boxAt(0.28, 7.4, 0.28, x, y + 3.2, z));
    put('steel', boxAt(x1 - x0, 0.4, 0.4, (x0 + x1) / 2, y + 6.7, z));
  }
  // JR 시부야역: 승강장을 덮는 건물
  {
    const b = byId(904652357), q = orient(b.q), av = base(q)[1], y1 = RAIL_Y + 6.2;
    walls(city, 'shop', q, av - 1.4, av + 4.4, 4.4, 4.2 / 8);
    walls(city, 'white', q, av + 4.4, y1 + 0.8);
    cap(city, 'roof', q, y1);
    quad(city, 'station', [38.3, 34.5], [40.8, 56.5], av + 7, av + 9.6);
    quad(city, 'station', [54, 16.3], [38.6, 17.8], av + 7, av + 9);
    for (const { q: t } of jr) for (let i = 1; i < t.length; i++) {
      const a = t[i - 1], c = t[i];
      if (!inPoly(a[0], a[1], q) || !inPoly(c[0], c[1], q)) continue;
      const F = new THREE.Matrix4().makeRotationY(Math.atan2(c[0] - a[0], c[1] - a[1])).setPosition((a[0] + c[0]) / 2, y1, (a[1] + c[1]) / 2), L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      put('whiteRoof', boxAt(3, 0.5, L + 0.1, 0, 0.35, 0), F);
      if (i % 2) put('frame', boxAt(1.8, 0.7, L * 0.7, 0, 0.45, 0), F);
    }
  }

  // ── 긴자선: JR 위를 넘는 고가 + M자 흰 지붕 역
  {
    const S = scope('ShibuyaGinzaLine', false), main = resample(pts(D.ginza[0]), 5), ys = main.map(() => GINZA_Y);
    for (const s of [-2, 2]) strip(S, 'track', offsetLine(main, s), ys, 4.2, 5);
    for (const s of [-4.2, 4.2]) { const e = offsetLine(main, s); for (let i = 1; i < e.length; i++) quad(S, 'girder', e[i - 1], e[i], GINZA_Y - 1.6, GINZA_Y + 1); }
    main.forEach((p, i) => {
      if (i % 6 || i === 0) return;
      const g = groundY(p[0], p[1]);
      if (occ(p[0], p[1]) === 2 || GINZA_Y - g < 4 || (p[0] > 48 && p[0] < 100)) return;
      S.put('concrete', boxAt(1.6, GINZA_Y - g - 1.5, 1.6, p[0], (GINZA_Y - 1.5 + g) / 2, p[1]));
      S.put('concrete', boxAt(7, 0.9, 1.8, p[0], GINZA_Y - 2, p[1]));
    });
    const st = main.filter((p) => p[0] > 104 && p[0] < 228), N = 22, W = 12.6;
    const prof = (u) => GINZA_Y - 1 + 9.2 * Math.sqrt(Math.max(0, 1 - (u / 13) ** 2)) - 1.7 * Math.exp(-((u / 3.2) ** 2));
    const rows = Array.from({ length: N + 1 }, (_, k) => { const u = -W + (2 * W * k) / N; return { q: offsetLine(st, u), y: prof(u) }; });
    for (let i = 1; i < st.length; i++) for (let k = 1; k <= N; k++) {
      const a = rows[k - 1], b = rows[k], mat = i % 2 ? 'whiteRoof' : 'pane', g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([a.q[i - 1][0], a.y, a.q[i - 1][1], b.q[i][0], b.y, b.q[i][1], b.q[i - 1][0], b.y, b.q[i - 1][1], a.q[i - 1][0], a.y, a.q[i - 1][1], a.q[i][0], a.y, a.q[i][1], b.q[i][0], b.y, b.q[i][1]], 3));
      S.put(mat, g);
    }
    strip(S, 'concrete', st, st.map(() => GINZA_Y - 1.4), 25, 5);
    for (const s of [-8, 8]) { strip(S, 'granite', offsetLine(st, s), st.map(() => GINZA_Y + 1), 7.4, 5); }
    for (const p of st.filter((_, i) => i % 5 === 2)) for (const s of [-9, 9]) { const g = groundY(p[0], p[1] + s); if (occ(p[0], p[1] + s) !== 2) S.put('concrete', boxAt(1.3, GINZA_Y - 1.4 - g, 1.3, p[0], (GINZA_Y - 1.4 + g) / 2, p[1] + s)); }
  }

  // ── 수도고속도로 3호선: 다마가와도리 위 고가
  const expy = D.expy.filter(([k]) => k).map(([, f]) => resample(pts(f), 10).filter(inBox)).filter((q) => q.some(([x, z]) => Math.hypot(x - CX, z - CZ) < R)).map((q) => ({ q, ys: smooth(q.map(([x, z]) => Math.max(elevRaw(x, z) + 11.5, Math.hypot(x - 125, z - 195) < 90 ? 18 : 14)), 12) }));
  for (const { q, ys } of expy) {
    strip(city, 'asphalt', q, ys, 8.8, 10);
    strip(city, 'concrete', q, ys.map((y) => y - 1.5), 8.8, 10);
    for (const s of [-4.4, 4.4]) { const e = offsetLine(q, s); for (let i = 1; i < q.length; i++) { quad(city, 'concrete', e[i - 1], e[i], ys[i - 1] - 1.5, ys[i - 1] + 0.9, 0, 1, 0, 1, ys[i] - 1.5, ys[i] + 0.9); quad(city, 'sound', e[i - 1], e[i], ys[i - 1] + 0.9, ys[i - 1] + 2.6, 0, 1, 0, 1, ys[i] + 0.9, ys[i] + 2.6); } }
    q.forEach((p, i) => {
      if (i % 2 === 0 && i + 1 < q.length) { const n = q[i + 1]; put('line', boxAt(5, 0.03, 0.18, 0, 0, 0), new THREE.Matrix4().makeRotationY(-Math.atan2(n[1] - p[1], n[0] - p[0])).setPosition((p[0] + n[0]) / 2, (ys[i] + ys[i + 1]) / 2 + 0.05, (p[1] + n[1]) / 2)); }
      const g = groundY(p[0], p[1]);
      if (i % 4 || ys[i] - g < 5 || jr.some((t) => t.q.some((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) < 9))) return;
      put('concrete', boxAt(2, ys[i] - 1.5 - g + 1, 2, p[0], (ys[i] - 1.5 + g - 1) / 2, p[1]));
    });
  }

  // ── 미야시타 파크: 330m 길이 상가 + 옥상 공원
  {
    const O = scope('MiyashitaPark', true), S = scope('MiyashitaRoof', false), b = byId(19370681), q = orient(b.q), H = 14.5, yb = Math.min(...b.q.map((p) => groundY(p[0], p[1])));
    const y1 = yb + H + 1;
    walls(S, 'shop', q, yb - 1, yb + 4.6, 4.4, 4.2 / 8);
    walls(O, 'dark', q, yb + 4.6, y1);
    cap(S, 'lawn', q, y1);
    q.forEach((a, i) => { const c = q[(i + 1) % q.length]; quad(S, 'pane', a, c, y1, y1 + 1.4); });
    const mid = (z) => { const xs = []; q.forEach((a, i) => { const c = q[(i + 1) % q.length]; if (a[1] > z !== c[1] > z) xs.push(a[0] + ((c[0] - a[0]) * (z - a[1])) / (c[1] - a[1])); }); return [Math.min(...xs), Math.max(...xs)]; };
    for (let z = -108; z > -420; z -= 5) { // 아치형 넝쿨 시렁
      const [x0, x1] = mid(z), w = (x1 - x0) / 2, g = new THREE.TorusGeometry(w - 0.6, 0.16, 4, 14, Math.PI).scale(1, 5.4 / w, 1).translate((x0 + x1) / 2, y1, z);
      S.put('steel', g);
    }
    const [a0, a1] = mid(-150);
    S.put('wood', boxAt(5, 0.12, 280, (a0 + a1) / 2 + 3, y1 + 0.08, -255), new THREE.Matrix4());
    S.put('roofBox', boxAt(24, 0.2, 13, (a0 + a1) / 2 + 2, y1 + 0.14, -200));
    S.trees = [];
    for (let z = -118; z > -415; z -= 11) { const [x0, x1] = mid(z); S.trees.push([x0 + 3, y1, z, 0.5], [x1 - 3, y1, z - 5, 0.55]); }
    S.miya = true;
  }

  // ── 하치코 동상 (실물의 1.5배)
  {
    const S = scope('Hachiko', true), x = -2, z = 52, y = groundY(x, z), k = 1.5;
    const T = new THREE.Matrix4().makeScale(k, k, k).setPosition(x, y, z); // 개는 +x(역 출구) 쪽을 봄
    const el = (rx, ry, rz, px, py, pz, rot = 0) => S.put('bronze', new THREE.SphereGeometry(1, 16, 12).scale(rx, ry, rz).rotateZ(rot).translate(px, py + 1.75, pz), T);
    S.put('granite', boxAt(2.6, 0.3, 2.2, 0, 0.15, 0), T);
    S.put('granite', boxAt(1.7, 1.45, 1.2, 0, 1.0, 0), T);
    S.put('plate', new THREE.PlaneGeometry(1.0, 0.26).rotateY(Math.PI / 2).translate(0.86, 1.2, 0), T);
    el(0.2, 0.37, 0.19, 0.06, 0.4, 0, 0.32); // 가슴·등 (앉은 자세)
    el(0.27, 0.24, 0.24, -0.16, 0.2, 0);
    for (const s of [-1, 1]) {
      el(0.21, 0.13, 0.09, -0.04, 0.12, s * 0.18);
      el(0.12, 0.04, 0.05, 0.14, 0.04, s * 0.19);
      S.put('bronze', new THREE.CylinderGeometry(0.055, 0.045, 0.5, 8).translate(0.24, 2.0, s * 0.1), T);
      el(0.085, 0.045, 0.06, 0.28, 0.04, s * 0.1);
      S.put('bronze', new THREE.ConeGeometry(0.065, 0.17, 6).rotateX(s * 0.35).rotateZ(s > 0 ? 0.1 : -0.55).translate(0.13, 1.75 + 1.05, s * 0.115), T);
    }
    el(0.15, 0.2, 0.14, 0.15, 0.68, 0, -0.35); // 목
    el(0.17, 0.155, 0.16, 0.2, 0.86, 0);
    el(0.13, 0.075, 0.08, 0.36, 0.81, 0);
    el(0.03, 0.028, 0.035, 0.485, 0.84, 0);
    S.put('bronze', new THREE.TorusGeometry(0.12, 0.055, 7, 14, 4.6).translate(-0.36, 2.12, 0.02), T); // 말린 꼬리
    S.put('granite', new THREE.TorusGeometry(2.6, 0.22, 6, 28).rotateX(Math.PI / 2).translate(0, 0.32, 0), T);
    S.put('hedge', new THREE.TorusGeometry(2.6, 0.3, 6, 28, Math.PI * 1.35).rotateX(Math.PI / 2).rotateY(Math.PI * 1.17).translate(0, 0.55, 0), T);
  }

  // ── 센터가이 입구 문
  {
    const a = [-33.5, -22.5], c = [-24, -27.5], y = groundY(-29, -25);
    for (const p of [a, c]) put('steel', new THREE.CylinderGeometry(0.22, 0.28, 7.2, 10).translate(p[0], y + 3.6, p[1]));
    quad(city, 'gate', a, c, y + 5.4, y + 7.3);
    quad(city, 'gate', [c[0] - 0.1, c[1] - 0.3], [a[0] - 0.1, a[1] - 0.3], y + 5.4, y + 7.3);
  }
  // 하치코 광장: 화단·벤치
  for (const [x, z, r] of [[4, 34, 2.4], [6, 41, 2.6], [3, 47, 2.2], [14, 43, 1.8], [-29, 17, 1.6], [-34, 34, 2.4]]) {
    const y = groundY(x, z);
    put('granite', new THREE.CylinderGeometry(r, r, 0.55, 20).translate(x, y + 0.27, z));
    put('hedge', new THREE.SphereGeometry(r * 0.86, 14, 8, 0, 6.3, 0, 1.5).scale(1, 0.32, 1).translate(x, y + 0.5, z));
  }

  // ── 가로등·신호등·가로수
  const trees = [], r = rng(31), used = [], lampsAt = [];
  const free = (x, z, d) => { if (used.some((u) => Math.hypot(u[0] - x, u[1] - z) < d)) return false; used.push([x, z]); return true; };
  for (const rd of ROADS) {
    if (rd.cls !== 1) continue;
    for (const s of [-1, 1]) offsetLine(resample(rd.q, 13), s * (rd.w / 2 + 1.6)).forEach(([x, z], i) => {
      if (Math.hypot(x - CX, z - CZ) > R - 8 || occ(x, z) || occ(x + 1, z) === 2 || occ(x - 1, z) === 2 || Math.hypot(x - SCR.x, z - SCR.z) < 34) return;
      const under = jr.some((t) => t.q.some((o) => Math.abs(o[0] - x) < 5 && Math.abs(o[1] - z) < 6));
      if (under || !free(x, z, 9)) return;
      const y = groundY(x, z);
      if (i % 3 === 0) {
        put('steel', new THREE.CylinderGeometry(0.08, 0.13, 8, 6).translate(x, y + 4, z));
        put('lamp', boxAt(0.5, 0.16, 1.3, x, y + 8, z));
        lampsAt.push([x, z]);
      } else if (rd.w < 18 || r() < 0.5) trees.push([x, y, z, 0.42 + r() * 0.2]);
    });
  }
  for (const [x, z] of [[4, 34], [6, 41], [3, 47], [14, 43], [-34, 34]]) trees.push([x, groundY(x, z) + 0.4, z, 0.62]);
  // 신호등: 교차로 네 귀퉁이
  const signals = { car: [], walk: [] };
  for (const [x, z, yaw] of [[-33, -14, 0.3], [18, -19, -0.6], [17, 18, 2.4], [-26, 21, 2.9]]) {
    const y = groundY(x, z), F = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    put('steel', new THREE.CylinderGeometry(0.11, 0.15, 6.6, 8).translate(0, 3.3, 0), F);
    put('steel', boxAt(3.4, 0.14, 0.14, 1.7, 6.2, 0), F);
    put('frame', boxAt(1.5, 0.5, 0.3, 2.9, 6.2, 0), F);
    put('frame', boxAt(0.42, 0.95, 0.3, 0.3, 3.1, 0), F);
    signals.car.push(new THREE.Vector3(2.45, 6.2, 0.18).applyMatrix4(F), new THREE.Vector3(3.35, 6.2, 0.18).applyMatrix4(F));
    signals.walk.push(new THREE.Vector3(0.3, 3.3, 0.18).applyMatrix4(F), new THREE.Vector3(0.3, 2.88, 0.18).applyMatrix4(F));
  }

  for (const [k, x, z, size] of [['ground', GX0, GZ0, CELL * NC], ['groundIn', GX0 + I0 * CELL, GZ0 + J0 * CELL, CELL * IN]]) {
    const t = glowMap(x, z, size, 1024, lampsAt);
    t.flipY = false;
    t.needsUpdate = true;
    Object.assign(mats[k], { emissiveMap: t, emissiveIntensity: 0 });
    mats[k].emissive.set('#ffffff');
  }
  for (const S of overlays) S.flush();
  // 나무
  const plant = (S, list) => {
    const { urbanZelkova } = getBotanicalTreeTemplates(), { heroMat } = getBotanicalMaterials();
    const I = new THREE.InstancedMesh(urbanZelkova, heroMat, list.length), d = new THREE.Object3D(), c = new THREE.Color();
    I.name = `${S.root.name}_Trees`;
    I.userData.sharedTreeAsset = true;
    list.forEach(([x, y, z, k], i) => { d.position.set(x, y - 0.1, z); d.rotation.set(0, r() * 6.3, 0); d.scale.setScalar(k); d.updateMatrix(); I.setMatrixAt(i, d.matrix); I.setColorAt(i, c.setRGB(0.85 + r() * 0.2, 0.92 + r() * 0.14, 0.82 + r() * 0.14)); });
    I.castShadow = !SMALL;
    I.receiveShadow = true;
    S.root.add(I);
  };
  plant(city, trees);
  const miya = overlays.find((S) => S.miya);
  plant(miya, miya.trees);

  const life = buildShibuyaLife({ jr, ginza: resample(pts(D.ginza[0]), 5), ginzaY: GINZA_Y, expy, roads: ROADS, signals, small: SMALL });
  city.root.add(life.root);

  const frame = (t, n) => t.offset.set((n % 3) / 3, Math.floor(n / 3) / 2);
  overlays[0].setNight = (b) => {
    const L = THREE.MathUtils.smoothstep(b, 0.2, 0.85);
    for (const k of ['curtain', 'tile', 'strip', 'brown', 'dark', 'white']) mats[k].emissiveIntensity = 0.62 * L;
    mats.shop.emissiveIntensity = 0.12 + 1.0 * L;
    mats.sign.emissiveIntensity = 0.12 + 0.95 * L;
    for (const s of screens) s.emissiveIntensity = 0.55 + 0.5 * L;
    for (const k of ['l109', 'ad109', 'gate', 'station', 'plate']) mats[k].emissiveIntensity = 0.1 + 0.75 * L;
    mats.ground.emissiveIntensity = mats.groundIn.emissiveIntensity = 0.62 * L;
    mats.lamp.emissiveIntensity = 1.9 * L;
    mats.bronze.emissiveIntensity = 0.3 * L;
    mats.granite.emissiveIntensity = 0.16 * L;
    mats.whiteRoof.emissiveIntensity = 0.32 * L;
    life.setNight(b);
  };
  let shown = -1;
  overlays[0].tick = (dt, t) => {
    const n = Math.floor(t / 4);
    if (n !== shown) { shown = n; screens.forEach((s, i) => { const k = (n + i * 2) % 6; frame(s.map, k); }); }
    life.tick(dt, t);
  };
  return overlays.map((S) => ({ root: S.root, setNight: S.setNight || (() => {}), tick: S.tick, highlight: S.highlight }));
}
