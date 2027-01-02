// 전 도시 자동 교통·선박·열차·가로등 생성기
// - 로드된 도시 GLB의 _Roads / _Bridges / _Rails / _Water / _Terrain 메시를 2D 래스터로 분석해
//   별도 데이터 파일 없이도 실제 도로·다리 위 차량·가로등, 수면 위 유람선·페리, 철도 열차 경로를 추출함.
import * as THREE from 'three';
import { toLanes } from './road-tidy.js?v=377';
import { WAVE_SKIP_BOAT_IDS } from './data/wave-cities.js?v=377';

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function rasterMeshGroup(meshes, invMat, minX, minZ, maxX, maxZ, cell, clipR = 0, centerXZ = [0, 0]) {
  const nx = Math.ceil((maxX - minX) / cell) + 1;
  const nz = Math.ceil((maxZ - minZ) / cell) + 1;
  if (nx <= 4 || nz <= 4 || nx * nz > 1800000) return null;
  const N = nx * nz;
  const occ = new Uint8Array(N);
  const topY = new Float32Array(N).fill(-1e9);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const rel = new THREE.Matrix4();
  const [cx0, cz0] = centerXZ;
  const r2Lim = clipR > 0 ? clipR * clipR : 1e18;

  for (const m of meshes) {
    const g = m.geometry;
    const pos = g?.getAttribute('position');
    if (!pos) continue;
    const idx = g.getIndex();
    const count = idx ? idx.count : pos.count;
    rel.copy(invMat).multiply(m.matrixWorld);
    for (let k = 0; k + 2 < count; k += 3) {
      const a = idx ? idx.getX(k) : k;
      const b = idx ? idx.getX(k + 1) : k + 1;
      const c = idx ? idx.getX(k + 2) : k + 2;
      v0.fromBufferAttribute(pos, a).applyMatrix4(rel);
      v1.fromBufferAttribute(pos, b).applyMatrix4(rel);
      v2.fromBufferAttribute(pos, c).applyMatrix4(rel);
      const tx0 = Math.min(v0.x, v1.x, v2.x);
      const tx1 = Math.max(v0.x, v1.x, v2.x);
      const tz0 = Math.min(v0.z, v1.z, v2.z);
      const tz1 = Math.max(v0.z, v1.z, v2.z);
      const i0 = Math.max(0, Math.floor((tx0 - minX) / cell));
      const i1 = Math.min(nx - 1, Math.ceil((tx1 - minX) / cell));
      const j0 = Math.max(0, Math.floor((tz0 - minZ) / cell));
      const j1 = Math.min(nz - 1, Math.ceil((tz1 - minZ) / cell));
      if (i0 > i1 || j0 > j1) continue;
      const det = (v1.z - v2.z) * (v0.x - v2.x) + (v2.x - v1.x) * (v0.z - v2.z);
      if (Math.abs(det) < 1e-5) {
        const mx = (v0.x + v1.x + v2.x) / 3;
        const mz = (v0.z + v1.z + v2.z) / 3;
        if ((mx - cx0) ** 2 + (mz - cz0) ** 2 > r2Lim) continue;
        const ci = Math.round((mx - minX) / cell);
        const cj = Math.round((mz - minZ) / cell);
        if (ci >= 0 && cj >= 0 && ci < nx && cj < nz) {
          const q = cj * nx + ci;
          const yy = Math.max(v0.y, v1.y, v2.y);
          occ[q] = 1;
          if (yy > topY[q]) topY[q] = yy;
        }
        continue;
      }
      for (let j = j0; j <= j1; j++) {
        const pz = minZ + j * cell;
        for (let i = i0; i <= i1; i++) {
          const px = minX + i * cell;
          if ((px - cx0) ** 2 + (pz - cz0) ** 2 > r2Lim) continue;
          const w0 = ((v1.z - v2.z) * (px - v2.x) + (v2.x - v1.x) * (pz - v2.z)) / det;
          const w1 = ((v2.z - v0.z) * (px - v2.x) + (v0.x - v2.x) * (pz - v2.z)) / det;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.04 || w1 < -0.04 || w2 < -0.04) continue;
          const yy = v0.y * w0 + v1.y * w1 + v2.y * w2;
          const q = j * nx + i;
          occ[q] = 1;
          if (yy > topY[q]) topY[q] = yy;
        }
      }
    }
  }
  return { occ, topY, nx, nz, minX, minZ, cell };
}

function chamferDistOut(occ, nx, nz, cell, insideIsValid = true) {
  const N = nx * nz;
  const dist = new Float32Array(N);
  const BIG = 1e6;
  for (let k = 0; k < N; k++) {
    const isSolid = insideIsValid ? occ[k] : !occ[k];
    dist[k] = isSolid ? BIG : 0;
  }
  const d1 = cell;
  const d2 = cell * Math.SQRT2;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (dist[k] === 0) continue;
      let d = dist[k];
      if (i > 0) d = Math.min(d, dist[k - 1] + d1);
      if (j > 0) {
        d = Math.min(d, dist[k - nx] + d1);
        if (i > 0) d = Math.min(d, dist[k - nx - 1] + d2);
        if (i < nx - 1) d = Math.min(d, dist[k - nx + 1] + d2);
      }
      dist[k] = d;
    }
  }
  for (let j = nz - 1; j >= 0; j--) {
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      if (dist[k] === 0) continue;
      let d = dist[k];
      if (i < nx - 1) d = Math.min(d, dist[k + 1] + d1);
      if (j < nz - 1) {
        d = Math.min(d, dist[k + nx] + d1);
        if (i < nx - 1) d = Math.min(d, dist[k + nx + 1] + d2);
        if (i > 0) d = Math.min(d, dist[k + nx - 1] + d2);
      }
      dist[k] = d;
    }
  }
  return dist;
}

function traceCenterlineCorridors(grid, edgeDist, { minHalfW, stepLen, minLen, maxRoutes, yLift, dedupeR }) {
  const { occ, topY, nx, nz, minX, minZ, cell } = grid;
  const N = nx * nz;
  const cands = [];
  const stride = Math.max(2, Math.round(6 / cell));
  for (let j = 2; j < nz - 2; j += stride) {
    for (let i = 2; i < nx - 2; i += stride) {
      const k = j * nx + i;
      if (!occ[k] || edgeDist[k] < minHalfW || topY[k] < -1e6) continue;
      cands.push(k);
    }
  }
  cands.sort((a, b) => edgeDist[b] - edgeDist[a]);

  const used = new Uint8Array(N);
  const markUsed = (px, pz, rad) => {
    const r = Math.ceil(rad / cell);
    const ci = Math.round((px - minX) / cell);
    const cj = Math.round((pz - minZ) / cell);
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        const ii = ci + di;
        const jj = cj + dj;
        if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) used[jj * nx + ii] = 1;
      }
    }
  };

  const sampleAt = (x, z) => {
    const i = Math.round((x - minX) / cell);
    const j = Math.round((z - minZ) / cell);
    if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1) return null;
    const k = j * nx + i;
    if (!occ[k] || topY[k] < -1e6) return null;
    return { y: topY[k], d: edgeDist[k], used: used[k] };
  };

  const routes = [];
  const DIRS = 16;
  for (const seedK of cands) {
    if (routes.length >= maxRoutes) break;
    if (used[seedK]) continue;
    const sx = minX + (seedK % nx) * cell;
    const sz = minZ + ((seedK / nx) | 0) * cell;

    // Pick initial direction maximizing contiguous corridor run
    let bestDir = 0;
    let bestScore = -1;
    for (let d = 0; d < DIRS; d++) {
      const ang = (d / DIRS) * Math.PI * 2;
      const vx = Math.cos(ang);
      const vz = Math.sin(ang);
      let sc = 0;
      for (let s = 1; s <= 5; s++) {
        const sp = sampleAt(sx + vx * stepLen * s, sz + vz * stepLen * s);
        if (!sp || sp.d < minHalfW * 0.65) break;
        sc += sp.d;
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestDir = ang;
      }
    }
    if (bestScore <= 0) continue;

    const march = (startX, startZ, startAng) => {
      const pts = [];
      let cx = startX;
      let cz = startZ;
      let ang = startAng;
      for (let step = 0; step < 34; step++) {
        const cur = sampleAt(cx, cz);
        if (!cur || (step > 1 && cur.used)) break;
        if (pts.length > 0 && Math.abs(cur.y - (pts[pts.length - 1][1] - yLift)) > stepLen * 0.65) break;
        pts.push([cx, cur.y + yLift, cz]);
        // Try slight steering adjustments for smooth curvature
        let chosen = null;
        let topScore = -1;
        for (const da of [0, 0.22, -0.22, 0.44, -0.44]) {
          const na = ang + da;
          const nxP = cx + Math.cos(na) * stepLen;
          const nzP = cz + Math.sin(na) * stepLen;
          const nxt = sampleAt(nxP, nzP);
          if (!nxt || nxt.d < minHalfW * 0.55) continue;
          const alignBonus = 1 - Math.abs(da) * 0.4;
          const sc = nxt.d * alignBonus;
          if (sc > topScore) {
            topScore = sc;
            chosen = { x: nxP, z: nzP, ang: na };
          }
        }
        if (!chosen) break;
        cx = chosen.x;
        cz = chosen.z;
        ang = chosen.ang;
      }
      return pts;
    };

    const fwd = march(sx, sz, bestDir);
    const bwd = march(sx, sz, bestDir + Math.PI);
    const combined = [...bwd.slice(1).reverse(), ...fwd];
    if (combined.length < 3) continue;

    let totalLen = 0;
    for (let p = 1; p < combined.length; p++) {
      totalLen += Math.hypot(combined[p][0] - combined[p - 1][0], combined[p][2] - combined[p - 1][2]);
    }
    if (totalLen < minLen) continue;

    for (const pt of combined) markUsed(pt[0], pt[2], dedupeR);
    routes.push(combined);
  }
  return routes;
}

/**
 * 로드된 도시 GLB 모델에서 자동 교통(차량·가로등·열차·선박) 데이터를 생성.
 * @param {string} id
 * @param {THREE.Object3D} model
 * @param {{ clipR?: number, style?: string, lite?: boolean }} opts
 */
export function generateDioramaTrafficData(id, model, opts = {}) {
  const empty = { streetlights: [], trafficRoutes: [], trainRoutes: [], boatRoutes: [] };
  if (!model || opts.lite || id === 'giza-pyramid' || id === 'kr-gyeongju-bulguksa' || id === 'kr-hapcheon-haeinsa' || id === 'kr-andong-hahoe') {
    return empty;
  }
  if (id === 'aq-king-sejong') {
    const mk = (pts) => {
      pts._narrow = true;
      return pts;
    };
    const rMain = mk([
      [-105, 5.8, -56], [-62, 5.8, -68], [-25, 5.8, -78], [20, 5.8, -74],
      [68, 5.8, -58], [135, 6.2, -52], [220, 7.2, -50], [340, 10.5, -110],
      [480, 18.0, -240]
    ]);
    const rRadar = mk([
      [-45, 5.8, -75], [-92, 6.8, -10], [-145, 11.5, 88], [-192, 12.0, 82]
    ]);
    return { streetlights: [], trafficRoutes: [rMain, rRadar], trainRoutes: [], boatRoutes: [] };
  }
  if (id === 'bo-uyuni-salar') {
    const mk = (pts) => {
      pts._narrow = true;
      return pts;
    };
    const rA = mk([
      [1620, 0.12, 304], [1120, 0.12, 240], [545, 0.14, 165], [260, 0.12, 65],
      [92, 0.54, -2], [18, 0.54, -14], [-54, 0.54, -20], [-155, 0.34, -25],
      [-415, 0.12, -210], [-615, 0.12, -420]
    ]);
    const rB = mk(rA.slice().reverse().map(([x, y, z]) => [x + 2.6, y, z - 2.6]));
    return { streetlights: [], trafficRoutes: [rA, rB], trainRoutes: [], boatRoutes: [] };
  }

  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const roadMeshes = [];
  const waterMeshes = [];
  const landMeshes = [];
  const railMeshes = [];

  model.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.userData.infill || o.userData.hlPart) return;
    const nm = o.name || '';
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const mNames = mats.map((m) => m?.name || '').join(' ');
    if (/(^|_)Roads\b|BusanCore_Roads|Bridges\b/i.test(nm) || /RoadAsphalt|BridgeDeck/i.test(mNames)) {
      if (!/BC_Sidewalk|RoadLine|RoadCenterLine|RoadCurb/i.test(nm)) roadMeshes.push(o);
    }
    if (/Water\b/i.test(nm) || /Water$/i.test(mNames)) {
      waterMeshes.push(o);
    }
    if (/Terrain/i.test(nm)) {
      landMeshes.push(o);
    }
    // 'Trails'(산책로)까지 걸려 열차가 공원 길로 다니던 것 방지
    if (/(^|[_\s])Rails\b/i.test(nm) || /RailBallast|RailSteel/i.test(mNames)) {
      railMeshes.push(o);
    }
  });

  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty()) return empty;
  box.applyMatrix4(inv);
  const cx = (box.min.x + box.max.x) * 0.5;
  const cz = (box.min.z + box.max.z) * 0.5;
  const clipR = opts.clipR > 0 ? opts.clipR : Math.min(box.max.x - box.min.x, box.max.z - box.min.z) * 0.36;
  const minX = cx - clipR;
  const maxX = cx + clipR;
  const minZ = cz - clipR;
  const maxZ = cz + clipR;

  const streetlights = [];
  const trafficRoutes = [];
  // 덧씌운 모델이 철로를 직접 깔았으면 그 길을 씀
  const trainRoutes = [...(model.userData.trainRoutes || [])];
  const boatRoutes = [];

  // 1) Roads -> vehicles + roadside streetlights
  if (roadMeshes.length > 0) {
    const rCell = Math.max(3.0, (clipR * 2) / 1100);
    const rGrid = rasterMeshGroup(roadMeshes, inv, minX, minZ, maxX, maxZ, rCell, clipR * 0.96, [cx, cz]);
    if (rGrid) {
      const edgeDist = chamferDistOut(rGrid.occ, rGrid.nx, rGrid.nz, rGrid.cell, true);
      const rawRoutes = traceCenterlineCorridors(rGrid, edgeDist, {
        minHalfW: rCell * 1.25,
        stepLen: 22,
        minLen: 95,
        maxRoutes: clipR > 1500 ? 22 : 18,
        yLift: 0.14,
        dedupeR: 32
      });
      for (const pts of toLanes(rawRoutes, model, id)) trafficRoutes.push(pts); // 길 한가운데가 아니라 상·하행 차로로

      // Well-spaced streetlights along outer edges of real asphalt roads
      const { occ, topY, nx, nz, minX: rx0, minZ: rz0, cell: gCell } = rGrid;
      const LAMP_SPACING = 44;
      const lCell = LAMP_SPACING;
      const lampSeen = new Set();
      for (let j = 2; j < nz - 2; j += 2) {
        for (let i = 2; i < nx - 2; i += 2) {
          if (streetlights.length >= 135) break;
          const k = j * nx + i;
          if (!occ[k] || edgeDist[k] > 3.2 || topY[k] < -1e6) continue;
          const lx = rx0 + i * gCell;
          const lz = rz0 + j * gCell;
          if (hash2(lx * 0.13, lz * 0.17) > 0.65) continue;
          const gx = Math.round(lx / lCell);
          const gz = Math.round(lz / lCell);
          let tooClose = false;
          for (let dx = -1; dx <= 1 && !tooClose; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
              if (lampSeen.has(`${gx + dx},${gz + dz}`)) {
                tooClose = true;
                break;
              }
            }
          }
          if (tooClose) continue;
          // Face road center (gradient of edgeDist); arm points along +X so yaw = atan2(-gzD, gxD)
          const gxD = edgeDist[k + 1] - edgeDist[k - 1];
          const gzD = edgeDist[k + nx] - edgeDist[k - nx];
          if (Math.hypot(gxD, gzD) < 0.4) continue;
          const yaw = Math.atan2(-gzD, gxD);
          lampSeen.add(`${gx},${gz}`);
          streetlights.push([lx, topY[k] + 0.05, lz, yaw]);
        }
        if (streetlights.length >= 135) break;
      }
    }
  }

  // 2) Rails -> articulated passenger trains matching regional livery
  if (railMeshes.length > 0) {
    const tGrid = rasterMeshGroup(railMeshes, inv, minX, minZ, maxX, maxZ, 3.0, clipR * 0.94, [cx, cz]);
    if (tGrid) {
      const tEdge = chamferDistOut(tGrid.occ, tGrid.nx, tGrid.nz, tGrid.cell, true);
      const rawRails = traceCenterlineCorridors(tGrid, tEdge, {
        minHalfW: 1.5,
        stepLen: 26,
        minLen: 180,
        maxRoutes: 4,
        yLift: 0.35,
        dedupeR: 48
      });
      const livery = opts.style === 'japan'
        ? (id.includes('asakusa') ? 'metro3' : 'metro2')
        : opts.style === 'europe'
          ? 'ktx_sc'
          : 'ktx1';
      rawRails.forEach((pts, idx) => {
        trainRoutes.push({
          pts,
          livery: idx % 2 === 1 && opts.style === 'japan' ? 'gyeongui' : livery,
          cars: 5,
          speed: 22,
          initDist: idx * 75
        });
      });
    }
  }

  // 3) Water -> river cruises / ferries strictly in deep wide rivers/bays (skip closed fountain lakes, dry ponds, castle moats & shallow inland creeks/lakes)
  const SKIP_BOAT_IDS = new Set([
    'dubai-burj', 'agra-tajmahal', 'jp-osaka-castle', 'jp-himeji-castle',
    'kr-gyeongju-historic', 'kr-suwon-hwaseong', 'kr-jeonju-hanok', 'kr-andong-hahoe',
    'kr-sejong-lake', 'kr-ulsan-taehwagang', 'kr-jeju-seongsan', 'kr-daejeon-expo',
    'kr-andong-wolyeong', 'kr-gangneung-gyeongpo', 'kr-chuncheon-lake', 'kr-buyeo-gungnamji',
    ...WAVE_SKIP_BOAT_IDS
  ]);
  if (waterMeshes.length > 0 && !SKIP_BOAT_IDS.has(id)) {
    const wCell = Math.max(10.0, (clipR * 2) / 500);
    const wGrid = rasterMeshGroup(waterMeshes, inv, minX, minZ, maxX, maxZ, wCell, clipR * 1.05, [cx, cz]);
    if (wGrid) {
      const lGrid = landMeshes.length > 0 ? rasterMeshGroup(landMeshes, inv, minX, minZ, maxX, maxZ, wCell, clipR * 1.05, [cx, cz]) : null;
      if (lGrid) {
        for (let k = 0; k < wGrid.occ.length; k++) {
          if (wGrid.occ[k] && lGrid.occ[k] && lGrid.topY[k] > wGrid.topY[k] - 0.15) {
            wGrid.occ[k] = 0; // Land overlaps water plane
          }
        }
      }
      const shoreDist = chamferDistOut(wGrid.occ, wGrid.nx, wGrid.nz, wGrid.cell, true);
      const rawBoats = traceCenterlineCorridors(wGrid, shoreDist, {
        minHalfW: 48,
        stepLen: 45,
        minLen: 320,
        maxRoutes: 4,
        yLift: 0.08,
        dedupeR: 110
      });
      rawBoats.forEach((pts, idx) => {
        const minClear = pts.reduce((acc, p) => {
          const ci = Math.round((p[0] - wGrid.minX) / wGrid.cell);
          const cj = Math.round((p[2] - wGrid.minZ) / wGrid.cell);
          const k = cj * wGrid.nx + ci;
          return Math.min(acc, k >= 0 && k < shoreDist.length ? shoreDist[k] : 0);
        }, 1e9);
        const isWideBay = minClear >= 75 && idx === 0;
        boatRoutes.push({
          pts,
          kind: isWideBay ? 'cruise' : 'waterbus',
          speed: isWideBay ? 11.5 : 14.5,
          ships: isWideBay ? 1 : 2
        });
      });
    }
  }

  return { streetlights, trafficRoutes, trainRoutes, boatRoutes };
}
