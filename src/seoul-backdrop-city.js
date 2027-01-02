// 서울 바탕 시가지: 청크(GLB) 밖을 실제 서울처럼 채우는 원경 건물들.
// OSM 땅덮개(물·숲·공원·큰길)를 피해서 세 갈래로 깖:
//  - 아파트 단지: 남향 판상형 동이 같은 방향으로 줄지어 (15~25층)
//  - 빌라·다가구 골목: 3~5층 작은 건물이 빽빽, 옥상은 초록 방수페인트가 많음
//  - 큰길가 상가·업무: 6~20층, 가끔 고층 유리 빌딩
// 2km 칸마다 InstancedMesh 하나: 화면 밖 칸은 그리지 않고, 먼 칸은 키 큰 건물부터 일부만 그림.
// 청크가 올라온 자리의 건물은 CPU에서 한 번 빼고 다시 채움 (꼭짓점 셰이더 반복 없음).
// 창문·층 띠·밤 불빛은 조각 셰이더에서 건물 크기(m)에 맞춰 그림.
import { TV_BROWSER } from './tv-remote.js?v=374';
import * as THREE from 'three';
import { SEOUL_FAR_ROADS } from './data/seoul-far-roads.js?v=374';
import { getPerfLevel } from './perf-governor.js?v=374';

const NEAR_BY_LEVEL = [3200, 3200, 2600, 1900, 1400];

const CELL = 3000;
const TYPE_VILLA = 0;
const TYPE_APT = 1;
const TYPE_SHOP = 2;
const TYPE_TOWER = 3;

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

// 바닥 없는 단위 상자 (x,z: -0.5~0.5, y: 0~1)
function unitBox() {
  const P = [], N = [];
  const quad = (a, b, c, d, n) => {
    for (const v of [a, b, c, a, c, d]) { P.push(...v); N.push(...n); }
  };
  const h = 0.5;
  quad([-h, 0, h], [h, 0, h], [h, 1, h], [-h, 1, h], [0, 0, 1]);
  quad([h, 0, -h], [-h, 0, -h], [-h, 1, -h], [h, 1, -h], [0, 0, -1]);
  quad([h, 0, h], [h, 0, -h], [h, 1, -h], [h, 1, h], [1, 0, 0]);
  quad([-h, 0, -h], [-h, 0, h], [-h, 1, h], [-h, 1, -h], [-1, 0, 0]);
  quad([-h, 1, h], [h, 1, h], [h, 1, -h], [-h, 1, -h], [0, 1, 0]);
  return { pos: new Float32Array(P), nrm: new Float32Array(N) };
}

const VERT_HEAD = /* glsl */ `
  attribute vec2 aInfo;
  varying vec3 vFac;
  varying vec2 vInfo;
  varying float vH;
`;
const VERT_BODY = /* glsl */ `
  #include <begin_vertex>
  {
    vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    if (abs(normal.y) > 0.5) vFac = vec3(position.x * sc.x, position.z * sc.z, 1.0);
    else if (abs(normal.x) > 0.5) vFac = vec3(position.z * sc.z, position.y * sc.y, 0.0);
    else vFac = vec3(position.x * sc.x, position.y * sc.y, 0.0);
    vInfo = aInfo;
    vH = sc.y;
  }
`;
const FRAG_HEAD = /* glsl */ `
  uniform float uNight;
  varying vec3 vFac;
  varying vec2 vInfo;
  varying float vH;
  float bHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
`;
// diffuseColor 를 건물 종류별 외벽/창/옥상으로 바꾸고, 창 여부(bWin)·밤 불빛(bLit)을 남김
const FRAG_COLOR = /* glsl */ `
  #include <color_fragment>
  float bWin = 0.0;
  float bLit = 0.0;
  {
    float type = vInfo.x;
    float seed = vInfo.y;
    vec3 wall = diffuseColor.rgb;
    if (vFac.z > 0.5) {
      // 옥상: 빌라는 초록 방수페인트가 흔함, 아파트·상가는 회색 + 옥탑 테두리
      vec3 roof = wall * 0.62;
      if (type < 0.5 && seed > 0.45) roof = mix(vec3(0.10, 0.26, 0.16), vec3(0.16, 0.33, 0.24), fract(seed * 7.3));
      if (type > 0.5) roof = vec3(0.30, 0.30, 0.31);
      diffuseColor.rgb = roof * mix(1.0, 0.32, smoothstep(0.30, 0.88, uNight));
    } else {
      float u = vFac.x;
      float v = vFac.y;
      float floorH = type > 0.5 && type < 1.5 ? 2.8 : 3.3;
      float colW = type > 2.5 ? 1.6 : (type > 0.5 && type < 1.5 ? 2.9 : 3.4);
      float fx = fract(u / colW + seed * 3.0);
      float fy = fract(v / floorH);
      float aa = clamp(1.0 - max(fwidth(u) / colW, fwidth(v) / floorH) * 1.6, 0.0, 1.0);
      float win;
      if (type > 2.5) {
        // 유리 커튼월: 가는 세로 멀리언 + 층마다 얇은 띠
        win = (1.0 - step(0.86, fx)) * (1.0 - step(0.9, fy));
      } else if (type > 1.5) {
        // 상가·업무: 가로로 긴 띠창, 1층은 통유리 상가
        win = step(0.08, fx) * (1.0 - step(0.92, fx)) * step(0.30, fy) * (1.0 - step(0.88, fy));
        if (v < 4.2) win = step(0.06, fx) * (1.0 - step(0.94, fx)) * (1.0 - step(0.8, v / 4.2));
      } else if (type > 0.5) {
        // 아파트: 발코니 통창 + 층마다 흰 난간 띠
        win = step(0.10, fx) * (1.0 - step(0.90, fx)) * step(0.34, fy) * (1.0 - step(0.92, fy));
      } else {
        // 빌라: 작은 창, 1층 필로티(어두운 주차 공간)
        win = step(0.28, fx) * (1.0 - step(0.72, fx)) * step(0.36, fy) * (1.0 - step(0.82, fy));
      }
      float avgWin = type > 2.5 ? 0.78 : (type > 1.5 ? 0.5 : (type > 0.5 ? 0.46 : 0.18));
      bWin = mix(avgWin, win, aa);
      vec3 glass = type > 2.5 ? mix(vec3(0.10, 0.15, 0.20), vec3(0.20, 0.27, 0.33), seed) : vec3(0.06, 0.075, 0.09);
      vec3 col = mix(wall, glass, bWin);
      if (type < 0.5 && v < 2.6) col = mix(col, vec3(0.05), 0.55 * step(0.2, seed));
      // 땅 가까이 살짝 어둡게 (접지감)
      col *= 0.78 + 0.22 * smoothstep(0.0, 6.0, v);
      // 꼭대기 테두리(파라펫)
      col = mix(col, wall * 1.1, step(vH - 0.9, v));
      // 밤: 청크 건물(city.js 밤 셰이더)처럼 벽면을 어둡게 — 멀리 시가지가 베이지 덩어리로 뜨지 않게
      diffuseColor.rgb = col * mix(1.0, 0.32, smoothstep(0.30, 0.88, uNight));
      // 밤: 창마다 따로 켜짐 (층·칸·건물 씨앗 해시)
      float cell = bHash(vec3(floor(u / colW + seed * 3.0), floor(v / floorH), seed * 91.0));
      float lit = step(type > 0.5 && type < 1.5 ? 0.42 : 0.55, cell);
      // 멀리서(창 격자가 뭉개질 때)는 가까이서 본 평균 밝기와 같게: 창 비율 × 켜진 비율
      bLit = mix(avgWin * 0.12 * (0.3 + 1.4 * fract(seed * 7.31)), lit * win * (0.6 + 0.4 * fract(cell * 13.1)), aa);
      if (type > 1.5 && type < 2.5 && v < 4.2) bLit = win;
    }
  }
`;
const FRAG_ROUGH = /* glsl */ `
  #include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.22, bWin);
`;
const FRAG_EMIT = /* glsl */ `
  #include <emissivemap_fragment>
  {
    float nT = smoothstep(0.30, 0.88, uNight);
    if (nT > 0.002) {
      vec3 warm = vInfo.x > 2.5 ? vec3(0.62, 0.70, 0.80) : vec3(1.0, 0.72, 0.42);
      totalEmissiveRadiance += warm * bLit * 0.55 * nT;
    }
  }
`;

// 바탕 지형 위에 새로 깐 도로(방화대교 고속도로 등) 자리: 8m 칸
const FAR = new Set();
const farKey = (x, z) => Math.floor(x / 8) * 65536 + Math.floor(z / 8);
for (let i = 0; i < SEOUL_FAR_ROADS.length; i += 3) {
  const x = SEOUL_FAR_ROADS[i], z = SEOUL_FAR_ROADS[i + 1], r = SEOUL_FAR_ROADS[i + 2] + 6;
  for (let a = -r; a <= r; a += 4) for (let b = -r; b <= r; b += 4) if (a * a + b * b <= r * r) FAR.add(farKey(x + a, z + b));
}

export function createBackdropCity({ meta, cPx, cw, ch, demAt, parent, nightUniform }) {
  const lite = TV_BROWSER;
  const density = lite ? 0.45 : 1;
  const cover = (x, yn) => {
    const ci = Math.min(cw - 1, Math.max(0, Math.round((x - meta.xMin) / meta.coverCell)));
    const cj = Math.min(ch - 1, Math.max(0, Math.round((meta.yMax - yn) / meta.coverCell)));
    return (cj * cw + ci) * 4;
  };
  // 땅덮개: 물(G)·숲/공원(R)·큰길(B)
  const blocked = (x, yn) => {
    const k = cover(x, yn);
    return cPx[k] > 85 || cPx[k + 1] > 85 || cPx[k + 2] > 95 || FAR.has(farKey(x, -yn));
  };
  const roadNear = (x, yn, r) => {
    for (let a = 0; a < 6; a++) {
      const t = (a / 6) * Math.PI * 2;
      if (cPx[cover(x + Math.cos(t) * r, yn + Math.sin(t) * r) + 2] > 95) return true;
    }
    return false;
  };
  // 도심에서 멀어질수록 조금 낮고 성기게 (바탕 지형 가장자리 = 경기도 산·들)
  const urbanFade = (x, yn) => Math.max(0, Math.min(1, (17500 - Math.hypot(x, yn)) / 5000));
  // 동네 방향(골목 결): 700m 노이즈, 아파트는 남향 위주
  const zoneYaw = (x, yn) => (vnoise(x / 900 + 3.1, yn / 900 - 7.7) - 0.5) * 1.1;
  const isAptZone = (x, yn) => vnoise(x / 650 + 40.2, yn / 650 + 11.9) * 0.75 + vnoise(x / 230, yn / 230) * 0.25 > 0.6;

  const items = []; // x, yn, w, d, h, yaw, type, seed, r, g, b
  const footprintFree = (x, yn, w, d, yaw, n) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n - 0.5 : 0;
      for (const side of [-0.5, 0.5]) {
        const lx = t * w, lz = side * d;
        if (blocked(x + lx * c - lz * s, yn + lx * s + lz * c)) return false;
      }
    }
    return true;
  };
  const push = (x, yn, w, d, h, yaw, type, seed) => {
    const hAsl = demAt(x, yn);
    if (hAsl < 6 || hAsl > 125) return;
    const y = hAsl - meta.baseElev - 2.0;
    let r, g, b;
    const t = hash2(seed * 31.0, 2.7);
    if (type === TYPE_APT) {
      // 미색·연회색 외벽 (가끔 베이지·연분홍 도색) — 청크 건물 밝기에 맞춰 너무 하얗지 않게
      const k = 0.30 + t * 0.14;
      const tint = hash2(seed, 5.3);
      if (tint < 0.6) { r = k; g = k * 0.98; b = k * 0.93; }
      else if (tint < 0.85) { r = k * 1.02; g = k * 0.93; b = k * 0.82; }
      else { r = k * 0.92; g = k * 0.95; b = k; }
    } else if (type === TYPE_VILLA) {
      // 붉은 벽돌·베이지 석재·회색 치장
      if (t < 0.4) { r = 0.30; g = 0.14; b = 0.09; }
      else if (t < 0.75) { r = 0.40; g = 0.34; b = 0.27; }
      else { r = 0.32; g = 0.32; b = 0.31; }
      const j = 0.85 + hash2(seed, 9.1) * 0.3;
      r *= j; g *= j; b *= j;
    } else if (type === TYPE_SHOP) {
      // 회색 석재·갈색 타일·푸른 유리 반반
      const k = 0.16 + t * 0.20;
      const tint = hash2(seed, 6.1);
      if (tint < 0.45) { r = k; g = k * 1.01; b = k * 1.05; }
      else if (tint < 0.75) { r = k * 1.15; g = k * 0.95; b = k * 0.8; }
      else { r = k * 0.75; g = k * 0.9; b = k * 1.1; }
    } else {
      const k = 0.7 + t * 0.6;
      r = 0.12 * k; g = 0.16 * k; b = 0.21 * k;
    }
    items.push(x, yn, w, d, h, yaw, type, seed, r, g, b, y);
  };

  // 1) 아파트 단지: 단지 방향으로 돌린 격자에 판상형 동을 줄지어
  {
    const rowGap = 58, colGap = 82;
    for (let cy = meta.yMin + 900; cy < meta.yMax - 900; cy += 600) {
      for (let cx = meta.xMin + 900; cx < meta.xMax - 900; cx += 600) {
        const yaw = zoneYaw(cx + 300, cy + 300) * 0.45;
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const zoneH = 38 + vnoise(cx / 1500 + 5.5, cy / 1500) * 40;
        for (let v = 0; v < 600; v += rowGap) {
          for (let u = 0; u < 600; u += colGap) {
            const lu = u - 300 + (hash2(cx + u, cy + v) - 0.5) * 10;
            const lv = v - 300;
            const x = cx + 300 + lu * c - lv * s;
            const yn = cy + 300 + lu * s + lv * c;
            if (!isAptZone(x, yn)) continue;
            const fade = urbanFade(x, yn);
            if (fade < 0.15) continue;
            const seed = hash2(x * 0.11, yn * 0.13);
            if (seed > 0.88 * density) continue;
            const w = 52 + hash2(x, 1.3) * 26;
            const d = 13 + hash2(x, 2.9) * 3;
            if (!footprintFree(x, yn, w, d, yaw, 4)) continue;
            const h = Math.max(18, (zoneH + (hash2(yn, 4.4) - 0.5) * 14) * (0.5 + 0.5 * fade));
            push(x, yn, w, d, h, yaw + (hash2(x, yn) - 0.5) * 0.04, TYPE_APT, seed);
          }
        }
      }
    }
  }

  // 2) 빌라 골목·큰길가 상가: 흩뿌린 격자
  {
    const step = lite ? 40 : 27;
    for (let yn = meta.yMin + 900; yn < meta.yMax - 900; yn += step) {
      for (let x0 = meta.xMin + 900; x0 < meta.xMax - 900; x0 += step) {
        const x = x0 + (hash2(x0, yn) - 0.5) * step * 0.55;
        const y = yn + (hash2(yn, x0) - 0.5) * step * 0.55;
        if (blocked(x, y)) continue;
        if (isAptZone(x, y)) continue;
        const fade = urbanFade(x, y);
        if (fade < 0.08) continue;
        const seed = hash2(x * 0.37, y * 0.29);
        if (seed > (0.42 + 0.52 * fade) * density) continue;
        const yaw = zoneYaw(x, y) + (hash2(x, 7.0) - 0.5) * 0.12;
        const shop = roadNear(x, y, 26);
        if (shop) {
          const w = 18 + hash2(x, 3.1) * 18;
          const d = 14 + hash2(y, 3.7) * 14;
          if (!footprintFree(x, y, w, d, yaw, 2)) continue;
          const tall = hash2(x, y * 1.7) > 0.93;
          const h = tall ? 60 + hash2(y, 8.8) * 70 : 14 + Math.pow(hash2(x, 5.5), 1.6) * 40;
          push(x, y, w, d, h * (0.45 + 0.55 * fade), yaw, tall ? TYPE_TOWER : TYPE_SHOP, seed);
        } else {
          const w = 14 + hash2(x, 3.3) * 11;
          const d = 12 + hash2(y, 3.9) * 8;
          if (!footprintFree(x, y, w, d, yaw, 1)) continue;
          const h = (9 + hash2(x, 6.1) * 7) * (0.7 + 0.3 * fade);
          push(x, y, w, d, h, yaw, TYPE_VILLA, seed);
        }
      }
    }
  }

  // 칸 나누기
  const STRIDE = 12;
  const count = items.length / STRIDE;
  const cellsX = Math.ceil((meta.xMax - meta.xMin) / CELL);
  const cellMap = new Map();
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE;
    const key = Math.floor((items[o] - meta.xMin) / CELL) + Math.floor((meta.yMax - items[o + 1]) / CELL) * cellsX;
    let arr = cellMap.get(key);
    if (!arr) cellMap.set(key, (arr = []));
    arr.push(i);
  }

  const box = unitBox();
  const posAttr = new THREE.BufferAttribute(box.pos, 3);
  const nrmAttr = new THREE.BufferAttribute(box.nrm, 3);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.04 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = nightUniform;
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <emissivemap_fragment>', FRAG_EMIT);
  };
  material.customProgramCacheKey = () => 'seoul-backdrop-city-v3';

  const cells = [];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const camPos = new THREE.Vector3();
  for (const idxs of cellMap.values()) {
    // 키 큰 건물이 앞에 오게 → 멀리선 앞쪽 일부만 그려도 스카이라인이 남음
    idxs.sort((a, b) => items[b * STRIDE + 4] - items[a * STRIDE + 4]);
    const n = idxs.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', nrmAttr);
    const info = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    geo.setAttribute('aInfo', info);
    const mesh = new THREE.InstancedMesh(geo, material, n);
    mesh.name = 'SeoulBackdropCity';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    let cx = 0, cz = 0;
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const i of idxs) {
      const x = items[i * STRIDE], z = -items[i * STRIDE + 1];
      cx += x; cz += z;
      bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], z); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], z);
    }
    const cell = { mesh, idxs, info, visibleN: n, center: new THREE.Vector3(cx / n, 0, cz / n), bb, sig: null };
    mesh.onBeforeRender = (renderer, scene, camera) => {
      camPos.setFromMatrixPosition(camera.matrixWorld);
      mesh.worldToLocal(camPos);
      const d = Math.hypot(camPos.x - cell.center.x, camPos.z - cell.center.z);
      const near = NEAR_BY_LEVEL[getPerfLevel()] ?? 3200;
      const frac = d < near ? 1 : Math.max(0.04, Math.pow(near / d, 1.6));
      mesh.count = Math.max(1, Math.ceil(cell.visibleN * frac));
    };
    cells.push(cell);
    parent.add(mesh);
  }

  // 청크 자리(rects)에 걸린 건물은 빼고 앞으로 당겨 채움
  function rebuild(allRects) {
    for (const cell of cells) {
      const { mesh, idxs, info, bb } = cell;
      const rects = allRects.filter((r) => r[0] - 90 < bb[2] && r[2] + 90 > bb[0] && r[1] - 90 < bb[3] && r[3] + 90 > bb[1]);
      const sig = rects.map((r) => r.join(',')).join('|');
      if (sig === cell.sig) continue;
      cell.sig = sig;
      let k = 0;
      for (const i of idxs) {
        const o = i * STRIDE;
        const x = items[o], z = -items[o + 1];
        const rad = Math.max(items[o + 2], items[o + 3]) * 0.55 + 12;
        let hidden = false;
        for (const r of rects) {
          if (x > r[0] - rad && x < r[2] + rad && z > r[1] - rad && z < r[3] + rad) { hidden = true; break; }
        }
        if (hidden) continue;
        dummy.position.set(x, items[o + 11], z);
        dummy.rotation.set(0, items[o + 5], 0);
        dummy.scale.set(items[o + 2], items[o + 4], items[o + 3]);
        dummy.updateMatrix();
        mesh.setMatrixAt(k, dummy.matrix);
        col.setRGB(items[o + 8], items[o + 9], items[o + 10]);
        mesh.setColorAt(k, col);
        info.setXY(k, items[o + 6], items[o + 7]);
        k++;
      }
      cell.visibleN = k;
      mesh.visible = k > 0;
      mesh.count = k;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      info.needsUpdate = true;
      if (k > 0) mesh.computeBoundingSphere();
    }
  }
  rebuild([]);

  return {
    count,
    cellCount: cells.length,
    rebuild,
    dispose() {
      for (const c of cells) {
        parent.remove(c.mesh);
        c.mesh.geometry.dispose();
        c.mesh.dispose();
      }
      cells.length = 0;
      material.dispose();
    }
  };
}
