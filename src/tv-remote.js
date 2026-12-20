// 📺 TV 리모컨 (LG webOS · 삼성 Tizen 공통) — 모든 화면에서 방향키로 버튼 사이를 옮기고 OK 로 누름
// 켜지는 때: TV 브라우저(UA)로 열었을 때 / 주소에 remote=1 / TV 에만 있는 키(뒤로·컬러키)를 눌렀을 때
// 바닷속은 ocean.js 가 이 모듈의 도구로 따로 처리함(메뉴를 숨기면 방향키로 헤엄).
const TV_UA = /Web0S|webOS|Tizen|SMART-TV|SmartTV|NetCast|HbbTV|BRAVIA|GoogleTV|Android TV|AFT[A-Z]/i;

export const remote = {
  on: TV_UA.test(navigator.userAgent) || new URLSearchParams(location.search).get('remote') === '1',
  oceanBack: null // 바닷속에 있을 때 '뒤로' 를 받을 함수 (ocean.js 가 채움)
};
if (remote.on) document.body.classList.add('tv-remote');

const ARROW_BY_CODE = { 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' };
const ARROW_BY_KEY = { Left: 'ArrowLeft', Up: 'ArrowUp', Right: 'ArrowRight', Down: 'ArrowDown' };

// 리모컨 키 이름 하나로: TV 브라우저는 e.code 가 비어 있는 일이 많아서 keyCode·key 도 봄
export function remoteKey(e) {
  const c = e.keyCode;
  const k = e.key;
  if (c === 461 || c === 10009 || k === 'GoBack' || k === 'BrowserBack' || k === 'XF86Back') return 'back'; // LG 461, 삼성 10009
  if (c === 403 || k === 'ColorF0Red') return 'red';
  if (c === 404 || k === 'ColorF1Green') return 'green';
  if (c === 405 || k === 'ColorF2Yellow') return 'yellow';
  if (c === 406 || k === 'ColorF3Blue') return 'blue';
  if (k === 'Escape' || c === 27) return 'esc';
  if (k === 'Enter' || c === 13) return 'ok';
  return (e.code && e.code.startsWith('Arrow') && e.code) || ARROW_BY_KEY[k] || (k && k.startsWith('Arrow') && k) || ARROW_BY_CODE[c] || null;
}
export const isTvOnlyKey = (k) => k === 'back' || k === 'red' || k === 'green' || k === 'yellow' || k === 'blue';

export function setRemote(on) {
  if (remote.on === on) return;
  remote.on = on;
  document.body.classList.toggle('tv-remote', on);
  if (on) armBackGuard();
}

// ---------- 지금 누를 수 있는 버튼 ----------
const SELECTOR = 'button, a[href], [role="button"]';
const intersects = (a, b) => a.right > b.left + 2 && a.left < b.right - 2 && a.bottom > b.top + 2 && a.top < b.bottom - 2;
const VIEW = () => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });

export function isShown(b) {
  if (!b || b.disabled || b.hidden || b.matches('[data-move]')) return false; // 바닷속 방향 버튼은 누르고 있어야 해서 뺌
  const r = b.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  if (getComputedStyle(b).pointerEvents === 'none') return false;
  let inView = intersects(r, VIEW());
  for (let n = b; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05 || n.inert) return false;
    if (n !== b && s.overflow !== 'visible') {
      const pr = n.getBoundingClientRect();
      const scrolls = /auto|scroll/.test(s.overflowY + s.overflowX);
      // 스크롤 상자 안이면 가려져 있어도 고를 수 있음(고르면 스크롤해서 보여 줌). 그냥 잘린 상자 밖이면 안 보이는 것
      if (scrolls) {
        if (!intersects(pr, VIEW())) return false;
        inView = true;
      } else if (!intersects(r, pr)) return false;
    }
  }
  return inView;
}
export const remoteTargets = () => [...document.querySelectorAll(SELECTOR)].filter(isShown);

// ---------- 초점 ----------
let focusEl = null;
export const remoteFocused = () => focusEl;
let lastPoint = null; // 마지막으로 고른 버튼 자리: 그 버튼이 사라지면 그 근처에서 다시 고름
const centerOf = (b) => {
  const r = b.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
export function focusRemote(b) {
  focusEl?.classList.remove('remote-focus');
  focusEl = b || null;
  if (!b) {
    lastPoint = null;
    return;
  }
  lastPoint = centerOf(b);
  b.classList.add('remote-focus');
  b.focus({ preventScroll: true });
  b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}
// 처음 누를 때: 화면 가운데에 가장 가까운 버튼
const centerMost = (list) => nearestTo(list, { x: innerWidth / 2, y: innerHeight / 2 });
function nearestTo(list, p) {
  let best = null;
  let bd = Infinity;
  for (const b of list) {
    const c = centerOf(b);
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}
// 방향키: 그쪽 방향에서 가장 가까운 버튼(옆으로 비껴 있을수록 멀게, 거의 옆쪽(약 70° 밖)은 마지막에). 옮겼으면 true
export function moveRemote(dir, list = remoteTargets(), pickDefault = centerMost) {
  if (!list.length) return false;
  if (!focusEl || !list.includes(focusEl)) {
    focusRemote((lastPoint && nearestTo(list, lastPoint)) || pickDefault(list) || list[0]);
    return true;
  }
  const a = focusEl.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best = null;
  let bestScore = Infinity;
  for (const b of list) {
    if (b === focusEl) continue;
    const r = b.getBoundingClientRect();
    const dx = r.left + r.width / 2 - ax;
    const dy = r.top + r.height / 2 - ay;
    const [main, side] = dir === 'ArrowLeft' ? [-dx, dy] : dir === 'ArrowRight' ? [dx, dy] : dir === 'ArrowUp' ? [-dy, dx] : [dy, dx];
    if (main <= 2) continue;
    const score = main + Math.abs(side) * 2.5 + (Math.abs(side) > main * 3 ? 10000 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = b;
    }
  }
  if (!best) return false;
  focusRemote(best);
  return true;
}
// OK: 고른 버튼을 누르고, 누른 뒤에도 남아 있으면 초점 유지(버튼들이 눌린 뒤 blur 함)
export function pressRemote(list = remoteTargets(), pickDefault = centerMost) {
  if (!focusEl || !list.includes(focusEl)) {
    if (list.length) focusRemote(pickDefault(list) || list[0]);
    return;
  }
  const b = focusEl;
  b.click();
  // 눌린 버튼이 남아 있으면 초점 유지, 사라졌으면(패널이 열리며 닫기 버튼만 남는 등) 그 자리 근처 버튼으로
  const settle = () => {
    if (focusEl !== b) return;
    if (isShown(b)) return focusRemote(b);
    const list = remoteTargets();
    focusRemote(lastPoint ? nearestTo(list, lastPoint) : null);
  };
  requestAnimationFrame(settle);
  setTimeout(settle, 450);
}

// ---------- 뒤로 키 ----------
// TV 브라우저가 뒤로 키를 페이지에 안 주고 '뒤로 가기' 로 써버리면 사이트를 나가 버림 → 기록을 한 칸 더 쌓아 두고 popstate 로 받음
let backGuard = false;
let lastBackKey = 0;
let screenBack = null;
export function armBackGuard() {
  if (backGuard || !remote.on) return;
  backGuard = true;
  history.pushState(null, '', location.href);
}
export const noteBackKey = () => {
  lastBackKey = performance.now();
};
function runBack() {
  if (document.body.classList.contains('ocean-diving') && remote.oceanBack) remote.oceanBack();
  else screenBack?.();
}
window.addEventListener('popstate', () => {
  if (!backGuard) return;
  backGuard = false;
  if (!remote.on) return;
  if (performance.now() - lastBackKey > 400) runBack();
  armBackGuard();
});
if (remote.on) armBackGuard();

// ---------- 바닷속이 아닌 화면 (태양계·행성·지구본·도시) ----------
// onBack(): 뒤로 키, onEdge(dir): 그 방향에 더 고를 버튼이 없을 때(예: 화면을 돌림)
export function installRemote({ onBack, onEdge } = {}) {
  screenBack = onBack;
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target?.closest?.('input, textarea, select')) return;
      const k = remoteKey(e);
      if (!k) return;
      if (isTvOnlyKey(k)) setRemote(true);
      if (!remote.on || document.body.classList.contains('ocean-diving')) return;
      if (k === 'red' || k === 'green' || k === 'yellow' || k === 'blue') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (k === 'back' || k === 'esc') {
        noteBackKey();
        return onBack?.();
      }
      if (k === 'ok') return pressRemote();
      if (!moveRemote(k)) onEdge?.(k);
    },
    true
  );
  // 매직리모컨 포인터·마우스로 누르면 초점 표시는 지움
  window.addEventListener('pointerdown', () => focusRemote(null), { passive: true });
}
