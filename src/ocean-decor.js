import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { anemoneGeo, ball, mergeParts, paint, paintBy, urchinGeo } from './ocean-models.js?v=376';

// 바닥 장식(산호·해초·다시마·바위) 모양. 모두 바닥(y = 0)에서 위로 자라고 크기는 약 1m 입니다.
// 꼭짓점 색은 밝게 두고 인스턴스 색으로 물들입니다.

function hashNoise(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

// 각진 면이 안 보이게 이웃 면과 빛을 부드럽게 이음
function softNormals(geo) {
  const g = geo.clone();
  for (const k of ['uv', 'normal']) g.deleteAttribute(k);
  const m = mergeVertices(g, 1e-3);
  m.computeVertexNormals();
  const out = m.index ? m.toNonIndexed() : m;
  geo.dispose();
  return out;
}
// 가지 끝처럼 새로 자라는 곳은 희끗하게: 꼭짓점 색을 1 보다 크게 두면 셰이더(DETAIL_COLOR)가 밝은 색으로 섞음
function tips(geo, fn) {
  const p = geo.attributes.position;
  const c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const k = fn(p.getX(i), p.getY(i), p.getZ(i));
    if (k > 0) c.setXYZ(i, 1 + k, 1 + k, 1 + k);
  }
  return geo;
}

// 사슴뿔 산호: 위로 휘며 갈라지는 가지, 끝은 희고 뾰족
export function staghornGeo() {
  const parts = [];
  const up = new THREE.Vector3(0, 1, 0);
  const seg = (from, dir, len, r0, r1, base, top) => {
    const g = new THREE.CylinderGeometry(r1, r0, len, 6, 1, true);
    g.translate(0, len / 2, 0);
    const a = new THREE.Color(base);
    const b = new THREE.Color(top);
    const painted = paintBy(g, (x, y) => (y > len / 2 ? b : a));
    painted.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    painted.translate(from.x, from.y, from.z);
    return painted;
  };
  const shade = ['#ffffff', '#ececec', '#cfcfcf', '#9f9f9f', '#777777'];
  const grow = (from, dir, len, r, depth, key) => {
    const end = from.clone().addScaledVector(dir, len);
    parts.push(seg(from, dir, len, r, r * 0.78, shade[depth + 1], shade[depth]));
    if (depth === 0) {
      parts.push(tips(seg(end, dir, len * 0.3, r * 0.78, r * 0.1, '#ffffff', '#ffffff'), () => 1));
      return;
    }
    for (let i = 0; i < 2; i++) {
      const d = dir.clone();
      const a = hashNoise(key, i, depth) * 6.28;
      d.x += Math.cos(a + i * 3.1) * 0.55;
      d.z += Math.sin(a + i * 3.1) * 0.55;
      d.y += 0.28;
      grow(end, d.normalize(), len * (0.72 + hashNoise(key, depth, i) * 0.22), r * 0.76, depth - 1, key * 2 + i + 1);
    }
  };
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    grow(new THREE.Vector3(Math.cos(a) * 0.04, -0.04, Math.sin(a) * 0.04), new THREE.Vector3(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6).normalize(), 0.3, 0.052, 2, i + 1);
  }
  return mergeParts(parts);
}

// 콜리플라워 산호: 둥근 몸에 굵은 혹이 오돌토돌 솟음
export function clumpGeo(detail = 5) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const K = 26;
  const knobs = Array.from({ length: K }, (_, i) => {
    const y = 1 - (i + 0.5) * (1.5 / K);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    return new THREE.Vector3(Math.cos(i * 2.4) * r, y, Math.sin(i * 2.4) * r);
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let best = -1;
    let k = 0;
    knobs.forEach((n, j) => {
      const d = v.dot(n);
      if (d > best) {
        best = d;
        k = j;
      }
    });
    const lump = THREE.MathUtils.smoothstep(best, 0.86, 0.985);
    const r = 0.27 + lump * (0.07 + hashNoise(k, 3, 1) * 0.05);
    p.setXYZ(i, v.x * r * 1.12, 0.1 + v.y * r * 0.95, v.z * r * 1.12);
  }
  return paintBy(softNormals(g), (x, y, z) => {
    const r = Math.hypot(x / 1.12, (y - 0.1) / 0.95, z / 1.12);
    const k = THREE.MathUtils.clamp((r - 0.26) / 0.09, 0, 1) * 0.6 + 0.4;
    return new THREE.Color().setScalar(k * THREE.MathUtils.smoothstep(y, -0.15, 0.2));
  });
}

// 손가락 산호: 굵고 짧은 가지 다발
export function fingerGeo() {
  const parts = [];
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const out = 0.07 * Math.sqrt(i);
    const h = 0.42 - out * 0.7 + hashNoise(i, 3, 2) * 0.16;
    const r = 0.042 + hashNoise(i, 5, 5) * 0.018;
    const g = new THREE.LatheGeometry([[r * 0.9, 0], [r * 1.05, h * 0.5], [r * 1.15, h * 0.84], [r * 0.75, h * 0.97], [0, h]].map(([x, y]) => new THREE.Vector2(x, y)), 7);
    const lean = 0.25 + out * 1.6;
    const p = paintBy(g, (x, y) => (y > h * 0.6 ? '#ffffff' : y > h * 0.3 ? '#bdbdbd' : '#666666'));
    tips(p, (x, y) => (y > h * 0.93 ? 0.75 : 0));
    p.rotateZ(-lean * 0.7);
    p.rotateY(-a);
    p.translate(Math.cos(a) * out, -0.02, Math.sin(a) * out);
    parts.push(p);
  }
  return mergeParts(parts);
}

// 양배추 산호: 얇은 접시가 겹겹이 말려 올라감
export function cabbageGeo() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const R = 0.44 - i * 0.045;
    const g = new THREE.PlaneGeometry(1, 1, 10, 3);
    const p = g.attributes.position;
    const arc = 2.1 + hashNoise(i, 1, 8) * 0.8;
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k) + 0.5;
      const v = p.getY(k) + 0.5;
      const a = (u - 0.5) * arc;
      const edge = Math.sin(u * Math.PI);
      const r = 0.05 + v * R * (0.72 + 0.28 * edge);
      const wave = Math.sin(u * 13 + i * 2) * 0.028 * v;
      p.setXYZ(k, Math.cos(a) * r, 0.03 + i * 0.035 + v * v * (0.17 + i * 0.045) + wave, Math.sin(a) * r);
    }
    const soft = softNormals(g);
    const c = paintBy(soft, (x, y, z) => {
      const d = Math.hypot(x, z) / R;
      return d > 0.7 ? '#ffffff' : d > 0.4 ? '#c4c4c4' : '#777777';
    });
    tips(c, (x, y, z) => (Math.hypot(x, z) > R * 0.97 ? 0.8 : 0));
    c.rotateY(i * 2.4);
    parts.push(c);
  }
  return mergeParts(parts);
}

// 뇌 산호: 둥근 바위에 구불구불한 홈
export function brainGeo() {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const groove = Math.sin(v.x * 9 + Math.sin(v.z * 7) * 2.2) * Math.sin(v.z * 8 + Math.sin(v.x * 6) * 2);
    v.multiplyScalar(1 + groove * 0.05);
    p.setXYZ(i, v.x * 0.6, Math.max(-0.1, v.y) * 0.42, v.z * 0.6);
  }
  return paintBy(softNormals(g), (x, y) => (y > 0.2 ? '#ffffff' : y > 0.05 ? '#d0d0d0' : '#8a8a8a'));
}

// 탁자 산호: 짧은 기둥 위 넓은 판. 잔가지가 촘촘히 돋은 윗면, 어두운 아랫면, 물결치는 가장자리
export function tableGeo() {
  const sheet = (lift, down) => {
    const g = new THREE.RingGeometry(0.02, 1, 40, 7);
    g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const r = Math.hypot(x, z);
      const a = Math.atan2(z, x);
      const rim = 0.72 * (1 + Math.sin(a * 3 + 1) * 0.07 + Math.sin(a * 11) * 0.03);
      const y = r * r * 0.12 + (down ? -0.06 * (1 - r) : Math.sin(a * 17 + r * 9) * 0.012 * r) + Math.sin(a * 5) * 0.025 * r * r;
      p.setXYZ(i, x * rim, y + lift, z * rim);
    }
    const soft = softNormals(g);
    if (down) return paintBy(soft, (x, y, z) => (Math.hypot(x, z) > 0.5 ? '#b5b5b5' : '#8c8c8c'));
    return tips(
      paintBy(soft, (x, y, z) => (hashNoise(Math.round(x * 14), 1, Math.round(z * 14)) > 0.5 ? '#ffffff' : '#c2c2c2')),
      (x, y, z) => THREE.MathUtils.smoothstep(Math.hypot(x, z), 0.6, 0.72) * 0.7
    );
  };
  return mergeParts([paint(new THREE.CylinderGeometry(0.1, 0.17, 0.46, 9, 1, true), '#a0a0a0', { pos: [0, 0.22, 0] }), sheet(0.47, false), sheet(0.455, true)]);
}

// 부채 산호: 그물 무늬 그림을 붙인 판
export function fanTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  const nodes = [];
  const branch = (x, y, a, len, w, depth) => {
    const x2 = x + Math.cos(a) * len;
    const y2 = y + Math.sin(a) * len;
    const mx = (x + x2) / 2 + Math.sin(a) * len * 0.08;
    const my = (y + y2) / 2 - Math.cos(a) * len * 0.08;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();
    if (depth < 6) nodes.push([mx, my], [x2, y2]);
    if (depth > 0) {
      const s = 0.27 + Math.random() * 0.16;
      branch(x2, y2, a - s, len * (0.78 + Math.random() * 0.1), Math.max(2.4, w * 0.7), depth - 1);
      branch(x2, y2, a + s, len * (0.78 + Math.random() * 0.1), Math.max(2.4, w * 0.7), depth - 1);
    }
  };
  branch(S / 2, S, -Math.PI / 2, 82, 17, 7);
  // 가까운 가지끼리 가는 그물로 이음 (가지가 없는 바깥으로는 안 나감)
  ctx.lineWidth = 2;
  for (const [x, y] of nodes) {
    let links = 0;
    for (let k = 0; k < 40 && links < 3; k++) {
      const [u, v] = nodes[Math.floor(Math.random() * nodes.length)];
      const d = Math.hypot(u - x, v - y);
      if (d < 6 || d > 34) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      ctx.stroke();
      links++;
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function fanGeo() {
  const g = new THREE.PlaneGeometry(1.5, 1.5, 4, 4);
  g.translate(0, 0.73, 0);
  return g;
}

// 면은 적어도 빛은 둥글게 받는 작은 공
function roundIco() {
  const g = new THREE.IcosahedronGeometry(1, 0);
  g.setAttribute('normal', g.attributes.position.clone());
  return g;
}

// 연산호: 반투명 줄기 위에 꽃송이처럼 몽글몽글한 폴립
export function softCoralGeo() {
  const parts = [paint(new THREE.CylinderGeometry(0.06, 0.12, 0.4, 8), '#d8d0d0', { pos: [0, 0.2, 0] })];
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * Math.PI * 2 + 0.4;
    const dir = new THREE.Vector3(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6).normalize();
    const g = new THREE.CylinderGeometry(0.025, 0.05, 0.32, 6);
    g.translate(0, 0.16, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(0, 0.36, 0);
    parts.push(paint(g, '#efefef'));
    const tip = new THREE.Vector3(0, 0.36, 0).addScaledVector(dir, 0.32);
    for (let k = 0; k < 10; k++) {
      const r = 0.035 + hashNoise(b, k, 1) * 0.04;
      parts.push(
        paint(roundIco(), k % 3 ? '#ffffff' : '#c9c9c9', {
          pos: [tip.x + (hashNoise(k, b, 2) - 0.5) * 0.28, tip.y + (hashNoise(b, k, 3) - 0.3) * 0.22, tip.z + (hashNoise(k, b, 4) - 0.5) * 0.28],
          scale: [r, r, r]
        })
      );
    }
  }
  return mergeParts(parts);
}

// 관 해면: 속이 빈 관 여러 개
export function spongeGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const h = 0.45 + i * 0.17;
    const a = i * 1.9;
    parts.push(
      paint(new THREE.CylinderGeometry(0.09, 0.07, h, 12, 1, true), '#ffffff', { pos: [Math.cos(a) * 0.12, h / 2, Math.sin(a) * 0.12], rot: [Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15] })
    );
    parts.push(paint(new THREE.TorusGeometry(0.085, 0.016, 5, 12), '#ffffff', { pos: [Math.cos(a) * 0.12 - Math.cos(a) * 0.075 * h, h * 0.995, Math.sin(a) * 0.12 + Math.sin(a) * 0.075 * h], rot: [Math.PI / 2 + Math.sin(a) * 0.15, Math.cos(a) * -0.15, 0] }));
    parts.push(paint(new THREE.CircleGeometry(0.075, 12), '#2e2e2e', { pos: [Math.cos(a) * 0.12, h - 0.04, Math.sin(a) * 0.12], rot: [-Math.PI / 2, 0, 0] }));
  }
  return mergeParts(parts);
}

// 해초: 가늘고 긴 잎이 저마다 다르게 휜 포기
export function grassGeo(lite = false) {
  const parts = [];
  const n = lite ? 5 : 9;
  for (let i = 0; i < n; i++) {
    const h = 0.35 + hashNoise(i, 1, 1) * 0.55;
    const g = blade(0.032, h, { bend: 0.15 + hashNoise(i, 5, 2) * 0.35, segs: lite ? 2 : 4, taper: 0.75 });
    g.rotateY(i * 2.4);
    g.translate((hashNoise(i, 3, 3) - 0.5) * 0.12, 0, (hashNoise(i, 4, 4) - 0.5) * 0.12);
    parts.push(g);
  }
  return mergeParts(parts);
}

// 우뭇가사리·돌가사리 같은 붉은 해조류: 납작한 줄기가 부채처럼 거듭 갈라짐
export function redAlgaeGeo(lite = false) {
  const parts = [];
  const grow = (from, angle, turn, len, w, depth, key) => {
    const g = blade(w, len, { segs: 2, bend: 0.12, taper: 0.7 });
    g.rotateZ(angle);
    g.rotateY(turn);
    g.translate(from.x, from.y, from.z);
    parts.push(g);
    if (!depth) return;
    const end = new THREE.Vector3(0, len * 0.92, len * 0.1).applyAxisAngle(new THREE.Vector3(0, 0, 1), angle).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(from);
    for (const sd of [-1, 1]) grow(end, angle + sd * (0.3 + hashNoise(key, depth, sd) * 0.35), turn + sd * 0.2, len * 0.78, w * 0.8, depth - 1, key * 2 + sd);
  };
  const n = lite ? 3 : 6;
  for (let i = 0; i < n; i++) grow(new THREE.Vector3((hashNoise(i, 2, 1) - 0.5) * 0.08, 0, (hashNoise(i, 3, 1) - 0.5) * 0.08), (hashNoise(i, 4, 4) - 0.5) * 0.9, i * 1.1, 0.17, 0.035, lite ? 1 : 2, i + 3);
  return mergeParts(parts);
}

// 붙은 높이 표시: 셰이더가 키를 늘릴 때 잎 모양은 그대로 두게 함 (stem 은 y 그대로 늘어남)
function anchored(geo, y = null) {
  const p = geo.attributes.position;
  const a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) a[i] = y === null ? p.getY(i) : y;
  geo.setAttribute('aAnchor', new THREE.BufferAttribute(a, 1));
  return geo;
}

// 자이언트 켈프: 높이 1 로 만들고 인스턴스에서 물 깊이만큼 늘림.
// 구불구불한 줄기마다 공기주머니가 달린 길고 주름진 잎이 어긋나게 나고, 꼭대기 잎은 수면에 누워 퍼짐
export function kelpGeo(lite = false) {
  const parts = [];
  const stems = lite ? 1 : 2;
  for (let s = 0; s < stems; s++) {
    const at = (y) => [Math.sin(y * 6 + s * 2.6) * 0.22 * y + s * 0.4 * y, Math.cos(y * 4.7 + s * 1.7) * 0.22 * y - s * 0.28 * y];
    const stem = new THREE.CylinderGeometry(0.006, 0.011, 1, lite ? 3 : 4, lite ? 10 : 18, true);
    stem.translate(0, 0.5, 0);
    const p = stem.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = at(p.getY(i));
      p.setX(i, p.getX(i) + x);
      p.setZ(i, p.getZ(i) + z);
    }
    parts.push(anchored(paint(stem, '#9c8a52')));
    const n = lite ? 30 : 38;
    for (let i = 0; i < n; i++) {
      const y = 0.05 + ((i + s * 0.5) / n) * 0.93;
      const [x, z] = at(y);
      const turn = i * 2.4 + s;
      const L = (0.46 + hashNoise(i, s, 4) * 0.34) * (0.7 + y * 0.5);
      const g = blade(0.12, L, { segs: lite ? 3 : 4, bend: 0.5 + hashNoise(i, s, 7) * 0.4, ripple: 0.16, taper: 0.3, tip: '#ffffff', base: '#c9b98a' });
      g.rotateX(0.95 + hashNoise(i, s, 9) * 0.35);
      g.translate(0, 0, 0.045);
      g.rotateY(turn);
      g.translate(x, y, z);
      parts.push(anchored(g, y));
      if (!lite) {
        const b = paint(roundIco(), '#e8d9a0', { scale: [0.014, 0.014, 0.034], pos: [0, 0, 0.032] });
        b.rotateY(turn);
        b.translate(x, y, z);
        parts.push(anchored(b, y));
      }
    }
    // 수면에 누운 잎
    const top = lite ? 6 : 10;
    for (let i = 0; i < top; i++) {
      const [x, z] = at(0.985);
      // 물살에 한쪽으로 쓸려 겹쳐 누움
      const y = 0.985 - hashNoise(i, s, 13) * 0.02;
      const g = blade(0.13, 0.6 + hashNoise(i, s, 11) * 0.9, { segs: 4, bend: 0.25, ripple: 0.22, taper: 0.35, base: '#d8c890' });
      g.rotateX(1.25 + hashNoise(i, s, 12) * 0.35);
      g.rotateY((hashNoise(i, s, 14) - 0.5) * 2.4 + s * 0.4);
      g.translate(x, y, z);
      parts.push(anchored(g, y));
    }
  }
  return mergeParts(parts);
}

// 감태: 굵은 자루 끝에서 톱니 모양으로 갈라진 두꺼운 잎이 우산처럼 늘어짐 (독도·제주 바위)
export function eckloniaGeo(lite = false) {
  const parts = [paint(new THREE.CylinderGeometry(0.014, 0.024, 0.36, 6, 3), '#a08a5a', { pos: [0, 0.17, 0] })];
  for (let k = 0; k < 6; k++) parts.push(paint(new THREE.CylinderGeometry(0.005, 0.009, 0.12, 4), '#8a7a50', { pos: [Math.cos(k) * 0.035, 0.02, Math.sin(k) * 0.035], rot: [Math.sin(k) * 0.9, 0, -Math.cos(k) * 0.9] }));
  const n = lite ? 7 : 11;
  for (let i = 0; i < n; i++) {
    const L = 0.4 + hashNoise(i, 2, 6) * 0.25;
    const tilt = 0.2 + (i / n) * 0.7 + hashNoise(i, 9, 9) * 0.25;
    const lobes = [blade(0.11, L, { segs: lite ? 3 : 7, bend: 0.9, ripple: 0.18, taper: 0.5 })];
    // 가장자리 곁잎
    for (let k = 0; k < (lite ? 2 : 4); k++) {
      const t = 0.25 + k * 0.17;
      for (const sd of [-1, 1]) {
        const g = blade(0.035, L * 0.3, { segs: 2, bend: 0.2, taper: 0.7 });
        g.rotateZ(-sd * 1.0);
        g.translate(sd * 0.025, t * L, 0.9 * t * t * L);
        lobes.push(g);
      }
    }
    for (const g of lobes) {
      g.rotateX(tilt);
      g.rotateY(i * 2.4);
      g.translate(0, 0.34, 0);
      parts.push(g);
    }
  }
  return mergeParts(parts);
}

// 울퉁불퉁한 바위: 깎인 면과 모서리
export function rockGeo(detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail === 3 ? 5 : 3);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const cuts = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(hashNoise(i, 1, 3) - 0.5, hashNoise(i, 2, 5) - 0.35, hashNoise(i, 4, 7) - 0.5).normalize());
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let r = 1 + Math.sin(v.x * 3.1 + v.y * 2) * Math.cos(v.z * 2.7 - v.x) * 0.16;
    cuts.forEach((n, k) => {
      const reach = 0.74 + hashNoise(k, 8, 2) * 0.2;
      const d = v.dot(n);
      if (d * r > reach) r = THREE.MathUtils.lerp(r, reach / d, 0.85); // 평평하게 깎임
    });
    r += Math.sin(v.x * 9 + v.z * 8) * Math.sin(v.y * 10 + v.x * 3) * 0.025;
    p.setXYZ(i, v.x * r, v.y * r * 0.72, v.z * r);
  }
  return paintBy(softNormals(g), (x, y, z, ny) => (ny < -0.1 ? '#8a8a8a' : '#ffffff'));
}

// 불가사리
export function starGeo() {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 ? 0.07 : 0.2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  return paint(g, '#ffffff');
}

// ---------- 바다 식물(해초·해조류) ----------
// 잎 한 장: 아래가 좁고 끝이 둥근 띠. bend(앞으로 휘는 정도), ripple(가장자리 물결)
function blade(w, h, { segs = 8, bend = 0.25, ripple = 0, taper = 0.35, tip = '#ffffff', base = '#bdbdbd' } = {}) {
  const g = new THREE.PlaneGeometry(w, h, 2, segs);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) + h / 2) / h; // 0 아래 ~ 1 끝
    const x = p.getX(i);
    // 아래는 좁게, 가운데 넓게, 끝은 둥글게 모아짐
    const wk = (taper + (1 - taper) * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5)) * (t > 0.85 ? Math.sqrt(Math.max(0, (1 - t) / 0.15)) * 0.8 + 0.2 : 1);
    const edge = Math.abs(x) / (w / 2);
    const wave = ripple * edge * Math.sin(t * 22 + Math.sign(x) * 1.3) * w;
    p.setXYZ(i, x * wk, t * h, wave + bend * t * t * h);
  }
  g.computeVertexNormals();
  return paintBy(g, (x, y) => (y > h * 0.7 ? tip : y > h * 0.3 ? '#e2e2e2' : base));
}

// 잘피(거머리말)·거북말 풀밭: 넓적한 띠 잎이 한 포기에 여러 장
export function seagrassGeo() {
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const h = 0.45 + hashNoise(i, 5, 1) * 0.5;
    const a = i * 0.9 + hashNoise(i, 1, 9);
    parts.push(
      blade(0.03 + hashNoise(i, 7, 2) * 0.014, h, { bend: 0.14 + hashNoise(i, 2, 7) * 0.34, segs: 7, taper: 0.85, tip: '#fff6d8', base: '#8f9a86' }).applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3((hashNoise(i, 3, 3) - 0.5) * 0.2, 0, (hashNoise(i, 4, 4) - 0.5) * 0.2),
          new THREE.Quaternion().setFromEuler(new THREE.Euler((hashNoise(i, 6, 6) - 0.5) * 0.3, a, 0)),
          new THREE.Vector3(1, 1, 1)
        )
      )
    );
  }
  return mergeParts(parts);
}

// 미역: 가운데 줄기(중륵) 양옆으로 넓은 잎이 깃털처럼 갈라지고 가장자리가 물결침
export function wakameGeo() {
  const parts = [paint(new THREE.CylinderGeometry(0.012, 0.02, 1, 5, 6), '#bdbdbd', { pos: [0, 0.5, 0] })];
  for (let i = 0; i < 9; i++) {
    const y = 0.18 + i * 0.085;
    const len = 0.34 * Math.sin(((i + 1) / 10) * Math.PI) + 0.08;
    for (const side of [1, -1]) {
      const g = blade(0.1, len, { segs: 5, bend: 0.1, ripple: 0.35, taper: 0.5 });
      g.rotateZ(-side * (Math.PI / 2 - 0.5));
      g.rotateY(hashNoise(i, side, 2) * 0.4);
      g.translate(0, y, 0);
      parts.push(g);
    }
  }
  // 아래쪽 주름진 포자엽(미역귀)
  for (let k = 0; k < 6; k++) {
    const g = blade(0.06, 0.12, { segs: 3, ripple: 0.6, bend: 0.2 });
    g.rotateY(k * 1.05);
    g.translate(0, 0.02, 0);
    parts.push(g);
  }
  return mergeParts(parts);
}

// 모자반: 갈색 줄기에 작은 잎과 동글동글한 공기주머니가 줄줄이 (물에 떠서 똑바로 섬)
export function sargassumGeo() {
  const parts = [];
  for (let s = 0; s < 3; s++) {
    const a = s * 2.1;
    const lean = new THREE.Vector3(Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18).normalize();
    const H = 0.8 + s * 0.12;
    const stem = new THREE.CylinderGeometry(0.008, 0.014, H, 4, 6);
    stem.translate(0, H / 2, 0);
    stem.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean));
    parts.push(paint(stem, '#a8a8a8'));
    for (let i = 0; i < 14; i++) {
      const t = 0.12 + (i / 14) * 0.85;
      const at = lean.clone().multiplyScalar(t * H);
      const ang = i * 2.4 + s;
      const leaf = blade(0.035, 0.11, { segs: 2, bend: 0.1, taper: 0.4 });
      leaf.rotateZ(-0.9);
      leaf.rotateY(ang);
      leaf.translate(at.x, at.y, at.z);
      parts.push(leaf);
      if (i % 2 === 0) {
        const r = 0.016;
        parts.push(paint(new THREE.IcosahedronGeometry(1, 0), '#ffffff', { pos: [at.x + Math.cos(ang + 1) * 0.04, at.y + 0.02, at.z + Math.sin(ang + 1) * 0.04], scale: [r, r, r] }));
      }
    }
  }
  return mergeParts(parts);
}

// 파래(갈파래·바다상추): 바위에 붙은 둥글고 주름진 얇은 잎 다발 (바다이구아나가 뜯어 먹는 것)
function ruffleLeaf(w, h, ruffle, lean) {
  const g = new THREE.PlaneGeometry(1, 1, 8, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2; // -1 ~ 1
    const t = p.getY(i) + 0.5; // 0 아래 ~ 1 위
    // 아래 꼭지에서 둥글게 넓어지는 달걀 모양
    const half = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62 + 0.25) * Math.sqrt(Math.max(0.02, 1 - Math.max(0, t - 0.55) ** 2 * 3.2));
    const x = u * half * w * 0.5;
    const edge = Math.abs(u) * t;
    const z = Math.sin(u * 7 + t * 9) * ruffle * edge * w + lean * t * t * h;
    p.setXYZ(i, x, t * h, z);
  }
  g.computeVertexNormals();
  return paintBy(g, (x, y) => (y > h * 0.6 ? '#ffffff' : y > h * 0.25 ? '#e4e4e4' : '#c4c4c4'));
}
export function ulvaGeo() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const h = 0.16 + hashNoise(i, 8, 2) * 0.14;
    const g = ruffleLeaf(0.2 + hashNoise(i, 1, 5) * 0.08, h, 0.12, 0.35 + hashNoise(i, 7, 7) * 0.3);
    g.rotateY(i * 1.05 + hashNoise(i, 2, 1));
    g.translate((hashNoise(i, 3, 1) - 0.5) * 0.1, 0, (hashNoise(i, 4, 1) - 0.5) * 0.1);
    parts.push(g);
  }
  return mergeParts(parts);
}

// 할리메다(동전 해조): 납작한 동전 마디가 줄줄이 이어져 선인장처럼 갈라짐
export function halimedaGeo() {
  const parts = [];
  const disc = new THREE.CylinderGeometry(1, 1, 0.25, 9);
  const grow = (pos, dir, depth, size) => {
    let p = pos.clone();
    const n = 3;
    for (let k = 0; k < n; k++) {
      const r = size * (1 - k * 0.05);
      p = p.clone().addScaledVector(dir, r * 1.7);
      const g = disc.clone();
      g.scale(r, r, r);
      g.rotateX(Math.PI / 2);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      g.translate(p.x, p.y, p.z);
      parts.push(paint(g, k % 2 ? '#e8e8e8' : '#ffffff'));
    }
    if (depth <= 0) return;
    for (const sd of [-1, 1]) {
      const d = dir.clone().applyAxisAngle(new THREE.Vector3(Math.cos(depth), 0, Math.sin(depth)), sd * 0.55).normalize();
      grow(p, d, depth - 1, size * 0.9);
    }
  };
  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 2, 0.045);
  disc.dispose();
  return mergeParts(parts);
}

// 공작꼬리말(파디나): 짧은 꼭지 위로 둥근 부채가 서고 가장자리가 안쪽으로 말림, 동심원 줄무늬
export function padinaGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const R = 0.17 + hashNoise(i, 2, 3) * 0.08;
    const g = new THREE.PlaneGeometry(1, 1, 10, 8);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const a = p.getX(k) * Math.PI * 0.85; // 부채 펼친 각도
      const rr = (p.getY(k) + 0.5) * R; // 꼭지에서 바깥까지
      // 부채를 세우고, 바깥 가장자리일수록 앞쪽으로 말려 깔때기처럼
      const curl = (rr / R) ** 2 * 0.55;
      const x = Math.sin(a) * rr * (1 - curl * 0.35);
      const y = Math.cos(a) * rr * 0.9 + 0.03;
      const z = curl * R * (0.6 + Math.cos(a) * 0.4) + Math.sin(a * 6) * 0.004;
      p.setXYZ(k, x, Math.max(0.01, y), z);
    }
    g.computeVertexNormals();
    g.rotateY(i * 1.6 + hashNoise(i, 1, 1));
    g.translate((hashNoise(i, 5, 1) - 0.5) * 0.14, 0, (hashNoise(i, 6, 1) - 0.5) * 0.14);
    parts.push(
      paintBy(g, (x, y, z) => {
        const band = Math.sin(Math.hypot(x, y, z) * 120);
        return band > 0.6 ? '#bcbcbc' : band < -0.85 ? '#f3f3f3' : '#ffffff';
      })
    );
  }
  return mergeParts(parts);
}

// 바다포도(우미부도): 바닥을 기는 줄기에서 꼿꼿한 줄기가 서고, 알알이 포도알
export function caulerpaGeo() {
  const parts = [];
  const runner = new THREE.CylinderGeometry(0.008, 0.008, 0.5, 4);
  runner.rotateZ(Math.PI / 2);
  runner.translate(0, 0.01, 0);
  parts.push(paint(runner, '#bdbdbd'));
  const grape = roundIco(); // 1cm 알맹이라 면은 적게, 빛만 둥글게
  for (let s = 0; s < 6; s++) {
    const x = -0.22 + s * 0.09;
    const h = 0.12 + hashNoise(s, 3, 3) * 0.12;
    const stem = new THREE.CylinderGeometry(0.006, 0.008, h, 4);
    stem.translate(x, h / 2, 0);
    parts.push(paint(stem, '#d0d0d0'));
    for (let k = 0; k < 16; k++) {
      const y = 0.03 + (k / 16) * h;
      const a = k * 2.3 + s;
      const r = 0.011;
      parts.push(paint(grape.clone(), '#ffffff', { pos: [x + Math.cos(a) * 0.014, y, Math.sin(a) * 0.014], scale: [r, r, r] }));
    }
  }
  grape.dispose();
  return mergeParts(parts);
}

export { anemoneGeo, urchinGeo };

// ---------------------------------------------------------------- 남극·강
// 빙산: 물 위는 눈처럼 하얗고, 물속은 파랗게 비치며 물결이 깎아 낸 골이 파임. y = 0 이 수면
export function icebergGeo(seed = 1, lite = false) {
  const g = new THREE.IcosahedronGeometry(1, lite ? 9 : 16);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const n3 = (x, y, z) => Math.sin(x * 1.7 + seed) * Math.cos(y * 1.3 - seed * 2) + Math.sin(z * 1.9 + x * 0.8 + seed * 3);
  const cuts = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(hashNoise(i, seed, 3) - 0.5, (hashNoise(i, 2, seed) - 0.3) * 0.8, hashNoise(seed, 4, i) - 0.5).normalize());
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let r = 1 + n3(v.x * 1.4, v.y * 1.4, v.z * 1.4) * 0.12;
    cuts.forEach((c, k) => {
      const reach = 0.72 + hashNoise(k, seed, 9) * 0.2;
      const d = v.dot(c);
      if (d * r > reach) r = THREE.MathUtils.lerp(r, reach / d, 0.8);
    });
    // 위쪽 1/4 만 물 위. 물속은 부드러운 조개 자국(스캘럽)
    const y = v.y * r;
    const top = y > 0.45;
    r += (top ? Math.abs(Math.sin(v.x * 9 + v.z * 7 + seed)) * 0.05 : (Math.sin(v.x * 13 + seed) * Math.sin(v.y * 15) * Math.sin(v.z * 13 - seed)) * 0.035);
    p.setXYZ(i, v.x * r, (v.y * r - 0.45) * (top ? 0.75 : 0.9), v.z * r);
  }
  const white = new THREE.Color('#ffffff');
  const blue = new THREE.Color('#b8e4f4');
  const deep = new THREE.Color('#5fb4d6');
  const c = new THREE.Color();
  return paintBy(softNormals(g), (x, y, z) => {
    if (y > -0.02) return white;
    c.lerpColors(blue, deep, Math.min(1, -y * 0.9));
    return c.clone().offsetHSL(0, 0, Math.sin(y * 26 + x * 3) * 0.025); // 눈이 쌓이던 층무늬
  });
}
// 떠다니는 얼음판
export function floeGeo() {
  const n = 9;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const r = 0.78 + hashNoise(i, 6, 2) * 0.34;
    return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -0.17, 0);
  return paintBy(g.index ? g.toNonIndexed() : g, (x, y) => (y > 0.02 ? '#ffffff' : '#c4e8f5'));
}
// 강자갈: 물에 닳아 동글납작
export function pebbleGeo() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + 0.12 * Math.sin(p.getZ(i) * 2)), p.getY(i) * 0.5, p.getZ(i) * 0.82);
  return paintBy(softNormals(g), (x, y) => (y < -0.1 ? '#9a9a9a' : '#ffffff'));
}
// 갈대: 긴 잎과 부드러운 이삭 (물가, 높이 약 2.4m)
export function reedGeo(lite = false) {
  const parts = [];
  for (let i = 0; i < (lite ? 5 : 8); i++) {
    const a = i * 2.4;
    const h = 1.8 + hashNoise(i, 1, 1) * 0.8;
    const x = Math.cos(a) * 0.12 * Math.sqrt(i);
    const z = Math.sin(a) * 0.12 * Math.sqrt(i);
    const lean = (hashNoise(i, 3, 3) - 0.5) * 0.25;
    parts.push(paint(new THREE.CylinderGeometry(0.008, 0.014, h, 4, 3), '#c9c08a', { pos: [x, h / 2, z], rot: [lean * 0.5, 0, 0] }));
    parts.push(paint(ball(6, 6), '#e6d3b0', { pos: [x, h + 0.12, z + lean * h * 0.5], scale: [0.035, 0.2, 0.035], rot: [lean, 0, 0.12] }));
    for (let k = 0; k < 4; k++) {
      const b = blade(0.035, 0.75, { segs: 4, bend: 0.7, taper: 0.8, tip: '#9cbf5a', base: '#6f9a3f' });
      b.rotateX(0.3);
      b.rotateY(a + k * 1.9);
      b.translate(x, h * (0.25 + k * 0.17), z);
      parts.push(b);
    }
  }
  return mergeParts(parts);
}
// 파피루스: 세모난 줄기 끝에 실 같은 잎이 우산처럼 (높이 약 3.4m)
export function papyrusGeo(lite = false) {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    const h = 2.6 + hashNoise(i, 2, 5) * 1.1;
    const x = Math.cos(a) * 0.16 * Math.sqrt(i);
    const z = Math.sin(a) * 0.16 * Math.sqrt(i);
    parts.push(paint(new THREE.CylinderGeometry(0.014, 0.026, h, 3, 1), '#6f9a45', { pos: [x, h / 2, z] }));
    const n = lite ? 14 : 26;
    for (let k = 0; k < n; k++) {
      const b = blade(0.012, 0.42 + hashNoise(k, i, 1) * 0.12, { segs: 4, bend: 0.8, taper: 1, tip: '#b7cf6a', base: '#7fae4a' });
      b.rotateX(0.25 + hashNoise(k, 4, i) * 0.55);
      b.rotateY(k * 2.4);
      b.translate(x, h, z);
      parts.push(b);
    }
  }
  return mergeParts(parts);
}
// 물에 잠긴 아마존 나무: 밑동이 판자처럼 넓게 퍼진 뿌리. y = 0 바닥, 높이 1 을 늘려 씀(가지는 따로)
export function trunkGeo(lite = false) {
  const g = new THREE.CylinderGeometry(1, 1, 1, lite ? 16 : 30, 26, true);
  g.translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const flare = Math.pow(Math.max(0, 1 - y / 0.24), 2.2);
    const wing = Math.pow(Math.max(0, Math.cos(a * 2.5 + 0.4) ** 2), 3);
    const r = 0.62 - y * 0.16 + flare * (0.35 + wing * 1.7) + Math.sin(a * 9 + y * 5) * 0.025 + Math.sin(y * 31 + a * 3) * 0.012;
    p.setXYZ(i, Math.cos(a) * r + Math.sin(y * 4) * 0.12, y, Math.sin(a) * r);
  }
  g.computeVertexNormals();
  return paintBy(g, (x, y) => (y < 0.3 ? '#a8a08a' : '#ffffff'));
}
// 나무 갓: 물 위로 고개를 내밀면 보이는 잎 덩어리
export function canopyGeo() {
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.75 * Math.sqrt(i / 9);
    const s = 0.42 + hashNoise(i, 1, 8) * 0.2;
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const q = 1 + Math.sin(p.getX(k) * 7 + i) * Math.sin(p.getY(k) * 6) * Math.sin(p.getZ(k) * 7) * 0.22;
      p.setXYZ(k, p.getX(k) * q, p.getY(k) * q, p.getZ(k) * q);
    }
    parts.push(paintBy(softNormals(g), (x, y) => (y < -0.2 ? '#7a8a5a' : '#ffffff'), { pos: [Math.cos(a) * r, (1 - r) * 0.35 + hashNoise(i, 7, 1) * 0.15, Math.sin(a) * r], scale: [s, s * 0.55, s] }));
  }
  return mergeParts(parts);
}
// 빅토리아수련: 가장자리가 접시처럼 선 큰 잎. 아래쪽은 붉고 잎맥이 굵음. y = 0 수면
export function lilyPadGeo() {
  const g = new THREE.CircleGeometry(1, 40, 0, Math.PI * 2);
  g.rotateX(-Math.PI / 2);
  const rim = new THREE.CylinderGeometry(1.0, 0.985, 0.12, 40, 1, true);
  rim.translate(0, 0.045, 0);
  const parts = [paint(g, '#8fc25a', { pos: [0, 0.03, 0] }), paint(rim, '#b8664e')];
  const under = new THREE.CircleGeometry(0.99, 40);
  under.rotateX(Math.PI / 2);
  parts.push(paint(under, '#a85a55', { pos: [0, -0.05, 0] }));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rib = new THREE.BoxGeometry(0.93, 0.045, 0.022);
    rib.translate(0.48, -0.068, 0);
    rib.rotateY(a);
    parts.push(paint(rib, '#d9a08a'));
  }
  for (const r of [0.35, 0.62, 0.84]) parts.push(paint(new THREE.TorusGeometry(r, 0.011, 4, 36).rotateX(Math.PI / 2), '#d9a08a', { pos: [0, -0.066, 0] }));
  return mergeParts(parts);
}
// 가라앉은 나뭇잎
export function leafGeo() {
  const g = blade(0.09, 0.2, { segs: 5, bend: 0.25, taper: 0.1 });
  g.rotateX(1.35);
  return g;
}

// 가라앉은 나뭇가지: 구불구불하고 끝으로 갈수록 가늘어짐
export function driftwoodGeo(lite = false) {
  const parts = [];
  const limb = (pts, r0, r1, seg) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
    const n = lite ? Math.ceil(seg * 0.6) : seg;
    const g = new THREE.TubeGeometry(curve, n, 1, 7, false);
    const p = g.attributes.position;
    const c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const u = Math.floor(i / 8) / n;
      curve.getPointAt(u, c);
      const r = THREE.MathUtils.lerp(r0, r1, u) * (1 + 0.16 * Math.sin(u * 23 + (i % 8) * 1.8));
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
    }
    g.computeVertexNormals();
    parts.push(paintBy(g, (x, y) => (y > 0.6 ? '#ffffff' : '#c8c0b4')));
  };
  limb([[0, 0, 0], [0.04, 0.22, 0.02], [-0.03, 0.5, 0.06], [0.05, 0.8, 0.02], [0.02, 1.08, -0.08]], 0.05, 0.012, 16);
  limb([[0.02, 0.3, 0.03], [0.14, 0.42, 0.1], [0.2, 0.62, 0.2], [0.34, 0.74, 0.22]], 0.026, 0.006, 9);
  limb([[-0.02, 0.55, 0.05], [-0.16, 0.68, 0.0], [-0.22, 0.86, -0.1], [-0.35, 0.93, -0.12]], 0.022, 0.005, 9);
  limb([[0.04, 0.78, 0.02], [0.13, 0.9, -0.05], [0.16, 1.04, -0.04]], 0.014, 0.004, 6);
  return mergeParts(parts);
}
