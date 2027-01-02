// 런던 광역 확장 & 주변 대명소 (london-bigben ±1km GLB 바깥 ±3.55km 시가지·템스강·가로수 + 버킹엄궁·세인트폴·더 샤드·타워브리지)
import { TV_BROWSER } from './tv-remote.js?v=376';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LONDON_BLDGS, LONDON_PARKS, LONDON_ROADS, LONDON_WATER, LONDON_TREES } from './data/london-surround.js?v=376';
import { buildSurroundMetropolis } from './city-surround-common.js?v=376';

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

function makePortlandAshlarTex(baseHex = '#d5cdbd') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    const y0 = row * 16;
    g.fillStyle = 'rgba(56,52,46,0.22)';
    g.fillRect(0, y0, 256, 1.5);
    const off = (row % 2) * 16;
    for (let col = 0; col < 8; col++) {
      const x0 = (col * 32 + off) % 256;
      const shade = Math.sin(row * 23.1 + col * 41.3);
      g.fillStyle = shade > 0 ? 'rgba(255,252,244,0.10)' : 'rgba(48,45,40,0.14)';
      g.fillRect(x0 + 1, y0 + 1.5, 30, 14);
      g.fillStyle = 'rgba(48,45,40,0.20)';
      g.fillRect(x0, y0, 1.5, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildLondonSurround(model) {
  const root = new THREE.Group();
  root.name = 'LondonSurroundGroup';
  root.userData.overlay = true;

  const baseG = 0.58;
  const heroClear = [[2641, -423, 82], [1815, -1458, 120], [3375, -824, 98], [-1199, -78, 102]];
  // 동쪽 템스강 하류(Wapping→Greenwich) 자연 곡선 연장 — 타워 브리지 아래 절단면 제거
  const londonWaterExt = [
    ...LONDON_WATER,
    3727.1, -358.5, 3910.0, -295.0, 124,
    3910.0, -295.0, 4120.0, -238.0, 128,
    4120.0, -238.0, 4350.0, -195.0, 132,
    4350.0, -195.0, 4620.0, -165.0, 136
  ];

  // 동쪽 워핑(Wapping)·세인트캐서린독·버몬지(Rotherhithe) 스카이라인 채움 (OSM 3.55km 밖 타워브리지 동쪽 빈 검은 여백 해소)
  const londonBldgsExt = [...LONDON_BLDGS];
  for (let gx = 3560; gx <= 4320; gx += 74) {
    for (let gz = -1320; gz <= 420; gz += 76) {
      if (Math.hypot(gx - 900, gz + 350) > 3520) continue;
      // 템스 동쪽 곡선 중심선(-358..-165) 피함
      const t = Math.max(0, Math.min(1, (gx - 3550) / 1070));
      const rz = -430 + t * 265;
      if (Math.abs(gz - rz) < 165) continue;
      const seed = Math.abs(Math.sin(gx * 0.137 + gz * 0.293));
      if (seed < 0.18) continue;
      const w = 26 + ((seed * 31) % 28);
      const d = 24 + ((seed * 47) % 26);
      const h = 16 + ((seed * 59) % 22);
      const yawDeg = t * 14 - 22 + (((seed * 17) % 1) - 0.5) * 14;
      londonBldgsExt.push(gx + (seed - 0.5) * 16, gz + (((seed * 7) % 1) - 0.5) * 14, w, d, yawDeg, h, seed > 0.72 ? 1 : 0);
    }
  }

  const londonMat = buildSurroundMetropolis(root, {
    prefix: 'London',
    centerXZ: [900, -350],
    outerR: 3850,
    maxKeepR: 3550,
    baseG,
    groundHex: 0x3f444b,
    bldgs: londonBldgsExt,
    parks: LONDON_PARKS,
    roads: LONDON_ROADS,
    water: londonWaterExt,
    trees: LONDON_TREES,
    heroClear,
    wallTheme: {
      base: '#cbc2b0',
      stoneLine: 'rgba(84,78,70,0.24)',
      winDay: '#1e2836',
      balcony: '#252b34',
      arcade: '#22262e'
    },
    roofHex: '#333b46',
    isGlassCol: [0.48, 0.64, 0.78],
    isStoneCol: [0.80, 0.75, 0.68]
  });

  const stoneArr = [];
  const towerSteelArr = [];
  const bridgeRoadArr = [];
  const shardGlassArr = [];
  const slateArr = [];
  const goldArr = [];

  // 1) 더 샤드 (The Shard, 309.6m, (2641, -423)) — 8면 예각 유리 파사드 & 발광 첨탑
  {
    const sx = 2641;
    const sz = -423;
    const baseP = new THREE.CylinderGeometry(18, 31, 95, 8);
    baseP.rotateY(Math.PI / 8);
    baseP.translate(sx, baseG + 47.5, sz);
    addPart(shardGlassArr, baseP);
    const midP = new THREE.CylinderGeometry(5.5, 18.5, 165, 6);
    midP.rotateY(Math.PI / 6);
    midP.translate(sx, baseG + 175, sz);
    addPart(shardGlassArr, midP);
    const crownS = new THREE.CylinderGeometry(0.4, 5.2, 54.0, 4);
    crownS.translate(sx, baseG + 284.0, sz);
    addPart(shardGlassArr, crownS);
  }

  // 2) 세인트 폴 대성당 (St. Paul's Cathedral, (1815, -1458)) — 페리스타일 원형 돔·바로크 쌍탑
  {
    const px = 1815;
    const pz = -1458;
    addBox(stoneArr, 145, 28, 65, px, baseG + 14, pz);
    addBox(stoneArr, 58, 28, 96, px + 8, baseG + 14, pz);
    const drum = new THREE.CylinderGeometry(20.5, 22.0, 34, 24);
    drum.translate(px, baseG + 45, pz);
    addPart(stoneArr, drum);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      addBox(stoneArr, 2.2, 18, 2.2, px + Math.cos(a) * 23.0, baseG + 41, pz + Math.sin(a) * 23.0, -a);
    }
    const dome = new THREE.SphereGeometry(20.2, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
    dome.scale(1, 1.28, 1);
    dome.translate(px, baseG + 62, pz);
    addPart(slateArr, dome);
    const lantern = new THREE.CylinderGeometry(3.2, 3.8, 12, 10);
    lantern.translate(px, baseG + 92, pz);
    addPart(stoneArr, lantern);
    const crossOrb = new THREE.SphereGeometry(2.2, 10, 8);
    crossOrb.translate(px, baseG + 102, pz);
    addPart(goldArr, crossOrb);
    for (const dz of [-18, 18]) {
      addBox(stoneArr, 11, 56, 11, px - 64, baseG + 28, pz + dz);
      const sp = new THREE.ConeGeometry(4.8, 14, 8);
      sp.translate(px - 64, baseG + 63, pz + dz);
      addPart(slateArr, sp);
    }
  }

  // 3) 타워 브리지 (Tower Bridge, (3410, -534)) & 런던탑 (3375, -824)
  {
    const tx = 3410;
    const tz = -534;
    for (const side of [-1, 1]) {
      const zT = tz + side * 48;
      // 강바닥 y = -2.2m까지 잠긴 화강암 수중 교각 기초 + 고딕 주탑
      addBox(stoneArr, 26, 19, 28, tx, baseG + 5.5, zT);
      addBox(stoneArr, 16, 48, 16, tx, baseG + 24, zT);
      for (const cx of [-6.5, 6.5]) {
        for (const cz of [-6.5, 6.5]) {
          addBox(stoneArr, 3.2, 54, 3.2, tx + cx, baseG + 27, zT + cz);
        }
      }
      // 고딕 주탑 첨두 아치 창문 리세스
      for (const wy of [19, 30, 41]) {
        addBox(bridgeRoadArr, 3.2, 6.2, 16.4, tx, baseG + wy, zT);
        addBox(bridgeRoadArr, 16.4, 6.2, 3.2, tx, baseG + wy, zT);
      }
      const sp = new THREE.ConeGeometry(8.5, 20, 4);
      sp.rotateY(Math.PI / 4);
      sp.translate(tx, baseG + 58, zT);
      addPart(slateArr, sp);

      // 양안 앵커리지 석조 교대 + 헤리티지 블루 현수 케이블 + 수직 행거
      const zA = tz + side * 195;
      addBox(stoneArr, 26, 16, 24, tx, baseG + 6, zA);
      addBox(stoneArr, 14, 12, 14, tx, baseG + 20, zA);
      const chainLen = Math.hypot(146, 26);
      const pitch = Math.atan2(26, 146) * (side > 0 ? 1 : -1);
      const ch = new THREE.BoxGeometry(1.4, 1.4, chainLen);
      ch.rotateX(pitch);
      for (const bx of [-8.8, 8.8]) {
        const g1 = ch.clone();
        g1.translate(tx + bx, baseG + 31, tz + side * 121);
        addPart(towerSteelArr, g1);
        for (let r = 1; r <= 5; r++) {
          const zr = tz + side * (66 + r * 22);
          const yrTop = baseG + 43 - (r / 6) * 24;
          const hRod = yrTop - (baseG + 10);
          addBox(towerSteelArr, 0.5, hRod, 0.5, tx + bx, baseG + 10 + hRod * 0.5, zr);
        }
      }
    }
    // 고가 보행 브리지 & 측면 강철 난간 트러스
    for (const bx of [-6.0, 6.0]) addBox(towerSteelArr, 3.0, 4.0, 98, tx + bx, baseG + 43, tz);
    for (const bx of [-10.8, 10.8]) addBox(towerSteelArr, 1.2, 2.2, 430, tx + bx, baseG + 11.2, tz);
    // 실제 짙은 아스팔트 도로 데크 (형광 파랑 제거!) + 석조 보도 연석
    addBox(bridgeRoadArr, 18.4, 2.2, 430, tx, baseG + 8.8, tz);
    for (const bx of [-9.8, 9.8]) addBox(stoneArr, 1.6, 2.6, 430, tx + bx, baseG + 9.1, tz);

    // 런던탑 (화이트 타워 석조 아치 창호 & 4 모퉁이 망루)
    addBox(stoneArr, 38, 28, 38, 3375, baseG + 14, -824);
    for (const wy of [9.5, 19.0]) {
      for (const wo of [-10, 0, 10]) {
        addBox(bridgeRoadArr, 2.2, 4.4, 39.2, 3375 + wo, baseG + wy, -824);
        addBox(bridgeRoadArr, 39.2, 4.4, 2.2, 3375, baseG + wy, -824 + wo);
      }
    }
    for (const wx of [-17, 17]) {
      for (const wz of [-17, 17]) {
        addBox(stoneArr, 7, 34, 7, 3375 + wx, baseG + 17, -824 + wz);
        const cap = new THREE.ConeGeometry(4.5, 7, 8);
        cap.translate(3375 + wx, baseG + 37.5, -824 + wz);
        addPart(slateArr, cap);
      }
    }
  }

  // 4) 버킹엄 궁전 & 빅토리아 여왕 기념비 ((-1199, -78))
  {
    const bx = -1199;
    const bz = -78;
    addBox(stoneArr, 24, 24, 108, bx, baseG + 12, bz);
    addBox(stoneArr, 48, 24, 22, bx + 24, baseG + 12, bz - 43);
    addBox(stoneArr, 48, 24, 22, bx + 24, baseG + 12, bz + 43);
    const vpl = new THREE.CylinderGeometry(18, 20, 1.2, 24);
    vpl.translate(bx + 76, baseG + 0.6, bz);
    addPart(stoneArr, vpl);
    const vmon = new THREE.CylinderGeometry(2.6, 4.2, 22, 8);
    vmon.translate(bx + 76, baseG + 12, bz);
    addPart(stoneArr, vmon);
    const vtop = new THREE.SphereGeometry(2.2, 10, 8);
    vtop.translate(bx + 76, baseG + 25, bz);
    addPart(goldArr, vtop);
  }

  const stoneMat = new THREE.MeshStandardMaterial({ name: 'LondonPortlandStone', color: 0xd5cdbd, map: makePortlandAshlarTex('#d5cdbd'), roughness: 0.86, emissive: 0xd99b4e, emissiveIntensity: 0 });
  const steelMat = new THREE.MeshStandardMaterial({ name: 'TowerBridgeBlueSteel', color: 0x4b80ab, roughness: 0.34, metalness: 0.66, emissive: 0x164266, emissiveIntensity: 0 });
  const roadDeckMat = new THREE.MeshStandardMaterial({ name: 'BridgeDeck', color: 0x262c34, roughness: 0.78, metalness: 0.12 });
  const shardMat = new THREE.MeshStandardMaterial({ name: 'LondonShardGlass', color: 0x72b6d9, roughness: 0.08, metalness: 0.85, emissive: 0x7dd3fc, emissiveIntensity: 0 });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'CityBuildingRoof', color: 0x3b4450, roughness: 0.56, metalness: 0.36 });
  const goldMat = new THREE.MeshStandardMaterial({ name: 'ParisInvalidesGold', color: 0xf7c948, roughness: 0.24, metalness: 0.88, emissive: 0xf59e0b, emissiveIntensity: 0 });

  for (const [arr, mat, nm] of [
    [stoneArr, stoneMat, 'LondonHeroStone'],
    [towerSteelArr, steelMat, 'LondonTowerBridgeSteel'],
    [bridgeRoadArr, roadDeckMat, 'LondonTowerBridgeDeck'],
    [shardGlassArr, shardMat, 'LondonShard'],
    [slateArr, slateMat, 'LondonHeroSlate'],
    [goldArr, goldMat, 'LondonHeroGold']
  ]) {
    if (!arr.length) continue;
    const m = new THREE.Mesh(mergeGeometries(arr), mat);
    m.name = nm;
    m.castShadow = !LITE;
    m.receiveShadow = true;
    root.add(m);
  }

  model.add(root);
  model.userData.dioramaMask = [900, -350, 3850, 3850];

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.28, 0.88);
    stoneMat.emissiveIntensity = 0.24 * lit;
    steelMat.emissiveIntensity = 0.32 * lit;
    shardMat.emissiveIntensity = 0.54 * lit;
    goldMat.emissiveIntensity = 0.68 * lit;
    if (londonMat) londonMat.emissiveIntensity = 1.12 * lit;
  }
  setNight(0);
  return { root, setNight };
}
