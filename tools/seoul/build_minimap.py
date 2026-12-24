# 명소 위치 안내용 서울 미니맵 생성 (클로드)
#   python tools/seoul/build_minimap.py
# seoul-cover.png(R=숲·공원, G=물, B=도로)를 잘라 작은 지도 그림으로 만듦.
# 잘라 낸 범위는 src/city-spot-fade.js 의 MAP 과 같아야 함.
import json, os
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
T = os.path.join(ROOT, 'src', 'assets', 'terrain')
meta = json.load(open(os.path.join(T, 'seoul-terrain.json'), encoding='utf-8'))
X0, X1, Y0, Y1 = -18000.0, 15000.0, -11500.0, 12000.0  # x=동쪽, y=북쪽 (m)
W, H = 660, 470

cov = np.asarray(Image.open(os.path.join(T, 'seoul-cover.png')).convert('RGB')).astype(np.float32) / 255
cell = meta['coverCell']
i0 = int((X0 - meta['xMin']) / cell); i1 = int((X1 - meta['xMin']) / cell)
j0 = int((meta['yMax'] - Y1) / cell); j1 = int((meta['yMax'] - Y0) / cell)
c = cov[j0:j1, i0:i1]
img = Image.fromarray((c * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
c = np.asarray(img).astype(np.float32) / 255

def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

land = np.array([0.16, 0.18, 0.23])
forest = np.array([0.13, 0.30, 0.17])
park = np.array([0.18, 0.34, 0.22])
road = np.array([0.30, 0.32, 0.38])
water = np.array([0.20, 0.47, 0.78])
r, g, b = c[..., 0:1], c[..., 1:2], c[..., 2:3]
out = np.broadcast_to(land, c.shape).copy()
out = out * (1 - sm(0.35, 0.6, r)) + park * sm(0.35, 0.6, r)
out = out * (1 - sm(0.75, 0.95, r)) + forest * sm(0.75, 0.95, r)
out = out * (1 - sm(0.25, 0.7, b) * 0.55) + road * sm(0.25, 0.7, b) * 0.55
wm = sm(0.35, 0.65, g)
out = out * (1 - wm) + water * wm
res = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.SMOOTH)
dst = os.path.join(T, 'seoul-minimap.jpg')
res.save(dst, quality=84)
print(dst, os.path.getsize(dst))
