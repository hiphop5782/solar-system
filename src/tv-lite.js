// 📺 TV·저사양(lite=1) 전용 가볍게 그리기 (클로드): 화질은 두고 '안 보이는 일'만 줄임
//  1) 조명 계산을 모바일용 근사식으로, 꺼진 조명은 건너뜀            → installLiteShading()
//  2) 픽셀마다 계산하던 노이즈를 미리 만든 무늬 한 장에서 읽음          → liteNoise, LITE_NOISE_GLSL
//  3) 화면 밖은 빼고, 멀어서 작게 보이는 나무·다리는 단순한 모양으로 그림 → createDetailManager()
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TV_BROWSER } from './tv-remote.js?v=376';

export const LITE = TV_BROWSER;

// ---------- 1) 조명 ----------
let shadingInstalled = false;
export function installLiteShading() {
  if (!LITE || shadingInstalled) return;
  shadingInstalled = true;
  const C = THREE.ShaderChunk;
  const swap = (name, from, to) => {
    if (C[name]?.includes(from)) C[name] = C[name].replace(from, to);
    else console.warn('[tv-lite] 셰이더 조각이 바뀜:', name);
  };
  // 직접광 반짝임: GGX 대신 결과가 거의 같은 모바일 근사식
  swap(
    'lights_physical_pars_fragment',
    'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
    `#if defined( USE_IRIDESCENCE ) || defined( USE_ANISOTROPY )
    reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
  #else
    vec3 lH = normalize( directLight.direction + geometryViewDir );
    float lNH = saturate( dot( geometryNormal, lH ) );
    float lLH = saturate( dot( directLight.direction, lH ) );
    float lA = material.roughness * material.roughness;
    float lA2 = lA * lA;
    float lD = lNH * lNH * ( lA2 - 1.0 ) + 1.00001;
    reflectedLight.directSpecular += irradiance * material.specularColor * ( RECIPROCAL_PI * lA2 / ( lD * lD * max( 0.1, lLH * lLH ) * ( lA * 4.0 + 2.0 ) ) );
  #endif`
  );
  // 꺼진 점조명(낮의 야간 조명 등)과 빛이 닿지 않는 곳은 계산하지 않음
  swap(
    'lights_fragment_begin',
    `getPointLightInfo( pointLight, geometryPosition, directLight );`,
    `directLight.visible = pointLight.color.r + pointLight.color.g + pointLight.color.b > 0.0;
    if ( directLight.visible ) getPointLightInfo( pointLight, geometryPosition, directLight );
    if ( directLight.visible ) {`
  );
  swap(
    'lights_fragment_begin',
    `RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`,
    `RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }`
  );
  // 거친 면에 비친 하늘은 어차피 뿌예서, 이미 읽은 둘레 빛으로 대신함
  swap(
    'lights_fragment_maps',
    'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
    `#ifdef STANDARD
      if ( material.roughness > 0.6 ) radiance += iblIrradiance * RECIPROCAL_PI;
      else
    #endif
    radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );`
  );
}

// ---------- 2) 노이즈 · 물무늬 ----------
// 이어 붙여도 이음새 없는 무늬 한 장: R·G = 겹친 노이즈의 기울기, B = 겹친 노이즈(fbm), A = 노이즈. 처음 한 번만 그림
const CELLS = 64;
const FULL_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export const liteNoise = { value: null };
export const liteCaustic = { value: null };
let quad = null;
let gpu = null;
function paint(target, material) {
  if (!quad) {
    quad = { scene: new THREE.Scene(), cam: new THREE.Camera(), mesh: new THREE.Mesh(new THREE.PlaneGeometry(2, 2)) };
    quad.mesh.frustumCulled = false;
    quad.scene.add(quad.mesh);
  }
  quad.mesh.material = material;
  const prev = gpu.getRenderTarget();
  gpu.setRenderTarget(target);
  gpu.render(quad.scene, quad.cam);
  gpu.setRenderTarget(prev);
}
const tile = (size) =>
  new THREE.WebGLRenderTarget(size, size, {
    depthBuffer: false, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter
  });

export function installLite(renderer) {
  if (!LITE) return;
  gpu = renderer;
  installLiteShading();
  // 반투명한 양면(지느러미·유리)은 앞뒤를 따로 두 번 그리고 그때마다 재질을 새로 맞추는데, 한 번에 그림
  Object.defineProperty(THREE.Material.prototype, 'forceSinglePass', { configurable: true, get: () => true, set() {} });
  const rt = tile(1024);
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: FULL_VERT,
    fragmentShader: `
      varying vec2 vUv;
      float h(vec2 p, float n) { p = mod(p, n); return fract(sin(dot(p, vec2(12.71, 31.17))) * 4375.85453); }
      float n2(vec2 p, float n) {
        vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i, n), h(i + vec2(1, 0), n), u.x), mix(h(i + vec2(0, 1), n), h(i + vec2(1, 1), n), u.x), u.y);
      }
      float fb(vec2 p) { return n2(p, ${CELLS}.0) * 0.55 + n2(p * 2.0 + 7.0, ${CELLS * 2}.0) * 0.30 + n2(p * 4.0 + 19.0, ${CELLS * 4}.0) * 0.15; }
      void main() {
        vec2 p = vUv * ${CELLS}.0;
        float e = 0.06;
        vec2 g = vec2(fb(p + vec2(e, 0)) - fb(p - vec2(e, 0)), fb(p + vec2(0, e)) - fb(p - vec2(0, e))) / (2.0 * e);
        gl_FragColor = vec4(0.5 + g / 6.0, fb(p), n2(p, ${CELLS}.0));
      }`
  });
  paint(rt, mat);
  mat.dispose();
  liteNoise.value = rt.texture;
}
export const LITE_NOISE_GLSL = /* glsl */ `
  #ifndef LITE_NOISE
  #define LITE_NOISE
  uniform sampler2D uLiteNoise;
  float liteNoise2(vec2 p) { return texture2D(uLiteNoise, p / ${CELLS}.0).a; }
  float liteFbm2(vec2 p) { return texture2D(uLiteNoise, p / ${CELLS}.0).b; }
  vec2 liteGrad2(vec2 p) { return (texture2D(uLiteNoise, p / ${CELLS}.0).rg - 0.5) * 6.0; }
  #endif
`;

// 바닷속 물무늬(커스틱): 예전엔 모든 픽셀이 같은 식을 계산함 → 16m 짜리 무늬 한 장만 매 프레임 그려 모두가 읽음
export const CAUSTIC_TILE = 18.4; // oceanCaustic 좌표(= 세상 좌표 x 1.15) 기준 한 장의 크기
let caustic = null;
export function updateLiteCaustic(time) {
  if (!gpu) return;
  if (!caustic) {
    caustic = {
      rt: tile(256),
      mat: new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false, toneMapped: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: FULL_VERT,
        fragmentShader: `
          varying vec2 vUv; uniform float uTime;
          float ca(vec2 p) {
            float v = 0.0;
            for (int i = 0; i < 3; i++) {
              p += vec2(sin(p.y * 1.1 + uTime * 0.9), cos(p.x * 1.2 - uTime * 0.75)) * 0.8;
              p = mat2(0.8, 0.6, -0.6, 0.8) * p;
              v += 1.0 - abs(sin(p.x) * cos(p.y * 0.9));
            }
            return pow(v / 3.0, 5.0);
          }
          void main() {
            // 가장자리 20% 는 반대편 무늬와 섞어 이음새를 없앰
            float P = ${CAUSTIC_TILE};
            vec2 p = vUv * P;
            vec2 k = smoothstep(0.8, 1.0, vUv);
            float a = mix(ca(p), ca(p - vec2(P, 0.0)), k.x);
            if (k.y > 0.0) a = mix(a, mix(ca(p - vec2(0.0, P)), ca(p - vec2(P)), k.x), k.y);
            gl_FragColor = vec4(a, a, a, 1.0);
          }`
      })
    };
    liteCaustic.value = caustic.rt.texture;
  }
  caustic.mat.uniforms.uTime.value = time;
  paint(caustic.rt, caustic.mat);
}

// ---------- 3) 화면 밖 빼기 · 거리별 단순화 ----------
const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const vertOf = (g) => (g.index ? (i) => g.index.array[i] : (i) => i);

// 고른 삼각형(꼭짓점 번호 3개씩)만으로 새 지오메트리. shape(v, out) 이 있으면 자리를 바꿈
function pickTriangles(g, tris, shape) {
  const map = new Map();
  const order = [];
  const index = new Uint32Array(tris.length);
  for (let i = 0; i < tris.length; i++) {
    let k = map.get(tris[i]);
    if (k === undefined) {
      map.set(tris[i], (k = order.length));
      order.push(tris[i]);
    }
    index[i] = k;
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    if (a.isInterleavedBufferAttribute) return null;
    const n = a.itemSize;
    const arr = new a.array.constructor(order.length * n);
    for (let i = 0; i < order.length; i++) for (let c = 0; c < n; c++) arr[i * n + c] = a.array[order[i] * n + c];
    out.setAttribute(name, new THREE.BufferAttribute(arr, n, a.normalized));
  }
  if (shape) {
    const p = out.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < order.length; i++) {
      v.fromBufferAttribute(p, i);
      shape(order[i], v);
      p.setXYZ(i, v.x, v.y, v.z);
    }
  }
  out.setIndex(new THREE.BufferAttribute(order.length < 65536 ? new Uint16Array(index) : index, 1));
  return out;
}

// 떨어진 조각(잎·가지·산호 갈래)마다 번호를 매김. 같은 자리의 꼭짓점은 이어진 것으로 봄
function components(g) {
  const p = g.attributes.position;
  const parent = new Int32Array(p.count).map((_, i) => i);
  const find = (a) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    const j = seen.get(k);
    if (j === undefined) seen.set(k, i);
    else parent[find(i)] = find(j);
  }
  const at = vertOf(g);
  const n = triCount(g) * 3;
  for (let i = 0; i < n; i += 3) {
    const a = find(at(i));
    parent[find(at(i + 1))] = a;
    parent[find(at(i + 2))] = a;
  }
  const comps = new Map();
  for (let i = 0; i < n; i += 3) {
    const r = find(at(i));
    if (!comps.has(r)) comps.set(r, []);
    comps.get(r).push(at(i), at(i + 1), at(i + 2));
  }
  return { comps: [...comps.values()], find };
}

// 조각이 많은 모양(나무·풀·산호). 납작한 조각(잎사귀 판)은 솎아 내고 남은 것을 조금 키워 풍성함을 지키고,
// 둥근 덩어리(줄기·잎 뭉치)는 자리와 크기를 그대로 두고 조각 안에서만 면 수를 줄임
function thin(g, keep, div) {
  const { comps, find } = components(g);
  if (comps.length < 8) return null;
  const p = g.attributes.position;
  const [A, B, C] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const info = comps.map((t) => {
    const c = new THREE.Vector3();
    const box = new THREE.Box3();
    for (const v of t) {
      c.add(A.fromBufferAttribute(p, v));
      box.expandByPoint(A);
    }
    c.divideScalar(t.length);
    const sum = new THREE.Vector3();
    let area = 0;
    for (let i = 0; i < t.length; i += 3) {
      A.fromBufferAttribute(p, t[i]);
      B.fromBufferAttribute(p, t[i + 1]).sub(A);
      C.fromBufferAttribute(p, t[i + 2]).sub(A);
      B.cross(C);
      sum.add(B);
      area += B.length();
    }
    const d = box.getSize(new THREE.Vector3());
    const dims = d.toArray().sort((a, b) => a - b);
    return { t, c, size: d.length(), long: dims[2] > dims[1] * 1.7, sheet: sum.length() > area * 0.5 }; // long: 줄기·가지
  });
  const tall = Math.max(...info.map((x) => x.size)); // 잔가지는 멀리서 줄이고 줄기만 그대로 둠
  for (const x of info) x.long = x.long && x.size > tall * (keep < 0.6 ? 0.55 : 0.2);
  const sheets = info.filter((x) => x.sheet);
  const grow = Math.min(1.35, Math.sqrt(1 / keep));
  const centers = new Map();
  const tris = [];
  for (const x of info) if (!x.sheet) for (const v of x.long ? x.t : clusterIndex(p.array, null, x.t, x.size / div)) tris.push(v);
  let acc = 0.5;
  for (const x of sheets) {
    acc += keep;
    if (acc < 1) continue;
    acc -= 1;
    tris.push(...x.t);
    centers.set(find(x.t[0]), x.c);
  }
  return tris.length ? pickTriangles(g, tris, (v, pos) => {
    const c = centers.get(find(v));
    if (c) pos.sub(c).multiplyScalar(grow).add(c);
  }) : null;
}

// 이어진 덩어리(바위·다리·땅): 한 칸에 모인 꼭짓점을 하나로 합침. 면 방향이 다르면 따로 둠
// (별도 스레드에서도 쓰므로 바깥 변수를 쓰지 않음)
function clusterIndex(pos, nrm, tris, cell, keepLong = false) {
  const gap = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  const rep = new Map();
  const cache = new Map();
  const of = (v) => {
    let r = cache.get(v);
    if (r !== undefined) return r;
    const j = v * 3;
    let face = 0;
    if (nrm) for (let i = 0, k = 1; i < 3; i++, k *= 3) face += (nrm[j + i] > 0.5 ? 1 : nrm[j + i] < -0.5 ? 2 : 0) * k;
    const k = `${Math.round(pos[j] / cell)},${Math.round(pos[j + 1] / cell)},${Math.round(pos[j + 2] / cell)},${face}`;
    r = rep.get(k);
    if (r === undefined) rep.set(k, (r = v));
    cache.set(v, r);
    return r;
  };
  const out = [];
  for (let i = 0; i < tris.length; i += 3) {
    const a = of(tris[i]);
    const b = of(tris[i + 1]);
    const c = of(tris[i + 2]);
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
    else if (keepLong && Math.max(gap(tris[i], tris[i + 1]), gap(tris[i + 1], tris[i + 2]), gap(tris[i], tris[i + 2])) > cell * 2.5) out.push(tris[i], tris[i + 1], tris[i + 2]); // 첨탑·난간처럼 가늘고 긴 것은 사라지지 않게 그대로
  }
  return out;
}
function cluster(g, cell) {
  const n = triCount(g) * 3;
  const at = vertOf(g);
  const nrm = g.attributes.normal;
  const tris = new Uint32Array(n);
  for (let i = 0; i < n; i++) tris[i] = at(i);
  const out = clusterIndex(g.attributes.position.array, nrm && nrm.array instanceof Float32Array ? nrm.array : null, tris, cell);
  return out.length ? pickTriangles(g, out) : null;
}

const lowCache = new WeakMap();
// 심은 것(나무·산호·바위) 하나의 중간·먼 모양
function lowShapes(g) {
  if (lowCache.has(g)) return lowCache.get(g);
  const n = triCount(g);
  const r = g.boundingSphere?.radius ?? (g.computeBoundingSphere(), g.boundingSphere.radius);
  const make = (keep, div) => {
    if (n < 24) return null;
    const low = thin(g, keep, div / 3) || (g.attributes.uv ? null : cluster(g, (r * 2) / div));
    return low && triCount(low) < n * 0.75 ? low : null;
  };
  const mid = make(0.7, 13);
  const far = make(0.45, 6);
  const best = far || mid || g;
  // 산호·바위처럼 무늬 없는 것은 콩알만 하게 보일 때 한 단계 더 단순하게
  const dot = g.attributes.uv || n < 60 ? null : cluster(g, (r * 2) / 4);
  let last = dot && triCount(dot) >= 8 && triCount(dot) < triCount(best) * 0.7 ? dot : best;
  if (last === best && !g.attributes.uv && triCount(best) > 100) last = thin(g, 0.2, 1.4) || best; // 가는 가지·풀: 콩알만 할 땐 다섯에 하나만
  const out = [g, mid || g, best, last];
  lowCache.set(g, out);
  return out;
}

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _frustum = new THREE.Frustum();
const _view = new THREE.Matrix4();
const FULL_PX = 120; // 화면에서 이보다 크게 보이면 원래 모양
const MID_PX = 42;
const DOT_PX = 20;
const MIN_PX = 1.2;

const LOD = [4.5, 1.4]; // 먼 구역에서 꼭짓점을 합치는 칸 크기

// 별도 스레드에서 도는 일: 큰 메시의 삼각형을 구역별로 나누고 구역마다 단순한 목록도 만듦
function chopJob({ id, pos, nrm, index, min, max, cells }) {
  const n = index ? index.length : pos.length / 3;
  const sx = Math.max(1e-3, max[0] - min[0]);
  const sz = Math.max(1e-3, max[1] - min[1]);
  const want = Math.min(12, Math.max(2, Math.round(n / 27000)));
  const nx = Math.max(1, Math.min(want, Math.round(Math.sqrt((want * sx) / sz))));
  const nz = Math.max(1, Math.round(want / nx));
  const bins = Array.from({ length: nx * nz }, () => []);
  for (let i = 0; i + 2 < n; i += 3) {
    const [u, v, w] = index ? [index[i], index[i + 1], index[i + 2]] : [i, i + 1, i + 2];
    const cx = Math.min(nx - 1, Math.max(0, Math.floor((((pos[u * 3] + pos[v * 3] + pos[w * 3]) / 3 - min[0]) / sx) * nx)));
    const cz = Math.min(nz - 1, Math.max(0, Math.floor((((pos[u * 3 + 2] + pos[v * 3 + 2] + pos[w * 3 + 2]) / 3 - min[1]) / sz) * nz)));
    bins[cz * nx + cx].push(u, v, w);
  }
  const Idx = pos.length / 3 < 65536 ? Uint16Array : Uint32Array;
  const parts = [];
  for (const tris of bins) {
    if (!tris.length) continue;
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const v of tris) {
      for (let c = 0; c < 3; c++) {
        box[c] = Math.min(box[c], pos[v * 3 + c]);
        box[c + 3] = Math.max(box[c + 3], pos[v * 3 + c]);
      }
    }
    const low = cells.map((cell) => {
      if (tris.length < 7500) return null;
      const t = clusterIndex(pos, nrm, tris, cell, true);
      return t.length && t.length < tris.length * 0.8 ? new Idx(t) : null;
    });
    parts.push({ box, index: [new Idx(tris), ...low] });
  }
  return { id, parts };
}
let worker = null;
let jobId = 0;
const jobs = new Map();
function send(msg, done) {
  try {
    if (!worker) {
      const src = `${clusterIndex}\n${chopJob}\n${fitJob}\nonmessage = (e) => { if (e.data.fit) { const f = fitJob(e.data); return postMessage(f, [f.parts.buffer]); } const r = chopJob(e.data); postMessage(r, r.parts.flatMap((p) => p.index.filter(Boolean).map((a) => a.buffer))); };`;
      worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      worker.onmessage = ({ data }) => {
        jobs.get(data.id)?.(data.parts);
        jobs.delete(data.id);
      };
    }
    worker.postMessage(msg);
    jobs.set(msg.id, done);
    return true;
  } catch {
    return false; // 별도 스레드를 못 쓰는 기기: 원래 모양 그대로 그림
  }
}

export function createDetailManager({ camera }) {
  const planted = []; // 나누어 그리는 InstancedMesh
  const split = []; // 구역으로 쪼갠 큰 메시
  const batches = []; // 재질이 같은 작은 메시를 합친 것
  const still = new Map(); // 합칠 후보: 물체 → { 자리, 그대로 있던 횟수 }
  const queue = [];
  const watched = new WeakMap();
  let frame = 0;
  let turn = 0;
  let pxK = 1;
  let haze = Infinity; // 이보다 멀면 안개(물빛)에 다 묻힘
  let pxL = 1; // 심은 것의 모양을 고를 때 쓰는 크기 (바다는 삼각형이 너무 많아 일찍 단순하게)

  // 원래 물체는 화면 카메라에만 안 보이게 함: 충돌·높이 계산(레이캐스트)은 원래 모양으로 그대로
  const conceal = (o) => {
    o.layers.test = (l) => l !== camera.layers && THREE.Layers.prototype.test.call(o.layers, l);
    o.userData.tvDone = true;
    // 안 보이는 원본의 자리 계산은 여덟 번에 한 번만 (움직이기 시작하면 그때 알아챔)
    const slot = o.id % 8;
    o.updateMatrixWorld = function (force) {
      if (force || frame % 8 === slot) THREE.Object3D.prototype.updateMatrixWorld.call(this, force);
    };
  };
  const reveal = (o) => {
    delete o.layers.test;
    delete o.updateMatrixWorld;
    delete o.userData.tvDone;
    o.userData.tvSkip = true; // 움직이거나 바뀌는 것이었음: 다시 손대지 않음
  };
  const extra = (o) => {
    o.userData.noCollision = true;
    o.userData.tvPart = true;
    o.raycast = () => {};
    o.matrixAutoUpdate = false;
    return o;
  };
  const plain = (o) => {
    if (Array.isArray(o.material) || !o.geometry?.attributes?.position) return false;
    if (o.userData.tvPart || o.userData.tvDone || o.userData.tvSkip || o.morphTargetInfluences || o.isSkinnedMesh) return false;
    if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || o.onAfterRender !== THREE.Object3D.prototype.onAfterRender) return false;
    if (!(o.layers.mask & 1) || o.material.side === THREE.BackSide) return false;
    const g = o.geometry;
    if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity || g.isInstancedBufferGeometry) return false;
    for (const a of Object.values(g.attributes)) if (a.isInstancedBufferAttribute || a.isInterleavedBufferAttribute) return false;
    return true;
  };

  // 가까운 것끼리 32개씩 묶어 순서를 다시 매김 → 묶음 단위로 화면 안팎을 가림
  function plant(o) {
    const n = o.count;
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    o.updateWorldMatrix(true, false);
    const pos = new Float32Array(n * 4);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      _m.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld);
      _v.copy(g.boundingSphere.center).applyMatrix4(_m);
      pos[i * 4] = _v.x;
      pos[i * 4 + 1] = _v.y;
      pos[i * 4 + 2] = _v.z;
      pos[i * 4 + 3] = g.boundingSphere.radius * _m.getMaxScaleOnAxis();
      x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); z0 = Math.min(z0, _v.z); z1 = Math.max(z1, _v.z);
    }
    const side = Math.max(1, Math.round(Math.sqrt(n / 24)));
    const key = (i) => {
      const cx = Math.min(side - 1, Math.floor(((pos[i * 4] - x0) / Math.max(1e-3, x1 - x0)) * side));
      const cz = Math.min(side - 1, Math.floor(((pos[i * 4 + 2] - z0) / Math.max(1e-3, z1 - z0)) * side));
      return cz * side + (cz % 2 ? side - 1 - cx : cx);
    };
    const keys = Array.from({ length: n }, (_, i) => key(i));
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => keys[a] - keys[b]);
    const mats = new Float32Array(n * 16);
    const cols = o.instanceColor ? new Float32Array(n * 3) : null;
    const at = new Float32Array(n * 4);
    order.forEach((s, i) => {
      mats.set(o.instanceMatrix.array.subarray(s * 16, s * 16 + 16), i * 16);
      cols?.set(o.instanceColor.array.subarray(s * 3, s * 3 + 3), i * 3);
      at.set(pos.subarray(s * 4, s * 4 + 4), i * 4);
    });
    const cells = [];
    for (let a = 0; a < n; ) {
      let b = a + 1;
      while (b < n && b - a < 32 && keys[order[b]] === keys[order[a]]) b++;
      const c = new THREE.Vector3();
      for (let i = a; i < b; i++) c.add(_v.fromArray(at, i * 4));
      c.divideScalar(b - a);
      let r = 0;
      let big = 0;
      let little = Infinity;
      for (let i = a; i < b; i++) {
        r = Math.max(r, c.distanceTo(_v.fromArray(at, i * 4)) + at[i * 4 + 3]);
        big = Math.max(big, at[i * 4 + 3]);
        little = Math.min(little, at[i * 4 + 3]);
      }
      cells.push({ a, b, c, r, big, little });
      a = b;
    }
    const shapes = lowShapes(g);
    const parts = [];
    shapes.forEach((geo, k) => {
      if (k && geo === shapes[k - 1]) return parts.push(parts[k - 1]);
      const im = extra(new THREE.InstancedMesh(geo, o.material, n));
      im.name = `${o.name}_tv${k}`;
      if (cols) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.renderOrder = o.renderOrder;
      im.count = 0;
      o.add(im);
      parts.push(im);
    });
    conceal(o);
    planted.push({ o, parts, list: [...new Set(parts)], mats, cols, at, cells, version: o.instanceMatrix.version, colorVersion: o.instanceColor?.version, n, seen: null, look: new THREE.Vector3(), eye: new THREE.Vector3(), first: true });
  }

  function restore(e) {
    for (const im of e.list) {
      e.o.remove(im);
      im.dispose();
    }
    reveal(e.o);
    planted.splice(planted.indexOf(e), 1);
  }

  const alive = (o) => {
    let p = o;
    while (p.parent) {
      if (!p.visible) return 0;
      p = p.parent;
    }
    return p.isScene ? 1 : -1;
  };

  function refill(e, eye, look) {
    const { o, mats, cols, at, cells } = e;
    for (const im of e.list) {
      im.count = 0;
      if (im.material !== o.material) im.material = o.material;
    }
    const put = (im, a, b) => {
      const k = im.count;
      im.instanceMatrix.array.set(mats.subarray(a * 16, b * 16), k * 16);
      if (cols) im.instanceColor.array.set(cols.subarray(a * 3, b * 3), k * 3);
      im.count = k + b - a;
    };
    // 바다는 자세한 것·단순한 것 둘로만 나눔 (그리기 명령이 종류마다 넷 → 둘)
    const tier = pxL < pxK ? (px) => (px > MID_PX ? 0 : 2) : (px) => (px > FULL_PX ? 0 : px > MID_PX ? 1 : px > DOT_PX ? 2 : 3);
    const P = _frustum.planes;
    const small = pxL < pxK ? 4.4 : MIN_PX; // 바다: 몇 픽셀짜리 잔돌·풀은 물빛에 묻혀 안 보임
    for (const c of cells) {
      const d = c.c.distanceTo(eye);
      const pad = c.r + d * 0.07 + 0.4; // 다음에 다시 셀 때까지 고개를 돌려도 비지 않게 여유를 둠
      let out = false;
      for (let i = 0; i < 6 && !out; i++) out = i !== 4 && i !== 5 && P[i].distanceToPoint(c.c) < -pad;
      if (out) continue;
      const near = (2 * c.big * pxL) / Math.max(0.1, d - c.r);
      const far = (2 * c.little * pxL) / (d + c.r);
      if (near < small || d - c.r > haze) continue;
      const t = tier(near);
      if (d > c.r && (t === tier(far) || e.parts[t] === e.parts[3])) put(e.parts[t], c.a, c.b);
      else {
        for (let i = c.a; i < c.b; i++) {
          const j = i * 4;
          const dd = Math.hypot(at[j] - eye.x, at[j + 1] - eye.y, at[j + 2] - eye.z);
          put(e.parts[tier((2 * at[j + 3] * pxL) / Math.max(0.1, dd - at[j + 3]))], i, i + 1);
        }
      }
    }
    for (const im of e.list) {
      im.visible = im.count > 0;
      if (!im.count) continue;
      im.instanceMatrix.clearUpdateRanges();
      im.instanceMatrix.addUpdateRange(0, im.count * 16);
      im.instanceMatrix.needsUpdate = true;
      if (cols) {
        im.instanceColor.clearUpdateRanges();
        im.instanceColor.addUpdateRange(0, im.count * 3);
        im.instanceColor.needsUpdate = true;
      }
    }
    e.eye.copy(eye);
    e.look.copy(look);
    e.first = false;
  }

  // 도시 전체를 덮는 큰 메시(다리·땅·도로)를 구역으로 나눔: 화면 밖 구역은 안 그리고, 먼 구역은 단순하게.
  // 계산은 별도 스레드에서 해서 화면이 멈칫하지 않음. 꼭짓점은 원본을 같이 쓰고 삼각형 목록만 새로 만듦
  function chop(o) {
    const g = o.geometry;
    const p = g.attributes.position;
    if (p.itemSize !== 3 || !(p.array instanceof Float32Array)) {
      o.userData.tvSkip = true;
      return;
    }
    if (!g.boundingBox) g.computeBoundingBox();
    const id = ++jobId;
    const version = p.version;
    o.userData.tvSkip = true; // 나누는 동안 다시 고르지 않게
    const nrm = g.attributes.normal?.array;
    const sent = send({
      id, pos: p.array, nrm: nrm instanceof Float32Array ? nrm : null, index: g.index ? g.index.array : null,
      min: [g.boundingBox.min.x, g.boundingBox.min.z], max: [g.boundingBox.max.x, g.boundingBox.max.z], cells: LOD
    }, (parts) => {
      if (alive(o) < 0 || o.geometry !== g || p.version !== version || !o.layers.test(camera.layers)) return;
      delete o.userData.tvSkip;
      const list = parts.map((q) => {
        const [full, ...low] = q.index.map((arr) => {
          if (!arr) return null;
          const geo = new THREE.BufferGeometry();
          for (const [k, a] of Object.entries(g.attributes)) geo.setAttribute(k, a);
          geo.setIndex(new THREE.BufferAttribute(arr, 1));
          geo.boundingBox = new THREE.Box3(new THREE.Vector3().fromArray(q.box), new THREE.Vector3().fromArray(q.box, 3));
          geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
          return geo;
        });
        const m = extra(new THREE.Mesh(full, o.material));
        m.name = `${o.name}_tv`;
        m.renderOrder = o.renderOrder;
        o.add(m);
        return { m, full, low };
      });
      o.updateWorldMatrix(true, true);
      conceal(o);
      const e = { o, g, parts: list, version, scale: o.matrixWorld.getMaxScaleOnAxis() };
      split.push(e);
      chopLod(e, _s.setFromMatrixPosition(camera.matrixWorld));
    });
    if (!sent) o.userData.tvSkip = true;
  }

  // 한 칸이 화면에서 1픽셀 남짓이 되는 거리부터 그 칸 크기로 합친 모양을 씀
  function chopLod(e, eye) {
    _v.copy(eye).applyMatrix4(_m.copy(e.o.matrixWorld).invert());
    for (const part of e.parts) {
      if (part.m.material !== e.o.material) part.m.material = e.o.material;
      const d = Math.max(0.1, part.full.boundingBox.distanceToPoint(_v) * e.scale);
      let geo = part.full;
      for (let i = 0; i < LOD.length; i++) {
        if (!part.low[i] || (LOD[i] * e.scale * pxK) / d > 1.3) continue;
        geo = part.low[i];
        break;
      }
      if (part.m.geometry !== geo) part.m.geometry = geo;
    }
  }

  // 쪼갤 만큼 넓게 퍼진 것만 (생물처럼 작고 촘촘한 것은 통째로 그림)
  function wide(o) {
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    return g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() > 25;
  }

  // 재질(내용까지 같은 것)·구역별로 작은 메시를 한 덩어리로 합침 → 그리기 명령과 재질 바꾸기가 크게 줆
  const texKey = (t) => (t ? `${t.source.uuid},${t.repeat.x},${t.repeat.y},${t.offset.x},${t.offset.y},${t.rotation},${t.channel},${t.wrapS}` : '');
  const matKey = (m) => [m.type, m.name, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.envMapIntensity, m.side, m.alphaTest,
    m.vertexColors, m.flatShading, m.wireframe, m.depthWrite, m.depthTest, m.polygonOffset, m.polygonOffsetFactor, m.toneMapped, m.fog, m.bumpScale, m.normalScale?.x, m.aoMapIntensity,
    texKey(m.map), texKey(m.normalMap), texKey(m.bumpMap), texKey(m.roughnessMap), texKey(m.metalnessMap), texKey(m.emissiveMap), texKey(m.aoMap), texKey(m.alphaMap), m.envMap?.uuid, JSON.stringify(m.defines),
    m.customProgramCacheKey()].join('|');
  function batchable(o) {
    if (o.isInstancedMesh || !plain(o) || o.userData.noBatch || o.children.length || o.material.transparent || !o.material.visible || o.customDepthMaterial) return false;
    return triCount(o.geometry) <= 14000 && o.material.isMeshStandardMaterial;
  }
  // 무늬가 없는 재질의 uv 는 그림에 안 쓰임: 있고 없고를 따지지 않게 뺌
  const MAPS = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'displacementMap', 'lightMap'];
  const used = (m, name) => !/^uv\d?$/.test(name) || !!m.defines?.USE_UV || MAPS.some((k) => m[k]);
  const ready = (o, m) => {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(o.geometry.attributes)) if (used(o.material, k)) g.setAttribute(k, a.clone());
    const n = triCount(o.geometry) * 3;
    g.setIndex(o.geometry.index ? o.geometry.index.clone() : new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1));
    return g.applyMatrix4(m);
  };
  function gather() {
    const keys = new Map();
    const buckets = new Map();
    for (const [o, s] of still) {
      if (alive(o) < 0 || o.userData.tvSkip || o.userData.tvDone) {
        still.delete(o);
        continue;
      }
      if (alive(o) === 0 || !batchable(o)) {
        s.calm = 0;
        continue;
      }
      if (!s.at.equals(o.matrixWorld)) {
        s.at.copy(o.matrixWorld);
        s.calm = 0;
        continue;
      }
      if (++s.calm < 3 || s.at.determinant() < 0) continue;
      let top = o;
      while (top.parent.parent) top = top.parent;
      if (!keys.has(o.material)) keys.set(o.material, matKey(o.material));
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      _v.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
      const attrs = Object.entries(g.attributes).filter(([k]) => used(o.material, k)).map(([k, a]) => `${k}${a.itemSize}${a.array.constructor.name}${a.normalized}`).sort().join();
      const cell = triCount(g) < 6000 ? 7000 : 1800; // 작은 것은 넓게 묶어도 부담이 없음
      const k = `${top.id}|${keys.get(o.material)}|${attrs}|${o.renderOrder}|${cell},${Math.round(_v.x / cell)},${Math.round(_v.z / cell)}`;
      if (!buckets.has(k)) buckets.set(k, { top, list: [], verts: 0 });
      const b = buckets.get(k);
      if (b.verts + g.attributes.position.count > 60000) continue;
      b.verts += g.attributes.position.count;
      b.list.push(o);
    }
    for (const b of buckets.values()) if (b.list.length > 1) queue.push(b);
  }
  function join({ top, list }) {
    list = list.filter((o) => alive(o) === 1 && batchable(o));
    if (list.length < 2) return;
    top.updateWorldMatrix(true, false);
    const inv = new THREE.Matrix4().copy(top.matrixWorld).invert();
    const geos = list.map((o) => ready(o, _m.multiplyMatrices(inv, o.matrixWorld)));
    const merged = mergeGeometries(geos, false);
    if (!merged) {
      for (const o of list) o.userData.tvSkip = true;
      return;
    }
    merged.computeBoundingSphere();
    const mesh = extra(new THREE.Mesh(merged, list[0].material));
    mesh.name = `Joined_${list[0].material.name}`;
    mesh.renderOrder = list[0].renderOrder;
    top.add(mesh);
    mesh.updateWorldMatrix(false, false);
    for (const o of list) {
      conceal(o);
      still.delete(o);
    }
    const looks = (m) => `${m.visible}${m.opacity}${m.transparent}${m.color.getHex()}${m.emissive.getHex()}${m.emissiveIntensity}${m.map?.uuid === undefined}`;
    batches.push({ o: mesh, list, looks, mats: list.map((o) => o.material), uniq: [...new Set(list.map((o) => o.material))], at: list.map((o) => o.matrixWorld.clone()) });
  }
  // 합친 뒤에 하나라도 숨거나 움직이거나 재질이 바뀌면 원래대로 되돌림
  function check(e) {
    const same = e.looks(e.o.material);
    const ok = e.uniq.every((m) => e.looks(m) === same) &&
      e.list.every((o, i) => o.material === e.mats[i] && alive(o) === 1 && o.matrixWorld.equals(e.at[i]));
    if (ok) return;
    if (e.list.every((o) => alive(o) === 0)) {
      e.o.visible = false; // 통째로 숨음 (다시 나타나면 아래 줄에서 되살아남)
      return;
    }
    batches.splice(batches.indexOf(e), 1);
    e.o.removeFromParent();
    e.o.geometry.dispose();
    for (const o of e.list) reveal(o);
  }

  // 새로 나타난(받아 온) 물체 가운데 무거운 것을 찾음. 두 번 훑는 동안 그대로인 것만 손댐
  function scan(root) {
    const visit = (o) => {
      if (!o.visible) return;
      if (o.isInstancedMesh ? o.count >= 16 && (o.count * triCount(o.geometry) > 5000 || o.count >= 400) : o.isMesh && o.geometry?.attributes?.position && triCount(o.geometry) > 14000) {
        if (plain(o) && (o.isInstancedMesh || wide(o))) {
          const v = o.isInstancedMesh ? o.instanceMatrix.version * 1e6 + o.count : o.geometry.attributes.position.version;
          if (watched.get(o) === v) {
            if (!queue.includes(o)) queue.push(o);
          } else watched.set(o, v);
        }
      }
      if (o.isMesh && !o.isInstancedMesh && !still.has(o) && batchable(o) && triCount(o.geometry) <= 14000) still.set(o, { at: o.matrixWorld.clone(), calm: 0 });
      if (!o.userData.tvDone) for (const c of o.children) visit(c);
    };
    visit(root);
  }

  return {
    stats: () => ({ batches: batches.length, joined: batches.reduce((n, e) => n + e.list.length, 0), planted: planted.length, split: split.length, queue: queue.length }),
    update(root, height, lod = 1) {
      frame++;
      if (frame % 45 === 1) {
        if (root) {
          scan(root);
          if (!queue.length) gather();
        }
        const gone = (list, free) => {
          for (const e of [...list]) {
            if (alive(e.o) >= 0) continue;
            free(e);
            list.splice(list.indexOf(e), 1);
          }
        };
        gone(planted, (e) => e.list.forEach((im) => im.dispose()));
        gone(split, (e) => e.parts.forEach((q) => [q.full, ...q.low].forEach((g) => g?.dispose())));
        gone(batches, (e) => e.o.geometry.dispose());
      }
      if (queue.length && jobs.size < 2) {
        const o = queue.shift();
        if (o.list) join(o);
        else if (alive(o) === 1 && plain(o)) (o.isInstancedMesh ? plant : chop)(o);
      }
      if (batches.length) {
        // 전부 6프레임(0.2초)마다 한 번씩 살핌
        for (let i = batches.length - 1 - (frame % 6); i >= 0; i -= 6) {
          const e = batches[i];
          if (!e.o.visible && e.list.every((o) => alive(o) === 1)) e.o.visible = true;
          check(e);
        }
      }
      camera.updateMatrixWorld();
      pxK = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      pxL = pxK * lod;
      haze = lod < 1 && root.fog?.density ? 1.8 / root.fog.density : Infinity;
      _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, _m.copy(camera.matrixWorld).invert()));
      const eye = _s.setFromMatrixPosition(camera.matrixWorld);
      const look = camera.getWorldDirection(new THREE.Vector3());
      turn = (turn + 1) % 5;
      for (let i = planted.length - 1; i >= 0; i--) {
        const e = planted[i];
        const o = e.o;
        if (o.instanceMatrix.version !== e.version || o.count !== e.n) {
          restore(e);
          continue;
        }
        const moved = e.eye.distanceTo(eye);
        const swing = e.look.dot(look);
        const jump = e.first || swing < 0.9986 || moved > 12; // 3도 넘게 돌았거나 훌쩍 옮겼으면 바로
        if (!jump && (i % 5 !== turn || (moved < 0.02 && swing > 0.999999))) continue;
        if (alive(o) === 1) refill(e, eye, look);
      }
      if (split.length) {
        const e = split[frame % split.length];
        if (e.g.attributes.position.version === e.version && alive(e.o) === 1) chopLod(e, eye);
      }
    }
  };
}

// 생물처럼 촘촘한 모양 하나: 화면에서 작게 보이면 그만큼 성긴 모양으로 바꿔 끼움 (한 칸이 2~3픽셀. 계산은 별도 스레드에서 해서 멈칫하지 않음)
const FIT = [[70, 28], [170, 64], [420, 130]]; // [이보다 작게 보이면(px), 몸길이를 나눌 칸 수]
const EYE = /^eye.*|_(iris|pupil)$/;
export function fitShapes(meshes, px) {
  for (const m of meshes) {
    // 몇 픽셀 안 되는 눈동자는 안 그림 (그리기 명령이 물고기 한 종류에 네 번 → 두 번)
    const eye = EYE.exec(m.material.name || '')?.[0];
    if (eye) {
      m.visible = px > (eye === '_iris' ? 75 : 130);
      if (!m.visible) continue;
    }
    const s = (m.userData.fit ||= { full: m.geometry, low: [], version: m.geometry.attributes.position.version, tris: triCount(m.geometry) });
    if (s.tris < 900 || s.full.attributes.position.version !== s.version) continue; // 꼭짓점을 직접 움직이는 모양(가오리 등)은 그대로
    let geo = s.full;
    const k = FIT.findIndex(([limit]) => px < limit);
    if (k >= 0) {
      if (s.low[k] === undefined) {
        if (!s.full.boundingSphere) s.full.computeBoundingSphere();
        s.low[k] = null; // 다 만들어질 때까지는 원래 모양
        const g = s.full;
        const p = g.attributes.position;
        const nrm = g.attributes.normal?.array;
        if (!p.isInterleavedBufferAttribute && p.array instanceof Float32Array) {
          const id = ++jobId;
          send({ fit: true, id, pos: p.array, nrm: nrm instanceof Float32Array ? nrm : null, index: g.index ? g.index.array : null, cell: (g.boundingSphere.radius * 2) / FIT[k][1] }, (index) => {
            if (m.userData.fit !== s || !index.length || index.length / 3 > s.tris * 0.8) return;
            const low = new THREE.BufferGeometry(); // 꼭짓점은 원래 것을 같이 쓰고 삼각형 목록만 새로
            for (const [name, a] of Object.entries(g.attributes)) low.setAttribute(name, a);
            low.setIndex(new THREE.BufferAttribute(index, 1));
            low.boundingSphere = g.boundingSphere;
            low.userData = g.userData;
            s.low[k] = low;
          });
        }
      }
      geo = s.low[k] || geo;
    }
    if (m.geometry !== geo) m.geometry = geo;
  }
}
// 별도 스레드: 생물 하나를 단순하게
function fitJob({ id, pos, nrm, index, cell }) {
  const n = index ? index.length : pos.length / 3;
  const out = clusterIndex(pos, nrm, index || Uint32Array.from({ length: n }, (_, i) => i), cell);
  return { id, parts: pos.length / 3 < 65536 ? new Uint16Array(out) : new Uint32Array(out) };
}
export function dropShapes(meshes) {
  for (const m of meshes) {
    if (EYE.test(m.material.name || '')) m.visible = true;
    const s = m.userData.fit;
    if (!s) continue;
    m.geometry = s.full;
    for (const g of s.low) {
      if (!g) continue;
      for (const name of Object.keys(g.attributes)) g.deleteAttribute(name); // 꼭짓점은 원래 모양과 같이 쓰므로 지우지 않음
      g.dispose();
    }
    delete m.userData.fit;
  }
}

// 숨긴 큰 묶음(다른 화면의 행성·지구본)은 자리 계산도 건너뜀
export function skipHiddenMatrices(scene) {
  const base = THREE.Object3D.prototype.updateMatrixWorld;
  return () => {
    for (const c of scene.children) {
      if (c.userData.tvLazy || c.isLight || c.isCamera) continue;
      c.userData.tvLazy = true;
      c.updateMatrixWorld = function (force) {
        if (this.visible) base.call(this, force);
      };
    }
  };
}

// 아직 한 번도 안 그린 것(일식·탐사선 등)의 셰이더를 쉬는 동안 하나씩 미리 만들어 둠: 처음 나타날 때 화면이 멈칫하지 않게
export function warmPrograms(scene, camera, going, { from = scene, wait = 2500, gap = 120 } = {}) {
  const renderer = gpu;
  if (!renderer) return;
  const list = [];
  const seen = new Set();
  from.traverse((o) => {
    const m = o.material;
    if (!m || Array.isArray(m) || seen.has(m) || renderer.properties.get(m).programs) return;
    seen.add(m);
    list.push(o);
  });
  const next = () => {
    if (!list.length || !going()) return;
    const o = list.shift();
    const one = Object.create(o, { traverse: { value: (f) => f(o) }, traverseVisible: { value: (f) => f(o) } }); // 자식은 빼고 이것만
    renderer.compile(one, camera, scene);
    setTimeout(next, gap);
  };
  setTimeout(next, wait);
}

// 처음 쓰는 그림 글자·글꼴은 불러오느라 화면이 멈칫함: 쓸 글을 안 보이는 곳에 미리 한 번 그려 둠
export function warmText(text) {
  const d = document.createElement('div');
  d.setAttribute('aria-hidden', 'true');
  d.style.cssText = "position:fixed;left:0;top:0;width:60vw;height:60vh;overflow:hidden;opacity:0.004;pointer-events:none;z-index:0";
  const parts = Array.isArray(text) ? text.slice() : [text];
  document.body.appendChild(d);
  const next = () => {
    if (!parts.length) return void setTimeout(() => d.remove(), 3000);
    d.innerHTML = '';
    const s = parts.shift();
    for (const [font, size] of [["'Jua'", 30], ["'Noto Sans KR'", 15]]) {
      const p = document.createElement('p');
      p.style.cssText = `margin:0;font:${size}px ${font},sans-serif`;
      p.textContent = s;
      d.appendChild(p);
    }
    setTimeout(next, 60);
  };
  next();
}
