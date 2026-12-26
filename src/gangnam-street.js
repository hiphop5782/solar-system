import * as THREE from 'three';
import { cutTriangles } from './landmark-overlays.js?v=297';

// 강남역 사거리(테헤란로 진입부) 실측 좌표 기반 스트리트 레벨 히어로 디테일 존
export const GANGNAM_STREET_ANCHOR = {
  x: 3498.0,
  z: 5907.0,
  yaw: 0.3733 // 테헤란로 동쪽(역삼 방면) 실제 방위각 (~21.4 deg)
};

export function clearGangnamHeroPocket(chunkModel) {
  if (!chunkModel) return;
  const { x: ax, z: az, yaw } = GANGNAM_STREET_ANCHOR;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  cutTriangles(chunkModel, /Vehicles/i, (x, _y, z) => {
    const dx = x - ax;
    const dz = z - az;
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    return lx > -36 && lx < 48 && Math.abs(lz) < 12.5;
  });
  cutTriangles(chunkModel, /Bldgs|Roofs|Landmarks/i, (x, _y, z) => {
    const dx = x - ax;
    const dz = z - az;
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    return lx > -4 && lx < 41 && lz > -21.5 && lz < -8.6;
  });
}

function makeSignTexture(w, h, drawFn, isSrgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (isSrgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createSidewalkPaverTexture() {
  return makeSignTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#3c434d';
    ctx.fillRect(0, 0, w, h);
    const cols = 8;
    const rows = 12;
    const cw = w / cols;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const shade = 58 + ((r * 13 + (col + 4) * 29) % 18);
        ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
        ctx.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
    // Subtle granite speckle
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 600; i++) {
      const x = ((i * 73) % w);
      const y = ((i * 137) % h);
      ctx.fillRect(x, y, 2, 2);
    }
  });
}

function createLockerTexture() {
  return makeSignTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, h);
    // Top header band
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, 54);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 26px "Noto Sans KR", sans-serif';
    ctx.fillText('보관함  LOCKERS   201 — 244', 24, 37);
    // Locker grid
    const cols = 8;
    const rows = 3;
    const bw = (w - 32) / cols;
    const bh = (h - 72) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = 16 + c * bw + 3;
        const y = 62 + r * bh + 3;
        ctx.fillStyle = (c === 3 && r === 1) ? '#334155' : '#475569';
        ctx.fillRect(x, y, bw - 6, bh - 6);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 2, y + 2, bw - 10, bh - 10);
      }
    }
  });
}

function createWayfindingSignTex(bgHex, titleText, subText, accentHex = '#22c55e') {
  return makeSignTexture(512, 160, (ctx, w, h) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 18, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px "Noto Sans KR", sans-serif';
    ctx.fillText(titleText, 36, 78);
    if (subText) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 28px "Noto Sans KR", sans-serif';
      ctx.fillText(subText, 38, 128);
    }
  });
}

function createBusPylonTex() {
  return makeSignTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(14, 14, w - 28, 118);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 62px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BUS', w / 2, 92);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 146, w - 28, 110);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 54px "Noto Sans KR", sans-serif';
    ctx.fillText('0817', w / 2, 220);

    ctx.fillStyle = '#064e3b';
    ctx.fillRect(14, 274, w - 28, 130);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px "Noto Sans KR", sans-serif';
    ctx.fillText('강남역', w / 2, 344);
    ctx.fillStyle = '#86efac';
    ctx.font = '600 24px "Noto Sans KR", sans-serif';
    ctx.fillText('GANGNAM', w / 2, 384);

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(14, 420, w - 28, 74);
    ctx.fillStyle = '#082f49';
    ctx.font = 'bold 30px "Noto Sans KR", sans-serif';
    ctx.fillText('테헤란로', w / 2, 468);
  });
}

function createLicensePlateTex(text = '서울 12가 0817') {
  return makeSignTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(6, 6, 26, h - 12);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 32px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, w / 2 + 12, 44);
  });
}

function buildHeroSportsCar(plateText = '강남 1206', bodyHex = 0xf1f5f9) {
  const car = new THREE.Group();
  car.name = 'GangnamHeroSportsCar';

  // Metallic clearcoat automotive paint
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyHex,
    metalness: 0.28,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.55
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.42,
    metalness: 0.55,
    envMapIntensity: 1.1
  });
  const cabinGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.15,
    roughness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.72,
    envMapIntensity: 1.75
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    metalness: 0.88,
    roughness: 0.20,
    envMapIntensity: 1.5
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.84, metalness: 0.06 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.28, metalness: 0.45 });
  const headLedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.85,
    roughness: 0.1
  });
  const amberLedMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.55,
    roughness: 0.15
  });
  const tailLedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.65,
    roughness: 0.15
  });

  // Main side silhouette extruded cleanly (length ~4.56m along +X forward, height along +Y, width ~1.98m along Z)
  const profile = new THREE.Shape();
  profile.moveTo(-2.22, 0.24);
  profile.lineTo(-2.28, 0.62);
  profile.lineTo(-1.82, 0.86);
  profile.lineTo(-1.12, 0.94);
  profile.quadraticCurveTo(-0.62, 1.24, -0.05, 1.24);
  profile.quadraticCurveTo(0.55, 1.22, 1.10, 0.84);
  profile.quadraticCurveTo(1.78, 0.78, 2.24, 0.56);
  profile.lineTo(2.30, 0.26);
  profile.lineTo(1.96, 0.20);
  profile.lineTo(-2.06, 0.20);
  profile.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 1.88,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 3
  });
  bodyGeo.translate(0, 0, -0.94);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  car.add(bodyMesh);

  // Sculpted front hood bulge + side haunches
  const fenderGeo = new THREE.BoxGeometry(1.15, 0.26, 0.34);
  for (const sz of [-0.79, 0.79]) {
    const f = new THREE.Mesh(fenderGeo, paintMat);
    f.position.set(1.38, 0.74, sz);
    f.rotation.z = -0.14;
    car.add(f);
    // Side intake aero vent
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.06), carbonMat);
    vent.position.set(-0.78, 0.58, sz * 1.24);
    car.add(vent);
    // Side skirt
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.12, 0.12), carbonMat);
    skirt.position.set(0.0, 0.20, sz * 1.22);
    car.add(skirt);
    // Side mirror
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.10, 0.22), paintMat);
    mirror.position.set(0.56, 0.90, sz * 1.32);
    car.add(mirror);
  }

  // Front splitter & aggressive recessed grille
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 1.98), carbonMat);
  splitter.position.set(2.14, 0.19, 0);
  car.add(splitter);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 1.36), carbonMat);
  grille.position.set(2.26, 0.34, 0);
  car.add(grille);

  // Rear diffuser & ducktail spoiler
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 1.80), carbonMat);
  diffuser.position.set(-2.22, 0.26, 0);
  car.add(diffuser);
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 1.76), carbonMat);
  spoiler.position.set(-2.12, 0.92, 0);
  spoiler.rotation.z = 0.18;
  car.add(spoiler);

  // Swept aerodynamic glass canopy
  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(-1.05, 0.88);
  canopyShape.quadraticCurveTo(-0.55, 1.26, 0.02, 1.25);
  canopyShape.quadraticCurveTo(0.52, 1.23, 0.96, 0.84);
  canopyShape.lineTo(-1.05, 0.88);
  const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, {
    depth: 1.46,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  canopyGeo.translate(0, 0, -0.73);
  const canopy = new THREE.Mesh(canopyGeo, cabinGlassMat);
  car.add(canopy);

  // Sleek LED headlights + corner amber markers + rear LED bar
  for (const sz of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.42), headLedMat);
    hl.position.set(2.14, 0.54, sz * 0.68);
    hl.rotation.y = -sz * 0.24;
    hl.rotation.z = -0.14;
    car.add(hl);
    const fang = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, 0.06), headLedMat);
    fang.position.set(2.26, 0.42, sz * 0.56);
    car.add(fang);
    const amb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.06), amberLedMat);
    amb.position.set(1.94, 0.56, sz * 0.96);
    car.add(amb);
  }
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 1.72), tailLedMat);
  tailBar.position.set(-2.29, 0.72, 0);
  car.add(tailBar);

  // Front Korean license plate
  const plateTex = createLicensePlateTex(plateText);
  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.13),
    new THREE.MeshBasicMaterial({ map: plateTex })
  );
  plateMesh.rotation.y = Math.PI / 2;
  plateMesh.position.set(2.365, 0.34, 0);
  car.add(plateMesh);

  // 4 Multi-spoke wheels with brake discs & orange calipers
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 22);
  tireGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.29, 16);
  rimGeo.rotateX(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.44, 0.032, 0.30);
  const calGeo = new THREE.BoxGeometry(0.13, 0.18, 0.22);

  const wheels = [];
  for (const [wx, wz] of [[1.42, -0.94], [1.42, 0.94], [-1.38, -0.94], [-1.38, 0.94]]) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.36, wz);
    wg.add(new THREE.Mesh(tireGeo, tireMat));
    wg.add(new THREE.Mesh(rimGeo, carbonMat));
    for (let s = 0; s < 5; s++) {
      const sp = new THREE.Mesh(spokeGeo, alloyMat);
      sp.rotation.z = (s * Math.PI) / 5;
      wg.add(sp);
    }
    const cal = new THREE.Mesh(calGeo, caliperMat);
    cal.position.set(-0.12, 0.05, wz > 0 ? 0.02 : -0.02);
    car.add(cal.clone());
    cal.position.set(wx - 0.10, 0.38, wz);
    car.add(cal);
    car.add(wg);
    wheels.push(wg);
  }

  car.userData.wheels = wheels;
  car.userData.lights = { headLedMat, amberLedMat, tailLedMat };
  return car;
}

function buildPedestrian(coatHex, pantsHex, height = 1.72) {
  const person = new THREE.Group();
  const s = height / 1.72;
  const coatMat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6bfa0, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.62 * s, 0.24 * s), coatMat);
  torso.position.y = 1.12 * s;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115 * s, 10, 10), skinMat);
  head.position.y = 1.56 * s;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.12 * s, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.y = 1.57 * s;
  const legGeo = new THREE.BoxGeometry(0.14 * s, 0.80 * s, 0.16 * s);
  const legL = new THREE.Mesh(legGeo, pantsMat);
  legL.position.set(-0.10 * s, 0.40 * s, 0);
  const legR = new THREE.Mesh(legGeo, pantsMat);
  legR.position.set(0.10 * s, 0.40 * s, 0);

  person.add(torso, head, hair, legL, legR);
  return person;
}

export function buildGangnamStreetShowcase(refChunkModel, sampleGroundY) {
  const root = new THREE.Group();
  root.name = 'GangnamStreetShowcase';
  root.userData.noCollision = true;

  const { x: ax, z: az, yaw } = GANGNAM_STREET_ANCHOR;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const toWorldXZ = (lx, lz) => [ax + lx * cosY + lz * sinY, az - lx * sinY + lz * cosY];

  const baseY = sampleGroundY(ax, az);
  root.position.set(ax, baseY, az);
  root.rotation.y = yaw;

  // Measure gentle Teheran-ro slope along X so roadway & sidewalk conform smoothly
  const yWest = sampleGroundY(...toWorldXZ(-24, 0));
  const yEast = sampleGroundY(...toWorldXZ(36, 0));
  const slopePitch = Math.atan2(yEast - yWest, 60.0);
  const slopeTiltGroup = new THREE.Group();
  slopeTiltGroup.rotation.z = slopePitch;
  root.add(slopeTiltGroup);

  // 1. Foreground Wet Asphalt Hero Apron + Crosswalk + Sidewalk Pavers & Granite Curb
  const wetRoadMat = new THREE.MeshStandardMaterial({
    name: 'RoadAsphalt',
    color: 0x1a2029,
    roughness: 0.78,
    metalness: 0.12,
    envMapIntensity: 1.35,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -8
  });
  const roadApron = new THREE.Mesh(new THREE.PlaneGeometry(76, 19.5), wetRoadMat);
  roadApron.rotation.x = -Math.PI / 2;
  roadApron.position.set(6, 0.08, 0);
  roadApron.receiveShadow = true;
  slopeTiltGroup.add(roadApron);

  // White crosswalk stripes & stop bar
  const markingMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -10
  });
  for (let i = -3; i <= 3; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.05), markingMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(-15.0, 0.10, i * 2.25);
    slopeTiltGroup.add(stripe);
  }
  const centerLine = new THREE.Mesh(new THREE.PlaneGeometry(54, 0.24), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }));
  centerLine.rotation.x = -Math.PI / 2;
  centerLine.position.set(16, 0.10, 0);
  slopeTiltGroup.add(centerLine);

  // Elevated Sidewalk & Curbstone (+Z side = South-East curb, -Z side = North-East sidewalk where station sits)
  const paverTex = createSidewalkPaverTexture();
  paverTex.wrapS = paverTex.wrapT = THREE.RepeatWrapping;
  paverTex.repeat.set(20, 4);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: paverTex,
    roughness: 0.56,
    metalness: 0.06,
    envMapIntensity: 0.9
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65 });

  // Station sidewalk sits on -Z side (north side of Teheran-ro: z from -9.6 to -18.8)
  const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(76, 0.24, 9.2), sidewalkMat);
  sidewalk.position.set(6, 0.12, -14.2);
  sidewalk.receiveShadow = true;
  slopeTiltGroup.add(sidewalk);

  const curb = new THREE.Mesh(new THREE.BoxGeometry(76, 0.26, 0.36), curbMat);
  curb.position.set(6, 0.13, -9.75);
  slopeTiltGroup.add(curb);

  // 2. Glass Gangnam Station Transit Hall Pavilion (-Z sidewalk: x in [2..23], z in [-12.0..-17.5])
  const pavilion = new THREE.Group();
  pavilion.position.set(12.5, 0.24, -14.8);
  slopeTiltGroup.add(pavilion);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.82, roughness: 0.28, envMapIntensity: 1.2 });
  const glassWallMat = new THREE.MeshPhysicalMaterial({
    color: 0xbfe3ff,
    transparent: true,
    opacity: 0.26,
    roughness: 0.06,
    metalness: 0.12,
    reflectivity: 0.95,
    envMapIntensity: 1.65,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.15, envMapIntensity: 1.1 });
  const roofCapMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.65 });

  const pw = 21.0;
  const pd = 5.4;
  const ph = 5.2;

  const hallFloor = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.12, pd), floorMat);
  hallFloor.position.y = 0.06;
  pavilion.add(hallFloor);

  const hallRoof = new THREE.Mesh(new THREE.BoxGeometry(pw + 1.4, 0.42, pd + 1.2), roofCapMat);
  hallRoof.position.y = ph + 0.21;
  hallRoof.castShadow = true;
  pavilion.add(hallRoof);

  // Warm glowing ceiling soffit strip & 4 round pendant lamps inside glass pavilion
  const ceilingStripMat = new THREE.MeshStandardMaterial({
    color: 0xffedd5,
    emissive: 0xfdba74,
    emissiveIntensity: 1.35,
    roughness: 0.3
  });
  const pendantMat = new THREE.MeshStandardMaterial({
    color: 0xfff7ed,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.85,
    roughness: 0.15
  });
  const pendantGeo = new THREE.SphereGeometry(0.32, 12, 10);
  const cordGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6);
  for (let i = -3; i <= 3; i += 2) {
    const px = i * 2.5;
    const cord = new THREE.Mesh(cordGeo, steelMat);
    cord.position.set(px, ph - 0.55, 0);
    const bulb = new THREE.Mesh(pendantGeo, pendantMat);
    bulb.position.set(px, ph - 1.15, 0);
    pavilion.add(cord, bulb);
  }

  // Warm real interior PointLight casting glow through glass onto sidewalk & sports car puddles
  const stationLight = new THREE.PointLight(0xffbe76, 14, 34, 1.4);
  stationLight.position.set(0, ph - 1.3, 0.8);
  pavilion.add(stationLight);

  // Interior Back Wall: Metro Lockers ("보관함 LOCKERS 201-244") + Exit Wayfinding ("↑ 역삼 방면", "화장실")
  const backWallMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.65 });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.4, ph, 0.24), backWallMat);
  backWall.position.set(0, ph / 2, -pd / 2 + 0.15);
  pavilion.add(backWall);

  const lockerTex = createLockerTexture();
  const lockerBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(5.8, 2.45),
    new THREE.MeshStandardMaterial({ map: lockerTex, roughness: 0.45, emissive: 0xf8fafc, emissiveMap: lockerTex, emissiveIntensity: 0.45 })
  );
  lockerBoard.position.set(-6.4, 1.45, -pd / 2 + 0.30);
  pavilion.add(lockerBoard);

  const yeoksamTex = createWayfindingSignTex('#0f291e', '↑ 역삼 방면', 'Yeoksam  ·  강남역 2호선', '#22c55e');
  const yeoksamSign = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 1.45, 0.14),
    new THREE.MeshStandardMaterial({ map: yeoksamTex, emissive: 0xffffff, emissiveMap: yeoksamTex, emissiveIntensity: 1.05 })
  );
  yeoksamSign.position.set(0.2, 3.35, -pd / 2 + 0.42);
  pavilion.add(yeoksamSign);

  const restroomTex = createWayfindingSignTex('#172554', '화장실  WC', 'Restroom  ·  안내소', '#38bdf8');
  const restroomSign = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 1.25, 0.14),
    new THREE.MeshStandardMaterial({ map: restroomTex, emissive: 0xffffff, emissiveMap: restroomTex, emissiveIntensity: 0.95 })
  );
  restroomSign.position.set(5.8, 3.35, -pd / 2 + 0.42);
  pavilion.add(restroomSign);

  // Exterior Fascia Sign on Station Canopy ("2 강남역 GANGNAM STATION")
  const fasciaTex = createWayfindingSignTex('#0b162a', '2 강남역  11번 출구', 'GANGNAM STATION  ·  테헤란로', '#10b981');
  const fasciaSign = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 1.15, 0.18),
    new THREE.MeshStandardMaterial({ map: fasciaTex, emissive: 0xffffff, emissiveMap: fasciaTex, emissiveIntensity: 1.15 })
  );
  fasciaSign.position.set(0, ph + 0.12, pd / 2 + 0.62);
  pavilion.add(fasciaSign);

  // Steel curtain-wall mullions + transparent front glass facade (+Z facing road)
  const bayCount = 7;
  const bayW = pw / bayCount;
  const postGeo = new THREE.BoxGeometry(0.14, ph, 0.18);
  for (let i = 0; i <= bayCount; i++) {
    const px = -pw / 2 + i * bayW;
    const post = new THREE.Mesh(postGeo, steelMat);
    post.position.set(px, ph / 2, pd / 2 - 0.08);
    pavilion.add(post);
  }
  const transomGeo = new THREE.BoxGeometry(pw, 0.12, 0.16);
  for (const ty of [2.5, ph - 0.1]) {
    const tr = new THREE.Mesh(transomGeo, steelMat);
    tr.position.set(0, ty, pd / 2 - 0.08);
    pavilion.add(tr);
  }
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.1, ph - 0.15), glassWallMat);
  frontGlass.position.set(0, ph / 2, pd / 2 - 0.08);
  pavilion.add(frontGlass);
  const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(pd - 0.1, ph - 0.15), glassWallMat);
  sideGlass.rotation.y = Math.PI / 2;
  sideGlass.position.set(-pw / 2 + 0.04, ph / 2, 0);
  pavilion.add(sideGlass);

  // Interior commuters visible through the glass
  const comm1 = buildPedestrian(0x1e293b, 0x0f172a, 1.74);
  comm1.position.set(-4.2, 0.12, -0.4);
  comm1.rotation.y = 0.5;
  const comm2 = buildPedestrian(0x334155, 0x1e293b, 1.66);
  comm2.position.set(3.4, 0.12, 0.3);
  comm2.rotation.y = -2.2;
  pavilion.add(comm1, comm2);

  // 3. Commercial Retail Building & Glowing Korean Signboards + Central BUS 0817 Shelter (right side of station)
  const retail = new THREE.Group();
  retail.position.set(30.5, 0.24, -15.2);
  slopeTiltGroup.add(retail);

  const retailFacade = new THREE.Mesh(new THREE.BoxGeometry(11.0, 9.6, 5.2), new THREE.MeshStandardMaterial({ color: 0x2a313c, roughness: 0.6 }));
  retailFacade.position.y = 4.8;
  retail.add(retailFacade);

  const shopWindow = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 3.1),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0.52, roughness: 0.22, metalness: 0.2 })
  );
  shopWindow.position.set(0, 1.75, 2.63);
  retail.add(shopWindow);

  const bankTex = createWayfindingSignTex('#1e3a8a', '다온은행  강남지점', 'DAON BANK  ·  금융센터', '#60a5fa');
  const bankSign = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.15, 0.16),
    new THREE.MeshStandardMaterial({ map: bankTex, emissive: 0xffffff, emissiveMap: bankTex, emissiveIntensity: 1.25 })
  );
  bankSign.position.set(-2.3, 4.15, 2.72);
  retail.add(bankSign);

  const cafeTex = createWayfindingSignTex('#14532d', '투썸 · CAFE 24', 'ESPRESSO & BAKERY', '#4ade80');
  const cafeSign = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 1.15, 0.16),
    new THREE.MeshStandardMaterial({ map: cafeTex, emissive: 0xffffff, emissiveMap: cafeTex, emissiveIntensity: 1.15 })
  );
  cafeSign.position.set(3.0, 4.15, 2.72);
  retail.add(cafeSign);

  // Seoul Bus Stop Shelter ("BUS 0817 강남") near sidewalk curb
  const busStop = new THREE.Group();
  busStop.position.set(27.2, 0.24, -10.8);
  slopeTiltGroup.add(busStop);

  const busRoof = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.14, 2.1), steelMat);
  busRoof.position.y = 3.05;
  busStop.add(busRoof);
  const busBackGlass = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.6, 0.08), glassWallMat);
  busBackGlass.position.set(0, 1.4, -0.8);
  busStop.add(busBackGlass);
  const busPostGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.0, 8);
  for (const bx of [-2.4, 2.4]) {
    const bp = new THREE.Mesh(busPostGeo, steelMat);
    bp.position.set(bx, 1.5, -0.8);
    busStop.add(bp);
  }
  const pylonTex = createBusPylonTex();
  const busPylon = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 2.85, 0.28),
    new THREE.MeshStandardMaterial({ map: pylonTex, emissive: 0xffffff, emissiveMap: pylonTex, emissiveIntensity: 1.25, roughness: 0.25 })
  );
  busPylon.position.set(-3.15, 1.48, 0.1);
  busStop.add(busPylon);
  const busLight = new THREE.PointLight(0x60a5fa, 6, 18, 1.5);
  busLight.position.set(-3.0, 2.6, 0.8);
  busStop.add(busLight);

  const commWait = buildPedestrian(0x475569, 0x0f172a, 1.70);
  commWait.position.set(0.6, 0, -0.1);
  busStop.add(commWait);

  // 4. Foreground Hero Sculpted White Sports Car parked sleekly along curbside lane looking back toward station
  const heroCar = buildHeroSportsCar('강남 1206', 0xf8fafc);
  heroCar.position.set(-0.5, 0.08, -6.3);
  heroCar.rotation.y = Math.PI + 0.18; // Angled gracefully showing front 3/4 + alloy wheels + LED bar
  slopeTiltGroup.add(heroCar);

  // Crisp warm/cool ground light splash from headlights onto wet road
  const headSplash = new THREE.PointLight(0xe0f2fe, 5, 16, 1.6);
  headSplash.position.set(-3.2, 0.75, -5.8);
  slopeTiltGroup.add(headSplash);

  // 5. Two cruising cars moving gently along Teheran-ro lanes inside showcase
  const cruiser1 = buildHeroSportsCar('서울 34바', 0x334155);
  cruiser1.position.set(22, 0.08, -2.8);
  cruiser1.rotation.y = Math.PI;
  slopeTiltGroup.add(cruiser1);

  const cruiser2 = buildHeroSportsCar('경기 88하', 0xdc2626);
  cruiser2.position.set(-22, 0.08, 3.2);
  slopeTiltGroup.add(cruiser2);

  // 6. Sidewalk trees & bollards
  const bollardGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.82, 8);
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
  for (let bx = -12; bx <= 36; bx += 6) {
    const bol = new THREE.Mesh(bollardGeo, bollardMat);
    bol.position.set(bx, 0.65, -10.1);
    slopeTiltGroup.add(bol);
  }

  refChunkModel.add(root);

  const _tmpCam = new THREE.Vector3();
  return {
    root,
    getHeroCameraPose(camOut, tgtOut) {
      root.updateMatrixWorld(true);
      slopeTiltGroup.updateMatrixWorld(true);
      camOut.set(-8.6, 1.55, -2.2).applyMatrix4(slopeTiltGroup.matrixWorld);
      tgtOut.set(11.5, 2.65, -12.0).applyMatrix4(slopeTiltGroup.matrixWorld);
      return true;
    },
    update(dt, animTime, camera, nightBlend) {
      if (!root.parent) return;
      root.getWorldPosition(_tmpCam);
      const dist = camera.position.distanceTo(_tmpCam);
      const closeEnough = dist < 1650;
      root.visible = closeEnough;
      if (!closeEnough) return;

      // Animate cruising cars along Teheran-ro apron cleanly
      const span = 62;
      const u1 = ((animTime * 7.5 + 14) % span) - span * 0.5;
      cruiser1.position.x = -u1;
      for (const w of cruiser1.userData.wheels) w.rotation.z += dt * 7.5 / 0.36;

      const u2 = ((animTime * 8.2 + 39) % span) - span * 0.5;
      cruiser2.position.x = u2;
      for (const w of cruiser2.userData.wheels) w.rotation.z -= dt * 8.2 / 0.36;

      // Modulate signage & station lights cleanly from daytime subtle -> vibrant evening/night
      const glowK = THREE.MathUtils.lerp(0.35, 1.0, THREE.MathUtils.smoothstep(nightBlend, 0.10, 0.65));
      stationLight.intensity = 14.0 * glowK;
      busLight.intensity = 6.5 * glowK;
      headSplash.intensity = 5.5 * glowK;
      pendantMat.emissiveIntensity = 0.85 + 1.15 * glowK;
      heroCar.userData.lights.headLedMat.emissiveIntensity = 1.1 + 0.9 * glowK;
      heroCar.userData.lights.tailLedMat.emissiveIntensity = 0.9 + 0.9 * glowK;
    }
  };
}
