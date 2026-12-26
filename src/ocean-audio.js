// 바닷속 소리: 소리 파일 없이 Web Audio 로 그 자리에서 만들어 냄
//  - 바다 배경음: 먹먹하게 울리는 낮은 웅웅거림 + 수면 가까이 파도 쓸리는 소리 (깊을수록 더 낮고 조용)
//  - 다이버 호흡: 레귤레이터로 '쉬익' 들이쉬고, 내쉴 때 '보글보글' (화면의 공기방울과 같은 때)
//  - 산호초의 딱총새우 '타닥타닥', 헤엄칠 때 물 가르는 소리
//  - 생물: 돌고래 휘파람·딸깍 소리, 혹등고래 노래, 바다사자 울음, 비늘돔이 산호 갉는 소리
// 브라우저는 사용자가 화면을 누르거나 키를 눌러야 소리를 낼 수 있어서 그때 켜짐.

const PREF_KEY = 'solar-ocean-sound';
const REEF_CRACKLE = { reef: 26, maldives: 22, kerama: 22, redsea: 22, hawaii: 16, galapagos: 12, jeju: 8, dokdo: 6, kelp: 5, antarctica: 0.6, hangang: 0.3, nile: 0.5, amazon: 1.2 }; // 강에는 딱총새우가 거의 없음

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createOceanAudio() {
  let ctx = null;
  let enabled = readPref();
  let running = false; // 바다에 들어가 있음
  let siteId = null;
  let nodes = null;
  let creatureTimers = {};
  const listeners = new Set();

  function readPref() {
    try {
      return localStorage.getItem(PREF_KEY) !== 'off';
    } catch {
      return true;
    }
  }

  function noiseBuffer(seconds, brown = false) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return buf;
  }

  // 물속 공간의 울림(잔향): 짧게 흩어지는 소음으로 만든 임펄스
  function impulse(seconds, decay) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function loop(buf, rate = 1) {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.loopStart = Math.random() * (buf.duration - 0.5);
    s.playbackRate.value = rate;
    return s;
  }

  function filter(type, freq, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  function gain(v = 0) {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }

  function chain(...list) {
    for (let i = 0; i < list.length - 1; i++) list[i].connect(list[i + 1]);
    return list[list.length - 1];
  }

  function build() {
    const n = {};
    n.white = noiseBuffer(4);
    n.brown = noiseBuffer(6, true);
    n.master = gain(0);
    n.master.connect(ctx.destination);
    // 몸 밖에서 오는 소리는 물이 높은 소리를 먹어서 먹먹하게
    n.muffle = filter('lowpass', 1800, 0.5);
    n.muffle.connect(n.master);
    n.reverb = ctx.createConvolver();
    n.reverb.buffer = impulse(2.8, 2.6);
    n.wet = gain(0.5);
    chain(n.reverb, n.wet, n.muffle);
    n.world = gain(1); // 바깥 소리 모음 → 먹먹함 + 울림
    n.world.connect(n.muffle);
    n.world.connect(n.reverb);
    // 마스크 안의 호흡은 먹먹함 없이 가깝게
    n.breath = gain(1);
    n.breath.connect(n.master);

    // 배경 웅웅거림 (낮은 소음 + 천천히 밀려왔다 빠지는 너울)
    const bed = loop(n.brown, 0.6);
    n.bedGain = gain(0.55);
    chain(bed, filter('lowpass', 260, 0.4), n.bedGain, n.world);
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.07;
    const swellK = gain(0.2);
    chain(swell, swellK, n.bedGain.gain);
    const rumble = loop(n.brown, 0.35);
    n.rumbleGain = gain(0.6);
    chain(rumble, filter('lowpass', 80, 0.5), n.rumbleGain, n.master);
    // 수면 가까이: 파도가 쓸려 가는 쏴아 소리
    const wash = loop(n.white);
    n.washGain = gain(0);
    chain(wash, filter('bandpass', 700, 0.4), filter('lowpass', 1400, 0.5), n.washGain, n.world);
    const waves = ctx.createOscillator();
    waves.frequency.value = 0.13;
    n.washLfo = gain(0);
    chain(waves, n.washLfo, n.washGain.gain);
    // 헤엄칠 때 물 가르는 소리
    const swim = loop(n.white);
    n.swimFilter = filter('bandpass', 320, 0.9);
    n.swimGain = gain(0);
    chain(swim, n.swimFilter, n.swimGain, n.breath);
    // 비: 수면을 두드리는 쏴아 소리 (물속에서는 먹먹하게, 물 밖에서는 또렷하게)
    const rain = loop(n.white, 0.9);
    n.rainGain = gain(0);
    chain(rain, filter('highpass', 900, 0.5), filter('lowpass', 6000, 0.5), n.rainGain, n.world);
    for (const s of [bed, rumble, wash, swim, swell, waves, rain]) s.start();
    return n;
  }

  // ---------- 짧은 소리들 ----------
  function burst(t, dur, { gainV = 0.05, hp = 2500, lp = 12000, pan = 0, dest = null, rate = 1 } = {}) {
    const s = ctx.createBufferSource();
    s.buffer = nodes.white;
    s.playbackRate.value = rate;
    const g = gain(0);
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    chain(s, filter('highpass', hp, 0.6), filter('lowpass', lp, 0.6), g, p, dest || nodes.world);
    g.gain.setValueAtTime(gainV, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.start(t, Math.random() * 3, dur + 0.02);
  }

  function inhale() {
    if (!live()) return;
    const t = ctx.currentTime;
    // 레귤레이터 밸브가 열리는 딸깍 + 쉬이익
    burst(t, 0.04, { gainV: 0.08, hp: 1500, lp: 6000, dest: nodes.breath });
    const s = loop(nodes.white);
    const g = gain(0);
    chain(s, filter('bandpass', 2200, 0.7), filter('peaking', 4800, 1), g, nodes.breath);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.25);
    g.gain.linearRampToValueAtTime(0.07, t + 0.9);
    g.gain.linearRampToValueAtTime(0, t + 1.25);
    s.start(t);
    s.stop(t + 1.3);
  }

  function bubble(t, f0, amp, pan, dest) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    const g = gain(0);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    chain(o, g, p, dest);
    const dur = rand(0.03, 0.08);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * rand(1.5, 2.3), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // 화면을 톡 쳤을 때: 짧고 또랑또랑한 보글보글
  function burst(pan = 0) {
    if (!live()) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 16; i++) {
      bubble(t + Math.pow(Math.random(), 1.8) * 0.6, rand(420, 1300), rand(0.03, 0.08), clampPan(pan + rand(-0.25, 0.25)), nodes.breath);
    }
  }
  const clampPan = (v) => Math.max(-1, Math.min(1, v));

  function exhale() {
    if (!live()) return;
    const t = ctx.currentTime;
    // 보글보글: 작은 거품이 하나씩 터지듯 올라가는 소리 (앞쪽이 더 촘촘)
    for (let i = 0; i < 34; i++) {
      const at = t + Math.pow(Math.random(), 1.6) * 1.4;
      bubble(at, rand(260, 900), rand(0.04, 0.12), rand(-0.6, 0.6), nodes.breath);
    }
    // 우르르 꿀렁이는 낮은 소리
    const s = loop(nodes.brown, 1.4);
    const g = gain(0);
    const am = ctx.createOscillator();
    am.frequency.value = rand(14, 20);
    const amK = gain(0.12);
    chain(am, amK, g.gain);
    chain(s, filter('lowpass', 520, 0.8), g, nodes.breath);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.08);
    g.gain.linearRampToValueAtTime(0.12, t + 0.8);
    g.gain.linearRampToValueAtTime(0, t + 1.35);
    s.start(t);
    am.start(t);
    s.stop(t + 1.4);
    am.stop(t + 1.4);
  }

  // 돌고래 휘파람: 올라갔다 내려오는 높은 소리 + 떨림
  function dolphinWhistle(pan, vol) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibK = gain(rand(60, 160));
    vib.frequency.value = rand(8, 14);
    chain(vib, vibK, o.frequency);
    const g = gain(0);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    chain(o, g, p, nodes.world);
    const dur = rand(0.5, 1.1);
    const a = rand(2600, 4200);
    const peak = rand(5200, 7800);
    const curve = new Float32Array(16).map((_, i) => {
      const x = i / 15;
      return a + (peak - a) * Math.sin(Math.PI * Math.pow(x, rand(0.6, 0.9)));
    });
    o.frequency.setValueCurveAtTime(curve, t, dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05 * vol, t + 0.05);
    g.gain.setValueAtTime(0.05 * vol, t + dur - 0.1);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.05);
    vib.stop(t + dur + 0.05);
  }

  // 돌고래 딸깍 소리: 점점 빨라지는 딸깍딸깍
  function dolphinClicks(pan, vol) {
    let t = ctx.currentTime;
    let gap = rand(0.05, 0.09);
    const n = Math.floor(rand(10, 26));
    for (let i = 0; i < n; i++) {
      burst(t, 0.006, { gainV: 0.12 * vol, hp: 2500, lp: 9000, pan });
      t += gap;
      gap = Math.max(0.012, gap * 0.9);
    }
  }

  // 혹등고래 노래: 낮게 울다가 휙 올라가는 소리, 아주 멀리서 크게 울림
  function whaleSong(pan, vol) {
    const t = ctx.currentTime;
    const phrases = Math.floor(rand(2, 4));
    let at = t;
    for (let k = 0; k < phrases; k++) {
      const dur = rand(1.4, 3.2);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      const g = gain(0);
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      const form = filter('bandpass', rand(500, 900), 3);
      const mix = gain(1);
      chain(o, filter('lowpass', 1200, 0.7), form, mix);
      o2.connect(mix);
      chain(mix, g, p, nodes.world);
      const kind = Math.random();
      const f0 = kind < 0.5 ? rand(140, 220) : rand(280, 380);
      const f1 = kind < 0.5 ? f0 * rand(0.6, 0.8) : f0 * rand(1.6, 2.2);
      for (const osc of [o, o2]) {
        osc.frequency.setValueAtTime(f0, at);
        osc.frequency.exponentialRampToValueAtTime(f1, at + dur);
      }
      form.frequency.setValueAtTime(rand(400, 700), at);
      form.frequency.linearRampToValueAtTime(rand(700, 1300), at + dur);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.07 * vol, at + dur * 0.3);
      g.gain.linearRampToValueAtTime(0, at + dur);
      o.start(at);
      o2.start(at);
      o.stop(at + dur + 0.05);
      o2.stop(at + dur + 0.05);
      at += dur + rand(0.4, 1.4);
    }
  }

  // 바다사자: 짧게 끊어지는 '억억' 울음
  function seaLionBark(pan, vol) {
    let t = ctx.currentTime;
    const n = Math.floor(rand(2, 5));
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const g = gain(0);
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      chain(o, filter('bandpass', 520, 0.8), g, p, nodes.world);
      const f = rand(180, 260);
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.75, t + 0.18);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.32 * vol, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.start(t);
      o.stop(t + 0.22);
      t += rand(0.25, 0.4);
    }
  }

  // 비늘돔이 산호를 갉아먹는 '아작' 소리
  function crunch(pan, vol) {
    let t = ctx.currentTime;
    for (let i = 0; i < Math.floor(rand(3, 6)); i++) {
      burst(t, rand(0.02, 0.05), { gainV: 0.1 * vol, hp: 900, lp: 4000, pan, rate: 0.7 });
      t += rand(0.06, 0.16);
    }
  }

  // ---------- 특별한 순간 소리 ----------
  function panner(pan) {
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    return p;
  }

  // 용암: 땅이 낮게 우르릉 + 지글지글 끓는 소리, dur 초 동안
  function lavaRumble(pan, vol, { dur = 30 } = {}) {
    const t = ctx.currentTime;
    const s = loop(nodes.brown, 0.5);
    const g = gain(0);
    const am = ctx.createOscillator();
    am.frequency.value = 3.3;
    const amK = gain(0.25 * vol);
    chain(am, amK, g.gain);
    chain(s, filter('lowpass', 110, 0.9), g, panner(pan), nodes.world);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9 * vol, t + 2.5);
    g.gain.setValueAtTime(0.9 * vol, t + dur - 6);
    g.gain.linearRampToValueAtTime(0, t + dur);
    const fizz = loop(nodes.white);
    const fg = gain(0);
    chain(fizz, filter('bandpass', 2600, 0.6), fg, panner(pan), nodes.world);
    fg.gain.setValueAtTime(0, t);
    fg.gain.linearRampToValueAtTime(0.05 * vol, t + 3);
    fg.gain.setValueAtTime(0.05 * vol, t + dur - 6);
    fg.gain.linearRampToValueAtTime(0, t + dur);
    for (const n of [s, am, fizz]) {
      n.start(t);
      n.stop(t + dur + 0.1);
    }
    // 지글지글: 짧게 튀는 소리를 듬성듬성
    for (let at = 1.5; at < dur - 4; at += rand(0.05, 0.35)) burst(t + at, rand(0.004, 0.02), { gainV: rand(0.02, 0.07) * vol, hp: 1800, pan });
  }

  // 새 용암 덩이가 터져 나옴: 쿵 + 거품 한 움큼
  function lavaPop(pan, vol) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = gain(0);
    chain(o, g, panner(pan), nodes.world);
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.5);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.55 * vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.start(t);
    o.stop(t + 0.75);
    for (let i = 0; i < 14; i++) bubble(t + Math.random() * 0.6, rand(180, 600), rand(0.03, 0.08) * vol, pan, nodes.world);
  }

  // 거품 커튼: 수많은 거품이 쏴아 올라가는 소리
  function netBubbles(pan, vol, { dur = 18 } = {}) {
    const t = ctx.currentTime;
    const s = loop(nodes.white);
    const g = gain(0);
    chain(s, filter('bandpass', 900, 0.5), filter('lowpass', 2200, 0.6), g, panner(pan), nodes.world);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.14 * vol, t + 3);
    g.gain.setValueAtTime(0.14 * vol, t + dur - 3);
    g.gain.linearRampToValueAtTime(0, t + dur);
    s.start(t);
    s.stop(t + dur + 0.1);
    for (let at = 0.5; at < dur; at += rand(0.015, 0.06)) bubble(t + at, rand(220, 1100), rand(0.01, 0.05) * vol, clamp(pan + rand(-0.4, 0.4), -1, 1), nodes.world);
  }

  // 사냥 신호: 낮고 굵게 '우-웅' 하고 올라가는 고래 울음
  function whaleCall(pan, vol) {
    const t = ctx.currentTime;
    for (const [f0, f1, d] of [[95, 210, 1.6], [140, 330, 1.2]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const g = gain(0);
      chain(o, filter('lowpass', 900, 1.5), g, panner(pan), nodes.world);
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + d);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.3);
      g.gain.linearRampToValueAtTime(0, t + d);
      o.start(t);
      o.stop(t + d + 0.05);
    }
  }

  // 고래가 솟구쳐 수면을 깸: 쏴아아 + 거품 우르르
  function splash(pan, vol) {
    const t = ctx.currentTime;
    const s = loop(nodes.white);
    const lp = filter('lowpass', 3000, 0.5);
    const g = gain(0);
    chain(s, lp, g, panner(pan), nodes.world);
    lp.frequency.setValueAtTime(3500, t);
    lp.frequency.exponentialRampToValueAtTime(300, t + 2.5);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.4 * vol, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 3);
    s.start(t);
    s.stop(t + 3.1);
    for (let i = 0; i < 70; i++) bubble(t + Math.pow(Math.random(), 1.5) * 2.5, rand(150, 900), rand(0.03, 0.1) * vol, clamp(pan + rand(-0.6, 0.6), -1, 1), nodes.world);
  }

  // 물고기 떼가 한꺼번에 방향을 틀 때 '쏴아'
  function schoolRush(pan, vol) {
    const t = ctx.currentTime;
    const s = loop(nodes.white);
    const bp = filter('bandpass', 700, 0.8);
    const g = gain(0);
    chain(s, bp, g, panner(pan), nodes.world);
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.linearRampToValueAtTime(1400, t + 0.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1 * vol, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    s.start(t);
    s.stop(t + 1);
  }

  // 큰 몸이 훅 지나가는 소리
  function whoosh(pan, vol) {
    const t = ctx.currentTime;
    const s = loop(nodes.brown, 1.2);
    const lp = filter('lowpass', 400, 0.7);
    const g = gain(0);
    chain(s, lp, g, panner(pan), nodes.world);
    lp.frequency.setValueAtTime(250, t);
    lp.frequency.linearRampToValueAtTime(900, t + 0.4);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.4 * vol, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    s.start(t);
    s.stop(t + 1.3);
  }

  // 바닷새가 물에 꽂힘: 퐁 + 거품
  function birdDive(pan, vol) {
    const t = ctx.currentTime;
    burst(t, 0.12, { gainV: 0.2 * vol, hp: 300, lp: 3000, pan });
    const o = ctx.createOscillator();
    const g = gain(0);
    chain(o, g, panner(pan), nodes.world);
    o.frequency.setValueAtTime(900, t);
    o.frequency.exponentialRampToValueAtTime(250, t + 0.12);
    g.gain.setValueAtTime(0.12 * vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.start(t);
    o.stop(t + 0.2);
    for (let i = 0; i < 18; i++) bubble(t + 0.05 + Math.random() * 0.7, rand(300, 1000), rand(0.03, 0.08) * vol, pan, nodes.world);
  }

  // 해녀 숨비소리: 물 위로 올라와 참았던 숨을 '호오이~' 하고 휘파람처럼 내쉬는 소리
  function sumbi(pan, vol) {
    const t = ctx.currentTime;
    const dur = 1.7;
    const o = ctx.createOscillator();
    const g = gain(0);
    const vib = ctx.createOscillator();
    const vibK = gain(18);
    vib.frequency.value = 5.5;
    chain(vib, vibK, o.frequency);
    chain(o, filter('bandpass', 1900, 2.5), g, panner(pan), nodes.world);
    o.type = 'triangle';
    o.frequency.setValueAtTime(1750, t);
    o.frequency.linearRampToValueAtTime(2150, t + 0.35);
    o.frequency.exponentialRampToValueAtTime(1350, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.12);
    g.gain.setValueAtTime(0.16 * vol, t + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // 숨이 새어 나가는 바람 소리
    const air = loop(nodes.white);
    const ag = gain(0);
    chain(air, filter('bandpass', 2300, 0.9), ag, panner(pan), nodes.world);
    ag.gain.setValueAtTime(0, t);
    ag.gain.linearRampToValueAtTime(0.07 * vol, t + 0.1);
    ag.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    for (const n of [o, vib, air]) {
      n.start(t);
      n.stop(t + dur + 0.3);
    }
  }
  // 해달이 배 위 돌에 성게를 두드리는 '콩콩' (두세 번)
  function stoneTap(pan, vol) {
    let t = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      burst(t, 0.03, { gainV: 0.16 * vol, hp: 500, lp: 2600, pan, rate: 0.5 });
      t += rand(0.22, 0.3);
    }
  }

  const EVENT_SOUNDS = {
    sumbi,
    stoneTap,
    lavaRumble,
    lavaPop,
    netBubbles,
    whaleCall,
    splash,
    schoolRush,
    whoosh,
    birdDive,
    whaleSong: (pan, vol) => whaleSong(pan, vol),
    dolphin: (pan, vol) => (Math.random() < 0.5 ? dolphinWhistle(pan, vol) : dolphinClicks(pan, vol)),
    sealion: (pan, vol) => seaLionBark(pan, vol)
  };

  const VOICES = {
    dolphin: { range: 40, every: [2.5, 7], play: (pan, v) => (Math.random() < 0.6 ? dolphinWhistle(pan, v) : dolphinClicks(pan, v)) },
    humpback: { range: 400, every: [9, 20], play: whaleSong, floor: 0.35 },
    sealion: { range: 25, every: [5, 12], play: seaLionBark },
    galapagossealion: { range: 25, every: [5, 12], play: seaLionBark },
    parrotfish: { range: 12, every: [3, 8], play: crunch }
  };

  // ---------- 바깥에서 부르는 것 ----------
  function live() {
    return ctx && nodes && running && enabled && ctx.state === 'running';
  }

  function unlock() {
    if (!running || !enabled) return;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      nodes = build();
    }
    if (ctx.state === 'suspended') ctx.resume();
    nodes.master.gain.cancelScheduledValues(ctx.currentTime);
    nodes.master.gain.setTargetAtTime(0.85, ctx.currentTime, 0.6);
  }

  function fadeOut() {
    if (!ctx || !nodes) return;
    nodes.master.gain.cancelScheduledValues(ctx.currentTime);
    nodes.master.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    const c = ctx;
    setTimeout(() => {
      if (!running || !enabled || document.hidden) c.suspend();
    }, 600);
  }

  function start(id) {
    siteId = id;
    running = true;
    creatureTimers = {};
    unlock(); // 버튼을 눌러 들어온 경우 바로 들림
  }

  function stop() {
    running = false;
    fadeOut();
  }

  function setEnabled(on) {
    enabled = on;
    try {
      localStorage.setItem(PREF_KEY, on ? 'on' : 'off');
    } catch {
      /* 저장 못 해도 이번엔 그대로 */
    }
    if (on) unlock();
    else fadeOut();
    listeners.forEach((fn) => fn(on));
  }

  let crackleDebt = 0;
  // state: { depth, nearSurface(0~1), speed(0~1), kick, creatures: [{ id, dist, pan }] }
  function update(dt, state) {
    if (!live()) return;
    const t = ctx.currentTime;
    const deep = clamp(state.depth / 30, 0, 1);
    const above = state.above ? 1 : 0; // 수면 위로 고개를 내밀면 먹먹함이 걷히고 파도 소리가 커짐
    nodes.muffle.frequency.setTargetAtTime(above ? 9000 : 1900 - deep * 1100, t, above ? 0.15 : 0.5);
    nodes.wet.gain.setTargetAtTime(above ? 0.08 : 0.5, t, 0.3);
    nodes.bedGain.gain.setTargetAtTime(above ? 0.12 : 0.55 - deep * 0.15, t, 0.4);
    nodes.rumbleGain.gain.setTargetAtTime(above ? 0.08 : 0.5 + deep * 0.35, t, 0.4);
    const near = above ? 1.8 : clamp(state.nearSurface, 0, 1);
    nodes.washGain.gain.setTargetAtTime(near * 0.18, t, 0.5);
    nodes.washLfo.gain.setTargetAtTime(near * 0.12, t, 0.5);
    nodes.rainGain.gain.setTargetAtTime((state.rain || 0) * (above ? 0.5 : 0.22 * (1 - deep * 0.6)), t, 0.6);
    // 오리발을 찰 때마다 물이 쓸리는 소리
    const sw = state.speed * (0.5 + 0.5 * Math.max(0, Math.sin(state.kick)));
    nodes.swimGain.gain.setTargetAtTime(sw * 0.16, t, 0.08);
    nodes.swimFilter.frequency.setTargetAtTime(240 + state.speed * 220, t, 0.2);
    // 딱총새우 타닥타닥 (산호초일수록 많음, 깊으면 조금 줄어듦)
    crackleDebt += dt * (REEF_CRACKLE[siteId] ?? 6) * (1 - deep * 0.4) * (above ? 0.1 : 1);
    while (crackleDebt >= 1) {
      crackleDebt -= 1;
      burst(t + Math.random() * Math.min(dt, 0.1), rand(0.002, 0.006), { gainV: rand(0.015, 0.07), hp: rand(2500, 5000), pan: rand(-0.9, 0.9) });
    }
    // 생물 소리: 가까운 종이 있으면 가끔씩
    const nearest = {};
    for (const c of state.creatures) {
      const v = VOICES[c.id];
      if (!v || c.dist > v.range) continue;
      if (!nearest[c.id] || c.dist < nearest[c.id].dist) nearest[c.id] = c;
    }
    for (const [id, c] of Object.entries(nearest)) {
      const v = VOICES[id];
      creatureTimers[id] = (creatureTimers[id] ?? rand(1, v.every[0])) - dt;
      if (creatureTimers[id] > 0) continue;
      creatureTimers[id] = rand(v.every[0], v.every[1]);
      const vol = Math.max(v.floor || 0, 1 - c.dist / v.range);
      v.play(c.pan, vol);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (running && enabled) ctx.resume();
  });
  for (const type of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(type, unlock, { passive: true });

  // 특별한 순간 소리 (ocean-events 가 부름)
  function play(name, pan = 0, vol = 1, extra) {
    if (!live() || !EVENT_SOUNDS[name]) return;
    EVENT_SOUNDS[name](pan, vol, extra);
  }

  return {
    start,
    stop,
    play,
    update,
    inhale,
    exhale,
    burst,
    setEnabled,
    isEnabled: () => enabled,
    onChange: (fn) => listeners.add(fn)
  };
}
