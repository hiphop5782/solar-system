// 부산 남포동 디오라마 — 둘레 땅 덧씌우기 (클로드)
//  · 원래 둥근 디오라마 마스크가 사각 모형 한가운데에 맞춰져 있어, 남서쪽 구석의 자갈치·영도대교·부산타워가
//    마스크 밖으로 밀려 땅이 바다로 지워지고 다리(BridgeDeck, 마스크 끝까지 남음)만 바다 위로 뻗어 보였음.
//  · 마스크 중심을 명소들 쪽으로 옮기고(city.js가 model.userData.dioramaMask를 읽음),
//    모형 상자 바깥(영도 남쪽·충무동/암남동 서쪽·북항 건너편)은 OSM 해안선 마스크로 땅을 이어 붙임.
//    높이: 상자 안은 GLB 지형을 그대로 베끼고, 바깥은 봉래산·천마산 산자락 + 해안 경사, 상자 경계에서 GLB 높이로 이어지게 보정.
// 좌표 = 모형 로컬(m, x 동쪽+, z 남쪽+).
import * as THREE from 'three';
import { BUSAN_LAND } from './data/busan-land.js?v=296';

// 마스크(월드): 중심 (−325, 200), 반지름 2172 → 자갈치 0.59, 부산타워 0.39, 부산역 0.60, 북항대교 주탑 0.80
export const BUSAN_MASK = [150, 150, 2650, 2650]; // 부산항대교 감만 쪽까지 들어오게 동쪽으로 넓힘

const BOX = { x0: -1350, x1: 1750, z0: -1650, z1: 1300 };
const PEAKS = [
  [820, 2839, 395, 820], // 봉래산
  [-2350, 1225, 324, 700], // 천마산
  [-2050, 3350, 120, 450] // 암남공원
];

function decodeLand() {
  const { nx, nz, rows } = BUSAN_LAND;
  const land = new Uint8Array(nx * nz);
  rows.split('|').forEach((r, j) => {
    let i = 0;
    let v = 0;
    for (const n of r.split('.')) {
      const c = +n;
      if (v) land.fill(1, j * nx + i, j * nx + i + c);
      i += c;
      v ^= 1;
    }
  });
  return land;
}

export function buildBusanSurround(model) {
  const { x0, z0, cs, nx, nz } = BUSAN_LAND;
  const land = decodeLand();
  const N = nx * nz;
  const idx = (i, j) => j * nx + i;
  const cx = (i) => x0 + (i + 0.5) * cs;
  const cz = (j) => z0 + (j + 0.5) * cs;

  // ── GLB 지형을 칸 높이로 베낌 (삼각형 래스터) ──
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const gH = new Float32Array(N).fill(NaN);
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
      const a = ix ? ix.getX(k) : k;
      const b = ix ? ix.getX(k + 1) : k + 1;
      const c = ix ? ix.getX(k + 2) : k + 2;
      A.fromBufferAttribute(pos, a).applyMatrix4(rel);
      B.fromBufferAttribute(pos, b).applyMatrix4(rel);
      C.fromBufferAttribute(pos, c).applyMatrix4(rel);
      const i0 = Math.max(0, Math.ceil((Math.min(A.x, B.x, C.x) - x0) / cs - 0.5));
      const i1 = Math.min(nx - 1, Math.floor((Math.max(A.x, B.x, C.x) - x0) / cs - 0.5));
      const j0 = Math.max(0, Math.ceil((Math.min(A.z, B.z, C.z) - z0) / cs - 0.5));
      const j1 = Math.min(nz - 1, Math.floor((Math.max(A.z, B.z, C.z) - z0) / cs - 0.5));
      if (i0 > i1 || j0 > j1) continue;
      const det = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z);
      if (Math.abs(det) < 1e-6) continue;
      for (let j = j0; j <= j1; j++) {
        const pz = cz(j);
        for (let i = i0; i <= i1; i++) {
          const px = cx(i);
          const w1 = ((B.z - C.z) * (px - C.x) + (C.x - B.x) * (pz - C.z)) / det;
          const w2 = ((C.z - A.z) * (px - C.x) + (A.x - C.x) * (pz - C.z)) / det;
          const w3 = 1 - w1 - w2;
          if (w1 < -1e-4 || w2 < -1e-4 || w3 < -1e-4) continue;
          const h = w1 * A.y + w2 * B.y + w3 * C.y;
          const q = idx(i, j);
          gH[q] = Number.isNaN(gH[q]) ? h : Math.max(gH[q], h);
        }
      }
    }
  });

  // ── 해안에서 떨어진 거리(칸) ──
  const dist = new Int16Array(N).fill(-1);
  const queue = new Int32Array(N);
  let qh = 0;
  let qt = 0;
  for (let q = 0; q < N; q++) {
    if (!land[q]) {
      dist[q] = 0;
      queue[qt++] = q;
    }
  }
  while (qh < qt) {
    const q = queue[qh++];
    const i = q % nx;
    const j = (q / nx) | 0;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const r = idx(a, b);
      if (dist[r] < 0) {
        dist[r] = dist[q] + 1;
        queue[qt++] = r;
      }
    }
  }
  for (let q = 0; q < N; q++) if (dist[q] < 0) dist[q] = 99;

  const inBox = (x, z) => x >= BOX.x0 && x <= BOX.x1 && z >= BOX.z0 && z <= BOX.z1;
  const farH = (x, z, dc) => {
    let h = 0;
    for (const [px, pz, ph, sg] of PEAKS) {
      const d2 = (x - px) ** 2 + (z - pz) ** 2;
      h = Math.max(h, ph * Math.exp(-d2 / (2 * sg * sg)));
    }
    const ramp = THREE.MathUtils.smoothstep(dc, 0.5, 7);
    return 1.2 + ramp * (h + 10);
  };
  const cellAt = (x, z) => idx(Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / cs))), Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / cs))));

  // 칸 높이
  const H = new Float32Array(N);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const q = idx(i, j);
      const x = cx(i);
      const z = cz(j);
      if (!land[q]) {
        H[q] = -4;
        continue;
      }
      if (inBox(x, z) && !Number.isNaN(gH[q])) {
        H[q] = Math.max(0.8, gH[q]);
        continue;
      }
      // 상자 가장자리에서 GLB 높이로 이어 붙임
      const bx = Math.min(BOX.x1 - 10, Math.max(BOX.x0 + 10, x));
      const bz = Math.min(BOX.z1 - 10, Math.max(BOX.z0 + 10, z));
      const dd = Math.hypot(x - bx, z - bz);
      let h = farH(x, z, dist[q]);
      if (dd < 900) {
        const qb = cellAt(bx, bz);
        const gb = gH[qb];
        if (land[qb] && !Number.isNaN(gb) && gb > 0.5) h += (gb - farH(bx, bz, dist[qb])) * Math.exp(-dd / 320);
      }
      H[q] = Math.max(0.9, h);
    }
  }

  // ── 메시: 칸 중심을 꼭짓점으로, 땅 칸이 하나라도 낀 사각형만 ──
  const [MX, MZ, MR] = BUSAN_MASK;
  const ox = model.position.x;
  const oz = model.position.z;
  const radOf = (x, z) => Math.hypot(x + ox - MX, z + oz - MZ) / MR;
  const pos = [];
  const col = [];
  const vmap = new Int32Array(N).fill(-1);
  const urban = new THREE.Color('#7f7d73');
  const green = new THREE.Color('#4a7139');
  const sand = new THREE.Color('#a89d84');
  const tcol = new THREE.Color();
  const vert = (i, j) => {
    const q = idx(i, j);
    if (vmap[q] >= 0) return vmap[q];
    const x = cx(i);
    const z = cz(j);
    let h = H[q];
    // 상자 안쪽: GLB 지형 밑으로 살짝 (경계에선 거의 같게)
    if (inBox(x, z) && land[q]) {
      const din = Math.min(x - BOX.x0, BOX.x1 - x, z - BOX.z0, BOX.z1 - z);
      h -= 0.6 + 1.6 * THREE.MathUtils.smoothstep(din, 0, 90);
    }
    pos.push(x, h, z);
    const n = Math.sin(x * 0.013 + z * 0.007) * 0.5 + Math.sin(x * 0.031 - z * 0.023) * 0.5;
    const gr = THREE.MathUtils.smoothstep(h + n * 25, 12, 60);
    tcol.copy(urban).lerp(green, gr);
    if (land[q] && dist[q] <= 1) tcol.lerp(sand, 0.35);
    tcol.multiplyScalar(0.92 + 0.1 * n);
    col.push(tcol.r, tcol.g, tcol.b);
    vmap[q] = pos.length / 3 - 1;
    return vmap[q];
  };
  const tris = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const nl = land[idx(i, j)] + land[idx(i + 1, j)] + land[idx(i, j + 1)] + land[idx(i + 1, j + 1)];
      if (!nl) continue;
      const mx = cx(i) + cs / 2;
      const mz = cz(j) + cs / 2;
      // 상자 안, 마스크 깊숙한 곳은 GLB 지형이 다 보이므로 생략
      if (inBox(mx, mz) && Math.min(mx - BOX.x0, BOX.x1 - mx, mz - BOX.z0, BOX.z1 - mz) > 150 && radOf(mx, mz) < 0.7) continue;
      // 북항(상자 안)은 busan-core가 OSM 해안선대로 4m 칸으로 메움
      if (inBox(mx, mz) && mx > -500 && mz > -1650 && mz < 300) continue;
      const a = vert(i, j);
      const b = vert(i + 1, j);
      const c = vert(i, j + 1);
      const d = vert(i + 1, j + 1);
      tris.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(tris);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'BusanSurroundLand', vertexColors: true, roughness: 0.95 }));
  mesh.name = 'BusanSurroundLand';
  mesh.receiveShadow = true;
  mesh.userData.overlay = true;
  model.add(mesh);
  model.userData.dioramaMask = BUSAN_MASK;
  return mesh;
}
