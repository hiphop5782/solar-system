// 명소 순회 모드 (TV·전시·자동 감상용 3D 도시 명소 투어)
// - 한 도시에서 오래 머물며 각 명소를 정면 비행 + 다각도 전환(각도 컷)으로 하나씩 소개
// - 다국어 리소스(tour-i18n.js) 분리로 추후 국제화(?lang=en 등) 확장 지원
import * as THREE from 'three';
import { createTourUiToggle, fitOneLine } from './tour-ui.js?v=300';
import {
  detectTourLocale,
  setTourLocale,
  SUPPORTED_TOUR_LOCALES,
  getTourStrings,
  getCityTitleMeta,
  getSpotCaption
} from './data/tour-i18n.js?v=300';
import { HERO_EYE_SHOTS } from './gwanghwamun-gate.js?v=300';

const DEFAULT_LOCALE = detectTourLocale();
const STR = getTourStrings(DEFAULT_LOCALE);

export const LANDMARK_TOUR_COLLECTIONS = STR.ui.collections;

const ALL_PRIORITY_IDS = [
  'seoul-tower',
  'kr-busan-haeundae',
  'dubai-burj',
  'jp-kyoto-kiyomizu',
  'kr-gyeongju-bulguksa',
  'sg-marina-bay',
  'jp-tokyo-asakusa',
  'paris-eiffel',
  'jp-himeji-castle',
  'kr-andong-hahoe',
  'jp-osaka-castle',
  'us-golden-gate',
  'rome-colosseum',
  'kr-hapcheon-haeinsa',
  'hk-victoria-harbour',
  'jp-nara-todaiji',
  'jp-yokohama-minato',
  'ny-liberty',
  'tw-taipei-101',
  'kr-buyeo-gungnamji',
  'tokyo-tower',
  'jp-tokyo-shinjuku',
  'es-sagrada-familia',
  'jp-tokyo-shibuya',
  'london-bigben',
  'kr-gyeongju-historic',
  'jp-hiroshima-peace',
  'agra-tajmahal',
  'kr-suwon-hwaseong',
  'jp-sapporo-odori',
  'sydney-opera',
  'kr-jeonju-hanok',
  'giza-pyramid',
  'rio-christ'
];

const TRAD_IDS = [
  'kr-gyeongju-bulguksa',
  'kr-andong-hahoe',
  'kr-hapcheon-haeinsa',
  'kr-buyeo-gungnamji',
  'kr-gyeongju-historic',
  'kr-suwon-hwaseong',
  'kr-jeonju-hanok',
  'seoul-tower'
];

// 낮 → 노을 → 블루아워 → 야경(및 여명 → 낮) 조명 변화가 어울리는 도시/명소
const NIGHT_SCENIC_IDS = new Set([
  'seoul-tower',
  'kr-gyeongju-bulguksa',
  'kr-gyeongju-historic',
  'kr-suwon-hwaseong',
  'kr-andong-hahoe',
  'kr-andong-wolyeong',
  'kr-hapcheon-haeinsa',
  'kr-buyeo-gungnamji',
  'kr-jeonju-hanok',
  'kr-busan-haeundae',
  'kr-busan-nampodong',
  'kr-incheon-songdo',
  'kr-yeosu-expo',
  'kr-daejeon-expo',
  'kr-daegu-83tower',
  'kr-pohang-yeongildae',
  'kr-gangneung-gyeongpo',
  'kr-gwangju-acc',
  'kr-ulsan-taehwagang',
  'kr-sejong-lake',
  'kr-chuncheon-lake',
  'paris-eiffel',
  'london-bigben',
  'dubai-burj',
  'sg-marina-bay',
  'hk-victoria-harbour',
  'tw-taipei-101',
  'es-sagrada-familia',
  'us-golden-gate',
  'tokyo-tower',
  'jp-tokyo-asakusa',
  'jp-tokyo-shibuya',
  'jp-tokyo-shinjuku',
  'jp-yokohama-minato',
  'jp-kyoto-kiyomizu',
  'jp-osaka-castle',
  'jp-himeji-castle',
  'jp-nara-todaiji',
  'jp-hiroshima-peace',
  'jp-sapporo-odori',
  'sydney-opera',
  'ny-liberty',
  'rome-colosseum',
  'agra-tajmahal'
]);

const SEOUL_SPOTS_DEFAULT = [
  'summit',
  'cable-low',
  'baekbeom',
  'seoul-st',
  'sungnyemun',
  'cityhall',
  'myeongdong',
  'chungmuro',
  'yi-sunsin',
  'sejong',
  'gwanghwamun',
  'gyeongbokgung',
  'cheongwadae',
  'changdeok',
  'dongdaemun',
  'ddp',
  'cheongnyangni',
  'seongsu',
  'gwangjin-konkuk',
  'ttukseom-jabeolle',
  'olympic-park',
  'lotte-tower',
  'coex',
  'gangnam',
  'gangnam-street',
  'seocho-arts',
  'banpo-sevit',
  'museum-kr',
  'war-memorial',
  'nodeul',
  'yeouido-63',
  'yeouido-parc1',
  'assembly',
  'hongdae',
  'sangam-dmc'
];
const SEOUL_SPOTS_TRAD = [
  'summit',
  'chungmuro',
  'sungnyemun',
  'cityhall',
  'yi-sunsin',
  'sejong',
  'gwanghwamun',
  'gyeongbokgung',
  'cheongwadae',
  'changdeok',
  'dongdaemun'
];

// 명소 사이는 천천히 날아가며 주변 경치를 보여 주고, 장면마다 충분히 머묾 (클로드: 빨랐던 전환을 예전 속도로 되돌림)
const TURN_SEC = 2.0;
const ANGLE1_SEC = 5.5;
const CUT_HALF_SEC = 0.6;
const ANGLE2_SEC = 6.0;
const LONG_ASCEND_SEC = 2.6;
const LONG_DESCEND_SEC = 6.2;
const FADE_OUT_SEC = 1.4;
// 명소 소개: 도착해서 살짝 다가간 뒤 360도 천천히 한 바퀴 돌며 전경을 보여 줌 (클로드)
const ARRIVE_SEC = 4.0;
const ORBIT_SEC = 34.0;
const ORBIT_STEPS = 96;
// 첫 장면이 앞 고층 빌딩에 가리는 명소는 도착 방향을 돌려 둠 (도) — 시청: 서울광장 쪽에서 신청사·구청사가 함께 보이게
const TOUR_ARRIVE_TURN = { cityhall: 180 };
// 이동 길에 고층 빌딩이 너무 많이 막고 있으면(이만큼 넘게 솟아야 하면) 날지 않고 페이드로 넘어감
const HOP_FADE_LIFT = 55;
const HOP_FADE_SEC = 0.7;

const ease = (x) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

export function createLandmarkTour({
  camera,
  controls,
  state,
  cityController,
  enterCity,
  exitCity,
  onExitKeepCity,
  prepare,
  syncUrlNow,
  TOURIST_LANDMARKS
}) {
  let locale = detectTourLocale();
  let str = getTourStrings(locale);

  const root = document.createElement('div');
  root.id = 'landmark-tour';
  root.className = 'landmark-tour';
  root.innerHTML = `
    <div class="landmark-tour-fade" aria-hidden="true"></div>
    <div class="landmark-tour-status" aria-live="polite">
      <strong class="lt-badge"></strong>
      <span class="lt-sub"></span>
    </div>
    <div class="landmark-tour-controls" role="toolbar" aria-label="도시 여행 조작">
      <div class="lt-groups"></div>
      <div class="lt-actions">
        <button type="button" class="lt-btn lt-prev" title="${str.ui.prevCityTitle}">◀</button>
        <button type="button" class="lt-btn lt-pause" title="${str.ui.pauseTitle}">⏸</button>
        <button type="button" class="lt-btn lt-next" title="${str.ui.nextCityTitle}">▶</button>
        <button type="button" class="lt-btn lt-speed" title="${str.ui.speedTitle}">⚡ 1x</button>
        <button type="button" class="lt-btn lt-time" title="${str.ui.timeTitle}">🌙</button>
        <button type="button" class="lt-btn lt-lang" title="${str.ui.langTitle || 'Language'}">🌐 ${locale.toUpperCase()}</button>
        <button type="button" class="lt-btn lt-exit" title="${str.ui.exitTitle}">${str.ui.exitLabel}</button>
      </div>
    </div>
    <div class="landmark-tour-title"><strong></strong><span></span></div>
    <div class="landmark-tour-card"><strong class="lt-spot-title"></strong><p></p></div>
  `;
  document.body.appendChild(root);

  const fadeEl = root.querySelector('.landmark-tour-fade');
  const statusBadgeEl = root.querySelector('.lt-badge');
  const statusSubEl = root.querySelector('.lt-sub');
  const groupsEl = root.querySelector('.lt-groups');
  const prevBtn = root.querySelector('.lt-prev');
  const pauseBtn = root.querySelector('.lt-pause');
  const nextBtn = root.querySelector('.lt-next');
  const speedBtn = root.querySelector('.lt-speed');
  const timeBtn = root.querySelector('.lt-time');
  const langBtn = root.querySelector('.lt-lang');
  const exitBtn = root.querySelector('.lt-exit');
  const titleEl = root.querySelector('.landmark-tour-title');
  const cardEl = root.querySelector('.landmark-tour-card');
  const spotTitleEl = cardEl.querySelector('.lt-spot-title');
  const spotDescEl = cardEl.querySelector('p');

  let active = false;
  let paused = false;
  let tourSpeedScale = 1;
  let group = 'all';
  let playlist = [];
  let lmIdx = 0;
  let phase = 'idle'; // 'loading' | 'touring' | 'fadingOut'
  let phaseT = 0;
  let subSpots = [];
  let subIdx = 0;
  let spotStage = 'angle1'; // 'turn' | 'fly' | 'longAscend' | 'longDescend' | 'fadeHop' | 'angle1' | 'orbit' | 'cutOut' | 'angle2'
  let flyLift = 0; // 비행 중 빌딩 피하기 높이 (부드럽게 따라감)
  let stageT = 0;
  let titleTimer = null;
  let titleHideTimer = null;
  let cursorTimer = null;
  let wakeLock = null;
  let savedDamping = true;
  let savedAutoSpin = false;
  let landmarkStartedNight = false;
  let manualTimeOverride = false;
  let singleSpotFlipped = false;
  let lastStatusKey = '';
  let lastRenderedSpotKey = '';
  let cardShownForCurSpot = false;
  let highlightAlpha = 0;
  let highlightTarget = 0;

  // Active shot plan for current spot
  let shotPlan = null;
  let flightData = null; // { pts, lookAheadDist, dur, turnFromPos, turnFromTgt, turnToPos, turnToTgt }
  let flyDur = 11.0;

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  const byId = new Map(TOURIST_LANDMARKS.map((lm) => [lm.id, lm]));

  function buildPlaylist(groupId) {
    const validGroup = LANDMARK_TOUR_COLLECTIONS.some((c) => c.id === groupId) ? groupId : 'all';
    if (validGroup === 'trad') {
      return TRAD_IDS.map((id) => byId.get(id)).filter(Boolean);
    }
    if (validGroup === 'kr') {
      const kr = TOURIST_LANDMARKS.filter((lm) => lm.countryId === 'kr');
      const seoul = kr.find((lm) => lm.id === 'seoul-tower');
      const rest = kr.filter((lm) => lm.id !== 'seoul-tower');
      return seoul ? [seoul, ...rest] : kr;
    }
    if (validGroup === 'jp') {
      return TOURIST_LANDMARKS.filter((lm) => lm.countryId === 'jp');
    }
    if (validGroup === 'world') {
      const world = TOURIST_LANDMARKS.filter((lm) => lm.countryId !== 'kr' && lm.countryId !== 'jp');
      const paris = world.find((lm) => lm.id === 'paris-eiffel');
      const rest = world.filter((lm) => lm.id !== 'paris-eiffel');
      return paris ? [paris, ...rest] : world;
    }
    const ordered = [];
    const seen = new Set();
    for (const id of ALL_PRIORITY_IDS) {
      const lm = byId.get(id);
      if (lm && !seen.has(id)) {
        seen.add(id);
        ordered.push(lm);
      }
    }
    for (const lm of TOURIST_LANDMARKS) {
      if (!seen.has(lm.id)) {
        seen.add(lm.id);
        ordered.push(lm);
      }
    }
    return ordered;
  }

  function orderSpotsSpatially(spots) {
    if (!spots || spots.length <= 2) return (spots || []).slice();
    const remaining = spots.slice(1);
    const ordered = [spots[0]];
    while (remaining.length > 0) {
      const cur = ordered[ordered.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const d = Math.hypot(cand.ox - cur.ox, cand.oz - cur.oz);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      ordered.push(remaining.splice(bestIdx, 1)[0]);
    }
    return ordered;
  }

  function pickSpotsForLandmark(lm) {
    const allSpots = cityController.getSpotListForId?.(lm.id) || [];
    if (lm.id === 'seoul-tower') {
      const wantIds = group === 'trad' ? SEOUL_SPOTS_TRAD : SEOUL_SPOTS_DEFAULT;
      const picked = wantIds.map((sid) => allSpots.find((s) => s.id === sid)).filter(Boolean);
      if (picked.length > 0) return picked;
    }
    if (allSpots.length > 0) {
      const ordered =
        lm.id.startsWith('kr-gyeongju-bulguksa') || lm.id.startsWith('kr-hapcheon-')
          ? allSpots.slice()
          : orderSpotsSpatially(allSpots);
      if (ordered.length >= 2 && ordered.length <= 4) {
        const encore = ordered
          .slice(0, Math.min(2, 6 - ordered.length))
          .reverse()
          .map((sp) => ({
            ...sp,
            id: `${sp.id}-encore`,
            label: `${sp.label} (노을·야경 조명)`
          }));
        return [...ordered, ...encore];
      }
      return ordered;
    }
    return [
      {
        id: 'overview-0',
        label: lm.name,
        ox: camera.position.x,
        oy: camera.position.y,
        oz: camera.position.z,
        tx: controls.target.x,
        ty: controls.target.y,
        tz: controls.target.z
      }
    ];
  }

  function wakeCursor() {
    if (!active) return;
    document.body.classList.add('landmark-cursor');
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => {
      document.body.classList.remove('landmark-cursor');
    }, 3400);
  }

  function describeTimeOfDay(blend) {
    const dirToNight = !landmarkStartedNight;
    if (blend < 0.20) return { key: 'day', text: str.ui.tod.day, btnIcon: '🌙' };
    if (blend < 0.52) return { key: dirToNight ? 'dusk' : 'dawn', text: dirToNight ? str.ui.tod.dusk : str.ui.tod.dawn, btnIcon: dirToNight ? '🌙' : '☀️' };
    if (blend < 0.84) return { key: dirToNight ? 'blue' : 'morning', text: dirToNight ? str.ui.tod.blue : str.ui.tod.morning, btnIcon: dirToNight ? '🌙' : '☀️' };
    return { key: 'night', text: str.ui.tod.night, btnIcon: '☀️' };
  }

  function updateStatusUi() {
    const collections = str.ui.collections || LANDMARK_TOUR_COLLECTIONS;
    const colDef = collections.find((c) => c.id === group) || collections[0];
    const lm = playlist[lmIdx];
    const blend = cityController.getNightBlend?.() ?? (cityController.getTimeOfDay?.() === 'night' ? 1 : 0);
    const tod = describeTimeOfDay(blend);
    lastStatusKey = `${locale}:${colDef.id}:${lmIdx}:${paused ? 1 : 0}:${tod.key}:${subIdx}`;
    statusBadgeEl.textContent = `${colDef.label} · ${lmIdx + 1}/${playlist.length}${paused ? ` · ${str.ui.pausedTag}` : ''}`;
    const banner = lm ? getCityTitleMeta(lm, locale) : { title: '' };
    statusSubEl.textContent = lm ? `${banner.title} · ${tod.text}` : '';
    if (pauseBtn) pauseBtn.textContent = paused ? '▶' : '⏸';
    if (speedBtn) speedBtn.textContent = `⚡ ${tourSpeedScale}x`;
    if (timeBtn) timeBtn.textContent = tod.btnIcon;
    if (langBtn) langBtn.textContent = `🌐 ${locale.toUpperCase()}`;

    const spot = subSpots[subIdx];
    const spotKey = `${locale}:${lm?.id || ''}:${spot?.id || ''}`;
    if (cardShownForCurSpot && spot && (spotKey !== lastRenderedSpotKey || !spotTitleEl.textContent)) {
      lastRenderedSpotKey = spotKey;
      const cap = getSpotCaption(spot, lm?.desc || '', locale);
      spotTitleEl.textContent = cap.name;
      spotDescEl.textContent = cap.desc;
    }

    groupsEl.querySelectorAll('.lt-group-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.group === group);
    });
  }

  function revealSpotCard() {
    const lm = playlist[lmIdx];
    const spot = subSpots[subIdx];
    if (!lm || !spot) return;
    cardShownForCurSpot = true;
    highlightTarget = 1;
    lastRenderedSpotKey = `${lm.id}:${spot.id}`;
    const cap = getSpotCaption(spot, lm.desc || '', locale);
    spotTitleEl.textContent = cap.name;
    spotDescEl.textContent = cap.desc;
    cardEl.classList.add('show');
  }

  function hideSpotCard() {
    cardShownForCurSpot = false;
    highlightTarget = 0;
    cardEl.classList.remove('show');
  }

  function showTitleCard(lm) {
    clearTimeout(titleTimer);
    clearTimeout(titleHideTimer);
    titleEl.classList.remove('show');
    hideSpotCard();
    titleTimer = setTimeout(() => {
      if (!active) return;
      const banner = getCityTitleMeta(lm, locale);
      titleEl.querySelector('strong').textContent = banner.title;
      fitOneLine(titleEl.querySelector('strong'));
      titleEl.querySelector('span').textContent = banner.subtitle;
      titleEl.classList.add('show');
      updateStatusUi();
      if (spotStage === 'angle1' || spotStage === 'orbit' || spotStage === 'angle2') {
        revealSpotCard();
      }
      titleHideTimer = setTimeout(() => {
        if (!active) return;
        titleEl.classList.remove('show');
      }, 6000);
    }, 60);
  }

  // O(1) sightline occlusion check between camera candidate and landmark focus point
  function isSightlineClear(camPos, targetVec, isCloseTemple) {
    const pad = isCloseTemple ? 1.5 : 3.5;
    const wallMargin = isCloseTemple ? 3.5 : 8.0;
    for (let i = 1; i <= 6; i++) {
      const f = i / 7;
      const px = THREE.MathUtils.lerp(camPos.x, targetVec.x, f);
      const py = THREE.MathUtils.lerp(camPos.y, targetVec.y, f);
      const pz = THREE.MathUtils.lerp(camPos.z, targetVec.z, f);
      const surf = cityController.getSurfaceHeightAt?.(px, pz, pad, true) ?? -50;
      if (surf > py + wallMargin) return false;
    }
    return true;
  }

  // 장면을 미리 짤 때 쓰는 촘촘한 가림 검사 (매 프레임용 isSightlineClear 는 6점이라 빌딩 사이로 새는 일이 있었음)
  function isViewClearDense(camPos, targetVec, isTight) {
    // 명소 한가운데뿐 아니라 양옆(넓은 건물 전체)까지 보이는지 봄
    const sx = -(targetVec.z - camPos.z);
    const sz = targetVec.x - camPos.x;
    const sl = Math.hypot(sx, sz) || 1;
    const side = isTight ? 0 : 28;
    for (const k of side ? [0, 1, -1] : [0]) {
      const tx = targetVec.x + (sx / sl) * side * k;
      const tz = targetVec.z + (sz / sl) * side * k;
      const aimY = targetVec.y + (isTight ? 2 : 8);
      for (let i = 2; i <= 22; i++) {
        const f = i / 24;
        const px = THREE.MathUtils.lerp(camPos.x, tx, f);
        const pz = THREE.MathUtils.lerp(camPos.z, tz, f);
        const py = THREE.MathUtils.lerp(camPos.y, aimY, f);
        const surf = cityController.getSurfaceHeightAt?.(px, pz, isTight ? 1.5 : 10, true) ?? -50;
        if (surf > py - 4) return false;
      }
    }
    return true;
  }

  function planSpotShots(lm, spot, spotIdx, fromPosVec) {
    cityController.prefetchSpot?.(spot);
    const resolved = cityController.resolveSpotPose?.(spot) || spot;
    const isStreetSpot = !!resolved.streetLevel;
    const isCloseTemple = lm.id === 'kr-gyeongju-bulguksa' || lm.id === 'kr-hapcheon-haeinsa';
    const isTightView = isCloseTemple || isStreetSpot;
    const clearMargin = isStreetSpot ? 1.1 : isCloseTemple ? 8 : 22;
    const tgt = new THREE.Vector3(resolved.tx, resolved.ty, resolved.tz);
    const heroPos = new THREE.Vector3(resolved.ox, resolved.oy, resolved.oz);
    const arriveTurn = lm.id === 'seoul-tower' ? TOUR_ARRIVE_TURN[spot.id] : undefined;
    if (arriveTurn !== undefined) {
      heroPos.sub(tgt).applyAxisAngle(THREE.Object3D.DEFAULT_UP, THREE.MathUtils.degToRad(arriveTurn)).add(tgt);
    }
    const heroOff = new THREE.Vector3().subVectors(heroPos, tgt);
    const baseDist = Math.max(isStreetSpot ? 8 : 24, heroOff.length());

    // Angle 1 arrival camera: align along forward incoming vector when tight, or preset hero view on wide/street hops
    let a1Start = heroPos.clone();
    if (fromPosVec && !isStreetSpot && arriveTurn === undefined) {
      const incoming = new THREE.Vector3().subVectors(tgt, fromPosVec);
      incoming.y = 0;
      const incLen = incoming.length();
      const heroDirXZ = new THREE.Vector3(heroPos.x - tgt.x, 0, heroPos.z - tgt.z);
      const heroHoriz = Math.max(12, heroDirXZ.length());
      if (incLen > 10 && incLen < 220) {
        // Inside close courtyards/squares, arrive cleanly nose-first from previous side to avoid U-turn loops
        incoming.normalize();
        const pullBack = Math.max(36, Math.min(180, heroHoriz * 1.1));
        a1Start.set(tgt.x - incoming.x * pullBack, Math.max(resolved.oy, tgt.y + pullBack * 0.42), tgt.z - incoming.z * pullBack);
      }
    }
    const surfPad = isStreetSpot ? 1.1 : isCloseTemple ? 5 : 10;
    const surfA1 = cityController.getSurfaceHeightAt?.(a1Start.x, a1Start.z, isStreetSpot ? 1.5 : 4) ?? -50;
    if (surfA1 > -40) a1Start.y = Math.max(a1Start.y, surfA1 + surfPad);

    // Gentle straight nose-first push-in along Angle 1 sightline (ZERO sideways drift)
    const minPullStop = isStreetSpot ? Math.max(8, baseDist * 0.72) : Math.max(isCloseTemple ? 18 : 28, baseDist * 0.55);
    const a1Len = Math.max(1, a1Start.distanceTo(tgt));
    const pushRatio1 = a1Len > minPullStop ? Math.min(isStreetSpot ? 0.14 : 0.20, (a1Len - minPullStop) / a1Len) : (isStreetSpot ? 0.05 : 0.08);
    const a1End = new THREE.Vector3().lerpVectors(a1Start, tgt, pushRatio1);
    const surfA1End = cityController.getSurfaceHeightAt?.(a1End.x, a1End.z, isStreetSpot ? 1.5 : 4) ?? -50;
    if (surfA1End > -40) a1End.y = Math.max(a1End.y, surfA1End + surfPad);
    // 도착 첫 장면에서 명소가 앞 건물에 가리면(서울역·시청 등) 보일 때까지 조금씩 높임 (클로드)
    if (!isStreetSpot) {
      for (let k = 0; k < 14 && !isViewClearDense(a1Start, tgt, isTightView); k++) a1Start.y += 12;
      for (let k = 0; k < 14 && !isViewClearDense(a1End, tgt, isTightView); k++) a1End.y += 12;
    }

    // Angle 2: Deliberate alternate framing (curbside low angle for street showcase, else side/bird's-eye/reverse)
    const style = spotIdx % 3;
    const rotAnglesDeg = isStreetSpot
      ? [22, -22, 34, -34, 0]
      : style === 0
        ? [108, -108, 74, -74, 148, -148, 0]
        : style === 1
          ? [-88, 92, -135, 135, 45, -45, 0]
          : [150, -150, 108, -108, 65, -65, 0];

    let a2Start = heroPos.clone();
    const baseHoriz = Math.max(isStreetSpot ? 6 : 24, Math.hypot(heroOff.x, heroOff.z));
    for (let i = 0; i < rotAnglesDeg.length; i++) {
      const deg = rotAnglesDeg[i];
      const rad = THREE.MathUtils.degToRad(deg);
      const off = heroOff.clone();
      off.applyAxisAngle(THREE.Object3D.DEFAULT_UP, rad);

      if (isStreetSpot) {
        if (deg === 0 && i === rotAnglesDeg.length - 1) {
          off.set(heroOff.x * 0.9, Math.max(heroOff.y + 2.4, 3.2), heroOff.z * 0.9);
        } else {
          off.y = Math.max(off.y + 0.5, 1.5);
        }
      } else if (deg === 0 && i === rotAnglesDeg.length - 1) {
        // Fallback: guaranteed clear elevated overhead perspective
        off.set(heroOff.x * 0.85, Math.max(heroOff.y + (isCloseTemple ? 24 : 95), baseHoriz * 0.72), heroOff.z * 0.85);
      } else if (style === 1) {
        // Elevated Bird's-Eye Descent
        off.x *= 0.85;
        off.z *= 0.85;
        off.y = Math.max(off.y + (isCloseTemple ? 20 : 85), baseHoriz * 0.68);
      } else if (style === 2) {
        // Reverse Skyline Establishing Shot
        off.multiplyScalar(1.22);
        off.y = Math.max(off.y + (isCloseTemple ? 14 : 45), baseHoriz * 0.45);
      } else {
        // Side-Hero Dramatic Framing (keep elevated in dense Seoul downtown unless street/wide square)
        const minSideH = lm.id === 'seoul-tower' ? Math.max(off.y, 48) : off.y;
        off.y = minSideH;
      }

      const cand = new THREE.Vector3().copy(tgt).add(off);
      const surf = cityController.getSurfaceHeightAt?.(cand.x, cand.z, isStreetSpot ? 1.5 : 6) ?? -50;
      if (surf > -40) cand.y = Math.max(cand.y, surf + clearMargin);
      if (isSightlineClear(cand, tgt, isTightView) || i === rotAnglesDeg.length - 1) {
        a2Start = cand;
        break;
      }
    }

    const a2Len = Math.max(1, a2Start.distanceTo(tgt));
    const pushRatio2 = a2Len > minPullStop ? Math.min(isStreetSpot ? 0.16 : 0.22, (a2Len - minPullStop) / a2Len) : (isStreetSpot ? 0.06 : 0.10);
    const a2End = new THREE.Vector3().lerpVectors(a2Start, tgt, pushRatio2);
    if (!isStreetSpot && style === 1) {
      // Gentle crane descent along Angle 2 forward push-in
      a2End.y = Math.max(a2End.y - (isCloseTemple ? 6 : 20), (cityController.getSurfaceHeightAt?.(a2End.x, a2End.z, 4) ?? -50) + (isCloseTemple ? 6 : 16));
    } else {
      const s2 = cityController.getSurfaceHeightAt?.(a2End.x, a2End.z, isStreetSpot ? 1.5 : 4) ?? -50;
      if (s2 > -40) a2End.y = Math.max(a2End.y, s2 + surfPad);
    }

    // 정밀 모델 명소(광화문 등): 두 번째 장면은 사람 눈높이로 걸어 들어가며 올려다봄 (클로드)
    const eyeShot = lm.id === 'seoul-tower' ? HERO_EYE_SHOTS[spot.id] : null;
    if (eyeShot) {
      const at = (xz) => {
        const g = cityController.getSurfaceHeightAt?.(xz[0], xz[1], 1.5) ?? -50;
        return new THREE.Vector3(xz[0], Math.max(g > -40 ? g : 2, 1.2) + eyeShot.eye, xz[1]);
      };
      return { tgt, a1Start, a1End, a2Start: at(eyeShot.from), a2End: at(eyeShot.to), a2Tgt: new THREE.Vector3(...eyeShot.look), a2Eye: true, isStreetSpot, orbit: isStreetSpot ? null : planOrbit(tgt, a1End, isTightView) };
    }
    return { tgt, a1Start, a1End, a2Start, a2End, isStreetSpot, orbit: isStreetSpot ? null : planOrbit(tgt, a1End, isTightView) };
  }

  // 360도 한 바퀴 길: 반지름·높이는 도착 장면 그대로, 건물에 막히는 쪽은 미리 높여 두고 부드럽게 이음 (튕김 없음)
  function planOrbit(tgt, from, isTight) {
    const dx = from.x - tgt.x;
    const dz = from.z - tgt.z;
    // 너무 멀면 앞 빌딩에 가리기 쉬워서 조금 당겨 돎
    const r = THREE.MathUtils.clamp(Math.hypot(dx, dz), isTight ? 30 : 60, isTight ? 140 : 210);
    const a0 = Math.atan2(dx, dz);
    const baseY = from.y;
    const ys = new Float32Array(ORBIT_STEPS);
    const p = new THREE.Vector3();
    for (let i = 0; i < ORBIT_STEPS; i++) {
      const a = a0 + (i / ORBIT_STEPS) * Math.PI * 2;
      p.set(tgt.x + Math.sin(a) * r, baseY, tgt.z + Math.cos(a) * r);
      const surf = cityController.getSurfaceHeightAt?.(p.x, p.z, 10) ?? -50;
      if (surf > -40) p.y = Math.max(p.y, surf + (isTight ? 8 : 18));
      for (let k = 0; k < 14 && !isViewClearDense(p, tgt, isTight); k++) p.y += 12;
      ys[i] = p.y;
    }
    // 높여야 하는 곳은 앞뒤로 넓히고(미리 오르기) 몇 번 부드럽게 (둥근 길이라 끝과 처음이 이어짐)
    let cur = Float32Array.from(ys);
    for (let pass = 0; pass < 2; pass++) {
      const nx = new Float32Array(ORBIT_STEPS);
      for (let i = 0; i < ORBIT_STEPS; i++) {
        let m = cur[i];
        for (let j = -4; j <= 4; j++) m = Math.max(m, cur[(i + j + ORBIT_STEPS) % ORBIT_STEPS] - Math.abs(j) * 3);
        nx[i] = m;
      }
      cur = nx;
    }
    for (let pass = 0; pass < 4; pass++) {
      const nx = new Float32Array(ORBIT_STEPS);
      for (let i = 0; i < ORBIT_STEPS; i++) {
        const a = cur[(i - 1 + ORBIT_STEPS) % ORBIT_STEPS];
        const b = cur[(i + 1) % ORBIT_STEPS];
        nx[i] = Math.max(ys[i], a * 0.25 + cur[i] * 0.5 + b * 0.25);
      }
      cur = nx;
    }
    return { r, a0, ys: cur };
  }

  function sampleOrbit(orbit, tgt, t, out) {
    const f = (((t % 1) + 1) % 1) * ORBIT_STEPS;
    const i0 = Math.floor(f) % ORBIT_STEPS;
    const i1 = (i0 + 1) % ORBIT_STEPS;
    const y = THREE.MathUtils.lerp(orbit.ys[i0], orbit.ys[i1], f - Math.floor(f));
    const a = orbit.a0 + t * Math.PI * 2;
    out.set(tgt.x + Math.sin(a) * orbit.r, y, tgt.z + Math.cos(a) * orbit.r);
    return out;
  }

  function buildForwardFlight(lm, fromPos, fromTgt, targetPlan) {
    const p0 = fromPos.clone();
    const p3 = targetPlan.a1Start.clone();
    const dist = p0.distanceTo(p3);
    const isStreetSpot = !!targetPlan.isStreetSpot;
    const isCloseTemple = lm.id === 'kr-gyeongju-bulguksa' || lm.id === 'kr-hapcheon-haeinsa';
    const clearPad = isStreetSpot ? 2.2 : isCloseTemple ? 10 : Math.min(28, 16 + dist * 0.008);

    const depDir = new THREE.Vector3().subVectors(p3, p0);
    depDir.y = 0;
    if (depDir.lengthSq() < 1e-4) depDir.set(0, 0, -1);
    depDir.normalize();

    const arrDir = new THREE.Vector3().subVectors(targetPlan.tgt, p3);
    arrDir.y = 0;
    if (arrDir.lengthSq() < 1e-4) arrDir.copy(depDir);
    arrDir.normalize();

    // Gently climb slightly as we turn onto the forward flight heading
    const turnLift = isCloseTemple ? 4 : Math.min(28, Math.max(10, dist * 0.02));
    const turnToPos = new THREE.Vector3(
      p0.x + depDir.x * Math.min(18, dist * 0.08),
      Math.max(p0.y + turnLift, (cityController.getSurfaceHeightAt?.(p0.x, p0.z, 5) ?? -50) + (isCloseTemple ? 6 : 16)),
      p0.z + depDir.z * Math.min(18, dist * 0.08)
    );

    const climbBump = isCloseTemple ? Math.min(14, dist * 0.05) : Math.min(110, 18 + dist * 0.03);
    let p1, p2;
    if (dist < 150) {
      p1 = new THREE.Vector3().lerpVectors(turnToPos, p3, 0.34);
      p1.y += climbBump * 0.6;
      p2 = new THREE.Vector3().lerpVectors(turnToPos, p3, 0.68);
      p2.y += climbBump * 0.6;
    } else {
      const handle = THREE.MathUtils.clamp(dist * 0.34, 48, 420);
      p1 = new THREE.Vector3(
        turnToPos.x + depDir.x * handle,
        Math.max(turnToPos.y, p3.y) * 0.5 + turnToPos.y * 0.5 + climbBump,
        turnToPos.z + depDir.z * handle
      );
      p2 = new THREE.Vector3(
        p3.x - arrDir.x * handle,
        Math.max(turnToPos.y, p3.y) * 0.5 + p3.y * 0.5 + climbBump * 0.85,
        p3.z - arrDir.z * handle
      );
    }

    const bez = new THREE.CubicBezierCurve3(turnToPos, p1, p2, p3);
    const STEPS = 120;
    const pts = [];
    const baseLift = new Float32Array(STEPS + 1);
    for (let i = 0; i <= STEPS; i++) {
      const u = i / STEPS;
      const pt = bez.getPoint(u);
      const edgeFade = Math.min(1, Math.min(u, 1 - u) / 0.14);
      const rad = (isStreetSpot ? 0.9 : 2.0) + (isStreetSpot ? 4.0 : 16.0) * edgeFade;
      const surf = cityController.getSurfaceHeightAt?.(pt.x, pt.z, rad) ?? -50;
      const minEndPad = isStreetSpot ? 1.1 : 4.0;
      const margin = minEndPad + (clearPad - minEndPad) * edgeFade;
      const minY = surf > -40 ? surf + margin : -1e6;
      baseLift[i] = Math.max(0, minY - pt.y);
      pts.push(pt);
    }

    // Smooth climb envelope over adjacent steps so aircraft clears skyline cleanly without kinks
    const widened = new Float32Array(STEPS + 1);
    for (let i = 0; i <= STEPS; i++) {
      let ml = baseLift[i];
      for (let j = -7; j <= 7; j++) {
        const idx = THREE.MathUtils.clamp(i + j, 0, STEPS);
        ml = Math.max(ml, baseLift[idx] * (1.0 - Math.abs(j) * 0.06));
      }
      widened[i] = ml;
    }
    const smoothed = new Float32Array(STEPS + 1);
    smoothed.set(widened);
    for (let pass = 0; pass < 8; pass++) {
      const nxt = new Float32Array(STEPS + 1);
      nxt[0] = baseLift[0];
      nxt[STEPS] = baseLift[STEPS];
      for (let i = 1; i < STEPS; i++) {
        nxt[i] = Math.max(baseLift[i], smoothed[i - 1] * 0.25 + smoothed[i] * 0.5 + smoothed[i + 1] * 0.25);
      }
      smoothed.set(nxt);
    }
    for (let i = 0; i <= STEPS; i++) {
      pts[i].y += smoothed[i];
    }

    const lookAheadDist = THREE.MathUtils.clamp(dist * 0.35, 95, 420);
    // Initial forward target tangent at u = 0 so Turn phase lands seamlessly facing straight ahead
    const turnToTgt = computeForwardLookTarget(pts, 0, lookAheadDist, targetPlan.tgt);

    const dur = isCloseTemple
      ? THREE.MathUtils.clamp(Math.max(8.5, dist / 28), 8.5, 14.5)
      : THREE.MathUtils.clamp(Math.max(8.5, dist / 95), 8.5, 19.5);

    let maxLift = 0;
    for (let i = 0; i <= STEPS; i++) maxLift = Math.max(maxLift, smoothed[i]);
    return {
      pts,
      maxLift,
      lookAheadDist,
      dur,
      turnFromPos: p0,
      turnFromTgt: fromTgt.clone(),
      turnToPos: pts[0].clone(),
      turnToTgt
    };
  }

  function sampleFlightPoint(pts, u, outVec) {
    const maxIdx = pts.length - 1;
    const f = THREE.MathUtils.clamp(u, 0, 1) * maxIdx;
    const i0 = Math.floor(f);
    const i1 = Math.min(maxIdx, i0 + 1);
    outVec.lerpVectors(pts[i0], pts[i1], f - i0);
  }

  function computeForwardLookTarget(pts, u, lookDist, finalTgt) {
    sampleFlightPoint(pts, u, tmpA);
    sampleFlightPoint(pts, Math.min(1, u + 0.06), tmpB);
    tmpDir.subVectors(tmpB, tmpA);
    if (tmpDir.lengthSq() < 1e-4) {
      tmpDir.subVectors(finalTgt, tmpA);
    }
    tmpDir.normalize();
    const out = new THREE.Vector3(
      tmpA.x + tmpDir.x * lookDist,
      tmpA.y + tmpDir.y * lookDist - lookDist * 0.22,
      tmpA.z + tmpDir.z * lookDist
    );
    return out;
  }

  function startSpotStage(spotIdx, snapCamera = false) {
    subIdx = spotIdx;
    stageT = 0;
    const lm = playlist[lmIdx];
    const spot = subSpots[subIdx];
    if (!lm || !spot) return;

    cityController.prefetchSpot?.(spot);
    cityController.setActiveSpotId?.(spot.id);
    fadeEl.classList.remove('cut');

    if (snapCamera) {
      shotPlan = planSpotShots(lm, spot, subIdx, null);
      flightData = null;
      spotStage = 'angle1';
      camera.position.copy(shotPlan.a1Start);
      controls.target.copy(shotPlan.tgt);
      controls.update();
      cityController.syncCameraVisuals?.();
    } else {
      // Departing previous place: fade its caption out cleanly while hiding next place's text until visible
      hideSpotCard();
      const fromPos = camera.position.clone();
      const fromTgt = controls.target.clone();
      shotPlan = planSpotShots(lm, spot, subIdx, fromPos);
      const dist = fromPos.distanceTo(shotPlan.a1Start);
      const maxForwardHop = lm.id === 'seoul-tower' ? 4500 : 2500;
      if (dist > maxForwardHop) {
        flightData = {
          turnFromPos: fromPos,
          turnFromTgt: fromTgt,
          landApproachPos: shotPlan.a1Start.clone().add(new THREE.Vector3(0, 62, 0))
        };
        spotStage = 'longAscend';
      } else {
        flightData = buildForwardFlight(lm, fromPos, fromTgt, shotPlan);
        flyDur = flightData.dur;
        flyLift = 0;
        if (flightData.maxLift > HOP_FADE_LIFT && !shotPlan.isStreetSpot) {
          // 빌딩 숲을 넘느라 크게 솟구치거나 튕기느니, 화면을 잠깐 어둡게 했다가 다음 명소에서 밝힘
          spotStage = 'fadeHop';
          fadeEl.classList.remove('cut');
          fadeEl.classList.add('on');
        } else {
          spotStage = 'turn';
        }
      }
    }

    if (!manualTimeOverride && (NIGHT_SCENIC_IDS.has(lm.id) || landmarkStartedNight) && subSpots.length >= 2) {
      const progress = subSpots.length <= 1 ? 0 : subIdx / (subSpots.length - 1);
      const targetBlend = landmarkStartedNight ? 1 - progress : progress;
      const dur = snapCamera ? 0 : ((flightData?.dur || LONG_ASCEND_SEC + LONG_DESCEND_SEC) + TURN_SEC + 1.5) / tourSpeedScale;
      cityController.setNightBlend?.(targetBlend, dur);
    }

    updateStatusUi();
  }

  function loadCurrentLandmark() {
    const lm = playlist[lmIdx];
    if (!lm) return;
    phase = 'loading';
    phaseT = 0;
    subIdx = 0;
    stageT = 0;
    manualTimeOverride = false;
    shotPlan = null;
    flightData = null;
    singleSpotFlipped = false;
    cardShownForCurSpot = false;
    highlightTarget = 0;
    highlightAlpha = 0;
    cityController.updateTourHighlight?.(null, 0, 0);
    lastRenderedSpotKey = '';
    clearTimeout(titleTimer);
    clearTimeout(titleHideTimer);
    fadeEl.classList.remove('cut');
    fadeEl.classList.add('on');
    titleEl.classList.remove('show');
    cardEl.classList.remove('show');
    const prevWasNight = (cityController.getNightBlend?.() ?? 0) >= 0.55;
    landmarkStartedNight = prevWasNight;
    if (cityController.setNightBlend) {
      cityController.setNightBlend(landmarkStartedNight ? 1 : 0, 0);
    } else {
      cityController.setTimeOfDay(landmarkStartedNight ? 'night' : 'day');
    }
    enterCity(lm);
    subSpots = pickSpotsForLandmark(lm);
    // 서울은 코스 순서는 그대로 두고 출발점만 무작위 (늘 남산타워부터 시작하지 않게, 클로드)
    if (lm.id === 'seoul-tower' && subSpots.length > 3) {
      const k = Math.floor(Math.random() * subSpots.length);
      subSpots = [...subSpots.slice(k), ...subSpots.slice(0, k)];
    }
    updateStatusUi();
    syncUrlNow?.();
  }

  function jumpToLandmark(nextIdx) {
    if (!active || !playlist.length) return;
    if (nextIdx >= playlist.length && playlist.length > 2) {
      const last = playlist[lmIdx];
      playlist = shuffledPlaylist(group);
      if (playlist[0] === last) playlist.push(playlist.shift());
      nextIdx = 0;
    }
    lmIdx = ((nextIdx % playlist.length) + playlist.length) % playlist.length;
    loadCurrentLandmark();
  }

  // 대표 도시를 우선 진입시키고 나머지 도시는 매회 순서를 섞음
  function shuffledPlaylist(groupId) {
    const a = buildPlaylist(groupId).slice();
    // 첫 도시도 섞음: 매번 서울에서 시작하지 않게 (클로드)
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function setGroup(newGroup, keepCurrentIfPossible = false) {
    const nextList = shuffledPlaylist(newGroup);
    if (!nextList.length) return;
    const curId = playlist[lmIdx]?.id;
    group = LANDMARK_TOUR_COLLECTIONS.some((c) => c.id === newGroup) ? newGroup : 'all';
    playlist = nextList;
    if (active) {
      const found = keepCurrentIfPossible && curId ? playlist.findIndex((item) => item.id === curId) : -1;
      lmIdx = found >= 0 ? found : 0;
      if (found < 0 || !keepCurrentIfPossible) {
        loadCurrentLandmark();
      } else {
        subSpots = pickSpotsForLandmark(playlist[lmIdx]);
        updateStatusUi();
        syncUrlNow?.();
      }
    }
  }

  function advanceToNextSpotOrCity() {
    if (subIdx + 1 < subSpots.length) {
      startSpotStage(subIdx + 1, false);
    } else {
      hideSpotCard();
      phase = 'fadingOut';
      phaseT = 0;
      fadeEl.classList.remove('cut');
      fadeEl.classList.add('on');
    }
  }

  function update(dt) {
    if (!active || !playlist.length) return;
    const rawDt = Math.min(dt, 0.15);
    const sDt = rawDt * tourSpeedScale;
    uiToggle.update(rawDt);
    if (state.oceanMode || !state.cityMode || !state.earthGlobeMode) {
      stop(true);
      return;
    }

    const lm = playlist[lmIdx];
    if (phase === 'loading') {
      phaseT += dt;
      const ready = (cityController.isLoaded?.() && phaseT >= 0.05) || phaseT >= 2.2;
      if (ready) {
        phase = 'touring';
        phaseT = 0;
        startSpotStage(0, true);
        fadeEl.classList.remove('on');
        showTitleCard(lm);
      }
      return;
    }

    if (paused) {
      cityController.syncCameraVisuals?.();
      highlightAlpha += (highlightTarget - highlightAlpha) * Math.min(1, rawDt * (highlightTarget > highlightAlpha ? 4.5 : 5.5));
      cityController.updateTourHighlight?.(shotPlan?.tgt || null, highlightAlpha, rawDt);
      const tod = describeTimeOfDay(cityController.getNightBlend?.() ?? 0);
      const nextKey = `${group}:${lmIdx}:1:${tod.key}:${subIdx}`;
      if (nextKey !== lastStatusKey) updateStatusUi();
      return;
    }

    if (phase === 'fadingOut') {
      phaseT += sDt;
      highlightTarget = 0;
      highlightAlpha = Math.max(0, highlightAlpha - rawDt * 4.5);
      cityController.updateTourHighlight?.(shotPlan?.tgt || null, highlightAlpha, rawDt);
      if (phaseT >= FADE_OUT_SEC) {
        jumpToLandmark(lmIdx + 1);
      }
      return;
    }

    // phase === 'touring'
    stageT += sDt;
    if (subSpots.length === 1 && !manualTimeOverride && !singleSpotFlipped && stageT >= 3.0 && (NIGHT_SCENIC_IDS.has(lm.id) || landmarkStartedNight)) {
      singleSpotFlipped = true;
      cityController.setNightBlend?.(landmarkStartedNight ? 0 : 1, 7.0);
    }
    {
      const tod = describeTimeOfDay(cityController.getNightBlend?.() ?? 0);
      const nextKey = `${group}:${lmIdx}:0:${tod.key}:${subIdx}`;
      if (nextKey !== lastStatusKey) updateStatusUi();
    }

    if (!shotPlan) {
      phase = 'fadingOut';
      phaseT = 0;
      fadeEl.classList.remove('cut');
      fadeEl.classList.add('on');
      return;
    }

    if (spotStage === 'turn' && flightData) {
      const k = ease(Math.min(1, stageT / TURN_SEC));
      camera.position.lerpVectors(flightData.turnFromPos, flightData.turnToPos, k);
      controls.target.lerpVectors(flightData.turnFromTgt, flightData.turnToTgt, k);
      if (stageT >= TURN_SEC) {
        spotStage = 'fly';
        stageT = 0;
      }
    } else if (spotStage === 'fly' && flightData) {
      const u = ease(Math.min(1, stageT / flyDur));
      sampleFlightPoint(flightData.pts, u, camera.position);
      const flyMargin = shotPlan?.isStreetSpot ? THREE.MathUtils.lerp(8.0, 1.1, THREE.MathUtils.smoothstep(u, 0.55, 0.98)) : 8.0;
      const dynRad = shotPlan?.isStreetSpot && u > 0.7 ? 1.5 : 6;
      // 바로 아래와 조금 앞 길을 함께 보고, 필요한 높이로 부드럽게 오르내림 (딱 붙여 올리면 튕겨 보였음)
      let need = 0;
      for (const ahead of [0, 0.025, 0.05]) {
        sampleFlightPoint(flightData.pts, Math.min(1, u + ahead), tmpC);
        const sAh = cityController.getSurfaceHeightAt?.(tmpC.x, tmpC.z, dynRad) ?? -50;
        if (sAh > -40) need = Math.max(need, sAh + flyMargin - tmpC.y);
      }
      flyLift += (need - flyLift) * Math.min(1, rawDt * (need > flyLift ? 3.0 : 0.8));
      camera.position.y += Math.max(0, flyLift);
      const dynSurf = cityController.getSurfaceHeightAt?.(camera.position.x, camera.position.z, dynRad) ?? -50;
      if (dynSurf > -40 && camera.position.y < dynSurf + 1.0) camera.position.y = dynSurf + 1.0; // 뚫고 들어가는 것만 막음

      const fwdLook = computeForwardLookTarget(flightData.pts, u, flightData.lookAheadDist, shotPlan.tgt);
      if (u > 0.60) {
        const blend = ease((u - 0.60) / 0.40);
        controls.target.lerpVectors(fwdLook, shotPlan.tgt, blend);
      } else {
        controls.target.copy(fwdLook);
      }

      if (!cardShownForCurSpot && u >= 0.88) {
        tmpA.subVectors(controls.target, camera.position).normalize();
        tmpB.subVectors(shotPlan.tgt, camera.position).normalize();
        const isTightView = lm.id === 'kr-gyeongju-bulguksa' || lm.id === 'kr-hapcheon-haeinsa' || !!shotPlan?.isStreetSpot;
        if (tmpA.dot(tmpB) > 0.96 && isSightlineClear(camera.position, shotPlan.tgt, isTightView)) {
          revealSpotCard();
        }
      }

      if (stageT >= flyDur) {
        spotStage = 'angle1';
        stageT = 0;
        if (!cardShownForCurSpot) revealSpotCard();
      }
    } else if (spotStage === 'fadeHop') {
      if (stageT >= HOP_FADE_SEC) {
        camera.position.copy(shotPlan.a1Start);
        controls.target.copy(shotPlan.tgt);
        fadeEl.classList.remove('on');
        spotStage = 'angle1';
        stageT = 0;
        revealSpotCard();
      }
    } else if (spotStage === 'longAscend' && flightData) {
      const k = ease(Math.min(1, stageT / LONG_ASCEND_SEC));
      camera.position.copy(flightData.turnFromPos);
      camera.position.y += k * 75;
      controls.target.copy(flightData.turnFromTgt);
      if (stageT >= LONG_ASCEND_SEC - FADE_OUT_SEC) {
        fadeEl.classList.remove('cut');
        fadeEl.classList.add('on');
      }
      if (stageT >= LONG_ASCEND_SEC) {
        // Snap gently behind forward landing approach line behind curtain
        tmpDir.subVectors(shotPlan.tgt, shotPlan.a1Start).normalize();
        const startLand = shotPlan.a1Start.clone().addScaledVector(tmpDir, -85);
        startLand.y = Math.max(shotPlan.a1Start.y + 60, (cityController.getSurfaceHeightAt?.(startLand.x, startLand.z, 6) ?? -50) + 22);
        flightData.landFrom = startLand;
        camera.position.copy(startLand);
        controls.target.copy(shotPlan.tgt);
        fadeEl.classList.remove('on');
        spotStage = 'longDescend';
        stageT = 0;
      }
    } else if (spotStage === 'longDescend' && flightData) {
      const k = ease(Math.min(1, stageT / LONG_DESCEND_SEC));
      camera.position.lerpVectors(flightData.landFrom, shotPlan.a1Start, k);
      controls.target.copy(shotPlan.tgt);
      if (!cardShownForCurSpot && k >= 0.62) {
        const isCloseTemple = lm.id === 'kr-gyeongju-bulguksa' || lm.id === 'kr-hapcheon-haeinsa';
        if (isSightlineClear(camera.position, shotPlan.tgt, isCloseTemple)) {
          revealSpotCard();
        }
      }
      if (stageT >= LONG_DESCEND_SEC) {
        spotStage = 'angle1';
        stageT = 0;
        if (!cardShownForCurSpot) revealSpotCard();
      }
    } else if (spotStage === 'angle1') {
      if (!cardShownForCurSpot) revealSpotCard();
      const a1Sec = shotPlan.orbit ? ARRIVE_SEC : ANGLE1_SEC;
      const k = ease(Math.min(1, stageT / a1Sec));
      camera.position.lerpVectors(shotPlan.a1Start, shotPlan.a1End, k);
      controls.target.copy(shotPlan.tgt);
      if (stageT >= a1Sec && shotPlan.orbit) {
        spotStage = 'orbit';
        stageT = 0;
      } else if (stageT >= a1Sec) {
        spotStage = 'cutOut';
        stageT = 0;
        fadeEl.classList.remove('cut'); // 두 번째 장면으로도 부드럽게 페이드
        fadeEl.classList.add('on');
      }
    } else if (spotStage === 'orbit') {
      // 천천히 한 바퀴: 처음·끝은 살살, 도착 장면 높이에서 막힌 쪽 높이로 부드럽게 넘어감
      const p = Math.min(1, stageT / ORBIT_SEC);
      const t = p * p * (3 - 2 * p);
      sampleOrbit(shotPlan.orbit, shotPlan.tgt, t, tmpC);
      const blendIn = THREE.MathUtils.smoothstep(stageT, 0, 3.0);
      camera.position.lerpVectors(shotPlan.a1End, tmpC, blendIn);
      controls.target.copy(shotPlan.tgt);
      if (stageT >= ORBIT_SEC) {
        if (shotPlan.a2Eye) {
          // 광화문 등 정밀 모델은 한 바퀴 뒤 사람 눈높이 장면도 보여 줌
          spotStage = 'cutOut';
          stageT = 0;
          fadeEl.classList.remove('cut');
          fadeEl.classList.add('on');
        } else {
          advanceToNextSpotOrCity();
        }
      }
    } else if (spotStage === 'cutOut') {
      if (stageT >= CUT_HALF_SEC) {
        camera.position.copy(shotPlan.a2Start);
        controls.target.copy(shotPlan.a2Tgt || shotPlan.tgt);
        if (shotPlan.a2Eye) highlightTarget = 0; // 눈높이 장면은 외곽선 없이 실제 모습만
        fadeEl.classList.remove('on');
        spotStage = 'angle2';
        stageT = 0;
      }
    } else if (spotStage === 'angle2') {
      if (stageT >= 0.35 && fadeEl.classList.contains('cut')) fadeEl.classList.remove('cut');
      const k = ease(Math.min(1, stageT / ANGLE2_SEC));
      camera.position.lerpVectors(shotPlan.a2Start, shotPlan.a2End, k);
      controls.target.copy(shotPlan.a2Tgt || shotPlan.tgt);
      if (stageT >= ANGLE2_SEC) {
        advanceToNextSpotOrCity();
      }
    }

    controls.update();
    cityController.syncCameraVisuals?.();
    highlightAlpha += (highlightTarget - highlightAlpha) * Math.min(1, rawDt * (highlightTarget > highlightAlpha ? 4.5 : 5.5));
    cityController.updateTourHighlight?.(shotPlan?.tgt || null, highlightAlpha, rawDt);
  }

  function start(initialGroup = 'all', startId = null) {
    const validGroup = LANDMARK_TOUR_COLLECTIONS.some((c) => c.id === initialGroup) ? initialGroup : 'all';
    group = validGroup;
    playlist = shuffledPlaylist(group);
    if (!playlist.length) return;

    if (!active) {
      prepare?.();
      savedDamping = controls.enableDamping;
      controls.enableDamping = false;
      savedAutoSpin = state.globeAutoSpin;
      state.globeAutoSpin = false;
      active = true;
      paused = false;
      document.body.classList.add('landmark-show');
      uiToggle.start();
      wakeCursor();
      navigator.wakeLock
        ?.request('screen')
        .then((l) => (wakeLock = l))
        .catch(() => {});
      cityController.setNightBlend?.(0, 0);
    }

    const startIdx = startId ? playlist.findIndex((lm) => lm.id === startId) : 0;
    lmIdx = startIdx >= 0 ? startIdx : 0;
    loadCurrentLandmark();
    window.dispatchEvent(new CustomEvent('solar:state-change'));
  }

  function stop(quiet = false) {
    if (!active) return;
    active = false;
    shotPlan = null;
    flightData = null;
    uiToggle.stop();
    paused = false;
    phase = 'idle';
    clearTimeout(titleTimer);
    clearTimeout(titleHideTimer);
    clearTimeout(cursorTimer);
    fadeEl.classList.remove('on', 'cut');
    titleEl.classList.remove('show');
    hideSpotCard();
    highlightTarget = 0;
    highlightAlpha = 0;
    cityController.updateTourHighlight?.(null, 0, 0);
    document.body.classList.remove('landmark-show', 'landmark-cursor');
    controls.enableDamping = savedDamping;
    state.globeAutoSpin = savedAutoSpin;
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    if (quiet) {
      // Quietly yielded to another mode
    } else if (state.cityMode) {
      onExitKeepCity?.(playlist[lmIdx] || null);
    } else {
      exitCity?.(true);
    }
    window.dispatchEvent(new CustomEvent('solar:state-change'));
  }

  function buildShareUrl() {
    const params = new URLSearchParams();
    params.set('tour', 'landmark');
    if (group !== 'all') params.set('group', group);
    const lm = playlist[lmIdx];
    if (lm) params.set('id', lm.id);
    if (locale !== 'ko') params.set('lang', locale);
    if (new URLSearchParams(location.search).get('lite') === '1') params.set('lite', '1');
    return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
  }

  function refreshLocaleUi(nextLoc = detectTourLocale()) {
    locale = nextLoc;
    str = getTourStrings(locale);
    const collections = str.ui.collections || LANDMARK_TOUR_COLLECTIONS;
    groupsEl.querySelectorAll('.lt-group-btn').forEach((b) => {
      const col = collections.find((c) => c.id === b.dataset.group);
      if (col) {
        b.textContent = col.label;
        b.title = col.fullLabel;
      }
    });
    if (prevBtn) prevBtn.title = str.ui.prevCityTitle;
    if (pauseBtn) pauseBtn.title = str.ui.pauseTitle;
    if (nextBtn) nextBtn.title = str.ui.nextCityTitle;
    if (speedBtn) speedBtn.title = str.ui.speedTitle;
    if (timeBtn) timeBtn.title = str.ui.timeTitle;
    if (langBtn) langBtn.title = str.ui.langTitle || 'Language';
    if (exitBtn) {
      exitBtn.textContent = str.ui.exitLabel;
      exitBtn.title = str.ui.exitTitle;
    }
    const curLm = playlist[lmIdx];
    if (active && curLm && titleEl.classList.contains('show')) {
      const banner = getCityTitleMeta(curLm, locale);
      titleEl.querySelector('strong').textContent = banner.title;
      fitOneLine(titleEl.querySelector('strong'));
      titleEl.querySelector('span').textContent = banner.subtitle;
    }
    updateStatusUi();
  }

  for (const col of str.ui.collections) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lt-btn lt-group-btn';
    b.dataset.group = col.id;
    b.textContent = col.label;
    b.title = col.fullLabel;
    b.addEventListener('click', () => {
      b.blur();
      setGroup(col.id, false);
    });
    groupsEl.appendChild(b);
  }

  prevBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    paused = false;
    jumpToLandmark(lmIdx - 1);
  });
  nextBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    paused = false;
    jumpToLandmark(lmIdx + 1);
  });
  pauseBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    paused = !paused;
    updateStatusUi();
  });
  speedBtn?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    tourSpeedScale = tourSpeedScale === 1 ? 2 : tourSpeedScale === 2 ? 3 : 1;
    updateStatusUi();
  });
  timeBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const curBlend = cityController.getNightBlend?.() ?? (cityController.getTimeOfDay() === 'night' ? 1 : 0);
    const toNight = curBlend < 0.5;
    manualTimeOverride = true;
    landmarkStartedNight = !toNight;
    cityController.setTimeOfDay(toNight ? 'night' : 'day', 2.8);
    updateStatusUi();
  });
  langBtn?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const ids = SUPPORTED_TOUR_LOCALES.map((l) => l.id);
    const nextLoc = ids[(ids.indexOf(locale) + 1) % ids.length];
    setTourLocale(nextLoc);
    syncUrlNow?.();
  });
  window.addEventListener('solar:locale-change', (ev) => {
    refreshLocaleUi(ev.detail?.locale || detectTourLocale());
  });
  exitBtn.addEventListener('click', () => stop(false));
  const uiToggle = createTourUiToggle(root, 'landmark-ui-hidden');

  window.addEventListener('mousemove', wakeCursor, { passive: true });
  window.addEventListener('touchstart', wakeCursor, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (!active) return;
    if (document.querySelector('.tv-menu')) return;
    wakeCursor();
    if (e.key === 'Escape') {
      stop(false);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      paused = false;
      jumpToLandmark(lmIdx + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      paused = false;
      jumpToLandmark(lmIdx - 1);
    } else if (e.code === 'Space' || e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      paused = !paused;
      updateStatusUi();
    }
  });

  return {
    start,
    stop,
    update,
    setGroup,
    buildShareUrl,
    isActive: () => active,
    getGroup: () => group,
    getCurrentLandmark: () => playlist[lmIdx] || null,
    next: () => jumpToLandmark(lmIdx + 1),
    prev: () => jumpToLandmark(lmIdx - 1),
    toggle: (grp = 'all') => (active ? stop(false) : start(grp))
  };
}
