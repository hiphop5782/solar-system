// 종묘: 정전·영녕전·재궁·전사청·향대청 일대를 OSM 실제 윤곽 자리에 다시 지음 (모델 로컬 m)
//  - 옛것: 상가 상자로 바뀐 전각들과, 정전 월대 위에 얹혀 있던 지도에 없는 큰 전각·흰 판
//  - 제례 공간이라 단청 없이 붉은 기둥 + 뇌록 도리, 맞배지붕, 뒤·옆은 전돌벽
// 배치 자료는 data/jongmyo.js (tools/seoul/jongmyo/build.py), © OpenStreetMap contributors (ODbL)
import { TV_BROWSER } from './tv-remote.js?v=375';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex, stoneTex, tileTex, rafterTex, eaveTex, latticeTex, boxAt, worldUV } from './gwanghwamun-gate.js?v=375';
import { makeGroundSampler, bakseokTex, gravelTex, ensureIndexed } from './gyeongbokgung.js?v=375';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=375';
import { HALLS, COURT_WALLS, COURTS, RING_WALL, PRECINCT, TREES } from './data/jongmyo.js?v=375';

const LITE = TV_BROWSER;
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };

// 사당 두 채: 자리·방향, 마당 높이 L, 가운데 채와 양옆 낮은 채, 월대(u0,u1,v0,v1)
const SHRINES = [
  { cx: 507, cz: -2642, a: 0.396, L: 0.8, main: [0.7, 73.8, 0.1, 14.8, 19], wings: [[-41, 9.8, 1.2, 12.4, 3], [41.7, 8.4, 1.2, 12.4, 3]], colH: 4.6, rise: 5, low: [-56.5, 53.4, 60], up: [-46.4, 46.2, 16.4], steps: [-28, -1, 25], back: -9.6, gate: 68 },
  { cx: 399.2, cz: -2757.7, a: 0.504, L: 5.5, main: [0, 17, 0, 17.6, 4], wings: [[-19.2, 21.6, 0, 16.2, 6], [19.2, 21.6, 0, 16.2, 6]], colH: 4.3, rise: 5.2, low: [-32, 32, 43], up: [-30.5, 30.5, 17.6], steps: [-7, -1, 5], back: -11, gate: 52 }
];
const JAEGUNG_Y = -2.9;

function brickTex() { // 전돌벽: 아래 장대석, 위 잿빛 벽돌. 4m
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(23);
    g.fillStyle = '#b3aea3'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 12) for (let x = (y / 12) % 2 ? -16 : 0; x < w; x += 32) { const l = 104 + r() * 30; g.fillStyle = `rgb(${l + 6},${l + 2},${l - 4})`; g.fillRect(x + 1, y + 1, 30, 10); }
  });
}
function doorTex() { // 신실 널문: 짙은 석간주 판문 두 짝
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#5a1f17'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(20,6,4,.45)'; g.fillRect(x, 0, 2, h); }
    g.fillStyle = '#3d130e'; for (const y of [0, 38, 84, 120]) g.fillRect(0, y, w, 8);
    g.fillRect(w / 2 - 3, 0, 6, h);
  });
}

export function clearOldJongmyo(model, cutTriangles) {
  cutTriangles(model, /Bldgs|Roofs|Rooftop|PalaceHalls|Landmarks/, (x, y, z) => x > 280 && x < 752 && z > -2936 && z < -2316 && (inside(PRECINCT, x, z) || Math.hypot(x - 579.1, z - -2861.7) < 6)); // 뒤의 것은 담 위의 북쪽 문
  // 구역 경계에 걸친 옛 흰 판·전각
  cutTriangles(model, /PalaceHalls|Landmarks/, (x, y, z) => x > 455 && x < 620 && z > -2645 && z < -2570);
}

// 볼록 다각형 안쪽을 삼각형을 잘라 가며 정확히 파냄 (지형 삼각형이 커서 통째로 지우면 구멍이 커짐)
function clipOut(model, nameRe, polys) {
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert(), v = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.overlay || !nameRe.test(o.name || '')) return;
    const geo = o.geometry, mask = geo.userData.urbanMask, extraMask = [], names = Object.keys(geo.attributes), at = names.map((n) => geo.attributes[n]), pos = geo.attributes.position, rel = inv.clone().multiply(o.matrixWorld);
    const index = geo.index, n = index ? index.count : pos.count, groups = geo.groups.length ? geo.groups : [{ start: 0, count: n, materialIndex: 0 }];
    const extra = at.map(() => []), idx = [], ng = [];
    let next = pos.count, hit = false;
    const vert = (i) => { v.fromBufferAttribute(pos, i).applyMatrix4(rel); return { i, x: v.x, z: v.z, a: null }; };
    const urban = (p) => p.m ?? (p.m = mask ? mask[p.i] : 0);
    const attr = (p) => p.a || (p.a = at.map((t) => { const q = []; for (let c = 0; c < t.itemSize; c++) q.push(t.getComponent(p.i, c)); return q; }));
    const id = (p) => { if (p.i < 0) { p.i = next++; p.a.forEach((q, k) => extra[k].push(...q)); extraMask.push(p.m); } return p.i; };
    const mix = (p, q, t) => { const A = attr(p), B = attr(q); return { i: -1, m: t < 0.5 ? urban(p) : urban(q), x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, a: A.map((s, k) => s.map((e, c) => e + (B[k][c] - e) * t)) }; };
    for (const gr of groups) {
      const s0 = idx.length;
      for (let k = gr.start; k < gr.start + gr.count; k += 3) {
        const tri = [0, 1, 2].map((c) => vert(index ? index.getX(k + c) : k + c));
        let parts = [tri];
        for (const P of polys) {
          const x = tri.map((p) => p.x), z = tri.map((p) => p.z), px = P.map((p) => p[0]), pz = P.map((p) => p[1]);
          if (Math.max(...x) < Math.min(...px) || Math.min(...x) > Math.max(...px) || Math.max(...z) < Math.min(...pz) || Math.min(...z) > Math.max(...pz)) continue;
          const area = P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), sg = Math.sign(area), out = [];
          for (let R of parts) {
            for (let e = 0; e < P.length && R.length > 2; e++) {
              const A = P[e], B = P[(e + 1) % P.length], side = (p) => sg * ((B[0] - A[0]) * (p.z - A[1]) - (B[1] - A[1]) * (p.x - A[0]));
              const I = [], O = [];
              for (let c = 0; c < R.length; c++) {
                const p = R[c], q = R[(c + 1) % R.length], sp = side(p), sq = side(q);
                (sp >= 0 ? I : O).push(p);
                if (sp >= 0 !== sq >= 0) { const m = mix(p, q, sp / (sp - sq)); I.push(m); O.push(m); }
              }
              if (O.length > 2) out.push(O);
              R = I;
            }
            if (R.length > 2) hit = true;
          }
          parts = out;
        }
        for (const R of parts) for (let c = 1; c < R.length - 1; c++) idx.push(id(R[0]), id(R[c]), id(R[c + 1]));
      }
      ng.push([s0, idx.length - s0, gr.materialIndex]);
    }
    if (!hit) return;
    const g = new THREE.BufferGeometry();
    names.forEach((nm, k) => {
      // 원래 자료형(정규화된 정수 색 등)을 그대로 지켜야 뒤에 도는 지형 색칠이 어긋나지 않음
      const t = at[k], b = new THREE.BufferAttribute(new t.array.constructor(next * t.itemSize), t.itemSize, t.normalized);
      for (let i = 0; i < pos.count; i++) for (let c = 0; c < t.itemSize; c++) b.setComponent(i, c, t.getComponent(i, c));
      extra[k].forEach((e, j) => b.setComponent(pos.count + Math.floor(j / t.itemSize), j % t.itemSize, e));
      g.setAttribute(nm, b);
    });
    Object.assign(g.userData, geo.userData);
    if (mask) { const k = new Uint8Array(next); k.set(mask); k.set(extraMask, pos.count); g.userData.urbanMask = k; } // 뒤 단계가 공원 땅을 초록으로 되돌릴 때 봄
    g.setIndex(idx);
    if (geo.groups.length) for (const q of ng) g.addGroup(...q);
    o.geometry = g;
  });
}

// part 0: 창덕궁 구역(정전·영녕전·재궁·전사청), 1: 을지로·종로 구역(외대문·향대청 일대)
export function buildJongmyo(model, part) {
  const root = new THREE.Group();
  root.name = 'JongmyoHero';
  const H = part ? makeGroundSampler(model, 380, -2479, 760, -2310, 5) : makeGroundSampler(model, 270, -2950, 760, -2481, 5);
  const rep = (t, r) => { t.repeat.set(1 / r, 1 / r); return t; };
  const M = (name, o) => new THREE.MeshStandardMaterial({ name: 'Jm' + name, roughness: 0.88, ...o });
  const stoneMap = rep(stoneTex(), 8), brick = rep(brickTex(), 4), lat = latticeTex(), door = doorTex();
  const DS = { side: THREE.DoubleSide };
  const mats = {
    stone: M('Stone', { map: stoneMap, emissive: '#ffcf96', emissiveMap: stoneMap, emissiveIntensity: 0 }), bak: M('Bakseok', { map: rep(bakseokTex(), 8), color: '#c4c0b6' }), yard: M('Yard', { map: rep(gravelTex(), 13) }),
    path: M('SpiritPath', { map: brick, color: '#8d8880' }), brick: M('Brick', { map: brick, emissive: '#ffcf96', emissiveMap: brick, emissiveIntensity: 0 }), plaster: M('Plaster', { color: '#ddd5c3' }),
    roof: M('Roof', { map: tileTex(), roughness: 0.65 }), under: M('Under', { map: rafterTex(), color: '#b9c4b4', ...DS }), eave: M('Eave', { map: eaveTex(), color: '#b8b4ae', ...DS }),
    ridge: M('Ridge', { color: '#dedace' }), tile: M('CapTile', { color: '#3b3f44', roughness: 0.7 }),
    column: M('Column', { color: '#7d2a1d', roughness: 0.6, emissive: '#c0401c', emissiveIntensity: 0 }), beam: M('Beam', { color: '#3f6a56', roughness: 0.7, emissive: '#3f6a56', emissiveIntensity: 0 }),
    board: M('Board', { color: '#6b2a1f', ...DS }), door: M('Door', { map: door, emissive: '#ff9a55', emissiveMap: door, emissiveIntensity: 0, ...DS }),
    lattice: M('Lattice', { map: lat, emissive: '#ffc27a', emissiveMap: lat, emissiveIntensity: 0, ...DS })
  };
  const bins = new Map();
  const put = (mat, geo, m) => { if (m) geo.applyMatrix4(m); if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(ensureIndexed(geo)); };
  const frame = (x, y, z, a) => new THREE.Matrix4().makeRotationY(-a).setPosition(x, y, z);
  const buf = (pos, uv) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };

  // 맞배지붕: 가로 w, 앞뒤 z0..z1, 처마 높이 y, 솟음 rise
  function gable(m, xc, w, zc, d, y, rise) {
    const N = LITE ? 3 : 6, prof = [], x0 = xc - w / 2, x1 = xc + w / 2, th = 0.28 + d * 0.012;
    for (let i = 0; i <= N; i++) { const s = i / N; prof.push([(d / 2) * (1 - s), y + rise * Math.pow(s, 1.28)]); }
    for (const e of [1, -1]) {
      const T = [[], []], U = [[], []];
      let run = 0;
      for (let i = 0; i < N; i++) {
        const [a, ya] = prof[i], [b, yb] = prof[i + 1], l = Math.hypot(a - b, yb - ya);
        for (const k of [0, 1]) {
          const o = k ? -th : 0, A = [x0, ya + o, zc + a * e], B = [x1, ya + o, zc + a * e], C = [x1, yb + o, zc + b * e], D = [x0, yb + o, zc + b * e];
          for (const q of (e > 0) !== !!k ? [A, B, C, A, C, D] : [B, A, D, B, D, C]) { T[k].push(...q); U[k].push(q[0] / 2, (run + (q[1] - o > ya + 1e-6 ? l : 0)) / 2); }
        }
        run += l;
      }
      put(mats.roof, buf(T[0], U[0]), m); put(mats.under, buf(T[1], U[1]), m);
      const ez = zc + (d / 2) * e;
      put(mats.eave, buf([x0, y, ez, x0, y - th, ez, x1, y, ez, x1, y, ez, x0, y - th, ez, x1, y - th, ez], [0, 1, 0, 0, w / 2, 1, w / 2, 1, 0, 0, w / 2, 0]), m);
    }
    for (const x of [x0, x1]) {
      const pos = [], uv = [], ix = x + (x === x0 ? 0.5 : -0.5);
      for (const e of [1, -1]) for (let i = 0; i < N; i++) { const [a, ya] = prof[i], [b, yb] = prof[i + 1]; pos.push(ix, y - 0.5, zc, ix, ya - 0.12, zc + a * 0.86 * e, ix, yb - 0.12, zc + b * 0.86 * e); uv.push(0, 0, 0, 0, 0, 0); }
      put(mats.board, buf(pos, uv), m);
      for (const e of [1, -1]) put(mats.ridge, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(prof.map(([a, b]) => new THREE.Vector3(x + (x === x0 ? 0.2 : -0.2), b + 0.12, zc + a * e))), 8, 0.12 + d * 0.009, 5), m);
    }
    const rh = 0.3 + d * 0.032;
    put(mats.ridge, boxAt(w - 0.2, rh, 0.3 + d * 0.016, xc, y + rise + rh * 0.3, zc), m);
    put(mats.tile, boxAt(w, 0.14, 0.42 + d * 0.016, xc, y + rise + rh * 0.8 + 0.05, zc), m);
  }
  const col = (m, x, z, y, h, r) => put(mats.column, new THREE.CylinderGeometry(r * 0.92, r, h, LITE ? 6 : 10, 1, true).translate(x, y + h / 2, z), m);
  const panel = (mat, m, x, y, z, w, h, n) => { const g = new THREE.PlaneGeometry(w, h).translate(x, y + h / 2, z), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * n); put(mat, g, m); };
  // 두꺼운 전돌벽: 뒤와 양옆
  const walls = (m, mat, xc, W, zb, zf, y, h, t = 0.5) => {
    put(mat, worldUV(boxAt(W, h, t, xc, y + h / 2, zb + t / 2), 1, 1), m);
    for (const e of [1, -1]) put(mat, worldUV(boxAt(t, h, zf - zb, xc + e * (W / 2 - t / 2), y + h / 2, (zb + zf) / 2), 1, 1), m);
  };

  // ── 작은 전각·문·행각
  function hall([x, z, w, d, a, kind], base) {
    const c = Math.cos(a), s = Math.sin(a), hs = [];
    for (const p of [-0.5, 0, 0.5]) for (const q of [-0.5, 0.5]) hs.push(H(x + c * p * w - s * q * d, z + s * p * w + c * q * d));
    const y0 = base ?? Math.max(...hs), low = Math.min(...hs, y0) - 1.5, m = frame(x, y0, z, a);
    const gate = kind.startsWith('gate'), big = kind === 'gate3' && d > 9;
    const W = w - 1.5, D = Math.max(1.5, d - (d > 7 ? 2.6 : 1.7)), plat = big ? 0.9 : gate ? 0.4 : 0.6;
    put(mats.stone, worldUV(boxAt(W + 1.2, plat + y0 - low, D + 1.2, 0, (plat - (y0 - low)) / 2, 0), 1, 1), m);
    const colH = big ? 4.2 : Math.min(3.4, 2.3 + D * 0.13), n = kind === 'gongsin' ? 16 : kind === 'gate3' ? 3 : Math.max(1, Math.round(W / 2.8)), r = 0.13 + D * 0.012;
    for (let i = 0; i <= n; i++) for (const e of gate ? [1, 0, -1] : [1, -1]) col(m, -W / 2 + (W * i) / n, (e * D) / 2, plat, colH, r);
    if (gate) for (let i = 0; i < n; i++) panel(mats.door, m, -W / 2 + (W * (i + 0.5)) / n, plat, 0, W / n - r * 2, colH - 0.5, 1);
    else {
      walls(m, kind === 'hall' ? mats.plaster : mats.brick, 0, W, -D / 2 - 0.1, D / 2 - 0.1, plat, colH - 0.2, 0.3);
      if (kind !== 'openW') for (let i = 0; i < n; i++) panel(kind === 'hall' ? mats.lattice : mats.door, m, -W / 2 + (W * (i + 0.5)) / n, plat + 0.15, D / 2 - 0.15, W / n - r * 2, colH - 0.6, kind === 'hall' ? 2 : 1);
    }
    for (const e of [1, -1]) put(mats.beam, boxAt(W + 0.5, 0.36, 0.26, 0, plat + colH - 0.1, (e * D) / 2), m);
    gable(m, 0, w + 0.6, 0, d + 0.6, plat + colH + 0.12, d * 0.27 + 0.35);
  }

  // ── 정전·영녕전
  function shrine(S) {
    const m = frame(S.cx, S.L, S.cz, S.a), c = Math.cos(S.a), s = Math.sin(S.a), loc = (u, v) => [S.cx + c * u - s * v, S.cz + s * u + c * v];
    const LOW = 0.9, UP = 1.75, F = 2.25, slab = (mat, u0, u1, v0, v1, top, h) => put(mat, worldUV(boxAt(u1 - u0, h, v1 - v0, (u0 + u1) / 2, top - h / 2, (v0 + v1) / 2), 1, 1), m);
    // 월대 두 단: 옆은 장대석, 위는 거친 박석, 가운데 신로는 전돌
    slab(mats.stone, S.low[0], S.low[1], S.back + 0.5, S.low[2], LOW - 0.06, 3);
    slab(mats.bak, S.low[0] + 0.6, S.low[1] - 0.6, S.back + 1, S.low[2] - 0.6, LOW, 0.3);
    slab(mats.stone, S.up[0], S.up[1], S.back + 0.8, S.up[2], UP - 0.06, 2);
    slab(mats.bak, S.up[0] + 0.5, S.up[1] - 0.5, S.back + 1, S.up[2] - 0.5, UP, 0.3);
    slab(mats.path, -2.4, 0.4, S.up[2] + 1.6, S.low[2], LOW + 0.03, 0.2);
    slab(mats.path, -2.4, 0.4, S.low[2] + 1.6, S.gate - 2.2, 0.05, 0.2);
    for (const [top, v, us] of [[UP, S.up[2], S.steps], [LOW, S.low[2], S.steps]]) for (const u of us) for (let i = 0; i < 4; i++) slab(mats.stone, u - 1.9, u + 1.9, v, v + 1.6 - i * 0.4, top - 0.85 + 0.21 * (i + 1), 0.4);
    // 가운데 높은 채 + 양옆 낮은 채: 앞 툇간은 트이고 안쪽에 널문
    for (const [k, [xc, w, zc, d, n]] of [S.main, ...S.wings].entries()) {
      const h = S.colH - (k ? 0.75 : 0), W = w - (k ? 0.6 : 0), zf = zc + d / 2 - 1.7, zi = zf - 3, zb = zc - d / 2 + 1.3, r = 0.3;
      slab(mats.stone, xc - w / 2 - 0.2, xc + w / 2 + 0.2, zb - 0.9, zf + 1.1, F, 1);
      for (let i = 0; i <= n; i++) { const x = xc - W / 2 + (W * i) / n; col(m, x, zf, F, h, r); if (!LITE) col(m, x, zi, F, h + 0.9, r); }
      for (let i = 0; i < n; i++) panel(mats.door, m, xc - W / 2 + (W * (i + 0.5)) / n, F + 0.1, zi - 0.05, W / n - r, h - 0.4, 1);
      put(mats.board, boxAt(W, 1.3, 0.12, xc, F + h + 0.3, zi - 0.08), m);
      walls(m, mats.brick, xc, W + 0.5, zb - 0.2, zi + 0.4, F, h + 0.4, 0.8);
      put(mats.beam, boxAt(W + 0.5, 0.5, 0.34, xc, F + h - 0.1, zf), m);
      put(mats.beam, boxAt(W + 0.5, 0.26, 0.5, xc, F + h + 0.28, zf), m);
      gable(m, xc, w + (k ? 0.2 : 1.4), zc, d + 1, F + h + 0.25, S.rise - (k ? 0.8 : 0));
    }
    return loc;
  }

  // ── 담: 돌·벽돌 몸통 + 기와 지붕
  function wall([x0, z0, x1, z1], h, floor, th = 0.8) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 5)), a = Math.atan2(z1 - z0, x1 - x0);
    for (let i = 0; i < n; i++) {
      const p = (t) => [x0 + ((x1 - x0) * t) / n, z0 + ((z1 - z0) * t) / n], [ax, az] = p(i), [bx, bz] = p(i + 1), hs = [H(ax, az), H(bx, bz)];
      const top = Math.max(...hs, floor ?? -99) + h, bot = Math.min(...hs, floor ?? 99) - 1.2, l = L / n + 0.06, m = frame((ax + bx) / 2, 0, (az + bz) / 2, a);
      put(mats.stone, worldUV(boxAt(l, top - h * 0.62 - bot, th + 0.1, 0, (top - h * 0.62 + bot) / 2, 0), 1, 1), m);
      put(mats.brick, worldUV(boxAt(l, h * 0.62, th, 0, top - h * 0.31, 0), 1, 1), m);
      for (const e of [1, -1]) put(mats.tile, boxAt(l, 0.12, th * 0.85, 0, 0, 0).rotateX(e * 0.55).translate(0, top + 0.18, e * th * 0.36), m);
      put(mats.ridge, boxAt(l, 0.2, 0.2, 0, top + 0.42, 0), m);
    }
  }

  if (!part) {
    // 마당 자리 지형을 파내고 평평한 마당을 깖 (높이 표본은 이미 떠 둠)
    const holes = COURTS.map((P, i) => {
      const S = SHRINES[i];
      if (!S) return P;
      const c = Math.cos(S.a), s = Math.sin(S.a), v = ([x, z]) => -(x - S.cx) * s + (z - S.cz) * c - S.back, out = [];
      P.forEach((p, k) => { const q = P[(k + 1) % P.length], a = v(p), b = v(q); if (a >= 0) out.push(p); if (a >= 0 !== b >= 0) { const t = a / (a - b), e = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; e.back = true; out.push(e); } });
      return out;
    });
    clipOut(model, /Terrain|Trails/, holes);
    holes.forEach((P, i) => {
      const y = SHRINES[i]?.L ?? JAEGUNG_Y, sh = new THREE.Shape(P.map(([x, z]) => new THREE.Vector2(x, -z)));
      put(mats.yard, new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y, 0));
      const e = P.filter((p) => p.back);
      if (e.length === 2) { // 뒤쪽 비탈을 받치는 돌 축대
        const L = Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]), n = Math.round(L / 5);
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, x = e[0][0] + (e[1][0] - e[0][0]) * t, z = e[0][1] + (e[1][1] - e[0][1]) * t, top = Math.max(y + 1, H(x, z) + 0.45);
          put(mats.stone, worldUV(boxAt(L / n + 0.06, top - y + 1.5, 0.9, 0, (top + y - 1.5) / 2, 0), 1, 1), frame(x, 0, z, Math.atan2(e[1][1] - e[0][1], e[1][0] - e[0][0])));
        }
      }
    });
    SHRINES.forEach(shrine);
    COURT_WALLS.forEach((L, i) => L.forEach((w) => wall(w, i === 2 ? 2.2 : 2.7, SHRINES[i]?.L ?? JAEGUNG_Y)));
  }
  const near = (P, x, z) => inside(P, x, z) || P.some((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.max(0, Math.min(1, ((x - p[0]) * (q[0] - p[0]) + (z - p[1]) * (q[1] - p[1])) / l / l)); return Math.hypot(p[0] + (q[0] - p[0]) * t - x, p[1] + (q[1] - p[1]) * t - z) < 3; });
  for (const h of HALLS[part]) {
    const i = part ? -1 : COURTS.findIndex((P) => near(P, h[0], h[1]));
    // 정전·영녕전 좌우에서 앞으로 뻗은 월랑은 월대 위에 섬
    const onStage = i >= 0 && i < 2 && (h[5] === 'openW' || h[5] === 'hall' || (h[5] === 'closed' && h[3] > 4.9));
    hall(h, i < 0 ? undefined : i === 2 ? JAEGUNG_Y : SHRINES[i].L + (onStage ? 1.7 : 0));
  }
  for (const w of RING_WALL[part]) wall(w, 3, undefined, 0.9);

  for (const [mat, geos] of bins) {
    const o = new THREE.Mesh(mergeGeometries(geos), mat);
    o.name = mat.name;
    o.castShadow = !LITE && !/Yard|Bakseok|Path/.test(mat.name);
    o.receiveShadow = !LITE;
    root.add(o);
  }
  // ── 숲: 참나무가 많고 소나무가 섞임
  const T = getBotanicalTreeTemplates(), tm = getBotanicalMaterials(), d = new THREE.Object3D(), kinds = [[], [], []];
  const rnd = (i, s) => { const q = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return q - Math.floor(q); };
  TREES[part].forEach(([x, z], i) => { if (LITE && i % 4) return; kinds[rnd(i, 1) < 0.22 ? 2 : rnd(i, 2) < 0.7 ? 0 : 1].push([x, H(x, z), z, 1.35 + rnd(i, 3) * 0.7, rnd(i, 4) * 6.28]); });
  [T.mountainOak, T.urbanZelkova, T.mountainPine].forEach((g, k) => {
    if (!kinds[k].length) return;
    const im = new THREE.InstancedMesh(g, tm.heroMat || tm.forestMat, kinds[k].length);
    kinds[k].forEach(([x, y, z, s, r], i) => { d.position.set(x, y - 0.1, z); d.rotation.set(0, r, 0); d.scale.setScalar(s); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    im.name = 'JmTrees_' + k;
    im.userData.sharedTreeAsset = true;
    im.castShadow = !LITE;
    im.computeBoundingSphere();
    root.add(im);
  });
  return { root, setNight(b) { mats.stone.emissiveIntensity = mats.brick.emissiveIntensity = 0.1 * b; mats.lattice.emissiveIntensity = 0.55 * b; mats.door.emissiveIntensity = 0.45 * b; mats.column.emissiveIntensity = 0.12 * b; mats.beam.emissiveIntensity = 0.3 * b; } };
}
