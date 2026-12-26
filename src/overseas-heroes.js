// 해외 랜드마크 실사 건축 고증 모델 오버레이 (GLB 파일은 건드리지 않고, 사본에서 저폴리 구 메쉬만 숨긴 뒤 정밀 재건축)
// 대상: paris-eiffel (에펠탑·샹드마르스), london-bigben (빅벤·웨스트민스터궁),
//      rome-colosseum (콜로세움 4층 아케이드·파괴 단면·지하 히포게움),
//      sydney-opera (구면 립 조개껍질 지붕·글레이즈 타일·화강암 콘코스),
//      agra-tajmahal (타지마할 마크라나 백대리석·이완·양파 돔·4대 미나렛·사암 모스크/자왑·수로),
//      rio-christ (코르코바두 전망대·8m 기단·30m 아르데코 구세주 예수상).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { envCube, setEnvNight } from './landmark-models.js?v=300';
import { attachLocalReflection } from './local-reflection.js?v=300';

const LITE = typeof location !== 'undefined' && /(?:\?|&)lite=1/.test(location.search);

function makeRayGroundFinder(model) {
  const terrain = [];
  model.traverse((o) => {
    if (o.isMesh && !o.userData.overlay && /Terrain/i.test(o.name || '')) terrain.push(o);
  });
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const rc = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const p = new THREE.Vector3();
  return (x, z, fallback = 0) => {
    if (!terrain.length) return fallback;
    p.set(x, 600, z).applyMatrix4(model.matrixWorld);
    rc.set(p, down);
    const hits = rc.intersectObjects(terrain, false);
    if (hits.length > 0) return hits[0].point.applyMatrix4(inv).y;
    return fallback;
  };
}

function addPart(buckets, key, geo) {
  if (!geo) return;
  let arr = buckets[key];
  if (!arr) buckets[key] = arr = [];
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  arr.push(g);
}

function flushBuckets(root, buckets, matMap, prefix) {
  for (const [key, list] of Object.entries(buckets)) {
    if (!list.length || !matMap[key]) continue;
    const geo = mergeGeometries(list);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, matMap[key]);
    m.name = `${prefix}_${key}`;
    m.castShadow = !LITE;
    m.receiveShadow = true;
    root.add(m);
  }
}

function addStrut(buckets, key, a, b, rad = 0.45, segs = 5) {
  const v0 = new THREE.Vector3(...a);
  const v1 = new THREE.Vector3(...b);
  const len = v0.distanceTo(v1);
  if (len < 0.05) return;
  const g = new THREE.CylinderGeometry(rad * 0.9, rad, len, segs, 1, false);
  const mid = v0.clone().add(v1).multiplyScalar(0.5);
  const dir = v1.clone().sub(v0).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const mat = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(mat);
  addPart(buckets, key, g);
}

function addBox(buckets, key, w, h, d, x, y, z, rotY = 0, rotX = 0, rotZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  addPart(buckets, key, g);
}

// =========================================================================
// 1. 에펠탑 정밀 고증 (330m 철골 트러스·4각 아치·3층 전망대·금빛 야간 조명·스파클 비콘)
// =========================================================================
export function buildParisEiffelHero(model, hideNodes) {
  hideNodes(model, /^(Plaza|Pier|LegLow|Deck1|LegMid|Deck2|UpperShaft|Deck3|Spire|Beacon)/);
  const groundAt = makeRayGroundFinder(model);
  const gz = groundAt(0, 0, 2.0);
  const root = new THREE.Group();
  root.name = 'ParisEiffelHero';
  root.position.set(0, gz - 0.5, 0);
  root.rotation.y = Math.PI / 4; // 샹드마르스 - 트로카데로 대각 축 정렬

  const B = {};
  const H = 330.0;
  // 높이 t(0~1)에서 다리 중심 반폭 (실제 에펠탑 기수 62.5m 반폭 → 포물선 수렴)
  const spanAt = (y) => {
    if (y <= 57.6) return 44.0 - (44.0 - 27.5) * (y / 57.6);
    if (y <= 115.7) return 27.5 - (27.5 - 15.2) * ((y - 57.6) / 58.1);
    if (y <= 276.1) return 15.2 * Math.pow(1 - (y - 115.7) / 178.0, 0.88);
    return 3.2 * Math.max(0.15, 1 - (y - 276.1) / 55.0);
  };
  const legWAt = (y) => (y < 57.6 ? 12.2 - 3.6 * (y / 57.6) : y < 115.7 ? 8.6 - 3.2 * ((y - 57.6) / 58.1) : 5.4 - 2.6 * ((y - 115.7) / 160.4));

  // 광장 대리석 기단 & 사각 화단
  addBox(B, 'stone', 142, 1.4, 142, 0, 0.6, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 44;
      const pz = sz * 44;
      addBox(B, 'stone', 19.5, 6.2, 19.5, px, 3.1, pz);
      addBox(B, 'stone', 17.5, 1.2, 17.5, px, 6.7, pz);
    }
  }

  // 4개 경사 철골 트러스 기둥 (0m -> 276.1m)
  const legSeam = [0, 14, 28, 43, 57.6, 76, 96, 115.7, 145, 176, 208, 242, 276.1];
  for (let i = 0; i < legSeam.length - 1; i++) {
    const y0 = legSeam[i];
    const y1 = legSeam[i + 1];
    const s0 = spanAt(y0);
    const s1 = spanAt(y1);
    const w0 = legWAt(y0) * 0.45;
    const w1 = legWAt(y1) * 0.45;
    const rad = y0 < 60 ? 1.05 : y0 < 120 ? 0.85 : 0.62;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const c0 = [sx * s0, y0, sz * s0];
        const c1 = [sx * s1, y1, sz * s1];
        for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          addStrut(B, 'iron',
            [c0[0] + ox * w0, c0[1], c0[2] + oz * w0],
            [c1[0] + ox * w1, c1[1], c1[2] + oz * w1],
            rad, 5
          );
        }
        // X 브레이싱 가로대
        addStrut(B, 'iron', [c0[0] - w0, y0, c0[2] - w0], [c1[0] + w1, y1, c1[2] - w1], rad * 0.55, 4);
        addStrut(B, 'iron', [c0[0] + w0, y0, c0[2] + w0], [c1[0] - w1, y1, c1[2] + w1], rad * 0.55, 4);
        addStrut(B, 'iron', [c0[0] - w0, y0, c0[2] - w0], [c0[0] + w0, y0, c0[2] + w0], rad * 0.6, 4);
      }
    }
  }

  // 1층 아치 스커트 (4면 반원 장식 아치)
  const ARCH_SEGS = 14;
  for (let side = 0; side < 4; side++) {
    const isX = side < 2;
    const sign = side % 2 === 0 ? 1 : -1;
    for (let k = 0; k < ARCH_SEGS; k++) {
      const a0 = (k / ARCH_SEGS) * Math.PI;
      const a1 = ((k + 1) / ARCH_SEGS) * Math.PI;
      const span = 29.0;
      const rH = 38.0;
      const t0 = -Math.cos(a0) * span;
      const y0 = 16.0 + Math.sin(a0) * rH;
      const t1 = -Math.cos(a1) * span;
      const y1 = 16.0 + Math.sin(a1) * rH;
      const p0 = isX ? [sign * spanAt(y0), y0, t0] : [t0, y0, sign * spanAt(y0)];
      const p1 = isX ? [sign * spanAt(y1), y1, t1] : [t1, y1, sign * spanAt(y1)];
      addStrut(B, 'iron', p0, p1, 0.95, 5);
    }
  }

  // 1층(57.6m)·2층(115.7m)·3층(276.1m) 전망대 데크 & 금빛 프리즈 띠
  addBox(B, 'iron', 68, 5.4, 68, 0, 58.0, 0);
  addBox(B, 'goldTrim', 70, 1.3, 70, 0, 55.2, 0);
  addBox(B, 'glass', 58, 3.6, 58, 0, 62.0, 0);

  addBox(B, 'iron', 42, 4.6, 42, 0, 116.0, 0);
  addBox(B, 'goldTrim', 44, 1.1, 44, 0, 113.5, 0);
  addBox(B, 'glass', 35, 3.2, 35, 0, 119.5, 0);

  addBox(B, 'iron', 18.5, 5.5, 18.5, 0, 276.5, 0);
  addBox(B, 'glass', 15.8, 4.2, 15.8, 0, 281.0, 0);
  addBox(B, 'iron', 11.0, 5.0, 11.0, 0, 286.0, 0);

  // 최상부 첨탑 & 방송 안테나 (288.5m -> 330m)
  addStrut(B, 'iron', [0, 288, 0], [0, 314, 0], 1.3, 8);
  addStrut(B, 'steel', [0, 314, 0], [0, H, 0], 0.42, 6);

  const ironMat = new THREE.MeshStandardMaterial({ name: 'EiffelBronzeIron', color: 0x5c4636, roughness: 0.56, metalness: 0.62, emissive: 0xd97706, emissiveIntensity: 0 });
  const goldTrimMat = new THREE.MeshStandardMaterial({ name: 'EiffelGlow', color: 0x8b6b43, roughness: 0.42, metalness: 0.72, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const stoneMat = new THREE.MeshStandardMaterial({ name: 'ParisLimestone', color: 0xd6cfc0, roughness: 0.88, metalness: 0.04 });
  const glassMat = new THREE.MeshStandardMaterial({ name: 'EiffelObsGlass', color: 0x2c4a63, roughness: 0.16, metalness: 0.65, emissive: 0xfef08a, emissiveIntensity: 0 });
  const steelMat = new THREE.MeshStandardMaterial({ name: 'EiffelSpireSteel', color: 0xcbd5e1, roughness: 0.35, metalness: 0.85, emissive: 0xfef08a, emissiveIntensity: 0 });
  flushBuckets(root, B, { iron: ironMat, goldTrim: goldTrimMat, stone: stoneMat, glass: glassMat, steel: steelMat }, 'Eiffel');

  // 정상부 회전 쌍둥이 황금빛 서치라이트 콘
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const coneA = new THREE.ConeGeometry(18, 220, 16, 1, true);
  coneA.translate(0, -110, 0);
  coneA.rotateZ(Math.PI / 2);
  const coneB = new THREE.ConeGeometry(18, 220, 16, 1, true);
  coneB.translate(0, -110, 0);
  coneB.rotateZ(-Math.PI / 2);
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, 287.5, 0);
  beaconGroup.add(new THREE.Mesh(coneA, beamMat), new THREE.Mesh(coneB, beamMat));
  root.add(beaconGroup);

  let night = 0;
  function setNight(b) {
    night = THREE.MathUtils.clamp(b, 0, 1);
    const lit = THREE.MathUtils.smoothstep(night, 0.25, 0.88);
    ironMat.emissiveIntensity = 0.28 * lit;
    goldTrimMat.emissiveIntensity = 0.72 * lit;
    glassMat.emissiveIntensity = 0.65 * lit;
    steelMat.emissiveIntensity = 0.85 * lit;
    beamMat.opacity = 0.24 * lit;
    beaconGroup.visible = lit > 0.03;
  }
  function tick(dt, t) {
    beaconGroup.rotation.y += dt * 0.65;
    if (night > 0.4) {
      const sparkle = 0.85 + 0.35 * Math.sin(t * 9.0) * Math.cos(t * 5.3);
      goldTrimMat.emissiveIntensity = 0.72 * night * sparkle;
    }
  }
  setNight(0);
  return { root, setNight, tick };
}

// =========================================================================
// 2. 런던 빅벤(엘리자베스 타워 96m) + 웨스트민스터 궁전 고딕 리버사이드 정밀 고증
// =========================================================================
export function buildLondonBigBenHero(model, hideNodes) {
  hideNodes(model, /^(BigBenShaft|Belfry|Clock|BigBenRoof)/);
  const groundAt = makeRayGroundFinder(model);
  const gz = groundAt(0, 0, 2.0);
  const root = new THREE.Group();
  root.name = 'LondonWestminsterHero';
  root.position.set(0, gz - 0.6, 0);

  const B = {};
  // 엘리자베스 타워 (Bath stone 12m 정방형 사프트 → 55m 시계부 → 첨탑 96m)
  addBox(B, 'stone', 13.8, 8.0, 13.8, 0, 4.0, 0);
  addBox(B, 'stone', 12.2, 49.0, 12.2, 0, 32.5, 0);
  // 4모서리 수직 고딕 필라스터 리브 & 중간 코니스
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(B, 'trim', 1.6, 58.0, 1.6, sx * 5.8, 29.0, sz * 5.8);
    }
  }
  for (const ry of [18, 32, 46, 56.5]) addBox(B, 'trim', 13.0, 0.9, 13.0, 0, ry, 0);

  // 시계부 큐브 (57m..70.5m) & 4면 7.0m 발광 시계 문자판
  addBox(B, 'stone', 14.0, 13.5, 14.0, 0, 63.8, 0);
  addBox(B, 'gold', 14.4, 0.9, 14.4, 0, 57.2, 0);
  addBox(B, 'gold', 14.6, 1.0, 14.6, 0, 70.6, 0);
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const fx = Math.sin(a) * 7.08;
    const fz = Math.cos(a) * 7.08;
    const dialG = new THREE.CylinderGeometry(3.45, 3.45, 0.25, 24);
    dialG.rotateX(Math.PI / 2);
    dialG.rotateY(a);
    dialG.translate(fx, 63.8, fz);
    addPart(B, 'clock', dialG);
    const frameG = new THREE.CylinderGeometry(3.85, 3.85, 0.16, 24);
    frameG.rotateX(Math.PI / 2);
    frameG.rotateY(a);
    frameG.translate(fx * 0.99, 63.8, fz * 0.99);
    addPart(B, 'gold', frameG);
  }

  // 벨프리 종루 아케이드 + 2단 뾰족 고딕 지붕 + 에이르턴 라이트(상단 램프)
  addBox(B, 'trim', 11.4, 9.5, 11.4, 0, 75.5, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(B, 'trim', 1.4, 11.0, 1.4, sx * 5.4, 76.2, sz * 5.4);
      const pin = new THREE.ConeGeometry(0.65, 4.5, 4);
      pin.rotateY(Math.PI / 4);
      pin.translate(sx * 5.4, 83.8, sz * 5.4);
      addPart(B, 'gold', pin);
    }
  }
  const lowerRoof = new THREE.ConeGeometry(8.5, 8.2, 4);
  lowerRoof.rotateY(Math.PI / 4);
  lowerRoof.translate(0, 84.0, 0);
  addPart(B, 'slate', lowerRoof);
  addBox(B, 'gold', 3.4, 3.2, 3.4, 0, 88.2, 0);
  const spire = new THREE.ConeGeometry(2.8, 9.5, 4);
  spire.rotateY(Math.PI / 4);
  spire.translate(0, 93.8, 0);
  addPart(B, 'slate', spire);
  const lantern = new THREE.SphereGeometry(0.95, 12, 10);
  lantern.translate(0, 88.5, 0);
  addPart(B, 'clock', lantern);

  // 인접 웨스트민스터 궁전 고딕 파사드 (서-남서쪽 템스 강변)
  addBox(B, 'stone', 24, 18, 96, -24, 9, 44);
  addBox(B, 'slate', 22, 4.5, 94, -24, 20.2, 44);
  for (let zi = 0; zi <= 8; zi++) {
    const zPos = 2 + zi * 10.8;
    addBox(B, 'trim', 1.8, 22, 1.8, -11.5, 11, zPos);
    const p = new THREE.ConeGeometry(0.75, 4.2, 4);
    p.rotateY(Math.PI / 4);
    p.translate(-11.5, 24.0, zPos);
    addPart(B, 'trim', p);
  }

  const stoneMat = new THREE.MeshStandardMaterial({ name: 'BigBenBathStone', color: 0xc9b58e, roughness: 0.86, metalness: 0.04, emissive: 0xd99b4e, emissiveIntensity: 0 });
  const trimMat = new THREE.MeshStandardMaterial({ name: 'BigBenTrim', color: 0xa68e65, roughness: 0.82, metalness: 0.08 });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'BigBenSlateRoof', color: 0x334155, roughness: 0.45, metalness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({ name: 'BigBenGold', color: 0xd4a948, roughness: 0.32, metalness: 0.78, emissive: 0xfbbf24, emissiveIntensity: 0 });
  const clockMat = new THREE.MeshStandardMaterial({ name: 'ClockFace', color: 0xfef9e7, roughness: 0.35, emissive: 0xfde68a, emissiveIntensity: 0.14 });
  flushBuckets(root, B, { stone: stoneMat, trim: trimMat, slate: slateMat, gold: goldMat, clock: clockMat }, 'BigBen');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    stoneMat.emissiveIntensity = 0.22 * lit;
    goldMat.emissiveIntensity = 0.48 * lit;
    clockMat.emissiveIntensity = 0.14 + 0.85 * lit;
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 3. 로마 콜로세움 정밀 고증 (189×156×48.5m 타원형 4층 트라버틴 아케이드·파손 단면·지하 히포게움)
// =========================================================================
export function buildRomeColosseumHero(model, hideNodes) {
  hideNodes(model, /^(ArenaSand|Wall_|Arch_|Hypo_|ColosseumRings)/);
  const groundAt = makeRayGroundFinder(model);
  const gz = groundAt(0, 0, 2.0);
  const root = new THREE.Group();
  root.name = 'RomeColosseumHero';
  root.position.set(0, gz - 0.8, 0);
  root.rotation.y = (-24 * Math.PI) / 180;

  const B = {};
  const RX = 94.5;
  const RZ = 78.0;
  const BAYS = 72;
  const TIER_H = 12.1;

  // 타원형 아레나 모래바닥 (일부 목재 복원 데크 + 나머지 지하 미로)
  const sandG = new THREE.CylinderGeometry(42, 42, 1.0, 48);
  sandG.scale(1.0, 1.0, 0.62);
  sandG.translate(0, 0.4, 0);
  addPart(B, 'sand', sandG);

  // 지하 히포게움 동심 석조 미로 벽들
  for (const rScale of [0.35, 0.56, 0.78]) {
    for (let k = 0; k < 18; k++) {
      const a0 = (k / 18) * Math.PI * 2;
      const a1 = ((k + 0.72) / 18) * Math.PI * 2;
      const mx = Math.cos((a0 + a1) * 0.5) * 40 * rScale;
      const mz = Math.sin((a0 + a1) * 0.5) * 25 * rScale;
      addBox(B, 'hypo', 9.0 * rScale, 3.6, 1.3, mx, 1.8, mz, -(a0 + a1) * 0.5);
    }
  }

  // 트라버틴 외벽 72베이 (남측 완전 보존 4층 = 48.5m, 북측 파손 외곽선 2층 = 24m)
  for (let i = 0; i < BAYS; i++) {
    const a = (i / BAYS) * Math.PI * 2;
    const intactFactor = Math.sin(a); // +1 남쪽 보존측 4층, -1 북쪽 2층 붕괴측
    const tiers = intactFactor > -0.15 ? 4 : intactFactor > -0.45 ? 3 : 2;
    const xOut = Math.cos(a) * RX;
    const zOut = Math.sin(a) * RZ;
    const bayW = ((Math.PI * 2 * Math.hypot(RX * Math.sin(a), RZ * Math.cos(a))) / BAYS) * 0.96;
    const yaw = -Math.atan2(RX * Math.sin(a), RZ * Math.cos(a));

    for (let t = 0; t < tiers; t++) {
      const y0 = t * TIER_H;
      const yc = y0 + TIER_H * 0.5;
      // 좌우 기둥 (아케이드 열주)
      addBox(B, 'travertine', 1.9, TIER_H, 4.2, xOut + Math.cos(a + Math.PI / 2) * (bayW * 0.36), yc, zOut + Math.sin(a + Math.PI / 2) * (bayW * 0.36), yaw);
      // 층간 엔태블러처(돌출 코니스 띠)
      addBox(B, 'travertine', bayW + 0.5, 1.8, 5.0, xOut, y0 + TIER_H - 0.9, zOut, yaw);
      if (t === 3) {
        // 4층 아티카벽 (창 있는 솔리드 벽)
        addBox(B, 'travertine', bayW, TIER_H - 2.0, 2.8, xOut, yc - 0.5, zOut, yaw);
      } else {
        // 아치 상부 인방 & 야간 내부 아치 오렌지 조명 깊이감
        addBox(B, 'travertine', bayW, 2.4, 3.6, xOut, y0 + TIER_H - 2.2, zOut, yaw);
        addBox(B, 'innerGlow', bayW * 0.58, TIER_H - 4.0, 1.6, Math.cos(a) * (RX - 3.6), yc - 1.0, Math.sin(a) * (RZ - 3.6), yaw);
      }
    }

    // 내부 2중 방사형 벽체 + 관중석 카베아(Cavea) 계단식 경사
    const rIn = 0.62;
    const xIn = Math.cos(a) * RX * rIn;
    const zIn = Math.sin(a) * RZ * rIn;
    addBox(B, 'brick', bayW * 0.45, 14.0, 22.0, (xOut * 0.72 + xIn * 0.28), 8.5, (zOut * 0.72 + zIn * 0.28), yaw, 0.38);
  }

  // 인접 콘스탄티누스 개선문 (남서쪽 광장 x≈-175, z≈-85 방향, 서남 측 ~140m)
  addBox(B, 'travertine', 25.0, 21.0, 7.2, -135, 10.5, -52, 0.45);
  addBox(B, 'innerGlow', 6.5, 11.5, 7.6, -135, 5.8, -52, 0.45);

  const travMat = new THREE.MeshStandardMaterial({ name: 'Travertine', color: 0xdccbb1, roughness: 0.86, metalness: 0.04, emissive: 0xb57b24, emissiveIntensity: 0 });
  const brickMat = new THREE.MeshStandardMaterial({ name: 'RomeInnerBrick', color: 0xa87654, roughness: 0.90 });
  const sandMat = new THREE.MeshStandardMaterial({ name: 'RomeArenaSand', color: 0xc2a87e, roughness: 0.94 });
  const hypoMat = new THREE.MeshStandardMaterial({ name: 'RomeHypogeum', color: 0x7a6550, roughness: 0.92 });
  const glowMat = new THREE.MeshStandardMaterial({ name: 'ColosseumGlow', color: 0x452c1a, roughness: 0.75, emissive: 0xf59e0b, emissiveIntensity: 0.14 });
  flushBuckets(root, B, { travertine: travMat, brick: brickMat, sand: sandMat, hypo: hypoMat, innerGlow: glowMat }, 'Colosseum');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    travMat.emissiveIntensity = 0.24 * lit;
    glowMat.emissiveIntensity = 0.14 + 0.92 * lit;
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 4. 시드니 오페라하우스 정밀 고증 (화강암 포디움 콘코스 + 구면 리브 세일 쉘 10기 + 청동 커튼월 유리)
// =========================================================================
export function buildSydneyOperaHero(model, hideNodes) {
  hideNodes(model, /^(BennelongDeck|Shell_|ShellGlass_)/);
  const groundAt = makeRayGroundFinder(model);
  const gz = Math.max(0.5, groundAt(0, 0, 1.5));
  const root = new THREE.Group();
  root.name = 'SydneyOperaHero';
  root.position.set(0, gz - 0.5, 0);

  const B = {};
  // 베넬롱 포인트 붉은 화강암 대지 & 광장 기념비 계단
  addBox(B, 'podium', 120, 7.0, 185, 0, 3.5, 0);
  for (let s = 0; s < 5; s++) {
    addBox(B, 'podium', 94 - s * 4, 1.4, 26, 0, 1.0 + s * 1.2, 92 - s * 3.5);
  }

  // 조개껍질(구면 잘라낸 쉘) 빌더 helper
  function addOperaSail(cx, cy, cz, yaw, h, w, d, tiltX) {
    const segs = 12;
    const pts = [];
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const arc = Math.sin(u * Math.PI);
      const r = w * (0.22 + 0.78 * arc);
      const y = h * Math.pow(u, 0.78);
      const zOff = (1 - u) * d * 0.45 * Math.cos(u * 1.1);
      pts.push([r, y, zOff]);
    }
    for (let k = 0; k < segs; k++) {
      const p0 = pts[k];
      const p1 = pts[k + 1];
      const thickness = 1.6;
      const ym = 0.5 * (p0[1] + p1[1]);
      const zm = 0.5 * (p0[2] + p1[2]);
      const slH = Math.max(1.0, Math.hypot(p1[1] - p0[1], p1[2] - p0[2]) + 1.4);
      const avgW = p0[0] + p1[0];
      const g = new THREE.BoxGeometry(avgW, slH, thickness);
      g.rotateX(tiltX + (k / segs) * 0.45);
      g.translate(0, ym, zm);
      g.rotateY(yaw);
      g.translate(cx, cy, cz);
      addPart(B, 'shell', g);
    }
    // 유리 커튼월 부채꼴 마구리
    const glassG = new THREE.CylinderGeometry(w * 0.85, w * 0.92, h * 0.58, 10, 1, false, -0.5, 1.0);
    glassG.rotateX(tiltX + 0.2);
    glassG.translate(0, h * 0.32, d * 0.16);
    glassG.rotateY(yaw);
    glassG.translate(cx, cy, cz);
    addPart(B, 'glass', glassG);
  }

  // 대형 콘서트홀(서측 그룹 4쉘) + 조안 서덜랜드 극장(동측 그룹 4쉘) + 베넬롱 레스토랑(전면 2쉘)
  for (const [cx, cz, yaw, h, w, d, tilt] of [
    [-22, -24, 0.08, 42, 24, 28, 0.28],
    [-22, -46, 0.08, 58, 28, 32, 0.22],
    [-22, -62, 0.08, 46, 25, 28, -0.25],
    [-22, -4, 0.08, 28, 20, 24, 0.35],
    [22, -14, -0.06, 36, 21, 26, 0.26],
    [22, -36, -0.06, 50, 24, 30, 0.20],
    [22, -54, -0.06, 38, 21, 24, -0.22],
    [22, 6, -0.06, 24, 17, 20, 0.32],
    [-4, 58, 0.45, 22, 16, 18, 0.30],
    [16, 54, -0.35, 20, 15, 17, 0.28]
  ]) {
    addOperaSail(cx, 7.0, cz, yaw, h, w, d, tilt);
  }

  const env = envCube();
  const shellMat = new THREE.MeshStandardMaterial({
    name: 'OperaShellGlazed',
    color: 0xf4efe6,
    roughness: 0.22,
    metalness: 0.28,
    envMap: env,
    envMapIntensity: 0.9,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0
  });
  const glassMat = new THREE.MeshStandardMaterial({
    name: 'OperaBronzeGlass',
    color: 0x2a3642,
    roughness: 0.14,
    metalness: 0.72,
    envMap: env,
    envMapIntensity: 1.15,
    emissive: 0xfde68a,
    emissiveIntensity: 0
  });
  const podiumMat = new THREE.MeshStandardMaterial({ name: 'OperaGraniteConcourse', color: 0xa89184, roughness: 0.85, metalness: 0.06 });
  flushBuckets(root, B, { shell: shellMat, glass: glassMat, podium: podiumMat }, 'Opera');

  const refl = attachLocalReflection(root, {
    center: new THREE.Vector3(0, 32, -20),
    match: (m) => m === shellMat || m === glassMat,
    intensity: (m) => (m === glassMat ? 1.2 : 0.85),
    size: 128,
    maxDist: 2100
  });

  function setNight(b) {
    refl.invalidate(b);
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    shellMat.emissiveIntensity = 0.26 * lit;
    glassMat.emissiveIntensity = 0.78 * lit;
  }
  setNight(0);
  return { root, setNight, dispose: () => refl.dispose() };
}

// =========================================================================
// 5. 아그라 타지마할 정밀 고증 (마크라나 대리석 기단·이완·양파 돔·4대 미나렛·양측 적사암 사원)
// =========================================================================
export function buildAgraTajHero(model, hideNodes) {
  hideNodes(model, /^(ReflectPool|Plinth|MainHall|Iwan|DomeDrum|OnionDome|MainFinial|Minaret)/);
  const groundAt = makeRayGroundFinder(model);
  const gz = groundAt(0, 0, 2.0);
  const root = new THREE.Group();
  root.name = 'AgraTajHero';
  root.position.set(0, gz - 0.5, 0);

  const B = {};
  // 적사암 하부 광장 플랫폼 (300m) + 95m×95m×7m 마크라나 백대리석 상단 기단
  addBox(B, 'sandstone', 295, 1.8, 125, 0, 0.9, 0);
  addBox(B, 'marble', 95, 7.0, 95, 0, 5.3, 0);

  // 모서리 꺾인 팔각 주묘당 (56×56×33m) + 4면 대형 피슈타크 아치(Pishtaq)
  addBox(B, 'marble', 56, 32, 56, 0, 24.8, 0);
  addBox(B, 'marble', 62, 32, 42, 0, 24.8, 0, Math.PI / 4);
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const fx = Math.sin(a) * 28.4;
    const fz = Math.cos(a) * 28.4;
    addBox(B, 'marble', 24, 36.5, 4.0, fx, 27.0, fz, a);
    addBox(B, 'arch', 14.5, 24.0, 2.6, Math.sin(a) * 28.0, 21.5, Math.cos(a) * 28.0, a);
  }

  // 원통형 드럼(12m) + 우아한 구근(양파) 중앙 돔(35m) + 금동 핀니얼 상륜
  const drum = new THREE.CylinderGeometry(13.8, 14.2, 11.5, 24);
  drum.translate(0, 46.5, 0);
  addPart(B, 'marble', drum);
  const onionG = new THREE.SphereGeometry(16.2, 24, 16);
  onionG.scale(1.0, 1.24, 1.0);
  onionG.translate(0, 62.5, 0);
  addPart(B, 'marble', onionG);
  const domeTip = new THREE.ConeGeometry(4.2, 10.5, 16);
  domeTip.translate(0, 82.0, 0);
  addPart(B, 'marble', domeTip);
  addStrut(B, 'gold', [0, 84, 0], [0, 95, 0], 0.45, 6);

  // 지붕 4모서리 차트리(Chhatri) 팔각 정자 돔
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = sx * 19.5;
      const cz = sz * 19.5;
      addBox(B, 'marble', 9.0, 6.5, 9.0, cx, 44.0, cz);
      const chD = new THREE.SphereGeometry(5.2, 14, 10);
      chD.translate(cx, 50.2, cz);
      addPart(B, 'marble', chD);
      addStrut(B, 'gold', [cx, 54.8, cz], [cx, 58.2, cz], 0.25, 5);
    }
  }

  // 4개 모서리 41.6m 가늘어지는 원통 미나렛 (3층 발코니 + 차트리)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const mx = sx * 43.0;
      const mz = sz * 43.0;
      const mBase = new THREE.CylinderGeometry(3.8, 4.4, 4.0, 8);
      mBase.translate(mx, 10.8, mz);
      addPart(B, 'marble', mBase);
      const mShaft = new THREE.CylinderGeometry(2.1, 3.6, 36.0, 14);
      mShaft.translate(mx, 30.8, mz);
      addPart(B, 'marble', mShaft);
      for (const by of [21, 33, 45]) {
        const ring = new THREE.CylinderGeometry(3.6, 3.2, 1.2, 12);
        ring.translate(mx, by, mz);
        addPart(B, 'marble', ring);
      }
      const topD = new THREE.SphereGeometry(2.6, 12, 8);
      topD.translate(mx, 50.8, mz);
      addPart(B, 'marble', topD);
    }
  }

  // 양쪽 적사암 사원 (서측 모스크 & 동측 자왑 대칭 게스트하우스)
  for (const sx of [-1, 1]) {
    const px = sx * 108;
    addBox(B, 'sandstone', 22, 17, 52, px, 10.5, 0);
    for (const dz of [-14, 0, 14]) {
      const d = new THREE.SphereGeometry(dz === 0 ? 6.5 : 4.5, 12, 8);
      d.translate(px, dz === 0 ? 22.5 : 21.0, dz);
      addPart(B, 'marble', d);
    }
  }

  // 남측 무굴 차르바그 반사 수로 + 중앙 분수대
  addBox(B, 'marble', 18, 0.8, 220, 0, 0.8, 165);
  addBox(B, 'pool', 14.5, 0.9, 214, 0, 0.95, 165);

  const marbleMat = new THREE.MeshStandardMaterial({ name: 'WhiteMarble', color: 0xf4f0e8, roughness: 0.42, metalness: 0.08, emissive: 0xd99b4e, emissiveIntensity: 0 });
  const sandstoneMat = new THREE.MeshStandardMaterial({ name: 'TajSandstone', color: 0x9b4d3e, roughness: 0.86, emissive: 0x7c2d12, emissiveIntensity: 0 });
  const archMat = new THREE.MeshStandardMaterial({ name: 'TajIwanShadow', color: 0x2c2623, roughness: 0.78, emissive: 0xfbbf24, emissiveIntensity: 0 });
  const goldMat = new THREE.MeshStandardMaterial({ name: 'TajFinialGold', color: 0xfacc15, roughness: 0.25, metalness: 0.85, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const poolMat = new THREE.MeshStandardMaterial({ name: 'TajPondWater', color: 0x165b73, roughness: 0.14, metalness: 0.35 });
  flushBuckets(root, B, { marble: marbleMat, sandstone: sandstoneMat, arch: archMat, gold: goldMat, pool: poolMat }, 'TajMahal');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    marbleMat.emissiveIntensity = 0.24 * lit;
    sandstoneMat.emissiveIntensity = 0.16 * lit;
    archMat.emissiveIntensity = 0.55 * lit;
    goldMat.emissiveIntensity = 0.65 * lit;
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 6. 리우 코르코바두 구세주 예수상 정밀 고증 (해발 710m 산정·8m 석재 기단·30m 아르데코 예수상)
// =========================================================================
export function buildRioChristHero(model, hideNodes) {
  hideNodes(model, /^(SummitDeck|Pedestal|Robe|OutstretchedArms|Head)/);
  const groundAt = makeRayGroundFinder(model);
  const px = -146.1;
  const pz = -48.7;
  const gz = groundAt(px, pz, 208.0);
  const root = new THREE.Group();
  root.name = 'RioChristHero';
  root.position.set(px, gz - 1.5, pz);
  root.rotation.y = (-18 * Math.PI) / 180;

  const B = {};
  // 코르코바두 산정 원형 전망대 & 2단 테라스
  const deck = new THREE.CylinderGeometry(22.0, 25.0, 3.6, 20);
  deck.translate(0, 1.8, 0);
  addPart(B, 'granite', deck);

  // 8m 계단식 아르데코 예배당 기단
  addBox(B, 'pedestal', 11.5, 4.0, 11.5, 0, 5.6, 0);
  addBox(B, 'pedestal', 9.2, 4.2, 9.2, 0, 9.7, 0);

  // 30m 동석(Soapstone) 아르데코 구세주 예수상 (바닥 11.8m -> 머리 41.8m)
  const torsoLower = new THREE.CylinderGeometry(3.2, 4.6, 15.0, 12);
  torsoLower.translate(0, 19.3, 0);
  addPart(B, 'soapstone', torsoLower);
  const torsoUpper = new THREE.CylinderGeometry(3.5, 3.2, 10.5, 12);
  torsoUpper.translate(0, 31.8, 0);
  addPart(B, 'soapstone', torsoUpper);
  // 28m 벌린 양팔 + 늘어진 소매 드레이프
  addBox(B, 'soapstone', 28.0, 2.4, 2.6, 0, 35.4, 0);
  for (const s of [-1, 1]) {
    addBox(B, 'soapstone', 9.5, 2.8, 1.8, s * 8.2, 33.4, 0, 0, 0, s * -0.18);
  }
  const neck = new THREE.CylinderGeometry(1.3, 1.8, 1.8, 10);
  neck.translate(0, 37.8, 0);
  addPart(B, 'soapstone', neck);
  const head = new THREE.SphereGeometry(2.1, 14, 12);
  head.scale(0.92, 1.25, 1.0);
  head.translate(0, 40.2, 0.35);
  addPart(B, 'soapstone', head);

  const graniteMat = new THREE.MeshStandardMaterial({ name: 'RioGraniteDeck', color: 0x64748b, roughness: 0.88 });
  const pedMat = new THREE.MeshStandardMaterial({ name: 'RioPedestal', color: 0x94a3b8, roughness: 0.80, emissive: 0xd97706, emissiveIntensity: 0 });
  const soapMat = new THREE.MeshStandardMaterial({ name: 'Soapstone', color: 0xd8dee6, roughness: 0.56, metalness: 0.08, emissive: 0xfde68a, emissiveIntensity: 0 });
  flushBuckets(root, B, { granite: graniteMat, pedestal: pedMat, soapstone: soapMat }, 'Christ');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    soapMat.emissiveIntensity = 0.42 * lit;
    pedMat.emissiveIntensity = 0.28 * lit;
  }
  setNight(0);
  return { root, setNight };
}
