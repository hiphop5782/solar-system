import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const METERS_PER_UNIT = 1;
const PLAZA_CLEAR_RADIUS = 130;

const LANDMARK_REAL_SIZE_M = {
  'seoul-tower': 1360,
  'tokyo-tower': 333,
  'paris-eiffel': 330,
  'ny-liberty': 93,
  'giza-pyramids': 140,
  'rome-colosseum': 189,
  'agra-tajmahal': 110,
  'sydney-opera': 183,
  'london-bigben': 135,
  'peru-machupicchu': 180,
  'rio-christ': 60,
  'dubai-burj': 828
};

const LANDMARK_EXTRA_CHUNKS = {
  'seoul-tower': [
    'namsan-west-baekbeom',
    'namsan-seoul-station',
    'city-sungnyemun-seosomun',
    'city-seoul-cityhall'
  ]
};

const CITY_FAST_SPOTS = {
  'seoul-tower': [
    { id: 'summit', label: '🗼 남산 정상', ox: 140, oy: 330, oz: 170, dx: 0, dy: 285, dz: 135, tx: 0, ty: 245, tz: 0 },
    { id: 'cable-low', label: '🚡 하부승강장', ox: -245, oy: 130, oz: -480, dx: -275, dy: 105, dz: -510, tx: -362, ty: 45, tz: -608 },
    { id: 'baekbeom', label: '🏛️ 백범·도서관', ox: -690, oy: 170, oz: -100, dx: -720, dy: 145, dz: -130, tx: -845, ty: 70, tz: -225 },
    { id: 'seoul-st', label: '🚉 서울역·7017', ox: -1270, oy: 115, oz: -390, dx: -1300, dy: 90, dz: -425, tx: -1490, ty: 15, tz: -545 },
    { id: 'sungnyemun', label: '🏯 숭례문', ox: -990, oy: 110, oz: -820, dx: -1020, dy: 85, dz: -850, tx: -1149, ty: 15, tz: -960 },
    { id: 'cityhall', label: '🏛️ 시청역·서울광장', ox: -720, oy: 140, oz: -1450, dx: -750, dy: 115, dz: -1480, tx: -920, ty: 25, tz: -1650 }
  ]
};

function createFacadeTexture(lit = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = lit ? '#1e293b' : '#cbd5e1';
  ctx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 16;
  const cellW = 512 / cols;
  const cellH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    // Concrete/spandrel floor band
    ctx.fillStyle = lit ? '#0f172a' : '#94a3b8';
    ctx.fillRect(0, r * cellH, 512, 5);
    for (let col = 0; col < cols; col++) {
      const x = col * cellW + 7;
      const y = r * cellH + 7;
      const w = cellW - 14;
      const h = cellH - 12;
      const warm = lit && ((r * 7 + col * 13) % 5 !== 0);
      ctx.fillStyle = warm ? '#fde68a' : lit ? '#0b1324' : '#475569';
      ctx.fillRect(x, y, w, h);
      // Window mullion & subtle reflection highlight
      ctx.fillStyle = lit ? '#334155' : '#cbd5e1';
      ctx.fillRect(x + w * 0.48, y, 2, h);
      if (!lit) {
        ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
        ctx.fillRect(x + 2, y + 2, w * 0.42, h * 0.45);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}

export function createCityDioramaController({ scene, camera, controls, ambientLight }) {
  let root = null;
  let skyMesh = null;
  let sunLight = null;
  let fillLight = null;
  let nightSpot = null;
  let groundMesh = null;
  let waterMesh = null;
  let landmarkGroup = null;
  let buildingsGroup = null;
  let roadsGroup = null;
  let propsGroup = null;
  let parksGroup = null;
  let buildingColliders = [];
  let active = false;
  let currentTimeMode = 'day';
  let droneSpeedScale = 1;
  let animTime = 0;
  let londonWheel = null;
  let torchFlame = null;
  let towerBeacon = null;
  let cableCars = [];
  let cableWaypoints = null;
  const cableSideOffset = new THREE.Vector3();

  function sampleCablePath(t, outVec) {
    if (!cableWaypoints || cableWaypoints.length < 2) return;
    const lastIdx = cableWaypoints.length - 1;
    const totalLen = cableWaypoints[lastIdx].cumLen || 1;
    const targetDist = THREE.MathUtils.clamp(t, 0, 1) * totalLen;
    for (let i = 0; i < lastIdx; i++) {
      const a = cableWaypoints[i];
      const b = cableWaypoints[i + 1];
      if (targetDist <= b.cumLen || i === lastIdx - 1) {
        const segLen = Math.max(0.001, b.cumLen - a.cumLen);
        const f = THREE.MathUtils.clamp((targetDist - a.cumLen) / segLen, 0, 1);
        outVec.lerpVectors(a.pos, b.pos, f);
        return;
      }
    }
  }
  let activeAbort = null;
  let loadSeq = 0;

  // Drone Flight Explorer state (1 Three.js unit = 1 meter)
  let walkMode = false;
  let currentLandmarkId = '';
  let currentLandmarkMeters = 120;
  let playerPos = new THREE.Vector3(0, 75, 195);
  const droneVel = new THREE.Vector3();
  let fpYaw = 0;
  let fpPitch = 0.08;
  let isPointerLooking = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  const downRaycaster = new THREE.Raycaster();
  const downRayOrigin = new THREE.Vector3();
  const downRayDir = new THREE.Vector3(0, -1, 0);
  const keysHeld = new Set();
  const touchMove = { forward: false, backward: false, left: false, right: false, up: false, down: false };
  const tempForward = new THREE.Vector3();
  const tempRight = new THREE.Vector3();
  const tempMove = new THREE.Vector3();

  const gltfLoader = new GLTFLoader();

  const dayFacadeTex = createFacadeTexture(false);
  const nightFacadeTex = createFacadeTexture(true);

  const buildingDayMat = new THREE.MeshStandardMaterial({
    map: dayFacadeTex,
    color: 0xe2e8f0,
    roughness: 0.72,
    metalness: 0.14
  });
  const buildingAltMat = new THREE.MeshStandardMaterial({
    map: dayFacadeTex,
    color: 0xb0c4de,
    roughness: 0.65,
    metalness: 0.22
  });
  const buildingGlassMat = new THREE.MeshStandardMaterial({
    map: dayFacadeTex,
    color: 0x7dd3fc,
    roughness: 0.25,
    metalness: 0.45
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.9,
    metalness: 0.08
  });
  const roadAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.92,
    side: THREE.DoubleSide
  });
  const parkMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.92,
    side: THREE.DoubleSide
  });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
  const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const treeLeafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 });

  function ensureInit() {
    if (root) return;
    root = new THREE.Group();
    root.visible = false;
    scene.add(root);

    const skyGeo = new THREE.SphereGeometry(6500, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.BackSide });
    skyMesh = new THREE.Mesh(skyGeo, skyMat);
    root.add(skyMesh);

    sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    sunLight.position.set(320, 480, 260);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 3200;
    sunLight.shadow.camera.left = -1650;
    sunLight.shadow.camera.right = 1650;
    sunLight.shadow.camera.top = 1450;
    sunLight.shadow.camera.bottom = -1450;
    sunLight.shadow.bias = -0.0005;
    root.add(sunLight);
    root.add(sunLight.target);

    fillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    fillLight.position.set(-240, 180, -220);
    root.add(fillLight);

    nightSpot = new THREE.PointLight(0xfbbf24, 0, 600, 1.2);
    nightSpot.position.set(0, 120, 0);
    root.add(nightSpot);

    groundMesh = new THREE.Mesh(
      new THREE.CircleGeometry(4800, 48),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92 })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.35;
    groundMesh.receiveShadow = true;
    root.add(groundMesh);

    waterMesh = new THREE.Mesh(
      new THREE.RingGeometry(80, 1500, 48),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.2, metalness: 0.35 })
    );
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0.02;
    waterMesh.visible = false;
    root.add(waterMesh);

    parksGroup = new THREE.Group();
    parksGroup.position.y = 0.08;
    root.add(parksGroup);

    roadsGroup = new THREE.Group();
    roadsGroup.position.y = 0.12;
    root.add(roadsGroup);

    buildingsGroup = new THREE.Group();
    root.add(buildingsGroup);

    propsGroup = new THREE.Group();
    root.add(propsGroup);

    landmarkGroup = new THREE.Group();
    root.add(landmarkGroup);
  }

  function sampleGroundHeight(x, z) {
    if (!root) return 0;
    downRayOrigin.set(x, 600, z);
    downRaycaster.set(downRayOrigin, downRayDir);
    const targets = landmarkGroup ? [landmarkGroup, groundMesh] : [groundMesh];
    const hits = downRaycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      if (hit.point.y <= playerPos.y + 8.0 && hit.point.y >= -25) {
        return hit.point.y;
      }
    }
    return 0;
  }

  function clearGroup(grp) {
    while (grp.children.length > 0) {
      const ch = grp.children[0];
      grp.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
    }
  }

  function buildLandmarkModel(id) {
    clearGroup(landmarkGroup);
    londonWheel = null;
    torchFlame = null;
    towerBeacon = null;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.75 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.6 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0x92400e,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.7
    });

    if (id === 'paris-eiffel') {
      const legGeo = new THREE.CylinderGeometry(0.14, 0.32, 3.2, 6);
      for (const [lx, lz, rx, rz] of [
        [-0.95, -0.95, 0.24, -0.24],
        [0.95, -0.95, 0.24, 0.24],
        [-0.95, 0.95, -0.24, -0.24],
        [0.95, 0.95, -0.24, 0.24]
      ]) {
        const leg = new THREE.Mesh(legGeo, goldMat);
        leg.position.set(lx, 1.5, lz);
        leg.rotation.set(rx, 0, rz);
        landmarkGroup.add(leg);
      }
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 1.7), goldMat);
      deck1.position.y = 2.8;
      const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.65, 3.0, 4), goldMat);
      mid.rotation.y = Math.PI / 4;
      mid.position.y = 4.3;
      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.2, 0.75), goldMat);
      deck2.position.y = 5.75;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.26, 3.2, 6), goldMat);
      spire.position.y = 7.35;
      landmarkGroup.add(deck1, mid, deck2, spire);
      return;
    }

    if (id === 'seoul-tower' || id === 'tokyo-tower') {
      const isTokyo = id === 'tokyo-tower';
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.4, 0.8, 8),
        new THREE.MeshStandardMaterial({ color: isTokyo ? 0xdc2626 : 0x475569, roughness: 0.7 })
      );
      base.position.y = 0.4;
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(isTokyo ? 0.16 : 0.26, isTokyo ? 0.85 : 0.34, 5.4, 12),
        new THREE.MeshStandardMaterial({ color: isTokyo ? 0xef4444 : 0xf1f5f9, roughness: 0.4 })
      );
      shaft.position.y = 3.3;
      const obs = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.65, 0.75, 16),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.65,
          roughness: 0.2
        })
      );
      obs.position.y = 6.1;
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 2.2, 8), stoneMat);
      ant.position.y = 7.5;
      towerBeacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      towerBeacon.position.y = 8.65;
      landmarkGroup.add(base, shaft, obs, ant, towerBeacon);
      return;
    }

    if (id === 'ny-liberty') {
      const island = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.4, 0.35, 10),
        new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.9 })
      );
      island.position.y = 0.17;
      const ped = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 2.4, 1.6),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 })
      );
      ped.position.y = 1.4;
      const copperMat = new THREE.MeshStandardMaterial({ color: 0x5eead4, roughness: 0.55 });
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.62, 2.6, 10), copperMat);
      robe.position.y = 3.9;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), copperMat);
      head.position.y = 5.4;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.4, 8), copperMat);
      arm.position.set(0.45, 5.4, 0);
      arm.rotation.z = -0.3;
      torchFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.42, 8),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      torchFlame.position.set(0.68, 6.22, 0);
      landmarkGroup.add(island, ped, robe, head, arm, torchFlame);
      return;
    }

    if (id === 'giza-pyramid') {
      const sandMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.92 });
      const pyrMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.85 });
      for (const [px, pz, r, h] of [
        [0, 0, 2.7, 3.2],
        [-3.6, -2.5, 2.1, 2.5],
        [3.4, 2.2, 1.3, 1.5]
      ]) {
        const p = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), pyrMat);
        p.rotation.y = Math.PI / 4;
        p.position.set(px, h / 2, pz);
        landmarkGroup.add(p);
      }
      // Sphinx
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 1.8), sandMat);
      body.position.set(2.4, 0.28, -2.2);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 10), sandMat);
      head.position.set(2.4, 0.72, -1.5);
      landmarkGroup.add(body, head);
      return;
    }

    if (id === 'rome-colosseum') {
      const travMat = new THREE.MeshStandardMaterial({ color: 0xe7d3b0, roughness: 0.85 });
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.5, 1.7, 28, 1, true), travMat);
      outer.material.side = THREE.DoubleSide;
      outer.position.y = 0.85;
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 1.2, 24, 1, true), travMat);
      inner.material.side = THREE.DoubleSide;
      inner.position.y = 0.6;
      const arena = new THREE.Mesh(
        new THREE.CircleGeometry(1.7, 24),
        new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.9 })
      );
      arena.rotation.x = -Math.PI / 2;
      arena.position.y = 0.05;
      landmarkGroup.add(outer, inner, arena);
      return;
    }

    if (id === 'agra-tajmahal') {
      const marble = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.45, 3.8), marble);
      plinth.position.y = 0.22;
      const main = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.6, 2.1), marble);
      main.position.y = 1.25;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 18, 14), marble);
      dome.scale.set(1, 1.25, 1);
      dome.position.y = 2.35;
      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.65, 6), goldMat);
      finial.position.y = 3.55;
      landmarkGroup.add(plinth, main, dome, finial);
      for (const [mx, mz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
        const min = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 2.4, 10), marble);
        min.position.set(mx, 1.4, mz);
        landmarkGroup.add(min);
      }
      const pool = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 3.6),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15 })
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(0, 0.03, 3.8);
      landmarkGroup.add(pool);
      return;
    }

    if (id === 'sydney-opera') {
      const shellMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, side: THREE.DoubleSide });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 2.6), stoneMat);
      deck.position.y = 0.18;
      landmarkGroup.add(deck);
      for (const [sx, sz, sScale, rot] of [
        [-1.1, 0, 1.1, 0.35],
        [-0.35, 0.15, 1.35, 0.3],
        [0.45, -0.1, 1.2, -0.3],
        [1.15, 0.1, 0.95, -0.35]
      ]) {
        const shell = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12, 0, Math.PI * 0.75, 0, Math.PI * 0.6), shellMat);
        shell.scale.set(0.75 * sScale, 1.35 * sScale, 0.9 * sScale);
        shell.position.set(sx, 0.35, sz);
        shell.rotation.z = rot;
        landmarkGroup.add(shell);
      }
      return;
    }

    if (id === 'rio-christ') {
      const mtn = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 3.2, 12),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 })
      );
      mtn.position.y = 1.6;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.9, 8), stoneMat);
      ped.position.y = 3.5;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 1.8, 10), stoneMat);
      body.position.y = 4.85;
      const arms = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.24), stoneMat);
      arms.position.y = 5.4;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), stoneMat);
      head.position.y = 5.9;
      landmarkGroup.add(mtn, ped, body, arms, head);
      return;
    }

    if (id === 'london-bigben') {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.4, 0.9), new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.7 }));
      tower.position.set(-1.5, 2.2, 0);
      const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.95, 16), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      clock.rotation.x = Math.PI / 2;
      clock.position.set(-1.5, 3.9, 0);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.5, 4), darkMetalMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(-1.5, 5.15, 0);
      landmarkGroup.add(tower, clock, roof);

      // London Eye
      londonWheel = new THREE.Group();
      londonWheel.position.set(2.0, 2.8, 0);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.08, 8, 32), stoneMat);
      londonWheel.add(rim);
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4.2, 4), darkMetalMat);
        spoke.rotation.z = ang;
        londonWheel.add(spoke);
        const pod = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.4 }));
        pod.position.set(Math.cos(ang) * 2.1, Math.sin(ang) * 2.1, 0);
        londonWheel.add(pod);
      }
      landmarkGroup.add(londonWheel);
      return;
    }

    // Generic plaza monument
    const mon = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.65, 3.2, 8), goldMat);
    mon.position.y = 1.6;
    landmarkGroup.add(mon);
  }

  function buildFallbackCityBlocks(groundType) {
    clearGroup(buildingsGroup);
    clearGroup(roadsGroup);
    clearGroup(parksGroup);
    clearGroup(propsGroup);
    buildingColliders = [];
    if (groundType === 'desert' || groundType === 'mountain') return;

    const ringCount = groundType === 'harbor' ? 14 : 28;
    const mats = [buildingDayMat, buildingAltMat, buildingGlassMat];
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + (i % 3) * 0.14;
      const dist = 145 + ((i * 58) % 280);
      const w = 16 + (i % 4) * 7.5;
      const d = 16 + ((i + 2) % 4) * 6.5;
      const h = 18 + ((i * 23) % 72);
      const wallMat = mats[i % mats.length];
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      mesh.position.set(bx, h / 2, bz);
      mesh.rotation.y = ang;
      buildingsGroup.add(mesh);
      const r = Math.max(w, d) * 0.55;
      buildingColliders.push({ minX: bx - r, maxX: bx + r, minZ: bz - r, maxZ: bz + r });
    }
  }

  function addTreeAt(x, z, scale = 1) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * scale, 0.36 * scale, 2.8 * scale, 6), treeTrunkMat);
    trunk.position.set(x, 1.4 * scale, z);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.9 * scale, 5.2 * scale, 7), treeLeafMat);
    crown.position.set(x, 4.6 * scale, z);
    propsGroup.add(trunk, crown);
  }

  function addLampAt(x, z) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.6, 6), lampPoleMat);
    pole.position.set(x, 2.3, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), lampBulbMat);
    bulb.position.set(x, 4.7, z);
    propsGroup.add(pole, bulb);
  }

  function buildRoadRibbon(pts, width) {
    if (pts.length < 2) return null;
    const positions = [];
    const indices = [];
    const hw = width / 2;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * hw;
      const nz = (dx / len) * hw;
      positions.push(p[0] + nx, 0, p[1] + nz, p[0] - nx, 0, p[1] - nz);
      if (i > 0) {
        const base = (i - 1) * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, roadAsphaltMat);
  }

  async function fetchAndBuildOsmCity(lat, lon) {
    if (activeAbort) activeAbort.abort();
    activeAbort = new AbortController();
    const timer = setTimeout(() => activeAbort.abort(), 6000);

    try {
      const q = `[out:json][timeout:5];(way["building"](around:420,${lat},${lon});way["highway"~"primary|secondary|tertiary|residential"](around:420,${lat},${lon});way["leisure"="park"](around:420,${lat},${lon}););out geom;`;
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: q,
        signal: activeAbort.signal
      });
      clearTimeout(timer);
      if (!res.ok) return;
      const data = await res.json();
      if (!active || !data?.elements?.length) return;

      const cosLat = Math.cos(THREE.MathUtils.degToRad(lat));
      const toLocalXZ = (pLat, pLon) => [
        ((pLon - lon) * 111320 * cosLat) / METERS_PER_UNIT,
        (-(pLat - lat) * 111320) / METERS_PER_UNIT
      ];

      let addedBuildings = 0;
      const newBuildings = [];
      const newColliders = [];
      const newRoads = [];
      const newParks = [];
      const lampPositions = [];
      const treePositions = [];
      const wallMats = [buildingDayMat, buildingAltMat, buildingGlassMat];

      const clearR = currentLandmarkId === 'seoul-tower' ? 680 : PLAZA_CLEAR_RADIUS;
      for (const el of data.elements) {
        if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;

        if (el.tags?.building && el.geometry.length >= 3 && addedBuildings < 260) {
          const pts = el.geometry.map((g) => toLocalXZ(g.lat, g.lon));
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const [x, z] of pts) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (z < minZ) minZ = z;
            if (z > maxZ) maxZ = z;
          }
          const cx = (minX + maxX) / 2;
          const cz = (minZ + maxZ) / 2;
          if (currentLandmarkId === 'seoul-tower' && cx >= -1900 && cx <= 680 && cz >= -1900 && cz <= 700) continue;
          if (Math.hypot(cx, cz) < clearR) continue;

          const shape = new THREE.Shape();
          pts.forEach(([x, z], idx) => {
            if (idx === 0) shape.moveTo(x, -z);
            else shape.lineTo(x, -z);
          });
          const levels = Number(el.tags['building:levels']) || (2 + (addedBuildings % 6));
          const height = THREE.MathUtils.clamp((levels * 3.4) / METERS_PER_UNIT, 6, 120);
          const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
          geo.rotateX(-Math.PI / 2);
          const wallMat = wallMats[addedBuildings % wallMats.length];
          const mesh = new THREE.Mesh(geo, [roofMat, wallMat]);
          newBuildings.push(mesh);
          newColliders.push({ minX, maxX, minZ, maxZ });
          addedBuildings++;
        } else if (el.tags?.highway) {
          const pts = el.geometry.map((g) => toLocalXZ(g.lat, g.lon));
          const hw = el.tags.highway === 'primary' ? 7.5 : el.tags.highway === 'secondary' ? 5.5 : 3.5;
          const ribbon = buildRoadRibbon(pts, hw);
          if (ribbon) newRoads.push(ribbon);
          if (lampPositions.length < 55 && pts.length >= 2) {
            const mid = pts[Math.floor(pts.length / 2)];
            if (Math.hypot(mid[0], mid[1]) > PLAZA_CLEAR_RADIUS + 8) {
              lampPositions.push([mid[0] + hw * 0.65, mid[1]]);
              if (treePositions.length < 70) {
                treePositions.push([mid[0] - hw * 0.75, mid[1]]);
              }
            }
          }
        } else if (el.tags?.leisure === 'park' && el.geometry.length >= 3 && newParks.length < 24) {
          const pts = el.geometry.map((g) => toLocalXZ(g.lat, g.lon));
          const shape = new THREE.Shape();
          pts.forEach(([x, z], idx) => {
            if (idx === 0) shape.moveTo(x, -z);
            else shape.lineTo(x, -z);
          });
          const geo = new THREE.ShapeGeometry(shape);
          geo.rotateX(-Math.PI / 2);
          newParks.push(new THREE.Mesh(geo, parkMat));
          if (treePositions.length < 90) {
            const p0 = pts[0];
            if (Math.hypot(p0[0], p0[1]) > PLAZA_CLEAR_RADIUS + 6) {
              treePositions.push(p0);
            }
          }
        }
      }

      if (!active) return;
      if (newBuildings.length > 0) {
        clearGroup(buildingsGroup);
        newBuildings.forEach((m) => {
          m.castShadow = true;
          m.receiveShadow = true;
          buildingsGroup.add(m);
        });
        buildingColliders = newColliders;
      }
      if (newRoads.length > 0) {
        clearGroup(roadsGroup);
        newRoads.forEach((r) => roadsGroup.add(r));
      }
      if (newParks.length > 0) {
        clearGroup(parksGroup);
        newParks.forEach((p) => parksGroup.add(p));
      }
      clearGroup(propsGroup);
      lampPositions.forEach(([lx, lz]) => addLampAt(lx, lz));
      treePositions.forEach(([tx, tz], idx) => addTreeAt(tx, tz, 0.85 + (idx % 3) * 0.2));
    } catch {
      clearTimeout(timer);
    }
  }

  function applyTimeLightingToLandmark(mode) {
    const isNight = mode === 'night';
    if (!landmarkGroup) return;
    landmarkGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        const mn = m.name || '';
        if (mn === 'TowerShaftGlow') {
          if (isNight) {
            m.emissive.setHex(0xec4899);
            m.emissiveIntensity = 2.1;
          } else {
            m.emissive.setHex(0x000000);
            m.emissiveIntensity = 0;
          }
        } else if (mn.startsWith('Neon') || mn === 'BeaconRed') {
          m.emissiveIntensity = isNight ? 4.2 : 0.35;
        } else if (mn === 'LobbyGlass' || mn === 'ObsGlass' || mn === 'MintGlass') {
          m.emissiveIntensity = isNight ? 1.5 : 0.12;
        } else if (mn.startsWith('CityBuilding') && mn !== 'CityBuildingRoof') {
          if (isNight) {
            m.emissive.setHex(0x1e293b);
            m.emissiveIntensity = 0.85;
          } else {
            m.emissive.setHex(0x000000);
            m.emissiveIntensity = 0;
          }
        }
      }
    });
  }

  function setTimeOfDay(mode) {
    const resolved = mode === 'night' ? 'night' : 'day';
    currentTimeMode = resolved;
    if (!root) return;
    if (resolved === 'day') {
      skyMesh.material.color.setHex(0x38bdf8);
      sunLight.color.setHex(0xfffbeb);
      sunLight.intensity = 1.85;
      sunLight.position.set(320 + sunLight.target.position.x, 480, 260);
      sunLight.castShadow = true;
      fillLight.intensity = 0.55;
      ambientLight.color.setHex(0xffffff);
      ambientLight.intensity = 0.72;
      nightSpot.intensity = 0;
      buildingDayMat.map = dayFacadeTex;
      buildingAltMat.map = dayFacadeTex;
      buildingGlassMat.map = dayFacadeTex;
      buildingDayMat.emissive.setHex(0x000000);
      buildingAltMat.emissive.setHex(0x000000);
      buildingGlassMat.emissive.setHex(0x000000);
      lampBulbMat.color.setHex(0x94a3b8);
      scene.fog = new THREE.FogExp2(0x7dd3fc, 0.00055);
      buildingDayMat.needsUpdate = true;
      buildingAltMat.needsUpdate = true;
      buildingGlassMat.needsUpdate = true;
    } else {
      skyMesh.material.color.setHex(0x040714);
      sunLight.color.setHex(0x60a5fa);
      sunLight.intensity = 0.35;
      sunLight.position.set(220 + sunLight.target.position.x, 340, -240);
      sunLight.castShadow = true;
      fillLight.intensity = 0.22;
      ambientLight.color.setHex(0x1e293b);
      ambientLight.intensity = 0.4;
      nightSpot.intensity = 3.8;
      buildingDayMat.map = nightFacadeTex;
      buildingAltMat.map = nightFacadeTex;
      buildingGlassMat.map = nightFacadeTex;
      buildingDayMat.emissive.setHex(0x3b2f0e);
      buildingAltMat.emissive.setHex(0x1e293b);
      buildingGlassMat.emissive.setHex(0x0c2d48);
      lampBulbMat.color.setHex(0xfef08a);
      scene.fog = new THREE.FogExp2(0x040714, 0.00085);
      buildingDayMat.needsUpdate = true;
      buildingAltMat.needsUpdate = true;
      buildingGlassMat.needsUpdate = true;
    }
    applyTimeLightingToLandmark(resolved);
  }

  function tryLoadGlbLandmark(id, seq) {
    gltfLoader.load(
      `./src/assets/models/${id}.glb?v=110`,
      (gltf) => {
        if (!active || seq !== loadSeq) return;
        clearGroup(landmarkGroup);
        londonWheel = null;
        torchFlame = null;
        towerBeacon = null;
        cableCars = [];
        cableWaypoints = null;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const targetM = LANDMARK_REAL_SIZE_M[id] || 110;
        const scale = targetM / maxDim;
        landmarkGroup.scale.setScalar(1);
        model.scale.setScalar(scale);
        box.setFromObject(model);
        const center = new THREE.Vector3();
        box.getCenter(center);
        model.position.set(-center.x, -box.min.y, -center.z);
        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        landmarkGroup.add(model);
        applyTimeLightingToLandmark(currentTimeMode);

        // Load adjacent corridor terrain chunks aligned to the exact same origin & scale
        const extraChunks = LANDMARK_EXTRA_CHUNKS[id];
        if (extraChunks && extraChunks.length > 0) {
          extraChunks.forEach((chunkId) => {
            gltfLoader.load(`./src/assets/models/${chunkId}.glb?v=110`, (cGltf) => {
              if (!active || seq !== loadSeq) return;
              const cModel = cGltf.scene;
              cModel.scale.copy(model.scale);
              cModel.position.copy(model.position);
              cModel.traverse((obj) => {
                if (obj.isMesh) {
                  obj.castShadow = true;
                  obj.receiveShadow = true;
                }
              });
              landmarkGroup.add(cModel);
              applyTimeLightingToLandmark(currentTimeMode);
            });
          });
        }

        const cars = [];
        for (let i = 0; i < 16; i++) {
          const c = model.getObjectByName(`CableCar_${i}`);
          if (!c) break;
          cars.push(c);
        }
        const wps = [];
        for (let i = 0; i < 6; i++) {
          const wp = model.getObjectByName(`CableCarWP_${i}`);
          if (!wp) break;
          const pos = wp.position.clone();
          const cumLen = i === 0 ? 0 : wps[i - 1].cumLen + pos.distanceTo(wps[i - 1].pos);
          wps.push({ pos, cumLen });
        }
        if (cars.length > 0 && wps.length >= 2) {
          cableCars = cars;
          cableWaypoints = wps;
          const dir = new THREE.Vector3().subVectors(wps[wps.length - 1].pos, wps[0].pos);
          dir.y = 0;
          if (dir.lengthSq() > 0.001) {
            dir.normalize();
            cableSideOffset.set(-dir.z, 0, dir.x).multiplyScalar(1.4);
          } else {
            cableSideOffset.set(1.4, 0, 0);
          }
        }
        if (walkMode) {
          playerPos.y = sampleGroundHeight(playerPos.x, playerPos.z);
        }
      },
      undefined,
      () => {
        // Keep procedural fallback if custom .glb is not yet placed in src/assets/models/
      }
    );
  }

  function applyOverviewCamera() {
    controls.enabled = true;
    camera.rotation.order = 'XYZ';
    const isRealNamsan = currentLandmarkId === 'seoul-tower';
    const d = isRealNamsan ? 480 : currentLandmarkMeters;
    controls.target.set(0, isRealNamsan ? 190 : d * 0.28, 0);
    camera.position.set(d * 0.85, isRealNamsan ? 330 : d * 0.52, d * 1.05);
    controls.minDistance = 8;
    controls.maxDistance = Math.max(480, d * 3.2);
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 1.0;
    controls.update();
  }

  function setWalkMode(enabled) {
    walkMode = enabled;
    keysHeld.clear();
    touchMove.forward = touchMove.backward = touchMove.left = touchMove.right = touchMove.up = touchMove.down = false;
    isPointerLooking = false;
    droneVel.set(0, 0, 0);
    if (!root) return;
    if (enabled) {
      controls.enabled = false;
      if (currentLandmarkId === 'seoul-tower') {
        playerPos.set(0, 295, 240);
        fpPitch = 0.08;
      } else {
        playerPos.set(0, Math.min(48, currentLandmarkMeters * 0.28), Math.min(130, currentLandmarkMeters * 0.72));
        fpPitch = 0.08;
      }
      const gY = sampleGroundHeight(playerPos.x, playerPos.z);
      if (playerPos.y < gY + 2.0) playerPos.y = gY + 2.0;
      fpYaw = 0;
      camera.rotation.order = 'YXZ';
      camera.rotation.set(fpPitch, fpYaw, 0);
      camera.position.copy(playerPos);
    } else {
      applyOverviewCamera();
    }
  }

  function onPointerDown(e) {
    if (!active || !walkMode) return;
    if (e.target && e.target.closest('button, .city-walk-pad, .globe-landmarks-bar, .drawer')) return;
    isPointerLooking = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  }

  function onPointerMove(e) {
    if (!active || !walkMode || !isPointerLooking) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    fpYaw -= dx * 0.0042;
    fpPitch = THREE.MathUtils.clamp(fpPitch - dy * 0.0042, -1.35, 1.42);
    camera.rotation.set(fpPitch, fpYaw, 0);
  }

  function onPointerUp() {
    if (isPointerLooking) {
      isPointerLooking = false;
      window.dispatchEvent(new Event('solar:state-change'));
    }
  }

  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  function onKeyDown(e) {
    if (!active) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (
      ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
    ) {
      e.preventDefault();
    }
    keysHeld.add(e.code);
  }

  function onKeyUp(e) {
    const had = keysHeld.delete(e.code);
    if (had && active) {
      window.dispatchEvent(new Event('solar:state-change'));
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => keysHeld.clear());

  function onWheel(e) {
    if (!active || !walkMode) return;
    e.preventDefault();
    const step = -Math.sign(e.deltaY) * 28.0 * droneSpeedScale;
    camera.getWorldDirection(tempForward);
    const nx = playerPos.x + tempForward.x * step;
    const nz = playerPos.z + tempForward.z * step;
    if (Math.hypot(nx, nz) <= 3600) {
      playerPos.x = nx;
      playerPos.z = nz;
    }
    const groundY = sampleGroundHeight(playerPos.x, playerPos.z);
    playerPos.y = THREE.MathUtils.clamp(playerPos.y + tempForward.y * step, groundY + 1.8, 750);
    camera.position.copy(playerPos);
    window.dispatchEvent(new Event('solar:state-change'));
  }

  window.addEventListener('wheel', onWheel, { passive: false });

  function teleportToSpot(spot) {
    if (!active || !spot) return;
    droneVel.set(0, 0, 0);
    if (walkMode) {
      playerPos.set(spot.dx, spot.dy, spot.dz);
      const dxL = spot.tx - spot.dx;
      const dyL = spot.ty - spot.dy;
      const dzL = spot.tz - spot.dz;
      fpYaw = Math.atan2(-dxL, -dzL);
      fpPitch = THREE.MathUtils.clamp(Math.atan2(dyL, Math.hypot(dxL, dzL)), -1.35, 1.35);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(fpPitch, fpYaw, 0);
      camera.position.copy(playerPos);
    } else {
      controls.target.set(spot.tx, spot.ty, spot.tz);
      camera.position.set(spot.ox, spot.oy, spot.oz);
      controls.update();
    }
    window.dispatchEvent(new Event('solar:state-change'));
  }

  function setTouchMove(dir, pressed) {
    if (dir in touchMove) touchMove[dir] = pressed;
  }

  function enter(landmark) {
    ensureInit();
    active = true;
    root.visible = true;
    walkMode = false;
    isPointerLooking = false;
    currentLandmarkId = landmark.id;
    currentLandmarkMeters = LANDMARK_REAL_SIZE_M[landmark.id] || 110;
    const seq = ++loadSeq;

    const gType = landmark.ground || 'city';
    waterMesh.visible = false;
    groundMesh.material.color.setHex(
      gType === 'desert' ? 0xd97706 : gType === 'garden' ? 0x15803d : gType === 'mountain' ? 0x166534 : 0x334155
    );

    groundMesh.position.y = landmark.id === 'seoul-tower' ? -19.0 : -0.35;
    sunLight.target.position.set(landmark.id === 'seoul-tower' ? -600 : 0, 0, landmark.id === 'seoul-tower' ? -550 : 0);
    sunLight.shadow.camera.updateProjectionMatrix();
    buildLandmarkModel(landmark.id);
    landmarkGroup.scale.setScalar(currentLandmarkMeters / 10);
    tryLoadGlbLandmark(landmark.id, seq);
    buildFallbackCityBlocks(gType);
    setTimeOfDay(currentTimeMode);

    applyOverviewCamera();

    fetchAndBuildOsmCity(landmark.lat, landmark.lon);
  }

  function exit() {
    if (!active) return;
    active = false;
    walkMode = false;
    isPointerLooking = false;
    keysHeld.clear();
    scene.fog = null;
    if (activeAbort) activeAbort.abort();
    if (root) root.visible = false;
    controls.enabled = true;
    camera.rotation.order = 'XYZ';
    controls.maxPolarAngle = Math.PI;
    controls.rotateSpeed = 0.85;
  }

  function update(dt) {
    if (!active) return;
    animTime += dt;
    if (londonWheel) {
      londonWheel.rotation.z -= dt * 0.14;
    }
    if (torchFlame) {
      torchFlame.scale.setScalar(1 + Math.sin(animTime * 9) * 0.14);
    }
    if (towerBeacon) {
      towerBeacon.scale.setScalar(0.85 + Math.sin(animTime * 4) * 0.3);
    }
    if (cableCars.length > 0 && cableWaypoints) {
      const half = Math.ceil(cableCars.length / 2);
      const basePhase = (animTime / 45.0) % 1.0;
      for (let i = 0; i < cableCars.length; i++) {
        const isReturn = i >= half;
        const laneIdx = isReturn ? i - half : i;
        const laneCount = isReturn ? cableCars.length - half : half;
        const u = (basePhase + laneIdx / Math.max(1, laneCount)) % 1.0;
        const t = isReturn ? 0.98 - u * 0.96 : 0.02 + u * 0.96;
        sampleCablePath(t, cableCars[i].position);
        cableCars[i].position.addScaledVector(cableSideOffset, isReturn ? -1 : 1);
      }
    }

    const fwd =
      (keysHeld.has('KeyW') || keysHeld.has('ArrowUp') || touchMove.forward ? 1 : 0) -
      (keysHeld.has('KeyS') || keysHeld.has('ArrowDown') || touchMove.backward ? 1 : 0);
    const strafe =
      (keysHeld.has('KeyD') || keysHeld.has('ArrowRight') || touchMove.right ? 1 : 0) -
      (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft') || touchMove.left ? 1 : 0);
    const vert =
      (keysHeld.has('Space') || keysHeld.has('KeyE') || touchMove.up ? 1 : 0) -
      (keysHeld.has('KeyC') || keysHeld.has('KeyQ') || keysHeld.has('ControlLeft') || touchMove.down ? 1 : 0);
    const turbo = keysHeld.has('ShiftLeft') || keysHeld.has('ShiftRight');

    if (walkMode) {
      const hSpeed = 28.0 * droneSpeedScale * (turbo ? 2.6 : 1.0);
      const vSpeed = 20.0 * droneSpeedScale * (turbo ? 2.2 : 1.0);

      tempMove.set(0, 0, 0);
      if (fwd !== 0 || strafe !== 0) {
        tempForward.set(-Math.sin(fpYaw), 0, -Math.cos(fpYaw)).normalize();
        tempRight.set(Math.cos(fpYaw), 0, -Math.sin(fpYaw)).normalize();
        tempMove.addScaledVector(tempForward, fwd).addScaledVector(tempRight, strafe).normalize().multiplyScalar(hSpeed);
      }
      tempMove.y = vert * vSpeed;

      const damp = Math.min(1, dt * 8.5);
      droneVel.lerp(tempMove, damp);

      const nx = playerPos.x + droneVel.x * dt;
      const nz = playerPos.z + droneVel.z * dt;
      if (Math.hypot(nx, nz) <= 3600) {
        playerPos.x = nx;
        playerPos.z = nz;
      }
      const groundY = sampleGroundHeight(playerPos.x, playerPos.z);
      playerPos.y = THREE.MathUtils.clamp(playerPos.y + droneVel.y * dt, groundY + 1.8, 750);
      if (playerPos.y <= groundY + 1.81 && droneVel.y < 0) droneVel.y = 0;

      camera.rotation.set(fpPitch, fpYaw, 0);
      camera.position.copy(playerPos);
    } else if (fwd !== 0 || strafe !== 0 || vert !== 0) {
      const oSpeed = 65.0 * droneSpeedScale * (turbo ? 2.5 : 1.0);
      const ovSpeed = 42.0 * droneSpeedScale * (turbo ? 2.2 : 1.0);
      camera.getWorldDirection(tempForward);
      tempForward.y = 0;
      if (tempForward.lengthSq() < 1e-6) tempForward.set(0, 0, -1);
      tempForward.normalize();
      tempRight.crossVectors(tempForward, new THREE.Vector3(0, 1, 0)).normalize();

      tempMove.set(0, 0, 0);
      if (fwd !== 0 || strafe !== 0) {
        tempMove.addScaledVector(tempForward, fwd).addScaledVector(tempRight, strafe).normalize().multiplyScalar(oSpeed * dt);
      }
      const ntx = controls.target.x + tempMove.x;
      const ntz = controls.target.z + tempMove.z;
      if (Math.hypot(ntx, ntz) <= 3600) {
        controls.target.x = ntx;
        controls.target.z = ntz;
        camera.position.x += tempMove.x;
        camera.position.z += tempMove.z;
      }
      if (vert !== 0) {
        const dy = vert * ovSpeed * dt;
        const nextCamY = THREE.MathUtils.clamp(camera.position.y + dy, -10, 1100);
        const appliedDy = nextCamY - camera.position.y;
        camera.position.y = nextCamY;
        controls.target.y += appliedDy;
      }
      controls.update();
    }
  }

  function getDroneShareState() {
    return {
      x: Math.round(playerPos.x * 100) / 100,
      y: Math.round(playerPos.y * 100) / 100,
      z: Math.round(playerPos.z * 100) / 100,
      yaw: Math.round(fpYaw * 1000) / 1000,
      pitch: Math.round(fpPitch * 1000) / 1000
    };
  }

  function restoreDronePose(x, y, z, yaw, pitch) {
    if (!root) return;
    walkMode = true;
    keysHeld.clear();
    touchMove.forward = touchMove.backward = touchMove.left = touchMove.right = touchMove.up = touchMove.down = false;
    isPointerLooking = false;
    droneVel.set(0, 0, 0);
    controls.enabled = false;
    playerPos.set(x, y, z);
    fpYaw = yaw;
    fpPitch = pitch;
    camera.rotation.order = 'YXZ';
    camera.rotation.set(fpPitch, fpYaw, 0);
    camera.position.copy(playerPos);
  }

  return {
    enter,
    exit,
    setTimeOfDay,
    setWalkMode,
    setTouchMove,
    update,
    getDroneShareState,
    restoreDronePose,
    teleportToSpot,
    getFastSpots: () => CITY_FAST_SPOTS[currentLandmarkId] || [],
    setDroneSpeedScale: (s) => {
      droneSpeedScale = [1, 3, 8].includes(s) ? s : 1;
    },
    getDroneSpeedScale: () => droneSpeedScale,
    isActive: () => active,
    isWalkMode: () => walkMode,
    getTimeOfDay: () => currentTimeMode
  };
}
