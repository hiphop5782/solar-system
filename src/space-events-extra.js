// 우주 이벤트 추가분 (클로드): events.js 의 이벤트 틀(배너·재생·끝내기)에 끼워 넣어 씀
//  - 'solar-storm': 태양 폭풍과 오로라 — 플레어 → 코로나 질량 방출(CME) → 지구 자기장 방패 → 극지방 오로라
//  - 'dart': DART 소행성 충돌 실험 — 디디모스·디모르포스 쌍소행성, 충돌, 돌가루 꼬리, 공전 주기 변화
// 시간은 재생 중일 때만 흐름(일시정지 버튼과 같이 멈춤). 카메라는 장면이 바뀔 때만 몇 초 동안 옮겨 주고
// 나머지는 자유롭게 돌려 볼 수 있음. 우주 여행(자동) 중에는 여행 카메라가 getFocus 를 따라감.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildDartModel } from './probe-models.js?v=290';

const TYPES = new Set(['solar-storm', 'dart']);
const STORM_LEN = 46;
const DART_LEN = 44;
const UP = new THREE.Vector3(0, 1, 0);

let glowTex = null;
function getGlowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,240,200,0.8)');
  grad.addColorStop(0.6, 'rgba(255,170,80,0.25)');
  grad.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

// 둥근 점(입자) 무늬
let dotTex = null;
function getDotTexture() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

// 울퉁불퉁한 소행성: 공을 여러 겹 물결로 찌그러뜨림. ridge 는 적도 둘레 볼록 띠(디디모스 같은 팽이 모양)
function rockGeometry(radius, { squash = 1, ridge = 0, seed = 1, bumps = 0.16, detail = 4 } = {}) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const geo = mergeVertices(ico); // 이웃 면이 꼭짓점을 같이 써야 매끈하게 음영이 짐
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  const waves = Array.from({ length: 9 }, (_, i) => {
    const r = (k) => Math.sin(seed * 12.9898 + i * 78.233 + k * 37.719) * 43758.5453 % 1;
    return { d: new THREE.Vector3(r(1), r(2), r(3)).normalize(), f: 1.5 + Math.abs(r(4)) * (i < 4 ? 3 : 9), ph: r(5) * 6.28, a: (i < 4 ? 1 : 0.35) / (1 + i * 0.4) };
  });
  // 크레이터: 몇 군데를 오목하게
  const craters = Array.from({ length: 7 }, (_, i) => ({
    d: new THREE.Vector3(Math.sin(seed + i * 2.1), Math.cos(seed * 1.7 + i * 1.3), Math.sin(seed * 0.7 + i * 3.7)).normalize(),
    r: 0.18 + 0.12 * Math.abs(Math.sin(seed * 3 + i))
  }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let h = 0;
    for (const w of waves) h += Math.sin(v.dot(w.d) * w.f + w.ph) * w.a;
    let cr = 0;
    for (const c of craters) {
      const d = v.distanceTo(c.d) / c.r;
      if (d < 1.25) cr += d < 1 ? -(1 - d * d) * 0.6 : (1.25 - d) * 0.8; // 오목 + 둘레 테
    }
    const lat = v.y;
    const r = 1 + h * bumps + cr * bumps * 0.55 + ridge * Math.exp(-((lat / 0.22) ** 2));
    p.setXYZ(i, v.x * r * radius, v.y * r * radius * squash, v.z * r * radius);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createExtraSpaceEvents({ scene, camera, controls, state, bodyEntries, getBodyWorldPos, showBanner, alignBodyToWorldX }) {
  const titleEl = document.getElementById('event-title');
  const descEl = document.getElementById('event-desc');
  const progressBar = document.getElementById('event-progress-bar');

  let type = null;
  let t = 0;
  let stage = -1;
  let tourCam = false;
  const focus = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const earthPos = new THREE.Vector3();
  // 장면이 바뀔 때 카메라를 부드럽게 옮김
  const move = { left: 0, dur: 0, fromP: new THREE.Vector3(), fromT: new THREE.Vector3(), toP: new THREE.Vector3(), toT: new THREE.Vector3() };
  function moveCamera(pos, target, dur = 3.5) {
    if (tourCam) return;
    move.fromP.copy(camera.position);
    move.fromT.copy(controls.target);
    move.toP.copy(pos);
    move.toT.copy(target);
    move.dur = move.left = dur;
  }
  function stepCamera(dt) {
    if (tourCam || move.left <= 0) return;
    move.left = Math.max(0, move.left - dt);
    const k = THREE.MathUtils.smootherstep(1 - move.left / move.dur, 0, 1);
    camera.position.lerpVectors(move.fromP, move.toP, k);
    controls.target.lerpVectors(move.fromT, move.toT, k);
  }
  function say(desc, title) {
    if (title) titleEl.textContent = title;
    if (desc && descEl.textContent !== desc) descEl.textContent = desc;
  }

  // ======================= 태양 폭풍과 오로라 =======================
  const storm = new THREE.Group();
  storm.visible = false;
  scene.add(storm);

  // 플레어 번쩍임
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xfff2c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  storm.add(flare);
  // 홍염 고리(자기장을 따라 솟아오른 뜨거운 가스)
  const loopCurve = new THREE.CatmullRomCurve3(
    Array.from({ length: 13 }, (_, i) => {
      const a = (i / 12) * Math.PI;
      return new THREE.Vector3(Math.sin(a) * 0.9, Math.cos(a) * 1.3, 0); // x: 높이, y: 두 발 사이 (옆에서 보면 아치)
    })
  );
  const promMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const prominence = new THREE.Mesh(new THREE.TubeGeometry(loopCurve, 60, 0.13, 10), promMat);
  storm.add(prominence);
  const promGlow = new THREE.Mesh(new THREE.TubeGeometry(loopCurve, 60, 0.32, 10), new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
  prominence.add(promGlow);

  // CME 입자
  const CME_N = 2200;
  const CME_K = 1.3; // 입자 빠르기 배율: 태양에서 지구까지 약 10초
  const cmePos = new Float32Array(CME_N * 3);
  const cmeCol = new Float32Array(CME_N * 3);
  const cmeVel = Array.from({ length: CME_N }, () => new THREE.Vector3());
  const cmeInfo = Array.from({ length: CME_N }, () => ({ leak: false, alive: true, born: 0, life: 1 }));
  const cmeGeo = new THREE.BufferGeometry();
  cmeGeo.setAttribute('position', new THREE.BufferAttribute(cmePos, 3));
  cmeGeo.setAttribute('color', new THREE.BufferAttribute(cmeCol, 3));
  const cme = new THREE.Points(cmeGeo, new THREE.PointsMaterial({ size: 0.32, map: getDotTexture(), vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  cme.frustumCulled = false;
  storm.add(cme);

  // 지구 자기권(태양 쪽은 눌리고 반대쪽은 길게 늘어난 방패): Shue 모형 r = r0 (2 / (1 + cos θ))^0.58
  const RM = 3.2; // 태양 쪽 경계까지 지구 반지름의 몇 배 (실제는 약 10배, 화면에선 작게)
  const shellPts = [];
  for (let i = 0; i <= 40; i++) {
    const th = (i / 40) * 2.55;
    const r = RM * (2 / (1 + Math.cos(th))) ** 0.58;
    shellPts.push(new THREE.Vector2(Math.sin(th) * r, Math.cos(th) * r));
  }
  const shellMat = new THREE.ShaderMaterial({
    uniforms: { uHit: { value: 0 }, uTime: { value: 0 }, uShow: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ vec4 w = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-w.xyz); vY = position.y; gl_Position = projectionMatrix * w; }`,
    fragmentShader: `uniform float uHit; uniform float uTime; uniform float uShow; varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2);
        float rip = 0.6 + 0.4 * sin(vY * 2.5 - uTime * 3.0);
        float front = smoothstep(-2.0, 3.0, vY);
        float a = (0.22 + 0.9 * uHit * rip * front) * f * uShow;
        gl_FragColor = vec4(mix(vec3(0.3,0.65,1.0), vec3(0.6,0.95,1.0), uHit) , a); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const shell = new THREE.Mesh(new THREE.LatheGeometry(shellPts, 48), shellMat);
  storm.add(shell); // 위치·방향은 매 프레임 지구 기준으로 (lathe 축 +Y → 태양 쪽)

  // 자기력선 (쌍극자: r = L sin²λ, 낮 쪽은 눌리고 밤 쪽은 늘어남) — 지구 기울기 무리에 붙임
  const fieldLines = new THREE.Group();
  const fieldMat = new THREE.LineBasicMaterial({ color: 0x5fb8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const L of [1.7, 2.4, 3.1]) {
    for (let k = 0; k < 8; k++) {
      const phi = (k / 8) * Math.PI * 2;
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const th = 0.18 + (i / 48) * (Math.PI - 0.36); // 극에서 극까지 (θ: 북극에서 잰 각)
        const r = L * Math.sin(th) ** 2;
        if (r < 1.02) continue;
        pts.push(new THREE.Vector3(Math.sin(th) * Math.cos(phi) * r, Math.cos(th) * r, Math.sin(th) * Math.sin(phi) * r));
      }
      if (pts.length > 2) fieldLines.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), fieldMat));
    }
  }

  // 오로라 고리: 북극·남극 둘레(극에서 약 23°) 지표에서 위로 서 있는 빛의 커튼
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
    vertexShader: `attribute float aH; attribute float aPhi; varying float vH; varying float vPhi;
      void main(){ vH = aH; vPhi = aPhi; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uTime; uniform float uLevel; varying float vH; varying float vPhi;
      void main(){
        float folds = 0.55 + 0.45 * sin(vPhi * 9.0 + uTime * 0.9 + sin(vPhi * 3.0 - uTime * 0.4) * 2.0);
        float rays = 0.75 + 0.25 * sin(vPhi * 70.0 + uTime * 2.3);
        vec3 green = vec3(0.25, 1.0, 0.45);
        vec3 red = vec3(1.0, 0.25, 0.35);
        vec3 violet = vec3(0.55, 0.35, 1.0);
        vec3 c = mix(mix(violet, green, smoothstep(0.0, 0.18, vH)), red, smoothstep(0.45, 0.95, vH));
        float a = uLevel * folds * rays * smoothstep(0.0, 0.08, vH) * (1.0 - smoothstep(0.55, 1.0, vH)) * 0.95;
        gl_FragColor = vec4(c, a); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  function auroraRing(north) {
    const SEG = 160;
    const pos = [];
    const hs = [];
    const phis = [];
    const idx = [];
    for (let i = 0; i <= SEG; i++) {
      const phi = (i / SEG) * Math.PI * 2;
      const colat = 0.4 + 0.05 * Math.sin(phi * 3 + 1) + 0.035 * Math.sin(phi * 7); // 극에서 약 23°, 물결치며
      for (const h of [0, 1]) {
        const r = 1.012 + h * 0.16;
        const y = Math.cos(colat) * r * (north ? 1 : -1);
        const s = Math.sin(colat) * r;
        pos.push(Math.cos(phi) * s, y, Math.sin(phi) * s);
        hs.push(h);
        phis.push(phi);
      }
      if (i < SEG) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aH', new THREE.Float32BufferAttribute(hs, 1));
    g.setAttribute('aPhi', new THREE.Float32BufferAttribute(phis, 1));
    g.setIndex(idx);
    return new THREE.Mesh(g, auroraMat);
  }
  const aurora = new THREE.Group();
  aurora.add(auroraRing(true), auroraRing(false));
  const earthAttach = new THREE.Group(); // 지구 기울기 무리에 붙는 것(오로라·자기력선)
  earthAttach.add(aurora, fieldLines);

  let auroraLevel = 0;
  let hitLevel = 0;
  const sunDir = new THREE.Vector3();

  function startStorm() {
    const earthEntry = bodyEntries.get('earth');
    alignBodyToWorldX(earthEntry, 0);
    state.isPlaying = true;
    state.speedMultiplier = 0.004; // 행성은 거의 멈춰 있게 (지구 자전만 천천히)
    storm.visible = true;
    const R = sunRadius();
    earthAttach.scale.setScalar(earthEntry.mesh.scale.x);
    earthEntry.tiltGroup.add(earthAttach);
    getBodyWorldPos('earth', earthPos);
    sunDir.copy(earthPos).normalize();
    // 입자 처음 자리: 태양 표면 지구 쪽
    for (let i = 0; i < CME_N; i++) {
      cmeInfo[i].alive = false;
      cmePos[i * 3 + 1] = -9999;
    }
    cmeGeo.attributes.position.needsUpdate = true;
    auroraLevel = 0;
    hitLevel = 0;
    stage = -1;
    showBanner('☀️ 태양 폭풍과 오로라', '태양이 크게 폭발하면 어떤 일이 생길까요? 태양에서 지구까지, 폭풍이 지나가는 길을 따라가 봐요!', true);
    const side = new THREE.Vector3(0, 0, 1);
    camera.position.copy(sunDir).multiplyScalar(R + 16).addScaledVector(side, 20).addScaledVector(UP, 7);
    controls.target.copy(sunDir).multiplyScalar(R * 1.1);
  }

  function sunRadius() {
    const s = bodyEntries.get('sun');
    return s ? s.mesh.scale.x : 8.5;
  }

  function launchCme(R) {
    // 원뿔(약 25°) 모양으로 퍼져 나가는 플라스마 구름
    const side = new THREE.Vector3().crossVectors(sunDir, UP).normalize();
    for (let i = 0; i < CME_N; i++) {
      const a = Math.random() * Math.PI * 2;
      const spread = Math.sqrt(Math.random()) * 0.44;
      const d = tmp.copy(sunDir).applyAxisAngle(UP, Math.cos(a) * spread).applyAxisAngle(side, Math.sin(a) * spread).normalize();
      const shellBias = Math.random() < 0.7 ? 1 : 0.75 + Math.random() * 0.25; // 대부분은 앞쪽 껍질, 일부는 안쪽
      cmeVel[i].copy(d).multiplyScalar(1.55 * shellBias * (0.92 + Math.random() * 0.16));
      const p = tmp2.copy(d).multiplyScalar(R * 1.02);
      cmePos[i * 3] = p.x;
      cmePos[i * 3 + 1] = p.y;
      cmePos[i * 3 + 2] = p.z;
      cmeInfo[i].alive = true;
      cmeInfo[i].leak = Math.random() < 0.06;
      cmeInfo[i].born = t + Math.random() * 1.2;
      cmeInfo[i].life = 1;
      const warm = Math.random();
      cmeCol[i * 3] = 1;
      cmeCol[i * 3 + 1] = 0.55 + warm * 0.35;
      cmeCol[i * 3 + 2] = 0.2 + warm * 0.3;
    }
    cmeGeo.attributes.color.needsUpdate = true;
  }

  function updateStorm(dt) {
    const R = sunRadius();
    const earthEntry = bodyEntries.get('earth');
    getBodyWorldPos('earth', earthPos);
    sunDir.copy(earthPos).normalize();
    const Re = earthEntry.mesh.scale.x;
    const sunSide = new THREE.Vector3().copy(sunDir).negate(); // 지구에서 태양 쪽
    const side = new THREE.Vector3(0, 0, 1);

    // 장면 바뀜
    const st = t < 7 ? 0 : t < 19 ? 1 : t < 30 ? 2 : 3;
    if (st !== stage) {
      stage = st;
      if (st === 0) {
        say('🔥 1단계: 태양 표면에서 자기장이 꼬이고 터지며 "플레어"가 번쩍! 이 빛은 8분 20초 만에 지구에 도착해요.');
      } else if (st === 1) {
        launchCme(R);
        say('💨 2단계: 수십억 톤의 뜨거운 플라스마 구름(코로나 질량 방출, CME)이 우주로 뿜어져 나와요. 초속 수백~2,000km로 날아가 보통 1~3일 뒤 지구에 닿아요.');
        const mid = tmp2.copy(sunDir).multiplyScalar((R + earthPos.length()) * 0.5);
        moveCamera(mid.clone().addScaledVector(side, 30).addScaledVector(UP, 9), mid, 4);
      } else if (st === 2) {
        say('🛡️ 3단계: 지구 자기장이 방패(자기권)처럼 막아 줘요! 대부분의 입자는 방패를 따라 옆으로 미끄러져 흘러가요.');
        moveCamera(earthPos.clone().addScaledVector(side, 11).addScaledVector(UP, 4).addScaledVector(sunDir, -3), earthPos.clone(), 4);
      } else {
        say('🌌 4단계: 방패 틈으로 새어 든 입자가 자기력선을 따라 북극·남극으로 내려와 공기와 부딪히며 빛나요. 이게 오로라! 초록은 산소, 높은 곳의 붉은빛도 산소, 보랏빛은 질소예요. 2024년 5월 큰 태양 폭풍 때는 우리나라에서도 붉은 오로라가 사진에 찍혔어요.');
        const axis = tmp2.set(0, 1, 0).applyQuaternion(earthEntry.tiltGroup.getWorldQuaternion(new THREE.Quaternion()));
        moveCamera(earthPos.clone().addScaledVector(axis, Re * 3.1).addScaledVector(sunDir, Re * 2.6).addScaledVector(side, Re * 1.2), earthPos.clone().addScaledVector(axis, Re * 0.55), 5);
      }
    }
    progressBar.style.width = `${Math.min(100, (t / STORM_LEN) * 100)}%`;

    // 플레어·홍염
    const surf = tmp2.copy(sunDir).multiplyScalar(R * 1.0);
    flare.position.copy(surf).addScaledVector(sunDir, 0.6);
    const flash = t < 7 ? smooth(1.5, 3.2, t) * (1 - smooth(4.2, 7, t)) : 0;
    flare.material.opacity = flash;
    flare.scale.setScalar(4 + flash * 10 + Math.sin(t * 20) * flash * 0.6);
    prominence.position.copy(surf);
    prominence.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), sunDir);
    const grow = smooth(0, 3, t);
    const erupt = smooth(4.5, 9, t);
    prominence.scale.set(R * 0.3 * (0.2 + grow * 0.8 + erupt * 2.5), R * 0.3 * (1 + erupt * 0.8), R * 0.3);
    promMat.opacity = 0.9 * (1 - smooth(6.5, 10, t));
    promGlow.material.opacity = 0.25 * (1 - smooth(6.5, 10, t));
    prominence.visible = t < 10.5;

    // CME 입자 이동 + 자기권에서 비켜 감
    let reached = 0;
    if (stage >= 1) {
      const rm = RM * Re;
      for (let i = 0; i < CME_N; i++) {
        const info = cmeInfo[i];
        if (!info.alive || t < info.born) continue;
        const v = cmeVel[i];
        let x = cmePos[i * 3];
        let y = cmePos[i * 3 + 1];
        let z = cmePos[i * 3 + 2];
        x += v.x * dt * CME_K;
        y += v.y * dt * CME_K;
        z += v.z * dt * CME_K;
        const qx = x - earthPos.x;
        const qy = y - earthPos.y;
        const qz = z - earthPos.z;
        const d = Math.hypot(qx, qy, qz);
        if (d < rm * 1.6) {
          reached++;
          if (info.leak) {
            // 극 쪽으로 빨려 들어감
            const axis = tmp2.set(0, 1, 0).applyQuaternion(earthEntry.tiltGroup.quaternion);
            const pole = qy * axis.y + qx * axis.x + qz * axis.z >= 0 ? 1 : -1;
            const tx = earthPos.x + axis.x * Re * 1.1 * pole - x;
            const ty = earthPos.y + axis.y * Re * 1.1 * pole - y;
            const tz = earthPos.z + axis.z * Re * 1.1 * pole - z;
            const tl = Math.hypot(tx, ty, tz) || 1;
            v.lerp(tmp2.set(tx / tl, ty / tl, tz / tl).multiplyScalar(0.9), Math.min(1, dt * 3));
            if (tl < Re * 0.35) {
              info.alive = false;
              y = -9999;
              auroraLevel = Math.min(1, auroraLevel + 0.012);
            }
          } else {
            // 경계면 r(θ) 안으로는 못 들어오고 표면을 따라 꼬리 쪽으로
            const ct = (qx * sunSide.x + qy * sunSide.y + qz * sunSide.z) / Math.max(d, 1e-4);
            const rb = rm * (2 / (1 + Math.max(-0.7, ct))) ** 0.58;
            if (d < rb) {
              const nx = qx / d;
              const ny = qy / d;
              const nz = qz / d;
              x = earthPos.x + nx * rb;
              y = earthPos.y + ny * rb;
              z = earthPos.z + nz * rb;
              const vn = v.x * nx + v.y * ny + v.z * nz;
              if (vn < 0) v.set(v.x - vn * nx, v.y - vn * ny, v.z - vn * nz);
              v.addScaledVector(sunDir, dt * 0.6);
              hitLevel = Math.min(1, hitLevel + 0.004);
            }
          }
        }
        // 멀리 지나간 입자는 서서히 사라짐
        if (x * sunDir.x + y * sunDir.y + z * sunDir.z > earthPos.length() + 18) {
          info.alive = false;
          y = -9999;
        }
        cmePos[i * 3] = x;
        cmePos[i * 3 + 1] = y;
        cmePos[i * 3 + 2] = z;
      }
      cmeGeo.attributes.position.needsUpdate = true;
    }
    cme.material.opacity = 0.9 * (1 - smooth(40, 46, t));

    // 자기권 방패
    shell.position.copy(earthPos);
    shell.quaternion.setFromUnitVectors(UP, sunSide);
    shell.scale.setScalar(Re);
    hitLevel = Math.max(0, hitLevel - dt * 0.35);
    shellMat.uniforms.uHit.value = THREE.MathUtils.clamp(hitLevel * 1.6, 0, 1);
    shellMat.uniforms.uTime.value = t;
    shellMat.uniforms.uShow.value = smooth(14, 20, t) * (1 - smooth(38, 44, t) * 0.6);
    fieldMat.opacity = 0.26 * smooth(18, 23, t) * (1 - smooth(36, 42, t) * 0.7);
    // 지구 자기력선: 낮 쪽은 눌리고 밤 쪽은 늘어나 보이게 (지구 기울기 무리 안에서 태양 방향 쪽 비율)
    fieldLines.scale.setScalar(1 - 0.12 * shellMat.uniforms.uHit.value);
    if (reached > 40 && t > 24) auroraLevel = Math.min(1, auroraLevel + dt * 0.12);
    auroraMat.uniforms.uLevel.value = auroraLevel;
    auroraMat.uniforms.uTime.value = t;
    focusOf('solar-storm', focus, R);
  }

  function stopStorm() {
    storm.visible = false;
    earthAttach.parent?.remove(earthAttach);
    auroraLevel = 0;
    auroraMat.uniforms.uLevel.value = 0;
  }

  // ======================= DART 소행성 충돌 =======================
  const dartWorld = new THREE.Group();
  dartWorld.visible = false;
  scene.add(dartWorld);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8c8580, roughness: 0.95, metalness: 0.02, emissive: 0x16130f });
  const didymos = new THREE.Mesh(rockGeometry(1.0, { squash: 0.86, ridge: 0.12, seed: 3.1, bumps: 0.09, detail: 6 }), rockMat);
  const dimorphos = new THREE.Mesh(rockGeometry(0.3, { squash: 0.72, seed: 7.7, bumps: 0.2, detail: 5 }), rockMat);
  dartWorld.add(didymos, dimorphos);
  const ORBIT_R0 = 2.7;
  const ORBIT_R1 = 2.4;
  const ORBIT_T0 = 11; // 화면 속 한 바퀴(초) — 실제 11시간 55분
  const ORBIT_T1 = 9.2; // 충돌 뒤 (실제는 4% 짧아졌지만 화면에선 잘 보이게 크게)
  const ringGeo = (r) => new THREE.BufferGeometry().setFromPoints(Array.from({ length: 129 }, (_, i) => new THREE.Vector3(Math.cos((i / 128) * Math.PI * 2) * r, 0, Math.sin((i / 128) * Math.PI * 2) * r)));
  const oldOrbit = new THREE.Line(ringGeo(ORBIT_R0), new THREE.LineDashedMaterial({ color: 0x93c5fd, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.8 }));
  oldOrbit.computeLineDistances();
  const newOrbit = new THREE.Line(ringGeo(ORBIT_R1), new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0 }));
  dartWorld.add(oldOrbit, newOrbit);
  const dart = buildDartModel();
  dartWorld.add(dart.group);
  // 리시아큐브(이탈리아 꼬마 위성): 작은 상자 + 날개
  const cube = new THREE.Group();
  cube.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.09), new THREE.MeshStandardMaterial({ color: 0xbfc5cc, metalness: 0.4, roughness: 0.4, emissive: 0x111111 })));
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.004, 0.08), new THREE.MeshStandardMaterial({ color: 0x1f3a8a, metalness: 0.4, roughness: 0.35, emissive: 0x050a1a }));
    w.position.x = s * 0.09;
    cube.add(w);
  }
  dartWorld.add(cube);
  const boom = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  dartWorld.add(boom);
  // 튀어 나간 돌가루
  const EJ_N = 2600;
  const ejPos = new Float32Array(EJ_N * 3);
  const ejVel = Array.from({ length: EJ_N }, () => new THREE.Vector3());
  const ejGeo = new THREE.BufferGeometry();
  ejGeo.setAttribute('position', new THREE.BufferAttribute(ejPos, 3));
  const ejecta = new THREE.Points(ejGeo, new THREE.PointsMaterial({ size: 0.07, map: getDotTexture(), color: 0xd8cbb8, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true }));
  ejecta.frustumCulled = false;
  dartWorld.add(ejecta);

  const IMPACT_T = 22;
  const dartFrom = new THREE.Vector3();
  const dartHit = new THREE.Vector3();
  const awaySun = new THREE.Vector3();
  const litSide = new THREE.Vector3();
  const camOff = (sun, side, up) => new THREE.Vector3().addScaledVector(awaySun, -sun).addScaledVector(litSide, side).addScaledVector(UP, up);
  let orbitAng = 0;
  let orbitR = ORBIT_R0;
  let orbitT = ORBIT_T0;
  let impacted = false;

  function dimorphosAt(ang, r, out) {
    return out.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
  }

  function startDart() {
    state.isPlaying = true;
    state.speedMultiplier = 0.004;
    alignBodyToWorldX(bodyEntries.get('earth'), 0);
    getBodyWorldPos('earth', earthPos);
    // 실제로는 지구에서 1,100만 km 떨어진 곳 — 화면에선 지구 바깥쪽(태양 반대편) 곁에 크게 놓음
    const out = earthPos.clone().normalize();
    dartWorld.position.copy(earthPos).addScaledVector(out, 4.5).add(new THREE.Vector3(0, 3.4, 0)).addScaledVector(new THREE.Vector3(-out.z, 0, out.x), -4);
    dartWorld.updateMatrixWorld(true);
    awaySun.copy(dartWorld.position).normalize();
    litSide.set(-awaySun.z, 0, awaySun.x); // 햇빛 받는 쪽에서 보도록 카메라 자리 기준
    dartWorld.visible = true;
    orbitAng = 0.4;
    orbitR = ORBIT_R0;
    orbitT = ORBIT_T0;
    impacted = false;
    newOrbit.material.opacity = 0;
    oldOrbit.material.opacity = 0.8;
    // 충돌 순간 디모르포스가 있을 곳을 미리 계산해서 거기로 곧장 날아가게
    dimorphosAt(orbitAng + ((Math.PI * 2) / ORBIT_T0) * IMPACT_T, ORBIT_R0, dartHit);
    // DART 는 디모르포스 공전 방향과 거의 정면으로 마주 오며 부딪힘 (궤도를 늦추려고)
    const tangent = new THREE.Vector3(-dartHit.z, 0, dartHit.x).normalize(); // 공전 방향
    dartFrom.copy(dartHit).addScaledVector(tangent, 26).add(new THREE.Vector3(0, 4, 0)).addScaledVector(dartHit.clone().normalize(), 6);
    dart.group.visible = true;
    cube.visible = true;
    boom.material.opacity = 0;
    ejecta.material.opacity = 0;
    for (let i = 0; i < EJ_N; i++) ejPos[i * 3 + 1] = -9999;
    ejGeo.attributes.position.needsUpdate = true;
    stage = -1;
    showBanner('💥 DART 소행성 충돌 실험', '2022년 9월 26일, NASA의 DART 우주선이 일부러 소행성에 부딪혔어요! 지구로 날아오는 소행성의 길을 바꿀 수 있는지 처음으로 시험한 "행성 방어" 실험이에요.', true);
    camera.position.copy(dartWorld.position).add(camOff(8, 5, 4.5));
    controls.target.copy(dartWorld.position);
  }

  function updateDart(dt) {
    const W = dartWorld.position;
    const st = t < 6 ? 0 : t < 14 ? 1 : t < IMPACT_T ? 2 : t < 31 ? 3 : 4;
    if (st !== stage) {
      stage = st;
      if (st === 0) {
        say('🪨 큰 소행성 디디모스(지름 약 780m) 둘레를 작은 달 소행성 디모르포스(약 160m)가 11시간 55분마다 한 바퀴 돌아요.');
      } else if (st === 1) {
        say('🚀 DART가 초속 6.1km(총알보다 6배 빨라요)로 날아가요. 뒤에는 사진을 찍으려고 따라온 이탈리아의 꼬마 위성 리시아큐브가 있어요.');
      } else if (st === 2) {
        say('📷 DART의 카메라(DRACO)가 마지막 순간까지 사진을 보내요. 점점 커지는 디모르포스… 3, 2, 1!');
      } else if (st === 3) {
        say('💥 쾅! 충돌! 부서진 돌과 먼지가 뿜어져 나와, 나중엔 1만 km 넘는 혜성 같은 꼬리가 생겼어요.');
        moveCamera(W.clone().add(dartHit).add(camOff(4, 2.5, 2.2)), W.clone().add(dartHit), 2.5);
      } else {
        say('🎯 결과: 공전 한 바퀴가 11시간 55분 → 11시간 23분, 32분이나 짧아졌어요! 우주선으로 소행성의 길을 바꿀 수 있다는 걸 처음으로 보여 줬어요. (화면에서는 잘 보이게 궤도 변화를 크게 그렸어요)');
        moveCamera(W.clone().add(camOff(5.5, 0, 9)), W.clone(), 4);
      }
    }
    progressBar.style.width = `${Math.min(100, (t / DART_LEN) * 100)}%`;

    didymos.rotation.y += dt * 0.9; // 디디모스는 2시간 16분에 한 바퀴 빙글
    dimorphos.rotation.y = -orbitAng; // 늘 같은 면이 디디모스를 봄
    // 충돌 뒤: 궤도가 서서히 안쪽으로, 한 바퀴가 빨라짐
    if (impacted) {
      const k = smooth(IMPACT_T, IMPACT_T + 6, t);
      orbitR = THREE.MathUtils.lerp(ORBIT_R0, ORBIT_R1, k);
      orbitT = THREE.MathUtils.lerp(ORBIT_T0, ORBIT_T1, k);
      newOrbit.material.opacity = 0.9 * smooth(IMPACT_T + 4, IMPACT_T + 9, t);
      oldOrbit.material.opacity = 0.8 - 0.45 * smooth(IMPACT_T + 4, IMPACT_T + 9, t);
    }
    orbitAng += ((Math.PI * 2) / orbitT) * dt;
    dimorphosAt(orbitAng, orbitR, dimorphos.position);

    // DART 비행
    if (!impacted) {
      const u = THREE.MathUtils.clamp((t - 4) / (IMPACT_T - 4), 0, 1);
      const p = tmp.lerpVectors(dartFrom, dartHit, u);
      dart.group.position.copy(p);
      dart.group.lookAt(tmp2.copy(dartHit).add(W));
      dart.group.position.copy(p);
      dart.group.visible = t >= 4;
      // 리시아큐브는 조금 뒤에서 비껴 따라옴 (부딪히지 않고 지나가며 찍음)
      const uc = THREE.MathUtils.clamp((t - 4) / (IMPACT_T - 4 + 3), 0, 1.2);
      cube.position.lerpVectors(dartFrom, dartHit, uc).addScaledVector(litSide, -2.6 - uc * 2).addScaledVector(UP, 1.2);
      cube.visible = t >= 4;
      // 카메라: 비행 중엔 DART 뒤에 바짝 붙어 따라감(앞에 디모르포스가 점점 커짐)
      if (!tourCam && t >= 4) {
        const back = tmp2.copy(dartFrom).sub(dartHit).normalize();
        const dw = new THREE.Vector3().copy(dart.group.position).add(W);
        const want = dw.clone().addScaledVector(back, 1.5).addScaledVector(litSide, 0.55).addScaledVector(UP, 0.65);
        const look = dw.clone().addScaledVector(back, -2.2);
        const k = 1 - Math.exp(-dt * (t < 6 ? 1.6 : 4));
        camera.position.lerp(want, k);
        controls.target.lerp(look, k);
      }
      if (t >= IMPACT_T) {
        impacted = true;
        dart.group.visible = false;
        boom.position.copy(dartHit);
        // 돌가루: DART 가 들어온 쪽(뒤)으로 원뿔 모양으로
        const back = tmp2.copy(dartFrom).sub(dartHit).normalize();
        const side = new THREE.Vector3().crossVectors(back, UP).normalize();
        const up2 = new THREE.Vector3().crossVectors(side, back).normalize();
        for (let i = 0; i < EJ_N; i++) {
          const a = Math.random() * Math.PI * 2;
          const cone = 0.35 + Math.random() * 0.5;
          const sp = 0.25 + Math.random() ** 2 * 2.6;
          ejVel[i].copy(back).multiplyScalar(Math.cos(cone)).addScaledVector(side, Math.sin(cone) * Math.cos(a)).addScaledVector(up2, Math.sin(cone) * Math.sin(a)).multiplyScalar(sp);
          ejPos[i * 3] = dartHit.x;
          ejPos[i * 3 + 1] = dartHit.y;
          ejPos[i * 3 + 2] = dartHit.z;
        }
      }
    }
    if (impacted) {
      const since = t - IMPACT_T;
      boom.material.opacity = since < 0.15 ? since / 0.15 : Math.max(0, 1 - (since - 0.15) / 1.6);
      boom.scale.setScalar(0.6 + Math.min(since, 1.2) * 4.5);
      ejecta.material.opacity = 0.95 * smooth(0, 0.3, since) * (1 - smooth(16, 22, since));
      // 퍼지다가 햇빛에 밀려 태양 반대쪽으로 꼬리를 만듦
      const drag = Math.exp(-dt * 0.35);
      for (let i = 0; i < EJ_N; i++) {
        const v = ejVel[i];
        v.multiplyScalar(drag).addScaledVector(awaySun, dt * 0.22 * (since > 3 ? 1 : 0));
        ejPos[i * 3] += v.x * dt;
        ejPos[i * 3 + 1] += v.y * dt;
        ejPos[i * 3 + 2] += v.z * dt;
      }
      ejGeo.attributes.position.needsUpdate = true;
    }
    focusOf('dart', focus);
  }

  function stopDart() {
    dartWorld.visible = false;
    move.started1 = false;
  }

  // 우주 여행 카메라가 따라갈 지점
  function focusOf(kind, out, R = sunRadius()) {
    if (kind === 'solar-storm') {
      if (t < 8) return out.copy(sunDir).multiplyScalar(R * 1.1);
      if (t < 19) return out.copy(sunDir).multiplyScalar(Math.min(earthPos.length(), R + 1.55 * CME_K * (t - 7) * 0.92));
      return out.copy(earthPos);
    }
    const W = dartWorld.position;
    if (t >= 4 && t < IMPACT_T) return out.copy(dart.group.position).lerp(dartHit, 0.4).add(W);
    if (t >= IMPACT_T && t < 31) return out.copy(dartHit).add(W);
    return out.copy(W);
  }

  return {
    has: (k) => TYPES.has(k),
    start(k) {
      this.stop();
      type = k;
      t = 0;
      move.left = 0;
      move.started1 = false;
      if (k === 'solar-storm') startStorm();
      else if (k === 'dart') startDart();
    },
    update(dt) {
      if (!type) return;
      if (state.isPlaying) t += Math.min(dt, 0.1);
      stepCamera(Math.min(dt, 0.1));
      const d = state.isPlaying ? Math.min(dt, 0.1) : 0;
      if (type === 'solar-storm') updateStorm(d);
      else updateDart(d);
      if (t >= (type === 'dart' ? DART_LEN : STORM_LEN) && state.isPlaying) state.isPlaying = false; // 끝나면 마지막 장면에서 멈춤
    },
    stop() {
      if (type === 'solar-storm') stopStorm();
      if (type === 'dart') stopDart();
      type = null;
    },
    getFocus(out) {
      if (!type) return null;
      return out.copy(focus);
    },
    setTourCamera(on) {
      tourCam = !!on;
      if (tourCam) move.left = 0;
    }
  };
}
