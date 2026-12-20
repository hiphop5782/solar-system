import * as THREE from 'three';

// 바닷속 특별한 순간(한 번씩 벌어지는 사건). 바다마다 SITE_EVENTS 에 적힌 사건이 가끔 일어남.
//  - lava: 하와이 바닥 틈에서 용암이 '베개 모양'으로 밀려 나와 식으며 굳음. 실제 분출은 물을 흐리고 생물에게 위험해서
//          저절로 일어나지 않고 버튼을 눌렀을 때만 잠깐 보여 주며, 끝나면 흔적 없이 사라짐
//  - bubblenet: 혹등고래 무리가 멸치 떼 아래를 빙글빙글 돌며 거품 커튼을 치고, 한꺼번에 입을 벌리고 솟구침
// ocean.js 가 createEventStage(...) 로 무대를 만들고 매 프레임 update 를 부름.

//  - cleaning: 산호 바위 '청소 정거장'에 큰 손님이 와서 멈추면 청소놀래기들이 몸을 쪼아 청소함 (바위와 놀래기는 늘 있음)
//  - mantacyclone: 쥐가오리 여러 마리가 플랑크톤 기둥 둘레를 꼬리 물고 돌며 먹고, 가끔 공중제비
//  - spawning: 산호가 분홍 알 덩어리를 한꺼번에 뿜어 올림
//  - hatchlings: 막 깨어난 아기 바다거북들이 수면 바로 아래로 먼바다를 향해 헤엄쳐 감
//  - jellybloom: 보름달물해파리 떼가 해류를 타고 흘러감
export const SITE_EVENTS = {
  hawaii: ['lava', 'bubblenet', 'cleaning'],
  dokdo: ['baitball'],
  kelp: ['baitball'],
  maldives: ['baitball', 'cleaning', 'mantacyclone'],
  reef: ['cleaning', 'spawning', 'hatchlings'],
  redsea: ['cleaning'],
  jeju: ['jellybloom'],
  galapagos: ['baitball', 'cleaning']
};

// 청소 정거장에 오는 손님
export const CLEANING_CLIENT = {
  reef: { id: 'grouper', name: '커다란 바리(그루퍼)가', scale: 0.9, hover: 1.6 },
  maldives: { id: 'manta', name: '쥐가오리가', scale: 0.75, hover: 2.6 },
  hawaii: { id: 'manta', name: '쥐가오리가', scale: 0.7, hover: 2.6 },
  redsea: { id: 'napoleon', name: '나폴레옹피시가', scale: 1.1, hover: 1.5 },
  galapagos: { id: 'hammerhead', name: '귀상어가', scale: 0.8, hover: 2.4 }
};

// 베이트볼 사냥: 바다마다 사냥꾼이 다름
// who 는 조사(이/가)까지 붙인 사냥꾼 이름
const BAIT = {
  dokdo: { hunters: 'dolphin', birds: 'gannet', who: '참돌고래 무리와 바닷새가' },
  kelp: { hunters: 'sealion', birds: 'pelican', who: '바다사자와 갈색펠리컨이' },
  maldives: { hunters: 'reefshark', extra: 'trevally', who: '리프상어와 전갱이 떼가' },
  galapagos: { hunters: 'sealion', extra: null, birds: 'booby', penguins: true, who: '바다사자와 펭귄, 푸른발얼가니새가' }
};

export const EVENT_INFO = {
  cleaning: {
    emoji: '🧽',
    button: '🧽 청소 정거장',
    auto: true,
    fixed: true,
    title: '🧽 청소 정거장에 손님이 와요',
    desc: (site) => `산호 바위에 사는 작은 청소놀래기들의 "세차장"이에요. ${CLEANING_CLIENT[site]?.name || '큰 물고기가'} 찾아와서 가만히 멈춰요. 지켜봐요!`,
    end: '🧽 청소 끝!',
    endDesc: '깨끗해진 손님은 떠나고, 청소놀래기는 배를 채웠어요. 이렇게 서로 돕고 사는 사이를 "공생"이라고 해요.',
    dist: 0,
    keep: 6.5,
    dy: 0.8
  },
  mantacyclone: {
    emoji: '🌀',
    button: '🌀 쥐가오리 회오리',
    auto: true,
    title: '🌀 쥐가오리들이 회오리를 만들어요!',
    desc: '플랑크톤이 몰린 곳에서 쥐가오리 여러 마리가 꼬리를 물고 빙글빙글 돌아요. 물이 소용돌이치면 플랑크톤이 한가운데로 모여서, 입만 벌리고 지나가도 배가 불러요. 가끔은 뒤로 공중제비도 돌아요!',
    end: '🌀 쥐가오리들이 흩어졌어요',
    endDesc: '몰디브 하니파루 만에서는 플랑크톤이 많아지는 계절마다 이런 쥐가오리 회오리가 생겨서, 세계 곳곳의 다이버들이 보러 와요.',
    dist: 19,
    keep: 12,
    dy: 0
  },
  spawning: {
    emoji: '🌸',
    button: '🌸 산호 산란',
    auto: true,
    flat: true,
    title: '🌸 산호가 알을 낳아요!',
    desc: '일 년에 딱 며칠, 보름달이 뜨고 며칠 뒤에 산호들이 한꺼번에 분홍빛 알 덩어리를 뿜어 올려요. 물 위로 떠올라 다른 산호의 알과 만나 새 산호가 돼요. (진짜로는 밤에 일어나요!)',
    end: '🌸 수면에 분홍 띠가 생겼어요',
    endDesc: '수면에 모인 알 덩어리는 며칠 동안 떠다니다가 아기 산호가 되어 바닥에 내려앉아요. 그레이트배리어리프에서는 주로 11~12월에 볼 수 있어요.',
    dist: 12,
    keep: 8,
    dy: 3
  },
  hatchlings: {
    emoji: '🐢',
    button: '🐢 아기 거북',
    auto: true,
    title: '🐢 아기 바다거북들이 바다로 나왔어요!',
    desc: '모래사장에서 막 깨어난 아기 거북들이에요. 처음 며칠은 쉬지 않고 헤엄쳐서 먼바다로 나가요. 어른이 될 때까지 살아남는 건 1,000마리 중 1마리쯤이래요.',
    end: '🐢 아기 거북들이 먼바다로 떠났어요',
    endDesc: '수십 년 뒤 어른이 되면, 태어난 해변을 기억했다가 알을 낳으러 돌아와요.',
    dist: 9,
    keep: 5,
    dy: -0.6
  },
  jellybloom: {
    emoji: '🪼',
    button: '🪼 해파리 떼',
    auto: true,
    title: '🪼 해파리 떼가 몰려와요!',
    desc: '바닷물이 따뜻해지는 여름이면 보름달물해파리가 한꺼번에 불어나 떼로 떠다녀요. 헤엄치는 힘이 약해서 해류를 타고 둥둥 흘러가요. 쏘이지 않게 조금 떨어져서 봐요!',
    end: '🪼 해파리 떼가 흘러갔어요',
    endDesc: '해파리가 너무 많아지면 어부들의 그물을 막기도 해요. 쥐치와 바다거북이 해파리를 먹어 주는 고마운 친구예요.',
    dist: 13,
    keep: 7,
    dy: 0
  },
  lava: {
    emoji: '🌋',
    button: '🌋 용암 분출',
    auto: false,
    title: '🌋 잠깐! 용암 분출을 보여 줄게요',
    desc: '하와이 섬 아래에는 뜨거운 마그마가 있어요. 바닥 틈으로 새어 나온 용암은 바닷물에 닿자마자 겉이 식어 베개처럼 둥글게 굳어요. 진짜 분출은 물을 흐리고 뜨겁게 만들어 물고기에게 위험해서, 여기서는 잠깐만 보여 줄게요.',
    end: '🌋 용암 분출 장면 끝',
    endDesc: '물속에서 굳은 둥근 용암을 "베개 용암"이라고 해요. 이렇게 조금씩 쌓여서 하와이 섬이 지금도 자라요. 실제 분출 때는 물고기들이 멀리 피해요.',
    dist: 15,
    keep: 9
  },
  bubblenet: {
    emoji: '🐋',
    button: '🐋 고래 사냥',
    auto: true,
    title: '🐋 혹등고래가 사냥을 시작해요!',
    desc: '멸치 떼가 공처럼 뭉쳤어요. 혹등고래들이 그 아래를 빙글빙글 돌며 거품을 뿜어 "거품 그물"을 쳐요. 잘 봐요!',
    end: '🐋 거품 그물 사냥 끝!',
    endDesc: '거품 커튼에 갇힌 멸치 떼를 고래들이 아래에서 한입에 삼켰어요. 혹등고래는 이렇게 친구들과 힘을 모아 사냥해요.',
    dist: 24,
    keep: 19
  },
  baitball: {
    emoji: '🐟',
    button: '🐟 물고기 떼 사냥',
    auto: true,
    title: '🐟 물고기 떼가 공처럼 뭉쳤어요!',
    desc: (site) => `작은 물고기들이 잡아먹히지 않으려고 둥글게 뭉쳐 빙글빙글 돌아요. 이걸 "베이트볼"이라고 해요. ${BAIT[site]?.who || '사냥꾼들이'} 몰려와요!`,
    end: '🐟 물고기 떼가 흩어졌어요',
    endDesc: '사냥꾼들이 배불리 먹고 떠났어요. 살아남은 물고기들은 다시 흩어져 제 갈 길을 가요. 뭉치면 한 마리 한 마리가 덜 잡아먹혀요.',
    dist: 16,
    keep: 11
  }
};

const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);

// ---------- 거품·연기 알갱이 ----------
const PARTICLE_VERT = `
  uniform float uPx; attribute float aSize; attribute float aAlpha; varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vA = aAlpha;
    gl_PointSize = clamp(aSize * uPx / max(0.05, -mv.z), 0.0, 160.0);
    gl_Position = projectionMatrix * mv;
  }`;
const BUBBLE_FRAG = `
  varying float vA;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    float rim = smoothstep(1.0, 0.82, r) * smoothstep(0.45, 0.92, r);
    float shine = smoothstep(0.32, 0.0, length(q - vec2(-0.16, -0.18)));
    float a = (rim * 0.75 + shine * 0.9 + 0.08 * step(r, 0.95)) * vA;
    gl_FragColor = vec4(mix(vec3(0.82, 0.96, 1.0), vec3(1.0), shine), a);
  }`;
const SOFT_FRAG = `
  uniform vec3 uColor; varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.0, r);
    gl_FragColor = vec4(uColor, a * a * vA);
  }`;

function createParticles(max, soft = false, color = '#ffffff') {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const alpha = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uPx: { value: 400 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: PARTICLE_VERT,
    fragmentShader: soft ? SOFT_FRAG : BUBBLE_FRAG
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 9;
  const list = Array.from({ length: max }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, grow: 0, age: 0, life: 1, ph: 0, a: 1, top: 0, froth: 0 }));
  let cursor = 0;
  return {
    points,
    live: () => list.reduce((n, p) => n + (p.on ? 1 : 0), 0),
    spawn(x, y, z, o = {}) {
      for (let k = 0; k < max; k++) {
        const p = list[(cursor + k) % max];
        if (p.on) continue;
        cursor = (cursor + k + 1) % max;
        Object.assign(p, { on: true, x, y, z, vx: o.vx || 0, vy: o.vy ?? 0.8, vz: o.vz || 0, s: o.s ?? 0.06, grow: o.grow || 0, age: 0, life: o.life ?? 8, ph: Math.random() * 6.28, a: o.a ?? 1, top: o.top ?? -0.05, froth: o.froth || 0 });
        return p;
      }
      return null;
    },
    update(dt, t, wobble = 0.15) {
      list.forEach((p, i) => {
        if (p.on) {
          p.age += dt;
          p.x += (p.vx + Math.sin(t * 5 + p.ph) * wobble) * dt;
          p.z += (p.vz + Math.cos(t * 4.3 + p.ph) * wobble) * dt;
          p.y += p.vy * dt;
          p.s += p.grow * dt;
          if (p.y > p.top) {
            // 수면에 닿은 거품은 잠깐 하얀 거품으로 남았다 사라짐
            p.y = p.top;
            p.vy = 0;
            if (p.froth > 0) {
              p.life = Math.min(p.life, p.age + p.froth);
              p.froth = 0;
              p.vx *= 0.3;
              p.vz *= 0.3;
            } else if (p.froth === 0 && p.life > p.age + 0.2) p.life = p.age + 0.2;
          }
          if (p.age > p.life) p.on = false;
        }
        const fade = p.on ? Math.min(1, p.age * 4) * Math.min(1, (p.life - p.age) * 1.5) * p.a : 0;
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.y;
        pos[i * 3 + 2] = p.z;
        size[i] = p.on ? p.s : 0;
        alpha[i] = fade;
      });
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    }
  };
}

// 용암 겉껍질: 검게 식은 껍질 사이로 붉은 금이 갈라진 무늬 (emissiveMap)
function crustTexture() {
  const n = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, n, n);
  const pts = Array.from({ length: 34 }, () => [Math.random() * n, Math.random() * n]);
  const img = g.getImageData(0, 0, n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let d1 = 1e9;
      let d2 = 1e9;
      for (const [px, py] of pts) {
        for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) {
          const d = (x - px - ox) ** 2 + (y - py - oy) ** 2;
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1); // 갈라진 금 = 두 칸의 경계
      const v = Math.max(0, 1 - edge / 5) ** 1.5;
      const i = (y * n + x) * 4;
      img.data[i] = 255 * Math.min(1, v * 1.2 + 0.05);
      img.data[i + 1] = 255 * v * 0.55;
      img.data[i + 2] = 255 * v * 0.15;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// 울퉁불퉁한 공 (베개 용암 한 덩이)
function lumpGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + Math.sin(v.x * 4.1 + v.y * 2.3) * 0.06 + Math.sin(v.z * 5.3 - v.x * 1.7) * 0.05 + Math.sin(v.y * 7.1 + v.z * 3.1) * 0.03;
    v.multiplyScalar(k);
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.25; // 바닥에 닿는 쪽은 납작
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * @param ctx { root, floorY(x,z), surfaceY, light(PointLight), makeCreature(id) → {group, animate}, sound(name, worldPos, extra), say(title, text) }
 */
export function createEventStage(ctx) {
  const group = new THREE.Group();
  ctx.root.add(group);
  const bubbles = createParticles(1100);
  const murk = createParticles(90, true, '#c9d6d8');
  group.add(bubbles.points, murk.points);
  const crust = crustTexture();
  const lump = lumpGeometry();
  let ev = null;
  const v = new THREE.Vector3();
  // 지형을 뚫지 않게: 몸 둘레(r)까지 바닥 높이를 재서 가장 높은 곳 + clear 아래로는 못 내려감
  function floorUnder(x, z, r) {
    let f = ctx.floorY(x, z);
    if (r > 0) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]]) f = Math.max(f, ctx.floorY(x + dx, z + dz));
    return f;
  }
  // 사건 생물에 표시해 두면 매 프레임 update 끝에서 바닥 위로 올려 줌
  // margin: 몸의 점과 바닥 사이 여유. 고래는 커서 점 사이로 바닥 돌기가 끼지 않게 넉넉히
  function solid(o, r, clear = 0.6, margin = 0.35) {
    o.userData.keepUp = { r, clear, margin, pts: null };
    return o;
  }
  // 몸에서 고른 점들(메시와 꼭짓점 번호). 고래처럼 큰 몸은 가운데만 재면 꼬리·지느러미가 바위에 박혀서, 몸 곳곳을 직접 잼.
  // 지느러미·꼬리가 움직이니 매 프레임 지금 자세로 다시 계산함
  const BODY_PTS = 56;
  const inv = new THREE.Matrix4();
  const rel = new THREE.Matrix4();
  function bodyPoints(o, extra = 0) {
    o.updateMatrixWorld(true);
    inv.copy(o.matrixWorld).invert();
    const all = [];
    o.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || !m.geometry?.attributes.position) return;
      const p = m.geometry.attributes.position;
      rel.multiplyMatrices(inv, m.matrixWorld);
      const step = Math.max(1, Math.floor(p.count / 150));
      for (let i = 0; i < p.count; i += step) {
        v.fromBufferAttribute(p, i).applyMatrix4(rel);
        all.push({ m, i, x: v.x, y: v.y, z: v.z });
      }
    });
    if (all.length <= BODY_PTS) return all;
    // 몸을 가장 긴 축으로 14토막 내고, 토막마다 위·아래·양옆 끝점(몸의 겉모양을 감싸는 점)을 고름 — 어느 쪽으로 기울어도 맞음
    const span = (key) => Math.max(...all.map((q) => q[key])) - Math.min(...all.map((q) => q[key]));
    const axis = ['x', 'y', 'z'].reduce((a, b) => (span(b) > span(a) ? b : a));
    const others = ['x', 'y', 'z'].filter((q) => q !== axis);
    const lo = Math.min(...all.map((q) => q[axis]));
    const len = span(axis) || 1;
    const slices = Array.from({ length: 14 }, () => []);
    for (const q of all) slices[Math.min(13, Math.floor(((q[axis] - lo) / len) * 14))].push(q);
    const out = new Set();
    for (const sl of slices) {
      if (!sl.length) continue;
      for (const key of others) {
        out.add(sl.reduce((a, b) => (b[key] < a[key] ? b : a)));
        out.add(sl.reduce((a, b) => (b[key] > a[key] ? b : a)));
      }
    }
    // 큰 몸(고래)은 겉모양 점에 더해 몸 전체에서 고르게 더 뽑음(가파른 절벽은 가까운 점 사이에서도 높이가 크게 달라서)
    for (let i = 0; i < extra; i++) out.add(all[Math.floor((i / extra) * all.length)]);
    return [...out];
  }
  function keepAboveFloor() {
    for (const o of group.children) {
      const k = o.userData.keepUp;
      if (!k || !o.visible) continue;
      // 1) 몸 둘레 바닥 + 여유
      const min = floorUnder(o.position.x, o.position.z, k.r) + k.clear;
      if (o.position.y < min) o.position.y = min;
      // 2) 몸의 점들이 지형 아래로 들어갔으면 그만큼 올림(물고기 떼처럼 인스턴스인 것은 1만)
      if (!k.pts) k.pts = bodyPoints(o, k.r >= 3 ? 110 : 0);
      if (!k.pts.length) continue;
      o.updateMatrixWorld(true);
      let lift = 0;
      for (const { m, i } of k.pts) {
        v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld);
        lift = Math.max(lift, ctx.floorY(v.x, v.z) + k.margin - v.y);
      }
      if (lift > 0) o.position.y += lift;
    }
  }
  // 사건이 끝나 장면에서 뺀 것은 GPU 메모리(지오메트리·재질·질감)까지 비움.
  // 그냥 빼기만 하면 전시 모드로 몇 시간 틀어 두는 동안 사건마다 쌓여 TV 같은 기기가 멈춤
  function drop(o) {
    if (!o) return;
    group.remove(o);
    const seen = new Set();
    o.traverse((n) => {
      if (n.geometry && !seen.has(n.geometry)) {
        seen.add(n.geometry);
        n.geometry.dispose();
      }
      if (n.isInstancedMesh) n.dispose();
      for (const m of Array.isArray(n.material) ? n.material : n.material ? [n.material] : []) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const key of ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) m[key]?.dispose();
        m.dispose();
      }
    });
  }

  // ---------- 🌋 용암 분출 ----------
  function startLava(center) {
    const c = center.clone();
    c.y = ctx.floorY(c.x, c.z);
    // 틈: 바닥에 붙은 빛나는 금
    const glowMat = new THREE.MeshBasicMaterial({ color: '#ff7a2a', map: crust, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const crack = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40), glowMat);
    crack.rotation.x = -Math.PI / 2;
    crack.position.set(c.x, c.y + 0.06, c.z);
    crack.scale.set(1, 0.45, 1);
    crack.rotation.z = Math.random() * Math.PI;
    group.add(crack);
    const flow = Math.random() * Math.PI * 2; // 용암이 밀려 나가는 쪽
    ctx.sound('lavaRumble', c, { dur: 32 });
    return {
      kind: 'lava',
      t: 0,
      focus: c.clone().setY(c.y + 1.2),
      crack,
      glowMat,
      head: { x: c.x, z: c.z, dir: flow },
      pillows: [],
      next: 3.2,
      done: false
    };
  }

  function addPillow(e) {
    const h = e.head;
    const n = e.pillows.length;
    // 처음 몇 개는 틈 위에 쌓이고, 그다음은 한쪽으로 줄지어 흘러 나감
    if (n > 2) {
      h.dir += rand(-0.7, 0.7);
      const step = rand(0.9, 1.3);
      h.x += Math.cos(h.dir) * step;
      h.z += Math.sin(h.dir) * step;
    }
    const s = rand(0.7, 1.15) * (n < 3 ? 1.15 : 1);
    const mat = new THREE.MeshStandardMaterial({ color: '#2a2422', roughness: 0.82, metalness: 0.05, emissive: '#ff6a1c', emissiveMap: crust, emissiveIntensity: 4 });
    mat.emissiveMap.repeat.set(1.5, 1.5);
    const m = new THREE.Mesh(lump, mat);
    const stack = n < 3 ? n * 0.35 : 0;
    m.position.set(h.x, ctx.floorY(h.x, h.z) + s * 0.25 + stack, h.z);
    m.rotation.set(rand(-0.2, 0.2), -h.dir, rand(-0.2, 0.2));
    m.userData.target = new THREE.Vector3(s * 1.35, s * 0.8, s);
    m.scale.setScalar(0.01);
    group.add(m);
    e.pillows.push({ m, mat, age: 0 });
    ctx.sound('lavaPop', m.position);
    // 새 덩이가 터져 나올 때 거품이 확 솟음
    for (let i = 0; i < 26; i++) bubbles.spawn(h.x + rand(-0.4, 0.4), m.position.y + 0.3, h.z + rand(-0.4, 0.4), { vy: rand(0.8, 1.8), s: rand(0.04, 0.16), grow: 0.01, life: 14, froth: 1.5 });
  }

  function updateLava(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const hot = T < 30 ? smooth(T, 0, 2.5) : 1 - smooth(T, 30, 40);
    e.glowMat.opacity = hot * (0.75 + 0.25 * Math.sin(t * 7) * Math.sin(t * 2.3));
    // 땅이 울리는 동안 틈에서 작은 거품이 계속
    if (T < 31 && Math.random() < dt * 30 * hot) {
      const p = e.pillows.length ? e.pillows[e.pillows.length - 1].m.position : e.focus;
      bubbles.spawn(p.x + rand(-0.8, 0.8), p.y + 0.2, p.z + rand(-0.8, 0.8), { vy: rand(0.6, 1.4), s: rand(0.03, 0.1), life: 14, froth: 1 });
    }
    // 뜨거운 물이 뿌옇게 피어오름
    if (T < 32 && Math.random() < dt * 4 * hot) {
      const p = e.pillows.length ? e.pillows[Math.floor(Math.random() * e.pillows.length)].m.position : e.focus;
      murk.spawn(p.x + rand(-0.6, 0.6), p.y + 0.4, p.z + rand(-0.6, 0.6), { vy: rand(0.25, 0.5), s: rand(0.6, 1.2), grow: 0.35, life: rand(7, 11), a: 0.35, top: -1 });
    }
    e.next -= dt;
    if (T > 3 && T < 28 && e.next < 0 && e.pillows.length < 16) {
      addPillow(e);
      e.next = rand(1.2, 2.2);
    }
    for (const p of e.pillows) {
      p.age += dt;
      const g = smooth(p.age, 0, 2.6);
      p.m.scale.copy(p.m.userData.target).multiplyScalar(0.05 + 0.95 * (1 - (1 - g) ** 2));
      // 물에 닿자마자 겉이 식기 시작: 금 사이 붉은빛이 점점 사그라짐
      p.mat.emissiveIntensity = 4.2 * Math.exp(-p.age / 5) + 0.25 * Math.exp(-p.age / 20);
    }
    const last = e.pillows.length ? e.pillows[e.pillows.length - 1].m.position : e.focus;
    ctx.light.position.set(last.x, last.y + 1.4, last.z);
    ctx.light.intensity = 26 * hot * (0.8 + 0.2 * Math.sin(t * 9) * Math.sin(t * 3.7));
    e.focus.lerp(v.set(last.x, last.y + 0.8, last.z), 1 - Math.exp(-dt));
    // 다 식으면 모래 속으로 가라앉듯 사라짐 (잠깐 보여 주는 장면이라 흔적을 남기지 않음)
    if (T > 38) {
      const k = smooth(T, 38, 44);
      for (const p of e.pillows) p.m.position.y -= dt * 0.25 * k * p.m.userData.target.y;
      for (const p of e.pillows) p.m.scale.multiplyScalar(1 - k * 0.04);
    }
    if (T > 44) {
      ctx.light.intensity = 0;
      for (const o of [e.crack, ...e.pillows.map((p) => p.m)]) {
        group.remove(o);
        if (o !== e.crack) o.material.dispose();
      }
      e.crack.geometry.dispose();
      e.glowMat.dispose();
      return false;
    }
    return true;
  }

  // ---------- 🐋 거품 그물 사냥 ----------
  function startNet(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = Math.min(-2.6, Math.max(floor + 6, -4));
    const ball = ctx.makeCreature('sardine');
    ball.group.position.copy(c);
    ball.group.scale.setScalar(0.01);
    group.add(solid(ball.group, 2.2, 1));
    const whales = [0, 1, 2].map((i) => {
      const w = ctx.makeCreature('humpback');
      w.group.rotation.order = 'YXZ';
      w.group.scale.setScalar(i === 0 ? 0.75 : 0.65);
      w.group.visible = false;
      group.add(solid(w.group, 5, 2.2, 1.1));
      return { ...w, i, ph: (i * Math.PI * 2) / 3, prev: new THREE.Vector3(), emit: 0 };
    });
    const deep = Math.max(floor + 4.5, c.y - 9);
    // 사냥이 끝나면 다이버 반대쪽으로 흩어짐
    const away = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) : Math.random() * Math.PI * 2;
    return { kind: 'bubblenet', t: 0, focus: c.clone(), center: c, ball, whales, deep, away, said: 0, songT: 2, done: false };
  }

  function placeWhale(w, x, y, z, e, dt) {
    const g = w.group;
    // 고래는 길이 약 10m: 몸 둘레 5m까지 재고, 몸을 세우면(솟구칠 때) 꼬리가 내려가는 만큼 더 띄움
    y = Math.max(y, floorUnder(x, z, 5) + 2.2 + Math.abs(Math.sin(g.rotation.x)) * 3.5);
    const dx = x - g.position.x;
    const dy = y - g.position.y;
    const dz = z - g.position.z;
    g.position.set(x, y, z);
    const horiz = Math.hypot(dx, dz);
    if (horiz + Math.abs(dy) > 1e-4) {
      const yawGoal = Math.atan2(-dx, -dz);
      const pitchGoal = Math.atan2(dy, Math.max(horiz, 1e-4));
      const k = 1 - Math.exp(-3 * dt);
      if (horiz > 1e-3) g.rotation.y += Math.atan2(Math.sin(yawGoal - g.rotation.y), Math.cos(yawGoal - g.rotation.y)) * k;
      g.rotation.x += (THREE.MathUtils.clamp(pitchGoal, -1.45, 1.45) - g.rotation.x) * k;
    }
  }

  function updateNet(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    // 멸치 떼: 모였다가(0~5초) 거품 그물에 갇혀 점점 뭉치고 위로 몰림, 고래가 삼키면 사라짐
    const form = smooth(T, 0, 4);
    const squeeze = smooth(T, 6, 24);
    const eaten = smooth(T, 28.2, 29.6);
    e.ball.group.scale.setScalar(Math.max(0.001, 1.8 * form * (1 - 0.45 * squeeze) * (1 - eaten)));
    e.ball.group.position.set(c.x, c.y + squeeze * 1.0, c.z);
    e.ball.animate(t * (1 + squeeze * 1.5));
    e.ball.group.visible = eaten < 1;

    for (const w of e.whales) {
      const a = w.ph + T * 0.38;
      if (T >= 27.6 && w.la === undefined) w.la = a; // 솟구칠 때 자리 고정
      let x, y, z;
      if (T < 6) {
        // 멀리서 다가옴
        const k = smooth(T, 0, 6);
        const r = THREE.MathUtils.lerp(17, 10, k); // 다이버 쪽으로 지나가지 않게 가까운 곳에서 떠오름
        x = c.x + Math.cos(a) * r;
        z = c.z + Math.sin(a) * r;
        y = e.deep;
      } else if (T < 24) {
        // 빙글빙글 돌며 올라오는 나선, 등에서 거품을 뿜음
        const k = (T - 6) / 18;
        const r = THREE.MathUtils.lerp(10, 6.5, k);
        x = c.x + Math.cos(a) * r;
        z = c.z + Math.sin(a) * r;
        y = THREE.MathUtils.lerp(e.deep, Math.max(e.deep, c.y - 5), k);
        w.emit += dt * 34;
        while (w.emit > 1) {
          w.emit -= 1;
          w.group.getWorldPosition(v);
          bubbles.spawn(v.x + rand(-0.5, 0.5), v.y + 1.2, v.z + rand(-0.5, 0.5), { vy: rand(0.7, 1.3), s: rand(0.05, 0.2), grow: 0.012, life: 22, froth: 3 });
        }
      } else if (T < 27.6) {
        // 아래로 내려가 그물 한가운데 밑으로
        const k = smooth(T, 24, 27.6);
        const r = THREE.MathUtils.lerp(6.5, 2.4, k);
        x = c.x + Math.cos(a) * r;
        z = c.z + Math.sin(a) * r;
        y = THREE.MathUtils.lerp(Math.max(e.deep, c.y - 5), e.deep, k);
      } else if (T < 31.5) {
        // 입을 벌리고 한꺼번에 솟구침 (수면 위까지)
        const k = smooth(T, 27.6 + w.i * 0.15, 30.4 + w.i * 0.15);
        x = c.x + Math.cos(w.la) * 2.4;
        z = c.z + Math.sin(w.la) * 2.4;
        y = THREE.MathUtils.lerp(e.deep, 1.2, k);
        if (!w.lunged && k > 0.05) {
          w.lunged = true;
          w.group.rotation.x = 0.9;
        }
      } else {
        // 다시 가라앉아 흩어져 감
        const k = smooth(T, 31.5, 44);
        const r = THREE.MathUtils.lerp(2.4, 34, k);
        const goal = e.away + (w.i - 1) * 0.7;
        const ang = w.la + Math.atan2(Math.sin(goal - w.la), Math.cos(goal - w.la)) * smooth(k, 0, 0.15);
        x = c.x + Math.cos(ang) * r;
        z = c.z + Math.sin(ang) * r;
        y = THREE.MathUtils.lerp(1.2, e.deep, Math.min(1, k * 2.2));
      }
      w.group.visible = true;
      placeWhale(w, x, y, z, e, dt);
      if (T >= 27.6 && T < 31.5) w.group.rotation.x = THREE.MathUtils.lerp(w.group.rotation.x, 1.25, 1 - Math.exp(-4 * dt));
      w.group.rotation.z = T >= 6 && T < 24 ? -0.35 : 0; // 돌 때 몸을 기울임
      w.animate(t + w.i * 3);
    }
    // 고래 노래 (사냥 신호)
    e.songT -= dt;
    if (T < 27 && e.songT < 0) {
      e.songT = rand(5, 8);
      ctx.sound('whaleSong', e.whales[Math.floor(Math.random() * 3)].group.position);
    }
    if (T > 6 && !e.said) {
      e.said = 1;
      ctx.sound('netBubbles', c, { dur: 18 });
      ctx.say('🫧 거품 그물을 치고 있어요', '고래들이 등에서 거품을 뿜으며 빙글빙글 돌아요. 거품 커튼이 원통처럼 멸치 떼를 가둬요!');
    }
    if (T > 27 && e.said === 1) {
      e.said = 2;
      ctx.sound('whaleCall', c);
      ctx.say('🐋 지금이에요!', '고래들이 아래에서 입을 크게 벌리고 한꺼번에 솟구쳐요!');
    }
    if (T > 29.2 && e.said === 2) {
      e.said = 3;
      ctx.sound('splash', v.set(c.x, -0.5, c.z));
      // 솟구친 자리에서 거품이 한꺼번에 터짐
      for (let i = 0; i < 260; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 4;
        bubbles.spawn(c.x + Math.cos(a) * r, rand(c.y - 3, -0.5), c.z + Math.sin(a) * r, { vy: rand(0.6, 2.2), vx: Math.cos(a) * rand(0, 1), vz: Math.sin(a) * rand(0, 1), s: rand(0.04, 0.22), life: 10, froth: 3 });
      }
    }
    // 카메라가 볼 곳: 멸치 떼 → 솟구칠 때는 그 위
    const look = T < 27 ? c.y : THREE.MathUtils.lerp(c.y, -1, smooth(T, 27, 30));
    e.focus.set(c.x, look, c.z);
    if (T > 50) {
      for (const w of e.whales) drop(w.group);
      drop(e.ball.group);
      return false;
    }
    return true;
  }

  // ---------- 🐟 베이트볼 사냥 ----------
  // 사냥꾼(돌고래·바다사자·상어·새)이 물고기 떼를 빙 돌며 몰다가 한가운데로 돌진. 물고기는 사냥꾼을 피해 구멍이 뚫림
  function seabird(kind) {
    const g = new THREE.Group();
    // 바다마다 다른 새: 바닷새(가넷), 갈색펠리컨, 푸른발얼가니새(부비)
    const COL = {
      gannet: { body: '#f4f2ec', wing: '#f4f2ec', dark: '#1c1c1e', beak: '#b9b7a8', head: '#f0e2a8' },
      pelican: { body: '#8a7f72', wing: '#8a7f72', dark: '#3d3833', beak: '#d8a04a', head: '#efe6c8' },
      booby: { body: '#f1ede4', wing: '#6b5440', dark: '#3e3024', beak: '#7f8fa0', head: '#b8a488' }
    }[kind] || {};
    const white = new THREE.MeshStandardMaterial({ color: COL.body, roughness: 0.6 });
    const wingM = new THREE.MeshStandardMaterial({ color: COL.wing, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: COL.dark, roughness: 0.6 });
    const beakM = new THREE.MeshStandardMaterial({ color: COL.beak, roughness: 0.5 });
    const headM = new THREE.MeshStandardMaterial({ color: COL.head, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), white);
    body.scale.set(0.13, 0.12, 0.42);
    const head = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), headM);
    head.scale.set(0.08, 0.08, 0.1);
    head.position.set(0, 0.03, -0.42);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, kind === 'pelican' ? 0.42 : 0.2, 8), beakM);
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, 0.01, kind === 'pelican' ? -0.7 : -0.6);
    g.add(body, head, beak);
    // 물에 뛰어들 때처럼 날개를 뒤로 바짝 접음
    for (const sd of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.6), wingM);
      w.position.set(sd * 0.11, 0.05, 0.12);
      w.rotation.y = sd * 0.12;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.021, 0.22), dark);
      tip.position.set(sd * 0.14, 0.05, 0.5);
      g.add(w, tip);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), dark);
    tail.rotation.x = Math.PI / 2;
    tail.position.z = 0.48;
    g.add(tail);
    if (kind === 'booby') {
      // 이름처럼 새파란 발
      const feet = new THREE.MeshStandardMaterial({ color: '#3fb6e0', roughness: 0.4 });
      for (const sd of [-1, 1]) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.09), feet);
        f.position.set(sd * 0.05, -0.08, 0.45);
        g.add(f);
      }
    }
    g.rotation.order = 'YXZ';
    return g;
  }

  function orient(o, vx, vy, vz, dt, rate = 4) {
    const horiz = Math.hypot(vx, vz);
    if (horiz + Math.abs(vy) < 1e-4) return;
    const k = 1 - Math.exp(-rate * dt);
    if (horiz > 1e-3) {
      const yawGoal = Math.atan2(-vx, -vz);
      o.rotation.y += Math.atan2(Math.sin(yawGoal - o.rotation.y), Math.cos(yawGoal - o.rotation.y)) * k;
    }
    o.rotation.x += (THREE.MathUtils.clamp(Math.atan2(vy, Math.max(horiz, 1e-4)), -1.5, 1.5) - o.rotation.x) * k;
  }

  function startBait(center, viewer, siteId) {
    const cfg = BAIT[siteId] || BAIT.dokdo;
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = THREE.MathUtils.clamp(floor + 5, -7, -4);
    const school = ctx.makeCreature('sardine');
    group.add(solid(school.group, 2.2, 1));
    const ims = school.group.children.filter((o) => o.isInstancedMesh);
    const N = ims[0].count;
    const R = 3.0;
    const fish = Array.from({ length: N }, () => {
      const u = Math.random() * 2 - 1;
      return {
        th: Math.random() * Math.PI * 2,
        el: Math.asin(u) * 0.9,
        r: R * (0.45 + 0.55 * Math.cbrt(Math.random())),
        w: rand(0.55, 0.85) * (Math.random() < 0.08 ? -1 : 1) * 0, // 아래에서 한 방향으로 정리
        off: new THREE.Vector3(),
        start: new THREE.Vector3(rand(-9, 9), rand(-3, 3), rand(-9, 9)),
        alive: true,
        s: rand(0.85, 1.2)
      };
    });
    fish.forEach((f) => (f.w = rand(0.55, 0.85)));
    // 사냥꾼
    const hunters = [];
    const addHunter = (obj, speed, anim) => {
      obj.rotation.order = 'YXZ';
      const a = Math.random() * Math.PI * 2;
      obj.position.set(c.x + Math.cos(a) * 18, c.y - 2, c.z + Math.sin(a) * 18);
      group.add(solid(obj, 1.4, 1.2));
      hunters.push({ obj, anim, speed, vel: new THREE.Vector3(), mode: 'circle', alpha: a, timer: rand(3, 6), dashTo: new THREE.Vector3(), dir: Math.random() < 0.5 ? 1 : -1 });
    };
    if (cfg.hunters === 'dolphin') {
      for (let k = 0; k < 2; k++) {
        const pod = ctx.makeCreature('dolphin');
        for (const m of [...pod.group.children]) {
          m.position.set(0, 0, 0);
          addHunter(m, 7, null);
        }
      }
    } else if (cfg.hunters === 'sealion') {
      for (let k = 0; k < 3; k++) {
        const m = ctx.makeCreature('sealion');
        addHunter(m.group, 5.5, m);
      }
      // 갈라파고스: 펭귄도 같이 사냥
      if (cfg.penguins) {
        for (let k = 0; k < 4; k++) {
          const m = ctx.makeCreature('penguin');
          addHunter(m.group, 6.5, m);
        }
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const m = ctx.makeCreature('reefshark');
        addHunter(m.group, 5, null);
      }
    }
    let extra = null;
    if (cfg.extra) {
      extra = ctx.makeCreature(cfg.extra);
      extra.group.rotation.order = 'YXZ';
      extra.group.position.set(c.x + 16, c.y - 1, c.z);
      group.add(solid(extra.group, 2, 0.8));
    }
    const away = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) : 0;
    return {
      kind: 'baitball',
      t: 0,
      focus: c.clone(),
      center: c,
      base: c.y,
      school,
      ims,
      fish,
      R,
      hunters,
      extra,
      extraA: 0,
      birds: [],
      birdKind: cfg.birds,
      birdT: 12,
      said: 0,
      callT: 3,
      cfg,
      away,
      d: new THREE.Object3D()
    };
  }

  function updateBait(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    // 사냥에 몰려 물고기 떼가 점점 수면 쪽으로 올라감
    c.y = THREE.MathUtils.lerp(e.base, -2.6, smooth(T, 6, 34));
    const form = smooth(T, 0, 4);
    const scatter = smooth(T, 36, 44);
    const hunting = T > 5 && T < 36;
    // --- 사냥꾼 ---
    for (const h of e.hunters) {
      const p = h.obj.position;
      const want = v;
      if (T > 36) {
        // 다이버 반대쪽으로 떠나감
        want.set(c.x + Math.cos(e.away + h.alpha * 0.2) * 40, c.y - 3, c.z + Math.sin(e.away + h.alpha * 0.2) * 40);
      } else if (h.mode === 'circle' || !hunting) {
        h.alpha += h.dir * dt * (h.speed / (e.R + 4)) * 0.8;
        want.set(c.x + Math.cos(h.alpha) * (e.R + 4), c.y + Math.sin(h.alpha * 1.7) * 1.2, c.z + Math.sin(h.alpha) * (e.R + 4));
        h.timer -= dt;
        if (hunting && h.timer < 0) {
          // 한가운데로 돌진: 지금 자리에서 떼를 꿰뚫고 반대편까지
          h.mode = 'dash';
          h.dashTo.copy(c).sub(p).setY(0).normalize().multiplyScalar(e.R + 5).add(c);
          h.dashTo.y = c.y + rand(-1, 1);
          ctx.sound(e.cfg.hunters === 'sealion' ? 'sealion' : e.cfg.hunters === 'dolphin' ? 'dolphin' : 'whoosh', p);
        }
      } else {
        want.copy(h.dashTo);
        if (p.distanceTo(h.dashTo) < 1.5) {
          h.mode = 'circle';
          h.alpha = Math.atan2(p.z - c.z, p.x - c.x);
          h.timer = rand(2.5, 5);
        }
      }
      const sp = h.mode === 'dash' && T <= 36 ? h.speed * 1.5 : h.speed * 0.6;
      want.sub(p);
      const dl = want.length();
      if (dl > 0.01) want.multiplyScalar(Math.min(sp, dl * 2) / dl);
      h.vel.lerp(want, 1 - Math.exp(-2.5 * dt));
      p.addScaledVector(h.vel, dt);
      p.y = Math.max(p.y, ctx.floorY(p.x, p.z) + 1);
      p.y = Math.min(p.y, -0.6);
      h.anim?.animate(t);
      orient(h.obj, h.vel.x, h.vel.y, h.vel.z, dt, 5);
      h.obj.rotation.z = h.mode === 'circle' ? -h.dir * 0.4 : 0;
    }
    // 전갱이 떼(몰디브): 큰 무리로 떼 둘레를 돌다 한 번씩 훑고 지나감
    if (e.extra) {
      e.extraA += dt * 0.5;
      const rr = e.R + 6 - 4 * Math.max(0, Math.sin(T * 0.4)) * (hunting ? 1 : 0);
      const tx = c.x + Math.cos(e.extraA) * rr;
      const tz = c.z + Math.sin(e.extraA) * rr;
      const ep = e.extra.group.position;
      const vx = tx - ep.x;
      const vz = tz - ep.z;
      ep.set(tx, c.y - 1, tz);
      orient(e.extra.group, vx, 0, vz, dt, 3);
      e.extra.animate(t);
    }
    // --- 바닷새: 하늘에서 거품 꼬리를 그리며 물속으로 꽂힘 ---
    if (e.birdKind && hunting && T > 10) {
      e.birdT -= dt;
      if (e.birdT < 0) {
        e.birdT = rand(1.2, 2.6);
        const b = seabird(e.birdKind);
        const a = Math.random() * Math.PI * 2;
        const rr = rand(0, e.R * 0.8);
        const tx = c.x + Math.cos(a) * rr;
        const tz = c.z + Math.sin(a) * rr;
        b.position.set(tx + rand(-1.5, 1.5), 3.5, tz + rand(-1.5, 1.5));
        group.add(b);
        e.birds.push({ b, vel: new THREE.Vector3(tx - b.position.x, -11, tz - b.position.z), age: 0, splashed: false, depth: rand(c.y + e.R * 0.3, -1.5) });
        if (e.said === 1) {
          e.said = 2;
          ctx.say(e.birdKind === 'pelican' ? '🐦 갈색펠리컨이 다이빙해요!' : e.birdKind === 'booby' ? '🐦 푸른발얼가니새가 다이빙해요!' : '🐦 바닷새가 다이빙해요!', '하늘에서 총알처럼 물속으로 뛰어들어 물고기를 낚아채요. 하얀 거품 꼬리가 보여요?');
        }
      }
    }
    for (let i = e.birds.length - 1; i >= 0; i--) {
      const bd = e.birds[i];
      bd.age += dt;
      const p = bd.b.position;
      if (p.y < 0 && !bd.splashed) {
        bd.splashed = true;
        ctx.sound('birdDive', p);
        for (let k = 0; k < 40; k++) bubbles.spawn(p.x + rand(-0.4, 0.4), rand(-0.9, -0.1), p.z + rand(-0.4, 0.4), { vy: rand(0.3, 1.2), s: rand(0.04, 0.16), life: 5, froth: 1.5 });
      }
      if (p.y < 0) {
        // 물속에서는 확 느려지고, 끝까지 가면 다시 떠오름
        bd.vel.multiplyScalar(Math.exp(-2.2 * dt));
        if (p.y < bd.depth || bd.vel.length() < 1.2) bd.vel.y = Math.max(bd.vel.y, 0) + dt * 3;
        if (Math.random() < dt * 40) bubbles.spawn(p.x + rand(-0.08, 0.08), p.y + 0.2, p.z + rand(-0.08, 0.08), { vy: rand(0.4, 1), s: rand(0.02, 0.07), life: 6, froth: 0.8 });
      }
      p.addScaledVector(bd.vel, dt);
      orient(bd.b, bd.vel.x, bd.vel.y, bd.vel.z, dt, 8);
      if (bd.age > 1 && p.y > -0.1) {
        drop(bd.b);
        e.birds.splice(i, 1);
      }
    }
    // --- 물고기 떼 ---
    const d = e.d;
    const huntersPos = e.hunters.map((h) => h.obj.position);
    for (const bd of e.birds) if (bd.b.position.y < 0) huntersPos.push(bd.b.position);
    if (e.extra) huntersPos.push(e.extra.group.position);
    const squeeze = 1 - 0.3 * smooth(T, 5, 30);
    e.fish.forEach((f, i) => {
      if (!f.alive) {
        d.scale.setScalar(0);
        d.updateMatrix();
        for (const im of e.ims) im.setMatrixAt(i, d.matrix);
        return;
      }
      f.th += f.w * dt * (1 + 0.6 * smooth(T, 5, 30));
      const r = f.r * squeeze;
      const x = c.x + Math.cos(f.th) * Math.cos(f.el) * r;
      const y = c.y + Math.sin(f.el) * r * 0.8;
      const z = c.z + Math.sin(f.th) * Math.cos(f.el) * r;
      // 사냥꾼이 가까우면 피함 → 떼에 구멍이 뚫림
      let px = 0;
      let py = 0;
      let pz = 0;
      for (const hp of huntersPos) {
        const dx = x + f.off.x - hp.x;
        const dy = y + f.off.y - hp.y;
        const dz = z + f.off.z - hp.z;
        const dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dd < 2.4 && dd > 1e-3) {
          const k = ((2.4 - dd) / dd) * 1.4;
          px += dx * k;
          py += dy * k;
          pz += dz * k;
        }

      }
      // 돌진하는 사냥꾼 입 근처에 있던 물고기는 미처 못 피하고 잡아먹힘
      if (hunting) {
        for (const hp of huntersPos) {
          const ex = x - hp.x;
          const ey = y - hp.y;
          const ez = z - hp.z;
          if (ex * ex + ey * ey + ez * ez < 0.8 && Math.random() < dt * 1.3) f.alive = false;
        }
      }
      f.off.x += (px - f.off.x) * (1 - Math.exp(-6 * dt));
      f.off.y += (py - f.off.y) * (1 - Math.exp(-6 * dt));
      f.off.z += (pz - f.off.z) * (1 - Math.exp(-6 * dt));
      // 처음엔 흩어진 곳에서 모이고, 끝나면 다시 흩어짐
      const sx = (1 - form) * f.start.x + scatter * f.start.x * 2.5;
      const sy = (1 - form) * f.start.y + scatter * f.start.y;
      const sz = (1 - form) * f.start.z + scatter * f.start.z * 2.5;
      d.position.set(x + f.off.x + sx, y + f.off.y + sy, z + f.off.z + sz);
      // 둘레를 따라 헤엄치는 방향
      const yawF = Math.atan2(Math.sin(f.th), -Math.cos(f.th)) + (scatter > 0 ? 0 : 0);
      d.rotation.set(0, yawF + Math.PI, 0);
      d.scale.setScalar(f.s * 1.6 * (1 - smooth(scatter, 0.6, 1)));
      d.updateMatrix();
      for (const im of e.ims) im.setMatrixAt(i, d.matrix);
    });
    for (const im of e.ims) im.instanceMatrix.needsUpdate = true;
    e.school.group.position.set(0, 0, 0);
    // 이야기
    if (T > 8 && !e.said) {
      e.said = 1;
      ctx.say('🌀 사냥꾼들이 떼를 몰아요', `${e.cfg.who} 빙글빙글 돌며 물고기 떼를 수면 쪽으로 몰아요. 한 번씩 한가운데로 돌진하면 떼에 구멍이 뻥 뚫려요!`);
    }
    e.callT -= dt;
    if (hunting && e.callT < 0) {
      e.callT = rand(2.5, 5);
      ctx.sound('schoolRush', c);
    }
    e.focus.set(c.x, c.y, c.z);
    if (T > 46) {
      drop(e.school.group);
      for (const h of e.hunters) drop(h.obj);
      if (e.extra) drop(e.extra.group);
      for (const bd of e.birds) drop(bd.b);
      return false;
    }
    return true;
  }

  // ---------- 🧽 청소 정거장 (바위와 청소놀래기는 늘 있고, 손님이 오는 게 사건) ----------
  const station = ctx.station ? buildStation(ctx.station) : null;
  function cleanerFish() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: '#cfe6ff', roughness: 0.5 }));
    body.scale.set(0.022, 0.03, 0.08);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.012, 0.15), new THREE.MeshStandardMaterial({ color: '#101418', roughness: 0.6 }));
    stripe.position.set(0, 0.002, 0.004);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.05, 6), new THREE.MeshStandardMaterial({ color: '#2f6fe0', roughness: 0.5 }));
    tail.rotation.x = Math.PI / 2;
    tail.position.z = 0.09;
    g.add(body, stripe, tail);
    g.rotation.order = 'YXZ';
    g.scale.setScalar(2.2); // 실제(약 10cm)보다 크게 그려야 보임
    return g;
  }
  function buildStation({ pos }) {
    const st = { pos: pos.clone(), cleaners: [], mats: [] };
    const rockMat = new THREE.MeshStandardMaterial({ color: '#b09676', roughness: 0.95 });
    const rock = new THREE.Mesh(lump, rockMat);
    rock.scale.set(1.5, 0.95, 1.3);
    rock.position.set(pos.x, pos.y + 0.45, pos.z);
    group.add(rock);
    st.mats.push(rockMat);
    // 바위 위 산호·해면 몇 개
    const deco = ['#ff7a9c', '#ffb347', '#8f6ad8', '#4fd1c5', '#f25f5c', '#ffd166', '#c084fc', '#2dd4bf', '#fb7185'];
    deco.forEach((col, i) => {
      const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 });
      st.mats.push(m);
      const a = (i / deco.length) * Math.PI * 2 + i;
      const rr = 0.3 + (i % 3) * 0.35;
      const x = pos.x + Math.cos(a) * rr * 1.4;
      const z = pos.z + Math.sin(a) * rr * 1.2;
      const y = pos.y + 0.45 + 0.95 * Math.sqrt(Math.max(0, 1 - (rr / 1.25) ** 2));
      if (i % 3 === 1) {
        // 가지 산호
        for (let k = 0; k < 4; k++) {
          const br = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.35, 5), m);
          br.position.set(x + Math.sin(k * 1.7) * 0.08, y + 0.15, z + Math.cos(k * 1.7) * 0.08);
          br.rotation.set(Math.sin(k * 2.3) * 0.5, 0, Math.cos(k * 2.3) * 0.5);
          group.add(br);
        }
      } else {
        const blob = new THREE.Mesh(lump, m);
        const r = 0.16 + (i % 2) * 0.08;
        blob.scale.set(r, r * 0.75, r);
        blob.position.set(x, y, z);
        group.add(blob);
      }
    });
    st.top = pos.y + 1.6;
    for (let i = 0; i < 8; i++) {
      const f = cleanerFish();
      f.position.set(pos.x + rand(-1, 1), st.top + rand(0, 0.5), pos.z + rand(-1, 1));
      group.add(f);
      st.cleaners.push({ f, goal: f.position.clone(), timer: rand(0, 1), vel: new THREE.Vector3(), local: new THREE.Vector3(), onClient: false });
    }
    return st;
  }
  // 놀래기 한 프레임: 손님이 있으면 손님 몸 여기저기로, 없으면 바위 위에서 위아래로 춤추듯
  function updateStation(dt, t, client) {
    if (!station) return;
    for (const c of station.cleaners) {
      c.timer -= dt;
      if (c.timer < 0) {
        c.timer = client ? rand(0.6, 1.6) : rand(1, 2.5);
        c.onClient = !!client && Math.random() < 0.85;
        if (c.onClient) {
          const L = client.len;
          c.local.set(rand(-0.5, 0.5) * L * 0.5, rand(-0.25, 0.3) * L * 0.25, rand(-0.5, 0.45) * L);
        } else c.goal.set(station.pos.x + rand(-1.1, 1.1), station.top + rand(-0.1, 0.7), station.pos.z + rand(-1.1, 1.1));
      }
      if (c.onClient && client) {
        c.goal.copy(c.local).applyMatrix4(client.obj.matrixWorld);
        // 몸에 닿을 듯 가까이 붙어서 콕콕 쪼기
        c.goal.x += Math.sin(t * 21 + c.timer * 9) * 0.04;
      }
      const p = c.f.position;
      v.copy(c.goal).sub(p);
      const dl = v.length();
      const sp = c.onClient ? 3.2 : 1.2;
      if (dl > 0.001) v.multiplyScalar(Math.min(sp, dl * 5) / dl);
      c.vel.lerp(v, 1 - Math.exp(-8 * dt));
      p.addScaledVector(c.vel, dt);
      orient(c.f, c.vel.x, c.vel.y, c.vel.z, dt, 10);
      c.f.rotation.z = Math.sin(t * 14 + c.timer) * 0.15;
    }
  }
  function startClean(viewer) {
    const cfg = CLEANING_CLIENT[ctx.siteId] || CLEANING_CLIENT.reef;
    const m = ctx.makeCreature(cfg.id);
    m.group.rotation.order = 'YXZ';
    m.group.scale.setScalar(cfg.scale);
    const hover = new THREE.Vector3(station.pos.x, station.top + cfg.hover, station.pos.z);
    // 다이버 옆쪽에서 들어와서 다이버 반대쪽으로 떠남
    const side = viewer ? Math.atan2(hover.z - viewer.z, hover.x - viewer.x) + Math.PI / 2 : rand(0, 6.28);
    const from = new THREE.Vector3(hover.x + Math.cos(side) * 24, hover.y + 2, hover.z + Math.sin(side) * 24);
    m.group.position.copy(from);
    group.add(solid(m.group, 1.6, 0.4));
    const len = cfg.id === 'manta' ? 2.6 : 1.8;
    const box = new THREE.Box3().setFromObject(m.group);
    return { kind: 'cleaning', t: 0, focus: hover.clone(), hover, from, side, client: { obj: m.group, m, len: Math.max(len, box.getSize(v).length() * 0.5) }, vel: new THREE.Vector3(), said: 0, cfg };
  }
  function updateClean(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const o = e.client.obj;
    const p = o.position;
    let goal;
    if (T < 12) goal = e.hover;
    else if (T < 36) goal = e.hover;
    else goal = v.set(e.hover.x - Math.cos(e.side) * 40, e.hover.y + 1, e.hover.z - Math.sin(e.side) * 40);
    const want = new THREE.Vector3().copy(goal).sub(p);
    const d = want.length();
    const sp = T < 36 ? Math.min(1.6, d * 0.45) : 1.8 * smooth(T, 36, 40) + 0.2;
    if (d > 0.001) want.multiplyScalar(sp / d);
    e.vel.lerp(want, 1 - Math.exp(-1.2 * dt));
    p.addScaledVector(e.vel, dt);
    const still = smooth(T, 9, 13) * (1 - smooth(T, 35, 38));
    // 멈춰 있는 동안은 몸을 살짝 비스듬히 하고 입·아가미를 벌린 채 가만히 (지느러미만 천천히)
    if (still < 0.5) orient(o, e.vel.x, e.vel.y, e.vel.z, dt, 2);
    o.rotation.x += (-0.12 * still - o.rotation.x * still) * dt * 2;
    o.rotation.z = Math.sin(t * 0.6) * 0.05 + still * 0.06;
    p.y += Math.sin(t * 0.8) * 0.002 * still;
    e.client.m.animate(t * (1 - still * 0.75));
    o.updateMatrixWorld();
    updateStation(dt, t, T > 9 && T < 37 ? e.client : null);
    if (T > 13 && !e.said) {
      e.said = 1;
      ctx.say('🧽 청소 시간이에요', '작은 청소놀래기들이 몸에 붙은 기생충과 죽은 피부를 쪼아 먹어요. 큰 물고기는 잡아먹지 않고 가만히 몸을 맡겨요. 입 안까지 들어가게 해 줄 때도 있어요!');
    }
    e.focus.lerp(T < 36 ? e.hover : p, 1 - Math.exp(-dt));
    if (T > 50) {
      drop(o);
      return false;
    }
    return true;
  }

  // ---------- 🌀 쥐가오리 회오리 ----------
  function startCyclone(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = THREE.MathUtils.clamp(floor + 6, -9, -4.5);
    const mantas = [];
    for (let i = 0; i < 6; i++) {
      const m = ctx.makeCreature('manta');
      m.group.rotation.order = 'YXZ';
      m.group.scale.setScalar(rand(0.5, 0.62));
      m.group.visible = false;
      group.add(solid(m.group, 1.8, 1.2));
      mantas.push({ m, i, ph: (i / 6) * Math.PI * 2, prev: new THREE.Vector3(), loop: -1, loopT: rand(6, 14), vel: new THREE.Vector3() });
    }
    const away = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) : 0;
    return { kind: 'mantacyclone', t: 0, focus: c.clone(), center: c, mantas, away, plankT: 0, said: 0 };
  }
  function updateCyclone(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    const gather = smooth(T, 0, 8);
    const leave = smooth(T, 40, 50);
    // 플랑크톤 기둥
    e.plankT -= dt;
    if (T < 42 && e.plankT < 0) {
      e.plankT = 0.03;
      const a = rand(0, 6.28);
      const r = rand(0, 3.2);
      murk.spawn(c.x + Math.cos(a) * r, c.y + rand(-3, 3), c.z + Math.sin(a) * r, { vx: -Math.sin(a) * 0.6, vz: Math.cos(a) * 0.6, vy: rand(-0.05, 0.1), s: rand(0.12, 0.3), life: 6, a: 0.35 });
    }
    for (const w of e.mantas) {
      const o = w.m.group;
      const ang = w.ph + T * 0.42;
      const r = THREE.MathUtils.lerp(16, 4.2, gather) + Math.sin(T * 0.5 + w.i) * 0.5 + leave * 30;
      const lift = Math.sin(ang * 1.0 + w.i) * 2.2;
      const ax = leave > 0 ? e.away * leave + ang * (1 - leave) : ang;
      v.set(c.x + Math.cos(ax) * r, c.y + lift, c.z + Math.sin(ax) * r);
      if (!o.visible) {
        o.position.copy(v);
        w.prev.copy(v);
        o.visible = true;
      }
      o.position.copy(v);
      w.vel.subVectors(v, w.prev).divideScalar(Math.max(dt, 1e-4));
      w.prev.copy(v);
      orient(o, w.vel.x, w.vel.y, w.vel.z, dt, 5);
      o.rotation.z = -0.35;
      // 가끔 뒤로 공중제비 (3초에 한 바퀴)
      w.loopT -= dt;
      if (w.loop < 0 && w.loopT < 0 && T > 8 && T < 38) w.loop = 0;
      if (w.loop >= 0) {
        w.loop += dt / 3;
        const L = Math.min(w.loop, 1) * Math.PI * 2;
        o.rotation.x -= L;
        o.position.y += (1 - Math.cos(L)) * 1.3;
        if (w.loop >= 1) {
          w.loop = -1;
          w.loopT = rand(8, 16);
        }
      }
      w.m.animate(t * 1.2 + w.i);
    }
    if (T > 10 && !e.said) {
      e.said = 1;
      ctx.say('🌀 꼬리에 꼬리를 물고 빙글빙글', '앞의 쥐가오리가 만든 물살을 뒤따라가며 돌아요. 입을 크게 벌린 채로 플랑크톤을 걸러 먹고 있어요. 공중제비 도는 친구를 찾아봐요!');
    }
    if (T > 54) {
      for (const w of e.mantas) drop(w.m.group);
      return false;
    }
    return true;
  }

  // ---------- 🌸 산호 산란 ----------
  const spawnPts = createParticles(2600, true, '#ff9bb8');
  group.add(spawnPts.points);
  function startSpawning(center) {
    const c = center.clone();
    c.y = ctx.floorY(c.x, c.z);
    return { kind: 'spawning', t: 0, focus: new THREE.Vector3(c.x, c.y + 2.5, c.z), center: c, emit: 0, said: 0 };
  }
  function updateSpawning(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const c = e.center;
    const rate = smooth(T, 2, 6) * (1 - smooth(T, 26, 32)) * 150;
    e.emit += rate * dt;
    while (e.emit >= 1) {
      e.emit -= 1;
      const a = rand(0, 6.28);
      const r = Math.sqrt(Math.random()) * 7;
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      spawnPts.spawn(x, ctx.floorY(x, z) + rand(0.3, 1), z, { vy: rand(0.3, 0.55), s: rand(0.1, 0.16), life: rand(24, 34), froth: rand(8, 14), top: -0.15, a: 1 });
    }
    e.focus.y = c.y + 2.5 + smooth(T, 8, 30) * 3;
    if (T > 14 && !e.said) {
      e.said = 1;
      ctx.say('🌸 알 덩어리가 눈처럼 떠올라요', '작은 분홍 구슬 하나에 알과 정자가 함께 들어 있어요. 위로 떠오르면서 터지고, 다른 산호의 것과 만나야 아기 산호가 돼요.');
    }
    return T < 52;
  }

  // ---------- 🐢 아기 거북 ----------
  function startHatch(center, viewer) {
    const c = center.clone();
    // 다이버 옆쪽 먼 곳(해변 쪽)에서 나와 다이버 앞을 지나 먼바다로
    const dir = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) + Math.PI / 2 : 0;
    const babies = [];
    for (let i = 0; i < 12; i++) {
      const m = ctx.makeCreature('turtle');
      m.group.rotation.order = 'YXZ';
      m.group.scale.setScalar(0.11 + Math.random() * 0.02);
      const lane = rand(-3.5, 3.5);
      const start = -16 - i * rand(1.2, 2.2);
      m.group.position.set(c.x + Math.cos(dir) * start - Math.sin(dir) * lane, rand(-0.5, -1.4), c.z + Math.sin(dir) * start + Math.cos(dir) * lane);
      group.add(solid(m.group, 0.3, 0.3));
      babies.push({ m, sp: rand(1.1, 1.5), lane, ph: rand(0, 6), y0: m.group.position.y });
    }
    return { kind: 'hatchlings', t: 0, focus: new THREE.Vector3(c.x, -0.9, c.z), center: c, dir, babies, said: 0 };
  }
  function updateHatch(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const dx = Math.cos(e.dir);
    const dz = Math.sin(e.dir);
    let mid = 0;
    for (const b of e.babies) {
      const o = b.m.group;
      o.position.x += dx * b.sp * dt;
      o.position.z += dz * b.sp * dt;
      o.position.y = b.y0 + Math.sin(t * 2.2 + b.ph) * 0.12;
      orient(o, dx, Math.cos(t * 2.2 + b.ph) * 0.1, dz, dt, 6);
      o.rotation.z = Math.sin(t * 7 + b.ph) * 0.12;
      b.m.animate(t * 3.2 + b.ph); // 앞발을 바쁘게 퍼덕퍼덕
      mid += (o.position.x - e.center.x) * dx + (o.position.z - e.center.z) * dz;
    }
    mid /= e.babies.length;
    // 무리 가운데를 따라가며 봄
    e.focus.set(e.center.x + dx * mid, -0.9, e.center.z + dz * mid);
    if (T > 15 && !e.said) {
      e.said = 1;
      ctx.say('🐢 수면 바로 아래로 헤엄쳐요', '아기 거북은 숨 쉬러 자주 올라와야 해서 수면 가까이 다녀요. 달빛과 파도 방향을 보고 먼바다 쪽을 알아낸대요.');
    }
    if (T > 44) {
      for (const b of e.babies) drop(b.m.group);
      return false;
    }
    return true;
  }

  // ---------- 🪼 해파리 떼 ----------
  function startJelly(center, viewer) {
    const c = center.clone();
    const floor = ctx.floorY(c.x, c.z);
    c.y = THREE.MathUtils.clamp(floor + 4, -6, -2.5);
    const dir = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) + Math.PI / 2 : 0;
    const packs = [];
    for (let i = 0; i < 4; i++) {
      const m = ctx.makeCreature('moonjelly');
      m.group.position.set(c.x - Math.cos(dir) * (14 + i * 3) + rand(-3, 3), c.y + rand(-1.5, 1.5), c.z - Math.sin(dir) * (14 + i * 3) + rand(-3, 3));
      m.group.scale.setScalar(rand(0.9, 1.2));
      group.add(solid(m.group, 1.2, 0.8));
      packs.push({ m, ph: rand(0, 6) });
    }
    return { kind: 'jellybloom', t: 0, focus: c.clone(), center: c, dir, packs, said: 0 };
  }
  function updateJelly(e, dt, t) {
    e.t += dt;
    const T = e.t;
    const dx = Math.cos(e.dir) * 0.75;
    const dz = Math.sin(e.dir) * 0.75;
    let cx = 0;
    let cz = 0;
    for (const p of e.packs) {
      const o = p.m.group;
      o.position.x += dx * dt;
      o.position.z += dz * dt;
      o.position.y += Math.sin(t * 0.4 + p.ph) * 0.003;
      p.m.animate(t + p.ph);
      cx += o.position.x;
      cz += o.position.z;
    }
    e.focus.set(cx / e.packs.length, e.center.y, cz / e.packs.length);
    if (T > 16 && !e.said) {
      e.said = 1;
      ctx.say('🪼 우산을 오므렸다 폈다', '해파리는 우산을 오므려 물을 밀어내며 조금씩 나아가요. 그래도 대부분은 바닷물이 흐르는 대로 실려 가요.');
    }
    if (T > 50) {
      for (const p of e.packs) drop(p.m.group);
      return false;
    }
    return true;
  }

  return {
    get current() {
      return ev;
    },
    start(kind, center, viewer) {
      if (ev) return ev;
      const starts = {
        lava: () => startLava(center),
        baitball: () => startBait(center, viewer, ctx.siteId),
        bubblenet: () => startNet(center, viewer),
        cleaning: () => (station ? startClean(viewer) : null),
        mantacyclone: () => startCyclone(center, viewer),
        spawning: () => startSpawning(center),
        hatchlings: () => startHatch(center, viewer),
        jellybloom: () => startJelly(center, viewer)
      };
      ev = starts[kind]?.() || null;
      return ev;
    },
    update(dt, t, px) {
      bubbles.points.material.uniforms.uPx.value = px;
      murk.points.material.uniforms.uPx.value = px;
      spawnPts.points.material.uniforms.uPx.value = px;
      bubbles.update(dt, t, 0.18);
      murk.update(dt, t, 0.1);
      spawnPts.update(dt, t, 0.06);
      if (ev?.kind !== 'cleaning') updateStation(dt, t, null);
      if (!ev) return null;
      const updates = { lava: updateLava, baitball: updateBait, bubblenet: updateNet, cleaning: updateClean, mantacyclone: updateCyclone, spawning: updateSpawning, hatchlings: updateHatch, jellybloom: updateJelly };
      const going = updates[ev.kind](ev, dt, t);
      keepAboveFloor();
      if (!going) {
        const done = ev;
        ev = null;
        return { ended: done };
      }
      return null;
    },
    station,
    dispose() {
      crust.dispose();
      lump.dispose();
    }
  };
}
