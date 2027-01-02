// 뉴욕 어퍼 베이 둘레 (클로드) — ny-liberty
//  · GLB는 리버티섬 둘레 ±1km 상자뿐이라 원형 마스크에 섬만 남아 '망망대해 위 여신상'으로 보였음.
//    실제 리버티섬은 어퍼 베이 한가운데: 북동 2.5km에 로어 맨해튼, 동쪽에 거버너스섬·브루클린, 서쪽에 저지시티·리버티 주립공원, 북쪽에 엘리스섬.
//  · OSM 해안선으로 둘레 땅(12m 칸)을 깔고, OSM 건물(로어 맨해튼 전부 + 저지시티·브루클린 고층)을 높이대로 세움.
//    원 월드 트레이드 센터엔 첨탑(541m). 빈 시가지엔 낮은 건물을 흩뿌려 도시 결을 냄.
//  · 밤: 창문 불빛.
// 좌표 = 모형 로컬(m, x 동쪽+, z 남쪽+). 원점 = 여신상.
import { TV_BROWSER } from './tv-remote.js?v=374';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NY_LAND, NY_BLDGS } from './data/ny-harbor.js?v=374';

const LITE = TV_BROWSER;
const LAND_Y = 1.6;
const KEEP_R = 430; // 이 안(리버티섬)은 GLB 그대로

function hash(a, b) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// 공원 (대략): 리버티 주립공원, 거버너스섬, 엘리스섬, 배터리 공원
const PARKS = [
  (x, z) => x > -2000 && x < -350 && z > -1350 && z < 700 && !(x < -1500 && z > 300),
  (x, z) => Math.hypot((x - 2350) * 0.8, (z + 80) * 1.25) < 620 && x > 1650 && x < 3000,
  (x, z) => Math.hypot(x - 420, z + 1170) < 260,
  (x, z) => x > 2380 && x < 2900 && z > -1720 && z < -1380
];
const isPark = (x, z) => PARKS.some((f) => f(x, z));

function windowTex(seed, glass) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const e = document.createElement('canvas');
  e.width = S;
  e.height = S;
  const ge = e.getContext('2d');
  // Spandrel wall backdrop: deep slate-steel curtain frame vs masonry limestone/brownstone
  g.fillStyle = glass ? '#5a6e82' : '#a89f91';
  g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000000';
  ge.fillRect(0, 0, S, S);
  const cols = glass ? 6 : 5;
  const rows = glass ? 6 : 5;
  const cw = S / cols;
  const rh = S / rows;
  for (let j = 0; j < rows; j++) {
    g.fillStyle = glass ? 'rgba(18, 28, 38, 0.58)' : 'rgba(54, 48, 42, 0.30)';
    g.fillRect(0, j * rh, S, rh * 0.28);
    for (let i = 0; i < cols; i++) {
      const padX = glass ? 6.5 : 8.5;
      const padY = glass ? 9.0 : 10.5;
      const x = i * cw + padX;
      const y = j * rh + padY;
      const w = cw - padX * 2;
      const h = rh - padY - 3;
      const r = hash(i * 3.1 + seed, j * 7.3 + seed);
      if (glass) {
        g.fillStyle = r > 0.72 ? '#2c4257' : r > 0.35 ? '#1f3142' : '#162432';
      } else {
        g.fillStyle = r > 0.55 ? '#262d36' : '#1c2229';
      }
      g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255, 255, 255, 0.12)';
      g.fillRect(x, y, w, 1.5);
      // 어두운 철골/석조 기둥이 우세하고 약 38% 창만 적정 휘도로 점등 -> 반전 백색화 없는 실사 마천루 야경
      if (r > 0.62) {
        const temp = hash(i * 11.7 + seed, j * 5.9 + seed);
        ge.fillStyle = temp > 0.72 ? '#9ecbff' : temp > 0.32 ? '#ffd27d' : '#eaa452';
        ge.fillRect(x + 1, y + 1, w - 2, h - 2);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  const te = new THREE.CanvasTexture(e);
  for (const x of [t, te]) {
    x.wrapS = x.wrapT = THREE.RepeatWrapping;
    x.anisotropy = 4;
    x.colorSpace = THREE.SRGBColorSpace;
  }
  return [t, te];
}

function buildLand() {
  const { x0, z0, cs, nx, nz, rle } = NY_LAND;
  const M = new Uint8Array(nx * nz);
  let q = 0;
  let v = 0;
  for (const n of rle) {
    if (v) M.fill(1, q, q + n);
    q += n;
    v ^= 1;
  }
  const at = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && M[j * nx + i] === 1;
  const keep = (i, j) => Math.hypot(x0 + (i + 0.5) * cs, z0 + (j + 0.5) * cs) < KEEP_R;
  const pos = [];
  const col = [];
  const cUrban = new THREE.Color('#66655f');
  const cPark = new THREE.Color('#475f39');
  const cEdge = new THREE.Color('#8e897d');
  const c = new THREE.Color();
  const quad = (ax, az, bx, bz, y, color) => {
    pos.push(ax, y, az, ax, y, bz, bx, y, az, bx, y, az, ax, y, bz, bx, y, bz);
    for (let k = 0; k < 6; k++) col.push(color.r, color.g, color.b);
  };
  const wall = (ax, az, bx, bz, color) => {
    pos.push(ax, LAND_Y, az, ax, -1.5, az, bx, LAND_Y, bz, bx, LAND_Y, bz, ax, -1.5, az, bx, -1.5, bz);
    for (let k = 0; k < 6; k++) col.push(color.r * 0.8, color.g * 0.8, color.b * 0.8);
  };
  // 칸마다 그리면 너무 많아 같은 색의 가로 줄로 묶음
  for (let j = 0; j < nz; j++) {
    let i = 0;
    while (i < nx) {
      if (!at(i, j) || keep(i, j)) {
        i++;
        continue;
      }
      const x = x0 + (i + 0.5) * cs;
      const z = z0 + (j + 0.5) * cs;
      const edge = !at(i, j - 1) || !at(i, j + 1) || !at(i - 1, j) || !at(i + 1, j);
      const kind = edge ? 2 : isPark(x, z) ? 1 : 0;
      let k = i + 1;
      while (k < nx && at(k, j) && !keep(k, j)) {
        const xk = x0 + (k + 0.5) * cs;
        const ek = !at(k, j - 1) || !at(k, j + 1) || !at(k - 1, j) || !at(k + 1, j);
        const kk = ek ? 2 : isPark(xk, z) ? 1 : 0;
        if (kk !== kind) break;
        k++;
      }
      c.copy(kind === 2 ? cEdge : kind === 1 ? cPark : cUrban).multiplyScalar(0.94 + 0.08 * hash(i >> 3, j >> 3));
      quad(x0 + i * cs, z0 + j * cs, x0 + k * cs, z0 + (j + 1) * cs, LAND_Y, c);
      i = k;
    }
  }
  // 물가 벽 (물 위로 얇은 판이 떠 보이지 않게)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!at(i, j) || keep(i, j)) continue;
      const ax = x0 + i * cs;
      const az = z0 + j * cs;
      if (!at(i, j - 1)) wall(ax + cs, az, ax, az, cEdge);
      if (!at(i, j + 1)) wall(ax, az + cs, ax + cs, az + cs, cEdge);
      if (!at(i - 1, j)) wall(ax, az, ax, az + cs, cEdge);
      if (!at(i + 1, j)) wall(ax + cs, az + cs, ax + cs, az, cEdge);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'NYHarborLand', vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
  m.name = 'NYHarborLand';
  m.receiveShadow = true;
  return { mesh: m, at: (x, z) => at(Math.floor((x - x0) / cs), Math.floor((z - z0) / cs)), M, nx, nz, x0, z0, cs };
}

// 바닥 윤곽 → 벽(창문 UV) + 지붕
function extrude(lists, P, h, kind) {
  const n = P.length;
  let area = 0;
  for (let k = 0; k < n; k++) area += P[k][0] * P[(k + 1) % n][1] - P[(k + 1) % n][0] * P[k][1];
  const ccw = area > 0; // x 동 z 남 평면에서
  const wpos = [];
  const wuv = [];
  let u = 0;
  const top = LAND_Y + h;
  for (let k = 0; k < n; k++) {
    let a = P[k];
    let b = P[(k + 1) % n];
    if (!ccw) [a, b] = [b, a];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u1 = u + L / 28;
    const v1 = h / 28;
    wpos.push(a[0], LAND_Y, a[1], b[0], LAND_Y, b[1], a[0], top, a[1], a[0], top, a[1], b[0], LAND_Y, b[1], b[0], top, b[1]);
    wuv.push(u, 0, u1, 0, u, v1, u, v1, u1, 0, u1, v1);
    u = u1;
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
  lists[kind].push(wg);
  const contour = P.map((p) => new THREE.Vector2(p[0], p[1]));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const rpos = [];
  for (const [a, b, c] of tris) {
    // 위에서 보이게 감기 순서 맞춤
    const A = P[a];
    const B = P[b];
    const C = P[c];
    const cr = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    const [p1, p2] = cr > 0 ? [C, B] : [B, C];
    rpos.push(A[0], top, A[1], p1[0], top, p1[1], p2[0], top, p2[1]);
  }
  if (rpos.length) {
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((rpos.length / 3) * 2).fill(0), 2));
    lists.roof.push(rg);
  }
}

export function buildNYHarbor(model, cutTriangles) {
  // GLB에서 리버티섬 밖(원형 마스크에 반쯤 잘리던 뉴저지 쪽 땅·건물·길) 걷어냄
  cutTriangles(model, /_Terrain\b/, (x, y, z) => y > 0.2 && Math.hypot(x, z) > KEEP_R);
  cutTriangles(model, /_(Bldgs|Roofs|Roads|Trails|Parking|ParkingLines|Rails|Bridges|Halls|Vehicles)\b/, (x, y, z) => Math.hypot(x, z) > KEEP_R);

  const root = new THREE.Group();
  root.name = 'NYHarborSurround';
  const land = buildLand();
  root.add(land.mesh);

  const lists = { glass: [], stone: [], brick: [], dark: [], roof: [] };
  let wtc = null;
  for (const r of NY_BLDGS) {
    const h = r[0];
    const P = [];
    for (let k = 1; k + 1 < r.length; k += 2) P.push([r[k], r[k + 1]]);
    if (P.length < 3) continue;
    const cx = P.reduce((s, p) => s + p[0], 0) / P.length;
    const cz = P.reduce((s, p) => s + p[1], 0) / P.length;
    if (h > 400) wtc = [cx, cz, h];
    const hs = hash(cx * 0.01, cz * 0.01);
    const kind = h > 120 ? (hs < 0.62 ? 'glass' : hs < 0.85 ? 'dark' : 'stone') : h > 45 ? (hs < 0.35 ? 'glass' : hs < 0.75 ? 'stone' : 'brick') : hs < 0.55 ? 'brick' : 'stone';
    extrude(lists, P, h, kind);
  }
  // 빈 시가지에 낮은 건물 (공원·물가·리버티섬 근처 제외)
  if (!LITE) {
    const { M, nx, nz, x0, z0, cs } = land;
    const step = 4; // 48m 칸
    const filled = new Set();
    for (const r of NY_BLDGS) filled.add(`${Math.floor((r[1] - x0) / (cs * step))},${Math.floor((r[2] - z0) / (cs * step))}`);
    for (let j = 2; j < nz - 2; j += step) {
      for (let i = 2; i < nx - 2; i += step) {
        if (!M[j * nx + i]) continue;
        let inland = true;
        for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) if (!M[(j + b) * nx + i + a]) inland = false;
        if (!inland) continue;
        const x = x0 + (i + 0.5) * cs;
        const z = z0 + (j + 0.5) * cs;
        if (isPark(x, z) || Math.hypot(x, z) < 900) continue;
        if (filled.has(`${Math.floor(i / step)},${Math.floor(j / step)}`)) continue;
        for (let s = 0; s < 3; s++) {
          const r1 = hash(i * 3 + s, j);
          const r2 = hash(j * 3 + s, i);
          if (r1 < 0.25) continue;
          const bx = x + (r1 - 0.5) * 30;
          const bz = z + (r2 - 0.5) * 30;
          const w = 10 + r2 * 10;
          const d = 9 + r1 * 9;
          const hh = 9 + hash(i, j * 5 + s) * 16;
          extrude(lists, [[bx - w / 2, bz - d / 2], [bx + w / 2, bz - d / 2], [bx + w / 2, bz + d / 2], [bx - w / 2, bz + d / 2]], hh, r2 < 0.6 ? 'brick' : 'stone');
        }
      }
    }
  }
  const tex = {
    glass: windowTex(1, true),
    dark: windowTex(5, true),
    stone: windowTex(9, false),
    brick: windowTex(13, false)
  };
  const tint = { glass: '#a8bed0', dark: '#516272', stone: '#cbc2b1', brick: '#966350' };
  const mats = {};
  for (const k of ['glass', 'dark', 'stone', 'brick']) {
    mats[k] = new THREE.MeshStandardMaterial({
      name: 'NYBldg_' + k,
      color: tint[k],
      map: tex[k][0],
      emissive: '#ffffff',
      emissiveMap: tex[k][1],
      emissiveIntensity: 0,
      roughness: k === 'glass' || k === 'dark' ? 0.35 : 0.85,
      metalness: k === 'glass' || k === 'dark' ? 0.35 : 0.0,
      side: THREE.DoubleSide
    });
  }
  mats.roof = new THREE.MeshStandardMaterial({ name: 'NYBldg_roof', color: '#6f6f6c', roughness: 0.9 });
  for (const k of Object.keys(lists)) {
    if (!lists[k].length) continue;
    const geo = mergeGeometries(lists[k]);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[k]);
    m.name = 'NYHarborBldg_' + k;
    m.receiveShadow = true;
    root.add(m);
  }
  // 원 월드 트레이드 센터 첨탑 (417m 지붕 → 541m)
  if (wtc) {
    const [x, z, h] = wtc;
    const steel = new THREE.MeshStandardMaterial({ name: 'NYSpire', color: '#d7dadd', roughness: 0.4, metalness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(9, 11, 6, 16), steel);
    ring.position.set(x, LAND_Y + h + 3, z);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.6, 541 - h - 6, 10), steel);
    mast.position.set(x, LAND_Y + h + 6 + (541 - h - 6) / 2, z);
    root.add(ring, mast);
    mats.spire = steel;
  }
  root.traverse((o) => {
    if (o.isMesh) o.userData.overlay = true;
  });
  model.add(root);

  let night = 0;
  return {
    root,
    setNight(b) {
      night = THREE.MathUtils.smoothstep(b, 0.25, 0.85);
      mats.glass.emissiveIntensity = 1.15 * night;
      mats.dark.emissiveIntensity = 1.05 * night;
      mats.stone.emissiveIntensity = 0.88 * night;
      mats.brick.emissiveIntensity = 0.80 * night;
      if (mats.spire) mats.spire.emissiveIntensity = 0.38 * night;
    }
  };
}
