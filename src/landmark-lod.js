import * as THREE from 'three';

const SPLAT_VER = '377';
const WORKER_URL = `./src/landmark-splat-worker.js?v=${SPLAT_VER}`;
const SPLAT_BASE_URL = `./src/assets/splats/landmarks/`;
const HYSTERESIS = 1.15;
const PRELOAD_MUL = 1.55;
const MAX_BAKE_TRIS = 42000;

export const LANDMARK_SPLAT_MANIFEST = {
  ParisEiffelHero: {
    url: `${SPLAT_BASE_URL}paris-eiffel.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 385,
    farDist: 2650
  },
  Ov_YiSunsin: {
    url: `${SPLAT_BASE_URL}seoul-yi-sunsin.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 88,
    farDist: 950
  },
  Ov_Sejong: {
    url: `${SPLAT_BASE_URL}seoul-sejong.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 92,
    farDist: 950
  },
  Ov_NSeoulTower: {
    url: `${SPLAT_BASE_URL}seoul-namsan-tower.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 340,
    farDist: 5200
  },
  GwanghwamunGateHero: {
    url: `${SPLAT_BASE_URL}seoul-gwanghwamun.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 175,
    farDist: 1650
  },
  SeoulCityHallHero: { bakeTarget: 32000, splatEnter: 210, farDist: 2200 },
  Seoul63Hero: { bakeTarget: 34000, splatEnter: 340, farDist: 4200 },
  DDPHero: { bakeTarget: 36000, splatEnter: 230, farDist: 2200 },
  SevitHero: { bakeTarget: 32000, splatEnter: 220, farDist: 2200 },
  SeoulStationHero: {
    url: `${SPLAT_BASE_URL}seoul-station.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 190,
    farDist: 2000
  },
  MyeongdongCathedralHero: {
    url: `${SPLAT_BASE_URL}seoul-myeongdong.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 175,
    farDist: 1800
  },
  LotteWorldTower_Overlay: { bakeTarget: 42000, splatEnter: 520, farDist: 6500 },
  MuseumKrHero: { bakeTarget: 36000, splatEnter: 260, farDist: 2400 },
  Ov_TokyoTower: {
    url: `${SPLAT_BASE_URL}tokyo-tower.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 360,
    farDist: 3200
  },
  Ov_Liberty: {
    url: `${SPLAT_BASE_URL}ny-liberty.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 195,
    farDist: 2200
  },
  LondonWestminsterHero: {
    url: `${SPLAT_BASE_URL}london-bigben.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 250,
    farDist: 2800
  },
  // RomeColosseumHero: kept as crisp PBR mesh (189m porous multi-tier arcades degrade in fixed-budget 3DGS)
  SydneyOperaHero: {
    url: `${SPLAT_BASE_URL}sydney-opera.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 255,
    farDist: 2800
  },
  AgraTajHero: {
    url: `${SPLAT_BASE_URL}agra-tajmahal.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 255,
    farDist: 2600
  },
  RioChrist: {
    url: `${SPLAT_BASE_URL}rio-christ.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 145,
    farDist: 2200
  },
  GizaHero: { bakeTarget: 36000, splatEnter: 400, farDist: 3800 },
  MarinaBayHero: { bakeTarget: 40000, splatEnter: 310, farDist: 3200 },
  DubaiBurjHero: { bakeTarget: 44000, splatEnter: 500, farDist: 4800 },
  GoldenGateHero: { bakeTarget: 36000, splatEnter: 460, farDist: 4200 },
  Taipei101Hero: { bakeTarget: 42000, splatEnter: 440, farDist: 4200 },
  SagradaHero: { bakeTarget: 42000, splatEnter: 240, farDist: 2600 },
  HKHarbourHero: { bakeTarget: 38000, splatEnter: 380, farDist: 3800 },
  GyeongjuHistoricHero: { bakeTarget: 36000, splatEnter: 220, farDist: 2400 },
  BusanTowerHero: {
    url: `${SPLAT_BASE_URL}busan-tower.bin.gz?v=${SPLAT_VER}`,
    splatEnter: 260,
    farDist: 2600
  },
  PohangYeongildae: { bakeTarget: 30000, splatEnter: 210, farDist: 2200 },
  GwanganBridge: { bakeTarget: 34000, splatEnter: 520, farDist: 4500 },
  BusanHarborBridge: { bakeTarget: 34000, splatEnter: 520, farDist: 4500 }
};

const QUAD_POS = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
const QUAD_IDX = new Uint16Array([0, 1, 2, 0, 2, 3]);

const SPLAT_VERT = `
precision highp float;
precision highp usampler2D;

in float aIndex;

uniform usampler2D uTex;
uniform vec2 uViewport;
uniform vec2 uFocal;
uniform float uShow;
uniform float uNight;
uniform vec3 uSunDir;

out vec2 vOff;
out vec4 vCol;
out float vDepth;

void main() {
  uint idx = uint(aIndex + 0.5);
  ivec2 at = ivec2(int(idx & 1023u) * 2, int(idx >> 10u));
  uvec4 a = texelFetch(uTex, at, 0);
  uvec4 b = texelFetch(uTex, at + ivec2(1, 0), 0);

  vec3 localPos = uintBitsToFloat(a.xyz);
  vec4 worldPos = modelMatrix * vec4(localPos, 1.0);
  vec4 viewPos = viewMatrix * worldPos;
  if (viewPos.z > -0.15) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }

  vec4 rgba = vec4(
    float(a.w & 255u),
    float((a.w >> 8u) & 255u),
    float((a.w >> 16u) & 255u),
    float((a.w >> 24u) & 255u)
  ) / 255.0;

  vec2 k0 = unpackHalf2x16(b.x);
  vec2 k1 = unpackHalf2x16(b.y);
  vec2 k2 = unpackHalf2x16(b.z);
  mat3 Vrk = mat3(
    k0.x, k0.y, k1.x,
    k0.y, k1.y, k2.x,
    k1.x, k2.x, k2.y
  ) / 64.0;

  mat3 MV = mat3(modelViewMatrix);
  float rz = 1.0 / (-viewPos.z);
  float rz2 = rz * rz;
  vec3 jx = vec3(uFocal.x * rz, 0.0, uFocal.x * viewPos.x * rz2) * MV;
  vec3 jy = vec3(0.0, uFocal.y * rz, uFocal.y * viewPos.y * rz2) * MV;

  float c00 = dot(jx, Vrk * jx) + 0.3;
  float c01 = dot(jx, Vrk * jy);
  float c11 = dot(jy, Vrk * jy) + 0.3;

  float mid = 0.5 * (c00 + c11);
  float rad = length(vec2(0.5 * (c00 - c11), c01));
  float lam1 = max(0.1, mid + rad);
  float lam2 = max(0.1, mid - rad);

  vec2 ax1 = (abs(c01) > 1e-5 || abs(lam1 - c00) > 1e-5)
    ? normalize(vec2(c01, lam1 - c00))
    : vec2(1.0, 0.0);
  vec2 ax2 = vec2(-ax1.y, ax1.x);

  float r1 = min(140.0, 2.35 * sqrt(lam1));
  float r2 = min(140.0, 2.35 * sqrt(lam2));
  if (r1 < 0.35 && r2 < 0.35) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }

  vec3 albedoLin = pow(max(rgba.rgb, vec3(0.0)), vec3(2.2));
  vec3 nLocal = vec3(
    float(b.w & 255u),
    float((b.w >> 8u) & 255u),
    float((b.w >> 16u) & 255u)
  ) / 127.5 - 1.0;
  vec3 nWorld = normalize(mat3(modelMatrix) * nLocal);
  float emitW = float((b.w >> 24u) & 255u) / 255.0;

  float sunDiff = max(0.0, dot(nWorld, normalize(uSunDir)));
  float hemi = 0.5 + 0.5 * nWorld.y;
  vec3 dayLit = mix(vec3(0.24, 0.28, 0.36), vec3(0.86, 0.82, 0.76), sunDiff * 0.78 + hemi * 0.22);
  vec3 nightTint = mix(vec3(0.06, 0.08, 0.14), vec3(1.28, 1.02, 0.60), pow(emitW, 1.1));
  vec3 litDay = min(albedoLin * dayLit, vec3(0.84));
  vec3 litNight = albedoLin * nightTint;
  vec3 litRgb = mix(litDay, litNight, uNight);

  // Subtle view-forward bias while base mesh fades out so no Z-fighting occurs mid-crossfade
  vec2 q = position.xy;
  vec4 crossView = viewPos;
  crossView.z += mix(0.16, 0.0, smoothstep(0.55, 0.95, uShow));
  vec4 clip = projectionMatrix * crossView;
  vec2 ndcOff = ((ax1 * (q.x * r1) + ax2 * (q.y * r2)) / max(uViewport, vec2(1.0))) * 2.0;
  gl_Position = vec4(clip.xy + ndcOff * clip.w, clip.z, clip.w);

  vOff = q * 2.35;
  vCol = vec4(litRgb, rgba.a * uShow);
  vDepth = -viewPos.z;
}
`;

const SPLAT_FRAG = `
precision highp float;

in vec2 vOff;
in vec4 vCol;
in float vDepth;

uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uLinearOut;

out vec4 fragColor;

void main() {
  float r2 = dot(vOff, vOff);
  if (r2 > 5.52) discard;
  float a = exp(-0.5 * r2) * vCol.a;
  if (a < 0.015) discard;
  float fogF = clamp(1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth), 0.0, 1.0);
  vec3 col = mix(vCol.rgb, uFogColor, fogF);
  if (uLinearOut < 0.5) {
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  }
  fragColor = vec4(col * a, a);
}
`;

function matchHeroSpec(obj, worldRadius) {
  const nm = obj.name || '';
  if (!nm) return null;
  if (Object.prototype.hasOwnProperty.call(LANDMARK_SPLAT_MANIFEST, nm)) {
    return { key: nm, ...LANDMARK_SPLAT_MANIFEST[nm] };
  }
  if (/^(JapanHero_|KoreaRegionalHero_)/.test(nm)) {
    const r = Math.max(25, worldRadius || 60);
    return {
      key: nm,
      bakeTarget: 32000,
      splatEnter: Math.min(420, Math.max(115, r * 2.05)),
      farDist: Math.min(4400, Math.max(1450, r * 18.0))
    };
  }
  return null;
}

function createTextureSamplerCache() {
  const cache = new WeakMap();
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const ctx = canvas ? canvas.getContext('2d', { willReadFrequently: true }) : null;
  if (canvas) {
    canvas.width = 128;
    canvas.height = 128;
  }

  return function sampleTex(tex, u, v, outRgb) {
    if (!tex || !tex.image || !ctx) return false;
    let entry = cache.get(tex);
    if (!entry) {
      const img = tex.image;
      const w = img.width || img.videoWidth || 0;
      const h = img.height || img.videoHeight || 0;
      if (w <= 0 || h <= 0) return false;
      try {
        ctx.clearRect(0, 0, 128, 128);
        ctx.drawImage(img, 0, 0, 128, 128);
        const data = ctx.getImageData(0, 0, 128, 128).data;
        entry = { data };
        cache.set(tex, entry);
      } catch (_) {
        return false;
      }
    }
    const rx = tex.repeat ? tex.repeat.x : 1;
    const ry = tex.repeat ? tex.repeat.y : 1;
    const ox = tex.offset ? tex.offset.x : 0;
    const oy = tex.offset ? tex.offset.y : 0;
    const uRep = u * rx + ox;
    const vRep = v * ry + oy;
    let tu = uRep - Math.floor(uRep);
    let tv = 1.0 - (vRep - Math.floor(vRep));
    if (tu < 0) tu += 1;
    if (tv < 0 || tv > 1) tv = Math.min(0.999, Math.max(0, tv));
    const ix = Math.min(127, Math.max(0, Math.floor(tu * 128)));
    const iy = Math.min(127, Math.max(0, Math.floor(tv * 128)));
    const idx = (iy * 128 + ix) * 4;
    outRgb[0] = entry.data[idx] / 255;
    outRgb[1] = entry.data[idx + 1] / 255;
    outRgb[2] = entry.data[idx + 2] / 255;
    outRgb[3] = entry.data[idx + 3] / 255;
    return true;
  };
}

function extractHeroBakeData(heroRoot, sampleTex) {
  heroRoot.updateMatrixWorld(true);
  const invRoot = heroRoot.matrixWorld.clone().invert();
  const relMat = new THREE.Matrix4();
  const normMat = new THREE.Matrix3();
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const triN = new THREE.Vector3();
  const tmpCol = new THREE.Color();
  const emitCol = new THREE.Color();
  const texRgb = [1, 1, 1, 1];

  const rawTris = [];
  heroRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.visible || obj.userData?.hlPart || !obj.geometry) return;
    const geom = obj.geometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr || posAttr.count < 3) return;
    const uvAttr = geom.getAttribute('uv') || null;
    const colAttr = geom.getAttribute('color') || null;
    const idxAttr = geom.getIndex();
    const triTotal = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
    if (triTotal <= 0) return;

    relMat.multiplyMatrices(invRoot, obj.matrixWorld);
    normMat.getNormalMatrix(relMat);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const groups = geom.groups && geom.groups.length > 0
      ? geom.groups
      : [{ start: 0, count: idxAttr ? idxAttr.count : posAttr.count, materialIndex: 0 }];

    for (const grp of groups) {
      const mat = mats[grp.materialIndex] || mats[0] || null;
      if (mat && mat.transparent && (mat.opacity ?? 1) < 0.25) continue;
      if (mat?.color) mat.color.getRGB(tmpCol, THREE.SRGBColorSpace);
      else tmpCol.setRGB(0.75, 0.76, 0.78);

      let emitVal = 36;
      if (mat?.emissive) {
        mat.emissive.getRGB(emitCol, THREE.SRGBColorSpace);
        const lum = emitCol.r * 0.3 + emitCol.g * 0.59 + emitCol.b * 0.11;
        const ei = mat.emissiveIntensity ?? 1;
        emitVal = Math.min(255, Math.max(20, Math.round(lum * ei * 220)));
      }
      const mapTex = mat?.map || null;
      const alphaCut = mat && mat.alphaTest > 0 && mapTex && uvAttr ? mat.alphaTest : 0;
      const tStart = Math.floor(grp.start / 3);
      const tEnd = Math.min(triTotal, Math.ceil((grp.start + grp.count) / 3));
      for (let t = tStart; t < tEnd; t++) {
        const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
        const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
        pA.fromBufferAttribute(posAttr, i0).applyMatrix4(relMat);
        pB.fromBufferAttribute(posAttr, i1).applyMatrix4(relMat);
        pC.fromBufferAttribute(posAttr, i2).applyMatrix4(relMat);
        e1.subVectors(pB, pA);
        e2.subVectors(pC, pA);
        triN.crossVectors(e1, e2);
        const area = triN.length() * 0.5;
        if (area < 1e-6) continue;
        triN.divideScalar(area * 2.0);

        let vr = 1, vg = 1, vb = 1;
        if (colAttr) {
          vr = (colAttr.getX(i0) + colAttr.getX(i1) + colAttr.getX(i2)) / 3;
          vg = (colAttr.getY(i0) + colAttr.getY(i1) + colAttr.getY(i2)) / 3;
          vb = (colAttr.getZ(i0) + colAttr.getZ(i1) + colAttr.getZ(i2)) / 3;
        }

        if (alphaCut > 0) {
          // Subdivide alphaTest lattice quads into sub-cells so hollow truss openings stay open in 3DGS
          const u0 = uvAttr.getX(i0), v0 = uvAttr.getY(i0);
          const u1 = uvAttr.getX(i1), v1 = uvAttr.getY(i1);
          const u2 = uvAttr.getX(i2), v2 = uvAttr.getY(i2);
          const N = area > 200 ? 14 : (area > 40 ? 10 : 5);
          const cellArea = area / (N * N);
          const lerpPt = (f0, f1) => {
            const w0 = 1 - f0 - f1;
            return [
              pA.x * w0 + pB.x * f0 + pC.x * f1,
              pA.y * w0 + pB.y * f0 + pC.y * f1,
              pA.z * w0 + pB.z * f0 + pC.z * f1
            ];
          };
          const emitSub = (c0, c1, c2) => {
            const su = u0 * (1 - (c0[0] + c1[0] + c2[0]) / 3 - (c0[1] + c1[1] + c2[1]) / 3)
              + u1 * ((c0[0] + c1[0] + c2[0]) / 3) + u2 * ((c0[1] + c1[1] + c2[1]) / 3);
            const sv = v0 * (1 - (c0[0] + c1[0] + c2[0]) / 3 - (c0[1] + c1[1] + c2[1]) / 3)
              + v1 * ((c0[0] + c1[0] + c2[0]) / 3) + v2 * ((c0[1] + c1[1] + c2[1]) / 3);
            texRgb[0] = 1; texRgb[1] = 1; texRgb[2] = 1; texRgb[3] = 1;
            if (sampleTex(mapTex, su, sv, texRgb) && texRgb[3] < alphaCut) return;
            const qa = lerpPt(c0[0], c0[1]);
            const qb = lerpPt(c1[0], c1[1]);
            const qc = lerpPt(c2[0], c2[1]);
            rawTris.push({
              ax: qa[0], ay: qa[1], az: qa[2],
              bx: qb[0], by: qb[1], bz: qb[2],
              cx: qc[0], cy: qc[1], cz: qc[2],
              nx: triN.x, ny: triN.y, nz: triN.z,
              r: Math.min(255, Math.max(0, Math.round(tmpCol.r * texRgb[0] * vr * 255))),
              g: Math.min(255, Math.max(0, Math.round(tmpCol.g * texRgb[1] * vg * 255))),
              b: Math.min(255, Math.max(0, Math.round(tmpCol.b * texRgb[2] * vb * 255))),
              emit: emitVal,
              area: cellArea
            });
          };
          for (let r = 0; r < N; r++) {
            for (let c = 0; c < N - r; c++) {
              emitSub([c / N, r / N], [(c + 1) / N, r / N], [c / N, (r + 1) / N]);
              if (c + r + 1 < N) {
                emitSub([(c + 1) / N, r / N], [(c + 1) / N, (r + 1) / N], [c / N, (r + 1) / N]);
              }
            }
          }
          continue;
        }

        let r = tmpCol.r * vr;
        let g = tmpCol.g * vg;
        let b = tmpCol.b * vb;
        if (mapTex && uvAttr) {
          const u = (uvAttr.getX(i0) + uvAttr.getX(i1) + uvAttr.getX(i2)) / 3;
          const v = (uvAttr.getY(i0) + uvAttr.getY(i1) + uvAttr.getY(i2)) / 3;
          if (sampleTex(mapTex, u, v, texRgb)) {
            r *= texRgb[0];
            g *= texRgb[1];
            b *= texRgb[2];
          }
        }
        rawTris.push({
          ax: pA.x, ay: pA.y, az: pA.z,
          bx: pB.x, by: pB.y, bz: pB.z,
          cx: pC.x, cy: pC.y, cz: pC.z,
          nx: triN.x, ny: triN.y, nz: triN.z,
          r: Math.min(255, Math.max(0, Math.round(r * 255))),
          g: Math.min(255, Math.max(0, Math.round(g * 255))),
          b: Math.min(255, Math.max(0, Math.round(b * 255))),
          emit: emitVal,
          area
        });
      }
    }
  });

  if (rawTris.length === 0) return null;
  const stride = rawTris.length > MAX_BAKE_TRIS ? Math.ceil(rawTris.length / MAX_BAKE_TRIS) : 1;
  const count = Math.ceil(rawTris.length / stride);
  const triPos = new Float32Array(count * 9);
  const triNrm = new Float32Array(count * 3);
  const triRgb = new Uint8Array(count * 3);
  const triEmit = new Uint8Array(count);
  const triArea = new Float32Array(count);

  let j = 0;
  for (let i = 0; i < rawTris.length && j < count; i += stride, j++) {
    const tr = rawTris[i];
    const p9 = j * 9;
    triPos[p9] = tr.ax; triPos[p9 + 1] = tr.ay; triPos[p9 + 2] = tr.az;
    triPos[p9 + 3] = tr.bx; triPos[p9 + 4] = tr.by; triPos[p9 + 5] = tr.bz;
    triPos[p9 + 6] = tr.cx; triPos[p9 + 7] = tr.cy; triPos[p9 + 8] = tr.cz;
    const p3 = j * 3;
    triNrm[p3] = tr.nx; triNrm[p3 + 1] = tr.ny; triNrm[p3 + 2] = tr.nz;
    triRgb[p3] = tr.r; triRgb[p3 + 1] = tr.g; triRgb[p3 + 2] = tr.b;
    triEmit[j] = tr.emit;
    triArea[j] = tr.area * stride;
  }

  return { triPos, triNrm, triRgb, triEmit, triArea };
}

export function createLandmarkLodManager({ renderer, TV_LITE = false } = {}) {
  const splatGroup = new THREE.Group();
  splatGroup.name = 'LandmarkLodSplats';
  const sampleTex = createTextureSamplerCache();

  const entriesByHero = new Map();
  const entriesById = new Map();
  let nextSeqId = 1;
  let worker = null;
  let lodEnabled = true;

  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();
  const tmpBox = new THREE.Box3();
  const tmpVec = new THREE.Vector3();
  const tmpCamLocal = new THREE.Vector3();
  const tmpDirWorld = new THREE.Vector3();
  const tmpDirLocal = new THREE.Vector3();
  const tmpInvWorld = new THREE.Matrix4();
  const tmpLinMat = new THREE.Matrix3();
  const tmpFogLin = new THREE.Color(0xcbd5e1);
  const tmpViewport = new THREE.Vector2(1280, 720);

  let statusCache = {
    enabled: true,
    splatsAllowed: !TV_LITE && typeof Worker !== 'undefined',
    heroCount: 0,
    culledCount: 0,
    meshCount: 0,
    splatCount: 0,
    activeSplats: 0,
    activeHero: null
  };

  function ensureWorker() {
    if (worker || TV_LITE || typeof Worker === 'undefined') return worker;
    worker = new Worker(WORKER_URL);
    worker.onmessage = ({ data }) => {
      const entry = entriesById.get(data.id);
      if (!entry) return;
      if (data.type === 'ready') {
        buildEntrySplatMesh(entry, data.n, data.tex, data.width, data.rows);
      } else if (data.type === 'order') {
        entry.sorting = false;
        entry.workerOrderBuf = data.order;
        if (entry.splatReady && entry.idxAttr) {
          const arr = entry.idxAttr.array;
          const cnt = Math.min(data.count, entry.n);
          arr.set(data.order.subarray(0, cnt));
          entry.idxAttr.needsUpdate = true;
          entry.splatGeom.instanceCount = cnt;
          if (entry.splatMat) {
            entry.splatMesh.visible = lodEnabled && entry.tier !== 'culled' && entry.splatAlpha > 0.005;
          }
        }
      } else if (data.type === 'error') {
        entry.loadState = 'failed';
        entry.sorting = false;
        console.warn('[landmark-lod]', entry.spec.key, data.why);
      }
    };
    return worker;
  }

  function buildEntrySplatMesh(entry, n, texData, width, rows) {
    if (entry.splatMesh) disposeEntrySplat(entry);
    const tex = new THREE.DataTexture(texData, width, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
    tex.internalFormat = 'RGBA32UI';
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;

    const geom = new THREE.InstancedBufferGeometry();
    geom.setIndex(new THREE.BufferAttribute(QUAD_IDX, 1));
    geom.setAttribute('position', new THREE.BufferAttribute(QUAD_POS, 3));
    const idxFloat = new Float32Array(n);
    for (let i = 0; i < n; i++) idxFloat[i] = i;
    const idxAttr = new THREE.InstancedBufferAttribute(idxFloat, 1);
    idxAttr.setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('aIndex', idxAttr);
    geom.instanceCount = n;

    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: SPLAT_VERT,
      fragmentShader: SPLAT_FRAG,
      uniforms: {
        uTex: { value: tex },
        uViewport: { value: new THREE.Vector2(1280, 720) },
        uFocal: { value: new THREE.Vector2(900, 900) },
        uShow: { value: 0 },
        uNight: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5) },
        uFogColor: { value: new THREE.Vector3(0.6, 0.68, 0.78) },
        uFogDensity: { value: 0.00025 },
        uLinearOut: { value: 1.0 }
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = `Splat_${entry.spec.key}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.visible = false;
    mesh.matrixAutoUpdate = true;
    mesh.onBeforeRender = (rend) => {
      mat.uniforms.uLinearOut.value = rend?.getRenderTarget?.() ? 1.0 : 0.0;
    };

    entry.n = n;
    entry.tex = tex;
    entry.splatGeom = geom;
    entry.idxAttr = idxAttr;
    entry.splatMat = mat;
    entry.splatMesh = mesh;
    entry.workerOrderBuf = new Uint32Array(n);
    entry.splatReady = true;
    entry.loadState = 'ready';
    entry.needsSort = true;
    splatGroup.add(mesh);
  }

  function disposeEntrySplat(entry) {
    if (entry.splatMesh) {
      splatGroup.remove(entry.splatMesh);
      entry.splatMesh.geometry?.dispose?.();
      entry.splatMesh.material?.dispose?.();
      entry.splatMesh = null;
    }
    entry.tex?.dispose?.();
    entry.tex = null;
    entry.splatGeom = null;
    entry.idxAttr = null;
    entry.splatMat = null;
    entry.workerOrderBuf = null;
    entry.splatReady = false;
  }

  function triggerSplatLoad(entry) {
    if (TV_LITE || entry.loadState !== 'idle') return;
    const wk = ensureWorker();
    if (!wk) {
      entry.loadState = 'failed';
      return;
    }
    if (entry.spec.url) {
      entry.loadState = 'loading';
      const absUrl = typeof window !== 'undefined'
        ? new URL(entry.spec.url, window.location.href).href
        : entry.spec.url;
      wk.postMessage({ type: 'load', id: entry.id, url: absUrl });
    } else {
      const bake = extractHeroBakeData(entry.heroRoot, sampleTex);
      if (!bake) {
        entry.loadState = 'failed';
        return;
      }
      entry.loadState = 'loading';
      wk.postMessage(
        {
          type: 'bake',
          id: entry.id,
          triPos: bake.triPos,
          triNrm: bake.triNrm,
          triRgb: bake.triRgb,
          triEmit: bake.triEmit,
          triArea: bake.triArea,
          targetCount: entry.spec.bakeTarget || 36000
        },
        [
          bake.triPos.buffer,
          bake.triNrm.buffer,
          bake.triRgb.buffer,
          bake.triEmit.buffer,
          bake.triArea.buffer
        ]
      );
    }
  }

  function syncHeroBounds(entry) {
    const prevVis = entry.heroRoot.visible;
    const prevMeshVis = entry.meshes.map((m) => m.visible);
    entry.heroRoot.visible = true;
    for (const m of entry.meshes) m.visible = true;
    entry.heroRoot.updateMatrixWorld(true);
    tmpBox.setFromObject(entry.heroRoot);
    entry.heroRoot.visible = prevVis;
    for (let i = 0; i < entry.meshes.length; i++) entry.meshes[i].visible = prevMeshVis[i];

    if (tmpBox.isEmpty()) return false;
    entry.worldBox.copy(tmpBox);
    entry.worldBox.getBoundingSphere(entry.worldSphere);
    entry.worldSphere.radius = Math.max(4, entry.worldSphere.radius * 1.12);
    return true;
  }

  function scanContainer(container) {
    if (!container) return 0;
    container.updateMatrixWorld(true);
    let added = 0;
    container.traverse((obj) => {
      if (entriesByHero.has(obj)) return;
      const box = new THREE.Box3().setFromObject(obj);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const spec = matchHeroSpec(obj, sphere.radius);
      if (!spec) return;

      const meshes = [];
      obj.traverse((ch) => {
        if (ch.isMesh && ch.visible && !ch.userData?.hlPart) {
          ch.userData.lodCollidable = true;
          meshes.push(ch);
        }
      });
      if (meshes.length === 0) return;

      if (!obj.userData.hlBox) obj.userData.hlBox = box.clone();
      obj.userData.lodCollidable = true;
      obj.userData.lodManaged = true;
      const id = `hlod_${nextSeqId++}`;
      const entry = {
        id,
        container,
        heroRoot: obj,
        spec,
        meshes,
        worldBox: box.clone(),
        worldSphere: sphere.clone(),
        lastMatSig: '',
        tier: 'mesh',
        splatAlpha: 0,
        meshVisible: true,
        loadState: 'idle',
        splatReady: false,
        sorting: false,
        needsSort: false,
        lastSortCam: new THREE.Vector3(1e9, 1e9, 1e9),
        lastSortDir: new THREE.Vector3(0, 0, -1),
        n: 0,
        tex: null,
        splatGeom: null,
        idxAttr: null,
        splatMat: null,
        splatMesh: null,
        workerOrderBuf: null,
        lastDist: 0
      };
      entry.worldSphere.radius = Math.max(4, entry.worldSphere.radius * 1.12);
      entriesByHero.set(obj, entry);
      entriesById.set(id, entry);
      added++;
    });
    return added;
  }

  function unregisterRoot(container) {
    if (!container) return;
    for (const [heroObj, entry] of entriesByHero.entries()) {
      if (entry.container === container) {
        if (worker) worker.postMessage({ type: 'drop', id: entry.id });
        disposeEntrySplat(entry);
        for (const m of entry.meshes) m.visible = true;
        entry.heroRoot.visible = true;
        entriesByHero.delete(heroObj);
        entriesById.delete(entry.id);
      }
    }
  }

  function clear() {
    for (const entry of entriesByHero.values()) {
      if (worker) worker.postMessage({ type: 'drop', id: entry.id });
      disposeEntrySplat(entry);
      for (const m of entry.meshes) m.visible = true;
      entry.heroRoot.visible = true;
    }
    entriesByHero.clear();
    entriesById.clear();
    statusCache = {
      enabled: lodEnabled,
      splatsAllowed: !TV_LITE && typeof Worker !== 'undefined',
      heroCount: 0,
      culledCount: 0,
      meshCount: 0,
      splatCount: 0,
      activeSplats: 0,
      activeHero: null
    };
  }

  function setEntryMeshVisible(entry, vis) {
    if (entry.meshVisible === vis && entry.heroRoot.visible === vis) return;
    entry.meshVisible = vis;
    entry.heroRoot.visible = vis;
    for (const m of entry.meshes) m.visible = vis;
  }

  function update(camera, dt, nightBlend, sunDir, fogColor, fogDensity) {
    if (!camera) return;
    camera.updateMatrixWorld();
    projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMatrix);
    camera.getWorldDirection(tmpDirWorld);

    if (renderer) renderer.getDrawingBufferSize(tmpViewport);
    const vpW = Math.max(1, tmpViewport.x);
    const vpH = Math.max(1, tmpViewport.y);
    const fx = 0.5 * vpW * camera.projectionMatrix.elements[0];
    const fy = 0.5 * vpH * camera.projectionMatrix.elements[5];
    if (fogColor) tmpFogLin.copy(fogColor);

    let culledCount = 0;
    let meshCount = 0;
    let splatCount = 0;
    let activeSplats = 0;
    let bestHero = null;
    let bestScore = Infinity;

    for (const entry of entriesByHero.values()) {
      if (!entry.heroRoot.parent) continue;
      entry.heroRoot.updateMatrixWorld(false);
      const e = entry.heroRoot.matrixWorld.elements;
      const sig = `${e[0].toFixed(3)},${e[2].toFixed(3)},${e[5].toFixed(3)},${e[12].toFixed(2)},${e[13].toFixed(2)},${e[14].toFixed(2)}`;
      if (sig !== entry.lastMatSig) {
        entry.lastMatSig = sig;
        syncHeroBounds(entry);
      }

      const dist = entry.worldBox.distanceToPoint(camera.position);
      entry.lastDist = dist;
      const inView = frustum.intersectsSphere(entry.worldSphere);

      if (!lodEnabled) {
        entry.tier = 'mesh';
        entry.splatAlpha = 0;
        if (entry.splatMesh) entry.splatMesh.visible = false;
        setEntryMeshVisible(entry, true);
        meshCount++;
        if (inView && dist < bestScore) {
          bestScore = dist;
          bestHero = { key: entry.spec.key, tier: 'mesh', dist: Math.round(dist), splats: entry.n || 0, inView };
        }
        continue;
      }

      // 3-Tier Decision with Hysteresis: culled -> mesh -> splat
      const enterSplat = entry.spec.splatEnter;
      const exitSplat = enterSplat * HYSTERESIS;
      const enterCull = entry.spec.farDist * (entry.tier === 'culled' ? 0.94 : 1.0);

      let nextTier = entry.tier;
      if (!inView || dist > enterCull) {
        nextTier = 'culled';
      } else if (!TV_LITE && (dist <= enterSplat || (entry.tier === 'splat' && dist <= exitSplat))) {
        nextTier = 'splat';
      } else {
        nextTier = 'mesh';
      }

      // Preload Gaussian Splat Asset when approaching range
      if (!TV_LITE && inView && dist <= enterSplat * PRELOAD_MUL && entry.loadState === 'idle') {
        triggerSplatLoad(entry);
      }

      entry.tier = nextTier;
      if (nextTier === 'culled') {
        entry.splatAlpha = 0;
        if (entry.splatMesh) entry.splatMesh.visible = false;
        setEntryMeshVisible(entry, false);
        culledCount++;
        if (dist < bestScore && !bestHero) {
          bestScore = dist + 10000;
          bestHero = { key: entry.spec.key, tier: 'culled', dist: Math.round(dist), splats: 0, inView };
        }
        continue;
      }

      const targetAlpha = nextTier === 'splat' && entry.splatReady ? 1.0 : 0.0;
      const step = Math.min(1, Math.max(dt, 0.016) * 5.5);
      if (entry.splatAlpha < targetAlpha) entry.splatAlpha = Math.min(targetAlpha, entry.splatAlpha + step);
      else if (entry.splatAlpha > targetAlpha) entry.splatAlpha = Math.max(targetAlpha, entry.splatAlpha - step);

      const showSplat = entry.splatReady && entry.splatAlpha > 0.005;
      const showMesh = !(entry.splatReady && entry.splatAlpha >= 0.48);
      setEntryMeshVisible(entry, showMesh);

      if (nextTier === 'splat' && entry.splatReady && entry.splatAlpha >= 0.88) {
        splatCount++;
        activeSplats += entry.n;
      } else {
        meshCount++;
      }

      if (showSplat && entry.splatMesh && entry.splatMat) {
        entry.heroRoot.matrixWorld.decompose(
          entry.splatMesh.position,
          entry.splatMesh.quaternion,
          entry.splatMesh.scale
        );
        entry.splatMesh.visible = true;
        const u = entry.splatMat.uniforms;
        u.uViewport.value.set(vpW, vpH);
        u.uFocal.value.set(fx, fy);
        u.uShow.value = entry.splatAlpha;
        u.uNight.value = nightBlend;
        if (sunDir) u.uSunDir.value.copy(sunDir).normalize();
        u.uFogColor.value.set(tmpFogLin.r, tmpFogLin.g, tmpFogLin.b);
        u.uFogDensity.value = fogDensity ?? 0.0002;

        // Request async camera-space back-to-front sort when moved/rotated
        if (!entry.sorting && worker && entry.workerOrderBuf) {
          tmpInvWorld.copy(entry.heroRoot.matrixWorld).invert();
          tmpCamLocal.copy(camera.position).applyMatrix4(tmpInvWorld);
          tmpLinMat.setFromMatrix4(tmpInvWorld);
          tmpDirLocal.copy(tmpDirWorld).applyMatrix3(tmpLinMat).normalize();

          const moved = tmpCamLocal.distanceToSquared(entry.lastSortCam) > 2.25;
          const turned = tmpDirLocal.dot(entry.lastSortDir) < 0.9985;
          if (entry.needsSort || moved || turned) {
            entry.needsSort = false;
            entry.sorting = true;
            entry.lastSortCam.copy(tmpCamLocal);
            entry.lastSortDir.copy(tmpDirLocal);
            const buf = entry.workerOrderBuf;
            entry.workerOrderBuf = null;
            worker.postMessage(
              {
                type: 'sort',
                id: entry.id,
                cam: [tmpCamLocal.x, tmpCamLocal.y, tmpCamLocal.z],
                dir: [tmpDirLocal.x, tmpDirLocal.y, tmpDirLocal.z],
                order: buf
              },
              [buf.buffer]
            );
          }
        }
      } else if (entry.splatMesh) {
        entry.splatMesh.visible = false;
      }

      const rank = nextTier === 'splat' ? dist : dist + 200;
      if (rank < bestScore) {
        bestScore = rank;
        const settledSplat = nextTier === 'splat' && entry.splatReady && entry.splatAlpha >= 0.88;
        bestHero = {
          key: entry.spec.key,
          tier: settledSplat ? 'splat' : 'mesh',
          dist: Math.round(dist),
          splats: entry.n || 0,
          inView,
          loading: entry.loadState === 'loading'
        };
      }
    }

    if (!bestHero && entriesByHero.size > 0) {
      let minDist = Infinity;
      let fallback = null;
      for (const entry of entriesByHero.values()) {
        if (entry.lastDist < minDist) {
          minDist = entry.lastDist;
          fallback = entry;
        }
      }
      if (fallback) {
        bestHero = {
          key: fallback.spec.key,
          tier: lodEnabled ? fallback.tier : 'mesh',
          dist: Math.round(fallback.lastDist),
          splats: fallback.n || 0,
          inView: false
        };
      }
    }

    statusCache = {
      enabled: lodEnabled,
      splatsAllowed: !TV_LITE && typeof Worker !== 'undefined',
      heroCount: entriesByHero.size,
      culledCount,
      meshCount,
      splatCount,
      activeSplats,
      activeHero: bestHero
    };
  }

  function setEnabled(flag) {
    lodEnabled = !!flag;
    statusCache.enabled = lodEnabled;
    if (!lodEnabled) {
      for (const entry of entriesByHero.values()) {
        entry.tier = 'mesh';
        entry.splatAlpha = 0;
        if (entry.splatMesh) entry.splatMesh.visible = false;
        setEntryMeshVisible(entry, true);
      }
    }
    return lodEnabled;
  }

  function dispose() {
    clear();
    if (worker) {
      worker.terminate();
      worker = null;
    }
  }

  return {
    splatGroup,
    scanContainer,
    unregisterRoot,
    clear,
    update,
    setEnabled,
    isEnabled: () => lodEnabled,
    getStatus: () => ({
      ...statusCache,
      activeHero: statusCache.activeHero ? { ...statusCache.activeHero } : null,
      entries: Array.from(entriesByHero.values(), (e) => ({
        key: e.spec.key,
        tier: e.tier,
        dist: Math.round(e.lastDist),
        splats: e.n || 0,
        loadState: e.loadState,
        splatAlpha: Number(e.splatAlpha.toFixed(2)),
        splatEnter: e.spec.splatEnter,
        farDist: e.spec.farDist
      }))
    }),
    dispose
  };
}
