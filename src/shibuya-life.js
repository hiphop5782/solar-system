// 시부야의 움직임: 보행 신호가 켜지면 사방에서 한꺼번에 건너는 인파, 신호를 지키는 차(좌측통행), 야마노테선·긴자선 열차
import * as THREE from 'three';
import { rng } from './gwanghwamun-gate.js?v=377';
import { groundY, occ, SCR } from './shibuya-site.js?v=377';
import { resample, offsetLine } from './jp-city-kit.js?v=377';
import { track, trafficRoutes, personGeo, carGeo, carLampGeo, trainTex, trainBody, CLOTHES, CAR_COLORS } from './jp-city-life.js?v=377';
import { SHIBUYA as D } from './data/shibuya.js?v=377';

const CYCLE = 42, CAR_EW = 10, CAR_NS = 19, WALK0 = 20, WALK1 = 40;
// 기다리는 모퉁이 [x, z, 가로, 세로]
const CORNERS = [[-22, -23.5, 11, 6], [19, -21, 5, 6], [17, 24, 17, 12], [-30, 21, 9, 9], [-37, -17, 10, 5]];

export function buildShibuyaLife({ jr, ginza, ginzaY, expy, roads, signals, small }) {
  const root = new THREE.Group(), r = rng(404), O = new THREE.Object3D(), P = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, col = new THREE.Color();
  root.name = 'ShibuyaLife';
  const inst = (geo, mat, n, name, shadow = false) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    m.name = name;
    m.frustumCulled = false;
    m.castShadow = shadow;
    m.count = n;
    m.userData.noCollision = true;
    root.add(m);
    return m;
  };

  // ── 사람
  const man = personGeo();
  const manMat = new THREE.MeshStandardMaterial({ name: 'SbyPeople', vertexColors: true, roughness: 0.85 });
  const NX = small ? 260 : 720, NS = small ? 160 : 520;
  const people = inst(man, manMat, NX + NS, 'ShibuyaPeople', !small);
  const spot = (c) => {
    for (let k = 0; k < 12; k++) { const x = c[0] + (r() - 0.5) * c[2], z = c[1] + (r() - 0.5) * c[3]; if (!occ(x, z)) return [x, z]; }
    return [c[0], c[1]];
  };
  const pick = (not) => { let k; do { const v = r(); k = v < 0.24 ? 0 : v < 0.42 ? 1 : v < 0.74 ? 2 : v < 0.9 ? 3 : 4; } while (k === not); return k; };
  const cross = Array.from({ length: NX }, () => { const c = pick(-1), a = spot(CORNERS[c]); return { c, a, b: a, d: 0, v: 1.3, k: 0.9 + r() * 0.16, f: r() * 6 }; });
  // 보도·센터가이를 오가는 사람
  const walks = [];
  for (const rd of roads) {
    const lines = rd.cls === 1 ? [offsetLine(resample(rd.q, 3), rd.w / 2 + 2.6), offsetLine(resample(rd.q, 3), -rd.w / 2 - 2.6)] : rd.cls === 3 || rd.cls === 2 ? [offsetLine(resample(rd.q, 3), 1.2), offsetLine(resample(rd.q, 3), -1.2)] : [];
    for (const l of lines) {
      let run = [];
      for (const p of [...l, null]) {
        const ok = p && Math.hypot(p[0], p[1]) < 270 && (rd.cls === 1 ? occ(p[0], p[1]) === 0 : occ(p[0], p[1]) !== 1) && Math.hypot(p[0] - SCR.x, p[1] - SCR.z) > 24;
        if (ok) run.push(p);
        else { if (run.length > 7) { const t = track(run, run.map(([x, z]) => groundY(x, z))); t.w = t.L * (rd.cls === 3 ? 5 : rd.cls === 1 ? 1.6 : 0.35) * (Math.hypot(run[0][0], run[0][1]) < 130 ? 2.4 : 1); walks.push(t); } run = []; }
      }
    }
  }
  const tw = walks.reduce((s, t) => s + t.w, 0);
  const stroll = walks.length ? Array.from({ length: NS }, () => { let v = r() * tw, i = 0; while ((v -= walks[i].w) > 0 && i < walks.length - 1) i++; return { t: walks[i], s: r() * walks[i].L, v: (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.6), o: (r() - 0.5) * 2.2, k: 0.9 + r() * 0.16, f: r() * 6 }; }) : [];
  for (let i = 0; i < NX + NS; i++) people.setColorAt(i, col.set(CLOTHES[Math.floor(r() * CLOTHES.length)]));

  // ── 차: 큰길 그래프를 따라가는 길 여러 개
  const [CX, CZ, R] = D.c;
  const routes = trafficRoutes({ roads, r, count: small ? 9 : 18, ground: groundY, outer: (p) => Math.hypot(p[0] - CX, p[1] - CZ) > R - 25, inward: (p, d) => -(d[0] * (p[0] - CX) + d[1] * (p[1] - CZ)) / R });
  for (const t of routes) {
    const q = t.q;
    t.stop = -1;
    for (let i = 1; i < q.length; i++) if (Math.hypot(q[i][0] - SCR.x, q[i][1] - SCR.z) < 25 && Math.hypot(q[i - 1][0] - SCR.x, q[i - 1][1] - SCR.z) >= 25) { t.stop = t.cum[i] - 4; t.ew = Math.abs(q[i][0] - q[i - 1][0]) > Math.abs(q[i][1] - q[i - 1][1]); break; }
  }
  const sky = expy.slice(0, 4).map(({ q, ys }) => { const t = track(q, ys.map((y) => y + 0.05)); t.stop = -1; t.sky = true; return t; });
  const cars = [];
  for (const t of [...routes, ...sky]) for (let s = r() * 30; s < t.L - 10; s += (t.sky ? 60 : 38) + r() * 45) cars.push({ t, s, v: 6, max: t.sky ? 17 + r() * 3 : 8.5 + r() * 2.5, x: 0, z: 0, dx: 0, dz: 1 });
  const carMesh = inst(carGeo(), new THREE.MeshStandardMaterial({ name: 'SbyCars', vertexColors: true, roughness: 0.35, metalness: 0.3 }), cars.length, 'ShibuyaCars', !small);
  cars.forEach((_, i) => carMesh.setColorAt(i, col.set(CAR_COLORS[Math.floor(r() * CAR_COLORS.length)])));
  const lampMat = new THREE.MeshBasicMaterial({ name: 'SbyCarLight', vertexColors: true });
  const lamps = inst(carLampGeo(), lampMat, cars.length, 'ShibuyaCarLights');

  // ── 열차
  const trainMats = [];
  const fleet = (name, a, b, len, w, h, n) => { const m = new THREE.MeshStandardMaterial({ name: 'SbyTrain' + name, map: trainTex(a, b, false), emissive: '#ffffff', emissiveMap: trainTex(a, b, true), emissiveIntensity: 0, roughness: 0.4, metalness: 0.35 }); trainMats.push(m); return inst(trainBody(len, w, h), m, n, 'ShibuyaTrain' + name, !small); };
  const lines = jr.map(({ q, ys }) => ({ q, ys, x: q.reduce((b, p) => (Math.abs(p[1] + 100) < Math.abs(b[1] + 100) ? p : b))[0] })).filter((l) => l.q.some((p) => Math.abs(p[1] + 100) < 20)).sort((a, b) => a.x - b.x);
  const trains = [];
  lines.forEach((l, i) => {
    const flip = i % 2 === 0, q = flip ? [...l.q].reverse() : l.q, ys = flip ? [...l.ys].reverse() : l.ys, t = track(q, ys);
    let st = 0, bd = 1e9;
    q.forEach((p, k) => { const d = Math.hypot(p[0] - 75, p[1] - 100); if (d < bd) { bd = d; st = t.cum[k]; } });
    trains.push({ t, st: st + 105, green: i < 2, n: 10, len: 20.2, s: t.L * (0.15 + 0.23 * i), v: 12, wait: 0, max: 17 });
  });
  const gt = [-2, 2].map((s) => { const q = offsetLine(ginza, s); return track(s > 0 ? q : [...q].reverse(), q.map(() => ginzaY)); });
  gt.forEach((t, i) => trains.push({ t, st: i ? 0.62 * t.L : 0.62 * t.L, ginza: true, n: 6, len: 16.2, s: t.L * (0.1 + 0.5 * i), v: 6, wait: 0, max: 10 }));
  const cnt = (f) => trains.filter(f).reduce((s, t) => s + t.n, 0);
  const fl = [fleet('Yamanote', '#7fc31c', null, 19.7, 2.9, 3.3, cnt((t) => t.green)), fleet('Saikyo', '#f08300', '#00a650', 19.7, 2.9, 3.3, cnt((t) => !t.green && !t.ginza)), fleet('Ginza', '#f6a800', null, 15.8, 2.5, 3.1, cnt((t) => t.ginza))];

  // ── 신호등 불빛
  const sigGeo = new THREE.SphereGeometry(0.17, 8, 6), sigMat = new THREE.MeshBasicMaterial({ name: 'SbySignalLight' });
  const sig = inst(sigGeo, sigMat, signals.car.length + signals.walk.length, 'ShibuyaSignals');
  [...signals.car, ...signals.walk].forEach((p, i) => { O.position.copy(p); O.rotation.set(0, 0, 0); O.scale.setScalar(1); O.updateMatrix(); sig.setMatrixAt(i, O.matrix); sig.setColorAt(i, col.set('#222')); });

  let clock = 10, phase = -1, night = 0, frameN = 0;
  const ST = 0.0001;
  function tick(dt) {
    dt = Math.min(dt, 0.08);
    clock = (clock + dt) % CYCLE;
    const walk = clock >= WALK0 && clock < WALK1, ew = clock < CAR_EW - 2, ns = clock >= CAR_EW && clock < CAR_NS - 2;
    const ph = walk ? 2 : ew ? 0 : ns ? 1 : 3;
    if (ph !== phase) {
      if (ph === 2) for (const p of cross) { p.a = p.b; p.c0 = p.c; p.c = pick(p.c); p.b = spot(CORNERS[p.c]); p.d = Math.pow(r(), 1.6) * 5; p.v = 1.7 + r() * 0.7; }
      phase = ph;
      const n = signals.car.length;
      for (let i = 0; i < n; i++) sig.setColorAt(i, col.set(i % 2 ? (ew || ns ? '#241010' : '#ff2a1c') : ew || ns ? '#27e08a' : '#0f2018'));
      for (let i = 0; i < signals.walk.length; i++) sig.setColorAt(n + i, col.set(i % 2 ? (walk ? '#27e08a' : '#0f2018') : walk ? '#241010' : '#ff2a1c'));
      sig.instanceColor.needsUpdate = true;
    }
    frameN++;
    // 사람
    const e = clock - WALK0;
    for (let i = 0; i < NX; i++) {
      const p = cross[i], dx = p.b[0] - p.a[0], dz = p.b[1] - p.a[1], L = Math.hypot(dx, dz) || 1, m = walk ? Math.max(0, (e - p.d) * p.v) : phase === 3 && clock >= WALK1 ? 99 : 99, k = Math.min(1, m / L), go = walk && k > 0 && k < 1;
      const x = p.a[0] + dx * k, z = p.a[1] + dz * k, sw = go ? Math.sin(m * 4.2 + p.f) : 0;
      O.position.set(x - (dz / L) * Math.sin(k * 3.14) * Math.sin(p.f) * 2, groundY(x, z) + Math.abs(sw) * 0.05, z + (dx / L) * Math.sin(k * 3.14) * Math.sin(p.f) * 2);
      O.rotation.set(0, go || k > 0 ? Math.atan2(dx, dz) + (k >= 1 ? Math.sin(p.f) * 2 : 0) : p.f, sw * 0.05);
      O.scale.setScalar(p.k);
      O.updateMatrix();
      people.setMatrixAt(i, O.matrix);
    }
    for (let i = 0; i < stroll.length; i++) {
      const p = stroll[i];
      p.s += p.v * dt;
      if (p.s < 0 || p.s > p.t.L) { p.v *= -1; p.s = Math.min(p.t.L, Math.max(0, p.s)); }
      p.t.at(p.s, P);
      const sw = Math.sin(p.s * 4.2 + p.f);
      O.position.set(P.x + Math.cos(P.yaw) * p.o, P.y + Math.abs(sw) * 0.05, P.z - Math.sin(P.yaw) * p.o);
      O.rotation.set(0, P.yaw + (p.v < 0 ? Math.PI : 0), sw * 0.05);
      O.scale.setScalar(p.k);
      O.updateMatrix();
      people.setMatrixAt(NX + i, O.matrix);
    }
    people.instanceMatrix.needsUpdate = true;
    // 차
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      let gap = 60;
      if (c.t.stop >= 0) { const g = c.t.stop - c.s; if (g > -1 && g < 45 && !(c.t.ew ? ew : ns)) gap = Math.max(0, g); }
      for (let j = 0; j < cars.length; j++) {
        if (j === i) continue;
        const o = cars[j], dx = o.x - c.x, dz = o.z - c.z;
        if (dx > 30 || dx < -30 || dz > 30 || dz < -30 || !!o.t.sky !== !!c.t.sky) continue;
        const f = dx * c.dx + dz * c.dz;
        if (f <= 0 || Math.abs(dx * c.dz - dz * c.dx) > 1.7 || o.dx * c.dx + o.dz * c.dz < 0.5 || (f < 0.5 && j > i)) continue;
        gap = Math.min(gap, Math.max(0, f - 6.2));
      }
      const want = Math.min(c.max, gap * 0.75);
      c.v += THREE.MathUtils.clamp(want - c.v, -9 * dt, 3 * dt);
      if (gap < 0.3) c.v = 0;
      c.s += c.v * dt;
      if (c.s > c.t.L - 1) c.s = 0;
      c.t.at(c.s, P);
      c.x = P.x; c.z = P.z; c.dx = Math.sin(P.yaw); c.dz = Math.cos(P.yaw);
      const ed = Math.min(1, c.s / 6, (c.t.L - c.s) / 6);
      O.position.set(P.x, P.y, P.z);
      O.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
      O.scale.setScalar(Math.max(ST, ed));
      O.updateMatrix();
      carMesh.setMatrixAt(i, O.matrix);
      lamps.setMatrixAt(i, O.matrix);
    }
    O.rotation.order = 'XYZ';
    carMesh.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
    // 열차: 역에 서서히 멈췄다가 다시 출발
    const at = [0, 0, 0];
    for (const t of trains) {
      if (t.wait > 0) t.wait -= dt;
      else {
        const d = t.st - t.s, lim = d > 0 ? Math.sqrt(1.6 * d) + 0.4 : t.max;
        t.v = Math.min(t.max, lim, t.v + 1.1 * dt);
        const s = t.s + t.v * dt;
        if (d > 0 && s >= t.st) { t.wait = 9; t.v = 0; t.s = t.st + 0.01; } else t.s = s;
        if (t.s > t.t.L + t.n * t.len + 60) t.s = 0;
      }
      const m = t.ginza ? 2 : t.green ? 0 : 1;
      for (let k = 0; k < t.n; k++) {
        const s = t.s - k * t.len;
        t.t.at(s, P);
        O.position.set(P.x, P.y, P.z);
        O.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
        O.scale.setScalar(s < 2 || s > t.t.L - 2 ? ST : 1);
        O.updateMatrix();
        fl[m].setMatrixAt(at[m]++, O.matrix);
      }
    }
    O.rotation.order = 'XYZ';
    for (const f of fl) f.instanceMatrix.needsUpdate = true;
  }
  tick(0.016);
  return { root, tick, setNight(b) {
    night = b;
    for (const m of trainMats) m.emissiveIntensity = 0.95 * THREE.MathUtils.smoothstep(b, 0.2, 0.8);
    manMat.color.setScalar(1 + 2.6 * THREE.MathUtils.smoothstep(b, 0.2, 0.8)); // 전광판·가게 빛을 받는 만큼 밝게 (옷 색은 유지)
    lampMat.color.setScalar(0.35 + 0.65 * night);
  } };
}
