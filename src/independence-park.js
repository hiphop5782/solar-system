// 서대문독립공원: 독립문·영은문 주초·독립관·순국선열추념탑·3·1독립선언기념탑·옛 서대문형무소 (모델 로컬 m, 청크 city-eunpyeong-hanok)
//  - 자리·윤곽은 OSM (data/independence-park.js, tools/seoul/independence/build.py), © OpenStreetMap contributors (ODbL)
//  - 독립문 14.28 × 11.48 × 6.25m, 추념탑 22.3m 는 공개된 실측값. 나머지 높이는 사진을 보고 어림함
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex, stoneTex, tileTex, rafterTex, eaveTex, latticeTex, roofGeometry, boxAt, worldUV } from './gwanghwamun-gate.js?v=377';
import { makeGroundSampler, bakseokTex, gravelTex, ensureIndexed } from './gyeongbokgung.js?v=377';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=377';
import { RECTS, WALL, FENCES, PAVED, GRASS, PONDS, MEMORIAL, EXERCISE, CLEAR, TREES } from './data/independence-park.js?v=377';

const LITE = TV_BROWSER;
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
const BAY = 3.3, STOREY = 3.7;

function brickRows(g, w, h, r, rows, cols) {
  g.fillStyle = '#8d6a5c'; g.fillRect(0, 0, w, h);
  const bh = h / rows, bw = w / cols;
  for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) {
    const l = r();
    g.fillStyle = `rgb(${142 + l * 40},${62 + l * 26},${46 + l * 22})`;
    g.fillRect((i + (j % 2) / 2) * bw + 0.6, j * bh + 0.6, bw - 1.2, bh - 1.2);
  }
}
const brickTex = () => canvasTex(256, 256, (g, w, h) => brickRows(g, w, h, rng(31), 24, 10)); // 3m
// 옥사 벽 한 칸 × 한 층: 벽돌 + 돌 창대 + 쇠창살 창. lit 은 밤에 비치는 창만
const cellTex = (arched, lit) => canvasTex(256, 288, (g, w, h) => {
  if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } else brickRows(g, w, h, rng(37), 30, 11);
  const ww = arched ? 104 : 84, x = (w - ww) / 2, y = arched ? 66 : 74, hh = arched ? 150 : 96;
  const hole = (o) => { g.beginPath(); if (arched) { g.moveTo(x - o, y + hh + o); g.lineTo(x - o, y + ww / 2); g.arc(w / 2, y + ww / 2, ww / 2 + o, Math.PI, 0); g.lineTo(x + ww + o, y + hh + o); } else g.rect(x - o, y - o, ww + o * 2, hh + o * 2); g.closePath(); g.fill(); };
  if (!lit) { g.fillStyle = arched ? '#d9d2c2' : '#6d3a2d'; hole(9); g.fillStyle = '#c9c1b0'; g.fillRect(x - 14, y + hh + 4, ww + 28, 12); }
  g.fillStyle = lit ? '#ffc987' : '#28323a'; hole(0);
  g.fillStyle = lit ? '#000' : arched ? '#e9e4d8' : '#20262a';
  for (let i = 1; i < (arched ? 3 : 6); i++) g.fillRect(x + (ww * i) / (arched ? 3 : 6) - 2, y, 4, hh);
  g.fillRect(x, y + hh * 0.5, ww, 4);
});
// 태극기 (3:2, 원 지름은 세로의 절반, 괘는 건·감·이·곤). relief 는 화강석 돋을새김용 잿빛
function drawFlag(g, X, Y, W, relief) {
  const H = (W * 2) / 3, R = H / 4, th = Math.atan(2 / 3), red = relief ? '#8f887c' : '#cd2e3a', blue = relief ? '#6e685e' : '#0047a0', ink = relief ? '#5d574e' : '#111';
  g.save(); g.translate(X, Y);
  g.fillStyle = relief ? '#c9c2b4' : '#fbfaf6'; g.fillRect(0, 0, W, H);
  g.translate(W / 2, H / 2);
  g.save(); g.rotate(th);
  g.fillStyle = blue; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
  g.fillStyle = red; g.beginPath(); g.arc(0, 0, R, Math.PI, 0); g.fill();
  g.beginPath(); g.arc(-R / 2, 0, R / 2, 0, 7); g.fill();
  g.fillStyle = blue; g.beginPath(); g.arc(R / 2, 0, R / 2, 0, 7); g.fill();
  g.restore();
  g.fillStyle = ink;
  // 자리: 왼위 건(111) 오른아래 곤(000) 오른위 감(010) 왼아래 이(101)
  for (const [sx, sy, bits] of [[-1, -1, [1, 1, 1]], [1, 1, [0, 0, 0]], [1, -1, [0, 1, 0]], [-1, 1, [1, 0, 1]]]) {
    g.save(); g.rotate(Math.atan2(sy * 2, sx * 3)); g.translate(R * 2, 0);
    bits.forEach((b, i) => { const x = (i - 1) * R * 0.25 - R / 12, L = R; if (b) g.fillRect(x, -L / 2, R / 6, L); else { g.fillRect(x, -L / 2, R / 6, L * 0.46); g.fillRect(x, L * 0.04, R / 6, L * 0.46); } });
    g.restore();
  }
  g.restore();
}
const flagTex = () => canvasTex(384, 256, (g) => drawFlag(g, 0, 0, 384, false));
const signTex = (txt) => canvasTex(1024, 192, (g, w, h) => {
  g.fillStyle = '#bdb5a6'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#7d766a'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
  drawFlag(g, 40, 24, 216, true); drawFlag(g, w - 256, 24, 216, true);
  g.fillStyle = '#3c372f'; g.font = '900 128px "Noto Serif KR","Nanum Myeongjo",Batang,serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...txt].forEach((c, i) => g.fillText(c, w / 2 + (i - 1) * 150, h / 2 + 6));
});
const reliefTex = () => canvasTex(512, 128, (g, w, h) => { // 청동 부조: 만세 군중
  const r = rng(41);
  g.fillStyle = '#4a4336'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = r() * w, y = 34 + r() * 62, l = 62 + r() * 52;
    g.fillStyle = g.strokeStyle = `rgb(${l + 18},${l + 8},${l - 12})`; g.lineWidth = 4;
    g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.fillRect(x - 7, y + 7, 14, h);
    for (const e of [1, -1]) { g.beginPath(); g.moveTo(x + e * 6, y + 12); g.lineTo(x + e * 13, y - 14); g.stroke(); }
  }
});

export function clearOldIndependence(model, cutTriangles) {
  cutTriangles(model, /Bldgs|Roofs|Rooftop|PalaceHalls|Landmarks/, (x, y, z) => x > -2960 && x < -2500 && z > -2740 && z < -2320 && CLEAR.some((P) => inside(P, x, z)));
}

export function buildIndependencePark(model) {
  const root = new THREE.Group();
  root.name = 'IndependenceParkHero';
  const H = makeGroundSampler(model, -2985, -2740, -2480, -2300, 5);
  const rep = (t, r) => { t.repeat.set(1 / r, 1 / r); return t; };
  const M = (name, o) => new THREE.MeshStandardMaterial({ name: 'Ip' + name, roughness: 0.88, ...o });
  const DS = { side: THREE.DoubleSide }, off = (n) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n });
  const glow = (map, c = '#ffcf96') => ({ map, emissive: c, emissiveMap: map, emissiveIntensity: 0 });
  const granite = rep(stoneTex(), 5.2), brick = rep(brickTex(), 3), lat = latticeTex();
  const mats = {
    granite: M('Granite', glow(granite)), smooth: M('Smooth', { color: '#c9c2b4', emissive: '#ffcf96', emissiveIntensity: 0 }), old: M('OldStone', { color: '#9d9688' }),
    brick: M('Brick', glow(brick, '#ff9a6a')), cell: M('Cell', { map: cellTex(false), emissive: '#fff', emissiveMap: cellTex(false, true), emissiveIntensity: 0 }), arch: M('Arch', { map: cellTex(true), emissive: '#fff', emissiveMap: cellTex(true, true), emissiveIntensity: 0 }),
    slate: M('Slate', { color: '#4a4f55', roughness: 0.75, ...DS }), trim: M('Trim', { color: '#d6cfbf' }), steel: M('Steel', { color: '#7f8c93', roughness: 0.6 }), dark: M('Dark', { color: '#2b2f33' }), wood: M('Wood', { color: '#5a4636' }),
    pave: M('Pave', { map: rep(bakseokTex(), 3.6), color: '#cfcabf', ...off(2) }), yard: M('Yard', { map: rep(gravelTex(), 13), color: '#e6dcc8', ...off(1) }), lawn: M('Lawn', { color: '#3a5230', roughness: 1, ...off(3) }), water: M('Water', { color: '#2b4650', roughness: 0.12, metalness: 0.2, ...off(4) }),
    bronze: M('Bronze', { color: '#4c4a3c', emissive: '#8a7a5c', emissiveIntensity: 0, roughness: 0.45, metalness: 0.55 }), relief: M('Relief', { map: reliefTex(), roughness: 0.5, metalness: 0.4, ...DS }),
    flag: M('Flag', { map: flagTex(), emissive: '#ffffff', emissiveIntensity: 0, ...DS }), signKo: M('SignKo', glow(signTex('독립문'))), signHan: M('SignHan', glow(signTex('門立獨'))),
    roof: M('Roof', { map: tileTex(), roughness: 0.65 }), under: M('Under', { map: rafterTex(), ...DS }), eave: M('Eave', { map: eaveTex(), ...DS }), ridge: M('Ridge', { color: '#d8d4c8' }),
    column: M('Column', { color: '#8a2f20', roughness: 0.6 }), beam: M('Beam', { color: '#2f6a58', emissive: '#2f6a58', emissiveIntensity: 0 }), lattice: M('Lattice', glow(lat, '#ffc27a'))
  };
  const bins = new Map();
  const put = (mat, geo, m) => { if (m) geo.applyMatrix4(m); if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(ensureIndexed(geo)); };
  const frame = (x, y, z, a) => new THREE.Matrix4().makeRotationY(-a).setPosition(x, y, z);
  const buf = (pos, uv) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };
  const box = (mat, m, w, h, d, x, y, z) => put(mat, worldUV(boxAt(w, h, d, x, y, z), 1, 1), m); // y 는 가운데
  const plane = (mat, m, w, h, x, y, z, ry = 0) => put(mat, new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z), m);
  const cyl = (mat, m, r1, r0, h, x, y, z, n = 10) => put(mat, new THREE.CylinderGeometry(r1, r0, h, n).translate(x, y + h / 2, z), m);
  // 네 귀 땅 높이 [낮은 곳, 높은 곳]
  const base = (x, z, w, d, a) => { const c = Math.cos(a), s = Math.sin(a), h = []; for (const p of [-0.5, 0, 0.5]) for (const q of [-0.5, 0.5]) h.push(H(x + c * p * w - s * q * d, z + s * p * w + c * q * d)); return [Math.min(...h), Math.max(...h)]; };

  // ── 땅에 붙는 면: 큰 삼각형을 7m 보다 잘게 나눠 땅 높이에 얹음
  function drape(mat, P, lift) {
    const V = P.map(([x, z]) => new THREE.Vector2(x, z)), pos = [], uv = [];
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const go = (a, b, c) => {
      const l = [L(a, b), L(b, c), L(c, a)], k = l.indexOf(Math.max(...l));
      if (l[k] > (LITE ? 12 : 7)) { const [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]][k], m = mid(p, q); go(p, m, r); go(m, q, r); return; }
      const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
      for (const p of up ? [a, b, c] : [a, c, b]) { pos.push(p[0], H(p[0], p[1]) + lift, p[1]); uv.push(p[0], p[1]); }
    };
    for (const f of THREE.ShapeUtils.triangulateShape(V, [])) go(...f.map((i) => P[i]));
    put(mat, buf(pos, uv));
  }
  drape(mats.yard, WALL.concat([[-2762.1, -2567.4], [-2742.9, -2543.4], [-2757.5, -2532], [-2749.6, -2521], [-2776.5, -2504.6], [-2811.3, -2476.8], [-2835.1, -2457.5], [-2828.9, -2449]]), 0.1);
  PAVED.forEach((P) => drape(mats.pave, P, 0.14));
  GRASS.forEach((P) => drape(mats.lawn, P, 0.2));
  PONDS.forEach((P) => {
    drape(mats.water, P, 0.24);
    P.forEach((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2; box(mats.smooth, frame(x, H(x, z), z, Math.atan2(q[1] - p[1], q[0] - p[0])), l + 0.4, 0.7, 0.45, 0, 0.15, 0); });
  });

  // ── 독립문: 화강석 몸통에 홍예, 네 귀 작은 탑, 돌난간, 붉은 벽돌 천장
  {
    const [x, z, , , a] = RECTS.gate, [lo, hi] = base(x, z, 11.5, 6.3, a), m = frame(x, hi + 0.15, z, a), W = 11.48, D = 6.25, R = 2.95, SP = 7.4, T = 11.6;
    box(mats.granite, m, W + 1.6, hi - lo + 1, D + 1.6, 0, -(hi - lo) / 2 - 0.5, 0);
    const s = new THREE.Shape();
    s.moveTo(-W / 2, 0); s.lineTo(-R, 0); s.lineTo(-R, SP); s.absarc(0, SP, R, Math.PI, 0, true); s.lineTo(R, 0); s.lineTo(W / 2, 0); s.lineTo(W / 2, T); s.lineTo(-W / 2, T); s.closePath();
    put(mats.granite, worldUV(new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false, curveSegments: LITE ? 10 : 24 }).translate(0, 0, -D / 2), 1, 1), m);
    put(mats.brick, new THREE.CylinderGeometry(R - 0.03, R - 0.03, D - 1.4, LITE ? 12 : 28, 1, true, -Math.PI / 2, Math.PI).scale(-1, 1, 1).rotateX(-Math.PI / 2).translate(0, SP, 0), m);
    for (const e of [1, -1]) {
      const f = (e * D) / 2;
      const ring = new THREE.Shape(); ring.absarc(0, 0, R + 0.75, 0, Math.PI); ring.absarc(0, 0, R, Math.PI, 0, true); // 홍예돌
      put(mats.smooth, new THREE.ExtrudeGeometry(ring, { depth: 0.16, bevelEnabled: false, curveSegments: 20 }).translate(0, SP, e > 0 ? f : f - 0.16), m);
      box(mats.smooth, m, 0.8, 1.25, 0.5, 0, SP + R + 0.4, f);
      for (const q of [1, -1]) { // 홍예 옆 기둥 한 쌍씩
        for (const k of [0, 0.72]) { const cx = q * (R + 0.42 + k); box(mats.smooth, m, 0.68, 2.5, 0.6, cx, 1.25, f + e * 0.2); cyl(mats.smooth, m, 0.23, 0.27, 4.1, cx, 2.5, f + e * 0.25, LITE ? 8 : 14); box(mats.smooth, m, 0.66, 0.36, 0.62, cx, 6.78, f + e * 0.22); }
        box(mats.smooth, m, 1.75, 0.45, 0.9, q * (R + 0.78), 7.2, f + e * 0.1);
        if (!LITE) for (let i = 0; i < 15; i++) box(mats.smooth, m, i % 2 ? 0.75 : 1.15, 0.62, 0.12, q * (W / 2 - (i % 2 ? 0.34 : 0.54)), 0.4 + i * 0.77, f + e * 0.05); // 귀돌
      }
      plane(e > 0 ? mats.signKo : mats.signHan, m, 4.4, 0.83, 0, 11.07, f + e * 0.31, e > 0 ? 0 : Math.PI);
      box(mats.smooth, m, 4.7, 0.95, 0.28, 0, 11.07, f + e * 0.14);
    }
    box(mats.smooth, m, W + 0.9, 0.4, D + 0.9, 0, T + 0.12, 0);
    box(mats.smooth, m, W + 0.5, 0.22, D + 0.5, 0, T - 0.25, 0);
    const y = T + 0.32;
    for (const e of [1, -1]) {
      box(mats.smooth, m, W - 1.2, 0.2, 0.42, 0, y + 1.05, e * (D / 2 + 0.05)); box(mats.smooth, m, 0.42, 0.2, D - 1.2, e * (W / 2 + 0.05), y + 1.05, 0);
      for (let i = 0; i < 17; i++) cyl(mats.smooth, m, 0.11, 0.15, 0.96, -4.55 + (9.1 * i) / 16, y, e * (D / 2 + 0.05), 6);
      for (let i = 0; i < 7; i++) cyl(mats.smooth, m, 0.11, 0.15, 0.96, e * (W / 2 + 0.05), y, -2.1 + 0.7 * i, 6);
      for (const q of [1, -1]) { const px = q * (W / 2 - 0.25), pz = e * (D / 2 - 0.25); box(mats.granite, m, 1.3, 1.45, 1.3, px, y + 0.72, pz); box(mats.smooth, m, 1.6, 0.22, 1.6, px, y + 1.5, pz); put(mats.smooth, new THREE.SphereGeometry(0.4, 12, 8).translate(px, y + 1.98, pz), m); }
    }
    // 영은문 주초: 문 앞(도심 쪽)에 남은 돌기둥 둘
    for (const e of [1, -1]) { const c = Math.cos(a), n = Math.sin(a), u = e * 4.1, v = 13, X = x + c * u - n * v, Z = z + n * u + c * v, q = frame(X, H(X, Z), Z, a); box(mats.old, q, 2, 1.8, 2, 0, 0.1, 0); put(mats.old, new THREE.CylinderGeometry(0.72, 0.88, 4.2, 8).rotateY(Math.PI / 8).translate(0, 3.1, 0), q); }
  }

  // ── 동상: 돌 대좌 위 청동상. arm 은 든 팔
  function figure(m, x, y, z, s, skirt) {
    const p = (g) => put(mats.bronze, g.scale(s, s, s).translate(x, y, z), m);
    p(new THREE.CylinderGeometry(0.17, skirt ? 0.42 : 0.27, 1.05, 10).translate(0, 0.52, 0)); p(new THREE.CylinderGeometry(0.21, 0.18, 0.55, 10).translate(0, 1.2, 0)); p(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.64, 0));
    p(new THREE.CylinderGeometry(0.05, 0.07, 0.66, 6).translate(0, 0.33, 0).rotateZ(-0.35).translate(0.2, 1.38, 0)); p(new THREE.CylinderGeometry(0.06, 0.05, 0.62, 6).translate(0, -0.31, 0).rotateZ(-0.2).translate(-0.22, 1.42, 0));
    p(boxAt(0.3, 0.2, 0.03, 0.48, 2.05, 0));
  }
  for (const [x, z, h, s, sk] of [[-2579.5, -2400, 3.6, 1.9, 0], [-2657, -2480, 2.8, 1.8, 1]]) {
    const m = frame(x, H(x, z), z, 0.88 + Math.PI);
    box(mats.smooth, m, 4.2, 0.8, 4.2, 0, 0, 0); box(mats.granite, m, 1.9, h, 1.9, 0, 0.4 + h / 2, 0); box(mats.smooth, m, 2.2, 0.25, 2.2, 0, 0.5 + h, 0);
    figure(m, 0, 0.6 + h, 0, s, sk);
  }

  // ── 3·1독립선언기념탑: 계단 단, 흰 대좌 위 군상, 뒤에 낮은 부조벽
  {
    const x = -2641, z = -2499, m = frame(x, H(x, z), z, 0.88 + Math.PI);
    [[17, 13, 0.2], [15, 11, 0.45], [13, 9, 0.7]].forEach(([w, d, y]) => box(mats.smooth, m, w, 1.2, d, 0, y - 0.6 + 0.1, 0));
    box(mats.granite, m, 2.6, 5, 2.4, 0, 3.2, 0.6); box(mats.smooth, m, 3, 0.35, 2.8, 0, 5.8, 0.6);
    for (const [u, v, s] of [[0, 0.7, 1.75], [-0.75, 0.3, 1.45], [0.75, 0.2, 1.5], [0.1, 1.4, 1.25]]) figure(m, u, 5.95, v, s, u < 0);
    for (const e of [1, -1]) { box(mats.granite, m, 5, 2.9, 0.7, e * 4, 2.2, -2.8); plane(mats.relief, m, 4.4, 1.9, e * 4, 2.4, -2.42); }
  }

  // ── 순국선열추념탑: 지도 윤곽대로 휜 부조벽 + 가운데 22.3m 탑
  {
    const cx = -2780.5, cz = -2441.6, hs = MEMORIAL.map((p) => H(p[0], p[1])), lo = Math.min(...hs), y = H(cx, cz), m = frame(cx, y, cz, -Math.PI / 2);
    const wg = new THREE.ExtrudeGeometry(new THREE.Shape(MEMORIAL.map(([u, v]) => new THREE.Vector2(u, -v))), { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2), wp = wg.attributes.position;
    for (let i = 0; i < wp.count; i++) wp.setY(i, wp.getY(i) > 0.5 ? H(cx + 6, wp.getZ(i)) + 5 : lo - 0.5); // 벽 윗선은 비탈을 따라
    put(mats.granite, worldUV(wg, 1, 1));
    const face = MEMORIAL.filter(([u, v]) => u > -2777.8 && u < -2771.9 && v > -2460 && v < -2426.5 && Math.abs(v + 2441.7) > 3).sort((p, q) => p[1] - q[1]);
    for (let i = 0; i + 1 < face.length; i++) {
      const [p, q] = [face[i], face[i + 1]], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > 5) continue;
      const g = new THREE.PlaneGeometry(l, 2.4), t = g.attributes.uv; for (let k = 0; k < t.count; k++) t.setX(k, (p[1] + t.getX(k) * l) / 9.6);
      put(mats.relief, g, frame((p[0] + q[0]) / 2 + 0.14, H(cx + 6, (p[1] + q[1]) / 2) + 2.9, (p[1] + q[1]) / 2, Math.atan2(q[1] - p[1], q[0] - p[0])));
    }
    put(mats.smooth, new THREE.CylinderGeometry(1.35, 2.5, 22.3, 4).rotateY(Math.PI / 4).scale(1, 1, 0.75).translate(0, 11.15, -0.6), m);
    for (const e of [1, -1]) put(mats.granite, new THREE.CylinderGeometry(0.45, 1.2, 19, 4).rotateY(Math.PI / 4).translate(e * 1.9, 9.5, -0.9), m);
    const fl = LITE ? 3 : 7; // 태극기 돋을새김을 층층이
    for (let i = 0; i < fl; i++) { const h = 6.6 + (i * 14) / fl, w = 2.5 - h * 0.052, n = new THREE.PlaneGeometry(w, w * 0.62); put(mats.flagStone ??= M('FlagStone', { map: canvasTex(192, 128, (g) => drawFlag(g, 0, 0, 192, true)) }), n.rotateX(-0.036).translate(0, h, 1.36 - h * 0.0275), m); }
    box(mats.smooth, m, 7, 1.4, 4, 0, 0, 4); box(mats.granite, m, 2.4, 1, 0.9, 0, 1.2, 4.6); // 분향단
  }

  // ── 벽돌 건물: 앞뒤 벽은 창 칸 무늬, 맞배 박공 + 잿빛 지붕, monitor 는 지붕 위 채광창
  function block([x, z, w, d, a], floors, { flip = false, tex = mats.cell, monitor = 0, rise = d * 0.3, eave = floors * STOREY } = {}) {
    if (flip) a += Math.PI;
    const [lo, hi] = base(x, z, w, d, a), m = frame(x, hi + 0.35, z, a), skirt = hi - lo + 1.2;
    box(mats.trim, m, w + 0.3, skirt, d + 0.3, 0, -skirt / 2 + 0.05, 0);
    for (const [L, off0, ry] of [[w, d / 2, 0], [w, d / 2, Math.PI], [d, w / 2, Math.PI / 2], [d, w / 2, -Math.PI / 2]]) {
      const g = new THREE.PlaneGeometry(L, eave), n = Math.max(1, Math.round(L / BAY)), t = g.attributes.uv;
      for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * n, t.getY(i) * floors);
      put(tex, g.translate(0, eave / 2, off0).rotateY(ry), m);
    }
    roof(m, 0, 0, w, d, eave, rise);
    if (monitor) { const mw = w * monitor, md = Math.min(2.6, d * 0.26), y = eave + rise * 0.72; box(mats.dark, m, mw, rise * 0.28 + 0.7, md, 0, y + rise * 0.14 + 0.35, 0); roof(m, 0, 0, mw, md + 0.3, y + rise * 0.28 + 0.7, 0.55, true); }
    box(mats.trim, m, w + 0.16, 0.22, d + 0.16, 0, eave - 0.25, 0);
    return m;
  }
  function roof(m, x, z, w, d, y, r, noGable) {
    const o = noGable ? 0.2 : 0.55, k = r / (d / 2), l = Math.hypot(d / 2 + o, (d / 2 + o) * k), an = Math.atan(k);
    for (const e of [1, -1]) put(mats.slate, boxAt(w + o * 2, 0.16, l, 0, 0, 0).rotateX(e * an).translate(x, y + r - ((d / 2 + o) * k) / 2 + 0.06, z + (e * (d / 2 + o)) / 2), m);
    if (!noGable) for (const e of [1, -1]) { const X = x + (e * w) / 2, p = [X, y, z + (e * d) / 2, X, y, z - (e * d) / 2, X, y + r, z]; put(mats.brick, buf(p, [p[2], y, p[5], y, z, y + r]), m); }
  }
  const front = (m, d, w, y, h) => plane(mats.flag, m, w, h, 0, y, d / 2 + 0.12);
  block(RECTS.b9, 2, { monitor: 0.8 }); block(RECTS.b10, 2, { monitor: 0.8 }); block(RECTS.b12, 2, { monitor: 0.8 });
  front(block(RECTS.b11, 2, { monitor: 0.85, rise: 3.6 }), RECTS.b11[3], 7.2, 4, 4.8); // 옥사 벽에 걸린 큰 태극기
  block(RECTS.center, 2, { monitor: 0.5 }); block(RECTS.link, 1); block(RECTS.work, 2, { monitor: 0.7 });
  block(RECTS.women, 1, { monitor: 0.7 }); block(RECTS.womenwork, 1); block(RECTS.hansen, 1);
  { const m = block(RECTS.kitchen, 1, { tex: mats.arch, eave: 4.4 }); box(mats.brick, m, 1.5, 11, 1.5, 15, 5.5, 0); box(mats.trim, m, 1.8, 0.3, 1.8, 15, 11, 0); }
  { // 보안과 청사(전시관): 앞으로 나온 박공 현관
    const [x, z, w, d, a] = RECTS.main, m = block([x, z, w, d - 3, a], 2, { flip: true, tex: mats.arch, rise: 3.6, eave: 8.4 }), f = (d - 3) / 2;
    box(mats.brick, m, 8.6, 9.4, 2.4, 0, 4.7, f + 1.1);
    const p = new THREE.Shape([[-4.6, 0], [4.6, 0], [0, 3.1]].map((q) => new THREE.Vector2(...q)));
    put(mats.brick, worldUV(new THREE.ExtrudeGeometry(p, { depth: 6, bevelEnabled: false }).translate(0, 9.4, f - 3.7), 1, 1), m);
    for (const e of [1, -1]) put(mats.slate, boxAt(5.9, 0.18, 6.6, 0, 0, 0).rotateZ(-e * 0.593).translate(e * 2.4, 11.02, f - 0.7), m);
    for (const u of [-2.6, 0, 2.6]) { const g = new THREE.PlaneGeometry(2.4, 3.3), t = g.attributes.uv; for (let i = 0; i < 4; i++) t.setXY(i, 0.22 + t.getX(i) * 0.56, 0.12 + t.getY(i) * 0.76); put(mats.arch, g.translate(u, 6.9, f + 2.34), m); }
    box(mats.trim, m, 3.6, 3.8, 0.3, 0, 1.9, f + 2.4); box(mats.dark, m, 2.4, 3, 0.36, 0, 1.5, f + 2.42); box(mats.trim, m, 8.9, 0.3, 2.7, 0, 4.6, f + 1.2);
    for (let i = 0; i < 3; i++) box(mats.smooth, m, 5 + i, 0.3, 1 + i * 0.5, 0, -0.1 - i * 0.14, f + 2.8 + i * 0.25);
  }

  // ── 담: 붉은 벽돌 + 흰 갓. 땅을 따라 계단처럼
  function wall(p, q, h, th = 0.7, mat = mats.brick, cap = mats.trim) {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / 6)), a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    for (let i = 0; i < n; i++) {
      const P = (t) => [p[0] + ((q[0] - p[0]) * t) / n, p[1] + ((q[1] - p[1]) * t) / n], A = P(i), B = P(i + 1), g = [H(...A), H(...B)], top = Math.max(...g) + h, bot = Math.min(...g) - 0.8, m = frame((A[0] + B[0]) / 2, 0, (A[1] + B[1]) / 2, a);
      box(mat, m, L / n + 0.08, top - bot, th, 0, (top + bot) / 2, 0);
      if (cap) box(cap, m, L / n + 0.1, 0.22, th + 0.25, 0, top + 0.1, 0);
      if (h > 3.5 && !LITE) box(mat, m, 0.6, h * 0.8, th + 0.7, 0, bot + 0.8 + h * 0.4, 0);
    }
  }
  const along = (p, q, s) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + ((q[0] - p[0]) * s) / l, p[1] + ((q[1] - p[1]) * s) / l]; };
  const E0 = WALL[WALL.length - 1], E1 = [-2782.7, -2609.5], g0 = along(E0, E1, 15), g1 = along(E0, E1, 34); // 정문 자리
  for (let i = 0; i + 1 < WALL.length; i++) {
    const p = WALL[i], q = WALL[i + 1];
    if (q === E0) { wall(g0, E0, 4.5); continue; }
    if (q[0] === -2779.1) continue;
    wall(p, q, 4.5);
  }
  wall(g1, E1, 4.5);
  FENCES.forEach((F) => F.forEach((p, i) => { if (i) wall(F[i - 1], p, 1.3, 0.12, mats.wood, null); }));
  { // 정문(박공벽 + 무지개 쇠문)과 팔각 망루. 바깥(+z)은 북동쪽
    const a = Math.atan2(E1[1] - E0[1], E1[0] - E0[0]), c = along(E0, E1, 21.5), t = along(E0, E1, 30.8), y = H(...c), m = frame(c[0], y, c[1], a), out = -Math.sin(a) > 0 ? 1 : -1, D = 5;
    const s = new THREE.Shape([[-6.5, -1], [6.5, -1], [6.5, 5.6], [5.6, 7.6], [0, 10.2], [-5.6, 7.6], [-6.5, 5.6]].map((q) => new THREE.Vector2(...q)));
    put(mats.brick, worldUV(new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false }).translate(0, 0, -D / 2), 1, 1), m);
    for (const e of [1, -1]) for (const [x0, y0, x1, y1] of [[0, 10.2, 5.6, 7.6], [5.6, 7.6, 6.5, 5.6]]) { const l = Math.hypot(x1 - x0, y1 - y0); put(mats.trim, boxAt(l + 0.15, 0.3, D + 0.7, 0, 0, 0).rotateZ(-e * Math.atan2(y0 - y1, x1 - x0)).translate((e * (x0 + x1)) / 2, (y0 + y1) / 2 + 0.12, 0), m); }
    for (const e of [1, -1]) {
      const f = (e * D) / 2, ar = (r) => { const q = new THREE.Shape(); q.moveTo(-r, 0); q.lineTo(-r, 2.7); q.absarc(0, 2.7, r, Math.PI, 0, true); q.lineTo(r, 0); q.closePath(); return q; };
      for (const [r, mat, th] of [[2.35, mats.smooth, 0.12], [1.9, mats.steel, 0.2]]) put(mat, new THREE.ExtrudeGeometry(ar(r), { depth: th, bevelEnabled: false }).translate(0, 0, e > 0 ? f : f - th), m);
      for (const u of [-0.8, 0, 0.8]) box(mats.trim, m, 0.36, 1.9, 0.1, u, 6.9, f + e * 0.03);
      for (const u of [-3.9, 3.9]) box(mats.steel, m, 1.1, 2.2, 0.16, u, 1.1, f + e * 0.04);
    }
    const w = frame(t[0], H(...t), t[1], a);
    box(mats.brick, w, 4.2, 6.2, 4.2, 0, 2.4, 0); box(mats.trim, w, 4.5, 0.25, 4.5, 0, 5.55, 0);
    put(mats.brick, worldUV(new THREE.CylinderGeometry(1.95, 2.05, 7.2, 8).toNonIndexed(), 1, 1).rotateY(Math.PI / 8).translate(0, 9.2, 0), w);
    put(mats.trim, new THREE.CylinderGeometry(2.2, 2.2, 0.35, 8).rotateY(Math.PI / 8).translate(0, 12.9, 0), w);
    for (let i = 0; i < 8; i++) { const k = new THREE.Matrix4().multiplyMatrices(w, new THREE.Matrix4().makeRotationY((i * Math.PI) / 4)); box(mats.trim, k, 0.95, 1.7, 0.12, 0, 11.2, 1.86); box(mats.glassDark ??= M('TowerWin', { color: '#2a3640', emissive: '#ffd08a', emissiveIntensity: 0 }), k, 0.75, 1.5, 0.14, 0, 11.2, 1.88); }
    void out;
  }
  { // 사형장: 높은 벽돌담 안 작은 목조 건물
    const [x, z, w, d, a] = RECTS.exec, c = Math.cos(a), s = Math.sin(a), k = (u, v) => [x + c * u - s * v, z + s * u + c * v], P = [k(-w / 2, -d / 2), k(w / 2, -d / 2), k(w / 2, d / 2), k(-w / 2, d / 2)];
    P.forEach((p, i) => wall(p, P[(i + 1) % 4], 4.8, 0.5));
    const m = frame(x, base(x, z, 10, 6, a)[1] + 0.3, z, a);
    box(mats.trim, m, 11, 1, 7, 0, -0.4, 0); box(mats.wood, m, 10.4, 3.4, 6.2, 0, 1.7, 0); roof(m, 0, 0, 10.4, 6.2, 3.4, 1.9);
    for (const u of [-3.4, 0, 3.4]) for (const e of [1, -1]) box(mats.dark, m, 1.4, 1.4, 0.1, u, 1.9, e * 3.12);
  }
  { // 격벽장: 부채꼴 운동장. 꼭지에서 바깥 둥근 벽까지 칸막이
    const tip = [-2832.6, -2536], arc = EXERCISE.slice(1, 12);
    EXERCISE.forEach((p, i) => wall(p, EXERCISE[(i + 1) % EXERCISE.length], 2.4, 0.35));
    arc.forEach((p, i) => { if (i && i < arc.length - 1) wall(along(tip, p, 4), p, 2.4, 0.3); });
  }
  { // 독립관: 정면 여섯 칸 한옥, 팔작지붕
    const [x, z, w, d, a0] = RECTS.dokripgwan, a = a0 + Math.PI, [lo, hi] = base(x, z, w, d, a), m = frame(x, hi + 0.2, z, a), W = w - 4.4, D = d - 5, P = 1.1, CH = 3.7, n = 6;
    box(mats.granite, m, W + 3.2, P + hi - lo + 1, D + 3.2, 0, (P - (hi - lo) - 1) / 2, 0);
    for (const u of [-4.5, 4.5]) for (let i = 0; i < 4; i++) box(mats.smooth, m, 2.6, 0.3, 1.7 - i * 0.4, u, 0.14 + i * 0.27, D / 2 + 2.4 - i * 0.2);
    for (let i = 0; i <= n; i++) for (const e of [1, -1]) cyl(mats.column, m, 0.24, 0.27, CH, -W / 2 + (W * i) / n, P, (e * D) / 2, LITE ? 6 : 12);
    for (let j = 1; j < 4; j++) for (const e of [1, -1]) cyl(mats.column, m, 0.24, 0.27, CH, (e * W) / 2, P, -D / 2 + (D * j) / 4, LITE ? 6 : 12);
    for (const e of [1, -1]) {
      for (let i = 0; i < n; i++) { const g = new THREE.PlaneGeometry(W / n - 0.5, CH - 0.5), t = g.attributes.uv; for (let k = 0; k < 4; k++) t.setX(k, t.getX(k) * 2); put(mats.lattice, g.translate(0, P + CH / 2 - 0.15, D / 2 - 0.1).translate(-W / 2 + (W * (i + 0.5)) / n, 0, 0).rotateY(e > 0 ? 0 : Math.PI), m); }
      box(mats.trim, m, 0.2, CH - 0.3, D - 0.4, e * (W / 2 - 0.1), P + CH / 2 - 0.1, 0);
      box(mats.beam, m, W + 0.7, 0.55, 0.4, 0, P + CH - 0.1, (e * D) / 2); box(mats.beam, m, 0.4, 0.55, D + 0.5, (e * W) / 2, P + CH - 0.1, 0);
      box(mats.beam, m, W + 0.9, 0.4, 0.8, 0, P + CH + 0.45, (e * D) / 2);
    }
    const y = P + CH + 0.75, Wi = w - d * 0.86, r = roofGeometry({ We: w, De: d, Wi, Di: 0, yOut: y, yIn: y + 5, lift: 1.1, pow: 1.7, thick: 0.45, segA: LITE ? 8 : 16, segS: LITE ? 4 : 8 });
    put(mats.roof, r.top, m); put(mats.under, r.under, m); put(mats.eave, r.fascia, m); put(mats.ridge, r.hips, m);
    box(mats.ridge, m, Wi + 0.6, 1, 0.7, 0, y + 5.3, 0); box(mats.dark, m, 3, 0.9, 0.14, 0, P + CH + 0.3, D / 2 + 0.5);
  }

  for (const [mat, geos] of bins) {
    const flat = geos.map((g) => { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); for (const k of Object.keys(g.attributes)) if (!/^(position|normal|uv)$/.test(k)) g.deleteAttribute(k); return g; });
    const o = new THREE.Mesh(mergeGeometries(flat), mat);
    o.name = mat.name;
    o.castShadow = !LITE && !/Yard|Pave|Lawn|Water/.test(mat.name);
    o.receiveShadow = !LITE;
    root.add(o);
  }
  // ── 나무: 소나무와 활엽수
  const T = getBotanicalTreeTemplates(), tm = getBotanicalMaterials(), d = new THREE.Object3D(), kinds = [[], []];
  const rnd = (i, s) => { const q = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return q - Math.floor(q); };
  TREES.forEach(([x, z, k], i) => { if (!(LITE && i % 3)) kinds[k].push([x, H(x, z), z, (k ? 0.85 : 1.15) + rnd(i, 3) * 0.45, rnd(i, 4) * 6.28]); });
  [T.urbanZelkova, T.mountainPine].forEach((g, k) => {
    if (!kinds[k].length) return;
    const im = new THREE.InstancedMesh(g, tm.heroMat || tm.forestMat, kinds[k].length);
    kinds[k].forEach(([x, y, z, s, r], i) => { d.position.set(x, y - 0.1, z); d.rotation.set(0, r, 0); d.scale.setScalar(s); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    im.name = 'IpTrees_' + k;
    im.userData.sharedTreeAsset = true;
    im.castShadow = !LITE;
    im.computeBoundingSphere();
    root.add(im);
  });
  return {
    root,
    setNight(b) {
      mats.granite.emissiveIntensity = 0.34 * b; mats.smooth.emissiveIntensity = 0.2 * b; mats.signKo.emissiveIntensity = mats.signHan.emissiveIntensity = 0.5 * b;
      mats.brick.emissiveIntensity = 0.035 * b; mats.cell.emissiveIntensity = 0.35 * b; mats.arch.emissiveIntensity = 0.8 * b; mats.lattice.emissiveIntensity = 0.6 * b; mats.beam.emissiveIntensity = 0.3 * b; mats.flag.emissiveIntensity = 0.06 * b; mats.bronze.emissiveIntensity = 0.3 * b; mats.glassDark.emissiveIntensity = 1.2 * b;
    }
  };
}
