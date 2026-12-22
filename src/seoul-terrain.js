// 서울 바탕 지형: 실제 고도(30m)와 OSM 물·숲·큰길로 서울 분지 42×34km 를 한 장으로 깖.
// 청크(GLB)가 올라온 자리는 아래로 숨기고, 그 밖의 산·한강·시가지를 채워 어디서 봐도 지평선이 이어지게 함.
// 좌표는 청크와 같음: 모델 로컬 x=동쪽, y=해발-37m, z=-북쪽.
// 조명·안개·톤매핑은 청크와 같은 MeshStandardMaterial 을 그대로 써서 경계에서 밝기가 튀지 않게 함.
// 청크 가장자리 450m 안쪽은 높이와 땅색을 청크 땅에 맞춰 서서히 이어 붙임(이음새 다듬기).
import * as THREE from 'three';
import { buildLotteTower, hideOldLotteTower } from './lotte-tower.js?v=249';
import { applyLandmarkOverlay, setLandmarkOverlayNight } from './landmark-overlays.js?v=249';

const BASE = './src/assets/terrain/';
const VERTEX_STEP = 3; // 높이 격자 3칸(90m)마다 꼭짓점
const MAX_RECTS = 64;
const HIDE_DEPTH = 1.8; // 청크 안쪽 꼭짓점을 살짝만 내려 45m 절벽/강물 찢어짐 방지
const DISCARD_INSET = 0.0; // 인접 청크 경계(x=2260, z=2100 등) 틈새 실선 제거
const SEAM_EDGE = 150; // 청크 땅에서 가장자리 이만큼 안쪽 꼭짓점을 이음새 기준으로 씀
const SEAM_BAND = 450; // 바탕 지형이 청크 땅에 맞춰지는 폭
const SEAM_BUCKET = 150;

async function loadBitmap(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const blob = await res.blob();
  return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

function bitmapPixels(bmp) {
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, bmp.width, bmp.height).data;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const VERT_HEAD = /* glsl */ `
  uniform vec4 uRects[${MAX_RECTS}];
  uniform int uRectCount;
  uniform float uHide;
  varying vec3 vLocal;
  varying vec3 vWorldPos;
`;

const VERT_BODY = /* glsl */ `
  #include <begin_vertex>
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uRectCount) break;
    vec4 r = uRects[i];
    if (transformed.x >= r.x - 1.0 && transformed.x <= r.z + 1.0 && transformed.z >= r.y - 1.0 && transformed.z <= r.w + 1.0) { transformed.y -= uHide; break; }
  }
  vLocal = transformed;
  vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

const FRAG_HEAD = /* glsl */ `
  uniform sampler2D uHeight;
  uniform sampler2D uCover;
  uniform sampler2D uSeam;
  uniform vec4 uSeamGrid;    // 격자 간격(m), 가로 수, 세로 수
  uniform vec4 uBounds;      // xMin, yMin(북쪽 좌표 최소), xMax, yMax
  uniform vec2 uHeightTexel;
  uniform float uCell;
  uniform vec4 uRects[${MAX_RECTS}];
  uniform int uRectCount;
  uniform float uInset;
  uniform float uNight;
  uniform float uTime;
  varying vec3 vLocal;
  varying vec3 vWorldPos;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float H(vec2 uv) { return texture2D(uHeight, uv).r; }
`;

// main 맨 앞에서 땅 표면 값(sAlbedo, sNormalW, sRough, sGlow)을 계산
const FRAG_SURFACE = /* glsl */ `
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uRectCount) break;
    vec4 r = uRects[i];
    if (vLocal.x > r.x + uInset && vLocal.x < r.z - uInset && vLocal.z > r.y + uInset && vLocal.z < r.w - uInset) discard;
  }
  vec3 sAlbedo;
  vec3 sNormalW;
  float sRough;
  float sMetal;
  vec3 sGlow;
  {
    float bx = vLocal.x;
    float by = -vLocal.z;
    vec2 uv = vec2((bx - uBounds.x) / (uBounds.z - uBounds.x), (uBounds.w - by) / (uBounds.w - uBounds.y));
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;

    // 30m 높이 자료로 결을 살린 법선 (꼭짓점은 90m라 그늘은 텍스처에서)
    float hl = H(uv - vec2(uHeightTexel.x, 0.0));
    float hr = H(uv + vec2(uHeightTexel.x, 0.0));
    float hu = H(uv - vec2(0.0, uHeightTexel.y));
    float hdn = H(uv + vec2(0.0, uHeightTexel.y));
    sNormalW = normalize(vec3(-(hr - hl) / (2.0 * uCell), 1.0, -(hdn - hu) / (2.0 * uCell)));
    float asl = H(uv);
    float slope = 1.0 - sNormalW.y;

    vec3 cover = texture2D(uCover, uv).rgb;
    float water = smoothstep(0.35, 0.65, cover.g);
    float forestMap = smoothstep(0.75, 0.95, cover.r);
    float park = smoothstep(0.35, 0.6, cover.r) * (1.0 - forestMap);
    // 지도에 숲이 빠진 산도 높고 가파르면 숲으로
    float autoForest = smoothstep(70.0, 130.0, asl) * smoothstep(0.03, 0.12, slope);
    float forest = max(forestMap, autoForest);
    float rock = smoothstep(280.0, 420.0, asl) * smoothstep(0.35, 0.6, slope);
    float road = smoothstep(0.25, 0.7, cover.b) * (1.0 - water);

    float dist = length(vWorldPos - cameraPosition);
    float detail = 1.0 - smoothstep(1500.0, 6000.0, dist);

    // 시가지: 사각 격자 줄무늬 없이 자연스럽게 흩어진 도시 블록·지붕 군집 (멀어지면 부드러운 시가지 톤)
    vec2 wp = vec2(bx, by);
    vec2 wpA = vec2(wp.x * 0.86 - wp.y * 0.51, wp.x * 0.51 + wp.y * 0.86);
    vec2 wpB = vec2(wp.x * 0.62 + wp.y * 0.78, -wp.x * 0.78 + wp.y * 0.62);
    float u1 = noise(wpA / 115.0 + 11.4);
    float u2 = noise(wpB / 48.0 + 37.9);
    float u3 = noise(wp / 19.0 + 5.2);
    vec3 urban = mix(vec3(0.18, 0.19, 0.21), vec3(0.32, 0.32, 0.33), smoothstep(0.32, 0.74, u2 * 0.62 + u3 * 0.38));
    urban = mix(urban, vec3(0.41, 0.40, 0.38), smoothstep(0.76, 0.94, u1 * 0.5 + u3 * 0.5) * 0.45);
    urban = mix(urban, vec3(0.15, 0.16, 0.18), smoothstep(0.80, 0.96, u2) * 0.30);
    urban = mix(vec3(0.25, 0.25, 0.27), urban, detail);

    // 산림: 다층 수관(소나무·활엽수 혼합) 범프 + 햇빛 방향 은은한 수관 음영
    float fc1 = noise(vec2(bx, by) / 13.0);
    float fc2 = noise(vec2(bx + 190.0, by - 240.0) / 29.0);
    float fc3 = noise(vec2(bx * 0.8 + by * 0.4, by * 0.8) / 58.0);
    float crown = fc1 * 0.50 + fc2 * 0.34 + fc3 * 0.16;
    float crownBump = smoothstep(0.35, 0.78, fc1);
    vec3 forestDeep = vec3(0.085, 0.195, 0.082);
    vec3 forestMid = vec3(0.145, 0.295, 0.115);
    vec3 forestWarm = vec3(0.225, 0.365, 0.145);
    vec3 forestCol = mix(forestDeep, forestMid, smoothstep(0.25, 0.65, crown));
    forestCol = mix(forestCol, forestWarm, smoothstep(0.66, 0.92, crownBump) * 0.68);
    // 먼 산에서도 나무 군락의 입체감이 살도록 수관 요철 법선 미세 변조
    sNormalW = normalize(mix(sNormalW, normalize(vec3(
      (fc1 - 0.5) * 0.55,
      1.0,
      (fc2 - 0.5) * 0.55
    )), forest * 0.38));
    vec3 parkCol = mix(vec3(0.26, 0.41, 0.17), vec3(0.36, 0.51, 0.23), fc2);
    // 북한산·관악산 화강암: 다층 프랙탈 + 흑운모·장석 반점 + 능선 노두 + 절벽 그늘
    float r1 = noise(vec2(bx, by) / 44.0);
    float r2 = noise(vec2(bx + 300.0, by + 150.0) / 19.0);
    float r3 = noise(vec2(bx - by, bx + by) / 8.5);
    float fracRock = r1 * 0.52 + r2 * 0.31 + r3 * 0.17;
    float speckDark = step(0.72, r2) * step(0.65, r3) * 0.26;
    float speckLight = step(0.74, noise(vec2(bx + 500.0, by + 500.0) / 11.0)) * 0.16;
    vec3 rockBase = mix(vec3(0.50, 0.48, 0.44), vec3(0.70, 0.67, 0.62), fracRock);
    vec3 rockCol = rockBase * (1.0 - speckDark) + vec3(0.78, 0.76, 0.72) * speckLight;
    float ridgeAmt = smoothstep(360.0, 490.0, asl) * smoothstep(0.48, 0.68, slope);
    rockCol = mix(rockCol, vec3(0.76, 0.74, 0.70), ridgeAmt * 0.42);
    float cliffShade = smoothstep(0.38, 0.60, slope) * smoothstep(170.0, 310.0, asl);
    rockCol *= (1.0 - cliffShade * 0.36);
    vec3 roadCol = vec3(0.16, 0.17, 0.19);

    vec3 col = urban;
    col = mix(col, parkCol, park);
    col = mix(col, forestCol, forest);
    col = mix(col, rockCol, rock);
    col = mix(col, roadCol, road * (1.0 - forest * 0.7));
    col = pow(col, vec3(2.2)); // 위 색은 화면색 기준 → 선형으로

    // 청크 가장자리 근처는 청크 땅색으로 서서히
    vec2 suv = vec2(((bx - uBounds.x) / uSeamGrid.x + 0.5) / uSeamGrid.y, ((uBounds.w - by) / uSeamGrid.x + 0.5) / uSeamGrid.z);
    vec4 seam = texture2D(uSeam, suv);
    col = mix(col, seam.rgb, seam.a * 0.85 * (1.0 - water));

    // 물: 다층 흐름 물결 + 여울/본류 수심 색 분화 + 자연스러운 강변 이음새
    {
      float wT = uTime * 0.44;
      float wA = sin(bx * 0.0085 + by * 0.0022 - wT * 1.15);
      float wB = sin(bx * 0.0042 - by * 0.0074 - wT * 0.72 + 1.8);
      float wC = sin((bx - by * 0.6) * 0.011 - wT * 1.35 + 3.1);
      float wDetail = 1.0 - smoothstep(1800.0, 7500.0, dist);
      sNormalW = normalize(mix(sNormalW, normalize(vec3(
        -(wA * 0.0085 + wB * 0.0042 + wC * 0.011 * wDetail) * 1.45 * water,
        1.0,
        -(wA * 0.0022 - wB * 0.0074 - wC * 0.0066 * wDetail) * 1.25 * water
      )), water * 0.88));
    }
    float bankZone = smoothstep(0.24, 0.48, cover.g) * (1.0 - smoothstep(0.48, 0.72, cover.g));
    col = mix(col, pow(vec3(0.28, 0.30, 0.25), vec3(2.2)), bankZone * 0.55);
    float mainRiver = smoothstep(0.50, 0.78, cover.g);
    float wFlowStreak = noise(vec2(bx * 0.018 - uTime * 0.14, by * 0.032 + uTime * 0.04));
    vec3 wDayCol = mix(vec3(0.045, 0.24, 0.30), vec3(0.018, 0.105, 0.245), mainRiver);
    wDayCol += vec3(0.018, 0.042, 0.048) * smoothstep(0.55, 0.85, wFlowStreak) * (1.0 - uNight);
    col = mix(col, wDayCol, water);
    sGlow = vec3(0.0);

    // 밤: 은은한 시가지 창 불빛 점점이, 큰길은 눈부시지 않은 따뜻한 가로등 나트륨 톤 (연속 uNight 보간)
    float nightLightsT = smoothstep(0.30, 0.88, uNight);
    if (nightLightsT > 0.002) {
      float urbanAmt = (1.0 - forest) * (1.0 - water) * (1.0 - park * 0.8) * (1.0 - seam.a);
      float lights = step(0.87, hash(floor(vec2(bx, by) / 14.0))) * (0.55 + 0.45 * hash(floor(vec2(bx, by) / 14.0) + 7.0));
      lights = mix(0.10, lights, detail);
      sGlow += (vec3(0.76, 0.52, 0.26) * lights * urbanAmt * 0.12 + vec3(0.74, 0.46, 0.20) * road * (1.0 - seam.a) * 0.055) * nightLightsT;
    }

    sAlbedo = col;
    sRough = mix(0.94, 0.12, water);
    sMetal = 0.35 * water;
  }
`;

function patchShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
  shader.fragmentShader = FRAG_HEAD + shader.fragmentShader
    .replace('void main() {', `void main() {\n${FRAG_SURFACE}`)
    .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = sAlbedo;')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = sRough;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = sMetal;')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize((viewMatrix * vec4(sNormalW, 0.0)).xyz);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += sGlow;');
}

// ---------- 청크 텍스처 함께 쓰기 ----------
// 서울 청크 GLB 마다 CityBuilding*_Tex 같은 똑같은 그림이 통째로 들어 있어서, 청크 25개가 뜨면 같은 그림이 25벌(수백 MB)이 됨.
// 처음 본 그림을 대표로 두고, 뒤에 오는 청크의 같은 그림(이름·크기·설정이 같은 것)은 대표로 바꾸고 버림.
// 캔버스로 만든 그림(city.js 가 이미 캐시함)·덧씌운 모델(Ov*) 재질은 건드리지 않음.
const sharedTex = new Map();
const TEX_SLOTS = ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'bumpMap', 'aoMap', 'alphaMap', 'specularMap'];
function texKey(t, matName, slot) {
  const im = t.image;
  if (!im || !(typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) && !(typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement)) return null;
  const who = t.name ? `n:${t.name}` : matName ? `m:${matName}:${slot}` : null;
  if (!who) return null;
  return [who, im.width, im.height, t.flipY ? 1 : 0, t.colorSpace, t.wrapS, t.wrapT, t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.channel].join('|');
}
function shareChunkTextures(model) {
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || /^Ov/.test(m.name || '')) continue;
      for (const slot of TEX_SLOTS) {
        const t = m[slot];
        if (!t || !t.isTexture) continue;
        const key = texKey(t, m.name, slot);
        if (!key) continue;
        const canon = sharedTex.get(key);
        if (!canon) {
          sharedTex.set(key, t);
          continue;
        }
        if (canon === t) continue;
        m[slot] = canon;
        m.needsUpdate = true;
        t.dispose();
      }
    }
  });
}

export function createSeoulBackdrop() {
  const group = new THREE.Group();
  group.name = 'SeoulBackdropTerrain';
  group.visible = false;
  const lotteTowers = new Map(); // 청크 id → 덧씌운 롯데타워 (밤낮·항공등 갱신용)
  const rects = new Map(); // id -> [minX, minZ, maxX, maxZ]
  const seamSamples = new Map(); // id -> Float32Array [x, z, dy, r, g, b, hasColor] * n
  const pendingModels = new Map(); // 지형 자료보다 먼저 올라온 청크
  const rectArray = Array.from({ length: MAX_RECTS }, () => new THREE.Vector4(1e9, 1e9, -1e9, -1e9));

  const uniforms = {
    uHeight: { value: null },
    uCover: { value: null },
    uSeam: { value: null },
    uSeamGrid: { value: new THREE.Vector4(90, 1, 1, 0) },
    uBounds: { value: new THREE.Vector4() },
    uHeightTexel: { value: new THREE.Vector2() },
    uCell: { value: 30 },
    uRects: { value: rectArray },
    uRectCount: { value: 0 },
    uHide: { value: HIDE_DEPTH },
    uInset: { value: DISCARD_INSET },
    uNight: { value: 0 },
    uTime: { value: 0 }
  };
  // 청크 땅(NamsanTerrainMat)과 같은 거칠기 → 같은 조명·안개·톤매핑을 받음
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 4
  });
  material.onBeforeCompile = (shader) => patchShader(shader, uniforms);
  material.customProgramCacheKey = () => 'seoul-backdrop-v9';

  let mesh = null;
  let proxyBldgs = null;
  let proxyMat = null;
  let meta = null;
  let loading = null;
  let dem = null; // Float32Array 해발(m), nx*ny
  let grid = null; // { gx, gy, step, baseY, seamData, seamTex }
  let seamTimer = 0;

  function demAt(x, yn) {
    const [nx, ny] = meta.heightSize;
    const fi = Math.min(nx - 1.001, Math.max(0, (x - meta.xMin) / meta.heightCell));
    const fj = Math.min(ny - 1.001, Math.max(0, (meta.yMax - yn) / meta.heightCell));
    const i0 = Math.floor(fi), j0 = Math.floor(fj);
    const tx = fi - i0, ty = fj - j0;
    const k = j0 * nx + i0;
    return (dem[k] * (1 - tx) + dem[k + 1] * tx) * (1 - ty) + (dem[k + nx] * (1 - tx) + dem[k + nx + 1] * tx) * ty;
  }

  async function load() {
    meta = await (await fetch(`${BASE}seoul-terrain.json?v=1`)).json();
    const [hBmp, cBmp] = await Promise.all([
      loadBitmap(`${BASE}seoul-height.png?v=1`),
      loadBitmap(`${BASE}seoul-cover.png?v=1`)
    ]);
    const [nx, ny] = meta.heightSize;
    const px = bitmapPixels(hBmp);
    const [cw, ch] = meta.coverSize;
    const cPx = bitmapPixels(cBmp);
    hBmp.close?.();

    // 높이 텍스처(반정밀 부동소수, 선형 보간) — 해발 그대로
    dem = new Float32Array(nx * ny);
    const half = new Uint16Array(nx * ny);
    for (let k = 0; k < nx * ny; k++) {
      const h = ((px[k * 4] << 8) | px[k * 4 + 1]) / meta.heightScale - meta.heightOffset;
      dem[k] = h;
      half[k] = THREE.DataUtils.toHalfFloat(h);
    }
    const hTex = new THREE.DataTexture(half, nx, ny, THREE.RedFormat, THREE.HalfFloatType);
    hTex.magFilter = THREE.LinearFilter;
    hTex.minFilter = THREE.LinearFilter;
    hTex.wrapS = hTex.wrapT = THREE.ClampToEdgeWrapping;
    hTex.needsUpdate = true;

    const cTex = new THREE.Texture(cBmp);
    cTex.flipY = false;
    cTex.colorSpace = THREE.NoColorSpace;
    cTex.generateMipmaps = true;
    cTex.minFilter = THREE.LinearMipmapLinearFilter;
    cTex.magFilter = THREE.LinearFilter;
    cTex.anisotropy = 4;
    cTex.needsUpdate = true;

    uniforms.uHeight.value = hTex;
    uniforms.uCover.value = cTex;
    uniforms.uBounds.value.set(meta.xMin, meta.yMin, meta.xMax, meta.yMax);
    uniforms.uHeightTexel.value.set(1 / (nx - 1), 1 / (ny - 1));
    uniforms.uCell.value = meta.heightCell;

    // 꼭짓점 격자 (90m)
    const step = VERTEX_STEP * meta.heightCell;
    const gx = Math.floor((nx - 1) / VERTEX_STEP) + 1;
    const gy = Math.floor((ny - 1) / VERTEX_STEP) + 1;
    const pos = new Float32Array(gx * gy * 3);
    const baseY = new Float32Array(gx * gy);
    let p = 0;
    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        const si = Math.min(nx - 1, i * VERTEX_STEP);
        const sj = Math.min(ny - 1, j * VERTEX_STEP);
        let y = dem[sj * nx + si] - meta.baseElev;
        const ci = Math.min(cw - 1, Math.max(0, Math.round((si * meta.heightCell) / meta.coverCell)));
        const cj = Math.min(ch - 1, Math.max(0, Math.round((sj * meta.heightCell) / meta.coverCell)));
        if (cPx[(cj * cw + ci) * 4 + 1] >= 128 && y <= -22.2) y = -29.0;
        baseY[j * gx + i] = y;
        pos[p++] = meta.xMin + si * meta.heightCell;
        pos[p++] = y;
        pos[p++] = -(meta.yMax - sj * meta.heightCell);
      }
    }
    const idx = new Uint32Array((gx - 1) * (gy - 1) * 6);
    let q = 0;
    for (let j = 0; j < gy - 1; j++) {
      for (let i = 0; i < gx - 1; i++) {
        const a = j * gx + i;
        const b = a + 1;
        const c = a + gx;
        const d = c + 1;
        idx[q++] = a; idx[q++] = c; idx[q++] = b;
        idx[q++] = b; idx[q++] = c; idx[q++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // 법선은 조각 셰이더에서 높이 텍스처로 다시 계산하므로 위쪽 고정값만 둠
    const nrm = new Float32Array(gx * gy * 3);
    for (let k = 1; k < nrm.length; k += 3) nrm[k] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();

    // 이음새 텍스처: 꼭짓점 격자마다 청크 땅색(선형 RGB)과 섞는 비율
    const seamData = new Uint16Array(gx * gy * 4);
    const seamTex = new THREE.DataTexture(seamData, gx, gy, THREE.RGBAFormat, THREE.HalfFloatType);
    seamTex.magFilter = THREE.LinearFilter;
    seamTex.minFilter = THREE.LinearFilter;
    seamTex.wrapS = seamTex.wrapT = THREE.ClampToEdgeWrapping;
    seamTex.needsUpdate = true;
    uniforms.uSeam.value = seamTex;
    uniforms.uSeamGrid.value.set(step, gx, gy, 0);
    grid = { gx, gy, step, baseY, seamData, seamTex };

    mesh = new THREE.Mesh(geo, material);
    mesh.name = 'SeoulBackdropTerrainMesh';
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    group.add(mesh);

    // 바탕 시가지 3D 원경 빌딩 (서울 전역 북~남 고르게 채우고, 로드된 청크 안쪽만 숨김)
    {
      const stepM = 155;
      const items = [];
      for (let by = meta.yMin + 900; by < meta.yMax - 900; by += stepM) {
        for (let bx = meta.xMin + 900; bx < meta.xMax - 900; bx += stepM) {
          const jx = bx + (Math.sin(bx * 0.13 + by * 0.29) * 0.5) * stepM * 0.72;
          const jy = by + (Math.cos(bx * 0.21 - by * 0.17) * 0.5) * stepM * 0.72;
          const ci = Math.min(cw - 1, Math.max(0, Math.round((jx - meta.xMin) / meta.coverCell)));
          const cj = Math.min(ch - 1, Math.max(0, Math.round((meta.yMax - jy) / meta.coverCell)));
          const idxC = (cj * cw + ci) * 4;
          const cr = cPx[idxC], cg = cPx[idxC + 1], cb = cPx[idxC + 2];
          // 물(G), 숲/공원(R), 큰도로(B) 제외 순수 시가지
          if (cr > 85 || cg > 85 || cb > 95) continue;
          const hAsl = demAt(jx, jy);
          if (hAsl < 6.0 || hAsl > 115.0) continue;
          const seed = Math.abs(Math.sin(jx * 0.037 + jy * 0.071) * 43758.5453) % 1;
          if (seed > 0.74) continue;
          const distCenter = Math.hypot(jx, jy);
          const edgeFade = Math.max(0.0, Math.min(1.0, (17500 - distCenter) / 5500));
          if (edgeFade <= 0.05) continue;
          const h1 = Math.abs(Math.sin(jx * 0.091 - jy * 0.053) * 19381.1) % 1;
          const h2 = Math.abs(Math.cos(jx * 0.067 + jy * 0.083) * 29173.7) % 1;
          const bw = 20 + h1 * 28;
          const bd = 18 + h2 * 26;
          const bh = (10 + Math.pow(seed / 0.74, 2.2) * 52) * edgeFade;
          const py = hAsl - meta.baseElev - 1.5;
          items.push({ x: jx, y: py, z: -jy, bw, bd, bh, yaw: h1 * Math.PI, tone: h2 });
          if (items.length >= 22000) break;
        }
        if (items.length >= 22000) break;
      }
      if (items.length > 0) {
        const bGeo = new THREE.BoxGeometry(1, 1, 1);
        bGeo.translate(0, 0.5, 0);
        proxyMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.88,
          metalness: 0.12
        });
        proxyMat.customProgramCacheKey = () => 'seoul-proxy-bldgs-v3';
        proxyMat.onBeforeCompile = (shader) => {
          shader.uniforms.uRects = uniforms.uRects;
          shader.uniforms.uRectCount = uniforms.uRectCount;
          shader.uniforms.uNight = uniforms.uNight;
          shader.vertexShader = `
            uniform vec4 uRects[${MAX_RECTS}];
            uniform int uRectCount;
            varying float vProxyH;
          ` + shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            vProxyH = transformed.y;
            vec3 _ic = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            bool _hideP = false;
            for (int i = 0; i < ${MAX_RECTS}; i++) {
              if (i >= uRectCount) break;
              vec4 r = uRects[i];
              if (_ic.x > r.x - 32.0 && _ic.x < r.z + 32.0 && _ic.z > r.y - 32.0 && _ic.z < r.w + 32.0) {
                _hideP = true;
                break;
              }
            }
            if (_hideP) {
              transformed = vec3(0.0);
            }
          `);
          shader.fragmentShader = `
            uniform float uNight;
            varying float vProxyH;
          ` + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
            #include <emissivemap_fragment>
            float _pNightT = smoothstep(0.30, 0.88, uNight);
            if (_pNightT > 0.002) {
              float _winGlow = smoothstep(0.15, 0.85, vProxyH) * 0.22 * _pNightT;
              totalEmissiveRadiance += vec3(0.75, 0.62, 0.36) * _winGlow;
            }
          `);
        };
        proxyBldgs = new THREE.InstancedMesh(bGeo, proxyMat, items.length);
        proxyBldgs.name = 'SeoulBackdropProxyBuildings';
        proxyBldgs.frustumCulled = false;
        proxyBldgs.castShadow = false;
        proxyBldgs.receiveShadow = true;
        const dummy = new THREE.Object3D();
        const col = new THREE.Color();
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          dummy.position.set(it.x, it.y, it.z);
          dummy.rotation.set(0, it.yaw, 0);
          dummy.scale.set(it.bw, it.bh, it.bd);
          dummy.updateMatrix();
          proxyBldgs.setMatrixAt(i, dummy.matrix);
          // SetRGB sets linear color in r160: keep realistic architectural charcoal/slate (0.065..0.19) instead of bright white
          const shade = 0.065 + it.tone * 0.125;
          const warm = (it.yaw % 1.0) > 0.55;
          col.setRGB(
            shade * (warm ? 1.08 : 0.92),
            shade * (warm ? 1.00 : 0.96),
            shade * (warm ? 0.90 : 1.08)
          );
          proxyBldgs.setColorAt(i, col);
        }
        proxyBldgs.instanceMatrix.needsUpdate = true;
        if (proxyBldgs.instanceColor) proxyBldgs.instanceColor.needsUpdate = true;
        group.add(proxyBldgs);
      }
    }

    for (const [id, model] of pendingModels) collectSeam(id, model);
    pendingModels.clear();
    scheduleSeam();
  }

  // 청크 땅에서 가장자리 근처 꼭짓점의 (높이 차, 땅색) 수집
  // 이음새 위치·높이는 backdrop 그룹 로컬(=Seoul 좌표계)로 변환해
  // demAt 조회와 버킷 공간 인덱스를 backdrop 꼭짓점과 같은 좌표계에서 맞춤.
  // (이전 버전: model-local 좌표를 그대로 써서 cx≠0 청크에서 이음새 미스매치 발생)
  function collectSeam(id, model) {
    const r = rects.get(id);
    if (!r) return;
    const out = [];
    model.updateMatrixWorld(true);
    group.updateMatrixWorld(true);
    const modelInv = model.matrixWorld.clone().invert();
    const backdropInv = group.matrixWorld.clone().invert();
    const v = new THREE.Vector3();
    const vSeo = new THREE.Vector3();
    model.traverse((o) => {
      if (!o.isMesh || !/Terrain/.test(o.name)) return;
      const relMat = modelInv.clone().multiply(o.matrixWorld);
      const pa = o.geometry.getAttribute('position');
      const ca = o.geometry.getAttribute('color');
      for (let k = 0; k < pa.count; k++) {
        // model-local: 청크 직사각형 가장자리 거리 판정용
        v.fromBufferAttribute(pa, k).applyMatrix4(relMat);
        const mx = v.x, mz = v.z;
        const edge = Math.min(mx - r[0], r[2] - mx, mz - r[1], r[3] - mz);
        if (edge > SEAM_EDGE) continue;
        // world → backdrop-local(Seoul 좌표): demAt 조회 + 버킷 공간 인덱스
        vSeo.fromBufferAttribute(pa, k).applyMatrix4(o.matrixWorld).applyMatrix4(backdropInv);
        const dy = vSeo.y - (demAt(vSeo.x, -vSeo.z) - meta.baseElev);
        if (ca) out.push(vSeo.x, vSeo.z, dy, ca.getX(k), ca.getY(k), ca.getZ(k), 1);
        else out.push(vSeo.x, vSeo.z, dy, 0, 0, 0, 0);
      }
    });
    seamSamples.set(id, new Float32Array(out));
  }

  function scheduleSeam() {
    clearTimeout(seamTimer);
    seamTimer = setTimeout(rebuildSeam, 120);
  }

  // 청크 가장자리 근처 꼭짓점 높이와 땅색을 청크 땅에 맞춤
  function rebuildSeam() {
    if (!mesh) return;
    const { gx, gy, step, baseY, seamData, seamTex } = grid;
    const pos = mesh.geometry.getAttribute('position');
    const arr = pos.array;
    for (let k = 0; k < gx * gy; k++) arr[k * 3 + 1] = baseY[k];
    seamData.fill(0);

    const KEY = 100003;
    const buckets = new Map();
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const [id, s] of seamSamples) {
      if (!rects.has(id)) continue;
      for (let o = 0; o < s.length; o += 7) {
        const key = Math.floor(s[o] / SEAM_BUCKET) * KEY + Math.floor(s[o + 1] / SEAM_BUCKET);
        let b = buckets.get(key);
        if (!b) buckets.set(key, (b = []));
        b.push(s, o);
        if (s[o] < minX) minX = s[o];
        if (s[o] > maxX) maxX = s[o];
        if (s[o + 1] < minZ) minZ = s[o + 1];
        if (s[o + 1] > maxZ) maxZ = s[o + 1];
      }
    }
    if (buckets.size) {
      const tf = THREE.DataUtils.toHalfFloat;
      const i0 = Math.max(0, Math.floor((minX - SEAM_BAND - meta.xMin) / step));
      const i1 = Math.min(gx - 1, Math.ceil((maxX + SEAM_BAND - meta.xMin) / step));
      const j0 = Math.max(0, Math.floor((meta.yMax + minZ - SEAM_BAND) / step));
      const j1 = Math.min(gy - 1, Math.ceil((meta.yMax + maxZ + SEAM_BAND) / step));
      const reach = Math.ceil(SEAM_BAND / SEAM_BUCKET);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * gx + i;
          const x = arr[k * 3];
          const z = arr[k * 3 + 2];
          const bi = Math.floor(x / SEAM_BUCKET);
          const bj = Math.floor(z / SEAM_BUCKET);
          let dmin2 = Infinity;
          for (let a = -reach; a <= reach; a++) {
            for (let c = -reach; c <= reach; c++) {
              const b = buckets.get((bi + a) * KEY + (bj + c));
              if (!b) continue;
              for (let t = 0; t < b.length; t += 2) {
                const s = b[t], o = b[t + 1];
                const d2 = (s[o] - x) ** 2 + (s[o + 1] - z) ** 2;
                if (d2 < dmin2) dmin2 = d2;
              }
            }
          }
          const dmin = Math.sqrt(dmin2);
          if (dmin > SEAM_BAND) continue;
          // 가까운 가장자리 꼭짓점들(최단거리+150m 이내)의 가중 평균
          const lim2 = (dmin + 150) ** 2;
          let wS = 0, dyS = 0, cw = 0, rS = 0, gS = 0, bS = 0;
          for (let a = -reach; a <= reach; a++) {
            for (let c = -reach; c <= reach; c++) {
              const b = buckets.get((bi + a) * KEY + (bj + c));
              if (!b) continue;
              for (let t = 0; t < b.length; t += 2) {
                const s = b[t], o = b[t + 1];
                const d2 = (s[o] - x) ** 2 + (s[o + 1] - z) ** 2;
                if (d2 > lim2) continue;
                const w = 1 / (d2 + 3600);
                wS += w;
                dyS += s[o + 2] * w;
                if (s[o + 6]) { cw += w; rS += s[o + 3] * w; gS += s[o + 4] * w; bS += s[o + 5] * w; }
              }
            }
          }
          const fall = 1 - smooth(40, SEAM_BAND, dmin);
          if (baseY[k] > -28.5) arr[k * 3 + 1] = baseY[k] + (dyS / wS) * fall;
          if (cw > 0) {
            seamData[k * 4] = tf(rS / cw);
            seamData[k * 4 + 1] = tf(gS / cw);
            seamData[k * 4 + 2] = tf(bS / cw);
            seamData[k * 4 + 3] = tf(fall * (cw / wS));
          }
        }
      }
    }
    pos.needsUpdate = true;
    seamTex.needsUpdate = true;
  }

  function syncRects() {
    let i = 0;
    for (const r of rects.values()) {
      if (i >= MAX_RECTS) break;
      rectArray[i++].set(r[0], r[1], r[2], r[3]);
    }
    uniforms.uRectCount.value = i;
  }

  return {
    group,
    // 기준 모델(남산 GLB)과 같은 변환으로 맞추고 보이기
    attach(refModel) {
      group.position.copy(refModel.position);
      group.scale.copy(refModel.scale);
      group.visible = true;
      if (!loading) loading = load().catch((err) => console.warn('[seoul-terrain]', err));
    },
    hide() {
      group.visible = false;
      rects.clear();
      seamSamples.clear();
      pendingModels.clear();
      syncRects();
      scheduleSeam();
    },
    // 청크의 지형(이름에 Terrain) 직사각형을 받아 그 자리는 숨기고, 가장자리는 이어 붙임
    addChunk(id, model) {
      // 청크마다 같은 건물 그림이 GLB 안에 따로 들어 있어서 하나만 남기고 같이 씀 (메모리·GPU 업로드 절약)
      shareChunkTextures(model);
      // N서울타워(본 모델)·광화문 동상 덧씌우기
      applyLandmarkOverlay(id, model);
      // 잠실 청크: 옛 롯데타워만 감추고 실제 모습의 새 탑을 덧씌움 (GLB 파일은 그대로)
      if (id === 'city-jamsil-lotte') {
        if (!model.userData.lotteOverlay) {
          hideOldLotteTower(model);
          const tower = buildLotteTower();
          model.add(tower.root);
          model.userData.lotteOverlay = tower;
        }
        model.userData.lotteOverlay.setNight(uniforms.uNight.value);
        lotteTowers.set(id, model.userData.lotteOverlay);
      }
      model.updateMatrixWorld(true);
      const modelInv = model.matrixWorld.clone().invert();
      let found = false;
      const box = new THREE.Box3();
      model.traverse((o) => {
        if (!o.isMesh || !/Terrain/.test(o.name)) return;
        o.geometry.computeBoundingBox();
        // geometry-local → model-local 좌표계로 변환 (청크에 회전·스케일 있어도 정확)
        const relMat = modelInv.clone().multiply(o.matrixWorld);
        const bb = o.geometry.boundingBox.clone();
        bb.applyMatrix4(relMat);
        if (!found) box.copy(bb);
        else box.union(bb);
        found = true;
      });
      if (!found) return;
      rects.set(id, [box.min.x, box.min.z, box.max.x, box.max.z]);
      syncRects();
      if (dem) {
        collectSeam(id, model);
        scheduleSeam();
      } else {
        pendingModels.set(id, model);
      }
    },
    removeChunk(id) {
      lotteTowers.delete(id);
      pendingModels.delete(id);
      seamSamples.delete(id);
      if (rects.delete(id)) {
        syncRects();
        scheduleSeam();
      }
    },
    setTime(modeOrBlend) {
      const val = typeof modeOrBlend === 'number'
        ? Math.min(1, Math.max(0, modeOrBlend))
        : (modeOrBlend === 'night' ? 1 : 0);
      uniforms.uNight.value = val;
      for (const t of lotteTowers.values()) t.setNight(val);
      setLandmarkOverlayNight(val);
    },
    tick(dt) {
      uniforms.uTime.value += dt;
      for (const t of lotteTowers.values()) t.tick(dt);
    },
    isReady: () => !!mesh
  };
}
