// 서울 명소 덧씌우기 (클로드): 63빌딩 · DDP · 세빛섬
// Gemini 청크 GLB 는 그대로 두고, 불러온 사본에서 옛 모형만 지운 뒤 실제 모습을 본뜬 새 모델을 붙임.
// 좌표 = 청크 좌표(m, N서울타워 원점, z 남쪽+). 윤곽은 OpenStreetMap 기여자 © ODbL.
import { TV_BROWSER } from './tv-remote.js?v=376';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeGroundSampler } from './gyeongbokgung.js?v=376';
import { attachLocalReflection } from './local-reflection.js?v=376';

const LITE = TV_BROWSER;

// 건물 겉면 무늬용: 꼭짓점 셰이더에 모델 로컬 위치·법선을 넘김
function patchFacade(mat, key, frag, uniforms = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLP = position;\n  vLN = normal;');
    sh.fragmentShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + Object.keys(uniforms).map((k) => `uniform float ${k};\n`).join('') + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n  float fWin = 0.0;\n  float fLit = 0.0;\n' + frag)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.08, fWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(1.0, 0.78, 0.45) * fLit * uNight;');
  };
  mat.customProgramCacheKey = () => key;
}

// ─────────────────────────────────────────────────────────────
// 63빌딩: 높이 249m 금빛 유리 탑. 강 쪽에서 보면 양옆이 계단처럼 좁아지는 사다리꼴,
// 가운데 엘리베이터 축이 앞뒤로 살짝 튀어나옴. 아래엔 15m 저층부(아쿠아리움·쇼핑몰).
export const Y63 = { x: -4235, z: 3486.5, yaw: -0.669, H: 249 };
const Y63_PODIUM = [[-4336.9, 3466.4], [-4245.1, 3581.9], [-4222.1, 3563.6], [-4254.6, 3523.5], [-4277.0, 3494.9], [-4313.9, 3448.0], [-4336.9, 3466.4]];
export function build63(model) {
  const root = new THREE.Group();
  root.name = 'Seoul63Hero';
  const ground = makeGroundSampler(model, Y63.x - 120, Y63.z - 120, Y63.x + 120, Y63.z + 120, 20);
  const gy = ground(Y63.x, Y63.z);
  const uNight = { value: 0 };
  // 금 코팅 반사 유리: 거의 거울. 실제 주변 도시를 비추는 큐브맵(local-reflection)이 질감의 대부분을 만듦
  const gold = new THREE.MeshStandardMaterial({ name: 'Y63Gold', color: '#ffb54a', metalness: 1.0, roughness: 0.09, emissive: '#000000' });
  patchFacade(gold, 'y63-gold-v1', `
    {
      float u = abs(vLN.x) > abs(vLN.z) ? vLP.z : vLP.x;
      float fy = fract(vLP.y / 3.9);
      float fx = fract(u / 1.6);
      float band = step(0.9, fy);             // 층 사이 가는 스팬드럴 줄
      float mull = step(0.94, fx);            // 가는 세로 멀리언
      float aa = clamp(1.0 - fwidth(vLP.y) / 3.9 * 1.5, 0.0, 1.0);
      float frameAmt = mix(0.08, max(band * 0.8, mull * 0.6), aa);
      // 판유리마다 아주 조금씩 다른 기울기 → 반사가 판마다 살짝 어긋나 보이는 실제 커튼월 느낌
      float pane = fract(sin(dot(floor(vec2(u / 1.6, vLP.y / 3.9)), vec2(7.13, 157.1))) * 4375.85);
      diffuseColor.rgb *= mix(1.0, 0.7, frameAmt) * (0.97 + 0.05 * pane);
      fWin = 0.0;
      float cell = fract(sin(dot(floor(vec2(u / 1.6, vLP.y / 3.9)), vec2(12.9898, 78.233))) * 43758.5453);
      fLit = step(0.55, cell) * (1.0 - frameAmt) * 0.55 + step(${(Y63.H - 14).toFixed(1)}, vLP.y) * 0.5;
    }`, { uNight });
  const podiumMat = new THREE.MeshStandardMaterial({ name: 'Y63Podium', color: '#b39462', metalness: 0.7, roughness: 0.3 });
  patchFacade(podiumMat, 'y63-podium-v1', `
    {
      float fy = fract(vLP.y / 5.0);
      diffuseColor.rgb *= mix(1.0, 0.5, step(0.85, fy));
      fWin = 0.4;
      fLit = step(fy, 0.8) * 0.5;
    }`, { uNight });
  const roofMat = new THREE.MeshStandardMaterial({ name: 'Y63Roof', color: '#4b4a48', roughness: 0.7 });

  // 몸통 (모은 두 손 모양): 강 쪽 긴 면 60m 가 중턱까지 곧게 오르다 위로 갈수록 층마다 안으로 들어가
  // 꼭대기 26m 로 모임. 짧은 면 27m → 24m. 60층을 층 단위로 끊어 계단 모서리가 보임
  const parts = [];
  const steps = LITE ? 20 : 60;
  for (let k = 0; k < steps; k++) {
    const t0 = k / steps;
    const h0 = Y63.H * t0;
    const h1 = Y63.H * ((k + 1) / steps);
    const tt = Math.max(0, (t0 - 0.4) / 0.6);
    const W = 60 - 34 * Math.pow(tt, 1.35);
    const D = 27 - 3 * t0;
    const g = new THREE.BoxGeometry(W, h1 - h0, D);
    g.translate(0, (h0 + h1) / 2, 0);
    parts.push(g);
  }
  // 가운데 엘리베이터 축 (앞뒤로 3.5m 튀어나옴, 꼭대기까지)
  const core = new THREE.BoxGeometry(14, Y63.H + 4, 34);
  core.translate(0, (Y63.H + 4) / 2, 0);
  parts.push(core);
  const body = new THREE.Mesh(mergeGeometries(parts), gold);
  body.name = 'Y63Body';
  // 옥상 설비·안테나
  const top = new THREE.Mesh(mergeGeometries([
    new THREE.BoxGeometry(24, 3, 18).translate(0, Y63.H + 1.5, 0),
    new THREE.BoxGeometry(10, 6, 10).translate(0, Y63.H + 6, 0),
    new THREE.CylinderGeometry(0.4, 0.6, 14, 6).translate(0, Y63.H + 16, 0)
  ]), roofMat);
  // 저층부: OSM 15m 매스 (사다리꼴)
  const pod = Y63_PODIUM.slice(0, -1);
  const c = Math.cos(Y63.yaw), s = Math.sin(Y63.yaw);
  const toLocal = ([x, z]) => {
    const dx = x - Y63.x, dz = z - Y63.z;
    return new THREE.Vector2(dx * c + dz * s, -(-dx * s + dz * c));
  };
  const shape = new THREE.Shape(pod.map(toLocal));
  const podGeo = new THREE.ExtrudeGeometry(shape, { depth: 15, bevelEnabled: false });
  podGeo.rotateX(-Math.PI / 2);
  const podium = new THREE.Mesh(podGeo, podiumMat);
  podium.name = 'Y63Podium';
  // 탑 아래 넓은 기단(로비)
  const lobby = new THREE.Mesh(new THREE.BoxGeometry(70, 9, 36).translate(0, 4.5, 0), podiumMat);
  const g = new THREE.Group();
  g.add(body, top, podium, lobby);
  g.rotation.y = -Y63.yaw;
  g.position.set(Y63.x, gy - 0.5, Y63.z);
  root.add(g);
  // 꼭대기 빨간 항공등
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff2a1a' }));
  beacon.position.set(0, Y63.H + 23.5, 0);
  g.add(beacon);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !LITE;
      o.receiveShadow = !LITE;
    }
  });
  // 그 자리에서 본 진짜 주변(한강·여의도 빌딩숲)을 비추게
  const refl = attachLocalReflection(root, {
    center: new THREE.Vector3(Y63.x, gy + 110, Y63.z),
    match: (m) => m === gold || m === podiumMat,
    intensity: (m) => (m === gold ? 1.0 : 0.6)
  });
  let tAcc = 0;
  return {
    root,
    setNight(b) {
      uNight.value = b;
      refl.invalidate(b);
      gold.envMapIntensity = (gold.userData.envBase ?? 1) * (1 - 0.5 * b);
    },
    tick(dt) {
      tAcc += dt;
      beacon.visible = Math.sin(tAcc * 3.2) > -0.2;
    }
  };
}
export function clearOld63(model, cutTriangles) {
  const c = Math.cos(Y63.yaw), s = Math.sin(Y63.yaw);
  const inFoot = (x, z, m) => {
    const dx = x - Y63.x, dz = z - Y63.z;
    const u = dx * c + dz * s, v = -dx * s + dz * c;
    return Math.abs(u) < 36 + m && Math.abs(v) < 20 + m;
  };
  cutTriangles(model, /Landmarks/, (x, y, z) => inFoot(x, z, 6) && y > -19.5);
  cutTriangles(model, /Bldgs|Roofs/, (x, y, z) => inFoot(x, z, 2) || polyInside(x, z, Y63_PODIUM));
}

// ─────────────────────────────────────────────────────────────
// DDP(동대문디자인플라자): 자하 하디드의 끊김 없이 흐르는 은빛 알루미늄 외피.
// OSM 윤곽 안쪽으로 갈수록 부드럽게 솟는 높이장(가장자리에서 둥글게 말려 땅에 닿음)으로 만듦.
const DDP_OUTLINE = [[1892.9,-1877.9],[1874.5,-1810.7],[1870.6,-1796.7],[1870.1,-1794.3],[1869.8,-1792.1],[1869.8,-1789.7],[1870.0,-1787.5],[1870.5,-1785.4],[1871.4,-1783.4],[1872.6,-1781.5],[1874.2,-1780.0],[1883.6,-1772.5],[1884.2,-1771.5],[1884.1,-1770.0],[1882.9,-1769.0],[1879.6,-1768.0],[1861.6,-1763.6],[1853.2,-1760.0],[1845.3,-1755.4],[1837.7,-1748.8],[1831.0,-1741.7],[1814.7,-1719.6],[1808.6,-1709.9],[1803.4,-1699.9],[1801.4,-1695.0],[1800.2,-1690.1],[1799.7,-1685.0],[1799.7,-1680.1],[1800.2,-1676.9],[1800.6,-1675.0],[1802.0,-1670.1],[1804.3,-1666.0],[1807.2,-1662.2],[1817.9,-1650.9],[1830.4,-1641.4],[1834.5,-1638.7],[1838.8,-1636.5],[1843.3,-1634.7],[1846.8,-1633.6],[1852.6,-1632.3],[1857.2,-1632.0],[1861.8,-1631.8],[1866.5,-1632.3],[1874.2,-1633.5],[1881.9,-1635.5],[1896.3,-1640.8],[1908.8,-1646.5],[1965.5,-1671.9],[1973.2,-1676.2],[1980.4,-1681.2],[1981.5,-1682.2],[1982.6,-1683.3],[1983.5,-1684.5],[1984.2,-1685.8],[1984.9,-1687.4],[1985.1,-1689.1],[1985.1,-1690.7],[1984.6,-1692.3],[1983.7,-1695.1],[1979.2,-1700.8],[1978.3,-1701.8],[1977.4,-1702.6],[1976.2,-1703.2],[1975.1,-1703.7],[1972.8,-1704.1],[1970.3,-1704.0],[1868.4,-1694.2],[1866.5,-1694.5],[1865.5,-1695.8],[1865.7,-1697.5],[1866.9,-1699.0],[1911.1,-1722.2],[1918.9,-1726.6],[1925.6,-1732.5],[1931.5,-1740.4],[1935.8,-1749.0],[1937.4,-1753.9],[1938.8,-1757.9],[1940.6,-1767.1],[1941.5,-1776.5],[1941.6,-1786.0],[1941.6,-1851.0],[1941.6,-1855.2],[1941.3,-1859.7],[1940.2,-1864.1],[1939.0,-1868.3],[1931.6,-1893.7],[1930.2,-1897.8],[1928.4,-1901.7],[1927.0,-1903.7],[1925.3,-1905.4],[1923.2,-1906.4],[1920.9,-1907.2],[1918.7,-1907.5],[1916.4,-1907.4],[1913.9,-1906.9],[1911.7,-1905.9],[1909.7,-1904.7],[1908.0,-1903.3],[1906.3,-1901.5],[1904.9,-1899.6],[1898.5,-1889.2],[1892.9,-1877.9]];
function polyInside(x, z, P) {
  let ins = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}
function polyClosest(x, z, P) {
  let best = Infinity, bx = x, bz = z;
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, az] = P[i], [cx, cz] = P[i + 1];
    const dx = cx - ax, dz = cz - az;
    const L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const px = ax + dx * t, pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bx = px; bz = pz; }
  }
  return [bx, bz, best];
}
function polyEdgeDist(x, z, P) {
  let best = Infinity;
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, az] = P[i], [bx, bz] = P[i + 1];
    const dx = bx - ax, dz = bz - az;
    const L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) best = d;
  }
  return best;
}
export function buildDDP(model) {
  const root = new THREE.Group();
  root.name = 'DDPHero';
  const xs = DDP_OUTLINE.map((p) => p[0]);
  const zs = DDP_OUTLINE.map((p) => p[1]);
  const x0 = Math.min(...xs) - 6, x1 = Math.max(...xs) + 6, z0 = Math.min(...zs) - 6, z1 = Math.max(...zs) + 6;
  const ground = makeGroundSampler(model, x0, z0, x1, z1, 14);
  const uNight = { value: 0 };
  const uTime = { value: 0 };
  const skin = new THREE.MeshStandardMaterial({ name: 'DDPSkin', color: '#c3c6ca', metalness: 0.7, roughness: 0.42, side: THREE.DoubleSide });
  skin.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'varying vec3 vLP;\nvarying vec3 vLN;\nattribute float aEdge;\nvarying float vEdge;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLP = position;\n  vLN = normal;\n  vEdge = aEdge;');
    sh.fragmentShader = 'uniform float uNight;\nuniform float uTime;\nvarying vec3 vLP;\nvarying vec3 vLN;\nvarying float vEdge;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  float dWin = 0.0;
  {
    // 알루미늄 패널: 지붕은 (x,z), 옆 곡면은 (둘레, 높이) 기준 1.6×1.2m 판, 판마다 밝기 조금씩
    float side = 1.0 - smoothstep(0.35, 0.75, abs(vLN.y));
    vec2 p = mix(vLP.xz / vec2(1.6, 1.6), vec2((vLP.x + vLP.z) / 1.6, vLP.y / 1.2), side);
    vec2 f = fract(p);
    float seam = max(step(0.94, f.x), step(0.93, f.y));
    float aa = clamp(1.0 - max(fwidth(p.x), fwidth(p.y)) * 1.4, 0.0, 1.0);
    float tone = fract(sin(dot(floor(p), vec2(41.3, 289.1))) * 43758.5453);
    diffuseColor.rgb *= 0.9 + 0.16 * tone * aa;
    diffuseColor.rgb *= mix(1.0, 0.6, seam * aa);
    // 땅 가까운 곡면 아래쪽 띠는 유리 입구
    dWin = side * (1.0 - smoothstep(4.0, 5.0, vEdge)) * smoothstep(0.8, 1.4, vEdge);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.19, 0.22), dWin * 0.85);
  }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    // 밤: 유리 띠는 따뜻하게, 외피 타공 패널 사이로 은은한 흰 불빛 물결
    float wave = 0.5 + 0.5 * sin((vLP.x * 0.04 + vLP.z * 0.03) - uTime * 0.6);
    totalEmissiveRadiance += (vec3(1.0, 0.8, 0.55) * dWin * 0.9 + vec3(0.55, 0.65, 0.8) * 0.07 * wave) * uNight;
  }`);
  };
  skin.customProgramCacheKey = () => 'ddp-skin-v1';

  // 높이장 격자: 가장자리에서 20m 안쪽까지 둥글게 말려 오르고, 북쪽이 높고 남쪽이 조금 낮음
  const step = LITE ? 4 : 2.5;
  const nx = Math.ceil((x1 - x0) / step) + 1;
  const nz = Math.ceil((z1 - z0) / step) + 1;
  const pos = [];
  const edge = [];
  const id = new Int32Array(nx * nz).fill(-1);
  const inside = new Uint8Array(nx * nz);
  const ROLL = 13;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const ins = polyInside(x, z, DDP_OUTLINE);
      const d = ins ? polyEdgeDist(x, z, DDP_OUTLINE) : 0;
      inside[j * nx + i] = ins ? 1 : 0;
      const Hmax = 26 + 5 * Math.sin((z + 1770) * 0.012) + 3 * Math.sin(x * 0.05);
      const t = Math.min(1, d / ROLL);
      // 둥근 어깨: 4분원에 가까운 말림
      const h = Hmax * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
      id[j * nx + i] = pos.length / 3;
      if (ins) {
        pos.push(x, ground(x, z) + h, z);
      } else {
        // 바깥 꼭짓점은 가장 가까운 윤곽선 위로 당겨 바닥선을 매끈하게
        const [px, pz, dd] = polyClosest(x, z, DDP_OUTLINE);
        const snap = dd < step * 1.5;
        const sx = snap ? px : x, sz = snap ? pz : z;
        pos.push(sx, ground(sx, sz) - 0.2, sz);
      }
      edge.push(ins ? Math.min(h, 30) : 0);
    }
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (!(inside[a] || inside[b] || inside[c] || inside[d])) continue;
      idx.push(id[a], id[c], id[b], id[b], id[c], id[d]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, skin);
  mesh.name = 'DDPSkinMesh';
  mesh.castShadow = !LITE;
  mesh.receiveShadow = !LITE;
  root.add(mesh);
  const ddpRefl = attachLocalReflection(root, {
    center: new THREE.Vector3(1890, ground(1890, -1770) + 18, -1770),
    match: (m) => m === skin,
    intensity: () => 0.9
  });
  // 지붕 위 잔디 산책길 (동쪽 낮은 쪽 일부)
  let tAcc = 0;
  return {
    root,
    setNight(b) {
      uNight.value = b;
      ddpRefl.invalidate(b);
    },
    tick(dt) {
      tAcc += dt;
      uTime.value = tAcc;
    }
  };
}
export function clearOldDDP(model, cutTriangles) {
  const near = (x, z, m) => polyInside(x, z, DDP_OUTLINE) || polyEdgeDist(x, z, DDP_OUTLINE) < m;
  cutTriangles(model, /Landmarks/, (x, y, z) => x > 1790 && x < 2004 && z > -1915 && z < -1590 && y > -30); // 옛 은색 덩어리 셋·바닥판·장미 기둥 전부 (끝 조각이 흰 판으로 남던 것)
  cutTriangles(model, /Bldgs|Roofs/, (x, y, z) => near(x, z, 1));
}

// ─────────────────────────────────────────────────────────────
// 세빛섬: 반포대교 남단 한강 위 떠 있는 섬 세 개(가빛·채빛·솔빛). 꽃봉오리처럼 꺾인 유리 건물,
// 흰 철골 마디 무늬, 밤엔 섬마다 다른 LED 색이 천천히 바뀜.
const SEVIT = [
  { name: '가빛섬', pts: [[562.5,4413.1],[561.6,4423.8],[563.4,4428.0],[569.1,4432.5],[574.7,4433.3],[585.8,4427.7],[585.6,4422.8],[594.8,4419.7],[594.5,4413.7],[603.3,4413.1],[603.1,4408.6],[612.6,4405.0],[618.4,4399.7],[622.2,4388.0],[624.2,4374.7],[622.2,4373.4],[624.0,4366.9],[623.0,4363.8],[618.9,4360.9],[610.8,4357.5],[604.1,4356.7],[589.2,4361.3],[578.8,4373.0],[574.5,4381.1],[569.9,4390.9],[565.8,4402.5],[562.5,4413.1]], floors: 3, hue: 0.0 },
  { name: '채빛섬', pts: [[670.0,4329.8],[664.7,4325.9],[662.0,4320.3],[660.7,4314.6],[662.0,4307.9],[665.8,4300.7],[671.0,4294.4],[678.0,4290.2],[686.8,4288.6],[695.4,4290.2],[703.5,4294.6],[706.6,4301.4],[706.3,4308.0],[702.8,4316.4],[698.4,4321.9],[688.3,4329.8],[677.2,4331.4],[670.0,4329.8]], floors: 3, hue: 0.33 },
  { name: '솔빛섬', pts: [[573.9,4311.5],[568.8,4307.8],[567.1,4302.6],[567.9,4297.8],[570.8,4293.5],[577.4,4289.9],[584.6,4289.2],[591.8,4290.2],[596.1,4291.6],[599.4,4295.4],[600.3,4299.7],[598.0,4304.2],[591.6,4310.1],[585.5,4312.6],[580.0,4313.1],[573.9,4311.5]], floors: 2, hue: 0.66 }
];
export function buildSevit(model, waterY) {
  const root = new THREE.Group();
  root.name = 'SevitHero';
  const uNight = { value: 0 };
  const uTime = { value: 0 };
  const deck = new THREE.MeshStandardMaterial({ name: 'SevitDeck', color: '#e8e6e0', roughness: 0.6 });
  const pontoon = new THREE.MeshStandardMaterial({ name: 'SevitPontoon', color: '#5d6166', roughness: 0.7 });
  const overlays = [];
  const glassMats = [];
  for (const isl of SEVIT) {
    const cx = isl.pts.reduce((a, p) => a + p[0], 0) / isl.pts.length;
    const cz = isl.pts.reduce((a, p) => a + p[1], 0) / isl.pts.length;
    const loc = isl.pts.map(([x, z]) => new THREE.Vector2(x - cx, -(z - cz)));
    const grp = new THREE.Group();
    grp.position.set(cx, waterY, cz);
    // 부유체 + 흰 갑판 (윤곽보다 4m 넓게)
    const grow = (pts, k) => pts.map((p) => p.clone().multiplyScalar(k));
    const pShape = new THREE.Shape(grow(loc, 1.16));
    const pg = new THREE.ExtrudeGeometry(pShape, { depth: 2.2, bevelEnabled: false });
    pg.rotateX(-Math.PI / 2).translate(0, -1.2, 0);
    grp.add(new THREE.Mesh(pg, pontoon));
    const dg = new THREE.ExtrudeGeometry(new THREE.Shape(grow(loc, 1.12)), { depth: 0.4, bevelEnabled: false });
    dg.rotateX(-Math.PI / 2).translate(0, 1.0, 0);
    grp.add(new THREE.Mesh(dg, deck));
    // 유리 건물: 층마다 윤곽을 비틀고 키워 꽃잎처럼 꺾인 면
    const glass = new THREE.MeshStandardMaterial({ name: 'SevitGlass', color: '#8fb3c4', metalness: 0.6, roughness: 0.08, transparent: false });
    const hue = { value: isl.hue };
    glass.onBeforeCompile = (sh) => {
      sh.uniforms.uNight = uNight;
      sh.uniforms.uTime = uTime;
      sh.uniforms.uHue = hue;
      sh.vertexShader = 'varying vec3 vLP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLP = position;');
      sh.fragmentShader = 'uniform float uNight;\nuniform float uTime;\nuniform float uHue;\nvarying vec3 vLP;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
  float sFrame;
  {
    // 흰 철골: 비스듬한 마름모 격자
    vec2 p = vec2((vLP.x + vLP.z) * 0.32 + vLP.y * 0.4, (vLP.x - vLP.z) * 0.32 - vLP.y * 0.4);
    vec2 f = abs(fract(p) - 0.5);
    sFrame = step(0.43, max(f.x, f.y));
    float aa = clamp(1.0 - max(fwidth(p.x), fwidth(p.y)) * 1.5, 0.0, 1.0);
    sFrame *= aa;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92), sFrame);
  }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    float h = fract(uHue + uTime * 0.02 + vLP.y * 0.01);
    vec3 led = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    totalEmissiveRadiance += (led * (0.25 + 0.75 * sFrame) * 0.9 + vec3(1.0, 0.85, 0.6) * (1.0 - sFrame) * 0.25) * uNight;
  }`);
    };
    glass.customProgramCacheKey = () => 'sevit-glass-v1';
    const fh = 6.2;
    const levels = isl.floors;
    const geos = [];
    for (let k = 0; k < levels; k++) {
      const k0 = 0.92 - k * 0.06;
      const k1 = 0.98 - k * 0.1;
      const rot0 = k * 0.12, rot1 = (k + 1) * 0.12;
      // 아래는 살짝 좁고 위가 넓은 꺾인 층 (꽃봉오리)
      const ring = (sc, rot, y) => loc.map((p) => {
        const c = Math.cos(rot), s = Math.sin(rot);
        return new THREE.Vector3((p.x * c - p.y * s) * sc, y, -(p.x * s + p.y * c) * sc);
      });
      const A = ring(k0, rot0, 1.4 + k * fh);
      const B = ring(k1, rot1, 1.4 + (k + 1) * fh);
      const P = [];
      for (let i = 0; i < A.length - 1; i++) {
        const a = A[i], b = A[i + 1], c = B[i], d = B[i + 1];
        P.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z, a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.computeVertexNormals();
      geos.push(g);
      // 층 바닥판 (흰 띠)
      const slab = new THREE.ExtrudeGeometry(new THREE.Shape(loc.map((p) => p.clone().multiplyScalar(k1 * 1.02))), { depth: 0.6, bevelEnabled: false });
      slab.rotateX(-Math.PI / 2).rotateY(rot1).translate(0, 1.4 + (k + 1) * fh - 0.3, 0);
      grp.add(new THREE.Mesh(slab, deck));
    }
    const shell = new THREE.Mesh(mergeGeometries(geos), glass);
    shell.material.side = THREE.DoubleSide;
    grp.add(shell);
    overlays.push(hue);
    glassMats.push(glass);
    root.add(grp);
  }
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !LITE;
      o.receiveShadow = !LITE;
    }
  });
  const sevRefl = attachLocalReflection(root, {
    center: new THREE.Vector3(620, waterY + 12, 4350),
    match: (m) => glassMats.includes(m),
    intensity: () => 1.0
  });
  let tAcc = 0;
  return {
    root,
    setNight(b) {
      uNight.value = b;
      sevRefl.invalidate(b);
    },
    tick(dt) {
      tAcc += dt;
      uTime.value = tAcc;
    }
  };
}
export function clearOldSevit(model, cutTriangles) {
  cutTriangles(model, /Landmarks/, (x, y, z) => x > 495 && x < 760 && z > 4070 && z < 4205);
  // 청크가 OSM 윤곽으로 세운 보통 건물(섬 자리)도 지움
  cutTriangles(model, /Bldgs|Roofs/, (x, y, z) => SEVIT.some((s) => polyInside(x, z, s.pts) || polyEdgeDist(x, z, s.pts) < 3));
}
