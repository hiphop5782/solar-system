// 여수·돌산도 디오라마 — 둘레 땅 덧씌우기 (돌산 케이블카 정류장·돌산대교·서남해안 온전 포함)
//  · 기본 원형 마스크가 [-1350..1850]×[-1350..1350] 상자 중앙 기준이라 돌산정류장·돌산공원 남단·돌산대교가 잘려 나갔음.
//  · 마스크 중심·반경을 여수만 전체(돌산정류장·돌산대교·오동도·엑스포)로 넓히고, 상자 바깥은 OSM 실제 해안선 + GLB 높이/색상 보간으로 자연스럽게 연결.
import * as THREE from 'three';
import { YEOSU_LAND } from './data/yeosu-land.js?v=374';

// 월드 좌표 마스크 [cx, cz, hx, hz]: 돌산정류장(-652,+1306 -> r=0.59), 돌산대교(-1285,+1305 -> r=0.78), 오동도등대(+1480,-198 -> r=0.85)
export const YEOSU_MASK = [-260, 220, 2120, 1860];

// GLB 로컬 좌표 상자 및 외곽 산능선 (x: 동+, z: 남+)
const BOX = { x0: -1350, x1: 1850, z0: -1350, z1: 1350 };
const PEAKS = [
  [-120, 1680, 96, 520],  // 돌산도 봉화산·남부 능선
  [-520, 1520, 62, 420],  // 돌산공원 남사면 연장
  [-1620, -680, 138, 560], // 구봉산 서측 자락
  [-1620, 1120, 58, 440],  // 신월·국동 남서 곶
  [-820, -1520, 114, 480]  // 마래산 북사면 연장
];

function decodeLand() {
  const { nx, nz, rows } = YEOSU_LAND;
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

export function buildYeosuSurround(model) {
  const { x0, z0, cs, nx, nz } = YEOSU_LAND;
  const land = decodeLand();
  const N = nx * nz;
  const idx = (i, j) => j * nx + i;
  const cx = (i) => x0 + (i + 0.5) * cs;
  const cz = (j) => z0 + (j + 0.5) * cs;

  // GLB _Terrain에서 상자 안 높이(gH) + 선형 버텍스 컬러(gR, gG, gB) 샘플링
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const gH = new Float32Array(N).fill(NaN);
  const gR = new Float32Array(N);
  const gG = new Float32Array(N);
  const gB = new Float32Array(N);
  const gCnt = new Uint8Array(N);

  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh || !/_Terrain$/.test(o.name || '')) return;
    const rel = inv.clone().multiply(o.matrixWorld);
    const pos = o.geometry.getAttribute('position');
    const colAttr = o.geometry.getAttribute('color');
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
          if (Number.isNaN(gH[q]) || h > gH[q]) {
            gH[q] = h;
            if (colAttr) {
              gR[q] = w1 * colAttr.getX(a) + w2 * colAttr.getX(b) + w3 * colAttr.getX(c);
              gG[q] = w1 * colAttr.getY(a) + w2 * colAttr.getY(b) + w3 * colAttr.getY(c);
              gB[q] = w1 * colAttr.getZ(a) + w2 * colAttr.getZ(b) + w3 * colAttr.getZ(c);
              gCnt[q] = 1;
            }
          }
        }
      }
    }
  });

  // 해안선 거리(칸)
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
    const ramp = THREE.MathUtils.smoothstep(dc, 0.4, 5.5);
    return 1.2 + ramp * (h + 6);
  };

  // 해안선 평활화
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
    return (
      arr[idx(i, j)] * (1 - u) * (1 - v) +
      arr[idx(i + 1, j)] * u * (1 - v) +
      arr[idx(i, j + 1)] * (1 - u) * v +
      arr[idx(i + 1, j + 1)] * u * v
    );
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
  const sampleGRGB = (bx, bz) => {
    const bi = Math.min(nx - 2, Math.max(1, Math.round((bx - x0) / cs - 0.5)));
    const bj = Math.min(nz - 2, Math.max(1, Math.round((bz - z0) / cs - 0.5)));
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const rq = idx(bi + di, bj + dj);
        if (land[rq] && gCnt[rq] && !Number.isNaN(gH[rq]) && gH[rq] > 0.5) {
          sr += gR[rq];
          sg += gG[rq];
          sb += gB[rq];
          cnt++;
        }
      }
    }
    return cnt > 0 ? [sr / cnt, sg / cnt, sb / cnt] : null;
  };

  // 12.5m 서브그리드로 매끄러운 외곽 지형 메시 구성
  const sub = 2;
  const nx2 = (nx - 1) * sub + 1;
  const nz2 = (nz - 1) * sub + 1;
  const cs2 = cs / sub;
  const ox = model.position.x;
  const oz = model.position.z;
  const radOf = (x, z) => Math.hypot((x + ox - YEOSU_MASK[0]) / YEOSU_MASK[2], (z + oz - YEOSU_MASK[1]) / YEOSU_MASK[3]);

  const S2 = new Float32Array(nx2 * nz2);
  const H2 = new Float32Array(nx2 * nz2);
  for (let j = 0; j < nz2; j++) {
    const z = cz(0) + j * cs2;
    for (let i = 0; i < nx2; i++) {
      const x = cx(0) + i * cs2;
      const k = j * nx2 + i;
      const s = sampleBilinear(smoothField, x, z);
      const dc = sampleBilinear(dist, x, z);
      S2[k] = s;
      if (s < 0.08) {
        H2[k] = -3.6;
        continue;
      }
      let h;
      const ghVal = inBox(x, z) ? sampleGH(x, z) : NaN;
      if (!Number.isNaN(ghVal)) {
        h = Math.max(0.6, ghVal);
      } else {
        const bx = Math.min(BOX.x1 - 10, Math.max(BOX.x0 + 10, x));
        const bz = Math.min(BOX.z1 - 10, Math.max(BOX.z0 + 10, z));
        const dd = Math.hypot(x - bx, z - bz);
        h = farH(x, z, dc);
        if (dd < 900) {
          const bi = Math.min(nx - 2, Math.max(1, Math.round((bx - x0) / cs - 0.5)));
          const bj = Math.min(nz - 2, Math.max(1, Math.round((bz - z0) / cs - 0.5)));
          let gSum = 0;
          let gCntH = 0;
          for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
              const rq = idx(bi + di, bj + dj);
              if (land[rq] && !Number.isNaN(gH[rq]) && gH[rq] > 0.5) {
                gSum += gH[rq];
                gCntH++;
              }
            }
          }
          if (gCntH > 0) h += (gSum / gCntH - farH(bx, bz, dist[idx(bi, bj)])) * Math.exp(-dd / 320);
        }
        h = Math.max(0.8, h);
        const shoreT = THREE.MathUtils.smoothstep(s, 0.30, 0.68);
        h = -2.8 + (h + 2.8) * shoreT;
      }
      if (inBox(x, z) && s >= 0.45) {
        const din = Math.min(x - BOX.x0, BOX.x1 - x, z - BOX.z0, BOX.z1 - z);
        h -= 0.15 + 1.5 * THREE.MathUtils.smoothstep(din, 4, 80);
      }
      const rimT = THREE.MathUtils.smoothstep(radOf(x, z), 0.855, 0.93);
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
  const green = new THREE.Color('#274b21');
  const rock = new THREE.Color('#6a6357');
  const mud = new THREE.Color('#3b3933');
  const tcol = new THREE.Color();

  const vert = (i, j) => {
    const q = j * nx2 + i;
    if (vmap[q] >= 0) return vmap[q];
    const x = cx(0) + i * cs2;
    const z = cz(0) + j * cs2;
    const h = H2[q];
    pos.push(x, h, z);

    const n = valNoise(x * 0.005, z * 0.005) * 0.65 + valNoise(x * 0.015 + 4.3, z * 0.015 - 2.7) * 0.35 - 0.5;
    tcol.copy(green).multiplyScalar(0.92 + 0.14 * n);
    const bx = Math.min(BOX.x1 - 10, Math.max(BOX.x0 + 10, x));
    const bz = Math.min(BOX.z1 - 10, Math.max(BOX.z0 + 10, z));
    const dd = Math.hypot(x - bx, z - bz);
    const edgeRgb = dd < 680 ? sampleGRGB(bx, bz) : null;
    if (edgeRgb) {
      const ew = Math.exp(-dd / 340);
      tcol.r = tcol.r * (1 - ew) + edgeRgb[0] * ew;
      tcol.g = tcol.g * (1 - ew) + edgeRgb[1] * ew;
      tcol.b = tcol.b * (1 - ew) + edgeRgb[2] * ew;
    }
    if (h < 2.2) tcol.lerp(rock, THREE.MathUtils.smoothstep(2.2, 0.2, h) * 0.48);
    if (h < 0.0) tcol.lerp(mud, THREE.MathUtils.smoothstep(0.0, -2.5, h) * 0.78);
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
      if (radOf(mx, mz) > 0.96) continue;
      if (inBox(mx, mz) && Math.min(mx - BOX.x0, BOX.x1 - mx, mz - BOX.z0, BOX.z1 - mz) > 130 && radOf(mx, mz) < 0.74) continue;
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
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ name: 'YeosuSurroundLand', vertexColors: true, roughness: 0.95 })
  );
  mesh.name = 'YeosuSurroundLand';
  mesh.receiveShadow = true;
  mesh.userData.overlay = true;
  model.add(mesh);
  model.userData.dioramaMask = YEOSU_MASK;
  return mesh;
}
