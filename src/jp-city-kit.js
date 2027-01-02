// 일본 도시를 실제 지도대로 짓는 공용 도구: 길 다루기, 외벽·가게·선로 무늬, 같은 재질끼리 묶는 조립기 (시부야·오사카가 같이 씀)
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex } from './gwanghwamun-gate.js?v=377';

const LITE = TV_BROWSER;
export const SMALL = LITE || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);

export const pts = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i] / 10, f[i + 1] / 10]); return o; };
export function resample(q, step) {
  const o = [q[0]];
  let need = step;
  for (let i = 1; i < q.length; i++) {
    let [ax, az] = q[i - 1];
    const [bx, bz] = q[i];
    let L = Math.hypot(bx - ax, bz - az);
    while (L >= need) {
      ax += ((bx - ax) * need) / L; az += ((bz - az) * need) / L;
      o.push([ax, az]);
      L -= need;
      need = step;
    }
    need -= L;
  }
  const e = q[q.length - 1], l = o[o.length - 1];
  if (Math.hypot(e[0] - l[0], e[1] - l[1]) > step * 0.3) o.push(e);
  return o;
}
export function offsetLine(q, d) {
  return q.map((p, i) => {
    const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / L) * d, p[1] + ((b[0] - a[0]) / L) * d];
  });
}
export const inPoly = (x, z, q) => {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > z !== q[j][1] > z && x < ((q[j][0] - q[i][0]) * (z - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c;
  return c;
};

// ── 외벽 무늬 8칸 × 8층 (밤 창불은 따로)
export const BAY = 3.2, FLOOR = 3.7;
export function facade(kind, seed) {
  const N = 8, W = SMALL ? 512 : 1024, c = W / N;
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  const S = {
    curtain: ['#27394a', ['#56758c', '#5c7b92', '#516f85', '#617f96']], tile: ['#c9c5bb', ['#3f4d59', '#4a5a66', '#36434e']],
    strip: ['#a9aaa8', ['#33424e', '#3c4c58']], brown: ['#8a6e5b', ['#2f3a43', '#3a4650']], dark: ['#33363b', ['#3f4c58', '#4b5a67', '#2b3640']], white: ['#dedbd3', ['#516170', '#46545f', '#5d6d7a']]
  }[kind];
  const draw = (emi) => (g) => {
    const r = rng(seed);
    g.fillStyle = emi ? '#000' : S[0];
    g.fillRect(0, 0, W, W);
    for (let j = 0; j < N; j++) {
      const floorLit = r();
      for (let i = 0; i < N; i++) {
        const glass = pick(r, S[1]), lit = r() < (floorLit < 0.22 ? 0.7 : floorLit < 0.6 ? 0.28 : 0.06), warm = r(), blind = r();
        let [x, y, w, h] = kind === 'curtain' ? [0.03, 0.03, 0.94, 0.94] : kind === 'strip' ? [0, 0.22, 1, 0.52] : kind === 'dark' ? [0.05, 0.1, 0.9, 0.8] : [0.16, 0.2, 0.68, 0.56];
        x = (i + x) * c; y = (j + y) * c; w *= c; h *= c;
        if (emi) {
          if (!lit) continue;
          const v = 0.55 + r() * 0.45;
          g.fillStyle = warm < 0.6 ? `rgb(${255 * v},${222 * v},${165 * v})` : `rgb(${225 * v},${238 * v},${255 * v})`;
          g.fillRect(x, y, w, h);
          g.fillStyle = 'rgba(0,0,0,.35)';
          g.fillRect(x, y + h * 0.62, w, h * 0.38);
          if (blind < 0.3) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, w * 0.5, h); }
        } else {
          r();
          g.fillStyle = glass;
          g.fillRect(x, y, w, h);
          g.fillStyle = 'rgba(255,255,255,.10)';
          g.fillRect(x, y, w, h * 0.3);
          if (blind < 0.35 && kind !== 'curtain') { g.fillStyle = 'rgba(225,222,212,.55)'; g.fillRect(x, y, w, h * (0.25 + blind)); }
          g.fillStyle = 'rgba(20,22,25,.55)';
          g.fillRect(x + w / 2 - 1, y, 2, h);
        }
      }
      if (!emi) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, (j + 1) * c - 3, W, 3); }
    }
  };
  return [canvasTex(W, W, draw(false)), canvasTex(W, W, draw(true))];
}
// 1층 가게 앞 8칸 × 1층
const SHOPS = [['ラーメン', '#c22b1f'], ['くすり', '#1f7a3d'], ['カラオケ', '#6a2aa8'], ['珈琲', '#4a3021'], ['居酒屋', '#8c1f16'], ['靴・鞄', '#22304a'], ['書店', '#1d5b86'], ['眼鏡', '#30343a']];
export function shopTex(emi) {
  return canvasTex(2048, 256, (g) => {
    const r = rng(5);
    g.fillStyle = emi ? '#000' : '#6d6a66';
    g.fillRect(0, 0, 2048, 256);
    SHOPS.forEach(([t, col], i) => {
      const x = i * 256;
      g.fillStyle = col;
      g.fillRect(x + 6, 14, 244, 62);
      g.fillStyle = '#fff';
      g.font = 'bold 44px "Yu Gothic","Noto Sans JP",sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(t, x + 128, 47);
      const l = g.createLinearGradient(0, 84, 0, 246);
      l.addColorStop(0, emi ? '#ffe9bf' : '#7d8a92');
      l.addColorStop(1, emi ? '#a3783f' : '#3d464d');
      g.fillStyle = l;
      g.fillRect(x + 12, 84, 232, 164);
      for (let k = 0; k < 9; k++) { g.fillStyle = `hsla(${r() * 360},${emi ? 45 : 35}%,${emi ? 45 : 50}%,.7)`; g.fillRect(x + 18 + r() * 200, 130 + r() * 80, 10 + r() * 22, 20 + r() * 40); }
      g.fillStyle = emi ? '#000' : '#26292c';
      g.fillRect(x + 126, 84, 5, 164);
    });
  });
}
export function labelTex(w, h, bg, fg, text, font) {
  const t = canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font;
    g.fillText(text, w / 2, h / 2 + 4);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
export function trackTex() {
  return canvasTex(256, 256, (g) => {
    const r = rng(9);
    g.fillStyle = '#6f6a63'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = 70 + r() * 90; g.fillStyle = `rgb(${v},${v - 5},${v - 12})`; g.fillRect(r() * 256, r() * 256, 3, 3); }
    for (let j = 0; j < 8; j++) { g.fillStyle = '#a8a49b'; g.fillRect(56, j * 32 + 8, 144, 13); }
    for (const x of [94, 162]) { g.fillStyle = '#4a3a30'; g.fillRect(x - 5, 0, 10, 256); g.fillStyle = '#c9ced2'; g.fillRect(x - 2, 0, 4, 256); }
  });
}

// 잘라 낸 나무의 꼭짓점까지 버림. 남겨 두면 tree-upgrade.js 가 그 자리에 나무를 다시 심음
export function dropCutTrees(model) {
  model.traverse((o) => { if (o.isMesh && o.geometry.index && /_Tree(Trunks|Canopies)\b/.test(`${o.name} ${o.parent?.name || ''}`)) { const g = o.geometry.toNonIndexed(); g.clearGroups(); for (const k of o.geometry.groups) g.addGroup(k.start, k.count, k.materialIndex); o.geometry = g; } });
}

// 조립기: scope(이름, 명소 여부) 안에 put(재질, 도형)으로 모으고 flush 때 재질별로 한 덩어리로 합침
export function createKit({ mats, tinted = new Set(), noShadow = /ground|line|track|pane/ }) {
  const overlays = [], K = { overlays, tint: [1, 1, 1] };
  for (const k of tinted) mats[k].vertexColors = true;
  const scope = (name, highlight) => {
    const root = new THREE.Group(), bins = new Map();
    root.name = name;
    const put = (mat, g, mtx) => {
      if (mtx) g.applyMatrix4(mtx);
      const o = g.index ? g.toNonIndexed() : g;
      if (!o.attributes.uv) o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(o.attributes.position.count * 2), 2));
      if (!o.attributes.normal) o.computeVertexNormals();
      const nr = o.attributes.normal; // 넓이 0 인 면의 법선 0 은 셰이더에서 NaN 이 되어 화면 전체를 검게 만듦
      for (let i = 0; i < nr.count; i++) if (!(Math.abs(nr.getX(i)) + Math.abs(nr.getY(i)) + Math.abs(nr.getZ(i)) > 1e-4)) nr.setXYZ(i, 0, 1, 0);
      if (tinted.has(mat)) { const n = o.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(K.tint, i * 3); o.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      if (!bins.has(mat)) bins.set(mat, []);
      bins.get(mat).push(o);
    };
    const S = { root, put, highlight, flush() {
      for (const [mat, list] of bins) {
        const mesh = new THREE.Mesh(mergeGeometries(list), mats[mat]);
        mesh.name = `${name}_${mat}`;
        mesh.castShadow = !noShadow.test(mat);
        mesh.receiveShadow = true;
        root.add(mesh);
        for (const g of list) g.dispose();
      }
    } };
    overlays.push(S);
    return S;
  };
  const quad = (S, mat, a, b, y0, y1, u0 = 0, u1 = 1, v0 = 0, v1 = 1, yb0 = y0, yb1 = y1) => { // a→b 세로 판 (y는 양 끝 따로)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], y0, a[1], b[0], yb0, b[1], b[0], yb1, b[1], a[0], y0, a[1], b[0], yb1, b[1], a[0], y1, a[1]], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
    S.put(mat, g);
  };
  const cap = (S, mat, q, y) => {
    const v = q.map(([x, z]) => new THREE.Vector2(x, z)), pos = [];
    for (const t of THREE.ShapeUtils.triangulateShape(v, [])) {
      const [a, b, c] = t, s = (v[b].x - v[a].x) * (v[c].y - v[a].y) - (v[c].x - v[a].x) * (v[b].y - v[a].y);
      for (const i of s > 0 ? [a, c, b] : [a, b, c]) pos.push(v[i].x, typeof y === 'function' ? y(v[i].x, v[i].y) : y, v[i].y);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    S.put(mat, g);
  };
  // 바깥 면이 앞이 되도록 도는 방향을 맞춘 뒤 벽을 세움
  const orient = (q) => { let a = 0; q.forEach((p, i) => { const n = q[(i + 1) % q.length]; a += p[0] * n[1] - n[0] * p[1]; }); return a > 0 ? [...q].reverse() : q; };
  const walls = (S, mat, q, y0, y1, bay = BAY, floor = FLOOR, seed = 0) => {
    let d = seed * 3.2 * 3;
    q.forEach((a, i) => {
      const b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) return;
      const u = d / (bay * 8), n = L < bay * 0.8 ? L / bay : Math.round(L / bay);
      quad(S, mat, a, b, y0, y1, u, u + n / 8, seed % 8 / 8, seed % 8 / 8 + (y1 - y0) / (floor * 8));
      d += L;
    });
  };
  const inset = (q, k) => { const c = q.reduce((s, p) => [s[0] + p[0] / q.length, s[1] + p[1] / q.length], [0, 0]); return q.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]); };
  const strip = (S, mat, q, ys, w, vStep) => {
    const pos = [], uv = [], a = offsetLine(q, -w / 2), b = offsetLine(q, w / 2);
    let d = 0;
    for (let i = 1; i < q.length; i++) {
      const L = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]), v0 = d / vStep, v1 = (d + L) / vStep, P = [[a, i - 1, 0, v0], [b, i - 1, 1, v0], [b, i, 1, v1], [a, i - 1, 0, v0], [b, i, 1, v1], [a, i, 0, v1]];
      for (const [s, k, u, v] of P) { pos.push(s[k][0], ys[k], s[k][1]); uv.push(u, v); }
      d += L;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    S.put(mat, g);
  };
  const smooth = (ys, n) => ys.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - n); k <= Math.min(ys.length - 1, i + n); k++) { s += ys[k]; c++; } return s / c; });
  return Object.assign(K, { scope, quad, cap, orient, walls, inset, strip, smooth });
}
