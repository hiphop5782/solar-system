// 파리 광역 확장 & 주변 대명소 (paris-eiffel ±1km GLB 바깥 ±2.95km 오스만 시가지 + 개선문·앵발리드·콩코르드·그랑팔레·루브르)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PARIS_BLDGS, PARIS_PARKS } from './data/paris-surround.js?v=300';

const LITE = typeof location !== 'undefined' && /(?:\?|&)lite=1/.test(location.search);

function addBox(arr, w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  const q = g.index ? g.toNonIndexed() : g;
  if (q.attributes.uv) q.deleteAttribute('uv');
  arr.push(q);
}

function addPart(arr, geo) {
  const q = geo.index ? geo.toNonIndexed() : geo;
  if (q.attributes.uv) q.deleteAttribute('uv');
  arr.push(q);
}

function makeSurroundWindowTex(bg = '#ddd4c3', win = '#475569', lit = false) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = lit ? '#000000' : bg;
  ctx.fillRect(0, 0, 128, 256);
  for (let r = 0; r < 16; r++) {
    for (let col = 0; col < 8; col++) {
      const wx = col * 16 + 3;
      const wy = r * 16 + 4;
      if (lit) {
        ctx.fillStyle = ((r * 7 + col * 11) % 3 !== 0) ? '#fbd38d' : '#111827';
      } else {
        ctx.fillStyle = win;
      }
      ctx.fillRect(wx, wy, 10, 9);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildParisSurround(model) {
  const root = new THREE.Group();
  root.name = 'ParisSurroundGroup';
  root.userData.dioramaMask = [600, -400, 3200, 3200];

  const baseG = 1.0;

  // 1) ±2.95km 확장 대지판 (내부 ±1050m GLB 지형과 겹치지 않는 외곽 대지 + 공원)
  const stoneArr = [];
  const slateArr = [];
  const glassArr = [];
  const goldArr = [];
  const greenArr = [];

  // 오스만 석회암 시가지 외곽 블록 (InstancedMesh + 절차적 창문 텍스처)
  const bN = Math.floor(PARIS_BLDGS.length / 7);
  if (bN > 0) {
    const unitB = new THREE.BoxGeometry(1, 1, 1);
    unitB.translate(0, 0.5, 0);
    const bodyMat = new THREE.MeshStandardMaterial({
      name: 'ParisHaussmannBody',
      color: 0xffffff,
      map: makeSurroundWindowTex('#dfd6c5', '#424954', false),
      emissiveMap: makeSurroundWindowTex('#000000', '#fbd38d', true),
      roughness: 0.84,
      metalness: 0.06,
      emissive: 0xffd596,
      emissiveIntensity: 0
    });
    const inst = new THREE.InstancedMesh(unitB, bodyMat, bN);
    inst.name = 'ParisSurroundBuildings';
    inst.castShadow = false;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const heroClear = [[37, -1714, 70], [1311, 200, 90], [1318, -857, 130], [1955, -802, 55], [2860, -289, 175]];
    let ptr = 0;
    for (let i = 0; i < bN; i++) {
      const o = i * 7;
      const cx = PARIS_BLDGS[o];
      const cz = PARIS_BLDGS[o + 1];
      if (Math.hypot(cx - 550, cz + 350) > 2380) continue;
      if (heroClear.some(([hx, hz, hr]) => Math.hypot(cx - hx, cz - hz) < hr)) continue;
      const w = PARIS_BLDGS[o + 2];
      const d = PARIS_BLDGS[o + 3];
      const rot = (PARIS_BLDGS[o + 4] * Math.PI) / 180;
      const h = PARIS_BLDGS[o + 5];
      const isGlass = PARIS_BLDGS[o + 6];
      dummy.position.set(cx, baseG, cz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      inst.setMatrixAt(ptr, dummy.matrix);
      const tone = 0.88 + ((i * 37) % 19) * 0.012;
      if (isGlass) col.setRGB(0.55 * tone, 0.65 * tone, 0.74 * tone);
      else col.setRGB(0.86 * tone, 0.81 * tone, 0.72 * tone);
      inst.setColorAt(ptr, col);
      ptr++;
    }
    inst.count = ptr;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
    root.userData._haussmannMat = bodyMat;
  }

  // 외곽 녹지 공원
  for (let i = 0; i + 3 < PARIS_PARKS.length; i += 4) {
    addBox(greenArr, PARIS_PARKS[i + 2], 0.3, PARIS_PARKS[i + 3], PARIS_PARKS[i], baseG + 0.15, PARIS_PARKS[i + 1]);
  }

  // 2) 에투알 개선문 (Arc de Triomphe, (37, -1714)) — 4기둥 개방 아치 볼트 + 다락부 + 성화 기단
  {
    const ax = 37;
    const az = -1714;
    addBox(stoneArr, 48, 2.2, 26, ax, baseG + 1.1, az); // 광장 기단
    // 4 코너 주각 (남북 14.6m 주아치 & 동서 5.5m 보조아치 개방!)
    for (const sx of [-14.5, 14.5]) {
      for (const sz of [-6.8, 6.8]) {
        addBox(stoneArr, 14.5, 31, 8.8, ax + sx, baseG + 15.5, az + sz);
      }
    }
    // 횡단 아치 상부 연결보 & 엔태블러처·아틱층
    for (const sx of [-14.5, 14.5]) addBox(stoneArr, 14.5, 10, 22.5, ax + sx, baseG + 27.0, az);
    addBox(stoneArr, 45, 18.5, 23, ax, baseG + 40.5, az);
    addBox(slateArr, 47.5, 2.6, 25.0, ax, baseG + 50.8, az);
  }

  // 3) 앵발리드 황금 돔 (Les Invalides, (1311, 200))
  {
    const ix = 1311;
    const iz = 200;
    addBox(stoneArr, 72, 28, 72, ix, baseG + 14, iz);
    const drum = new THREE.CylinderGeometry(17.5, 19.0, 26, 16);
    drum.translate(ix, baseG + 41, iz);
    addPart(stoneArr, drum);
    const dome = new THREE.SphereGeometry(17.2, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
    dome.scale(1, 1.32, 1);
    dome.translate(ix, baseG + 54, iz);
    addPart(goldArr, dome);
    const spire = new THREE.ConeGeometry(2.8, 22, 10);
    spire.translate(ix, baseG + 84, iz);
    addPart(goldArr, spire);
  }

  // 4) 그랑 팔레 유리 궁전 (Grand Palais, (1318, -857))
  {
    const gx = 1318;
    const gz = -857;
    addBox(stoneArr, 185, 21, 52, gx, baseG + 10.5, gz, 0.25);
    const nave = new THREE.CylinderGeometry(20, 20, 175, 16, 1, false, 0, Math.PI);
    nave.rotateZ(Math.PI / 2);
    nave.rotateY(0.25);
    nave.translate(gx, baseG + 22, gz);
    addPart(glassArr, nave);
  }

  // 5) 콩코르드 광장 오벨리스크 ((1955, -802))
  {
    const ox = 1955;
    const oz = -802;
    addBox(stoneArr, 6.2, 4.5, 6.2, ox, baseG + 2.2, oz);
    const ob = new THREE.CylinderGeometry(0.95, 1.55, 21.0, 4);
    ob.rotateY(Math.PI / 4);
    ob.translate(ox, baseG + 14.5, oz);
    addPart(stoneArr, ob);
    const tip = new THREE.ConeGeometry(0.95, 3.2, 4);
    tip.rotateY(Math.PI / 4);
    tip.translate(ox, baseG + 26.5, oz);
    addPart(goldArr, tip);
  }

  // 6) 루브르 박물관 궁전 날개 & 유리 피라미드 ((2860, -289))
  {
    const lx = 2860;
    const lz = -289;
    addBox(stoneArr, 165, 24, 34, lx, baseG + 12, lz - 72);
    addBox(stoneArr, 165, 24, 34, lx, baseG + 12, lz + 72);
    addBox(stoneArr, 34, 24, 150, lx - 68, baseG + 12, lz);
    const pyr = new THREE.ConeGeometry(25.0, 21.6, 4);
    pyr.rotateY(Math.PI / 4);
    pyr.translate(lx + 12, baseG + 10.8, lz);
    addPart(glassArr, pyr);
  }

  // 외곽 대지 베이스 & 센강 외곽 연장 (GLB ±1050m 밖)
  const surroundPad = new THREE.RingGeometry(1035, 3200, 48, 2);
  surroundPad.rotateX(-Math.PI / 2);
  surroundPad.translate(600, baseG - 0.15, -400);
  const padMat = new THREE.MeshStandardMaterial({ name: 'ParisOuterGround', color: 0x9c9586, roughness: 0.94 });
  const padMesh = new THREE.Mesh(surroundPad, padMat);
  padMesh.receiveShadow = true;
  root.add(padMesh);

  const stoneMat = new THREE.MeshStandardMaterial({ name: 'ParisHeroLimestone', color: 0xdfd5c2, roughness: 0.84, emissive: 0xd99b4e, emissiveIntensity: 0 });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'ParisZincRoof', color: 0x52606d, roughness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({ name: 'ParisGrandGlass', color: 0x6ba2be, roughness: 0.14, metalness: 0.65, emissive: 0xfde68a, emissiveIntensity: 0 });
  const goldMat = new THREE.MeshStandardMaterial({ name: 'ParisInvalidesGold', color: 0xf5c74c, roughness: 0.25, metalness: 0.88, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const greenMat = new THREE.MeshStandardMaterial({ name: 'ParisParkGreen', color: 0x3f6e3c, roughness: 0.92 });

  for (const [arr, mat, nm] of [
    [stoneArr, stoneMat, 'ParisHeroStone'],
    [slateArr, slateMat, 'ParisHeroSlate'],
    [glassArr, glassMat, 'ParisHeroGlass'],
    [goldArr, goldMat, 'ParisHeroGold'],
    [greenArr, greenMat, 'ParisOuterParks']
  ]) {
    if (!arr.length) continue;
    const m = new THREE.Mesh(mergeGeometries(arr), mat);
    m.name = nm;
    m.castShadow = !LITE && nm !== 'ParisOuterParks';
    m.receiveShadow = true;
    root.add(m);
  }

  model.add(root);
  model.userData.dioramaMask = [600, -400, 3200, 3200];

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.28, 0.88);
    stoneMat.emissiveIntensity = 0.20 * lit;
    glassMat.emissiveIntensity = 0.58 * lit;
    goldMat.emissiveIntensity = 0.68 * lit;
    if (root.userData._haussmannMat) root.userData._haussmannMat.emissiveIntensity = 0.22 * lit;
  }
  setNight(0);
  return { root, setNight };
}
