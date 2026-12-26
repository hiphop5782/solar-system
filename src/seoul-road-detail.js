// 서울 도로 디테일 (클로드)
// 청크 GLB 의 차도는 UV 도 차선도 없는 납작한 회색 띠라서 위에서 보면 장난감 길처럼 보였음.
// 불러온 사본의 차도 메시 모양에서 바깥 테두리(한 삼각형에만 붙은 모서리)를 찾아
//   · 연석(살짝 솟은 밝은 콘크리트 턱)과 바깥 보도  · 차도 가장자리 흰 실선  · 넓은 길은 노란 중앙선 두 줄 + 흰 점선 차선
// 을 덧붙임. 다른 길과 겹치는 테두리(교차로 안쪽)는 건너뜀. GLB 파일은 그대로.
import * as THREE from 'three';

const CURB_H = 0.18;
const CURB_W = 0.35;
const LINE_IN = 0.45; // 가장자리에서 흰 실선까지
const LINE_W = 0.16;
const SIDEWALK_W = 2.4;

let curbMat = null;
let lineMat = null;
let yellowMat = null;
let walkMat = null;
function mats() {
  if (!curbMat) {
    curbMat = new THREE.MeshStandardMaterial({ color: 0xcfccc4, roughness: 0.92, metalness: 0 });
    curbMat.name = 'RoadCurbDetail';
    lineMat = new THREE.MeshStandardMaterial({
      color: 0xe8e6df,
      roughness: 0.7,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8
    });
    lineMat.name = 'RoadLineDetail';
    walkMat = new THREE.MeshStandardMaterial({ color: 0xb0a596, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    walkMat.name = 'RoadSidewalkDetail';
    yellowMat = lineMat.clone();
    yellowMat.color.set(0xe0b23a);
    yellowMat.name = 'RoadCenterLineDetail';
  }
  return { curbMat, lineMat };
}

// 차도가 덮은 자리를 칸(2m) 지도로 칠해 둠 → 어느 점이 차도 위인지 바로 봄
function rasterRoads(P, tris, cell) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    if (P[i] < x0) x0 = P[i]; if (P[i] > x1) x1 = P[i];
    if (P[i + 2] < z0) z0 = P[i + 2]; if (P[i + 2] > z1) z1 = P[i + 2];
  }
  x0 -= cell * 2; z0 -= cell * 2;
  const W = Math.ceil((x1 - x0) / cell) + 4, H = Math.ceil((z1 - z0) / cell) + 4;
  if (W * H > 16e6) return null;
  const occ = new Uint8Array(W * H);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const ax = (P[a] - x0) / cell, az = (P[a + 2] - z0) / cell;
    const bx = (P[b] - x0) / cell, bz = (P[b + 2] - z0) / cell;
    const cx = (P[c] - x0) / cell, cz = (P[c + 2] - z0) / cell;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(H - 1, Math.floor(Math.max(az, bz, cz)));
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) {
      const pz = j + 0.5;
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5;
        const w0 = ((bx - px) * (cz - pz) - (cx - px) * (bz - pz)) / area;
        const w1 = ((cx - px) * (az - pz) - (ax - px) * (cz - pz)) / area;
        if (w0 >= -0.02 && w1 >= -0.02 && w0 + w1 <= 1.02) occ[j * W + i] = 1;
      }
    }
  }
  return (x, z) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell);
    return i >= 0 && j >= 0 && i < W && j < H && occ[j * W + i] === 1;
  };
}

function detailForMesh(o, excludeRect = null) {
  const geo = o.geometry;
  const pos = geo.getAttribute('position');
  if (!pos || pos.count < 3) return null;
  // 메시 축척 (청크는 대략 1 = 1m 이지만 노드 축척이 있을 수 있음)
  const sc = new THREE.Vector3();
  o.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), sc);
  const unit = 1 / Math.max(1e-6, (Math.abs(sc.x) + Math.abs(sc.z)) / 2);
  // getX 로 읽어야 양자화(정수) 좌표도 제대로 풀림
  const P = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i);
  }
  // 같은 자리 꼭짓점 합치기 (1cm)
  const weld = new Int32Array(pos.count);
  const keyMap = new Map();
  const q = 100 / unit;
  for (let i = 0; i < pos.count; i++) {
    const k = (Math.round(P[i * 3] * q) * 2654435761 + Math.round(P[i * 3 + 2] * q) * 40503 + Math.round(P[i * 3 + 1] * q * 0.2)) | 0;
    let w = keyMap.get(k);
    if (w === undefined || Math.abs(P[w * 3] - P[i * 3]) > 0.02 * unit || Math.abs(P[w * 3 + 2] - P[i * 3 + 2]) > 0.02 * unit) {
      if (w === undefined) keyMap.set(k, i);
      w = w === undefined ? i : i;
    }
    weld[i] = w;
  }
  const index = geo.getIndex();
  const n = index ? index.count : pos.count;
  const tris = new Int32Array(n);
  for (let i = 0; i < n; i++) tris[i] = weld[index ? index.getX(i) : i];
  // 모서리 세기
  const edges = new Map();
  for (let t = 0; t < n; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e], b = tris[t + ((e + 1) % 3)], c = tris[t + ((e + 2) % 3)];
      if (a === b) continue;
      const k = a < b ? a * 4194304 + b : b * 4194304 + a;
      const rec = edges.get(k);
      if (rec) rec[3]++;
      else edges.set(k, [a, b, c, 1]);
    }
  }
  const onRoad = rasterRoads(P, tris, 1.5 * unit);
  if (!onRoad) return null;
  // 청크 경계(차도가 잘린 직선)는 길 끝이 아니므로 건너뜀
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    if (P[i] < bx0) bx0 = P[i]; if (P[i] > bx1) bx1 = P[i];
    if (P[i + 2] < bz0) bz0 = P[i + 2]; if (P[i + 2] > bz1) bz1 = P[i + 2];
  }
  const tol = 1.5 * unit;
  const onSeam = (ax, az, bx, bz) =>
    (Math.abs(ax - bx0) < tol && Math.abs(bx - bx0) < tol) || (Math.abs(ax - bx1) < tol && Math.abs(bx - bx1) < tol) ||
    (Math.abs(az - bz0) < tol && Math.abs(bz - bz0) < tol) || (Math.abs(az - bz1) < tol && Math.abs(bz - bz1) < tol);
  const curb = [];
  const walk = [];
  const line = [];
  const yellow = [];
  const quad = (arr, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) => {
    arr.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
  };
  for (const [a, b, c, cnt] of edges.values()) {
    if (cnt !== 1) continue;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
    const ex = bx - ax, ez = bz - az;
    const len = Math.hypot(ex, ez);
    if (len < 0.3 * unit) continue;
    let nx = -ez / len, nz = ex / len; // 차도 안쪽을 향하게
    if ((P[c * 3] - ax) * nx + (P[c * 3 + 2] - az) * nz < 0) { nx = -nx; nz = -nz; }
    // 바깥 바로 옆이 또 차도면(겹친 길·교차로) 테두리가 아님
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (excludeRect && mx >= excludeRect[0] && mx <= excludeRect[1] && mz >= excludeRect[2] && mz <= excludeRect[3]) continue;
    if (onRoad(mx - nx * 1.4 * unit, mz - nz * 1.4 * unit)) continue;
    if (onSeam(ax, az, bx, bz)) continue;
    // 연석: 바깥으로 0.35m, 0.18m 높이 (옆면 + 윗면)
    const ox = -nx * CURB_W * unit, oz = -nz * CURB_W * unit, h = CURB_H * unit;
    quad(curb, ax, ay - 0.05 * unit, az, bx, by - 0.05 * unit, bz, bx, by + h, bz, ax, ay + h, az);
    quad(curb, ax, ay + h, az, bx, by + h, bz, bx + ox, by + h, bz + oz, ax + ox, ay + h, az + oz);
    // 보도: 연석 바깥 2.4m, 보도블록 색 (바깥이 물·다른 길이면 생략)
    {
      const sw = SIDEWALK_W * unit;
      const fx = -nx * (CURB_W * unit + sw), fz = -nz * (CURB_W * unit + sw);
      if (!onRoad(mx + fx, mz + fz)) {
        quad(walk, ax + ox, ay + h - 0.01 * unit, az + oz, bx + ox, by + h - 0.01 * unit, bz + oz, bx + fx, by + h - 0.03 * unit, bz + fz, ax + fx, ay + h - 0.03 * unit, az + fz);
      }
    }
    // 흰 실선: 안쪽 0.45~0.61m (길이 좁은 곳에서는 생략)
    const cxIn = (P[c * 3] - ax) * nx + (P[c * 3 + 2] - az) * nz;
    const noLane = o.userData.noLaneZone && o.userData.noLaneZone(mx, mz);
    if (cxIn > 2.2 * unit && !noLane) {
      const i0 = LINE_IN * unit, i1 = (LINE_IN + LINE_W) * unit, y = 0.02 * unit;
      quad(line, ax + nx * i0, ay + y, az + nz * i0, bx + nx * i0, by + y, bz + nz * i0, bx + nx * i1, by + y, bz + nz * i1, ax + nx * i1, ay + y, az + nz * i1);
    }
    // 길 폭 재기: 안쪽으로 걸어가며 차도를 벗어나는 데까지
    let w = 0;
    const stepW = 0.75 * unit;
    while (w < 60 * unit && onRoad(mx + nx * (w + stepW), mz + nz * (w + stepW))) w += stepW;
    w += stepW * 0.5;
    if (w < 7.5 * unit || w > 55 * unit || len < 1.2 * unit) continue;
    // 다른 모듈이 차선을 직접 긋는 구역(남대문 둘레 등)은 중앙선·점선 생략
    if (noLane) continue;
    // 길 끝을 가로막는 테두리면(안쪽으로 재면 길 '길이'가 나옴) 차선을 긋지 않음:
    // 길 한가운데서 테두리 방향으로 재 보면, 옆 테두리는 길 따라 길게, 끝 테두리는 길 폭만큼만 나옴
    {
      const ux = ex / len, uz = ez / len;
      const cx = mx + nx * (w / 2), cz = mz + nz * (w / 2);
      let run = 0;
      for (const sg of [1, -1]) {
        let r = 0;
        while (r < 40 * unit && onRoad(cx + ux * sg * (r + stepW), cz + uz * sg * (r + stepW))) r += stepW;
        run += r;
      }
      if (run < w * 1.3) continue;
    }
    const y = 0.025 * unit;
    const strip = (arr, off0, off1, t0, t1) => {
      const sx = ax + ex * t0, sz = az + ez * t0, sy = ay + (by - ay) * t0;
      const fx = ax + ex * t1, fz = az + ez * t1, fy = ay + (by - ay) * t1;
      quad(arr, sx + nx * off0, sy + y, sz + nz * off0, fx + nx * off0, fy + y, fz + nz * off0, fx + nx * off1, fy + y, fz + nz * off1, sx + nx * off1, sy + y, sz + nz * off1);
    };
    // 노란 중앙선(두 줄): 양쪽 가장자리에서 다 그리면 겹치니 한쪽에서만
    if (nx > 0 || (nx === 0 && nz > 0)) {
      const c = w / 2;
      strip(yellow, c - 0.32 * unit, c - 0.16 * unit, 0, 1);
      strip(yellow, c + 0.16 * unit, c + 0.32 * unit, 0, 1);
    }
    // 흰 점선 차선 (차로 폭 약 3.3m, 칠 3m · 빈칸 5m), 점선 위상은 세상 좌표로 맞춰 끊김 없이
    const lanes = Math.floor((w / 2 - 0.6 * unit) / (3.3 * unit));
    if (lanes >= 2) {
      const laneW = (w / 2 - 0.6 * unit) / lanes;
      const ux = ex / len, uz = ez / len;
      const s0 = (ax * ux + az * uz) / unit;
      for (let k = 1; k < lanes; k++) {
        const off = 0.6 * unit + laneW * k;
        for (let d = Math.floor(s0 / 8) * 8 - s0; d < len / unit; d += 8) {
          const t0 = Math.max(0, d * unit / len), t1 = Math.min(1, (d + 3) * unit / len);
          if (t1 > t0 + 0.01) strip(line, off - 0.07 * unit, off + 0.07 * unit, t0, t1);
        }
      }
    }
  }
  if (!curb.length) return null;
  const { curbMat: cm, lineMat: lm } = mats();
  const g = new THREE.Group();
  g.name = 'RoadDetail';
  const mk = (arr, m) => {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    bg.computeVertexNormals();
    const mesh = new THREE.Mesh(bg, m);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.overlay = true;
    return mesh;
  };
  g.add(mk(curb, cm));
  if (walk.length) g.add(mk(walk, walkMat));
  if (line.length) g.add(mk(line, lm));
  if (yellow.length) g.add(mk(yellow, yellowMat));
  return g;
}

/** 서울 청크 및 도시 디오라마를 불러올 때 부름 */
export function addRoadDetail(model, { lite = false, excludeRect = null, delayMs = 300, onAdded = null } = {}) {
  if (lite || !model || model.userData.roadDetail) return;
  model.userData.roadDetail = true;
  model.updateMatrixWorld(true);
  const targets = [];
  model.traverse((o) => {
    if (!o.isMesh || o.userData.overlay || !/_Roads$/.test(o.name || '')) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m && m.name === 'RoadAsphalt') targets.push(o);
  });
  // 큰 청크에서 한 번에 다 하면 프레임이 끊기니 메시마다 나눠서
  let i = 0;
  const step = () => {
    if (!model.parent || i >= targets.length) return;
    const o = targets[i++];
    if (o.parent) {
      const d = detailForMesh(o, excludeRect);
      if (d) {
        o.add(d);
        onAdded?.(d);
      }
    }
    setTimeout(step, 40);
  };
  setTimeout(step, delayMs);
}
