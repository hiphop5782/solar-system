// 광안대교 + 수영만 해안선 (클로드) — kr-busan-haeundae / gwangalli / dalmaji
//  · 옛 다리는 상판이 바다 위 4~8m 에 납작하게 깔리고 남쪽이 바다 한가운데서 끊겨 있었음.
//    OSM 선형대로 용호동 → 이층 트러스 → 현수교(주경간 500m, 주탑 105m) → 수영강 → 센텀 갈래까지 새로 지음.
//  · 해안: 높이 자료가 거칠어 계단처럼 깨지던 바닷가를 OSM 해안선에 맞추고, 물에 잠겨 있던 마린시티 땅을 올리고,
//    바다 위에 띠처럼 떠 있던 산책로·길 조각을 걷어냄.
// 좌표 = 모형 로컬(m, x 동쪽+, z 남쪽+).
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUSAN_LAND } from './data/busan-coast.js?v=377';

const LITE = TV_BROWSER;
const MAIN = [[-3430, 2225], [-3240, 2193], [-3040, 2163], [-2909, 2140], [-2837, 2122], [-2793, 2106], [-2735, 2074], [-2688, 2040], [-2654, 2009], [-2618, 1972], [-2528, 1857], [-2243, 1495], [-1680, 780], [-1469, 512], [-1338, 346], [-1268, 254], [-1231, 200], [-1204, 139], [-1186, 85], [-1177, 32], [-1175, -31], [-1181, -88], [-1198, -152], [-1222, -215], [-1267, -294], [-1304, -352], [-1351, -413], [-1431, -528], [-1537, -686], [-1652, -851], [-1779, -1041], [-1882, -1189]];
const RAMP = [[-1351, -413], [-1400, -500], [-1436, -576], [-1459, -633], [-1473, -688], [-1482, -729], [-1484, -758], [-1481, -794], [-1470, -832], [-1454, -867], [-1435, -888], [-1410, -912], [-1339, -963], [-1275, -1003], [-1216, -1036], [-1157, -1078], [-1105, -1112], [-1080, -1140]];

const mod = (P) => { const acc = [0]; for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return acc; };
const smooth = (C) => (s) => { if (s <= C[0][0]) return C[0][1]; for (let k = 1; k < C.length; k++) if (s <= C[k][0]) { const t = (s - C[k - 1][0]) / (C[k][0] - C[k - 1][0]); return C[k - 1][1] + (C[k][1] - C[k - 1][1]) * t * t * (3 - 2 * t); } return C[C.length - 1][1]; };
const segDist = (P, x, z) => { let b = 1e9; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], dx = P[i][0] - ax, dz = P[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return b; };
const BOX = BUSAN_LAND.map((P) => P.reduce((b, [x, z]) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)], [1e9, -1e9, 1e9, -1e9]));
const onLand = (x, z) => BUSAN_LAND.some((P, k) => { const b = BOX[k]; if (x < b[0] || x > b[1] || z < b[2] || z > b[3]) return false; let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; });
function nearShore(x, z) {
  let d = 1e9, q = null;
  for (const P of BUSAN_LAND) for (let i = 1; i < P.length - 2; i++) { const [ax, az] = P[i - 1], dx = P[i][0] - ax, dz = P[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), px = ax + dx * t, pz = az + dz * t, e = Math.hypot(x - px, z - pz); if (e < d) { d = e; q = [px, pz]; } }
  return [d, q];
}

export function fixBusanCoast(model, cutTriangles) {
  model.traverse((o) => {
    if (!o.isMesh || !/_Terrain$/.test(o.name || '')) return;
    const p = o.geometry.getAttribute('position'), col = o.geometry.getAttribute('color');
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox, M = [0, 0, 0];
    let n = 0;
    if (col) for (let i = 0; i < p.count; i += 3) if (p.getY(i) > 2 && p.getY(i) < 7) { M[0] += col.getX(i); M[1] += col.getY(i); M[2] += col.getZ(i); n++; }
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y > 9) continue;
      const land = onLand(x, z), edge = x < bb.min.x + 1 || x > bb.max.x - 1 || z < bb.min.z + 1 || z > bb.max.z - 1;
      if (land && y > 3) continue;
      const [d, q] = nearShore(x, z);
      if (d < 8.8 && !edge) p.setXYZ(i, q[0], 0.3, q[1]);
      else p.setY(i, land ? Math.max(y, 0.85) : Math.min(y, -2.4));
      if (col && n && ((land && y < 0.85) || (d < 8.8 && !edge))) col.setXYZ(i, M[0] / n, M[1] / n, M[2] / n);
    }
    p.needsUpdate = true;
    if (col) col.needsUpdate = true;
    o.geometry.computeVertexNormals();
  });
  // 바다 위에 뜬 길: 땅에서 9m 넘게 떨어진 조각 (다리는 _Bridges 라 그대로)
  const seen = new Map();
  const atSea = (x, z) => { const k = `${Math.round(x / 3)},${Math.round(z / 3)}`; if (!seen.has(k)) seen.set(k, !onLand(x, z) && nearShore(x, z)[0] > 9); return seen.get(k); };
  cutTriangles(model, /Trails|_Roads\b|Parking|Vehicles/, (x, y, z) => y < 9 && atSea(x, z));
}

function beam(list, a, b, w, d) {
  const dir = new THREE.Vector3().subVectors(b, a), g = new THREE.BoxGeometry(w, dir.length(), d);
  g.deleteAttribute('uv');
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  list.push(g);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildGwanganBridge(model, cutTriangles) {
  // 옛 상판·주탑·케이블
  cutTriangles(model, /Bridges/, (x, y, z) => segDist(MAIN, x, z) < 30 || segDist(RAMP, x, z) < 26);
  cutTriangles(model, /Landmarks/, (x, y, z) => z > 500 && segDist(MAIN, x, z) < 60);

  const P = { deck: [], conc: [], truss: [], white: [], yellow: [], cable: [], tower: [], pier: [], lamp: [] };
  const line = (pts, step) => { const o = [pts[0]]; for (let k = 1; k < pts.length; k++) { const n = Math.max(1, Math.ceil(Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) / step)); for (let i = 1; i <= n; i++) o.push([pts[k - 1][0] + ((pts[k][0] - pts[k - 1][0]) * i) / n, pts[k - 1][1] + ((pts[k][1] - pts[k - 1][1]) * i) / n]); } return o; };
  const make = (ctrl, hFn, hw) => {
    const pts = line(ctrl, 8), S = mod(pts);
    const nrm = pts.map((_, k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; });
    const at = (s) => { let k = 1; while (k < S.length - 1 && S[k] < s) k++; const t = Math.max(0, Math.min(1, (s - S[k - 1]) / (S[k] - S[k - 1]))); return { x: pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, z: pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t, n: nrm[k], y: hFn(s) }; };
    const strip = (list, o0, y0, o1, y1, s0 = 0, s1 = 1e9) => {
      const pos = [], idx = [];
      for (let k = 0, v = 0, prev = false; k < pts.length; k++, v += 2) {
        const y = hFn(S[k]), [nx, nz] = nrm[k], [x, z] = pts[k], on = S[k] >= s0 && S[k] <= s1;
        pos.push(x + nx * o0, y + y0, z + nz * o0, x + nx * o1, y + y1, z + nz * o1);
        if (on && prev) idx.push(v - 2, v - 1, v, v - 1, v + 1, v);
        prev = on;
      }
      if (!idx.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const flat = g.toNonIndexed();
      flat.computeVertexNormals();
      list.push(flat);
    };
    const slab = (dy, s0, s1) => {
      strip(P.deck, hw, dy, -hw, dy, s0, s1);
      strip(P.conc, -hw, dy - 1.6, hw, dy - 1.6, s0, s1);
      for (const e of [1, -1]) { strip(P.conc, e * hw, dy + 1, e * hw, dy - 1.6, s0, s1); strip(P.conc, e * (hw - 0.3), dy, e * (hw - 0.3), dy + 1, s0, s1); strip(P.white, e * (hw - 1.1), dy + 0.06, e * (hw - 1.35), dy + 0.06, s0, s1); }
      if (!LITE) for (const o of hw > 8 ? [-4.2, 0, 4.2] : [0]) for (let s = Math.max(s0, 4); s < Math.min(s1, S[S.length - 1]); s += 24) strip(P.white, o + 0.1, dy + 0.06, o - 0.1, dy + 0.06, s, s + 9);
    };
    return { pts, S, at, slab, total: S[S.length - 1] };
  };
  const accM = mod(MAIN), sA = accM[11], sB = accM[12], sMid = (sA + sB) / 2; // 앵커리지 둘 사이가 현수교
  const sSplit = accM[26], sEnd = accM[31];
  const mainY = smooth([[0, 14], [accM[4], 30], [accM[10], 42], [sMid, 48], [accM[13], 42], [accM[20], 34], [sSplit, 24], [accM[29], 12], [accM[30], 7], [sEnd, 6]]);
  const HW = 10.5, D = 10, main = make(MAIN, mainY, HW);
  main.slab(0, 0, sEnd);
  // 아래층 + 트러스: 용호동 갈래에서 센텀 갈래까지
  const t0 = accM[5], t1 = accM[25];
  main.slab(-D, t0, t1);
  const step = LITE ? 24 : 12;
  for (let s = t0, i = 0; s + step <= t1; s += step, i++) {
    const a = main.at(s), b = main.at(s + step);
    for (const e of [1, -1]) {
      const p = (q, y) => V(q.x + q.n[0] * HW * e, q.y + y, q.z + q.n[1] * HW * e);
      beam(P.truss, p(a, -0.8), p(b, -0.8), 0.9, 0.9);
      beam(P.truss, p(a, -D - 0.8), p(b, -D - 0.8), 0.9, 0.9);
      beam(P.truss, i % 2 ? p(a, -0.8) : p(a, -D - 0.8), i % 2 ? p(b, -D - 0.8) : p(b, -0.8), 0.7, 0.7);
      beam(P.truss, p(a, -0.8), p(a, -D - 0.8), 0.5, 0.5);
    }
  }
  const ramp = make(RAMP, smooth([[0, 23.6], [260, 17], [560, 11], [mod(RAMP)[17], 7]]), 5);
  ramp.slab(0, 0, ramp.total);

  // 교각
  const pier = (o, s, drop, w) => { const q = o.at(s), top = q.y - drop; if (top < 3) return; const g = (e) => { const c = new THREE.CylinderGeometry(1.8, 2.2, top + 6, 12); c.deleteAttribute('uv'); c.translate(q.x + q.n[0] * e, (top - 6) / 2, q.z + q.n[1] * e); P.pier.push(c); }; if (w > 6) { g(-w * 0.62); g(w * 0.62); } else g(0); beam(P.pier, V(q.x - q.n[0] * w, top - 0.9, q.z - q.n[1] * w), V(q.x + q.n[0] * w, top - 0.9, q.z + q.n[1] * w), 2, 3.6); };
  for (let s = 30; s < t0; s += 60) pier(main, s, 1.6, HW);
  for (let s = t0 + 30; s < sA - 40; s += 100) pier(main, s, D + 1.8, HW);
  for (let s = sB + 70; s < t1; s += 100) pier(main, s, D + 1.8, HW);
  for (let s = t1 + 30; s < sEnd; s += 60) pier(main, s, 1.6, HW);
  for (let s = 50; s < ramp.total; s += 50) pier(ramp, s, 1.6, 4.5);

  // 현수교: 주탑 둘(±250m), 앵커리지 둘, 주케이블 + 행어
  const TOP = 105, off = HW + 2.2;
  for (const g of [-1, 1]) {
    const q = main.at(sMid + 250 * g), at = (e, y, k = off) => V(q.x + q.n[0] * k * e, y, q.z + q.n[1] * k * e);
    const f = new THREE.BoxGeometry(48, 9, 26).rotateY(Math.atan2(-q.n[1], q.n[0])).translate(q.x, 2.5, q.z);
    f.deleteAttribute('uv');
    P.pier.push(f);
    for (const e of [1, -1]) beam(P.tower, at(e, 4, off + 2.5), at(e, TOP, off), 5, 5.6);
    for (const y of [q.y - D - 5, q.y + 25, TOP - 4]) beam(P.tower, at(-1, y), at(1, y), 4.4, 4.2);
    const an = main.at(g < 0 ? sA : sB), b = new THREE.BoxGeometry(34, an.y + 2, 42).rotateY(Math.atan2(-an.n[1], an.n[0])).translate(an.x, (an.y - D - 5) / 2 - 2, an.z);
    b.scale(1, 1, 1);
    b.deleteAttribute('uv');
    P.pier.push(b);
  }
  const cableY = (u) => { const a = Math.abs(u); if (a <= 250) return mainY(sMid) + 5 + (TOP - mainY(sMid) - 5) * (a / 250) ** 2; const t = (a - 250) / (sB - sMid - 250), y1 = mainY(sB) + 1.5; return TOP + (y1 - TOP) * t - 14 * Math.sin(Math.PI * t) * 0.6; };
  const R = sB - sMid, NC = LITE ? 40 : 90;
  for (const e of [1, -1]) {
    let prev = null;
    for (let i = 0; i <= NC; i++) {
      const u = -R + (2 * R * i) / NC, q = main.at(sMid + u), c = V(q.x + q.n[0] * off * e, cableY(u), q.z + q.n[1] * off * e);
      if (prev) beam(P.cable, prev, c, 0.95, 0.95);
      if (i % (LITE ? 1 : 2) === 0 && c.y - q.y > 3) beam(P.cable, c, V(c.x, q.y - 0.5, c.z), 0.28, 0.28);
      prev = c;
    }
  }
  // 가로등
  for (let s = 20; s < sEnd; s += LITE ? 90 : 45) for (const e of [1, -1]) { const q = main.at(s), x = q.x + q.n[0] * (HW - 0.2) * e, z = q.z + q.n[1] * (HW - 0.2) * e; beam(P.truss, V(x, q.y, z), V(x, q.y + 8, z), 0.22, 0.22); const l = new THREE.SphereGeometry(0.5, 6, 5); l.deleteAttribute('uv'); l.translate(x, q.y + 8.2, z); P.lamp.push(l); }

  const m = (name, color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ name: 'GW_' + name, color, roughness, metalness, side: THREE.DoubleSide, ...extra });
  const mats = {
    deck: m('Deck', '#44474b', 0.88), conc: m('Conc', '#c9ccce', 0.7, 0, { emissive: '#6fb7ff', emissiveIntensity: 0 }), truss: m('Truss', '#c4ccd3', 0.5, 0.25, { emissive: '#5aa9ff', emissiveIntensity: 0 }),
    white: m('LineW', '#e8e8e2', 0.6), yellow: m('LineY', '#dcae38', 0.6), cable: m('Cable', '#e6ebee', 0.45, 0.3, { emissive: '#ffffff', emissiveIntensity: 0 }),
    tower: m('Tower', '#dfe2e2', 0.6, 0, { emissive: '#ffffff', emissiveIntensity: 0 }), pier: m('Pier', '#b4b1a9', 0.88), lamp: m('Lamp', '#fff4dc', 0.5, 0, { emissive: '#ffd79a', emissiveIntensity: 0 })
  };
  const root = new THREE.Group();
  root.name = 'GwanganBridge';
  for (const k of Object.keys(P)) {
    if (!P[k].length) continue;
    const o = new THREE.Mesh(mergeGeometries(P[k].map((g) => (g.index ? g.toNonIndexed() : g))), mats[k]);
    o.name = 'GwanganBridge_' + k;
    o.castShadow = !LITE && /deck|truss|tower/.test(k);
    o.receiveShadow = true;
    root.add(o);
  }
  root.add(buildWestShore(model));
  let night = 0;
  const hue = new THREE.Color();
  return {
    root,
    setNight(b) { night = THREE.MathUtils.smoothstep(b, 0.3, 0.85); mats.lamp.emissiveIntensity = 2.2 * night; mats.conc.emissiveIntensity = 0.12 * night; mats.truss.emissiveIntensity = 0.45 * night; mats.tower.emissiveIntensity = 0.3 * night; mats.cable.emissiveIntensity = 0.9 * night; },
    tick(dt, t) { if (night < 0.02) return; hue.setHSL(((t || performance.now() / 1000) * 0.025) % 1, 0.7, 0.62); mats.cable.emissive.copy(hue); }
  };
}

// 모형 상자 바깥 서쪽·남서쪽 땅(남천동·용호동·이기대): 다리 남쪽 끝이 닿을 곳
function buildWestShore(model) {
  const C = 40, X0 = -4300, X1 = -1860, Z0 = -1060, Z1 = 3900, edge = new Map();
  model.traverse((o) => {
    if (!o.isMesh || !/_gwangalli_Terrain$/.test(o.name || '')) return;
    const p = o.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) if (p.getX(i) < -3176) edge.set(Math.round(p.getZ(i) / C), p.getY(i));
  });
  const H = (x, z) => {
    if (!onLand(x, z)) return -4;
    const d = nearShore(x, z)[0], hill = Math.max(0, 1 - Math.hypot((x + 2850) / 950, (z - 3150) / 1050) ** 2);
    const flat = 1 + Math.min(9, d * 0.03) + Math.min(1, d / 260) * hill * (150 + 28 * Math.sin(x / 130) * Math.cos(z / 170));
    const e = edge.get(Math.round(z / C));
    if (e === undefined || z > 1700) return flat;
    const w = Math.max(0, 1 - (-3180 - x) / 420);
    return flat + (Math.max(e, 0.8) - flat) * w * w;
  };
  const pos = [], col = [], idx = [], at = new Map(), nx = (X1 - X0) / C, nz = (Z1 - Z0) / C, keep = (x, z) => x < -3181 || z > 1681, city = [];
  const id = (i, j) => { const k = i * 1000 + j; if (!at.has(k)) { let x = X0 + i * C, z = Z0 + j * C; const [d, q] = nearShore(x, z); let y = H(x, z); if (d < C * 0.5) { [x, z] = q; y = 0.3; } if (x > -3200 && x < -3160 && z < 1690) x = -3179; if (x > -3180 && z > 1660 && z < 1700) z = 1679; at.set(k, pos.length / 3); pos.push(x, y, z); const g = y > 26 ? [0.055, 0.12, 0.045] : y < 0.6 ? [0.42, 0.37, 0.27] : [0.2, 0.2, 0.19]; col.push(...g); } return at.get(k); };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = X0 + (i + 0.5) * C, z = Z0 + (j + 0.5) * C;
    if (!keep(x, z) || ![[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => onLand(X0 + (i + a) * C, Z0 + (j + b) * C))) continue;
    const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1);
    idx.push(a, c, b, b, c, d);
    const y = H(x, z), r = Math.abs(Math.sin(i * 91.7 + j * 47.3) * 43758.5) % 1;
    if (y > 1.5 && y < 24 && r > 0.22 && segDist(MAIN, x, z) > 34 && nearShore(x, z)[0] > 26) city.push([x, y, z, r]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const out = new THREE.Group(), land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'GW_Land', vertexColors: true, roughness: 0.95 }));
  land.name = 'GwanganWestLand';
  land.receiveShadow = true;
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ name: 'GW_City', roughness: 0.8 }), city.length), d = new THREE.Object3D(), c = new THREE.Color();
  im.name = 'GwanganWestCity';
  city.forEach(([x, y, z, r], i) => { const tall = r > 0.8; d.position.set(x + (r - 0.5) * 8, y - 2, z); d.rotation.y = 0.35; d.scale.set(tall ? 20 : 24, tall ? 50 + 60 * (r - 0.8) * 5 : 9 + r * 18, tall ? 16 : 20); d.updateMatrix(); im.setMatrixAt(i, d.matrix); im.setColorAt(i, c.set(['#b9b4aa', '#a99d92', '#c8c6c0', '#9aa3ab', '#b08f7e'][Math.floor(r * 97) % 5])); });
  im.castShadow = !LITE;
  im.computeBoundingSphere();
  out.add(land, im);
  return out;
}
