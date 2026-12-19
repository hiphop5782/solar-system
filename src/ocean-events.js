import * as THREE from 'three';

// 바닷속 특별한 순간(한 번씩 벌어지는 사건). 바다마다 SITE_EVENTS 에 적힌 사건이 가끔 일어남.
//  - lava: 하와이 바닥 틈에서 용암이 '베개 모양'으로 밀려 나와 식으며 굳음. 실제 분출은 물을 흐리고 생물에게 위험해서
//          저절로 일어나지 않고 버튼을 눌렀을 때만 잠깐 보여 주며, 끝나면 흔적 없이 사라짐
//  - bubblenet: 혹등고래 무리가 멸치 떼 아래를 빙글빙글 돌며 거품 커튼을 치고, 한꺼번에 입을 벌리고 솟구침
// ocean.js 가 createEventStage(...) 로 무대를 만들고 매 프레임 update 를 부름.

export const SITE_EVENTS = { hawaii: ['lava', 'bubblenet'] };

export const EVENT_INFO = {
  lava: {
    emoji: '🌋',
    button: '🌋 용암 분출 보기',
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
    button: '🐋 고래 사냥 보기',
    auto: true,
    title: '🐋 혹등고래가 사냥을 시작해요!',
    desc: '멸치 떼가 공처럼 뭉쳤어요. 혹등고래들이 그 아래를 빙글빙글 돌며 거품을 뿜어 "거품 그물"을 쳐요. 잘 봐요!',
    end: '🐋 거품 그물 사냥 끝!',
    endDesc: '거품 커튼에 갇힌 멸치 떼를 고래들이 아래에서 한입에 삼켰어요. 혹등고래는 이렇게 친구들과 힘을 모아 사냥해요.',
    dist: 24,
    keep: 19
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
    group.add(ball.group);
    const whales = [0, 1, 2].map((i) => {
      const w = ctx.makeCreature('humpback');
      w.group.rotation.order = 'YXZ';
      w.group.scale.setScalar(i === 0 ? 0.75 : 0.65);
      w.group.visible = false;
      group.add(w.group);
      return { ...w, i, ph: (i * Math.PI * 2) / 3, prev: new THREE.Vector3(), emit: 0 };
    });
    const deep = Math.max(floor + 4.5, c.y - 9);
    // 사냥이 끝나면 다이버 반대쪽으로 흩어짐
    const away = viewer ? Math.atan2(c.z - viewer.z, c.x - viewer.x) : Math.random() * Math.PI * 2;
    return { kind: 'bubblenet', t: 0, focus: c.clone(), center: c, ball, whales, deep, away, said: 0, songT: 2, done: false };
  }

  function placeWhale(w, x, y, z, e, dt) {
    const g = w.group;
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
      for (const w of e.whales) w.group.visible = false;
      e.ball.group.visible = false;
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
      ev = kind === 'lava' ? startLava(center) : startNet(center, viewer);
      return ev;
    },
    update(dt, t, px) {
      bubbles.points.material.uniforms.uPx.value = px;
      murk.points.material.uniforms.uPx.value = px;
      bubbles.update(dt, t, 0.18);
      murk.update(dt, t, 0.1);
      if (!ev) return null;
      const going = ev.kind === 'lava' ? updateLava(ev, dt, t) : updateNet(ev, dt, t);
      if (!going) {
        const done = ev;
        ev = null;
        return { ended: done };
      }
      return null;
    },
    dispose() {
      crust.dispose();
      lump.dispose();
    }
  };
}
