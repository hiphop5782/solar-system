// 📺 TV 리모컨 (LG webOS · 삼성 Tizen 공통) — 모든 화면에서 방향키로 버튼 사이를 옮기고 OK 로 누름
// 켜지는 때: TV 브라우저(UA)로 열었을 때 / 주소에 remote=1 / TV 에만 있는 키(뒤로·컬러키)를 눌렀을 때
// 리모컨에선 큰 버튼 몇 개짜리 TV 메뉴가 기본. '화면 버튼 직접 고르기' 를 고르면 화면의 모든 버튼을 방향키로 고름
// (바닷속에선 ocean.js 가 이 모듈의 도구로 따로 처리).
const TV_UA = /Web0S|webOS|Tizen|SMART-TV|SmartTV|NetCast|HbbTV|BRAVIA|GoogleTV|Android TV|AFT[A-Z]/i;

// TV 브라우저(또는 주소에 lite=1): 메모리·그래픽이 약해서 main.js 가 가볍게 그림(해상도 1배, 안티에일리어싱·그림자 끔)
export const TV_BROWSER = TV_UA.test(navigator.userAgent) || new URLSearchParams(location.search).get('lite') === '1';

export const remote = {
  on: TV_UA.test(navigator.userAgent) || new URLSearchParams(location.search).get('remote') === '1'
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
// 컴퓨터 브라우저는 방향키·Enter 에 늘 e.code 를 채움. 비어 있으면 TV 리모컨으로 봄(UA 로 못 알아본 TV 대비)
export const looksLikeTv = (e) => !e.code && (e.keyCode === 13 || (e.keyCode >= 37 && e.keyCode <= 40));

export function setRemote(on) {
  if (remote.on === on) return;
  remote.on = on;
  document.body.classList.toggle('tv-remote', on);
  if (on) armBackGuard();
}

// ---------- 지금 누를 수 있는 버튼 ----------
const SELECTOR = 'button, a[href], [role="button"]';
// 너무 촘촘해서 방향키로 고르기 힘든 것은 뺌: 바다 도감 아이콘(생물 정보는 자동헤엄 중 카드로 뜸), 지구본 나라·명소 핀
const SKIP = '.ocean-book-item, .globe-pin-label, [data-move]';
const intersects = (a, b) => a.right > b.left + 2 && a.left < b.right - 2 && a.bottom > b.top + 2 && a.top < b.bottom - 2;
const VIEW = () => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });

export function isShown(b) {
  if (!b || b.disabled || b.hidden || b.matches(SKIP)) return false; // 바닷속 방향 버튼은 누르고 있어야 해서 뺌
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

// ---------- 📺 TV 메뉴: 큰 버튼 몇 개를 위아래로 골라 OK — 리모컨에선 이게 기본 ----------
// 아무 키나 누르면 뜸. 항목: { label, sub?, run() } — run 이 메뉴({ title, items })를 돌려주면 그 하위 메뉴로,
// 'stay' 면 메뉴를 그대로 두고 다시 그림(날씨·소리처럼 여러 번 누르는 것), 그 밖엔 메뉴를 닫음.
// '화면 버튼 직접 고르기' 를 고르면 remote.free = true: 그때부터는 화면의 모든 버튼을 방향키로 고름(뒤로 키로 다시 TV 메뉴).
remote.free = false;
const stack = []; // [{ title, items, idx }]
let menuEl = null;
let buildMain = null;
export const tvMenuOpen = () => stack.length > 0;
// 화면 위에 따로 뜬 창(바다 도감 등)이 열려 있으면 리모컨 키를 그 창이 받음: fn(키 이름) / null 이면 해제
let modalKeys = null;
export function setRemoteModal(fn) {
  modalKeys = fn;
}
function ensureMenuEl() {
  if (menuEl) return menuEl;
  menuEl = document.createElement('div');
  menuEl.className = 'tv-menu';
  menuEl.hidden = true;
  menuEl.setAttribute('role', 'dialog');
  menuEl.setAttribute('aria-label', 'TV 메뉴');
  menuEl.innerHTML = '<div class="tv-menu-box"><h2 class="tv-menu-title"></h2><div class="tv-menu-items"></div><p class="tv-menu-hint">▲▼ 고르기 · OK 누르기 · 뒤로 닫기</p></div>';
  // 바깥(어두운 곳)을 누르면 닫힘
  menuEl.addEventListener('click', (e) => {
    if (e.target === menuEl) closeTvMenu(true);
  });
  document.body.appendChild(menuEl);
  return menuEl;
}
function renderMenu() {
  ensureMenuEl();
  const m = stack[stack.length - 1];
  document.body.classList.toggle('tv-menu-open', Boolean(m));
  if (!m) {
    menuEl.hidden = true;
    return;
  }
  menuEl.hidden = false;
  menuEl.querySelector('.tv-menu-title').textContent = m.title;
  const box = menuEl.querySelector('.tv-menu-items');
  box.innerHTML = '';
  m.items.forEach((item, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tv-menu-item';
    b.innerHTML = '<span class="tv-menu-label"></span>' + (item.sub ? '<span class="tv-menu-sub"></span>' : '');
    b.querySelector('.tv-menu-label').textContent = item.label;
    if (item.sub) b.querySelector('.tv-menu-sub').textContent = item.sub;
    b.addEventListener('click', (ev) => {
      if (ev.detail === 0 && performance.now() - lastOkAt < 220) return;
      if (performance.now() - lastOkAt < 120) return;
      m.idx = i;
      runItem(item);
    });
    box.appendChild(b);
  });
  m.idx = Math.max(0, Math.min(m.idx || 0, m.items.length - 1));
  markMenu();
}
function markMenu() {
  const m = stack[stack.length - 1];
  const btns = menuEl.querySelectorAll('.tv-menu-item');
  btns.forEach((b, i) => b.classList.toggle('on', i === m.idx));
  const cur = btns[m.idx];
  cur?.focus({ preventScroll: true });
  cur?.scrollIntoView?.({ block: 'nearest' });
}
function runItem(item) {
  const r = item.run?.();
  if (r && r.items) {
    stack.push({ ...r, idx: r.idx || 0 });
    return renderMenu();
  }
  if (r === 'stay') {
    // 바뀐 이름(날씨·소리)을 다시 그림
    const top = stack[stack.length - 1];
    if (top.rebuild) {
      const fresh = top.rebuild();
      Object.assign(top, fresh, { idx: top.idx });
    }
    return renderMenu();
  }
  closeTvMenu(true);
}
export function openTvMenu() {
  if (!buildMain) return;
  focusRemote(null);
  remote.free = false;
  stack.length = 0;
  const m = buildMain();
  stack.push({ ...m, idx: 0, rebuild: buildMain });
  renderMenu();
}
export function closeTvMenu(all = false) {
  if (all) stack.length = 0;
  else stack.pop();
  renderMenu();
  if (!stack.length) document.activeElement?.blur?.();
}
function moveMenu(d) {
  const m = stack[stack.length - 1];
  m.idx = (m.idx + d + m.items.length) % m.items.length;
  markMenu();
}

// ---------- 뒤로 키 ----------
// TV 브라우저가 뒤로 키를 페이지에 안 주고 '뒤로 가기' 로 써버리면 사이트를 나가 버림 → 기록을 한 칸 더 쌓아 두고 popstate 로 받음
let backGuard = false;
let lastBackKey = 0;
let lastOkAt = 0;
export function armBackGuard() {
  if (backGuard || !remote.on) return;
  backGuard = true;
  history.pushState(null, '', location.href);
}
// 뒤로: 메뉴가 열려 있으면 한 칸 닫기, 아니면 TV 메뉴 열기
function tvBack() {
  if (modalKeys && !tvMenuOpen()) return modalKeys('back');
  if (tvMenuOpen()) closeTvMenu();
  else openTvMenu();
}
window.addEventListener('popstate', () => {
  if (!backGuard) return;
  backGuard = false;
  if (!remote.on) return;
  if (performance.now() - lastBackKey > 400) tvBack();
  armBackGuard();
});
if (remote.on) armBackGuard();

// mainMenu(): TV 메뉴 첫 화면 { title, items }, onEdge(dir): 직접 고르기 중 그 방향에 더 고를 버튼이 없을 때(화면을 돌림)
export function installRemote({ mainMenu, onEdge } = {}) {
  buildMain = mainMenu;
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target?.closest?.('input, textarea, select')) return;
      const k = remoteKey(e);
      if (!k) return;
      const wasOn = remote.on;
      if (isTvOnlyKey(k) || looksLikeTv(e)) setRemote(true);
      if (!remote.on) return;
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const back = k === 'back' || k === 'esc';
      if (back) lastBackKey = performance.now();
      if (modalKeys && !tvMenuOpen()) {
        consume();
        if (e.repeat && (k === 'ok' || back)) return;
        if (k === 'ok') {
          const now = performance.now();
          if (now - lastOkAt < 180) return;
          lastOkAt = now;
        }
        return modalKeys(k);
      }
      if (tvMenuOpen()) {
        consume();
        if (e.repeat && (k === 'ok' || back || k === 'red')) return;
        if (back) return closeTvMenu();
        if (k === 'red') return closeTvMenu(true);
        if (k === 'ArrowUp' || k === 'ArrowLeft') return moveMenu(-1);
        if (k === 'ArrowDown' || k === 'ArrowRight') return moveMenu(1);
        if (k === 'ok') {
          const now = performance.now();
          if (now - lastOkAt < 180) return;
          lastOkAt = now;
          const m = stack[stack.length - 1];
          return runItem(m.items[m.idx]);
        }
        return;
      }
      if (remote.free && wasOn) {
        // 화면 버튼 직접 고르기: 뒤로·빨강은 TV 메뉴로, 나머지는 방향키로 버튼 고르기(바닷속은 ocean.js 가 처리)
        if (back || k === 'red') {
          consume();
          return openTvMenu();
        }
        if (document.body.classList.contains('ocean-diving')) return;
        if (k === 'green' || k === 'yellow' || k === 'blue') return;
        consume();
        if (e.repeat && k === 'ok') return;
        if (k === 'ok') {
          const now = performance.now();
          if (now - lastOkAt < 180) return;
          lastOkAt = now;
          return pressRemote();
        }
        if (!moveRemote(k)) onEdge?.(k);
        return;
      }
      // 기본: 아무 키나 → TV 메뉴
      consume();
      openTvMenu();
    },
    true
  );
  // 매직리모컨 포인터·마우스로 누르면 초점 표시는 지움
  window.addEventListener('pointerdown', () => focusRemote(null), { passive: true });
  // TV 로 열었으면 곧바로 TV 메뉴(전시 모드 주소로 열어 이미 구경 중이면 그대로)
  if (remote.on) {
    setTimeout(() => {
      if (!tvMenuOpen() && !document.body.classList.contains('ocean-show') && !document.body.classList.contains('space-show')) openTvMenu();
    }, 1500);
  }
}
