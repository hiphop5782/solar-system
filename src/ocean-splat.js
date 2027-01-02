// 진짜 산호초 스플랫 (클로드): 몰디브에서 찍은 8m 산호초 한 조각과, 거기서 떼어 낸 작은 산호 무더기들을 바다 바닥에 얹음
// 물빛·안개·햇살 무늬는 다른 바다 물체와 같은 값을 씀. 폰·약한 PC 는 받지 않고, 화질이 2단계 아래로 내려가면 숨김
// ?splat=1 억지로 켜기, ?splat=0 끄기 (확인·비교용)
// 원본: Soneva Coral Reef Time-Series Photogrammetry (Soneva CSM · Wildflow), CC BY 4.0
import * as THREE from 'three';
import { WATER_FOG } from './ocean-models.js?v=377';
import { LITE } from './ocean-textures.js?v=377';
import { getPerfLevel } from './perf-governor.js?v=377';

export const SPLAT_SITES = { maldives: './src/assets/splats/maldives-reef.bin.gz?v=377' };
const FORCED = new URLSearchParams(location.search).get('splat');
export function splatWanted() {
  if (FORCED === '0' || typeof DecompressionStream === 'undefined' || typeof Worker === 'undefined') return false;
  if (FORCED === '1') return true;
  const weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  const phone = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  return !LITE && !weak && !phone && !navigator.connection?.saveData && getPerfLevel() <= 1;
}
const HALF = 4.8; // 조각 반 너비(m)
const LIFT = 0.1; // 우리 모래 바닥이 산호 틈으로 뚫고 나오지 않게 살짝 띄움
const BED_HALF = 12; // 작은 무더기까지 덮는 바닥 높이 칸의 반 너비
const BED = 81;
const MOUNDS = 8;
const MOUND_R = 1.05;

const VERT = `
  precision highp usampler2D;
  uniform usampler2D uData; uniform vec2 uView; uniform float uTime; uniform float uCaustic; uniform float uShow;
  attribute uint aId;
  varying vec4 vCol; varying vec2 vAt;
  vec4 linearToOutputTexel(vec4 c) { return vec4(mix(pow(c.rgb, vec3(0.41666)) * 1.055 - 0.055, c.rgb * 12.92, vec3(lessThanEqual(c.rgb, vec3(0.0031308)))), c.a); }
  ${WATER_FOG}
  float caustic(vec2 p) {
    float v = 0.0;
    for (int i = 0; i < 3; i++) {
      p += vec2(sin(p.y * 1.1 + uTime * 0.9), cos(p.x * 1.2 - uTime * 0.75)) * 0.8;
      p = mat2(0.8, 0.6, -0.6, 0.8) * p;
      v += 1.0 - abs(sin(p.x) * cos(p.y * 0.9));
    }
    return pow(v / 3.0, 5.0);
  }
  void main() {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    int id = int(aId);
    ivec2 at = ivec2((id & 1023) * 2, id >> 10);
    uvec4 a = texelFetch(uData, at, 0);
    vec4 world = modelMatrix * vec4(uintBitsToFloat(a.xyz), 1.0);
    vec4 cam = viewMatrix * world;
    vec4 clip = projectionMatrix * cam;
    if (cam.z > -0.12 || abs(clip.x) > clip.w * 1.15 || abs(clip.y) > clip.w * 1.15) return;
    uvec4 b = texelFetch(uData, at + ivec2(1, 0), 0);
    vec2 p = unpackHalf2x16(b.x); vec2 q = unpackHalf2x16(b.y); vec2 r = unpackHalf2x16(b.z);
    mat3 S = mat3(p.x, p.y, q.x, p.y, q.y, r.x, q.x, r.x, r.y) / 1024.0;
    // 화면에 비친 타원: J V S V' J'
    vec2 f = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * uView * 0.5;
    float iz = 1.0 / cam.z;
    mat3 V = mat3(viewMatrix);
    vec3 jx = vec3(-f.x * iz, 0.0, f.x * cam.x * iz * iz) * V;
    vec3 jy = vec3(0.0, -f.y * iz, f.y * cam.y * iz * iz) * V;
    float xx = dot(jx, S * jx) + 0.25;
    float yy = dot(jy, S * jy) + 0.25;
    float xy = dot(jx, S * jy);
    float m = (xx + yy) * 0.5;
    float d = length(vec2((xx - yy) * 0.5, xy));
    float l1 = m + d;
    float l2 = max(m - d, 0.05);
    vec2 ax = abs(xy) < 1e-5 ? (xx >= yy ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) : normalize(vec2(xy, l1 - xx));
    vec2 px = ax * position.x * min(sqrt(l1), 400.0) + vec2(ax.y, -ax.x) * position.y * min(sqrt(l2), 400.0);
    vAt = position.xy;
    vec4 col = vec4(uvec4(a.w, a.w >> 8, a.w >> 16, a.w >> 24) & 255u) / 255.0;
    // 햇살 무늬와 날씨: 사진에 이미 담긴 빛 위에 살짝만 얹음
    col.rgb *= 0.72 + 0.38 * uCaustic + 0.75 * caustic(world.xz * 1.15) * uCaustic * exp(world.y / 16.0);
    col.rgb = waterFog(col.rgb, world.xyz);
    col.a *= uShow * smoothstep(0.2, 0.75, -cam.z); // 코앞 점은 흐려지며 사라짐
    vCol = col;
    gl_Position = vec4(clip.xy / clip.w + px / uView * 2.0, clip.z / clip.w, 1.0);
  }`;
const FRAG = `
  varying vec4 vCol; varying vec2 vAt;
  void main() {
    float a = vCol.a * exp(-0.5 * dot(vAt, vAt));
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol.rgb, a);
  }`;

// 평평하고 출발점에서 잘 보이는 자리 고르기
function pickSpot(floor, creatures, start) {
  let best = null;
  for (let x = -12; x <= 12; x += 1.5) {
    for (let z = start.z - 9; z >= start.z - 26; z -= 1.5) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < 25; i++) {
        const y = floor(x + ((i % 5) - 2) * 2, z + (Math.floor(i / 5) - 2) * 2);
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      let cost = (hi - lo) * 2.2 + Math.hypot(x, z - start.z + 11) * 0.12;
      for (const c of creatures) if (c.r === 0 && Math.hypot(c.x - x, c.z - z) < 6) cost += 4;
      if (!best || cost < best.cost) best = { x, z, cost };
    }
  }
  return best;
}

// 큰 조각 둘레에 작은 무더기를 심을 자리 [x, z, 돌림] (조각 가운데 기준). 가까울수록 촘촘
function pickMoundSpots(floor, spot, creatures) {
  const out = [];
  for (let k = 0; k < 60 && out.length < MOUNDS; k++) {
    const a = k * 2.4 + 0.6;
    const r = 5.1 + (k % 5) * 0.95;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const wx = spot.x + x;
    const wz = spot.z + z;
    const y = floor(wx, wz);
    if (Math.max(Math.abs(floor(wx + 1, wz) - y), Math.abs(floor(wx, wz + 1) - y)) > 0.55) continue;
    if (creatures.some((c) => c.r === 0 && Math.hypot(c.x - wx, c.z - wz) < 2)) continue;
    if (out.some((o) => Math.hypot(o[0] - x, o[1] - z) < 2.3)) continue;
    out.push([x, z, k * 1.9]);
  }
  return out;
}

// onReady({ x, z, reach, heightAt(x, z) → 산호 높이 | null }) 는 그 자리 장식·높이 지도를 바꿔 끼우는 함수(켬)를 돌려줌 (ocean.js)
export function createReefSplat({ url, root, shared, floor, creatures, start, onReady }) {
  const spot = pickSpot(floor, creatures, start);
  const base = floor(spot.x, spot.z);
  const bed = new Float32Array(BED * BED);
  for (let j = 0; j < BED; j++) {
    for (let i = 0; i < BED; i++) bed[j * BED + i] = floor(spot.x + (i / (BED - 1) - 0.5) * 2 * BED_HALF, spot.z + (j / (BED - 1) - 0.5) * 2 * BED_HALF) - base + LIFT;
  }
  const mounds = pickMoundSpots(floor, spot, creatures);
  const worker = new Worker(new URL('./ocean-splat-worker.js?v=377', import.meta.url));
  let mesh = null;
  let tex = null;
  let spare = null;
  let busy = false;
  let on = false;
  let swap = null;
  let wait = 0; // 화질이 오르내릴 때 깜빡이지 않게 잠깐 지켜봄
  const show = { value: 0 };
  let dead = false;
  const lastPos = new THREE.Vector3(1e9, 0, 0);
  const lastDir = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const local = new THREE.Vector3();
  const size = new THREE.Vector2();

  function ready({ n, tex: data, width, rows, heights, grid, halfW, copies }) {
    tex = new THREE.DataTexture(data, width, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
    tex.internalFormat = 'RGBA32UI';
    tex.unpackAlignment = 4;
    tex.needsUpdate = true;
    const geo = new THREE.InstancedBufferGeometry();
    const R = 2.9; // 시그마 몇 배까지 그릴지
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-R, -R, 0, R, -R, 0, R, R, 0, -R, R, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const ids = new THREE.InstancedBufferAttribute(new Uint32Array(n), 1);
    ids.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aId', ids);
    geo.instanceCount = 0;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), BED_HALF);
    spare = new Uint32Array(n);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uData: { value: tex }, uView: { value: size }, uShow: show, uTime: shared.uTime, uCaustic: shared.uCaustic, ...shared.water }
    });
    mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'OceanReefSplat';
    mesh.renderOrder = -1; // 물방울·빛줄기보다 먼저
    mesh.position.set(spot.x, base, spot.z);
    mesh.visible = false;
    mesh.onBeforeRender = (renderer) => {
      const rt = renderer.getRenderTarget();
      if (rt) size.set(rt.width, rt.height);
      else renderer.getDrawingBufferSize(size);
      mat.uniformsNeedUpdate = true;
    };
    root.add(mesh);
    const own = (x, z) => {
      const i = Math.floor(((x + halfW) / (2 * halfW)) * grid);
      const j = Math.floor(((z + halfW) / (2 * halfW)) * grid);
      if (i < 0 || j < 0 || i >= grid || j >= grid) return null;
      const h = heights[j * grid + i];
      return h === 255 ? null : h * 0.02;
    };
    const heightAt = (wx, wz) => {
      const x = wx - spot.x;
      const z = wz - spot.z;
      let best = own(x, z);
      if (best !== null) best += LIFT;
      for (const c of copies) {
        const dx = x - c.to[0];
        const dz = z - c.to[1];
        if (dx * dx + dz * dz > MOUND_R * MOUND_R) continue;
        const h = own(c.x + dx * c.cos - dz * c.sin, c.z + dx * c.sin + dz * c.cos);
        const e = Math.max(0, Math.hypot(dx, dz) / MOUND_R - 0.4) / 0.6;
        if (h !== null && h > 0.09) best = Math.max(best ?? 0, h + LIFT - 0.06 - 0.5 * e * e);
      }
      return best;
    };
    swap = onReady({ x: spot.x, z: spot.z, reach: 10, heightAt });
  }

  function turn(v) {
    on = v;
    swap(v);
    lastPos.x = 1e9;
  }

  worker.onmessage = ({ data }) => {
    if (dead) return;
    if (data.type === 'ready') ready(data);
    else if (data.type === 'order') {
      busy = false;
      const at = mesh.geometry.attributes.aId;
      spare = at.array;
      at.array = data.order;
      at.clearUpdateRanges();
      at.addUpdateRange(0, data.count);
      at.needsUpdate = true;
      mesh.geometry.instanceCount = data.count;
    } else console.warn('산호초 스플랫을 못 불러옴:', data.why);
  };
  worker.onerror = (e) => console.warn('산호초 스플랫 일꾼 오류:', e.message);
  worker.postMessage({ type: 'load', url: new URL(url, document.baseURI).href, bed, bedN: BED, bedHalf: BED_HALF, mounds, moundR: MOUND_R });

  return {
    spot,
    get count() {
      return mesh?.geometry.instanceCount ?? 0;
    },
    update(camera, dt) {
      if (!mesh) return;
      const fine = FORCED === '1' || getPerfLevel() <= 1;
      wait = fine === on ? 0 : wait + dt;
      if (wait > (fine && mesh.visible === false && !lastDir.lengthSq() ? 0 : 1.5)) {
        wait = 0;
        turn(fine);
      }
      show.value = Math.min(1, Math.max(0, show.value + (on ? dt : -dt) * 1.2));
      mesh.visible = show.value > 0;
      if (!mesh.visible || busy) return;
      camera.getWorldDirection(dir);
      if (camera.position.distanceToSquared(lastPos) < 0.0025 && dir.dot(lastDir) > 0.9995) return;
      lastPos.copy(camera.position);
      lastDir.copy(dir);
      local.copy(camera.position).sub(mesh.position);
      busy = true;
      worker.postMessage({ type: 'sort', cam: local.toArray(), dir: dir.toArray(), order: spare }, [spare.buffer]);
    },
    dispose() {
      dead = true;
      worker.terminate();
      tex?.dispose();
    }
  };
}
