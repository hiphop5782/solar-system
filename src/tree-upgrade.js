// 고정밀 수목 업그레이드 시스템:
// 1) 절차적 4-분할 식물 아틀라스(활엽수 잎단 · 다변형 활엽/단풍잎 · 적송 솔잎다발 · 수피 껍질) + 수피 범프맵 + 화강석·주철 보호판 텍스처
// 2) 다분지 수피 줄기 + 내부 차광 코어 + 구면 외향 노멀을 가진 곡면 잎카드 클러스터 (로우폴리 구체/납작 원반/베이지 원뿔 전면 대체)
// 3) GLB 청크/랜드마크(_TreeTrunks, _TreeCanopies, ForestMerged, WestBaekbeom_Trees) 자동 추출·치환 + 광화문 광장/가로수 보호틀 설치
import { LITE as TV_LITE, liteNoise, LITE_NOISE_GLSL } from './tv-lite.js?v=374';
import * as THREE from 'three';

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedAtlasTex = null;
let cachedBarkBumpTex = null;
let cachedPitTex = null;
let cachedForestMat = null;
let cachedHeroMat = null;
let cachedPitMat = null;
let cachedTemplates = null;
let cachedDioramaDepthMat = null;
let cachedEnvUniforms = null;

// 아틀라스 4-타일 배치 (Three.js 표준 UV V=[0..1], canvas top=y0 -> v=1):
//   Top-Left  u:[0.00..0.50], v:[0.50..1.00] -> 활엽수(느티·은행·참나무) 톱니 잎뭉치
//   Top-Right u:[0.50..1.00], v:[0.50..1.00] -> 밝은 활엽 잔가지 + 단풍/황엽 변주용 잎뭉치
//   Bot-Left  u:[0.00..0.50], v:[0.00..0.50] -> 적송/전나무 솔잎 부채꼴 다발
//   Bot-Right u:[0.50..1.00], v:[0.00..0.50] -> 수피(줄기·가지) 균열 껍질 (완전 불투명 alpha=255)
export function getBotanicalAtlasTexture() {
  if (cachedAtlasTex) return cachedAtlasTex;
  const W = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = W;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, W);

  // 1) Bot-Right (x:256..512, y:256..512): 수피 텍스처 (완전 불투명 채움으로 Mipmap 경계 알파 누수 방지)
  {
    const r = mulberry32(4101);
    g.fillStyle = '#523c2c';
    g.fillRect(256, 256, 256, 256);
    for (let i = 0; i < 420; i++) {
      const bx = 258 + r() * 252;
      const by = 256 + r() * 256;
      const bh = 18 + r() * 68;
      const bw = 2 + r() * 6;
      const warm = r();
      g.fillStyle = warm > 0.65 ? '#755139' : warm > 0.3 ? '#3c2a1e' : '#5f4734';
      g.fillRect(bx, by, bw, Math.min(bh, 512 - by));
      if (by + bh > 512) g.fillRect(bx, 256, bw, by + bh - 512);
    }
    for (let i = 0; i < 180; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(26,18,12,0.45)' : 'rgba(138,104,74,0.30)';
      g.fillRect(258 + r() * 250, 258 + r() * 250, 1.5, 10 + r() * 34);
    }
  }

  // 공용 활엽수 가지+잎 클러스터 그리기 (중심부는 완전히 불투명 코어를 먼저 채워 시선 관통 방지)
  const drawLeafTile = (ox, oy, seed, density, leafScale, warmRatio) => {
    const r = mulberry32(seed);
    const cx = ox + 128;
    const cy = oy + 128;
    const hubGrd = g.createRadialGradient(cx, cy, 4, cx, cy, 34);
    hubGrd.addColorStop(0, 'rgba(30,54,23,1)');
    hubGrd.addColorStop(0.75, 'rgba(36,64,27,1)');
    hubGrd.addColorStop(1, 'rgba(36,64,27,0)');
    g.fillStyle = hubGrd;
    g.beginPath();
    g.arc(cx, cy, 34, 0, Math.PI * 2);
    g.fill();

    // 중앙 잔가지
    g.strokeStyle = '#3f2f21';
    g.lineCap = 'round';
    for (let b = 0; b < 7; b++) {
      const ang = (b / 7) * Math.PI * 2 + r() * 0.4;
      const len = 46 + r() * 54;
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(cx, cy);
      const mx = cx + Math.cos(ang + 0.15) * (len * 0.55);
      const my = cy + Math.sin(ang + 0.15) * (len * 0.55);
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len;
      g.quadraticCurveTo(mx, my, ex, ey);
      g.stroke();
    }

    // 다층 겹친 잎사귀: 어두운 속잎 -> 중간잎 -> 밝은 햇빛 끝잎
    for (let i = 0; i < density; i++) {
      const layer = i / density;
      const radMax = 24 + Math.pow(layer, 0.72) * 88;
      const ang = r() * Math.PI * 2;
      const rad = Math.sqrt(r()) * radMax;
      const lx = THREE.MathUtils.clamp(cx + Math.cos(ang) * rad, ox + 16, ox + 240);
      const ly = THREE.MathUtils.clamp(cy + Math.sin(ang) * rad, oy + 16, oy + 240);
      const lw = (6.5 + r() * 5.8) * leafScale;
      const lh = (3.6 + r() * 3.0) * leafScale;
      const rot = ang + (r() - 0.5) * 1.4;
      const edgeLight = THREE.MathUtils.clamp(rad / 110, 0, 1);
      const shade = 0.54 + 0.48 * (0.45 * layer + 0.55 * edgeLight) + (r() - 0.5) * 0.18;
      const isWarm = r() < warmRatio;
      const cr = Math.round(THREE.MathUtils.clamp((isWarm ? 104 : 68) * shade + (r() - 0.5) * 14, 24, 176));
      const cg = Math.round(THREE.MathUtils.clamp((isWarm ? 120 : 106) * shade + (r() - 0.5) * 16, 36, 182));
      const cb = Math.round(THREE.MathUtils.clamp((isWarm ? 54 : 52) * shade + (r() - 0.5) * 10, 18, 98));

      g.save();
      g.translate(lx, ly);
      g.rotate(rot);
      g.fillStyle = `rgb(${cr},${cg},${cb})`;
      g.beginPath();
      g.moveTo(-lw * 0.55, 0);
      g.quadraticCurveTo(-lw * 0.1, -lh * 0.9, lw * 0.6, 0);
      g.quadraticCurveTo(-lw * 0.1, lh * 0.9, -lw * 0.55, 0);
      g.fill();
      g.strokeStyle = `rgba(${Math.min(206, cr + 28)},${Math.min(212, cg + 30)},${Math.min(132, cb + 16)},0.45)`;
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(-lw * 0.45, 0);
      g.lineTo(lw * 0.42, 0);
      g.stroke();
      g.restore();
    }
  };

  // 2) Top-Left (x:0..256, y:0..256): 주력 활엽수 잎뭉치
  drawLeafTile(0, 0, 7711, 380, 1.02, 0.25);
  // 3) Top-Right (x:256..512, y:0..256): 은행·단풍·신록 변주용 활엽 잎뭉치
  drawLeafTile(256, 0, 8823, 360, 1.08, 0.62);

  // 4) Bot-Left (x:0..256, y:256..512): 적송/전나무 솔잎 부채꼴 다발
  {
    const r = mulberry32(9917);
    const ox = 0, oy = 256;
    const cx = ox + 128, cy = oy + 128;
    const hubGrd = g.createRadialGradient(cx, cy, 4, cx, cy, 30);
    hubGrd.addColorStop(0, 'rgba(22,44,20,1)');
    hubGrd.addColorStop(0.75, 'rgba(28,54,24,1)');
    hubGrd.addColorStop(1, 'rgba(28,54,24,0)');
    g.fillStyle = hubGrd;
    g.beginPath();
    g.arc(cx, cy, 30, 0, Math.PI * 2);
    g.fill();

    // 솔잎 다발 중앙 적갈색 소나무 가지
    g.strokeStyle = '#6f4026';
    g.lineCap = 'round';
    for (let b = 0; b < 8; b++) {
      const ang = (b / 8) * Math.PI * 2 + (r() - 0.5) * 0.35;
      const len = 36 + r() * 44;
      g.lineWidth = 3.0;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      g.stroke();
    }
    // 솔잎 바늘 다발 (~1,710개 바늘)
    for (let f = 0; f < 190; f++) {
      const layer = f / 190;
      const baseAng = r() * Math.PI * 2;
      const dist = Math.sqrt(r()) * (18 + Math.pow(layer, 0.78) * 78);
      const px = THREE.MathUtils.clamp(cx + Math.cos(baseAng) * dist, ox + 18, ox + 238);
      const py = THREE.MathUtils.clamp(cy + Math.sin(baseAng) * dist, oy + 18, oy + 238);
      const shade = 0.50 + 0.52 * layer + (r() - 0.5) * 0.16;
      const cr = Math.round(THREE.MathUtils.clamp(44 * shade, 14, 98));
      const cg = Math.round(THREE.MathUtils.clamp(82 * shade, 28, 146));
      const cb = Math.round(THREE.MathUtils.clamp(40 * shade, 14, 84));
      g.strokeStyle = `rgb(${cr},${cg},${cb})`;
      g.lineWidth = 1.7;
      for (let n = -4; n <= 4; n++) {
        const na = baseAng + n * 0.23 + (r() - 0.5) * 0.08;
        const nLen = 13 + r() * 14;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(
          THREE.MathUtils.clamp(px + Math.cos(na) * nLen, ox + 12, ox + 244),
          THREE.MathUtils.clamp(py + Math.sin(na) * nLen, oy + 12, oy + 244)
        );
        g.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.userData.sharedTex = true;
  tex.needsUpdate = true;
  cachedAtlasTex = tex;
  return tex;
}

export function getBarkBumpTexture() {
  if (cachedBarkBumpTex) return cachedBarkBumpTex;
  const r = mulberry32(319);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  // 잎 타일은 은은한 요철, Bot-Right(x>=128, y>=128)는 깊은 수직 수피 주름
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 320; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(225,225,225,0.22)' : 'rgba(35,35,35,0.24)';
    g.fillRect(r() * 256, r() * 128, 3, 2);
  }
  g.fillStyle = '#787878';
  g.fillRect(128, 128, 128, 128);
  for (let i = 0; i < 240; i++) {
    g.fillStyle = r() > 0.45 ? '#bebebe' : '#2c2c2c';
    g.fillRect(129 + r() * 124, 128 + r() * 126, 1.5 + r() * 2, 10 + r() * 28);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.userData.sharedTex = true;
  tex.needsUpdate = true;
  cachedBarkBumpTex = tex;
  return tex;
}

export function getTreePitTexture() {
  if (cachedPitTex) return cachedPitTex;
  const r = mulberry32(502);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  // 어두운 화강석 경계 테두리
  g.fillStyle = '#62615e';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    g.fillRect(r() * 256, r() * 256, 2, 2);
  }
  // 내부 주철 보호판
  g.fillStyle = '#33363b';
  g.fillRect(22, 22, 212, 212);
  g.strokeStyle = '#1d1f23';
  g.lineWidth = 4;
  for (const rad of [46, 66, 86, 104]) {
    g.beginPath();
    g.arc(128, 128, rad, 0, Math.PI * 2);
    g.stroke();
  }
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(128 + Math.cos(ang) * 38, 128 + Math.sin(ang) * 38);
    g.lineTo(128 + Math.cos(ang) * 106, 128 + Math.sin(ang) * 106);
    g.stroke();
  }
  // 가운데 흙/멀칭 개구부
  const grd = g.createRadialGradient(128, 128, 8, 128, 128, 42);
  grd.addColorStop(0, '#2a2018');
  grd.addColorStop(1, '#3d3024');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(128, 128, 40, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.userData.sharedTex = true;
  tex.needsUpdate = true;
  cachedPitTex = tex;
  return tex;
}

const BOTANICAL_NOISE_GLSL = `
  float _bHash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  ${TV_LITE ? `${LITE_NOISE_GLSL}
  float _bNoise2(vec2 p) { return liteNoise2(p); }` : `
  float _bNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(_bHash2(i), _bHash2(i + vec2(1.0, 0.0)), u.x),
      mix(_bHash2(i + vec2(0.0, 1.0)), _bHash2(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  `}
  float _bDioramaRad(vec2 xz, vec2 center, vec2 halfExt) {
    vec2 rel = (xz - center) / max(vec2(50.0), halfExt);
    float ar = max(halfExt.x, halfExt.y) / max(1.0, min(halfExt.x, halfExt.y));
    float l2 = length(rel);
    float l4 = pow(pow(abs(rel.x), 4.0) + pow(abs(rel.y), 4.0) + 1e-6, 0.25);
    float n = (_bNoise2(xz * 0.0038) - 0.5) * 0.03;
    return mix(l2, l4, smoothstep(1.25, 1.85, ar)) + n;
  }
`;

export function patchBotanicalMaterial(mat, envUniforms, opts = {}) {
  if (!mat || !envUniforms || mat.userData?.botanicalPatched) return mat;
  const cutR = Number.isFinite(opts.cutR) ? opts.cutR : 0.87;
  const swayAmp = opts.swayAmp ?? 0.11;
  mat.userData = { ...(mat.userData || {}), botanicalPatched: true, sharedMat: true };
  mat.customProgramCacheKey = () => `botanical-foliage-v2:${cutR.toFixed(2)}:${swayAmp.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCityTime = envUniforms.uCityTime;
    if (TV_LITE) shader.uniforms.uLiteNoise = liteNoise;
    shader.uniforms.uCityNight = envUniforms.uCityNight;
    shader.uniforms.uSunDir = envUniforms.uSunDir;
    shader.uniforms.uDioramaCenter = envUniforms.uDioramaCenter;
    shader.uniforms.uDioramaHalf = envUniforms.uDioramaHalf;
    shader.uniforms.uCircularMask = envUniforms.uCircularMask;
    shader.uniforms.uIsOceanHorizon = envUniforms.uIsOceanHorizon;

    shader.vertexShader = `
      uniform float uCityTime;
      varying vec3 vBotWorldPos;
      varying vec3 vBotWorldNorm;
      varying float vBotHeight;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vBotHeight = position.y;
      vec4 _bw0 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        _bw0 = instanceMatrix * _bw0;
      #endif
      _bw0 = modelMatrix * _bw0;
      float _swayMask = smoothstep(2.1, 7.2, position.y);
      float _ph = _bw0.x * 0.21 + _bw0.z * 0.27;
      transformed.x += sin(uCityTime * 1.45 + _ph) * ${swayAmp.toFixed(3)} * _swayMask;
      transformed.z += cos(uCityTime * 1.15 + _ph * 1.37) * ${(swayAmp * 0.82).toFixed(3)} * _swayMask;

      vec3 _on = objectNormal;
      #ifdef USE_INSTANCING
        _on = mat3(instanceMatrix) * _on;
      #endif
      vec3 _wn = mat3(modelMatrix) * _on;
      vBotWorldNorm = length(_wn) > 1e-4 ? normalize(_wn) : vec3(0.0, 1.0, 0.0);
    `).replace('#include <project_vertex>', `
      vec4 _bw1 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        _bw1 = instanceMatrix * _bw1;
      #endif
      _bw1 = modelMatrix * _bw1;
      vBotWorldPos = _bw1.xyz;
      vec4 mvPosition = viewMatrix * _bw1;
      gl_Position = projectionMatrix * mvPosition;
    `);

    shader.fragmentShader = `
      uniform float uCityNight;
      uniform vec3 uSunDir;
      uniform vec2 uDioramaCenter;
      uniform vec2 uDioramaHalf;
      uniform float uCircularMask;
      uniform float uIsOceanHorizon;
      varying vec3 vBotWorldPos;
      varying vec3 vBotWorldNorm;
      varying float vBotHeight;
      ${BOTANICAL_NOISE_GLSL}
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      if (uCircularMask > 0.5 && _bDioramaRad(vBotWorldPos.xz, uDioramaCenter, uDioramaHalf) > mix(${cutR.toFixed(2)}, 0.67, uIsOceanHorizon)) discard;
      float _trHash = _bHash2(floor(vBotWorldPos.xz / 9.0));
      float _canopyTop = smoothstep(-0.25, 0.85, vBotWorldNorm.y);
      vec3 _speciesTone = mix(vec3(0.90, 0.96, 0.88), vec3(1.06, 0.98, 0.86), _trHash);
      diffuseColor.rgb *= _speciesTone * mix(0.76, 1.12, _canopyTop * 0.72 + 0.28);
      vec3 _vToCam = normalize(cameraPosition - vBotWorldPos);
      float _backLit = pow(max(0.0, dot(-_vToCam, normalize(uSunDir))), 3.0);
      float _leafMask = smoothstep(2.2, 6.8, vBotHeight);
      diffuseColor.rgb += vec3(0.055, 0.085, 0.022) * _backLit * _leafMask * (1.0 - uCityNight * 0.9);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.24, 0.28, 0.36), smoothstep(0.30, 0.90, uCityNight));
    `);
  };
  mat.needsUpdate = true;
  return mat;
}

export function getBotanicalMaterials(envUniforms = null) {
  if (!cachedForestMat) {
    const map = getBotanicalAtlasTexture();
    const bumpMap = getBarkBumpTexture();
    cachedForestMat = new THREE.MeshStandardMaterial({
      name: 'SeoulMountainForestMat',
      map,
      bumpMap,
      bumpScale: 0.26,
      alphaTest: 0.26,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0
    });
    cachedForestMat.userData.sharedMat = true;

    cachedHeroMat = new THREE.MeshStandardMaterial({
      name: 'UrbanBotanicalTreeMat',
      map,
      bumpMap,
      bumpScale: 0.30,
      alphaTest: 0.26,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0
    });
    cachedHeroMat.userData.sharedMat = true;

    cachedPitMat = new THREE.MeshStandardMaterial({
      name: 'UrbanTreePitMat',
      map: getTreePitTexture(),
      roughness: 0.90,
      metalness: 0.14,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
    });
    cachedPitMat.userData.sharedMat = true;
  }
  if (envUniforms) {
    cachedEnvUniforms = envUniforms;
    patchBotanicalMaterial(cachedForestMat, envUniforms, { cutR: 0.87, swayAmp: 0.10 });
    patchBotanicalMaterial(cachedHeroMat, envUniforms, { cutR: 0.88, swayAmp: 0.12 });
  }
  return { forestMat: cachedForestMat, heroMat: cachedHeroMat, pitMat: cachedPitMat };
}

export function getBotanicalDepthMaterial(envUniforms = null) {
  const eu = envUniforms || cachedEnvUniforms;
  if (cachedDioramaDepthMat) {
    if (eu && !cachedDioramaDepthMat.userData?.patchedWithUniforms) {
      cachedDioramaDepthMat = null;
    } else {
      return cachedDioramaDepthMat;
    }
  }
  const map = getBotanicalAtlasTexture();
  const dm = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map,
    alphaTest: 0.26
  });
  dm.side = THREE.DoubleSide;
  if (eu) {
    dm.userData = { ...(dm.userData || {}), patchedWithUniforms: true };
    dm.customProgramCacheKey = () => 'botanical-diorama-depth-v1';
    dm.onBeforeCompile = (shader) => {
      shader.uniforms.uDioramaCenter = eu.uDioramaCenter;
      shader.uniforms.uDioramaHalf = eu.uDioramaHalf;
      shader.uniforms.uCircularMask = eu.uCircularMask;
      shader.uniforms.uIsOceanHorizon = eu.uIsOceanHorizon;
      shader.vertexShader = 'varying vec3 vBotDepthW;\n' + shader.vertexShader.replace('#include <project_vertex>', `
        vec4 _bdw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _bdw = instanceMatrix * _bdw;
        #endif
        _bdw = modelMatrix * _bdw;
        vBotDepthW = _bdw.xyz;
        vec4 mvPosition = viewMatrix * _bdw;
        gl_Position = projectionMatrix * mvPosition;
      `);
      shader.fragmentShader = `
        uniform vec2 uDioramaCenter;
        uniform vec2 uDioramaHalf;
        uniform float uCircularMask;
        uniform float uIsOceanHorizon;
        varying vec3 vBotDepthW;
        ${BOTANICAL_NOISE_GLSL}
      ` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        if (uCircularMask > 0.5 && _bDioramaRad(vBotDepthW.xz, uDioramaCenter, uDioramaHalf) > mix(0.87, 0.67, uIsOceanHorizon)) discard;
      `);
    };
  }
  cachedDioramaDepthMat = dm;
  return dm;
}

const TILE_UV = {
  leafA: [0.02, 0.52, 0.48, 0.98],
  leafB: [0.52, 0.52, 0.98, 0.98],
  pine: [0.02, 0.02, 0.48, 0.48],
  bark: [0.56, 0.06, 0.94, 0.44]
};

function mergeAtlasParts(parts) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const p of parts) {
    totalVerts += p.pos.length / 3;
    totalIdx += p.idx.length;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const col = new Float32Array(totalVerts * 3);
  const idx = new Uint32Array(totalIdx);
  let vp = 0, up = 0, ip = 0, base = 0;
  for (const p of parts) {
    pos.set(p.pos, vp);
    norm.set(p.norm, vp);
    col.set(p.col, vp);
    uv.set(p.uv, up);
    for (let k = 0; k < p.idx.length; k++) idx[ip + k] = p.idx[k] + base;
    vp += p.pos.length;
    up += p.uv.length;
    ip += p.idx.length;
    base += p.pos.length / 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

function makeBranchPart(p0, p1, r0, r1, segs, colorHex0, colorHex1) {
  const [u0, v0, u1, v1] = TILE_UV.bark;
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = Math.max(0.05, dir.length());
  dir.divideScalar(len);
  const up = Math.abs(dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const ax = new THREE.Vector3().crossVectors(up, dir).normalize();
  const az = new THREE.Vector3().crossVectors(dir, ax).normalize();
  const c0 = new THREE.Color(colorHex0);
  const c1 = new THREE.Color(colorHex1);

  const pos = [], norm = [], uv = [], col = [], idx = [];
  for (let ring = 0; ring <= 1; ring++) {
    const o = ring === 0 ? p0 : p1;
    const r = ring === 0 ? r0 : r1;
    const c = ring === 0 ? c0 : c1;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = ax.x * ca + az.x * sa;
      const ny = ax.y * ca + az.y * sa;
      const nz = ax.z * ca + az.z * sa;
      pos.push(o.x + nx * r, o.y + ny * r, o.z + nz * r);
      norm.push(nx, ny, nz);
      uv.push(u0 + (u1 - u0) * (s / segs), v0 + (v1 - v0) * ring);
      col.push(c.r, c.g, c.b);
    }
  }
  const stride = segs + 1;
  for (let s = 0; s < segs; s++) {
    const a = s, b = s + 1, cc = stride + s + 1, d = stride + s;
    idx.push(a, b, cc, a, cc, d);
  }
  return {
    pos: new Float32Array(pos),
    norm: new Float32Array(norm),
    uv: new Float32Array(uv),
    col: new Float32Array(col),
    idx: new Uint32Array(idx)
  };
}

// 수관 내부 불투명 어두운 코어: 잎 타일 중앙 불투명 반경(r<=0.05)에만 UV 샘플 → 구멍 없이 풍성한 볼륨
function makeFoliageCore(cx, cy, cz, rx, ry, rz, tileKey, colorHex) {
  const [u0, v0, u1, v1] = TILE_UV[tileKey];
  const uc = (u0 + u1) * 0.5;
  const vc = (v0 + v1) * 0.5;
  const ug = (u1 - u0) * 0.10;
  const vg = (v1 - v0) * 0.10;
  const raw = new THREE.IcosahedronGeometry(1, 1);
  const pAttr = raw.getAttribute('position');
  const pos = new Float32Array(pAttr.count * 3);
  const norm = new Float32Array(pAttr.count * 3);
  const uv = new Float32Array(pAttr.count * 2);
  const col = new Float32Array(pAttr.count * 3);
  const idx = new Uint32Array(pAttr.count);
  const baseC = new THREE.Color(colorHex);
  const nTmp = new THREE.Vector3();
  for (let i = 0; i < pAttr.count; i++) {
    const x = pAttr.getX(i), y = pAttr.getY(i), z = pAttr.getZ(i);
    pos[i * 3] = cx + x * rx;
    pos[i * 3 + 1] = cy + y * ry;
    pos[i * 3 + 2] = cz + z * rz;
    nTmp.set(x, y * 0.8 + 0.35, z).normalize();
    norm[i * 3] = nTmp.x;
    norm[i * 3 + 1] = nTmp.y;
    norm[i * 3 + 2] = nTmp.z;
    uv[i * 2] = uc + x * ug;
    uv[i * 2 + 1] = vc + y * vg;
    const ao = 0.65 + THREE.MathUtils.clamp((y + 1) * 0.18, 0, 0.32);
    col[i * 3] = baseC.r * ao;
    col[i * 3 + 1] = baseC.g * ao;
    col[i * 3 + 2] = baseC.b * ao;
    idx[i] = i;
  }
  raw.dispose();
  return { pos, norm, uv, col, idx };
}

// 3D 굽은 나뭇잎 스프레이 (3x3 돔 패치 + 구면 외향 노멀)
function makeCurvedSpray(center, crownCenter, width, height, yaw, pitch, roll, dome, tileKey, tintHex = 0xffffff, randRot = 0) {
  const [u0, v0, u1, v1] = TILE_UV[tileKey];
  const eul = new THREE.Euler(pitch, yaw, roll, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(eul);
  const vPos = new THREE.Vector3();
  const nDir = new THREE.Vector3();
  const cTmp = new THREE.Color(tintHex);

  const pos = [], norm = [], uv = [], col = [];
  const cs = Math.cos(randRot), sn = Math.sin(randRot);
  for (let j = 0; j < 3; j++) {
    const vj = j / 2;
    const ly = (vj - 0.5) * height;
    for (let i = 0; i < 3; i++) {
      const ui = i / 2;
      const lx = (ui - 0.5) * width;
      const edgeD2 = ((ui - 0.5) * 2) ** 2 + ((vj - 0.5) * 2) ** 2;
      const lz = (1 - Math.min(1, edgeD2 * 0.5)) * dome;
      vPos.set(lx, ly, lz).applyQuaternion(q).add(center);
      pos.push(vPos.x, vPos.y, vPos.z);

      nDir.subVectors(vPos, crownCenter);
      nDir.y = nDir.y * 0.9 + 0.65;
      if (nDir.lengthSq() < 1e-4) nDir.set(0, 1, 0);
      nDir.normalize();
      norm.push(nDir.x, nDir.y, nDir.z);

      const du = ui - 0.5, dv = vj - 0.5;
      const ru = THREE.MathUtils.clamp(0.5 + du * cs - dv * sn, 0.02, 0.98);
      const rv = THREE.MathUtils.clamp(0.5 + du * sn + dv * cs, 0.02, 0.98);
      uv.push(u0 + (u1 - u0) * ru, v0 + (v1 - v0) * rv);

      const tipAO = THREE.MathUtils.clamp(0.72 + nDir.y * 0.25 + 0.14 * Math.min(1.2, vPos.distanceTo(crownCenter) / 2.2), 0.62, 1.14);
      col.push(cTmp.r * tipAO, cTmp.g * tipAO, cTmp.b * tipAO);
    }
  }
  const idx = new Uint32Array([
    0, 1, 4, 0, 4, 3,
    1, 2, 5, 1, 5, 4,
    3, 4, 7, 3, 7, 6,
    4, 5, 8, 4, 8, 7
  ]);
  return {
    pos: new Float32Array(pos),
    norm: new Float32Array(norm),
    uv: new Float32Array(uv),
    col: new Float32Array(col),
    idx
  };
}

// 1) 도시 가로수 / 느티나무 / 은행나무 (굵고 갈라진 수피 + 28장 곡면 잎스프레이 + 내부 코어)
function buildUrbanBroadleafTemplate(seed, tileKey = 'leafA', crownTint = 0xffffff) {
  const r = mulberry32(seed);
  const parts = [];
  const leanX = (r() - 0.5) * 0.34;
  const leanZ = (r() - 0.5) * 0.34;
  const rootTop = new THREE.Vector3(leanX * 0.3, 0.95, leanZ * 0.3);
  const fork = new THREE.Vector3(leanX, 2.35, leanZ);
  parts.push(makeBranchPart(new THREE.Vector3(0, -0.25, 0), rootTop, 0.32, 0.21, 6, 0xc2b8ae, 0xd8cfc4));
  parts.push(makeBranchPart(rootTop, fork, 0.21, 0.15, 6, 0xd8cfc4, 0xe5ded4));

  const crownC = new THREE.Vector3(leanX * 0.9, 4.7, leanZ * 0.9);
  const lobeCenters = [];
  for (let b = 0; b < 5; b++) {
    const ang = (b / 5) * Math.PI * 2 + r() * 0.55;
    const reach = 1.15 + r() * 0.55;
    const tipY = 3.9 + r() * 1.35;
    const tip = new THREE.Vector3(fork.x + Math.cos(ang) * reach, tipY, fork.z + Math.sin(ang) * reach);
    parts.push(makeBranchPart(fork, tip, 0.12, 0.055, 5, 0xd1c7bc, 0xb0a498));
    lobeCenters.push([tip.clone().add(new THREE.Vector3(Math.cos(ang) * 0.35, 0.45, Math.sin(ang) * 0.35)), 1.55 + r() * 0.35]);
  }
  lobeCenters.push([new THREE.Vector3(leanX * 0.5, 5.55, leanZ * 0.5), 1.75]);

  parts.push(makeFoliageCore(crownC.x, crownC.y - 0.15, crownC.z, 1.35, 1.25, 1.35, tileKey, 0x8ea67c));

  for (let li = 0; li < lobeCenters.length; li++) {
    const [lc, lr] = lobeCenters[li];
    const cardsN = li === lobeCenters.length - 1 ? 6 : 4;
    for (let k = 0; k < cardsN; k++) {
      const a = (k / cardsN) * Math.PI * 2 + r() * 0.6;
      const pitch = -0.55 + r() * 1.1;
      const roll = (r() - 0.5) * 0.9;
      const off = new THREE.Vector3(Math.cos(a) * lr * 0.32, (r() - 0.35) * 0.55, Math.sin(a) * lr * 0.32);
      const sz = lr * (1.28 + r() * 0.34);
      parts.push(makeCurvedSpray(lc.clone().add(off), crownC, sz, sz * 0.92, a, pitch, roll, 0.42, tileKey, crownTint, r() * 6.28));
    }
  }
  return mergeAtlasParts(parts);
}

// 2) 한국 적송 (Pinus densiflora — S자 적갈색 수피 줄기 + 4단 넓게 퍼진 솔잎 수관)
function buildKoreanPineTemplate(seed = 104, isHero = true) {
  const r = mulberry32(seed);
  const parts = [];
  const k1 = new THREE.Vector3(-0.36, 1.65, 0.22);
  const k2 = new THREE.Vector3(0.42, 3.45, -0.18);
  const top = new THREE.Vector3(0.12, 4.95, 0.08);
  parts.push(makeBranchPart(new THREE.Vector3(0, -0.25, 0), k1, 0.32, 0.24, 6, 0xc29378, 0xeba982));
  parts.push(makeBranchPart(k1, k2, 0.24, 0.17, 6, 0xeba982, 0xf4b28a));
  parts.push(makeBranchPart(k2, top, 0.17, 0.10, 5, 0xf4b28a, 0xf0af88));

  const crownC = new THREE.Vector3(0.1, 4.9, 0.0);
  const pads = [
    [-1.45, 4.25, 0.95, 1.55],
    [1.55, 4.65, -0.85, 1.50],
    [-0.95, 5.25, -1.25, 1.35],
    [0.25, 5.75, 0.25, 1.85]
  ];
  for (let pi = 0; pi < pads.length; pi++) {
    const [px, py, pz, pr] = pads[pi];
    const pc = new THREE.Vector3(px, py, pz);
    const parentPt = pi < 2 ? k2 : top;
    parts.push(makeBranchPart(parentPt, new THREE.Vector3(px * 0.72, py - 0.35, pz * 0.72), 0.09, 0.045, 4, 0xe8a880, 0xc28868));
    parts.push(makeFoliageCore(px, py, pz, pr * 0.56, 0.36, pr * 0.56, 'pine', 0x7ea174));
    const fanN = isHero ? 5 : 3;
    for (let k = 0; k < fanN; k++) {
      const a = (k / fanN) * Math.PI * 2 + r() * 0.45;
      const pitch = k === 0 ? -1.15 : -0.85 + (r() - 0.5) * 0.45;
      const off = new THREE.Vector3(Math.cos(a) * pr * 0.28, (r() - 0.4) * 0.22, Math.sin(a) * pr * 0.28);
      parts.push(makeCurvedSpray(pc.clone().add(off), crownC, pr * 1.48, pr * 1.25, a, pitch, (r() - 0.5) * 0.5, 0.32, 'pine', 0xffffff, r() * 6.28));
    }
  }
  return mergeAtlasParts(parts);
}

// 3) 산악 활엽수 (상수리·참나무)
function buildMountainOakTemplate(seed = 207) {
  const r = mulberry32(seed);
  const parts = [];
  const fork = new THREE.Vector3(0.18, 2.1, -0.1);
  parts.push(makeBranchPart(new THREE.Vector3(0, -0.35, 0), fork, 0.28, 0.16, 5, 0xbab0a6, 0xd1c7bc));
  const crownC = new THREE.Vector3(0.12, 4.45, 0.0);
  const lobes = [
    [-0.85, 3.85, 0.65, 1.45],
    [0.95, 4.10, -0.55, 1.42],
    [-0.45, 4.45, -0.90, 1.32],
    [0.15, 5.25, 0.15, 1.55]
  ];
  parts.push(makeFoliageCore(crownC.x, crownC.y - 0.1, crownC.z, 1.18, 1.08, 1.18, 'leafB', 0x8ea17a));
  for (const [lx, ly, lz, lr] of lobes) {
    parts.push(makeBranchPart(fork, new THREE.Vector3(lx * 0.6, ly - 0.3, lz * 0.6), 0.09, 0.04, 4, 0xc9bfb4, 0xa3988c));
    const lc = new THREE.Vector3(lx, ly, lz);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + r() * 0.7;
      parts.push(makeCurvedSpray(lc, crownC, lr * 1.42, lr * 1.28, a, -0.45 + r() * 0.9, (r() - 0.5) * 0.7, 0.36, 'leafB', 0xffffff, r() * 6.28));
    }
  }
  return mergeAtlasParts(parts);
}

// 4) 산악 침엽수 (전나무·구상나무)
function buildMountainFirTemplate(seed = 313) {
  const r = mulberry32(seed);
  const parts = [];
  parts.push(makeBranchPart(new THREE.Vector3(0, -0.35, 0), new THREE.Vector3(0, 6.2, 0), 0.28, 0.06, 5, 0xb09682, 0x99806e));
  const crownC = new THREE.Vector3(0, 4.3, 0);
  const tiers = [
    [2.3, 1.75],
    [3.4, 1.48],
    [4.4, 1.22],
    [5.35, 0.95],
    [6.15, 0.68]
  ];
  parts.push(makeFoliageCore(0, 4.0, 0, 0.75, 1.95, 0.75, 'pine', 0x76996e));
  for (const [ty, tr] of tiers) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + ty * 0.85;
      const off = new THREE.Vector3(Math.cos(a) * tr * 0.25, 0, Math.sin(a) * tr * 0.25);
      parts.push(makeCurvedSpray(new THREE.Vector3(0, ty, 0).add(off), crownC, tr * 1.65, tr * 1.42, a, -0.78, (r() - 0.5) * 0.35, 0.28, 'pine', 0xf6fbf2, r() * 6.28));
    }
  }
  return mergeAtlasParts(parts);
}

export function getBotanicalTreeTemplates() {
  if (cachedTemplates) return cachedTemplates;
  cachedTemplates = {
    urbanZelkova: buildUrbanBroadleafTemplate(1101, 'leafA', 0xf7faf4),
    urbanGinkgo: buildUrbanBroadleafTemplate(2207, 'leafB', 0xfafaf2),
    urbanPine: buildKoreanPineTemplate(3301, true),
    mountainPine: buildKoreanPineTemplate(4409, false),
    mountainOak: buildMountainOakTemplate(5503),
    mountainFir: buildMountainFirTemplate(6607)
  };
  return cachedTemplates;
}

function extractMeshComponents(mesh, modelInv) {
  const geo = mesh.geometry;
  const pos = geo?.getAttribute('position');
  if (!pos || pos.count < 3) return [];
  const idx = geo.getIndex();
  const np = pos.count;
  const nf = idx ? Math.floor(idx.count / 3) : Math.floor(np / 3);
  const rel = new THREE.Matrix4().multiplyMatrices(modelInv, mesh.matrixWorld);
  const v = new THREE.Vector3();
  const pts = new Float32Array(np * 3);
  for (let i = 0; i < np; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(rel);
    pts[i * 3] = v.x;
    pts[i * 3 + 1] = v.y;
    pts[i * 3 + 2] = v.z;
  }

  const map = new Map();
  const weld = new Int32Array(np);
  const par = new Int32Array(np);
  for (let i = 0; i < np; i++) {
    const k = `${Math.round(pts[i * 3] * 50)},${Math.round(pts[i * 3 + 1] * 50)},${Math.round(pts[i * 3 + 2] * 50)}`;
    let w = map.get(k);
    if (w === undefined) {
      w = i;
      map.set(k, w);
    }
    weld[i] = w;
    par[i] = i;
  }
  const find = (x) => {
    while (par[x] !== x) {
      par[x] = par[par[x]];
      x = par[x];
    }
    return x;
  };
  const unite = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) par[a] = b;
  };
  const idxArr = idx ? idx.array : null;
  for (let f = 0; f < nf; f++) {
    const a = weld[idxArr ? idxArr[f * 3] : f * 3];
    const b = weld[idxArr ? idxArr[f * 3 + 1] : f * 3 + 1];
    const c = weld[idxArr ? idxArr[f * 3 + 2] : f * 3 + 2];
    unite(a, b);
    unite(b, c);
  }

  const rootMat = new Map();
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const groups = geo.groups?.length ? geo.groups : [{ start: 0, count: nf * 3, materialIndex: 0 }];
  for (const gr of groups) {
    const mn = mats[gr.materialIndex]?.name || '';
    const fStart = Math.floor(gr.start / 3);
    const fEnd = Math.floor((gr.start + gr.count) / 3);
    for (let f = fStart; f < fEnd; f++) {
      const a = weld[idxArr ? idxArr[f * 3] : f * 3];
      rootMat.set(find(a), mn);
    }
  }

  const comps = new Map();
  for (let i = 0; i < np; i++) {
    const r = find(weld[i]);
    let g = comps.get(r);
    if (!g) {
      g = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9, mat: rootMat.get(r) || '' };
      comps.set(r, g);
    }
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    if (x < g.x0) g.x0 = x;
    if (x > g.x1) g.x1 = x;
    if (y < g.y0) g.y0 = y;
    if (y > g.y1) g.y1 = y;
    if (z < g.z0) g.z0 = z;
    if (z > g.z1) g.z1 = z;
  }
  return [...comps.values()].map((g) => ({
    x: (g.x0 + g.x1) * 0.5,
    z: (g.z0 + g.z1) * 0.5,
    y0: g.y0,
    y1: g.y1,
    span: Math.max(g.x1 - g.x0, g.z1 - g.z0),
    h: g.y1 - g.y0,
    mat: g.mat
  }));
}

const TARGET_GLB_MAT = /^(TreeTrunk|TreeCanopy1|TreeCanopy2|PineLeaf|PineAutumn)$/;

export function upgradeGlbTrees(model, id = '', opts = {}) {
  if (!model || model.userData.treesUpgraded) return 0;
  const { envUniforms = null, lite = false, isDiorama = false } = opts;

  const trunkMeshes = [];
  const canopyMeshes = [];
  const forestMeshes = [];
  const groundMeshes = [];

  model.updateMatrixWorld(true);
  const modelInv = new THREE.Matrix4().copy(model.matrixWorld).invert();

  model.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (o.userData.sharedTreeAsset) return;
    const nm = o.name || '';
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const hasTargetMat = mats.some((m) => TARGET_GLB_MAT.test(m?.name || ''));
    if (hasTargetMat) {
      if (/TreeTrunks?\b/i.test(nm) || mats.every((m) => m?.name === 'TreeTrunk')) {
        trunkMeshes.push(o);
      } else if (/ForestMerged|WestBaekbeom_Trees/i.test(nm)) {
        forestMeshes.push(o);
      } else if (/TreeCanop/i.test(nm) || mats.some((m) => /TreeCanopy/.test(m?.name || ''))) {
        canopyMeshes.push(o);
      }
    }
    if (!hasTargetMat && !/Tree|Forest|Vehicle|Car_|Person|CableCar|Lamp|Halo|Light|Line/i.test(nm)) {
      if (/Terrain|Plaza_Hero|PlazaApron|RoadSidewalk|RoadWalk|PlazaGround|Courtyard/i.test(nm) || o.userData.overlay) {
        if (!/GateHero|Statue|Bridge|Tower|Building|Roofs?|Wall|Tram|Water/i.test(nm)) {
          groundMeshes.push(o);
        }
      }
    }
  });

  if (!trunkMeshes.length && !forestMeshes.length) return 0;
  model.userData.treesUpgraded = true;

  const placements = [];
  const hash2 = (x, z, s = 0) => {
    const v = Math.sin(x * 12.9898 + z * 78.233 + s * 41.31) * 43758.5453;
    return v - Math.floor(v);
  };

  if (trunkMeshes.length) {
    for (const tm of trunkMeshes) {
      for (const c of extractMeshComponents(tm, modelInv)) {
        placements.push({ ...c, kind: 'urban', fromForest: false });
      }
    }
  }
  for (const fm of forestMeshes) {
    for (const c of extractMeshComponents(fm, modelInv)) {
      placements.push({
        ...c,
        kind: c.mat === 'PineAutumn' ? 'oakAutumn' : 'pineForest',
        fromForest: true
      });
    }
  }
  if (!placements.length) return 0;

  for (const o of [...trunkMeshes, ...canopyMeshes, ...forestMeshes]) {
    o.visible = false;
    o.castShadow = false;
    o.receiveShadow = false;
    o.layers.set(31);
    o.userData.noCollision = true;
    o.raycast = () => {};
  }

  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const wPt = new THREE.Vector3();
  const sampleFloorY = (lx, lz, approxTop, fallbackY) => {
    if (!groundMeshes.length) return fallbackY;
    wPt.set(lx, approxTop + 8, lz).applyMatrix4(model.matrixWorld);
    ray.set(wPt, down);
    const hits = ray.intersectObjects(groundMeshes, false);
    if (hits.length) {
      const localY = hits[0].point.clone().applyMatrix4(modelInv).y;
      if (Math.abs(localY - fallbackY) < 4.5) return localY;
    }
    return fallbackY;
  };

  const zelkovaItems = [];
  const ginkgoItems = [];
  const pineItems = [];
  const pitItems = [];
  const isGwanghwamun = id === 'city-gwanghwamun';

  for (const p of placements) {
    const hVal = hash2(p.x, p.z, 3);
    const hVal2 = hash2(p.x, p.z, 9);
    const tintSeed = hash2(p.x, p.z, 17);

    if (p.fromForest) {
      const baseY = p.y0 - 0.35;
      const sc = THREE.MathUtils.clamp((p.h || 8.0) / 6.2, 0.9, 1.85);
      const item = { x: p.x, y: baseY, z: p.z, sc, yaw: hVal2 * Math.PI * 2, tilt: (tintSeed - 0.5) * 0.08, tint: tintSeed, speciesHint: p.kind };
      if (p.kind === 'oakAutumn' || hVal > 0.74) ginkgoItems.push(item);
      else pineItems.push(item);
      continue;
    }

    const isGwCorridor = isGwanghwamun && p.x >= -1065 && p.x <= -925 && p.z >= -2760 && p.z <= -2100;
    const surfY = isGwCorridor
      ? sampleFloorY(p.x, p.z, p.y1, p.y0 + 0.35)
      : p.y0 + 0.25;
    const baseY = surfY - 0.12;
    const estH = Math.max(4.5, (p.h || 3.8) * 2.15);
    const sc = THREE.MathUtils.clamp(estH / 6.6, 0.78, 1.52);

    const nearPalace = isGwanghwamun && p.z < -2655;
    const item = {
      x: p.x,
      y: baseY,
      z: p.z,
      sc,
      yaw: hVal2 * Math.PI * 2,
      tilt: (tintSeed - 0.5) * 0.05,
      tint: tintSeed,
      speciesHint: nearPalace ? 'pinePalace' : 'urban'
    };

    if (nearPalace && hVal < 0.72) pineItems.push(item);
    else if (hVal < 0.62) zelkovaItems.push(item);
    else ginkgoItems.push(item);

    if (isGwCorridor && p.z >= -2665 && (Math.abs(p.x + 1032) < 12 || Math.abs(p.x + 959) < 8 || (p.x > -1042 && p.x < -988))) {
      pitItems.push({ x: p.x, y: surfY + 0.035, z: p.z, sc: THREE.MathUtils.clamp(sc * 0.95, 0.85, 1.3) });
    }
  }

  const { heroMat, pitMat } = getBotanicalMaterials(envUniforms);
  const tpls = getBotanicalTreeTemplates();
  const depthMat = isDiorama ? getBotanicalDepthMaterial(envUniforms) : null;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  const spawnGroup = (items, geom, kind, name) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geom, heroMat, items.length);
    im.name = name;
    im.userData.sharedTreeAsset = true;
    im.userData.overlay = true;
    im.castShadow = !lite && items.length <= 420;
    im.receiveShadow = true;
    if (depthMat && im.castShadow) im.customDepthMaterial = depthMat;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.tilt, it.yaw, -it.tilt * 0.7);
      dummy.scale.set(
        it.sc * (0.93 + it.tint * 0.16),
        it.sc * (0.94 + (1 - it.tint) * 0.18),
        it.sc * (0.93 + it.tint * 0.16)
      );
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);

      if (it.speciesHint === 'oakAutumn') {
        if (it.tint > 0.5) col.setRGB(0.95, 0.66, 0.36);
        else col.setRGB(0.92, 0.80, 0.38);
      } else if (kind === 'ginkgo') {
        col.setRGB(0.88 + it.tint * 0.14, 0.90 + (1 - it.tint) * 0.10, 0.78 + it.tint * 0.12);
      } else {
        col.setRGB(0.86 + it.tint * 0.18, 0.90 + (1 - it.tint) * 0.16, 0.84 + it.tint * 0.14);
      }
      im.setColorAt(i, col);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    model.add(im);
  };

  spawnGroup(zelkovaItems, tpls.urbanZelkova, 'zelkova', 'UpgradedTrees_Zelkova');
  spawnGroup(ginkgoItems, tpls.urbanGinkgo, 'ginkgo', 'UpgradedTrees_Broadleaf');
  spawnGroup(pineItems, tpls.urbanPine, 'pine', 'UpgradedTrees_Pine');

  if (pitItems.length) {
    const pitGeo = new THREE.PlaneGeometry(2.35, 2.35);
    pitGeo.rotateX(-Math.PI / 2);
    const pitIm = new THREE.InstancedMesh(pitGeo, pitMat, pitItems.length);
    pitIm.name = 'UpgradedTrees_Pits';
    pitIm.userData.sharedTreeAsset = true;
    pitIm.userData.overlay = true;
    pitIm.receiveShadow = true;
    pitIm.castShadow = false;
    for (let i = 0; i < pitItems.length; i++) {
      const pt = pitItems[i];
      dummy.position.set(pt.x, pt.y, pt.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(pt.sc, 1, pt.sc);
      dummy.updateMatrix();
      pitIm.setMatrixAt(i, dummy.matrix);
    }
    pitIm.instanceMatrix.needsUpdate = true;
    model.add(pitIm);
  }

  return placements.length;
}
