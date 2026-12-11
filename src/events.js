import * as THREE from 'three';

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

  let activeEvent = null;
  let earthViewpoint = false;
  let savedPlayState = true;
  let savedScaleMode = 'kid';
  let missionProgress = 0;
  let missionOrbitAngle = 0;

  // --- 1. Comet (혜성) ---
  const cometContainer = new THREE.Group();
  cometContainer.rotation.z = THREE.MathUtils.degToRad(18);
  cometContainer.rotation.y = THREE.MathUtils.degToRad(35);
  scene.add(cometContainer);

  const COMET_A = 44;
  const COMET_E = 0.68;
  const COMET_B = COMET_A * Math.sqrt(1 - COMET_E * COMET_E);
  let cometAngle = 0.35;

  // Comet orbit line
  const cometOrbitPts = [];
  for (let i = 0; i <= 160; i++) {
    const E = (i / 160) * Math.PI * 2;
    cometOrbitPts.push(
      new THREE.Vector3((Math.cos(E) - COMET_E) * COMET_A, 0, Math.sin(E) * COMET_B)
    );
  }
  const cometOrbitLine = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(cometOrbitPts),
    new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.22 })
  );
  cometOrbitLine.visible = false;
  cometContainer.add(cometOrbitLine);

  const cometGroup = new THREE.Group();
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

  // --- 3. Spacecraft Probe (달/화성 탐사선) ---
  const { group: probeGroup, flame: probeFlame } = buildProbeMesh();
  probeGroup.visible = false;
  scene.add(probeGroup);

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
    if (earthEntry.labelObj) earthEntry.labelObj.visible = visible && state.showLabels;
  }

  function applyEarthViewCamera() {
    const earthPos = getBodyWorldPos('earth');
    const moonEntry = bodyEntries.get('moon');
    let lookTarget = new THREE.Vector3(0, 0, 0);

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
    } else if (activeEvent === 'comet') {
      cometGroup.getWorldPosition(lookTarget);
    } else if (activeEvent === 'alignment') {
      lookTarget = getBodyWorldPos('jupiter');
    } else if (activeEvent === 'moon-probe' || activeEvent === 'mars-probe') {
      lookTarget = probeGroup.position.clone();
    }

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
    }
  }

  function setEarthViewpoint(enabled) {
    earthViewpoint = enabled;
    setEarthVisibility(!enabled);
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

  function restoreSolarSystemState() {
    earthViewpoint = false;
    setEarthVisibility(true);
    controls.minDistance = 0.4;
    controls.maxDistance = 12000;
    viewpointBtn.classList.remove('active');
    viewpointBtn.textContent = '🌍 지구 시점';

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

    const moonEntry = bodyEntries.get('moon');
    if (moonEntry) {
      const r = state.scaleMode === 'real' ? moonEntry.data.realRadius : moonEntry.data.kidRadius;
      moonEntry.mesh.scale.setScalar(r);
      moonEntry.mesh.material.emissive.setHex(0x000000);
      moonEntry.mesh.material.emissiveIntensity = 0;
    }

    cometOrbitLine.visible = false;
    probeGroup.visible = false;
    trailLine.visible = false;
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

    if (state.scaleMode !== 'kid') {
      applyScaleMode('kid');
    }

    const earthEntry = bodyEntries.get('earth');
    const moonEntry = bodyEntries.get('moon');

    if (eventType === 'solar-eclipse') {
      state.isPlaying = false;
      alignBodyToWorldX(earthEntry, 0);
      alignBodyToWorldX(moonEntry, Math.PI);

      const earthPos = getBodyWorldPos('earth');
      controls.target.copy(earthPos);
      // Camera on the sunlit side looking toward Earth's sunlit face with Moon casting its shadow
      camera.position.set(earthPos.x - 3.6, earthPos.y + 1.8, earthPos.z + 3.8);

      showBanner(
        '🌑 개기일식 체험',
        '태양 — 달 — 지구가 일직선으로 섰어요! 달이 햇빛을 가려서 지구 표면에 동그란 그림자가 생긴 걸 보세요!'
      );
    } else if (eventType === 'lunar-eclipse') {
      state.isPlaying = false;
      alignBodyToWorldX(earthEntry, 0);
      alignBodyToWorldX(moonEntry, 0);
      // Blood moon tint inside Earth's shadow
      moonEntry.mesh.material.emissive.setHex(0x8a1c0c);
      moonEntry.mesh.material.emissiveIntensity = 0.72;

      const earthPos = getBodyWorldPos('earth');
      controls.target.copy(earthPos).add(new THREE.Vector3(1.5, 0, 0));
      camera.position.set(earthPos.x + 5.5, earthPos.y + 2.8, earthPos.z + 6.5);

      showBanner(
        '🌕 개기월식 (블러드문)',
        '태양 — 지구 — 달 순서로 줄을 섰어요! 지구의 큰 그림자 속으로 들어간 달이 붉은 빛(블러드문)으로 변했어요!'
      );
    } else if (eventType === 'comet') {
      state.isPlaying = true;
      cometAngle = -0.7; // approaching perihelion near Sun
      cometOrbitLine.visible = true;
      updateComet(0);
      const cometWorld = new THREE.Vector3();
      cometGroup.getWorldPosition(cometWorld);
      controls.target.copy(cometWorld);
      camera.position.copy(cometWorld).add(new THREE.Vector3(10, 8, 16));

      showBanner(
        '☄️ 혜성과 별똥별 체험',
        '얼음 덩어리 혜성이 태양 가까이 날아오며 긴 꼬리를 만들었어요! 꼬리는 항상 태양의 반대쪽을 향하고, 하늘엔 별똥별이 떨어져요!'
      );
    } else if (eventType === 'alignment') {
      state.isPlaying = false;
      for (const entry of bodyEntries.values()) {
        if (entry.data.type === 'planet') {
          alignBodyToWorldX(entry);
        }
      }
      controls.target.set(42, 0, 0);
      camera.position.set(28, 32, 86);

      showBanner(
        '🪐 행성 일렬 정렬 (행성 직렬)',
        '태양계 8개 행성이 아주 드물게 한 줄로 나란히 줄을 섰어요! 수성부터 해왕성까지 차례대로 살펴보세요.'
      );
    } else if (eventType === 'moon-probe' || eventType === 'mars-probe') {
      state.isPlaying = false;
      missionProgress = 0;
      missionOrbitAngle = 0;
      probeGroup.visible = true;
      trailLine.visible = true;

      if (eventType === 'moon-probe') {
        showBanner(
          '🚀 달 탐사선 다누리 발사!',
          '지구에서 출발한 우주선이 달을 향해 날아가고 있어요!',
          true
        );
      } else {
        // Place Mars ahead of Earth for a clean curved trajectory
        alignBodyToWorldX(earthEntry, 0);
        const marsEntry = bodyEntries.get('mars');
        alignBodyToWorldX(marsEntry, 0.85);
        showBanner(
          '🛰️ 화성 탐사선 발사!',
          '지구에서 출발한 탐사선이 붉은 행성 화성을 향해 긴 우주 여행을 시작했어요!',
          true
        );
      }
    }
  }

  function exitEvent() {
    if (!activeEvent) return;
    activeEvent = null;
    restoreSolarSystemState();
    bannerEl.classList.add('hidden');
    state.isPlaying = savedPlayState;
    if (savedScaleMode !== state.scaleMode) {
      applyScaleMode(savedScaleMode);
    } else {
      resetOverviewCamera();
    }
  }

  function updateComet(dt) {
    if (state.isPlaying) {
      const kepler = 1 / Math.max(0.3, 1 - COMET_E * Math.cos(cometAngle));
      cometAngle += dt * 0.25 * state.speedMultiplier * kepler;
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
        controls.target.lerp(earthPos.clone().addScaledVector(dir, 0.35), 0.08);
      } else {
        controls.target.lerp(worldPos, 0.08);
      }
    }
  }

  function updateMeteors(dt) {
    if (activeEvent === 'comet' || state.earthSkyMode) {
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
    const isMoon = activeEvent === 'moon-probe';
    const targetId = isMoon ? 'moon' : 'mars';
    const duration = isMoon ? 8 : 12;

    const startPos = getBodyWorldPos('earth', tempVec);
    const endPos = getBodyWorldPos(targetId, tempVec2);

    // Curved transfer control point
    tempCtrl
      .addVectors(startPos, endPos)
      .multiplyScalar(0.5)
      .add(new THREE.Vector3(0, isMoon ? 2.2 : 7.5, isMoon ? 1.5 : -6));

    const curve = new THREE.QuadraticBezierCurve3(startPos.clone(), tempCtrl.clone(), endPos.clone());
    trailLine.geometry.dispose();
    trailLine.geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(64));

    if (missionProgress < 1) {
      missionProgress = Math.min(1, missionProgress + dt / duration);
      progressBar.style.width = `${Math.round(missionProgress * 100)}%`;

      const pos = curve.getPoint(missionProgress);
      const nextPos = curve.getPoint(Math.min(1, missionProgress + 0.02));
      probeGroup.position.copy(pos);
      probeGroup.lookAt(nextPos);
      probeFlame.visible = true;
      probeFlame.scale.z = 0.8 + Math.random() * 0.4;

      if (missionProgress < 0.35) {
        descEl.textContent = isMoon
          ? '🚀 1단계: 지구 대기권을 빠져나와 달을 향해 힘차게 날아가고 있어요!'
          : '🛰️ 1단계: 지구를 떠나 깊은 우주 속으로 날아가고 있어요!';
      } else if (missionProgress < 0.85) {
        descEl.textContent = isMoon
          ? '🌌 2단계: 캄캄한 우주 길을 따라 달에 점점 가까워지고 있어요!'
          : '🌌 2단계: 태양 주위 우주 고속도로를 달려 화성에 다가가고 있어요!';
      } else {
        descEl.textContent = isMoon
          ? '🌙 3단계: 속도를 줄이며 달 궤도에 진입하고 있어요!'
          : '🔴 3단계: 붉은 행성 화성이 눈앞에 보여요! 착륙 준비 중!';
      }

      if (earthViewpoint) {
        const dir = pos.clone().sub(startPos).normalize();
        camera.position.copy(startPos);
        controls.target.lerp(startPos.clone().addScaledVector(dir, 0.35), 0.12);
      } else {
        controls.target.lerp(pos, 0.12);
        const camOffset = isMoon ? new THREE.Vector3(1.8, 1.5, 3.2) : new THREE.Vector3(3.5, 3.2, 6.5);
        camera.position.lerp(pos.clone().add(camOffset), 0.08);
      }
    } else {
      // Orbit around destination!
      missionOrbitAngle += dt * 1.4;
      const orbitR = isMoon ? 0.85 : 1.75;
      const pos = endPos
        .clone()
        .add(new THREE.Vector3(Math.cos(missionOrbitAngle) * orbitR, 0.25, Math.sin(missionOrbitAngle) * orbitR));
      probeGroup.position.copy(pos);
      probeGroup.lookAt(endPos);
      probeFlame.visible = false;
      descEl.textContent = isMoon
        ? '🎉 달 도착! 다누리 탐사선이 달 주위를 돌며 지도를 그리고 있어요!'
        : '🎉 화성 도착! 탐사선이 붉은 모래 사막과 화산을 관찰하고 있어요!';
      if (earthViewpoint) {
        const dir = endPos.clone().sub(startPos).normalize();
        camera.position.copy(startPos);
        controls.target.lerp(startPos.clone().addScaledVector(dir, 0.35), 0.08);
      } else {
        controls.target.lerp(endPos, 0.08);
      }
    }
  }

  function update(dt) {
    updateComet(dt);
    updateMeteors(dt);
    if (activeEvent === 'moon-probe' || activeEvent === 'mars-probe') {
      updateProbeMission(dt);
    }
  }

  return {
    startEvent,
    exitEvent,
    toggleEarthViewpoint,
    update,
    isActive: () => Boolean(activeEvent)
  };
}
