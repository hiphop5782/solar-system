// 순회 모드(우주·명소) 메뉴 숨기기/보이기: 바닷속처럼 오른쪽 위 🙈·👀 버튼 하나로 바꾸고,
// 한동안 아무 입력이 없으면 저절로 숨김. 숨겨도 제목·설명 자막은 그대로 보임.
const IDLE_HIDE = 12;

export function createTourUiToggle(root, hiddenClass) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tour-ui-btn';
  root.appendChild(btn);
  const fsBtn = createFullscreenButton(root);
  let hidden = false;
  let idle = 0;
  let on = false;
  function set(h) {
    hidden = h;
    document.body.classList.toggle(hiddenClass, h);
    btn.textContent = h ? '👀' : '🙈';
    btn.title = h ? '메뉴 보이기' : '메뉴 숨기기';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-pressed', h ? 'true' : 'false');
  }
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    btn.blur();
    idle = 0;
    set(!hidden);
  });
  // 숨긴 메뉴는 👀 버튼으로만 다시 보임. 다른 입력은 숨김 타이머만 미룸
  for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, () => { if (!hidden) idle = 0; }, { passive: true });
  set(false);
  return {
    start() {
      on = true;
      idle = 0;
      set(false);
    },
    stop() {
      on = false;
      set(false);
      document.body.classList.remove(hiddenClass);
    },
    update(dt) {
      if (!on || hidden) return;
      idle += dt;
      if (idle > IDLE_HIDE) set(true);
    },
    get hidden() {
      return hidden;
    }
  };
}

// ⛶ 전체화면 버튼: 🙈 왼쪽에 붙고, 메뉴를 숨겨도 남음. 전체화면을 못 쓰는 브라우저(아이폰 사파리 등)에선 안 만듦
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement || null;
const fsSupported = () => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled || document.mozFullScreenEnabled || document.msFullscreenEnabled);

function createFullscreenButton(root) {
  if (!fsSupported()) return null;
  document.body.classList.add('tour-fs-ok');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tour-fs-btn';
  b.textContent = '⛶';
  root.appendChild(b);
  const sync = () => {
    const full = Boolean(fsElement());
    b.title = full ? '전체화면 끝내기' : '전체화면으로 보기';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', full ? 'true' : 'false');
  };
  b.addEventListener('click', async (e) => {
    e.stopPropagation();
    b.blur();
    const el = document.documentElement;
    try {
      if (!fsElement()) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
        await req?.call(el);
      } else {
        const exit = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
        await exit?.call(document);
      }
    } catch (err) {
      console.warn('Fullscreen request failed:', err);
    }
  });
  for (const type of ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange']) document.addEventListener(type, sync);
  sync();
  return b;
}

// 긴 제목은 줄을 바꾸지 않고 한 줄에 들어가게 글자 크기만 줄임 (화면 폭의 92%까지)
const fitted = new Set();
export function fitOneLine(el, frac = 0.92) {
  if (!el) return;
  fitted.add(el);
  el.style.fontSize = '';
  const max = window.innerWidth * frac;
  const w = el.scrollWidth;
  if (w > max && w > 0) {
    const fs = parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = `${Math.max(14, Math.floor(fs * (max / w)))}px`;
  }
}
window.addEventListener('resize', () => fitted.forEach((el) => el.isConnected && fitOneLine(el)));
