// 교토 히가시야마의 움직임: 참배길을 오르내리는 사람(기모노·종이우산), 히가시오지·시조·고조 거리의 차와 초록 시내버스
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, boxAt } from './gwanghwamun-gate.js?v=374';
import { resample } from './jp-city-kit.js?v=374';
import { track, trafficRoutes, paintGeo, personGeo, carGeo, carLampGeo, CLOTHES, CAR_COLORS } from './jp-city-life.js?v=374';

const kimonoGeo = () => mergeGeometries([
  paintGeo(new THREE.CylinderGeometry(0.19, 0.25, 0.92, 8).scale(1.05, 1, 0.8).translate(0, 0.5, 0), 1, 1, 1), paintGeo(new THREE.CylinderGeometry(0.21, 0.19, 0.5, 8).scale(1.1, 1, 0.75).translate(0, 1.2, 0), 1, 1, 1),
  paintGeo(new THREE.CylinderGeometry(0.215, 0.215, 0.24, 8).scale(1.02, 1, 0.8).translate(0, 1.02, 0), 0.75, 0.55, 0.2), paintGeo(boxAt(0.26, 0.24, 0.12, 0, 1.06, -0.2), 0.75, 0.55, 0.2),
  paintGeo(boxAt(0.13, 0.5, 0.3, -0.28, 1.08, 0.04), 0.94, 0.94, 0.94), paintGeo(boxAt(0.13, 0.5, 0.3, 0.28, 1.08, 0.04), 0.94, 0.94, 0.94),
  paintGeo(new THREE.SphereGeometry(0.12, 7, 5).translate(0, 1.55, 0.01), 0.95, 0.74, 0.6), paintGeo(new THREE.SphereGeometry(0.14, 7, 5).translate(0, 1.61, -0.04), 0.08, 0.06, 0.06)
]);
const KIMONO = ['#c8465a', '#e8a7b8', '#f1e6d6', '#3f5f8f', '#7a4a86', '#5d8a72', '#d98b3a', '#2f3a5c', '#e9d9a8', '#a83246'];

export function buildKyotoLife({ roads, paths, groundY, occ, box: [X0, Z0, X1, Z1], small }) {
  const root = new THREE.Group(), r = rng(808), O = new THREE.Object3D(), P = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, col = new THREE.Color();
  root.name = 'KyotoLife';
  const inst = (geo, mat, n, name) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.name = name; m.frustumCulled = false; m.castShadow = !small; m.count = n; m.userData.noCollision = true; root.add(m); return m; };
  const place = (m, i, yaw, roll, s) => { O.position.set(P.x, P.y, P.z); O.rotation.set(P.pitch, yaw, roll, 'YXZ'); O.scale.setScalar(s); O.updateMatrix(); m.setMatrixAt(i, O.matrix); };

  // ── 사람: 참배길·하나미코지에 몰림
  const walks = [], busy = (x, z) => (Math.hypot(x - 300, z - 105) < 130 || (x > 195 && x < 240 && z > -270 && z < 80) || Math.hypot(x - 560, z - 210) < 110 || Math.hypot(x - 60, z + 185) < 70 ? 9 : Math.hypot(x + 330, z + 650) < 140 || Math.hypot(x - 0, z + 740) < 100 ? 5 : x > 60 && x < 330 && z > -480 ? 2 : 0.4);
  for (const p of [...roads.filter((d) => d.cls === 3).map((d) => ({ ...d, big: 1 })), ...paths]) {
    if (p.layer || p.cross) continue;
    let run = [];
    for (const q of [...resample(p.q, 2.5), null]) {
      if (q && q[0] > X0 + 8 && q[0] < X1 - 8 && q[1] > Z0 + 8 && q[1] < Z1 - 8 && occ(q[0], q[1]) !== 1 && occ(q[0], q[1]) !== 3 && (p.big || occ(q[0], q[1]) !== 2)) { run.push(q); continue; }
      if (run.length > 3) { const t = track(run, run.map(([x, z]) => (p.steps ? Math.max(groundY(x, z), ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => groundY(x + a * p.w * 0.45, z + b * p.w * 0.45))) + 0.14 : groundY(x, z) + 0.04))), m = run[run.length >> 1]; t.half = p.w / 2; t.w = t.L * Math.min(4, p.w) * busy(m[0], m[1]); walks.push(t); }
      run = [];
    }
  }
  const tw = walks.reduce((s, t) => s + t.w, 0), N = walks.length ? (small ? 260 : 900) : 0;
  const folk = Array.from({ length: N }, () => { let v = r() * tw, i = 0; while ((v -= walks[i].w) > 0 && i < walks.length - 1) i++; const t = walks[i]; return { t, s: r() * t.L, v: (r() < 0.5 ? -1 : 1) * (0.55 + r() * 0.55), o: (r() - 0.5) * 2 * t.half * 0.78, k: 0.9 + r() * 0.16, f: r() * 6 }; });
  const NK = Math.round(N * 0.34), manMat = new THREE.MeshStandardMaterial({ name: 'KyoPeople', vertexColors: true, roughness: 0.85 }), wear = inst(kimonoGeo(), manMat, NK, 'KyotoKimono'), people = inst(personGeo(), manMat, N - NK, 'KyotoPeople');
  for (let i = 0; i < NK; i++) wear.setColorAt(i, col.set(KIMONO[Math.floor(r() * KIMONO.length)]));
  for (let i = 0; i < N - NK; i++) people.setColorAt(i, col.set(CLOTHES[Math.floor(r() * CLOTHES.length)]));
  const NU = Math.round(NK * 0.16), umbMat = new THREE.MeshStandardMaterial({ name: 'KyoWagasa', vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, emissive: '#ff5a3a', emissiveIntensity: 0 });
  const umb = inst(mergeGeometries([paintGeo(new THREE.ConeGeometry(0.62, 0.26, 14, 1, true).translate(0, 2.02, 0), 1, 1, 1), paintGeo(boxAt(0.03, 0.95, 0.03, 0, 1.6, 0), 0.3, 0.2, 0.12)]), umbMat, NU, 'KyotoWagasa');
  for (let i = 0; i < NU; i++) umb.setColorAt(i, col.set(['#b3261e', '#c23a28', '#5a3a78', '#d8c9a8'][Math.floor(r() * 4)]));

  // ── 차와 버스
  const inR = (p) => p[0] > X0 && p[0] < X1 && p[1] > Z0 && p[1] < Z1, edge = (p) => p[0] < X0 + 34 || p[0] > X1 - 34 || p[1] < Z0 + 34 || p[1] > Z1 - 34;
  const own = roads.filter((d) => d.cls === 1 && !d.layer).map((d) => ({ ...d, q: d.q.filter(inR) })).filter((d) => d.q.length > 1);
  const routes = trafficRoutes({ roads: own, r, count: small ? 7 : 14, tries: 400, ground: groundY, outer: edge, inward: (p, d) => -(d[0] * (p[0] + 120) + d[1] * (p[1] + 280)) / 720 });
  const cars = [];
  for (const t of routes) for (let s = r() * 30; s < t.L - 12; s += 34 + r() * 46) cars.push({ t, s, v: 6, max: 8 + r() * 3, x: 1e6, z: 0, dx: 0, dz: 1, bus: r() < 0.2 });
  const bodyMat = new THREE.MeshStandardMaterial({ name: 'KyoCars', vertexColors: true, roughness: 0.35, metalness: 0.3 }), lampMat = new THREE.MeshBasicMaterial({ name: 'KyoCarLight', vertexColors: true });
  const busGeo = mergeGeometries([paintGeo(boxAt(2.4, 1.2, 10.4, 0, 0.95, 0), 0.16, 0.42, 0.24), paintGeo(boxAt(2.34, 1.0, 10.3, 0, 2, 0), 0.1, 0.13, 0.15), paintGeo(boxAt(2.4, 0.4, 10.4, 0, 2.7, 0), 0.78, 0.84, 0.66), paintGeo(boxAt(2.42, 0.16, 10.42, 0, 1.5, 0), 0.78, 0.84, 0.66), ...[-1, 1].flatMap((a) => [-3.2, 3.2].map((z) => paintGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 10).rotateZ(Math.PI / 2).translate(a * 1.08, 0.46, z), 0.05, 0.05, 0.05)))]);
  const nb = cars.filter((c) => c.bus).length, carMesh = inst(carGeo(), bodyMat, cars.length - nb, 'KyotoCars'), busMesh = inst(busGeo, bodyMat, nb, 'KyotoBus'), lamps = inst(carLampGeo(), lampMat, cars.length, 'KyotoCarLights');
  lamps.castShadow = false;
  for (let i = 0; i < cars.length - nb; i++) carMesh.setColorAt(i, col.set(CAR_COLORS[Math.floor(r() * CAR_COLORS.length)]));
  for (let i = 0; i < nb; i++) busMesh.setColorAt(i, col.set('#ffffff'));

  function tick(dt) {
    dt = Math.min(dt, 0.08);
    for (let i = 0; i < N; i++) {
      const p = folk[i];
      p.s += p.v * dt;
      if (p.s < 0 || p.s > p.t.L) { p.v *= -1; p.s = Math.min(p.t.L, Math.max(0, p.s)); }
      p.t.at(p.s, P);
      const sw = Math.sin(p.s * 4.2 + p.f), yaw = P.yaw + (p.v < 0 ? Math.PI : 0);
      P.x += Math.cos(P.yaw) * p.o; P.z -= Math.sin(P.yaw) * p.o; P.y += Math.abs(sw) * 0.04; P.pitch = 0;
      if (i < NK) { place(wear, i, yaw, sw * 0.03, p.k); if (i < NU) place(umb, i, yaw, 0.08, p.k); } else place(people, i - NK, yaw, sw * 0.05, p.k);
    }
    wear.instanceMatrix.needsUpdate = people.instanceMatrix.needsUpdate = umb.instanceMatrix.needsUpdate = true;
    let a = 0, b = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      let gap = 60;
      for (let j = 0; j < cars.length; j++) {
        if (j === i) continue;
        const o = cars[j], dx = o.x - c.x, dz = o.z - c.z;
        if (dx > 32 || dx < -32 || dz > 32 || dz < -32) continue;
        const f = dx * c.dx + dz * c.dz;
        if (f <= 0 || Math.abs(dx * c.dz - dz * c.dx) > 1.7 || o.dx * c.dx + o.dz * c.dz < 0.5 || (f < 0.5 && j > i)) continue;
        gap = Math.min(gap, Math.max(0, f - 6.2 - (c.bus ? 3 : 0) - (o.bus ? 3 : 0)));
      }
      c.v = gap < 0.3 ? 0 : c.v + THREE.MathUtils.clamp(Math.min(c.max, gap * 0.75) - c.v, -9 * dt, 3 * dt);
      c.s += c.v * dt;
      if (c.s > c.t.L - 1) c.s = 0;
      c.t.at(c.s, P);
      c.x = P.x; c.z = P.z; c.dx = Math.sin(P.yaw); c.dz = Math.cos(P.yaw);
      const k = Math.max(0.0001, Math.min(1, c.s / 6, (c.t.L - c.s) / 6));
      if (c.bus) place(busMesh, b++, P.yaw, 0, k); else place(carMesh, a++, P.yaw, 0, k);
      if (c.bus) { P.x += c.dx * 3.1; P.z += c.dz * 3.1; }
      place(lamps, i, P.yaw, 0, c.bus ? 0.0001 : k);
    }
    carMesh.instanceMatrix.needsUpdate = busMesh.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
  }
  tick(0.016);
  return { root, tick, setNight(b) {
    const L = THREE.MathUtils.smoothstep(b, 0.2, 0.8);
    manMat.color.setScalar(1 + 1.6 * L);
    umbMat.emissiveIntensity = 0.12 * L;
    lampMat.color.setScalar(0.35 + 0.65 * b);
  } };
}
