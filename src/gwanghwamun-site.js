// 광화문 앞·세종대로 도로 정밀 재정비:
// 1) 월대 앞 사직로·율곡로, 세종대로 동측 차도, 종로·새문안로 남단 교차로의 겹친 도로 띠·비뚤어진 차선·턱을 걷어내고
//    연속 부드러운 아스팔트·중앙분리 황색 실선·점선·정지선·횡단보도(중앙선 단절)·화강석 연석·월대 앞마당을 새로 깜.
// 2) 세종문화회관 열주·광장 끝 Z-파이팅을 제거.
import { TV_BROWSER } from './tv-remote.js?v=376';
import * as THREE from 'three';
import { paveMaterial } from './world-pave.js?v=376';

const LITE = TV_BROWSER;

// 광화문·세종대로 재정비 구역 경계 (city-gwanghwamun 모델 로컬 좌표)
const ZONE_EW = { x0: -1125, x1: -892, z0: -2756, z1: -2658 };
const ZONE_NS = { x0: -1012, x1: -948, z0: -2672, z1: -2120 };
const ZONE_SOUTH = { x0: -1066, x1: -934, z0: -2142, z1: -2042 };

// 세종대로 동측 차도 기준선 (광장 동쪽 경계 x=-988.65, 동측 가로수 열 x=-959.0 보도 바깥쪽 -960.8 에 맞춤)
const SEJONG_WEST_X = -988.65;
const SEJONG_EAST_X = -960.80;
const SEJONG_ASPHALT_CX = (SEJONG_WEST_X + SEJONG_EAST_X) * 0.5; // -974.725 (보도/광장 경계와 빈틈없이 밀착)
const SEJONG_CENTER_X = -976.80; // 남행 3차로(-988.65..-976.80) · 북행 4차로(-976.80..-960.80) 중심 황색선

// 사직로 → 월대 앞 → 율곡로 중심선 제어점 (GLB 도로 실측 중심선 정합 Catmull-Rom)
const EW_CTRL = [
  [-1142, -2734.2],
  [-1122, -2728.0],
  [-1090, -2705.5],
  [-1052, -2685.5],
  [-1025, -2678.0],
  [-995, -2676.8],
  [-972, -2679.2],
  [-954, -2697.8],
  [-938, -2709.8],
  [-922, -2720.2],
  [-904, -2726.8],
  [-878, -2731.2]
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function sampleSpline(ctrl, stepsPerSeg = 14) {
  const pts = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[i + 1];
    const p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    const n = i === ctrl.length - 2 ? stepsPerSeg : stepsPerSeg;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      pts.push([
        catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        catmullRom(p0[1], p1[1], p2[1], p3[1], t)
      ]);
    }
  }
  pts.push([...ctrl[ctrl.length - 1]]);
  return pts;
}

// 기존 도로/지형/광장 높이를 3m 격자로 표본 추출하여 매끄러운 도로 높이 보간
function makeSurfaceSampler(model) {
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const X0 = -1190, X1 = -830, Z0 = -2780, Z1 = -2005, CS = 3.0;
  const nx = Math.ceil((X1 - X0) / CS) + 1;
  const nz = Math.ceil((Z1 - Z0) / CS) + 1;
  const roadH = new Float32Array(nx * nz).fill(NaN);
  const terrH = new Float32Array(nx * nz).fill(NaN);
  const plazaH = new Float32Array(nx * nz).fill(NaN);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  const splat = (grid, o, minYFilter = -99) => {
    const rel = inv.clone().multiply(o.matrixWorld);
    const pos = o.geometry.getAttribute('position');
    const idx = o.geometry.getIndex();
    if (!pos) return;
    const cnt = idx ? idx.count : pos.count;
    for (let t = 0; t < cnt; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(rel);
      const avgY = (v[0].y + v[1].y + v[2].y) / 3;
      if (avgY < minYFilter) continue;
      const ax = (v[0].x - X0) / CS, az = (v[0].z - Z0) / CS;
      const bx = (v[1].x - X0) / CS, bz = (v[1].z - Z0) / CS;
      const cx = (v[2].x - X0) / CS, cz = (v[2].z - Z0) / CS;
      if (Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) > nx - 1) continue;
      if (Math.max(az, bz, cz) < 0 || Math.min(az, bz, cz) > nz - 1) continue;
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-6) continue;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
      const i1 = Math.min(nx - 1, Math.ceil(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz)));
      const j1 = Math.min(nz - 1, Math.ceil(Math.max(az, bz, cz)));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const w0 = ((bx - i) * (cz - j) - (cx - i) * (bz - j)) / area;
          const w1 = ((cx - i) * (az - j) - (ax - i) * (cz - j)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.05 || w1 < -0.05 || w2 < -0.05) continue;
          const y = w0 * v[0].y + w1 * v[1].y + w2 * v[2].y;
          const key = j * nx + i;
          if (Number.isNaN(grid[key]) || y > grid[key]) grid[key] = y;
        }
      }
    }
  };

  model.traverse((o) => {
    if (!o.isMesh || o.userData.overlay) return;
    const nm = o.name || '';
    if (/_Roads$/.test(nm)) splat(roadH, o);
    else if (/Terrain/.test(nm)) splat(terrH, o);
    else if (/Plaza_Hero/.test(nm)) splat(plazaH, o, -1);
  });

  // 기존 도로 중앙분리대 등 좁은 NaN 구멍을 주변 도로 높이로 메워 교차로 내부 12cm 꺼짐 방지
  for (let pass = 0; pass < 3; pass++) {
    const src = roadH.slice();
    for (let j = 1; j < nz - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (!Number.isNaN(src[k])) continue;
        let sum = 0, cnt = 0;
        for (const dk of [-1, 1, -nx, nx]) {
          const v = src[k + dk];
          if (!Number.isNaN(v)) { sum += v; cnt++; }
        }
        if (cnt >= 2) roadH[k] = sum / cnt;
      }
    }
  }

  const sampleGrid = (grid, x, z) => {
    const fi = THREE.MathUtils.clamp((x - X0) / CS, 0, nx - 1.001);
    const fj = THREE.MathUtils.clamp((z - Z0) / CS, 0, nz - 1.001);
    const i0 = Math.floor(fi), j0 = Math.floor(fj);
    const tx = fi - i0, tz = fj - j0;
    const vals = [
      grid[j0 * nx + i0],
      grid[j0 * nx + i0 + 1],
      grid[(j0 + 1) * nx + i0],
      grid[(j0 + 1) * nx + i0 + 1]
    ].filter((u) => !Number.isNaN(u));
    if (!vals.length) return NaN;
    if (vals.length === 4) {
      const a = vals[0] * (1 - tx) + vals[1] * tx;
      const b = vals[2] * (1 - tx) + vals[3] * tx;
      return a * (1 - tz) + b * tz;
    }
    return vals.reduce((s, u) => s + u, 0) / vals.length;
  };

  // 남단 교차로·월대 등 노면 보간: 5-tap 평균 필터 + 남단 교차로는 넓은 평활화로 구멍/단차 완전 제거
  return (x, z) => {
    const inSouthBox = x >= -1072 && x <= -932 && z >= -2146 && z <= -2038;
    const taps = inSouthBox
      ? [[0, 0, 2.2], [-5, 0, 1.2], [5, 0, 1.2], [0, -6, 1.2], [0, 6, 1.2], [-9, -6, 0.7], [9, 6, 0.7], [-9, 6, 0.7], [9, -6, 0.7]]
      : [[0, 0, 2.0], [-4, 0, 1], [4, 0, 1], [0, -6, 1.2], [0, 6, 1.2]];
    let sum = 0, wSum = 0;
    for (const [dx, dz, w] of taps) {
      const px = x + dx, pz = z + dz;
      const r = sampleGrid(roadH, px, pz);
      const t = sampleGrid(terrH, px, pz);
      const p = sampleGrid(plazaH, px, pz);
      // 광장 인접 지점은 광장/차도의 정상 고도 사용 (Terrain이 음수로 푹 꺼진 곳 무시)
      let y = !Number.isNaN(r) ? r : !Number.isNaN(t) ? t + 0.35 : 1.2;
      if (px > -1045 && px < -950 && pz >= -2670 && pz <= -2125 && !Number.isNaN(p) && p < 9.0) {
        y = !Number.isNaN(r) ? r * 0.55 + (p - 0.14) * 0.45 : p - 0.14;
      }
      // 남단 교차로 등 지형이 노면 위로 솟은 구간은 노면이 지형을 0.22m 상회하도록 보정
      if (pz >= -2148 && pz <= -2038 && !Number.isNaN(t) && t < y + 1.5) {
        y = Math.max(y, t + 0.22);
      }
      // 사직로 서측(-1130..-1045)의 지형 저점 보정
      if (pz < -2660 && pz > -2760 && px < -1040 && y < 0.15) {
        y = Math.max(y, 0.25 + (px + 1140) * 0.009);
      }
      sum += y * w;
      wSum += w;
    }
    let out = sum / Math.max(1, wSum);
    if (z >= -2148 && z <= -2038) {
      const tHere = sampleGrid(terrH, x, z);
      if (!Number.isNaN(tHere) && tHere < out + 1.5) out = Math.max(out, tHere + 0.24);
    }
    return out;
  };
}

function pushQuad(arr, a, b, c, d, ensureUp = false) {
  if (ensureUp) {
    // 오른손 좌표계(Y-up)에서 윗면 법선(+Y)이 항상 위를 보도록 삼각형 순서를 자동 보정
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (ny < 0) {
      arr.push(a[0], a[1], a[2], d[0], d[1], d[2], c[0], c[1], c[2]);
      arr.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
      return;
    }
  }
  arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  arr.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
}

function addRibbon(arr, pts, halfW, heightAt, yOff = 0, closedRightEdge = null, closedLeftEdge = null) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) continue;
    // 인접 세그먼트 평균 법선으로 모서리 꺾임 방지
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 2)];
    const d0x = pts[Math.min(pts.length - 1, i + 1)][0] - prev[0];
    const d0z = pts[Math.min(pts.length - 1, i + 1)][1] - prev[1];
    const l0 = Math.hypot(d0x, d0z) || 1;
    const n0x = -d0z / l0, n0z = d0x / l0;

    const d1x = next[0] - pts[i][0];
    const d1z = next[1] - pts[i][1];
    const l1 = Math.hypot(d1x, d1z) || 1;
    const n1x = -d1z / l1, n1z = d1x / l1;

    const hwA = typeof halfW === 'function' ? halfW(ax, az, i / (pts.length - 1)) : halfW;
    const hwB = typeof halfW === 'function' ? halfW(bx, bz, (i + 1) / (pts.length - 1)) : halfW;
    const lA = closedLeftEdge ? closedLeftEdge(ax, az, n0x, n0z, hwA) : [ax + n0x * hwA, az + n0z * hwA];
    const rA = closedRightEdge ? closedRightEdge(ax, az, n0x, n0z, hwA) : [ax - n0x * hwA, az - n0z * hwA];
    const lB = closedLeftEdge ? closedLeftEdge(bx, bz, n1x, n1z, hwB) : [bx + n1x * hwB, bz + n1z * hwB];
    const rB = closedRightEdge ? closedRightEdge(bx, bz, n1x, n1z, hwB) : [bx - n1x * hwB, bz - n1z * hwB];

    // 횡단 방향으로 분할해 넓은 교차로(폭 70m)에서도 중앙이 지반에 들뜨거나 차선/횡단보도를 삼키지 않게 함
    const cols = Math.max(4, Math.ceil(Math.max(hwA, hwB) / 3.0));
    for (let c = 0; c < cols; c++) {
      const f0 = c / cols;
      const f1 = (c + 1) / cols;
      const pA0 = [lA[0] + (rA[0] - lA[0]) * f0, lA[1] + (rA[1] - lA[1]) * f0];
      const pA1 = [lA[0] + (rA[0] - lA[0]) * f1, lA[1] + (rA[1] - lA[1]) * f1];
      const pB0 = [lB[0] + (rB[0] - lB[0]) * f0, lB[1] + (rB[1] - lB[1]) * f0];
      const pB1 = [lB[0] + (rB[0] - lB[0]) * f1, lB[1] + (rB[1] - lB[1]) * f1];
      pushQuad(
        arr,
        [pA0[0], heightAt(pA0[0], pA0[1]) + yOff, pA0[1]],
        [pA1[0], heightAt(pA1[0], pA1[1]) + yOff, pA1[1]],
        [pB1[0], heightAt(pB1[0], pB1[1]) + yOff, pB1[1]],
        [pB0[0], heightAt(pB0[0], pB0[1]) + yOff, pB0[1]],
        true
      );
    }
  }
}

function addCrosswalk(whiteArr, cx, cz, ux, uz, lengthAcross, spanWidth, heightAt, yOff = 0.035) {
  const nx = -uz, nz = ux;
  const barW = 0.56;
  const step = 1.24;
  const halfS = spanWidth * 0.5 - barW * 0.5;
  const halfL = lengthAcross * 0.5;
  for (let off = -halfS; off <= halfS + 0.01; off += step) {
    const px = cx + nx * off;
    const pz = cz + nz * off;
    const a = [px - ux * halfL - nx * (barW * 0.5), pz - uz * halfL - nz * (barW * 0.5)];
    const b = [px - ux * halfL + nx * (barW * 0.5), pz - uz * halfL + nz * (barW * 0.5)];
    const c = [px + ux * halfL + nx * (barW * 0.5), pz + uz * halfL + nz * (barW * 0.5)];
    const d = [px + ux * halfL - nx * (barW * 0.5), pz + uz * halfL - nz * (barW * 0.5)];
    pushQuad(
      whiteArr,
      [a[0], heightAt(a[0], a[1]) + yOff, a[1]],
      [b[0], heightAt(b[0], b[1]) + yOff, b[1]],
      [c[0], heightAt(c[0], c[1]) + yOff, c[1]],
      [d[0], heightAt(d[0], d[1]) + yOff, d[1]],
      true
    );
  }
}

function addLineSeg(arr, x0, z0, x1, z1, width, heightAt, yOff = 0.036) {
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const nx = (-dz / len) * (width * 0.5);
  const nz = (dx / len) * (width * 0.5);
  const steps = Math.max(1, Math.ceil(len / 4.0));
  for (let k = 0; k < steps; k++) {
    const t0 = k / steps, t1 = (k + 1) / steps;
    const ax = x0 + dx * t0, az = z0 + dz * t0;
    const bx = x0 + dx * t1, bz = z0 + dz * t1;
    pushQuad(
      arr,
      [ax + nx, heightAt(ax + nx, az + nz) + yOff, az + nz],
      [ax - nx, heightAt(ax - nx, az - nz) + yOff, az - nz],
      [bx - nx, heightAt(bx - nx, bz - nz) + yOff, bz - nz],
      [bx + nx, heightAt(bx + nx, bz + nz) + yOff, bz + nz],
      true
    );
  }
}

function addCurbStrip(curbArr, walkArr, pts, outDir, heightAt, curbW = 0.36, curbH = 0.18, walkW = 2.6) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    let nx = -dz / len, nz = dx / len;
    if (nx * outDir[0] + nz * outDir[1] < 0) { nx = -nx; nz = -nz; }
    // 긴 직선 구간(세종대로 동·서측 500m+)은 지형 기복을 따라가도록 ~6m 간격으로 분할해 허공 직선 막대 방지
    const steps = Math.max(1, Math.ceil(len / 6.0));
    for (let k = 0; k < steps; k++) {
      const t0 = k / steps;
      const t1 = (k + 1) / steps;
      const sax = ax + dx * t0, saz = az + dz * t0;
      const sbx = ax + dx * t1, sbz = az + dz * t1;
      const ay = heightAt(sax, saz), by = heightAt(sbx, sbz);
      // 세로 연석 면 (도로 쪽)
      pushQuad(
        curbArr,
        [sax, ay - 0.06, saz],
        [sbx, by - 0.06, sbz],
        [sbx, by + curbH, sbz],
        [sax, ay + curbH, saz]
      );
      // 윗면
      pushQuad(
        curbArr,
        [sax, ay + curbH, saz],
        [sbx, by + curbH, sbz],
        [sbx + nx * curbW, by + curbH, sbz + nz * curbW],
        [sax + nx * curbW, ay + curbH, saz + nz * curbW],
        true
      );
      if (walkArr && walkW > 0) {
        pushQuad(
          walkArr,
          [sax + nx * curbW, ay + curbH - 0.01, saz + nz * curbW],
          [sbx + nx * curbW, by + curbH - 0.01, sbz + nz * curbW],
          [sbx + nx * (curbW + walkW), by + curbH - 0.02, sbz + nz * (curbW + walkW)],
          [sax + nx * (curbW + walkW), ay + curbH - 0.02, saz + nz * (curbW + walkW)],
          true
        );
      }
    }
  }
}

function inZones(x, z) {
  if (x >= ZONE_EW.x0 && x <= ZONE_EW.x1 && z >= ZONE_EW.z0 && z <= ZONE_EW.z1) return true;
  if (x >= ZONE_NS.x0 && x <= ZONE_NS.x1 && z >= ZONE_NS.z0 && z <= ZONE_NS.z1) return true;
  if (x >= ZONE_SOUTH.x0 && x <= ZONE_SOUTH.x1 && z >= ZONE_SOUTH.z0 && z <= ZONE_SOUTH.z1) return true;
  // 광화문 앞 서측/동측 광장 가장자리 겹친 잔여 길 정리 (서측 골목 -1045..-1109 은 유지)
  if (x >= -1043 && x <= -986 && z >= -2670 && z <= -2120) return true;
  return false;
}

export function buildGwanghwamunSite(model, cutTriangles) {
  if (!model || model.userData.gwanghwamunSiteBuilt) return null;
  model.userData.gwanghwamunSiteBuilt = true;

  // 0. 절단 전에 기존 도로·광장·지형 고도 샘플러를 먼저 만듦
  const rawH = makeSurfaceSampler(model);
  // 월대 앞마당·도로(z=-2758..-2656, x=-1052..-948)는 동측(x=-983) 턱/경사 없이 궁문(1.88)~율곡로(1.22)까지 매끄럽게 평탄 보간
  const groundH = (x, z) => {
    const raw = rawH(x, z);
    if (x >= -1052 && x <= -948 && z >= -2758 && z <= -2656) {
      const kx = THREE.MathUtils.smoothstep(x, -1052, -1034) * (1 - THREE.MathUtils.smoothstep(x, -972, -948));
      const kz = 1 - THREE.MathUtils.smoothstep(z, -2670, -2656);
      const k = kx * kz;
      const tWall = THREE.MathUtils.clamp((-2692 - z) / 64, 0, 1);
      const flat = 1.22 + 0.66 * tWall;
      return raw * (1 - k * 0.85) + flat * (k * 0.85);
    }
    return raw;
  };

  // 1. 기존 어지러운 도로 띠·비뚤어진 횡단보도·잔여 산책로·월대 동서 테두리/밑판 Z-파이팅·세종문화회관 기둥 충돌 벽 제거
  cutTriangles(model, /_Roads$/, (x, y, z) => inZones(x, z));
  cutTriangles(model, /_Trails$/, (x, y, z) => (
    (x >= -1060 && x <= -918 && z >= -2766 && z <= -2655) ||
    (x >= -1052 && x <= -944 && z >= -2666 && z <= -2040) ||
    (x >= -1070 && x <= -930 && z >= -2145 && z <= -2040)
  ));
  cutTriangles(model, /ParkingLines/, (x, y, z) => (
    x >= -1085 && x <= -932 && z >= -2760 && z <= -2040
  ));
  // 월대 전정 경사 밑판 및 동·서 외곽 어두운 화강석 테두리벽(x=-1034, x=-983) 제거 (중앙 월대 단상·계단·기단 보존)
  cutTriangles(model, /Plaza_Hero/, (x, y, z) => {
    if (z < -2754.5 || z > -2689.0) return false;
    if ((x <= -1032.2 || (x >= -985.0 && x <= -982.2)) && y < 2.2) return true;
    const onWoldaeStairs = x >= -1014.0 && x <= -998.0 && z >= -2704.5 && z <= -2697.0;
    const onWoldaePier = x >= -991.0 && x <= -986.8 && z >= -2701.5 && z <= -2696.0;
    const onWoldaeDeck = x >= -1010.0 && x <= -989.5 && z >= -2753.0 && z <= -2701.5;
    if (!onWoldaeStairs && !onWoldaePier && !onWoldaeDeck && x >= -1034.5 && x <= -983.5 && y < 2.05) {
      return true;
    }
    return false;
  });
  // 세종대왕 뒤(세종문화회관 열주 x=-1052)와 겹쳐 대각선 줄이 지던 OSM 건물 외벽 제거
  cutTriangles(model, /_Bldgs$|_Roofs$/, (x, y, z) => (
    x > -1054.5 && x < -1051.2 && z > -2423 && z < -2342
  ));

  // seoul-road-detail 이 재정비 구역 및 절단 솔기 위에 중복 차선·연석을 그리지 않게 함
  model.traverse((o) => {
    if (!o.isMesh || !/_Roads$/.test(o.name || '')) return;
    const prevLane = o.userData.noLaneZone;
    o.userData.noLaneZone = (mx, mz) => inZones(mx, mz) || (prevLane ? prevLane(mx, mz) : false);
    o.userData.noDetailZone = (mx, mz) => (
      inZones(mx, mz) ||
      (mx >= -1130 && mx <= -888 && mz >= -2760 && mz <= -2655) ||
      (mx >= -1072 && mx <= -930 && mz >= -2146 && mz <= -2038)
    );
  });

  const root = new THREE.Group();
  root.name = 'GwanghwamunSiteRebuild';

  const asphalt = [];
  const apron = [];
  const curb = [];
  const walk = [];
  const white = [];
  const yellow = [];

  // 2. 월대 앞 동서 간선도로 (사직로 ↔ 광화문 앞 ↔ 율곡로)
  const ewPts = sampleSpline(EW_CTRL, 14);
  const ewHalfW = (x) => {
    if (x < -1040) return 15.2 + 2.4 * THREE.MathUtils.smoothstep(x, -1040, -1125);
    if (x <= -975) return 15.2;
    if (x < -915) {
      const t = THREE.MathUtils.clamp((x + 975) / 60, 0, 1);
      return 15.2 + 6.4 * Math.sin(t * Math.PI) + 3.5 * THREE.MathUtils.smoothstep(x, -975, -915);
    }
    return 18.7;
  };
  addRibbon(asphalt, ewPts, ewHalfW, groundH, 0.01);
  // 서측 정부서울청사 앞 북향 샛길 합류부 (x=-1082)
  addRibbon(asphalt, [[-1082, -2692], [-1082, -2654]], 11.5, groundH, 0.01);

  // 3. 세종대로 동측 간선도로 (월대 앞 T교차로 z=-2680 ~ 남단 종로 교차로 통과 후 z=-2040 풀폭 [-1015.4..-945.4] 합류)
  const sejongPts = [];
  for (let z = -2682; z < -2135; z += 12) sejongPts.push([SEJONG_ASPHALT_CX, z]);
  for (let z = -2135; z <= -2040; z += 5) {
    const tFlare = THREE.MathUtils.smoothstep(z, -2124, -2102);
    sejongPts.push([THREE.MathUtils.lerp(SEJONG_ASPHALT_CX, -980.4, tFlare), z]);
  }
  if (sejongPts[sejongPts.length - 1][1] !== -2040) sejongPts.push([-980.4, -2040]);
  addRibbon(
    asphalt,
    sejongPts,
    (x, z) => THREE.MathUtils.lerp((SEJONG_EAST_X - SEJONG_WEST_X) * 0.5, 35.0, THREE.MathUtils.smoothstep(z, -2124, -2102)),
    groundH,
    0.013
  );

  // 동측 곁길 입구 (삼봉로 z=-2582, 곁길 z=-2445, 종로1길 z=-2396) 부드러운 곡선 합류
  for (const [sz, shw] of [[-2582, 10.5], [-2445, 5.5], [-2396, 6.8]]) {
    addRibbon(asphalt, [[SEJONG_EAST_X - 2, sz], [-944, sz]], shw, groundH, 0.011);
  }
  // 서측 곁길 입구 (새문안로5길/도렴길) 및 세종대로 서측 하행 차로 남단 합류부 (x=-1058..-1034)
  for (const [sz, shw] of [[-2626, 5.5], [-2568, 8.0], [-2431, 5.5]]) {
    addRibbon(asphalt, [[-1052, sz], [-1038, sz]], shw, groundH, 0.011);
  }
  addRibbon(asphalt, [[-1046, -2145], [-1046, -2116]], 12.2, groundH, 0.011);

  // 4. 남단 교차로 (새문안로 ↔ 이순신 남단 ↔ 종로, 실측 중심선 z=-2116.8 정합)
  const southEwPts = [[-1072, -2116.2], [-1045, -2116.6], [-980.4, -2116.9], [-932, -2117.0]];
  addRibbon(asphalt, southEwPts, 17.4, groundH, 0.011);
  // 이순신 동상 앞 광장 남단 마감 (z=-2130 .. -2127)
  {
    const x0 = -1033.2, x1 = -988.65, z0 = -2130.5, z1 = -2127.0;
    pushQuad(
      apron,
      [x0, groundH(x0, z0) + 0.16, z0],
      [x1, groundH(x1, z0) + 0.16, z0],
      [x1, groundH(x1, z1) + 0.15, z1],
      [x0, groundH(x0, z1) + 0.15, z1],
      true
    );
  }

  // 5. 월대 좌우·경복궁 담장 앞 화강암 마당 (각 열 남단을 율곡로 북측 연석 곡선에 정확히 맞춤)
  {
    const ewNorthZAt = (qx) => {
      for (let i = 0; i < ewPts.length - 1; i++) {
        const [ax, az] = ewPts[i], [bx, bz] = ewPts[i + 1];
        if ((qx >= ax && qx <= bx) || (qx <= ax && qx >= bx)) {
          const t = Math.abs(bx - ax) < 1e-4 ? 0 : (qx - ax) / (bx - ax);
          const cx = ax + (bx - ax) * t;
          const cz = az + (bz - az) * t;
          const len = Math.hypot(bx - ax, bz - az) || 1;
          const nx = -(bz - az) / len, nz = (bx - ax) / len;
          const s = nz < 0 ? 1 : -1;
          return cz + s * nz * ewHalfW(cx);
        }
      }
      return -2693.3;
    };
    const xA = -1044, xB = -962, zN = -2756;
    const nx = 8, nz = 4;
    for (let i = 0; i < nx; i++) {
      const xa = xA + ((xB - xA) * i) / nx;
      const xb = xA + ((xB - xA) * (i + 1)) / nx;
      const zSa = Math.min(-2692.5, ewNorthZAt(xa) + 0.15);
      const zSb = Math.min(-2692.5, ewNorthZAt(xb) + 0.15);
      for (let j = 0; j < nz; j++) {
        const f0 = j / nz, f1 = (j + 1) / nz;
        const za0 = zN + (zSa - zN) * f0, za1 = zN + (zSa - zN) * f1;
        const zb0 = zN + (zSb - zN) * f0, zb1 = zN + (zSb - zN) * f1;
        if (za1 <= zN + 0.5 || zb1 <= zN + 0.5) continue;
        pushQuad(
          apron,
          [xa, groundH(xa, za0) + 0.05, za0],
          [xb, groundH(xb, zb0) + 0.05, zb0],
          [xb, groundH(xb, zb1) + 0.05, zb1],
          [xa, groundH(xa, za1) + 0.05, za1],
          true
        );
      }
    }
  }

  // 6. 깔끔한 차선·중앙선 (횡단보도·교차로 안은 비움)
  const inEWCross = (x, z) => (
    (x > -1040 && x < -955 && z > -2696 && z < -2662) || // 월대 앞·T교차로
    (x > -1066 && x < -936 && z > -2136 && z < -2092)    // 남단 교차로
  );
  // 6a. 사직로·율곡로 중앙선 두 줄 + 흰 실선 가장자리 + 점선 차로 (월대 횡단보도 x∈[-1035,-960] 에서는 끊음)
  for (let i = 0; i < ewPts.length - 1; i++) {
    const [ax, az] = ewPts[i], [bx, bz] = ewPts[i + 1];
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    if (mx < -1122 || mx > -894) continue;
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const nx = -uz, nz = ux;
    const hw = ewHalfW(mx);
    // 가장자리 흰 실선 (월대·세종 교차 구간은 횡단보도 밖만)
    if (mx < -1033 || mx > -955) {
      addLineSeg(white, ax + nx * (hw - 0.5), az + nz * (hw - 0.5), bx + nx * (hw - 0.5), bz + nz * (hw - 0.5), 0.16, groundH);
    }
    if (mx < -1046 || mx > -946) {
      addLineSeg(white, ax - nx * (hw - 0.5), az - nz * (hw - 0.5), bx - nx * (hw - 0.5), bz - nz * (hw - 0.5), 0.16, groundH);
    }
    if (!inEWCross(mx, mz)) {
      addLineSeg(yellow, ax + nx * 0.24, az + nz * 0.24, bx + nx * 0.24, bz + nz * 0.24, 0.16, groundH, 0.04);
      addLineSeg(yellow, ax - nx * 0.24, az - nz * 0.24, bx - nx * 0.24, bz - nz * 0.24, 0.16, groundH, 0.04);
      if (i % 2 === 0) {
        for (const off of [-hw * 0.38, -hw * 0.70, hw * 0.38, hw * 0.70]) {
          addLineSeg(white, ax + nx * off, az + nz * off, bx + nx * off, bz + nz * off, 0.14, groundH);
        }
      }
    }
  }

  // 6b. 세종대로 동측 간선 차선 (노란 두 줄 중앙선 + 4+3차로 흰 점선 + 가장자리 흰 실선)
  const sejongSpans = [[-2660, -2136]]; // 북측 월대 교차로와 남단 종로 교차로 사이
  for (const [zStart, zEnd] of sejongSpans) {
    addLineSeg(yellow, SEJONG_CENTER_X - 0.24, zStart, SEJONG_CENTER_X - 0.24, zEnd, 0.16, groundH, 0.04);
    addLineSeg(yellow, SEJONG_CENTER_X + 0.24, zStart, SEJONG_CENTER_X + 0.24, zEnd, 0.16, groundH, 0.04);
    addLineSeg(white, SEJONG_WEST_X + 0.48, zStart, SEJONG_WEST_X + 0.48, zEnd, 0.16, groundH);
    addLineSeg(white, SEJONG_EAST_X - 0.48, zStart, SEJONG_EAST_X - 0.48, zEnd, 0.16, groundH);
    const laneXs = [-984.6, -980.7, -972.8, -968.8, -964.8];
    for (let z = zStart; z < zEnd - 3; z += 8) {
      const z1 = Math.min(zEnd, z + 3.2);
      for (const lx of laneXs) addLineSeg(white, lx, z, lx, z1, 0.14, groundH);
    }
  }
  // 남단 교차로 아래 남측 본선 차선 (-2088 .. -2042)
  {
    const sx0 = -2088, sx1 = -2042;
    const cxSouth = -980.4;
    addLineSeg(yellow, cxSouth - 0.24, sx0, cxSouth - 0.24, sx1, 0.16, groundH, 0.060);
    addLineSeg(yellow, cxSouth + 0.24, sx0, cxSouth + 0.24, sx1, 0.16, groundH, 0.060);
    addLineSeg(white, -1014.8, sx0, -1014.8, sx1, 0.16, groundH, 0.056);
    addLineSeg(white, -946.0, sx0, -946.0, sx1, 0.16, groundH, 0.056);
    for (let z = sx0; z < sx1 - 3; z += 8) {
      const z1 = Math.min(sx1, z + 3.2);
      for (const off of [-27, -20, -13, -6.5, 6.5, 13, 20, 27]) {
        addLineSeg(white, cxSouth + off, z, cxSouth + off, z1, 0.14, groundH, 0.056);
      }
    }
  }
  // 남단 교차로 동서 차선 (횡단보도 밖만)
  for (const [x0, x1] of [[-1072, -1066], [-936, -932]]) {
    const z0 = x0 < -1000 ? -2116.4 : -2117.0;
    addLineSeg(yellow, x0, z0 - 0.24, x1, z0 - 0.24, 0.16, groundH, 0.056);
    addLineSeg(yellow, x0, z0 + 0.24, x1, z0 + 0.24, 0.16, groundH, 0.056);
  }

  // 7. 선명한 횡단보도 + 정지선 (중앙선이 절대 관통하지 않음)
  addCrosswalk(white, -1008.0, -2678.5, 0, 1, 20.0, 34.0, groundH, 0.048);
  addLineSeg(white, -1031.5, -2692.5, -1031.5, -2679.2, 0.35, groundH, 0.048);
  addLineSeg(white, -962.0, -2678.2, -962.0, -2664.8, 0.35, groundH, 0.048);
  addCrosswalk(white, SEJONG_ASPHALT_CX, -2660.5, 0, 1, 5.2, 26.8, groundH, 0.048);
  addLineSeg(white, SEJONG_CENTER_X + 0.6, -2655.0, SEJONG_EAST_X - 0.6, -2655.0, 0.35, groundH, 0.048);
  // 남단 종로·새문안로 교차로 4방향 횡단보도
  addCrosswalk(white, SEJONG_ASPHALT_CX, -2131.5, 0, 1, 4.6, 26.2, groundH, 0.062); // 북 (이순신 동측)
  addCrosswalk(white, -979.2, -2093.5, 0, 1, 5.0, 56.0, groundH, 0.065);            // 남 (세종대로 전체 10차로 폭)
  addCrosswalk(white, -1061.5, -2116.5, 1, 0, 5.0, 30.0, groundH, 0.062);           // 서 (새문안로)
  addCrosswalk(white, -941.0, -2117.0, 1, 0, 5.0, 30.0, groundH, 0.062);            // 동 (종로)

  // 8. 매끄러운 화강암 연석·보도 (수직 법선 정렬로 커브 돌출·V-노치 제거)
  const northCurb = [];
  for (let i = 0; i < ewPts.length; i++) {
    const [cx, cz] = ewPts[i];
    if (cx < -1124 || cx > -894) continue;
    const [px, pz] = ewPts[Math.max(0, i - 1)];
    const [qx, qz] = ewPts[Math.min(ewPts.length - 1, i + 1)];
    const len = Math.hypot(qx - px, qz - pz) || 1;
    let nx = -(qz - pz) / len, nz = (qx - px) / len;
    if (nz > 0) { nx = -nx; nz = -nz; }
    const hw = ewHalfW(cx);
    northCurb.push([cx + nx * hw, cz + nz * hw]);
  }
  addCurbStrip(curb, null, northCurb, [0, -1], groundH, 0.38, 0.16, 0);
  // 광화문광장 동측 연석 (월대 앞 ~ 남단 이순신 끝까지 한 줄기)
  addCurbStrip(curb, null, [[SEJONG_WEST_X, -2664.0], [SEJONG_WEST_X, -2130.5]], [-1, 0], groundH, 0.38, 0.22, 0);
  // 세종대로 동측 보도 연석 (가로수 x=-959.0 이 보도 위에 서도록 폭 6.2m 확장, 곁길 입구는 끊음)
  for (const [za, zb] of [[-2663.5, -2594.0], [-2570.0, -2452.0], [-2438.0, -2404.0], [-2388.0, -2129.0]]) {
    addCurbStrip(curb, walk, [[SEJONG_EAST_X, za], [SEJONG_EAST_X, zb]], [1, 0], groundH, 0.38, 0.18, 6.2);
  }
  // 서측 사직로 남쪽 모서리 (유려한 1/4 원호 코너 연석)
  {
    const corner = [];
    for (let a = 0; a <= 8; a++) {
      const ang = -Math.PI * 0.5 + (a / 8) * Math.PI * 0.5;
      corner.push([-1047.5 + Math.cos(ang) * 7.0, -2659.0 + Math.sin(ang) * 7.0]);
    }
    addCurbStrip(curb, walk, corner, [-1, 1], groundH, 0.38, 0.18, 2.2);
  }

  const addMesh = (arr, mat, name) => {
    if (!arr.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.receiveShadow = !LITE;
    m.castShadow = false;
    m.userData.overlay = true;
    m.userData.noBatch = true;
    root.add(m);
    return m;
  };

  const roadMat = new THREE.MeshStandardMaterial({
    name: 'RoadAsphalt',
    color: '#3b3d41',
    roughness: 0.78,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4
  });
  if (!LITE) paveMaterial(roadMat, 'asphalt');

  const apronMat = new THREE.MeshStandardMaterial({
    name: 'GraniteLight',
    color: '#c9c4ba',
    roughness: 0.88,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2
  });
  if (!LITE) paveMaterial(apronMat, 'granite');

  const curbMat = new THREE.MeshStandardMaterial({
    name: 'RoadCurbDetail',
    color: '#8c8d8f',
    roughness: 0.90,
    metalness: 0.02,
    side: THREE.DoubleSide
  });
  const walkMat = new THREE.MeshStandardMaterial({
    name: 'RoadSidewalkDetail',
    color: '#9b9589',
    roughness: 0.94,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    name: 'RoadLineDetail',
    color: '#d4d5ce',
    roughness: 0.74,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -10
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    name: 'RoadCenterLineDetail',
    color: '#c79b36',
    roughness: 0.74,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -10
  });

  addMesh(asphalt, roadMat, 'GwanghwamunRoadRebuild');
  addMesh(apron, apronMat, 'GwanghwamunPlazaApronRebuild');
  addMesh(curb, curbMat, 'GwanghwamunRoadCurbs');
  addMesh(walk, walkMat, 'GwanghwamunRoadSidewalks');
  addMesh(white, whiteMat, 'GwanghwamunRoadLines');
  addMesh(yellow, yellowMat, 'GwanghwamunRoadYellowLines');

  return {
    root,
    setNight(b) {
      roadMat.envMapIntensity = 0.7 * (1 - 0.75 * b);
    }
  };
}
