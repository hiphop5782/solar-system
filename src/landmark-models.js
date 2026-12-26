// 클로드가 직접 만든 명소 모델들 (실제 사진 비례 참고). 단위는 m, +Y 위, 정면은 +Z.
// 각 build 함수는 { root, setNight(b), tick(dt, t) } 를 돌려줌.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// Keep the procedural figure for distant views and failed downloads.
function plazaFigure(root, figure, name, materials) {
  const lod = new THREE.LOD();
  lod.position.copy(figure.position);
  figure.position.set(0, 0, 0);
  lod.addLevel(figure, 0);
  root.add(lod);
  let night = 0;
  const url = new URL('./assets/models/plaza-' + name + '.glb', import.meta.url);
  new GLTFLoader().load(url.href, ({ scene }) => {
    scene.scale.copy(figure.scale);
    scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.userData.overlay = true;
      const m = mesh.material;
      m.envMap = envCube();
      m.userData.envBase = name === 'king' ? 1.05 : 0.85;
      m.emissive.copy(materials[0].emissive);
      m.emissiveIntensity = materials[0].emissiveIntensity;
      materials.push(m);
    });
    setEnvNight(scene, night);
    lod.levels[0].distance = 115;
    lod.addLevel(scene, 0);
  }, undefined, error => console.warn('Plaza statue fallback:', name, error));
  return b => { night = b; };
}

const TAU = Math.PI * 2;

// ---------- 공용 도우미 ----------
function canvasTex(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

// 청동·구리 녹 얼룩 무늬
function patinaTex(base, spot, seed) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = r() < 0.5 ? spot : 'rgba(0,0,0,0.10)';
      g.globalAlpha = 0.06 + r() * 0.12;
      const s = 2 + r() * 14;
      g.beginPath();
      g.ellipse(r() * w, r() * h, s, s * (0.3 + r()), r() * 3, 0, TAU);
      g.fill();
    }
    // 위에서 흘러내린 세로 녹 줄
    for (let i = 0; i < 60; i++) {
      g.globalAlpha = 0.05 + r() * 0.08;
      g.fillStyle = spot;
      g.fillRect(r() * w, 0, 1 + r() * 3, h * (0.3 + r() * 0.7));
    }
    g.globalAlpha = 1;
  }, { repeat: true });
}

// 돌 표면 (줄눈 블록)
function stoneTex(base, seed, rows = 6, cols = 3) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
      g.fillRect(r() * w, r() * h, 2, 2);
    }
    g.strokeStyle = 'rgba(0,0,0,0.18)';
    g.lineWidth = 2;
    const rh = h / rows;
    for (let y = 0; y < rows; y++) {
      g.beginPath();
      g.moveTo(0, y * rh);
      g.lineTo(w, y * rh);
      g.stroke();
      const off = (y % 2) * (w / cols / 2);
      for (let x = 0; x <= cols; x++) {
        g.beginPath();
        g.moveTo(x * (w / cols) + off, y * rh);
        g.lineTo(x * (w / cols) + off, (y + 1) * rh);
        g.stroke();
      }
    }
  }, { repeat: true });
}

// 철골 격자 (X자 대각 + 가로대). 빈 칸은 alphaTest로 뚫림
function latticeTex(arch = false) {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#fff';
    g.lineCap = 'square';
    g.lineWidth = 22;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(w, h);
    g.moveTo(w, 0); g.lineTo(0, h);
    g.stroke();
    g.lineWidth = 30;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(w, 0);
    g.moveTo(0, h); g.lineTo(w, h);
    g.moveTo(0, 0); g.lineTo(0, h);
    g.moveTo(w, 0); g.lineTo(w, h);
    g.stroke();
    if (arch) {
      // 아치 구멍 (가운데를 둥글게 비움)
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      g.moveTo(w * 0.12, h);
      g.lineTo(w * 0.12, h * 0.55);
      g.ellipse(w / 2, h * 0.55, w * 0.38, h * 0.42, 0, Math.PI, 0);
      g.lineTo(w * 0.88, h);
      g.closePath();
      g.fill();
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = '#fff';
      g.lineWidth = 22;
      g.beginPath();
      g.ellipse(w / 2, h * 0.55, w * 0.38, h * 0.42, 0, Math.PI, 0);
      g.stroke();
    }
  }, { repeat: true, srgb: true });
  // 멀리서 밉맵으로 가는 선이 사라지지 않게 (alphaTest 유지)
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

// 창 격자 (낮: 어두운 유리 + 흰 틀, 밤용 발광 맵 따로)
function windowTex(cols, rows, frame = '#e5e7eb', glass = '#2b3a4a', seed = 3) {
  const day = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = frame;
    g.fillRect(0, 0, w, h);
    const r = rng(seed);
    const cw = w / cols;
    const rh = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const l = 0.85 + r() * 0.3;
        g.fillStyle = glass;
        g.globalAlpha = l;
        g.fillRect(x * cw + 2, y * rh + 3, cw - 4, rh - 6);
      }
    }
    g.globalAlpha = 1;
  }, { repeat: true });
  const night = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    const r = rng(seed + 7);
    const cw = w / cols;
    const rh = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        g.fillStyle = `rgba(255, ${200 + r() * 40}, ${140 + r() * 60}, ${0.55 + r() * 0.45})`;
        g.fillRect(x * cw + 2, y * rh + 3, cw - 4, rh - 6);
      }
    }
  }, { repeat: true });
  return { day, night };
}

function lathe(profile, segs, mat, wobble, phiStart = 0, phiLength = TAU) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  const geo = new THREE.LatheGeometry(pts, segs, phiStart, phiLength);
  if (wobble) {
    const p = geo.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.x, v.z);
      const k = wobble(a, v.y);
      p.setXYZ(i, v.x * k, v.y, v.z * k);
    }
    geo.computeVertexNormals();
  }
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ---------- 실사 재료 도구 ----------
// 하늘 반사용 큐브맵 (환경맵 없는 장면이라 금속·유리가 밋밋해지는 걸 막음). 위는 하늘, 가운데 밝은 지평선, 아래는 땅.
let ENV = null;
export function envCube() {
  if (ENV) return ENV;
  const S = 128;
  const side = (sun) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, '#6fa8de');
    gr.addColorStop(0.42, '#b9d6ee');
    gr.addColorStop(0.5, '#eef3f5');
    gr.addColorStop(0.53, '#9a9a90');
    gr.addColorStop(0.7, '#6a675d');
    gr.addColorStop(1, '#3c3a34');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    // 지평선의 먼 건물·산 실루엣 (반사에 줄무늬가 생겨 진짜 금속처럼 보임)
    const r = rng(sun ? 5 : 9);
    g.fillStyle = 'rgba(70,78,88,0.55)';
    for (let x = 0; x < S; x += 4 + r() * 6) {
      const h = 2 + r() * 12;
      g.fillRect(x, S * 0.51 - h, 3 + r() * 5, h);
    }
    if (sun) {
      const sg = g.createRadialGradient(S * 0.65, S * 0.22, 0, S * 0.65, S * 0.22, S * 0.3);
      sg.addColorStop(0, 'rgba(255,252,236,1)');
      sg.addColorStop(0.15, 'rgba(255,246,214,0.85)');
      sg.addColorStop(1, 'rgba(255,246,214,0)');
      g.fillStyle = sg;
      g.fillRect(0, 0, S, S);
    }
    return c;
  };
  const flat = (top) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.72);
    if (top) {
      gr.addColorStop(0, '#9cc7ee');
      gr.addColorStop(1, '#6fa8de');
    } else {
      gr.addColorStop(0, '#2f2d28');
      gr.addColorStop(1, '#4a4840');
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    return c;
  };
  ENV = new THREE.CubeTexture([side(true), side(false), flat(true), flat(false), side(false), side(false)]);
  ENV.colorSpace = THREE.SRGBColorSpace;
  ENV.needsUpdate = true;
  ENV.userData.sharedTex = true;
  return ENV;
}

// 흑백 요철(범프) 텍스처: 밝을수록 튀어나옴
function bumpTex(w, h, draw, rep = [1, 1]) {
  const t = canvasTex(w, h, draw, { repeat: true, srgb: false });
  t.repeat.set(rep[0], rep[1]);
  return t;
}

// 옷 주름: 세로로 흐르는 굵고 가는 주름 + 잔 얼룩
function foldBump(seed, folds = 9) {
  return bumpTex(256, 256, (g, w, h) => {
    const r = rng(seed);
    const img = g.createImageData(w, h);
    const ph = [];
    for (let k = 0; k < 4; k++) ph.push([r() * TAU, (k + 1) * folds * (0.6 + r() * 0.5), 0.5 / (k + 1)]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let v = 0;
        const u = x / w;
        const sway = Math.sin((y / h) * TAU * 1.3 + ph[0][0]) * 0.02;
        for (const [p0, f, a] of ph) v += Math.sin((u + sway) * TAU * Math.round(f) + p0) * a;
        v = 0.5 + v * 0.55;
        const i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v * 255));
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
}

// 두정갑(징 박은 갑옷): 가로 단마다 둥근 징이 줄지어 박힘
function studMaps(seed) {
  const draw = (bump) => (g, w, h) => {
    g.fillStyle = bump ? '#606060' : '#3f4b3f';
    g.fillRect(0, 0, w, h);
    const r = rng(seed);
    const rows = 8;
    const rh = h / rows;
    for (let y = 0; y < rows; y++) {
      // 단 사이 홈
      g.fillStyle = bump ? '#202020' : 'rgba(0,0,0,0.35)';
      g.fillRect(0, y * rh, w, 3);
      if (!bump) {
        g.fillStyle = `rgba(120,160,130,${0.05 + r() * 0.08})`;
        g.fillRect(0, y * rh + 3, w, rh - 3);
      }
      for (let x = 0; x < 12; x++) {
        const cx = (x + 0.5 + (y % 2) * 0.5) * (w / 12);
        const cy = y * rh + rh * 0.55;
        const gr = g.createRadialGradient(cx, cy - 1, 0, cx, cy, 6);
        if (bump) {
          gr.addColorStop(0, '#ffffff');
          gr.addColorStop(1, '#606060');
        } else {
          gr.addColorStop(0, '#9fb79e');
          gr.addColorStop(0.6, '#536653');
          gr.addColorStop(1, 'rgba(40,50,40,0)');
        }
        g.fillStyle = gr;
        g.beginPath();
        g.arc(cx, cy, 6, 0, TAU);
        g.fill();
      }
    }
  };
  const map = canvasTex(256, 256, draw(false), { repeat: true });
  const bump = canvasTex(256, 256, draw(true), { repeat: true, srgb: false });
  return { map, bump };
}

// 돌 요철 (줄눈 홈 + 잔 거칠기)
function stoneBump(seed, rows = 6, cols = 3) {
  return bumpTex(256, 256, (g, w, h) => {
    g.fillStyle = '#9a9a9a';
    g.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 4000; i++) {
      const v = 120 + r() * 70;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
    g.fillStyle = '#303030';
    const rh = h / rows;
    for (let y = 0; y < rows; y++) {
      g.fillRect(0, y * rh, w, 3);
      const off = (y % 2) * (w / cols / 2);
      for (let x = 0; x <= cols; x++) g.fillRect(x * (w / cols) + off, y * rh, 3, rh);
    }
  });
}

// 부조 판: 물결과 배(이순신) / 흩어진 한글 자모(세종)
function reliefMaps(kind, seed) {
  const draw = (bump) => (g, w, h) => {
    g.fillStyle = bump ? '#404040' : '#3a4436';
    g.fillRect(0, 0, w, h);
    const r = rng(seed);
    g.strokeStyle = bump ? '#d8d8d8' : 'rgba(140,170,140,0.55)';
    g.fillStyle = bump ? '#e0e0e0' : 'rgba(130,160,130,0.6)';
    if (kind === 'sea') {
      g.lineWidth = 5;
      for (let k = 0; k < 6; k++) {
        const y0 = h * (0.55 + k * 0.08);
        g.beginPath();
        for (let x = 0; x <= w; x += 6) g.lineTo(x, y0 + Math.sin(x * 0.06 + k) * 6);
        g.stroke();
      }
      for (let k = 0; k < 3; k++) {
        // 거북선·판옥선 실루엣
        const cx = w * (0.18 + k * 0.32);
        const cy = h * 0.5;
        g.beginPath();
        g.moveTo(cx - 34, cy);
        g.quadraticCurveTo(cx, cy + 22, cx + 34, cy);
        g.lineTo(cx + 26, cy - 14);
        g.lineTo(cx - 26, cy - 14);
        g.closePath();
        g.fill();
        g.fillRect(cx - 3, cy - 46, 4, 32);
        g.beginPath();
        g.moveTo(cx + 1, cy - 46);
        g.lineTo(cx + 24, cy - 24);
        g.lineTo(cx + 1, cy - 18);
        g.closePath();
        g.fill();
      }
    } else {
      g.font = 'bold 34px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const jamo = 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ';
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 7; x++) {
          g.fillText(jamo[Math.floor(r() * jamo.length)], (x + 0.5 + (y % 2) * 0.3) * (w / 7), (y + 0.5) * (h / 5));
        }
      }
    }
    // 테두리
    g.lineWidth = 8;
    g.strokeRect(4, 4, w - 8, h - 8);
  };
  return {
    map: canvasTex(256, 256, draw(false)),
    bump: canvasTex(256, 256, draw(true), { srgb: false })
  };
}

// 실사 재료 묶음: 금속은 하늘 반사, 밤엔 반사를 줄임 (overlay 쪽에서 envMapIntensity를 낮춤)
function metalMat(name, map, { bump = null, bumpScale = 1.5, metalness = 0.7, roughness = 0.42, env = 1.0, emissive = 0x000000, emissiveIntensity = 0.5 } = {}) {
  const m = new THREE.MeshStandardMaterial({
    name,
    map,
    bumpMap: bump,
    bumpScale,
    metalness,
    roughness,
    envMap: envCube(),
    envMapIntensity: env,
    emissive: new THREE.Color(emissive),
    emissiveIntensity
  });
  m.userData.envBase = env;
  return m;
}

function stoneMat(name, color, seed, rows, cols, extra = {}) {
  const m = new THREE.MeshStandardMaterial({
    name,
    map: stoneTex(color, seed, rows, cols),
    bumpMap: stoneBump(seed, rows, cols),
    bumpScale: 1.2,
    roughness: 0.82,
    envMap: envCube(),
    envMapIntensity: 0.25,
    ...extra
  });
  m.userData.envBase = 0.25;
  return m;
}

// 얼굴: 눈두덩·코·입·귀·콧수염·턱수염 (청동상은 표면이 하나라 굵직하게)
function addFace(parent, { x = 0, y, z, r, mat, dark, beard = 0.3, mustache = true }) {
  const head = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), mat);
  head.scale.set(0.86, 1.1, 0.95);
  head.position.set(x, y, z);
  head.castShadow = true;
  parent.add(head);
  const fz = z + r * 0.88;
  // 눈썹 뼈 + 움푹한 눈
  const brow = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.09, r * 0.55, 3, 8), mat);
  brow.rotation.z = Math.PI / 2;
  brow.position.set(x, y + r * 0.22, fz - r * 0.04);
  parent.add(brow);
  for (const s of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.12, 10, 8), dark);
    eye.scale.set(1.3, 0.6, 0.5);
    eye.position.set(x + s * r * 0.3, y + r * 0.08, fz - r * 0.06);
    parent.add(eye);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(r * 0.2, 8, 6), mat);
    ear.scale.set(0.4, 1.0, 0.7);
    ear.position.set(x + s * r * 0.86, y, z);
    parent.add(ear);
    // 광대
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(r * 0.22, 8, 6), mat);
    cheek.position.set(x + s * r * 0.36, y - r * 0.12, fz - r * 0.2);
    parent.add(cheek);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(r * 0.13, r * 0.42, 4), mat);
  nose.rotation.x = Math.PI / 2 + 0.35;
  nose.rotation.y = Math.PI / 4;
  nose.position.set(x, y - r * 0.05, fz + r * 0.1);
  parent.add(nose);
  if (mustache) {
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.05, r * 0.32, 3, 6), dark);
      m.rotation.z = Math.PI / 2 + s * 0.45;
      m.position.set(x + s * r * 0.16, y - r * 0.34, fz - r * 0.02);
      parent.add(m);
    }
  }
  if (beard > 0) {
    const b = new THREE.Mesh(new THREE.ConeGeometry(r * 0.3, beard, 8), mat);
    b.rotation.x = Math.PI - 0.3;
    b.position.set(x, y - r * 0.62 - beard * 0.35, fz - r * 0.12 + beard * 0.12);
    parent.add(b);
  }
  return head;
}

// 주먹 (엄지 포함)
function addFist(parent, p, r, mat) {
  const f = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
  f.scale.set(0.85, 1.1, 1.0);
  f.position.set(...p);
  parent.add(f);
  const t = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.32, r * 0.6, 3, 6), mat);
  t.position.set(p[0], p[1] + r * 0.3, p[2] + r * 0.6);
  t.rotation.x = 0.8;
  parent.add(t);
}

// 편 손바닥 (정면을 향함) + 손가락 넷 + 엄지
function addOpenHand(parent, p, size, mat, side = 1) {
  const g = new THREE.Group();
  g.position.set(...p);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(size * 0.9, size, size * 0.3), mat);
  g.add(palm);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(size * 0.1, size * (i === 0 || i === 3 ? 0.45 : 0.6), 3, 6), mat);
    f.position.set((i - 1.5) * size * 0.22, size * 0.8, 0);
    f.rotation.x = -0.25;
    g.add(f);
  }
  const th = new THREE.Mesh(new THREE.CapsuleGeometry(size * 0.12, size * 0.4, 3, 6), mat);
  th.position.set(side * size * 0.55, size * 0.1, size * 0.1);
  th.rotation.z = side * -0.8;
  g.add(th);
  parent.add(g);
  return g;
}

// 곡선을 따라 가는 관 (옷깃 테두리 등)
function tubeAlong(points, r, mat, segs = 48) {
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q))), segs, r, 6, false), mat);
  m.castShadow = true;
  return m;
}

// 밤에 반사를 줄이고 조명을 받는 느낌으로
export function setEnvNight(root, b) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m && m.userData && m.userData.envBase !== undefined) m.envMapIntensity = m.userData.envBase * (1 - 0.8 * b);
    }
  });
}

// 두 점 사이 캡슐 (팔·다리)
function limb(a, b, r, mat) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, len), 4, 10), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  m.castShadow = true;
  return m;
}

// 두 점 사이 원뿔대 (소매·막대)
function strut(a, b, r0, r1, mat, segs = 10) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, segs), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  m.castShadow = true;
  return m;
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// 사각 뿔대의 네 면 (아래 반폭 w0, 위 반폭 w1) — 격자 탑 몸통용
function frustumFaces(y0, y1, w0, w1, mat, uRep, vRep) {
  const pos = [];
  const uv = [];
  const idx = [];
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1], [1, 1]];
  for (let f = 0; f < 4; f++) {
    const [ax, az] = corners[f];
    const [bx, bz] = corners[f + 1];
    const base = pos.length / 3;
    pos.push(ax * w0, y0, az * w0, bx * w0, y0, bz * w0, bx * w1, y1, bz * w1, ax * w1, y1, az * w1);
    uv.push(0, 0, uRep, 0, uRep, vRep, 0, vRep);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

function glowMat(color) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false });
}

// ---------- 이순신 장군 동상 (광화문광장) ----------
// 실제: 동상 6.5m + 기단 10.5m. 징 박은 두정갑 갑옷이 발목까지 내려오고(앞이 갈라짐), 투구에 상모, 오른손에 칼집째 세운 긴 환도.
// 짙은 청동에 푸른 녹. 남쪽(숭례문 쪽)을 바라봄.
export function buildYiSunsinStatue() {
  const root = new THREE.Group();
  root.name = 'Ov_YiSunsin';
  const studs = studMaps(13);
  studs.map.repeat.set(9, 3);
  studs.bump.repeat.set(9, 3);
  const bronze = metalMat('OvBronze', patinaTex('#4d5a49', '#6f9a82', 11), { bump: foldBump(14, 6), bumpScale: 1.2, metalness: 0.65, roughness: 0.45, env: 0.9, emissive: 0x0f1a14 });
  const darkBronze = metalMat('OvBronzeDark', patinaTex('#2f3830', '#55786a', 12), { metalness: 0.6, roughness: 0.5, env: 0.7, emissive: 0x0a100c });
  const armor = metalMat('OvBronzeArmor', studs.map, { bump: studs.bump, bumpScale: 2.5, metalness: 0.6, roughness: 0.45, env: 0.85, emissive: 0x0f1a14 });
  const robeFold = foldBump(15, 7);
  robeFold.repeat.set(1, 1);
  const robe = metalMat('OvBronzeRobe', patinaTex('#3a4538', '#638a74', 16), { bump: robeFold, bumpScale: 3, metalness: 0.55, roughness: 0.5, env: 0.7, emissive: 0x0a100c });
  const coat = armor.clone();
  coat.side = THREE.DoubleSide;
  coat.userData.envBase = armor.userData.envBase;
  const shadowDark = new THREE.MeshStandardMaterial({ name: 'OvBronzeShadow', color: 0x111511, roughness: 0.9 });
  const granite = stoneMat('OvGranite', '#d8d3c8', 5, 8, 3);
  const graniteDark = stoneMat('OvGraniteDark', '#a39e93', 6, 4, 2);
  const sea = reliefMaps('sea', 17);
  const relief = metalMat('OvBronzeRelief', sea.map, { bump: sea.bump, bumpScale: 4, metalness: 0.55, roughness: 0.5, env: 0.6, emissive: 0x0a100c });

  // ---- 기단 (0~9.6m) ----
  const ped = new THREE.Group();
  ped.add(box(6.2, 0.45, 6.2, granite, 0, 0.22, 0));
  ped.add(box(5.6, 0.45, 5.6, graniteDark, 0, 0.67, 0));
  ped.add(box(5.1, 0.5, 5.1, granite, 0, 1.15, 0));
  // 몸체: 아래가 살짝 넓은 사각 뿔대
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.95 * Math.SQRT2, 2.2 * Math.SQRT2, 6.6, 4, 1), granite);
  body.rotation.y = Math.PI / 4;
  body.position.y = 1.4 + 3.3;
  body.castShadow = true;
  body.receiveShadow = true;
  ped.add(body);
  // 네 면 청동 부조판 (바다와 배)
  for (let f = 0; f < 4; f++) {
    const a = (f * Math.PI) / 2;
    const panel = box(2.6, 2.0, 0.12, relief, Math.sin(a) * 2.13, 3.1, Math.cos(a) * 2.13);
    panel.rotation.y = a;
    ped.add(panel);
    // 위쪽 글씨판 자리 (어두운 돌)
    const plate = box(1.8, 2.3, 0.1, graniteDark, Math.sin(a) * 2.04, 6.1, Math.cos(a) * 2.04);
    plate.rotation.y = a;
    ped.add(plate);
  }
  // 처마: 위로 갈수록 넓어지는 몰딩 3단
  const mold = (w0, w1, h, y, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(w1 * Math.SQRT2, w0 * Math.SQRT2, h, 4, 1), mat);
    m.rotation.y = Math.PI / 4;
    m.position.y = y;
    m.castShadow = true;
    ped.add(m);
  };
  mold(1.95, 2.25, 0.35, 8.17, granite);
  mold(2.25, 2.3, 0.3, 8.5, graniteDark);
  mold(2.3, 2.05, 0.35, 8.82, granite);
  mold(1.85, 1.85, 0.55, 9.27, granite);
  root.add(ped);

  // ---- 장군 (기단 위, 약 7m) ----
  const fig = new THREE.Group();
  fig.position.y = 9.55;
  fig.scale.setScalar(1.08);
  // 신 (갑옷 자락 밑으로 코만 보임)
  fig.add(limb([-0.32, 0.14, 0.2], [-0.36, 0.14, 0.72], 0.16, darkBronze));
  fig.add(limb([0.32, 0.14, 0.2], [0.36, 0.14, 0.72], 0.16, darkBronze));
  // 안 두루마기 (갑옷 갈라진 앞으로 보임)
  fig.add(lathe([[0.8, 0.3], [0.78, 0.9], [0.7, 2.0], [0.64, 2.98]], 40, robe, (a, y) => 1 + 0.03 * Math.sin(a * 10)));
  // 두정갑 갑옷: 앞이 갈라진 긴 자락 (phi 0 = 정면)
  const gap = 0.32;
  const coatProfile = [[1.04, 0.42], [1.02, 0.55], [0.92, 1.45], [0.8, 2.35], [0.72, 3.0]];
  const coatMesh = lathe(coatProfile, 48, coat, (a, y) => 1 + 0.035 * Math.sin(a * 9 + 0.6) * (1 - y / 3.2), gap, TAU - gap * 2);
  fig.add(coatMesh);
  // 갑옷 테두리 (앞섶 두 줄 + 밑단)
  const rAt = (y) => {
    for (let i = 0; i < coatProfile.length - 1; i++) {
      const [r0, y0] = coatProfile[i];
      const [r1, y1] = coatProfile[i + 1];
      if (y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
    }
    return coatProfile[coatProfile.length - 1][0];
  };
  for (const s of [1, -1]) {
    const pts = [];
    for (let y = 0.45; y <= 3.0; y += 0.25) pts.push([Math.sin(s * gap) * rAt(y) * 1.01, y, Math.cos(gap) * rAt(y) * 1.01]);
    fig.add(tubeAlong(pts, 0.045, darkBronze, 24));
  }
  const hem = [];
  for (let k = 0; k <= 40; k++) {
    const a = gap + (k / 40) * (TAU - gap * 2);
    hem.push([Math.sin(a) * 1.05, 0.44, Math.cos(a) * 1.05]);
  }
  fig.add(tubeAlong(hem, 0.05, darkBronze, 80));
  // 허리띠 + 띠돈
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.075, 8, 40), darkBronze);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 3.0;
  fig.add(belt);
  fig.add(box(0.26, 0.2, 0.08, bronze, 0, 3.0, 0.75));
  // 띠 매듭 늘어짐
  fig.add(limb([0.12, 2.95, 0.74], [0.2, 2.35, 0.84], 0.04, darkBronze));
  fig.add(limb([-0.1, 2.95, 0.74], [-0.16, 2.45, 0.82], 0.04, darkBronze));
  // 가슴 갑옷
  const chest = lathe([[0.72, 2.98], [0.8, 3.5], [0.84, 4.05], [0.72, 4.5], [0.36, 4.74]], 40, armor);
  chest.scale.set(1.06, 1, 0.86);
  fig.add(chest);
  // 호심경 (앞뒤 둥근 거울판 + 테)
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.05, 24), bronze);
    m.rotation.x = Math.PI / 2;
    m.position.set(0, 3.95, s * 0.72);
    fig.add(m);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.025, 6, 24), darkBronze);
    rim.position.set(0, 3.95, s * 0.745);
    fig.add(rim);
  }
  // 견갑 2겹
  for (const s of [1, -1]) {
    for (const [r, y, out] of [[0.42, 4.45, 0], [0.4, 4.22, 0.1]]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, TAU, 0, Math.PI / 2), coat);
      p.scale.set(1, 0.55, 1.1);
      p.position.set(s * (0.74 + out), y, 0);
      p.rotation.z = s * -0.5;
      fig.add(p);
    }
  }
  // 팔: 오른팔(-X)은 칼자루를 쥐고, 왼팔은 옆에 내림
  const arm = (s, el, hand) => {
    fig.add(strut([s * 0.78, 4.35, 0], el, 0.24, 0.27, armor, 12));
    fig.add(strut(el, hand, 0.2, 0.15, darkBronze, 12)); // 팔토시
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 14), bronze);
    cuff.position.set(...el.map((v, i) => v + (hand[i] - v) * 0.85));
    cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...hand).sub(new THREE.Vector3(...el)).normalize());
    fig.add(cuff);
  };
  arm(-1, [-0.98, 3.62, 0.18], [-0.74, 3.42, 0.7]);
  arm(1, [0.98, 3.6, 0.06], [0.9, 2.95, 0.24]);
  addFist(fig, [-0.71, 3.38, 0.76], 0.14, bronze);
  addFist(fig, [0.89, 2.85, 0.27], 0.14, bronze);
  // 환도: 칼집째 세움 (끝은 발 앞), 칼집 고리 3개, 둥근 코등이, 손잡이, 칼끈
  const tip = [-0.66, 0.28, 1.0];
  const top = [-0.71, 3.2, 0.77];
  fig.add(strut(tip, top, 0.085, 0.11, darkBronze, 10));
  for (const t of [0.15, 0.55, 0.85]) {
    const q = tip.map((v, i) => v + (top[i] - v) * t);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.06, 12), bronze);
    band.position.set(...q);
    fig.add(band);
  }
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 20), bronze);
  guard.position.set(-0.71, 3.24, 0.77);
  fig.add(guard);
  fig.add(strut([-0.71, 3.27, 0.77], [-0.71, 3.92, 0.76], 0.06, 0.055, darkBronze, 8));
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), bronze);
  pommel.position.set(-0.71, 3.95, 0.76);
  fig.add(pommel);
  fig.add(limb([-0.71, 3.93, 0.76], [-0.62, 3.45, 0.86], 0.02, darkBronze));
  // 목 + 갑옷 깃
  fig.add(strut([0, 4.7, 0.02], [0, 4.98, 0.04], 0.17, 0.15, bronze));
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.06, 6, 24), armor);
  collar.rotation.x = Math.PI / 2 - 0.15;
  collar.position.set(0, 4.78, 0.03);
  fig.add(collar);
  // 얼굴 (콧수염·짧은 수염)
  addFace(fig, { y: 5.22, z: 0.04, r: 0.31, mat: bronze, dark: shadowDark, beard: 0.26 });
  // 투구: 세로 골이 진 둥근 몸체 + 챙 + 앞 차양 + 옆뒤 드림 + 정수리 받침·뿔·상모
  fig.add(lathe([[0.4, 5.4], [0.38, 5.48], [0.35, 5.64], [0.27, 5.79], [0.12, 5.89], [0.001, 5.91]], 32, darkBronze, (a) => 1 + 0.035 * Math.cos(a * 8)));
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.035, 6, 32), bronze);
  brim.rotation.x = Math.PI / 2;
  brim.position.y = 5.41;
  fig.add(brim);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.03, 20, 1, false, -0.7, 1.4), darkBronze);
  visor.position.set(0, 5.4, 0.02);
  visor.rotation.x = 0.12;
  fig.add(visor);
  const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 0.58, 24, 1, true, Math.PI * 0.42, Math.PI * 1.16), coat);
  drape.position.y = 5.13;
  fig.add(drape);
  fig.add(lathe([[0.08, 5.9], [0.1, 5.96], [0.06, 6.02]], 12, bronze));
  fig.add(strut([0, 6.0, 0], [0, 6.42, 0], 0.035, 0.01, darkBronze, 6));
  for (let k = 0; k < 7; k++) {
    // 상모 (정수리 술)
    const a = (k / 7) * TAU;
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 5), bronze);
    t.position.set(Math.sin(a) * 0.06, 5.98, Math.cos(a) * 0.06);
    t.rotation.set(Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9);
    fig.add(t);
  }
  const mats = [bronze, darkBronze, armor, coat, robe, relief];
  const updateFigure = plazaFigure(root, fig, 'admiral', mats);
  return {
    root,
    setNight(b) {
      updateFigure(b);
      const lit = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
      for (const m of mats) {
        m.emissive.setHex(0x0f1a14).lerp(new THREE.Color(0x6b5a32), lit);
        m.emissiveIntensity = 0.5 + 0.5 * lit;
      }
      granite.emissive.setHex(0x3a3328);
      granite.emissiveIntensity = 0.8 * lit;
      graniteDark.emissive.setHex(0x2a251d);
      graniteDark.emissiveIntensity = 0.8 * lit;
      setEnvNight(root, b);
    }
  };
}

// ---------- 세종대왕 동상 (광화문광장) ----------
// 실제: 앉은 금빛 청동상 6.2m + 기단 4.2m. 익선관과 곤룡포(가슴·양어깨 용무늬 보), 옥대.
// 왼손에 펼친 책, 오른손은 손바닥을 앞으로 살짝 듦. 기단 앞면에 '세종대왕', 옆면엔 한글 부조.
export function buildSejongStatue() {
  const root = new THREE.Group();
  root.name = 'Ov_Sejong';
  const goldFold = foldBump(21, 8);
  const gold = metalMat('OvGoldBronze', patinaTex('#c79f55', '#8a6630', 21), { bump: goldFold, bumpScale: 3, metalness: 0.78, roughness: 0.34, env: 1.1, emissive: 0x2a1d08, emissiveIntensity: 0.45 });
  const goldPlain = metalMat('OvGoldBronzePlain', patinaTex('#c9a258', '#8a6630', 23), { metalness: 0.78, roughness: 0.32, env: 1.1, emissive: 0x2a1d08, emissiveIntensity: 0.45 });
  const goldDark = metalMat('OvGoldBronzeDark', patinaTex('#7a5a2c', '#4a3418', 22), { metalness: 0.7, roughness: 0.42, env: 0.9, emissive: 0x1d1406, emissiveIntensity: 0.45 });
  const shadowDark = new THREE.MeshStandardMaterial({ name: 'OvGoldShadow', color: 0x2a1f10, roughness: 0.8 });
  const throneBump = bumpTex(256, 256, (g, w, h) => {
    // 구름·용 비늘 같은 소용돌이 부조
    g.fillStyle = '#505050';
    g.fillRect(0, 0, w, h);
    const r = rng(25);
    g.strokeStyle = '#e0e0e0';
    g.lineWidth = 6;
    for (let k = 0; k < 16; k++) {
      const cx = r() * w;
      const cy = r() * h;
      g.beginPath();
      for (let t = 0; t < 14; t += 0.2) g.lineTo(cx + Math.cos(t) * t * 2.2, cy + Math.sin(t) * t * 2.2);
      g.stroke();
    }
    g.lineWidth = 10;
    g.strokeRect(6, 6, w - 12, h - 12);
  });
  const throne = metalMat('OvThrone', patinaTex('#8a6634', '#5a4120', 24), { bump: throneBump, bumpScale: 4, metalness: 0.7, roughness: 0.42, env: 0.9, emissive: 0x1d1406, emissiveIntensity: 0.45 });
  const stone = stoneMat('OvGraniteWarm', '#cfc7b8', 8, 5, 3);
  const stoneDark = stoneMat('OvGraniteGrey', '#8f897e', 9, 3, 2);
  const jamo = reliefMaps('jamo', 26);
  const relief = metalMat('OvGoldRelief', jamo.map, { bump: jamo.bump, bumpScale: 4, metalness: 0.6, roughness: 0.45, env: 0.7, emissive: 0x1d1406, emissiveIntensity: 0.45 });
  relief.color.setHex(0xd8b878);
  // 앞면 글씨판 '세종대왕'
  const plaqueTex = canvasTex(512, 160, (g, w, h) => {
    g.fillStyle = '#2b2a27';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9b56a';
    g.font = 'bold 104px "Noto Serif KR", "Nanum Myeongjo", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('세종대왕', w / 2, h / 2 + 4);
  });
  const plaque = new THREE.MeshStandardMaterial({ name: 'OvSejongPlaque', map: plaqueTex, roughness: 0.6, emissive: new THREE.Color(0xd9b56a), emissiveMap: plaqueTex, emissiveIntensity: 0 });

  // ---- 기단 (0~4.2m): 옛 붉은 기단 자리(14×13m)를 덮도록 넓게 ----
  root.add(box(14.6, 0.45, 13.8, stone, 0, 0.22, 0));
  root.add(box(13.2, 0.45, 12.4, stoneDark, 0, 0.67, 0));
  root.add(box(11.2, 2.5, 9.8, stone, 0, 2.15, 0));
  // 앞면 글씨판, 옆·뒤 한글 부조
  root.add(box(4.4, 1.35, 0.1, plaque, 0, 2.2, 4.93));
  for (const s of [1, -1]) {
    root.add(box(0.1, 1.6, 6.8, relief, s * 5.63, 2.15, 0));
  }
  root.add(box(8.2, 1.6, 0.1, relief, 0, 2.15, -4.93));
  root.add(box(11.8, 0.4, 10.4, stoneDark, 0, 3.6, 0));
  root.add(box(10.8, 0.4, 9.4, stone, 0, 4.0, 0));

  const fig = new THREE.Group();
  fig.position.set(0, 4.2, -0.4);
  fig.scale.setScalar(1.27);
  // ---- 어좌 ----
  fig.add(box(2.9, 1.55, 1.9, throne, 0, 0.78, -0.25));
  fig.add(box(2.7, 0.25, 1.8, goldDark, 0, 1.67, -0.2));
  fig.add(box(2.9, 2.0, 0.3, throne, 0, 2.75, -1.1));
  const crest = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.3, 32, 1, false, Math.PI / 2, Math.PI), throne);
  crest.rotation.x = Math.PI / 2;
  crest.scale.set(1, 1, 0.42);
  crest.position.set(0, 3.74, -1.1);
  fig.add(crest);
  for (const s of [1, -1]) {
    fig.add(box(0.28, 0.5, 1.6, goldDark, s * 1.36, 2.05, -0.25));
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 14), goldDark);
    scroll.rotation.z = Math.PI / 2;
    scroll.position.set(s * 1.36, 2.12, 0.58);
    fig.add(scroll);
  }
  // ---- 앉은 아랫도리: 허벅지·무릎 위로 곤룡포가 덮여 발등까지 ----
  for (const s of [1, -1]) {
    fig.add(limb([s * 0.46, 2.0, -0.25], [s * 0.48, 2.0, 0.72], 0.42, gold));
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), gold);
    knee.scale.set(1.05, 0.9, 0.9);
    knee.position.set(s * 0.47, 2.0, 0.84);
    fig.add(knee);
    fig.add(limb([s * 0.42, 0.16, 1.05], [s * 0.44, 0.16, 1.4], 0.14, goldDark)); // 목화(신) 코
  }
  const drape = lathe([[1.14, 0.1], [1.17, 0.28], [1.12, 1.0], [1.08, 1.75], [1.04, 2.12], [0.7, 2.3]], 40, gold, (a, y) => 1 + 0.05 * Math.sin(a * 9) * (1 - y / 2.4));
  drape.scale.set(1.0, 1, 0.6);
  drape.position.set(0, 0, 0.66);
  fig.add(drape);
  // ---- 몸통 (곤룡포) ----
  const torso = lathe([[0.86, 1.85], [0.84, 2.4], [0.8, 3.0], [0.72, 3.38], [0.44, 3.62], [0.2, 3.72]], 40, gold);
  torso.scale.set(1.18, 1, 0.8);
  fig.add(torso);
  // 옥대 (배 앞에 느슨히 걸친 띠 + 옥판)
  const okdae = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.05, 6, 36), goldDark);
  okdae.rotation.x = Math.PI / 2 - 0.28;
  okdae.scale.set(1.15, 0.82, 1);
  okdae.position.set(0, 2.25, 0.05);
  fig.add(okdae);
  for (let k = -2; k <= 2; k++) {
    const pl = box(0.12, 0.09, 0.05, goldPlain, k * 0.24, 2.0 + Math.abs(k) * 0.035, 0.74 - Math.abs(k) * 0.05);
    fig.add(pl);
  }
  // 용무늬 보: 가슴과 양 어깨
  const boBump = bumpTex(128, 128, (g, w, h) => {
    g.fillStyle = '#404040';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 7;
    g.beginPath();
    for (let t = 0; t < 18; t += 0.15) g.lineTo(w / 2 + Math.cos(t) * t * 2.6, h / 2 + Math.sin(t) * t * 2.6);
    g.stroke();
    g.lineWidth = 8;
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.45, 0, TAU);
    g.stroke();
  });
  const boMat = goldPlain.clone();
  boMat.bumpMap = boBump;
  boMat.bumpScale = 1.5;
  boMat.userData.envBase = goldPlain.userData.envBase;
  const bo = (p, rx, ry) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 24), boMat);
    m.position.set(...p);
    m.rotation.set(rx, ry, 0, 'YXZ');
    fig.add(m);
  };
  bo([0, 2.98, 0.66], Math.PI / 2 - 0.15, 0);
  bo([0.72, 3.32, 0.12], Math.PI / 2 - 0.9, 1.1);
  bo([-0.72, 3.32, 0.12], Math.PI / 2 - 0.9, -1.1);
  // 둥근 깃 (단령)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.05, 6, 24), goldPlain);
  collar.rotation.x = Math.PI / 2 - 0.3;
  collar.position.set(0, 3.62, 0.08);
  fig.add(collar);
  // ---- 팔: 넓게 늘어진 소매 ----
  const sleeve = (s, el, wrist) => {
    fig.add(strut([s * 0.82, 3.35, 0], el, 0.24, 0.34, gold, 16));
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.36, 0.01, 20, 1, true), gold);
    const A = new THREE.Vector3(...el);
    const B = new THREE.Vector3(...wrist);
    const len = A.distanceTo(B) * 0.8;
    bell.geometry.dispose();
    bell.geometry = new THREE.CylinderGeometry(0.5, 0.34, len, 20, 1, true);
    bell.material = gold.clone();
    bell.material.side = THREE.DoubleSide;
    bell.material.userData.envBase = gold.userData.envBase;
    bell.position.copy(A).lerp(B, 0.42);
    bell.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    fig.add(bell);
    // 아래로 처진 소매 자락
    const flap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), gold);
    flap.scale.set(0.5, 0.75, 0.9);
    flap.position.copy(A).lerp(B, 0.55).add(new THREE.Vector3(0, -0.32, -0.05));
    fig.add(flap);
    fig.add(limb(el, wrist, 0.11, goldPlain));
  };
  sleeve(1, [1.02, 2.55, 0.35], [0.6, 2.44, 0.88]);
  sleeve(-1, [-1.02, 2.6, 0.38], [-0.8, 2.98, 0.95]);
  // 오른손: 손바닥을 앞으로
  addOpenHand(fig, [-0.77, 3.13, 1.02], 0.22, goldPlain, -1);
  // 왼손 + 펼친 책 (훈민정음)
  addFist(fig, [0.55, 2.42, 0.95], 0.12, goldPlain);
  const bookTex = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#b48c48';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5a4120';
    for (let c = 0; c < 14; c++) {
      const x = 12 + c * 17 + (c >= 7 ? 10 : 0);
      for (let y = 10; y < h - 10; y += 14) g.fillRect(x, y, 8, 8);
    }
    g.fillRect(w / 2 - 2, 0, 4, h);
  });
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.55), [goldDark, goldDark, new THREE.MeshStandardMaterial({ name: 'OvBookPage', map: bookTex, roughness: 0.6, metalness: 0.4 }), goldDark, goldDark, goldDark]);
  book.position.set(0.35, 2.52, 1.0);
  book.rotation.set(-0.6, -0.15, 0.05);
  fig.add(book);
  // ---- 머리 ----
  fig.add(strut([0, 3.62, 0.04], [0, 3.92, 0.06], 0.17, 0.16, goldPlain));
  addFace(fig, { y: 4.18, z: 0.1, r: 0.38, mat: goldPlain, dark: shadowDark, beard: 0.42 });
  // 익선관: 이마를 덮는 둥근 모자 + 뒤쪽 높은 턱 + 뒤에서 솟은 매미 날개 둘
  const cap = lathe([[0.37, 4.3], [0.37, 4.42], [0.34, 4.58], [0.21, 4.68], [0.001, 4.69]], 28, goldDark);
  cap.position.z = 0.08;
  fig.add(cap);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.4, 24, 1, false, Math.PI * 0.6, Math.PI * 0.8), goldDark.clone());
  back.material.side = THREE.DoubleSide;
  back.material.userData.envBase = goldDark.userData.envBase;
  back.position.set(0, 4.67, -0.02);
  fig.add(back);
  const backTop = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 24, 1, false, Math.PI * 0.6, Math.PI * 0.8), goldDark);
  backTop.position.set(0, 4.87, -0.02);
  fig.add(backTop);
  for (const s of [1, -1]) {
    const wing = new THREE.Mesh(new THREE.CircleGeometry(0.13, 18), back.material);
    wing.scale.set(0.75, 1.2, 1);
    wing.position.set(s * 0.13, 4.95, -0.28);
    wing.rotation.set(-0.2, s * 0.35, s * -0.2);
    fig.add(wing);
  }
  const mats = [gold, goldPlain, goldDark, throne, relief, boMat];
  const updateFigure = plazaFigure(root, fig, 'king', mats);
  return {
    root,
    setNight(b) {
      updateFigure(b);
      const lit = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
      for (const m of mats) {
        m.emissive.setHex(0x2a1d08).lerp(new THREE.Color(0x8a6420), lit);
        m.emissiveIntensity = 0.45 + 0.6 * lit;
      }
      stone.emissive.setHex(0x3a3328);
      stone.emissiveIntensity = 0.7 * lit;
      stoneDark.emissive.setHex(0x2a251d);
      stoneDark.emissiveIntensity = 0.7 * lit;
      plaque.emissiveIntensity = 0.6 * lit;
      setEnvNight(root, b);
    }
  };
}

// ---------- N서울타워 (남산) ----------
// 실제: 탑 높이 236.7m. 흰 콘크리트 원통 몸체(아래 치마) → 2층 유리 전망대(가운데 흰 띠) → 흰 지붕
// → 흰 철골 안테나 받침 → 빨강·흰 줄무늬 안테나. 밤엔 몸체를 색 조명으로 물들임.
export function buildNamsanTower() {
  const root = new THREE.Group();
  root.name = 'Ov_NSeoulTower';
  const concrete = new THREE.MeshStandardMaterial({
    name: 'OvTowerConcrete',
    map: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#e9ebe9';
      g.fillRect(0, 0, w, h);
      const r = rng(31);
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
        g.fillRect(r() * w, r() * h, 2, 2);
      }
      // 거푸집 가로 이음 + 세로 홈 4줄
      g.fillStyle = 'rgba(0,0,0,0.08)';
      for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 1.5);
      g.fillStyle = 'rgba(0,0,0,0.16)';
      for (let k = 0; k < 4; k++) g.fillRect((k + 0.5) * (w / 4) - 3, 0, 6, h);
    }, { repeat: true }),
    roughness: 0.75,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 1
  });
  concrete.map.repeat.set(1, 5);
  const white = new THREE.MeshStandardMaterial({ name: 'OvTowerWhite', color: 0xf1f3f4, roughness: 0.5, metalness: 0.15, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0 });
  const win = windowTex(24, 2, '#dfe3e6', '#22303c', 41);
  win.day.repeat.set(4, 1);
  win.night.repeat.set(4, 1);
  const glass = new THREE.MeshStandardMaterial({ name: 'OvTowerGlass', map: win.day, emissiveMap: win.night, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, roughness: 0.25, metalness: 0.35 });
  const red = new THREE.MeshStandardMaterial({ name: 'OvMastRed', color: 0xd9363e, roughness: 0.55, emissive: new THREE.Color(0xff3030), emissiveIntensity: 0 });
  const lat = latticeTex();
  lat.repeat.set(1, 5);
  const truss = new THREE.MeshStandardMaterial({ name: 'OvTowerTruss', map: lat, alphaTest: 0.45, side: THREE.DoubleSide, color: 0xf3f4f6, roughness: 0.5, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0 });

  // 치마(아래 퍼짐) + 몸체
  root.add(lathe([[9.8, 0], [9.4, 1.2], [8.2, 4], [7.5, 7.5]], 40, concrete));
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(6.45, 7.5, 94, 40, 1, true), concrete);
  shaft.position.y = 7.5 + 47;
  shaft.castShadow = true;
  root.add(shaft);
  // 몸체 중간 작은 띠 (승강기 기계층)
  root.add(lathe([[6.95, 70], [7.4, 70.6], [7.4, 72.2], [6.9, 72.8]], 40, white));
  // 전망대 아래 받침 (깔때기 모양)
  root.add(lathe([[6.45, 101.5], [7.2, 103], [11.5, 105.2], [14.6, 106.6]], 44, white));
  // 아래층 유리
  const g1 = new THREE.Mesh(new THREE.CylinderGeometry(15.3, 14.8, 8, 48, 1, true), glass);
  g1.position.y = 110.6;
  root.add(g1);
  // 가운데 흰 띠
  root.add(lathe([[14.8, 114.6], [16.0, 114.9], [16.0, 116.6], [15.4, 117]], 48, white));
  // 위층 유리 (살짝 안쪽으로 기움)
  const g2 = new THREE.Mesh(new THREE.CylinderGeometry(14.4, 15.4, 6.6, 48, 1, true), glass);
  g2.position.y = 120.3;
  root.add(g2);
  // 지붕 (계단식으로 좁아짐)
  root.add(lathe([[14.4, 123.6], [15.0, 124], [14.6, 125.2], [11.5, 127], [8.6, 128.4], [6.0, 129.2], [5.2, 129.6]], 48, white));
  // 안테나 받침 원통 + 기계실
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 9, 24), white);
  base.position.y = 134;
  base.castShadow = true;
  root.add(base);
  root.add(lathe([[5.4, 138.5], [6.2, 139], [6.2, 139.8], [4.2, 140.3]], 24, white));
  // 흰 철골 안테나 받침 (사각 격자, 위로 좁아짐)
  root.add(frustumFaces(140.3, 180, 3.6, 1.7, truss, 2, 8));
  for (const [y, w] of [[140.3, 3.6], [153, 3.0], [166, 2.4], [180, 1.7]]) {
    const ring = box(w * 2.1, 0.45, w * 2.1, white, 0, y, 0);
    root.add(ring);
  }
  // 빨강·흰 줄무늬 안테나 (8칸)
  const mastTop = 233.5;
  const n = 8;
  for (let i = 0; i < n; i++) {
    const y0 = 180 + ((mastTop - 180) * i) / n;
    const y1 = 180 + ((mastTop - 180) * (i + 1)) / n;
    const r0 = 1.55 - 1.1 * (i / n);
    const r1 = 1.55 - 1.1 * ((i + 1) / n);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 12), i % 2 === 0 ? red : white);
    seg.position.y = (y0 + y1) / 2;
    seg.castShadow = true;
    root.add(seg);
  }
  root.add(strut([0, mastTop, 0], [0, 236.7, 0], 0.25, 0.08, white, 6));
  // 항공등
  const beaconMat = glowMat(0xff2a2a);
  const beacons = [];
  for (const y of [236.9, 200, 160]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(y > 230 ? 0.7 : 0.55, 10, 8), beaconMat);
    m.position.set(0, y, y > 230 ? 0 : 2.0);
    root.add(m);
    beacons.push(m);
  }

  // 밤 조명 색: 파랑 → 보라 → 청록 → 분홍 천천히 돌아감
  const palette = [0x2f6bff, 0x8b3dff, 0x14c8c0, 0xff4fa3, 0x2f6bff].map((c) => new THREE.Color(c));
  const tmp = new THREE.Color();
  let lit = 0;
  return {
    root,
    setNight(b) {
      lit = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
      glass.emissiveIntensity = 1.1 * lit;
      white.emissiveIntensity = 0.28 * lit;
      truss.emissiveIntensity = 0.55 * lit;
      red.emissiveIntensity = 0.5 * lit;
      if (lit <= 0) concrete.emissive.setHex(0x000000);
    },
    tick(dt, t) {
      const on = Math.sin(t * Math.PI) > 0;
      for (const m of beacons) m.visible = on || lit < 0.1;
      if (lit > 0) {
        const u = (t / 9) % (palette.length - 1);
        const i = Math.floor(u);
        tmp.copy(palette[i]).lerp(palette[i + 1], u - i);
        concrete.emissive.copy(tmp).multiplyScalar(0.75 * lit);
      }
    }
  };
}

// ---------- 도쿄타워 ----------
// 실제: 333m 철골 격자탑, 인터내셔널 오렌지와 흰색 띠. 아래 네 다리 사이 큰 아치, 150m 메인 데크(2층), 250m 톱 데크.
// 밤엔 주황 '랜드마크 라이트'로 탑 전체가 빛남.
export function buildTokyoTower() {
  const root = new THREE.Group();
  root.name = 'Ov_TokyoTower';
  const H = 333;
  const halfW = (h) => (h >= 300 ? 2.5 - 1.6 * ((h - 300) / 33) : 2.5 + 37.5 * Math.pow(1 - h / 300, 2));
  const latA = latticeTex();
  const latArch = latticeTex(true);
  const mk = (color, map, glow) => new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, color, roughness: 0.55, metalness: 0.2, emissive: new THREE.Color(glow), emissiveMap: map, emissiveIntensity: 0 });
  const orange = mk(0xf0561d, latA, 0xff6a1a);
  const whiteL = mk(0xf4f4f2, latA, 0xffd7a0);
  const orangeArch = mk(0xf0561d, latArch, 0xff6a1a);
  const solidOrange = new THREE.MeshStandardMaterial({ name: 'OvTokyoOrange', color: 0xe8531c, roughness: 0.5, emissive: new THREE.Color(0xff6a1a), emissiveIntensity: 0 });
  const solidWhite = new THREE.MeshStandardMaterial({ name: 'OvTokyoWhite', color: 0xf2f2ef, roughness: 0.5, emissive: new THREE.Color(0xffd7a0), emissiveIntensity: 0 });

  // 칸별 색 (아래부터): [시작, 끝, 흰색 여부]
  const bands = [
    [0, 48, 0, 'arch'], [48, 96, 0], [96, 112, 1], [112, 143, 0],
    [160, 176, 1], [176, 192, 0], [192, 208, 1], [208, 224, 0], [224, 248, 1],
    [256, 268, 0], [268, 280, 1], [280, 292, 0], [292, 304, 1], [304, 316, 0], [316, 326, 1]
  ];
  for (const [y0, y1, isWhite, kind] of bands) {
    const w0 = halfW(y0);
    const w1 = halfW(y1);
    const cell = y0 < 150 ? 16 : 10;
    const mat = kind === 'arch' ? orangeArch : isWhite ? whiteL : orange;
    const vRep = kind === 'arch' ? 1 : Math.max(1, Math.round((y1 - y0) / cell));
    const uRep = kind === 'arch' ? 1 : Math.max(1, Math.round((w0 + w1) / cell));
    root.add(frustumFaces(y0, y1, w0, w1, mat, uRep, vRep));
    // 안쪽 두 번째 격자면: 실제 철골처럼 겹쳐 보이는 깊이감
    if (kind !== 'arch') root.add(frustumFaces(y0, y1, w0 * 0.9, w1 * 0.9, mat, uRep + 1, vRep));
  }
  // 네 모서리 주 기둥 (곡선)
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const pts = [];
    for (let h = 0; h <= 250; h += 10) pts.push(new THREE.Vector3(sx * halfW(h), h, sz * halfW(h)));
    const leg = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 1.0, 6, false), solidOrange);
    leg.castShadow = true;
    root.add(leg);
    // 다리 발 (콘크리트 받침)
    root.add(box(6, 3, 6, solidWhite, sx * 40, 1.5, sz * 40));
  }
  // 층 받침 띠 (가로 보)
  for (const h of [48, 96, 112, 176, 208]) {
    const w = halfW(h);
    root.add(frustumFaces(h - 0.8, h + 0.8, w + 0.2, w + 0.2, h === 96 || h === 112 ? solidWhite : solidOrange, 1, 1));
  }
  // 메인 데크 (145~160m, 2층 유리)
  const win = windowTex(16, 2, '#f1f1ee', '#33414e', 51);
  const deckGlass = new THREE.MeshStandardMaterial({ name: 'OvTokyoGlass', map: win.day, emissiveMap: win.night, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, roughness: 0.3, metalness: 0.3 });
  win.day.repeat.set(2, 1);
  win.night.repeat.set(2, 1);
  const dw = 15.5;
  root.add(box(dw * 2 + 1.5, 1.6, dw * 2 + 1.5, solidWhite, 0, 143.8, 0));
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(dw * 2, 6.6, dw * 2), deckGlass);
  deck1.position.y = 147.9;
  root.add(deck1);
  root.add(box(dw * 2 + 0.8, 1.0, dw * 2 + 0.8, solidWhite, 0, 151.7, 0));
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(dw * 2 - 3, 5.4, dw * 2 - 3), deckGlass);
  deck2.position.y = 154.9;
  root.add(deck2);
  root.add(box(dw * 2 - 1.5, 1.2, dw * 2 - 1.5, solidWhite, 0, 158.2, 0));
  // 데크 위아래 짧은 격자 (143~160 사이 몸통은 데크가 가림)
  // 톱 데크 (248~256m, 팔각 유리)
  const top = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 6.4, 8), deckGlass);
  top.position.y = 251.6;
  top.rotation.y = Math.PI / 8;
  root.add(top);
  root.add(box(14.5, 1.0, 14.5, solidWhite, 0, 248, 0));
  root.add(box(13.6, 1.0, 13.6, solidWhite, 0, 255.3, 0));
  // 안테나 맨 위 (326~333m)
  root.add(strut([0, 326, 0], [0, H, 0], 0.7, 0.25, solidWhite, 8));
  const beaconMat = glowMat(0xff2a2a);
  const beacons = [];
  for (const y of [H + 0.4, 252, 150]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(y > 300 ? 0.7 : 0.6, 10, 8), beaconMat);
    m.position.set(0, y, y > 300 ? 0 : halfW(y) + (y > 200 ? 6 : 16));
    root.add(m);
    beacons.push(m);
  }
  let lit = 0;
  const glowMats = [orange, orangeArch, whiteL, solidOrange, solidWhite];
  return {
    root,
    setNight(b) {
      lit = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
      for (const m of glowMats) m.emissiveIntensity = 0.85 * lit;
      deckGlass.emissiveIntensity = 1.0 * lit;
    },
    tick(dt, t) {
      const on = Math.sin(t * Math.PI) > 0;
      for (const m of beacons) m.visible = on || lit < 0.1;
    }
  };
}

// ---------- 자유의 여신상 ----------
let statueJob = null;
function loadStatueGlb() {
  if (statueJob) return statueJob;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./src/assets/draco/');
  loader.setDRACOLoader(draco);
  statueJob = loader
    .loadAsync('./src/assets/models/liberty-statue.glb?v=297')
    .then((g) => g.scene)
    .catch((e) => {
      console.warn('[liberty] glb', e);
      return null;
    });
  return statueJob;
}
// 실제: 받침대 47m(기초+받침대) 위 46m 구리상(녹청색). 오른손 횃불(금박 불꽃), 왼손 독립선언 서판, 7갈래 왕관.
export function buildLibertyStatue() {
  const root = new THREE.Group();
  root.name = 'Ov_Liberty';
  // 녹청(구리 녹): 연한 청록에 빗물 자국처럼 세로로 짙은 줄. 금속감은 낮고 살짝만 반사
  const robeFold = foldBump(61, 11);
  robeFold.repeat.set(1, 1);
  const copper = metalMat('OvVerdigris', patinaTex('#7dbaa2', '#4d8a76', 61), { bump: robeFold, bumpScale: 5, metalness: 0.2, roughness: 0.6, env: 0.45, emissive: 0x0e2a22, emissiveIntensity: 0.5 });
  const copperSkin = metalMat('OvVerdigrisSkin', patinaTex('#7dbaa2', '#5a9884', 65), { metalness: 0.2, roughness: 0.58, env: 0.45, emissive: 0x0e2a22, emissiveIntensity: 0.5 });
  const copperDark = metalMat('OvVerdigrisDark', patinaTex('#5f9a84', '#3b6e5d', 62), { bump: foldBump(66, 5), bumpScale: 3, metalness: 0.2, roughness: 0.62, env: 0.4, emissive: 0x0a2019, emissiveIntensity: 0.5 });
  const shadowDark = new THREE.MeshStandardMaterial({ name: 'OvVerdigrisShadow', color: 0x2c4a40, roughness: 0.8 });
  const granite = stoneMat('OvLibertyGranite', '#d2c7b3', 63, 10, 4, { emissive: new THREE.Color(0xffe6b0), emissiveIntensity: 0 });
  const graniteDark = stoneMat('OvLibertyGraniteDark', '#a99d89', 64, 4, 2, { emissive: new THREE.Color(0xffd890), emissiveIntensity: 0 });
  const flameMat = metalMat('OvTorchGold', null, { metalness: 0.9, roughness: 0.22, env: 1.3, emissive: 0xffb02e, emissiveIntensity: 0.5 });
  flameMat.color.setHex(0xf2c14e);

  // 받침대 (기단 위 0~35m): 계단식 기초 + 몸체 + 로지아(기둥 홈) + 처마 + 꼭대기 난간
  root.add(box(28, 3, 28, granite, 0, 1.5, 0));
  root.add(box(25, 5, 25, graniteDark, 0, 5.5, 0));
  root.add(box(22.5, 1.2, 22.5, granite, 0, 8.6, 0));
  const body = new THREE.Mesh(new THREE.CylinderGeometry(9.0 * Math.SQRT2, 10.3 * Math.SQRT2, 15, 4), granite);
  body.rotation.y = Math.PI / 4;
  body.position.y = 9.2 + 7.5;
  body.castShadow = true;
  root.add(body);
  // 로지아 층 (가운데 어두운 홈 + 기둥)
  root.add(box(19.2, 5.4, 19.2, granite, 0, 26.9, 0));
  for (let f = 0; f < 4; f++) {
    const a = (f * Math.PI) / 2;
    const nx = Math.sin(a);
    const nz = Math.cos(a);
    const recess = box(11, 4.0, 0.4, graniteDark, nx * 9.5, 27, nz * 9.5);
    recess.rotation.y = a;
    root.add(recess);
    for (let k = -2; k <= 2; k++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 4.0, 10), granite);
      col.position.set(nx * 9.9 + Math.cos(a) * k * 2.5, 27, nz * 9.9 - Math.sin(a) * k * 2.5);
      root.add(col);
    }
    // 방패 장식 원판
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.3, 20), graniteDark);
    disc.rotation.x = Math.PI / 2;
    disc.rotation.y = a;
    disc.position.set(nx * 9.8, 20.5, nz * 9.8);
    disc.lookAt(nx * 20, 20.5, nz * 20);
    disc.rotateX(Math.PI / 2);
    root.add(disc);
  }
  root.add(box(21, 1.4, 21, granite, 0, 30.3, 0));
  root.add(box(18.5, 3.2, 18.5, graniteDark, 0, 32.6, 0));
  root.add(box(19.4, 0.6, 19.4, granite, 0, 34.5, 0));
  // 동상 발 받침
  root.add(box(9.5, 1.0, 9.5, graniteDark, 0, 35.3, 0));

  const fig = new THREE.Group();
  fig.position.y = 35.8;
  // 옷자락 (세로 주름이 깊은 긴 드레스)
  fig.add(lathe(
    [[5.4, 0], [5.6, 0.8], [5.0, 4], [4.5, 9], [4.3, 14], [4.15, 17.5], [4.55, 21], [4.7, 24], [4.0, 26.4], [2.6, 27.6], [1.6, 28.2]],
    64,
    copper,
    (a, y) => 1 + (0.07 * Math.sin(a * 13 + y * 0.12) + 0.03 * Math.sin(a * 29)) * (1 - y / 30)
  ));
  // 어깨에서 비스듬히 두른 겉옷(토가) 자락
  const toga = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.75, 8, 40, Math.PI * 1.15), copperDark);
  toga.position.set(0, 20.5, 0.2);
  toga.rotation.set(Math.PI / 2 - 0.35, 0.25, 0.2);
  fig.add(toga);
  // 앞으로 나온 오른발 (걸어가는 자세)
  fig.add(limb([-1.4, 0.6, 2.8], [-1.5, 0.6, 5.6], 0.75, copperDark));
  // 목 + 머리 + 머리 뒤 쪽머리
  fig.add(strut([0, 27.6, 0.1], [0, 29.4, 0.3], 1.55, 1.4, copper));
  // 얼굴 (수염 없음) + 물결 머리 + 뒤로 묶은 쪽머리
  addFace(fig, { y: 31.3, z: 0.35, r: 2.4, mat: copperSkin, dark: shadowDark, beard: 0, mustache: false });
  const lips = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.55, 3, 6), shadowDark);
  lips.rotation.z = Math.PI / 2;
  lips.position.set(0, 30.35, 2.45);
  fig.add(lips);
  for (const s of [1, -1]) {
    for (let k = 0; k < 3; k++) {
      const lock = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), copperDark);
      lock.scale.set(0.7, 1.3, 0.8);
      lock.position.set(s * (1.65 + k * 0.15), 31.6 - k * 0.9, -0.2 - k * 0.45);
      fig.add(lock);
    }
  }
  const bun = new THREE.Mesh(new THREE.SphereGeometry(1.25, 14, 10), copperDark);
  bun.position.set(0, 30.4, -1.9);
  fig.add(bun);
  // 발 밑의 끊어진 쇠사슬 (억압에서 벗어남)
  for (let k = 0; k < 6; k++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.14, 6, 12), copperDark);
    link.position.set(1.2 + k * 0.75, 0.35, 3.6 - k * 0.15);
    link.rotation.set(Math.PI / 2, 0, (k % 2) * Math.PI / 2);
    link.scale.set(1, 1.4, 1);
    fig.add(link);
  }
  // 왕관 띠 + 7갈래 빛살 (앞쪽 반원으로 펼침)
  const band = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.42, 8, 30), copperDark);
  band.rotation.x = Math.PI / 2;
  band.position.set(0, 32.9, 0.3);
  fig.add(band);
  for (let i = 0; i < 7; i++) {
    const a = -1.45 + (i * 2.9) / 6; // 좌우 약 ±83°
    const dir = new THREE.Vector3(Math.sin(a) * 0.85, 0.52, Math.cos(a) * 0.85).normalize();
    const start = new THREE.Vector3(Math.sin(a) * 2.2, 33.1, 0.3 + Math.cos(a) * 2.2);
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.42, 3.6, 4), copperDark);
    ray.position.copy(start).addScaledVector(dir, 1.8);
    ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    fig.add(ray);
  }
  // 오른팔(-X): 높이 든 횃불
  const sh = [-3.6, 26.3, 0];
  const el = [-4.3, 32.6, 0.4];
  const hd = [-4.6, 38.8, 0.9];
  fig.add(limb(sh, el, 1.15, copperSkin));
  fig.add(limb(el, hd, 0.95, copperSkin));
  // 팔에서 흘러내린 소매
  fig.add(strut([-3.7, 27.2, 0], [-4.0, 24.0, 0.2], 1.3, 1.9, copperDark, 14));
  addFist(fig, hd, 1.0, copperSkin);
  // 횃불: 손잡이 + 잔 + 난간 + 금빛 불꽃
  fig.add(strut([hd[0], hd[1] + 0.5, hd[2]], [hd[0], hd[1] + 3.2, hd[2]], 0.55, 0.7, copperDark, 12));
  const cup = lathe([[0.7, 0], [1.6, 1.2], [1.8, 1.9], [1.5, 2.0]], 20, copperDark);
  cup.position.set(hd[0], hd[1] + 3.2, hd[2]);
  fig.add(cup);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.12, 6, 28), copperDark);
  rail.rotation.x = Math.PI / 2;
  rail.position.set(hd[0], hd[1] + 4.6, hd[2]);
  fig.add(rail);
  const flame = lathe([[1.4, 0], [1.55, 0.6], [1.3, 1.5], [0.8, 2.4], [0.25, 3.0], [0.001, 3.2]], 20, flameMat, (a, y) => 1 + 0.12 * Math.sin(a * 5 + y * 2));
  flame.position.set(hd[0], hd[1] + 5.1, hd[2]);
  fig.add(flame);
  // 왼팔(+X): 서판을 옆구리에 낌
  // 옷자락 바깥으로 팔꿈치가 나와야 보임 (옷 반지름 약 4.6m)
  fig.add(limb([3.7, 26.0, 0], [5.5, 21.6, 0.6], 1.05, copperSkin));
  fig.add(limb([5.5, 21.6, 0.6], [5.2, 17.6, 2.4], 0.85, copperSkin));
  // 서판: 앞면에 'JULY IV MDCCLXXVI'(1776년 7월 4일)
  const tabTex = canvasTex(128, 384, (g, w, h) => {
    g.fillStyle = '#5f9a84';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f5a4c';
    g.font = 'bold 22px serif';
    g.textAlign = 'center';
    g.fillText('JULY IV', w / 2, h * 0.42);
    g.fillText('MDCCLXXVI', w / 2, h * 0.52);
    g.strokeStyle = '#3d6e5e';
    g.lineWidth = 6;
    g.strokeRect(6, 6, w - 12, h - 12);
  });
  const tabFace = copperDark.clone();
  tabFace.map = tabTex;
  tabFace.bumpMap = null;
  tabFace.userData.envBase = copperDark.userData.envBase;
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(2.6, 7.6, 0.8), [copperDark, copperDark, copperDark, copperDark, tabFace, copperDark]);
  tablet.position.set(5.5, 20.6, 2.0);
  tablet.castShadow = true;
  tablet.rotation.set(-0.12, 0.7, 0.18); // 넓은 면이 앞쪽 바깥을 봄
  fig.add(tablet);
  root.add(fig);

  // Blender로 깎은 동상(옷 주름·망토·얼굴·왕관 창문·서판 글자)으로 바꿔 끼움. 못 받으면 위 단순 모형 그대로.
  const glbMats = [];
  let glbFlame = null;
  loadStatueGlb().then((scene) => {
    if (!scene) return;
    const env = envCube();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.userData.overlay = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        m.envMap = env;
        if (m.name === 'lib_flame') {
          m.envMapIntensity = 1.3;
          glbFlame = m;
        } else {
          m.envMapIntensity = 0.45;
          m.emissive = new THREE.Color(0x0e2a22);
          m.emissiveIntensity = 0.5;
          glbMats.push(m);
        }
        m.userData.envBase = m.envMapIntensity;
      }
    });
    scene.position.y = 35.8;
    fig.visible = false;
    root.add(scene);
    setNightLib(nightB);
  });

  let lit = 0;
  let nightB = 0;
  const flameLight = new THREE.Color(0xffb02e);
  const nightCopper = new THREE.Color(0x3d8a70);
  function setNightLib(b) {
    nightB = b;
    lit = THREE.MathUtils.smoothstep(b, 0.3, 0.85);
    copper.emissive.setHex(0x0e2a22).lerp(nightCopper, lit);
    copperDark.emissive.setHex(0x0a2019).lerp(new THREE.Color(0x2c6a56), lit);
    copperSkin.emissive.setHex(0x0e2a22).lerp(nightCopper, lit);
    for (const m of glbMats) m.emissive.setHex(0x0e2a22).lerp(nightCopper, lit);
    granite.emissiveIntensity = 0.32 * lit;
    graniteDark.emissiveIntensity = 0.22 * lit;
    setEnvNight(root, b);
  }
  return {
    root,
    setNight: setNightLib,
    tick(dt, t) {
      const k = 0.5 + 1.6 * lit + 0.12 * Math.sin(t * 7) * (0.3 + lit);
      flameMat.emissive.copy(flameLight);
      flameMat.emissiveIntensity = k;
      if (glbFlame) {
        glbFlame.emissive.copy(flameLight);
        glbFlame.emissiveIntensity = k;
      }
    }
  };
}
