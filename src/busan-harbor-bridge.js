// 부산항대교 (클로드) — kr-busan-nampodong
//  · GLB엔 영도 쪽 접속로와 주탑 하나만 상자 가장자리에 걸쳐 있고, 나머지는 모형 밖이라 다리가 바다 쪽에서 뚝 끊김.
//  · OSM 다리 윤곽(496277561)대로 영도 청학동 → 사장교 본체(1,114m, 주경간 540m) → 감만 쪽 접속고가를 통째로 새로 지음.
//  · 주탑 둘: 다이아몬드(마름모)꼴, 해수면에서 190m. 세미팬 케이블, 상판 21m(왕복 4차로).
//  · 밤: 케이블·주탑 조명 색이 천천히 바뀜.
// 좌표 = 모형 로컬(m, x 동쪽+, z 남쪽+).
import { TV_BROWSER } from './tv-remote.js?v=374';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LITE = TV_BROWSER;

// 중심선 (영도 청학동 → 사장교 → 감만) — OSM 왕복 일방 둘의 가운데
const LINE = [
  [1300, 712], [1376, 640], [1450, 584], [1600, 429], [1752, 272],
  [2508, -541],
  [2532, -566], [2580, -596], [2635, -620], [2690, -634], [2740, -639], [2790, -636], [2840, -626], [2880, -610]
];
const M0 = [1752, 272];
const M1 = [2508, -541];
const DECK_W = 21;
const PYLON_H = 190;

function polyLen(P) {
  let s = 0;
  const acc = [0];
  for (let k = 1; k < P.length; k++) {
    s += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
    acc.push(s);
  }
  return acc;
}
function resample(P, step) {
  const out = [P[0]];
  for (let k = 1; k < P.length; k++) {
    const [ax, az] = P[k - 1];
    const [bx, bz] = P[k];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let s = 1; s <= n; s++) out.push([ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n]);
  }
  return out;
}
// 부드러운 꺾은선 보간: [(s, y)] 사이를 smoothstep
function profile(ctrl) {
  return (s) => {
    if (s <= ctrl[0][0]) return ctrl[0][1];
    for (let k = 1; k < ctrl.length; k++) {
      if (s <= ctrl[k][0]) {
        const [s0, y0] = ctrl[k - 1];
        const [s1, y1] = ctrl[k];
        const t = (s - s0) / (s1 - s0);
        return y0 + (y1 - y0) * t * t * (3 - 2 * t);
      }
    }
    return ctrl[ctrl.length - 1][1];
  };
}
// 두 점 사이 각기둥 (단면 w×d)
function beam(list, a, b, w, d) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const L = dir.length();
  const g = new THREE.BoxGeometry(w, L, d);
  g.deleteAttribute('uv');
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  list.push(g);
}

export function buildHarborBridge(model, cutTriangles) {
  // 땅 높이: GLB 지형 + 바깥 땅(BusanSurroundLand)에 위에서 쏘기
  model.updateMatrixWorld(true);
  const grounds = [];
  model.traverse((o) => {
    if (o.isMesh && (/_Terrain$/.test(o.name || '') || o.name === 'BusanSurroundLand')) grounds.push(o);
  });
  const inv = model.matrixWorld.clone().invert();
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const groundAt = (x, z) => {
    const p = new THREE.Vector3(x, 600, z).applyMatrix4(model.matrixWorld);
    ray.set(p, down);
    const hit = ray.intersectObjects(grounds, false)[0];
    return hit ? Math.max(0, hit.point.clone().applyMatrix4(inv).y) : 0;
  };

  // GLB 다리·주탑 토막 걷어냄 (다리 줄기 40m 안)
  const segs = [];
  for (let k = 1; k < LINE.length; k++) segs.push([LINE[k - 1], LINE[k]]);
  const nearLine = (x, z, r) => {
    for (const [[ax, az], [bx, bz]] of segs) {
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r) return true;
    }
    return false;
  };
  cutTriangles(model, /Bridges|Landmarks|_Roads\b/, (x, y, z) => x > 1250 && nearLine(x, z, 42));

  const acc = polyLen(LINE);
  const total = acc[acc.length - 1];
  const sM0 = acc[4];
  const sM1 = acc[5];
  const sMid = (sM0 + sM1) / 2;
  const g0 = groundAt(LINE[0][0], LINE[0][1]);
  const g1 = groundAt(LINE[LINE.length - 1][0], LINE[LINE.length - 1][1]);
  const deckY = profile([
    [0, g0 + 0.4],
    [acc[2], Math.max(g0 + 10, 34)],
    [sM0, 54],
    [sMid, 66],
    [sM1, 54],
    [acc[9], Math.max(g1 + 12, 26)],
    [total, g1 + 0.4]
  ]);

  const P = { deck: [], fascia: [], under: [], white: [], yellow: [], rail: [], pylon: [], pier: [], cable: [], light: [] };
  const pts = resample(LINE, 4);
  const S = polyLen(pts);
  const hw = DECK_W / 2;
  // 상판 리본: 윗면·옆면·밑면
  const frame = (k) => {
    const a = pts[Math.max(0, k - 1)];
    const b = pts[Math.min(pts.length - 1, k + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  };
  const strip = (list, o0, o1, y0f, y1f, s0 = 0, s1 = Infinity) => {
    const pos = [];
    const idx = [];
    let vi = 0;
    let prev = false;
    for (let k = 0; k < pts.length; k++) {
      const [dx, dz] = frame(k);
      const nx = -dz;
      const nz = dx;
      const [x, z] = pts[k];
      const y = deckY(S[k]);
      const inR = S[k] >= s0 && S[k] <= s1;
      pos.push(x + nx * o1, y + y1f, z + nz * o1, x + nx * o0, y + y0f, z + nz * o0);
      if (k > 0 && inR && prev) idx.push(vi - 2, vi, vi - 1, vi - 1, vi, vi + 1);
      prev = inR;
      vi += 2;
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    list.push(g.toNonIndexed());
  };
  strip(P.deck, -hw, hw, 0, 0);
  strip(P.fascia, hw, hw, -3.2, 0.2); // 바깥 옆면
  strip(P.fascia, -hw, -hw, 0.2, -3.2);
  strip(P.under, hw, -hw, -3.2, -3.2);
  // 난간 (안쪽 낮은 벽)
  strip(P.rail, hw - 0.4, hw - 0.4, 0, 1.1);
  strip(P.rail, -hw + 0.4, -hw + 0.4, 1.1, 0);
  // 차선: 가운데 황색 2줄, 차선 흰 점선, 가장자리 흰 실선
  strip(P.yellow, -0.35, -0.15, 0.05, 0.05);
  strip(P.yellow, 0.15, 0.35, 0.05, 0.05);
  strip(P.white, hw - 1.3, hw - 1.1, 0.05, 0.05);
  strip(P.white, -hw + 1.1, -hw + 1.3, 0.05, 0.05);
  if (!LITE) {
    for (let s = 6; s < total - 10; s += 10) {
      strip(P.white, 4.6, 4.8, 0.05, 0.05, s, s + 4);
      strip(P.white, -4.8, -4.6, 0.05, 0.05, s, s + 4);
    }
  }

  // 주탑 둘 (사장교 본체 가운데에서 ±270m)
  const d = [(M1[0] - M0[0]) / Math.hypot(M1[0] - M0[0], M1[1] - M0[1]), (M1[1] - M0[1]) / Math.hypot(M1[0] - M0[0], M1[1] - M0[1])];
  const n = [-d[1], d[0]];
  const C = [(M0[0] + M1[0]) / 2, (M0[1] + M1[1]) / 2];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const pylons = [];
  for (const sg of [-1, 1]) {
    const px = C[0] + d[0] * 270 * sg;
    const pz = C[1] + d[1] * 270 * sg;
    const sAt = sMid + 270 * sg;
    const yD = deckY(sAt);
    pylons.push({ px, pz, yD });
    const at = (o, y) => V(px + n[0] * o, y, pz + n[1] * o);
    // 기초
    const foot = new THREE.CylinderGeometry(15, 17, 6, 16);
    foot.deleteAttribute('uv');
    foot.translate(px, 1, pz);
    P.pier.push(foot);
    // 다이아몬드: 밑동 ±6 → 상판 아래 가장 넓게 ±16 → 위에서 모여 ±2.5 → 꼭대기 하나로
    const yW = yD - 4;
    const yJ = 150;
    for (const o of [-1, 1]) {
      beam(P.pylon, at(6 * o, 2), at(16.5 * o, yW), 4.2, 5.2);
      beam(P.pylon, at(16.5 * o, yW), at(2.6 * o, yJ), 3.8, 5);
    }
    beam(P.pylon, at(0, yJ - 2), at(0, PYLON_H), 6.4, 5.6);
    // 상판 받침 가로보
    beam(P.pylon, at(-16.5, yW), at(16.5, yW), 3, 5.4);
    // 꼭대기 항공 장애등
    const cap = new THREE.SphereGeometry(1.2, 10, 8);
    cap.deleteAttribute('uv');
    cap.translate(px, PYLON_H + 0.8, pz);
    P.light.push(cap);
    // 세미팬 케이블: 탑 위쪽 150~186m에 몰아 걸고, 상판 양쪽 가장자리로 앞뒤 14가닥씩
    const NC = LITE ? 8 : 14;
    for (let k = 0; k < NC; k++) {
      const f = k / (NC - 1);
      const ya = 186 - f * 34;
      const reach = 255 - f * 225;
      for (const dir of [-1, 1]) {
        const sD = sAt + reach * dir;
        const yd = deckY(sD) + 0.6;
        const qx = px + d[0] * reach * dir;
        const qz = pz + d[1] * reach * dir;
        for (const o of [-1, 1]) {
          const top = V(px + n[0] * 1.6 * o, ya, pz + n[1] * 1.6 * o);
          const bot = V(qx + n[0] * (hw - 0.3) * o, yd, qz + n[1] * (hw - 0.3) * o);
          beam(P.cable, top, bot, 0.32, 0.32);
        }
      }
    }
  }
  // 교각: 사장교 본체 양 끝 + 접속로 (땅/바다에서 상판까지)
  const pierAt = (s) => {
    let k = 0;
    while (k < S.length - 1 && S[k + 1] < s) k++;
    const t = Math.min(1, (s - S[k]) / Math.max(1e-6, S[k + 1] - S[k]));
    const x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t;
    const z = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t;
    const [dx, dz] = frame(k);
    const yd = deckY(s) - 3.2;
    const g = groundAt(x, z);
    if (yd - g < 3) return;
    for (const o of [-6, 6]) {
      const c = new THREE.CylinderGeometry(1.7, 2.1, yd - g + 1, 10);
      c.deleteAttribute('uv');
      c.translate(x - dz * o, (yd + g - 1) / 2, z + dx * o);
      P.pier.push(c);
    }
    beam(P.pier, V(x - dz * -8.5, yd - 0.9, z + dx * -8.5), V(x - dz * 8.5, yd - 0.9, z + dx * 8.5), 2.2, 3.4);
  };
  for (let s = 40; s < sM0 - 10; s += 55) pierAt(s);
  pierAt(sM0 + 10);
  pierAt(sM0 + 155);
  pierAt(sM1 - 155);
  pierAt(sM1 - 10);
  for (let s = sM1 + 50; s < total - 20; s += 55) pierAt(s);

  const mats = {
    deck: new THREE.MeshStandardMaterial({ name: 'HB_Deck', color: '#43464a', roughness: 0.85 }),
    fascia: new THREE.MeshStandardMaterial({ name: 'HB_Fascia', color: '#d9dcdf', roughness: 0.55, emissive: '#9fd8ff', emissiveIntensity: 0, side: THREE.DoubleSide }),
    under: new THREE.MeshStandardMaterial({ name: 'HB_Under', color: '#8f959b', roughness: 0.8, side: THREE.DoubleSide }),
    white: new THREE.MeshStandardMaterial({ name: 'HB_LineW', color: '#e8e8e2', roughness: 0.6 }),
    yellow: new THREE.MeshStandardMaterial({ name: 'HB_LineY', color: '#dcae38', roughness: 0.6 }),
    rail: new THREE.MeshStandardMaterial({ name: 'HB_Rail', color: '#c3c7cb', roughness: 0.6, side: THREE.DoubleSide }),
    pylon: new THREE.MeshStandardMaterial({ name: 'HB_Pylon', color: '#e3e1db', roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 }),
    pier: new THREE.MeshStandardMaterial({ name: 'HB_Pier', color: '#b9b6ae', roughness: 0.85 }),
    cable: new THREE.MeshStandardMaterial({ name: 'HB_Cable', color: '#f2f2f0', roughness: 0.4, metalness: 0.3, emissive: '#ffffff', emissiveIntensity: 0 }),
    light: new THREE.MeshBasicMaterial({ name: 'HB_AirLight', color: '#ff3b30' })
  };
  const root = new THREE.Group();
  root.name = 'BusanHarborBridge';
  for (const k of Object.keys(P)) {
    if (!P[k].length) continue;
    const geo = mergeGeometries(P[k].map((g) => (g.index ? g.toNonIndexed() : g)));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[k]);
    m.name = 'HarborBridge_' + k;
    m.castShadow = !LITE && k !== 'cable';
    m.receiveShadow = true;
    root.add(m);
  }

  let night = 0;
  const hue = new THREE.Color();
  function setNight(b) {
    night = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
    mats.fascia.emissiveIntensity = 0.35 * night;
  }
  function tick(dt, t) {
    if (night < 0.02) {
      mats.cable.emissiveIntensity = 0;
      mats.pylon.emissiveIntensity = 0;
      return;
    }
    const tt = t || performance.now() / 1000;
    // 케이블: 무지개빛이 천천히 흐름, 주탑: 은은한 흰빛
    hue.setHSL((tt * 0.03) % 1, 0.75, 0.6);
    mats.cable.emissive.copy(hue);
    mats.cable.emissiveIntensity = 0.9 * night;
    mats.pylon.emissive.set('#fff1d6');
    mats.pylon.emissiveIntensity = 0.28 * night;
    mats.light.color.set(Math.sin(tt * 3) > 0 ? '#ff3b30' : '#5a0b08');
  }
  setNight(0);
  return { root, setNight, tick };
}
