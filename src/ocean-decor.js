import * as THREE from 'three';
import { anemoneGeo, ball, mergeParts, paint, paintBy, urchinGeo } from './ocean-models.js?v=114';

// 바닥 장식(산호·해초·다시마·바위) 모양. 모두 바닥(y = 0)에서 위로 자라고 크기는 약 1m 입니다.
// 꼭짓점 색은 밝게 두고 인스턴스 색으로 물들입니다.

function hashNoise(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

// 사슴뿔 산호: 가지가 갈라지는 나무 모양
export function staghornGeo() {
  const parts = [];
  const grow = (x, y, z, dir, len, r, depth) => {
    const end = new THREE.Vector3(x, y, z).addScaledVector(dir, len);
    const g = new THREE.CylinderGeometry(r * 0.7, r, len, 6, 1, true);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(x, y, z);
    parts.push(paint(g, depth === 0 ? '#ffffff' : '#e9e9e9'));
    if (depth === 0) {
      parts.push(paint(ball(5, 3), '#ffffff', { pos: [end.x, end.y, end.z], scale: [r * 0.8, r * 0.8, r * 0.8] }));
      return;
    }
    for (let i = 0; i < 2; i++) {
      const d = dir.clone();
      d.x += (hashNoise(x, y + i, depth) - 0.5) * 1.1;
      d.z += (hashNoise(z, x - i, depth) - 0.5) * 1.1;
      d.y += 0.3;
      grow(end.x, end.y, end.z, d.normalize(), len * 0.78, r * 0.75, depth - 1);
    }
  };
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    grow(0, 0, 0, new THREE.Vector3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize(), 0.36, 0.06, 2);
  }
  return mergeParts(parts);
}

// 산호 덩어리: 바위를 덮는 몽글몽글한 산호(가볍게 많이 깔기 위한 모양)
export function clumpGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const r = 0.18 + hashNoise(i, 7, 1) * 0.2;
    const g = new THREE.IcosahedronGeometry(1, i === 0 ? 1 : 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const s = 1 + (hashNoise(p.getX(k) * 3, p.getY(k) * 3, p.getZ(k) * 3 + i) - 0.5) * 0.35;
      p.setXYZ(k, p.getX(k) * s, p.getY(k) * s, p.getZ(k) * s);
    }
    g.computeVertexNormals();
    const a = i * 2.4;
    const d = i === 0 ? 0 : 0.22;
    parts.push(paintBy(g, (x, y) => (y > 0.05 ? '#ffffff' : '#bdbdbd'), { pos: [Math.cos(a) * d, r * 0.55, Math.sin(a) * d], scale: [r, r * 0.8, r] }));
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
    v.multiplyScalar(1 + groove * 0.035);
    p.setXYZ(i, v.x * 0.6, Math.max(-0.1, v.y) * 0.42, v.z * 0.6);
  }
  g.computeVertexNormals();
  return paintBy(g, (x, y, z) => {
    const groove = Math.sin((x / 0.6) * 9 + Math.sin((z / 0.6) * 7) * 2.2) * Math.sin((z / 0.6) * 8 + Math.sin((x / 0.6) * 6) * 2);
    return groove > 0 ? '#ffffff' : '#9a9a9a';
  });
}

// 탁자 산호: 짧은 기둥 위 넓은 판
export function tableGeo() {
  const top = new THREE.CylinderGeometry(0.75, 0.55, 0.08, 28, 1);
  const p = top.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + Math.sin(a * 7) * 0.06;
    p.setXYZ(i, x * k, p.getY(i) + Math.hypot(x, z) * 0.12, z * k);
  }
  top.computeVertexNormals();
  return mergeParts([
    paint(new THREE.CylinderGeometry(0.08, 0.16, 0.45, 8), '#bdbdbd', { pos: [0, 0.22, 0] }),
    paintBy(top, (x, y, z) => (Math.sin(Math.atan2(z, x) * 30) > 0.3 ? '#ffffff' : '#d6d6d6'), { pos: [0, 0.46, 0] })
  ]);
}

// 부채 산호: 그물 무늬 그림을 붙인 판
export function fanTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  const branch = (x, y, a, len, w, depth) => {
    const x2 = x + Math.cos(a) * len;
    const y2 = y + Math.sin(a) * len;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (depth > 0) {
      branch(x2, y2, a - 0.32 - Math.random() * 0.2, len * 0.8, w * 0.72, depth - 1);
      branch(x2, y2, a + 0.32 + Math.random() * 0.2, len * 0.8, w * 0.72, depth - 1);
    }
  };
  branch(128, 256, -Math.PI / 2, 46, 9, 6);
  // 가지 사이 그물
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    ctx.arc(128, 262, 30 + i * 8.6, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'destination-in';
  const grad = ctx.createRadialGradient(128, 256, 0, 128, 256, 240);
  grad.addColorStop(0.9, 'rgba(0,0,0,1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function fanGeo() {
  const g = new THREE.PlaneGeometry(1.5, 1.5, 4, 4);
  g.translate(0, 0.73, 0);
  return g;
}

// 연산호: 반투명 줄기 위에 꽃송이처럼 몽글몽글한 폴립
export function softCoralGeo() {
  const parts = [paint(new THREE.CylinderGeometry(0.06, 0.12, 0.4, 8), '#f4f4f4', { pos: [0, 0.2, 0] })];
  for (let b = 0; b < 4; b++) {
    const a = (b / 4) * Math.PI * 2 + 0.4;
    const dir = new THREE.Vector3(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6).normalize();
    const g = new THREE.CylinderGeometry(0.025, 0.05, 0.32, 6);
    g.translate(0, 0.16, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(0, 0.36, 0);
    parts.push(paint(g, '#efefef'));
    const tip = new THREE.Vector3(0, 0.36, 0).addScaledVector(dir, 0.32);
    for (let k = 0; k < 7; k++) {
      const r = 0.06 + hashNoise(b, k, 1) * 0.06;
      parts.push(
        paint(new THREE.IcosahedronGeometry(1, 0), k % 3 ? '#ffffff' : '#d9d9d9', {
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
    parts.push(paint(new THREE.CircleGeometry(0.075, 12), '#6b6b6b', { pos: [Math.cos(a) * 0.12, h - 0.04, Math.sin(a) * 0.12], rot: [-Math.PI / 2, 0, 0] }));
  }
  return mergeParts(parts);
}

// 해초: 가늘고 긴 잎 몇 장
export function grassGeo() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const h = 0.45 + hashNoise(i, 1, 1) * 0.45;
    const g = new THREE.PlaneGeometry(0.035, h, 1, 4);
    g.translate(0, h / 2, 0);
    parts.push(paintBy(g, (x, y) => (y > h * 0.75 ? '#ffffff' : '#c8c8c8'), { rot: [0, i * 1.3, (hashNoise(i, 2, 2) - 0.5) * 0.4], pos: [(hashNoise(i, 3, 3) - 0.5) * 0.12, 0, (hashNoise(i, 4, 4) - 0.5) * 0.12] }));
  }
  return mergeParts(parts);
}

// 다시마: 높이 1로 만든 뒤 인스턴스에서 y 방향으로 늘림
export function kelpGeo() {
  const parts = [paint(new THREE.CylinderGeometry(0.02, 0.03, 1, 5, 12), '#8a7a2a', { pos: [0, 0.5, 0] })];
  for (let i = 0; i < 26; i++) {
    const y = 0.06 + i * 0.036;
    const side = i % 2 ? 1 : -1;
    const g = new THREE.PlaneGeometry(0.34, 0.055, 2, 1);
    g.translate(0.17, 0, 0);
    parts.push(
      paintBy(g, (x) => (Math.abs(x) > 0.16 ? '#e7d27a' : '#c9b04a'), {
        pos: [0, y, 0],
        rot: [0, i * 2.1 + (side > 0 ? 0 : Math.PI), -0.55]
      })
    );
  }
  // 수면에 퍼지는 잎(캐노피)
  for (let i = 0; i < 8; i++) {
    const g = new THREE.PlaneGeometry(0.7, 0.04, 3, 1);
    g.translate(0.35, 0, 0);
    parts.push(paint(g, '#d9c25e', { pos: [0, 0.985, 0], rot: [0, i * 0.8, -0.08] }));
  }
  return mergeParts(parts);
}

// 울퉁불퉁한 바위
export function rockGeo() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + v.y * 2) * Math.cos(v.z * 2.7 - v.x) * 0.18 + Math.sin(v.x * 7 + v.z * 6) * 0.05;
    v.multiplyScalar(1 + n);
    p.setXYZ(i, v.x, v.y * 0.7, v.z);
  }
  g.computeVertexNormals();
  return paintBy(g, (x, y, z) => (Math.sin(x * 9 + z * 7) * Math.cos(y * 8) > 0.5 ? '#cfcfcf' : '#ffffff'));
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
  for (let i = 0; i < 7; i++) {
    const h = 0.55 + hashNoise(i, 5, 1) * 0.5;
    const a = i * 0.9 + hashNoise(i, 1, 9);
    parts.push(
      blade(0.07, h, { bend: 0.18 + hashNoise(i, 2, 7) * 0.2, segs: 8, taper: 0.8 }).applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3((hashNoise(i, 3, 3) - 0.5) * 0.1, 0, (hashNoise(i, 4, 4) - 0.5) * 0.1),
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
  const grape = new THREE.IcosahedronGeometry(1, 1);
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
