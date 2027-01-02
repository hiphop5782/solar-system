// 🐟 산호 위를 맴도는 작은 물고기 떼 (배경). 도감 친구가 아니라 바다가 살아 있어 보이게 하는 엑스트라.
//   자리·헤엄은 모두 그래픽카드가 계산하므로 수백 마리라도 가벼움. 다이버나 큰 동물이 다가오면 스르륵 비켜남.
import * as THREE from 'three';
import { LITE } from './ocean-textures.js?v=377';
import { OCEAN_NEAR, WATER_FOG } from './ocean-models.js?v=377';

// 바다마다 산호·바위 둘레에 흔한 작은 물고기: [등 색, 배 색, 몸길이 m, 비율]
const LOCALS = {
  reef: [['#2fb7a6', '#c9f5e6', 0.075, 5], ['#f0763a', '#ffc49a', 0.085, 4], ['#2a62d8', '#7fc0ff', 0.06, 3], ['#e8c21c', '#fff0a0', 0.07, 2]],
  kerama: [['#38b9c4', '#d4f7f0', 0.07, 6], ['#2a62d8', '#8accff', 0.06, 3], ['#e8c21c', '#fff0a0', 0.07, 2]],
  lagoon: [['#38b9c4', '#d4f7f0', 0.07, 5], ['#2a62d8', '#8accff', 0.06, 2], ['#f0763a', '#ffc49a', 0.08, 2]],
  wall: [['#f2702f', '#ffc08a', 0.09, 8], ['#b04fc0', '#f0b8e8', 0.09, 2], ['#38b9c4', '#d4f7f0', 0.07, 2]], // 홍해: 오렌지 앤티아스
  lava: [['#4a4f74', '#aab4d8', 0.09, 4], ['#e8c21c', '#fff0a0', 0.1, 2]],
  jeju: [['#5a4a34', '#b8a888', 0.1, 6], ['#2f74c8', '#9ad0f0', 0.07, 2]], // 자리돔·파랑돔
  dokdo: [['#5a4a34', '#b8a888', 0.1, 6], ['#6f7a86', '#d8e0e6', 0.11, 2]],
  kelp: [['#45597c', '#a8b8d0', 0.12, 4], ['#c9893a', '#f4d49a', 0.1, 2]],
  galapagos: [['#e07f3a', '#ffd0a0', 0.09, 4], ['#45597c', '#a8b8d0', 0.1, 3]],
  antarctica: [['#d98a72', '#ffd8c8', 0.05, 1]], // 크릴처럼 떠다니는 작은 무리
  hangang: [['#6f7f5e', '#dfe6d2', 0.07, 1]],
  nile: [['#8a8258', '#ece2c0', 0.07, 1]],
  amazon: [['#1fb4e8', '#e8402a', 0.045, 1]] // 네온테트라처럼 파랑·빨강
};

function fishGeo() {
  // 옆이 납작한 방추형 몸 + 갈라진 꼬리 + 등·배지느러미. 앞이 +z, 길이 1
  const pos = [];
  const part = []; // 0 몸 … 1 지느러미
  const rings = [[0.5, 0.01, 0.01], [0.38, 0.09, 0.05], [0.18, 0.17, 0.08], [-0.04, 0.17, 0.075], [-0.24, 0.09, 0.04], [-0.34, 0.035, 0.015]];
  const seg = LITE ? 5 : 8;
  const at = ([z, h, w], i) => [Math.sin((i / seg) * Math.PI * 2) * w, Math.cos((i / seg) * Math.PI * 2) * h, z];
  for (let r = 0; r + 1 < rings.length; r++)
    for (let i = 0; i < seg; i++) {
      const [a, b, c, d] = [at(rings[r], i), at(rings[r], i + 1), at(rings[r + 1], i), at(rings[r + 1], i + 1)];
      pos.push(...a, ...b, ...c, ...b, ...d, ...c);
      part.push(0, 0, 0, 0, 0, 0);
    }
  const fin = (...p) => (pos.push(...p.flatMap(([y, z]) => [0, y, z])), part.push(1, 1, 1));
  fin([0, -0.32], [0.17, -0.56], [0, -0.42]);
  fin([0, -0.32], [0, -0.42], [-0.17, -0.56]);
  fin([0.15, 0.16], [0.23, -0.1], [0.08, -0.22]);
  fin([-0.15, 0.0], [-0.21, -0.14], [-0.07, -0.24]);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return g;
}

/** spots: [[x, y, z, r]…] 무리의 가운데(산호 꼭대기 조금 위), floor(x, z): 바닥·산호 높이 */
export function createReefLife({ kind, spots, floor, shared }) {
  const local = LOCALS[kind];
  if (!local || !spots.length) return null;
  const count = LITE ? 180 : 640;
  const geo = fishGeo();
  const home = new Float32Array(count * 4);
  const seed = new Float32Array(count * 4);
  const back = new Float32Array(count * 3);
  const belly = new Float32Array(count * 3);
  const c = new THREE.Color();
  const bag = local.flatMap((l) => Array(l[3]).fill(l));
  const typeOf = spots.map(() => [bag[Math.floor(Math.random() * bag.length)], bag[Math.floor(Math.random() * bag.length)]]);
  for (let i = 0; i < count; i++) {
    const s = i % spots.length;
    const [sx, sy, sz, sr] = spots[s];
    const a = Math.random() * Math.PI * 2;
    const r = Math.pow(Math.random(), 0.7) * sr;
    const x = sx + Math.cos(a) * r;
    const z = sz + Math.sin(a) * r;
    const y = Math.min(-0.7, Math.max(sy + (Math.random() - 0.35) * 1.5, floor(x, z) + 0.55));
    const [top, low, len] = typeOf[s][Math.random() < 0.78 ? 0 : 1];
    home.set([x, y, z, len * (0.75 + Math.random() * 0.6)], i * 4);
    seed.set([Math.random(), Math.random(), Math.random(), s * 1.7], i * 4);
    c.set(top).offsetHSL((Math.random() - 0.5) * 0.03, 0, (Math.random() - 0.5) * 0.08).toArray(back, i * 3);
    c.set(low).toArray(belly, i * 3);
  }
  geo.instanceCount = count;
  geo.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 4));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.setAttribute('aBack', new THREE.InstancedBufferAttribute(back, 3));
  geo.setAttribute('aBelly', new THREE.InstancedBufferAttribute(belly, 3));
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: shared.uTime, uCaustic: shared.uCaustic, uPush: shared.uPush, ...shared.water },
    vertexShader: `
      uniform float uTime; uniform vec4 uPush[${OCEAN_NEAR}];
      attribute vec4 aHome; attribute vec4 aSeed; attribute vec3 aBack; attribute vec3 aBelly; attribute float aPart;
      varying vec3 vW; varying vec3 vCol; varying vec3 vN;
      // 무리 전체가 함께 흐르며 크게 원을 그리고(aSeed.w), 저마다 조금씩 어긋남.
      // 원을 도는 빠르기가 나머지 흔들림보다 늘 커서, 멈칫하다 뒤로 휙 돌아서는 일이 없음
      vec3 path(float t) {
        vec3 s = aSeed.xyz * 6.283;
        float w = (0.3 + 0.06 * sin(aSeed.w * 3.0)) * (sin(aSeed.w * 5.0) < 0.0 ? -1.0 : 1.0);
        float a = t * w + aSeed.w * 2.0 + (aSeed.x - 0.5) * 1.8;
        vec3 g = vec3(sin(t * 0.13 + aSeed.w) * 0.35, sin(t * 0.17 + aSeed.w * 2.0) * 0.17, cos(t * 0.11 + aSeed.w * 1.3) * 0.35);
        return g + vec3(cos(a) * 0.75 + sin(t * 0.27 + s.y) * 0.12, sin(t * 0.47 + s.z) * 0.12, sin(a) * 0.75 + cos(t * 0.31 + s.x) * 0.12);
      }
      void main() {
        float len = aHome.w;
        vec3 at = aHome.xyz + path(uTime);
        vec3 v = path(uTime + 0.05) - path(uTime - 0.05);
        // 큰 동물·다이버가 다가오면 물러남
        for (int i = 0; i < ${OCEAN_NEAR}; i++) {
          if (uPush[i].w <= 0.0) continue;
          vec3 to = at - uPush[i].xyz;
          float d = length(to);
          float R = uPush[i].w + 0.7;
          float k = 1.0 - smoothstep(R * 0.4, R * 1.5, d);
          at += to / max(d, 0.2) * k * R * 0.8;
        }
        at.y = min(at.y, -0.35);
        v.y *= 0.4; // 머리를 너무 들거나 숙이지 않게
        vec3 f = normalize(v + vec3(1e-5, 0.0, 0.0));
        vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
        vec3 u = cross(f, r);
        vec3 p = position;
        float tail = smoothstep(0.25, -0.55, p.z);
        p.x += sin(uTime * (7.0 + aSeed.x * 4.0) + p.z * 5.0 + aSeed.y * 40.0) * 0.09 * tail;
        vec3 w = at + (r * p.x + u * p.y + f * p.z) * len;
        vec3 n = aPart > 0.5 ? r : normalize(r * p.x * 5.0 + u * p.y * 1.6 + f * p.z * 0.1);
        vN = n; vW = w;
        vCol = mix(mix(aBelly, aBack, smoothstep(-0.09, 0.05, position.y)), aBack * 1.15, aPart * 0.7);
        // 눈: 머리 옆 어두운 점 대신 머리끝을 살짝 짙게
        vCol *= 1.0 - 0.35 * smoothstep(0.36, 0.42, position.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime; uniform float uCaustic; varying vec3 vW; varying vec3 vCol; varying vec3 vN;
      ${WATER_FOG}
      void main() {
        vec3 n = normalize(vN);
        vec3 V = normalize(cameraPosition - vW);
        if (dot(n, V) < 0.0) n = -n;
        float sun = max(dot(n, vec3(0.323, 0.924, 0.203)), 0.0);
        float shine = pow(max(dot(reflect(-V, n), vec3(0.323, 0.924, 0.203)), 0.0), 18.0);
        float dapple = 0.85 + 0.3 * sin(vW.x * 3.1 + uTime * 1.3) * sin(vW.z * 2.7 - uTime);
        vec3 c = vCol * (0.42 + 0.95 * sun * dapple * uCaustic) + vec3(0.7, 0.85, 0.85) * shine * 0.5 * uCaustic;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb = waterFog(gl_FragColor.rgb, vW);
      }`
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'OceanReefLife';
  mesh.frustumCulled = false;
  return mesh;
}
