// 🏙️ 강남역 다듬기 (클로드): Gemini 강남 청크·스트리트 장면은 그대로 두고, 불러온 사본의 유리 빌딩 재질만 복제해
// 실제 커튼월처럼 보이게 함 — 층마다 불투명 띠(스팬드럴), 세로 멀리언, 판유리마다 살짝 다른 색·거칠기(반사가 일렁임).
// UV 없는 GLB 라서 월드 좌표로 무늬를 찍음. 원래 재질의 셰이더 손질(Gemini 밤 창문 불빛 등)은 앞에 그대로 이어 붙임.
import { TV_BROWSER } from './tv-remote.js?v=376';
import * as THREE from 'three';
import { envCube } from './landmark-models.js?v=376';

const GLASS = /^(CityBuilding(Cyan|Obsidian|Emerald|SilverGrid|SkyGlass|GoldCurtain)|ObsGlass|JpGlassCurtain|GoldCurtain|LondonShardGlass|LouvreGlass)$/;
const made = new Set(); // 만든 커튼월 재질 (밤 반사 조절용)
let night = 0;
const LITE = TV_BROWSER;

function curtainWallMaterial(base) {
  const m = base.clone();
  m.name = base.name; // Gemini 쪽 재질 이름 검사(밤낮 처리)가 그대로 먹게 이름 유지
  m.userData = { ...base.userData, curtainWall: true };
  const prev = base.onBeforeCompile;
  const prevKey = base.customProgramCacheKey?.bind(base);
  m.onBeforeCompile = (sh, r) => {
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCwW;\nvarying vec3 vCwN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCwW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCwN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCwW;
        varying vec3 vCwN;
        float cwHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 cwN = normalize(vCwN);
        float cwWall = 1.0 - smoothstep(0.35, 0.6, abs(cwN.y));
        float cwDist = length(vCwW - cameraPosition);
        float cwOn = cwWall * (1.0 - smoothstep(550.0, 1350.0, cwDist));
        float cwU = abs(cwN.x) > abs(cwN.z) ? vCwW.z : vCwW.x;
        float cwFloor = 3.8;
        float cwBay = 1.6;
        float cwFy = fract(vCwW.y / cwFloor);
        float cwFx = fract(cwU / cwBay);
        vec2 cwId = vec2(floor(cwU / cwBay), floor(vCwW.y / cwFloor));
        float cwSeed = cwHash(cwId);
        // 층 사이 불투명 띠(스팬드럴), 세로 멀리언, 가로 트랜섬 + 유리창 내부 깊이감
        float cwSpandrel = step(cwFy, 0.2);
        float cwMull = 1.0 - smoothstep(0.03, 0.06, min(cwFx, 1.0 - cwFx));
        float cwTrans = 1.0 - smoothstep(0.012, 0.028, abs(cwFy - 0.2));
        float cwInterior = smoothstep(0.24, 0.88, cwFy) * (0.65 + 0.35 * cwHash(cwId + 11.7));
        vec3 cwGlass = mix(diffuseColor.rgb * (0.48 + 0.32 * cwSeed), vec3(0.08, 0.14, 0.22), 0.22 * (1.0 - cwInterior));
        vec3 cwCol = cwGlass;
        cwCol = mix(cwCol, diffuseColor.rgb * 0.38 + vec3(0.045), cwSpandrel);
        cwCol = mix(cwCol, vec3(0.58, 0.62, 0.67), max(cwMull, cwTrans) * 0.88);
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.28, cwCol, cwOn);
        float cwFrame = max(max(cwMull, cwTrans), cwSpandrel);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (cwOn > 0.02) {
          vec3 _cwTilt = vec3(cwN.z * (cwSeed - 0.5) * 0.055, (cwHash(cwId + 4.9) - 0.5) * 0.024, -cwN.x * (cwSeed - 0.5) * 0.055);
          normal = normalize(normal + (viewMatrix * vec4(_cwTilt, 0.0)).xyz * cwOn * (1.0 - cwFrame));
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // 판유리는 매끈(하늘·옆 빌딩이 비침), 틀과 띠는 거칠게. 판마다 조금씩 달라 반사가 한 장처럼 뭉개지지 않음
        roughnessFactor = mix(roughnessFactor, mix(0.035 + 0.09 * cwSeed, 0.48, cwFrame), cwOn);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, mix(0.88, 0.32, cwFrame), cwOn);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance *= cwWall;`
      );
  };
  m.customProgramCacheKey = () => `${prevKey ? prevKey() : base.name}-cw2`;
  // 하늘 반사: 원래 반사 이미지가 없으면 명소 모델들과 같은 하늘 큐브를 씀 (밤엔 그쪽에서 어두워짐)
  if (!m.envMap) m.envMap = envCube();
  m.userData.cwEnvDay = Math.max(base.envMapIntensity ?? 1, 1.35);
  m.envMapIntensity = m.userData.cwEnvDay * (1 - 0.85 * night);
  made.add(m);
  m.addEventListener('dispose', () => made.delete(m));
  m.needsUpdate = true;
  return m;
}

// 강남 청크 및 고층 도시의 유리 빌딩 메시 재질을 커튼월 재질로 바꿈 (같은 재질은 한 번만 복제)
export function applyCurtainWalls(model) {
  if (LITE || !model) return 0;
  const byBase = new Map();
  let n = 0;
  model.traverse((o) => {
    if (!o.isMesh || o.userData.noCurtainWall) return;
    const swap = (mat) => {
      if (!mat || !GLASS.test(mat.name || '') || mat.userData?.curtainWall) return mat;
      if (!byBase.has(mat)) byBase.set(mat, curtainWallMaterial(mat));
      n++;
      return byBase.get(mat);
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  return n;
}

// 밤: 낮 하늘이 비친 반사를 줄임 (반사 이미지가 낮 하늘 고정이라 밤에 유리가 혼자 환해 보임)
export function setCurtainWallNight(b) {
  night = b;
  for (const m of made) m.envMapIntensity = m.userData.cwEnvDay * (1 - 0.85 * b);
}
