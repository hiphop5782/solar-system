// 🗺️ 바다 순회: 장면이 바뀔 때 이번 바다가 어느 나라 어디쯤인지 작은 지도로 보여 줌 (클로드)
// - 큰 칸: 둘레 약 40° 를 확대한 지도 + 깜빡이는 핀
// - 작은 칸: 세계 지도에서 그 자리(네모)
// 지도 그림은 지구 텍스처(우주 화면에서 쓰는 것과 같은 파일)를 잘라 씀. 아직 못 받았으면 바다색 바탕만.
const MAP_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/earth_atmos_2048.jpg';

// 나라 · 자리 (짧게)
const PLACE = {
  reef: ['호주', '퀸즐랜드 북동쪽 바다'],
  jeju: ['대한민국', '제주도 서귀포 앞바다'],
  kerama: ['일본', '오키나와 나하 서쪽 게라마 제도'],
  kelp: ['미국', '캘리포니아 몬터레이만'],
  maldives: ['몰디브', '인도양 한가운데 산호섬'],
  redsea: ['이집트', '시나이반도 남쪽 끝 홍해'],
  hawaii: ['미국', '하와이 빅아일랜드 서쪽 바다'],
  galapagos: ['에콰도르', '남아메리카 서쪽 태평양'],
  dokdo: ['대한민국', '동해 한가운데 독도'],
  antarctica: ['남극', '남극반도 앞바다'],
  hangang: ['대한민국', '서울 한가운데 한강'],
  nile: ['우간다', '빅토리아호에서 흘러나온 나일강'],
  amazon: ['브라질', '아마존 열대우림 한가운데']
};

let img = null;
let ready = false;
function loadMap() {
  if (img) return;
  img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    ready = true;
    for (const fn of waiting.splice(0)) fn();
  };
  img.src = MAP_URL;
}
const waiting = [];

const x01 = (lon) => (lon + 180) / 360;
const y01 = (lat) => (90 - lat) / 180;

function drawRegion(cv, site) {
  const ctx = cv.getContext('2d');
  const W = cv.width;
  const H = cv.height;
  const spanLon = 44; // 가로로 보이는 경도 폭
  const spanLat = (spanLon * H) / W;
  // 극지방은 지도 끝을 넘지 않게
  const cLat = Math.max(-90 + spanLat / 2, Math.min(90 - spanLat / 2, site.lat));
  ctx.fillStyle = '#0b3d66';
  ctx.fillRect(0, 0, W, H);
  if (ready) {
    ctx.filter = 'brightness(1.75) saturate(1.25)'; // 원본 지구 그림은 바다가 너무 어두움
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const sw = (spanLon / 360) * iw;
    const sh = (spanLat / 180) * ih;
    const sx = x01(site.lon) * iw - sw / 2;
    const sy = y01(cLat) * ih - sh / 2;
    // 날짜변경선 근처는 두 번 나눠 그림
    for (const off of [-iw, 0, iw]) {
      const x0 = sx + off;
      if (x0 + sw < 0 || x0 > iw) continue;
      const a = Math.max(0, x0);
      const b = Math.min(iw, x0 + sw);
      ctx.drawImage(img, a, sy, b - a, sh, ((a - x0) / sw) * W, 0, ((b - a) / sw) * W, H);
    }
    ctx.filter = 'none';
  }
  // 위도·경도 눈금 살짝
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  for (let g = -180; g <= 180; g += 10) {
    const x = ((g - site.lon) / spanLon + 0.5) * W;
    if (x > 0 && x < W) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
  }
  for (let g = -90; g <= 90; g += 10) {
    const y = ((cLat - g) / spanLat + 0.5) * H;
    if (y > 0 && y < H) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }
  return { px: W / 2, py: ((cLat - site.lat) / spanLat + 0.5) * H };
}

function drawWorld(cv, site) {
  const ctx = cv.getContext('2d');
  const W = cv.width;
  const H = cv.height;
  ctx.fillStyle = '#0b3d66';
  ctx.fillRect(0, 0, W, H);
  if (ready) {
    ctx.filter = 'brightness(1.75) saturate(1.25)';
    ctx.drawImage(img, 0, 0, W, H);
    ctx.filter = 'none';
  }
  const x = x01(site.lon) * W;
  const y = y01(site.lat) * H;
  ctx.strokeStyle = '#ffd84a';
  ctx.lineWidth = 2;
  const bw = (44 / 360) * W;
  const bh = bw * 0.62;
  ctx.strokeRect(x - bw / 2, y - bh / 2, bw, bh);
  ctx.fillStyle = '#ff4d5e';
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();
}

// showTitle 안에 붙일 지도 카드 HTML 요소를 만들어 돌려줌
export function buildLocator(site) {
  loadMap();
  const [country, place] = PLACE[site.id] || ['', site.shortName || ''];
  const box = document.createElement('div');
  box.className = 'ocean-locator';
  const maps = document.createElement('div');
  maps.className = 'ocean-locator-maps';
  const region = document.createElement('canvas');
  region.width = 360;
  region.height = 224;
  region.className = 'ocean-locator-region';
  const world = document.createElement('canvas');
  world.width = 160;
  world.height = 80;
  world.className = 'ocean-locator-world';
  const pin = document.createElement('i');
  pin.className = 'ocean-locator-pin';
  maps.append(region, pin, world);
  const label = document.createElement('div');
  label.className = 'ocean-locator-label';
  // 국기 이모지는 윈도·TV 에서 'AU' 같은 글자로 나와서 핀 모양만 씀
  label.textContent = `📍 ${country}${country ? ' · ' : ''}${place}`;
  box.append(maps, label);
  const draw = () => {
    const p = drawRegion(region, site);
    pin.style.left = `${(p.px / region.width) * 100}%`;
    pin.style.top = `${(p.py / region.height) * 100}%`;
    drawWorld(world, site);
  };
  draw();
  if (!ready) waiting.push(draw);
  return box;
}

// 미리 받아 두기 (순회 시작할 때)
export function preloadLocator() {
  loadMap();
}
