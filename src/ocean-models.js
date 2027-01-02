import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { LITE, oceanTexture } from './ocean-textures.js?v=375';
import { liteCaustic, CAUSTIC_TILE } from './tv-lite.js?v=375';

// 다이버 바닷속 생물 절차적 모델. 모든 모델은 -Z 방향이 앞이고 단위는 m 입니다.
// 각 build 함수는 { group, animate(t) } 를 돌려줍니다.
// 메시의 userData.fx 에 흔들림(sway)·헤엄(swim) 값을 적어 두면 ocean.js 가 셰이더로 움직입니다.

const tmpColor = new THREE.Color();
const tmpMatrix = new THREE.Matrix4();

// ---------- 표면 질감 (ocean-textures.js) ----------
// fx.detail: 'ground' 바닥(모래+바위) · 'rock' 놓인 바위 · 'coral' 산호 · 'skin' 생물
const DETAIL = { ground: 1, rock: 2, coral: 3, skin: 4, leaf: 5 };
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
  #endif
  #if OCEAN_DETAIL >= 4
    varying vec3 vLeaf;
  #endif
  #if OCEAN_ANCHOR
    attribute float aAnchor;
  #endif
  #if OCEAN_FACE
    attribute vec3 aFace; uniform float uFaceLen;
  #endif`;
const DETAIL_FRAG = `
  #if OCEAN_DETAIL == 1
    varying vec2 vGround; uniform vec3 uRockCol;
  #endif
  #if OCEAN_DETAIL == 3
    varying float vTip;
  #endif
  #if OCEAN_DETAIL >= 4
    varying vec3 vLeaf; uniform sampler2D uDetailTex; uniform float uSkinLen;
  #endif
  #if OCEAN_DETAIL == 1 || OCEAN_DETAIL == 3
    uniform vec4 uShadeA[OCEAN_NEAR]; uniform vec4 uShadeB[OCEAN_NEAR];
    // 머리 위로 지나가는 큰 동물의 그림자: 햇빛 방향으로 거슬러 올라가 몸 안쪽이면 어둡게
    float oceanShade(vec3 p) {
      float s = 0.0;
      for (int i = 0; i < OCEAN_NEAR; i++) {
        float up = uShadeA[i].y - p.y;
        if (uShadeB[i].z < 0.0 && uShadeA[i].w > 0.0 && abs(up) < 0.7) { // 바닥에 선 게·가재의 발밑
          vec2 b = p.xz - uShadeA[i].xz;
          vec2 g = uShadeB[i].xy;
          s = max(s, uShadeA[i].w * (1.0 - smoothstep(0.3, 1.1, length(vec2(dot(b, g), dot(b, vec2(-g.y, g.x))) / uShadeB[i].zw))));
        }
        if (uShadeB[i].z < 0.0 || uShadeA[i].w <= 0.0 || up < 0.3) continue;
        vec2 q = p.xz + vec2(0.35, 0.22) * up - uShadeA[i].xz;
        vec2 f = uShadeB[i].xy;
        vec2 e = abs(vec2(dot(q, f), dot(q, vec2(-f.y, f.x)))) / uShadeB[i].zw;
        float soft = 0.12 + up * 0.03; // 높이 떠 있을수록 가장자리가 흐림
        float d = pow(pow(e.x, 1.5) + pow(e.y, 1.5), 0.667);
        s = max(s, uShadeA[i].w * (1.0 - smoothstep(1.0 - soft, 1.0 + soft, d)));
      }
      return s;
    }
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
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(OCEAN_CRUST, vec3(0.2, 0.24, 0.1), step(0.5, oMacro)) * (0.5 + oH), smoothstep(0.55, 0.8, oD.a) * 0.45);
      #endif
    #endif
  }
  #endif
  #if OCEAN_DETAIL == 5
  {
    // 잎맥과 얼룩: 잎이 흔들려도 무늬는 잎에 붙어 있게 잎 자리 좌표로
    vec4 oL = texture2D(uDetailTex, vec2(vLeaf.x + vLeaf.z, vLeaf.y * 0.6) * 1.7);
    diffuseColor.rgb *= (0.66 + 0.6 * oL.b) * (0.86 + 0.28 * oL.a);
  }
  #endif
  #if OCEAN_DETAIL == 4
  {
    // 살아 있는 살결의 옅은 얼룩 (매끈한 플라스틱 느낌을 없앰)
    vec3 oQ = vLeaf / uSkinLen;
    float oMot = texture2D(uDetailTex, vec2(oQ.z * 1.1 + oQ.x * 0.7, oQ.y * 1.9)).a * 0.6 + texture2D(uDetailTex, vec2(oQ.z * 3.7, oQ.y * 5.0 + oQ.x * 2.0)).b * 0.4;
    diffuseColor.rgb *= 0.82 + 0.34 * oMot;
  }
  #endif
  #if OCEAN_DETAIL == 4 && defined(USE_NORMALMAP)
    diffuseColor.rgb *= 0.78 + 0.34 * texture2D(normalMap, vNormalMapUv).a;
  #endif`;
const DETAIL_NORMAL = `
  #if OCEAN_DETAIL >= 1 && OCEAN_DETAIL <= 3
    normal = normalize(normal + (viewMatrix * vec4(oGrad, 0.0)).xyz);
  #endif`;

// 해초를 밀치거나 바닥에 그림자를 드리우는 가까운 큰 동물 수
export const OCEAN_NEAR = LITE ? 2 : 4;
const NOTHING = { value: Array.from({ length: OCEAN_NEAR }, () => new THREE.Vector4(0, -999, 0, 0)) };

// 헤엄치는 방식 (재질 이름 <종>_skin 의 종으로 찾음)
//  1 = 가슴지느러미로 노 젓기(놀래기·비늘돔·엔젤·쥐돔·흰동가리): 몸은 곧게, 급할 때만 꼬리를 침
//  2 = 상자처럼 딱딱한 몸(거북복·가시복·쥐치·쥐치복): 몸은 안 휘고 꼬리 끝만 노처럼 저음
//  없으면 몸 전체를 물결치듯 흔듦 (상어·꼬치고기·잉어 등)
const SWIM_STYLE = {
  parrotfish: 1, napoleon: 1, sheephead: 1, kobudai: 1, garibaldi: 1, emperorangel: 1, bluetang: 1, butterfly: 1,
  moorishidol: 1, damsel: 1, anthias: 1, clownfish: 1, mandarinfish: 1, stripedbeak: 1, tilapia: 1,
  boxfish: 2, puffer: 2, triggerfish: 2, filefish: 2
};

// ---------- 공용 셰이더: 물결 빛(caustics) + 해초 흔들림 + 물고기 몸 흔들기 ----------
// 🌊 물빛 안개: 멀수록 붉은빛부터 사라지고, 보는 방향(위는 밝게·아래는 깊게)의 물색에 녹아듦. 배경 물색(ocean.js 의 하늘 공)과 같은 식이라 경계가 안 보임
export const WATER_FOG = `
  uniform vec3 uWTop; uniform vec3 uWMid; uniform vec3 uWLow; uniform vec3 uWEat; uniform float uWDense;
  vec3 waterFog(vec3 col, vec3 world) {
    vec3 v = world - cameraPosition;
    float d = length(v);
    vec3 dir = v / max(d, 1e-4);
    vec3 w = dir.y > 0.0 ? mix(uWMid, uWTop, smoothstep(0.0, 0.85, dir.y)) : mix(uWMid, uWLow, smoothstep(0.0, 0.6, -dir.y));
    w += vec3(0.9, 1.0, 0.95) * pow(max(dot(dir, vec3(0.323, 0.924, 0.203)), 0.0), 12.0) * 0.35;
    w = linearToOutputTexel(vec4(w, 1.0)).rgb;
    float f = 1.0 - exp(-uWDense * uWDense * d * d);
    return mix(col * exp(-min(d, 45.0) * uWEat), w, f);
  }`;
export function patchOceanMaterial(mat, shared, fx = {}) {
  if (mat.userData.oceanPatched) return mat;
  mat.userData.oceanPatched = true;
  const style = fx.style ?? SWIM_STYLE[(mat.name || '').replace(/_[a-z]+$/, '')] ?? 0;
  const sway = fx.sway || 0;
  const swim = fx.swim || 0;
  const swimY = fx.swimAxis === 'y' ? 1 : 0;
  const detail = DETAIL[fx.detail] || 0;
  const clear = shared.uClear && (detail === 5 || fx.clear) ? 1 : 0; // 카메라 앞을 가리면 비켜 주는 해초
  // 물속에서는 살갗이 번들거리지 않음(공기 중보다 반사가 훨씬 약함). 은빛 비늘(금속성)과 눈은 그대로
  if (detail === 4 && mat.metalness < 0.2 && !/iris|pupil|eye/.test(mat.name)) mat.roughness = Math.max(mat.roughness, 0.52);
  const head = `#define OCEAN_DETAIL ${detail}\n#define OCEAN_LITE ${LITE ? 1 : 0}\n#define OCEAN_NEAR ${OCEAN_NEAR}\n#define OCEAN_ANCHOR ${fx.anchor ? 1 : 0}\n#define OCEAN_FACE ${fx.face ? 1 : 0}\n#define OCEAN_CLEAR ${clear}\n#define OCEAN_CRUST ${fx.fresh ? 'vec3(0.24, 0.19, 0.1)' : 'vec3(0.42, 0.2, 0.24)'}\n`;
  const flags = head + `#define OCEAN_SWAY ${sway > 0 ? 1 : 0}\n#define OCEAN_SWIM ${swim > 0 ? 1 : 0}\n#define OCEAN_SWIM_Y ${swimY}\n#define OCEAN_STYLE ${style}\n`;
  mat.customProgramCacheKey = () => `ocean-${sway > 0}-${swim > 0}-${swimY}-${detail}-${!!fx.anchor}-${!!fx.face}-${!!fx.fresh}-${style}-${clear}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uCaustic = shared.uCaustic;
    if (LITE) shader.uniforms.uCausticTex = liteCaustic;
    if (shared.water) Object.assign(shader.uniforms, shared.water);
    shader.uniforms.uSway = { value: sway };
    shader.uniforms.uSwayH = { value: fx.swayH || 1 };
    shader.uniforms.uSwim = { value: swim };
    shader.uniforms.uSwimLen = { value: fx.swimLen || 1 };
    shader.uniforms.uSwimFreq = { value: (fx.swimFreq || 8) * 0.78 }; // 바다는 여유롭게
    // 헤엄 박자·세기·몸 휨: ocean.js 가 빠르기에 맞춰 바꿈. 없으면(사건 속 생물) 시계대로 일정하게
    shader.uniforms.uBeat = fx.motion?.beat || shared.uTime;
    shader.uniforms.uEffort = fx.motion?.effort || { value: 1 };
    shader.uniforms.uBend = fx.motion?.bend || { value: 0 };
    shader.uniforms.uPhase = { value: fx.phase || 0 };
    shader.uniforms.uCausticK = { value: fx.caustic ?? 1 };
    shader.uniforms.uPush = shared.uPush || NOTHING;
    if (clear) {
      shader.uniforms.uClear = shared.uClear;
      shader.uniforms.uClearR = shared.uClearR;
    }
    shader.uniforms.uShadeA = shared.uShadeA || NOTHING;
    shader.uniforms.uShadeB = shared.uShadeB || NOTHING;
    shader.uniforms.uFaceLen = { value: fx.face || 1 };
    shader.uniforms.uSkinLen = { value: fx.face || fx.swimLen || 1 };
    if (detail >= 4) shader.uniforms.uDetailTex = { value: oceanTexture('rock') };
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
        uniform float uBeat; uniform float uEffort; uniform float uBend; uniform float uPhase; uniform vec4 uPush[OCEAN_NEAR];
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
          #if OCEAN_LITE && OCEAN_SWAY
            float oPh = oBase.x * 3.7 + oBase.z * 2.9; // 화면 밖을 빼면 번호가 바뀌므로 자리로만 박자를 정함
          #else
            float oPh = oBase.x * 0.37 + oBase.z * 0.29 + oId * 2.39;
          #endif
          #if OCEAN_DETAIL >= 4
            vLeaf = position;
          #endif
          mat3 oM = mat3(modelMatrix);
          #ifdef USE_INSTANCING
            oM = oM * mat3(instanceMatrix);
          #endif
          #if OCEAN_ANCHOR
            // 키만 길게 늘리고 잎 모양은 안 늘어나게: 잎이 붙은 높이(aAnchor)를 기준으로 되돌림
            transformed.y = aAnchor + (position.y - aAnchor) * length(oM[0]) / length(oM[1]);
          #endif
          #if OCEAN_SWAY
            float oH = max(position.y, 0.0) / uSwayH;
            float oUp = min(oH, 1.0);
            oH *= oH;
            // 너울이 지나가면 다 같이 쓸렸다가 돌아오고, 저마다 잔떨림을 얹음
            float oSurge = sin(uTime * 0.72 + oBase.x * 0.07 + oBase.z * 0.05 - oUp * 0.9);
            float oGust = 0.65 + 0.35 * sin(uTime * 0.19 + oBase.x * 0.03);
            vec3 oSwayW = vec3(oSurge * 0.95 + sin(uTime * 1.7 + oPh - oUp * 2.0) * 0.22, 0.0, cos(uTime * 0.55 + oBase.x * 0.05) * 0.45 + cos(uTime * 1.35 + oPh * 1.7) * 0.2) * uSway * oH * oGust;
            // 가까이 지나가는 동물·다이버에 밀려 비켜남
            vec3 oAt = oBase.xyz + oM * transformed;
            for (int i = 0; i < OCEAN_NEAR; i++) {
              vec3 oTo = oAt - uPush[i].xyz;
              float oNear = uPush[i].w > 0.0 ? 1.0 - smoothstep(uPush[i].w * 0.3, uPush[i].w, length(oTo)) : 0.0;
              oSwayW.xz += oTo.xz / max(length(oTo.xz), 0.15) * oNear * uPush[i].w * 0.38 * smoothstep(0.0, 0.5, oUp);
            }
            // 물결 방향은 세상 기준: 포기마다 돌려 심어도 다 같은 쪽으로 쓸림
            transformed += vec3(dot(oM[0], oSwayW) / dot(oM[0], oM[0]), dot(oM[1], oSwayW) / dot(oM[1], oM[1]), dot(oM[2], oSwayW) / dot(oM[2], oM[2]));
          #endif
          #if OCEAN_FACE
          {
            float oFp = oId * 2.1 + uPhase;
            float oBreath = sin(uTime * 1.5 + oFp);
            if (aFace.z < -0.5) {
              // 눈동자: 한곳을 보다가 다른 데로 스르륵
              float oSlot = uTime * 0.35 + oFp;
              float oA = fract(sin(floor(oSlot) * 12.9 + oFp) * 437.5) - 0.5;
              float oB = fract(sin((floor(oSlot) + 1.0) * 12.9 + oFp) * 437.5) - 0.5;
              transformed.z += mix(oA, oB, smoothstep(0.8, 1.0, fract(oSlot))) * aFace.x * 0.4;
            } else {
              // 숨쉬기: 입이 살짝 열리면 아가미가 뒤따라 벌어짐
              transformed.y -= aFace.x * uFaceLen * 0.017 * smoothstep(-0.2, 1.0, oBreath);
              transformed.x += sign(position.x) * aFace.y * uFaceLen * 0.007 * smoothstep(-0.2, 1.0, sin(uTime * 1.5 + oFp - 1.3));
              float oFin = max(aFace.z, 0.0);
              #if OCEAN_STYLE >= 1
                // 가슴지느러미가 노: 빨리 갈수록 더 크고 빠르게 저음 (헤엄 박자 uBeat 를 따라 끊김 없이 빨라짐)
                float oRp = uBeat * 6.2 + oFp + sign(position.x) * 0.35 - oFin * 1.6;
                float oRowK = 0.75 + 0.55 * min(uEffort, 1.4);
                float oRow = sin(oRp) * oRowK;
                transformed.z += oFin * uFaceLen * 0.055 * oRow;
                transformed.y += oFin * oFin * uFaceLen * 0.03 * cos(oRp) * oRowK;
                transformed.x -= sign(position.x) * oFin * uFaceLen * 0.03 * (0.5 + 0.5 * oRow);
              #else
              // 가슴지느러미: 느릴 때 부채질하며 균형을 잡고, 빨리 갈 땐 몸에 붙임
              float oRow = sin(uTime * 2.6 + oFp + sign(position.x) * 0.5 - oFin * 1.4) * (1.25 - 0.6 * min(uEffort, 1.4));
              transformed.z += oFin * uFaceLen * (0.035 * oRow + 0.03 * max(uEffort - 0.8, 0.0));
              transformed.y += oFin * oFin * uFaceLen * 0.022 * cos(uTime * 2.6 + oFp - oFin * 1.4);
              transformed.x -= sign(position.x) * oFin * uFaceLen * 0.02 * (0.5 + 0.5 * oRow);
              #endif
            }
          }
          #endif
          #if OCEAN_SWIM
            // 물결이 머리에서 꼬리로 흘러가며 커짐. 머리도 반대로 살짝 흔들림
            float oT = clamp(position.z / uSwimLen + 0.5, 0.0, 1.05);
            float oAmp = 0.07 - 0.32 * oT + 0.95 * oT * oT;
            #if OCEAN_STYLE == 1
              // 천천히는 지느러미만, 급하게 갈 때만 몸을 크게 흔듦
              oAmp *= mix(0.3, 1.0, smoothstep(0.85, 1.25, uEffort));
            #elif OCEAN_STYLE == 2
              // 딱딱한 몸: 꼬리자루 뒤만 노처럼 좌우로
              oAmp = smoothstep(0.62, 1.0, oT) * 0.75;
            #endif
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
        #if OCEAN_CLEAR
          uniform vec4 uClear; uniform float uClearR;
        #endif
        ${DETAIL_FRAG}
        ${shared.water ? WATER_FOG : ''}
        #if OCEAN_LITE
        uniform sampler2D uCausticTex;
        float oceanCaustic(vec2 p) { return texture2D(uCausticTex, p / ${CAUSTIC_TILE}).r; }
        #else
        float oceanCaustic(vec2 p) {
          float v = 0.0;
          for (int i = 0; i < 3; i++) {
            p += vec2(sin(p.y * 1.1 + uTime * 0.9), cos(p.x * 1.2 - uTime * 0.75)) * 0.8;
            p = mat2(0.8, 0.6, -0.6, 0.8) * p;
            v += 1.0 - abs(sin(p.x) * cos(p.y * 0.9));
          }
          return pow(v / 3.0, 5.0);
        }
        #endif`
      )
      .replace('#include <fog_fragment>', shared.water ? `if (uWDense > 0.0) gl_FragColor.rgb = waterFog(gl_FragColor.rgb, vOceanW);
#ifdef USE_FOG
 else {
#include <fog_fragment>
 }
#endif` : '#include <fog_fragment>')
      .replace('#include <color_fragment>', `#include <color_fragment>
#if OCEAN_CLEAR
  {
    // 코앞의 잎, 그리고 카메라와 보고 있는 친구 사이를 막은 잎은 잘게 흩어지며 사라짐
    vec3 oV = vOceanW - cameraPosition;
    float oShow = smoothstep(1.0, 1.6, length(oV));
    if (uClear.w > 0.0) {
      vec3 oTo = uClear.xyz - cameraPosition;
      float oL = max(length(oTo), 0.01);
      float oAlong = dot(oV, oTo) / oL;
      float oSide = length(oV - oTo / oL * oAlong) / (0.35 + uClearR * clamp(oAlong / oL, 0.0, 1.0));
      float oIn = (1.0 - smoothstep(0.55, 1.0, oSide)) * (1.0 - smoothstep(oL * 0.72, oL * 0.92, oAlong));
      if (uClearR > 2.4) oIn = max(oIn, 1.0 - smoothstep(uClearR * 0.7, uClearR, length(vOceanW - uClear.xyz))); // 큰 사건은 그 둘레까지
      oShow *= 1.0 - oIn * uClear.w;
    }
    if (oShow < 0.999 && oShow <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
  }
#endif
${DETAIL_COLOR}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${DETAIL_NORMAL}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float oC = oceanCaustic(vOceanW.xz * 1.15) * uCaustic * uCausticK
          * smoothstep(-0.35, 0.75, vOceanUp) * exp(vOceanW.y / 16.0);
        #if OCEAN_DETAIL == 1 || OCEAN_DETAIL == 3
        {
          float oS = oceanShade(vOceanW);
          oC *= 1.0 - oS;
          diffuseColor.rgb *= 1.0 - oS * 0.62;
        }
        #endif
        #if OCEAN_DETAIL == 5
        {
          // 얇은 잎: 해를 등진 잎은 햇빛이 스며 나와 노르스름하게 빛남
          vec3 oView = normalize(vOceanW - cameraPosition);
          float oBack = smoothstep(-0.25, 0.95, dot(oView, vec3(0.323, 0.924, 0.203)));
          totalEmissiveRadiance += diffuseColor.rgb * (diffuseColor.rgb * 1.6 + vec3(0.42, 0.4, 0.12)) * (0.22 + 1.5 * oBack) * uCaustic * exp(vOceanW.y / 22.0);
        }
        #endif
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
// 남극·강 동물 (tools/ocean-creatures/build_world2.py). 그 장소에 들어갈 때만 받음
const WORLD2_RIGGED = ['gentoo', 'weddellseal', 'orca', 'riverotter', 'softshell', 'hippo', 'crocodile', 'boto', 'manatee', 'electriceel', 'motoro', 'mittencrab'];
const WORLD2 = new Set([
  'icefish', 'carp', 'mandarinfish', 'catfish', 'palechub', 'tilapia', 'nileperch', 'elephantfish', 'piranha', 'arapaima', 'cardinaltetra', ...WORLD2_RIGGED
]);
const MODEL_OF = { nilesoftshell: 'softshell', galapagossealion: 'sealion' }; // 같은 모델을 쓰는 친구
// 특별한 순간에만 나오는 사람 (tools/ocean-creatures/build_people.py): 그 바다에 들어갈 때 받음
const EVENT_RIGGED = ['haenyeo'];
const RIGGED_SET = new Set([...RIGGED, ...WORLD2_RIGGED, ...EVENT_RIGGED]);
// 미리 받아 두고, 받아졌으면 그 모델을, 아직이면 절차적 모델을 씁니다.
const GLB_CREATURES = [
  'bluetang', 'emperorangel', 'butterfly', 'reefshark', 'whaleshark', 'stripedbeak',
  'clownfish', 'parrotfish', 'napoleon', 'moorishidol', 'triggerfish', 'grouper', 'seabass', 'barracuda', 'trevally',
  'rockfish', 'filefish', 'sheephead', 'garibaldi', 'kobudai', 'leopardshark', 'hammerhead',
  'damsel', 'anthias', 'mackerel', 'sardine', 'lionfish', 'boxfish', 'puffer', 'sunfish',
  // 물고기가 아닌 생물 (tools/ocean-creatures/build_creatures.py): 움직이는 부위가 이름 붙은 노드로 나뉘어 있음
  ...RIGGED
];
const ALL_GLB_CREATURES = new Set([...GLB_CREATURES, ...WORLD2, ...EVENT_RIGGED]);
const GLB_VERSION = 14;
const glbParts = {};
const glbNodes = {};
let glbPromise = null;
let glbDone = false;

const glbJobs = {};
let glbLoader = null;
function loadGlb(id) {
  if (glbJobs[id]) return glbJobs[id];
  if (!glbLoader) {
    glbLoader = new GLTFLoader();
    const draco = new DRACOLoader(); // 물고기 GLB 는 Draco 로 압축돼 있음
    draco.setDecoderPath('https://unpkg.com/three@0.170.0/examples/jsm/libs/draco/gltf/');
    draco.setWorkerLimit(1);
    glbLoader.setDRACOLoader(draco);
  }
  glbJobs[id] = glbLoader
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
      if (!RIGGED_SET.has(id)) markFace(id, parts);
      glbParts[id] = parts;
      if (RIGGED_SET.has(id)) glbNodes[id] = nodes;
    })
    .catch((err) => {
      delete glbJobs[id];
      console.warn('[ocean] GLB 생물 모델을 못 불러왔어요:', id, err);
    });
  return glbJobs[id];
}
export function loadCreatureModels() {
  if (!glbPromise)
    glbPromise = Promise.all(GLB_CREATURES.map(loadGlb)).then(() => {
      glbDone = true;
    });
  return glbPromise;
}
export const creatureModelsReady = () => glbDone;

// 이 장소에 새로 받아야 할 모델이 있으면 받음 → 다 받았는지 알려 주는 Promise, 없으면 null
export function loadSiteModels(ids) {
  const need = [...new Set(ids.map((id) => MODEL_OF[id] || id))].filter((id) => ALL_GLB_CREATURES.has(id) && !glbParts[id]);
  return need.length ? Promise.all(need.map(loadGlb)) : null;
}
export function siteModelsReady(ids) {
  return ids.every((id) => {
    const m = MODEL_OF[id] || id;
    return !ALL_GLB_CREATURES.has(m) || !!glbParts[m];
  });
}

// 생물마다 따로 지울 수 있게 복제본을 줌 (disposeObject 가 지오메트리·재질·질감을 지움)
// 물고기 얼굴: 부위 이름과 눈 자리로 아래턱·아가미·가슴지느러미·눈동자 꼭짓점을 찾아 aFace 에 적어 둠.
// skin → x 아래턱, y 아가미 / fin → z 가슴지느러미(뿌리 0 ~ 끝 1) / pupil → z = -1, x = 눈 반지름
const STIFF_FINS = new Set(['reefshark', 'whaleshark', 'leopardshark', 'hammerhead']); // 상어 가슴지느러미는 비행기 날개처럼 뻗어 있음
function markFace(id, parts) {
  const find = (k) => parts.find((p) => p.material.name.endsWith(k));
  const [skin, fin, iris] = ['_skin', '_fin', '_iris'].map(find);
  if (!skin || !iris) return;
  for (const p of parts) p.geometry.computeBoundingBox();
  const sb = skin.geometry.boundingBox;
  const eb = iris.geometry.boundingBox;
  const eyeZ = (eb.min.z + eb.max.z) / 2;
  const nose = sb.min.z;
  const len = Math.max(sb.max.z, fin ? fin.geometry.boundingBox.max.z : 0) - nose;
  const sp = skin.geometry.attributes.position;
  let ny = 0;
  let nn = 0;
  for (let i = 0; i < sp.count; i++) {
    if (sp.getZ(i) > nose + len * 0.015) continue;
    ny += sp.getY(i);
    nn++;
  }
  ny /= nn || 1;
  const smooth = THREE.MathUtils.smoothstep;
  for (const p of parts) {
    const pos = p.geometry.attributes.position;
    const f = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (p === skin) {
        f[i * 3] = (1 - smooth(z, nose, Math.max(eyeZ, nose + len * 0.05))) * (1 - smooth(y, ny - len * 0.025, ny + len * 0.004));
        f[i * 3 + 1] = Math.exp(-(((z - eyeZ - len * 0.095) / (len * 0.035)) ** 2)) * Math.min(1, Math.abs(x) / (sb.max.x * 0.7));
      } else if (p === fin && !STIFF_FINS.has(id) && z < nose + len * 0.62) {
        const root = sb.max.x * 0.62;
        f[i * 3 + 2] = THREE.MathUtils.clamp((Math.abs(x) - root) / Math.max(1e-4, fin.geometry.boundingBox.max.x - root), 0, 1);
      } else if (p.material.name.endsWith('_pupil')) {
        f[i * 3] = (eb.max.z - eb.min.z) / 2;
        f[i * 3 + 2] = -1;
      }
    }
    p.geometry.setAttribute('aFace', new THREE.BufferAttribute(f, 3));
    p.geometry.userData.faceLen = len;
  }
}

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

// 기어다니는 친구: 움직인 거리로 지금 걷는 빠르기(m/s)를 잼. t 는 그 친구 시계(초)
function gaitMeter() {
  let px = null;
  let pz = 0;
  let pt = 0;
  let v = 0;
  return (g, t) => {
    const dt = t - pt;
    if (px !== null && dt > 0 && dt < 0.5) v += (Math.min(Math.hypot(g.position.x - px, g.position.z - pz) / dt, 2) - v) * Math.min(1, dt * 5);
    else if (px !== null && dt !== 0) v = 0;
    px = g.position.x;
    pz = g.position.z;
    pt = t;
    return v;
  };
}

function setFx(obj, fx) {
  obj.traverse((o) => {
    if (o.isMesh) o.userData.fx = fx;
  });
}

// 몸통만 셰이더로 물결치고 휘므로, 따로 움직이는 지느러미·다리도 그 자리의 몸을 따라가게 함 (안 그러면 몸을 틀 때 떨어짐).
// 식은 patchOceanMaterial 의 OCEAN_SWIM 과 같음. animate 끝에서 다른 회전을 다 준 다음에 부름
function followBody(parts, fx) {
  const L = fx.swimLen || 1;
  const list = Object.values(parts).filter((p) => p !== parts.body).map((p) => [p, p.position.clone()]);
  const amp = (k) => 0.07 - 0.32 * k + 0.95 * k * k;
  return (motion) => {
    if (!motion) return; // 사건 속 친구는 몸이 휘지 않고, 앞쪽 물결은 뿌리 깊이보다 작음
    const bend = motion.bend.value;
    const w = motion.beat.value * (fx.swimFreq || 8) * 0.78 + (fx.phase || 0);
    for (const [p, at] of list) {
      const k = THREE.MathUtils.clamp(at.z / L + 0.5, 0, 1.05);
      const a = w - k * 4.8;
      const wave = Math.sin(a) * fx.swim * amp(k) * motion.effort.value;
      const slope = ((Math.sin(a) * (1.9 * k - 0.32) - Math.cos(a) * 4.8 * amp(k)) * fx.swim * motion.effort.value) / L;
      p.position.copy(at);
      p.position.x -= (0.5 * bend * at.z * at.z) / L;
      p.rotation.y -= (bend * at.z) / L;
      if (fx.swimAxis === 'y') {
        p.position.y += wave;
        p.rotation.x -= slope;
      } else {
        p.position.x += wave;
        p.rotation.y += slope;
      }
    }
  };
}

function meshMaterials(obj, skip = /iris|pupil/) {
  const out = [];
  obj.traverse((o) => {
    if (o.isMesh && !skip.test(o.material.name)) out.push(o.material);
  });
  return out;
}

// 가오리 날갯짓: 메시 꼭짓점을 원래 자리에서 fn(x, z, t) 만큼 위아래로
// tail: 이 z 뒤의 가는 꼬리는 막대처럼 뻗지 않고 도는 쪽으로 끌리며 아주 천천히 일렁임 (model.motion.bend 또는 model.trail)
function wingFlap(obj, fn, tail = Infinity) {
  const list = [];
  obj.traverse((o) => {
    if (o.isMesh) list.push([o.geometry, o.geometry.attributes.position, o.geometry.attributes.position.array.slice()]);
  });
  let frame = 0;
  return function flap(t) {
    frame++;
    const bend = this?.motion?.bend.value ?? this?.trail ?? 0;
    for (const [geo, pos, rest] of list) {
      const a = pos.array;
      for (let i = 0; i < pos.count; i++) {
        const x = rest[i * 3];
        const z = rest[i * 3 + 2];
        a[i * 3 + 1] = rest[i * 3 + 1] + fn(x, z, t);
        if (z > tail && Math.abs(x) < 0.07) {
          const s = z - tail;
          a[i * 3] = x - 0.14 * bend * s * s + Math.sin(t * 0.55 - s * 0.9) * 0.035 * s;
          a[i * 3 + 1] += Math.sin(t * 0.7 - s * 0.8) * 0.04 * s - 0.012 * s * s;
        }
      }
      pos.needsUpdate = true;
      if (!LITE || frame % 4 === 1) geo.computeVertexNormals(); // 가벼운 모드: 빛 받는 방향은 네 번에 한 번만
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
  if (LITE && count > 8) count = Math.ceil(count * 0.5); // TV: 큰 무리는 절반만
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
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      calm: 0.7 + Math.random() * 0.7
    };
  });
  const d = new THREE.Object3D();
  const group = new THREE.Group();
  group.add(...ims);
  // 피할 것들: ocean-behavior.js 가 매 프레임 채움. threats 는 [x, y, z, 거리]가 이어진 배열(무리 기준 좌표)
  const school = { threats: [], reach: Math.max(...spread) + 2, minY: -Infinity, maxY: Infinity, speed: 0.4, curve: 0, fear: 0, count, len, lead: new THREE.Vector3() };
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
      f.w = Math.max(0, f.w - dt);
      f.vx = f.vy = f.vz = 0;
      return;
    }
    // 밀려날 때도 돌아올 때도 속도가 서서히 바뀜
    const back = -0.45 * f.calm;
    const ease = 1 - Math.exp(-5 * dt);
    f.vx += ((scared ? px * 5 : f.ox * back) - f.vx) * ease;
    f.vy += ((scared ? py * 5 : f.oy * back) - f.vy) * ease;
    f.vz += ((scared ? pz * 5 : f.oz * back) - f.vz) * ease;
    f.ox += f.vx * dt;
    f.oy += f.vy * dt;
    f.oz += f.vz * dt;
    f.w = scared ? Math.min(1, f.w + dt * 3) : Math.max(0, f.w - dt * 0.9);
    if (!scared && Math.abs(f.ox) + Math.abs(f.oy) + Math.abs(f.oz) < 0.02) f.ox = f.oy = f.oz = 0;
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
      const sway = Math.min(0.5, (0.4 * Math.max(0.1, school.speed)) / swirl); // 느린 무리는 좌우로도 조금만 움직임 (게걸음하지 않게)
      let fear = 0;
      for (let i = 0; i < count; i++) {
        const f = seeds[i];
        const w1 = t * swirl + f.a;
        const w2 = t * swirl * 0.8 + f.a;
        const w3 = t * 0.7 + f.a * 3;
        const fz = f.z * long;
        d.position.set(f.x * wide + Math.sin(w1) * sway - 0.5 * school.curve * fz * fz, f.y * wide + Math.sin(w3) * 0.25, fz + Math.cos(w2) * sway);
        dodge(f, dt);
        if (school.floor) {
          // 바위·산호를 만나면 그 위로 떠올랐다가 지나가면 천천히 제 높이로
          const need = Math.max(0, school.floor(d.position.x, d.position.z) - d.position.y);
          f.lift = (f.lift || 0) + (need - (f.lift || 0)) * Math.min(1, dt * (need > (f.lift || 0) ? 8 : 1.2));
          d.position.y += Math.max(f.lift, need);
        }
        fear = Math.max(fear, f.w);
        // 저마다 실제로 움직이는 쪽을 봄
        const vx = Math.cos(w1) * sway * swirl - school.curve * fz * speed + f.vx;
        const vz = -speed - Math.sin(w2) * 0.8 * sway * swirl + Math.min(0, f.vz);
        // 무리답게 거의 같은 쪽을 보고, 놀라서 비켜날 때만 조금 더, 그것도 서서히 틂
        const lim = 0.45 + f.w * 0.75;
        const goal = THREE.MathUtils.clamp(Math.atan2(-vx, -vz) * 0.8, -lim, lim);
        f.yaw += THREE.MathUtils.clamp((goal - f.yaw) * 3, -0.65, 0.65) * dt;
        d.rotation.set(THREE.MathUtils.clamp((Math.cos(w3) * 0.175) / speed, -0.3, 0.3), f.yaw, 0);
        d.scale.setScalar(f.s);
        d.updateMatrix();
        if (i === 0) school.lead.copy(d.position);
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
// 줄무늬 기둥 + 넓적한 입판(가운데 입) + 안쪽은 짧고 바깥은 길게 늘어진 촉수. 촉수 끝은 동그랗게 부푼 방울(방울말미잘)
export function anemoneGeo(color = '#f3a6c8', tip = '#fde7f1', radius = 0.6, count = 70) {
  const cA = new THREE.Color(color);
  const cB = new THREE.Color(tip);
  const cCol = cA.clone().lerp(new THREE.Color('#3a1a24'), 0.38); // 기둥은 몸빛보다 어둡게
  const cColL = cCol.clone().lerp(cB, 0.35);
  const cBand = cA.clone().lerp(new THREE.Color('#2a1620'), 0.3);
  const cGlow = cB.clone().lerp(new THREE.Color('#ffffff'), 0.45);
  const top = 0.14;
  const parts = [];
  // 바위에 붙는 발판과 세로 줄무늬 기둥 (위가 살짝 벌어짐)
  parts.push(paint(new THREE.CylinderGeometry(radius * 0.72, radius * 0.78, 0.04, 20), cCol.getStyle(), { pos: [0, 0.02, 0] }));
  parts.push(paintBy(new THREE.CylinderGeometry(radius * 0.6, radius * 0.5, top - 0.02, 22, 3, true), (x, y, z) => {
    const a = Math.atan2(z, x);
    return Math.sin(a * 11) > 0.35 ? cColL : cCol;
  }, { pos: [0, 0.02 + (top - 0.02) / 2, 0] }));
  // 입판: 가운데 입에서 바깥으로 퍼지는 줄무늬
  parts.push(paintBy(new THREE.CircleGeometry(radius * 0.66, 28, 0), (x, y, z) => {
    const r = Math.hypot(x, z) / (radius * 0.66);
    const a = Math.atan2(z, x);
    if (r < 0.12) return '#4a1d2a';
    if (r < 0.2) return cGlow;
    return Math.sin(a * 16) > 0.5 ? cB.clone().lerp(cA, 0.4) : cA.clone().lerp(cBand, r * 0.5);
  }, { pos: [0, top, 0], rot: [-Math.PI / 2, 0, 0] }));
  parts.push(paint(new THREE.TorusGeometry(radius * 0.085, radius * 0.025, 6, 14), cGlow.getStyle(), { pos: [0, top + 0.008, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.6, 1] }));
  // 촉수: 굵고 말랑한 관. 끝으로 갈수록 부풀었다가 둥글게 닫힘(방울말미잘). 바깥 촉수일수록 길고 축 늘어짐
  const seg = LITE ? 6 : 8;
  const cTipDot = cA.clone().lerp(cB, 0.45);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const f = Math.sqrt((i + 0.5) / count);
    const r = f * radius * 0.6;
    const len = (0.24 + f * 0.24) * (0.85 + Math.random() * 0.3);
    const droop = 0.1 + f * 0.6 + Math.random() * 0.15;
    const twist = (Math.random() - 0.5) * 0.5; // 옆으로도 조금씩 제멋대로
    const rb = (0.034 + f * 0.01) * (radius / 0.6) ** 0.3;
    const g = new THREE.CylinderGeometry(rb, rb, len, seg, 8, true);
    g.translate(0, len / 2, 0);
    const p = g.attributes.position;
    const colors = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      const t = THREE.MathUtils.clamp(v.y / len, 0, 1);
      // 굵기: 밑동 → 끝 쪽 볼록 → 둥근 끝
      const prof = 0.8 + 0.25 * THREE.MathUtils.smoothstep(t, 0.3, 0.9);
      const x = v.x * prof;
      const z = v.z * prof;
      const bend = droop * t * t;
      p.setXYZ(k, x + bend * len * 0.85 + 0.1 * t * len, v.y - bend * len * 0.4, z + twist * t * t * len);
      const c = tmpColor.copy(cCol).lerp(cA, THREE.MathUtils.smoothstep(t, 0, 0.35)).lerp(cTipDot, THREE.MathUtils.smoothstep(t, 0.55, 1) * 0.8);
      if (t > 0.8 && t < 0.9) c.lerp(cBand, 0.4); // 끝 아래 가는 띠
      c.toArray(colors, k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    // 둥근 끝: 휜 촉수 끝 자리에 촉수만 한 공
    const bend = droop;
    const bulb = paintBy(new THREE.SphereGeometry(rb * 1.02, seg, Math.max(5, seg - 2)), (x, y) => (y > rb * 0.8 ? cB : cTipDot), { pos: [bend * len * 0.85 + 0.1 * len, len - bend * len * 0.4, twist * len], scale: [1, 1.15, 1] });
    for (const q of [bake(g), bulb]) {
      q.rotateY(-a);
      q.translate(Math.cos(a) * r, top, Math.sin(a) * r);
      parts.push(q);
    }
  }
  return mergeParts(parts);
}

// ---------- 열대 산호초 ----------
function buildClownfish() {
  const group = new THREE.Group();
  const home = new THREE.Mesh(anemoneGeo('#a85a6e', '#f2a7c4', 0.7, 110), fishMat({ roughness: 0.7 }));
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
      const breathe = Math.sin(t * 0.45) * 0.04;
      home.scale.set(1 + breathe - this.shy * 0.08, 1 - breathe * 0.6 + this.shy * 0.06, 1 + breathe - this.shy * 0.08);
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
          front.rotation.z = s * Math.sin(t * 1.05) * 0.55;
          front.rotation.y = s * Math.cos(t * 1.05) * 0.22;
          back.rotation.y = s * Math.sin(t * 1.05 + 1) * 0.2;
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
        front.rotation.z = s * Math.sin(t * 1.05) * 0.55;
        front.rotation.y = s * Math.cos(t * 1.05) * 0.22;
        back.rotation.y = s * Math.sin(t * 1.05 + 1) * 0.2;
      }
    }
  };
}

function buildManta() {
  const rig = glbRig('manta');
  if (rig) return { group: rig.group, animate: wingFlap(rig.group, (x, z, t) => Math.sin(t * 0.85 - z * 0.9) * 0.2 * x * x, 1.15) };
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
        p.mantle.scale.set(1 + Math.sin(t * 0.35) * 0.08, 1 - Math.sin(t * 0.35) * 0.02, 1); // 껍데기가 벌어지는 만큼 살도 같이 펴짐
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
    const mats = meshMaterials(group); // 눈·눈꺼풀은 제 색을 지킴
    const bases = mats.map((m) => m.color.clone());
    const camo = mats.map((m) => !/iris|pupil/.test(m.name));
    // 다리마다 꼭짓점을 휘게 함: 몸에서 멀수록(u) 많이 휘고, 끝은 돌돌 말림. 걸을 땐 다리가 차례로 들렸다 놓임
    const arms = [];
    for (let i = 0; i < 8; i++) {
      const g = p['arm' + i];
      const mesh = g.children[0];
      const pa = mesh.geometry.attributes.position;
      const na = mesh.geometry.attributes.normal;
      const n = pa.count;
      const r = new Float32Array(n);
      const ang = new Float32Array(n);
      for (let j = 0; j < n; j++) {
        r[j] = Math.hypot(pa.getX(j), pa.getZ(j));
        ang[j] = Math.atan2(pa.getZ(j), pa.getX(j));
      }
      arms.push({ i, pa, na, base: pa.array.slice(), nbase: na ? na.array.slice() : null, r, ang, ph: i * 2.17, curl: i % 2 ? 1 : -1 });
    }
    const sand = new THREE.Color(0.55, 1.5, 1.9); // 붉은 몸빛에 곱하면 회갈색 바위 색
    const white = new THREE.Color('#ffffff');
    const meter = gaitMeter();
    const bodyY = p.body.position.y;
    let walk = 0;
    let stride = 0;
    let lastT = 0;
    let frame = 0;
    return {
      group,
      shy: 0,
      animate(t) {
        const dt = THREE.MathUtils.clamp(t - lastT, 0, 0.1);
        lastT = t;
        walk += (THREE.MathUtils.clamp(meter(group, t) / 0.08, 0, 1.3) - walk) * Math.min(1, dt * 3);
        stride += dt * (0.6 + walk * 3.2);
        // 바위 색으로 몸 색을 바꿨다가 돌아옴. 겁나면 감쪽같이 변하며 바위에 납작 붙음
        const shy = this.shy;
        const k = Math.max(THREE.MathUtils.smoothstep(Math.sin(t * 0.25), 0.4, 0.95) * 0.5, shy);
        mats.forEach((m, i) => { if (camo[i]) m.color.copy(white).lerp(sand, k).multiply(bases[i]); });
        // 숨 쉴 때마다 외투막이 부풀었다 줄어듦. 걸을 땐 머리를 살짝 들고 흔듦
        const puff = 1 + Math.sin(t * 1.4) * 0.05 * (1 - shy * 0.7);
        p.body.scale.set(puff * (1 + shy * 0.18), puff * (1 - shy * 0.42) * (1 + walk * 0.06), puff * (1 + shy * 0.18));
        p.body.rotation.x = -0.12 * walk + Math.sin(stride * 1.3) * 0.05 * walk;
        p.body.position.y = bodyY + walk * 0.04 + Math.sin(t * 1.4) * 0.006;
        // 멀리 있거나 가벼운 모드면 몇 프레임에 한 번만 휨
        frame++;
        if (LITE && frame % 2) return;
        for (const A of arms) {
          const { pa, na, base, nbase, r, ang, ph } = A;
          const arr = pa.array;
          const narr = na ? na.array : null;
          const lift = walk * Math.max(0, Math.sin(stride * 2 + ph * 0.5)); // 걸을 때 들리는 다리
          const sway = Math.sin(t * 0.55 + ph) * 0.35 + Math.sin(t * 1.3 + ph * 1.7) * 0.12;
          const coil = 0.9 + Math.sin(t * 0.33 + ph) * 0.6; // 다리 끝이 말렸다 풀렸다
          const tuck = shy * 0.32;
          for (let j = 0, n = r.length; j < n; j++) {
            const rr = r[j];
            const u = THREE.MathUtils.smoothstep(rr, 0.12, 0.95);
            const tip = u > 0.62 ? (u - 0.62) / 0.38 : 0;
            const wave = Math.sin(t * 1.6 - rr * 6 + ph) * 0.22 * u;
            const th = (sway * u + wave + tip * tip * coil * A.curl * 1.6) * (1 - shy * 0.6);
            const c = Math.cos(th);
            const sn = Math.sin(th);
            const k3 = j * 3;
            const bx = base[k3];
            const bz = base[k3 + 2];
            const sc = 1 - tuck * u;
            arr[k3] = (bx * c - bz * sn) * sc;
            arr[k3 + 2] = (bx * sn + bz * c) * sc;
            arr[k3 + 1] = base[k3 + 1] + (tip * tip * 0.1 * coil + u * u * (0.06 * Math.sin(t * 0.8 + ph) + 0.05)) * (1 - shy) + lift * 0.12 * Math.sin(u * Math.PI) - shy * 0.03 * u;
            if (narr) {
              const nx = nbase[k3];
              const nz = nbase[k3 + 2];
              narr[k3] = nx * c - nz * sn;
              narr[k3 + 2] = nx * sn + nz * c;
            }
          }
          pa.needsUpdate = true;
          if (na) na.needsUpdate = true;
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
      jellies.push([jelly, p.bell, p.tent, p.arms, p.arms.position.y, j * 1.3, jelly.position.y]);
    }
    return {
      group,
      animate(t) {
        for (const [jelly, bell, tent, arms, top, ph, y0] of jellies) {
          const q = Math.sin(t * 1.6 + ph);
          bell.scale.set(1 + q * 0.12, 1 - q * 0.15, 1 + q * 0.12);
          // 촉수는 갓 테두리에, 입다리는 갓 천장에 붙은 채 같이 오므라듦
          tent.scale.set(1 + q * 0.12, 1 - q * 0.06, 1 + q * 0.12);
          arms.position.y = top * (1 - q * 0.15);
          arms.scale.set(1 + q * 0.06, 1 - q * 0.06, 1 + q * 0.06);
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
  // 꼬리로 감고 있는 해초 줄기: 줄기가 흔들리면 해마도 함께 흔들림
  const grass = [paint(tube([[0, -1.05, 0.05], [0.01, -0.4, 0.05], [0, 0.0, 0.046], [-0.012, 0.35, 0.03], [0.02, 0.75, 0.05], [0.06, 1.05, 0.09]], 0.011, 26, 6), '#5d8a2a')];
  for (let i = 0; i < 9; i++) {
    const y = -0.5 + i * 0.17 + (i > 2 ? 0.12 : 0);
    const L = 0.2 + (i % 3) * 0.06;
    const leaf = new THREE.PlaneGeometry(0.03, L, 2, 5);
    const q = leaf.attributes.position;
    for (let k = 0; k < q.count; k++) {
      const u = q.getY(k) / L + 0.5;
      q.setXYZ(k, q.getX(k) * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.12)), u * L, u * u * 0.09);
    }
    leaf.computeVertexNormals();
    grass.push(paint(leaf, i % 2 ? '#7fae3c' : '#6a9a30', { pos: [0, y, 0.046], rot: [0.75, i * 2.4, 0] }));
  }
  const coil = [];
  for (let k = 0; k <= 26; k++) {
    const u = k / 26;
    coil.push([Math.cos(u * 14) * 0.024, 0.05 - u * 0.12, 0.046 + Math.sin(u * 14) * 0.024]);
  }
  const weed = mesh(grass, { side: THREE.DoubleSide });
  weed.userData.fx = { detail: 'leaf' };
  const grip = mesh([paint(tube(coil, 0.012, 60, 7), '#d9a013')], { roughness: 0.5 });
  const horse = new THREE.Group();
  horse.add(body, fin);
  horse.scale.setScalar(1.5);
  const hold = new THREE.Group();
  hold.add(weed, grip, horse);
  group.add(hold);
  return {
    group,
    animate(t) {
      hold.rotation.z = Math.sin(t * 0.6) * 0.09;
      hold.rotation.x = Math.sin(t * 0.43 + 1) * 0.06;
      horse.rotation.x = Math.sin(t * 0.8) * 0.05;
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
    const fx = { swim: 0.16, swimLen: 1.25, swimFreq: 2.6 };
    setFx(p.body, fx);
    const follow = followBody(p, fx);
    const legs = [[p.legFR, 1, 0], [p.legFL, -1, 0], [p.legBR, 1, 1], [p.legBL, -1, 1]];
    return {
      group,
      animate(t) {
        for (const [l, s, k] of legs) {
          if (!l) continue;
          l.rotation.z = s * (0.5 + Math.sin(t * 2.6 + k * 2) * 0.12); // 몸쪽으로 접음
          l.rotation.y = 0;
          l.rotation.x = 0.35;
        }
        follow(this.motion);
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
        for (const [f, s] of flips) if (f) f.rotation.z = s * Math.sin(t * 4.2) * 0.6;
        group.rotation.z = Math.sin(t * 0.8) * 0.1;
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
    const fx = { swim: 0.1, swimLen: 1.9, swimFreq: 3, swimAxis: 'y' };
    setFx(p.body, fx);
    const follow = followBody(p, fx);
    const flips = [[p.flipR, 1], [p.flipL, -1]];
    return {
      group,
      animate(t) {
        for (const [f, s] of flips) f.rotation.set(0, 0, s * Math.sin(t * 1.6) * 0.5);
        follow(this.motion);
        group.rotation.z = Math.sin(t * 0.45) * 0.3; // 몸을 갸웃갸웃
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
      for (const [f, s] of flippers) f.rotation.z = s * Math.sin(t * 1.6) * 0.5;
      group.rotation.z = Math.sin(t * 0.45) * 0.3; // 몸을 갸웃갸웃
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

// 청소놀래기: 가늘고 긴 몸, 코끝에서 꼬리로 갈수록 넓어지는 검은 띠, 뒤로 갈수록 파란 몸빛
export const cleanerWrasseGeo = () => fishGeo({
  len: 0.2,
  height: 0.036,
  width: 0.022,
  taper: 0.55,
  snout: 0.3,
  tailH: 0.042,
  dorsal: 0.014,
  pectoral: 0.022,
  eye: 0.13,
  finColor: '#3f86e8',
  tailColor: '#16305e',
  colorAt: (u, y, t) => {
    const band = 0.12 + 0.36 * THREE.MathUtils.smoothstep(t, -1, 0.9);
    if (Math.abs(y - 0.12) < band) return '#10151d';
    return new THREE.Color(y < 0 ? '#f4f1dc' : '#d9e9f5').lerp(new THREE.Color('#2f7fe6'), THREE.MathUtils.smoothstep(t, -0.4, 0.8));
  }
});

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
    const fx = { swim: 0.55, swimLen: 12, swimFreq: 0.7, swimAxis: 'y' };
    setFx(p.body, fx);
    const follow = followBody(p, fx);
    const fins = [[p.finR, 1], [p.finL, -1]];
    return {
      group,
      animate(t) {
        for (const [f, s] of fins) f.rotation.set(0, 0, s * (-0.2 + Math.sin(t * 0.6) * 0.25));
        follow(this.motion);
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
function buildRay({ id, span, length, color, spot = null, spotK = 0.7, round = false, tail = 1.6, scale = 1, ripple = 0 }) {
  const rig = id && glbRig(id);
  if (rig) {
    rig.group.scale.setScalar(scale);
    const half = span / 2;
    return {
      group: rig.group,
      animate: wingFlap(rig.group, (x, z, t) => {
        const u = x / half;
        if (ripple) {
          // 원반 가장자리 전체가 앞에서 뒤로 물결치며 나아감 (몸통 가운데는 거의 안 움직임)
          if (z > length * 0.5) return 0;
          const rr = Math.min(1.05, Math.hypot(u, z / (length * 0.5)));
          const edge = Math.max(0, rr - 0.35) / 0.65;
          return Math.sin(t * 2.2 - z * 9 - Math.abs(u) * 2) * ripple * edge * edge;
        }
        return Math.sin(t * (round ? 1.6 : 1) - z * (round ? 6 : 1.4)) * (round ? 0.03 : 0.22 * span * 0.25) * u * u;
      }, length * 0.5)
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

// 청소새우: 빨간 등에 하얀 줄, 긴 하얀 더듬이 (약 5cm)
function cleanerShrimp() {
  const parts = [
    paint(ball(10, 7), '#e8b98a', { pos: [0, 0.012, 0], scale: [0.007, 0.008, 0.019], belly: '#fff3e2' }),
    paint(ball(8, 6), '#d8261c', { pos: [0, 0.0165, 0.002], scale: [0.0058, 0.005, 0.02] }),
    paint(ball(6, 5), '#ffffff', { pos: [0, 0.0198, 0.002], scale: [0.0018, 0.0026, 0.02] }),
    paint(ball(6, 5), '#d8261c', { pos: [0, 0.009, 0.026], scale: [0.006, 0.002, 0.008] }),
    ...eyes(0.004, 0.017, -0.018, 0.0022)
  ];
  for (const s of [-1, 1]) {
    parts.push(paint(tube([[s * 0.003, 0.016, -0.018], [s * 0.022, 0.032, -0.042], [s * 0.05, 0.034, -0.05]], 0.0007, 6, 3), '#ffffff'));
    parts.push(paint(tube([[s * 0.003, 0.014, -0.018], [s * 0.012, 0.02, -0.05], [s * 0.03, 0.012, -0.075]], 0.0007, 6, 3), '#ffffff'));
    for (let i = 0; i < 4; i++) {
      const z = -0.012 + i * 0.007;
      parts.push(paint(tube([[s * 0.004, 0.009, z], [s * 0.013, 0.012, z - 0.002], [s * 0.017, 0, z]], 0.0009, 4, 3), '#ffe9d2'));
    }
  }
  return mesh(parts, { roughness: 0.4 });
}

function buildMoray() {
  const rig = glbRig('moray');
  if (rig) {
    const eel = rig.parts.eel;
    const meshes = [];
    eel.traverse((o) => o.isMesh && meshes.push(o));
    const mouth = meshes.find((o) => o.material.name.endsWith('_mouth'));
    const cleaners = [];
    if (mouth) {
      // 아래턱 꼭짓점을 표시해 두면 셰이더(OCEAN_FACE)가 숨 쉬듯 입을 열고 닫음
      mouth.geometry.computeBoundingBox();
      const mb = mouth.geometry.boundingBox;
      const my = (mb.min.y + mb.max.y) / 2;
      for (const o of meshes) {
        const pos = o.geometry.attributes.position;
        const f = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          if (pos.getY(i) < my) f[i * 3] = THREE.MathUtils.smoothstep(mb.max.z + 0.02 - pos.getZ(i), 0, 0.1);
        }
        o.geometry.setAttribute('aFace', new THREE.BufferAttribute(f, 3));
        o.geometry.userData.faceLen = 1.7;
      }
      // 입안과 머리 위를 돌아다니는 청소새우 두 마리
      for (const [x, y, z, ry] of [[0.012, my - 0.004, mb.min.z + 0.012, 0.5], [-0.012, my + 0.098, mb.min.z + 0.1, 2.4]]) {
        const s = cleanerShrimp();
        s.position.set(x, y, z);
        s.rotation.y = ry;
        eel.add(s);
        cleaners.push([s, x, z, ry]);
      }
    }
    return {
      group: rig.group,
      animate(t) {
        eel.rotation.y = Math.sin(t * 0.35) * 0.18;
        eel.rotation.x = Math.sin(t * 1.1) * 0.02;
        cleaners.forEach(([s, x, z, ry], i) => {
          s.position.x = x + Math.sin(t * 0.7 + i * 2) * 0.01;
          s.position.z = z + Math.sin(t * 0.45 + i) * 0.014;
          s.rotation.y = ry + Math.sin(t * 0.6 + i * 3) * 0.7;
          s.rotation.z = Math.sin(t * 5 + i) * 0.05; // 집게발로 콕콕 쪼는 움직임
        });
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

function buildCrab(id = 'crab') {
  const rig = glbRig(id);
  if (rig?.parts.legL0) {
    // 다리 여덟·집게 둘이 따로 움직임. 게는 옆으로 걸으니 오른쪽 옆구리가 가는 쪽(-Z)을 보게 돌려 둠
    const p = rig.parts;
    const crab = rig.group;
    crab.rotation.y = Math.PI / 2;
    const group = new THREE.Group();
    group.add(crab);
    group.scale.setScalar(1.5);
    const claws = {};
    for (const s of ['L', 'R']) {
      const claw = p['claw' + s];
      const pin = p['pinch' + s];
      pin.position.sub(claw.position);
      claw.add(pin);
      claws[s] = { g: claw, pin, sg: s === 'L' ? -1 : 1, ph: s === 'L' ? 0 : Math.PI };
    }
    // 걸음: 왼쪽 0·2, 오른쪽 1·3 다리가 함께 들리고 나머지가 반대 박자
    const legs = [];
    for (const [s, sg] of [['L', -1], ['R', 1]])
      for (let i = 0; i < 4; i++) legs.push({ g: p['leg' + s + i], sg, ph: ((i + (sg > 0 ? 1 : 0)) % 2) * Math.PI + i * 0.3 });
    const meter = gaitMeter();
    let walk = 0;
    let stride = 0;
    let lastT = 0;
    return {
      group,
      shy: 0,
      claws,
      animate(t) {
        const dt = THREE.MathUtils.clamp(t - lastT, 0, 0.1);
        lastT = t;
        walk += (THREE.MathUtils.clamp(meter(group, t) / 0.1, 0, 1.4) - walk) * Math.min(1, dt * 5);
        stride += dt * (1.5 + walk * 10);
        const shy = this.shy;
        for (const L of legs) {
          const q = stride + L.ph;
          const up = Math.max(0, Math.sin(q)) * 0.32 * walk + Math.max(0, Math.sin(t * 0.7 + L.ph * 3)) ** 8 * 0.18 * (1 - walk); // 서 있을 땐 가끔 다리 하나씩 고쳐 디딤
          L.g.rotation.z = L.sg * (up - shy * 0.12); // 겁나면 몸을 낮춤
          L.g.rotation.y = Math.cos(q) * 0.26 * walk;
        }
        crab.position.y = Math.abs(Math.sin(stride)) * 0.006 * walk - shy * 0.012;
        // 집게: 서 있을 땐 번갈아 먹이를 집어 입으로, 겁나면 양쪽 집게를 번쩍 들고 벌려 위협
        const still = Math.max(0, 1 - walk) * (1 - shy);
        for (const s of ['L', 'R']) {
          const C = claws[s];
          const feed = still * THREE.MathUtils.smoothstep(Math.sin(t * 0.8 + C.ph), 0.25, 0.85);
          C.g.rotation.x = shy * 0.85 + feed * 0.22 + Math.sin(t * 0.9 + C.ph) * 0.05 + walk * 0.1;
          C.g.rotation.y = C.sg * (0.28 * feed - 0.55 * shy);
          C.g.rotation.z = -C.sg * shy * 0.25;
          const snip = Math.max(0, Math.sin(t * 5 + C.ph)) * feed * 0.45;
          const wave = shy * (0.35 + 0.25 * Math.sin(t * 7 + C.ph));
          C.pin.rotation.x = Math.max(snip, wave, Math.max(0, Math.sin(t * 0.6 + C.ph * 2)) ** 6 * 0.3);
        }
      }
    };
  }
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

// ================================================================ 남극·강 친구들
// GLB 를 받기 전(또는 못 받았을 때) 잠깐 보이는 단순한 몸
function stub(len, r, color, belly = '#e8e4da') {
  const group = new THREE.Group();
  group.add(mesh([streamlined(len, r, (k) => (k < 0.15 ? 0.4 + k * 4 : k < 0.5 ? 1 : Math.max(0.08, 1 - (k - 0.5) * 1.7)), color, belly)]));
  return { group, animate() {} };
}
const lone = (id, len, r, color, fx, scale = 1) => () => {
  const parts = glbCopy(id);
  if (!parts) return stub(len, r, color);
  const group = new THREE.Group();
  const body = glbMeshGroup(parts, { swimLen: len, ...fx });
  body.scale.setScalar(scale);
  group.add(body);
  return { group, animate() {} };
};
// 여러 마리가 함께 다니는 무리: 저마다 조금씩 오르내림
function pod(id, spots, fx, move) {
  const group = new THREE.Group();
  const list = spots.map(([x, y, z, s = 1], i) => {
    const { group: m, parts } = glbRig(id);
    const bodyFx = { ...fx, phase: i * 1.7 };
    setFx(parts.body, bodyFx);
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    group.add(m);
    return { m, parts, y, z, i, follow: followBody(parts, bodyFx) };
  });
  return {
    group,
    animate(t) {
      for (const o of list) {
        o.m.position.y = o.y + Math.sin(t * 0.5 + o.i * 2.1) * 0.35;
        o.m.position.z = o.z + Math.sin(t * 0.23 + o.i * 1.3) * 0.4;
        o.m.rotation.x = Math.cos(t * 0.5 + o.i * 2.1) * 0.1;
        o.m.rotation.z = Math.sin(t * 0.3 + o.i) * 0.1;
        move?.(o.parts, t + o.i * 1.1);
        if (move) o.follow(this.motion);
      }
    }
  };
}

const flap = (p, a, b) => {
  p.flipR?.rotation.set(0, b, a);
  p.flipL?.rotation.set(0, -b, -a);
};
function buildGentoo() {
  if (!glbNodes.gentoo) return stub(0.75, 0.12, '#17191c', '#f2f4f5');
  return pod('gentoo', [[0, 0, 0], [1.1, -0.35, 0.9], [-1.2, 0.3, 1.2], [0.4, 0.55, 2.2], [-0.7, -0.6, 2.8, 0.92]], { swim: 0.012, swimLen: 0.8, swimFreq: 3, swimAxis: 'y' }, (p, t) =>
    flap(p, Math.sin(t * 3.4) * 0.55, Math.cos(t * 3.4) * 0.2)
  );
}
function buildOrca() {
  if (!glbNodes.orca) return stub(5.6, 0.72, '#101318', '#f3f5f4');
  return pod('orca', [[0, 0, 0], [3.8, -0.8, 2.6, 0.85], [-2.6, 0.5, 4.4, 0.5]], { swim: 0.3, swimLen: 5.6, swimFreq: 1.7, swimAxis: 'y' });
}
function buildWeddellSeal() {
  const rig = glbRig('weddellseal');
  if (!rig) return stub(2.9, 0.5, '#5a5e66', '#cfd0cc');
  const fx = { swim: 0.17, swimLen: 2.9, swimFreq: 1.7 };
  setFx(rig.parts.body, fx);
  const follow = followBody(rig.parts, fx);
  return {
    group: rig.group,
    animate(t) {
      flap(rig.parts, -0.25 + Math.sin(t * 0.8) * 0.16, 0.2);
      follow(this.motion);
      rig.group.rotation.z += Math.sin(t * 0.23) * 0.006; // 느긋하게 몸을 갸웃
    }
  };
}
function buildRiverOtter() {
  const rig = glbRig('riverotter');
  if (!rig) return stub(1.4, 0.1, '#4a3322', '#c9b294');
  const { group, parts: p } = rig;
  const fx = { swim: 0.09, swimLen: 1.5, swimFreq: 3, swimAxis: 'y' };
  setFx(p.body, fx);
  const follow = followBody(p, fx);
  return {
    group,
    animate(t) {
      for (const [k, s, ph] of [['legFR', 1, 0], ['legFL', -1, 2], ['legBR', 1, 3], ['legBL', -1, 5]]) {
        if (!p[k]) continue;
        p[k].rotation.set(0, s * Math.sin(t * 2.6 + ph) * 0.5, -s * (0.35 + Math.cos(t * 2.6 + ph) * 0.25));
      }
      follow(this.motion);
    }
  };
}
const buildSoftshell = (scale) => () => {
  const rig = glbRig('softshell');
  if (!rig) return stub(0.6, 0.18, '#5b5a38', '#ece2c6');
  const { group, parts: p } = rig;
  group.scale.setScalar(scale);
  return {
    group,
    animate(t) {
      for (const [k, s, ph] of [['flipFR', 1, 0], ['flipFL', -1, Math.PI], ['flipBR', 1, Math.PI], ['flipBL', -1, 0]]) {
        if (!p[k]) continue;
        p[k].rotation.y = s * Math.sin(t * 1.9 + ph) * 0.55;
        p[k].rotation.z = -s * Math.cos(t * 1.9 + ph) * 0.25;
      }
    }
  };
};
// 하마: 헤엄치지 않고 강바닥을 천천히 걸어 다님
function buildHippo() {
  const rig = glbRig('hippo');
  if (!rig) return stub(3, 0.65, '#6a5a58', '#c08a80');
  const { group, parts: p } = rig;
  return {
    group,
    animate(t) {
      const walk = THREE.MathUtils.smoothstep(this.motion?.effort.value ?? 1, 0.42, 0.75);
      for (const [k, ph] of [['legFR', 0], ['legFL', Math.PI], ['legBR', Math.PI * 1.5], ['legBL', Math.PI * 0.5]]) if (p[k]) p[k].rotation.x = Math.sin(t * 1.7 + ph) * 0.32 * walk;
      p.body.position.y = Math.abs(Math.sin(t * 1.7)) * 0.05 * walk + Math.sin(t * 0.6) * 0.01;
      p.body.rotation.z = Math.sin(t * 1.7) * 0.025 * walk;
      p.body.rotation.x = Math.sin(t * 0.31) * 0.03;
    }
  };
}
function buildCrocodile() {
  const rig = glbRig('crocodile');
  if (!rig) return stub(3.4, 0.25, '#5f5d38', '#ddd3a4');
  const { group, parts: p } = rig;
  const fx = { swim: 0.3, swimLen: 3.5, swimFreq: 1.4 };
  setFx(p.body, fx);
  const follow = followBody(p, fx);
  return {
    group,
    animate(t) {
      // 다리는 몸 옆에 붙이고 꼬리로만 나아감
      for (const [k, s, ph] of [['legFR', 1, 0], ['legFL', -1, 1], ['legBR', 1, 2], ['legBL', -1, 3]]) {
        if (!p[k]) continue;
        p[k].rotation.set(0, -s * (0.75 + Math.sin(t * 0.7 + ph) * 0.12), -s * 0.25);
      }
      follow(this.motion);
    }
  };
}
function buildManatee() {
  const rig = glbRig('manatee');
  if (!rig) return stub(2.5, 0.42, '#6a6d70', '#e6c2bb');
  const fx = { swim: 0.17, swimLen: 2.5, swimFreq: 1.3, swimAxis: 'y' };
  setFx(rig.parts.body, fx);
  const follow = followBody(rig.parts, fx);
  return {
    group: rig.group,
    animate(t) {
      flap(rig.parts, -0.15 + Math.sin(t * 0.9) * 0.22, Math.cos(t * 0.9) * 0.25);
      follow(this.motion);
    }
  };
}
// 전기뱀장어: 가끔 몸에 푸르스름한 빛이 부드럽게 번졌다 사라짐 (전기는 원래 안 보이지만 느낌을 살림)
function buildElectricEel() {
  const rig = glbRig('electriceel');
  if (!rig) return stub(1.9, 0.07, '#4a4636', '#d8813c');
  setFx(rig.parts.body, { swim: 0.11, swimLen: 1.9, swimFreq: 2.6 });
  const mats = meshMaterials(rig.group);
  for (const m of mats) m.emissive?.set('#59d8ff');
  return {
    group: rig.group,
    animate(t) {
      const k = THREE.MathUtils.smoothstep(Math.sin(t * 0.45), 0.8, 1) * (0.75 + 0.25 * Math.sin(t * 5));
      for (const m of mats) m.emissiveIntensity = k * 0.1;
    }
  };
}
// 참게: 네모진 풀빛 갈색 등딱지에 털장갑 낀 집게 (모델은 따로, 움직임은 게와 같음)
const buildMittenCrab = () => buildCrab('mittencrab');
// 크릴: 분홍빛으로 비치는 작은 새우 떼
function buildKrill() {
  // 새우처럼 휜 몸: 머리가슴 갑각 → 마디진 배 → 꼬리부채, 크고 검은 눈, 가슴다리 바구니
  const pts = [[0, 0.004, -0.034], [0, 0.006, -0.016], [0, 0.004, 0.006], [0, -0.003, 0.026], [0, -0.011, 0.04]];
  const spine = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const body = new THREE.TubeGeometry(spine, 16, 0.0062, 6);
  const pos = body.attributes.position;
  const uv = body.attributes.uv;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const k = uv.getX(i);
    const c = spine.getPointAt(k);
    const shell = k < 0.42;
    const r = shell ? 0.35 + 0.75 * Math.sin(Math.min(1, k / 0.26) * Math.PI / 2) : (0.98 - (k - 0.42) * 1.25) * (1 + 0.1 * Math.cos((k - 0.42) * 65));
    v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(Math.max(0.12, r));
    v.x *= 0.8;
    pos.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z);
  }
  body.computeVertexNormals();
  const parts = [paintBy(body, (x, y, z) => (z < -0.004 && y > 0.004 ? '#e0674f' : Math.sin(z * 900) > 0.55 ? '#d9583f' : y < 0 && z < 0.01 ? '#f6d3bf' : '#f0a08a'))];
  const limb = (a, b, w, color) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], a[1], a[2] - w, ...b, a[0], a[1], a[2] + w, a[0], a[1], a[2] + w, ...b, a[0], a[1], a[2] - w], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
    g.setIndex([0, 1, 2, 3, 4, 5]);
    g.computeVertexNormals();
    return paint(g, color);
  };
  for (const s of [-1, 1]) {
    parts.push(paint(ball(8, 5), '#0a0c12', { pos: [s * 0.0048, 0.0062, -0.0335], scale: [0.0034, 0.0034, 0.0034] }));
    for (let i = 0; i < 6; i++) { // 앞으로 모은 가슴다리
      const z = -0.022 + i * 0.0036;
      parts.push(limb([s * 0.003, 0.001, z], [s * 0.0045, -0.0075, z - 0.004], 0.0007, '#f3b7a0'), limb([s * 0.0045, -0.0072, z - 0.004], [s * 0.002, -0.0125, z - 0.013], 0.0005, '#f8d8c8'));
    }
    for (let i = 0; i < 4; i++) { // 배다리
      const z = 0.006 + i * 0.0062;
      const y = 0 - i * 0.0026;
      parts.push(limb([s * 0.002, y, z], [s * 0.0035, y - 0.0085, z + 0.004], 0.0016, '#ee8a72'));
    }
    parts.push(limb([s * 0.001, -0.0105, 0.038], [s * 0.0075, -0.0165, 0.053], 0.0022, '#e0674f'), limb([0, -0.0105, 0.039], [s * 0.002, -0.018, 0.055], 0.002, '#ee8a72'));
    parts.push(limb([s * 0.0018, 0.0055, -0.034], [s * 0.013, 0.013, -0.062], 0.0005, '#ffd9c6'), limb([s * 0.0018, 0.004, -0.034], [s * 0.008, -0.001, -0.056], 0.0005, '#ffd9c6'));
  }
  return buildSchool(mergeParts(parts), LITE ? 240 : 480, { spread: [3.4, 1.5, 3.4], len: 0.075, freq: 9, amp: 0.004, scale: [1, 1.5], swirl: 0.22, mat: fishMat({ roughness: 0.35 }) });
}
// 남극바다거미: 작은 몸통에 길고 마디진 다리 여덟
function buildSeaSpider() {
  const group = new THREE.Group();
  const col = '#e0872f';
  group.add(mesh([
    paint(ball(10, 8), col, { pos: [0, 0.13, 0], scale: [0.02, 0.018, 0.045] }),
    paint(new THREE.ConeGeometry(0.014, 0.06, 8), '#c76a20', { pos: [0, 0.128, -0.065], rot: [-Math.PI / 2, 0, 0] }),
    paint(ball(6, 5), '#2a1408', { pos: [0, 0.152, -0.015], scale: [0.005, 0.005, 0.005] })
  ], { roughness: 0.55 }));
  const legs = [];
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.015, 0.13, -0.03 + i * 0.02);
      const a = (i - 1.5) * 0.5;
      const at = (r, y) => [s * Math.cos(a) * r, y, Math.sin(a) * r];
      leg.add(mesh([
        paint(tube([at(0, 0), at(0.06, 0.03), at(0.13, 0.05), at(0.2, 0.0), at(0.26, -0.08), at(0.29, -0.13)], 0.006, 22, 6), col),
        ...[at(0.06, 0.03), at(0.13, 0.05), at(0.2, 0.0)].map((q) => paint(ball(6, 5), '#f4b46a', { pos: q, scale: [0.009, 0.009, 0.009] }))
      ], { roughness: 0.55 }));
      group.add(leg);
      legs.push([leg, i * 1.7 + (s > 0 ? 0 : 2.4)]);
    }
  group.scale.setScalar(1.3);
  return {
    group,
    animate(t) {
      for (const [leg, ph] of legs) {
        leg.rotation.y = Math.sin(t * 0.9 + ph) * 0.16;
        leg.rotation.z = Math.cos(t * 0.9 + ph) * 0.05;
      }
    }
  };
}
// 빗해파리: 투명한 몸에 빗살 여덟 줄이 무지개색으로 흘러내리듯 반짝임
function buildCombJelly() {
  const group = new THREE.Group();
  const N = 16;
  const rad = (v) => 0.095 * Math.pow(Math.sin(Math.PI * (0.06 + v * 0.86)), 0.75) * (0.85 + v * 0.35);
  const pts = Array.from({ length: 21 }, (_, i) => new THREE.Vector2(rad(i / 20), 0.15 - (i / 20) * 0.3));
  const bellGeo = paint(new THREE.LatheGeometry(pts, 28), '#e9fbff');
  const pos = [];
  const idx = [];
  const rows = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (let i = 0; i <= N; i++) {
      const v = 0.08 + (i / N) * 0.8;
      for (const s of [-1, 1]) {
        const r = rad(v) * 1.02;
        const w = (0.007 * s) / Math.max(r, 0.02);
        pos.push(Math.cos(a + w) * r, 0.15 - v * 0.3, Math.sin(a + w) * r);
        rows.push(v * 5 + k * 0.13);
      }
      if (i < N) {
        const b = k * (N + 1) * 2 + i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
  }
  const comb = new THREE.BufferGeometry();
  comb.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const col = new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3);
  comb.setAttribute('color', col);
  comb.setIndex(idx);
  const bellMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.26, roughness: 0.12, depthWrite: false, side: THREE.DoubleSide, emissive: 0x9bdcf0, emissiveIntensity: 0.22 });
  const combMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const list = [];
  for (let j = 0; j < 6; j++) {
    const m = new THREE.Group();
    m.add(new THREE.Mesh(bellGeo, bellMat), new THREE.Mesh(comb, combMat));
    m.position.set(Math.cos(j * 2.4) * (0.4 + j * 0.3), Math.sin(j * 1.7) * 0.9, Math.sin(j * 2.4) * (0.4 + j * 0.3));
    m.scale.setScalar(1.1 + (j % 3) * 0.35);
    m.rotation.set(j * 0.3, j, j * 0.2 - 0.4);
    group.add(m);
    list.push([m, m.position.y, j]);
  }
  const c = new THREE.Color();
  return {
    group,
    animate(t) {
      for (let i = 0; i < rows.length; i++) {
        const f = (((rows[i] - t * 0.55) % 1) + 1) % 1;
        c.setHSL(f, 1, 0.55);
        col.setXYZ(i, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
      for (const [m, y, j] of list) {
        m.position.y = y + Math.sin(t * 0.35 + j) * 0.25;
        m.rotation.z = j * 0.2 - 0.4 + Math.sin(t * 0.2 + j) * 0.3;
        m.rotation.y = j + t * 0.08;
      }
    }
  };
}
const riverSchool = (id, count, color, opts) => () => buildSchool(glbCopy(id) || mergeParts([streamlined(opts.len, opts.len * 0.14, (k) => Math.sin(Math.PI * Math.min(1, k * 0.9 + 0.08)), color, '#eeeeee')]), Math.round(count * (LITE ? 0.6 : 1)), opts);

// 제주 해녀: 몸통 + 어깨·엉덩이 관절에서 움직이는 팔·다리 (모델이 아직이면 parts 없이 빈 무리 → 사건 쪽 간단한 모델을 씀)
function buildHaenyeo() {
  const rig = glbRig('haenyeo');
  if (!rig) return { group: new THREE.Group(), parts: null, animate() {} };
  return { group: rig.group, parts: rig.parts, animate() {} };
}

export const CREATURE_BUILDERS = {
  haenyeo: buildHaenyeo,
  gentoo: buildGentoo,
  weddellseal: buildWeddellSeal,
  orca: buildOrca,
  krill: buildKrill,
  icefish: lone('icefish', 0.45, 0.05, '#a9b9bd', { swim: 0.015, swimFreq: 3 }),
  seaspider: buildSeaSpider,
  combjelly: buildCombJelly,
  carp: lone('carp', 0.75, 0.11, '#a8893f', { swim: 0.045, swimFreq: 3.6 }),
  mandarinfish: lone('mandarinfish', 0.5, 0.08, '#c89a44', { swim: 0.025, swimFreq: 4 }, 1.15),
  catfish: lone('catfish', 0.85, 0.08, '#4a4930', { swim: 0.08, swimFreq: 3 }),
  palechub: riverSchool('palechub', 90, '#6f9f9c', { spread: [2.6, 1.0, 2.6], len: 0.16, freq: 12, amp: 0.011, scale: [0.85, 1.2], swirl: 0.35 }),
  softshell: buildSoftshell(0.85),
  nilesoftshell: buildSoftshell(1.7),
  riverotter: buildRiverOtter,
  mittencrab: buildMittenCrab,
  hippo: buildHippo,
  crocodile: buildCrocodile,
  nileperch: lone('nileperch', 1.7, 0.26, '#8d999e', { swim: 0.09, swimFreq: 2.4 }),
  tilapia: riverSchool('tilapia', 26, '#7f877a', { spread: [2.4, 1.0, 2.4], len: 0.4, freq: 6, amp: 0.02, scale: [0.7, 1.15], swirl: 0.25 }),
  // 이벤트용(도감에는 안 나옴): 엄마 틸라피아 한 마리와 그 둘레를 따라다니는 아기 떼
  tilapiamom: riverSchool('tilapia', 1, '#7f877a', { spread: [0.001, 0.001, 0.001], len: 0.4, freq: 6, amp: 0.02, scale: [1.3, 1.3], swirl: 0 }),
  tilapiababy: riverSchool('tilapia', 16, '#8d9585', { spread: [0.45, 0.2, 0.45], len: 0.4, freq: 14, amp: 0.02, scale: [0.13, 0.19], swirl: 0.7 }),
  elephantfish: lone('elephantfish', 0.6, 0.07, '#5d534b', { swim: 0.03, swimFreq: 4 }),
  boto: () => (glbNodes.boto ? pod('boto', [[0, 0, 0], [1.7, -0.5, 1.6, 0.8]], { swim: 0.14, swimLen: 2.3, swimFreq: 3, swimAxis: 'y' }) : stub(2.3, 0.26, '#d98f90', '#f6c3bd')),
  manatee: buildManatee,
  piranha: riverSchool('piranha', 28, '#7a6660', { spread: [2, 0.9, 2], len: 0.28, freq: 8, amp: 0.014, scale: [0.8, 1.15], swirl: 0.3 }),
  arapaima: lone('arapaima', 2.4, 0.2, '#56624f', { swim: 0.2, swimFreq: 1.8 }),
  cardinaltetra: riverSchool('cardinaltetra', 170, '#3aa8d0', { spread: [1.5, 0.7, 1.5], len: 0.08, freq: 14, amp: 0.005, scale: [0.9, 1.3], swirl: 0.3 }),
  motoro: () => buildRay({ id: 'motoro', span: 0.64, length: 0.66, color: '#7a613c', spot: '#f0a63a', spotK: 0.8, round: true, tail: 0.42, scale: 1.4 }),
  electriceel: buildElectricEel,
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
  stingray: () => buildRay({ id: 'stingray', span: 0.6, length: 0.56, color: '#b08a52', spot: '#2563eb', spotK: 0.75, round: true, tail: 0.5, scale: 1.2, ripple: 0.028 }),
  eagleray: () => buildRay({ id: 'eagleray', span: 2.4, length: 1.2, color: '#2a2f3a', spot: '#f8fafc', spotK: 0.8, tail: 2.6 }),
  batray: () => buildRay({ id: 'batray', span: 1.5, length: 0.9, color: '#3a3530', tail: 1.2 }),
  moray: buildMoray,
  gardeneel: buildGardenEels,
  cuttlefish: buildCuttlefish,
  squid: buildSquid,
  nudibranch: buildNudibranch,
  crab: () => buildCrab(),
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
