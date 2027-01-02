// 공용 광역 도시 외곽 빌더 (파리·런던 등 ±3km+ 조각 하천 대지·도로·강·만사르 지붕·가로수)
// - 도로(RoadAsphalt)·강물(HanRiverWater)·지붕(CityBuildingRoof)·나무(SeoulMountainForestMat) 이름을 그대로 써
//   city.js의 실사 PBR/Fresnel 물·젖은 아스팔트·수관 셰이더가 외곽 시가지까지 자연스럽게 이어짐.
import { TV_BROWSER } from './tv-remote.js?v=374';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=374';

const LITE = TV_BROWSER;

function makeWallFacadeTex({
  base = '#ded6c6',
  stoneLine = 'rgba(92,84,72,0.24)',
  winDay = '#1f2937',
  balcony = '#262b33',
  arcade = '#24201c',
  lit = false
} = {}) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = lit ? '#000000' : base;
  g.fillRect(0, 0, 512, 512);

  const floors = 12;
  const cols = 14;
  const fh = 512 / floors;
  const cw = 512 / cols;

  for (let f = 0; f < floors; f++) {
    const y0 = f * fh;
    const isGround = f === floors - 1;
    if (!lit) {
      g.fillStyle = stoneLine;
      g.fillRect(0, y0, 512, isGround ? 4 : 2.5);
      if (f === 2 || f === 7) {
        g.fillStyle = 'rgba(255,252,244,0.24)';
        g.fillRect(0, y0 + 2.5, 512, 2.5);
      }
    }
    const bandSeed = Math.abs(Math.sin((f + 3.1) * 11.7)) % 1.0;
    for (let col = 0; col < cols; col++) {
      const x0 = col * cw;
      const cluster = Math.abs(Math.sin(Math.floor(col / 3) * 17.3 + f * 31.7)) % 1.0;
      const hash = Math.abs(Math.sin((f + 1.3) * 23.7 + (col + 2.1) * 47.9)) % 1.0;
      const padX = isGround ? 4.5 : 5.5;
      const padT = isGround ? 7.5 : 7.0;
      const padB = isGround ? 2.5 : 7.0;
      const ww = cw - padX * 2;
      const wh = fh - padT - padB;
      if (lit) {
        // 비균일 아파트·오피스 클러스터 점등 (체커보드 격자 제거, 자연스러운 온도차 조명)
        const prob = isGround ? 0.54 : (cluster > 0.42 ? 0.42 : 0.14);
        if (hash < prob && bandSeed > 0.14) {
          const gr = g.createLinearGradient(0, y0 + padT, 0, y0 + padT + wh);
          if (hash < 0.08) {
            gr.addColorStop(0, '#dbeafe');
            gr.addColorStop(1, '#6088b8');
          } else {
            gr.addColorStop(0, hash < 0.22 ? '#ffebb8' : '#ffd078');
            gr.addColorStop(1, '#b56e20');
          }
          g.fillStyle = gr;
          g.fillRect(x0 + padX, y0 + padT, ww, wh);
        }
      } else {
        g.fillStyle = isGround ? arcade : winDay;
        g.fillRect(x0 + padX, y0 + padT, ww, wh);
        g.fillStyle = hash > 0.5 ? 'rgba(155, 195, 228, 0.24)' : 'rgba(120, 155, 188, 0.16)';
        g.fillRect(x0 + padX + 1.5, y0 + padT + 1.5, ww * 0.42, wh * 0.55);
        g.fillStyle = 'rgba(235,230,220,0.40)';
        g.fillRect(x0 + cw * 0.5 - 0.8, y0 + padT, 1.6, wh);
        if (!isGround && (f === 2 || f === 6)) {
          g.fillStyle = balcony;
          g.fillRect(x0 + padX - 1.5, y0 + padT + wh - 4.5, ww + 3, 3.5);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeRoofTex(base = '#323842', seam = '#1f242c') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = seam;
  for (let i = 0; i < 128; i += 16) {
    g.fillRect(i, 0, 2, 128);
    g.fillRect(0, i, 128, 1);
  }
  g.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 8; y < 128; y += 32) {
    for (let x = 8; x < 128; x += 32) g.fillRect(x, y, 8, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeUrbanBlockTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c8ccd2';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#b4b8bf';
  for (let i = 0; i < 900; i++) {
    const x = (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1) * 252;
    const y = (Math.abs(Math.sin(i * 78.233) * 19341.123) % 1) * 252;
    g.fillRect(x, y, 4, 4);
  }
  g.strokeStyle = 'rgba(85,90,98,0.22)';
  g.lineWidth = 2;
  for (let k = 0; k <= 256; k += 64) {
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 256); g.stroke();
    g.beginPath(); g.moveTo(0, k); g.lineTo(256, k); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function distToSegSq(px, pz, x0, z0, x1, z1) {
  const vx = x1 - x0;
  const vz = z1 - z0;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-4) return (px - x0) * (px - x0) + (pz - z0) * (pz - z0);
  const t = Math.max(0, Math.min(1, ((px - x0) * vx + (pz - z0) * vz) / lenSq));
  const dx = px - (x0 + t * vx);
  const dz = pz - (z0 + t * vz);
  return dx * dx + dz * dz;
}

function buildWaterSpatialCheck(water) {
  const segs = [];
  for (let i = 0; i + 4 < water.length; i += 5) {
    const x0 = water[i], z0 = water[i + 1], x1 = water[i + 2], z1 = water[i + 3], hw = water[i + 4];
    const pad = hw + 26;
    segs.push([
      x0, z0, x1, z1, hw,
      Math.min(x0, x1) - pad, Math.max(x0, x1) + pad,
      Math.min(z0, z1) - pad, Math.max(z0, z1) + pad
    ]);
  }
  return function waterClearance(px, pz) {
    let best = 9999;
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k];
      if (px < s[5] || px > s[6] || pz < s[7] || pz > s[8]) continue;
      const d = Math.sqrt(distToSegSq(px, pz, s[0], s[1], s[2], s[3])) - s[4];
      if (d < best) best = d;
    }
    return best;
  };
}

function buildRoadSpatialCheck(roads) {
  const segs = [];
  for (let i = 0; i + 4 < roads.length; i += 5) {
    const x0 = roads[i], z0 = roads[i + 1], x1 = roads[i + 2], z1 = roads[i + 3], hw = roads[i + 4] * 0.5;
    const pad = hw + 28;
    segs.push([
      x0, z0, x1, z1, hw,
      Math.min(x0, x1) - pad, Math.max(x0, x1) + pad,
      Math.min(z0, z1) - pad, Math.max(z0, z1) + pad
    ]);
  }
  return function roadClearance(px, pz) {
    let best = 9999;
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k];
      if (px < s[5] || px > s[6] || pz < s[7] || pz > s[8]) continue;
      const d = Math.sqrt(distToSegSq(px, pz, s[0], s[1], s[2], s[3])) - s[4];
      if (d < best) best = d;
    }
    return best;
  };
}

function buildCarvedOuterGroundGeo(cxCenter, czCenter, outerR, baseG, waterClearance) {
  const step = 36;
  const minX = cxCenter - outerR;
  const maxX = cxCenter + outerR;
  const minZ = czCenter - outerR;
  const maxZ = czCenter + outerR;
  const nx = Math.ceil((maxX - minX) / step);
  const nz = Math.ceil((maxZ - minZ) / step);
  const stride = nx + 1;
  const pos = new Float32Array(stride * (nz + 1) * 3);
  const uvs = new Float32Array(stride * (nz + 1) * 2);

  for (let j = 0; j <= nz; j++) {
    const wz = minZ + j * step;
    for (let i = 0; i <= nx; i++) {
      const wx = minX + i * step;
      const k = j * stride + i;
      const clr = waterClearance(wx, wz);
      let y = baseG - 0.08;
      // 강물 채널(hw+12m 이내)은 실제 하상 -2.2m까지 부드럽게 파내어 0.0m 수면과 제방 형성
      if (clr < 14) {
        const bankT = Math.max(0, Math.min(1, (clr + 10) / 24));
        const smooth = bankT * bankT * (3 - 2 * bankT);
        y = -2.2 + (baseG - 0.08 + 2.2) * smooth;
      }
      pos[k * 3] = wx;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = wz;
      uvs[k * 2] = wx * 0.015;
      uvs[k * 2 + 1] = wz * 0.015;
    }
  }

  const idx = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const mx = minX + (i + 0.5) * step;
      const mz = minZ + (j + 0.5) * step;
      // 핵심 ±1042m GLB 타일 내부는 건드리지 않아 템스·센강 GLB 수면과 절대 겹치지 않음
      if (Math.abs(mx) < 1042 && Math.abs(mz) < 1042) continue;
      if (Math.hypot(mx - cxCenter, mz - czCenter) > outerR + 80) continue;
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 위(+Y) 법선 반시계(CCW) 삼각형 권선 보장
function appendRibbonQuad(pos, norm, uvs, idx, x0, z0, x1, z1, halfW, y, vStep = 0.05) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.5) return;
  const nx = (-dz / len) * halfW;
  const nz = (dx / len) * halfW;
  const base = pos.length / 3;
  pos.push(
    x0 + nx, y, z0 + nz,
    x0 - nx, y, z0 - nz,
    x1 + nx, y, z1 + nz,
    x1 - nx, y, z1 - nz
  );
  norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  const vLen = len * vStep;
  uvs.push(0, 0, 1, 0, 0, vLen, 1, vLen);
  idx.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
}

function buildIndexedMesh(pos, norm, uvs, idx, mat, name) {
  if (!idx.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildSurroundMetropolis(root, cfg) {
  const {
    prefix,
    centerXZ,
    outerR = 3200,
    maxKeepR = 2600,
    baseG = 0.58,
    groundHex = 0x454950,
    bldgs = [],
    parks = [],
    roads = [],
    water = [],
    trees = [],
    heroClear = [],
    wallTheme = {},
    roofHex = '#323944',
    isGlassCol = [0.56, 0.66, 0.76],
    isStoneCol = [0.88, 0.83, 0.75]
  } = cfg;
  const [cxCenter, czCenter] = centerXZ;
  const waterClearance = buildWaterSpatialCheck(water);
  const roadClearance = buildRoadSpatialCheck(roads);

  // 1) 조각된 하천·도시 외곽 지반 (±1042m GLB 바깥만 덮고 강줄기는 -2.2m 하상으로 파냄)
  const padGeo = buildCarvedOuterGroundGeo(cxCenter, czCenter, outerR + 280, baseG, waterClearance);
  const padMesh = new THREE.Mesh(
    padGeo,
    new THREE.MeshStandardMaterial({
      name: `${prefix}OuterGround`,
      color: groundHex,
      map: makeUrbanBlockTex(),
      roughness: 0.90,
      metalness: 0.04
    })
  );
  padMesh.name = `${prefix}OuterGround`;
  padMesh.receiveShadow = true;
  root.add(padMesh);

  // 2) 외곽 공원 녹지 (강 위가 아닌 육지 공원만 자연 녹지로 배치)
  if (parks.length > 0) {
    const pArr = [];
    for (let i = 0; i + 3 < parks.length; i += 4) {
      if (waterClearance(parks[i], parks[i + 1]) < 12) continue;
      const g = new THREE.BoxGeometry(parks[i + 2], 0.24, parks[i + 3]);
      g.translate(parks[i], baseG - 0.02, parks[i + 1]);
      const q = g.index ? g.toNonIndexed() : g;
      if (q.attributes.uv) q.deleteAttribute('uv');
      pArr.push(q);
    }
    if (pArr.length) {
      const pMesh = new THREE.Mesh(
        mergeGeometries(pArr),
        new THREE.MeshStandardMaterial({ name: `${prefix}OuterParks`, color: 0x3f5838, roughness: 0.94 })
      );
      pMesh.name = `${prefix}OuterParks`;
      pMesh.receiveShadow = true;
      root.add(pMesh);
    }
  }

  // 3) 외곽 센강/템스강 수면 (y = 0.00 → 긴 직선 구간 분할 + GLB WaterMesh와 완벽 동일 고도)
  if (water.length > 0) {
    const wp = [], wn = [], wu = [], wi = [];
    for (let i = 0; i + 4 < water.length; i += 5) {
      const x0 = water[i], z0 = water[i + 1], x1 = water[i + 2], z1 = water[i + 3], hw = water[i + 4];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const sub = Math.max(1, Math.ceil(segLen / 65));
      for (let s = 0; s < sub; s++) {
        const t0 = s / sub;
        const t1 = (s + 1) / sub;
        appendRibbonQuad(
          wp, wn, wu, wi,
          x0 + (x1 - x0) * t0, z0 + (z1 - z0) * t0,
          x0 + (x1 - x0) * t1, z0 + (z1 - z0) * t1,
          hw, 0.0, 0.01
        );
      }
    }
    const wMat = new THREE.MeshStandardMaterial({
      name: 'HanRiverWater',
      color: 0x0a354d,
      roughness: 0.14,
      metalness: 0.34
    });
    const wMesh = buildIndexedMesh(wp, wn, wu, wi, wMat, `${prefix}OuterWater`);
    if (wMesh) {
      wMesh.castShadow = false;
      root.add(wMesh);
    }
  }

  // 4) 외곽 간선도로·방사형 대로 (짧은 <=22m 동일방향 도로 끊김 자동 연결 + 강 위 교량 고가 처리)
  if (roads.length > 0) {
    const rp = [], rn = [], ru = [], ri = [];
    const mp = [], mn = [], mu = [], mi = [];
    const segCount = Math.floor(roads.length / 5);
    const epGrid = new Map();
    const epCell = 24.0;
    const epKey = (x, z) => `${Math.floor(x / epCell)},${Math.floor(z / epCell)}`;
    const segDirs = new Float32Array(segCount * 2);
    for (let s = 0; s < segCount; s++) {
      const i = s * 5;
      const x0 = roads[i], z0 = roads[i + 1], x1 = roads[i + 2], z1 = roads[i + 3];
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 4.0) continue;
      const ux = (x1 - x0) / len, uz = (z1 - z0) / len;
      segDirs[s * 2] = ux;
      segDirs[s * 2 + 1] = uz;
      for (const [px, pz, ox, oz] of [[x0, z0, -ux, -uz], [x1, z1, ux, uz]]) {
        const k = epKey(px, pz);
        let arr = epGrid.get(k);
        if (!arr) epGrid.set(k, (arr = []));
        arr.push([s, px, pz, ox, oz, roads[i + 4]]);
      }
    }
    const pushRoadRibbon = (x0, z0, x1, z1, w) => {
      const midClr = waterClearance((x0 + x1) * 0.5, (z0 + z1) * 0.5);
      const yR = midClr < 4 ? baseG + 5.2 : baseG + 0.08;
      appendRibbonQuad(rp, rn, ru, ri, x0, z0, x1, z1, w * 0.5, yR, 0.05);
      if (w >= 7.5) {
        appendRibbonQuad(mp, mn, mu, mi, x0, z0, x1, z1, 0.24, yR + 0.08, 0.08);
      }
    };
    for (let i = 0; i + 4 < roads.length; i += 5) {
      pushRoadRibbon(roads[i], roads[i + 1], roads[i + 2], roads[i + 3], roads[i + 4]);
    }
    // Bridge aligned collinear gaps (0.5m..22m) once per endpoint pair
    for (let s = 0; s < segCount; s++) {
      const i = s * 5;
      const ux = segDirs[s * 2], uz = segDirs[s * 2 + 1];
      if (ux === 0 && uz === 0) continue;
      const x0 = roads[i], z0 = roads[i + 1], x1 = roads[i + 2], z1 = roads[i + 3], wA = roads[i + 4];
      for (const [ax, az, oxA, ozA] of [[x0, z0, -ux, -uz], [x1, z1, ux, uz]]) {
        const gx0 = Math.floor(ax / epCell), gz0 = Math.floor(az / epCell);
        let best = null, bestD2 = 22.0 * 22.0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const arr = epGrid.get(`${gx0 + dx},${gz0 + dz}`);
            if (!arr) continue;
            for (let m = 0; m < arr.length; m++) {
              const [sB, bx, bz, oxB, ozB, wB] = arr[m];
              if (sB <= s || Math.abs(wA - wB) > 4.5) continue;
              if (oxA * oxB + ozA * ozB > -0.90) continue;
              const vx = bx - ax, vz = bz - az;
              const d2 = vx * vx + vz * vz;
              if (d2 < 0.25 || d2 >= bestD2) continue;
              const fwd = vx * oxA + vz * ozA;
              const lat = Math.abs(vx * (-ozA) + vz * oxA);
              if (fwd > 0.2 && lat < 2.2) {
                bestD2 = d2;
                best = [bx, bz, Math.min(wA, wB)];
              }
            }
          }
        }
        if (best) pushRoadRibbon(ax, az, best[0], best[1], best[2]);
      }
    }
    const rMat = new THREE.MeshStandardMaterial({
      name: 'RoadAsphalt',
      color: 0x262b33,
      roughness: 0.78,
      metalness: 0.10
    });
    const mMat = new THREE.MeshStandardMaterial({
      name: 'RoadMarking',
      color: 0xd5dade,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8
    });
    const rMesh = buildIndexedMesh(rp, rn, ru, ri, rMat, `${prefix}OuterRoads`);
    const mMesh = buildIndexedMesh(mp, mn, mu, mi, mMat, `${prefix}OuterRoadMarks`);
    if (rMesh) root.add(rMesh);
    if (mMesh) root.add(mMesh);
  }

  // 5) 외곽 시가지 건물 (벽면 4면 창문/발코니 + 상단 징크·슬레이트 지붕 + 하단 지반 밀착 앵커링)
  let bodyMat = null;
  const bN = Math.floor(bldgs.length / 7);
  if (bN > 0) {
    const unitB = new THREE.BoxGeometry(1, 1, 1);
    unitB.translate(0, 0.5, 0);
    bodyMat = new THREE.MeshStandardMaterial({
      name: 'CityBuildingHaussmann',
      color: 0xffffff,
      map: makeWallFacadeTex({ ...wallTheme, lit: false }),
      emissiveMap: makeWallFacadeTex({ ...wallTheme, lit: true }),
      roughness: 0.80,
      metalness: 0.08,
      emissive: 0xffd596,
      emissiveIntensity: 0
    });
    bodyMat.userData = { ...(bodyMat.userData || {}), preserveEmissiveMap: true };
    const roofCapMat = new THREE.MeshStandardMaterial({
      name: 'CityBuildingRoof',
      color: 0xffffff,
      map: makeRoofTex(roofHex, '#1c222a'),
      roughness: 0.74,
      metalness: 0.24
    });
    const inst = new THREE.InstancedMesh(unitB, [bodyMat, bodyMat, roofCapMat, roofCapMat, bodyMat, bodyMat], bN);
    inst.name = `${prefix}SurroundBuildings`;
    inst.castShadow = !LITE;
    inst.receiveShadow = true;

    // 실제 오스만·빅토리안 절두 사각뿔 만사르(Mansard) 경사 지붕 프러스텀
    const mansardGeo = new THREE.CylinderGeometry(0.46, 0.70, 1.0, 4);
    mansardGeo.rotateY(Math.PI / 4);
    mansardGeo.translate(0, 0.5, 0);
    const roofInst = new THREE.InstancedMesh(mansardGeo, roofCapMat, bN);
    roofInst.name = `${prefix}SurroundMansards`;
    roofInst.castShadow = false;
    roofInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const rDummy = new THREE.Object3D();
    const col = new THREE.Color();
    let count = 0;
    let rCount = 0;
    for (let i = 0; i + 6 < bldgs.length; i += 7) {
      const cx = bldgs[i];
      const cz = bldgs[i + 1];
      if (Math.hypot(cx - cxCenter, cz - czCenter) > maxKeepR) continue;
      if (waterClearance(cx, cz) < 8) continue;
      const w = bldgs[i + 2];
      const d = bldgs[i + 3];
      if (roadClearance(cx, cz) < Math.max(1.5, Math.min(w, d) * 0.40)) continue;
      let blocked = false;
      for (const [hx, hz, hr] of heroClear) {
        if ((cx - hx) * (cx - hx) + (cz - hz) * (cz - hz) < hr * hr) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      const yaw = (bldgs[i + 4] * Math.PI) / 180;
      const h = bldgs[i + 5];
      const isMod = bldgs[i + 6] === 1;

      dummy.position.set(cx, baseG - 0.35, cz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(w, h + 0.35, d);
      dummy.updateMatrix();
      inst.setMatrixAt(count, dummy.matrix);

      const vTint = 0.88 + ((count * 29) % 100) * 0.0022;
      if (isMod) col.setRGB(isGlassCol[0] * vTint, isGlassCol[1] * vTint, isGlassCol[2] * vTint);
      else col.setRGB(isStoneCol[0] * vTint, isStoneCol[1] * vTint, isStoneCol[2] * vTint);
      inst.setColorAt(count, col);

      if (!isMod && h < 42) {
        rDummy.position.set(cx, baseG + h - 0.05, cz);
        rDummy.rotation.set(0, yaw, 0);
        rDummy.scale.set(w * 0.98, Math.min(4.2, Math.max(2.2, h * 0.16)), d * 0.98);
        rDummy.updateMatrix();
        roofInst.setMatrixAt(rCount++, rDummy.matrix);
      }
      count++;
    }
    inst.count = count;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);

    roofInst.count = rCount;
    roofInst.instanceMatrix.needsUpdate = true;
    root.add(roofInst);
  }

  // 6) 외곽 가로수·공원 수목 ([x, z] 2-stride 쌍!) — 고정밀 다분지 활엽수
  const tN = Math.floor(trees.length / 2);
  if (tN > 0) {
    const { urbanZelkova } = getBotanicalTreeTemplates();
    const { heroMat } = getBotanicalMaterials();
    const tInst = new THREE.InstancedMesh(urbanZelkova, heroMat, tN);
    tInst.name = `${prefix}SurroundTrees`;
    tInst.userData.sharedTreeAsset = true;
    tInst.castShadow = false;
    tInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const tCol = new THREE.Color();
    let tCount = 0;
    for (let i = 0; i + 1 < trees.length; i += 2) {
      const tx = trees[i];
      const tz = trees[i + 1];
      if (Math.hypot(tx - cxCenter, tz - czCenter) > maxKeepR) continue;
      if (waterClearance(tx, tz) < 6) continue;
      if (roadClearance(tx, tz) < 1.8) continue;
      let blocked = false;
      for (const [hx, hz, hr] of heroClear) {
        if ((tx - hx) * (tx - hx) + (tz - hz) * (tz - hz) < (hr * 0.95) ** 2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      const sc = 0.92 + ((tCount * 37) % 100) * 0.0048;
      dummy.position.set(tx, baseG - 0.15, tz);
      dummy.rotation.set(0, ((tCount * 73) % 360) * (Math.PI / 180), 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      tInst.setMatrixAt(tCount, dummy.matrix);
      const gv = 0.86 + ((tCount * 17) % 100) * 0.0018;
      tCol.setRGB(0.84 * gv, 0.92 * gv, 0.80 * gv);
      tInst.setColorAt(tCount, tCol);
      tCount++;
    }
    tInst.count = tCount;
    tInst.instanceMatrix.needsUpdate = true;
    if (tInst.instanceColor) tInst.instanceColor.needsUpdate = true;
    root.add(tInst);
  }

  return bodyMat;
}
