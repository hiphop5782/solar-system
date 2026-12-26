// 🧱 UV 없는 GLB 바닥에 실제 크기 포장 무늬를 입힘 (클로드): 월드 좌표로 텍스처를 찍고, 군데군데 물기(번들거림)
// 광화문광장 화강암 판석·아스팔트에 사용. 원본 재질은 그대로 두고 복제본만 바꿈.
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function tex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

let cache = null;
function textures() {
  if (cache) return cache;
  const r = rng(11);
  // 화강암 판석: 512px = 6단위, 판석 0.75×1.5단위 엇갈려 깔기. 밝기 1 근처라 원래 색에 곱해짐
  const granite = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#8f8a82';
    g.fillRect(0, 0, w, h);
    const rowH = 64;
    for (let y = 0, row = 0; y < h; y += rowH, row++) {
      const off = row % 2 ? 64 : 0;
      for (let x = -off; x < w; x += 128) {
        const l = 228 + r() * 22;
        g.fillStyle = `rgb(${l},${l - 2},${l - 8})`;
        g.fillRect(x + 1.5, y + 1.5, 125, rowH - 3);
        for (let k = 0; k < 90; k++) {
          const d = r();
          g.fillStyle = d > 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(70,66,60,0.22)';
          g.fillRect(x + r() * 126, y + r() * rowH, 1 + r() * 2, 1 + r() * 2);
        }
      }
    }
  });
  // 아스팔트: 512px = 8단위, 잔돌 알갱이와 얼룩
  const asphalt = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#d8d8d8';
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < 9000; k++) {
      const d = r();
      g.fillStyle = d > 0.55 ? `rgba(255,255,255,${0.15 + r() * 0.25})` : `rgba(40,40,40,${0.12 + r() * 0.25})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
    for (let k = 0; k < 14; k++) {
      const x = r() * w;
      const y = r() * h;
      const rad = 30 + r() * 90;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(60,60,60,0.18)');
      gr.addColorStop(1, 'rgba(60,60,60,0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  });
  // 물기 얼룩(흑백): 256px = 48단위. 흰 곳일수록 번들번들
  const wet = tex(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      for (let k = 0; k < 40; k++) {
        const x = r() * w;
        const y = r() * h;
        const rad = 8 + r() * 34;
        for (const [ox, oy] of [[0, 0], [w, 0], [0, h], [w, h], [-w, 0], [0, -h]]) {
          const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
          gr.addColorStop(0, 'rgba(255,255,255,0.9)');
          gr.addColorStop(0.6, 'rgba(255,255,255,0.45)');
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr;
          g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
        }
      }
    },
    false
  );
  cache = { granite, asphalt, wet };
  return cache;
}

// kind: 'granite' | 'asphalt'
export function paveMaterial(base, kind) {
  const t = textures();
  const m = base.clone();
  m.name = `${base.name}_Pave`;
  const map = kind === 'asphalt' ? t.asphalt : t.granite;
  const scale = kind === 'asphalt' ? 8 : 6;
  const uniforms = { uPaveMap: { value: map }, uWetMap: { value: t.wet }, uPaveScale: { value: scale }, uWet: { value: kind === 'asphalt' ? 0.55 : 0.75 } };
  m.userData = { ...base.userData, paveUniforms: uniforms, sharedMat: true };
  m.roughness = kind === 'asphalt' ? 0.78 : 0.5;
  const prev = base.onBeforeCompile;
  const prevKey = base.customProgramCacheKey?.bind(base);
  m.onBeforeCompile = (sh, r) => {
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(m, sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPavW;\nvarying vec3 vPavN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPavW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPavN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPavW;\nvarying vec3 vPavN;\nuniform sampler2D uPaveMap;\nuniform sampler2D uWetMap;\nuniform float uPaveScale;\nuniform float uWet;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 pavAN = abs(normalize(vPavN));
        float pavUp = step(0.6, pavAN.y);
        vec2 pavUV = pavUp > 0.5 ? vPavW.xz : (pavAN.x > pavAN.z ? vPavW.zy : vPavW.xy);
        diffuseColor.rgb *= texture2D(uPaveMap, pavUV / uPaveScale).rgb * 1.08;
        float pavWet = texture2D(uWetMap, vPavW.xz / 48.0).r * pavUp * uWet;
        diffuseColor.rgb *= 1.0 - pavWet * 0.28;`
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.1, pavWet);');
  };
  m.customProgramCacheKey = () => `${prevKey ? prevKey() : base.name}-pave-${kind}`;
  return m;
}

// 청크 안 이름이 맞는 메시의 재질만 포장 재질로 바꿈 (같은 재질은 한 번만 복제)
export function applyPaving(model, rules) {
  const made = new Map();
  model.traverse((o) => {
    if (!o.isMesh || o.userData.overlay) return;
    const swap = (mat) => {
      if (!mat || mat.userData?.paveUniforms) return mat;
      for (const [nameRe, matRe, kind] of rules) {
        if (nameRe.test(o.name) && matRe.test(mat.name || '')) {
          if (!made.has(mat)) made.set(mat, paveMaterial(mat, kind));
          return made.get(mat);
        }
      }
      return mat;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  return made.size;
}
