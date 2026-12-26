// 서울 청크 땅색 다듬기 (클로드): 원본 GLB 는 시가지 바닥이 거의 검정(선형 0.04)이고 차도가 더 밝아서
// 위에서 보면 도시가 '회색 도면'처럼 보임. 불러온 사본에서만 색을 바꿈:
//   · 시가지 바닥(무채색 어두운 꼭짓점) → 밝은 보도·대지 콘크리트 톤 (자리마다 조금씩 다른 얼룩)
//   · 차도·주차장 → 진한 아스팔트
// 셰이더는 건드리지 않음 (city.js 의 지형·도로 셰이더가 이 색 위에 그대로 결을 입힘).
import * as THREE from 'three';

// 바탕 지형(seoul-terrain) 시가지 색과 맞춘 화면색(sRGB) 기준 톤
export const GROUND_TONE = {
  lot: [0.47, 0.46, 0.43], // 보도·대지
  lotWarm: [0.52, 0.49, 0.44], // 따뜻한 쪽 (흙·보도블록)
  lotCool: [0.40, 0.41, 0.42], // 차가운 쪽 (콘크리트)
  lotEurope: [0.54, 0.51, 0.46], // 유럽 석회암·포장 광장
  lotEuropeWarm: [0.58, 0.54, 0.47],
  road: '#3b3d41',
  parking: '#4d5058',
  bridge: '#5a5d63',
  trail: '#8e897d'
};

const toLin = (v) => Math.pow(v, 2.2);
const hash = (x, z) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
// 부드러운 값 잡음 (꼭짓점 간격 ~10–30m 이라 60m 쯤 얼룩이 자연스러움)
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// 땅덮개(seoul-cover) 숲·공원인데 청크가 시가지 바닥으로 칠한 꼭짓점 → 초록.
// 남산처럼 숲이 청크 경계에서 직선으로 뚝 끊기던 것을 이어 줌.
// sample(xSeoul, zSeoul) → { forest: 0..1, park: 0..1 } , toSeoul: model-local → Seoul 좌표 행렬
export function greenFromCover(model, toSeoul, sample) {
  if (!model || model.userData.coverGreened) return;
  model.userData.coverGreened = true;
  const p = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!o.isMesh || !/Terrain/.test(o.name || '')) return;
    const mask = o.geometry.userData.urbanMask;
    const col = o.geometry.getAttribute('color');
    const pos = o.geometry.getAttribute('position');
    if (!mask || !col || !pos) return;
    let changed = 0;
    for (let i = 0; i < col.count; i++) {
      if (!mask[i]) continue;
      p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(toSeoul);
      const { forest, park } = sample(p.x, p.z);
      if (forest < 0.5 && park < 0.5) continue;
      const n = vnoise(p.x / 40, p.z / 40);
      if (forest >= 0.5) col.setXYZ(i, 0.018 + 0.012 * n, 0.062 + 0.03 * n, 0.016 + 0.01 * n);
      else col.setXYZ(i, 0.035 + 0.015 * n, 0.09 + 0.03 * n, 0.028 + 0.01 * n);
      changed++;
    }
    if (changed) col.needsUpdate = true;
  });
}

export function retoneCityGround(model, opts = {}) {
  if (!model || model.userData.groundRetoned) return;
  model.userData.groundRetoned = true;
  const isEur = opts.style === 'europe';
  const [lr, lg, lb] = (isEur ? GROUND_TONE.lotEurope : GROUND_TONE.lot).map(toLin);
  const [wr, wg, wb] = (isEur ? GROUND_TONE.lotEuropeWarm : GROUND_TONE.lotWarm).map(toLin);
  const [cr, cg, cb] = GROUND_TONE.lotCool.map(toLin);
  const isDiorama = !!opts.diorama;
  const skipVerts = !!opts.skipTerrainVertexColor;
  const p = new THREE.Vector3();
  const done = new Set();
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  model.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || done.has(m)) continue;
      const n = m.name || '';
      if (n === 'RoadAsphalt') m.color.set(GROUND_TONE.road);
      else if (n === 'ParkingAsphalt') m.color.set(GROUND_TONE.parking);
      else if (n === 'BridgeDeck') m.color.set(GROUND_TONE.bridge);
      // 공원 산책로: 원본은 거의 흰색이라 잔디 위에 굵은 분필 선처럼 보였음 → 차분한 보도블록 색
      else if (n === 'TrailPath') m.color.set(GROUND_TONE.trail);
      else continue;
      done.add(m);
    }
    if (skipVerts || !/Terrain/.test(o.name || '')) return;
    const col = o.geometry.getAttribute('color');
    const pos = o.geometry.getAttribute('position');
    if (!col || !pos) return;
    const rel = inv.clone().multiply(o.matrixWorld);
    let changed = 0;
    // 다시 칠한 시가지 꼭짓점 표시 (땅덮개 숲·공원 자리 판정 및 인필에 사용)
    const mask = new Uint8Array(col.count);
    o.geometry.userData.urbanMask = mask;
    for (let i = 0; i < col.count; i++) {
      const r = col.getX(i), g = col.getY(i), b = col.getZ(i);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (isDiorama) {
        // 일반/해외/일본/지방 GLB의 회색 시가지 콘크리트((0.21, 0.23, 0.25))만 선택: 공원 초록·모래·하천·눈 제외
        if (mx > 0.31 || mx < 0.02 || g > Math.max(r, b) * 1.06 || b > r * 1.32 + 0.015 || r > b + 0.035) continue;
      } else {
        // 서울 청크 시가지 바닥만: 어둡고(선형 0.08 미만) 거의 무채색. 잔디(초록)·물(파랑)은 그대로
        if (mx > 0.08 || mx - mn > 0.025) continue;
      }
      p.fromBufferAttribute(pos, i).applyMatrix4(rel);
      const n1 = vnoise(p.x / 70, p.z / 70);
      const n2 = vnoise(p.x / 23 + 31.7, p.z / 23 - 8.3);
      const t = n1 * 0.7 + n2 * 0.3;
      const k = 0.88 + 0.22 * n2;
      let R, G, B;
      if (t < 0.5) {
        const s = t / 0.5;
        R = cr + (lr - cr) * s; G = cg + (lg - cg) * s; B = cb + (lb - cb) * s;
      } else {
        const s = (t - 0.5) / 0.5;
        R = lr + (wr - lr) * s; G = lg + (wg - lg) * s; B = lb + (wb - lb) * s;
      }
      col.setXYZ(i, R * k, G * k, B * k);
      mask[i] = 1;
      changed++;
    }
    if (changed) col.needsUpdate = true;
  });
}
