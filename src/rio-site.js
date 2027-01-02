// 리우데자네이루: 구세주 예수상과 코르코바두 정상, 실제 고도·지도로 지은 산·만·해변·시가지, 슈거로프 케이블카, 마라카낭
//  · 자료: tools/world/build_rio.py · build_rio_statue.py 가 구운 rio-site.bin / rio-land.webp / rio-lights.webp
//    (고도 AWS Terrain Tiles, 지도 © OpenStreetMap contributors). 좌표: x 동, z 남, y 해발 m, 원점은 예수상 자리
import * as THREE from 'three';
import { rng, boxAt } from './gwanghwamun-gate.js?v=375';
import { SMALL, createKit } from './jp-city-kit.js?v=375';
import { personGeo, paintGeo, track, CLOTHES } from './jp-city-life.js?v=375';
import { getBotanicalMaterials, getBotanicalTreeTemplates } from './tree-upgrade.js?v=375';

const BASE = './src/assets/models/', V = '?v=375';
export const RIO_MASK = [1000, 0, 17000, 17000];
const SX = 3.8, SZ = 1.9, TERR = 698.5, PLAZA = 691, YAW = 1.7315; // 동상 자리·전망대 높이·바라보는 쪽(동쪽)
const FX = Math.sin(YAW), FZ = Math.cos(YAW); // 앞쪽

export async function loadRio() {
  const L = new THREE.TextureLoader(), tex = (f) => L.loadAsync(BASE + f + V).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = SMALL ? 4 : 12; t.flipY = false; return t; });
  const [buf, land, lights] = await Promise.all([fetch(`${BASE}rio-site.bin${V}`).then((r) => { if (!r.ok) throw new Error(`rio-site ${r.status}`); return r.arrayBuffer(); }), tex('rio-land.webp'), tex('rio-lights.webp')]);
  return (model) => buildRio(model, buf, land, lights);
}

const NOISE = /* glsl */ `
  float rH(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float rN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(rH(i), rH(i+vec2(1,0)), f.x), mix(rH(i+vec2(0,1)), rH(i+vec2(1,1)), f.x), f.y); }
`;
function patch(mat, key, vary, vert, frag) { // 월드 좌표를 넘겨 받는 짧은 셰이더 손질
  mat.userData.curtainWall = true; // 도시 공용 셰이더가 덮어쓰지 않게
  mat.customProgramCacheKey = () => 'rio-' + key;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, NIGHT);
    s.vertexShader = (key === 'land' ? 'attribute float aRock;\n' : '') + vary + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert);
    s.fragmentShader = `uniform float uRioNight;\n${vary}${NOISE}` + s.fragmentShader;
    for (const [k, v] of Object.entries(frag)) s.fragmentShader = s.fragmentShader.replace(`#include <${k}>`, `#include <${k}>\n${v}`);
  };
  return mat;
}
const NIGHT = { uRioNight: { value: 0 } };

function buildRio(model, buf, landTex, lightTex) {
  // 옛 모형(네모 언덕)은 쓰지 않음. 새 자료는 실제 미터 좌표라 배율·자리도 되돌림
  model.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  model.clear(); model.position.set(0, 0, 0); model.scale.setScalar(1); model.userData.dioramaMask = RIO_MASK; model.updateMatrixWorld(true);

  const hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const T = { int16: Int16Array, uint16: Uint16Array, int8: Int8Array, uint8: Uint8Array }, get = (k) => new T[head[k][2]](buf, 4 + hl + head[k][0], head[k][1]);
  const G = (k) => { const [x0, z0, st] = head.meta[k], [, , , nz, nx] = head[k], h = get(k); return { x0, z0, st, nx, nz, h, x1: x0 + (nx - 1) * st, z1: z0 + (nz - 1) * st }; };
  const near = G('near'), far = G('far'), pat = G('patch'), rock = get('rock');
  const samp = (g, x, z) => { const u = THREE.MathUtils.clamp((x - g.x0) / g.st, 0, g.nx - 1.001), v = THREE.MathUtils.clamp((z - g.z0) / g.st, 0, g.nz - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * g.nx + i; return ((g.h[k] * (1 - a) + g.h[k + 1] * a) * (1 - b) + (g.h[k + g.nx] * (1 - a) + g.h[k + g.nx + 1] * a) * b) / 10; };
  const inside = (g, x, z) => x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1, groundY = (x, z) => samp(inside(pat, x, z) ? pat : inside(near, x, z) ? near : far, x, z);

  const land = new THREE.Group(), city = new THREE.Group(); land.name = 'RioGroundGroup'; city.name = 'RioCity';
  // ── 땅
  const landMat = patch(new THREE.MeshStandardMaterial({ name: 'RioLand', map: landTex, emissiveMap: lightTex, emissive: '#ffb163', emissiveIntensity: 0, roughness: 0.95 }), 'land', 'varying vec3 vRw; varying vec3 vRn; varying float vRk;\n', 'vRk = aRock; vRw = (modelMatrix * vec4(transformed, 1.)).xyz; vRn = normal;', {
    color_fragment: `
      float rD = length(vRw - cameraPosition), rNear = 1. - smoothstep(250., 2600., rD), rFine = 1. - smoothstep(60., 500., rD);
      float rG = smoothstep(.0, .05, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 1.08);
      float cr = rN(vRw.xz * .13) * .6 + rN(vRw.xz * .31 + 7.) * .4;                         // 나무 갓 크기의 얼룩
      diffuseColor.rgb *= mix(1., .45 + 1.1 * cr, rG * mix(.35, 1., rNear));
      float st = smoothstep(.70, .50, vRn.y) * smoothstep(30., 60., vRw.y);
      st = max(st, vRk); st = max(st, (1. - rG) * smoothstep(55., 100., vRw.y) * smoothstep(.10, .2, diffuseColor.r) * .8);
      float cl = rN(vec2(vRw.x * .05 + vRw.z * .06, vRw.y * .02)) * .55 + rN(vec2(vRw.x * .4 + vRw.z * .35, vRw.y * .06)) * .3 + rN(vRw.xz * .9 + vRw.y * .5) * .15 * rFine;
      vec3 rk = mix(vec3(.105, .095, .082), vec3(.33, .30, .26), cl);                         // 빗물 자국이 세로로 흐르는 화강암
      rk = mix(rk, vec3(.07, .10, .035), smoothstep(.62, .8, rN(vRw.xz * .035 + 3.) * .7 + cr * .3) * .8);
      diffuseColor.rgb = mix(diffuseColor.rgb, rk, st);
      diffuseColor.rgb *= mix(1., .86 + .28 * rN(vRw.xz * 1.7), rFine);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.50, .58, .76), uRioNight);`,
    normal_fragment_maps: `
      if (rNear > .01) { vec2 q = vRw.xz * .13; float e = .22, n0 = rN(q); vec2 gd = vec2(rN(q + vec2(e, 0.)) - n0, rN(q + vec2(0., e)) - n0) / e;
        normal = normalize(normal - (viewMatrix * vec4(gd.x, 0., gd.y, 0.)).xyz * 1.1 * rG * rNear * (1. - st)); }`
  });
  const farMat = patch(new THREE.MeshStandardMaterial({ name: 'RioFar', roughness: 1, vertexColors: true }), 'far', 'varying vec3 vRw;\n', 'vRw = (modelMatrix * vec4(transformed, 1.)).xyz;', { color_fragment: 'diffuseColor.rgb *= .8 + .4 * rN(vRw.xz * .012); float low = smoothstep(45., 20., vRw.y) * smoothstep(1., 3., vRw.y), hb = rH(floor(vRw.xz / 34.)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.30, .29, .27), mix(vec3(.62, .60, .56), vec3(.13, .20, .08), step(.86, hb)), step(.35, hb)), low * .55 * smoothstep(1500., 4500., length(vRw - cameraPosition))); diffuseColor.rgb *= mix(vec3(1.), vec3(.50, .58, .76), uRioNight);',
    emissivemap_fragment: 'float fl = step(.965, rH(floor(vRw.xz / 55.))) * smoothstep(60., 20., vRw.y) * smoothstep(.5, 3., vRw.y); totalEmissiveRadiance += vec3(1., .72, .4) * fl * uRioNight * .9;' });
  const mesh = (g, i0, j0, ni, nj, mat, skip, color, name) => { // 격자 한 조각. 법선은 격자 전체에서 구해 이음매가 없음
    const P = [], N = [], U = [], Cc = [], I = [], w = ni + 1, H = (i, j) => g.h[Math.min(g.nz - 1, Math.max(0, j)) * g.nx + Math.min(g.nx - 1, Math.max(0, i))] / 10, n = new THREE.Vector3();
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
      const a = i0 + i, b = j0 + j, y = H(a, b), x = g.x0 + a * g.st, z = g.z0 + b * g.st;
      n.set(H(a - 1, b) - H(a + 1, b), 2 * g.st, H(a, b - 1) - H(a, b + 1)).normalize();
      P.push(x, y, z); N.push(n.x, n.y, n.z); U.push((x - near.x0) / (near.x1 - near.x0), (z - near.z0) / (near.z1 - near.z0)); Cc.push(...color(y, a, b));
      if (i < ni && j < nj && !skip(a, b, H)) { const k = j * w + i; I.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); }
    }
    if (!I.length) return;
    const q = new THREE.BufferGeometry();
    for (const [k, v, s] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], mat === landMat ? ['aRock', Cc.filter((_, i) => i % 3 === 0), 1] : ['color', Cc, 3]]) q.setAttribute(k, new THREE.Float32BufferAttribute(v, s));
    q.setIndex(I); const m = new THREE.Mesh(q, mat); m.name = name; m.receiveShadow = true; land.add(m); return m;
  };
  const deep = (i, j, H) => H(i, j) < -3 && H(i + 1, j) < -3 && H(i, j + 1) < -3 && H(i + 1, j + 1) < -3;
  const pi0 = (pat.x0 - near.x0) / near.st, pi1 = (pat.x1 - near.x0) / near.st, pj0 = (pat.z0 - near.z0) / near.st, pj1 = (pat.z1 - near.z0) / near.st;
  const flat = [0, 0, 0], TN = 41;
  for (let j = 0; j < near.nz - 1; j += TN) for (let i = 0; i < near.nx - 1; i += TN) mesh(near, i, j, Math.min(TN, near.nx - 1 - i), Math.min(TN, near.nz - 1 - j), landMat, (a, b, H) => (a >= pi0 && a < pi1 && b >= pj0 && b < pj1) || deep(a, b, H), () => flat, `RioGround_${i}_${j}`);
  const pm = mesh(pat, 0, 0, pat.nx - 1, pat.nz - 1, landMat, () => false, (y, a, b) => [rock[b * pat.nx + a] / 255, 0, 0], 'RioGround_Summit'); pm.castShadow = true;
  const ni0 = (near.x0 - far.x0) / far.st, ni1 = (near.x1 - far.x0) / far.st, nj0 = (near.z0 - far.z0) / far.st, nj1 = (near.z1 - far.z0) / far.st, fc = new THREE.Color();
  const farCol = (y) => { fc.set(y < 2 ? '#8d876f' : y < 45 ? '#7d7b70' : '#3d5a30'); if (y >= 45 && y < 110) fc.lerp(new THREE.Color('#5c6a4c'), 1 - (y - 45) / 65); return [fc.r, fc.g, fc.b]; };
  for (let j = 0; j < far.nz - 1; j += 55) for (let i = 0; i < far.nx - 1; i += 57) mesh(far, i, j, Math.min(57, far.nx - 1 - i), Math.min(55, far.nz - 1 - j), farMat, (a, b, H) => (a >= ni0 && a < ni1 && b >= nj0 && b < nj1) || deep(a, b, H), farCol, `RioGroundFar_${i}_${j}`);
  // 수면 높이 0 을 알리는 표시 (실제 바다·석호는 지평선까지 이어진 바다면이 맡음)
  const wm = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2).translate(-200, 0, 0), farMat); wm.name = 'RioBay_Water'; land.add(wm);

  // ── 시가지 42,000채: 네모 상자에 층·창 무늬는 셰이더로
  const bld = get('bld'), nB = SMALL ? 15000 : bld.length / 4, bMat = patch(new THREE.MeshStandardMaterial({ name: 'RioBlocks', roughness: 0.85 }), 'blocks', 'varying vec3 vBp; varying vec3 vBn; varying float vBs; varying vec3 vRw;\n',
    'vec3 bs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vBp = position * bs; vBn = normal; vBs = fract(instanceMatrix[3].x * .137 + instanceMatrix[3].z * .071); vRw = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;', {
      color_fragment: `
      float bU = (abs(vBn.x) > .5 ? vBp.z : vBp.x) / 3.4 + 40., bV = vBp.y / 3.1, side = step(abs(vBn.y), .5);
      float bw = max(fwidth(bU), fwidth(bV)), bf = 1. - smoothstep(.25, .8, bw); vec2 bc = floor(vec2(bU, bV)), bq = fract(vec2(bU, bV));
      float win = step(.2, bq.x) * step(bq.x, .82) * step(.28, bq.y) * step(bq.y, .8);
      diffuseColor.rgb *= mix(1., mix(.80, mix(1.05, .34, win), bf), side);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.42, .46, .58), uRioNight);
      float ck = exp2(ceil(log2(max(bw * 1.6, 1.)))), lit = side * mix(.03 + .8 * step(.86, rH(floor(vec2(bU, bV) / ck) + floor(vBs * 977.))), win * step(.70, rH(bc + floor(vBs * 977.))), bf);`,
      emissivemap_fragment: 'totalEmissiveRadiance += mix(vec3(1., .76, .46), vec3(.85, .92, 1.), step(.8, rH(bc.yx + vBs * 31.)) * bf) * lit * uRioNight * 1.7;'
    });
  {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); { const ix = [...box.index.array]; ix.splice(18, 6); box.setIndex(ix); } // 밑면 뺌
    const tiles = new Map(), o = new THREE.Object3D(), c = new THREE.Color(), r = rng(21), TONE = ['#e9e4da', '#dcd5c8', '#cfc6b6', '#e6d9c3', '#c9b9a6', '#d8cfc9', '#bfb9ae', '#e2cdb9', '#a9a49b', '#c6cdd1'], FAV = ['#b06a47', '#a85f42', '#c08a63', '#b9785a', '#cfa27f', '#9d6a55', '#7f9aa3', '#c9b27a'];
    for (let i = 0; i < nB; i++) { const x = near.x0 + bld[i * 4] / 6, z = near.z0 + bld[i * 4 + 1] / 6, k = `${Math.floor((x + 3000) / 2500)}_${Math.floor((z + 6000) / 2700)}`; if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push([i, x, z]); }
    for (const [k, L] of tiles) {
      const m = new THREE.InstancedMesh(box, bMat, L.length); m.name = 'RioBlocks_' + k; m.userData.noCollision = true;
      L.forEach(([i, x, z], n) => {
        const a = bld[i * 4 + 2], b = bld[i * 4 + 3], w = Math.max(3, (a & 255) / 2), d = Math.max(3, (a >> 8) / 2), h = Math.max(3.2, b >> 8), g = groundY(x, z), slope = Math.min(12, Math.abs(groundY(x + w / 2, z) - groundY(x - w / 2, z)) + Math.abs(groundY(x, z + d / 2) - groundY(x, z - d / 2)));
        o.position.set(x, Math.max(0.5, g) - 1.5 - slope / 2, z); o.rotation.set(0, (-(b & 255) / 255) * Math.PI, 0); o.scale.set(w, h + 1.5 + slope / 2, d); o.updateMatrix(); m.setMatrixAt(n, o.matrix);
        const fav = w * d < 95 && h < 11 && g > 22; c.set((fav ? FAV : TONE)[Math.floor(r() * (fav ? 8 : 10))]).multiplyScalar(0.82 + r() * 0.2); m.setColorAt(n, c);
      });
      m.computeBoundingSphere(); m.receiveShadow = !SMALL; city.add(m);
    }
  }

  // ── 예수상과 정상
  const M = (name, color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ name: 'Rio' + name, color, roughness, ...extra });
  const uvw = (name, color, rough, extra) => patch(M(name, color, rough, extra), 'stone' + name, 'varying vec3 vRw; varying vec3 vRn;\n', 'vRw = (modelMatrix * vec4(transformed, 1.)).xyz; vRn = normal;', { color_fragment: `
      vec2 su = abs(vRn.y) > .6 ? vRw.xz * .9 : vec2(vRw.x * .75 + vRw.z * .75, vRw.y) * 1.1; su.x += .5 * mod(floor(su.y), 2.); vec2 sq = fract(su); float sf = 1. - smoothstep(20., 160., length(vRw - cameraPosition));
      float jn = 1. - step(.03, sq.x) * step(.04, sq.y); diffuseColor.rgb *= mix(1., (.86 + .26 * rH(floor(su))) * (1. - .35 * jn), sf); diffuseColor.rgb *= .92 + .16 * rN(vRw.xz * .4 + vRw.y * .3);` });
  const mats = {
    wall: uvw('Wall', '#8d8579', 0.92), floor: uvw('Floor', '#b3aa9a', 0.9), ped: uvw('Pedestal', '#4d4a47', 0.42, { metalness: 0.05, emissive: '#4a453d', emissiveIntensity: 0 }), trim: M('Trim', '#d8d3c7', 0.8), rail: M('Rail', '#6b7074', 0.45, { metalness: 0.6 }), white: M('White', '#e8e4da', 0.7), glass: M('Glass', '#4c6470', 0.15, { metalness: 0.5, emissive: '#ffdca8', emissiveIntensity: 0 }), roof: M('Roof', '#75706a', 0.9), door: M('Door', '#4a3626', 0.7), steel: M('Steel', '#b9bec2', 0.35, { metalness: 0.7 }), dark: M('Dark', '#2d2f31', 0.7), lamp: M('Lamp', '#fff6e0', 0.5, { emissive: '#ffe2b0', emissiveIntensity: 0 }), cable: M('Cable', '#3b3f44', 0.6), ballast: M('Ballast', '#6f675d', 1), pitch: M('Pitch', '#4c8a3a', 0.9), tent: M('Tent', '#eef0ee', 0.6, { side: THREE.DoubleSide, emissive: '#dfe8ff', emissiveIntensity: 0 }), seat: M('Seats', '#c9b23c', 0.8, { side: THREE.DoubleSide })
  };
  for (const m of Object.values(mats)) m.userData.curtainWall = true; // 셰이더를 재질마다 따로 만들지 않게
  const K = createKit({ mats, noShadow: /cable|floor|lamp|pitch|ballast/ }), { overlays, scope, cap, orient, walls } = K;
  const S = scope('RioChrist', true), E = scope('RioSummit', false), Z = scope('RioSugarloaf', true), Q = scope('RioMaracana', true), W = scope('RioCableway', false);
  // 동석 모자이크: 작은 세모 조각이 촘촘히 붙은 겉면. 밤에는 아래에서 비추는 흰 조명
  const soap = patch(M('Soapstone', '#cfd0c4', 0.72), 'soap', 'varying vec3 vRw; varying vec3 vRn;\n', 'vRw = transformed; vRn = normal;', {
    color_fragment: `
      vec3 an = abs(vRn); vec2 tp = an.z > max(an.x, an.y) ? vRw.xy : an.x > an.y ? vRw.zy : vRw.xz; float sd = length(cameraPosition - vec3(3.8, 720., 1.9));
      vec2 tq = tp / .16; tq.x += tq.y * .5; vec2 tc = floor(tq), tf = fract(tq); float up = step(1., tf.x + tf.y), tn = 1. - smoothstep(35., 110., sd);
      diffuseColor.rgb *= mix(1., .90 + .20 * rH(tc + up * 17.), tn);
      float cs = 1. - smoothstep(0., .035, abs(fract(vRw.y / 2.45) - .5) - .012 > 0. ? 1. : 0.);
      diffuseColor.rgb *= 1. - .10 * cs; diffuseColor.rgb *= .88 + .2 * rN(tp * .35) + .06 * rN(vec2(tp.x * 2.2, tp.y * .18));`,
    emissivemap_fragment: `
      vec3 sn = normalize(vRn); float fl = max(dot(sn, normalize(vec3(.35, -.30, 1.))), 0.) * .62 + max(dot(sn, normalize(vec3(-.9, -.1, .3))), 0.) * .34 + max(dot(sn, normalize(vec3(.2, -.2, -1.))), 0.) * .42 + .07;
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .985, .95) * (fl * fl * 1.1 + .06) * uRioNight * .95;` });
  const statue = new THREE.Group(); statue.position.set(SX, TERR + 8, SZ); statue.rotation.y = YAW;
  for (const k of ['body', 'head', 'handL', 'handR']) {
    const v = get(k + 'V'), n = get(k + 'N'), q = get(k + 'Q'), g = new THREE.BufferGeometry(), I = new Uint16Array((q.length / 4) * 6);
    for (let i = 0, j = 0; i < q.length; i += 4) { I[j++] = q[i]; I[j++] = q[i + 1]; I[j++] = q[i + 2]; I[j++] = q[i]; I[j++] = q[i + 2]; I[j++] = q[i + 3]; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(v, (a) => a / 1000), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from(n, (a) => a / 127), 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    const m = new THREE.Mesh(g, soap); m.name = 'RioChrist_' + k; m.castShadow = m.receiveShadow = true; statue.add(m);
  }
  S.root.add(statue);
  const at = (f, s) => [SX + FX * f + FZ * s, SZ + FZ * f - FX * s]; // 앞으로 f, 상의 왼쪽(북)으로 s
  const slab = (q, y, floor = 'floor', h = 5, wall = 'wall') => { const o = orient(q); cap(E, floor, o, y); walls(E, wall, o, y - h, y, 1, 1); };
  const rimWall = (q, y, close = true) => { for (let i = 0; i < q.length - (close ? 0 : 1); i++) { const a = q[i], b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = new THREE.Matrix4().makeRotationY(-Math.atan2(b[1] - a[1], b[0] - a[0])).setPosition((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2); E.put('trim', boxAt(L + 0.2, 0.18, 0.42, 0, 1.02, 0), m); const n = Math.max(1, Math.round(L / 0.55)); for (let k = 0; k < n; k++) E.put('trim', boxAt(0.17, 0.95, 0.2, -L / 2 + ((k + 0.5) / n) * L, 0.47, 0), m); } };
  // 받침 8m: 모서리를 깎은 네모 기둥, 안은 작은 예배당 (문은 뒤쪽)
  {
    const oct = (a, c) => [[a, -a + c], [a, a - c], [a - c, a], [-a + c, a], [-a, a - c], [-a, -a + c], [-a + c, -a], [a - c, -a]].map(([f, s]) => at(f, s));
    for (const [a, y0, y1] of [[5.0, 0, 0.5], [4.7, 0.5, 1.0], [4.25, 1.0, 7.1], [4.5, 7.1, 7.55], [4.1, 7.55, 8.02]]) { const o = orient(oct(a, a * 0.28)); walls(S, 'ped', o, TERR + y0, TERR + y1, 1, 1); cap(S, 'ped', o, TERR + y1); }
    const m = new THREE.Matrix4().makeRotationY(YAW).setPosition(SX, TERR, SZ); S.put('door', boxAt(1.7, 3, 0.3, 0, 2.5, -4.28), m); S.put('trim', boxAt(2.3, 0.3, 0.4, 0, 4.15, -4.3), m); for (const s of [-1, 1]) S.put('trim', boxAt(0.28, 3.1, 0.4, s * 1.0, 2.55, -4.3), m);
  }
  // 위 전망대(둥근 마당) → 앞 계단 → 길게 뻗은 앞 전망대
  {
    const arc = (f0, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return at(f0 + Math.cos(a) * r, Math.sin(a) * r); });
    const top = arc(-1, 13.5, 0.36, Math.PI * 2 - 0.36, 40), hw = 4.7; slab(top, TERR, 'floor', 14); rimWall(top.slice(0, 17), TERR, false); rimWall(top.slice(21), TERR, false);
    const s0 = 11.4, n = 24, dy = (TERR - PLAZA) / n; for (let i = 0; i < n; i++) { const f = s0 + i * 0.52, y = TERR - (i + 1) * dy + dy * 0.5; slab([at(f, -hw), at(f + 0.54, -hw), at(f + 0.54, hw), at(f, hw)], y, 'trim', 7); }
    const s1 = s0 + n * 0.52 - 0.1; for (const s of [-1, 1]) { const q = [at(s0, s * hw), at(s1, s * hw), at(s1, s * (hw + 0.5)), at(s0, s * (hw + 0.5))], o = orient(q), hy = (x, z) => TERR + 1 - ((x - SX) * FX + (z - SZ) * FZ - s0) / (s1 - s0) * (TERR - PLAZA); cap(E, 'trim', o, hy); o.forEach((a, i) => { const b = o[(i + 1) % 4]; K.quad(E, 'wall', a, b, PLAZA - 6, hy(...a), 0, 1, 0, 1, PLAZA - 6, hy(...b)); }); }
    const fr = [at(s1, -5.2), at(44, -5.2), ...arc(44, 5.2, -Math.PI / 2 + 0.2, Math.PI / 2 - 0.2, 14), at(44, 5.2), at(s1, 5.2)]; slab(fr, PLAZA, 'floor', 16); rimWall(fr, PLAZA, false);
  }
  // 뒤쪽 아래 마당, 에스컬레이터 두 줄, 계단
  {
    const yard = [[-9.5, 9.5], [-15, 27], [-27, 29.5], [-40, 24], [-39, 8], [-31, -3], [-17, -8], [-9, -6]]; slab(yard, PLAZA, 'floor', 15); rimWall([[-15, 27], [-27, 29.5], [-40, 24], [-39, 8]], PLAZA, false);
    const flight = (a, b, y0, y1, w, mat, step) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, n = Math.round((y1 - y0) / step); for (let i = 0; i < n; i++) { const p = (i / n) * L, q = ((i + 1) / n) * L + 0.02, y = y0 + ((i + 1) / n) * (y1 - y0), P = (t, s) => [a[0] + ux * t - uz * s, a[1] + uz * t + ux * s]; slab([P(p, -w / 2), P(q, -w / 2), P(q, w / 2), P(p, w / 2)], y, mat, 3.5); } for (const s of [-1, 1]) { const A = new THREE.Vector3(a[0] - uz * s * w / 2, y0 + 1, a[1] + ux * s * w / 2), B = new THREE.Vector3(b[0] - uz * s * w / 2, y1 + 1, b[1] + ux * s * w / 2); tube(E, mat === 'steel' ? 'dark' : 'rail', [A, B], 0.09); } };
    flight([-29.9, 1.4], [-14.2, -4.7], PLAZA, TERR, 1.5, 'steel', 0.22); flight([-29.4, 3.1], [-13.7, -3.0], PLAZA, TERR, 1.5, 'steel', 0.22); flight([-20.1, 15.9], [-8.9, 8.6], PLAZA, TERR, 3.4, 'trim', 0.19);
  }
  function tube(D, mat, P, r, n = 5, seg = Math.max(1, P.length - 1)) { D.put(mat, new THREE.TubeGeometry(P.length > 2 ? new THREE.CatmullRomCurve3(P) : new THREE.LineCurve3(P[0], P[1]), seg, r, n)); }
  // 지도에 실린 정상 건물 (바닥 높이·키 그대로)
  for (const [ele, h, ...f] of [[691, 3.4, -23.6, 15.4, -27.1, 18.8, -22.1, 24, -18.6, 20.6], [691, 3.6, -23.1, 1.1, -29, 3.5, -28.2, 6.1, -24.2, 6.5, -23.2, 6.6], [667.8, 24.6, -45, -2.1, -52.7, -0.9, -52.1, 2.7, -54.3, 3, -53.2, 9.5, -41.4, 7.6, -42.4, 1.1, -44.5, 1.5], [662.1, 4.4, 1.7, -35.5, -18.5, -26.6, -18, -25.5, -16.4, -21.6, -15.1, -22.2, -14.8, -21.4, -8.9, -23.9, -9.2, -24.5, -4, -26.8, -4.2, -27.1, 3.9, -30.4], [664.5, 7.8, 22, -31.3, 19.1, -31.1, 4.7, -29.9, 5.2, -24, 22.5, -25.5], [657.7, 3.6, -36.2, -21.7, -46.4, -19.6, -45.2, -13.4, -34.9, -15.5], [661.9, 5, -18, -25.5, -23.2, -23.3, -20.8, -17.4, -16.1, -19.4], [663.3, 4.4, -61.8, 36.9, -62.3, 39.9, -56.3, 40.9, -55.8, 38], [659.6, 5.8, -90.6, -2.6, -92.5, 3.5, -88.4, 4.2, -80.4, 3.5, -79.9, -1.7], [653.9, 6.3, -92.3, -13.3, -92.9, -9.5, -80.2, -7.4, -79.6, -11.2]]) {
    const q = []; for (let i = 0; i < f.length; i += 2) q.push([f[i], f[i + 1]]); const o = orient(q), c = q.reduce((s, p) => [s[0] + p[0] / q.length, s[1] + p[1] / q.length], [0, 0]), big = (k) => o.map(([x, z]) => { const d = Math.hypot(x - c[0], z - c[1]) || 1; return [x + ((x - c[0]) / d) * k, z + ((z - c[1]) / d) * k]; });
    walls(E, 'white', o, ele - 5, ele + h, 1, 1); walls(E, 'glass', big(0.05), ele + h * 0.3, ele + Math.min(h - 0.7, h * 0.78), 1, 1); const e = big(0.7); cap(E, 'roof', e, ele + h + 0.35); walls(E, 'trim', e, ele + h, ele + h + 0.35, 1, 1); cap(E, 'trim', [...e].reverse(), ele + h);
  }
  // 승강기 탑에서 마당으로 건너는 다리
  slab([[-41.6, 2], [-31, 4], [-31, 8], [-41.6, 7]], PLAZA, 'floor', 1); 
  // 투광등
  for (const [f, s] of [[10, 9], [10, -9], [-9, 9], [-9, -9]]) { const [x, z] = at(f, s); E.put('dark', boxAt(0.8, 0.5, 0.6, x, TERR + 0.3, z)); E.put('lamp', boxAt(0.6, 0.12, 0.45, x, TERR + 0.6, z)); }
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const [x, z] = at(26 + i * 3.4, s * 4.7); if (i % 2) continue; E.put('rail', boxAt(0.12, 3.6, 0.12, x, PLAZA + 1.8, z)); E.put('lamp', new THREE.SphereGeometry(0.24, 8, 6).translate(x, PLAZA + 3.75, z)); }

  // ── 코르코바두 등산 열차: 톱니 선로와 붉은 두 칸 열차
  const rail = get('rail'), rp = []; for (let i = 0; i < rail.length; i += 2) rp.push([rail[i] / 10, rail[i + 1] / 10]);
  if (Math.hypot(...rp[0]) < Math.hypot(...rp[rp.length - 1])) rp.reverse();
  const line = new THREE.CatmullRomCurve3(rp.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal').getSpacedPoints(260).map((p) => [p.x, p.z]); let ry = line.map(([x, z]) => groundY(x, z)); ry = K.smooth(ry, 5).map((y, i) => Math.max(y, groundY(...line[i]) - 0.4) + 0.7); ry = K.smooth(ry, 2);
  K.strip(E, 'ballast', line, ry.map((y) => y - 0.25), 3.2, 4); for (const s of [-0.5, 0, 0.5]) tube(E, 'rail', line.map(([x, z], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return new THREE.Vector3(x - ((b[1] - a[1]) / L) * s, ry[i], z + ((b[0] - a[0]) / L) * s); }), 0.07, 4, 420);

  // ── 슈거로프: 우르카 언덕을 거쳐 꼭대기까지 두 구간 케이블카
  const cars = [], cg = () => { const g = new THREE.SphereGeometry(1, 16, 10); g.scale(2.0, 1.45, 3.1); return g; };
  const st = (x, z, w, d, h, yaw, y) => { const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z); Z.put('white', boxAt(w, h + 14, d, 0, h / 2 - 7, 0), m); Z.put('glass', boxAt(w + 0.3, h * 0.42, d + 0.3, 0, h * 0.6, 0), m); Z.put('roof', boxAt(w + 3, 0.6, d + 3, 0, h + 0.3, 0), m); Z.put('white', new THREE.CylinderGeometry(w * 0.62, w * 0.62, 3.2, 28).translate(w * 0.7, -0.4, d * 0.2), m); };
  for (const [ax, az, bx, bz, sag] of [[4465, 421, 4661, -25, 7], [4810, -87, 5521, -262, 14]]) {
    const ya = groundY(ax, az), yb = groundY(bx, bz), yaw = Math.atan2(bx - ax, bz - az); st(ax, az, 18, 24, 11, yaw, ya); st(bx, bz, 20, 24, 10, yaw, yb);
    const L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
    for (const s of [-1, 1]) { const P = (u) => new THREE.Vector3(ax + (bx - ax) * u + nx * s * 5, ya + 9 + (yb - ya) * u - Math.sin(Math.PI * u) * sag, az + (bz - az) * u + nz * s * 5); for (const e of [-0.5, 0.5]) tube(W, 'cable', Array.from({ length: 25 }, (_, i) => P(i / 24).add(new THREE.Vector3(nx * e, 0, nz * e))), 0.09, 4, 24); cars.push({ P, yaw, s, L }); }
  }
  const carM = new THREE.InstancedMesh(cg(), mats.glass, cars.length), carT = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.09, 4.2, 6).translate(0, 3.2, 0), mats.steel, cars.length), carF = new THREE.InstancedMesh(boxAt(4.2, 0.5, 6.1, 0, -0.75, 0), mats.tent, cars.length); for (const m of [carM, carT, carF]) { m.frustumCulled = false; m.userData.noCollision = true; m.name = 'RioCableCar'; W.root.add(m); }

  // ── 마라카낭: 흰 막 지붕이 가운데만 뚫린 타원 경기장
  {
    const x = -2030, z = -4440, y = groundY(x, z) + 0.5, m = new THREE.Matrix4().makeRotationY(0.5).setPosition(x, y, z).multiply(new THREE.Matrix4().makeScale(1, 1, 0.87)), lathe = (P, n = 72) => new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), n);
    Q.put('white', lathe([[139, -3], [139, 4], [143, 4], [143, 5.5], [139, 5.5], [139, 13], [144, 13], [144, 15], [139, 15], [140, 24]]), m); Q.put('tent', lathe([[150, 25.5], [146, 29], [118, 31.5], [92, 29], [74, 27.2]]), m); Q.put('seat', lathe([[62, 1], [92, 9], [92, 12], [136, 25]].reverse()), m); Q.put('floor', new THREE.CircleGeometry(192, 64).rotateX(-Math.PI / 2).translate(0, 0.15, 0), m); Q.put('pitch', new THREE.CircleGeometry(63, 48).rotateX(-Math.PI / 2).translate(0, 1.2, 0), m);
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; Q.put('white', boxAt(1.6, 26, 3.4, 141.5, 13, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(a)), m); }
    const lines = new THREE.Matrix4().makeRotationY(0.5).setPosition(x, y + 1.3, z); for (const [w, d, a, b] of [[105, 0.5, 0, 34], [105, 0.5, 0, -34], [0.5, 68, 52.5, 0], [0.5, 68, -52.5, 0], [0.5, 68, 0, 0]]) Q.put('tent', boxAt(w, 0.05, d, a, 0, b), lines); Q.put('tent', new THREE.RingGeometry(8.9, 9.4, 40).rotateX(-Math.PI / 2), lines);
  }
  for (const o of overlays) o.flush();
  E.root.add(land, city);

  // ── 정상 숲
  const r = rng(77), o3 = new THREE.Object3D(), c = new THREE.Color();
  {
    const tr = get('tree'), n = SMALL ? 1500 : tr.length / 2, TT = getBotanicalTreeTemplates(), { heroMat } = getBotanicalMaterials(), sets = [[TT.mountainOak, []], [TT.urbanZelkova, []]];
    for (let i = 0; i < n; i++) sets[r() < 0.6 ? 0 : 1][1].push([near.x0 + tr[i * 2] / 6, near.z0 + tr[i * 2 + 1] / 6]);
    for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2, d = 183 + r() * 26; sets[1][1].push([-2030 + Math.cos(a) * d, -4440 + Math.sin(a) * d]); }
    sets.forEach(([g, L], k) => { for (let p = 0; p < L.length; p += 700) { const q = L.slice(p, p + 700), m = new THREE.InstancedMesh(g, heroMat, q.length); m.name = `RioForest_${k}_${p}`; m.userData.sharedTreeAsset = true; q.forEach(([x, z], i) => { o3.position.set(x, groundY(x, z) - 0.8, z); o3.rotation.set(0, r() * 6.3, 0); o3.scale.setScalar(1.15 + r() * 0.75); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); const v = 0.62 + r() * 0.5; m.setColorAt(i, c.setRGB(v * (0.72 + r() * 0.2), v, v * 0.55)); }); m.computeBoundingSphere(); m.castShadow = !SMALL && p === 0; m.receiveShadow = true; E.root.add(m); } });
  }
  // ── 방문객
  {
    const n = SMALL ? 60 : 150, m = new THREE.InstancedMesh(personGeo(), new THREE.MeshStandardMaterial({ name: 'RioPeople', vertexColors: true, roughness: 0.85 }), n); m.name = 'RioPeople'; m.userData.noCollision = true;
    for (let i = 0; i < n; i++) { let x, z, y = TERR; const u = r(); if (u < 0.42) { const a = r() * 6.283, d = 6.6 + r() * 5.6; [x, z] = at(-1 + Math.cos(a) * d, Math.sin(a) * d); if (Math.max(Math.abs((x - SX) * FX + (z - SZ) * FZ), Math.abs((x - SX) * FZ - (z - SZ) * FX)) < 5.6) { i--; continue; } } else if (u < 0.82) { [x, z] = at(25 + r() * 22, (r() - 0.5) * 8.6); y = PLAZA; } else { x = -16 - r() * 5; z = 1 + r() * 10; y = PLAZA; } o3.position.set(x, y, z); o3.rotation.set(0, r() < 0.55 ? Math.atan2(SX - x, SZ - z) + (r() - 0.5) : r() * 6.3, 0); o3.scale.setScalar(0.92 + r() * 0.14); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); m.setColorAt(i, c.set(CLOTHES[Math.floor(r() * CLOTHES.length)])); }
    m.castShadow = !SMALL; m.computeBoundingSphere(); E.root.add(m);
  }
  // ── 보타포구만의 배
  {
    const g = paintGeo(new THREE.ConeGeometry(1.5, 9, 4, 1).rotateX(Math.PI / 2).scale(1, 0.5, 1).translate(0, 0.5, 0), 0.95, 0.95, 0.94), n = SMALL ? 40 : 130, m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ name: 'RioBoats', vertexColors: true, roughness: 0.6 }), n); m.name = 'RioBoats'; m.userData.noCollision = true; let i = 0;
    for (let t = 0; t < 4000 && i < n; t++) { const x = 3050 + r() * 1500, z = -900 + r() * 1200; if (groundY(x, z) > -2.4) continue; o3.position.set(x, 0, z); o3.rotation.set(0, 0.6 + (r() - 0.5) * 0.5, 0); o3.scale.setScalar(0.8 + r() * 1.1); o3.updateMatrix(); m.setMatrixAt(i++, o3.matrix); }
    m.count = i; m.computeBoundingSphere(); E.root.add(m);
  }
  // ── 움직임: 열차·케이블카
  const tk = track(line, ry), train = new THREE.InstancedMesh(trainGeo(), new THREE.MeshStandardMaterial({ name: 'RioTrain', vertexColors: true, roughness: 0.45, metalness: 0.1 }), 2); train.name = 'RioTrain'; train.userData.noCollision = true; train.frustumCulled = false; train.castShadow = true; E.root.add(train);
  const p = {}; let clock = 40; o3.rotation.order = 'YXZ'; o3.scale.setScalar(1);
  function tick(dt) {
    clock += dt; const span = tk.L - 34, u = (clock * 4.2) % (span * 2 + 160), s = 14 + Math.min(span, u < span + 80 ? u : Math.max(0, span * 2 + 80 - u));
    for (let i = 0; i < 2; i++) { tk.at(s + i * 12.6, p); o3.position.set(p.x, p.y, p.z); o3.rotation.set(p.pitch, p.yaw, 0); o3.updateMatrix(); train.setMatrixAt(i, o3.matrix); } train.instanceMatrix.needsUpdate = true;
    cars.forEach((q, i) => { const w = clock / (q.L / 8), f = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (w % 1) * 1.15)), k = Math.floor(w) % 2 ? 1 - f : f, v = q.P(0.03 + 0.94 * (q.s > 0 ? k : 1 - k)); o3.position.set(v.x, v.y - 5.2, v.z); o3.rotation.set(0, q.yaw, 0); o3.updateMatrix(); for (const m of [carM, carT, carF]) m.setMatrixAt(i, o3.matrix); }); for (const m of [carM, carT, carF]) m.instanceMatrix.needsUpdate = true;
  }
  tick(0);
  overlays[1].tick = tick;
  overlays[0].setNight = (b) => { const L = THREE.MathUtils.smoothstep(b, 0.2, 0.85); NIGHT.uRioNight.value = L; landMat.emissiveIntensity = 1.25 * L; mats.glass.emissiveIntensity = 0.8 * L; mats.lamp.emissiveIntensity = 2 * L; mats.ped.emissiveIntensity = 0.35 * L; mats.tent.emissiveIntensity = 0.4 * L; };
  return overlays.map((q) => ({ root: q.root, setNight: q.setNight || (() => {}), highlight: q.highlight, tick: q.tick }));
}
function trainGeo() {
  const L = [paintGeo(boxAt(2.5, 1.35, 12, 0, 1.15, 0), 0.62, 0.05, 0.05), paintGeo(boxAt(2.42, 0.95, 11.9, 0, 2.3, 0), 0.05, 0.08, 0.1), paintGeo(boxAt(2.5, 0.35, 12, 0, 2.95, 0), 0.62, 0.05, 0.05), paintGeo(boxAt(2.2, 0.25, 11.4, 0, 3.22, 0), 0.8, 0.8, 0.78), paintGeo(boxAt(2.53, 0.12, 12.02, 0, 1.78, 0), 0.85, 0.82, 0.75)];
  for (let i = 0; i <= 8; i++) L.push(paintGeo(boxAt(2.52, 1, 0.16, 0, 2.3, -5.9 + i * 1.475), 0.62, 0.05, 0.05));
  const n = L.reduce((s, g) => s + g.attributes.position.count, 0), g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(n * 3); let o = 0; for (const q of L) { a.set(q.attributes[k].array, o); o += q.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  return g;
}
