// 파리 광역 확장 & 주변 대명소 (paris-eiffel ±1km GLB 바깥 ±2.95km 오스만 시가지·센강·가로수 + 개선문·앵발리드·콩코르드·그랑팔레·루브르)
import { TV_BROWSER } from './tv-remote.js?v=375';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PARIS_BLDGS, PARIS_PARKS, PARIS_ROADS, PARIS_WATER, PARIS_TREES } from './data/paris-surround.js?v=375';
import { buildSurroundMetropolis } from './city-surround-common.js?v=375';

const LITE = TV_BROWSER;

function addBox(arr, w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  const q = g.index ? g.toNonIndexed() : g;
  arr.push(q);
}

function addPart(arr, geo) {
  const q = geo.index ? geo.toNonIndexed() : geo;
  arr.push(q);
}

function makeLimestoneAshlarTex(baseHex = '#ddd2bd') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    const y0 = row * 16;
    g.fillStyle = 'rgba(72,62,50,0.20)';
    g.fillRect(0, y0, 256, 1.5);
    const off = (row % 2) * 16;
    for (let col = 0; col < 8; col++) {
      const x0 = (col * 32 + off) % 256;
      const tone = 0.94 + ((Math.sin(row * 19.3 + col * 37.7) * 0.5 + 0.5) * 0.10);
      g.fillStyle = tone > 1.0 ? 'rgba(255,250,240,0.12)' : 'rgba(65,56,44,0.10)';
      g.fillRect(x0 + 1, y0 + 1.5, 30, 14);
      g.fillStyle = 'rgba(65,56,44,0.18)';
      g.fillRect(x0, y0, 1.5, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStarCobbleTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#736d65';
  g.fillRect(0, 0, 512, 512);
  const cx = 256, cy = 256;
  // 동심원 파리 포석(Pavé) 결 + 12방사선 별 문양 연석
  for (let r = 42; r <= 248; r += 18) {
    g.strokeStyle = r % 36 === 0 ? '#504b44' : 'rgba(60,55,50,0.45)';
    g.lineWidth = r % 36 === 0 ? 3 : 1.5;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = '#92897c';
  g.lineWidth = 5;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
    g.lineTo(cx + Math.cos(a) * 252, cy + Math.sin(a) * 252);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildParisSurround(model) {
  const root = new THREE.Group();
  root.name = 'ParisSurroundGroup';
  root.userData.overlay = true;

  const baseG = 0.58;
  const heroClear = [[37, -1714, 82], [1311, 200, 96], [1318, -857, 134], [1955, -802, 62], [2860, -289, 180]];

  const haussmannMat = buildSurroundMetropolis(root, {
    prefix: 'Paris',
    centerXZ: [600, -400],
    outerR: 3250,
    maxKeepR: 2550,
    baseG,
    groundHex: 0x4b4f56,
    bldgs: PARIS_BLDGS,
    parks: PARIS_PARKS,
    roads: PARIS_ROADS,
    water: PARIS_WATER,
    trees: PARIS_TREES,
    heroClear,
    wallTheme: {
      base: '#ded3c0',
      stoneLine: 'rgba(104,92,78,0.24)',
      winDay: '#202936',
      balcony: '#232830',
      arcade: '#29241f'
    },
    roofHex: '#3c4654',
    isGlassCol: [0.58, 0.68, 0.78],
    isStoneCol: [0.90, 0.85, 0.76]
  });

  const stoneArr = [];
  const darkStoneArr = [];
  const slateArr = [];
  const glassArr = [];
  const goldArr = [];
  const bronzeArr = [];

  // 1) 에투알(샤를 드골) 광장 72m 풍화 화강암 원형 포석 광장 & 조각 부조 개선문 ((37, -1714))
  {
    const ax = 37;
    const az = -1714;
    const cobbleMat = new THREE.MeshStandardMaterial({
      name: 'ParisStarCobble',
      color: 0xffffff,
      map: makeStarCobbleTex(),
      roughness: 0.90,
      metalness: 0.04
    });
    const plazaDisk = new THREE.CylinderGeometry(72, 74, 0.34, 40);
    plazaDisk.translate(ax, baseG + 0.04, az);
    const plazaMesh = new THREE.Mesh(plazaDisk, cobbleMat);
    plazaMesh.name = 'ParisStarPlazaDisk';
    plazaMesh.receiveShadow = true;
    root.add(plazaMesh);

    // 외곽 연석 고리 + 중심 타원 기단
    addBox(darkStoneArr, 52, 0.9, 30, ax, baseG + 0.45, az);
    for (const sx of [-14.5, 14.5]) {
      for (const sz of [-6.8, 6.8]) {
        addBox(stoneArr, 14.2, 31, 8.6, ax + sx, baseG + 15.8, az + sz);
        // 샹젤리제·라 마르세예즈 부조 기단 & 코니스 단차
        addBox(stoneArr, 15.2, 4.4, 9.6, ax + sx, baseG + 6.4, az + sz);
        addBox(darkStoneArr, 14.8, 0.9, 9.2, ax + sx, baseG + 20.5, az + sz);
      }
    }
    for (const sx of [-14.5, 14.5]) addBox(stoneArr, 14.2, 10, 22.6, ax + sx, baseG + 27.2, az);
    // 실제 3D 배럴 볼트 내부 음영 캐비티 (정면+측면 개방 아치 천장)
    const vaultN = new THREE.CylinderGeometry(9.0, 9.0, 22.4, 16, 1, true, 0, Math.PI);
    vaultN.rotateZ(Math.PI / 2);
    vaultN.rotateY(Math.PI / 2);
    vaultN.translate(ax, baseG + 21.8, az);
    addPart(darkStoneArr, vaultN);
    // 상단 엔태블러처·아틱층·돌출 처마띠
    addBox(darkStoneArr, 48.0, 2.2, 26.0, ax, baseG + 32.0, az);
    addBox(stoneArr, 45.2, 14.8, 23.0, ax, baseG + 40.5, az);
    addBox(darkStoneArr, 47.8, 2.0, 25.4, ax, baseG + 48.2, az);
    addBox(slateArr, 46.8, 1.8, 24.4, ax, baseG + 49.8, az);
    // 무명용사의 묘 성화(황금·청동판)
    addBox(bronzeArr, 5.4, 0.4, 3.6, ax, baseG + 1.05, az);
    addBox(goldArr, 0.9, 1.4, 0.9, ax, baseG + 1.7, az);
  }

  // 2) 앵발리드 황금 돔 & 중정 궁전 ((1311, 200))
  {
    const ix = 1311;
    const iz = 200;
    addBox(stoneArr, 76, 26, 76, ix, baseG + 13, iz);
    addBox(slateArr, 78, 3, 78, ix, baseG + 26.5, iz);
    const drum = new THREE.CylinderGeometry(17.5, 19.2, 26, 20);
    drum.translate(ix, baseG + 40, iz);
    addPart(stoneArr, drum);
    const dome = new THREE.SphereGeometry(17.4, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
    dome.scale(1, 1.32, 1);
    dome.translate(ix, baseG + 53, iz);
    addPart(goldArr, dome);
    const lantern = new THREE.CylinderGeometry(2.6, 3.4, 10, 10);
    lantern.translate(ix, baseG + 78, iz);
    addPart(goldArr, lantern);
    const spire = new THREE.ConeGeometry(2.4, 18, 10);
    spire.translate(ix, baseG + 91, iz);
    addPart(goldArr, spire);
  }

  // 3) 그랑 팔레 베유 에포크 유리 궁전 ((1318, -857))
  {
    const gx = 1318;
    const gz = -857;
    addBox(stoneArr, 188, 20, 54, gx, baseG + 10, gz, 0.25);
    const nave = new THREE.CylinderGeometry(21, 21, 178, 18, 1, false, 0, Math.PI);
    nave.rotateZ(Math.PI / 2);
    nave.rotateY(0.25);
    nave.translate(gx, baseG + 21, gz);
    addPart(glassArr, nave);
    addBox(bronzeArr, 180, 1.2, 4.0, gx, baseG + 42.5, gz, 0.25);
  }

  // 4) 콩코르드 광장 8각형 화강암 바닥 & 룩소르 오벨리스크 ((1955, -802))
  {
    const ox = 1955;
    const oz = -802;
    const oct = new THREE.CylinderGeometry(58, 60, 0.35, 8);
    oct.translate(ox, baseG + 0.14, oz);
    addPart(darkStoneArr, oct);
    addBox(stoneArr, 6.2, 4.5, 6.2, ox, baseG + 2.4, oz);
    const ob = new THREE.CylinderGeometry(0.95, 1.55, 21.0, 4);
    ob.rotateY(Math.PI / 4);
    ob.translate(ox, baseG + 14.5, oz);
    addPart(stoneArr, ob);
    const tip = new THREE.ConeGeometry(0.95, 3.2, 4);
    tip.rotateY(Math.PI / 4);
    tip.translate(ox, baseG + 26.5, oz);
    addPart(goldArr, tip);
  }

  // 5) 루브르 박물관 궁전 날개(만사르 지붕 + 파빌리온) & 유리 피라미드 ((2860, -289))
  {
    const lx = 2860;
    const lz = -289;
    addBox(stoneArr, 172, 23, 34, lx, baseG + 11.5, lz - 74);
    addBox(slateArr, 174, 5.5, 32, lx, baseG + 25.5, lz - 74);
    addBox(stoneArr, 172, 23, 34, lx, baseG + 11.5, lz + 74);
    addBox(slateArr, 174, 5.5, 32, lx, baseG + 25.5, lz + 74);
    addBox(stoneArr, 34, 23, 152, lx - 72, baseG + 11.5, lz);
    addBox(slateArr, 32, 6.5, 154, lx - 72, baseG + 26.0, lz);
    addBox(darkStoneArr, 130, 0.5, 114, lx, baseG + 0.12, lz);
    const pyr = new THREE.ConeGeometry(25.2, 21.6, 4);
    pyr.rotateY(Math.PI / 4);
    pyr.translate(lx + 12, baseG + 10.8, lz);
    addPart(glassArr, pyr);
  }

  const stoneMat = new THREE.MeshStandardMaterial({ name: 'ParisHeroLimestone', color: 0xddd2bd, map: makeLimestoneAshlarTex('#ddd2bd'), roughness: 0.84, emissive: 0xd99b4e, emissiveIntensity: 0 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ name: 'ParisDarkStone', color: 0x9e9588, roughness: 0.88, emissive: 0x8c6230, emissiveIntensity: 0 });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'CityBuildingRoof', color: 0x3b4450, roughness: 0.62, metalness: 0.24 });
  const glassMat = new THREE.MeshStandardMaterial({ name: 'LouvreGlass', color: 0x76b4d2, roughness: 0.10, metalness: 0.78, emissive: 0xfde68a, emissiveIntensity: 0 });
  const goldMat = new THREE.MeshStandardMaterial({ name: 'ParisInvalidesGold', color: 0xf7c948, roughness: 0.22, metalness: 0.90, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const bronzeMat = new THREE.MeshStandardMaterial({ name: 'DarkSteel', color: 0x2b3038, roughness: 0.48, metalness: 0.72, emissive: 0xd97706, emissiveIntensity: 0 });

  for (const [arr, mat, nm] of [
    [stoneArr, stoneMat, 'ParisHeroStone'],
    [darkStoneArr, darkStoneMat, 'ParisHeroDarkStone'],
    [slateArr, slateMat, 'ParisHeroSlate'],
    [glassArr, glassMat, 'ParisHeroGlass'],
    [goldArr, goldMat, 'ParisHeroGold'],
    [bronzeArr, bronzeMat, 'ParisHeroBronze']
  ]) {
    if (!arr.length) continue;
    const m = new THREE.Mesh(mergeGeometries(arr), mat);
    m.name = nm;
    m.castShadow = !LITE;
    m.receiveShadow = true;
    root.add(m);
  }

  model.add(root);
  model.userData.dioramaMask = [600, -400, 3250, 3250];

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.28, 0.88);
    stoneMat.emissiveIntensity = 0.24 * lit;
    darkStoneMat.emissiveIntensity = 0.16 * lit;
    glassMat.emissiveIntensity = 0.56 * lit;
    goldMat.emissiveIntensity = 0.72 * lit;
    bronzeMat.emissiveIntensity = 0.12 * lit;
    if (haussmannMat) haussmannMat.emissiveIntensity = 1.12 * lit;
  }
  setNight(0);
  return { root, setNight };
}
