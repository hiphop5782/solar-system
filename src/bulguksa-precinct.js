// 불국사 경내: 두 단 석축, 청운교·백운교, 연화교·칠보교, 회랑으로 둘러싼 대웅전·극락전 마당, 다보탑·석가탑, 무설전·비로전·관음전·나한전
//  · 자리와 크기는 지도의 건물 윤곽(© OpenStreetMap contributors) 그대로. 절의 축이 9.4° 틀어져 있어 (u 동, w 남) 좌표로 지음
import * as THREE from 'three';
import { boxAt, worldUV, canvasTex, rng, latticeTex, roofGeometry } from './gwanghwamun-gate.js?v=374';
import { gravelTex } from './gyeongbokgung.js?v=374';
import { SMALL, resample } from './jp-city-kit.js?v=374';
import { personGeo, CLOTHES } from './jp-city-life.js?v=374';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=374';

const A = THREE.MathUtils.degToRad(9.4), CA = Math.cos(A), SA = Math.sin(A);
export const toW = (u, w) => [u * CA + w * SA, -u * SA + w * CA];
const toL = (x, z) => [x * CA - z * SA, x * SA + z * CA];
const ss = THREE.MathUtils.smoothstep;

// 단 높이: 앞마당 → 아랫단 → 극락전 → 대웅전 → 비로전 → 관음전
const Y0 = 14.5, YL = 18.4, YG = 18.6, YB = 20, YD = 22, YU = 24.6, YV0 = 27, YV = 29;
// [이름, u0, u1, w0, w1, 높이]
const TER = [
  ['L', -27, 31.2, 9, 17.8, YL], ['G', -65.5, -26.6, -37.6, 10.4, YG], ['B', -50, -26.6, -58, -37.6, YB], ['D', -26.6, 31.2, -70.5, 9.6, YD],
  ['U', -53, -0.6, -102.5, -77.5, YU], ['V0', 9.3, 27, -86.5, -79.3, YV0], ['V', 8.5, 27, -107, -86.5, YV]
];
const FORE = [-60, 33, 12, 33];
const PATH = [[13, 68], [10.2, 52], [7.4, 36], [5.6, 28]];

const boxD = (u, w, [u0, u1, w0, w1]) => { const a = Math.max(u0 - u, u - u1), b = Math.max(w0 - w, w - w1); return a > 0 || b > 0 ? Math.hypot(Math.max(a, 0), Math.max(b, 0)) : Math.max(a, b); }; // 밖 +, 안 −

function rubbleTex() { // 크기가 제각각인 자연석 쌓기. 512px = 6m
  const r = rng(53);
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#4c463c'; g.fillRect(0, 0, w, h);
    for (let y = 0, k = 0; y < h; y += 64, k++) for (let x = -(k % 2) * 40; x < w;) {
      const bw = 50 + r() * 70, l = 135 + r() * 48, q = [];
      for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283, c = Math.cos(a), s = Math.sin(a), e = 0.86 + r() * 0.16; q.push([x + bw / 2 + Math.sign(c) * Math.abs(c) ** 0.6 * (bw / 2) * e, y + 32 + Math.sign(s) * Math.abs(s) ** 0.6 * 33 * e]); }
      for (const ox of [0, w]) { g.beginPath(); q.forEach(([a, b], i) => (i ? g.lineTo(a + ox, b) : g.moveTo(a + ox, b))); g.closePath(); g.fillStyle = `rgb(${l + 6},${l - 2},${l - 16})`; g.fill(); }
      for (let i = 0; i < 26; i++) { const d = r(); g.fillStyle = d > 0.5 ? 'rgba(255,250,235,0.10)' : 'rgba(40,36,28,0.13)'; g.fillRect(x + 8 + r() * (bw - 16), y + 8 + r() * 46, 2 + r() * 7, 2 + r() * 4); }
      x += bw;
    }
  });
}

export function createPrecinct(ctx) {
  const { model, cut, ter, bil, H, N, X0, ST } = ctx;
  const A0 = 71, A1 = 88, B0 = 66, B1 = 86, RX0 = X0 + A0 * ST, RX1 = X0 + A1 * ST, RZ0 = X0 + B0 * ST, RZ1 = X0 + B1 * ST;
  const inR = (x, z) => x > RX0 && x < RX1 && z > RZ0 && z < RZ1;
  // 예전에 평평하게 깎아 둔 터를 둘레 비탈에 맞춰 되돌린 뒤 새 단을 앉힘
  const F = H.slice(), hole = [];
  for (let b = B0 + 1; b < B1; b++) for (let a = A0 + 1; a < A1; a++) { const x = X0 + a * ST, z = X0 + b * ST; if (x > -76 && x < 44 && z > -100 && z < 32) hole.push(b * N + a); }
  for (let t = 0; t < 400; t++) for (const k of hole) F[k] = (F[k - 1] + F[k + 1] + F[k - N] + F[k + N]) / 4;
  const level = (u, w, skip) => {
    const [x, z] = toW(u, w); let y = bil(F, x, z);
    y += (Y0 - 0.12 - y) * (1 - ss(boxD(u, w, FORE), 0, 13));
    for (const t of TER) {
      if (t === skip) continue;
      const yl = t[5] - 0.25, d = boxD(u, w, t.slice(1));
      if (d > 0) y = Math.min(y, yl + Math.max(0, d - 1.5) * 0.4); // 산 쪽은 깎인 비탈
      else if (skip || d < -2.8) y = yl;
      else { // 석축 바로 안쪽 땅은 바깥 높이로 낮춰 벽 밖으로 비어져 나오지 않게 함 (위는 마당 판이 덮음)
        const e = [u - t[1], t[2] - u, w - t[3], t[4] - w], i = e.indexOf(Math.min(...e)), p = e[i] + 1.6;
        y = Math.min(yl, level(u + (i === 0 ? -p : i === 1 ? p : 0), w + (i === 2 ? -p : i === 3 ? p : 0), t));
      }
    }
    return y;
  };
  const gy = (x, z) => { const k = ss(Math.min(x - RX0, RX1 - x, z - RZ0, RZ1 - z), 0, 10); return k <= 0 ? bil(H, x, z) : bil(H, x, z) * (1 - k) + level(...toL(x, z)) * k; };

  cut(model, /Terrain/, (x, y, z) => inR(x, z) && y < 90);
  cut(model, /Halls/, (x, y, z) => (x > -80 || (x > -112 && z < -28 && z > -75)) && x < 54 && z > -124 && z < 69.6);
  cut(model, /Trails|Roads/, (x, y, z) => x > -72 && x < 52 && z > -112 && z < 69.6);

  return { inR, gy, build: (kit) => build({ ...ctx, ...kit, gy, RX0, RX1, RZ0, RZ1, A0, A1, B0, B1 }) };
}

function build({ model, ter, bil, COL, ST, M, mats, K, setG, gable, gy, RX0, RX1, RZ0, RZ1, A0, A1, B0, B1 }) {
  // ── 땅
  const v = new THREE.Color(), t3 = new THREE.Color('#7d6f52'), t4 = new THREE.Color('#39482a'), t5 = new THREE.Color('#a8946c'), SEG = SMALL ? 5 : 8, nx = (A1 - A0) * SEG, nz = (B1 - B0) * SEG, s = ST / SEG, P = [], C = [], I = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = RX0 + i * s, z = RZ0 + j * s, y = gy(x, z), k = j * (nx + 1) + i, [u, w] = toL(x, z); P.push(x, y, z);
    v.setRGB(bil(COL, x, z, 3, 0), bil(COL, x, z, 3, 1), bil(COL, x, z, 3, 2));
    for (const [R, a, q] of [[120, 0.85, [0.24, 0.2, 0.14]], [620, 0.55, [0.05, 0.102, 0.04]]]) { const f = Math.max(0, Math.min(1, (1 - Math.hypot(x, z) / R) * 2.2)) * a; v.setRGB(v.r + (q[0] - v.r) * f, v.g + (q[1] - v.g) * f, v.b + (q[2] - v.b) * f); }
    const e = ss(Math.min(x - RX0, RX1 - x, z - RZ0, RZ1 - z), 0, 20), f0 = boxD(u, w, FORE), d = Math.min(f0, ...TER.map((t) => boxD(u, w, t.slice(1))));
    v.lerp(t4, e * ss(d, 1, 9) * (0.75 + 0.2 * Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2))); v.lerp(t3, e * (1 - ss(d, 0, 5)) * 0.8); v.lerp(t5, 1 - ss(f0 + Math.sin(x * 0.7) * 0.5 + Math.sin(z * 1.1 + x * 0.3) * 0.6, -1, 2.2)); C.push(v.r, v.g, v.b);
    if (i < nx && j < nz) I.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  const gm = new THREE.Mesh(g, ter.material); gm.name = 'BulguksaPrecinct_Terrain'; gm.receiveShadow = true; model.add(gm);

  // ── 재료 (나머지는 진입로와 같이 씀)
  const rub = rubbleTex(), lat = latticeTex(), sand = gravelTex(); for (const t of [rub, lat, sand]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  Object.assign(mats, { yardwalk: M('Yard', '#e2d3b4', 0.97, { map: sand }), rubble: M('Rubble', '#c4bdae', 0.95, { map: rub }), door: M('Door', '#e6dccb', 0.85, { map: lat }), granite: M('Granite', '#968f81', 0.92), dark: M('Shade', '#26221d', 1), lampp: M('CourtLamp', '#fff2d6', 0.6, { emissive: '#ffcf8a', emissiveIntensity: 0 }) });
  for (const k of ['yardwalk', 'rubble', 'door', 'granite', 'dark', 'lampp']) mats[k].userData.curtainWall = true;
  const S = K.scope('BulguksaCourt', false), HL = K.scope('BulguksaMain', true), r = rng(77); // 강조 빛: 자하문·돌계단·두 탑·대웅전·극락전
  const R0 = new THREE.Matrix4().makeRotationY(A), at = (u, y, w, yaw = 0) => R0.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(u, y, w));
  const box = (Q, mat, m, w, h, d, x, y, z, uv = 0) => { const q = boxAt(w, h, d, x, y, z); if (uv) worldUV(q, uv, uv); Q.put(mat, q, m); };
  const band = (Q, mat, m, w, h, d, x, y, z, uw) => { const q = boxAt(w, h, d, x, y, z), a = q.attributes.uv, n = q.attributes.normal; for (let i = 0; i < a.count; i++) if (Math.abs(n.getY(i)) < 0.5) a.setX(i, a.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? d : w) / uw); Q.put(mat, q, m); };

  // 강조 빛 전용 겉껍질: 화면엔 안 그리고 빛만 이 윤곽을 따라감 (얇은 지붕판에 바로 붙이면 판 전체가 노랗게 뜸)
  mats.outline = M('Outline', '#ffffff', 1, { visible: false }); mats.outline.userData.curtainWall = true;
  const loft = (m, rings) => { // [폭, 깊이, 높이, 앞뒤 옮김] 네모를 아래부터 이어 닫은 덩어리
    const p = rings.flatMap(([w, d, y, o = 0]) => [[-w / 2, y, d / 2 + o], [w / 2, y, d / 2 + o], [w / 2, y, -d / 2 + o], [-w / 2, y, -d / 2 + o]].flat()), ix = [0, 2, 1, 0, 3, 2], e = (rings.length - 1) * 4;
    for (let k = 0; k < e; k += 4) for (let i = 0; i < 4; i++) { const a = k + i, b = k + ((i + 1) % 4); ix.push(a, b, b + 4, a, b + 4, a + 4); } ix.push(e, e + 1, e + 2, e, e + 2, e + 3);
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(ix); q.computeVertexNormals(); HL.put('outline', q, m);
  };

  HL.root.userData.hlSize = 16;

  // ── 마당 판: 단마다 석축 끝까지 덮음
  for (const t of TER) { const [, u0, u1, w0, w1, y] = t; box(S, 'yardwalk', at((u0 + u1) / 2, y - 0.15, (w0 + w1) / 2), u1 - u0, 0.3, w1 - w0, 0, 0, 0, 5); }
  { const p = resample(PATH, 2.5); K.strip(S, 'walk', p, p.map(([x, z]) => Math.max(gy(x, z), gy(x - 2, z), gy(x + 2, z)) + 0.12), 4.4, 3); }

  // ── 석축. a→b 로 갈 때 오른쪽이 바깥
  const wallM = (u0, w0, u1, w1) => at(u0, 0, w0, Math.atan2(-(w1 - w0), u1 - u0)); // 벽을 따라 x, 바깥이 +z
  const rubble = (a, y0, y1) => { const L = Math.hypot(a[2] - a[0], a[3] - a[1]), m = wallM(...a); box(S, 'rubble', m, L, y1 - y0, 0.7, L / 2, (y0 + y1) / 2, -0.35, 6); box(S, 'granite', m, L + 0.1, 0.32, 0.95, L / 2, y1 - 0.02, -0.38); };
  const boulders = (a, y0, y1) => { // 아랫단: 생긴 그대로 맞물린 큰 돌
    const L = Math.hypot(a[2] - a[0], a[3] - a[1]), m = wallM(...a); box(S, 'rubble', m, L, y1 - y0, 0.7, L / 2, (y0 + y1) / 2, -0.4, 6);
    for (let y = y0 + 0.4, k = 0; y < y1 - 0.2; y += 0.85, k++) for (let x = (k % 2) * 0.7; x < L;) { const w = 1.1 + r() * 1.3; if (x + w / 2 < L) { const q = new THREE.IcosahedronGeometry(0.5, 1); { const p = q.attributes.position, f = r() * 9; for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), e = 1 + 0.17 * Math.sin(X * 9 + f) * Math.cos(Y * 11 + f * 2) + 0.08 * Math.sin(Z * 13 + f); p.setXYZ(i, Math.sign(X) * Math.min(0.42, Math.abs(X) * e), Math.sign(Y) * Math.min(0.4, Math.abs(Y) * e), Z * e); } q.computeVertexNormals(); } q.scale(w * 1.24, 1.2 + r() * 0.2, 0.8); q.rotateZ((r() - 0.5) * 0.3); q.translate(x + w / 2, y + (r() - 0.5) * 0.12, -0.12); S.put(r() < 0.3 ? 'rock' : 'granite', q, m); } x += w; }
  };
  const frame = (a, y0, y1, tiers) => { // 돌기둥과 돌띠로 짠 틀에 자연석을 채운 윗단
    const L = Math.hypot(a[2] - a[0], a[3] - a[1]), m = wallM(...a), n = Math.max(1, Math.round(L / 2.9)), h = (y1 - y0) / tiers; box(S, 'rubble', m, L, y1 - y0, 0.6, L / 2, (y0 + y1) / 2, -0.32, 4);
    for (let i = 0; i <= n; i++) { const x = 0.22 + (i / n) * (L - 0.44); box(S, 'granite', m, 0.42, y1 - y0, 0.62, x, (y0 + y1) / 2, -0.14); for (let k = 1; k <= tiers; k++) { box(S, 'granite', m, 0.86, 0.3, 0.74, x, y0 + k * h - 0.42, -0.08); box(S, 'granite', m, 0.34, 0.34, 1.1, x, y0 + k * h - 0.14, 0.02); } }
    for (let k = 0; k <= tiers; k++) box(S, 'granite', m, L, 0.3, 0.72, L / 2, y0 + k * h - (k ? 0.12 : -0.15), -0.12);
  };
  const rail = (a, y) => { const L = Math.hypot(a[2] - a[0], a[3] - a[1]), m = wallM(...a), n = Math.max(1, Math.round(L / 2.3)); for (let i = 0; i <= n; i++) { box(S, 'granite', m, 0.26, 1.15, 0.26, (i / n) * L, y + 0.57, -0.4); S.put('granite', new THREE.SphereGeometry(0.17, 7, 5).translate((i / n) * L, y + 1.24, -0.4), m); } for (const [h, t] of [[0.95, 0.2], [0.5, 0.14]]) S.put('granite', new THREE.CylinderGeometry(t / 1.7, t / 1.7, L, 6).rotateZ(Math.PI / 2).translate(L / 2, y + h, -0.4), m); };
  for (const [a, b] of [[-27, -0.9], [4.3, 31.2]]) { boulders([a, 17.8, b, 17.8], 13.9, 16.5); frame([a, 17.8, b, 17.8], 16.5, YL, 1); rail([a, 17.8, b, 17.8], YL); frame([a, 9.6, b, 9.6], YL, YD, 2); }
  boulders([-27, 9.6, -27, 17.8], 13.9, 16.5); frame([-27, 9.6, -27, 17.8], 16.5, YL, 1); rubble([31.2, 17.8, 31.2, -10], 13.9, YD); rubble([-26.6, -70.5, -26.6, 9.6], 18, YD);
  frame([-65.5, 10.4, -46.8, 10.4], 14, YG, 2); frame([-42.6, 10.4, -27, 10.4], 14, YG, 2); rubble([-65.5, -37.6, -65.5, 10.4], 14, YG); rubble([-50, -58, -50, -37.6], 17, YB);
  rubble([-53, -77.5, -20, -77.5], 19, YU); rubble([-14, -77.5, -0.6, -77.5], 21, YU); rubble([-53, -102.5, -53, -77.5], 17, YU); rubble([9.3, -79.3, 15.6, -79.3], 21.5, YV0); rubble([21, -79.3, 27, -79.3], 21.5, YV0); rubble([8.5, -86.5, 15.4, -86.5], 26, YV); rubble([19.6, -86.5, 27, -86.5], 26, YV); rubble([8.5, -107, 8.5, -86.5], 23, YV); rubble([9.3, -86.5, 9.3, -84.8], 23, YV0); rubble([-0.6, -77.5, -0.6, -81.2], 22, YU);

  // ── 돌계단: 아래 끝 (u,w) 에서 yaw 0 이면 북쪽으로 오름
  const stairs = (glow, u, w, y0, y1, len, n, wd, { yaw = 0, rails = true, arch = 0, split = false } = {}) => {
    const m = at(u, 0, w, yaw), sh = new THREE.Shape(), h = (y1 - y0) / n, d = len / n; sh.moveTo(0, y0 - 0.8); for (let i = 0; i < n; i++) { sh.lineTo(i * d, y0 + (i + 1) * h); sh.lineTo((i + 1) * d, y0 + (i + 1) * h); } sh.lineTo(len, y0 - 0.8);
    const q = new THREE.ExtrudeGeometry(sh, { depth: wd, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-wd / 2, 0, 0); worldUV(q, 4, 4); S.put('stone', q, m); if (glow) loft(m, [[wd, len, y0, -len / 2], [wd + 0.3, len, y0 + 0.4, -len / 2], [wd + 0.3, 0.5, y1 + 0.3, -len + 0.25]]);
    const sl = Math.atan2(y1 - y0, len), LL = Math.hypot(y1 - y0, len), slab = (x, w1, h1, up) => S.put('granite', new THREE.BoxGeometry(w1, h1, LL).rotateX(sl).translate(x, (y0 + y1) / 2 + up, -len / 2), m);
    for (const e of [-1, 1]) slab(e * (wd / 2 - 0.02), 0.46, 0.42, 0.18); if (split) slab(0, 0.42, 0.3, 0.17);
    if (rails) for (const e of [-1, 1]) { const x = e * (wd / 2 - 0.02), k = Math.max(2, Math.round(len / 2)); for (let i = 0; i <= k; i++) { const t = i / k, y = y0 + (y1 - y0) * t; S.put('granite', boxAt(0.27, 1.25, 0.27, x, y + 0.75, -t * len), m); S.put('granite', new THREE.SphereGeometry(0.18, 7, 5).translate(x, y + 1.46, -t * len), m); } for (const [hh, tt] of [[1.12, 0.2], [0.7, 0.13]]) S.put('granite', new THREE.BoxGeometry(tt, tt, LL).rotateX(sl).translate(x, (y0 + y1) / 2 + hh, -len / 2), m); }
    if (arch) for (const e of [-1, 1]) { const [cz, R] = arch, x = e * (wd / 2 + 0.03); S.put('dark', new THREE.CylinderGeometry(R, R, 0.05, 18, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(0).rotateY(Math.PI / 2).translate(x, y0, -cz), m); for (let i = 0; i < 9; i++) { const a = ((i + 0.5) / 9) * Math.PI; S.put('granite', new THREE.BoxGeometry(0.16, 0.46, (R + 0.24) * Math.PI / 9 - 0.04).rotateX(a - Math.PI / 2).translate(x, y0 + Math.sin(a) * (R + 0.22), -cz + Math.cos(a) * (R + 0.22)), m); } }
  };
  stairs(true, 1.7, 27.3, Y0, YL, 9.1, 18, 5.15, { split: true, arch: [7.2, 1.5] }); stairs(true, 1.7, 18.2, YL, YD, 6.8, 16, 5.1, { split: true, arch: [5.0, 1.35] }); box(S, 'stone', at(1.7, YD - 0.6, 10.5), 5.1, 1.2, 2, 0, 0, 0, 4);
  stairs(true, -44.7, 19.8, Y0, 16.7, 5.2, 10, 4.2, { split: true }); stairs(true, -44.7, 14.6, 16.7, YG, 3.8, 8, 4.2, { split: true, arch: [2.4, 0.85] });
  stairs(false, -31.6, -44, YB, YD, 5.1, 12, 3, { yaw: -Math.PI / 2, rails: false }); stairs(false, -17, -72, YD, YU, 5.8, 14, 5, { rails: false }); stairs(false, 18.3, -71.3, YD, YV0, 8, 22, 4.6, { rails: false }); stairs(false, 17.5, -83.5, YV0, YV, 3.2, 9, 4, { rails: false }); stairs(false, -0.6, -83.1, YU, YV0, 9.9, 16, 3, { yaw: -Math.PI / 2, rails: false });

  // ── 전각. W×D 는 지붕 끝에서 끝까지
  const tri = (m, x, d, y0, h) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([x, y0, d, x, y0, -d, x, y0 + h, 0, x, y0, -d, x, y0, d, x, y0 + h, 0], 3)); q.computeVertexNormals(); S.put('wood', q, m); }; // 합각 막음
  const roofs = { // 팔작·맞배·사모
    hip(m, W, D, y, rise, lift) { const k = D * 0.25, h = k * 0.6, Wi = W - 2 * k, Di = D - 2 * k, R = roofGeometry({ We: W, De: D, Wi, Di, yOut: y, yIn: y + h, lift, push: 0.03, pow: 1.3, thick: 0.4, segA: 16, segS: 5, tile: 1.6 }); S.put('tile', R.top, m); S.put('raf', R.under, m); S.put('ridge', R.fascia, m); S.put('ridge', R.hips, m); setG(S); gable(m, Wi + 0.8, Di + 0.5, y + h - 0.05, rise - h, 0.18); for (const e of [-1, 1]) tri(m, e * (Wi / 2 - 0.1), Di / 2 + 0.1, y + h - 0.35, (rise - h) * 0.93); },
    gab(m, W, D, y, rise, lift) { setG(S); gable(m, W, D, y, rise, lift); for (const e of [-1, 1]) tri(m, e * (W / 2 - 1.9), D / 2 - 1.2, y, rise * 0.8); },
    sq(m, W, D, y, rise, lift) { const R = roofGeometry({ We: W, De: D, Wi: 0.7, Di: 0.7, yOut: y, yIn: y + rise, lift, push: 0.03, pow: 1.35, thick: 0.4, segA: 16, segS: 8, tile: 1.6 }); S.put('tile', R.top, m); S.put('raf', R.under, m); S.put('ridge', R.fascia, m); S.put('ridge', R.hips, m); for (const [a, b, c, d] of [[0.7, 0.8, 0.5, 0.2], [0.35, 0.6, 0.7, 0.8], [0.05, 0.4, 0.8, 1.5]]) S.put('granite', new THREE.CylinderGeometry(a, b, c, 10).translate(0, y + rise + d, 0), m); }
  };
  const cols = (W, n, mid) => { const u = W / (n - 1 + mid), o = [-W / 2]; for (let i = 0; i < n; i++) o.push(o[i] + u * (i === (n - 1) / 2 ? mid : 1)); return o; };
  const hall = (u, w, y, W, D, nX, nZ, { glow = false, base = 1, h = 3.8, roof = 'hip', rise = 4, lift = 0.8, yaw = 0, mid = 1.35, doors = 'f', gate = false, open = false, step = true, eave = 1.9 } = {}) => {
    const m = at(u, y, w, yaw), bw = W - eave * 2, bd = D - eave * 2, X = cols(bw, nX, mid), Z = cols(bd, nZ, 1), c = base + h, rad = Math.min(0.32, 0.17 + h * 0.03);
    if (base > 0) { box(S, 'stone', m, bw + 2, base + 0.4, bd + 2, 0, base / 2 - 0.2, 0, 5); box(S, 'granite', m, bw + 2.3, 0.2, bd + 2.3, 0, base - 0.08, 0); }
    if (step && base > 0.5) for (const e of doors === 'fb' ? [1, -1] : [1]) for (let k = 0, n = Math.round(base / 0.25); k < n; k++) box(S, 'granite', m, 3.4, base * (1 - k / n), 0.36, 0, (base * (1 - k / n)) / 2, e * (bd / 2 + 1.15 + k * 0.34));
    for (const x of X) for (const z of Z) if (Math.abs(Math.abs(x) - bw / 2) < 0.01 || Math.abs(Math.abs(z) - bd / 2) < 0.01) { S.put('red', new THREE.CylinderGeometry(rad * 0.93, rad, h, 9).translate(x, base + h / 2, z), m); S.put('granite', new THREE.CylinderGeometry(rad * 1.5, rad * 1.8, 0.22, 8).translate(x, base + 0.08, z), m); }
    const fill = (a, b, fix, along, kind) => { // 기둥 사이 한 칸
      const L = b - a - rad * 1.6, c0 = (a + b) / 2, P4 = (mat, len, hh, th, yy) => (along ? box(S, mat, m, len, hh, th, c0, yy, fix) : box(S, mat, m, th, hh, len, fix, yy, c0));
      if (kind === 'door') { const n = Math.max(2, Math.round(L / 1.05)), q = along ? boxAt(L, h - 0.75, 0.12, c0, base + (h - 0.75) / 2, fix) : boxAt(0.12, h - 0.75, L, fix, base + (h - 0.75) / 2, c0), e = q.attributes.uv; for (let i = 0; i < e.count; i++) e.setX(i, e.getX(i) * n); S.put('door', q, m); }
      else { P4('plaster', L, h - 0.75, 0.14, base + (h - 0.75) / 2); P4('red', L, 0.2, 0.24, base + h * 0.36); P4('red', L, 0.2, 0.24, base + 0.12); }
      P4('red', L, 0.24, 0.26, base + h - 0.66);
    };
    if (!open) { for (let i = 0; i < nX; i++) for (const e of [1, -1]) { if (gate && i === (nX - 1) / 2) continue; fill(X[i], X[i + 1], e * bd / 2, true, gate || e > 0 || doors !== 'f' ? 'door' : 'wall'); } for (let i = 0; i < nZ; i++) for (const e of [1, -1]) fill(Z[i], Z[i + 1], e * bw / 2, false, doors === 'all' ? 'door' : 'wall'); }
    else for (const e of [1, -1]) { for (const [hh, t] of [[0.95, 0.14], [0.35, 0.1]]) { box(S, 'red', m, bw, t, 0.12, 0, base + hh, e * bd / 2); box(S, 'red', m, 0.12, t, bd, e * bw / 2, base + hh, 0); } }
    for (const e of [1, -1]) { band(S, 'dan', m, bw + 0.7, 0.5, 0.36, 0, c - 0.24, e * bd / 2, 4); band(S, 'dan', m, 0.36, 0.5, bd + 0.7, e * bw / 2, c - 0.24, 0, 4); }
    const bh = Math.min(0.9, eave * 0.42); for (const [k, o] of [[0, 0.7], [1, 1.6]]) band(S, 'brk', m, bw + o, bh / 2 + 0.02, bd + o, 0, c + bh * (0.25 + k * 0.5), 0, 3.2);
    roofs[roof](m, W, D, c + bh - 0.12, rise, lift);
    if (glow) { const y = c + bh - 0.12, k = roof === 'hip' ? 0.5 : 0, o = 0.985; loft(m, [[bw + 1.5, bd + 1.5, 0], [bw + 0.4, bd + 0.4, base + 0.1], [bw + 0.4, bd + 0.4, c], [W * o, D * o, y - 0.35], [W * o, D * o, y - 0.05], ...(k ? [[W - D * k, D * (1 - k), y + D * 0.15 - 0.1]] : []), [W - D * k, 0.6, y + rise + 0.3]]); }
  };
  // 회랑: 마당 쪽은 기둥만, 바깥쪽은 살창 벽. 중심선 a→b, 오른쪽이 바깥
  const cloister = (u0, w0, u1, w1, W, y) => {
    const L = Math.hypot(u1 - u0, w1 - w0), m = at((u0 + u1) / 2, y, (w0 + w1) / 2, Math.atan2(-(w1 - w0), u1 - u0)), n = Math.max(1, Math.round(L / 3.1)), d = W / 2 - 1.15, h = 2.75, b = 0.45;
    box(S, 'stone', m, L, b + 0.3, d * 2 + 1.1, 0, b / 2 - 0.15, 0, 5);
    for (let i = 0; i <= n; i++) for (const e of [-1, 1]) { const x = (i / n - 0.5) * (L - 0.5); S.put('red', new THREE.CylinderGeometry(0.17, 0.19, h, 7).translate(x, b + h / 2, e * d), m); }
    box(S, 'plaster', m, L, h, 0.14, 0, b + h / 2, d); box(S, 'red', m, L, 0.18, 0.26, 0, b + 0.85, d); box(S, 'red', m, L, 0.18, 0.26, 0, b + 2.15, d);
    for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * L; box(S, 'dark', m, 1.7, 1.12, 0.2, x, b + 1.5, d); for (let k = 0; k < 8; k++) box(S, 'green', m, 0.09, 1.12, 0.26, x - 0.77 + k * 0.22, b + 1.5, d); }
    for (const e of [-1, 1]) band(S, 'dan', m, L, 0.34, 0.28, 0, b + h - 0.1, e * d, 4); setG(S); gable(m, L + 0.6, W, b + h + 0.28, W * 0.27, 0.06);
  };

  // 대웅전 영역
  hall(1.4, -28.2, YD, 21.6, 19.1, 5, 5, { glow: true, base: 1.5, h: 5, rise: 7.2, lift: 1.2, mid: 2, eave: 2.7, doors: 'fb' });
  hall(1.8, 4.6, YD, 14.6, 11.2, 3, 2, { glow: true, base: 0.35, h: 4.1, rise: 4.8, lift: 1, eave: 2.4, gate: true, step: false });
  hall(1.1, -59.6, YD, 32.3, 17.2, 8, 4, { base: 1.2, h: 4.2, roof: 'gab', rise: 5.6, lift: 0.5, mid: 1, eave: 2 });
  hall(-22.5, 5.6, YD, 7.6, 11, 1, 2, { base: 0.1, h: 4.3, rise: 4.2, lift: 0.9, open: true, step: false, eave: 1.6 }); // 범영루
  hall(26.4, 3.6, YD, 9.1, 12.4, 1, 2, { base: 0.1, h: 3.9, rise: 4.2, lift: 0.8, open: true, step: false, eave: 1.6 }); // 좌경루
  for (const [u, k] of [[-25, 1], [-20, 1], [23.2, 0.8], [29.2, 0.8]]) { const m = at(u, YL, 9.6); for (let i = 0; i < 7; i++) { const f = i < 3 ? 1.9 - i * 0.42 : i === 3 ? 0.75 : 0.75 + (i - 3) * 0.36; box(S, 'granite', m, f * k, 0.5, f * k, 0, 0.27 + i * 0.52, 0.55); } } // 수미산 모양 돌기둥
  cloister(26.2, -4.4, 26.2, -61.7, 7, YD); cloister(29.7, -57.6, 17.2, -57.6, 7.4, YD); cloister(-22.4, -63.1, -22.4, 0.6, 7.1, YD); // 동·서
  cloister(-19, 5.2, -5.5, 5.2, 6.9, YD); cloister(9.1, 5.6, 21.9, 5.6, 7.1, YD); // 남
  cloister(-18.8, -27, -9.4, -27, 6.5, YD); cloister(12.2, -26.4, 22.6, -26.4, 6.5, YD); // 대웅전 익랑
  // 극락전 영역
  hall(-44.8, -15.8, YG, 15.6, 15.4, 3, 3, { glow: true, base: 1.2, h: 4.2, rise: 5.6, lift: 1, eave: 2.4 });
  hall(-44.75, 5.4, YG, 10.9, 9.8, 3, 2, { glow: true, base: 0.35, h: 3.6, roof: 'gab', rise: 3.6, lift: 0.5, eave: 2, gate: true, step: false });
  cloister(-61.9, -36.6, -61.9, 10.2, 6.1, YG); cloister(-26.8, -33.1, -64.9, -33.1, 7.2, YG); cloister(-59, 5.6, -50.2, 5.6, 7.6, YG); cloister(-39.3, 5.4, -26.8, 5.4, 6.9, YG);
  // 뒤쪽 높은 터
  hall(-13.3, -93.3, YU, 18.5, 14.2, 5, 3, { base: 1.1, h: 4, rise: 5.2, lift: 0.9, eave: 2.3 }); hall(-42.4, -89.2, YU, 18.3, 9.9, 5, 2, { base: 0.9, h: 3.5, roof: 'gab', rise: 3.6, lift: 0.4, mid: 1.1 }); hall(17.5, -96.5, YV, 13.4, 13.4, 3, 3, { base: 1.1, h: 3.9, roof: 'sq', rise: 5.4, lift: 0.8, eave: 2.3, doors: 'all' });
  for (const [u, w, W, D, yaw] of [[-70.4, -58, 21.4, 9, 0], [-75.5, -48.5, 16.5, 8.6, Math.PI / 2]]) { const [x, z] = toW(u, w), y = Math.max(...[-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => gy(x + a * 6, z + b * 5)))); hall(u, w, y, W, D, 4, 2, { base: 0.5, h: 3.2, rise: 3.4, lift: 0.5, mid: 1, yaw }); } // 종무소
  // 법화전 터: 주춧돌만 남은 자리
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) box(S, 'granite', at(-45.6 + i * 3.2, YB, -55 + j * 3.1, r()), 0.95, 0.5, 0.95, 0, 0.12, 0);

  // ── 석가탑(삼층석탑): 장식 없이 비례로 선 탑. 위 꼭대기까지 10.75m
  const sq = (Q, m, w0, w1, h, y) => { const q = new THREE.CylinderGeometry(w1 / Math.SQRT2, w0 / Math.SQRT2, h, 4, 1).toNonIndexed(); q.rotateY(Math.PI / 4); q.computeVertexNormals(); q.translate(0, y + h / 2, 0); Q.put('granite', q, m); };
  const eaves = (Q, m, w, y, up) => { for (let k = 0; k < 4; k++) sq(Q, m, w * (0.7 + k * 0.045), w * (0.7 + k * 0.045), 0.08, y + k * 0.08); sq(Q, m, w, w, 0.16, y + 0.32); sq(Q, m, w * 0.97, up, 0.42, y + 0.48); return y + 0.9; };
  {
    const m = at(-10, YD, -8.85), pil = (w, y, h, t) => { for (const a of [-1, 1]) for (const b of [-1, 1]) box(S, 'granite', m, t, h, t, a * (w / 2 - t / 2 + 0.03), y + h / 2, b * (w / 2 - t / 2 + 0.03)); };
    box(S, 'granite', m, 6.6, 0.24, 6.6, 0, 0.06, 0); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; S.put('granite', new THREE.CylinderGeometry(0.42, 0.55, 0.2, 10).translate(Math.cos(a) * 3.9, 0.12, Math.sin(a) * 3.9), m); }
    sq(HL, m, 4.4, 4.4, 0.35, 0.15); sq(HL, m, 3.9, 3.9, 0.65, 0.5); sq(HL, m, 4.2, 4.0, 0.2, 1.15); sq(HL, m, 3.0, 3.0, 1.4, 1.35); pil(3.0, 1.35, 1.4, 0.32); sq(HL, m, 3.6, 3.45, 0.22, 2.75); let y = 2.97;
    for (const [w, h, e] of [[2.1, 1.75, 3.3], [1.75, 0.72, 2.85], [1.45, 0.66, 2.4]]) { sq(HL, m, w, w * 0.98, h, y); pil(w, y, h, 0.24); y = eaves(HL, m, e, y + h, w * 0.86); }
    sq(HL, m, 0.8, 0.85, 0.36, y); y += 0.36; for (const [a, b, h] of [[0.34, 0.4, 0.22], [0.16, 0.16, 0.2], [0.42, 0.3, 0.16], [0.13, 0.13, 0.2], [0.36, 0.36, 0.12], [0.1, 0.1, 0.16], [0.3, 0.3, 0.12], [0.08, 0.08, 0.3], [0.22, 0.16, 0.2], [0.02, 0.13, 0.35]]) { S.put('granite', new THREE.CylinderGeometry(a, b, h, 10).translate(0, y + h / 2, 0), m); y += h; }
  }
  // ── 다보탑: 네 방향 돌계단 → 네모 기둥과 두공 → 네모 지붕돌 → 난간 두른 팔각 몸 → 연꽃 받침 → 팔각 지붕. 10.29m
  {
    const m = at(12.5, YD, -8.8), oct = (Q, a, b, h, y) => Q.put('granite', new THREE.CylinderGeometry(a, b, h, 8).toNonIndexed().rotateY(Math.PI / 8).translate(0, y + h / 2, 0), m), fence = (w, y, h) => { for (let s4 = 0; s4 < 4; s4++) { const q = m.clone().multiply(new THREE.Matrix4().makeRotationY(s4 * Math.PI / 2)); box(S, 'granite', q, w, 0.11, 0.12, 0, y + h, w / 2); for (let i = 0; i <= 5; i++) box(S, 'granite', q, 0.13, h, 0.13, (i / 5 - 0.5) * w, y + h / 2, w / 2); } };
    box(S, 'granite', m, 7.4, 0.2, 7.4, 0, 0.05, 0); sq(HL, m, 4.5, 4.5, 1.5, 0.1); sq(HL, m, 4.9, 4.8, 0.24, 1.6);
    for (let s4 = 0; s4 < 4; s4++) { const q = m.clone().multiply(new THREE.Matrix4().makeRotationY(s4 * Math.PI / 2)); for (let i = 0; i < 8; i++) box(HL, 'granite', q, 1.7, 1.75 - i * 0.21, 0.24, 0, (1.75 - i * 0.21) / 2, 2.4 + i * 0.22); for (const e of [-1, 1]) { S.put('granite', new THREE.BoxGeometry(0.24, 0.3, 2.5).rotateX(0.76).translate(e * 0.95, 1.0, 3.25), q); box(S, 'granite', q, 0.26, 1.3, 0.26, e * 0.95, 0.65, 4.2); } }
    for (const a of [-1, 1]) for (const b of [-1, 1]) { box(HL, 'granite', m, 0.52, 1.9, 0.52, a * 1.45, 2.79, b * 1.45); box(S, 'granite', m, 1.3, 0.2, 0.5, a * 1.45, 3.6, b * 1.45); box(S, 'granite', m, 0.5, 0.2, 1.3, a * 1.45, 3.6, b * 1.45); } box(S, 'granite', m, 0.8, 1.9, 0.8, 0, 2.79, 0); S.put('granite', new THREE.CapsuleGeometry(0.17, 0.3, 3, 8).rotateX(-0.5).translate(0, 2.15, 2.1), m); // 하나 남은 돌사자
    sq(HL, m, 3.9, 4.2, 0.22, 3.74); sq(HL, m, 4.7, 4.6, 0.2, 3.96); sq(HL, m, 4.5, 3.1, 0.24, 4.16); fence(2.9, 4.4, 0.62); oct(HL, 1.02, 1.02, 0.85, 4.4); oct(HL, 1.5, 1.35, 0.14, 5.25);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; S.put('granite', new THREE.CylinderGeometry(0.1, 0.1, 0.55, 6).translate(Math.cos(a) * 1.3, 5.66, Math.sin(a) * 1.3), m); S.put('granite', new THREE.CylinderGeometry(0.13, 0.09, 0.85, 6).translate(Math.cos(a) * 0.78, 6.35, Math.sin(a) * 0.78), m); } oct(HL, 0.72, 0.72, 0.6, 5.39); oct(S, 1.42, 1.42, 0.1, 5.86); HL.put('granite', new THREE.CylinderGeometry(1.2, 0.8, 0.22, 16).translate(0, 5.99, 0), m); oct(HL, 0.45, 0.45, 0.75, 6.0); oct(HL, 1.1, 0.95, 0.16, 6.75); oct(HL, 1.55, 1.5, 0.15, 6.91); oct(HL, 0.42, 1.5, 0.5, 7.06);
    let y = 7.56; for (const [a, b, h] of [[0.42, 0.42, 0.26], [0.2, 0.36, 0.26], [0.42, 0.24, 0.2], [0.14, 0.14, 0.2], [0.4, 0.4, 0.14], [0.12, 0.12, 0.18], [0.36, 0.36, 0.14], [0.1, 0.1, 0.18], [0.32, 0.32, 0.12], [0.09, 0.09, 0.22], [0.26, 0.18, 0.22], [0.02, 0.16, 0.6]]) { S.put('granite', new THREE.CylinderGeometry(a, b, h, 10).translate(0, y + h / 2, 0), m); y += h; }
  }
  // 석등과 마당 등
  const lantern = (u, w, y, k = 1) => { const m = at(u, y, w).multiply(new THREE.Matrix4().makeScale(k, k, k)); for (const [a, b, h, yy, n] of [[0.7, 0.8, 0.3, 0, 8], [0.6, 0.45, 0.2, 0.3, 8], [0.24, 0.28, 1.1, 0.5, 8], [0.62, 0.35, 0.25, 1.6, 8], [0.12, 0.85, 0.42, 2.5, 8], [0.05, 0.18, 0.4, 2.92, 8]]) S.put('granite', new THREE.CylinderGeometry(a, b, h, n).translate(0, yy + h / 2, 0), m); S.put('lampp', new THREE.CylinderGeometry(0.36, 0.36, 0.65, 8).translate(0, 2.17, 0), m); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; box(S, 'granite', m, 0.16, 0.65, 0.16, Math.cos(a) * 0.4, 2.17, Math.sin(a) * 0.4); } };
  lantern(1.4, -13.5, YD, 1.05); lantern(-44.8, -4.2, YG, 0.95); lantern(-27.9, -92.2, YU, 0.9);
  for (const [u, w, y] of [[-16, -16, YD], [19, -16, YD], [-54, -8, YG], [-35, -8, YG], [-14, 24, Y0], [16, 24, Y0], [-34, 24, Y0], [-6, -80, YU], [-34, -81, YU]]) lantern(u, w, y, 0.55);

  // ── 나무와 사람
  const o3 = new THREE.Object3D(), TT = getBotanicalTreeTemplates(), { heroMat } = getBotanicalMaterials(), sets = [[TT.urbanPine || TT.mountainOak, []], [TT.urbanZelkova, []]], taken = [], big = [...TER.map((t) => t.slice(1)), [-66, 34, 6, 35]];
  for (let t = 0; t < 7000 && taken.length < (SMALL ? 150 : 380); t++) { const x = RX0 + 3 + r() * (RX1 - RX0 - 6), z = RZ0 + 3 + r() * (RZ1 - RZ0 - 5), [u, w] = toL(x, z); if (big.some((b) => boxD(u, w, b) < 3.6) || (x < -60 && z > -75) || (Math.abs(x - 11) < 9 && z > 24) || (u > -30 && u < 28 && w > -88 && w < -68) || taken.some((p) => Math.hypot(p[0] - x, p[1] - z) < 5)) continue; taken.push([x, z]); if (z > 30 && x > -58 && x < 52 && (r() < 0.6 || Math.abs(x - 10) < 30)) continue; sets[r() < 0.66 ? 0 : 1][1].push([x, z, (z > 30 ? 0.6 : 0.8) + r() * 0.5]); }
  sets.forEach(([q, L], n) => { const m = new THREE.InstancedMesh(q, heroMat, L.length); m.name = `BulguksaHill_${n}`; m.userData.sharedTreeAsset = true; L.forEach(([x, z, k], i) => { o3.position.set(x, gy(x, z) - 0.2, z); o3.rotation.set((r() - 0.5) * 0.08, r() * 6.3, (r() - 0.5) * 0.08); o3.scale.setScalar(k); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); const e = 0.75 + r() * 0.4; m.setColorAt(i, v.setRGB(e * 0.92, e, e * 0.82)); }); m.castShadow = !SMALL; m.receiveShadow = true; m.computeBoundingSphere(); S.root.add(m); });
  {
    const zones = [[-14, 18, -16, -2, YD, 26], [-14, 18, -48, -40, YD, 6], [-56, -34, -6, 0.5, YG, 9], [-50, 28, 28, 31, Y0, 16], [-20, 24, 22, 31, Y0, 16], [-25, -5, -84, -79, YU, 4]], n = zones.reduce((a, z) => a + z[5], 0), m = new THREE.InstancedMesh(personGeo(), new THREE.MeshStandardMaterial({ name: 'BulguksaPeople', vertexColors: true, roughness: 0.85 }), n); let i = 0; m.name = 'BulguksaVisitors'; m.userData.noCollision = true;
    for (const [u0, u1, w0, w1, y, c] of zones) for (let k = 0; k < c; k++, i++) { let u, w; do { u = u0 + r() * (u1 - u0); w = w0 + r() * (w1 - w0); } while (Math.hypot(u + 10, w + 8.85) < 4.4 || Math.hypot(u - 12.5, w + 8.8) < 5 || Math.hypot(u - 1.4, w + 13.5) < 1.4 || (Math.abs(u - 1.7) < 3.3 && w > 12 && w < 28)); const [x, z] = toW(u, w); o3.position.set(x, y, z); o3.rotation.set(0, r() * 6.3, 0); o3.scale.setScalar(0.92 + r() * 0.14); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); m.setColorAt(i, v.set(CLOTHES[Math.floor(r() * CLOTHES.length)])); }
    m.castShadow = !SMALL; m.computeBoundingSphere(); S.root.add(m);
  }
}
