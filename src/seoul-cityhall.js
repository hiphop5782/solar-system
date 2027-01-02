// 서울시청 덧씌우기 (클로드) — 청크 city-seoul-cityhall
//  · 새 청사(2012, 13층): 서울광장 쪽으로 처마가 파도처럼 앞으로 쏟아지는 유리 건물.
//    뒤쪽은 낮고 지붕이 앞으로 갈수록 높아지다 앞 끝이 광장 위로 내밀어 꺾임. 앞 유리벽은 비스듬히 안쪽으로 들어감.
//    OSM 198561926 자리(x -919~-812, z -1752~-1703)에 지음. 가로로 가운데가 조금 더 내민 파도선.
//  · 옛 청사(1926, 지금 서울도서관): 새 청사 바로 앞, 화강석 4층 + 가운데 앞으로 나온 현관부 + 시계탑 + 팔각 드럼 + 청동 돔.
//  · GLB(Gemini)의 계단식 파란 판·흰 상자 모형은 감춤 (파일은 그대로).
// 좌표 = 청크 좌표(m, N서울타워 원점, x 동쪽+, z 남쪽+). OSM 좌표를 그대로 씀.
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attachLocalReflection } from './local-reflection.js?v=377';

const LITE = TV_BROWSER;

// 새 청사
const NX0 = -919;
const NX1 = -812;
const NZ_B = -1752; // 뒤(북)
const NZ_F = -1703; // 앞(광장 쪽) 땅 선
// 옛 청사
const OX0 = -917;
const OX1 = -853;
const OZ_B = -1700;
const OZ_F = -1673;
const OCX = (OX0 + OX1) / 2;

// 서울광장 타원 잔디 (OSM 370019676)
const PLAZA = [[-932.7, -1635.7], [-927.2, -1643.4], [-922.3, -1647.5], [-915.3, -1650.5], [-905.1, -1650.5], [-898.3, -1648.1], [-889.9, -1642.9], [-881.2, -1635.1], [-874.7, -1625.6], [-871.3, -1615.6], [-870.0, -1603.2], [-870.8, -1591.3], [-871.6, -1585.3], [-874.9, -1579.2], [-878.5, -1574.0], [-885.3, -1568.9], [-893.0, -1567.2], [-901.9, -1567.7], [-911.5, -1571.3], [-919.0, -1578.1], [-927.5, -1587.5], [-932.4, -1596.4], [-934.9, -1606.3], [-937.4, -1618.0], [-936.9, -1625.7]];
function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const flat = (g) => (g.index ? g.toNonIndexed() : g);

function patternMat(name, color, key, body, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    name,
    color,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0,
    emissive: opts.emissive || '#000000',
    emissiveIntensity: 0,
    side: opts.side ?? THREE.FrontSide
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLP = position;\n  vLN = normal;');
    sh.fragmentShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat winLit = 0.0;\n{\n${body}\n}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= winLit;');
  };
  m.customProgramCacheKey = () => key;
  return m;
}

// 새 청사 유리: 세로 멀리언 1.5m, 층 띠 4.2m. 밤엔 층마다 불 켜진 칸이 섞임
const WAVE_GLASS = `
  float aa = clamp(1.0 - fwidth(vLP.x) * 1.4, 0.0, 1.0);
  float mv = smoothstep(0.9, 0.97, fract(vLP.x / 1.5)) * aa;
  float fl = vLP.y / 4.2;
  float mh = smoothstep(0.88, 0.96, fract(fl)) * aa;
  float m = max(mv, mh);
  // 하늘이 비치는 듯 위로 갈수록 밝게
  diffuseColor.rgb *= 0.82 + 0.3 * clamp(vLP.y / 60.0, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.91), 0.8 * m);
  float cell = fract(sin(dot(vec2(floor(vLP.x / 6.0), floor(fl)), vec2(12.9898, 78.233))) * 43758.5453);
  winLit = (1.0 - m) * (0.12 + 0.88 * step(0.55, cell));`;
// 화강석 벽 + 창: 층 4m, 창 폭 1.6m 간격 3.4m. 창은 어둡게(밤엔 따뜻하게)
const LIB_STONE = `
  float u = abs(vLN.x) > abs(vLN.z) ? vLP.z : vLP.x;
  float side = step(abs(vLN.y), 0.5);
  float y = vLP.y - GY;
  float fy = fract(y / 4.0);
  float fu = fract(u / 3.4);
  float win = side * step(0.6, y) * step(y, 15.0) * step(0.28, fy) * step(fy, 0.82) * step(0.27, fu) * step(fu, 0.73);
  float aa = clamp(1.0 - fwidth(vLP.y) * 1.2, 0.0, 1.0);
  float joint = smoothstep(0.93, 0.98, fract(y / 0.8)) * aa * side * (1.0 - win);
  diffuseColor.rgb *= 1.0 - 0.18 * joint;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.15, 0.18), win);
  winLit = win;`;

function groundFinder(model) {
  const terrain = [];
  model.traverse((o) => {
    if (o.isMesh && /_Terrain$/.test(o.name || '')) terrain.push(o);
  });
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const rc = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const P = new THREE.Vector3();
  return (x, z, fb) => {
    if (!terrain.length) return fb;
    P.set(x, 400, z).applyMatrix4(model.matrixWorld);
    rc.set(P, down);
    const h = rc.intersectObjects(terrain, false)[0];
    return h ? h.point.applyMatrix4(inv).y : fb;
  };
}

export function clearOldCityHall(model, cutTriangles) {
  model.traverse((o) => {
    if (o.name && /^(SeoulCityHall_|SeoulLibrary_|SeoulLib_|SeoulPlaza_Lawn)/.test(o.name)) o.visible = false;
  });
  // 두 청사 자리에 지도에서 들어온 건물·지붕 조각
  cutTriangles(model, /Bldgs|Roofs/, (x, y, z) => x > NX0 - 3 && x < NX1 + 3 && z > NZ_B - 3 && z < OZ_F + 3);
}

// 새 청사 단면 (뒤에서 앞으로 거리 d, 높이 h) — 가로 위치 t(0~1)에 따라 앞 처마가 더 내밂
function waveSection(t) {
  const bulge = Math.sin(Math.PI * t);
  const over = 7 + 6 * bulge; // 앞 땅선보다 처마가 내민 거리
  const crestH = 47 + 5 * bulge;
  const rearH = 24 + 2 * bulge;
  const D = NZ_F - NZ_B; // 49m
  const pts = [];
  // 뒤 벽 (아래→위)
  pts.push([0, 0], [0, rearH * 0.5], [0, rearH]);
  // 지붕: 뒤에서 앞으로 볼록하게 솟음
  const RN = 14;
  for (let i = 1; i <= RN; i++) {
    const u = i / RN;
    const d = u * (D + over - 3);
    const h = rearH + (crestH - rearH) * Math.pow(u, 1.5);
    pts.push([d, h]);
  }
  // 처마 끝 말림
  pts.push([D + over - 1, crestH - 0.6], [D + over, crestH - 2.2], [D + over - 0.3, crestH - 4]);
  // 앞 유리벽: 처마 밑에서 땅까지 안쪽으로 비스듬히 (오목하게)
  const FN = 12;
  const topD = D + over - 1.2;
  const topH = crestH - 4.5;
  for (let i = 1; i <= FN; i++) {
    const u = i / FN;
    const d = topD - (topD - (D - 2)) * (1 - Math.pow(1 - u, 2));
    const h = topH * (1 - u);
    pts.push([d, h]);
  }
  return pts;
}

function buildWave(G, mat) {
  const NXS = 48;
  const sec0 = waveSection(0);
  const R = sec0.length;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= NXS; i++) {
    const t = i / NXS;
    const x = NX0 + (NX1 - NX0) * t;
    const sec = waveSection(t);
    for (const [d, h] of sec) pos.push(x, G + h, NZ_B + d);
  }
  for (let i = 0; i < NXS; i++) {
    for (let r = 0; r < R - 1; r++) {
      const a = i * R + r;
      const b = (i + 1) * R + r;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // 양 끝 벽: 단면을 평면 다각형으로 채움 (같은 유리)
  const caps = [];
  for (const [t, x, flip] of [[0, NX0, true], [1, NX1, false]]) {
    const sec = waveSection(t);
    const shape = new THREE.Shape(sec.map(([d, h]) => new THREE.Vector2(d, h)));
    const sg = new THREE.ShapeGeometry(shape);
    // 모양 평면 (d,h) → 세상 (z,y): x축 둘레로 돌리지 않고 직접 옮김
    const p = sg.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const d = p.getX(k);
      const h = p.getY(k);
      p.setXYZ(k, x, G + h, NZ_B + d);
    }
    if (flip) {
      const ix = sg.index.array;
      for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
    }
    sg.computeVertexNormals();
    sg.deleteAttribute('uv');
    caps.push(sg);
  }
  const all = mergeGeometries([g, ...caps.map((c) => c.toNonIndexed())].map((q) => (q.index ? q.toNonIndexed() : q)));
  all.computeVertexNormals();
  const mesh = new THREE.Mesh(all, mat);
  mesh.name = 'CityHall_WaveGlass';
  mesh.castShadow = !LITE;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildSeoulCityHall(model) {
  const root = new THREE.Group();
  root.name = 'SeoulCityHallHero';
  const groundAt = groundFinder(model);
  const G = groundAt((NX0 + NX1) / 2, (NZ_B + NZ_F) / 2, 4);
  const GO = groundAt(OCX, (OZ_B + OZ_F) / 2, G);

  const glass = patternMat('CH_WaveGlass', '#8eaabd', 'ch-wave-v1', WAVE_GLASS, { roughness: 0.12, metalness: 0.6, emissive: '#ffd9a0', side: THREE.DoubleSide });
  const stone = patternMat('CH_LibStone', '#d8d2c6', 'ch-lib-v1-' + GO.toFixed(2), LIB_STONE.replace(/GY/g, GO.toFixed(3)), { emissive: '#ffc887' });
  const trim = new THREE.MeshStandardMaterial({ name: 'CH_Trim', color: '#c9c2b4', roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ name: 'CH_Roof', color: '#6e6f6d', roughness: 0.85 });
  const dome = new THREE.MeshStandardMaterial({ name: 'CH_Dome', color: '#5f907f', roughness: 0.5, metalness: 0.45 });
  const clockMat = new THREE.MeshStandardMaterial({ name: 'CH_Clock', color: '#f3efe4', roughness: 0.4, emissive: '#fff2cc', emissiveIntensity: 0 });
  const darkMetal = new THREE.MeshStandardMaterial({ name: 'CH_DarkMetal', color: '#2a2d30', roughness: 0.5, metalness: 0.7 });
  const doorMat = new THREE.MeshStandardMaterial({ name: 'CH_DoorGlass', color: '#2c3540', roughness: 0.2, metalness: 0.5, emissive: '#ffd59a', emissiveIntensity: 0 });
  const steel = new THREE.MeshStandardMaterial({ name: 'CH_Steel', color: '#cfd4d8', roughness: 0.4, metalness: 0.6 });

  // ── 새 청사 ──
  root.add(buildWave(G, glass));
  // 처마 끝 은색 테두리
  {
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const sec = waveSection(t);
      const tip = sec.reduce((a, b) => (b[0] > a[0] ? b : a));
      pts.push(new THREE.Vector3(NX0 + (NX1 - NX0) * t, G + tip[1], NZ_B + tip[0]));
    }
    const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.45, 6, false), steel);
    root.add(rim);
  }
  // ── 서울광장 타원 잔디: 땅을 따라 깖 (GLB 잔디판은 땅 밑에 묻혀 귀퉁이만 보였음) ──
  {
    const CS = 1.5;
    const pos = [];
    const col = [];
    const c1 = new THREE.Color('#5f9a45');
    const c2 = new THREE.Color('#6cab4e');
    const tc = new THREE.Color();
    const vx = (x, z) => {
      const y = groundAt(x, z, G) + 0.12;
      pos.push(x, y, z);
      tc.copy(c1).lerp(c2, (Math.sin(x * 0.7) * Math.sin(z * 0.5) + 1) / 2);
      col.push(tc.r, tc.g, tc.b);
    };
    for (let x = -938; x < -869; x += CS) {
      for (let z = -1651; z < -1566; z += CS) {
        if (!inPoly(x + CS / 2, z + CS / 2, PLAZA)) continue;
        vx(x, z); vx(x, z + CS); vx(x + CS, z);
        vx(x + CS, z); vx(x, z + CS); vx(x + CS, z + CS);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const lawn = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'CH_PlazaLawn', vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    lawn.name = 'CityHall_PlazaLawn';
    lawn.receiveShadow = true;
    root.add(lawn);
  }

  // ── 옛 청사(서울도서관) ──
  const S = { stone: [], trim: [], roof: [], dome: [], clock: [], dark: [], door: [] };
  const BH = 15.5; // 처마 높이
  const W = OX1 - OX0;
  const D = OZ_F - OZ_B;
  S.stone.push(box(W, BH, D, OCX, GO + BH / 2, (OZ_B + OZ_F) / 2));
  // 1층 기단 띠·처마 돌림띠·난간
  S.trim.push(box(W + 0.6, 1.1, D + 0.6, OCX, GO + 0.55, (OZ_B + OZ_F) / 2));
  S.trim.push(box(W + 1.2, 0.7, D + 1.2, OCX, GO + BH + 0.35, (OZ_B + OZ_F) / 2));
  S.trim.push(box(W + 0.4, 1.1, 0.5, OCX, GO + BH + 1.2, OZ_F + 0.2));
  S.trim.push(box(W + 0.4, 1.1, 0.5, OCX, GO + BH + 1.2, OZ_B - 0.2));
  S.trim.push(box(0.5, 1.1, D + 0.4, OX0 - 0.2, GO + BH + 1.2, (OZ_B + OZ_F) / 2));
  S.trim.push(box(0.5, 1.1, D + 0.4, OX1 + 0.2, GO + BH + 1.2, (OZ_B + OZ_F) / 2));
  S.roof.push(box(W - 1, 0.4, D - 1, OCX, GO + BH + 0.8, (OZ_B + OZ_F) / 2));
  // 양 끝 살짝 나온 날개
  for (const sx of [OX0 + 4, OX1 - 4]) S.stone.push(box(8, BH + 1, 1.6, sx, GO + (BH + 1) / 2, OZ_F + 0.8));
  // 가운데 현관부: 앞으로 3m, 조금 더 높게
  const CW = 20;
  const CF = OZ_F + 3;
  S.stone.push(box(CW, BH + 2.5, 3.2, OCX, GO + (BH + 2.5) / 2, OZ_F + 1.4));
  S.trim.push(box(CW + 0.8, 0.7, 4, OCX, GO + BH + 2.8, OZ_F + 1.4));
  // 현관 아치 셋 (어두운 문)
  for (const dx of [-5.5, 0, 5.5]) {
    S.door.push(box(3.4, 4.6, 0.3, OCX + dx, GO + 2.3 + 1.1, CF + 0.02));
    const arch = new THREE.CylinderGeometry(1.7, 1.7, 0.3, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(OCX + dx, GO + 5.7 + 1.1 - 0.05, CF + 0.02);
    S.door.push(arch);
  }
  // 현관 기둥 넷 (2~3층 높이)
  for (const dx of [-8.2, -2.75, 2.75, 8.2]) S.trim.push(new THREE.CylinderGeometry(0.55, 0.6, 9.5, 12).translate(OCX + dx, GO + 6.5 + 4.75, CF + 0.5));
  // 시계탑: 현관부 위 네모 탑 → 팔각 드럼 → 청동 돔 → 꼭대기 등
  const TW = 10;
  const TZ = OZ_F - 2;
  const TB = GO + BH + 2.5;
  const TT = TB + 7;
  S.stone.push(box(TW, TT - TB, TW, OCX, (TB + TT) / 2, TZ));
  S.trim.push(box(TW + 0.8, 0.6, TW + 0.8, OCX, TT + 0.3, TZ));
  S.clock.push(new THREE.CylinderGeometry(1.6, 1.6, 0.2, 28).rotateX(Math.PI / 2).translate(OCX, TB + 4.2, TZ + TW / 2 + 0.12));
  S.dark.push(box(0.16, 1.2, 0.08, OCX, TB + 4.7, TZ + TW / 2 + 0.25));
  S.dark.push(box(0.9, 0.16, 0.08, OCX + 0.4, TB + 4.2, TZ + TW / 2 + 0.25));
  S.stone.push(new THREE.CylinderGeometry(3.9, 4.2, 3.2, 8).translate(OCX, TT + 0.6 + 1.6, TZ));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    S.dark.push(box(0.9, 1.8, 0.2, OCX + Math.sin(a) * 4.05, TT + 2.2, TZ + Math.cos(a) * 4.05).rotateY(0)); // 드럼 창
  }
  S.dome.push(new THREE.SphereGeometry(4.3, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.08, 1).translate(OCX, TT + 3.8, TZ));
  S.trim.push(new THREE.CylinderGeometry(0.7, 0.9, 1.6, 8).translate(OCX, TT + 3.8 + 4.6 + 0.8, TZ));
  S.dome.push(new THREE.ConeGeometry(0.75, 1.4, 8).translate(OCX, TT + 3.8 + 4.6 + 2.3, TZ));
  // 옥상 뒤쪽 낮은 기계실 둘
  for (const sx of [OX0 + 12, OX1 - 12]) S.roof.push(box(10, 2.2, 8, sx, GO + BH + 2.1, OZ_B + 6));

  const mk = (list, m, name) => {
    if (!list.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(list.map(flat).map((q) => {
      if (q.attributes.uv) q.deleteAttribute('uv');
      return q;
    })), m);
    mesh.name = name;
    mesh.castShadow = !LITE;
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  mk(S.stone, stone, 'CityHall_LibStone');
  mk(S.trim, trim, 'CityHall_LibTrim');
  mk(S.roof, roofMat, 'CityHall_LibRoof');
  mk(S.dome, dome, 'CityHall_LibDome');
  mk(S.clock, clockMat, 'CityHall_LibClock');
  mk(S.dark, darkMetal, 'CityHall_LibDark');
  mk(S.door, doorMat, 'CityHall_LibDoor');

  const refl = attachLocalReflection(root, {
    center: new THREE.Vector3((NX0 + NX1) / 2, G + 26, (NZ_B + NZ_F) / 2),
    match: (m) => m.name === 'CH_WaveGlass',
    intensity: () => 1.05,
    size: 128,
    maxDist: 1600
  });

  function setNight(b) {
    refl.invalidate(b);
    const lit = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
    glass.emissiveIntensity = 0.32 * lit;
    stone.emissiveIntensity = 0.9 * lit;
    clockMat.emissiveIntensity = 0.9 * lit;
    doorMat.emissiveIntensity = 1.0 * lit;
  }
  setNight(0);
  return { root, setNight, dispose: () => refl.dispose() };
}
