// 추가 정밀 랜드마크 히어로 빌더 (싱가포르 마리나 베이 샌즈·아트사이언스·슈퍼트리 / 경주 첨성대·대릉원·계림 숲)
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { envCube } from './landmark-models.js?v=377';
import { getBotanicalDepthMaterial, getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=377';

const LITE = TV_BROWSER;

function makeRayGroundFinder(model) {
  const terrain = [];
  model.traverse((o) => {
    if (o.isMesh && !o.userData.overlay && /Terrain/i.test(o.name || '')) terrain.push(o);
  });
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const rc = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const p = new THREE.Vector3();
  return (x, z, fallback = 0) => {
    if (!terrain.length) return fallback;
    p.set(x, 600, z).applyMatrix4(model.matrixWorld);
    rc.set(p, down);
    const hits = rc.intersectObjects(terrain, false);
    if (hits.length > 0) return hits[0].point.applyMatrix4(inv).y;
    return fallback;
  };
}

function addPartUV(buckets, key, geo, uvScale = 0.08) {
  if (!geo) return;
  let arr = buckets[key];
  if (!arr) buckets[key] = arr = [];
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.uv) {
    const pos = g.attributes.position;
    if (!g.attributes.normal) g.computeVertexNormals();
    const nrm = g.attributes.normal;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i)), nz = Math.abs(nrm.getZ(i));
      if (ny >= nx && ny >= nz) { uv[i * 2] = x * uvScale; uv[i * 2 + 1] = z * uvScale; }
      else if (nx >= nz) { uv[i * 2] = z * uvScale; uv[i * 2 + 1] = y * uvScale; }
      else { uv[i * 2] = x * uvScale; uv[i * 2 + 1] = y * uvScale; }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') g.deleteAttribute(attr);
  }
  arr.push(g);
}

function addBoxUV(buckets, key, w, h, d, x, y, z, rotY = 0, rotX = 0, rotZ = 0, uvScale = 0.06) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const nrm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    if (ny > 0.5) uv.setXY(i, uv.getX(i) * w * uvScale, uv.getY(i) * d * uvScale);
    else if (nx > 0.5) uv.setXY(i, uv.getX(i) * d * uvScale, uv.getY(i) * h * uvScale);
    else uv.setXY(i, uv.getX(i) * w * uvScale, uv.getY(i) * h * uvScale);
  }
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  addPartUV(buckets, key, g, uvScale);
}

function addStrut(buckets, key, a, b, rad = 0.45, segs = 6) {
  const v0 = new THREE.Vector3(...a);
  const v1 = new THREE.Vector3(...b);
  const len = v0.distanceTo(v1);
  if (len < 0.05) return;
  const g = new THREE.CylinderGeometry(rad * 0.9, rad, len, segs, 1, false);
  const mid = v0.clone().add(v1).multiplyScalar(0.5);
  const dir = v1.clone().sub(v0).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  addPartUV(buckets, key, g, 0.08);
}

function flushBucketsUV(root, buckets, matMap, prefix) {
  for (const [key, list] of Object.entries(buckets)) {
    if (!list.length || !matMap[key]) continue;
    const geo = mergeGeometries(list);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, matMap[key]);
    m.name = `${prefix}_${key}`;
    m.castShadow = !LITE;
    m.receiveShadow = true;
    root.add(m);
  }
}

const _extraTex = {};
function cachedTex(key, size, painter) {
  if (_extraTex[key]) return _extraTex[key];
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  painter(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  _extraTex[key] = t;
  return t;
}

function makeMbsGlassTextures() {
  const day = cachedTex('mbsGlassDay', 256, (ctx, S) => {
    ctx.fillStyle = '#385269';
    ctx.fillRect(0, 0, S, S);
    const cols = 8;
    const rows = 8;
    const cw = S / cols;
    const rh = S / rows;
    for (let j = 0; j < rows; j++) {
      // Concrete/aluminum horizontal slab balcony band
      ctx.fillStyle = '#b4bcc4';
      ctx.fillRect(0, j * rh, S, rh * 0.22);
      ctx.fillStyle = '#1f3040';
      ctx.fillRect(0, j * rh + rh * 0.22, S, 2);
      for (let i = 0; i < cols; i++) {
        const s = Math.sin(i * 19.7 + j * 41.3) * 43758.5;
        const f = s - Math.floor(s);
        ctx.fillStyle = f > 0.65 ? '#486a88' : f > 0.30 ? '#2c465e' : '#1e3246';
        ctx.fillRect(i * cw + 2, j * rh + rh * 0.24, cw - 4, rh * 0.72);
        // Louver / vertical fin divider
        ctx.fillStyle = '#8b97a4';
        ctx.fillRect(i * cw, j * rh, 2, rh);
      }
    }
  });
  const night = cachedTex('mbsGlassNight', 256, (ctx, S) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, S, S);
    const cols = 8;
    const rows = 8;
    const cw = S / cols;
    const rh = S / rows;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const s = Math.sin(i * 23.1 + j * 53.7) * 43758.5;
        const f = s - Math.floor(s);
        if (f > 0.48) {
          const temp = Math.sin(i * 7.3 + j * 11.9) * 43758.5;
          const tf = temp - Math.floor(temp);
          ctx.fillStyle = tf > 0.72 ? '#cbe5ff' : '#ffd891';
          ctx.fillRect(i * cw + 3, j * rh + rh * 0.28, cw - 6, rh * 0.60);
        }
      }
    }
  });
  return [day, night];
}

function makeSillaGraniteTex() {
  return cachedTex('sillaGranite', 256, (ctx, S) => {
    ctx.fillStyle = '#978b79';
    ctx.fillRect(0, 0, S, S);
    const rows = 10;
    const cols = 6;
    const rh = S / rows;
    const cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const h = Math.sin(r * 17.3 + c * 31.7) * 43758.5;
        const f = h - Math.floor(h);
        const l = Math.round(136 + (f - 0.5) * 28);
        ctx.fillStyle = `rgb(${l + 6}, ${l - 2}, ${l - 14})`;
        ctx.fillRect(c * cw + off + 1.5, r * rh + 1.5, cw - 3, rh - 3);
      }
      ctx.fillStyle = 'rgba(54, 46, 36, 0.42)';
      ctx.fillRect(0, r * rh, S, 1.8);
    }
  });
}

function makeMossyTurfTex() {
  return cachedTex('mossyTurf', 256, (ctx, S) => {
    ctx.fillStyle = '#486032';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 600; i++) {
      const h = Math.sin(i * 12.98 + 4.1) * 43758.5;
      const f = h - Math.floor(h);
      const h2 = Math.sin(i * 78.23 + 9.7) * 43758.5;
      const f2 = h2 - Math.floor(h2);
      const g = Math.round(76 + f * 32);
      ctx.fillStyle = `rgb(${Math.round(g * 0.72)}, ${g}, ${Math.round(g * 0.45)})`;
      ctx.fillRect(f * S, f2 * S, 6 + (i % 8), 6 + ((i * 3) % 8));
    }
  });
}

// =========================================================================
// 1. 싱가포르 마리나 베이 (3동 아치형 트윈레그 호텔·340m 스카이파크·연꽃 아트사이언스·슈퍼트리 그로브)
// =========================================================================
export function buildMarinaBayHero(model, hideNodes) {
  hideNodes(model, /_Landmarks$/);
  const groundAt = makeRayGroundFinder(model);
  const root = new THREE.Group();
  root.name = 'MarinaBayHero';

  const B = {};
  const mbsYaw = (18 * Math.PI) / 180;
  const cosY = Math.cos(mbsYaw);
  const sinY = Math.sin(mbsYaw);
  const cx0 = 0;
  const cz0 = 45; // Three.js coord matches Blender (0, -45) -> +45 Z
  const gzMbs = groundAt(cx0, cz0, 1.5);

  // 마리나 베이 샌즈 3개 타워 (각 타워는 곡선형 동측 아치 다리 + 수직 서측 다리가 상부 V형 아트리움을 형성)
  for (const offX of [-52, 0, 52]) {
    const tx = cx0 + cosY * offX;
    const tz = cz0 - sinY * offX;
    const baseY = Math.max(0.8, groundAt(tx, tz, gzMbs) - 0.5);
    const nx = -sinY; // marina waterfront normal direction
    const nz = -cosY;
    const tiers = 10;
    const totalH = 198;
    const th = totalH / tiers;

    for (let k = 0; k < tiers; k++) {
      const f = k / (tiers - 1);
      const y = baseY + (k + 0.5) * th;
      // 아치형 동측 레그(큰 곡률) & 완만하게 기울어진 서측 레그가 상층에서 한 몸으로 결합
      const gapHalf = (1 - Math.pow(f, 0.85)) * 10.5 + 1.4;
      const spineShift = -Math.sin(f * Math.PI * 0.5) * 4.0;
      const legDepth = 11.5 - f * 2.2;
      const legW = 36.0 - f * 2.0;

      // Bayfront (West) curving wing + Garden (East) sloping wing
      for (const s of [-1, 1]) {
        const dOff = spineShift + s * gapHalf * (s > 0 ? 1.18 : 0.82);
        addBoxUV(B, 'mbsGlass', legW, th + 0.2, legDepth, tx + nx * dOff, y, tz + nz * dOff, mbsYaw, 0, 0, 0.032);
      }
      // Recessed warm atrium glazed core connecting both legs up to ~120m
      if (f < 0.72) {
        addBoxUV(B, 'atrium', legW * 0.82, th, gapHalf * 1.4, tx + nx * spineShift, y, tz + nz * spineShift, mbsYaw, 0, 0, 0.04);
      }
      // White architectural fin shear walls capping tower outer sides
      for (const sx of [-1, 1]) {
        addBoxUV(B, 'concrete', 2.4, th + 0.2, gapHalf * 2.2 + legDepth, tx + cosY * (sx * legW * 0.5) + nx * spineShift, y, tz - sinY * (sx * legW * 0.5) + nz * spineShift, mbsYaw, 0, 0, 0.04);
      }
    }
    // 23층 아트리움 지붕 테라스 포디움 연결부
    addBoxUV(B, 'concrete', 36, 4.5, 34, tx + nx * 1.0, baseY + 58, tz + nz * 1.0, mbsYaw, 0, 0, 0.04);
    // 지상 컨벤션 & 쇼핑 포디움 기단 (베이프론트 산책로 연결)
    addBoxUV(B, 'concrete', 48, 12, 42, tx + nx * 4, baseY + 6, tz + nz * 4, mbsYaw, 0, 0, 0.04);
  }

  // 340m 선박형 스카이파크 옥상 덱 + 북단 67m 캔틸레버 전망대 + 150m 인피니티 풀
  {
    const deckY = gzMbs + 198;
    const shipShape = new THREE.Shape([
      new THREE.Vector2(-152, -18),
      new THREE.Vector2(98, -20),
      new THREE.Vector2(168, -10),
      new THREE.Vector2(182, 0),
      new THREE.Vector2(168, 10),
      new THREE.Vector2(98, 20),
      new THREE.Vector2(-152, 18),
      new THREE.Vector2(-162, 0)
    ]);
    const deckGeo = new THREE.ExtrudeGeometry(shipShape, { depth: 7.2, bevelEnabled: true, bevelThickness: 0.7, bevelSize: 0.7, bevelSegments: 2 });
    deckGeo.rotateX(Math.PI / 2);
    deckGeo.rotateY(mbsYaw);
    deckGeo.translate(cx0 - sinY * (-4.5), deckY + 7.2, cz0 - cosY * (-4.5));
    addPartUV(B, 'steelHull', deckGeo, 0.025);

    // 150m 루프탑 인피니티 풀 + 목재 선박 데크 + 슬림한 유리 전망 파빌리온 (상자 블록 제거)
    addBoxUV(B, 'pool', 148, 0.9, 12.5, cx0 - sinY * (-10), deckY + 8.0, cz0 - cosY * (-10), mbsYaw, 0, 0, 0.04);
    addBoxUV(B, 'timber', 248, 0.7, 26, cx0 - sinY * (-2), deckY + 7.7, cz0 - cosY * (-2), mbsYaw, 0, 0, 0.04);
    addBoxUV(B, 'atrium', 64, 3.2, 18, cx0 + cosY * 138 - sinY * (-3), deckY + 9.2, cz0 - sinY * 138 - cosY * (-3), mbsYaw, 0, 0, 0.04);
    addBoxUV(B, 'steelHull', 146, 0.6, 0.8, cx0 - sinY * (-16.5), deckY + 8.4, cz0 - cosY * (-16.5), mbsYaw, 0, 0, 0.04);
    for (let px = -95; px <= 115; px += 22) {
      const pTop = new THREE.SphereGeometry(3.2, 7, 5);
      pTop.scale(1, 0.55, 1);
      pTop.translate(cx0 + cosY * px - sinY * 2, deckY + 11.2, cz0 - sinY * px - cosY * 2);
      addPartUV(B, 'palm', pTop, 0.1);
    }
  }

  // 아트사이언스 뮤지엄 (백색 연꽃 꽃잎 10매 — 노란 꼭짓점 박스 제거, 순백 채광 글레이즈)
  {
    const ax = -167;
    const az = -278;
    const ay = Math.max(0.6, groundAt(ax, az, 1.0));
    const pond = new THREE.CylinderGeometry(35, 36, 1.2, 28);
    pond.translate(ax, ay + 0.4, az);
    addPartUV(B, 'pool', pond, 0.05);
    const core = new THREE.CylinderGeometry(16, 12, 8.5, 10);
    core.translate(ax, ay + 4.8, az);
    addPartUV(B, 'lotus', core, 0.05);
    for (let p = 0; p < 10; p++) {
      const ang = (p / 10) * Math.PI * 2 + 0.15;
      const isTall = p % 2 === 0;
      const h = isTall ? 29.0 : 21.5;
      const lean = isTall ? 0.34 : 0.46;
      const petal = new THREE.CylinderGeometry(4.6, 2.2, h, 8, 1);
      petal.scale(1.1, 1.0, 0.42);
      petal.rotateX(lean);
      petal.translate(0, h * 0.46 + 4.5, 11.5);
      petal.rotateY(ang);
      petal.translate(ax, ay, az);
      addPartUV(B, 'lotus', petal, 0.05);
    }
  }

  // 가든스 바이 더 베이 본체 지형 버텍스에 자연스러운 열대 공원 잔디색을 입혀 네모난 판 경계를 없앰 + 대형 슈퍼트리 그로브(52~64m)
  {
    const gTex = model.getObjectByName('sg_marina_bay_Terrain');
    const colA = gTex?.geometry?.getAttribute('color');
    const posA = gTex?.geometry?.getAttribute('position');
    if (colA && posA) {
      let mod = 0;
      for (let i = 0; i < posA.count; i++) {
        const vx = posA.getX(i), vy = posA.getY(i), vz = posA.getZ(i);
        if (vy < 0.8) continue;
        const dOval = Math.hypot((vx - 345) / 185, (vz - 215) / 165);
        if (dOval < 1.0) {
          const blend = Math.max(0, Math.min(1, (1.0 - dOval) * 2.2));
          const lr = colA.getX(i), lg = colA.getY(i), lb = colA.getZ(i);
          colA.setXYZ(i, lr + (0.045 - lr) * blend, lg + (0.105 - lg) * blend, lb + (0.036 - lb) * blend);
          mod++;
        }
      }
      if (mod > 0) colA.needsUpdate = true;
    }
  }
  {
    const trees = [
      [322, 212, 56, 21.0, true],
      [370, 245, 64, 24.5, false],
      [414, 198, 50, 18.0, true],
      [348, 294, 46, 16.5, false],
      [294, 266, 40, 14.5, true]
    ];
    for (const [sx, sz, h, capR, isEmerald] of trees) {
      const sy = Math.max(0.8, groundAt(sx, sz, 1.5));
      // Tapered hyperboloid steel-concrete core + green vertical garden exo-ribs
      const core = new THREE.CylinderGeometry(2.2, 4.6, h * 0.84, 10);
      core.translate(sx, sy + h * 0.42, sz);
      addPartUV(B, 'concrete', core, 0.06);
      const vineWrap = new THREE.CylinderGeometry(2.8, 5.2, h * 0.72, 10);
      vineWrap.translate(sx, sy + h * 0.36, sz);
      addPartUV(B, 'palm', vineWrap, 0.08);
      // Inverted umbrella steel crown + radial cantilever trusses + subtle magenta/cyan glow ring
      const crownY = sy + h * 0.78;
      const canopy = new THREE.CylinderGeometry(capR * 0.96, 3.0, 3.4, 16);
      canopy.translate(sx, crownY + 0.4, sz);
      addPartUV(B, isEmerald ? 'supertreeCyan' : 'supertreeMagenta', canopy, 0.05);
      const rimRing = new THREE.TorusGeometry(capR, 0.55, 5, 16);
      rimRing.rotateX(Math.PI / 2);
      rimRing.translate(sx, crownY + 1.8, sz);
      addPartUV(B, 'steelHull', rimRing, 0.05);
      for (let r = 0; r < 12; r++) {
        const ra = (r / 12) * Math.PI * 2;
        addStrut(B, 'steelHull', [sx + Math.cos(ra) * 3.0, crownY - 4.4, sz + Math.sin(ra) * 3.0], [sx + Math.cos(ra) * capR * 1.05, crownY + 2.4, sz + Math.sin(ra) * capR * 1.05], 0.34, 4);
      }
    }
    // Elevated OCBC Skyway bridge linking the primary tall Supertrees
    const ySky = Math.max(0.8, groundAt(370, 245, 1.5)) + 23;
    addStrut(B, 'goldGlass', [322, ySky, 212], [370, ySky + 1, 245], 1.3, 6);
    addStrut(B, 'goldGlass', [370, ySky + 1, 245], [414, ySky - 1, 198], 1.3, 6);

    // Bayfront Conservatory glass gridshell blisters (Flower Dome & Cloud Forest)
    for (const [dx, dz, rx, ry, rz, yaw] of [
      [355, 86, 36, 26, 52, 0.4],
      [295, 138, 28, 34, 38, -0.3]
    ]) {
      const dy = Math.max(0.5, groundAt(dx, dz, 1.5));
      const dome = new THREE.SphereGeometry(1.0, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
      dome.scale(rx, ry, rz);
      dome.rotateY(yaw);
      dome.translate(dx, dy, dz);
      addPartUV(B, 'conservatoryGlass', dome, 0.04);
    }
  }

  const env = envCube();
  const [mbsDayTex, mbsNightTex] = makeMbsGlassTextures();
  const mbsGlassMat = new THREE.MeshStandardMaterial({
    name: 'MbsCurtainGlass',
    color: 0xdbeafe,
    map: mbsDayTex,
    roughness: 0.16,
    metalness: 0.62,
    envMap: env,
    envMapIntensity: 1.15,
    emissive: 0xffffff,
    emissiveMap: mbsNightTex,
    emissiveIntensity: 0
  });
  const concreteMat = new THREE.MeshStandardMaterial({ name: 'MbsShearConcrete', color: 0xd6d2ca, roughness: 0.78, emissive: 0x334155, emissiveIntensity: 0 });
  const steelHullMat = new THREE.MeshStandardMaterial({ name: 'MbsSkyParkSteel', color: 0x6c7480, roughness: 0.34, metalness: 0.68, envMap: env, envMapIntensity: 0.9, emissive: 0x1e293b, emissiveIntensity: 0 });
  const atriumMat = new THREE.MeshStandardMaterial({ name: 'MbsAtriumGlass', color: 0x1e3547, roughness: 0.18, metalness: 0.4, emissive: 0xfbbf24, emissiveIntensity: 0 });
  const goldGlassMat = new THREE.MeshStandardMaterial({ name: 'MbsSkyGold', color: 0xb88636, roughness: 0.22, metalness: 0.72, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const skyparkGlowMat = new THREE.MeshStandardMaterial({ name: 'MbsSkyDeckGlow', color: 0xe2e8f0, roughness: 0.3, emissive: 0xfde68a, emissiveIntensity: 0 });
  const poolMat = new THREE.MeshStandardMaterial({ name: 'MbsInfinityPoolAqua', color: 0x0ea5e9, roughness: 0.08, metalness: 0.45, envMap: env, envMapIntensity: 1.25, emissive: 0x0284c7, emissiveIntensity: 0 });
  const timberMat = new THREE.MeshStandardMaterial({ name: 'MbsTeakDeck', color: 0x8a6142, roughness: 0.84 });
  const lotusMat = new THREE.MeshStandardMaterial({ name: 'ArtScienceLotus', color: 0xf4f3ef, roughness: 0.30, metalness: 0.12, envMap: env, envMapIntensity: 0.65, emissive: 0x93c5fd, emissiveIntensity: 0 });
  const palmMat = new THREE.MeshStandardMaterial({ name: 'SgTropicalLeaf', color: 0x2f5a2e, roughness: 0.86 });
  const stCyanMat = new THREE.MeshStandardMaterial({ name: 'SupertreeEmeraldCrown', color: 0x3b484f, roughness: 0.56, metalness: 0.38, emissive: 0x22d3ee, emissiveIntensity: 0 });
  const stMagMat = new THREE.MeshStandardMaterial({ name: 'SupertreeVioletCrown', color: 0x4b4252, roughness: 0.56, metalness: 0.38, emissive: 0xe879f9, emissiveIntensity: 0 });
  const consGlassMat = new THREE.MeshStandardMaterial({ name: 'SgConservatoryGlass', color: 0x7ca2b8, roughness: 0.14, metalness: 0.55, envMap: env, envMapIntensity: 1.0, emissive: 0x38bdf8, emissiveIntensity: 0 });

  flushBucketsUV(root, B, {
    mbsGlass: mbsGlassMat,
    concrete: concreteMat,
    steelHull: steelHullMat,
    atrium: atriumMat,
    goldGlass: goldGlassMat,
    skyparkGlow: skyparkGlowMat,
    pool: poolMat,
    timber: timberMat,
    lotus: lotusMat,
    palm: palmMat,
    supertreeCyan: stCyanMat,
    supertreeMagenta: stMagMat,
    conservatoryGlass: consGlassMat
  }, 'MarinaBay');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    mbsGlassMat.emissiveIntensity = 1.18 * lit;
    concreteMat.emissiveIntensity = 0.22 * lit;
    steelHullMat.emissiveIntensity = 0.35 * lit;
    atriumMat.emissiveIntensity = 0.72 * lit;
    goldGlassMat.emissiveIntensity = 0.72 * lit;
    skyparkGlowMat.emissiveIntensity = 0.55 * lit;
    poolMat.emissiveIntensity = 0.45 * lit;
    lotusMat.emissiveIntensity = 0.28 * lit;
    stCyanMat.emissiveIntensity = 1.05 * lit;
    stMagMat.emissiveIntensity = 1.02 * lit;
    consGlassMat.emissiveIntensity = 0.35 * lit;
    palmMat.color.setHex(0x2f5a2e).lerp(new THREE.Color(0x182321), b * 0.8);
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 2. 경주 역사유적지구 (첨성대 석재 질감 + 대릉원 고분 잔디 + 계림 소나무 군락 160그루)
// =========================================================================
export function buildGyeongjuHistoricHero(model) {
  const groundAt = makeRayGroundFinder(model);
  const root = new THREE.Group();
  root.name = 'GyeongjuHistoricHero';

  // GLB 첨성대 석재(과다 백색 발광) & 대릉원 고분 잔디(형광 연두) 질감 교정
  const graniteTex = makeSillaGraniteTex();
  const turfTex = makeMossyTurfTex();
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.name === 'GraniteLight') {
        m.color.setHex(0xa89f90);
        m.map = graniteTex;
        m.roughness = 0.90;
        m.metalness = 0.02;
        m.envMapIntensity = 0.25;
        m.needsUpdate = true;
      } else if (m.name === 'PlazaLawn') {
        m.color.setHex(0x698249);
        m.map = turfTex;
        m.roughness = 0.94;
        m.metalness = 0.0;
        m.needsUpdate = true;
      }
    }
  });

  // 계림(雞林)·반월성·남천 일대 소나무(Pinus densiflora) 160그루 식재 (건물·첨성대·도로·고분 제외 구역)
  const avoid = [
    [0, 0, 58],       // 첨성대 및 광장 중앙
    [-190, -140, 125], // 대릉원 중앙 왕릉군
    [-120, 480, 75],   // 월정교 인근
    [-330, -240, 65]   // 교촌/기타 유적
  ];
  const zones = [
    { cx: -115, cz: 195, rx: 140, rz: 110, n: 120 }, // 계림 숲 본구역 밀집
    { cx: 145, cz: 145, rx: 145, rz: 115, n: 90 },   // 반월성/월성 능선 숲
    { cx: -320, cz: 85, rx: 110, rz: 110, n: 65 },   // 교촌·내물왕릉 인근 소나무
    { cx: 45, cz: 350, rx: 185, rz: 65, n: 55 }      // 남천 호안 버드나무·소나무
  ];

  const trunkPts = [];
  const crownPts = [];
  let seed = 17;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const z of zones) {
    for (let k = 0; k < z.n; k++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd());
      const px = z.cx + Math.cos(a) * z.rx * r;
      const pz = z.cz + Math.sin(a) * z.rz * r;
      if (avoid.some(([ax, az, ar]) => Math.hypot(px - ax, pz - az) < ar)) continue;
      const gy = groundAt(px, pz, -999);
      if (gy < 6.0 || gy > 45.0) continue;
      const sc = 0.78 + rnd() * 0.65;
      trunkPts.push([px, gy, pz, sc, rnd() * Math.PI * 2]);
      crownPts.push([px, gy + 5.8 * sc, pz, sc, rnd()]);
    }
  }

  if (trunkPts.length > 0) {
    const { urbanPine } = getBotanicalTreeTemplates();
    const { heroMat } = getBotanicalMaterials();
    const depthMat = getBotanicalDepthMaterial();
    const tInst = new THREE.InstancedMesh(urbanPine, heroMat, trunkPts.length);
    tInst.name = 'GyerimPineTrees';
    tInst.userData.sharedTreeAsset = true;
    tInst.castShadow = !LITE;
    tInst.receiveShadow = true;
    if (depthMat && tInst.castShadow) tInst.customDepthMaterial = depthMat;

    const d = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < trunkPts.length; i++) {
      const [px, py, pz, sc, yaw] = trunkPts[i];
      const [, , , , tv] = crownPts[i];
      d.position.set(px, py - 0.15, pz);
      d.rotation.set(0.05 * Math.sin(yaw), yaw, 0.04 * Math.cos(yaw));
      d.scale.set(sc * (0.95 + tv * 0.14), sc * (1.02 + (1 - tv) * 0.18), sc * (0.95 + tv * 0.14));
      d.updateMatrix();
      tInst.setMatrixAt(i, d.matrix);
      col.setRGB(0.86 + tv * 0.18, 0.90 + (1 - tv) * 0.14, 0.84 + tv * 0.12);
      tInst.setColorAt(i, col);
    }
    tInst.instanceMatrix.needsUpdate = true;
    if (tInst.instanceColor) tInst.instanceColor.needsUpdate = true;
    root.add(tInst);
  }

  function setNight(b) {
    // UrbanBotanicalTreeMat은 shader uCityNight로 야간 명암 자동 반영
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 3. 두바이 부르즈 칼리파 & 다운타운 플라자 (은빛 핀 커튼월·부르즈 레이크 호안·분수)
// =========================================================================
function makeDubaiGlassTex() {
  return cachedTex('dubaiGlass', 256, (ctx, S) => {
    ctx.fillStyle = '#6a8296';
    ctx.fillRect(0, 0, S, S);
    for (let j = 0; j < 10; j++) {
      ctx.fillStyle = '#b4c2cd';
      ctx.fillRect(0, (j / 10) * S, S, 2.5);
    }
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = 'rgba(235, 242, 248, 0.65)';
      ctx.fillRect((i / 8) * S, 0, 3, S);
      ctx.fillStyle = '#334d63';
      ctx.fillRect((i / 8) * S + 3, 0, S / 8 - 4, S);
    }
  });
}

export function buildDubaiBurjHero(model) {
  const groundAt = makeRayGroundFinder(model);
  const root = new THREE.Group();
  root.name = 'DubaiBurjHero';
  const dubaiTex = makeDubaiGlassTex();
  const env = envCube();

  // 기존 부르즈 칼리파 유리 재질(거친 흰 선)을 매끈한 알루미늄 세로 핀 + 반사 은빛 커튼월로 교체, 백색 기단도 사암 트라버틴 포디움으로 개선
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.name === 'JpGlassCurtain' || m.name === 'JpSkytreeWhite') {
        m.color.setHex(0xc8dae6);
        m.map = dubaiTex;
        m.roughness = 0.14;
        m.metalness = 0.72;
        m.envMap = env;
        m.envMapIntensity = 1.25;
        m.needsUpdate = true;
      } else if (m.name === 'JpGranitePlinth') {
        m.color.setHex(0xc5b296);
        m.map = makeSillaGraniteTex();
        m.roughness = 0.85;
        m.needsUpdate = true;
      }
    }
  });

  const B = {};
  const gz = Math.max(1.0, groundAt(0, 0, 4.0));
  // 부르즈 칼리파 기단 원형 수반 광장 + 분수 호수 산책로 데크 + 유리 아트리움 파빌리온
  const plaza = new THREE.CylinderGeometry(86, 92, 3.2, 32);
  plaza.translate(0, gz + 0.4, 0);
  addPartUV(B, 'travertine', plaza, 0.05);
  addBoxUV(B, 'promenade', 155, 2.2, 24, 55, gz + 0.2, 82, 0.35, 0, 0, 0.05);
  addBoxUV(B, 'glassPav', 58, 18, 28, -65, gz + 9.0, -45, 0.35, 0, 0, 0.05);
  addBoxUV(B, 'glassPav', 48, 26, 30, 82, gz + 13.0, -35, -0.25, 0, 0, 0.05);
  // 두바이 분수(Dubai Fountain) 275m 아크형 분수 노즐·물줄기 리본 @ 호수 내 (40..190, 95..175)
  for (let i = -8; i <= 8; i++) {
    const fx = 65 + i * 15;
    const fz = 135 + Math.sin(i * 0.35) * 18;
    const jetH = 14 + (1 - Math.abs(i) / 9) * 28;
    const jet = new THREE.ConeGeometry(1.6, jetH, 6);
    jet.translate(fx, 1.0 + jetH * 0.5, fz);
    addPartUV(B, 'fountain', jet, 0.1);
  }

  const travMat = new THREE.MeshStandardMaterial({ name: 'DubaiPlazaStone', color: 0xd4c2a3, map: makeSillaGraniteTex(), roughness: 0.84, emissive: 0x926028, emissiveIntensity: 0 });
  const promMat = new THREE.MeshStandardMaterial({ name: 'DubaiBoardwalk', color: 0xa6947a, map: makeSillaGraniteTex(), roughness: 0.86 });
  const pavMat = new THREE.MeshStandardMaterial({ name: 'DubaiGlassPodium', color: 0x7da4bf, map: dubaiTex, roughness: 0.16, metalness: 0.65, envMap: env, envMapIntensity: 1.15, emissive: 0xffe4a0, emissiveIntensity: 0 });
  const fountMat = new THREE.MeshStandardMaterial({ name: 'DubaiFountainJet', color: 0xe0f2fe, roughness: 0.2, transparent: true, opacity: 0.82, emissive: 0xfde68a, emissiveIntensity: 0 });
  flushBucketsUV(root, B, { travertine: travMat, promenade: promMat, glassPav: pavMat, fountain: fountMat }, 'DubaiHero');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    travMat.emissiveIntensity = 0.14 * lit;
    pavMat.emissiveIntensity = 0.62 * lit;
    fountMat.emissiveIntensity = 0.95 * lit;
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 4. 샌프란시스코 금문교 정밀 상판·트러스·수직 행거·해안 교각 보강
// =========================================================================
export function buildGoldenGateHero(model, _hide, cutTriangles = null) {
  const groundAt = makeRayGroundFinder(model);
  if (typeof cutTriangles === 'function') {
    cutTriangles(model, /_(Bldgs|Roofs)\b/, (x, y, z) => groundAt(x, z, -5) < 0.15);
  }
  const root = new THREE.Group();
  root.name = 'GoldenGateHero';
  const bridgeGrp = new THREE.Group();
  const bridgeYaw = Math.atan2(125, 580);
  const spanHalf = Math.hypot(125, 580); // ~593.3m
  bridgeGrp.rotation.y = bridgeYaw;
  root.add(bridgeGrp);

  // 기존 GLB 흰 기단 상자(JpGranitePlinth)와 노면 상판(JpConcreteBrut) 질감·명암 보정
  const graniteTex = makeSillaGraniteTex();
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.name === 'JpGranitePlinth') {
        m.color.setHex(0x888176);
        m.map = graniteTex;
        m.roughness = 0.88;
        m.needsUpdate = true;
      } else if (m.name === 'JpConcreteBrut') {
        m.color.setHex(0x4b5058);
        m.roughness = 0.86;
        m.needsUpdate = true;
      }
    }
  });

  const B = {};
  const deckY = 67.2;

  // 남북 주탑 하부 내후성 콘크리트 교각 펜더
  for (const tz of [-spanHalf, spanHalf]) {
    const wx = Math.sin(bridgeYaw) * tz;
    const wz = Math.cos(bridgeYaw) * tz;
    const fz = tz < 0 ? Math.max(0.5, groundAt(wx, wz, 2.0)) : 0.0;
    addBoxUV(B, 'concretePier', 44, Math.max(12, 16 - fz), 28, 0, Math.max(2, fz * 0.5 + 3), tz, 0, 0, 0, 0.06);
  }
  // 2.38km 6차선 아스팔트 상판(GLB 도로 위 살짝 얹힘) + 차선 + 인터내셔널 오렌지 강철 트러스 + 행거 케이블
  addBoxUV(B, 'asphalt', 21.5, 1.2, 2340, 0, deckY + 5.1, 0, 0, 0, 0, 0.05);
  addBoxUV(B, 'laneLine', 0.8, 0.16, 2320, 0, deckY + 5.8, 0, 0, 0, 0, 0.05);
  for (const sx of [-11.8, 11.8]) {
    addBoxUV(B, 'orangeSteel', 1.6, 5.4, 2340, sx, deckY + 1.5, 0, 0, 0, 0, 0.04);
    for (let z = -1080; z <= 1080; z += 40) {
      if (Math.abs(Math.abs(z) - spanHalf) < 28) continue;
      let catY = deckY + 10;
      if (Math.abs(z) <= spanHalf) {
        const u = z / spanHalf;
        catY = (deckY + 7.0) + 150.0 * (u * u);
      } else {
        const u = (Math.abs(z) - spanHalf) / 520;
        catY = 224 * (1 - u) + 74 * u - 32 * u * (1 - u);
      }
      addStrut(B, 'cable', [sx, deckY + 4.8, z], [sx, catY, z], 0.24, 5);
    }
    const prev = {};
    for (let z = -1100; z <= 1100; z += 40) {
      let cy;
      if (Math.abs(z) <= spanHalf) {
        const u = z / spanHalf;
        cy = (deckY + 7.0) + 150.0 * (u * u);
      } else {
        const u = Math.min(1, (Math.abs(z) - spanHalf) / 520);
        cy = 224 * (1 - u) + 74 * u - 32 * u * (1 - u);
      }
      if (prev.z !== undefined) addStrut(B, 'orangeSteel', [sx, prev.y, prev.z], [sx, cy, z], 0.60, 6);
      prev.y = cy; prev.z = z;
    }
  }
  for (let z = -1050; z <= 1050; z += 70) {
    addBoxUV(B, 'lampGlow', 1.2, 0.9, 1.2, 0, deckY + 10.5, z, 0, 0, 0, 0.1);
  }

  const concMat = new THREE.MeshStandardMaterial({ name: 'GoldenGatePier', color: 0x706c65, map: graniteTex, roughness: 0.90 });
  const aspMat = new THREE.MeshStandardMaterial({ name: 'GoldenGateAsphalt', color: 0x26292e, roughness: 0.82 });
  const lineMat = new THREE.MeshStandardMaterial({ name: 'GoldenGateLane', color: 0xe2c06b, roughness: 0.65 });
  const orgMat = new THREE.MeshStandardMaterial({ name: 'GoldenGateOrange', color: 0xc03622, roughness: 0.54, metalness: 0.25, emissive: 0x9a2b16, emissiveIntensity: 0 });
  const cabMat = new THREE.MeshStandardMaterial({ name: 'GoldenGateCable', color: 0x8d4234, roughness: 0.52, metalness: 0.45 });
  const lampMat = new THREE.MeshStandardMaterial({ name: 'GoldenGateLamp', color: 0xffe49e, roughness: 0.3, emissive: 0xffb84d, emissiveIntensity: 0 });
  flushBucketsUV(bridgeGrp, B, { concretePier: concMat, asphalt: aspMat, laneLine: lineMat, orangeSteel: orgMat, cable: cabMat, lampGlow: lampMat }, 'GoldenGateHero');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    orgMat.emissiveIntensity = 0.26 * lit;
    lampMat.emissiveIntensity = 1.35 * lit;
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 5. 타이베이 101 기단 석재 질감 + 비취빛 유리 커튼월 + 사그라다 파밀리아 몬주익 사암 보강
// =========================================================================
export function buildTaipei101Hero(model) {
  const root = new THREE.Group();
  root.name = 'Taipei101Hero';
  const granTex = makeSillaGraniteTex();
  const glassTex = makeDubaiGlassTex();
  const env = envCube();
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (m.name === 'JpGranitePlinth') {
        m.color.setHex(0x9b9284);
        m.map = granTex;
        m.roughness = 0.86;
        m.needsUpdate = true;
      } else if (m.name === 'JpGlassCurtain') {
        m.color.setHex(0x4f9088);
        m.map = glassTex;
        m.roughness = 0.14;
        m.metalness = 0.68;
        m.envMap = env;
        m.envMapIntensity = 1.25;
        m.needsUpdate = true;
      }
    }
  });
  return { root, setNight() {} };
}

export function buildSagradaFamiliaHero(model) {
  const root = new THREE.Group();
  root.name = 'SagradaHero';
  const stoneTex = makeSillaGraniteTex();
  let sandMat = null;
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (m.name === 'SagradaSandstone') {
        m.color.setHex(0xc8a477);
        m.map = stoneTex;
        m.roughness = 0.86;
        m.metalness = 0.04;
        m.emissive.setHex(0x926028);
        sandMat = m;
        m.needsUpdate = true;
      } else if (m.name === 'CityBuildingCyan' || m.name === 'CityBuildingSkyGlass') {
        m.color.setHex(0x9aa3a8);
      }
    }
  });
  function setNight(b) {
    if (sandMat) sandMat.emissiveIntensity = 0.24 * THREE.MathUtils.smoothstep(b, 0.25, 0.88);
  }
  setNight(0);
  return { root, setNight };
}

export function buildHKHarbourHero(model) {
  const root = new THREE.Group();
  root.name = 'HKHarbourHero';
  const glassTex = makeDubaiGlassTex();
  const env = envCube();
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (m.name === 'JpGlassCurtain') {
        m.color.setHex(0x88b4cc);
        m.map = glassTex;
        m.roughness = 0.14;
        m.metalness = 0.65;
        m.envMap = env;
        m.envMapIntensity = 1.25;
        m.needsUpdate = true;
      } else if (m.name === 'JpGranitePlinth') {
        m.color.setHex(0x8d8476);
        m.map = makeSillaGraniteTex();
        m.roughness = 0.88;
        m.needsUpdate = true;
      }
    }
  });
  return { root, setNight() {} };
}

// =========================================================================
// 6. 일본 주요 도시·성곽 공원 & 건물 외관·야간 네온·횡단보도 통합 실사 보강
// =========================================================================
export function buildJapanCityHero(id, model, cutTriangles = null) {
  if (id === 'jp-sapporo-odori' && typeof cutTriangles === 'function') {
    // 오도리 공원 중앙 축(TV탑 하부 포함) 위 잘못 생성된 주차장·주차선·주차차량 제거
    cutTriangles(model, /_(Parking|ParkingLines|Vehicles)\b/, (x, y, z) => x > -520 && x < 480 && z > 2 && z < 82);
  } else if (id === 'jp-tokyo-shibuya' && typeof cutTriangles === 'function') {
    // GLB 랜드마크 메시에 내장된 잔디 침범 초대형 흰색 횡단보도(JpShikkuiPlaster, y=1.83..1.91) 제거 후 아스팔트 내부만 재배치
    cutTriangles(model, /Landmarks/, (x, y, z) => Math.abs(x) < 52 && Math.abs(z) < 52 && y > 1.70 && y < 2.05);
  }
  const groundAt = makeRayGroundFinder(model);
  const root = new THREE.Group();
  root.name = `JapanHero_${id}`;
  const glassTex = makeDubaiGlassTex();
  const granTex = makeSillaGraniteTex();
  const env = envCube();

  const makeClockTex = () => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#0c131d'; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = '#334155'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 120);
    g.fillStyle = '#111827'; g.fillRect(16, 16, 224, 96);
    g.fillStyle = '#34d399'; g.font = 'bold 74px monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('12:08', 128, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  // 1) 백색·네온 단색 재질 정밀 다듬기 (인터컨티넨탈 돛단배, 코쿤 타워, 풋타운/히카리에 기단, 히로시마 평화박물관, 오사카성 이시가키)
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      const mn = m.name || '';
      if (mn === 'JpGranitePlinth' || mn === 'TowerWhite') {
        m.color.setHex(id === 'jp-osaka-castle' ? 0x7b756b : 0x928a7d);
        m.map = granTex;
        m.roughness = 0.88;
        m.needsUpdate = true;
      } else if ((mn === 'JpWhiteClapboard' && (id === 'jp-yokohama-minato' || id === 'jp-tokyo-shibuya'))
        || (mn === 'JpSkytreeWhite' && (id === 'jp-tokyo-shinjuku' || id === 'jp-yokohama-minato'))
        || (mn === 'JpShikkuiPlaster' && id === 'jp-yokohama-minato')) {
        // 인터컨티넨탈 돛단배·코스모클록·109 곡면 커튼월 실버-펄 외피
        m.color.setHex(mn === 'JpShikkuiPlaster' ? 0xcad6e0 : 0xb8ccd8);
        m.map = glassTex;
        m.roughness = 0.18;
        m.metalness = 0.56;
        m.envMap = env;
        m.envMapIntensity = 1.15;
        m.needsUpdate = true;
      } else if ((mn === 'JpSkytreeIkiCyan' || mn === 'JpSkytreeMiyabiPurple') && id !== 'jp-tokyo-asakusa') {
        m.color.setHex(0x4a6980);
        m.map = glassTex;
        m.roughness = 0.18;
        m.metalness = 0.60;
        m.needsUpdate = true;
      } else if (mn === 'JpConcreteBrut' && (id === 'jp-hiroshima-peace' || id === 'jp-tokyo-shibuya')) {
        m.color.setHex(id === 'jp-tokyo-shibuya' ? 0x7a766e : 0x8c877c);
        m.map = id === 'jp-tokyo-shibuya' ? glassTex : granTex;
        m.roughness = id === 'jp-tokyo-shibuya' ? 0.34 : 0.88;
        m.metalness = id === 'jp-tokyo-shibuya' ? 0.38 : 0.05;
        m.needsUpdate = true;
      }
    }
  });

  // 2) 공원·성곽 구역 지형 버텍스 잔디 녹화 & 나무 군락 (오사카성·히메지성·히로시마 평화공원·시바공원·오도리공원)
  const minParkY = id === 'jp-sapporo-odori' ? -3.5 : 0.8;
  const minTreeY = id === 'jp-sapporo-odori' ? -3.2 : 2.2;
  const paintOvalPark = (cx, cz, rx, rz) => {
    const ter = model.getObjectByName(`${id.replace(/-/g, '_')}_Terrain`) || model.getObjectByName(`ov_${id.replace(/-/g, '_')}_Terrain`);
    const colA = ter?.geometry?.getAttribute('color');
    const posA = ter?.geometry?.getAttribute('position');
    if (!colA || !posA) return;
    let mod = 0;
    for (let i = 0; i < posA.count; i++) {
      const vx = posA.getX(i), vy = posA.getY(i), vz = posA.getZ(i);
      if (vy < minParkY) continue;
      const dO = Math.hypot((vx - cx) / rx, (vz - cz) / rz);
      if (dO < 1.0) {
        const bl = Math.max(0, Math.min(1, (1.0 - dO) * 2.2));
        const lr = colA.getX(i), lg = colA.getY(i), lb = colA.getZ(i);
        colA.setXYZ(i, lr + (0.042 - lr) * bl, lg + (0.105 - lg) * bl, lb + (0.034 - lb) * bl);
        mod++;
      }
    }
    if (mod > 0) colA.needsUpdate = true;
  };

  const groves = [];
  if (id === 'jp-osaka-castle') {
    paintOvalPark(0, 0, 320, 320);
    groves.push({ cx: 0, cz: 0, rx: 280, rz: 280, avoidR: 55, n: 190 });
  } else if (id === 'jp-himeji-castle') {
    paintOvalPark(0, 0, 260, 260);
    groves.push({ cx: 0, cz: 0, rx: 230, rz: 230, avoidR: 48, n: 220 });
  } else if (id === 'jp-hiroshima-peace') {
    paintOvalPark(-85, 110, 125, 195);
    groves.push({ cx: -85, cz: 110, rx: 110, rz: 175, avoidR: 35, n: 160 });
  } else if (id === 'jp-sapporo-odori') {
    paintOvalPark(90, 41, 380, 42);
    groves.push({ cx: 90, cz: 41, rx: 350, rz: 26, avoidR: 18, n: 165 });
  } else if (id === 'tokyo-tower') {
    paintOvalPark(95, 55, 190, 165);
    groves.push({ cx: 95, cz: 55, rx: 175, rz: 150, avoidR: 46, n: 120 });
  }

  const trunkPts = [];
  const crownPts = [];
  let seed = 42;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (const g of groves) {
    for (let k = 0; k < g.n; k++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd());
      const px = g.cx + Math.cos(a) * g.rx * r;
      const pz = g.cz + Math.sin(a) * g.rz * r;
      if (Math.hypot(px - g.cx, pz - g.cz) < g.avoidR) continue;
      const gy = groundAt(px, pz, -99);
      if (gy < minTreeY) continue;
      const sc = 0.72 + rnd() * 0.65;
      trunkPts.push([px, gy, pz, sc, rnd() * Math.PI * 2]);
      crownPts.push([px, gy + 5.2 * sc, pz, sc, rnd()]);
    }
  }
  if (trunkPts.length > 0) {
    const { urbanZelkova } = getBotanicalTreeTemplates();
    const { heroMat } = getBotanicalMaterials();
    const depthMat = getBotanicalDepthMaterial();
    const cI = new THREE.InstancedMesh(urbanZelkova, heroMat, trunkPts.length);
    cI.name = `JpParkTrees_${id}`;
    cI.userData.sharedTreeAsset = true;
    cI.castShadow = !LITE;
    cI.receiveShadow = true;
    if (depthMat && cI.castShadow) cI.customDepthMaterial = depthMat;
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    const hasSakura = id === 'jp-osaka-castle' || id === 'jp-himeji-castle' || id === 'tokyo-tower';
    for (let i = 0; i < trunkPts.length; i++) {
      const [px, py, pz, sc, yaw] = trunkPts[i];
      const [, , , , tv] = crownPts[i];
      d.position.set(px, py - 0.12, pz);
      d.rotation.set((tv - 0.5) * 0.05, yaw, (tv - 0.5) * 0.04);
      d.scale.setScalar(sc * 0.96);
      d.updateMatrix();
      cI.setMatrixAt(i, d.matrix);
      if (hasSakura && tv > 0.78) col.setRGB(1.12, 0.74, 0.84);
      else col.setRGB(0.86 + tv * 0.18, 0.90 + (1 - tv) * 0.16, 0.82 + tv * 0.12);
      cI.setColorAt(i, col);
    }
    cI.instanceMatrix.needsUpdate = true;
    if (cI.instanceColor) cI.instanceColor.needsUpdate = true;
    root.add(cI);
  }

  // 3) 시부야 스크램블 횡단보도(GLB 중심 0,0) + QFront 및 삿포로 오도리공원 잔디·TV탑 디지털 시계
  const B = {};
  const clockTex = id === 'jp-sapporo-odori' ? makeClockTex() : null;
  const deckGlowMat = new THREE.MeshStandardMaterial({
    name: 'JpHeroNeon',
    color: clockTex ? 0xdfffe8 : 0xe2e8f0,
    map: clockTex || glassTex,
    roughness: 0.28,
    emissive: clockTex ? 0x10b981 : 0xffe4a0,
    emissiveMap: clockTex || null,
    emissiveIntensity: clockTex ? 0.55 : 0,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ name: 'JpCrosswalk', color: 0xe2e6ec, roughness: 0.72, emissive: 0x94a3b8, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -10 });
  const lawnMat = new THREE.MeshStandardMaterial({ name: 'OdoriParkLawn', color: 0x2f5a2d, roughness: 0.94 });
  if (id === 'jp-tokyo-shibuya') {
    // Scramble 교차로: 아스팔트 모양에서 교차로 가운데와 갈래 길을 찾아 길목마다 횡단보도, 가운데에 대각선 하나.
    // 막대는 네 귀퉁이가 모두 아스팔트 위일 때만 놓음
    model.updateMatrixWorld(true);
    const modelInv = model.matrixWorld.clone().invert();
    const roadSurfs = [];
    model.traverse((o) => {
      if (o.isMesh && o.visible && /(_Roads?\b|RoadAsphalt)/i.test(o.name || '')) roadSurfs.push(o);
    });
    const rcR = new THREE.Raycaster();
    const downV = new THREE.Vector3(0, -1, 0);
    const seenY = new Map();
    const roadY = (x, z) => {
      const k = `${Math.round(x * 4)},${Math.round(z * 4)}`;
      if (seenY.has(k)) return seenY.get(k);
      rcR.set(new THREE.Vector3(x, 80, z).applyMatrix4(model.matrixWorld), downV);
      const h = rcR.intersectObjects(roadSurfs, false);
      const y = h.length ? h[0].point.clone().applyMatrix4(modelInv).y : null;
      seenY.set(k, y);
      return y;
    };
    const reach = (x, z, a, max) => {
      let d = 0;
      while (d < max && roadY(x + Math.cos(a) * (d + 0.5), z + Math.sin(a) * (d + 0.5)) !== null) d += 0.5;
      return d;
    };
    let X = 0, Z = 0, R = -1;
    for (let x = -12; x <= 8; x += 1) {
      for (let z = -9; z <= 9; z += 1) {
        if (roadY(x, z) === null) continue;
        let r = 99;
        for (let a = 0; a < 16 && r > R; a++) r = Math.min(r, reach(x, z, (a * Math.PI) / 8, 14));
        if (r > R) { R = r; X = x; Z = z; }
      }
    }
    const bar = (x, z, a, len) => {
      // a: 막대 긴 쪽 방향
      const ux = Math.cos(a), uz = Math.sin(a);
      let y = -1e9;
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        const h = roadY(x + ux * s * len * 0.5 - uz * t * 0.3, z + uz * s * len * 0.5 + ux * t * 0.3);
        if (h === null) return;
        y = Math.max(y, h);
      }
      addBoxUV(B, 'stripe', len, 0.08, 0.5, x, y + 0.05, z, -a, 0, 0, 0.1);
    };
    if (R > 0) {
      const N = 72, arm = [];
      for (let i = 0; i < N; i++) arm.push(reach(X, Z, (i * 2 * Math.PI) / N, 26) >= 24);
      const dirs = [];
      const st = arm.indexOf(false);
      for (let k = 1, run = 0; k <= N; k++) {
        const i = (st + k) % N;
        if (arm[i]) run++;
        else if (run) { dirs.push(((st + k - 1 - (run - 1) / 2) * 2 * Math.PI) / N); run = 0; }
      }
      for (const a of dirs) {
        const d = R + 5;
        for (let s = -12; s <= 12; s += 1) bar(X + Math.cos(a) * d - Math.sin(a) * s, Z + Math.sin(a) * d + Math.cos(a) * s, a, 3.4);
      }
      if (dirs.length > 1) {
        const w = (dirs[0] + dirs[1]) / 2;
        for (let s = -R - 2; s <= R + 2; s += 1) bar(X + Math.cos(w) * s, Z + Math.sin(w) * s, w + Math.PI / 2, 3);
      }
    }
  } else if (id === 'jp-sapporo-odori') {
    for (let bx = -240; bx <= 360; bx += 72) {
      const ly = groundAt(bx, 41, 14.0);
      if (ly >= -3.5) addBoxUV(B, 'lawn', 64, 0.36, 30, bx, ly + 0.32, 41, 0, 0, 0, 0.04);
    }
    const towerGround = groundAt(440, 41, 14.0);
    if (towerGround >= -3.5) addBoxUV(B, 'lawn', 44, 0.32, 34, 440, towerGround + 0.28, 41, 0, 0, 0, 0.05);
    const gy = groundAt(440, 41, 14.0);
    for (const dir of [-1, 1]) {
      addBoxUV(B, 'neon', 1.6, 5.4, 11.2, 440 + dir * 8.2, gy + 79, 41, 0, 0, 0, 0.1);
      addBoxUV(B, 'neon', 11.2, 5.4, 1.6, 440, gy + 79, 41 + dir * 8.2, 0, 0, 0, 0.1);
    }
    addBoxUV(B, 'deckGlowGlass', 19.6, 9.6, 19.6, 440, gy + 92, 41, 0, 0, 0, 0.06);
  }
  const deckGlassMat = new THREE.MeshStandardMaterial({ name: 'SapporoDeckGlass', color: 0x3b5870, map: glassTex, roughness: 0.14, metalness: 0.6, envMap: env, emissive: 0xffd890, emissiveIntensity: 0 });
  flushBucketsUV(root, B, { stripe: stripeMat, neon: deckGlowMat, deckGlowGlass: deckGlassMat, lawn: lawnMat }, `JapanAccent_${id}`);

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    lawnMat.color.setHex(0x2f5a2d).lerp(new THREE.Color(0x132215), THREE.MathUtils.smoothstep(b, 0.32, 0.90) * 0.72);
    deckGlowMat.emissiveIntensity = clockTex ? (0.55 + 0.75 * lit) : (1.05 * lit);
    stripeMat.emissiveIntensity = 0.22 * lit;
    deckGlassMat.emissiveIntensity = 0.85 * lit;
  }
  setNight(0);
  return { root, setNight };
}

function makeBasaltCliffTex() {
  return cachedTex('basalt-cliff', 256, (g, s) => {
    g.fillStyle = '#47433e'; g.fillRect(0, 0, s, s);
    let seed = 73;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let x = 0; x < s; x += 14) {
      g.fillStyle = `rgba(18,18,16,${0.18 + rnd() * 0.16})`;
      g.fillRect(x, 0, 2 + rnd() * 2, s);
    }
    for (let i = 0; i < 420; i++) {
      g.fillStyle = rnd() > 0.5 ? `rgba(255,245,230,${rnd() * 0.08})` : `rgba(12,12,10,${rnd() * 0.18})`;
      g.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 6, 2 + rnd() * 8);
    }
  });
}

// =========================================================================
// 9. 대한민국 전국 주요 도시·명소 통합 고도화 (충돌 제거·석재/현무암/목재 재질·공원 잔디·수림·월영교 완전 연결)
// =========================================================================
export function buildKoreaRegionalHero(id, model, cutTriangles = null) {
  const groundAt = makeRayGroundFinder(model);
  const root = new THREE.Group();
  root.name = `KoreaRegionalHero_${id}`;
  const granTex = makeSillaGraniteTex();
  const glassTex = makeDubaiGlassTex();
  const basaltTex = id === 'kr-jeju-seongsan' ? makeBasaltCliffTex() : null;
  const env = envCube();

  // 1) GLB 중복 건물 충돌 제거 및 민속촌/한옥마을 현대 차선 제거
  if (typeof cutTriangles === 'function') {
    if (id === 'kr-daegu-83tower') {
      // (0,0) 83타워를 관통하던 OSM 유리 고층빌딩 제거
      cutTriangles(model, /_(Bldgs|Roofs)\b/, (x, y, z) => Math.hypot(x, z) < 42);
    } else if (id === 'kr-incheon-songdo') {
      // 포스코타워(-420,-120)와 겹치는 중복 고층 박스 제거
      cutTriangles(model, /_(Bldgs|Roofs)\b/, (x, y, z) => Math.hypot(x + 414, z + 100) < 58 && y > 40);
    } else if (id === 'kr-jeonju-hanok') {
      cutTriangles(model, /ParkingLines\b/, (x, y, z) => x > -280 && x < 110 && z > -160 && z < 140);
    } else if (id === 'kr-andong-hahoe') {
      // 민속촌 내부 현대 차량·버스 제거
      cutTriangles(model, /_Vehicles\b/, () => true);
    } else if (id === 'kr-hapcheon-haeinsa') {
      // 대적광전 좌·중앙 정면 앞마당을 가리던 소나무(TradRedPine·GayasanPineFoliage) 핀포인트 정리 (노드 행렬 및 비인덱스 메시 모두 지원)
      model.updateMatrixWorld(true);
      const modelInv = model.matrixWorld.clone().invert();
      const v = new THREE.Vector3();
      model.traverse((o) => {
        if (!o.isMesh || !/HaeinsaHeritageHalls/.test(`${o.name} ${o.parent ? o.parent.name : ''}`)) return;
        const mn = (Array.isArray(o.material) ? o.material[0]?.name : o.material?.name) || '';
        if (!/Pine|Foliage/i.test(mn)) return;
        const geo = o.geometry; const pos = geo?.getAttribute('position');
        if (!pos) return;
        const rel = modelInv.clone().multiply(o.matrixWorld);
        const idx = geo.getIndex();
        const cnt = idx ? idx.count : pos.count;
        const keep = [];
        for (let k = 0; k < cnt; k += 3) {
          const a = idx ? idx.getX(k) : k;
          const b = idx ? idx.getX(k + 1) : k + 1;
          const c = idx ? idx.getX(k + 2) : k + 2;
          v.set(
            (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3,
            (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3,
            (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3
          ).applyMatrix4(rel);
          if (v.x > -48 && v.x < 32 && v.z > -38 && v.z < 38) continue;
          keep.push(a, b, c);
        }
        if (keep.length < cnt) {
          if (idx) geo.setIndex(keep);
          else {
            const np = new Float32Array(keep.length * 3);
            for (let i = 0; i < keep.length; i++) {
              const s = keep[i];
              np[i * 3] = pos.getX(s); np[i * 3 + 1] = pos.getY(s); np[i * 3 + 2] = pos.getZ(s);
            }
            geo.setAttribute('position', new THREE.BufferAttribute(np, 3));
            geo.computeVertexNormals();
          }
        }
      });
    } else if (id === 'kr-pohang-yeongildae') {
      // 환호공원 곶 끝단 수면 위 해안 도로 조각 정리
      cutTriangles(model, /_(Roads|Trails|Parking)\b/, (x, y, z) => x > 180 && z < -250 && y < 2.4);
    } else if (id === 'kr-gangneung-gyeongpo') {
      // 경포대 누각 서쪽 언덕을 침범한 경포호 수면 삼각형 제거해 내륙 솔숲 언덕과 자연 연결
      cutTriangles(model, /_Water\b/, (x, y, z) => x < -350 && z > 190 && z < 410);
    }
  }
  if (id === 'kr-sejong-lake') {
    // 이응다리(745, 507) 남쪽 수변이 원형 디오라마 마스크(0.945)에 잘려 금강 수면이 사라지던 현상 해소
    const sc = model.scale.x || 1;
    model.userData.dioramaMask = [0, -320 * sc, 1620 * sc, 1760 * sc];
  }

  // 2) 백색 석조·성곽·기념물·목책교·아스팔트 재질 사실화
  const MODERN_STONE_IDS = new Set([
    'kr-daejeon-expo', 'kr-pohang-yeongildae', 'kr-chuncheon-lake',
    'kr-gwangju-acc', 'kr-incheon-songdo', 'kr-busan-haeundae', 'kr-yeosu-expo'
  ]);
  const waterYHint = {
    'kr-andong-hahoe': -3.2,
    'kr-buyeo-gungnamji': -0.8,
    'kr-daejeon-expo': 2.0,
    'kr-jeonju-hanok': 9.3,
    'kr-daegu-83tower': 72.0,
    'kr-sejong-lake': 1.0,
    'kr-chuncheon-lake': 0.5,
    'kr-andong-wolyeong': 0.8
  }[id] ?? 0.0;

  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (id === 'kr-andong-hahoe' && /ParkingLines\b/.test(o.name || '')) {
      o.visible = false;
      return;
    }
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      const mn = m.name || '';
      if (mn === 'FortressStone') {
        m.color.setHex(id === 'kr-jeju-seongsan' ? 0x46423d : 0x7c766b);
        m.map = basaltTex || granTex;
        m.roughness = id === 'kr-jeju-seongsan' ? 0.96 : 0.90;
        m.needsUpdate = true;
      } else if (mn === 'TradBulgukGranite' || mn === 'TradPagodaGranite' || mn === 'TradBoulderStone' || mn === 'GraniteLight') {
        const isMod = MODERN_STONE_IDS.has(id);
        m.color.setHex(isMod ? 0x8e9399 : 0x8d8578);
        m.map = granTex;
        m.roughness = isMod ? 0.80 : 0.91;
        m.needsUpdate = true;
      } else if (mn === 'SilverSteel' && (id === 'kr-incheon-songdo' || id === 'kr-daejeon-expo' || id === 'kr-chuncheon-lake' || id === 'kr-yeosu-expo' || id === 'kr-gwangju-acc' || id === 'kr-busan-nampodong')) {
        m.color.setHex(id === 'kr-gwangju-acc' ? 0x7a8189 : 0x9ab0bf);
        m.map = glassTex;
        m.roughness = 0.24;
        m.metalness = 0.54;
        m.envMap = env;
        m.needsUpdate = true;
      } else if (mn === 'NeonBridgeCyan' && (id === 'kr-incheon-songdo' || id === 'kr-sejong-lake' || id === 'kr-chuncheon-lake')) {
        m.color.setHex(0x7c8f9e);
        m.roughness = 0.28;
        m.metalness = 0.45;
        if (m.emissive) m.emissive.setHex(0x1e293b);
        m.emissiveIntensity = 0.08;
        m.needsUpdate = true;
      } else if (mn === 'NeonWarmSpot' && (id === 'kr-suwon-hwaseong' || id === 'kr-pohang-yeongildae')) {
        m.color.setHex(id === 'kr-pohang-yeongildae' ? 0x6f757c : 0x766e62);
        m.map = granTex;
        m.roughness = 0.88;
        if (m.emissive) m.emissive.setHex(0xd97706);
        m.emissiveIntensity = 0;
        m.needsUpdate = true;
      } else if (mn === 'BridgeCedarWood') {
        m.color.setHex(0x6d4c33);
        m.map = granTex;
        m.roughness = 0.88;
        m.needsUpdate = true;
      } else if (mn === 'RoadMarking') {
        if (id === 'kr-andong-hahoe') o.visible = false;
        else { m.color.setHex(0x9d9b92); m.needsUpdate = true; }
      } else if (mn === 'RoadAsphalt' && id === 'kr-andong-hahoe') {
        m.color.setHex(0x78664e);
        m.roughness = 0.95;
        m.needsUpdate = true;
      } else if (mn === 'ParkLawn' || mn === 'PlazaLawn') {
        m.color.setHex(0x436236);
        m.roughness = 0.92;
        m.needsUpdate = true;
      }
    }
  });

  // 3) 지형 버텍스 컬러 보정 (하회마을·전주·송도·불국사·부여·경포 황토·잔디 녹화)
  const terrainName = model.getObjectByName(`${id.replace(/-/g, '_')}_Terrain`)
    || model.getObjectByName(`trad_${id.replace(/-/g, '_')}_Terrain`);
  const tPos = terrainName?.geometry?.getAttribute('position');
  const tCol = terrainName?.geometry?.getAttribute('color');
  const paintRegion = (cx, cz, rx, rz, rgb, blend = 1.0, minY = -99) => {
    if (!tPos || !tCol) return;
    let chg = 0;
    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i), vy = tPos.getY(i), vz = tPos.getZ(i);
      if (vy < minY) continue;
      const dO = Math.hypot((vx - cx) / rx, (vz - cz) / rz);
      if (dO < 1.0) {
        const w = Math.min(1, (1.0 - dO) * 2.2) * blend;
        const lr = tCol.getX(i), lg = tCol.getY(i), lb = tCol.getZ(i);
        tCol.setXYZ(i, lr + (rgb[0] - lr) * w, lg + (rgb[1] - lg) * w, lb + (rgb[2] - lb) * w);
        chg++;
      }
    }
    if (chg > 0) tCol.needsUpdate = true;
  };

  if (id === 'kr-andong-hahoe') {
    paintRegion(0, 0, 520, 520, [0.22, 0.16, 0.10], 0.92, waterYHint + 0.6);
    paintRegion(-140, -250, 260, 85, [0.055, 0.11, 0.042], 0.90, waterYHint + 0.5);
  } else if (id === 'kr-jeonju-hanok') {
    paintRegion(-90, -10, 250, 220, [0.20, 0.17, 0.13], 0.85, waterYHint + 0.5);
  } else if (id === 'kr-incheon-songdo') {
    paintRegion(-140, 160, 360, 120, [0.048, 0.105, 0.038], 0.92, waterYHint + 0.1);
  } else if (id === 'kr-gyeongju-bulguksa' || id === 'kr-buyeo-gungnamji' || id === 'kr-hapcheon-haeinsa') {
    const cx = id === 'kr-buyeo-gungnamji' ? 180 : 0;
    const cz = id === 'kr-buyeo-gungnamji' ? 160 : 0;
    paintRegion(cx, cz, 120, 120, [0.24, 0.20, 0.14], 0.85, waterYHint + 0.8);
    paintRegion(0, 0, 620, 620, [0.050, 0.102, 0.040], 0.55, waterYHint + 1.5);
  } else if (id === 'kr-daejeon-expo') {
    paintRegion(0, 170, 560, 145, [0.052, 0.112, 0.042], 0.88, waterYHint + 0.3);
  } else if (id === 'kr-gangneung-gyeongpo') {
    paintRegion(310, 0, 145, 520, [0.045, 0.098, 0.036], 0.90, waterYHint + 0.2);
    paintRegion(510, 0, 95, 560, [0.34, 0.28, 0.19], 0.82, waterYHint + 0.1);
  } else if (id === 'kr-gwangju-acc') {
    paintRegion(-35, 0, 110, 85, [0.055, 0.115, 0.044], 0.90, waterYHint + 0.4);
  } else if (id === 'kr-sejong-lake') {
    paintRegion(-418, -637, 290, 290, [0.050, 0.108, 0.040], 0.85, waterYHint + 0.2);
    paintRegion(740, 180, 540, 180, [0.052, 0.112, 0.042], 0.88, waterYHint + 0.2);
    paintRegion(780, 740, 520, 160, [0.052, 0.110, 0.042], 0.85, waterYHint + 0.2);
  } else if (id === 'kr-chuncheon-lake') {
    paintRegion(-210, 190, 340, 240, [0.054, 0.114, 0.044], 0.90, waterYHint + 0.3);
    paintRegion(-50, -900, 720, 240, [0.048, 0.105, 0.038], 0.88, waterYHint + 0.3);
  } else if (id === 'kr-busan-nampodong') {
    paintRegion(180, -320, 320, 260, [0.052, 0.106, 0.042], 0.72, waterYHint + 0.4);
  }

  // 4) 공원 잔디 띠·성산 분화구·부용대 암벽·경포대 언덕·월영교 완전 연결
  const B = {};
  const turfMat = new THREE.MeshStandardMaterial({ name: 'KrRegionalTurf', color: 0x365a2d, roughness: 0.93 });
  const earthMat = new THREE.MeshStandardMaterial({ name: 'KrCourtyardEarth', color: 0x8b775b, map: granTex, roughness: 0.95 });
  const cedarMat = new THREE.MeshStandardMaterial({ name: 'KrWolyeongCedar', color: 0x62442d, map: granTex, roughness: 0.88 });
  const cliffMat = new THREE.MeshStandardMaterial({
    name: 'KrCliffRock',
    color: id === 'kr-andong-hahoe' ? 0x7b7163 : 0x524c45,
    map: basaltTex || granTex,
    roughness: 0.96
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({ name: 'KrBridgeLantern', color: 0xffe4b5, emissive: 0xffb74d, emissiveIntensity: 0 });
  const deckWoodMat = new THREE.MeshStandardMaterial({ name: 'KrBoardwalk', color: 0x705136, map: granTex, roughness: 0.90 });

  if (id === 'kr-buyeo-gungnamji' || id === 'kr-suwon-hwaseong') {
    const cx = id === 'kr-buyeo-gungnamji' ? 185 : id === 'kr-suwon-hwaseong' ? -6 : -1;
    const cz = id === 'kr-buyeo-gungnamji' ? 160 : id === 'kr-suwon-hwaseong' ? -1 : -14;
    const gy = groundAt(cx, cz, 12.0);
    addBoxUV(B, 'earth', 76, 0.28, 72, cx, gy + 0.16, cz, 0, 0, 0, 0.05);
  } else if (id === 'kr-jeju-seongsan') {
    // 성산일출봉 분화구 초지 + 경사진 다면 현무암 응회구 해안 절벽 + 탐방로 데크
    const craterY = groundAt(0, 0, 72.0);
    const bowl = new THREE.CylinderGeometry(84, 38, 6.5, 22);
    bowl.translate(0, Math.max(82, craterY) - 1.2, 0);
    addPartUV(B, 'turf', bowl, 0.04);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2;
      const rx = Math.cos(a) * (150 + (k % 3) * 16);
      const rz = Math.sin(a) * (150 + ((k + 1) % 3) * 16);
      const gy = groundAt(rx, rz, 10.0);
      if (gy > 4.0) {
        const crag = new THREE.CylinderGeometry(5, 16, 26 + (k % 4) * 6, 6);
        crag.rotateZ(((k % 3) - 1) * 0.14);
        crag.rotateY(a);
        crag.translate(rx, gy + 4, rz);
        addPartUV(B, 'cliff', crag, 0.06);
      }
    }
    for (let s = 0; s < 14; s++) {
      const px = -145 - s * 10, pz = -62 - s * 4;
      const gy = groundAt(px, pz, 20.0);
      addBoxUV(B, 'wood', 11.5, 0.9, 4.2, px, gy + 0.8, pz, 0.36, 0, 0.18, 0.1);
    }
  } else if (id === 'kr-andong-hahoe') {
    // 부용대 강 건너 자연스러운 다면 석회암 단애
    for (let k = 0; k < 15; k++) {
      const bx = -230 + k * 24, bz = -362 - Math.sin(k * 0.42) * 24;
      const gy = groundAt(bx, bz, 8.0);
      const spire = new THREE.CylinderGeometry(8, 17, 30 + (k % 5) * 6, 6);
      spire.rotateY(k * 0.5);
      spire.translate(bx, gy + 10, bz);
      addPartUV(B, 'cliff', spire, 0.06);
    }
  } else if (id === 'kr-gangneung-gyeongpo') {
    // 경포대 누각 서쪽 내륙에서 완만하게 뻗어 나온 곶 능선 (타원형 완만 구릉 + 석축 단)
    const prom = new THREE.SphereGeometry(1, 32, 18);
    prom.scale(155, 3.1, 115);
    prom.translate(-485, -2.55, 305);
    addPartUV(B, 'turf', prom, 0.03);
    const kg = groundAt(-420, 280, 0.5);
    addBoxUV(B, 'cliff', 28, 1.4, 22, -420, Math.max(0.55, kg) + 0.15, 280, 0, 0, 0, 0.08);
    for (let z = -340; z <= 560; z += 75) {
      const ly = groundAt(340, z, 0.5);
      if (ly > -0.2) addBoxUV(B, 'turf', 155, 0.38, 72, 340, ly + 0.22, z, 0, 0, 0, 0.04);
    }
  } else if (id === 'kr-incheon-songdo') {
    // 센트럴파크 수로 북안(z = -10..115)·남안(z = 190..280) 모두 푸른 공원 잔디로 조성
    for (let x = -430; x <= 140; x += 66) {
      for (const zp of [15, 76, 128, 225]) {
        const ly = groundAt(x, zp, 0.5);
        if (ly > -0.5) addBoxUV(B, 'turf', 64, 0.44, 58, x, ly + 0.42, zp, 0, 0, 0, 0.04);
      }
    }
    addBoxUV(B, 'cliff', 58, 1.2, 58, -72, groundAt(-72, 178, 0.8) + 0.45, 178, 0, 0, 0, 0.08);
  } else if (id === 'kr-gwangju-acc') {
    const gy = groundAt(-40, 0, 14.0);
    addBoxUV(B, 'turf', 115, 0.45, 76, -32, gy + 0.25, -4, 0, 0, 0, 0.04);
    addBoxUV(B, 'cliff', 52, 0.32, 46, -105, gy + 0.20, 15, 0, 0, 0, 0.07);
  } else if (id === 'kr-daejeon-expo') {
    for (let x = -340; x <= 280; x += 80) {
      const ly = groundAt(x, 110, 4.0);
      if (ly > 2.2) addBoxUV(B, 'turf', 74, 0.35, 48, x, ly + 0.22, 110, 0, 0, 0, 0.04);
    }
  } else if (id === 'kr-andong-wolyeong') {
    // 월영교 양쪽 강안까지 완전히 이어지는 목책교 보수 (월영정 -59, 98 기준 양방향)
    const dir = new THREE.Vector2(350.6, 154.5).normalize();
    const ang = Math.atan2(dir.y, dir.x);
    let dMaxNeg = 195;
    let dMaxPos = 245;
    for (let d = 120; d <= 310; d += 12) {
      if (groundAt(-59 - dir.x * d, 98 - dir.y * d, -10) > 3.0) { dMaxNeg = d + 12; break; }
    }
    for (let d = 120; d <= 310; d += 12) {
      if (groundAt(-59 + dir.x * d, 98 + dir.y * d, -10) > 3.0) { dMaxPos = d + 12; break; }
    }
    const deckY = 10.6;
    const totalSpan = dMaxNeg + dMaxPos;
    const midX = -59 + dir.x * ((dMaxPos - dMaxNeg) * 0.5);
    const midZ = 98 + dir.y * ((dMaxPos - dMaxNeg) * 0.5);
    addBoxUV(B, 'cedar', totalSpan, 1.1, 6.2, midX, deckY, midZ, -ang, 0, 0, 0.08);
    const nx = -dir.y, nz = dir.x;
    for (const s of [-2.85, 2.85]) {
      addBoxUV(B, 'cedar', totalSpan, 1.05, 0.38, midX + nx * s, deckY + 0.9, midZ + nz * s, -ang, 0, 0, 0.12);
    }
    for (let d = -dMaxNeg + 16; d < dMaxPos - 12; d += 22) {
      const px = -59 + dir.x * d, pz = 98 + dir.y * d;
      addBoxUV(B, 'cedar', 1.2, 11.5, 5.2, px, deckY - 5.8, pz, -ang, 0, 0, 0.12);
      addBoxUV(B, 'lamp', 0.45, 0.7, 0.45, px + nx * 2.85, deckY + 1.85, pz + nz * 2.85, 0, 0, 0, 0.2);
    }
  }

  flushBucketsUV(root, B, {
    turf: turfMat,
    earth: earthMat,
    cedar: cedarMat,
    cliff: cliffMat,
    lamp: lampGlowMat,
    wood: deckWoodMat
  }, `KrAccent_${id}`);

  // 5) 지역별 고밀도 수림 (송림·동백·대숲·단풍·마을 고목)
  const TREE_GROVES = {
    'kr-busan-haeundae': [
      { cx: 210, cz: 430, rx: 210, rz: 210, avoidR: 38, n: 290 },
      { cx: 640, cz: -320, rx: 240, rz: 190, avoidR: 30, n: 160 }
    ],
    'kr-busan-nampodong': [{ cx: 140, cz: -310, rx: 280, rz: 210, avoidR: 48, n: 180 }],
    'kr-incheon-songdo': [
      { cx: -150, cz: 70, rx: 360, rz: 145, avoidR: 28, n: 260 },
      { cx: -150, cz: 220, rx: 340, rz: 70, avoidR: 28, n: 140 }
    ],
    'kr-suwon-hwaseong': [
      { cx: -140, cz: -30, rx: 210, rz: 220, avoidR: 44, n: 240 },
      { cx: 190, cz: -210, rx: 160, rz: 160, avoidR: 25, n: 140 }
    ],
    'kr-gyeongju-bulguksa': [{ cx: 0, cz: 0, rx: 380, rz: 380, avoidR: 58, n: 340 }],
    'kr-andong-hahoe': [
      { cx: -120, cz: -250, rx: 260, rz: 55, avoidR: 0, n: 165 },
      { cx: -70, cz: -375, rx: 180, rz: 45, avoidR: 0, n: 90 },
      { cx: -10, cz: -20, rx: 220, rz: 190, avoidR: 22, n: 95 }
    ],
    'kr-hapcheon-haeinsa': [{ cx: 0, cz: 0, rx: 360, rz: 360, avoidR: 64, n: 290 }],
    'kr-buyeo-gungnamji': [{ cx: 185, cz: 160, rx: 280, rz: 280, avoidR: 42, n: 190 }],
    'kr-jeju-seongsan': [{ cx: -410, cz: -10, rx: 140, rz: 240, avoidR: 15, n: 130 }],
    'kr-jeonju-hanok': [
      { cx: -90, cz: -10, rx: 210, rz: 180, avoidR: 24, n: 130 },
      { cx: 190, cz: 80, rx: 160, rz: 240, avoidR: 15, n: 180 }
    ],
    'kr-daejeon-expo': [{ cx: -20, cz: 110, rx: 360, rz: 52, avoidR: 24, n: 145 }],
    'kr-gangneung-gyeongpo': [
      { cx: 340, cz: 80, rx: 115, rz: 520, avoidR: 0, n: 360 },
      { cx: -490, cz: 340, rx: 120, rz: 95, avoidR: 16, n: 95 }
    ],
    'kr-gwangju-acc': [{ cx: -35, cz: 0, rx: 180, rz: 145, avoidR: 28, n: 185 }],
    'kr-ulsan-taehwagang': [{ cx: -180, cz: -155, rx: 290, rz: 76, avoidR: 12, n: 560, bamboo: true }],
    'kr-sejong-lake': [
      { cx: -418, cz: -637, rx: 320, rz: 290, avoidR: 36, n: 220 },
      { cx: 680, cz: 160, rx: 340, rz: 120, avoidR: 20, n: 190 },
      { cx: 780, cz: 780, rx: 320, rz: 110, avoidR: 20, n: 150 }
    ],
    'kr-pohang-yeongildae': [{ cx: 520, cz: -460, rx: 290, rz: 250, avoidR: 40, n: 320 }],
    'kr-yeosu-expo': [{ cx: 80, cz: -590, rx: 240, rz: 210, avoidR: 38, n: 210 }],
    'kr-chuncheon-lake': [
      { cx: -50, cz: -900, rx: 680, rz: 190, avoidR: 20, n: 420 },
      { cx: -210, cz: 190, rx: 280, rz: 160, avoidR: 20, n: 240 },
      { cx: -1180, cz: -180, rx: 360, rz: 320, avoidR: 20, n: 240 }
    ]
  };

  const grovList = TREE_GROVES[id] || [];
  let bambooMat = null;
  if (grovList.length > 0) {
    const trunkPts = [];
    const crownPts = [];
    const bambooPts = [];
    let seed = id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 17) >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (const g of grovList) {
      for (let k = 0; k < g.n; k++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd());
        const px = g.cx + Math.cos(a) * g.rx * r;
        const pz = g.cz + Math.sin(a) * g.rz * r;
        if (Math.hypot(px - g.cx, pz - g.cz) < g.avoidR || model.userData.noTree?.(px, pz)) continue;
        let gy = groundAt(px, pz, -99);
        if (id === 'kr-gangneung-gyeongpo' && Math.hypot((px + 485) / 140, (pz - 305) / 100) < 0.92) {
          const promY = -2.55 + 3.1 * Math.sqrt(Math.max(0, 1 - ((px + 485) / 155) ** 2 - ((pz - 305) / 115) ** 2));
          if (Math.hypot(px + 420, pz - 280) > 22) gy = Math.max(gy, promY);
        }
        if (gy < waterYHint + (id === 'kr-gangneung-gyeongpo' ? 0.22 : 0.35)) continue;
        const sc = (id === 'kr-chuncheon-lake' || id === 'kr-gangneung-gyeongpo' || id === 'kr-sejong-lake' ? 1.28 : 0.72) + rnd() * 0.85;
        if (g.bamboo) {
          bambooPts.push([px, gy, pz, 0.8 + rnd() * 0.7, rnd()]);
        } else {
          trunkPts.push([px, gy, pz, sc, rnd() * Math.PI * 2]);
          crownPts.push([px, gy + 5.2 * sc, pz, sc, rnd()]);
        }
      }
    }
    bambooMat = new THREE.MeshStandardMaterial({ name: 'KrSimniBamboo', color: 0xffffff, roughness: 0.84 });
    if (trunkPts.length > 0) {
      const { urbanZelkova } = getBotanicalTreeTemplates();
      const { heroMat } = getBotanicalMaterials();
      const depthMat = getBotanicalDepthMaterial();
      const cI = new THREE.InstancedMesh(urbanZelkova, heroMat, trunkPts.length);
      cI.name = `KrTreeCrowns_${id}`;
      cI.userData.sharedTreeAsset = true;
      cI.castShadow = !LITE;
      cI.receiveShadow = true;
      if (depthMat && cI.castShadow) cI.customDepthMaterial = depthMat;
      const d = new THREE.Object3D();
      const col = new THREE.Color();
      for (let i = 0; i < trunkPts.length; i++) {
        const [px, py, pz, sc, yaw] = trunkPts[i];
        const [, , , , tv] = crownPts[i];
        d.position.set(px, py - 0.12, pz);
        d.rotation.set((tv - 0.5) * 0.05, yaw, (tv - 0.5) * 0.04);
        d.scale.setScalar(sc * 0.96);
        d.updateMatrix();
        cI.setMatrixAt(i, d.matrix);
        col.setRGB(0.86 + tv * 0.18, 0.90 + (1 - tv) * 0.16, 0.82 + tv * 0.12);
        cI.setColorAt(i, col);
      }
      cI.instanceMatrix.needsUpdate = true;
      if (cI.instanceColor) cI.instanceColor.needsUpdate = true;
      root.add(cI);
    }
    if (bambooPts.length > 0) {
      const stalk = new THREE.CylinderGeometry(0.16, 0.22, 11.5, 5); stalk.translate(0, 5.75, 0);
      const plume = new THREE.ConeGeometry(1.8, 4.8, 6); plume.translate(0, 10.5, 0);
      const bGeo = mergeGeometries([stalk, plume]); bGeo.computeVertexNormals();
      const bI = new THREE.InstancedMesh(bGeo, bambooMat, bambooPts.length);
      bI.name = 'UlsanSimniBamboo';
      const d = new THREE.Object3D();
      const col = new THREE.Color();
      for (let i = 0; i < bambooPts.length; i++) {
        const [px, py, pz, sc, tv] = bambooPts[i];
        d.position.set(px, py - 0.2, pz); d.rotation.set((tv - 0.5) * 0.08, tv * 6.28, (tv - 0.5) * 0.08);
        d.scale.setScalar(sc); d.updateMatrix();
        bI.setMatrixAt(i, d.matrix);
        col.setRGB(0.24 + tv * 0.12, 0.42 + tv * 0.10, 0.16 + tv * 0.06);
        bI.setColorAt(i, col);
      }
      bI.instanceMatrix.needsUpdate = true;
      if (bI.instanceColor) bI.instanceColor.needsUpdate = true;
      root.add(bI);
    }
  }

  function setNight(b) {
    const fade = THREE.MathUtils.smoothstep(b, 0.32, 0.90) * 0.78;
    if (bambooMat) bambooMat.color.setHex(0xffffff).lerp(new THREE.Color(0x243127), fade);
    turfMat.color.setHex(0x365a2d).lerp(new THREE.Color(0x142216), fade);
    lampGlowMat.emissiveIntensity = 1.15 * THREE.MathUtils.smoothstep(b, 0.25, 0.85);
  }
  setNight(0);
  return { root, setNight };
}
