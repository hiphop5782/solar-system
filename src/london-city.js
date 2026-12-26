// 런던 광역 확장 & 주변 대명소 (london-bigben ±1km GLB 바깥 ±3.55km 시가지 + 버킹엄궁·세인트폴·더 샤드·타워브리지)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LONDON_BLDGS, LONDON_PARKS } from './data/london-surround.js?v=300';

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

function makeSurroundWindowTex(bg = '#d0c9bc', win = '#334155', lit = false) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = lit ? '#000000' : bg;
  ctx.fillRect(0, 0, 128, 256);
  for (let r = 0; r < 16; r++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = lit ? (((r * 5 + col * 13) % 3 !== 0) ? '#fde68a' : '#0f172a') : win;
      ctx.fillRect(col * 16 + 3, r * 16 + 4, 10, 9);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildLondonSurround(model) {
  const root = new THREE.Group();
  root.name = 'LondonSurroundGroup';
  root.userData.dioramaMask = [900, -350, 3650, 3650];

  const baseG = 1.0;
  const stoneArr = [];
  const towerSteelArr = [];
  const shardGlassArr = [];
  const slateArr = [];
  const greenArr = [];

  // 1) ±3.55km 런던 시가지 외곽 블록 (InstancedMesh + 절차적 창문 텍스처)
  const bN = Math.floor(LONDON_BLDGS.length / 7);
  if (bN > 0) {
    const unitB = new THREE.BoxGeometry(1, 1, 1);
    unitB.translate(0, 0.5, 0);
    const bodyMat = new THREE.MeshStandardMaterial({
      name: 'LondonCityBody',
      color: 0xffffff,
      map: makeSurroundWindowTex('#cdc6b8', '#3e4756', false),
      emissiveMap: makeSurroundWindowTex('#000000', '#fde68a', true),
      roughness: 0.76,
      metalness: 0.16,
      emissive: 0xffd596,
      emissiveIntensity: 0
    });
    const inst = new THREE.InstancedMesh(unitB, bodyMat, bN);
    inst.name = 'LondonSurroundBuildings';
    inst.castShadow = false;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const heroClear = [[2641, -423, 75], [1815, -1458, 115], [3375, -824, 95], [-1199, -78, 95]];
    let ptr = 0;
    for (let i = 0; i < bN; i++) {
      const o = i * 7;
      const cx = LONDON_BLDGS[o];
      const cz = LONDON_BLDGS[o + 1];
      if (Math.hypot(cx - 900, cz + 350) > 2850) continue;
      if (heroClear.some(([hx, hz, hr]) => Math.hypot(cx - hx, cz - hz) < hr)) continue;
      const w = LONDON_BLDGS[o + 2];
      const d = LONDON_BLDGS[o + 3];
      const rot = (LONDON_BLDGS[o + 4] * Math.PI) / 180;
      const h = LONDON_BLDGS[o + 5];
      const isGlass = LONDON_BLDGS[o + 6];
      dummy.position.set(cx, baseG, cz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      inst.setMatrixAt(ptr, dummy.matrix);
      const tone = 0.85 + ((i * 31) % 21) * 0.012;
      if (isGlass) col.setRGB(0.45 * tone, 0.62 * tone, 0.76 * tone);
      else col.setRGB(0.76 * tone, 0.70 * tone, 0.64 * tone);
      inst.setColorAt(ptr, col);
      ptr++;
    }
    inst.count = ptr;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
    root.userData._londonBodyMat = bodyMat;
  }

  for (let i = 0; i + 3 < LONDON_PARKS.length; i += 4) {
    addBox(greenArr, LONDON_PARKS[i + 2], 0.3, LONDON_PARKS[i + 3], LONDON_PARKS[i], baseG + 0.15, LONDON_PARKS[i + 1]);
  }

  // 2) 더 샤드 (The Shard, 309.6m, (2641, -423)) — 예각 4면 피라미드 첨탑 유리 마천루
  {
    const sx = 2641;
    const sz = -423;
    const shard = new THREE.CylinderGeometry(1.5, 29.0, 309.6, 4);
    shard.rotateY(Math.PI / 4);
    shard.translate(sx, baseG + 154.8, sz);
    addPart(shardGlassArr, shard);
    const crownS = new THREE.CylinderGeometry(0.4, 4.0, 42.0, 4);
    crownS.translate(sx, baseG + 292.0, sz);
    addPart(shardGlassArr, crownS);
  }

  // 3) 세인트 폴 대성당 (St. Paul's Cathedral, (1815, -1458))
  {
    const px = 1815;
    const pz = -1458;
    addBox(stoneArr, 145, 28, 65, px, baseG + 14, pz);
    const drum = new THREE.CylinderGeometry(20.5, 22.0, 34, 24);
    drum.translate(px, baseG + 45, pz);
    addPart(stoneArr, drum);
    const dome = new THREE.SphereGeometry(20.2, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
    dome.scale(1, 1.28, 1);
    dome.translate(px, baseG + 62, pz);
    addPart(slateArr, dome);
    const lantern = new THREE.ConeGeometry(3.2, 20, 8);
    lantern.translate(px, baseG + 96, pz);
    addPart(stoneArr, lantern);
    // 서쪽 쌍둥이 바로크 탑
    for (const dz of [-18, 18]) {
      addBox(stoneArr, 11, 56, 11, px - 64, baseG + 28, pz + dz);
    }
  }

  // 4) 타워 브리지 (Tower Bridge, (3410, -534)) — 65m 고딕 석조 쌍둥이 주탑 + 양안 접속교·현수 체인·상부 보행교
  {
    const tx = 3410;
    const tz = -534;
    // 주교각 (남-북) & 강 양안 석조 교대 (템스강 남북안까지 빈틈없이 연결!)
    for (const side of [-1, 1]) {
      const zT = tz + side * 48;
      addBox(stoneArr, 24, 16, 26, tx, baseG + 7, zT);
      addBox(stoneArr, 16, 48, 16, tx, baseG + 24, zT);
      const sp = new THREE.ConeGeometry(8.5, 20, 4);
      sp.rotateY(Math.PI / 4);
      sp.translate(tx, baseG + 58, zT);
      addPart(slateArr, sp);
      // 강 양안 석조 교대 피어 (z ± 185m) + 사선 현수 체인 아치
      const zA = tz + side * 188;
      addBox(stoneArr, 24, 14, 24, tx, baseG + 7, zA);
      addBox(stoneArr, 14, 10, 14, tx, baseG + 19, zA);
      const chainLen = Math.hypot(140, 26);
      const pitch = Math.atan2(26, 140) * (side > 0 ? 1 : -1);
      const ch = new THREE.BoxGeometry(1.4, 1.4, chainLen);
      ch.rotateX(pitch);
      for (const bx of [-8.5, 8.5]) {
        const g1 = ch.clone();
        g1.translate(tx + bx, baseG + 31, tz + side * 118);
        addPart(towerSteelArr, g1);
      }
    }
    // 상단 스카이워크 & 중앙 도개교 + 양안 접속 고가도로 (총 410m 강 양안 완전 연결!)
    for (const bx of [-6.0, 6.0]) addBox(towerSteelArr, 2.8, 3.8, 98, tx + bx, baseG + 43, tz);
    addBox(towerSteelArr, 22.0, 3.5, 410, tx, baseG + 9.0, tz);
    addBox(stoneArr, 38, 28, 38, 3375, baseG + 14, -824); // 런던탑 화이트 타워
  }

  // 5) 버킹엄 궁전 (Buckingham Palace, (-1199, -78))
  {
    const bx = -1199;
    const bz = -78;
    addBox(stoneArr, 24, 24, 108, bx, baseG + 12, bz);
    addBox(stoneArr, 46, 24, 22, bx + 24, baseG + 12, bz - 42);
    addBox(stoneArr, 46, 24, 22, bx + 24, baseG + 12, bz + 42);
  }

  // 외곽 대지판 (GLB ±1050m 바깥 템스강 축 포함)
  const surroundPad = new THREE.RingGeometry(1035, 3450, 48, 2);
  surroundPad.rotateX(-Math.PI / 2);
  surroundPad.translate(900, baseG - 0.15, -350);
  const padMat = new THREE.MeshStandardMaterial({ name: 'LondonOuterGround', color: 0x878b84, roughness: 0.94 });
  const padMesh = new THREE.Mesh(surroundPad, padMat);
  padMesh.receiveShadow = true;
  root.add(padMesh);

  const stoneMat = new THREE.MeshStandardMaterial({ name: 'LondonPortlandStone', color: 0xd9d2c3, roughness: 0.85, emissive: 0xd99b4e, emissiveIntensity: 0 });
  const steelMat = new THREE.MeshStandardMaterial({ name: 'TowerBridgeBlueSteel', color: 0x38bdf8, roughness: 0.35, metalness: 0.65, emissive: 0x0284c7, emissiveIntensity: 0 });
  const shardMat = new THREE.MeshStandardMaterial({ name: 'LondonShardGlass', color: 0x67a7cc, roughness: 0.12, metalness: 0.78, emissive: 0x7dd3fc, emissiveIntensity: 0 });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'LondonLeadRoof', color: 0x475569, roughness: 0.52, metalness: 0.42 });
  const greenMat = new THREE.MeshStandardMaterial({ name: 'LondonRoyalParkGreen', color: 0x396935, roughness: 0.92 });

  for (const [arr, mat, nm] of [
    [stoneArr, stoneMat, 'LondonHeroStone'],
    [towerSteelArr, steelMat, 'LondonTowerBridgeSteel'],
    [shardGlassArr, shardMat, 'LondonShard'],
    [slateArr, slateMat, 'LondonHeroSlate'],
    [greenArr, greenMat, 'LondonOuterParks']
  ]) {
    if (!arr.length) continue;
    const m = new THREE.Mesh(mergeGeometries(arr), mat);
    m.name = nm;
    m.castShadow = !LITE && nm !== 'LondonOuterParks';
    m.receiveShadow = true;
    root.add(m);
  }

  model.add(root);
  model.userData.dioramaMask = [900, -350, 3650, 3650];

  function setNight(b) {
    const lit = THREE.MathUtils.smoothstep(b, 0.28, 0.88);
    stoneMat.emissiveIntensity = 0.20 * lit;
    steelMat.emissiveIntensity = 0.52 * lit;
    shardMat.emissiveIntensity = 0.62 * lit;
    if (root.userData._londonBodyMat) root.userData._londonBodyMat.emissiveIntensity = 0.25 * lit;
  }
  setNight(0);
  return { root, setNight };
}
