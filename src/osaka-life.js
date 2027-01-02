// 오사카성 둘레의 움직임: 산책하는 사람, 좌측통행 차, 오사카 순환선·게이한 열차, 안쪽 해자의 금빛 놀잇배(고자부네)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, boxAt } from './gwanghwamun-gate.js?v=376';
import { resample, offsetLine } from './jp-city-kit.js?v=376';
import { track, trafficRoutes, paintGeo, personGeo, carGeo, carLampGeo, trainTex, trainBody, CLOTHES, CAR_COLORS } from './jp-city-life.js?v=376';
import { OSAKA as D } from './data/osaka.js?v=376';
import { occ } from './osaka-site.js?v=376';

const BOAT = [[-88, -70], [-84, -118], [-66, -158], [-34, -184], [10, -196], [50, -190], [92, -168], [132, -138], [158, -104], [164, -50], [160, 20], [148, 80], [138, 140]], BOAT_Y = 6.3;

export function buildOsakaLife({ roads, paths, rails, expy, roadY, small }) {
  const root = new THREE.Group(), r = rng(505), O = new THREE.Object3D(), P = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, col = new THREE.Color(), [X0, Z0, X1, Z1] = D.box;
  root.name = 'OsakaLife';
  const inst = (geo, mat, n, name) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    m.name = name; m.frustumCulled = false; m.castShadow = !small; m.count = n; m.userData.noCollision = true;
    root.add(m);
    return m;
  };
  const place = (m, i, yaw, roll, s) => { O.position.set(P.x, P.y, P.z); O.rotation.set(P.pitch, yaw, roll, 'YXZ'); O.scale.setScalar(s); O.updateMatrix(); m.setMatrixAt(i, O.matrix); };

  // ── 사람: 성 가까운 길일수록 많게
  const walks = [];
  for (const p of paths) {
    let run = [];
    for (const q of [...resample(p.q, 3), null]) {
      if (q && q[0] > X0 + 9 && q[0] < X1 - 9 && q[1] > Z0 + 9 && q[1] < Z1 - 9 && ![1, 2].includes(occ(q[0], q[1])) && !(q[0] > 18 && q[0] < 108 && q[1] > -46 && q[1] < 66) && (p.layer || occ(q[0], q[1]) !== 3)) { run.push(q); continue; }
      if (run.length > 5) { const t = track(run, run.map(([x, z]) => roadY(x, z) + 0.05)), d = Math.hypot(run[0][0] + 5, run[0][1] - 60); t.w = t.L * Math.min(3, p.w) * (d < 210 ? 6 : d < 420 ? 1.8 : 0.35); t.half = p.w / 2; walks.push(t); }
      run = [];
    }
  }
  const tw = walks.reduce((s, t) => s + t.w, 0), NP = walks.length ? (small ? 220 : 620) : 0;
  const folk = Array.from({ length: NP }, () => { let v = r() * tw, i = 0; while ((v -= walks[i].w) > 0 && i < walks.length - 1) i++; const t = walks[i]; return { t, s: r() * t.L, v: (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.6), o: (r() - 0.5) * 2 * t.half * 0.8, k: 0.9 + r() * 0.16, f: r() * 6 }; });
  const manMat = new THREE.MeshStandardMaterial({ name: 'OskPeople', vertexColors: true, roughness: 0.85 }), people = inst(personGeo(), manMat, NP, 'OsakaPeople');
  for (let i = 0; i < NP; i++) people.setColorAt(i, col.set(CLOTHES[Math.floor(r() * CLOTHES.length)]));

  // ── 차
  const edge = (p) => p[0] < X0 + 30 || p[0] > X1 - 30 || p[1] < Z0 + 30 || p[1] > Z1 - 30, inR = (p) => p[0] > X0 && p[0] < X1 && p[1] > Z0 && p[1] < Z1;
  const own = roads.filter((d) => d.cls === 1).map((d) => ({ ...d, q: d.q.filter(inR) })).filter((d) => d.q.length > 1);
  const routes = trafficRoutes({ roads: own, r, count: small ? 9 : 20, tries: 400, ground: roadY, outer: edge, inward: (p, d) => -(d[0] * (p[0] - 110) + d[1] * (p[1] + 80)) / 760 });
  const sky = expy.filter((e) => e.k).map(({ q, ys }) => { const t = track(q, ys.map((y) => y + 0.05)); t.sky = true; return t; });
  const cars = [];
  for (const t of [...routes, ...sky]) for (let s = r() * 40; s < t.L - 10; s += (t.sky ? 62 : 46) + r() * 60) cars.push({ t, s, v: 6, max: t.sky ? 17 + r() * 3 : 9 + r() * 3, x: 1e6, z: 0, dx: 0, dz: 1 });
  const carMesh = inst(carGeo(), new THREE.MeshStandardMaterial({ name: 'OskCars', vertexColors: true, roughness: 0.35, metalness: 0.3 }), cars.length, 'OsakaCars');
  cars.forEach((_, i) => carMesh.setColorAt(i, col.set(CAR_COLORS[Math.floor(r() * CAR_COLORS.length)])));
  const lampMat = new THREE.MeshBasicMaterial({ name: 'OskCarLight', vertexColors: true }), lamps = inst(carLampGeo(), lampMat, cars.length, 'OsakaCarLights');
  lamps.castShadow = false;

  // ── 열차
  const trainMats = [], trains = [];
  const fleet = (name, a, b, n) => { const m = new THREE.MeshStandardMaterial({ name: 'OskTrain' + name, map: trainTex(a, b, false), emissive: '#ffffff', emissiveMap: trainTex(a, b, true), emissiveIntensity: 0, roughness: 0.4, metalness: 0.35 }); trainMats.push(m); return inst(trainBody(19.2, 2.9, 3.4), m, n, 'OsakaTrain' + name); };
  for (const k of [1, 2]) rails.filter((l) => l.k === k && l.q.length > 40).slice(0, k === 1 ? 2 : 4).forEach((l, i) => { const f = i % 2 === 0; trains.push({ k, t: track(f ? l.q : [...l.q].reverse(), f ? l.ys : [...l.ys].reverse()), n: 8, s: 120 + i * 260, wait: 0 }); });
  const fl = { 1: fleet('Loop', '#ef7a1a', null, trains.filter((t) => t.k === 1).length * 8), 2: fleet('Keihan', '#1c6b4a', '#e9e6d2', trains.filter((t) => t.k === 2).length * 8) };

  // ── 금빛 놀잇배
  const g = (x, y, z, w, h, d, c) => paintGeo(boxAt(w, h, d, x, y, z), ...c), G = [0.86, 0.6, 0.16], B = [0.1, 0.05, 0.03], W = [0.93, 0.9, 0.82];
  const boatGeo = mergeGeometries([g(0, 0.35, 0, 3, 0.9, 11, B), g(0, 0.85, 0, 3.15, 0.2, 11.2, G), g(0, 0.7, 5.9, 1.8, 0.9, 1.3, G), g(0, 0.8, -5.9, 2.2, 1.0, 1.2, B),
    ...[-1, 1].flatMap((s) => [-3, -1, 1, 3].map((z) => g(s * 1.25, 1.9, z, 0.14, 2, 0.14, G))), g(0, 3, -0.2, 3.5, 0.16, 8.4, G), paintGeo(new THREE.CylinderGeometry(1.75, 1.75, 8.8, 3, 1).rotateX(Math.PI / 2).scale(1.1, 0.5, 1).translate(0, 3.45, -0.2), ...B), g(0, 1.4, 0, 2.3, 0.5, 6.6, W)]);
  const boatMat = new THREE.MeshStandardMaterial({ name: 'OskGoldBoat', vertexColors: true, roughness: 0.35, metalness: 0.4, emissive: '#ffb84a', emissiveIntensity: 0 }), boat = inst(boatGeo, boatMat, 2, 'OsakaGoldBoat');
  const smoothLine = new THREE.CatmullRomCurve3(BOAT.map(([x, z]) => new THREE.Vector3(x, 0, z))).getSpacedPoints(120).map((p) => [p.x, p.z]), loop = [...smoothLine, ...offsetLine([...smoothLine].reverse(), 5)];
  loop.push(loop[0]);
  const bt = track(loop, loop.map(() => BOAT_Y));
  let bs = 180;

  function tick(dt, time = 0) {
    dt = Math.min(dt, 0.08);
    for (let i = 0; i < NP; i++) {
      const p = folk[i];
      p.s += p.v * dt;
      if (p.s < 0 || p.s > p.t.L) { p.v *= -1; p.s = Math.min(p.t.L, Math.max(0, p.s)); }
      p.t.at(p.s, P);
      const sw = Math.sin(p.s * 4.2 + p.f), yaw = P.yaw + (p.v < 0 ? Math.PI : 0);
      P.x += Math.cos(P.yaw) * p.o; P.z -= Math.sin(P.yaw) * p.o; P.y += Math.abs(sw) * 0.05; P.pitch = 0;
      place(people, i, yaw, sw * 0.05, p.k);
    }
    people.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      let gap = 60;
      for (let j = 0; j < cars.length; j++) {
        if (j === i) continue;
        const o = cars[j], dx = o.x - c.x, dz = o.z - c.z;
        if (dx > 30 || dx < -30 || dz > 30 || dz < -30 || !!o.t.sky !== !!c.t.sky) continue;
        const f = dx * c.dx + dz * c.dz;
        if (f <= 0 || Math.abs(dx * c.dz - dz * c.dx) > 1.7 || o.dx * c.dx + o.dz * c.dz < 0.5 || (f < 0.5 && j > i)) continue;
        gap = Math.min(gap, Math.max(0, f - 6.2));
      }
      c.v = gap < 0.3 ? 0 : c.v + THREE.MathUtils.clamp(Math.min(c.max, gap * 0.75) - c.v, -9 * dt, 3 * dt);
      c.s += c.v * dt;
      if (c.s > c.t.L - 1) c.s = 0;
      c.t.at(c.s, P);
      c.x = P.x; c.z = P.z; c.dx = Math.sin(P.yaw); c.dz = Math.cos(P.yaw);
      const k = Math.max(0.0001, Math.min(1, c.s / 6, (c.t.L - c.s) / 6));
      place(carMesh, i, P.yaw, 0, k); place(lamps, i, P.yaw, 0, k);
    }
    carMesh.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
    const n = { 1: 0, 2: 0 };
    for (const t of trains) {
      if ((t.wait -= dt) <= 0) t.s += 15 * dt;
      if (t.s > t.t.L + t.n * 19.7) { t.s = 0; t.wait = 14; }
      for (let k = 0; k < t.n; k++) { const s = t.s - k * 19.7; t.t.at(s, P); place(fl[t.k], n[t.k]++, P.yaw, 0, s < 2 || s > t.t.L - 2 ? 0.0001 : 1); }
    }
    fl[1].instanceMatrix.needsUpdate = fl[2].instanceMatrix.needsUpdate = true;
    bs = (bs + 1.6 * dt) % bt.L;
    for (let i = 0; i < 2; i++) { bt.at((bs + (i * bt.L) / 2) % bt.L, P); P.y += Math.sin(time * 1.1 + i) * 0.05; place(boat, i, P.yaw, Math.sin(time * 0.8 + i) * 0.015, 1); }
    boat.instanceMatrix.needsUpdate = true;
  }
  tick(0.016);
  return { root, tick, setNight(b) {
    const L = THREE.MathUtils.smoothstep(b, 0.2, 0.8);
    for (const m of trainMats) m.emissiveIntensity = 0.95 * L;
    manMat.color.setScalar(1 + 1.6 * L);
    boatMat.emissiveIntensity = 0.18 * L;
    lampMat.color.setScalar(0.35 + 0.65 * b);
  } };
}
