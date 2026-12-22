// 순회 모드(우주·명소) 메뉴 숨기기/보이기: 바닷속처럼 오른쪽 위 🙈·👀 버튼 하나로 바꾸고,
// 한동안 아무 입력이 없으면 저절로 숨김. 숨겨도 제목·설명 자막은 그대로 보임.
const IDLE_HIDE = 12;

export function createTourUiToggle(root, hiddenClass) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tour-ui-btn';
  root.appendChild(btn);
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
