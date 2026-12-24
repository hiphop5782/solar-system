// 명소 바로가기: 카메라를 날려 보내지 않고 화면을 어둡게 했다가 그 자리에서 밝힘 + 서울 미니맵 (클로드)

// tools/seoul/build_minimap.py 의 범위와 같아야 함 (x=동쪽, y=북쪽 m, 장면 z = -북쪽)
const MAP = { x0: -18000, x1: 15000, y0: -11500, y1: 12000, src: './src/assets/terrain/seoul-minimap.jpg' };
const FADE_OUT_MS = 260;
const HOLD_MS = 420; // 새 자리 조각을 불러올 틈
const FADE_IN_MS = 520;

let veil = null;
let busy = 0;

function ensureVeil() {
  if (veil) return veil;
  veil = document.createElement('div');
  veil.className = 'city-fade-veil';
  document.body.appendChild(veil);
  return veil;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrames = (n) => new Promise((r) => {
  const step = () => (--n <= 0 ? r() : requestAnimationFrame(step));
  requestAnimationFrame(step);
});

// ── 서울 미니맵 ──
// 넓은 화면(PC·TV): 서울 도시 화면·순회 모드에서 오른쪽 위에 늘 떠 있음. 보고 있는 곳(점)과 바라보는 방향(부채꼴).
// 좁은 화면(폰): 화면을 가리지 않게, 새 명소에 도착했을 때만 잠깐 떴다 사라짐.
// 끄기: 미니맵의 ✕ 또는 사이드바의 '🗺️ 미니맵' 버튼. 브라우저에 기억함.
const PREF_KEY = 'solar.cityMinimap';
const WIDE = () => window.innerWidth > 900;
let mm = null;

export function isMinimapOn() {
  try {
    return localStorage.getItem(PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}
export function setMinimapOn(on) {
  try {
    localStorage.setItem(PREF_KEY, on ? 'on' : 'off');
  } catch {}
  mm?.refresh(true);
}

/**
 * @param {object} o
 *   camera, controls: 장면 카메라·궤도 조작기 (점 = controls.target, 방향 = 카메라→목표)
 *   getContext(): { seoul: boolean, tour: boolean, spotId, spotLabel }
 */
export function createCityMinimap({ camera, controls, getContext }) {
  const el = document.createElement('div');
  el.id = 'city-minimap';
  el.className = 'city-minimap';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<div class="city-minimap-map"><img alt="" src="${MAP.src}"><span class="city-minimap-view"></span><span class="city-minimap-dot"></span></div><div class="city-minimap-name"></div><button type="button" class="city-minimap-close" aria-label="미니맵 끄기" title="미니맵 끄기">✕</button>`;
  document.body.appendChild(el);
  const dot = el.querySelector('.city-minimap-dot');
  const view = el.querySelector('.city-minimap-view');
  const nameEl = el.querySelector('.city-minimap-name');
  el.querySelector('.city-minimap-close').addEventListener('click', (e) => {
    e.currentTarget.blur();
    setMinimapOn(false);
    window.dispatchEvent(new Event('solar:minimap-pref'));
  });

  let lastSpot = undefined;
  let peekUntil = 0;
  function place() {
    const t = controls.target;
    const u = (t.x - MAP.x0) / (MAP.x1 - MAP.x0);
    const v = (MAP.y1 - -t.z) / (MAP.y1 - MAP.y0);
    const inside = u >= 0 && u <= 1 && v >= 0 && v <= 1;
    dot.style.display = view.style.display = inside ? '' : 'none';
    if (!inside) return;
    const L = `${(u * 100).toFixed(2)}%`;
    const T = `${(v * 100).toFixed(2)}%`;
    dot.style.left = view.style.left = L;
    dot.style.top = view.style.top = T;
    const dx = t.x - camera.position.x;
    const dn = -(t.z - camera.position.z);
    const deg = (Math.atan2(dx, dn) * 180) / Math.PI;
    view.style.transform = `translate(-50%, -100%) rotate(${deg.toFixed(1)}deg)`;
  }
  function refresh(force = false) {
    const c = getContext();
    const show0 = c.seoul && isMinimapOn();
    if (!show0) {
      el.classList.remove('live', 'show');
      lastSpot = c.seoul ? c.spotId : undefined;
      return;
    }
    const spotChanged = c.spotId !== lastSpot;
    if (spotChanged) {
      // 처음 들어올 땐 이름만 맞추고, 바뀔 때마다 폰에선 잠깐 보여 줌
      if (lastSpot !== undefined && c.spotId) peekUntil = performance.now() + 3600;
      lastSpot = c.spotId;
    }
    nameEl.textContent = c.spotLabel || '📍 서울';
    el.classList.toggle('tour', !!c.tour);
    const wide = WIDE();
    const show = wide || performance.now() < peekUntil;
    el.classList.toggle('live', true);
    el.classList.toggle('show', show);
    if (show) place();
  }
  setInterval(refresh, 200);
  window.addEventListener('resize', () => refresh(true));
  mm = { refresh };
  return mm;
}

/**
 * 어둡게 → 순간이동 → 밝게. go() 가 실제 이동(teleport), after() 는 이동 직후(버튼 갱신 등).
 * 빠르게 연달아 누르면 마지막 것만 이동함.
 */
export async function fadeTo(go, after) {
  const my = ++busy;
  const v = ensureVeil();
  v.style.transitionDuration = `${FADE_OUT_MS}ms`;
  v.classList.add('on');
  await wait(FADE_OUT_MS);
  if (my !== busy) return;
  go();
  after?.();
  await nextFrames(2);
  await wait(HOLD_MS);
  if (my !== busy) return;
  v.style.transitionDuration = `${FADE_IN_MS}ms`;
  v.classList.remove('on');
}

// ── 도착 후 한 바퀴 ──
// 명소에 도착하면 정면(바로가기 자리)에서 시작해, 랜드마크를 계속 바라본 채 천천히 한 바퀴 돌고 정면으로 돌아와 멈춤.
// 카메라는 목표점을 중심으로 같은 거리·높이의 원을 따라 돎(옆으로 미끄러지는 이동 없음). 사용자가 조작하면 바로 멈춤.
const ORBIT_SEC = 44;
let orbit = null;

export function stopOrbit() {
  if (!orbit) return;
  orbit.off();
  orbit = null;
}

export function startOrbit(camera, controls, { seconds = ORBIT_SEC, delayMs = 900 } = {}) {
  stopOrbit();
  const t = controls.target.clone();
  const dx0 = camera.position.x - t.x;
  const dz0 = camera.position.z - t.z;
  const r = Math.hypot(dx0, dz0);
  if (r < 1) return;
  const a0 = Math.atan2(dz0, dx0);
  const y = camera.position.y;
  let start = 0;
  let raf = 0;
  const stopEvents = ['pointerdown', 'wheel', 'keydown', 'touchstart'];
  const onUser = (e) => {
    if (e.type === 'keydown' && e.repeat) return;
    stopOrbit();
  };
  const step = (now) => {
    if (!orbit) return;
    if (!start) start = now + delayMs;
    const p = Math.min(1, Math.max(0, (now - start) / (seconds * 1000)));
    // 천천히 출발해 천천히 멈춤
    const e = p * p * (3 - 2 * p);
    const a = a0 + e * Math.PI * 2;
    camera.position.set(t.x + Math.cos(a) * r, y, t.z + Math.sin(a) * r);
    controls.target.copy(t);
    camera.lookAt(t);
    if (p >= 1) {
      stopOrbit();
      return;
    }
    raf = requestAnimationFrame(step);
  };
  orbit = {
    off() {
      cancelAnimationFrame(raf);
      for (const ev of stopEvents) window.removeEventListener(ev, onUser, true);
    }
  };
  for (const ev of stopEvents) window.addEventListener(ev, onUser, true);
  raf = requestAnimationFrame(step);
}

// ── 낮·밤 저절로 바뀌기 (클로드) ──
// 도시를 보고 있으면 1분마다 낮↔밤이 천천히(8초) 바뀜. 직접 낮/밤을 누르면 그때부터 다시 1분을 셈.
// 도시 여행(순회) 중에는 여행이 시간대를 따로 맡으므로 쉼.
const DAYNIGHT_PERIOD_SEC = 60;
const DAYNIGHT_FADE_SEC = 8;
export function createDayNightCycle({ cityController, isEnabled }) {
  let t = 0;
  let expected = null;
  function syncButtons(mode) {
    document.querySelectorAll('.city-bar-row .globe-city-btn').forEach((b) => {
      const txt = b.textContent || '';
      if (txt.includes('낮') && !txt.includes('밤')) b.classList.toggle('active', mode === 'day');
      else if (txt.includes('밤')) b.classList.toggle('active', mode === 'night');
    });
  }
  return {
    update(dt) {
      if (!isEnabled() || !cityController.isActive?.()) {
        t = 0;
        expected = null;
        return;
      }
      const cur = cityController.getTimeOfDay();
      if (cur !== expected) {
        // 처음이거나 누군가(사용자) 바꿨음 → 그때부터 다시 셈
        expected = cur;
        t = 0;
      }
      t += Math.min(dt, 0.25);
      if (t >= DAYNIGHT_PERIOD_SEC) {
        const next = cur === 'night' ? 'day' : 'night';
        cityController.setTimeOfDay(next, DAYNIGHT_FADE_SEC);
        expected = next;
        t = 0;
        syncButtons(next);
      }
    }
  };
}
