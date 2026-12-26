// 명소 덧씌우기: Gemini GLB 파일은 그대로 두고, 불러온 사본에서 옛 명소만 감춘 뒤 실제 모습을 본뜬 새 모델을 붙임.
// 대상: N서울타워(서울 본 모델), 이순신·세종대왕 동상(광화문 청크), 도쿄타워, 자유의 여신상.
import * as THREE from 'three';
import { buildGwanghwamunGate, buildGwanghwamunProps } from './gwanghwamun-gate.js?v=300';
import { applyPaving } from './world-pave.js?v=300';
import { applyCurtainWalls, setCurtainWallNight } from './gangnam-detail.js?v=300';
import { buildGyeongbokgung, clearOldGyeongbokgung, cutPondTerrain } from './gyeongbokgung.js?v=300';
import { build63, clearOld63, buildDDP, clearOldDDP, buildSevit, clearOldSevit } from './seoul-icons.js?v=300';
import { buildMuseum, clearOldMuseum } from './museum-kr.js?v=300';
import { buildSeoulStation, clearOldSeoulStation } from './seoul-station.js?v=300';
import { buildSeoulCityHall, clearOldCityHall } from './seoul-cityhall.js?v=300';
import { buildMyeongdongCathedral, clearOldCathedral } from './myeongdong-cathedral.js?v=300';
import { buildBusanSurround } from './busan-surround.js?v=300';
import { buildBusanCore } from './busan-core.js?v=300';
import { buildHarborBridge } from './busan-harbor-bridge.js?v=300';
import { buildNYHarbor } from './ny-harbor.js?v=300';
import { buildSungnyemunSite } from './sungnyemun-site.js?v=300';
import { attachLocalReflection } from './local-reflection.js?v=300';
import { buildYiSunsinStatue, buildSejongStatue, buildNamsanTower, buildTokyoTower, buildLibertyStatue, envCube, setEnvNight } from './landmark-models.js?v=300';
import { buildParisEiffelHero, buildLondonBigBenHero, buildRomeColosseumHero, buildSydneyOperaHero, buildAgraTajHero, buildRioChristHero } from './overseas-heroes.js?v=300';
import { buildParisSurround } from './paris-city.js?v=301';
import { buildLondonSurround } from './london-city.js?v=301';

const LITE_MODE = typeof location !== 'undefined' && /(?:\?|&)lite=1/.test(location.search);

const CURTAIN_WALL_IDS = new Set([
  'city-gangnam-yeoksam', 'city-coex-samsung', 'city-yeouido-63-mapo', 'city-yeouido-west-assembly',
  'city-jamsil-lotte', 'city-sinsa-apgujeong', 'city-seocho-arts', 'city-euljiro-jongno',
  'city-seoul-cityhall', 'city-sungnyemun-seosomun', 'city-chungmuro-myeongdong', 'city-gangseo-magok',
  'city-sangam-dmc', 'city-guro-gasan', 'city-seongsu-forest', 'city-cheongnyangni-koreauniv',
  'city-dongdaemun', 'namsan-seoul-station',
  'kr-busan-haeundae', 'kr-busan-gwangalli', 'kr-busan-nampodong', 'kr-incheon-songdo',
  'kr-daejeon-expo', 'kr-daegu-83tower', 'kr-sejong-lake', 'kr-ulsan-taehwagang', 'kr-gwangju-acc',
  'tokyo-tower', 'jp-tokyo-asakusa', 'jp-tokyo-shibuya', 'jp-yokohama-minato',
  'jp-tokyo-shinjuku', 'jp-osaka-castle', 'jp-hiroshima-peace', 'jp-sapporo-odori',
  'dubai-burj', 'sg-marina-bay', 'hk-victoria-harbour', 'tw-taipei-101',
  'london-bigben', 'sydney-opera', 'ny-liberty'
]);

const ROAD_PAVE_IDS = new Set([
  'city-gangnam-yeoksam', 'city-seoul-cityhall', 'namsan-seoul-station',
  'city-sungnyemun-seosomun', 'city-yeouido-63-mapo', 'city-coex-samsung',
  'jp-tokyo-shibuya', 'jp-tokyo-asakusa', 'jp-tokyo-shinjuku',
  'paris-eiffel', 'london-bigben', 'kr-busan-haeundae',
  'dubai-burj', 'sg-marina-bay', 'hk-victoria-harbour', 'tw-taipei-101', 'es-sagrada-familia'
]);

const LOCAL_REFL_TARGETS = {
  'jp-yokohama-minato': new THREE.Vector3(-551, 145, -9),
  'jp-tokyo-shibuya': new THREE.Vector3(165, 115, 90),
  'jp-tokyo-shinjuku': new THREE.Vector3(-389, 130, 0),
  'dubai-burj': new THREE.Vector3(0, 260, 0),
  'sg-marina-bay': new THREE.Vector3(0, 125, 45),
  'hk-victoria-harbour': new THREE.Vector3(-590, 210, 312),
  'tw-taipei-101': new THREE.Vector3(0, 215, 0),
  'sydney-opera': new THREE.Vector3(0, 35, 0),
  'kr-incheon-songdo': new THREE.Vector3(-409, 135, -82),
  'kr-busan-haeundae': new THREE.Vector3(-680, 120, -170)
};

function attachRoadPaving(model) {
  if (LITE_MODE) return null;
  if (!applyPaving(model, [[/Roads|Parking/, /^RoadAsphalt/, 'asphalt']])) return null;
  const env = envCube();
  const paved = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m?.userData.paveUniforms && !paved.includes(m)) {
        m.envMap = env;
        m.envMapIntensity = 0.7;
        paved.push(m);
      }
    }
  });
  return (b) => {
    for (const m of paved) m.envMapIntensity = 0.7 * (1 - 0.75 * b);
  };
}

function attachHeroMeshReflection(model, centerPos) {
  if (LITE_MODE || !centerPos) return null;
  model.updateMatrixWorld(true);
  let heroMesh = null;
  model.traverse((o) => {
    if (!heroMesh && o.isMesh && !o.userData.overlay && /Landmarks/i.test(o.name || '')) heroMesh = o;
  });
  if (!heroMesh) return null;
  const mats = Array.isArray(heroMesh.material) ? heroMesh.material : [heroMesh.material];
  const cloned = mats.map((m) => (m && /Glass|Copper|Silver|Metal|Sail|Roof|Opera/i.test(m.name || '') ? m.clone() : m));
  heroMesh.material = Array.isArray(heroMesh.material) ? cloned : cloned[0];
  const refl = attachLocalReflection(heroMesh, {
    center: heroMesh.worldToLocal(centerPos.clone()),
    match: (m) => /Glass|Copper|Silver|Metal|Sail|Opera/i.test(m.name || ''),
    intensity: (m) => (/Glass|Mirror|Sky/i.test(m.name || '') ? 1.1 : 0.72),
    size: 128,
    maxDist: 2300
  });
  return refl;
}

const active = new Set(); // 밤낮·깜빡임을 받을 덧씌운 모델들
let nightNow = 0;

export function pruneLandmarkOverlays() {
  for (const o of active) {
    if (!o.root.parent) {
      o.dispose?.();
      active.delete(o);
    }
  }
}

export function setLandmarkOverlayNight(b) {
  nightNow = THREE.MathUtils.clamp(b, 0, 1);
  setCurtainWallNight(nightNow);
  for (const o of active) {
    if (o.root.parent) o.setNight(nightNow);
    else active.delete(o);
  }
}

// 이름이 맞는 노드 통째로 감춤
function hideNodes(model, re) {
  let n = 0;
  model.traverse((o) => {
    if (o.name && re.test(o.name)) {
      o.visible = false;
      n++;
    }
  });
  return n;
}

// 합쳐진 메시에서 test(x,y,z)가 참인 삼각형만 지움 (모델 로컬 좌표, 무게중심 기준)
export function cutTriangles(model, nameRe, test) {
  model.updateMatrixWorld(true);
  const modelInv = model.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  let removed = 0;
  model.traverse((o) => {
    if (!o.isMesh || o.userData.overlay) return;
    const nm = `${o.name} ${o.parent ? o.parent.name : ''}`;
    if (!nameRe.test(nm)) return;
    const geo = o.geometry;
    const pos = geo.getAttribute('position');
    const index = geo.getIndex();
    if (!pos || !index) return;
    const rel = modelInv.clone().multiply(o.matrixWorld);
    const groups = geo.groups && geo.groups.length ? geo.groups : [{ start: 0, count: index.count, materialIndex: 0 }];
    const newIdx = [];
    const newGroups = [];
    for (const gr of groups) {
      const start = newIdx.length;
      for (let k = gr.start; k < gr.start + gr.count; k += 3) {
        const a = index.getX(k);
        const b = index.getX(k + 1);
        const c = index.getX(k + 2);
        v.set(
          (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3,
          (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3,
          (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3
        ).applyMatrix4(rel);
        if (test(v.x, v.y, v.z)) {
          removed++;
          continue;
        }
        newIdx.push(a, b, c);
      }
      newGroups.push({ start, count: newIdx.length - start, materialIndex: gr.materialIndex });
    }
    if (newIdx.length === index.count) return;
    geo.setIndex(newIdx);
    geo.clearGroups();
    if (groups.length > 1) for (const gr of newGroups) geo.addGroup(gr.start, gr.count, gr.materialIndex);
  });
  return removed;
}

// 덧씌운 모델 등록: 매 프레임 깜빡임은 화면에 그려질 때만 돌림
function register(model, overlay) {
  overlay.root.userData.highlightRoot = true; // 명소 순회 외곽선 강조 대상
  // 모든 재질에 하늘 반사(환경맵): 유리는 강하게, 나머지는 은은하게. 밤엔 setEnvNight로 줄임
  const env = envCube();
  overlay.root.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.overlay = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || !m.isMeshStandardMaterial || m.envMap) continue;
      const glass = /Glass/.test(m.name || '');
      m.envMap = env;
      m.envMapIntensity = glass ? 0.8 : 0.35;
      if (glass) {
        m.roughness = Math.min(m.roughness, 0.15);
        m.metalness = Math.max(m.metalness, 0.5);
      }
      m.userData.envBase = m.envMapIntensity;
      m.needsUpdate = true;
    }
  });
  const baseSetNight = overlay.setNight;
  overlay.setNight = (b) => {
    baseSetNight(b);
    setEnvNight(overlay.root, b);
  };
  model.add(overlay.root);
  overlay.setNight(nightNow);
  active.add(overlay);
  if (overlay.tick) {
    let last = performance.now();
    const probe = overlay.root.getObjectByProperty('isMesh', true);
    if (probe) {
      probe.onBeforeRender = () => {
        const now = performance.now();
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        overlay.tick(dt, now / 1000);
      };
    }
  }
  return overlay;
}

// 자리·방향: 각 GLB의 옛 명소 좌표를 재서 맞춤 (모델 로컬, m)
export function applyLandmarkOverlay(id, model) {
  if (!model || model.userData.landmarkOverlayDone) return;
  let touched = false;
  if (id === 'seoul-tower') {
    // 본 모델의 N서울타워 몸체·전망대·안테나만 감춤 (아래 로비 건물과 옆 송신탑은 그대로)
    hideNodes(model, /^(Shaft|Deck|Mast|Truss|Antenna|TopBeacon|SideWhip|Mullion)/);
    const t = buildNamsanTower();
    t.root.position.set(0, 225.5, 0);
    register(model, t);
    touched = true;
  } else if (id === 'city-gwanghwamun') {
    // 이순신: 축 (-995.5, -2204), 아래 넓은 단(높이 7.5 아래)과 거북선은 남김
    const yx = -995.5;
    const yz = -2204;
    cutTriangles(model, /Plaza_Hero/, (x, y, z) => {
      const d = Math.hypot(x - yx, z - yz);
      return (d < 3.9 && y > 7.3) || (d < 5.5 && y > 15.8);
    });
    const yi = buildYiSunsinStatue();
    yi.root.position.set(yx, 6.8, yz);
    register(model, yi);
    // 세종대왕: 축 (-998.8, -2421), 옛 붉은 화강암 기단(14×13m)과 동상만 지움, 앞쪽 과학 기구들은 남김
    const sx = -998.8;
    const sz = -2421;
    cutTriangles(model, /Plaza_Hero/, (x, y, z) => Math.abs(x - sx) < 7.3 && Math.abs(z - sz) < 6.9 && y > 4.5);
    const sj = buildSejongStatue();
    sj.root.position.set(sx, 4.2, sz);
    register(model, sj);
    // 광화문: 옛 석축·문루·지붕(x -1044~-979, z -2767~-2750)만 지우고 정밀 모델로 바꿈. 월대·궁궐 담·안쪽 전각은 그대로
    cutTriangles(model, /Plaza_Hero/, (x, y, z) => x > -1044.5 && x < -979 && z > -2767.5 && z < -2750.3 && y > 1.3);
    // 월대 끝 옛 해태(받침+공)도 지우고 새 해태로
    cutTriangles(model, /Plaza_Hero/, (x, y, z) => y > 3.45 && z > -2703 && z < -2695 && (Math.abs(x + 1028.8) < 2.2 || Math.abs(x + 988.5) < 2.2));
    const gate = buildGwanghwamunGate();
    gate.root.position.set(-1011.5, 1.0, -2759);
    // 광장·월대 화강암 판석과 도로 아스팔트에 실제 크기 무늬 + 물기 (이 청크 사본만)
    if (!LITE_MODE) {
      applyPaving(model, [
        [/Plaza_Hero/, /^Granite(Light|Warm|Dark)/, 'granite'],
        [/Gwanghwamun_Roads/, /RoadAsphalt/, 'asphalt']
      ]);
      const env = envCube();
      const paved = [];
      model.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (m?.userData.paveUniforms && !paved.includes(m)) {
            m.envMap = env;
            m.envMapIntensity = 0.7;
            paved.push(m);
          }
        }
      });
      const gateNight = gate.setNight;
      gate.setNight = (b) => {
        gateNight(b);
        for (const m of paved) m.envMapIntensity = 0.7 * (1 - 0.75 * b);
      };
    }
    register(model, gate);
    register(model, buildGwanghwamunProps(model)).root.userData.highlightRoot = false; // 소품은 외곽선 대상 아님
    touched = true;
  } else if (id === 'city-gyeongbokgung-bukchon') {
    // 경복궁: 옛 흰 판·작은 전각을 지우고 OSM 실제 배치대로 전각·회랑·경회루·향원정·궁장을 다시 지음
    clearOldGyeongbokgung(model, cutTriangles);
    register(model, buildGyeongbokgung(model)).root.userData.highlightRoot = false;
    cutPondTerrain(model, cutTriangles); // 높이 표본을 뜬 뒤에 파냄
    touched = true;
  } else if (id === 'city-yeouido-63-mapo') {
    // 63빌딩: 옛 금빛 막대를 지우고 계단식 사다리꼴 금빛 유리 탑 + 저층부
    clearOld63(model, cutTriangles);
    register(model, build63(model));
    touched = true;
  } else if (id === 'city-dongdaemun') {
    // DDP: 옛 타원 덩어리 셋을 지우고 OSM 윤곽대로 흐르는 은빛 외피
    clearOldDDP(model, cutTriangles);
    register(model, buildDDP(model));
    touched = true;
  } else if (id === 'city-museum-ichon') {
    // 국립중앙박물관: 흰 상자 둘을 지우고 화강석 두 동 + 열린마당 + 처마 지붕 + 청자정
    clearOldMuseum(model, cutTriangles);
    register(model, buildMuseum());
    touched = true;
  } else if (id === 'city-sungnyemun-seosomun') {
    // 숭례문: 문을 실제 자리·방향으로 돌리고, 흰 원판·뜬 잔디·일자 성벽 대신 OSM 광장·복원 성곽
    const site = buildSungnyemunSite(model, cutTriangles);
    if (site) register(model, site).root.userData.highlightRoot = false; // 바닥·성벽은 외곽선 대상 아님
    touched = true;
  } else if (id === 'namsan-seoul-station') {
    // 서울역: 서울로7017 고가 위에 잘못 얹힌 옛 역 모형을 감추고 OSM 자리에 문화역서울284 + 새 유리 역사 + 서울로 화분
    clearOldSeoulStation(model, cutTriangles);
    register(model, buildSeoulStation(model));
    touched = true;
  } else if (id === 'city-chungmuro-myeongdong') {
    // 명동대성당: 분홍 상자 + 뾰족탑 모형 대신 붉은 벽돌 고딕 성당 (OSM 본당·종탑 자리)
    clearOldCathedral(model, cutTriangles);
    register(model, buildMyeongdongCathedral(model));
    touched = true;
  } else if (id === 'city-seoul-cityhall') {
    // 서울시청: 계단식 파란 판 모형 대신 광장 쪽으로 쏟아지는 파도 유리 새 청사 + 시계탑·청동 돔 옛 청사(서울도서관)
    clearOldCityHall(model, cutTriangles);
    register(model, buildSeoulCityHall(model));
    touched = true;
  } else if (id === 'city-banpo-sevit') {
    // 세빛섬: 옛 접시 모양을 지우고 OSM 자리에 꽃봉오리 유리 섬 셋
    clearOldSevit(model, cutTriangles);
    register(model, buildSevit(model, -25.4));
    touched = true;
  } else if (id === 'kr-busan-nampodong') {
    // 부산 원도심: 디오라마 마스크를 자갈치·영도대교 쪽으로 옮기고, 모형 바깥 영도·서쪽 해안 땅을 OSM 해안선으로 이어 붙임
    buildBusanSurround(model);
    // 부산타워 새로 짓기 + 용두산·남포동 길을 등급대로 다시 깔기 + 빈 블록 채우기
    register(model, buildBusanCore(model, cutTriangles));
    // 부산항대교: 상자 밖으로 끊긴 GLB 다리 대신 영도~감만 사장교 통째로
    register(model, buildHarborBridge(model, cutTriangles));
    touched = true;
  } else if (id === 'tokyo-tower') {
    hideNodes(model, /^(Leg|MainDeck|MidRed|MidWhite|TopDeck|AntRed|AntWhite)/);
    const t = buildTokyoTower();
    t.root.position.set(0, 23, 0);
    register(model, t);
    touched = true;
  } else if (id === 'ny-liberty') {
    hideNodes(model, /^(PedBase|PedMid|PedTop|RobeBase|Torso|Head|CrownRay|Tablet|RaisedArm|TorchHandle|TorchFlame)/);
    const t = buildLibertyStatue();
    t.root.position.set(0, 5, 0);
    t.root.rotation.y = 0.72; // 투어 카메라(남동쪽) 쪽을 바라봄
    register(model, t);
    // 어퍼 베이 둘레: 로어 맨해튼·저지시티·브루클린·거버너스섬·엘리스섬 (명소 강조 대상 아님)
    const hb = buildNYHarbor(model, cutTriangles);
    hb.setNight(nightNow);
    active.add(hb);
    touched = true;
  } else if (id === 'paris-eiffel') {
    register(model, buildParisEiffelHero(model, hideNodes));
    const ps = buildParisSurround(model);
    ps.setNight(nightNow);
    active.add(ps);
    touched = true;
  } else if (id === 'london-bigben') {
    register(model, buildLondonBigBenHero(model, hideNodes));
    const ls = buildLondonSurround(model);
    ls.setNight(nightNow);
    active.add(ls);
    touched = true;
  } else if (id === 'rome-colosseum') {
    register(model, buildRomeColosseumHero(model, hideNodes));
    touched = true;
  } else if (id === 'sydney-opera') {
    register(model, buildSydneyOperaHero(model, hideNodes));
    touched = true;
  } else if (id === 'agra-tajmahal') {
    register(model, buildAgraTajHero(model, hideNodes));
    touched = true;
  } else if (id === 'rio-christ') {
    register(model, buildRioChristHero(model, hideNodes));
    touched = true;
  }
  if (CURTAIN_WALL_IDS.has(id)) {
    applyCurtainWalls(model);
    touched = true;
  }
  const paveNight = ROAD_PAVE_IDS.has(id) ? attachRoadPaving(model) : null;
  const heroRefl = LOCAL_REFL_TARGETS[id] ? attachHeroMeshReflection(model, LOCAL_REFL_TARGETS[id]) : null;
  if (paveNight || heroRefl) {
    const o = {
      root: model,
      setNight(b) {
        paveNight?.(b);
        heroRefl?.invalidate(b);
      }
    };
    o.setNight(nightNow);
    active.add(o);
    touched = true;
  }
  if (!touched) return;
  model.userData.landmarkOverlayDone = true;
}
