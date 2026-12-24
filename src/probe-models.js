// 우주 순회 탐사선 모델 (실제 우주선 사진의 구조를 따라 만든 저폴리 모형)
// - 보이저 1호: 3.7m 흰 접시 안테나 + 10각형 본체(금색 레코드) + RTG 3개 막대 + 13m 자기장 막대
//               + 카메라 관측 플랫폼 막대 + 10m 플라스마파 안테나 두 가닥
// - 화성 탐사선: 화성정찰위성(MRO) 모양. 금박 본체 + 3m 접시 안테나 + 큰 태양전지 날개 두 장 + 망원 카메라
// - 달 탐사선: 다누리호(KPLO, 2022년 발사한 우리나라 첫 달 궤도선). 금박 상자 본체 + 한쪽으로만 펼친 태양전지 날개
//               + 지구를 보는 접시 안테나 + 달을 보는 카메라들(섀도캠·고해상도 카메라·광시야 편광 카메라) + 자기장 측정 막대
// 방향: 그룹의 +Z가 나아가는 쪽(events.js에서 lookAt). 화성·달 궤도에선 +Z가 그 천체를 봄.
import * as THREE from 'three';

let foilTex = null;
let cellTex = null;

// 구겨진 금박(다층 단열재) 무늬
function getFoilTexture() {
  if (foilTex) return foilTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c8962e';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 6 + Math.random() * 26;
    const h = 3 + Math.random() * 12;
    const l = 40 + Math.random() * 40;
    g.fillStyle = `hsla(${38 + Math.random() * 10}, ${60 + Math.random() * 25}%, ${l}%, ${0.18 + Math.random() * 0.3})`;
    g.save();
    g.translate(x, y);
    g.rotate(Math.random() * Math.PI);
    g.fillRect(-w / 2, -h / 2, w, h);
    g.restore();
  }
  // 주름 하이라이트
  g.strokeStyle = 'rgba(255, 236, 170, 0.35)';
  for (let i = 0; i < 70; i++) {
    g.lineWidth = 0.6 + Math.random() * 1.2;
    g.beginPath();
    let x = Math.random() * 256;
    let y = Math.random() * 256;
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (Math.random() - 0.5) * 40;
      y += (Math.random() - 0.5) * 40;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  foilTex = new THREE.CanvasTexture(c);
  foilTex.colorSpace = THREE.SRGBColorSpace;
  foilTex.wrapS = foilTex.wrapT = THREE.RepeatWrapping;
  return foilTex;
}

// 태양전지 셀 격자 (짙은 남색 셀 + 은색 이음선)
function getCellTexture() {
  if (cellTex) return cellTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#9aa3ad';
  g.fillRect(0, 0, 256, 128);
  const cols = 16;
  const rows = 8;
  const cw = 256 / cols;
  const ch = 128 / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const l = 16 + Math.random() * 6;
      g.fillStyle = `hsl(${222 + Math.random() * 8}, 55%, ${l}%)`;
      g.fillRect(i * cw + 1, j * ch + 1, cw - 2, ch - 2);
      g.fillStyle = 'rgba(140, 170, 230, 0.12)';
      g.fillRect(i * cw + 1, j * ch + 1, cw - 2, (ch - 2) * 0.35);
    }
  }
  cellTex = new THREE.CanvasTexture(c);
  cellTex.colorSpace = THREE.SRGBColorSpace;
  cellTex.anisotropy = 4;
  return cellTex;
}

// 반사 환경맵이 없는 장면이라 금속감은 낮추고 조금만 스스로 빛나게 해서 밤 쪽에서도 형태가 보이게
function mats() {
  return {
    white: new THREE.MeshStandardMaterial({ color: 0xf3f1ea, roughness: 0.55, metalness: 0.05, emissive: 0x1a1c22, side: THREE.DoubleSide }),
    dishBack: new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.7, metalness: 0.05, emissive: 0x111216 }),
    foil: new THREE.MeshStandardMaterial({ map: getFoilTexture(), color: 0xffffff, roughness: 0.42, metalness: 0.35, emissive: 0x2a1a04, emissiveIntensity: 0.6 }),
    darkFoil: new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.6, metalness: 0.3, emissive: 0x08090c }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9da3ab, roughness: 0.4, metalness: 0.55, emissive: 0x0c0d10 }),
    strut: new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.5, metalness: 0.4, emissive: 0x0c0d10 }),
    black: new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.5, metalness: 0.2 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe8b84a, roughness: 0.28, metalness: 0.7, emissive: 0x4a3208, emissiveIntensity: 0.6 }),
    cells: new THREE.MeshStandardMaterial({ map: getCellTexture(), roughness: 0.32, metalness: 0.45, emissive: 0x050a1a }),
    panelBack: new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.6, metalness: 0.3 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x0a0d18, roughness: 0.1, metalness: 0.6, emissive: 0x0b1530, emissiveIntensity: 0.8 })
  };
}

// 두 점 사이 원기둥(막대·지지대)
function rod(a, b, r, mat, seg = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

// 포물면 접시 (오목한 쪽이 +Y)
function parabolicDish(radius, depth, mat, seg = 40) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const r = (i / 12) * radius;
    pts.push(new THREE.Vector2(r, depth * (r / radius) ** 2));
  }
  return new THREE.Mesh(new THREE.LatheGeometry(pts, seg), mat);
}

// 삼각 격자 막대 (자기장 측정 막대처럼 가늘고 긴 트러스)
function lattice(len, w, mat) {
  const g = new THREE.Group();
  const corners = [0, 1, 2].map((k) => {
    const a = (k / 3) * Math.PI * 2;
    return new THREE.Vector2(Math.cos(a) * w, Math.sin(a) * w);
  });
  for (const c of corners) g.add(rod(new THREE.Vector3(0, c.x, c.y), new THREE.Vector3(len, c.x * 0.5, c.y * 0.5), 0.004, mat, 4));
  const bays = 14;
  for (let i = 0; i < bays; i++) {
    const t0 = i / bays;
    const t1 = (i + 1) / bays;
    const s0 = 1 - 0.5 * t0;
    const s1 = 1 - 0.5 * t1;
    const ca = corners[i % 3];
    const cb = corners[(i + 1) % 3];
    g.add(rod(new THREE.Vector3(len * t0, ca.x * s0, ca.y * s0), new THREE.Vector3(len * t1, cb.x * s1, cb.y * s1), 0.0025, mat, 3));
  }
  return g;
}

export function buildVoyagerModel() {
  const M = mats();
  const group = new THREE.Group();
  // 몸체 좌표: 접시가 -Z(지구 쪽)를 보고, 본체는 접시 바로 뒤(+Z)
  const craft = new THREE.Group();
  group.add(craft);

  // 고이득 접시 안테나 3.7m (지름 1.1)
  const dish = parabolicDish(0.55, 0.13, M.white);
  dish.rotation.x = -Math.PI / 2; // 오목한 면이 -Z
  dish.position.z = -0.02;
  craft.add(dish);
  // 접시 뒷면 테두리
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.012, 6, 48), M.dishBack);
  rim.position.z = -0.15;
  craft.add(rim);
  // 부반사기와 지지대 세 개
  const sub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.03, 16), M.white);
  sub.rotation.x = Math.PI / 2;
  sub.position.z = -0.46;
  craft.add(sub);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.5;
    craft.add(rod(new THREE.Vector3(Math.cos(a) * 0.34, Math.sin(a) * 0.34, -0.09), new THREE.Vector3(Math.cos(a) * 0.05, Math.sin(a) * 0.05, -0.45), 0.006, M.strut, 4));
  }

  // 10각형 본체 (전자장비 칸) — 접시 뒤
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.13, 10), M.darkFoil);
  bus.rotation.x = Math.PI / 2;
  bus.position.z = 0.09;
  craft.add(bus);
  // 칸마다 은색 덮개
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + Math.PI / 10;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.1), k % 3 === 0 ? M.foil : M.metal);
    p.position.set(Math.cos(a) * 0.258, Math.sin(a) * 0.258, 0.09);
    p.lookAt(p.position.clone().multiplyScalar(2).setZ(0.09));
    craft.add(p);
  }
  // 골든 레코드 (본체 옆면)
  const rec = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 28), M.gold);
  rec.rotation.z = Math.PI / 2;
  rec.position.set(0.285, 0.03, 0.09);
  craft.add(rec);
  // 추진제 탱크 (본체 가운데 뒤쪽 구)
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), M.foil);
  tank.position.z = 0.2;
  tank.scale.z = 0.7;
  craft.add(tank);

  // RTG(원자력 전지) 막대: 아래쪽 비스듬히, 지느러미 달린 원통 3개
  const rtgBase = new THREE.Vector3(-0.05, -0.24, 0.12);
  const rtgDir = new THREE.Vector3(-0.35, -1, 0.15).normalize();
  const rtgEnd = rtgBase.clone().addScaledVector(rtgDir, 0.78);
  craft.add(rod(rtgBase, rtgEnd, 0.009, M.strut));
  craft.add(rod(rtgBase.clone().setZ(0.02), rtgBase.clone().addScaledVector(rtgDir, 0.35), 0.006, M.strut, 4));
  for (let k = 0; k < 3; k++) {
    const c = rtgBase.clone().addScaledVector(rtgDir, 0.36 + k * 0.15);
    const unit = new THREE.Group();
    unit.add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.13, 12), M.black));
    for (let f = 0; f < 6; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.12, 0.05), M.black);
      const a = (f / 6) * Math.PI * 2;
      fin.position.set(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05);
      fin.rotation.y = -a;
      unit.add(fin);
    }
    unit.position.copy(c);
    unit.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rtgDir);
    craft.add(unit);
  }

  // 관측 막대 + 회전 관측대(카메라 두 대) — RTG 반대쪽 위
  const sciBase = new THREE.Vector3(0.05, 0.24, 0.12);
  const sciDir = new THREE.Vector3(0.3, 1, 0.1).normalize();
  const sciEnd = sciBase.clone().addScaledVector(sciDir, 0.62);
  craft.add(rod(sciBase, sciEnd, 0.011, M.strut));
  const platform = new THREE.Group();
  platform.position.copy(sciEnd);
  const plat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.1), M.darkFoil);
  platform.add(plat);
  const camWide = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 12), M.metal);
  camWide.rotation.x = Math.PI / 2;
  camWide.position.set(0.04, 0.06, -0.04);
  platform.add(camWide);
  const camNarrow = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 12), M.metal);
  camNarrow.rotation.x = Math.PI / 2;
  camNarrow.position.set(-0.035, 0.07, -0.07);
  platform.add(camNarrow);
  for (const cm of [camWide, camNarrow]) {
    const lens = new THREE.Mesh(new THREE.CircleGeometry(cm.geometry.parameters.radiusTop * 0.8, 12), M.lens);
    lens.position.copy(cm.position);
    lens.position.z -= cm.geometry.parameters.height / 2 + 0.001;
    lens.rotation.y = Math.PI;
    platform.add(lens);
  }
  const box2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), M.foil);
  box2.position.set(0.0, -0.06, 0.03);
  platform.add(box2);
  craft.add(platform);

  // 자기장 측정 막대 13m: 옆으로 길게 뻗은 가는 격자 (끝에 센서)
  const mag = lattice(2.3, 0.02, M.strut);
  mag.position.set(-0.27, 0.05, 0.12);
  mag.rotation.y = Math.PI; // -X 방향으로
  mag.rotation.z = -0.12;
  craft.add(mag);
  const magTip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), M.white);
  magTip.position.set(-0.27 - 2.3 * Math.cos(0.12), 0.05 - 2.3 * Math.sin(0.12), 0.12);
  craft.add(magTip);

  // 플라스마파 안테나 두 가닥 10m: 본체 뒤에서 V자로 뻗는 아주 가는 선
  const whipMat = new THREE.LineBasicMaterial({ color: 0xd8dde4, transparent: true, opacity: 0.75 });
  const root = new THREE.Vector3(0.1, -0.2, 0.18);
  for (const s of [1, -1]) {
    const tip = root.clone().add(new THREE.Vector3(0.55 * s + 0.6, -1.45, 0.25));
    craft.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([root, tip]), whipMat));
  }
  // 저이득 안테나 (부반사기 앞 작은 원통)
  const lga = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.06, 10), M.white);
  lga.rotation.x = Math.PI / 2;
  lga.position.z = -0.5;
  craft.add(lga);

  // 진행 방향으로 날아갈 때 접시가 뒤(지구 쪽)를 보도록 그대로 두고, 화면에서 옆모습이 보이게 살짝 기울임
  craft.rotation.z = 0.35;
  group.traverse((o) => { o.raycast = () => {}; });
  return group;
}

// 태극기 판 (다누리호 옆면에 붙은 국기)
let flagTex = null;
function getKoreanFlagTexture() {
  if (flagTex) return flagTex;
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 192, 128);
  const cx = 96;
  const cy = 64;
  const r = 32;
  g.save();
  g.translate(cx, cy);
  g.rotate(Math.atan2(2, 3)); // 태극 무늬는 대각선으로 기울어 있음
  g.fillStyle = '#cd2e3a';
  g.beginPath();
  g.arc(0, 0, r, Math.PI, 0);
  g.fill();
  g.fillStyle = '#0047a0';
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI);
  g.fill();
  g.fillStyle = '#cd2e3a';
  g.beginPath();
  g.arc(-r / 2, 0, r / 2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#0047a0';
  g.beginPath();
  g.arc(r / 2, 0, r / 2, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // 네 귀퉁이 괘 (건·곤·감·리): 막대 세 줄, 끊긴 막대는 가운데를 비움
  const gwae = [[0, 0, 0], [1, 1, 1], [1, 0, 1], [0, 1, 0]];
  const spots = [[-1, -1], [1, 1], [1, -1], [-1, 1]];
  g.fillStyle = '#000000';
  spots.forEach(([sx, sy], i) => {
    g.save();
    g.translate(cx + sx * 58, cy + sy * 39);
    g.rotate(Math.atan2(sy * 2, sx * 3) + Math.PI / 2);
    for (let k = 0; k < 3; k++) {
      const y = (k - 1) * 6;
      if (gwae[i][k]) {
        g.fillRect(-12, y - 2, 10.5, 4);
        g.fillRect(1.5, y - 2, 10.5, 4);
      } else g.fillRect(-12, y - 2, 24, 4);
    }
    g.restore();
  });
  flagTex = new THREE.CanvasTexture(c);
  flagTex.colorSpace = THREE.SRGBColorSpace;
  return flagTex;
}

export function buildDanuriModel() {
  const M = mats();
  const group = new THREE.Group();
  const craft = new THREE.Group();
  group.add(craft);

  // 본체: 금박으로 싼 상자 (실제 약 1.8 × 2.1 × 2.3 m). +Z 면이 달을 봄
  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.4), M.foil);
  craft.add(bus);
  // 옆면 일부는 은색 방열판 (열을 내보내는 흰 판)
  const radiator = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.26), new THREE.MeshStandardMaterial({ color: 0xe6e8ec, roughness: 0.35, metalness: 0.3, emissive: 0x15161a, side: THREE.DoubleSide }));
  radiator.position.set(0, -0.181, 0);
  radiator.rotation.x = Math.PI / 2;
  craft.add(radiator);
  // 태극기 (왼쪽 옆면)
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.093), new THREE.MeshStandardMaterial({ map: getKoreanFlagTexture(), roughness: 0.6, emissive: 0x333333, emissiveMap: getKoreanFlagTexture() }));
  flag.position.set(-0.1705, 0.06, 0.04);
  flag.rotation.y = -Math.PI / 2;
  craft.add(flag);
  // 아래·위 테두리 프레임
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.341, 0.361, 0.401)), new THREE.LineBasicMaterial({ color: 0x6b5220 }));
  craft.add(frame);

  // 달 쪽(+Z) 탑재체 판: 섀도캠(NASA, 늘 그늘진 극지 분화구를 찍는 큰 흰 상자 망원경)
  const shadow = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.2), M.white);
  shadow.position.set(0.07, 0.07, 0.29);
  craft.add(shadow);
  const shadowHood = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.012), M.black);
  shadowHood.position.set(0.07, 0.07, 0.396);
  craft.add(shadowHood);
  // 고해상도 카메라(LUTI): 검은 원통 망원경 둘
  for (const x of [-0.06, -0.12]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.12, 16), M.darkFoil);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(x, -0.08, 0.26);
    craft.add(tube);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.023, 16), M.lens);
    lens.position.set(x, -0.08, 0.321);
    craft.add(lens);
  }
  // 광시야 편광 카메라(PolCam): 작은 상자 + 렌즈 둘
  const pol = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.05), M.metal);
  pol.position.set(0.08, -0.1, 0.225);
  craft.add(pol);
  for (const x of [0.06, 0.1]) {
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.012, 12), M.lens);
    l.position.set(x, -0.1, 0.251);
    craft.add(l);
  }
  // 감마선 분광기(KGRS): 금박 위 은색 원통
  const grs = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 14), M.metal);
  grs.rotation.x = Math.PI / 2;
  grs.position.set(-0.09, 0.1, 0.235);
  craft.add(grs);

  // 태양전지 날개: 한쪽(+X)으로만 길게 (판 세 장이 이어짐)
  const wing = new THREE.Group();
  wing.add(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.12, 0, 0), 0.012, M.strut));
  const panelGeo = new THREE.BoxGeometry(0.3, 0.012, 0.34);
  const matsArr = [M.panelBack, M.panelBack, M.cells, M.panelBack, M.panelBack, M.panelBack];
  for (let k = 0; k < 3; k++) {
    const p = new THREE.Mesh(panelGeo, matsArr);
    p.position.x = 0.12 + 0.15 + k * 0.305;
    wing.add(p);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(panelGeo), new THREE.LineBasicMaterial({ color: 0xc9ced6 }));
    e.position.copy(p.position);
    wing.add(e);
  }
  wing.position.set(0.17, 0.02, -0.05);
  wing.rotation.x = -0.5; // 해를 향해 비스듬히
  craft.add(wing);

  // 접시 안테나: 반대쪽(-X) 위에 지지대로 올려 지구를 봄
  const dishGroup = new THREE.Group();
  const dish = parabolicDish(0.15, 0.04, M.white);
  dishGroup.add(dish);
  const dishBack = parabolicDish(0.15, 0.04, M.dishBack);
  dishBack.position.y = -0.003;
  dishGroup.add(dishBack);
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.07, 8), M.white);
  feed.position.y = 0.035;
  dishGroup.add(feed);
  dishGroup.position.set(-0.27, 0.22, -0.12);
  dishGroup.rotation.set(-0.9, 0, 0.5);
  craft.add(dishGroup);
  craft.add(rod(new THREE.Vector3(-0.15, 0.17, -0.1), new THREE.Vector3(-0.26, 0.21, -0.12), 0.012, M.strut));

  // 자기장 측정기(KMAG): 본체 자기장에 방해받지 않게 1.2 m 막대 끝에 붙임
  const boomA = new THREE.Vector3(-0.17, -0.15, 0.1);
  const boomB = new THREE.Vector3(-0.62, -0.32, 0.18);
  craft.add(rod(boomA, boomB, 0.006, M.strut, 5));
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.035), M.white);
  mag.position.copy(boomB);
  craft.add(mag);

  // 뒤쪽(-Z) 주 엔진 노즐 넷 + 불꽃
  const nozzles = [];
  for (const [x, y] of [[0.07, 0.07], [-0.07, 0.07], [0.07, -0.07], [-0.07, -0.07]]) {
    const n = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.032, 0.06, 10, 1, true), M.metal);
    n.rotation.x = -Math.PI / 2;
    n.position.set(x, y, -0.23);
    craft.add(n);
    nozzles.push(n.position);
  }
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const flame = new THREE.Group();
  for (const p of nozzles) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.12, 10, 1, true), flameMat);
    f.rotation.x = -Math.PI / 2;
    f.position.set(p.x, p.y, -0.32);
    flame.add(f);
  }
  craft.add(flame);

  craft.scale.setScalar(1.25);
  group.traverse((o) => { o.raycast = () => {}; });
  return { group, flame };
}

// DART(NASA 쌍소행성 궤도 수정 실험, 2022년 충돌): 상자 본체 + 양옆으로 길게 펼친 두루마리 태양전지(ROSA)
// + 위에 납작한 원판 안테나 + 앞(+Z)에 망원 카메라 DRACO. 방향: +Z 가 나아가는 쪽
export function buildDartModel() {
  const M = mats();
  const group = new THREE.Group();
  const craft = new THREE.Group();
  group.add(craft);
  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.22), M.foil);
  craft.add(bus);
  craft.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.201, 0.201, 0.221)), new THREE.LineBasicMaterial({ color: 0x6b5220 })));
  // DRACO 카메라: 앞으로 튀어나온 검은 원통
  const draco = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 16), M.darkFoil);
  draco.rotation.x = Math.PI / 2;
  draco.position.set(0.03, 0.03, 0.16);
  craft.add(draco);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), M.lens);
  lens.position.set(0.03, 0.03, 0.221);
  craft.add(lens);
  // 납작한 원판 안테나(RLSA)
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 28), M.white);
  ant.position.set(0, 0.125, -0.02);
  craft.add(ant);
  // 두루마리 태양전지 두 장: 길고 가는 판, 끝에 말린 원통
  for (const s of [1, -1]) {
    const w = new THREE.Group();
    w.add(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.08 * s, 0, 0), 0.008, M.strut));
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.006, 0.17), [M.panelBack, M.panelBack, M.cells, M.panelBack, M.panelBack, M.panelBack]);
    panel.position.x = (0.08 + 0.31) * s;
    w.add(panel);
    for (const x of [0.08, 0.7]) {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 10), M.strut);
      roll.rotation.x = Math.PI / 2;
      roll.position.x = x * s;
      w.add(roll);
    }
    w.position.x = 0.1 * s;
    w.rotation.x = -0.75; // 햇빛 쪽으로 비스듬히
    craft.add(w);
  }
  // 이온 엔진(NEXT-C) 노즐 + 푸른 빛
  const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 18, 1, true), M.metal);
  noz.rotation.x = Math.PI / 2;
  noz.position.z = -0.125;
  craft.add(noz);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x7fb6ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = -0.28;
  craft.add(flame);
  group.traverse((o) => { o.raycast = () => {}; });
  return { group, flame };
}

export function buildMarsOrbiterModel() {
  const M = mats();
  const group = new THREE.Group();
  const craft = new THREE.Group();
  group.add(craft);

  // 본체: 금박으로 싼 육각 기둥 (축이 Z — +Z가 화성/진행 방향)
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.42, 6), M.foil);
  bus.rotation.x = Math.PI / 2;
  craft.add(bus);
  // 윗면·아랫면 덮개 (검은 단열판)
  for (const z of [0.215, -0.215]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.012, 6), M.darkFoil);
    cap.rotation.x = Math.PI / 2;
    cap.position.z = z;
    craft.add(cap);
  }

  // 망원 카메라(HiRISE 같은) 원통 — 화성 쪽(+Z) 면에 붙어 아래를 봄
  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.28, 18), M.white);
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0.05, 0.08, 0.34);
  craft.add(scope);
  const scopeLens = new THREE.Mesh(new THREE.CircleGeometry(0.062, 18), M.lens);
  scopeLens.position.set(0.05, 0.08, 0.481);
  craft.add(scopeLens);
  // 작은 분광계 상자 두 개
  const spec = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.1), M.metal);
  spec.position.set(-0.09, -0.06, 0.27);
  craft.add(spec);
  const spec2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.07), M.darkFoil);
  spec2.position.set(-0.1, 0.09, 0.25);
  craft.add(spec2);

  // 엔진 노즐 여러 개 (뒤쪽 -Z)
  const nozzles = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const n = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.034, 0.07, 10, 1, true), M.metal);
    n.rotation.x = -Math.PI / 2;
    n.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, -0.255);
    craft.add(n);
    nozzles.push(n.position);
  }

  // 고이득 접시 안테나 3m: 본체 위(+Y)에 지지대로 올림, 지구 쪽을 보도록 뒤로 기울임
  const dishGroup = new THREE.Group();
  const dish = parabolicDish(0.36, 0.08, M.white);
  dishGroup.add(dish);
  const dishBack = parabolicDish(0.36, 0.08, M.dishBack);
  dishBack.scale.setScalar(0.999);
  dishBack.position.y = -0.004;
  dishBack.material = M.dishBack;
  dishGroup.add(dishBack);
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.12, 10), M.white);
  feed.position.y = 0.06;
  dishGroup.add(feed);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    dishGroup.add(rod(new THREE.Vector3(Math.cos(a) * 0.22, 0.04, Math.sin(a) * 0.22), new THREE.Vector3(Math.cos(a) * 0.025, 0.12, Math.sin(a) * 0.025), 0.004, M.strut, 4));
  }
  dishGroup.position.set(0, 0.36, -0.08);
  dishGroup.rotation.x = -0.75; // 오목한 면이 위-뒤쪽(지구 쪽)
  craft.add(dishGroup);
  craft.add(rod(new THREE.Vector3(0, 0.18, -0.05), new THREE.Vector3(0, 0.33, -0.07), 0.018, M.strut));
  craft.add(rod(new THREE.Vector3(0.08, 0.17, 0.05), new THREE.Vector3(0.02, 0.33, -0.06), 0.008, M.strut, 4));
  craft.add(rod(new THREE.Vector3(-0.08, 0.17, 0.05), new THREE.Vector3(-0.02, 0.33, -0.06), 0.008, M.strut, 4));

  // 태양전지 날개 두 장: 본체 양옆(±X), 각 날개는 안쪽·바깥쪽 판 두 장 (바깥쪽 판이 살짝 꺾임)
  const wing = (side) => {
    const w = new THREE.Group();
    // 날개 축 지지대
    w.add(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.14 * side, 0, 0), 0.012, M.strut));
    const panelGeo = new THREE.BoxGeometry(0.42, 0.012, 0.36);
    const matsArr = [M.panelBack, M.panelBack, M.cells, M.panelBack, M.panelBack, M.panelBack];
    const inner = new THREE.Mesh(panelGeo, matsArr);
    inner.position.x = (0.14 + 0.21) * side;
    w.add(inner);
    const hinge = new THREE.Group();
    hinge.position.x = (0.14 + 0.42 + 0.01) * side;
    hinge.rotation.z = 0.22 * side; // 바깥 판이 위로 살짝 꺾임
    const outer = new THREE.Mesh(panelGeo, matsArr);
    outer.position.x = 0.21 * side;
    hinge.add(outer);
    w.add(hinge);
    // 판 테두리 프레임
    for (const p of [inner, outer]) {
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(panelGeo), new THREE.LineBasicMaterial({ color: 0xc9ced6 }));
      edges.position.copy(p.position);
      (p === inner ? w : hinge).add(edges);
    }
    w.position.set(0.17 * side, 0, -0.06);
    w.rotation.x = -0.35; // 해를 향해 비스듬히
    return w;
  };
  craft.add(wing(1));
  craft.add(wing(-1));

  // 지하 레이더(SHARAD) 안테나: 아래쪽으로 길게 뻗은 두 가닥 막대
  const radarRoot = new THREE.Vector3(0, -0.2, 0.08);
  craft.add(rod(radarRoot, radarRoot.clone().add(new THREE.Vector3(0.75, -0.18, 0.02)), 0.005, M.strut, 4));
  craft.add(rod(radarRoot, radarRoot.clone().add(new THREE.Vector3(-0.75, -0.18, 0.02)), 0.005, M.strut, 4));
  // 저이득 안테나
  const lga = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.08, 8), M.white);
  lga.position.set(0.12, 0.2, 0.12);
  craft.add(lga);

  // 엔진 불꽃 (비행 중에만, events.js가 켜고 끔) — 노즐 여러 개에서 나오는 푸른 빛
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x7cc8ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  const flame = new THREE.Group();
  for (const p of nozzles) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.22, 10, 1, true), flameMat);
    f.rotation.x = -Math.PI / 2;
    f.position.set(p.x, p.y, -0.4);
    flame.add(f);
  }
  craft.add(flame);

  group.traverse((o) => { o.raycast = () => {}; });
  return { group, flame };
}
