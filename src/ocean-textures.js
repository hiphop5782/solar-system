import * as THREE from 'three';
import { TV_BROWSER } from './tv-remote.js?v=246';

// 바다 표면 질감: 바위·모래·산호 폴립·물고기 비늘. 그림 파일 없이 처음 잠수할 때 한 번 계산해서 계속 씀.
// 모두 이어 붙여도 이음새가 없는 무늬. ocean-models.js 의 patchOceanMaterial 이 읽음.
//  바위·모래·산호: R·G = 기울기(울퉁불퉁함), B = 높이(0~1), A = 넓은 얼룩(0~1)
//  비늘: RGB = 노멀맵, A = 높이
export const LITE = TV_BROWSER;
const N = LITE ? 128 : 256;

const fract = (v) => v - Math.floor(v);
const hash = (x, y, s) => fract(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);
const mod = (a, n) => ((a % n) + n) % n;
const smooth = THREE.MathUtils.smoothstep;

// 한 변에 cells 칸짜리 이어지는 노이즈 (0~1), u·v 는 0~1
function noise(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const h = (i, j) => hash(mod(xi + i, cells), mod(yi + j, cells), seed);
  const a = h(0, 0) + (h(1, 0) - h(0, 0)) * fx;
  const b = h(0, 1) + (h(1, 1) - h(0, 1)) * fx;
  return a + (b - a) * fy;
}
function fbm(u, v, cells, seed, oct = 4) {
  let sum = 0;
  let amp = 0.5;
  let tot = 0;
  for (let i = 0; i < oct; i++) {
    sum += noise(u, v, cells << i, seed + i) * amp;
    tot += amp;
    amp *= 0.5;
  }
  return sum / tot;
}
// 가장 가까운 점과 두 번째 점까지 거리(칸 단위)
function cells2(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let d1 = 9;
  let d2 = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = mod(xi + i, cells);
      const cy = mod(yi + j, cells);
      const dx = xi + i + 0.15 + hash(cx, cy, seed) * 0.7 - x;
      const dy = yi + j + 0.15 + hash(cx, cy, seed + 9) * 0.7 - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) d2 = d;
    }
  }
  return [d1, d2];
}

function bake(height, broad, strength, asNormal = false) {
  const H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = height(x / N, y / N);
  const data = new Uint8Array(N * N * 4);
  const at = (x, y) => H[mod(y, N) * N + mod(x, N)];
  const k = (strength * N) / 256;
  const byte = (v) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const gx = (at(x - 1, y) - at(x + 1, y)) * k;
      const gy = (at(x, y - 1) - at(x, y + 1)) * k;
      const l = Math.sqrt(gx * gx + gy * gy + 1);
      const i = (y * N + x) * 4;
      data[i] = byte((gx / l) * 0.5 + 0.5);
      data[i + 1] = byte((gy / l) * 0.5 + 0.5);
      data[i + 2] = byte(asNormal ? 0.5 + 0.5 / l : at(x, y));
      data[i + 3] = byte(asNormal ? at(x, y) : broad(x / N, y / N));
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = LITE ? 1 : 4;
  tex.needsUpdate = true;
  return tex;
}

const make = {
  // 갈라지고 패인 바위 + 구멍
  rock: () =>
    bake(
      (u, v) => {
        const w = fbm(u, v, 4, 31, 3) * 0.26;
        const [d1, d2] = cells2(fract(u + w), fract(v + w * 0.7), 5, 3);
        const crack = smooth(d2 - d1, 0, 0.22);
        const ridge = 1 - Math.abs(fbm(u, v, 5, 7, 4) * 2 - 1);
        const [p1] = cells2(u, v, 17, 11);
        const pit = smooth(p1, 0.1, 0.42);
        return THREE.MathUtils.clamp(0.16 + crack * 0.17 + ridge * 0.42 + pit * 0.15 + (fbm(u, v, 18, 51, 3) - 0.4) * 0.45, 0, 1);
      },
      (u, v) => smooth(fbm(u, v, 3, 91, 4), 0.3, 0.7),
      5
    ),
  // 물결 자국 난 모래 + 알갱이·조개 조각
  sand: () =>
    bake(
      (u, v) => {
        const w = fbm(u, v, 3, 17, 3);
        const ripple = 0.5 + 0.5 * Math.sin((v * 7 + w * 1.6) * Math.PI * 2);
        const grain = noise(u, v, 96, 5);
        const [d1] = cells2(u, v, 14, 23);
        const shell = hash(Math.floor(u * 14), Math.floor(v * 14), 41) > 0.8 ? 1 - smooth(d1, 0.05, 0.16) : 0;
        return THREE.MathUtils.clamp(0.2 + Math.pow(ripple, 1.4) * 0.36 + grain * 0.22 + shell * 0.25, 0, 1);
      },
      (u, v) => fbm(u, v, 4, 63, 4),
      2.6
    ),
  // 산호: 오톨도톨한 폴립
  polyp: () =>
    bake(
      (u, v) => {
        const [d1, d2] = cells2(u, v, 11, 29);
        const cup = smooth(d2 - d1, -0.08, 0.55);
        const hole = 1 - smooth(d1, 0.06, 0.2);
        return THREE.MathUtils.clamp(0.12 + cup * 0.6 - hole * 0.4 + (fbm(u, v, 12, 77, 3) - 0.5) * 0.4, 0, 1);
      },
      (u, v) => fbm(u, v, 3, 83, 3),
      3.2
    ),
  // 기와처럼 겹친 비늘 (v 가 커지는 쪽이 꼬리)
  scale: () =>
    bake(
      (u, v) => {
        const C = 8;
        let h = 0;
        // 앞줄이 뒷줄을 덮음: 덮는 비늘부터 찾음
        const row = Math.floor(v * C * 2);
        for (let k = 0; k < 3; k++) {
          const r = row - 1 + 1 - k;
          const off = mod(r, 2) * 0.5;
          const cx = u * C - off;
          const dx = fract(cx) - 0.5;
          const dy = (v * C * 2 - r) / 2 - 0.02;
          const d = Math.sqrt(dx * dx * 1.25 + dy * dy * 0.62);
          if (d < 0.72 && k > 0) {
            h = 0.35 + 0.65 * smooth(d, 0.1, 0.6) * (1 - smooth(d, 0.62, 0.72));
            h += Math.sin(Math.atan2(dx, dy) * 22) * 0.03;
            break;
          }
        }
        return THREE.MathUtils.clamp(h, 0, 1);
      },
      null,
      1.5,
      true
    ),
  // 상어 살결·거친 피부: 잔 알갱이
  hide: () => bake((u, v) => fbm(u, v, 24, 13, 3), null, 1.6, true)
};

const made = {};
export const oceanTexture = (name) => made[name] || (made[name] = make[name]());
