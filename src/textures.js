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
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(777);

  // Deep ocean gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#1d4ed8');
  grad.addColorStop(0.5, '#1e64d8');
  grad.addColorStop(1, '#1642a8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Continents
  const continents = [
    { x: 110, y: 90, rx: 48, ry: 32, color: '#3b9b54' },
    { x: 150, y: 155, rx: 28, ry: 40, color: '#45a858' },
    { x: 265, y: 82, rx: 58, ry: 34, color: '#48a85a' },
    { x: 270, y: 145, rx: 35, ry: 42, color: '#78a54a' },
    { x: 385, y: 95, rx: 62, ry: 36, color: '#3d9952' },
    { x: 420, y: 175, rx: 32, ry: 22, color: '#84a94c' }
  ];

  for (const c of continents) {
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.rx, c.ry, rand() * 0.5, 0, Math.PI * 2);
    ctx.fill();
    for (let j = 0; j < 10; j++) {
      ctx.beginPath();
      ctx.arc(
        c.x + (rand() - 0.5) * c.rx * 1.4,
        c.y + (rand() - 0.5) * c.ry * 1.4,
        6 + rand() * 14,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  // Polar ice caps
  ctx.fillStyle = '#eef6ff';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 240, 512, 16);

  return toTexture(canvas);
}

export function createEarthCloudsTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const rand = seededRandom(888);
  ctx.clearRect(0, 0, 512, 256);

  for (let i = 0; i < 160; i++) {
    const x = rand() * 512;
    const y = 16 + rand() * 224;
    const rx = 10 + rand() * 34;
    const ry = 4 + rand() * 10;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.18 + rand() * 0.32})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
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
