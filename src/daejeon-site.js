// 대전 도룡동: 엑스포다리를 지도 자리(z 150~491)에 다시 놓고, 한빛탑·신세계 엑스포타워(193m)·한밭수목원을 지음.
// 옛 다리는 북쪽으로 약 175m 밀려 공원 잔디밭에서 시작해 강 한가운데서 끊겼음.
// 다리 제원: 전체 약 330m, 가운데 100m, 서로 교차하는 높이 32m 강철 아치 둘, 폭 18m (Structurae). 좌표는 모델 로컬 m, x 동 · z 남
import * as THREE from 'three';
import { rng, boxAt } from './gwanghwamun-gate.js?v=375';
import { getBotanicalTreeTemplates, getBotanicalMaterials } from './tree-upgrade.js?v=375';
import { SMALL, BAY, FLOOR, pts, resample, inPoly, facade, labelTex, createKit } from './jp-city-kit.js?v=375';
import { DAEJEON as D } from './data/daejeon.js?v=375';

const BX = 3.5, Z0 = 146, Z1 = 494, ARCH = 320, SPAN = 100, RISE = 32, W = 18;
const STORE = pts(D.store), GARDENS = D.gardens.map(pts), PATHS = D.paths.map(pts);

export function buildDaejeon(model, cut) {
  cut(model, /_Landmarks\b/, (x, y, z) => z > -40 || Math.hypot(x, z + 120) < 60);
  cut(model, /_(Bldgs|Roofs|Halls|Vehicles|Parking|ParkingLines)\b/, (x, y, z) => x > -668 && x < -372 && z > -46 && z < 88);
  cut(model, /_(Bldgs|Roofs|Halls|TreeTrunks|TreeCanopies)\b/, (x, y, z) => Math.abs(x - BX) < W / 2 + 6 && z > Z0 - 14 && z < Z1 + 14);
  // 땅·물 높이: 삼각형을 4m 격자에 한 번만 찍어 둠
  const GX = -700, GZ = -170, GS = 4, NX = 300, NZ = 280;
  const raster = (re) => {
    const H = new Float32Array(NX * NZ).fill(-1e6), inv = model.matrixWorld.clone().invert(), m = new THREE.Matrix4(), P = [0, 1, 2].map(() => new THREE.Vector3());
    model.traverse((o) => {
      if (!o.isMesh || !re.test(`${o.name} ${o.parent?.name || ''}`)) return;
      const at = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : at.count;
      m.multiplyMatrices(inv, o.matrixWorld);
      for (let t = 0; t < n; t += 3) {
        for (let k = 0; k < 3; k++) P[k].fromBufferAttribute(at, ix ? ix.getX(t + k) : t + k).applyMatrix4(m);
        const [a, b, c] = P, den = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
        if (Math.abs(den) < 1e-6) continue;
        const i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x, c.x) - GX) / GS)), i1 = Math.min(NX - 1, Math.floor((Math.max(a.x, b.x, c.x) - GX) / GS)), j0 = Math.max(0, Math.ceil((Math.min(a.z, b.z, c.z) - GZ) / GS)), j1 = Math.min(NZ - 1, Math.floor((Math.max(a.z, b.z, c.z) - GZ) / GS));
        for (let q = j0; q <= j1; q++) for (let i = i0; i <= i1; i++) {
          const x = GX + i * GS, z = GZ + q * GS, u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / den, w = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / den;
          if (u >= -0.01 && w >= -0.01 && u + w <= 1.01) H[q * NX + i] = Math.max(H[q * NX + i], u * a.y + w * b.y + (1 - u - w) * c.y);
        }
      }
    });
    return (x, z) => { // 네 칸 사이 보간
      const u = THREE.MathUtils.clamp((x - GX) / GS, 0, NX - 1.01), w = THREE.MathUtils.clamp((z - GZ) / GS, 0, NZ - 1.01), i = Math.floor(u), q = Math.floor(w), a = u - i, b = w - q, k = q * NX + i, h = [H[k], H[k + 1], H[k + NX], H[k + NX + 1]], lo = Math.min(...h);
      return lo < -1e5 ? Math.max(...h) : (h[0] * (1 - a) + h[1] * a) * (1 - b) + (h[2] * (1 - a) + h[3] * a) * b;
    };
  };
  model.updateMatrixWorld(true);
  const land = raster(/_Terrain/), water = raster(/_Water/), groundY = (x, z) => { const h = land(x, z); return h < -1e5 ? 4 : h; };

  const DS = { side: THREE.DoubleSide }, M = (name, color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ name: 'Dj' + name, color, roughness, ...extra });
  const fac = (name, kind, seed) => { const [map, emi] = facade(kind, seed); return M(name, '#ffffff', 0.6, { map, emissive: '#ffffff', emissiveMap: emi, emissiveIntensity: 0 }); };
  const sign = labelTex(512, 128, '#1c2126', '#f4f1ea', 'SHINSEGAE', 'bold 84px Georgia,serif');
  const mats = {
    deck: M('Deck', '#8d8f8f', 0.9), walk: M('Walk', '#a8553f', 0.9), concrete: M('Concrete', '#b4b3ad', 0.9, DS), cable: M('Cable', '#d9dde0', 0.4, { metalness: 0.5 }), rail: M('Rail', '#c9ced1', 0.4, { metalness: 0.6 }),
    red: M('ArchRed', '#c8352c', 0.45, { emissive: '#ff3a26', emissiveIntensity: 0 }), blue: M('ArchBlue', '#2f62b8', 0.45, { emissive: '#3a7bff', emissiveIntensity: 0 }), lamp: M('Lamp', '#fff3da', 0.5, { emissive: '#ffd9a0', emissiveIntensity: 0 }),
    granite: M('TowerStone', '#a9a49a', 0.85, { emissive: '#8fb4ff', emissiveIntensity: 0 }), joint: M('TowerJoint', '#7f7b73', 0.9), steel: M('TowerSteel', '#c3cbd2', 0.3, { metalness: 0.65, emissive: '#7fb0ff', emissiveIntensity: 0 }), window: M('TowerGlass', '#2a4258', 0.12, { metalness: 0.5, emissive: '#ffdf9e', emissiveIntensity: 0 }), white: M('TowerWhite', '#e8eaea', 0.5), plaza: M('Plaza', '#b9b2a4', 0.95),
    tower: fac('ExpoTower', 'strip', 41), store: fac('Store', 'white', 42), hotel: fac('Hotel', 'tile', 43), roof: M('Roof', '#8b8d8c', 0.95), fin: M('Fin', '#eef0ef', 0.45, { emissive: '#dfeaff', emissiveIntensity: 0 }), sign: M('Sign', '#ffffff', 0.6, { map: sign, emissive: '#ffffff', emissiveMap: sign, emissiveIntensity: 0 }),
    path: M('GardenPath', '#b8a98c', 0.95, { ...DS, emissive: '#ffc98a', emissiveIntensity: 0 }), post: M('GardenPost', '#4a4d4c', 0.7), glow: M('GardenLamp', '#fff3da', 0.5, { emissive: '#ffd9a0', emissiveIntensity: 0 })
  };
  const K = createKit({ mats, noShadow: /plaza|path|cable|sign/ }), { overlays, scope, cap, orient, walls } = K;
  const S = scope('DaejeonExpo', true), T = scope('DaejeonExpoTower', true), E = scope('DaejeonGarden', false), F = scope('DaejeonExpoFittings', false); // F: 줄·난간·가로등은 빛 테두리에서 뺌(다리가 노란 덩어리가 됨)
  const FIT = /^(cable|rail|lamp)$/, sPut = S.put; S.put = (mat, ...a) => (FIT.test(mat) ? F.put : sPut)(mat, ...a);
  const beam = (mat, a, b, r, n = 8) => { const d = new THREE.Vector3().subVectors(b, a), L = d.length(); S.put(mat, new THREE.CylinderGeometry(r, r, L, n).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)))); };

  // ── 엑스포다리: 양 끝이 강둑 땅에 닿고 가운데가 살짝 높음
  const gA = groundY(BX, Z0), gB = groundY(BX, Z1), MID = Math.max(gA, gB, 3) + 8;
  const deckY = (z) => { const u = (z - Z0) / (Z1 - Z0), e = THREE.MathUtils.smoothstep(Math.min(u, 1 - u), 0, 0.3); return (u < 0.5 ? gA : gB) * (1 - e) + MID * e + 0.25; };
  const ribbon = (mat, x0, x1, up, th) => {
    const P = [], q = (a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let z = Z0; z < Z1; z += 4) {
      const n = Math.min(Z1, z + 4), a = deckY(z) + up, b = deckY(n) + up;
      q([x0, a, z], [x0, b, n], [x1, b, n], [x1, a, z]); q([x1, a - th, z], [x1, b - th, n], [x0, b - th, n], [x0, a - th, z]);
      q([x1, a, z], [x1, b, n], [x1, b - th, n], [x1, a - th, z]); q([x0, a - th, z], [x0, b - th, n], [x0, b, n], [x0, a, z]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); S.put(mat, g);
  };
  ribbon('concrete', BX - W / 2, BX + W / 2, 0, 1.5);
  ribbon('deck', BX - 4.4, BX + 4.4, 0.06, 0.05);
  for (const s of [-1, 1]) { const a = BX + s * 4.5, b = BX + s * 8.8; ribbon('walk', Math.min(a, b), Math.max(a, b), 0.2, 0.2); for (const h of [0.6, 1.15]) ribbon('rail', BX + s * 8.8 - 0.05, BX + s * 8.8 + 0.05, 0.2 + h, 0.09); }
  for (let z = Z0; z <= Z1; z += 3) for (const s of [-1, 1]) S.put('rail', boxAt(0.09, 1.2, 0.09, BX + s * 8.8, deckY(z) + 0.75, z));
  for (let z = Z0 + 12; z < Z1; z += 24) for (const s of [-1, 1]) if (Math.abs(z - ARCH) > SPAN / 2 - 4) { S.put('rail', boxAt(0.16, 6, 0.16, BX + s * 8.4, deckY(z) + 3, z)); S.put('lamp', new THREE.SphereGeometry(0.42, 10, 8).translate(BX + s * 8.4, deckY(z) + 6.2, z)); }
  // 교각: 가운데 100m 는 비우고 나머지를 받침
  for (const z of [Z0 + 38, Z0 + 81, ARCH - SPAN / 2, ARCH + SPAN / 2, Z1 - 81, Z1 - 38]) { const y = deckY(z) - 1.4, g = Math.min(groundY(BX, z), -1) - 2; for (const s of [-1, 1]) S.put('concrete', new THREE.CylinderGeometry(1.1, 1.3, y - g, 12).translate(BX + s * 5.4, (y + g) / 2, z)); S.put('concrete', boxAt(W, 1.4, 2.6, BX, y - 0.6, z)); }
  // 대각으로 걸쳐 꼭대기에서 만나는 붉은 아치·푸른 아치, 그리고 줄 100가닥
  const arch = (s, u) => new THREE.Vector3(BX + s * (u - 0.5) * 2 * (W / 2 + 0.6), deckY(ARCH - SPAN / 2) - 1 + (RISE + 1) * (1 - (2 * u - 1) ** 2), ARCH + (u - 0.5) * SPAN);
  for (const [s, mat] of [[1, 'red'], [-1, 'blue']]) {
    const c = new THREE.CatmullRomCurve3(Array.from({ length: 33 }, (_, i) => arch(s, i / 32)));
    S.put(mat, new THREE.TubeGeometry(c, 64, 1.25, 10));
    for (let i = 1; i <= 25; i++) for (const e of [-1, 1]) { const u = i / 26, p = arch(s, u); p.y -= 1; const z = p.z; if (p.y > deckY(z) + 1.5) beam('cable', p, new THREE.Vector3(BX + e * W * 0.46, deckY(z), z), 0.05, 4); }
  }

  // ── 한빛탑 93m: 돌 원뿔대 + 전망 고리 + 은빛 뾰족탑
  {
    const x = 0, z = -120, y = groundY(x, z), lathe = (mat, P, n = 40) => S.put(mat, new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), n).translate(x, y, z));
    lathe('plaza', [[0, 0.5], [34, 0.5], [34.6, 0]], 48); lathe('granite', [[15.5, 0.4], [13.4, 10], [11.4, 22], [9.8, 34], [9, 41]]);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, A = new THREE.Vector3(x + Math.cos(a) * 15.6, y + 0.4, z + Math.sin(a) * 15.6), B = new THREE.Vector3(x + Math.cos(a) * 9.1, y + 41, z + Math.sin(a) * 9.1), m = new THREE.Vector3(x + Math.cos(a) * 11.5, y + 22, z + Math.sin(a) * 11.5); beam('joint', A, m, 0.16, 4); beam('joint', m, B, 0.16, 4); }
    lathe('white', [[9, 38.5], [17, 41], [21.5, 42.2], [21.8, 43]]); lathe('window', [[21.6, 43], [21.9, 46.2]]); lathe('white', [[22.2, 46.2], [22.2, 47], [19, 48], [12.6, 48.8]]);
    lathe('steel', [[12.4, 48.6], [9.4, 56], [6.6, 65], [4.4, 74], [2.6, 81], [1.1, 85.5], [0.35, 88], [0.12, 93], [0, 93]], 20);
    for (const [h, q] of [[56, 9.6], [65, 6.8], [74, 4.6]]) S.put('white', new THREE.TorusGeometry(q, 0.22, 6, 32).rotateX(Math.PI / 2).translate(x, y + h, z));
  }

  // ── 대전신세계 Art & Science + 엑스포타워 193m
  {
    const y = Math.max(...STORE.map(([x, z]) => groundY(x, z))), H = 46, q = orient(STORE);
    walls(T, 'store', q, y - 6, y + H, BAY * 2, FLOOR * 1.6); cap(T, 'roof', q, y + H - 0.8);
    const cx = -419.5, cz = 58, w = 47, d = 37, r = 9, P = [];
    for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 5; i++) { const a = (a0 + i / 5) * Math.PI / 2; P.push([cx + sx * (w / 2 - r) + Math.cos(a) * r, cz + sz * (d / 2 - r) + Math.sin(a) * r]); }
    const t = orient(P); walls(T, 'tower', t, y - 4, y + 186, BAY, FLOOR + 0.6); cap(T, 'roof', t, y + 186);
    // 둥근 모서리를 따라 흰 세로 띠, 꼭대기 전망대 테
    t.forEach(([x, z], i) => { if (i % 2 === 0) T.put('fin', boxAt(0.7, 193, 0.7, cx + (x - cx) * 1.012, y + 96.5, cz + (z - cz) * 1.012)); });
    for (const k of [178, 186, 192.4]) for (let i = 0; i < t.length; i++) { const [ax, az] = t[i], [bx, bz] = t[(i + 1) % t.length], L = Math.hypot(bx - ax, bz - az); if (L > 0.05) T.put('fin', boxAt(L + 0.6, 0.7, 0.8, 0, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(bz - az, bx - ax)).setPosition((ax + bx) / 2, y + k, (az + bz) / 2))); }
    T.put('hotel', boxAt(20, 5, 16, cx, y + 188.5, cz)); 
    T.put('sign', new THREE.PlaneGeometry(38, 9.5).translate(-560, y + 38, 72.6));
  }

  // ── 한밭수목원: 지도 산책로와 숲
  const r = rng(515), trees = [[], [], []], walk = PATHS.map((q) => resample(q, 5)), near = (x, z, d) => walk.some((l) => l.some((p) => Math.abs(p[0] - x) < d && Math.abs(p[1] - z) < d));
  const top = (x, z) => { const h = land(x, z); return h > -1e5 && h > water(x, z) + 0.1 ? h : null; };
  for (const l of walk) {
    const pos = [], put = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [bx, bz] = l[i], L = Math.hypot(bx - ax, bz - az) || 1, nx = (-(bz - az) / L) * 1.5, nz = ((bx - ax) / L) * 1.5, ya = top(ax, az), yb = top(bx, bz); if (ya === null || yb === null) continue; put([ax + nx, ya + 0.35, az + nz], [bx + nx, yb + 0.35, bz + nz], [bx - nx, yb + 0.35, bz - nz], [ax - nx, ya + 0.35, az - nz]); }
    // 산책로 등: 30m마다 길섶에 하나
    for (let i = 3; i < l.length; i += SMALL ? 12 : 6) { const [ax, az] = l[i - 1], [bx, bz] = l[i], L = Math.hypot(bx - ax, bz - az) || 1, x = bx - ((bz - az) / L) * 2.2, z = bz + ((bx - ax) / L) * 2.2, y = top(x, z); if (y === null) continue; E.put('post', boxAt(0.14, 3.6, 0.14, x, y + 1.8, z)); E.put('glow', new THREE.SphereGeometry(0.42, 8, 6).translate(x, y + 3.8, z)); }
    if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); E.put('path', g); }
  }
  const step = SMALL ? 17 : 11.5;
  for (const q of GARDENS) for (let z = 500; z < 920; z += step) for (let x = -470; x < 472; x += step) { const X = x + r() * step, Z = z + r() * step; if (!inPoly(X, Z, q) || near(X, Z, 4.5) || r() < 0.16) continue; const y = top(X, Z); if (y !== null) trees[r() < 0.55 ? 0 : r() < 0.6 ? 1 : 2].push([X, y, Z, 0.95 + r() * 0.55]); }
  for (const o of overlays) o.flush();
  const TT = getBotanicalTreeTemplates(), { heroMat } = getBotanicalMaterials(), c = new THREE.Color(), o3 = new THREE.Object3D();
  [TT.urbanZelkova, TT.mountainOak, TT.urbanPine].forEach((geo, k) => {
    const list = trees[k]; if (!list.length) return;
    const I = new THREE.InstancedMesh(geo, heroMat, list.length); I.name = 'DaejeonGardenTrees' + k; I.userData.sharedTreeAsset = true;
    list.forEach(([x, y, z, s], i) => { o3.position.set(x, y - 0.1, z); o3.rotation.set(0, r() * 6.3, 0); o3.scale.setScalar(s * 1.25); o3.updateMatrix(); I.setMatrixAt(i, o3.matrix); const g = 0.95 + r() * 0.55; I.setColorAt(i, c.setRGB(g, g, g * 0.8)); });
    I.castShadow = !SMALL; I.receiveShadow = true; I.computeBoundingSphere(); E.root.add(I);
  });
  overlays[0].setNight = (b) => {
    const L = THREE.MathUtils.smoothstep(b, 0.2, 0.85), set = (val, ...k) => { for (const n of k) mats[n].emissiveIntensity = val * L; };
    set(0.75, 'red', 'blue'); set(1.7, 'lamp', 'glow'); set(0.3, 'path'); set(0.22, 'granite'); set(0.3, 'steel'); set(1.1, 'window'); set(0.8, 'tower', 'store', 'hotel'); set(0.35, 'fin'); set(1, 'sign');
  };
  return overlays.map((q) => ({ root: q.root, setNight: q.setNight || (() => {}), highlight: q.highlight }));
}
