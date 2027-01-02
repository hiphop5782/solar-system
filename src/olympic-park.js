// 올림픽공원 (클로드): 흰 뚜껑·납작한 원통뿐이던 공원을 실제 배치대로 다시 지음
//   송파 청크: KSPO돔(열여섯 폭 막지붕) · 수영장 · 핸드볼경기장 · 올림픽홀 · 우리금융아트홀 · 벨로드롬 · 88잔디마당 · 나홀로나무 · 숲
//   잠실 청크: 세계평화의문 · 평화의광장 돌바닥 · 열주탈 기둥 · 만국기
// 좌표 = 청크 좌표(m, N서울타워 원점, z 남쪽+). 윤곽은 OpenStreetMap 기여자 © ODbL.
import { TV_BROWSER } from './tv-remote.js?v=376';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeGroundSampler } from './gyeongbokgung.js?v=376';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=376';

const LITE = TV_BROWSER;
const M = (name, color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ name, color, roughness, metalness, ...extra });
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

const LAWN = [[12067, 3469], [12043, 3511], [12036, 3541], [12034, 3569], [12007, 3583], [11976, 3603], [11961, 3656], [11993, 3697], [12050, 3709], [12105, 3689], [12154, 3647], [12180, 3592], [12181, 3551], [12173, 3511], [12140, 3473], [12100, 3460]];
const PLAZA = [[11331, 3579], [11337, 3558], [11369, 3556], [11390, 3564], [11408, 3579], [11418, 3603], [11418, 3618], [11410, 3643], [11398, 3656], [11366, 3673], [11353, 3657], [11233, 3701], [11113, 3745], [11098, 3703], [11085, 3668], [11202, 3625], [11264, 3603]];
const inside = (P, x, z) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  return c;
};

// (각도 a, 높이 단계 t) 로 정한 겉면을 격자로 짜는 도우미
function shell(na, nt, f) {
  const P = [], U = [], I = [];
  for (let j = 0; j <= nt; j++) for (let i = 0; i <= na; i++) { P.push(...f((i / na) * Math.PI * 2, j / nt)); U.push(i / na, j / nt); }
  const w = na + 1;
  for (let j = 0; j < nt; j++) for (let i = 0; i < na; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

// 땅을 따라 깔리는 판
function drape(P, H, step, lift) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const V = [], I = [], at = new Map();
  // 바깥 꼭짓점은 테두리 위로 당겨 톱니 없이 매끈하게
  const snap = (x, z) => {
    if (inside(P, x, z)) return [x, z];
    let bd = 1e9, r = [x, z];
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, az] = P[j], dx = P[i][0] - ax, dz = P[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), d = Math.hypot(ax + t * dx - x, az + t * dz - z); if (d < bd) { bd = d; r = [ax + t * dx, az + t * dz]; } }
    return r;
  };
  const id = (i, j) => { const k = i * 4096 + j; if (!at.has(k)) { const [x, z] = snap(x0 + i * step, z0 + j * step); at.set(k, V.length / 3); V.push(x, H(x, z) + lift, z); } return at.get(k); };
  for (let i = 0; i * step < x1 - x0; i++) for (let j = 0; j * step < z1 - z0; j++) {
    if (![[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].some(([a, b]) => inside(P, x0 + (i + a) * step, z0 + (j + b) * step))) continue;
    const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1);
    I.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

export function clearOldOlympicPark(model, cutTriangles) {
  cutTriangles(model, /Landmarks/, () => true); // 흰 돔 · 지도에 없는 파란 돔 · 언덕 위에 뜬 물판
  const R = [[12289, 3555, 74], [12215, 3368, 82], [12194, 3765, 57], [12299, 4056, 44], [12075, 3834, 48]];
  cutTriangles(model, /Bldgs|Roofs|Rooftop/, (x, y, z) => R.some(([a, b, r]) => Math.hypot(x - a, z - b) < r));
}

export function buildOlympicPark(model) {
  const root = new THREE.Group();
  root.name = 'OlympicParkHero';
  const H = makeGroundSampler(model, 11500, 2950, 12700, 4300, 10);
  const add = (geos, mat, name, shadow = true) => {
    const m = new THREE.Mesh(Array.isArray(geos) ? mergeGeometries(geos.map((g) => g.index ? g.toNonIndexed() : g)) : geos, mat);
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };
  const white = M('OlyMembrane', '#cfd3d3', 0.6, 0, { side: THREE.DoubleSide, emissive: '#cfe2ff', emissiveIntensity: 0 });
  const steel = M('OlySteel', '#8f979d', 0.4, 0.6);
  const stone = M('OlyStone', '#8f887c', 0.9);
  const glass = M('OlyGlass', '#33495a', 0.1, 0.85, { emissive: '#ffd6a0', emissiveIntensity: 0 });
  const steelG = [], stoneG = [], glassG = [];

  // 둥근 경기장 공통: 돌 기단 + 유리 띠 + 기둥 + 처마 테
  const drum = (x, z, r, wall, n) => {
    const g = Math.min(...[0, 1, 2, 3].map((k) => H(x + r * Math.cos(k * 1.57), z + r * Math.sin(k * 1.57)))), f = H(x, z);
    const y = Math.max(f, g) + 1.2;
    stoneG.push(new THREE.CylinderGeometry(r + 3, r + 5, y - g + 4, 64).translate(x, (y + g - 4) / 2, z));
    glassG.push(new THREE.CylinderGeometry(r - 2.5, r - 2.5, wall, 64, 1, true).translate(x, y + wall / 2, z));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      steelG.push(new THREE.BoxGeometry(1.8, wall, 0.9).rotateY(-a).translate(x + (r - 1.2) * Math.cos(a), y + wall / 2, z + (r - 1.2) * Math.sin(a)));
    }
    stoneG.push(new THREE.CylinderGeometry(r + 0.6, r - 0.6, 2.6, 64).translate(x, y + wall + 0.6, z));
    return y + wall + 1.9;
  };

  // KSPO돔: 열여섯 폭 막지붕. 폭마다 가운데가 처지고 이음매가 솟음, 꼭대기에 둥근 덮개
  const KX = 12289, KZ = 3555, KR = 68, ky = drum(KX, KZ, KR, 13, 48);
  add(shell(LITE ? 96 : 192, 14, (a, t) => {
    const r = (KR + 1.5) * (1 - t) + 5 * t, seam = Math.pow(Math.abs(Math.cos(a * 8)), 3), mid = Math.sin(Math.PI * Math.min(1, t * 1.02));
    return [KX + r * Math.cos(a), ky + 17 * (1 - Math.pow(1 - t, 1.75)) + (seam - 0.5) * 2.6 * mid, KZ + r * Math.sin(a)];
  }), white, 'OlyKspoRoof');
  for (let i = 0; i < 16; i++) { // 이음매 철선
    const a = (i / 16) * Math.PI * 2, pts = [];
    for (let k = 0; k <= 12; k++) { const t = k / 12, r = (KR + 1.5) * (1 - t) + 5 * t; pts.push(new THREE.Vector3(KX + r * Math.cos(a), ky + 17 * (1 - Math.pow(1 - t, 1.75)) + 1.45 * Math.sin(Math.PI * Math.min(1, t * 1.02)) + 0.15, KZ + r * Math.sin(a))); }
    steelG.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.35, 5));
  }
  steelG.push(new THREE.CylinderGeometry(4.5, 6, 2.6, 24).translate(KX, ky + 17.6, KZ));

  // 핸드볼경기장(남색 원뿔 지붕) · 올림픽홀(은색 낮은 돔)
  const navy = M('OlyNavyRoof', '#36506e', 0.5, 0.35, { side: THREE.DoubleSide }), silver = M('OlySilverRoof', '#a9b1b5', 0.4, 0.5, { side: THREE.DoubleSide });
  const ribbed = (x, z, r, y, h, n, pow) => shell(n * 4, 8, (a, t) => { const q = (r + 1) * (1 - t) + 0.6 * t; return [x + q * Math.cos(a), y + h * (1 - Math.pow(1 - t, pow)) + (Math.abs(Math.cos((a * n) / 2)) > 0.92 ? 0.5 : 0) * (1 - t), z + q * Math.sin(a)]; });
  add(ribbed(12194, 3765, 53, drum(12194, 3765, 53, 9, 36), 11, 24, 1.15), navy, 'OlyHandballRoof');
  const hy = drum(12299, 4056, 39, 9, 28);
  add(ribbed(12299, 4056, 39, hy, 9, 20, 2), silver, 'OlyHallRoof');

  // 수영장: 둥근 몸통 위로 큰 용마루가 지나는 지붕
  const sy = drum(12215, 3368, 64, 11, 44);
  add(shell(96, 10, (a, t) => { const q = 65.5 * (1 - t), u = q * Math.cos(a), v = q * Math.sin(a); return [12215 + u * 0.94 + v * 0.34, sy + 15 * (1 - Math.pow(Math.abs(v) / 65.5, 1.4)) * (1 - Math.pow(q / 65.5, 6)), 3368 - u * 0.34 + v * 0.94]; }), silver, 'OlySwimRoof');
  for (const v of [-18, 0, 18]) { // 지붕 위 큰 보 셋 (지붕 곡면을 따라 휨)
    const pts = [];
    for (let k = -12; k <= 12; k++) { const u = (k / 12) * Math.sqrt(64 * 64 - v * v), q = Math.hypot(u, v); pts.push(new THREE.Vector3(12215 + u * 0.94 + v * 0.34, sy + 0.5 + 15 * (1 - Math.pow(Math.abs(v) / 65.5, 1.4)) * (1 - Math.pow(q / 65.5, 6)), 3368 - u * 0.34 + v * 0.94)); }
    steelG.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.7, 5));
  }

  // 우리금융아트홀: 흰 돌 상자 + 유리 정면
  {
    const y = H(12075, 3834), a = -Math.atan2(70, 13) + Math.PI / 2, put = (g) => g.rotateY(a).translate(12076, y, 3834);
    stoneG.push(put(box(60, 17, 74, 0, 6, 0)), put(box(32, 11, 30, 0, 20, -10)));
    glassG.push(put(box(50, 10, 1, 0, 6, 37.2)), put(box(1, 8, 56, 30.2, 8, 0)));
    steelG.push(put(box(64, 1.2, 78, 0, 14.9, 0)));
  }

  // 벨로드롬: 기운 나무 트랙 + 안쪽 잔디 + 둘레 관중석
  {
    const cx = 11925, cz = 3814, y = H(cx, cz) + 0.6;
    const oval = (r0, y0, r1, y1) => shell(72, 2, (a, t) => { const p = r0 + (r1 - r0) * t, s = 1.36; return [cx + p * Math.cos(a), y + y0 + (y1 - y0) * t, cz + p * s * Math.sin(a) * (1 - 0.06 * Math.cos(2 * a))]; });
    add(oval(34, 0.6, 43, 4.6), M('OlyTrack', '#b98b5a', 0.6, 0, { side: THREE.DoubleSide }), 'OlyVeloTrack');
    add(oval(44, 5, 56, 11), M('OlyStands', '#a3a9ad', 0.8, 0, { side: THREE.DoubleSide }), 'OlyVeloStands');
    add([oval(56.2, 11.5, 56.2, -5), oval(43, 4.6, 44, 5)].map((g) => g.toNonIndexed()), M('OlyVeloWall', '#aaa294', 0.9, 0, { side: THREE.DoubleSide }), 'OlyVeloWall');
    add(oval(0, 0.6, 34, 0.6), M('OlyInfield', '#3a5f2c', 0.95, 0, { side: THREE.DoubleSide }), 'OlyVeloInfield', false);
  }
  add(steelG, steel, 'OlySteel');
  add(stoneG, stone, 'OlyStone');
  add(glassG, glass, 'OlyGlass');

  // 88잔디마당
  add(drape(LAWN, H, 5, 0.35), M('OlyLawn', '#33542a', 0.95), 'OlyLawn', false);

  // 나무: 길·물·건물을 피해 숲을 이루고, 몽촌토성 언덕과 잔디마당은 비움. 언덕 위엔 나홀로나무 하나
  const busy = new Set(), C = 5;
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert(), mat = new THREE.Matrix4(), v = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh || !/Road|Trail|Bldgs|Roof|Parking|Water|River|Bridge|Rail/i.test(`${o.name} ${o.parent?.name || ''}`)) return;
    const p = o.geometry.getAttribute('position'), ix = o.geometry.getIndex();
    if (!p) return;
    mat.multiplyMatrices(inv, o.matrixWorld);
    for (let t = 0, n = ix ? ix.count : p.count; t + 2 < n; t += 3) {
      const q = [0, 1, 2].map((k) => { v.fromBufferAttribute(p, ix ? ix.getX(t + k) : t + k).applyMatrix4(mat); return [v.x, v.z]; });
      const x0 = Math.min(q[0][0], q[1][0], q[2][0]), x1 = Math.max(q[0][0], q[1][0], q[2][0]), z0 = Math.min(q[0][1], q[1][1], q[2][1]), z1 = Math.max(q[0][1], q[1][1], q[2][1]);
      if (x1 < 11500 || x0 > 12420 || z1 < 2980 || z0 > 4220 || (x1 - x0) * (z1 - z0) > 90000) continue;
      const e = Math.max(1, Math.ceil(Math.max(x1 - x0, z1 - z0) / 4));
      for (let a = 0; a <= e; a++) for (let b = 0; b <= e - a; b++) { const c = e - a - b; busy.add(`${Math.floor((q[0][0] * a + q[1][0] * b + q[2][0] * c) / e / C)},${Math.floor((q[0][1] * a + q[1][1] * b + q[2][1] * c) / e / C)}`); }
    }
  });
  const blocked = (x, z) => { const i = Math.floor(x / C), j = Math.floor(z / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (busy.has(`${i + a},${j + b}`)) return true; return false; };
  const rnd = (i, s) => { const q = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return q - Math.floor(q); };
  const venues = [[12289, 3555, 80], [12215, 3368, 76], [12194, 3765, 66], [12299, 4056, 50], [12075, 3834, 52], [11925, 3814, 84], [11663, 3165, 90]];
  const kinds = [[], [], []];
  const want = LITE ? 400 : 2600;
  for (let i = 0, n = 0; i < 40000 && n < want; i++) {
    const x = 11505 + rnd(i, 1) * 900, z = 2990 + rnd(i, 2) * 1200;
    // 성내천 북동쪽(학교·아파트)과 남쪽 큰길 바깥은 뺌
    if (x - 12330 > (z - 3300) * 0.35 || z > 4130 - (x - 11500) * 0.02) continue;
    const patch = Math.sin(x / 61) * Math.cos(z / 53) + Math.sin((x + z) / 97) * 0.7;
    if (patch < 0.1 && rnd(i, 3) > 0.1) continue;
    if (inside(LAWN, x, z) || venues.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) || blocked(x, z)) continue;
    const y = H(x, z);
    if (y < -20) continue;
    kinds[rnd(i, 4) < 0.3 ? 2 : rnd(i, 5) < 0.6 ? 0 : 1].push([x, y, z, 0.95 + rnd(i, 6) * 0.7, rnd(i, 7) * 6.28]);
    n++;
  }
  kinds[0].push([11663, H(11663, 3165), 3165, 2.1, 1]);
  const T = getBotanicalTreeTemplates(), mats = getBotanicalMaterials(), d = new THREE.Object3D();
  [T.urbanZelkova, T.urbanGinkgo, T.urbanPine].forEach((g, k) => {
    if (!kinds[k].length) return;
    const im = new THREE.InstancedMesh(g, mats.heroMat || mats.forestMat, kinds[k].length);
    kinds[k].forEach(([x, y, z, s, r], i) => { d.position.set(x, y - 0.1, z); d.rotation.set(0, r, 0); d.scale.setScalar(s); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    im.name = 'OlyTrees_' + k;
    im.userData.sharedTreeAsset = true;
    im.castShadow = !LITE;
    im.computeBoundingSphere();
    root.add(im);
  });
  return { root, setNight(b) { white.emissiveIntensity = 0.28 * b; glass.emissiveIntensity = 0.9 * b; } };
}

export function buildPeaceGate(model) {
  const root = new THREE.Group();
  root.name = 'OlympicPeaceGate';
  const H = makeGroundSampler(model, 11060, 3520, 11440, 3780, 10);
  const ax = 0.94, az = -0.342, G0 = [11221, 3664], y = H(...G0) + 0.5; // 광장 긴 방향
  const at = (u, w) => [G0[0] + u * ax - w * az, G0[1] + u * az + w * ax];

  // 광장 돌바닥 (판 줄눈 + 긴 띠)
  const pave = M('OlyPlazaPaving', '#b4aca0', 0.9);
  pave.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vLP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLP = position;');
    sh.fragmentShader = 'varying vec3 vLP;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q = vec2(dot(vLP.xz - vec2(${G0[0]}.0, ${G0[1]}.0), vec2(${ax}, ${az})), dot(vLP.xz - vec2(${G0[0]}.0, ${G0[1]}.0), vec2(${-az}, ${ax})));
        float aa = clamp(1.4 - fwidth(q.x) * 1.2, 0.0, 1.0);
        vec2 s = abs(fract(q / 3.0) - 0.5);
        diffuseColor.rgb *= 1.0 - 0.18 * aa * step(0.475, max(s.x, s.y));
        float band = step(0.86, fract(q.x / 18.0)) + step(0.9, fract((q.y + 1.0) / 15.0));
        diffuseColor.rgb *= 1.0 - 0.2 * min(1.0, band); }`);
  };
  pave.customProgramCacheKey = () => 'oly-plaza-v1';
  const pl = new THREE.Mesh(drape(PLAZA, H, 4, 0.3), pave);
  pl.name = 'OlyPlazaGround';
  pl.receiveShadow = true;
  root.add(pl);

  // 세계평화의문: 네 기둥 위에 양쪽으로 치켜든 날개 지붕(폭 62m, 높이 24m), 밑면은 청·적 단청(사신도)
  const g = new THREE.Group();
  g.position.set(G0[0], y, G0[1]);
  g.rotation.y = Math.atan2(-az, ax);
  const conc = M('OlyGateStone', '#d5d0c6', 0.85), under = M('OlyGatePainting', '#ffffff', 0.7, 0, { emissive: '#ffffff', emissiveIntensity: 0 });
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#1f4f7d'; c.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 46; i++) { c.strokeStyle = ['#c8372d', '#e3b23c', '#2f8f6b', '#e8e2d2'][i % 4]; c.lineWidth = 5; c.beginPath(); const x = (i * 97) % 512, z = (i * 53) % 256; c.arc(x, z, 14 + (i % 5) * 6, i, i + 4); c.stroke(); }
  c.strokeStyle = '#c8372d'; c.lineWidth = 14; c.strokeRect(7, 7, 498, 242);
  under.map = new THREE.CanvasTexture(cv);
  under.map.colorSpace = THREE.SRGBColorSpace;
  under.emissiveMap = under.map;
  const solid = [];
  for (const s of [1, -1]) {
    for (const u of [-9, 9]) solid.push(box(5, 15, 4, u, 7.5, s * 8.5));
    // 날개: 안쪽 높이 15 → 바깥쪽 24, 끝으로 갈수록 좁고 얇음
    const top = [], N = 12;
    for (let i = 0; i <= N; i++) { const t = i / N, w = s * (3 + 28 * t), h = 14.5 + 8.2 * Math.pow(t, 1.5), half = 18.5 - 6 * t, th = 3.4 - 2.4 * t; top.push([w, h, half, th]); }
    const P = [], I = [], UP = [], UU = [], UI = [];
    top.forEach(([w, h, half, th], i) => { P.push(-half, h, w, half, h, w, half, h + th, w, -half, h + th, w); UP.push(-half, h - 0.06, w, half, h - 0.06, w); UU.push(i / N, 0, i / N, 1); });
    for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), q = a + 4, r = b + 4; s > 0 ? I.push(a, b, q, b, r, q) : I.push(a, q, b, b, q, r); }
    const e = N * 4; s > 0 ? I.push(e, e + 1, e + 2, e, e + 2, e + 3) : I.push(e, e + 2, e + 1, e, e + 3, e + 2);
    s > 0 ? I.push(0, 2, 1, 0, 3, 2) : I.push(0, 1, 2, 0, 2, 3);
    for (let i = 0; i < N; i++) { const a = i * 2; UI.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); w.setIndex(I);
    const flat = w.toNonIndexed(); flat.computeVertexNormals(); flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((flat.attributes.position.count) * 2), 2));
    solid.push(flat);
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(UP, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(UU, 2)); q.setIndex(UI); q.computeVertexNormals();
    under.side = THREE.DoubleSide;
    g.add(new THREE.Mesh(q, under));
  }
  solid.push(box(30, 2.4, 9, 0, 15.6, 0), box(26, 0.6, 26, 0, 0.1, 0));
  g.add(new THREE.Mesh(mergeGeometries(solid.map((s) => (s.index ? s.toNonIndexed() : s))), conc));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.4, 10).translate(0, 2.6, 0), M('OlyFlame', '#ff9b3d', 0.5, 0, { emissive: '#ff7a1a', emissiveIntensity: 1.6 }));
  g.add(flame, new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.9, 1.4, 16).translate(0, 0.9, 0), conc));
  root.add(g);

  // 열주탈: 광장 양옆 돌기둥 위 탈 + 만국기 반원
  const posts = [], masks = [], poles = [];
  for (let i = 0; i < 15; i++) for (const s of [1, -1]) {
    const [x, z] = at(26 + i * 7.5, s * 24), q = H(x, z);
    posts.push(new THREE.CylinderGeometry(0.55, 0.65, 6, 10).translate(x, q + 3, z));
    masks.push(new THREE.SphereGeometry(1.15, 10, 8).scale(0.8, 1.15, 0.8).translate(x, q + 7, z));
  }
  const cols = ['#cd2e3a', '#0047a0', '#f4c430', '#148a4b', '#ffffff', '#f07d22'], flags = cols.map(() => []);
  for (let i = 0; i < 44; i++) {
    const a = -1.75 + (i / 43) * 3.5, x = 11360 + 50 * Math.cos(a + 0.0) * 0.98, z = 3612 + 50 * Math.sin(a), q = H(x, z);
    poles.push(new THREE.CylinderGeometry(0.09, 0.13, 12, 6).translate(x, q + 6, z));
    flags[i % 6].push(box(2.7, 1.8, 0.06, x + 1.4, q + 10.9, z));
  }
  const put = (a, m, n) => { const o = new THREE.Mesh(mergeGeometries(a), m); o.name = n; o.castShadow = true; root.add(o); };
  put(posts, conc, 'OlyMaskPosts');
  put(masks, M('OlyMasks', '#9a5a34', 0.8), 'OlyMasks');
  put(poles, M('OlyPoles', '#dfe3e6', 0.35, 0.7), 'OlyFlagPoles');
  flags.forEach((f, i) => put(f, M('OlyFlag' + i, cols[i], 0.85), 'OlyFlag' + i));
  return { root, setNight(b) { under.emissiveIntensity = 0.55 * b; } };
}
