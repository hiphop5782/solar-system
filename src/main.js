import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { createPerfGovernor, isStrained } from './perf-governor.js?v=373';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CELESTIAL_BODIES } from './data/planets.js?v=373';
import { CONSTELLATIONS } from './data/constellations.js?v=373';
import { COUNTRIES, getCountrySkyHint, GLOBE_COUNTRY_DETAILS, COUNTRY_ISO_NUMERIC } from './data/countries.js?v=373';
import { BODY_LANDMARKS, OCEAN_FLOOR_LANDMARKS, TROPICAL_CYCLONES, OCEAN_CURRENTS, WEATHER_CITIES, TOURIST_LANDMARKS } from './data/landmarks.js?v=373';
import { createSpaceEventsController } from './events.js?v=373';
import { createCityDioramaController } from './city.js?v=373';
import { createOceanController } from './ocean.js?v=373';
import { installRemote, remote, TV_BROWSER } from './tv-remote.js?v=373';
import { installLite, createDetailManager, skipHiddenMatrices, warmPrograms, warmText } from './tv-lite.js?v=373';
import { DIVE_SITES } from './data/ocean.js?v=373';
import { getSpotCaption, detectTourLocale, setTourLocale, SUPPORTED_TOUR_LOCALES, getTourStrings, getCityTitleMeta, TOUR_I18N } from './data/tour-i18n.js?v=373';
import { fadeTo, createCityMinimap, isMinimapOn, setMinimapOn, startOrbit, stopOrbit, createDayNightCycle } from './city-spot-fade.js?v=373';
import { setPageMode, routeUrl } from './page-meta.js?v=373';
import { createPlanetLook, createRockGeometry, createSky, createPlutoTexture } from './planet-look.js?v=373';
import { createSpaceTour } from './space-tour.js?v=373';
import { createLandmarkTour, LANDMARK_TOUR_COLLECTIONS } from './landmark-tour.js?v=373';
import { CITY_WEATHER_MODES, getCityWeatherLabels } from './city-weather.js?v=373';
import {
  createSunTexture,
  createSunGlowTexture,
  createCraterTexture,
  createVenusTexture,
  createEarthTexture,
  createEarthCloudsTexture,
  createMarsTexture,
  createJupiterTexture,
  createSaturnTexture,
  createSaturnRingTexture,
  createIceGiantTexture
} from './textures.js?v=373';

// --- State ---
const state = {
  scaleMode: 'kid', // 'kid' | 'real'
  isPlaying: true,
  speedMultiplier: 0.1,
  realTimeMode: false,
  showOrbits: true,
  showLabels: true,
  showConstellations: true,
  earthSkyMode: false,
  earthGlobeMode: false,
  inspectBodyId: 'earth',
  inspectCountryId: null,
  inspectCityName: null,
  inspectLandmarkIdx: null,
  globeAutoSpin: false,
  globeShowClouds: true,
  globeShowWater: true,
  globeShowAxis: true,
  globeShowTyphoons: false,
  activeTyphoonId: 'typhoon',
  globeShowCurrents: false,
  oceanCurrentFilter: 'all',
  activeCurrentId: null,
  globeShowWeather: false,
  globeShowLandmarks: false,
  cityMode: false,
  oceanMode: false,
  diveMenu: false,
  activeTouristId: null,
  selectedId: null,
  selectedConstellationId: null
};

const container = document.getElementById('canvas-container');

// --- Scene, Camera, Renderers ---
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.05,
  30000
);
camera.position.set(0, 62, 135);

// TV 는 메모리·그래픽이 약함: 해상도 1배, 안티에일리어싱·그림자 끔 (몇 시간 틀어 둬도 버티게)
// 우주 여행으로 바로 연 TV 는 그릴 것이 적어서 테두리를 매끈하게(안티에일리어싱) 켬. 끄려면 주소에 aa=0
const openParams = new URLSearchParams(location.search);
const tvSpace = openParams.get('tour') === 'space' && openParams.get('aa') !== '0';
const renderer = new THREE.WebGLRenderer({ antialias: !TV_BROWSER || tvSpace, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(TV_BROWSER ? 1 : Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = !TV_BROWSER;
if (TV_BROWSER) installLite(renderer); // 가벼운 조명·노이즈 (tv-lite.js)
const tvDetail = TV_BROWSER ? createDetailManager({ camera }) : null; // 화면 밖·먼 물체 덜 그리기
const tvLazyMatrices = TV_BROWSER ? skipHiddenMatrices(scene) : null;
let tvFlatView = 0; // 도시·바다에 들어온 뒤 지난 프레임
// 자동 화질 조절: 느린 PC에선 해상도·빛 번짐·그림자 갱신을 낮춤 (perf-governor.js, 클로드)
const perf = createPerfGovernor({
  renderer,
  lite: TV_BROWSER,
  onResolutionChange: (pr) => {
    if (!cityComposer) return;
    cityComposer.setPixelRatio(pr);
    cityComposer.setSize(window.innerWidth, window.innerHeight);
  }
});
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
container.appendChild(renderer.domElement);

let cityComposer = null;
let cityBloomPass = null;
function ensureCityComposer() {
  if (TV_BROWSER || cityComposer) return cityComposer;
  const pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(window.innerWidth * pr)),
    Math.max(1, Math.floor(window.innerHeight * pr)),
    { type: THREE.HalfFloatType, samples: 2 }
  );
  cityComposer = new EffectComposer(renderer, rt);
  cityComposer.setPixelRatio(pr);
  cityComposer.setSize(window.innerWidth, window.innerHeight);
  cityComposer.addPass(new RenderPass(scene, camera));
  cityBloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.24,
    0.46,
    0.94
  );
  cityComposer.addPass(cityBloomPass);
  cityComposer.addPass(new OutputPass());
  return cityComposer;
}
function disposeCityComposer() {
  if (!cityComposer) return;
  cityBloomPass?.dispose?.();
  cityComposer.dispose();
  cityComposer = null;
  cityBloomPass = null;
}

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(window.innerWidth, window.innerHeight);
labelRenderer.domElement.style.position = 'fixed';
labelRenderer.domElement.style.top = '0';
labelRenderer.domElement.style.left = '0';
labelRenderer.domElement.style.pointerEvents = 'none';
labelRenderer.domElement.style.zIndex = '5';
container.appendChild(labelRenderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 0.4;
controls.maxDistance = 12000;

// --- Lighting (Sun PointLight for real shadows + subtle ambient for night side visibility) ---
const ambientLight = new THREE.AmbientLight(0x1f2b4d, 0.32);
scene.add(ambientLight);

const sunLight = new THREE.PointLight(0xfff5e0, 2.8, 0, 0);
sunLight.position.set(0, 0, 0);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 1024;
sunLight.shadow.mapSize.height = 1024;
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 160;
sunLight.shadow.bias = -0.003;
sunLight.shadow.normalBias = 0.08;
sunLight.shadow.radius = 2;
scene.add(sunLight);

// --- 3D Starfield ---
function createStarfield() {
  const starCount = 4000;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const palette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#ffe9c4'),
    new THREE.Color('#b8d4ff'),
    new THREE.Color('#ffd6a5')
  ];

  for (let i = 0; i < starCount; i++) {
    const r = 8000 + Math.random() * 6000;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);

    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);

    const col = palette[i % palette.length];
    const brightness = 0.65 + Math.random() * 0.35;
    colors[i * 3] = col.r * brightness;
    colors[i * 3 + 1] = col.g * brightness;
    colors[i * 3 + 2] = col.b * brightness;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 18,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.9
  });

  const stars = new THREE.Points(geo, mat);
  scene.add(stars);
}
const skyLook = createSky(scene, TV_BROWSER, renderer); // 은하수 + 둥근 별 (예전 점 별 대신)

// --- Helper: Radial Ring Geometry for Saturn ---
function createRadialRingGeometry(innerR, outerR, segments = 96) {
  const geo = new THREE.RingGeometry(innerR, outerR, segments, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const v3 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const len = v3.length();
    const u = (len - innerR) / (outerR - innerR);
    uv.setXY(i, u, 0.5);
  }
  return geo;
}

// --- Helper: Elliptical Orbit Line (Sun at focus 0,0,0) ---
function createOrbitLine(eccentricity = 0, color = 0x5c7cba) {
  const segments = 192;
  const bScale = Math.sqrt(1 - eccentricity * eccentricity);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const E = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(E) - eccentricity, 0, Math.sin(E) * bScale));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.3
  });
  return new THREE.LineLoop(geo, mat);
}

// --- Build Celestial Bodies ---
const bodyEntries = new Map(); // id -> { data, orbitGroup, tiltGroup, mesh, cloudsMesh, ringMesh, orbitLine, labelObj, angle }
const clickableMeshes = [];

function getTextureForBody(id) {
  switch (id) {
    case 'sun':
      return createSunTexture();
    case 'mercury':
      return createCraterTexture('#9c9388', '#686058', '#cbc2b6', 11);
    case 'venus':
      return createVenusTexture();
    case 'earth':
      return createEarthTexture();
    case 'moon':
      return createCraterTexture('#cfd4dc', '#8d94a0', '#eef2f8', 77);
    case 'mars':
      return createMarsTexture();
    case 'jupiter':
      return createJupiterTexture();
    case 'saturn':
      return createSaturnTexture();
    case 'uranus':
      return createIceGiantTexture('#68d8e6', '#8be8f0', '#58c6d6', 91);
    case 'neptune':
      return createIceGiantTexture('#2d58d8', '#4176f5', '#2144b5', 99);
    case 'pluto':
      return createPlutoTexture();
    case 'io':
      return createCraterTexture('#e8c547', '#b86b24', '#fff099', 201);
    case 'europa':
    case 'enceladus':
      return createCraterTexture('#e8eff5', '#9eb4c8', '#ffffff', 202);
    case 'titan':
      return createIceGiantTexture('#d4933f', '#e5b265', '#b87628', 203);
    case 'phobos':
    case 'deimos':
    case 'ganymede':
    case 'callisto':
    case 'rhea':
    case 'titania':
    case 'oberon':
    case 'triton':
      return createCraterTexture('#a8a096', '#6e675e', '#d6cfc6', 204 + id.length);
    default:
      return null;
  }
}

const sphereGeo = new THREE.SphereGeometry(1, 48, 48);

for (const data of CELESTIAL_BODIES) {
  const nodeGroup = new THREE.Group();
  nodeGroup.rotation.y = THREE.MathUtils.degToRad(data.ascendingNodeDeg || 0);

  const inclinationGroup = new THREE.Group();
  inclinationGroup.rotation.z = THREE.MathUtils.degToRad(data.inclinationDeg || 0);
  nodeGroup.add(inclinationGroup);

  const perihelionGroup = new THREE.Group();
  perihelionGroup.rotation.y = THREE.MathUtils.degToRad(data.perihelionDeg || 0);
  inclinationGroup.add(perihelionGroup);

  const orbitGroup = new THREE.Group(); // moves along elliptical orbit
  const tiltGroup = new THREE.Group();  // axial tilt
  tiltGroup.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg || 0);
  orbitGroup.add(tiltGroup);

  const tex = getTextureForBody(data.id);
  let material;
  if (data.type === 'star') {
    material = new THREE.MeshBasicMaterial({ map: tex });
  } else {
    material = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: data.id === 'earth' ? 0.65 : 0.85,
      metalness: 0.04
    });
  }

  const mesh = new THREE.Mesh(sphereGeo, material);
  mesh.userData.bodyId = data.id;
  if (data.type !== 'star') {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  tiltGroup.add(mesh);
  clickableMeshes.push(mesh);

  // Sun glow sprite
  let glowSprite = null;
  if (data.id === 'sun') {
    const glowMat = new THREE.SpriteMaterial({
      map: createSunGlowTexture(),
      color: 0xffcc66,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    glowSprite = new THREE.Sprite(glowMat);
    glowSprite.scale.set(3.2, 3.2, 1);
    mesh.add(glowSprite);
  }

  // Earth cloud layer & atmospheric halo
  let cloudsMesh = null;
  let atmosphereMesh = null;
  if (data.id === 'earth') {
    const cloudMat = new THREE.MeshStandardMaterial({
      map: createEarthCloudsTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      roughness: 0.9
    });
    cloudsMesh = new THREE.Mesh(sphereGeo, cloudMat);
    cloudsMesh.scale.setScalar(1.022);
    tiltGroup.add(cloudsMesh);

    const atmoMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.16,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    atmosphereMesh = new THREE.Mesh(sphereGeo, atmoMat);
    atmosphereMesh.scale.setScalar(1.065);
    tiltGroup.add(atmosphereMesh);
  }

  // Saturn or Uranus rings
  let ringMesh = null;
  if (data.hasRings) {
    const ringGeo = createRadialRingGeometry(1.35, 2.45, 96);
    const ringMat = new THREE.MeshStandardMaterial({
      map: createSaturnRingTexture(),
      side: THREE.DoubleSide,
      transparent: true,
      roughness: 0.8
    });
    ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.castShadow = true;
    ringMesh.receiveShadow = true;
    tiltGroup.add(ringMesh);
  } else if (data.hasThinRing) {
    const ringGeo = createRadialRingGeometry(1.4, 1.65, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xaeeef5,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25
    });
    ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    tiltGroup.add(ringMesh);
  }

  // Orbit line
  let orbitLine = null;
  if (data.kidDistance > 0) {
    orbitLine = createOrbitLine(data.eccentricity || 0, data.type === 'moon' ? 0x8ea8d8 : 0x4b6ba8);
    perihelionGroup.add(orbitLine);
  }

  // Label (전체 지도에서는 태양, 8개 행성, 지구의 달만 표시)
  let labelObj = null;
  let labelDiv = null;
  if (data.showLabelOnMap !== false) {
    labelDiv = document.createElement('div');
    labelDiv.className = 'planet-label';
    labelDiv.textContent = `${data.emoji} ${data.name}`;
    labelDiv.addEventListener('click', (e) => {
      e.stopPropagation();
      selectBody(data.id);
    });
    labelObj = new CSS2DObject(labelDiv);
    labelObj.position.set(0, 1.6, 0);
    orbitGroup.add(labelObj);
  }

  perihelionGroup.add(orbitGroup);

  // Attach Moon to parent's orbitGroup; everything else to scene
  if (data.parentId) {
    const parentEntry = bodyEntries.get(data.parentId);
    parentEntry.orbitGroup.add(nodeGroup);
  } else {
    scene.add(nodeGroup);
  }

  bodyEntries.set(data.id, {
    data,
    nodeGroup,
    inclinationGroup,
    perihelionGroup,
    orbitGroup,
    tiltGroup,
    mesh,
    cloudsMesh,
    atmosphereMesh,
    ringMesh,
    orbitLine,
    labelObj,
    labelDiv,
    angle: data.id === 'earth' ? 0.6 : Math.random() * Math.PI * 2
  });
}

const planetLook = createPlanetLook({ renderer, bodyEntries, lite: TV_BROWSER });

// --- 3D Constellations (실제 적경/적위 좌표 + 지구 자전축 기울기 23.44도 반영) ---
const CELESTIAL_SPHERE_RADIUS = 9500;
const constellationGroup = new THREE.Group();
constellationGroup.rotation.z = THREE.MathUtils.degToRad(23.44);
scene.add(constellationGroup);

const constellationEntries = new Map(); // id -> { data, targetLocalPos, labelObj }

function raDecToVector3(raHours, decDeg, radius) {
  const ra = (raHours / 24) * Math.PI * 2;
  const dec = THREE.MathUtils.degToRad(decDeg);
  return new THREE.Vector3(
    radius * Math.cos(dec) * Math.cos(ra),
    radius * Math.sin(dec),
    -radius * Math.cos(dec) * Math.sin(ra)
  );
}

function buildConstellations() {
  const starPositions = [];
  const starColors = [];

  for (const c of CONSTELLATIONS) {
    const pts = c.stars.map((s) => raDecToVector3(s.ra, s.dec, CELESTIAL_SPHERE_RADIUS));
    const col = new THREE.Color(c.color);

    for (const p of pts) {
      starPositions.push(p.x, p.y, p.z);
      starColors.push(col.r, col.g, col.b);
    }

    // Constellation stick-figure lines
    const linePts = [];
    for (const [a, b] of c.lines) {
      linePts.push(pts[a], pts[b]);
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
    const lineMat = new THREE.LineBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.65
    });
    const lineMesh = new THREE.LineSegments(lineGeo, lineMat);
    constellationGroup.add(lineMesh);

    // Constellation label
    const labelDiv = document.createElement('div');
    labelDiv.className = 'constellation-label';
    labelDiv.textContent = `${c.emoji} ${c.name}`;
    labelDiv.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!state.earthSkyMode) {
        enterEarthSkyView(c.id);
      } else {
        lookAtConstellation(c.id);
      }
    });
    const labelObj = new CSS2DObject(labelDiv);
    const anchorPos = pts[c.labelStarIndex || 0];
    labelObj.position.copy(anchorPos);
    constellationGroup.add(labelObj);

    constellationEntries.set(c.id, {
      data: c,
      anchorLocalPos: anchorPos.clone(),
      labelObj
    });
  }

  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  starsGeo.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
  const starsMat = new THREE.PointsMaterial({
    size: 130,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.98
  });
  constellationGroup.add(new THREE.Points(starsGeo, starsMat));
}
buildConstellations();

// --- Asteroid Belt (between Mars and Jupiter) ---
const ASTEROID_COUNT = 550;
const asteroidData = [];
const asteroidGeo = createRockGeometry(TV_BROWSER);
const asteroidMat = new THREE.MeshStandardMaterial({
  color: 0x8c8277,
  roughness: 0.95,
  metalness: 0.1
});
const asteroidMesh = new THREE.InstancedMesh(asteroidGeo, asteroidMat, ASTEROID_COUNT);
asteroidMesh.castShadow = false;
asteroidMesh.receiveShadow = true;
scene.add(asteroidMesh);

for (let i = 0; i < ASTEROID_COUNT; i++) {
  asteroidData.push({
    angle: Math.random() * Math.PI * 2,
    t: Math.random(), // 0..1 between Mars and Jupiter
    yOffset: (Math.random() - 0.5) * 2.2,
    size: 0.08 + Math.random() * 0.18,
    speed: 0.45 + Math.random() * 0.25,
    rotSpeed: (Math.random() - 0.5) * 1.5
  });
}

const dummy = new THREE.Object3D();
let asteroidWait = 0;
let asteroidFrame = 0;
function updateAsteroids(dt) {
  // TV: 안 보일 땐 건너뛰고, 보일 때도 3프레임에 한 번만 (아주 천천히 움직여서 티가 안 남)
  if (TV_BROWSER) {
    asteroidWait += dt;
    if (state.cityMode || state.oceanMode || !asteroidMat.visible || asteroidFrame++ % 3) return;
    dt = asteroidWait;
    asteroidWait = 0;
  }
  // 아이 크기에선 화성(해에서 가장 멀 때 표면 40.3)과 목성(가장 가까울 때 표면 46.2) 사이에만 놓아 행성과 안 겹치게
  const inner = state.scaleMode === 'kid' ? 41.2 : 140 * 2.2;
  const outer = state.scaleMode === 'kid' ? 45.2 : 140 * 3.4;
  const sizeScale = state.scaleMode === 'kid' ? 1.0 : 1.8;

  for (let i = 0; i < ASTEROID_COUNT; i++) {
    const a = asteroidData[i];
    if (state.isPlaying) {
      a.angle += a.speed * dt * 0.22 * state.speedMultiplier;
    }
    const r = inner + a.t * (outer - inner);
    dummy.position.set(
      Math.cos(a.angle) * r,
      a.yOffset * (state.scaleMode === 'kid' ? 1 : 3),
      Math.sin(a.angle) * r
    );
    dummy.scale.setScalar(a.size * sizeScale);
    dummy.rotation.y += a.rotSpeed * dt;
    dummy.updateMatrix();
    asteroidMesh.setMatrixAt(i, dummy.matrix);
  }
  asteroidMesh.instanceMatrix.needsUpdate = true;
}

// --- Apply Scale Mode ('kid' | 'real') ---
function applyScaleMode(mode) {
  state.scaleMode = mode;
  const isReal = mode === 'real';

  for (const entry of bodyEntries.values()) {
    const { data, mesh, cloudsMesh, atmosphereMesh, ringMesh, orbitLine, labelObj } = entry;
    const radius = isReal ? data.realRadius : data.kidRadius;
    const dist = isReal ? data.realDistance : data.kidDistance;

    mesh.scale.setScalar(radius);
    if (cloudsMesh) cloudsMesh.scale.setScalar(radius * 1.022);
    if (atmosphereMesh) atmosphereMesh.scale.setScalar(radius * 1.065);
    if (ringMesh) ringMesh.scale.setScalar(radius);
    if (orbitLine) orbitLine.scale.setScalar(dist);

    if (labelObj) {
      labelObj.position.set(0, radius * 1.45 + 0.35, 0);
    }
  }

  document.getElementById('scale-hint').classList.toggle('hidden', !isReal);
  document.getElementById('btn-scale-kid').classList.toggle('active', !isReal);
  document.getElementById('btn-scale-real').classList.toggle('active', isReal);

  sunLight.shadow.camera.far = isReal ? 4800 : 160;
  sunLight.shadow.camera.updateProjectionMatrix();

  if (state.selectedId) {
    focusCameraOnBody(state.selectedId);
  } else {
    resetOverviewCamera();
  }
}

// --- Camera Focus & Smooth Follow ---
const desiredCameraOffset = new THREE.Vector3();
const prevTargetPos = new THREE.Vector3();
let hasPrevTarget = false;

function getBodyWorldPos(id, out = new THREE.Vector3()) {
  const entry = bodyEntries.get(id);
  if (!entry) return out.set(0, 0, 0);
  entry.orbitGroup.getWorldPosition(out);
  return out;
}

function focusCameraOnBody(id) {
  const entry = bodyEntries.get(id);
  if (!entry) return;
  const radius = state.scaleMode === 'real' ? entry.data.realRadius : entry.data.kidRadius;
  const worldPos = getBodyWorldPos(id);
  const viewDist = Math.max(radius * 4.4 + 1.2, 1.5);

  if (id === 'sun' || worldPos.lengthSq() < 0.01) {
    desiredCameraOffset.set(viewDist * 0.45, viewDist * 0.35, viewDist);
  } else {
    // View from a 3/4 sunlit angle above the orbital plane so both day details,
    // realistic night-side shadow terminator, and Saturn's rings are clearly visible
    const toSun = worldPos.clone().negate().normalize();
    const side = new THREE.Vector3(-toSun.z, 0, toSun.x).normalize();
    desiredCameraOffset
      .copy(toSun).multiplyScalar(viewDist * 0.78)
      .addScaledVector(side, viewDist * 0.56)
      .add(new THREE.Vector3(0, viewDist * 0.46, 0));
  }

  camera.position.copy(worldPos).add(desiredCameraOffset);
  controls.target.copy(worldPos);
  prevTargetPos.copy(worldPos);
  hasPrevTarget = true;
}

// 도시는 우주와 완전히 분리: 도시에 한 번 들어가면 나가는 곳은 지구본까지 (우주는 처음 화면에서 다시 고름).
// 태양계 버튼·우주 메뉴는 styles.css 의 body.city-section 이 숨김 (클로드)
function enterCitySection() {
  state.citySection = true;
  document.body.classList.add('city-section');
}

function resetOverviewCamera() {
  if (state.citySection) {
    if (state.cityMode) exitCityDiorama(true);
    return;
  }
  if (state.earthSkyMode) exitEarthSkyView();
  if (state.earthGlobeMode) exitEarthGlobeMode();
  state.selectedId = null;
  hasPrevTarget = false;
  updateSelectedUI(null);
  controls.target.set(0, 0, 0);
  if (state.scaleMode === 'real') {
    camera.position.set(0, 420, 950);
  } else {
    camera.position.set(0, 62, 135);
  }
}

// --- Earth Night Sky View (지구 입장에서 별자리 보기) ---
const skyPanel = document.getElementById('sky-panel');
const skyDescEl = document.getElementById('sky-desc');
const skyCountriesEl = document.getElementById('sky-countries');
const constellationButtonsEl = document.getElementById('constellation-buttons');
const planetDockEl = document.querySelector('.planet-dock');
let activeSkyCountryId = 'kr';

function selectSkyCountry(countryId) {
  const country = COUNTRIES.find((c) => c.id === countryId);
  if (!country) return;
  activeSkyCountryId = countryId;
  skyCountriesEl.querySelectorAll('.country-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.id === countryId);
  });

  // Aim at the signature constellation visible from that country's latitude
  const targetConstellation =
    country.lat < 0 ? 'crux' : country.lat >= 60 ? 'ursa-minor' : country.lat === 0 ? 'orion' : 'big-dipper';
  lookAtConstellation(targetConstellation);
  skyDescEl.textContent = `${country.emoji} ${country.name}: ${country.skyHint}`;
}

function buildSkyCountries() {
  for (const c of COUNTRIES.filter((item) => item.featured)) {
    const btn = document.createElement('button');
    btn.className = `country-btn${c.id === activeSkyCountryId ? ' active' : ''}`;
    btn.dataset.id = c.id;
    btn.textContent = `${c.emoji} ${c.name}`;
    btn.addEventListener('click', () => selectSkyCountry(c.id));
    skyCountriesEl.appendChild(btn);
  }
}

function buildConstellationButtons() {
  for (const c of CONSTELLATIONS) {
    const btn = document.createElement('button');
    btn.className = 'constellation-btn';
    btn.dataset.id = c.id;
    btn.textContent = `${c.emoji} ${c.name}`;
    btn.addEventListener('click', () => lookAtConstellation(c.id));
    constellationButtonsEl.appendChild(btn);
  }
}

function lookAtConstellation(id) {
  const cEntry = constellationEntries.get(id);
  if (!cEntry) return;
  state.selectedConstellationId = id;

  document.querySelectorAll('.constellation-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.id === id);
  });
  skyDescEl.textContent = `${cEntry.data.emoji} ${cEntry.data.name} — ${cEntry.data.desc}`;

  const earthPos = getBodyWorldPos('earth');
  const worldStarPos = cEntry.anchorLocalPos.clone().applyMatrix4(constellationGroup.matrixWorld);
  const dir = worldStarPos.sub(earthPos).normalize();

  // Place controls.target 0.25 units in front of camera (at Earth) in the constellation's direction,
  // and camera slightly behind target so OrbitControls looks directly at the constellation
  controls.target.copy(earthPos).addScaledVector(dir, 0.25);
  camera.position.copy(earthPos);
}

function enterEarthSkyView(initialConstellationId = 'big-dipper') {
  if (state.earthGlobeMode) exitEarthGlobeMode();
  if (typeof eventsController !== 'undefined' && eventsController.isActive()) {
    eventsController.exitEvent();
  }
  state.earthSkyMode = true;
  state.selectedId = null;
  hasPrevTarget = false;
  updateSelectedUI(null);

  const earthEntry = bodyEntries.get('earth');
  if (earthEntry) {
    earthEntry.mesh.visible = false;
    if (earthEntry.cloudsMesh) earthEntry.cloudsMesh.visible = false;
    if (earthEntry.atmosphereMesh) earthEntry.atmosphereMesh.visible = false;
    if (earthEntry.labelObj) earthEntry.labelObj.visible = false;
  }

  state.showConstellations = true;
  constellationGroup.visible = true;
  for (const cEntry of constellationEntries.values()) {
    cEntry.labelObj.visible = true;
  }
  document.getElementById('btn-toggle-constellations').classList.add('active');
  document.getElementById('btn-earth-sky').classList.add('active');

  planetDockEl.classList.add('hidden');
  skyPanel.classList.remove('hidden');
  btnHudBack?.classList.remove('hidden');
  setSkyPanelCollapsed(false);

  controls.minDistance = 0.05;
  controls.maxDistance = 0.6;

  const earthPos = getBodyWorldPos('earth');
  prevTargetPos.copy(earthPos);
  hasPrevTarget = true;

  lookAtConstellation(initialConstellationId);
}

function exitEarthSkyView() {
  state.earthSkyMode = false;
  state.selectedConstellationId = null;

  const earthEntry = bodyEntries.get('earth');
  if (earthEntry) {
    earthEntry.mesh.visible = true;
    if (earthEntry.cloudsMesh) earthEntry.cloudsMesh.visible = true;
    if (earthEntry.atmosphereMesh) earthEntry.atmosphereMesh.visible = true;
    if (earthEntry.labelObj) earthEntry.labelObj.visible = state.showLabels;
  }

  document.getElementById('btn-earth-sky').classList.remove('active');
  skyPanel.classList.add('hidden');
  btnShowSkyPanel?.classList.add('hidden');
  btnHudBack?.classList.add('hidden');
  planetDockEl.classList.remove('hidden');

  controls.minDistance = 0.4;
  controls.maxDistance = 12000;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 1.0;
}

// --- Earth Globe Detail Mode (진짜 지구본 자세히 보기 - 독립 위성 지구) ---
const globePanel = document.getElementById('globe-panel');
const globeTitleEl = globePanel?.querySelector('h3');
const globeDescEl = document.getElementById('globe-desc');
const globeCitiesEl = document.getElementById('globe-cities');
const btnShowGlobePanel = document.getElementById('btn-show-globe-panel');
const btnCollapseGlobe = document.getElementById('btn-collapse-globe');
const btnShowSkyPanel = document.getElementById('btn-show-sky-panel');
const btnCollapseSky = document.getElementById('btn-collapse-sky');
const btnHudBack = document.getElementById('btn-hud-back');
const btnGlobeSpin = document.getElementById('btn-globe-spin');

btnHudBack?.addEventListener('click', resetOverviewCamera);

function setGlobePanelCollapsed(collapsed) {
  if (!globePanel) return;
  globePanel.classList.toggle('collapsed', collapsed);
  btnShowGlobePanel?.classList.toggle('hidden', !collapsed || !state.earthGlobeMode);
}

function setSkyPanelCollapsed(collapsed) {
  if (!skyPanel) return;
  skyPanel.classList.toggle('collapsed', collapsed);
  btnShowSkyPanel?.classList.toggle('hidden', !collapsed || !state.earthSkyMode);
}

btnCollapseGlobe?.addEventListener('click', () => {
  setGlobePanelCollapsed(true);
  syncShareUrlNow();
});
btnShowGlobePanel?.addEventListener('click', () => {
  setGlobePanelCollapsed(false);
  syncShareUrlNow();
});
btnCollapseSky?.addEventListener('click', () => setSkyPanelCollapsed(true));
btnShowSkyPanel?.addEventListener('click', () => setSkyPanelCollapsed(false));
const globeTyphoonsEl = document.getElementById('globe-typhoons');
const globeTyphoonStagesEl = document.getElementById('globe-typhoon-stages');
const globeCurrentsEl = document.getElementById('globe-currents');
const globeWeatherEl = document.getElementById('globe-weather');
const globeLandmarksBarEl = document.getElementById('globe-landmarks-bar');
const btnHudPrev = document.getElementById('btn-hud-prev');
const btnGlobePrev = document.getElementById('btn-globe-prev');
const btnCityBackGlobe = document.getElementById('btn-city-back-globe');
const btnExitGlobe = document.getElementById('btn-exit-globe');
const globeFeatureButtonsEl = document.getElementById('globe-feature-buttons');
const btnGlobeClouds = document.getElementById('btn-globe-clouds');
const btnGlobeWater = document.getElementById('btn-globe-water');
const btnGlobeAxis = document.getElementById('btn-globe-axis');
const btnGlobeTyphoon = document.getElementById('btn-globe-typhoon');
const btnGlobeCurrents = document.getElementById('btn-globe-currents');
const btnGlobeWeather = document.getElementById('btn-globe-weather');
const btnGlobeLandmarks = document.getElementById('btn-globe-landmarks');
const btnGlobeLandmarkTour = document.getElementById('btn-globe-landmark-tour');
const btnGlobeDive = document.getElementById('btn-globe-dive');

const GLOBE_RADIUS = 3.0;
const GLOBE_TEX_BASE = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/';
const EARTH_TOPO_URL = './src/assets/earth-bathymetry.jpg?v=373';
const THREEX_TEX_BASE = 'https://cdn.jsdelivr.net/gh/jeromeetienne/threex.planets@master/images/';
const REAL_PLANET_TEX_FILES = {
  sun: 'sunmap.jpg',
  mercury: 'mercurymap.jpg',
  venus: 'venusmap.jpg',
  mars: 'marsmap1k.jpg',
  jupiter: 'jupitermap.jpg',
  saturn: 'saturnmap.jpg',
  uranus: 'uranusmap.jpg',
  neptune: 'neptunemap.jpg'
};
const realPlanetTexCache = new Map();
let worldAtlasFeaturesPromise = null;
let worldAtlasFeatures = null;
let selectedTerritoryCountryId = null;
let territoryCanvas = null;
let territoryCtx = null;
let territoryTex = null;
let globeTerritoryMesh = null;
let inspectTexLoader = null;
let standaloneGlobeRoot = null;
let globeTiltGroup = null;
let globeSphere = null;
let globeClouds = null;
let globeAtmo = null;
let globeRing = null;
let globeAxisGroup = null;
let globePinsGroup = null;
let landmarkPinsGroup = null;
let globeCityMarker = null;
let globeKeyLight = null;
let globeFillLight = null;
let earthGlobeMat = null;
let earthColorMap = null;
let earthSpecularMap = null;
let earthTopoMap = null;
let dryEarthTexture = null;
let oceanPinsGroup = null;
let divePinsGroup = null; // 🤿 바닷속 탐험: 지구본 위 다이빙 장소 핀 (눌러서 들어감)
const divePinEntries = new Map(); // id -> { dot, labelObj, btn }
let selectedDiveId = null;
let typhoonGroup = null;
const typhoonEntries = new Map();
let typhoonPhase = 0;
let currentGroup = null;
const currentEntries = new Map();
let currentPhase = 0;
let weatherPinsGroup = null;
const weatherPinEntries = new Map();
let weatherCache = null;
let weatherCacheTime = 0;
const ESRI_TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';
let satTileGroup = null;
const satTileCache = new Map();
let lastSatTileKey = '';
let globeLandmarksGroup = null;
const globeLandmarkEntries = new Map();
let globeLandmarksBuilt = false;
const globeLandmarkLoader = new GLTFLoader();
const globeDracoLoader = new DRACOLoader();
globeDracoLoader.setDecoderPath('./src/assets/draco/');
globeDracoLoader.setWorkerLimit(1);
globeLandmarkLoader.setDRACOLoader(globeDracoLoader);
const cityController = createCityDioramaController({ scene, camera, controls, ambientLight, renderer });
if (typeof window !== 'undefined') {
  window.__getLandmarkLodState = () => cityController.getLandmarkLodState?.();
}
let cityLodBtnEl = null;
let lastCityLodUiAt = 0;
const oceanController = createOceanController({
  scene,
  camera,
  controls,
  ambientLight,
  // 바닷속 '다른 바다 보기' → 지구본으로 나와서 다이빙 핀을 고름
  onGlobePick: () => {
    exitOceanDive(true);
    openDiveMenu();
    scheduleUrlSync();
  }
});
let moonGlobeMat = null;
let sunGlobeMat = null;
let planetGlobeMat = null;
let saturnRingTex = null;
let savedPlayStateForGlobe = true;

function setSolarSystemVisible(visible) {
  for (const entry of bodyEntries.values()) {
    entry.orbitGroup.visible = visible;
    if (entry.orbitLine) entry.orbitLine.visible = visible && state.showOrbits;
    if (entry.labelObj) entry.labelObj.visible = visible && state.showLabels;
  }
  asteroidMesh.visible = visible;
  constellationGroup.visible = visible && state.showConstellations;
  for (const cEntry of constellationEntries.values()) {
    cEntry.labelObj.visible = visible && state.showConstellations;
  }
  sunLight.visible = visible;
}

function initStandaloneGlobe() {
  if (standaloneGlobeRoot) return;

  standaloneGlobeRoot = new THREE.Group();
  standaloneGlobeRoot.visible = false;
  scene.add(standaloneGlobeRoot);

  globeKeyLight = new THREE.DirectionalLight(0xfff8eb, 1.55);
  globeKeyLight.position.set(10, 6, 12);
  standaloneGlobeRoot.add(globeKeyLight);

  globeFillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
  globeFillLight.position.set(-10, -4, -8);
  standaloneGlobeRoot.add(globeFillLight);

  globeTiltGroup = new THREE.Group();
  globeTiltGroup.rotation.z = THREE.MathUtils.degToRad(23.44);
  standaloneGlobeRoot.add(globeTiltGroup);

  const texLoader = new THREE.TextureLoader();
  texLoader.setCrossOrigin('anonymous');
  inspectTexLoader = texLoader;

  let earthColorReady = false;
  const colorMap = texLoader.load(`${GLOBE_TEX_BASE}earth_atmos_2048.jpg`, () => {
    earthColorReady = true;
  }, undefined, () => {
    earthColorReady = true;
    globeSphere.material.map = createEarthTexture();
    globeSphere.material.needsUpdate = true;
  });
  colorMap.isEarthReady = () => earthColorReady;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const normalMap = texLoader.load(`${GLOBE_TEX_BASE}earth_normal_2048.jpg`);
  const specularMap = texLoader.load(`${GLOBE_TEX_BASE}earth_specular_2048.jpg`);
  const cloudsMap = texLoader.load(`${GLOBE_TEX_BASE}earth_clouds_1024.png`, undefined, undefined, () => {
    globeClouds.material.map = createEarthCloudsTexture();
    globeClouds.material.needsUpdate = true;
  });

  const moonMap = texLoader.load(`${GLOBE_TEX_BASE}moon_1024.jpg`, undefined, undefined, () => {
    moonGlobeMat.map = createCraterTexture('#b7bcc7', '#7f8694', 101);
    moonGlobeMat.needsUpdate = true;
  });
  moonMap.colorSpace = THREE.SRGBColorSpace;

  earthColorMap = colorMap;
  earthSpecularMap = specularMap;
  earthGlobeMat = new THREE.MeshPhongMaterial({
    map: colorMap,
    normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    specularMap,
    specular: new THREE.Color(0x5588bb),
    shininess: 28
  });

  moonGlobeMat = new THREE.MeshStandardMaterial({
    map: moonMap,
    roughness: 0.9,
    metalness: 0.02
  });

  sunGlobeMat = new THREE.MeshBasicMaterial({
    map: createSunTexture()
  });

  planetGlobeMat = new THREE.MeshStandardMaterial({
    roughness: 0.78,
    metalness: 0.05
  });

  globeSphere = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS, 160, 160),
    earthGlobeMat
  );
  globeTiltGroup.add(globeSphere);

  globeClouds = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS * 1.008, 96, 96),
    new THREE.MeshLambertMaterial({
      map: cloudsMap,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    })
  );
  globeTiltGroup.add(globeClouds);

  globeAtmo = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS * 1.036, 64, 64),
    new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.22,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  globeTiltGroup.add(globeAtmo);

  saturnRingTex = createSaturnRingTexture();
  globeRing = new THREE.Mesh(
    createRadialRingGeometry(GLOBE_RADIUS * 1.35, GLOBE_RADIUS * 2.45, 96),
    new THREE.MeshStandardMaterial({
      map: saturnRingTex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      roughness: 0.8
    })
  );
  globeRing.rotation.x = Math.PI / 2;
  globeRing.visible = false;
  globeTiltGroup.add(globeRing);

  // Axial rod + equator ring
  globeAxisGroup = new THREE.Group();
  globeTiltGroup.add(globeAxisGroup);

  const axisRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, GLOBE_RADIUS * 2.45, 16),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.68 })
  );
  globeAxisGroup.add(axisRod);

  const eqRing = new THREE.Mesh(
    new THREE.TorusGeometry(GLOBE_RADIUS * 1.014, 0.014, 10, 128),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.72 })
  );
  eqRing.rotation.x = Math.PI / 2;
  globeAxisGroup.add(eqRing);

  // Country territory highlight overlay sphere
  territoryCanvas = document.createElement('canvas');
  territoryCanvas.width = 2048;
  territoryCanvas.height = 1024;
  territoryCtx = territoryCanvas.getContext('2d');
  territoryTex = new THREE.CanvasTexture(territoryCanvas);
  territoryTex.colorSpace = THREE.SRGBColorSpace;
  globeTerritoryMesh = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS * 1.012, 96, 96),
    new THREE.MeshBasicMaterial({
      map: territoryTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    })
  );
  globeTerritoryMesh.renderOrder = 5;
  globeTerritoryMesh.visible = false;
  globeSphere.add(globeTerritoryMesh);

  // Country pins attached to globeSphere
  globePinsGroup = new THREE.Group();
  globeSphere.add(globePinsGroup);

  landmarkPinsGroup = new THREE.Group();
  globeSphere.add(landmarkPinsGroup);

  oceanPinsGroup = new THREE.Group();
  oceanPinsGroup.visible = false;
  globeSphere.add(oceanPinsGroup);

  const oceanDotGeo = new THREE.SphereGeometry(0.044, 10, 10);
  const oceanDotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  for (const lm of OCEAN_FLOOR_LANDMARKS) {
    const lat = THREE.MathUtils.degToRad(lm.lat);
    const lon = THREE.MathUtils.degToRad(lm.lon);
    const r = GLOBE_RADIUS * 1.012;
    const x = r * Math.cos(lat) * Math.cos(lon);
    const y = r * Math.sin(lat);
    const z = -r * Math.cos(lat) * Math.sin(lon);

    const dot = new THREE.Mesh(oceanDotGeo, oceanDotMat);
    dot.position.set(x, y, z);
    oceanPinsGroup.add(dot);

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'globe-pin-label';
    pinBtn.style.borderColor = 'rgba(56, 189, 248, 0.75)';
    pinBtn.textContent = `${lm.emoji} ${lm.name}`;
    pinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      globeDescEl.textContent = `🏜️ ${lm.name} — ${lm.desc}`;
      highlightLandmarkRegion(lm.lat, lm.lon, lm.radiusDeg || 15);
      const pinWorld = new THREE.Vector3();
      dot.getWorldPosition(pinWorld);
      const dir = pinWorld.normalize();
      const curDist = THREE.MathUtils.clamp(camera.position.length(), GLOBE_RADIUS * 1.38, GLOBE_RADIUS * 4.5);
      controls.target.set(0, 0, 0);
      camera.position.copy(dir.multiplyScalar(curDist));
      setGlobePanelCollapsed(false);
      scheduleUrlSync();
    });

    const labelObj = new CSS2DObject(pinBtn);
    labelObj.position.set(x * 1.05, y * 1.05, z * 1.05);
    labelObj.visible = false;
    oceanPinsGroup.add(labelObj);
    dot.userData.labelObj = labelObj;
  }

  // 🤿 다이빙 장소 핀: 바닷속 탐험 메뉴를 열었을 때만 보임. 핀을 누르면 그 바다로 들어감
  divePinsGroup = new THREE.Group();
  divePinsGroup.visible = false;
  globeSphere.add(divePinsGroup);
  const diveDotGeo = new THREE.SphereGeometry(0.05, 14, 14);
  for (const site of DIVE_SITES) {
    const pos = latLonToSphereVec(site.lat, site.lon, GLOBE_RADIUS * 1.012);
    const dot = new THREE.Mesh(diveDotGeo, new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    dot.position.copy(pos);
    divePinsGroup.add(dot);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'globe-pin-label dive-pin';
    btn.innerHTML = `<span>${site.emoji} ${site.shortName}</span><b>🤿 들어가기</b>`;
    btn.title = `${site.name} — 눌러서 바닷속으로 들어가요`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      enterOceanDive(site.id);
    });
    const labelObj = new CSS2DObject(btn);
    labelObj.position.copy(pos).multiplyScalar(1.05);
    labelObj.visible = false;
    divePinsGroup.add(labelObj);
    dot.userData.labelObj = labelObj;
    divePinEntries.set(site.id, { dot, labelObj, btn });
  }

  globeCityMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  globeCityMarker.visible = false;
  globeSphere.add(globeCityMarker);

  initTyphoonOverlays();
  initOceanCurrentOverlays();
  initWeatherPins();
  initGlobeLandmarkGroup();
  initSatelliteTileLayer();

  const pinDotGeo = new THREE.SphereGeometry(0.036, 10, 10);
  const pinDotMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });

  for (const c of COUNTRIES) {
    const lat = THREE.MathUtils.degToRad(c.lat);
    const lon = THREE.MathUtils.degToRad(c.lon);
    const r = GLOBE_RADIUS * 1.01;
    const x = r * Math.cos(lat) * Math.cos(lon);
    const y = r * Math.sin(lat);
    const z = -r * Math.cos(lat) * Math.sin(lon);

    const dot = new THREE.Mesh(pinDotGeo, pinDotMat);
    dot.position.set(x, y, z);
    globePinsGroup.add(dot);

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'globe-pin-label';
    pinBtn.title = c.name;

    const flagImg = document.createElement('img');
    flagImg.src = `https://flagcdn.com/w20/${c.id}.png`;
    flagImg.alt = c.name;
    flagImg.loading = 'lazy';
    flagImg.addEventListener('error', () => flagImg.remove());
    const labelSpan = document.createElement('span');
    labelSpan.textContent = c.name.split(' ')[0];
    pinBtn.append(flagImg, labelSpan);

    pinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.inspectCountryId = c.id;
      state.inspectCityName = null;
      const details = GLOBE_COUNTRY_DETAILS[c.id];
      globeDescEl.textContent = `${c.emoji} ${c.name} — ${details ? details.desc : getCountrySkyHint(c)}`;
      if (globeCityMarker) globeCityMarker.visible = false;
      highlightCountryTerritory(c.id);

      const renderCountryInitialView = () => {
        if (!globeCitiesEl) return;
        globeDescEl.textContent = `${c.emoji} ${c.name} — ${details ? details.desc : getCountrySkyHint(c)}`;
        globeCitiesEl.innerHTML = '';
        if (details && details.cities && details.cities.length > 0) {
          for (const city of details.cities) {
            const cBtn = document.createElement('button');
            cBtn.type = 'button';
            cBtn.className = 'globe-city-btn';
            cBtn.dataset.city = city.name;
            cBtn.textContent = `📍 ${city.name}`;
            cBtn.addEventListener('click', () => {
              state.inspectCityName = city.name;
              globeCitiesEl.querySelectorAll('.globe-city-btn').forEach((b) => b.classList.remove('active'));
              cBtn.classList.add('active');
              globeDescEl.textContent = `${c.emoji} ${city.name} — ${city.desc}`;
              const cLat = THREE.MathUtils.degToRad(city.lat);
              const cLon = THREE.MathUtils.degToRad(city.lon);
              const cr = GLOBE_RADIUS * 1.015;
              const cx = cr * Math.cos(cLat) * Math.cos(cLon);
              const cy = cr * Math.sin(cLat);
              const cz = -cr * Math.cos(cLat) * Math.sin(cLon);
              if (globeCityMarker) {
                globeCityMarker.position.set(cx, cy, cz);
                globeCityMarker.visible = true;
                const cityWorld = new THREE.Vector3();
                globeCityMarker.getWorldPosition(cityWorld);
                const cDir = cityWorld.normalize();
                const zoomDist = THREE.MathUtils.clamp(camera.position.length(), GLOBE_RADIUS * 1.38, GLOBE_RADIUS * 3.2);
                controls.target.set(0, 0, 0);
                camera.position.copy(cDir.multiplyScalar(zoomDist));
              }
            });
            globeCitiesEl.appendChild(cBtn);
          }
        }
        const countryLandmarks = TOURIST_LANDMARKS.filter((lm) => lm.countryId === c.id);
        if ((c.id === 'kr' || c.id === 'jp') && countryLandmarks.length > 0) {
          const isKr = c.id === 'kr';
          const lmMenuBtn = document.createElement('button');
          lmMenuBtn.type = 'button';
          lmMenuBtn.className = 'globe-city-btn';
          lmMenuBtn.style.borderColor = 'rgba(251, 191, 36, 0.72)';
          lmMenuBtn.style.background = 'rgba(251, 191, 36, 0.16)';
          lmMenuBtn.style.color = '#fef3c7';
          lmMenuBtn.textContent = isKr ? `🏙️ 대한민국 3D 도시 (${countryLandmarks.length}곳)` : `🗾 일본 주요 도시 (${countryLandmarks.length}곳 3D)`;
          lmMenuBtn.addEventListener('click', () => {
            globeDescEl.textContent = isKr
              ? '🏙️ 대한민국 3D 도시 — 원하는 도시를 누르면 실제 지형·건물 3D 시뮬레이션으로 들어가요!'
              : '🗾 일본 주요 도시 고증 3D 시뮬레이션 — 실제 국토지리원 지형(DEM)과 역사 건축 고증으로 구현한 도시로 이동해요!';
            globeCitiesEl.innerHTML = '';
            for (const lm of countryLandmarks) {
              const lBtn = document.createElement('button');
              lBtn.type = 'button';
              lBtn.className = 'globe-city-btn';
              lBtn.style.borderColor = 'rgba(251, 191, 36, 0.72)';
              lBtn.style.background = 'rgba(251, 191, 36, 0.16)';
              lBtn.style.color = '#fef3c7';
              const labelName = lm.id === 'seoul-tower' ? '서울 전역 (남산·광화문·강남·한강)' : lm.name;
              lBtn.textContent = `${lm.emoji} ${labelName} (3D)`;
              lBtn.addEventListener('click', () => enterCityDiorama(lm));
              globeCitiesEl.appendChild(lBtn);
            }
            const globeLmBtn = document.createElement('button');
            globeLmBtn.type = 'button';
            globeLmBtn.className = 'globe-city-btn';
            globeLmBtn.textContent = '🌐 세계 도시 핀 보기';
            globeLmBtn.addEventListener('click', () => {
              state.globeShowLandmarks = true;
              btnGlobeLandmarks?.classList.add('active');
              applyGlobeLandmarksState(true);
              scheduleUrlSync();
            });
            globeCitiesEl.appendChild(globeLmBtn);

            const backCountryBtn = document.createElement('button');
            backCountryBtn.type = 'button';
            backCountryBtn.className = 'globe-city-btn';
            backCountryBtn.textContent = '← 돌아가기';
            backCountryBtn.addEventListener('click', renderCountryInitialView);
            globeCitiesEl.appendChild(backCountryBtn);
          });
          globeCitiesEl.appendChild(lmMenuBtn);
        } else {
          for (const lm of countryLandmarks) {
            const lBtn = document.createElement('button');
            lBtn.type = 'button';
            lBtn.className = 'globe-city-btn';
            lBtn.style.borderColor = 'rgba(251, 191, 36, 0.72)';
            lBtn.style.background = 'rgba(251, 191, 36, 0.16)';
            lBtn.style.color = '#fef3c7';
            lBtn.textContent = `${lm.emoji} ${lm.name} (3D)`;
            lBtn.addEventListener('click', () => enterCityDiorama(lm));
            globeCitiesEl.appendChild(lBtn);
          }
        }
        if (globeCitiesEl.childElementCount > 0) {
          globeCitiesEl.classList.remove('hidden');
        } else {
          globeCitiesEl.classList.add('hidden');
        }
      };
      renderCountryInitialView();

      const pinWorld = new THREE.Vector3();
      dot.getWorldPosition(pinWorld);
      const dir = pinWorld.normalize();
      const curDist = THREE.MathUtils.clamp(camera.position.length(), GLOBE_RADIUS * 1.38, GLOBE_RADIUS * 4.5);
      controls.target.set(0, 0, 0);
      camera.position.copy(dir.multiplyScalar(curDist));
      setGlobePanelCollapsed(false);
      scheduleUrlSync();
    });

    const labelObj = new CSS2DObject(pinBtn);
    labelObj.position.set(x * 1.045, y * 1.045, z * 1.045);
    labelObj.visible = false;
    globePinsGroup.add(labelObj);
    dot.userData.labelObj = labelObj;
    dot.userData.countryId = c.id;
    dot.userData.pinBtn = pinBtn;
  }
}

function setGlobePinLabelsVisible(visible) {
  if (!globePinsGroup) return;
  globePinsGroup.visible = visible;
  globePinsGroup.children.forEach((child) => {
    if (child.userData.labelObj) {
      child.userData.labelObj.visible = visible;
    }
  });
}

function clearLandmarkPins() {
  if (!landmarkPinsGroup) return;
  landmarkPinsGroup.children.forEach((child) => {
    if (child.element) child.element.remove();
  });
  landmarkPinsGroup.clear();
  landmarkPinsGroup.visible = false;
}

function highlightLandmarkRegion(lat, lon, radiusDeg = 16) {
  if (!territoryCtx || !territoryCanvas) return;
  const W = territoryCanvas.width;
  const H = territoryCanvas.height;
  territoryCtx.clearRect(0, 0, W, H);

  const cx = ((lon + 180) / 360) * W;
  const cy = ((90 - lat) / 180) * H;
  const ry = (radiusDeg / 180) * H;
  const cosLat = Math.max(0.25, Math.cos(THREE.MathUtils.degToRad(lat)));
  const rx = ((radiusDeg / cosLat) / 360) * W;

  for (const shiftX of [0, -W, W]) {
    const px = cx + shiftX;
    territoryCtx.save();
    territoryCtx.translate(px, cy);
    territoryCtx.scale(rx, ry);

    const grad = territoryCtx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
    grad.addColorStop(0, 'rgba(255, 224, 120, 0.52)');
    grad.addColorStop(0.65, 'rgba(255, 209, 102, 0.28)');
    grad.addColorStop(1, 'rgba(255, 209, 102, 0)');
    territoryCtx.fillStyle = grad;
    territoryCtx.beginPath();
    territoryCtx.arc(0, 0, 1, 0, Math.PI * 2);
    territoryCtx.fill();

    territoryCtx.strokeStyle = 'rgba(255, 240, 160, 0.92)';
    territoryCtx.lineWidth = 3 / Math.max(rx, ry);
    territoryCtx.beginPath();
    territoryCtx.arc(0, 0, 0.95, 0, Math.PI * 2);
    territoryCtx.stroke();
    territoryCtx.restore();
  }

  if (territoryTex) territoryTex.needsUpdate = true;
  if (globeTerritoryMesh) globeTerritoryMesh.visible = true;
}

function buildLandmarkPins(bodyId, bodyEmoji) {
  clearLandmarkPins();
  const info = BODY_LANDMARKS[bodyId];
  if (!info || !landmarkPinsGroup) return;

  const dotGeo = new THREE.SphereGeometry(0.042, 10, 10);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });

  info.landmarks.forEach((lm, lmIdx) => {
    const lat = THREE.MathUtils.degToRad(lm.lat);
    const lon = THREE.MathUtils.degToRad(lm.lon);
    const r = GLOBE_RADIUS * 1.012;
    const x = r * Math.cos(lat) * Math.cos(lon);
    const y = r * Math.sin(lat);
    const z = -r * Math.cos(lat) * Math.sin(lon);

    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.set(x, y, z);
    landmarkPinsGroup.add(dot);

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'globe-pin-label';
    pinBtn.textContent = `${lm.emoji} ${lm.name}`;
    pinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.inspectLandmarkIdx = lmIdx;
      globeDescEl.textContent = `${bodyEmoji} ${lm.name} — ${lm.desc}`;
      highlightLandmarkRegion(lm.lat, lm.lon, lm.radiusDeg || 16);
      const pinWorld = new THREE.Vector3();
      dot.getWorldPosition(pinWorld);
      const dir = pinWorld.normalize();
      const curDist = THREE.MathUtils.clamp(camera.position.length(), GLOBE_RADIUS * 1.38, GLOBE_RADIUS * 4.5);
      controls.target.set(0, 0, 0);
      camera.position.copy(dir.multiplyScalar(curDist));
      setGlobePanelCollapsed(false);
      scheduleUrlSync();
    });

    const labelObj = new CSS2DObject(pinBtn);
    labelObj.position.set(x * 1.05, y * 1.05, z * 1.05);
    landmarkPinsGroup.add(labelObj);
    dot.userData.labelObj = labelObj;
    dot.userData.lmIdx = lmIdx;
    dot.userData.pinBtn = pinBtn;
  });
  landmarkPinsGroup.visible = true;
}

function getOrLoadRealPlanetTexture(bodyId, targetMat, fallbackTex) {
  if (realPlanetTexCache.has(bodyId)) {
    return realPlanetTexCache.get(bodyId);
  }
  const file = REAL_PLANET_TEX_FILES[bodyId];
  if (!file || !inspectTexLoader) return fallbackTex;

  const tex = inspectTexLoader.load(
    `${THREEX_TEX_BASE}${file}`,
    () => {
      if (state.earthGlobeMode && state.inspectBodyId === bodyId) {
        targetMat.map = tex;
        targetMat.needsUpdate = true;
      }
    },
    undefined,
    () => {
      realPlanetTexCache.set(bodyId, fallbackTex);
      if (state.earthGlobeMode && state.inspectBodyId === bodyId) {
        targetMat.map = fallbackTex;
        targetMat.needsUpdate = true;
      }
    }
  );
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  realPlanetTexCache.set(bodyId, tex);
  return tex;
}

function loadWorldAtlas() {
  if (worldAtlasFeatures) return Promise.resolve(worldAtlasFeatures);
  if (worldAtlasFeaturesPromise) return worldAtlasFeaturesPromise;

  worldAtlasFeaturesPromise = Promise.all([
    fetch('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json').then((r) => r.json()),
    import('https://cdn.jsdelivr.net/npm/topojson-client@3/+esm')
  ])
    .then(([topology, topojson]) => {
      const geo = topojson.feature(topology, topology.objects.countries);
      worldAtlasFeatures = new Map();
      for (const f of geo.features) {
        if (f.id != null) {
          const key = String(f.id).padStart(3, '0');
          if (!worldAtlasFeatures.has(key)) worldAtlasFeatures.set(key, []);
          worldAtlasFeatures.get(key).push(f);
        }
      }
      if (selectedTerritoryCountryId && state.earthGlobeMode && state.inspectBodyId === 'earth') {
        drawCountryTerritory(selectedTerritoryCountryId);
      }
      return worldAtlasFeatures;
    })
    .catch(() => {
      worldAtlasFeaturesPromise = null;
      return null;
    });

  return worldAtlasFeaturesPromise;
}

function clearCountryTerritory() {
  selectedTerritoryCountryId = null;
  if (territoryCtx && territoryCanvas) {
    territoryCtx.clearRect(0, 0, territoryCanvas.width, territoryCanvas.height);
    if (territoryTex) territoryTex.needsUpdate = true;
  }
  if (globeTerritoryMesh) globeTerritoryMesh.visible = false;
}

function drawGeoRing(ctx, ring, W, H, shiftX = 0) {
  let prevLon = ring[0][0];
  for (let i = 0; i < ring.length; i++) {
    let lon = ring[i][0];
    const lat = ring[i][1];
    while (lon - prevLon > 180) lon -= 360;
    while (lon - prevLon < -180) lon += 360;
    prevLon = lon;
    const x = ((lon + 180) / 360) * W + shiftX;
    const y = ((90 - lat) / 180) * H;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawCountryTerritory(countryId) {
  if (!territoryCtx || !territoryCanvas || !worldAtlasFeatures) return;
  const isoNum = COUNTRY_ISO_NUMERIC[countryId];
  const features = isoNum ? worldAtlasFeatures.get(isoNum) : null;
  const W = territoryCanvas.width;
  const H = territoryCanvas.height;
  territoryCtx.clearRect(0, 0, W, H);

  if (!features || features.length === 0) {
    if (territoryTex) territoryTex.needsUpdate = true;
    if (globeTerritoryMesh) globeTerritoryMesh.visible = false;
    return;
  }

  territoryCtx.save();
  territoryCtx.fillStyle = 'rgba(255, 209, 102, 0.5)';
  territoryCtx.strokeStyle = 'rgba(255, 244, 170, 0.98)';
  territoryCtx.lineWidth = 3.5;
  territoryCtx.lineJoin = 'round';

  for (const feature of features) {
    if (!feature.geometry) continue;
    const polys =
      feature.geometry.type === 'Polygon'
        ? [feature.geometry.coordinates]
        : feature.geometry.type === 'MultiPolygon'
          ? feature.geometry.coordinates
          : [];

    for (const poly of polys) {
      for (const shiftX of [0, -W, W]) {
        territoryCtx.beginPath();
        for (const ring of poly) {
          if (ring.length >= 3) drawGeoRing(territoryCtx, ring, W, H, shiftX);
        }
        territoryCtx.fill('evenodd');
        territoryCtx.stroke();
      }
    }
  }
  territoryCtx.restore();

  if (territoryTex) territoryTex.needsUpdate = true;
  if (globeTerritoryMesh) globeTerritoryMesh.visible = true;
}

function highlightCountryTerritory(countryId) {
  selectedTerritoryCountryId = countryId;
  if (worldAtlasFeatures) {
    drawCountryTerritory(countryId);
  } else {
    loadWorldAtlas();
  }
}

function enterEarthGlobeMode(bodyId = 'earth') {
  closeDiveMenu(false);
  initStandaloneGlobe();
  if (state.earthSkyMode) exitEarthSkyView();
  if (typeof eventsController !== 'undefined' && eventsController.isActive()) {
    eventsController.exitEvent();
  }

  const targetEntry = bodyEntries.get(bodyId);
  if (!targetEntry) return;
  const bodyData = targetEntry.data;
  const isEarth = bodyId === 'earth';

  state.earthGlobeMode = true;
  state.inspectBodyId = bodyId;
  state.inspectCountryId = null;
  state.inspectCityName = null;
  state.inspectLandmarkIdx = null;
  state.selectedId = null;
  hasPrevTarget = false;
  updateSelectedUI(null);

  savedPlayStateForGlobe = state.isPlaying;
  state.isPlaying = false;
  btnPlayPause.textContent = '▶️ 재생';

  setSolarSystemVisible(false);
  standaloneGlobeRoot.visible = true;
  globeTiltGroup.rotation.z = THREE.MathUtils.degToRad(bodyData.axialTiltDeg || 0);
  globeSphere.rotation.y = 0;
  standaloneGlobeRoot.updateMatrixWorld(true);

  if (isEarth) {
    globeSphere.material = earthGlobeMat;
    applyEarthWaterState();
    btnGlobeClouds?.classList.remove('hidden');
    btnGlobeWater?.classList.remove('hidden');
    btnGlobeTyphoon?.classList.remove('hidden');
    btnGlobeCurrents?.classList.remove('hidden');
    btnGlobeWeather?.classList.remove('hidden');
    btnGlobeLandmarks?.classList.remove('hidden');
  } else if (bodyId === 'moon') {
    globeSphere.material = moonGlobeMat;
    globeClouds.visible = false;
    globeAtmo.visible = false;
    btnGlobeClouds?.classList.add('hidden');
    btnGlobeWater?.classList.add('hidden');
    btnGlobeTyphoon?.classList.add('hidden');
    btnGlobeCurrents?.classList.add('hidden');
    btnGlobeWeather?.classList.add('hidden');
    btnGlobeLandmarks?.classList.add('hidden');
  } else if (bodyId === 'sun') {
    const sunReal = getOrLoadRealPlanetTexture('sun', sunGlobeMat, createSunTexture());
    sunGlobeMat.map = sunReal;
    sunGlobeMat.needsUpdate = true;
    globeSphere.material = sunGlobeMat;
    globeClouds.visible = false;
    globeAtmo.material.color.setHex(0xffb703);
    globeAtmo.material.opacity = 0.28;
    globeAtmo.visible = true;
    btnGlobeClouds?.classList.add('hidden');
    btnGlobeWater?.classList.add('hidden');
    btnGlobeTyphoon?.classList.add('hidden');
    btnGlobeCurrents?.classList.add('hidden');
    btnGlobeWeather?.classList.add('hidden');
    btnGlobeLandmarks?.classList.add('hidden');
  } else {
    const fallbackTex = targetEntry.mesh?.material?.map || getTextureForBody(bodyId);
    planetGlobeMat.map = getOrLoadRealPlanetTexture(bodyId, planetGlobeMat, fallbackTex);
    planetGlobeMat.needsUpdate = true;
    globeSphere.material = planetGlobeMat;
    globeClouds.visible = false;
    globeAtmo.visible = bodyId === 'venus' || bodyId === 'neptune' || bodyId === 'uranus';
    if (globeAtmo.visible) {
      globeAtmo.material.color.setHex(bodyId === 'venus' ? 0xfbbf24 : 0x38bdf8);
      globeAtmo.material.opacity = 0.16;
    }
    btnGlobeClouds?.classList.add('hidden');
    btnGlobeWater?.classList.add('hidden');
    btnGlobeTyphoon?.classList.add('hidden');
    btnGlobeCurrents?.classList.add('hidden');
    btnGlobeWeather?.classList.add('hidden');
    btnGlobeLandmarks?.classList.add('hidden');
  }
  if (!isEarth && state.globeShowTyphoons) {
    state.globeShowTyphoons = false;
    btnGlobeTyphoon?.classList.remove('active');
    applyTyphoonState(false);
  }
  if (!isEarth && state.globeShowCurrents) {
    state.globeShowCurrents = false;
    btnGlobeCurrents?.classList.remove('active');
    applyOceanCurrentState(false);
  }
  if (!isEarth && state.globeShowWeather) {
    state.globeShowWeather = false;
    btnGlobeWeather?.classList.remove('active');
    applyWeatherState(false);
  }
  if (!isEarth && state.globeShowLandmarks) {
    state.globeShowLandmarks = false;
    btnGlobeLandmarks?.classList.remove('active');
    applyGlobeLandmarksState(false);
  }

  if (bodyData.hasRings) {
    globeRing.visible = true;
    if (bodyId === 'saturn') {
      globeRing.material.map = saturnRingTex;
      globeRing.material.color.setHex(0xffffff);
      globeRing.material.opacity = 0.92;
    } else {
      globeRing.material.map = null;
      globeRing.material.color.setHex(0xbae6fd);
      globeRing.material.opacity = 0.35;
    }
    globeRing.material.needsUpdate = true;
  } else {
    globeRing.visible = false;
  }

  btnGlobeDive?.classList.toggle('hidden', !isEarth);
  btnGlobeLandmarkTour?.classList.toggle('hidden', !isEarth);
  if (globeAxisGroup) globeAxisGroup.visible = state.globeShowAxis;

  if (isEarth) {
    clearLandmarkPins();
    clearCountryTerritory();
    loadWorldAtlas();
    setGlobePinLabelsVisible(true);
  } else {
    clearCountryTerritory();
    setGlobePinLabelsVisible(false);
    buildLandmarkPins(bodyId, bodyData.emoji);
  }

  ambientLight.color.setHex(0xffffff);
  ambientLight.intensity = 1.05;

  controls.minDistance = isEarth ? GLOBE_RADIUS * 1.05 : GLOBE_RADIUS * 1.35;
  controls.maxDistance = GLOBE_RADIUS * (bodyData.hasRings ? 7.0 : 5.5);
  controls.target.set(0, 0, 0);

  const camDist = GLOBE_RADIUS * (bodyData.hasRings ? 3.8 : 2.9);
  if (isEarth) {
    const krDot = globePinsGroup?.children.find((ch) => ch.userData?.labelObj);
    const dir = new THREE.Vector3(0.4, 0.45, 0.8).normalize();
    if (krDot) {
      const pWorld = new THREE.Vector3();
      krDot.getWorldPosition(pWorld);
      dir.copy(pWorld).normalize();
    }
    camera.position.copy(dir.multiplyScalar(camDist));
  } else {
    camera.position.set(0, camDist * 0.32, camDist);
  }

  if (globeTitleEl) globeTitleEl.textContent = `${bodyData.emoji} ${bodyData.name} 자세히 보기`;
  if (btnShowGlobePanel) btnShowGlobePanel.textContent = `▲ ${bodyData.name} 설명·도구`;

  planetDockEl.classList.add('hidden');
  globePanel?.classList.remove('hidden');
  btnHudBack?.classList.remove('hidden');
  setGlobePanelCollapsed(true);
  if (globeCitiesEl) {
    globeCitiesEl.innerHTML = '';
    globeCitiesEl.classList.add('hidden');
  }
  if (globeCityMarker) globeCityMarker.visible = false;
  globeDescEl.textContent =
    BODY_LANDMARKS[bodyId]?.intro || '손가락이나 마우스로 돌려보고, 핀을 눌러 자세한 설명을 확인해보세요!';
}

function exitEarthGlobeMode() {
  if (!state.earthGlobeMode) return;
  state.earthGlobeMode = false;
  closeDiveMenu(false);

  if (standaloneGlobeRoot) standaloneGlobeRoot.visible = false;
  if (globeCityMarker) globeCityMarker.visible = false;
  if (oceanPinsGroup) {
    oceanPinsGroup.visible = false;
    oceanPinsGroup.children.forEach((ch) => {
      if (ch.userData.labelObj) ch.userData.labelObj.visible = false;
    });
  }
  if (typhoonGroup) {
    typhoonGroup.visible = false;
    for (const entry of typhoonEntries.values()) {
      entry.labelObj.visible = false;
    }
  }
  if (currentGroup) {
    currentGroup.visible = false;
    for (const entry of currentEntries.values()) {
      entry.labelObj.visible = false;
    }
  }
  if (weatherPinsGroup) {
    weatherPinsGroup.visible = false;
    for (const entry of weatherPinEntries.values()) {
      entry.labelObj.visible = false;
    }
  }
  if (globeLandmarksGroup) {
    globeLandmarksGroup.visible = false;
    for (const entry of globeLandmarkEntries.values()) {
      entry.labelObj.visible = false;
    }
  }
  if (state.cityMode) {
    if (landmarkTour?.isActive()) landmarkTour.stop(true);
    exitCityDiorama(false);
  }
  if (state.oceanMode) {
    exitOceanDive(false);
  }
  if (satTileGroup) {
    satTileGroup.visible = false;
  }
  lastSatTileKey = '';
  if (globeClouds?.material) globeClouds.material.opacity = 0.78;
  globeTyphoonsEl?.classList.add('hidden');
  globeTyphoonStagesEl?.classList.add('hidden');
  globeCurrentsEl?.classList.add('hidden');
  globeWeatherEl?.classList.add('hidden');
  globeLandmarksBarEl?.classList.add('hidden');
  clearCountryTerritory();
  setGlobePinLabelsVisible(false);
  clearLandmarkPins();
  setSolarSystemVisible(true);

  ambientLight.color.setHex(0x1f2b4d);
  ambientLight.intensity = 0.32;

  state.isPlaying = savedPlayStateForGlobe;
  btnPlayPause.textContent = state.isPlaying ? '⏸️ 멈춤' : '▶️ 재생';

  globePanel?.classList.add('hidden');
  btnShowGlobePanel?.classList.add('hidden');
  btnHudBack?.classList.add('hidden');
  btnHudPrev?.classList.add('hidden');
  btnGlobePrev?.classList.add('hidden');
  planetDockEl.classList.remove('hidden');

  controls.minDistance = 0.4;
  controls.maxDistance = 12000;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 1.0;
}

document.getElementById('btn-earth-globe')?.addEventListener('click', () => {
  enterEarthGlobeMode(state.selectedId || 'earth');
});
btnExitGlobe?.addEventListener('click', resetOverviewCamera);
btnCityBackGlobe?.addEventListener('click', () => {
  exitCityDiorama(true);
  scheduleUrlSync();
});

let lastCanGoPrev = false;
function syncPrevButtons() {
  const canPrev =
    state.earthGlobeMode &&
    (state.cityMode ||
      state.oceanMode ||
      state.diveMenu ||
      !!state.inspectCountryId ||
      state.globeShowTyphoons ||
      state.globeShowCurrents ||
      state.globeShowWeather ||
      state.globeShowLandmarks ||
      !state.globeShowWater);
  if (canPrev === lastCanGoPrev) return;
  lastCanGoPrev = canPrev;
  btnHudPrev?.classList.toggle('hidden', !canPrev);
  btnGlobePrev?.classList.toggle('hidden', !canPrev);
}

function goBackOneStep() {
  if (!state.earthGlobeMode) return;
  if (state.oceanMode) {
    exitOceanDive(true);
    scheduleUrlSync();
    return;
  }
  if (state.diveMenu) {
    closeDiveMenu();
    return;
  }
  if (state.cityMode) {
    exitCityDiorama(true);
    return;
  }
  if (state.globeShowTyphoons) {
    state.globeShowTyphoons = false;
    typhoonPaused = false;
    btnGlobeTyphoon?.classList.remove('active');
    applyTyphoonState(false);
    scheduleUrlSync();
    return;
  }
  if (state.globeShowCurrents) {
    state.globeShowCurrents = false;
    state.activeCurrentId = null;
    btnGlobeCurrents?.classList.remove('active');
    applyOceanCurrentState(false);
    scheduleUrlSync();
    return;
  }
  if (state.globeShowWeather) {
    state.globeShowWeather = false;
    btnGlobeWeather?.classList.remove('active');
    applyWeatherState(false);
    scheduleUrlSync();
    return;
  }
  if (state.globeShowLandmarks) {
    state.globeShowLandmarks = false;
    btnGlobeLandmarks?.classList.remove('active');
    applyGlobeLandmarksState(false);
    scheduleUrlSync();
    return;
  }
  if (!state.globeShowWater) {
    state.globeShowWater = true;
    btnGlobeWater?.classList.add('active');
    applyEarthWaterState();
    if (globeTitleEl) globeTitleEl.textContent = '🌍 지구 자세히 보기';
    if (globeDescEl) {
      globeDescEl.textContent = BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!';
    }
    scheduleUrlSync();
    return;
  }
  if (state.inspectCountryId) {
    state.inspectCountryId = null;
    state.inspectCityName = null;
    if (globeCitiesEl) {
      globeCitiesEl.innerHTML = '';
      globeCitiesEl.classList.add('hidden');
    }
    if (globeCityMarker) globeCityMarker.visible = false;
    clearCountryTerritory();
    if (globeTitleEl) globeTitleEl.textContent = '🌍 지구 자세히 보기';
    if (globeDescEl) {
      globeDescEl.textContent = BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!';
    }
    scheduleUrlSync();
    return;
  }
  resetOverviewCamera();
}

btnHudPrev?.addEventListener('click', goBackOneStep);
btnGlobePrev?.addEventListener('click', goBackOneStep);

btnGlobeSpin?.addEventListener('click', () => {
  state.globeAutoSpin = !state.globeAutoSpin;
  btnGlobeSpin.classList.toggle('active', state.globeAutoSpin);
});

function loadEarthTopoMap() {
  if (earthTopoMap) return earthTopoMap;
  if (!inspectTexLoader) return null;
  earthTopoMap = inspectTexLoader.load(EARTH_TOPO_URL, () => {
    dryEarthTexture = null; // rebuild dry texture with real ETOPO bathymetry
    if (state.earthGlobeMode && state.inspectBodyId === 'earth') {
      applyEarthWaterState();
    }
  });
  return earthTopoMap;
}

function getOrCreateDryEarthTexture() {
  if (dryEarthTexture) return dryEarthTexture;
  const colorImg = earthColorMap?.image;
  const specImg = earthSpecularMap?.image;
  if (!colorImg || !specImg || !colorImg.width || !specImg.width) {
    return earthColorMap;
  }

  const W = colorImg.width;
  const H = colorImg.height;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = W;
  cCanvas.height = H;
  const cCtx = cCanvas.getContext('2d');
  cCtx.drawImage(colorImg, 0, 0, W, H);
  const imgData = cCtx.getImageData(0, 0, W, H);
  const px = imgData.data;

  const sCanvas = document.createElement('canvas');
  sCanvas.width = W;
  sCanvas.height = H;
  const sCtx = sCanvas.getContext('2d');
  sCtx.drawImage(specImg, 0, 0, W, H);
  const spec = sCtx.getImageData(0, 0, W, H).data;

  let topo = null;
  const topoImg = earthTopoMap?.image;
  if (topoImg && topoImg.width) {
    const tCanvas = document.createElement('canvas');
    tCanvas.width = W;
    tCanvas.height = H;
    const tCtx = tCanvas.getContext('2d');
    tCtx.drawImage(topoImg, 0, 0, W, H);
    topo = tCtx.getImageData(0, 0, W, H).data;
  }

  for (let y = 0; y < H; y++) {
    const ny = (y / H) * Math.PI * 12;
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const r = px[idx];
      const g = px[idx + 1];
      const b = px[idx + 2];
      const waterMask = spec[idx]; // bright = ocean, dark = land

      if (waterMask > 95) {
        if (topo) {
          // Real global bathymetry: ~18 = deepest trenches, ~146 = sea level
          const elev = Math.min(1, Math.max(0, (topo[idx] - 18) / 128));
          // Deep trenches (#3a2e28) -> abyssal (#6a564a) -> ridges (#a88c72) -> shelves (#e0c2a0)
          let dr, dg, db;
          if (elev < 0.35) {
            const t = elev / 0.35;
            dr = 58 + t * 48;
            dg = 46 + t * 40;
            db = 40 + t * 34;
          } else if (elev < 0.7) {
            const t = (elev - 0.35) / 0.35;
            dr = 106 + t * 62;
            dg = 86 + t * 54;
            db = 74 + t * 40;
          } else {
            const t = (elev - 0.7) / 0.3;
            dr = 168 + t * 56;
            dg = 140 + t * 54;
            db = 114 + t * 46;
          }
          px[idx] = Math.round(dr);
          px[idx + 1] = Math.round(dg);
          px[idx + 2] = Math.round(db);
        } else {
          const shelf = Math.min(1, Math.max(0, (b - 45) / 140));
          const ridge = Math.sin(x * 0.045 + Math.cos(y * 0.06) * 2.2) * 10 + Math.cos(ny + x * 0.02) * 8;
          px[idx] = Math.min(255, Math.max(0, 108 + shelf * 78 + ridge));
          px[idx + 1] = Math.min(255, Math.max(0, 88 + shelf * 64 + ridge * 0.85));
          px[idx + 2] = Math.min(255, Math.max(0, 64 + shelf * 46 + ridge * 0.6));
        }
      } else {
        const isGreen = g > r + 4 && g > b;
        if (isGreen) {
          const luma = 0.3 * r + 0.59 * g + 0.11 * b;
          px[idx] = Math.min(255, luma * 1.15 + 32);
          px[idx + 1] = Math.min(255, luma * 0.96 + 18);
          px[idx + 2] = Math.min(255, luma * 0.72 + 4);
        } else if (r > 200 && g > 200 && b > 200) {
          px[idx] = 176;
          px[idx + 1] = 162;
          px[idx + 2] = 144;
        }
      }
    }
  }

  cCtx.putImageData(imgData, 0, 0);
  dryEarthTexture = new THREE.CanvasTexture(cCanvas);
  dryEarthTexture.colorSpace = THREE.SRGBColorSpace;
  dryEarthTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return dryEarthTexture;
}

function applyEarthWaterState() {
  if (!earthGlobeMat || !globeClouds || !globeAtmo) return;
  if (state.globeShowWater) {
    const topoMap = loadEarthTopoMap();
    earthGlobeMat.map = earthColorMap;
    earthGlobeMat.specularMap = earthSpecularMap;
    earthGlobeMat.displacementMap = null;
    earthGlobeMat.displacementScale = 0;
    earthGlobeMat.displacementBias = 0;
    earthGlobeMat.bumpMap = topoMap?.image ? topoMap : null;
    earthGlobeMat.bumpScale = topoMap?.image ? 0.045 : 0;
    earthGlobeMat.specular.setHex(0x5588bb);
    earthGlobeMat.shininess = 28;
    if (globeFillLight) {
      globeFillLight.color.setHex(0x93c5fd);
      globeFillLight.intensity = 0.55;
    }
    globeClouds.visible = state.globeShowClouds;
    globeAtmo.material.color.setHex(0x60a5fa);
    globeAtmo.material.opacity = 0.22;
    globeAtmo.visible = true;
    if (oceanPinsGroup) {
      oceanPinsGroup.visible = false;
      oceanPinsGroup.children.forEach((ch) => {
        if (ch.userData.labelObj) ch.userData.labelObj.visible = false;
      });
    }
  } else {
    const topoMap = loadEarthTopoMap();
    earthGlobeMat.map = getOrCreateDryEarthTexture();
    earthGlobeMat.specularMap = null;
    if (topoMap) {
      earthGlobeMat.displacementMap = topoMap;
      earthGlobeMat.displacementScale = 0.28;
      earthGlobeMat.displacementBias = -0.16;
      earthGlobeMat.bumpMap = topoMap;
      earthGlobeMat.bumpScale = 0.14;
    }
    earthGlobeMat.specular.setHex(0x111111);
    earthGlobeMat.shininess = 2;
    if (globeFillLight) {
      globeFillLight.color.setHex(0xffe8c8);
      globeFillLight.intensity = 1.05;
    }
    globeClouds.visible = false;
    globeAtmo.visible = false;
    if (oceanPinsGroup) oceanPinsGroup.visible = true;
  }
  earthGlobeMat.needsUpdate = true;
}

btnGlobeClouds?.addEventListener('click', () => {
  state.globeShowClouds = !state.globeShowClouds;
  btnGlobeClouds.classList.toggle('active', state.globeShowClouds);
  if (globeClouds && state.earthGlobeMode && state.inspectBodyId === 'earth') {
    globeClouds.visible = state.globeShowClouds && state.globeShowWater;
  }
});

btnGlobeWater?.addEventListener('click', () => {
  state.globeShowWater = !state.globeShowWater;
  btnGlobeWater.classList.toggle('active', state.globeShowWater);
  if (state.earthGlobeMode && state.inspectBodyId === 'earth') {
    applyEarthWaterState();
    state.inspectCountryId = null;
    if (globeCitiesEl) {
      globeCitiesEl.innerHTML = '';
      globeCitiesEl.classList.add('hidden');
    }
    if (globeCityMarker) globeCityMarker.visible = false;
    clearCountryTerritory();
    if (globeTitleEl) globeTitleEl.textContent = '🌍 지구 자세히 보기';
    if (!state.globeShowWater) {
      globeDescEl.textContent =
        '🏜️ 지구에서 물이 모두 사라졌어요! 바다가 있던 곳은 거대한 사막과 깊은 골짜기로 변하고, 구름과 초록 숲도 사라졌어요.';
      setGlobePanelCollapsed(false);
    } else {
      globeDescEl.textContent =
        BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!';
    }
    scheduleUrlSync();
  }
});

btnGlobeAxis?.addEventListener('click', () => {
  state.globeShowAxis = !state.globeShowAxis;
  btnGlobeAxis.classList.toggle('active', state.globeShowAxis);
  if (globeAxisGroup && state.earthGlobeMode) {
    globeAxisGroup.visible = state.globeShowAxis;
  }
});

function latLonToSphereVec(latDeg, lonDeg, radius) {
  const lat = THREE.MathUtils.degToRad(latDeg);
  const lon = THREE.MathUtils.degToRad(lonDeg);
  return new THREE.Vector3(
    radius * Math.cos(lat) * Math.cos(lon),
    radius * Math.sin(lat),
    -radius * Math.cos(lat) * Math.sin(lon)
  );
}

function focusGlobeLatLon(latDeg, lonDeg) {
  if (!globeSphere) return;
  const localPos = latLonToSphereVec(latDeg, lonDeg, 1);
  const worldPos = globeSphere.localToWorld(localPos.clone()).normalize();
  const curDist = THREE.MathUtils.clamp(camera.position.length(), GLOBE_RADIUS * 1.45, GLOBE_RADIUS * 4.5);
  controls.target.set(0, 0, 0);
  camera.position.copy(worldPos.multiplyScalar(curDist));
}

function createCycloneVortexTexture(spinDir, colorHex) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  // Soft warm core glow
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 112);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.14, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.42, `${colorHex}99`);
  grad.addColorStop(0.8, `${colorHex}26`);
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 112, 0, Math.PI * 2);
  ctx.fill();

  // Spiral cloud rainbands matching hemisphere rotation direction
  // Note: canvas Y is down, so to match 3D rotation.z (CCW when spinDir=+1),
  // arms trail backward along -spinDir in canvas space.
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 4; arm++) {
    const baseAngle = (arm * Math.PI) / 2;
    ctx.beginPath();
    for (let step = 0; step <= 44; step++) {
      const t = step / 44;
      const r = 13 + t * 90;
      const theta = baseAngle + spinDir * t * Math.PI * 1.65;
      const px = cx + Math.cos(theta) * r;
      const py = cy - Math.sin(theta) * r;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(255, 255, 255, 0.92)' : `${colorHex}cc`;
    ctx.lineWidth = 7;
    ctx.stroke();
  }

  // Clear eye of the storm
  ctx.fillStyle = 'rgba(12, 24, 52, 0.72)';
  ctx.beginPath();
  ctx.arc(cx, cy, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Outer rotation direction indicator arrows (CCW for North, CW for South)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const r = 108;
    const ax = cx + Math.cos(a) * r;
    const ay = cy - Math.sin(a) * r;
    // Tangent angle in canvas (where +angle is CCW on screen because py = cy - sin)
    const tang = a + (spinDir > 0 ? Math.PI / 2 : -Math.PI / 2);
    const tx = Math.cos(tang);
    const ty = -Math.sin(tang);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(ax + tx * 9, ay + ty * 9);
    ctx.lineTo(ax - tx * 5 - ty * 6, ay - ty * 5 + tx * 6);
    ctx.lineTo(ax - tx * 5 + ty * 6, ay - ty * 5 - tx * 6);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function initTyphoonOverlays() {
  if (typhoonGroup || !globeSphere) return;
  typhoonGroup = new THREE.Group();
  typhoonGroup.visible = false;
  globeSphere.add(typhoonGroup);

  for (const c of TROPICAL_CYCLONES) {
    const pts = c.path.map(([lat, lon]) => latLonToSphereVec(lat, lon, GLOBE_RADIUS * 1.022));
    const curve = new THREE.CatmullRomCurve3(pts);

    const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
    const lineMat = new THREE.LineBasicMaterial({
      color: c.color,
      transparent: true,
      opacity: 0.9
    });
    const trackLine = new THREE.Line(lineGeo, lineMat);
    typhoonGroup.add(trackLine);

    // Warm ocean genesis ring + rising warm air arrow at start point
    const startPos = pts[0];
    const normal = startPos.clone().normalize();
    const genesisRing = new THREE.Mesh(
      new THREE.RingGeometry(0.055, 0.095, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false
      })
    );
    genesisRing.position.copy(startPos);
    genesisRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    typhoonGroup.add(genesisRing);

    const arrowGroup = new THREE.Group();
    arrowGroup.position.copy(startPos);
    arrowGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8),
      new THREE.MeshBasicMaterial({ color: 0xfb923c })
    );
    stem.position.y = 0.07;
    const head = new THREE.Mesh(
      new THREE.ConeGeometry(0.032, 0.065, 10),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    head.position.y = 0.16;
    arrowGroup.add(stem, head);
    typhoonGroup.add(arrowGroup);

    // Moving spiral vortex holder oriented tangent to Earth's surface
    const vortexHolder = new THREE.Group();
    const vortexMat = new THREE.MeshBasicMaterial({
      map: createCycloneVortexTexture(c.spinDir, c.color),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const vortexMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), vortexMat);
    vortexHolder.add(vortexMesh);
    typhoonGroup.add(vortexHolder);

    const labelEl = document.createElement('button');
    labelEl.type = 'button';
    labelEl.className = 'globe-pin-label';
    labelEl.style.borderColor = c.color;
    labelEl.textContent = `${c.emoji} ${c.shortName} · ${c.spinDir > 0 ? '↺ 반시계' : '↻ 시계'}`;
    labelEl.addEventListener('click', (e) => {
      e.stopPropagation();
      selectTropicalCyclone(c.id, true);
    });
    const labelObj = new CSS2DObject(labelEl);
    labelObj.visible = false;
    vortexHolder.add(labelObj);
    labelObj.position.set(0, 0, 0.12);

    typhoonEntries.set(c.id, {
      data: c,
      curve,
      trackLine,
      lineMat,
      genesisRing,
      arrowGroup,
      vortexHolder,
      vortexMesh,
      vortexMat,
      labelEl,
      labelObj
    });
  }
}

const TYPHOON_STAGES = [
  {
    id: 0,
    label: '① 수증기 상승',
    phase: 0.06,
    hint: '🌡️ 1단계 (발생): 26.5℃ 이상의 따뜻한 바다에서 수증기가 솟구치며 작은 저기압 씨앗이 생겨요!'
  },
  {
    id: 1,
    label: '② 소용돌이 성장',
    phase: 0.36,
    hint: '🌀 2단계 (발달): 지구 자전(전향력)으로 공기가 휘어지며 소용돌이 규모가 점점 커지고 빨라져요!'
  },
  {
    id: 2,
    label: '③ 최대 규모',
    phase: 0.66,
    hint: '⚡ 3단계 (최성기): 뚜렷한 태풍의 눈과 거대한 나선 구름 띠가 완성되어 규모가 가장 커졌어요!'
  },
  {
    id: 3,
    label: '④ 상륙·소멸',
    phase: 0.88,
    hint: '⛰️ 4단계 (약화·소멸): 육지나 차가운 바다에 닿아 수증기가 끊기면 세력이 줄어들며 사라져요!'
  }
];
let lastTyphoonStageIdx = -1;
let typhoonPaused = false;

function getTyphoonLifecycle(phase) {
  if (phase < 0.22) {
    const t = phase / 0.22;
    return { stageIdx: 0, scale: 0.22 + t * 0.36, opacity: 0.28 + t * 0.48, spinSpeed: 1.3 + t * 0.9 };
  }
  if (phase < 0.55) {
    const t = (phase - 0.22) / 0.33;
    return { stageIdx: 1, scale: 0.58 + t * 0.62, opacity: 0.76 + t * 0.2, spinSpeed: 2.2 + t * 1.4 };
  }
  if (phase < 0.80) {
    const t = (phase - 0.55) / 0.25;
    return { stageIdx: 2, scale: 1.2 + Math.sin(t * Math.PI) * 0.4, opacity: 0.98, spinSpeed: 4.0 };
  }
  const t = (phase - 0.80) / 0.20;
  return { stageIdx: 3, scale: 1.2 - t * 0.65, opacity: Math.max(0.15, 0.96 - t * 0.8), spinSpeed: 3.4 - t * 2.0 };
}

function renderTyphoonStageButtons(activeStageIdx) {
  if (!globeTyphoonStagesEl) return;
  if (globeTyphoonStagesEl.childElementCount !== TYPHOON_STAGES.length + 1) {
    globeTyphoonStagesEl.innerHTML = '';
    for (const st of TYPHOON_STAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'typhoon-stage-btn';
      btn.textContent = st.label;
      btn.addEventListener('click', () => {
        typhoonPhase = st.phase;
        lastTyphoonStageIdx = st.id;
        updateTyphoonStageUI(st.id, true);
      });
      globeTyphoonStagesEl.appendChild(btn);
    }
    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'typhoon-stage-btn';
    pauseBtn.dataset.role = 'pause';
    pauseBtn.textContent = typhoonPaused ? '▶️ 재생' : '⏸️ 멈춤';
    pauseBtn.addEventListener('click', () => {
      typhoonPaused = !typhoonPaused;
      pauseBtn.textContent = typhoonPaused ? '▶️ 재생' : '⏸️ 멈춤';
    });
    globeTyphoonStagesEl.appendChild(pauseBtn);
  }
  const btns = globeTyphoonStagesEl.querySelectorAll('.typhoon-stage-btn');
  btns.forEach((b, idx) => {
    if (b.dataset.role === 'pause') {
      b.textContent = typhoonPaused ? '▶️ 재생' : '⏸️ 멈춤';
      b.classList.toggle('active', typhoonPaused);
    } else {
      b.classList.toggle('active', idx === activeStageIdx);
    }
  });
  globeTyphoonStagesEl.classList.remove('hidden');
}

function updateTyphoonStageUI(stageIdx, updateDesc = false) {
  renderTyphoonStageButtons(stageIdx);
  if (updateDesc && globeDescEl) {
    const c = TROPICAL_CYCLONES.find((item) => item.id === state.activeTyphoonId) || TROPICAL_CYCLONES[0];
    const st = TYPHOON_STAGES[stageIdx] || TYPHOON_STAGES[0];
    globeDescEl.textContent = `${st.hint} (${c.shortName} · ${c.spinLabel})`;
  }
}

function renderTyphoonButtons() {
  if (!globeTyphoonsEl) return;
  globeTyphoonsEl.innerHTML = '';
  for (const c of TROPICAL_CYCLONES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `globe-city-btn${state.activeTyphoonId === c.id ? ' active' : ''}`;
    btn.textContent = `${c.emoji} ${c.shortName}`;
    btn.addEventListener('click', () => selectTropicalCyclone(c.id, true));
    globeTyphoonsEl.appendChild(btn);
  }
  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.className = 'globe-city-btn';
  stopBtn.style.borderColor = 'rgba(248, 113, 113, 0.55)';
  stopBtn.style.background = 'rgba(248, 113, 113, 0.14)';
  stopBtn.style.color = '#fecaca';
  stopBtn.textContent = '✕ 태풍 그만 보기';
  stopBtn.addEventListener('click', () => {
    state.globeShowTyphoons = false;
    typhoonPaused = false;
    btnGlobeTyphoon?.classList.remove('active');
    applyTyphoonState(false);
    scheduleUrlSync();
  });
  globeTyphoonsEl.appendChild(stopBtn);
  globeTyphoonsEl.classList.remove('hidden');
}

function selectTropicalCyclone(cycloneId, focusCamera = true) {
  const c = TROPICAL_CYCLONES.find((item) => item.id === cycloneId) || TROPICAL_CYCLONES[0];
  state.activeTyphoonId = c.id;
  typhoonPhase = 0;
  lastTyphoonStageIdx = 0;
  for (const [id, entry] of typhoonEntries) {
    const isSelected = id === c.id;
    entry.lineMat.opacity = isSelected ? 0.95 : 0.25;
    entry.genesisRing.visible = isSelected;
    entry.arrowGroup.visible = isSelected;
    entry.labelEl.style.opacity = isSelected ? '1' : '0.68';
  }
  renderTyphoonButtons();
  renderTyphoonStageButtons(0);
  if (globeTitleEl) globeTitleEl.textContent = `${c.emoji} ${c.name} · ${c.spinLabel}`;
  if (globeDescEl) globeDescEl.textContent = c.desc;
  setGlobePanelCollapsed(false);
  if (focusCamera) focusGlobeLatLon(c.focusLat, c.focusLon);
  scheduleUrlSync();
}

function applyTyphoonState(focusCamera = true) {
  if (!typhoonGroup) return;
  const active = state.earthGlobeMode && state.inspectBodyId === 'earth' && state.globeShowTyphoons;
  typhoonGroup.visible = active;
  if (active) {
    if (!state.globeShowWater) {
      state.globeShowWater = true;
      btnGlobeWater?.classList.add('active');
      applyEarthWaterState();
    }
    if (state.globeShowCurrents) {
      state.globeShowCurrents = false;
      btnGlobeCurrents?.classList.remove('active');
      applyOceanCurrentState(false);
    }
    if (state.globeShowWeather) {
      state.globeShowWeather = false;
      btnGlobeWeather?.classList.remove('active');
      applyWeatherState(false);
    }
    state.inspectCountryId = null;
    if (globeCitiesEl) {
      globeCitiesEl.innerHTML = '';
      globeCitiesEl.classList.add('hidden');
    }
    if (globeCityMarker) globeCityMarker.visible = false;
    clearCountryTerritory();
    selectTropicalCyclone(state.activeTyphoonId || 'typhoon', focusCamera);
  } else {
    for (const entry of typhoonEntries.values()) {
      entry.labelObj.visible = false;
    }
    globeTyphoonsEl?.classList.add('hidden');
    globeTyphoonStagesEl?.classList.add('hidden');
    if (state.earthGlobeMode && state.inspectBodyId === 'earth' && !state.inspectCountryId) {
      if (globeTitleEl) globeTitleEl.textContent = '🌍 지구 자세히 보기';
      if (globeDescEl) {
        globeDescEl.textContent = state.globeShowWater
          ? BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!'
          : '🏜️ 지구에서 물이 모두 사라졌어요! 바다가 있던 곳은 거대한 사막과 깊은 골짜기로 변하고, 구름과 초록 숲도 사라졌어요.';
      }
    }
  }
}

btnGlobeTyphoon?.addEventListener('click', () => {
  state.globeShowTyphoons = !state.globeShowTyphoons;
  btnGlobeTyphoon.classList.toggle('active', state.globeShowTyphoons);
  if (state.earthGlobeMode && state.inspectBodyId === 'earth') {
    applyTyphoonState(true);
    scheduleUrlSync();
  }
});

function initOceanCurrentOverlays() {
  if (currentGroup || !globeSphere) return;
  currentGroup = new THREE.Group();
  currentGroup.visible = false;
  globeSphere.add(currentGroup);

  const coneGeo = new THREE.ConeGeometry(0.038, 0.12, 8);
  for (const cur of OCEAN_CURRENTS) {
    const pts = cur.path.map(([lat, lon]) => latLonToSphereVec(lat, lon, GLOBE_RADIUS * 1.016));
    const curve = new THREE.CatmullRomCurve3(pts);

    const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
    const lineMat = new THREE.LineBasicMaterial({
      color: cur.color,
      transparent: true,
      opacity: 0.9
    });
    const line = new THREE.Line(lineGeo, lineMat);
    currentGroup.add(line);

    const arrowMat = new THREE.MeshBasicMaterial({
      color: cur.type === 'warm' ? 0xfda4af : 0x7dd3fc,
      transparent: true,
      opacity: 0.95
    });
    const arrows = [];
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(coneGeo, arrowMat);
      currentGroup.add(cone);
      arrows.push({ mesh: cone, offset: i / 3 });
    }

    const midPos = curve.getPointAt(0.5);
    const labelEl = document.createElement('button');
    labelEl.type = 'button';
    labelEl.className = 'globe-pin-label';
    labelEl.style.borderColor = cur.color;
    labelEl.textContent = `${cur.emoji} ${cur.shortName}`;
    labelEl.addEventListener('click', (e) => {
      e.stopPropagation();
      selectOceanCurrent(cur.id, true);
    });
    const labelObj = new CSS2DObject(labelEl);
    labelObj.position.copy(midPos).multiplyScalar(1.03);
    labelObj.visible = false;
    currentGroup.add(labelObj);

    currentEntries.set(cur.id, {
      data: cur,
      curve,
      line,
      lineMat,
      arrowMat,
      arrows,
      midPos,
      labelEl,
      labelObj
    });
  }
}

function renderCurrentButtons() {
  if (!globeCurrentsEl) return;
  globeCurrentsEl.innerHTML = '';
  const items = [
    { key: 'all', label: '🌊 전체 해류' },
    { key: 'warm', label: '🔥 난류만' },
    { key: 'cold', label: '❄️ 한류만' }
  ];
  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `globe-city-btn${state.oceanCurrentFilter === item.key && !state.activeCurrentId ? ' active' : ''}`;
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      state.oceanCurrentFilter = item.key;
      state.activeCurrentId = null;
      applyOceanCurrentFilter(true);
      scheduleUrlSync();
    });
    globeCurrentsEl.appendChild(btn);
  }
  const koreaBtn = document.createElement('button');
  koreaBtn.type = 'button';
  koreaBtn.className = `globe-city-btn${state.activeCurrentId === 'korea-mix' ? ' active' : ''}`;
  koreaBtn.textContent = '🇰🇷 동해 조경수역';
  koreaBtn.addEventListener('click', () => {
    state.oceanCurrentFilter = 'all';
    state.activeCurrentId = 'korea-mix';
    applyOceanCurrentFilter(false);
    if (globeTitleEl) globeTitleEl.textContent = '🇰🇷 동해 조경수역 (난류 + 한류)';
    if (globeDescEl) {
      globeDescEl.textContent =
        '🐟 우리나라 동해에서는 따뜻한 쿠로시오(동한 난류 🔥)와 차가운 북한 한류(❄️)가 만나요! 두 해류가 만나면 영양분과 플랑크톤이 풍부해져 오징어·명태·고등어가 모이는 황금 어장이 된답니다.';
    }
    focusGlobeLatLon(37, 131);
    setGlobePanelCollapsed(false);
    scheduleUrlSync();
  });
  globeCurrentsEl.appendChild(koreaBtn);

  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.className = 'globe-city-btn';
  stopBtn.style.borderColor = 'rgba(248, 113, 113, 0.55)';
  stopBtn.style.background = 'rgba(248, 113, 113, 0.14)';
  stopBtn.style.color = '#fecaca';
  stopBtn.textContent = '✕ 해류 그만 보기';
  stopBtn.addEventListener('click', () => {
    state.globeShowCurrents = false;
    state.activeCurrentId = null;
    btnGlobeCurrents?.classList.remove('active');
    applyOceanCurrentState(false);
    scheduleUrlSync();
  });
  globeCurrentsEl.appendChild(stopBtn);
  globeCurrentsEl.classList.remove('hidden');
}

function applyOceanCurrentFilter(updateDesc = true) {
  for (const [id, entry] of currentEntries) {
    const typeOk = state.oceanCurrentFilter === 'all' || entry.data.type === state.oceanCurrentFilter;
    const isSel = state.activeCurrentId === id;
    const isKoreaMix = state.activeCurrentId === 'korea-mix' && (id === 'kuroshio' || id === 'liman-nk');
    entry.line.visible = typeOk;
    entry.arrows.forEach((a) => (a.mesh.visible = typeOk));
    if (!typeOk) entry.labelObj.visible = false;
    const strong = !state.activeCurrentId || isSel || isKoreaMix;
    entry.lineMat.opacity = strong ? 0.92 : 0.25;
    entry.arrowMat.opacity = strong ? 0.96 : 0.28;
    entry.labelEl.style.opacity = strong ? '1' : '0.55';
  }
  renderCurrentButtons();
  if (updateDesc && !state.activeCurrentId) {
    if (state.oceanCurrentFilter === 'warm') {
      if (globeTitleEl) globeTitleEl.textContent = '🔥 난류 (따뜻한 바닷물)';
      if (globeDescEl) {
        globeDescEl.textContent =
          '🔥 난류는 적도 부근의 따뜻한 바닷물이 고위도로 올라가는 흐름이에요! 바닷물 위 공기를 데워 주변 나라의 겨울을 따뜻하게 해줘요. (해류 이름을 눌러보세요!)';
      }
    } else if (state.oceanCurrentFilter === 'cold') {
      if (globeTitleEl) globeTitleEl.textContent = '❄️ 한류 (차가운 바닷물)';
      if (globeDescEl) {
        globeDescEl.textContent =
          '❄️ 한류는 극지방·고위도의 차가운 바닷물이 적도로 내려오는 흐름이에요! 산소와 영양분이 많고 안개를 잘 만들어요. (해류 이름을 눌러보세요!)';
      }
    } else {
      if (globeTitleEl) globeTitleEl.textContent = '🌊 세계의 해류 (난류 · 한류)';
      if (globeDescEl) {
        globeDescEl.textContent =
          '🌊 빨간 화살표는 따뜻한 난류(🔥), 파란 화살표는 차가운 한류(❄️)예요! 지구본 위 해류 이름을 누르면 자세한 설명과 함께 해당 바다로 이동해요.';
      }
    }
  }
}

function selectOceanCurrent(currentId, focusCamera = true) {
  const cur = OCEAN_CURRENTS.find((c) => c.id === currentId);
  if (!cur) return;
  state.activeCurrentId = cur.id;
  if (state.oceanCurrentFilter !== 'all' && state.oceanCurrentFilter !== cur.type) {
    state.oceanCurrentFilter = 'all';
  }
  applyOceanCurrentFilter(false);
  if (globeTitleEl) globeTitleEl.textContent = `${cur.emoji} ${cur.name}`;
  if (globeDescEl) globeDescEl.textContent = cur.desc;
  setGlobePanelCollapsed(false);
  if (focusCamera) focusGlobeLatLon(cur.focusLat, cur.focusLon);
  scheduleUrlSync();
}

function applyOceanCurrentState(focusCamera = true) {
  if (!currentGroup) return;
  const active = state.earthGlobeMode && state.inspectBodyId === 'earth' && state.globeShowCurrents;
  currentGroup.visible = active;
  if (active) {
    if (!state.globeShowWater) {
      state.globeShowWater = true;
      btnGlobeWater?.classList.add('active');
      applyEarthWaterState();
    }
    if (state.globeShowTyphoons) {
      state.globeShowTyphoons = false;
      typhoonPaused = false;
      btnGlobeTyphoon?.classList.remove('active');
      applyTyphoonState(false);
    }
    if (state.globeShowWeather) {
      state.globeShowWeather = false;
      btnGlobeWeather?.classList.remove('active');
      applyWeatherState(false);
    }
    if (state.globeShowLandmarks) {
      state.globeShowLandmarks = false;
      btnGlobeLandmarks?.classList.remove('active');
      applyGlobeLandmarksState(false);
    }
    if (state.globeShowLandmarks) {
      state.globeShowLandmarks = false;
      btnGlobeLandmarks?.classList.remove('active');
      applyGlobeLandmarksState(false);
    }
    state.inspectCountryId = null;
    if (globeCitiesEl) {
      globeCitiesEl.innerHTML = '';
      globeCitiesEl.classList.add('hidden');
    }
    if (globeCityMarker) globeCityMarker.visible = false;
    clearCountryTerritory();
    applyOceanCurrentFilter(true);
    setGlobePanelCollapsed(false);
    if (focusCamera) focusGlobeLatLon(34, 132);
  } else {
    for (const entry of currentEntries.values()) {
      entry.labelObj.visible = false;
    }
    globeCurrentsEl?.classList.add('hidden');
    if (state.earthGlobeMode && state.inspectBodyId === 'earth' && !state.inspectCountryId && !state.globeShowTyphoons) {
      if (globeTitleEl) globeTitleEl.textContent = '🌍 지구 자세히 보기';
      if (globeDescEl) {
        globeDescEl.textContent = state.globeShowWater
          ? BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!'
          : '🏜️ 지구에서 물이 모두 사라졌어요! 바다가 있던 곳은 거대한 사막과 깊은 골짜기로 변하고, 구름과 초록 숲도 사라졌어요.';
      }
    }
  }
}

btnGlobeCurrents?.addEventListener('click', () => {
  state.globeShowCurrents = !state.globeShowCurrents;
  btnGlobeCurrents.classList.toggle('active', state.globeShowCurrents);
  if (state.earthGlobeMode && state.inspectBodyId === 'earth') {
    applyOceanCurrentState(true);
    scheduleUrlSync();
  }
});

function wmoToWeatherInfo(code, isDay = 1) {
  if (code === 0) return { emoji: isDay ? '☀️' : '🌙', label: '맑음' };
  if (code <= 2) return { emoji: '🌤️', label: '구름 조금' };
  if (code === 3) return { emoji: '☁️', label: '흐림' };
  if (code === 45 || code === 48) return { emoji: '🌫️', label: '안개' };
  if (code >= 51 && code <= 57) return { emoji: '🌦️', label: '이슬비' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { emoji: '🌧️', label: '비' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { emoji: '❄️', label: '눈' };
  if (code >= 95) return { emoji: '⛈️', label: '천둥번개' };
  return { emoji: '🌡️', label: '보통' };
}

const weatherForecastSprites = new Map();
let weatherFxTime = 0;

function drawForecastSun(ctx, cx, cy, r) {
  const glow = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 2.1);
  glow.addColorStop(0, 'rgba(253, 224, 71, 0.75)');
  glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = Math.max(5, r * 0.24);
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r * 1.28), cy + Math.sin(a) * (r * 1.28));
    ctx.lineTo(cx + Math.cos(a) * (r * 1.65), cy + Math.sin(a) * (r * 1.65));
    ctx.stroke();
  }

  const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.55, '#facc15');
  grad.addColorStop(1, '#f97316');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawForecastMoon(ctx, cx, cy, r) {
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.9);
  glow.addColorStop(0, 'rgba(147, 197, 253, 0.55)');
  glow.addColorStop(1, 'rgba(147, 197, 253, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#fde68a';
  ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx + r * 0.42, cy - r * 0.25, r * 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#fef9c3';
  for (const [sx, sy, sr] of [[cx + r * 0.9, cy - r * 0.7, 4], [cx + r * 1.25, cy + r * 0.1, 3]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawForecastCloud(ctx, cx, cy, w, dark = false) {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  const grad = ctx.createLinearGradient(cx, cy - w * 0.4, cx, cy + w * 0.25);
  if (dark) {
    grad.addColorStop(0, '#94a3b8');
    grad.addColorStop(1, '#475569');
  } else {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#cbd5e1');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx - w * 0.26, cy + w * 0.04, w * 0.22, 0, Math.PI * 2);
  ctx.arc(cx - w * 0.02, cy - w * 0.1, w * 0.28, 0, Math.PI * 2);
  ctx.arc(cx + w * 0.26, cy + w * 0.04, w * 0.2, 0, Math.PI * 2);
  ctx.roundRect(cx - w * 0.48, cy - w * 0.04, w * 0.96, w * 0.3, w * 0.14);
  ctx.fill();
  ctx.restore();
}

function getForecastSpriteMaterial(kind) {
  if (weatherForecastSprites.has(kind)) return weatherForecastSprites.get(kind);
  const size = 192;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  if (kind === 'sun') {
    drawForecastSun(ctx, 96, 96, 36);
  } else if (kind === 'moon') {
    drawForecastMoon(ctx, 92, 96, 36);
  } else if (kind === 'partly-day') {
    drawForecastSun(ctx, 68, 70, 26);
    drawForecastCloud(ctx, 104, 108, 110, false);
  } else if (kind === 'partly-night') {
    drawForecastMoon(ctx, 66, 70, 24);
    drawForecastCloud(ctx, 104, 108, 110, false);
  } else if (kind === 'cloud') {
    drawForecastCloud(ctx, 96, 98, 124, false);
  } else if (kind === 'rain') {
    drawForecastCloud(ctx, 96, 78, 118, true);
    ctx.fillStyle = '#38bdf8';
    for (const [dx, dy] of [[68, 126], [96, 134], [124, 126]]) {
      ctx.beginPath();
      ctx.moveTo(dx, dy - 14);
      ctx.quadraticCurveTo(dx + 10, dy + 2, dx, dy + 10);
      ctx.quadraticCurveTo(dx - 10, dy + 2, dx, dy - 14);
      ctx.fill();
    }
  } else if (kind === 'snow') {
    drawForecastCloud(ctx, 96, 76, 118, false);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    for (const [sx, sy] of [[66, 130], [96, 138], [126, 130]]) {
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(sx - Math.cos(a) * 10, sy - Math.sin(a) * 10);
        ctx.lineTo(sx + Math.cos(a) * 10, sy + Math.sin(a) * 10);
        ctx.stroke();
      }
    }
  } else if (kind === 'thunder') {
    drawForecastCloud(ctx, 96, 74, 120, true);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(102, 104);
    ctx.lineTo(80, 134);
    ctx.lineTo(96, 134);
    ctx.lineTo(84, 162);
    ctx.lineTo(116, 124);
    ctx.lineTo(98, 124);
    ctx.closePath();
    ctx.fill();
  } else {
    drawForecastCloud(ctx, 96, 78, 114, false);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.9)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    for (const [y, w] of [[120, 44], [138, 36]]) {
      ctx.beginPath();
      ctx.moveTo(96 - w, y);
      ctx.lineTo(96 + w, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  weatherForecastSprites.set(kind, mat);
  return mat;
}

function getForecastKind(code, isDay) {
  if (code === 0) return isDay ? 'sun' : 'moon';
  if (code <= 2) return isDay ? 'partly-day' : 'partly-night';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 95) return 'thunder';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  return 'cloud';
}

function rebuildCityWeatherFx(entry) {
  const { fxGroup, weather } = entry;
  while (fxGroup.children.length > 0) {
    fxGroup.remove(fxGroup.children[0]);
  }
  entry.fxState = null;
  if (!weather) return;

  const kind = getForecastKind(weather.code, weather.isDay);
  const sprite = new THREE.Sprite(getForecastSpriteMaterial(kind));
  sprite.position.set(0, 0.22, 0);
  sprite.scale.set(0.38, 0.38, 1);
  fxGroup.add(sprite);
  entry.fxState = { sprite, kind, seed: Math.random() * 10 };
}

function initWeatherPins() {
  if (weatherPinsGroup || !globeSphere) return;
  weatherPinsGroup = new THREE.Group();
  weatherPinsGroup.visible = false;
  globeSphere.add(weatherPinsGroup);

  const dotGeo = new THREE.SphereGeometry(0.04, 10, 10);
  const upAxis = new THREE.Vector3(0, 1, 0);
  for (const city of WEATHER_CITIES) {
    const pos = latLonToSphereVec(city.lat, city.lon, GLOBE_RADIUS * 1.015);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.copy(pos);
    weatherPinsGroup.add(dot);

    const fxGroup = new THREE.Group();
    fxGroup.position.copy(latLonToSphereVec(city.lat, city.lon, GLOBE_RADIUS * 1.005));
    fxGroup.quaternion.setFromUnitVectors(upAxis, pos.clone().normalize());
    weatherPinsGroup.add(fxGroup);

    const labelEl = document.createElement('button');
    labelEl.type = 'button';
    labelEl.className = 'globe-pin-label';
    labelEl.textContent = `🌡️ ${city.name}`;
    labelEl.addEventListener('click', (e) => {
      e.stopPropagation();
      selectWeatherCity(city.id, true);
    });
    const labelObj = new CSS2DObject(labelEl);
    labelObj.position.copy(pos).multiplyScalar(1.03);
    labelObj.visible = false;
    weatherPinsGroup.add(labelObj);

    weatherPinEntries.set(city.id, {
      city,
      dot,
      dotMat,
      fxGroup,
      fxState: null,
      labelEl,
      labelObj,
      weather: null
    });
  }
}

function selectWeatherCity(cityId, focusCamera = true) {
  const entry = weatherPinEntries.get(cityId);
  if (!entry) return;
  const { city, weather } = entry;
  if (weather) {
    const info = wmoToWeatherInfo(weather.code, weather.isDay);
    if (globeTitleEl) globeTitleEl.textContent = `${info.emoji} ${city.name} (${city.country}) 실시간 날씨`;
    if (globeDescEl) {
      globeDescEl.textContent =
        `현재 기온 ${weather.temp}°C · ${info.label} · 습도 ${weather.humidity}% · 바람 ${weather.wind}km/h (현지 시각 ${weather.localTime})`;
    }
  } else {
    if (globeTitleEl) globeTitleEl.textContent = `🌦️ ${city.name} (${city.country})`;
    if (globeDescEl) globeDescEl.textContent = '실시간 기상 정보를 불러오는 중이에요...';
  }
  setGlobePanelCollapsed(false);
  if (focusCamera) focusGlobeLatLon(city.lat, city.lon);
}

function renderWeatherButtons() {
  if (!globeWeatherEl) return;
  globeWeatherEl.innerHTML = '';

  const mkBtn = (label, onClick, isStop = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'globe-city-btn';
    if (isStop) {
      b.style.borderColor = 'rgba(248, 113, 113, 0.55)';
      b.style.background = 'rgba(248, 113, 113, 0.14)';
      b.style.color = '#fecaca';
    }
    b.textContent = label;
    b.addEventListener('click', onClick);
    globeWeatherEl.appendChild(b);
  };

  mkBtn('🔄 새로고침', () => fetchAndApplyGlobalWeather(true));
  mkBtn('🇰🇷 서울 날씨', () => selectWeatherCity('seoul', true));
  mkBtn('🔥 가장 더운 곳', () => {
    let best = null;
    for (const e of weatherPinEntries.values()) {
      if (e.weather && (!best || e.weather.temp > best.weather.temp)) best = e;
    }
    if (best) selectWeatherCity(best.city.id, true);
  });
  mkBtn('❄️ 가장 추운 곳', () => {
    let best = null;
    for (const e of weatherPinEntries.values()) {
      if (e.weather && (!best || e.weather.temp < best.weather.temp)) best = e;
    }
    if (best) selectWeatherCity(best.city.id, true);
  });
  mkBtn('✕ 날씨 그만 보기', () => {
    state.globeShowWeather = false;
    btnGlobeWeather?.classList.remove('active');
    applyWeatherState(false);
    scheduleUrlSync();
  }, true);

  globeWeatherEl.classList.remove('hidden');
}

function applyWeatherDataToPins(list) {
  list.forEach((item, idx) => {
    const city = WEATHER_CITIES[idx];
    if (!city || !item?.current) return;
    const entry = weatherPinEntries.get(city.id);
    if (!entry) return;
    const temp = item.current.temperature_2m;
    const code = item.current.weather_code;
    const isDay = item.current.is_day ?? 1;
    const wind = item.current.wind_speed_10m ?? 0;
    const humidity = item.current.relative_humidity_2m ?? 0;
    const localTime = (item.current.time || '').split('T')[1] || '';
    entry.weather = { temp, code, isDay, wind, humidity, localTime };

    const info = wmoToWeatherInfo(code, isDay);
    const rounded = Math.round(temp);
    entry.labelEl.textContent = `${info.emoji} ${city.name} ${rounded}°`;

    if (temp >= 25) {
      entry.labelEl.style.borderColor = '#fb7185';
      entry.dotMat.color.setHex(0xfb7185);
    } else if (temp <= 0) {
      entry.labelEl.style.borderColor = '#60a5fa';
      entry.dotMat.color.setHex(0x60a5fa);
    } else {
      entry.labelEl.style.borderColor = '#34d399';
      entry.dotMat.color.setHex(0x34d399);
    }
    rebuildCityWeatherFx(entry);
  });
}

async function fetchAndApplyGlobalWeather(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && weatherCache && now - weatherCacheTime < 5 * 60 * 1000) {
    applyWeatherDataToPins(weatherCache);
    selectWeatherCity('seoul', false);
    return;
  }
  if (globeTitleEl) globeTitleEl.textContent = '🌦️ 전 세계 실시간 날씨';
  if (globeDescEl) globeDescEl.textContent = 'Open-Meteo에서 전 세계 주요 도시의 지금 날씨를 불러오는 중이에요...';
  try {
    const lats = WEATHER_CITIES.map((c) => c.lat).join(',');
    const lons = WEATHER_CITIES.map((c) => c.lon).join(',');
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
      `&current=temperature_2m,relative_humidity_2m,is_day,weather_code,wind_speed_10m&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : [data];
    weatherCache = list;
    weatherCacheTime = Date.now();
    applyWeatherDataToPins(list);
    if (state.globeShowWeather) {
      if (globeTitleEl) globeTitleEl.textContent = '🌦️ 전 세계 실시간 날씨 (Open-Meteo)';
      if (globeDescEl) {
        globeDescEl.textContent =
          `🌍 ${WEATHER_CITIES.length}개 주요 도시의 지금 실제 기온과 날씨예요! 빨간 테두리는 25℃ 이상 더운 곳, 파란 테두리는 0℃ 이하 추운 곳이에요. 핀을 눌러보세요!`;
      }
    }
  } catch (err) {
    console.warn('Weather fetch failed:', err);
    if (state.globeShowWeather && globeDescEl) {
      globeDescEl.textContent = '⚠️ 날씨 데이터를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 "🔄 새로고침"을 눌러보세요.';
    }
  }
}

function applyWeatherState(focusCamera = true) {
  if (!weatherPinsGroup) return;
  const active = state.earthGlobeMode && state.inspectBodyId === 'earth' && state.globeShowWeather;
  weatherPinsGroup.visible = active;
  if (globePinsGroup) {
    globePinsGroup.visible = state.inspectBodyId === 'earth' && !active;
    if (active) setGlobePinLabelsVisible(false);
  }
  if (active) {
    if (state.globeShowTyphoons) {
      state.globeShowTyphoons = false;
      typhoonPaused = false;
      btnGlobeTyphoon?.classList.remove('active');
      applyTyphoonState(false);
    }
    if (state.globeShowCurrents) {
      state.globeShowCurrents = false;
      btnGlobeCurrents?.classList.remove('active');
      applyOceanCurrentState(false);
    }
    if (state.globeShowLandmarks) {
      state.globeShowLandmarks = false;
      btnGlobeLandmarks?.classList.remove('active');
      applyGlobeLandmarksState(false);
    }
    state.inspectCountryId = null;
    if (globeCitiesEl) {
      globeCitiesEl.innerHTML = '';
      globeCitiesEl.classList.add('hidden');
    }
    if (globeCityMarker) globeCityMarker.visible = false;
    clearCountryTerritory();
    renderWeatherButtons();
    setGlobePanelCollapsed(false);
    if (focusCamera) focusGlobeLatLon(35, 127);
    fetchAndApplyGlobalWeather(false);
  } else {
    for (const entry of weatherPinEntries.values()) {
      entry.labelObj.visible = false;
    }
    globeWeatherEl?.classList.add('hidden');
    if (
      state.earthGlobeMode &&
      state.inspectBodyId === 'earth' &&
      !state.inspectCountryId &&
      !state.globeShowTyphoons &&
      !state.globeShowCurrents
    ) {
      if (globeTitleEl) globeTitleEl.textContent = '🌍 지구 자세히 보기';
      if (globeDescEl) {
        globeDescEl.textContent = state.globeShowWater
          ? BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!'
          : '🏜️ 지구에서 물이 모두 사라졌어요! 바다가 있던 곳은 거대한 사막과 깊은 골짜기로 변하고, 구름과 초록 숲도 사라졌어요.';
      }
    }
  }
}

btnGlobeWeather?.addEventListener('click', () => {
  state.globeShowWeather = !state.globeShowWeather;
  btnGlobeWeather.classList.toggle('active', state.globeShowWeather);
  if (state.earthGlobeMode && state.inspectBodyId === 'earth') {
    applyWeatherState(true);
    scheduleUrlSync();
  }
});

function initGlobeLandmarkGroup() {
  if (globeLandmarksGroup || !globeSphere) return;
  globeLandmarksGroup = new THREE.Group();
  globeLandmarksGroup.visible = false;
  globeSphere.add(globeLandmarksGroup);
}

function buildGlobeLandmarkMiniatures() {
  if (globeLandmarksBuilt || !globeLandmarksGroup) return;
  globeLandmarksBuilt = true;
  const upAxis = new THREE.Vector3(0, 1, 0);

  for (const lm of TOURIST_LANDMARKS) {
    const pos = latLonToSphereVec(lm.lat, lm.lon, GLOBE_RADIUS * 1.002);
    const holder = new THREE.Group();
    holder.position.copy(pos);
    holder.quaternion.setFromUnitVectors(upAxis, pos.clone().normalize());
    globeLandmarksGroup.add(holder);

    const labelEl = document.createElement('button');
    labelEl.type = 'button';
    labelEl.className = 'globe-pin-label';
    labelEl.style.borderColor = '#fbbf24';
    labelEl.textContent = `${lm.emoji} ${lm.name}`;
    labelEl.addEventListener('click', (e) => {
      e.stopPropagation();
      selectGlobeLandmarkMiniature(lm);
    });
    const labelObj = new CSS2DObject(labelEl);
    labelObj.position.set(0, 0.38, 0);
    labelObj.visible = false;
    holder.add(labelObj);

    if (lm.id.startsWith('kr-') || lm.id.startsWith('jp-')) {
      const pinStem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.02, 0.16, 8),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      );
      pinStem.position.y = 0.08;
      const pinOrb = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      pinOrb.position.y = 0.18;
      holder.add(pinStem, pinOrb);
    } else {
      globeLandmarkLoader.load(`./src/assets/models/${lm.id}.glb?v=373`, (gltf) => {
        const model = gltf.scene;
        const baseHideRe = /^(NamsanHillBase.*|ParkBase|Park|HarborWater|Harbor|LibertyIsland|DesertBase|GardenBase|Piazza|ThamesRiver|Ground|ChampDeMarsPool)$/i;
        const toRemove = [];
        model.traverse((obj) => {
          if (baseHideRe.test(obj.name || '')) toRemove.push(obj);
        });
        toRemove.forEach((obj) => obj.parent?.remove(obj));

        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 0.42 / maxDim;
        model.scale.setScalar(scale);
        box.setFromObject(model);
        const center = new THREE.Vector3();
        box.getCenter(center);
        model.position.set(-center.x, -box.min.y, -center.z);
        holder.add(model);
      });
    }

    globeLandmarkEntries.set(lm.id, { data: lm, holder, labelEl, labelObj });
  }
}

// 도시 단위로 묶기: '도쿄 미나토'·'도쿄 아사쿠사' → 도쿄, '불국사(경주)' → 경주, '부산 원도심' → 부산
function landmarkCityName(lm) {
  const paren = lm.city.match(/\(([^)]+)\)/);
  return paren ? paren[1] : lm.city.split(' ')[0];
}
function groupLandmarksByCity() {
  const groups = new Map();
  for (const lm of TOURIST_LANDMARKS) {
    const key = landmarkCityName(lm);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(lm);
  }
  return groups;
}

// 한 도시에 3D 장면이 여러 개면(도쿄 미나토·아사쿠사·시부야 등) 골라서 들어가게
function selectGlobeCityGroup(cityName, list) {
  const first = list[0];
  if (globeTitleEl) globeTitleEl.textContent = `${first.emoji} ${cityName} — 3D 장면 ${list.length}곳`;
  if (globeDescEl) globeDescEl.textContent = list.map((lm) => `${lm.emoji} ${lm.name}`).join(' / ');
  focusGlobeLatLon(first.lat, first.lon);
  setGlobePanelCollapsed(false);
  if (!globeLandmarksBarEl) return;
  globeLandmarksBarEl.innerHTML = '';
  for (const lm of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `globe-city-btn${state.activeTouristId === lm.id ? ' active' : ''}`;
    b.textContent = `🚶 ${lm.city === cityName ? lm.name : lm.city}`;
    b.title = lm.name;
    b.addEventListener('click', () => enterCityDiorama(lm));
    globeLandmarksBarEl.appendChild(b);
  }
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'globe-city-btn';
  back.textContent = '← 도시 목록';
  back.addEventListener('click', () => applyGlobeLandmarksState(false));
  globeLandmarksBarEl.appendChild(back);
  globeLandmarksBarEl.classList.remove('hidden');
}

function selectGlobeLandmarkMiniature(lm) {
  state.activeTouristId = lm.id;
  if (globeTitleEl) globeTitleEl.textContent = `${lm.emoji} ${lm.name} (${lm.city})`;
  if (globeDescEl) globeDescEl.textContent = lm.desc;
  focusGlobeLatLon(lm.lat, lm.lon);
  setGlobePanelCollapsed(false);
  if (globeLandmarksBarEl) {
    globeLandmarksBarEl.innerHTML = '';
    const enterBtn = document.createElement('button');
    enterBtn.type = 'button';
    enterBtn.className = 'globe-city-btn active';
    enterBtn.textContent = `🚶 ${lm.name} 3D로 들어가기`;
    enterBtn.addEventListener('click', () => enterCityDiorama(lm));
    globeLandmarksBarEl.appendChild(enterBtn);

    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'globe-city-btn';
    stopBtn.style.borderColor = 'rgba(248, 113, 113, 0.55)';
    stopBtn.style.background = 'rgba(248, 113, 113, 0.14)';
    stopBtn.style.color = '#fecaca';
    stopBtn.textContent = '✕ 도시 그만 보기';
    stopBtn.addEventListener('click', () => {
      state.globeShowLandmarks = false;
      btnGlobeLandmarks?.classList.remove('active');
      applyGlobeLandmarksState(false);
      scheduleUrlSync();
    });
    globeLandmarksBarEl.appendChild(stopBtn);
    globeLandmarksBarEl.classList.remove('hidden');
  }
}

function applyGlobeLandmarksState(focusCamera = true) {
  if (!globeLandmarksGroup) return;
  const active = state.earthGlobeMode && state.inspectBodyId === 'earth' && state.globeShowLandmarks && !state.cityMode;
  if (active) buildGlobeLandmarkMiniatures();
  globeLandmarksGroup.visible = active;

  if (globePinsGroup && !state.globeShowWeather) {
    globePinsGroup.visible = state.inspectBodyId === 'earth' && !active;
    if (active) setGlobePinLabelsVisible(false);
  }

  if (active) {
    if (state.globeShowTyphoons) {
      state.globeShowTyphoons = false;
      typhoonPaused = false;
      btnGlobeTyphoon?.classList.remove('active');
      applyTyphoonState(false);
    }
    if (state.globeShowCurrents) {
      state.globeShowCurrents = false;
      btnGlobeCurrents?.classList.remove('active');
      applyOceanCurrentState(false);
    }
    if (state.globeShowWeather) {
      state.globeShowWeather = false;
      btnGlobeWeather?.classList.remove('active');
      applyWeatherState(false);
    }
    state.inspectCountryId = null;
    if (globeCitiesEl) {
      globeCitiesEl.innerHTML = '';
      globeCitiesEl.classList.add('hidden');
    }
    if (globeCityMarker) globeCityMarker.visible = false;
    clearCountryTerritory();

    if (globeLandmarksBarEl) {
      globeLandmarksBarEl.classList.remove('city-sim-bar');
      globeLandmarksBarEl.innerHTML = '';
      for (const [cityName, list] of groupLandmarksByCity()) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `globe-city-btn${list.some((lm) => lm.id === state.activeTouristId) ? ' active' : ''}`;
        b.textContent = list.length > 1 ? `${list[0].emoji} ${cityName} · ${list.length}곳` : `${list[0].emoji} ${cityName}`;
        b.addEventListener('click', () => (list.length > 1 ? selectGlobeCityGroup(cityName, list) : selectGlobeLandmarkMiniature(list[0])));
        globeLandmarksBarEl.appendChild(b);
      }
      const tourAllBtn = document.createElement('button');
      tourAllBtn.type = 'button';
      tourAllBtn.className = 'globe-city-btn';
      tourAllBtn.style.borderColor = 'rgba(56, 189, 248, 0.65)';
      tourAllBtn.style.background = 'rgba(56, 189, 248, 0.16)';
      tourAllBtn.style.color = '#e0f2fe';
      tourAllBtn.textContent = '📺 도시 여행 모드';
      tourAllBtn.addEventListener('click', () => landmarkTour.start('all'));
      globeLandmarksBarEl.appendChild(tourAllBtn);
      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'globe-city-btn';
      stopBtn.style.borderColor = 'rgba(248, 113, 113, 0.55)';
      stopBtn.style.background = 'rgba(248, 113, 113, 0.14)';
      stopBtn.style.color = '#fecaca';
      stopBtn.textContent = '✕ 그만 보기';
      stopBtn.addEventListener('click', () => {
        state.globeShowLandmarks = false;
        btnGlobeLandmarks?.classList.remove('active');
        applyGlobeLandmarksState(false);
        scheduleUrlSync();
      });
      globeLandmarksBarEl.appendChild(stopBtn);
      globeLandmarksBarEl.classList.remove('hidden');
    }

    if (globeTitleEl) globeTitleEl.textContent = '🏙️ 지구본 위 3D 도시';
    if (globeDescEl) {
      globeDescEl.textContent =
        '✨ 지구본 위 건물 모형이나 아래 도시 버튼을 눌러보세요! 들어간 도시에서는 아래 바로가기 버튼으로 원하는 곳까지 바로 날아갈 수 있어요.';
    }
    setGlobePanelCollapsed(false);
    if (focusCamera) focusGlobeLatLon(37.55, 126.98);
  } else if (!state.cityMode) {
    for (const entry of globeLandmarkEntries.values()) {
      entry.labelObj.visible = false;
    }
    globeLandmarksBarEl?.classList.add('hidden');
    if (
      state.earthGlobeMode &&
      state.inspectBodyId === 'earth' &&
      !state.inspectCountryId &&
      !state.globeShowTyphoons &&
      !state.globeShowCurrents &&
      !state.globeShowWeather
    ) {
      if (globeTitleEl) globeTitleEl.textContent = '🌍 지구 자세히 보기';
      if (globeDescEl) {
        globeDescEl.textContent = state.globeShowWater
          ? BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!'
          : '🏜️ 지구에서 물이 모두 사라졌어요! 바다가 있던 곳은 거대한 사막과 깊은 골짜기로 변하고, 구름과 초록 숲도 사라졌어요.';
      }
    }
  }
}

btnGlobeLandmarks?.addEventListener('click', () => {
  state.globeShowLandmarks = !state.globeShowLandmarks;
  btnGlobeLandmarks.classList.toggle('active', state.globeShowLandmarks);
  if (state.earthGlobeMode && state.inspectBodyId === 'earth') {
    applyGlobeLandmarksState(true);
    scheduleUrlSync();
  }
});

const SEOUL_SPOT_TABS = [
  {
    id: 'core',
    label: '⭐ 핵심',
    ids: new Set(['summit', 'cable-low', 'seoul-st', 'sungnyemun', 'yi-sunsin', 'sejong', 'gyeongbokgung', 'ddp', 'yeouido-63', 'banpo-sevit', 'coex', 'lotte-tower'])
  },
  {
    id: 'downtown',
    label: '🏯 도심·강북',
    ids: new Set(['summit', 'cable-low', 'baekbeom', 'seoul-st', 'sungnyemun', 'cityhall', 'yi-sunsin', 'sejong', 'gwanghwamun', 'chungmuro', 'myeongdong', 'ddp', 'dongdaemun', 'gyeongbokgung', 'cheongwadae', 'dongnimmun', 'changdeok', 'cheongnyangni', 'korea-univ', 'jungnang-sangbong', 'dream-forest', 'nowon-taereung', 'seoul-arena'])
  },
  {
    id: 'hanriver',
    label: '🌉 한강·서부',
    ids: new Set(['war-memorial', 'museum-kr', 'nodeul', 'yeouido-63', 'yeouido-parc1', 'assembly', 'hongdae', 'ttukseom-jabeolle', 'banpo-sevit', 'sangam-dmc', 'times-square', 'magok-botanic', 'gimpo-airport', 'bridge-worldcup', 'bridge-sogang', 'gocheok-dome', 'sindorim-dcube', 'boramae-park', 'hyeonchungwon'])
  },
  {
    id: 'gangnam',
    label: '🏙️ 강남·동부',
    ids: new Set(['seongsu', 'ttukseom-jabeolle', 'banpo-sevit', 'gangnam', 'gangnam-street', 'coex', 'lotte-tower', 'seocho-arts', 'gwangjin-konkuk', 'olympic-park', 'gangdong-cheonho', 'gaepo-yangjae', 'suseo-munjeong'])
  },
  {
    id: 'outer',
    label: '⛰️ 산·외곽',
    ids: new Set(['bukhansan-baegun', 'suraksan-peak', 'gwanaksan-peak', 'snu-campus', 'eunpyeong-hanok', 'dream-forest', 'nowon-taereung', 'seoul-arena', 'gimpo-airport', 'magok-botanic'])
  },
  { id: 'all', label: '📋 전체', ids: null }
];
let seoulSpotTab = 'core';
let seoulTabSyncedSpotId = null;
let krCitiesExpanded = false;
let cityDirRegion = 'all';
let citySearchQuery = '';

function resolveSeoulSpotTab(spotId) {
  if (!spotId) return seoulSpotTab;
  const activeTab = SEOUL_SPOT_TABS.find((t) => t.id === seoulSpotTab);
  if (activeTab && (!activeTab.ids || activeTab.ids.has(spotId))) return seoulSpotTab;
  const found = SEOUL_SPOT_TABS.find((t) => !t.ids || t.ids.has(spotId));
  return found ? found.id : 'all';
}

function renderCityTimeButtons(landmark) {
  if (!globeLandmarksBarEl) return;
  const curLocale = detectTourLocale();
  const str = getTourStrings(curLocale);
  const cityMeta = getCityTitleMeta(landmark, curLocale);
  globeLandmarksBarEl.innerHTML = '';
  globeLandmarksBarEl.classList.add('city-sim-bar');

  const controlsRow = document.createElement('div');
  controlsRow.className = 'city-bar-row';

  const curTime = cityController.getTimeOfDay();
  for (const [mode, label] of [
    ['day', str.ui.dayBtn],
    ['night', str.ui.nightBtn]
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `globe-city-btn${curTime === mode ? ' active' : ''}`;
    b.textContent = label;
    b.addEventListener('click', () => {
      b.blur();
      cityController.setTimeOfDay(mode, 1.8);
      renderCityTimeButtons(landmark);
      syncShareUrlNow();
    });
    controlsRow.appendChild(b);
  }

  const curSpd = cityController.getDroneSpeedScale();
  const spdBtn = document.createElement('button');
  spdBtn.type = 'button';
  spdBtn.className = `globe-city-btn${curSpd > 1 ? ' active' : ''}`;
  spdBtn.textContent = `${str.ui.speedBtn} ${curSpd}x`;
  spdBtn.title = str.ui.speedBtnTitle;
  spdBtn.addEventListener('click', () => {
    spdBtn.blur();
    const nextSpd = curSpd === 1 ? 3 : curSpd === 3 ? 8 : 1;
    cityController.setDroneSpeedScale(nextSpd);
    renderCityTimeButtons(landmark);
    syncShareUrlNow();
  });
  controlsRow.appendChild(spdBtn);

  const lTourBtn = document.createElement('button');
  lTourBtn.type = 'button';
  lTourBtn.className = `globe-city-btn${landmarkTour?.isActive() ? ' active' : ''}`;
  lTourBtn.textContent = str.ui.tourBtn;
  lTourBtn.title = str.ui.tourBtnTitle;
  lTourBtn.addEventListener('click', () => {
    lTourBtn.blur();
    landmarkTour.start('all', landmark.id);
  });
  controlsRow.appendChild(lTourBtn);

  const wxBtn = document.createElement('button');
  wxBtn.type = 'button';
  syncCityWeatherButtonEl(wxBtn, curLocale);
  wxBtn.addEventListener('click', () => {
    wxBtn.blur();
    const curWxMode = cityController.getWeatherOverride?.() || 'auto';
    const idx = CITY_WEATHER_MODES.indexOf(curWxMode);
    const nextMode = CITY_WEATHER_MODES[(idx + 1) % CITY_WEATHER_MODES.length];
    cityController.setWeatherOverride?.(nextMode);
    syncCityWeatherButtonEl(wxBtn, detectTourLocale());
    syncShareUrlNow();
  });
  controlsRow.appendChild(wxBtn);

  const fpState = cityController.getFirstPersonState?.();
  const fpActiveNow = !!fpState?.active;
  const fpBtn = document.createElement('button');
  fpBtn.type = 'button';
  fpBtn.className = `globe-city-btn city-fp-btn${fpActiveNow ? ' active' : ''}`;
  fpBtn.textContent = str.ui.fpBtn || '🚶 1인칭';
  fpBtn.title = str.ui.fpBtnTitle || '';
  fpBtn.addEventListener('click', () => {
    fpBtn.blur();
    if (cityController.isFirstPerson?.()) {
      cityController.setFirstPersonMode?.('off');
    } else {
      stopOrbit();
      cityController.setFirstPersonMode?.('walk');
    }
    syncShareUrlNow();
  });
  controlsRow.appendChild(fpBtn);

  const lodBtn = document.createElement('button');
  lodBtn.type = 'button';
  cityLodBtnEl = lodBtn;
  syncCityLodButtonEl(lodBtn, curLocale);
  lodBtn.addEventListener('click', () => {
    lodBtn.blur();
    const curSt = cityController.getLandmarkLodState?.();
    cityController.setLandmarkLodEnabled?.(!(curSt?.enabled ?? true));
    syncCityLodButtonEl(lodBtn, detectTourLocale());
    syncShareUrlNow();
  });
  controlsRow.appendChild(lodBtn);

  if (fpActiveNow && fpState?.targets?.length) {
    const fpRow = document.createElement('div');
    fpRow.className = 'city-bar-row city-fp-row';
    const seenModes = new Set();
    const fpLabels = str.ui.fpModes || {};
    for (const t of fpState.targets) {
      if (seenModes.has(t.mode)) continue;
      seenModes.add(t.mode);
      const mBtn = document.createElement('button');
      mBtn.type = 'button';
      const isCurMode = fpState.target?.mode === t.mode;
      mBtn.className = `globe-city-btn city-fp-mode${isCurMode ? ' active' : ''}`;
      mBtn.textContent = fpLabels[t.mode] || t.mode;
      mBtn.addEventListener('click', () => {
        mBtn.blur();
        stopOrbit();
        cityController.setFirstPersonMode?.(t.id);
        syncShareUrlNow();
      });
      fpRow.appendChild(mBtn);
    }
    if (fpState.target?.countInMode > 1) {
      const stepWrap = document.createElement('span');
      stepWrap.className = 'city-fp-step';
      const prevR = document.createElement('button');
      prevR.type = 'button';
      prevR.className = 'globe-city-btn city-dir-arrow';
      prevR.textContent = '◀';
      prevR.title = str.ui.fpPrevTitle || '';
      prevR.addEventListener('click', () => {
        prevR.blur();
        cityController.cycleFirstPersonTarget?.(-1, true);
        syncShareUrlNow();
      });
      const cnt = document.createElement('span');
      cnt.className = 'city-fp-counter';
      cnt.textContent = `${fpState.target.modeIndex + 1}/${fpState.target.countInMode}`;
      const nextR = document.createElement('button');
      nextR.type = 'button';
      nextR.className = 'globe-city-btn city-dir-arrow';
      nextR.textContent = '▶';
      nextR.title = str.ui.fpNextTitle || '';
      nextR.addEventListener('click', () => {
        nextR.blur();
        cityController.cycleFirstPersonTarget?.(1, true);
        syncShareUrlNow();
      });
      stepWrap.append(prevR, cnt, nextR);
      fpRow.appendChild(stepWrap);
    }
    if (fpState.target?.kind === 'walk') {
      const walkHoldBtn = document.createElement('button');
      walkHoldBtn.type = 'button';
      walkHoldBtn.className = 'globe-city-btn city-fp-walk';
      walkHoldBtn.textContent = str.ui.fpWalkStepBtn || '▲ 걷기';
      walkHoldBtn.title = str.ui.fpWalkStepTitle || '';
      const stopWalk = () => cityController.setFirstPersonWalkInput?.(false);
      walkHoldBtn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        cityController.setFirstPersonWalkInput?.(true);
      });
      walkHoldBtn.addEventListener('pointerup', stopWalk);
      walkHoldBtn.addEventListener('pointercancel', stopWalk);
      walkHoldBtn.addEventListener('pointerleave', stopWalk);
      walkHoldBtn.addEventListener('blur', stopWalk);
      fpRow.appendChild(walkHoldBtn);
    } else {
      const frontBtn = document.createElement('button');
      frontBtn.type = 'button';
      frontBtn.className = 'globe-city-btn city-fp-front';
      frontBtn.textContent = str.ui.fpFrontBtn || '🧭 정면';
      frontBtn.title = str.ui.fpFrontTitle || '';
      frontBtn.addEventListener('click', () => {
        frontBtn.blur();
        cityController.resetFirstPersonLook?.();
      });
      fpRow.appendChild(frontBtn);
    }
    const fpExitBtn = document.createElement('button');
    fpExitBtn.type = 'button';
    fpExitBtn.className = 'globe-city-btn city-fp-exit';
    fpExitBtn.textContent = str.ui.fpExitBtn || '✕ 나가기';
    fpExitBtn.addEventListener('click', () => {
      fpExitBtn.blur();
      cityController.setFirstPersonMode?.('off');
      syncShareUrlNow();
    });
    fpRow.appendChild(fpExitBtn);
    globeLandmarksBarEl.appendChild(fpRow);
  }

  const curSpotId = cityController.getActiveSpotId?.();
  const fastSpots = cityController.getFastSpots();
  {
    const curSpot = curSpotId ? fastSpots.find((s) => s.id === curSpotId) : null;
    const cap = curSpot ? getSpotCaption(curSpot, '', curLocale) : null;
    const icon = curSpot ? (curSpot.label.match(/^\S+/) || [''])[0] : '';
    const fpLabels = str.ui.fpModes || {};
    const fpLabel = fpActiveNow && fpState?.target ? (fpLabels[fpState.target.mode] || '') : '';
    if (globeDescEl) {
      globeDescEl.textContent = fpActiveNow
        ? `${fpLabel}${fpState?.target?.countInMode > 1 ? ` (${fpState.target.modeIndex + 1}/${fpState.target.countInMode})` : ''} — ${fpState?.target?.kind === 'walk' ? (str.ui.fpWalkHint || '') : (str.ui.fpRideHint || '')}`
        : !curSpot
          ? (curLocale === 'ko' ? landmark.desc : `${landmark.emoji} ${cityMeta.title} — ${cityMeta.subtitle}`)
          : cap?.desc
            ? `${icon} ${cap.name} — ${cap.desc}`
            : `${icon} ${cap?.name || curSpot.label}`;
    }
    if (globeTitleEl) {
      globeTitleEl.textContent = fpActiveNow
        ? `${fpLabel || '🚶 1인칭'} · ${cityMeta.title}`
        : curSpot
          ? `${icon} ${cap?.name || curSpot.label} (${cityMeta.title} · 3D)`
          : `${landmark.emoji} ${cityMeta.title} (${landmark.countryId.toUpperCase()} · 3D)`;
    }
  }

  const side = ensureCitySidebar();
  const sideBody = side.querySelector('.city-sidebar-body');
  sideBody.innerHTML = '';
  side.querySelector('.city-sidebar-title').textContent = `📍 ${cityMeta.title} ${str.ui.exploreSuffix}`;
  side.querySelectorAll('.city-lang-pill').forEach((pill) => {
    pill.classList.toggle('active', pill.dataset.locale === curLocale);
  });
  const tabsRow = document.createElement('div');
  tabsRow.className = 'city-side-tabs';

  if (landmark.id === 'seoul-tower' && fastSpots.length > 0) {
    if (curSpotId && curSpotId !== seoulTabSyncedSpotId) {
      seoulSpotTab = resolveSeoulSpotTab(curSpotId);
      seoulTabSyncedSpotId = curSpotId;
    }
    for (const tab of SEOUL_SPOT_TABS) {
      const tBtn = document.createElement('button');
      tBtn.type = 'button';
      tBtn.className = `globe-city-btn city-tab-btn${seoulSpotTab === tab.id ? ' active' : ''}`;
      tBtn.textContent = tab.label;
      tBtn.dataset.spotTab = tab.id;
      tBtn.addEventListener('click', () => {
        tBtn.blur();
        seoulSpotTab = tab.id;
        seoulTabSyncedSpotId = curSpotId || null;
        renderCityTimeButtons(landmark);
      });
      tabsRow.appendChild(tBtn);
    }
  }
  if (tabsRow.children.length) sideBody.appendChild(tabsRow);

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = `globe-city-btn city-kr-toggle${krCitiesExpanded ? ' active' : ''}`;
  toggleBtn.setAttribute('aria-expanded', krCitiesExpanded ? 'true' : 'false');
  toggleBtn.textContent = `${str.ui.directoryToggle} (${TOURIST_LANDMARKS.length}) ${krCitiesExpanded ? '▴' : '▾'}`;
  toggleBtn.title = str.ui.directoryTitle;
  toggleBtn.addEventListener('click', () => {
    toggleBtn.blur();
    krCitiesExpanded = !krCitiesExpanded;
    renderCityTimeButtons(landmark);
  });
  globeLandmarksBarEl.appendChild(controlsRow);

  const visibleSpots =
    landmark.id === 'seoul-tower'
      ? (() => {
          const tabDef = SEOUL_SPOT_TABS.find((t) => t.id === seoulSpotTab);
          if (!tabDef || !tabDef.ids) return fastSpots;
          const filtered = fastSpots.filter((s) => tabDef.ids.has(s.id));
          return filtered.length > 0 ? filtered : fastSpots;
        })()
      : fastSpots;

  if (visibleSpots.length > 0) {
    const spotsRow = document.createElement('div');
    spotsRow.className = 'city-side-list';
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `globe-city-btn city-overview-btn${curSpotId ? '' : ' active'}`;
    allBtn.textContent = `🏙️ ${cityMeta.title} ${str.ui.allBtn}`;
    allBtn.title = str.ui.allBtnTitle;
    allBtn.addEventListener('click', () => {
      allBtn.blur();
      if (window.innerWidth <= 900) citySidebarOpen = false;
      stopOrbit();
      cityController.glideToOverview?.();
      renderCityTimeButtons(landmark);
      syncShareUrlNow();
    });
    spotsRow.appendChild(allBtn);
    for (const spot of visibleSpots) {
      const sBtn = document.createElement('button');
      sBtn.type = 'button';
      sBtn.className = `globe-city-btn${curSpotId === spot.id ? ' active' : ''}`;
      if (curLocale === 'ko') {
        sBtn.textContent = spot.label;
      } else {
        const icon = (spot.label.match(/^\S+/) || ['📍'])[0];
        const spCap = getSpotCaption(spot, '', curLocale);
        sBtn.textContent = `${icon} ${spCap.name || spot.label}`;
      }
      sBtn.addEventListener('click', () => {
        sBtn.blur();
        if (window.innerWidth <= 900) citySidebarOpen = false;
        stopOrbit();
        fadeTo(
          () => cityController.teleportToSpot(spot),
          () => {
            renderCityTimeButtons(landmark);
            syncShareUrlNow();
            if (!spot.streetLevel) startOrbit(camera, controls);
          }
        );
        syncCitySidebarOpen();
      });
      spotsRow.appendChild(sBtn);
    }
    sideBody.appendChild(spotsRow);
  }
  const dirNav = document.createElement('div');
  dirNav.className = 'city-dir-nav';
  const curCityIdx = TOURIST_LANDMARKS.findIndex((item) => item.id === landmark.id);
  const stepCity = (delta) => {
    const baseIdx = curCityIdx >= 0 ? curCityIdx : 0;
    const target = TOURIST_LANDMARKS[(baseIdx + delta + TOURIST_LANDMARKS.length) % TOURIST_LANDMARKS.length];
    if (target && target.id !== landmark.id) {
      enterCityDiorama(target);
      scheduleUrlSync();
    }
  };
  const prevCityLm = TOURIST_LANDMARKS[((curCityIdx >= 0 ? curCityIdx : 0) - 1 + TOURIST_LANDMARKS.length) % TOURIST_LANDMARKS.length];
  const nextCityLm = TOURIST_LANDMARKS[((curCityIdx >= 0 ? curCityIdx : 0) + 1) % TOURIST_LANDMARKS.length];
  const prevCityBtn = document.createElement('button');
  prevCityBtn.type = 'button';
  prevCityBtn.className = 'globe-city-btn city-dir-arrow city-dir-prev';
  prevCityBtn.textContent = '◀';
  prevCityBtn.title = prevCityLm ? `${str.ui.prevCityLabel || '이전 도시'}: ${getCityTitleMeta(prevCityLm, curLocale).title}` : str.ui.prevCityTitle;
  prevCityBtn.setAttribute('aria-label', prevCityBtn.title);
  prevCityBtn.addEventListener('click', () => {
    prevCityBtn.blur();
    stepCity(-1);
  });
  const nextCityBtn = document.createElement('button');
  nextCityBtn.type = 'button';
  nextCityBtn.className = 'globe-city-btn city-dir-arrow city-dir-next';
  nextCityBtn.textContent = '▶';
  nextCityBtn.title = nextCityLm ? `${str.ui.nextCityLabel || '다음 도시'}: ${getCityTitleMeta(nextCityLm, curLocale).title}` : str.ui.nextCityTitle;
  nextCityBtn.setAttribute('aria-label', nextCityBtn.title);
  nextCityBtn.addEventListener('click', () => {
    nextCityBtn.blur();
    stepCity(1);
  });
  dirNav.append(prevCityBtn, toggleBtn, nextCityBtn);
  sideBody.appendChild(dirNav);

  if (krCitiesExpanded) {
    const dirWrap = document.createElement('div');
    dirWrap.className = 'city-side-list kr-shelf';

    const rTabs = document.createElement('div');
    rTabs.className = 'city-side-tabs city-dir-tabs';
    for (const rid of ['all', 'kr', 'jp', 'world']) {
      const rb = document.createElement('button');
      rb.type = 'button';
      rb.className = `globe-city-btn city-tab-btn${cityDirRegion === rid ? ' active' : ''}`;
      rb.textContent = str.ui.regionTabs[rid] || rid;
      rb.addEventListener('click', () => {
        rb.blur();
        cityDirRegion = rid;
        renderCityTimeButtons(landmark);
      });
      rTabs.appendChild(rb);
    }
    dirWrap.appendChild(rTabs);

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'city-search-input';
    searchInput.placeholder = str.ui.searchPlaceholder;
    searchInput.value = citySearchQuery;
    dirWrap.appendChild(searchInput);

    const listEl = document.createElement('div');
    listEl.className = 'city-side-list';
    dirWrap.appendChild(listEl);

    const renderFilteredCities = () => {
      listEl.innerHTML = '';
      const q = citySearchQuery.trim().toLowerCase();
      const filtered = TOURIST_LANDMARKS.filter((item) => {
        if (!q && cityDirRegion === 'kr' && item.countryId !== 'kr') return false;
        if (!q && cityDirRegion === 'jp' && item.countryId !== 'jp') return false;
        if (!q && cityDirRegion === 'world' && (item.countryId === 'kr' || item.countryId === 'jp')) return false;
        if (!q) return true;
        const koM = TOUR_I18N.ko.cities[item.id];
        const enM = TOUR_I18N.en.cities[item.id];
        const jaM = TOUR_I18N.ja?.cities[item.id];
        const hay = `${item.id} ${item.city} ${item.name} ${item.country} ${koM?.title || ''} ${koM?.subtitle || ''} ${enM?.title || ''} ${enM?.subtitle || ''} ${jaM?.title || ''} ${jaM?.subtitle || ''}`.toLowerCase();
        return hay.includes(q);
      });
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.className = 'city-search-empty';
        empty.textContent = str.ui.noResults;
        listEl.appendChild(empty);
        return;
      }
      for (const regLm of filtered) {
        const rMeta = getCityTitleMeta(regLm, curLocale);
        const kBtn = document.createElement('button');
        kBtn.type = 'button';
        kBtn.className = `globe-city-btn${regLm.id === landmark.id ? ' active' : ''}`;
        kBtn.style.borderColor = 'rgba(56, 189, 248, 0.55)';
        kBtn.style.background = regLm.id === landmark.id ? 'rgba(56, 189, 248, 0.30)' : 'rgba(56, 189, 248, 0.12)';
        kBtn.textContent = `${regLm.emoji} ${rMeta.title}`;
        kBtn.title = rMeta.subtitle || regLm.name;
        kBtn.addEventListener('click', () => {
          kBtn.blur();
          if (regLm.id !== landmark.id) {
            enterCityDiorama(regLm);
            scheduleUrlSync();
          }
        });
        listEl.appendChild(kBtn);
      }
    };
    searchInput.addEventListener('input', () => {
      citySearchQuery = searchInput.value;
      renderFilteredCities();
    });
    renderFilteredCities();
    sideBody.appendChild(dirWrap);
    requestAnimationFrame(() => listEl.querySelector('.globe-city-btn.active')?.scrollIntoView({ block: 'nearest' }));
  }
  if (landmark.id === 'seoul-tower') {
    const mapBtn = document.createElement('button');
    mapBtn.type = 'button';
    mapBtn.className = `globe-city-btn city-side-map${isMinimapOn() ? ' active' : ''}`;
    mapBtn.textContent = `${str.ui.minimapLabel} ${isMinimapOn() ? str.ui.minimapOn : str.ui.minimapOff}`;
    mapBtn.title = str.ui.minimapTitle;
    mapBtn.addEventListener('click', () => {
      mapBtn.blur();
      setMinimapOn(!isMinimapOn());
      renderCityTimeButtons(landmark);
    });
    sideBody.appendChild(mapBtn);
  }
  const earthBtn = document.createElement('button');
  earthBtn.type = 'button';
  earthBtn.className = 'globe-city-btn city-side-earth';
  earthBtn.textContent = str.ui.backEarth;
  earthBtn.addEventListener('click', () => btnCityBackGlobe?.click());
  sideBody.appendChild(earthBtn);
  side.classList.remove('hidden');
  syncCitySidebarOpen();

  globeLandmarksBarEl.classList.remove('hidden');
}

// 서울 미니맵 (city-spot-fade.js): 서울 도시 화면·순회 모드에서 보고 있는 곳을 표시 (클로드)
createCityMinimap({
  camera,
  controls,
  getContext: () => {
    const seoul = !!state.cityMode && state.activeTouristId === 'seoul-tower' && cityController.isActive();
    if (!seoul) return { seoul: false };
    const id = (cityController.getActiveSpotId?.() || '').replace(/-encore$/, '') || null;
    const sp = id ? cityController.getFastSpots().find((s) => s.id === id) : null;
    return { seoul: true, tour: !!landmarkTour?.isActive(), spotId: id, spotLabel: sp?.label || '' };
  }
});
window.addEventListener('solar:minimap-pref', () => {
  if (state.cityMode && state.activeTouristId) {
    const lm = TOURIST_LANDMARKS.find((l) => l.id === state.activeTouristId);
    if (lm) renderCityTimeButtons(lm);
  }
});

function syncGlobalHudLocale(locale = detectTourLocale()) {
  const str = getTourStrings(locale);
  const elPrev = document.getElementById('btn-hud-prev');
  const elBack = document.getElementById('btn-hud-back');
  const elShare = document.getElementById('btn-share-view');
  const elMenu = document.getElementById('btn-mobile-menu');
  const elCollapse = document.getElementById('btn-collapse-globe');
  if (elPrev) elPrev.textContent = str.ui.hudPrev || '← 이전으로';
  if (elBack) elBack.textContent = str.ui.hudSolar || '← 태양계로';
  if (elShare) elShare.textContent = str.ui.hudShare || '🔗 공유';
  if (elMenu) elMenu.textContent = str.ui.hudMenu || '☰ 메뉴';
  if (elCollapse) elCollapse.textContent = str.ui.hudCollapse || '▾ 접기';
}

syncGlobalHudLocale();

window.addEventListener('solar:locale-change', () => {
  syncGlobalHudLocale();
  if (state.cityMode && state.activeTouristId) {
    const lm = TOURIST_LANDMARKS.find((l) => l.id === state.activeTouristId);
    if (lm) renderCityTimeButtons(lm);
  }
});

// 도시 사이드바: 넓은 화면(900px 초과)은 처음부터 펼침, 좁은 화면은 '📍 지역' 버튼만 두고 누르면 펼침 (클로드)
let citySidebarEl = null;
let citySidebarOpen = null; // null = 화면 폭으로 정함
function ensureCitySidebar() {
  if (citySidebarEl) return citySidebarEl;
  const el = document.createElement('nav');
  el.id = 'city-sidebar';
  el.className = 'city-sidebar hidden';
  el.setAttribute('aria-label', '도시 지역·명소');
  el.innerHTML = `<div class="city-sidebar-head"><span class="city-sidebar-title"></span><div class="city-sidebar-head-actions"><div class="city-lang-pills" role="group">${SUPPORTED_TOUR_LOCALES.map((l) => `<button type="button" class="globe-city-btn city-lang-pill" data-locale="${l.id}" title="${l.label}">${l.short}</button>`).join('')}</div><button type="button" class="globe-city-btn city-sidebar-close" aria-label="사이드바 접기">◀</button></div></div><div class="city-sidebar-body"></div>`;
  el.querySelectorAll('.city-lang-pill').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      setTourLocale(btn.dataset.locale);
      syncShareUrlNow();
    });
  });
  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.id = 'city-sidebar-open';
  openBtn.className = 'globe-city-btn city-sidebar-open hidden';
  openBtn.textContent = '📍 지역';
  openBtn.setAttribute('aria-label', '지역·명소 목록 열기');
  el.querySelector('.city-sidebar-close').addEventListener('click', (e) => {
    e.currentTarget.blur();
    citySidebarOpen = false;
    syncCitySidebarOpen();
  });
  openBtn.addEventListener('click', () => {
    openBtn.blur();
    citySidebarOpen = true;
    syncCitySidebarOpen();
  });
  document.body.append(el, openBtn);
  citySidebarEl = el;
  return el;
}
function syncCitySidebarOpen() {
  if (!citySidebarEl) return;
  const inCity = !!state.cityMode;
  const open = inCity && (citySidebarOpen ?? window.innerWidth > 900);
  citySidebarEl.classList.toggle('hidden', !open);
  document.getElementById('city-sidebar-open')?.classList.toggle('hidden', !inCity || open);
}
window.addEventListener('resize', () => {
  if (citySidebarOpen === null) syncCitySidebarOpen();
});

// --- 바닷속 탐험 (ocean.js) ---
// 바닷속 탐험 메뉴: 다른 지구본 도구는 숨기고 바다 고르기와 "지구로 돌아가기"만 남김
const EARTH_DEFAULT_DESC = () => BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!';

function renderDiveButtons(sites) {
  if (!globeCitiesEl) return;
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'globe-city-btn ocean-dive-back';
  back.textContent = '🌍 지구로 돌아가기';
  back.addEventListener('click', () => closeDiveMenu());
  const tour = document.createElement('button');
  tour.type = 'button';
  tour.className = 'globe-city-btn ocean-dive-back';
  tour.textContent = '📺 모든 바다 여행하기';
  tour.title = '저절로 헤엄치며 친구를 모두 만나면 다음 바다로 넘어가요';
  tour.addEventListener('click', () => tvEnterOcean('random', true));
  globeCitiesEl.replaceChildren(
    ...sites.map((lm) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'globe-city-btn ocean-dive-btn';
      b.textContent = `${lm.emoji} ${lm.shortName}`;
      b.title = lm.name;
      b.dataset.dive = lm.id;
      // 목록을 누르면 지구본이 그 바다로 돌아가고, 지구본의 핀을 눌러 들어감 (TV 리모컨은 핀을 못 고르니 바로 들어감)
      b.addEventListener('click', () => (remote.on ? enterOceanDive(lm.id) : selectDiveSite(lm.id)));
      return b;
    }),
    tour,
    back
  );
  globeCitiesEl.classList.remove('hidden');
}

// 켜져 있던 태풍·해류·날씨·명소 보기를 끔
function closeGlobeOverlays() {
  if (state.globeShowTyphoons) {
    state.globeShowTyphoons = false;
    typhoonPaused = false;
    btnGlobeTyphoon?.classList.remove('active');
    applyTyphoonState(false);
  }
  if (state.globeShowCurrents) {
    state.globeShowCurrents = false;
    state.activeCurrentId = null;
    btnGlobeCurrents?.classList.remove('active');
    applyOceanCurrentState(false);
  }
  if (state.globeShowWeather) {
    state.globeShowWeather = false;
    btnGlobeWeather?.classList.remove('active');
    applyWeatherState(false);
  }
  if (state.globeShowLandmarks) {
    state.globeShowLandmarks = false;
    btnGlobeLandmarks?.classList.remove('active');
    applyGlobeLandmarksState(false);
  }
}

// 지구본을 그 바다 쪽으로 부드럽게 돌림. 사용자가 끌어서 돌리면 멈춤
let globeFlyRaf = 0;
function flyGlobeTo(latDeg, lonDeg, secs = 1.1) {
  if (!globeSphere) return;
  cancelAnimationFrame(globeFlyRaf);
  const to = globeSphere.localToWorld(latLonToSphereVec(latDeg, lonDeg, 1)).normalize();
  const from = camera.position.clone().normalize();
  const d0 = camera.position.length();
  const d1 = THREE.MathUtils.clamp(d0, GLOBE_RADIUS * 2.2, GLOBE_RADIUS * 3.2);
  const q = new THREE.Quaternion().setFromUnitVectors(from, to);
  const qi = new THREE.Quaternion();
  const t0 = performance.now();
  controls.target.set(0, 0, 0);
  let stop = false;
  const onStart = () => (stop = true);
  controls.addEventListener('start', onStart);
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / (secs * 1000));
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    if (stop || !state.earthGlobeMode || state.oceanMode) {
      controls.removeEventListener('start', onStart);
      return;
    }
    qi.identity().slerp(q, e);
    camera.position.copy(from).applyQuaternion(qi).multiplyScalar(THREE.MathUtils.lerp(d0, d1, e));
    camera.lookAt(0, 0, 0);
    if (k < 1) globeFlyRaf = requestAnimationFrame(step);
    else controls.removeEventListener('start', onStart);
  };
  globeFlyRaf = requestAnimationFrame(step);
}

function selectDiveSite(id) {
  const site = DIVE_SITES.find((item) => item.id === id);
  if (!site) return;
  selectedDiveId = id;
  for (const [sid, entry] of divePinEntries) entry.btn.classList.toggle('selected', sid === id);
  globeCitiesEl?.querySelectorAll('[data-dive]').forEach((b) => b.classList.toggle('active', b.dataset.dive === id));
  if (globeDescEl) globeDescEl.textContent = `${site.emoji} ${site.name} — ${site.intro} 👉 지구본에서 반짝이는 핀을 눌러 들어가요!`;
  highlightLandmarkRegion(site.lat, site.lon, 9);
  flyGlobeTo(site.lat, site.lon);
  scheduleUrlSync();
}

function setDivePinsVisible(on) {
  if (!divePinsGroup) return;
  divePinsGroup.visible = on;
  for (const entry of divePinEntries.values()) {
    entry.labelObj.visible = false; // 보이는 쪽 핀만 updateGlobePinVisibility 가 다시 켬
    entry.btn.classList.remove('selected');
  }
  selectedDiveId = null;
}

function openDiveMenu() {
  closeGlobeOverlays();
  state.inspectCountryId = null;
  state.inspectCityName = null;
  if (globeCityMarker) globeCityMarker.visible = false;
  clearCountryTerritory();
  state.diveMenu = true;
  globePanel?.classList.add('dive-menu');
  if (globeTitleEl) globeTitleEl.textContent = '🤿 바닷속 탐험';
  if (globeDescEl) globeDescEl.textContent = '스쿠버 다이버가 되어 햇살 가득한 바닷속을 헤엄쳐 봐요! 지구본의 🤿 핀을 누르면 그 바다나 강으로 들어가요. 아래 목록을 누르면 그곳을 찾아 줘요.';
  renderDiveButtons(DIVE_SITES);
  setGlobePinLabelsVisible(false);
  setDivePinsVisible(true);
  // 핀이 여러 개 보이게 조금 멀리서
  if (camera.position.length() < GLOBE_RADIUS * 2.4) camera.position.setLength(GLOBE_RADIUS * 2.6);
  scheduleUrlSync();
}

function closeDiveMenu(resetText = true) {
  if (!state.diveMenu) return;
  state.diveMenu = false;
  globePanel?.classList.remove('dive-menu');
  cancelAnimationFrame(globeFlyRaf);
  setDivePinsVisible(false);
  clearCountryTerritory();
  if (!state.oceanMode && !state.cityMode) setGlobePinLabelsVisible(!state.globeShowWeather && !state.globeShowLandmarks);
  if (globeCitiesEl) {
    globeCitiesEl.replaceChildren();
    globeCitiesEl.classList.add('hidden');
  }
  if (resetText) {
    if (globeTitleEl) globeTitleEl.textContent = '🌍 지구 자세히 보기';
    if (globeDescEl) globeDescEl.textContent = EARTH_DEFAULT_DESC();
  }
}

btnGlobeDive?.addEventListener('click', openDiveMenu);

function enterOceanDive(siteId) {
  if (state.cityMode) exitCityDiorama(false);
  if (!oceanController.enter(siteId)) return;
  state.oceanMode = true;
  scheduleUrlSync(); // 지구본 핀 클릭은 바깥으로 안 퍼지므로 여기서 직접 주소를 바꿈(새로고침해도 그 바다로)
  cancelAnimationFrame(globeFlyRaf);
  setDivePinsVisible(false);
  clearCountryTerritory();
  if (standaloneGlobeRoot) standaloneGlobeRoot.visible = false;
  globePanel?.classList.add('hidden');
  btnShowGlobePanel?.classList.add('hidden');
}

function exitOceanDive(restoreGlobe = true) {
  if (!state.oceanMode) return;
  state.oceanMode = false;
  const { id } = oceanController.getShareState();
  oceanController.exit();
  if (!restoreGlobe || !state.earthGlobeMode) return;
  closeDiveMenu();
  if (standaloneGlobeRoot) standaloneGlobeRoot.visible = true;
  globePanel?.classList.remove('hidden');
  setGlobePanelCollapsed(false);
  controls.target.set(0, 0, 0);
  camera.position.setLength(GLOBE_RADIUS * 2.9);
  const lm = DIVE_SITES.find((item) => item.id === id);
  if (lm) focusGlobeLatLon(lm.lat, lm.lon);
}

document.getElementById('btn-ocean-exit')?.addEventListener('click', goBackOneStep);

function syncCityModeMenuUI(inCity) {
  document.body.classList.toggle('city-mode', inCity);
  if (!inCity) stopOrbit();
  if (!inCity) syncCitySidebarOpen();
  globeFeatureButtonsEl?.classList.toggle('hidden', inCity);
  btnCityBackGlobe?.classList.toggle('hidden', !inCity);
  btnExitGlobe?.classList.toggle('active', !inCity);
  if (inCity) {
    globeTyphoonsEl?.classList.add('hidden');
    globeTyphoonStagesEl?.classList.add('hidden');
    globeCurrentsEl?.classList.add('hidden');
    globeWeatherEl?.classList.add('hidden');
  }
  if (btnShowGlobePanel) {
    btnShowGlobePanel.textContent = inCity ? '▲ 도시 설명·도구' : '▲ 지구본 설명·도구';
  }
}

function enterCityDiorama(landmark) {
  if (!landmark) return;
  enterCitySection();
  closeMobileMenu();
  state.cityMode = true;
  state.activeTouristId = landmark.id;
  if (standaloneGlobeRoot) standaloneGlobeRoot.visible = false;
  setGlobePinLabelsVisible(false);
  if (globeLandmarksGroup) {
    globeLandmarksGroup.visible = false;
    for (const entry of globeLandmarkEntries.values()) entry.labelObj.visible = false;
  }
  if (satTileGroup) satTileGroup.visible = false;
  globeCitiesEl?.classList.add('hidden');

  const lodOpt = new URLSearchParams(location.search).get('lod');
  cityController.setLandmarkLodEnabled?.(lodOpt !== '0');
  cityController.enter(landmark);
  cityController.enterCityWeather?.(landmark);
  if (skyLook?.group) skyLook.group.visible = false;
  perf.kick();
  syncCityModeMenuUI(true);
  if (globeTitleEl) globeTitleEl.textContent = `${landmark.emoji} ${landmark.name} (${landmark.city} · 3D 시뮬레이션)`;
  if (globeDescEl) globeDescEl.textContent = landmark.desc;
  renderCityTimeButtons(landmark);
  setGlobePanelCollapsed(false);
}

function exitCityDiorama(restoreGlobe = true) {
  if (!state.cityMode) return;
  cityLodBtnEl = null;
  state.cityMode = false;
  cityController.exitCityWeather?.();
  cityController.exit();
  if (skyLook?.group) skyLook.group.visible = true;
  disposeCityComposer();
  syncCityModeMenuUI(false);
  globeLandmarksBarEl?.classList.remove('city-sim-bar');
  globeLandmarksBarEl?.classList.add('hidden');
  if (restoreGlobe && state.earthGlobeMode) {
    if (standaloneGlobeRoot) standaloneGlobeRoot.visible = true;
    controls.minDistance = GLOBE_RADIUS * 1.05;
    controls.maxDistance = GLOBE_RADIUS * 5.5;
    controls.target.set(0, 0, 0);
    if (globePinsGroup) globePinsGroup.visible = !state.globeShowWeather && !state.globeShowLandmarks;
    const lm = TOURIST_LANDMARKS.find((item) => item.id === state.activeTouristId);
    if (lm) focusGlobeLatLon(lm.lat, lm.lon);
    if (state.globeShowLandmarks) {
      applyGlobeLandmarksState(false);
    } else if (state.inspectCountryId) {
      const c = COUNTRIES.find((item) => item.id === state.inspectCountryId);
      const details = GLOBE_COUNTRY_DETAILS[state.inspectCountryId];
      if (globeTitleEl) globeTitleEl.textContent = '🌍 지구본 자세히 보기';
      if (c && globeDescEl) {
        globeDescEl.textContent = `${c.emoji} ${c.name} — ${details ? details.desc : getCountrySkyHint(c)}`;
      }
      if (globeCitiesEl && globeCitiesEl.childElementCount > 0) {
        globeCitiesEl.classList.remove('hidden');
      }
    } else {
      if (globeTitleEl) globeTitleEl.textContent = '🌍 지구본 자세히 보기';
      if (globeDescEl) {
        globeDescEl.textContent = state.globeShowWater
          ? BODY_LANDMARKS.earth?.intro || '손가락이나 마우스로 지구를 빙글빙글 돌려보고, 나라 핀을 눌러보세요!'
          : '🏜️ 지구에서 물이 모두 사라졌어요! 바다가 있던 곳은 거대한 사막과 깊은 골짜기로 변하고, 구름과 초록 숲도 사라졌어요.';
      }
    }
    setGlobePanelCollapsed(false);
  }
}

function initSatelliteTileLayer() {
  if (satTileGroup || !globeSphere) return;
  satTileGroup = new THREE.Group();
  satTileGroup.visible = false;
  globeSphere.add(satTileGroup);
}

function createMercatorTileMesh(z, tx, ty) {
  const n = 1 << z;
  const segs = z <= 5 ? 12 : 8;
  const radius = GLOBE_RADIUS * (1.001 + z * 0.00012);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= segs; iy++) {
    const v = iy / segs; // 0 = bottom, 1 = top
    const mercY = (ty + (1 - v)) / n;
    const latRad = Math.atan(Math.sinh(Math.PI * (1 - 2 * mercY)));
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);
    for (let ix = 0; ix <= segs; ix++) {
      const u = ix / segs;
      const lonDeg = ((tx + u) / n) * 360 - 180;
      const lonRad = THREE.MathUtils.degToRad(lonDeg);
      positions.push(
        radius * cosLat * Math.cos(lonRad),
        radius * sinLat,
        -radius * cosLat * Math.sin(lonRad)
      );
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < segs; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iy * (segs + 1) + ix;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = z;
  mesh.userData.loaded = false;
  mesh.userData.zoom = z;
  satTileGroup.add(mesh);

  const tex = inspectTexLoader.load(
    `${ESRI_TILE_URL}/${z}/${ty}/${tx}`,
    () => {
      mat.map = tex;
      mesh.userData.loaded = true;
      mat.needsUpdate = true;
    },
    undefined,
    () => {
      mesh.userData.loaded = true;
      mesh.userData.failed = true;
    }
  );
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(2, renderer.capabilities.getMaxAnisotropy());
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;

  return mesh;
}

let activeSatKeys = new Set();
let satSwapStartedAt = 0;
let satSwapPending = false;
let pendingSatViewKey = '';
let pendingSatViewSince = 0;

function updateSatelliteTiles() {
  if (!satTileGroup || !globeSphere) return;
  const dist = camera.position.length();

  if (state.inspectBodyId === 'earth') {
    controls.rotateSpeed = THREE.MathUtils.clamp((dist - GLOBE_RADIUS) / (GLOBE_RADIUS * 1.1), 0.1, 0.85);
    controls.zoomSpeed = THREE.MathUtils.clamp((dist - GLOBE_RADIUS) / (GLOBE_RADIUS * 0.85), 0.25, 1.0);
    const pinScale = THREE.MathUtils.clamp((dist - GLOBE_RADIUS) / (GLOBE_RADIUS * 1.4), 0.14, 1.0);
    if (globePinsGroup) {
      for (const ch of globePinsGroup.children) {
        if (ch.isMesh) ch.scale.setScalar(pinScale);
      }
    }
    if (globeCityMarker) globeCityMarker.scale.setScalar(pinScale);
  } else {
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 1.0;
  }

  const canShowSat =
    state.earthGlobeMode &&
    state.inspectBodyId === 'earth' &&
    state.globeShowWater &&
    dist <= 4.85;

  if (!canShowSat) {
    satTileGroup.visible = false;
    if (globeClouds?.material && state.inspectBodyId === 'earth') {
      globeClouds.material.opacity = 0.78;
    }
    return;
  }

  satTileGroup.visible = true;
  if (globeClouds?.material) {
    globeClouds.material.opacity = dist < 4.1 ? 0.14 : 0.35;
  }

  const z = dist > 4.15 ? 4 : dist > 3.52 ? 6 : dist > 3.24 ? 8 : 10;
  const localDir = globeSphere.worldToLocal(camera.position.clone()).normalize();
  const latDeg = THREE.MathUtils.clamp(
    THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(localDir.y, -1, 1))),
    -85.05,
    85.05
  );
  if (Math.abs(latDeg) > 74) {
    satTileGroup.visible = false;
    return;
  }
  const lonDeg = THREE.MathUtils.radToDeg(Math.atan2(-localDir.z, localDir.x));
  const latR = THREE.MathUtils.degToRad(latDeg);
  const mercYNorm = (1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2;

  const n = 1 << z;
  const cx = Math.floor(((lonDeg + 180) / 360) * n);
  const cy = THREE.MathUtils.clamp(Math.floor(mercYNorm * n), 0, n - 1);

  const now = performance.now();
  const viewKey = `${z}/${cy}/${cx}`;
  if (viewKey !== lastSatTileKey) {
    if (viewKey !== pendingSatViewKey) {
      pendingSatViewKey = viewKey;
      pendingSatViewSince = now;
    }
    // Debounce 130ms so rapid wheel-zooming skips intermediate zoom levels
    if (lastSatTileKey === '' || now - pendingSatViewSince >= 130) {
      lastSatTileKey = viewKey;
      satSwapStartedAt = now;
      satSwapPending = true;
      activeSatKeys = new Set();

      const latCos = Math.max(0.35, Math.cos(latR));
      const baseHalfX = z >= 8 ? 3 : 2;
      const halfX = Math.min(7, Math.ceil(baseHalfX / latCos));
      const halfY = 2;
      for (let dy = -halfY; dy <= halfY; dy++) {
        const ty = cy + dy;
        if (ty < 0 || ty >= n) continue;
        const tileCenterLat = THREE.MathUtils.radToDeg(
          Math.atan(Math.sinh(Math.PI * (1 - 2 * ((ty + 0.5) / n))))
        );
        if (tileCenterLat > 75 || tileCenterLat < -78) continue;
        for (let dx = -halfX; dx <= halfX; dx++) {
          const tx = ((cx + dx) % n + n) % n;
          const key = `${z}/${ty}/${tx}`;
          activeSatKeys.add(key);
          let mesh = satTileCache.get(key);
          if (!mesh) {
            mesh = createMercatorTileMesh(z, tx, ty);
            satTileCache.set(key, mesh);
          } else {
            satTileCache.delete(key);
            satTileCache.set(key, mesh);
          }
          mesh.visible = true;
        }
      }
    }
  }

  if (satSwapPending) {
    let allReady = true;
    for (const key of activeSatKeys) {
      const m = satTileCache.get(key);
      if (!m || !m.userData.loaded) {
        allReady = false;
        break;
      }
    }
    if (allReady || now - satSwapStartedAt > 1600) {
      satSwapPending = false;
      for (const [key, m] of satTileCache) {
        if (activeSatKeys.has(key)) {
          m.visible = true;
          if (m.userData.loaded && !m.userData.failed) {
            m.material.transparent = false;
            m.material.opacity = 1;
            m.material.needsUpdate = true;
          }
        } else {
          m.visible = false;
        }
      }
    }
  }

  while (satTileCache.size > 150) {
    const oldestKey = satTileCache.keys().next().value;
    if (activeSatKeys.has(oldestKey)) break;
    const oldMesh = satTileCache.get(oldestKey);
    satTileCache.delete(oldestKey);
    if (oldMesh) {
      satTileGroup.remove(oldMesh);
      oldMesh.geometry?.dispose();
      oldMesh.material?.map?.dispose();
      oldMesh.material?.dispose();
    }
  }
}

// --- UI: Info Card & Bottom Dock ---
const infoCard = document.getElementById('info-card');
const btnCollapseCard = document.getElementById('btn-collapse-card');
const btnShowInfoCard = document.getElementById('btn-show-info-card');
const planetButtonsEl = document.getElementById('planet-buttons');

function setInfoCardCollapsed(collapsed) {
  if (!infoCard) return;
  infoCard.classList.toggle('collapsed', collapsed);
  btnShowInfoCard?.classList.toggle('hidden', !collapsed || !state.selectedId);
}

btnCollapseCard?.addEventListener('click', () => setInfoCardCollapsed(true));
btnShowInfoCard?.addEventListener('click', () => setInfoCardCollapsed(false));

function buildPlanetDock() {
  for (const data of CELESTIAL_BODIES) {
    if (data.showInDock === false) continue;
    const btn = document.createElement('button');
    btn.className = 'planet-btn';
    btn.dataset.id = data.id;

    const dot = document.createElement('span');
    dot.className = `planet-dot${data.hasRings ? ' has-ring' : ''}`;
    dot.style.background =
      data.id === 'sun'
        ? 'radial-gradient(circle at 35% 35%, #fff3b0, #ff9f1c 65%, #e76f51)'
        : `radial-gradient(circle at 32% 32%, ${data.color}, #0b1020 90%)`;

    const name = document.createElement('span');
    name.textContent = data.name;

    btn.appendChild(dot);
    btn.appendChild(name);
    btn.addEventListener('click', () => selectBody(data.id));
    planetButtonsEl.appendChild(btn);
  }
}

function updateSelectedUI(id) {
  document.querySelectorAll('.planet-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === id);
  });
  for (const [bId, entry] of bodyEntries.entries()) {
    if (entry.labelDiv) {
      entry.labelDiv.classList.toggle('selected', bId === id);
    }
  }

  if (!id) {
    infoCard.classList.add('hidden');
    infoCard.classList.remove('collapsed');
    btnShowInfoCard?.classList.add('hidden');
    return;
  }

  const data = bodyEntries.get(id).data;
  if (btnShowInfoCard) {
    btnShowInfoCard.textContent = `▲ ${data.emoji || '🪐'} ${data.name} 설명 보기`;
  }
  setInfoCardCollapsed(false);
  document.getElementById('card-emoji').textContent = data.emoji || '🪐';
  document.getElementById('card-title').textContent = data.name;
  document.getElementById('card-nickname').textContent = data.nickname || '';
  document.getElementById('card-desc').textContent = data.desc || '';
  document.getElementById('stat-size').textContent = data.sizeText || '-';
  document.getElementById('stat-orbit-label').textContent =
    data.type === 'moon' ? '🔄 공전 · 자전 시간' : '☀️ 한 바퀴 도는 시간';
  document.getElementById('stat-orbit').textContent = data.orbitText || '-';
  document.getElementById('stat-temp').textContent = data.tempText || '-';
  document.getElementById('stat-moons').textContent = data.moonsText || '-';
  document.getElementById('card-fact').textContent = data.fact || '';

  const moonsSection = document.getElementById('card-moons-section');
  const moonPhasesSection = document.getElementById('card-moon-phases');
  const moonPhaseList = document.getElementById('card-moon-phase-list');
  if (moonPhasesSection && moonPhaseList) {
    moonPhaseList.innerHTML = '';
    if (id === 'moon') {
      const MOON_VIEW_PHASES = [
        { label: '🌑 삭', phi: Math.PI * 0.92 },
        { label: '🌒 초승달', phi: Math.PI * 0.72 },
        { label: '🌓 반달(상현)', phi: Math.PI * 0.5 },
        { label: '🌔 볼록달', phi: Math.PI * 0.28 },
        { label: '🌕 보름달', phi: 0 },
        { label: '🌖 기울어가는 달', phi: -Math.PI * 0.28 },
        { label: '🌗 반달(하현)', phi: -Math.PI * 0.5 },
        { label: '🌘 그믐달', phi: -Math.PI * 0.72 }
      ];
      for (const p of MOON_VIEW_PHASES) {
        const pBtn = document.createElement('button');
        pBtn.type = 'button';
        pBtn.className = 'card-moon-btn';
        pBtn.textContent = p.label;
        pBtn.addEventListener('click', () => {
          moonPhaseList.querySelectorAll('.card-moon-btn').forEach((b) => b.classList.remove('active'));
          pBtn.classList.add('active');
          const moonPos = getBodyWorldPos('moon');
          const toSun = moonPos.clone().negate().normalize();
          const right = new THREE.Vector3().crossVectors(toSun, new THREE.Vector3(0, 1, 0)).normalize();
          const viewDir = toSun
            .clone()
            .multiplyScalar(Math.cos(p.phi))
            .addScaledVector(right, Math.sin(p.phi))
            .add(new THREE.Vector3(0, 0.1, 0))
            .normalize();
          const dist = Math.max(camera.position.distanceTo(moonPos), 0.75);
          controls.target.copy(moonPos);
          camera.position.copy(moonPos).addScaledVector(viewDir, dist);
          controls.update();
        });
        moonPhaseList.appendChild(pBtn);
      }
      moonPhasesSection.classList.remove('hidden');
    } else {
      moonPhasesSection.classList.add('hidden');
    }
  }
  const earthGlobeBtn = document.getElementById('btn-earth-globe');
  if (earthGlobeBtn) {
    const canInspect = id === 'earth' || Boolean(BODY_LANDMARKS[id]);
    earthGlobeBtn.classList.toggle('hidden', !canInspect);
    if (canInspect) {
      earthGlobeBtn.textContent = id === 'earth' ? '🌍 지구본 자세히 보기' : `🔍 ${data.name} 자세히 보기`;
    }
  }
  const moonsTitle = document.getElementById('card-moons-title');
  const moonsList = document.getElementById('card-moons-list');
  moonsList.innerHTML = '';

  const childMoons = CELESTIAL_BODIES.filter((b) => b.parentId === id);
  if (childMoons.length > 0) {
    moonsTitle.textContent = `🌙 ${data.name}의 달 친구들 (눌러서 보기)`;
    for (const m of childMoons) {
      const btn = document.createElement('button');
      btn.className = 'card-moon-btn';
      btn.textContent = `${m.emoji} ${m.name}`;
      btn.addEventListener('click', () => selectBody(m.id));
      moonsList.appendChild(btn);
    }
    moonsSection.classList.remove('hidden');
  } else if (data.parentId && bodyEntries.has(data.parentId)) {
    const parent = bodyEntries.get(data.parentId).data;
    moonsTitle.textContent = `🪐 ${parent.name} 주위를 돌고 있어요`;

  const backBtn = document.createElement('button');
    backBtn.className = 'card-moon-btn';
    backBtn.textContent = `↩️ ${parent.emoji} ${parent.name}으로 돌아가기`;
    backBtn.addEventListener('click', () => selectBody(parent.id));
    moonsList.appendChild(backBtn);
    moonsSection.classList.remove('hidden');
  } else {
    moonsSection.classList.add('hidden');
  }

  infoCard.classList.remove('hidden');
}

function selectBody(id) {
  if (state.earthSkyMode) exitEarthSkyView();
  if (state.earthGlobeMode) exitEarthGlobeMode();
  if (eventsController && eventsController.isActive()) eventsController.exitEvent();
  state.selectedId = id;
  updateSelectedUI(id);
  focusCameraOnBody(id);
  scheduleUrlSync();
}

// --- Raycasting for clicking 3D planets directly ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (state.earthGlobeMode || state.earthSkyMode) return;
  const dx = e.clientX - pointerDownPos.x;
  const dy = e.clientY - pointerDownPos.y;
  if (Math.hypot(dx, dy) > 6) return; // drag, not click

  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(clickableMeshes, false);
  if (hits.length > 0) {
    const id = hits[0].object.userData.bodyId;
    if (id) selectBody(id);
  }
});

// --- HUD Button Listeners ---
document.getElementById('btn-scale-kid').addEventListener('click', () => applyScaleMode('kid'));
document.getElementById('btn-scale-real').addEventListener('click', () => applyScaleMode('real'));

const btnPlayPause = document.getElementById('btn-play-pause');
btnPlayPause.addEventListener('click', () => {
  state.isPlaying = !state.isPlaying;
  btnPlayPause.textContent = state.isPlaying ? '⏸️ 멈춤' : '▶️ 재생';
});

document.querySelectorAll('.speed-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.speed === 'realtime') {
      state.realTimeMode = true;
      if (!state.isPlaying) {
        state.isPlaying = true;
        btnPlayPause.textContent = '⏸️ 멈춤';
      }
    } else {
      state.realTimeMode = false;
      state.speedMultiplier = Number(btn.dataset.speed);
    }
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

const btnOrbits = document.getElementById('btn-toggle-orbits');
btnOrbits.addEventListener('click', () => {
  state.showOrbits = !state.showOrbits;
  btnOrbits.classList.toggle('active', state.showOrbits);
  for (const entry of bodyEntries.values()) {
    if (entry.orbitLine) entry.orbitLine.visible = state.showOrbits;
  }
});

const btnLabels = document.getElementById('btn-toggle-labels');
btnLabels.addEventListener('click', () => {
  state.showLabels = !state.showLabels;
  btnLabels.classList.toggle('active', state.showLabels);
  for (const entry of bodyEntries.values()) {
    if (entry.labelObj) {
      entry.labelObj.visible = state.showLabels && !(state.earthSkyMode && entry.data.id === 'earth');
    }
  }
});

const btnConstellations = document.getElementById('btn-toggle-constellations');
btnConstellations.addEventListener('click', () => {
  state.showConstellations = !state.showConstellations;
  btnConstellations.classList.toggle('active', state.showConstellations);
  constellationGroup.visible = state.showConstellations;
  for (const cEntry of constellationEntries.values()) {
    cEntry.labelObj.visible = state.showConstellations;
  }
});

document.getElementById('btn-earth-sky').addEventListener('click', () => {
  if (state.earthSkyMode) {
    resetOverviewCamera();
  } else {
    enterEarthSkyView('big-dipper');
  }
});

document.getElementById('btn-exit-sky').addEventListener('click', resetOverviewCamera);

document.getElementById('btn-overview').addEventListener('click', () => {
  if (eventsController.isActive()) {
    eventsController.exitEvent();
  } else {
    resetOverviewCamera();
  }
});

document.getElementById('btn-city-fullscreen')?.addEventListener('click', () => document.getElementById('btn-fullscreen')?.click());
const btnFullscreen = document.getElementById('btn-fullscreen');

function getFullscreenElement() {
  return (
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement ||
    null
  );
}

// 바닷속 오른쪽 위 ⛶ 아이콘 (메뉴를 숨겨도 남음). 전체화면을 못 쓰는 브라우저(아이폰 사파리 등)에선 숨김
const btnOceanFullscreen = document.getElementById('btn-ocean-fullscreen');
const fullscreenSupported = Boolean(
  document.fullscreenEnabled || document.webkitFullscreenEnabled || document.mozFullScreenEnabled || document.msFullscreenEnabled
);
if (btnOceanFullscreen && !fullscreenSupported) btnOceanFullscreen.classList.add('ocean-fs-unsupported');
if (!fullscreenSupported) document.getElementById('btn-city-fullscreen')?.remove();

function updateFullscreenButton() {
  const isFull = Boolean(getFullscreenElement());
  btnFullscreen.classList.toggle('active', isFull);
  btnFullscreen.textContent = isFull ? '⛶ 창모드' : '⛶ 전체화면';
  if (btnOceanFullscreen) {
    const label = isFull ? '전체화면 끝내기' : '전체화면으로 보기';
    btnOceanFullscreen.title = label;
    btnOceanFullscreen.setAttribute('aria-label', label);
    btnOceanFullscreen.setAttribute('aria-pressed', isFull ? 'true' : 'false');
  }
}

btnOceanFullscreen?.addEventListener('click', (e) => {
  e.stopPropagation();
  btnOceanFullscreen.blur();
  toggleFullscreen();
});
btnFullscreen.addEventListener('click', () => toggleFullscreen());

async function toggleFullscreen() {
  const root = document.documentElement;
  const req =
    root.requestFullscreen ||
    root.webkitRequestFullscreen ||
    root.mozRequestFullScreen ||
    root.msRequestFullscreen;
  const exit =
    document.exitFullscreen ||
    document.webkitExitFullscreen ||
    document.mozCancelFullScreen ||
    document.msExitFullscreen;

  try {
    if (!getFullscreenElement()) {
      if (req) {
        await req.call(root);
      } else {
        alert('이 브라우저에서는 전체화면 버튼을 지원하지 않아요. 키보드의 F11 키를 눌러보세요!');
      }
    } else if (exit) {
      await exit.call(document);
    }
  } catch (err) {
    console.warn('Fullscreen request failed:', err);
    alert('전체화면 전환이 브라우저에서 차단되었어요. 키보드의 F11 키를 눌러보세요!');
  }
  updateFullscreenButton();
}

document.addEventListener('fullscreenchange', updateFullscreenButton);
document.addEventListener('webkitfullscreenchange', updateFullscreenButton);
document.addEventListener('mozfullscreenchange', updateFullscreenButton);
document.addEventListener('MSFullscreenChange', updateFullscreenButton);
document.getElementById('btn-close-card').addEventListener('click', () => {
  state.selectedId = null;
  hasPrevTarget = false;
  updateSelectedUI(null);
});

const hudTopEl = document.querySelector('.hud-top');
function syncHudBottomVar() {
  if (!hudTopEl) return;
  const bottom = Math.ceil(hudTopEl.getBoundingClientRect().bottom + 10);
  document.documentElement.style.setProperty('--hud-bottom', `${bottom}px`);
}
syncHudBottomVar();
if (window.ResizeObserver && hudTopEl) {
  new ResizeObserver(syncHudBottomVar).observe(hudTopEl);
}

window.addEventListener('resize', () => {
  syncHudBottomVar();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
  if (cityComposer) {
    cityComposer.setPixelRatio(renderer.getPixelRatio());
    cityComposer.setSize(window.innerWidth, window.innerHeight);
    cityBloomPass?.resolution.set(window.innerWidth, window.innerHeight);
  }
});

// --- Initialize & Animate ---
buildPlanetDock();
buildSkyCountries();
buildConstellationButtons();
applyScaleMode('kid');

const eventsController = createSpaceEventsController({
  scene,
  camera,
  controls,
  state,
  bodyEntries,
  getBodyWorldPos,
  applyScaleMode,
  resetOverviewCamera
});

// 우주 순회 모드 (TV 에 틀어 두는 자동 태양계 여행)
const spaceTour = createSpaceTour({
  camera,
  controls,
  state,
  bodyEntries,
  eventsController,
  resetOverviewCamera,
  setAsteroidsHidden: (h) => { asteroidMat.visible = !h; },
  prepare() {
    closeMobileMenu();
    if (eventsController.isActive()) eventsController.exitEvent();
    if (landmarkTour?.isActive()) landmarkTour.stop(true);
    if (state.cityMode) exitCityDiorama(false);
    if (state.oceanMode) exitOceanDive(false);
    if (state.earthSkyMode) exitEarthSkyView();
    if (state.earthGlobeMode) exitEarthGlobeMode();
    state.selectedId = null;
    updateSelectedUI(null);
    if (TV_BROWSER) {
      warmText([...bodyEntries.values()].map(({ data: d }) => [d.emoji, d.name, d.nickname, d.desc, d.fact].join(' ')));
      warmPrograms(scene, camera, () => spaceTour.isActive());
    }
  }
});
document.getElementById('btn-space-tour')?.addEventListener('click', () => spaceTour.start());
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (spaceTour.isActive()) {
      spaceTour.stop();
    } else if (state.cityMode && cityController.isFirstPerson?.()) {
      e.preventDefault();
      cityController.setFirstPersonMode?.('off');
      syncShareUrlNow();
    }
  }
});

// 명소 순회 모드 (TV·전시용 세계·한국 3D 명소 자동 투어)
const cityDayNightCycle = createDayNightCycle({ cityController, isEnabled: () => state.cityMode && !landmarkTour.isActive() });
const landmarkTour = createLandmarkTour({
  camera,
  controls,
  state,
  cityController,
  enterCity: enterCityDiorama,
  exitCity: exitCityDiorama,
  onExitKeepCity(curLm) {
    const lm = curLm || TOURIST_LANDMARKS.find((item) => item.id === state.activeTouristId) || TOURIST_LANDMARKS[0];
    syncCityModeMenuUI(true);
    if (lm) {
      if (globeTitleEl) globeTitleEl.textContent = `${lm.emoji} ${lm.name} (${lm.city} · 3D 시뮬레이션)`;
      if (globeDescEl) globeDescEl.textContent = lm.desc;
      renderCityTimeButtons(lm);
    }
    setGlobePanelCollapsed(false);
  },
  syncUrlNow: syncShareUrlNow,
  TOURIST_LANDMARKS,
  prepare() {
    closeMobileMenu();
    if (spaceTour.isActive()) spaceTour.stop(true);
    if (eventsController.isActive()) eventsController.exitEvent();
    if (state.oceanMode) exitOceanDive(false);
    if (state.earthSkyMode) exitEarthSkyView();
    if (!state.earthGlobeMode || state.inspectBodyId !== 'earth') enterEarthGlobeMode('earth');
  }
});
document.getElementById('btn-landmark-tour')?.addEventListener('click', () => landmarkTour.start('all'));
btnGlobeLandmarkTour?.addEventListener('click', () => landmarkTour.start('all'));

// Space events & sidebar drawer buttons
const controlsBarEl = document.getElementById('controls-bar');
const btnMobileMenu = document.getElementById('btn-mobile-menu');
const btnCloseMobileMenu = document.getElementById('btn-close-mobile-menu');
const mobileMenuBackdrop = document.getElementById('mobile-menu-backdrop');

function openMobileMenu() {
  if (!controlsBarEl) return;
  controlsBarEl.classList.add('open');
  mobileMenuBackdrop?.classList.remove('hidden');
  btnMobileMenu?.setAttribute('aria-expanded', 'true');
}

function closeMobileMenu() {
  if (!controlsBarEl) return;
  controlsBarEl.classList.remove('open');
  mobileMenuBackdrop?.classList.add('hidden');
  btnMobileMenu?.setAttribute('aria-expanded', 'false');
}

btnMobileMenu?.addEventListener('click', () => {
  if (controlsBarEl?.classList.contains('open')) {
    closeMobileMenu();
  } else {
    openMobileMenu();
  }
});
btnCloseMobileMenu?.addEventListener('click', closeMobileMenu);
mobileMenuBackdrop?.addEventListener('click', closeMobileMenu);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMobileMenu();
});

// 📺 TV 리모컨 (tv-remote.js): 리모컨에선 큰 버튼 몇 개짜리 TV 메뉴가 기본 — 아무 키나 누르면 뜨고, TV 로 열면 바로 뜸
const clickById = (id) => document.getElementById(id)?.click();
const isOn = (id) => document.getElementById(id)?.classList.contains('active');
// 어디에 있든 바다로: 지구본을 거쳐 그 바다에 들어가서 순회 모드(여러 바다 차례로) 또는 자동헤엄
function tvEnterOcean(siteId, show) {
  closeMobileMenu();
  if (spaceTour.isActive()) spaceTour.stop();
  if (landmarkTour.isActive()) landmarkTour.stop(true);
  if (!state.oceanMode) {
    if (state.cityMode) exitCityDiorama(false);
    if (!state.earthGlobeMode || state.inspectBodyId !== 'earth') enterEarthGlobeMode('earth');
  }
  enterOceanDive(siteId);
  if (!state.oceanMode) return;
  if (show) oceanController.applyOptions({ show: true });
  else if (!isOn('btn-ocean-auto')) clickById('btn-ocean-auto');
  scheduleUrlSync();
}
function tvSeaMenu() {
  return {
    title: '🌊 어느 바다·강으로 갈까요?',
    items: DIVE_SITES.map((site) => ({ label: `${site.emoji} ${site.name}`, run: () => tvEnterOcean(site.id, false) }))
  };
}
function tvEnterCity(lm) {
  closeMobileMenu();
  if (spaceTour.isActive()) spaceTour.stop();
  if (landmarkTour.isActive()) landmarkTour.stop(true);
  if (state.oceanMode) exitOceanDive(false);
  if (!state.earthGlobeMode || state.inspectBodyId !== 'earth') enterEarthGlobeMode('earth');
  enterCityDiorama(lm);
  scheduleUrlSync();
}
function tvMainMenu() {
  const inOcean = state.oceanMode && oceanController.isActive();
  const inCity = state.cityMode && cityController.isActive();
  const showing = document.body.classList.contains('ocean-show');
  const items = [];
  if (inCity) {
    const activeLm = TOURIST_LANDMARKS.find((item) => item.id === state.activeTouristId) || TOURIST_LANDMARKS[0];
    if (landmarkTour.isActive()) {
      items.push({ label: '⏹️ 도시 여행 끝내기', run: () => landmarkTour.stop(false) });
    } else {
      items.push({
        label: '📺 도시 여행 모드',
        sub: '한국·세계 3D 도시를 자동으로 돌아봐요',
        run: () => ({
          title: '📺 도시 여행 테마 고르기',
          items: LANDMARK_TOUR_COLLECTIONS.map((col) => ({
            label: `${col.label} — ${col.fullLabel}`,
            run: () => landmarkTour.start(col.id, col.id === 'all' ? activeLm.id : null)
          }))
        })
      });
    }
    items.push({
      label: cityController.isFirstPerson?.() ? '🛰️ 3D 조감 시점으로 나가기' : '🚶 1인칭 시점 체험 (산책·탑승)',
      sub: '거리 도보 산책 및 차량·열차·선박·케이블카 탑승',
      run: () => {
        if (cityController.isFirstPerson?.()) {
          cityController.setFirstPersonMode?.('off');
          syncShareUrlNow();
          return;
        }
        const targets = cityController.getFirstPersonTargets?.() || [];
        const fpNames = getTourStrings(detectTourLocale()).ui.fpModes || {};
        if (targets.length <= 1) {
          stopOrbit();
          cityController.setFirstPersonMode?.('walk');
          syncShareUrlNow();
          return;
        }
        return {
          title: '🚶 1인칭 시점 선택',
          items: targets.map((t) => ({
            label: `${fpNames[t.mode] || t.mode}${t.countInMode > 1 ? ` #${t.modeIndex + 1}` : ''}`,
            run: () => {
              stopOrbit();
              cityController.setFirstPersonMode?.(t.id);
              syncShareUrlNow();
            }
          }))
        };
      }
    });
    const isNight = cityController.getTimeOfDay() === 'night';
    items.push({
      label: isNight ? '☀️ 낮으로 바꾸기' : '🌙 야경으로 바꾸기',
      sub: '도시 시간대 전환',
      run: () => {
        cityController.setTimeOfDay(isNight ? 'day' : 'night', 1.8);
        renderCityTimeButtons(activeLm);
        syncShareUrlNow();
        return 'stay';
      }
    });
    const curSpd = cityController.getDroneSpeedScale();
    const nextSpd = curSpd === 1 ? 3 : curSpd === 3 ? 8 : 1;
    items.push({
      label: `🚀 이동 속도 (${curSpd}x → ${nextSpd}x)`,
      run: () => {
        cityController.setDroneSpeedScale(nextSpd);
        renderCityTimeButtons(activeLm);
        syncShareUrlNow();
        return 'stay';
      }
    });
    const spots = cityController.getFastSpots();
    if (spots.length > 0) {
      items.push({
        label: `📍 ${activeLm.city} 바로가기 (${spots.length})`,
        run: () => ({
          title: `📍 ${activeLm.city} 바로가기`,
          items: [{
            label: `🏙️ ${landmarkCityName(activeLm)} 전체 보기`,
            run: () => {
              cityController.glideToOverview?.();
              renderCityTimeButtons(activeLm);
              syncShareUrlNow();
            }
          }].concat(spots.map((sp) => ({
            label: sp.label,
            run: () => {
              (cityController.glideToSpot || cityController.teleportToSpot)(sp);
              renderCityTimeButtons(activeLm);
              syncShareUrlNow();
            }
          })))
        })
      });
    }
    const krCities = TOURIST_LANDMARKS.filter((lm) => lm.countryId === 'kr');
    const jpCities = TOURIST_LANDMARKS.filter((lm) => lm.countryId === 'jp');
    const worldCities = TOURIST_LANDMARKS.filter((lm) => lm.countryId !== 'kr' && lm.countryId !== 'jp');
    items.push({
      label: `🇰🇷 대한민국 3D 도시 (${krCities.length})`,
      run: () => ({
        title: '🇰🇷 대한민국 도시 선택',
        items: krCities.map((lm) => ({ label: `${lm.emoji} ${lm.city} — ${lm.name}`, run: () => tvEnterCity(lm) }))
      })
    });
    items.push({
      label: `🗾 일본 주요 도시 3D (${jpCities.length})`,
      run: () => ({
        title: '🗾 일본 주요 도시 선택',
        items: jpCities.map((lm) => ({ label: `${lm.emoji} ${lm.city} — ${lm.name}`, run: () => tvEnterCity(lm) }))
      })
    });
    items.push({
      label: `🌍 세계 도시 3D (${worldCities.length})`,
      run: () => ({
        title: '🌍 세계 주요 도시 선택',
        items: worldCities.map((lm) => ({ label: `${lm.emoji} ${lm.city} — ${lm.name}`, run: () => tvEnterCity(lm) }))
      })
    });
    items.push({ label: '🌍 지구본으로 나가기', run: () => goBackOneStep() });
  } else if (inOcean) {
    if (showing) items.push({ label: '⏹️ 바다 여행 끝내기', run: () => clickById('btn-ocean-tv') });
    else items.push({ label: '📺 바다 여행 모드', sub: '친구를 모두 만나면 다음 바다로 넘어가요', run: () => tvEnterOcean(oceanController.getShareState().id, true) });
    items.push({ label: '🌊 바다·강 골라서 구경', sub: '고른 곳에서 자동으로 헤엄쳐요', run: tvSeaMenu });
    items.push({ label: '📖 도감·오늘의 미션', sub: '만난 친구와 오늘의 미션, 도장판을 봐요', run: () => clickById('btn-ocean-dex') });
    if (!showing) items.push({ label: isOn('btn-ocean-auto') ? '⏸️ 자동 헤엄 멈추기' : '🏊 여기서 자동 헤엄', run: () => clickById('btn-ocean-auto') });
    if (!showing) items.push({ label: '🍞 먹이 주기', sub: '근처 물고기가 몰려와 냠냠 먹어요', run: () => (clickById('btn-ocean-feed'), 'stay') });
    const wx = document.getElementById('btn-ocean-weather');
    items.push({ label: `${wx?.textContent || '☀️'} 날씨 바꾸기`, sub: wx?.title || '', run: () => (clickById('btn-ocean-weather'), 'stay') });
    const sound = document.getElementById('btn-ocean-sound')?.getAttribute('aria-pressed') === 'true';
    items.push({ label: sound ? '🔇 소리 끄기' : '🔊 소리 켜기', run: () => (clickById('btn-ocean-sound'), 'stay') });
    items.push({ label: '🌍 물 밖으로 나가기', run: () => goBackOneStep() });
  } else {
    if (spaceTour.isActive()) items.push({ label: '⏹️ 우주 여행 끝내기', run: () => spaceTour.stop() });
    else if (!state.citySection) items.push({ label: '🌌 우주 여행 모드', sub: '행성들과 일식·혜성 같은 우주 이벤트를 저절로 보여줘요', run: () => spaceTour.start() });
    if (landmarkTour.isActive()) items.push({ label: '⏹️ 도시 여행 끝내기', run: () => landmarkTour.stop(false) });
    else items.push({
      label: '🏙️ 도시 여행 모드',
      sub: '전통 유산·한국 도시·세계 도시를 자동으로 구경해요',
      run: () => ({
        title: '📺 도시 여행 테마 고르기',
        items: LANDMARK_TOUR_COLLECTIONS.map((col) => ({
          label: `${col.label} — ${col.fullLabel}`,
          run: () => landmarkTour.start(col.id)
        }))
      })
    });
    if (showing) items.push({ label: '⏹️ 바다 여행 끝내기', run: () => clickById('btn-ocean-tv') });
    else items.push({ label: '📺 바다 여행 모드', sub: '친구를 모두 만나면 다음 바다로 넘어가요', run: () => tvEnterOcean('random', true) });
    items.push({ label: '🌊 바다·강 골라서 구경', sub: '고른 곳에서 자동으로 헤엄쳐요', run: tvSeaMenu });
    const worldSights = TOURIST_LANDMARKS.filter((lm) => lm.id === 'seoul-tower' || lm.countryId !== 'kr');
    items.push({
      label: '🏙️ 세계·한국 3D 도시 구경',
      run: () => ({
        title: '🏙️ 3D 도시 바로가기',
        items: worldSights.map((lm) => ({ label: `${lm.emoji} ${lm.city} — ${lm.name}`, run: () => tvEnterCity(lm) }))
      })
    });
    if (!state.earthGlobeMode) items.push({ label: '🌍 지구본 보기', run: () => (closeMobileMenu(), enterEarthGlobeMode('earth'), scheduleUrlSync()) });
    else if (!state.citySection)
      items.push({
        label: '🌌 태양계 보기',
        run: () => {
          exitEarthGlobeMode();
          scheduleUrlSync();
        }
      });
  }
  items.push({ label: '🎛️ 화면 버튼 직접 고르기', sub: '방향키로 화면의 모든 버튼을 골라요 (뒤로 → 이 메뉴)', run: () => {
      remote.free = true;
    }
  });
  items.push({ label: '🏠 처음 화면으로', sub: '우주·바다·도시 고르는 화면', run: () => location.assign('/') });
  items.push({ label: '✕ 닫기', run: () => {} });
  items.push({ label: speedMeter ? '⏱️ 끊김 확인 끄기' : '⏱️ 끊김 확인 켜기', sub: '화면 왼쪽 위에 부드러움 숫자를 보여 줘요', run: () => toggleSpeedMeter() });
  return { title: '📺 TV 메뉴', items };
}
installRemote({
  mainMenu: tvMainMenu,
  // 직접 고르기 중 그 방향에 더 고를 버튼이 없으면 화면(태양계·지구본)을 그쪽으로 돌림
  onEdge(dir) {
    if (state.cityMode || !controls.enabled) return;
    const off = camera.position.clone().sub(controls.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    if (dir === 'ArrowLeft') sph.theta -= 0.3;
    else if (dir === 'ArrowRight') sph.theta += 0.3;
    else if (dir === 'ArrowUp') sph.phi = Math.max(0.15, sph.phi - 0.25);
    else sph.phi = Math.min(Math.PI - 0.15, sph.phi + 0.25);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
    controls.update();
  }
});

window.addEventListener('solar:open-country-drawer', () => {
  openMobileMenu();
  document.getElementById('event-countries-group')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

window.addEventListener('solar:close-drawer', closeMobileMenu);

document.querySelectorAll('.event-item-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    closeMobileMenu();
    if (state.earthSkyMode) exitEarthSkyView();
    if (state.earthGlobeMode) exitEarthGlobeMode();
    eventsController.startEvent(btn.dataset.event);
  });
});

document.getElementById('btn-earth-sky')?.addEventListener('click', () => {
  closeMobileMenu();
});

document.getElementById('btn-overview')?.addEventListener('click', () => {
  closeMobileMenu();
});

document.getElementById('btn-exit-event').addEventListener('click', () => {
  eventsController.exitEvent();
});

document.getElementById('btn-event-view-earth')?.addEventListener('click', () => {
  eventsController.setEarthViewpoint(true);
});
document.getElementById('btn-event-view-space')?.addEventListener('click', () => {
  eventsController.setEarthViewpoint(false);
});

// --- Share Current View via Compressed URL Query Parameters ---
function compressStateStr(input) {
  const bytes = new TextEncoder().encode(input);
  const dict = new Map();
  for (let i = 0; i < 256; i++) dict.set(String.fromCharCode(i), i);
  let phrase = '';
  let nextCode = 256;
  const codes = [];
  for (let i = 0; i < bytes.length; i++) {
    const ch = String.fromCharCode(bytes[i]);
    const combined = phrase + ch;
    if (dict.has(combined)) {
      phrase = combined;
    } else {
      codes.push(dict.get(phrase));
      if (nextCode < 4096) dict.set(combined, nextCode++);
      phrase = ch;
    }
  }
  if (phrase !== '') codes.push(dict.get(phrase));

  const out = [];
  for (let i = 0; i < codes.length; i += 2) {
    const c1 = codes[i];
    if (i + 1 < codes.length) {
      const c2 = codes[i + 1];
      out.push(c1 >> 4, ((c1 & 0x0f) << 4) | (c2 >> 8), c2 & 0xff);
    } else {
      out.push(c1 >> 4, (c1 & 0x0f) << 4);
    }
  }
  let bin = '';
  for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decompressStateStr(b64) {
  const std = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(std);
  const codes = [];
  for (let i = 0; i + 1 < bin.length; i += 3) {
    const b0 = bin.charCodeAt(i);
    const b1 = bin.charCodeAt(i + 1);
    codes.push((b0 << 4) | (b1 >> 4));
    if (i + 2 < bin.length) {
      const b2 = bin.charCodeAt(i + 2);
      codes.push(((b1 & 0x0f) << 8) | b2);
    }
  }
  if (codes.length === 0) return '';
  const dict = new Map();
  for (let i = 0; i < 256; i++) dict.set(i, String.fromCharCode(i));
  let nextCode = 256;
  let prev = dict.get(codes[0]);
  let res = prev;
  for (let i = 1; i < codes.length; i++) {
    const k = codes[i];
    const entry = dict.has(k) ? dict.get(k) : prev + prev.charAt(0);
    res += entry;
    if (nextCode < 4096) dict.set(nextCode++, prev + entry.charAt(0));
    prev = entry;
  }
  const outBytes = new Uint8Array(res.length);
  for (let i = 0; i < res.length; i++) outBytes[i] = res.charCodeAt(i);
  return new TextDecoder().decode(outBytes);
}

function buildShareUrl() {
  // 우주·명소 순회 중이면 주소도 순회 모드 그대로 (새로고침·공유해도 다시 순회)
  if (spaceTour.isActive()) return routeUrl('space', `tour=space${new URLSearchParams(location.search).get('lite') === '1' ? '&lite=1' : ''}`);
  if (landmarkTour.isActive()) return landmarkTour.buildShareUrl();
  const params = new URLSearchParams();
  if (new URLSearchParams(location.search).get('lite') === '1') params.set('lite', '1'); // 새로고침해도 가벼운 모드 그대로
  const splatOpt = new URLSearchParams(location.search).get('splat'); // 산호초 스플랫 억지로 켜기(1)·끄기(0): 비교·확인용
  if (splatOpt) params.set('splat', splatOpt);
  if (cityController.getLandmarkLodState?.()?.enabled === false) params.set('lod', '0');
  const moundOpt = new URLSearchParams(location.search).get('mounds');
  if (moundOpt) params.set('mounds', moundOpt);
  const curLang = detectTourLocale();
  if (curLang && curLang !== 'ko') params.set('lang', curLang);
  if (state.scaleMode !== 'kid') params.set('sc', state.scaleMode === 'real' ? 'r' : state.scaleMode);
  if (state.realTimeMode) {
    params.set('sp', 'rt');
  } else if (state.speedMultiplier !== 0.1) {
    params.set('sp', String(state.speedMultiplier));
  }
  if (!state.isPlaying) params.set('p', '0');
  if (!state.showOrbits) params.set('o', '0');
  if (!state.showLabels) params.set('lb', '0');
  if (!state.showConstellations) params.set('cn', '0');

  const r2 = (v) => {
    const n = Math.round(v * 100) / 100;
    return Object.is(n, -0) ? 0 : n;
  };

  if (state.oceanMode && oceanController.isActive()) {
    const d = oceanController.getShareState();
    params.set('m', 'o');
    params.set('id', d.id);
    params.set('v', d.pose.join('_'));
    if (d.weather && d.weather !== 'clear') params.set('wx', d.weather === 'sunset' ? 's' : 'r');
    if (d.show) params.set('tv', '1');
    if (d.met && d.met !== '0') params.set('mt', d.met);
    if (d.auto) params.set('as', '1');
    if (d.follow) params.set('fl', d.follow);
    if (d.hidden) params.set('ui', '0');
  } else if (state.cityMode && cityController.isActive() && state.activeTouristId) {
    params.set('m', 'c');
    params.set('id', state.activeTouristId);
    const tod = cityController.getTimeOfDay();
    if (tod === 'night') params.set('tm', 'n');
    const curWx = cityController.getWeatherOverride?.();
    if (curWx && curWx !== 'auto') params.set('wx', curWx);
    const spd = cityController.getDroneSpeedScale();
    if (spd > 1) params.set('ds', String(spd));
    const fs = cityController.getActiveSpotId?.();
    if (fs) params.set('fs', fs);
    if (cityController.isFirstPerson?.()) {
      const fpSt = cityController.getFirstPersonState?.();
      if (fpSt?.targetId) params.set('fp', fpSt.targetId);
    }
    if (globePanel?.classList.contains('collapsed')) params.set('gp', '1');
    if (state.globeShowLandmarks) params.set('gl', '1');
    params.set('v', [r2(camera.position.x), r2(camera.position.y), r2(camera.position.z)].join('_'));
    params.set('t', [r2(controls.target.x), r2(controls.target.y), r2(controls.target.z)].join('_'));
  } else if (state.earthGlobeMode) {
    params.set('m', 'i');
    if (state.citySection) params.set('cg', '1'); // 도시에서 나온 지구본: 새로고침해도 태양계로는 못 감
    if (state.inspectBodyId && state.inspectBodyId !== 'earth') params.set('b', state.inspectBodyId);
    if (state.inspectCountryId) params.set('c', state.inspectCountryId);
    if (state.inspectCityName && state.inspectCountryId) {
      const cities = GLOBE_COUNTRY_DETAILS[state.inspectCountryId]?.cities;
      const cIdx = cities ? cities.findIndex((item) => item.name === state.inspectCityName) : -1;
      if (cIdx >= 0) params.set('ci', String(cIdx));
    }
    if (state.inspectLandmarkIdx != null) params.set('l', String(state.inspectLandmarkIdx));
    if (state.globeShowLandmarks) params.set('gl', '1');
    if (!state.globeShowClouds) params.set('cl', '0');
    if (!state.globeShowWater) params.set('w', '0');
    if (!state.globeShowAxis) params.set('ax', '0');
    if (state.diveMenu) params.set('dm', selectedDiveId || '1'); // 바다 고르는 화면(고른 바다)
    if (state.globeAutoSpin) params.set('sn', '1');
    if (state.globeShowTyphoons) params.set('tp', state.activeTyphoonId || 'typhoon');
    if (state.globeShowCurrents) params.set('oc', state.oceanCurrentFilter || 'all');
    if (state.globeShowWeather) params.set('wx', '1');
    if (globeSphere && Math.abs(globeSphere.rotation.y) > 0.005) {
      params.set('gr', String(r2(globeSphere.rotation.y)));
    }
    params.set('v', [r2(camera.position.x), r2(camera.position.y), r2(camera.position.z)].join('_'));
    const tx = r2(controls.target.x);
    const ty = r2(controls.target.y);
    const tz = r2(controls.target.z);
    if (tx !== 0 || ty !== 0 || tz !== 0) {
      params.set('t', `${tx}_${ty}_${tz}`);
    }
  } else if (state.earthSkyMode) {
    params.set('m', 's');
    if (state.selectedConstellationId && state.selectedConstellationId !== 'big-dipper') {
      params.set('k', state.selectedConstellationId);
    }
    if (activeSkyCountryId && activeSkyCountryId !== 'kr') params.set('kc', activeSkyCountryId);
    const earthPos = getBodyWorldPos('earth');
    const lookOff = controls.target.clone().sub(earthPos);
    params.set('t', [r2(lookOff.x), r2(lookOff.y), r2(lookOff.z)].join('_'));
  } else if (eventsController.isActive()) {
    const ev = eventsController.getShareState();
    params.set('m', 'e');
    params.set('ev', ev.activeEvent);
    if (!ev.earthViewpoint) params.set('evv', '0');
    if (ev.activeEvent === 'day-night' && ev.countryId !== 'kr') params.set('evc', ev.countryId);
  } else if (state.selectedId) {
    params.set('sl', state.selectedId);
    const bodyPos = getBodyWorldPos(state.selectedId);
    const offset = camera.position.clone().sub(bodyPos);
    params.set('v', [r2(offset.x), r2(offset.y), r2(offset.z)].join('_'));
  } else {
    params.set('v', [r2(camera.position.x), r2(camera.position.y), r2(camera.position.z)].join('_'));
    const tx = r2(controls.target.x);
    const ty = r2(controls.target.y);
    const tz = r2(controls.target.z);
    if (tx !== 0 || ty !== 0 || tz !== 0) {
      params.set('t', `${tx}_${ty}_${tz}`);
    }
  }

  const rawQs = params.toString();
  const compressed = compressStateStr(rawQs);
  const finalQs = compressed.length + 2 < rawQs.length ? `z=${compressed}` : rawQs;
  return routeUrl(currentPageMode(), finalQs);
}

const btnShareView = document.getElementById('btn-share-view');
let isRestoringFromUrl = false;
let urlSyncTimer = null;

// 지금 화면 종류: 바닷속 / 도시(명소 여행 포함) / 우주 (클로드: 탭 제목·공유 미리보기용)
function currentPageMode() {
  if (state.oceanMode) return 'ocean';
  if (state.cityMode || landmarkTour.isActive() || (state.citySection && state.earthGlobeMode)) return 'city';
  return 'space';
}
function syncPageMeta() {
  const mode = currentPageMode();
  const place = mode === 'ocean' ? DIVE_SITES.find((s) => s.id === oceanController.getShareState?.()?.id)?.name || '' : '';
  setPageMode(mode, place);
}
// 화면 전환(우주↔도시↔바다)이 주소 갱신 없이 일어날 때도 탭 제목이 따라가게 (같은 값이면 아무것도 안 함)
setInterval(syncPageMeta, 1500);

function syncShareUrlNow() {
  syncPageMeta();
  if (isRestoringFromUrl) return;
  const url = buildShareUrl();
  window.history.replaceState(null, '', url);
}

function scheduleUrlSync() {
  if (isRestoringFromUrl) return;
  clearTimeout(urlSyncTimer);
  urlSyncTimer = setTimeout(syncShareUrlNow, 220);
}

controls.addEventListener('change', scheduleUrlSync);
controls.addEventListener('end', syncShareUrlNow);
window.addEventListener('solar:state-change', scheduleUrlSync);
window.addEventListener('solar:state-flush', syncShareUrlNow);
window.addEventListener('beforeunload', syncShareUrlNow);

document.addEventListener('click', (e) => {
  if (e.target.closest('button')) {
    scheduleUrlSync();
  }
});

btnShareView?.addEventListener('click', async () => {
  const url = buildShareUrl();
  window.history.replaceState(null, '', url);
  try {
    await navigator.clipboard.writeText(url);
    const prev = btnShareView.textContent;
    btnShareView.textContent = '✅ 복사됨!';
    setTimeout(() => {
      btnShareView.textContent = prev;
    }, 1800);
  } catch {
    window.prompt('아래 링크를 복사해서 공유하세요:', url);
  }
});

let pendingCityFp = null;

const bootLoaderEl = document.getElementById('boot-loader');
const bootLoaderBarEl = document.getElementById('boot-loader-bar');
const bootLoaderMsgEl = document.getElementById('boot-loader-msg');
const bootLoaderPctEl = document.getElementById('boot-loader-pct');
const bootStartMs = performance.now();
let bootDone = !bootLoaderEl;
let bootRenderedFrames = 0;
let bootReadyFrames = 0;
function setBootProgress(pct, msgKey = null) {
  if (bootDone || !bootLoaderEl) return;
  const clamped = Math.max(10, Math.min(100, Math.round(pct)));
  if (bootLoaderBarEl) bootLoaderBarEl.style.width = `${clamped}%`;
  if (bootLoaderPctEl) bootLoaderPctEl.textContent = `${clamped}%`;
  if (msgKey && bootLoaderMsgEl) {
    const loc = detectTourLocale();
    const map = {
      engine: { ko: '3D 렌더링 엔진 초기화 중...', en: 'Initializing 3D renderer...', ja: '3D描画エンジン初期化中...' },
      city: { ko: '3D 도시 모델 불러오는 중...', en: 'Loading 3D city model...', ja: '3D都市モデル読み込み中...' },
      cityFp: { ko: '1인칭 시점 준비 중...', en: 'Preparing 1st-person view...', ja: '一人称視点を準備中...' },
      globe: { ko: '지구본 텍스처 불러오는 중...', en: 'Loading Earth textures...', ja: '地球テクスチャ読み込み中...' },
      ocean: { ko: '바닷속 장면 구성 중...', en: 'Building underwater scene...', ja: '海中シーンを構築中...' },
      space: { ko: '우주 공간 렌더링 중...', en: 'Rendering 3D cosmos...', ja: '宇宙空間を描画中...' },
      ready: { ko: '준비 완료!', en: 'Ready!', ja: '準備完了!' }
    };
    const text = map[msgKey]?.[loc] || map[msgKey]?.ko;
    if (text) bootLoaderMsgEl.textContent = text;
  }
}
function finishBootLoader() {
  if (bootDone || !bootLoaderEl) return;
  bootDone = true;
  setBootProgress(100, 'ready');
  bootLoaderEl.classList.add('done');
  setTimeout(() => {
    bootLoaderEl.remove();
  }, 460);
}
setBootProgress(32, 'engine');

function applyShareParamsFromUrl() {
  const rawParams = new URLSearchParams(window.location.search);
  let params = rawParams;
  const zRaw = rawParams.get('z');
  if (zRaw) {
    try {
      const dec = decompressStateStr(zRaw);
      if (dec) params = new URLSearchParams(dec);
    } catch {
      // Fallback to rawParams
    }
  }
  if ([...params.keys()].length === 0) return;
  isRestoringFromUrl = true;

  const scaleRaw = params.get('sc') || params.get('scale');
  const scale = scaleRaw === 'r' ? 'real' : scaleRaw === 'k' ? 'kid' : scaleRaw;
  if (scale === 'real' || scale === 'kid') {
    applyScaleMode(scale);
  }

  if ((params.get('o') ?? params.get('orbits')) === '0') btnOrbits.click();
  if ((params.get('lb') ?? params.get('labels')) === '0') btnLabels.click();
  if ((params.get('cn') ?? params.get('constellations')) === '0') btnConstellations.click();

  const speedRaw = params.get('sp') || params.get('speed');
  const speed = speedRaw === 'rt' ? 'realtime' : speedRaw;
  if (speed) {
    const speedBtn = document.querySelector(`.speed-btn[data-speed="${speed}"]`);
    if (speedBtn) {
      speedBtn.click();
    } else if (!Number.isNaN(Number(speed))) {
      state.realTimeMode = false;
      state.speedMultiplier = Number(speed);
    }
  }

  const modeRaw = params.get('m') || params.get('mode');
  const mode =
    modeRaw === 'i' ? 'inspect' : modeRaw === 's' ? 'sky' : modeRaw === 'e' ? 'event' : modeRaw === 'c' ? 'city' : modeRaw === 'o' ? 'ocean' : modeRaw;
  const selId = params.get('sl') || params.get('sel');
  if (mode === 'inspect' && params.get('cg') === '1') enterCitySection();

  if (mode === 'ocean') {
    enterEarthGlobeMode('earth');
    // 📺 순회 모드 주소(tv=1)로 들어오면 주소에 적힌 바다·자리와 상관없이 첫 바다는 늘 무작위
    const tvStart = params.get('tv') === '1';
    enterOceanDive(tvStart ? 'random' : params.get('id'));
    const pose = (params.get('v') || '').split('_').map(Number);
    if (state.oceanMode && !tvStart && pose.length === 5 && pose.every(Number.isFinite)) {
      oceanController.restorePose(pose);
    }
    if (state.oceanMode) {
      const wx = params.get('wx');
      oceanController.applyOptions({ weather: wx === 's' ? 'sunset' : wx === 'r' ? 'rain' : null, show: params.get('tv') === '1',
        met: tvStart ? '' : params.get('mt'),
        auto: params.get('as') === '1',
        follow: params.get('fl'),
        hidden: params.get('ui') === '0'
      });
    }
  } else if (mode === 'city') {
    const lmId = params.get('id');
    const lm = TOURIST_LANDMARKS.find((item) => item.id === lmId);
    enterEarthGlobeMode('earth');
    if (params.get('gl') === '1') {
      state.globeShowLandmarks = true;
      btnGlobeLandmarks?.classList.add('active');
    }
    if (lm) {
      enterCityDiorama(lm);
      const tod = params.get('tm') === 'n' ? 'night' : 'day';
      if (tod !== 'day') {
        cityController.setTimeOfDay(tod);
      }
      const wxParam = params.get('wx');
      if (wxParam && wxParam !== 'auto') {
        cityController.setWeatherOverride?.(wxParam);
      }
      const ds = Number(params.get('ds'));
      if (ds === 3 || ds === 8) {
        cityController.setDroneSpeedScale(ds);
      }
      const fs = params.get('fs');
      if (fs) {
        const hasExplicitCam = !!(params.get('v') || params.get('cam'));
        const matchedSpot = !hasExplicitCam ? (cityController.getFastSpots?.() || []).find((s) => s.id === fs) : null;
        if (matchedSpot) cityController.teleportToSpot?.(matchedSpot);
        else cityController.setActiveSpotId?.(fs);
      }
      renderCityTimeButtons(lm);
      const fpParam = params.get('fp');
      if (fpParam) {
        pendingCityFp = { cityId: lm.id, targetId: fpParam, until: performance.now() + 9000 };
        if (cityController.isLoaded?.()) {
          const targets = cityController.getFirstPersonTargets?.() || [];
          if (fpParam === 'walk' || targets.some((t) => t.id === fpParam || t.mode === fpParam)) {
            stopOrbit();
            cityController.setFirstPersonMode?.(fpParam);
            pendingCityFp = null;
          }
        }
      }
      if (params.get('gp') === '1') {
        setGlobePanelCollapsed(true);
      }
    }
  } else if (mode === 'inspect') {
    const body = params.get('b') || params.get('body') || 'earth';
    if ((params.get('cl') ?? params.get('clouds')) === '0') {
      state.globeShowClouds = false;
      btnGlobeClouds?.classList.remove('active');
    }
    if (params.get('w') === '0') {
      state.globeShowWater = false;
      btnGlobeWater?.classList.remove('active');
    }
    if ((params.get('ax') ?? params.get('axis')) === '0') {
      state.globeShowAxis = false;
      btnGlobeAxis?.classList.remove('active');
    }
    if ((params.get('sn') ?? params.get('spin')) === '1') {
      state.globeAutoSpin = true;
      btnGlobeSpin?.classList.add('active');
    }
    const tp = params.get('tp');
    if (tp && TROPICAL_CYCLONES.some((item) => item.id === tp)) {
      state.globeShowTyphoons = true;
      state.activeTyphoonId = tp;
      btnGlobeTyphoon?.classList.add('active');
    }
    const oc = params.get('oc');
    if (oc && ['all', 'warm', 'cold'].includes(oc) && !state.globeShowTyphoons) {
      state.globeShowCurrents = true;
      state.oceanCurrentFilter = oc;
      btnGlobeCurrents?.classList.add('active');
    }
    if (params.get('wx') === '1' && !state.globeShowTyphoons && !state.globeShowCurrents) {
      state.globeShowWeather = true;
      btnGlobeWeather?.classList.add('active');
    }
    if (params.get('gl') === '1') {
      state.globeShowLandmarks = true;
      btnGlobeLandmarks?.classList.add('active');
    }
    enterEarthGlobeMode(body);
    if (state.globeShowLandmarks && body === 'earth') {
      applyGlobeLandmarksState(false);
    } else if (state.globeShowTyphoons && body === 'earth') {
      applyTyphoonState(false);
    } else if (state.globeShowCurrents && body === 'earth') {
      applyOceanCurrentState(false);
    } else if (state.globeShowWeather && body === 'earth') {
      applyWeatherState(false);
    }
    const grot = params.get('gr') ?? params.get('grot');
    if (grot != null && !Number.isNaN(Number(grot)) && globeSphere) {
      globeSphere.rotation.y = Number(grot);
      standaloneGlobeRoot?.updateMatrixWorld(true);
    }

    const dm = params.get('dm');
    if (dm && body === 'earth') {
      openDiveMenu();
      if (dm !== '1') selectDiveSite(dm);
    }

    const countryId = params.get('c') || params.get('country');
    if (body === 'earth' && countryId && globePinsGroup) {
      const dot = globePinsGroup.children.find((ch) => ch.userData?.countryId === countryId);
      dot?.userData?.pinBtn?.click();
      const cityIdxParam = params.get('ci');
      const cityName = params.get('city');
      if (globeCitiesEl) {
        if (cityIdxParam != null) {
          const cBtns = globeCitiesEl.querySelectorAll('.globe-city-btn');
          cBtns[Number(cityIdxParam)]?.click();
        } else if (cityName) {
          const cBtn = [...globeCitiesEl.querySelectorAll('.globe-city-btn')].find(
            (b) => b.dataset.city === cityName
          );
          cBtn?.click();
        }
      }
    }

    const lmParam = params.get('l') ?? params.get('lm');
    if (body !== 'earth' && lmParam != null && landmarkPinsGroup) {
      const lmIdx = Number(lmParam);
      const dot = landmarkPinsGroup.children.find((ch) => ch.userData?.lmIdx === lmIdx);
      dot?.userData?.pinBtn?.click();
    }
  } else if (mode === 'sky') {
    const cId = params.get('k') || params.get('const') || 'big-dipper';
    enterEarthSkyView(cId);
    const skyCountry = params.get('kc') || params.get('skyCountry');
    if (skyCountry) selectSkyCountry(skyCountry);
  } else if (mode === 'event') {
    const ev = params.get('ev');
    if (ev) {
      eventsController.startEvent(ev);
      const evCountry = params.get('evc') || params.get('evCountry');
      if (ev === 'day-night' && evCountry) {
        eventsController.selectCountryById(evCountry);
      }
      if ((params.get('evv') ?? params.get('evView')) === '0') {
        eventsController.setEarthViewpoint(false);
      }
    }
  } else if (selId && bodyEntries.has(selId)) {
    selectBody(selId);
  }

  if ((params.get('p') ?? params.get('play')) === '0') {
    state.isPlaying = false;
    btnPlayPause.textContent = '▶️ 재생';
  }

  const parseVec3 = (raw) => {
    if (!raw) return null;
    const arr = raw.split(/[_,]/).map(Number);
    return arr.length === 3 && arr.every(Number.isFinite) ? arr : null;
  };

  const vArr = parseVec3(params.get('v'));
  const tArr = parseVec3(params.get('t'));
  const camArr = parseVec3(params.get('cam'));
  const tgtArr = parseVec3(params.get('tgt'));

  if (vArr) {
    if (!mode && selId && bodyEntries.has(selId)) {
      const bodyPos = getBodyWorldPos(selId);
      controls.target.copy(bodyPos);
      camera.position.set(bodyPos.x + vArr[0], bodyPos.y + vArr[1], bodyPos.z + vArr[2]);
      prevTargetPos.copy(bodyPos);
      hasPrevTarget = true;
      controls.update();
    } else if (mode === 'city') {
      if (params.get('dr') !== '1') {
        const prevDamp = controls.enableDamping;
        controls.enableDamping = false;
        camera.position.set(vArr[0], vArr[1], vArr[2]);
        if (tArr) controls.target.set(tArr[0], tArr[1], tArr[2]);
        controls.update();
        controls.enableDamping = prevDamp;
        cityController.syncCameraVisuals?.();
      }
    } else if (mode !== 'event' && mode !== 'sky') {
      camera.position.set(vArr[0], vArr[1], vArr[2]);
      if (tArr) controls.target.set(tArr[0], tArr[1], tArr[2]);
      else controls.target.set(0, 0, 0);
      controls.update();
    }
  } else if (mode === 'sky' && tArr) {
    const earthPos = getBodyWorldPos('earth');
    camera.position.copy(earthPos);
    controls.target.set(earthPos.x + tArr[0], earthPos.y + tArr[1], earthPos.z + tArr[2]);
    prevTargetPos.copy(earthPos);
    hasPrevTarget = true;
    controls.update();
  } else if (camArr && tgtArr) {
    if (!mode && selId && bodyEntries.has(selId)) {
      const bodyPos = getBodyWorldPos(selId);
      const offset = new THREE.Vector3(camArr[0] - tgtArr[0], camArr[1] - tgtArr[1], camArr[2] - tgtArr[2]);
      controls.target.copy(bodyPos);
      camera.position.copy(bodyPos).add(offset);
      prevTargetPos.copy(bodyPos);
      hasPrevTarget = true;
    } else if (mode === 'sky') {
      const earthPos = getBodyWorldPos('earth');
      const lookOffset = new THREE.Vector3(tgtArr[0] - camArr[0], tgtArr[1] - camArr[1], tgtArr[2] - camArr[2]);
      camera.position.copy(earthPos);
      controls.target.copy(earthPos).add(lookOffset);
      prevTargetPos.copy(earthPos);
      hasPrevTarget = true;
    } else if (mode !== 'event') {
      camera.position.set(camArr[0], camArr[1], camArr[2]);
      controls.target.set(tgtArr[0], tgtArr[1], tgtArr[2]);
    }
    controls.update();
  }
  isRestoringFromUrl = false;
}

applyShareParamsFromUrl();
const _initTour = new URLSearchParams(location.search).get('tour');
if (_initTour === 'space') {
  spaceTour.start();
} else if (_initTour === 'cities' || _initTour === 'landmark' /* 예전 주소 */) {
  const _tp = new URLSearchParams(location.search);
  landmarkTour.start(_tp.get('group') || 'all', _tp.get('id') || null);
  const _wxTour = _tp.get('wx');
  if (_wxTour && _wxTour !== 'auto') cityController.setWeatherOverride?.(_wxTour);
}

scheduleUrlSync(); // 열자마자 주소창을 /app.html 대신 /space·/sea·/cities 로
setBootProgress(48, state.cityMode ? 'city' : state.oceanMode ? 'ocean' : state.earthGlobeMode ? 'globe' : 'space');

const clock = new THREE.Clock();
const currentTargetPos = new THREE.Vector3();
const deltaMove = new THREE.Vector3();
const realTimeEarthPos = new THREE.Vector3();
const REAL_EARTH_ORBIT_RAD_PER_SEC = (Math.PI * 2) / (365.25 * 86400);
const REAL_MOON_ORBIT_RAD_PER_SEC = (Math.PI * 2) / (27.32 * 86400);
const REAL_EARTH_ROT_RAD_PER_SEC = (Math.PI * 2) / 86400;

const tempCamDirVec = new THREE.Vector3();
const tempPinWorldVec = new THREE.Vector3();

function updateGlobePinVisibility() {
  tempCamDirVec.copy(camera.position).normalize();
  const activeGroup = state.inspectBodyId === 'earth' ? globePinsGroup : landmarkPinsGroup;
  if (activeGroup && activeGroup.visible) {
    for (const child of activeGroup.children) {
      if (child.userData.labelObj) {
        child.getWorldPosition(tempPinWorldVec);
        child.userData.labelObj.visible = tempPinWorldVec.normalize().dot(tempCamDirVec) > 0.12;
      }
    }
  }
  if (oceanPinsGroup && oceanPinsGroup.visible) {
    for (const child of oceanPinsGroup.children) {
      if (child.userData.labelObj) {
        child.getWorldPosition(tempPinWorldVec);
        child.userData.labelObj.visible = tempPinWorldVec.normalize().dot(tempCamDirVec) > 0.12;
      }
    }
  }
  if (divePinsGroup && divePinsGroup.visible) {
    const pulse = 1 + Math.sin(performance.now() / 260) * 0.25;
    for (const [id, entry] of divePinEntries) {
      entry.dot.getWorldPosition(tempPinWorldVec);
      entry.labelObj.visible = tempPinWorldVec.normalize().dot(tempCamDirVec) > 0.12;
      entry.dot.scale.setScalar(id === selectedDiveId ? 1.6 * pulse : 1);
    }
  }
  if (typhoonGroup && typhoonGroup.visible) {
    for (const entry of typhoonEntries.values()) {
      entry.vortexHolder.getWorldPosition(tempPinWorldVec);
      entry.labelObj.visible = tempPinWorldVec.normalize().dot(tempCamDirVec) > 0.12;
    }
  }
  if (currentGroup && currentGroup.visible) {
    for (const entry of currentEntries.values()) {
      const typeOk = state.oceanCurrentFilter === 'all' || entry.data.type === state.oceanCurrentFilter;
      if (!typeOk) {
        entry.labelObj.visible = false;
        continue;
      }
      entry.labelObj.getWorldPosition(tempPinWorldVec);
      entry.labelObj.visible = tempPinWorldVec.normalize().dot(tempCamDirVec) > 0.12;
    }
  }
  if (weatherPinsGroup && weatherPinsGroup.visible) {
    for (const entry of weatherPinEntries.values()) {
      entry.dot.getWorldPosition(tempPinWorldVec);
      entry.labelObj.visible = tempPinWorldVec.normalize().dot(tempCamDirVec) > 0.12;
    }
  }
  if (globeLandmarksGroup && globeLandmarksGroup.visible) {
    for (const entry of globeLandmarkEntries.values()) {
      entry.holder.getWorldPosition(tempPinWorldVec);
      entry.labelObj.visible = tempPinWorldVec.normalize().dot(tempCamDirVec) > 0.12;
    }
  }
}

// ⏱️ 끊김 확인: 리모컨 메뉴나 주소의 fps=1 로 켬. 어느 쪽이 벅찬지(계산/화면) TV 에서 바로 볼 수 있게
let speedMeter = null;
function toggleSpeedMeter() {
  if (speedMeter) {
    speedMeter.el.remove();
    speedMeter = null;
    return;
  }
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:2vw;top:3vh;z-index:9999;padding:8px 14px;border-radius:12px;background:rgba(0,0,0,.72);color:#fff;font:600 20px/1.5 sans-serif;white-space:pre;pointer-events:none';
  document.documentElement.appendChild(el); // 우주 여행은 body 안의 것을 모두 숨겨서 바깥에 둠
  speedMeter = { el, gaps: [], works: [], at: 0, last: 0 };
}
function tickSpeedMeter(t, work) {
  const m = speedMeter;
  if (m.last) m.gaps.push(t - m.last);
  m.last = t;
  m.works.push(work);
  if (t - m.at < 1000 || m.gaps.length < 2) return;
  m.at = t;
  const mid = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  m.el.textContent = `초당 ${(1000 / (m.gaps.reduce((a, b) => a + b, 0) / m.gaps.length)).toFixed(0)}장${TV_BROWSER ? ` (목표 ${perf.cap})` : ''} · 가장 길게 멈춤 ${Math.max(...m.gaps).toFixed(0)}ms\n계산 ${mid(m.works).toFixed(0)}ms · 그리기 ${renderer.info.render.calls}번 · ${renderer.domElement.width}x${renderer.domElement.height}\n${TV_BROWSER ? '가벼운 모드 켜짐' : '일반 모드'}`;
  m.gaps = [];
  m.works = [];
}
if (/[?&]fps=1/.test(location.search)) toggleSpeedMeter();

let tvLastT = 0;
function animate(t) {
  requestAnimationFrame(animate);
  const t0 = performance.now();
  if (!perf.beginFrame(TV_BROWSER ? t : undefined, !state.cityMode && !state.oceanMode)) return; // 이번 프레임은 건너뜀
  let dt = Math.min(clock.getDelta(), 0.05);
  if (TV_BROWSER) {
    // 계산이 시작된 때가 아니라 화면이 바뀌는 박자로 움직여야 고르게 보임
    dt = t && tvLastT ? Math.min(Math.max(0, t - tvLastT) / 1000, 0.1) : dt;
    tvLastT = t || 0;
  }
  if (TV_BROWSER) perf.setFloor(state.oceanMode ? 2 : 0);
  drawFrame(dt);
  if (TV_BROWSER) perf.endFrame(performance.now() - t0);
  if (speedMeter && t) tickSpeedMeter(t, performance.now() - t0);
}
function drawFrame(dt) {
  planetLook.update(dt);
  if (skyLook?.group) skyLook.group.visible = !state.cityMode;
  if (!state.cityMode) skyLook.update(dt, camera);
  const now = state.realTimeMode ? new Date() : null;
  const utcHours = now
    ? now.getUTCHours() +
      now.getUTCMinutes() / 60 +
      now.getUTCSeconds() / 3600 +
      now.getUTCMilliseconds() / 3600000
    : 0;

  for (const entry of bodyEntries.values()) {
    const { data, orbitGroup, mesh, cloudsMesh } = entry;
    const dist = state.scaleMode === 'real' ? data.realDistance : data.kidDistance;

    const e = data.eccentricity || 0;

    if (state.isPlaying) {
      if (state.realTimeMode) {
        if (data.orbitSpeed !== 0) {
          const keplerFactor = 1 / Math.max(0.4, 1 - e * Math.cos(entry.angle));
          const realOrbitRate = data.parentId
            ? (data.orbitSpeed / 4.5) * REAL_MOON_ORBIT_RAD_PER_SEC
            : (data.orbitSpeed / 0.95) * REAL_EARTH_ORBIT_RAD_PER_SEC;
          entry.angle += realOrbitRate * dt * keplerFactor;
        }
        if (data.id === 'earth') {
          getBodyWorldPos('earth', realTimeEarthPos);
          const sunAngle = Math.atan2(realTimeEarthPos.z, -realTimeEarthPos.x);
          mesh.rotation.y = sunAngle + ((utcHours - 12) / 24) * Math.PI * 2;
          if (cloudsMesh) {
            cloudsMesh.rotation.y = mesh.rotation.y * 1.02;
          }
        } else {
          const realRotRate = (data.rotationSpeed / 0.9) * REAL_EARTH_ROT_RAD_PER_SEC;
          mesh.rotation.y += realRotRate * dt;
          if (cloudsMesh) {
            cloudsMesh.rotation.y += realRotRate * 1.15 * dt;
          }
        }
      } else {
        if (data.orbitSpeed !== 0) {
          // 케플러 제2법칙: 태양에 가까울수록(근일점) 빠르게 공전
          const keplerFactor = 1 / Math.max(0.4, 1 - e * Math.cos(entry.angle));
          entry.angle += data.orbitSpeed * dt * 0.25 * state.speedMultiplier * keplerFactor;
        }
        mesh.rotation.y += data.rotationSpeed * dt * 0.8 * state.speedMultiplier;
        if (cloudsMesh) {
          cloudsMesh.rotation.y += data.rotationSpeed * dt * 1.05 * state.speedMultiplier;
        }
      }
    }

    if (dist > 0) {
      const bScale = Math.sqrt(1 - e * e);
      orbitGroup.position.set(
        (Math.cos(entry.angle) - e) * dist,
        0,
        Math.sin(entry.angle) * dist * bScale
      );
    }
  }

  updateAsteroids(dt);
  eventsController.update(dt);
  spaceTour.update(dt);
  landmarkTour.update(dt);

  if (state.oceanMode) {
    syncPrevButtons();
    oceanController.update(dt);
  } else if (state.cityMode) {
    syncPrevButtons();
    cityController.update(dt);
    cityDayNightCycle.update(dt); // 클로드: 1분마다 낮↔밤 저절로
    cityController.syncCityWeather?.(dt);
    if (cityLodBtnEl) {
      const nowMs = performance.now();
      if (nowMs - lastCityLodUiAt >= 80) {
        lastCityLodUiAt = nowMs;
        syncCityLodButtonEl(cityLodBtnEl, detectTourLocale());
      }
    }
  } else if (state.earthGlobeMode) {
    syncPrevButtons();
    if (state.globeAutoSpin && globeSphere) {
      globeSphere.rotation.y += dt * 0.18;
    }
    if (globeClouds && state.inspectBodyId === 'earth' && state.globeShowClouds) {
      globeClouds.rotation.y += dt * (state.globeAutoSpin ? 0.22 : 0.015);
    }
    if (typhoonGroup && typhoonGroup.visible) {
      if (!typhoonPaused) {
        typhoonPhase = (typhoonPhase + dt * 0.115) % 1;
      }
      const life = getTyphoonLifecycle(typhoonPhase);
      if (life.stageIdx !== lastTyphoonStageIdx) {
        lastTyphoonStageIdx = life.stageIdx;
        renderTyphoonStageButtons(life.stageIdx);
      }
      const pulse = 1 + Math.sin(typhoonPhase * Math.PI * 12) * 0.22;
      for (const [id, entry] of typhoonEntries) {
        const isSelected = id === state.activeTyphoonId;
        const pos = entry.curve.getPointAt(typhoonPhase);
        entry.vortexHolder.position.copy(pos);
        entry.vortexHolder.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          pos.clone().normalize()
        );
        entry.vortexMesh.scale.setScalar(life.scale * (isSelected ? 1.0 : 0.62));
        entry.vortexMat.opacity = life.opacity * (isSelected ? 1.0 : 0.42);
        if (!typhoonPaused) {
          entry.vortexMesh.rotation.z += dt * life.spinSpeed * entry.data.spinDir;
        }
        if (isSelected) {
          entry.genesisRing.scale.setScalar(life.stageIdx === 0 ? pulse * 1.35 : 1.0);
          entry.arrowGroup.scale.setScalar(life.stageIdx === 0 ? 1.25 : 0.85);
        }
      }
    }
    if (currentGroup && currentGroup.visible) {
      currentPhase = (currentPhase + dt * 0.22) % 1;
      const upAxis = new THREE.Vector3(0, 1, 0);
      for (const entry of currentEntries.values()) {
        if (!entry.line.visible) continue;
        for (const a of entry.arrows) {
          const t = (currentPhase + a.offset) % 1;
          const pos = entry.curve.getPointAt(t);
          const tan = entry.curve.getTangentAt(t).normalize();
          a.mesh.position.copy(pos);
          a.mesh.quaternion.setFromUnitVectors(upAxis, tan);
        }
      }
    }
    if (weatherPinsGroup && weatherPinsGroup.visible) {
      weatherFxTime += dt;
      for (const entry of weatherPinEntries.values()) {
        const fx = entry.fxState;
        if (!fx || !fx.sprite) continue;
        fx.sprite.position.y = 0.22 + Math.sin(weatherFxTime * 2.2 + fx.seed) * 0.018;
        if (fx.kind === 'sun' || fx.kind === 'moon') {
          const s = 0.38 * (1 + Math.sin(weatherFxTime * 2.6 + fx.seed) * 0.07);
          fx.sprite.scale.set(s, s, 1);
        }
      }
    }
    updateSatelliteTiles();
    updateGlobePinVisibility();
  }

  // Follow selected planet or Earth (in Earth Sky View) smoothly as it orbits
  const followId = state.earthSkyMode ? 'earth' : state.earthGlobeMode ? null : state.selectedId;
  if (followId) {
    getBodyWorldPos(followId, currentTargetPos);
    if (hasPrevTarget) {
      deltaMove.subVectors(currentTargetPos, prevTargetPos);
      camera.position.add(deltaMove);
      controls.target.add(deltaMove);
    }
    prevTargetPos.copy(currentTargetPos);
    hasPrevTarget = true;
  }

  // 다이버·1인칭·순회 재생 시점은 카메라를 직접 움직이므로 OrbitControls 가 덮어쓰지 않게 함
  if (!state.oceanMode && !cityController.isFirstPerson?.() && !(landmarkTour.isActive() && !landmarkTour.isPaused())) controls.update();
  const flat = state.cityMode || state.oceanMode;
  tvFlatView = flat ? tvFlatView + 1 : 0;
  if (tvDetail) {
    if (flat) tvDetail.update(scene, renderer.domElement.height, state.oceanMode ? (isStrained() ? 0.34 : 0.55) : 1);
    if (tvFlatView % 60 === 1 || !flat) tvLazyMatrices();
  }
  if (state.cityMode) {
    cityController.renderPrePass?.(renderer);
  }
  if (state.cityMode && !TV_BROWSER && perf.bloom()) {
    ensureCityComposer().render();
  } else {
    renderer.render(scene, camera);
  }
  // 우주 순회 중엔 이름표가 숨겨져 있어 위치 계산도 안 함. TV 는 이름표가 없는 도시·바다에서도 (들어온 직후 한 번 숨긴 뒤로) 건너뜀
  if (!spaceTour.isActive() && !(TV_BROWSER && tvFlatView > 3)) labelRenderer.render(scene, camera);

  if (!bootDone) {
    bootRenderedFrames++;
    const elapsed = performance.now() - bootStartMs;
    const hardLimit = state.cityMode ? 12000 : 6000;
    let sceneReady = false;
    if (state.cityMode) {
      const glbOk = !!cityController.isLoaded?.();
      const fpOk = !pendingCityFp || elapsed > 5000;
      if (glbOk && !fpOk) setBootProgress(92, 'cityFp');
      else if (!glbOk) setBootProgress(48 + (cityController.getLoadProgress?.() || 0) * 42, 'city');
      else setBootProgress(96);
      sceneReady = glbOk && fpOk;
    } else if (state.oceanMode) {
      setBootProgress(Math.min(94, 52 + bootRenderedFrames * 14), 'ocean');
      sceneReady = bootRenderedFrames >= 3 && elapsed >= 220;
    } else if (state.earthGlobeMode && state.inspectBodyId === 'earth') {
      const earthReady = !!earthColorMap?.isEarthReady?.() || !!earthColorMap?.image || elapsed > 2200;
      setBootProgress(earthReady ? 92 : 68, 'globe');
      sceneReady = earthReady && bootRenderedFrames >= 2;
    } else {
      setBootProgress(Math.min(94, 52 + bootRenderedFrames * 14));
      sceneReady = bootRenderedFrames >= 3 && elapsed >= 220;
    }
    if (sceneReady) bootReadyFrames++;
    else bootReadyFrames = 0;
    if ((sceneReady && bootReadyFrames >= 2) || elapsed >= hardLimit) {
      finishBootLoader();
    }
  }
}

function syncCityLodButtonEl(btn, loc = detectTourLocale()) {
  if (!btn) return;
  const uiStr = getTourStrings(loc);
  const t = uiStr.ui.lodTiers || {};
  const st = cityController.getLandmarkLodState?.();
  let cls = 'globe-city-btn city-lod-btn';
  let text = t.ready || '🔬 스플랫 대기';
  if (st && !st.enabled) {
    text = t.off || '🧱 LOD 끔';
  } else if (st?.activeHero) {
    const h = st.activeHero;
    if (h.tier === 'splat') {
      cls += ' tier-splat';
      const kCount = Math.max(1, Math.round((h.splats || 0) / 1000));
      text = `${t.splat || '✨ 3DGS'} · ${kCount}k (${h.dist}m)`;
    } else if (h.tier === 'mesh') {
      cls += ' tier-mesh';
      text = `${t.mesh || '🧱 일반 메쉬'} (${h.dist}m)`;
    } else {
      cls += ' tier-culled';
      text = `${t.culled || '🚫 원거리 제거'} (${h.dist}m)`;
    }
  }
  if (btn.className !== cls) btn.className = cls;
  if (btn.textContent !== text) btn.textContent = text;
  const title = uiStr.ui.lodBtnTitle || '';
  if (btn.title !== title) btn.title = title;
}

function syncCityWeatherButtonEl(btn, loc = detectTourLocale()) {
  if (!btn) return;
  const uiStr = getTourStrings(loc);
  const wxState = cityController.getWeatherState?.(loc);
  const wxLabels = getCityWeatherLabels(loc);
  const wxMode = wxState?.mode || 'auto';
  const wxModeText = uiStr.ui.wxModes?.[wxMode] || wxMode;
  const wxTempPart = wxState?.tempC != null ? ` ${Math.round(wxState.tempC)}°C` : '';
  btn.className = `globe-city-btn city-wx-btn${wxMode !== 'auto' ? ' active' : ''}`;
  btn.textContent = wxMode === 'auto'
    ? (wxState?.isLoading
        ? `🌦️ ${wxLabels.livePrefix} ...`
        : `${wxState?.emoji || '☀️'} ${wxLabels.livePrefix} · ${wxState?.label || wxLabels.clear}${wxTempPart}`)
    : `${wxState?.emoji || '🌦️'} ${wxModeText}`;
  const live = wxState?.liveCondition;
  const liveTempPart = live?.tempC != null ? ` ${Math.round(live.tempC)}°C` : '';
  const liveLine = live
    ? `${wxLabels.liveFull}: ${live.emoji} ${live.label}${liveTempPart} · ${wxLabels.wind} ${live.windMs}${wxLabels.windUnit}${live.humidity != null ? ` · ${wxLabels.humidity} ${live.humidity}%` : ''}`
    : '';
  btn.title = liveLine
    ? `${wxMode !== 'auto' ? `${wxState?.emoji || ''} ${wxModeText}\n` : ''}${liveLine}\n${wxLabels.btnTitle}`
    : wxLabels.btnTitle;
}

window.addEventListener('solar:city-weather', () => {
  if (!state.cityMode || !globeLandmarksBarEl) return;
  const btn = globeLandmarksBarEl.querySelector('.city-wx-btn');
  if (btn) syncCityWeatherButtonEl(btn, detectTourLocale());
});

window.addEventListener('solar:firstperson-change', (e) => {
  if (!state.cityMode) return;
  if (e.detail?.active) stopOrbit();
  const lm = TOURIST_LANDMARKS.find((item) => item.id === state.activeTouristId);
  if (lm) renderCityTimeButtons(lm);
});

window.addEventListener('solar:firstperson-targets', () => {
  if (!state.cityMode) return;
  const lm = TOURIST_LANDMARKS.find((item) => item.id === state.activeTouristId);
  if (pendingCityFp && pendingCityFp.cityId === state.activeTouristId && performance.now() <= pendingCityFp.until) {
    const wanted = pendingCityFp.targetId;
    const targets = cityController.getFirstPersonTargets?.() || [];
    const hit = targets.find((t) => t.id === wanted || t.mode === wanted);
    if (hit || (wanted === 'walk' && cityController.isLoaded?.())) {
      pendingCityFp = null;
      stopOrbit();
      cityController.setFirstPersonMode?.(hit ? hit.id : 'walk');
      return;
    }
  }
  if (lm && cityController.isFirstPerson?.()) renderCityTimeButtons(lm);
});

animate();
