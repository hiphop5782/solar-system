// 도시 도로·건물 구획 점검: 런타임 정리 코드를 그대로 통과시킨 모델에서 건물 바닥 단면과 차도 겹침을 잰다.
// 쓰는 법: 정적 서버를 띄우고 /tools/qa/road-audit.html?ids=a,b (없으면 전체) → window.AUDIT
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { TOURIST_LANDMARKS } from '../../src/data/landmarks.js';

const loader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath('/src/assets/draco/');
draco.setWorkerLimit(4);
loader.setDRACOLoader(draco);

const RE_BLDG = /(_Bldgs?(_|\b)|BuildingMesh|RealBuildings)/i;
const RE_ROAD = /(_Roads?(_|\b)|RealRoads|RoadMesh|OuterRoads|_Bridges?(_|\b)|^SeoulRoad_(road|deck|bridge))/i;
const RE_ROAD_SKIP = /(Overlay|Line|Mark|Curb|Walk(?!er)|Trail|Alley|Detail|Path|Steps|Paving)/i;

export const EXTRA = { 'kr-busan-haeundae': ['kr-busan-gwangalli', 'kr-busan-dalmaji'] };

// 부모 이름까지 봐야 함: 재질이 여럿인 메시는 GLTFLoader 가 '_1','_2' 꼬리를 붙인 조각으로 쪼갬
function nameChain(o, root) {
  let s = '';
  for (let p = o; p && p !== root; p = p.parent) s += `${p.name || ''}|`;
  return s;
}
const shown = (o, root) => {
  for (let p = o; p && p !== root.parent; p = p.parent) if (!p.visible) return false;
  return true;
};

export function collect(model) {
  const roads = [], bldgs = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position || !shown(o, model)) return;
    const nm = nameChain(o, model);
    if (o.userData.infill || o.parent?.userData?.infill) { if (/^CityBuilding/.test([o.material].flat()[0]?.name || '')) bldgs.push(o); }
    else if (RE_BLDG.test(nm)) bldgs.push(o);
    else if (RE_ROAD.test(nm) && !RE_ROAD_SKIP.test(o.name || '')) roads.push(o);
  });
  return { roads, bldgs };
}

function triangles(meshes, model) {
  const inv = model.matrixWorld.clone().invert(), rel = new THREE.Matrix4(), v = new THREE.Vector3();
  const out = [];
  for (const m of meshes) {
    rel.multiplyMatrices(inv, m.matrixWorld);
    const P = m.geometry.attributes.position, ix = m.geometry.index;
    const V = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(rel); V[i * 3] = v.x; V[i * 3 + 1] = v.y; V[i * 3 + 2] = v.z; }
    const n = ix ? ix.count : P.count;
    const T = new Float32Array(Math.floor(n / 3) * 9);
    for (let t = 0; t < Math.floor(n / 3) * 3; t++) { const k = (ix ? ix.getX(t) : t) * 3; T[t * 3] = V[k]; T[t * 3 + 1] = V[k + 1]; T[t * 3 + 2] = V[k + 2]; }
    out.push(T);
  }
  const all = new Float32Array(out.reduce((s, a) => s + a.length, 0));
  let o = 0; for (const a of out) { all.set(a, o); o += a.length; }
  return all;
}

export function measure(model) {
  model.updateMatrixWorld(true);
  const { roads, bldgs } = collect(model);
  const R = triangles(roads, model), B = triangles(bldgs, model);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const A of [R, B]) for (let i = 0; i < A.length; i += 3) { x0 = Math.min(x0, A[i]); x1 = Math.max(x1, A[i]); z0 = Math.min(z0, A[i + 2]); z1 = Math.max(z1, A[i + 2]); }
  if (!B.length) return { roadMeshes: roads.length, bldgMeshes: 0, buildings: 0, hit: [], roadM2: 0, overlapM2: 0 };
  const nx = Math.ceil(x1 - x0) + 2, nz = Math.ceil(z1 - z0) + 2;
  const lo = new Float32Array(nx * nz).fill(NaN), hi = new Float32Array(nx * nz).fill(NaN);
  let roadM2 = 0;
  for (let t = 0; t < R.length; t += 9) {
    const ax = R[t] - x0, ay = R[t + 1], az = R[t + 2] - z0, bx = R[t + 3] - x0, by = R[t + 4], bz = R[t + 5] - z0, cx = R[t + 6] - x0, cy = R[t + 7], cz = R[t + 8] - z0;
    const den = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(den) < 1e-5) continue;
    const i0 = Math.ceil(Math.min(ax, bx, cx) - 0.5), i1 = Math.floor(Math.max(ax, bx, cx) - 0.5), j0 = Math.ceil(Math.min(az, bz, cz) - 0.5), j1 = Math.floor(Math.max(az, bz, cz) - 0.5);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5, pz = j + 0.5;
      const w0 = ((bx - px) * (cz - pz) - (cx - px) * (bz - pz)) / den, w1 = ((cx - px) * (az - pz) - (ax - px) * (cz - pz)) / den, w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const y = ay * w0 + by * w1 + cy * w2, k = j * nx + i;
      if (lo[k] !== lo[k]) { lo[k] = hi[k] = y; roadM2++; } else { if (y < lo[k]) lo[k] = y; if (y > hi[k]) hi[k] = y; }
    }
  }
  // 건물 덩어리: 꼭짓점 0.1m 로 붙여 연결 성분
  const nt = B.length / 9, par = new Int32Array(nt); for (let i = 0; i < nt; i++) par[i] = i;
  const find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  let ymin = Infinity; for (let i = 1; i < B.length; i += 3) ymin = Math.min(ymin, B[i]);
  const seen = new Map();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const p = t * 9 + k * 3;
    const key = (Math.round((B[p] - x0) * 10) * 131072 + Math.round((B[p + 2] - z0) * 10)) * 32768 + Math.round((B[p + 1] - ymin) * 10);
    const s = seen.get(key); if (s === undefined) seen.set(key, t); else { const a = find(s), b = find(t); if (a !== b) par[a] = b; }
  }
  const comps = new Map();
  for (let t = 0; t < nt; t++) { const r = find(t); let c = comps.get(r); if (!c) comps.set(r, (c = { t: [], y0: Infinity, y1: -Infinity })); c.t.push(t); for (let k = 1; k < 9; k += 3) { const y = B[t * 9 + k]; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y; } }
  let buildings = 0, overlapM2 = 0, footM2 = 0; const hit = [];
  for (const c of comps.values()) {
    if (c.y1 - c.y0 < 2) continue;
    // 중간 높이로 자른 단면을 짝수-홀수 규칙으로 채움
    const ys = (c.y0 + c.y1) / 2 + 0.0137, rows = new Map();
    for (const t of c.t) {
      const p = []; for (let k = 0; k < 3; k++) { const a = t * 9 + k * 3, b = t * 9 + ((k + 1) % 3) * 3; const ya = B[a + 1], yb = B[b + 1]; if ((ya > ys) !== (yb > ys)) { const f = (ys - ya) / (yb - ya); p.push(B[a] + (B[b] - B[a]) * f - x0, B[a + 2] + (B[b + 2] - B[a + 2]) * f - z0); } }
      if (p.length !== 4) continue;
      let [xa, za, xb, zb] = p; if (za > zb) [xa, za, xb, zb] = [xb, zb, xa, za];
      for (let j = Math.ceil(za - 0.5); j + 0.5 < zb; j++) { let r = rows.get(j); if (!r) rows.set(j, (r = [])); r.push(xa + (xb - xa) * ((j + 0.5 - za) / (zb - za))); }
    }
    if (!rows.size) continue;
    buildings++;
    let foot = 0, over = 0, sx = 0, sz = 0;
    for (const [j, r] of rows) {
      r.sort((a, b) => a - b);
      for (let q = 0; q + 1 < r.length; q += 2) for (let i = Math.ceil(r[q] - 0.5); i + 0.5 < r[q + 1]; i++) {
        foot++; const k = j * nx + i, a = lo[k], b = hi[k];
        if (a === a && ((c.y0 <= a + 2 && c.y1 >= a + 1.5) || (c.y0 <= b + 2 && c.y1 >= b + 1.5))) { over++; sx += i; sz += j; }
      }
    }
    footM2 += foot; overlapM2 += over;
    if (over >= 3) hit.push({ x: Math.round(sx / over + x0), z: Math.round(sz / over + z0), y: Math.round(c.y0), h: Math.round(c.y1 - c.y0), foot, over });
  }
  hit.sort((a, b) => b.over - a.over);
  return { roadMeshes: roads.length, bldgMeshes: bldgs.length, bldgNames: bldgs.slice(0, 4).map((o) => o.name), buildings, footM2, roadM2, overlapM2, hits: hit.length, severe: hit.filter((h) => h.over >= 30 || h.over > h.foot * 0.25).length, hit: hit.slice(0, 12) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// step=0: 구획 정리 없이 (전), 그 밖: 정리 뒤
export async function process(id, step = '1') {
  const V = '?v=374';
  const [{ settleBuildings }, { tidyStreets }, { withSeoulRoads }, { retoneCityGround }, { dedupeHanBridges }, { applyLandmarkOverlay }, { addChunkInfill }] = await Promise.all(
    ['city-blocks', 'road-tidy', 'seoul-roads', 'seoul-ground-tone', 'seoul-bridge-dedupe', 'landmark-overlays', 'seoul-infill'].map((n) => import(`../../src/${n}.js${V}`)));
  const seoul = /^(namsan|city)-|^seoul-tower$/.test(id);
  const gltf = await new Promise((res, rej) => loader.load(`/src/assets/models/${id}.glb`, seoul ? withSeoulRoads(id, res) : res, undefined, rej));
  const model = gltf.scene, root = new THREE.Group();
  root.add(model);
  const errs = [];
  const run = (n, f) => { try { f(); } catch (e) { errs.push(`${n}: ${e.message}`); } };
  run('retone', () => retoneCityGround(model, seoul ? {} : { diorama: true }));
  if (seoul) run('dedupe', () => dedupeHanBridges(model));
  run('overlay', () => applyLandmarkOverlay(id, model));
  run('tidy', () => tidyStreets(model, seoul ? '' : id));
  const raw = measure(model), t0 = performance.now();
  if (!seoul && step !== '0') run('settle', () => settleBuildings(model));
  const ms = Math.round(performance.now() - t0);
  addChunkInfill(id, model, { delayMs: 0, spots: [] });
  await sleep(200);
  const final = measure(model);
  return { id, seoul, ms, raw, final, errs, stats: model.userData.blocks, model };
}

export async function run(ids, ver) {
  window.AUDIT = { done: 0, total: ids.length, rows: [] };
  for (const id of ids) {
    try { const r = await process(id, ver); delete r.model; window.AUDIT.rows.push(r); } catch (e) { window.AUDIT.rows.push({ id, fail: String(e.message || e) }); }
    window.AUDIT.done++;
    document.title = `${window.AUDIT.done}/${ids.length}`;
  }
}
const p = new URLSearchParams(location.search);
export const ALL = TOURIST_LANDMARKS.flatMap((l) => [l.id, ...(EXTRA[l.id] || [])]);
// ids=seoul: 서울 스트리밍 청크 전부
const seoulIds = async () => [...(await (await fetch('/src/city.js')).text()).matchAll(/\{ id: '((?:namsan|city)-[\w-]+)', cx:/g)].map((m) => m[1]);
if (p.get('ids') !== 'none') run(p.get('ids') === 'seoul' ? await seoulIds() : p.get('ids') ? p.get('ids').split(',') : ALL, p.get('v') || '1');
