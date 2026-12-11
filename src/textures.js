import * as THREE from 'three';

function makeCanvas(width = 512, height = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function toTexture(canvas, isSRGB = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSunTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(101);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ff9f1c');
  grad.addColorStop(0.5, '#ffbf3f');
  grad.addColorStop(1, '#ff8811');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 600; i++) {
    const x = rand() * 512;
    const y = rand() * 256;
    const r = 3 + rand() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const bright = rand() > 0.45;
    g.addColorStop(0, bright ? 'rgba(255, 245, 190, 0.45)' : 'rgba(225, 75, 10, 0.35)');
    g.addColorStop(1, 'rgba(255, 160, 30, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas);
}

export function createCraterTexture(baseColor, darkColor, lightColor, seed = 42) {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(seed);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle surface patches
  for (let i = 0; i < 140; i++) {
    const x = rand() * 512;
    const y = rand() * 256;
    const r = 8 + rand() * 35;
    ctx.fillStyle = rand() > 0.5 ? darkColor : lightColor;
    ctx.globalAlpha = 0.14;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Craters
  ctx.globalAlpha = 1;
  for (let i = 0; i < 95; i++) {
    const x = rand() * 512;
    const y = 14 + rand() * 228;
    const r = 2 + rand() * 14;
    ctx.fillStyle = darkColor;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = lightColor;
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(x - r * 0.15, y - r * 0.15, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas);
}

export function createVenusTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(303);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#c89b54');
  grad.addColorStop(0.3, '#e7c582');
  grad.addColorStop(0.6, '#d9ab62');
  grad.addColorStop(1, '#b88642');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 48; i++) {
    const y = rand() * 256;
    const h = 6 + rand() * 24;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 240, 200, 0.22)' : 'rgba(160, 100, 35, 0.22)';
    ctx.beginPath();
    ctx.ellipse(256, y, 280, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas);
}

export function createEarthTexture() {
  const W = 1024;
  const H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = seededRandom(777);

  // Deep ocean gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#10357a');
  grad.addColorStop(0.25, '#1550a8');
  grad.addColorStop(0.5, '#1964c8');
  grad.addColorStop(0.75, '#144ca0');
  grad.addColorStop(1, '#0e2f6c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ocean current / depth mottling
  for (let i = 0; i < 180; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 18 + rand() * 55;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(56, 189, 248, 0.06)' : 'rgba(8, 28, 74, 0.1)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Helper: convert geographic (lon, lat) to canvas (x, y) matching SphereGeometry UV
  // lon = 0 -> u = 0.5, lat = 0 -> v = 0.5
  const toXY = (lon, lat) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];

  // Draw a polygon of [lon, lat] points with organic coastline jitter
  function drawLandRegion(points, baseColor, shelf = true) {
    if (shelf) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
      ctx.lineWidth = 14;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      points.forEach(([lon, lat], idx) => {
        const [x, y] = toXY(lon, lat);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = baseColor;
    ctx.beginPath();
    points.forEach(([lon, lat], idx) => {
      const [x, y] = toXY(lon, lat);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
  }

  // North America
  drawLandRegion(
    [[-165, 65], [-135, 70], [-95, 72], [-75, 62], [-55, 50], [-75, 38], [-82, 26], [-96, 20], [-85, 10], [-92, 14], [-105, 22], [-115, 32], [-125, 48], [-148, 60]],
    '#3da35d'
  );
  // Greenland
  drawLandRegion([[-55, 78], [-22, 81], [-18, 70], [-44, 60], [-56, 68]], '#d8ecfa');
  // South America
  drawLandRegion(
    [[-80, 10], [-62, 10], [-36, -6], [-40, -22], [-55, -35], [-68, -54], [-75, -46], [-72, -18], [-81, -4]],
    '#369952'
  );
  // Europe
  drawLandRegion(
    [[-10, 36], [-8, 44], [-4, 58], [10, 68], [28, 70], [42, 66], [45, 48], [30, 42], [18, 40], [6, 44], [0, 38]],
    '#49ad61'
  );
  // UK & Ireland
  drawLandRegion([[-6, 50], [1, 51], [-2, 58], [-6, 56]], '#4cb365');
  // Africa
  drawLandRegion(
    [[-17, 16], [-6, 35], [12, 36], [32, 31], [42, 12], [50, 11], [40, -10], [32, -26], [19, -34], [12, -16], [8, 4], [-8, 5]],
    '#57a44e'
  );
  // Madagascar
  drawLandRegion([[44, -25], [49, -14], [50, -22]], '#4ea155');
  // Asia (including Middle East, India, SE Asia, East Asia, Korea!)
  drawLandRegion(
    [[34, 38], [45, 66], [85, 74], [135, 70], [168, 66], [156, 52], [140, 50], [130, 40], [128, 35], [124, 38], [121, 31], [114, 22], [108, 12], [102, 4], [98, 16], [88, 22], [78, 8], [72, 20], [60, 25], [48, 28], [38, 20], [34, 30]],
    '#3e9e57'
  );
  // Korean Peninsula detail
  drawLandRegion([[125.5, 39.5], [129.5, 39.5], [129.2, 35.1], [126.2, 34.8]], '#49b565', false);
  // Japan
  drawLandRegion([[130, 32], [136, 35], [141, 41], [145, 44], [140, 38], [132, 34]], '#4eb568');
  // Indonesia / Philippines
  drawLandRegion([[96, 5], [105, -6], [116, -8], [114, 2], [104, 1]], '#35944f');
  drawLandRegion([[120, 18], [126, 14], [125, 7], [121, 13]], '#3ea357');
  // Australia & New Zealand
  drawLandRegion(
    [[114, -22], [130, -12], [144, -14], [153, -27], [148, -38], [135, -34], [116, -34]],
    '#82ad4c'
  );
  drawLandRegion([[167, -46], [178, -37], [176, -42], [169, -46]], '#4db366');

  // Biome accents: deserts (Sahara, Arabia, Central Asia, Outback)
  const biomes = [
    { lon: 14, lat: 22, rx: 52, ry: 20, color: 'rgba(218, 178, 108, 0.72)' },
    { lon: 46, lat: 23, rx: 22, ry: 14, color: 'rgba(214, 172, 102, 0.7)' },
    { lon: 68, lat: 42, rx: 32, ry: 16, color: 'rgba(186, 162, 104, 0.5)' },
    { lon: 134, lat: -25, rx: 26, ry: 15, color: 'rgba(208, 148, 92, 0.65)' },
    { lon: -108, lat: 36, rx: 20, ry: 14, color: 'rgba(198, 166, 110, 0.5)' },
    // Mountain snow (Himalayas, Andes, Rockies)
    { lon: 86, lat: 32, rx: 26, ry: 10, color: 'rgba(235, 244, 255, 0.62)' },
    { lon: -69, lat: -22, rx: 8, ry: 28, color: 'rgba(230, 240, 252, 0.45)' },
    // Lush rainforest (Amazon, Congo)
    { lon: -60, lat: -4, rx: 30, ry: 18, color: 'rgba(28, 128, 58, 0.65)' },
    { lon: 22, lat: 0, rx: 22, ry: 14, color: 'rgba(30, 132, 62, 0.6)' }
  ];
  for (const b of biomes) {
    const [bx, by] = toXY(b.lon, b.lat);
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.ellipse(bx, by, b.rx, b.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Organic polar ice caps (Arctic & Antarctica)
  ctx.fillStyle = '#eef6ff';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  for (let x = W; x >= 0; x -= 16) {
    ctx.lineTo(x, 22 + Math.sin(x * 0.04) * 6 + rand() * 6);
  }
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(W, H);
  for (let x = W; x >= 0; x -= 16) {
    ctx.lineTo(x, H - 24 - Math.cos(x * 0.035) * 6 - rand() * 7);
  }
  ctx.closePath();
  ctx.fill();

  return toTexture(canvas);
}

export function createEarthCloudsTexture() {
  const W = 1024;
  const H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = seededRandom(888);
  ctx.clearRect(0, 0, W, H);

  for (let i = 0; i < 320; i++) {
    const x = rand() * W;
    const y = 26 + rand() * (H - 52);
    const rx = 18 + rand() * 58;
    const ry = 6 + rand() * 16;
    const alpha = 0.12 + rand() * 0.24;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas);
}

export function createHorizonGroundTexture() {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;
  const rand = seededRandom(321);

  ctx.clearRect(0, 0, size, size);

  // Soft warm meadow radial gradient fading gently at the horizon edge
  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.5);
  grad.addColorStop(0, 'rgba(134, 239, 172, 0.96)');
  grad.addColorStop(0.45, 'rgba(74, 222, 128, 0.92)');
  grad.addColorStop(0.78, 'rgba(52, 211, 153, 0.72)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Soft grassy patches so the ground feels natural and friendly
  for (let i = 0; i < 90; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = rand() * size * 0.38;
    const x = cx + Math.cos(angle) * dist;
    const y = cy + Math.sin(angle) * dist;
    const r = 10 + rand() * 24;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(187, 247, 208, 0.22)' : 'rgba(22, 163, 74, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return toTexture(canvas);
}

export function createMarsTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(505);
  ctx.fillStyle = '#c85232';
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 120; i++) {
    const x = rand() * 512;
    const y = rand() * 256;
    const r = 8 + rand() * 36;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(130, 42, 22, 0.3)' : 'rgba(235, 130, 82, 0.25)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Polar ice caps
  ctx.fillStyle = 'rgba(245, 242, 238, 0.85)';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 246, 512, 10);

  return toTexture(canvas);
}

export function createJupiterTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const bands = [
    '#d9b58b', '#b8764b', '#e6cfb0', '#c48356', '#eddcc2',
    '#9d5c3a', '#e3c49a', '#c97b4b', '#ebd9bc', '#b06a44', '#d8b288'
  ];
  const bandH = 256 / bands.length;
  bands.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, i * bandH, 512, bandH + 1);
  });

  // Great Red Spot
  ctx.fillStyle = '#c94a32';
  ctx.beginPath();
  ctx.ellipse(310, 162, 34, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2b890';
  ctx.lineWidth = 3;
  ctx.stroke();

  return toTexture(canvas);
}

export function createSaturnTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const bands = [
    '#cbb180', '#e3cd9f', '#d4ba88', '#efe0bc', '#c7ab76',
    '#e4cf9f', '#d1b785', '#eddcb7', '#bfa36e'
  ];
  const bandH = 256 / bands.length;
  bands.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, i * bandH, 512, bandH + 1);
  });
  return toTexture(canvas);
}

export function createSaturnRingTexture() {
  const { canvas, ctx } = makeCanvas(512, 32);
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0.0, 'rgba(200, 180, 140, 0.0)');
  grad.addColorStop(0.15, 'rgba(210, 190, 150, 0.35)');
  grad.addColorStop(0.35, 'rgba(235, 215, 175, 0.85)');
  grad.addColorStop(0.56, 'rgba(220, 200, 160, 0.9)');
  // Cassini Division gap
  grad.addColorStop(0.60, 'rgba(30, 25, 20, 0.12)');
  grad.addColorStop(0.65, 'rgba(230, 210, 170, 0.8)');
  grad.addColorStop(0.85, 'rgba(195, 175, 140, 0.5)');
  grad.addColorStop(1.0, 'rgba(180, 160, 130, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createIceGiantTexture(c1, c2, c3, seed = 909) {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(seed);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.5, c2);
  grad.addColorStop(1, c3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(0, rand() * 256, 512, 3 + rand() * 10);
  }
  return toTexture(canvas);
}

export function createSunGlowTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255, 235, 160, 0.95)');
  grad.addColorStop(0.25, 'rgba(255, 185, 65, 0.55)');
  grad.addColorStop(0.6, 'rgba(255, 120, 20, 0.16)');
  grad.addColorStop(1, 'rgba(255, 90, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
