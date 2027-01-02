// ✨ 명소 여행: 지금 보는 명소의 바깥벽을 감싸는 빛이 세 번 깜빡인 뒤 꺼짐
// - 덧씌운 모델(userData.highlightRoot: N서울타워·롯데타워·동상·도쿄타워·자유의 여신상)은 모델 전체에
// - 그 밖엔 목표 지점 둘레 건물 삼각형 중 서로 붙은 덩어리(건물 하나)를 골라 외곽선용으로 복사
// - 고를 게 없으면 false 를 돌려줘서 city.js 의 동그라미·화살표가 대신 뜸
import { TV_BROWSER } from './tv-remote.js?v=375';
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const SKIP_MAT = /Terrain|Road|Water|Tree|Foliage|Leaf|Trunk|Lawn|Grass|Trail|Parking|Rail|Catenary|Marking|Asphalt|Sky|Backdrop|Cloud|Ocean|River|Sand|Beach|Field|Ground|Highlight|Glow|Beam|Light|Lamp|Car|Bus|Boat|Train/i;
// 일반 건물·차량·철도·나무 덩어리(명소가 아님): 서울 GLB 는 *_Bldgs_Mesh·RealBuildings 등으로 묶여 있음
const SKIP_NODE = /_Bldgs_|RealBuildings|RealRooftops|Rooftop|Vehicles|Rails|Tree|Forest|Pines|Oaks|Firs|CableCar|CableWire|AraonIcebreaker|CappadociaBalloon|Terrain|Roads|Trails|Parking|ParkLines|Water|Backdrop|Highlight|Outline/i;
const SEARCH_R = 140; // 목표 둘레에서 건물을 찾는 반경(m)
const PICK_R = 9; // 목표에서 이만큼 안에 걸친 덩어리를 명소로 봄
const MAX_TRIS = 400000;

// 글로잉: 건물 바깥벽을 감싸는 빛 — 모델을 살짝 부풀린 껍데기(뒷면)를 벽 바로 바깥에 그림.
// 벽에 붙은 쪽이 가장 밝고 바깥으로 갈수록 스러짐 (건물 면 위에는 아무것도 안 칠해서 안에서 새는 빛처럼 안 보임)
// falloff 0 이면 고르게 칠한 얇은 띠(벽 테두리), 클수록 바깥으로 부드럽게 퍼짐
function haloMaterial(scale, strength, falloff = 0.5) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#ffc955') },
      uOpacity: { value: 0 },
      uWidth: { value: 0.014 * scale },
      uMaxW: { value: 6 * scale },
      uStrength: { value: strength },
      uFall: { value: falloff }
    },
    vertexShader: `
      uniform float uWidth;
      uniform float uMaxW;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 rn = normalMatrix * normal;
        vec3 n = length(rn) > 1e-5 ? normalize(rn) : vec3(0.0, 1.0, 0.0);
        mv.xyz += n * min(uWidth * max(-mv.z, 1.0), uMaxW);
        vN = n;
        vV = length(mv.xyz) > 1e-5 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uStrength;
      uniform float uFall;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float vnL = length(vN);
        float vvL = length(vV);
        float d = (vnL > 1e-5 && vvL > 1e-5) ? clamp(-dot(vN / vnL, vV / vvL), 0.0001, 1.0) : 0.0001;
        float g = (uFall > 0.0 ? pow(max(d, 0.0001), uFall) : 1.0) * uStrength;
        gl_FragColor = vec4(uColor * g * uOpacity, 1.0);
      }`,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  m.userData.sharedMat = true;
  return m;
}
// 길·다리 따라 깔리는 빛 띠: 가장자리로 스러지고, 빛 알갱이가 길을 따라 흘러감
// through=true: 건물에 가려도 비쳐 보이는 옅은 선 (같은 uniforms 를 나눠 씀)
function ribbonMaterial(shared = null) {
  const through = Boolean(shared);
  const m = new THREE.ShaderMaterial({
    uniforms: shared ? shared.uniforms : {
      uColor: { value: new THREE.Color('#ffb020') },
      uOpacity: { value: 0 },
      uTime: { value: 0 }
    },
    defines: { THROUGH_K: through ? '0.32' : '1.0' },
    vertexShader: `
      attribute float aLen;
      varying vec2 vUv;
      varying float vLen;
      void main() {
        vUv = uv;
        vLen = aLen;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying float vLen;
      void main() {
        float a = abs(vUv.y - 0.5) * 2.0;
        float edge = smoothstep(1.0, 0.72, a) * (0.55 + 0.45 * smoothstep(0.55, 0.95, a)); // 양쪽 테두리가 더 밝게
        float flow = 0.5 + 0.5 * sin(vLen * 0.12 - uTime * 5.0);
        float g = edge * (0.55 + 0.6 * flow * flow);
        // 낮에도 밝은 다리 위에서 보이게 덧칠(가산 아님): 가운데는 옅고 테두리는 진한 금빛
        vec3 col = mix(uColor, vec3(1.0, 0.97, 0.85), flow * 0.45);
        gl_FragColor = vec4(col * 1.15, clamp(g * uOpacity * 1.25 * THROUGH_K, 0.0, 1.0));
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: !through,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4
  });
  m.userData.sharedMat = true;
  return m;
}

const LITE = TV_BROWSER;

export function createLandmarkHighlight(root) {
  const haloIn = haloMaterial(0.35, 1.1, 0); // 벽에 딱 붙은 밝은 띠
  const haloOut = haloMaterial(1.6, 1.0, 0.8); // 그 바깥으로 번지는 빛
  // TV(가벼운 모드)는 번지는 빛 한 겹 생략
  const MATS = LITE ? [haloIn] : [haloOut, haloIn];
  const ORDER = new Map([[haloOut, 19], [haloIn, 20]]);
  const ribbonMat = ribbonMaterial();
  const ribbonThrough = ribbonMaterial(ribbonMat);
  const PULSE_SEC = 1.6; // 한 번 밝아졌다 어두워지는 시간
  const PULSES = 3; // 세 번 깜빡이고 나면 꺼서 명소를 그대로 감상
  let current = null; // { key, attached: Mesh[], own: Group|null, ok }
  let phase = 0;
  const tmpBox = new THREE.Box3();
  const tmpV = new THREE.Vector3();
  const tmpSphere = new THREE.Sphere();

  function setSize(sz = 40) {
    haloIn.uniforms.uMaxW.value = THREE.MathUtils.clamp(sz * 0.03, 0.25, 2);
    haloOut.uniforms.uMaxW.value = THREE.MathUtils.clamp(sz * 0.08, 0.6, 5);
  }
  function setVisible(v) {
    if (!current) return;
    for (const m of current.attached) m.visible = v;
    if (current.own) current.own.visible = v;
  }
  function clear() {
    if (!current) return;
    for (const m of current.attached) m.parent?.remove(m);
    if (current.own) {
      current.own.parent?.remove(current.own);
      current.own.traverse((o) => o.geometry?.dispose());
    }
    current = null;
  }

  // 목표 둘레 지면·다리·도로 윗면 삼각형(나무·차·물 빼고)을 모아 두고, 점마다 그 아래 가장 높은 면 높이
  function surfaceSampler(x0, x1, z0, z1, capY) {
    root.updateMatrixWorld(true);
    const tris = [];
    const box = new THREE.Box3(new THREE.Vector3(x0, -1e4, z0), new THREE.Vector3(x1, 1e4, z1));
    const tb = new THREE.Box3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || o.userData.hlPart || o.isInstancedMesh || o.isSkinnedMesh) return;
      if (/Tree|Forest|Foliage|Vehicle|Car|Boat|Highlight|Outline|Sky|Cloud|Backdrop|Lamp|Light|Glow|Beam/i.test(`${o.name} ${o.parent?.name || ''}`)) return;
      const g = o.geometry;
      const pos = g?.attributes.position;
      if (!pos) return;
      if (!g.boundingBox) g.computeBoundingBox();
      tb.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
      if (!tb.intersectsBox(box)) return;
      const idx = g.index;
      const n = idx ? idx.count : pos.count;
      const mw = o.matrixWorld;
      for (let i = 0; i + 2 < n; i += 3) {
        a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mw);
        b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mw);
        c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mw);
        if (Math.max(a.x, b.x, c.x) < x0 || Math.min(a.x, b.x, c.x) > x1 || Math.max(a.z, b.z, c.z) < z0 || Math.min(a.z, b.z, c.z) > z1) continue;
        // 거의 세운 벽은 뺌 (윗면만)
        const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
        const ny = uz * vx - ux * vz;
        const nl = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
        if (nl < 1e-9 || Math.abs(ny) / nl < 0.5) continue;
        tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    });
    return (x, z) => {
      let best = -Infinity;
      for (let t = 0; t < tris.length; t += 9) {
        const ax = tris[t], az = tris[t + 2], bx = tris[t + 3], bz = tris[t + 5], cx = tris[t + 6], cz = tris[t + 8];
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-9) continue;
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
        const y = l1 * tris[t + 1] + l2 * tris[t + 4] + l3 * tris[t + 7];
        if (y > best && y < capY) best = y;
      }
      return best;
    };
  }

  // 길·다리 빛 띠: path = { p: [[x, z], ...], w: 폭(m), cap: 이 높이보다 위 면(고가도로 등)은 무시 }
  function buildRibbon(path, rootInv) {
    const pts = path.p;
    if (!pts || pts.length < 2) return null;
    const w = path.w || 14;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const sample = surfaceSampler(x0 - w, x1 + w, z0 - w, z1 + w, path.cap ?? 60);
    // 3m 간격으로 다시 찍기
    const P = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
      for (let k = 0; k < n; k++) P.push([ax + (bx - ax) * (k / n), az + (bz - az) * (k / n)]);
    }
    P.push(pts[pts.length - 1]);
    // 길 가운데 높이만 쓰고, 지붕·문 같은 튀는 값은 앞뒤 27m 중앙값으로 눌러 줌 (길은 매끈하게 이어지니까)
    const raw = P.map(([x, z]) => sample(x, z));
    let lastY = raw.find(Number.isFinite) ?? 0;
    for (let i = 0; i < raw.length; i++) {
      if (Number.isFinite(raw[i])) lastY = raw[i];
      else raw[i] = lastY;
    }
    const Y = raw.map((_, i) => {
      const win = raw.slice(Math.max(0, i - 4), i + 5).sort((a, b) => a - b);
      return Math.min(raw[i], win[win.length >> 1] + 0.6);
    });
    const pos = [];
    const uv = [];
    const len = [];
    const ind = [];
    let L = 0;
    for (let i = 0; i < P.length; i++) {
      const [x, z] = P[i];
      const [px, pz] = P[Math.max(0, i - 1)];
      const [nx, nz] = P[Math.min(P.length - 1, i + 1)];
      if (i) L += Math.hypot(x - px, z - pz);
      let dx = nx - px;
      let dz = nz - pz;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl;
      dz /= dl;
      const sx = -dz * w * 0.5;
      const sz = dx * w * 0.5;
      for (const s of [-1, 1]) {
        const vx = x + sx * s;
        const vz = z + sz * s;
        const v = new THREE.Vector3(vx, Y[i] + 0.45, vz).applyMatrix4(rootInv);
        pos.push(v.x, v.y, v.z);
        uv.push(L / w, s < 0 ? 0 : 1);
        len.push(L);
      }
      if (i) {
        const a = (i - 1) * 2;
        ind.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('aLen', new THREE.Float32BufferAttribute(len, 1));
    geo.setIndex(ind);
    const grp = new THREE.Group();
    for (const [mat, order] of [[ribbonThrough, 20], [ribbonMat, 21]]) {
      const m = new THREE.Mesh(geo, mat);
      m.userData.hlPart = true;
      m.userData.noCollision = true;
      m.raycast = () => {};
      m.renderOrder = order;
      m.frustumCulled = false;
      grp.add(m);
    }
    return grp;
  }

  // 명소 소개에 딸린 강조 목록(glow): 건물 여러 채(pick)와 길·다리 띠(paths)
  function pickExtra(glow, target) {
    if (!glow) return null;
    root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    const own = new THREE.Group();
    own.name = 'LandmarkOutlineExtra';
    own.userData.noCollision = true;
    let size = 0;
    for (const [x, z, y] of glow.pick || []) {
      const f = pickGlb(new THREE.Vector3(x, y ?? target.y, z), true);
      if (!f) continue;
      f.own.parent?.remove(f.own);
      own.add(f.own);
      size = Math.max(size, f.size);
    }
    for (const path of glow.paths || []) {
      const r = buildRibbon(path, rootInv);
      if (r) own.add(r);
    }
    if (!own.children.length) return null;
    root.add(own);
    return { attached: [], own, size: size || 40 };
  }

  // 덧씌운 모델: 목표가 그 모델 가까이면 모델의 모든 메시에 외곽선·채움을 자식으로 붙임
  function pickOverlay(target) {
    let best = null;
    let bd = Infinity;
    root.traverse((o) => {
      if (!o.userData.highlightRoot || !o.visible) return;
      let p = o;
      while (p) {
        if (!p.visible) return;
        p = p.parent;
      }
      if (!o.userData.hlBox) o.userData.hlBox = new THREE.Box3().setFromObject(o);
      const b = o.userData.hlBox;
      const pad = Math.max(26, (b.max.y - b.min.y) * 0.08); // 목표점이 앞마당(월대 등)에 찍힌 경우도 잡게
      const dx = Math.max(b.min.x - pad - target.x, 0, target.x - b.max.x - pad);
      const dz = Math.max(b.min.z - pad - target.z, 0, target.z - b.max.z - pad);
      const d = Math.hypot(dx, dz);
      if (d === 0) {
        const c = b.getCenter(tmpV);
        const dc = Math.hypot(c.x - target.x, c.z - target.z);
        if (dc < bd) {
          bd = dc;
          best = o;
        }
      }
    });
    if (!best) return null;
    const attached = [];
    best.traverse((o) => {
      if (!o.isMesh || o.userData.hlPart || !o.geometry?.attributes.normal) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      // 깜빡이는 항공등·빛 덩어리는 뺌
      if (mats.some((m) => m.blending === THREE.AdditiveBlending || /Beacon|Glow|Flame|Light/i.test(m.name || ''))) return;
      for (const mat of MATS) {
        const h = new THREE.Mesh(o.geometry, mat);
        h.userData.hlPart = true;
        h.userData.noCollision = true;
        h.raycast = () => {};
        h.renderOrder = ORDER.get(mat);
        o.add(h);
        attached.push(h);
      }
    });
    if (!attached.length) return null;
    const bb = best.userData.hlBox;
    return { attached, own: null, size: best.userData.hlSize || Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) }; // hlSize: 여러 채를 한꺼번에 비출 때 빛 두께를 한 채 기준으로
  }

  // GLB 건물: 목표 둘레 삼각형 → 맞닿은 꼭짓점끼리 묶어 덩어리 → 목표에 걸친 덩어리만 복사
  function pickGlb(target, single = false) {
    root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    const tris = []; // 월드 좌표 9개씩
    const searchSphere = new THREE.Sphere(target, SEARCH_R);
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || o.userData.hlPart || o.isInstancedMesh || o.isSkinnedMesh) return;
      for (let p = o; p; p = p.parent) {
        if (!p.visible || p.userData?.lodManaged) return;
      }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.every((m) => SKIP_MAT.test(m?.name || '') || m?.transparent)) return;
      if (SKIP_MAT.test(o.name || '') || SKIP_NODE.test(o.name || '') || SKIP_NODE.test(o.parent?.name || '')) return;
      const g = o.geometry;
      const pos = g?.attributes.position;
      if (!pos || tris.length / 9 > MAX_TRIS) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      tmpSphere.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      if (!tmpSphere.intersectsSphere(searchSphere)) return;
      const idx = g.index;
      const mw = o.matrixWorld;
      // 재질 그룹이 있으면 길·땅 재질 구간은 뺌
      const ranges = g.groups.length && Array.isArray(o.material)
        ? g.groups.filter((gr) => !SKIP_MAT.test(o.material[gr.materialIndex]?.name || '')).map((gr) => [gr.start, gr.start + gr.count])
        : [[0, idx ? idx.count : pos.count]];
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      for (const [s, e] of ranges) {
        for (let i = s; i + 2 < e; i += 3) {
          const ia = idx ? idx.getX(i) : i;
          const ib = idx ? idx.getX(i + 1) : i + 1;
          const ic = idx ? idx.getX(i + 2) : i + 2;
          a.fromBufferAttribute(pos, ia).applyMatrix4(mw);
          if (Math.abs(a.x - target.x) > SEARCH_R || Math.abs(a.z - target.z) > SEARCH_R) continue;
          b.fromBufferAttribute(pos, ib).applyMatrix4(mw);
          c.fromBufferAttribute(pos, ic).applyMatrix4(mw);
          tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        }
      }
    });
    const nTri = tris.length / 9;
    if (!nTri) return null;

    // 꼭짓점 자리(10cm 격자)로 덩어리 묶기
    const parent = new Int32Array(nTri).map((_, i) => i);
    const find = (i) => {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      return i;
    };
    const owner = new Map();
    for (let t = 0; t < nTri; t++) {
      for (let k = 0; k < 3; k++) {
        const o = t * 9 + k * 3;
        const key = `${Math.round(tris[o] * 10)},${Math.round(tris[o + 1] * 10)},${Math.round(tris[o + 2] * 10)}`;
        const prev = owner.get(key);
        if (prev === undefined) owner.set(key, t);
        else {
          const ra = find(prev);
          const rb = find(t);
          if (ra !== rb) parent[ra] = rb;
        }
      }
    }
    // 덩어리마다 크기 상자
    const comps = new Map();
    for (let t = 0; t < nTri; t++) {
      const r = find(t);
      let cb = comps.get(r);
      if (!cb) comps.set(r, (cb = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity, tris: [] }));
      cb.tris.push(t);
      for (let k = 0; k < 9; k += 3) {
        const o = t * 9 + k;
        if (tris[o] < cb.minX) cb.minX = tris[o];
        if (tris[o] > cb.maxX) cb.maxX = tris[o];
        if (tris[o + 1] < cb.minY) cb.minY = tris[o + 1];
        if (tris[o + 1] > cb.maxY) cb.maxY = tris[o + 1];
        if (tris[o + 2] < cb.minZ) cb.minZ = tris[o + 2];
        if (tris[o + 2] > cb.maxZ) cb.maxZ = tris[o + 2];
      }
    }
    // 강조 목록의 점: 좌표가 조금 어긋나도 30m 안 가장 가까운 건물 덩어리 쪽으로 옮겨 잡음
    let tgt = target;
    if (single) {
      let bd = Infinity;
      let bc = null;
      for (const cb of comps.values()) {
        if (cb.maxY - cb.minY < 4 || cb.maxX - cb.minX > 400 || cb.maxZ - cb.minZ > 400) continue; // 하늘 돔 같은 거대 덩어리 제외
        const d = Math.hypot(Math.max(cb.minX - target.x, 0, target.x - cb.maxX), Math.max(cb.minZ - target.z, 0, target.z - cb.maxZ));
        if (d < bd) {
          bd = d;
          bc = cb;
        }
      }
      if (!bc || bd > 30) return null;
      if (bd > 3) tgt = new THREE.Vector3((bc.minX + bc.maxX) / 2, target.y, (bc.minZ + bc.maxZ) / 2);
    }
    const picked = [];
    for (const cb of comps.values()) {
      const w = Math.max(cb.maxX - cb.minX, cb.maxZ - cb.minZ);
      const h = cb.maxY - cb.minY;
      if (h < 2.5) continue; // 납작한 바닥·도로는 뺌
      const dx = Math.max(cb.minX - tgt.x, 0, tgt.x - cb.maxX);
      const dz = Math.max(cb.minZ - tgt.z, 0, tgt.z - cb.maxZ);
      if (Math.hypot(dx, dz) > (single ? 6 : PICK_R) || cb.maxY < target.y - 60) continue;
      if (w > 320) {
        // 성곽처럼 아주 긴 덩어리: 목표 둘레 80m 만 잘라서 씀
        cb.tris = cb.tris.filter((t) => Math.hypot(tris[t * 9] - tgt.x, tris[t * 9 + 2] - tgt.z) < (single ? 30 : 80));
        if (!cb.tris.length) continue;
      }
      picked.push(cb);
    }
    if (!picked.length) return null;
    let count = 0;
    for (const cb of picked) count += cb.tris.length;
    if (count > 120000) return null;
    const arr = new Float32Array(count * 9);
    let w = 0;
    const v = new THREE.Vector3();
    for (const cb of picked) {
      for (const t of cb.tris) {
        for (let k = 0; k < 9; k += 3) {
          v.set(tris[t * 9 + k], tris[t * 9 + k + 1], tris[t * 9 + k + 2]).applyMatrix4(rootInv);
          arr[w++] = v.x;
          arr[w++] = v.y;
          arr[w++] = v.z;
        }
      }
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    // 모서리에서 외곽선이 갈라지지 않게 같은 자리 꼭짓점을 합쳐 부드러운 법선으로
    geo = mergeVertices(geo, 0.05);
    geo.computeVertexNormals();
    const own = new THREE.Group();
    own.name = 'LandmarkOutline';
    own.userData.noCollision = true;
    for (const mat of MATS) {
      const m = new THREE.Mesh(geo, mat);
      m.userData.hlPart = true;
      m.userData.noCollision = true;
      m.raycast = () => {};
      m.renderOrder = ORDER.get(mat);
      m.frustumCulled = false;
      own.add(m);
    }
    root.add(own);
    geo.computeBoundingBox();
    const gb = geo.boundingBox;
    return { attached: [], own, size: Math.max(gb.max.x - gb.min.x, gb.max.z - gb.min.z) };
  }

  return {
    // 매 프레임: 강조했으면 true (동그라미·화살표는 숨김), 못 했으면 false
    update(target, alpha, dt, night = 0, glow = null) {
      if (!target) {
        clear();
        return false;
      }
      if (alpha <= 0.005) {
        setVisible(false);
        return Boolean(current?.ok);
      }
      const key = `${Math.round(target.x)}:${Math.round(target.y)}:${Math.round(target.z)}:${glow ? 'g' : ''}`;
      if (!current || current.key !== key) {
        clear();
        // 강조 목록이 있으면 그걸로 (목표점 하나만 고르면 엉뚱한 건물 하나만 빛남)
        const found = pickExtra(glow, target) || pickOverlay(target) || pickGlb(target);
        current = { key, attached: found?.attached || [], own: found?.own || null, ok: Boolean(found), overlay: Boolean(found && !found.own), retry: 0.8, tries: 0 };
        // 빛 두께 상한: 명소 가로 폭의 일부만큼 (벽에 붙어 보이게, 작은 동상이 빛덩이에 묻히지 않게)
        setSize(found?.size);
        phase = 0;
      }
      // 명소 청크·덧씌운 모델이 아직 덜 불러와졌을 수 있음: 처음 몇 초는 다시 찾아 봄
      if ((!current.ok || (!glow && !current.overlay)) && current.tries < 8 && (current.retry -= dt) <= 0) {
        current.retry = 0.8;
        current.tries++;
        const ov = pickExtra(glow, target) || pickOverlay(target) || (!current.ok ? pickGlb(target) : null);
        if (ov) {
          const keep = current;
          clear();
          current = { ...keep, attached: ov.attached, own: ov.own, ok: true, overlay: Boolean(!ov.own && !glow) };
          setSize(ov.size);
        }
      }
      if (!current.ok) return false;
      phase += dt;
      // 세 번 깜빡인 뒤엔 꺼 둠 (동그라미·화살표도 안 띄우게 true 는 그대로)
      if (phase >= PULSE_SEC * PULSES) {
        setVisible(false);
        return true;
      }
      setVisible(true);
      const pulse = 0.5 - 0.5 * Math.cos((phase / PULSE_SEC) * Math.PI * 2);
      const k = alpha * pulse * (night > 0.45 ? 0.82 : 0.45);
      haloIn.uniforms.uOpacity.value = k;
      haloOut.uniforms.uOpacity.value = k;
      haloIn.uniforms.uWidth.value = 0.007 + 0.002 * pulse;
      haloOut.uniforms.uWidth.value = 0.03 + 0.015 * pulse;
      ribbonMat.uniforms.uOpacity.value = alpha * (0.35 + 0.65 * pulse);
      ribbonMat.uniforms.uTime.value = phase;
      return true;
    },
    clear
  };
}
