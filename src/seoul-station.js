// 서울역 덧씌우기 (클로드) — 청크 namsan-seoul-station
//  · 옛 서울역(문화역서울284, 1925): GLB 모형이 실제보다 80m쯤 북쪽, 서울로7017 고가 위에 얹혀 있어
//    고가가 건물을 뚫고 지나가는 것처럼 보였음 → 옛 모형을 감추고 OSM 자리(서울로 바로 남쪽)에 다시 지음.
//    붉은 벽돌 + 흰 화강석 띠·모서리, 가운데 청동빛 돔과 시계, 양옆 작은 탑, 슬레이트 지붕.
//  · 새 서울역(2004): 옛 역 남쪽, 광장 쪽으로 높은 유리벽을 낸 역사 + 얇게 내민 지붕
//  · 서울로7017: 고가 위 둥근 화분(나무·관목)과 밤의 푸른 발밑 조명
// 좌표 = 청크 좌표(m, N서울타워 원점, x 동쪽+, z 남쪽+). OSM 좌표를 그대로 씀.
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=377';

const LITE = TV_BROWSER;
const G = -7.6; // 역 앞 땅 높이

// 문화역서울284 (서쪽 벽 x=-1481, 광장 쪽 동쪽 벽 x=-1459)
const OX_W = -1481;
const OX_E = -1459;
const OZ_N = -561; // 본관 북쪽 끝 (그 북쪽은 1.5층 별관)
const OZ_S = -467;
const CZ = -524; // 가운데(돔·현관) 줄
const C_HALF = 16; // 가운데 덩어리 반폭
const PORT_E = -1452.5; // 현관 앞면
const ANNEX_N = -605;
const WING_TOP = G + 12.5; // 날개 처마
const CORE_TOP = G + 15.5;

// 새 서울역 유리 역사
const NX_W = -1497;
const NX_E = -1441;
const NZ_N = -446;
const NZ_S = -356;
const N_TOP = G + 24;

// 서울로7017 (OSM 550625236, 이 청크 안쪽 구간)
const SEOULLO = [
  [-1228, -607], [-1251, -601], [-1264, -598], [-1280, -596], [-1312, -594], [-1337, -598], [-1428, -612],
  [-1462, -613], [-1506, -615], [-1563, -616], [-1619, -617], [-1665, -615], [-1686, -608], [-1701, -596],
  [-1716, -578], [-1754, -517], [-1771, -492], [-1794, -457]
];

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const flat = (g) => (g.index ? g.toNonIndexed() : g);

function patternMat(name, color, key, body, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ name, color, roughness: opts.roughness ?? 0.85, metalness: opts.metalness ?? 0, emissive: opts.emissive || '#000000', emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLP = position;\n  vLN = normal;');
    sh.fragmentShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n{\n${body}\n}`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

// 벽돌 쌓기: 줄 0.45m, 한 장 0.9m(줄마다 반 장 엇갈림), 장마다 조금씩 다른 붉은색
const BRICK = `
  float u = abs(vLN.x) > abs(vLN.z) ? vLP.z : vLP.x;
  float row = floor(vLP.y / 0.45);
  float uu = u / 0.9 + mod(row, 2.0) * 0.5;
  float aa = clamp(1.0 - fwidth(vLP.y) * 2.2, 0.0, 1.0);
  float joint = max(smoothstep(0.86, 0.95, fract(vLP.y / 0.45)), smoothstep(0.92, 0.98, fract(uu))) * aa * step(abs(vLN.y), 0.5);
  float b = fract(sin(dot(vec2(floor(uu), row), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= (0.88 + 0.2 * b) * (1.0 - 0.35 * joint);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.76, 0.70), 0.55 * joint);`;
// 화강석: 판 줄눈
const GRANITE = `
  float u = abs(vLN.x) > abs(vLN.z) ? vLP.z : vLP.x;
  float row = floor(vLP.y / 0.8);
  float uu = u / 1.6 + mod(row, 2.0) * 0.5;
  float aa = clamp(1.0 - fwidth(vLP.y) * 1.2, 0.0, 1.0);
  float joint = max(smoothstep(0.93, 0.98, fract(vLP.y / 0.8)), smoothstep(0.96, 0.99, fract(uu))) * aa * step(abs(vLN.y), 0.5);
  float s = fract(sin(dot(vec2(floor(uu), row), vec2(39.3468, 11.135))) * 43758.5453);
  diffuseColor.rgb *= (0.95 + 0.07 * s) * (1.0 - 0.2 * joint);`;
// 슬레이트 지붕: 기와처럼 가로줄
const SLATE = `
  float aa = clamp(1.0 - fwidth(vLP.y) * 3.0, 0.0, 1.0);
  float r = smoothstep(0.75, 0.95, fract(vLP.y / 0.32)) * aa;
  diffuseColor.rgb *= 1.0 - 0.3 * r;`;
// 유리벽: 세로 멀리언 1.8m, 가로 띠 3.6m (층마다 굵은 띠)
const CURTAIN = `
  float u = abs(vLN.x) > abs(vLN.z) ? vLP.z : vLP.x;
  float aa = clamp(1.0 - fwidth(u) * 1.5, 0.0, 1.0);
  float mv = smoothstep(0.9, 0.97, fract(u / 1.8)) * aa;
  float mh = smoothstep(0.86, 0.95, fract((vLP.y + 7.6) / 3.6)) * aa;
  float m = max(mv, mh) * step(abs(vLN.y), 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.80, 0.82), 0.85 * m);`;

// 모임지붕(용마루가 긴 쪽을 따라감)
function hipRoof(x0, x1, z0, z1, y0, h, over = 0.6) {
  x0 -= over; x1 += over; z0 -= over; z1 += over;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const y1 = y0 + h;
  let r0, r1;
  if (d >= w) {
    r0 = [cx, y1, z0 + w / 2];
    r1 = [cx, y1, z1 - w / 2];
  } else {
    r0 = [x0 + d / 2, y1, cz];
    r1 = [x1 - d / 2, y1, cz];
  }
  const A = [x0, y0, z0], B = [x1, y0, z0], C = [x1, y0, z1], D = [x0, y0, z1];
  const tris = [[A, r0, B], [B, r0, r1], [B, r1, C], [C, r1, D], [D, r1, r0], [D, r0, A]];
  const pos = [];
  for (const [p, q, r] of tris) {
    // 위(바깥)를 보게 감기 방향 맞춤
    const ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
    if (ny >= 0) pos.push(...p, ...q, ...r);
    else pos.push(...p, ...r, ...q);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0.5), 2));
  g.computeVertexNormals();
  return g;
}

export function clearOldSeoulStation(model, cutTriangles) {
  model.traverse((o) => {
    if (o.name && /^(OldSeoulStation_|OldStation_)/.test(o.name)) o.visible = false;
  });
  // 새로 지을 두 역사 자리에 지도에서 들어온 건물·지붕·주차 차량 (둥근 건물 포함)
  cutTriangles(model, /Bldgs|Roofs|Vehicles/, (x, y, z) => x > OX_W - 4 && x < PORT_E + 3 && z > ANNEX_N - 3 && z < OZ_S + 4);
  cutTriangles(model, /Bldgs|Roofs|Vehicles/, (x, y, z) => x > NX_W - 2 && x < NX_E + 6 && z > NZ_N - 6 && z < NZ_S + 4);
}

export function buildSeoulStation(model) {
  const root = new THREE.Group();
  root.name = 'SeoulStationHero';

  const brick = patternMat('SST_Brick', '#a5513a', 'sst-brick-v1', BRICK, { emissive: '#ff9a55' });
  const granite = patternMat('SST_Granite', '#e4dfd4', 'sst-granite-v1', GRANITE, { emissive: '#ffcf96' });
  const slate = patternMat('SST_Slate', '#4d5257', 'sst-slate-v1', SLATE, { roughness: 0.7 });
  const dome = new THREE.MeshStandardMaterial({ name: 'SST_Dome', color: '#5d8a7d', roughness: 0.5, metalness: 0.45 });
  const winMat = new THREE.MeshStandardMaterial({ name: 'SST_WindowGlass', color: '#2b3440', roughness: 0.15, metalness: 0.6, emissive: '#ffc27a', emissiveIntensity: 0 });
  const clockMat = new THREE.MeshStandardMaterial({ name: 'SST_Clock', color: '#f4f1e8', roughness: 0.4, emissive: '#fff2cc', emissiveIntensity: 0 });
  const darkMetal = new THREE.MeshStandardMaterial({ name: 'SST_DarkMetal', color: '#2a2d30', roughness: 0.5, metalness: 0.7 });
  const curtain = patternMat('SST_CurtainGlass', '#5d7d90', 'sst-curtain-v1', CURTAIN, { roughness: 0.1, metalness: 0.65, emissive: '#dfeeff' });
  const steel = new THREE.MeshStandardMaterial({ name: 'SST_Steel', color: '#c9ced3', roughness: 0.4, metalness: 0.6 });
  const planterMat = new THREE.MeshStandardMaterial({ name: 'SST_Planter', color: '#bdbab3', roughness: 0.85 });
  const ledMat = new THREE.MeshStandardMaterial({ name: 'SST_SeoulloLed', color: '#1a2a44', roughness: 0.6, emissive: '#3d7dff', emissiveIntensity: 0 });

  const L = { brick: [], granite: [], slate: [], dome: [], win: [], clock: [], dark: [], curtain: [], steel: [] };

  // ── 문화역서울284 ──────────────────────────────────────────────
  const wingN = [OZ_N, CZ - C_HALF];
  const wingS = [CZ + C_HALF, OZ_S];
  // 화강석 기단 (지하층 창 높이)
  L.granite.push(box(OX_E - OX_W + 1.2, 2.2, OZ_S - OZ_N + 1.2, (OX_W + OX_E) / 2, G + 1.1 - 0.6, (OZ_N + OZ_S) / 2));
  // 날개 벽돌 몸통
  for (const [z0, z1] of [wingN, wingS]) {
    L.brick.push(box(OX_E - OX_W, WING_TOP - G - 1.6, z1 - z0, (OX_W + OX_E) / 2, (G + 1.6 + WING_TOP) / 2, (z0 + z1) / 2));
    L.slate.push(hipRoof(OX_W, OX_E, z0, z1, WING_TOP + 0.6, 4.6, 0.5));
  }
  // 가운데 덩어리 (조금 높고 앞으로 나옴)
  L.brick.push(box(OX_E - OX_W + 2, CORE_TOP - G - 1.6, C_HALF * 2, (OX_W + OX_E + 2) / 2, (G + 1.6 + CORE_TOP) / 2, CZ));
  // 처마 돌림띠·층 사이 띠 (흰 화강석)
  for (const [z0, z1] of [wingN, wingS]) {
    L.granite.push(box(OX_E - OX_W + 1.0, 0.7, z1 - z0 + 1.0, (OX_W + OX_E) / 2, WING_TOP + 0.25, (z0 + z1) / 2));
    L.granite.push(box(OX_E - OX_W + 0.3, 0.45, z1 - z0 + 0.3, (OX_W + OX_E) / 2, G + 7.0, (z0 + z1) / 2));
  }
  L.granite.push(box(OX_E - OX_W + 3, 0.8, C_HALF * 2 + 1, (OX_W + OX_E + 2) / 2, CORE_TOP + 0.3, CZ));
  L.granite.push(box(OX_E - OX_W + 2.3, 0.45, C_HALF * 2 + 0.3, (OX_W + OX_E + 2) / 2, G + 7.0, CZ));
  // 모서리 돌 (quoin)
  const quoin = (x, z) => L.granite.push(box(1.0, WING_TOP - G - 1.6, 1.0, x, (G + 1.6 + WING_TOP) / 2, z));
  for (const z of [OZ_N, CZ - C_HALF, CZ + C_HALF, OZ_S]) {
    quoin(OX_W, z);
    quoin(OX_E, z);
  }
  // 가운데 덩어리 지붕(평지붕 + 낮은 난간)
  L.slate.push(box(OX_E - OX_W + 1.6, 0.4, C_HALF * 2 - 0.4, (OX_W + OX_E + 2) / 2, CORE_TOP + 0.8, CZ));
  // 돔: 팔각 드럼 → 청동빛 돔 → 꼭대기 랜턴
  const DX = (OX_W + OX_E) / 2 + 1;
  L.granite.push(new THREE.CylinderGeometry(7.6, 7.9, 4.2, 8).translate(DX, CORE_TOP + 3.1, CZ));
  L.win.push(new THREE.CylinderGeometry(7.66, 7.66, 2.2, 8, 1, true).translate(DX, CORE_TOP + 3.1, CZ));
  L.granite.push(new THREE.CylinderGeometry(8.1, 8.1, 0.5, 8).translate(DX, CORE_TOP + 5.4, CZ));
  L.dome.push(new THREE.SphereGeometry(7.4, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1).translate(DX, CORE_TOP + 5.6, CZ));
  L.granite.push(new THREE.CylinderGeometry(1.5, 1.7, 2.6, 8).translate(DX, CORE_TOP + 13.9, CZ));
  L.dome.push(new THREE.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(DX, CORE_TOP + 15.2, CZ));
  L.dark.push(box(0.18, 2.4, 0.18, DX, CORE_TOP + 17.6, CZ));
  // 가운데 앞 양쪽 작은 탑 (작은 돔)
  for (const tz of [CZ - C_HALF + 2.4, CZ + C_HALF - 2.4]) {
    const tx = OX_E - 1.2;
    L.brick.push(box(4.6, 4.0, 4.6, tx, CORE_TOP + 2.0, tz));
    L.granite.push(box(5.2, 0.5, 5.2, tx, CORE_TOP + 4.2, tz));
    L.dome.push(new THREE.SphereGeometry(2.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.25, 1).translate(tx, CORE_TOP + 4.4, tz));
    L.dark.push(box(0.12, 1.4, 0.12, tx, CORE_TOP + 8.2, tz));
  }
  // 현관: 흰 화강석, 세 개의 큰 아치 + 위 박공에 큰 시계
  const PW = 20;
  L.granite.push(box(PORT_E - OX_E + 2, 11.5, PW, (OX_E + PORT_E) / 2 - 1, G + 5.75, CZ));
  for (const dz of [-6, 0, 6]) {
    L.win.push(box(0.2, 6.2, 4.0, PORT_E + 0.02, G + 4.2, CZ + dz));
    L.win.push(new THREE.CylinderGeometry(2.0, 2.0, 0.2, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(0).translate(PORT_E + 0.02, G + 7.3, CZ + dz));
  }
  // 박공(삼각) + 시계
  const pedShape = new THREE.Shape([new THREE.Vector2(-PW / 2, 0), new THREE.Vector2(PW / 2, 0), new THREE.Vector2(0, 4.2)]);
  const ped = new THREE.ExtrudeGeometry(pedShape, { depth: 3, bevelEnabled: false }).rotateY(Math.PI / 2).translate(PORT_E + 0.3 - 3, G + 11.5, CZ);
  L.granite.push(ped);
  L.clock.push(new THREE.CylinderGeometry(1.55, 1.55, 0.25, 24).rotateZ(Math.PI / 2).translate(PORT_E + 0.45, G + 13.0, CZ));
  L.dark.push(box(0.1, 1.1, 0.14, PORT_E + 0.62, G + 13.35, CZ), box(0.1, 0.14, 0.8, PORT_E + 0.62, G + 13.0, CZ + 0.32));
  // 창: 날개 2층 × 양면, 가운데 덩어리 2층
  const winRow = (xFace, dir, z0, z1, step, w, ys) => {
    const n = Math.floor((z1 - z0) / step);
    const off = (z1 - z0 - (n - 1) * step) / 2;
    for (let i = 0; i < n; i++) {
      const z = z0 + off + i * step;
      for (const [yb, h] of ys) {
        L.win.push(box(0.12, h, w, xFace + dir * 0.04, yb + h / 2, z));
        L.granite.push(box(0.3, 0.45, w + 0.7, xFace + dir * 0.1, yb + h + 0.25, z)); // 창 머리돌
        L.granite.push(box(0.35, 0.25, w + 0.4, xFace + dir * 0.12, yb - 0.1, z)); // 창턱
      }
    }
  };
  const floors = [[G + 2.6, 3.4], [G + 8.0, 3.2]];
  for (const [z0, z1] of [wingN, wingS]) {
    winRow(OX_E, 1, z0 + 1.5, z1 - 1.5, 3.6, 1.6, floors);
    winRow(OX_W, -1, z0 + 1.5, z1 - 1.5, 3.6, 1.6, floors);
  }
  winRow(OX_W, -1, CZ - C_HALF + 2, CZ + C_HALF - 2, 4.0, 2.0, [[G + 2.6, 3.6], [G + 8.2, 4.2]]);
  for (const zEnd of [OZ_N, OZ_S]) {
    const dir = zEnd === OZ_N ? -1 : 1;
    for (const x of [OX_W + 5, (OX_W + OX_E) / 2, OX_E - 5]) {
      for (const [yb, h] of floors) {
        L.win.push(box(1.6, h, 0.12, x, yb + h / 2, zEnd + dir * 0.04));
        L.granite.push(box(2.3, 0.45, 0.3, x, yb + h + 0.25, zEnd + dir * 0.1));
      }
    }
  }
  // 북쪽 1.5층 별관 (서울로 바로 아래)
  L.brick.push(box(OX_W + 14 - OX_W, 6.2, OZ_N - ANNEX_N, OX_W + 7, G + 3.1, (ANNEX_N + OZ_N) / 2));
  L.granite.push(box(14.6, 0.5, OZ_N - ANNEX_N + 0.6, OX_W + 7, G + 6.4, (ANNEX_N + OZ_N) / 2));
  L.slate.push(hipRoof(OX_W, OX_W + 14, ANNEX_N, OZ_N, G + 6.65, 2.4, 0.3));
  winRow(OX_W + 14, 1, ANNEX_N + 2, OZ_N - 1, 3.6, 1.6, [[G + 1.4, 3.4]]);

  // ── 새 서울역 (유리 역사) ───────────────────────────────────────
  const NW = NX_E - NX_W;
  const ND = NZ_S - NZ_N;
  const NCX = (NX_W + NX_E) / 2;
  const NCZ = (NZ_N + NZ_S) / 2;
  L.granite.push(box(NW + 2, 1.6, ND + 2, NCX, G + 0.8 - 1.2, NCZ));
  L.curtain.push(box(NW, N_TOP - G - 0.4, ND, NCX, (G + 0.4 + N_TOP) / 2, NCZ));
  // 광장 쪽으로 기울어 내민 큰 지붕 + 받치는 기둥
  const roof = new THREE.BoxGeometry(NW + 12, 1.4, ND + 8).rotateZ(0.05).translate(NCX + 4, N_TOP + 0.9, NCZ);
  L.steel.push(roof);
  for (let z = NZ_N + 4; z <= NZ_S - 3; z += 9) {
    L.steel.push(box(0.9, N_TOP - G + 0.4, 0.9, NX_E + 7.5, (G + N_TOP + 0.6) / 2, z));
  }
  // 1층 입구 캐노피와 문
  L.steel.push(box(6, 0.5, 34, NX_E + 3, G + 6.5, NCZ - 10));
  for (const dz of [-20, -14, -8, -2]) L.dark.push(box(0.2, 4.2, 4.4, NX_E + 0.05, G + 2.1, NCZ + dz));
  // 옥상 설비
  L.steel.push(box(16, 2.2, 10, NCX - 10, N_TOP + 2.6, NCZ + 14));

  const add = (list, mat, shadow = true, target = root) => {
    if (!list.length) return null;
    const g = mergeGeometries(list.map(flat), false);
    for (const s of list) s.dispose();
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = `SeoulStationHero_${mat.name}`;
    mesh.castShadow = shadow && !LITE;
    mesh.receiveShadow = !LITE;
    target.add(mesh);
    return mesh;
  };
  const newSta = new THREE.Group();
  newSta.name = 'SeoulNewStationAndSeoullo';
  model.add(newSta);
  add(L.brick, brick);
  add(L.granite, granite);
  add(L.slate, slate);
  add(L.dome, dome);
  add(L.win, winMat, false);
  add(L.clock, clockMat, false);
  add(L.dark, darkMetal);
  add(L.curtain, curtain, true, newSta);
  add(L.steel, steel, true, newSta);

  // ── 서울로7017 화분·나무·푸른 조명 ─────────────────────────────
  const deck = [];
  model.traverse((o) => {
    if (o.isMesh && /Bridges/.test(o.name || '') && /Seoullo/i.test(o.material?.name || '')) deck.push(o);
  });
  // 서울로 바닥: 흰색 → 밝은 콘크리트 회색 (이 청크 재질만 복제해서 바꿈)
  for (const o of deck) {
    o.material = o.material.clone();
    o.material.color.set('#c8c5be');
  }
  const conc = model.getObjectByName('SeoulStation_ConcourseGlass');
  if (conc && conc.isMesh) conc.material = curtain;
  if (deck.length) {
    model.updateMatrixWorld(true);
    const inv = model.matrixWorld.clone().invert();
    const rc = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const P = new THREE.Vector3();
    const spots = [];
    let rnd = 1234567;
    const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < SEOULLO.length - 1; i++) {
      const [ax, az] = SEOULLO[i];
      const [bx, bz] = SEOULLO[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      for (let t = 0; t < len; t += 7.5) {
        const side = (spots.length % 2 ? 1 : -1) * (2.6 + rand() * 1.2);
        const x = ax + ((bx - ax) * t) / len + nx * side;
        const z = az + ((bz - az) * t) / len + nz * side;
        P.set(x, 120, z).applyMatrix4(model.matrixWorld);
        rc.set(P, down);
        const hit = rc.intersectObjects(deck, false)[0];
        if (!hit) continue;
        const lp = hit.point.clone().applyMatrix4(inv);
        if (lp.y < G + 3) continue; // 고가가 아닌 데(경사로 끝 땅바닥)는 건너뜀
        spots.push([lp.x, lp.y, lp.z, 0.9 + rand() * 0.7, rand()]);
      }
    }
    if (spots.length) {
      const n = spots.length;
      const pot = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 16), planterMat, n);
      const led = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), ledMat, n);
      const { urbanZelkova } = getBotanicalTreeTemplates();
      const { heroMat } = getBotanicalMaterials();
      const botTrees = new THREE.InstancedMesh(urbanZelkova, heroMat, n);
      botTrees.userData.sharedTreeAsset = true;
      const m4 = new THREE.Matrix4();
      const e = new THREE.Euler();
      const q = new THREE.Quaternion();
      const S = new THREE.Vector3();
      const T = new THREE.Vector3();
      const col = new THREE.Color();
      spots.forEach(([x, y, z, r, k], i) => {
        pot.setMatrixAt(i, m4.compose(T.set(x, y + 0.45, z), q.set(0, 0, 0, 1), S.set(r, 0.9, r)));
        led.setMatrixAt(i, m4.compose(T.set(x, y + 0.14, z), q.set(0, 0, 0, 1), S.set(r + 0.05, 0.26, r + 0.05)));
        q.setFromEuler(e.set(0, (i * 2.39996) % (Math.PI * 2), 0));
        if (k < 0.55) {
          const sc = (2.8 + k * 3.0) / 5.4;
          botTrees.setMatrixAt(i, m4.compose(T.set(x, y + 0.72, z), q, S.set(sc * 0.94, sc, sc * 0.94)));
        } else {
          const sc = Math.max(0.28, r * 0.26);
          botTrees.setMatrixAt(i, m4.compose(T.set(x, y + 0.55, z), q, S.set(sc * 1.18, sc * 0.72, sc * 1.18)));
        }
        col.setRGB(0.86 + (i % 5) * 0.03, 0.92 + ((i + 2) % 4) * 0.025, 0.84 + (i % 3) * 0.03);
        botTrees.setColorAt(i, col);
      });
      if (botTrees.instanceColor) botTrees.instanceColor.needsUpdate = true;
      for (const im of [pot, led, botTrees]) {
        im.name = `SeoulloPlanters_${im.material.name}`;
        im.castShadow = !LITE && im !== led;
        im.receiveShadow = !LITE;
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        newSta.add(im);
      }
    }
  }

  return {
    root,
    setNight(b) {
      winMat.emissiveIntensity = 1.4 * b;
      clockMat.emissiveIntensity = 1.2 * b;
      curtain.emissiveIntensity = 0.2 * b;
      brick.emissiveIntensity = 0.12 * b; // 밤 투광 조명
      granite.emissiveIntensity = 0.18 * b;
      ledMat.emissiveIntensity = 3.0 * b;
    }
  };
}
