// 포항 영일대 해상누각 + 영일교 + 해변 열차 철로 (모델 로컬 m, x 동 · z 남, 수면 y=0)
// 누각·전망대·다리 자리와 크기는 OpenStreetMap 윤곽(© OpenStreetMap contributors, ODbL)을 따름.
// 실제 영일대 바닷가에는 철도가 없음: 해변 열차는 모형에서 다니던 열차에 제대로 된 길을 놓아 준 것.
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex, tileTex, rafterTex, eaveTex, dancheongTex, bracketTex, roofGeometry, boxAt, ringBand, worldUV } from './gwanghwamun-gate.js?v=377';
import { makeGroundSampler } from './gyeongbokgung.js?v=377';

const LITE = TV_BROWSER;
// 전망대 한가운데가 원점, +z 가 바닷가 쪽(영일교 방향)
const CX = -46.5, CZ = -123.75, UX = -0.7475, UZ = -0.6643;
const FRAME = new THREE.Matrix4().makeRotationY(Math.atan2(UX, UZ)).setPosition(CX, 0, CZ);
const toFrame = (x, z) => [(x - CX) * UZ - (z - CZ) * UX, (x - CX) * UX + (z - CZ) * UZ];
const DECK = 4.2, HALF = 14, SHORE = 96, LAND = 1.3, RAMP = 70;
const bridgeY = (z) => DECK + (LAND - DECK) * THREE.MathUtils.smoothstep(z, RAMP, SHORE);

// 해변 열차 선로: 산책로와 물가 사이 모래밭
const TRACK = [[-271, -18], [-288, 20], [-321, 75], [-358, 155], [-394, 240], [-428, 330], [-458, 410], [-478, 490], [-494, 560], [-514, 650], [-520, 740], [-517, 830]];
const CROSSINGS = [0.24, 0.45, 0.66];

function pavingTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(41);
    g.fillStyle = '#8d8b85';
    g.fillRect(0, 0, w, h);
    for (let j = 0; j < 4; j++) for (let i = -1; i < 3; i++) {
      const v = 176 + Math.floor(r() * 26);
      g.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
      g.fillRect(i * 128 + (j % 2) * 64 + 1.5, j * 64 + 1.5, 125, 61);
    }
    for (let k = 0; k < 1500; k++) { g.fillStyle = r() < 0.5 ? 'rgba(60,60,60,.12)' : 'rgba(255,255,255,.12)'; g.fillRect(r() * w, r() * h, 2, 2); }
  });
}
function ballastTex() {
  return canvasTex(128, 128, (g, w, h) => {
    const r = rng(7);
    g.fillStyle = '#77716a';
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) { const v = 85 + Math.floor(r() * 90); g.fillStyle = `rgb(${v},${v - 4},${v - 10})`; g.beginPath(); g.ellipse(r() * w, r() * h, 1.5 + r() * 2.5, 1 + r() * 2, r() * 3, 0, 7); g.fill(); }
  });
}
function signTex(text, bg, fg) {
  const t = canvasTex(512, 160, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = fg;
    g.font = 'bold 92px "Batang", "Noto Serif KR", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function buildYeongildae(model, cutTriangles) {
  const ground = makeGroundSampler(model, -580, -290, -60, 900, 8);
  // 옛 단·부두·겹지붕 누각과 바다 위에 떠 있던 산책로 조각
  cutTriangles(model, /Landmarks|Halls/, (x, y, z) => x > -180 && x < -15 && z > -150 && z < -95);
  cutTriangles(model, /Trails|Bridges/, (x, y, z) => { const [u, v] = toFrame(x, z); return Math.abs(u) < 24 && v > -26 && (v < 104 || (v < 113 && Math.abs(u) < 8 && y > 1.15)); });

  const m = (name, color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ name: 'Yid' + name, color, roughness, ...extra });
  const tex = (name, map, roughness, extra = {}) => m(name, extra.color || '#ffffff', roughness, { map, ...extra });
  const glowMap = (name, map, roughness, extra = {}) => tex(name, map, roughness, { emissive: '#ffd9a0', emissiveMap: map, emissiveIntensity: 0, ...extra });
  const DS = { side: THREE.DoubleSide };
  const mats = {
    paving: glowMap('Paving', pavingTex(), 0.88, { color: '#d2cec4' }),
    granite: m('Granite', '#b9b5aa', 0.82, { emissive: '#ffcf96', emissiveIntensity: 0 }),
    concrete: m('Concrete', '#a5a49d', 0.9),
    roof: tex('Roof', tileTex(), 0.62),
    rafter: glowMap('Rafter', rafterTex(), 0.8, DS),
    eave: tex('Eave', eaveTex(), 0.7, DS),
    ridge: m('Ridge', '#e3ded2', 0.7),
    ridgeDark: m('RidgeDark', '#33363b', 0.6),
    gable: m('Gable', '#8f3a2b', 0.75, { ...DS, emissive: '#d0502a', emissiveIntensity: 0 }),
    column: m('Column', '#8a2a1d', 0.55, { emissive: '#d04a22', emissiveIntensity: 0 }),
    dancheong: glowMap('Dancheong', dancheongTex(), 0.6, { emissive: '#ffffff' }),
    bracket: glowMap('Bracket', bracketTex(), 0.65, { emissive: '#ffffff' }),
    wood: m('Wood', '#6d4a31', 0.8, { emissive: '#ffb066', emissiveIntensity: 0 }),
    sign: glowMap('Sign', signTex('영일대', '#141414', '#e8c25a'), 0.6),
    metal: m('Metal', '#3a4046', 0.5, { metalness: 0.5 }),
    lamp: m('Lamp', '#fff4dc', 0.5, { emissive: '#ffd79a', emissiveIntensity: 0 }),
    led: m('Led', '#e9ecec', 0.5, { emissive: '#7fc4ff', emissiveIntensity: 0 }),
    ballast: tex('Ballast', ballastTex(), 0.97, DS),
    sleeper: m('Sleeper', '#b7b3aa', 0.9),
    rail: m('Rail', '#8f979e', 0.35, { ...DS, metalness: 0.7 }),
    fence: m('Fence', '#f0f0ea', 0.7),
    plank: m('Plank', '#7b5a3e', 0.85),
    warn: m('Warn', '#e8b21c', 0.6),
    canopy: m('Canopy', '#2c6e86', 0.5),
    station: glowMap('Station', signTex('해변열차', '#1d4e63', '#ffffff'), 0.6)
  };
  const bins = new Map();
  const put = (mat, g, mtx) => {
    if (mtx) g.applyMatrix4(mtx);
    let o = g.index ? g.toNonIndexed() : g;
    if (!o.attributes.uv) o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(o.attributes.position.count * 2), 2));
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(o);
  };
  const F = FRAME, S = LITE ? 6 : 10;
  const cyl = (r0, r1, h, x, y, z, seg = S) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y + h / 2, z);

  // ── 전망대: 말뚝 위 화강석 바닥
  put(mats.paving, worldUV(boxAt(HALF * 2, 0.3, HALF * 2, 0, DECK - 0.15, 0), 4, 4), F);
  put(mats.granite, boxAt(HALF * 2 + 0.7, 0.9, HALF * 2 + 0.7, 0, DECK - 0.72, 0), F);
  for (let i = -2; i <= 2; i++) {
    put(mats.concrete, boxAt(HALF * 2 - 1, 0.8, 1.1, 0, DECK - 1.55, i * 6), F);
    for (let j = -2; j <= 2; j++) put(mats.concrete, cyl(0.55, 0.55, DECK + 1.6, i * 6, -3, j * 6), F);
  }
  // 돌난간: 엄지기둥 + 동자 + 돌란대, 아래로 가는 조명 띠
  const rail = (a, b, yf, gap = 2.8) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / gap)), yaw = Math.atan2(dx, dz);
    for (let i = 0; i <= n; i++) {
      const x = a[0] + (dx * i) / n, z = a[1] + (dz * i) / n, y = yf(z);
      put(mats.granite, boxAt(0.34, 1.25, 0.34, x, y + 0.62, z), F);
      put(mats.granite, new THREE.SphereGeometry(0.21, 6, 5).translate(x, y + 1.38, z), F);
      if (i === n) break;
      const x1 = a[0] + (dx * (i + 1)) / n, z1 = a[1] + (dz * (i + 1)) / n, y1 = yf(z1), l = Math.hypot(L / n, y1 - y);
      const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.atan2(y1 - y, L / n), yaw, 0, 'YXZ')).setPosition((x + x1) / 2, (y + y1) / 2, (z + z1) / 2).premultiply(F);
      put(mats.granite, boxAt(0.2, 0.2, l, 0, 1.0, 0), M);
      put(mats.granite, boxAt(0.14, 0.42, l, 0, 0.32, 0), M);
      if (!LITE) for (const t of [-0.25, 0, 0.25]) put(mats.granite, boxAt(0.14, 0.42, 0.24, 0, 0.72, t * l), M);
    }
  };
  const flat = () => DECK, BW = 3.4, E = HALF - 0.1;
  rail([-E, -E], [E, -E], flat);
  rail([-E, -E], [-E, E], flat);
  rail([E, -E], [E, E], flat);
  rail([-E, E], [-BW, E], flat);
  rail([BW, E], [E, E], flat);
  for (const [w, d, x, z] of [[HALF * 2 + 0.8, 0.1, 0, HALF + 0.38], [HALF * 2 + 0.8, 0.1, 0, -HALF - 0.38], [0.1, HALF * 2 + 0.8, HALF + 0.38, 0], [0.1, HALF * 2 + 0.8, -HALF - 0.38, 0]]) put(mats.led, boxAt(w, 0.14, d, x, DECK - 0.42, z), F);

  // ── 영일교: 전망대에서 바닷가까지 곧게, 물가에서 완만하게 내려감
  const N = 41;
  for (let i = 0; i < N; i++) {
    const z0 = HALF + ((SHORE - HALF) * i) / N, z1 = HALF + ((SHORE - HALF) * (i + 1)) / N, y0 = bridgeY(z0), y1 = bridgeY(z1);
    const M = new THREE.Matrix4().makeRotationX(-Math.atan2(y1 - y0, z1 - z0)).setPosition(0, (y0 + y1) / 2, (z0 + z1) / 2).premultiply(F), l = Math.hypot(z1 - z0, y1 - y0) + 0.03;
    put(mats.paving, worldUV(boxAt(BW * 2, 0.24, l, 0, -0.12, 0), 4, 4), M);
    put(mats.granite, boxAt(BW * 2 + 0.7, 0.75, l, 0, -0.62, 0), M);
    for (const e of [1, -1]) put(mats.led, boxAt(0.1, 0.14, l, e * (BW + 0.38), -0.42, 0), M);
  }
  rail([-BW + 0.1, HALF], [-BW + 0.1, SHORE], bridgeY);
  rail([BW - 0.1, HALF], [BW - 0.1, SHORE], bridgeY);
  for (let z = 24; z < 88; z += 10.5) {
    const y = bridgeY(z) - 1;
    put(mats.concrete, boxAt(BW * 2 + 0.2, 0.7, 1.3, 0, y - 0.35, z), F);
    for (const e of [1, -1]) put(mats.concrete, cyl(0.5, 0.55, y + 2.6, e * 2.3, -3, z), F);
  }
  const lantern = (x, y, z, M = F) => {
    put(mats.metal, cyl(0.07, 0.1, 3.4, x, y, z, 6), M);
    put(mats.lamp, boxAt(0.42, 0.6, 0.42, x, y + 3.6, z), M);
    put(mats.ridgeDark, new THREE.ConeGeometry(0.5, 0.35, 4).rotateY(Math.PI / 4).translate(x, y + 4.07, z), M);
  };
  for (let z = 20; z < SHORE; z += 12) for (const e of [1, -1]) lantern(e * (BW - 0.1), bridgeY(z) + 0.2, z);
  for (const x of [-12.6, 12.6]) for (const z of [-12.6, 0, 12.6]) lantern(x, DECK, z);

  // ── 바닷가 들머리 마당: 산책로와 다리를 이음
  const PW = 14, PZ1 = 113;
  put(mats.paving, worldUV(boxAt(PW * 2, 0.3, PZ1 - SHORE + 0.1, 0, LAND - 0.15, (SHORE + PZ1) / 2), 4, 4), F);
  put(mats.granite, boxAt(PW * 2 + 0.6, 4, PZ1 - SHORE + 0.6, 0, LAND - 2.28, (SHORE + PZ1) / 2), F);
  rail([-PW + 0.1, SHORE + 0.1], [-BW, SHORE + 0.1], () => LAND);
  rail([BW, SHORE + 0.1], [PW - 0.1, SHORE + 0.1], () => LAND);
  for (const e of [1, -1]) {
    lantern(e * 12.6, LAND, SHORE + 1.4);
    put(mats.granite, boxAt(1.1, 2.6, 1.1, e * 4.5, LAND + 1.3, SHORE + 1.2), F);
    put(mats.granite, boxAt(1.4, 0.3, 1.4, e * 4.5, LAND + 2.75, SHORE + 1.2), F);
    put(mats.wood, boxAt(3.2, 0.14, 0.7, e * 9, LAND + 0.5, SHORE + 3.2), F);
    for (const k of [-1.2, 1.2]) put(mats.granite, boxAt(0.3, 0.45, 0.6, e * 9 + k, LAND + 0.22, SHORE + 3.2), F);
  }

  // ── 누각: 2층 다락집 + 팔작지붕
  const P = new THREE.Matrix4().makeTranslation(0, DECK, -5.5).premultiply(F), W = 17, D = 10.2;
  put(mats.granite, boxAt(W + 4.6, 0.45, D + 4.6, 0, 0.22, 0), P);
  put(mats.paving, worldUV(boxAt(W + 3.4, 0.45, D + 3.4, 0, 0.67, 0), 4, 4), P);
  for (let i = 0; i < 3; i++) put(mats.granite, boxAt(5, 0.3 * (i + 1), 0.45, 0, 0.15 * (i + 1), D / 2 + 3.2 - i * 0.45), P);
  const B = 0.9, F2 = 4.7, H2 = 3.5;
  for (let i = 0; i <= 5; i++) for (let j = 0; j <= 3; j++) {
    const x = -W / 2 + (W * i) / 5, z = -D / 2 + (D * j) / 3, outer = i % 5 === 0 || j % 3 === 0;
    put(mats.granite, cyl(0.42, 0.5, 0.35, x, B, z), P);
    put(mats.column, cyl(0.3, 0.33, F2 - B - 0.3, x, B + 0.3, z), P);
    if (outer) put(mats.column, cyl(0.26, 0.28, H2, x, F2 + 0.3, z), P);
  }
  put(mats.dancheong, worldUV(ringBand(W + 0.7, D + 0.7, 0.5, 0.55, F2 - 0.75), 4, 0.5), P);
  put(mats.wood, boxAt(W + 2.6, 0.4, D + 2.6, 0, F2 + 0.1, 0), P);
  // 2층 난간
  put(mats.column, ringBand(W + 2.3, D + 2.3, 0.14, 0.16, F2 + 0.95 + 0.3), P);
  put(mats.column, ringBand(W + 2.3, D + 2.3, 0.1, 0.4, F2 + 0.32), P);
  for (let k = 0; k < 44; k++) {
    const per = 2 * (W + D + 4.4), s = (per * k) / 44, w = W + 2.2, d = D + 2.2;
    const [x, z] = s < w ? [s - w / 2, d / 2] : s < w + d ? [w / 2, d / 2 - (s - w)] : s < 2 * w + d ? [w / 2 - (s - w - d), -d / 2] : [-w / 2, -d / 2 + (s - 2 * w - d)];
    put(mats.column, boxAt(0.12, 1.0, 0.12, x, F2 + 0.8, z), P);
  }
  // 1층에서 올라가는 나무 계단
  for (let i = 0; i < 12; i++) put(mats.wood, boxAt(0.42, 0.12, 1.7, -2.6 + i * 0.42, B + 0.32 * (i + 1), -2.6), P);
  const top = F2 + 0.3 + H2;
  put(mats.dancheong, worldUV(ringBand(W + 0.6, D + 0.6, 0.5, 0.55, top - 0.55), 4, 0.5), P);
  put(mats.bracket, worldUV(ringBand(W + 1.6, D + 1.6, 1.0, 0.95, top), 4, 1.1), P);
  put(mats.wood, boxAt(W + 0.4, 0.15, D + 0.4, 0, top + 0.75, 0), P);
  put(mats.sign, new THREE.PlaneGeometry(3.6, 1.15).rotateX(0.14).translate(0, top + 0.2, D / 2 + 1.0), P);
  // 팔작: 아래 네 면 처마 지붕 + 위 두 면 맞배 + 옆 합각
  const We = W + 6.4, De = D + 6.4, Wi = W - 1.6, Di = 7.4, yOut = top + 1.0, yIn = yOut + 2.0, yTop = yIn + 3.3;
  const r = roofGeometry({ We, De, Wi, Di, yOut, yIn, lift: 1.25, pow: 1.35, thick: 0.5, segA: LITE ? 12 : 28, segS: LITE ? 4 : 8, tile: 2 });
  put(mats.roof, r.top, P); put(mats.rafter, r.under, P); put(mats.eave, r.fascia, P); put(mats.ridge, r.hips, P);
  const seg = 8, gx = Wi / 2 + 0.5, prof = [];
  for (let i = 0; i <= seg; i++) { const s = i / seg; prof.push([(Di / 2 + 0.25) * (1 - s), yIn - 0.1 + (yTop - yIn + 0.1) * Math.pow(s, 1.25)]); }
  for (const e of [1, -1]) {
    const pos = [], uv = [], gp = [], cen = [e * (gx - 0.7), yIn - 0.4, 0];
    for (let i = 0; i < seg; i++) {
      const [z0, y0] = prof[i], [z1, y1] = prof[i + 1], a = [-gx, y0, z0 * e], b = [gx, y0, z0 * e], c = [gx, y1, z1 * e], d = [-gx, y1, z1 * e];
      for (const q of e > 0 ? [a, b, c, a, c, d] : [b, a, d, b, d, c]) { pos.push(...q); uv.push(q[0] / 2, (q[1] - yIn) / 1.6); }
      for (const f of [1, -1]) gp.push(...cen, cen[0], y0 - 0.08, z0 * f, cen[0], y1 - 0.08, z1 * f);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    put(mats.roof, g, P);
    const t = new THREE.BufferGeometry();
    t.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    t.computeVertexNormals();
    put(mats.gable, t, P);
    for (const f of [1, -1]) put(mats.ridge, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(prof.map(([z, y]) => new THREE.Vector3(e * gx, y + 0.15, z * f))), 10, 0.26, 5), P);
    put(mats.ridgeDark, boxAt(0.7, 1.3, 0.75, e * (gx - 0.1), yTop + 0.65, 0), P);
  }
  put(mats.ridge, boxAt(gx * 2, 0.75, 0.6, 0, yTop + 0.2, 0), P);
  put(mats.ridgeDark, boxAt(gx * 2 + 0.2, 0.2, 0.75, 0, yTop + 0.65, 0), P);

  // ── 해변 열차 철로
  const curve = new THREE.CatmullRomCurve3(TRACK.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const len = curve.getLength(), nT = Math.round(len / 4), pts = curve.getSpacedPoints(nT);
  const raw = pts.map((p) => Math.max(1.0, ground(p.x, p.z)));
  const bed = pts.map((_, k) => { let s = 0, n = 0; for (let j = Math.max(0, k - 8); j <= Math.min(nT, k + 8); j++) { s += raw[j]; n++; } return Math.max(s / n, raw[k]) + 0.45; });
  const nrm = pts.map((_, k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(nT, k + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); return [(b.z - a.z) / l, -(b.x - a.x) / l]; }); // + 쪽이 바다
  const at = (s) => { const f = THREE.MathUtils.clamp(s / len, 0, 1) * nT, k = Math.min(nT - 1, Math.floor(f)), t = f - k, L = (a, b) => a + (b - a) * t; return { x: L(pts[k].x, pts[k + 1].x), z: L(pts[k].z, pts[k + 1].z), y: L(bed[k], bed[k + 1]), n: nrm[k] }; };
  const mAt = (s) => { const q = at(s); return new THREE.Matrix4().makeRotationY(Math.atan2(-q.n[1], q.n[0])).setPosition(q.x, q.y, q.z); }; // 로컬 +x 바다, z 선로 방향
  const strip = (mat, o0, y0, o1, y1) => {
    const pos = [], uv = [], idx = [];
    for (let k = 0; k <= nT; k++) {
      const p = pts[k], [nx, nz] = nrm[k], y = bed[k];
      pos.push(p.x + nx * o0, y + y0, p.z + nz * o0, p.x + nx * o1, y + y1, p.z + nz * o1);
      uv.push(o0 / 2, k * 2, o0 / 2 + Math.hypot(o1 - o0, y1 - y0) / 2, k * 2);
      if (k) idx.push(k * 2 - 2, k * 2, k * 2 - 1, k * 2 - 1, k * 2, k * 2 + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < -0.01) for (let i = 0; i < g.attributes.normal.array.length; i++) g.attributes.normal.array[i] *= -1;
    put(mat, g);
  };
  strip(mats.ballast, -1.75, 0, 1.75, 0);
  strip(mats.ballast, 1.75, 0, 3.1, -1.5);
  strip(mats.ballast, -3.1, -1.5, -1.75, 0);
  const RT = 0.3; // 레일 윗면
  for (const o of [-0.75, 0.75]) { strip(mats.rail, o - 0.06, RT, o + 0.06, RT); strip(mats.rail, o - 0.06, 0.08, o - 0.06, RT); strip(mats.rail, o + 0.06, RT, o + 0.06, 0.08); }
  for (let s = 0.5; s < len; s += LITE ? 2 : 0.9) put(mats.sleeper, boxAt(2.5, 0.16, 0.28, 0, 0.06, 0), mAt(s));
  const cross = CROSSINGS.map((f) => f * len), PLAT = 62, ends = [36, len - 36];
  // 울타리: 바다 쪽 전체 + 산책로 쪽(승강장·건널목은 비움)
  for (let s = 2; s < len - 2; s += 4) for (const e of [1, -1]) {
    if (cross.some((c) => Math.abs(c - s - 2) < 5) || (e < 0 && ends.some((c) => Math.abs(c - s - 2) < PLAT / 2 + 3))) continue;
    const M = mAt(s + 2);
    put(mats.fence, boxAt(0.12, 1.5, 0.12, e * 3.7, -0.2, -2), M);
    for (const y of [0.05, 0.42]) put(mats.fence, boxAt(0.07, 0.1, 4.05, e * 3.7, y, 0), M);
  }
  // 모래밭으로 건너가는 건널목
  for (const c of cross) {
    const M = mAt(c);
    for (const [w, x] of [[1.3, 0], [2.6, 2.25], [2.6, -2.25]]) put(mats.plank, boxAt(w, 0.2, 4.6, x, RT - 0.12, 0), M);
    for (const e of [1, -1]) {
      put(mats.plank, boxAt(3.6, 0.16, 4.6, 0, 0, 0).rotateZ(-e * 0.24).translate(e * 5.2, -0.25, 0), M);
      put(mats.metal, cyl(0.08, 0.1, 3.1, e * 3.9, -0.5, 3), M);
      for (const a of [0.7, -0.7]) put(mats.warn, boxAt(1.3, 0.2, 0.07, 0, 0, 0).rotateZ(a).rotateY(Math.PI / 2).translate(e * 3.9, 2.4, 3), M);
      put(mats.lamp, boxAt(0.25, 0.25, 0.25, e * 3.9, 1.7, 3), M);
    }
  }
  // 양 끝 역: 승강장·지붕·역이름판, 차막이
  for (const c of ends) {
    for (let k = -5; k < 5; k++) {
      const M = mAt(c + (k + 0.5) * (PLAT / 10)), l = PLAT / 10 + 0.08;
      put(mats.paving, worldUV(boxAt(3.6, 0.2, l, -3.65, 0.95, 0), 4, 4), M);
      put(mats.concrete, boxAt(3.5, 2.6, l, -3.65, -0.45, 0), M);
      put(mats.warn, boxAt(0.3, 0.03, l, -2.2, 1.07, 0), M);
      put(mats.fence, boxAt(0.1, 0.1, l, -5.35, 2.0, 0), M);
      put(mats.fence, boxAt(0.1, 1.1, 0.1, -5.35, 1.5, 0), M);
      if (k >= -3 && k < 3) {
        put(mats.canopy, boxAt(4.2, 0.18, l, -3.9, 4.6, 0), M);
        put(mats.lamp, boxAt(0.3, 0.08, 2.4, -3.6, 4.46, 0), M);
        put(mats.metal, cyl(0.1, 0.1, 3.5, -4.9, 1.05, 0), M);
      }
    }
    const M = mAt(c);
    for (const e of [1, -1]) put(mats.station, new THREE.PlaneGeometry(5, 1.4).rotateY((e * Math.PI) / 2).translate(-4.9 + e * 0.2, 3.3, 0), M);
    for (const e of [1, -1]) put(mats.concrete, boxAt(3, 0.3, 5, 0, 0, 0).rotateX(e * 0.3).translate(-3.9, 0.1, e * (PLAT / 2 + 2.3)), M);
  }
  for (const s of [1, len - 1]) { const M = mAt(s); put(mats.warn, boxAt(2.4, 0.4, 0.4, 0, 1.0, 0), M); for (const e of [1, -1]) put(mats.metal, boxAt(0.25, 1.2, 0.3, e * 0.75, 0.55, 0), M); }

  // 열차는 이 철로로만: 만들어진 길을 교통 생성기에 넘김
  model.userData.trainRoutes = [{ pts: pts.slice(1, -1).map((p, k) => [p.x, bed[k + 1] + RT - 0.05, p.z]), livery: 'metro4', cars: 3, speed: 13, initDist: 60 }];

  const root = new THREE.Group();
  root.name = 'PohangYeongildae';
  for (const [mat, geos] of bins) {
    const o = new THREE.Mesh(mergeGeometries(geos), mat);
    o.name = mat.name;
    o.castShadow = !LITE && /Roof|Column|Granite|Wood|Canopy|Concrete/.test(mat.name);
    o.receiveShadow = true;
    root.add(o);
  }
  return {
    root,
    setNight(b) {
      const n = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
      const v = { paving: 0.16, granite: 0.16, rafter: 0.6, gable: 0.2, column: 0.32, dancheong: 0.5, bracket: 0.55, wood: 0.35, sign: 0.6, station: 0.7, lamp: 2.4, led: 1.8 };
      for (const k of Object.keys(v)) mats[k].emissiveIntensity = v[k] * n;
    }
  };
}
