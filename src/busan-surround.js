// 부산 남포동 디오라마 — 둘레 땅 덧씌우기 (클로드)
//  · 원래 둥근 디오라마 마스크가 사각 모형 한가운데에 맞춰져 있어, 남서쪽 구석의 자갈치·영도대교·부산타워가
//    마스크 밖으로 밀려 땅이 바다로 지워지고 다리(BridgeDeck, 마스크 끝까지 남음)만 바다 위로 뻗어 보였음.
//  · 마스크 중심을 명소들 쪽으로 옮기고(city.js가 model.userData.dioramaMask를 읽음),
//    모형 상자 바깥(영도 남쪽·충무동/암남동 서쪽·북항 건너편)은 OSM 해안선 마스크로 땅을 이어 붙임.
//    높이: 상자 안은 GLB 지형을 그대로 베끼고, 바깥은 봉래산·천마산 산자락 + 해안 경사, 상자 경계에서 GLB 높이로 이어지게 보정.
// 좌표 = 모형 로컬(m, x 동쪽+, z 남쪽+).
import * as THREE from 'three';
import { BUSAN_LAND } from './data/busan-land.js?v=376';

// 마스크(월드): 자갈치·영도 남단 + 부산항대교 감만 동단 접속부까지 온전히 포함
export const BUSAN_MASK = [240, 120, 2820, 2720];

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

  // ── 30m 이진 해안선을 부드러운 연속 육지 비율로 평활화 (상자 밖 계단식 각짐 제거) ──
  const smoothField = new Float32Array(N);
  for (let q = 0; q < N; q++) smoothField[q] = land[q];
  const blurTmp = new Float32Array(N);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const q = idx(i, j);
        const l = i > 0 ? smoothField[q - 1] : smoothField[q];
        const r = i + 1 < nx ? smoothField[q + 1] : smoothField[q];
        blurTmp[q] = (l + 2 * smoothField[q] + r) * 0.25;
      }
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const q = idx(i, j);
        const u = j > 0 ? blurTmp[q - nx] : blurTmp[q];
        const d = j + 1 < nz ? blurTmp[q + nx] : blurTmp[q];
        const b = (u + 2 * blurTmp[q] + d) * 0.25;
        smoothField[q] = inBox(cx(i), cz(j)) ? land[q] : b;
      }
    }
  }

  const sampleBilinear = (arr, x, z) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / cs - 0.5));
    const fz = Math.min(nz - 1.001, Math.max(0, (z - z0) / cs - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const a = arr[idx(i, j)];
    const b = arr[idx(i + 1, j)];
    const c = arr[idx(i, j + 1)];
    const d = arr[idx(i + 1, j + 1)];
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  };
  const sampleGH = (x, z) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / cs - 0.5));
    const fz = Math.min(nz - 1.001, Math.max(0, (z - z0) / cs - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const vals = [gH[idx(i, j)], gH[idx(i + 1, j)], gH[idx(i, j + 1)], gH[idx(i + 1, j + 1)]];
    const ws = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
    let sum = 0;
    let wSum = 0;
    for (let k = 0; k < 4; k++) {
      if (!Number.isNaN(vals[k])) {
        sum += vals[k] * ws[k];
        wSum += ws[k];
      }
    }
    return wSum > 0.05 ? sum / wSum : NaN;
  };

  // ── 15m 서브그리드로 해안선 곡선·완경사 메시 생성 ──
  const sub = 2;
  const nx2 = (nx - 1) * sub + 1;
  const nz2 = (nz - 1) * sub + 1;
  const cs2 = cs / sub;
  const ox = model.position.x;
  const oz = model.position.z;
  const radOf = (x, z) => Math.hypot((x + ox - BUSAN_MASK[0]) / BUSAN_MASK[2], (z + oz - BUSAN_MASK[1]) / BUSAN_MASK[3]);

  const S2 = new Float32Array(nx2 * nz2);
  const H2 = new Float32Array(nx2 * nz2);
  const D2 = new Float32Array(nx2 * nz2);
  for (let j = 0; j < nz2; j++) {
    const z = cz(0) + j * cs2;
    for (let i = 0; i < nx2; i++) {
      const x = cx(0) + i * cs2;
      const k = j * nx2 + i;
      const s = sampleBilinear(smoothField, x, z);
      const dc = sampleBilinear(dist, x, z);
      S2[k] = s;
      D2[k] = dc;
      if (s < 0.08) {
        H2[k] = -3.6;
        continue;
      }
      let h;
      const ghVal = inBox(x, z) ? sampleGH(x, z) : NaN;
      if (!Number.isNaN(ghVal)) {
        h = Math.max(0.8, ghVal);
      } else {
        const bx = Math.min(BOX.x1 - 10, Math.max(BOX.x0 + 10, x));
        const bz = Math.min(BOX.z1 - 10, Math.max(BOX.z0 + 10, z));
        const dd = Math.hypot(x - bx, z - bz);
        h = farH(x, z, dc);
        if (dd < 900) {
          // 가장자리 인접 칸 평균으로 경계 돌출부 외곽 늘어짐 방지
          const bi = Math.min(nx - 2, Math.max(1, Math.round((bx - x0) / cs - 0.5)));
          const bj = Math.min(nz - 2, Math.max(1, Math.round((bz - z0) / cs - 0.5)));
          let gSum = 0;
          let gCnt = 0;
          for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
              const rq = idx(bi + di, bj + dj);
              if (land[rq] && !Number.isNaN(gH[rq]) && gH[rq] > 0.5) {
                gSum += gH[rq];
                gCnt++;
              }
            }
          }
          if (gCnt > 0) h += (gSum / gCnt - farH(bx, bz, dist[idx(bi, bj)])) * Math.exp(-dd / 300);
        }
        h = Math.max(0.9, h);
        // 해안선 경계(s=0.30..0.68)에서 s<=0.45는 해수면 아래로 잠겨 청록 테두리 없이 자연스럽게 합쳐짐
        const shoreT = THREE.MathUtils.smoothstep(s, 0.30, 0.68);
        h = -2.8 + (h + 2.8) * shoreT;
      }
      if (inBox(x, z) && s >= 0.45) {
        const din = Math.min(x - BOX.x0, BOX.x1 - x, z - BOX.z0, BOX.z1 - z);
        h -= 0.4 + 1.4 * THREE.MathUtils.smoothstep(din, 0, 90);
      }
      // 외곽 마스킹 끝단(0.89..0.965)은 수면 아래로 부드럽게 가라앉힘
      const rimT = THREE.MathUtils.smoothstep(radOf(x, z), 0.89, 0.965);
      if (rimT > 0) h = THREE.MathUtils.lerp(h, Math.min(h, -3.2), rimT);
      H2[k] = h;
    }
  }

  const hash2 = (px, pz) => {
    const v = Math.sin(px * 127.1 + pz * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const valNoise = (px, pz) => {
    const ix = Math.floor(px), iz = Math.floor(pz);
    const fx = px - ix, fz = pz - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  };
  const pos = [];
  const col = [];
  const vmap = new Int32Array(nx2 * nz2).fill(-1);
  const urban = new THREE.Color('#6b6a64');
  const green = new THREE.Color('#3b5f31');
  const sand = new THREE.Color('#7a7262');
  const mud = new THREE.Color('#3f3d37');
  const tcol = new THREE.Color();
  const vert = (i, j) => {
    const q = j * nx2 + i;
    if (vmap[q] >= 0) return vmap[q];
    const x = cx(0) + i * cs2;
    const z = cz(0) + j * cs2;
    const h = H2[q];
    pos.push(x, h, z);
    // 비주기적 FBM 노이즈 + 상자(BOX) 외곽 240m까지 도심 톤을 부드럽게 이어 직선 색 경계·점무늬 격자 제거
    const n = valNoise(x * 0.0045, z * 0.0045) * 0.65 + valNoise(x * 0.014 + 7.1, z * 0.014 - 3.9) * 0.35 - 0.5;
    const grBase = THREE.MathUtils.smoothstep(h + n * 24, 14, 62);
    const bxEdge = Math.max(0, Math.max(BOX.x0 - x, x - BOX.x1, BOX.z0 - z, z - BOX.z1));
    const urbanBlend = 1.0 - THREE.MathUtils.smoothstep(bxEdge, 0, 260);
    const gr = grBase * (1.0 - urbanBlend * 0.72);
    tcol.copy(urban).lerp(green, gr);
    if (h < 1.2) tcol.lerp(sand, THREE.MathUtils.smoothstep(1.2, 0.0, h) * 0.38);
    if (h < 0.0) tcol.lerp(mud, THREE.MathUtils.smoothstep(0.0, -2.5, h) * 0.75);
    tcol.multiplyScalar(0.92 + 0.12 * n);
    col.push(tcol.r, tcol.g, tcol.b);
    vmap[q] = pos.length / 3 - 1;
    return vmap[q];
  };
  const tris = [];
  for (let j = 0; j < nz2 - 1; j++) {
    for (let i = 0; i < nx2 - 1; i++) {
      const q00 = j * nx2 + i;
      const q10 = q00 + 1;
      const q01 = q00 + nx2;
      const q11 = q01 + 1;
      if (Math.max(S2[q00], S2[q10], S2[q01], S2[q11]) < 0.16) continue;
      const mx = cx(0) + (i + 0.5) * cs2;
      const mz = cz(0) + (j + 0.5) * cs2;
      if (radOf(mx, mz) > 0.99) continue;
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
