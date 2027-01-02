// 불국사 진입로: 일주문 → 반야연지·해탈교 → 천왕문, 서쪽 연못의 찻길 다리
//  · 땅을 1.5m 격자로 다시 깔아 연못 둑·길·다리 높이를 서로 맞춤. 좌표는 지도(© OpenStreetMap contributors) 그대로: x 동, z 남
import * as THREE from 'three';
import { rng, stoneTex, tileTex, dancheongTex, bracketTex, rafterTex, boxAt } from './gwanghwamun-gate.js?v=377';
import { SMALL, createKit, resample, inPoly, labelTex } from './jp-city-kit.js?v=377';
import { personGeo, CLOTHES } from './jp-city-life.js?v=377';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=377';
import { createPrecinct } from './bulguksa-precinct.js?v=377';

const P2 = (s) => s.trim().split(' ').map((p) => p.split(',').map(Number));
const POND = P2('43,207 49,206 53,207 55,209 55,214 51,218 43,222 30,227 23,232 27,241 20,257 18,261 11,262 5,259 -4,226 0,222 7,222 12,221 18,218 25,212'); // 반야연지
const ISLE = P2('17,234 13,234 13,237 13,241 13,245 17,245 19,238');
const WPOND = P2('-29,95 -27,87 -25,83 -21,81 -13,81 -7,82 -1,86 2,93 2,99 -7,107 -23,113 -31,114 -37,117 -41,121 -51,122 -56,120 -57,115 -55,105 -51,102 -43,98 -37,96'); // 서쪽 연못
const WALK = P2('31,339 38,333 34,318 30,303 29,298 25,287 25,267 33,249 39,235 39,228 36,207 35,194 32.5,180 29.5,162.5 27,148 22,120 18,98 17,91 13,68');
const ROAD = P2('-14,318 -13,313 -15,301 -21,262 -27,224 -32,175 -33,136 -32,122 -31,116 -36,93 -40,83 -46,79 -53,77 -61,77 -66,74 -69.5,64 -74,48 -77,40 -82,36 -90,34.6 -105,34');
const LOT = P2('30,321 -25,382 26,423 39,404 4,369 11,362 19,370 31,363 48,386 59,378'); // 정문주차장 둘레
const LV = 6.4, WLV = 8.2, ILJU = [29.4, 300.4], CHEON = [29.7, 162.4], WALKW = 4.4, ROADW = 4.6;

const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return [Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t), t]; };
const polyD = (x, z, q) => { let d = 1e9; q.forEach((a, i) => { d = Math.min(d, segD(x, z, a, q[(i + 1) % q.length])[0]); }); return inPoly(x, z, q) ? -d : d; };
const lineAt = (x, z, q, ys) => { let d = 1e9, y = 0; for (let i = 1; i < q.length; i++) { const [e, t] = segD(x, z, q[i - 1], q[i]); if (e < d) { d = e; y = ys[i - 1] + (ys[i] - ys[i - 1]) * t; } } return [d, y]; };
const ss = THREE.MathUtils.smoothstep;

export function buildBulguksaApproach(model, cut) {
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert(), v = new THREE.Vector3(), c = new THREE.Color();
  let ter; model.traverse((o) => { if (!ter && o.isMesh && /Terrain/.test(o.name)) ter = o; });
  // ── 원래 땅(160×160 격자) 읽기
  const N = 160, X0 = -850, ST = 1700 / (N - 1), H = new Float32Array(N * N), COL = new Float32Array(N * N * 3), tp = ter.geometry.attributes.position, tc = ter.geometry.attributes.color, rel = inv.clone().multiply(ter.matrixWorld);
  for (let i = 0; i < tp.count; i++) { v.fromBufferAttribute(tp, i).applyMatrix4(rel); const a = Math.round((v.x - X0) / ST), b = Math.round((v.z - X0) / ST); if (a < 0 || b < 0 || a >= N || b >= N) continue; H[b * N + a] = v.y; if (tc) COL.set([tc.getX(i), tc.getY(i), tc.getZ(i)], (b * N + a) * 3); }
  const bil = (A, x, z, s = 1, o = 0) => { const u = Math.max(0, Math.min(N - 1.001, (x - X0) / ST)), w = Math.max(0, Math.min(N - 1.001, (z - X0) / ST)), i = u | 0, j = w | 0, p = u - i, q = w - j, k = (a, b) => A[(b * N + a) * s + o]; return (k(i, j) * (1 - p) + k(i + 1, j) * p) * (1 - q) + (k(i, j + 1) * (1 - p) + k(i + 1, j + 1) * p) * q; };
  // 정문주차장: 해발 0.9m 에 평평하게 깔려 비탈 속에 묻혀 있던 것을, 땅에 맞춘 완만한 경사면으로 들어 올림
  {
    const m = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], B1_ = 109, on = []; // y = p0 + p1·x + p2·z 최소제곱
    for (let b = B1_ + 1; b < N; b++) for (let a = 0; a < N; a++) { const x = X0 + a * ST, z = X0 + b * ST, d = polyD(x, z, LOT); if (d < 16) on.push([b * N + a, x, z, d]); if (d < 6) { const q = [1, x, z]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i][j] += q[i] * q[j]; m[i][3] += q[i] * H[b * N + a]; } } }
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = 0; j < 4; j++) m[k][j] -= f * m[i][j]; }
    const [p0, p1, p2] = m.map((e, i) => e[3] / e[i]), pl = (x, z) => p0 + p1 * x + p2 * z, D = new Float32Array(N * N), ri = rel.clone().invert();
    for (const [k, x, z, d] of on) { D[k] = pl(x, z) - 0.2 - H[k] ; if (d > 11) D[k] *= (16 - d) / 5; H[k] += D[k]; }
    for (let i = 0; i < tp.count; i++) { v.fromBufferAttribute(tp, i).applyMatrix4(rel); const a = Math.round((v.x - X0) / ST), b = Math.round((v.z - X0) / ST), k = b * N + a; if (D[k]) { v.y += D[k]; v.applyMatrix4(ri); tp.setY(i, v.y); } } tp.needsUpdate = true; ter.geometry.computeVertexNormals();
    model.traverse((o) => {
      const nm = `${o.name} ${o.parent?.name || ''}`, lot = /Parking|Vehicles/.test(nm); if (!o.isMesh || o === ter || !(lot || /_Roads/.test(nm))) return;
      const q = o.geometry.attributes.position, w = inv.clone().multiply(o.matrixWorld), wi = w.clone().invert(); for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i).applyMatrix4(w); if (v.x < -60 || v.x > 95 || v.z < 316 || v.z > 445) continue; const dy = lot ? (polyD(v.x, v.z, LOT) < 9 ? pl(v.x, v.z) - 0.85 : 0) : bil(D, v.x, v.z); if (!dy) continue; v.y += dy; v.applyMatrix4(wi); q.setXYZ(i, v.x, v.y, v.z); } q.needsUpdate = true; o.geometry.computeBoundingSphere(); o.geometry.computeBoundingBox();
    });
  }
  // 옛 연못 구덩이는 둘레 높이로 메운 뒤 다시 팜
  const F = H.slice(), hole = []; for (let b = 1; b < N - 1; b++) for (let a = 1; a < N - 1; a++) { const x = X0 + a * ST, z = X0 + b * ST; if (x > -76 && x < 82 && z > 72 && z < 312 && (polyD(x, z, WPOND) < 17 || polyD(x, z, POND) < 23)) hole.push(b * N + a); }
  for (let t = 0; t < 400; t++) for (const k of hole) F[k] = (F[k - 1] + F[k + 1] + F[k - N] + F[k + N]) / 4;
  const A0 = 71, A1 = 88, B0 = 86, B1 = 109, RX0 = X0 + A0 * ST, RX1 = X0 + A1 * ST, RZ0 = X0 + B0 * ST, RZ1 = X0 + B1 * ST, inR = (x, z) => x > RX0 && x < RX1 && z > RZ0 && z < RZ1;
  const bank = (x, z) => { let y = bil(F, x, z); const d = polyD(x, z, POND), w = polyD(x, z, WPOND); y += (LV + 0.75 - y) * (1 - ss(d, 2, 20)); y += (WLV + 0.75 - y) * (1 - ss(w, 1.5, 17)); return y; };
  // 길 높이: 다리 양 끝을 먼저 정하고 그 사이를 고르게
  const profile = (q, n, br, fix) => { const p = resample(q, 2.5), y0 = p.map(([x, z]) => bank(x, z)); let ys = y0.slice(); for (let t = 0; t < n; t++) ys = ys.map((y, i) => (i === 0 || i === ys.length - 1 ? y : (ys[i - 1] + y * 2 + ys[i + 1]) / 4)); const i0 = p.findIndex(([, z]) => z < br[0]), i1 = p.findIndex(([, z]) => z < br[1]); ys = ys.map((y, i) => { const [a, b] = fix, f = i < i0 ? 1 - ss(i0 - i, 0, 9) : i > i1 ? 1 - ss(i - i1, 0, 9) : 1, t = Math.max(0, Math.min(1, (i - i0) / (i1 - i0))); return y + (a + (b - a) * t - y) * f; }); return [p, ys, i0, i1]; };
  const [wq, wy, w0, w1] = profile(WALK, 30, [228.5, 206.5], [8.5, 9.1]), [rq, ry, r0, r1] = profile(ROAD, 24, [117.5, 91.5], [10.0, 11.4]);
  const onBridge = (z, a, b) => z < a && z > b;
  const gy = (x, z) => { // 새 땅 높이
    if (!inR(x, z)) return bil(H, x, z);
    const e = Math.min(x - RX0, RX1 - x, z - RZ0, RZ1 - z), k = ss(e, 0, 14); let y = bank(x, z);
    const dp = polyD(x, z, POND), dw = polyD(x, z, WPOND), [a, ya] = lineAt(x, z, wq, wy), [b, yb] = lineAt(x, z, rq, ry);
    const bA = onBridge(z, 226.5, 208.5) && dp < 5, bB = onBridge(z, 115, 94.5) && dw < 5;
    if (!bA) y += (ya - 0.12 - y) * (1 - ss(a, WALKW / 2 + 0.6, WALKW / 2 + 6)); if (!bB) y += (yb - 0.12 - y) * (1 - ss(b, ROADW / 2 + 0.6, ROADW / 2 + 6));
    if (dp < 1.2) { const s = polyD(x, z, ISLE); y = s < 0.8 ? LV + 0.7 - ss(s, -1.5, 0.8) * 2.2 : LV - 0.4 - ss(-dp, -1.2, 5) * 1.8; } if (dw < 1.2) y = WLV - 0.4 - ss(-dw, -1.2, 5) * 1.8;
    return bil(H, x, z) * (1 - k) + y * k;
  };
  // ── 옛 땅·연못·다리·길·문·나무를 걷어 냄
  cut(model, /Terrain/, (x, y, z) => inR(x, z)); cut(model, /_Water\b|HanRiverWater/, (x, y, z) => inR(x, z)); cut(model, /Halls/, (x, y, z) => x > RX0 && x < 80 && z > 69 && z < 325); cut(model, /Trails/, (x, y, z) => inR(x, z));
  cut(model, /Roads|Bridges/, (x, y, z) => x > -112 && x < 6 && z > 22 && z < 318);
  const pre = createPrecinct({ model, cut, ter, bil, H, COL, N, X0, ST }); // 경내 (석축·전각·탑)
  model.userData.noTree = (x, z) => inR(x, z) || pre.inR(x, z) || lineAt(x, z, rq, ry)[0] < 6;

  const SEG = SMALL ? 4 : 7, nx = (A1 - A0) * SEG, nz = (B1 - B0) * SEG, s = ST / SEG, P = new Float32Array((nx + 1) * (nz + 1) * 3), C = new Float32Array(P.length), I = [], Y = new Float32Array((nx + 1) * (nz + 1)), t3 = new THREE.Color('#6e6248'), t4 = new THREE.Color('#39482a');
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i, x = RX0 + i * s, z = RZ0 + j * s, y = Y[k] = gy(x, z); v.set(x, y, z); P.set([x, y, z], k * 3);
    c.setRGB(bil(COL, x, z, 3, 0), bil(COL, x, z, 3, 1), bil(COL, x, z, 3, 2)); const e = ss(Math.min(x - RX0, RX1 - x, z - RZ0, RZ1 - z), 0, 20), d = Math.min(polyD(x, z, POND), polyD(x, z, WPOND)), w = Math.min(lineAt(x, z, wq, wy)[0] - WALKW / 2, lineAt(x, z, rq, ry)[0] - ROADW / 2);
    for (const [R, a, q] of [[120, 0.85, [0.24, 0.2, 0.14]], [620, 0.55, [0.05, 0.102, 0.04]]]) { const u = Math.max(0, Math.min(1, (1 - Math.hypot(x, z) / R) * 2.2)) * a * ss(y, 1.2, 2.2); c.setRGB(c.r + (q[0] - c.r) * u, c.g + (q[1] - c.g) * u, c.b + (q[2] - c.b) * u); } // 둘레 땅과 같은 손질
    c.lerp(t4, 0.45 * e * (0.5 + 0.5 * Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2))); c.lerp(t3, e * Math.max(1 - ss(w, 0, 3.5), d < 0 ? 1 : 1 - ss(d, 0.5, 3))); C.set([c.r, c.g, c.b], k * 3);
    if (i < nx && j < nz) I.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  const gm = new THREE.Mesh(g, ter.material); gm.name = 'BulguksaApproach_Terrain'; gm.receiveShadow = true; model.add(gm);

  // ── 재료
  const M = (name, color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ name: 'Bgs' + name, color, roughness, ...extra }), st = stoneTex(), tile = tileTex(), dan = dancheongTex(), brk = bracketTex(), raf = rafterTex(); for (const t of [st, tile, dan, brk, raf]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const mats = {
    water: M('PondSurface', '#24463f', 0.12, { metalness: 0.35, transparent: true, opacity: 0.88 }), walk: M('Walk', '#a99c86', 0.95, { map: st }), road: M('Road', '#8d8a84', 0.95, { map: st }), stone: M('Stone', '#c9c1b2', 0.9, { map: st }), rock: M('Rock', '#a39c8f', 0.95), curb: M('Curb', '#8f887a', 0.9), red: M('Pillar', '#7d2c1f', 0.65), green: M('Green', '#2c5f50', 0.75), dan: M('Dancheong', '#ffffff', 0.8, { map: dan }), brk: M('Bracket', '#ffffff', 0.85, { map: brk }), tile: M('Tile', '#a8adb3', 0.85, { map: tile, side: THREE.DoubleSide }), raf: M('Rafter', '#c9c2b2', 0.9, { map: raf, side: THREE.DoubleSide }), ridge: M('Ridge', '#54585d', 0.9), plaster: M('Plaster', '#e3dcc9', 0.9), wood: M('Wood', '#5b3a28', 0.85), sign: M('Sign', '#ffffff', 0.7, { map: labelTex(512, 128, '#14181a', '#e8d9a8', '吐含山佛國寺', '700 76px serif') }), blue: M('KingBlue', '#3f6fa0', 0.7), skin: M('KingSkin', '#d8b08c', 0.7), gold: M('KingGold', '#c79a3d', 0.45, { metalness: 0.5 }), lamp: M('Lamp', '#fff2d6', 0.6, { emissive: '#ffcf8a', emissiveIntensity: 0 }), pad: M('LotusPad', '#4d7a3c', 0.8, { side: THREE.DoubleSide })
  };
  for (const m of Object.values(mats)) m.userData.curtainWall = true; // 재질마다 셰이더를 따로 만들지 않게(첫 방문 때 멈칫함) 공용 하나로
  const K = createKit({ mats, noShadow: /water|walk|road|pad|lamp|dark/ }), { overlays, scope, cap } = K, E = scope('BulguksaWalk', false), G0 = scope('BulguksaGates', false), B = scope('BulguksaBridges', false), J = scope('BulguksaIljumun', true); // 강조 빛은 일주문에만
  let G = G0;
  const yawM = (x, y, z, yaw) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);

  // 물: 땅이 물 밑으로 내려간 자리까지 넉넉히 덮음 (둑이 가림)
  const grow = (q, k) => q.map(([x, z], i) => { const a = q[(i + q.length - 1) % q.length], b = q[(i + 1) % q.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, p = [x + (dz / L) * k, z - (dx / L) * k], o = [x - (dz / L) * k, z + (dx / L) * k]; return polyD(...p, q) > polyD(...o, q) ? p : o; });
  cap(E, 'water', grow(POND, 1.1), LV); cap(E, 'water', grow(WPOND, 1.1), WLV);
  // 물가 돌: 둘레를 따라 놓인 자연석
  const r = rng(31), rock = (x, y, z, k) => { const q = new THREE.IcosahedronGeometry(k, 0); q.scale(1.25, 0.72, 1); q.rotateY(r() * 6.3); q.translate(x, y, z); E.put('rock', q); };
  for (const [q, lv, a, b] of [[POND, LV, 229, 205], [WPOND, WLV, 119, 92], [ISLE, LV, 0, 0]]) for (const [x, z] of resample([...q, q[0]], SMALL ? 2.4 : 1.35)) { if (q !== ISLE && (q === POND ? lineAt(x, z, wq, wy)[0] < 2.6 && z < a && z > b : lineAt(x, z, rq, ry)[0] < 3 && z < a && z > b)) continue; rock(x + (r() - 0.5) * 0.5, lv + 0.12 + r() * 0.2, z + (r() - 0.5) * 0.5, 0.55 + r() * 0.42); }
  for (let i = 0; i < (SMALL ? 50 : 150); i++) { const x = -4 + r() * 58, z = 206 + r() * 55; if (polyD(x, z, POND) > -1.6 || polyD(x, z, ISLE) < 1.4 || lineAt(x, z, wq, wy)[0] < 4 || Math.sin(x * 0.4) + Math.cos(z * 0.33) < 0.35) continue; E.put('pad', new THREE.CircleGeometry(0.35 + r() * 0.35, 9, 0.2, 5.9).rotateX(-Math.PI / 2).rotateY(r() * 6).translate(x, LV + 0.03, z)); }

  // 길과 찻길: 땅을 따라가고, 다리 구간은 비움
  const lay = (mat, q, ys, w, i0, i1) => { for (const [a, b] of [[0, i0 + 1], [i1, q.length]]) { const p = q.slice(a, b), y = ys.slice(a, b).map((e, i) => Math.max(inR(...p[i]) ? e : -99, ...[-0.5, 0, 0.5].map((k) => gy(p[i][0] + k * w, p[i][1]) + 0.06))); K.strip(E, mat, p, y.map((e) => e + 0.06), w, 3); for (const s of [-1, 1]) { const o = p.map(([x, z], i) => { const u = p[Math.max(0, i - 1)], n = p[Math.min(p.length - 1, i + 1)], L = Math.hypot(n[0] - u[0], n[1] - u[1]) || 1; return [x - ((n[1] - u[1]) / L) * s * w / 2, z + ((n[0] - u[0]) / L) * s * w / 2]; }); K.strip(E, 'curb', o, y.map((e) => e + 0.13), 0.3, 1); } } };
  lay('walk', wq, wy, WALKW, w0, w1); lay('road', rq, ry, ROADW, r0, r1);

  // ── 해탈교: 무지개 구멍 둘을 낸 돌다리. 바닥은 가운데가 살짝 높음
  const bridge = (a, b, ya, yb, w, rise, arches, lv, th) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), mt = yawM(a[0], 0, a[1], yaw), n = 28, top = (t) => ya + (yb - ya) * t + Math.sin(Math.PI * t) * rise, bot = (t) => { let y = top(t) - th; const z = t * L; for (const [cz, R] of arches) { const d = Math.abs(z - cz); if (d < R) return Math.min(y, lv + Math.sqrt(R * R - d * d) * Math.min(1, (top(cz / L) - th - lv) / R)); } return arches.length ? lv - 2 : y; };
    const T = []; for (let i = 0; i <= n; i++) T.push(i / n); for (const [cz, R] of arches) for (const e of [-R, -R * 0.96, -R * 0.8, -R * 0.5, 0, R * 0.5, R * 0.8, R * 0.96, R]) T.push((cz + e) / L); T.sort((p, q) => p - q);
    const quad4 = (mat, p) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((k) => p[k]), 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((k) => (Math.abs(p[0][0] - p[2][0]) > 1 ? [p[k][0] / 3, p[k][2] / 3] : [p[k][2] / 3, p[k][1] / 3])), 2)); q.computeVertexNormals(); B.put(mat, q, mt); };
    for (let i = 1; i < T.length; i++) { const t = T[i - 1], u = T[i]; if (u - t < 1e-5) continue; const z0 = t * L, z1 = u * L, h = w / 2, y0 = top(t), y1 = top(u), b0 = bot(t + 1e-5), b1 = bot(u - 1e-5); quad4('walk', [[-h, y0, z0], [-h, y1, z1], [h, y1, z1], [h, y0, z0]]); quad4('stone', [[h, b0, z0], [h, y0, z0], [h, y1, z1], [h, b1, z1]]); quad4('stone', [[-h, b1, z1], [-h, y1, z1], [-h, y0, z0], [-h, b0, z0]]); quad4('stone', [[-h, b0, z0], [h, b0, z0], [h, b1, z1], [-h, b1, z1]]); }
    // 돌난간
    const k = Math.max(4, Math.round(L / 2.1)); for (const s of [-1, 1]) for (let i = 0; i <= k; i++) { const t = i / k, z = t * L, x = s * (w / 2 - 0.18); B.put('curb', boxAt(0.3, 1.2, 0.3, x, top(t) + 0.6, z), mt); B.put('curb', new THREE.SphereGeometry(0.19, 8, 6).translate(x, top(t) + 1.32, z), mt); if (i < k) { const u = (i + 1) / k, dz = L / k, sl = Math.atan2(top(u) - top(t), dz); for (const [hh, tt] of [[0.92, 0.17], [0.42, 0.12]]) B.put('curb', new THREE.BoxGeometry(0.17, tt, dz).rotateX(-sl).translate(x, (top(t) + top(u)) / 2 + hh, z + dz / 2), mt); } }
    return { a, b, L };
  };
  const ba = wq[w0], bb = wq[w1], BL = Math.hypot(ba[0] - bb[0], ba[1] - bb[1]);
  bridge(ba, bb, wy[w0] + 0.06, wy[w1] + 0.06, WALKW, 0.75, [[BL * 0.3, 2.9], [BL * 0.68, 2.9]], LV - 0.5, 0.55);
  const ra = rq[r0], rb = rq[r1], RL = Math.hypot(ra[0] - rb[0], ra[1] - rb[1]); bridge(ra, rb, ry[r0] + 0.06, ry[r1] + 0.06, ROADW + 0.6, 0.2, [], WLV, 0.7);
  for (const t of [0.05, 0.36, 0.67, 0.96]) { const x = ra[0] + (rb[0] - ra[0]) * t, z = ra[1] + (rb[1] - ra[1]) * t, top = ry[r0] + (ry[r1] - ry[r0]) * t - 0.4; B.put('stone', boxAt(ROADW + 0.2, top - WLV + 2.6, 1.0, 0, (top + WLV - 2.6) / 2, 0), yawM(x, 0, z, Math.atan2(rb[0] - ra[0], rb[1] - ra[1]))); }

  // ── 맞배지붕 (앞뒤 두 면만 있는 지붕): 오목하게 흐르는 기와면, 서까래, 용마루, 옆의 풍판
  const gable = (m, W, D, y0, rise, lift) => {
    const nu = 14, nv = 8, pt = (s, i, j, dy) => { const u = (i / nu) * 2 - 1, q = j / nv; return [u * W / 2 * (1 + 0.03 * Math.abs(u) ** 3 * (1 - q)), y0 + rise * (0.62 * q + 0.38 * q * q) + lift * Math.abs(u) ** 3 * (1 - q * 0.75) + dy, s * D / 2 * (1 - q)]; };
    for (const s of [-1, 1]) for (const [mat, dy, k] of [['tile', 0, 1], ['raf', -0.32, -1]]) { const P = [], U = []; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], o = s * k > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; for (const e of o) { P.push(...pt(s, ...q[e], dy)); U.push((q[e][0] / nu) * W / 1.6, (q[e][1] / nv) * D / 3.2); } } const G1 = new THREE.BufferGeometry(); G1.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G1.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G1.computeVertexNormals(); G.put(mat, G1, m); }
    for (let i = 0; i < nu; i++) { for (const s of [-1, 1]) { const a = pt(s, i, 0, -0.16), b = pt(s, i + 1, 0, -0.16); G.put('ridge', new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.02, 0.34, 0.12).rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]), m); } const a = pt(1, i, nv, 0.3), b = pt(1, i + 1, nv, 0.3); G.put('ridge', new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.03, 0.75, 0.42).rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), m); }
    for (const e of [0, nu]) { const x = pt(1, e, 0, 0)[0], sh = []; for (const s of [-1, 1]) for (let j = 0; j < nv; j++) { const a = pt(s, e, j, 0.16), b = pt(s, e, j + 1, 0.16), dz = b[2] - a[2], dy = b[1] - a[1]; G.put('ridge', new THREE.BoxGeometry(0.34, 0.36, Math.hypot(dz, dy) + 0.04).rotateX(-Math.atan2(dy, dz)).translate(a[0] * 0.985, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), m); }
      for (let j = 0; j <= nv; j++) sh.push(pt(1, e, j, -0.3)); const w = 0.56, X = x * 0.9; for (let j = 1; j < nv; j++) { const a = sh[j], b = sh[j + 1]; if (a[2] > D * w / 2) continue; for (const s of [-1, 1]) { const q = new THREE.BufferGeometry(), y = y0 - 0.35, zz = [s * a[2], s * b[2]]; q.setAttribute('position', new THREE.Float32BufferAttribute([X, y, zz[0], X, y, zz[1], X, b[1], zz[1], X, y, zz[0], X, b[1], zz[1], X, a[1], zz[0], X, y, zz[1], X, y, zz[0], X, b[1], zz[1], X, b[1], zz[1], X, y, zz[0], X, a[1], zz[0]], 3)); q.computeVertexNormals(); G.put('wood', q, m); } }
      G.put('ridge', boxAt(0.7, 1.15, 0.5, pt(1, e, nv, 0)[0] * 0.985, pt(1, e, nv, 0.6)[1], 0), m); }
  };
  const col = (m, x, z, y0, y1, rad) => { G.put('red', new THREE.CylinderGeometry(rad * 0.92, rad, y1 - y0, 14).translate(x, (y0 + y1) / 2, z), m); };
  const band = (mat, w, h, d, x, y, z, m, uw = 4) => { const q = boxAt(w, h, d, x, y, z), u = q.attributes.uv, n = q.attributes.normal, long = Math.max(w, d) / uw; for (let i = 0; i < u.count; i++) if (Math.abs(n.getY(i)) < 0.5) u.setX(i, u.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? d / uw : w / uw)); G.put(mat, q, m); return long; };
  // 일주문: 한 줄로 선 기둥 넷이 지붕을 받치는 문. 벽도 문짝도 없어 길이 가운데 칸으로 그대로 지나감
  {
    const i = wq.findIndex(([, z]) => z < ILJU[1]), y = wy[i], m = yawM(ILJU[0], y, ILJU[1], 0.19), X = [-4.7, -2.45, 2.45, 4.7];
    G = { put: (k, q, t) => (/ridge|wood/.test(k) ? G0 : J).put(k, q, t) };
    for (const x of X) { G.put('stone', new THREE.CylinderGeometry(0.62, 0.8, 1.3, 8).translate(x, 0.35, 0), m); col(m, x, 0, 0.9, 5.0, 0.42); }
    for (const [w, x] of [[2.25, -3.57], [4.9, 0], [2.25, 3.57]]) { band('dan', w, 0.5, 0.36, x, 4.55, 0, m); }
    band('dan', 10.6, 0.34, 0.75, 0, 5.12, 0, m); for (const [k, d] of [[0, 1.5], [1, 2.4], [2, 3.3]]) band('brk', 10.4 + k * 0.5, 0.42, d, 0, 5.5 + k * 0.42, 0, m, 3.2); G.put('sign', boxAt(2.7, 0.72, 0.1, 0, 5.35, 1.3), m); gable(m, 13.4, 7.4, 6.75, 2.7, 0.55); G = G0;
  }
  // 천왕문: 가운데 칸은 뚫린 통로, 양옆 칸에 사천왕 둘씩
  {
    const i = wq.findIndex(([, z]) => z < CHEON[1]), y = wy[i], m = yawM(CHEON[0], y, CHEON[1], 0.17), X = [-6.1, -2.3, 2.3, 6.1], Zs = [-4.1, 0, 4.1];
    for (const s of [-1, 1]) { G.put('stone', boxAt(5.0, 1.6, 10.2, s * 4.85, -0.42, 0), m); for (const e of [-1, 1]) { for (let k = 0; k < 9; k++) G.put('red', boxAt(0.11, 3.0, 0.11, s * (2.75 + k * 0.38), 2.1, e * 4.1), m); G.put('red', boxAt(3.6, 0.18, 0.2, s * 4.2, 0.65, e * 4.1), m); G.put('red', boxAt(3.6, 0.18, 0.2, s * 4.2, 3.55, e * 4.1), m); G.put('green', new THREE.BoxGeometry(1.95, 3.5, 0.12).translate(0.98, 0, 0).rotateY(e * Math.PI / 2).translate(s * 2.0, 1.95, e * 4.1), m); }
      G.put('plaster', boxAt(0.22, 3.6, 8.1, s * 6.1, 2.1, 0), m); G.put('red', boxAt(0.3, 0.22, 8.2, s * 6.1, 1.6, 0), m); G.put('red', boxAt(0.12, 0.9, 7.9, s * 2.35, 0.85, 0), m); }
    for (const x of X) for (const z of Zs) if (z || Math.abs(x) > 3) { G.put('stone', new THREE.CylinderGeometry(0.42, 0.5, 0.3, 10).translate(x, 0.42, z), m); col(m, x, z, 0.4, 4.4, 0.27); }
    for (const e of [-1, 1]) { band('dan', 12.6, 0.42, 0.3, 0, 4.15, e * 4.1, m); band('brk', 12.8, 0.6, 0.55, 0, 4.7, e * 4.2, m, 3.4); band('dan', 0.3, 0.42, 8.4, e * 6.1, 4.15, 0, m); band('plaster', 0.2, 2.2, 6, e * 6.1, 5.4, 0, m); }
    for (const s of [-1, 1]) for (const e of [-1, 1]) { const q = m.clone().multiply(yawM(s * 4.6, 0.38, e * 2.05, -s * Math.PI / 2)), b = e * s > 0 ? 'blue' : 'green'; G.put('stone', boxAt(2.2, 0.5, 1.7, 0, 0.25, 0), q); G.put(b, new THREE.CylinderGeometry(0.55, 0.95, 1.5, 12).translate(0, 1.2, 0), q); G.put('gold', new THREE.CylinderGeometry(0.62, 0.56, 0.95, 12).translate(0, 2.2, 0), q); G.put('skin', new THREE.SphereGeometry(0.36, 14, 10).translate(0, 3.02, 0.04), q); G.put('gold', new THREE.CylinderGeometry(0.42, 0.34, 0.34, 8).translate(0, 3.34, 0), q); for (const k of [-1, 1]) { G.put(b, new THREE.CapsuleGeometry(0.17, 0.85, 3, 8).rotateZ(k * 0.7).translate(k * 0.82, 2.25, 0.12), q); } G.put('gold', boxAt(0.08, 2.4, 0.1, 1.05, 2.2, 0.35), q); }
    gable(m, 15.6, 12.4, 5.0, 3.5, 0.5);
  }
  pre.build({ M, mats, K, gable, setG: (q) => { G = q; } }); G = G0;
  // 길가 석등 모양 등
  for (let i = 4; i < wq.length - 6; i += 5) { if (i > w0 - 3 && i < w1 + 3) continue; const [x, z] = wq[i], s = ((i - 4) / 5) % 2 < 1 ? 1 : -1, n = wq[i + 1], L = Math.hypot(n[0] - x, n[1] - z), px = x - ((n[1] - z) / L) * s * 3.2, pz = z + ((n[0] - x) / L) * s * 3.2, y = gy(px, pz); if (Math.hypot(px - ILJU[0], pz - ILJU[1]) < 8 || Math.hypot(px - CHEON[0], pz - CHEON[1]) < 10) continue; E.put('stone', new THREE.CylinderGeometry(0.17, 0.24, 1.1, 8).translate(px, y + 0.5, pz)); E.put('lamp', boxAt(0.42, 0.45, 0.42, px, y + 1.28, pz)); E.put('stone', new THREE.ConeGeometry(0.5, 0.38, 6).translate(px, y + 1.7, pz)); }
  for (const o of overlays) o.flush();

  // ── 숲: 길·물·문을 비켜 심은 소나무와 참나무
  const o3 = new THREE.Object3D(), TT = getBotanicalTreeTemplates(), { heroMat } = getBotanicalMaterials(), sets = [[TT.urbanPine || TT.mountainOak, []], [TT.urbanZelkova, []]], taken = [];
  for (let t = 0; t < 5000 && taken.length < (SMALL ? 130 : 330); t++) {
    const x = RX0 + 3 + r() * (RX1 - RX0 - 6), z = RZ0 + 2 + r() * (RZ1 - RZ0 - 4), k = 0.72 + r() * 0.6; if (Math.min(polyD(x, z, POND), polyD(x, z, WPOND)) < 4 || lineAt(x, z, wq, wy)[0] < 6.5 || lineAt(x, z, rq, ry)[0] < 6 || segD(x, z, [47, 345], [24, 236])[0] < 11 || Math.hypot(x - ILJU[0], z - ILJU[1]) < 13 || Math.hypot(x - CHEON[0], z - CHEON[1]) < 15 || (x > 68 && z > 110 && z < 190) || (x > 40 && x < 95 && z > 225 && z < 345 && r() < 0.8) || taken.some((p) => Math.hypot(p[0] - x, p[1] - z) < 4.6)) continue;
    taken.push([x, z]); sets[r() < 0.62 ? 0 : 1][1].push([x, z, k]);
  }
  sets[0][1].push([15.2, 239, 0.5]); sets.forEach(([q, L], n) => { const m = new THREE.InstancedMesh(q, heroMat, L.length); m.name = `BulguksaWood_${n}`; m.userData.sharedTreeAsset = true; L.forEach(([x, z, k], i) => { o3.position.set(x, gy(x, z) - 0.15, z); o3.rotation.set((r() - 0.5) * 0.08, r() * 6.3, (r() - 0.5) * 0.08); o3.scale.setScalar(k); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); const u = 0.75 + r() * 0.4; m.setColorAt(i, c.setRGB(u * 0.92, u, u * 0.82)); }); m.castShadow = !SMALL; m.receiveShadow = true; m.computeBoundingSphere(); E.root.add(m); });
  // ── 참배객
  { const n = SMALL ? 24 : 60, m = new THREE.InstancedMesh(personGeo(), new THREE.MeshStandardMaterial({ name: 'BulguksaPeople', vertexColors: true, roughness: 0.85 }), n); m.name = 'BulguksaPeople'; m.userData.noCollision = true;
    for (let i = 0; i < n; i++) { const k = 1 + Math.floor(r() * (wq.length - 3)), [x, z] = wq[k], q = wq[k + 1], L = Math.hypot(q[0] - x, q[1] - z), d = (r() - 0.5) * 3, t = k > w0 && k < w1 ? Math.sin(Math.PI * (k - w0) / (w1 - w0)) * 0.75 : 0; o3.position.set(x - ((q[1] - z) / L) * d, wy[k] + 0.06 + t, z + ((q[0] - x) / L) * d); o3.rotation.set(0, Math.atan2(q[0] - x, q[1] - z) + (r() < 0.6 ? 0 : Math.PI), 0); o3.scale.setScalar(0.92 + r() * 0.14); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); m.setColorAt(i, c.set(CLOTHES[Math.floor(r() * CLOTHES.length)])); }
    m.castShadow = !SMALL; m.computeBoundingSphere(); E.root.add(m); }

  const GLOW = [['dan', 0.62], ['brk', 0.5], ['red', 0.3], ['green', 0.3], ['blue', 0.4], ['skin', 0.4], ['gold', 0.4], ['sign', 0.6], ['plaster', 0.32], ['raf', 0.3], ['tile', 0.07], ['curb', 0.2], ['walk', 0.16], ['stone', 0.12], ['door', 0.7], ['granite', 0.2], ['yardwalk', 0.1], ['rubble', 0.12], ['rock', 0.14]]; // 밤: 처마 밑과 다리를 은은하게 비춤
  for (const [k] of GLOW) { const m = mats[k]; m.emissive.copy(m.color).multiply(c.set('#ffd9a0')); m.emissiveMap = m.map; m.emissiveIntensity = 0; }
  overlays[0].setNight = (b) => { const u = ss(b, 0.25, 0.85); mats.lamp.emissiveIntensity = mats.lampp.emissiveIntensity = 2.2 * u; for (const [k, a] of GLOW) mats[k].emissiveIntensity = a * u; };
  return overlays.map((q) => ({ root: q.root, setNight: q.setNight || (() => {}), highlight: q.highlight }));
}
