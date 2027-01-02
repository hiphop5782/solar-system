import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DIVE_SITES, SEA_CREATURES } from './data/ocean.js?v=374';
import { buildLocator, preloadLocator } from './ocean-locator.js?v=374';
import { isOpenPlace } from './free-access.js?v=374';
import { createReefLife } from './ocean-life.js?v=374';
import { CREATURE_BUILDERS, siteModelsReady, disposeObject, dressSkin, loadSiteModels, patchOceanMaterial, OCEAN_NEAR } from './ocean-models.js?v=374';
import * as DECOR from './ocean-decor.js?v=374';
import { createOceanAudio } from './ocean-audio.js?v=374';
import { LITE } from './ocean-textures.js?v=374';
import { updateLiteCaustic, fitShapes, dropShapes, warmText, warmPrograms } from './tv-lite.js?v=374';
import { isStrained } from './perf-governor.js?v=374';
import { createBehavior } from './ocean-behavior.js?v=374';
import { SITE_EVENTS, EVENT_INFO, CLEANING_CLIENT, createEventStage, eventCreatures } from './ocean-events.js?v=374';
import { remote, remoteKey, isTvOnlyKey, looksLikeTv, setRemote, remoteTargets, focusRemote, moveRemote, pressRemote, armBackGuard } from './tv-remote.js?v=374';
import { fitOneLine } from './tour-ui.js?v=374';
import { SEA_FACTS, STATUS_LABEL } from './data/ocean-facts.js?v=374';
import { createOceanDex } from './ocean-dex.js?v=374';
import { createReefSplat, splatWanted, SPLAT_SITES } from './ocean-splat.js?v=374';
import { createMounds, moundsWanted, nearIndex, MOUND_SITES } from './ocean-mounds.js?v=374';

// 다이버 바닷속 탐험: 1 단위 = 1m, 수면은 y = 0, 수심 d 는 y = -d
// 카메라가 곧 다이버의 눈(1인칭)입니다.
const AREA = { x: 0, z: -18, r: 62 };
const TERRAIN_SIZE = 280;
const FOUND_KEY = 'solar.ocean.found';
const START = new THREE.Vector3(0, -3.5, 10);
const SWIM_SPEED = 1.5;
const TURN_SPEED = 1.6; // A·D 회전 속도(라디안/초)
const HEAD_CLEAR = 0.7;
const HEAD_UP = 0.32; // 수면 위로 고개를 내밀 수 있는 높이

// 🌤️ 시간대·날씨: 물빛(tint·dark), 햇빛(sun·rays), 물 밖 하늘 색, 비
const WEATHER = {
  clear: { icon: '☀️', label: '맑은 낮', sunUp: 0.75, tint: [1, 1, 1], dark: 1, sun: 1, rays: 1, sunCol: '#fff4dc', skyTop: '#2f7fd6', skyHor: '#c4e6ff', rain: 0, cloud: 0.25 },
  sunset: { icon: '🌅', label: '노을 질 무렵', sunUp: 0.08, tint: [1.22, 0.8, 0.56], dark: 0.8, sun: 0.65, rays: 0.8, sunCol: '#ff9a55', skyTop: '#3b4288', skyHor: '#ffad6b', rain: 0, cloud: 0.35 },
  rain: { icon: '🌧️', label: '비 오는 날', sunUp: 0.6, tint: [0.8, 0.86, 0.9], dark: 0.66, sun: 0.28, rays: 0.12, sunCol: '#cfd6dc', skyTop: '#5d6772', skyHor: '#a9b3bb', rain: 1, cloud: 0.95 }
};
const WEATHER_ORDER = ['clear', 'sunset', 'rain'];
const SURFACE_Y = -0.45;
const SUN_DIR = new THREE.Vector3(0.35, 1, 0.22).normalize();
const AUTO_SPEED = 1.05;
// 큰 생물은 바닥에서 더 떨어져 헤엄침
// 종마다 움직이는 방식 (data 의 r > 0 이면 헤엄, r = 0 이면 제자리 — crawl 은 r = 0 이어도 바닥을 기어다님)
const MOVE = {
  wander: ['bluetang', 'butterfly', 'parrotfish', 'emperorangel', 'stripedbeak', 'garibaldi', 'kobudai', 'napoleon', 'sheephead', 'grouper', 'seabass', 'rockfish', 'filefish', 'moorishidol', 'cuttlefish', 'boxfish', 'lionfish', 'carp', 'mandarinfish', 'nileperch', 'elephantfish'],
  dart: ['triggerfish', 'puffer'],
  patrol: ['reefshark', 'hammerhead', 'eagleray'],
  cruise: ['whaleshark', 'manta', 'sunfish', 'crocodile'],
  breathe: ['turtle', 'humpback', 'sealion', 'galapagossealion', 'dolphin', 'penguin', 'gentoo', 'weddellseal', 'orca', 'riverotter', 'softshell', 'nilesoftshell', 'boto', 'manatee', 'arapaima'],
  bottom: ['leopardshark', 'stingray', 'batray', 'marineiguana', 'icefish', 'catfish', 'motoro', 'electriceel'],
  walk: ['hippo'],
  drift: ['moonjelly', 'squid', 'combjelly'],
  crawl: ['crab', 'lobster', 'octopus', 'nudibranch', 'seacucumber', 'seaspider', 'mittencrab']
};
const MOVE_OF = Object.fromEntries(Object.entries(MOVE).flatMap(([m, ids]) => ids.map((id) => [id, m])));
const CRAWL_SPEED = { crab: 0.12, lobster: 0.07, octopus: 0.1, nudibranch: 0.012, seacucumber: 0.01, seaspider: 0.05, mittencrab: 0.1 };
// 바다 전체의 여유: 생물 빠르기에 모두 곱함
const CALM = 0.7;
const AGENT = { wander: [0.75, 1], dart: [1.6, 0.7], bottom: [0.6, 0.8], walk: [0.35, 1], drift: [0.25, 0.6], crawl: [1.2, 1] }; // [돌기 빠르기, 속도 배율]
const BURROW = new Set(['gardeneel', 'moray']); // 일부러 모래·바위 구멍에 몸을 묻는 친구
const _box = new THREE.Box3();
const _size = new THREE.Vector3();

const ON_SAND = new Set(['crab', 'mittencrab', 'lobster']); // 다리로 선 친구: 바위 없는 평평한 자리에 세우고 발밑 그림자를 붙임
const CLEARANCE = { whaleshark: 2.6, humpback: 4, manta: 1.6, dolphin: 1.6, eagleray: 1.2, hammerhead: 1.4, sunfish: 1.8, barracuda: 1.2, trevally: 1.2 };

const UP = new THREE.Vector3(0, 1, 0);

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise2(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = THREE.MathUtils.lerp(hash2(xi, zi), hash2(xi + 1, zi), u);
  const b = THREE.MathUtils.lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u);
  return THREE.MathUtils.lerp(a, b, v) * 2 - 1;
}

function fbm(x, z) {
  return noise2(x, z) * 0.55 + noise2(x * 2.1 + 7, z * 2.1 - 3) * 0.28 + noise2(x * 4.3 - 5, z * 4.3 + 9) * 0.17;
}

const smooth = THREE.MathUtils.smoothstep;

// 산호 언덕(봄미): x, z, 반지름, 높이
const REEF_BOMMIES = [
  [-7, -15, 4.5, 5.5], [12, -22, 5, 6.5], [-17, -30, 6, 8], [5, -38, 4.5, 7], [22, -7, 4, 4.5], [-24, -11, 5, 5],
  [-2, -54, 7, 10], [-32, -42, 6, 7], [28, -34, 5, 7.5], [16, -50, 5, 6], [-12, 2, 3.5, 3], [-3, -27, 3, 3.5]
];

// 강: 물길은 z 방향으로 살짝 굽이치고, 양쪽 둑은 물 밖까지 올라감
const riverMid = (z) => Math.sin(z * 0.03) * 5;
function riverBed(x, z, half, depth) {
  const d = Math.abs(x - riverMid(z)) + fbm(x * 0.05, z * 0.05) * 4;
  return smooth(d, half, half + 24) * (depth + 2.4) + fbm(x * 0.05 + 3, z * 0.03) * 0.8 + Math.sin(z * 1.1 + fbm(x * 0.1, z * 0.1) * 4) * 0.05;
}

// 바닥(=장소 수심) 기준 높이(m)
const TERRAIN = {
  reef(x, z) {
    let h = fbm(x * 0.06, z * 0.06) * 0.6 + Math.sin(x * 1.4 + fbm(x * 0.1, z * 0.1) * 4) * 0.05;
    for (const [bx, bz, r, H] of REEF_BOMMIES) {
      const d2 = ((x - bx) ** 2 + (z - bz) ** 2) / (r * r * 2.6);
      // 꼭대기가 둥글넓적한 산호 언덕
      if (d2 < 4) h += H * (1 - smooth(Math.sqrt(d2) + fbm(x * 0.2, z * 0.2) * 0.25, 0.3, 1.25)) * (0.85 + 0.3 * fbm(x * 0.35, z * 0.35));
    }
    // 북쪽 끝은 깊고 푸른 바다로 떨어지는 절벽
    return h - smooth(-z, 66, 105) * 16;
  },
  jeju(x, z) {
    // 동쪽(+x)은 문섬 바위 절벽, 나머지는 큰 바윗덩이 밭
    const wall = smooth(x + Math.sin(z * 0.09) * 4 + fbm(x * 0.05, z * 0.05) * 5, 9, 22);
    const h =
      Math.pow(Math.abs(fbm(x * 0.07, z * 0.07)), 0.75) * 7 +
      fbm(x * 0.03, z * 0.03) * 2.5 +
      wall * 15 * (0.85 + 0.25 * fbm(x * 0.2, z * 0.2)) +
      wall * Math.abs(noise2(x * 0.3, z * 0.3)) * 2.5 +
      Math.abs(noise2(x * 0.5, z * 0.5)) * 0.5;
    return h - smooth(-z, 60, 100) * 8;
  },
  kelp(x, z) {
    return fbm(x * 0.045, z * 0.045) * 2.2 + Math.max(0, fbm(x * 0.12 + 5, z * 0.12)) * 3 + Math.abs(noise2(x * 0.6, z * 0.6)) * 0.25;
  },
  kerama(x, z) {
    // 오키나와 게라마: 하얀 모래 물길 양옆으로 산호 언덕이 빽빽, 북쪽 끝은 깊고 파란 바다로 비탈 (클로드)
    const ch = Math.abs(x + Math.sin(z * 0.07) * 6 + fbm(x * 0.04, z * 0.04) * 4);
    const bank = smooth(ch, 5, 12);
    const patch = Math.max(0, fbm(x * 0.1 + 21, z * 0.1 + 7) + 0.1);
    const head = Math.pow(patch, 0.8) * 4.2 * bank * (0.8 + 0.4 * noise2(x * 0.35, z * 0.35));
    const ripple = Math.sin(z * 0.8 + fbm(x * 0.05, z * 0.05) * 5) * 0.05;
    return fbm(x * 0.03, z * 0.03) * 0.7 + ripple + bank * 1.2 + head - smooth(-z, 64, 100) * 10;
  },
  lagoon(x, z) {
    // 하얀 모래 평원에 둥근 산호 덩어리가 띄엄띄엄, 북쪽은 깊은 물길
    const ripple = Math.sin(x * 0.9 + fbm(x * 0.05, z * 0.05) * 6) * 0.06;
    const patch = Math.max(0, fbm(x * 0.085 + 11, z * 0.085 - 4) - 0.18);
    const head = Math.pow(patch, 0.7) * 5.5 * (0.8 + 0.4 * noise2(x * 0.4, z * 0.4));
    return fbm(x * 0.03, z * 0.03) * 0.8 + ripple + head - smooth(-z, 62, 100) * 9;
  },
  wall(x, z) {
    // 서쪽(-x)은 위가 평평한 산호 절벽, 동쪽은 점점 깊어지는 파란 바다
    const edge = -x + Math.sin(z * 0.08) * 5 + fbm(x * 0.05, z * 0.05) * 5;
    const cliff = smooth(edge, 4, 15);
    const top = cliff * (11 + fbm(x * 0.1, z * 0.1) * 1.5);
    const buttress = cliff * (1 - cliff) * 4 * Math.max(0, noise2(z * 0.18, 3)) * 5;
    const knobs = Math.max(0, fbm(x * 0.12 + 3, z * 0.12) - 0.25) * 6 * (1 - cliff);
    return top + buttress + knobs + fbm(x * 0.06, z * 0.06) * 0.7 - smooth(x, 20, 70) * 10;
  },
  galapagos(x, z) {
    // 화산섬 바위 비탈: 한쪽은 검은 용암 바위 언덕, 가운데는 모래 골짜기, 큰 바위가 드문드문
    const slope = smooth(x + Math.sin(z * 0.07) * 6 + fbm(x * 0.04, z * 0.04) * 6, -6, 30) * 9;
    const boulders = Math.pow(Math.max(0, fbm(x * 0.11 + 5, z * 0.11) - 0.1), 1.2) * 5;
    const ledges = Math.abs(noise2(x * 0.3, z * 0.3)) * 0.5 * smooth(slope, 1, 4);
    return slope + boulders + ledges + fbm(x * 0.03, z * 0.03) * 1.5 - smooth(-z, 60, 100) * 8;
  },
  lava(x, z) {
    // 굳은 용암이 손가락처럼 뻗은 능선과 모래 골짜기
    const ridge = 1 - Math.abs(noise2(x * 0.055 + fbm(x * 0.02, z * 0.02) * 1.5, z * 0.022));
    const lobes = Math.pow(Math.max(0, ridge), 3.2) * 6.5;
    const blocky = Math.abs(noise2(x * 0.35, z * 0.35)) * 0.6 * smooth(lobes, 0.5, 2);
    return lobes + blocky + fbm(x * 0.04, z * 0.04) * 1.2 - smooth(-z, 60, 100) * 8;
  },
  antarctica(x, z) {
    // 얼음이 긁고 간 완만한 바위 바닥, 북쪽은 깊은 바다
    return fbm(x * 0.04, z * 0.04) * 2 + Math.pow(Math.max(0, fbm(x * 0.1 + 9, z * 0.1) - 0.08), 1.1) * 5 + Math.abs(noise2(x * 0.4, z * 0.4)) * 0.35 - smooth(-z, 62, 100) * 9;
  },
  hangang: (x, z) => riverBed(x, z, 24, 8.5) + Math.max(0, fbm(x * 0.12 + 2, z * 0.12) - 0.25) * 2.6,
  nile: (x, z) => riverBed(x, z, 28, 8) + Math.max(0, fbm(x * 0.09 + 6, z * 0.09) - 0.2) * 3.2,
  amazon: (x, z) => riverBed(x, z, 38, 9) + Math.max(0, fbm(x * 0.07 + 4, z * 0.07) - 0.1) * 2.4,
  dokdo(x, z) {
    // 서쪽은 섬 뿌리 바위 절벽, 바닥엔 큰 화산 바위가 흩어짐
    const wall = smooth(-x + Math.sin(z * 0.1) * 4 + fbm(x * 0.05, z * 0.05) * 5, 10, 26);
    const boulders = Math.pow(Math.abs(fbm(x * 0.09, z * 0.09)), 0.8) * 5;
    return boulders + fbm(x * 0.03, z * 0.03) * 2 + wall * 14 * (0.85 + 0.3 * fbm(x * 0.2, z * 0.2)) + Math.abs(noise2(x * 0.5, z * 0.5)) * 0.5 - smooth(-z, 60, 100) * 8;
  }
};

// 지형별 바위색·얼룩 산호색·바위가 드러나는 정도
const CORAL_MOTTLE = ['#7d7a4f', '#7b5d6b', '#a0644a', '#5f7d78', '#8f8a5a', '#6e5a7e'];
const TERRAIN_STYLE = {
  reef: { rock: '#8a7656', mottle: CORAL_MOTTLE, rocky: (rel, steep) => smooth(rel, 1.2, 3) },
  jeju: { rock: '#625c51', mottle: ['#9a5470', '#b0646a', '#7a5f94', '#a87a4c', '#5e6f6a', '#c06a86'], rocky: (rel, steep) => Math.max(steep * 1.4, smooth(rel, 2, 5)) },
  kelp: { rock: '#57503f', mottle: null, rocky: (rel, steep) => steep * 1.3 + smooth(rel, 2.2, 4) },
  kerama: { rock: '#b8a078', mottle: ['#c58a6a', '#9a7fb0', '#7fa6a0', '#c4b26c', '#d08aa0', '#8fb0d0'], rocky: (rel, steep) => smooth(rel, 0.9, 2.2) },
  lagoon: { rock: '#b49a72', mottle: ['#c58a6a', '#9a7fb0', '#7fa6a0', '#c4b26c', '#d08aa0'], rocky: (rel, steep) => smooth(rel, 0.9, 2.2) },
  wall: { rock: '#7a6a52', mottle: ['#7d5a5e', '#8a6648', '#665a74', '#5a7066', '#86784a', '#8a5a64'], rocky: (rel, steep) => Math.max(steep * 1.2, smooth(rel, 2, 4)) },
  lava: { rock: '#2b2a29', mottle: ['#5c5a3e', '#4d5a52', '#6a5848'], rocky: (rel, steep) => Math.max(steep * 1.5, smooth(rel, 1, 2.5)) },
  galapagos: { rock: '#34322f', mottle: ['#5a5a3e', '#6a4a3e', '#4d5a52', '#7a6a4a'], rocky: (rel, steep) => Math.max(steep * 1.5, smooth(rel, 1.5, 3.5)) },
  antarctica: { rock: '#4f5358', mottle: ['#6e6a58', '#7a5a5e', '#5c6a66', '#8a7a5a'], rocky: (rel, steep) => Math.max(steep * 1.4, smooth(rel, 1.4, 3.2)) },
  hangang: { rock: '#7d776a', mottle: ['#7d7f5a', '#8a8268', '#6a7550'], rocky: (rel, steep) => smooth(rel, 0.9, 1.8) * 0.8 * (1 - smooth(rel, 3, 5)) },
  nile: { rock: '#7a6244', mottle: ['#8a7a4a', '#6f7a45', '#9a7a50'], rocky: (rel, steep) => smooth(rel, 0.9, 1.8) * (1 - smooth(rel, 3.5, 6)) },
  amazon: { rock: '#6a5232', mottle: ['#7a6236', '#5f6436', '#8a6a3c'], rocky: (rel, steep) => smooth(rel, 0.8, 2) * 0.7 * (1 - smooth(rel, 4, 7)) },
  dokdo: { rock: '#5d5a55', mottle: ['#6b5a3a', '#7a4f5a', '#5a6a4a', '#8a6a4a'], rocky: (rel, steep) => Math.max(steep * 1.4, smooth(rel, 2, 5)) }
};

const moteVertex = `
  uniform vec3 uCam; uniform float uBox; uniform float uTime; uniform float uSize; uniform float uPx;
  attribute float aSeed; varying float vFade;
  void main() {
    vec3 p = position * uBox;
    p.y += uTime * 0.05 * (aSeed - 0.4);
    p.x += sin(uTime * 0.3 + aSeed * 40.0) * 0.4;
    p.z += cos(uTime * 0.25 + aSeed * 30.0) * 0.4;
    vec3 w = mod(p - uCam, uBox) - uBox * 0.5;
    vec4 mv = viewMatrix * vec4(uCam + w, 1.0);
    float d = length(w);
    vFade = smoothstep(uBox * 0.5, uBox * 0.2, d) * smoothstep(0.3, 1.2, d);
    gl_PointSize = clamp(uSize * (0.5 + aSeed) * uPx / max(0.1, -mv.z), 1.0, 12.0);
    gl_Position = projectionMatrix * mv;
  }`;
const moteFragment = `
  uniform vec3 uColor; uniform float uAlpha; varying float vFade;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(uColor, smoothstep(1.0, 0.1, r) * vFade * uAlpha);
  }`;

// 물 밖에서 보이는 빗줄기: 카메라 둘레 상자 안에서 계속 떨어지는 짧은 선
function createRainStreaks(count = 900) {
  const pos = new Float32Array(count * 2 * 3);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 30;
    const y = Math.random() * 14;
    const z = (Math.random() - 0.5) * 30;
    pos.set([x, y, z, x, y, z], i * 6);
    end[i * 2] = 0;
    end[i * 2 + 1] = 1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uK: { value: 0 } },
    vertexShader: `
      attribute float aEnd; uniform vec3 uCam; uniform float uTime; varying float vA;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - uTime * 11.0, 14.0) - 1.0;
        p.x = mod(p.x - uCam.x + 15.0, 30.0) - 15.0 + uCam.x;
        p.z = mod(p.z - uCam.z + 15.0, 30.0) - 15.0 + uCam.z;
        p += vec3(0.12, 0.55, 0.0) * aEnd;
        vA = (1.0 - aEnd) * 0.5 + 0.2;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'uniform float uK; varying float vA; void main(){ gl_FragColor = vec4(0.85, 0.9, 0.95, vA * 0.45 * uK); }'
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  return lines;
}

function createMotes(count) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([Math.random(), Math.random(), Math.random()], i * 3);
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const pts = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      vertexShader: moteVertex,
      fragmentShader: moteFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCam: { value: new THREE.Vector3() },
        uBox: { value: 24 },
        uTime: { value: 0 },
        uSize: { value: 0.035 },
        uPx: { value: 400 },
        uColor: { value: new THREE.Color('#f2fbff') },
        uAlpha: { value: 0.45 }
      }
    })
  );
  pts.frustumCulled = false;
  return pts;
}

// 날숨 거품: 입 아래에서 나와 마스크 옆을 스쳐 수면으로 올라감
const BUBBLE_MAX = 220;
function createBubbles() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BUBBLE_MAX * 3), 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(BUBBLE_MAX), 1));
  const pts = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uPx: { value: 400 } },
      vertexShader: `
        uniform float uPx; attribute float aSize; varying float vOn;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vOn = step(0.001, aSize);
          gl_PointSize = clamp(aSize * uPx / max(0.05, -mv.z), 0.0, 90.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vOn;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r = length(q) * 2.0;
          float rim = smoothstep(1.0, 0.82, r) * smoothstep(0.45, 0.92, r);
          float shine = smoothstep(0.32, 0.0, length(q - vec2(-0.16, -0.18)));
          float a = (rim * 0.75 + shine * 0.9 + 0.08 * step(r, 0.95)) * vOn;
          gl_FragColor = vec4(mix(vec3(0.82, 0.96, 1.0), vec3(1.0), shine), a);
        }`
    })
  );
  pts.frustumCulled = false;
  pts.renderOrder = 10;
  const pool = Array.from({ length: BUBBLE_MAX }, () => ({ on: false, p: new THREE.Vector3(), v: 0, s: 0, ph: 0 }));
  return { pts, pool };
}

// 🍞 먹이 알갱이: 동글동글 노릇한 점, 천천히 가라앉음
const FOOD_MAX = 48;
function createPellets() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FOOD_MAX * 3), 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(FOOD_MAX), 1));
  const pts = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uPx: { value: 400 } },
      vertexShader: `
        uniform float uPx; attribute float aSize; varying float vOn;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vOn = step(0.001, aSize);
          gl_PointSize = clamp(aSize * uPx / max(0.05, -mv.z), 0.0, 40.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vOn;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r = length(q) * 2.0;
          if (r > 1.0 || vOn < 0.5) discard;
          float lit = 0.75 + 0.45 * smoothstep(0.5, 0.0, length(q - vec2(-0.15, -0.18)));
          gl_FragColor = vec4(vec3(0.86, 0.55, 0.22) * lit, smoothstep(1.0, 0.8, r));
        }`
    })
  );
  pts.frustumCulled = false;
  pts.renderOrder = 9;
  const pool = Array.from({ length: FOOD_MAX }, () => ({ on: false, p: new THREE.Vector3(), v: 0, life: 0, ph: 0, by: null, eaten: false }));
  return { pts, pool };
}

export function createOceanController({ scene, camera, controls, ambientLight, onGlobePick }) {
  const canvas = controls.domElement;
  const hud = document.getElementById('ocean-hud');
  const $ = (id) => document.getElementById(id);
  const audio = createOceanAudio();
  const SOUNDY = new Set(['dolphin', 'humpback', 'sealion', 'galapagossealion', 'parrotfish']); // 소리를 내는 생물
  const heard = [];
  const el = {
    soundBtn: $('btn-ocean-sound'),
    actions: document.querySelector('#ocean-hud .ocean-actions'),
    uiBtn: $('btn-ocean-ui'),
    resetBtn: $('btn-ocean-reset'),
    dexBtn: $('btn-ocean-dex'),
    caption: $('ocean-caption'),
    weatherBtn: $('btn-ocean-weather'),
    tvBtn: $('btn-ocean-tv'),
    fade: $('ocean-fade'),
    showTitle: $('ocean-show-title'),
    tour: $('ocean-tour'),
    fact: $('ocean-fact'),
    title: $('ocean-site'),
    depth: $('ocean-depth'),
    zone: $('ocean-zone'),
    stats: $('ocean-stats'),
    infoTitle: $('ocean-info-title'),
    infoText: $('ocean-info-text'),
    book: $('ocean-book'),
    auto: $('btn-ocean-auto'),
    find: $('btn-ocean-find'),
    feed: $('btn-ocean-feed'),
    sitesBtn: $('btn-ocean-sites'),
    sites: $('ocean-sites')
  };

  let active = false;
  let site = null;
  let root = null;
  let parts = null;
  let creatures = [];
  let grazeSpots = []; // 거북·이구아나가 뜯어 먹을 풀이 있는 자리
  let saved = null;
  let time = 0;
  let diveTime = 0;
  let yaw = 0;
  let pitch = -0.2;
  let kick = 0;
  let breath = 0;
  let autoSwim = false;
  let pendingFollow = '';
  // 자동헤엄: tour = 바다를 이리저리 둘러보며 헤엄, watch = 발견한 생물을 카메라로 따라가며 보여줌
  let autoMode = 'tour';
  let waypoint = null;
  let wpTimer = 0;
  let travelYaw = 0;
  let watch = null;
  let scanTimer = 0;
  const watchedAt = new Map();
  let turnGoal = null;
  let handsOff = 0; // 손을 뗀 지 몇 초 (사건 중이면 카메라가 사건을 천천히 따라봄)
  let hudTimer = 0;
  let pointer = null;
  let found = loadFound();
  // 📖 전체 도감·오늘의 미션(ocean-dex.js): 도감 칸을 누르면 그 바다로 가서 그 친구를 따라감
  const dex = createOceanDex({
    sites: DIVE_SITES,
    creatures: SEA_CREATURES,
    getFound: () => found,
    canGo: () => active && !showMode,
    onGo: (siteId, creatureId) => {
      if (!active || showMode) return;
      if (site.id !== siteId) {
        const wasAuto = autoSwim;
        if (!enter(siteId)) return;
        if (wasAuto) setAutoSwim(true);
        notifyChange();
      }
      const c = creatureId && creatures.find((x) => x.id === creatureId);
      if (c) followCreature(c);
      else if (!creatureId) el.find.click();
    }
  });
  dex.onChange = () => active && renderBook();
  let bubbles = null;
  let pellets = null;
  // ✨ 특별한 순간(용암 분출·고래 사냥 등): 바다마다 가끔 일어남
  let stage = null;
  let weather = 'clear';
  const wx = { tint: new THREE.Color(1, 1, 1), dark: 1, sun: 1, rays: 1, sunCol: new THREE.Color('#fff4dc'), skyTop: new THREE.Color('#2f7fd6'), skyHor: new THREE.Color('#c4e6ff'), rain: 0, cloud: 0.25, sunUp: 0.75 };
  const wxGoal = { tint: new THREE.Color(), sunCol: new THREE.Color(), skyTop: new THREE.Color(), skyHor: new THREE.Color() };
  let surfacedOnce = false;
  let eventTimer = Infinity;
  let eventIdx = 0;
  let pxNow = 400;
  let viewCos = 0.5;
  const evTmp = new THREE.Vector3();

  const nearList = () => ({ value: Array.from({ length: OCEAN_NEAR }, () => new THREE.Vector4(0, -999, 0, 0)) });
  // uPush: 해초를 밀치는 가까운 동물(x·y·z·닿는 거리), uShade: 그림자를 드리우는 큰 동물(A = 자리·세기, B = 방향·몸 반길이·반폭)
  const colTop = new THREE.Color();
  const colMid = new THREE.Color();
  const colLow = new THREE.Color();
  const shared = { uTime: { value: 0 }, uCaustic: { value: 1 }, uPush: nearList(), uShadeA: nearList(), uShadeB: nearList(), uClear: { value: new THREE.Vector4() }, uClearR: { value: 1 } };
  shared.water = { uWTop: { value: colTop }, uWMid: { value: colMid }, uWLow: { value: colLow }, uWEat: { value: new THREE.Vector3() }, uWDense: { value: 0 } };
  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const wish = new THREE.Vector3();
  // 🎥 부드러운 카메라: 화면(eye)은 다이버 몸(pos)이 지나온 길을 조금 늦게 따라가고, 고개는 서서히 돌기 시작해 서서히 멈춤
  const eye = new THREE.Vector3();
  const eyeV = new THREE.Vector3();
  const wishLag = new THREE.Vector3();
  const turnV = { yaw: 0, pitch: 0, ffYaw: 0, ffPitch: 0, goalYaw: 0, goalPitch: 0, on: false, was: false };
  const drag = { yaw: 0, pitch: 0 };
  let keyTurn = 0;
  let travelV = 0;
  let follow = 0; // 1 = 자동헤엄 카메라(느긋하게 따라감), 0 = 직접 조종(바로 따라감)
  let cardShift = 0; // 정보 카드가 오른쪽을 가리면 친구를 살짝 왼쪽에 둠
  let fovV = 0;
  let orbitDir = 1;
  let orbitWait = 0;
  let peek = 0; // 바위에 가려지면 더 떠올라 넘겨다보는 높이
  const FOV = 72;
  const lookDir = new THREE.Vector3();
  const right = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const keysHeld = new Set();
  const touch = { forward: false, backward: false, left: false, right: false, up: false, down: false };
  const waterTop = new THREE.Color();
  const waterMid = new THREE.Color();
  const waterLow = new THREE.Color();

  function loadFound() {
    try {
      return new Set(JSON.parse(localStorage.getItem(FOUND_KEY) || '[]').filter((id) => id in SEA_CREATURES));
    } catch {
      return new Set();
    }
  }

  function saveFound() {
    try {
      localStorage.setItem(FOUND_KEY, JSON.stringify([...found]));
    } catch {
      // 저장이 막힌 브라우저에서는 이번 탐험 동안만 기억
    }
  }

  const notifyChange = () => window.dispatchEvent(new Event('solar:state-change'));
  const trueFloor = (x, z) => TERRAIN[site.terrain](x, z) - site.depth;
  // 가벼운 모드: 노이즈 식 대신 만들어 둔 바닥 격자에서 읽음 (매 프레임 수백 번 부름)
  const floorY = LITE ? (x, z) => (sand ? sandY(x, z) : trueFloor(x, z)) : trueFloor;
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function slopeAt(x, z) {
    const e = 0.6;
    const dx = floorY(x + e, z) - floorY(x - e, z);
    const dz = floorY(x, z + e) - floorY(x, z - e);
    return Math.hypot(dx, dz) / (2 * e);
  }

  function oceanMat(opts = {}, fx = {}) {
    const m = patchOceanMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, ...opts }), shared, { fresh: !!site.river, ...fx });
    if (fx.detail === 'coral') m.userData.coral = true;
    if (fx.detail === 'leaf') m.userData.passable = true; // 풀·말·해초는 물고기가 헤치고 지나가도 됨
    return m;
  }

  // 🪨 바위·산호 높이 지도: 흩뿌린 단단한 장식의 꼭대기를 칸마다 적어 두고, 물고기는 그걸 바닥처럼 여겨 넘어감
  const SOLID_CELL = 0.5;
  let sand = null; // 눈에 보이는 바닥 격자 (buildTerrain 이 채움)
  let solidN = 0;
  let solidX0 = 0;
  let solidZ0 = 0;
  let solidTop = null;
  let floorCache = null;
  function resetSolid() {
    const half = AREA.r + 34;
    solidN = Math.ceil((half * 2) / SOLID_CELL);
    solidX0 = AREA.x - half;
    solidZ0 = AREA.z - half;
    solidTop = new Float32Array(solidN * solidN).fill(-Infinity);
    floorCache = new Float32Array(solidN * solidN).fill(NaN);
  }
  // 둥근 지붕 모양으로 찍음: 가운데가 가장 높고 가장자리로 갈수록 낮아짐
  function stampSolid(x, z, r, base, top) {
    const i0 = Math.max(0, Math.floor((x - r - solidX0) / SOLID_CELL));
    const i1 = Math.min(solidN - 1, Math.floor((x + r - solidX0) / SOLID_CELL));
    const j0 = Math.max(0, Math.floor((z - r - solidZ0) / SOLID_CELL));
    const j1 = Math.min(solidN - 1, Math.floor((z + r - solidZ0) / SOLID_CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = solidX0 + (i + 0.5) * SOLID_CELL - x;
        const dz = solidZ0 + (j + 0.5) * SOLID_CELL - z;
        const q = (dx * dx + dz * dz) / (r * r);
        if (q >= 1) continue;
        const h = base + (top - base) * Math.sqrt(1 - q);
        const k = j * solidN + i;
        if (h > solidTop[k]) solidTop[k] = h;
      }
    }
  }
  function decorTop(x, z) {
    if (!solidTop) return -Infinity;
    const i = Math.floor((x - solidX0) / SOLID_CELL);
    const j = Math.floor((z - solidZ0) / SOLID_CELL);
    if (i < 0 || j < 0 || i >= solidN || j >= solidN) return -Infinity;
    return solidTop[j * solidN + i];
  }
  // 바닥과 장식 중 높은 쪽
  const solidY = (x, z) => Math.max(floorY(x, z), decorTop(x, z));
  // 다이버 눈이 내려갈 수 있는 가장 낮은 높이: 둘레 0.45m 안의 바위·산호 꼭대기보다 위
  function diverDecor(x, z) {
    let d = decorTop(x, z);
    for (let k = 0; k < 8; k++) d = Math.max(d, decorTop(x + Math.cos((k * Math.PI) / 4) * 0.45, z + Math.sin((k * Math.PI) / 4) * 0.45));
    return d + 0.45;
  }
  const diverFloor = (x, z) => Math.max(floorY(x, z) + HEAD_CLEAR, diverDecor(x, z));
  // 물고기 떼 한 마리 한 마리용: 칸마다 한 번만 계산해 두는 대강의 바닥 (매 프레임 수백 번 부르므로)
  function roughSolidY(x, z) {
    const i = Math.floor((x - solidX0) / SOLID_CELL);
    const j = Math.floor((z - solidZ0) / SOLID_CELL);
    if (!floorCache || i < 0 || j < 0 || i >= solidN || j >= solidN) return floorY(x, z);
    const k = j * solidN + i;
    let f = floorCache[k];
    if (f !== f) f = floorCache[k] = floorY(solidX0 + (i + 0.5) * SOLID_CELL, solidZ0 + (j + 0.5) * SOLID_CELL);
    return Math.max(f, solidTop[k]);
  }

  // ---------- 장면 만들기 ----------
  function buildTerrain() {
    const seg = LITE ? 150 : 320;
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const half = TERRAIN_SIZE / 2;
    for (let i = 0; i < p.count; i++) {
      // 가운데(탐험 구역)로 갈수록 촘촘하게
      const x = AREA.x + p.getX(i) * (0.32 + 0.68 * Math.abs(p.getX(i) / half));
      const z = AREA.z + p.getZ(i) * (0.32 + 0.68 * Math.abs(p.getZ(i) / half));
      p.setXYZ(i, x, floorY(x, z), z);
    }
    geo.computeVertexNormals();
    const n = geo.attributes.normal;
    const colors = new Float32Array(p.count * 3);
    const [sandA, sandB] = site.sand.map((c) => new THREE.Color(c));
    const style = TERRAIN_STYLE[site.terrain];
    const rock = new THREE.Color(style.rock);
    // 산호초 바위는 살아 있는 산호와 해조류로 얼룩덜룩
    const mottle = (style.mottle || []).map((h) => new THREE.Color(h));
    const c = new THREE.Color();
    const m = new THREE.Color();
    const ground = new Float32Array(p.count * 2);
    const bump = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const steep = 1 - smooth(n.getY(i), 0.6, 0.97);
      const rel = p.getY(i) + site.depth;
      const speck = noise2(x * 0.7, z * 0.7) * 0.18 + 0.12;
      c.lerpColors(sandA, sandB, THREE.MathUtils.clamp(speck + steep * 0.4, 0, 1));
      // 꼭짓점 색은 모래색(모래 자리)·얼룩색(바위 자리), 바위 바탕색과 경계의 거친 모양은 셰이더가 그림
      const rocky = THREE.MathUtils.clamp(style.rocky(rel, steep), 0, 1);
      if (site.river) c.lerp(m.set(site.id === 'amazon' ? '#4f6a2a' : site.id === 'nile' ? '#8f9a4a' : '#7fa04e'), smooth(p.getY(i), -0.5, 0.6));
      if (rocky > 0.02) {
        if (mottle.length) m.copy(mottle[Math.floor(THREE.MathUtils.clamp(fbm(x * 0.16 + 40, z * 0.16) * 0.9 + 0.5, 0, 0.999) * mottle.length)]).lerp(rock, 0.25);
        else m.copy(rock).multiplyScalar(1.15);
        c.lerp(m, smooth(rocky, 0.1, 0.5));
      }
      c.toArray(colors, i * 3);
      ground[i * 2] = rocky;
      // 움푹한 곳은 어둡게, 솟은 곳은 밝게
      const hollow = (floorY(x + 1.3, z) + floorY(x - 1.3, z) + floorY(x, z + 1.3) + floorY(x, z - 1.3)) / 4 - p.getY(i);
      ground[i * 2 + 1] = THREE.MathUtils.clamp(1 - hollow * 0.75, 0.55, 1.18);
      if (rocky > 0.1) {
        // 바위 자리는 보이는 면만 살짝 더 울퉁불퉁하게 (부딪힘·장식 높이는 floorY 그대로)
        const b = (noise2(x * 0.9 + 3, z * 0.9) * 0.6 + noise2(x * 2.1, z * 2.1 + 8) * 0.4) * 0.2 * rocky;
        bump[i * 3] = n.getX(i) * b;
        bump[i * 3 + 1] = n.getY(i) * b;
        bump[i * 3 + 2] = n.getZ(i) * b;
      }
    }
    for (let i = 0; i < bump.length; i++) p.array[i] += bump[i];
    geo.computeVertexNormals();
    geo.setAttribute('aGround', new THREE.BufferAttribute(ground, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    root.add(new THREE.Mesh(geo, oceanMat({ roughness: 0.95 }, { caustic: 0.85, detail: 'ground', rock })));
    sand = { y: p.array, seg };
  }

  // 눈에 보이는 바닥(삼각형 면)의 정확한 높이. floorY 는 수식이라 칸 사이에서 몇 cm 씩 어긋나 발이 뜨거나 묻힘
  function sandY(x, z) {
    if (!sand) return trueFloor(x, z);
    const half = TERRAIN_SIZE / 2;
    const cell = (d) => {
      const a = Math.abs(d);
      const t = (-0.32 + Math.sqrt(0.1024 + (4 * 0.68 * a) / half)) / ((2 * 0.68) / half); // 가운데로 몰린 칸 간격을 거꾸로 풂
      return ((Math.sign(d) * t + half) / TERRAIN_SIZE) * sand.seg;
    };
    const u = cell(x - AREA.x);
    const v = cell(z - AREA.z);
    const i = Math.floor(u);
    const j = Math.floor(v);
    if (i < 0 || j < 0 || i >= sand.seg || j >= sand.seg) return trueFloor(x, z);
    const at = (ii, jj) => sand.y[(jj * (sand.seg + 1) + ii) * 3 + 1];
    const fu = u - i;
    const fv = v - j;
    if (fu + fv < 1) return at(i, j) * (1 - fu - fv) + at(i + 1, j) * fu + at(i, j + 1) * fv;
    return at(i + 1, j + 1) * (fu + fv - 1) + at(i, j + 1) * (1 - fu) + at(i + 1, j) * (1 - fv);
  }
  // 바닥에 앉힘: 앞뒤·좌우 네 자리의 높이로 몸의 높이와 기울기를 정함 → [높이, 앞뒤 기울기, 좌우 기울기]
  const seat = [0, 0, 0];
  function seatOn(x, z, yaw, R) {
    const top = (px, pz) => Math.max(sandY(px, pz), decorTop(px, pz));
    const fx = -Math.sin(yaw) * R;
    const fz = -Math.cos(yaw) * R;
    const f = top(x + fx, z + fz);
    const b = top(x - fx, z - fz);
    const rt = top(x - fz, z + fx);
    const lt = top(x + fz, z - fx);
    seat[0] = Math.max((f + b + rt + lt) / 4, top(x, z) - 0.03);
    seat[1] = THREE.MathUtils.clamp(Math.atan2(f - b, 2 * R), -0.6, 0.6);
    seat[2] = THREE.MathUtils.clamp(Math.atan2(rt - lt, 2 * R), -0.6, 0.6);
    return seat;
  }
  // 바위·산호가 없고 덜 비탈진 가까운 자리
  function openSpot(x, z) {
    let best = null;
    for (let k = 0; k < 90; k++) {
      const d = 0.55 * Math.sqrt(k);
      const cx = x + Math.cos(k * 2.4) * d;
      const cz = z + Math.sin(k * 2.4) * d;
      let cost = d * 0.12;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < 17; i++) {
        const R = i === 0 ? 0 : i < 9 ? 0.8 : 1.5;
        const px = cx + Math.cos((i * Math.PI) / 4) * R;
        const pz = cz + Math.sin((i * Math.PI) / 4) * R;
        const y = floorY(px, pz);
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
        if (decorTop(px, pz) > y + 0.04) cost += 0.5;
      }
      cost += (hi - lo) * 0.9;
      if (!best || cost < best[2]) best = [cx, cz, cost];
    }
    return best;
  }

  // 바닥에 장식 흩뿌리기. where(x, z, info) → 0~1 확률
  // clump: [한 군락의 포기 수, 군락 반지름(m)]. 같은 종·같은 색이 한데 모여 자라고 가장자리로 갈수록 작아짐
  const CORAL_BROWN = new THREE.Color('#8f7350');
  function scatter(geo, mat, count, { clump = null, where = () => 1, pick = null, scale = [0.7, 1.4], colors, sink = 0.05, stretch = null, tilt = 0.12, avoidStart = 0, hug = 0, reach = AREA.r + 30 }) {
    if (LITE) count = Math.ceil(count * 0.5); // TV: 산호·풀·돌을 절반만 심음
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    const lean = new THREE.Quaternion();
    // 단단한 장식(바위·산호·나무토막)이면 높이 지도에 찍음
    const solid = !mat.userData.passable;
    if (solid && !geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const wide = solid ? Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z) * 0.85 : 0;
    const coral = Boolean(mat.userData.coral);
    let placed = 0;
    let seed = null; // 지금 채우는 군락
    let left = 0;
    for (let tries = 0; tries < count * 14 && placed < count; tries++) {
      const a = Math.random() * Math.PI * 2;
      // 탐험 구역 가운데에 더 촘촘하게
      const r = Math.pow(Math.random(), 0.8) * reach;
      let at = null;
      let edge = 0; // 군락 가운데 0, 가장자리 1
      if (left > 0) {
        left--;
        edge = Math.sqrt(Math.random());
        at = [seed.x + Math.cos(a) * edge * seed.r, seed.z + Math.sin(a) * edge * seed.r];
      } else at = pick?.(); // 자리를 직접 정해 주는 장식(산호 무더기)
      const sibling = edge > 0;
      const x = at ? at[0] : AREA.x + Math.cos(a) * r;
      const z = at ? at[1] : AREA.z + Math.sin(a) * r;
      if (avoidStart && Math.hypot(x - START.x, z - START.z) < avoidStart) continue;
      const y = floorY(x, z);
      const info = { rel: y + site.depth, slope: slopeAt(x, z) };
      if (Math.random() > where(x, z, info)) continue;
      if (clump && !sibling) {
        seed = { x, z, r: clump[1] * (0.6 + Math.random() * 0.8), color: colors[Math.floor(Math.random() * colors.length)] };
        left = Math.round(clump[0] * (0.5 + Math.random()));
      }
      const s = THREE.MathUtils.lerp(scale[0], scale[1], clump ? Math.pow(Math.random(), 0.8) * (1 - edge * 0.5) : Math.pow(Math.random(), 1.6));
      d.position.set(x, y - s * sink, z);
      d.rotation.set((Math.random() - 0.5) * tilt, Math.random() * Math.PI * 2, (Math.random() - 0.5) * tilt);
      if (hug) {
        // 비탈·절벽에서는 면이 향한 쪽으로 기울여 자람
        const e = 0.5;
        tmp.set(floorY(x - e, z) - floorY(x + e, z), 2 * e, floorY(x, z - e) - floorY(x, z + e)).normalize().lerp(UP, 1 - hug).normalize();
        d.quaternion.premultiply(lean.setFromUnitVectors(UP, tmp));
      }
      if (stretch) d.scale.set(s, stretch(x, z, y), s);
      else d.scale.set(s, s * (0.8 + Math.random() * 0.4), s);
      d.updateMatrix();
      if (solid) {
        const topY = d.position.y + bb.max.y * d.scale.y;
        const r = wide * s;
        if (topY - y > 0.22 && r > 0.12) stampSolid(x, z, r + 0.08, y, topY + 0.05);
      }
      mesh.setMatrixAt(placed, d.matrix);
      c.set(clump ? seed.color : colors[Math.floor(Math.random() * colors.length)]);
      if (coral) c.lerp(CORAL_BROWN, 0.34); // 산호 살 속 조류의 갈색이 섞인 빛깔
      mesh.setColorAt(placed, c.offsetHSL((Math.random() - 0.5) * (clump ? 0.015 : 0.03), coral ? -0.1 : -0.14, (Math.random() - 0.5) * 0.1 - 0.02));
      placed++;
    }
    mesh.count = placed;
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  }

  function buildDecor() {
    const t = site.terrain === 'kerama' ? 'lagoon' : site.terrain; // 게라마는 산호 언덕·거북말 풀밭이 라군과 같은 꾸밈
    const rigid = () => oceanMat({ roughness: 0.75 }, { detail: 'coral' });
    const swaying = (sway, swayH) => oceanMat({ roughness: 0.7, side: THREE.DoubleSide }, { sway, swayH, detail: 'leaf' });
    const softMat = () => {
      const m = oceanMat({ roughness: 0.65, side: THREE.DoubleSide }, { sway: 0.05, swayH: 0.8, detail: 'coral' });
      m.userData.soft = true; // 연산호·부채산호는 진짜 산호 무더기 둘레에도 남겨 둠
      return m;
    };
    const fanMat = (tex) => {
      const m = patchOceanMaterial(new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), shared, { sway: 0.05, swayH: 1.5, clear: true });
      m.userData.coral = true;
      m.userData.soft = true;
      return m;
    };
    // 덩어리 산호를 세 모양(몽글몽글·손가락·양배추)으로 나눠 심음
    const corals = (count, base) => {
      const opts = { hug: 0.75, clump: [9, 0.85], ...base };
      const n = (k) => Math.round(count * k * (LITE ? 1 : 2.5));
      scatter(DECOR.clumpGeo(LITE ? 3 : 5), rigid(), n(0.45), opts);
      scatter(DECOR.fingerGeo(), oceanMat({ roughness: 0.75, side: THREE.DoubleSide }, { detail: 'coral' }), n(0.3), opts);
      scatter(DECOR.cabbageGeo(), oceanMat({ roughness: 0.75, side: THREE.DoubleSide }, { detail: 'coral' }), n(0.3), { ...opts, tilt: 0.25, sink: 0.05 });
    };
    const rocks = (count, colors, scale, sink = 0.35) =>
      scatter(DECOR.rockGeo(LITE ? 2 : 3), oceanMat({ roughness: 0.95 }, { detail: 'rock' }), count, { where: (x, z, i) => (i.slope < 0.9 ? 1 : 0), scale, colors, sink, tilt: 0.6, hug: 0.8 });

    if (t === 'reef') {
      const onBommy = (lo, hi = 1) => (x, z, i) => (i.rel > lo ? hi : 0.04);
      corals(900, { where: onBommy(0.9, 1), scale: [0.35, 1.1], colors: ['#e2725b', '#c084fc', '#60a5fa', '#fbbf24', '#f472b6', '#34d399', '#a3a35c', '#fb923c'], sink: 0.2, tilt: 0.5 });
      scatter(DECOR.staghornGeo(), oceanMat({ roughness: 0.75, side: THREE.DoubleSide }, { detail: 'coral' }), 400, { clump: [8, 1.1], where: onBommy(1.0, 0.95), scale: [0.6, 1.5], colors: ['#f08a6c', '#b794f4', '#6ea8fe', '#f2c879', '#f472b6', '#7dd3c0'] });
      scatter(DECOR.brainGeo(), rigid(), 160, { clump: [2, 1.2], hug: 0.8, where: onBommy(0.7, 0.8), scale: [0.5, 1.5], colors: ['#d4b36a', '#9bc27a', '#e8a87c', '#c9d66b'], sink: 0.15 });
      scatter(DECOR.tableGeo(), rigid(), 80, { clump: [2, 1.8], where: (x, z, i) => (i.rel > 2 && i.slope < 0.8 ? 0.9 : 0), scale: [0.9, 1.9], colors: ['#a7c4a0', '#d1b48c', '#8fb8c9', '#c4a7d8'] });
      const fanTex = DECOR.fanTexture();
      scatter(DECOR.fanGeo(), fanMat(fanTex), 110, { clump: [3, 1.2],
        where: (x, z, i) => (i.rel > 1 && i.slope > 0.3 ? 0.9 : 0.02),
        scale: [0.7, 1.5],
        colors: ['#c026d3', '#e11d48', '#f97316', '#a855f7'],
        tilt: 0.25
      });
      scatter(DECOR.spongeGeo(), oceanMat({ roughness: 0.8, side: THREE.DoubleSide }, { detail: 'coral' }), 60, { clump: [3, 0.7], where: onBommy(0.6, 0.7), scale: [0.6, 1.3], colors: ['#a855f7', '#f59e0b', '#ef4444', '#eab308'] });
      scatter(DECOR.anemoneGeo('#ffffff', '#ffffff', 0.5, 50), swaying(0.12, 0.6), 16, { where: onBommy(0.5, 0.6), scale: [0.6, 1.1], colors: ['#a3e635', '#f0abfc', '#fda4af', '#fcd34d'] });
      scatter(DECOR.grassGeo(LITE), swaying(0.1, 0.9), 1100, { clump: [26, 1.9], where: (x, z, i) => (i.rel < 0.6 && i.slope < 0.25 && fbm(x * 0.08, z * 0.08) > -0.05 ? 1 : 0), scale: [0.8, 1.4], colors: ['#5b8a3a', '#6e9a46', '#4f7a32'], tilt: 0.3, avoidStart: 2 });
      scatter(DECOR.starGeo(), rigid(), 30, { where: (x, z, i) => (i.rel < 0.8 ? 1 : 0), scale: [0.8, 1.3], colors: ['#2563eb', '#3b82f6', '#f97316'], sink: 0, tilt: 0.1 });
      rocks(45, ['#cdbb94', '#b9a77f'], [0.2, 0.7]);
    } else if (t === 'jeju') {
      rocks(170, ['#8a8577', '#6f6a5e', '#9a9384', '#7a6f62'], [0.8, 2.8]);
      corals(600, { where: (x, z, i) => (i.slope > 0.3 || i.rel > 3 ? 1 : 0.05), scale: [0.5, 1.4], colors: ['#ff6f91', '#ff9671', '#c77dff', '#ffc75f', '#f9f871', '#ff5e78'], sink: 0.2, tilt: 0.6 });
      scatter(DECOR.softCoralGeo(), softMat(), LITE ? 300 : 650, { clump: [6, 0.9],
        hug: 0.65,
        where: (x, z, i) => (i.slope > 0.2 || i.rel > 1.8 ? 0.95 : 0.1),
        scale: [0.6, 1.8],
        colors: ['#ff5c8a', '#ff3d5a', '#ff8a3d', '#c77dff', '#ffd23f', '#ff9ecf'],
        tilt: 0.3
      });
      const fanTex = DECOR.fanTexture();
      scatter(DECOR.fanGeo(), fanMat(fanTex), 45, { clump: [3, 1.2],
        where: (x, z, i) => (i.slope > 0.4 ? 0.9 : 0.02),
        scale: [0.7, 1.6],
        colors: ['#ef4444', '#f97316', '#fb7185'],
        tilt: 0.3
      });
      scatter(DECOR.redAlgaeGeo(LITE), swaying(0.07, 0.6), 750, { where: (x, z, i) => (i.rel < 3 ? 0.9 : 0.2), scale: [0.8, 1.5], colors: ['#8a6d1f', '#9c7d2a', '#6f5a18'], tilt: 0.3, avoidStart: 2 });
      scatter(DECOR.spongeGeo(), oceanMat({ roughness: 0.8, side: THREE.DoubleSide }, { detail: 'coral' }), 30, { clump: [3, 0.7], where: () => 0.5, scale: [0.5, 1], colors: ['#f59e0b', '#fb923c'] });
      scatter(DECOR.urchinGeo('#ffffff'), rigid(), 50, { clump: [4, 0.8], where: (x, z, i) => (i.slope > 0.15 ? 0.8 : 0.2), scale: [1, 1.6], colors: ['#3b1f4a', '#1f1f2e'], sink: 0 });
    } else if (t === 'lagoon') {
      const onHead = (lo, hi = 1) => (x, z, i) => (i.rel > lo ? hi : 0.015);
      corals(650, { where: onHead(0.8), scale: [0.35, 1], colors: ['#e2725b', '#c084fc', '#60a5fa', '#fbbf24', '#f472b6', '#34d399'], sink: 0.2, tilt: 0.5 });
      scatter(DECOR.staghornGeo(), oceanMat({ roughness: 0.75, side: THREE.DoubleSide }, { detail: 'coral' }), 320, { clump: [8, 1.1], where: onHead(0.7, 0.9), scale: [0.6, 1.4], colors: ['#f2c879', '#b794f4', '#7dd3c0', '#f08a6c'] });
      scatter(DECOR.tableGeo(), rigid(), 70, { clump: [2, 1.8], where: (x, z, i) => (i.rel > 1.5 && i.slope < 0.7 ? 0.9 : 0), scale: [1, 2.1], colors: ['#a7c4a0', '#d1b48c', '#8fb8c9'] });
      scatter(DECOR.brainGeo(), rigid(), 90, { clump: [2, 1.2], where: onHead(0.5, 0.7), scale: [0.5, 1.3], colors: ['#d4b36a', '#9bc27a', '#e8a87c'], sink: 0.15 });
      scatter(DECOR.anemoneGeo('#ffffff', '#ffffff', 0.5, 50), swaying(0.12, 0.6), 10, { where: onHead(0.5, 0.6), scale: [0.6, 1.1], colors: ['#fda4af', '#a3e635'] });
      scatter(DECOR.grassGeo(LITE), swaying(0.1, 0.9), 1500, { clump: [26, 1.9], where: (x, z, i) => (i.rel < 0.5 && fbm(x * 0.05 + 7, z * 0.05) > 0.05 ? 1 : 0), scale: [0.8, 1.4], colors: ['#6f9a46', '#5b8a3a', '#82a852'], tilt: 0.3, avoidStart: 2 });
      scatter(DECOR.starGeo(), rigid(), 40, { where: (x, z, i) => (i.rel < 0.6 ? 1 : 0), scale: [0.8, 1.3], colors: ['#f97316', '#dc2626', '#2563eb'], sink: 0, tilt: 0.1 });
      rocks(25, ['#e8dcc0', '#d6c8a6'], [0.2, 0.6]);
    } else if (t === 'wall') {
      const onReef = (x, z, i) => (i.rel > 1.5 || i.slope > 0.35 ? 1 : 0.03);
      corals(950, { where: onReef, scale: [0.35, 1.1], colors: ['#e2725b', '#c084fc', '#fbbf24', '#f472b6', '#34d399', '#fb923c', '#60a5fa'], sink: 0.2, tilt: 0.6 });
      scatter(DECOR.softCoralGeo(), softMat(), LITE ? 240 : 500, { clump: [6, 0.9], hug: 0.65, where: (x, z, i) => (i.slope > 0.3 ? 0.95 : i.rel > 3 ? 0.4 : 0.02), scale: [0.6, 1.6], colors: ['#ff5c8a', '#ff8a3d', '#c77dff', '#ffd23f', '#ff9ecf'], tilt: 0.4 });
      scatter(DECOR.staghornGeo(), oceanMat({ roughness: 0.75, side: THREE.DoubleSide }, { detail: 'coral' }), 300, { clump: [8, 1.1], where: (x, z, i) => (i.rel > 8 ? 0.9 : 0.02), scale: [0.6, 1.5], colors: ['#f08a6c', '#b794f4', '#6ea8fe', '#f2c879'] });
      scatter(DECOR.fanGeo(), fanMat(DECOR.fanTexture()), 140, { clump: [3, 1.2], where: (x, z, i) => (i.slope > 0.45 ? 0.9 : 0.01), scale: [0.8, 1.8], colors: ['#c026d3', '#e11d48', '#f97316'], tilt: 0.25 });
      scatter(DECOR.tableGeo(), rigid(), 60, { clump: [2, 1.8], where: (x, z, i) => (i.rel > 8 && i.slope < 0.6 ? 0.8 : 0), scale: [1, 2], colors: ['#a7c4a0', '#d1b48c', '#c4a7d8'] });
      scatter(DECOR.anemoneGeo('#ffffff', '#ffffff', 0.5, 50), swaying(0.12, 0.6), 12, { where: onReef, scale: [0.6, 1.1], colors: ['#fda4af', '#f0abfc'] });
      scatter(DECOR.spongeGeo(), oceanMat({ roughness: 0.8, side: THREE.DoubleSide }, { detail: 'coral' }), 50, { clump: [3, 0.7], where: onReef, scale: [0.6, 1.3], colors: ['#a855f7', '#f59e0b', '#ef4444'] });
      scatter(DECOR.grassGeo(LITE), swaying(0.1, 0.9), 400, { clump: [26, 1.9], where: (x, z, i) => (i.rel < 0.8 && i.slope < 0.2 ? 0.6 : 0), scale: [0.7, 1.2], colors: ['#8a9a46', '#6e8a3a'], tilt: 0.3, avoidStart: 2 });
      rocks(40, ['#d9c9a2', '#c2b088'], [0.3, 0.9]);
    } else if (t === 'lava') {
      rocks(220, ['#2f2e2c', '#3a3835', '#25241f', '#45423c'], [0.6, 2.2]);
      scatter(DECOR.staghornGeo(), oceanMat({ roughness: 0.75, side: THREE.DoubleSide }, { detail: 'coral' }), 380, { clump: [8, 1.1], where: (x, z, i) => (i.rel > 1.2 ? 0.9 : 0.05), scale: [0.5, 1.2], colors: ['#c9b458', '#b8a65a', '#d4c27a', '#9fae6a'] });
      scatter(DECOR.brainGeo(), rigid(), 150, { clump: [2, 1.2], where: (x, z, i) => (i.rel > 0.8 ? 0.8 : 0.05), scale: [0.5, 1.6], colors: ['#c9b458', '#9bc27a', '#a8b46a', '#7a9c8a'], sink: 0.2 });
      corals(300, { where: (x, z, i) => (i.slope > 0.3 ? 0.8 : 0.1), scale: [0.3, 0.8], colors: ['#d4c27a', '#a78bfa', '#94a3b8', '#e2725b'], sink: 0.2, tilt: 0.6 });
      scatter(DECOR.urchinGeo('#ffffff'), rigid(), 120, { clump: [4, 0.8], where: (x, z, i) => (i.slope > 0.15 ? 0.9 : 0.3), scale: [0.9, 1.5], colors: ['#7f1d1d', '#1f1f2e', '#4c1d95'], sink: 0 });
      scatter(DECOR.grassGeo(LITE), swaying(0.1, 0.9), 300, { clump: [26, 1.9], where: (x, z, i) => (i.rel < 0.6 ? 0.5 : 0), scale: [0.6, 1.1], colors: ['#7a8a3a', '#5f6e2e'], tilt: 0.3, avoidStart: 2 });
    } else if (t === 'galapagos') {
      // 검은 화산 바위 + 이구아나가 뜯어 먹는 초록·붉은 해조류 + 연필성게·초코칩불가사리
      rocks(240, ['#2c2b29', '#3a3834', '#24231f', '#4a463f'], [0.7, 2.6]);
      scatter(DECOR.redAlgaeGeo(LITE), swaying(0.06, 0.5), 900, { where: (x, z, i) => (i.rel > 0.6 || i.slope > 0.2 ? 0.9 : 0.25), scale: [0.4, 0.8], colors: ['#4f8a3a', '#6aa04a', '#8a3a3a', '#a8543a'], tilt: 0.5 });
      corals(260, { where: (x, z, i) => (i.slope > 0.3 ? 0.8 : 0.1), scale: [0.3, 0.8], colors: ['#f2a93b', '#e8833a', '#f4d35e', '#c9a0dc'], sink: 0.2, tilt: 0.6 });
      const fanTex = DECOR.fanTexture();
      scatter(DECOR.fanGeo(), fanMat(fanTex), 40, { clump: [3, 1.2], where: (x, z, i) => (i.slope > 0.4 ? 0.9 : 0.02), scale: [0.6, 1.3], colors: ['#f2c94c', '#e07a5f', '#9a7fb0'], tilt: 0.3 });
      scatter(DECOR.urchinGeo('#ffffff'), rigid(), 110, { clump: [4, 0.8], where: (x, z, i) => (i.rel > 0.4 ? 0.9 : 0.3), scale: [1.1, 1.7], colors: ['#8a2a1e', '#5a2a1e', '#2a1f2e'], sink: 0 });
      scatter(DECOR.starGeo(), rigid(), 40, { where: () => 1, scale: [0.9, 1.5], colors: ['#e9c46a', '#f4a261', '#d97706'], sink: 0, tilt: 0.2 });
    } else if (t === 'dokdo') {
      rocks(190, ['#6e6a62', '#5a5650', '#7c776d', '#4f4b45'], [0.8, 2.8]);
      // 감태 숲: 바위 위로 1~2m 자라는 갈색 해조류
      scatter(DECOR.eckloniaGeo(LITE), swaying(0.2, 1), LITE ? 420 : 950, {
        where: (x, z, i) => (i.rel > 1 || i.slope > 0.25 ? 1 : 0.2) * smooth(fbm(x * 0.09 + 8, z * 0.09), -0.35, 0.2),
        scale: [0.9, 1.8],
        colors: ['#a8823a', '#96722e', '#b88f45'],
        tilt: 0.25,
        sink: 0,
        reach: 64,
        avoidStart: 3
      });
      scatter(DECOR.redAlgaeGeo(LITE), swaying(0.08, 0.6), 650, { where: () => 0.8, scale: [0.8, 1.5], colors: ['#9b3b4a', '#7a2e3a', '#a8744a'], tilt: 0.3 });
      corals(260, { where: (x, z, i) => (i.slope > 0.3 ? 0.8 : 0.1), scale: [0.4, 1], colors: ['#ff7a9a', '#f3a86a', '#c9a0dc'], sink: 0.2, tilt: 0.6 });
      scatter(DECOR.urchinGeo('#ffffff'), rigid(), 90, { clump: [4, 0.8], where: (x, z, i) => (i.rel > 0.5 ? 0.9 : 0.4), scale: [1, 1.5], colors: ['#3b1f4a', '#1f1f2e'], sink: 0 });
      scatter(DECOR.starGeo(), rigid(), 40, { where: () => 1, scale: [0.8, 1.4], colors: ['#f97316', '#7c3aed', '#facc15'], sink: 0, tilt: 0.2 });
      scatter(DECOR.anemoneGeo('#ffffff', '#ffffff', 0.4, 40), swaying(0.1, 0.5), 30, { where: (x, z, i) => (i.rel > 0.8 ? 0.9 : 0.1), scale: [0.4, 0.8], colors: ['#f472b6', '#fde68a', '#fb7185'] });
    } else if (t === 'antarctica') {
      rocks(150, ['#5a5f64', '#6e7276', '#4a4d52', '#7d7a72'], [0.5, 2.4]);
      // 남극 바닥: 하얀·노란 큰 해면, 붉은 불가사리, 말미잘, 갈색 해조류
      const barrel = oceanMat({ roughness: 0.8, side: THREE.DoubleSide }, { detail: 'coral' });
      scatter(DECOR.spongeGeo(), barrel, 90, { clump: [3, 0.7], where: () => 0.7, scale: [0.8, 2.2], colors: ['#f4efe0', '#f0dc9a', '#e8c86a', '#dfe6e2'] });
      scatter(DECOR.starGeo(), rigid(), 150, { where: (x, z, i) => (i.slope < 0.5 ? 1 : 0.3), scale: [0.8, 1.5], colors: ['#c8321f', '#e0522f', '#d9662a', '#b0283a'], sink: 0, tilt: 0.15 });
      scatter(DECOR.anemoneGeo('#ffffff', '#ffffff', 0.4, 40), swaying(0.1, 0.5), 60, { where: (x, z, i) => (i.rel > 0.6 ? 0.9 : 0.35), scale: [0.5, 1.1], colors: ['#f6e6d8', '#f2b8a0', '#e8d49a'] });
      scatter(DECOR.softCoralGeo(), softMat(), LITE ? 120 : 240, { clump: [6, 0.9], hug: 0.6, where: (x, z, i) => (i.slope > 0.2 || i.rel > 1.4 ? 0.9 : 0.12), scale: [0.5, 1.3], colors: ['#fbe9d8', '#f3c2a4', '#f7f1e8', '#e9b07a'], tilt: 0.3 });
      scatter(DECOR.redAlgaeGeo(LITE), swaying(0.16, 0.9), 620, { where: (x, z, i) => (i.rel > 0.8 || i.slope > 0.2 ? 0.9 : 0.06), scale: [0.7, 1.5], colors: ['#7a5a26', '#6a4a20', '#8a3f34'], tilt: 0.3, avoidStart: 2 });
      scatter(DECOR.urchinGeo('#ffffff'), rigid(), 90, { clump: [4, 0.8], where: () => 0.7, scale: [0.8, 1.3], colors: ['#c77a8a', '#a85a6a', '#d8a0a0'], sink: 0 });
      buildIce();
    } else if (t === 'hangang') {
      const pebble = rigid();
      scatter(DECOR.pebbleGeo(), pebble, LITE ? 700 : 1500, { where: (x, z, i) => (i.rel < 5 ? smooth(fbm(x * 0.1, z * 0.1), -0.3, 0.2) : 0), scale: [0.06, 0.34], colors: ['#b8b0a0', '#8f8a80', '#a89a84', '#76746e', '#c9bfa8'], sink: 0.12, tilt: 0.5 });
      rocks(46, ['#8a857a', '#746f64', '#9a9384'], [0.4, 1.5]);
      scatter(DECOR.seagrassGeo(), swaying(0.2, 1), LITE ? 700 : 1300, { clump: [24, 1.9], where: (x, z, i) => (i.rel < 4.5 && fbm(x * 0.07 + 2, z * 0.05) > 0 ? 1 : 0), scale: [0.8, 2], reach: 56, colors: ['#5f9a3e', '#79b04a', '#4f8a3a', '#8fb851'], tilt: 0.2, avoidStart: 2.5 }); // 나사말
      scatter(DECOR.sargassumGeo(), swaying(0.25, 1), 170, { where: (x, z, i) => (i.rel < 4 ? 0.7 : 0), scale: [0.7, 1.5], reach: 56, colors: ['#5a8f3a', '#6fa545', '#4a7a34'], tilt: 0.2, sink: 0, avoidStart: 2.5 }); // 붕어마름
      reeds(DECOR.reedGeo(LITE), LITE ? 260 : 520, ['#ffffff', '#f0e6c8', '#dfe8c0'], [0.8, 1.35]);
      buildBridge();
    } else if (t === 'nile') {
      rocks(110, ['#8a7250', '#a08860', '#6e5a3c', '#94805a'], [0.5, 2.6]);
      scatter(DECOR.pebbleGeo(), rigid(), LITE ? 400 : 800, { where: (x, z, i) => (i.rel < 5 ? 0.6 : 0), scale: [0.05, 0.26], colors: ['#c4a878', '#a08458', '#8a7250'], sink: 0.12, tilt: 0.5 });
      graze(scatter(DECOR.seagrassGeo(), swaying(0.2, 1), LITE ? 600 : 1100, { clump: [24, 1.9], where: (x, z, i) => (i.rel < 4.5 && fbm(x * 0.06 + 8, z * 0.05) > 0.02 ? 1 : 0), scale: [0.9, 2.1], reach: 56, colors: ['#6f9a3e', '#86ab48', '#5f8a38'], tilt: 0.2, avoidStart: 2.5 }));
      scatter(DECOR.driftwoodGeo(LITE), oceanMat({ roughness: 0.95 }, { detail: 'rock' }), 46, { where: (x, z, i) => (i.rel < 4 ? 0.8 : 0), scale: [1.8, 4.5], colors: ['#8a6e4c', '#7a6244', '#58432c'], tilt: 1.6, sink: 0.08 }); // 가라앉은 나뭇가지
      reeds(DECOR.papyrusGeo(LITE), LITE ? 260 : 520, ['#ffffff', '#e6f0c0', '#d2e0a0'], [0.8, 1.3]);
    } else if (t === 'amazon') {
      scatter(DECOR.leafGeo(), swaying(0.004, 1), LITE ? 700 : 1600, { where: (x, z, i) => (i.rel < 5 ? 1 : 0), scale: [0.8, 1.8], colors: ['#8a5a26', '#a8722e', '#6e4a22', '#b58a3c', '#7a6a2c'], tilt: 0.5, sink: -0.01 });
      scatter(DECOR.driftwoodGeo(LITE), oceanMat({ roughness: 0.95 }, { detail: 'rock' }), 130, { where: (x, z, i) => (i.rel < 5 ? 0.8 : 0), scale: [1.6, 4.6], colors: ['#8a6a44', '#9a7a50', '#74583a'], tilt: 1.7, sink: 0.08, avoidStart: 3 });
      rocks(26, ['#7a6240', '#6a5434'], [0.4, 1.2]);
      scatter(DECOR.grassGeo(LITE), swaying(0.12, 0.9), LITE ? 450 : 900, { clump: [26, 1.9], where: (x, z, i) => (i.rel < 5 && fbm(x * 0.08 + 1, z * 0.08) > 0.02 ? 1 : 0), scale: [1, 2], reach: 56, colors: ['#6f9a3a', '#5a8a34', '#8aa645'], tilt: 0.3, avoidStart: 2 });
      buildFloodedForest();
    } else {
      // 다시마 숲: 바닥에서 수면까지 닿는 줄기
      scatter(DECOR.kelpGeo(LITE), oceanMat({ roughness: 0.55, side: THREE.DoubleSide }, { sway: 1.5, swayH: 1, detail: 'leaf', anchor: true }), LITE ? 330 : 460, {
        where: (x, z) => 0.06 + 0.94 * smooth(fbm(x * 0.06 + 3, z * 0.06), -0.3, 0.15),
        scale: [1.2, 1.7],
        colors: ['#c4a23c', '#a88e34', '#d0ac48', '#9a8a3a'],
        stretch: (x, z, y) => -y - 0.12,
        tilt: 0.05,
        sink: 0,
        reach: 62,
        avoidStart: 4
      });
      rocks(130, ['#6b6457', '#5a5449', '#7a7265'], [0.6, 2]);
      scatter(DECOR.redAlgaeGeo(LITE), swaying(0.08, 0.6), 550, { where: () => 0.8, scale: [0.8, 1.5], colors: ['#9b3b4a', '#7a2e3a', '#b5584f'], tilt: 0.3 });
      scatter(DECOR.urchinGeo('#ffffff'), rigid(), 60, { clump: [4, 0.8], where: (x, z, i) => (i.rel > 0.5 ? 0.9 : 0.3), scale: [1, 1.5], colors: ['#6d28d9', '#5b21b6'], sink: 0 });
      scatter(DECOR.starGeo(), rigid(), 45, { where: () => 1, scale: [0.8, 1.4], colors: ['#f97316', '#ef4444', '#fb923c', '#facc15'], sink: 0, tilt: 0.2 });
      scatter(DECOR.anemoneGeo('#ffffff', '#ffffff', 0.4, 40), swaying(0.1, 0.5), 30, { where: (x, z, i) => (i.rel > 0.8 ? 0.9 : 0.1), scale: [0.4, 0.8], colors: ['#f472b6', '#34d399', '#fde68a'] });
    }
    if (!site.river && t !== 'antarctica') buildPlants(t, swaying, rigid);
    if (PATCH_COLORS[t]) buildPatches(t, corals, rocks, fanMat);

    // 물가에 서는 풀: 무릎 깊이 물에서 둑 위까지
    function reeds(geo, n, colors, scale) {
      scatter(geo, swaying(0.12, 3), n, {
        where: (x, z, i) => {
          const y = i.rel - site.depth;
          return y > -1.7 && y < 0.9 ? 1 : 0;
        },
        scale, colors, tilt: 0.12, sink: 0.02
      });
    }
  }

  // 🪸 산호 무더기: 휑한 모래밭 군데군데 바위 하나를 뼈대로 여러 산호가 모여 자란 작은 정원
  const PATCH_COLORS = {
    reef: ['#e2725b', '#c084fc', '#60a5fa', '#f2b84a', '#f08aa8', '#6fc7a8', '#c9a878'],
    lagoon: ['#e2826b', '#b79af0', '#7ab4f0', '#e8c06a', '#7cc8b0', '#d0b088'],
    wall: ['#e2725b', '#e05a90', '#f0913a', '#c084fc', '#e8c06a', '#c9a878'],
    lava: ['#c9b458', '#b8a65a', '#9fae6a', '#d98a6a']
  };
  function buildPatches(t, corals, rocks, fanMat) {
    const spots = [];
    const want = LITE ? 9 : 16;
    for (let i = 0; i < 700 && spots.length < want; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (AREA.r - 6);
      const x = AREA.x + Math.cos(a) * r;
      const z = AREA.z + Math.sin(a) * r;
      if (Math.hypot(x - START.x, z - START.z) < 6 || slopeAt(x, z) > 0.3 || floorY(x, z) + site.depth > 1.4) continue;
      if (spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 9)) continue;
      spots.push([x, z, 1.3 + Math.random() * 1.7]);
    }
    if (!spots.length) return;
    patches = spots;
    // 가운데일수록 자주: 무더기가 둥글게 솟아 보임
    const pick = (k) => () => {
      const [x, z, r] = spots[Math.floor(Math.random() * spots.length)];
      const a = Math.random() * Math.PI * 2;
      const d = Math.pow(Math.random(), 0.75) * r * k;
      return [x + Math.cos(a) * d, z + Math.sin(a) * d];
    };
    const n = (k) => Math.round(spots.length * k * (LITE ? 0.6 : 1));
    const colors = PATCH_COLORS[t];
    const open = () => 1;
    const both = (o) => oceanMat({ roughness: 0.75, ...o }, { detail: 'coral' });
    const rockCol = t === 'lava' ? ['#3a3835', '#45423c'] : ['#a08f70', '#8f8064', '#b09c7a'];
    scatter(DECOR.rockGeo(LITE ? 2 : 3), oceanMat({ roughness: 0.95 }, { detail: 'rock' }), n(6), { where: open, pick: pick(0.75), scale: [0.45, 1.25], colors: rockCol, sink: 0.3, tilt: 0.6 });
    corals(n(20), { where: open, pick: pick(1.15), scale: [0.3, 0.95], colors, sink: 0.12, tilt: 0.5 });
    scatter(DECOR.staghornGeo(), both({ side: THREE.DoubleSide }), n(12), { clump: [8, 1.1], where: open, pick: pick(1), scale: [0.6, 1.5], colors, tilt: 0.3 });
    scatter(DECOR.brainGeo(), both(), n(4), { clump: [2, 1.2], where: open, pick: pick(1.1), scale: [0.5, 1.2], colors: ['#d4b36a', '#9bc27a', '#e8a87c'], sink: 0.15 });
    if (t !== 'lava') {
      scatter(DECOR.tableGeo(), both(), n(1.6), { clump: [2, 1.8], where: open, pick: pick(0.6), scale: [0.9, 1.6], colors: ['#a7c4a0', '#d1b48c', '#b8a0c8'] });
      scatter(DECOR.fanGeo(), fanMat(DECOR.fanTexture()), n(2), { clump: [3, 1.2], where: open, pick: pick(0.8), scale: [0.6, 1.2], colors: ['#c026d3', '#e2503a', '#f0913a'], tilt: 0.25 });
    }
  }
  let patches = [];
  // 작은 물고기 떼가 모일 자리: 산호 무더기와, 둘레보다 솟은 바위·산호 꼭대기
  function buildLife() {
    const spots = patches.slice(0, 9).map(([x, z, r]) => [x, solidY(x, z) + 0.9, z, r * 0.9 + 0.5]);
    const tops = [];
    for (let i = 0; i < 420; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (AREA.r - 8);
      const x = AREA.x + Math.cos(a) * r;
      const z = AREA.z + Math.sin(a) * r;
      const y = solidY(x, z);
      if (y < -1.9 && (!site.river || Math.abs(x - riverMid(z)) < site.river.half - 2)) tops.push([x, y, z, y + slopeAt(x, z) * 2 + Math.random() * 2]);
    }
    tops.sort((p, q) => q[3] - p[3]);
    for (const [x, y, z] of tops) {
      if (spots.length >= (LITE ? 9 : 17)) break;
      if (spots.every((s) => Math.hypot(s[0] - x, s[2] - z) > 7)) spots.push([x, y + 0.9, z, 1.6 + Math.random() * 1.2]);
    }
    const life = createReefLife({ kind: site.terrain, spots, floor: solidY, shared });
    if (life) root.add(life);
  }

  // 부딪히는 것들(빙산·다리 기둥·나무): 다이버와 동물이 옆으로 비켜 감. y0 보다 높은 곳에서만 막음
  let obstacles = [];
  function keepOut(p, pad, y) {
    for (const o of obstacles) {
      if (y < o.y0) continue;
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      const R = o.r + pad;
      const d = Math.hypot(dx, dz);
      if (d >= R) continue;
      const k = R / Math.max(d, 0.05);
      p.x = o.x + dx * k;
      p.z = o.z + dz * k;
    }
  }
  const solidMat = (opts = {}, fx = {}) => oceanMat({ roughness: 0.9, ...opts }, { detail: 'rock', ...fx });

  // 🧊 빙산과 떠다니는 얼음판
  function buildIce() {
    const ice = { roughness: 0.35, emissive: 0x58b8e0, emissiveIntensity: 0.26 };
    for (const [x, z, r, deep, seed] of [[-26, -10, 8, 9, 1], [27, -26, 9, 8.5, 2], [-24, -48, 9, 9, 3], [31, 6, 7, 7, 4], [12, -72, 11, 10, 5], [-12, 32, 8, 8, 6]]) {
      const m = new THREE.Mesh(DECOR.icebergGeo(seed, LITE), solidMat(ice, { detail: undefined, caustic: 0.8 }));
      m.position.set(x, 0, z);
      m.scale.set(r, deep / 1.3, r * 0.9);
      m.rotation.y = seed * 1.7;
      root.add(m);
      obstacles.push({ x, z, r: r * 1.02, y0: -deep - 1 });
    }
    const n = LITE ? 60 : 110;
    const floes = new THREE.InstancedMesh(DECOR.floeGeo(), solidMat({ ...ice, emissiveIntensity: 0.5 }, { detail: undefined, caustic: 0 }), n);
    const d = new THREE.Object3D();
    let k = 0;
    for (let i = 0; i < n * 8 && k < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (AREA.r + 20);
      const x = AREA.x + Math.cos(a) * r;
      const z = AREA.z + Math.sin(a) * r;
      if (Math.hypot(x - START.x, z - START.z) < 8 || fbm(x * 0.045 + 5, z * 0.045) < -0.05) continue;
      const s = 0.5 + Math.pow(Math.random(), 2.2) * 3.2;
      if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + s)) continue;
      d.position.set(x, 0.02, z);
      d.rotation.set(0, Math.random() * 6.28, 0);
      d.scale.set(s, 0.8 + s * 0.35, s * (0.75 + Math.random() * 0.4));
      d.updateMatrix();
      floes.setMatrixAt(k++, d.matrix);
      if (s > 0.9) obstacles.push({ x, z, r: s * 0.95, y0: -0.7 });
    }
    floes.count = k;
    floes.frustumCulled = false;
    root.add(floes);
  }

  // 🌉 한강 다리: 물속에는 이끼 낀 기둥, 고개를 내밀면 다리와 도시
  function buildBridge() {
    const parts3 = [];
    const Z = -34;
    const conc = new THREE.Color('#b9b6ac');
    const moss = new THREE.Color('#6f7f4a');
    const cc = new THREE.Color();
    const tint = (geo) => {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const p = g.attributes.position;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const k = (1 - smooth(y, -0.1, 0.5)) * (0.35 + 0.5 * smooth(fbm(p.getX(i) * 0.7 + p.getZ(i) * 0.4, y * 0.8), -0.4, 0.5));
        cc.lerpColors(conc, moss, k).toArray(col, i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.deleteAttribute('uv');
      parts3.push(g);
    };
    for (const x of [-66, -44, -22, 0, 22, 44, 66]) {
      const bed = Math.min(floorY(x, Z - 3), floorY(x, Z + 3)) - 0.5;
      const top = 7;
      for (const s of [-1, 1]) {
        tint(new THREE.CylinderGeometry(1.25, 1.35, top - bed, 28, 14).translate(x, (top + bed) / 2, Z + s * 3.6));
        if (bed < -3) {
          tint(new THREE.CylinderGeometry(2.1, 2.4, 1.6, 28, 3).translate(x, bed + 0.9, Z + s * 3.6));
          obstacles.push({ x, z: Z + s * 3.6, r: 1.5, y0: -99 });
        }
      }
      tint(new THREE.BoxGeometry(3, 1.3, 11.5).translate(x, top, Z));
    }
    tint(new THREE.BoxGeometry(190, 1.6, 12).translate(0, 8.4, Z));
    for (const s of [-1, 1]) tint(new THREE.BoxGeometry(190, 0.9, 0.3).translate(0, 9.6, Z + s * 5.8));
    root.add(new THREE.Mesh(mergeGeometries(parts3), solidMat({}, { detail: undefined })));
    parts3.forEach((g) => g.dispose());
    // 강 건너 건물들 (물 밖에서만 보임)
    const n = 90;
    const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      d.position.set(s * (78 + Math.random() * 55), 1.5, -18 + (Math.random() - 0.5) * 230);
      d.scale.set(6 + Math.random() * 9, 10 + Math.pow(Math.random(), 2) * 38, 6 + Math.random() * 9);
      d.updateMatrix();
      city.setMatrixAt(i, d.matrix);
      city.setColorAt(i, cc.set(['#d8dade', '#c4ccd4', '#e6e0d6', '#aebac6'][i % 4]));
    }
    city.frustumCulled = false;
    root.add(city);
  }

  // 🌴 물에 잠긴 숲: 굵은 나무 밑동과 물 위의 잎, 커다란 수련 잎
  function buildFloodedForest() {
    const n = LITE ? 34 : 52;
    const trunks = new THREE.InstancedMesh(DECOR.trunkGeo(LITE), solidMat({ side: THREE.DoubleSide }), n);
    const crowns = new THREE.InstancedMesh(DECOR.canopyGeo(), solidMat({}, { detail: undefined, sway: 0.04, swayH: 1 }), n);
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    let k = 0;
    for (let i = 0; i < 900 && k < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const q = Math.sqrt(Math.random()) * (AREA.r + 8);
      const x = AREA.x + Math.cos(a) * q;
      const z = AREA.z + Math.sin(a) * q;
      // 가운데는 헤엄치기 좋게 물길을 비워 둠
      if (Math.abs(x - riverMid(z)) < 9 + 5 * Math.sin(z * 0.11) || Math.hypot(x - START.x, z - START.z) < 8) continue;
      if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
      const r = 0.55 + Math.random() * 0.75;
      const y = floorY(x, z) - 0.3;
      const h = 7 + Math.random() * 5 - y;
      d.position.set(x, y, z);
      d.rotation.set(0, Math.random() * 6.28, 0);
      d.scale.set(r, h, r);
      d.updateMatrix();
      trunks.setMatrixAt(k, d.matrix);
      trunks.setColorAt(k, c.set(['#8a7252', '#7a6446', '#9a8464'][k % 3]));
      const w = 3.5 + Math.random() * 3;
      d.position.y = y + h - 0.6;
      d.scale.set(w, w * 0.8, w);
      d.updateMatrix();
      crowns.setMatrixAt(k, d.matrix);
      crowns.setColorAt(k, c.set(['#4f7a2e', '#5f8a34', '#3f6a2a'][k % 3]));
      obstacles.push({ x, z, r: r * 0.85, y0: -99 });
      k++;
    }
    const pads = new THREE.InstancedMesh(DECOR.lilyPadGeo(), solidMat({ side: THREE.DoubleSide }, { detail: undefined, caustic: 0 }), 46);
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.022, 1, 5, 6).translate(0, 0.5, 0).toNonIndexed(), new THREE.MeshStandardMaterial({ color: 0x8a5a4a, roughness: 0.8 }), 46);
    let m = 0;
    for (let i = 0; i < 700 && m < 46; i++) {
      const x = (Math.random() - 0.5) * 70;
      const z = AREA.z + (Math.random() - 0.5) * 110;
      if (fbm(x * 0.06 + 20, z * 0.06) < 0.12 || floorY(x, z) > -2 || Math.hypot(x - START.x, z - START.z) < 5) continue;
      const s = 0.7 + Math.random() * 0.75;
      d.position.set(x, 0.0, z);
      d.rotation.set(0, Math.random() * 6.28, 0);
      d.scale.set(s, 1, s);
      d.updateMatrix();
      pads.setMatrixAt(m, d.matrix);
      const y = floorY(x, z);
      d.position.set(x, y, z);
      d.scale.set(1, -y - 0.05, 1);
      d.updateMatrix();
      stems.setMatrixAt(m++, d.matrix);
    }
    trunks.count = crowns.count = k;
    pads.count = stems.count = m;
    for (const o of [trunks, crowns, pads, stems]) {
      o.frustumCulled = false;
      root.add(o);
    }
  }

  // 먹이 풀 자리 기록: 너무 가파르지 않고 구역 안쪽인 곳만
  function graze(mesh) {
    const e = new THREE.Matrix4();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, e);
      const x = e.elements[12];
      const z = e.elements[14];
      if (slopeAt(x, z) < 0.35 && Math.hypot(x - AREA.x, z - AREA.z) < AREA.r - 8) grazeSpots.push({ x, z });
    }
  }

  // 바다 식물: 바다마다 실제로 자라는 해초·해조류
  // 잘피·거북말 풀밭(모래), 미역·모자반(온대 바위), 파래(바위·이구아나 먹이), 할리메다·공작꼬리말·바다포도(열대 산호초)
  function buildPlants(t, swaying, rigid) {
    const sand = (k = 1) => (x, z, i) => (i.rel < 0.8 && i.slope < 0.3 ? k : 0);
    const meadow = (seed, k = 1) => (x, z, i) => (i.rel < 0.8 && i.slope < 0.3 && fbm(x * 0.07 + seed, z * 0.07 - seed) > -0.02 ? k : 0);
    const rock = (k = 1, low = 0.05) => (x, z, i) => (i.slope > 0.22 || i.rel > 1 ? k : low);
    const nearReef = (k = 1) => (x, z, i) => (i.rel > 0.3 && i.rel < 2.5 ? k : 0.05);
    const P = {
      seagrass: (n, colors, where) => scatter(DECOR.seagrassGeo(), swaying(0.12, 0.9), n, { clump: [24, 1.9], where, scale: [0.7, 1.2], colors, tilt: 0.2, avoidStart: 2 }),
      wakame: (n, colors, where) => scatter(DECOR.wakameGeo(), swaying(0.22, 1), n, { where, scale: [0.8, 1.4], colors, tilt: 0.3, sink: 0, avoidStart: 2 }),
      sargassum: (n, colors, where) => scatter(DECOR.sargassumGeo(), swaying(0.28, 1), n, { where, scale: [0.9, 1.6], colors, tilt: 0.2, sink: 0, avoidStart: 2 }),
      ulva: (n, colors, where) => scatter(DECOR.ulvaGeo(), swaying(0.06, 0.35), n, { where, scale: [1.1, 2.1], colors, tilt: 0.5, sink: 0.02 }),
      halimeda: (n, colors, where) => scatter(DECOR.halimedaGeo(), swaying(0.03, 0.5), n, { where, scale: [0.9, 1.6], colors, tilt: 0.3, sink: 0.02 }),
      padina: (n, colors, where) => scatter(DECOR.padinaGeo(), rigid(), n, { where, scale: [0.8, 1.5], colors, tilt: 0.4, sink: 0.02 }),
      caulerpa: (n, colors, where) => scatter(DECOR.caulerpaGeo(), swaying(0.02, 0.3), n, { where, scale: [0.9, 1.5], colors, tilt: 0.1, sink: 0 })
    };
    const SEAGRASS = ['#4f8f3a', '#5f9e44', '#6fae4f', '#7a9a3a'];
    const HALIMEDA = ['#6fb24e', '#86c25a', '#9ccf6e'];
    const PADINA = ['#d8cfa8', '#c9b98a', '#e2d6b0'];
    const GRAPES = ['#5cc25a', '#7ad46a', '#49ad4a'];
    const ULVA = ['#5fbf4a', '#7ad155', '#4caf50', '#8ed65e'];
    const WAKAME = ['#8a7434', '#9a7f3a', '#786630'];
    const SARGASSUM = ['#b08a38', '#bd9644', '#9c7830'];
    if (t === 'reef') {
      graze(P.seagrass(650, SEAGRASS, meadow(3)));
      P.halimeda(170, HALIMEDA, nearReef());
      P.padina(140, PADINA, nearReef(0.8));
      P.caulerpa(110, GRAPES, sand(0.5));
    } else if (t === 'lagoon') {
      // 몰디브 라군: 바다거북이 뜯어 먹는 거북말 풀밭
      graze(P.seagrass(950, SEAGRASS, meadow(9)));
      P.halimeda(120, HALIMEDA, nearReef());
      P.caulerpa(130, GRAPES, sand(0.6));
      P.padina(70, PADINA, nearReef(0.7));
    } else if (t === 'wall') {
      P.padina(170, PADINA, rock(0.9, 0.1));
      P.halimeda(150, HALIMEDA, rock(0.8, 0.1));
      graze(P.seagrass(320, ['#5f9e44', '#7a9a3a'], meadow(5, 0.8)));
    } else if (t === 'jeju') {
      P.wakame(150, WAKAME, rock(0.9, 0.1));
      P.sargassum(170, SARGASSUM, rock(0.9, 0.15));
      P.ulva(140, ULVA, rock(0.8, 0.2));
      P.seagrass(320, ['#4f7f36', '#5f8f40'], meadow(2, 0.9)); // 잘피
    } else if (t === 'dokdo') {
      P.wakame(170, WAKAME, rock(0.9, 0.15));
      P.sargassum(140, SARGASSUM, rock(0.85, 0.15));
      P.ulva(200, ULVA, rock(0.9, 0.3));
    } else if (t === 'lava') {
      // 하와이 '리무'(해조류)
      graze(P.ulva(220, ULVA, rock(0.8, 0.3)));
      P.padina(120, PADINA, rock(0.7, 0.2));
      P.halimeda(80, HALIMEDA, rock(0.6, 0.1));
      P.caulerpa(60, GRAPES, sand(0.5));
    } else if (t === 'galapagos') {
      // 바다이구아나가 뜯어 먹는 파래·붉은 해조류
      graze(P.ulva(450, ['#5fbf4a', '#7ad155', '#4caf50', '#b0443a', '#c4583e'], rock(0.95, 0.35)));
      P.padina(60, PADINA, rock(0.6, 0.1));
    } else {
      // 다시마 숲 바닥
      P.ulva(150, ULVA, rock(0.8, 0.3));
      P.sargassum(80, SARGASSUM, rock(0.7, 0.1));
    }
  }

  function buildWater() {
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: colTop },
        uMid: { value: colMid },
        uLow: { value: colLow },
        uSun: { value: new THREE.Vector3().copy(SUN_DIR) },
        uSunCol: { value: wx.sunCol },
        uAbove: { value: 0 },
        uCloud: { value: 0 },
        uTime: { value: 0 }
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunCol;
        uniform float uAbove; uniform float uCloud; uniform float uTime; varying vec3 vDir;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec3 d = normalize(vDir);
          float t = d.y;
          vec3 c = t > 0.0 ? mix(uMid, uTop, smoothstep(0.0, 0.85, t)) : mix(uMid, uLow, smoothstep(0.0, 0.6, -t));
          if (uAbove > 0.5) {
            // 물 밖 하늘: 해와 구름
            float sd = max(dot(d, uSun), 0.0);
            c += uSunCol * (pow(sd, 900.0) * 3.0 + pow(sd, 18.0) * 0.35);
            if (t > 0.0) {
              vec2 q = d.xz / (t + 0.12) * 1.6 + vec2(uTime * 0.02, 0.0);
              float n = vn(q) * 0.55 + vn(q * 2.3) * 0.3 + vn(q * 5.1) * 0.15;
              float cl = smoothstep(1.0 - uCloud * 0.75, 1.15 - uCloud * 0.5, n + uCloud * 0.35) * smoothstep(0.0, 0.12, t);
              vec3 cc = mix(vec3(1.0), uMid * 0.85, uCloud * 0.6) + uSunCol * pow(sd, 6.0) * 0.4;
              c = mix(c, cc, cl * 0.9);
            }
          } else {
            c += vec3(0.9, 1.0, 0.95) * pow(max(dot(d, uSun), 0.0), 12.0) * 0.35;
          }
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`
    });
    parts.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), skyMat);
    parts.sky.frustumCulled = false;
    parts.sky.renderOrder = LITE ? 5 : -10; // 가벼운 모드: 가려진 배경은 계산하지 않게 맨 뒤에 그림
    root.add(parts.sky);

    // 아래에서 올려다본 수면: 머리 위 둥근 창(스넬의 창)으로 하늘이 보이고 바깥은 물속이 비침
    parts.surfaceMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uMid: { value: colMid },
        uTop: { value: colTop },
        uFog: { value: 0.02 },
        uSkyTop: { value: wx.skyTop },
        uSkyHor: { value: wx.skyHor },
        uSunCol: { value: wx.sunCol },
        uSunK: { value: 1 },
        uRain: { value: 0 },
        uDeep: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3().copy(SUN_DIR) }
      },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        uniform float uTime; uniform vec3 uCam; uniform vec3 uMid; uniform vec3 uTop; uniform float uFog; varying vec3 vW;
        uniform vec3 uSkyTop; uniform vec3 uSkyHor; uniform vec3 uSunCol; uniform float uSunK; uniform float uRain; uniform vec3 uDeep; uniform vec3 uSunDir;
        // 빗방울이 만드는 동그란 물결
        float rings(vec2 p, float t) {
          float s = 0.0;
          for (int k = 0; k < 3; k++) {
            vec2 q = p * (3.2 + float(k) * 1.7) + float(k) * 7.31;
            vec2 id = floor(q);
            vec2 f = fract(q) - 0.5;
            float h = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
            vec2 o = vec2(fract(h * 13.1), fract(h * 7.7)) - 0.5;
            float ph = fract(t * (0.8 + h * 0.4) + h);
            float d = length(f - o * 0.5);
            s += smoothstep(0.06, 0.0, abs(d - ph * 0.4)) * (1.0 - ph) * step(0.35, h);
          }
          return s;
        }
        void main() {
          vec2 p = vW.xz * 0.45;
          float v = 0.0;
          for (int i = 0; i < 4; i++) {
            p += vec2(sin(p.y * 1.3 + uTime * 0.9), cos(p.x * 1.1 - uTime * 0.8)) * 0.6;
            p = mat2(0.8, 0.6, -0.6, 0.8) * p * 1.12;
            v += 1.0 - abs(sin(p.x + uTime * 0.35));
          }
          v = pow(v / 4.0, 2.2);
          float h = distance(uCam.xz, vW.xz);
          float rr = uRain > 0.01 ? rings(vW.xz, uTime) * uRain * exp(-h * 0.12) : 0.0;
          if (uCam.y > 0.0) {
            // 물 밖에서 내려다본 바다: 깊은 물빛 + 하늘이 비친 반사 + 반짝이는 햇빛
            vec3 V = normalize(vW - uCam);
            float fres = pow(1.0 - max(-V.y, 0.0), 3.0);
            // 여러 방향 물결의 기울기로 표면 법선을 만듦 (멀수록 잔물결은 흐려짐)
            vec2 g = vec2(0.0);
            float fade = exp(-h * 0.03);
            vec2 dirs[5];
            dirs[0] = vec2(0.8, 0.6); dirs[1] = vec2(-0.5, 0.86); dirs[2] = vec2(0.96, -0.28); dirs[3] = vec2(-0.2, -0.98); dirs[4] = vec2(0.6, -0.8);
            for (int i = 0; i < 5; i++) {
              float k = 0.6 + float(i) * 0.9;
              float a = 0.22 / (1.0 + float(i) * 0.8) * (i > 1 ? fade : 1.0);
              g += dirs[i] * k * a * cos(dot(dirs[i], vW.xz) * k + uTime * (1.1 + float(i) * 0.35));
            }
            vec3 nrm = normalize(vec3(-g.x, 1.0, -g.y));
            vec3 R = reflect(V, nrm);
            R.y = abs(R.y);
            vec3 refl = mix(uSkyHor, uSkyTop, clamp(R.y * 1.8, 0.0, 1.0));
            float cosT = max(dot(-V, nrm), 0.0);
            float fr = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
            vec3 c = mix(uDeep * (0.75 + v * 0.4), refl, clamp(fr, 0.0, 1.0));
            c += uSunCol * pow(max(dot(R, uSunDir), 0.0), 160.0) * 5.0 * uSunK;
            c += vec3(0.8) * rr * 0.22;
            c = mix(uSkyHor, c, exp(-h * 0.006));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
            return;
          }
          float up = max(0.05, -uCam.y);
          float win = smoothstep(1.2, 0.95, h / up + (v - 0.5) * 0.25);
          vec3 sky = (mix(mix(vec3(0.78, 0.96, 1.0), uSkyHor * 1.15, 0.45), vec3(1.0), v * 0.7) + rr * 0.3) * (0.5 + 0.5 * uSunK);
          vec3 sunPos = uCam + vec3(0.35, 1.0, 0.22) / 1.0 * up;
          float sun = exp(-dot(vW.xz - sunPos.xz, vW.xz - sunPos.xz) / (0.08 + up * up * 0.06));
          vec3 under = mix(uMid * 1.2, uTop * 1.1, v * 0.75);
          vec3 c = mix(under, sky, win) + uSunCol * sun * 1.4 * uSunK;
          c = mix(uMid, c, exp(-h * uFog * 0.55));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`
    });
    parts.surface = new THREE.Mesh(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2), parts.surfaceMat);
    parts.surface.renderOrder = LITE ? 4 : -5;
    root.add(parts.surface);

    // 햇살 기둥
    parts.rayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uStrength: { value: 1 }, uCam: { value: new THREE.Vector3() } },
      vertexShader: `
        attribute float aSeed; varying vec2 vUv2; varying float vS; varying float vNear;
        uniform vec3 uCam;
        void main(){
          vUv2 = uv; vS = aSeed;
          vec4 w = modelMatrix * vec4(position, 1.0);
          float d = distance(w.xyz, uCam);
          // 해 쪽을 바라볼수록 밝게 번짐
          float toSun = max(dot(normalize(w.xyz - uCam), normalize(vec3(0.35, 1.0, 0.22))), 0.0);
          vNear = smoothstep(1.0, 4.0, d) * exp(-d * 0.045) * (0.8 + 1.5 * toSun * toSun);
          vNear *= smoothstep(0.06, 0.45, abs(dot(normalize(mat3(modelMatrix) * normal), normalize(w.xyz - uCam))));
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform float uTime; uniform float uStrength; varying vec2 vUv2; varying float vS; varying float vNear;
        void main() {
          float edge = sin(vUv2.x * 3.14159);
          float pulse = 0.4 + 0.6 * sin(uTime * (0.35 + vS * 0.3) + vS * 30.0);
          // 수면 물결이 빛을 갈라 가는 줄기 여러 가닥으로 (아래로 갈수록 서로 번짐)
          float x = vUv2.x * 2.6 + vS * 20.0;
          float strands = 0.5 + 0.5 * sin(x * 2.3 + uTime * 0.5 + sin(x * 0.9 - uTime * 0.31) * 1.6);
          strands = mix(0.55, strands * strands * 1.5, 0.35 + 0.5 * vUv2.y);
          float a = edge * edge * pow(vUv2.y, 1.15) * max(0.0, pulse) * 0.24 * strands * uStrength * vNear * smoothstep(1.0, 0.94, vUv2.y);
          gl_FragColor = vec4(0.85, 0.98, 1.0, a);
        }`
    });
    const rayGeos = [];
    const lean = Math.atan2(Math.hypot(SUN_DIR.x, SUN_DIR.z), SUN_DIR.y);
    for (let i = 0; i < 150; i++) {
      const g = new THREE.PlaneGeometry(0.6 + Math.random() * 2.2, 34);
      g.translate(0, -17, 0);
      g.rotateY(Math.random() * Math.PI);
      g.rotateZ(-lean);
      g.rotateY(-Math.atan2(SUN_DIR.z, SUN_DIR.x));
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (AREA.r + 25);
      g.translate(AREA.x + Math.cos(a) * r, 0, AREA.z + Math.sin(a) * r);
      g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(Math.random()), 1));
      rayGeos.push(g);
    }
    parts.rays = new THREE.Mesh(mergeGeometries(rayGeos), parts.rayMat);
    rayGeos.forEach((g) => g.dispose());
    parts.rays.frustumCulled = false;
    root.add(parts.rays);

    parts.sun = new THREE.DirectionalLight(0xfff4dc, 2.4);
    parts.sun.position.copy(SUN_DIR).multiplyScalar(50);
    parts.hemi = new THREE.HemisphereLight(0xc6f6ff, new THREE.Color(site.sand[0]), 1.1);
    root.add(parts.sun, parts.hemi);

    parts.rain = createRainStreaks();
    root.add(parts.rain);
    parts.motes = createMotes(700);
    bubbles = createBubbles();
    pellets = createPellets();
    root.add(parts.motes, bubbles.pts, pellets.pts);
  }

  function makeModel(id, motion = null) {
    const model = CREATURE_BUILDERS[id]();
    model.motion = motion;
    model.group.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (!m.isMeshStandardMaterial) return;
        dressSkin(m);
        patchOceanMaterial(m, shared, { detail: /_fur$/.test(m.name) && id === 'mittencrab' ? '' : 'skin', motion, face: o.geometry.userData.faceLen || 0, ...o.userData.fx });
      });
    });
    return model;
  }

  function buildCreatures() {
    creatures = site.creatures.map((spec, i) => {
      const place = { ...spec, speed: (spec.speed || 0) * CALM };
      if (ON_SAND.has(place.id)) [place.x, place.z] = openSpot(place.x, place.z);
      const model = makeModel(place.id, { beat: { value: i * 3.1 }, effort: { value: 1 }, bend: { value: 0 } });
      model.group.rotation.order = 'YXZ';
      model.animate(0);
      _box.setFromObject(model.group);
      _box.getSize(_size);
      root.add(model.group);
      const c = {
        id: place.id,
        data: SEA_CREATURES[place.id],
        place,
        model,
        angle: (i * 2.39) % (Math.PI * 2),
        dir: i % 2 ? 1 : -1,
        seed: i * 2.7,
        seen: 0,
        y: null,
        center: new THREE.Vector3(place.x, 0, place.z),
        // 몸이 차지하는 반지름과 몸 가운데에서 아래 끝까지 거리 (땅에 묻히지 않게)
        foot: THREE.MathUtils.clamp(Math.max(_size.x, _size.z) / 2, 0.05, 7),
        wide: _size.x / 2,
        long: _size.z / 2,
        below: Number.isFinite(_box.min.y) ? Math.max(0, -_box.min.y) : 0.2,
        mode: place.r > 0 ? MOVE_OF[place.id] || 'circle' : MOVE_OF[place.id] === 'crawl' ? 'crawl' : 'still',
        px: place.x + Math.cos((i * 2.39) % (Math.PI * 2)) * (place.r || 0),
        pz: place.z + Math.sin((i * 2.39) % (Math.PI * 2)) * (place.r || 0),
        heading: Math.random() * Math.PI * 2,
        spd: 0,
        tgt: null,
        tgtTimer: 0,
        pause: 0,
        burst: 0,
        turnV: 0,
        yawV: 0,
        vel: place.speed || 0,
        clock: 0,
        burstTimer: 2 + Math.random() * 3
      };
      // 가장 빨리 돌 때의 빠르기(라디안/초): 큰 동물일수록 크게 돌고, 무리는 다 같이 천천히 돎
      c.turnMax = model.school ? THREE.MathUtils.clamp((0.6 * place.speed) / c.foot, Math.min(0.4, (1.5 * place.speed) / Math.max(place.r, 1)), 0.4) : THREE.MathUtils.clamp(1.05 / (1 + c.foot * 0.45), 0.2, 1);
      if (place.r === 0) {
        const ground = BURROW.has(place.id) ? floorY(place.x, place.z) : groundUnder(place.x, place.z, c.foot * 0.8);
        model.group.position.set(place.x, ground + place.h, place.z);
        model.group.rotation.y = c.seed;
        c.heading = c.seed;
        if (c.mode === 'crawl') model.group.position.y = seatOn(place.x, place.z, c.seed, Math.min(0.4, c.foot * 0.6))[0] + c.below;
      }
      return c;
    });
    behavior.reset(creatures, grazeSpots);
  }

  function buildScene() {
    root = new THREE.Group();
    scene.add(root);
    parts = {};
    waterTop.set(site.water.top);
    waterMid.set(site.water.mid);
    waterLow.set(site.water.low);
    grazeSpots = [];
    obstacles = [];
    patches = [];
    resetSolid();
    sand = null;
    buildWater();
    buildTerrain();
    buildDecor();
    buildLife();
    buildCreatures();
    buildEventStage();
    if (LITE) {
      const mine = root;
      warmPrograms(scene, camera, () => active && root === mine, { from: root, wait: 400, gap: 50 });
    }
    buildSplat();
    buildMounds();
  }

  // 🪸 진짜 산호초 스플랫: 다 받으면 그 자리의 장식을 치우고 높이 지도를 바꿔 끼움. 화질이 낮아지면 원래 장식으로 되돌림
  let splat = null;
  function buildSplat() {
    if (!SPLAT_SITES[site.id] || !splatWanted()) return;
    const home = root;
    splat = createReefSplat({
      url: SPLAT_SITES[site.id],
      root,
      shared,
      floor: sandY,
      creatures: site.creatures,
      start: START,
      onReady: ({ x, z, reach, heightAt }) => realCoralSwap(home, { x, z, reach, heightAt, near: reach + 8, tint: (d) => 0.45 * (1 - smooth(d, reach, reach + 8)) })
    });
  }

  // 진짜 산호가 놓인 자리의 장식을 치우고, 둘레 산호는 차분한 빛깔로 바꾸고, 높이 지도를 갈아 끼움 → 켜고 끄는 함수
  // heightAt(x, z) → 바닥에서 잰 산호 높이 | null
  function realCoralSwap(home, { x, z, reach, heightAt, near, tint, keepColor = () => false, replace = () => false }) {
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    const m4 = new THREE.Matrix4();
    const hidden = [];
    const tinted = [];
    const c = new THREE.Color();
    for (const mesh of home.children) {
      if (!mesh.isInstancedMesh || mesh.name === 'OceanMound') continue;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m4);
        const px = m4.elements[12];
        const pz = m4.elements[14];
        const d = Math.hypot(px - x, pz - z);
        if (d > near) continue;
        if (heightAt(px, pz) !== null || (mesh.material.userData.coral && !mesh.material.userData.soft && replace(px, pz))) hidden.push([mesh, i, m4.clone()]);
        else if (mesh.instanceColor && !mesh.material.userData.passable && !keepColor(px, pz)) {
          mesh.getColorAt(i, c);
          const k = tint(d);
          tinted.push([mesh, i, c.clone(), c.clone().lerp(CORAL_BROWN, k).multiplyScalar(1 - 0.55 * k)]);
        }
      }
    }
    const cells = [];
    for (let k = 0; k < solidTop.length; k++) {
      const cx = solidX0 + (k % solidN) * SOLID_CELL;
      const cz = solidZ0 + Math.floor(k / solidN) * SOLID_CELL;
      if (Math.abs(cx - x) > reach + 1 || Math.abs(cz - z) > reach + 1) continue;
      let h = -Infinity;
      for (let i = 0; i < 9; i++) h = Math.max(h, heightAt(cx + ((i % 3) + 0.5) * (SOLID_CELL / 3), cz + (Math.floor(i / 3) + 0.5) * (SOLID_CELL / 3)) ?? -Infinity);
      if (h > -Infinity) cells.push([k, solidTop[k], floorY(cx + SOLID_CELL / 2, cz + SOLID_CELL / 2) + h]);
    }
    let on = false;
    return (use) => {
      if (use === on) return;
      on = use;
      for (const [mesh, i, m] of hidden) {
        mesh.setMatrixAt(i, use ? none : m);
        mesh.instanceMatrix.needsUpdate = true;
      }
      for (const [mesh, i, was, now] of tinted) {
        mesh.setColorAt(i, use ? now : was);
        mesh.instanceColor.needsUpdate = true;
      }
      for (const [k, was, now] of cells) solidTop[k] = use ? now : was;
    };
  }

  // 🪸 산호 언덕에 진짜 산호 무더기 심기: 거리에 따라 4단계로 바꿔 그림 (ocean-mounds.js). 폰에서도 나옴
  let mounds = null;
  function buildMounds() {
    const plan = MOUND_SITES[site.id];
    if (!plan || !moundsWanted()) return;
    const home = root;
    const keep = splat?.spot;
    const spots = [];
    const still = site.creatures.filter((c) => c.r === 0);
    for (let n = 0; n < 14000 && spots.length < plan.count; n++) {
      const tries = plan.spread ? (n * 8999) % 14000 : n; // 언덕이 넓은 바다는 안쪽부터 채우지 않음
      const a = tries * 2.39996;
      const r = Math.sqrt(tries / 14000) * plan.near;
      const x = AREA.x + Math.cos(a) * r;
      const z = AREA.z + Math.sin(a) * r;
      const y = sandY(x, z);
      const rel = y + site.depth;
      if (rel < 0.95 || slopeAt(x, z) > 1.3) continue;
      if (plan.spread && fbm(x * 0.085 + 31, z * 0.085) < plan.patch) continue; // 군락으로 모으고 사이는 비워 둠
      if (keep && Math.hypot(x - keep.x, z - keep.z) < 8) continue;
      if (still.some((c) => Math.hypot(c.x - x, c.z - z) < 1.6)) continue;
      const s = (0.8 + Math.random() * 0.75) * (plan.size ?? 1);
      if (spots.some((o) => Math.hypot(o[0] - x, o[1] - z) < (o[3] + s) * 0.58)) continue;
      const e = 0.8;
      tmp.set(sandY(x - e, z) - sandY(x + e, z), 2 * e, sandY(x, z - e) - sandY(x, z + e)).normalize().lerp(UP, 0.15).normalize();
      spots.push([x, z, y, s, Math.random() * Math.PI * 2, new THREE.Quaternion().setFromUnitVectors(UP, tmp)]);
    }
    const nearSpots = nearIndex(spots, (o) => o[0], (o) => o[1]);
    mounds = createMounds({
      root,
      shared,
      spots,
      onReady: (topAt) => realCoralSwap(home, {
        x: AREA.x,
        z: AREA.z,
        reach: plan.near,
        near: plan.near + 30,
        heightAt: (x, z) => {
          const top = topAt(x, z);
          return top === null ? null : Math.max(0.02, top - sandY(x, z));
        },
        tint: () => plan.tint ?? 0.42,
        replace: (x, z) => nearSpots(x, z).some((o) => Math.hypot(o[0] - x, o[1] - z) < o[3] * 0.95 + (plan.clear ?? 1.8)), // 진짜 산호 사이로 삐져나오는 만든 산호는 뺌
        keepColor: (x, z) => Boolean(keep) && Math.hypot(x - keep.x, z - keep.z) < 18
      })
    });
  }
  // 산호초 원본 출처(CC BY 4.0) 표시는 메뉴(☰) 맨 아래: app.html 의 .drawer-credit
  function dropSplat() {
    splat?.dispose();
    splat = null;
    mounds?.dispose();
    mounds = null;
  }

  // 청소 정거장 자리: 출발점에서 조금 떨어진, 평평하고 너무 얕지 않은 바닥
  function pickStationSpot() {
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = 14 + (i % 3) * 5;
      const x = AREA.x + Math.cos(a) * r;
      const z = AREA.z + Math.sin(a) * r;
      const f = floorY(x, z);
      const flat = Math.abs(floorY(x + 2, z) - floorY(x - 2, z)) + Math.abs(floorY(x, z + 2) - floorY(x, z - 2));
      const startD = Math.hypot(x - START.x, z - START.z);
      const score = -flat * 3 - Math.abs(f + site.depth * 0.75) * 0.4 - (startD < 12 ? 10 : 0) - (f > -6 ? 10 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = new THREE.Vector3(x, f, z);
      }
    }
    return best;
  }

  function buildEventStage() {
    stage = null;
    guests = [];
    if (!SITE_EVENTS[site.id]) return;
    // 용암 불빛: 처음부터 장면에 넣어 둬야(밝기 0) 나중에 켤 때 셰이더를 다시 만들며 멈칫하지 않음
    const light = new THREE.PointLight(0xff6a20, 0, 18, 1.6);
    root.add(light);
    stage = createEventStage({
      root,
      siteId: site.id,
      station: SITE_EVENTS[site.id].includes('cleaning') && CLEANING_CLIENT[site.id] ? { pos: pickStationSpot() } : null,
      floorY,
      light,
      // 사건에 나온 큰 친구도 다이버가 비켜 가게 적어 둠
      makeCreature(id) {
        const model = makeModel(id);
        if (!model.school) guests.push({ model });
        return model;
      },
      // 사건 무대에 놓을 산호·바위 하나
      decor(kind, color) {
        const make = { rock: () => DECOR.rockGeo(LITE ? 2 : 3), clump: () => DECOR.clumpGeo(LITE ? 3 : 5), finger: DECOR.fingerGeo, cabbage: DECOR.cabbageGeo, brain: DECOR.brainGeo, staghorn: DECOR.staghornGeo, fan: DECOR.fanGeo }[kind];
        const flat = kind === 'fan' ? { map: DECOR.fanTexture(), alphaTest: 0.4 } : {};
        return new THREE.Mesh(make(), oceanMat({ color, roughness: 0.85, side: THREE.DoubleSide, vertexColors: kind !== 'fan', ...flat }, kind === 'fan' ? {} : { detail: kind === 'rock' ? 'rock' : 'coral' }));
      },
      // 사건에서 새로 만든 물체(해녀·태왁 등)도 생물처럼 물빛·물결 무늬를 입힘
      dress(obj) {
        obj.traverse((o) => {
          if (!o.isMesh) return;
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            if (!m.isMeshStandardMaterial || m.userData.oceanDressed) continue;
            m.userData.oceanDressed = true;
            dressSkin(m);
            patchOceanMaterial(m, shared, { detail: 'skin' });
          }
        });
      },
      say: showInfo,
      sound(name, wp, extra) {
        evTmp.copy(wp).sub(pos);
        const d = evTmp.length();
        const pan = d > 0.01 ? THREE.MathUtils.clamp(evTmp.dot(right) / d, -1, 1) * 0.8 : 0;
        audio.play(name, pan, THREE.MathUtils.clamp(1.15 - d / 50, 0.3, 1), extra);
      }
    });
  }

  // 청소 정거장 가까이 처음 오면 알려 줌
  let stationSeen = false;
  function checkStation() {
    const st = stage?.station;
    if (!st || stationSeen || stage.current) return;
    tmp.set(st.pos.x, st.top, st.pos.z);
    if (tmp.distanceTo(pos) > 8) return;
    tmp.project(camera);
    if (tmp.z > 1 || Math.abs(tmp.x) > 0.8 || Math.abs(tmp.y) > 0.8) return;
    stationSeen = true;
    showInfo('🧽 청소 정거장을 찾았어요!', '바위 위에서 파란 줄무늬 꼬마 물고기들이 춤추듯 오르내려요. 큰 물고기에게 "청소해 줄게요!" 하고 알리는 신호예요. 아래 🧽 버튼으로 손님이 오는 걸 볼 수 있어요.');
    showFactCard('cleanerwrasse', true);
  }

  // 특별한 순간을 다이버 앞쪽(잘 보이는 곳)에서 시작. kind 가 없으면 저절로 일어나는(auto) 것 중에서 차례로
  // 사건이 펼쳐지는 둘레(m): 고래는 17m 밖에서 다가오며 돌고, 물고기 떼 사냥꾼은 18m 밖에서 들어옴
  const EVENT_REACH = { bubblenet: 17, baitball: 14, mantacyclone: 10, jellybloom: 12, hatchlings: 6, hammerschool: 14, penguinrush: 10, dolphinpod: 12, botopod: 10, otterfamily: 8, hippowalk: 10, squidparade: 10, humpcalf: 16, leopardsharks: 9, manateecalf: 8, tilapiamouth: 4 };
  function highestFloor(x, z, R) {
    let f = floorY(x, z);
    for (const k of [0.5, 1])
      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * Math.PI * 2;
        f = Math.max(f, floorY(x + Math.cos(a) * R * k, z + Math.sin(a) * R * k));
      }
    return f;
  }
  function startEvent(kind) {
    if (!stage || stage.current) return;
    hideFactCard();
    if (!kind) {
      const list = SITE_EVENTS[site.id].filter((k) => EVENT_INFO[k].auto);
      if (!list.length) return;
      kind = list[eventIdx++ % list.length];
    }
    const info = EVENT_INFO[kind];
    if (info.fixed && !stage.station) return;
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 9; i++) {
      const h = yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.28;
      let x = pos.x - Math.sin(h) * info.dist;
      let z = pos.z - Math.cos(h) * info.dist;
      const r = Math.hypot(x - AREA.x, z - AREA.z);
      if (r > AREA.r - 10) {
        x = AREA.x + ((x - AREA.x) * (AREA.r - 10)) / r;
        z = AREA.z + ((z - AREA.z) * (AREA.r - 10)) / r;
      }
      // 용암은 평평하고 다이버보다 충분히 아래, 다른 사건은 둘레(reach)까지 탁 트인 깊은 물(가장 높은 바위가 낮은 곳)
      const f = floorY(x, z);
      const flat = -Math.abs(floorY(x + 2, z) - floorY(x - 2, z)) - Math.abs(floorY(x, z + 2) - floorY(x, z - 2));
      const score = (kind === 'lava' || info.flat ? Math.min(pos.y - f, 6) + flat * 2 : -highestFloor(x, z, EVENT_REACH[kind] ?? 8)) - Math.ceil(i / 2) * 0.3;
      if (score > bestScore) {
        bestScore = score;
        best = new THREE.Vector3(x, 0, z);
      }
    }
    if (info.fixed) best = stage.station.pos.clone();
    if (kind === 'cleaning') stationSeen = true;
    if (watch) endWatch();
    const ev = stage.start(kind, best, pos);
    if (!ev) return;
    showInfo(info.title, eventDesc(info));
    lookAtEvent(ev, 2.5);
  }

  const eventDesc = (info) => (typeof info.desc === 'function' ? info.desc(site.id) : info.desc);

  function lookAtEvent(ev, secs) {
    if (autoSwim) return;
    const goal = aimAt(ev.focus);
    turnGoal = { yaw: goal.yaw, pitch: goal.pitch, left: secs };
  }

  function updateEvents(dt) {
    if (!stage) return;
    if (!stage.current && SITE_EVENTS[site.id].some((k) => EVENT_INFO[k].auto)) {
      eventTimer -= dt;
      if (eventTimer < 0) startEvent();
    }
    const r = stage.update(dt, time, pxNow);
    if (r?.ended) {
      const info = EVENT_INFO[r.ended.kind];
      showInfo(info.end, info.endDesc);
      eventTimer = 90 + Math.random() * 60;
      if (autoSwim) {
        autoMode = 'tour';
        waypoint = null;
        travelYaw = yaw;
      }
    }
  }

  // ---------- HUD ----------
  function showInfo(title, text) {
    el.infoTitle.textContent = title;
    el.infoText.textContent = text;
    showCaption(title);
  }

  // ---------- 🙈 메뉴 숨기기: 버튼, 한동안 입력이 없을 때, 자동헤엄을 켤 때 ----------
  const IDLE_HIDE = 12;
  let uiHidden = false;
  let idle = 0;
  let captionTimer = 0;
  function setUiHidden(on, quiet = false) {
    uiHidden = on;
    document.body.classList.toggle('ocean-ui-hidden', on);
    if (active) notifyChange();
    // 숨기기·보이기는 오른쪽 위 버튼 하나: 누를 때마다 바뀜
    el.uiBtn.textContent = on ? '👀' : '🙈';
    el.uiBtn.title = on ? '메뉴 보이기' : '메뉴 숨기기';
    el.uiBtn.setAttribute('aria-label', el.uiBtn.title);
    el.uiBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on && !quiet) showCaption('👀 오른쪽 위 버튼을 누르면 메뉴가 다시 보여요', 3);
    else el.caption.classList.remove('show');
  }
  function showCaption(text, secs = 5) {
    if (!uiHidden) return;
    el.caption.textContent = text;
    el.caption.classList.add('show');
    captionTimer = secs;
  }
  // 숨긴 메뉴는 오른쪽 위 👀 버튼으로만 다시 보임. 다른 입력은 숨김 타이머만 미룸
  for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, () => { if (!uiHidden) idle = 0; }, { passive: true });
  el.uiBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    el.uiBtn.blur();
    idle = 0;
    if (uiHidden) {
      setShowMode(false);
      setUiHidden(false);
    } else setUiHidden(true);
  });
  // 🔄 도감 초기화: 만난 친구 기록을 지우고 처음부터 다시 찾기
  el.resetBtn.addEventListener('click', () => {
    el.resetBtn.blur();
    if (!active) return;
    if (!window.confirm('지금까지 만난 바다 친구 기록을 모두 지우고 처음부터 다시 찾을까요?')) return;
    found.clear();
    saveFound();
    for (const c of creatures) c.seen = 0;
    if (watch) endWatch();
    watchedAt.clear();
    renderBook();
    dex.refresh();
    if (!el.sites.hidden) setSitePicker(true);
    showInfo('🔄 도감을 처음부터!', '만난 친구 기록을 모두 지웠어요. 바다 친구들을 다시 찾아봐요!');
    notifyChange();
  });
  // 🔊 물속 소리 켜기·끄기 (기억해 둠)
  function renderSoundBtn() {
    const on = audio.isEnabled();
    el.soundBtn.textContent = on ? '🔊' : '🔇';
    el.soundBtn.title = on ? '물속 소리 끄기' : '물속 소리 켜기';
    el.soundBtn.setAttribute('aria-label', el.soundBtn.title);
    el.soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  renderSoundBtn();
  el.soundBtn.addEventListener('click', () => {
    el.soundBtn.blur();
    audio.setEnabled(!audio.isEnabled());
    renderSoundBtn();
  });
  // 순회 모드에서 감춘 마우스 커서: 움직이면 다시 보이고, 가만히 두면 또 숨음
  let cursorTimer = 0;
  let lastMouse = null;
  window.addEventListener('pointermove', (e) => {
    if (!showMode || e.pointerType === 'touch') return;
    const moved = lastMouse && (lastMouse[0] !== e.screenX || lastMouse[1] !== e.screenY);
    lastMouse = [e.screenX, e.screenY]; // 화면만 바뀌어도 오는 가짜 움직임은 무시
    if (!moved) return;
    document.body.classList.add('ocean-cursor');
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => document.body.classList.remove('ocean-cursor'), 3000);
  }, { passive: true });
  function updateUiIdle(dt) {
    idle += dt;
    if (!uiHidden && idle > IDLE_HIDE && (!remote.free || showMode)) setUiHidden(true); // 화면 버튼 직접 고르기 중엔 순회 모드 때만 저절로 숨김
    if (captionTimer > 0) {
      captionTimer -= dt;
      if (captionTimer <= 0) el.caption.classList.remove('show');
    }
  }

  function showCreature(id, isNew = false) {
    const d = SEA_CREATURES[id];
    showInfo(`${d.emoji} ${isNew ? '새 친구 발견! ' : ''}${d.name}`, d.desc);
    showFactCard(id, isNew);
  }

  // ---------- 🪪 정보 카드: 친구를 발견하거나 따라갈 때 화면 오른쪽에 ----------
  let factId = null;
  let factTimer = 0;
  const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  // 다이버(1.75m)와 나란히 그린 크기 비교
  function sizeSvg(len, emoji) {
    const W = 230;
    const H = 66;
    const DIVER = 1.75;
    const k = Math.min((H - 10) / DIVER, (W - 70) / len);
    const dh = DIVER * k;
    const cw = Math.max(4, len * k);
    const ch = Math.max(3, Math.min(cw * 0.42, H - 14));
    const base = H - 4;
    const dx = 22;
    const head = dh * 0.075;
    const cx = 52 + cw / 2;
    const emo = cw > 26 ? `<text x="${cx}" y="${base - ch / 2 + Math.min(ch, 30) * 0.32}" font-size="${Math.min(ch * 0.9, 26)}" text-anchor="middle">${emoji}</text>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-hidden="true">
      <line x1="2" y1="${base}" x2="${W - 2}" y2="${base}" stroke="rgba(255,255,255,0.25)" stroke-dasharray="3 4"/>
      <g fill="rgba(255,255,255,0.85)">
        <circle cx="${dx}" cy="${base - dh + head}" r="${head}"/>
        <rect x="${dx - dh * 0.11}" y="${base - dh + head * 2.1}" width="${dh * 0.22}" height="${dh * 0.45}" rx="${dh * 0.06}"/>
        <rect x="${dx - dh * 0.1}" y="${base - dh * 0.48}" width="${dh * 0.085}" height="${dh * 0.48}" rx="${dh * 0.03}"/>
        <rect x="${dx + dh * 0.015}" y="${base - dh * 0.48}" width="${dh * 0.085}" height="${dh * 0.48}" rx="${dh * 0.03}"/>
      </g>
      <ellipse cx="${cx}" cy="${base - ch / 2}" rx="${cw / 2}" ry="${ch / 2}" fill="rgba(120,220,255,0.35)" stroke="#8fe3ff" stroke-width="1.5"/>
      ${emo}
    </svg>`;
  }
  const FACT_FADE_MS = 800; // styles.css .ocean-fact transition 과 맞춤
  let factToken = 0;
  // 추적이 풀리면 떠 있는 카드를 닫음 (따라가는 사이 다른 친구 카드로 바뀌었어도)
  function closeWatchedCard() {
    if (watch) hideFactCard();
  }
  function showFactCard(id, isNew = false) {
    const d = SEA_CREATURES[id];
    const f = SEA_FACTS[id];
    if (!d || !f) return;
    factTimer = 14;
    if (factId === id && el.fact.classList.contains('show')) return;
    // 다른 친구 카드가 떠 있으면 먼저 스르르 사라진 뒤 새 카드가 나타남
    const wasShown = el.fact.classList.contains('show');
    factId = id;
    const token = ++factToken;
    if (wasShown) {
      el.fact.classList.remove('show');
      setTimeout(() => token === factToken && fillFactCard(id, isNew), FACT_FADE_MS);
    } else fillFactCard(id, isNew);
  }
  function fillFactCard(id, isNew) {
    const d = SEA_CREATURES[id];
    const f = SEA_FACTS[id];
    const st = f.status && STATUS_LABEL[f.status];
    const rows = [
      ['🌊', '사는 깊이', f.depth],
      ['🍽️', '먹이', f.food],
      f.life && ['⏳', '수명', f.life]
    ].filter(Boolean);
    el.fact.innerHTML = `
      <button type="button" class="ocean-fact-close" aria-label="정보 카드 닫기" title="닫기">✕</button>
      ${isNew ? '<span class="ocean-fact-new">✨ 새 친구 발견!</span>' : ''}
      <div class="ocean-fact-head"><span class="ocean-fact-emoji">${d.emoji}</span><div><strong>${esc(d.name)}</strong><em>${esc(f.sci)}</em></div></div>
      ${st ? `<span class="ocean-fact-status" style="--c:${st[1]}">⚠️ 멸종 위험: ${st[0]}</span>` : ''}
      <div class="ocean-fact-size"><b>📏 사람과 크기 비교</b>${sizeSvg(f.len, d.emoji)}<span>🧍 사람 1.75m · ${d.emoji} ${esc(f.size)}</span></div>
      <dl class="ocean-fact-rows">${rows.map(([i, k, v]) => `<div><dt>${i} ${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <p class="ocean-fact-fun"><b>💡 알고 있었나요?</b> ${esc(f.fact)}</p>`;
    el.fact.querySelector('.ocean-fact-close').addEventListener('click', (e) => {
      e.stopPropagation();
      hideFactCard();
    });
    if (LITE) {
      // TV: 그리는 도중에 글자 배치를 기다리면 멈칫하므로 다음 박자에 나타나게
      const token = factToken;
      setTimeout(() => token === factToken && el.fact.classList.add('show'), 80);
      return;
    }
    void el.fact.offsetWidth; // 다시 미끄러져 들어오게
    el.fact.classList.add('show');
  }
  function hideFactCard() {
    factToken++; // 나타나려고 기다리던 카드도 취소
    factId = null;
    factTimer = 0;
    el.fact.classList.remove('show');
  }
  function updateFactCard(dt) {
    if (!factId) return;
    // 그 친구를 따라가는 동안은 계속 보여 줌
    if (watch && watch.c.id === factId) factTimer = Math.max(factTimer, 4);
    factTimer -= dt;
    if (factTimer <= 0) hideFactCard();
  }

  function renderBook() {
    el.book.replaceChildren(
      ...site.creatures.map(({ id }, i) => {
        const d = SEA_CREATURES[id];
        const ok = found.has(id);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `ocean-book-item${ok ? ' found' : ''}`;
        b.textContent = ok ? d.emoji : '?';
        b.title = ok ? `${d.name} — 눌러서 따라가기` : '아직 못 만난 친구 — 눌러서 찾아가기';
        b.setAttribute('aria-label', b.title);
        if (watch?.pinned && watch.c === creatures[i]) b.classList.add('tracking');
        b.addEventListener('click', () => {
          b.blur();
          followCreature(creatures[i]);
        });
        return b;
      }),
      dexStripBtn()
    );
  }
  // 한 줄 도감 끝 칸: 전체 도감 진행과 오늘의 미션 (누르면 전체 도감)
  function dexStripBtn() {
    const s = dex.summary();
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ocean-dex-strip';
    b.textContent = `📖 ${s.found}/${s.total} · ⭐ ${s.done}/${s.missions}`;
    b.title = '전체 도감과 오늘의 미션 보기';
    b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => {
      b.blur();
      dex.open();
    });
    return b;
  }
  el.dexBtn?.addEventListener('click', () => {
    el.dexBtn.blur();
    if (active) dex.open();
  });

  function updateHud(dt) {
    hudTimer -= dt;
    if (hudTimer > 0) return;
    hudTimer = 0.15;
    const depth = Math.max(0, -pos.y);
    el.depth.textContent = `${depth.toFixed(1)} m`;
    const floorDepth = -floorY(pos.x, pos.z);
    el.zone.textContent = camera.position.y > 0 ? '🌤️ 물 밖으로 고개를 내밀었어요' : floorDepth - depth < 2.5 ? '🐚 바닥 근처' : depth < 1.5 ? '🌤️ 수면 바로 아래' : `바닥까지 ${Math.round(floorDepth - depth)}m`;
    const s = Math.floor(diveTime);
    const temp = site.temp - depth * 0.06;
    el.stats.textContent = `🌡️ ${Math.round(temp)}℃ · 👁️ 시야 약 ${site.visibility}m · ⏱️ ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function nearestUnfound() {
    let best = null;
    let bestD = Infinity;
    for (const c of creatures) {
      if (found.has(c.id)) continue;
      const d = c.model.group.position.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  function aimAt(target) {
    tmp.copy(target).sub(eye); // 화면이 실제로 있는 자리에서 겨눔
    const horiz = Math.hypot(tmp.x, tmp.z);
    return { yaw: Math.atan2(-tmp.x, -tmp.z), pitch: THREE.MathUtils.clamp(Math.atan2(tmp.y, horiz), -0.9, 0.9), dist: tmp.length() };
  }

  function setAutoSwim(on) {
    if (!on && showMode && !switching) setShowMode(false); // 직접 움직이면 순회 모드는 끝
    autoSwim = on;
    autoMode = 'tour';
    waypoint = null;
    closeWatchedCard();
    watch = null;
    travelYaw = yaw;
    el.auto.classList.toggle('active', on);
    markTracking();
    if (on) idle = IDLE_HIDE - 3; // 자동헤엄을 켜면 잠시 뒤 메뉴를 숨김
    el.auto.textContent = on ? '⏸️ 그만 헤엄치기' : '🏊 자동으로 헤엄치기';
    if (on) showInfo('🏊 둘러보며 헤엄쳐요', '이쪽저쪽 구경하며 천천히 헤엄쳐요. 바다 친구를 발견하면 그쪽을 따라가며 보여줄게요. 움직이면 직접 조종으로 바뀌어요.');
  }

  // 다음 구경할 곳: 지금 가는 방향에서 좌우로 꺾고, 가끔은 아직 못 만난 친구 쪽으로
  function pickWaypoint() {
    let heading;
    const target = showMode ? nextTourTarget(true) : Math.random() < 0.45 ? nearestUnfound() : null; // 여행 모드는 쉬는 동안에도 다음 친구 쪽으로
    if (target) {
      const tp = target.model.group.position;
      heading = Math.atan2(-(tp.x - pos.x), -(tp.z - pos.z)) + (Math.random() - 0.5) * 0.7;
    } else {
      const turn = (0.5 + Math.random() * 1.4) * (Math.random() < 0.5 ? -1 : 1);
      heading = travelYaw + turn;
    }
    let dist = 12 + Math.random() * 12;
    let x = pos.x - Math.sin(heading) * dist;
    let z = pos.z - Math.cos(heading) * dist;
    // 탐험 구역 밖이면 가운데 쪽으로 돌림
    if (Math.hypot(x - AREA.x, z - AREA.z) > AREA.r - 8) {
      heading = Math.atan2(-(AREA.x - pos.x), -(AREA.z - pos.z)) + (Math.random() - 0.5) * 1.2;
      dist = 14;
      x = pos.x - Math.sin(heading) * dist;
      z = pos.z - Math.cos(heading) * dist;
    }
    if (site.river) {
      const mid = riverMid(z);
      x = THREE.MathUtils.clamp(x, mid - site.river.half + 3, mid + site.river.half - 3);
    }
    tmp.set(x, 0, z);
    keepOut(tmp, 3, -1.6);
    x = tmp.x;
    z = tmp.z;
    // 가는 길의 가장 높은 바닥보다 위로
    let maxFloor = -Infinity;
    for (let k = 1; k <= 6; k++) maxFloor = Math.max(maxFloor, solidY(pos.x + ((x - pos.x) * k) / 6, pos.z + ((z - pos.z) * k) / 6));
    const y = THREE.MathUtils.clamp(Math.max(solidY(x, z) + 1.6 + Math.random() * 3.5, maxFloor + 1.4), -site.depth + 1, -1.6);
    waypoint = new THREE.Vector3(x, y, z);
    wpTimer = 30;
  }

  // 근처에서 눈에 띄는 생물 고르기(아직 못 만난 친구가 먼저, 최근에 본 친구는 잠시 건너뜀)
  function spotCreature() {
    let best = null;
    let bestScore = Infinity;
    for (const c of creatures) {
      const p = c.model.group.position;
      const d = p.distanceTo(pos);
      const isNew = !found.has(c.id);
      const reach = c.data.see * (isNew ? 1.25 : 0.75);
      if (d > reach) continue;
      if (time - (watchedAt.get(c.id) ?? -1e9) < (isNew ? 6 : 50)) continue;
      // 정면 뒤쪽은 살짝 불리하게, 그래도 옆은 고개 돌려 봄
      const a = aimAt(p);
      const off = Math.abs(wrapAngle(a.yaw - yaw));
      if (off > 2.2) continue;
      const score = d / reach + off * 0.25 - (isNew ? 1 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  // 자동헤엄 중 한 친구를 보는 시간(초): 너무 빨리 바뀌면 어지러우니 넉넉히
  const WATCH_KNOWN = 12;
  const WATCH_NEW = 15;
  function startWatch(c, pinned = false) {
    // 다른 친구로 바꾸는데 새 친구 카드가 없으면(아직 못 만남) 이전 친구 카드는 닫음
    if (watch && watch.c !== c && !found.has(c.id)) closeWatchedCard();
    autoMode = 'watch';
    watch = { c, left: pinned ? Infinity : found.has(c.id) ? WATCH_KNOWN : WATCH_NEW, lost: 0, pinned };
    watchedAt.set(c.id, time);
    markTracking();
    if (pinned && found.has(c.id)) showInfo(`🎥 ${c.data.emoji} ${c.data.name} 따라가는 중`, `${c.data.desc} (도감에서 한 번 더 누르면 그만 따라가요)`);
    else if (pinned) showInfo('🎥 아직 못 만난 친구를 찾아가요', '카메라가 그 친구 쪽으로 데려다줄게요. 가까이 가면 누군지 알 수 있어요!');
    else if (found.has(c.id)) showInfo(`👀 ${c.data.emoji} ${c.data.name}`, c.data.desc);
    if (found.has(c.id)) showFactCard(c.id);
    else showInfo('👀 앗, 저기 뭔가 있어요!', '천천히 따라가며 살펴볼게요…');
  }

  // 도감에서 누른 친구를 카메라가 계속 따라감 (같은 친구를 다시 누르면 그만)
  function followCreature(c) {
    if (!active || !c) return;
    if (autoSwim && watch?.pinned && watch.c === c) {
      endWatch();
      showInfo('🏊 둘러보며 헤엄쳐요', '다시 이쪽저쪽 구경하며 헤엄쳐요.');
      return;
    }
    if (!autoSwim) setAutoSwim(true);
    startWatch(c, true);
  }

  function markTracking() {
    if (active) notifyChange();
    [...el.book.children].forEach((b, i) => b.classList.toggle('tracking', !!(watch?.pinned && watch.c === creatures[i])));
  }

  function endWatch() {
    closeWatchedCard();
    if (watch) watchedAt.set(watch.c.id, time);
    autoMode = 'tour';
    watch = null;
    travelYaw = yaw;
    waypoint = null;
    scanTimer = showMode ? TOUR_REST : 7; // 하나 보고 나면 잠시 둘러보며 헤엄
    markTracking();
  }

  const watchAt = new THREE.Vector3();
  // 자동헤엄 한 프레임: 원하는 속도(wish)를 채우고 고개(yaw·pitch)를 돌림
  function updateAutoSwim(dt) {
    // 특별한 순간이 벌어지는 동안은 그쪽을 보며 알맞은 거리에서 구경
    if (stage?.current) {
      const ev = stage.current;
      const info = EVENT_INFO[ev.kind];
      const aim = aimAt(ev.focus);
      if (!pointer) steer(aim.yaw, Math.max(aim.pitch, info.deep ? -0.85 : -0.6), TURN_WATCH, dt);
      tmp.copy(ev.focus).sub(pos);
      tmp.y = 0;
      const d = Math.max(tmp.length(), 0.01);
      const k = THREE.MathUtils.clamp((d - info.keep) * 0.4, -0.6, 1.4);
      const dy = info.dy ?? (ev.kind === 'lava' ? 3.5 : null);
      let hide = 0;
      for (let q = 1; q < 6; q++) if (floorY(pos.x + (tmp.x * q) / 6, pos.z + (tmp.z * q) / 6) > pos.y + ((ev.focus.y - pos.y) * q) / 6 - 0.2) hide = 1;
      peek = THREE.MathUtils.damp(peek, hide ? 2.4 : 0, hide ? 0.8 : 0.3, dt); // 언덕에 가리면 떠올라 넘겨다봄
      const mid = THREE.MathUtils.clamp(-3.5, ev.focus.y - info.keep * 0.3, ev.focus.y + info.keep * 0.3);
      const goalY = THREE.MathUtils.clamp((dy != null ? ev.focus.y + dy : mid) + peek, floorY(pos.x, pos.z) + 1.5, -1.2);
      wish.set((tmp.x / d) * k, THREE.MathUtils.clamp((goalY - pos.y) * 0.5, info.deep ? -1.3 : -0.7, info.deep ? 1.3 : 0.8), (tmp.z / d) * k);
      if (d < info.keep * 1.6) orbitStep(tmp.x, tmp.z, Math.min(0.2, 0.025 * info.keep), dt); // 구경하는 동안 천천히 옆으로 흐름
      return;
    }
    scanTimer -= dt;
    if (autoMode === 'tour' && scanTimer < 0) {
      scanTimer = 0.25;
      const c = showMode ? nextTourTarget() : spotCreature();
      if (c && showMode && !tourMet.has(c.id)) startTourWatch(c);
      else if (c) startWatch(c);
    }

    if (autoMode === 'watch') {
      const c = watch.c;
      const p = subjectAt(c, watchAt);
      const seek = watch.pinned || watch.tour; // 멀리 있어도 찾아감
      const grounded = c.mode === 'crawl' && !c.mission; // 바닥에 붙은 친구: 조금 물러나 등 위를 겨눔
      const roomy = c.model.school ? 0 : c.long > 4 ? c.long + 2.5 : 0; // 고래는 코앞에서도 몸에 닿지 않을 만큼
      const keep = Math.max(roomy, closeUp(c, grounded ? THREE.MathUtils.clamp(bodySpan(c) * 1.75, 1.6, 4) : seek ? THREE.MathUtils.clamp(c.data.see * 0.26, 1.3, 8) : THREE.MathUtils.clamp(c.data.see * 0.38, 2.2, 9)));
      // 겨누는 점은 친구 자리를 살짝 고르게 따라감: 몸을 까딱이는 것까지 화면이 따라 떨지 않게
      if (!watch.aim) {
        watch.aim = p.clone();
        watch.last = p.clone();
        watch.vel = new THREE.Vector3();
        orbitDir = Math.random() < 0.5 ? -1 : 1;
      }
      tmp.copy(p).sub(watch.last).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 2);
      for (const a of ['x', 'y', 'z']) {
        watch.vel[a] = THREE.MathUtils.damp(watch.vel[a], tmp[a], 1.6, dt);
        watch.aim[a] = THREE.MathUtils.damp(watch.aim[a], p[a] + watch.vel[a] * 0.3, 3.2, dt);
      }
      watch.last.copy(p);
      const aim = aimAt(grounded ? watchAt.copy(watch.aim).setY(watch.aim.y + 0.12) : watch.aim);
      cardShift = THREE.MathUtils.damp(cardShift, el.fact.classList.contains('show') && canvas.width > canvas.height ? 0.11 * Math.min(1, camera.fov / 64) : 0, 0.8, dt);
      if (!pointer) steer(aim.yaw - cardShift, Math.max(aim.pitch, grounded ? -0.62 : -0.48), TURN_WATCH, dt); // 다가가며 내려가는 동안 바닥만 비추지 않게
      tmp.copy(p).sub(pos);
      const d = tmp.length();
      const flat = Math.max(Math.hypot(tmp.x, tmp.z), 0.01);
      const near = 1 - THREE.MathUtils.smoothstep(d, keep * 1.3, keep * 2.4);
      // 정수리를 내려다보지 않고 옆에서: 올려다보거나 내려다보는 각도를 20도 안팎으로
      const el0 = THREE.MathUtils.clamp(Math.atan2(-tmp.y, flat), -0.3, 0.34);
      // 언덕·바위에 가려 안 보이면 위로 떠올라 넘겨다봄
      let hidden = 0;
      for (let k = 1; k < 6; k++) {
        const f = k / 6;
        if (floorY(pos.x + tmp.x * f, pos.z + tmp.z * f) > pos.y + tmp.y * f - 0.2 * (grounded ? 1 - f - 0.6 : 1)) hidden = 1;
      }
      peek = THREE.MathUtils.damp(peek, hidden ? 2.4 : 0, hidden ? 0.8 : 0.3, dt);
      const goalY = THREE.MathUtils.clamp(p.y + Math.sin(el0) * Math.min(d, keep * 1.6) + peek, solidY(pos.x, pos.z) + 0.85, -0.9);
      const top = seek ? (showMode ? 1.7 : 2.4) : 1.4;
      const k = THREE.MathUtils.clamp((flat - keep * Math.cos(el0)) * 0.5, -0.45, top);
      // 등지고 있으면 먼저 돌아보고 나서 나아감
      const facing = 0.25 + 0.75 * THREE.MathUtils.smoothstep(Math.cos(wrapAngle(aim.yaw - yaw)), -0.1, 0.8);
      wish.set((tmp.x / flat) * k * facing, THREE.MathUtils.clamp((goalY - pos.y) * 0.55, -0.7, 0.8), (tmp.z / flat) * k * facing);
      // 곁에서는 친구와 나란히 흐르며 아주 천천히 둘레를 돎
      wish.x += watch.vel.x * near * 0.7;
      wish.z += watch.vel.z * near * 0.7;
      if (near > 0.05) orbitStep(tmp.x, tmp.z, near * Math.min(0.24, 0.07 * keep), dt);
      if (showMode) tourWatching(c, d, keep, dt);
      if (!watch.tour || watch.arrived) watch.left -= dt;
      watch.lost = !seek && d > c.data.see * 2 ? watch.lost + dt : 0;
      if (watch.left < 0 || watch.lost > 1.5) endWatch();
      return;
    }

    wpTimer -= dt;
    if (!waypoint || wpTimer < 0 || Math.hypot(waypoint.x - pos.x, waypoint.z - pos.z) < 4.5) pickWaypoint();
    tmp.copy(waypoint).sub(pos);
    const goalYaw = Math.atan2(-tmp.x, -tmp.z);
    travelV = easeTurn(travelV, wrapAngle(goalYaw - travelYaw), 0.26, 0.16, 0.7, dt);
    travelYaw = wrapAngle(travelYaw + travelV * dt);
    cardShift = THREE.MathUtils.damp(cardShift, 0, 0.8, dt);
    peek = THREE.MathUtils.damp(peek, 0, 0.5, dt);
    // 바닥이 앞에서 솟아 있으면 미리 떠오름
    const ahead = floorY(pos.x - Math.sin(travelYaw) * 4, pos.z - Math.cos(travelYaw) * 4) + 1.5;
    const vy = THREE.MathUtils.clamp((Math.max(waypoint.y, ahead) - pos.y) * 0.4, -0.5, 0.7);
    wish.set(-Math.sin(travelYaw) * AUTO_SPEED, vy, -Math.cos(travelYaw) * AUTO_SPEED);
    // 헤엄치는 쪽을 기본으로 보며 좌우·위아래를 천천히 둘러봄
    const glance = Math.sin(time * 0.15) * 0.36 + Math.sin(time * 0.061 + 1.3) * 0.26;
    const lookUp = Math.sin(time * 0.11) * 0.13 + THREE.MathUtils.smoothstep(Math.sin(time * 0.045), 0.7, 1) * 0.42;
    if (!pointer) steer(travelYaw + glance, -0.1 + lookUp + vy * 0.15, TURN_TOUR, dt);
  }

  function findFriend() {
    const c = nearestUnfound();
    if (!c) {
      showInfo('🎉 모두 만났어요!', `${site.shortName}의 친구를 모두 찾았어요! 🗺️ 다른 바다·강 보기로 다른 곳에도 가 봐요.`);
      return;
    }
    const goal = aimAt(c.model.group.position);
    turnGoal = { yaw: goal.yaw, pitch: goal.pitch, left: 1.6 };
    const hint = c.place.y !== undefined && c.place.y > -1 ? ' 위쪽 수면을 봐요!' : '';
    showInfo('🧭 저쪽에 친구가 있어요', `앞쪽 약 ${Math.max(1, Math.round(goal.dist))}m에 아직 못 만난 친구가 있어요. 천천히 다가가 봐요!${hint}`);
  }

  // 바다마다 특별한 순간 버튼 (용암 분출처럼 저절로 안 일어나는 것도 여기서 봄)
  function renderEventButtons() {
    el.actions.querySelectorAll('.ocean-event-btn').forEach((b) => b.remove());
    for (const kind of SITE_EVENTS[site.id] || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'globe-city-btn ocean-event-btn';
      b.textContent = EVENT_INFO[kind].button;
      b.addEventListener('click', () => {
        b.blur();
        if (!active || !stage) return;
        const cur = stage.current;
        if (cur) {
          const info = EVENT_INFO[cur.kind];
          if (cur.kind === kind) showInfo(info.title, eventDesc(info));
          else showInfo(`${info.emoji} 지금은 다른 장면을 보는 중이에요`, '이 장면이 끝나면 다시 눌러 봐요.');
          lookAtEvent(cur, 2);
        } else startEvent(kind);
      });
      el.actions.append(b);
    }
  }
  el.auto.addEventListener('click', () => {
    el.auto.blur();
    if (active) setAutoSwim(!autoSwim);
  });
  // 🗺️ 다른 바다 보기: 바닷속에서 바로 다른 바다로 이동
  function setSitePicker(open) {
    el.sites.hidden = !open;
    el.sitesBtn.classList.toggle('active', open);
    el.sitesBtn.setAttribute('aria-expanded', String(open));
    if (!open) return;
    el.sites.replaceChildren(
      ...DIVE_SITES.filter((s) => s.id !== site.id).map((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'globe-city-btn';
        const total = s.creatures.length;
        const met = s.creatures.filter((c) => found.has(c.id)).length;
        b.textContent = `${s.emoji} ${s.shortName} (${met}/${total})`;
        b.title = s.name;
        b.addEventListener('click', () => {
          b.blur();
          const wasAuto = autoSwim;
          setSitePicker(false);
          if (enter(s.id)) {
            if (wasAuto) setAutoSwim(true);
            notifyChange();
          }
        });
        return b;
      }),
      ...(onGlobePick ? [globePickBtn()] : [])
    );
  }
  // 🌍 지구본으로 나가서 핀을 눌러 다른 바다 고르기
  function globePickBtn() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'globe-city-btn ocean-globe-pick';
    b.textContent = '🌍 지구본에서 고르기';
    b.addEventListener('click', () => {
      b.blur();
      setSitePicker(false);
      onGlobePick();
    });
    return b;
  }
  el.sitesBtn.addEventListener('click', () => {
    el.sitesBtn.blur();
    if (active) setSitePicker(el.sites.hidden);
  });
  el.find.addEventListener('click', () => {
    el.find.blur();
    if (active) findFriend();
  });

  // ---------- 📺 순회 모드: 메뉴 없이 자동헤엄으로 바다를 차례로 돌며 구경 (카페·교실 화면용) ----------
  //   그 바다 도감의 친구를 하나씩 모두 찾아가 만나면 다음 바다로 (저장된 도감과는 따로, 들어갈 때마다 처음부터)
  const TOUR_LOOK = 15; // 한 친구를 가까이서 보는 시간(초)
  const TOUR_REST = 6; // 친구 하나를 보고 나서 둘러보며 쉬엄쉬엄 헤엄치는 시간(초)
  const TOUR_STAY = 180; // 한 바다에 머무는 최소 시간(초). 친구를 일찍 다 만나도 이때까지는 더 구경
  const TOUR_TRIP = 45; // 찾아가다 포기하는 시간(초). 두 번 못 만나면 건너뜀
  const tourMet = new Set();
  const tourMiss = new Map();
  let tourDone = false;
  let tourAge = 0;
  let showMode = false;
  let showTimer = 0;
  let switching = false;
  let switchT = 0;
  let titleT = 0;
  let wakeLock = null;
  const pickShowWeather = () => {
    const r = Math.random();
    return r < 0.6 ? 'clear' : r < 0.85 ? 'sunset' : 'rain';
  };
  function resetTour() {
    tourMet.clear();
    tourMiss.clear();
    tourDone = false;
    tourAge = 0;
    showTimer = 0;
    renderTour();
  }
  // 화면 아래 한 줄 도감: 이번에 만난 친구에 불이 켜짐
  function renderTour(fresh) {
    const count = document.createElement('b');
    count.textContent = `${tourMet.size}/${site.creatures.length}`;
    el.tour.replaceChildren(
      ...site.creatures.map(({ id }) => {
        const s = document.createElement('span');
        s.textContent = SEA_CREATURES[id].emoji;
        if (tourMet.has(id)) s.className = id === fresh ? 'met fresh' : 'met';
        return s;
      }),
      count
    );
  }
  // 아직 못 만난 친구 가운데 가장 가까운 친구. 다 만났으면 다음 바다로 갈 준비
  function nextTourTarget(peekOnly) {
    if (tourDone || switching) return null;
    let best = null;
    let bestD = Infinity;
    for (const c of creatures) {
      const miss = tourMiss.get(c.id) || 0;
      if (tourMet.has(c.id) || miss > 1) continue;
      const d = c.model.group.position.distanceTo(pos) + miss * 1000; // 한 번 놓친 친구는 맨 나중에 다시
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (!best && creatures.length && !peekOnly) {
      if (tourAge < TOUR_STAY) return spotCreature(); // 다 만났어도 머무는 시간까지는 아는 친구를 다시 구경
      tourDone = true;
      showTimer = 10;
      const next = nextSite();
      const all = tourMet.size === site.creatures.length;
      showInfo(all ? `🎉 ${site.shortName} 친구를 모두 만났어요!` : `👋 ${site.shortName} 친구 ${tourMet.size}마리를 만났어요!`, `다음은 ${next.emoji} ${next.shortName}(으)로 가요.`);
      showCaption(`${el.infoTitle.textContent} 다음은 ${next.emoji} ${next.shortName}`, 7);
    }
    return best;
  }
  function startTourWatch(c) {
    closeWatchedCard();
    autoMode = 'watch';
    watch = { c, left: TOUR_LOOK, lost: 0, pinned: false, tour: true, arrived: false, trip: TOUR_TRIP };
    markTracking();
  }
  // 순회 중 바라보는 친구가 가까워지면 만난 것으로 침
  function tourWatching(c, d, keep, dt) {
    const near = d < Math.min(keep + 1.5, keep * 1.6) && titleT <= 0; // 바다 이름이 떠 있는 동안은 카드를 겹쳐 띄우지 않음
    if (near && !tourMet.has(c.id)) {
      tourMet.add(c.id);
      renderTour(c.id);
    }
    if (!watch.tour || watch.arrived) return;
    if (near) {
      watch.arrived = true;
      if (found.has(c.id)) showCreature(c.id);
      return;
    }
    watch.trip -= dt;
    if (watch.trip < 0) {
      tourMiss.set(c.id, (tourMiss.get(c.id) || 0) + 1);
      watch.left = -1;
    }
  }
  // 다음 바다는 무작위: 한 바퀴 안에서는 같은 곳이 다시 안 나오게 섞은 주머니에서 꺼냄
  const tourSites = DIVE_SITES.filter((s) => isOpenPlace('sea', s.id)); // 잠금이 켜지면 무료로 연 바다만
  let siteBag = [];
  let plannedNext = null;
  const nextSite = () => {
    if (plannedNext && plannedNext !== site) return plannedNext;
    if (!siteBag.length) siteBag = tourSites.filter((s) => s !== site).sort(() => Math.random() - 0.5);
    siteBag = siteBag.filter((s) => s !== site);
    plannedNext = siteBag.shift() || tourSites[(tourSites.indexOf(site) + 1) % tourSites.length];
    return plannedNext;
  };
  function showSiteTitle() {
    el.showTitle.innerHTML = `<strong>${site.emoji} ${esc(site.name)}</strong><span>${esc(site.shortName)} · ${WEATHER[weather].icon} ${WEATHER[weather].label}</span>`;
    fitOneLine(el.showTitle.querySelector('strong'));
    el.showTitle.append(buildLocator(site)); // 어느 나라 어디쯤인지 작은 지도
    el.showTitle.classList.add('show');
    titleT = 8;
  }
  function setShowMode(on) {
    if (showMode === on || (on && !active)) return;
    showMode = on;
    document.body.classList.toggle('ocean-show', on);
    el.tvBtn.classList.toggle('active', on);
    el.tvBtn.textContent = on ? '📺 여행 끝내기' : '📺 바다 여행 모드';
    if (on) {
      resetTour();
      preloadLocator();
      setSitePicker(false);
      setAutoSwim(true); // 보던 친구가 있어도 순회를 새로 시작
      setUiHidden(true, true);
      showSiteTitle();
      eventTimer = Math.min(eventTimer, 30);
      navigator.wakeLock
        ?.request('screen')
        .then((l) => (wakeLock = l))
        .catch(() => {});
    } else {
      document.body.classList.remove('ocean-cursor');
      wakeLock?.release().catch(() => {});
      wakeLock = null;
      switching = false;
      el.fade.classList.remove('on');
      el.showTitle.classList.remove('show');
    }
    notifyChange();
  }
  el.tvBtn.addEventListener('click', () => {
    el.tvBtn.blur();
    if (!active) return;
    setShowMode(!showMode);
  });
  // 한 프레임: 시간이 되면 화면을 어둡게 했다가 다음 바다로
  function updateShow(dt) {
    if (titleT > 0) {
      titleT -= dt;
      if (titleT <= 0) el.showTitle.classList.remove('show');
    }
    if (!showMode) return false;
    tourAge += dt;
    if (switching) {
      switchT -= dt;
      if (switchT > 0) return false;
      const next = nextSite();
      weather = pickShowWeather();
      enter(next.id);
      setAutoSwim(true);
      setUiHidden(true, true);
      eventTimer = 30;
      switching = false;
      resetTour();
      el.fade.classList.remove('on');
      showSiteTitle();
      notifyChange();
      return true;
    }
    if (tourDone) showTimer -= dt;
    if (tourDone && showTimer < 0 && !stage?.current) {
      switching = true;
      switchT = 2;
      el.fade.classList.add('on');
    }
    return false;
  }

  // ---------- 들어가기 / 나가기 ----------
  function enter(siteId) {
    // 'random': 아무 바다나 (📺 순회 모드를 처음 켤 때 늘 같은 바다부터 나오지 않게)
    const next = siteId === 'random' ? tourSites[Math.floor(Math.random() * tourSites.length)] : DIVE_SITES.find((s) => s.id === siteId);
    if (!next) return false;
    if (active) exit();
    site = next;
    plannedNext = null;
    if (LITE) warmText(['🌊🍽️⏳📏💡🧍⚠️✨✕', ...(site.creatures || []).map((c) => {
      const id = c.id || c;
      return [SEA_CREATURES[id]?.emoji, SEA_CREATURES[id]?.name, SEA_CREATURES[id]?.desc, ...Object.values(SEA_FACTS[id] || {})].join(' ');
    })]);
    if (remote.on) armBackGuard();
    active = true;
    time = 0;
    diveTime = 0;
    breath = 2.5;
    pos.copy(START);
    vel.set(0, 0, 0);
    yaw = site.terrain === 'jeju' ? -0.55 : site.terrain === 'wall' || site.terrain === 'dokdo' ? 0.4 : 0;
    pitch = -0.22;
    kick = 0;
    snapEye();
    follow = 0;
    fovV = 0;
    turnGoal = null;
    hudTimer = 0;
    releaseInput();
    saved = {
      ambientColor: ambientLight.color.getHex(),
      ambientIntensity: ambientLight.intensity,
      fog: scene.fog,
      rotationOrder: camera.rotation.order,
      controlsEnabled: controls.enabled,
      fov: camera.fov,
      far: camera.far
    };
    controls.enabled = false;
    camera.rotation.order = 'YXZ';
    camera.fov = FOV;
    camera.far = 600;
    camera.updateProjectionMatrix();
    scene.fog = new THREE.FogExp2(site.water.mid, site.water.fog);
    buildScene();
    const extra = loadSiteModels(site.creatures.map((c) => c.id));
    loadSiteModels(eventCreatures(site.id)); // 사건에만 나오는 손님(독도 돌고래, 제주 해녀 등)도 제 모델로
    if (extra) {
      // GLB 가 아직이면 이 바다에 사는 생물만 받는 대로 다시 만듦
      const entered = site;
      extra.then(() => {
        if (!active || site !== entered) return;
        for (const c of creatures) {
          root.remove(c.model.group);
          if (c.shapes) dropShapes(c.shapes);
          disposeObject(c.model.group);
        }
        const kept = watch?.pinned ? watch.c.id : '';
        if (watch) endWatch();
        buildCreatures();
        pendingFollow = pendingFollow || kept;
        if (pendingFollow && autoSwim) followPending();
        pendingFollow = '';
      });
    }
    setAutoSwim(false);
    setSitePicker(false);
    watchedAt.clear();
    el.title.textContent = `${site.emoji} ${site.name}`;
    hud.classList.remove('hidden');
    document.body.classList.add('ocean-diving');
    renderBook();
    showInfo(`${site.emoji} ${site.shortName}에 풍덩!`, site.intro);
    audio.start(site.id);
    eventIdx = 0;
    eventTimer = SITE_EVENTS[site.id] ? 40 : Infinity;
    surfacedOnce = false;
    stationSeen = false;
    setWeather(weather, true);
    renderEventButtons();
    dex.enterSite(site.id);
    updateCamera(0);
    updateEnvironment();
    return true;
  }

  function exit() {
    dex.close(true);
    if (!active) return;
    if (!switching) setShowMode(false);
    active = false;
    setUiHidden(false);
    hideFactCard();
    releaseInput();
    dropSplat();
    scene.remove(root);
    for (const c of creatures) if (c.shapes) dropShapes(c.shapes);
    disposeObject(root);
    root = null;
    parts = null;
    bubbles = null;
    pellets = null;
    stage?.dispose();
    stage = null;
    guests = [];
    creatures = [];
    ambientLight.color.setHex(saved.ambientColor);
    ambientLight.intensity = saved.ambientIntensity;
    scene.fog = saved.fog;
    camera.rotation.order = saved.rotationOrder;
    camera.fov = saved.fov;
    camera.far = saved.far;
    camera.updateProjectionMatrix();
    controls.enabled = saved.controlsEnabled;
    hud.classList.add('hidden');
    document.body.classList.remove('ocean-diving');
    audio.stop();
  }

  function releaseInput() {
    keysHeld.clear();
    for (const k of Object.keys(touch)) touch[k] = false;
    pointer = null;
  }

  // ---------- 매 프레임 ----------
  function setWeather(id, instant = false) {
    if (!WEATHER[id]) return;
    weather = id;
    const w = WEATHER[id];
    wxGoal.tint.setRGB(...w.tint);
    wxGoal.sunCol.set(w.sunCol);
    wxGoal.skyTop.set(w.skyTop);
    wxGoal.skyHor.set(w.skyHor);
    if (instant) blendWeather(1);
    renderWeatherBtn();
  }
  function blendWeather(k) {
    const w = WEATHER[weather];
    wx.tint.lerp(wxGoal.tint, k);
    wx.sunCol.lerp(wxGoal.sunCol, k);
    wx.skyTop.lerp(wxGoal.skyTop, k);
    wx.skyHor.lerp(wxGoal.skyHor, k);
    for (const key of ['dark', 'sun', 'rays', 'rain', 'cloud', 'sunUp']) wx[key] += (w[key] - wx[key]) * k;
  }
  function renderWeatherBtn() {
    if (!el.weatherBtn) return;
    const w = WEATHER[weather];
    el.weatherBtn.textContent = w.icon;
    el.weatherBtn.title = `시간대·날씨: ${w.label} (눌러서 바꾸기)`;
    el.weatherBtn.setAttribute('aria-label', el.weatherBtn.title);
  }
  el.weatherBtn?.addEventListener('click', () => {
    el.weatherBtn.blur();
    if (!active) return;
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(weather) + 1) % WEATHER_ORDER.length];
    setWeather(next);
    const tips = {
      clear: '햇살이 쨍쨍해서 물이 맑고 밝아요.',
      sunset: '해가 낮아져서 물빛이 주황빛으로 물들어요. 많은 물고기가 이때 바빠져요.',
      rain: '빗방울이 수면을 두드려요. 위를 올려다보면 동그란 물결이 퍼지고, 쏴아 하는 소리가 들려요.'
    };
    showInfo(`${WEATHER[next].icon} ${WEATHER[next].label}`, tips[next]);
    notifyChange();
  });

  // 물빛·빛 세기는 아주 천천히 바뀜. 가벼운 모드에선 네 프레임에 한 번만 (바뀔 때마다 모든 재질에 새 값을 보내느라 무거움)
  let envTurn = 0;
  let envDt = 0;
  let envAbove = null;
  let envLight = 1;
  function updateEnvironment(dt = 0) {
    const above = camera.position.y > 0;
    envDt += dt;
    if (!LITE || !dt || above !== envAbove || ++envTurn % 4 === 0) {
      tintEnvironment(envDt, above);
      envDt = 0;
      envAbove = above;
    }
    moveEnvironment();
  }
  function tintEnvironment(dt, above) {
    blendWeather(1 - Math.exp(-dt / 1.6));
    const depth = Math.max(0, -camera.position.y);
    const deep = depth / (depth + 22);
    const shade = wx.dark;
    colTop.copy(waterTop).lerp(waterMid, deep * 0.35).multiply(wx.tint).multiplyScalar(shade);
    colMid.copy(waterMid).lerp(waterLow, deep * 0.45).multiply(wx.tint).multiplyScalar(shade);
    colLow.copy(waterLow).multiplyScalar(1 - deep * 0.35).multiply(wx.tint).multiplyScalar(shade);
    parts.surfaceMat.uniforms.uDeep.value.copy(waterMid).lerp(waterLow, 0.5).multiply(wx.tint).multiplyScalar(shade * 0.8);
    const light = (envLight = Math.exp(-depth / 24));
    if (above) {
      // 물 밖: 하늘색 배경과 옅은 안개
      colTop.copy(wx.skyTop);
      colMid.copy(wx.skyHor);
      scene.fog.color.copy(wx.skyHor);
      scene.fog.density = 0.003 + wx.rain * 0.012;
      ambientLight.color.copy(wx.skyHor);
      ambientLight.intensity = 0.5;
      parts.sun.intensity = 2.6 * wx.sun;
    } else {
      scene.fog.color.copy(colMid);
      scene.fog.density = site.water.fog * (1 + deep * 0.25) * (1 + wx.rain * 0.3);
      ambientLight.color.copy(colMid);
      ambientLight.intensity = 0.35;
      parts.sun.intensity = 2.1 * light * wx.sun;
    }
    parts.sun.color.copy(wx.sunCol);
    parts.hemi.intensity = (0.5 + 0.45 * light) * (0.55 + 0.45 * shade);
    parts.sky.material.uniforms.uAbove.value = above ? 1 : 0;
    // 물 밖에서 보는 해의 높이 (노을이면 수평선 가까이)
    const sunHoriz = Math.hypot(SUN_DIR.x, SUN_DIR.z);
    parts.sky.material.uniforms.uSun.value.set((SUN_DIR.x / sunHoriz) * Math.sqrt(1 - wx.sunUp ** 2), wx.sunUp, (SUN_DIR.z / sunHoriz) * Math.sqrt(1 - wx.sunUp ** 2));
    parts.surfaceMat.uniforms.uSunDir.value.copy(parts.sky.material.uniforms.uSun.value);
    parts.sky.material.uniforms.uCloud.value = wx.cloud;
    parts.motes.visible = !above && !LITE; // TV: 화면을 겹겹이 덮는 빛줄기·먼지는 안 그림
    parts.rays.visible = !above && !LITE;
    const su = parts.surfaceMat.uniforms;
    su.uSunK.value = wx.sun;
    su.uRain.value = wx.rain;
    parts.rain.visible = above && wx.rain > 0.02;
    shared.uCaustic.value = 0.9 * (0.3 + 0.7 * wx.sun);
    // 바닷물은 붉은빛을, 흙·낙엽이 녹은 강물은 푸른빛을 먼저 삼킴. 물 밖에서는 끔
    shared.water.uWDense.value = above ? 0 : scene.fog.density;
    if (site.river) shared.water.uWEat.value.set(0.003, 0.004, 0.012);
    else shared.water.uWEat.value.set(0.013, 0.002, 0.0);
  }
  function moveEnvironment() {
    parts.sky.material.uniforms.uTime.value = time;
    if (parts.rain.visible) {
      parts.rain.material.uniforms.uCam.value.copy(camera.position);
      parts.rain.material.uniforms.uTime.value = time;
      parts.rain.material.uniforms.uK.value = wx.rain;
    }
    shared.uTime.value = time;
    if (LITE && envTurn % 3 === 0) updateLiteCaustic(time);
    parts.sky.position.copy(camera.position);
    parts.surface.position.set(camera.position.x, 0, camera.position.z);
    parts.surfaceMat.uniforms.uCam.value.copy(camera.position);
    parts.surfaceMat.uniforms.uTime.value = time;
    parts.surfaceMat.uniforms.uFog.value = scene.fog.density;
    parts.rayMat.uniforms.uTime.value = time;
    parts.rayMat.uniforms.uCam.value.copy(camera.position);
    parts.rayMat.uniforms.uStrength.value = (0.6 + 0.4 * envLight) * wx.rays;

    const px = canvas.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const mu = parts.motes.material.uniforms;
    mu.uCam.value.copy(camera.position);
    mu.uTime.value = time;
    mu.uPx.value = px;
    bubbles.pts.material.uniforms.uPx.value = px;
    pellets.pts.material.uniforms.uPx.value = px;
    pxNow = px;
    const th = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    viewCos = 1 / Math.sqrt(1 + th * th * (1 + camera.aspect * camera.aspect)) - 0.04; // 화면 모서리까지의 각도
  }

  // 화면 흔들림: 큰 화면에서 멀미가 나지 않게 아주 살짝만. 📺 순회 모드(TV·녹화)에서는 서서히 꺼짐
  let calm = 0;
  function updateCamera(speedK) {
    lookDir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    calm += ((showMode ? 1 : 0) - calm) * 0.03;
    const sway = 1 - calm;
    // 오리발 차기에 맞춰 살짝 출렁이고, 물결에 몸이 조금씩 흔들림
    const bob = Math.sin(kick) * 0.012 * speedK * sway;
    const surge = Math.sin(time * 0.31) * 0.025 * sway;
    camera.position.copy(eye).addScaledVector(right, surge);
    camera.position.y += bob + Math.sin(time * 0.5) * 0.015 * sway;
    // 수면 가까이에서는 파도에 몸이 오르내림
    camera.position.y += Math.sin(time * 1.15) * 0.08 * THREE.MathUtils.smoothstep(eye.y, -0.9, -0.2);
    camera.rotation.set(
      pitch + Math.sin(kick * 2) * 0.002 * speedK * sway,
      yaw + Math.sin(time * 0.23) * 0.004 * sway,
      (Math.sin(kick) * 0.006 * speedK + Math.sin(time * 0.37) * 0.006) * sway
    );
    camera.updateMatrixWorld();
  }

  // 동물이 뿜는 거품: 코끝에서 나와 떠오름
  function blowBubble(c) {
    const b = bubbles.pool.find((o) => !o.on);
    if (!b) return;
    const g = c.model.group;
    const nose = c.long * 0.75;
    b.on = true;
    b.p.set(g.position.x - Math.sin(g.rotation.y) * nose + (Math.random() - 0.5) * 0.1, g.position.y + 0.08, g.position.z - Math.cos(g.rotation.y) * nose + (Math.random() - 0.5) * 0.1);
    b.v = 0.2 + Math.random() * 0.3;
    b.s = 0.014 + Math.random() * 0.03;
    b.ph = Math.random() * 6.28;
    b.side = 0;
  }

  function updateBubbles(dt) {
    const { pool, pts } = bubbles;
    const before = breath;
    breath -= dt;
    // 숨소리: 내쉴 때 보글보글(거품과 같은 때), 다음 날숨 전에 쉬익 들이쉼
    if (pos.y < -1) {
      if (before >= 0 && breath < 0) audio.exhale();
      if (before >= -3 && breath < -3) audio.inhale();
    }
    const exhaling = breath < 0 && breath > -0.75 && pos.y < -1;
    if (breath < -4.2) breath = 0.4 + Math.random() * 0.4;
    if (exhaling) {
      let emit = Math.random() < dt * 30 ? 1 : 0;
      for (const b of pool) {
        if (!emit) break;
        if (b.on) continue;
        emit--;
        b.on = true;
        const side = Math.random() < 0.5 ? -1 : 1;
        // 레귤레이터 배출구(입 양옆 아래)
        b.p.copy(pos).addScaledVector(lookDir, 0.12).addScaledVector(right, side * (0.12 + Math.random() * 0.08));
        b.p.y -= 0.22;
        b.v = 0.3 + Math.random() * 0.3;
        b.s = 0.012 + Math.random() * 0.03;
        b.ph = Math.random() * 6.28;
        b.side = side;
      }
    }
    const posAttr = pts.geometry.attributes.position;
    const sizeAttr = pts.geometry.attributes.aSize;
    pool.forEach((b, i) => {
      if (b.on) {
        b.v = Math.min(1.1, b.v + dt * 0.9);
        b.p.y += b.v * dt;
        b.p.x += Math.sin(time * 6 + b.ph) * 0.12 * dt + right.x * b.side * 0.08 * dt;
        b.p.z += Math.cos(time * 5 + b.ph) * 0.12 * dt + right.z * b.side * 0.08 * dt;
        b.s = Math.min(0.08, b.s + dt * 0.004);
        if (b.p.y > -0.03) b.on = false;
      }
      posAttr.setXYZ(i, b.p.x, b.p.y, b.p.z);
      sizeAttr.setX(i, b.on ? b.s : 0);
    });
    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
  }

  // 🍞 먹이 주기: 다이버 앞에 한 줌 뿌리면 천천히 가라앉고, 근처 물고기가 몰려와 쪼아 먹음
  function feedFish() {
    if (!active || !pellets || camera.position.y > 0) return;
    const center = new THREE.Vector3(lookDir.x, 0, lookDir.z).normalize().multiplyScalar(2.4).add(pos);
    center.y = THREE.MathUtils.clamp(pos.y + lookDir.y * 2.4 + 0.1, floorY(center.x, center.z) + 0.8, SURFACE_Y - 0.3);
    let n = 18;
    for (const f of pellets.pool) {
      if (!n) break;
      if (f.on) continue;
      n--;
      f.on = true;
      f.by = null;
      f.eaten = false;
      f.p.set(center.x + (Math.random() - 0.5) * 1.1, center.y + Math.random() * 0.35, center.z + (Math.random() - 0.5) * 1.1);
      f.v = 0.07 + Math.random() * 0.07;
      f.life = 30;
      f.ph = Math.random() * 6.28;
    }
    audio.burst?.(0);
    const fedN = behavior.startFeed(pellets.pool, center);
    if (!fedN) showCaption('🍞 먹이를 뿌렸어요! 물고기가 많은 곳에서 다시 해 봐요', 4);
  }
  el.feed?.addEventListener('click', () => {
    el.feed.blur();
    feedFish();
  });

  function updatePellets(dt) {
    const { pool, pts } = pellets;
    const posAttr = pts.geometry.attributes.position;
    const sizeAttr = pts.geometry.attributes.aSize;
    pool.forEach((f, i) => {
      if (f.eaten) {
        // 냠! 먹은 자리에서 작은 거품 두세 개
        f.eaten = false;
        for (let k = 0, b; k < 3 && (b = bubbles.pool.find((o) => !o.on)); k++) {
          b.on = true;
          b.p.copy(f.p).add(new THREE.Vector3((Math.random() - 0.5) * 0.08, 0.05, (Math.random() - 0.5) * 0.08));
          b.v = 0.3 + Math.random() * 0.3;
          b.s = 0.01 + Math.random() * 0.015;
          b.ph = Math.random() * 6.28;
          b.side = 0;
        }
      }
      if (f.on) {
        const ground = floorY(f.p.x, f.p.z) + 0.04;
        if (f.p.y > ground) {
          f.p.y = Math.max(ground, f.p.y - f.v * dt);
          f.p.x += Math.sin(time * 1.7 + f.ph) * 0.04 * dt;
          f.p.z += Math.cos(time * 1.3 + f.ph) * 0.04 * dt;
        }
        f.life -= dt;
        if (f.life < 0) f.on = false;
      }
      posAttr.setXYZ(i, f.p.x, f.p.y, f.p.z);
      sizeAttr.setX(i, f.on ? 0.035 : 0);
    });
    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
  }

  // 몸 아래 바닥 중 가장 높은 곳 (가운데 + 몸 둘레 6곳)
  function groundUnder(x, z, R) {
    let g = solidY(x, z);
    if (R > 0.12) {
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        g = Math.max(g, solidY(x + Math.cos(a) * R, z + Math.sin(a) * R));
      }
    }
    return g;
  }

  // 가는 길을 바위·빙산이 막으면 미리 그 옆으로 방향을 틂 (부딪히고 나서 꺾지 않게)
  function steerClear(x, z, goal, dist, pad, y, heading) {
    let near = Infinity;
    let out = goal;
    for (const o of obstacles) {
      if (y < o.y0) continue;
      const dx = o.x - x;
      const dz = o.z - z;
      const d = Math.hypot(dx, dz);
      const R = o.r + pad;
      if (d - R > 7 || d - R > dist || d - R > near) continue;
      const to = Math.atan2(-dx, -dz);
      const half = d > R ? Math.asin(R / d) : Math.PI / 2 + 0.25;
      if (Math.abs(wrapAngle(goal - to)) > half) continue;
      near = d - R;
      out = to + (wrapAngle(heading - to) < 0 ? -1 : 1) * (half + 0.05); // 지금 향한 쪽에서 가까운 옆으로
    }
    return out;
  }

  // 방향을 틂: 서서히 돌기 시작해서 서서히 멈추고, 몸이 클수록 천천히 돎. 돌아본 정도(남은 각도)를 돌려줌
  function turnToward(c, goal, max, dt) {
    const left = wrapAngle(goal - c.heading);
    c.turnV = THREE.MathUtils.damp(c.turnV, THREE.MathUtils.clamp(left * 1.2, -max, max), 4, dt);
    c.heading += c.turnV * dt;
    return left;
  }

  const padOf = (c) => Math.min(c.foot, 2.5) * 0.8 + 0.3;
  const levelOf = (c) => Math.max(c.y ?? c.place.y ?? -3, -1.5);

  // 정해진 길(원·8자·타원) 위의 한 점
  function pathPoint(c, angle, out) {
    const r = c.place.r;
    let lx = Math.cos(angle) * r;
    let lz = Math.sin(angle) * r;
    if (c.mode === 'patrol') {
      lx = r * Math.sin(angle);
      lz = r * 1.4 * Math.sin(angle) * Math.cos(angle);
    } else if (c.mode === 'cruise') lz *= 0.6;
    else {
      // circle · breathe: 둥글게 돌되 반지름이 천천히 커졌다 작아졌다
      const k = 1 + 0.15 * Math.sin(time * 0.13 + c.seed);
      return out.set(c.center.x + lx * k, 0, c.center.z + lz * k);
    }
    const ca = Math.cos(c.seed);
    const sa = Math.sin(c.seed);
    return out.set(c.center.x + lx * ca - lz * sa, 0, c.center.z + lx * sa + lz * ca);
  }

  // 길 위를 앞서가는 점을 따라 헤엄침. 길에서 벗어나 있어도 제자리로 휙 돌지 않고 크게 돌아 돌아감
  function followPath(c, pace, dt) {
    const pl = c.place;
    if (c.y === null) {
      pathPoint(c, c.angle, tmp);
      c.px = tmp.x;
      c.pz = tmp.z;
      pathPoint(c, c.angle + c.dir * 0.05, tmp);
      c.heading = Math.atan2(-(tmp.x - c.px), -(tmp.z - c.pz));
      c.spd = pl.speed;
    }
    const lead = Math.min((1.3 * pl.speed) / c.turnMax + 0.5, pl.r * 0.8);
    pathPoint(c, c.angle, tmp);
    let d = Math.hypot(tmp.x - c.px, tmp.z - c.pz);
    c.angle += ((c.dir * pl.speed * pace * dt) / (pl.r * (c.mode === 'patrol' ? 1.25 : 1))) * THREE.MathUtils.clamp((lead * 1.6 - d) / (lead * 0.6), 0.1, 1.6);
    pathPoint(c, c.angle, tmp);
    d = Math.hypot(tmp.x - c.px, tmp.z - c.pz);
    const goal = steerClear(c.px, c.pz, Math.atan2(-(tmp.x - c.px), -(tmp.z - c.pz)), d, padOf(c), levelOf(c), c.heading);
    const left = turnToward(c, goal, c.turnMax, dt);
    const want = pl.speed * pace * THREE.MathUtils.clamp(d / lead, 0.6, 1.5) * (0.55 + 0.45 * Math.max(0, Math.cos(left)));
    c.spd = THREE.MathUtils.damp(c.spd, want, 1.8, dt);
    c.px -= Math.sin(c.heading) * c.spd * dt;
    c.pz -= Math.cos(c.heading) * c.spd * dt;
    return dt > 0 ? c.turnV : 0;
  }

  // 목표 지점을 골라 방향을 천천히 틀며 헤엄 (wander·dart·bottom·drift·crawl)
  function steerAgent(c, dt, radius, speed) {
    const [rate, speedK] = AGENT[c.mode];
    const turnRate = Math.min(rate, c.turnMax);
    c.tgtTimer -= dt;
    const near = c.tgt && Math.hypot(c.tgt.x - c.px, c.tgt.z - c.pz) < Math.max(0.25, radius * 0.12, (c.spd / turnRate) * 0.8);
    if (!c.tgt || c.tgtTimer < 0 || near) {
      // 되도록 앞쪽에서 고름: 등 뒤로 휙 돌아서지 않게
      let best = Infinity;
      for (let k = 0; k < 7; k++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * radius;
        const tx = c.center.x + Math.cos(a) * d;
        const tz = c.center.z + Math.sin(a) * d;
        const off = Math.abs(wrapAngle(Math.atan2(-(tx - c.px), -(tz - c.pz)) - c.heading)) + (Math.hypot(tx - c.px, tz - c.pz) < radius * 0.35 ? 1 : 0);
        if (off < best) {
          best = off;
          c.tgt = { x: tx, z: tz };
        }
        if (off < 1.2) break;
      }
      c.rise = (Math.random() - 0.4) * Math.min(1.4, (c.place.h || 0) * 0.9); // 갈 곳마다 높이도 다르게
      c.tgtTimer = 5 + Math.random() * 8;
      const pauseChance = c.mode === 'crawl' ? 0.5 : c.mode === 'wander' ? 0.3 : c.mode === 'bottom' ? 0.25 : 0;
      if (Math.random() < pauseChance) c.pause = 1.5 + Math.random() * 3.5; // 멈춰서 둘러보기
    }
    const dist = Math.hypot(c.tgt.x - c.px, c.tgt.z - c.pz);
    const goal = steerClear(c.px, c.pz, Math.atan2(-(c.tgt.x - c.px), -(c.tgt.z - c.pz)), dist, padOf(c), levelOf(c), c.heading);
    const left = turnToward(c, goal, turnRate, dt);
    const away = Math.hypot(c.px - c.center.x, c.pz - c.center.z);
    let want = speed * speedK * (away > radius * 1.6 ? 2 : 1); // 먹이를 먹으러 멀리 왔으면 조금 서둘러 돌아감
    if (c.pause > 0) {
      c.pause -= dt;
      want = speed * 0.08;
    }
    if (c.mode === 'dart') {
      // 가만히 있다가 휙! 하고 짧게 튀어 나감
      c.burstTimer -= dt;
      if (c.burstTimer < 0 && Math.abs(left) < 0.5) {
        // 갈 쪽을 보고 있을 때만 튀어 나감
        c.burst = 0.6;
        c.burstTimer = 2.5 + Math.random() * 3.5;
      }
      if (c.burst > 0) {
        c.burst -= dt;
        want = speed * 2.4;
      }
    }
    c.spd = THREE.MathUtils.damp(c.spd, want, c.mode === 'dart' ? 6 : 1.8, dt);
    // 직선으로 너무 멀리 가지 않게: 집에서 멀어지면 집 쪽으로 돌림
    if (away > radius * 1.3) c.tgt = { x: c.center.x, z: c.center.z };
    c.px += -Math.sin(c.heading) * c.spd * dt;
    c.pz += -Math.cos(c.heading) * c.spd * dt;
    return dt > 0 ? c.turnV : 0;
  }

  // 🐟 살아있는 행동 (ocean-behavior.js). 자동 구경 중이면 재미있는 순간에 카메라를 그쪽으로 돌림
  const behavior = createBehavior({
    pos,
    floorY: (x, z) => floorY(x, z),
    steerClear,
    say: showInfo,
    spotlight(c, secs, told) {
      if (!autoSwim || stage?.current || watch?.pinned) return;
      if (watch?.c !== c) {
        const [title, text] = [el.infoTitle.textContent, el.infoText.textContent];
        startWatch(c);
        if (told) showInfo(title, text); // 방금 한 이야기를 '보는 중' 글로 덮지 않음
      }
      watch.left = Math.max(watch.left, secs);
    }
  });

  // 임무 한 프레임. 끝나면 그 자리에서 그대로 이어 헤엄쳐 평소 길로 돌아감
  function moveMission(c, dt) {
    const m = c.mission;
    if (!m || behavior.step(c, dt)) return m;
    c.mission = null;
    // 끝나는 그 한 프레임도 멈칫하지 않고 이어 감
    const v = m.speed * (m.brake ?? 1) * dt;
    m.heading += m.turn * dt;
    m.x -= Math.sin(m.heading) * v;
    m.z -= Math.cos(m.heading) * v;
    c.px = m.x;
    c.pz = m.z;
    c.heading = m.heading;
    c.turnV = m.turn;
    c.spd = m.speed * (m.brake ?? 1);
    c.tgt = null;
    if (!(c.mode in AGENT)) {
      // 평소 길에서 가장 가까운 곳으로
      let best = Infinity;
      const from = c.angle;
      for (let k = 0; k < 24; k++) {
        const a = from + (k * Math.PI) / 12;
        pathPoint(c, a, tmp);
        const d = Math.hypot(tmp.x - m.x, tmp.z - m.z);
        if (d < best) {
          best = d;
          c.angle = a;
        }
      }
    }
    return m;
  }

  // 가까운 동물이 해초를 밀치고 바닥에 그림자를 드리우게 셰이더에 알려 줌
  const nearBy = [];
  function updateNear() {
    nearBy.length = 0;
    for (const c of creatures) {
      c.dist = c.model.group.position.distanceTo(pos);
      if (c.mode !== 'still' && c.mode !== 'crawl' && c.dist < 45) nearBy.push(c);
    }
    nearBy.sort((a, b) => a.dist - b.dist);
    const push = shared.uPush.value;
    push[0].set(pos.x, pos.y - 0.3, pos.z, 1.1); // 다이버 자신
    let k = 1;
    let s = 0;
    // 다리로 선 친구의 발밑 그림자 (길이·너비를 음수로 넘기면 셰이더가 바닥에 딱 붙은 그림자로 그림)
    for (const c of creatures) {
      if (s > 0 || c.dist > 12 || c.mission || !(ON_SAND.has(c.id) || c.id === 'octopus')) continue;
      const g = c.model.group;
      shared.uShadeB.value[s].set(-Math.sin(g.rotation.y), -Math.cos(g.rotation.y), -c.long * 0.95, -c.wide * 0.95);
      shared.uShadeA.value[s++].set(g.position.x, g.position.y, g.position.z, 1.1);
    }
    for (const c of nearBy) {
      const g = c.model.group;
      if (k < OCEAN_NEAR && c.foot > 0.22 && !c.model.school) push[k++].set(g.position.x, g.position.y, g.position.z, Math.min(3.2, c.foot * 1.15 + 0.35));
      if (s < OCEAN_NEAR && c.foot > 0.5 && !c.model.school) {
        const up = g.position.y - floorY(g.position.x, g.position.z);
        shared.uShadeB.value[s].set(-Math.sin(g.rotation.y), -Math.cos(g.rotation.y), Math.max(0.2, c.long), Math.max(0.2, c.wide));
        shared.uShadeA.value[s++].set(g.position.x, g.position.y, g.position.z, 0.85 * wx.sun * (1 - THREE.MathUtils.smoothstep(up, 6, 22) * 0.6));
      }
    }
    for (; k < OCEAN_NEAR; k++) push[k].w = 0;
    for (; s < OCEAN_NEAR; s++) shared.uShadeA.value[s].w = 0;
  }

  // 꼬리·날개 젓는 박자와 세기, 몸 휨을 실제 빠르기와 도는 정도에 맞춤
  function swimMotion(c, v, yawRate, dt) {
    if (dt <= 0) return;
    const m = c.model.motion;
    const cruise = Math.max(0.12, c.place.speed || 0.2);
    const school = c.model.school;
    const was = c.vel;
    c.vel = THREE.MathUtils.damp(c.vel, Math.min(v, cruise * 5), 4, dt);
    const ratio = c.vel / cruise;
    const push = THREE.MathUtils.clamp(((c.vel - was) / dt / cruise) * 0.5, -0.45, 0.8); // 속도를 올릴 땐 세게, 줄일 땐 거의 안 저음
    const fear = school ? school.fear : 0;
    m.effort.value = THREE.MathUtils.damp(m.effort.value, THREE.MathUtils.clamp(0.35 + ratio * 0.5 + push * 0.6 + fear * 0.4, 0.22, 1.35), 2.2, dt);
    const tempo = THREE.MathUtils.clamp(0.45 + ratio * 0.42 + push * 0.25 + fear * 0.4, 0.35, 1.5);
    m.beat.value += dt * tempo;
    c.clock += dt * (c.mode === 'crawl' || c.mode === 'drift' ? 1 : THREE.MathUtils.clamp(tempo, 0.5, 1.2));
    const curve = THREE.MathUtils.clamp(yawRate / Math.max(c.vel, cruise * 0.4, 0.15), -2, 2);
    if (school) {
      school.speed = THREE.MathUtils.damp(school.speed, c.vel, 2, dt);
      school.curve = THREE.MathUtils.damp(school.curve, THREE.MathUtils.clamp(curve, -0.12, 0.12), 1.2, dt);
    } else {
      const stiff = c.mode === 'crawl' || c.mode === 'drift' ? 0 : c.mode === 'bottom' ? 0.3 : 1; // 기어다니거나 납작한 친구는 거의 안 휨
      const goal = THREE.MathUtils.clamp(curve * c.foot * 1.6, -0.9, 0.9) * stiff;
      m.bend.value = THREE.MathUtils.damp(m.bend.value, goal, 3, dt);
    }
  }

  // 앞의 바위 언덕 높이를 고르게: 오를 땐 빨리, 내려갈 땐 천천히 따라감 (돌 하나하나에 출렁이지 않게)
  function overHill(c, crest, dt) {
    if (c.crest === undefined || c.y === null) c.crest = crest;
    else c.crest = THREE.MathUtils.damp(c.crest, crest, crest > c.crest ? 6 : 0.7, dt);
    return c.crest;
  }

  // 숨 쉬러 오르내리는 빠르기(m/s): 급하지 않게
  const breatheClimb = (pl) => Math.max(0.7, pl.speed * 0.8);

  // 가벼운 모드: 등 뒤에 있거나 물빛에 묻힌 친구는 지느러미·무리 움직임을 계산하지 않음 (자리는 계속 움직임)
  function offScreen(c) {
    const r = c.model.school ? c.model.school.reach + 1 : Math.max(c.long || 0, c.wide || 0, c.foot || 0, 1) * 1.5;
    if (c.dist < r + 3) return false;
    tmp.copy(c.model.group.position).sub(camera.position);
    const d = tmp.length();
    if (r * 2 * pxNow < d * (isStrained() ? 24 : 9)) return true; // 점처럼 먼 친구
    return tmp.dot(lookDir) < d * viewCos - r * 1.3;
  }

  // TV: 한 번에 보여 주는 친구는 몇뿐. 따라가는 친구·사건 중인 친구가 먼저이고, 보이던 친구는 화면을 벗어날 때까지 그대로 둠 (눈앞에서 사라지지 않게)
  const TV_FRIENDS = 5;
  let friendTimer = 0;
  function chooseFriends(dt) {
    friendTimer -= dt;
    const must = (c) => c === watch?.c || c.mission;
    for (const c of creatures) if (must(c)) c.on = true;
    if (friendTimer > 0) return;
    friendTimer = 0.5;
    let n = 0;
    for (const c of creatures) {
      c.hid = offScreen(c);
      c.on = must(c) || (c.on && !c.hid);
      if (c.on) n++;
    }
    // 빈자리는 화면 밖에 있는 가까운 친구부터, 없으면 화면 안의 먼 친구로 채움
    const rest = creatures.filter((c) => !c.on).sort((a, b) => (a.dist + (a.hid ? 0 : 12)) - (b.dist + (b.hid ? 0 : 12)));
    for (const c of rest) {
      if (n >= TV_FRIENDS) break;
      c.on = true;
      n++;
    }
  }

  function updateCreatures(stepDt) {
    behavior.update(stepDt, !!stage?.current);
    if (LITE) chooseFriends(stepDt);
    for (const c of creatures) {
      let frameDt = stepDt;
      if (LITE && !c.on) {
        // 안 보이는 친구는 세 프레임에 한 번만 길을 감
        c.model.group.visible = false;
        c.owe = (c.owe || 0) + stepDt;
        if ((c.skip = (c.skip || 0) + 1) % 3 && c.y !== null) continue;
        frameDt = Math.min(0.15, c.owe);
      }
      c.owe = 0;
      const dt = c.mission ? 0 : frameDt; // 임무 중에는 평소 길이 멈춰서 기다림
      const g = c.model.group;
      const pl = c.place;
      if (pl.r > 0 || c.mode === 'crawl') {
        if (pl.follow) {
          c.center.x = THREE.MathUtils.damp(c.center.x, pos.x, 0.6, dt);
          c.center.z = THREE.MathUtils.damp(c.center.z, pos.z, 0.6, dt);
        }
        let yawRate = 0;
        const bob = Math.sin(time * 0.3 + c.seed);
        // 힘차게 젓다가 미끄러지듯 쉬어 감
        const pace = 1 + 0.2 * Math.sin(time * 0.23 + c.seed) + 0.08 * Math.sin(time * 0.51 + c.seed * 2.3);
        if (c.mode in AGENT) {
          const radius = c.mode === 'crawl' ? 0.9 : pl.r;
          const speed = c.mode === 'crawl' ? CRAWL_SPEED[pl.id] ?? 0.05 : pl.speed;
          yawRate = steerAgent(c, dt, radius, speed);
        } else yawRate = followPath(c, pace, dt);
        const m = moveMission(c, frameDt);
        let x = m ? m.x : c.px;
        let z = m ? m.z : c.pz;
        if (obstacles.length) {
          // 제 속도로 길을 따라가다가 부딪히면 옆으로 미끄러지듯 돌아감 (반대편으로 휙 건너뛰지 않게)
          const step = (Math.max(m ? m.speed : c.spd, pl.speed || 0) || 0.3) * 1.7 * frameDt; // 기어다니는 친구는 speed 가 없음
          const pad = padOf(c);
          const y = levelOf(c);
          if (c.y === null) {
            tmp.set(x, 0, z);
            keepOut(tmp, pad, y);
          } else {
            const dx = x - g.position.x;
            const dz = z - g.position.z;
            const k = Math.min(1, step / Math.max(1e-6, Math.hypot(dx, dz)));
            tmp.set(g.position.x + dx * k, 0, g.position.z + dz * k);
            const ax = tmp.x;
            const az = tmp.z;
            keepOut(tmp, pad, y);
            const out = Math.hypot(tmp.x - ax, tmp.z - az);
            if (out > step * 1.5) tmp.set(ax + ((tmp.x - ax) * step * 1.5) / out, 0, az + ((tmp.z - az) * step * 1.5) / out);
          }
          x = tmp.x;
          z = tmp.z;
          if (m) {
            m.x = x;
            m.z = z;
          } else {
            c.px = x;
            c.pz = z;
          }
        }
        const ground = BURROW.has(pl.id) ? floorY(x, z) : solidY(x, z); // 바위·산호 위로는 넘어감
        const floorTop = BURROW.has(pl.id) ? ground : groundUnder(x, z, c.foot);
        const walk = c.mode === 'walk';
        const sits = c.mode === 'crawl' && !m;
        if (sits) seatOn(x, z, g.rotation.y, Math.min(0.4, c.foot * 0.6));
        const low = sits ? seat[0] + c.below - 0.01 : walk ? ground + (floorTop - ground) * 0.3 + c.below - 0.05 : Math.max(floorTop + c.below + 0.12, ground + (CLEARANCE[pl.id] ?? 0.3));
        let top = pl.id === 'otter' ? -0.12 : pl.id === 'crocodile' ? -0.24 : -0.8;
        let want;
        if (c.mode === 'crawl') want = sits ? low : floorTop + pl.h;
        else if (walk) want = low;
        else if (pl.follow) want = pos.y + Math.sin(time * 0.6 + c.seed) * 1.5;
        else if (pl.y !== undefined) want = pl.y + (pl.id === 'otter' ? 0 : bob * 0.5);
        else if (c.mode === 'bottom') want = ground + pl.h + bob * 0.1;
        else if (c.mode === 'cruise') want = ground + pl.h + Math.sin(time * 0.11 + c.seed) * 1.6;
        else if (c.mode === 'drift') want = ground + pl.h + Math.sin(time * 0.45 + c.seed) * 1.1;
        else want = ground + pl.h + bob * 0.4 + (c.mode === 'wander' ? c.rise || 0 : 0);
        if (c.mode === 'breathe' && !pl.follow) {
          // 가끔 수면으로 올라가 숨을 쉬고 다시 내려감
          const climb = breatheClimb(pl);
          const gap = Math.max(0, -0.4 - want);
          const period = 44 + (c.seed % 9);
          const ph = ((time + c.seed * 7) % period) / period;
          const up = ph > 0.84 - Math.min(0.5, gap / climb / period) && ph < 0.92 ? 1 : 0; // 깊이 있을수록 일찍 떠나서 천천히 올라감
          top = -0.3;
          want = THREE.MathUtils.lerp(want, -Math.max(0.35, c.below * 0.7), up);
          if (pl.id === 'turtle' && up && c.y > -1) behavior.breath(c);
          // 숨 쉬고 내려가며 뽀글뽀글. 펭귄은 깃털 사이 공기가 새어 나와 늘 거품 꼬리를 남김
          const puff = ph > 0.92 || ph < 0.04 ? 9 : pl.id === 'gentoo' || pl.id === 'penguin' ? 7 : 0;
          if (puff && c.y !== null && c.y < -0.5 && c.dist < 26 && Math.random() < dt * puff) blowBubble(c);
        }
        if (m && m.y !== undefined) want = m.y;
        let hill = 0;
        if (!m && (c.mode === 'circle' || c.mode === 'patrol' || c.mode === 'cruise' || c.mode === 'breathe' || c.mode === 'wander') && c.y !== null) {
          // 앞에 언덕이 있으면 미리 천천히 올라감
          const fx = -Math.sin(g.rotation.y) * Math.max(0.5, pl.speed);
          const fz = -Math.cos(g.rotation.y) * Math.max(0.5, pl.speed);
          let crest = low;
          for (const s of [1.2, 2.6, 4.2]) crest = Math.max(crest, groundUnder(x + fx * s, z + fz * s, c.foot) + c.below + 0.2);
          crest = overHill(c, crest, frameDt);
          hill = Math.min(crest, top) - c.y;
          want = Math.max(want, crest);
        }
        if (m) {
          // 길을 벗어나 있으니 앞의 바위 언덕을 미리 보고 넘어감
          const fx = -Math.sin(g.rotation.y);
          const fz = -Math.cos(g.rotation.y);
          const v = m.speed;
          let crest = -Infinity;
          for (const s of [0.4, 1, 1.8]) crest = Math.max(crest, groundUnder(x + fx * (v * s + 0.3), z + fz * (v * s + 0.3), c.foot) + c.below + 0.2);
          crest = overHill(c, crest, frameDt);
          want = Math.max(want, crest);
          m.brake = c.y === null ? 1 : THREE.MathUtils.clamp(1 - (crest - c.y - 0.1) / 1.2, 0.04, 1);
        }
        want = THREE.MathUtils.clamp(want, low, Math.max(top, low));
        const prevY = c.y;
        if (c.y === null) {
          c.y = want;
          c.vy = 0;
        } else if (sits || walk) {
          c.vy = 0;
          const v = Math.max(0.8, pl.speed || 0) * frameDt;
          c.y += THREE.MathUtils.clamp(THREE.MathUtils.damp(c.y, want, walk ? 5 : 3, frameDt) - c.y, -v, v);
          if (sits) c.y = Math.max(low, c.y);
        } else {
          // 오르내리는 빠르기도 헤엄치는 빠르기만큼만, 서서히 붙고 서서히 줄어듦 (울퉁불퉁한 바위 위에서 몸이 떨리지 않게)
          const v = m ? Math.max(1.6, m.speed * 0.9) : Math.max(c.mode === 'breathe' ? breatheClimb(pl) : Math.max(0.8, pl.speed), hill * 0.7);
          c.vy = THREE.MathUtils.damp(c.vy, THREE.MathUtils.clamp((want - c.y) * (m || hill > 0 ? 1.8 : 1.2), -v, v), 5, frameDt);
          c.y += c.vy * frameDt;
          if (c.y < low) {
            // 미처 못 피한 바위: 튀어 오르지 않고 밀려 올라감
            c.vy = Math.max(c.vy, Math.min(2.5, (low - c.y) * 4));
            c.y = Math.max(low - 0.5, c.y);
          }
        }
        // 움직인 방향을 보고, 오르내리면 고개를 들거나 숙이고, 돌 때는 살짝 기울임
        const vx = (x - g.position.x) / Math.max(frameDt, 1e-3);
        const vz = (z - g.position.z) / Math.max(frameDt, 1e-3);
        const vh = Math.hypot(vx, vz);
        const vy = prevY === null ? 0 : (c.y - prevY) / Math.max(frameDt, 1e-3);
        // 방향은 늘 서서히 도는 값이라 그대로 따름
        if (m) yawRate = m.turn;
        c.yawV = yawRate;
        g.rotation.y = m ? m.heading : c.heading;
        const flat = c.mode === 'crawl' || walk;
        if (sits || flat) g.rotation.x = THREE.MathUtils.damp(g.rotation.x, sits ? seat[1] : 0, 3, frameDt);
        else {
          // 고개도 서서히 들고 서서히 숙임
          const nod = m?.pitch ?? THREE.MathUtils.clamp(Math.atan2(c.vy, Math.max(m ? m.speed : c.spd, 0.3)), -0.45, 0.45);
          c.nodV = THREE.MathUtils.damp(c.nodV || 0, THREE.MathUtils.clamp((nod - g.rotation.x) * 2.5, -0.8, 0.8), 6, frameDt);
          g.rotation.x += c.nodV * frameDt;
        }
        g.rotation.z = THREE.MathUtils.damp(g.rotation.z, sits ? seat[2] : flat ? 0 : THREE.MathUtils.clamp(yawRate * 0.25, -0.35, 0.35), 3, frameDt);
        g.position.set(x, c.y, z);
        swimMotion(c, prevY === null ? 0 : Math.hypot(vh, vy), yawRate, frameDt);
      } else c.clock += frameDt;
      behavior.sense(c, frameDt);
      if (LITE && c.model.group.visible !== !(c.away = !c.on || offScreen(c))) c.model.group.visible = !c.away;
      if (LITE && !c.away && (c.fitT = (c.fitT ?? Math.random()) - frameDt) < 0) {
        c.fitT = 0.35;
        if (!c.shapes) {
          c.shapes = [];
          c.model.group.traverse((o) => o.isMesh && !o.userData.tvPart && c.shapes.push(o));
        }
        const size = c.model.school ? c.model.school.len * 1.3 : Math.max(c.long || 0, c.wide || 0, 0.1) * 2;
        fitShapes(c.shapes, (size * pxNow) / Math.max(0.3, c.dist - (c.model.school ? c.model.school.reach : 0)));
      }
      if (LITE && c.away) {
        if (c.model.school) c.model.school.floor = null;
        c.seen = 0;
        continue;
      }
      if (c.model.school && c.dist < 40) {
        // 무리의 한 마리 한 마리도 바위·산호·바닥을 뚫지 않게 (무리 기준 좌표 → 세상 좌표)
        const g = c.model.group;
        const cy = Math.cos(g.rotation.y);
        const sy = Math.sin(g.rotation.y);
        const k = g.scale.x || 1;
        const gx = g.position.x;
        const gy = g.position.y;
        const gz = g.position.z;
        c.model.school.floor = (lx, lz) => (roughSolidY(gx + (lx * cy + lz * sy) * k, gz + (-lx * sy + lz * cy) * k) + 0.15 - gy) / k;
      } else if (c.model.school) c.model.school.floor = null;
      c.model.animate((c.model.school ? time : c.clock) + c.seed);

      if (!found.has(c.id) || !dex.metToday(c.id)) {
        tmp.copy(g.position).project(camera);
        const onScreen = tmp.z < 1 && Math.abs(tmp.x) < 0.9 && Math.abs(tmp.y) < 0.9;
        c.seen = onScreen && !(showMode && titleT > 0) && canSee(c, subjectAt(c, tmp).distanceTo(eye)) ? c.seen + frameDt : 0;
        if (c.seen > 0.6 && !found.has(c.id)) {
          found.add(c.id);
          saveFound();
          dex.newFound(c.id);
          renderBook();
          // 여행 모드에서 사건을 보거나 다른 친구를 따라가는 중이면 카드는 그대로 두고 발견 소식만 알림
          if ((showMode && (stage?.current || watch?.c !== c)) || (watch && watch.c !== c && factId === watch.c.id)) showInfo(`${c.data.emoji} 새 친구 발견! ${c.data.name}`, c.data.desc);
          else showCreature(c.id, true);
          if (autoSwim && watch?.c === c) watch.left = Math.max(watch.left, 10);
        } else if (c.seen > 0.6) {
          // 도감에 이미 있는 친구: 오늘의 미션(친구 만나기)에만 셈
          c.seen = 0;
          dex.meet(c.id);
        }
      }
    }
  }

  // 가속도와 빠르기에 상한을 둔 속도 고르기: 출발도 멈춤도 완만하게
  function easeTurn(v, err, max, acc, rate, dt, ff = 0) {
    const want = Math.sign(err) * Math.min(max, rate * Math.abs(err), Math.sqrt(1.2 * acc * Math.abs(err))) + ff;
    return v + THREE.MathUtils.clamp((want - v) * (1 - Math.exp(-dt / 0.22)), -acc * dt, acc * dt);
  }
  const TURN_TOUR = { max: 0.28, acc: 0.18, rate: 0.9 }; // 둘러볼 때 (라디안/초)
  const TURN_WATCH = { max: 0.4, acc: 0.3, rate: 1.3 }; // 친구를 따라볼 때
  const TURN_QUICK = { max: 1.5, acc: 3.2, rate: 3 }; // 손으로 '찾기'를 눌렀을 때
  function steer(goalYaw, goalPitch, how, dt) {
    const T = turnV;
    // 움직이는 친구는 그 빠르기만큼 미리 따라 돎(뒤처지지 않게). 친구가 바뀌면 이어 쓰지 않음
    const gy = T.was ? wrapAngle(goalYaw - T.goalYaw) / dt : 0;
    const gp = T.was ? (goalPitch - T.goalPitch) / dt : 0;
    const jump = Math.abs(gy) > 1.5 || Math.abs(gp) > 1.5;
    T.ffYaw = THREE.MathUtils.damp(T.ffYaw, jump ? 0 : THREE.MathUtils.clamp(gy, -0.3, 0.3), 1.3, dt);
    T.ffPitch = THREE.MathUtils.damp(T.ffPitch, jump ? 0 : THREE.MathUtils.clamp(gp, -0.2, 0.2), 1.3, dt);
    T.goalYaw = goalYaw;
    T.goalPitch = goalPitch;
    const dy = wrapAngle(goalYaw - yaw);
    const dp = goalPitch - pitch;
    const k = 1 - THREE.MathUtils.smoothstep(Math.abs(dy), 0.3, 0.9);
    T.yaw = easeTurn(T.yaw, dy, how.max, how.acc, how.rate, dt, T.ffYaw * k);
    T.pitch = easeTurn(T.pitch, dp, how.max * 0.55, how.acc * 0.6, how.rate, dt, T.ffPitch * k);
    T.on = true;
  }
  // 이번 프레임의 고개 돌리기를 한꺼번에 반영
  function applyTurn(dt) {
    if (pointer) turnV.yaw = turnV.pitch = 0;
    else if (!turnV.on) {
      const k = Math.exp(-4 * dt);
      turnV.yaw *= k;
      turnV.pitch *= k;
    }
    turnV.was = turnV.on;
    turnV.on = false;
    // 손으로 끈 만큼은 아주 짧게 미끄러지듯
    const k = 1 - Math.exp(-16 * dt);
    yaw = wrapAngle(yaw + turnV.yaw * dt + drag.yaw * k);
    pitch = THREE.MathUtils.clamp(pitch + turnV.pitch * dt + drag.pitch * k, -1.45, 1.45);
    drag.yaw *= 1 - k;
    drag.pitch *= 1 - k;
  }
  // 임계감쇠 용수철: 넘치지 않고 부드럽게 따라감
  function springEye(dt) {
    follow = THREE.MathUtils.damp(follow, autoSwim ? 1 : 0, 1.6, dt);
    if (eye.distanceToSquared(pos) > 16) snapEye();
    const w = 2 / (0.03 + 0.55 * follow);
    const x = w * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    for (const a of ['x', 'y', 'z']) {
      const d = eye[a] - pos[a];
      const t = (eyeV[a] + w * d) * dt;
      eyeV[a] = (eyeV[a] - w * t) * e;
      eye[a] = pos[a] + (d + t) * e;
    }
    const low = floorY(eye.x, eye.z) + 0.4;
    if (eye.y < low) eye.y = THREE.MathUtils.damp(eye.y, low, 8, dt);
  }
  function snapEye() {
    eye.copy(pos);
    eyeV.set(0, 0, 0);
    wishLag.set(0, 0, 0);
    dodge.set(0, 0, 0);
    turnV.yaw = turnV.pitch = turnV.ffYaw = turnV.ffPitch = drag.yaw = drag.pitch = keyTurn = travelV = 0;
    turnV.was = false;
  }
  // 눈에 정말 보이는지: 거리, 물빛에 흐려진 정도, 화면에서의 크기, 언덕에 가렸는지
  function canSee(c, d) {
    if (d > c.data.see || d * (scene.fog?.density || 0) > 1.25 || bodySpan(c) / d < 0.045) return false;
    const p = c.model.group.position;
    for (let k = 1; k < 5; k++) {
      const f = k / 5;
      if (floorY(eye.x + (p.x - eye.x) * f, eye.z + (p.z - eye.z) * f) > eye.y + (p.y - eye.y) * f + 0.1) return false;
    }
    return true;
  }
  // 카메라가 겨누는 자리: 몇 마리뿐인 무리는 한가운데가 비어 있어서, 앞장선 한 마리를 봄
  const loose = (c) => c.model.school && c.model.school.count <= 24;
  function subjectAt(c, out) {
    const g = c.model.group;
    if (!loose(c)) return out.copy(g.position);
    g.updateMatrixWorld();
    return out.copy(c.model.school.lead).applyMatrix4(g.matrixWorld);
  }
  // 그 친구를 알아볼 만한 거리 (작은 물고기일수록 더 가까이)
  function closeUp(c, keep) {
    const len = (loose(c) ? c.model.school.len : 0) * (c.model.group.scale.x || 1);
    return len ? THREE.MathUtils.clamp(len * 5.5, 1.3, keep) : keep;
  }
  const subject = new THREE.Vector3();
  // 보고 있는 친구 앞을 막은 해초를 서서히 비켜 줌
  function updateClear(dt) {
    const u = shared.uClear.value;
    const ev = stage?.current;
    const on = autoSwim && (ev || watch);
    if (on) {
      if (ev) subject.copy(ev.focus);
      else subjectAt(watch.c, subject);
      const r = ev ? THREE.MathUtils.clamp((EVENT_REACH[ev.kind] ?? 4) * 0.45, 1.5, 6.5) : THREE.MathUtils.clamp(bodySpan(watch.c) * 0.7, 0.5, 2.3);
      shared.uClearR.value = THREE.MathUtils.damp(shared.uClearR.value, r, 1.5, dt);
      if (u.w < 0.02) u.set(subject.x, subject.y, subject.z, u.w);
      for (const a of ['x', 'y', 'z']) u[a] = THREE.MathUtils.damp(u[a], subject[a], 2.5, dt);
    }
    u.w = THREE.MathUtils.damp(u.w, on ? 1 : 0, 1.2, dt);
    if (!on && u.w < 0.01) u.w = 0;
  }
  // 친구 몸길이(m): 무리면 무리 전체의 폭. 한 번만 잼
  const spanBox = new THREE.Box3();
  function bodySpan(c) {
    if (c.span === undefined) {
      spanBox.setFromObject(c.model.group).getSize(tmp2Span);
      if (loose(c)) tmp2Span.setScalar(c.model.school.len * 2.2 * (c.model.group.scale.x || 1)); // 한 마리와 그 곁
      c.span = Number.isFinite(tmp2Span.x) && tmp2Span.x >= 0 ? Math.max(tmp2Span.x, tmp2Span.y, tmp2Span.z) : 1;
    }
    return c.span;
  }
  const tmp2Span = new THREE.Vector3();
  // 화각: 여행 모드에서는 조금 좁혀 영상처럼 담고, 친구 앞에서는 아주 천천히 더 다가간 듯이
  function updateLens(dt) {
    let goal = FOV;
    if (showMode) {
      goal = 64;
      if (stage?.current) goal = EVENT_INFO[stage.current.kind]?.lens ?? 50;
      else if (watch && (watch.arrived || !watch.tour)) {
        // 몸길이가 화면 너비의 3분의 1쯤 차게 망원으로 당김 (작은 친구도 무늬까지 보이게)
        const d = Math.max(0.8, subjectAt(watch.c, subject).distanceTo(eye));
        goal = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(bodySpan(watch.c) / (1.15 * d))), 38, 66);
      }
    } else if (autoSwim && watch) goal = 66;
    // 천천히 시작해 천천히 멈추는 줌
    const want = THREE.MathUtils.clamp((goal - camera.fov) * 0.45, -2.2, 2.2);
    fovV = THREE.MathUtils.damp(fovV, want, 1.4, dt);
    if (Math.abs(fovV) > 0.002) {
      camera.fov += fovV * dt;
      camera.updateProjectionMatrix();
    }
  }
  // 🐋 큰 친구가 다가오면 미리 옆으로 비켜남: 동물은 제 길로만 다녀서, 그냥 있으면 화면이 고래 몸속으로 들어감
  let guests = []; // 사건에 나온 친구들
  const dodge = new THREE.Vector3(); // 비켜나는 속도(m/s)
  const dodgeWant = new THREE.Vector3();
  const bodyBox = new THREE.Box3();
  const bodyInv = new THREE.Matrix4();
  const bodyRel = new THREE.Matrix4();
  const bodyMid = new THREE.Vector3();
  const bodyP = new THREE.Vector3();
  const bodyOut = new THREE.Vector3();
  // 몸통 상자(몸 기준 좌표). 한 번만 잼
  function bodyOf(o) {
    if (o.body) return o.body;
    const box = new THREE.Box3();
    bodyInv.copy(o.model.group.matrixWorld).invert();
    o.model.group.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || !m.geometry?.attributes.position) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      box.union(bodyBox.copy(m.geometry.boundingBox).applyMatrix4(bodyRel.multiplyMatrices(bodyInv, m.matrixWorld)));
    });
    const half = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    o.body = { mid: box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3()), half, size: Math.max(half.x, half.y, half.z), was: null, vel: new THREE.Vector3(), side: 0 };
    return o.body;
  }
  function dodgeBody(o, dt) {
    const g = o.model.group;
    if (!g.visible) return;
    g.updateWorldMatrix(true, true);
    const b = bodyOf(o);
    const k = g.scale.x || 1;
    const size = b.size * k;
    if (size < 0.35) return;
    bodyMid.copy(b.mid).applyMatrix4(g.matrixWorld);
    if (b.was) {
      bodyP.copy(bodyMid).sub(b.was).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 5);
      b.vel.lerp(bodyP, 1 - Math.exp(-4 * dt));
      b.was.copy(bodyMid);
    } else b.was = bodyMid.clone();
    const soft = THREE.MathUtils.clamp(size * 0.35, 0.4, 2.5); // 이만큼 떨어진 데서부터 비켜나기 시작
    if (bodyMid.distanceTo(pos) > size * 1.8 + soft + 9) {
      b.side = 0;
      return;
    }
    bodyInv.copy(g.matrixWorld).invert();
    // 다이버 몸과 늦게 따라오는 화면, 그리고 조금 뒤에 부딪힐 자리까지 봄 (큰 몸일수록 더 미리)
    let gap = Infinity;
    const ahead = 1.8 * THREE.MathUtils.clamp(size / 5, 0.3, 1);
    for (let q = 0; q < 6; q++) {
      bodyP.copy(q % 2 ? eye : pos);
      if (q > 1) bodyP.addScaledVector(b.vel, q > 3 ? -ahead : -ahead / 2);
      bodyP.applyMatrix4(bodyInv).sub(b.mid);
      const nx = bodyP.x / (b.half.x + 0.3 / k);
      const ny = bodyP.y / (b.half.y + 0.3 / k);
      const nz = bodyP.z / (b.half.z + 0.3 / k);
      // 모서리가 둥근 상자: 1 이면 살갗에서 30cm
      const f = Math.max(0.05, (nx ** 4 + ny ** 4 + nz ** 4) ** 0.25);
      const d = bodyP.length() * k * (1 - 1 / f);
      if (d >= gap) continue;
      gap = d;
      if (!b.side && d < soft) b.side = bodyP.x < 0 ? -1 : 1;
      bodyOut.set(nx ** 3 / b.half.x, ny ** 3 / b.half.y, nz ** 3 / b.half.z);
    }
    if (gap >= soft) return;
    // 위아래는 수면과 바닥에 막히니 주로 옆으로. 정면에서 오면 밀려나지 않고 옆구리 쪽으로 빠짐
    bodyOut.normalize();
    bodyOut.x += b.side;
    bodyOut.transformDirection(g.matrixWorld);
    bodyOut.y *= 0.35;
    bodyOut.normalize();
    const near = 1 - Math.max(0, gap) / soft;
    const speed = near * (1 + Math.max(0, b.vel.dot(bodyOut)) + b.vel.length() * 0.6) + Math.max(0, -gap) * 3;
    dodgeWant.addScaledVector(bodyOut, Math.min(speed, 4));
    // 몸 쪽으로 헤엄쳐 들어가던 속도는 없앰
    const into = -vel.dot(bodyOut);
    if (into > 0) vel.addScaledVector(bodyOut, into * near);
  }
  function dodgeBodies(dt) {
    dodgeWant.set(0, 0, 0);
    for (const c of creatures) if (!c.model.school && c.mode !== 'still' && c.mode !== 'crawl') dodgeBody(c, dt);
    if (guests.length) {
      guests = guests.filter((o) => o.model.group.parent);
      for (const o of guests) dodgeBody(o, dt);
    }
    dodgeWant.clampLength(0, 4);
    for (const a of ['x', 'y', 'z']) dodge[a] = THREE.MathUtils.damp(dodge[a], dodgeWant[a], 3, dt);
  }

  // 옆으로 천천히 도는 걸음: 앞이 바위로 막히면 반대로 돎
  function orbitStep(dx, dz, speed, dt) {
    orbitWait -= dt;
    const h = Math.max(Math.hypot(dx, dz), 0.01);
    const tx = (-dz / h) * orbitDir;
    const tz = (dx / h) * orbitDir;
    if (orbitWait < 0 && solidY(pos.x + tx * 1.8, pos.z + tz * 1.8) > pos.y - 0.25) {
      orbitDir *= -1;
      orbitWait = 6;
    }
    wish.x += tx * speed;
    wish.z += tz * speed;
  }

  let syncTimer = 4;
  const syncPos = new THREE.Vector3();
  let lift = 0; // 앞의 바위·산호를 넘으려고 떠오르는 빠르기(m/s)
  function update(dt) {
    if (!active) return;
    if (updateShow(dt)) return;
    updateUiIdle(dt);
    updateFactCard(dt);
    time += dt;
    diveTime += dt;
    // 헤엄치는 동안에도 주소창이 지금 자리를 가리키게
    syncTimer -= dt;
    if (syncTimer < 0) {
      syncTimer = 4;
      if (pos.distanceToSquared(syncPos) > 0.25) {
        syncPos.copy(pos);
        notifyChange();
      }
    }
    const held = (...codes) => codes.some((c) => keysHeld.has(c));
    const axis = (a, b) => (a ? 1 : 0) - (b ? 1 : 0);
    const fwd = axis(held('KeyW', 'ArrowUp') || touch.forward, held('KeyS', 'ArrowDown') || touch.backward);
    const turn = axis(held('KeyD', 'ArrowRight') || touch.right, held('KeyA', 'ArrowLeft') || touch.left);
    const vert = axis(held('Space', 'KeyE') || touch.up, held('KeyC', 'KeyQ') || touch.down);
    const fast = held('ShiftLeft', 'ShiftRight') ? 2 : 1;
    const manual = fwd || turn || vert;
    if (manual && autoSwim) setAutoSwim(false);
    if (manual || pointer) turnGoal = null;
    handsOff = manual || pointer ? 0 : handsOff + dt;
    // A·D(←·→)는 제자리에서 왼쪽·오른쪽으로 몸을 돌림
    keyTurn = THREE.MathUtils.damp(keyTurn, turn * TURN_SPEED * (fast > 1 ? 1.5 : 1), 8, dt);
    if (Math.abs(keyTurn) > 0.001) yaw = wrapAngle(yaw - keyTurn * dt);

    lookDir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    wish.set(0, 0, 0);

    if (autoSwim) {
      updateAutoSwim(dt);
    } else {
      // 둘레를 도는 사건(돌고래·수달 등)이 화면 밖으로 나가지 않게, 손을 뗀 지 2.5초 지나면 천천히 따라봄
      if (!turnGoal && stage?.current && handsOff > 2.5) {
        const aim = aimAt(stage.current.focus);
        steer(aim.yaw, aim.pitch, TURN_WATCH, dt);
      }
      if (turnGoal) {
        steer(turnGoal.yaw, turnGoal.pitch, TURN_QUICK, dt);
        turnGoal.left -= dt;
        if (turnGoal.left < 0) turnGoal = null;
      }
      // 앞뒤는 수평으로만, 위아래는 Q·E 로만 움직임
      wish.set(-Math.sin(yaw) * fwd, 0, -Math.cos(yaw) * fwd);
      if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(SWIM_SPEED * fast);
      // Q·E(위아래)는 앞뒤 이동과 따로 더해서 함께 눌러도 제 속도로 오르내림
      wish.y += vert * SWIM_SPEED * fast;
    }

    applyTurn(dt);
    // 자동헤엄은 가고 싶은 쪽 자체도 서서히 바꿔서, 친구를 바꿀 때 몸이 홱 쏠리지 않게
    if (autoSwim) for (const a of ['x', 'y', 'z']) wishLag[a] = THREE.MathUtils.damp(wishLag[a], wish[a], 1.5, dt);
    else wishLag.copy(wish);
    // 물속이라 천천히 속도가 붙고 천천히 멈춤
    const slow = wish.lengthSq() > 0 ? 1.6 : 0.9;
    vel.x = THREE.MathUtils.damp(vel.x, wishLag.x, slow, dt);
    vel.y = THREE.MathUtils.damp(vel.y, wishLag.y, slow, dt);
    vel.z = THREE.MathUtils.damp(vel.z, wishLag.z, slow, dt);
    const fromX = pos.x;
    const fromZ = pos.z;
    const fromY = pos.y;
    dodgeBodies(dt);
    pos.addScaledVector(vel, dt).addScaledVector(dodge, dt);

    const dx = pos.x - AREA.x;
    const dz = pos.z - AREA.z;
    const r = Math.hypot(dx, dz);
    if (r > AREA.r) {
      pos.x = AREA.x + (dx * AREA.r) / r;
      pos.z = AREA.z + (dz * AREA.r) / r;
    }
    if (site.river) {
      const mid = riverMid(pos.z);
      const lim = site.river.half + 11;
      pos.x = THREE.MathUtils.clamp(pos.x, mid - lim, mid + lim);
    }
    // 빙산 밑에 있을 땐 그 아래에 머묾 (떠오르다가 빙산 옆으로 순간 이동하지 않게)
    for (const o of obstacles) {
      if (fromY >= o.y0 || pos.y < o.y0 || Math.hypot(pos.x - o.x, pos.z - o.z) >= o.r + 0.7) continue;
      pos.y = o.y0 - 0.01;
      vel.y = Math.min(0, vel.y);
    }
    keepOut(pos, 0.7, pos.y);
    // 🪸 바위·산호는 뚫지 못함. 앞에 보이면 천천히 떠올라 넘어가고, 아직 덜 올라왔으면 그 앞에서 기다리거나 옆으로 미끄러짐
    const shut = (x, z) => diverDecor(x, z) - 0.15 > pos.y;
    if (shut(pos.x, pos.z) && !shut(fromX, fromZ)) {
      const toX = pos.x;
      if (!shut(toX, fromZ)) pos.z = fromZ;
      else {
        pos.x = fromX;
        if (shut(fromX, pos.z)) pos.z = fromZ;
      }
    }
    let ahead = diverFloor(pos.x, pos.z);
    for (const s of [0.5, 1, 1.6, 2.2]) ahead = Math.max(ahead, diverFloor(pos.x + vel.x * s, pos.z + vel.z * s));
    const rise = Math.min(ahead, SURFACE_Y) - pos.y;
    if (rise > 0) vel.y = Math.max(0, vel.y);
    lift = THREE.MathUtils.damp(lift, THREE.MathUtils.clamp(rise * 1.8, 0, 1.3 * fast), autoSwim ? 2.6 : 4, dt);
    pos.y += lift * dt;
    const ground = shut(pos.x, pos.z) ? diverFloor(pos.x, pos.z) : floorY(pos.x, pos.z) + HEAD_CLEAR;
    if (pos.y < ground) {
      pos.y = THREE.MathUtils.damp(pos.y, ground, 10, dt);
      vel.y = Math.max(0, vel.y);
    }
    // 위로(E)를 누르고 있으면 수면 위로 고개를 내밀 수 있음. 자동헤엄은 물속에 머묾
    const top = !autoSwim && vert > 0 ? HEAD_UP : pos.y > SURFACE_Y ? Math.max(SURFACE_Y, pos.y - dt * 0.25) : SURFACE_Y;
    if (pos.y > top) {
      pos.y = top;
      vel.y = Math.min(0, vel.y);
    }
    if (pos.y > 0) dex.surfaced();
    if (pos.y > 0 && !surfacedOnce) {
      surfacedOnce = true;
      showInfo('🌤️ 물 밖으로 고개를 쏙!', '물소리가 또렷하게 들려요. 하늘과 둘레를 둘러보고, 위로 버튼을 놓으면 다시 물속으로 내려가요.');
    }

    const speedK = Math.min(1, vel.length() / SWIM_SPEED);
    kick += dt * (1.2 + speedK * 3.4);
    springEye(dt);
    updateLens(dt);
    updateClear(dt);
    updateCamera(speedK);
    splat?.update(camera, dt);
    if (mounds) mounds.update(camera, dt, camera.getWorldDirection(tmp));
    updateEnvironment(dt);
    updateBubbles(dt);
    updatePellets(dt);
    updateCreatures(dt);
    updateNear();
    updateEvents(dt);
    checkStation();
    updateHud(dt);
    dex.tick(dt, { watching: Boolean(watch), weather, nearBottom: pos.y - floorY(pos.x, pos.z) < 2.6 });
    updateAudio(dt, speedK);
  }

  function updateAudio(dt, speedK) {
    heard.length = 0;
    for (const c of creatures) {
      if (!SOUNDY.has(c.id)) continue;
      tmp.copy(c.model.group.position).sub(pos);
      const dist = tmp.length();
      heard.push({ id: c.id, dist, pan: dist > 0.01 ? THREE.MathUtils.clamp(tmp.dot(right) / dist, -1, 1) * 0.8 : 0 });
    }
    const depth = Math.max(0, -pos.y);
    audio.update(dt, { depth, above: camera.position.y > 0, rain: wx.rain, nearSurface: 1 - THREE.MathUtils.smoothstep(depth, 0.8, 4), speed: speedK, kick, creatures: heard });
  }

  // ---------- 입력 ----------
  canvas.addEventListener('pointerdown', (e) => {
    if (!active || pointer) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  });
  window.addEventListener('pointermove', (e) => {
    if (!active || !pointer || e.pointerId !== pointer.id) return;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.moved += Math.abs(dx) + Math.abs(dy);
    drag.yaw -= dx * 0.004;
    drag.pitch -= dy * 0.004;
  });
  const endPointer = (e) => {
    if (!pointer || e.pointerId !== pointer.id) return;
    const tapped = pointer.moved < 8 && e.type === 'pointerup';
    pointer = null;
    if (!active) return;
    if (tapped) pickCreature(e.clientX, e.clientY);
    else notifyChange();
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  function pickCreature(x, y) {
    let best = null;
    let bestDist = 90;
    for (const c of creatures) {
      const p = c.model.group.position;
      if (p.distanceTo(pos) > 45) continue;
      tmp.copy(p).project(camera);
      if (tmp.z > 1) continue;
      const d = Math.hypot(((tmp.x + 1) / 2) * window.innerWidth - x, ((1 - tmp.y) / 2) * window.innerHeight - y);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (!best) {
      burstBubbles(x, y);
      return;
    }
    const isNew = !found.has(best.id);
    if (isNew) {
      found.add(best.id);
      saveFound();
      dex.newFound(best.id);
      renderBook();
    } else dex.meet(best.id);
    showCreature(best.id, isNew);
  }

  // 빈 물을 톡 치면 그 자리에서 거품이 보글보글 터지고, 근처 물고기 떼가 화들짝 흩어짐
  const burstRay = new THREE.Raycaster();
  function burstBubbles(x, y) {
    if (!bubbles || camera.position.y > 0) return;
    burstRay.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, 1 - (y / window.innerHeight) * 2), camera);
    const at = burstRay.ray.at(3.2, new THREE.Vector3());
    at.y = THREE.MathUtils.clamp(at.y, floorY(at.x, at.z) + 0.3, SURFACE_Y - 0.4);
    let n = 26;
    for (const b of bubbles.pool) {
      if (!n) break;
      if (b.on) continue;
      n--;
      b.on = true;
      b.p.set(at.x + (Math.random() - 0.5) * 0.5, at.y + (Math.random() - 0.5) * 0.35, at.z + (Math.random() - 0.5) * 0.5);
      b.v = 0.25 + Math.random() * 0.6;
      b.s = 0.015 + Math.random() * 0.05;
      b.ph = Math.random() * 6.28;
      b.side = 0;
    }
    behavior.poke(at);
    audio.burst?.(THREE.MathUtils.clamp((x / window.innerWidth) * 2 - 1, -0.8, 0.8));
  }

  const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'];
  // TV 브라우저는 e.code 가 비어 있기도 해서 방향키는 keyCode 로도 알아봄
  const moveCode = (e) => e.code || { 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' }[e.keyCode] || '';
  window.addEventListener('keydown', (e) => {
    const code = moveCode(e);
    if (dex.isOpen()) return;
    if (!active || e.ctrlKey || e.metaKey || e.altKey || !MOVE_KEYS.includes(code)) return;
    if (e.target?.closest?.('input, textarea, select')) return;
    // 버튼에 초점이 있을 때 스페이스는 버튼을 누르는 키로 남겨 둠
    if (e.code === 'Space' && e.target?.closest?.('button')) return;
    e.preventDefault();
    keysHeld.add(code);
  });
  window.addEventListener('keyup', (e) => {
    if (keysHeld.delete(moveCode(e)) && active) notifyChange();
  });
  window.addEventListener('blur', releaseInput);

  // ---------- 📺 TV 리모컨 (LG webOS·삼성 Tizen 공통, 도구는 tv-remote.js) ----------
  // 리모컨의 기본은 TV 메뉴(tv-remote.js). 여기는 TV 메뉴에서 '화면 버튼 직접 고르기' 를 골랐을 때(remote.free)만:
  // 방향키는 늘 버튼 고르기(헤엄은 자동헤엄이 함), 메뉴는 저절로 숨지 않음(순회 모드는 예외), 숨었을 땐 아무 키나 누르면 다시 뜸.
  // 뒤로·빨강은 tv-remote.js 가 받아 TV 메뉴로. 컬러키: 🟢 순회 모드 · 🟡 날씨 · 🔵 자동헤엄
  let remoteHinted = false;
  function remoteHint() {
    if (remoteHinted) return;
    remoteHinted = true;
    showInfo('📺 화면 버튼 직접 고르기', '방향키로 버튼을 고르고 OK 로 눌러요. 헤엄은 🏊 자동으로 헤엄치기가 해 줘요. 뒤로를 누르면 TV 메뉴로 돌아가요.');
  }
  function remoteDefault(list) {
    const pick = (showMode ? [el.tvBtn, el.uiBtn] : [el.auto, el.tvBtn, el.uiBtn]).find((b) => list.includes(b));
    return pick || list[0];
  }
  function showMenuByRemote() {
    setUiHidden(false);
    idle = 0;
    focusRemote(remoteDefault(remoteTargets()));
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (!active || e.ctrlKey || e.metaKey || e.altKey || dex.isOpen()) return;
      if (e.target?.closest?.('input, textarea, select')) return;
      const k = remoteKey(e);
      if (!k) return;
      if (isTvOnlyKey(k) || looksLikeTv(e)) setRemote(true);
      if (!remote.on || !remote.free || k === 'back' || k === 'esc' || k === 'red') return;
      remoteHint();
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const color = { green: el.tvBtn, yellow: el.weatherBtn, blue: el.auto }[k];
      if (color) {
        consume();
        idle = 0;
        return color.click();
      }
      if (uiHidden) {
        // 숨었을 땐 아무 키나 → 메뉴만 띄움(순회 모드는 계속)
        consume();
        return showMenuByRemote();
      }
      consume();
      idle = 0;
      if (k === 'ok') return pressRemote(remoteTargets(), remoteDefault);
      moveRemote(k, remoteTargets(), remoteDefault);
    },
    true
  );

  hud.querySelectorAll('[data-move]').forEach((btn) => {
    const dir = btn.dataset.move;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (active) touch[dir] = true;
    });
    const release = () => {
      touch[dir] = false;
    };
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(type, release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  function getShareState() {
    const r = (v, n) => Math.round(v * n) / n;
    return { id: site.id, pose: [r(pos.x, 10), r(pos.y, 10), r(pos.z, 10), r(wrapAngle(yaw), 1000), r(pitch, 1000)], weather, show: showMode,
      // 순회 중 만난 친구: 도감 순서대로 한 자리씩(2진수)을 36진수로 줄임
      met: showMode ? site.creatures.reduce((n, c, i) => (tourMet.has(c.id) ? n + 2 ** i : n), 0).toString(36) : '',
      auto: autoSwim && !showMode,
      follow: watch?.pinned ? watch.c.id : '',
      hidden: uiHidden && !showMode
    };
  }

  function restorePose([x, y, z, ry, rp]) {
    if (!active) return;
    const dx = x - AREA.x;
    const dz = z - AREA.z;
    const k = Math.min(1, AREA.r / Math.max(1, Math.hypot(dx, dz)));
    pos.set(AREA.x + dx * k, 0, AREA.z + dz * k);
    pos.y = THREE.MathUtils.clamp(y, Math.min(diverFloor(pos.x, pos.z), HEAD_UP), HEAD_UP);
    yaw = ry;
    pitch = THREE.MathUtils.clamp(rp, -1.45, 1.45);
    snapEye();
    updateCamera(0);
    updateEnvironment();
  }

  // 공유 주소로 들어올 때: 날씨와 순회 모드
  function applyOptions({ weather: w, show, met, auto, follow, hidden } = {}) {
    if (!active) return;
    if (w && WEATHER[w]) setWeather(w, true);
    if (show) {
      setShowMode(true);
      const bits = parseInt(met || '0', 36) || 0;
      site.creatures.forEach((c, i) => {
        if (Math.floor(bits / 2 ** i) % 2) tourMet.add(c.id);
      });
      renderTour();
      return;
    }
    if (auto || follow) setAutoSwim(true);
    pendingFollow = follow || '';
    if (siteModelsReady(site.creatures.map((c) => c.id))) followPending();
    if (hidden) setUiHidden(true);
  }
  // 주소에 적힌 친구 따라가기. 모델을 아직 받는 중이면 다 받은 뒤에
  function followPending() {
    const c = creatures.find((o) => o.id === pendingFollow);
    pendingFollow = '';
    if (c && !showMode) startWatch(c, true);
  }

  return {
    enter,
    exit,
    applyOptions,
    update,
    getShareState,
    restorePose,
    isActive: () => active
  };
}
