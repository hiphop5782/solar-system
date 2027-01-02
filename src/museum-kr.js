// 국립중앙박물관 (용산, 2005) 덧씌우기 (클로드)
// 청크(city-museum-ichon) 의 흰 상자 두 개를 지우고 실제 모습을 본떠 다시 지음:
//   · 동서로 길게 누운 베이지 화강석 건물 (서쪽 교육·공연동 / 동쪽 전시동)
//   · 두 동 사이 비워 둔 '열린마당' — 남쪽 거울못에서 넓은 계단으로 올라가고, 사이로 남산이 보임
//   · 한옥 처마처럼 얇고 길게 내민 평지붕 + 그 아래 들어간 유리 띠(지붕이 떠 있는 듯 보임)
//   · 전시동 지붕 한가운데 길게 난 유리 천창('역사의 길')
//   · 거울못 위 청자정(청자빛 기와 정자)
// 좌표 = 청크 좌표(m, N서울타워 원점, z 남쪽+). 땅 높이 약 -7.2.
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LITE = TV_BROWSER;
const G = -7.2; // 땅
const Z_N = 2998; // 북쪽 벽
const Z_S = 3060; // 남쪽 벽
const X_W = -846; // 서쪽 끝
const X_E = -478; // 동쪽 끝
const GAP_W = -738; // 열린마당 서쪽
const GAP_E = -676; // 열린마당 동쪽
const TERRACE = G + 4.2; // 건물이 올라앉은 기단 윗면
const BODY_TOP = G + 29.5; // 돌 벽 위
const GLASS_TOP = G + 34.0; // 유리 띠 위 = 지붕 아래
const ROOF_T = 1.6;

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function stoneMat(name, color, key, uNight) {
  const m = new THREE.MeshStandardMaterial({ name, color, roughness: 0.82, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLP = position;\n  vLN = normal;');
    sh.fragmentShader = 'varying vec3 vLP;\nvarying vec3 vLN;\nuniform float uNight;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        // 화강석 판: 가로 줄눈 1.5m, 세로 줄눈 3m(줄마다 반 칸 엇갈림), 판마다 조금씩 다른 색
        float u = abs(vLN.x) > abs(vLN.z) ? vLP.z : vLP.x;
        float row = floor(vLP.y / 1.5);
        float uu = u / 3.0 + mod(row, 2.0) * 0.5;
        float jy = smoothstep(0.93, 0.97, fract(vLP.y / 1.5));
        float jx = smoothstep(0.965, 0.99, fract(uu));
        float aa = clamp(1.0 - fwidth(vLP.y) * 0.9, 0.0, 1.0);
        float joint = max(jy, jx) * aa * step(abs(vLN.y), 0.5);
        float slab = fract(sin(dot(vec2(floor(uu), row), vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= (0.93 + 0.1 * slab) * (1.0 - 0.28 * joint);
        // 아래쪽 비 얼룩 살짝
        diffuseColor.rgb *= 1.0 - 0.06 * smoothstep(${(G + 6).toFixed(1)}, ${G.toFixed(1)}, vLP.y);
      }`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

export function clearOldMuseum(model, cutTriangles) {
  // 옛 흰 상자·검은 지붕·가운데 다리만 (앞마당 판·거울못 물은 남김)
  cutTriangles(model, /Landmarks/, (x, y, z) => x > -860 && x < -465 && z > 2990 && z < 3070 && y > -6.6);
  cutTriangles(model, /Landmarks/, (x, y, z) => x > -860 && x < -465 && z > 2990 && z < 3066 && y < -6.6 && y > -7.6 && Math.abs(z - 3061) < 1.2);
  // 앞마당·거울못 자리에 지도에서 잘못 들어온 낮은 건물 (실제로는 빈 광장)
  cutTriangles(model, /Bldgs|Roofs/, (x, y, z) => x > -850 && x < -470 && z > 2985 && z < 3240);
}

export function buildMuseum() {
  const root = new THREE.Group();
  root.name = 'MuseumKrHero';
  const uNight = { value: 0 };
  const granite = stoneMat('MuseumGranite', '#d9d1c3', 'museum-granite-v1', uNight);
  const graniteDark = stoneMat('MuseumGraniteBase', '#a9a194', 'museum-granite-base-v1', uNight);
  const roofMat = new THREE.MeshStandardMaterial({ name: 'MuseumRoof', color: '#6e6c69', roughness: 0.55, metalness: 0.35 });
  const roofTop = new THREE.MeshStandardMaterial({ name: 'MuseumRoofTop', color: '#8a8780', roughness: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ name: 'MuseumGlass', color: '#3c4d58', roughness: 0.06, metalness: 0.9, emissive: '#ffcf8a', emissiveIntensity: 0 });
  const skyGlass = new THREE.MeshStandardMaterial({ name: 'MuseumSkylightGlass', color: '#9fb6c2', roughness: 0.05, metalness: 0.8, emissive: '#ffd9a0', emissiveIntensity: 0 });
  const mullMat = new THREE.MeshStandardMaterial({ name: 'MuseumMullion', color: '#4a4a4a', roughness: 0.5, metalness: 0.6 });

  const stone = [];
  const stoneBase = [];
  const glassG = [];
  const mull = [];
  const roofG = [];
  const roofTopG = [];

  // 기단: 건물 전체를 받치는 낮은 돌 단 (남쪽으로 조금 더 나옴)
  stoneBase.push(box(X_E - X_W + 16, TERRACE - G, Z_S - Z_N + 22, (X_W + X_E) / 2, (G + TERRACE) / 2, (Z_N + Z_S) / 2 + 4));

  // 두 동: 돌 몸통 + 아래층 들어간 유리 로비 + 위 유리 띠
  const wing = (x0, x1, lobbySouth) => {
    const w = x1 - x0, cx = (x0 + x1) / 2, d = Z_S - Z_N, cz = (Z_N + Z_S) / 2;
    const lobbyTop = TERRACE + 6;
    // 1층: 남쪽은 유리로 2.5m 들어가 있음
    const inset = lobbySouth ? 2.5 : 0;
    stone.push(box(w, lobbyTop - TERRACE, d - inset, cx, (TERRACE + lobbyTop) / 2, cz - inset / 2));
    if (lobbySouth) {
      glassG.push(box(w - 2, lobbyTop - TERRACE - 0.4, 0.3, cx, (TERRACE + lobbyTop) / 2, Z_S - inset + 0.2));
      for (let x = x0 + 4; x < x1 - 2; x += 6) mull.push(box(0.35, lobbyTop - TERRACE, 0.5, x, (TERRACE + lobbyTop) / 2, Z_S - inset + 0.4));
    }
    // 2층~ 돌 몸통
    stone.push(box(w, BODY_TOP - lobbyTop, d, cx, (lobbyTop + BODY_TOP) / 2, cz));
    // 지붕 밑 유리 띠: 1.8m 들어가 있어서 지붕이 떠 보임
    const gi = 1.8;
    glassG.push(box(w - gi * 2, GLASS_TOP - BODY_TOP, d - gi * 2, cx, (BODY_TOP + GLASS_TOP) / 2, cz));
    for (let x = x0 + gi + 3; x < x1 - gi; x += 4.5) {
      mull.push(box(0.25, GLASS_TOP - BODY_TOP, 0.25, x, (BODY_TOP + GLASS_TOP) / 2, Z_S - gi));
      mull.push(box(0.25, GLASS_TOP - BODY_TOP, 0.25, x, (BODY_TOP + GLASS_TOP) / 2, Z_N + gi));
    }
    // 돌 벽 위 가는 처마돌 띠
    stone.push(box(w + 0.6, 0.6, d + 0.6, cx, BODY_TOP + 0.3, cz));
  };
  wing(X_W, GAP_W, true);
  wing(GAP_E, X_E, true);

  // 전시동 남쪽 벽: 길게 파인 세로 틈 창 몇 줄 (돌 벽에 깊이감)
  for (let x = GAP_E + 18; x < X_E - 10; x += 22) {
    glassG.push(box(1.6, 14, 0.3, x, TERRACE + 15, Z_S + 0.05));
    stone.push(box(0.5, 14.6, 1.2, x - 1.05, TERRACE + 15, Z_S + 0.5), box(0.5, 14.6, 1.2, x + 1.05, TERRACE + 15, Z_S + 0.5));
  }
  // 서쪽 동 남쪽 벽: 큰 정사각 유리 하나 (극장 로비)
  glassG.push(box(28, 12, 0.3, (X_W + GAP_W) / 2 + 10, TERRACE + 14, Z_S + 0.05));
  // 북쪽 벽: 줄지은 작은 창
  for (let x = X_W + 8; x < X_E - 6; x += 9) {
    if (x > GAP_W - 2 && x < GAP_E + 2) continue;
    glassG.push(box(2.2, 2.6, 0.3, x, TERRACE + 12, Z_N - 0.05), box(2.2, 2.6, 0.3, x, TERRACE + 19, Z_N - 0.05));
  }

  // 열린마당: 두 동 사이 바닥 + 남쪽 큰 계단 (기단 위로 한 번 더, 6단 묶음)
  const gapW = GAP_E - GAP_W, gapC = (GAP_W + GAP_E) / 2;
  stoneBase.push(box(gapW, 1.2, Z_S - Z_N + 8, gapC, TERRACE + 0.6, (Z_N + Z_S) / 2 - 4));
  const stairs = 14;
  for (let k = 0; k < stairs; k++) {
    const h = ((TERRACE + 1.2 - G) * (k + 1)) / stairs;
    const depth = 1.2;
    stoneBase.push(box(gapW - 6, h, depth, gapC, G + h / 2, Z_S + 15 - k * depth));
  }
  // 계단 양옆 낮은 돌난간
  stone.push(box(1.2, 1.4, 18, GAP_W + 2.4, TERRACE + 0.7, Z_S + 6), box(1.2, 1.4, 18, GAP_E - 2.4, TERRACE + 0.7, Z_S + 6));

  // 지붕: 얇은 판이 두 동과 열린마당 위를 통째로 덮고 남쪽으로 9m, 다른 쪽 4m 내밈 (처마)
  const rx0 = X_W - 4, rx1 = X_E + 4, rz0 = Z_N - 4, rz1 = Z_S + 9;
  roofG.push(box(rx1 - rx0, ROOF_T, rz1 - rz0, (rx0 + rx1) / 2, GLASS_TOP + ROOF_T / 2, (rz0 + rz1) / 2));
  roofTopG.push(box(rx1 - rx0 - 1.2, 0.2, rz1 - rz0 - 1.2, (rx0 + rx1) / 2, GLASS_TOP + ROOF_T + 0.1, (rz0 + rz1) / 2));
  // 열린마당 위 지붕을 받치는 가는 기둥 넷 (북쪽)
  for (const x of [GAP_W + 12, gapC - 8, gapC + 8, GAP_E - 12]) {
    mull.push(new THREE.CylinderGeometry(0.7, 0.7, GLASS_TOP - TERRACE - 1.2, 12).translate(x, (TERRACE + 1.2 + GLASS_TOP) / 2, Z_N + 6));
  }
  // 전시동 지붕 가운데 유리 천창 '역사의 길' + 옥상 설비 조금
  const sky = new THREE.Mesh(box(X_E - GAP_E - 24, 1.4, 9, (GAP_E + X_E) / 2, GLASS_TOP + ROOF_T + 0.7, (Z_N + Z_S) / 2), skyGlass);
  sky.name = 'MuseumSkylight';
  roofTopG.push(box(14, 2.4, 8, X_W + 40, GLASS_TOP + ROOF_T + 1.2, Z_N + 12), box(10, 2.4, 6, X_E - 30, GLASS_TOP + ROOF_T + 1.2, Z_N + 10));

  const add = (geos, mat, name) => {
    if (!geos.length) return null;
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.name = name;
    root.add(m);
    return m;
  };
  add(stone, granite, 'MuseumStone');
  add(stoneBase, graniteDark, 'MuseumBase');
  add(glassG, glass, 'MuseumGlassBands');
  add(mull, mullMat, 'MuseumMullions');
  add(roofG, roofMat, 'MuseumRoof');
  add(roofTopG, roofTop, 'MuseumRoofTop');
  root.add(sky);

  // 앞마당 판(-803~-523, 3079~3159)과 거울못(-826~-696, 3136~3222)은 비탈 위에 떠 있어서 둘레에 돌 축대를 내림
  const wall = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const g = new THREE.BoxGeometry(len, 20, 1.2);
    g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
    g.translate((x0 + x1) / 2, G + 0.2 - 10, (z0 + z1) / 2);
    stoneBase2.push(g);
  };
  const stoneBase2 = [];
  wall(-803, 3159.6, -696, 3159.6); // 앞마당 남쪽 (거울못 동쪽까지)
  wall(-696, 3159.6, -523, 3159.6);
  wall(-522.4, 3079, -522.4, 3159.6); // 앞마당 동쪽
  wall(-826.6, 3136, -826.6, 3222.6); // 거울못 서·남·동
  wall(-826.6, 3222.6, -695.4, 3222.6);
  wall(-695.4, 3159.6, -695.4, 3222.6);
  wall(-803.6, 3066, -803.6, 3136); // 앞마당 서쪽
  // 축대 위 돌 난간 띠
  for (const [x0, z0, x1, z1] of [[-826.6, 3222.6, -695.4, 3222.6], [-695.4, 3159.6, -523, 3159.6]]) {
    stoneBase2.push(box(Math.abs(x1 - x0) || 1.4, 0.9, Math.abs(z1 - z0) || 1.4, (x0 + x1) / 2, G + 0.65, (z0 + z1) / 2));
  }
  root.add(new THREE.Mesh(mergeGeometries(stoneBase2), graniteDark));

  // 거울못 위 청자정: 돌 기단 + 붉은 기둥 넷 + 청자빛 우진각 지붕 (모서리가 살짝 들림)
  const pav = new THREE.Group();
  pav.name = 'Cheongjajeong';
  const wood = new THREE.MeshStandardMaterial({ name: 'PavilionWood', color: '#7a2f22', roughness: 0.7 });
  const celadon = new THREE.MeshStandardMaterial({ name: 'PavilionCeladon', color: '#7fae9c', roughness: 0.35, metalness: 0.1 });
  const pstone = new THREE.MeshStandardMaterial({ name: 'PavilionStone', color: '#b8b2a6', roughness: 0.9 });
  pav.add(new THREE.Mesh(box(9, 1.2, 9, 0, 0.6, 0), pstone));
  const posts = [];
  for (const [x, z] of [[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]]) posts.push(new THREE.CylinderGeometry(0.28, 0.3, 4.2, 10).translate(x, 1.2 + 2.1, z));
  posts.push(box(7.6, 0.5, 0.5, 0, 5.2, -3.4), box(7.6, 0.5, 0.5, 0, 5.2, 3.4), box(0.5, 0.5, 7.6, -3.4, 5.2, 0), box(0.5, 0.5, 7.6, 3.4, 5.2, 0));
  pav.add(new THREE.Mesh(mergeGeometries(posts), wood));
  // 지붕: 넓은 처마판(모서리 들림) + 사각뿔 + 꼭대기 절병통
  const eaveShape = new THREE.PlaneGeometry(12.5, 12.5, 10, 10).rotateX(-Math.PI / 2);
  const ep = eaveShape.attributes.position;
  for (let i = 0; i < ep.count; i++) {
    const x = ep.getX(i), z = ep.getZ(i);
    const r = Math.max(Math.abs(x), Math.abs(z)) / 6.25;
    const corner = Math.pow(Math.min(Math.abs(x), Math.abs(z)) / 6.25, 2);
    ep.setY(i, 5.6 + (1 - r) * 2.2 + corner * 0.9);
  }
  eaveShape.computeVertexNormals();
  const roofG2 = [eaveShape, new THREE.ConeGeometry(5.6, 3.4, 4, 1).rotateY(Math.PI / 4).translate(0, 8.6, 0), new THREE.SphereGeometry(0.45, 10, 8).translate(0, 10.5, 0)];
  const pr = new THREE.Mesh(mergeGeometries(roofG2.map((g) => g.toNonIndexed())), celadon);
  pr.material.side = THREE.DoubleSide;
  pav.add(pr);
  pav.position.set(-772, G + 0.3, 3186);
  root.add(pav);
  // 정자로 가는 돌다리
  root.add(new THREE.Mesh(box(2.4, 0.5, 30, -772, G + 0.45, 3207), pstone));

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !LITE;
      o.receiveShadow = !LITE;
    }
  });

  return {
    root,
    setNight(b) {
      uNight.value = b;
      // 밤: 유리 띠·천창·로비가 따뜻하게 켜짐
      glass.emissiveIntensity = 0.55 * b;
      skyGlass.emissiveIntensity = 0.8 * b;
      granite.emissive.setRGB(0.09 * b, 0.075 * b, 0.05 * b); // 아래서 쏘는 조명을 받은 듯 은은하게
    }
  };
}
