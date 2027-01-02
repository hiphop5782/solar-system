// 한강 다리 겹침 정리 (클로드)
// 청크 GLB 에는 지도(OSM)로 만든 납작한 다리 띠(*_Bridges)가 있고, 그 위에 Gemini 의 전용 3D 다리(seoul-hanriver-bridges.glb)가 또 놓임.
// 그래서 다리 옆·아래에 물 위로 회색 도로 띠가 한 겹 더 보였음 (예: 월드컵대교).
// 전용 다리 상판 자리(tools/seoul/build_bridge_footprint.py 가 뽑은 4m 격자) 근처의 청크 다리 띠만 지움.
// 전용 모델에 없는 다리는 띠가 그대로 남아서 다리가 사라지지 않음. GLB 파일은 건드리지 않음(불러온 사본만).
import * as THREE from 'three';
import { cutTriangles } from './landmark-overlays.js?v=374';

const SRC = './src/assets/terrain/hanriver-bridge-decks.json';
const NEAR_CELLS = 14; // 4m × 14 = 56m 안: OSM 은 상하행 차로를 따로 그리고, 전용 모델이 지도보다 30~45m 어긋난 다리도 있음(월드컵대교). 가장 가까운 이웃 다리(한강대교↔한강철교)도 150m 떨어져 있어 안전
let rows = null; // Map<j, [[i0,i1,y], ...]>
let cell = 4;
let loading = null;
const queue = [];

function load() {
  if (loading) return loading;
  loading = fetch(SRC)
    .then((r) => r.json())
    .then((d) => {
      cell = d.cell || 4;
      rows = new Map();
      for (const [j, runs] of Object.entries(d.rows)) rows.set(+j, runs);
      while (queue.length) dedupe(queue.shift());
    })
    .catch(() => {
      rows = new Map();
    });
  return loading;
}

// (x,z) 근처에 전용 다리 상판이 있으면 그 높이, 없으면 null
function deckNear(x, z) {
  const ci = Math.floor(x / cell);
  const cj = Math.floor(z / cell);
  let best = null;
  for (let j = cj - NEAR_CELLS; j <= cj + NEAR_CELLS; j++) {
    const runs = rows.get(j);
    if (!runs) continue;
    for (const [i0, i1, y] of runs) {
      if (i1 < ci - NEAR_CELLS || i0 > ci + NEAR_CELLS) continue;
      if (best === null || y > best) best = y;
    }
  }
  return best;
}

function dedupe(model) {
  if (model.userData.bridgeDeduped) return;
  model.userData.bridgeDeduped = true;
  model.updateMatrixWorld(true);
  const mw = model.matrixWorld;
  const v = new THREE.Vector3();
  cutTriangles(model, /Bridges/, (x, y, z) => {
    v.set(x, y, z).applyMatrix4(mw);
    const deckY = deckNear(v.x, v.z);
    // 전용 다리 상판보다 높이 있는 건(고가 진입로 등) 남김
    return deckY !== null && v.y < deckY + 3;
  });
}

/** 청크를 불러올 때 부름. 다리 자리 자료가 아직이면 받은 뒤 처리 */
export function dedupeHanBridges(model) {
  if (rows) return dedupe(model);
  queue.push(model);
  load();
}

// ── 전용 3D 모델에 없는 한강 다리 (지도 띠만 있는 것: 한강철교·당산철교 등) ──
// 지도 띠는 물 위에 떠 있는 얇은 판이라서, 아래에 거더(상판 두께)와 교각을 붙여 실제 다리처럼 보이게 함.
// 자리는 tools/seoul/build_bridge_piers.py 가 미리 뽑아 둔 hanriver-bridge-piers.json (장면 좌표).
const PIER_SRC = './src/assets/terrain/hanriver-bridge-piers.json?v=2';
const WATER_Y = -30; // 강물(-28.3)보다 조금 아래까지 교각을 내림

export function buildHanBridgeSupports(group, { lite = false } = {}) {
  fetch(PIER_SRC)
    .then((r) => r.json())
    .then((d) => {
      if (!group.parent) return;
      const root = new THREE.Group();
      root.name = 'HanBridgeSupports';
      const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.82, metalness: 0.02 });
      const girderMat = new THREE.MeshStandardMaterial({ color: 0x8f949b, roughness: 0.7, metalness: 0.15 });
      const deckMat = new THREE.MeshStandardMaterial({ color: 0x5a5d63, roughness: 0.9 });
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const s = new THREE.Vector3();
      const p = new THREE.Vector3();

      // 교각: 차로 폭에 맞춘 납작한 기둥 (폭 방향으로 길쭉, 다리 방향으로 3m)
      const pierGeo = new THREE.BoxGeometry(1, 1, 1);
      const piers = new THREE.InstancedMesh(pierGeo, concrete, d.piers.length);
      d.piers.forEach(([x, z, y, w, ang], i) => {
        const top = y - 2.2;
        const h = Math.max(1, top - WATER_Y);
        q.setFromAxisAngle(up, ang);
        // 기둥 하나는 폭의 70%, 너무 넓으면 두 기둥처럼 보이게 좁힘
        s.set(Math.min(w * 0.7, 16), h, 3);
        p.set(x, WATER_Y + h / 2, z);
        piers.setMatrixAt(i, m.compose(p, q, s));
      });
      piers.castShadow = !lite;
      piers.receiveShadow = true;
      root.add(piers);

      if (!lite) {
        // 거더: 지도 띠 바로 아래 2.2m 두께
        const girders = new THREE.InstancedMesh(pierGeo, girderMat, d.girders.length);
        q.identity();
        d.girders.forEach(([x0, z0, x1, z1, y], i) => {
          s.set(x1 - x0, 2.2, z1 - z0);
          p.set((x0 + x1) / 2, y - 1.15, (z0 + z1) / 2);
          girders.setMatrixAt(i, m.compose(p, q, s));
        });
        girders.receiveShadow = true;
        root.add(girders);
      }

      // 물 한가운데서 끊긴 다리 이어 붙이기 (당산철교 남쪽 절반)
      for (const [x0, z0, x1, z1, y, w] of d.decks) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const ang = Math.atan2(x1 - x0, z1 - z0);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, len), deckMat);
        deck.position.set((x0 + x1) / 2, y - 0.3, (z0 + z1) / 2);
        deck.rotation.y = ang;
        const g = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 2.2, len), girderMat);
        g.position.set(deck.position.x, y - 1.7, deck.position.z);
        g.rotation.y = ang;
        deck.receiveShadow = g.receiveShadow = true;
        root.add(deck, g);
      }
      group.add(root);
    })
    .catch(() => {});
}
