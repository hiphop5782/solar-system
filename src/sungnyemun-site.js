// 숭례문(남대문) 둘레 바로잡기 (클로드) — 청크 city-sungnyemun-seosomun
// GLB 상태: 문이 실제보다 20m쯤 북쪽에 동서로 반듯이 놓였고, 양옆 성벽이 107m 일자로 뻗어 길까지 나옴.
//          둘레엔 지름 67m 흰 화강석 원판 + 땅보다 최대 2m 떠 있는 잔디 판(지형과 깜빡임).
// 고친 모습(OSM 기준):
//  · 문을 실제 자리·방향(긴 축이 북동-남서로 약 42°)으로 돌려 앉힘
//  · 복원 성곽: 문 북동쪽 끝에서 북쪽으로 약 60m, 남서쪽 끝에서 서쪽으로 약 19m
//  · 숭례문광장 윤곽대로 땅에 붙은 잔디 + 문·성벽 둘레 박석 포장 + 산책길
//  · 광장 안으로 들어온 도로·건물 조각은 지움
// 좌표 = 청크 좌표(m, N서울타워 원점, x 동쪽+, z 남쪽+).
import { TV_BROWSER } from './tv-remote.js?v=376';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LITE = TV_BROWSER;

const NEW_C = [-1141, -973]; // 실제 문 가운데 (OSM 767663127)
const ANG = (42 * Math.PI) / 180; // 긴 축이 동쪽에서 남쪽으로 42°
const HALF_LEN = 21; // 축대 반길이
const HALF_W = 9;

// 숭례문광장 (OSM 223298140)
const PARK = [
  [-1199, -901], [-1196, -914], [-1187, -952], [-1186, -958], [-1183, -969], [-1179, -976], [-1175, -985],
  [-1171, -989], [-1160, -1000], [-1153, -1005], [-1146, -1008], [-1134, -1012], [-1124, -1010], [-1120, -1008],
  [-1117, -1005], [-1115, -1001], [-1113, -997], [-1113, -990], [-1112, -983], [-1113, -968], [-1115, -942],
  [-1117, -915], [-1121, -903], [-1124, -900], [-1143, -878], [-1148, -870], [-1193, -897]
];
// 산책길 (OSM 한양도성 3코스 등)
const PATHS = [
  [[-1193, -897], [-1168, -924], [-1143, -974]],
  [[-1124, -1004], [-1118, -960], [-1116, -925], [-1106, -900]],
  [[-1129, -1009], [-1112, -990]],
  [[-1143, -990], [-1129, -974]]
];

// 문 둘레에 남길 큰길 (OSM primary·secondary·tertiary 가운뎃선, [반폭 m, 차로 수, 일방(1), 점들])
// 세종대로·남대문로·소월로·퇴계로·칠패로. 이 밖의 골목·연결로·서비스 도로 조각은 반경 안에서 지움
const ROAD_R = 220;
const KEEP_ROADS = [
  [4.3, 2, 1, [[-1123.9,-1027.2],[-1116.9,-1023.1],[-1113.2,-1020.9],[-1108.0,-1015.2],[-1104.8,-1010.2],[-1103.0,-1004.3],[-1103.0,-990.0],[-1103.1,-983.6],[-1103.9,-965.7],[-1105.0,-896.9],[-1104.8,-890.5],[-1103.0,-877.6],[-1100.9,-869.1],[-1094.4,-849.1],[-1083.0,-814.5],[-1080.8,-807.8],[-1079.6,-804.2],[-1060.2,-753.3],[-1054.6,-737.0],[-1050.7,-724.4]]],
  [4.3, 2, 0, [[-1472.3,-1247.1],[-1469.1,-1237.2],[-1429.0,-1175.1],[-1428.0,-1173.5],[-1407.3,-1138.5],[-1406.0,-1136.3],[-1381.1,-1097.9],[-1374.7,-1088.1],[-1306.1,-982.3]]],
  [14.2, 8, 1, [[-1115.3,-1073.0],[-1120.8,-1064.0],[-1130.8,-1055.2],[-1146.6,-1045.5]]],
  [5.9, 3, 1, [[-1361.0,-662.2],[-1359.2,-675.0],[-1343.2,-704.2],[-1329.6,-724.1],[-1306.7,-758.1],[-1258.2,-827.2],[-1248.6,-839.3],[-1220.1,-881.1],[-1213.7,-890.3],[-1208.8,-906.2],[-1199.7,-941.6],[-1192.7,-970.6],[-1188.5,-982.4],[-1183.9,-990.8],[-1177.8,-1000.9],[-1170.0,-1010.3],[-1161.5,-1018.4],[-1152.8,-1024.2]]],
  [5.9, 3, 1, [[-1066.7,-1046.4],[-1073.0,-1045.3],[-1081.5,-1044.9],[-1098.6,-1043.8]]],
  [5.9, 3, 1, [[-786.7,-1131.3],[-810.1,-1126.2],[-840.7,-1119.1],[-857.9,-1114.8],[-896.8,-1105.3],[-940.4,-1094.9],[-960.6,-1087.4],[-1007.4,-1067.5],[-1035.1,-1056.7],[-1053.1,-1048.6],[-1066.7,-1046.4]]],
  [7.6, 4, 0, [[-1475.0,-939.5],[-1467.4,-939.8],[-1461.7,-940.0],[-1455.6,-940.3],[-1440.7,-940.9],[-1366.7,-948.3],[-1292.4,-957.4],[-1273.3,-959.2],[-1268.3,-959.6]]],
  [7.6, 4, 1, [[-1225.0,-909.5],[-1238.5,-889.8],[-1264.4,-849.1],[-1326.6,-759.8],[-1358.1,-712.0]]],
  [5.9, 3, 1, [[-1146.6,-1045.5],[-1166.1,-1032.4],[-1186.2,-1014.4],[-1194.7,-1004.2],[-1204.3,-985.2]]],
  [4.3, 2, 1, [[-1152.8,-1024.2],[-1133.2,-1025.5],[-1123.9,-1027.2],[-1107.4,-1029.3],[-1096.6,-1030.2]]],
  [5.9, 3, 1, [[-1152.8,-1024.2],[-1144.5,-1028.9],[-1134.8,-1035.2],[-1120.1,-1044.2]]],
  [4.3, 2, 1, [[-1098.6,-1043.8],[-1100.0,-1055.7],[-1100.6,-1061.5],[-1100.3,-1070.3]]],
  [5.9, 3, 1, [[-1100.3,-1070.3],[-1090.3,-1098.7]]],
  [4.3, 2, 1, [[-1096.6,-1030.2],[-1081.7,-1032.2],[-1059.3,-1038.4]]],
  [14.2, 8, 1, [[-1104.7,-1101.3],[-1111.6,-1079.7],[-1115.3,-1073.0]]],
  [5.9, 3, 1, [[-1090.3,-1098.7],[-1059.9,-1193.3],[-1047.0,-1233.6],[-1042.7,-1249.4],[-1022.0,-1326.7],[-1000.1,-1401.5],[-998.1,-1408.2],[-992.9,-1426.6]]],
  [5.9, 3, 1, [[-1204.3,-985.2],[-1209.0,-966.8],[-1213.0,-946.0],[-1214.0,-940.4],[-1221.6,-919.8],[-1225.0,-909.5]]],
  [4.3, 2, 1, [[-1098.6,-1043.8],[-1120.1,-1044.2]]],
  [4.3, 2, 1, [[-1045.3,-726.8],[-1050.8,-743.2],[-1056.4,-759.6],[-1072.6,-807.4],[-1073.9,-810.9],[-1076.4,-817.4],[-1079.7,-830.1],[-1091.7,-864.4],[-1095.0,-873.7],[-1097.0,-883.9],[-1098.2,-893.7],[-1098.6,-901.0],[-1097.4,-945.4],[-1097.2,-955.9],[-1097.2,-970.5],[-1096.2,-995.9],[-1096.3,-1004.4],[-1096.4,-1019.9],[-1096.6,-1030.2]]],
  [4.3, 2, 1, [[-1096.6,-1030.2],[-1098.6,-1043.8]]],
  [14.2, 8, 1, [[-1006.2,-1427.7],[-1011.5,-1410.2],[-1020.7,-1377.7],[-1054.6,-1266.8],[-1058.2,-1253.5],[-1078.0,-1192.2],[-1104.7,-1101.3]]],
  [4.3, 2, 1, [[-1120.1,-1044.2],[-1146.6,-1045.5]]],
  [5.9, 3, 1, [[-1120.1,-1044.2],[-1113.6,-1050.5],[-1105.7,-1061.7],[-1100.3,-1070.3]]],
  [5.9, 3, 1, [[-1059.3,-1038.4],[-1054.1,-1040.2],[-1039.0,-1045.3],[-1004.5,-1059.5],[-962.3,-1078.9],[-940.8,-1086.5],[-903.6,-1095.7],[-856.0,-1106.1],[-839.8,-1110.0],[-809.1,-1117.3],[-784.9,-1123.0]]],
  [4.3, 2, 1, [[-1204.3,-985.2],[-1239.7,-967.3],[-1249.9,-963.3],[-1260.3,-960.9],[-1264.0,-960.3],[-1268.3,-959.6]]]
];
const U = [Math.cos(ANG), Math.sin(ANG)]; // 문 긴 축
const NE_END = [NEW_C[0] + U[0] * HALF_LEN, NEW_C[1] + U[1] * HALF_LEN];
const SW_END = [NEW_C[0] - U[0] * HALF_LEN, NEW_C[1] - U[1] * HALF_LEN];
// 복원 성곽 (OSM 1279010589), 문 끝에서 이어 붙임
const WALLS = [
  [NE_END, [-1130, -940], [-1130, -914], [-1129, -903]],
  [SW_END, [-1166, -983], [-1175, -984]]
];

function inPoly(x, z, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}
function distSeg(x, z, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
function distLine(x, z, line) {
  let d = Infinity;
  for (let i = 0; i < line.length - 1; i++) d = Math.min(d, distSeg(x, z, line[i], line[i + 1]));
  return d;
}
// 문 축대 사각형 밖으로 얼마나 떨어졌나 (안이면 0)
function gateRectDist(x, z) {
  const rx = x - NEW_C[0];
  const rz = z - NEW_C[1];
  const a = Math.abs(rx * U[0] + rz * U[1]) - HALF_LEN;
  const b = Math.abs(-rx * U[1] + rz * U[0]) - HALF_W;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0));
}

export function buildSungnyemunSite(model, cutTriangles) {
  const gate = model.getObjectByName('Sungnyemun_Ornate_Gate');
  const terrain = [];
  model.traverse((o) => {
    if (o.isMesh && /_Terrain$/.test(o.name || '')) terrain.push(o);
  });
  if (!gate || !terrain.length) return null;
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const rc = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const P = new THREE.Vector3();
  const groundAt = (x, z) => {
    P.set(x, 400, z).applyMatrix4(model.matrixWorld);
    rc.set(P, down);
    const h = rc.intersectObjects(terrain, false)[0];
    return h ? h.point.applyMatrix4(inv).y : null;
  };

  // GLB 문 가운데 (청크 좌표): 단청 누각 상자 가운데. GLB 안 'Scene' 노드에 0.994배·작은 이동이 있어 직접 잼
  const pav = gate.children.find((m) => m.material?.name === 'GateDancheongRed') || gate;
  const pb = new THREE.Box3().setFromObject(pav);
  const O = pb.getCenter(new THREE.Vector3()).applyMatrix4(inv);
  // 1) 일자로 뻗은 옛 성벽: 축대 밖 조각 지움 (문은 아직 제자리일 때 잘라야 함)
  cutTriangles(model, /Sungnyemun_Ornate_Gate/, (x) => Math.abs(x - O.x) > HALF_LEN);
  // 2) 문 돌려서 실제 자리로 (청크 좌표에서 돌린 뒤 부모 좌표로 바꿔 넣음)
  const gOld = groundAt(O.x, O.z + 14) ?? 10;
  const gNew = groundAt(NEW_C[0] - U[1] * 14, NEW_C[1] + U[0] * 14) ?? gOld;
  const M = new THREE.Matrix4()
    .makeTranslation(NEW_C[0], gNew - gOld, NEW_C[1])
    .multiply(new THREE.Matrix4().makeRotationY(-ANG))
    .multiply(new THREE.Matrix4().makeTranslation(-O.x, 0, -O.z));
  const pm = inv.clone().multiply(gate.parent.matrixWorld);
  const Gm = pm.clone().invert().multiply(M).multiply(pm).multiply(gate.matrix);
  Gm.decompose(gate.position, gate.quaternion, gate.scale);
  gate.updateMatrixWorld(true);
  // 3) 흰 원판·뜬 잔디 감춤
  for (const nm of ['Sungnyemun_Lawn', 'Sungnyemun_GraniteRing']) {
    const o = model.getObjectByName(nm);
    if (o) o.visible = false;
  }
  // 4) 광장 안 도로·건물·주차 조각 지움, 성벽·문 자리에 걸린 나무 지움
  cutTriangles(model, /_Bldgs|_Roofs|_Roads|_Parking|_Trails|RoadDetail/, (x, y, z) => inPoly(x, z, PARK));
  // 4-1) 문 둘레 잔 도로 정리: 큰길 가운뎃선에서 먼 도로 조각은 지움
  cutTriangles(model, /_Roads/, (x, y, z) => Math.hypot(x - NEW_C[0], z - NEW_C[1]) < ROAD_R && !KEEP_ROADS.some(([hw, , , l]) => distLine(x, z, l) < hw + 5));
  const roadMeshes = [];
  model.traverse((o) => {
    if (o.isMesh && /_Roads$/.test(o.name || '')) {
      roadMeshes.push(o);
      o.userData.noLaneZone = (x, z) => Math.hypot(x - NEW_C[0], z - NEW_C[1]) < ROAD_R;
    }
  });
  cutTriangles(model, /Sungnyemun_Trees/, (x, y, z) => gateRectDist(x, z) < 6 || WALLS.some((w) => distLine(x, z, w) < 6) || !inPoly(x, z, PARK));

  const root = new THREE.Group();
  root.name = 'SungnyemunSite';

  // 5) 땅에 붙인 광장 바닥 (2m 격자, 잔디/박석/길 색)
  const CS = 2;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of PARK) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  const nx = Math.ceil((x1 - x0) / CS) + 1;
  const nz = Math.ceil((z1 - z0) / CS) + 1;
  const hv = new Float32Array((nx + 1) * (nz + 1)).fill(NaN);
  const hAt = (i, j) => {
    const k = j * (nx + 1) + i;
    if (Number.isNaN(hv[k])) hv[k] = (groundAt(x0 + i * CS, z0 + j * CS) ?? gNew) + 0.12;
    return hv[k];
  };
  const pos = [];
  const col = [];
  const lawnA = new THREE.Color('#5f8f45');
  const lawnB = new THREE.Color('#6d9a4f');
  const pave = new THREE.Color('#b9ae9a');
  const paveD = new THREE.Color('#a69c89');
  const path = new THREE.Color('#c7bba5');
  const tc = new THREE.Color();
  // 색은 꼭짓점마다 정해 삼각형 안에서 섞음 (경계가 계단처럼 안 보이게)
  const cv = new Float32Array((nx + 1) * (nz + 1) * 3).fill(-1);
  const colAt = (i, j) => {
    const k = (j * (nx + 1) + i) * 3;
    if (cv[k] < 0) {
      const x = x0 + i * CS;
      const z = z0 + j * CS;
      const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
      const r = n - Math.floor(n);
      if (gateRectDist(x, z) < 7 || WALLS.some((w) => distLine(x, z, w) < 4.5)) tc.copy(r < 0.5 ? pave : paveD);
      else if (PATHS.some((p) => distLine(x, z, p) < 1.7)) tc.copy(path);
      else tc.copy(lawnA).lerp(lawnB, r);
      cv[k] = tc.r; cv[k + 1] = tc.g; cv[k + 2] = tc.b;
    }
    return [cv[k], cv[k + 1], cv[k + 2]];
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!inPoly(x0 + (i + 0.5) * CS, z0 + (j + 0.5) * CS, PARK)) continue;
      const a = [x0 + i * CS, hAt(i, j), z0 + j * CS];
      const b = [x0 + (i + 1) * CS, hAt(i + 1, j), z0 + j * CS];
      const cc = [x0 + (i + 1) * CS, hAt(i + 1, j + 1), z0 + (j + 1) * CS];
      const d = [x0 + i * CS, hAt(i, j + 1), z0 + (j + 1) * CS];
      // 위를 보게 (a, d, cc), (a, cc, b)
      pos.push(...a, ...d, ...cc, ...a, ...cc, ...b);
      col.push(...colAt(i, j), ...colAt(i, j + 1), ...colAt(i + 1, j + 1), ...colAt(i, j), ...colAt(i + 1, j + 1), ...colAt(i + 1, j));
    }
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  gGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  gGeo.computeVertexNormals();
  const gMat = new THREE.MeshStandardMaterial({ name: 'SungnyemunPlazaGround', vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const ground = new THREE.Mesh(gGeo, gMat);
  ground.name = 'SungnyemunPlazaGround';
  ground.receiveShadow = !LITE;
  root.add(ground);

  // 6) 복원 성곽: 문 재질을 그대로 써서 이어 붙임 (몸돌 + 바깥쪽 여장)
  const matOf = (nm) => gate.children.find((m) => m.material?.name === nm)?.material;
  const bodyMat = matOf('GateFortress') || new THREE.MeshStandardMaterial({ name: 'WallStone', color: '#b8b0a2', roughness: 0.9 });
  const capStone = matOf('GateStone') || bodyMat;
  const capTile = matOf('GateGiwa') || bodyMat;
  const body = [];
  const para = [];
  const caps = [];
  const H = 6.2;
  const W = 5.0;
  for (const line of WALLS) {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(-(bz - az), bx - ax);
      const n = Math.max(1, Math.ceil(len / 4));
      // 바깥쪽 = 광장 밖 방향 (선 왼쪽/오른쪽 중 광장 중심에서 먼 쪽)
      const px = -(bz - az) / len;
      const pz = (bx - ax) / len;
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const out = inPoly(mx + px * 12, mz + pz * 12, PARK) ? -1 : 1;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const g = groundAt(x, z) ?? gNew;
        const L = len / n + 0.05;
        body.push(new THREE.BoxGeometry(L, H + 1.5, W).rotateY(yaw).translate(x, g - 1.5 + (H + 1.5) / 2, z));
        // 여장 (총안 사이 틈)
        for (let q = 0; q < 2; q++) {
          const tq = t + ((q - 0.5) * 0.5) / n;
          const qx = ax + (bx - ax) * tq + px * out * (W / 2 - 0.45);
          const qz = az + (bz - az) * tq + pz * out * (W / 2 - 0.45);
          para.push(new THREE.BoxGeometry(L / 2 - 0.5, 1.3, 0.9).rotateY(yaw).translate(qx, g + H + 0.65, qz));
          caps.push(new THREE.BoxGeometry(L / 2 - 0.3, 0.3, 1.2).rotateY(yaw).translate(qx, g + H + 1.45, qz));
        }
      }
    }
  }
  const add = (list, mat, name) => {
    if (!list.length) return;
    const geo = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = !LITE;
    m.receiveShadow = !LITE;
    root.add(m);
  };
  add(body, bodyMat, 'SungnyemunWall_Body');
  add(para, capStone, 'SungnyemunWall_Parapet');
  add(caps, capTile, 'SungnyemunWall_Cap');

  // 7) 큰길 차선: 반경 안은 OSM 가운뎃선 기준으로 직접 그음 (겹친 도로 띠마다 따로 그어지던 어지러운 차선 대신)
  const lanes = buildLanes(model, roadMeshes);
  if (lanes) root.add(lanes);

  return { root, setNight() {} };
}

// 도로 높이 격자 (1.5m): 차선을 차도 위에 붙이려고
function roadHeightGrid(model, meshes) {
  const CS = 1.5;
  const x0 = NEW_C[0] - ROAD_R - 10;
  const z0 = NEW_C[1] - ROAD_R - 10;
  const n = Math.ceil((ROAD_R * 2 + 20) / CS);
  const H = new Float32Array(n * n).fill(NaN);
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const o of meshes) {
    const rel = inv.clone().multiply(o.matrixWorld);
    const pos = o.geometry.getAttribute('position');
    const idx = o.geometry.getIndex();
    const cnt = idx ? idx.count : pos.count;
    for (let t = 0; t < cnt; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(rel);
      const ax = (v[0].x - x0) / CS, az = (v[0].z - z0) / CS;
      const bx = (v[1].x - x0) / CS, bz = (v[1].z - z0) / CS;
      const cx = (v[2].x - x0) / CS, cz = (v[2].z - z0) / CS;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(n - 1, Math.ceil(Math.max(az, bz, cz)));
      if (i0 > i1 || j0 > j1) continue;
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-6) continue;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const w0 = ((bx - i) * (cz - j) - (cx - i) * (bz - j)) / area;
          const w1 = ((cx - i) * (az - j) - (ax - i) * (cz - j)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
          const y = w0 * v[0].y + w1 * v[1].y + w2 * v[2].y;
          const k = j * n + i;
          if (Number.isNaN(H[k]) || y > H[k]) H[k] = y;
        }
      }
    }
  }
  return (x, z) => {
    const i = Math.round((x - x0) / CS);
    const j = Math.round((z - z0) / CS);
    if (i < 0 || j < 0 || i >= n || j >= n) return NaN;
    return H[j * n + i];
  };
}

// 큰길 차선 (OSM 가운뎃선 기준): 양방향은 노란 중앙선 두 줄 + 흰 점선, 일방은 흰 점선만
function buildLanes(model, roadMeshes) {
  if (!roadMeshes.length) return null;
  const hAt = roadHeightGrid(model, roadMeshes);
  const white = [];
  const yellow = [];
  const quad = (arr, p, q, nx, nz, w, y0, y1) => {
    const hw = w / 2;
    arr.push(p[0] + nx * hw, y0, p[1] + nz * hw, q[0] + nx * hw, y1, q[1] + nz * hw, q[0] - nx * hw, y1, q[1] - nz * hw);
    arr.push(p[0] + nx * hw, y0, p[1] + nz * hw, q[0] - nx * hw, y1, q[1] - nz * hw, p[0] - nx * hw, y0, p[1] - nz * hw);
  };
  // 교차로 안(방향이 다른 큰길 위)은 차선을 안 그음
  const inJunction = (x, z, self, ux, uz) => {
    for (const r of KEEP_ROADS) {
      if (r === self) continue;
      const l = r[3];
      for (let i = 0; i < l.length - 1; i++) {
        if (distSeg(x, z, l[i], l[i + 1]) > r[0] - 0.3) continue;
        const sx = l[i + 1][0] - l[i][0];
        const sz = l[i + 1][1] - l[i][1];
        const sl = Math.hypot(sx, sz) || 1;
        if (Math.abs((sx * ux + sz * uz) / sl) < 0.87) return true;
      }
    }
    return false;
  };
  for (const r of KEEP_ROADS) {
    const [hw, nLanes, oneway, l] = r;
    const W = (hw - 1) * 2;
    const laneW = W / Math.max(1, nLanes);
    const offs = [];
    if (oneway) {
      for (let k = 1; k < nLanes; k++) offs.push([-W / 2 + laneW * k, 'dash']);
    } else {
      offs.push([0, 'yellow']);
      const half = Math.floor(nLanes / 2);
      for (let k = 1; k < half; k++) {
        offs.push([laneW * k, 'dash']);
        offs.push([-laneW * k, 'dash']);
      }
    }
    if (!offs.length) continue;
    let s = 0;
    for (let i = 0; i < l.length - 1; i++) {
      const [ax, az] = l[i];
      const [bx, bz] = l[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.5) continue;
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      const nx = -uz;
      const nz = ux;
      for (let t = 0; t < len; t += 1) {
        const t1 = Math.min(len, t + 1);
        const gs = s + t;
        const cx = ax + ux * (t + 0.5);
        const cz = az + uz * (t + 0.5);
        if (Math.hypot(cx - NEW_C[0], cz - NEW_C[1]) > ROAD_R) continue;
        if (inJunction(cx, cz, r, ux, uz)) continue;
        for (const [off, kind] of offs) {
          if (kind === 'dash' && gs % 8 >= 3) continue;
          const p = [ax + ux * t + nx * off, az + uz * t + nz * off];
          const q = [ax + ux * t1 + nx * off, az + uz * t1 + nz * off];
          const y0 = hAt(p[0], p[1]);
          const y1 = hAt(q[0], q[1]);
          if (Number.isNaN(y0) || Number.isNaN(y1)) continue;
          if (kind === 'yellow') {
            quad(yellow, [p[0] + nx * 0.24, p[1] + nz * 0.24], [q[0] + nx * 0.24, q[1] + nz * 0.24], nx, nz, 0.16, y0 + 0.04, y1 + 0.04);
            quad(yellow, [p[0] - nx * 0.24, p[1] - nz * 0.24], [q[0] - nx * 0.24, q[1] - nz * 0.24], nx, nz, 0.16, y0 + 0.04, y1 + 0.04);
          } else {
            quad(white, p, q, nx, nz, 0.15, y0 + 0.04, y1 + 0.04);
          }
        }
      }
      s += len;
    }
  }
  const g = new THREE.Group();
  g.name = 'SungnyemunLanes';
  const mk = (arr, color, name) => {
    if (!arr.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name, color, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.name = name;
    m.receiveShadow = !LITE;
    g.add(m);
  };
  mk(white, '#e8e8e4', 'SungnyemunLaneWhite');
  mk(yellow, '#e6b422', 'SungnyemunLaneYellow');
  return g;
}
