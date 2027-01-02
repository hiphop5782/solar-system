// 진짜 산호 무더기 (클로드): 몰디브 산호초 스캔에서 뜬 무더기 6종을 산호 언덕에 심고, 거리에 따라 4단계로 바꿔 그림
// 가까이 3만 면 → 1만 → 2천 → 6백. 화질 단계가 낮으면 바뀌는 거리를 당기고 가장 고운 단계는 안 씀
// 모델은 tools/ocean-splat/bake_mounds.py 로 만듦. 원본: Soneva CSM · Wildflow, CC BY 4.0
import * as THREE from 'three';
import { WATER_FOG } from './ocean-models.js?v=376';
import { LITE } from './ocean-textures.js?v=376';
import { getPerfLevel } from './perf-governor.js?v=376';

const DIR = './src/assets/splats/mounds/';
const KINDS = 6;
const FORCED = new URLSearchParams(location.search).get('mounds');
// 스캔 원본이 인도양 산호라, 비슷한 산호가 사는 인도·태평양 산호초 바다에만 씀 (온대 바다·용암 바닥엔 안 어울림)
// count 최대 개수, near 심는 반지름(m), tint 남은 만든 산호를 갈색으로 누르는 정도
// 언덕이 넓은 바다: spread 전체에서 자리를 고르고, patch 보다 높은 무늬에만 모아 심음. size 크기 배율, clear 만든 산호를 비우는 여유(m)
const WIDE = { count: 800, near: 54, spread: true, patch: 0.02, size: 1.25, clear: 0.5, tint: 0.2 };
export const MOUND_SITES = {
  maldives: { count: 330, near: 48 },
  kerama: WIDE,
  reef: WIDE,
  redsea: WIDE
};
export const moundsWanted = () => FORCED !== '0' && !LITE && typeof DecompressionStream !== 'undefined' && !navigator.connection?.saveData;

const PHONE = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
// 단계가 바뀌는 거리(m): [고운→보통, 보통→단순, 단순→아주 단순, 안 그림]
const REACH = [
  [6, 14, 30, 90],
  [4, 11, 24, 75],
  [0, 7, 17, 60],
  [0, 4, 12, 48],
  [0, 0, 9, 40]
];
const FADE = 0.45; // 두 단계를 겹쳐 서서히 바꾸는 시간(초)
const SLACK = 1.12; // 경계에서 왔다 갔다 해도 안 깜빡이게

const VERT = `
  attribute vec2 aFade; attribute vec3 aTone;
  varying vec3 vW; varying vec2 vUv; varying vec2 vFade; varying vec3 vTone;
  void main() {
    vUv = uv; vFade = aFade; vTone = aTone;
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAG = `
  uniform sampler2D uMap; uniform float uTime; uniform float uCaustic;
  varying vec3 vW; varying vec2 vUv; varying vec2 vFade; varying vec3 vTone;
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
    // 겹쳐 바꾸기: 나오는 쪽과 들어가는 쪽이 같은 점무늬를 나눠 가져 빈틈이 안 생김
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (n < vFade.x || n >= vFade.y) discard;
    vec3 c = texture2D(uMap, vUv).rgb * vTone;
    c *= 0.72 + 0.38 * uCaustic + 0.75 * caustic(vW.xz * 1.15) * uCaustic * exp(vW.y / 16.0);
    gl_FragColor = vec4(waterFog(c, vW), 1.0);
  }`;

// 4m 바둑판에 나눠 담아 두고 (x, z) 둘레 4m 안에 있을 만한 것만 돌려줌. 수백 개를 자리마다 다 훑으면 1초 넘게 멈춤
const NONE = [];
export function nearIndex(list, xOf, zOf) {
  const box = new Map();
  const key = (i, j) => i * 4096 + j;
  for (const o of list) {
    const i = Math.floor(xOf(o) / 4);
    const j = Math.floor(zOf(o) / 4);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const k = key(i + a, j + b);
        if (!box.has(k)) box.set(k, []);
        box.get(k).push(o);
      }
    }
  }
  return (x, z) => box.get(key(Math.floor(x / 4), Math.floor(z / 4))) ?? NONE;
}

async function loadKinds() {
  const res = await fetch(`${DIR}mounds.bin.gz?v=376`);
  if (!res.ok) throw new Error(`mounds ${res.status}`);
  let buf = await res.arrayBuffer();
  const sig = new Uint8Array(buf, 0, 2);
  if (sig[0] === 0x1f && sig[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const len = new DataView(buf).getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len)));
  const at = 8 + len;
  const kinds = meta.mounds.map((m) => ({
    top: m.top,
    lods: m.lods.map(([off, nv, ni]) => {
      let p = at + off;
      const pos = new THREE.BufferAttribute(new Int16Array(buf.slice(p, (p += nv * 8))), 4);
      const uv = new THREE.BufferAttribute(new Uint16Array(buf.slice(p, (p += nv * 4))), 2, true);
      const idx = new Uint32Array(buf.slice(p, p + ni * 4));
      return { pos, uv, idx: new THREE.BufferAttribute(nv < 65536 ? new Uint16Array(idx) : idx, 1) };
    })
  }));
  return { r: meta.r, kinds };
}

// spots: [x, z, 바닥 y, 크기, 돌림, 기울임 쿼터니언]. onReady(heightAt) → 켜고 끄는 함수
export function createMounds({ root, shared, spots, onReady, warn = console.warn }) {
  let dead = false;
  let draws = null; // draws[종류][단계] = InstancedMesh
  let swap = null;
  const texs = [];
  const items = [];
  const m4 = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const stats = { tris: 0, lod: [0, 0, 0, 0] };
  let wait = 0;
  let moving = false;

  async function load() {
    const loader = new THREE.TextureLoader();
    const [{ r, kinds }, ...maps] = await Promise.all([loadKinds(), ...Array.from({ length: KINDS }, (_, k) => loader.loadAsync(`${DIR}mound${k}.webp?v=376`))]);
    texs.push(...maps);
    if (dead) return texs.forEach((t) => t.dispose());
    for (const t of maps) {
      t.flipY = false;
      t.anisotropy = 4;
    }
    const perKind = Math.ceil(spots.length / KINDS);
    draws = kinds.map((kind, k) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uMap: { value: maps[k] }, uTime: shared.uTime, uCaustic: shared.uCaustic, ...shared.water }
      });
      return kind.lods.map((l) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', l.pos);
        geo.setAttribute('uv', l.uv);
        geo.setIndex(l.idx);
        geo.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array(perKind * 2), 2).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(perKind * 3), 3).setUsage(THREE.DynamicDrawUsage));
        const mesh = new THREE.InstancedMesh(geo, mat, perKind);
        mesh.name = 'OceanMound';
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        root.add(mesh);
        return mesh;
      });
    });
    spots.forEach(([x, z, y, s, yaw, lean], i) => {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).premultiply(lean);
      const t = 0.92 + ((i * 37) % 17) / 100;
      items.push({
        kind: i % KINDS, x, y, z, s, yaw,
        mat: new THREE.Matrix4().compose(at.set(x, y, z), q, size.setScalar(s / 20000)),
        tone: [t * (1 + (((i * 13) % 9) - 4) / 90), t, t * (1 - (((i * 13) % 9) - 4) / 70)],
        lod: -1, from: -1, k: 1
      });
    });
    const N = 16;
    const nearItems = nearIndex(items, (o) => o.x, (o) => o.z);
    swap = onReady((wx, wz) => {
      let best = null;
      for (const o of nearItems(wx, wz)) {
        const dx = (wx - o.x) / o.s;
        const dz = (wz - o.z) / o.s;
        if (dx * dx + dz * dz > r * r) continue;
        const c = Math.cos(o.yaw);
        const sn = Math.sin(o.yaw);
        const u = Math.floor(((dx * c - dz * sn) / (2 * r) + 0.5) * N);
        const v = Math.floor(((dx * sn + dz * c) / (2 * r) + 0.5) * N);
        const h = kinds[o.kind].top[Math.min(Math.max(v, 0), N - 1) * N + Math.min(Math.max(u, 0), N - 1)];
        if (h > 0.03) best = Math.max(best ?? -Infinity, o.y + h * o.s);
      }
      return best;
    });
    swap(true);
  }
  load().catch((e) => warn('산호 무더기를 못 불러옴:', e));

  return {
    stats,
    update(camera, dt, view) {
      if (!draws) return;
      wait -= dt;
      if (wait > 0 && !moving) return;
      wait = 0.12;
      const level = Math.max(getPerfLevel(), PHONE ? 2 : 0);
      const reach = REACH[Math.min(level, REACH.length - 1)];
      for (const kind of draws) for (const mesh of kind) mesh.count = 0;
      moving = false;
      stats.tris = 0;
      stats.lod.fill(0);
      for (const o of items) {
        const d = at.set(o.x, o.y, o.z).sub(camera.position).length();
        let want = 0;
        while (want < 4 && d > reach[want] * (o.lod >= 0 && o.lod <= want ? SLACK : 1)) want++;
        if (want === 4) want = -1;
        if (o.k >= 1 && want !== o.lod) {
          o.from = o.lod;
          o.lod = want;
          o.k = 0;
        }
        if (o.k < 1) {
          o.k = Math.min(1, o.k + dt / FADE);
          moving = true;
        }
        // 등 뒤 것은 안 그림
        if (d > 3 && at.dot(view) < -1.6) continue;
        put(o, o.lod, 0, o.k);
        if (o.k < 1) put(o, o.from, o.k, 1);
      }
      for (const kind of draws) {
        for (const mesh of kind) {
          mesh.visible = mesh.count > 0;
          if (!mesh.visible) continue;
          for (const a of [mesh.instanceMatrix, mesh.geometry.attributes.aFade, mesh.geometry.attributes.aTone]) {
            a.clearUpdateRanges();
            a.addUpdateRange(0, mesh.count * a.itemSize);
            a.needsUpdate = true;
          }
        }
      }
    },
    setOn(v) {
      swap?.(v);
    },
    dispose() {
      dead = true;
      texs.forEach((t) => t.dispose());
    }
  };

  function put(o, lod, lo, hi) {
    if (lod < 0) return;
    const mesh = draws[o.kind][lod];
    const i = mesh.count++;
    mesh.setMatrixAt(i, o.mat);
    mesh.geometry.attributes.aFade.setXY(i, lo, hi >= 1 ? 2 : hi);
    mesh.geometry.attributes.aTone.setXYZ(i, ...o.tone);
    stats.tris += mesh.geometry.index.count / 3;
    stats.lod[lod]++;
  }
}
