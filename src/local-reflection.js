// 명소 주변 실제 도시를 비추는 반사 (클로드)
// 유리·금속 명소가 일반 하늘 돔 대신 '그 자리에서 본 진짜 주변 풍경'을 비추게 함.
// 카메라가 가까이 오면 한 번만 큐브맵(6면)을 찍어 PMREM 으로 걸러 환경맵으로 씀. 낮↔밤이 바뀌면 다시 찍음.
import { TV_BROWSER } from './tv-remote.js?v=375';
import * as THREE from 'three';

const LITE = TV_BROWSER;

/**
 * @param {THREE.Object3D} root  명소 루트 (찍는 동안 숨김)
 * @param {object} o
 *   center: THREE.Vector3 (root 로컬 좌표, 큐브 카메라 위치)
 *   match: (material) => boolean  반사를 바꿀 재질
 *   intensity: (material) => number  환경맵 세기
 *   size: 큐브 한 면 해상도, maxDist: 이 거리 안에 카메라가 오면 찍음
 */
export function attachLocalReflection(root, o) {
  if (LITE) return { invalidate() {}, dispose() {} };
  const size = o.size ?? 256;
  const maxDist = o.maxDist ?? 2500;
  const state = { done: false, pending: false, renderer: null, scene: null, envRT: null, wantNight: 0, capturedNight: -1 };
  const mats = new Set();
  root.traverse((m) => {
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat && o.match(mat)) mats.add(mat);
  });
  if (!mats.size) return { invalidate() {}, dispose() {} };
  // 아무 메시 하나의 onBeforeRender 로 렌더러·씬을 얻음 (보일 때만 불림)
  let probe = null;
  root.traverse((m) => {
    if (!probe && m.isMesh) probe = m;
  });
  const worldC = new THREE.Vector3();
  const prev = probe.onBeforeRender;
  probe.onBeforeRender = function (renderer, scene, camera, ...rest) {
    prev?.call(this, renderer, scene, camera, ...rest);
    if (state.pending || (state.done && state.capturedNight === state.wantNight)) return;
    root.localToWorld(worldC.copy(o.center));
    if (camera.position.distanceTo(worldC) > maxDist) return;
    state.renderer = renderer;
    state.scene = scene;
    state.pending = true;
    // 렌더 도중엔 다른 렌더를 못 하므로 다음 틈에 찍음
    setTimeout(capture, 0);
  };

  function capture() {
    const { renderer, scene } = state;
    state.pending = false;
    if (!renderer || !scene) return;
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cam = new THREE.CubeCamera(2, 9000, rt);
    root.localToWorld(worldC.copy(o.center));
    cam.position.copy(worldC);
    const wasVis = root.visible;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    const prevTarget = renderer.getRenderTarget();
    root.visible = false;
    renderer.shadowMap.autoUpdate = false; // 그림자 지도는 다시 안 그림 (비용 절약)
    try {
      cam.update(renderer, scene);
    } finally {
      renderer.shadowMap.autoUpdate = shadowAuto;
      root.visible = wasVis;
      renderer.setRenderTarget(prevTarget);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromCubemap(rt.texture);
    pmrem.dispose();
    rt.dispose();
    state.envRT?.dispose();
    state.envRT = envRT;
    for (const m of mats) {
      m.envMap = envRT.texture;
      m.envMapIntensity = o.intensity(m);
      m.userData.envBase = m.envMapIntensity;
      m.needsUpdate = true;
    }
    state.done = true;
    state.capturedNight = state.wantNight;
  }

  return {
    // 낮(0)/밤(1) 이 바뀌면 다음에 보일 때 다시 찍음
    invalidate(night) {
      state.wantNight = night > 0.5 ? 1 : 0;
    },
    dispose() {
      state.envRT?.dispose();
      probe.onBeforeRender = prev;
    }
  };
}
