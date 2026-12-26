// 서울 청크 빈 블록 채우기 (클로드)
// OSM 에 건물이 빠진 동네는 청크 바닥이 회색 공터로 넓게 비어 '장난감 도면'처럼 보였음.
// 불러온 청크 사본에서만: 차도·기존 건물·나무·물·공원·명소를 피해
//   · 큰길가: 1층 상가(통유리) + 4~10층 상가·업무 건물, 가끔 고층
//   · 블록 안쪽: 3~5층 빌라·다가구가 골목(1~2m)을 두고 빽빽이
// 를 길 방향에 맞춰 세움. 재질은 청크 건물 재질(CityBuilding*)을 그대로 써서 밤 창불·질감이 같음.
// GLB 파일은 건드리지 않음.
import * as THREE from 'three';

const CS = 2.5; // 격자 칸 (m)
const SETBACK = 3.2; // 차도 끝에서 건물 벽까지 (인도)
const SKIP_IDS = /seoul-tower|gyeongbokgung|anguk-bukchon|changdeokgung|gwanghwamun|eunpyeong-hanok|seoul-cityhall|museum-ichon|songpa-olympic|bukhansan|suraksan|seongsu-forest|gyeongju-historic|gyeongju-bulguksa|andong-hahoe|hapcheon-haeinsa|buyeo-gungnamji|jeju-seongsan|jeonju-hanok|suwon-hwaseong|andong-wolyeong|gangneung-gyeongpo|kyoto-kiyomizu|agra-tajmahal|giza-pyramid|rio-christ|ny-liberty/;
const ROADLIKE = /_(Roads|Parking|ParkingLines|Bridges)$/;
// 명소 둘레(광장·역 앞마당 등)는 비움: city.js 서울 명소 시점의 바라보는 점 (청크 좌표)
const SPOT_CLEAR_R = 110;
const SPOT_TARGETS = [[0,0],[-362,-608],[-845,-225],[-1490,-545],[-1149,-956],[-920,-1650],[-996,-2204],[-999,-2421],[-1006,-2720],[530,-910],[-74,-1337],[1915,-1745],[1895,-2215],[-1013,1730],[-663,3029],[-2630,3720],[-4237,3490],[-5350,2770],[-6523,2155],[-1025,-3070],[-1185,-3944],[-5625,-705],[4180,780],[6810,2320],[650,4110],[3475,5919],[3504,5892],[6290,4405],[10085,4305],[245,-3140],[-8030,-1907],[-7515,3793],[2072,8090],[7270,1210],[-13525,-1973],[-16720,-820],[12264,3537],[9981,1645],[-8980,-660],[-5450,1280],[-4407,-10033],[-10690,5897],[-8555,4717],[-6154,6431],[-1291,5663],[-3460,9520],[-2138,11785],[5169,-3276],[3898,-4267],[8558,-5035],[4520,-7760],[6449,-11581],[6203,7700],[9988,7088],[-1080,-11880],[4249,-11358],[8650,-13400]];
const HARD_GAP = 12; // 철길·물에서 띄울 거리 (철도 부지·강변 둔치)
const HARDLIKE = /Rail|Platform|Water|Catenary/;
const queue = [];
let running = false;

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function addChunkInfill(id, model, { lite = false, rect = null, spots = null, style = 'korea', clipR = 0, delayMs = 1500, onAdded = null } = {}) {
  if (!model || model.userData.infillQueued || SKIP_IDS.test(id || '')) return;
  model.userData.infillQueued = true;
  queue.push({ id, model, lite, rect, spots, style, clipR, onAdded });
  if (!running) {
    running = true;
    setTimeout(pump, delayMs); // 땅 색칠(공원 초록)·덧씌우기 다 끝난 뒤
  }
}

function pump() {
  const job = queue.shift();
  if (!job) {
    running = false;
    return;
  }
  try {
    if (job.model.parent) buildInfill(job.model, job.lite, job);
  } catch (e) {
    console.warn('[infill]', job.id, e);
  }
  setTimeout(pump, 120);
}

function buildInfill(model, lite, opts = {}) {
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const rel = new THREE.Matrix4();
  const v = new THREE.Vector3();

  // 1) 청크 범위 = 땅(Terrain) 상자
  const terr = [];
  const others = [];
  const mats = new Map();
  model.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    let vis = true;
    for (let p = o; p && p !== model; p = p.parent) if (!p.visible) vis = false;
    if (!vis) return;
    if (o.userData.infill || o.name === 'RoadDetail' || o.parent?.name === 'RoadDetail') return;
    if (/Terrain/.test(o.name)) terr.push(o);
    else others.push(o);
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) if (m && /^CityBuilding/.test(m.name || '') && !mats.has(m.name)) mats.set(m.name, m);
  });
  if (!terr.length || !mats.has('CityBuildingRoof')) return;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const o of terr) {
    rel.multiplyMatrices(inv, o.matrixWorld);
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(rel);
      if (v.x < x0) x0 = v.x;
      if (v.x > x1) x1 = v.x;
      if (v.z < z0) z0 = v.z;
      if (v.z > z1) z1 = v.z;
    }
  }
  const nx = Math.ceil((x1 - x0) / CS) + 1;
  const nz = Math.ceil((z1 - z0) / CS) + 1;
  if (nx * nz > 4e6) return;
  const N = nx * nz;
  const urban = new Uint8Array(N); // 1 = 시가지 바닥
  const ground = new Float32Array(N).fill(NaN);
  const road = new Uint8Array(N);
  const block = new Uint8Array(N);
  const hard = new Uint8Array(N);

  // 삼각형 래스터 (칸 중심 포함 + 꼭짓점 칸)
  const tri = (ax, az, bx, bz, cx, cz, fn) => {
    const ci0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / CS));
    const ci1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / CS));
    const cj0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / CS));
    const cj1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz, cz) - z0) / CS));
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(den) < 1e-6) {
      for (const [px, pz] of [[ax, az], [bx, bz], [cx, cz], [(ax + bx) / 2, (az + bz) / 2], [(bx + cx) / 2, (bz + cz) / 2], [(ax + cx) / 2, (az + cz) / 2]]) {
        const i = Math.round((px - x0) / CS), j = Math.round((pz - z0) / CS);
        if (i >= 0 && j >= 0 && i < nx && j < nz) fn(j * nx + i, 1 / 3, 1 / 3, 1 / 3);
      }
      return;
    }
    for (let j = cj0; j <= cj1; j++) {
      const pz = z0 + j * CS;
      for (let i = ci0; i <= ci1; i++) {
        const px = x0 + i * CS;
        const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den;
        const l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den;
        const l3 = 1 - l1 - l2;
        if (l1 >= -0.02 && l2 >= -0.02 && l3 >= -0.02) fn(j * nx + i, l1, l2, l3);
      }
    }
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const eachTri = (o, cb) => {
    rel.multiplyMatrices(inv, o.matrixWorld);
    const g = o.geometry, P = g.attributes.position, ix = g.index;
    const n = ix ? ix.count : P.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, c = ix ? ix.getX(t + 2) : t + 2;
      A.fromBufferAttribute(P, a).applyMatrix4(rel);
      B.fromBufferAttribute(P, b).applyMatrix4(rel);
      C.fromBufferAttribute(P, c).applyMatrix4(rel);
      cb(a, b, c);
    }
  };

  // 2) 땅: 높이 + 시가지 여부 (세 꼭짓점이 모두 시가지 회색이어야)
  for (const o of terr) {
    const col = o.geometry.getAttribute('color');
    const mask = o.geometry.userData.urbanMask;
    const isUrban = (k) => {
      if (mask && !mask[k]) return false;
      if (!col) return !!mask;
      const r = col.getX(k), g = col.getY(k), b = col.getZ(k);
      // 다른 도시(opts.rect): 땅 색 범위가 서울과 달라 초록(공원·산)·파랑(물)만 아니면 시가지로 봄
      if (opts.rect) return g < Math.max(r, b) * 1.12;
      return g < Math.max(r, b) * 1.12 && b < r * 1.25 && Math.max(r, g, b) < 0.35;
    };
    eachTri(o, (a, b, c) => {
      const u = isUrban(a) && isUrban(b) && isUrban(c) ? 1 : 0;
      const ay = A.y, by = B.y, cy = C.y;
      tri(A.x, A.z, B.x, B.z, C.x, C.z, (k, l1, l2, l3) => {
        const y = ay * l1 + by * l2 + cy * l3;
        if (Number.isNaN(ground[k]) || y > ground[k]) {
          ground[k] = y;
          urban[k] = u;
        }
      });
    });
  }
  // 3) 길·그 밖의 모든 것(건물·나무·물·철길·명소·차량)
  for (const o of others) {
    if (opts.rect && /Water/.test(o.name)) continue; // 바다판이 땅 밑까지 깔린 도시: 아래에서 땅보다 높은 곳만 물로
    const mn = Array.isArray(o.material) ? '' : o.material?.name || '';
    const isRoad = ROADLIKE.test(o.name) || /RoadAsphalt|ParkingAsphalt|BridgeDeck/.test(mn);
    const isHard = HARDLIKE.test(o.name) || HARDLIKE.test(mn);
    const grid = isRoad ? road : isHard ? hard : block;
    eachTri(o, () => tri(A.x, A.z, B.x, B.z, C.x, C.z, (k) => (grid[k] = 1)));
  }
  // 다른 청크에 있는 서울 물(한강·석촌호수 등 하나로 된 물 메시)도 물로 침: 청크 땅은 호수 밑이 회색이라 빈터로 보였음
  {
    const waters = [];
    (model.parent || model).traverse((o) => {
      if (o.isMesh && /Water/.test(o.name || '') && (opts.rect || !model.getObjectById(o.id))) waters.push(o);
    });
    for (const o of waters) {
      rel.multiplyMatrices(inv, o.matrixWorld);
      const g = o.geometry, P = g.attributes.position, ix = g.index;
      if (!P) continue;
      const n = ix ? ix.count : P.count;
      for (let t = 0; t + 2 < n; t += 3) {
        const a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, c = ix ? ix.getX(t + 2) : t + 2;
        A.fromBufferAttribute(P, a).applyMatrix4(rel);
        if (A.x < x0 - 200 || A.x > x1 + 200 || A.z < z0 - 200 || A.z > z1 + 200) continue;
        B.fromBufferAttribute(P, b).applyMatrix4(rel);
        C.fromBufferAttribute(P, c).applyMatrix4(rel);
        const wy = (A.y + B.y + C.y) / 3;
        // 땅보다 물이 위에 보이는 칸만 (땅 밑에 깔린 물판은 무시)
        tri(A.x, A.z, B.x, B.z, C.x, C.z, (k) => {
          if (!(ground[k] > wy + 0.3)) hard[k] = 1;
        });
      }
    }
  }
  // 덧씌운 명소 둘레는 넉넉히 비움
  model.traverse((o) => {
    if (!o.userData?.highlightRoot || o === model) return;
    const bb = new THREE.Box3().setFromObject(o).applyMatrix4(inv);
    if (bb.isEmpty()) return;
    const i0 = Math.max(0, Math.floor((bb.min.x - 30 - x0) / CS)), i1 = Math.min(nx - 1, Math.ceil((bb.max.x + 30 - x0) / CS));
    const j0 = Math.max(0, Math.floor((bb.min.z - 30 - z0) / CS)), j1 = Math.min(nz - 1, Math.ceil((bb.max.z + 30 - z0) / CS));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) block[j * nx + i] = 1;
  });

  // 4) 차도까지 거리 (샴퍼 3-4)
  const BIG = 1e6;
  const chamfer = (src) => {
    const dist = new Float32Array(N);
    for (let k = 0; k < N; k++) dist[k] = src[k] ? 0 : BIG;
    const d1 = CS, d2 = CS * Math.SQRT2;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        let d = dist[k];
        if (i > 0) d = Math.min(d, dist[k - 1] + d1);
        if (j > 0) {
          d = Math.min(d, dist[k - nx] + d1);
          if (i > 0) d = Math.min(d, dist[k - nx - 1] + d2);
          if (i < nx - 1) d = Math.min(d, dist[k - nx + 1] + d2);
        }
        dist[k] = d;
      }
    }
    for (let j = nz - 1; j >= 0; j--) {
      for (let i = nx - 1; i >= 0; i--) {
        const k = j * nx + i;
        let d = dist[k];
        if (i < nx - 1) d = Math.min(d, dist[k + 1] + d1);
        if (j < nz - 1) {
          d = Math.min(d, dist[k + nx] + d1);
          if (i < nx - 1) d = Math.min(d, dist[k + nx + 1] + d2);
          if (i > 0) d = Math.min(d, dist[k + nx - 1] + d2);
        }
        dist[k] = d;
      }
    }
    return dist;
  };
  const dist = chamfer(road);
  // 철길·물 둘레 + 명소 둘레는 막음
  {
    const hd = chamfer(hard);
    for (let k = 0; k < N; k++) if (hd[k] < HARD_GAP) block[k] = 1;
    // 다른 도시(부산 등)는 덧씌우기가 준 자리·반지름만 비움, rect 밖은 막음
    for (const [sx, sz, sr] of opts.spots || SPOT_TARGETS) {
      const R = sr || SPOT_CLEAR_R;
      if (sx + R < x0 || sx - R > x1 || sz + R < z0 || sz - R > z1) continue;
      const i0 = Math.max(0, Math.floor((sx - R - x0) / CS)), i1 = Math.min(nx - 1, Math.ceil((sx + R - x0) / CS));
      const j0 = Math.max(0, Math.floor((sz - R - z0) / CS)), j1 = Math.min(nz - 1, Math.ceil((sz + R - z0) / CS));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          if (Math.hypot(x0 + i * CS - sx, z0 + j * CS - sz) < R) block[j * nx + i] = 1;
        }
      }
    }
  }
  if (opts.clipR > 0) {
    const cxClip = 0.5 * (x0 + x1);
    const czClip = 0.5 * (z0 + z1);
    const rLim = opts.clipR;
    for (let j = 0; j < nz; j++) {
      const z = z0 + j * CS - czClip;
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * CS - cxClip;
        if (Math.hypot(x, z) > rLim) block[j * nx + i] = 1;
      }
    }
  }
  if (opts.rect) {
    const [rx0, rx1, rz0, rz1] = opts.rect;
    for (let j = 0; j < nz; j++) {
      const z = z0 + j * CS;
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * CS;
        if (x < rx0 || x > rx1 || z < rz0 || z > rz1) block[j * nx + i] = 1;
      }
    }
  }
  // 건물은 길 가장자리에서 반 칸 안쪽까지 섞여 있으니 실제 거리 ≈ dist - CS/2

  // 5) 놓기
  const occ = new Uint8Array(N);
  const cellAt = (x, z) => {
    const i = Math.round((x - x0) / CS), j = Math.round((z - z0) / CS);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return -1;
    return j * nx + i;
  };
  const gradAt = (k) => {
    const i = k % nx, j = (k / nx) | 0;
    if (i < 2 || j < 2 || i >= nx - 2 || j >= nz - 2) return null;
    const gx = dist[k + 2] - dist[k - 2], gz = dist[k + 2 * nx] - dist[k - 2 * nx];
    const L = Math.hypot(gx, gz);
    if (L < 1e-3 || dist[k + 2] >= BIG || dist[k - 2] >= BIG) return null;
    return [gx / L, gz / L];
  };
  const fits = (cx, cz, nxv, nzv, w, d, minRoad) => {
    // 길 방향 단위벡터 t=(−nz, nx), 깊이 방향 n
    const tx = -nzv, tz = nxv;
    let gMin = Infinity, gMax = -Infinity;
    for (let a = -0.5; a <= 0.5001; a += 1 / Math.max(2, Math.ceil(w / 1.8))) {
      for (let b = -0.5; b <= 0.5001; b += 1 / Math.max(2, Math.ceil(d / 1.8))) {
        const k = cellAt(cx + tx * a * w + nxv * b * d, cz + tz * a * w + nzv * b * d);
        if (k < 0 || !urban[k] || block[k] || road[k] || occ[k]) return null;
        if (dist[k] - CS * 0.5 < minRoad) return null;
        const y = ground[k];
        if (Number.isNaN(y)) return null;
        if (y < gMin) gMin = y;
        if (y > gMax) gMax = y;
      }
    }
    if (gMax - gMin > 4.5) return null;
    return gMin;
  };
  const mark = (cx, cz, nxv, nzv, w, d, gap) => {
    const tx = -nzv, tz = nxv;
    const W = w + gap * 2, D = d + gap * 2;
    for (let a = -0.5; a <= 0.5001; a += 1 / Math.ceil(W / (CS * 0.7))) {
      for (let b = -0.5; b <= 0.5001; b += 1 / Math.ceil(D / (CS * 0.7))) {
        const k = cellAt(cx + tx * a * W + nxv * b * D, cz + tz * a * W + nzv * b * D);
        if (k >= 0) occ[k] = 1;
      }
    }
  };

  const styleEur = opts.style === 'europe';
  const styleJp = opts.style === 'japan';
  const items = [];
  const place = (cx, cz, nxv, nzv, w, d, front, seed) => {
    const gy = fits(cx, cz, nxv, nzv, w, d, SETBACK - 0.3);
    if (gy === null) return false;
    // 높이: 큰길가 4~10층(가끔 12~18층), 안쪽 3~5층 빌라
    const r = hash(seed, 3.3);
    let floors;
    // 서울 이면도로 건물은 대개 바닥보다 낮고 뭉툭함: 층수는 짧은 변 길이에 묶음 (연필 같은 탑 방지)
    const minSide = Math.min(w, d);
    if (styleEur) {
      // 유럽 도심: 3~7층 석회암·사암·벽돌 중저층 블록 위주
      floors = front ? 4 + Math.floor(hash(seed, 5.1) * 3) : 3 + Math.floor(hash(seed, 5.7) * 3);
      floors = Math.min(floors, Math.max(3, Math.round(minSide * 0.45)));
    } else if (front) {
      floors = r < 0.03 && minSide > 14 ? 10 + Math.floor(hash(seed, 4.4) * 6) : 3 + Math.floor(Math.pow(hash(seed, 5.1), 1.8) * 5);
      floors = Math.min(floors, Math.max(3, Math.round(minSide * (r < 0.03 ? 1.1 : 0.42))));
    } else {
      floors = 2 + Math.floor(hash(seed, 5.7) * 3);
      floors = Math.min(floors, Math.max(2, Math.round(minSide * 0.4)));
    }
    items.push({ cx, cz, nxv, nzv, w, d, gy: gy - 0.4, floors, front, seed });
    mark(cx, cz, nxv, nzv, w, d, front ? 0.9 : 0.75);
    return true;
  };

  // 5a) 길가 첫 줄: 도로에서 SETBACK 떨어진 칸을 따라 길 쪽을 보고 섬
  const frontCells = [];
  for (let k = 0; k < N; k++) {
    const dd = dist[k] - CS * 0.5;
    if (dd >= SETBACK && dd < SETBACK + CS && urban[k] && !block[k]) frontCells.push(k);
  }
  for (const k of frontCells) {
    if (occ[k]) continue;
    const g = gradAt(k);
    if (!g) continue;
    const px = x0 + (k % nx) * CS, pz = z0 + ((k / nx) | 0) * CS;
    const seed = hash(px * 0.37, pz * 0.41);
    if (seed < 0.1) continue; // 가끔 빈 자리 (주차장·마당)
    let w = 10 + hash(px, 1.7) * 14;
    let d = 12 + hash(pz, 2.3) * 9;
    for (let tryi = 0; tryi < 3; tryi++) {
      const cx = px + g[0] * (d / 2 + 0.3), cz = pz + g[1] * (d / 2 + 0.3);
      if (place(cx, cz, g[0], g[1], w, d, true, seed)) break;
      w *= 0.72;
      d *= 0.78;
      if (w < 6.5 || d < 7) break;
    }
  }
  // 5b) 블록 안쪽: 흩뿌린 격자, 가까운 길 결을 따라
  const STEP = lite ? 15 : 12;
  for (let z = z0 + STEP / 2; z < z1; z += STEP) {
    for (let x = x0 + STEP / 2; x < x1; x += STEP) {
      const jx = x + (hash(x, z) - 0.5) * STEP * 0.5;
      const jz = z + (hash(z, x) - 0.5) * STEP * 0.5;
      const k = cellAt(jx, jz);
      if (k < 0 || occ[k] || !urban[k] || block[k] || road[k]) continue;
      const seed = hash(jx * 0.29, jz * 0.31);
      if (seed < 0.12) continue;
      const g = gradAt(k) || [0, 1];
      let w = 9 + hash(jx, 3.9) * 8, d = 9 + hash(jz, 4.1) * 7;
      for (let tryi = 0; tryi < 2; tryi++) {
        if (place(jx, jz, g[0], g[1], w, d, false, seed)) break;
        w *= 0.75;
        d *= 0.75;
      }
    }
  }
  if (!items.length) return;

  // 6) 재질별 지오메트리 (청크 건물과 같은 UV 규칙: 벽 u = 둘레/24m, v = 1 − 높이/24m; 1층 상가 띠 u = 둘레/18m, v 0(위)~1(아래))
  const pick = (front, seed, floors) => {
    const r = hash(seed, 8.8);
    const tall = floors >= 8;
    const opts = styleEur
      ? [['CityBuildingStone', 0.34], ['CityBuildingSandstone', 0.28], ['CityBuildingStucco', 0.20], ['CityBuildingBrick', 0.14], ['CityBuildingApt', 0.04]]
      : styleJp
        ? (tall
            ? [['CityBuildingSilverGrid', 0.26], ['CityBuildingObsidian', 0.22], ['CityBuildingCyan', 0.18], ['CityBuildingStone', 0.18], ['CityBuildingBrick', 0.08], ['CityBuildingCopper', 0.08]]
            : front
              ? [['CityBuildingStone', 0.24], ['CityBuildingSandstone', 0.18], ['CityBuildingBrick', 0.22], ['CityBuildingConcreteMod', 0.16], ['CityBuildingSilverGrid', 0.10], ['CityBuildingApt', 0.10]]
              : [['CityBuildingBrick', 0.32], ['CityBuildingConcreteMod', 0.26], ['CityBuildingSandstone', 0.22], ['CityBuildingStone', 0.20]])
        : tall
          ? [['CityBuildingSilverGrid', 0.25], ['CityBuildingCyan', 0.2], ['CityBuildingObsidian', 0.2], ['CityBuildingStone', 0.15], ['CityBuildingEmerald', 0.1], ['CityBuildingCopper', 0.1]]
          : front
            ? [['CityBuildingStone', 0.24], ['CityBuildingSandstone', 0.18], ['CityBuildingApt', 0.14], ['CityBuildingBrick', 0.18], ['CityBuildingSilverGrid', 0.1], ['CityBuildingCopper', 0.06], ['CityBuildingCyan', 0.1]]
            : [['CityBuildingBrick', 0.36], ['CityBuildingSandstone', 0.2], ['CityBuildingApt', 0.24], ['CityBuildingStone', 0.2]];
    const avail = opts.filter(([n]) => mats.has(n));
    if (!avail.length) return mats.get('CityBuildingApt') || mats.values().next().value;
    const tot = avail.reduce((s, [, p]) => s + p, 0);
    let acc = 0;
    for (const [n, p] of avail) {
      acc += p / tot;
      if (r <= acc) return mats.get(n);
    }
    return mats.get(avail[avail.length - 1][0]);
  };
  const buckets = new Map(); // material → {P, Nn, U}
  const bucket = (m) => {
    let b = buckets.get(m);
    if (!b) buckets.set(m, (b = { P: [], Nn: [], U: [] }));
    return b;
  };
  const quad = (bk, p0, p1, p2, p3, n, u0, u1, v0, v1) => {
    // p0 아래왼, p1 아래오, p2 위오, p3 위왼
    const P = bk.P, Nn = bk.Nn, U = bk.U;
    for (const [p, uu, vv] of [[p0, u0, v0], [p1, u1, v0], [p2, u1, v1], [p0, u0, v0], [p2, u1, v1], [p3, u0, v1]]) {
      P.push(p[0], p[1], p[2]);
      Nn.push(n[0], n[1], n[2]);
      U.push(uu, vv);
    }
  };
  const roofMat = mats.get('CityBuildingRoof');
  const retailMat = mats.get('CityBuildingRetailGround');
  const boxWalls = (bk, cs, y0, y1, uScale, vFn) => {
    // cs: 네 모서리 (반시계, 위에서 볼 때 바깥을 향하게)
    let per = 0;
    for (let e = 0; e < 4; e++) {
      const a = cs[e], b = cs[(e + 1) % 4];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nX = -(b[1] - a[1]) / len, nZ = (b[0] - a[0]) / len;
      quad(bk, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [nX, 0, nZ], per / uScale, (per + len) / uScale, vFn(y0), vFn(y1));
      per += len;
    }
  };
  const roofQuad = (bk, cs, y) => {
    quad(bk, [cs[0][0], y, cs[0][1]], [cs[1][0], y, cs[1][1]], [cs[2][0], y, cs[2][1]], [cs[3][0], y, cs[3][1]], [0, 1, 0], 0.04, 0.04, 0.96, 0.96);
  };
  const corners = (cx, cz, tx, tz, nxv, nzv, w, d) => {
    const hw = w / 2, hd = d / 2;
    const c = [
      [cx - tx * hw - nxv * hd, cz - tz * hw - nzv * hd],
      [cx + tx * hw - nxv * hd, cz + tz * hw - nzv * hd],
      [cx + tx * hw + nxv * hd, cz + tz * hw + nzv * hd],
      [cx - tx * hw + nxv * hd, cz - tz * hw + nzv * hd]
    ];
    // 삼각형 앞면이 바깥(벽)·위(지붕)를 보게: xz 부호 넓이가 음수인 순서로 맞춤
    const area = (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[2][0] - c[0][0]) * (c[1][1] - c[0][1]);
    return area > 0 ? c.reverse() : c;
  };
  for (const it of items) {
    const { cx, cz, nxv, nzv, w, d, gy, floors, front, seed } = it;
    const tx = -nzv, tz = nxv;
    const cs = corners(cx, cz, tx, tz, nxv, nzv, w, d);
    const topY = gy + 0.4 + floors * 3.2;
    let bodyY0 = gy;
    if (front && retailMat) {
      const rTop = gy + 0.4 + 4.6;
      const yb = gy;
      boxWalls(bucket(retailMat), cs, yb, rTop, 18, (y) => (rTop - y) / (rTop - yb));
      bodyY0 = rTop;
    }
    const m = pick(front, seed, floors);
    boxWalls(bucket(m), cs, bodyY0, topY, 24, (y) => 1 - (y - bodyY0) / 24);
    roofQuad(bucket(roofMat), cs, topY);
    // 옥상: 난간 겸 옥탑(계단실·물탱크) 하나
    if (hash(seed, 9.4) < 0.55) {
      const ow = Math.min(w * 0.35, 4.5), od = Math.min(d * 0.35, 4);
      const ox = cx + tx * (hash(seed, 1.1) - 0.5) * (w - ow) * 0.7 + nxv * (hash(seed, 2.2) - 0.5) * (d - od) * 0.7;
      const oz = cz + tz * (hash(seed, 1.1) - 0.5) * (w - ow) * 0.7 + nzv * (hash(seed, 2.2) - 0.5) * (d - od) * 0.7;
      const oc = corners(ox, oz, tx, tz, nxv, nzv, ow, od);
      const oh = 2.6 + hash(seed, 3.6) * 0.8;
      boxWalls(bucket(roofMat), oc, topY, topY + oh, 24, () => 0.96);
      roofQuad(bucket(roofMat), oc, topY + oh);
    }
  }
  const group = new THREE.Group();
  group.name = 'SeoulInfill';
  group.userData.infill = true;
  for (const [m, b] of buckets) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.Nn, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.U, 2));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `Infill_Bldgs_${m.name}`;
    mesh.userData.infill = true;
    mesh.castShadow = !lite;
    mesh.receiveShadow = !lite;
    group.add(mesh);
  }
  model.add(group);
  opts.onAdded?.(group);
  model.userData.infillCount = items.length;
}
