// 🏯 경복궁 정밀 덧씌우기 (클로드): Gemini 청크 city-gyeongbokgung-bukchon.glb 는 그대로 두고,
// 불러온 사본에서 옛 흰 판·작은 전각만 지운 뒤 OSM 실제 배치(전각 100여 채)대로 다시 지음.
//  - 전각: 기단 + 붉은 기둥 + 띠살 창호 + 단청 창방 + 공포 + 휘어 오른 기와지붕(광화문과 같은 지붕 함수)
//  - 근정전: 2단 월대·돌난간, 중층(아래 차양 + 위 지붕), 박석 마당·어도·품계석
//  - 경회루: 연못 섬 위 돌기둥 48개 + 2층 누각, 동쪽 돌다리 3개, 서쪽 작은 섬 2개
//  - 향원정: 둥근 연못 섬 위 2층 육각 정자 + 북쪽 나무다리(취향교)
//  - 회랑(근정전·사정전·강녕전·교태전 둘레), 궁장(돌담 + 기와 갓), 마사토 마당, 소나무
// 재질별로 한 덩어리로 합쳐 그려서 그리기 호출은 열 몇 번뿐.
import { TV_BROWSER } from './tv-remote.js?v=374';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex, stoneTex, tileTex, rafterTex, eaveTex, dancheongTex, bracketTex, latticeTex, roofGeometry, boxAt, ringBand, worldUV } from './gwanghwamun-gate.js?v=374';
import { GBG_HALLS } from './data/gyeongbokgung-osm.js?v=374';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=374';

// 궁궐 틀: 가운데·축 기울기·반폭(u: 동서, v: 남북). 남쪽(+v)이 광화문
export const PALACE = { cx: -1035, cz: -3190, yaw: 0.04, U: 262, V: 428 };
const cosP = Math.cos(PALACE.yaw);
const sinP = Math.sin(PALACE.yaw);
export function palaceToChunk(u, v) {
  return [PALACE.cx + u * cosP - v * sinP, PALACE.cz + u * sinP + v * cosP];
}
export function chunkToPalace(x, z) {
  const dx = x - PALACE.cx;
  const dz = z - PALACE.cz;
  return [dx * cosP + dz * sinP, -dx * sinP + dz * cosP];
}
export function insidePalace(x, z, inset = 0) {
  const [u, v] = chunkToPalace(x, z);
  return Math.abs(u) < PALACE.U - inset && Math.abs(v) < PALACE.V - inset;
}

// 연못: 경회루지(사각, 동서 128 × 남북 113m), 향원지(둥근 사각)
const GH_POND = { x0: -1176, x1: -1046, z0: -3240, z1: -3126 };
const HY_POND = { x: -986.7, z: -3474.3, r: 31 };
const inGhPond = (x, z, m = 0) => x > GH_POND.x0 - m && x < GH_POND.x1 + m && z > GH_POND.z0 - m && z < GH_POND.z1 + m;
const hyDist = (x, z) => {
  // 둥근 사각(초타원 p=4)
  const dx = Math.abs(x - HY_POND.x) / HY_POND.r;
  const dz = Math.abs(z - HY_POND.z) / HY_POND.r;
  return Math.pow(dx ** 4 + dz ** 4, 0.25);
};
const inHyPond = (x, z, m = 0) => hyDist(x, z) < 1 + m / HY_POND.r;

// 청크 땅 높이: 지형 메시를 위에서 아래로 쏴서 24m 격자로 재 두고 보간
export function makeGroundSampler(model, x0, z0, x1, z1, step = 24, nameRe = /Terrain/) {
  model.updateMatrixWorld(true);
  const terr = [];
  model.traverse((o) => {
    if (o.isMesh && nameRe.test(o.name || '')) terr.push(o);
  });
  const inv = model.matrixWorld.clone().invert();
  const nx = Math.ceil((x1 - x0) / step) + 1;
  const nz = Math.ceil((z1 - z0) / step) + 1;
  const H = new Float32Array(nx * nz).fill(-Infinity);
  // 광선을 수천 번 쏘는 대신 지형 삼각형을 격자에 바로 찍음 (삼각형 수 + 칸 수에 비례, 훨씬 빠름)
  const m = new THREE.Matrix4();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (const mesh of terr) {
    m.multiplyMatrices(inv, mesh.matrixWorld);
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const triN = index ? index.count / 3 : pos.count / 3;
    for (let t = 0; t < triN; t++) {
      const ia = index ? index.getX(t * 3) : t * 3;
      const ib = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      A.fromBufferAttribute(pos, ia).applyMatrix4(m);
      B.fromBufferAttribute(pos, ib).applyMatrix4(m);
      C.fromBufferAttribute(pos, ic).applyMatrix4(m);
      const minX = Math.min(A.x, B.x, C.x), maxX = Math.max(A.x, B.x, C.x);
      const minZ = Math.min(A.z, B.z, C.z), maxZ = Math.max(A.z, B.z, C.z);
      if (maxX < x0 || minX > x1 || maxZ < z0 || minZ > z1) continue;
      const i0 = Math.max(0, Math.ceil((minX - x0) / step)), i1 = Math.min(nx - 1, Math.floor((maxX - x0) / step));
      const j0 = Math.max(0, Math.ceil((minZ - z0) / step)), j1 = Math.min(nz - 1, Math.floor((maxZ - z0) / step));
      if (i0 > i1 || j0 > j1) continue;
      const d = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z);
      if (Math.abs(d) < 1e-9) continue;
      for (let j = j0; j <= j1; j++) {
        const z = z0 + j * step;
        for (let i = i0; i <= i1; i++) {
          const x = x0 + i * step;
          const w1 = ((B.z - C.z) * (x - C.x) + (C.x - B.x) * (z - C.z)) / d;
          const w2 = ((C.z - A.z) * (x - C.x) + (A.x - C.x) * (z - C.z)) / d;
          const w3 = 1 - w1 - w2;
          if (w1 < -1e-6 || w2 < -1e-6 || w3 < -1e-6) continue;
          const y = w1 * A.y + w2 * B.y + w3 * C.y;
          const k = j * nx + i;
          if (y > H[k]) H[k] = y;
        }
      }
    }
  }
  // 지형이 없는 칸은 가까운 값으로 채움
  let fallback = 0;
  for (let k = 0; k < H.length; k++) {
    if (H[k] !== -Infinity) {
      fallback = H[k];
      break;
    }
  }
  for (let k = 0; k < H.length; k++) {
    if (H[k] === -Infinity) H[k] = fallback;
    else fallback = H[k];
  }
  return (x, z) => {
    const fi = Math.min(nx - 1.001, Math.max(0, (x - x0) / step));
    const fj = Math.min(nz - 1.001, Math.max(0, (z - z0) / step));
    const i = Math.floor(fi), j = Math.floor(fj);
    const tx = fi - i, tz = fj - j;
    const k = j * nx + i;
    return (H[k] * (1 - tx) + H[k + 1] * tx) * (1 - tz) + (H[k + nx] * (1 - tx) + H[k + nx + 1] * tx) * tz;
  };
}

// 마사토(밝은 황토빛 모래 마당)
export function gravelTex() {
  const r = rng(31);
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#a3957a';
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k++) {
      const l = 120 + r() * 60;
      g.fillStyle = `rgba(${l + 18},${l + 6},${l - 18},${0.15 + r() * 0.25})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
    for (let k = 0; k < 14; k++) {
      const grd = g.createRadialGradient(r() * w, r() * h, 2, r() * w, r() * h, 60 + r() * 60);
      grd.addColorStop(0, 'rgba(120,104,80,0.06)');
      grd.addColorStop(1, 'rgba(120,104,80,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }
  });
}
// 잔디: 고르지 않은 초록 (궁궐 서쪽·북쪽 후원)
function lawnTex() {
  const r = rng(91);
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4f6b34';
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < 3000; k++) {
      const l = r();
      g.fillStyle = `rgba(${60 + l * 50},${90 + l * 50},${30 + l * 25},${0.2 + r() * 0.3})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 2 + r() * 3);
    }
  });
}
// 박석: 크기 제각각인 거친 화강암 판석. 512px = 8m
export function bakseokTex() {
  const r = rng(77);
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#6f6a61';
    g.fillRect(0, 0, w, h);
    const row = 40;
    for (let y = 0; y < h; y += row) {
      const rh = row + (r() - 0.5) * 10;
      let x = -r() * 60;
      while (x < w) {
        const bw = 36 + r() * 70;
        const l = 150 + r() * 40;
        g.fillStyle = `rgb(${l},${l - 3},${l - 10})`;
        g.beginPath();
        g.moveTo(x + 2 + r() * 4, y + 2 + r() * 4);
        g.lineTo(x + bw - 2 - r() * 4, y + 2 + r() * 4);
        g.lineTo(x + bw - 2 - r() * 4, y + rh - 2 - r() * 4);
        g.lineTo(x + 2 + r() * 4, y + rh - 2 - r() * 4);
        g.closePath();
        g.fill();
        for (let k = 0; k < 18; k++) {
          g.fillStyle = `rgba(60,56,50,${r() * 0.18})`;
          g.fillRect(x + r() * bw, y + r() * rh, 2 + r() * 5, 2 + r() * 4);
        }
        x += bw;
      }
    }
  });
}
// 궁장 회벽: 붉은 벽돌 띠 + 흰 회벽. 256px = 4m
function wallTex() {
  const r = rng(5);
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d9cdb4';
    g.fillRect(0, 0, w, h);
    // 아래 장대석
    g.fillStyle = '#8f877a';
    g.fillRect(0, h * 0.62, w, h * 0.38);
    for (let x = 0; x < w; x += 64) {
      g.fillStyle = 'rgba(40,36,30,0.35)';
      g.fillRect(x, h * 0.62, 2, h * 0.38);
    }
    g.fillStyle = 'rgba(40,36,30,0.35)';
    g.fillRect(0, h * 0.81, w, 2);
    // 위 벽돌
    for (let y = 0; y < h * 0.6; y += 12) {
      for (let x = (y / 12) % 2 ? -16 : 0; x < w; x += 32) {
        const l = 120 + r() * 30;
        g.fillStyle = `rgb(${l + 40},${l - 10},${l - 30})`;
        g.fillRect(x + 1, y + 1, 30, 10);
      }
    }
  });
}
function waterMat(name) {
  return new THREE.MeshStandardMaterial({ name, color: '#1d3d3a', roughness: 0.08, metalness: 0.35, emissive: '#ffcc88', emissiveIntensity: 0 });
}

export function ensureIndexed(geo) {
  if (!geo.index) {
    const n = geo.attributes.position.count;
    const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  return geo;
}

export function buildGyeongbokgung(model) {
  const lite = TV_BROWSER;
  const root = new THREE.Group();
  root.name = 'GyeongbokgungHero';

  const stoneMap = stoneTex();
  stoneMap.repeat.set(1 / 8, 1 / 8);
  const gravelMap = gravelTex();
  gravelMap.repeat.set(1 / 13, 1 / 13);
  const lawnMap = lawnTex();
  lawnMap.repeat.set(1 / 9, 1 / 9);
  const bakMap = bakseokTex();
  bakMap.repeat.set(1 / 8, 1 / 8);
  const wallMap = wallTex();
  wallMap.repeat.set(1 / 4, 1 / 4.2);
  const mats = {
    stone: new THREE.MeshStandardMaterial({ name: 'GbgStone', map: stoneMap, roughness: 0.9, emissive: '#ffb066', emissiveMap: stoneMap, emissiveIntensity: 0 }),
    roof: new THREE.MeshStandardMaterial({ name: 'GbgRoof', map: tileTex(), roughness: 0.62, metalness: 0.05 }),
    rafter: new THREE.MeshStandardMaterial({ name: 'GbgRafter', map: rafterTex(), roughness: 0.8, side: THREE.DoubleSide, emissive: '#ffcf8a', emissiveIntensity: 0 }),
    eave: new THREE.MeshStandardMaterial({ name: 'GbgEave', map: eaveTex(), roughness: 0.7, side: THREE.DoubleSide }),
    ridge: new THREE.MeshStandardMaterial({ name: 'GbgRidge', color: '#e3ded2', roughness: 0.7 }),
    ridgeDark: new THREE.MeshStandardMaterial({ name: 'GbgRidgeDark', color: '#33363b', roughness: 0.6 }),
    column: new THREE.MeshStandardMaterial({ name: 'GbgColumn', color: '#8a2a1d', roughness: 0.55, emissive: '#ff9a55', emissiveIntensity: 0 }),
    dancheong: new THREE.MeshStandardMaterial({ name: 'GbgDancheong', map: dancheongTex(), roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 }),
    bracket: new THREE.MeshStandardMaterial({ name: 'GbgBracket', map: bracketTex(), roughness: 0.65, emissive: '#ffffff', emissiveIntensity: 0 }),
    lattice: new THREE.MeshStandardMaterial({ name: 'GbgLattice', map: latticeTex(), roughness: 0.7, emissive: '#ffc27a', emissiveIntensity: 0 }),
    floor: new THREE.MeshStandardMaterial({ name: 'GbgFloor', color: '#5b544b', roughness: 0.9 }),
    gravel: new THREE.MeshStandardMaterial({ name: 'GbgGravel', map: gravelMap, roughness: 0.96 }),
    lawn: new THREE.MeshStandardMaterial({ name: 'GbgLawn', map: lawnMap, roughness: 0.95 }),
    bakseok: new THREE.MeshStandardMaterial({ name: 'GbgBakseok', map: bakMap, roughness: 0.9 }),
    wall: new THREE.MeshStandardMaterial({ name: 'GbgWall', map: wallMap, roughness: 0.9, emissive: '#ffb066', emissiveMap: wallMap, emissiveIntensity: 0 }),
    water: waterMat('GbgWater'),
    pine: new THREE.MeshStandardMaterial({ name: 'GbgPine', color: '#2c4a2a', roughness: 0.9 }),
    trunk: new THREE.MeshStandardMaterial({ name: 'GbgTrunk', color: '#5a3a28', roughness: 0.9 })
  };
  mats.lattice.emissiveMap = mats.lattice.map;
  mats.dancheong.emissiveMap = mats.dancheong.map;
  mats.bracket.emissiveMap = mats.bracket.map;
  mats.rafter.emissiveMap = mats.rafter.map;
  for (const m of Object.values(mats)) m.userData.sharedMat = true;

  // 재질별 모음통: 마지막에 한 덩어리씩 합침
  const bins = new Map();
  const M = new THREE.Matrix4();
  const put = (mat, geo, mtx = M) => {
    geo.applyMatrix4(mtx);
    let b = bins.get(mat);
    if (!b) bins.set(mat, (b = []));
    b.push(ensureIndexed(geo));
  };
  const frame = (x, y, z, yaw) => new THREE.Matrix4().makeRotationY(-yaw).setPosition(x, y, z);

  const ground0 = makeGroundSampler(model, PALACE.cx - PALACE.U - 40, PALACE.cz - PALACE.V - 40, PALACE.cx + PALACE.U + 40, PALACE.cz + PALACE.V + 40, 11);
  // 청크 지형은 연못 자리에 울퉁불퉁한 언덕(높이차 5m)이 있음 → 연못 둘레는 평평한 한 높이로 고르고
  // 바깥 20m 동안 원래 땅으로 부드럽게 이어 줌 (이 띠의 청크 지형은 cutPondTerrain 이 파내고 마당 메시가 덮음)
  const pondLevel = (ring) => {
    const hs = ring.map(([x, z]) => ground0(x, z)).sort((a, b) => a - b);
    return hs[hs.length >> 1];
  };
  const ghL = pondLevel([[GH_POND.x0, GH_POND.z0], [GH_POND.x1, GH_POND.z0], [GH_POND.x0, GH_POND.z1], [GH_POND.x1, GH_POND.z1], [(GH_POND.x0 + GH_POND.x1) / 2, GH_POND.z0], [(GH_POND.x0 + GH_POND.x1) / 2, GH_POND.z1], [GH_POND.x0, (GH_POND.z0 + GH_POND.z1) / 2], [GH_POND.x1, (GH_POND.z0 + GH_POND.z1) / 2]]);
  const hyL = pondLevel([0, 1, 2, 3, 4, 5, 6, 7].map((k) => [HY_POND.x + Math.cos(k * 0.785) * HY_POND.r, HY_POND.z + Math.sin(k * 0.785) * HY_POND.r]));
  const smooth01 = (e0, e1, x) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const ground = (x, z) => {
    const h = ground0(x, z);
    const dg = Math.hypot(Math.max(GH_POND.x0 - x, 0, x - GH_POND.x1), Math.max(GH_POND.z0 - z, 0, z - GH_POND.z1));
    const dh = Math.max(0, Math.hypot(x - HY_POND.x, z - HY_POND.z) - HY_POND.r * 1.1);
    if (dg < 40) return ghL + (h - ghL) * smooth01(20, 40, dg);
    if (dh < 40) return hyL + (h - hyL) * smooth01(20, 40, dh);
    return h;
  };
  // 경회루 연못 물 높이 (섬·다리·물이 같은 높이를 씀)
  const ghWaterY = () => ghL - 1.2;
  const seg = lite ? [10, 4] : [20, 8];

  // ── 지붕 한 벌 (팔작 느낌: 우진각 + 용마루 + 취두)
  function roof(m, We, De, yOut, { rise = De * 0.3, lift = 0.06 * De + 0.35, ridgeK = 0.92, big = false } = {}) {
    const Wi = Math.max(0.6, We - De * ridgeK);
    const r = roofGeometry({ We, De, Wi, Di: 0, yOut, yIn: yOut + rise, lift, pow: 1.7, thick: 0.4 + De * 0.01, segA: big ? seg[0] + 8 : seg[0], segS: big ? seg[1] + 4 : seg[1], tile: 2 });
    put(mats.roof, r.top, m);
    put(mats.rafter, r.under, m);
    put(mats.eave, r.fascia, m);
    put(mats.ridge, r.hips, m);
    const rh = 0.5 + De * 0.035;
    put(mats.ridge, boxAt(Wi + 0.6, rh, 0.4 + De * 0.03, 0, yOut + rise + rh * 0.35, 0), m);
    put(mats.ridgeDark, boxAt(Wi + 0.8, 0.22, 0.5 + De * 0.03, 0, yOut + rise + rh * 0.85, 0), m);
    if (De > 9) {
      for (const sx of [-1, 1]) put(mats.ridgeDark, boxAt(0.6 + De * 0.03, rh * 1.8, 0.7 + De * 0.03, sx * (Wi / 2 + 0.25), yOut + rise + rh * 0.8, 0), m);
    }
  }
  // 기둥 줄 + 창호 + 단청 + 공포
  function body(m, W, D, y0, colH, { open = false, bracketH = 0.7, r = 0.24 + D * 0.012 } = {}) {
    const nb = Math.max(1, Math.round(W / 3.4));
    const nd = Math.max(1, Math.round(D / 3.2));
    const cols = [];
    const pts = [];
    for (let i = 0; i <= nb; i++) {
      const x = -W / 2 + (W * i) / nb;
      pts.push([x, -D / 2], [x, D / 2]);
    }
    for (let j = 1; j < nd; j++) {
      const z = -D / 2 + (D * j) / nd;
      pts.push([-W / 2, z], [W / 2, z]);
    }
    for (const [x, z] of pts) {
      const c = new THREE.CylinderGeometry(r * 0.9, r, colH, lite ? 6 : 10, 1, true);
      c.translate(x, y0 + colH / 2, z);
      cols.push(c);
    }
    put(mats.column, mergeGeometries(cols), m);
    if (!open) {
      // 창호: 칸마다 띠살문 (문짝 2.2m 폭)
      const panels = [];
      const ph = colH - 0.9;
      const row = (n, len, place) => {
        for (let i = 0; i < n; i++) {
          const w = len / n - r * 2.2;
          const g = new THREE.PlaneGeometry(w, ph);
          const uv = g.attributes.uv;
          const doors = Math.max(1, Math.round(w / 2.2));
          for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * doors, uv.getY(k));
          place(g, -len / 2 + (len * (i + 0.5)) / n);
          panels.push(g);
        }
      };
      const inset = 0.35;
      row(nb, W, (g, c) => g.translate(c, y0 + 0.3 + ph / 2, D / 2 - inset));
      row(nb, W, (g, c) => g.rotateY(Math.PI).translate(c, y0 + 0.3 + ph / 2, -D / 2 + inset));
      row(nd, D, (g, c) => g.rotateY(Math.PI / 2).translate(W / 2 - inset, y0 + 0.3 + ph / 2, c));
      row(nd, D, (g, c) => g.rotateY(-Math.PI / 2).translate(-W / 2 + inset, y0 + 0.3 + ph / 2, c));
      put(mats.lattice, mergeGeometries(panels), m);
    }
    const beamY = y0 + colH - 0.55;
    put(mats.dancheong, worldUV(ringBand(W + 0.6, D + 0.6, 0.55, 0.55, beamY), 4, 0.5), m);
    put(mats.bracket, worldUV(ringBand(W + 1.5, D + 1.5, 1.0, bracketH, beamY + 0.55), 4, bracketH * 1.2), m);
    return beamY + 0.55 + bracketH;
  }
  // 일반 전각: OSM 윤곽(w×d)은 처마 끝 = 지붕 크기
  function hall(x, z, yaw, w, d, { plat = 0.9, colK = 1, open = false } = {}) {
    const gy = ground(x, z);
    const m = frame(x, gy, z, yaw);
    const W = Math.max(3, w - 3.6);
    const D = Math.max(2.6, d - 3.6);
    put(mats.stone, worldUV(boxAt(W + 2.6, plat + 0.6, D + 2.6, 0, (plat - 0.6) / 2, 0), 8, 8), m);
    const colH = (2.5 + D * 0.15) * colK;
    const top = body(m, W, D, plat, colH, { open, bracketH: D > 9 ? 0.8 : 0.5 });
    roof(m, w + 0.3, d + 0.3, top + 0.35);
  }
  // 회랑 한 줄: 길이 L, 폭 t (기둥 두 줄 + 맞배에 가까운 지붕)
  function corridor(m, L, t) {
    put(mats.stone, worldUV(boxAt(L, 0.9, t + 0.6, 0, 0.15, 0), 8, 8), m);
    const n = Math.max(1, Math.round(L / 3.3));
    const cols = [];
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + (L * i) / n;
      for (const zz of [-1, 1]) {
        const c = new THREE.CylinderGeometry(0.2, 0.22, 3.0, lite ? 5 : 8, 1, true);
        c.translate(x, 0.6 + 1.5, zz * (t / 2 - 0.7));
        cols.push(c);
      }
    }
    put(mats.column, mergeGeometries(cols), m);
    for (const zz of [-1, 1]) put(mats.dancheong, worldUV(boxAt(L, 0.45, 0.35, 0, 3.4, zz * (t / 2 - 0.7)), 4, 0.5), m);
    const r = roofGeometry({ We: L + 0.4, De: t + 1.6, Wi: L, Di: 0, yOut: 3.9, yIn: 3.9 + (t + 1.6) * 0.27, lift: 0.18, pow: 1.4, thick: 0.35, segA: lite ? 4 : 8, segS: lite ? 2 : 4, tile: 2 });
    put(mats.roof, r.top, m);
    put(mats.rafter, r.under, m);
    put(mats.eave, r.fascia, m);
    put(mats.ridge, boxAt(L + 0.4, 0.5, 0.45, 0, 3.9 + (t + 1.6) * 0.27 + 0.18, 0), m);
  }
  // 고리 회랑: 방향 있는 사각형 둘레를 따라 네 줄
  function ring(x, z, yaw, w, d, t) {
    const gy = ground(x, z);
    const base = frame(x, gy, z, yaw);
    for (const s of [-1, 1]) {
      corridor(base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, s * (d / 2 - t / 2))), w, t);
      corridor(base.clone().multiply(new THREE.Matrix4().makeTranslation(s * (w / 2 - t / 2), 0, 0)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)), d - 2 * t + 0.4, t);
    }
  }

  // ── 근정전: 2단 월대 + 돌난간 + 중층 + 박석 마당·어도·품계석
  function geunjeongjeon(x, z, yaw) {
    const gy = ground(x, z);
    const m = frame(x, gy, z, yaw);
    // 월대 (아래 넓고 위 좁게), 돌난간
    const tiers = [[66, 54, 1.5], [52, 42, 1.5]];
    let y = 0;
    for (const [tw, td, th] of tiers) {
      put(mats.stone, worldUV(boxAt(tw, th + (y === 0 ? 0.8 : 0), td, 0, y + (th - (y === 0 ? 0.8 : 0)) / 2, 2), 8, 8), m);
      const posts = [];
      const rail = [];
      const per = 2 * (tw + td);
      const np = Math.round(per / 2.4);
      for (let k = 0; k < np; k++) {
        let s = (k / np) * per;
        let px, pz;
        if (s < tw) { px = -tw / 2 + s; pz = td / 2 + 2; }
        else if ((s -= tw) < td) { px = tw / 2; pz = td / 2 + 2 - s; }
        else if ((s -= td) < tw) { px = tw / 2 - s; pz = -td / 2 + 2; }
        else { s -= tw; px = -tw / 2; pz = -td / 2 + 2 + s; }
        // 정면 가운데 계단 자리는 비움
        if (pz > td / 2 + 1.9 && Math.abs(px) < 5.5) continue;
        posts.push(boxAt(0.28, 0.95, 0.28, px - 0.0, y + th + 0.47, pz - 2 + 2));
      }
      for (const [rx, rz, rl, rot] of [[0, td / 2 + 2, tw, 0], [0, -td / 2 + 2, tw, 0], [tw / 2, 2, td, 1], [-tw / 2, 2, td, 1]]) {
        const g = boxAt(rot ? 0.18 : rl, 0.16, rot ? rl : 0.18, rx, y + th + 0.82, rz);
        rail.push(g);
      }
      put(mats.ridge, mergeGeometries(posts), m);
      put(mats.ridge, mergeGeometries(rail), m);
      // 정면 계단 (답도 포함 세 갈래)
      for (const sx of [-3.6, 0, 3.6]) {
        for (let k = 0; k < 5; k++) put(mats.stone, worldUV(boxAt(2.6, th * (1 - k / 5), 0.45, sx, (th * (1 - k / 5)) / 2 + y, td / 2 + 2 + 0.22 + k * 0.45), 8, 8), m);
      }
      y += th;
    }
    // 아래층: 정면 5칸(30m) × 옆 5칸(21m)
    const W1 = 30, D1 = 21;
    const top1 = body(m, W1, D1, y, 6.6, { bracketH: 1.0, r: 0.42 });
    // 아래 차양 지붕 → 위층 벽까지
    const W2 = 24, D2 = 15;
    const sk = roofGeometry({ We: W1 + 8, De: D1 + 7.5, Wi: W2 + 0.6, Di: D2 + 0.6, yOut: top1 + 0.4, yIn: top1 + 2.6, lift: 1.1, pow: 1.3, thick: 0.45, segA: seg[0] + 8, segS: seg[1] - 2 });
    put(mats.roof, sk.top, m);
    put(mats.rafter, sk.under, m);
    put(mats.eave, sk.fascia, m);
    put(mats.ridge, sk.hips, m);
    const y2 = top1 + 2.2;
    const top2 = body(m, W2, D2, y2, 4.3, { bracketH: 1.2, r: 0.36 });
    roof(m, W2 + 11, D2 + 11, top2 + 0.5, { rise: 7.2, lift: 1.8, big: true, ridgeK: 0.88 });
    // 현판
    const signM = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.8), mats.ridgeDark);
    signM.position.set(0, top2 - 1.4, D2 / 2 + 0.7);
    signM.applyMatrix4(m);
    root.add(signM);
  }

  // ── 경회루: 돌기둥 48개(바깥 네모·안 둥근) + 2층 누각 + 큰 팔작지붕
  function gyeonghoeru(x, z) {
    const wy = ghWaterY(); // 물 높이 (연못 전체 한 높이)
    const gy = wy + 1.2;
    // 섬(장대석 축대)
    put(mats.stone, worldUV(boxAt(44, 2.2, 40, x, wy + 0.5, z), 8, 8));
    // 누각 축: 정면 7칸 남북(긴 변), 옆 5칸 동서
    const m = frame(x, wy + 1.6, z, Math.PI / 2);
    const W = 34.4, D = 28.5;
    const pill = [];
    for (let i = 0; i <= 7; i++) {
      for (let j = 0; j <= 5; j++) {
        const px = -W / 2 + (W * i) / 7;
        const pz = -D / 2 + (D * j) / 5;
        const outer = i === 0 || i === 7 || j === 0 || j === 5;
        const g = outer ? new THREE.BoxGeometry(1.0, 4.8, 1.0) : new THREE.CylinderGeometry(0.55, 0.58, 4.8, lite ? 8 : 14);
        g.translate(px, 2.4, pz);
        pill.push(g);
      }
    }
    put(mats.ridge, mergeGeometries(pill), m);
    // 2층 마루 + 계자 난간
    put(mats.floor, boxAt(W + 2.4, 0.7, D + 2.4, 0, 5.15, 0), m);
    put(mats.column, ringBand(W + 2.0, D + 2.0, 0.2, 1.0, 5.5), m);
    put(mats.dancheong, worldUV(ringBand(W + 2.1, D + 2.1, 0.25, 0.22, 6.5), 4, 0.5), m);
    const top = body(m, W - 2, D - 2, 5.5, 4.6, { open: true, bracketH: 1.1, r: 0.34 });
    roof(m, W + 9, D + 9, top + 0.5, { rise: 7.0, lift: 1.7, big: true, ridgeK: 0.86 });
    // 동쪽 돌다리 3개 (섬 → 동쪽 둑)
    for (const dz of [-11, 0, 11]) {
      const L = GH_POND.x1 - (x + 22) + 2;
      put(mats.stone, worldUV(boxAt(L, 0.8, 3.4, x + 22 + L / 2 - 1, gy - 0.1, z + dz), 8, 8));
      put(mats.ridge, boxAt(L, 0.6, 0.25, x + 22 + L / 2 - 1, gy + 0.55, z + dz - 1.6));
      put(mats.ridge, boxAt(L, 0.6, 0.25, x + 22 + L / 2 - 1, gy + 0.55, z + dz + 1.6));
    }
  }

  // ── 향원정: 2층 육각 정자 + 취향교
  function hyangwonjeong() {
    const { x, z } = HY_POND;
    const gy = ground(x, z);
    const wy = gy - 1.0;
    const isle = new THREE.CylinderGeometry(9, 9.6, 2.0, lite ? 12 : 24);
    isle.translate(x, wy + 0.4, z);
    put(mats.stone, worldUV(isle, 8, 8));
    const hex = (r, h, y, mat, open = true) => {
      const g = new THREE.CylinderGeometry(r, r, h, 6, 1, open);
      g.translate(x, y + h / 2, z);
      put(mat, g);
    };
    hex(4.6, 0.6, wy + 1.4, mats.stone, false);
    const cols = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      for (const [rr, y0, h] of [[3.9, wy + 2.0, 3.0], [3.4, wy + 5.6, 2.6]]) {
        const c = new THREE.CylinderGeometry(0.17, 0.19, h, 8);
        c.translate(x + Math.cos(a) * rr, y0 + h / 2, z + Math.sin(a) * rr);
        cols.push(c);
      }
    }
    put(mats.column, mergeGeometries(cols));
    hex(4.3, 0.4, wy + 5.0, mats.floor, false);
    hex(4.0, 0.8, wy + 5.4, mats.column);
    hex(3.95, 1.6, wy + 6.0, mats.lattice);
    hex(3.7, 0.5, wy + 7.8, mats.dancheong);
    // 육모 지붕: 휘어 오른 육각뿔
    const pos = [];
    const idx = [];
    const R = 6.4;
    const y0 = wy + 8.3;
    const N = 6 * 6;
    for (let s = 0; s <= 8; s++) {
      for (let k = 0; k <= N; k++) {
        const a = (k / N) * Math.PI * 2;
        const corner = Math.pow(Math.abs(Math.cos(a * 3)), 6);
        const rr = R * (1 - s / 8) * (1 + 0.06 * corner * (1 - s / 8));
        const yy = y0 + 3.6 * Math.pow(s / 8, 1.6) + 0.9 * corner * Math.pow(1 - s / 8, 2);
        pos.push(x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr);
      }
    }
    for (let s = 0; s < 8; s++) for (let k = 0; k < N; k++) {
      const q = s * (N + 1) + k;
      idx.push(q, q + N + 1, q + 1, q + 1, q + N + 1, q + N + 2);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rg.setIndex(idx);
    rg.computeVertexNormals();
    const uvs = new Float32Array((pos.length / 3) * 2);
    for (let i = 0; i < pos.length / 3; i++) { uvs[i * 2] = (pos[i * 3] - x) / 2; uvs[i * 2 + 1] = (pos[i * 3 + 2] - z) / 2; }
    rg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    put(mats.roof, rg);
    const fin = new THREE.SphereGeometry(0.5, 8, 6);
    fin.translate(x, y0 + 3.9, z);
    put(mats.ridgeDark, fin);
    // 취향교: 북쪽 둑까지 나무다리
    const L = HY_POND.r - 9 + 3;
    put(mats.floor, boxAt(2.4, 0.4, L, x, gy - 0.1, z - 9 - L / 2 + 1.5));
    put(mats.column, boxAt(0.15, 0.8, L, x - 1.15, gy + 0.5, z - 9 - L / 2 + 1.5));
    put(mats.column, boxAt(0.15, 0.8, L, x + 1.15, gy + 0.5, z - 9 - L / 2 + 1.5));
  }

  // ── 연못 물·둑
  const pondBed = new THREE.MeshStandardMaterial({ name: 'GbgPondBed', color: '#14231f', roughness: 1 });
  // 연못 둘레 돌벽: 물 밑 바닥부터 바깥 마당 높이까지 (청크 지형을 파낸 자리를 메움)
  function pondWall(ring, bottom) {
    const P = [];
    for (let k = 0; k < ring.length; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length];
      const ta = ground(ax, az) + 0.36, tb = ground(bx, bz) + 0.36;
      P.push(ax, bottom, az, bx, bottom, bz, bx, tb, bz, ax, bottom, az, bx, tb, bz, ax, ta, az);
      P.push(ax, bottom, az, bx, tb, bz, bx, bottom, bz, ax, bottom, az, ax, ta, az, bx, tb, bz);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.computeVertexNormals();
    const uvs = [];
    for (let i = 0; i < P.length; i += 3) uvs.push((P[i] + P[i + 2]) / 8, P[i + 1] / 8);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    put(mats.stone, g);
  }
  function ponds() {
    const gx = (GH_POND.x0 + GH_POND.x1) / 2, gz = (GH_POND.z0 + GH_POND.z1) / 2;
    const gw = GH_POND.x1 - GH_POND.x0, gd = GH_POND.z1 - GH_POND.z0;
    const gy = ghWaterY() + 1.2;
    {
      const ring = [];
      const seg = (x0, z0, x1, z1) => {
        const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 4));
        for (let k = 0; k < n; k++) ring.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]);
      };
      const { x0, x1, z0, z1 } = GH_POND;
      seg(x0 - 1.2, z0 - 1.2, x1 + 1.2, z0 - 1.2);
      seg(x1 + 1.2, z0 - 1.2, x1 + 1.2, z1 + 1.2);
      seg(x1 + 1.2, z1 + 1.2, x0 - 1.2, z1 + 1.2);
      seg(x0 - 1.2, z1 + 1.2, x0 - 1.2, z0 - 1.2);
      pondWall(ring, gy - 4.5);
      put(pondBed, new THREE.PlaneGeometry(gw + 3, gd + 3).rotateX(-Math.PI / 2).translate(gx, gy - 4.4, gz));
    }
    const wg = new THREE.PlaneGeometry(gw, gd).rotateX(-Math.PI / 2).translate(gx, gy - 1.2, gz);
    put(mats.water, wg);
    put(mats.stone, worldUV(ringBand(gw + 2.4, gd + 2.4, 1.6, 2.3, gy - 1.8), 8, 8).translate(gx, 0, gz));
    // 서쪽 작은 섬 2개 (소나무)
    for (const [ix, iz] of [[-1146, -3160], [-1146, -3204]]) {
      const g = new THREE.BoxGeometry(14, 2.0, 22);
      g.translate(ix, gy - 1.0, iz);
      put(mats.stone, worldUV(g, 8, 8));
    }
    const hy = ground(HY_POND.x, HY_POND.z);
    const pts = [];
    const hyRing = [];
    for (let k = 0; k <= 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const rr = HY_POND.r / Math.pow(Math.abs(c) ** 4 + Math.abs(s) ** 4, 0.25);
      pts.push(new THREE.Vector2(c * rr, s * rr));
      if (k < 64) hyRing.push([HY_POND.x + c * (rr + 0.6), HY_POND.z + s * (rr + 0.6)]);
    }
    pondWall(hyRing, hy - 4.2);
    put(pondBed, new THREE.PlaneGeometry(HY_POND.r * 2 + 4, HY_POND.r * 2 + 4).rotateX(-Math.PI / 2).translate(HY_POND.x, hy - 4.1, HY_POND.z));
    const shape = new THREE.Shape(pts);
    const hw = new THREE.ShapeGeometry(shape, 8).rotateX(Math.PI / 2).translate(HY_POND.x, hy - 1.0, HY_POND.z);
    // ShapeGeometry 를 눕히면 아래를 봄 → 면 뒤집기
    const ia = hw.index.array;
    for (let i = 0; i < ia.length; i += 3) { const t = ia[i]; ia[i] = ia[i + 2]; ia[i + 2] = t; }
    hw.computeVertexNormals();
    put(mats.water, hw);
    const bank = [];
    for (let k = 0; k < 64; k++) {
      const a = pts[k], b = pts[k + 1];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const g = new THREE.BoxGeometry(L + 0.2, 2.4, 1.8);
      g.rotateY(-Math.atan2(b.y - a.y, b.x - a.x));
      g.translate(HY_POND.x + (a.x + b.x) / 2, hy - 0.75, HY_POND.z + (a.y + b.y) / 2);
      bank.push(g);
    }
    put(mats.stone, worldUV(mergeGeometries(bank), 8, 8));
  }

  // ── 마당: 궁궐 안 마사토 격자(땅 높이 따라), 연못 자리는 비움 / 근정전 둘레 박석
  function courtyard(geunjeong, halls) {
    const axisU = chunkToPalace(-1000, -3100)[0];
    const sm = (e0, e1, x) => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    // 마사토 정도(0 잔디 ~ 1 마사토): 중심축 띠 + 전각 둘레, 경계는 부드럽게 + 들쭉날쭉
    const sandAt = (x, z, u, v) => {
      let s = (1 - sm(58, 82, Math.abs(u - axisU))) * sm(-235, -195, v); // 북쪽 향원정 일대는 잔디 정원
      for (const h of halls) {
        const dx = Math.abs(x - h[0]) - h[2] * 0.5;
        const dz = Math.abs(z - h[1]) - h[3] * 0.5;
        const d = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
        if (d < 24) s = Math.max(s, 1 - sm(7, 22, d));
      }
      const wob = Math.sin(x * 0.11 + z * 0.07) * Math.sin(z * 0.13 - x * 0.05) * 0.18;
      return Math.min(1, Math.max(0, s + wob));
    };
    const step = lite ? 12 : 6;
    const nu = Math.ceil((PALACE.U * 2) / step);
    const nv = Math.ceil((PALACE.V * 2) / step);
    const vid = new Int32Array((nu + 1) * (nv + 1)).fill(-1);
    const pos = [];
    const uv = [];
    const mix = [];
    const idx = [];
    const bpos = [];
    const buv = [];
    const bidx = [];
    const [gu, gv] = geunjeong ? chunkToPalace(geunjeong[0], geunjeong[1]) : [0, 0];
    const vert = (i, j) => {
      const k = j * (nu + 1) + i;
      if (vid[k] >= 0) return vid[k];
      const u = -PALACE.U + i * step, v = -PALACE.V + j * step;
      let [x, z] = palaceToChunk(u, v);
      // 연못 안으로 들어간 꼭짓점은 연못 테두리로 밀어내 계단 모양 가장자리를 없앰
      if (inGhPond(x, z, 0.6)) {
        const dl = x - (GH_POND.x0 - 0.6), dr = GH_POND.x1 + 0.6 - x, dt = z - (GH_POND.z0 - 0.6), db = GH_POND.z1 + 0.6 - z;
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) x = GH_POND.x0 - 0.6;
        else if (m === dr) x = GH_POND.x1 + 0.6;
        else if (m === dt) z = GH_POND.z0 - 0.6;
        else z = GH_POND.z1 + 0.6;
      } else if (inHyPond(x, z, 0.6)) {
        const k = (1 + 0.6 / HY_POND.r) / Math.max(1e-3, hyDist(x, z));
        x = HY_POND.x + (x - HY_POND.x) * k;
        z = HY_POND.z + (z - HY_POND.z) * k;
      }
      pos.push(x, ground(x, z) + 0.34, z);
      uv.push(x, z);
      mix.push(1 - sandAt(x, z, u, v));
      vid[k] = pos.length / 3 - 1;
      return vid[k];
    };
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const u0 = -PALACE.U + i * step, v0 = -PALACE.V + j * step;
        const uc = u0 + step / 2, vc = v0 + step / 2;
        const [cx, cz] = palaceToChunk(uc, vc);
        if (inGhPond(cx, cz, -1) || inHyPond(cx, cz, -1)) continue;
        // 근정전 회랑 안쪽은 박석 (회랑이 가려 줘서 경계가 안 보임)
        if (geunjeong && Math.abs(uc - gu) < 60 && vc - gv < 64 && vc - gv > -40) {
          const b = bpos.length / 3;
          for (const [du, dv] of [[0, 0], [step, 0], [0, step], [step, step]]) {
            const [x, z] = palaceToChunk(u0 + du, v0 + dv);
            bpos.push(x, ground(x, z) + 0.42, z);
            buv.push(x, z);
          }
          bidx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
          continue;
        }
        const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
        idx.push(a, c, b, b, c, d);
      }
    }
    const mk = (P, U, I) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setIndex(I);
      g.computeVertexNormals();
      return g;
    };
    // 마사토 + 잔디를 한 메시에서 꼭짓점 비율로 섞음 (계단 모양 경계 없음)
    const gg = mk(pos, uv, idx);
    gg.setAttribute('aLawn', new THREE.Float32BufferAttribute(mix, 1));
    const gm = mats.gravel;
    gm.onBeforeCompile = (sh) => {
      sh.uniforms.uLawnMap = { value: lawnMap };
      sh.vertexShader = 'attribute float aLawn;\nvarying float vLawn;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vLawn = aLawn;');
      sh.fragmentShader = 'uniform sampler2D uLawnMap;\nvarying float vLawn;\n' + sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    vec3 lawnC = texture2D(uLawnMap, vMapUv * (13.0 / 9.0)).rgb;
    diffuseColor.rgb = mix(diffuseColor.rgb, lawnC, smoothstep(0.15, 0.85, vLawn));
  }`
      );
    };
    gm.customProgramCacheKey = () => 'gbg-ground-mix-v1';
    const gmesh = new THREE.Mesh(gg, gm);
    gmesh.name = 'Gbg_Ground';
    gmesh.receiveShadow = !lite;
    root.add(gmesh);
    if (bpos.length) put(mats.bakseok, mk(bpos, buv, bidx));
    // 어도(가운데 높은 길) + 품계석 두 줄
    if (geunjeong) {
      const [x, z] = geunjeong;
      const m = frame(x, ground(x, z), z, PALACE.yaw);
      put(mats.stone, worldUV(boxAt(7.5, 0.6, 62, 0, 0.3, 58), 8, 8), m);
      put(mats.bakseok, boxAt(2.6, 0.12, 62, 0, 0.66, 58), m);
      const stones = [];
      for (let k = 0; k < 12; k++) {
        for (const sx of [-1, 1]) stones.push(boxAt(0.45, 0.9 - k * 0.03, 0.35, sx * 8.5, 0.75, 34 + k * 3.4));
      }
      put(mats.ridge, mergeGeometries(stones), m);
    }
  }

  // ── 궁장: 돌담 + 기와 갓 (광화문·건춘문·신무문·영추문 자리는 비움)
  function walls() {
    const H = 4.4, T = 1.4;
    const gates = [
      { side: 'S', u: chunkToPalace(-1011.5, -2759)[0], half: 33 },
      { side: 'E', v: chunkToPalace(-784.6, -3001.9)[1], half: 8 },
      { side: 'N', u: chunkToPalace(-1121.7, -3603.3)[0], half: 9 },
      { side: 'W', v: chunkToPalace(-1290, -3010)[1], half: 8 }
    ];
    const segs = [];
    const run = (side, a0, a1, fixed) => {
      const cuts = gates.filter((g) => g.side === side).map((g) => [g.u ?? g.v, g.half]);
      let parts = [[a0, a1]];
      for (const [c, h] of cuts) parts = parts.flatMap(([p, q]) => (c - h > p && c + h < q ? [[p, c - h], [c + h, q]] : [[p, q]]));
      for (const [p, q] of parts) segs.push({ side, p, q, fixed });
    };
    run('S', -PALACE.U, PALACE.U, PALACE.V);
    run('N', -PALACE.U, PALACE.U, -PALACE.V);
    run('E', -PALACE.V, PALACE.V, PALACE.U);
    run('W', -PALACE.V, PALACE.V, -PALACE.U);
    for (const s of segs) {
      const L = s.q - s.p;
      const n = Math.max(1, Math.ceil(L / 24));
      for (let k = 0; k < n; k++) {
        const a = s.p + (L * (k + 0.5)) / n;
        const l = L / n + 0.05;
        const horiz = s.side === 'S' || s.side === 'N';
        const [x, z] = horiz ? palaceToChunk(a, s.fixed) : palaceToChunk(s.fixed, a);
        const gy = ground(x, z);
        const m = frame(x, gy, z, PALACE.yaw + (horiz ? 0 : Math.PI / 2));
        put(mats.wall, worldUV(boxAt(l, H + 1, T, 0, (H - 1) / 2, 0), 4, 4.2), m);
        put(mats.roof, boxAt(l, 0.35, T + 1.0, 0, H + 0.1, 0), m);
        put(mats.ridgeDark, boxAt(l, 0.35, 0.5, 0, H + 0.45, 0), m);
      }
    }
  }

  // ── 소나무: 빈 마당·연못가·북쪽 후원 (고정밀 적송 잎카드·수피 인스턴스)
  function trees(halls) {
    const r = rng(2024);
    const { urbanPine } = getBotanicalTreeTemplates();
    const { heroMat } = getBotanicalMaterials();
    const spots = [];
    const tries = lite ? 700 : 2600;
    for (let k = 0; k < tries && spots.length < (lite ? 120 : 420); k++) {
      const u = (r() * 2 - 1) * (PALACE.U - 8);
      const v = (r() * 2 - 1) * (PALACE.V - 8);
      const [x, z] = palaceToChunk(u, v);
      // 연못가·후원(북쪽 절반) 위주
      const nearPond = inGhPond(x, z, 14) && !inGhPond(x, z, -2);
      const back = v < -120;
      const axisBand = Math.abs(u - chunkToPalace(-1000, -3100)[0]) < 70 && v > -330;
      if (axisBand) continue;
      if (!nearPond && !back && r() > 0.45) continue;
      if (inGhPond(x, z, -3) || inHyPond(x, z, 2)) continue;
      let ok = true;
      for (const h of halls) {
        if (Math.hypot(x - h[0], z - h[1]) < Math.max(h[2], h[3]) * 0.6 + 5) { ok = false; break; }
      }
      if (!ok) continue;
      spots.push([x, z, 1.0 + r() * 0.55, r() * 6.28, r()]);
    }
    // 경회루 서쪽 섬
    for (const [ix, iz] of [[-1146, -3160], [-1146, -3204]]) for (let k = 0; k < 4; k++) spots.push([ix + (r() - 0.5) * 9, iz + (r() - 0.5) * 16, 0.8 + r() * 0.3, r() * 6.28, r()]);
    const im = new THREE.InstancedMesh(urbanPine, heroMat, spots.length);
    im.name = 'GbgPines';
    im.userData.sharedTreeAsset = true;
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    spots.forEach(([x, z, s, a, t], i) => {
      d.position.set(x, ground(x, z) + (inGhPond(x, z, 2) ? -0.35 : -0.15), z);
      d.rotation.set((t - 0.5) * 0.06, a, (t - 0.5) * 0.05);
      d.scale.set(s * (0.94 + t * 0.14), s * (0.95 + (1 - t) * 0.16), s * (0.94 + t * 0.14));
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      col.setRGB(0.90 + t * 0.12, 0.94 + (1 - t) * 0.10, 0.88 + t * 0.10);
      im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = !lite;
    im.receiveShadow = true;
    root.add(im);
  }

  // ── 조립
  let geunjeong = null;
  const halls = [];
  for (const [name, x, z, w, d, yaw, isRing, fill] of GBG_HALLS) {
    if (name === '근정전') { geunjeong = [x, z]; halls.push([x, z, 66, 54]); continue; }
    if (name === '경회루') { halls.push([x, z, 44, 40]); continue; }
    if (name === '향원정' || name === '하향정') continue;
    halls.push([x, z, w, d]);
    if (isRing) {
      const t = Math.max(4.5, Math.min(8, (fill * w * d) / (2 * (w + d))));
      ring(x, z, yaw, w, d, t);
    } else if (d < 9 && w / d > 4.5) {
      const gy = ground(x, z);
      corridor(frame(x, gy, z, yaw), w, Math.max(4.5, d));
    } else {
      const gate = /문$/.test(name);
      hall(x, z, yaw, w, d, { plat: gate ? 1.6 : d > 14 ? 1.2 : 0.8, colK: gate ? 1.1 : 1 });
    }
  }
  // OSM 에 따로 없는 근정문 (회랑 남쪽 가운데)
  hall(-995.8, -2956.5, PALACE.yaw, 24, 13, { plat: 1.1 });
  halls.push([-995.8, -2956.5, 24, 13]);
  if (geunjeong) geunjeongjeon(geunjeong[0], geunjeong[1], PALACE.yaw);
  gyeonghoeru(-1082.3, -3181.6);
  hyangwonjeong();
  ponds();
  courtyard(geunjeong, halls);
  walls();
  trees(halls);

  for (const [mat, geos] of bins) {
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = `Gbg_${mat.name}`;
    const ground = mat === mats.gravel || mat === mats.bakseok || mat === mats.water || mat === mats.lawn;
    mesh.castShadow = !lite && !ground;
    mesh.receiveShadow = !lite;
    root.add(mesh);
  }

  function setNight(b) {
    mats.stone.emissiveIntensity = 0.1 * b;
    mats.wall.emissiveIntensity = 0.08 * b;
    mats.rafter.emissiveIntensity = 0.42 * b;
    mats.column.emissiveIntensity = 0.16 * b;
    mats.dancheong.emissiveIntensity = 0.3 * b;
    mats.bracket.emissiveIntensity = 0.34 * b;
    mats.lattice.emissiveIntensity = 0.7 * b;
    mats.water.emissiveIntensity = 0.05 * b;
  }
  return { root, setNight };
}

// 청크 사본에서 옛 경복궁(흰 판·작은 전각·엉뚱한 연못·궁 안 길)만 지움
// 연못 자리 청크 지형(울퉁불퉁한 언덕)이 물 위로 튀어나오지 않게 파냄. 높이 표본을 뜬 뒤(build 다음)에 부름.
export function cutPondTerrain(model, cutTriangles) {
  cutTriangles(model, /Terrain/, (x, y, z) => inGhPond(x, z, 42) || hyDist(x, z) * HY_POND.r < HY_POND.r * 1.1 + 42);
}
export function clearOldGyeongbokgung(model, cutTriangles) {
  model.traverse((o) => {
    if (/PalaceHalls/.test(o.name || '')) o.visible = false;
  });
  const inside = (x, z) => insidePalace(x, z, -2);
  cutTriangles(model, /Landmarks/, (x, y, z) => inside(x, z));
  cutTriangles(model, /Bldgs|Roofs/, (x, y, z) => insidePalace(x, z, 2));
  cutTriangles(model, /Roads|Trails|Parking|Vehicles|Bridges/, (x, y, z) => insidePalace(x, z, 3));
}
