// 잠실 롯데월드타워 덧씌우기 모델 (Gemini 청크 city-jamsil-lotte.glb는 그대로 두고, 불러올 때 옛 탑 자리만 감추고 이 탑을 붙임)
// 실제 모습: 555m·123층, 모서리 둥근 네모에서 위로 갈수록 동그래지며 부드럽게 가늘어지는 원뿔꼴.
// 북서(옛 서울)쪽 면과 반대쪽 면에 위아래로 길게 파인 '솔기'가 있고, 그 솔기가 꼭대기 철골 왕관을 두 쪽으로 가름.
// 외벽은 은빛 유리 + 가는 흰 세로 멀리언 + 층마다 흰 띠. 밤엔 왕관이 하얗게, 솔기에 빛줄기, 꼭대기에 빨간 항공등.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { envCube, setEnvNight } from './landmark-models.js?v=377';
import { attachLocalReflection } from './local-reflection.js?v=377';

// 서울 좌표(N서울타워 원점, m): Gemini 청크와 같은 자리·방향
export const LOTTE = { x: 10085, z: 4305, baseY: -16.9, rotY: 0.32, height: 555 };
const W0 = 36; // 바닥 반폭 (약 72m)
const H = LOTTE.height;
const CROWN_Z = 470; // 이 높이부터 왕관이 둘로 갈라짐
const BODY_TOP = 504; // 유리 몸통(전망대 층 포함)이 끝나는 높이. 그 위는 두 쪽 날개뿐
const FLOOR_H = 4.3;
// 왕관 안쪽(전망대 층) 몸통 반폭: 왕관 껍데기보다 살짝 안쪽
const bodyW = (z) => halfW(z / H) * (z <= CROWN_Z ? 1 : (1 - 0.18 * ((z - CROWN_Z) / (H - CROWN_Z))) * 0.975);

// 높이 t(0~1)에서의 반폭: 아래는 거의 곧게, 위로 갈수록 빨리 가늘어지는 볼록한 선
const halfW = (t) => W0 * (1 - 0.7 * Math.pow(t, 1.55));
// 모서리 둥글기: 아래 0.28 → 위 0.62 (점점 원에 가까워짐)
const roundK = (t) => 0.28 + 0.34 * t;

// 둥근 네모 둘레의 점 (각 a 방향, 반폭 w, 둥글기 k) — 초타원 형태
function planPoint(a, w, k, out) {
  const n = 5.2 - 3.0 * THREE.MathUtils.clamp((k - 0.28) / 0.34, 0, 1); // 아래 5.2(둥근 네모) → 위 2.2(거의 원)
  const c = Math.cos(a);
  const s = Math.sin(a);
  const r = w / Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), 1 / n);
  out.x = c * r;
  out.y = s * r;
  return out;
}

// 솔기: +X·-X 면 가운데(각 0, π)를 따라 안쪽으로 파인 홈
const SEAM_HALF = 0.05; // 각 폭(rad) — 반폭 36m 기준 약 3.6m
const SEAM_DEPTH = 1.6;
function seamCut(a) {
  const d0 = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  const d = Math.min(d0, Math.PI - d0);
  if (d > SEAM_HALF * 1.6) return 0;
  const u = d / (SEAM_HALF * 1.6);
  return SEAM_DEPTH * (1 - u * u) * (u < 0.62 ? 1 : (1 - (u - 0.62) / 0.38));
}

let facadeTex = null;
let facadeNight = null;
let latticeTex = null;

// 외벽 무늬 한 장 = 가로 18m(멀리언 12칸) × 세로 8개 층
function makeFacadeTextures() {
  if (facadeTex) return;
  const W = 512;
  const Hh = 512;
  const cols = 12;
  const rows = 8;
  const day = document.createElement('canvas');
  day.width = W;
  day.height = Hh;
  const g = day.getContext('2d');
  // 은빛 유리 (아래→위로 하늘이 비치는 듯 살짝 밝아짐)
  const grd = g.createLinearGradient(0, Hh, 0, 0);
  grd.addColorStop(0, '#6f8394');
  grd.addColorStop(1, '#8396a6');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, Hh);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cw = W / cols;
  const rh = Hh / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const l = 44 + rnd() * 9;
      g.fillStyle = `hsl(${204 + rnd() * 8}, ${16 + rnd() * 8}%, ${l}%)`;
      g.fillRect(c * cw + 2, r * rh + 7, cw - 4, rh - 12);
      // 유리 속 블라인드·실내 어둠 얼룩
      if (rnd() < 0.35) {
        g.fillStyle = `rgba(60, 74, 90, ${0.12 + rnd() * 0.18})`;
        g.fillRect(c * cw + 2, r * rh + 7, cw - 4, (rh - 12) * (0.3 + rnd() * 0.5));
      }
    }
    // 층 사이 흰 띠 (스팬드럴)
    g.fillStyle = '#c9d3da';
    g.fillRect(0, r * rh, W, 5);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(0, r * rh + 6, W, 1.5);
  }
  // 가는 흰 세로 멀리언
  for (let c = 0; c <= cols; c++) {
    g.fillStyle = '#d6dde2';
    g.fillRect(c * cw - 1.2, 0, 2.4, Hh);
  }
  facadeTex = new THREE.CanvasTexture(day);
  facadeTex.colorSpace = THREE.SRGBColorSpace;
  facadeTex.wrapS = facadeTex.wrapT = THREE.RepeatWrapping;
  facadeTex.anisotropy = 8;
  facadeTex.userData.sharedTex = true;

  // 밤 창 불빛: 사무실 흰빛·호텔 주황빛, 꺼진 창 섞임
  const night = document.createElement('canvas');
  night.width = W;
  night.height = Hh;
  const n = night.getContext('2d');
  n.fillStyle = '#000';
  n.fillRect(0, 0, W, Hh);
  seed = 99;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = rnd();
      if (v < 0.42) continue;
      const warm = rnd() < 0.4;
      const a = 0.35 + rnd() * 0.65;
      n.fillStyle = warm ? `rgba(255, 196, 120, ${a})` : `rgba(220, 232, 255, ${a})`;
      n.fillRect(c * cw + 3, r * rh + 8, cw - 6, rh - 14);
    }
  }
  facadeNight = new THREE.CanvasTexture(night);
  facadeNight.colorSpace = THREE.SRGBColorSpace;
  facadeNight.wrapS = facadeNight.wrapT = THREE.RepeatWrapping;
  facadeNight.userData.sharedTex = true;

  // 왕관 철골 격자 (마름모 대각 격자, 빈 칸은 투명)
  const lat = document.createElement('canvas');
  lat.width = lat.height = 256;
  const q = lat.getContext('2d');
  q.clearRect(0, 0, 256, 256);
  q.strokeStyle = '#eef2f5';
  q.lineWidth = 16;
  q.beginPath();
  q.moveTo(0, 0); q.lineTo(256, 256);
  q.moveTo(256, 0); q.lineTo(0, 256);
  q.stroke();
  q.lineWidth = 6;
  q.beginPath();
  q.moveTo(0, 128); q.lineTo(256, 128);
  q.stroke();
  latticeTex = new THREE.CanvasTexture(lat);
  latticeTex.colorSpace = THREE.SRGBColorSpace;
  latticeTex.wrapS = latticeTex.wrapT = THREE.RepeatWrapping;
  latticeTex.anisotropy = 8;
  latticeTex.userData.sharedTex = true;
}

// 환경맵이 없는 도시 장면이라, 유리에 하늘이 비치는 느낌을 셰이더로 흉내 냄 (밤엔 줄어듦)
function addSkyReflection(mat, uniforms, strength) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLtNight = uniforms.uLtNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLtW;\nvarying vec3 vLtN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvLtW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLtN = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLtNight;\nvarying vec3 vLtW;\nvarying vec3 vLtN;')
      .replace(
        '#include <opaque_fragment>',
        `vec3 ltV = normalize(vLtW - cameraPosition);
        vec3 ltR = reflect(ltV, normalize(vLtN));
        float ltUp = clamp(ltR.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 ltSkyDay = mix(vec3(0.78, 0.84, 0.88), vec3(0.42, 0.62, 0.86), smoothstep(0.45, 0.95, ltUp));
        ltSkyDay = mix(vec3(0.36, 0.40, 0.42), ltSkyDay, smoothstep(0.3, 0.5, ltUp));
        vec3 ltSkyNight = mix(vec3(0.03, 0.04, 0.07), vec3(0.06, 0.09, 0.16), ltUp);
        float ltFres = 0.25 + 0.75 * pow(1.0 - abs(dot(-ltV, normalize(vLtN))), 3.0);
        outgoingLight = mix(outgoingLight, mix(ltSkyDay, ltSkyNight, uLtNight), ltFres * ${strength.toFixed(2)});
        #include <opaque_fragment>`
      );
  };
}

// 둥근 네모 단면을 높이별로 쌓아 유리 몸통 만들기 (솔기 홈 포함)
function buildBody(uniforms) {
  const SEG = 128;
  const levels = [];
  for (let z = 0; z <= CROWN_Z; z += FLOOR_H * 2) levels.push(z);
  for (const z of [CROWN_Z, CROWN_Z + 0.4, 479, 488, 496, BODY_TOP]) if (levels[levels.length - 1] < z) levels.push(z);
  const pos = [];
  const uv = [];
  const idx = [];
  const p = new THREE.Vector2();
  for (let li = 0; li < levels.length; li++) {
    const z = levels[li];
    const t = z / H;
    const w = bodyW(z);
    const k = roundK(t);
    let perim = 0;
    let prev = null;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      planPoint(a, w, k, p);
      const cut = seamCut(a);
      const len = Math.hypot(p.x, p.y);
      const x = p.x * (1 - cut / len);
      const y = p.y * (1 - cut / len);
      if (prev) perim += Math.hypot(x - prev[0], y - prev[1]);
      prev = [x, y];
      pos.push(x, z, -y);
      uv.push(perim / 18, z / (FLOOR_H * 8));
    }
  }
  const row = SEG + 1;
  for (let li = 0; li < levels.length - 1; li++) {
    for (let i = 0; i < SEG; i++) {
      const a = li * row + i;
      const b = a + row;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    emissiveMap: facadeNight,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0,
    roughness: 0.32,
    metalness: 0.25
  });
  addSkyReflection(mat, uniforms, 0.42);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // 몸통 윗면 뚜껑: 왕관 틈으로 몸통 속이 까맣게 뚫려 보이던 고리 막기
  const capPos = [0, BODY_TOP - 0.2, 0];
  const top = (levels.length - 1) * row;
  for (let i = 0; i <= SEG; i++) capPos.push(pos[(top + i) * 3], BODY_TOP - 0.2, pos[(top + i) * 3 + 2]);
  const capIdx = [];
  for (let i = 1; i <= SEG; i++) capIdx.push(0, i, i + 1);
  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
  capGeo.setIndex(capIdx);
  capGeo.computeVertexNormals();
  const cap = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: 0x8e9ba6, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }));
  mesh.add(cap);
  return { mesh, mat };
}

// 솔기 빛줄기: 홈 바닥을 따라 아래에서 왕관 끝까지 (낮엔 은색 금속 띠, 밤엔 하얗게 빛남)
function buildSeamLines() {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xc7d3dc, toneMapped: false });
  const tubes = [];
  for (const side of [0, Math.PI]) {
    const pts = [];
    for (let z = 0; z <= BODY_TOP; z += FLOOR_H * 2) {
      const r = bodyW(z) - SEAM_DEPTH + 0.05;
      pts.push(new THREE.Vector3(Math.cos(side) * r, z, -Math.sin(side) * r));
    }
    tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.45, 5, false));
  }
  // 두 줄을 한 메시로 (그리기 호출 줄이기)
  group.add(new THREE.Mesh(mergeGeometries(tubes), mat));
  return { group, mat };
}

// 꼭대기 왕관: 솔기 면(z=0)을 경계로 두 쪽으로 갈라진 철골 격자 등불
function buildCrown(uniforms) {
  const group = new THREE.Group();
  const SEG = 48;
  const latMat = new THREE.MeshStandardMaterial({
    map: latticeTex,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    color: 0xf3f6f8,
    roughness: 0.45,
    metalness: 0.4,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: latticeTex,
    emissiveIntensity: 0
  });
  const glassMat = new THREE.MeshStandardMaterial({
    name: 'LotteCrownGlass',
    color: 0x9fb3c2,
    roughness: 0.2,
    metalness: 0.3,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0xdce8ff),
    emissiveIntensity: 0,
    depthWrite: false
  });
  addSkyReflection(glassMat, uniforms, 0.5);
  const innerMat = new THREE.MeshStandardMaterial({ color: 0xa9bac6, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide, emissive: new THREE.Color(0xdce8ff), emissiveIntensity: 0 });
  const p = new THREE.Vector2();
  for (const side of [1, -1]) {
    // 각 쪽 반원 단면: 솔기 쪽 가장자리가 위로 갈수록 벌어지며 끝은 뾰족하게
    const levels = 14;
    const glassPos = [];
    const latPos = [];
    const uvs = [];
    const idx = [];
    for (let li = 0; li <= levels; li++) {
      const u = li / levels;
      // 두 쪽 사이 틈은 위로 갈수록 벌어짐
      const gap = 1.5 + 9 * u * u;
      for (let i = 0; i <= SEG; i++) {
        const al = (i / SEG) * Math.PI; // 반쪽 안에서의 각 (0, π = 솔기 쪽 끝)
        const a = (side > 0 ? 0 : Math.PI) + al;
        // 끝선은 비스듬히: 반쪽 가운데가 가장 높고(555m) 솔기 쪽 끝은 30m 낮음 → 멀리서 뾰족한 두 날
        const top = H - 30 * (1 - Math.sin(al));
        const z = CROWN_Z + u * (top - CROWN_Z);
        const t = z / H;
        // 몸통 선을 이어 가늘어지되 끝 폭도 꽤 남김
        const w = halfW(t) * (1 - 0.18 * u);
        planPoint(a, w, roundK(t), p);
        let y = p.y;
        if (side > 0) y = Math.max(y, gap / 2);
        else y = Math.min(y, -gap / 2);
        // 끝으로 갈수록 바깥 테두리가 안쪽으로 모여 날 모양
        const x = p.x;
        glassPos.push(x, z, -y);
        latPos.push(x * 1.012, z, -y * 1.012);
        uvs.push((i / SEG) * 9, u * 7);
      }
    }
    const row = SEG + 1;
    for (let li = 0; li < levels; li++) {
      for (let i = 0; i < SEG; i++) {
        const a = li * row + i;
        const b = a + row;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    // 유리면은 유리 몸통 위쪽(서울스카이 전망대 높이)까지만, 그 위는 철골 격자만
    const glassGeo = new THREE.BufferGeometry();
    glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(glassPos, 3));
    glassGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const gIdx = [];
    // 유리는 끝까지: 철골만 남기면 멀리서 끝이 조각나 보임
    for (let li = 0; li < levels; li++) {
      for (let i = 0; i < SEG; i++) {
        const a = li * row + i;
        const b = a + row;
        gIdx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    glassGeo.setIndex(gIdx);
    glassGeo.computeVertexNormals();
    group.add(new THREE.Mesh(glassGeo, glassMat));
    // 두 날개가 마주 보는 안쪽 면: 비워 두면 솔기 쪽 두 면이 뚫려 속이 보임
    const inPos = [];
    const inIdx = [];
    const IN = 12;
    for (let li = 0; li <= levels; li++) {
      const e0 = li * row * 3;
      const e1 = (li * row + SEG) * 3;
      const mid = (li * row + SEG / 2) * 3;
      for (let i = 0; i <= IN; i++) {
        const f = i / IN;
        const bow = Math.sin(f * Math.PI); // 위 가장자리가 바깥 면 곡선을 따라 가운데가 높음
        inPos.push(
          glassPos[e0] + (glassPos[e1] - glassPos[e0]) * f,
          glassPos[e0 + 1] + (glassPos[mid + 1] - glassPos[e0 + 1]) * bow,
          glassPos[e0 + 2] + (glassPos[mid + 2] - glassPos[e0 + 2]) * bow * 0.35 * (li / levels)
        );
        if (li < levels && i < IN) {
          const a = li * (IN + 1) + i;
          const b = a + IN + 1;
          inIdx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    const inGeo = new THREE.BufferGeometry();
    inGeo.setAttribute('position', new THREE.Float32BufferAttribute(inPos, 3));
    inGeo.setIndex(inIdx);
    inGeo.computeVertexNormals();
    group.add(new THREE.Mesh(inGeo, innerMat));
    const latGeo = new THREE.BufferGeometry();
    latGeo.setAttribute('position', new THREE.Float32BufferAttribute(latPos, 3));
    latGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    latGeo.setIndex(idx);
    latGeo.computeVertexNormals();
    const lat = new THREE.Mesh(latGeo, latMat);
    lat.castShadow = true;
    group.add(lat);
  }
  return { group, latMat, glassMat, innerMat };
}

// 바닥 둘레 화강석 기단 + 입구 캐노피
function buildPodium() {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfcac2, roughness: 0.75 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(W0 + 4.5, W0 + 6, 12, 48), stone);
  base.position.y = 4;
  base.receiveShadow = true;
  group.add(base);
  const lobbyMat = new THREE.MeshStandardMaterial({ color: 0x6d8496, roughness: 0.2, metalness: 0.4, emissive: new THREE.Color(0xffe2b8), emissiveIntensity: 0 });
  const canopies = [];
  const lobbies = [];
  for (const a of [Math.PI / 2, -Math.PI / 2]) {
    canopies.push(new THREE.BoxGeometry(26, 1.2, 14).rotateY(a).translate(Math.cos(a) * (W0 + 9), 11, -Math.sin(a) * (W0 + 9)));
    lobbies.push(new THREE.BoxGeometry(22, 9, 0.6).rotateY(a + Math.PI / 2).translate(Math.cos(a) * (W0 + 6.4), 5.5, -Math.sin(a) * (W0 + 6.4)));
  }
  group.add(new THREE.Mesh(mergeGeometries(canopies), stone));
  group.add(new THREE.Mesh(mergeGeometries(lobbies), lobbyMat));
  return { group, lobbyMat };
}

export function buildLotteTower() {
  makeFacadeTextures();
  const uniforms = { uLtNight: { value: 0 } };
  const root = new THREE.Group();
  root.name = 'LotteWorldTower_Overlay';
  root.position.set(LOTTE.x, LOTTE.baseY, LOTTE.z);
  root.rotation.y = LOTTE.rotY;

  const body = buildBody(uniforms);
  root.add(body.mesh);
  const seams = buildSeamLines();
  root.add(seams.group);
  const crown = buildCrown(uniforms);
  root.add(crown.group);
  const podium = buildPodium();
  root.add(podium.group);

  // 빨간 항공등: 왕관 두 끝 + 중간 높이 네 귀퉁이
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false });
  // 등 10개를 한 메시로 (켜고 끄기도 한 번에)
  const redGeos = [];
  // 반쪽 가운데 꼭짓점(각 π/2) 바깥 끝
  const tipR = halfW(1) * 0.82 * 0.97;
  for (const s of [1, -1]) redGeos.push(new THREE.SphereGeometry(1.3, 10, 8).translate(0, H + 0.8, -s * tipR));
  for (const z of [180, 340]) {
    const w = halfW(z / H) + 0.6;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      redGeos.push(new THREE.SphereGeometry(0.9, 8, 6).translate(Math.cos(a) * w * 0.9, z, -Math.sin(a) * w * 0.9));
    }
  }
  const redMesh = new THREE.Mesh(mergeGeometries(redGeos), redMat);
  root.add(redMesh);
  const reds = [redMesh];

  // 왕관 유리·철골·기단에 하늘 반사 (몸통 유리는 자체 반사 셰이더가 있음)
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.lotteOverlay = true;
    const m = o.material;
    if (!m || !m.isMeshStandardMaterial || m === body.mat || m.envMap) return;
    m.envMap = envCube();
    m.envMapIntensity = m === crown.glassMat ? 1.2 : 0.45;
    m.userData.envBase = m.envMapIntensity;
    m.needsUpdate = true;
  });

  const crownRefl = attachLocalReflection(root, {
    center: new THREE.Vector3(0, 480, 0),
    match: (m) => m.name === 'LotteCrownGlass',
    intensity: () => 1.15,
    size: 128,
    maxDist: 2800
  });

  let night = 0;
  let time = 0;
  const seamDay = new THREE.Color(0xc7d3dc);
  const seamNight = new THREE.Color(0xf4f8ff);
  function setNight(b) {
    night = THREE.MathUtils.clamp(b, 0, 1);
    crownRefl.invalidate(night);
    const lit = THREE.MathUtils.smoothstep(night, 0.3, 0.85);
    uniforms.uLtNight.value = night;
    body.mat.emissiveIntensity = 0.75 * lit;
    crown.latMat.emissiveIntensity = 1.15 * lit;
    crown.glassMat.emissiveIntensity = 0.6 * lit;
    crown.innerMat.emissiveIntensity = 0.45 * lit;
    podium.lobbyMat.emissiveIntensity = 1.1 * lit;
    seams.mat.color.copy(seamDay).lerp(seamNight, lit).multiplyScalar(1 + 1.4 * lit);
    setEnvNight(root, night);
  }
  function tick(dt) {
    time += dt;
    const on = Math.sin(time * Math.PI * 1.0) > 0.2; // 약 1초 주기 깜빡임
    // 낮엔 몸통에 빨간 점처럼 보여 어색해서 밤에만 깜빡임
    for (const m of reds) m.visible = on && night > 0.15;
  }
  setNight(0);
  return { root, setNight, tick };
}

// 청크 안의 옛 롯데타워(+기단) 삼각형만 감춤: 탑 축에서 반경 44m 안, 땅(-18m) 위쪽
// Gemini GLB 파일은 건드리지 않고, 화면에 불러온 사본의 인덱스만 고침
export function hideOldLotteTower(model) {
  model.updateMatrixWorld(true);
  const modelInv = model.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  const R2 = 44 * 44;
  const R2L = 95 * 95; // 옛 탑 다리·유리 조각(기단 네 귀퉁이)까지
  let removed = 0;
  model.traverse((o) => {
    if (!o.isMesh || o.userData.lotteOverlay) return;
    const nm = `${o.name} ${o.parent ? o.parent.name : ''}`;
    if (!/Landmarks|Bldgs|Roofs/.test(nm)) return;
    // 일반 건물·지붕은 옆 롯데월드몰에 구멍이 나지 않게 높은 부분(탑에 겹친 30m 위)만
    const isLm = /Landmarks/.test(nm);
    const minY = isLm ? LOTTE.baseY - 1.5 : LOTTE.baseY + 30;
    const geo = o.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const rel = modelInv.clone().multiply(o.matrixWorld);
    const RR = isLm ? R2L : R2;
    const index = geo.getIndex();
    const tri = index ? index.count / 3 : pos.count / 3;
    const keep = [];
    const getI = (k) => (index ? index.getX(k) : k);
    for (let t = 0; t < tri; t++) {
      const a = getI(t * 3);
      const b = getI(t * 3 + 1);
      const c = getI(t * 3 + 2);
      v.set(
        (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3,
        (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3,
        (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3
      ).applyMatrix4(rel);
      const dx = v.x - LOTTE.x;
      const dz = v.z - LOTTE.z;
      if (dx * dx + dz * dz < RR && v.y > minY) {
        removed++;
        continue;
      }
      keep.push(a, b, c);
    }
    if (keep.length / 3 === tri) return;
    // 지우고 남은 명소 조각이 몇 개뿐이고 탑 자리에 걸치면 통째로 감춤
    // (옛 탑과 같은 은색 재질의 209×144m 상자 등: 삼각형 일부만 남아 탑 밑동에 커다란 쐐기처럼 보였음)
    if (isLm && keep.length / 3 <= 40) {
      let near = false;
      for (let k = 0; k < keep.length && !near; k += 3) {
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let q = 0; q < 3; q++) {
          v.set(pos.getX(keep[k + q]), pos.getY(keep[k + q]), pos.getZ(keep[k + q])).applyMatrix4(rel);
          x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
        }
        const nx = THREE.MathUtils.clamp(LOTTE.x, x0, x1);
        const nz = THREE.MathUtils.clamp(LOTTE.z, z0, z1);
        if (Math.hypot(nx - LOTTE.x, nz - LOTTE.z) < 95) near = true;
      }
      if (near) {
        o.visible = false;
        removed += keep.length / 3;
        return;
      }
    }
    // 여러 재질 묶음(groups)이 있으면 묶음별로 다시 계산
    if (geo.groups && geo.groups.length > 1 && index) {
      const newIdx = [];
      const newGroups = [];
      for (const gr of geo.groups) {
        const start = newIdx.length;
        for (let k = gr.start; k < gr.start + gr.count; k += 3) {
          const a = index.getX(k), b = index.getX(k + 1), c = index.getX(k + 2);
          v.set((pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3, (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3).applyMatrix4(rel);
          const dx = v.x - LOTTE.x;
          const dz = v.z - LOTTE.z;
          if (dx * dx + dz * dz < RR && v.y > minY) continue;
          newIdx.push(a, b, c);
        }
        newGroups.push({ start, count: newIdx.length - start, materialIndex: gr.materialIndex });
      }
      geo.setIndex(newIdx);
      geo.clearGroups();
      for (const gr of newGroups) geo.addGroup(gr.start, gr.count, gr.materialIndex);
    } else {
      geo.setIndex(keep);
    }
  });
  return removed;
}
