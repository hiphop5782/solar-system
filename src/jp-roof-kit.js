// 일본 전통 지붕·벽·돌 받침 도구 (오사카성·교토가 같이 씀)
// 재질 이름: st.tile/trim/ridge/barge 와 under·plaster·leaf·copingstone·rampart 가 조립기에 있어야 함
import * as THREE from 'three';
import { boxAt, roofGeometry } from './gwanghwamun-gate.js?v=376';

// box(S, 재질, F, 폭, 높이, 깊이, x, y, z): 도시마다 가진 상자 도우미
export function createRoofKit(box) {
  // ── 기와지붕 도구. 모두 F(제자리 행렬) 안의 좌표
  const skirt = (S, F, We, De, Wi, Di, y0, y1, lift, st, segA = 14, segS = 4) => {
    const R = roofGeometry({ We, De, Wi, Di, yOut: y0, yIn: y1, lift, push: 0.025, pow: 1.35, thick: 0.42, segA, segS, tile: 2.6 });
    S.put(st.tile, R.top, F); S.put('under', R.under, F); S.put(st.trim, R.fascia, F); S.put(st.ridge, R.hips, F);
  };
  // 맞배: 용마루가 x축. 양 끝 삼각 벽은 흰 회벽 + 금장식
  const gable = (S, F, w, d, y0, h, st, end = 0.7) => {
    const n = 5, prof = Array.from({ length: n + 1 }, (_, k) => [(d / 2) * (1 - k / n), y0 + h * Math.pow(k / n, 1.18)]);
    for (const s of [-1, 1]) {
      const pos = [], uv = [], under = [];
      for (let k = 0; k < n; k++) {
        const [za, ya] = prof[k], [zb, yb] = prof[k + 1], v = [[-w / 2, ya, s * za], [w / 2, ya, s * za], [w / 2, yb, s * zb], [-w / 2, yb, s * zb]];
        for (const i of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(...v[i]); uv.push(v[i][0] / 2.6, (k + (i > 1 ? 1 : 0)) * (d / 2 / n) / 2.6); }
        for (const x of [-w / 2 + end, w / 2 - end]) { const a = [x, ya - 0.1, s * za], b = [x, yb - 0.1, s * zb], c = [x, y0 - 0.3, s * za], e = [x, y0 - 0.3, s * zb]; under.push(...a, ...b, ...c, ...b, ...e, ...c); }
        for (const x of [-w / 2, w / 2]) { // 박공널
          const L = Math.hypot(zb - za, yb - ya) + 0.12, g = boxAt(0.24, 0.55, L, 0, 0, 0).rotateX(Math.atan2(yb - ya, s * (za - zb)) * 1).translate(x, (ya + yb) / 2 - 0.2, (s * (za + zb)) / 2);
          S.put(st.barge || st.trim, g, F);
        }
      }
      const g = new THREE.BufferGeometry(), e = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      e.setAttribute('position', new THREE.Float32BufferAttribute(under, 3));
      S.put(st.tile, g, F); S.put('plaster', e, F);
    }
    box(S, st.ridge, F, w + 0.5, 0.7, 0.62, 0, y0 + h + 0.2, 0);
    for (const s of [-1, 1]) if (st.gold) { box(S, 'leaf', F, 0.16, h * 0.32, d * 0.09, s * (w / 2 + 0.1), y0 + h * 0.72, 0); box(S, 'leaf', F, 0.16, 0.3, d * 0.34, s * (w / 2 - end + 0.1), y0 + h * 0.3, 0); }
  };
  const Y90 = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  // 팔작: 네 면 처마 + 위쪽 맞배
  const irimoya = (S, F, W, D, y0, h, st, lift = 0.7, segA = 14, segS = 4) => {
    const along = W >= D, f = along ? F : F.clone().multiply(Y90), w = along ? W : D, d = along ? D : W, iw = w - d * 0.42, id = d * 0.56;
    skirt(S, f, w, d, iw, id, y0, y0 + h * 0.4, lift, st, segA, segS);
    gable(S, f, iw + 0.9, id + 0.5, y0 + h * 0.4 - 0.1, h * 0.6, st);
    return [f, iw];
  };
  const wbox = (S, mat, F, w, d, y0, y1, bay = 7.2, fl = 4.2, one = false) => {
    const c = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], pos = [], uv = [];
    c.forEach((a, i) => { const b = c[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), U = one ? 1 : Math.max(1, Math.round((L / bay) * 2) / 2), V = one ? 1 : Math.max(1, Math.round((y1 - y0) / fl)); for (const [p, y, u, v] of [[a, y0, 0, 0], [b, y0, U, 0], [b, y1, U, V], [a, y0, 0, 0], [b, y1, U, V], [a, y1, 0, V]]) { pos.push(p[0], y, p[1]); uv.push(u, v); } });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    S.put(mat, g, F);
  };
  // 부채꼴로 휜 돌 받침
  const stoneBase = (S, F, wb, db, wt, dt, y0, y1, mat = 'rampart') => {
    const n = 5, pos = [], uv = [], lv = Array.from({ length: n + 1 }, (_, k) => { const f = k / n, e = Math.pow(1 - f, 1.7); return [wt + (wb - wt) * e, dt + (db - dt) * e, y0 + (y1 - y0) * f]; });
    for (let k = 0; k < n; k++) for (let s = 0; s < 4; s++) {
      const P = ([w, d, y], t) => { const c = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]][(s + t) % 4]; return [c[0], y, c[1]]; };
      const v = [P(lv[k], 0), P(lv[k], 1), P(lv[k + 1], 1), P(lv[k + 1], 0)];
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...v[i]); uv.push((s % 2 ? v[i][2] : v[i][0]) / 12, v[i][1] / 12); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    S.put(mat, g, F);
    box(S, 'copingstone', F, wt, 0.2, dt, 0, y1 - 0.08, 0);
  };
  return { skirt, gable, irimoya, wbox, stoneBase };
}
