// 일본 도시의 움직임 공용 부품: 길 따라가기, 사람·차·열차 모양
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, boxAt } from './gwanghwamun-gate.js?v=374';
import { resample } from './jp-city-kit.js?v=374';

export function paintGeo(g, r, gr, b) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([r, gr, b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}
export function track(q, ys) {
  const cum = [0];
  for (let i = 1; i < q.length; i++) cum.push(cum[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  const L = cum[cum.length - 1];
  return { L, cum, q, ys, at(s, o) {
    s = Math.min(L - 0.01, Math.max(0, s));
    let a = 0, b = cum.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (cum[m] <= s) a = m; else b = m; }
    const k = (s - cum[a]) / (cum[b] - cum[a] || 1);
    o.x = q[a][0] + (q[b][0] - q[a][0]) * k; o.z = q[a][1] + (q[b][1] - q[a][1]) * k; o.y = ys[a] + (ys[b] - ys[a]) * k;
    o.yaw = Math.atan2(q[b][0] - q[a][0], q[b][1] - q[a][1]);
    o.pitch = -Math.atan2(ys[b] - ys[a], cum[b] - cum[a] || 1);
    return o;
  } };
}

export const personGeo = () => mergeGeometries([
  paintGeo(boxAt(0.15, 0.8, 0.17, -0.1, 0.4, 0.07), 0.16, 0.17, 0.21), paintGeo(boxAt(0.15, 0.8, 0.17, 0.1, 0.4, -0.07), 0.16, 0.17, 0.21),
  paintGeo(new THREE.CylinderGeometry(0.2, 0.17, 0.66, 7).scale(1.12, 1, 0.72).translate(0, 1.1, 0), 1, 1, 1),
  paintGeo(boxAt(0.1, 0.56, 0.12, -0.27, 1.12, -0.05), 0.92, 0.92, 0.92), paintGeo(boxAt(0.1, 0.56, 0.12, 0.27, 1.12, 0.05), 0.92, 0.92, 0.92),
  paintGeo(new THREE.SphereGeometry(0.125, 7, 5).translate(0, 1.56, 0.01), 0.95, 0.72, 0.58), paintGeo(new THREE.SphereGeometry(0.138, 7, 5).translate(0, 1.6, -0.025), 0.1, 0.08, 0.07)
]);
export const CLOTHES = ['#f2efe8', '#2b2f38', '#40506b', '#a03c3c', '#c9b28a', '#6b7a5a', '#8a8f98', '#d9a7b5', '#20242c', '#e0dfdb', '#5a4636', '#38618c'];
export const carGeo = () => mergeGeometries([paintGeo(boxAt(1.72, 0.62, 4.3, 0, 0.62, 0), 1, 1, 1), paintGeo(boxAt(1.5, 0.5, 2.2, 0, 1.16, -0.15), 0.13, 0.16, 0.19), paintGeo(boxAt(1.42, 0.06, 1.9, 0, 1.43, -0.15), 1, 1, 1), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => paintGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10).rotateZ(Math.PI / 2).translate(a * 0.78, 0.32, b * 1.35), 0.05, 0.05, 0.05)))]);
export const CAR_COLORS = ['#e9eaec', '#e9eaec', '#17191c', '#9ba1a8', '#1f2a5c', '#1c2140', '#8e1b1b', '#d9a51e', '#2d5d47'];
export const carLampGeo = () => mergeGeometries([...[-0.6, 0.6].map((x) => paintGeo(boxAt(0.34, 0.16, 0.06, x, 0.72, 2.17), 1, 0.95, 0.82)), ...[-0.62, 0.62].map((x) => paintGeo(boxAt(0.3, 0.14, 0.06, x, 0.78, -2.17), 1, 0.06, 0.03))]);
export const trainTex = (a, b, emi) => canvasTex(1024, 128, (g) => {
  g.fillStyle = emi ? '#000' : '#cfd3d6'; g.fillRect(0, 0, 1024, 128);
  if (!emi) { g.fillStyle = a; g.fillRect(0, 12, 900, 12); if (b) { g.fillStyle = b; g.fillRect(0, 26, 900, 7); } g.fillStyle = '#5b6166'; g.fillRect(0, 116, 1024, 12); }
  for (let d = 0; d < 4; d++) {
    const x = 90 + d * 225;
    if (!emi) { g.fillStyle = a; g.fillRect(x - 6, 36, 62, 78); g.fillStyle = '#e4e7e9'; g.fillRect(x - 2, 38, 54, 76); }
    g.fillStyle = emi ? '#ffeccb' : '#26323b';
    g.fillRect(x + 3, 42, 20, 38); g.fillRect(x + 27, 42, 20, 38);
    if (d < 3) g.fillRect(x + 72, 42, 136, 36);
  }
  g.fillStyle = emi ? '#fff3dc' : a; g.fillRect(900, 0, 124, 128); // 앞뒤 얼굴
  if (!emi) { g.fillStyle = '#11171c'; g.fillRect(908, 26, 108, 62); } else { g.fillStyle = '#000'; g.fillRect(900, 0, 124, 92); g.fillRect(925, 92, 74, 36); }
});
export const trainBody = (len, w, h) => {
  const g = new THREE.BoxGeometry(w, h, len).toNonIndexed().translate(0, h / 2 + 0.45, 0), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const v = (p.getY(i) - 0.45) / h;
    if (Math.abs(n.getX(i)) > 0.5) u.setXY(i, (p.getZ(i) / len + 0.5) * 0.878, v);
    else if (Math.abs(n.getZ(i)) > 0.5) u.setXY(i, 0.88 + (p.getX(i) / w + 0.5) * 0.12, v);
    else u.setXY(i, 0.01, 0.98);
  }
  return g;
};
// 차가 다닐 길: 큰길 그래프를 가장자리에서 가장자리까지 따라감. roads 의 cls 1 만 씀
// outer(p): 가장자리인가, inward(p, d): 안쪽을 향하면 1 에 가까움
export function trafficRoutes({ roads, r, outer, inward, count, tries = 260, ground, minLength = 230 }) {
  const nodes = new Map(), key = (p) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  const node = (p) => { const k = key(p); if (!nodes.has(k)) nodes.set(k, { p, out: [] }); return nodes.get(k); };
  for (const rd of roads) if (rd.cls === 1) for (let i = 1; i < rd.q.length; i++) { const a = node(rd.q[i - 1]), b = node(rd.q[i]); a.out.push([b, rd]); if (!rd.one) b.out.push([a, rd]); }
  const routes = [], starts = [...nodes.values()].filter((n) => outer(n.p) && n.out.length);
  for (let tr = 0; tr < tries && starts.length && routes.length < count; tr++) {
    let n = starts[Math.floor(r() * starts.length)], dir = null;
    const line = [], seen = new Set();
    for (let g = 0; g < 160; g++) {
      seen.add(n);
      const c = n.out.map(([m, rd]) => { const L = Math.hypot(m.p[0] - n.p[0], m.p[1] - n.p[1]) || 1, d = [(m.p[0] - n.p[0]) / L, (m.p[1] - n.p[1]) / L]; return { m, rd, d, c: dir ? d[0] * dir[0] + d[1] * dir[1] : inward(n.p, d) }; }).filter((e) => !seen.has(e.m) && e.c > (dir ? 0.1 : 0.2)).sort((a, b) => b.c - a.c);
      if (!c.length) break;
      const e = c.length > 1 && r() < 0.4 ? c[1] : c[0], lane = e.rd.one ? (((tr % e.rd.lanes) + 0.5) / e.rd.lanes - 0.5) * (e.rd.w - 1.2) : -e.rd.w * 0.25;
      for (const q of [n.p, e.m.p]) line.push([q[0] + e.d[1] * lane * -1, q[1] + e.d[0] * lane]);
      dir = e.d;
      n = e.m;
      if (outer(n.p) && line.length > 8) break;
    }
    if (line.length < 8) continue;
    let q = resample(line.filter((p, i) => !i || Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > 0.05), 3);
    for (let k = 0; k < 2; k++) q = q.map((p, i) => (i && i < q.length - 1 ? [(q[i - 1][0] + p[0] + q[i + 1][0]) / 3, (q[i - 1][1] + p[1] + q[i + 1][1]) / 3] : p));
    const t = track(q, q.map(([x, z]) => ground(x, z) + 0.04));
    if (t.L < minLength || routes.some((o) => Math.hypot(o.q[0][0] - q[0][0], o.q[0][1] - q[0][1]) < 4 && Math.hypot(o.q.at(-1)[0] - q.at(-1)[0], o.q.at(-1)[1] - q.at(-1)[1]) < 4)) continue;
    routes.push(t);
  }
  return routes;
}
