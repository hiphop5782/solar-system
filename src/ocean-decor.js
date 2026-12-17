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

export { anemoneGeo, urchinGeo };
