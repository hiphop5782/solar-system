import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { LITE, oceanTexture } from './ocean-textures.js?v=188';

// 다이버 바닷속 생물 절차적 모델. 모든 모델은 -Z 방향이 앞이고 단위는 m 입니다.
// 각 build 함수는 { group, animate(t) } 를 돌려줍니다.
// 메시의 userData.fx 에 흔들림(sway)·헤엄(swim) 값을 적어 두면 ocean.js 가 셰이더로 움직입니다.

const tmpColor = new THREE.Color();
const tmpMatrix = new THREE.Matrix4();

// ---------- 표면 질감 (ocean-textures.js) ----------
// fx.detail: 'ground' 바닥(모래+바위) · 'rock' 놓인 바위 · 'coral' 산호 · 'skin' 생물
const DETAIL = { ground: 1, rock: 2, coral: 3, skin: 4 };
// 비늘이 큰 물고기: [둘레, 길이] 방향으로 비늘 무늬(8칸)를 되풀이하는 수
const SCALES = {
  napoleon: [5, 5], parrotfish: [4, 4], kobudai: [5, 5], sheephead: [5, 5], garibaldi: [5, 4], grouper: [7, 6], seabass: [7, 6], rockfish: [6, 5],
  clownfish: [5, 5], bluetang: [7, 7], butterfly: [5, 5], emperorangel: [7, 7], moorishidol: [7, 7], triggerfish: [6, 6], stripedbeak: [7, 6],
  sardine: [4, 5], damsel: [3, 3], anthias: [4, 4], barracuda: [7, 10], trevally: [8, 7]
};
const HIDE = { reefshark: 9, hammerhead: 10, leopardshark: 8, whaleshark: 14, sunfish: 8, filefish: 7, boxfish: 6, puffer: 6, mackerel: 5 };
// GLB 물고기 몸통에 비늘·살결을 입힘 (재질 이름이 <종>_skin)
export function dressSkin(mat) {
  if (mat.normalMap || !mat.map || !/_skin$/.test(mat.name)) return;
  const id = mat.name.slice(0, -5);
  const rep = SCALES[id] || (HIDE[id] && [HIDE[id], HIDE[id]]);
  if (!rep) return;
  mat.normalMap = oceanTexture(SCALES[id] ? 'scale' : 'hide').clone();
  mat.normalMap.userData = { own: true };
  mat.normalMap.repeat.set(...rep);
  mat.normalScale.setScalar(SCALES[id] ? 0.55 : 0.4);
  mat.userData.scaly = !!SCALES[id];
}

const DETAIL_VERT = `
  #if OCEAN_DETAIL == 1
    attribute vec2 aGround; varying vec2 vGround;
  #endif
  #if OCEAN_DETAIL == 3
    varying float vTip;
  #endif`;
const DETAIL_FRAG = `
  #if OCEAN_DETAIL == 1
    varying vec2 vGround; uniform vec3 uRockCol;
  #endif
  #if OCEAN_DETAIL == 3
    varying float vTip;
  #endif
  #if OCEAN_DETAIL >= 1 && OCEAN_DETAIL <= 3
    uniform sampler2D uDetailTex; uniform sampler2D uSandTex;
    vec3 oGrad = vec3(0.0);
    // 세 방향에서 비춘 무늬를 면이 향한 쪽에 맞춰 섞음 (TV 는 가장 센 방향 하나만)
    vec4 oceanTri(vec3 p, vec3 n, out vec3 g) {
      vec3 w = pow(abs(n), vec3(4.0));
      #if OCEAN_LITE
        vec4 t;
        if (w.y >= w.x && w.y >= w.z) { t = texture2D(uDetailTex, p.xz); g = vec3(t.r - 0.5, 0.0, t.g - 0.5) * 2.0; }
        else if (w.x >= w.z) { t = texture2D(uDetailTex, p.zy); g = vec3(0.0, t.g - 0.5, t.r - 0.5) * 2.0; }
        else { t = texture2D(uDetailTex, p.xy); g = vec3(t.r - 0.5, t.g - 0.5, 0.0) * 2.0; }
        return t;
      #else
        w /= w.x + w.y + w.z;
        vec4 a = texture2D(uDetailTex, p.zy);
        vec4 b = texture2D(uDetailTex, p.xz);
        vec4 c = texture2D(uDetailTex, p.xy);
        g = (vec3(0.0, a.g - 0.5, a.r - 0.5) * w.x + vec3(b.r - 0.5, 0.0, b.g - 0.5) * w.y + vec3(c.r - 0.5, c.g - 0.5, 0.0) * w.z) * 2.0;
        return a * w.x + b * w.y + c * w.z;
      #endif
    }
  #endif`;
const DETAIL_COLOR = `
  #if OCEAN_DETAIL >= 1 && OCEAN_DETAIL <= 3
  {
    vec3 oNw = inverseTransformDirection(normalize(vNormal), viewMatrix);
    #if OCEAN_DETAIL == 3
      vec4 oD = oceanTri(vOceanW * 4.6, oNw, oGrad);
      diffuseColor.rgb *= (0.62 + 0.66 * oD.b) * (0.8 + 0.4 * oD.a);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.86), clamp(vTip, 0.0, 1.0) * 0.62);
      oGrad *= 0.9;
    #else
      vec3 oG2 = vec3(0.0);
      vec4 oD = oceanTri(vOceanW * 0.23, oNw, oGrad);
      float oH = oD.b;
      #if !OCEAN_LITE
        vec4 oD2 = oceanTri(vOceanW.yzx * 0.91 + 0.37, oNw.yzx, oG2);
        oH = mix(oD.b, oD2.b, 0.42);
        oGrad = oGrad + oG2.zxy * 0.7;
      #endif
      float oMacro = texture2D(uDetailTex, vOceanW.xz * 0.037).a;
      #if OCEAN_DETAIL == 1
        vec4 oS = texture2D(uSandTex, vOceanW.xz * 0.34);
        float oM = smoothstep(0.38, 0.62, vGround.x + (oH - 0.5) * 0.7);
        vec3 oRock = mix(uRockCol, vColor.rgb, smoothstep(0.35, 0.68, oD.a) * 0.62) * (0.34 + 1.25 * oH) * (0.8 + 0.4 * oMacro);
        vec3 oSand = vColor.rgb * (0.74 + 0.42 * oS.b) * (0.9 + 0.2 * oMacro);
        diffuseColor.rgb = mix(oSand, oRock, oM) * vGround.y;
        oGrad = mix(vec3(oS.r - 0.5, 0.0, oS.g - 0.5) * 1.5, oGrad * 1.15, oM);
      #else
        diffuseColor.rgb *= (0.34 + 1.2 * oH) * (0.85 + 0.3 * oMacro);
        // 바위에 붙은 분홍 산호말·이끼
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.42, 0.2, 0.24), vec3(0.2, 0.24, 0.1), step(0.5, oMacro)) * (0.5 + oH), smoothstep(0.55, 0.8, oD.a) * 0.45);
      #endif
    #endif
  }
  #endif
  #if OCEAN_DETAIL == 4 && defined(USE_NORMALMAP)
    diffuseColor.rgb *= 0.78 + 0.34 * texture2D(normalMap, vNormalMapUv).a;
  #endif`;
const DETAIL_NORMAL = `
  #if OCEAN_DETAIL >= 1 && OCEAN_DETAIL <= 3
    normal = normalize(normal + (viewMatrix * vec4(oGrad, 0.0)).xyz);
  #endif`;

// ---------- 공용 셰이더: 물결 빛(caustics) + 해초 흔들림 + 물고기 몸 흔들기 ----------
export function patchOceanMaterial(mat, shared, fx = {}) {
  if (mat.userData.oceanPatched) return mat;
  mat.userData.oceanPatched = true;
  const sway = fx.sway || 0;
  const swim = fx.swim || 0;
  const swimY = fx.swimAxis === 'y' ? 1 : 0;
  const detail = DETAIL[fx.detail] || 0;
  const head = `#define OCEAN_DETAIL ${detail}\n#define OCEAN_LITE ${LITE ? 1 : 0}\n`;
  const flags = head + `#define OCEAN_SWAY ${sway > 0 ? 1 : 0}\n#define OCEAN_SWIM ${swim > 0 ? 1 : 0}\n#define OCEAN_SWIM_Y ${swimY}\n`;
  mat.customProgramCacheKey = () => `ocean-${sway > 0}-${swim > 0}-${swimY}-${detail}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uCaustic = shared.uCaustic;
    shader.uniforms.uSway = { value: sway };
    shader.uniforms.uSwayH = { value: fx.swayH || 1 };
    shader.uniforms.uSwim = { value: swim };
    shader.uniforms.uSwimLen = { value: fx.swimLen || 1 };
    shader.uniforms.uSwimFreq = { value: fx.swimFreq || 8 };
    // 헤엄 박자·세기·몸 휨: ocean.js 가 빠르기에 맞춰 바꿈. 없으면(사건 속 생물) 시계대로 일정하게
    shader.uniforms.uBeat = fx.motion?.beat || shared.uTime;
    shader.uniforms.uEffort = fx.motion?.effort || { value: 1 };
    shader.uniforms.uBend = fx.motion?.bend || { value: 0 };
    shader.uniforms.uPhase = { value: fx.phase || 0 };
    shader.uniforms.uCausticK = { value: fx.caustic ?? 1 };
    if (detail >= 1 && detail <= 3) {
      shader.uniforms.uDetailTex = { value: oceanTexture(detail === 3 ? 'polyp' : 'rock') };
      if (detail === 1) {
        shader.uniforms.uSandTex = { value: oceanTexture('sand') };
        shader.uniforms.uRockCol = { value: fx.rock };
      }
    }
    shader.vertexShader = flags + shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime; uniform float uSway; uniform float uSwayH; uniform float uSwim; uniform float uSwimLen; uniform float uSwimFreq;
        uniform float uBeat; uniform float uEffort; uniform float uBend; uniform float uPhase;
        varying vec3 vOceanW; varying float vOceanUp;
        ${DETAIL_VERT}`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #if OCEAN_DETAIL == 1
          vGround = aGround;
        #endif
        #if OCEAN_DETAIL == 3
          vTip = max(0.0, color.g - 1.0);
        #endif
        {
          vec4 oBase = vec4(0.0, 0.0, 0.0, 1.0);
          float oId = 0.0;
          #ifdef USE_INSTANCING
            oBase = instanceMatrix * oBase;
            oId = float(gl_InstanceID);
          #endif
          oBase = modelMatrix * oBase;
          float oPh = oBase.x * 0.37 + oBase.z * 0.29 + oId * 2.39;
          #if OCEAN_SWAY
            float oH = max(position.y, 0.0) / uSwayH;
            oH *= oH;
            // 너울이 지나가면 다 같이 쓸렸다가 돌아오고, 저마다 잔떨림을 얹음
            float oSurge = sin(uTime * 0.72 + oBase.x * 0.07 + oBase.z * 0.05);
            float oGust = 0.65 + 0.35 * sin(uTime * 0.19 + oBase.x * 0.03);
            transformed.x += uSway * oH * oGust * (oSurge * 0.95 + sin(uTime * 1.7 + oPh) * 0.3);
            transformed.z += uSway * oH * oGust * (cos(uTime * 0.55 + oBase.x * 0.05) * 0.45 + cos(uTime * 1.35 + oPh * 1.7) * 0.28);
          #endif
          #if OCEAN_SWIM
            // 물결이 머리에서 꼬리로 흘러가며 커짐. 머리도 반대로 살짝 흔들림
            float oT = clamp(position.z / uSwimLen + 0.5, 0.0, 1.05);
            float oAmp = 0.07 - 0.32 * oT + 0.95 * oT * oT;
            float oWave = sin(uBeat * uSwimFreq * (1.0 + 0.16 * sin(oId * 4.7)) - oT * 4.8 + oId * 1.7 + uPhase) * uSwim * oAmp * uEffort;
            // 도는 쪽으로 몸이 휨
            transformed.x -= 0.5 * uBend * position.z * position.z / uSwimLen;
            #if OCEAN_SWIM_Y
              transformed.y += oWave;
            #else
              transformed.x += oWave;
            #endif
          #endif
        }`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 oW = vec4(transformed, 1.0);
          vec3 oN = objectNormal;
          #ifdef USE_INSTANCING
            oW = instanceMatrix * oW;
            oN = mat3(instanceMatrix) * oN;
          #endif
          oW = modelMatrix * oW;
          vOceanW = oW.xyz;
          vOceanUp = normalize(mat3(modelMatrix) * oN).y;
        }`
      );
    shader.fragmentShader = head + shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime; uniform float uCaustic; uniform float uCausticK;
        varying vec3 vOceanW; varying float vOceanUp;
        ${DETAIL_FRAG}
        float oceanCaustic(vec2 p) {
          float v = 0.0;
          for (int i = 0; i < 3; i++) {
            p += vec2(sin(p.y * 1.1 + uTime * 0.9), cos(p.x * 1.2 - uTime * 0.75)) * 0.8;
            p = mat2(0.8, 0.6, -0.6, 0.8) * p;
            v += 1.0 - abs(sin(p.x) * cos(p.y * 0.9));
          }
          return pow(v / 3.0, 5.0);
        }`
      )
      .replace('#include <color_fragment>', `#include <color_fragment>
${DETAIL_COLOR}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${DETAIL_NORMAL}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float oC = oceanCaustic(vOceanW.xz * 1.15) * uCaustic * uCausticK
          * smoothstep(-0.35, 0.75, vOceanUp) * exp(vOceanW.y / 16.0);
        totalEmissiveRadiance += (diffuseColor.rgb * 0.9 + vec3(0.22, 0.28, 0.28)) * oC;
        #if OCEAN_DETAIL == 4
        {
          // 물속에 퍼진 빛이 몸 가장자리를 감쌈
          float oRim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
          totalEmissiveRadiance += (vec3(0.1, 0.24, 0.28) + diffuseColor.rgb * 0.3) * oRim * (0.35 + 0.65 * smoothstep(-0.6, 0.6, vOceanUp)) * uCaustic;
        }
        #endif`
      );
  };
  return mat;
}

// ---------- 모양 도우미 ----------
function bake(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  tmpMatrix.compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
  g.applyMatrix4(tmpMatrix);
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

// 색칠: color 는 고정색, belly 가 있으면 아래쪽(법선 기준)으로 갈수록 그 색
export function paint(geo, color, opts = {}) {
  const g = bake(geo, opts);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  const top = new THREE.Color(color);
  const low = opts.belly ? new THREE.Color(opts.belly) : top;
  for (let i = 0; i < n; i++) {
    const k = opts.belly ? THREE.MathUtils.smoothstep(g.attributes.normal.getY(i), -0.5, 0.15) : 1;
    tmpColor.lerpColors(low, top, k).toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

// 위치별 색칠: fn(x, y, z, ny) → 색 문자열/Color (꼭짓점 위치는 변환 후 좌표)
export function paintBy(geo, fn, opts = {}) {
  const g = bake(geo, opts);
  const p = g.attributes.position;
  const nrm = g.attributes.normal;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    tmpColor.set(fn(p.getX(i), p.getY(i), p.getZ(i), nrm.getY(i))).toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export function mergeParts(parts) {
  const geo = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return geo;
}

function mesh(parts, matOpts = {}, fx = null) {
  const m = new THREE.Mesh(
    mergeParts(parts),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.02, side: THREE.DoubleSide, ...matOpts })
  );
  if (fx) m.userData.fx = fx;
  return m;
}

export const ball = (w = 18, h = 12) => new THREE.SphereGeometry(1, w, h);

// 납작한 지느러미: points 는 [a, b] 윤곽. 기본은 XZ 평면(a→x, b→z)
export function finGeo(points, thickness = 0.02) {
  const shape = new THREE.Shape();
  points.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}
// 세로 지느러미: [a, b] → y = a, z = b
const VERTICAL = [0, 0, Math.PI / 2];

function eyes(x, y, z, r, iris = '#0b1020') {
  return [-1, 1].flatMap((s) => [
    paint(ball(10, 8), '#f8fafc', { pos: [s * x, y, z], scale: [r, r, r] }),
    paint(ball(8, 6), iris, { pos: [s * (x + r * 0.45), y, z - r * 0.3], scale: [r * 0.68, r * 0.68, r * 0.68] })
  ]);
}

function tube(points, radius, segments = 16, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, segments, radius, radial);
}

// ---------- 물고기 몸통 ----------
// colorAt(u, v, t): u 좌우(-1~1), v 위아래(-1~1), t 앞(-1)~뒤(1)
function fishGeo({
  len = 1,
  height = 0.32,
  width = 0.12,
  taper = 0.78,
  hump = 0,
  snout = 0,
  colorAt,
  finColor,
  tailColor,
  tail = null,
  tailH = 0.3,
  dorsal = 0.16,
  dorsalPts = null,
  pectoral = 0.12,
  eye = 0.13,
  iris = '#0b1020'
}) {
  const half = len / 2;
  const body = ball(24, 16);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    const z = p.getZ(i);
    if (z > 0) {
      x *= 1 - z * taper;
      y *= 1 - z * taper * 0.92;
    } else if (snout) {
      y *= 1 - -z * snout * 0.5;
      x *= 1 - -z * snout * 0.4;
    }
    if (hump && z < -0.1 && y > 0) y += hump * Math.exp(-(((z + 0.6) / 0.28) ** 2)) * y;
    p.setXYZ(i, x * width, y * height, z * half);
  }
  body.computeVertexNormals();
  const parts = [
    paintBy(body, (x, y, z) => colorAt(x / width, y / height, z / half))
  ];
  const fc = finColor || colorAt(0, 1, 0);
  const tc = tailColor || fc;
  const z0 = half * 0.78;
  const tailPts = tail || [
    [0, z0 - 0.02 * len],
    [tailH, z0 + tailH * 0.95],
    [tailH * 0.3, z0 + tailH * 0.62],
    [-tailH * 0.3, z0 + tailH * 0.62],
    [-tailH, z0 + tailH * 0.95]
  ];
  parts.push(paint(finGeo(tailPts), tc, { rot: VERTICAL }));
  if (dorsal) {
    const d = dorsalPts || [[0, -half * 0.5], [dorsal, -half * 0.15], [dorsal * 0.75, half * 0.45], [0, half * 0.6]];
    parts.push(paint(finGeo(d), fc, { rot: VERTICAL, pos: [0, height * 0.82, 0] }));
    parts.push(
      paint(finGeo([[0, -half * 0.05], [-dorsal * 0.6, half * 0.2], [-dorsal * 0.45, half * 0.5], [0, half * 0.55]]), fc, {
        rot: VERTICAL,
        pos: [0, -height * 0.8, 0]
      })
    );
  }
  if (pectoral) {
    for (const s of [-1, 1]) {
      parts.push(
        paint(finGeo([[0, 0], [s * pectoral, pectoral * 0.7], [s * pectoral * 0.8, pectoral * 1.3], [0, pectoral * 0.8]]), fc, {
          pos: [s * width * 0.85, -height * 0.25, -half * 0.35]
        })
      );
    }
  }
  if (eye) parts.push(...eyes(width * 0.62, height * 0.22, -half * 0.62, height * eye, iris));
  return mergeParts(parts);
}

const fishMat = (opts = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide, ...opts });

// ---------- Blender 로 만든 실사풍 GLB (tools/ocean-creatures/build_fish.py · build_creatures.py) ----------
const RIGGED = [
  'turtle', 'manta', 'stingray', 'eagleray', 'batray', 'giantclam', 'octopus', 'moonjelly', 'dolphin', 'seahorse', 'sealion',
  'otter', 'urchin', 'humpback', 'moray', 'gardeneel', 'cuttlefish', 'squid', 'nudibranch', 'crab', 'lobster', 'seacucumber',
  'abalone', 'seasquirt', 'marineiguana', 'penguin'
];
const RIGGED_SET = new Set(RIGGED);
// 미리 받아 두고, 받아졌으면 그 모델을, 아직이면 절차적 모델을 씁니다.
const GLB_CREATURES = [
  'bluetang', 'emperorangel', 'butterfly', 'reefshark', 'whaleshark', 'stripedbeak',
  'clownfish', 'parrotfish', 'napoleon', 'moorishidol', 'triggerfish', 'grouper', 'seabass', 'barracuda', 'trevally',
  'rockfish', 'filefish', 'sheephead', 'garibaldi', 'kobudai', 'leopardshark', 'hammerhead',
  'damsel', 'anthias', 'mackerel', 'sardine', 'lionfish', 'boxfish', 'puffer', 'sunfish',
  // 물고기가 아닌 생물 (tools/ocean-creatures/build_creatures.py): 움직이는 부위가 이름 붙은 노드로 나뉘어 있음
  ...RIGGED
];
const GLB_VERSION = 5;
const glbParts = {};
const glbNodes = {};
let glbPromise = null;
let glbDone = false;

export function loadCreatureModels() {
  if (glbPromise) return glbPromise;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader(); // 물고기 GLB 는 Draco 로 압축돼 있음
  draco.setDecoderPath('https://unpkg.com/three@0.170.0/examples/jsm/libs/draco/gltf/');
  loader.setDRACOLoader(draco);
  glbPromise = Promise.all(
    GLB_CREATURES.map((id) =>
      loader
        .loadAsync(new URL(`./assets/models/ocean/${id}.glb?v=${GLB_VERSION}`, import.meta.url).href)
        .then((gltf) => {
          gltf.scene.updateMatrixWorld(true);
          const parts = [];
          const nodes = {};
          const local = new THREE.Matrix4();
          gltf.scene.traverse((o) => {
            if (!o.isMesh) return;
            parts.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: o.material });
            if (!RIGGED_SET.has(id)) return;
            // 맨 위 노드(Blender 오브젝트) 기준으로 묶음: 노드 원점이 관절
            let top = o;
            while (top.parent && top.parent !== gltf.scene) top = top.parent;
            const n = nodes[top.name] || (nodes[top.name] = { position: top.getWorldPosition(new THREE.Vector3()), parts: [] });
            local.copy(top.matrixWorld).invert().multiply(o.matrixWorld);
            n.parts.push({ geometry: o.geometry.clone().applyMatrix4(local), material: o.material });
          });
          glbParts[id] = parts;
          if (RIGGED_SET.has(id)) glbNodes[id] = nodes;
        })
        .catch((err) => console.warn('[ocean] GLB 생물 모델을 못 불러왔어요:', id, err))
    )
  ).then(() => {
    glbDone = true;
  });
  return glbPromise;
}
export const creatureModelsReady = () => glbDone;

// 생물마다 따로 지울 수 있게 복제본을 줌 (disposeObject 가 지오메트리·재질·질감을 지움)
function glbCopy(id) {
  const parts = glbParts[id];
  if (!parts) return null;
  return parts.map(({ geometry, material }) => {
    const m = material.clone();
    if (m.map) m.map = m.map.clone();
    return { geometry: geometry.clone(), material: m };
  });
}

// 부위별 노드가 살아 있는 복제본: { group, parts: { 노드이름: Group } } (노드 원점이 관절)
function glbRig(id, fx = null) {
  const nodes = glbNodes[id];
  if (!nodes) return null;
  const group = new THREE.Group();
  const parts = {};
  for (const [name, n] of Object.entries(nodes)) {
    const g = new THREE.Group();
    g.name = name;
    g.position.copy(n.position);
    for (const { geometry, material } of n.parts) {
      const m = material.clone();
      if (m.map) m.map = m.map.clone();
      const mesh = new THREE.Mesh(geometry.clone(), m);
      if (fx) mesh.userData.fx = fx;
      g.add(mesh);
    }
    group.add(g);
    parts[name] = g;
  }
  return { group, parts };
}

function setFx(obj, fx) {
  obj.traverse((o) => {
    if (o.isMesh) o.userData.fx = fx;
  });
}

function meshMaterials(obj, skip = /iris|pupil/) {
  const out = [];
  obj.traverse((o) => {
    if (o.isMesh && !skip.test(o.material.name)) out.push(o.material);
  });
  return out;
}

// 가오리 날갯짓: 메시 꼭짓점을 원래 자리에서 fn(x, z, t) 만큼 위아래로
function wingFlap(obj, fn) {
  const list = [];
  obj.traverse((o) => {
    if (o.isMesh) list.push([o.geometry, o.geometry.attributes.position, o.geometry.attributes.position.array.slice()]);
  });
  return (t) => {
    for (const [geo, pos, rest] of list) {
      const a = pos.array;
      for (let i = 0; i < pos.count; i++) a[i * 3 + 1] = rest[i * 3 + 1] + fn(rest[i * 3], rest[i * 3 + 2], t);
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }
  };
}

function glbMeshGroup(parts, fx) {
  const group = new THREE.Group();
  for (const { geometry, material } of parts) {
    const m = new THREE.Mesh(geometry, material);
    m.userData.fx = fx;
    group.add(m);
  }
  return group;
}

// GLB 가 있으면 GLB 부품 묶음, 없으면 절차적 메시 하나
function singleOrGlb(id, geo, fx, matOpts) {
  const parts = glbCopy(id);
  return parts ? glbMeshGroup(parts, fx) : single(geo, fx, matOpts);
}

function glbSingle(id, fx, scale = 1) {
  const parts = glbCopy(id);
  if (!parts) return null;
  const group = new THREE.Group();
  for (const { geometry, material } of parts) {
    const m = new THREE.Mesh(geometry, material);
    m.userData.fx = fx;
    group.add(m);
  }
  group.scale.setScalar(scale);
  return { group, animate() {} };
}

// 무리: 여러 마리가 무리 중심 주위에서 함께 움직임 (geo 는 지오메트리 하나 또는 [{geometry, material}] GLB 부품)
function buildSchool(geo, count, { spread = [2.5, 1.2, 2.5], len = 0.3, freq = 9, amp = 0.05, scale = [0.8, 1.25], mat = fishMat(), swirl = 0.35 } = {}) {
  const list = Array.isArray(geo) ? geo : [{ geometry: geo, material: mat }];
  const ims = list.map((p) => {
    const im = new THREE.InstancedMesh(p.geometry, p.material, count);
    im.frustumCulled = false;
    im.userData.fx = { swim: amp, swimLen: len, swimFreq: freq };
    return im;
  });
  const seeds = Array.from({ length: count }, () => {
    const u = Math.random() * Math.PI * 2;
    const v = Math.acos(2 * Math.random() - 1);
    const r = Math.cbrt(Math.random());
    return {
      x: Math.sin(v) * Math.cos(u) * r * spread[0],
      y: Math.cos(v) * r * spread[1],
      z: Math.sin(v) * Math.sin(u) * r * spread[2],
      a: Math.random() * Math.PI * 2,
      s: THREE.MathUtils.lerp(scale[0], scale[1], Math.random()),
      // 놀라서 비켜난 거리와 도망치는 방향
      ox: 0,
      oy: 0,
      oz: 0,
      w: 0,
      yaw: 0,
      calm: 0.7 + Math.random() * 0.7
    };
  });
  const d = new THREE.Object3D();
  const group = new THREE.Group();
  group.add(...ims);
  // 피할 것들: ocean-behavior.js 가 매 프레임 채움. threats 는 [x, y, z, 거리]가 이어진 배열(무리 기준 좌표)
  const school = { threats: [], reach: Math.max(...spread) + 2, minY: -Infinity, maxY: Infinity, speed: 0.4, curve: 0, fear: 0 };
  let last = null;
  // 가까운 위협에서 멀어지는 쪽으로 밀려났다가, 위협이 사라지면 천천히 제자리로
  function dodge(f, dt) {
    const th = school.threats;
    const p = d.position;
    let px = 0;
    let py = 0;
    let pz = 0;
    for (let k = 0; k < th.length; k += 4) {
      const dx = p.x + f.ox - th[k];
      const dy = p.y + f.oy - th[k + 1];
      const dz = p.z + f.oz - th[k + 2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-3;
      const push = 1 - dist / th[k + 3];
      if (push <= 0) continue;
      px += (dx / dist) * push;
      py += (dy / dist) * push * 0.6;
      pz += (dz / dist) * push;
    }
    const scared = px || py || pz;
    if (!scared && !f.ox && !f.oy && !f.oz) {
      if (f.w > 0) f.w = Math.max(0, f.w - dt);
      return;
    }
    if (scared) {
      const v = 9 * dt;
      f.ox += px * v;
      f.oy += py * v;
      f.oz += pz * v;
      const goal = Math.atan2(-px, -pz);
      f.yaw = f.w < 0.05 ? goal : f.yaw + Math.atan2(Math.sin(goal - f.yaw), Math.cos(goal - f.yaw)) * Math.min(1, dt * 8);
      f.w = Math.min(1, f.w + dt * 7);
    } else {
      const k = Math.exp(-0.9 * f.calm * dt);
      f.ox *= k;
      f.oy *= k;
      f.oz *= k;
      if (Math.abs(f.ox) + Math.abs(f.oy) + Math.abs(f.oz) < 0.02) f.ox = f.oy = f.oz = 0;
      f.w = Math.max(0, f.w - dt * 0.9);
    }
    p.x += f.ox;
    p.y = Math.min(school.maxY, Math.max(school.minY, p.y + f.oy));
    p.z += f.oz;
  }
  return {
    group,
    school,
    animate(t) {
      const dt = last === null ? 0 : Math.min(0.05, Math.max(0, t - last));
      last = t;
      // 무리 모양이 천천히 길어졌다 뭉쳤다 하고, 방향을 틀면 줄이 활처럼 휨
      const long = 1 + 0.16 * Math.sin(t * 0.23);
      const wide = 1 - 0.13 * Math.sin(t * 0.23) + 0.08 * Math.sin(t * 0.41);
      const speed = Math.max(0.3, school.speed);
      let fear = 0;
      for (let i = 0; i < count; i++) {
        const f = seeds[i];
        const w1 = t * swirl + f.a;
        const w2 = t * swirl * 0.8 + f.a;
        const w3 = t * 0.7 + f.a * 3;
        const fz = f.z * long;
        d.position.set(f.x * wide + Math.sin(w1) * 0.5 - 0.5 * school.curve * fz * fz, f.y * wide + Math.sin(w3) * 0.25, fz + Math.cos(w2) * 0.5);
        dodge(f, dt);
        fear = Math.max(fear, f.w);
        // 저마다 실제로 움직이는 쪽을 봄
        const vx = Math.cos(w1) * 0.5 * swirl - school.curve * fz * speed;
        const vz = -speed - Math.sin(w2) * 0.4 * swirl;
        const yaw = THREE.MathUtils.clamp(Math.atan2(-vx, -vz) * 0.6, -0.45, 0.45); // 무리답게 거의 같은 쪽을 봄
        d.rotation.set(THREE.MathUtils.clamp((Math.cos(w3) * 0.175) / speed, -0.3, 0.3), f.w > 0 ? yaw + Math.atan2(Math.sin(f.yaw - yaw), Math.cos(f.yaw - yaw)) * f.w : yaw, 0);
        d.scale.setScalar(f.s);
        d.updateMatrix();
        for (const im of ims) im.setMatrixAt(i, d.matrix);
      }
      school.fear = fear;
      for (const im of ims) im.instanceMatrix.needsUpdate = true;
    }
  };
}

function single(geo, fx, matOpts) {
  const m = new THREE.Mesh(geo, fishMat(matOpts));
  m.userData.fx = fx;
  return m;
}

// ---------- 말미잘 (흰동가리 집 / 장식) ----------
export function anemoneGeo(color = '#f3a6c8', tip = '#fde7f1', radius = 0.6, count = 70) {
  const parts = [paint(new THREE.CylinderGeometry(radius * 0.55, radius * 0.7, 0.3, 16), '#9b5b74', { pos: [0, 0.12, 0] })];
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt((i + 0.5) / count) * radius;
    const len = 0.32 + Math.random() * 0.22;
    const lean = 0.25 + (r / radius) * 0.9;
    const g = new THREE.CapsuleGeometry(0.03, len, 2, 5);
    const p = g.attributes.position;
    const cA = new THREE.Color(color);
    const cB = new THREE.Color(tip);
    const colors = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) tmpColor.lerpColors(cA, cB, THREE.MathUtils.smoothstep(p.getY(k), 0, len / 2 + 0.03)).toArray(colors, k * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.translate(0, len / 2, 0);
    g.rotateX(lean * 0.8);
    g.rotateY(-a);
    g.translate(Math.cos(a) * r, 0.25, Math.sin(a) * r);
    parts.push(bake(g));
  }
  return mergeParts(parts);
}

// ---------- 열대 산호초 ----------
function buildClownfish() {
  const group = new THREE.Group();
  const home = new THREE.Mesh(anemoneGeo('#e9a3c9', '#fff0f7', 0.7, 90), fishMat({ roughness: 0.7 }));
  home.userData.fx = { sway: 0.12, swayH: 0.6 };
  group.add(home);
  const geo = fishGeo({
    len: 0.2,
    height: 0.075,
    width: 0.035,
    taper: 0.6,
    tailH: 0.05,
    dorsal: 0.035,
    pectoral: 0.03,
    eye: 0.2,
    finColor: '#f97316',
    colorAt: (u, v, t) => {
      const bands = [-0.45, 0.05, 0.62];
      for (const b of bands) {
        const d = Math.abs(t - b);
        if (d < 0.1) return '#fffaf0';
        if (d < 0.14) return '#111827';
      }
      return '#fb7a1c';
    }
  });
  const fish = [];
  const mat = fishMat();
  for (let i = 0; i < 3; i++) {
    const fx = { swim: 0.018, swimLen: 0.2, swimFreq: 14 };
    const parts = glbCopy('clownfish');
    const m = parts ? glbMeshGroup(parts, fx) : new THREE.Mesh(i === 0 ? geo : geo.clone(), mat);
    m.userData.fx = fx;
    m.scale.setScalar(i === 0 ? 1.25 : 0.85);
    group.add(m);
    fish.push([m, i * 2.1]);
  }
  return {
    group,
    shy: 0, // 1 이면 말미잘 촉수 속으로 쏙
    animate(t) {
      const r = 0.55 - this.shy * 0.4;
      for (const [m, ph] of fish) {
        const a = t * 0.5 + ph;
        m.position.set(Math.cos(a) * r, 0.55 - this.shy * 0.13 + Math.sin(t * 0.9 + ph) * 0.15 * (1 - this.shy * 0.8), Math.sin(a) * r);
        m.rotation.y = -a;
      }
    }
  };
}

function buildBlueTang() {
  const g = glbCopy('bluetang');
  if (g) return buildSchool(g, 14, { spread: [1.6, 0.9, 1.6], len: 0.3, freq: 11, amp: 0.025 });
  const geo = fishGeo({
    len: 0.3,
    height: 0.13,
    width: 0.035,
    taper: 0.7,
    tailH: 0.07,
    dorsal: 0.04,
    pectoral: 0.04,
    eye: 0.14,
    finColor: '#1d4ed8',
    tailColor: '#facc15',
    colorAt: (u, v, t) => {
      const stripe = Math.abs(v - 0.35 + t * 0.25) < 0.12 && t > -0.55 && t < 0.55;
      return stripe ? '#0b1530' : v > 0.6 ? '#1e3a8a' : '#2563eb';
    }
  });
  return buildSchool(geo, 14, { spread: [1.6, 0.9, 1.6], len: 0.3, freq: 11, amp: 0.025 });
}

function buildButterfly() {
  const g = glbCopy('butterfly');
  if (g) return buildSchool(g, 6, { spread: [1.2, 0.5, 1.2], len: 0.2, freq: 10, amp: 0.02, swirl: 0.5 });
  const geo = fishGeo({
    len: 0.2,
    height: 0.15,
    width: 0.025,
    taper: 0.65,
    tailH: 0.045,
    dorsal: 0.05,
    pectoral: 0.03,
    eye: 0.08,
    finColor: '#facc15',
    colorAt: (u, v, t) => {
      if (Math.abs(t + 0.5) < 0.09) return '#111827';
      if (Math.abs(t + 0.36) < 0.05) return '#f8fafc';
      if (t > 0.25 && v > 0.1 && v < 0.5 && t < 0.45) return '#111827';
      return v < -0.4 ? '#fde68a' : '#facc15';
    }
  });
  return buildSchool(geo, 6, { spread: [1.2, 0.5, 1.2], len: 0.2, freq: 10, amp: 0.02, swirl: 0.5 });
}

function buildParrotfish() {
  const geo = fishGeo({
    len: 0.65,
    height: 0.2,
    width: 0.09,
    taper: 0.72,
    tailH: 0.12,
    dorsal: 0.06,
    pectoral: 0.07,
    eye: 0.12,
    finColor: '#f472b6',
    colorAt: (u, v, t) => {
      if (t < -0.78) return '#e2e8f0';
      const scale = Math.sin(t * 40) * Math.sin(v * 12) > 0.55;
      return scale ? '#f9a8d4' : v > 0.3 ? '#0f9488' : '#2dd4bf';
    }
  });
  return buildSchool(glbCopy('parrotfish') || geo, 3, { spread: [1.4, 0.4, 1.4], len: 0.65, freq: 6, amp: 0.05, swirl: 0.25 });
}

function buildReefShark() {
  const g = glbSingle('reefshark', { swim: 0.16, swimLen: 1.6, swimFreq: 3.2 });
  if (g) return g;
  const geo = fishGeo({
    len: 1.6,
    height: 0.24,
    width: 0.2,
    taper: 0.82,
    snout: 0.7,
    dorsal: 0.3,
    dorsalPts: [[0, -0.25], [0.3, 0.02], [0.06, 0.12], [0, 0.18]],
    tail: [[0, 0.6], [0.42, 1.0], [0.34, 1.04], [0.02, 0.8], [-0.2, 0.9], [-0.14, 0.76]],
    pectoral: 0.3,
    eye: 0.1,
    finColor: '#6b7684',
    colorAt: (u, v) => (v < -0.15 ? '#e9edf1' : '#7b8794'),
    iris: '#0f172a'
  });
  // 흰 지느러미 끝
  const tips = mergeParts([
    paint(ball(8, 6), '#f8fafc', { pos: [0, 0.48, 0], scale: [0.025, 0.05, 0.05] }),
    paint(ball(8, 6), '#f8fafc', { pos: [0, 0.4, 1.02], scale: [0.025, 0.05, 0.05] })
  ]);
  const group = new THREE.Group();
  const body = single(geo, { swim: 0.16, swimLen: 1.6, swimFreq: 3.2 }, { side: THREE.DoubleSide });
  const tipMesh = single(tips, { swim: 0.16, swimLen: 1.6, swimFreq: 3.2 });
  group.add(body, tipMesh);
  return { group, animate() {} };
}

function buildTurtle() {
  const rig = glbRig('turtle');
  if (rig) {
    const { group, parts: p } = rig;
    group.scale.setScalar(0.85);
    const flips = [[p.flipFR, p.flipBR, 1], [p.flipFL, p.flipBL, -1]];
    return {
      group,
      animate(t) {
        for (const [front, back, s] of flips) {
          front.rotation.z = s * Math.sin(t * 1.5) * 0.6;
          front.rotation.y = s * Math.cos(t * 1.5) * 0.22;
          back.rotation.y = s * Math.sin(t * 1.5 + 1) * 0.2;
        }
      }
    };
  }
  const group = new THREE.Group();
  const shell = [paint(ball(22, 14), '#6b8a3a', { scale: [0.82, 0.36, 1.02], belly: '#efe3b0' })];
  for (const [x, z, r] of [[0, -0.55, 0.22], [0, 0, 0.27], [0, 0.55, 0.22], [0.42, -0.3, 0.2], [-0.42, -0.3, 0.2], [0.42, 0.3, 0.2], [-0.42, 0.3, 0.2]]) {
    const y = 0.36 * Math.sqrt(Math.max(0, 1 - (x / 0.82) ** 2 - (z / 1.02) ** 2));
    shell.push(paint(new THREE.CylinderGeometry(r * 0.8, r, 0.05, 6), '#4a6326', { pos: [x, y, z], rot: [z * 0.35, 0, -x * 0.55] }));
  }
  shell.push(paint(ball(14, 10), '#8fa25a', { pos: [0, 0.06, -1.22], scale: [0.24, 0.22, 0.32], belly: '#efe3b0' }));
  shell.push(...eyes(0.17, 0.12, -1.36, 0.055));
  group.add(mesh(shell));
  const flippers = [];
  for (const s of [-1, 1]) {
    const front = mesh([paint(finGeo([[0, -0.18], [s * 0.7, -0.1], [s * 1.35, 0.5], [s * 0.75, 0.32], [0, 0.22]], 0.06), '#8fa25a')]);
    front.position.set(s * 0.6, 0, -0.6);
    const back = mesh([paint(finGeo([[0, -0.12], [s * 0.45, 0.2], [s * 0.4, 0.5], [0, 0.18]], 0.05), '#8fa25a')]);
    back.position.set(s * 0.45, 0, 0.8);
    group.add(front, back);
    flippers.push([front, back, s]);
  }
  group.scale.setScalar(0.85);
  return {
    group,
    animate(t) {
      for (const [front, back, s] of flippers) {
        front.rotation.z = s * Math.sin(t * 1.5) * 0.6;
        front.rotation.y = s * Math.cos(t * 1.5) * 0.22;
        back.rotation.y = s * Math.sin(t * 1.5 + 1) * 0.2;
      }
    }
  };
}

function buildManta() {
  const rig = glbRig('manta');
  if (rig) return { group: rig.group, animate: wingFlap(rig.group, (x, z, t) => Math.sin(t * 1.3 - z * 0.9) * 0.26 * x * x) };
  const group = new THREE.Group();
  const flat = new THREE.PlaneGeometry(4.8, 2.6, 36, 18).rotateX(-Math.PI / 2);
  const shape = flat.attributes.position;
  for (let i = 0; i < shape.count; i++) {
    const u = shape.getX(i) / 2.4;
    const v = shape.getZ(i) / 1.3;
    // 앞쪽은 넓고 뒤쪽이 좁은 날개 모양
    const w = Math.pow(Math.max(0, 1 - Math.abs(v + 0.25 * (1 - Math.abs(u)))), 0.9) * (1 - Math.max(0, v) * 0.35);
    shape.setX(i, u * w * 2.4);
    shape.setZ(i, v * 1.3 + u * u * 0.55); // 날개 끝이 뒤로 젖혀짐
    shape.setY(i, 0.32 * Math.pow(Math.max(0, 1 - Math.abs(u)), 1.8) * w);
  }
  flat.computeVertexNormals();
  const rest = shape.array.slice();
  const top = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }));
  const belly = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.6, side: THREE.BackSide }));
  group.add(top, belly);
  const extras = [paint(tube([[0, 0.05, 1.1], [0, 0.03, 2.2], [0, 0, 3.2]], 0.03), '#1e293b')];
  for (const s of [-1, 1]) {
    extras.push(paint(finGeo([[0, 0], [s * 0.16, -0.38], [s * 0.05, -0.42], [-s * 0.04, -0.05]], 0.04), '#1e293b', { pos: [s * 0.42, 0.06, -1.15] }));
    extras.push(paint(ball(8, 6), '#0b1020', { pos: [s * 0.5, 0.08, -1.0], scale: [0.05, 0.05, 0.05] }));
  }
  group.add(mesh(extras));
  return {
    group,
    animate(t) {
      for (let i = 0; i < shape.count; i++) {
        const x = rest[i * 3];
        const z = rest[i * 3 + 2];
        shape.setY(i, rest[i * 3 + 1] + Math.sin(t * 1.3 - z * 0.9) * 0.26 * x * x);
      }
      shape.needsUpdate = true;
      flat.computeVertexNormals();
    }
  };
}

function buildGiantClam() {
  const rig = glbRig('giantclam');
  if (rig) {
    const { group, parts: p } = rig;
    group.scale.setScalar(1.1);
    return {
      group,
      animate(t) {
        const open = 0.22 + Math.sin(t * 0.35) * 0.06;
        p.shellR.rotation.z = -open;
        p.shellL.rotation.z = open;
        p.mantle.scale.set(1 + Math.sin(t * 0.35) * 0.08, 1 + Math.sin(t * 0.35) * 0.25, 1);
      }
    };
  }
  const group = new THREE.Group();
  const halves = [];
  for (const s of [-1, 1]) {
    const g = new THREE.SphereGeometry(1, 32, 12, 0, Math.PI, 0, Math.PI);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const ang = Math.atan2(y, z);
      const ridge = 1 + Math.abs(Math.sin(ang * 6)) * 0.1;
      p.setXYZ(i, x * 0.32 * ridge, Math.abs(y) * 0.55 * ridge, z * 0.62 * ridge);
    }
    g.computeVertexNormals();
    const half = mesh([paintBy(g, (x, y) => (y > 0.45 ? '#f5f0e1' : '#cbbf9f'))], { roughness: 0.8 });
    half.scale.x = s;
    half.position.x = s * 0.02;
    group.add(half);
    halves.push([half, s]);
  }
  const mantle = mesh([
    paintBy(ball(28, 10), (x, y, z) => (Math.sin(x * 40) * Math.sin(z * 30) > 0.6 ? '#7dd3fc' : (Math.sin(z * 9) > 0 ? '#0e7490' : '#155e75')), {
      pos: [0, 0.5, 0],
      scale: [0.3, 0.07, 0.6]
    })
  ], { roughness: 0.3, emissive: 0x0b4f63, emissiveIntensity: 0.25 });
  group.add(mantle);
  group.scale.setScalar(1.1);
  return {
    group,
    animate(t) {
      const open = 0.32 + Math.sin(t * 0.35) * 0.05;
      for (const [half, s] of halves) half.rotation.z = -s * open;
      mantle.scale.y = 1 + Math.sin(t * 0.35) * 0.2;
    }
  };
}

// ---------- 제주 ----------
function buildDamsel() {
  const geo = fishGeo({
    len: 0.15,
    height: 0.065,
    width: 0.022,
    taper: 0.65,
    tailH: 0.04,
    dorsal: 0.022,
    pectoral: 0.02,
    eye: 0.18,
    finColor: '#334155',
    colorAt: (u, v, t) => (t > 0.55 ? '#cbd5e1' : v > 0.2 ? '#334155' : '#64748b')
  });
  return buildSchool(glbCopy('damsel') || geo, 140, { spread: [4, 2, 4], len: 0.15, freq: 14, amp: 0.015, scale: [0.85, 1.2], swirl: 0.3 });
}

function buildKobudai() {
  const geo = fishGeo({
    len: 0.95,
    height: 0.3,
    width: 0.13,
    taper: 0.72,
    hump: 0.55,
    tailH: 0.16,
    dorsal: 0.08,
    pectoral: 0.1,
    eye: 0.08,
    finColor: '#be6b6b',
    colorAt: (u, v, t) => (t < -0.7 && v < -0.1 ? '#f1f5f9' : v > 0.35 ? '#b45f6a' : '#d98a8a')
  });
  const group = new THREE.Group();
  group.add(singleOrGlb('kobudai', geo, { swim: 0.05, swimLen: 0.95, swimFreq: 4 }));
  return { group, animate() {} };
}

function buildOctopus() {
  const rig = glbRig('octopus');
  if (rig) {
    const { group, parts: p } = rig;
    const mats = meshMaterials(group);
    const arms = Array.from({ length: 8 }, (_, i) => [p['arm' + i], (i / 8) * Math.PI * 2 + 0.2]);
    const sand = new THREE.Color('#b8ab90');
    const white = new THREE.Color('#ffffff');
    return {
      group,
      animate(t) {
        // 바위 색으로 몸 색을 바꿨다가 돌아옴
        const k = THREE.MathUtils.smoothstep(Math.sin(t * 0.35), 0.2, 0.9) * 0.8;
        for (const m of mats) m.color.lerpColors(white, sand, k);
        p.body.scale.setScalar(1 + Math.sin(t * 1.4) * 0.04);
        for (const [arm, a] of arms) {
          arm.rotation.y = Math.sin(t * 0.8 + a * 2) * 0.1;
          arm.rotation.x = Math.sin(t * 1.1 + a * 3) * 0.04;
        }
      }
    };
  }
  const group = new THREE.Group();
  const body = mesh([
    paint(ball(20, 14), '#b4533a', { pos: [0, 0.38, 0.12], scale: [0.26, 0.3, 0.36], rot: [0.5, 0, 0], belly: '#d9886f' }),
    paint(ball(14, 10), '#a14a33', { pos: [0, 0.2, -0.12], scale: [0.2, 0.15, 0.18] }),
    ...eyes(0.12, 0.3, -0.18, 0.045, '#1f2937')
  ], { roughness: 0.7 });
  group.add(body);
  const arms = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const r = 0.12 + k * 0.11;
      const curl = k > 4 ? (k - 4) * 0.6 : 0;
      pts.push([Math.cos(a + curl) * r, 0.12 - Math.min(k, 2) * 0.05 + (k > 4 ? (k - 4) * 0.05 : 0), Math.sin(a + curl) * r]);
    }
    const arm = mesh([paint(tube(pts, 0.035, 20, 6), '#b4533a')], { roughness: 0.7 });
    group.add(arm);
    arms.push([arm, a]);
  }
  const mats = [body.material, ...arms.map(([m]) => m.material)];
  const sand = new THREE.Color('#a59b86');
  const white = new THREE.Color('#ffffff');
  return {
    group,
    animate(t) {
      // 바위 색으로 몸 색을 바꿨다가 돌아옴
      const k = THREE.MathUtils.smoothstep(Math.sin(t * 0.35), 0.2, 0.9) * 0.85;
      for (const m of mats) m.color.lerpColors(white, sand, k);
      body.scale.setScalar(1 + Math.sin(t * 1.4) * 0.04);
      for (const [arm, a] of arms) arm.rotation.y = Math.sin(t * 0.8 + a * 2) * 0.08;
    }
  };
}

function buildMoonJelly() {
  if (glbNodes.moonjelly) {
    const group = new THREE.Group();
    const jellies = [];
    for (let j = 0; j < 6; j++) {
      const { group: jelly, parts: p } = glbRig('moonjelly');
      jelly.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        m.transparent = true;
        m.opacity = o.parent.name === 'bell' ? 0.5 : 0.62;
        m.depthWrite = false;
        m.side = THREE.DoubleSide;
      });
      jelly.position.set(Math.cos(j * 2.4) * (0.6 + j * 0.35), Math.sin(j * 1.7) * 1.2, Math.sin(j * 2.4) * (0.6 + j * 0.35));
      jelly.rotation.y = j * 1.3;
      jelly.scale.setScalar(0.8 + (j % 3) * 0.3);
      group.add(jelly);
      jellies.push([jelly, p.bell, p.tent, j * 1.3, jelly.position.y]);
    }
    return {
      group,
      animate(t) {
        for (const [jelly, bell, tent, ph, y0] of jellies) {
          const q = Math.sin(t * 1.6 + ph);
          bell.scale.set(1 + q * 0.12, 1 - q * 0.15, 1 + q * 0.12);
          tent.scale.set(1 + q * 0.1, 1 - q * 0.06, 1 + q * 0.1);
          tent.position.y = -q * 0.02;
          jelly.position.y = y0 + Math.sin(t * 0.4 + ph) * 0.3;
        }
      }
    };
  }
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x9bd3e8,
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.42,
    roughness: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, emissive: 0xdb6fa8, emissiveIntensity: 0.3, transparent: true, opacity: 0.85, depthWrite: false });
  const jellies = [];
  for (let j = 0; j < 6; j++) {
    const jelly = new THREE.Group();
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), mat);
    jelly.add(bell);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 14), ringMat);
      ring.position.set(Math.cos(a) * 0.06, 0.12, Math.sin(a) * 0.06);
      ring.rotation.x = Math.PI / 2;
      jelly.add(ring);
    }
    const fringe = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      fringe.push(bake(tube([[0, 0, 0], [Math.sin(i) * 0.02, -0.1, 0], [0, -0.2, Math.cos(i) * 0.02]], 0.004, 6, 3), { pos: [Math.cos(a) * 0.205, 0.06, Math.sin(a) * 0.205] }));
    }
    jelly.add(new THREE.Mesh(mergeParts(fringe), mat));
    jelly.position.set(Math.cos(j * 2.4) * (0.6 + j * 0.35), Math.sin(j * 1.7) * 1.2, Math.sin(j * 2.4) * (0.6 + j * 0.35));
    jelly.scale.setScalar(0.8 + (j % 3) * 0.3);
    group.add(jelly);
    jellies.push([jelly, bell, j * 1.3, jelly.position.y]);
  }
  return {
    group,
    animate(t) {
      for (const [jelly, bell, ph, y0] of jellies) {
        const p = Math.sin(t * 1.6 + ph);
        bell.scale.set(1 + p * 0.12, 1 - p * 0.15, 1 + p * 0.12);
        jelly.position.y = y0 + Math.sin(t * 0.4 + ph) * 0.3;
      }
    }
  };
}

function streamlined(len, radius, profile, color, belly) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 24, 30).rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = p.getZ(i) + 0.5; // 0 앞 → 1 뒤
    const r = profile(k) * radius;
    p.setXYZ(i, p.getX(i) * r * 0.9, p.getY(i) * r, (k - 0.5) * len);
  }
  g.computeVertexNormals();
  return paint(g, color, { belly });
}

function buildDolphin() {
  if (glbNodes.dolphin) {
    const group = new THREE.Group();
    const pod = [];
    for (let i = 0; i < 3; i++) {
      const m = glbRig('dolphin', { swim: 0.14, swimLen: 2.4, swimFreq: 4.5, swimAxis: 'y', phase: i * 1.9 }).group;
      m.position.set((i - 1) * 1.6, i === 1 ? 0.6 : -0.3 * i, i * 1.2);
      if (i === 2) m.scale.setScalar(0.65);
      group.add(m);
      pod.push([m, i, m.position.y]);
    }
    return {
      group,
      animate(t) {
        for (const [m, i, y0] of pod) {
          m.position.y = y0 + Math.sin(t * 0.9 + i * 2) * 0.5;
          m.rotation.x = Math.cos(t * 0.9 + i * 2) * 0.12;
          m.rotation.z = Math.sin(t * 0.3 + i) * 0.12;
        }
      }
    };
  }
  const group = new THREE.Group();
  const prof = (k) => (k < 0.08 ? 0.18 + k * 4 : k < 0.15 ? 0.5 + (k - 0.08) * 7 : k < 0.45 ? 1 : Math.max(0.12, 1 - (k - 0.45) * 1.6));
  const parts = [
    streamlined(2.4, 0.3, prof, '#71808f', '#e5e9ee'),
    paint(new THREE.ConeGeometry(0.07, 0.28, 12), '#6b7a89', { pos: [0, -0.04, -1.32], rot: [-Math.PI / 2, 0, 0] }),
    paint(finGeo([[0, -0.15], [0.32, 0.12], [0.26, 0.2], [0, 0.22]], 0.04), '#5f6d7c', { rot: VERTICAL, pos: [0, 0.26, 0] }),
    paint(finGeo([[0, -0.2], [0.42, 0.18], [0.08, 0.1], [0, 0.1], [-0.08, 0.1], [-0.42, 0.18]], 0.03), '#5f6d7c', { pos: [0, 0, 1.15] }),
    ...eyes(0.17, 0.02, -0.85, 0.025)
  ];
  for (const s of [-1, 1]) {
    parts.push(paint(finGeo([[0, 0], [s * 0.3, 0.18], [s * 0.26, 0.26], [0, 0.12]], 0.025), '#5f6d7c', { pos: [s * 0.2, -0.15, -0.55], rot: [0, 0, s * -0.4] }));
  }
  const geo = mergeParts(parts);
  const mat = fishMat({ roughness: 0.3 });
  const pod = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(i === 0 ? geo : geo.clone(), mat);
    m.userData.fx = { swim: 0.14, swimLen: 2.4, swimFreq: 4.5, swimAxis: 'y' };
    m.position.set((i - 1) * 1.6, i === 1 ? 0.6 : -0.3 * i, i * 1.2);
    if (i === 2) m.scale.setScalar(0.65);
    group.add(m);
    pod.push([m, i, m.position.y]);
  }
  return {
    group,
    animate(t) {
      for (const [m, i, y0] of pod) {
        m.position.y = y0 + Math.sin(t * 0.9 + i * 2) * 0.5;
        m.rotation.x = Math.cos(t * 0.9 + i * 2) * 0.12;
        m.rotation.z = Math.sin(t * 0.3 + i) * 0.12;
      }
    }
  };
}

function buildSeahorse() {
  const group = new THREE.Group();
  const parts = [];
  // 머리(위) → 배 → 말린 꼬리(아래), 앞은 -Z
  const spine = [
    [0, 0.5, 0.02, 0.05],
    [0, 0.44, 0.06, 0.045],
    [0, 0.37, 0.05, 0.06],
    [0, 0.3, 0.02, 0.075],
    [0, 0.22, 0.0, 0.07],
    [0, 0.15, 0.02, 0.055],
    [0, 0.09, 0.05, 0.04],
    [0, 0.04, 0.08, 0.03],
    [0, 0.0, 0.07, 0.022],
    [0, -0.02, 0.03, 0.017],
    [0, 0.0, 0.0, 0.013],
    [0, 0.03, 0.02, 0.01]
  ];
  spine.forEach(([x, y, z, r], i) => parts.push(paint(ball(12, 8), i % 2 ? '#f6c344' : '#eab308', { pos: [x, y, z], scale: [r * 0.85, r, r] })));
  parts.push(paint(new THREE.CylinderGeometry(0.012, 0.02, 0.12, 8), '#eab308', { pos: [0, 0.49, -0.06], rot: [Math.PI / 2, 0, 0] }));
  parts.push(paint(new THREE.ConeGeometry(0.02, 0.06, 6), '#d39e06', { pos: [0, 0.56, 0.03] }));
  parts.push(...eyes(0.035, 0.51, -0.005, 0.014));
  const rig = glbRig('seahorse');
  const body = rig ? rig.parts.body : mesh(parts, { roughness: 0.5 });
  const fin = rig ? rig.parts.fin : mesh([paint(finGeo([[0, 0], [0.05, 0.03], [0.04, 0.08], [0, 0.07]], 0.006), '#fde68a', { rot: [0, Math.PI / 2, 0], pos: [0, 0.26, 0.07] })]);
  if (rig) parts.forEach((g) => g.dispose());
  // 잡고 있는 해초
  const grass = [];
  for (let i = 0; i < 6; i++) {
    const h = 0.6 + i * 0.12;
    grass.push(paint(new THREE.BoxGeometry(0.025, h, 0.006, 1, 6, 1), '#4d7c0f', { pos: [Math.sin(i * 2) * 0.12, h / 2 - 0.05, 0.05 + Math.cos(i * 2) * 0.1], rot: [0, i, 0] }));
  }
  const weed = mesh(grass);
  weed.userData.fx = { sway: 0.08, swayH: 0.8 };
  const horse = new THREE.Group();
  horse.add(body, fin);
  horse.scale.setScalar(1.5);
  group.add(weed, horse);
  return {
    group,
    animate(t) {
      horse.position.y = Math.sin(t * 0.8) * 0.03;
      horse.rotation.z = Math.sin(t * 0.6) * 0.06;
      if (rig) fin.rotation.y = Math.sin(t * 20) * 0.35;
      else fin.scale.x = 1 + Math.sin(t * 20) * 0.3;
    }
  };
}

// ---------- 다시마 숲 ----------
function buildGaribaldi() {
  const geo = fishGeo({
    len: 0.32,
    height: 0.14,
    width: 0.05,
    taper: 0.65,
    tailH: 0.07,
    dorsal: 0.05,
    pectoral: 0.04,
    eye: 0.14,
    finColor: '#fb6a14',
    colorAt: (u, v) => (v > 0.4 ? '#f45d0b' : '#ff7a1a')
  });
  const group = new THREE.Group();
  group.add(singleOrGlb('garibaldi', geo, { swim: 0.025, swimLen: 0.32, swimFreq: 9 }, { emissive: 0x5a1e00, emissiveIntensity: 0.3 }));
  group.scale.setScalar(1.3);
  return { group, animate() {} };
}

function buildSardine() {
  const geo = fishGeo({
    len: 0.2,
    height: 0.045,
    width: 0.025,
    taper: 0.6,
    tailH: 0.04,
    dorsal: 0.02,
    pectoral: 0.02,
    eye: 0.2,
    finColor: '#94a3b8',
    colorAt: (u, v) => (v > 0.35 ? '#1e3a5f' : v > 0.1 ? '#6b8fb3' : '#e8eef4')
  });
  return buildSchool(glbCopy('sardine') || geo, 260, {
    spread: [3.2, 1.8, 3.2],
    len: 0.2,
    freq: 16,
    amp: 0.012,
    scale: [0.9, 1.15],
    swirl: 0.8,
    mat: fishMat({ metalness: 0.6, roughness: 0.25 })
  });
}

// 바다이구아나: 다리를 몸에 붙이고 꼬리를 좌우로 흔들며 헤엄침
function buildMarineIguana() {
  const rig = glbRig('marineiguana');
  if (rig) {
    const { group, parts: p } = rig;
    setFx(p.body, { swim: 0.16, swimLen: 1.25, swimFreq: 2.6 });
    const legs = [[p.legFR, 1, 0], [p.legFL, -1, 0], [p.legBR, 1, 1], [p.legBL, -1, 1]];
    return {
      group,
      animate(t) {
        for (const [l, s, k] of legs) {
          if (!l) continue;
          l.rotation.z = s * (0.5 + Math.sin(t * 2.6 + k * 2) * 0.12); // 몸쪽으로 접음
          l.rotation.x = 0.35;
        }
      }
    };
  }
  const group = new THREE.Group();
  const prof = (k) => (k < 0.12 ? 0.4 + k * 4 : k < 0.45 ? 1 : Math.max(0.05, 1 - (k - 0.45) * 1.7));
  group.add(mesh([streamlined(1.25, 0.09, prof, '#2f2e2a', '#3b3a35'), ...eyes(0.045, 0.03, -0.55, 0.012)], { roughness: 0.8 }));
  return { group, animate() {} };
}

// 갈라파고스펭귄: 날개(지느러미발)로 물속을 날 듯이
function buildPenguin() {
  const rig = glbRig('penguin');
  if (rig) {
    const { group, parts: p } = rig;
    const flips = [[p.flipR, 1], [p.flipL, -1]];
    return {
      group,
      animate(t) {
        for (const [f, s] of flips) if (f) f.rotation.z = s * Math.sin(t * 7) * 0.7;
        group.rotation.z = Math.sin(t * 1.3) * 0.15;
      }
    };
  }
  const group = new THREE.Group();
  const prof = (k) => (k < 0.1 ? 0.3 + k * 5 : k < 0.6 ? 1 : Math.max(0.1, 1 - (k - 0.6) * 2.2));
  group.add(mesh([streamlined(0.52, 0.1, prof, '#17191c', '#eef0f2'), ...eyes(0.032, 0.025, -0.24, 0.008)], { roughness: 0.6 }));
  return { group, animate() {} };
}

function buildSeaLion() {
  const rig = glbRig('sealion');
  if (rig) {
    const { group, parts: p } = rig;
    setFx(p.body, { swim: 0.1, swimLen: 1.9, swimFreq: 3, swimAxis: 'y' });
    const flips = [[p.flipR, 1], [p.flipL, -1]];
    return {
      group,
      animate(t) {
        for (const [f, s] of flips) f.rotation.z = s * Math.sin(t * 2.4) * 0.55;
        group.rotation.z = Math.sin(t * 0.7) * 0.6; // 빙글빙글 장난
      }
    };
  }
  const group = new THREE.Group();
  const prof = (k) => (k < 0.1 ? 0.45 + k * 4 : k < 0.18 ? 0.62 + (k - 0.1) * 4.5 : k < 0.5 ? 1 : Math.max(0.2, 1 - (k - 0.5) * 1.5));
  const parts = [
    streamlined(1.9, 0.3, prof, '#5b4334', '#9b7b5f'),
    paint(ball(14, 10), '#6b5040', { pos: [0, -0.02, -1.0], scale: [0.11, 0.1, 0.12] }),
    paint(ball(8, 6), '#1c1410', { pos: [0, 0.0, -1.11], scale: [0.04, 0.03, 0.02] }),
    ...eyes(0.12, 0.08, -0.86, 0.035, '#0b0b0b')
  ];
  for (const s of [-1, 1]) {
    parts.push(paint(finGeo([[0, 0], [s * 0.18, 0.45], [s * 0.1, 0.52], [0, 0.16]], 0.04), '#3f2e24', { pos: [s * 0.08, -0.05, 0.85] }));
  }
  const body = mesh(parts, { roughness: 0.35 });
  body.userData.fx = { swim: 0.1, swimLen: 1.9, swimFreq: 3, swimAxis: 'y' };
  const flippers = [-1, 1].map((s) => {
    const f = mesh([paint(finGeo([[0, -0.08], [s * 0.5, 0.05], [s * 0.45, 0.2], [0, 0.12]], 0.04), '#3f2e24')]);
    f.position.set(s * 0.22, -0.12, -0.35);
    group.add(f);
    return [f, s];
  });
  group.add(body);
  return {
    group,
    animate(t) {
      for (const [f, s] of flippers) f.rotation.z = s * Math.sin(t * 2.4) * 0.55;
      group.rotation.z = Math.sin(t * 0.7) * 0.6; // 빙글빙글 장난
    }
  };
}

function buildOtter() {
  const rig = glbRig('otter');
  if (rig) {
    const body = rig.parts.body;
    return {
      group: rig.group,
      animate(t) {
        body.position.y = Math.sin(t * 1.2) * 0.04;
        body.rotation.z = Math.sin(t * 0.9) * 0.12;
        body.rotation.x = Math.sin(t * 0.7) * 0.06;
      }
    };
  }
  const group = new THREE.Group();
  // 배를 하늘로 하고 누워 떠 있음(아래에서 보면 등이 보임)
  const parts = [
    paint(ball(18, 12), '#6b4a32', { scale: [0.2, 0.14, 0.55] }),
    paint(ball(14, 10), '#cdb89a', { pos: [0, 0.04, -0.6], scale: [0.14, 0.12, 0.14] }),
    paint(ball(8, 6), '#2b1d12', { pos: [0, 0.1, -0.73], scale: [0.03, 0.02, 0.02] }),
    paint(ball(10, 8), '#5a3c28', { pos: [0, 0.02, 0.68], scale: [0.07, 0.03, 0.25] }),
    paint(ball(8, 6), '#3b2a1c', { pos: [0.1, 0.12, -0.3], scale: [0.05, 0.04, 0.06] }),
    paint(ball(8, 6), '#3b2a1c', { pos: [-0.1, 0.12, -0.3], scale: [0.05, 0.04, 0.06] }),
    paint(ball(8, 6), '#8b8b8b', { pos: [0, 0.16, -0.2], scale: [0.06, 0.03, 0.05] }),
    ...eyes(0.07, 0.12, -0.66, 0.02)
  ];
  for (const s of [-1, 1]) parts.push(paint(finGeo([[0, 0], [s * 0.12, 0.15], [0, 0.18]], 0.02), '#3b2a1c', { pos: [s * 0.08, 0.05, 0.45] }));
  const body = mesh(parts, { roughness: 0.8 });
  group.add(body);
  return {
    group,
    animate(t) {
      body.position.y = Math.sin(t * 1.2) * 0.04;
      body.rotation.z = Math.sin(t * 0.9) * 0.12;
      body.rotation.x = Math.sin(t * 0.7) * 0.06;
    }
  };
}

export function urchinGeo(color = '#4c1d95', spines = 70) {
  const parts = [paint(ball(12, 8), color, { scale: [0.07, 0.055, 0.07] })];
  for (let i = 0; i < spines; i++) {
    const y = 1 - (i / (spines - 1)) * 1.2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.39996;
    const dir = new THREE.Vector3(Math.cos(a) * r, Math.max(-0.1, y), Math.sin(a) * r).normalize();
    const g = new THREE.ConeGeometry(0.006, 0.12, 4);
    g.translate(0, 0.06 + 0.05, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    parts.push(paint(g, color));
  }
  return mergeParts(parts);
}

function buildUrchins() {
  if (glbNodes.urchin) {
    const group = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.2;
      const r = 0.25 + (i % 4) * 0.22;
      const u = glbRig('urchin').group;
      u.position.set(Math.cos(a) * r, 0.04, Math.sin(a) * r);
      u.rotation.y = i * 1.7;
      u.scale.setScalar(0.8 + (i % 3) * 0.25);
      if (i % 3 === 0) for (const m of meshMaterials(u)) m.color.set('#d9b3ff');
      group.add(u);
    }
    return { group, animate() {} };
  }
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.2;
    const r = 0.25 + (i % 4) * 0.22;
    parts.push(bake(urchinGeo(i % 3 ? '#5b21b6' : '#7e22ce'), { pos: [Math.cos(a) * r, 0.04, Math.sin(a) * r], scale: Array(3).fill(0.8 + (i % 3) * 0.25) }));
  }
  const group = new THREE.Group();
  group.add(mesh(parts, { roughness: 0.5 }));
  return { group, animate() {} };
}

function buildLeopardShark() {
  const geo = fishGeo({
    len: 1.5,
    height: 0.17,
    width: 0.17,
    taper: 0.84,
    snout: 0.6,
    dorsal: 0.2,
    dorsalPts: [[0, -0.18], [0.2, 0.0], [0.05, 0.08], [0, 0.12]],
    tail: [[0, 0.6], [0.3, 0.98], [0.24, 1.02], [0.02, 0.78], [-0.12, 0.85], [-0.08, 0.74]],
    pectoral: 0.22,
    eye: 0.12,
    finColor: '#8a8170',
    colorAt: (u, v, t) => {
      if (v < -0.2) return '#ece6da';
      const spot = Math.sin(t * 26) * Math.sin(u * 7 + v * 5) > 0.55;
      const saddle = Math.sin(t * 9) > 0.7 && v > 0.3;
      return spot || saddle ? '#3f3a33' : '#9c9381';
    }
  });
  const group = new THREE.Group();
  group.add(singleOrGlb('leopardshark', geo, { swim: 0.14, swimLen: 1.5, swimFreq: 3 }));
  return { group, animate() {} };
}

// ---------- 새 바다 친구들 ----------
function buildWhaleShark() {
  const g = glbSingle('whaleshark', { swim: 0.42, swimLen: 5.6, swimFreq: 1.1 });
  if (g) return g;
  const len = 5.6;
  const z0 = (len / 2) * 0.78;
  const geo = fishGeo({
    len,
    height: 0.62,
    width: 0.78,
    taper: 0.8,
    snout: 0.35,
    dorsal: 0.7,
    dorsalPts: [[0, -0.55], [0.75, -0.05], [0.2, 0.25], [0, 0.4]],
    tail: [[0, z0 - 0.15], [1.25, z0 + 1.05], [0.95, z0 + 1.15], [0.1, z0 + 0.45], [-0.7, z0 + 0.85], [-0.5, z0 + 0.7]],
    pectoral: 0.95,
    eye: 0.05,
    finColor: '#3a4a5c',
    colorAt: (u, v, t) => {
      if (v < -0.3) return '#e6ebee';
      // 별처럼 흩어진 흰 점과 옅은 세로줄
      const spot = Math.sin(t * 46) * Math.sin(u * 13 + v * 15) > 0.78;
      const line = Math.abs(Math.sin(t * 22)) > 0.96;
      return spot ? '#f1f5f9' : line ? '#5b6b7e' : '#3a4a5c';
    }
  });
  const group = new THREE.Group();
  group.add(single(geo, { swim: 0.42, swimLen: len, swimFreq: 1.1 }));
  return { group, animate() {} };
}

function buildLionfish() {
  const g = glbSingle('lionfish', { swim: 0.015, swimLen: 0.36, swimFreq: 3 }, 1.3);
  if (g) return g;
  const geo = fishGeo({
    len: 0.36,
    height: 0.15,
    width: 0.07,
    taper: 0.7,
    dorsal: 0.24,
    dorsalPts: [[0, -0.14], [0.24, -0.11], [0.08, -0.06], [0.22, -0.02], [0.07, 0.03], [0.18, 0.07], [0.05, 0.11], [0, 0.15]],
    tailH: 0.07,
    pectoral: 0.2,
    eye: 0.14,
    finColor: '#f2c4b6',
    colorAt: (u, v, t) => (Math.sin(t * 30 + v * 3) > 0.15 ? '#a3241c' : '#fbe8e2')
  });
  const group = new THREE.Group();
  group.add(single(geo, { swim: 0.015, swimLen: 0.36, swimFreq: 3 }));
  group.scale.setScalar(1.3);
  return { group, animate() {} };
}

function buildNapoleon() {
  const geo = fishGeo({
    len: 1.4,
    height: 0.44,
    width: 0.2,
    taper: 0.74,
    hump: 0.55,
    dorsal: 0.16,
    tailH: 0.3,
    pectoral: 0.2,
    eye: 0.08,
    finColor: '#2d6b74',
    colorAt: (u, v, t) => {
      if (t < -0.55) return Math.sin(t * 60 + v * 20) > 0.6 ? '#1f4f6b' : '#4f9c92';
      return Math.sin(t * 34 + v * 12) > 0.72 ? '#1e566e' : '#327f7b';
    }
  });
  const group = new THREE.Group();
  group.add(singleOrGlb('napoleon', geo, { swim: 0.1, swimLen: 1.4, swimFreq: 2 }));
  return { group, animate() {} };
}

function buildMoorishIdol() {
  const geo = fishGeo({
    len: 0.22,
    height: 0.2,
    width: 0.03,
    taper: 0.7,
    snout: 0.5,
    dorsal: 0.1,
    dorsalPts: [[0, -0.07], [0.12, -0.04], [0.36, 0.16], [0.33, 0.19], [0.06, 0.04], [0, 0.07]],
    tailH: 0.05,
    pectoral: 0.03,
    eye: 0.08,
    finColor: '#111827',
    colorAt: (u, v, t) => {
      if (t < -0.42) return Math.abs(t + 0.6) < 0.1 ? '#111827' : '#f8fafc';
      if (t < -0.12) return v > 0.35 ? '#fde047' : '#f8fafc';
      if (t < 0.22) return '#111827';
      if (t < 0.62) return '#fde047';
      return '#111827';
    }
  });
  return buildSchool(glbCopy('moorishidol') || geo, 3, { spread: [0.9, 0.4, 0.9], len: 0.22, freq: 9, amp: 0.02, swirl: 0.45 });
}

// ---------- 더 많은 바다 친구들 ----------
function fishSingle(opts, swim, scale = 1, matOpts) {
  const group = new THREE.Group();
  const fx = { swim: swim[0], swimLen: opts.len, swimFreq: swim[1] };
  const parts = opts.glb && glbCopy(opts.glb);
  group.add(parts ? glbMeshGroup(parts, fx) : single(fishGeo(opts), fx, matOpts));
  group.scale.setScalar(scale);
  return { group, animate() {} };
}

function buildEmperorAngel() {
  const g = glbSingle('emperorangel', { swim: 0.02, swimLen: 0.38, swimFreq: 6 }, 1.25);
  if (g) return g;
  return fishSingle({
    len: 0.36, height: 0.3, width: 0.05, taper: 0.62, tailH: 0.08, dorsal: 0.08, pectoral: 0.05, eye: 0.08,
    finColor: '#1e40af', tailColor: '#facc15',
    colorAt: (u, v, t) => {
      if (t < -0.55) return Math.abs(t + 0.62) < 0.07 ? '#0b1020' : '#93c5fd';
      if (t < -0.35) return v > -0.2 ? '#0b1020' : '#1e3a8a';
      return Math.sin(v * 26 + t * 4) > 0.25 ? '#fde047' : '#1d4ed8';
    }
  }, [0.02, 6], 1.3);
}

function buildTriggerfish() {
  return fishSingle({
    glb: 'triggerfish',
    len: 0.3, height: 0.17, width: 0.06, taper: 0.66, snout: 0.3, tailH: 0.06, dorsal: 0.05, pectoral: 0.04, eye: 0.1,
    finColor: '#e5e7eb',
    colorAt: (u, v, t) => {
      if (t < -0.85) return '#f59e0b';
      if (Math.abs(t + 0.45 + v * 0.3) < 0.08) return '#0b1020';
      if (t > -0.1 && t < 0.5 && v < 0.1 && Math.sin(t * 30 - v * 10) > 0.5) return '#2563eb';
      if (t > 0.25 && Math.abs(v) < 0.35) return '#111827';
      return v < -0.3 ? '#f8fafc' : '#e7dcc4';
    }
  }, [0.015, 7], 1.4);
}

function buildGrouper(dark = false) {
  return fishSingle({
    glb: dark ? 'seabass' : 'grouper',
    len: 1.8, height: 0.55, width: 0.42, taper: 0.76, tailH: 0.3, dorsal: 0.16, pectoral: 0.24, eye: 0.06,
    finColor: dark ? '#262a2f' : '#5b4a36',
    colorAt: (u, v, t) => {
      const blot = Math.sin(t * 18 + v * 4) * Math.sin(u * 9 + v * 11) > 0.45;
      if (dark) return blot ? '#14171a' : v < -0.4 ? '#4b5057' : '#30353b';
      return blot ? '#3d3122' : v < -0.4 ? '#a08a68' : '#6d5a42';
    }
  }, [0.12, 1.8]);
}

function buildBarracuda() {
  const geo = fishGeo({
    len: 0.95, height: 0.1, width: 0.08, taper: 0.7, snout: 0.7, tailH: 0.12, dorsal: 0.05, pectoral: 0.05, eye: 0.16,
    finColor: '#94a3b8',
    colorAt: (u, v, t) => (v > 0.4 ? '#475569' : Math.sin(t * 24) > 0.75 && v > -0.1 ? '#64748b' : '#dfe6ee')
  });
  return buildSchool(glbCopy('barracuda') || geo, 18, { spread: [3, 1, 3], len: 0.95, freq: 4, amp: 0.03, swirl: 0.12, mat: fishMat({ metalness: 0.55, roughness: 0.3 }) });
}

function buildTrevally() {
  const geo = fishGeo({
    len: 0.6, height: 0.22, width: 0.07, taper: 0.7, tailH: 0.14, dorsal: 0.06, pectoral: 0.06, eye: 0.11,
    finColor: '#3b82f6',
    colorAt: (u, v) => (v > 0.35 ? '#4a6b8a' : v > -0.1 ? '#a9bfd4' : '#eef2f6')
  });
  return buildSchool(glbCopy('trevally') || geo, 30, { spread: [3.5, 1.4, 3.5], len: 0.6, freq: 6, amp: 0.03, swirl: 0.4, mat: fishMat({ metalness: 0.6, roughness: 0.25 }) });
}

function buildAnthias() {
  const geo = fishGeo({
    len: 0.11, height: 0.045, width: 0.018, taper: 0.62, tailH: 0.035, dorsal: 0.02, pectoral: 0.015, eye: 0.2,
    finColor: '#fb7185',
    colorAt: (u, v) => (v > 0.3 ? '#f97316' : '#fb923c')
  });
  return buildSchool(glbCopy('anthias') || geo, LITE ? 60 : 110, { spread: [3, 1.6, 3], len: 0.11, freq: 15, amp: 0.01, swirl: 0.5, mat: fishMat({ emissive: 0x401000, emissiveIntensity: 0.25 }) });
}

function buildMackerel() {
  const geo = fishGeo({
    len: 0.35, height: 0.07, width: 0.045, taper: 0.66, tailH: 0.06, dorsal: 0.03, pectoral: 0.025, eye: 0.16,
    finColor: '#64748b',
    colorAt: (u, v, t) => (v > 0.15 ? (Math.sin(t * 30 + v * 12) > 0.2 ? '#0f3b3a' : '#2f7a6e') : '#e3eaf0')
  });
  return buildSchool(glbCopy('mackerel') || geo, 140, { spread: [3.5, 1.6, 3.5], len: 0.35, freq: 12, amp: 0.014, swirl: 0.7, mat: fishMat({ metalness: 0.55, roughness: 0.3 }) });
}

function buildRockfish() {
  const geo = fishGeo({
    len: 0.28, height: 0.09, width: 0.05, taper: 0.66, tailH: 0.06, dorsal: 0.05, pectoral: 0.04, eye: 0.24,
    finColor: '#7c5a3a',
    colorAt: (u, v, t) => (Math.sin(t * 14) > 0.4 && v > -0.2 ? '#4a3323' : v < -0.4 ? '#c8ad8a' : '#8a6845')
  });
  return buildSchool(glbCopy('rockfish') || geo, 10, { spread: [1.6, 0.6, 1.6], len: 0.28, freq: 5, amp: 0.01, swirl: 0.15 });
}

function buildStripedBeak() {
  const g = glbSingle('stripedbeak', { swim: 0.03, swimLen: 0.45, swimFreq: 5 }, 1.2);
  if (g) return g;
  return fishSingle({
    len: 0.45, height: 0.22, width: 0.08, taper: 0.66, tailH: 0.08, dorsal: 0.07, pectoral: 0.05, eye: 0.1,
    finColor: '#334155',
    colorAt: (u, v, t) => (t < -0.75 ? '#1f2937' : Math.sin(t * 20 + 1) > 0.35 ? '#1f2937' : '#d6d3d1')
  }, [0.03, 5], 1.2);
}

function buildFilefish() {
  const geo = fishGeo({
    len: 0.32, height: 0.22, width: 0.03, taper: 0.6, snout: 0.45, tailH: 0.06, dorsal: 0.05,
    dorsalPts: [[0, -0.12], [0.14, -0.1], [0.02, -0.08]], pectoral: 0.02, eye: 0.1,
    finColor: '#8a7a4a',
    colorAt: (u, v, t) => (Math.sin(t * 16 + v * 9) * Math.sin(v * 7) > 0.35 ? '#6b6340' : '#a39a6c')
  });
  return buildSchool(glbCopy('filefish') || geo, 4, { spread: [1, 0.5, 1], len: 0.32, freq: 5, amp: 0.012, swirl: 0.25 });
}

function buildSheephead() {
  return fishSingle({
    glb: 'sheephead',
    len: 0.7, height: 0.24, width: 0.11, taper: 0.7, hump: 0.25, tailH: 0.14, dorsal: 0.07, pectoral: 0.08, eye: 0.08,
    finColor: '#1f1f22',
    colorAt: (u, v, t) => {
      if (t < -0.75 && v < -0.2) return '#f8fafc';
      if (t < -0.35 || t > 0.4) return '#1c1c20';
      return '#d9463a';
    }
  }, [0.05, 4]);
}

function buildBoxfish() {
  return fishSingle({
    len: 0.24, height: 0.12, width: 0.11, taper: 0.45, tailH: 0.05, dorsal: 0.02, pectoral: 0.03, eye: 0.14,
    finColor: '#facc15',
    colorAt: (u, v, t) => (Math.sin(t * 34) * Math.sin(v * 22 + u * 10) > 0.72 ? '#111827' : '#fde047'),
    glb: 'boxfish'
  }, [0.01, 8], 1.4);
}

function buildPuffer() {
  const pf = glbCopy('puffer');
  if (pf) {
    const group = new THREE.Group();
    const body = glbMeshGroup(pf, { swim: 0.01, swimLen: 0.55, swimFreq: 5 });
    group.add(body);
    return {
      group,
      shy: 0, // 겁나면 물을 들이켜 부풂
      animate(t) {
        const puff = 1 + Math.max(THREE.MathUtils.smoothstep(Math.sin(t * 0.25), 0.6, 1) * 0.4, this.shy * 0.6);
        body.scale.set(puff, puff, 1 + (puff - 1) * 0.6);
        body.rotation.z = Math.sin(t * 0.8) * 0.08;
      }
    };
  }
  const group = new THREE.Group();
  const parts = [paintBy(ball(18, 12), (x, y, z, ny) => (ny < -0.2 ? '#f1ece0' : Math.sin(x * 40) * Math.sin(z * 40) > 0.6 ? '#3f3a2a' : '#b5a57a'), { scale: [0.2, 0.18, 0.24] })];
  for (let i = 0; i < 46; i++) {
    const y = 1 - (i / 45) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const g = new THREE.ConeGeometry(0.01, 0.07, 4).translate(0, 0.035, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    parts.push(paint(g, '#d6c9a2', { pos: [dir.x * 0.19, dir.y * 0.17, dir.z * 0.23] }));
  }
  parts.push(paint(finGeo([[0, 0.2], [0.07, 0.32], [-0.07, 0.32]], 0.01), '#b5a57a', { rot: VERTICAL }));
  parts.push(...eyes(0.12, 0.06, -0.16, 0.045));
  const body = mesh(parts, { roughness: 0.6 });
  group.add(body);
  return {
    group,
    animate(t) {
      const puff = 1 + THREE.MathUtils.smoothstep(Math.sin(t * 0.25), 0.6, 1) * 0.45;
      body.scale.setScalar(puff);
      body.rotation.z = Math.sin(t * 0.8) * 0.08;
    }
  };
}

function buildHammerhead() {
  const len = 2.6;
  const half = len / 2;
  const body = fishGeo({
    len, height: 0.32, width: 0.26, taper: 0.82, snout: 0.5,
    dorsal: 0.55, dorsalPts: [[0, -0.35], [0.58, -0.1], [0.12, 0.05], [0, 0.2]],
    tail: [[0, half * 0.75], [0.65, half * 0.78 + 0.7], [0.52, half * 0.78 + 0.76], [0.02, half * 0.85], [-0.3, half * 0.78 + 0.35], [-0.2, half * 0.78 + 0.25]],
    pectoral: 0.38, eye: 0,
    finColor: '#7d8792', colorAt: (u, v) => (v < -0.15 ? '#e9edf1' : '#8b95a1')
  });
  const hammer = mergeParts([
    paint(ball(16, 8), '#8b95a1', { pos: [0, 0.02, -half * 0.97], scale: [0.48, 0.05, 0.13], belly: '#e9edf1' }),
    ...eyes(0.46, 0.03, -half * 0.97, 0.035)
  ]);
  const geo = mergeGeometries([body, hammer]);
  body.dispose();
  hammer.dispose();
  return buildSchool(glbCopy('hammerhead') || geo, 3, { spread: [3, 1.2, 3], len, freq: 2.6, amp: 0.2, swirl: 0.1, scale: [0.85, 1.1] });
}

function buildSunfish() {
  const sf = glbCopy('sunfish');
  if (sf) {
    const group = new THREE.Group();
    const body = glbMeshGroup(sf, { swim: 0.03, swimLen: 1.9, swimFreq: 1.5 });
    group.add(body);
    group.scale.setScalar(1.3);
    return { group, animate(t) { body.rotation.z = Math.sin(t * 0.9) * 0.18; } };
  }
  const group = new THREE.Group();
  const parts = [
    paintBy(ball(22, 16), (x, y, z, ny) => (ny < -0.4 ? '#cfd5db' : Math.sin(x * 9 + z * 6) > 0.85 ? '#8b939b' : '#a4acb5'), { scale: [0.16, 0.75, 0.9] }),
    paint(finGeo([[0, -0.15], [1.0, 0.25], [0.85, 0.42], [0, 0.35]], 0.05), '#8b939b', { rot: VERTICAL, pos: [0, 0.55, 0] }),
    paint(finGeo([[0, -0.15], [-1.0, 0.25], [-0.85, 0.42], [0, 0.35]], 0.05), '#8b939b', { rot: VERTICAL, pos: [0, -0.55, 0] }),
    paint(finGeo([[0.6, 0.75], [0.3, 0.95], [0, 1.0], [-0.3, 0.95], [-0.6, 0.75], [0, 0.6]], 0.05), '#9aa2ab', { rot: VERTICAL }),
    paint(ball(10, 8), '#cfd5db', { pos: [0, -0.05, -0.9], scale: [0.06, 0.06, 0.05] }),
    ...eyes(0.13, 0.15, -0.6, 0.07)
  ];
  const body = mesh(parts, { roughness: 0.7 });
  group.add(body);
  group.scale.setScalar(1.3);
  return {
    group,
    animate(t) {
      body.rotation.z = Math.sin(t * 0.9) * 0.18;
    }
  };
}

function buildHumpback() {
  const rig = glbRig('humpback');
  if (rig) {
    const { group, parts: p } = rig;
    setFx(p.body, { swim: 0.55, swimLen: 12, swimFreq: 0.7, swimAxis: 'y' });
    const fins = [[p.finR, 1], [p.finL, -1]];
    return {
      group,
      animate(t) {
        for (const [f, s] of fins) f.rotation.z = s * (-0.2 + Math.sin(t * 0.6) * 0.25);
        p.body.rotation.z = Math.sin(t * 0.2) * 0.05;
      }
    };
  }
  const group = new THREE.Group();
  const len = 12;
  const prof = (k) => (k < 0.06 ? 0.35 + k * 9 : k < 0.3 ? 0.9 + (k - 0.06) * 0.4 : Math.max(0.1, 1 - (k - 0.3) * 1.28));
  const body = streamlined(len, 1.55, prof, '#2b3138', '#e7eaee');
  // 배의 주름(흰 줄)
  const grooves = paintBy(ball(20, 10), (x) => (Math.sin(x * 30) > 0.3 ? '#cfd4da' : '#f3f4f6'), { pos: [0, -0.9, -2.6], scale: [1.0, 0.55, 2.8] });
  const flukes = paint(finGeo([[0, -0.3], [2.0, 0.5], [1.7, 0.8], [0.3, 0.55], [0, 0.65], [-0.3, 0.55], [-1.7, 0.8], [-2.0, 0.5]], 0.12), '#2b3138', { pos: [0, 0, len / 2 - 0.4] });
  const dorsal = paint(finGeo([[0, -0.3], [0.35, 0.2], [0, 0.4]], 0.1), '#2b3138', { rot: VERTICAL, pos: [0, 1.15, 1.6] });
  const torso = mesh([body, grooves, flukes, dorsal, ...eyes(1.05, -0.1, -3.6, 0.07)], { roughness: 0.55 });
  torso.userData.fx = { swim: 0.55, swimLen: len, swimFreq: 0.7, swimAxis: 'y' };
  group.add(torso);
  const fins = [-1, 1].map((s) => {
    const f = mesh([paintBy(finGeo([[0, -0.4], [s * 4.2, 0.6], [s * 4.0, 1.0], [0, 0.5]], 0.12), (x) => (Math.abs(x) > 1.2 ? '#e7eaee' : '#3a4048'))]);
    f.position.set(s * 1.15, -0.65, -2.4);
    group.add(f);
    return [f, s];
  });
  return {
    group,
    animate(t) {
      for (const [f, s] of fins) f.rotation.z = s * (-0.35 + Math.sin(t * 0.6) * 0.25);
      torso.rotation.z = Math.sin(t * 0.2) * 0.05;
    }
  };
}

// 가오리: round=true 면 둥근 원반(바닥 가오리), 아니면 날개형(헤엄치는 가오리)
function buildRay({ id, span, length, color, spot = null, spotK = 0.7, round = false, tail = 1.6, scale = 1 }) {
  const rig = id && glbRig(id);
  if (rig) {
    rig.group.scale.setScalar(scale);
    const half = span / 2;
    return {
      group: rig.group,
      animate: wingFlap(rig.group, (x, z, t) => {
        const u = x / half;
        return Math.sin(t * (round ? 2.2 : 1.4) - z * (round ? 6 : 1.4)) * (round ? 0.03 : 0.22 * span * 0.25) * u * u;
      })
    };
  }
  const group = new THREE.Group();
  const flat = new THREE.PlaneGeometry(span, length, 28, 16).rotateX(-Math.PI / 2);
  const shape = flat.attributes.position;
  for (let i = 0; i < shape.count; i++) {
    const u = shape.getX(i) / (span / 2);
    const v = shape.getZ(i) / (length / 2);
    const w = round
      ? Math.sqrt(Math.max(0, 1 - v * v)) * (1 - Math.max(0, v) * 0.2)
      : Math.pow(Math.max(0, 1 - Math.abs(v + 0.25 * (1 - Math.abs(u)))), 0.9) * (1 - Math.max(0, v) * 0.35);
    shape.setX(i, u * w * (span / 2));
    shape.setZ(i, v * (length / 2) + (round ? 0 : u * u * length * 0.2));
    shape.setY(i, length * 0.12 * Math.pow(Math.max(0, 1 - Math.abs(u)), 1.6) * w);
  }
  flat.computeVertexNormals();
  const geo = paintBy(flat, (x, y, z) => (spot && Math.sin(x * 38) * Math.sin(z * 38) > spotK ? spot : color));
  const rest = geo.attributes.position.array.slice();
  const disc = new THREE.Mesh(geo, fishMat({ roughness: 0.5 }));
  const extras = mesh([
    paint(tube([[0, 0.02, length * 0.4], [0, 0.01, length * 0.4 + tail * 0.5], [0, 0, length * 0.4 + tail]], round ? 0.025 : 0.02), color),
    ...eyes(span * 0.08, length * 0.1, -length * 0.22, 0.03)
  ]);
  group.add(disc, extras);
  group.scale.setScalar(scale);
  const pos = geo.attributes.position;
  return {
    group,
    animate(t) {
      for (let i = 0; i < pos.count; i++) {
        const x = rest[i * 3] / (span / 2);
        const z = rest[i * 3 + 2];
        pos.setY(i, rest[i * 3 + 1] + Math.sin(t * (round ? 2.2 : 1.4) - z * (round ? 6 : 1.4)) * (round ? 0.03 : 0.22 * span * 0.25) * x * x);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }
  };
}

function buildMoray() {
  const rig = glbRig('moray');
  if (rig) {
    const eel = rig.parts.eel;
    return {
      group: rig.group,
      animate(t) {
        eel.rotation.y = Math.sin(t * 0.5) * 0.25;
        eel.rotation.x = Math.sin(t * 1.7) * 0.03;
      }
    };
  }
  const group = new THREE.Group();
  const rock = paintBy(ball(14, 10), (x, y, z) => (Math.sin(x * 9 + z * 7) > 0.4 ? '#5d564b' : '#6f675a'), { pos: [0, 0.2, 0.25], scale: [0.7, 0.45, 0.6] });
  group.add(mesh([rock], { roughness: 0.95 }));
  const color = (x, y, z) => (Math.sin(x * 60) * Math.sin(y * 50 + z * 40) > 0.5 ? '#2f3a1e' : '#6b7a35');
  const neck = mesh([
    paintBy(tube([[0, 0.3, 0.1], [0, 0.48, -0.05], [0, 0.6, -0.22], [0, 0.62, -0.38]], 0.07, 20, 8), color),
    paintBy(ball(14, 10), color, { pos: [0, 0.63, -0.44], scale: [0.075, 0.08, 0.13] }),
    paint(ball(10, 6), '#f1e6c8', { pos: [0, 0.59, -0.5], scale: [0.05, 0.02, 0.08] }),
    ...eyes(0.05, 0.67, -0.47, 0.018, '#facc15')
  ], { roughness: 0.4 });
  group.add(neck);
  return {
    group,
    animate(t) {
      neck.rotation.y = Math.sin(t * 0.5) * 0.25;
      neck.rotation.x = Math.sin(t * 1.7) * 0.03;
    }
  };
}

function buildGardenEels() {
  const one = glbParts.gardeneel;
  if (one) {
    // 한 마리 GLB 를 26 자리로 복제해 재질별로 하나로 합침
    const group = new THREE.Group();
    const meshes = one.map(({ geometry, material }) => {
      const geos = [];
      for (let i = 0; i < 26; i++) {
        const a = i * 2.39996;
        const r = Math.sqrt(i / 26) * 1.6;
        const h = (0.35 + (i % 5) * 0.06) / 0.46;
        tmpMatrix.compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.1), new THREE.Vector3(1, h, 1));
        geos.push(geometry.clone().applyMatrix4(tmpMatrix));
      }
      const m = new THREE.Mesh(mergeParts(geos), material.clone());
      m.userData.fx = { sway: 0.06, swayH: 0.45 };
      group.add(m);
      return m;
    });
    return {
      group,
      shy: 0, // 1 이면 모래 구멍 속으로 쏙
      animate(t) {
        const k = (0.75 + 0.25 * THREE.MathUtils.smoothstep(Math.sin(t * 0.3), -0.8, 0.3)) * (1 - this.shy * 0.95);
        for (const m of meshes) m.scale.y = k;
      }
    };
  }
  const parts = [];
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt(i / 26) * 1.6;
    const h = 0.35 + (i % 5) * 0.06;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const col = (px, py) => (Math.sin(py * 60) > 0.6 ? '#3f3f3a' : '#e8e2cf');
    parts.push(paintBy(tube([[x, 0, z], [x, h * 0.6, z + 0.02], [x, h, z - 0.05], [x, h + 0.04, z - 0.09]], 0.012, 12, 5), col));
    parts.push(...eyes(0.012, h + 0.04, -0.09, 0.006).map((g) => bake(g, { pos: [x, 0, z] })));
  }
  const eelMesh = mesh(parts, { roughness: 0.5 });
  eelMesh.userData.fx = { sway: 0.06, swayH: 0.45 };
  const group = new THREE.Group();
  group.add(eelMesh);
  return {
    group,
    animate(t) {
      eelMesh.scale.y = 0.75 + 0.25 * THREE.MathUtils.smoothstep(Math.sin(t * 0.3), -0.8, 0.3);
    }
  };
}

function buildCuttlefish() {
  const rig = glbRig('cuttlefish');
  if (rig) {
    const { group, parts: p } = rig;
    group.scale.setScalar(1.6);
    const skin = meshMaterials(p.body).filter((m) => /skin/.test(m.name));
    return {
      group,
      animate(t) {
        p.skirt.scale.x = 1 + Math.sin(t * 6) * 0.08;
        for (const m of skin) m.emissive.setHSL(0.08, 0.6, 0.06 + 0.07 * Math.max(0, Math.sin(t * 2.5)));
        group.position.y = Math.sin(t * 0.7) * 0.05;
      }
    };
  }
  const group = new THREE.Group();
  const zebra = (x, y, z) => (Math.sin(x * 70 + z * 30) > 0.3 ? '#6b4a32' : '#d8c3a0');
  const body = mesh([
    paintBy(ball(20, 12), zebra, { scale: [0.11, 0.07, 0.26] }),
    ...eyes(0.08, 0.04, -0.18, 0.03, '#0b1020')
  ], { roughness: 0.5 });
  const skirt = mesh([paintBy(ball(24, 4), (x) => (Math.abs(x) > 0.13 ? '#eadcc0' : '#9a7a5a'), { scale: [0.15, 0.012, 0.27] })], { roughness: 0.5 });
  const arms = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    arms.push(paint(new THREE.ConeGeometry(0.014, 0.14, 5).rotateX(-Math.PI / 2), '#b8946a', { pos: [Math.cos(a) * 0.03, Math.sin(a) * 0.025, -0.3] }));
  }
  group.add(body, skirt, mesh(arms));
  group.scale.setScalar(1.6);
  return {
    group,
    animate(t) {
      skirt.scale.x = 1 + Math.sin(t * 6) * 0.08;
      body.material.emissive.setHSL(0.08, 0.6, 0.08 + 0.08 * Math.max(0, Math.sin(t * 2.5)));
      group.position.y = Math.sin(t * 0.7) * 0.05;
    }
  };
}

function buildSquid() {
  const squid = glbCopy('squid');
  if (squid) {
    for (const { material } of squid) {
      material.transparent = true;
      material.opacity = 0.88;
    }
    return buildSchool(squid, 7, { spread: [1.6, 0.6, 1.6], len: 0.4, freq: 3, amp: 0.01, swirl: 0.3 });
  }
  const parts = [
    paint(new THREE.ConeGeometry(0.06, 0.42, 12).rotateX(Math.PI / 2), '#f3d6c8', { pos: [0, 0, 0.12], belly: '#fff1ea' }),
    paint(finGeo([[0, 0.22], [0.12, 0.34], [0, 0.4], [-0.12, 0.34]], 0.006), '#f0c7b4'),
    paint(ball(10, 8), '#f3d6c8', { pos: [0, 0, -0.1], scale: [0.05, 0.05, 0.05] }),
    ...eyes(0.045, 0.01, -0.1, 0.02, '#111827')
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(paint(new THREE.ConeGeometry(0.008, 0.2, 4).rotateX(-Math.PI / 2), '#e9b8a4', { pos: [Math.cos(a) * 0.02, Math.sin(a) * 0.02, -0.22] }));
  }
  const geo = mergeParts(parts);
  return buildSchool(geo, 7, { spread: [1.6, 0.6, 1.6], len: 0.4, freq: 3, amp: 0.01, swirl: 0.3, mat: fishMat({ transparent: true, opacity: 0.85, emissive: 0x3a1a10, emissiveIntensity: 0.3 }) });
}

function buildNudibranch() {
  const rig = glbRig('nudibranch');
  if (rig) {
    const list = ['n0', 'n1', 'n2'].map((n, k) => {
      const m = rig.parts[n];
      m.position.set(k * 0.25 - 0.25, 0, Math.sin(k * 2) * 0.2);
      m.rotation.y = k * 1.3;
      return m;
    });
    rig.group.scale.setScalar(2.4);
    return { group: rig.group, animate(t) { list.forEach((m, i) => (m.position.z += Math.sin(t * 0.2 + i) * 0.0004)); } };
  }
  const group = new THREE.Group();
  const colors = [['#4f46e5', '#f97316', '#fde68a'], ['#f8fafc', '#f97316', '#a855f7'], ['#1d4ed8', '#facc15', '#f8fafc']];
  colors.forEach(([body, gill, rim], k) => {
    const parts = [
      paintBy(ball(16, 8), (x) => (Math.abs(x) > 0.025 ? rim : body), { pos: [0, 0.015, 0], scale: [0.03, 0.018, 0.08] }),
      paint(new THREE.ConeGeometry(0.006, 0.03, 5), gill, { pos: [0.01, 0.04, -0.06] }),
      paint(new THREE.ConeGeometry(0.006, 0.03, 5), gill, { pos: [-0.01, 0.04, -0.06] })
    ];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      parts.push(paint(new THREE.ConeGeometry(0.005, 0.035, 4), gill, { pos: [Math.cos(a) * 0.012, 0.045, 0.05 + Math.sin(a) * 0.012], rot: [Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5] }));
    }
    const m = mesh(parts, { roughness: 0.4 });
    m.position.set(k * 0.25 - 0.25, 0, Math.sin(k * 2) * 0.2);
    m.rotation.y = k * 1.3;
    group.add(m);
  });
  group.scale.setScalar(2.4);
  return { group, animate(t) { group.children.forEach((m, i) => (m.position.z += Math.sin(t * 0.2 + i) * 0.0004)); } };
}

function buildCrab() {
  const rig = glbRig('crab');
  if (rig) {
    const body = rig.parts.body;
    rig.group.scale.setScalar(1.5);
    return {
      group: rig.group,
      animate(t) {
        body.position.x = Math.sin(t * 0.5) * 0.25;
        body.position.y = Math.abs(Math.sin(t * 6)) * 0.01;
      }
    };
  }
  const group = new THREE.Group();
  const shell = '#c2410c';
  const parts = [paint(ball(16, 10), shell, { pos: [0, 0.1, 0], scale: [0.16, 0.06, 0.12], belly: '#fdba74' }), ...eyes(0.04, 0.17, -0.1, 0.015)];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = -0.05 + i * 0.045;
      parts.push(paint(tube([[s * 0.12, 0.09, z], [s * 0.22, 0.12, z + 0.01], [s * 0.27, 0.0, z + 0.02]], 0.012, 6, 4), shell));
    }
    parts.push(paint(tube([[s * 0.1, 0.1, -0.08], [s * 0.16, 0.12, -0.17], [s * 0.1, 0.1, -0.23]], 0.018, 6, 5), shell));
    parts.push(paint(ball(10, 8), '#ea580c', { pos: [s * 0.1, 0.1, -0.25], scale: [0.04, 0.03, 0.05] }));
  }
  const body = mesh(parts, { roughness: 0.5 });
  group.add(body);
  group.scale.setScalar(1.5);
  return {
    group,
    animate(t) {
      body.position.x = Math.sin(t * 0.5) * 0.25;
      body.position.y = Math.abs(Math.sin(t * 6)) * 0.01;
    }
  };
}

function buildLobster() {
  const rig = glbRig('lobster');
  if (rig) {
    const ant = rig.parts.ant;
    rig.group.scale.setScalar(1.4);
    return { group: rig.group, animate(t) { ant.rotation.y = Math.sin(t * 1.2) * 0.12; ant.rotation.x = Math.sin(t * 0.9) * 0.05; } };
  }
  const group = new THREE.Group();
  const col = (x, y, z) => (Math.sin(z * 40) > 0.6 ? '#f8e2b0' : '#8a3a1e');
  const parts = [paintBy(ball(18, 10), col, { pos: [0, 0.08, -0.05], scale: [0.08, 0.07, 0.17] })];
  for (let i = 0; i < 5; i++) parts.push(paintBy(ball(12, 8), col, { pos: [0, 0.07, 0.14 + i * 0.07], scale: [0.065 - i * 0.008, 0.05 - i * 0.006, 0.045] }));
  parts.push(paint(finGeo([[0, 0.48], [0.08, 0.58], [-0.08, 0.58]], 0.01), '#8a3a1e', { pos: [0, 0.06, 0] }));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) parts.push(paint(tube([[s * 0.06, 0.06, -0.08 + i * 0.05], [s * 0.15, 0.06, -0.06 + i * 0.05], [s * 0.2, 0, -0.04 + i * 0.05]], 0.008, 6, 4), '#a34a26'));
  }
  parts.push(...eyes(0.03, 0.13, -0.2, 0.012));
  const body = mesh(parts, { roughness: 0.5 });
  const antennae = mesh([-1, 1].map((s) => paint(tube([[s * 0.03, 0.12, -0.22], [s * 0.15, 0.2, -0.55], [s * 0.3, 0.18, -0.9]], 0.01, 12, 4), '#b45a2e')));
  antennae.userData.fx = { sway: 0.04, swayH: 0.2 };
  group.add(body, antennae);
  group.scale.setScalar(1.4);
  return { group, animate(t) { antennae.rotation.y = Math.sin(t * 1.2) * 0.12; } };
}

function buildSeaCucumber() {
  if (glbNodes.seacucumber) {
    const group = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const m = glbRig('seacucumber').group;
      m.position.set(k * 0.5 - 0.5, 0, Math.sin(k * 3) * 0.4);
      m.rotation.y = k * 1.1;
      group.add(m);
    }
    group.scale.setScalar(1.6);
    return { group, animate(t) { group.children.forEach((m, i) => (m.scale.z = 1 + Math.sin(t * 0.4 + i) * 0.06)); } };
  }
  const group = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const g = ball(20, 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const bump = 1 + Math.max(0, Math.sin(p.getX(i) * 18) * Math.sin(p.getZ(i) * 22)) * 0.18;
      p.setXYZ(i, p.getX(i) * 0.07 * bump, p.getY(i) * 0.055 * bump, p.getZ(i) * 0.26);
    }
    g.computeVertexNormals();
    const m = mesh([paintBy(g, (x, y, z, ny) => (ny < -0.3 ? '#a17a5a' : Math.sin(x * 90 + z * 30) > 0.7 ? '#e0b070' : '#4a3020'), { pos: [0, 0.05, 0] })], { roughness: 0.8 });
    m.position.set(k * 0.5 - 0.5, 0, Math.sin(k * 3) * 0.4);
    m.rotation.y = k * 1.1;
    group.add(m);
  }
  group.scale.setScalar(1.6);
  return { group, animate(t) { group.children.forEach((m, i) => (m.scale.z = 1 + Math.sin(t * 0.4 + i) * 0.06)); } };
}

function buildAbalone() {
  if (glbNodes.abalone) {
    const group = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const m = glbRig('abalone').group;
      m.position.set(Math.cos(k * 1.7) * 0.4, 0, Math.sin(k * 1.7) * 0.4);
      m.rotation.y = k * 1.9;
      m.scale.setScalar(0.85 + (k % 3) * 0.12);
      group.add(m);
    }
    group.scale.setScalar(1.8);
    return { group, animate() {} };
  }
  const group = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const g = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const m = mesh([
      paintBy(g, (x, y, z) => (Math.sin(Math.hypot(x + 0.5, z) * 30) > 0.3 ? '#6b5a3a' : '#8a7a4a'), { scale: [0.11, 0.045, 0.15] }),
      paintBy(ball(16, 6), (x) => (Math.sin(x * 120) > 0 ? '#2f2a20' : '#d6c9a0'), { pos: [0, 0.004, 0], scale: [0.115, 0.012, 0.155] })
    ], { roughness: 0.6 });
    m.position.set(Math.cos(k * 1.7) * 0.4, 0, Math.sin(k * 1.7) * 0.4);
    m.rotation.y = k * 1.9;
    group.add(m);
  }
  group.scale.setScalar(1.8);
  return { group, animate() {} };
}

function buildSeaSquirt() {
  if (glbNodes.seasquirt) {
    const group = new THREE.Group();
    for (let k = 0; k < 6; k++) {
      const m = glbRig('seasquirt').group;
      m.position.set(Math.cos(k * 2.4) * (0.1 + k * 0.05), 0, Math.sin(k * 2.4) * (0.1 + k * 0.05));
      m.rotation.y = k * 1.3;
      m.scale.setScalar(0.8 + (k % 3) * 0.15);
      group.add(m);
    }
    group.scale.setScalar(1.8);
    return { group, animate(t) { group.children.forEach((m, i) => (m.scale.y = (0.8 + (i % 3) * 0.15) * (1 + Math.sin(t * 0.8 + i) * 0.04))); } };
  }
  const group = new THREE.Group();
  const parts = [];
  for (let k = 0; k < 6; k++) {
    const g = ball(14, 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const bump = 1 + Math.max(0, Math.sin(p.getX(i) * 14) * Math.sin(p.getY(i) * 12 + p.getZ(i) * 10)) * 0.2;
      p.setXYZ(i, p.getX(i) * 0.06 * bump, (p.getY(i) + 1) * 0.07 * bump, p.getZ(i) * 0.06 * bump);
    }
    g.computeVertexNormals();
    const x = Math.cos(k * 2.4) * (0.1 + k * 0.05);
    const z = Math.sin(k * 2.4) * (0.1 + k * 0.05);
    parts.push(paintBy(g, (px, py) => (py > 0.12 ? '#f97316' : '#dc2626'), { pos: [x, 0, z] }));
    parts.push(paint(new THREE.CylinderGeometry(0.012, 0.018, 0.04, 6), '#f59e0b', { pos: [x + 0.02, 0.15, z] }));
    parts.push(paint(new THREE.CylinderGeometry(0.012, 0.018, 0.04, 6), '#f59e0b', { pos: [x - 0.02, 0.14, z + 0.02] }));
  }
  const m = mesh(parts, { roughness: 0.6 });
  group.add(m);
  group.scale.setScalar(1.8);
  return { group, animate(t) { m.scale.y = 1 + Math.sin(t * 0.8) * 0.04; } };
}

export const CREATURE_BUILDERS = {
  clownfish: buildClownfish,
  bluetang: buildBlueTang,
  butterfly: buildButterfly,
  parrotfish: buildParrotfish,
  turtle: buildTurtle,
  manta: buildManta,
  reefshark: buildReefShark,
  giantclam: buildGiantClam,
  damsel: buildDamsel,
  kobudai: buildKobudai,
  octopus: buildOctopus,
  moonjelly: buildMoonJelly,
  dolphin: buildDolphin,
  seahorse: buildSeahorse,
  garibaldi: buildGaribaldi,
  sardine: buildSardine,
  sealion: buildSeaLion,
  otter: buildOtter,
  urchin: buildUrchins,
  leopardshark: buildLeopardShark,
  whaleshark: buildWhaleShark,
  lionfish: buildLionfish,
  napoleon: buildNapoleon,
  moorishidol: buildMoorishIdol,
  emperorangel: buildEmperorAngel,
  triggerfish: buildTriggerfish,
  grouper: () => buildGrouper(false),
  seabass: () => buildGrouper(true),
  barracuda: buildBarracuda,
  trevally: buildTrevally,
  anthias: buildAnthias,
  mackerel: buildMackerel,
  rockfish: buildRockfish,
  stripedbeak: buildStripedBeak,
  filefish: buildFilefish,
  sheephead: buildSheephead,
  boxfish: buildBoxfish,
  puffer: buildPuffer,
  hammerhead: buildHammerhead,
  sunfish: buildSunfish,
  humpback: buildHumpback,
  stingray: () => buildRay({ id: 'stingray', span: 0.6, length: 0.65, color: '#b08a52', spot: '#2563eb', spotK: 0.75, round: true, tail: 0.5, scale: 1.2 }),
  eagleray: () => buildRay({ id: 'eagleray', span: 2.4, length: 1.2, color: '#2a2f3a', spot: '#f8fafc', spotK: 0.8, tail: 2.6 }),
  batray: () => buildRay({ id: 'batray', span: 1.5, length: 0.9, color: '#3a3530', tail: 1.2 }),
  moray: buildMoray,
  gardeneel: buildGardenEels,
  cuttlefish: buildCuttlefish,
  squid: buildSquid,
  nudibranch: buildNudibranch,
  crab: buildCrab,
  lobster: buildLobster,
  seacucumber: buildSeaCucumber,
  abalone: buildAbalone,
  seasquirt: buildSeaSquirt,
  marineiguana: buildMarineIguana,
  penguin: buildPenguin,
  galapagossealion: buildSeaLion
};

export function disposeObject(obj) {
  const seen = new Set();
  obj.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) {
      seen.add(o.geometry);
      o.geometry.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      m.map?.dispose();
      m.alphaMap?.dispose();
      if (m.normalMap?.userData.own) m.normalMap.dispose();
      m.dispose();
    }
  });
}
