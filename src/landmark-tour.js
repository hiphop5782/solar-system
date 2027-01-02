// 명소 순회 모드 (TV·전시·자동 감상용 3D 도시 명소 투어)
// - 한 도시에서 오래 머물며 각 명소를 정면 비행 + 다각도 전환(각도 컷)으로 하나씩 소개
// - 다국어 리소스(tour-i18n.js) 분리로 추후 국제화(?lang=en 등) 확장 지원
import * as THREE from 'three';
import { isOpenPlace } from './free-access.js?v=376';
import { createTourUiToggle, fitOneLine } from './tour-ui.js?v=376';
import { routeUrl } from './page-meta.js?v=376';
import {
  detectTourLocale,
  setTourLocale,
  SUPPORTED_TOUR_LOCALES,
  getTourStrings,
  getCityTitleMeta,
  getSpotCaption
} from './data/tour-i18n.js?v=376';
import { HERO_EYE_SHOTS } from './gwanghwamun-gate.js?v=376';
import { WAVE_NIGHT_SCENIC_IDS, WAVE_TRAD_IDS } from './data/wave-cities.js?v=376';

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
  'bo-uyuni-salar',
  'aq-king-sejong',
  'tr-cappadocia-goreme',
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
  'seoul-tower',
  ...WAVE_TRAD_IDS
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
  'agra-tajmahal',
  ...WAVE_NIGHT_SCENIC_IDS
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
  'dongnimmun',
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
  'dongnimmun',
  'yi-sunsin',
  'sejong',
  'gwanghwamun',
  'gyeongbokgung',
  'cheongwadae',
  'changdeok',
  'dongdaemun'
];

// 명소 사이는 천천히 날아가며 주변 경치를 보여 주고, 장면마다 충분히 머묾 (클로드: 빨랐던 전환을 예전 속도로 되돌림)
const TURN_SEC = 1.6;
const ANGLE1_SEC = 5.5;
const CUT_HALF_SEC = 0.6;
const ANGLE2_SEC = 6.0;
const LONG_ASCEND_SEC = 2.6;
const LONG_DESCEND_SEC = 6.2;
const FADE_OUT_SEC = 1.4;
// 명소 소개: 도착해서 살짝 다가간 뒤 천천히 돌며 전경을 보여 줌
const ARRIVE_SEC = 4.0;
const ORBIT_SEC = 34.0;
const ORBIT_STEPS = 96;
const TOUR_ARRIVE_TURN = {};
// 이동 길에 고층 빌딩이 너무 많이 막고 있으면(이만큼 넘게 솟아야 하면) 날지 않고 페이드로 넘어감
const HOP_FADE_LIFT = 62;
const HOP_FADE_SEC = 0.7;

const ease = (x) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

const ease5 = (x) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

const catmullScalar = (p0, p1, p2, p3, t) => {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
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
    <div class="landmark-tour-status" role="button" tabindex="0" aria-expanded="false" aria-live="polite" title="${str.ui.cityListTitle || '이동할 3D 도시 고르기'}">
      <strong class="lt-badge"></strong>
      <span class="lt-sub"></span>
    </div>
    <div class="landmark-tour-controls" role="toolbar" aria-label="도시 여행 조작">
      <div class="lt-groups"></div>
      <div class="lt-actions">
        <button type="button" class="lt-btn lt-prev" title="${str.ui.prevCityTitle}">◀</button>
        <button type="button" class="lt-btn lt-picker-toggle" aria-expanded="false" title="${str.ui.cityListTitle || '이동할 3D 도시 고르기'}">${str.ui.cityListBtn || '📋 도시 목록'} ▾</button>
        <button type="button" class="lt-btn lt-next" title="${str.ui.nextCityTitle}">▶</button>
        <button type="button" class="lt-btn lt-pause" title="${str.ui.pauseTitle}">⏸</button>
        <button type="button" class="lt-btn lt-speed" title="${str.ui.speedTitle}">⚡ 1x</button>
        <button type="button" class="lt-btn lt-time" title="${str.ui.timeTitle}">🌙</button>
        <button type="button" class="lt-btn lt-lang" title="${str.ui.langTitle || 'Language'}">🌐 ${locale.toUpperCase()}</button>
        <button type="button" class="lt-btn lt-exit" title="${str.ui.exitTitle}">${str.ui.exitLabel}</button>
      </div>
    </div>
    <div class="lt-city-picker hidden" role="dialog" aria-modal="false" aria-label="${str.ui.cityListTitle || '이동할 3D 도시 고르기'}">
      <div class="lt-picker-head">
        <strong class="lt-picker-title"></strong>
        <button type="button" class="lt-btn lt-picker-close" aria-label="Close">✕</button>
      </div>
      <div class="lt-picker-tabs"></div>
      <input type="search" class="lt-picker-search" placeholder="${str.ui.cityListSearch || '🔍 도시·국가 검색...'}" />
      <div class="lt-picker-list"></div>
    </div>
    <div class="landmark-tour-title"><strong></strong><span></span></div>
    <div class="landmark-tour-card"><strong class="lt-spot-title"></strong><p></p></div>
  `;
  document.body.appendChild(root);

  const fadeEl = root.querySelector('.landmark-tour-fade');
  const statusEl = root.querySelector('.landmark-tour-status');
  const statusBadgeEl = root.querySelector('.lt-badge');
  const statusSubEl = root.querySelector('.lt-sub');
  const groupsEl = root.querySelector('.lt-groups');
  const prevBtn = root.querySelector('.lt-prev');
  const pickerBtn = root.querySelector('.lt-picker-toggle');
  const pauseBtn = root.querySelector('.lt-pause');
  const nextBtn = root.querySelector('.lt-next');
  const speedBtn = root.querySelector('.lt-speed');
  const timeBtn = root.querySelector('.lt-time');
  const langBtn = root.querySelector('.lt-lang');
  const exitBtn = root.querySelector('.lt-exit');
  const pickerEl = root.querySelector('.lt-city-picker');
  const pickerTitleEl = root.querySelector('.lt-picker-title');
  const pickerCloseBtn = root.querySelector('.lt-picker-close');
  const pickerTabsEl = root.querySelector('.lt-picker-tabs');
  const pickerSearchEl = root.querySelector('.lt-picker-search');
  const pickerListEl = root.querySelector('.lt-picker-list');
  const titleEl = root.querySelector('.landmark-tour-title');
  const cardEl = root.querySelector('.landmark-tour-card');
  const spotTitleEl = cardEl.querySelector('.lt-spot-title');
  const spotDescEl = cardEl.querySelector('p');

  let active = false;
  let paused = false;
  let pickerOpen = false;
  let pickerGroup = 'all';
  let pickerQuery = '';
  let pickerListKey = ''; // 목록을 그린 때의 언어·도시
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
  let cityControlsProfile = null;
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

  // 상태 줄을 다시 그려야 하는지 보는 값. 비교하는 쪽과 저장하는 쪽이 어긋나면 매 프레임 다시 그리게 되므로 여기서만 만듦
  function statusKey(todKey) {
    return `${locale}:${group}:${lmIdx}:${paused ? 1 : 0}:${todKey}:${subIdx}`;
  }

  function updateStatusUi() {
    const collections = str.ui.collections || LANDMARK_TOUR_COLLECTIONS;
    const colDef = collections.find((c) => c.id === group) || collections[0];
    const lm = playlist[lmIdx];
    const blend = cityController.getNightBlend?.() ?? (cityController.getTimeOfDay?.() === 'night' ? 1 : 0);
    const tod = describeTimeOfDay(blend);
    lastStatusKey = statusKey(tod.key);
    statusBadgeEl.textContent = `${colDef.label} · ${lmIdx + 1}/${playlist.length}${paused ? ` · ${str.ui.pausedTag}` : ''} ▾`;
    const banner = lm ? getCityTitleMeta(lm, locale) : { title: '' };
    const wx = cityController.getWeatherState?.(locale);
    const wxTag = wx && lm
      ? ` · ${wx.emoji} ${wx.label}${wx.tempC != null ? ` ${Math.round(wx.tempC)}°C` : ''}`
      : '';
    statusSubEl.textContent = lm ? `${banner.title} · ${tod.text}${wxTag}` : '';
    if (pauseBtn) pauseBtn.textContent = paused ? '▶' : '⏸';
    if (speedBtn) speedBtn.textContent = `⚡ ${tourSpeedScale}x`;
    if (timeBtn) timeBtn.textContent = tod.btnIcon;
    if (langBtn) langBtn.textContent = `🌐 ${locale.toUpperCase()}`;
    if (pickerBtn) {
      pickerBtn.textContent = `${str.ui.cityListBtn || '📋 도시 목록'} ${pickerOpen ? '▴' : '▾'}`;
      pickerBtn.classList.toggle('active', pickerOpen);
      pickerBtn.setAttribute('aria-expanded', pickerOpen ? 'true' : 'false');
    }
    if (playlist.length > 1) {
      const prevLm = playlist[(lmIdx - 1 + playlist.length) % playlist.length];
      const nextLm = playlist[(lmIdx + 1) % playlist.length];
      if (prevBtn && prevLm) prevBtn.title = `${str.ui.prevCityTitle} · ${getCityTitleMeta(prevLm, locale).title}`;
      if (nextBtn && nextLm) nextBtn.title = `${str.ui.nextCityTitle} · ${getCityTitleMeta(nextLm, locale).title}`;
    }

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
    // 누르는 사이에 버튼이 새것으로 바뀌면 클릭이 사라지므로, 지금 도시나 언어가 바뀐 때만 다시 그림
    if (pickerOpen && pickerListKey !== `${locale}:${lm?.id || ''}`) renderCityPickerList();
  }

  function matchesPickerQuery(item, q) {
    if (!q) return true;
    let hay = `${item.id} ${item.city} ${item.name} ${item.country || ''}`;
    for (const loc of SUPPORTED_TOUR_LOCALES) {
      const m = getCityTitleMeta(item, loc.id);
      hay += ` ${m.title || ''} ${m.subtitle || ''}`;
    }
    return hay.toLowerCase().includes(q);
  }

  function selectCityFromPicker(pickedLm) {
    if (!active || !pickedLm) return;
    setCityPickerOpen(false);
    paused = false;
    if (!playlist.some((item) => item.id === pickedLm.id)) {
      const inPickerGroup = buildPlaylist(pickerGroup).some((item) => item.id === pickedLm.id);
      group = inPickerGroup ? pickerGroup : 'all';
      playlist = shuffledPlaylist(group);
    }
    const targetIdx = playlist.findIndex((item) => item.id === pickedLm.id);
    jumpToLandmark(targetIdx >= 0 ? targetIdx : 0);
  }

  function renderCityPickerTabs() {
    if (!pickerTabsEl) return;
    const collections = str.ui.collections || LANDMARK_TOUR_COLLECTIONS;
    pickerTabsEl.innerHTML = '';
    for (const col of collections) {
      if (!buildPlaylist(col.id).some((item) => isOpenPlace('cities', item.id))) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `lt-btn lt-picker-tab${pickerGroup === col.id ? ' active' : ''}`;
      b.dataset.group = col.id;
      b.textContent = col.label;
      b.title = col.fullLabel;
      b.addEventListener('click', () => {
        b.blur();
        pickerGroup = col.id;
        renderCityPickerTabs();
        renderCityPickerList();
      });
      pickerTabsEl.appendChild(b);
    }
  }

  function renderCityPickerList() {
    if (!pickerListEl) return;
    const q = pickerQuery.trim().toLowerCase();
    const source = q ? buildPlaylist('all') : buildPlaylist(pickerGroup);
    const filtered = source.filter((item) => isOpenPlace('cities', item.id) && matchesPickerQuery(item, q));
    const curLmId = playlist[lmIdx]?.id;
    pickerListKey = `${locale}:${curLmId || ''}`;

    if (pickerTitleEl) {
      pickerTitleEl.textContent = `📍 ${str.ui.cityListTitle || '이동할 3D 도시 고르기'} (${filtered.length})`;
    }
    pickerListEl.innerHTML = '';
    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'lt-picker-empty';
      empty.textContent = str.ui.noResults || '일치하는 도시가 없어요';
      pickerListEl.appendChild(empty);
      return;
    }
    for (const item of filtered) {
      const meta = getCityTitleMeta(item, locale);
      const isCur = item.id === curLmId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lt-picker-item${isCur ? ' active' : ''}`;
      btn.dataset.cityId = item.id;

      const nameEl = document.createElement('span');
      nameEl.className = 'lt-picker-item-name';
      nameEl.textContent = `${item.emoji} ${meta.title}`;
      btn.appendChild(nameEl);

      const subText = isCur ? `${str.ui.currentCityBadge || '현재'} · ${meta.subtitle || item.country || ''}` : (meta.subtitle || item.country || '');
      if (subText) {
        const subEl = document.createElement('span');
        subEl.className = 'lt-picker-item-sub';
        subEl.textContent = subText;
        btn.appendChild(subEl);
      }

      btn.addEventListener('click', () => selectCityFromPicker(item));
      pickerListEl.appendChild(btn);
    }
  }

  function setCityPickerOpen(nextOpen) {
    const targetOpen = Boolean(nextOpen) && active;
    pickerOpen = targetOpen;
    root.classList.toggle('lt-picker-open', targetOpen);
    pickerEl?.classList.toggle('hidden', !targetOpen);
    statusEl?.setAttribute('aria-expanded', targetOpen ? 'true' : 'false');
    if (pickerBtn) {
      pickerBtn.textContent = `${str.ui.cityListBtn || '📋 도시 목록'} ${targetOpen ? '▴' : '▾'}`;
      pickerBtn.classList.toggle('active', targetOpen);
      pickerBtn.setAttribute('aria-expanded', targetOpen ? 'true' : 'false');
    }
    if (targetOpen) {
      pickerGroup = group;
      pickerQuery = '';
      if (pickerSearchEl) pickerSearchEl.value = '';
      renderCityPickerTabs();
      renderCityPickerList();
      wakeCursor();
      requestAnimationFrame(() => {
        pickerListEl?.querySelector('.lt-picker-item.active')?.scrollIntoView({ block: 'center' });
      });
    }
  }

  function captureCityControlsProfile() {
    cityControlsProfile = {
      enabled: controls.enabled,
      minDistance: controls.minDistance,
      maxDistance: controls.maxDistance,
      maxPolarAngle: controls.maxPolarAngle
    };
  }

  function applyScriptedControlsLock() {
    controls.enabled = false;
    controls.enableDamping = false;
    controls.minDistance = 0.5;
    controls.maxDistance = Infinity;
    controls.maxPolarAngle = Math.PI * 0.96;
  }

  function releaseScriptedControls(allowDamping = savedDamping) {
    const prof = cityControlsProfile;
    if (prof) {
      controls.minDistance = prof.minDistance;
      controls.maxDistance = prof.maxDistance;
      controls.maxPolarAngle = prof.maxPolarAngle;
    }
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = allowDamping;
    controls.enabled = prof ? prof.enabled : true;
  }

  function applyTourCameraFrame() {
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
  }

  function revealSpotCard() {
    const lm = playlist[lmIdx];
    const spot = subSpots[subIdx];
    if (!lm || !spot) return;
    cardShownForCurSpot = true;
    highlightTarget = 1;
    lastRenderedSpotKey = `${locale}:${lm.id}:${spot.id}`;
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

  // 장면을 미리 짤 때 쓰는 촘촘한 가림 검사 (대상 기념물 자체는 빼고 앞쪽 시야만 검사)
  function isViewClearDense(camPos, targetVec, isTight) {
    const distXZ = Math.hypot(targetVec.x - camPos.x, targetVec.z - camPos.z);
    if (distXZ < 12) return true;
    const sx = -(targetVec.z - camPos.z);
    const sz = targetVec.x - camPos.x;
    const sl = distXZ || 1;
    const side = isTight ? 0 : Math.min(12, Math.max(4, sl * 0.12));
    // Stop checking 12-16m before target center so statue/monument pedestal doesn't occlude itself
    const endF = Math.min(0.84, Math.max(0.45, 1 - (isTight ? 10 : 16) / distXZ));
    const probeRad = isTight ? 1.2 : Math.min(4.5, Math.max(2.0, distXZ * 0.06));
    for (const k of side ? [0, 1, -1] : [0]) {
      const tx = targetVec.x + (sx / sl) * side * k;
      const tz = targetVec.z + (sz / sl) * side * k;
      const aimY = targetVec.y + (isTight ? 2 : Math.min(8, sl * 0.04 + 2));
      for (let i = 2; i <= 18; i++) {
        const f = (i / 20) * endF;
        if (f <= 0.04) continue;
        const px = THREE.MathUtils.lerp(camPos.x, tx, f);
        const pz = THREE.MathUtils.lerp(camPos.z, tz, f);
        const py = THREE.MathUtils.lerp(camPos.y, aimY, f);
        const surf = cityController.getSurfaceHeightAt?.(px, pz, probeRad, true) ?? -50;
        if (surf > py - 2.0) return false;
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

    // Keep authored hero front perspective intact; adjust azimuth slightly before climbing if foreground buildings clip sightline
    let a1Start = heroPos.clone();
    const surfPad = isStreetSpot ? 1.1 : isCloseTemple ? 5 : 10;
    const clampSurfaceY = (v) => {
      const s = cityController.getSurfaceHeightAt?.(v.x, v.z, isStreetSpot ? 1.5 : 4) ?? -50;
      if (s > -40) v.y = Math.max(v.y, s + surfPad);
    };
    clampSurfaceY(a1Start);

    if (!isStreetSpot && !isViewClearDense(a1Start, tgt, isTightView)) {
      let picked = null;
      for (const deg of [14, -14, 28, -28]) {
        const cand = heroOff.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, THREE.MathUtils.degToRad(deg)).add(tgt);
        clampSurfaceY(cand);
        if (isViewClearDense(cand, tgt, isTightView)) {
          picked = cand;
          break;
        }
      }
      if (picked) {
        a1Start = picked;
      } else {
        const maxSteps = baseDist < 120 ? 5 : 16;
        for (let k = 0; k < maxSteps && !isViewClearDense(a1Start, tgt, isTightView); k++) a1Start.y += 5;
      }
    }

    // Gentle straight nose-first push-in along Angle 1 sightline
    const minPullStop = isStreetSpot ? Math.max(8, baseDist * 0.72) : Math.max(isCloseTemple ? 18 : 28, baseDist * 0.55);
    const a1Len = Math.max(1, a1Start.distanceTo(tgt));
    const pushRatio1 = a1Len > minPullStop ? Math.min(isStreetSpot ? 0.14 : 0.20, (a1Len - minPullStop) / a1Len) : (isStreetSpot ? 0.05 : 0.08);
    const a1End = new THREE.Vector3().lerpVectors(a1Start, tgt, pushRatio1);
    clampSurfaceY(a1End);
    if (!isStreetSpot && !isViewClearDense(a1End, tgt, isTightView)) {
      const maxStepsEnd = baseDist < 120 ? 5 : 16;
      for (let k = 0; k < maxStepsEnd && !isViewClearDense(a1End, tgt, isTightView); k++) a1End.y += 5;
    }

    const orbit = isStreetSpot ? null : planOrbit(tgt, a1End, isTightView);
    if (orbit && orbit.startY > a1End.y) {
      a1End.y = orbit.startY;
      if (a1Start.y < a1End.y - 6) a1Start.y = Math.max(a1Start.y, a1End.y - 4);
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
        off.set(heroOff.x * 0.85, Math.max(heroOff.y + (isCloseTemple ? 24 : 95), baseHoriz * 0.72), heroOff.z * 0.85);
      } else if (style === 1) {
        off.x *= 0.85;
        off.z *= 0.85;
        off.y = Math.max(off.y + (isCloseTemple ? 20 : 85), baseHoriz * 0.68);
      } else if (style === 2) {
        off.multiplyScalar(1.22);
        off.y = Math.max(off.y + (isCloseTemple ? 14 : 45), baseHoriz * 0.45);
      } else {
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
      return { tgt, a1Start, a1End, a2Start: at(eyeShot.from), a2End: at(eyeShot.to), a2Tgt: new THREE.Vector3(...eyeShot.look), a2Eye: true, isStreetSpot, orbit };
    }
    return { tgt, a1Start, a1End, a2Start, a2End, isStreetSpot, orbit };
  }

  // 궤도 계획: 거리 유지(과도한 안쪽 수축 방지) + 협곡 롤러코스터 방지 + 순환 큐빅 보간
  function planOrbit(tgt, from, isTight) {
    const dx = from.x - tgt.x;
    const dz = from.z - tgt.z;
    const rawR = Math.hypot(dx, dz);
    const r = Math.max(isTight ? 26 : 42, Math.min(1800, rawR));
    const a0 = Math.atan2(dx, dz);
    const baseY = from.y;
    const reqY = new Float32Array(ORBIT_STEPS);
    const p = new THREE.Vector3();
    for (let i = 0; i < ORBIT_STEPS; i++) {
      const a = a0 + (i / ORBIT_STEPS) * Math.PI * 2;
      p.set(tgt.x + Math.sin(a) * r, baseY, tgt.z + Math.cos(a) * r);
      const surf = cityController.getSurfaceHeightAt?.(p.x, p.z, 7) ?? -50;
      if (surf > -40) p.y = Math.max(p.y, surf + (isTight ? 6 : 14));
      for (let k = 0; k < 20 && !isViewClearDense(p, tgt, isTight); k++) p.y += 6;
      reqY[i] = p.y;
    }

    let maxReq = baseY;
    for (let i = 0; i < ORBIT_STEPS; i++) maxReq = Math.max(maxReq, reqY[i]);

    // Check unobstructed forward sector near a0 when surrounding skyline would force extreme rollercoaster climbs
    let clearCW = 0;
    while (clearCW < ORBIT_STEPS - 1 && reqY[clearCW + 1] <= baseY + 20) clearCW++;
    let clearCCW = 0;
    while (clearCCW < ORBIT_STEPS - 1 && reqY[(ORBIT_STEPS - 1 - clearCCW + ORBIT_STEPS) % ORBIT_STEPS] <= baseY + 20) clearCCW++;

    if (maxReq - baseY > 36 && Math.max(clearCW, clearCCW) >= 16) {
      const dir = clearCW >= clearCCW ? 1 : -1;
      const stepsArc = Math.min(48, Math.max(clearCW, clearCCW));
      const arcYs = new Float32Array(stepsArc + 1);
      for (let i = 0; i <= stepsArc; i++) {
        const idx = (i * dir + ORBIT_STEPS) % ORBIT_STEPS;
        arcYs[i] = reqY[idx];
      }
      for (let pass = 0; pass < 14; pass++) {
        const nx = new Float32Array(stepsArc + 1);
        nx[0] = arcYs[0];
        nx[stepsArc] = arcYs[stepsArc];
        for (let i = 1; i < stepsArc; i++) {
          nx[i] = Math.max(arcYs[i], arcYs[i - 1] * 0.25 + arcYs[i] * 0.5 + arcYs[i + 1] * 0.25);
        }
        arcYs.set(nx);
      }
      const spanRad = dir * (stepsArc / ORBIT_STEPS) * Math.PI * 2;
      const dur = Math.max(12.0, ORBIT_SEC * (Math.abs(spanRad) / (Math.PI * 2)));
      return { r, a0, ys: arcYs, spanRad, dur, closed: false, startY: arcYs[0] };
    }

    // Full 360 orbit with wide circular smoothing to eliminate up/down rollercoaster bobbing
    const cur = new Float32Array(ORBIT_STEPS);
    for (let i = 0; i < ORBIT_STEPS; i++) {
      let m = reqY[i];
      for (let j = -5; j <= 5; j++) {
        const w = 1.0 - (Math.abs(j) / 6) * 0.45;
        m = Math.max(m, reqY[(i + j + ORBIT_STEPS) % ORBIT_STEPS] - (1 - w) * 8);
      }
      cur[i] = m;
    }
    for (let pass = 0; pass < 24; pass++) {
      const nx = new Float32Array(ORBIT_STEPS);
      for (let i = 0; i < ORBIT_STEPS; i++) {
        const a = cur[(i - 1 + ORBIT_STEPS) % ORBIT_STEPS];
        const b = cur[(i + 1) % ORBIT_STEPS];
        nx[i] = Math.max(reqY[i], a * 0.25 + cur[i] * 0.5 + b * 0.25);
      }
      cur.set(nx);
    }
    return { r, a0, ys: cur, spanRad: Math.PI * 2, dur: ORBIT_SEC, closed: true, startY: cur[0] };
  }

  function sampleOrbit(orbit, tgt, t, out) {
    const u = Math.max(0, Math.min(1, t));
    const ys = orbit.ys;
    let y;
    if (orbit.closed) {
      const n = ys.length;
      const f = (((u % 1) + 1) % 1) * n;
      const i1 = Math.floor(f) % n;
      const i0 = (i1 - 1 + n) % n;
      const i2 = (i1 + 1) % n;
      const i3 = (i1 + 2) % n;
      y = catmullScalar(ys[i0], ys[i1], ys[i2], ys[i3], f - Math.floor(f));
    } else {
      const maxIdx = ys.length - 1;
      const f = u * maxIdx;
      const i1 = Math.min(maxIdx, Math.floor(f));
      const i0 = Math.max(0, i1 - 1);
      const i2 = Math.min(maxIdx, i1 + 1);
      const i3 = Math.min(maxIdx, i1 + 2);
      y = catmullScalar(ys[i0], ys[i1], ys[i2], ys[i3], f - Math.floor(f));
    }
    const a = orbit.a0 + u * orbit.spanRad;
    out.set(tgt.x + Math.sin(a) * orbit.r, y, tgt.z + Math.cos(a) * orbit.r);
    return out;
  }

  function buildForwardFlight(lm, fromPos, fromTgt, targetPlan) {
    const p0 = fromPos.clone();
    const p3 = targetPlan.a1Start.clone();
    const dist = p0.distanceTo(p3);
    const isStreetSpot = !!targetPlan.isStreetSpot;
    const isCloseTemple = lm.id === 'kr-gyeongju-bulguksa' || lm.id === 'kr-hapcheon-haeinsa';
    const clearPad = isStreetSpot ? 2.0 : isCloseTemple ? 9 : Math.min(26, 14 + dist * 0.008);

    const depDir = new THREE.Vector3().subVectors(p3, p0);
    depDir.y = 0;
    if (depDir.lengthSq() < 1e-4) depDir.set(0, 0, -1);
    depDir.normalize();

    const arrDir = new THREE.Vector3().subVectors(targetPlan.tgt, p3);
    arrDir.y = 0;
    if (arrDir.lengthSq() < 1e-4) arrDir.copy(depDir);
    arrDir.normalize();

    const align = depDir.dot(arrDir);
    const cruiseBoost = isCloseTemple ? Math.min(10, dist * 0.04) : Math.min(72, 12 + dist * 0.022);
    let p1, p2;
    if (dist < 150) {
      p1 = new THREE.Vector3().lerpVectors(p0, p3, 0.34);
      p1.y += cruiseBoost * 0.45;
      p2 = new THREE.Vector3().lerpVectors(p0, p3, 0.68);
      p2.y += cruiseBoost * 0.45;
    } else if (align >= 0.15) {
      const h1 = THREE.MathUtils.clamp(dist * 0.30, 36, 320);
      const h2 = THREE.MathUtils.clamp(dist * 0.28, 32, 280);
      p1 = new THREE.Vector3(p0.x + depDir.x * h1, THREE.MathUtils.lerp(p0.y, p3.y, 0.32) + cruiseBoost, p0.z + depDir.z * h1);
      p2 = new THREE.Vector3(p3.x - arrDir.x * h2, THREE.MathUtils.lerp(p0.y, p3.y, 0.68) + cruiseBoost * 0.85, p3.z - arrDir.z * h2);
    } else {
      // Skirt cleanly around destination perimeter so camera approaches front-facing axis instead of flying past/through target
      const sideXZ = new THREE.Vector3(-arrDir.z, 0, arrDir.x);
      const sideSign = (p0.x - targetPlan.tgt.x) * sideXZ.x + (p0.z - targetPlan.tgt.z) * sideXZ.z >= 0 ? 1 : -1;
      const heroHoriz = Math.max(40, Math.hypot(p3.x - targetPlan.tgt.x, p3.z - targetPlan.tgt.z));
      const skirtR = Math.max(heroHoriz * 1.15, Math.min(240, dist * 0.34));
      const shoulder = new THREE.Vector3(
        targetPlan.tgt.x + sideXZ.x * sideSign * skirtR,
        Math.max(p0.y, p3.y) + cruiseBoost,
        targetPlan.tgt.z + sideXZ.z * sideSign * skirtR
      );
      const h2 = Math.min(180, heroHoriz * 0.85, dist * 0.32);
      p1 = new THREE.Vector3().lerpVectors(p0, shoulder, 0.62);
      p1.y = Math.max(p1.y, Math.max(p0.y, p3.y) + cruiseBoost * 0.9);
      p2 = new THREE.Vector3(p3.x - arrDir.x * h2, Math.max(p3.y + cruiseBoost * 0.45, shoulder.y * 0.6 + p3.y * 0.4), p3.z - arrDir.z * h2);
    }

    const bez = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
    const STEPS = 120;
    const pts = [];
    const baseLift = new Float32Array(STEPS + 1);
    for (let i = 0; i <= STEPS; i++) {
      const u = i / STEPS;
      const pt = bez.getPoint(u);
      const edgeFade = THREE.MathUtils.smoothstep(Math.min(u, 1 - u), 0.0, 0.16);
      const rad = (isStreetSpot ? 0.9 : 2.0) + (isStreetSpot ? 3.5 : 14.0) * edgeFade;
      const surf = cityController.getSurfaceHeightAt?.(pt.x, pt.z, rad) ?? -50;
      const minEndPad = isStreetSpot ? 1.1 : 4.0;
      const margin = minEndPad + (clearPad - minEndPad) * edgeFade;
      const minY = surf > -40 ? surf + margin : -1e6;
      baseLift[i] = u === 0 || u === 1 ? 0 : Math.max(0, minY - pt.y);
      pts.push(pt);
    }

    const widened = new Float32Array(STEPS + 1);
    for (let i = 0; i <= STEPS; i++) {
      let ml = baseLift[i];
      for (let j = -10; j <= 10; j++) {
        const idx = THREE.MathUtils.clamp(i + j, 0, STEPS);
        const w = 0.5 + 0.5 * Math.cos((Math.abs(j) / 11) * Math.PI);
        ml = Math.max(ml, baseLift[idx] * w);
      }
      widened[i] = ml;
    }
    const smoothed = new Float32Array(STEPS + 1);
    smoothed.set(widened);
    for (let pass = 0; pass < 28; pass++) {
      const nxt = new Float32Array(STEPS + 1);
      nxt[0] = 0;
      nxt[STEPS] = 0;
      for (let i = 1; i < STEPS; i++) {
        nxt[i] = Math.max(baseLift[i], smoothed[i - 1] * 0.25 + smoothed[i] * 0.5 + smoothed[i + 1] * 0.25);
      }
      smoothed.set(nxt);
    }
    let maxLift = 0;
    for (let i = 0; i <= STEPS; i++) {
      pts[i].y += smoothed[i];
      maxLift = Math.max(maxLift, smoothed[i]);
    }

    const turnToTgt = new THREE.Vector3();
    computeFlightLookTarget(pts, 0, p0, fromTgt, targetPlan.tgt, dist, turnToTgt);
    const curAimXZ = tmpA.subVectors(fromTgt, p0);
    curAimXZ.y = 0;
    const initAimXZ = tmpB.subVectors(turnToTgt, p0);
    initAimXZ.y = 0;
    let yawDiff = Math.PI * 0.4;
    if (curAimXZ.lengthSq() > 1e-4 && initAimXZ.lengthSq() > 1e-4) {
      curAimXZ.normalize();
      initAimXZ.normalize();
      yawDiff = Math.acos(THREE.MathUtils.clamp(curAimXZ.dot(initAimXZ), -1, 1));
    }
    const turnDur = yawDiff < 0.14 ? 0.45 : THREE.MathUtils.clamp(0.55 + (yawDiff / Math.PI) * 1.25, 0.65, TURN_SEC);

    const dur = isCloseTemple
      ? THREE.MathUtils.clamp(Math.max(8.0, dist / 28), 8.0, 14.0)
      : THREE.MathUtils.clamp(Math.max(8.0, dist / 95), 8.0, 19.0);

    return {
      pts,
      maxLift,
      dist,
      turnDur,
      dur,
      turnFromPos: p0,
      turnFromTgt: fromTgt.clone(),
      turnToPos: p0.clone(),
      turnToTgt
    };
  }

  function sampleFlightPoint(pts, u, outVec) {
    const maxIdx = pts.length - 1;
    const f = THREE.MathUtils.clamp(u, 0, 1) * maxIdx;
    const i1 = Math.min(maxIdx, Math.floor(f));
    const i0 = Math.max(0, i1 - 1);
    const i2 = Math.min(maxIdx, i1 + 1);
    const i3 = Math.min(maxIdx, i1 + 2);
    const t = f - Math.floor(f);
    outVec.set(
      catmullScalar(pts[i0].x, pts[i1].x, pts[i2].x, pts[i3].x, t),
      catmullScalar(pts[i0].y, pts[i1].y, pts[i2].y, pts[i3].y, t),
      catmullScalar(pts[i0].z, pts[i1].z, pts[i2].z, pts[i3].z, t)
    );
    return outVec;
  }

  // Stabilized target-aware gaze curve: ignores vertical spline bumps (zero pitch wobble) & locks smoothly onto destination
  function computeFlightLookTarget(pts, u, camPos, fromTgt, finalTgt, dist, outVec) {
    sampleFlightPoint(pts, Math.max(0, u - 0.04), tmpA);
    sampleFlightPoint(pts, Math.min(1, u + 0.04), tmpB);
    tmpDir.set(tmpB.x - tmpA.x, 0, tmpB.z - tmpA.z);
    const toTgtX = finalTgt.x - camPos.x;
    const toTgtZ = finalTgt.z - camPos.z;
    const toTgtHoriz = Math.hypot(toTgtX, toTgtZ);
    if (tmpDir.lengthSq() < 1e-4) {
      tmpDir.set(toTgtX, 0, toTgtZ);
    }
    if (tmpDir.lengthSq() > 1e-4) tmpDir.normalize();
    else tmpDir.set(0, 0, -1);

    const tDirX = toTgtHoriz > 1e-3 ? toTgtX / toTgtHoriz : tmpDir.x;
    const tDirZ = toTgtHoriz > 1e-3 ? toTgtZ / toTgtHoriz : tmpDir.z;
    const lockU = dist < 500 ? 0.30 : dist > 1400 ? 0.65 : 0.45;
    const wLock = ease5(Math.min(1, u / lockU));
    const initBias = dist < 500 ? 0.62 : 0.30;
    const dirBlend = initBias + (1 - initBias) * wLock;
    let gx = THREE.MathUtils.lerp(tmpDir.x, tDirX, dirBlend);
    let gz = THREE.MathUtils.lerp(tmpDir.z, tDirZ, dirBlend);
    const gLen = Math.hypot(gx, gz);
    if (gLen > 1e-4) {
      gx /= gLen;
      gz /= gLen;
    } else {
      gx = tDirX;
      gz = tDirZ;
    }
    const baseDist = THREE.MathUtils.clamp(Math.max(toTgtHoriz, dist * 0.35), 40, 420);
    const lookDist = THREE.MathUtils.lerp(baseDist, Math.max(8, toTgtHoriz), wLock);
    const gazeY = THREE.MathUtils.lerp(fromTgt.y, finalTgt.y, THREE.MathUtils.smoothstep(u, 0.0, lockU));
    tmpC.set(camPos.x + gx * lookDist, gazeY, camPos.z + gz * lookDist);
    outVec.lerpVectors(tmpC, finalTgt, wLock);
    return outVec;
  }

  function startSpotStage(spotIdx, snapCamera = false) {
    subIdx = spotIdx;
    stageT = 0;
    const lm = playlist[lmIdx];
    const spot = subSpots[subIdx];
    if (!lm || !spot) return;

    cityController.prefetchSpot?.(spot);
    if (subIdx + 1 < subSpots.length) cityController.prefetchSpot?.(subSpots[subIdx + 1]);
    cityController.setActiveSpotId?.(spot.id);
    fadeEl.classList.remove('cut');

    if (snapCamera) {
      shotPlan = planSpotShots(lm, spot, subIdx, null);
      flightData = null;
      spotStage = 'angle1';
      camera.position.copy(shotPlan.a1Start);
      controls.target.copy(shotPlan.tgt);
      applyTourCameraFrame();
      cityController.syncCameraVisuals?.();
    } else {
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
      const dur = snapCamera ? 0 : ((flightData?.dur || LONG_ASCEND_SEC + LONG_DESCEND_SEC) + (flightData?.turnDur || TURN_SEC) + 1.5) / tourSpeedScale;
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
    const a = buildPlaylist(groupId).filter((lm) => isOpenPlace('cities', lm.id)); // 잠금이 켜지면 무료로 연 도시만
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
    uiToggle.update(pickerOpen ? 0 : rawDt);
    if (state.oceanMode || !state.cityMode || !state.earthGlobeMode) {
      stop(true);
      return;
    }

    const lm = playlist[lmIdx];
    if (phase === 'loading') {
      phaseT += dt;
      const baseReady = Boolean(cityController.isLoaded?.());
      if (baseReady && subSpots[0]) {
        cityController.prefetchSpot?.(subSpots[0]);
        if (subSpots[1]) cityController.prefetchSpot?.(subSpots[1]);
      }
      const spotReady = baseReady && (cityController.isSpotReady ? cityController.isSpotReady(subSpots[0]) : true);
      const ready = (spotReady && phaseT >= 0.08) || (baseReady && phaseT >= 3.2) || phaseT >= 4.2;
      if (ready) {
        captureCityControlsProfile();
        applyScriptedControlsLock();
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
      if (statusKey(tod.key) !== lastStatusKey) updateStatusUi();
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
    if (subSpots.length === 1 && !manualTimeOverride && !singleSpotFlipped && stageT >= 6.0 && (NIGHT_SCENIC_IDS.has(lm.id) || landmarkStartedNight)) {
      singleSpotFlipped = true;
      cityController.setNightBlend?.(landmarkStartedNight ? 0 : 1, 14.0); // 한 곳뿐이면 머무는 동안 천천히 낮→밤
    }
    {
      const tod = describeTimeOfDay(cityController.getNightBlend?.() ?? 0);
      if (statusKey(tod.key) !== lastStatusKey) updateStatusUi();
    }

    if (!shotPlan) {
      phase = 'fadingOut';
      phaseT = 0;
      fadeEl.classList.remove('cut');
      fadeEl.classList.add('on');
      return;
    }

    if (spotStage === 'turn' && flightData) {
      const durTurn = flightData.turnDur || TURN_SEC;
      const k = ease5(Math.min(1, stageT / durTurn));
      camera.position.lerpVectors(flightData.turnFromPos, flightData.turnToPos, k);
      controls.target.lerpVectors(flightData.turnFromTgt, flightData.turnToTgt, k);
      if (stageT >= durTurn) {
        spotStage = 'fly';
        stageT = 0;
      }
    } else if (spotStage === 'fly' && flightData) {
      const u = ease5(Math.min(1, stageT / flyDur));
      sampleFlightPoint(flightData.pts, u, camera.position);
      const arrivalSafeFade = 1.0 - THREE.MathUtils.smoothstep(u, 0.76, 0.98);
      const dynRad = shotPlan?.isStreetSpot ? 1.5 : 4.5;
      const dynSurf = cityController.getSurfaceHeightAt?.(camera.position.x, camera.position.z, dynRad) ?? -50;
      const minFloor = dynSurf > -40 ? dynSurf + (shotPlan?.isStreetSpot ? 1.1 : 3.0) : -1e6;
      const neededFloor = Math.max(0, (minFloor - camera.position.y) * arrivalSafeFade);
      flyLift = Math.max(flyLift * Math.max(0, 1 - rawDt * 2.2), neededFloor) * arrivalSafeFade;
      camera.position.y += flyLift;
      computeFlightLookTarget(flightData.pts, u, camera.position, flightData.turnFromTgt, shotPlan.tgt, flightData.dist, controls.target);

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
        camera.position.copy(shotPlan.a1Start);
        controls.target.copy(shotPlan.tgt);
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
      const k = ease5(Math.min(1, stageT / LONG_ASCEND_SEC));
      camera.position.copy(flightData.turnFromPos);
      camera.position.y += k * 75;
      controls.target.copy(flightData.turnFromTgt);
      controls.target.y += k * 14;
      if (stageT >= LONG_ASCEND_SEC - FADE_OUT_SEC) {
        fadeEl.classList.remove('cut');
        fadeEl.classList.add('on');
      }
      if (stageT >= LONG_ASCEND_SEC) {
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
      const k = ease5(Math.min(1, stageT / LONG_DESCEND_SEC));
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
      const k = ease5(Math.min(1, stageT / a1Sec));
      camera.position.lerpVectors(shotPlan.a1Start, shotPlan.a1End, k);
      controls.target.copy(shotPlan.tgt);
      if (stageT >= a1Sec && shotPlan.orbit) {
        spotStage = 'orbit';
        stageT = 0;
      } else if (stageT >= a1Sec) {
        spotStage = 'cutOut';
        stageT = 0;
        fadeEl.classList.remove('cut');
        fadeEl.classList.add('on');
      }
    } else if (spotStage === 'orbit') {
      const durOrbit = shotPlan.orbit.dur || ORBIT_SEC;
      const p = Math.min(1, stageT / durOrbit);
      const t = ease5(p);
      sampleOrbit(shotPlan.orbit, shotPlan.tgt, t, camera.position);
      controls.target.copy(shotPlan.tgt);
      if (stageT >= durOrbit) {
        if (shotPlan.a2Eye) {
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
        if (shotPlan.a2Eye) highlightTarget = 0;
        fadeEl.classList.remove('on');
        spotStage = 'angle2';
        stageT = 0;
      }
    } else if (spotStage === 'angle2') {
      if (stageT >= 0.35 && fadeEl.classList.contains('cut')) fadeEl.classList.remove('cut');
      const k = ease5(Math.min(1, stageT / ANGLE2_SEC));
      camera.position.lerpVectors(shotPlan.a2Start, shotPlan.a2End, k);
      controls.target.copy(shotPlan.a2Tgt || shotPlan.tgt);
      if (stageT >= ANGLE2_SEC) {
        advanceToNextSpotOrCity();
      }
    }

    applyTourCameraFrame();
    cityController.syncCameraVisuals?.();
    highlightAlpha += (highlightTarget - highlightAlpha) * Math.min(1, rawDt * (highlightTarget > highlightAlpha ? 4.5 : 5.5));
    cityController.updateTourHighlight?.(shotPlan?.tgt || null, highlightAlpha, rawDt);
  }

  function start(initialGroup = 'all', startId = null) {
    const validGroup = LANDMARK_TOUR_COLLECTIONS.some((c) => c.id === initialGroup) ? initialGroup : 'all';
    group = validGroup;
    playlist = shuffledPlaylist(group);
    if (!playlist.length) playlist = shuffledPlaylist((group = 'all')); // 이 묶음에 열린 도시가 없으면 전체로
    if (!playlist.length) return;

    if (!active) {
      cityController.setFirstPersonMode?.('off', { restoreView: false });
      prepare?.();
      savedDamping = controls.enableDamping;
      captureCityControlsProfile();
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
    setCityPickerOpen(false);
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
    releaseScriptedControls(savedDamping);
    cityControlsProfile = null;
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
    params.set('tour', 'cities');
    if (group !== 'all') params.set('group', group);
    const lm = playlist[lmIdx];
    if (lm) params.set('id', lm.id);
    const curWx = cityController.getWeatherOverride?.();
    if (curWx && curWx !== 'auto') params.set('wx', curWx);
    if (locale !== 'ko') params.set('lang', locale);
    if (new URLSearchParams(location.search).get('lite') === '1') params.set('lite', '1');
    return routeUrl('city', params.toString());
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
    if (pickerBtn) pickerBtn.title = str.ui.cityListTitle || '이동할 3D 도시 고르기';
    if (pickerSearchEl) pickerSearchEl.placeholder = str.ui.cityListSearch || '🔍 도시·국가 검색...';
    if (pauseBtn) pauseBtn.title = str.ui.pauseTitle;
    if (nextBtn) nextBtn.title = str.ui.nextCityTitle;
    if (speedBtn) speedBtn.title = str.ui.speedTitle;
    if (timeBtn) timeBtn.title = str.ui.timeTitle;
    if (langBtn) langBtn.title = str.ui.langTitle || 'Language';
    if (exitBtn) {
      exitBtn.textContent = str.ui.exitLabel;
      exitBtn.title = str.ui.exitTitle;
    }
    if (pickerOpen) renderCityPickerTabs();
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
    if (!shuffledPlaylist(col.id).length) continue; // 열린 도시가 하나도 없는 묶음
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
    if (paused) releaseScriptedControls(savedDamping);
    else applyScriptedControlsLock();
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
  window.addEventListener('solar:city-weather', () => {
    if (active) updateStatusUi();
  });
  pickerBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    e.currentTarget.blur();
    setCityPickerOpen(!pickerOpen);
  });
  statusEl?.addEventListener('click', (e) => {
    e.stopPropagation();
    setCityPickerOpen(!pickerOpen);
  });
  statusEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      setCityPickerOpen(!pickerOpen);
    }
  });
  pickerCloseBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setCityPickerOpen(false);
  });
  pickerSearchEl?.addEventListener('input', () => {
    pickerQuery = pickerSearchEl.value;
    renderCityPickerList();
  });
  root.addEventListener('pointerdown', (e) => {
    if (pickerOpen && !e.target?.closest?.('.lt-city-picker, .lt-picker-toggle, .landmark-tour-status')) {
      setCityPickerOpen(false);
    }
  });

  exitBtn.addEventListener('click', () => stop(false));
  const uiToggle = createTourUiToggle(root, 'landmark-ui-hidden');

  window.addEventListener('mousemove', wakeCursor, { passive: true });
  window.addEventListener('touchstart', wakeCursor, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (!active) return;
    if (document.querySelector('.tv-menu')) return;
    wakeCursor();
    if (e.target?.closest?.('input, textarea, select')) {
      if (e.key === 'Escape' && pickerOpen) setCityPickerOpen(false);
      return;
    }
    if (e.key === 'Escape') {
      if (pickerOpen) {
        setCityPickerOpen(false);
        return;
      }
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
      if (paused) releaseScriptedControls(savedDamping);
      else applyScriptedControlsLock();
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
    isPaused: () => paused,
    getGroup: () => group,
    getCurrentLandmark: () => playlist[lmIdx] || null,
    next: () => jumpToLandmark(lmIdx + 1),
    prev: () => jumpToLandmark(lmIdx - 1),
    toggle: (grp = 'all') => (active ? stop(false) : start(grp))
  };
}
