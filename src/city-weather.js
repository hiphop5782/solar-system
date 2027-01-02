import { LITE as TV_LITE, liteNoise, LITE_NOISE_GLSL } from './tv-lite.js?v=375';
import * as THREE from 'three';

export const CITY_WEATHER_MODES = ['auto', 'rain', 'snow', 'cloudy', 'fog', 'thunder', 'clear'];

const CACHE_TTL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 7000;

const weatherCache = new Map();
const inFlightFetches = new Map();

const WEATHER_LABELS = {
  ko: {
    clear: '맑음',
    partly: '구름 조금',
    cloudy: '흐림',
    fog: '안개',
    drizzle: '이슬비',
    rain: '비',
    heavyRain: '폭우',
    sleet: '진눈깨비',
    snow: '눈',
    heavySnow: '폭설',
    thunder: '천둥번개',
    livePrefix: '실제',
    liveFull: '실시간 날씨',
    loading: '날씨 확인 중...',
    offline: '기본 날씨',
    windUnit: 'm/s',
    humidity: '습도',
    wind: '바람',
    btnTitle: '실제 도시 날씨 반영 · 클릭하여 날씨 미리보기 전환 (실제 → 비 → 눈 → 흐림 → 안개 → 뇌우 → 맑음)'
  },
  en: {
    clear: 'Clear',
    partly: 'Partly Cloudy',
    cloudy: 'Overcast',
    fog: 'Foggy',
    drizzle: 'Drizzle',
    rain: 'Rain',
    heavyRain: 'Heavy Rain',
    sleet: 'Sleet',
    snow: 'Snow',
    heavySnow: 'Heavy Snow',
    thunder: 'Thunderstorm',
    livePrefix: 'Live',
    liveFull: 'Live Weather',
    loading: 'Checking weather...',
    offline: 'Default Weather',
    windUnit: 'm/s',
    humidity: 'Humidity',
    wind: 'Wind',
    btnTitle: 'Reflects live city weather · Click to preview presets (Live → Rain → Snow → Cloudy → Fog → Storm → Clear)'
  },
  ja: {
    clear: '晴れ',
    partly: '薄曇り',
    cloudy: '曇り',
    fog: '霧',
    drizzle: '霧雨',
    rain: '雨',
    heavyRain: '大雨',
    sleet: 'みぞれ',
    snow: '雪',
    heavySnow: '大雪',
    thunder: '雷雨',
    livePrefix: '実天気',
    liveFull: '現在地の天気',
    loading: '天気を取得中...',
    offline: '標準天気',
    windUnit: 'm/s',
    humidity: '湿度',
    wind: '風',
    btnTitle: '実際の都市の天気を反映 · クリックで切替 (実天気 → 雨 → 雪 → 曇り → 霧 → 雷雨 → 晴れ)'
  }
};

export function getCityWeatherLabels(locale = 'ko') {
  return WEATHER_LABELS[locale] || WEATHER_LABELS.ko;
}

export function normalizeCityWeatherMode(raw) {
  if (!raw) return 'auto';
  const k = String(raw).trim().toLowerCase();
  if (CITY_WEATHER_MODES.includes(k)) return k;
  if (k === 'r') return 'rain';
  if (k === 'sn') return 'snow';
  if (k === 'c' || k === 'cl') return 'cloudy';
  if (k === 'f') return 'fog';
  if (k === 't' || k === 'th') return 'thunder';
  if (k === 's') return 'clear';
  return 'auto';
}

export function classifyCityWeather(raw = {}, locale = 'ko') {
  const dict = getCityWeatherLabels(locale);
  const code = Number.isFinite(raw.weather_code) ? Number(raw.weather_code) : 0;
  const isDay = raw.is_day == null ? 1 : Number(raw.is_day) > 0 ? 1 : 0;
  const tempC = Number.isFinite(raw.temperature_2m) ? Number(raw.temperature_2m) : null;
  const humidity = Number.isFinite(raw.relative_humidity_2m) ? Math.round(Number(raw.relative_humidity_2m)) : null;
  const windKmh = Number.isFinite(raw.wind_speed_10m) ? Number(raw.wind_speed_10m) : 8;
  const precipMm = Number.isFinite(raw.precipitation)
    ? Number(raw.precipitation)
    : Number(raw.rain || 0) + Number(raw.showers || 0) + Number(raw.snowfall || 0) * 7;
  const snowfallCm = Number.isFinite(raw.snowfall) ? Number(raw.snowfall) : 0;
  const cloudPct = Number.isFinite(raw.cloud_cover) ? THREE.MathUtils.clamp(Number(raw.cloud_cover), 0, 100) : 12;

  const windNorm = THREE.MathUtils.clamp(windKmh / 42, 0.08, 1.0);
  const cloudBase = cloudPct / 100;

  let kind = 'clear';
  let emoji = isDay ? '☀️' : '🌙';
  let labelKey = 'clear';
  let rain = 0;
  let snow = 0;
  let fog = 0;
  let cloud = Math.min(0.22, cloudBase * 0.5);
  let thunder = 0;

  if (code >= 95) {
    kind = 'thunder';
    emoji = '⛈️';
    labelKey = 'thunder';
    rain = THREE.MathUtils.clamp(0.84 + precipMm * 0.04, 0.84, 1.0);
    cloud = 1.0;
    fog = 0.52;
    thunder = 1.0;
  } else if ((code >= 71 && code <= 77) || code === 85 || code === 86 || snowfallCm >= 0.05) {
    const heavy = code === 75 || code === 86 || snowfallCm >= 1.2;
    kind = 'snow';
    emoji = '❄️';
    labelKey = heavy ? 'heavySnow' : 'snow';
    snow = heavy ? 1.0 : code === 73 ? 0.82 : THREE.MathUtils.clamp(0.58 + snowfallCm * 0.25, 0.58, 0.92);
    cloud = Math.max(0.82, cloudBase);
    fog = THREE.MathUtils.clamp(0.32 + snow * 0.34, 0.32, 0.70);
  } else if (code === 66 || code === 67) {
    kind = 'snow';
    emoji = '🌨️';
    labelKey = 'sleet';
    rain = 0.52;
    snow = 0.48;
    cloud = Math.max(0.88, cloudBase);
    fog = 0.42;
  } else if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) {
    const heavy = code === 65 || code === 82 || precipMm >= 6;
    const mod = code === 63 || code === 81 || precipMm >= 2.2;
    kind = 'rain';
    emoji = '🌧️';
    labelKey = heavy ? 'heavyRain' : 'rain';
    rain = heavy ? 1.0 : mod ? 0.82 : THREE.MathUtils.clamp(0.60 + precipMm * 0.08, 0.58, 0.92);
    cloud = Math.max(0.88, cloudBase);
    fog = THREE.MathUtils.clamp(0.30 + rain * 0.36, 0.30, 0.72);
  } else if (code >= 51 && code <= 57) {
    kind = 'rain';
    emoji = '🌦️';
    labelKey = 'drizzle';
    rain = THREE.MathUtils.clamp(0.36 + precipMm * 0.12, 0.34, 0.56);
    cloud = Math.max(0.78, cloudBase);
    fog = 0.34;
  } else if (code === 45 || code === 48) {
    kind = 'fog';
    emoji = '🌫️';
    labelKey = 'fog';
    cloud = Math.max(0.58, cloudBase);
    fog = 0.96;
  } else if (code === 3) {
    kind = 'cloudy';
    emoji = '☁️';
    labelKey = 'cloudy';
    cloud = Math.max(0.80, cloudBase);
    fog = 0.22;
  } else if (code === 1 || code === 2) {
    kind = 'cloudy';
    emoji = '🌤️';
    labelKey = 'partly';
    cloud = THREE.MathUtils.clamp(Math.max(0.34, cloudBase), 0.30, 0.62);
    fog = 0.08;
  }

  // 강우/강설 수치만 잡히고 WMO 코드가 흐림인 경우 보정
  if (rain === 0 && snow === 0 && precipMm >= 0.2) {
    if (tempC !== null && tempC <= 0.5) {
      kind = 'snow';
      emoji = '❄️';
      labelKey = 'snow';
      snow = THREE.MathUtils.clamp(0.50 + precipMm * 0.15, 0.50, 0.92);
      cloud = Math.max(0.82, cloud);
      fog = Math.max(fog, 0.36);
    } else {
      kind = 'rain';
      emoji = '🌧️';
      labelKey = 'rain';
      rain = THREE.MathUtils.clamp(0.45 + precipMm * 0.12, 0.45, 0.95);
      cloud = Math.max(0.84, cloud);
      fog = Math.max(fog, 0.32);
    }
  }

  return {
    kind,
    code,
    emoji,
    label: dict[labelKey] || dict.clear,
    labelKey,
    tempC,
    humidity,
    windMs: Math.round((windKmh / 3.6) * 10) / 10,
    windKmh,
    precipMm,
    cloudPct: Math.round(cloudPct),
    isDay,
    isOverride: false,
    mode: 'auto',
    targets: { cloud, rain, snow, fog, wind: windNorm, thunder }
  };
}

export function buildWeatherPreset(mode, locale = 'ko', liveRef = null) {
  const dict = getCityWeatherLabels(locale);
  const presets = {
    rain: { kind: 'rain', code: 63, emoji: '🌧️', labelKey: 'rain', fallbackTemp: 11, fallbackHum: 88, fallbackWind: 18, targets: { cloud: 0.94, rain: 0.88, snow: 0, fog: 0.52, wind: 0.48, thunder: 0 } },
    snow: { kind: 'snow', code: 73, emoji: '❄️', labelKey: 'snow', fallbackTemp: -2, fallbackHum: 82, fallbackWind: 14, targets: { cloud: 0.88, rain: 0, snow: 0.92, fog: 0.46, wind: 0.36, thunder: 0 } },
    cloudy: { kind: 'cloudy', code: 3, emoji: '☁️', labelKey: 'cloudy', fallbackTemp: 16, fallbackHum: 68, fallbackWind: 12, targets: { cloud: 0.86, rain: 0, snow: 0, fog: 0.24, wind: 0.28, thunder: 0 } },
    fog: { kind: 'fog', code: 45, emoji: '🌫️', labelKey: 'fog', fallbackTemp: 10, fallbackHum: 95, fallbackWind: 5, targets: { cloud: 0.65, rain: 0, snow: 0, fog: 0.96, wind: 0.14, thunder: 0 } },
    thunder: { kind: 'thunder', code: 95, emoji: '⛈️', labelKey: 'thunder', fallbackTemp: 19, fallbackHum: 92, fallbackWind: 30, targets: { cloud: 1.0, rain: 1.0, snow: 0, fog: 0.58, wind: 0.78, thunder: 1.0 } },
    clear: { kind: 'clear', code: 0, emoji: '☀️', labelKey: 'clear', fallbackTemp: 21, fallbackHum: 46, fallbackWind: 8, targets: { cloud: 0.08, rain: 0, snow: 0, fog: 0, wind: 0.16, thunder: 0 } }
  };
  const p = presets[mode] || presets.clear;
  return {
    kind: p.kind,
    code: p.code,
    emoji: p.emoji,
    label: dict[p.labelKey] || dict.clear,
    labelKey: p.labelKey,
    tempC: liveRef?.tempC ?? p.fallbackTemp,
    humidity: liveRef?.humidity ?? p.fallbackHum,
    windMs: liveRef?.windMs ?? Math.round((p.fallbackWind / 3.6) * 10) / 10,
    windKmh: liveRef?.windKmh ?? p.fallbackWind,
    precipMm: p.kind === 'rain' || p.kind === 'thunder' ? 8.4 : p.kind === 'snow' ? 3.2 : 0,
    cloudPct: Math.round(p.targets.cloud * 100),
    isDay: liveRef?.isDay ?? 1,
    isOverride: true,
    mode,
    targets: { ...p.targets }
  };
}

export async function fetchCityWeather(lat, lon, { force = false } = {}) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ok: false, raw: null };
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = weatherCache.get(key);
  if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { ok: true, raw: cached.raw, fetchedAt: cached.fetchedAt, fromCache: true };
  }
  if (inFlightFetches.has(key)) {
    return inFlightFetches.get(key);
  }
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,rain,showers,snowfall,weather_code,cloud_cover,wind_speed_10m,is_day&timezone=auto`;

  const p = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const raw = data?.current;
      if (!raw || typeof raw !== 'object') throw new Error('missing current');
      const fetchedAt = Date.now();
      weatherCache.set(key, { raw, fetchedAt });
      return { ok: true, raw, fetchedAt, fromCache: false };
    } catch (_) {
      return { ok: false, raw: cached?.raw || null, fetchedAt: cached?.fetchedAt || 0 };
    } finally {
      clearTimeout(timer);
      inFlightFetches.delete(key);
    }
  })();

  inFlightFetches.set(key, p);
  return p;
}

const WX_GLSL_NOISE = `
${TV_LITE ? `${LITE_NOISE_GLSL}
float _wxNoise2(vec2 p) { return liteNoise2(p); }` : `
float _wxHash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float _wxNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = _wxHash2(i);
  float b = _wxHash2(i + vec2(1.0, 0.0));
  float c = _wxHash2(i + vec2(0.0, 1.0));
  float d = _wxHash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`}
float _wxFbm2(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * _wxNoise2(p);
    p *= 2.05;
    a *= 0.5;
  }
  return s;
}
`;

function ensureUniformDeclarations(source, defs) {
  const head = source.split(/void\s+main\s*\(/)[0] || source;
  let decl = '';
  for (const [type, name] of defs) {
    if (!new RegExp(`\\b${name}\\b`).test(head)) {
      decl += `uniform ${type} ${name};\n`;
    }
  }
  return decl;
}

function classifyMeshRole(mesh, mat) {
  if (!mesh?.isMesh || !mat) return null;
  if (mat.isShaderMaterial || mat.isPointsMaterial || mat.isLineBasicMaterial || mat.isSpriteMaterial) return null;
  if (mat.blending === THREE.AdditiveBlending) return null;
  const full = `${mesh.name || ''} ${mat.name || ''}`;
  if (/halo|beam|glow|flame|beacon|highlight|fountain|wake|particle|label|cursor|indicator/i.test(full)) {
    return null;
  }
  if (/wheel|car|bus|truck|train|boat|ferry|cable|headlight|taillight/i.test(full)) {
    return null;
  }
  if (mat.transparent && (mat.opacity ?? 1) < 0.85 && !/water|river|sea|ocean|pond|moat|glass|window/i.test(full)) {
    return null;
  }
  if (/water|river|sea|ocean|pond|moat|canal|stream/i.test(full)) return 'water';
  if (/asphalt|road|street|highway|lane|crosswalk|bridge_deck/i.test(full)) return 'road';
  if (/sidewalk|trail|path|plaza|walkway|promenade|pave/i.test(full)) return 'sidewalk';
  if (/tree|leaf|leaves|foliage|canopy|bush|shrub|botan|pine|cherry/i.test(full)) return 'foliage';
  if (/terrain|ground|hill|grass|park|meadow|mountain|sand|horizon|cliff|lawn/i.test(full)) return 'terrain';
  if (/roof|terrace|eave|giwa|tile/i.test(full)) return 'roof';
  if (/glass|window|win|curtain/i.test(full)) return 'glass';
  return 'building';
}

export function createCityWeatherSystem({ scene, envUniforms, onVisualChange } = {}) {
  const weatherGroup = new THREE.Group();
  weatherGroup.name = 'city-weather-particles';
  weatherGroup.visible = false;
  weatherGroup.renderOrder = 14;
  scene.add(weatherGroup);

  const particleUniforms = {
    uTime: { value: 0 },
    uFocusPos: { value: new THREE.Vector3(0, 30, 0) },
    uCamPos: { value: new THREE.Vector3(0, 120, 180) },
    uRain: { value: 0 },
    uSnow: { value: 0 },
    uWind: { value: new THREE.Vector2(0.18, 0.08) },
    uNight: { value: 0 },
    uLightning: { value: 0 },
    uBoxScale: { value: 1.0 },
    uFloorY: { value: -2.0 }
  };

  // --- 1. GPU Toroidal Wind-Slanted Rain Streaks (2400 drops) ---
  const RAIN_COUNT = 2400;
  const rainBox = new THREE.Vector3(240, 110, 240);
  const rainPos = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainSeed = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainMisc = new Float32Array(RAIN_COUNT * 2 * 3); // [endBit, speedMul, lenMul]

  for (let i = 0; i < RAIN_COUNT; i++) {
    const sx = Math.random() * rainBox.x;
    const sy = Math.random() * rainBox.y;
    const sz = Math.random() * rainBox.z;
    const spd = 0.85 + Math.random() * 0.45;
    const len = 0.78 + Math.random() * 0.52;
    for (let k = 0; k < 2; k++) {
      const vi = (i * 2 + k) * 3;
      rainPos[vi] = 0;
      rainPos[vi + 1] = 0;
      rainPos[vi + 2] = 0;
      rainSeed[vi] = sx;
      rainSeed[vi + 1] = sy;
      rainSeed[vi + 2] = sz;
      rainMisc[vi] = k;
      rainMisc[vi + 1] = spd;
      rainMisc[vi + 2] = len;
    }
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  rainGeo.setAttribute('aSeed', new THREE.BufferAttribute(rainSeed, 3));
  rainGeo.setAttribute('aMisc', new THREE.BufferAttribute(rainMisc, 3));
  rainGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...particleUniforms,
      uBoxSize: { value: rainBox }
    },
    vertexShader: `
      attribute vec3 aSeed;
      attribute vec3 aMisc;
      uniform float uTime;
      uniform vec3 uFocusPos;
      uniform vec3 uCamPos;
      uniform vec3 uBoxSize;
      uniform vec2 uWind;
      uniform float uRain;
      uniform float uBoxScale;
      varying float vAlpha;
      varying float vEndBit;
      void main() {
        float endBit = aMisc.x;
        float speedMul = aMisc.y;
        float lenMul = aMisc.z;
        vec3 boxSz = uBoxSize * uBoxScale;
        float fallSpeed = 38.0 * speedMul;
        vec3 windVel = vec3(uWind.x * 20.0, -fallSpeed, uWind.y * 20.0);
        vec3 p = aSeed * uBoxScale + windVel * uTime;
        vec3 rel = mod(p - uFocusPos + boxSz * 0.5, boxSz) - boxSz * 0.5;
        vec3 worldBase = uFocusPos + rel;
        float streakLen = (1.55 + uRain * 1.05) * lenMul * mix(1.0, 1.30, clamp(uBoxScale - 1.0, 0.0, 1.2));
        vec3 streakDir = normalize(windVel);
        vec3 worldPos = worldBase + streakDir * (endBit * streakLen);
        vec3 absRel = abs(rel) / (boxSz * 0.5);
        float boxFade = 1.0 - smoothstep(0.66, 0.98, max(max(absRel.x, absRel.y), absRel.z));
        float camDist = length(worldPos - uCamPos);
        float nearFade = smoothstep(4.5, 14.0, camDist);
        float groundFade = smoothstep(-2.0, 2.5, worldPos.y);
        vAlpha = boxFade * nearFade * groundFade * smoothstep(0.02, 0.25, uRain);
        vEndBit = endBit;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uRain;
      uniform float uNight;
      uniform float uLightning;
      varying float vAlpha;
      varying float vEndBit;
      void main() {
        if (vAlpha < 0.004) discard;
        vec3 dayCol = vec3(0.64, 0.73, 0.84);
        vec3 nightCol = vec3(0.32, 0.42, 0.62);
        vec3 col = mix(dayCol, nightCol, uNight) + vec3(0.35, 0.45, 0.68) * uLightning;
        float taper = sin(clamp(vEndBit, 0.0, 1.0) * 3.14159265);
        float alpha = vAlpha * (0.20 + 0.80 * taper) * mix(0.16, 0.36, uRain) * mix(1.0, 0.64, uNight);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
  const rainMesh = new THREE.LineSegments(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  weatherGroup.add(rainMesh);

  // --- 2. GPU Toroidal Drifting Snowflakes (1900 flakes) ---
  const SNOW_COUNT = 1900;
  const snowBox = new THREE.Vector3(210, 96, 210);
  const snowPos = new Float32Array(SNOW_COUNT * 3);
  const snowSeed = new Float32Array(SNOW_COUNT * 3);
  const snowMisc = new Float32Array(SNOW_COUNT * 3); // [speedMul, sizeMul, phase]

  for (let i = 0; i < SNOW_COUNT; i++) {
    const vi = i * 3;
    snowSeed[vi] = Math.random() * snowBox.x;
    snowSeed[vi + 1] = Math.random() * snowBox.y;
    snowSeed[vi + 2] = Math.random() * snowBox.z;
    snowMisc[vi] = 0.72 + Math.random() * 0.55;
    snowMisc[vi + 1] = 0.65 + Math.random() * 0.75;
    snowMisc[vi + 2] = Math.random() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(snowSeed, 3));
  snowGeo.setAttribute('aMisc', new THREE.BufferAttribute(snowMisc, 3));
  snowGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const snowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...particleUniforms,
      uBoxSize: { value: snowBox }
    },
    vertexShader: `
      attribute vec3 aSeed;
      attribute vec3 aMisc;
      uniform float uTime;
      uniform vec3 uFocusPos;
      uniform vec3 uCamPos;
      uniform vec3 uBoxSize;
      uniform vec2 uWind;
      uniform float uSnow;
      uniform float uBoxScale;
      varying float vAlpha;
      void main() {
        float speedMul = aMisc.x;
        float sizeMul = aMisc.y;
        float phase = aMisc.z;
        vec3 boxSz = uBoxSize * uBoxScale;
        float fallSpeed = 5.4 * speedMul;
        vec3 p = aSeed * uBoxScale + vec3(uWind.x * 7.5, -fallSpeed, uWind.y * 7.5) * uTime;
        p.x += sin(uTime * 1.15 + phase) * 2.8;
        p.z += cos(uTime * 0.95 + phase * 1.3) * 2.8;
        vec3 rel = mod(p - uFocusPos + boxSz * 0.5, boxSz) - boxSz * 0.5;
        vec3 worldPos = uFocusPos + rel;
        vec3 absRel = abs(rel) / (boxSz * 0.5);
        float boxFade = 1.0 - smoothstep(0.66, 0.98, max(max(absRel.x, absRel.y), absRel.z));
        float camDist = max(1.0, length(worldPos - uCamPos));
        float nearFade = smoothstep(3.0, 9.5, camDist);
        float groundFade = smoothstep(-2.0, 1.5, worldPos.y);
        vAlpha = boxFade * nearFade * groundFade * smoothstep(0.02, 0.25, uSnow);
        vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp((320.0 / max(20.0, -mvPosition.z)) * sizeMul * mix(1.0, 1.25, clamp(uBoxScale - 1.0, 0.0, 1.2)), 2.0, 9.5);
      }
    `,
    fragmentShader: `
      uniform float uSnow;
      uniform float uNight;
      uniform float uLightning;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5 || vAlpha < 0.005) discard;
        float disc = pow(smoothstep(0.5, 0.05, d), 1.45);
        vec3 dayCol = vec3(0.97, 0.985, 1.0);
        vec3 nightCol = vec3(0.62, 0.72, 0.88);
        vec3 col = mix(dayCol, nightCol, uNight) + vec3(0.25, 0.30, 0.42) * uLightning;
        float alpha = vAlpha * disc * mix(0.38, 0.82, uSnow) * mix(1.0, 0.62, uNight);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
  const snowMesh = new THREE.Points(snowGeo, snowMat);
  snowMesh.frustumCulled = false;
  snowMesh.visible = false;
  weatherGroup.add(snowMesh);

  // --- 3. Sky Dome & Scene Material Weather Patchers ---
  const patchedMaterials = new WeakSet();
  const patchedSkies = new WeakSet();
  const roleByMat = new WeakMap();
  const baseFogColor = new THREE.Color();
  const wxFogColor = new THREE.Color();
  const _focusTmp = new THREE.Vector3();
  const _camTmp = new THREE.Vector3();
  const _tgtTmp = new THREE.Vector3();

  function patchSkyMaterial(mat) {
    if (!mat || !mat.isShaderMaterial || patchedSkies.has(mat)) return;
    patchedSkies.add(mat);
    if (!mat.uniforms) mat.uniforms = {};
    if (TV_LITE) mat.uniforms.uLiteNoise = liteNoise;
    for (const k of ['uCityTime', 'uCityNight', 'uCityCloud', 'uCityRain', 'uCitySnow', 'uCityFog', 'uCityLightning']) {
      if (envUniforms[k] && !mat.uniforms[k]) {
        mat.uniforms[k] = envUniforms[k];
      }
    }
    const vert = mat.vertexShader || '';
    const vHasWx = /\bvWxSkyPos\b/.test(vert);
    if (!vHasWx && /void\s+main\s*\([^)]*\)\s*\{/.test(vert)) {
      mat.vertexShader = `varying vec3 vWxSkyPos;\n${vert.replace(
        /void\s+main\s*\([^)]*\)\s*\{/,
        (m) => `${m}\n  vWxSkyPos = (modelMatrix * vec4(position, 1.0)).xyz;`
      )}`;
    }
    const frag = mat.fragmentShader || '';
    const uniformPrefix = ensureUniformDeclarations(frag, [
      ['float', 'uCityTime'],
      ['float', 'uCityNight'],
      ['float', 'uCityCloud'],
      ['float', 'uCityRain'],
      ['float', 'uCitySnow'],
      ['float', 'uCityFog'],
      ['float', 'uCityLightning']
    ]);
    const varyingPrefix = /\bvWxSkyPos\b/.test(frag) ? '' : 'varying vec3 vWxSkyPos;\n';
    const skyWeatherHook = `
      {
        float _wxAny = max(max(uCityCloud, uCityRain), max(uCitySnow, uCityFog));
        if (_wxAny > 0.005 || uCityLightning > 0.005) {
          vec3 _wxDir = normalize(vWxSkyPos - cameraPosition);
          float _wxElev = clamp(_wxDir.y, -0.15, 1.0);
          vec2 _wxUv = _wxDir.xz / max(0.16, _wxElev + 0.16) * 1.45 + vec2(uCityTime * 0.012, uCityTime * 0.005);
          float _wxC1 = _wxFbm2(_wxUv);
          float _wxC2 = _wxFbm2(_wxUv * 2.15 - vec2(uCityTime * 0.018, 0.0));
          float _wxDeck = smoothstep(0.12, 0.88, _wxC1 * 0.65 + _wxC2 * 0.35);
          float _wxHoriz = 1.0 - smoothstep(-0.02, 0.24, _wxElev);
          float _wxCloudCov = clamp(uCityCloud * mix(0.65, 1.0, _wxDeck) + (uCityRain * 0.45 + uCitySnow * 0.38), 0.0, 0.96);

          vec3 _daySlate = mix(vec3(0.36, 0.43, 0.52), vec3(0.17, 0.21, 0.28), _wxDeck);
          vec3 _rainSlate = mix(vec3(0.19, 0.24, 0.31), vec3(0.08, 0.11, 0.17), _wxDeck);
          vec3 _snowSky = mix(vec3(0.54, 0.60, 0.68), vec3(0.38, 0.44, 0.52), _wxDeck);
          vec3 _fogSkyDay = vec3(0.64, 0.69, 0.75);
          vec3 _nightStorm = mix(vec3(0.032, 0.042, 0.068), vec3(0.015, 0.022, 0.040), _wxDeck);
          vec3 _nightSnow = mix(vec3(0.065, 0.082, 0.115), vec3(0.040, 0.052, 0.078), _wxDeck);

          vec3 _wxDayCol = _daySlate;
          _wxDayCol = mix(_wxDayCol, _rainSlate, clamp(uCityRain, 0.0, 1.0));
          _wxDayCol = mix(_wxDayCol, _snowSky, clamp(uCitySnow, 0.0, 1.0));
          _wxDayCol = mix(_wxDayCol, _fogSkyDay, clamp(uCityFog * 0.75, 0.0, 0.85));

          vec3 _wxNightCol = mix(_nightStorm, _nightSnow, clamp(uCitySnow, 0.0, 1.0));
          vec3 _wxOvercast = mix(_wxDayCol, _wxNightCol, smoothstep(0.15, 0.85, uCityNight));

          gl_FragColor.rgb = mix(gl_FragColor.rgb, _wxOvercast, clamp(_wxCloudCov * 0.88, 0.0, 0.94));
          vec3 _wxHazeCol = mix(
            mix(vec3(0.56, 0.63, 0.70), vec3(0.72, 0.77, 0.83), clamp(uCitySnow + uCityFog * 0.5, 0.0, 1.0)),
            vec3(0.048, 0.065, 0.095),
            smoothstep(0.20, 0.85, uCityNight)
          );
          float _wxHaze = clamp((uCityFog * 0.88 + uCityRain * 0.45 + uCitySnow * 0.52) * _wxHoriz, 0.0, 0.95);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, _wxHazeCol, _wxHaze);
          gl_FragColor.rgb += vec3(0.58, 0.68, 0.92) * uCityLightning * (0.40 + 0.60 * _wxDeck);
        }
      }
    `;
    let nextFrag = `${uniformPrefix}${varyingPrefix}${WX_GLSL_NOISE}\n${frag}`;
    if (nextFrag.includes('#include <tonemapping_fragment>')) {
      nextFrag = nextFrag.replace('#include <tonemapping_fragment>', `${skyWeatherHook}\n#include <tonemapping_fragment>`);
    } else if (nextFrag.includes('#include <dithering_fragment>')) {
      nextFrag = nextFrag.replace('#include <dithering_fragment>', `${skyWeatherHook}\n#include <dithering_fragment>`);
    } else {
      const idx = nextFrag.lastIndexOf('}');
      if (idx >= 0) {
        nextFrag = `${nextFrag.slice(0, idx)}\n${skyWeatherHook}\n${nextFrag.slice(idx)}`;
      }
    }
    mat.fragmentShader = nextFrag;
    const prevKey = mat.customProgramCacheKey;
    mat.customProgramCacheKey = () => `${typeof prevKey === 'function' ? prevKey.call(mat) : 'sky'}-wx-sky-v1`;
    mat.needsUpdate = true;
  }

  function patchCityMaterial(mat, role) {
    if (!mat || !role) return;
    if (patchedMaterials.has(mat)) return;
    if (mat.isShaderMaterial || mat.isPointsMaterial || mat.isLineBasicMaterial || mat.isSpriteMaterial) return;
    patchedMaterials.add(mat);
    roleByMat.set(mat, role);

    const prevOnBeforeCompile = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    mat.customProgramCacheKey = () => `${typeof prevKey === 'function' ? prevKey.call(mat) : 'std'}-wx-${role}-v1`;
    mat.onBeforeCompile = (shader, r) => {
      if (typeof prevOnBeforeCompile === 'function') {
        prevOnBeforeCompile.call(mat, shader, r);
      }
      Object.assign(shader.uniforms, envUniforms);
      if (TV_LITE) shader.uniforms.uLiteNoise = liteNoise;

      // Vertex shader world position + normal (fog_vertex runs after project_vertex across standard/basic/lambert/phong)
      if (!/\bvWxWorldPos\b/.test(shader.vertexShader)) {
        shader.vertexShader = `varying vec3 vWxWorldPos;\nvarying vec3 vWxWorldNormal;\n${shader.vertexShader}`;
      }
      const useObjNorm = /\bobjectNormal\b/.test(shader.vertexShader) && !mat.isMeshBasicMaterial;
      const wxVertAssign = `
        vec4 _wxWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _wxWp = instanceMatrix * _wxWp;
        #endif
        _wxWp = modelMatrix * _wxWp;
        vWxWorldPos = _wxWp.xyz;
        vec3 _wxOn = ${useObjNorm ? 'objectNormal' : 'vec3(0.0, 1.0, 0.0)'};
        #ifdef USE_INSTANCING
          _wxOn = mat3(instanceMatrix) * _wxOn;
        #endif
        vWxWorldNormal = normalize(mat3(modelMatrix) * _wxOn);
      `;
      if (shader.vertexShader.includes('#include <fog_vertex>')) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <fog_vertex>',
          `${wxVertAssign}\n#include <fog_vertex>`
        );
      } else if (shader.vertexShader.includes('#include <project_vertex>')) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>\n${wxVertAssign}`
        );
      }

      const frag = shader.fragmentShader;
      const uDecl = ensureUniformDeclarations(frag, [
        ['float', 'uCityRain'],
        ['float', 'uCitySnow'],
        ['float', 'uCityLightning'],
        ['float', 'uWxIsDesert']
      ]);
      const vDecl = /\bvWxWorldPos\b/.test(frag) ? '' : 'varying vec3 vWxWorldPos;\nvarying vec3 vWxWorldNormal;\n';
      shader.fragmentShader = `${uDecl}${vDecl}${WX_GLSL_NOISE}\n${frag}`;

      const isRoad = role === 'road';
      const isSidewalk = role === 'sidewalk';
      const isTerrain = role === 'terrain';
      const isRoof = role === 'roof';
      const isFoliage = role === 'foliage';
      const isBuilding = role === 'building';
      const isGlass = role === 'glass';
      const isWater = role === 'water';

      if (shader.fragmentShader.includes('#include <color_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
            #include <color_fragment>
            vec3 _wxN = normalize(vWxWorldNormal);
            float _wxUp = smoothstep(0.35, 0.85, _wxN.y);
            float _wxSteepUp = smoothstep(0.68, 0.92, _wxN.y);
            float _wxMacro = _wxFbm2(vWxWorldPos.xz * 0.042 + 1.7);
            float _wxMicro = _wxNoise2(vWxWorldPos.xz * 0.19);
            float _wxPuddle = smoothstep(0.42, 0.74, _wxMacro * 0.65 + _wxMicro * 0.35);
            ${isRoad ? `
              if (uCityRain > 0.005) {
                diffuseColor.rgb *= mix(1.0, mix(0.70, 0.38, _wxPuddle), uCityRain * _wxUp);
              }
              if (uCitySnow > 0.005) {
                float _wxRoadDust = smoothstep(0.36, 0.86, _wxMacro * 0.5 + _wxMicro * 0.5) * uCitySnow * 0.42 * _wxUp;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.94), _wxRoadDust);
              }
            ` : isSidewalk ? `
              if (uCityRain > 0.005) {
                diffuseColor.rgb *= mix(1.0, mix(0.78, 0.58, _wxPuddle), uCityRain * _wxUp);
              }
              if (uCitySnow > 0.005) {
                float _wxWalkSnow = clamp(uCitySnow * (0.48 + 0.38 * _wxMacro) * _wxUp, 0.0, 0.76);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.91, 0.96), _wxWalkSnow);
              }
            ` : isTerrain ? `
              if (uCityRain > 0.005) {
                diffuseColor.rgb *= mix(1.0, 0.74, uCityRain * _wxUp * 0.85);
              }
              if (uCitySnow > 0.005) {
                float _wxDesertMute = mix(1.0, 0.58, uWxIsDesert);
                float _wxGroundSnow = clamp(uCitySnow * smoothstep(0.28, 0.78, _wxN.y + (_wxMacro - 0.5) * 0.28) * 0.90 * _wxDesertMute, 0.0, 0.88);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.91, 0.96), _wxGroundSnow);
              }
            ` : isRoof ? `
              if (uCityRain > 0.005) {
                diffuseColor.rgb *= mix(1.0, 0.76, uCityRain * _wxUp);
              }
              if (uCitySnow > 0.005) {
                float _wxRoofSnow = clamp(uCitySnow * (0.58 + 0.36 * _wxMacro) * _wxUp, 0.0, 0.84);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.89, 0.92, 0.97), _wxRoofSnow);
              }
            ` : isFoliage ? `
              if (uCityRain > 0.005) {
                diffuseColor.rgb *= mix(1.0, 0.84, uCityRain);
              }
              if (uCitySnow > 0.005) {
                float _wxCanopySnow = clamp(uCitySnow * smoothstep(0.18, 0.72, _wxN.y + (_wxMicro - 0.45) * 0.35) * 0.76, 0.0, 0.76);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), _wxCanopySnow);
              }
            ` : isBuilding ? `
              if (uCityRain > 0.005) {
                diffuseColor.rgb *= mix(1.0, 0.86, uCityRain * (0.25 + 0.75 * _wxSteepUp));
              }
              if (uCitySnow > 0.005) {
                float _wxLedgeSnow = clamp(uCitySnow * _wxSteepUp * (0.62 + 0.32 * _wxMacro), 0.0, 0.82);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.89, 0.92, 0.97), _wxLedgeSnow);
              }
            ` : isWater ? `
              if (uCityRain > 0.005) {
                diffuseColor.rgb *= mix(1.0, 0.82, uCityRain);
              }
            ` : ''}
          `
        );
      }

      if (shader.fragmentShader.includes('#include <roughnessmap_fragment>') && !isGlass && !isWater) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `
            #include <roughnessmap_fragment>
            ${isRoad ? `
              if (uCityRain > 0.005) {
                float _wxWetR = mix(0.22, 0.025, _wxPuddle);
                roughnessFactor = mix(roughnessFactor, _wxWetR, clamp(uCityRain * 1.18, 0.0, 1.0) * _wxUp);
              }
              if (uCitySnow > 0.005) {
                roughnessFactor = mix(roughnessFactor, 0.84, clamp(uCitySnow * 0.45 * _wxUp, 0.0, 0.55));
              }
            ` : isSidewalk || isRoof ? `
              if (uCityRain > 0.005) {
                roughnessFactor = mix(roughnessFactor, mix(0.32, 0.10, _wxPuddle), uCityRain * _wxUp);
              }
              if (uCitySnow > 0.005) {
                roughnessFactor = mix(roughnessFactor, 0.88, clamp(uCitySnow * 0.72 * _wxUp, 0.0, 0.8));
              }
            ` : isTerrain || isFoliage ? `
              if (uCityRain > 0.005) {
                roughnessFactor = mix(roughnessFactor, 0.42, uCityRain * _wxUp * 0.65);
              }
              if (uCitySnow > 0.005) {
                roughnessFactor = mix(roughnessFactor, 0.90, clamp(uCitySnow * 0.75 * _wxUp, 0.0, 0.85));
              }
            ` : isBuilding ? `
              if (uCityRain > 0.005) {
                roughnessFactor = mix(roughnessFactor, 0.36, uCityRain * 0.40 * (0.2 + 0.8 * _wxSteepUp));
              }
              if (uCitySnow > 0.005) {
                roughnessFactor = mix(roughnessFactor, 0.88, clamp(uCitySnow * 0.75 * _wxSteepUp, 0.0, 0.8));
              }
            ` : ''}
          `
        );
      }

      if (shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `
            #include <emissivemap_fragment>
            if (uCityLightning > 0.005) {
              float _wxEmUp = clamp(normalize(vWxWorldNormal).y, 0.0, 1.0);
              totalEmissiveRadiance += vec3(0.45, 0.56, 0.82) * uCityLightning * 0.18 * (0.25 + 0.75 * _wxEmUp);
            }
          `
        );
      }
    };
    mat.needsUpdate = true;
  }

  function syncSceneMaterials(rootGroup, skyMesh) {
    if (skyMesh?.material) patchSkyMaterial(skyMesh.material);
    // 재질을 고치면 셰이더를 전부 다시 만들어 화면이 몇 초 멈춤 → 젖거나 눈 쌓일 날씨일 때만 고침 (맑음·흐림·안개는 하늘·조명만으로 표현)
    if (!(target.rain > 0.02 || target.snow > 0.02)) return;
    const targetRoot = rootGroup || scene;
    targetRoot?.traverse?.((obj) => {
      if (!obj.isMesh || obj === skyMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || patchedMaterials.has(m)) continue;
        if (m.isShaderMaterial && m.side === THREE.BackSide) {
          patchSkyMaterial(m);
          continue;
        }
        const role = classifyMeshRole(obj, m);
        if (role) patchCityMaterial(m, role);
      }
    });
  }

  // --- 4. Runtime Weather State & Smoothing ---
  let overrideMode = 'auto';
  let currentLandmark = null;
  let liveSnapshot = null;
  let activeSnapshot = classifyCityWeather({}, 'ko');
  let fetchToken = 0;
  let isLoading = false;
  let visible = false;
  let isDesertCity = false;

  const cur = { cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0.18, thunder: 0 };
  const target = { cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0.18, thunder: 0 };

  let nextLightningTimer = 2.4;
  let lightningPulse = 0;
  let scanCooldown = 0;

  function applyTargetsFromState() {
    const snap = overrideMode === 'auto'
      ? (liveSnapshot || classifyCityWeather({}, 'ko'))
      : buildWeatherPreset(overrideMode, 'ko', liveSnapshot);
    activeSnapshot = snap;
    Object.assign(target, snap.targets);
    scanCooldown = 0;
    onVisualChange?.();
    emitWeatherEvent();
  }

  function emitWeatherEvent() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('solar:city-weather', {
      detail: getState()
    }));
  }

  function setVisible(next) {
    visible = !!next;
    weatherGroup.visible = visible;
    if (!visible) {
      rainMesh.visible = false;
      snowMesh.visible = false;
    }
  }

  function setOverride(mode) {
    overrideMode = normalizeCityWeatherMode(mode);
    applyTargetsFromState();
  }

  function refreshLiveWeather() {
    if (!currentLandmark) return;
    const lm = currentLandmark;
    const myToken = ++fetchToken;
    isLoading = true;
    emitWeatherEvent();
    fetchCityWeather(lm.lat, lm.lon, { force: true }).then((res) => {
      if (myToken !== fetchToken || currentLandmark?.id !== lm.id) return;
      isLoading = false;
      liveSnapshot = res.ok && res.raw ? classifyCityWeather(res.raw, 'ko') : null;
      applyTargetsFromState();
    });
  }

  function enterLandmark(landmark, { root = null, skyMesh = null } = {}) {
    currentLandmark = landmark || null;
    isDesertCity = /^(giza|dubai)/i.test(landmark?.id || '');
    if (envUniforms.uWxIsDesert) {
      envUniforms.uWxIsDesert.value = isDesertCity ? 1.0 : 0.0;
    }
    setVisible(true);
    syncSceneMaterials(root, skyMesh);

    if (!landmark || !Number.isFinite(landmark.lat) || !Number.isFinite(landmark.lon)) {
      liveSnapshot = null;
      isLoading = false;
      applyTargetsFromState();
      return;
    }
    const lmId = landmark.id;
    const myToken = ++fetchToken;
    liveSnapshot = null;
    isLoading = true;
    applyTargetsFromState();

    fetchCityWeather(landmark.lat, landmark.lon).then((res) => {
      if (myToken !== fetchToken || currentLandmark?.id !== lmId) return;
      isLoading = false;
      liveSnapshot = res.ok && res.raw ? classifyCityWeather(res.raw, 'ko') : null;
      applyTargetsFromState();
    });
  }

  function exit() {
    fetchToken++;
    currentLandmark = null;
    liveSnapshot = null;
    isLoading = false;
    setVisible(false);
    lightningPulse = 0;
    if (envUniforms.uCityLightning) envUniforms.uCityLightning.value = 0;
  }

  function update(dt, { camera, controls, nightBlend = 0, root = null, skyMesh = null, isDesert = false } = {}) {
    if (!visible) return;
    isDesertCity = !!isDesert;
    if (envUniforms.uWxIsDesert) {
      envUniforms.uWxIsDesert.value = isDesertCity ? 1.0 : 0.0;
    }

    const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
    const lerpRate = 1 - Math.exp(-safeDt * 2.2);
    const prevRain = cur.rain;
    const prevSnow = cur.snow;
    const prevCloud = cur.cloud;
    const prevFog = cur.fog;

    cur.cloud += (target.cloud - cur.cloud) * lerpRate;
    cur.rain += (target.rain - cur.rain) * lerpRate;
    cur.snow += (target.snow - cur.snow) * lerpRate;
    cur.fog += (target.fog - cur.fog) * lerpRate;
    cur.wind += (target.wind - cur.wind) * lerpRate;
    cur.thunder += (target.thunder - cur.thunder) * lerpRate;

    // 번개 펄스
    if (cur.thunder > 0.35) {
      nextLightningTimer -= safeDt;
      if (nextLightningTimer <= 0) {
        lightningPulse = 0.85 + Math.random() * 0.35;
        nextLightningTimer = Math.random() < 0.35 ? 0.16 + Math.random() * 0.18 : 3.2 + Math.random() * 4.8;
      }
    }
    lightningPulse = Math.max(0, lightningPulse - safeDt * 4.2);

    if (envUniforms.uCityCloud) envUniforms.uCityCloud.value = cur.cloud;
    if (envUniforms.uCityRain) envUniforms.uCityRain.value = cur.rain;
    if (envUniforms.uCitySnow) envUniforms.uCitySnow.value = cur.snow;
    if (envUniforms.uCityFog) envUniforms.uCityFog.value = cur.fog;
    if (envUniforms.uCityLightning) envUniforms.uCityLightning.value = lightningPulse;

    const changedSignificantly =
      Math.abs(cur.rain - prevRain) > 0.003 ||
      Math.abs(cur.snow - prevSnow) > 0.003 ||
      Math.abs(cur.cloud - prevCloud) > 0.003 ||
      Math.abs(cur.fog - prevFog) > 0.003 ||
      lightningPulse > 0.01;
    if (changedSignificantly) {
      onVisualChange?.();
    }

    // 비동기 GLB 메쉬 대응 주기 스캔
    scanCooldown -= safeDt;
    if (scanCooldown <= 0) {
      scanCooldown = 0.45;
      syncSceneMaterials(root, skyMesh);
    }

    // 파티클 유니폼 갱신 (카메라 앞쪽 시야와 시선 타겟을 함께 감싸 근접/원경 모두 비·눈 노출)
    if (camera) _camTmp.copy(camera.position);
    if (controls?.target) _tgtTmp.copy(controls.target);
    else _tgtTmp.copy(_camTmp);
    const camToTgt = Math.max(20, _camTmp.distanceTo(_tgtTmp));
    const boxScale = THREE.MathUtils.clamp(camToTgt / 170, 0.90, 2.05);
    _focusTmp.subVectors(_tgtTmp, _camTmp);
    const ahead = Math.min(camToTgt * 0.45, 110 * boxScale);
    if (_focusTmp.lengthSq() > 0.001) {
      _focusTmp.normalize().multiplyScalar(ahead).add(_camTmp);
    } else {
      _focusTmp.copy(_camTmp);
    }
    _focusTmp.y = Math.max(14, _focusTmp.y);

    particleUniforms.uTime.value = (envUniforms.uCityTime?.value ?? particleUniforms.uTime.value + safeDt);
    particleUniforms.uFocusPos.value.copy(_focusTmp);
    particleUniforms.uCamPos.value.copy(_camTmp);
    particleUniforms.uBoxScale.value = boxScale;
    particleUniforms.uRain.value = cur.rain;
    particleUniforms.uSnow.value = cur.snow;
    particleUniforms.uWind.value.set(0.24 + cur.wind * 0.85, 0.10 + cur.wind * 0.35);
    particleUniforms.uNight.value = nightBlend;
    particleUniforms.uLightning.value = lightningPulse;

    rainMesh.visible = cur.rain > 0.02;
    snowMesh.visible = cur.snow > 0.02;
  }

  function applyEnvironment({ blend = 0, scene: targetScene, isSeoul = false, sunLight, fillLight, hemiLight, ambientLight } = {}) {
    if (!visible) return;
    const activeScene = targetScene || scene;
    const overcast = Math.max(cur.cloud * 0.72, cur.rain * 0.92, cur.snow * 0.84, cur.fog * 0.86);
    const b = THREE.MathUtils.clamp(blend, 0, 1);

    if (sunLight) {
      const sunAtten = THREE.MathUtils.clamp(1.0 - (cur.cloud * 0.42 + cur.rain * 0.42 + cur.snow * 0.36 + cur.fog * 0.45), 0.14, 1.0);
      sunLight.intensity *= sunAtten;
      if (lightningPulse > 0.02) {
        sunLight.intensity += lightningPulse * 2.1;
        sunLight.color.lerp(baseFogColor.setHex(0xc8dcff), Math.min(0.85, lightningPulse));
      } else if (cur.rain > 0.15) {
        sunLight.color.lerp(baseFogColor.setHex(0x9fb2c9), cur.rain * 0.52);
      } else if (cur.snow > 0.15) {
        sunLight.color.lerp(baseFogColor.setHex(0xdce6f5), cur.snow * 0.55);
      }
    }

    if (fillLight) {
      const fillBoost = 1.0 + cur.snow * 0.18 - cur.rain * 0.22;
      fillLight.intensity *= Math.max(0.45, fillBoost);
    }

    if (hemiLight) {
      if (cur.rain > 0.12) {
        hemiLight.color.lerp(baseFogColor.setHex(b > 0.5 ? 0x1e293b : 0x7c8fa6), cur.rain * 0.55);
        hemiLight.intensity *= THREE.MathUtils.lerp(1.0, 0.84, cur.rain);
      }
      if (cur.snow > 0.12) {
        hemiLight.color.lerp(baseFogColor.setHex(b > 0.5 ? 0x3b4d66 : 0xdde7f5), cur.snow * 0.55);
        hemiLight.groundColor.lerp(wxFogColor.setHex(b > 0.5 ? 0x263244 : 0x94a3b8), cur.snow * 0.42);
        hemiLight.intensity *= THREE.MathUtils.lerp(1.0, 1.14, cur.snow);
      }
      if (lightningPulse > 0.02) {
        hemiLight.intensity += lightningPulse * 0.85;
      }
    }

    if (ambientLight) {
      if (cur.rain > 0.12) {
        ambientLight.intensity *= THREE.MathUtils.lerp(1.0, 0.88, cur.rain);
      }
      if (cur.snow > 0.12) {
        ambientLight.intensity *= THREE.MathUtils.lerp(1.0, 1.18, cur.snow);
      }
    }

    if (activeScene?.fog?.isFogExp2) {
      const fogScale = isSeoul ? 0.82 : 1.0;
      const extraFog = (cur.fog * 0.00046 + cur.rain * 0.00018 + cur.snow * 0.00024 + cur.cloud * 0.00004) * fogScale;
      activeScene.fog.density += extraFog;

      const dayFogHex = cur.snow > 0.25 ? 0xcfdbe8 : cur.fog > 0.4 ? 0xb6c4d4 : 0x6c7f94;
      const nightFogHex = cur.snow > 0.25 ? 0x1b2638 : 0x0d1726;
      baseFogColor.setHex(dayFogHex).lerp(wxFogColor.setHex(nightFogHex), THREE.MathUtils.smoothstep(b, 0.18, 0.86));
      activeScene.fog.color.lerp(baseFogColor, Math.min(0.92, overcast * 0.92));
      if (lightningPulse > 0.02) {
        activeScene.fog.color.lerp(wxFogColor.setHex(0x88a4d4), Math.min(0.55, lightningPulse * 0.55));
      }
    }
  }

  function getLocalizedState(locale = 'ko') {
    const liveLocalized = liveSnapshot
      ? classifyCityWeather({
          weather_code: liveSnapshot.code,
          is_day: liveSnapshot.isDay,
          temperature_2m: liveSnapshot.tempC,
          relative_humidity_2m: liveSnapshot.humidity,
          wind_speed_10m: liveSnapshot.windKmh,
          precipitation: liveSnapshot.precipMm,
          cloud_cover: liveSnapshot.cloudPct,
          snowfall: liveSnapshot.kind === 'snow' ? liveSnapshot.precipMm / 7 : 0
        }, locale)
      : null;
    const base = overrideMode === 'auto'
      ? (liveLocalized || classifyCityWeather({}, locale))
      : buildWeatherPreset(overrideMode, locale, liveLocalized);
    return {
      ...base,
      liveCondition: liveLocalized
        ? {
            emoji: liveLocalized.emoji,
            label: liveLocalized.label,
            tempC: liveLocalized.tempC,
            windMs: liveLocalized.windMs,
            humidity: liveLocalized.humidity
          }
        : null,
      mode: overrideMode,
      isOverride: overrideMode !== 'auto',
      hasLive: !!liveSnapshot,
      isLoading,
      landmarkId: currentLandmark?.id || null,
      city: currentLandmark?.city || '',
      cur: { ...cur },
      target: { ...target }
    };
  }

  function getState() {
    return getLocalizedState('ko');
  }

  return {
    enterLandmark,
    exit,
    update,
    setVisible,
    setOverride,
    requestScan: () => { scanCooldown = 0; }, // 새 모형이 붙으면 처음 그리기 전에 재질을 고치게
    getOverride: () => overrideMode,
    refreshLiveWeather,
    applyEnvironment,
    syncSceneMaterials,
    getState,
    getLocalizedState
  };
}
