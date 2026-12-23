// ✨ 명소 순회: 지금 보는 명소가 은은하게 빛나도록(빛무리 + 가장자리 빛) 강조
// - 덧씌운 모델(userData.highlightRoot: N서울타워·롯데타워·동상·도쿄타워·자유의 여신상)은 모델 전체에
// - 그 밖엔 목표 지점 둘레 건물 삼각형 중 서로 붙은 덩어리(건물 하나)를 골라 외곽선용으로 복사
// - 고를 게 없으면 false 를 돌려줘서 city.js 의 동그라미·화살표가 대신 뜸
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const SKIP_MAT = /Terrain|Road|Water|Tree|Foliage|Leaf|Trunk|Lawn|Grass|Trail|Parking|Rail|Catenary|Marking|Asphalt|Sky|Backdrop|Cloud|Ocean|River|Sand|Beach|Field|Ground|Highlight|Glow|Beam|Light|Lamp|Car|Bus|Boat|Train/i;
// 일반 건물·차량·철도·나무 덩어리(명소가 아님): 서울 GLB 는 *_Bldgs_Mesh·RealBuildings 등으로 묶여 있음
const SKIP_NODE = /_Bldgs_|RealBuildings|RealRooftops|Rooftop|Vehicles|Rails|Tree|Forest|Pines|Oaks|Firs|CableCar|CableWire|Terrain|Roads|Trails|Parking|ParkLines|Water|Backdrop|Highlight|Outline/i;
const SEARCH_R = 140; // 목표 둘레에서 건물을 찾는 반경(m)
const PICK_R = 9; // 목표에서 이만큼 안에 걸친 덩어리를 명소로 봄
const MAX_TRIS = 400000;

// 글로잉: 모델 둘레로 부풀린 껍데기(뒷면)가 가장자리에서 밝고 바깥으로 갈수록 스러지는 빛무리 + 모델 가장자리 림 빛
function haloMaterial(scale, strength) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#ffc955') },
      uOpacity: { value: 0 },
      uWidth: { value: 0.014 * scale },
      uMaxW: { value: 6 * scale },
      uStrength: { value: strength }
    },
    vertexShader: `
      uniform float uWidth;
      uniform float uMaxW;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        // 화면에서 비슷한 두께로 부풀리되, 작은 명소는 제 크기만큼만
        mv.xyz += n * min(uWidth * max(-mv.z, 1.0), uMaxW);
        vN = n;
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uStrength;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float d = clamp(-dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float g = pow(d, 1.6) * uStrength;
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
function rimMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#ffd877') }, uOpacity: { value: 0 }, uFill: { value: 0.03 } },
    vertexShader: `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uFill;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = 1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
        float g = pow(f, 3.0) * 0.75 + uFill;
        gl_FragColor = vec4(uColor * g * uOpacity, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4
  });
  m.userData.sharedMat = true;
  return m;
}
const LITE = typeof location !== 'undefined' && /[?&]lite=1/.test(location.search);

export function createLandmarkHighlight(root) {
  const haloIn = haloMaterial(1, 0.7);
  const haloOut = haloMaterial(2.6, 0.45);
  const rimMat = rimMaterial();
  // TV(가벼운 모드)는 바깥 빛무리 한 겹 생략
  const MATS = LITE ? [haloIn, rimMat] : [haloOut, haloIn, rimMat];
  const ORDER = new Map([[haloOut, 19], [haloIn, 20], [rimMat, 21]]);
  let current = null; // { key, attached: Mesh[], own: Group|null, ok }
  let phase = 0;
  const tmpBox = new THREE.Box3();
  const tmpV = new THREE.Vector3();
  const tmpSphere = new THREE.Sphere();

  function setSize(sz = 40) {
    haloIn.uniforms.uMaxW.value = THREE.MathUtils.clamp(sz * 0.035, 0.25, 9);
    haloOut.uniforms.uMaxW.value = THREE.MathUtils.clamp(sz * 0.09, 0.6, 22);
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
    return { attached, own: null, size: Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) };
  }

  // GLB 건물: 목표 둘레 삼각형 → 맞닿은 꼭짓점끼리 묶어 덩어리 → 목표에 걸친 덩어리만 복사
  function pickGlb(target) {
    root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    const tris = []; // 월드 좌표 9개씩
    const searchSphere = new THREE.Sphere(target, SEARCH_R);
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || o.userData.hlPart || o.isInstancedMesh || o.isSkinnedMesh) return;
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
    const picked = [];
    for (const cb of comps.values()) {
      const w = Math.max(cb.maxX - cb.minX, cb.maxZ - cb.minZ);
      const h = cb.maxY - cb.minY;
      if (h < 2.5) continue; // 납작한 바닥·도로는 뺌
      const dx = Math.max(cb.minX - target.x, 0, target.x - cb.maxX);
      const dz = Math.max(cb.minZ - target.z, 0, target.z - cb.maxZ);
      if (Math.hypot(dx, dz) > PICK_R || cb.maxY < target.y - 60) continue;
      if (w > 320) {
        // 성곽처럼 아주 긴 덩어리: 목표 둘레 80m 만 잘라서 씀
        cb.tris = cb.tris.filter((t) => Math.hypot(tris[t * 9] - target.x, tris[t * 9 + 2] - target.z) < 80);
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
    return { attached: [], own, size: Math.max(gb.max.x - gb.min.x, gb.max.y - gb.min.y, gb.max.z - gb.min.z) };
  }

  return {
    // 매 프레임: 강조했으면 true (동그라미·화살표는 숨김), 못 했으면 false
    update(target, alpha, dt, night = 0) {
      if (!target) {
        clear();
        return false;
      }
      if (alpha <= 0.005) {
        setVisible(false);
        return Boolean(current?.ok);
      }
      const key = `${Math.round(target.x)}:${Math.round(target.y)}:${Math.round(target.z)}`;
      if (!current || current.key !== key) {
        clear();
        const found = pickOverlay(target) || pickGlb(target);
        current = { key, attached: found?.attached || [], own: found?.own || null, ok: Boolean(found), overlay: Boolean(found && !found.own), retry: 0.8, tries: 0 };
        // 빛무리 두께 상한: 명소 크기의 일부만큼 (작은 동상이 빛덩이에 묻히지 않게)
        setSize(found?.size);
        phase = 0;
      }
      // 명소 청크·덧씌운 모델이 아직 덜 불러와졌을 수 있음: 처음 몇 초는 다시 찾아 봄
      if (!current.overlay && current.tries < 8 && (current.retry -= dt) <= 0) {
        current.retry = 0.8;
        current.tries++;
        const ov = pickOverlay(target) || (!current.ok ? pickGlb(target) : null);
        if (ov) {
          const keep = current;
          clear();
          current = { ...keep, attached: ov.attached, own: ov.own, ok: true, overlay: !ov.own };
          setSize(ov.size);
        }
      }
      if (!current.ok) return false;
      setVisible(true);
      phase += dt;
      const pulse = 0.5 + 0.5 * Math.sin(phase * 2.6);
      // 숨쉬듯 부드럽게 밝아졌다 어두워짐 (밤엔 덜 눈부시게)
      const k = alpha * (night > 0.45 ? 0.75 : 1);
      haloIn.uniforms.uOpacity.value = (0.55 + 0.35 * pulse) * k;
      haloOut.uniforms.uOpacity.value = (0.45 + 0.4 * pulse) * k;
      haloIn.uniforms.uWidth.value = 0.012 + 0.004 * pulse;
      haloOut.uniforms.uWidth.value = 0.03 + 0.012 * pulse;
      rimMat.uniforms.uOpacity.value = (0.5 + 0.35 * pulse) * k;
      return true;
    },
    clear
  };
}
