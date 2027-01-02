// 명동대성당 덧씌우기 (클로드) — 청크 city-chungmuro-myeongdong
//  · 1898년 붉은 벽돌 고딕 성당. OSM 210335697(본당) + 1139745172(종탑, 높이 47m) 자리 그대로.
//  · 남동쪽 둥근 앱스(제단) → 북서쪽 정면 종탑 방향으로 길게 놓임.
//    가운데 높은 신랑(중랑) + 양옆 낮은 측랑, 버팀벽, 뾰족 아치 창, 회색 슬레이트 지붕.
//    정면 가운데 종탑: 네모 벽돌 탑 + 모서리 작은 첨탑 + 팔각 뾰족 첨탑 + 십자가, 시계, 큰 아치 문.
//  · GLB(Gemini)의 분홍 상자 + 뾰족탑 모형 자리는 잘라냄 (파일은 그대로).
// 좌표 = 청크 좌표(m, N서울타워 원점, x 동쪽+, z 남쪽+). OSM 좌표를 그대로 씀.
import { TV_BROWSER } from './tv-remote.js?v=374';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LITE = TV_BROWSER;

// 성당 축: 앱스 중심 O에서 정면(북서) 방향 U, 가로 W
const O = [-72.1, -1334.9];
const ANG = (120 * Math.PI) / 180; // 로컬 +x(축 방향)가 세상 (cos, -sin) = (-0.5, -0.866)
const UX = Math.cos(ANG);
const UZ = -Math.sin(ANG);
const WX = Math.sin(ANG);
const WZ = Math.cos(ANG);
const toLocal = (x, z) => {
  const dx = x - O[0];
  const dz = z - O[1];
  return [dx * UX + dz * UZ, dx * WX + dz * WZ];
};

const L_NAVE = 33.5; // 앱스 중심 → 정면 벽
const HALF = 15.2; // 측랑 포함 반폭
const NAVE_HALF = 6.2; // 신랑 반폭
const AISLE_H = 10.5;
const CLER_H = 17.5;
const RIDGE_H = 23;
const T0 = L_NAVE; // 종탑 뒤 벽
const T1 = 44.2; // 종탑 앞 벽
const TW = 5.6; // 종탑 반폭
const TOWER_TOP = 28;
const SPIRE_TOP = 45;

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function patternMat(name, color, key, body, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ name, color, roughness: opts.roughness ?? 0.85, metalness: opts.metalness ?? 0, emissive: opts.emissive || '#000000', emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLP = position;\n  vLN = normal;');
    sh.fragmentShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n{\n${body}\n}`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
// 벽돌 (로컬 좌표로 깎기 전에 붙이므로 vLP는 성당 축 좌표)
const BRICK = `
  float u = abs(vLN.x) > abs(vLN.z) ? vLP.z : vLP.x;
  float row = floor(vLP.y / 0.4);
  float uu = u / 0.85 + mod(row, 2.0) * 0.5;
  float aa = clamp(1.0 - fwidth(vLP.y) * 2.4, 0.0, 1.0);
  float joint = max(smoothstep(0.86, 0.96, fract(vLP.y / 0.4)), smoothstep(0.92, 0.98, fract(uu))) * aa * step(abs(vLN.y), 0.6);
  float b = fract(sin(dot(vec2(floor(uu), row), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= (0.86 + 0.22 * b);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.68, 0.62), 0.5 * joint);
  // 회색 벽돌 띠 (실제 성당의 회색 벽돌 줄무늬)
  float band = step(abs(fract(vLP.y / 5.2) - 0.5), 0.035);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.53, 0.52), 0.75 * band * step(abs(vLN.y), 0.6));`;
const SLATE = `
  float aa = clamp(1.0 - fwidth(vLP.y) * 3.0, 0.0, 1.0);
  float r = smoothstep(0.75, 0.95, fract(vLP.y / 0.35)) * aa;
  diffuseColor.rgb *= 1.0 - 0.28 * r;`;

// 뾰족 아치 창 하나 (벽면 평면 위, 법선 +n 방향으로 살짝 띄움)
// 창은 (s, y, t) 로컬에서, 벽이 s축 방향(측벽: 법선 ±t)이면 face='t', 정면/뒷면(법선 ±s)이면 face='s'
function lancet(list, face, sign, c, y0, w, h, off = 0.08) {
  const hw = w / 2;
  const pts = [];
  pts.push([-hw, 0], [hw, 0], [hw, h - hw * 1.2]);
  const N = 6;
  for (let i = 1; i <= N; i++) {
    const a = i / N;
    pts.push([hw * (1 - a) * (1 - a * 0.25), h - hw * 1.2 + hw * 1.2 * Math.sin((a * Math.PI) / 2)]);
  }
  for (let i = N - 1; i >= 1; i--) {
    const a = i / N;
    pts.push([-hw * (1 - a) * (1 - a * 0.25), h - hw * 1.2 + hw * 1.2 * Math.sin((a * Math.PI) / 2)]);
  }
  pts.push([-hw, h - hw * 1.2]);
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))));
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const a = p.getX(k);
    const b = p.getY(k);
    if (face === 't') p.setXYZ(k, c[0] + a * sign, y0 + b, c[1] + off * sign);
    else p.setXYZ(k, c[0] + off * sign, y0 + b, c[1] - a * sign);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  list.push(g.toNonIndexed());
}

// 박공 지붕 (s 방향 용마루), s0~s1, 반폭 hw, 처마 y0 → 용마루 y1
function gableRoof(s0, s1, hw, y0, y1, over = 0.5) {
  const a = s0 - over;
  const b = s1 + over;
  const w = hw + over;
  const P = [
    [a, y0, -w], [b, y0, -w], [b, y1, 0], [a, y1, 0],
    [a, y1, 0], [b, y1, 0], [b, y0, w], [a, y0, w]
  ];
  const pos = [];
  for (let q = 0; q < 2; q++) {
    const [p0, p1, p2, p3] = P.slice(q * 4, q * 4 + 4);
    pos.push(...p0, ...p2, ...p1, ...p0, ...p3, ...p2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
// 박공 벽 삼각형 (s 위치, 법선 sign)
function gableWall(s, hw, y0, y1, sign) {
  const pos = sign > 0 ? [s, y0, -hw, s, y1, 0, s, y0, hw] : [s, y0, -hw, s, y0, hw, s, y1, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
// 측랑 외쪽 경사 지붕
function leanRoof(s0, s1, tIn, tOut, yIn, yOut) {
  const pos = [];
  const A = [s0, yIn, tIn];
  const B = [s1, yIn, tIn];
  const C = [s1, yOut, tOut];
  const D = [s0, yOut, tOut];
  const up = (tOut - tIn) * 1;
  if (up > 0) pos.push(...A, ...C, ...B, ...A, ...D, ...C);
  else pos.push(...A, ...B, ...C, ...A, ...C, ...D);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
// 반원 앱스 벽(다각형 기둥 절반) — 중심 s=0, s<0 쪽
function apse(r, h, y0, seg = 9) {
  const g = new THREE.CylinderGeometry(r, r, h, seg * 2, 1, true, 0, Math.PI);
  // Cylinder 0~π: x=sin, z=cos → s<0 쪽으로 돌림
  g.rotateY(Math.PI);
  g.translate(0, y0 + h / 2, 0);
  return g;
}
function apseRoof(r, y0, h, seg = 9) {
  const g = new THREE.ConeGeometry(r, h, seg * 2, 1, true, 0, Math.PI);
  g.rotateY(Math.PI);
  g.translate(0, y0 + h / 2, 0);
  return g;
}

export function clearOldCathedral(model, cutTriangles) {
  const inside = (x, z, pad) => {
    const [s, t] = toLocal(x, z);
    return s > -HALF - pad && s < T1 + pad && Math.abs(t) < HALF + pad;
  };
  cutTriangles(model, /Landmarks|Bldgs|Roofs/, (x, y, z) => inside(x, z, 2.5));
  // 옛 모형은 남북으로 놓이고 뾰족탑이 남쪽(-70,-1310)에 있어 발자국 밖으로 삐져나옴 → 둘레 42m 안 랜드마크 조각 전부
  cutTriangles(model, /Landmarks/, (x, y, z) => Math.hypot(x + 72, z + 1338) < 42);
}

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

export function buildMyeongdongCathedral(model) {
  const root = new THREE.Group();
  root.name = 'MyeongdongCathedralHero';
  const groundAt = groundFinder(model);
  // 바닥: 발자국 안 땅 높이 중 가장 높은 곳에 맞춤(벽은 아래로 묻음)
  let G = -Infinity;
  for (const [s, t] of [[0, 0], [20, 0], [38, 0], [10, -12], [10, 12], [30, -12], [30, 12], [-10, 0]]) {
    const x = O[0] + s * UX + t * WX;
    const z = O[1] + s * UZ + t * WZ;
    G = Math.max(G, groundAt(x, z, -Infinity));
  }
  if (!isFinite(G)) G = 40;
  const BASE = -6; // 땅 밑으로 묻을 깊이

  const brick = patternMat('MDC_Brick', '#9a4a36', 'mdc-brick-v1', BRICK, { emissive: '#ffb27a' });
  const slate = patternMat('MDC_Slate', '#4a4f55', 'mdc-slate-v1', SLATE, { roughness: 0.7 });
  const stone = new THREE.MeshStandardMaterial({ name: 'MDC_Stone', color: '#b9b2a6', roughness: 0.8, emissive: '#ffd2a0', emissiveIntensity: 0 });
  const winMat = new THREE.MeshStandardMaterial({ name: 'MDC_StainedGlass', color: '#1d2638', roughness: 0.25, metalness: 0.4, emissive: '#ffb45e', emissiveIntensity: 0 });
  const roseMat = new THREE.MeshStandardMaterial({ name: 'MDC_Rose', color: '#2a2440', roughness: 0.3, emissive: '#8f7dff', emissiveIntensity: 0 });
  const clockMat = new THREE.MeshStandardMaterial({ name: 'MDC_Clock', color: '#efe9da', roughness: 0.4, emissive: '#fff2cc', emissiveIntensity: 0 });
  const darkMetal = new THREE.MeshStandardMaterial({ name: 'MDC_DarkMetal', color: '#2a2d30', roughness: 0.5, metalness: 0.7 });
  const crossMat = new THREE.MeshStandardMaterial({ name: 'MDC_Cross', color: '#d9d6cc', roughness: 0.4, metalness: 0.5, emissive: '#fff6dd', emissiveIntensity: 0 });

  const B = [];
  const S = [];
  const ST = [];
  const W = [];
  const R = [];
  const C = [];
  const D = [];
  const X = [];

  // ── 몸통 ──
  // 측랑 포함 아랫몸 (s 0~L, 처마 AISLE_H)
  B.push(box(L_NAVE, AISLE_H - BASE, HALF * 2, L_NAVE / 2, (AISLE_H + BASE) / 2, 0));
  // 신랑 높은 벽 (클리어스토리)
  B.push(box(L_NAVE, CLER_H - AISLE_H + 0.2, NAVE_HALF * 2, L_NAVE / 2, (CLER_H + AISLE_H) / 2, 0));
  // 앱스: 바깥 반원(측랑 높이) + 안쪽 높은 반원
  B.push(apse(HALF, AISLE_H - BASE, BASE));
  B.push(apse(NAVE_HALF, CLER_H - BASE, BASE));
  // 앱스 단면 막음(바닥 위는 몸통이 가려줌, 위쪽 클리어스토리 높이만 필요없음)
  // 지붕
  S.push(gableRoof(0, L_NAVE, NAVE_HALF, CLER_H, RIDGE_H, 0.6));
  S.push(leanRoof(0, L_NAVE, NAVE_HALF, HALF + 0.5, AISLE_H + 3.2, AISLE_H - 0.2));
  S.push(leanRoof(0, L_NAVE, -NAVE_HALF, -HALF - 0.5, AISLE_H + 3.2, AISLE_H - 0.2));
  S.push(apseRoof(HALF + 0.5, AISLE_H - 0.2, 3.6));
  S.push(apseRoof(NAVE_HALF + 0.6, CLER_H, RIDGE_H - CLER_H));
  // 정면 위 신랑 박공벽 (종탑 양옆으로 보임)
  B.push(gableWall(L_NAVE + 0.02, NAVE_HALF, CLER_H, RIDGE_H - 0.3, 1));
  // 처마 돌림띠
  ST.push(box(L_NAVE, 0.45, HALF * 2 + 0.6, L_NAVE / 2, AISLE_H - 0.1, 0));
  ST.push(box(L_NAVE, 0.4, NAVE_HALF * 2 + 0.5, L_NAVE / 2, CLER_H - 0.1, 0));
  ST.push(box(L_NAVE + 0.4, 1.0, HALF * 2 + 0.8, L_NAVE / 2, 0.4, 0)); // 기단

  // 버팀벽 + 측창 + 클리어스토리 창 (칸 간격 4.8m)
  const BAYS = 6;
  const bay = L_NAVE / BAYS;
  for (let i = 0; i <= BAYS; i++) {
    const s = i * bay;
    for (const sg of [-1, 1]) {
      B.push(box(1.1, AISLE_H + 1.5 - BASE, 1.4, Math.min(L_NAVE - 0.5, Math.max(0.5, s)), (AISLE_H + 1.5 + BASE) / 2, sg * (HALF + 0.7)));
      ST.push(new THREE.ConeGeometry(0.75, 2.2, 4).rotateY(Math.PI / 4).translate(Math.min(L_NAVE - 0.5, Math.max(0.5, s)), AISLE_H + 2.6, sg * (HALF + 0.7)));
    }
    if (i < BAYS) {
      const c = s + bay / 2;
      for (const sg of [-1, 1]) {
        lancet(W, 't', sg, [c, sg * HALF], 2.4, 1.6, 6.2);
        lancet(W, 't', sg, [c - 0.9, sg * NAVE_HALF], AISLE_H + 3.6, 0.8, 3.0);
        lancet(W, 't', sg, [c + 0.9, sg * NAVE_HALF], AISLE_H + 3.6, 0.8, 3.0);
      }
    }
  }
  // 앱스 창 (반원 둘레)
  for (let k = 1; k < 8; k++) {
    const a = Math.PI / 2 + (k / 8) * Math.PI; // s<0 반원
    const cs = Math.cos(a);
    const ct = Math.sin(a);
    const g = [];
    lancet(g, 't', 1, [0, 0], 2.4, 1.5, 6.0, 0);
    const m = new THREE.Matrix4().makeRotationY(-a + Math.PI / 2).setPosition(cs * (HALF + 0.08), 0, ct * (HALF + 0.08));
    g[0].applyMatrix4(m);
    W.push(g[0]);
    const g2 = [];
    lancet(g2, 't', 1, [0, 0], AISLE_H + 3.4, 0.9, 3.0, 0);
    g2[0].applyMatrix4(new THREE.Matrix4().makeRotationY(-a + Math.PI / 2).setPosition(cs * (NAVE_HALF + 0.08), 0, ct * (NAVE_HALF + 0.08)));
    W.push(g2[0]);
  }
  // 정면 측랑 끝벽 창 (종탑 양옆)
  for (const sg of [-1, 1]) {
    lancet(W, 's', 1, [L_NAVE, sg * 10.5], 2.6, 2.2, 6.5);
  }
  // 정면 모서리 첨탑
  for (const sg of [-1, 1]) {
    B.push(box(1.6, AISLE_H + 3 - BASE, 1.6, L_NAVE + 0.3, (AISLE_H + 3 + BASE) / 2, sg * (HALF + 0.3)));
    ST.push(new THREE.ConeGeometry(1.1, 4, 4).rotateY(Math.PI / 4).translate(L_NAVE + 0.3, AISLE_H + 5, sg * (HALF + 0.3)));
  }

  // ── 종탑 ──
  const TC = (T0 + T1) / 2;
  const TD = T1 - T0;
  B.push(box(TD, TOWER_TOP - BASE, TW * 2, TC, (TOWER_TOP + BASE) / 2, 0));
  // 모서리 버팀벽
  for (const ds of [-1, 1]) {
    for (const dt of [-1, 1]) {
      B.push(box(1.5, TOWER_TOP + 1 - BASE, 1.5, TC + ds * (TD / 2 + 0.2), (TOWER_TOP + 1 + BASE) / 2, dt * (TW + 0.2)));
      ST.push(new THREE.ConeGeometry(0.9, 4.5, 4).rotateY(Math.PI / 4).translate(TC + ds * (TD / 2 + 0.2), TOWER_TOP + 3.25, dt * (TW + 0.2)));
    }
  }
  ST.push(box(TD + 0.8, 0.6, TW * 2 + 0.8, TC, TOWER_TOP, 0));
  ST.push(box(TD + 0.6, 0.45, TW * 2 + 0.6, TC, 13.2, 0));
  // 정면 큰 아치 문 + 그 위 장미창 + 시계 + 종루 창
  lancet(D, 's', 1, [T1, 0], 0.2, 4.2, 7.6, 0.5);
  ST.push(box(0.6, 8.4, 5.4, T1 + 0.15, 4.2, 0)); // 문틀 돌 (문 뒤 살짝 나온 판)
  {
    const rose = new THREE.CircleGeometry(2.2, 24).rotateY(Math.PI / 2).translate(T1 + 0.12, 10.2, 0);
    R.push(rose);
    ST.push(new THREE.RingGeometry(2.2, 2.6, 24).rotateY(Math.PI / 2).translate(T1 + 0.14, 10.2, 0));
  }
  // 시계 (앞면)
  C.push(new THREE.CircleGeometry(1.5, 24).rotateY(Math.PI / 2).translate(T1 + 0.12, 16.4, 0));
  X.push(box(0.08, 1.1, 0.14, T1 + 0.2, 16.85, 0));
  X.push(box(0.08, 0.14, 0.85, T1 + 0.2, 16.4, 0.35));
  // 종루 창 (네 면에 쌍창)
  for (const dt of [-1.3, 1.3]) {
    lancet(D, 's', 1, [T1, dt], 19.5, 1.5, 5.5, 0.1);
    lancet(D, 's', -1, [T0, dt], 19.5, 1.5, 5.5, 0.1);
    lancet(D, 't', 1, [TC + dt, TW], 19.5, 1.5, 5.5, 0.1);
    lancet(D, 't', -1, [TC + dt, -TW], 19.5, 1.5, 5.5, 0.1);
  }
  // 팔각 첨탑
  S.push(new THREE.ConeGeometry(TW * 0.95, SPIRE_TOP - TOWER_TOP - 1.5, 8, 1, false).rotateY(Math.PI / 8).translate(TC, TOWER_TOP + (SPIRE_TOP - TOWER_TOP - 1.5) / 2 + 0.3, 0));
  // 첨탑 아랫단 작은 지붕창 (네 방향)
  for (const [ds, dt] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const g = new THREE.ConeGeometry(0.9, 3.2, 4).rotateY(Math.PI / 4).translate(TC + ds * 4.1, TOWER_TOP + 2.6, dt * 4.1);
    S.push(g);
  }
  // 십자가
  X.push(box(0.25, 3.0, 0.25, TC, SPIRE_TOP + 0.6, 0));
  X.push(box(0.25, 0.25, 1.5, TC, SPIRE_TOP + 1.2, 0));

  // 로컬(s, y, t) → 청크 좌표: 축 회전 + 위치, 높이 G
  const M = new THREE.Matrix4().makeRotationY(ANG).setPosition(O[0], G, O[1]);
  const mk = (list, m, name, cast = true) => {
    if (!list.length) return;
    const geo = mergeGeometries(list.map((q) => {
      const g = q.index ? q.toNonIndexed() : q;
      if (g.attributes.uv) g.deleteAttribute('uv');
      if (g.attributes.normal) g.deleteAttribute('normal');
      return g;
    }));
    geo.applyMatrix4(M);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, m);
    mesh.name = name;
    mesh.castShadow = cast && !LITE;
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  // 벽돌 무늬는 회전 뒤 좌표에 그려지도록 재질 쪽 vLP = position (청크 좌표)
  mk(B, brick, 'MDC_BrickBody');
  mk(S, slate, 'MDC_SlateRoofs');
  mk(ST, stone, 'MDC_StoneTrim');
  mk(W, winMat, 'MDC_Windows', false);
  mk(D, darkMetal, 'MDC_Openings', false);
  mk(R, roseMat, 'MDC_RoseWindow', false);
  mk(C, clockMat, 'MDC_Clock', false);
  mk(X, crossMat, 'MDC_Cross');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
    brick.emissiveIntensity = 0.12 * lit; // 투광 조명
    stone.emissiveIntensity = 0.22 * lit;
    winMat.emissiveIntensity = 0.85 * lit;
    roseMat.emissiveIntensity = 0.8 * lit;
    clockMat.emissiveIntensity = 0.9 * lit;
    crossMat.emissiveIntensity = 1.2 * lit;
  }
  setNight(0);
  return { root, setNight };
}
