// 명소 순회 모드 (TV·전시 화면·자동 감상용 3D 한국/세계 명소 투어)
// - 테마별(전체·전통 유산·대한민국 도시·세계 9대 명소) 순회 지원 & 주소창(?tour=landmark&group=...&id=...) 상태 유지
// - 각 명소 진입 시 GLB 로드 완료까지 부드러운 암전 전환 후, 주요 포인트들을 드론 궤도 비행하며 야경/설명 자막 연출
import * as THREE from 'three';
import { createTourUiToggle, fitOneLine } from './tour-ui.js?v=230';

export const LANDMARK_TOUR_COLLECTIONS = [
  { id: 'all', label: '🌐 전체', fullLabel: '세계·한국 전체 명소' },
  { id: 'trad', label: '🏯 전통', fullLabel: '전통 한국 유산' },
  { id: 'kr', label: '🇰🇷 한국', fullLabel: '대한민국 3D 도시' },
  { id: 'world', label: '🌍 세계', fullLabel: '세계 9대 명소' }
];

// 전체 순회에서 전통 유산·서울·세계 랜드마크가 고르게 번갈아 나오도록 앞쪽 대표 코스를 큐레이션
const ALL_PRIORITY_IDS = [
  'kr-gyeongju-bulguksa',
  'paris-eiffel',
  'kr-andong-hahoe',
  'rome-colosseum',
  'kr-hapcheon-haeinsa',
  'ny-liberty',
  'kr-buyeo-gungnamji',
  'tokyo-tower',
  'seoul-tower',
  'london-bigben',
  'kr-gyeongju-historic',
  'agra-tajmahal',
  'kr-suwon-hwaseong',
  'sydney-opera',
  'kr-jeonju-hanok',
  'giza-pyramid',
  'kr-busan-haeundae',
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

// 낮 → 황혼/블루아워 → 야경(및 밤 → 여명 → 낮) 조명 연출이 잘 어울리는 명소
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
  'tokyo-tower',
  'sydney-opera',
  'ny-liberty',
  'rome-colosseum',
  'agra-tajmahal'
]);

const SEOUL_SPOTS_DEFAULT = [
  'summit',
  'myeongdong',
  'cityhall',
  'sejong',
  'gyeongbokgung',
  'ddp',
  'seongsu',
  'lotte-tower',
  'gangnam',
  'banpo-sevit',
  'yeouido-63'
];
const SEOUL_SPOTS_TRAD = [
  'summit',
  'chungmuro',
  'sungnyemun',
  'cityhall',
  'sejong',
  'gyeongbokgung',
  'changdeok',
  'dongdaemun'
];

const MIN_FLY_SEC = 12.0;
const MAX_FLY_SEC = 26.0;
const SETTLE_HOLD_SEC = 10.0;
const SINGLE_SPOT_SEC = 16.0;
const FADE_OUT_SEC = 1.4;
const CUT_ASCEND_SEC = 3.6;
const CUT_DESCEND_SEC = 7.2;

const cleanDesc = (s = '') =>
  s
    .replace(/\s*\([^)]*(화면|자유|드래그|클릭)[^)]*\)|\s*"[^"]*"을 눌러보세요!?/g, '')
    .replace(/^[^\w가-힣]+/, '')
    .replace(/^[^—]{1,40}—\s*/, '') // 제목에 이미 있는 이름(“경주 불국사 —”)은 빼기
    .trim();

// 5차 smootherstep: 출발·도착 가속도 0으로 갑자기 튀지 않게
const ease = (x) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * c * (c * (c * 6 - 15) + 10);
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
  const root = document.createElement('div');
  root.id = 'landmark-tour';
  root.className = 'landmark-tour';
  root.innerHTML = `
    <div class="landmark-tour-fade" aria-hidden="true"></div>
    <div class="landmark-tour-status" aria-live="polite">
      <strong class="lt-badge"></strong>
      <span class="lt-sub"></span>
    </div>
    <div class="landmark-tour-controls" role="toolbar" aria-label="명소 순회 조작">
      <div class="lt-groups"></div>
      <div class="lt-actions">
        <button type="button" class="lt-btn lt-prev" title="이전 명소 (◀)">◀</button>
        <button type="button" class="lt-btn lt-pause" title="일시정지 / 재생 (Space)">⏸</button>
        <button type="button" class="lt-btn lt-next" title="다음 명소 (▶)">▶</button>
        <button type="button" class="lt-btn lt-time" title="낮 / 밤 야경 전환">🌙</button>
        <button type="button" class="lt-btn lt-exit" title="순회 끝내기 (Esc)">✕ 순회 끝내기</button>
      </div>
    </div>
    <div class="landmark-tour-title"><strong></strong><span></span></div>
    <div class="landmark-tour-card"><p></p><span class="lt-spot-pill"></span></div>
  `;
  document.body.appendChild(root);

  const fadeEl = root.querySelector('.landmark-tour-fade');
  const statusBadgeEl = root.querySelector('.lt-badge');
  const statusSubEl = root.querySelector('.lt-sub');
  const groupsEl = root.querySelector('.lt-groups');
  const pauseBtn = root.querySelector('.lt-pause');
  const timeBtn = root.querySelector('.lt-time');
  const titleEl = root.querySelector('.landmark-tour-title');
  const cardEl = root.querySelector('.landmark-tour-card');

  let active = false;
  let paused = false;
  let group = 'all';
  let playlist = [];
  let lmIdx = 0;
  let phase = 'idle'; // 'loading' | 'touring' | 'fadingOut'
  let phaseT = 0;
  let subSpots = [];
  let subIdx = 0;
  let subT = 0;
  let titleTimer = null;
  let cursorTimer = null;
  let wakeLock = null;
  let savedDamping = true;
  let savedAutoSpin = false;
  let landmarkStartedNight = false;
  let manualTimeOverride = false;
  let singleSpotFlipped = false;
  let lastStatusKey = '';
  let curFlyDur = MIN_FLY_SEC;
  let curHoldDur = MIN_FLY_SEC + SETTLE_HOLD_SEC;
  let curFlyArc = 0;
  let hopMode = 'glide'; // 'glide' | 'cut' | 'spline'
  let curClearanceProfile = null;
  let cutSwapped = false;
  let cutApproachProfile = null;
  let seoulSpline = null;
  let splineSafeLift = 0;

  const fromPos = new THREE.Vector3();
  const fromTarget = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const cutStartPos = new THREE.Vector3();
  const cutStartTarget = new THREE.Vector3();
  const baseOffset = new THREE.Vector3();
  const curTarget = new THREE.Vector3();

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
      return seoul ? [rest[0], seoul, ...rest.slice(1)].filter(Boolean) : kr;
    }
    if (validGroup === 'world') {
      return TOURIST_LANDMARKS.filter((lm) => lm.countryId !== 'kr');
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

  function pickSpotsForLandmark(lm) {
    const allSpots = cityController.getSpotListForId?.(lm.id) || [];
    if (lm.id === 'seoul-tower') {
      const wantIds = group === 'trad' ? SEOUL_SPOTS_TRAD : SEOUL_SPOTS_DEFAULT;
      const picked = wantIds.map((sid) => allSpots.find((s) => s.id === sid)).filter(Boolean);
      if (picked.length > 0) return picked;
    }
    if (allSpots.length > 0) return allSpots.slice(0, 4);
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
    if (blend < 0.20) return { key: 'day', text: '☀️ 낮', pillMark: '', btnIcon: '🌙' };
    if (blend < 0.52) return { key: dirToNight ? 'dusk' : 'dawn', text: dirToNight ? '🌇 해질녘' : '🌅 여명', pillMark: dirToNight ? ' · 🌇 해질녘' : ' · 🌅 여명', btnIcon: dirToNight ? '🌙' : '☀️' };
    if (blend < 0.84) return { key: dirToNight ? 'blue' : 'morning', text: dirToNight ? '🌆 블루아워' : '🌅 아침 햇살', pillMark: dirToNight ? ' · 🌆 블루아워' : ' · 🌅 아침', btnIcon: dirToNight ? '🌙' : '☀️' };
    return { key: 'night', text: '🌙 야경', pillMark: ' · 🌙 야경', btnIcon: '☀️' };
  }

  function updateStatusUi() {
    const colDef = LANDMARK_TOUR_COLLECTIONS.find((c) => c.id === group) || LANDMARK_TOUR_COLLECTIONS[0];
    const lm = playlist[lmIdx];
    const blend = cityController.getNightBlend?.() ?? (cityController.getTimeOfDay?.() === 'night' ? 1 : 0);
    const tod = describeTimeOfDay(blend);
    lastStatusKey = `${colDef.id}:${lmIdx}:${paused ? 1 : 0}:${tod.key}:${subIdx}`;
    statusBadgeEl.textContent = `${colDef.label} · ${lmIdx + 1}/${playlist.length}${paused ? ' · ⏸ 일시정지' : ''}`;
    statusSubEl.textContent = lm ? tod.text : '';
    if (pauseBtn) pauseBtn.textContent = paused ? '▶' : '⏸';
    if (timeBtn) timeBtn.textContent = tod.btnIcon;
    const spot = subSpots[subIdx];
    const pillEl = cardEl.querySelector('.lt-spot-pill');
    if (pillEl && spot) {
      pillEl.textContent = spot.label ? `📍 ${spot.label}${tod.pillMark}` : '';
    }
    groupsEl.querySelectorAll('.lt-group-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.group === group);
    });
  }

  function getSeoulDisplayMeta(lm) {
    if (lm.id !== 'seoul-tower') {
      return {
        title: `${lm.emoji} ${lm.name}`,
        subtitle: `${lm.city} · ${lm.country}`,
        desc: cleanDesc(lm.desc)
      };
    }
    if (group === 'trad') {
      return {
        title: '🏯 서울 고궁·한양도성 일주',
        subtitle: '대한민국 · 서울 도심 고궁·성곽 항공 순회',
        desc: '남산에서 남산골 한옥마을·숭례문·서울광장·세종대왕·경복궁·창덕궁·동대문까지 서울의 전통 명소를 끊김 없이 짚어주며 비행합니다.'
      };
    }
    return {
      title: '🏙️ 서울 3D 일주',
      subtitle: '대한민국 · 남산·도심·강남·한강·여의도 명소 순회',
      desc: '남산에서 명동·서울광장·광화문·경복궁·동대문·성수·잠실 롯데월드타워·강남·반포 세빛섬·여의도까지 서울 전역을 부드럽게 순회합니다.'
    };
  }

  function showTitleCard(lm) {
    clearTimeout(titleTimer);
    titleEl.classList.remove('show');
    cardEl.classList.remove('show');
    titleTimer = setTimeout(() => {
      if (!active) return;
      const meta = getSeoulDisplayMeta(lm);
      titleEl.querySelector('strong').textContent = meta.title;
      fitOneLine(titleEl.querySelector('strong'));
      titleEl.querySelector('span').textContent = meta.subtitle;
      titleEl.classList.add('show');
      cardEl.querySelector('p').textContent = meta.desc;
      updateStatusUi();
      cardEl.classList.add('show');
    }, 350);
  }

  function seoulWaypointAltitude(id, rawOy) {
    if (id === 'lotte-tower') return Math.max(rawOy, 440);
    if (id === 'summit') return Math.max(rawOy, 330);
    if (id === 'gangnam' || id === 'yeouido-63') return Math.max(rawOy, 235);
    if (id === 'seongsu' || id === 'banpo-sevit' || id === 'ddp') return Math.max(rawOy, 175);
    return Math.max(rawOy, 138);
  }

  function buildSeoulSpline(spots) {
    if (!spots || spots.length < 2) return null;
    const rawCams = [];
    const rawTgts = [];
    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i];
      const tgt = new THREE.Vector3(sp.tx, sp.ty, sp.tz);
      let dx = sp.ox - sp.tx;
      let dz = sp.oz - sp.tz;
      let horiz = Math.hypot(dx, dz);
      const minY = seoulWaypointAltitude(sp.id, sp.oy);
      if (minY > sp.oy + 24 && horiz > 1 && horiz < 175) {
        const scaleH = 195 / horiz;
        dx *= scaleH;
        dz *= scaleH;
      } else if (horiz <= 1) {
        dx = 160;
        dz = 160;
      }
      const cx = sp.tx + dx;
      const cz = sp.tz + dz;
      const surfY = cityController.getSurfaceHeightAt?.(cx, cz, 10) ?? -50;
      const cy = Math.max(minY, surfY + 32);
      rawCams.push(new THREE.Vector3(cx, cy, cz));
      rawTgts.push(tgt);
    }

    // Insert high bridging midpoints over long Han River / cross-town spans so the curve clears skylines calmly
    const camCtrl = [];
    const tgtCtrl = [];
    const spotCtrlIndices = [];
    for (let i = 0; i < rawCams.length; i++) {
      spotCtrlIndices.push(camCtrl.length);
      camCtrl.push(rawCams[i].clone());
      tgtCtrl.push(rawTgts[i].clone());
      if (i + 1 < rawCams.length) {
        const d = rawCams[i].distanceTo(rawCams[i + 1]);
        if (d > 1900) {
          const midCam = new THREE.Vector3().lerpVectors(rawCams[i], rawCams[i + 1], 0.5);
          midCam.y = Math.max(midCam.y, Math.max(rawCams[i].y, rawCams[i + 1].y) + Math.min(110, d * 0.018));
          const midTgt = new THREE.Vector3().lerpVectors(rawTgts[i], rawTgts[i + 1], 0.5);
          camCtrl.push(midCam);
          tgtCtrl.push(midTgt);
        }
      }
    }

    const posCurve = new THREE.CatmullRomCurve3(camCtrl, false, 'centripetal', 0.45);
    const tgtCurve = new THREE.CatmullRomCurve3(tgtCtrl, false, 'centripetal', 0.45);
    const ctrlSpan = Math.max(1, camCtrl.length - 1);
    const spotUs = spotCtrlIndices.map((idx) => idx / ctrlSpan);

    const SAMPLES = 420;
    const pts = [];
    const tgts = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const u = i / SAMPLES;
      const p = posCurve.getPoint(u);
      const t = tgtCurve.getPoint(u);
      const surf = cityController.getSurfaceHeightAt?.(p.x, p.z, 12) ?? -50;
      if (surf > -40 && p.y < surf + 28) p.y = surf + 28;
      pts.push(p);
      tgts.push(t);
    }

    // Smooth upward clearance bumps so climbs precede skyscrapers gracefully
    const baseYs = pts.map((p) => p.y);
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 1; i < SAMPLES; i++) {
        pts[i].y = Math.max(baseYs[i], pts[i - 1].y * 0.25 + pts[i].y * 0.5 + pts[i + 1].y * 0.25);
      }
    }

    const cumTimes = new Float32Array(SAMPLES + 1);
    const closestSpot = new Uint16Array(SAMPLES + 1);
    let accTime = 0;
    for (let i = 0; i <= SAMPLES; i++) {
      const u = i / SAMPLES;
      let nearestIdx = 0;
      let minSpotDist = Infinity;
      for (let s = 0; s < spotUs.length; s++) {
        // Highlight each landmark just as it opens into view before passing overhead
        const du = Math.abs(u - Math.max(0, spotUs[s] - 0.012));
        if (du < minSpotDist) {
          minSpotDist = du;
          nearestIdx = s;
        }
      }
      closestSpot[i] = nearestIdx;
      if (i > 0) {
        const ds = pts[i].distanceTo(pts[i - 1]);
        const avgY = 0.5 * (pts[i].y + pts[i - 1].y);
        // Perspective-matched helicopter speed (~72m/s over downtown rooftops, ~175m/s high over river)
        let speed = THREE.MathUtils.clamp(0.56 * avgY, 72, 185);
        // Gentle slow-down as we pass each landmark so its callout pill feels savory
        let dwellDip = 1.0;
        for (let s = 0; s < spotUs.length; s++) {
          const du = u - spotUs[s];
          dwellDip = Math.min(dwellDip, 1.0 - 0.36 * Math.exp(-(du * du) / 0.00055));
        }
        accTime += ds / (speed * dwellDip);
        cumTimes[i] = accTime;
      }
    }

    return {
      pts,
      tgts,
      cumTimes,
      closestSpot,
      totalSec: Math.max(30, accTime),
      elapsed: 0
    };
  }

  function sampleSeoulSpline(spl, timeSec, outPos, outTgt) {
    const t = THREE.MathUtils.clamp(timeSec, 0, spl.totalSec);
    // Smooth acceleration out of Namsan (first 5.5s) and gentle braking into Yeouido (last 5.5s)
    const warp = t / spl.totalSec;
    const ramp = spl.totalSec > 20 ? 5.5 / spl.totalSec : 0.15;
    let adjustedRatio = warp;
    if (warp < ramp) {
      const r = warp / ramp;
      adjustedRatio = ramp * (r * r * (3 - 2 * r));
    } else if (warp > 1 - ramp) {
      const r = (1 - warp) / ramp;
      adjustedRatio = 1 - ramp * (r * r * (3 - 2 * r));
    }
    const targetT = adjustedRatio * spl.totalSec;
    const arr = spl.cumTimes;
    let lo = 0;
    let hi = arr.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= targetT) lo = mid;
      else hi = mid;
    }
    const span = Math.max(0.0001, arr[hi] - arr[lo]);
    const frac = THREE.MathUtils.clamp((targetT - arr[lo]) / span, 0, 1);
    outPos.lerpVectors(spl.pts[lo], spl.pts[hi], frac);
    outTgt.lerpVectors(spl.tgts[lo], spl.tgts[hi], frac);
    return spl.closestSpot[frac >= 0.5 ? hi : lo];
  }

  function targetBlendForSpot(spotIdx, totalSpots, startedNight) {
    if (totalSpots <= 1 || spotIdx === 0) return startedNight ? 1 : 0;
    const progress = spotIdx / (totalSpots - 1);
    return startedNight ? 1 - progress : progress;
  }

  function enterSpot(spotIdx, snapCamera = false) {
    subIdx = spotIdx;
    subT = 0;
    const lm = playlist[lmIdx];
    const spot = subSpots[subIdx];
    if (!lm || !spot) return;

    curClearanceProfile = null;
    cutApproachProfile = null;
    cutSwapped = false;

    if (lm.id === 'seoul-tower' && snapCamera) {
      seoulSpline = buildSeoulSpline(subSpots);
      splineSafeLift = 0;
      if (seoulSpline) {
        hopMode = 'spline';
        sampleSeoulSpline(seoulSpline, 0, desiredPos, desiredTarget);
        camera.position.copy(desiredPos);
        controls.target.copy(desiredTarget);
        controls.update();
        cityController.syncCameraVisuals?.();
        cityController.setActiveSpotId?.(subSpots[0].id);
        updateStatusUi();
        return;
      }
    }

    seoulSpline = null;
    if (snapCamera) {
      hopMode = 'glide';
      curFlyDur = 0;
      curHoldDur = subSpots.length <= 1 ? SINGLE_SPOT_SEC : 14.5;
      curFlyArc = 0;
      cityController.teleportToSpot(spot);
      fromPos.copy(camera.position);
      fromTarget.copy(controls.target);
    } else {
      fromPos.copy(camera.position);
      fromTarget.copy(controls.target);
      const distTgt = fromTarget.distanceTo(desiredTarget.set(spot.tx, spot.ty, spot.tz));
      const distCam = fromPos.distanceTo(desiredPos.set(spot.ox, spot.oy, spot.oz));
      const travelDist = Math.max(distTgt, distCam);
      cityController.setActiveSpotId?.(spot.id);

      if (travelDist > 2100) {
        // Multi-km non-Seoul jumps (e.g. Haeundae -> Gwangan, Gungnamji -> Nakhwaam): soft ascend + dissolve + calm descend
        hopMode = 'cut';
        curFlyDur = CUT_ASCEND_SEC + CUT_DESCEND_SEC;
        curHoldDur = curFlyDur + SETTLE_HOLD_SEC;
        curFlyArc = 0;
      } else {
        hopMode = 'glide';
        const clearPad = Math.max(14, Math.min(28, 12 + travelDist * 0.02));
        curClearanceProfile = cityController.sampleFlightClearance?.(fromPos, desiredPos, 40, clearPad) || null;
        if (travelDist <= 450) {
          curFlyDur = THREE.MathUtils.clamp(Math.max(MIN_FLY_SEC, travelDist / 26.0), MIN_FLY_SEC, 17.5);
        } else {
          curFlyDur = THREE.MathUtils.clamp(10.5 + travelDist / 120.0, 14.0, MAX_FLY_SEC);
        }
        curHoldDur = curFlyDur + SETTLE_HOLD_SEC;
        curFlyArc = travelDist > 90 ? Math.min(220, (travelDist - 90) * 0.14) : 0;
      }
    }

    // Gradual sky & illumination progression timed cleanly with the camera glide between spots
    if (!manualTimeOverride && (NIGHT_SCENIC_IDS.has(lm.id) || landmarkStartedNight) && subSpots.length >= 2) {
      const targetBlend = targetBlendForSpot(subIdx, subSpots.length, landmarkStartedNight);
      cityController.setNightBlend?.(targetBlend, snapCamera ? 0 : Math.max(7.5, curFlyDur * 0.80));
    }
    updateStatusUi();
  }

  function loadCurrentLandmark() {
    const lm = playlist[lmIdx];
    if (!lm) return;
    phase = 'loading';
    phaseT = 0;
    subIdx = 0;
    subT = 0;
    manualTimeOverride = false;
    seoulSpline = null;
    splineSafeLift = 0;
    curClearanceProfile = null;
    cutApproachProfile = null;
    cutSwapped = false;
    singleSpotFlipped = false;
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
    updateStatusUi();
    syncUrlNow?.();
  }

  function jumpToLandmark(nextIdx) {
    if (!active || !playlist.length) return;
    if (nextIdx >= playlist.length && playlist.length > 2) {
      // 한 바퀴 다 돌면 다시 섞기 (방금 본 곳이 바로 또 나오지 않게)
      const last = playlist[lmIdx];
      playlist = shuffledPlaylist(group);
      if (playlist[0] === last) playlist.push(playlist.shift());
      nextIdx = 0;
    }
    lmIdx = ((nextIdx % playlist.length) + playlist.length) % playlist.length;
    loadCurrentLandmark();
  }

  // 명소 순서는 매번 무작위
  function shuffledPlaylist(groupId) {
    const a = buildPlaylist(groupId).slice();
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

  function computeOrbitForSpot(spot, orbitElapsed) {
    const t = Math.max(0, orbitElapsed);
    const warm = Math.min(1, t / 3.5);
    const spinT = t * 0.5 * warm + Math.max(0, t - 3.5) * 0.5;
    curTarget.set(spot.tx, spot.ty, spot.tz);
    baseOffset.set(spot.ox - spot.tx, spot.oy - spot.ty, spot.oz - spot.tz);
    const sweep = Math.min(0.26, spinT * 0.015);
    baseOffset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, sweep);
    const zoomFactor = 1.0 - Math.min(0.06, spinT * 0.004);
    baseOffset.multiplyScalar(zoomFactor);
    desiredTarget.copy(curTarget);
    desiredPos.copy(curTarget).add(baseOffset);
  }

  function update(dt) {
    if (!active || !playlist.length) return;
    const sDt = Math.min(dt, 0.06);
    uiToggle.update(sDt);
    if (state.oceanMode || !state.cityMode || !state.earthGlobeMode) {
      stop(true);
      return;
    }

    const lm = playlist[lmIdx];
    if (phase === 'loading') {
      phaseT += dt;
      const minWait = lm?.id === 'seoul-tower' ? 1.35 : 0.6;
      const ready = (cityController.isLoaded?.() && phaseT >= minWait) || phaseT >= 4.2;
      if (ready) {
        phase = 'touring';
        phaseT = 0;
        enterSpot(0, true);
        fadeEl.classList.remove('on');
        showTitleCard(lm);
      }
      return;
    }

    if (paused) {
      cityController.syncCameraVisuals?.();
      const tod = describeTimeOfDay(cityController.getNightBlend?.() ?? 0);
      const nextKey = `${group}:${lmIdx}:1:${tod.key}:${subIdx}`;
      if (nextKey !== lastStatusKey) updateStatusUi();
      return;
    }

    if (phase === 'fadingOut') {
      phaseT += sDt;
      if (phaseT >= FADE_OUT_SEC) {
        jumpToLandmark(lmIdx + 1);
      }
      return;
    }

    // phase === 'touring'
    subT += sDt;
    if (hopMode === 'spline' && seoulSpline) {
      seoulSpline.elapsed += sDt;
      const p = Math.min(1, seoulSpline.elapsed / seoulSpline.totalSec);
      if (!manualTimeOverride && (NIGHT_SCENIC_IDS.has(lm.id) || landmarkStartedNight)) {
        const targetBlend = landmarkStartedNight ? 1 - p : p;
        cityController.setNightBlend?.(targetBlend, 0);
      }
      const nearSpotIdx = sampleSeoulSpline(seoulSpline, seoulSpline.elapsed, desiredPos, desiredTarget);
      if (nearSpotIdx !== subIdx && subSpots[nearSpotIdx]) {
        subIdx = nearSpotIdx;
        cityController.setActiveSpotId?.(subSpots[subIdx].id);
        updateStatusUi();
      }
      // Real-time clearance safety over dynamically streamed Seoul skyscrapers
      const dynSurf = cityController.getSurfaceHeightAt?.(desiredPos.x, desiredPos.z, 12) ?? -50;
      const reqLift = dynSurf > -40 ? Math.max(0, dynSurf + 26 - desiredPos.y) : 0;
      const rate = reqLift > splineSafeLift ? 5.0 : 1.2;
      splineSafeLift += (reqLift - splineSafeLift) * (1 - Math.exp(-sDt * rate));
      camera.position.set(desiredPos.x, desiredPos.y + splineSafeLift, desiredPos.z);
      controls.target.copy(desiredTarget);
      controls.update();
      cityController.syncCameraVisuals?.();

      const tod = describeTimeOfDay(cityController.getNightBlend?.() ?? 0);
      const nextKey = `${group}:${lmIdx}:0:${tod.key}:${subIdx}`;
      if (nextKey !== lastStatusKey) updateStatusUi();

      if (seoulSpline.elapsed >= seoulSpline.totalSec) {
        phase = 'fadingOut';
        phaseT = 0;
        fadeEl.classList.add('on');
      }
      return;
    }

    if (subSpots.length === 1 && !manualTimeOverride && !singleSpotFlipped && subT >= 2.6 && (NIGHT_SCENIC_IDS.has(lm.id) || landmarkStartedNight)) {
      singleSpotFlipped = true;
      cityController.setNightBlend?.(landmarkStartedNight ? 0 : 1, 7.0);
    }
    {
      const tod = describeTimeOfDay(cityController.getNightBlend?.() ?? 0);
      const nextKey = `${group}:${lmIdx}:0:${tod.key}:${subIdx}`;
      if (nextKey !== lastStatusKey) updateStatusUi();
    }
    const spot = subSpots[subIdx];
    if (!spot) {
      phase = 'fadingOut';
      phaseT = 0;
      fadeEl.classList.add('on');
      return;
    }

    if (hopMode === 'cut') {
      if (subT < CUT_ASCEND_SEC) {
        const upK = ease(subT / CUT_ASCEND_SEC);
        camera.position.copy(fromPos);
        camera.position.y += upK * 75;
        controls.target.copy(fromTarget);
        if (subT >= CUT_ASCEND_SEC - FADE_OUT_SEC) fadeEl.classList.add('on');
      } else {
        if (!cutSwapped) {
          cutSwapped = true;
          computeOrbitForSpot(spot, 0);
          cutStartTarget.copy(desiredTarget);
          baseOffset.subVectors(desiredPos, desiredTarget);
          baseOffset.multiplyScalar(1.22);
          cutStartPos.copy(desiredTarget).add(baseOffset);
          cutStartPos.y += 58;
          const surfLand = cityController.getSurfaceHeightAt?.(cutStartPos.x, cutStartPos.z, 10) ?? -50;
          if (surfLand > -40) cutStartPos.y = Math.max(cutStartPos.y, surfLand + 26);
          cutApproachProfile = cityController.sampleFlightClearance?.(cutStartPos, desiredPos, 24, 18) || null;
          camera.position.copy(cutStartPos);
          controls.target.copy(cutStartTarget);
          controls.update();
          cityController.syncCameraVisuals?.();
          fadeEl.classList.remove('on');
        }
        const descElapsed = subT - CUT_ASCEND_SEC;
        const k = ease(Math.min(1, descElapsed / CUT_DESCEND_SEC));
        const orbitElapsed = Math.max(0, descElapsed - CUT_DESCEND_SEC * 0.72);
        computeOrbitForSpot(spot, orbitElapsed);
        camera.position.lerpVectors(cutStartPos, desiredPos, k);
        const minSafe = cityController.sampleClearanceY?.(cutApproachProfile, k) ?? -Infinity;
        if (minSafe > camera.position.y) camera.position.y = minSafe;
        controls.target.lerpVectors(cutStartTarget, desiredTarget, k);
      }
    } else if (curFlyDur <= 0) {
      computeOrbitForSpot(spot, subT);
      camera.position.copy(desiredPos);
      controls.target.copy(desiredTarget);
    } else {
      const k = ease(Math.min(1, subT / curFlyDur));
      const orbitElapsed = Math.max(0, subT - curFlyDur * 0.78);
      computeOrbitForSpot(spot, orbitElapsed);
      camera.position.lerpVectors(fromPos, desiredPos, k);
      if (curFlyArc > 0 && k < 1) camera.position.y += Math.pow(Math.sin(Math.PI * k), 0.78) * curFlyArc;
      const minClearY = cityController.sampleClearanceY?.(curClearanceProfile, k) ?? -Infinity;
      if (minClearY > camera.position.y) camera.position.y = minClearY;
      const surfNow = cityController.getSurfaceHeightAt?.(camera.position.x, camera.position.z, 6) ?? -50;
      if (surfNow > -40 && camera.position.y < surfNow + 6) camera.position.y = surfNow + 6;
      controls.target.lerpVectors(fromTarget, desiredTarget, k);
    }
    controls.update();
    cityController.syncCameraVisuals?.();

    if (subT >= curHoldDur) {
      if (subIdx + 1 < subSpots.length) {
        enterSpot(subIdx + 1, false);
      } else {
        phase = 'fadingOut';
        phaseT = 0;
        fadeEl.classList.add('on');
      }
    }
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
    seoulSpline = null;
    splineSafeLift = 0;
    curClearanceProfile = null;
    cutApproachProfile = null;
    uiToggle.stop();
    paused = false;
    phase = 'idle';
    clearTimeout(titleTimer);
    clearTimeout(cursorTimer);
    fadeEl.classList.remove('on');
    titleEl.classList.remove('show');
    cardEl.classList.remove('show');
    document.body.classList.remove('landmark-show', 'landmark-cursor');
    controls.enableDamping = savedDamping;
    state.globeAutoSpin = savedAutoSpin;
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    if (quiet) {
      // Quietly yielded to another mode (Space Tour / Ocean / Home); caller owns camera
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
    if (new URLSearchParams(location.search).get('lite') === '1') params.set('lite', '1');
    return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
  }

  // Build group buttons once
  for (const col of LANDMARK_TOUR_COLLECTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lt-btn lt-group-btn';
    b.dataset.group = col.id;
    b.textContent = col.label;
    b.title = `${col.fullLabel} 순회`;
    b.addEventListener('click', () => {
      b.blur();
      setGroup(col.id, false);
    });
    groupsEl.appendChild(b);
  }

  root.querySelector('.lt-prev').addEventListener('click', (e) => {
    e.currentTarget.blur();
    paused = false;
    jumpToLandmark(lmIdx - 1);
  });
  root.querySelector('.lt-next').addEventListener('click', (e) => {
    e.currentTarget.blur();
    paused = false;
    jumpToLandmark(lmIdx + 1);
  });
  pauseBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    paused = !paused;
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
  root.querySelector('.lt-exit').addEventListener('click', () => stop(false));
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
