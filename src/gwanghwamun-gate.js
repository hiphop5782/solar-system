// 🏯 광화문 정밀 모델 (클로드): 홍예문 3개 석축 + 중층 문루 + 휘어 오른 우진각 기와지붕 + 단청 + 현판
// 원점 = 석축 바닥 가운데, 정면 = +z. 크기 단위는 서울 청크와 같음(약 1.1m).
// 텍스처는 모두 캔버스로 그려서 따로 받을 파일이 없음.
import { TV_BROWSER } from './tv-remote.js?v=375';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// 화강암 마름돌 쌓기: 512px = 8단위, 한 단 0.8단위
function stoneTex() {
  const r = rng(7);
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#6e665b';
    g.fillRect(0, 0, w, h);
    const rowH = 51.2;
    for (let y = 0; y < h; y += rowH) {
      let x = -r() * 80;
      while (x < w) {
        const bw = 70 + r() * 95;
        const l = 168 + r() * 26;
        const warm = r() * 10;
        g.fillStyle = `rgb(${l + warm},${l - 4},${l - 16 - warm})`;
        g.fillRect(x + 1.5, y + 1.5, bw - 3, rowH - 3);
        // 돌 결: 점·얼룩
        for (let k = 0; k < 40; k++) {
          const d = (r() - 0.5) * 34;
          g.fillStyle = `rgba(${d > 0 ? 255 : 40},${d > 0 ? 250 : 38},${d > 0 ? 240 : 34},${Math.abs(d) / 260})`;
          g.fillRect(x + r() * bw, y + r() * rowH, 1 + r() * 4, 1 + r() * 3);
        }
        // 위 모서리 밝게, 아래 어둡게(돌 하나하나 도드라지게)
        g.fillStyle = 'rgba(255,255,245,0.18)';
        g.fillRect(x + 1.5, y + 1.5, bw - 3, 3);
        g.fillStyle = 'rgba(30,26,20,0.22)';
        g.fillRect(x + 1.5, y + rowH - 5, bw - 3, 3.5);
        x += bw;
      }
    }
    // 빗물 자국
    for (let k = 0; k < 26; k++) {
      const x = r() * w;
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(40,36,30,0)');
      grd.addColorStop(1, 'rgba(40,36,30,0.13)');
      g.fillStyle = grd;
      g.fillRect(x, r() * h * 0.5, 3 + r() * 10, h);
    }
  });
}
// 기와: 256px = 2단위. 수키와(볼록) 0.5단위 간격으로 경사 방향으로 이어짐
function tileTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2b2e33';
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) {
      // 암키와 골(오목)
      const gc = g.createLinearGradient(x + 32, 0, x + 64, 0);
      gc.addColorStop(0, '#2a2d31');
      gc.addColorStop(0.5, '#3a3e44');
      gc.addColorStop(1, '#2a2d31');
      g.fillStyle = gc;
      g.fillRect(x + 22, 0, 52, h);
      // 수키와 (볼록 둥근 줄)
      const gv = g.createLinearGradient(x - 12, 0, x + 12, 0);
      gv.addColorStop(0, '#1c1e22');
      gv.addColorStop(0.35, '#5c626a');
      gv.addColorStop(0.55, '#6c727a');
      gv.addColorStop(1, '#1e2024');
      g.fillStyle = gv;
      g.fillRect(x - 12, 0, 24, h);
      g.fillRect(x + w - 12, 0, 24, h);
    }
    // 기와 겹친 마디
    for (let y = 0; y < h; y += 43) {
      g.fillStyle = 'rgba(0,0,0,0.32)';
      g.fillRect(0, y, w, 3);
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(0, y + 3, w, 2);
    }
  });
}
// 처마 밑: 흰 회벽 사이로 초록 서까래가 바깥으로 뻗음. 256px = 2단위
function rafterTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8d0bd';
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 51.2) {
      const gr = g.createLinearGradient(x, 0, x + 20, 0);
      gr.addColorStop(0, '#173d34');
      gr.addColorStop(0.5, '#2f7a62');
      gr.addColorStop(1, '#173d34');
      g.fillStyle = gr;
      g.fillRect(x, 0, 20, h);
    }
  });
}
// 처마 끝 막새: 둥근 무늬가 늘어선 띠. 256x64 = 2단위 × 0.5단위
function eaveTex() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#26292d';
    g.fillRect(0, 0, w, h);
    for (let x = 32; x < w; x += 64) {
      g.fillStyle = '#5d636b';
      g.beginPath();
      g.arc(x, h * 0.5, 20, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#2e3136';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, h * 0.5, 12, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#b44a34';
      g.fillRect(x + 26, 6, 12, h - 12);
    }
  });
}
// 단청 띠(창방·평방): 512x64 = 4단위 × 0.5단위
function dancheongTex() {
  return canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#2f735f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b8352a';
    g.fillRect(0, 0, w, 6);
    g.fillRect(0, h - 6, w, 6);
    g.fillStyle = '#f2ead6';
    g.fillRect(0, 6, w, 2);
    g.fillRect(0, h - 8, w, 2);
    for (let x = 64; x < w; x += 128) {
      const cy = h / 2;
      const rings = [
        [26, '#2a4f8f'],
        [21, '#f2ead6'],
        [17, '#e08a2c'],
        [12, '#b8352a'],
        [6, '#f6d46a']
      ];
      for (const [rad, col] of rings) {
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(x, cy, rad * 1.6, Math.min(rad, cy - 7), 0, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#3f8fae';
      g.fillRect(x - 64, 14, 10, h - 28);
      g.fillRect(x + 54, 14, 10, h - 28);
    }
  });
}
// 공포(처마 받침): 512x128 = 4단위 × 1단위. 겹겹 받침 덩어리 + 어두운 틈
function bracketTex() {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#101614';
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) {
      const levels = [
        [0.0, 0.3, 30, '#2f735f'],
        [0.3, 0.55, 40, '#3a6fa3'],
        [0.55, 0.8, 50, '#2f735f'],
        [0.8, 1.0, 60, '#b8352a']
      ];
      for (const [y0, y1, bw, col] of levels) {
        const cx = x + 32;
        g.fillStyle = col;
        g.beginPath();
        g.roundRect(cx - bw / 2, h * y0 + 2, bw, h * (y1 - y0) - 4, 6);
        g.fill();
        g.strokeStyle = '#f2ead6';
        g.lineWidth = 1.5;
        g.stroke();
      }
    }
    g.fillStyle = '#b8352a';
    g.fillRect(0, h - 8, w, 8);
  });
}
// 창호(띠살문): 256px = 2단위. 밤엔 창호지에 불빛이 비침
// 문짝 하나: 아래 1/3 은 나무 궁판, 위는 가는 띠살 창호. 위쪽은 처마 그늘로 어둡게. 128x512 = 문짝 1개
function latticeTex() {
  return canvasTex(128, 512, (g, w, h) => {
    g.fillStyle = '#e9dcbc';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(110,52,36,0.85)';
    for (let x = 10; x < w - 8; x += 9) g.fillRect(x, 14, 2, h * 0.64);
    for (const y of [14, 110, 113, 230, 233, 330]) g.fillRect(0, y, w, 3);
    // 궁판(나무 판)
    g.fillStyle = '#6a2418';
    g.fillRect(0, h * 0.67, w, h * 0.33);
    g.strokeStyle = '#4a170f';
    g.lineWidth = 3;
    g.strokeRect(14, h * 0.7, w - 28, h * 0.25);
    // 문틀
    g.strokeStyle = '#5e1f15';
    g.lineWidth = 12;
    g.strokeRect(6, 6, w - 12, h - 12);
    // 처마 그늘(위로 갈수록 어둡게)
    const sh = g.createLinearGradient(0, 0, 0, h * 0.5);
    sh.addColorStop(0, 'rgba(20,12,8,0.55)');
    sh.addColorStop(1, 'rgba(20,12,8,0)');
    g.fillStyle = sh;
    g.fillRect(0, 0, w, h * 0.5);
  });
}
// 현판: 검은 바탕에 금빛 光化門 (오른쪽에서 왼쪽으로 읽음 → 門 化 光 순서로 놓임)
function signTex() {
  const t = canvasTex(512, 216, (g, w, h) => {
    g.fillStyle = '#7c2f22';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9a04a';
    g.fillRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#111111';
    g.fillRect(20, 20, w - 40, h - 40);
    g.fillStyle = '#e8c25a';
    g.font = 'bold 132px "Batang", "Noto Serif KR", "Noto Serif CJK KR", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ['門', '化', '光'].forEach((ch, i) => g.fillText(ch, 108 + i * 148, h / 2 + 6));
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// 휘어 오른 지붕(우진각·차양): 바깥 처마 사각형(We×De)에서 안쪽 사각형(Wi×Di)까지 4면.
// Di=0 이면 용마루로 모이는 우진각 지붕. 처마는 오목하게 처지고 귀는 들려 올라감.
function roofGeometry({ We, De, Wi, Di, yOut, yIn, lift, push = 0.05, pow = 1.7, thick = 0.5, segA = 28, segS = 12, tile = 2 }) {
  const faces = [
    (a) => [a * We / 2, De / 2, a * Wi / 2, Di / 2, We / 2],
    (a) => [-a * We / 2, -De / 2, -a * Wi / 2, -Di / 2, We / 2],
    (a) => [We / 2, -a * De / 2, Wi / 2, -a * Di / 2, De / 2],
    (a) => [-We / 2, a * De / 2, -Wi / 2, a * Di / 2, De / 2]
  ];
  const point = (f, a, s, dy, out) => {
    const [ox, oz, ix, iz] = faces[f](a);
    const k = 1 + push * Math.pow(Math.abs(a), 4) * (1 - s) * (1 - s);
    const x = (ox + (ix - ox) * s) * k;
    const z = (oz + (iz - oz) * s) * k;
    const y = yOut + (yIn - yOut) * Math.pow(s, pow) + lift * Math.pow(Math.abs(a), 4) * Math.pow(1 - s, 2) + dy;
    out.set(x, y, z);
    return out;
  };
  const top = [];
  const under = [];
  const fascia = [];
  const p = new THREE.Vector3();
  for (let f = 0; f < 4; f++) {
    const half = faces[f](1)[4];
    const slope = Math.hypot(Math.hypot(faces[f](0)[0] - faces[f](0)[2], faces[f](0)[1] - faces[f](0)[3]), yIn - yOut);
    const mk = (dy, flip, uvScale) => {
      const pos = [];
      const uv = [];
      const idx = [];
      for (let j = 0; j <= segS; j++) {
        for (let i = 0; i <= segA; i++) {
          const a = -1 + (2 * i) / segA;
          const s = j / segS;
          point(f, a, s, dy, p);
          pos.push(p.x, p.y, p.z);
          uv.push((a * half) / uvScale, (s * slope) / uvScale);
        }
      }
      const row = segA + 1;
      for (let j = 0; j < segS; j++) {
        for (let i = 0; i < segA; i++) {
          const q = j * row + i;
          if (flip) idx.push(q, q + row, q + 1, q + 1, q + row, q + row + 1);
          else idx.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };
    top.push(mk(0, false, tile));
    under.push(mk(-thick, true, tile));
    // 처마 끝 띠
    const pos = [];
    const uv = [];
    const idx = [];
    for (let i = 0; i <= segA; i++) {
      const a = -1 + (2 * i) / segA;
      point(f, a, 0, 0, p);
      pos.push(p.x, p.y, p.z);
      point(f, a, 0, -thick, p);
      pos.push(p.x, p.y, p.z);
      uv.push((a * half) / tile, 1, (a * half) / tile, 0);
      if (i < segA) {
        const q = i * 2;
        idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    fg.setIndex(idx);
    fg.computeVertexNormals();
    fascia.push(fg);
  }
  // 귀마루(내림마루): 네 귀 대각선을 따라 흰 마루
  const hips = [];
  for (const [f, a] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {
    const pts = [];
    for (let j = 0; j <= 10; j++) pts.push(point(f, a, j / 10, 0.22, new THREE.Vector3()));
    hips.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.34, 6, false));
  }
  return { top: mergeGeometries(top), under: mergeGeometries(under), fascia: mergeGeometries(fascia), hips: mergeGeometries(hips) };
}

function boxAt(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}
// 사각 둘레 띠(단청 창방·공포): 바깥 크기 W×D, 두께 t, 높이 h, 바닥 y
function ringBand(W, D, t, h, y) {
  return mergeGeometries([
    boxAt(W, h, t, 0, y + h / 2, D / 2 - t / 2),
    boxAt(W, h, t, 0, y + h / 2, -D / 2 + t / 2),
    boxAt(t, h, D - 2 * t, W / 2 - t / 2, y + h / 2, 0),
    boxAt(t, h, D - 2 * t, -W / 2 + t / 2, y + h / 2, 0)
  ]);
}
// 박스 UV 를 실제 크기(단위)로: 무늬가 늘어지지 않게
function worldUV(geo, scaleU, scaleV) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const nz = Math.abs(nor.getZ(i));
    const ny = Math.abs(nor.getY(i));
    const u = ny > 0.7 ? pos.getX(i) : nx > nz ? pos.getZ(i) : pos.getX(i);
    const v = ny > 0.7 ? pos.getZ(i) : pos.getY(i);
    uv[i * 2] = u / scaleU;
    uv[i * 2 + 1] = v / scaleV;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function buildGwanghwamunGate() {
  const root = new THREE.Group();
  root.name = 'GwanghwamunGateHero';
  const lite = TV_BROWSER;

  const stoneMap = stoneTex();
  stoneMap.repeat.set(1 / 8, 1 / 8);
  const mats = {
    stone: new THREE.MeshStandardMaterial({ name: 'GhmStone', map: stoneMap, roughness: 0.88, emissive: '#ffb066', emissiveMap: stoneMap, emissiveIntensity: 0 }),
    arch: new THREE.MeshStandardMaterial({ name: 'GhmArch', color: '#d9d0bf', roughness: 0.85, emissive: '#ffb066', emissiveIntensity: 0 }),
    tunnel: new THREE.MeshStandardMaterial({ name: 'GhmTunnel', map: stoneMap, color: '#8d8578', roughness: 0.95, emissive: '#ffb066', emissiveMap: stoneMap, emissiveIntensity: 0 }),
    roof: new THREE.MeshStandardMaterial({ name: 'GhmRoof', map: tileTex(), roughness: 0.62, metalness: 0.05 }),
    rafter: new THREE.MeshStandardMaterial({ name: 'GhmRafter', map: rafterTex(), roughness: 0.8, side: THREE.DoubleSide, emissive: '#ffcf8a', emissiveIntensity: 0 }),
    eave: new THREE.MeshStandardMaterial({ name: 'GhmEave', map: eaveTex(), roughness: 0.7, side: THREE.DoubleSide }),
    ridge: new THREE.MeshStandardMaterial({ name: 'GhmRidge', color: '#e6e1d6', roughness: 0.7 }),
    ridgeDark: new THREE.MeshStandardMaterial({ name: 'GhmRidgeDark', color: '#33363b', roughness: 0.6 }),
    column: new THREE.MeshStandardMaterial({ name: 'GhmColumn', color: '#8a2a1d', roughness: 0.55, emissive: '#ff9a55', emissiveIntensity: 0 }),
    dancheong: new THREE.MeshStandardMaterial({ name: 'GhmDancheong', map: dancheongTex(), roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 }),
    bracket: new THREE.MeshStandardMaterial({ name: 'GhmBracket', map: bracketTex(), roughness: 0.65, emissive: '#ffffff', emissiveIntensity: 0 }),
    lattice: new THREE.MeshStandardMaterial({ name: 'GhmLattice', map: latticeTex(), roughness: 0.7, emissive: '#ffc27a', emissiveIntensity: 0 }),
    sign: new THREE.MeshStandardMaterial({ name: 'GhmSign', map: signTex(), roughness: 0.45, metalness: 0.2, emissive: '#ffffff', emissiveIntensity: 0 }),
    door: new THREE.MeshStandardMaterial({ name: 'GhmDoor', color: '#7a2619', roughness: 0.6 }),
    floor: new THREE.MeshStandardMaterial({ name: 'GhmFloor', color: '#5b544b', roughness: 0.9 })
  };
  mats.lattice.emissiveMap = mats.lattice.map;
  mats.dancheong.emissiveMap = mats.dancheong.map;
  mats.bracket.emissiveMap = mats.bracket.map;
  mats.sign.emissiveMap = mats.sign.map;
  mats.rafter.emissiveMap = mats.rafter.map;
  for (const m of Object.values(mats)) m.userData.sharedMat = true;
  const add = (geo, mat, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    root.add(m);
    return m;
  };

  // ── 석축 + 홍예문 3개 (가운데가 크고 높음)
  const BW = 63;
  const BD = 18;
  const BH = 10;
  const shape = new THREE.Shape();
  shape.moveTo(-BW / 2, 0);
  shape.lineTo(BW / 2, 0);
  shape.lineTo(BW / 2 - 0.6, BH);
  shape.lineTo(-BW / 2 + 0.6, BH);
  shape.closePath();
  const arches = [
    [0, 6.6, 5.2],
    [-14, 5.2, 4.6],
    [14, 5.2, 4.6]
  ];
  for (const [cx, w, spring] of arches) {
    const hole = new THREE.Path();
    const r = w / 2;
    hole.moveTo(cx - r, 0);
    hole.lineTo(cx - r, spring);
    hole.absarc(cx, spring, r, Math.PI, 0, true);
    hole.lineTo(cx + r, 0);
    hole.closePath();
    shape.holes.push(hole);
  }
  const baseGeo = new THREE.ExtrudeGeometry(shape, { depth: BD, bevelEnabled: false, curveSegments: 14 });
  baseGeo.translate(0, 0, -BD / 2);
  // 앞뒤 면은 (x,y), 옆·터널 안쪽은 (?,z) 가 UV → 마름돌 무늬가 실제 크기로 깔림
  add(baseGeo, [mats.stone, mats.tunnel], 'GhmBase');
  baseGeo.groups.forEach((gr) => (gr.materialIndex = gr.materialIndex === 0 ? 0 : 1));
  // 홍예 둘레 아치돌 테두리(조금 밝은 돌)
  for (const [cx, w, spring] of arches) {
    const r = w / 2;
    for (const zf of [BD / 2 + 0.02, -BD / 2 - 0.02]) {
      const ring = new THREE.RingGeometry(r, r + 0.9, 20, 1, 0, Math.PI);
      if (zf < 0) ring.rotateY(Math.PI);
      ring.translate(cx, spring, zf);
      add(ring, mats.arch, 'GhmArchRing');
    }
  }
  // 열린 나무 대문(터널 안쪽 뒤편 벽에 접혀 있음)
  for (const [cx, w] of arches) {
    for (const sx of [-1, 1]) add(boxAt(0.25, 4.2, w * 0.5, cx + sx * (w / 2 - 0.15), 2.1, -BD / 2 + 3.5), mats.door, 'GhmDoor');
  }
  // 여장(성가퀴): 석축 위 둘레 낮은 담 + 기와 갓
  const parapet = ringBand(BW - 1.2, BD, 0.8, 1.3, BH);
  add(worldUV(parapet, 8, 8), mats.stone, 'GhmParapet');
  add(ringBand(BW - 1.0, BD + 0.2, 1.0, 0.25, BH + 1.3), mats.ridgeDark, 'GhmParapetCap');
  // 문루 바닥
  add(boxAt(38, 0.45, 15, 0, BH + 0.22, 0), mats.floor, 'GhmFloor');

  // ── 아래층: 정면 3칸 × 옆면 2칸
  const y1 = BH + 0.45;
  const W1 = 34;
  const D1 = 12;
  const colH1 = 5.4;
  const xs1 = [-W1 / 2, -5.6, 5.6, W1 / 2];
  const zs1 = [-D1 / 2, 0, D1 / 2];
  const colGeos = [];
  const baseStones = [];
  const pushCol = (x, z, y, h, r) => {
    const c = new THREE.CylinderGeometry(r * 0.92, r, h, 12);
    c.translate(x, y + h / 2, z);
    colGeos.push(c);
    baseStones.push(boxAt(r * 2.6, 0.5, r * 2.6, x, y + 0.25, z));
  };
  for (const x of xs1) for (const z of zs1) if (Math.abs(z) > 0.1 || Math.abs(x) === W1 / 2) pushCol(x, z, y1, colH1, 0.48);
  // 창호 벽: 칸마다 기둥 사이에 띠살문
  const panels = [];
  const panelRow = (xs, zEdge, y, h, inset) => {
    for (let i = 0; i < xs.length - 1; i++) {
      const w = xs[i + 1] - xs[i] - 1.0;
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.attributes.uv;
      const doors = Math.max(1, Math.round(w / 2.4));
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * doors, uv.getY(k));
      g.translate((xs[i] + xs[i + 1]) / 2, y + h / 2, 0);
      panels.push({ g, zEdge, inset });
    }
  };
  const addPanels = (xs, zs, y, h) => {
    const front = [];
    panelRow(xs, zs[zs.length - 1], y, h, 0.25);
    const sideXs = zs;
    const n0 = panels.length;
    panelRow(sideXs, xs[xs.length - 1], y, h, 0.25);
    const out = [];
    for (let i = 0; i < panels.length; i++) {
      const { g, zEdge, inset } = panels[i];
      if (i < n0) {
        const f = g.clone().translate(0, 0, zEdge - inset);
        const b = g.clone().rotateY(Math.PI).translate(0, 0, -zEdge + inset);
        out.push(f, b);
      } else {
        // 옆면: x 축 대신 z 로 돌려 세움
        const r = g.clone().rotateY(Math.PI / 2).translate(zEdge - inset, 0, 0);
        const l = g.clone().rotateY(-Math.PI / 2).translate(-zEdge + inset, 0, 0);
        out.push(r, l);
      }
    }
    panels.length = 0;
    front.push(...out);
    return front;
  };
  add(mergeGeometries(addPanels(xs1, zs1, y1 + 0.5, colH1 - 1.1)), mats.lattice, 'GhmLatticeLow');
  const beamY1 = y1 + colH1 - 0.7;
  add(worldUV(ringBand(W1 + 1.2, D1 + 1.2, 0.9, 0.7, beamY1), 4, 0.5), mats.dancheong, 'GhmBeamLow');
  add(worldUV(ringBand(W1 + 2.4, D1 + 2.4, 1.6, 1.1, beamY1 + 0.7), 4, 1.1), mats.bracket, 'GhmBracketLow');

  // 아래층 차양 지붕 (위층 벽까지 이어짐)
  const W2 = 30;
  const D2 = 9.6;
  const yRoof1 = beamY1 + 1.9;
  const skirt = roofGeometry({ We: W1 + 8, De: D1 + 7.4, Wi: W2 + 0.6, Di: D2 + 0.6, yOut: yRoof1, yIn: yRoof1 + 2.1, lift: 1.1, pow: 1.3, thick: 0.45, segA: lite ? 16 : 28, segS: lite ? 4 : 6 });
  add(skirt.top, mats.roof, 'GhmRoofLow');
  add(skirt.under, mats.rafter, 'GhmRafterLow');
  add(skirt.fascia, mats.eave, 'GhmEaveLow');
  add(skirt.hips, mats.ridge, 'GhmHipLow');

  // ── 위층
  const y2 = yRoof1 + 1.6;
  const colH2 = 4.2;
  const xs2 = [-W2 / 2, -5.2, 5.2, W2 / 2];
  const zs2 = [-D2 / 2, 0, D2 / 2];
  for (const x of xs2) for (const z of zs2) if (Math.abs(z) > 0.1 || Math.abs(x) === W2 / 2) pushCol(x, z, y2, colH2, 0.42);
  add(mergeGeometries(addPanels(xs2, zs2, y2 + 0.3, colH2 - 1.0)), mats.lattice, 'GhmLatticeUp');
  const beamY2 = y2 + colH2 - 0.65;
  add(worldUV(ringBand(W2 + 1.0, D2 + 1.0, 0.8, 0.65, beamY2), 4, 0.5), mats.dancheong, 'GhmBeamUp');
  add(worldUV(ringBand(W2 + 2.6, D2 + 2.6, 1.8, 1.4, beamY2 + 0.65), 4, 1.4), mats.bracket, 'GhmBracketUp');
  add(mergeGeometries(colGeos), mats.column, 'GhmColumns');
  add(mergeGeometries(baseStones), mats.floor, 'GhmColumnBases');
  // 위층 바닥 둘레 난간 겸 마루
  add(boxAt(W2 + 1.4, 0.4, D2 + 1.4, 0, y2 - 0.2, 0), mats.floor, 'GhmFloorUp');

  // 현판: 위층 정면 가운데 칸, 공포 아래에 걸림
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.36), mats.sign);
  sign.name = 'GhmSign';
  sign.position.set(0, beamY2 - 0.55, D2 / 2 + 0.55);
  sign.rotation.x = -0.12;
  root.add(sign);

  // ── 위층 우진각 지붕 (용마루 + 귀마루 + 취두)
  const yRoof2 = beamY2 + 2.1;
  const We = W2 + 10.5;
  const De = D2 + 10.5;
  const rise = 6.6;
  const main = roofGeometry({ We, De, Wi: We - De, Di: 0, yOut: yRoof2, yIn: yRoof2 + rise, lift: 1.7, pow: 1.75, thick: 0.55, segA: lite ? 18 : 32, segS: lite ? 6 : 14 });
  add(main.top, mats.roof, 'GhmRoofUp');
  add(main.under, mats.rafter, 'GhmRafterUp');
  add(main.fascia, mats.eave, 'GhmEaveUp');
  add(main.hips, mats.ridge, 'GhmHipUp');
  const ridgeLen = We - De;
  add(boxAt(ridgeLen + 1.4, 1.2, 1.15, 0, yRoof2 + rise + 0.45, 0), mats.ridge, 'GhmRidge');
  add(boxAt(ridgeLen + 1.6, 0.3, 1.3, 0, yRoof2 + rise + 1.15, 0), mats.ridgeDark, 'GhmRidgeCap');
  for (const sx of [-1, 1]) {
    // 취두: 용마루 양 끝 장식
    const g = boxAt(1.2, 2.0, 1.4, sx * (ridgeLen / 2 + 0.4), yRoof2 + rise + 1.1, 0);
    add(g, mats.ridgeDark, 'GhmChwidu');
  }
  // 잡상: 귀마루 위 작은 토우들(앞쪽 두 귀)
  const japGeo = [];
  for (const sx of [-1, 1]) {
    for (const zs of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const s = 0.12 + k * 0.08;
        const x = sx * (We / 2 - (De / 2) * s);
        const z = zs * (De / 2) * (1 - s);
        const y = yRoof2 + rise * Math.pow(s, 1.75) + 1.7 * Math.pow(1 - s, 2) + 0.75;
        japGeo.push(boxAt(0.42, 0.7, 0.42, x * (1 + 0.05 * (1 - s) * (1 - s)), y, z * (1 + 0.05 * (1 - s) * (1 - s))));
      }
    }
  }
  add(mergeGeometries(japGeo), mats.ridgeDark, 'GhmJapsang');

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !lite;
      o.receiveShadow = !lite;
    }
  });

  // 밤: 석축은 아래서 비추는 금빛 조명, 처마 밑·단청·창호에 불빛
  function setNight(b) {
    mats.stone.emissiveIntensity = 0.13 * b;
    mats.tunnel.emissiveIntensity = 0.35 * b;
    mats.arch.emissiveIntensity = 0.2 * b;
    mats.rafter.emissiveIntensity = 0.42 * b;
    mats.column.emissiveIntensity = 0.16 * b;
    mats.dancheong.emissiveIntensity = 0.32 * b;
    mats.bracket.emissiveIntensity = 0.36 * b;
    mats.lattice.emissiveIntensity = 0.75 * b;
    mats.sign.emissiveIntensity = 0.3 * b;
  }
  return { root, setNight };
}

// 명소 순회 두 번째 장면을 사람 눈높이로: from→to 로 천천히 걸어 들어가며 look 을 바라봄 (y 는 바닥+eye)
// 좌표는 화면(월드) 기준: 광화문 청크는 모델 좌표에서 약 (+6, -2.5, +15) 옮겨져 놓여 있음
export const HERO_EYE_SHOTS = {
  gwanghwamun: { from: [-990, -2626], to: [-994, -2652], eye: 2.0, look: [-1005.5, 13, -2744] },
  sejong: { from: [-982, -2367], to: [-987, -2383], eye: 1.8, look: [-992.8, 9, -2408] },
  'yi-sunsin': { from: [-978, -2148], to: [-983, -2164], eye: 1.8, look: [-989.6, 15, -2192] }
};

// ── 월대 앞 해태 한 쌍 + 광장 전통 가로등 (청크 좌표에 직접 놓음, 바닥 높이는 아래로 쏴서 잼)
function buildHaetae(stoneMat, darkMat) {
  const g = new THREE.Group();
  const parts = [];
  const sph = (rx, ry, rz, x, y, z) => {
    const s = new THREE.SphereGeometry(1, 14, 10);
    s.scale(rx, ry, rz);
    s.translate(x, y, z);
    parts.push(s);
  };
  // 받침돌
  parts.push(boxAt(2.6, 1.6, 3.4, 0, 0.8, 0));
  parts.push(boxAt(2.9, 0.3, 3.7, 0, 1.75, 0));
  // 앉은 몸: 엉덩이·가슴·앞다리·머리·갈기
  sph(0.95, 0.85, 1.05, 0, 2.75, -0.55);
  sph(0.8, 1.05, 0.75, 0, 3.35, 0.35);
  for (const sx of [-0.45, 0.45]) {
    const leg = new THREE.CylinderGeometry(0.22, 0.28, 1.5, 8);
    leg.translate(sx, 2.65, 0.85);
    parts.push(leg);
    sph(0.3, 0.18, 0.38, sx, 1.98, 1.0);
    sph(0.32, 0.45, 0.6, sx * 1.6, 2.35, -0.6);
  }
  sph(0.72, 0.68, 0.72, 0, 4.55, 0.55);
  sph(0.5, 0.38, 0.5, 0, 4.25, 1.15); // 주둥이
  sph(0.85, 0.55, 0.5, 0, 4.85, 0.2); // 갈기
  for (const sx of [-0.32, 0.32]) sph(0.16, 0.12, 0.1, sx, 4.75, 1.2); // 눈두덩
  const horn = new THREE.ConeGeometry(0.16, 0.6, 8);
  horn.translate(0, 5.35, 0.45);
  parts.push(horn);
  // 꼬리: 말려 올라감
  sph(0.28, 0.6, 0.28, 0, 3.0, -1.55);
  const body = new THREE.Mesh(mergeGeometries(parts), stoneMat);
  body.name = 'GhmHaetae';
  g.add(body);
  const eyes = [];
  for (const sx of [-0.3, 0.3]) {
    const e = new THREE.SphereGeometry(0.07, 6, 5);
    e.translate(sx, 4.72, 1.29);
    eyes.push(e);
  }
  g.add(new THREE.Mesh(mergeGeometries(eyes), darkMat));
  return g;
}

function buildLamp(metal, glass) {
  const g = new THREE.Group();
  const p = [];
  p.push(boxAt(0.7, 0.5, 0.7, 0, 0.25, 0));
  const pole = new THREE.CylinderGeometry(0.11, 0.15, 5.2, 8);
  pole.translate(0, 2.9, 0);
  p.push(pole);
  p.push(boxAt(1.1, 0.12, 1.1, 0, 5.55, 0));
  const roof = new THREE.ConeGeometry(0.85, 0.55, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 6.65, 0);
  p.push(roof);
  for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) p.push(boxAt(0.08, 0.85, 0.08, x, 5.98, z));
  const m = new THREE.Mesh(mergeGeometries(p), metal);
  m.name = 'GhmLampPost';
  g.add(m);
  const lan = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.8, 0.78), glass);
  lan.position.y = 5.98;
  lan.name = 'GhmLampGlass';
  g.add(lan);
  return g;
}

export function buildGwanghwamunProps(model) {
  const root = new THREE.Group();
  root.name = 'GwanghwamunPlazaProps';
  const lite = TV_BROWSER;
  const stone = new THREE.MeshStandardMaterial({ name: 'GhmHaetaeStone', color: '#b7ae9f', roughness: 0.9, emissive: '#ffb066', emissiveIntensity: 0 });
  const dark = new THREE.MeshStandardMaterial({ name: 'GhmHaetaeEye', color: '#1d1b19', roughness: 0.6 });
  const metal = new THREE.MeshStandardMaterial({ name: 'GhmLampMetal', color: '#26282b', roughness: 0.45, metalness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ name: 'GhmLampGlass', color: '#f4e7c4', roughness: 0.35, emissive: '#ffcf7a', emissiveIntensity: 0.05 });
  for (const m of [stone, dark, metal, glass]) m.userData.sharedMat = true;

  // 바닥 높이: 이 청크의 광장·땅 메시로만 잼
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const floors = [];
  model.traverse((o) => {
    if (o.isMesh && !o.userData.overlay && /Plaza_Hero|Terrain|Roads|Trails/.test(o.name)) floors.push(o);
  });
  const ray = new THREE.Raycaster();
  const groundY = (x, z, fallback) => {
    const from = new THREE.Vector3(x, 60, z).applyMatrix4(model.matrixWorld);
    ray.set(from, new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObjects(floors, false)[0];
    return hit ? hit.point.applyMatrix4(inv).y : fallback;
  };

  // 해태: 월대 남쪽 끝 양옆(옛 공 모양 해태 자리), 광장(남쪽)을 바라봄
  for (const [x, z] of [[-1028.8, -2700], [-988.5, -2698.4]]) {
    const h = buildHaetae(stone, dark);
    h.position.set(x, 3.3, z);
    h.scale.setScalar(0.95);
    root.add(h);
  }
  // 가로등: 월대 앞 차도를 침범하지 않도록 광장 북단·동서 연석 가장자리로 정렬
  const lamps = [];
  for (const [x, z] of [
    [-1034.5, -2696.2], [-981.5, -2696.2],
    [-1038.5, -2656.5], [-990.5, -2656.5],
    [-1038.5, -2632.0], [-990.5, -2632.0],
    [-1038.5, -2608.0], [-990.5, -2608.0]
  ]) {
    const y = groundY(x, z, 1.45);
    if (y === null || y > 6) continue;
    const l = buildLamp(metal, glass);
    l.position.set(x, y, z);
    root.add(l);
    lamps.push(l);
  }
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !lite;
      o.receiveShadow = !lite;
    }
  });
  function setNight(b) {
    glass.emissiveIntensity = 0.05 + 2.6 * b;
    stone.emissiveIntensity = 0.12 * b;
  }
  return { root, setNight };
}

// 경복궁 전각·다른 한옥 모델이 같은 지붕·단청·창호를 쓰도록 내보냄
export { rng, canvasTex, stoneTex, tileTex, rafterTex, eaveTex, dancheongTex, bracketTex, latticeTex, roofGeometry, boxAt, ringBand, worldUV };
