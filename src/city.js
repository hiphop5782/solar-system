import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const METERS_PER_UNIT = 18;
const PLAZA_CLEAR_RADIUS = 5.2;
const ESRI_TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';

function createFacadeTexture(lit = false) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = lit ? '#1e293b' : '#cbd5e1';
  ctx.fillRect(0, 0, 128, 128);

  const cols = 4;
  const rows = 8;
  const padX = 6;
  const padY = 4;
  const w = (128 - padX * (cols + 1)) / cols;
  const h = (128 - padY * (rows + 1)) / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const warm = lit && ((r * 7 + col * 13) % 5 !== 0);
      ctx.fillStyle = warm ? '#fde68a' : lit ? '#0f172a' : '#64748b';
      ctx.fillRect(padX + col * (w + padX), padY + r * (h + padY), w, h);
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
  let satGroundGroup = null;
  let waterMesh = null;
  let landmarkGroup = null;
  let buildingsGroup = null;
  let roadsGroup = null;
  let propsGroup = null;
  let parksGroup = null;
  let buildingColliders = [];
  let active = false;
  let currentTimeMode = 'day';
  let animTime = 0;
  let londonWheel = null;
  let torchFlame = null;
  let towerBeacon = null;
  let activeAbort = null;
  let loadSeq = 0;

  // 3rd-person Character Explorer state
  let walkMode = false;
  let characterGroup = null;
  let charLimbs = null;
  let charMixer = null;
  let charVelY = 0;
  let charWalkPhase = 0;
  let charCustomTried = false;
  const keysHeld = new Set();
  const touchMove = { forward: false, backward: false, left: false, right: false };
  const tempForward = new THREE.Vector3();
  const tempRight = new THREE.Vector3();
  const tempMove = new THREE.Vector3();

  const gltfLoader = new GLTFLoader();
  const satTexLoader = new THREE.TextureLoader();
  satTexLoader.setCrossOrigin('anonymous');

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

    const skyGeo = new THREE.SphereGeometry(95, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.BackSide });
    skyMesh = new THREE.Mesh(skyGeo, skyMat);
    root.add(skyMesh);

    sunLight = new THREE.DirectionalLight(0xfffbeb, 1.6);
    sunLight.position.set(18, 28, 16);
    root.add(sunLight);

    fillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    fillLight.position.set(-16, 10, -14);
    root.add(fillLight);

    nightSpot = new THREE.PointLight(0xfbbf24, 0, 28, 1.5);
    nightSpot.position.set(0, 5.5, 0);
    root.add(nightSpot);

    groundMesh = new THREE.Mesh(
      new THREE.CircleGeometry(48, 48),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92 })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    root.add(groundMesh);

    satGroundGroup = new THREE.Group();
    satGroundGroup.position.y = 0.015;
    root.add(satGroundGroup);

    waterMesh = new THREE.Mesh(
      new THREE.RingGeometry(4.5, 48, 48),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.2, metalness: 0.35 })
    );
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0.01;
    waterMesh.visible = false;
    root.add(waterMesh);

    parksGroup = new THREE.Group();
    parksGroup.position.y = 0.02;
    root.add(parksGroup);

    roadsGroup = new THREE.Group();
    roadsGroup.position.y = 0.03;
    root.add(roadsGroup);

    buildingsGroup = new THREE.Group();
    root.add(buildingsGroup);

    propsGroup = new THREE.Group();
    root.add(propsGroup);

    landmarkGroup = new THREE.Group();
    root.add(landmarkGroup);

    initCharacter();
  }

  function initCharacter() {
    if (characterGroup) return;
    characterGroup = new THREE.Group();
    characterGroup.visible = false;
    characterGroup.position.set(0, 0, 4.4);
    root.add(characterGroup);

    const suitMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0x78350f, emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.6 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.2), suitMat);
    torso.position.y = 0.52;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.12), accentMat);
    pack.position.set(0, 0.54, 0.14);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), suitMat);
    head.position.y = 0.88;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), visorMat);
    visor.position.set(0, 0.89, -0.15);

    const armGeo = new THREE.BoxGeometry(0.1, 0.32, 0.1);
    armGeo.translate(0, -0.14, 0);
    const leftArm = new THREE.Mesh(armGeo, accentMat);
    leftArm.position.set(-0.22, 0.68, 0);
    const rightArm = new THREE.Mesh(armGeo, accentMat);
    rightArm.position.set(0.22, 0.68, 0);

    const legGeo = new THREE.BoxGeometry(0.12, 0.34, 0.12);
    legGeo.translate(0, -0.16, 0);
    const leftLeg = new THREE.Mesh(legGeo, suitMat);
    leftLeg.position.set(-0.09, 0.33, 0);
    const rightLeg = new THREE.Mesh(legGeo, suitMat);
    rightLeg.position.set(0.09, 0.33, 0);

    characterGroup.add(torso, pack, head, visor, leftArm, rightArm, leftLeg, rightLeg);
    charLimbs = { leftArm, rightArm, leftLeg, rightLeg };
  }

  function tryLoadCustomCharacter() {
    if (charCustomTried) return;
    charCustomTried = true;
    gltfLoader.load(
      './src/assets/models/character.glb',
      (gltf) => {
        if (!characterGroup) return;
        while (characterGroup.children.length > 0) {
          characterGroup.remove(characterGroup.children[0]);
        }
        charLimbs = null;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = 1.05 / Math.max(size.y, 0.001);
        model.scale.setScalar(scale);
        box.setFromObject(model);
        const center = new THREE.Vector3();
        box.getCenter(center);
        model.position.set(-center.x, -box.min.y, -center.z);
        model.rotation.y = Math.PI;
        characterGroup.add(model);
        if (gltf.animations && gltf.animations.length > 0) {
          charMixer = new THREE.AnimationMixer(model);
          charMixer.clipAction(gltf.animations[0]).play();
        }
      },
      undefined,
      () => {
        // Keep built-in astronaut explorer if src/assets/models/character.glb is not provided
      }
    );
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
      const dist = 4.8 + ((i * 3.7) % 14);
      const w = 0.8 + (i % 4) * 0.45;
      const d = 0.8 + ((i + 2) % 4) * 0.4;
      const h = 0.7 + ((i * 1.9) % 3.6);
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
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * scale, 0.05 * scale, 0.28 * scale, 6), treeTrunkMat);
    trunk.position.set(x, 0.14 * scale, z);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.18 * scale, 0.46 * scale, 7), treeLeafMat);
    crown.position.set(x, 0.44 * scale, z);
    propsGroup.add(trunk, crown);
  }

  function addLampAt(x, z) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.55, 6), lampPoleMat);
    pole.position.set(x, 0.275, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), lampBulbMat);
    bulb.position.set(x, 0.56, z);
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
          if (Math.hypot(cx, cz) < PLAZA_CLEAR_RADIUS) continue;

          const shape = new THREE.Shape();
          pts.forEach(([x, z], idx) => {
            if (idx === 0) shape.moveTo(x, -z);
            else shape.lineTo(x, -z);
          });
          const levels = Number(el.tags['building:levels']) || (2 + (addedBuildings % 6));
          const height = THREE.MathUtils.clamp((levels * 3.4) / METERS_PER_UNIT, 0.35, 6.2);
          const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
          geo.rotateX(-Math.PI / 2);
          const wallMat = wallMats[addedBuildings % wallMats.length];
          const mesh = new THREE.Mesh(geo, [roofMat, wallMat]);
          newBuildings.push(mesh);
          newColliders.push({ minX, maxX, minZ, maxZ });
          addedBuildings++;
        } else if (el.tags?.highway) {
          const pts = el.geometry.map((g) => toLocalXZ(g.lat, g.lon));
          const hw = el.tags.highway === 'primary' ? 0.46 : el.tags.highway === 'secondary' ? 0.34 : 0.22;
          const ribbon = buildRoadRibbon(pts, hw);
          if (ribbon) newRoads.push(ribbon);
          if (lampPositions.length < 55 && pts.length >= 2) {
            const mid = pts[Math.floor(pts.length / 2)];
            if (Math.hypot(mid[0], mid[1]) > PLAZA_CLEAR_RADIUS + 0.6) {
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
            if (Math.hypot(p0[0], p0[1]) > PLAZA_CLEAR_RADIUS + 0.5) {
              treePositions.push(p0);
            }
          }
        }
      }

      if (!active) return;
      if (newBuildings.length > 0) {
        clearGroup(buildingsGroup);
        newBuildings.forEach((m) => buildingsGroup.add(m));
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

  function setTimeOfDay(mode) {
    currentTimeMode = mode;
    if (!root) return;
    if (mode === 'day') {
      skyMesh.material.color.setHex(0x38bdf8);
      sunLight.color.setHex(0xfffbeb);
      sunLight.intensity = 1.6;
      sunLight.position.set(18, 28, 16);
      fillLight.intensity = 0.55;
      ambientLight.color.setHex(0xffffff);
      ambientLight.intensity = 0.75;
      nightSpot.intensity = 0;
      buildingDayMat.map = dayFacadeTex;
      buildingAltMat.map = dayFacadeTex;
      buildingGlassMat.map = dayFacadeTex;
      buildingDayMat.emissive.setHex(0x000000);
      buildingAltMat.emissive.setHex(0x000000);
      buildingGlassMat.emissive.setHex(0x000000);
      lampBulbMat.color.setHex(0x94a3b8);
      scene.fog = new THREE.FogExp2(0x7dd3fc, 0.012);
      buildingDayMat.needsUpdate = true;
      buildingAltMat.needsUpdate = true;
      buildingGlassMat.needsUpdate = true;
    } else if (mode === 'sunset') {
      skyMesh.material.color.setHex(0x9a3412);
      sunLight.color.setHex(0xfb923c);
      sunLight.intensity = 1.45;
      sunLight.position.set(-24, 7, 14);
      fillLight.intensity = 0.4;
      ambientLight.color.setHex(0xfdba74);
      ambientLight.intensity = 0.55;
      nightSpot.intensity = 1.2;
      buildingDayMat.map = dayFacadeTex;
      buildingAltMat.map = dayFacadeTex;
      buildingGlassMat.map = dayFacadeTex;
      buildingDayMat.emissive.setHex(0x1e1b4b);
      buildingAltMat.emissive.setHex(0x172554);
      buildingGlassMat.emissive.setHex(0x1e293b);
      lampBulbMat.color.setHex(0xfde047);
      scene.fog = new THREE.FogExp2(0x9a3412, 0.014);
      buildingDayMat.needsUpdate = true;
      buildingAltMat.needsUpdate = true;
      buildingGlassMat.needsUpdate = true;
    } else {
      skyMesh.material.color.setHex(0x050816);
      sunLight.color.setHex(0x60a5fa);
      sunLight.intensity = 0.45;
      sunLight.position.set(10, 20, -10);
      fillLight.intensity = 0.25;
      ambientLight.color.setHex(0x1e293b);
      ambientLight.intensity = 0.45;
      nightSpot.intensity = 3.2;
      buildingDayMat.map = nightFacadeTex;
      buildingAltMat.map = nightFacadeTex;
      buildingGlassMat.map = nightFacadeTex;
      buildingDayMat.emissive.setHex(0x3b2f0e);
      buildingAltMat.emissive.setHex(0x1e293b);
      buildingGlassMat.emissive.setHex(0x0c2d48);
      lampBulbMat.color.setHex(0xfef08a);
      scene.fog = new THREE.FogExp2(0x050816, 0.015);
      buildingDayMat.needsUpdate = true;
      buildingAltMat.needsUpdate = true;
      buildingGlassMat.needsUpdate = true;
    }
  }

  function buildSatelliteCityGround(lat, lon) {
    clearGroup(satGroundGroup);
    const z = 16;
    const n = 1 << z;
    const cosLat = Math.cos(THREE.MathUtils.degToRad(lat));
    const latR = THREE.MathUtils.degToRad(lat);
    const cx = Math.floor(((lon + 180) / 360) * n);
    const cy = Math.floor(((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n);

    const toLocalXZ = (pLat, pLon) => [
      ((pLon - lon) * 111320 * cosLat) / METERS_PER_UNIT,
      (-(pLat - lat) * 111320) / METERS_PER_UNIT
    ];

    for (let dy = -1; dy <= 1; dy++) {
      const ty = cy + dy;
      if (ty < 0 || ty >= n) continue;
      const latTop = THREE.MathUtils.radToDeg(Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty / n)))));
      const latBot = THREE.MathUtils.radToDeg(Math.atan(Math.sinh(Math.PI * (1 - 2 * ((ty + 1) / n)))));
      for (let dx = -1; dx <= 1; dx++) {
        const tx = ((cx + dx) % n + n) % n;
        const lonLeft = (tx / n) * 360 - 180;
        const lonRight = ((tx + 1) / n) * 360 - 180;
        const [x0, zTop] = toLocalXZ(latTop, lonLeft);
        const [x1, zBot] = toLocalXZ(latBot, lonRight);
        const w = Math.abs(x1 - x0);
        const h = Math.abs(zBot - zTop);
        const geo = new THREE.PlaneGeometry(w, h);
        geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set((x0 + x1) / 2, 0, (zTop + zBot) / 2);
        satGroundGroup.add(mesh);

        const tex = satTexLoader.load(`${ESRI_TILE_URL}/${z}/${ty}/${tx}`, () => {
          mat.map = tex;
          mat.opacity = 1;
          mat.needsUpdate = true;
        });
        tex.colorSpace = THREE.SRGBColorSpace;
      }
    }
  }

  function tryLoadGlbLandmark(id, seq) {
    gltfLoader.load(
      `./src/assets/models/${id}.glb?v=93`,
      (gltf) => {
        if (!active || seq !== loadSeq) return;
        clearGroup(landmarkGroup);
        londonWheel = null;
        torchFlame = null;
        towerBeacon = null;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 11.5 / maxDim;
        model.scale.setScalar(scale);
        box.setFromObject(model);
        const center = new THREE.Vector3();
        box.getCenter(center);
        model.position.set(-center.x, -box.min.y, -center.z);
        landmarkGroup.add(model);
      },
      undefined,
      () => {
        // Keep procedural fallback if custom .glb is not yet placed in src/assets/models/
      }
    );
  }

  function setWalkMode(enabled) {
    walkMode = enabled;
    keysHeld.clear();
    touchMove.forward = touchMove.backward = touchMove.left = touchMove.right = false;
    if (!root) return;
    if (characterGroup) {
      characterGroup.visible = enabled;
      if (enabled) {
        tryLoadCustomCharacter();
        characterGroup.position.set(0, 0, 4.4);
        characterGroup.rotation.y = 0;
        charVelY = 0;
        controls.target.set(0, 0.8, 4.4);
        camera.position.set(0, 2.3, 8.2);
        controls.minDistance = 1.5;
        controls.maxDistance = 10;
      } else {
        controls.target.set(0, 2.2, 0);
        camera.position.set(9.5, 6.2, 11.5);
        controls.minDistance = 2.2;
        controls.maxDistance = 34;
      }
      controls.update();
    }
  }

  function triggerJump() {
    if (walkMode && characterGroup && characterGroup.position.y <= 0.001) {
      charVelY = 5.4;
    }
  }

  function onKeyDown(e) {
    if (!active || !walkMode) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    keysHeld.add(e.code);
    if (e.code === 'Space') triggerJump();
  }

  function onKeyUp(e) {
    keysHeld.delete(e.code);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function setTouchMove(dir, pressed) {
    if (dir === 'jump') {
      if (pressed) triggerJump();
      return;
    }
    if (dir in touchMove) touchMove[dir] = pressed;
  }

  function enter(landmark) {
    ensureInit();
    active = true;
    root.visible = true;
    walkMode = false;
    if (characterGroup) characterGroup.visible = false;
    const seq = ++loadSeq;

    const gType = landmark.ground || 'city';
    waterMesh.visible = false;
    groundMesh.material.color.setHex(
      gType === 'desert' ? 0xd97706 : gType === 'garden' ? 0x15803d : gType === 'mountain' ? 0x166534 : 0x334155
    );

    buildLandmarkModel(landmark.id);
    tryLoadGlbLandmark(landmark.id, seq);
    buildSatelliteCityGround(landmark.lat, landmark.lon);
    buildFallbackCityBlocks(gType);
    setTimeOfDay(currentTimeMode);

    controls.target.set(0, 3.6, 0);
    camera.position.set(11.5, 7.8, 14.5);
    controls.minDistance = 2.2;
    controls.maxDistance = 34;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 1.0;
    controls.update();

    fetchAndBuildOsmCity(landmark.lat, landmark.lon);
  }

  function exit() {
    if (!active) return;
    active = false;
    walkMode = false;
    keysHeld.clear();
    scene.fog = null;
    if (characterGroup) characterGroup.visible = false;
    if (activeAbort) activeAbort.abort();
    if (root) root.visible = false;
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

    if (walkMode && characterGroup) {
      if (charMixer) charMixer.update(dt);
      const fwd =
        (keysHeld.has('KeyW') || keysHeld.has('ArrowUp') || touchMove.forward ? 1 : 0) -
        (keysHeld.has('KeyS') || keysHeld.has('ArrowDown') || touchMove.backward ? 1 : 0);
      const strafe =
        (keysHeld.has('KeyD') || keysHeld.has('ArrowRight') || touchMove.right ? 1 : 0) -
        (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft') || touchMove.left ? 1 : 0);

      if (fwd !== 0 || strafe !== 0) {
        camera.getWorldDirection(tempForward);
        tempForward.y = 0;
        if (tempForward.lengthSq() < 1e-6) tempForward.set(0, 0, -1);
        tempForward.normalize();
        tempRight.crossVectors(tempForward, new THREE.Vector3(0, 1, 0)).normalize();

        tempMove.set(0, 0, 0).addScaledVector(tempForward, fwd).addScaledVector(tempRight, strafe).normalize();
        const speed = keysHeld.has('ShiftLeft') || keysHeld.has('ShiftRight') ? 6.2 : 3.6;
        const dx = tempMove.x * speed * dt;
        const dz = tempMove.z * speed * dt;

        const nx = characterGroup.position.x + dx;
        const nz = characterGroup.position.z + dz;
        const pad = 0.28;
        let blocked = false;
        for (const b of buildingColliders) {
          if (nx > b.minX - pad && nx < b.maxX + pad && nz > b.minZ - pad && nz < b.maxZ + pad) {
            blocked = true;
            break;
          }
        }
        if (!blocked && Math.hypot(nx, nz) <= 28) {
          characterGroup.position.x = nx;
          characterGroup.position.z = nz;
          camera.position.x += dx;
          camera.position.z += dz;
          controls.target.x += dx;
          controls.target.z += dz;
        }
        const targetYaw = Math.atan2(-tempMove.x, -tempMove.z);
        characterGroup.rotation.y = targetYaw;

        charWalkPhase += dt * speed * 3.2;
        if (charLimbs) {
          const swing = Math.sin(charWalkPhase) * 0.65;
          charLimbs.leftArm.rotation.x = swing;
          charLimbs.rightArm.rotation.x = -swing;
          charLimbs.leftLeg.rotation.x = -swing;
          charLimbs.rightLeg.rotation.x = swing;
        }
      } else if (charLimbs) {
        charLimbs.leftArm.rotation.x *= 0.85;
        charLimbs.rightArm.rotation.x *= 0.85;
        charLimbs.leftLeg.rotation.x *= 0.85;
        charLimbs.rightLeg.rotation.x *= 0.85;
      }

      if (charVelY !== 0 || characterGroup.position.y > 0) {
        const prevY = characterGroup.position.y;
        charVelY -= 14.5 * dt;
        characterGroup.position.y = Math.max(0, characterGroup.position.y + charVelY * dt);
        if (characterGroup.position.y === 0) charVelY = 0;
        const dy = characterGroup.position.y - prevY;
        camera.position.y += dy;
        controls.target.y += dy;
      }
    }
  }

  return {
    enter,
    exit,
    setTimeOfDay,
    setWalkMode,
    setTouchMove,
    update,
    isActive: () => active,
    isWalkMode: () => walkMode,
    getTimeOfDay: () => currentTimeMode
  };
}
