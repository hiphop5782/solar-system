// 서울 바탕 지형: 실제 고도(30m)와 OSM 물·숲·큰길로 서울 분지 42×34km 를 한 장으로 깖.
// 청크(GLB)가 올라온 자리는 아래로 숨기고, 그 밖의 산·한강·시가지를 채워 어디서 봐도 지평선이 이어지게 함.
// 좌표는 청크와 같음: 모델 로컬 x=동쪽, y=해발-37m, z=-북쪽.
import * as THREE from 'three';

const BASE = './src/assets/terrain/';
const VERTEX_STEP = 3; // 높이 격자 3칸(90m)마다 꼭짓점
const MAX_RECTS = 48;
const HIDE_DEPTH = 45; // 청크 안쪽 꼭짓점을 이만큼 내림
const DISCARD_INSET = 110; // 청크 가장자리에서 이만큼 안쪽부터는 아예 안 그림

async function loadBitmap(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const blob = await res.blob();
  return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

function bitmapPixels(bmp) {
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, bmp.width, bmp.height).data;
}

const vertexShader = /* glsl */ `
  uniform vec4 uRects[${MAX_RECTS}];
  uniform int uRectCount;
  uniform float uHide;
  varying vec3 vLocal;
  varying vec3 vWorld;
  void main() {
    vec3 p = position;
    for (int i = 0; i < ${MAX_RECTS}; i++) {
      if (i >= uRectCount) break;
      vec4 r = uRects[i];
      if (p.x > r.x && p.x < r.z && p.z > r.y && p.z < r.w) { p.y -= uHide; break; }
    }
    vLocal = p;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  uniform sampler2D uHeight;
  uniform sampler2D uCover;
  uniform vec4 uBounds;      // xMin, yMin(북쪽 좌표 최소), xMax, yMax
  uniform vec2 uHeightTexel;
  uniform float uCell;
  uniform float uBaseElev;
  uniform vec4 uRects[${MAX_RECTS}];
  uniform int uRectCount;
  uniform float uInset;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uGroundColor;
  uniform vec3 uHazeColor;
  uniform float uHazeDensity;
  uniform float uNight;
  varying vec3 vLocal;
  varying vec3 vWorld;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float H(vec2 uv) { return texture2D(uHeight, uv).r; }

  void main() {
    for (int i = 0; i < ${MAX_RECTS}; i++) {
      if (i >= uRectCount) break;
      vec4 r = uRects[i];
      if (vLocal.x > r.x + uInset && vLocal.x < r.z - uInset && vLocal.z > r.y + uInset && vLocal.z < r.w - uInset) discard;
    }
    float bx = vLocal.x;
    float by = -vLocal.z;
    vec2 uv = vec2((bx - uBounds.x) / (uBounds.z - uBounds.x), (uBounds.w - by) / (uBounds.w - uBounds.y));
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;

    // 30m 높이 자료로 결을 살린 법선 (꼭짓점은 90m라 그늘은 텍스처에서)
    float hl = H(uv - vec2(uHeightTexel.x, 0.0));
    float hr = H(uv + vec2(uHeightTexel.x, 0.0));
    float hu = H(uv - vec2(0.0, uHeightTexel.y));
    float hd = H(uv + vec2(0.0, uHeightTexel.y));
    vec3 n = normalize(vec3(-(hr - hl) / (2.0 * uCell), 1.0, -(hd - hu) / (2.0 * uCell)));
    float asl = H(uv);
    float slope = 1.0 - n.y;

    vec3 cover = texture2D(uCover, uv).rgb;
    float water = smoothstep(0.35, 0.65, cover.g);
    float forestMap = smoothstep(0.75, 0.95, cover.r);
    float park = smoothstep(0.35, 0.6, cover.r) * (1.0 - forestMap);
    // 지도에 숲이 빠진 산도 높고 가파르면 숲으로
    float autoForest = smoothstep(70.0, 130.0, asl) * smoothstep(0.03, 0.12, slope);
    float forest = max(forestMap, autoForest);
    float rock = smoothstep(280.0, 420.0, asl) * smoothstep(0.35, 0.6, slope);
    float road = smoothstep(0.25, 0.7, cover.b) * (1.0 - water);

    float dist = length(vWorld - cameraPosition);
    float detail = 1.0 - smoothstep(1500.0, 6000.0, dist);

    // 시가지: 휘어진 큰 블록(골목) 안에 크기 다른 필지·지붕 (멀어지면 평균색으로)
    vec2 wp = vec2(bx, by);
    wp += (vec2(noise(wp / 310.0), noise(wp / 310.0 + 19.0)) - 0.5) * 120.0;
    vec2 sb = wp / 150.0;
    vec2 sbf = fract(sb);
    float sbId = hash(floor(sb));
    float avenue = 1.0 - step(0.05, sbf.x) * step(0.05, sbf.y);
    float lotSize = mix(14.0, 34.0, sbId);
    vec2 lot = wp / lotSize + vec2(hash(floor(sb) + 3.0), 0.0);
    vec2 lf = fract(lot);
    float lotId = hash(floor(lot) + floor(sb) * 7.0);
    float alley = 1.0 - step(0.1, lf.x) * step(0.1, lf.y);
    vec3 roof = mix(vec3(0.42, 0.42, 0.42), vec3(0.58, 0.56, 0.52), lotId);
    roof = mix(roof, vec3(0.70, 0.69, 0.66), step(0.9, lotId));            // 흰 아파트 지붕
    roof = mix(roof, vec3(0.42, 0.50, 0.48), step(0.93, lotId));            // 초록 방수 옥상
    roof = mix(roof, vec3(0.56, 0.40, 0.34), step(0.97, lotId) * step(sbId, 0.5)); // 붉은 기와
    // 해 반대편이 어두운 듯 건물 그늘
    float shade = smoothstep(0.55, 0.95, lf.x) * 0.18 + smoothstep(0.55, 0.95, 1.0 - lf.y) * 0.12;
    vec3 urban = roof * (1.0 - shade);
    urban = mix(urban, vec3(0.30, 0.30, 0.31), alley * 0.8);
    urban = mix(urban, vec3(0.27, 0.27, 0.28), avenue);
    urban = mix(vec3(0.45, 0.45, 0.44), urban, detail);

    float fn = noise(vec2(bx, by) / 60.0) * 0.6 + noise(vec2(bx, by) / 17.0) * 0.4;
    vec3 forestCol = mix(vec3(0.13, 0.25, 0.11), vec3(0.22, 0.35, 0.15), fn);
    vec3 parkCol = mix(vec3(0.33, 0.47, 0.22), vec3(0.42, 0.55, 0.28), fn);
    vec3 rockCol = mix(vec3(0.58, 0.56, 0.52), vec3(0.72, 0.70, 0.66), fn);
    vec3 roadCol = vec3(0.30, 0.30, 0.32);

    vec3 col = urban;
    col = mix(col, parkCol, park);
    col = mix(col, forestCol, forest);
    col = mix(col, rockCol, rock);
    col = mix(col, roadCol, road * (1.0 - forest * 0.7));

    col = pow(col, vec3(2.2)); // 위 색은 화면색 기준 → 선형으로
    float diff = max(dot(n, uSunDir), 0.0);
    vec3 hemi = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5);
    vec3 lit = col * (diff * uSunColor + hemi);

    // 물: 하늘 반사 + 해 반짝임
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(V.y, 0.0), 4.0);
    vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
    float spec = pow(max(dot(R, uSunDir), 0.0), 220.0);
    vec3 waterCol = mix(vec3(0.03, 0.16, 0.32), uSkyColor * 0.8, 0.08 + 0.4 * fres) + uSunColor * spec * 1.4;
    lit = mix(lit, waterCol, water);

    // 밤: 시가지 불빛 점점이, 큰길은 주황 띠
    if (uNight > 0.5) {
      float urbanAmt = (1.0 - forest) * (1.0 - water) * (1.0 - park * 0.8);
      float lights = step(0.86, hash(floor(vec2(bx, by) / 14.0))) * (0.6 + 0.4 * hash(floor(vec2(bx, by) / 14.0) + 7.0));
      lights = mix(0.16, lights, detail);
      vec3 glow = vec3(1.0, 0.78, 0.45) * lights * urbanAmt * 0.9 + vec3(1.0, 0.6, 0.25) * road * 0.8;
      lit += glow;
    }

    float fogD = dist * uHazeDensity;
    float haze = 1.0 - exp(-fogD * fogD);
    gl_FragColor = vec4(mix(lit, uHazeColor, haze), 1.0);
    #include <colorspace_fragment>
  }
`;

export function createSeoulBackdrop() {
  const group = new THREE.Group();
  group.name = 'SeoulBackdropTerrain';
  group.visible = false;
  const rects = new Map(); // id -> [minX, minZ, maxX, maxZ]
  const rectArray = Array.from({ length: MAX_RECTS }, () => new THREE.Vector4(1e9, 1e9, -1e9, -1e9));

  const uniforms = {
    uHeight: { value: null },
    uCover: { value: null },
    uBounds: { value: new THREE.Vector4() },
    uHeightTexel: { value: new THREE.Vector2() },
    uCell: { value: 30 },
    uBaseElev: { value: 37 },
    uRects: { value: rectArray },
    uRectCount: { value: 0 },
    uHide: { value: HIDE_DEPTH },
    uInset: { value: DISCARD_INSET },
    uSunDir: { value: new THREE.Vector3(0.36, 0.86, 0.29).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.96, 0.88) },
    uSkyColor: { value: new THREE.Color(0.55, 0.72, 0.9) },
    uGroundColor: { value: new THREE.Color(0.3, 0.28, 0.24) },
    uHazeColor: { value: new THREE.Color(0x9fc9e6) },
    uHazeDensity: { value: 0.00011 },
    uNight: { value: 0 }
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader });

  let mesh = null;
  let meta = null;
  let loading = null;

  function heightAt(data, nx, i, j) {
    const k = (j * nx + i) * 4;
    return ((data[k] << 8) | data[k + 1]) / meta.heightScale - meta.heightOffset;
  }

  async function load() {
    meta = await (await fetch(`${BASE}seoul-terrain.json?v=1`)).json();
    const [hBmp, cBmp] = await Promise.all([
      loadBitmap(`${BASE}seoul-height.png?v=1`),
      loadBitmap(`${BASE}seoul-cover.png?v=1`)
    ]);
    const [nx, ny] = meta.heightSize;
    const px = bitmapPixels(hBmp);
    hBmp.close?.();

    // 높이 텍스처(반정밀 부동소수, 선형 보간) — 해발 그대로
    const half = new Uint16Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) half[j * nx + i] = THREE.DataUtils.toHalfFloat(heightAt(px, nx, i, j));
    }
    const hTex = new THREE.DataTexture(half, nx, ny, THREE.RedFormat, THREE.HalfFloatType);
    hTex.magFilter = THREE.LinearFilter;
    hTex.minFilter = THREE.LinearFilter;
    hTex.wrapS = hTex.wrapT = THREE.ClampToEdgeWrapping;
    hTex.needsUpdate = true;

    const cTex = new THREE.Texture(cBmp);
    cTex.flipY = false;
    cTex.colorSpace = THREE.NoColorSpace;
    cTex.generateMipmaps = true;
    cTex.minFilter = THREE.LinearMipmapLinearFilter;
    cTex.magFilter = THREE.LinearFilter;
    cTex.anisotropy = 4;
    cTex.needsUpdate = true;

    uniforms.uHeight.value = hTex;
    uniforms.uCover.value = cTex;
    uniforms.uBounds.value.set(meta.xMin, meta.yMin, meta.xMax, meta.yMax);
    uniforms.uHeightTexel.value.set(1 / (nx - 1), 1 / (ny - 1));
    uniforms.uCell.value = meta.heightCell;
    uniforms.uBaseElev.value = meta.baseElev;

    // 꼭짓점 격자 (90m)
    const gx = Math.floor((nx - 1) / VERTEX_STEP) + 1;
    const gy = Math.floor((ny - 1) / VERTEX_STEP) + 1;
    const pos = new Float32Array(gx * gy * 3);
    let p = 0;
    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        const si = Math.min(nx - 1, i * VERTEX_STEP);
        const sj = Math.min(ny - 1, j * VERTEX_STEP);
        pos[p++] = meta.xMin + si * meta.heightCell;
        pos[p++] = heightAt(px, nx, si, sj) - meta.baseElev;
        pos[p++] = -(meta.yMax - sj * meta.heightCell);
      }
    }
    const idx = new Uint32Array((gx - 1) * (gy - 1) * 6);
    let q = 0;
    for (let j = 0; j < gy - 1; j++) {
      for (let i = 0; i < gx - 1; i++) {
        const a = j * gx + i;
        const b = a + 1;
        const c = a + gx;
        const d = c + 1;
        idx[q++] = a; idx[q++] = c; idx[q++] = b;
        idx[q++] = b; idx[q++] = c; idx[q++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    mesh = new THREE.Mesh(geo, material);
    mesh.name = 'SeoulBackdropTerrainMesh';
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    // 도시 장면의 안개 색·짙기를 그대로 따라감 (청크와 같은 공기)
    mesh.onBeforeRender = (renderer, scene) => {
      const fog = scene.fog;
      if (fog && fog.isFogExp2) {
        uniforms.uHazeColor.value.copy(fog.color);
        uniforms.uHazeDensity.value = fog.density;
      }
    };
    group.add(mesh);
  }

  function syncRects() {
    let i = 0;
    for (const r of rects.values()) {
      if (i >= MAX_RECTS) break;
      rectArray[i++].set(r[0], r[1], r[2], r[3]);
    }
    uniforms.uRectCount.value = i;
  }

  return {
    group,
    // 기준 모델(남산 GLB)과 같은 변환으로 맞추고 보이기
    attach(refModel) {
      group.position.copy(refModel.position);
      group.scale.copy(refModel.scale);
      group.visible = true;
      if (!loading) loading = load().catch((err) => console.warn('[seoul-terrain]', err));
    },
    hide() {
      group.visible = false;
      rects.clear();
      syncRects();
    },
    // 청크의 지형(이름에 Terrain) 직사각형을 받아 그 자리는 숨김
    addChunk(id, model) {
      model.updateMatrixWorld(true);
      const modelInv = model.matrixWorld.clone().invert();
      let found = false;
      const box = new THREE.Box3();
      model.traverse((o) => {
        if (!o.isMesh || !/Terrain/.test(o.name)) return;
        o.geometry.computeBoundingBox();
        // geometry-local → model-local 좌표계로 변환 (청크에 회전·스케일 있어도 정확)
        const relMat = modelInv.clone().multiply(o.matrixWorld);
        const bb = o.geometry.boundingBox.clone();
        bb.applyMatrix4(relMat);
        if (!found) box.copy(bb);
        else box.union(bb);
        found = true;
      });
      if (!found) return;
      rects.set(id, [box.min.x, box.min.z, box.max.x, box.max.z]);
      syncRects();
    },
    removeChunk(id) {
      if (rects.delete(id)) syncRects();
    },
    setTime(mode) {
      const night = mode === 'night';
      uniforms.uNight.value = night ? 1 : 0;
      if (night) {
        uniforms.uSunDir.value.set(-0.3, 0.6, 0.35).normalize();
        uniforms.uSunColor.value.setRGB(0.05, 0.065, 0.12);
        uniforms.uSkyColor.value.setRGB(0.02, 0.03, 0.06);
        uniforms.uGroundColor.value.setRGB(0.03, 0.03, 0.05);
      } else {
        uniforms.uSunDir.value.set(0.36, 0.86, 0.29).normalize();
        uniforms.uSunColor.value.setRGB(1.0, 0.96, 0.88);
        uniforms.uSkyColor.value.setRGB(0.55, 0.72, 0.9);
        uniforms.uGroundColor.value.setRGB(0.3, 0.28, 0.24);
      }
    },
    isReady: () => !!mesh
  };
}
