import * as THREE from 'three';

// 살아있는 행동: 생물이 서로에게, 그리고 다이버에게 반응함.
//  - 물고기 떼: 포식자·큰 동물·다이버가 가까이 오면 그 자리가 갈라졌다가 다시 모임 (한 마리씩 피하는 계산은 ocean-models.js buildSchool)
//  - 임무(mission): 평소 길을 잠깐 벗어나 하는 일. greet = 다이버에게 놀러 옴, hunt = 물고기 떼 사이로 돌진, graze = 해초밭에 내려앉아 뜯어 먹음
//  - 겁(shy): 가든일은 모래로, 흰동가리는 말미잘 속으로 숨고, 가시복은 부풂
// ocean.js 가 매 프레임 update → (임무가 있는 생물만) step → sense 순서로 부름.

// 떼가 피하는 거리(m)
const SCARE = {
  reefshark: 3.4, hammerhead: 4.2, dolphin: 3.4, sealion: 3, galapagossealion: 3, penguin: 2.4, barracuda: 3.6, trevally: 3.8,
  grouper: 2, seabass: 2, leopardshark: 2, manta: 3, whaleshark: 5, humpback: 6.5, sunfish: 2.4, turtle: 1.6, eagleray: 2.2,
  gentoo: 2.8, weddellseal: 3, orca: 5, riverotter: 2.6, crocodile: 3, nileperch: 2.8, boto: 3.2, manatee: 2.2, arapaima: 2.6, mandarinfish: 1.4, hippo: 2.6
};
const DIVER_SCARE = 2.3;
const PREY = new Set(['sardine', 'damsel', 'anthias', 'mackerel', 'bluetang', 'butterfly', 'moorishidol', 'squid', 'krill', 'palechub', 'tilapia', 'cardinaltetra', 'piranha']);
const HUNTED = ['sardine', 'damsel', 'anthias', 'mackerel', 'krill', 'palechub', 'tilapia']; // 떼가 커서 갈라지는 모습이 잘 보이는 것만 노림
const HUNTERS = ['reefshark', 'dolphin', 'sealion', 'galapagossealion', 'penguin', 'trevally', 'barracuda', 'gentoo', 'riverotter', 'nileperch'];
// 다이버에게 다가오는 친구: 도는 거리, 빠르기, 처음 한 번 띄우는 말
const GREET = {
  dolphin: { R: 5, v: 1.8, say: ['🐬 돌고래가 놀러 왔어요!', '호기심 많은 돌고래가 다이버 둘레를 빙 돌며 구경해요. 돌고래도 우리가 궁금한가 봐요.'] },
  sealion: { R: 3.2, v: 1.5, say: ['🦭 바다사자가 다가왔어요!', '장난꾸러기 바다사자는 다이버 둘레를 도는 걸 좋아해요.'] },
  galapagossealion: { R: 3.2, v: 1.5, say: ['🦭 바다사자가 다가왔어요!', '갈라파고스 바다사자는 사람을 별로 무서워하지 않아서 가까이 와서 구경해요.'] },
  penguin: { R: 2.8, v: 1.4, say: ['🐧 펭귄이 구경하러 왔어요!', '갈라파고스펭귄이 다이버 둘레를 한 바퀴 돌며 살펴봐요.'] },
  gentoo: { R: 3.6, v: 1.5, say: ['🐧 젠투펭귄이 구경하러 왔어요!', '물 밖에서는 뒤뚱뒤뚱, 물속에서는 날렵한 수영 선수! 젠투펭귄은 펭귄 가운데 헤엄이 가장 빨라요.'] },
  weddellseal: { R: 4.6, v: 1.1, say: ['🦭 웨델물범이 다가왔어요!', '남극 물범은 사람을 거의 무서워하지 않아요. 커다란 눈으로 물끄러미 바라보고 있어요.'] },
  riverotter: { R: 3.2, v: 1.4, say: ['🦦 수달이 놀러 왔어요!', '호기심 많은 수달이 다이버 둘레를 한 바퀴 돌며 구경해요.'] },
  boto: { R: 5, v: 1.5, say: ['🩷 분홍돌고래가 놀러 왔어요!', '아마존강돌고래는 호기심이 많아서 사람 가까이 오기도 해요. 목을 돌려 이쪽을 볼 수도 있어요.'] }
};
const GRAZERS = {
  turtle: { v: 0.9, reach: 0.95, say: ['🐢 거북이 풀을 뜯어요!', '푸른바다거북은 다 자라면 해초와 해조류를 주로 먹어요. 풀밭에 내려앉아 냠냠 뜯는 모습을 봐요.'] },
  marineiguana: { v: 0.6, reach: 0.7, say: ['🦎 이구아나가 밥을 먹어요!', '바다이구아나가 바위에 붙은 해조류를 뜯어 먹어요. 바다에서 밥을 먹는 도마뱀은 바다이구아나뿐이에요.'] }
};
const SHY = { gardeneel: [2.7, 1.5], clownfish: [2.3, 1.2], puffer: [2.2, 1.1], octopus: [4.2, 2.2] }; // [겁내기 시작, 완전히 숨는 거리]

// 가까이 다가가면 한 번 들려주는 이야기: [거리, [제목, 설명]]
const NEAR_SAY = {
  moray: [3.4, ['🦐 곰치 입속에 새우가?!', '빨간 등에 하얀 줄무늬 새우는 청소새우예요. 곰치는 입을 벌리고 가만히 있고, 새우는 이빨 사이 찌꺼기를 먹어요. 서로 돕는 사이라 잡아먹지 않아요.']],
  seahorse: [2.6, ['🌿 꼬리로 꼭 붙잡고 있어요', '해마는 헤엄을 잘 못 쳐서 물살에 떠내려가지 않게 꼬리로 해초를 감고 있어요. 해초가 흔들리면 해마도 함께 흔들흔들!']],
  hippo: [7, ['🦛 하마가 강바닥을 걸어요!', '하마는 몸이 무거워서 물에 둥둥 뜨지 않아요. 그래서 헤엄치는 대신 바닥을 성큼성큼 걸어요. 5분쯤 숨을 참을 수 있어요.']]
};

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = THREE.MathUtils.damp;
const rand = (a, b) => a + Math.random() * (b - a);

// pos: 다이버 위치(살아 있는 Vector3), floorY(x, z), say(제목, 설명), spotlight(생물, 초): 자동 구경 중이면 카메라가 봐 줌
export function createBehavior({ pos, floorY, say, spotlight }) {
  let creatures = [];
  let spots = [];
  let told = new Set();
  let greetT = 0;
  let huntT = 0;
  let grazeT = 0;
  const v = new THREE.Vector3();

  function reset(list, grazeSpots, newDive = true) {
    creatures = list;
    spots = grazeSpots;
    if (newDive) told = new Set();
    greetT = rand(14, 24);
    huntT = rand(30, 45);
    grazeT = rand(8, 16);
  }

  const at = (c) => c.model.group.position;
  const free = (c) => c.place.r > 0 && !c.mission && !c.off;
  function tellOnce(key, [title, text]) {
    if (told.has(key)) return false;
    told.add(key);
    say(title, text);
    return true;
  }

  function begin(c, mission) {
    const p = at(c);
    c.off = null;
    c.mission = { t: 0, x: p.x, z: p.z, y: p.y, heading: c.model.group.rotation.y, turn: c.yawV || 0, speed: Math.max(c.place.speed || 0.5, 0.3), phase: 0, ...mission };
    return c.mission;
  }

  function startGreet(only) {
    const c = creatures
      .filter((o) => GREET[o.id] && (!only || o.id === only) && free(o) && at(o).distanceTo(pos) < 60)
      .sort((a, b) => at(a).distanceTo(pos) - at(b).distanceTo(pos))[0];
    return c ? begin(c, { kind: 'greet', turned: 0, dir: Math.random() < 0.5 ? 1 : -1 }) : null;
  }

  function startHunt() {
    let best = null;
    let bestD = 38;
    for (const prey of creatures) {
      if (!HUNTED.includes(prey.id)) continue;
      const near = at(prey).distanceTo(pos);
      if (near > 38) continue;
      for (const h of creatures) {
        if (!HUNTERS.includes(h.id) || !free(h)) continue;
        const d = at(h).distanceTo(at(prey)) * 0.6 + near;
        if (d < bestD * 1.6 && at(h).distanceTo(at(prey)) < 45) {
          bestD = d / 1.6;
          best = [h, prey];
        }
      }
    }
    return best ? begin(best[0], { kind: 'hunt', prey: best[1], passes: 0 }) : null;
  }

  function startGraze() {
    if (!spots.length) return null;
    const list = creatures.filter((o) => GRAZERS[o.id] && free(o));
    const c = list[Math.floor(Math.random() * list.length)];
    if (!c) return null;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < 60; i++) {
      const s = spots[Math.floor(Math.random() * spots.length)];
      const d = Math.hypot(s.x - at(c).x, s.z - at(c).z);
      const dv = Math.hypot(s.x - pos.x, s.z - pos.z);
      if (d > 34 || dv < 2.5) continue;
      const score = d * 0.5 + dv; // 다이버가 볼 수 있는 가까운 풀밭으로
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best ? begin(c, { kind: 'graze', spot: best, rest: rand(14, 22) }) : null;
  }

  // 🍞 먹이 주기: 뿌린 먹이(food: { p, on, by }) 쪽으로 가까운 물고기들이 몰려와 하나씩 쪼아 먹음
  let food = [];
  const FEED_SAY = ['🍞 물고기들이 먹이를 먹으러 왔어요!', '물고기는 냄새와 옆줄(몸 옆의 물결 감지 기관)로 먹이가 떨어지는 걸 금방 알아채요. 하지만 진짜 바다에서는 먹이를 주면 물고기 건강에 안 좋아서, 여기서만 해 봐요!'];
  function nearestFood(c, x, y, z) {
    let best = null;
    let bd = Infinity;
    for (const f of food) {
      if (!f.on || (f.by && f.by !== c)) continue;
      const d = Math.hypot(f.p.x - x, (f.p.y - y) * 1.5, f.p.z - z);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    if (best) best.by = c;
    return best;
  }
  function startFeed(list, center) {
    food = list;
    const eaters = creatures
      .filter((o) => free(o) && !o.model.school && (o.foot || 0.3) < 1.3 && !(SCARE[o.id] >= 2.4) && !GREET[o.id] && at(o).distanceTo(center) < 28)
      .sort((a, b) => at(a).distanceTo(center) - at(b).distanceTo(center))
      .slice(0, 7);
    for (const c of eaters) begin(c, { kind: 'feed', bites: 0, food: null, wait: rand(0, 1.2) });
    if (eaters.length) tellOnce('feed', FEED_SAY);
    return eaters.length;
  }

  // quiet: 특별한 사건이 벌어지는 중이면 새 임무를 시작하지 않음
  // 빈 물을 톡 치면 터지는 거품: 잠깐 그 자리를 무서워함
  const pokeAt = new THREE.Vector3();
  let pokeT = 0;
  function poke(p) {
    pokeAt.copy(p);
    pokeT = 1.4;
  }

  function update(dt, quiet) {
    pokeT = Math.max(0, pokeT - dt);
    if (quiet) return;
    greetT -= dt;
    huntT -= dt;
    grazeT -= dt;
    const busy = (kind) => creatures.some((c) => c.mission?.kind === kind);
    if (greetT < 0) {
      if (!busy('greet') && !busy('hunt')) startGreet();
      greetT = rand(55, 95);
    }
    if (huntT < 0) {
      if (!busy('hunt') && !busy('greet')) startHunt();
      huntT = rand(45, 80);
    }
    if (grazeT < 0) {
      if (!busy('graze')) startGraze();
      grazeT = rand(35, 60);
    }
  }

  // 임무를 마치고 평소 길로 헤엄쳐 돌아감 (c.home: 멈춰서 기다리는 평소 자리)
  function goHome(c, dt) {
    const m = c.mission;
    const d = Math.hypot(c.home.x - m.x, c.home.z - m.z);
    const cruise = Math.max(0.7, c.place.speed);
    m.t += dt;
    if (d < Math.max(1.2, cruise * 0.7) || m.t > 60) return false;
    m.y = undefined; // 높이는 평소대로
    m.pitch = undefined;
    move(m, c.home.x, c.home.z, cruise, 1.9, dt);
    return true;
  }

  function move(m, gx, gz, speed, turnRate, dt) {
    if (speed > 0.02) {
      const goal = Math.atan2(-(gx - m.x), -(gz - m.z));
      // 회전도 서서히 시작해서 서서히 멈춤 (하던 회전을 이어받음)
      m.turn = THREE.MathUtils.damp(m.turn, THREE.MathUtils.clamp(wrap(goal - m.heading) * 4, -turnRate, turnRate), 9, dt);
      m.heading += m.turn * dt;
    }
    m.speed = damp(m.speed, speed, 2.2, dt);
    // brake: 앞이 바위로 막혀 아직 덜 올라왔으면 느려짐 (ocean.js 가 채움)
    const v = m.speed * (m.brake ?? 1);
    m.x += -Math.sin(m.heading) * v * dt;
    m.z += -Math.cos(m.heading) * v * dt;
  }

  // 임무 중인 생물 한 프레임. m.x·m.z 는 새 자리, m.y 는 가고 싶은 높이, m.pitch 는 고개. 끝나면 false
  function step(c, dt) {
    const m = c.mission;
    if (m.kind === 'home') return goHome(c, dt);
    m.t += dt;
    let gx;
    let gz;
    let speed;
    let turnRate = 1.4;
    m.pitch = undefined;
    if (m.kind === 'greet') {
      const G = GREET[c.id];
      const dx = m.x - pos.x;
      const dz = m.z - pos.z;
      const d = Math.hypot(dx, dz);
      const a = Math.atan2(dz, dx);
      if (d < G.R * 1.5) {
        if (m.phase === 0) {
          m.phase = 1;
          m.a = a;
          spotlight(c, 11, tellOnce(`greet-${c.id}`, G.say));
        }
        m.turned += Math.abs(wrap(a - m.a));
        m.a = a;
        // 너무 가까우면 바깥쪽으로 비켜서 돎
        const lead = d < G.R * 0.85 ? 0.2 : 0.75;
        gx = pos.x + Math.cos(a + m.dir * lead) * G.R * 1.1;
        gz = pos.z + Math.sin(a + m.dir * lead) * G.R * 1.1;
        speed = G.v;
        turnRate = 1.6;
      } else {
        // 다이버를 정면으로 들이받지 않게 도는 원의 옆구리를 향해 옴
        gx = pos.x + Math.cos(a + m.dir * 0.6) * G.R;
        gz = pos.z + Math.sin(a + m.dir * 0.6) * G.R;
        speed = Math.max(c.place.speed, G.v * 1.3);
      }
      m.y = pos.y - 0.2 + Math.sin(m.t * 0.9) * 0.7;
      if (m.turned > Math.PI * 2.1 || m.t > 45) return false;
    } else if (m.kind === 'hunt') {
      const p = at(m.prey);
      const d = Math.hypot(p.x - m.x, p.z - m.z);
      speed = THREE.MathUtils.clamp(c.place.speed * 1.7, 2, 3.6);
      m.y = p.y;
      if (m.phase === 0) {
        gx = p.x;
        gz = p.z;
        turnRate = 2.2;
        if (d < 9 && !m.seen) {
          m.seen = true;
          const said = tellOnce(`hunt-${c.id}`, [`${c.data.emoji} ${c.data.name} 등장! 물고기 떼가 갈라져요`, '무리가 한꺼번에 흩어지면 포식자는 누구를 쫓을지 헷갈려요. 그래서 작은 물고기는 모여 다녀요.']);
          if (at(m.prey).distanceTo(pos) < 24) spotlight(m.prey, 10, said);
        }
        if (d < 1.6) {
          m.phase = 1;
          m.run = 9;
        }
      } else {
        // 떼를 꿰뚫고 곧장 지나갔다가 한 번 더 돌아옴
        gx = m.x - Math.sin(m.heading) * 10;
        gz = m.z - Math.cos(m.heading) * 10;
        m.run -= speed * dt;
        if (m.run < 0) {
          m.phase = 0;
          m.passes += 1;
          if (m.passes >= 2) return false;
        }
      }
      if (m.t > 45) return false;
    } else if (m.kind === 'feed') {
      // 먹이마다 한 마리씩 맡아서, 다 먹거나 세 입 먹으면 돌아감
      if (m.t < m.wait) {
        gx = m.x - Math.sin(m.heading);
        gz = m.z - Math.cos(m.heading);
        speed = c.place.speed || 0.4;
      } else {
        if (!m.food || !m.food.on) {
          m.food = m.bites < 3 ? nearestFood(c, m.x, at(c).y, m.z) : null;
          if (!m.food) return false;
        }
        const f = m.food.p;
        const d = Math.hypot(f.x - m.x, f.z - m.z);
        gx = f.x;
        gz = f.z;
        m.y = f.y;
        speed = THREE.MathUtils.clamp(d * 1.1, 0.1, Math.max(1.1, (c.place.speed || 0.5) * 2));
        turnRate = 2.6;
        if (Math.hypot(d, f.y - at(c).y) < 0.22 + (c.foot || 0.3) * 0.55) {
          m.food.on = false;
          m.food.eaten = true;
          m.food = null;
          m.bites += 1;
          m.pitch = -0.1;
        }
      }
      if (m.t > 28) return false;
    } else {
      const G = GRAZERS[c.id];
      const d = Math.hypot(m.spot.x - m.x, m.spot.z - m.z);
      gx = m.spot.x;
      gz = m.spot.z;
      speed = Math.min(G.v, Math.max(0.12, (d - G.reach) * 0.7)); // 풀 바로 앞에 입이 닿게 미리 느려짐
      const ground = floorY(m.x, m.z);
      m.y = d < 6 ? ground + 0.1 : Math.max(ground + 1.2, at(c).y - 0.4); // 바닥에 닿는 높이는 ocean.js 가 몸 크기에 맞춰 막아 줌
      if (d < G.reach || m.phase === 1) {
        if (m.phase === 0) {
          m.phase = 1;
          if (at(c).distanceTo(pos) < 22) {
            spotlight(c, 10, tellOnce(`graze-${c.id}`, G.say));
          }
        }
        speed = 0;
        m.rest -= dt;
        // 고개를 숙이고 뜯었다가 살짝 들어 씹음
        const bite = Math.max(0, Math.sin(m.t * 2.1)) * (Math.sin(m.t * 0.55) > -0.4 ? 1 : 0.2);
        m.pitch = -0.16 - bite * 0.2;
        if (m.rest < 0) return false;
      }
      if (m.t > 70) return false;
    }
    move(m, gx, gz, speed, turnRate, dt);
    return true;
  }

  // 임무가 끝난 뒤 평소 길과 벌어진 거리(c.off)를 헤엄치는 빠르기로 서서히 줄임
  function settle(c, dt) {
    const len = Math.hypot(c.off.x, c.off.z);
    const cut = Math.max(0.5, c.place.speed * 0.8) * dt;
    if (len <= cut) {
      c.off = null;
      return;
    }
    const k = (len - cut) / len;
    c.off.x *= k;
    c.off.z *= k;
  }

  // 위치가 정해진 뒤: 떼에는 피할 것들을, 겁쟁이에게는 겁난 정도를 알려 줌
  function sense(c, dt) {
    const g = c.model.group;
    const school = c.model.school;
    if (school) {
      const list = school.threats;
      list.length = 0;
      // 멀어서 안 보이는 떼는 계산하지 않음
      if (g.position.distanceTo(pos) < 40) {
        g.updateMatrixWorld();
        const add = (p, r) => {
          v.copy(p);
          g.worldToLocal(v);
          if (v.length() > school.reach + r) return;
          list.push(v.x, v.y, v.z, r);
        };
        add(pos, DIVER_SCARE);
        if (pokeT > 0) add(pokeAt, 4.5 * Math.min(1, pokeT * 2));
        if (PREY.has(c.id)) for (const o of creatures) if (o !== c && SCARE[o.id]) add(at(o), SCARE[o.id]);
        school.minY = floorY(g.position.x, g.position.z) + 0.25 - g.position.y;
        school.maxY = -0.25 - g.position.y;
      }
    }
    const shy = SHY[c.id];
    if (shy) {
      let d = g.position.distanceTo(pos);
      for (const o of creatures) if (o !== c && SCARE[o.id] >= 2) d = Math.min(d, at(o).distanceTo(g.position) - SCARE[o.id] * 0.4);
      const goal = 1 - THREE.MathUtils.smoothstep(d, shy[1], shy[0]);
      // 숨을 땐 재빨리, 나올 땐 조심조심
      c.model.shy = damp(c.model.shy || 0, goal, goal > (c.model.shy || 0) ? (c.id === 'octopus' ? 1.8 : 6) : 0.7, dt);
      if (c.id === 'octopus' && c.model.shy > 0.75) tellOnce('hide-octopus', ['🐙 문어가 감쪽같이 숨었어요!', '피부 속 작은 색 주머니를 늘렸다 줄였다 해서 순식간에 바위 색으로 변해요. 납작 엎드리면 어디 있는지 찾기 어려워요.']);
    }
    const near = NEAR_SAY[c.id];
    if (near && !told.has(`near-${c.id}`) && g.position.distanceTo(pos) < near[0]) tellOnce(`near-${c.id}`, near[1]);
  }

  // 거북이 수면에서 숨을 쉴 때
  function breath(c) {
    if (at(c).distanceTo(pos) > 16) return;
    if (tellOnce(`breath-${c.id}`, ['🐢 거북이 숨 쉬러 올라왔어요!', '거북은 물고기와 달리 허파로 숨을 쉬어요. 물 위로 코를 내밀고 숨을 들이쉰 다음, 거품을 뽀글뽀글 뿜으며 다시 내려가요.'])) spotlight(c, 9, true);
  }

  return { breath, reset, update, step, settle, sense, poke, startFeed, startGreet, startHunt, startGraze };
}
