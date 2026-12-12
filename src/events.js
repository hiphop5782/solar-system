import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { COUNTRIES, getCountrySkyHint } from './data/countries.js?v=27';
import { createHorizonGroundTexture } from './textures.js?v=27';

function createCometGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(220, 248, 255, 1)');
  grad.addColorStop(0.3, 'rgba(110, 215, 255, 0.7)');
  grad.addColorStop(1, 'rgba(50, 140, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildProbeMesh() {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.5,
    roughness: 0.3
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.8,
    roughness: 0.25
  });
  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    metalness: 0.4,
    roughness: 0.3,
    emissive: 0x1e3a8a,
    emissiveIntensity: 0.4
  });

  // Main body
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.42, 16), bodyMat);
  body.rotation.x = Math.PI / 2;
  group.add(body);

  // Nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 16), goldMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 0.32;
  group.add(nose);

  // Solar panels
  const panelGeo = new THREE.BoxGeometry(0.95, 0.02, 0.22);
  const panels = new THREE.Mesh(panelGeo, panelMat);
  group.add(panels);

  // Engine flame
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88
  });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 12), flameMat);
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = -0.38;
  group.add(flame);

  return { group, flame };
}

function buildVoyagerMesh() {
  const group = new THREE.Group();

  const dishMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.2,
    side: THREE.DoubleSide
  });
  const busMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.6,
    roughness: 0.4
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.9,
    roughness: 0.2,
    emissive: 0x78350f,
    emissiveIntensity: 0.35
  });

  // High-gain parabolic dish antenna (pointing back toward Earth/Sun)
  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.2, 24, 1, true), dishMat);
  dish.rotation.x = -Math.PI / 2;
  dish.position.z = -0.1;
  group.add(dish);

  // Octagonal bus body
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 8), busMat);
  bus.rotation.x = Math.PI / 2;
  bus.position.z = 0.08;
  group.add(bus);

  // Golden Record plaque on the side
  const record = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 20), goldMat);
  record.rotation.z = Math.PI / 2;
  record.position.set(0.23, 0, 0.08);
  group.add(record);

  // Long magnetometer boom
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.35, 8), busMat);
  boom.rotation.z = Math.PI / 2;
  boom.position.set(-0.7, 0, 0.08);
  group.add(boom);

  // RTG power boom
  const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 8), busMat);
  rtgBoom.position.set(0, -0.35, 0.08);
  group.add(rtgBoom);

  return group;
}

export function createSpaceEventsController({
  scene,
  camera,
  controls,
  state,
  bodyEntries,
  getBodyWorldPos,
  applyScaleMode,
  resetOverviewCamera
}) {
  const bannerEl = document.getElementById('event-banner');
  const titleEl = document.getElementById('event-title');
  const descEl = document.getElementById('event-desc');
  const progressWrap = document.getElementById('event-progress-wrap');
  const progressBar = document.getElementById('event-progress-bar');
  const viewpointBtn = document.getElementById('btn-event-viewpoint');
  const playPauseBtnEl = document.getElementById('btn-play-pause');
  const eventCountriesEl = document.getElementById('event-countries');
  const eventCountriesGroupEl = document.getElementById('event-countries-group');
  const currentCountryBtnEl = document.getElementById('btn-current-country');
  const currentCountryFlagEl = document.getElementById('current-country-flag');
  const currentCountryNameEl = document.getElementById('current-country-name');
  const eventCamPadEl = document.getElementById('event-cam-pad');
  const eventMoonPhasesEl = document.getElementById('event-moon-phases');
  const planetDockEl = document.querySelector('.planet-dock');

  const MOON_PHASES = [
    {
      id: 'new',
      label: '🌑 삭',
      angle: Math.PI - 0.14,
      title: '🌑 삭 (안 보이는 달)',
      desc: '달이 태양과 지구 사이에 있어서 햇빛을 받는 쪽이 반대편이라 지구에서는 어둡게 보여요!'
    },
    {
      id: 'waxing-crescent',
      label: '🌒 초승달',
      angle: Math.PI * 1.25,
      title: '🌒 초승달',
      desc: '해가 진 서쪽 하늘에 오른쪽 끝만 살짝 빛나는 눈썹 모양 초승달이에요!'
    },
    {
      id: 'first-quarter',
      label: '🌓 상현달(반달)',
      angle: Math.PI * 1.5,
      title: '🌓 상현달 (오른쪽 반달)',
      desc: '달의 오른쪽 절반만 햇빛을 받아서 딱 반쪽 모양(D자)으로 보여요!'
    },
    {
      id: 'waxing-gibbous',
      label: '🌔 볼록달',
      angle: Math.PI * 1.75,
      title: '🌔 차오르는 볼록달',
      desc: '반달보다 더 뚱뚱해져서 곧 동그란 보름달이 되려고 해요!'
    },
    {
      id: 'full',
      label: '🌕 보름달',
      angle: 0.08,
      title: '🌕 보름달 (망)',
      desc: '지구 뒤쪽에서 태양 빛을 정면으로 받아 둥글고 환하게 빛나는 보름달이에요!'
    },
    {
      id: 'waning-gibbous',
      label: '🌖 기울어가는 달',
      angle: Math.PI * 0.25,
      title: '🌖 기울어가는 달',
      desc: '보름달이 지난 뒤 오른쪽부터 조금씩 어두워지기 시작하는 모습이에요!'
    },
    {
      id: 'last-quarter',
      label: '🌗 하현달(반달)',
      angle: Math.PI * 0.5,
      title: '🌗 하현달 (왼쪽 반달)',
      desc: '달의 왼쪽 절반만 햇빛을 받아서 반대쪽 반달 모양으로 보여요!'
    },
    {
      id: 'waning-crescent',
      label: '🌘 그믐달',
      angle: Math.PI * 0.75,
      title: '🌘 그믐달',
      desc: '새벽 동쪽 하늘에 왼쪽 끝만 가늘게 빛나는 그믐달이에요! 곧 다시 삭이 돼요.'
    }
  ];
  let activeMoonPhase = MOON_PHASES[1]; // 기본: 초승달

  function syncPlayPauseBtn() {
    if (playPauseBtnEl) {
      playPauseBtnEl.textContent = state.isPlaying ? '⏸️ 멈춤' : '▶️ 재생';
    }
  }

  let activeCountry = COUNTRIES[0]; // 기본: 한국 (서울)

  let activeEvent = null;
  let earthViewpoint = false;
  let savedPlayState = true;
  let savedScaleMode = 'kid';
  let savedSpeedMultiplier = 1;
  let savedRealTimeMode = false;
  let missionProgress = 0;
  let missionOrbitAngle = 0;
  let missionData = null;
  let prevEarthPosForProbe = new THREE.Vector3();
  let hasPrevEarthForProbe = false;

  // Target rendezvous beacon (미래 만날 위치 마커)
  const beaconGroup = new THREE.Group();
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.9, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85
    })
  );
  beaconRing.rotation.x = Math.PI / 2;
  beaconGroup.add(beaconRing);
  beaconGroup.visible = false;
  scene.add(beaconGroup);

  // Flown path trail (탐사선이 실제로 지나온 궤적)
  const flownPoints = [];
  const flownLineMat = new THREE.LineBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.9
  });
  const flownLine = new THREE.Line(new THREE.BufferGeometry(), flownLineMat);
  flownLine.visible = false;
  scene.add(flownLine);

  // --- 1. Comet (혜성) ---
  const cometContainer = new THREE.Group();
  cometContainer.rotation.z = THREE.MathUtils.degToRad(18);
  cometContainer.rotation.y = THREE.MathUtils.degToRad(35);
  scene.add(cometContainer);

  const COMET_A = 44;
  const COMET_E = 0.68;
  const COMET_B = COMET_A * Math.sqrt(1 - COMET_E * COMET_E);
  const COMET_START_ANGLE = -1.15;
  const COMET_END_ANGLE = 1.35;
  let cometAngle = COMET_START_ANGLE;
  let cometActive = false;

  // Comet one-shot flyby arc
  const cometOrbitPts = [];
  for (let i = 0; i <= 96; i++) {
    const E = COMET_START_ANGLE + (i / 96) * (COMET_END_ANGLE - COMET_START_ANGLE);
    cometOrbitPts.push(
      new THREE.Vector3((Math.cos(E) - COMET_E) * COMET_A, 0, Math.sin(E) * COMET_B)
    );
  }
  const cometOrbitLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(cometOrbitPts),
    new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.25 })
  );
  cometOrbitLine.visible = false;
  cometContainer.add(cometOrbitLine);

  const cometGroup = new THREE.Group();
  cometGroup.visible = false;
  cometContainer.add(cometGroup);

  const nucleus = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.45, 1),
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.6,
      roughness: 0.5
    })
  );
  cometGroup.add(nucleus);

  const comaSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createCometGlowTexture(),
      color: 0xa5f3fc,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  comaSprite.scale.set(2.8, 2.8, 1);
  cometGroup.add(comaSprite);

  // Comet tail (points along +Z in local space; oriented away from Sun each frame)
  const tailGeo = new THREE.ConeGeometry(0.9, 10, 20, 1, true);
  tailGeo.translate(0, 5, 0);
  tailGeo.rotateX(Math.PI / 2);
  const tailMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const cometTail = new THREE.Mesh(tailGeo, tailMat);
  cometGroup.add(cometTail);

  // --- 2. Shooting Stars / Meteors (별똥별) ---
  const meteors = [];
  let meteorSpawnTimer = 0;
  function spawnMeteor() {
    const dir = new THREE.Vector3(
      (Math.random() - 0.5) * 2,
      0.2 + Math.random() * 0.8,
      (Math.random() - 0.5) * 2
    ).normalize();
    const start = dir.multiplyScalar(140 + Math.random() * 60);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 90,
      -35 - Math.random() * 35,
      (Math.random() - 0.5) * 90
    );
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      vel.clone().normalize().multiplyScalar(-9)
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.95
    });
    const line = new THREE.Line(geo, mat);
    line.position.copy(start);
    scene.add(line);
    meteors.push({ line, vel, life: 0, maxLife: 0.9 + Math.random() * 0.6 });
  }

  // --- 3. Spacecraft Probe (달/화성 탐사선) & Voyager 1 ---
  const { group: probeGroup, flame: probeFlame } = buildProbeMesh();
  probeGroup.visible = false;
  scene.add(probeGroup);

  const voyagerGroup = buildVoyagerMesh();
  voyagerGroup.visible = false;
  scene.add(voyagerGroup);

  const voyagerPlannedLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.5 })
  );
  voyagerPlannedLine.visible = false;
  scene.add(voyagerPlannedLine);

  const voyagerFlownLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.95 })
  );
  voyagerFlownLine.visible = false;
  scene.add(voyagerFlownLine);

  let voyagerCurve = null;
  let voyagerProgress = 0;
  const voyagerFlownPts = [];

  // --- 4. Day/Night Person Marker & Horizon (해가 뜨고 지는 이유) ---
  const personMarker = new THREE.Group();
  const personBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, 0.16, 12),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0x92400e, emissiveIntensity: 0.5 })
  );
  personBody.position.y = 0.08;
  const personHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0x78350f, emissiveIntensity: 0.3 })
  );
  personHead.position.y = 0.2;
  personMarker.add(personBody, personHead);
  personMarker.position.set(1.01, 0, 0);
  personMarker.rotation.z = -Math.PI / 2;
  personMarker.visible = false;
  const earthEntryInit = bodyEntries.get('earth');
  if (earthEntryInit) {
    earthEntryInit.mesh.add(personMarker);
  }

  // Moon label shown only during Earth-sky events (day-night, eclipses)
  let moonEventLabelObj = null;
  const moonEntryInit = bodyEntries.get('moon');
  if (moonEntryInit) {
    const moonLabelDiv = document.createElement('div');
    moonLabelDiv.className = 'planet-label';
    moonLabelDiv.style.pointerEvents = 'none';
    moonLabelDiv.textContent = `${moonEntryInit.data.emoji} ${moonEntryInit.data.name}`;
    moonEventLabelObj = new CSS2DObject(moonLabelDiv);
    moonEventLabelObj.visible = false;
    moonEntryInit.orbitGroup.add(moonEventLabelObj);
  }

  const horizonGroup = new THREE.Group();
  const horizonGround = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 48),
    new THREE.MeshBasicMaterial({
      map: createHorizonGroundTexture(),
      color: 0xf0fdf4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.96,
      depthWrite: false
    })
  );
  horizonGround.rotation.x = -Math.PI / 2;
  horizonGround.position.y = -0.22;
  horizonGround.visible = false;
  horizonGroup.add(horizonGround);

  // 동 / 남 / 서 나침반 표지판 (지평선 테두리에 배치)
  function makeCompassLabel(text, x, z) {
    const div = document.createElement('div');
    div.className = 'planet-label';
    div.style.fontSize = '14px';
    div.style.padding = '3px 10px';
    div.style.pointerEvents = 'none';
    div.textContent = text;
    const obj = new CSS2DObject(div);
    obj.position.set(x, -0.05, z);
    horizonGroup.add(obj);
    return obj;
  }
  const eastLabelObj = makeCompassLabel('🌅 동쪽 (해 뜨는 곳)', 2.4, 0.2);
  const southLabelObj = makeCompassLabel('☀️ 남쪽 하늘', 0, 2.5);
  const northLabelObj = makeCompassLabel('⭐ 북쪽 하늘', 0, -2.5);
  const westLabelObj = makeCompassLabel('🌇 서쪽 (해 지는 곳)', -2.4, 0.2);
  const compassLabels = [eastLabelObj, southLabelObj, northLabelObj, westLabelObj];
  compassLabels.forEach((l) => (l.visible = false));

  function positionPersonForCountry(country) {
    activeCountry = country;
    const lat = THREE.MathUtils.degToRad(country.lat);
    const lon = THREE.MathUtils.degToRad(country.lon);
    const r = 1.01;
    const x = r * Math.cos(lat) * Math.cos(lon);
    const y = r * Math.sin(lat);
    const z = -r * Math.cos(lat) * Math.sin(lon);
    personMarker.position.set(x, y, z);
    // Point personMarker outward along surface normal
    const localNormal = new THREE.Vector3(x, y, z).normalize();
    personMarker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), localNormal);

    eventCountriesEl.querySelectorAll('.country-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.id === country.id);
    });

    if (currentCountryFlagEl) {
      currentCountryFlagEl.src = `https://flagcdn.com/w40/${country.id}.png`;
      currentCountryFlagEl.srcset = `https://flagcdn.com/w80/${country.id}.png 2x`;
      currentCountryFlagEl.alt = country.name;
    }
    if (currentCountryNameEl) {
      currentCountryNameEl.textContent = country.name;
    }
  }

  for (const c of COUNTRIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `country-btn country-flag-btn${c.id === activeCountry.id ? ' active' : ''}`;
    btn.dataset.id = c.id;
    btn.title = c.name;
    btn.setAttribute('aria-label', c.name);

    const img = document.createElement('img');
    img.className = 'country-flag-img';
    img.src = `https://flagcdn.com/w40/${c.id}.png`;
    img.srcset = `https://flagcdn.com/w80/${c.id}.png 2x`;
    img.alt = c.name;
    img.loading = 'lazy';
    img.addEventListener('error', () => {
      img.remove();
      btn.textContent = c.emoji;
    });
    btn.appendChild(img);

    btn.addEventListener('click', () => {
      positionPersonForCountry(c);
      if (activeEvent === 'day-night' && earthViewpoint) {
        applyEarthViewCamera();
      }
      window.dispatchEvent(new CustomEvent('solar:close-drawer'));
    });
    eventCountriesEl.appendChild(btn);
  }
  positionPersonForCountry(activeCountry);

  currentCountryBtnEl?.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('solar:open-country-drawer'));
  });

  function selectMoonPhase(phaseId) {
    const found = MOON_PHASES.find((p) => p.id === phaseId) || MOON_PHASES[1];
    activeMoonPhase = found;
    eventMoonPhasesEl?.querySelectorAll('.moon-phase-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.phase === found.id);
    });

    const earthEntry = bodyEntries.get('earth');
    const moonEntry = bodyEntries.get('moon');
    if (earthEntry && moonEntry) {
      alignBodyToWorldX(earthEntry, 0);
      alignBodyToWorldX(moonEntry, found.angle);
    }

    if (activeEvent === 'moon-phases') {
      titleEl.textContent = found.title;
      descEl.textContent = earthViewpoint
        ? found.desc
        : `🚀 우주에서 본 ${found.label} — 달은 항상 태양 쪽 절반만 밝지만, 지구에서 보는 각도에 따라 모양이 달라져요!`;
      if (earthViewpoint) {
        applyEarthViewCamera();
      }
    }
  }

  if (eventMoonPhasesEl) {
    for (const p of MOON_PHASES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `moon-phase-btn${p.id === activeMoonPhase.id ? ' active' : ''}`;
      btn.dataset.phase = p.id;
      btn.textContent = p.label;
      btn.addEventListener('click', () => selectMoonPhase(p.id));
      eventMoonPhasesEl.appendChild(btn);
    }
  }

  horizonGroup.visible = false;
  scene.add(horizonGroup);

  const horizonBasis = new THREE.Matrix4();
  const prevNormalForDayNight = new THREE.Vector3();
  let hasPrevNormalForDayNight = false;

  const dayNightSkyTint = new THREE.Mesh(
    new THREE.SphereGeometry(6.0, 24, 24),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0,
      depthWrite: false
    })
  );
  horizonGroup.add(dayNightSkyTint);

  const trailLineMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.7
  });
  const trailLine = new THREE.Line(new THREE.BufferGeometry(), trailLineMat);
  trailLine.visible = false;
  scene.add(trailLine);

  const tempVec = new THREE.Vector3();
  const tempVec2 = new THREE.Vector3();
  const tempCtrl = new THREE.Vector3();

  function setEarthVisibility(visible) {
    const earthEntry = bodyEntries.get('earth');
    if (!earthEntry) return;
    earthEntry.mesh.visible = visible;
    if (earthEntry.cloudsMesh) earthEntry.cloudsMesh.visible = visible;
    if (earthEntry.atmosphereMesh) earthEntry.atmosphereMesh.visible = visible;
    if (earthEntry.labelObj) earthEntry.labelObj.visible = visible && state.showLabels;
  }

  function setOrbitsVisibility(visible) {
    for (const entry of bodyEntries.values()) {
      if (entry.orbitLine) {
        entry.orbitLine.visible = visible && state.showOrbits;
      }
    }
  }

  function applyEarthViewCamera() {
    const earthPos = getBodyWorldPos('earth');
    const sunEntry = bodyEntries.get('sun');
    if (sunEntry) {
      const sr = state.scaleMode === 'real' ? sunEntry.data.realRadius : sunEntry.data.kidRadius;
      sunEntry.mesh.scale.setScalar(sr);
    }

    const moonEntry = bodyEntries.get('moon');
    let lookTarget = new THREE.Vector3(0, 0, 0);

    if (moonEventLabelObj && moonEntry) {
      const mr = state.scaleMode === 'real' ? moonEntry.data.realRadius : moonEntry.data.kidRadius;
      moonEventLabelObj.position.set(0, mr * 1.6 + 0.08, 0);
      moonEventLabelObj.visible =
        state.showLabels &&
        (activeEvent === 'day-night' ||
          activeEvent === 'solar-eclipse' ||
          activeEvent === 'lunar-eclipse' ||
          activeEvent === 'moon-phases');
    }

    if (activeEvent === 'solar-eclipse') {
      // 달을 지구 쪽으로 조금 더 가까이 두어 달의 겉보기 크기가 태양을 완전히 가리도록(개기일식) 설정
      if (moonEntry) {
        moonEntry.orbitGroup.position.set(-2.25, 0, 0);
        moonEntry.mesh.scale.setScalar(0.75);
        moonEntry.orbitGroup.updateMatrixWorld(true);
      }
      descEl.textContent =
        '🌑 지구 땅 위에서 본 개기일식! 달이 해를 완전히 가려서 해가 안 보이고, 테두리의 빛(코로나)만 반짝여요!';
      lookTarget.set(0, 0, 0);
    } else if (activeEvent === 'lunar-eclipse') {
      lookTarget = getBodyWorldPos('moon');
    } else if (activeEvent === 'moon-phases') {
      if (moonEntry) {
        moonEntry.mesh.scale.setScalar(0.55);
      }
      descEl.textContent = activeMoonPhase.desc;
      lookTarget = getBodyWorldPos('moon');
    } else if (activeEvent === 'comet') {
      cometGroup.getWorldPosition(lookTarget);
    } else if (activeEvent === 'alignment') {
      lookTarget = getBodyWorldPos('jupiter');
    } else if (activeEvent === 'moon-probe' || activeEvent === 'mars-probe') {
      if (missionData && missionData.phase === 'waiting-window') {
        lookTarget = getBodyWorldPos(missionData.type === 'moon' ? 'moon' : 'mars');
      } else {
        lookTarget = probeGroup.position.clone();
      }
    } else if (activeEvent === 'voyager-1') {
      lookTarget = voyagerGroup.position.clone();
    } else if (activeEvent === 'day-night') {
      const sunEntry = bodyEntries.get('sun');
      if (sunEntry) {
        // 사람 시점에서는 태양이 실제 하늘의 해 크기처럼 아담하게 보이도록 겉보기 크기 조정
        sunEntry.mesh.scale.setScalar(3.2);
      }
      personMarker.visible = false;
      horizonGroup.visible = true;
      compassLabels.forEach((l) => (l.visible = true));

      const earthPosNow = getBodyWorldPos('earth', tempVec);
      const personWorld = new THREE.Vector3();
      personMarker.getWorldPosition(personWorld);
      const normal = personWorld.sub(earthPosNow).normalize();
      const earthEntry = bodyEntries.get('earth');
      const north = new THREE.Vector3(0, 1, 0).applyQuaternion(
        earthEntry ? earthEntry.tiltGroup.quaternion : new THREE.Quaternion()
      ).normalize();
      const eastDir = new THREE.Vector3().crossVectors(north, normal).normalize();
      const southDir = new THREE.Vector3().crossVectors(eastDir, normal).normalize();
      const lookDir = activeCountry.lat < 0 ? southDir.clone().negate() : southDir;

      camera.up.copy(normal);
      camera.position.copy(earthPosNow);
      // 북반구는 남쪽 하늘을, 남반구(호주)는 북쪽 하늘을 바라보도록 설정
      controls.target
        .copy(earthPosNow)
        .addScaledVector(lookDir, 0.32)
        .addScaledVector(normal, 0.14);
      controls.minDistance = 0.05;
      controls.maxDistance = 0.8;
      controls.minPolarAngle = THREE.MathUtils.degToRad(95);
      controls.maxPolarAngle = THREE.MathUtils.degToRad(172);
      controls.enableZoom = false;
      controls.enablePan = false;
      prevNormalForDayNight.copy(normal);
      hasPrevNormalForDayNight = true;
      eventCamPadEl?.classList.remove('hidden');
      planetDockEl?.classList.add('hidden');
      bannerEl.classList.add('day-night-earth-mode');

      updateDayNight();
      return;
    }

    eventCamPadEl?.classList.add('hidden');
    planetDockEl?.classList.remove('hidden');
    bannerEl.classList.remove('day-night-earth-mode');

    const dir = lookTarget.clone().sub(earthPos);
    if (dir.lengthSq() < 0.0001) dir.set(1, 0, 0);
    dir.normalize();

    camera.position.copy(earthPos);
    controls.target.copy(earthPos).addScaledVector(dir, 0.35);
    controls.minDistance = 0.05;
    controls.maxDistance = 0.8;
  }

  function applySpaceViewCamera() {
    controls.minDistance = 0.4;
    controls.maxDistance = 12000;
    const earthPos = getBodyWorldPos('earth');
    const sunEntry = bodyEntries.get('sun');
    if (sunEntry) {
      const sr = state.scaleMode === 'real' ? sunEntry.data.realRadius : sunEntry.data.kidRadius;
      sunEntry.mesh.scale.setScalar(sr);
    }

    if (moonEventLabelObj) {
      moonEventLabelObj.visible = false;
    }
    const moonEntry = bodyEntries.get('moon');

    if (activeEvent === 'solar-eclipse') {
      if (moonEntry) {
        moonEntry.mesh.scale.setScalar(moonEntry.data.kidRadius);
        alignBodyToWorldX(moonEntry, Math.PI);
      }
      descEl.textContent =
        '태양 — 달 — 지구가 일직선으로 섰어요! 달이 햇빛을 가려서 지구 표면에 동그란 그림자가 생긴 걸 보세요!';
      controls.target.copy(earthPos);
      camera.position.set(earthPos.x - 3.6, earthPos.y + 1.8, earthPos.z + 3.8);
    } else if (activeEvent === 'lunar-eclipse') {
      controls.target.copy(earthPos).add(new THREE.Vector3(1.5, 0, 0));
      camera.position.set(earthPos.x + 5.5, earthPos.y + 2.8, earthPos.z + 6.5);
    } else if (activeEvent === 'moon-phases') {
      if (moonEntry) {
        moonEntry.mesh.scale.setScalar(0.45);
      }
      descEl.textContent = `🚀 우주에서 본 ${activeMoonPhase.label} — 달은 항상 태양 쪽 절반만 밝지만, 지구에서 보는 각도에 따라 모양이 달라져요!`;
      controls.target.copy(earthPos);
      camera.position.set(earthPos.x - 1.2, earthPos.y + 6.5, earthPos.z + 5.8);
    } else if (activeEvent === 'comet') {
      const cometWorld = new THREE.Vector3();
      cometGroup.getWorldPosition(cometWorld);
      controls.target.copy(cometWorld);
      camera.position.copy(cometWorld).add(new THREE.Vector3(10, 8, 16));
    } else if (activeEvent === 'alignment') {
      controls.target.set(42, 0, 0);
      camera.position.set(28, 32, 86);
    } else if (activeEvent === 'moon-probe' || activeEvent === 'mars-probe') {
      const pos = probeGroup.position.clone();
      controls.target.copy(pos);
      camera.position.copy(pos).add(new THREE.Vector3(3, 2.5, 5));
    } else if (activeEvent === 'voyager-1') {
      controls.target.set(35, 10, 0);
      camera.position.set(10, 65, 130);
    } else if (activeEvent === 'day-night') {
      const sunEntry = bodyEntries.get('sun');
      if (sunEntry) {
        const sunR = state.scaleMode === 'real' ? sunEntry.data.realRadius : sunEntry.data.kidRadius;
        sunEntry.mesh.scale.setScalar(sunR);
      }
      personMarker.visible = true;
      camera.up.set(0, 1, 0);
      controls.minPolarAngle = 0;
      controls.maxPolarAngle = Math.PI;
      controls.enableZoom = true;
      controls.enablePan = true;
      horizonGroup.visible = false;
      compassLabels.forEach((l) => (l.visible = false));
      eventCamPadEl?.classList.add('hidden');
      planetDockEl?.classList.remove('hidden');
      bannerEl.classList.remove('day-night-earth-mode');
      hasPrevNormalForDayNight = false;
      controls.target.copy(earthPos);
      camera.position.copy(earthPos).add(new THREE.Vector3(-0.95, 0.55, 1.35));
    }
  }

  function setEarthViewpoint(enabled) {
    earthViewpoint = enabled;
    setEarthVisibility(!enabled);
    setOrbitsVisibility(!enabled);
    viewpointBtn.classList.toggle('active', enabled);
    viewpointBtn.textContent = enabled ? '🚀 우주 시점' : '🌍 지구 시점';
    if (enabled) {
      applyEarthViewCamera();
    } else {
      applySpaceViewCamera();
    }
  }

  function toggleEarthViewpoint() {
    if (!activeEvent) return;
    setEarthViewpoint(!earthViewpoint);
  }

  function rotateDayNightView(dir) {
    if (activeEvent !== 'day-night' || !earthViewpoint) return;
    const earthPos = getBodyWorldPos('earth', tempVec);
    const personWorld = new THREE.Vector3();
    personMarker.getWorldPosition(personWorld);
    const normal = personWorld.sub(earthPos).normalize();
    const lookVec = controls.target.clone().sub(camera.position);
    if (lookVec.lengthSq() < 1e-6) lookVec.set(0, 0, 1);
    lookVec.normalize();

    if (dir === 'left' || dir === 'right') {
      const yaw = THREE.MathUtils.degToRad(dir === 'left' ? 25 : -25);
      lookVec.applyAxisAngle(normal, yaw);
    } else if (dir === 'up' || dir === 'down') {
      const curElev = Math.asin(THREE.MathUtils.clamp(lookVec.dot(normal), -1, 1));
      const nextElev = THREE.MathUtils.clamp(
        curElev + THREE.MathUtils.degToRad(dir === 'up' ? 15 : -15),
        THREE.MathUtils.degToRad(5),
        THREE.MathUtils.degToRad(80)
      );
      const horiz = lookVec.clone().addScaledVector(normal, -lookVec.dot(normal));
      if (horiz.lengthSq() > 1e-6) {
        horiz.normalize();
        lookVec.copy(horiz).multiplyScalar(Math.cos(nextElev)).addScaledVector(normal, Math.sin(nextElev));
      }
    }

    camera.up.copy(normal);
    camera.position.copy(earthPos);
    controls.target.copy(earthPos).addScaledVector(lookVec, 0.35);
    controls.update();
  }

  eventCamPadEl?.querySelectorAll('.cam-arrow-btn').forEach((btn) => {
    btn.addEventListener('click', () => rotateDayNightView(btn.dataset.dir));
  });

  function restoreSolarSystemState() {
    earthViewpoint = false;
    setEarthVisibility(true);
    setOrbitsVisibility(true);
    camera.up.set(0, 1, 0);
    controls.minDistance = 0.4;
    controls.maxDistance = 12000;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI;
    controls.enableZoom = true;
    controls.enablePan = true;
    viewpointBtn.classList.remove('active');
    viewpointBtn.textContent = '🌍 지구 시점';
    personMarker.visible = false;
    horizonGroup.visible = false;
    compassLabels.forEach((l) => (l.visible = false));
    eventCountriesGroupEl?.classList.add('hidden');
    currentCountryBtnEl?.classList.add('hidden');
    eventMoonPhasesEl?.classList.add('hidden');
    eventCamPadEl?.classList.add('hidden');
    planetDockEl?.classList.remove('hidden');
    bannerEl.classList.remove('day-night-earth-mode');
    hasPrevNormalForDayNight = false;

    for (const entry of bodyEntries.values()) {
      if (entry.nodeGroup) {
        entry.nodeGroup.rotation.y = THREE.MathUtils.degToRad(entry.data.ascendingNodeDeg || 0);
      }
      if (entry.inclinationGroup) {
        entry.inclinationGroup.rotation.z = THREE.MathUtils.degToRad(entry.data.inclinationDeg || 0);
      }
      if (entry.perihelionGroup) {
        entry.perihelionGroup.rotation.y = THREE.MathUtils.degToRad(entry.data.perihelionDeg || 0);
      }
    }

    const sunEntry = bodyEntries.get('sun');
    if (sunEntry) {
      const sr = state.scaleMode === 'real' ? sunEntry.data.realRadius : sunEntry.data.kidRadius;
      sunEntry.mesh.scale.setScalar(sr);
    }

    if (moonEventLabelObj) {
      moonEventLabelObj.visible = false;
    }
    const moonEntry = bodyEntries.get('moon');
    if (moonEntry) {
      const r = state.scaleMode === 'real' ? moonEntry.data.realRadius : moonEntry.data.kidRadius;
      moonEntry.mesh.scale.setScalar(r);
      moonEntry.mesh.material.emissive.setHex(0x000000);
      moonEntry.mesh.material.emissiveIntensity = 0;
    }

    cometActive = false;
    cometOrbitLine.visible = false;
    cometGroup.visible = false;
    probeGroup.visible = false;
    voyagerGroup.visible = false;
    voyagerPlannedLine.visible = false;
    voyagerFlownLine.visible = false;
    trailLine.visible = false;
    flownLine.visible = false;
    beaconGroup.visible = false;
    missionData = null;
    voyagerCurve = null;
  }

  function showBanner(title, desc, showProgress = false) {
    titleEl.textContent = title;
    descEl.textContent = desc;
    progressWrap.classList.toggle('hidden', !showProgress);
    progressBar.style.width = '0%';
    bannerEl.classList.remove('hidden');
  }

  function alignBodyToWorldX(entry, angleRad = 0) {
    if (entry.nodeGroup) entry.nodeGroup.rotation.y = 0;
    if (entry.inclinationGroup) entry.inclinationGroup.rotation.z = 0;
    if (entry.perihelionGroup) entry.perihelionGroup.rotation.y = 0;
    entry.angle = angleRad;
    const dist = state.scaleMode === 'real' ? entry.data.realDistance : entry.data.kidDistance;
    const e = entry.data.eccentricity || 0;
    const bScale = Math.sqrt(1 - e * e);
    entry.orbitGroup.position.set(
      (Math.cos(entry.angle) - e) * dist,
      0,
      Math.sin(entry.angle) * dist * bScale
    );
    entry.orbitGroup.updateMatrixWorld(true);
  }

  function startEvent(eventType) {
    restoreSolarSystemState();
    activeEvent = eventType;
    savedPlayState = state.isPlaying;
    savedScaleMode = state.scaleMode;
    state.selectedId = null;

    if (eventType === 'day-night') {
      if (state.scaleMode !== 'real') {
        applyScaleMode('real');
      }
    } else if (state.scaleMode !== 'kid') {
      applyScaleMode('kid');
    }

    const earthEntry = bodyEntries.get('earth');
    const sunEntry = bodyEntries.get('sun');
    if (sunEntry) {
      const sr = state.scaleMode === 'real' ? sunEntry.data.realRadius : sunEntry.data.kidRadius;
      sunEntry.mesh.scale.setScalar(sr);
    }

    if (moonEventLabelObj) {
      moonEventLabelObj.visible = false;
    }
    const moonEntry = bodyEntries.get('moon');

    if (eventType === 'solar-eclipse') {
      savedSpeedMultiplier = state.speedMultiplier;
      savedRealTimeMode = state.realTimeMode;
      state.realTimeMode = false;
      state.isPlaying = false;
      state.speedMultiplier = 0.15;
      alignBodyToWorldX(earthEntry, 0);
      // 달이 태양을 정면으로 가리는 개기일식 정지 상태로 시작
      alignBodyToWorldX(moonEntry, Math.PI);

      const earthPos = getBodyWorldPos('earth');
      controls.target.copy(earthPos);
      camera.position.set(earthPos.x - 3.6, earthPos.y + 1.8, earthPos.z + 3.8);

      showBanner(
        '🌑 개기일식 체험',
        '달이 태양을 완전히 가린 개기일식 순간이에요! 재생 버튼을 누르면 달이 움직이는 과정도 볼 수 있어요.'
      );
    } else if (eventType === 'lunar-eclipse') {
      savedSpeedMultiplier = state.speedMultiplier;
      savedRealTimeMode = state.realTimeMode;
      state.realTimeMode = false;
      state.isPlaying = false;
      state.speedMultiplier = 0.15;
      alignBodyToWorldX(earthEntry, 0);
      // 달이 지구 그림자 정중앙에 들어간 개기월식 정지 상태로 시작
      alignBodyToWorldX(moonEntry, 0);
      // Blood moon tint inside Earth's shadow
      moonEntry.mesh.material.emissive.setHex(0x8a1c0c);
      moonEntry.mesh.material.emissiveIntensity = 0.72;

      const earthPos = getBodyWorldPos('earth');
      controls.target.copy(earthPos).add(new THREE.Vector3(1.5, 0, 0));
      camera.position.set(earthPos.x + 5.5, earthPos.y + 2.8, earthPos.z + 6.5);

      showBanner(
        '🌕 개기월식 (블러드문)',
        '달이 지구 그림자 속에 들어가 붉게 빛나는 블러드문 순간이에요! 재생 버튼을 누르면 달의 이동도 볼 수 있어요.'
      );
    } else if (eventType === 'moon-phases') {
      savedSpeedMultiplier = state.speedMultiplier;
      savedRealTimeMode = state.realTimeMode;
      state.realTimeMode = false;
      state.isPlaying = false;
      state.speedMultiplier = 0.15;
      eventMoonPhasesEl?.classList.remove('hidden');
      selectMoonPhase(activeMoonPhase.id);

      const earthPos = getBodyWorldPos('earth');
      controls.target.copy(earthPos);
      camera.position.set(earthPos.x - 1.2, earthPos.y + 6.5, earthPos.z + 5.8);

      showBanner(activeMoonPhase.title, activeMoonPhase.desc);
    } else if (eventType === 'comet') {
      savedSpeedMultiplier = state.speedMultiplier;
      savedRealTimeMode = state.realTimeMode;
      state.realTimeMode = false;
      state.isPlaying = true;
      state.speedMultiplier = Math.max(state.speedMultiplier, 0.35);
      cometAngle = COMET_START_ANGLE; // approaching perihelion near Sun
      cometActive = true;
      cometOrbitLine.visible = true;
      cometGroup.visible = true;
      updateComet(0);
      const cometWorld = new THREE.Vector3();
      cometGroup.getWorldPosition(cometWorld);
      controls.target.copy(cometWorld);
      camera.position.copy(cometWorld).add(new THREE.Vector3(10, 8, 16));

      showBanner(
        '☄️ 혜성과 별똥별 체험',
        '얼음 덩어리 혜성이 태양을 한 번 스쳐 지나가요! 꼬리는 항상 태양의 반대쪽을 향하고, 하늘엔 별똥별이 떨어져요!',
        true
      );
    } else if (eventType === 'alignment') {
      savedSpeedMultiplier = state.speedMultiplier;
      savedRealTimeMode = state.realTimeMode;
      state.realTimeMode = false;
      state.isPlaying = false;
      state.speedMultiplier = 0.15;
      for (const entry of bodyEntries.values()) {
        if (entry.data.type === 'planet') {
          alignBodyToWorldX(entry, 0);
        }
      }
      controls.target.set(42, 0, 0);
      camera.position.set(28, 32, 86);

      showBanner(
        '🪐 행성 일렬 정렬 (행성 직렬)',
        '태양계 8개 행성이 한 줄로 나란히 정렬된 순간이에요! 재생 버튼을 누르면 안쪽 행성이 더 빠르게 흩어집니다.'
      );
    } else if (eventType === 'moon-probe' || eventType === 'mars-probe') {
      savedSpeedMultiplier = state.speedMultiplier;
      savedRealTimeMode = state.realTimeMode;
      state.realTimeMode = false;
      state.isPlaying = true;
      missionProgress = 0;
      missionOrbitAngle = 0;
      flownPoints.length = 0;
      hasPrevEarthForProbe = false;
      probeGroup.visible = false;
      trailLine.visible = false;
      flownLine.visible = false;
      beaconGroup.visible = false;

      if (eventType === 'moon-probe') {
        state.speedMultiplier = 2.0;
        if (earthEntry.nodeGroup) earthEntry.nodeGroup.rotation.y = 0;
        if (earthEntry.inclinationGroup) earthEntry.inclinationGroup.rotation.z = 0;
        if (earthEntry.perihelionGroup) earthEntry.perihelionGroup.rotation.y = 0;
        if (moonEntry.nodeGroup) moonEntry.nodeGroup.rotation.y = 0;
        if (moonEntry.inclinationGroup) moonEntry.inclinationGroup.rotation.z = 0;
        if (moonEntry.perihelionGroup) moonEntry.perihelionGroup.rotation.y = 0;

        missionData = { type: 'moon', phase: 'waiting-window', duration: 7.5 };

        const earthPos = getBodyWorldPos('earth');
        prevEarthPosForProbe.copy(earthPos);
        hasPrevEarthForProbe = true;
        controls.target.copy(earthPos);
        camera.position.copy(earthPos).add(new THREE.Vector3(0, 8.5, 11.5));

        showBanner(
          '🚀 달 탐사선 발사 대기 중...',
          '⏳ 지구와 달이 공전하며 발사하기 가장 좋은 위치(발사 창)가 될 때까지 기다리고 있어요! (화면은 자유롭게 돌릴 수 있어요)',
          true
        );
      } else {
        state.speedMultiplier = 18;
        if (earthEntry.nodeGroup) earthEntry.nodeGroup.rotation.y = 0;
        if (earthEntry.inclinationGroup) earthEntry.inclinationGroup.rotation.z = 0;
        if (earthEntry.perihelionGroup) earthEntry.perihelionGroup.rotation.y = 0;
        const marsEntry = bodyEntries.get('mars');
        if (marsEntry.nodeGroup) marsEntry.nodeGroup.rotation.y = 0;
        if (marsEntry.inclinationGroup) marsEntry.inclinationGroup.rotation.z = 0;
        if (marsEntry.perihelionGroup) marsEntry.perihelionGroup.rotation.y = 0;

        missionData = { type: 'mars', phase: 'waiting-window', duration: 12 };

        controls.target.set(0, 0, 0);
        camera.position.set(0, 62, 105);

        showBanner(
          '🛰️ 화성 탐사선 발사 창 대기 중...',
          '⏳ 지구와 화성이 계속 공전하고 있어요! 화성으로 가기 가장 좋은 발사 각도가 맞춰지면 자동으로 발사됩니다. (화면 자유 회전 가능)',
          true
        );
      }
    } else if (eventType === 'voyager-1') {
      savedSpeedMultiplier = state.speedMultiplier;
      savedRealTimeMode = state.realTimeMode;
      state.realTimeMode = false;
      state.isPlaying = true;
      state.speedMultiplier = 0.25;
      voyagerProgress = 0;
      voyagerFlownPts.length = 0;

      // 1977년 그랜드 투어 배치: 지구 → 목성(스윙바이) → 토성(스윙바이 후 35도 위쪽으로 성간 탈출)
      const jupiterEntry = bodyEntries.get('jupiter');
      const saturnEntry = bodyEntries.get('saturn');
      alignBodyToWorldX(earthEntry, 0);
      alignBodyToWorldX(jupiterEntry, 0.65);
      alignBodyToWorldX(saturnEntry, 1.35);

      const pEarth = getBodyWorldPos('earth');
      const pJup = getBodyWorldPos('jupiter').add(new THREE.Vector3(2.2, 0, -3.5)); // 목성 스윙바이 지점
      const pSat = getBodyWorldPos('saturn').add(new THREE.Vector3(3.5, 1.5, -2.5)); // 토성 스윙바이 지점
      // 토성 이후 황도면 위로 약 35도 각도로 태양계 밖(해왕성 너머 r=145)으로 상승
      const pOuter1 = new THREE.Vector3(pSat.x + 28, 22, pSat.z - 36);
      const pOuter2 = new THREE.Vector3(pSat.x + 62, 46, pSat.z - 78);

      voyagerCurve = new THREE.CatmullRomCurve3([pEarth, pJup, pSat, pOuter1, pOuter2]);
      voyagerPlannedLine.geometry.dispose();
      voyagerPlannedLine.geometry = new THREE.BufferGeometry().setFromPoints(voyagerCurve.getPoints(140));
      voyagerPlannedLine.visible = true;
      voyagerFlownLine.visible = true;
      voyagerGroup.visible = true;

      controls.target.set(35, 10, 0);
      camera.position.set(10, 65, 130);

      showBanner(
        '🛸 보이저 1호 태양계 탈출 (그랜드 투어)',
        '1977년 출발한 보이저 1호가 목성과 토성의 중력 도움(스윙바이)을 받아 태양계 평면 위로 35° 꺾여 성간 우주로 날아가는 실제 경로예요!',
        true
      );
    } else if (eventType === 'day-night') {
      savedSpeedMultiplier = state.speedMultiplier;
      savedRealTimeMode = state.realTimeMode;
      state.isPlaying = true;
      alignBodyToWorldX(earthEntry, 0);
      // 한국(경도 127도) 기준 동쪽 일출 직전에 맞추기
      earthEntry.mesh.rotation.y = Math.PI * 0.42 - THREE.MathUtils.degToRad(activeCountry.lon);
      personMarker.visible = true;
      eventCountriesGroupEl?.classList.remove('hidden');
      currentCountryBtnEl?.classList.remove('hidden');

      const earthPos = getBodyWorldPos('earth');
      controls.target.copy(earthPos);
      camera.position.copy(earthPos).add(new THREE.Vector3(-0.95, 0.55, 1.35));

      showBanner(
        '🌅 나라별 해가 뜨고 지는 이유',
        '나라를 바꾸면 지구 반대편의 낮·밤 시차와 북반구·남반구의 다른 하늘을 바로 비교할 수 있어요! "🌍 지구 시점"을 눌러보세요!'
      );
    }

    syncPlayPauseBtn();
    setEarthViewpoint(true);
  }

  function exitEvent() {
    if (!activeEvent) return;
    activeEvent = null;
    restoreSolarSystemState();
    bannerEl.classList.add('hidden');
    state.isPlaying = savedPlayState;
    syncPlayPauseBtn();
    state.speedMultiplier = savedSpeedMultiplier;
    state.realTimeMode = savedRealTimeMode;
    if (savedScaleMode !== state.scaleMode) {
      applyScaleMode(savedScaleMode);
    } else {
      resetOverviewCamera();
    }
  }

  function updateComet(dt) {
    if (!cometActive || !cometGroup.visible) return;
    if (state.isPlaying) {
      const kepler = 1 / Math.max(0.3, 1 - COMET_E * Math.cos(cometAngle));
      cometAngle += dt * 0.25 * state.speedMultiplier * kepler;
    }

    const progress = THREE.MathUtils.clamp(
      (cometAngle - COMET_START_ANGLE) / (COMET_END_ANGLE - COMET_START_ANGLE),
      0,
      1
    );
    if (activeEvent === 'comet') {
      progressBar.style.width = `${progress * 100}%`;
    }

    if (cometAngle >= COMET_END_ANGLE) {
      cometActive = false;
      cometGroup.visible = false;
      cometOrbitLine.visible = false;
      if (activeEvent === 'comet') {
        titleEl.textContent = '☄️ 혜성이 멀리 날아갔어요!';
        descEl.textContent =
          '혜성이 태양을 한 번 스쳐 지나가며 긴 꼬리를 보여주고 다시 깊은 우주로 떠났어요!';
      }
      return;
    }

    cometGroup.position.set(
      (Math.cos(cometAngle) - COMET_E) * COMET_A,
      0,
      Math.sin(cometAngle) * COMET_B
    );
    cometGroup.updateMatrixWorld();

    // Point tail directly away from Sun (0, 0, 0)
    const worldPos = new THREE.Vector3();
    cometGroup.getWorldPosition(worldPos);
    const distToSun = Math.max(worldPos.length(), 8);
    const awayTarget = worldPos.clone().multiplyScalar(2);
    cometGroup.lookAt(awayTarget);

    // Tail grows longer closer to Sun
    const tailScale = THREE.MathUtils.clamp(22 / distToSun, 0.45, 2.2);
    cometTail.scale.set(1, 1, tailScale);
    tailMat.opacity = THREE.MathUtils.clamp(12 / distToSun, 0.2, 0.65);

    if (activeEvent === 'comet') {
      if (earthViewpoint) {
        const earthPos = getBodyWorldPos('earth');
        const dir = worldPos.clone().sub(earthPos).normalize();
        camera.position.copy(earthPos);
        controls.target.copy(earthPos).addScaledVector(dir, 0.35);
      }
    }
  }

  function updateMeteors(dt) {
    if ((activeEvent === 'comet' && cometActive) || state.earthSkyMode) {
      meteorSpawnTimer -= dt;
      if (meteorSpawnTimer <= 0) {
        spawnMeteor();
        meteorSpawnTimer = activeEvent === 'comet' ? 0.35 + Math.random() * 0.45 : 1.5 + Math.random() * 2.0;
      }
    }
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.life += dt;
      m.line.position.addScaledVector(m.vel, dt);
      m.line.material.opacity = Math.max(0, 1 - m.life / m.maxLife);
      if (m.life >= m.maxLife) {
        scene.remove(m.line);
        m.line.geometry.dispose();
        m.line.material.dispose();
        meteors.splice(i, 1);
      }
    }
  }

  function updateProbeMission(dt) {
    if (!missionData) return;
    const isMoon = missionData.type === 'moon';
    const targetId = isMoon ? 'moon' : 'mars';
    const earthEntry = bodyEntries.get('earth');
    const targetEntry = bodyEntries.get(targetId);
    const earthPos = getBodyWorldPos('earth', tempVec);
    const targetPos = getBodyWorldPos(targetId, tempVec2);

    // Move camera along with Earth (without locking angle/zoom) during moon mission
    if (isMoon && !earthViewpoint) {
      if (hasPrevEarthForProbe) {
        const delta = earthPos.clone().sub(prevEarthPosForProbe);
        camera.position.add(delta);
        controls.target.add(delta);
      }
      prevEarthPosForProbe.copy(earthPos);
      hasPrevEarthForProbe = true;
    }

    // Phase 1: Wait in real time while planets orbit into the optimal launch window
    if (missionData.phase === 'waiting-window') {
      if (isMoon) {
        const normMoon = ((targetEntry.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        if (normMoon >= 0.1 && normMoon <= 0.55) {
          state.speedMultiplier = 0.5;
          const duration = missionData.duration;
          let simMoonAngle = targetEntry.angle;
          const me = targetEntry.data.eccentricity || 0;
          const steps = 120;
          const stepDt = duration / steps;
          for (let i = 0; i < steps; i++) {
            const kf = 1 / Math.max(0.4, 1 - me * Math.cos(simMoonAngle));
            simMoonAngle += targetEntry.data.orbitSpeed * stepDt * 0.25 * 0.5 * kf;
          }
          const mDist = targetEntry.data.kidDistance;
          const mB = Math.sqrt(1 - me * me);
          missionData.arrivalLocal = new THREE.Vector3(
            (Math.cos(simMoonAngle) - me) * mDist,
            0,
            Math.sin(simMoonAngle) * mDist * mB
          );
          missionData.startAngle = targetEntry.angle;
          missionData.endAngle = simMoonAngle;
          missionData.targetRadius = mDist;
          missionData.phase = 'flying';

          probeGroup.visible = true;
          trailLine.visible = true;
          flownLine.visible = true;
          beaconGroup.visible = true;
          titleEl.textContent = '🚀 달 탐사선 발사! (공전 중 랑데부)';
        }
        return;
      } else {
        const eAng = Math.atan2(earthPos.z, earthPos.x);
        const mAng = Math.atan2(targetPos.z, targetPos.x);
        const diff = Math.atan2(Math.sin(mAng - eAng), Math.cos(mAng - eAng));
        // Optimal Hohmann-like launch window: Mars slightly behind Earth (-0.38 to -0.14 rad)
        if (diff >= -0.38 && diff <= -0.14) {
          state.speedMultiplier = 1;
          const duration = missionData.duration;
          let simMarsAngle = targetEntry.angle;
          const me = targetEntry.data.eccentricity || 0;
          const steps = 120;
          const stepDt = duration / steps;
          for (let i = 0; i < steps; i++) {
            const mkf = 1 / Math.max(0.4, 1 - me * Math.cos(simMarsAngle));
            simMarsAngle += targetEntry.data.orbitSpeed * stepDt * 0.25 * 1 * mkf;
          }
          const mDist = targetEntry.data.kidDistance;
          const mB = Math.sqrt(1 - me * me);
          const arrivalWorld = new THREE.Vector3(
            (Math.cos(simMarsAngle) - me) * mDist,
            0,
            Math.sin(simMarsAngle) * mDist * mB
          );
          let endAng = Math.atan2(arrivalWorld.z, arrivalWorld.x);
          // Ensure forward counter-clockwise wrap from eAng to endAng
          while (endAng < eAng) endAng += Math.PI * 2;

          const startR = earthPos.length();
          const endR = arrivalWorld.length();
          const plannedPts = [];
          for (let i = 0; i <= 80; i++) {
            const u = i / 80;
            const r = THREE.MathUtils.lerp(startR, endR, u);
            const ang = THREE.MathUtils.lerp(eAng, endAng, u);
            plannedPts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(u * Math.PI) * 2.5, Math.sin(ang) * r));
          }
          trailLine.geometry.dispose();
          trailLine.geometry = new THREE.BufferGeometry().setFromPoints(plannedPts);
          beaconGroup.position.copy(arrivalWorld);

          missionData.startR = startR;
          missionData.endR = endR;
          missionData.startAng = eAng;
          missionData.endAng = endAng;
          missionData.arrivalWorld = arrivalWorld;
          missionData.phase = 'flying';

          probeGroup.visible = true;
          trailLine.visible = true;
          flownLine.visible = true;
          beaconGroup.visible = true;
          titleEl.textContent = '🛰️ 화성 탐사선 발사! (호만 전이 궤도)';
        }
        return;
      }
    }

    if (isMoon) {
      // Update predicted rendezvous beacon in Earth's moving frame
      const predictedMoonWorld = earthPos.clone().add(missionData.arrivalLocal);
      beaconGroup.position.copy(predictedMoonWorld);

      // Update planned curved spiral path in Earth's moving frame
      const plannedPts = [];
      for (let i = 0; i <= 50; i++) {
        const u = i / 50;
        const r = THREE.MathUtils.lerp(1.35, missionData.targetRadius, u);
        const ang = THREE.MathUtils.lerp(missionData.startAngle, missionData.endAngle, u);
        plannedPts.push(
          earthPos.clone().add(new THREE.Vector3(Math.cos(ang) * r, Math.sin(u * Math.PI) * 1.1, Math.sin(ang) * r))
        );
      }
      trailLine.geometry.dispose();
      trailLine.geometry = new THREE.BufferGeometry().setFromPoints(plannedPts);
    }

    beaconRing.rotation.z += dt * 1.8;

    if (missionProgress < 1) {
      missionProgress = Math.min(1, missionProgress + dt / missionData.duration);
      progressBar.style.width = `${Math.round(missionProgress * 100)}%`;

      const getPosAt = (u) => {
        if (isMoon) {
          const r = THREE.MathUtils.lerp(1.35, missionData.targetRadius, u);
          const ang = THREE.MathUtils.lerp(missionData.startAngle, missionData.endAngle, u);
          return earthPos
            .clone()
            .add(new THREE.Vector3(Math.cos(ang) * r, Math.sin(u * Math.PI) * 1.1, Math.sin(ang) * r));
        }
        const r = THREE.MathUtils.lerp(missionData.startR, missionData.endR, u);
        const ang = THREE.MathUtils.lerp(missionData.startAng, missionData.endAng, u);
        return new THREE.Vector3(Math.cos(ang) * r, Math.sin(u * Math.PI) * 2.5, Math.sin(ang) * r);
      };

      const pos = getPosAt(missionProgress);
      const nextPos = getPosAt(Math.min(1, missionProgress + 0.02));
      probeGroup.position.copy(pos);
      probeGroup.lookAt(nextPos);
      probeFlame.visible = true;
      probeFlame.scale.z = 0.8 + Math.random() * 0.4;

      flownPoints.push(pos.clone());
      if (flownPoints.length > 1) {
        flownLine.geometry.dispose();
        flownLine.geometry = new THREE.BufferGeometry().setFromPoints(flownPoints);
      }

      if (missionProgress < 0.35) {
        descEl.textContent = isMoon
          ? '🚀 1단계: 지구도 달도 계속 도는 중! 달이 앞으로 올 미래 위치(노란 원)를 향해 출발했어요!'
          : '🛰️ 1단계: 발사 창 포착! 지구가 안쪽에서 더 빨리 돌고, 탐사선은 둥근 호만 궤도로 날아가요!';
      } else if (missionProgress < 0.85) {
        descEl.textContent = isMoon
          ? '🌀 2단계: 지구가 움직이는 동안 달의 공전 궤도를 따라 휘어지며 접근 중이에요!'
          : '🌀 2단계: 우주선이 태양 주위를 크게 휘어 돌며 바깥쪽 화성 궤도로 다가가고 있어요!';
      } else {
        descEl.textContent = isMoon
          ? '🎯 3단계: 움직이던 달과 탐사선이 약속한 미래 위치에서 딱 만났어요!'
          : '🎯 3단계: 공전하던 화성이 드디어 노란 원에 도착! 탐사선과 랑데부 성공!';
      }

      if (earthViewpoint) {
        const dir = pos.clone().sub(earthPos).normalize();
        camera.position.copy(earthPos);
        controls.target.copy(earthPos).addScaledVector(dir, 0.35);
      }
    } else {
      // Orbit around destination while destination continues orbiting!
      beaconGroup.visible = false;
      missionOrbitAngle += dt * 1.4;
      const orbitR = isMoon ? 0.85 : 1.75;
      const pos = targetPos
        .clone()
        .add(new THREE.Vector3(Math.cos(missionOrbitAngle) * orbitR, 0.25, Math.sin(missionOrbitAngle) * orbitR));
      probeGroup.position.copy(pos);
      probeGroup.lookAt(targetPos);
      probeFlame.visible = false;
      descEl.textContent = isMoon
        ? '🎉 달 랑데부 성공! 계속 공전하는 달 주위를 탐사선이 함께 돌고 있어요!'
        : '🎉 화성 랑데부 성공! 계속 공전하는 화성 주위를 탐사선이 함께 돌며 탐사하고 있어요!';
      if (earthViewpoint) {
        const dir = targetPos.clone().sub(earthPos).normalize();
        camera.position.copy(earthPos);
        controls.target.copy(earthPos).addScaledVector(dir, 0.35);
      }
    }
  }

  function updateVoyager(dt) {
    if (!voyagerCurve) return;
    const duration = 18;
    if (voyagerProgress < 1) {
      voyagerProgress = Math.min(1, voyagerProgress + dt / duration);
      progressBar.style.width = `${Math.round(voyagerProgress * 100)}%`;

      const pos = voyagerCurve.getPointAt(voyagerProgress);
      const nextPos = voyagerCurve.getPointAt(Math.min(1, voyagerProgress + 0.01));
      voyagerGroup.position.copy(pos);
      voyagerGroup.lookAt(nextPos);

      voyagerFlownPts.push(pos.clone());
      if (voyagerFlownPts.length > 1) {
        voyagerFlownLine.geometry.dispose();
        voyagerFlownLine.geometry = new THREE.BufferGeometry().setFromPoints(voyagerFlownPts);
      }

      if (voyagerProgress < 0.24) {
        descEl.textContent =
          '🛸 1단계: 지구 출발! 거대한 목성의 중력을 이용해 속도를 높일 거예요(스윙바이).';
      } else if (voyagerProgress < 0.48) {
        descEl.textContent =
          '⚡ 2단계: 목성 스윙바이 성공! 로켓 연료 없이도 목성의 힘으로 엄청나게 빨라져서 토성으로 날아가요!';
      } else if (voyagerProgress < 0.72) {
        descEl.textContent =
          '🪐 3단계: 토성 스윙바이 통과! 태양계 평면 위쪽(35° 각도)으로 방향을 틀어 위로 솟아오르고 있어요!';
      } else {
        descEl.textContent =
          '🌌 4단계: 해왕성 너머 태양계 경계 돌파! 보이저 1호에는 지구의 음악과 인사를 담은 "골든 레코드"가 실려 있어요!';
      }
    } else {
      descEl.textContent =
        '✨ 성간 우주 비행 중! 지금도 초속 17km의 엄청난 속도로 태양계 밖 끝없는 우주를 날아가고 있답니다!';
    }

    if (earthViewpoint) {
      const earthPos = getBodyWorldPos('earth', tempVec);
      const dir = voyagerGroup.position.clone().sub(earthPos).normalize();
      camera.position.copy(earthPos);
      controls.target.copy(earthPos).addScaledVector(dir, 0.35);
    }
  }

  function updateDayNight() {
    const earthEntry = bodyEntries.get('earth');
    if (!earthEntry) return;
    const earthPos = getBodyWorldPos('earth', tempVec);
    const personWorld = new THREE.Vector3();
    personMarker.getWorldPosition(personWorld);

    // Local surface normal (Up) and direction to Sun
    const normal = personWorld.clone().sub(earthPos).normalize();
    const toSun = earthPos.clone().negate().normalize();
    const sunElevation = normal.dot(toSun); // +1: 정오, 0: 일출/일몰, -1: 한밤중

    // Determine morning vs evening using cross product with Earth's tilted north pole
    const north = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(earthEntry.tiltGroup.quaternion)
      .normalize();
    const eastDir = new THREE.Vector3().crossVectors(north, normal).normalize();
    const southDir = new THREE.Vector3().crossVectors(eastDir, normal).normalize();
    const isMorningSide = eastDir.dot(toSun) > 0;
    const countryPrefix = `${activeCountry.emoji} ${activeCountry.name}`;

    if (sunElevation > 0.25) {
      titleEl.textContent = `${countryPrefix} — ☀️ 낮`;
      descEl.textContent = earthViewpoint
        ? getCountrySkyHint(activeCountry)
        : `${activeCountry.name}의 노란 사람이 햇빛을 정면으로 받고 있어요. 지금 이곳은 환한 낮이에요!`;
    } else if (sunElevation > -0.15) {
      if (isMorningSide) {
        titleEl.textContent = `${countryPrefix} — 🌅 아침 (일출)`;
        descEl.textContent =
          '동쪽 지평선 위로 태양이 떠오르고 있어요! 다른 나라 국기를 눌러 같은 시각 다른 나라가 낮인지 밤인지 비교해 보세요.';
      } else {
        titleEl.textContent = `${countryPrefix} — 🌇 저녁 (일몰)`;
        descEl.textContent =
          '서쪽 지평선 아래로 태양이 지고 있어요! 곧 별이 반짝이는 밤이 찾아옵니다.';
      }
    } else {
      titleEl.textContent = `${countryPrefix} — 🌙 밤`;
      descEl.textContent = earthViewpoint
        ? getCountrySkyHint(activeCountry)
        : `${activeCountry.name}이(가) 지구의 어두운 그림자 쪽으로 들어갔어요. 지금 이곳은 별이 빛나는 밤이에요!`;
    }

    if (earthViewpoint) {
      horizonGroup.visible = true;
      compassLabels.forEach((l) => (l.visible = true));
      horizonGroup.position.copy(earthPos);
      horizonBasis.makeBasis(eastDir, normal, southDir);
      horizonGroup.quaternion.setFromRotationMatrix(horizonBasis);

      // Subtle blue sky tint during daytime, transparent at night so stars shine
      dayNightSkyTint.material.opacity = THREE.MathUtils.clamp((sunElevation + 0.1) * 0.45, 0, 0.42);
      if (sunElevation > 0.25) {
        dayNightSkyTint.material.color.setHex(0x38bdf8); // 낮 하늘빛
        horizonGround.material.color.setHex(0xf0fdf4); // 밝고 화사한 풀밭
      } else if (sunElevation > -0.15) {
        dayNightSkyTint.material.color.setHex(0xf97316); // 노을빛
        horizonGround.material.color.setHex(0xfed7aa); // 따뜻한 노을빛 풀밭
      } else {
        dayNightSkyTint.material.color.setHex(0x38bdf8);
        horizonGround.material.color.setHex(0x64748b); // 차분한 달빛 아래 풀밭
      }

      // Keep camera attached to rotating ground (not chasing the Sun) so East->South->West motion is clear
      if (hasPrevNormalForDayNight) {
        const spinQuat = new THREE.Quaternion().setFromUnitVectors(prevNormalForDayNight, normal);
        const lookVec = controls.target.clone().sub(camera.position).applyQuaternion(spinQuat);
        camera.up.copy(normal);
        camera.position.copy(earthPos);
        controls.target.copy(earthPos).add(lookVec);
      }
      prevNormalForDayNight.copy(normal);
      hasPrevNormalForDayNight = true;
    } else {
      horizonGroup.visible = false;
      compassLabels.forEach((l) => (l.visible = false));
    }
  }

  function update(dt) {
    updateComet(dt);
    updateMeteors(dt);
    if (activeEvent === 'moon-probe' || activeEvent === 'mars-probe') {
      updateProbeMission(dt);
    } else if (activeEvent === 'voyager-1') {
      updateVoyager(dt);
    } else if (activeEvent === 'day-night') {
      updateDayNight();
    }
  }

  return {
    startEvent,
    exitEvent,
    toggleEarthViewpoint,
    setEarthViewpoint,
    selectCountryById: (id) => {
      const c = COUNTRIES.find((item) => item.id === id);
      if (c) {
        positionPersonForCountry(c);
        if (activeEvent === 'day-night' && earthViewpoint) {
          applyEarthViewCamera();
        }
      }
    },
    selectMoonPhase,
    getShareState: () => ({
      activeEvent,
      earthViewpoint,
      countryId: activeCountry?.id || 'kr',
      moonPhaseId: activeMoonPhase?.id || 'waxing-crescent'
    }),
    update,
    isActive: () => Boolean(activeEvent)
  };
}
