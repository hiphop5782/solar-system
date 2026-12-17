import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 다이버 바닷속 생물 절차적 모델. 모든 모델은 -Z 방향이 앞이고 단위는 m 입니다.
// 각 build 함수는 { group, animate(t) } 를 돌려줍니다.
// 메시의 userData.fx 에 흔들림(sway)·헤엄(swim) 값을 적어 두면 ocean.js 가 셰이더로 움직입니다.

const tmpColor = new THREE.Color();
const tmpMatrix = new THREE.Matrix4();

// ---------- 공용 셰이더: 물결 빛(caustics) + 해초 흔들림 + 물고기 몸 흔들기 ----------
export function patchOceanMaterial(mat, shared, fx = {}) {
  if (mat.userData.oceanPatched) return mat;
  mat.userData.oceanPatched = true;
  const sway = fx.sway || 0;
  const swim = fx.swim || 0;
  const swimY = fx.swimAxis === 'y' ? 1 : 0;
  const flags = `#define OCEAN_SWAY ${sway > 0 ? 1 : 0}\n#define OCEAN_SWIM ${swim > 0 ? 1 : 0}\n#define OCEAN_SWIM_Y ${swimY}\n`;
  mat.customProgramCacheKey = () => `ocean-${sway > 0}-${swim > 0}-${swimY}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uCaustic = shared.uCaustic;
    shader.uniforms.uSway = { value: sway };
    shader.uniforms.uSwayH = { value: fx.swayH || 1 };
    shader.uniforms.uSwim = { value: swim };
    shader.uniforms.uSwimLen = { value: fx.swimLen || 1 };
    shader.uniforms.uSwimFreq = { value: fx.swimFreq || 8 };
    shader.uniforms.uCausticK = { value: fx.caustic ?? 1 };
    shader.vertexShader = flags + shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime; uniform float uSway; uniform float uSwayH; uniform float uSwim; uniform float uSwimLen; uniform float uSwimFreq;
        varying vec3 vOceanW; varying float vOceanUp;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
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
            transformed.x += sin(uTime * 1.3 + oPh) * uSway * oH;
            transformed.z += cos(uTime * 1.05 + oPh * 1.7) * uSway * 0.7 * oH;
          #endif
          #if OCEAN_SWIM
            float oT = clamp(position.z / uSwimLen + 0.25, 0.0, 1.0);
            float oWave = sin(uTime * uSwimFreq - position.z / uSwimLen * 4.0 + oId * 1.7) * uSwim * oT * oT;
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
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime; uniform float uCaustic; uniform float uCausticK;
        varying vec3 vOceanW; varying float vOceanUp;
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
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float oC = oceanCaustic(vOceanW.xz * 1.15) * uCaustic * uCausticK
          * smoothstep(-0.35, 0.75, vOceanUp) * exp(vOceanW.y / 16.0);
        totalEmissiveRadiance += (diffuseColor.rgb * 0.9 + vec3(0.22, 0.28, 0.28)) * oC;`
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

// 무리: 여러 마리가 무리 중심 주위에서 함께 움직임
function buildSchool(geo, count, { spread = [2.5, 1.2, 2.5], len = 0.3, freq = 9, amp = 0.05, scale = [0.8, 1.25], mat = fishMat(), swirl = 0.35 } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, count);
  im.frustumCulled = false;
  im.userData.fx = { swim: amp, swimLen: len, swimFreq: freq };
  const seeds = Array.from({ length: count }, () => {
    const u = Math.random() * Math.PI * 2;
    const v = Math.acos(2 * Math.random() - 1);
    const r = Math.cbrt(Math.random());
    return {
      x: Math.sin(v) * Math.cos(u) * r * spread[0],
      y: Math.cos(v) * r * spread[1],
      z: Math.sin(v) * Math.sin(u) * r * spread[2],
      a: Math.random() * Math.PI * 2,
      s: THREE.MathUtils.lerp(scale[0], scale[1], Math.random())
    };
  });
  const d = new THREE.Object3D();
  const group = new THREE.Group();
  group.add(im);
  return {
    group,
    animate(t) {
      for (let i = 0; i < count; i++) {
        const f = seeds[i];
        const sx = Math.sin(t * swirl + f.a) * 0.5;
        d.position.set(f.x + sx, f.y + Math.sin(t * 0.7 + f.a * 3) * 0.25, f.z + Math.cos(t * swirl * 0.8 + f.a) * 0.5);
        d.rotation.set(Math.sin(t * 0.5 + f.a) * 0.08, Math.cos(t * swirl + f.a) * 0.35, 0);
        d.scale.setScalar(f.s);
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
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
    const m = new THREE.Mesh(i === 0 ? geo : geo.clone(), mat);
    m.userData.fx = { swim: 0.018, swimLen: 0.2, swimFreq: 14 };
    m.scale.setScalar(i === 0 ? 1.25 : 0.85);
    group.add(m);
    fish.push([m, i * 2.1]);
  }
  return {
    group,
    animate(t) {
      for (const [m, ph] of fish) {
        const a = t * 0.5 + ph;
        m.position.set(Math.cos(a) * 0.55, 0.55 + Math.sin(t * 0.9 + ph) * 0.15, Math.sin(a) * 0.55);
        m.rotation.y = -a;
      }
    }
  };
}

function buildBlueTang() {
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
  return buildSchool(geo, 3, { spread: [1.4, 0.4, 1.4], len: 0.65, freq: 6, amp: 0.05, swirl: 0.25 });
}

function buildReefShark() {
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
  return buildSchool(geo, 140, { spread: [4, 2, 4], len: 0.15, freq: 14, amp: 0.015, scale: [0.85, 1.2], swirl: 0.3 });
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
  group.add(single(geo, { swim: 0.05, swimLen: 0.95, swimFreq: 4 }));
  return { group, animate() {} };
}

function buildOctopus() {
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
  const body = mesh(parts, { roughness: 0.5 });
  const fin = mesh([paint(finGeo([[0, 0], [0.05, 0.03], [0.04, 0.08], [0, 0.07]], 0.006), '#fde68a', { rot: [0, Math.PI / 2, 0], pos: [0, 0.26, 0.07] })]);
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
      fin.scale.x = 1 + Math.sin(t * 20) * 0.3;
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
  group.add(single(geo, { swim: 0.025, swimLen: 0.32, swimFreq: 9 }, { emissive: 0x5a1e00, emissiveIntensity: 0.3 }));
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
  return buildSchool(geo, 260, {
    spread: [3.2, 1.8, 3.2],
    len: 0.2,
    freq: 16,
    amp: 0.012,
    scale: [0.9, 1.15],
    swirl: 0.8,
    mat: fishMat({ metalness: 0.6, roughness: 0.25 })
  });
}

function buildSeaLion() {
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
  group.add(single(geo, { swim: 0.14, swimLen: 1.5, swimFreq: 3 }));
  return { group, animate() {} };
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
  leopardshark: buildLeopardShark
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
      m.dispose();
    }
  });
}
