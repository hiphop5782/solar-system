// 자동 화질 조절 (클로드): 보통 PC·노트북에서도 부드럽게 돌도록 실제 프레임 시간을 재서 화질을 단계적으로 낮추고/올림
// - 단계마다 해상도 배율, 빛 번짐(bloom), 그림자 갱신 주기, 최대 프레임(30fps 고정)을 바꿈
// - 느리면 2초 만에 한 단계 내리고, 여유가 10초 넘게 이어질 때만 한 단계 올림 (같은 단계에서 두 번 떨어지면 다시 안 올림)
// - 로딩·탭 전환처럼 잠깐 멈춘 프레임은 재지 않음
// - ?q=0~4 로 단계를 고정할 수 있음 (확인·비교용)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LEVELS = [
  { pr: 1.5, bloom: true, shadowEvery: 1, fpsCap: 0 },
  { pr: 1.25, bloom: true, shadowEvery: 2, fpsCap: 0 },
  { pr: 1, bloom: false, shadowEvery: 4, fpsCap: 0 },
  { pr: 0.85, bloom: false, shadowEvery: 30, fpsCap: 0 },
  { pr: 0.7, bloom: false, shadowEvery: 30, fpsCap: 30 }
];

// 지금 품질 단계 (0 최고 ~ 4 최저): 원경 시가지 등 다른 모듈이 그리는 양을 맞출 때 씀
let sharedLevel = 0;
export function getPerfLevel() {
  return sharedLevel;
}

export function createPerfGovernor({ renderer, onResolutionChange, lite = false }) {
  const params = new URLSearchParams(location.search);
  const forced = params.has('q') ? Math.max(0, Math.min(LEVELS.length - 1, parseInt(params.get('q'), 10) || 0)) : null;
  const dpr = window.devicePixelRatio || 1;
  // 코어·메모리가 적은 기기는 중간 단계에서 시작
  const weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  let level = forced ?? (lite ? 2 : weak ? 2 : 0);
  sharedLevel = level;
  const drops = new Array(LEVELS.length).fill(0);
  let gaps = [];
  let windowStart = performance.now();
  let goodSince = 0;
  let lastFrame = 0;
  let frameNo = 0;
  let settleUntil = performance.now() + 2500; // 처음 불러오는 동안은 재지 않음

  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  function cfg() {
    return LEVELS[level];
  }
  // 1보다 큰 단계는 화면 배율(dpr)까지만, 1보다 작은 단계는 화면보다 낮게 그려서 늘려 보여 줌
  function pixelRatio() {
    const c = cfg();
    return c.pr < 1 ? c.pr : Math.min(dpr, c.pr);
  }
  // initial: 만드는 중엔 알림을 안 보냄 (부르는 쪽 변수가 아직 준비 전일 수 있음 — 고배율 폰에서 시작이 멈추던 문제)
  function apply(initial = false) {
    const want = pixelRatio();
    if (Math.abs(renderer.getPixelRatio() - want) > 0.01) {
      renderer.setPixelRatio(want);
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (!initial) onResolutionChange?.(want);
    }
    renderer.shadowMap.needsUpdate = true;
  }
  function setLevel(next) {
    next = Math.max(0, Math.min(LEVELS.length - 1, next));
    if (next === level) return;
    level = next;
    sharedLevel = level;
    apply();
    gaps = [];
    goodSince = 0;
    settleUntil = performance.now() + 1200;
  }

  // 프레임마다 맨 앞에서 부름. false 를 돌려주면 이번 프레임은 그리지 말 것(30fps 고정 단계)
  function beginFrame(now = performance.now()) {
    const c = cfg();
    if (c.fpsCap && lastFrame && now - lastFrame < 1000 / c.fpsCap - 2) return false;
    const gap = lastFrame ? now - lastFrame : 16;
    lastFrame = now;
    frameNo++;
    renderer.shadowMap.needsUpdate = frameNo % c.shadowEvery === 0;

    if (forced !== null || document.hidden) return true;
    if (gap > 250) {
      // 로딩이나 탭 전환으로 멈춘 것: 이 구간은 버림
      settleUntil = now + 1500;
      gaps = [];
      return true;
    }
    if (now < settleUntil) {
      windowStart = now;
      return true;
    }
    gaps.push(gap);
    if (now - windowStart >= 2000 && gaps.length >= 20) {
      const sorted = gaps.slice().sort((a, b) => a - b);
      const med = sorted[sorted.length >> 1];
      const capMs = c.fpsCap ? 1000 / c.fpsCap : 0;
      const slow = capMs ? med > capMs * 1.35 : med > 22; // 45fps 아래면 느림
      const good = capMs ? med < capMs * 1.05 && sorted[Math.floor(sorted.length * 0.9)] < capMs * 1.2 : sorted[Math.floor(sorted.length * 0.8)] < 17.8;
      if (slow && level < LEVELS.length - 1) {
        drops[level]++;
        setLevel(level + 1);
      } else if (good) {
        goodSince = goodSince || now;
        // 30fps 고정 단계에선 여유가 있는지 알기 어려워서 올리지 않음
        if (!c.fpsCap && level > 0 && now - goodSince > 10000 && drops[level - 1] < 2) setLevel(level - 1);
      } else {
        goodSince = 0;
      }
      gaps = [];
      windowStart = now;
    }
    return true;
  }

  apply(true);
  return {
    beginFrame,
    get level() {
      return level;
    },
    bloom: () => cfg().bloom,
    pixelRatio,
    setLevel,
    // 장면이 크게 바뀔 때(도시 들어가기 등) 그림자를 바로 새로 그리고 잠깐 재지 않음
    kick() {
      renderer.shadowMap.needsUpdate = true;
      settleUntil = performance.now() + 2500;
      gaps = [];
    }
  };
}

// 통째로 움직이는 물체(케이블카 한 대처럼 부품끼리는 안 움직이는 것)를 재질별로 한 덩어리로 합쳐 그리기 횟수를 줄임
// group 자체의 위치·회전은 그대로라 움직이는 코드는 바뀔 것이 없음
export function mergeRigidGroup(group) {
  if (!group) return 0;
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  group.traverse((o) => {
    if (o === group || !o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.morphTargetInfluences) return;
    const g = o.geometry;
    if (!g?.attributes?.position) return;
    const sig = `${o.material.uuid}|${Object.keys(g.attributes).sort().join(',')}|${g.index ? 1 : 0}|${o.customDepthMaterial?.uuid || ''}`;
    if (!buckets.has(sig)) buckets.set(sig, []);
    buckets.get(sig).push(o);
  });
  let saved = 0;
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)));
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const first = list[0];
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.name = `${first.name || 'part'}_merged`;
    mesh.castShadow = list.some((m) => m.castShadow);
    mesh.receiveShadow = list.some((m) => m.receiveShadow);
    if (first.customDepthMaterial) mesh.customDepthMaterial = first.customDepthMaterial;
    mesh.renderOrder = first.renderOrder;
    group.add(mesh);
    for (const m of list) m.parent?.remove(m);
    saved += list.length - 1;
  }
  return saved;
}

// 안 움직이는 건물·다리 조각들을 재질별·구역별(약 900m 칸)로 합쳐 그리기 횟수를 크게 줄임
// - 원래 조각은 지우지 않고 '화면에 안 그리는 층(31)'으로 옮겨 둠: 카메라 충돌·높이 계산은 원래 조각으로 그대로 함
// - 합친 덩어리는 충돌 계산에서 빠지게 표시(noCollision)
// - 움직이거나 따로 켜고 끄는 것(케이블카·차·불빛·물·지형·반투명)은 건드리지 않음
const SKIP_BATCH = /CableCar|Car_|Bus|Train|Boat|Ferry|Ship|Person|People|Torch|Flame|Beacon|Wheel|Waterway|Water|Fountain|Flag|Highlight|Outline|Terrain|Ground|Road|Trail|Parking|Backdrop|Glow|Light|Lamp|Neon|Beam|Halo/i;
export const HIDDEN_LAYER = 31;
export function batchStaticMeshes(root, cell = 900) {
  if (!root || root.userData.staticBatched) return 0;
  root.userData.staticBatched = true;
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const wp = new THREE.Vector3();
  const visit = (o, skip) => {
    if (!o.visible) return; // 감춰 둔 것(옛 롯데타워 등)은 그대로 둠
    const nm = o.name || '';
    const s = skip || SKIP_BATCH.test(nm) || o.userData?.sharedTreeAsset || o.userData?.highlightRoot || o.userData?.noBatch;
    if (o.isMesh && !s && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.morphTargetInfluences && o.onBeforeRender === THREE.Object3D.prototype.onBeforeRender) {
      const m = o.material;
      const g = o.geometry;
      if (m && !m.transparent && g?.attributes?.position && !SKIP_BATCH.test(m.name || '')) {
        o.getWorldPosition(wp);
        const key = `${m.uuid}|${Object.keys(g.attributes).sort().join(',')}|${g.index ? 1 : 0}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.customDepthMaterial?.uuid || ''}|${Math.floor(wp.x / cell)},${Math.floor(wp.z / cell)}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(o);
      }
    }
    for (const c of o.children) visit(c, s);
  };
  visit(root, false);
  let saved = 0;
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = [];
    for (const m of list) {
      const g = m.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      // 뒤집힌 배율(거울)이면 면 방향이 바뀌므로 합치지 않음
      if (m.matrixWorld.determinant() < 0) {
        g.dispose();
        continue;
      }
      geos.push({ g, m });
    }
    if (geos.length < 2) {
      geos.forEach((x) => x.g.dispose());
      continue;
    }
    const merged = mergeGeometries(geos.map((x) => x.g), false);
    geos.forEach((x) => x.g.dispose());
    if (!merged) continue;
    const first = geos[0].m;
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.name = `Batched_${first.material.name || 'mat'}`;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    if (first.customDepthMaterial) mesh.customDepthMaterial = first.customDepthMaterial;
    mesh.userData.noCollision = true;
    mesh.raycast = () => {};
    root.add(mesh);
    for (const { m } of geos) m.layers.set(HIDDEN_LAYER);
    saved += geos.length - 1;
  }
  return saved;
}
