// 우주 순회 모드 (클로드): TV 에 틀어 두고 멍하니 보는 태양계 여행
// 태양 → 행성들을 천천히 돌아보며 이름·이야기를 보여 주고, 사이사이에 일식·혜성·탐사선 같은 우주 이벤트를 틀어 줌
// 실제로 곧 일어나는 일식·월식·유성우가 있으면 그 이벤트를 먼저 보여 주고 날짜를 알려 줌
import * as THREE from 'three';
import { isOpenPlace } from './free-access.js?v=375';
import { createTourUiToggle, fitOneLine } from './tour-ui.js?v=375';
import { TV_BROWSER as LITE } from './tv-remote.js?v=375';

// 실제 천문 현상 (세계시 기준 날짜, 하루쯤 차이 날 수 있음)
const REAL_EVENTS = [
  ['2027-02-06', 'solar-eclipse', '🌞 금환일식', '달이 태양 가운데를 가려 반지처럼 빛나는 일식이 일어나요'],
  ['2027-08-02', 'solar-eclipse', '🌑 개기일식', '스페인 남부·북아프리카·이집트에서 낮이 몇 분 동안 밤처럼 어두워져요'],
  ['2028-01-12', 'lunar-eclipse', '🌗 부분월식', '달의 일부가 지구 그림자에 들어가요'],
  ['2028-01-26', 'solar-eclipse', '🌞 금환일식', '달이 태양 가운데를 가려 반지처럼 빛나는 일식이 일어나요'],
  ['2028-07-06', 'lunar-eclipse', '🌗 부분월식', '달의 일부가 지구 그림자에 들어가요'],
  ['2028-07-22', 'solar-eclipse', '🌑 개기일식', '호주와 뉴질랜드에서 낮이 몇 분 동안 밤처럼 어두워져요'],
  ['2028-12-31', 'lunar-eclipse', '🌕 개기월식', '달이 지구 그림자에 완전히 들어가 붉게 변해요'],
  ['2029-06-26', 'lunar-eclipse', '🌕 개기월식', '달이 지구 그림자에 완전히 들어가 붉게 변해요'],
  ['2029-12-20', 'lunar-eclipse', '🌕 개기월식', '달이 지구 그림자에 완전히 들어가 붉게 변해요']
];
// 해마다 돌아오는 유성우 (가장 많이 떨어지는 날 무렵)
const SHOWERS = [
  ['01-03', '사분의자리 유성우'],
  ['04-22', '거문고자리 유성우'],
  ['05-06', '물병자리 에타 유성우'],
  ['08-12', '페르세우스자리 유성우'],
  ['10-21', '오리온자리 유성우'],
  ['11-17', '사자자리 유성우'],
  ['12-14', '쌍둥이자리 유성우'],
  ['12-22', '작은곰자리 유성우']
];
const SHOWER_NOTE = '별똥별은 혜성이 흘리고 간 먼지가 지구 공기에 부딪혀 타면서 빛나는 거예요';

const EVENTS = ['solar-eclipse', 'comet', 'alignment', 'lunar-eclipse', 'voyager-1', 'moon-probe', 'mars-probe', 'solar-storm', 'dart'];
// 이벤트 길이(초)와 지구에서 보는 시간
const EVENT_TIME = {
  // 일식: 땅(12초) → 우주로 올라가는 동안(8.5초)은 멈춰 두고, 지구에 달 그림자가 드리운 걸 몇 초 보여 준 뒤에야 달이 움직임
  'solar-eclipse': { dur: 44, ground: 12, playAt: 26, playSpeed: 0.025, followBody: 'earth' },
  'lunar-eclipse': { dur: 44, ground: 12, playAt: 26, playSpeed: 0.05, followBody: 'earth' },
  alignment: { dur: 26, ground: 0, playAt: 10 },
  // 혜성: 카메라를 혜성에 붙이지 않고 해와 혜성 사이를 넓게 봐서, 멀리서 다가왔다 멀리 떠나는 게 보이게
  comet: { dur: 70, ground: 0, progress: true, speed: 0.18, follow: 20, focusMix: 0.8, followScale: 0.45 },
  'moon-probe': { dur: 70, ground: 0, progress: true, follow: 6, linger: 14 },
  'mars-probe': { dur: 75, ground: 0, progress: true, follow: 4, linger: 14 },
  'voyager-1': { dur: 70, ground: 0, progress: true, follow: 4.5, linger: 8 },
  'solar-storm': { dur: 56, ground: 0, progress: true, follow: 16, linger: 8 },
  dart: { dur: 52, ground: 0, progress: true, follow: 7, linger: 6 }
};
const PLANET_TIME = 36; // 카메라가 날아가는 12초 뒤에 글이 뜨니 그만큼 더 머묾
const MOON_TIME = 28; // 위성은 조금 짧게
const FLY_TIME = 12; // 카메라가 다음 곳으로 옮겨 가는 시간 (급하게 휙 가지 않게)
const BLEND_TIME = 8.5; // 이벤트 장면으로 들어가거나 땅→우주로 올라갈 때 부드럽게 이어 붙이는 시간
const DAY = 86400000;

function dayDiff(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / DAY);
}
function whenText(d) {
  if (d === 0) return '오늘';
  if (d === 1) return '내일';
  if (d === -1) return '어제';
  return d > 0 ? `${d}일 뒤` : `${-d}일 전`;
}
function dateText(dt) {
  return `${dt.getMonth() + 1}월 ${dt.getDate()}일`;
}

// 오늘 기준으로 가까운 실제 우주 소식들 (지난 1일 ~ 앞으로 days 일)
export function upcomingSkyEvents(now = new Date(), days = 60) {
  const out = [];
  for (const [iso, ev, title, desc] of REAL_EVENTS) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const diff = dayDiff(now, dt);
    if (diff >= -1 && diff <= days) out.push({ diff, date: dt, event: ev, title, desc });
  }
  for (const [md, name] of SHOWERS) {
    const [m, d] = md.split('-').map(Number);
    for (const y of [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]) {
      const dt = new Date(y, m - 1, d);
      const diff = dayDiff(now, dt);
      if (diff >= -1 && diff <= days) out.push({ diff, date: dt, event: 'comet', title: `☄️ ${name}`, desc: SHOWER_NOTE });
    }
  }
  return out.sort((a, b) => a.diff - b.diff);
}

export function createSpaceTour({ camera, controls, state, bodyEntries, eventsController, prepare, resetOverviewCamera, setAsteroidsHidden }) {
  const root = document.createElement('div');
  root.id = 'space-tour';
  root.className = 'space-tour';
  root.innerHTML = `
    <div class="space-tour-title"><strong></strong><span></span></div>
    <div class="space-tour-card"><p></p></div>
    <div class="space-tour-news"></div>
    <button type="button" class="space-tour-exit">✕ 여행 끝내기</button>`;
  document.body.appendChild(root);
  const titleEl = root.querySelector('.space-tour-title');
  const cardEl = root.querySelector('.space-tour-card');
  const newsEl = root.querySelector('.space-tour-news');
  root.querySelector('.space-tour-exit').addEventListener('click', () => stop());
  const uiToggle = createTourUiToggle(root, 'space-ui-hidden');

  let active = false;
  let steps = [];
  let idx = -1;
  let step = null;
  let t = 0;
  let loopNo = 0;
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  let saved = null;
  let cardTimer = null;
  const fromPos = new THREE.Vector3();
  const focus = new THREE.Vector3();
  // 버튼 안내 문구(재생 버튼·화면 돌리기)는 순회 모드에선 뺌
  const cleanDesc = (s) => s.replace(/\s*\([^)]*(화면|자유)[^)]*\)|\s*재생 버튼을 누르면[^.!]*[.!]?|\s*"[^"]*"을 눌러보세요!?/g, '').trim();
  const fromTarget = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();

  // 제목·설명은 카메라가 다 옮겨 간 뒤에 띄움: 장면 시작 땐 숨기고 글만 준비해 두었다가 도착하면 revealCaption()
  let pending = null;
  let safeFrac = 0.6; // 화면 가운데에서 제목 아래·설명 위까지 남는 높이 (반높이 대비 비율)
  let swapT = null;
  let curLines = [];
  let shown = null;
  // 장면 도중 카메라가 다시 크게 옮겨 갈 때(땅 → 우주): 글을 잠깐 내렸다가 도착하면 다시 띄움
  function holdCaption() {
    if (!shown) return;
    const p = cardEl.querySelector('p').textContent;
    const lines = cardEl.classList.contains('show') && p ? [p] : [];
    hideCaption();
    pending = { ...shown, lines };
    curLines = lines;
    shown = null;
  }
  window.addEventListener('resize', () => {
    if (active && !pending) measureSafe(curLines);
  });
  let lastCardH = 0;
  function hideCaption() {
    clearTimeout(titleEl._t);
    clearTimeout(cardTimer);
    titleEl.classList.remove('show');
    cardEl.classList.remove('show');
  }
  function setCaption(main, sub, lines) {
    hideCaption();
    pending = { main, sub, lines };
    curLines = lines;
    shown = null;
    // 앞 장면 글자가 사라지는 동안(1.4초)은 그대로 두고, 그 뒤에 새 글을 넣어 크기를 잼 (화면엔 안 보임)
    clearTimeout(swapT);
    // TV: 카메라가 날아가는 도중에 글자 크기를 재면 멈칫해서, 앞 카드 높이로 어림한 값을 그대로 씀
    if (!LITE) swapT = setTimeout(() => {
      if (pending && pending.main === main) {
        fillTitle(main, sub);
        measureSafe(lines);
      }
    }, 1500);
    fillTitle(null);
    measureSafe(lines, true);
  }
  function fillTitle(main, sub) {
    if (main == null) return;
    if (LITE && titleEl.querySelector('strong').textContent === main && titleEl.querySelector('span').textContent === (sub || '')) return; // 이미 재 둔 제목
    titleEl.querySelector('strong').textContent = main;
    fitOneLine(titleEl.querySelector('strong'));
    const subEl = titleEl.querySelector('span');
    subEl.textContent = sub || '';
    subEl.hidden = !sub; // 설명이 없으면 빈 줄도 안 남게
  }
  // 제목 아래 끝 ~ 설명 카드 위 끝 사이에 대상이 들어가도록, 그 사이 높이를 잼
  function measureSafe(lines, guess = false) {
    const H = window.innerHeight || 1;
    let titleBottom;
    if (guess) {
      // 아직 앞 장면 글자가 남아 있을 때: 제목 한 줄 + 설명 한 줄 높이로 어림
      const fs = Math.min(58, Math.max(28, window.innerWidth * 0.05));
      const ss = Math.min(22, Math.max(15, window.innerWidth * 0.02));
      titleBottom = H * 0.12 + fs * 1.25 + (pending?.sub ? ss * 1.5 + 6 : 0);
    } else {
      titleBottom = titleEl.getBoundingClientRect().bottom - 10; // .show 전엔 10px 아래로 내려가 있음
    }
    const p = cardEl.querySelector('p');
    const keep = p.textContent;
    let cardH = 0;
    if (LITE && guess) cardH = lines?.length ? lastCardH || H * 0.16 : 0;
    else
      for (const l of lines || []) {
        p.textContent = l;
        cardH = Math.max(cardH, cardEl.offsetHeight);
      }
    if (cardEl.classList.contains('show')) p.textContent = keep;
    const cardTop = cardH ? H * 0.93 - cardH : H;
    const gap = H * 0.025; // 글자와 대상 사이 여유
    const half = Math.min(H / 2 - titleBottom - gap, cardTop - gap - H / 2);
    safeFrac = THREE.MathUtils.clamp(half / (H / 2), 0.3, 0.92);
  }
  function revealCaption() {
    if (!pending) return;
    const { main, sub, lines } = pending;
    pending = null;
    shown = { main, sub };
    clearTimeout(swapT);
    fillTitle(main, sub);
    titleEl._t = setTimeout(() => titleEl.classList.add('show'), 60);
    setCard(lines, 1600);
  }
  function setCard(lines, delay = 2600) {
    clearTimeout(cardTimer);
    cardEl.classList.remove('show');
    let k = 0;
    const next = () => {
      if (!active || k >= lines.length) return;
      cardEl.querySelector('p').textContent = lines[k++];
      cardEl.classList.add('show');
      if (LITE) setTimeout(() => (lastCardH = Math.max(lastCardH, cardEl.offsetHeight)), 1200); // 이미 배치가 끝난 뒤라 가벼움
      cardTimer = setTimeout(() => {
        cardEl.classList.remove('show');
        cardTimer = setTimeout(next, 900);
      }, 9000);
    };
    cardTimer = setTimeout(next, delay);
  }
  function renderNews() {
    const list = upcomingSkyEvents(new Date(), 60).slice(0, 2);
    newsEl.innerHTML = '';
    if (!list.length) return;
    const h = document.createElement('b');
    h.textContent = '🔭 실제 우주 소식';
    newsEl.appendChild(h);
    for (const e of list) {
      const row = document.createElement('div');
      row.textContent = `${e.title} · ${dateText(e.date)} (${whenText(e.diff)})`;
      newsEl.appendChild(row);
    }
  }

  // 한 바퀴에 태양계 천체(해·행성·명왕성·위성)를 모두 한 번씩 소개.
  // 해·행성 순서는 무작위, 위성은 자기 행성 바로 뒤에 이어서. 이벤트도 사이사이 아무 자리에나 무작위로.
  // 잠금이 켜지면 무료로 연 천체·이벤트만
  function buildLoop() {
    const all = [...bodyEntries.values()].map((e) => e.data);
    const primaries = shuffle(all.filter((d) => d.type !== 'moon'));
    let bodies = [];
    for (const d of primaries) {
      bodies.push({ kind: 'planet', id: d.id });
      for (const m of shuffle(all.filter((x) => x.type === 'moon' && x.parentId === d.id))) bodies.push({ kind: 'planet', id: m.id, moon: true });
    }
    bodies = bodies.filter((b) => isOpenPlace('space', b.id));
    // 가까운 실제 현상(오늘~10일 뒤)이 있으면 그 이벤트는 '실제 소식' 판으로 넣음 (자리는 무작위)
    const soon = upcomingSkyEvents(new Date(), 10)[0];
    let events = shuffle(EVENTS).map((ev) => (soon && ev === soon.event ? { kind: 'event', event: ev, real: soon } : { kind: 'event', event: ev }));
    if (soon && !EVENTS.includes(soon.event)) events.push({ kind: 'event', event: soon.event, real: soon });
    events = events.filter((e) => isOpenPlace('space', e.event));
    // 천체 사이 틈(맨 앞 포함) 중에서 이벤트 개수만큼 서로 다른 자리를 무작위로 고름. 위성 줄 한가운데는 피함
    const gaps = [];
    for (let i = 0; i <= bodies.length; i++) if (!(bodies[i] && bodies[i].moon)) gaps.push(i);
    const picks = new Set(shuffle(gaps).slice(0, events.length));
    const list = [{ kind: 'overview' }];
    bodies.forEach((b, i) => {
      if (picks.has(i)) list.push(events.shift());
      list.push(b);
    });
    if (picks.has(bodies.length) && events.length) list.push(events.shift());
    while (events.length) list.push(events.shift());
    return list;
  }

  function bodyPos(id, out) {
    return bodyEntries.get(id).mesh.getWorldPosition(out);
  }
  const scaleV = new THREE.Vector3();
  const moonTmp = new THREE.Vector3();
  const moonAng = new Map();
  function bodyRadius(id) {
    return bodyEntries.get(id).mesh.getWorldScale(scaleV).x;
  }
  // 제목·설명 카드에 가리지 않을 만큼 떨어지는 거리: 위아래는 글자 사이 높이에, 좌우는 화면 폭 안에 들어가게
  function fitDist(r, ringed) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const aV = Math.atan(tanV * safeFrac);
    const aH = Math.atan(tanV * camera.aspect * 0.9);
    const rV = r * (ringed ? 1.3 : 1.04); // 고리는 비스듬히 봐서 위아래로 조금 더 큼
    const rH = r * (ringed ? 2.5 : 1.04);
    return Math.max(rV / Math.sin(aV), rH / Math.sin(aH));
  }
  // 행성 주위를 도는 카메라 자리 (해 쪽에서 비스듬히: 낮과 밤 경계가 보이게)
  function orbitPose(id, time, outPos, outTarget) {
    bodyPos(id, outTarget);
    const r = bodyRadius(id);
    const e = bodyEntries.get(id);
    const ringed = e.data.hasRings;
    const dist = Math.max(r * (id === 'sun' ? 3.6 : ringed ? 6.2 : 4.3) + 0.6, fitDist(r, ringed));
    const sunAng = id === 'sun' ? 0 : Math.atan2(-outTarget.z, -outTarget.x);
    let ang = sunAng + 0.85 + time * 0.02;
    const parentId = e.data.type === 'moon' ? e.data.parentId : null;
    if (parentId && bodyEntries.get(parentId)) {
      // 위성은 자기 행성 바로 옆이라, 아무 데서나 보면 행성이 위성 뒤에 겹치거나 카메라가 행성(대기) 안에 들어가 화면이 덮임.
      // 행성→위성 방향에서 120°쯤 돌린 옆자리에서 보고, 두 자리 중 해 쪽에 가까운 곳을 고름
      // 해 쪽 비스듬한 원래 각도에서 출발해, 행성이 위성 뒤에 겹치거나 카메라가 행성에 너무 가까운 자리만 피해 가장 가까운 각도를 고름
      const pc = bodyPos(parentId, moonTmp);
      const pR = bodyRadius(parentId) * (bodyEntries.get(parentId).data.hasRings ? 2.4 : 1.4);
      const want = sunAng + 0.85;
      const cached = moonAng.get(id);
      const cam = new THREE.Vector3();
      let best = [want, 0.2];
      let bestScore = Infinity;
      // 높이도 바꿔 봄: 위에서 내려다보면 행성이 시선에서 비켜나 해 쪽(밝은 면)에서 볼 수 있음
      const ELS = [[0.2, 0], [0.55, 1.5], [0.9, 3], [-0.45, 2.5]];
      for (let k = -9; k <= 9 && cached === undefined; k++) {
        for (const [elv, elCost] of ELS) {
          const a = want + k * 0.3;
          cam.set(Math.cos(a) * Math.cos(elv) * dist, Math.sin(elv) * dist, Math.sin(a) * Math.cos(elv) * dist).add(outTarget);
          const toMoon = outTarget.clone().sub(cam);
          const toParent = pc.clone().sub(cam);
          const dP = toParent.length();
          const sep = toMoon.angleTo(toParent) - Math.asin(Math.min(1, pR / dP)); // 시선과 행성 가장자리 사이 각
          let score = Math.abs(k) + elCost;
          if (dP < pR + 0.4) score += 100;
          if (sep < 0.45) score += 50; // 화면 가운데 근처에 행성이 겹침
          if (score < bestScore) { bestScore = score; best = [a, elv]; }
        }
      }
      if (cached === undefined) moonAng.set(id, [best[0] - sunAng, best[1]]); // 장면마다 한 번만 골라 카메라가 튀지 않게 (해 방향 기준 각)
      ang = sunAng + moonAng.get(id)[0] + Math.sin(time * 0.03) * 0.14;
    }
    const el = parentId && moonAng.has(id) ? moonAng.get(id)[1] : ringed ? 0.36 : 0.2;
    outPos.set(Math.cos(ang) * Math.cos(el) * dist, Math.sin(el) * dist, Math.sin(ang) * Math.cos(el) * dist).add(outTarget);
    if (parentId && bodyEntries.get(parentId)) {
      // 그래도 행성에 너무 가까우면(대기·고리 포함) 행성 바깥쪽으로 밀어냄
      const pc = bodyPos(parentId, moonTmp);
      const minD = bodyRadius(parentId) * (bodyEntries.get(parentId).data.hasRings ? 2.4 : 1.4) + 0.4;
      const off = outPos.clone().sub(pc);
      if (off.length() < minD) outPos.copy(pc).addScaledVector(off.normalize(), minD);
    }
  }
  const ease = (x) => {
    const c = Math.max(0, Math.min(1, x));
    return c * c * c * (c * (c * 6 - 15) + 10);
  }; // 출발·도착 가속도 0으로 부담 없이 부드럽게 이동
  // 지구에서 해·달 쪽을 볼 때 수성·금성이 겹쳐 검은 원처럼 보이지 않게 비켜 둠
  function clearSkyForEclipse() {
    const earth = bodyPos('earth', new THREE.Vector3());
    const toSun = earth.clone().negate().normalize();
    for (const id of ['mercury', 'venus']) {
      const e = bodyEntries.get(id);
      if (!e) continue;
      for (let i = 0; i < 4; i++) {
        const dir = bodyPos(id, new THREE.Vector3()).sub(earth).normalize();
        if (dir.dot(toSun) < Math.cos(THREE.MathUtils.degToRad(45))) break;
        e.angle += Math.PI / 2;
        const dist = e.data.kidDistance;
        const ecc = e.data.eccentricity || 0;
        e.orbitGroup.position.set((Math.cos(e.angle) - ecc) * dist, 0, Math.sin(e.angle) * dist * Math.sqrt(1 - ecc * ecc));
        e.orbitGroup.updateMatrixWorld(true);
      }
    }
  }

  function beginStep() {
    idx++;
    if (idx >= steps.length) {
      loopNo++;
      steps = buildLoop();
      idx = 0;
    }
    step = steps[idx];
    t = 0;
    moonAng.clear();
    // 화성·목성(과 그 위성)을 볼 땐 카메라가 소행성대 근처에 서서 큰 바위가 화면을 가리므로 그동안만 소행성을 숨김
    const nearBelt = (id) => {
      const d = bodyEntries.get(id)?.data;
      return id === 'mars' || id === 'jupiter' || (d && (d.parentId === 'mars' || d.parentId === 'jupiter'));
    };
    setAsteroidsHidden?.(step.kind === 'planet' && nearBelt(step.id));
    fromPos.copy(camera.position);
    fromTarget.copy(controls.target);
    if (step.kind === 'overview') {
      state.isPlaying = true;
      state.speedMultiplier = 0.25;
      setCaption('🌌 우리 태양계 여행', '', []);
      step.dur = 22;
    } else if (step.kind === 'planet') {
      state.isPlaying = true;
      state.speedMultiplier = 0.04;
      const d = bodyEntries.get(step.id).data;
      setCaption(`${d.emoji} ${d.name}`, d.nickname || '', [d.desc, d.fact].filter(Boolean));
      step.dur = step.moon ? MOON_TIME : PLANET_TIME;
    } else {
      const cfg = EVENT_TIME[step.event];
      step.dur = cfg.dur;
      step.cfg = cfg;
      eventsController.setTourCamera?.(true);
      eventsController.startEvent(step.event);
      step.blendT = cfg.ground ? -1 : 0; // 땅에서 보는 장면은 그대로 시작
      if (step.event.endsWith('eclipse')) clearSkyForEclipse();
      if (!cfg.ground) eventsController.setEarthViewpoint(false);
      if (cfg.speed) state.speedMultiplier = cfg.speed;
      const title = document.getElementById('event-title')?.textContent || '';
      const desc = document.getElementById('event-desc')?.textContent || '';
      if (step.real) {
        const r = step.real;
        setCaption(`${r.title}`, `${dateText(r.date)} (${whenText(r.diff)}) 실제로 일어나요`, [r.desc, desc].filter(Boolean));
      } else {
        setCaption(title, '', [cleanDesc(desc)].filter(Boolean));
      }
      step.lastDesc = desc;
    }
  }

  function endStep() {
    if (step && step.kind === 'event') {
      // 이벤트를 끝내면 카메라가 제자리로 튀므로, 보던 자리에서 다음 곳으로 이어서 날아가게 되돌려 둠
      tmp.copy(camera.position);
      tmp2.copy(controls.target);
      eventsController.exitEvent();
      eventsController.setTourCamera?.(false);
      camera.position.copy(tmp);
      controls.target.copy(tmp2);
    }
  }

  function update(dt) {
    if (!active || !step) return;
    const sDt = Math.min(dt, 0.06);
    uiToggle.update(sDt);
    // 다른 화면(바다·도시·지구본)으로 넘어가면 순회는 조용히 끝냄
    if (state.oceanMode || state.cityMode || state.earthGlobeMode || state.earthSkyMode) return stop(true);
    t += sDt;
    if (step.kind === 'overview') {
      // 태양계 전체를 높이서 천천히 빙 돌기
      const a = 0.6 + t * 0.03;
      tmp.set(Math.sin(a) * 140, 70, Math.cos(a) * 140);
      const k = ease(Math.min(1, t / FLY_TIME));
      camera.position.lerpVectors(fromPos, tmp, k);
      controls.target.lerpVectors(fromTarget, tmp2.set(0, 0, 0), k);
      if (k >= 1) revealCaption();
    } else if (step.kind === 'planet') {
      orbitPose(step.id, t, tmp, tmp2);
      const k = ease(Math.min(1, t / FLY_TIME));
      camera.position.lerpVectors(fromPos, tmp, k);
      // 곧장 날아가면 태양 속을 지나가서 화면이 온통 주황이 됨: 태양에서 떨어진 거리를 유지하며 돌아가기
      const rWant = THREE.MathUtils.lerp(fromPos.length(), tmp.length(), k) * 0.92;
      if (k < 1 && camera.position.length() < rWant) camera.position.setLength(rWant);
      controls.target.lerpVectors(fromTarget, tmp2, k);
      if (k >= 1) revealCaption();
    } else {
      const cfg = step.cfg;
      if (cfg.playAt && t >= cfg.playAt && !step.played) {
        step.played = true;
        state.isPlaying = true; // 멈춘 장면도 천천히 움직이게
        if (cfg.playSpeed) state.speedMultiplier = cfg.playSpeed;
      }
      if (cfg.ground && !step.lifted && t >= cfg.ground) {
        step.lifted = true;
        fromPos.copy(camera.position);
        fromTarget.copy(controls.target);
        eventsController.setEarthViewpoint(false); // 땅에서 본 다음 우주에서 보기
        holdCaption();
        step.blendT = 0;
        step.vPos = null;
      }
      if (!cfg.ground || step.lifted) {
        // 이벤트가 잡아 준 카메라 자리(vPos)를 따로 움직이고, 화면에는 앞 장면에서 그 자리로 천천히 옮겨 가며 보여 줌
        if (step.blendT >= 0) {
          if (!step.vPos) {
            step.vPos = camera.position.clone();
            step.vTgt = controls.target.clone();
          }
          camera.position.copy(step.vPos);
          controls.target.copy(step.vTgt);
        }
        // 이벤트 카메라 둘레를 아주 천천히 돌기 (움직이는 것은 따라가기)
        tmp.copy(camera.position).sub(controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, sDt * 0.018);
        if (cfg.followBody) {
          bodyPos(cfg.followBody, focus);
          if (step.lastFocus) controls.target.add(tmp2.copy(focus).sub(step.lastFocus)); // 지구가 움직인 만큼 같이 이동
          step.lastFocus = (step.lastFocus || new THREE.Vector3()).copy(focus);
          // 지구가 화면을 꽉 채우면 제목·설명이 지구를 덮으니, 글자 사이에 들어갈 만큼 천천히 물러남
          const need = fitDist(bodyRadius(cfg.followBody), false);
          if (tmp.length() < need) tmp.setLength(THREE.MathUtils.lerp(tmp.length(), need, 1 - Math.exp(-sDt * 0.8)));
        } else if (cfg.follow && eventsController.getFocus?.(focus)) {
          if (cfg.focusMix) focus.multiplyScalar(cfg.focusMix); // 해(원점) 쪽으로 당긴 지점을 봄
          const want = cfg.follow + (cfg.followScale ? focus.length() * cfg.followScale : 0);
          tmp.setLength(THREE.MathUtils.lerp(tmp.length(), want, 1 - Math.exp(-sDt * 0.55)));
          // 빠르게 나는 탐사선(보이저)도 화면 가운데에 붙어 있게: 움직인 만큼 먼저 같이 옮기고 남은 차이만 부드럽게
          if (step.lastFocus && focus.distanceTo(step.lastFocus) < 20) controls.target.add(tmp2.copy(focus).sub(step.lastFocus));
          step.lastFocus = (step.lastFocus || new THREE.Vector3()).copy(focus);
          controls.target.lerp(focus, 1 - Math.exp(-sDt * 1.4));
        }
        camera.position.copy(controls.target).add(tmp);
        if (cfg.focusMix && camera.position.length() < 18) camera.position.setLength(18); // 혜성 따라가다 태양 속으로 들어가지 않게
        if (step.blendT >= 0) {
          step.vPos.copy(camera.position);
          step.vTgt.copy(controls.target);
          step.blendT += sDt;
          const k = ease(Math.min(1, step.blendT / BLEND_TIME));
          camera.position.lerpVectors(fromPos, step.vPos, k);
          const rWant = THREE.MathUtils.lerp(fromPos.length(), step.vPos.length(), k) * 0.92; // 태양 속을 지나가지 않게
          if (k < 1 && camera.position.length() < rWant) camera.position.setLength(rWant);
          controls.target.lerpVectors(fromTarget, step.vTgt, k);
          if (k >= 1) step.blendT = -1;
        }
      }
      // 카메라가 이벤트 자리에 닿으면 (땅에서 보는 장면은 바로 잘라 붙으니 잠깐 뒤에) 제목·설명
      if (step.blendT < 0 && (step.lifted || !cfg.ground || t > 1.2)) revealCaption();
      // 이벤트 설명이 단계별로 바뀌면 자막도 바꿈
      const live = document.getElementById('event-desc')?.textContent || '';
      if (!step.real && !pending && live && live !== step.lastDesc && t > 3) {
        step.lastDesc = live;
        clearTimeout(cardTimer);
        cardEl.querySelector('p').textContent = cleanDesc(live);
        cardEl.classList.add('show');
      }
      if (cfg.progress && t > 8) {
        const w = parseFloat(document.getElementById('event-progress-bar')?.style.width || '0');
        if (w >= 99.5) {
          if (!step.doneAt) step.doneAt = t;
          if (t - step.doneAt > (cfg.linger || 5)) step.dur = t; // 도착한 뒤 조금 더 보여 주기
        }
      }
      if (!eventsController.isActive()) step.dur = t; // 이벤트가 스스로 끝났을 때
    }
    if (t >= step.dur) {
      endStep();
      beginStep();
    }
  }

  function start() {
    if (active) return;
    prepare?.();
    active = true;
    saved = { isPlaying: state.isPlaying, speed: state.speedMultiplier, realTime: state.realTimeMode, stars: state.showConstellations, orbits: state.showOrbits };
    if (state.showConstellations) document.getElementById('btn-toggle-constellations')?.click(); // 별자리 선이 행성 위로 지나가지 않게
    if (state.showOrbits) document.getElementById('btn-toggle-orbits')?.click(); // 궤도선도 순회 중엔 숨김 (끝나면 원래대로)
    state.realTimeMode = false;
    if (state.scaleMode !== 'kid') document.getElementById('btn-scale-kid')?.click();
    document.body.classList.add('space-show');
    uiToggle.start();
    renderNews();
    steps = buildLoop();
    idx = -1;
    loopNo = 0;
    beginStep();
    window.dispatchEvent(new CustomEvent('solar:state-change'));
  }

  function stop(quiet = false) {
    if (!active) return;
    active = false;
    uiToggle.stop();
    if (step && step.kind === 'event') eventsController.exitEvent();
    eventsController.setTourCamera?.(false);
    step = null;
    pending = null;
    shown = null;
    clearTimeout(swapT);
    hideCaption();
    document.body.classList.remove('space-show');
    setAsteroidsHidden?.(false);
    state.isPlaying = saved.isPlaying;
    state.speedMultiplier = saved.speed;
    state.realTimeMode = saved.realTime;
    if (saved.stars && !state.showConstellations) document.getElementById('btn-toggle-constellations')?.click();
    if (saved.orbits && !state.showOrbits) document.getElementById('btn-toggle-orbits')?.click();
    if (!quiet) resetOverviewCamera();
    window.dispatchEvent(new CustomEvent('solar:state-change'));
  }

  return { start, stop, update, isActive: () => active, toggle: () => (active ? stop() : start()) };
}
