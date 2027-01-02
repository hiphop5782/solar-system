// 서울 바탕 지형: 실제 고도(30m)와 OSM 물·숲·큰길로 서울 분지 42×34km 를 한 장으로 깖.
// 청크(GLB)가 올라온 자리는 아래로 숨기고, 그 밖의 산·한강·시가지를 채워 어디서 봐도 지평선이 이어지게 함.
// 좌표는 청크와 같음: 모델 로컬 x=동쪽, y=해발-37m, z=-북쪽.
// 조명·안개·톤매핑은 청크와 같은 MeshStandardMaterial 을 그대로 써서 경계에서 밝기가 튀지 않게 함.
// 청크 가장자리 450m 안쪽은 높이와 땅색을 청크 땅에 맞춰 서서히 이어 붙임(이음새 다듬기).
import { TV_BROWSER } from './tv-remote.js?v=374';
import { LITE as TV_LITE, liteNoise, LITE_NOISE_GLSL } from './tv-lite.js?v=374';
import * as THREE from 'three';
import { buildLotteTower, hideOldLotteTower } from './lotte-tower.js?v=374';
import { applyLandmarkOverlay, setLandmarkOverlayNight } from './landmark-overlays.js?v=374';
import { retoneCityGround, greenFromCover } from './seoul-ground-tone.js?v=374';
import { dedupeHanBridges } from './seoul-bridge-dedupe.js?v=374';
import { addRoadDetail } from './seoul-road-detail.js?v=374';
import { addChunkInfill } from './seoul-infill.js?v=374';
import { createBackdropCity } from './seoul-backdrop-city.js?v=374';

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
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
  c.width = 0;
  c.height = 0;
  return data;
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
  ${TV_LITE ? `${LITE_NOISE_GLSL}
  float noise(vec2 p) { return liteNoise2(p); }` : `
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  `}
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
    vec2 uvRaw = vec2((bx - uBounds.x) / (uBounds.z - uBounds.x), (uBounds.w - by) / (uBounds.w - uBounds.y));
    vec2 edgeOv = max(max(-uvRaw, uvRaw - 1.0), vec2(0.0));
    float edgeDist = length(edgeOv * vec2(uBounds.z - uBounds.x, uBounds.w - uBounds.y));
    vec2 uv = clamp(uvRaw, uHeightTexel * 0.5, 1.0 - uHeightTexel * 0.5);

    // 30m 높이 자료로 결을 살린 법선 (경계 밖은 완만한 산능선으로 전환)
    float hl = H(uv - vec2(uHeightTexel.x, 0.0));
    float hr = H(uv + vec2(uHeightTexel.x, 0.0));
    float hu = H(uv - vec2(0.0, uHeightTexel.y));
    float hdn = H(uv + vec2(0.0, uHeightTexel.y));
    vec3 demN = normalize(vec3(-(hr - hl) / (2.0 * uCell), 1.0, -(hdn - hu) / (2.0 * uCell)));
    float outFade = smoothstep(0.0, 2200.0, edgeDist);
    float hn0 = noise(vec2(bx, by) / 2600.0 + 3.1);
    float hnX = noise(vec2(bx + 120.0, by) / 2600.0 + 3.1);
    float hnZ = noise(vec2(bx, by + 120.0) / 2600.0 + 3.1);
    vec3 skirtN = normalize(vec3((hn0 - hnX) * 0.65, 1.0, (hnZ - hn0) * 0.65));
    sNormalW = normalize(mix(demN, skirtN, outFade));
    float asl = H(uv);
    float slope = 1.0 - sNormalW.y;

    vec3 cover = texture2D(uCover, uv).rgb;
    cover *= (1.0 - smoothstep(0.0, 280.0, edgeDist));
    float water = smoothstep(0.35, 0.65, cover.g);
    float forestMap = smoothstep(0.75, 0.95, cover.r);
    float park = smoothstep(0.35, 0.6, cover.r) * (1.0 - forestMap);
    // 지도에 숲이 빠진 산도 높고 가파르면 숲으로, DEM 경계 밖 원경은 숲 능선(줄무늬 클램프 없이)으로 연결
    float autoForest = smoothstep(70.0, 130.0, asl) * smoothstep(0.03, 0.12, slope);
    float skirtForest = (0.45 + 0.55 * smoothstep(0.25, 0.78, noise(vec2(bx, by) / 950.0 + 9.4))) * smoothstep(80.0, 850.0, edgeDist);
    float forest = max(max(forestMap, autoForest), skirtForest);
    float rock = smoothstep(280.0, 420.0, asl) * smoothstep(0.35, 0.6, slope) * (1.0 - outFade * 0.6);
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
    // 청크 바닥(seoul-ground-tone)과 같은 밝은 보도·대지 톤
    vec3 urban = mix(vec3(0.39, 0.40, 0.41), vec3(0.47, 0.46, 0.43), smoothstep(0.32, 0.74, u2 * 0.62 + u3 * 0.38));
    urban = mix(urban, vec3(0.52, 0.49, 0.44), smoothstep(0.76, 0.94, u1 * 0.5 + u3 * 0.5) * 0.45);
    urban = mix(urban, vec3(0.33, 0.34, 0.36), smoothstep(0.80, 0.96, u2) * 0.30);
    urban = mix(vec3(0.44, 0.43, 0.41), urban, detail);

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
    vec3 roadCol = vec3(0.25, 0.26, 0.29);

    vec3 col = urban;
    col = mix(col, parkCol, park);
    col = mix(col, forestCol, forest);
    col = mix(col, rockCol, rock);
    col = mix(col, roadCol, road * (1.0 - forest * 0.7));
    col = pow(col, vec3(2.2)); // 위 색은 화면색 기준 → 선형으로

    // 청크 가장자리 근처는 청크 땅색으로 서서히 (DEM 경계 밖 스커트에선 0으로 감쇠)
    vec2 suv = vec2(((bx - uBounds.x) / uSeamGrid.x + 0.5) / uSeamGrid.y, ((uBounds.w - by) / uSeamGrid.x + 0.5) / uSeamGrid.z);
    vec4 seam = texture2D(uSeam, suv);
    seam.a *= (1.0 - smoothstep(0.0, 150.0, edgeDist));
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
  if (TV_LITE) shader.uniforms.uLiteNoise = liteNoise;
  shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERT_BODY);
  shader.fragmentShader = FRAG_HEAD + shader.fragmentShader
    .replace('void main() {', `void main() {\n${FRAG_SURFACE}`)
    .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = sAlbedo;')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = sRough;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = sMetal;')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize((viewMatrix * vec4(sNormalW, 0.0)).xyz);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += sGlow;');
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
  let city = null;
  let cityTimer = 0;
  let meta = null;
  let loading = null;
  let loadGen = 0;
  let dem = null; // Float32Array 해발(m), nx*ny
  let coverPx = null; // 땅덮개 RGBA (청크 땅을 숲·공원 초록으로 맞출 때)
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

  async function load(gen) {
    meta = await (await fetch(`${BASE}seoul-terrain.json?v=374`)).json();
    if (gen !== loadGen) return;
    const [hBmp, cBmp] = await Promise.all([
      loadBitmap(`${BASE}seoul-height.png?v=374`),
      loadBitmap(`${BASE}seoul-cover.png?v=374`)
    ]);
    if (gen !== loadGen) {
      hBmp.close?.();
      cBmp.close?.();
      return;
    }
    const [nx, ny] = meta.heightSize;
    const px = bitmapPixels(hBmp);
    const [cw, ch] = meta.coverSize;
    const cPx = bitmapPixels(cBmp);
    coverPx = cPx;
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
    // DEM 경계 밖 직선 단절 대신 원경 산록 스커트 확장 (수락산 북쪽·관악산 남쪽·김포 서쪽 지평선 연결)
    const padX = 16000;
    const padZ = 16000;
    const ringSteps = [1200, 3600, 8200, padX];
    const outerPositions = [];
    const outerIndices = [];
    const nPerim = (gx - 1) * 2 + (gy - 1) * 2;
    const ringVerts = (ringIdx, x, z, baseH) => {
      const n = Math.sin(x * 0.00045 + z * 0.00031) * 32 + Math.cos(x * 0.0009 - z * 0.0007) * 18;
      const t = (ringIdx + 1) / ringSteps.length;
      return baseH * (1.0 - 0.55 * t) + Math.max(0, n) * (0.35 + 0.65 * t);
    };
    const perimCoords = [];
    for (let i = 0; i < gx - 1; i++) perimCoords.push([i, pos[i * 3], baseY[i], pos[i * 3 + 2]]);
    for (let j = 0; j < gy - 1; j++) {
      const k = j * gx + (gx - 1);
      perimCoords.push([k, pos[k * 3], baseY[k], pos[k * 3 + 2]]);
    }
    for (let i = gx - 1; i > 0; i--) {
      const k = (gy - 1) * gx + i;
      perimCoords.push([k, pos[k * 3], baseY[k], pos[k * 3 + 2]]);
    }
    for (let j = gy - 1; j > 0; j--) {
      const k = j * gx;
      perimCoords.push([k, pos[k * 3], baseY[k], pos[k * 3 + 2]]);
    }
    const cxMid = (meta.xMin + meta.xMax) * 0.5;
    const czMid = -(meta.yMin + meta.yMax) * 0.5;
    const halfW = (meta.xMax - meta.xMin) * 0.5;
    const halfH = (meta.yMax - meta.yMin) * 0.5;
    const baseCount = gx * gy;
    for (let r = 0; r < ringSteps.length; r++) {
      const pad = ringSteps[r];
      const sx = (halfW + pad) / halfW;
      const sz = (halfH + pad) / halfH;
      for (let m = 0; m < nPerim; m++) {
        const [, bx, by0, bz] = perimCoords[m];
        const rx = cxMid + (bx - cxMid) * sx;
        const rz = czMid + (bz - czMid) * sz;
        outerPositions.push(rx, ringVerts(r, rx, rz, by0), rz);
      }
      const prevOff = r === 0 ? -1 : baseCount + (r - 1) * nPerim;
      const curOff = baseCount + r * nPerim;
      for (let m = 0; m < nPerim; m++) {
        const mNext = (m + 1) % nPerim;
        const a = r === 0 ? perimCoords[m][0] : prevOff + m;
        const b = r === 0 ? perimCoords[mNext][0] : prevOff + mNext;
        const c = curOff + m;
        const d = curOff + mNext;
        outerIndices.push(a, b, c, b, d, c);
      }
    }
    const totalPos = new Float32Array(pos.length + outerPositions.length);
    totalPos.set(pos, 0);
    totalPos.set(outerPositions, pos.length);
    const totalIdx = new Uint32Array(idx.length + outerIndices.length);
    totalIdx.set(idx, 0);
    totalIdx.set(outerIndices, idx.length);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(totalPos, 3));
    // 법선은 조각 셰이더에서 높이 텍스처로 다시 계산하므로 위쪽 고정값만 둠
    const nrm = new Float32Array((totalPos.length / 3) * 3);
    for (let k = 1; k < nrm.length; k += 3) nrm[k] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setIndex(new THREE.BufferAttribute(totalIdx, 1));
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

    // 바탕 시가지: 아파트 단지·빌라 골목·큰길가 상가를 땅덮개에 맞춰 채움 (청크 자리는 뺌)
    city = createBackdropCity({ meta, cPx, cw, ch, demAt, parent: group, nightUniform: uniforms.uNight });
    city.rebuild([...rects.values()]);

    for (const [id, model] of pendingModels) collectSeam(id, model);
    pendingModels.clear();
    scheduleSeam();
  }

  // 청크 땅에서 가장자리 근처 꼭짓점의 (높이 차, 땅색) 수집
  // 이음새 위치·높이는 backdrop 그룹 로컬(=Seoul 좌표계)로 변환해
  // demAt 조회와 버킷 공간 인덱스를 backdrop 꼭짓점과 같은 좌표계에서 맞춤.
  // (이전 버전: model-local 좌표를 그대로 써서 cx≠0 청크에서 이음새 미스매치 발생)
  // 땅덮개 숲·공원 정도 + 높고 가파른 산 (바탕 지형 셰이더와 같은 규칙)
  function coverSample(x, zS) {
    const yn = -zS;
    const [cw, ch] = meta.coverSize;
    const ci = Math.min(cw - 1, Math.max(0, Math.round((x - meta.xMin) / meta.coverCell)));
    const cj = Math.min(ch - 1, Math.max(0, Math.round((meta.yMax - yn) / meta.coverCell)));
    const k = (cj * cw + ci) * 4;
    const R = coverPx[k] / 255, G = coverPx[k + 1] / 255;
    if (G > 0.35) return { forest: 0, park: 0 };
    const forestMap = smooth(0.75, 0.95, R);
    const park = smooth(0.35, 0.6, R) * (1 - forestMap);
    const asl = demAt(x, yn);
    const d = 30;
    const sx = (demAt(x + d, yn) - demAt(x - d, yn)) / (2 * d);
    const sy = (demAt(x, yn + d) - demAt(x, yn - d)) / (2 * d);
    const slope = 1 - 1 / Math.sqrt(1 + sx * sx + sy * sy);
    const autoForest = smooth(70, 130, asl) * smooth(0.03, 0.12, slope);
    return { forest: Math.max(forestMap, autoForest), park };
  }

  function collectSeam(id, model) {
    const r = rects.get(id);
    if (!r) return;
    if (coverPx) {
      group.updateMatrixWorld(true);
      greenFromCover(model, group.matrixWorld.clone().invert(), coverSample);
    }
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
    buildSkirt();
  }

  // 이웃 청크가 없는 테두리에 세우는 얇은 흙벽: 배경 땅이 청크보다 몇 m 높은 자리에서 파란 바닥이 비치던 틈을 막음
  let skirt = null;
  function buildSkirt() {
    if (!grid || !mesh) return;
    const { gx, gy, step } = grid, arr = mesh.geometry.getAttribute('position').array, all = [...rects.values()].slice(0, MAX_RECTS);
    const inAny = (x, z, m) => all.some((q) => x >= q[0] - m && x <= q[2] + m && z >= q[1] - m && z <= q[3] + m);
    const vy = (i, j) => { const k = (j * gx + i) * 3; return arr[k + 1] - (inAny(arr[k], arr[k + 2], 1) ? HIDE_DEPTH : 0); };
    const h = (x, z) => { // 배경 땅 삼각형 위의 높이
      const u = (x - meta.xMin) / step, w = (meta.yMax + z) / step, i = Math.floor(u), j = Math.floor(w);
      if (i < 0 || j < 0 || i >= gx - 1 || j >= gy - 1) return null;
      const fx = u - i, fz = w - j, b = vy(i + 1, j), c = vy(i, j + 1);
      if (fx + fz <= 1) { const a = vy(i, j); return a + fx * (b - a) + fz * (c - a); }
      const d = vy(i + 1, j + 1);
      return d + (1 - fx) * (c - d) + (1 - fz) * (b - d);
    };
    const P = [], N = [], I = [], O = 1.2;
    for (const r of all) for (const [x0, z0, x1, z1] of [[r[0] - O, r[1], r[0] - O, r[3]], [r[2] + O, r[1], r[2] + O, r[3]], [r[0], r[1] - O, r[2], r[1] - O], [r[0], r[3] + O, r[2], r[3] + O]]) {
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 15);
      let prev = false;
      for (let k = 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n, y = h(x, z), on = y !== null && y > -26 && !inAny(x, z, 0);
        if (on) {
          const v = P.length / 3;
          P.push(x, y, z, x, y - 25, z);
          N.push(0, 1, 0, 0, 1, 0);
          if (prev) I.push(v - 2, v - 1, v, v, v - 1, v + 1, v - 2, v, v - 1, v, v + 1, v - 1);
        }
        prev = on;
      }
    }
    if (!skirt) {
      skirt = new THREE.Mesh(new THREE.BufferGeometry(), material);
      skirt.name = 'SeoulBackdropSkirt';
      skirt.frustumCulled = false;
      group.add(skirt);
    }
    skirt.geometry.dispose();
    skirt.geometry = new THREE.BufferGeometry();
    skirt.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    skirt.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    skirt.geometry.setIndex(I);
  }

  function syncRects() {
    let i = 0;
    for (const r of rects.values()) {
      if (i >= MAX_RECTS) break;
      rectArray[i++].set(r[0], r[1], r[2], r[3]);
    }
    uniforms.uRectCount.value = i;
    // 바탕 시가지 건물도 청크 자리만 다시 뺌 (청크가 잇달아 올라오면 한 번에)
    if (city) {
      clearTimeout(cityTimer);
      cityTimer = setTimeout(() => { city?.rebuild([...rects.values()]); buildSkirt(); }, 60);
    }
  }

  return {
    group,
    // 화면 좌표의 바탕 지형 높이 (비행 경로가 아직 안 뜬 산을 피할 때)
    heightAt(x, z) {
      if (!dem || !meta) return -50;
      const k = group.scale.x || 1;
      return (demAt((x - group.position.x) / k, -(z - group.position.z) / k) - meta.baseElev) * k + group.position.y;
    },
    // 기준 모델(남산 GLB)과 같은 변환으로 맞추고 보이기
    attach(refModel) {
      group.position.copy(refModel.position);
      group.scale.copy(refModel.scale);
      group.visible = true;
      if (!loading) {
        const gen = loadGen;
        loading = load(gen).catch((err) => console.warn('[seoul-terrain]', err));
      }
    },
    hide() {
      group.visible = false;
      rects.clear();
      seamSamples.clear();
      pendingModels.clear();
      lotteTowers.clear();
      syncRects();
      scheduleSeam();
    },
    dispose() {
      loadGen++;
      clearTimeout(seamTimer);
      seamTimer = 0;
      group.visible = false;
      rects.clear();
      seamSamples.clear();
      pendingModels.clear();
      lotteTowers.clear();
      syncRects();
      if (mesh) {
        group.remove(mesh);
        mesh.geometry?.dispose();
        mesh = null;
        if (skirt) { group.remove(skirt); skirt.geometry.dispose(); skirt = null; }
      }
      clearTimeout(cityTimer);
      if (city) {
        city.dispose();
        city = null;
      }
      if (uniforms.uHeight.value) {
        uniforms.uHeight.value.dispose();
        uniforms.uHeight.value = null;
      }
      if (uniforms.uCover.value) {
        uniforms.uCover.value.image?.close?.();
        uniforms.uCover.value.dispose();
        uniforms.uCover.value = null;
      }
      if (uniforms.uSeam.value) {
        uniforms.uSeam.value.dispose();
        uniforms.uSeam.value = null;
      }
      dem = null;
      grid = null;
      meta = null;
      loading = null;
    },
    // 청크의 지형(이름에 Terrain) 직사각형을 받아 그 자리는 숨기고, 가장자리는 이어 붙임
    addChunk(id, model) {
      // 시가지 바닥은 밝은 보도·대지 톤, 차도는 진한 아스팔트로 (덧씌우기·이음새 색 뽑기보다 먼저)
      retoneCityGround(model);
      // 한강 다리: 전용 3D 다리와 겹치는 청크의 납작한 다리 띠를 지움 (물 위 회색 도로 띠)
      dedupeHanBridges(model);
      // 차도 테두리에 연석·흰 실선 (장난감 같던 회색 띠를 실제 길처럼)
      addRoadDetail(model, { lite: TV_BROWSER });
      // N서울타워(본 모델)·광화문 동상 덧씌우기
      applyLandmarkOverlay(id, model);
      // OSM 건물이 빠진 회색 공터 블록: 길가 상가·안쪽 빌라로 채움 (클로드)
      addChunkInfill(id, model, { lite: TV_BROWSER });
      // 잠실 청크: 옛 롯데타워만 감추고 실제 모습의 새 탑을 덧씌움 (GLB 파일은 그대로)
      if (id === 'city-jamsil-lotte') {
        if (!model.userData.lotteOverlay) {
          hideOldLotteTower(model);
          const tower = buildLotteTower();
          tower.root.userData.highlightRoot = true; // 명소 순회 외곽선 강조 대상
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
