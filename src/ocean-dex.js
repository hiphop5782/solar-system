// 📖 바다 친구 전체 도감 + ⭐ 오늘의 미션 + 도장판
// 서버 없이 브라우저(localStorage)에만 기록. 미션은 날짜로 골라서 같은 날엔 늘 같은 3개.
// 🔄 도감 초기화는 만난 친구 기록만 지우고, 도장·칭호(도장 수)·연속 기록은 남김.
import { remote, TV_BROWSER, focusRemote, setRemoteModal } from './tv-remote.js?v=273';

const DAY_KEY = 'solar.ocean.daily';
const STAMP_KEY = 'solar.ocean.stamps';

// kind: count = 횟수 쌓기, time = 초 쌓기. tv: 리모컨(자동헤엄·날씨 버튼)만으로도 할 수 있는 미션
const MISSIONS = {
  meet3: { emoji: '🐠', text: '바다 친구 3마리 만나기', goal: 3, tv: true },
  dive5: { emoji: '⏱️', text: '5분 동안 바닷속 탐험하기', goal: 300, time: true, tv: true },
  watch30: { emoji: '🎥', text: '친구 한 마리를 30초 동안 지켜보기', goal: 30, time: true, tv: true },
  meet8: { emoji: '🐟', text: '바다 친구 8마리 만나기', goal: 8, tv: true },
  newfriend: { emoji: '❓', text: '아직 못 만난 새 친구 찾기', goal: 1, tv: true },
  sites2: { emoji: '🗺️', text: '바다·강 두 곳 가 보기', goal: 2, tv: true },
  sunset: { emoji: '🌅', text: '노을 지는 바다 구경하기', goal: 15, time: true, tv: true },
  rain: { emoji: '🌧️', text: '비 오는 날 바닷속 구경하기', goal: 15, time: true, tv: true },
  bottom: { emoji: '🐚', text: '바닥까지 내려가 보기', goal: 3, time: true },
  surface: { emoji: '🌤️', text: '물 밖으로 고개 내밀기', goal: 1 }
};
const POOLS = [
  ['meet3', 'dive5', 'watch30'], // 그냥 틀어 둬도 깨지는 쉬운 것
  ['meet8', 'newfriend', 'sites2'],
  ['sunset', 'rain', 'bottom', 'surface']
];
// 만난 친구 수에 따른 칭호
const TITLES = [
  [0, '🫧 바다 새내기'],
  [5, '🐣 꼬마 탐험가'],
  [15, '🤿 바다 탐험가'],
  [30, '🐢 산호초 지킴이'],
  [50, '🐬 바다 박사'],
  [70, '🐋 대양의 탐험왕'],
  [Infinity, '👑 바다 친구 모두 만남']
];

const pad = (n) => String(n).padStart(2, '0');
const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
}
function save(key, v) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // 저장이 막힌 브라우저에서는 이번 탐험 동안만 기억
  }
}

export function createOceanDex({ sites, creatures, getFound, canGo, onGo, onClose }) {
  const allIds = [...new Set(sites.flatMap((s) => s.creatures.map((c) => c.id)))].filter((id) => id in creatures);
  const total = allIds.length;
  let stamps = load(STAMP_KEY, { days: [], streak: 0, last: '' });
  if (!Array.isArray(stamps.days)) stamps = { days: [], streak: 0, last: '' };
  let day = null;
  let saveTimer = 0;

  const foundCount = () => allIds.filter((id) => getFound().has(id)).length;
  const titles = TITLES.map(([v, t]) => [Math.min(v, total), t]);
  const titleFor = (n) => {
    let i = 0;
    while (i + 1 < titles.length && n >= titles[i + 1][0]) i++;
    return { now: titles[i][1], next: titles[i + 1] || [Infinity, ''] };
  };

  function pickMissions(date) {
    const tv = remote.on || TV_BROWSER;
    const allFound = foundCount() >= total;
    return POOLS.map((pool, i) => {
      const ok = pool.filter((id) => (!tv || MISSIONS[id].tv) && !(id === 'newfriend' && allFound));
      return ok[hash(`${date}#${i}`) % ok.length];
    });
  }
  function ensureDay() {
    const today = dayStr();
    if (day?.date === today) return day;
    const stored = load(DAY_KEY, null);
    day = stored?.date === today && Array.isArray(stored.ids) ? stored : { date: today, ids: pickMissions(today), prog: {}, done: [], met: [], sites: [], stamped: false };
    save(DAY_KEY, day);
    return day;
  }
  ensureDay();

  // ---------- 화면 ----------
  injectStyle();
  const toastEl = document.createElement('div');
  toastEl.className = 'odex-toast';
  toastEl.setAttribute('aria-live', 'polite');
  document.body.appendChild(toastEl);
  let toastQueue = [];
  let toastTimer = 0;
  function toast(text) {
    toastQueue.push(text);
    if (!toastTimer) nextToast();
  }
  function nextToast() {
    const t = toastQueue.shift();
    if (!t) {
      toastEl.classList.remove('show');
      toastTimer = 0;
      return;
    }
    toastEl.textContent = t;
    toastEl.classList.add('show');
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
      toastTimer = setTimeout(nextToast, 350);
    }, 3200);
  }

  const panel = document.createElement('div');
  panel.className = 'odex';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '바다 친구 도감');
  panel.innerHTML = '<div class="odex-box"><div class="odex-head"><h2>📖 바다 친구 도감</h2><button type="button" class="odex-close" aria-label="도감 닫기">✕</button></div><div class="odex-body"></div><p class="odex-hint">▲▼◀▶ 고르기 · OK 누르기 · 뒤로 닫기</p></div>';
  document.body.appendChild(panel);
  const body = panel.querySelector('.odex-body');
  panel.querySelector('.odex-close').addEventListener('click', () => close());
  panel.addEventListener('click', (e) => {
    if (e.target === panel) close();
  });
  window.addEventListener('keydown', (e) => {
    if (!panel.hidden && e.key === 'Escape' && !remote.on) {
      e.preventDefault();
      close();
    }
  });

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function render() {
    const d = ensureDay();
    const found = getFound();
    const n = foundCount();
    const t = titleFor(n);
    body.replaceChildren();

    // 칭호와 전체 진행
    const top = el('div', 'odex-top');
    top.append(el('div', 'odex-title', t.now));
    const bar = el('div', 'odex-bar');
    const fill = el('div', 'odex-fill');
    fill.style.width = `${(n / total) * 100}%`;
    bar.append(fill);
    top.append(bar, el('div', 'odex-count', `만난 친구 ${n} / ${total}${Number.isFinite(t.next[0]) ? ` · ${t.next[0] - n}마리 더 만나면 ${t.next[1]}` : ''}`));
    body.append(top);

    // 오늘의 미션 + 도장판
    const ms = el('div', 'odex-missions');
    ms.append(el('h3', '', '⭐ 오늘의 미션'));
    for (const id of d.ids) {
      const m = MISSIONS[id];
      const done = d.done.includes(id);
      const p = Math.min(m.goal, d.prog[id] || 0);
      const row = el('div', `odex-mission${done ? ' done' : ''}`);
      row.append(el('span', 'odex-check', done ? '✅' : m.emoji), el('span', 'odex-mtext', m.text));
      const prog = done ? '완료!' : m.time ? (m.goal >= 60 ? `${Math.floor(p / 60)}분 ${Math.floor(p % 60)}초 / ${m.goal / 60}분` : m.goal > 3 ? `${Math.floor(p)}초 / ${m.goal}초` : '') : m.goal > 1 ? `${p} / ${m.goal}` : '';
      row.append(el('span', 'odex-mprog', prog));
      ms.append(row);
    }
    const cnt = stamps.days.length;
    const card = el('div', 'odex-stamps');
    const slots = el('div', 'odex-slots');
    const filled = cnt % 10 || (cnt ? 10 : 0);
    for (let i = 0; i < 10; i++) slots.append(el('span', `odex-slot${i < filled ? ' on' : ''}`, i < filled ? '🐳' : ''));
    const medals = Math.floor(cnt / 10);
    card.append(el('div', 'odex-stamp-label', `도장 ${cnt}개${medals ? ` · ${'🏅'.repeat(Math.min(medals, 5))}${medals > 5 ? `×${medals}` : ''}` : ''}${stamps.streak >= 2 && stamps.last === d.date ? ` · 🔥 ${stamps.streak}일 연속` : ''}`), slots);
    card.append(el('div', 'odex-stamp-sub', d.stamped ? '오늘 도장 쾅! 내일 또 만나요' : '미션 3개를 다 하면 도장을 찍어 줘요 · 10개마다 🏅'));
    ms.append(card);
    body.append(ms);

    // 바다별 친구
    for (const s of sites) {
      const ids = [...new Set(s.creatures.map((c) => c.id))].filter((id) => id in creatures);
      const met = ids.filter((id) => found.has(id)).length;
      const sec = el('section', 'odex-site');
      sec.append(el('h3', '', `${s.emoji} ${s.shortName} (${met}/${ids.length})${met === ids.length ? ' 🌟' : ''}`));
      const grid = el('div', 'odex-grid');
      for (const id of ids) {
        const c = creatures[id];
        const ok = found.has(id);
        const b = el('button', `odex-tile${ok ? ' found' : ''}`);
        b.type = 'button';
        b.append(el('span', 'odex-emoji', ok ? c.emoji : '?'), el('span', 'odex-name', ok ? c.name : '???'));
        b.title = ok ? `${c.name} — 눌러서 만나러 가기` : `아직 못 만난 친구 — ${s.shortName}에 가서 찾아봐요`;
        b.setAttribute('aria-label', b.title);
        if (!canGo()) b.disabled = true;
        b.addEventListener('click', () => {
          close(true);
          onGo(s.id, ok ? id : '');
        });
        grid.append(b);
      }
      sec.append(grid);
      body.append(sec);
    }
  }

  // ---------- TV 리모컨: 도감이 열려 있으면 방향키로 칸 고르기 ----------
  // ◀▶ 는 칸 순서대로 한 칸씩, ▲▼ 는 바로 위·아래 줄에서 가장 가까운 칸 (✕ 는 맨 위 줄)
  let cur = null;
  const targets = () => [...panel.querySelectorAll('button')].filter((b) => !b.disabled);
  function setCur(b) {
    cur = b;
    focusRemote(b);
    if (b === panel.querySelector('.odex-close')) body.scrollTo({ top: 0 });
  }
  function modalKey(k) {
    if (k === 'back' || k === 'esc' || k === 'red') return close();
    const list = targets();
    if (!list.includes(cur)) cur = null;
    if (k === 'ok') return cur ? cur.click() : setCur(list[0]);
    if (!k?.startsWith('Arrow')) return;
    if (!cur) return setCur(list[0]);
    const i = list.indexOf(cur);
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const n = list[i + (k === 'ArrowRight' ? 1 : -1)];
      if (n) setCur(n);
      return;
    }
    const down = k === 'ArrowDown';
    const r0 = cur.getBoundingClientRect();
    const cx = r0.left + r0.width / 2;
    const rows = list
      .filter((b) => b !== cur)
      .map((b) => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ r }) => (down ? r.top > r0.top + 6 : r.top < r0.top - 6));
    if (!rows.length) {
      // 더 갈 칸이 없으면 상자만 스크롤(미션·도장판 보기)
      body.scrollBy({ top: down ? 220 : -220 });
      return;
    }
    const edge = down ? Math.min(...rows.map(({ r }) => r.top)) : Math.max(...rows.map(({ r }) => r.top));
    let best = null;
    let bd = Infinity;
    for (const { b, r } of rows) {
      if (Math.abs(r.top - edge) > 10) continue;
      const d = Math.abs(r.left + r.width / 2 - cx);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    setCur(best);
  }

  let lastFocus = null;
  function open() {
    render();
    lastFocus = document.activeElement;
    panel.hidden = false;
    document.body.classList.add('odex-open');
    body.scrollTop = 0;
    setRemoteModal(modalKey);
    cur = null;
    if (remote.on) setCur(panel.querySelector('.odex-close'));
  }
  function close(silent = false) {
    if (panel.hidden) return;
    panel.hidden = true;
    document.body.classList.remove('odex-open');
    setRemoteModal(null);
    cur = null;
    focusRemote(null);
    lastFocus?.blur?.();
    if (!silent) onClose?.();
  }

  // ---------- 미션 기록 ----------
  function bump(id, amount) {
    const d = ensureDay();
    if (!d.ids.includes(id) || d.done.includes(id)) return;
    const m = MISSIONS[id];
    d.prog[id] = Math.min(m.goal, (d.prog[id] || 0) + amount);
    if (d.prog[id] >= m.goal) {
      d.done.push(id);
      toast(`✅ 미션 성공! ${m.emoji} ${m.text}`);
      if (d.done.length >= d.ids.length && !d.stamped) stamp(d);
      save(DAY_KEY, d);
      if (!panel.hidden) render();
      onChange?.();
    } else if (!m.time) {
      save(DAY_KEY, d);
      onChange?.();
    }
  }
  function stamp(d) {
    d.stamped = true;
    const y = new Date();
    y.setDate(y.getDate() - 1);
    stamps.streak = stamps.last === dayStr(y) ? stamps.streak + 1 : 1;
    stamps.last = d.date;
    if (!stamps.days.includes(d.date)) stamps.days.push(d.date);
    if (stamps.days.length > 1000) stamps.days = stamps.days.slice(-1000);
    save(STAMP_KEY, stamps);
    const cnt = stamps.days.length;
    toast(`🎉 오늘의 미션 완료! 도장 쾅 🐳 (${cnt}개)`);
    if (cnt % 10 === 0) toast(`🏅 도장 ${cnt}개! 메달을 받았어요`);
    if (stamps.streak >= 2) toast(`🔥 ${stamps.streak}일 연속으로 왔어요!`);
  }

  let onChange = null;
  return {
    open,
    close,
    isOpen: () => !panel.hidden,
    refresh: () => !panel.hidden && render(),
    set onChange(fn) {
      onChange = fn;
    },
    // 아래 한 줄 도감 끝 칸에 쓰는 짧은 글
    summary() {
      const d = ensureDay();
      return { found: foundCount(), total, done: d.done.length, missions: d.ids.length };
    },
    metToday: (id) => ensureDay().met.includes(id),
    // 친구를 화면에서 만남(이미 도감에 있는 친구도). 같은 날 같은 친구는 한 번만 셈
    meet(id) {
      const d = ensureDay();
      if (d.met.includes(id)) return;
      d.met.push(id);
      save(DAY_KEY, d);
      bump('meet3', 1);
      bump('meet8', 1);
    },
    newFound(id) {
      this.meet(id);
      bump('newfriend', 1);
      const n = foundCount();
      const before = titleFor(n - 1).now;
      const now = titleFor(n).now;
      if (before !== now) toast(`🎖️ 새 칭호! ${now}`);
      if (!panel.hidden) render();
    },
    enterSite(id) {
      const d = ensureDay();
      if (d.sites.includes(id)) return;
      d.sites.push(id);
      save(DAY_KEY, d);
      bump('sites2', 1);
    },
    surfaced: () => bump('surface', 1),
    // 매 프레임: 시간 미션 쌓기
    tick(dt, { watching, weather, nearBottom }) {
      if (!panel.hidden) return;
      bump('dive5', dt);
      if (watching) bump('watch30', dt);
      if (weather === 'sunset') bump('sunset', dt);
      if (weather === 'rain') bump('rain', dt);
      if (nearBottom) bump('bottom', dt);
      saveTimer -= dt;
      if (saveTimer < 0) {
        saveTimer = 5;
        save(DAY_KEY, ensureDay());
      }
    }
  };
}

function injectStyle() {
  if (document.getElementById('odex-style')) return;
  const s = document.createElement('style');
  s.id = 'odex-style';
  s.textContent = `
.odex{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:rgba(2,16,32,.62);backdrop-filter:blur(3px)}
.odex[hidden]{display:none}
.odex-box{width:min(920px,94vw);max-height:90vh;display:flex;flex-direction:column;background:linear-gradient(180deg,#0f3b5c,#0a2740);border:1px solid rgba(140,220,255,.35);border-radius:18px;box-shadow:0 18px 60px rgba(0,0,0,.5);color:#eaf7ff;overflow:hidden}
.odex-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px 8px}
.odex-head h2{margin:0;font-size:1.35rem}
.odex-close{font-size:1.2rem;width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:#fff;cursor:pointer}
.odex-body{overflow-y:auto;padding:4px 18px 14px}
.odex-hint{display:none;margin:0;padding:6px 18px 10px;font-size:.85rem;opacity:.75}
body.tv-remote .odex-hint{display:block}
.odex-top{padding:6px 0 12px}
.odex-title{font-size:1.15rem;font-weight:700;margin-bottom:6px}
.odex-bar{height:12px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden}
.odex-fill{height:100%;background:linear-gradient(90deg,#3fe0c5,#5ab8ff);border-radius:6px;transition:width .5s}
.odex-count{font-size:.9rem;opacity:.85;margin-top:5px}
.odex h3{margin:12px 0 8px;font-size:1.02rem}
.odex-missions{background:rgba(255,255,255,.06);border-radius:14px;padding:4px 12px 12px}
.odex-mission{display:flex;align-items:center;gap:10px;padding:7px 4px;border-bottom:1px solid rgba(255,255,255,.07)}
.odex-mission.done .odex-mtext{opacity:.7;text-decoration:line-through}
.odex-check{font-size:1.25rem;width:1.6em;text-align:center}
.odex-mtext{flex:1}
.odex-mprog{font-size:.85rem;opacity:.85;white-space:nowrap}
.odex-mission.done .odex-mprog{color:#7dffb0;opacity:1;font-weight:700}
.odex-stamps{margin-top:10px}
.odex-stamp-label{font-weight:700;margin-bottom:6px}
.odex-slots{display:flex;gap:6px;flex-wrap:wrap}
.odex-slot{width:36px;height:36px;border-radius:50%;border:2px dashed rgba(255,255,255,.28);display:flex;align-items:center;justify-content:center;font-size:1.2rem}
.odex-slot.on{border:2px solid #ff8f8f;background:rgba(255,120,120,.18);transform:rotate(-8deg)}
.odex-stamp-sub{font-size:.82rem;opacity:.75;margin-top:6px}
.odex-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}
.odex-tile{display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 4px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.22);color:#9fb6c8;cursor:pointer;font:inherit}
.odex-tile.found{background:rgba(90,184,255,.16);border-color:rgba(120,210,255,.45);color:#fff}
.odex-tile:disabled{cursor:default}
.odex-tile:not(:disabled):hover{border-color:#8fe3ff}
.odex-emoji{font-size:1.7rem;line-height:1.2}
.odex-tile:not(.found) .odex-emoji{opacity:.55}
.odex-name{font-size:.78rem;text-align:center;word-break:keep-all}
.odex .remote-focus{outline:3px solid #ffd54a;outline-offset:2px}
.odex-toast{position:fixed;left:50%;top:76px;transform:translate(-50%,-20px);z-index:61;padding:10px 18px;border-radius:999px;background:rgba(8,40,66,.92);border:1px solid rgba(140,230,200,.6);color:#fff;font-weight:700;opacity:0;pointer-events:none;transition:opacity .3s,transform .3s;max-width:90vw;text-align:center}
.odex-toast.show{opacity:1;transform:translate(-50%,0)}
.ocean-dex-strip{height:38px;padding:0 12px;border-radius:19px;border:1px solid rgba(140,230,200,.7);background:rgba(63,224,197,.16);color:#eafffa;font-weight:700;font-size:14px;cursor:pointer;white-space:nowrap}
.ocean-dex-strip:hover{background:rgba(63,224,197,.28)}
body.odex-open .odex-toast{top:24px}
@media (max-width:440px){#btn-ocean-dex{display:none}.odex-box{width:100vw;max-height:100vh;height:100%;border-radius:0}.odex-grid{grid-template-columns:repeat(auto-fill,minmax(74px,1fr))}.odex-head{padding-top:max(14px,env(safe-area-inset-top))}}
`;
  document.head.appendChild(s);
}
