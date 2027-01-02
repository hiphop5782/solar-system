// 부산 원도심(용두산·남포동·광복동) 고도화 (클로드) — kr-busan-nampodong
//  · 부산타워(다이아몬드타워, 1973, 120m): GLB의 회색 막대 + 흰 원뿔 대신
//    팔각 기단 → 홈 파인 흰 기둥 → 전망대(유리 띠) → 다보탑을 본뜬 겹지붕 → 상륜(첨탑). 밤엔 기둥에 색이 천천히 도는 조명.
//  · 길: GLB는 골목·서비스도로까지 전부 같은 넓은 아스팔트 띠로 깔아서 지도를 그대로 옮긴 듯 보였음.
//    이 구역 안 GLB 길·산책로를 걷어내고 OSM 등급대로 다시 깖:
//    큰길(넓은 아스팔트+인도+중앙선) / 동네길(좁은 아스팔트) / 골목(콘크리트 3.6m) / 보행가·보도(보도블록) / 계단(돌)
//  · 빈 블록은 seoul-infill로 다가구·상가를 채움(이 구역 안만).
// 좌표 = 모형 로컬(m, x 동쪽+, z 남쪽+).
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUSAN_CORE_ROADS, BUSAN_CORE_RECT } from './data/busan-core-roads.js?v=377';
import { BUSAN_BUKHANG_ROADS, BUSAN_BUKHANG_RECT } from './data/busan-bukhang-roads.js?v=377';
import { BUKHANG_LAND } from './data/busan-bukhang-land.js?v=377';
import { addChunkInfill } from './seoul-infill.js?v=377';

const LITE = TV_BROWSER;
const [RX0, RX1, RZ0, RZ1] = BUSAN_CORE_RECT;
const WATER_Y = 0.45; // 이보다 낮은 땅(바다·물길) 위로는 길을 안 깖
const TOWER = [-844, 357];

// 등급별: 폭, 들림, 재질 키, 인도 여부, 차선 표시
const CLS = [
  { w: 15, lift: 0.34, mat: 'main', walk: 3.0, mark: true },
  { w: 11.5, lift: 0.32, mat: 'main', walk: 2.6, mark: true },
  { w: 8.5, lift: 0.3, mat: 'main', walk: 2.0, mark: true },
  { w: 5.2, lift: 0.26, mat: 'local', walk: 0, mark: false },
  { w: 3.4, lift: 0.22, mat: 'alley', walk: 0, mark: false },
  { w: 6, lift: 0.24, mat: 'paving', walk: 0, mark: false },
  { w: 2.0, lift: 0.18, mat: 'path', walk: 0, mark: false },
  { w: 2.6, lift: 0.2, mat: 'steps', walk: 0, mark: false }
];

function heightField(model, [RX0, RX1, RZ0, RZ1]) {
  const cs = 2;
  const nx = Math.ceil((RX1 - RX0) / cs) + 1;
  const nz = Math.ceil((RZ1 - RZ0) / cs) + 1;
  const H = new Float32Array(nx * nz).fill(NaN);
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh || !/_Terrain$/.test(o.name || '')) return;
    const rel = inv.clone().multiply(o.matrixWorld);
    const pos = o.geometry.getAttribute('position');
    const ix = o.geometry.getIndex();
    const tc = ix ? ix.count : pos.count;
    for (let k = 0; k < tc; k += 3) {
      A.fromBufferAttribute(pos, ix ? ix.getX(k) : k).applyMatrix4(rel);
      B.fromBufferAttribute(pos, ix ? ix.getX(k + 1) : k + 1).applyMatrix4(rel);
      C.fromBufferAttribute(pos, ix ? ix.getX(k + 2) : k + 2).applyMatrix4(rel);
      const i0 = Math.max(0, Math.ceil((Math.min(A.x, B.x, C.x) - RX0) / cs));
      const i1 = Math.min(nx - 1, Math.floor((Math.max(A.x, B.x, C.x) - RX0) / cs));
      const j0 = Math.max(0, Math.ceil((Math.min(A.z, B.z, C.z) - RZ0) / cs));
      const j1 = Math.min(nz - 1, Math.floor((Math.max(A.z, B.z, C.z) - RZ0) / cs));
      if (i0 > i1 || j0 > j1) continue;
      const det = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z);
      if (Math.abs(det) < 1e-6) continue;
      for (let j = j0; j <= j1; j++) {
        const pz = RZ0 + j * cs;
        for (let i = i0; i <= i1; i++) {
          const px = RX0 + i * cs;
          const w1 = ((B.z - C.z) * (px - C.x) + (C.x - B.x) * (pz - C.z)) / det;
          const w2 = ((C.z - A.z) * (px - C.x) + (A.x - C.x) * (pz - C.z)) / det;
          const w3 = 1 - w1 - w2;
          if (w1 < -1e-4 || w2 < -1e-4 || w3 < -1e-4) continue;
          const h = w1 * A.y + w2 * B.y + w3 * C.y;
          const q = j * nx + i;
          if (Number.isNaN(H[q]) || h > H[q]) H[q] = h;
        }
      }
    }
  });
  return (x, z) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - RX0) / cs));
    const fz = Math.min(nz - 1.001, Math.max(0, (z - RZ0) / cs));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const g = (a, b) => {
      const h = H[b * nx + a];
      return Number.isNaN(h) ? -1 : h;
    };
    return g(i, j) * (1 - u) * (1 - v) + g(i + 1, j) * u * (1 - v) + g(i, j + 1) * (1 - u) * v + g(i + 1, j + 1) * u * v;
  };
}

// 폴리라인을 일정 간격으로 다시 찍기
function resample(pts, step) {
  const out = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const [ax, az] = pts[k - 1];
    const [bx, bz] = pts[k];
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(L / step));
    for (let s = 1; s <= n; s++) out.push([ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n]);
  }
  return out;
}

// 중심선에서 [o0, o1] 만큼 옆으로 띠 (o는 왼쪽+). 높이는 각 꼭짓점 자리 땅 + lift
function ribbon(list, pts, o0, o1, lift, gh, s0 = 0, s1 = Infinity) {
  const n = pts.length;
  if (n < 2) return;
  const pos = [];
  const idx = [];
  let acc = 0;
  let vi = 0;
  let prevIn = false;
  for (let k = 0; k < n; k++) {
    const a = pts[Math.max(0, k - 1)];
    const b = pts[Math.min(n - 1, k + 1)];
    let dx = b[0] - a[0];
    let dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    dx /= L;
    dz /= L;
    if (k > 0) acc += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    const inR = acc >= s0 && acc <= s1;
    const nxv = -dz;
    const nzv = dx;
    const [x, z] = pts[k];
    const lx = x + nxv * o1;
    const lz = z + nzv * o1;
    const rx = x + nxv * o0;
    const rz = z + nzv * o0;
    pos.push(lx, Math.max(WATER_Y, gh(lx, lz)) + lift, lz, rx, Math.max(WATER_Y, gh(rx, rz)) + lift, rz);
    if (k > 0 && inR && prevIn) idx.push(vi - 2, vi, vi - 1, vi - 1, vi, vi + 1);
    prevIn = inR;
    vi += 2;
  }
  if (!idx.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  list.push(g);
}
// 점선: 길이 on, 간격 off
function dashed(list, pts, off, w, lift, gh, on, gap, s0, s1) {
  let total = 0;
  for (let k = 1; k < pts.length; k++) total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
  const end = Math.min(s1, total - s0);
  for (let s = s0; s + on <= end; s += on + gap) ribbon(list, pts, off - w / 2, off + w / 2, lift, gh, s, s + on);
}

// 물 위 구간을 잘라 땅 위 토막만
function landRuns(pts, gh) {
  const runs = [];
  let cur = [];
  for (const p of pts) {
    if (gh(p[0], p[1]) > WATER_Y) cur.push(p);
    else {
      if (cur.length >= 3) runs.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 3) runs.push(cur);
  return runs;
}

function buildBuildingCells(model, [x0, x1, z0, z1]) {
  const cells = new Set();
  const cs = 22;
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh || !/_?(Bldgs|Halls)(?![a-z])/.test(o.name || '')) return;
    const pos = o.geometry?.getAttribute('position');
    if (!pos) return;
    const rel = inv.clone().multiply(o.matrixWorld);
    const step = pos.count > 12000 ? 3 : 1;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(rel);
      if (v.x < x0 - 40 || v.x > x1 + 40 || v.z < z0 - 40 || v.z > z1 + 40) continue;
      cells.add(`${Math.floor(v.x / cs)},${Math.floor(v.z / cs)}`);
    }
  });
  return (x, z) => {
    const gx = Math.floor(x / cs), gz = Math.floor(z / cs);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (cells.has(`${gx + dx},${gz + dz}`)) return true;
      }
    }
    return false;
  };
}

function buildRoads(L, rows, gh, nearBldg = null) {
  for (const r of rows) {
    const cls = CLS[r[0]];
    const merged = (r[1] & 2) !== 0; // 짝 일방을 합친 길: 넓게, 양방향 표시
    const oneway = (r[1] & 1) !== 0;
    const raw = [];
    for (let k = 2; k + 1 < r.length; k += 2) raw.push([r[k], r[k + 1]]);
    if (r[1] & 4) {
      // 물길 위 짧은 다리: 메운 땅 높이로
      roadPiece(L, cls, merged, oneway, resample(raw, 3), (x, z) => Math.max(gh(x, z), FILL_Y), nearBldg);
      continue;
    }
    if (r[0] >= 3 && nearBldg) {
      // 산지·녹지 급경사의 고립된 골목/등산로/계단은 주변 건물 밀집 구역이 아니면 현실적으로 정리
      let maxY = -1e9, nearHits = 0, len = 0;
      for (let k = 0; k < raw.length; k++) {
        const y = gh(raw[k][0], raw[k][1]);
        if (y > maxY) maxY = y;
        if (nearBldg(raw[k][0], raw[k][1])) nearHits++;
        if (k > 0) len += Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]);
      }
      const bldgFrac = raw.length ? nearHits / raw.length : 0;
      if (maxY > 34 && bldgFrac < 0.35) continue;
      if (r[0] >= 4 && maxY > 24 && bldgFrac === 0) continue;
      if (r[0] >= 4 && maxY > 18 && len < 42 && bldgFrac < 0.4) continue;
    }
    for (const pts of landRuns(resample(raw, 3), gh)) roadPiece(L, cls, merged, oneway, pts, gh, nearBldg);
  }
  return L;
}

function roadPiece(L, cls, merged, oneway, pts, gh, nearBldg = null) {
  {
    const hw = (merged ? cls.w * 1.45 : cls.w) / 2;
    let maxY = -1e9, nearHits = 0;
    for (let k = 0; k < pts.length; k += Math.max(1, Math.floor(pts.length / 6))) {
      const y = gh(pts[k][0], pts[k][1]);
      if (y > maxY) maxY = y;
      if (!nearBldg || nearBldg(pts[k][0], pts[k][1])) nearHits++;
    }
    const isWoodedSlope = maxY > 30 && nearHits === 0;
    const hillLift = maxY > 26 ? Math.max(cls.lift, 0.36) : cls.lift;
    ribbon(L[cls.mat], pts, -hw, hw, hillLift, gh);
    if (cls.walk && !LITE && !isWoodedSlope) {
      ribbon(L.walk, pts, hw, hw + cls.walk, Math.max(0.24, hillLift - 0.08), gh);
      ribbon(L.walk, pts, -hw - cls.walk, -hw, Math.max(0.24, hillLift - 0.08), gh);
    }
    if (cls.mark) {
      let totalLen = 0;
      for (let k = 1; k < pts.length; k++) totalLen += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      if (totalLen >= (isWoodedSlope ? 40 : 24)) {
        const ml = hillLift + 0.035;
        const S0 = isWoodedSlope ? 4 : 9;
        const S1 = 1e9;
        if (!isWoodedSlope) {
          // 평지·도심 큰길 가장자리 흰 실선 (산지 급경사에선 파선 점선감 방지)
          ribbon(L.white, pts, hw - 0.55, hw - 0.4, ml, gh, S0, Infinity);
          ribbon(L.white, pts, -hw + 0.4, -hw + 0.55, ml, gh, S0, Infinity);
        }
        if (!oneway) {
          ribbon(L.yellow, pts, 0.1, 0.25, ml, gh, S0, Infinity);
          ribbon(L.yellow, pts, -0.25, -0.1, ml, gh, S0, Infinity);
          if (hw >= 5.5 && !isWoodedSlope) {
            dashed(L.white, pts, hw / 2, 0.15, ml, gh, 3, 5, S0, S1);
            dashed(L.white, pts, -hw / 2, 0.15, ml, gh, 3, 5, S0, S1);
          }
        } else if (cls.w >= 8 && !isWoodedSlope) {
          dashed(L.white, pts, 0, 0.15, ml, gh, 3, 5, S0, S1);
        }
      }
    }
  }
}

// ── 북항: GLB 지형엔 옛 부두 사이 물길이 남아 있으나 OSM 해안선으론 재개발로 메운 땅 ──
const FILL_Y = 1.0;
function bukhangLand() {
  const { x0, z0, cs, nx, nz, rle } = BUKHANG_LAND;
  const M = new Uint8Array(nx * nz);
  let q = 0;
  let v = 0;
  for (const n of rle) {
    if (v) M.fill(1, q, q + n);
    q += n;
    v ^= 1;
  }
  const at = (x, z) => {
    const i = Math.floor((x - x0) / cs);
    const j = Math.floor((z - z0) / cs);
    return i >= 0 && j >= 0 && i < nx && j < nz && M[j * nx + i] === 1;
  };
  return { M, at, x0, z0, cs, nx, nz };
}
function buildBukhangFill(land, gh) {
  const { M, x0, z0, cs, nx, nz } = land;
  const vmap = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
  const pos = [];
  const col = [];
  const base = new THREE.Color('#a29b89');
  const lawn = new THREE.Color('#5f7f45');
  const prom = new THREE.Color('#b3aa95');
  const c = new THREE.Color();
  // 물가에서 몇 칸인지 (친수공원 띠: 물가 산책로 → 잔디)
  const D = new Uint8Array(nx * nz).fill(255);
  const Q = new Int32Array(nx * nz);
  let qh = 0;
  let qt = 0;
  for (let k = 0; k < nx * nz; k++) if (!M[k]) { D[k] = 0; Q[qt++] = k; }
  while (qh < qt) {
    const k = Q[qh++];
    const i = k % nx;
    const j = (k - i) / nx;
    if (D[k] >= 20) continue;
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const r = b * nx + a;
      if (D[r] === 255) { D[r] = D[k] + 1; Q[qt++] = r; }
    }
  }
  const dAt = (i, j) => D[Math.min(nz - 1, j) * nx + Math.min(nx - 1, i)];
  const vert = (i, j) => {
    const k = j * (nx + 1) + i;
    if (vmap[k] < 0) {
      const x = x0 + i * cs;
      const z = z0 + j * cs;
      pos.push(x, FILL_Y, z);
      const n = Math.sin(x * 0.05 + z * 0.02) * 0.5 + Math.sin(x * 0.013 - z * 0.04) * 0.5;
      const d = dAt(i, j);
      c.copy(base);
      if (d <= 2) c.copy(prom);
      else if (d <= 13 + n * 4) c.copy(lawn).multiplyScalar(0.92 + 0.08 * Math.sin(x * 0.2) * Math.sin(z * 0.17));
      c.multiplyScalar(0.95 + 0.05 * n);
      col.push(c.r, c.g, c.b);
      vmap[k] = pos.length / 3 - 1;
    }
    return vmap[k];
  };
  const idx = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!M[j * nx + i]) continue;
      // GLB 땅이 이미 높이 있는 칸은 생략 (네 귀퉁이 중 셋 이상 높을 때: 지형 가장자리 벽 때문에 생긴 줄무늬 방지)
      const X = x0 + i * cs;
      const Z = z0 + j * cs;
      const hi = (gh(X, Z) > FILL_Y) + (gh(X + cs, Z) > FILL_Y) + (gh(X, Z + cs) > FILL_Y) + (gh(X + cs, Z + cs) > FILL_Y);
      if (hi >= 3) continue;
      const a = vert(i, j);
      const b = vert(i + 1, j);
      const d = vert(i, j + 1);
      const e = vert(i + 1, j + 1);
      idx.push(a, d, b, b, d, e);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'BukhangFill', vertexColors: true, roughness: 0.93 }));
  m.name = 'BukhangFillLand';
  m.receiveShadow = true;
  m.userData.overlay = true;
  return m;
}

// ── 부산타워 ──
function buildTower() {
  const P = { white: [], stone: [], glass: [], roof: [], gold: [], dark: [] };
  const at = (g, y) => g.translate(0, y, 0);
  // 팔각 기단 2층
  P.stone.push(at(new THREE.CylinderGeometry(13, 14, 4.5, 8).rotateY(Math.PI / 8), 2.25));
  P.white.push(at(new THREE.CylinderGeometry(9.5, 10.5, 5, 8).rotateY(Math.PI / 8), 7));
  P.dark.push(at(new THREE.CylinderGeometry(10.55, 10.55, 1.6, 8, 1, true).rotateY(Math.PI / 8), 6.6));
  // 기둥: 위로 살짝 가늘어지는 16각, 몇 단 돌림띠
  const SH0 = 9.5;
  const SH1 = 88;
  P.white.push(at(new THREE.CylinderGeometry(3.1, 4.1, SH1 - SH0, 16, 6), (SH0 + SH1) / 2));
  for (const y of [24, 44, 64]) P.stone.push(at(new THREE.CylinderGeometry(3.9 - (y - 10) * 0.012, 3.9 - (y - 10) * 0.012, 0.6, 16), y));
  // 전망대: 아래 나팔(받침) → 유리 띠 2단 → 처마
  P.white.push(at(new THREE.CylinderGeometry(8.2, 3.2, 4.5, 24), SH1 + 2.25));
  P.glass.push(at(new THREE.CylinderGeometry(8.4, 8.2, 4.2, 24, 1, true), SH1 + 6.6));
  P.white.push(at(new THREE.CylinderGeometry(9.2, 9.2, 0.6, 24), SH1 + 9));
  P.glass.push(at(new THREE.CylinderGeometry(7.4, 7.4, 3.2, 24, 1, true), SH1 + 10.9));
  // 다보탑 겹지붕: 처마가 살짝 들린 납작한 지붕 셋
  let y = SH1 + 12.5;
  for (const [r0, r1, h] of [[10.2, 6.2, 1.6], [7.6, 4.6, 1.4], [5.4, 3.2, 1.2]]) {
    P.roof.push(at(new THREE.CylinderGeometry(r1, r0, h, 24), y + h / 2));
    P.white.push(at(new THREE.CylinderGeometry(r1 * 0.85, r1 * 0.85, 1.6, 16), y + h + 0.8));
    y += h + 1.6;
  }
  // 상륜: 원반 고리 + 가는 바늘
  P.gold.push(at(new THREE.CylinderGeometry(0.5, 0.9, 3, 12), y + 1.5));
  for (let k = 0; k < 5; k++) P.gold.push(at(new THREE.CylinderGeometry(1.4 - k * 0.18, 1.4 - k * 0.18, 0.35, 16), y + 3.4 + k * 1.3));
  P.gold.push(at(new THREE.SphereGeometry(0.9, 12, 8), y + 10.4));
  P.gold.push(at(new THREE.CylinderGeometry(0.08, 0.3, 120 - (y + 11), 8), (y + 11 + 120) / 2));
  return P;
}

export function buildBusanCore(model, cutTriangles) {
  const gh = heightField(model, BUSAN_CORE_RECT);
  const ghB0 = heightField(model, [BUKHANG_LAND.x0, BUSAN_BUKHANG_RECT[1], BUSAN_BUKHANG_RECT[2], BUSAN_BUKHANG_RECT[3]]);
  const bkLand = bukhangLand();
  const ghB = (x, z) => {
    const h = ghB0(x, z);
    return bkLand.at(x, z) ? Math.max(h, FILL_Y) : h;
  };
  const [BX0, BX1, BZ0, BZ1] = BUSAN_BUKHANG_RECT;
  const root = new THREE.Group(); // 타워만 (명소 강조·채우기 비움 대상)
  root.name = 'BusanTowerHero';
  const roads = new THREE.Group(); // 길은 모형에 바로 (강조 대상 아님)
  roads.name = 'BusanCoreRoads';
  const inRect = (x, z) => x > RX0 && x < RX1 && z > RZ0 && z < RZ1;

  // 1) GLB 길·산책로 걷어내기 + 타워 자리 랜드마크
  cutTriangles(model, /_(Roads|Trails)\b/, (x, y, z) => inRect(x, z) || (x > BX0 && x < BX1 && z > BZ0 && z < BZ1));
  // 북항 GLB 고가 토막(허공에서 끊긴 2줄 램프): 철길 동쪽만 (부산역 고가차도는 남김)
  cutTriangles(model, /_Bridges\b/, (x, y, z) => x > 120 && x < BX1 && z > BZ0 && z < BZ1);
  cutTriangles(model, /Landmarks|Bldgs|Roofs|Parking/, (x, y, z) => Math.hypot(x - TOWER[0], z - TOWER[1]) < 34);
  // 옛 타워 둘레 흰 고리 광장 (팔각정 쪽은 남김)
  cutTriangles(model, /Landmarks/, (x, y, z) => Math.hypot(x - TOWER[0], z - TOWER[1]) < 46 && Math.hypot(x + 806, z - 385) > 11 && !(y > 30 && Math.hypot(x + 806, z - 385) < 16));

  // 2) 길
  const L = { main: [], local: [], alley: [], paving: [], path: [], steps: [], walk: [], white: [], yellow: [] };
  const nearBldg = buildBuildingCells(model, BUSAN_CORE_RECT);
  buildRoads(L, BUSAN_CORE_ROADS, gh, nearBldg);
  buildRoads(L, BUSAN_BUKHANG_ROADS, ghB);
  const mats = {
    main: new THREE.MeshStandardMaterial({ name: 'BC_RoadMain', color: '#3c3f43', roughness: 0.82 }),
    local: new THREE.MeshStandardMaterial({ name: 'BC_RoadLocal', color: '#4d5054', roughness: 0.88 }),
    alley: new THREE.MeshStandardMaterial({ name: 'BC_Alley', color: '#6b6d70', roughness: 0.92 }),
    paving: new THREE.MeshStandardMaterial({ name: 'BC_Paving', color: '#8f8674', roughness: 0.9 }),
    path: new THREE.MeshStandardMaterial({ name: 'BC_Path', color: '#787366', roughness: 0.92 }),
    steps: new THREE.MeshStandardMaterial({ name: 'BC_Steps', color: '#76787b', roughness: 0.9 }),
    walk: new THREE.MeshStandardMaterial({ name: 'BC_Sidewalk', color: '#7c7d80', roughness: 0.9 }),
    white: new THREE.MeshStandardMaterial({ name: 'BC_LineWhite', color: '#ddddda', roughness: 0.65 }),
    yellow: new THREE.MeshStandardMaterial({ name: 'BC_LineYellow', color: '#dcae38', roughness: 0.6 })
  };
  const names = { main: 'BusanCore_Roads', local: 'BusanCoreLocal_Roads', alley: 'BusanCoreAlley_Roads', paving: 'BusanCorePaving_Roads', path: 'BusanCorePath_Roads', steps: 'BusanCoreSteps_Roads', walk: 'BusanCoreSidewalk', white: 'BusanCoreLineW', yellow: 'BusanCoreLineY' };
  for (const k of Object.keys(L)) {
    if (!L[k].length) continue;
    const geo = mergeGeometries(L[k]);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[k]);
    m.name = names[k];
    m.receiveShadow = true;
    m.userData.overlay = true;
    roads.add(m);
  }

  model.add(roads);
  const fill = buildBukhangFill(bkLand, ghB0);
  if (fill) model.add(fill);

  // 3) 부산타워 (로컬 원점 = TOWER, 지면 Y = G)
  const G = gh(TOWER[0], TOWER[1]);
  root.position.set(TOWER[0], G, TOWER[1]);
  const T = buildTower();
  const white = new THREE.MeshStandardMaterial({ name: 'BT_White', color: '#eceae4', roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0 });
  const stone = new THREE.MeshStandardMaterial({ name: 'BT_Stone', color: '#c9c4b9', roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ name: 'BT_Glass', color: '#24435e', roughness: 0.1, metalness: 0.7, emissive: '#ffd9a0', emissiveIntensity: 0, side: THREE.DoubleSide });
  const roof = new THREE.MeshStandardMaterial({ name: 'BT_Roof', color: '#d9d6cf', roughness: 0.6 });
  const gold = new THREE.MeshStandardMaterial({ name: 'BT_Finial', color: '#c7a560', roughness: 0.35, metalness: 0.75, emissive: '#ffcf7a', emissiveIntensity: 0 });
  const dark = new THREE.MeshStandardMaterial({ name: 'BT_DarkGlass', color: '#2a3440', roughness: 0.2, metalness: 0.5, emissive: '#ffd9a0', emissiveIntensity: 0 });
  const tm = { white, stone, glass, roof, gold, dark };
  for (const k of Object.keys(T)) {
    if (!T[k].length) continue;
    const geo = mergeGeometries(T[k].map((g) => {
      const q = g.index ? g.toNonIndexed() : g;
      q.deleteAttribute('uv');
      return q;
    }));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, tm[k]);
    m.name = 'BusanTower_' + k;
    m.castShadow = !LITE;
    m.receiveShadow = true;
    root.add(m);
  }

  // 4) 빈 블록 채우기 (이 구역 안만, 타워·공원 둘레 비움)
  addChunkInfill('kr-busan-nampodong', model, { lite: LITE, rect: [RX0, RX1, RZ0, RZ1], spots: [[TOWER[0], TOWER[1], 40]] });

  let night = 0;
  const hue = new THREE.Color();
  function setNight(b) {
    night = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
    glass.emissiveIntensity = 0.9 * night;
    dark.emissiveIntensity = 0.8 * night;
    gold.emissiveIntensity = 0.7 * night;
  }
  function tick(dt, t) {
    if (night < 0.02) {
      white.emissiveIntensity = 0;
      return;
    }
    // 밤: 기둥 조명 색이 천천히 바뀜 (다이아몬드타워 LED)
    hue.setHSL(((t || performance.now() / 1000) * 0.02) % 1, 0.65, 0.55);
    white.emissive.copy(hue);
    white.emissiveIntensity = 0.45 * night;
  }
  setNight(0);
  return { root, setNight, tick };
}
