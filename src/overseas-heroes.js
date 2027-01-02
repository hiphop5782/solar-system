// 해외 랜드마크 실사 건축 고증 모델 오버레이 (GLB 파일은 건드리지 않고, 사본에서 저폴리 구 메쉬만 숨긴 뒤 정밀 재건축)
// 대상: paris-eiffel (에펠탑·샹드마르스), london-bigben (빅벤·웨스트민스터궁),
//      rome-colosseum (콜로세움 4층 아케이드·파괴 단면·지하 히포게움),
//      sydney-opera (구면 립 조개껍질 지붕·글레이즈 타일·화강암 콘코스),
//      agra-tajmahal (타지마할 마크라나 백대리석·이완·양파 돔·4대 미나렛·사암 모스크/자왑·수로),
//      rio-christ (코르코바두 전망대·8m 기단·30m 아르데코 구세주 예수상).
import { TV_BROWSER } from './tv-remote.js?v=377';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { envCube, setEnvNight } from './landmark-models.js?v=377';
import { attachLocalReflection } from './local-reflection.js?v=377';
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

function addPart(buckets, key, geo) {
  if (!geo) return;
  let arr = buckets[key];
  if (!arr) buckets[key] = arr = [];
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  arr.push(g);
}

function flushBuckets(root, buckets, matMap, prefix) {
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

function ensureTriplanarUV(g, scale = 0.08) {
  if (g.attributes.uv) return;
  const pos = g.attributes.position;
  if (!pos) return;
  if (!g.attributes.normal) g.computeVertexNormals();
  const nrm = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i)), nz = Math.abs(nrm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv[i * 2] = x * scale;
      uv[i * 2 + 1] = z * scale;
    } else if (nx >= nz) {
      uv[i * 2] = z * scale;
      uv[i * 2 + 1] = y * scale;
    } else {
      uv[i * 2] = x * scale;
      uv[i * 2 + 1] = y * scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function addPartUV(buckets, key, geo, uvScale = 0.08) {
  if (!geo) return;
  let arr = buckets[key];
  if (!arr) buckets[key] = arr = [];
  const g = geo.index ? geo.toNonIndexed() : geo;
  ensureTriplanarUV(g, uvScale);
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') g.deleteAttribute(attr);
  }
  arr.push(g);
}

function addBoxUV(buckets, key, w, h, d, x, y, z, rotY = 0, rotX = 0, rotZ = 0, uvScale = 0.08) {
  const g = new THREE.BoxGeometry(w, h, d);
  //Scale UVs per face BEFORE rotation so masonry courses remain level along local walls
  const uv = g.attributes.uv;
  const nrm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, uv.getX(i) * w * uvScale, uv.getY(i) * d * uvScale);
    } else if (nx > 0.5) {
      uv.setXY(i, uv.getX(i) * d * uvScale, uv.getY(i) * h * uvScale);
    } else {
      uv.setXY(i, uv.getX(i) * w * uvScale, uv.getY(i) * h * uvScale);
    }
  }
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  addPartUV(buckets, key, g, uvScale);
}

function flushBucketsUV(root, buckets, matMap, prefix, preserveNormals = false) {
  for (const [key, list] of Object.entries(buckets)) {
    if (!list.length || !matMap[key]) continue;
    const geo = mergeGeometries(list);
    if (!preserveNormals) geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, matMap[key]);
    m.name = `${prefix}_${key}`;
    m.castShadow = !LITE;
    m.receiveShadow = true;
    root.add(m);
  }
}

const _texCache = {};
function cachedCanvasTex(key, size, painter, repeatX = 1, repeatY = 1) {
  if (_texCache[key]) return _texCache[key];
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  painter(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  _texCache[key] = t;
  return t;
}

function makeTravertineTex() {
  return cachedCanvasTex('travertine', 512, (ctx, S) => {
    ctx.fillStyle = '#d7c3a1';
    ctx.fillRect(0, 0, S, S);
    const rows = 8;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 4;
      const cw = S / cols;
      const stagger = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * cw + stagger;
        const by = r * rh;
        const h = Math.sin(r * 19.3 + c * 7.7) * 43758.545;
        const f = h - Math.floor(h);
        const shade = Math.round(202 + (f - 0.5) * 28);
        ctx.fillStyle = `rgb(${shade + 14}, ${shade - 4}, ${shade - 32})`;
        ctx.fillRect(bx + 1.5, by + 1.5, cw - 3, rh - 3);
        // Sedimentary pitting streaks typical of Roman travertine
        ctx.fillStyle = 'rgba(92, 72, 48, 0.16)';
        for (let p = 0; p < 10; p++) {
          const px = bx + ((f * 97 + p * 31) % 1) * (cw - 14) + 5;
          const py = by + ((f * 53 + p * 17) % 1) * (rh - 8) + 3;
          ctx.fillRect(px, py, 5 + (p % 6), 1.5);
        }
      }
      ctx.fillStyle = 'rgba(72, 56, 38, 0.42)';
      ctx.fillRect(0, r * rh, S, 2);
    }
  });
}

function makeRomanPiazzaTex() {
  return cachedCanvasTex('sampietrini', 512, (ctx, S) => {
    ctx.fillStyle = '#262320';
    ctx.fillRect(0, 0, S, S);
    const rows = 14;
    const cols = 14;
    const rh = S / rows;
    const cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const h = Math.sin(r * 31.1 + c * 17.3) * 43758.5;
        const f = h - Math.floor(h);
        const g = Math.round(54 + f * 32);
        ctx.fillStyle = `rgb(${g + 5}, ${g + 2}, ${g - 2})`;
        ctx.fillRect(c * cw + off + 3, r * rh + 3, cw - 6, rh - 6);
      }
    }
  });
}

function makeOperaTileTex() {
  return cachedCanvasTex('operaTile', 512, (ctx, S) => {
    // Glazed cream & subtle warm-off-white Swiss chevron ceramic tiles
    ctx.fillStyle = '#f2ede2';
    ctx.fillRect(0, 0, S, S);
    const ribs = 16;
    const rw = S / ribs;
    for (let i = 0; i < ribs; i++) {
      const x0 = i * rw;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(218, 208, 192, 0.45)' : 'rgba(252, 249, 243, 0.55)';
      ctx.fillRect(x0 + 1, 0, rw - 2, S);
      // Chevron V joints every tile course
      ctx.strokeStyle = 'rgba(130, 120, 108, 0.24)';
      ctx.lineWidth = 1.4;
      for (let y = 0; y < S; y += 16) {
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + rw * 0.5, y + 8);
        ctx.lineTo(x0 + rw, y);
        ctx.stroke();
      }
      // Deeper structural precast rib seam
      ctx.fillStyle = 'rgba(116, 108, 96, 0.34)';
      ctx.fillRect(x0, 0, 1.5, S);
    }
  });
}

function makeOperaGraniteTex() {
  return cachedCanvasTex('operaGranite', 512, (ctx, S) => {
    ctx.fillStyle = '#977d72';
    ctx.fillRect(0, 0, S, S);
    const n = 12;
    const step = S / n;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const h = Math.sin(r * 23.7 + c * 41.3) * 43758.5;
        const f = h - Math.floor(h);
        const rr = Math.round(146 + (f - 0.5) * 18);
        const gg = Math.round(121 + (f - 0.5) * 16);
        const bb = Math.round(112 + (f - 0.5) * 14);
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(c * step + 1.2, r * step + 1.2, step - 2.4, step - 2.4);
      }
    }
  });
}

function makeOperaGlassTex() {
  return cachedCanvasTex('operaGlass', 512, (ctx, S) => {
    const grd = ctx.createLinearGradient(0, 0, 0, S);
    grd.addColorStop(0, '#364d5e');
    grd.addColorStop(0.55, '#4b687c');
    grd.addColorStop(1, '#688292');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, S, S);
    // Anodized bronze vertical mullions + horizontal transom ribs (crisp against glass sky reflection)
    ctx.fillStyle = '#7e654b';
    const cols = 14;
    for (let i = 0; i <= cols; i++) {
      ctx.fillRect((i / cols) * S - 2.5, 0, 5, S);
    }
    const rows = 9;
    for (let j = 0; j <= rows; j++) {
      ctx.fillRect(0, (j / rows) * S - 1.5, S, 3);
    }
  });
}

function makeOperaGlassEmissiveTex() {
  return cachedCanvasTex('operaGlassEm', 512, (ctx, S) => {
    ctx.fillStyle = '#181108';
    ctx.fillRect(0, 0, S, S);
    // Bright warm foyer chandelier illumination visible behind clear bronze curtain bays
    const grd = ctx.createRadialGradient(S * 0.5, S * 0.68, S * 0.06, S * 0.5, S * 0.55, S * 0.62);
    grd.addColorStop(0, '#fff2cf');
    grd.addColorStop(0.55, '#f2ba6b');
    grd.addColorStop(1, '#7a4b1e');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, S, S);
    // Bronze mullions cast crisp dark structural bars across glowing glass
    ctx.fillStyle = '#0c0805';
    const cols = 14;
    for (let i = 0; i <= cols; i++) ctx.fillRect((i / cols) * S - 2.5, 0, 5, S);
    const rows = 9;
    for (let j = 0; j <= rows; j++) ctx.fillRect(0, (j / rows) * S - 1.5, S, 3);
  });
}

function addStrut(buckets, key, a, b, rad = 0.45, segs = 5) {
  const v0 = new THREE.Vector3(...a);
  const v1 = new THREE.Vector3(...b);
  const len = v0.distanceTo(v1);
  if (len < 0.05) return;
  const g = new THREE.CylinderGeometry(rad * 0.9, rad, len, segs, 1, false);
  const mid = v0.clone().add(v1).multiplyScalar(0.5);
  const dir = v1.clone().sub(v0).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const mat = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(mat);
  addPart(buckets, key, g);
}

function addBox(buckets, key, w, h, d, x, y, z, rotY = 0, rotX = 0, rotZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  addPart(buckets, key, g);
}

// =========================================================================
// 1. 에펠탑 정밀 고증 (330m 철골 트러스·4각 아치·3층 전망대·금빛 야간 조명·스파클 비콘)
// =========================================================================
export function buildParisEiffelHero(model, hideNodes) {
  hideNodes(model, /^(Plaza|Pier|LegLow|Deck1|LegMid|Deck2|UpperShaft|Deck3|Spire|Beacon)/);
  const groundAt = makeRayGroundFinder(model);
  const gz = groundAt(0, 0, 2.0);
  const root = new THREE.Group();
  root.name = 'ParisEiffelHero';
  root.position.set(0, gz - 0.5, 0);
  root.rotation.y = Math.PI / 4; // 샹드마르스 - 트로카데로 대각 축 정렬

  const B = {};
  const H = 330.0;
  // 높이 t(0~1)에서 다리 중심 반폭 (실제 에펠탑 기수 62.5m 반폭 → 포물선 수렴)
  const spanAt = (y) => {
    if (y <= 57.6) return 44.0 - (44.0 - 27.5) * (y / 57.6);
    if (y <= 115.7) return 27.5 - (27.5 - 15.2) * ((y - 57.6) / 58.1);
    if (y <= 276.1) return 15.2 * Math.pow(1 - (y - 115.7) / 178.0, 0.88);
    return 3.2 * Math.max(0.15, 1 - (y - 276.1) / 55.0);
  };
  const legWAt = (y) => (y < 57.6 ? 12.2 - 3.6 * (y / 57.6) : y < 115.7 ? 8.6 - 3.2 * ((y - 57.6) / 58.1) : 5.4 - 2.6 * ((y - 115.7) / 160.4));

  // 광장 대리석 기단 & 사각 화단
  addBox(B, 'stone', 142, 1.4, 142, 0, 0.6, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 44;
      const pz = sz * 44;
      addBox(B, 'stone', 19.5, 6.2, 19.5, px, 3.1, pz);
      addBox(B, 'stone', 17.5, 1.2, 17.5, px, 6.7, pz);
    }
  }

  // 4개 경사 철골 트러스 기둥 (0m -> 276.1m)
  const legSeam = [0, 14, 28, 43, 57.6, 76, 96, 115.7, 145, 176, 208, 242, 276.1];
  for (let i = 0; i < legSeam.length - 1; i++) {
    const y0 = legSeam[i];
    const y1 = legSeam[i + 1];
    const s0 = spanAt(y0);
    const s1 = spanAt(y1);
    const w0 = legWAt(y0) * 0.45;
    const w1 = legWAt(y1) * 0.45;
    const rad = y0 < 60 ? 1.05 : y0 < 120 ? 0.85 : 0.62;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const c0 = [sx * s0, y0, sz * s0];
        const c1 = [sx * s1, y1, sz * s1];
        for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          addStrut(B, 'iron',
            [c0[0] + ox * w0, c0[1], c0[2] + oz * w0],
            [c1[0] + ox * w1, c1[1], c1[2] + oz * w1],
            rad, 5
          );
        }
        // X 브레이싱 가로대
        addStrut(B, 'iron', [c0[0] - w0, y0, c0[2] - w0], [c1[0] + w1, y1, c1[2] - w1], rad * 0.55, 4);
        addStrut(B, 'iron', [c0[0] + w0, y0, c0[2] + w0], [c1[0] - w1, y1, c1[2] + w1], rad * 0.55, 4);
        addStrut(B, 'iron', [c0[0] - w0, y0, c0[2] - w0], [c0[0] + w0, y0, c0[2] + w0], rad * 0.6, 4);
      }
    }
  }

  // 1층 아치 스커트 (4면 반원 장식 아치)
  const ARCH_SEGS = 14;
  for (let side = 0; side < 4; side++) {
    const isX = side < 2;
    const sign = side % 2 === 0 ? 1 : -1;
    for (let k = 0; k < ARCH_SEGS; k++) {
      const a0 = (k / ARCH_SEGS) * Math.PI;
      const a1 = ((k + 1) / ARCH_SEGS) * Math.PI;
      const span = 29.0;
      const rH = 38.0;
      const t0 = -Math.cos(a0) * span;
      const y0 = 16.0 + Math.sin(a0) * rH;
      const t1 = -Math.cos(a1) * span;
      const y1 = 16.0 + Math.sin(a1) * rH;
      const p0 = isX ? [sign * spanAt(y0), y0, t0] : [t0, y0, sign * spanAt(y0)];
      const p1 = isX ? [sign * spanAt(y1), y1, t1] : [t1, y1, sign * spanAt(y1)];
      addStrut(B, 'iron', p0, p1, 0.95, 5);
    }
  }

  // 1층(57.6m)·2층(115.7m)·3층(276.1m) 전망대 데크 & 금빛 프리즈 띠
  addBox(B, 'iron', 68, 5.4, 68, 0, 58.0, 0);
  addBox(B, 'goldTrim', 70, 1.3, 70, 0, 55.2, 0);
  addBox(B, 'glass', 58, 3.6, 58, 0, 62.0, 0);

  addBox(B, 'iron', 42, 4.6, 42, 0, 116.0, 0);
  addBox(B, 'goldTrim', 44, 1.1, 44, 0, 113.5, 0);
  addBox(B, 'glass', 35, 3.2, 35, 0, 119.5, 0);

  addBox(B, 'iron', 18.5, 5.5, 18.5, 0, 276.5, 0);
  addBox(B, 'glass', 15.8, 4.2, 15.8, 0, 281.0, 0);
  addBox(B, 'iron', 11.0, 5.0, 11.0, 0, 286.0, 0);

  // 최상부 첨탑 & 방송 안테나 (288.5m -> 330m)
  addStrut(B, 'iron', [0, 288, 0], [0, 314, 0], 1.3, 8);
  addStrut(B, 'steel', [0, 314, 0], [0, H, 0], 0.42, 6);

  const ironMat = new THREE.MeshStandardMaterial({ name: 'EiffelBronzeIron', color: 0x5c4636, roughness: 0.56, metalness: 0.62, emissive: 0xd97706, emissiveIntensity: 0 });
  const goldTrimMat = new THREE.MeshStandardMaterial({ name: 'EiffelGlow', color: 0x8b6b43, roughness: 0.42, metalness: 0.72, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const stoneMat = new THREE.MeshStandardMaterial({ name: 'ParisLimestone', color: 0xd6cfc0, roughness: 0.88, metalness: 0.04 });
  const glassMat = new THREE.MeshStandardMaterial({ name: 'EiffelObsGlass', color: 0x2c4a63, roughness: 0.16, metalness: 0.65, emissive: 0xfef08a, emissiveIntensity: 0 });
  const steelMat = new THREE.MeshStandardMaterial({ name: 'EiffelSpireSteel', color: 0xcbd5e1, roughness: 0.35, metalness: 0.85, emissive: 0xfef08a, emissiveIntensity: 0 });
  flushBuckets(root, B, { iron: ironMat, goldTrim: goldTrimMat, stone: stoneMat, glass: glassMat, steel: steelMat }, 'Eiffel');

  // 정상부 회전 쌍둥이 황금빛 서치라이트 콘
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const coneA = new THREE.ConeGeometry(18, 220, 16, 1, true);
  coneA.translate(0, -110, 0);
  coneA.rotateZ(Math.PI / 2);
  const coneB = new THREE.ConeGeometry(18, 220, 16, 1, true);
  coneB.translate(0, -110, 0);
  coneB.rotateZ(-Math.PI / 2);
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, 287.5, 0);
  beaconGroup.add(new THREE.Mesh(coneA, beamMat), new THREE.Mesh(coneB, beamMat));
  root.add(beaconGroup);

  let night = 0;
  function setNight(b) {
    night = THREE.MathUtils.clamp(b, 0, 1);
    const lit = THREE.MathUtils.smoothstep(night, 0.25, 0.88);
    ironMat.emissiveIntensity = 0.28 * lit;
    goldTrimMat.emissiveIntensity = 0.72 * lit;
    glassMat.emissiveIntensity = 0.65 * lit;
    steelMat.emissiveIntensity = 0.85 * lit;
    beamMat.opacity = 0.24 * lit;
    beaconGroup.visible = lit > 0.03;
  }
  function tick(dt, t) {
    beaconGroup.rotation.y += dt * 0.65;
    if (night > 0.4) {
      const sparkle = 0.85 + 0.35 * Math.sin(t * 9.0) * Math.cos(t * 5.3);
      goldTrimMat.emissiveIntensity = 0.72 * night * sparkle;
    }
  }
  setNight(0);
  return { root, setNight, tick };
}

// =========================================================================
// 2. 런던 빅벤(엘리자베스 타워 96m) + 웨스트민스터 궁전 고딕 리버사이드 정밀 고증
// =========================================================================
export function buildLondonBigBenHero(model, hideNodes) {
  hideNodes(model, /^(BigBenShaft|Belfry|Clock|BigBenRoof)/);
  const groundAt = makeRayGroundFinder(model);
  const gz = groundAt(0, 0, 2.0);
  const root = new THREE.Group();
  root.name = 'LondonWestminsterHero';
  root.position.set(0, gz - 0.6, 0);

  const B = {};
  // 엘리자베스 타워 (Bath stone 12m 정방형 사프트 → 55m 시계부 → 첨탑 96m)
  addBox(B, 'stone', 13.8, 8.0, 13.8, 0, 4.0, 0);
  addBox(B, 'stone', 12.2, 49.0, 12.2, 0, 32.5, 0);
  // 4모서리 수직 고딕 필라스터 리브 & 중간 코니스
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(B, 'trim', 1.6, 58.0, 1.6, sx * 5.8, 29.0, sz * 5.8);
    }
  }
  for (const ry of [18, 32, 46, 56.5]) addBox(B, 'trim', 13.0, 0.9, 13.0, 0, ry, 0);

  // 시계부 큐브 (57m..70.5m) & 4면 7.0m 발광 시계 문자판
  addBox(B, 'stone', 14.0, 13.5, 14.0, 0, 63.8, 0);
  addBox(B, 'gold', 14.4, 0.9, 14.4, 0, 57.2, 0);
  addBox(B, 'gold', 14.6, 1.0, 14.6, 0, 70.6, 0);
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const fx = Math.sin(a) * 7.08;
    const fz = Math.cos(a) * 7.08;
    const dialG = new THREE.CylinderGeometry(3.45, 3.45, 0.25, 24);
    dialG.rotateX(Math.PI / 2);
    dialG.rotateY(a);
    dialG.translate(fx, 63.8, fz);
    addPart(B, 'clock', dialG);
    const frameG = new THREE.CylinderGeometry(3.85, 3.85, 0.16, 24);
    frameG.rotateX(Math.PI / 2);
    frameG.rotateY(a);
    frameG.translate(fx * 0.99, 63.8, fz * 0.99);
    addPart(B, 'gold', frameG);
  }

  // 벨프리 종루 아케이드 + 2단 뾰족 고딕 지붕 + 에이르턴 라이트(상단 램프)
  addBox(B, 'trim', 11.4, 9.5, 11.4, 0, 75.5, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(B, 'trim', 1.4, 11.0, 1.4, sx * 5.4, 76.2, sz * 5.4);
      const pin = new THREE.ConeGeometry(0.65, 4.5, 4);
      pin.rotateY(Math.PI / 4);
      pin.translate(sx * 5.4, 83.8, sz * 5.4);
      addPart(B, 'gold', pin);
    }
  }
  const lowerRoof = new THREE.ConeGeometry(8.5, 8.2, 4);
  lowerRoof.rotateY(Math.PI / 4);
  lowerRoof.translate(0, 84.0, 0);
  addPart(B, 'slate', lowerRoof);
  addBox(B, 'gold', 3.4, 3.2, 3.4, 0, 88.2, 0);
  const spire = new THREE.ConeGeometry(2.8, 9.5, 4);
  spire.rotateY(Math.PI / 4);
  spire.translate(0, 93.8, 0);
  addPart(B, 'slate', spire);
  const lantern = new THREE.SphereGeometry(0.95, 12, 10);
  lantern.translate(0, 88.5, 0);
  addPart(B, 'clock', lantern);

  // 인접 웨스트민스터 궁전 고딕 파사드 (서-남서쪽 템스 강변)
  addBox(B, 'stone', 24, 18, 96, -24, 9, 44);
  addBox(B, 'slate', 22, 4.5, 94, -24, 20.2, 44);
  for (let zi = 0; zi <= 8; zi++) {
    const zPos = 2 + zi * 10.8;
    addBox(B, 'trim', 1.8, 22, 1.8, -11.5, 11, zPos);
    const p = new THREE.ConeGeometry(0.75, 4.2, 4);
    p.rotateY(Math.PI / 4);
    p.translate(-11.5, 24.0, zPos);
    addPart(B, 'trim', p);
  }

  const stoneMat = new THREE.MeshStandardMaterial({ name: 'BigBenBathStone', color: 0xc9b58e, roughness: 0.86, metalness: 0.04, emissive: 0xd99b4e, emissiveIntensity: 0 });
  const trimMat = new THREE.MeshStandardMaterial({ name: 'BigBenTrim', color: 0xa68e65, roughness: 0.82, metalness: 0.08 });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'BigBenSlateRoof', color: 0x334155, roughness: 0.45, metalness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({ name: 'BigBenGold', color: 0xd4a948, roughness: 0.32, metalness: 0.78, emissive: 0xfbbf24, emissiveIntensity: 0 });
  const clockMat = new THREE.MeshStandardMaterial({ name: 'ClockFace', color: 0xfef9e7, roughness: 0.35, emissive: 0xfde68a, emissiveIntensity: 0.14 });
  flushBuckets(root, B, { stone: stoneMat, trim: trimMat, slate: slateMat, gold: goldMat, clock: clockMat }, 'BigBen');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    stoneMat.emissiveIntensity = 0.22 * lit;
    goldMat.emissiveIntensity = 0.48 * lit;
    clockMat.emissiveIntensity = 0.14 + 0.85 * lit;
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 3. 로마 콜로세움 정밀 고증 (189×156×48.5m 타원형 4층 쌍열주 오픈 아치·회랑·카베아·히포게움·개선문)
// =========================================================================
export function buildRomeColosseumHero(model, hideNodes) {
  hideNodes(model, /^(ArenaSand|Wall_|Arch_|Hypo_|ColosseumRings)/);
  const groundAt = makeRayGroundFinder(model);
  const gz = groundAt(0, 0, 2.0);
  const root = new THREE.Group();
  root.name = 'RomeColosseumHero';
  root.position.set(0, gz - 0.8, 0);
  root.rotation.y = (-24 * Math.PI) / 180;

  const B = {};
  const B_surr = {};
  const colSurr = new THREE.Group();
  colSurr.name = 'RomeColosseumSurround';
  colSurr.position.copy(root.position);
  colSurr.rotation.copy(root.rotation);
  model.add(colSurr);
  const RX = 94.5;
  const RZ = 78.0;
  const BAYS = 72;
  const TIER_H = 12.1;

  // 타원형 피아짜 델 콜로세오 산피에트리니 현무암 포장 — 지형 높이에 밀착 드레이프하여 떠보임/파묻힘 제거 (스플랫 전환 시에도 지면·개선문·소나무 유지)
  {
    const piazzaG = new THREE.RingGeometry(74, 134, 64, 8);
    piazzaG.rotateX(-Math.PI / 2);
    const posAttr = piazzaG.attributes.position;
    const uvAttr = piazzaG.attributes.uv;
    const cosY = Math.cos(root.rotation.y);
    const sinY = Math.sin(root.rotation.y);
    for (let i = 0; i < posAttr.count; i++) {
      let px = posAttr.getX(i);
      let pz = posAttr.getZ(i) * 0.84;
      px -= 18;
      pz -= 8;
      const wx = px * cosY + pz * sinY;
      const wz = -px * sinY + pz * cosY;
      const gy = groundAt(wx, wz, gz) - (gz - 0.8) + 0.18;
      posAttr.setXYZ(i, px, gy, pz);
      uvAttr.setXY(i, px * 0.08, pz * 0.08);
    }
    piazzaG.computeVertexNormals();
    addPartUV(B_surr, 'piazza', piazzaG, 1.0);
  }

  const plinthG = new THREE.CylinderGeometry(RX + 8.5, RX + 9.5, 1.4, 56);
  plinthG.scale(1.0, 1.0, (RZ + 8.5) / (RX + 8.5));
  plinthG.translate(0, 0.65, 0);
  addPartUV(B, 'travertine', plinthG, 0.06);

  // 아레나 목재/모래 바닥 (서측 발굴 단면 + 동측 복원 아레나 목조 데크)
  const sandG = new THREE.CylinderGeometry(42, 42, 1.0, 48, 1, false, -Math.PI * 0.15, Math.PI * 1.15);
  sandG.scale(1.0, 1.0, 0.62);
  sandG.translate(0, 1.9, 0);
  addPartUV(B, 'timber', sandG, 0.09);

  const floorSandG = new THREE.CylinderGeometry(43, 43, 0.7, 48);
  floorSandG.scale(1.0, 1.0, 0.62);
  floorSandG.translate(0, 0.38, 0);
  addPartUV(B, 'sand', floorSandG, 0.06);

  // 지하 히포게움 동심 석조·벽돌 통로 벽들
  for (const rScale of [0.32, 0.52, 0.72, 0.89]) {
    for (let k = 0; k < 20; k++) {
      const a0 = (k / 20) * Math.PI * 2;
      const a1 = ((k + 0.76) / 20) * Math.PI * 2;
      const mx = Math.cos((a0 + a1) * 0.5) * 40 * rScale;
      const mz = Math.sin((a0 + a1) * 0.5) * 25 * rScale;
      addBoxUV(B, 'hypo', 7.6 * rScale + 1.0, 3.8, 1.35, mx, 2.2, mz, -(a0 + a1) * 0.5, 0, 0, 0.14);
    }
  }

  // 포디움 링 (아레나 둘레 대리석/트라버틴 호안벽)
  for (let i = 0; i < BAYS; i++) {
    const a = (i / BAYS) * Math.PI * 2;
    const intactFactor = Math.sin(a);
    const tiers = intactFactor > -0.15 ? 4 : intactFactor > -0.45 ? 3 : 2;
    const xOut = Math.cos(a) * RX;
    const zOut = Math.sin(a) * RZ;
    const bayW = ((Math.PI * 2 * Math.hypot(RX * Math.sin(a), RZ * Math.cos(a))) / BAYS) * 0.96;
    const yaw = -Math.atan2(RX * Math.sin(a), RZ * Math.cos(a));
    const tx = Math.cos(a + Math.PI / 2);
    const tz = Math.sin(a + Math.PI / 2);
    const nx = Math.cos(a);
    const nz = Math.sin(a);

    // 아레나 포디움 석벽
    addBoxUV(B, 'travertine', bayW * 0.48, 5.2, 2.4, nx * 44.5, 3.4, nz * 27.6, yaw, 0, 0, 0.1);

    for (let t = 0; t < tiers; t++) {
      const y0 = 1.2 + t * TIER_H;
      const yc = y0 + TIER_H * 0.5;
      if (t === 3) {
        // 4층 아티카벽 (벽기둥 리세네 + 교대 사각 창 + 벨라리움 돛대 브라켓)
        addBoxUV(B, 'travertine', bayW, TIER_H - 1.4, 2.6, xOut, yc - 0.3, zOut, yaw, 0, 0, 0.08);
        addBoxUV(B, 'travertine', 1.35, TIER_H - 1.8, 3.4, xOut + tx * (bayW * 0.42), yc - 0.2, zOut + tz * (bayW * 0.42), yaw, 0, 0, 0.08);
        if (i % 2 === 0) {
          addBoxUV(B, 'darkVault', 2.4, 2.8, 0.9, xOut + nx * 1.15, yc - 0.6, zOut + nz * 1.15, yaw, 0, 0, 0.1);
        }
        addBoxUV(B, 'travertine', bayW + 0.6, 1.5, 4.4, xOut + nx * 0.6, y0 + TIER_H - 0.75, zOut + nz * 0.6, yaw, 0, 0, 0.08);
        for (const mOff of [-0.26, 0.26]) {
          addBoxUV(B, 'travertine', 0.65, 1.1, 1.1, xOut + tx * (bayW * mOff) + nx * 1.8, y0 + TIER_H - 2.3, zOut + tz * (bayW * mOff) + nz * 1.8, yaw, 0, 0, 0.12);
        }
      } else {
        // 1~3층 오픈 아케이드: 좌우 쌍둥이 트라버틴 교각 + 돌출 반원기둥
        const pierOff = bayW * 0.39;
        for (const s of [-1, 1]) {
          const px = xOut + tx * (pierOff * s);
          const pz = zOut + tz * (pierOff * s);
          addBoxUV(B, 'travertine', 1.75, TIER_H - 1.5, 3.8, px, yc - 0.4, pz, yaw, 0, 0, 0.08);
          addBoxUV(B, 'travertine', 0.95, TIER_H - 2.2, 1.0, px + nx * 1.9, yc - 0.4, pz + nz * 1.9, yaw, 0, 0, 0.1);
        }
        // 반원 아치 좌우 헌치 + 키스톤 인방 + 층간 엔태블러처 코니스 (아치 중심을 완전히 비워 내부 암부 깊이 노출!)
        addBoxUV(B, 'travertine', bayW + 0.4, 1.7, 4.8, xOut + nx * 0.35, y0 + TIER_H - 0.85, zOut + nz * 0.35, yaw, 0, 0, 0.08);
        addBoxUV(B, 'travertine', bayW * 0.82, 1.7, 3.6, xOut, y0 + TIER_H - 2.35, zOut, yaw, 0, 0, 0.08);
        for (const s of [-1, 1]) {
          addBoxUV(B, 'travertine', bayW * 0.28, 2.2, 3.5, xOut + tx * (bayW * 0.24 * s), y0 + TIER_H - 3.9, zOut + tz * (bayW * 0.24 * s), yaw, 0, s * 0.62, 0.08);
        }
        // 2중 후퇴 회랑 (8.5m 안쪽 어두운 통로 벽 + 야간 전 층 내부 아치 골드 업라이트)
        const rx2 = Math.cos(a) * (RX - 9.2);
        const rz2 = Math.sin(a) * (RZ - 9.2);
        addBoxUV(B, 'darkVault', bayW * 0.56, TIER_H - 3.6, 1.8, rx2, yc - 0.8, rz2, yaw, 0, 0, 0.1);
        addBoxUV(B, 'innerGlow', bayW * 0.48, 3.2, 1.6, Math.cos(a) * (RX - 6.8), y0 + 2.2, Math.sin(a) * (RZ - 6.8), yaw, 0, 0, 0.1);
        addBoxUV(B, 'innerGlow', bayW * 0.42, 4.4, 0.9, Math.cos(a) * (RX - 8.1), yc - 0.3, Math.sin(a) * (RZ - 8.1), yaw, 0, 0, 0.1);
      }
    }

    // 내부 방사형 볼트 벽체 + 계단식 관중석 카베아 (Cavea) 3단 테라스
    const cavW = bayW * 0.48;
    addBoxUV(B, 'brick', cavW, 13.5, 19.5, Math.cos(a) * (RX * 0.72), 8.2, Math.sin(a) * (RZ * 0.72), yaw, 0.36, 0, 0.09);
    const maxCav = tiers === 4 ? 3 : tiers === 3 ? 2 : 1;
    for (let c = 0; c < maxCav; c++) {
      const f = 0.56 + c * 0.13;
      addBoxUV(B, 'travertine', bayW * f, 2.2, 6.2, Math.cos(a) * (RX * f), 7.5 + c * 6.8, Math.sin(a) * (RZ * f), yaw, 0.32, 0, 0.09);
    }
  }

  // 콘스탄티누스 개선문 (남서쪽 피아짜 전면 — (175,108,255) 조망 좌측 전경에 3연 아치 입면이 뚜렷히 노출, 지형 높이 정밀 착지)
  {
    const wArchX = -116, wArchZ = 62;
    const cosInv = Math.cos(-root.rotation.y), sinInv = Math.sin(-root.rotation.y);
    const ax = wArchX * cosInv + wArchZ * sinInv;
    const az = -wArchX * sinInv + wArchZ * cosInv;
    const ay = groundAt(wArchX, wArchZ, gz) - (gz - 0.8) - 0.25;
    const ayaw = 0.62;
    const txA = Math.cos(ayaw), tzA = -Math.sin(ayaw);
    const nxA = Math.sin(ayaw), nzA = Math.cos(ayaw);
    for (const [ox, w, h] of [
      [-10.4, 3.8, 14.5],
      [-4.6, 3.2, 14.5],
      [4.6, 3.2, 14.5],
      [10.4, 3.8, 14.5]
    ]) {
      addBoxUV(B_surr, 'travertine', w, h, 7.2, ax + txA * ox, ay + h * 0.5, az + tzA * ox, ayaw, 0, 0, 0.09);
    }
    addBoxUV(B_surr, 'travertine', 6.4, 3.4, 7.2, ax, ay + 12.8, az, ayaw, 0, 0, 0.09);
    for (const sx of [-1, 1]) {
      addBoxUV(B_surr, 'travertine', 3.4, 6.4, 7.2, ax + txA * (sx * 7.5), ay + 11.3, az + tzA * (sx * 7.5), ayaw, 0, 0, 0.09);
    }
    addBoxUV(B_surr, 'travertine', 25.4, 5.8, 7.6, ax, ay + 17.4, az, ayaw, 0, 0, 0.08);
    addBoxUV(B_surr, 'travertine', 26.4, 1.1, 8.4, ax, ay + 14.6, az, ayaw, 0, 0, 0.08);
    addBoxUV(B_surr, 'travertine', 26.2, 1.0, 8.2, ax, ay + 20.5, az, ayaw, 0, 0, 0.08);
    for (const ox of [-9.4, -3.5, 3.5, 9.4]) {
      for (const side of [-1, 1]) {
        const cx = ax + txA * ox + nxA * (side * 4.2);
        const cz = az + tzA * ox + nzA * (side * 4.2);
        addBoxUV(B_surr, 'travertine', 1.6, 2.8, 1.6, cx, ay + 1.4, cz, ayaw, 0, 0, 0.12);
        const col = new THREE.CylinderGeometry(0.42, 0.48, 10.6, 10);
        col.translate(cx, ay + 8.1, cz);
        addPartUV(B_surr, 'travertine', col, 0.12);
        addBoxUV(B_surr, 'travertine', 1.4, 3.6, 1.4, cx, ay + 17.0, cz, ayaw, 0, 0, 0.12);
      }
    }
    addBoxUV(B_surr, 'darkVault', 5.8, 11.0, 5.2, ax, ay + 5.6, az, ayaw, 0, 0, 0.12);
    addBoxUV(B_surr, 'innerGlow', 5.4, 2.4, 4.4, ax, ay + 1.6, az, ayaw, 0, 0, 0.12);
    for (const sx of [-1, 1]) {
      addBoxUV(B_surr, 'darkVault', 2.8, 7.6, 5.2, ax + txA * (sx * 7.5), ay + 4.0, az + tzA * (sx * 7.5), ayaw, 0, 0, 0.12);
      addBoxUV(B_surr, 'innerGlow', 2.4, 1.8, 4.2, ax + txA * (sx * 7.5), ay + 1.2, az + tzA * (sx * 7.5), ayaw, 0, 0, 0.12);
    }
  }

  // 지중해 우산소나무 (Pinus pinea) 7그루 — 고정밀 솔잎 다발·수피 적용
  const { urbanPine } = getBotanicalTreeTemplates();
  const { heroMat } = getBotanicalMaterials();
  const depthMat = getBotanicalDepthMaterial();
  const colPines = [
    [-118, 62, 1.05], [-104, 88, 0.92], [-152, -18, 1.12], [-156, -78, 0.98],
    [122, -55, 1.04], [116, 62, 0.94], [-72, -104, 1.0]
  ];
  const pineIm = new THREE.InstancedMesh(urbanPine, heroMat, colPines.length);
  pineIm.name = 'ColosseumTrees';
  pineIm.userData.sharedTreeAsset = true;
  pineIm.castShadow = !LITE;
  pineIm.receiveShadow = true;
  if (depthMat && pineIm.castShadow) pineIm.customDepthMaterial = depthMat;
  const pineD = new THREE.Object3D();
  colPines.forEach(([px, pz, sc], idx) => {
    pineD.position.set(px, -0.1, pz);
    pineD.rotation.set(0, idx * 1.1, 0);
    pineD.scale.set(sc * 2.1, sc * 2.35, sc * 2.1);
    pineD.updateMatrix();
    pineIm.setMatrixAt(idx, pineD.matrix);
  });
  pineIm.instanceMatrix.needsUpdate = true;
  colSurr.add(pineIm);

  const travMat = new THREE.MeshStandardMaterial({
    name: 'Travertine',
    color: 0xe6dac5,
    map: makeTravertineTex(),
    roughness: 0.84,
    metalness: 0.04,
    emissive: 0xc28024,
    emissiveIntensity: 0
  });
  const piazzaMat = new THREE.MeshStandardMaterial({
    name: 'RomePiazzaCobble',
    color: 0x736c63,
    map: makeRomanPiazzaTex(),
    roughness: 0.90,
    metalness: 0.06
  });
  const brickMat = new THREE.MeshStandardMaterial({ name: 'RomeInnerBrick', color: 0x9b6647, roughness: 0.90 });
  const sandMat = new THREE.MeshStandardMaterial({ name: 'RomeArenaSand', color: 0xc4aa82, roughness: 0.94 });
  const timberMat = new THREE.MeshStandardMaterial({ name: 'RomeArenaTimber', color: 0x98744a, roughness: 0.86 });
  const hypoMat = new THREE.MeshStandardMaterial({ name: 'RomeHypogeum', color: 0x6f5944, roughness: 0.92 });
  const darkVaultMat = new THREE.MeshStandardMaterial({ name: 'ColosseumVaultShadow', color: 0x201814, roughness: 0.92, emissive: 0xd97706, emissiveIntensity: 0 });
  const glowMat = new THREE.MeshStandardMaterial({ name: 'ColosseumGlow', color: 0x422a18, roughness: 0.72, emissive: 0xf59e0b, emissiveIntensity: 0 });

  const B_uv = {};
  for (const k of ['travertine', 'brick', 'sand', 'timber', 'hypo', 'darkVault', 'innerGlow']) {
    if (B[k]) B_uv[k] = B[k];
  }
  const matMapCol = {
    travertine: travMat,
    piazza: piazzaMat,
    brick: brickMat,
    sand: sandMat,
    timber: timberMat,
    hypo: hypoMat,
    darkVault: darkVaultMat,
    innerGlow: glowMat
  };
  flushBucketsUV(root, B_uv, matMapCol, 'Colosseum');
  flushBucketsUV(colSurr, B_surr, matMapCol, 'ColosseumSurr');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    travMat.emissiveIntensity = 0.09 * lit;
    darkVaultMat.emissiveIntensity = 0.38 * lit;
    glowMat.emissiveIntensity = 1.45 * lit;
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 4. 시드니 오페라하우스 정밀 고증 (분홍 화강암 콘코스 + 연속 곡면 구면 쉘 10기 + 셰브론 글레이즈 타일 + 청동 커튼월)
// =========================================================================
export function buildSydneyOperaHero(model, hideNodes, cutTriangles = null) {
  hideNodes(model, /^(BennelongDeck|Shell_|ShellGlass_)/);
  const groundAt = makeRayGroundFinder(model);
  // 반도 주변 수면 위 떠다니는 끊긴 회색 도로·보도 파편 제거 및 하버 브리지 석재 교각 질감 보강
  if (typeof cutTriangles === 'function') {
    cutTriangles(model, /_(Roads|Trails|Parking)\b/, (x, y, z) => {
      if (Math.hypot(x, z) > 360) return false;
      const gy = groundAt(x, z, -5);
      return gy < 0.35;
    });
  }
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.name === 'HarbourPylonStone') {
        m.color.setHex(0xb8aea1);
        m.map = makeTravertineTex();
        m.roughness = 0.88;
        m.needsUpdate = true;
      }
    }
  });
  const gz = Math.max(0.5, groundAt(0, 0, 1.5));
  const root = new THREE.Group();
  root.name = 'SydneyOperaHero';
  root.position.set(0, gz - 0.5, 0);

  const B = {};
  const B_pod = {};
  const operaPodium = new THREE.Group();
  operaPodium.name = 'SydneyOperaPodiumGround';
  operaPodium.position.copy(root.position);
  model.add(operaPodium);
  // 베넬롱 포인트 반도 윤곽에 꼭 맞춘 테이퍼드 분홍 화강암 콘코스 (물속까지 닿는 해벽 치마 + 육지 밀착 계단 — 스플랫 전환 시에도 평탄 포디움 유지)
  const podShape = new THREE.Shape([
    new THREE.Vector2(-44, 78),
    new THREE.Vector2(44, 78),
    new THREE.Vector2(46, 18),
    new THREE.Vector2(42, -52),
    new THREE.Vector2(28, -90),
    new THREE.Vector2(-28, -90),
    new THREE.Vector2(-42, -52),
    new THREE.Vector2(-46, 18)
  ]);
  const podGeo = new THREE.ExtrudeGeometry(podShape, { depth: 10.0, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 1 });
  podGeo.rotateX(Math.PI / 2);
  podGeo.translate(0, 7.0, 0);
  addPartUV(B_pod, 'podium', podGeo, 0.05);
  for (let s = 0; s < 7; s++) {
    addBoxUV(B_pod, 'podium', 64 - s * 2.2, 0.9, 18 - s * 1.1, 0, 0.9 + s * 0.88, 86 - s * 1.8, 0, 0, 0, 0.05);
  }

  // 연속 곡면 삼각 구면 세일 빌더 (깊게 후퇴한 청동 커튼월 + 캔틸레버 크림 타일 내측 아치 립 노출)
  function addOperaSail(cx, cy, cz, yaw, h, w, d, tiltX) {
    const segU = 18;
    const segV = 14;
    const thickness = 1.25;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const cosT = Math.cos(tiltX), sinT = Math.sin(tiltX);

    function sailPoint(u, v, thickSign = 1) {
      const spread = 0.06 + 0.94 * Math.sin(u * Math.PI * 0.56);
      const lx = v * w * spread;
      const ridgeCrease = 1.0 - 0.14 * Math.abs(v) - 0.28 * v * v;
      const ly = h * Math.pow(u, 0.72) * ridgeCrease;
      const lz = d * (u * 0.86 - 0.42) - (v * v) * d * 0.18 * u;
      const nx = v * 0.48 * thickSign;
      const ny = (1.0 - 0.18 * Math.abs(v)) * thickSign;
      const px = lx + nx * thickness * 0.5;
      const py = ly + ny * thickness * 0.5;
      const pz = lz;
      const ty = py * cosT - pz * sinT;
      const tz = py * sinT + pz * cosT;
      const wx = px * cosY + tz * sinY + cx;
      const wz = -px * sinY + tz * cosY + cz;
      return [wx, ty + cy, wz];
    }

    const pos = [];
    const uv = [];
    const pushTri = (a, b, c, ua, va, ub, vb, uc, vc) => {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      uv.push(ua, va, ub, vb, uc, vc);
    };

    for (const sign of [1, -1]) {
      for (let iu = 0; iu < segU; iu++) {
        const u0 = iu / segU;
        const u1 = (iu + 1) / segU;
        for (let iv = -segV; iv < segV; iv++) {
          const v0 = iv / segV;
          const v1 = (iv + 1) / segV;
          const p00 = sailPoint(u0, v0, sign);
          const p10 = sailPoint(u1, v0, sign);
          const p11 = sailPoint(u1, v1, sign);
          const p01 = sailPoint(u0, v1, sign);
          const tu0 = v0 * 1.4 + 1.4, tu1 = v1 * 1.4 + 1.4;
          const tv0 = u0 * 2.2, tv1 = u1 * 2.2;
          if (sign > 0) {
            pushTri(p00, p10, p11, tu0, tv0, tu0, tv1, tu1, tv1);
            pushTri(p00, p11, p01, tu0, tv0, tu1, tv1, tu1, tv0);
          } else {
            pushTri(p00, p11, p10, tu0, tv0, tu1, tv1, tu0, tv1);
            pushTri(p00, p01, p11, tu0, tv0, tu1, tv0, tu1, tv1);
          }
        }
      }
    }
    for (let iv = -segV; iv < segV; iv++) {
      const v0 = iv / segV, v1 = (iv + 1) / segV;
      const o0 = sailPoint(1, v0, 1), o1 = sailPoint(1, v1, 1);
      const i0 = sailPoint(1, v0, -1), i1 = sailPoint(1, v1, -1);
      pushTri(o0, i0, i1, 0, 0, 0.2, 0, 0.2, 0.2);
      pushTri(o0, i1, o1, 0, 0, 0.2, 0.2, 0, 0.2);
    }

    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    shellGeo.computeVertexNormals();
    addPartUV(B, 'shell', shellGeo, 1.0);

    // 개구부 끝단보다 깊숙이 후퇴한(u=0.72) 부채꼴 청동 멀리언 커튼월 -> 백색 쉘 내측 리브와 조화!
    const gPos = [];
    const gUv = [];
    const pushGTri = (a, b, c, ua, va, ub, vb, uc, vc) => {
      gPos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      gUv.push(ua, va, ub, vb, uc, vc);
    };
    const baseMid = sailPoint(0.42, 0, 0);
    baseMid[1] = cy;
    for (let iv = -segV; iv < segV; iv++) {
      const v0 = iv / segV, v1 = (iv + 1) / segV;
      const top0 = sailPoint(0.72, v0, -0.5);
      const top1 = sailPoint(0.72, v1, -0.5);
      const bot0 = [top0[0] * 0.90 + baseMid[0] * 0.10, cy, top0[2] * 0.90 + baseMid[2] * 0.10];
      const bot1 = [top1[0] * 0.90 + baseMid[0] * 0.10, cy, top1[2] * 0.90 + baseMid[2] * 0.10];
      const gu0 = (v0 + 1) * 0.5, gu1 = (v1 + 1) * 0.5;
      pushGTri(bot0, bot1, top1, gu0, 0, gu1, 0, gu1, 1);
      pushGTri(bot0, top1, top0, gu0, 0, gu1, 1, gu0, 1);
    }
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
    gGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUv, 2));
    gGeo.computeVertexNormals();
    addPartUV(B, 'glass', gGeo, 1.0);
  }

  // 실제 시드니 오페라하우스 배향: 대형 항만측 주 쉘들(콘서트홀·오페라극장)은 북측 항만(-Z)으로 열려 남동 조망 시 백색 곡면 등성이 중첩되어 보임!
  for (const [cx, cz, yaw, h, w, d, tilt] of [
    [-21, -24, Math.PI - 0.08, 42, 23, 28, 0.14],
    [-21, -46, Math.PI - 0.08, 58, 27, 32, 0.10],
    [-21, -64, Math.PI - 0.08, 46, 24, 28, -0.14],
    [-21, -2, 0.08, 30, 19, 24, 0.16],
    [21, -14, Math.PI + 0.06, 36, 20, 26, 0.14],
    [21, -36, Math.PI + 0.06, 50, 23, 30, 0.10],
    [21, -56, Math.PI + 0.06, 38, 20, 24, -0.12],
    [21, 6, -0.06, 26, 16, 20, 0.16],
    [-5, 56, 0.45, 22, 15, 18, 0.16],
    [16, 52, -0.35, 20, 14, 17, 0.14]
  ]) {
    addOperaSail(cx, 7.0, cz, yaw, h, w, d, tilt);
  }

  const env = envCube();
  const shellMat = new THREE.MeshStandardMaterial({
    name: 'OperaShellGlazed',
    color: 0xf9f5eb,
    map: makeOperaTileTex(),
    roughness: 0.24,
    metalness: 0.16,
    envMap: env,
    envMapIntensity: 0.85,
    emissive: 0xffdeb0,
    emissiveIntensity: 0
  });
  const glassMat = new THREE.MeshStandardMaterial({
    name: 'OperaBronzeGlass',
    color: 0xffffff,
    map: makeOperaGlassTex(),
    roughness: 0.16,
    metalness: 0.42,
    envMap: env,
    envMapIntensity: 1.05,
    emissive: 0xffffff,
    emissiveMap: makeOperaGlassEmissiveTex(),
    emissiveIntensity: 0,
    side: THREE.DoubleSide
  });
  const podiumMat = new THREE.MeshStandardMaterial({
    name: 'OperaGraniteConcourse',
    color: 0xc2a89c,
    map: makeOperaGraniteTex(),
    roughness: 0.82,
    metalness: 0.06
  });
  const operaMats = { shell: shellMat, glass: glassMat, podium: podiumMat };
  flushBucketsUV(root, B, operaMats, 'Opera', true);
  flushBucketsUV(operaPodium, B_pod, operaMats, 'OperaPod', true);

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    shellMat.emissiveIntensity = 0.46 * lit;
    glassMat.emissiveIntensity = 1.65 * lit;
  }
  setNight(0);
  return { root, setNight };
}

function makeMarbleAshlarTex() {
  return cachedCanvasTex('marbleAshlar', 512, (ctx, S) => {
    ctx.fillStyle = '#f1ede4';
    ctx.fillRect(0, 0, S, S);
    const rows = 8;
    const cols = 4;
    const rh = S / rows;
    const cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const h = Math.sin(r * 17.3 + c * 29.7) * 43758.5;
        const f = h - Math.floor(h);
        const l = Math.round(230 + (f - 0.5) * 18);
        ctx.fillStyle = `rgb(${l + 4}, ${l + 1}, ${l - 6})`;
        ctx.fillRect(c * cw + off + 1.5, r * rh + 1.5, cw - 3, rh - 3);
      }
      ctx.fillStyle = 'rgba(130, 120, 108, 0.22)';
      ctx.fillRect(0, r * rh, S, 1.4);
    }
    // Delicate translucent Makrana marble grey-gold veining
    ctx.strokeStyle = 'rgba(155, 146, 134, 0.14)';
    ctx.lineWidth = 2;
    for (let v = 0; v < 14; v++) {
      ctx.beginPath();
      ctx.moveTo(0, (v * 39) % S);
      ctx.bezierCurveTo(S * 0.35, ((v * 67 + 40) % S), S * 0.65, ((v * 23 + 90) % S), S, ((v * 51) % S));
      ctx.stroke();
    }
  });
}

// =========================================================================
// 5. 아그라 타지마할 정밀 고증 (마크라나 대리석·차르바그 4분 정원·사이프러스 수로·다르와자 대문)
// =========================================================================
export function buildAgraTajHero(model, hideNodes, cutTriangles = null) {
  hideNodes(model, /^(ReflectPool|Plinth|MainHall|Iwan|DomeDrum|OnionDome|MainFinial|Minaret)/);
  if (typeof cutTriangles === 'function') {
    // 현대 건물 충돌 제거 + 차르바그 대칭 수로 정원 위로 솟은 평탄화 지형 깎아내기
    cutTriangles(model, /_(Bldgs|Roofs|Roads)\b/, (x, y, z) => Math.abs(x) < 168 && z > -75 && z < 325);
  }
  const groundAt = makeRayGroundFinder(model);
  const gz = groundAt(0, 0, 2.0);
  const root = new THREE.Group();
  root.name = 'AgraTajHero';
  root.position.set(0, gz - 0.5, 0);

  const B = {};
  const B_nouv = {};
  const B_park = {};
  const tajPark = new THREE.Group();
  tajPark.name = 'TajCharbaghPark';
  tajPark.position.copy(root.position);
  model.add(tajPark);
  // 적사암 하부 광장 플랫폼 (300m, 별도 공원 그룹) + 95m×95m×7m 마크라나 백대리석 상단 기단 (TajHero)
  addBoxUV(B_park, 'sandstone', 298, 2.0, 128, 0, 1.0, 0, 0, 0, 0, 0.05);
  addBoxUV(B, 'marble', 95, 7.0, 95, 0, 5.4, 0, 0, 0, 0, 0.055);
  // 대리석 난간 모서리 기둥 & 기단 몰딩
  addBoxUV(B, 'marble', 96.5, 0.9, 96.5, 0, 8.8, 0, 0, 0, 0, 0.06);

  // 모서리 꺾인 팔각 주묘당 (56×56×33m) + 4면 대형 피슈타크 아치 + 양측 상하 2층 아치 감실
  addBoxUV(B, 'marble', 56, 32, 56, 0, 24.8, 0, 0, 0, 0, 0.06);
  addBoxUV(B, 'marble', 62, 32, 42, 0, 24.8, 0, Math.PI / 4, 0, 0, 0.06);
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const fx = Math.sin(a) * 28.4;
    const fz = Math.cos(a) * 28.4;
    const tx = Math.cos(a), tz = -Math.sin(a);
    addBoxUV(B, 'marble', 24, 36.5, 4.0, fx, 27.0, fz, a, 0, 0, 0.06);
    addBoxUV(B, 'arch', 14.5, 24.0, 2.6, Math.sin(a) * 27.8, 21.5, Math.cos(a) * 27.8, a, 0, 0, 0.08);
    // 좌우 2층 아치 니치(Iwans flanking bays)
    for (const s of [-1, 1]) {
      for (const yy of [16.5, 31.0]) {
        addBoxUV(B, 'arch', 5.2, 8.6, 1.8, Math.sin(a) * 27.9 + tx * (s * 17.5), yy, Math.cos(a) * 27.9 + tz * (s * 17.5), a, 0, 0, 0.08);
      }
    }
  }

  // 원통형 드럼(12m) + 우아한 구근(양파) 중앙 돔(35m) + 금동 핀니얼 상륜
  const drum = new THREE.CylinderGeometry(13.8, 14.2, 11.5, 28);
  drum.translate(0, 46.5, 0);
  addPartUV(B, 'marble', drum, 0.05);
  const onionG = new THREE.SphereGeometry(16.2, 28, 18);
  onionG.scale(1.0, 1.24, 1.0);
  onionG.translate(0, 62.5, 0);
  addPartUV(B, 'marble', onionG, 0.05);
  const domeTip = new THREE.ConeGeometry(4.2, 10.5, 16);
  domeTip.translate(0, 82.0, 0);
  addPartUV(B, 'marble', domeTip, 0.05);
  addStrut(B, 'gold', [0, 84, 0], [0, 95, 0], 0.45, 6);

  // 지붕 4모서리 차트리(Chhatri) 기둥 4각 개방 정자 돔
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = sx * 19.5;
      const cz = sz * 19.5;
      for (const dx of [-3.2, 3.2]) {
        for (const dz of [-3.2, 3.2]) {
          addBoxUV(B, 'marble', 0.9, 6.2, 0.9, cx + dx, 43.8, cz + dz, 0, 0, 0, 0.1);
        }
      }
      addBoxUV(B, 'marble', 9.2, 1.4, 9.2, cx, 47.0, cz, 0, 0, 0, 0.08);
      const chD = new THREE.SphereGeometry(5.2, 16, 10);
      chD.translate(cx, 50.6, cz);
      addPartUV(B, 'marble', chD, 0.06);
      addStrut(B, 'gold', [cx, 54.8, cz], [cx, 58.2, cz], 0.25, 5);
    }
  }

  // 4개 모서리 41.6m 미나렛 (3층 발코니 + 개방 차트리 돔)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const mx = sx * 43.0;
      const mz = sz * 43.0;
      const mBase = new THREE.CylinderGeometry(3.8, 4.4, 4.0, 8);
      mBase.translate(mx, 10.8, mz);
      addPartUV(B, 'marble', mBase, 0.08);
      const mShaft = new THREE.CylinderGeometry(2.1, 3.6, 36.0, 16);
      mShaft.translate(mx, 30.8, mz);
      addPartUV(B, 'marble', mShaft, 0.08);
      for (const by of [21, 33, 45]) {
        const ring = new THREE.CylinderGeometry(3.6, 3.2, 1.2, 12);
        ring.translate(mx, by, mz);
        addPartUV(B, 'marble', ring, 0.08);
      }
      const topD = new THREE.SphereGeometry(2.6, 12, 8);
      topD.translate(mx, 50.8, mz);
      addPartUV(B, 'marble', topD, 0.08);
      addStrut(B, 'gold', [mx, 53.0, mz], [mx, 55.2, mz], 0.16, 5);
    }
  }

  // 양쪽 적사암 모스크 & 자왑 (백대리석 돔 3기 + 3연 이완 아치 + 모서리 차트리 소첨탑·아치 회랑으로 박스감 제거)
  for (const sx of [-1, 1]) {
    const px = sx * 108;
    addBoxUV(B, 'sandstone', 22, 17.5, 52, px, 10.6, 0, 0, 0, 0, 0.06);
    addBoxUV(B, 'marble', 22.8, 1.4, 52.8, px, 19.6, 0, 0, 0, 0, 0.06);
    addBoxUV(B, 'marble', 21.5, 1.0, 51.5, px, 2.2, 0, 0, 0, 0, 0.06);
    for (const dz of [-14, 0, 14]) {
      addBoxUV(B, 'arch', 1.8, dz === 0 ? 13.5 : 9.8, dz === 0 ? 11.0 : 7.2, px - sx * 10.4, dz === 0 ? 8.8 : 7.2, dz, 0, 0, 0, 0.08);
      addBoxUV(B, 'marble', 1.2, dz === 0 ? 15.0 : 11.2, dz === 0 ? 12.6 : 8.4, px - sx * 10.9, dz === 0 ? 9.6 : 7.8, dz, 0, 0, 0, 0.08);
      const d = new THREE.SphereGeometry(dz === 0 ? 7.0 : 4.8, 14, 10);
      d.scale(1.0, 1.18, 1.0);
      d.translate(px, dz === 0 ? 23.4 : 21.6, dz);
      addPartUV(B, 'marble', d, 0.06);
      addStrut(B, 'gold', [px, dz === 0 ? 30.2 : 26.5, dz], [px, dz === 0 ? 33.0 : 28.6, dz], 0.16, 5);
    }
    for (const cz of [-25, 25]) {
      for (const cx of [-10, 10]) {
        const pil = new THREE.CylinderGeometry(0.9, 1.1, 21, 8);
        pil.translate(px + cx, 11.5, cz);
        addPartUV(B, 'sandstone', pil, 0.08);
        const cap = new THREE.SphereGeometry(1.4, 8, 6);
        cap.translate(px + cx, 22.8, cz);
        addPartUV(B, 'marble', cap, 0.08);
      }
    }
  }

  // 남측 무굴 차르바그 대칭 4분 정원(275m) + 사암 산책로 + 중앙 백대리석 수반 & 청록 반영 수로 (물/정원/나무 유지용 별도 그룹)
  addBoxUV(B_park, 'garden', 292, 1.6, 240, 0, 0.95, 178, 0, 0, 0, 0.04);
  addBoxUV(B_park, 'sandstone', 28, 1.9, 238, 0, 1.05, 178, 0, 0, 0, 0.05);
  addBoxUV(B_park, 'sandstone', 288, 1.9, 20, 0, 1.05, 178, 0, 0, 0, 0.05);
  addBoxUV(B_park, 'marble', 24, 2.2, 22, 0, 1.18, 178, 0, 0, 0, 0.06);
  addBoxUV(B_park, 'marble', 13.5, 2.05, 226, 0, 1.12, 176, 0, 0, 0, 0.06);
  addBoxUV(B_park, 'pool', 9.2, 2.15, 218, 0, 1.18, 176, 0, 0, 0, 0.06);
  addBoxUV(B_park, 'pool', 180, 2.10, 6.2, 0, 1.18, 178, 0, 0, 0, 0.06);

  // 다르와자-이-라우자 적사암 남대문 (Charbagh 정문 @ z = +296)
  addBoxUV(B_park, 'sandstone', 44, 22, 16, 0, 11.5, 298, 0, 0, 0, 0.05);
  addBoxUV(B_park, 'arch', 12, 15, 16.6, 0, 8.2, 298, 0, 0, 0, 0.07);
  addBoxUV(B_park, 'marble', 44.6, 2.2, 16.6, 0, 22.8, 298, 0, 0, 0, 0.06);
  for (let cx = -12; cx <= 12; cx += 6) {
    const ch = new THREE.SphereGeometry(2.1, 10, 7);
    ch.translate(cx, 25.4, 298);
    addPartUV(B_park, 'marble', ch, 0.08);
  }

  // 수로 양쪽 줄지어 선 지중해/인도 사이프러스 나무 36그루
  for (let cz = 74; cz <= 278; cz += 14) {
    if (Math.abs(cz - 178) < 16) continue;
    for (const sx of [-1, 1]) {
      const tx = sx * 19.5;
      const tr = new THREE.CylinderGeometry(0.28, 0.42, 4.2, 6);
      tr.translate(tx, 3.6, cz);
      addPart(B_nouv, 'bark', tr);
      const cp = new THREE.ConeGeometry(2.1, 11.5, 8);
      cp.translate(tx, 10.0, cz);
      addPart(B_nouv, 'cypress', cp);
    }
  }

  const marbleMat = new THREE.MeshStandardMaterial({ name: 'WhiteMarble', color: 0xf7f3eb, map: makeMarbleAshlarTex(), roughness: 0.44, metalness: 0.06, emissive: 0xd99b4e, emissiveIntensity: 0 });
  const sandstoneMat = new THREE.MeshStandardMaterial({ name: 'TajSandstone', color: 0x9b4d3e, map: makeTravertineTex(), roughness: 0.86, emissive: 0x7c2d12, emissiveIntensity: 0 });
  const archMat = new THREE.MeshStandardMaterial({ name: 'TajIwanShadow', color: 0x261f1c, roughness: 0.82, emissive: 0xd97706, emissiveIntensity: 0 });
  const goldMat = new THREE.MeshStandardMaterial({ name: 'TajFinialGold', color: 0xfacc15, roughness: 0.25, metalness: 0.85, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const poolMat = new THREE.MeshStandardMaterial({ name: 'TajCharbaghMirror', color: 0x165b73, roughness: 0.10, metalness: 0.45, envMap: envCube(), envMapIntensity: 1.05 });
  const gardenMat = new THREE.MeshStandardMaterial({ name: 'TajCharbaghLawn', color: 0x425f31, map: makeRomanPiazzaTex(), roughness: 0.94 });
  const barkMat = new THREE.MeshStandardMaterial({ name: 'TajCypressBark', color: 0x4d3426, roughness: 0.95 });
  const cypressMat = new THREE.MeshStandardMaterial({ name: 'TajCypressLeaf', color: 0x2e4a27, roughness: 0.90 });

  const tajMats = { marble: marbleMat, sandstone: sandstoneMat, arch: archMat, gold: goldMat, pool: poolMat, garden: gardenMat };
  flushBucketsUV(root, B, tajMats, 'TajMahal');
  flushBucketsUV(tajPark, B_park, tajMats, 'TajPark');
  flushBuckets(tajPark, B_nouv, { bark: barkMat, cypress: cypressMat }, 'TajTrees');

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.25, 0.88);
    marbleMat.emissiveIntensity = 0.22 * lit;
    sandstoneMat.emissiveIntensity = 0.14 * lit;
    archMat.emissiveIntensity = 0.55 * lit;
    goldMat.emissiveIntensity = 0.65 * lit;
    cypressMat.color.setHex(0x2e4a27).lerp(new THREE.Color(0x161f1d), b * 0.8);
    gardenMat.color.setHex(0x425f31).lerp(new THREE.Color(0x1b2321), b * 0.78);
  }
  setNight(0);
  return { root, setNight };
}

// =========================================================================
// 7. 기자 대피라미드 & 대스핑크스 (계단식 석회암 블록·카프레 상단 매끈한 화강암 외피·사막 고원 정리)
// =========================================================================
export function buildGizaHero(model, hideNodes, cutTriangles = null) {
  hideNodes(model, /^(Khufu|Khafre|Menkaure|Sphinx|ov_giza_pyramid_Water)/);
  if (typeof cutTriangles === 'function') {
    // 피라미드 고원 위 잘못 침범한 현대 건물 제거 (동쪽 기자 시가지 x > +430 제외)
    cutTriangles(model, /_(Bldgs|Roofs)\b/, (x, y, z) => x < 420 && z > -220 && z < 980);
  }
  // 건조 사막 고원의 청회색 아스팔트·배수로·잔여 청색 지형 버텍스를 모래 석회암 톤으로 순화
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'ov_giza_pyramid_Terrain' && o.geometry?.getAttribute('color')) {
      const col = o.geometry.getAttribute('color');
      let chg = 0;
      for (let i = 0; i < col.count; i++) {
        const cr = col.getX(i), cg = col.getY(i), cb = col.getZ(i);
        if (cb > cr * 0.88 || cg > cr * 1.02) {
          col.setXYZ(i, 0.56, 0.44, 0.29);
          chg++;
        }
      }
      if (chg > 0) col.needsUpdate = true;
    }
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (!m) continue;
      if (m.name === 'RoadAsphalt' || m.name === 'ParkingAsphalt') {
        m.color.setHex(0x8a775b); m.roughness = 0.94; m.needsUpdate = true;
      } else if (m.name === 'TrailPath') {
        m.color.setHex(0x9b8667); m.roughness = 0.95; m.needsUpdate = true;
      }
    }
  });
  const groundAt = makeRayGroundFinder(model);
  const root = new THREE.Group();
  root.name = 'GizaHero';
  const B = {};

  function buildSteppedPyramid(cx, cz, baseHalf, totalH, hasCasingCap) {
    const gy = groundAt(cx, cz, 4.0) - 1.5;
    const steps = 16;
    const capFrac = hasCasingCap ? 0.72 : 1.0;
    for (let s = 0; s < steps; s++) {
      const f0 = s / steps;
      const f1 = (s + 1) / steps;
      if (hasCasingCap && f0 >= capFrac) break;
      const hw = baseHalf * (1.0 - (f0 + f1) * 0.5) * 2.0;
      const sh = (totalH / steps) * 1.06;
      const sy = gy + (f0 + f1) * 0.5 * totalH;
      addBoxUV(B, 'limestone', hw, sh, hw, cx, sy, cz, 0, 0, 0, 0.045);
    }
    if (hasCasingCap) {
      const capY = gy + totalH * capFrac;
      const capH = totalH * (1.0 - capFrac);
      const capR = baseHalf * (1.0 - capFrac) * Math.SQRT2;
      const capG = new THREE.CylinderGeometry(0.4, capR, capH, 4, 1);
      capG.rotateY(Math.PI / 4);
      capG.translate(cx, capY + capH * 0.5, cz);
      addPartUV(B, 'turaCap', capG, 0.05);
    } else {
      addBoxUV(B, 'goldCap', 3.4, 2.2, 3.4, cx, gy + totalH - 1.2, cz, 0, 0, 0, 0.1);
    }
  }

  // 쿠푸(230x138m @ 0,0), 카프레(215x136m @ -333,361), 멘카우레(105x62m @ -619,746)
  buildSteppedPyramid(0, 0, 112, 138, false);
  buildSteppedPyramid(-333, 361, 105, 136, true);
  buildSteppedPyramid(-619, 746, 52, 62, false);

  // 대스핑크스 (@ 324, 440, 길이 73m x 높이 20m — 뻗은 앞발·사자 몸통·네메스 두건 두상)
  {
    const sx = 324, sz = 440;
    const sgy = groundAt(sx, sz, 4.0) - 0.5;
    const yaw = 0.22;
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    addBoxUV(B, 'limestone', 52, 11.5, 16, sx, sgy + 5.8, sz, yaw, 0, 0, 0.07);
    addBoxUV(B, 'limestone', 28, 3.4, 4.8, sx + fx * 30, sgy + 1.8, sz + fz * 30 - 5.2, yaw, 0, 0, 0.08);
    addBoxUV(B, 'limestone', 28, 3.4, 4.8, sx + fx * 30, sgy + 1.8, sz + fz * 30 + 5.2, yaw, 0, 0, 0.08);
    // 네메스 두건 플랩(양옆 사다리꼴 날개)·풍화된 두상·수평 석회암 층
    addBoxUV(B, 'limestone', 9.0, 11.2, 13.8, sx + fx * 16.5, sgy + 15.2, sz + fz * 16.5, yaw, 0, 0, 0.08);
    const skull = new THREE.CylinderGeometry(3.8, 4.4, 9.2, 10);
    skull.translate(sx + fx * 19.5, sgy + 17.8, sz + fz * 19.5);
    addPartUV(B, 'limestone', skull, 0.08);
    addBoxUV(B, 'limestone', 4.6, 5.2, 7.6, sx + fx * 22.8, sgy + 16.6, sz + fz * 22.8, yaw, 0, 0, 0.09);
    addBoxUV(B, 'limestone', 1.4, 4.2, 2.8, sx + fx * 35, sgy + 2.5, sz + fz * 35, yaw, 0, 0, 0.12);
  }

  const limeMat = new THREE.MeshStandardMaterial({ name: 'GizaLimestone', color: 0xc8ab7e, map: makeTravertineTex(), roughness: 0.90 });
  const turaMat = new THREE.MeshStandardMaterial({ name: 'KhafreTuraCasing', color: 0xe3d6bd, map: makeMarbleAshlarTex(), roughness: 0.72 });
  const capMat = new THREE.MeshStandardMaterial({ name: 'KhufuCapStone', color: 0xd9a84e, roughness: 0.42, metalness: 0.35 });
  flushBucketsUV(root, B, { limestone: limeMat, turaCap: turaMat, goldCap: capMat }, 'Giza');

  return { root, setNight() {} };
}
