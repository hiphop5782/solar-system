# 한강 위 '지도 다리 띠'(청크 *_Bridges) 중 전용 3D 다리 모델에 없는 것에 교각·거더 자리를 뽑음 (클로드)
#   "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --factory-startup --python tools/seoul/build_bridge_piers.py
# 먼저 build_bridge_footprint.py 를 돌려 hanriver-bridge-decks.json 이 있어야 함 (그 근처 띠는 런타임에 지워지므로 제외).
# 결과: src/assets/terrain/hanriver-bridge-piers.json
#   piers  : [x, z, 상판y, 폭, 각도]      — 물 위 45m 간격 교각
#   girders: [x0, z0, x1, z1, 상판y]      — 띠 아래 거더(상판 두께), 축 정렬 상자
#   decks  : [x0, z0, x1, z1, 상판y, 폭]  — 물 한가운데서 끊긴 띠를 맞은편 땅까지 이어 붙이는 상판
import bpy, os, json, math, glob
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
M = os.path.join(ROOT, 'src', 'assets', 'models')
TER = os.path.join(ROOT, 'src', 'assets', 'terrain')
SC = 0.9944
PX, PY, PZ = 0.402, -2.478, -0.398
meta = json.load(open(os.path.join(TER, 'seoul-terrain.json'), encoding='utf-8'))
XMIN, YMAX, CC = meta['xMin'], meta['yMax'], meta['coverCell']

# 물 마스크 (seoul-cover.png G 채널) — PIL 없이 블렌더 이미지로 읽음
img = bpy.data.images.load(os.path.join(TER, 'seoul-cover.png'))
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)[::-1]  # 위쪽이 0행
WATER = px[..., 1] > 0.55
def is_water(x, z):
    i = int((x - XMIN) / CC); j = int((YMAX + z) / CC)
    return 0 <= j < H and 0 <= i < W and bool(WATER[j, i])

fp = json.load(open(os.path.join(TER, 'hanriver-bridge-decks.json')))
FC = fp['cell']; NEAR = 14
frows = {int(j): r for j, r in fp['rows'].items()}
def near_ded(x, z):
    ci, cj = math.floor(x / FC), math.floor(z / FC)
    for j in range(cj - NEAR, cj + NEAR + 1):
        for i0, i1, y in frows.get(j, ()):
            if i1 >= ci - NEAR and i0 <= ci + NEAR:
                return True
    return False

G = 4.0
# 물 한가운데서 끊긴 지도 다리 띠 끝 (확인함): 당산철교 남쪽 절반
MANUAL_EXTEND = [(-6258, 1542)]
cells = {}
for f in sorted(glob.glob(os.path.join(M, 'city-*.glb'))):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f)
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH' or 'Bridges' not in ob.name:
            continue
        me = ob.data; me.calc_loop_triangles(); mw = ob.matrix_world
        for tri in me.loop_triangles:
            vs = []
            for vi in tri.vertices:
                v = mw @ me.vertices[vi].co
                vs.append((v.x * SC + PX, v.z * SC + PY, -v.y * SC + PZ))
            cx = sum(v[0] for v in vs) / 3; cz = sum(v[2] for v in vs) / 3; cy = sum(v[1] for v in vs) / 3
            if cy < -23.5 or cy > -6:
                continue
            if near_ded(cx, cz):
                continue
            a, b, c = vs
            la = max(math.dist(a, b), math.dist(b, c), math.dist(c, a))
            st = max(1, int(la / 1.5))
            for i in range(st + 1):
                for j in range(st + 1 - i):
                    u, w = i / st, j / st
                    x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * w
                    y = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * w
                    z = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * w
                    k = (math.floor(x / G), math.floor(z / G))
                    if k not in cells or y > cells[k]:
                        cells[k] = y
# 물 위 칸만
wcells = {k: y for k, y in cells.items() if is_water((k[0] + .5) * G, (k[1] + .5) * G)}
# 연결 덩어리
seen = set(); comps = []
for k in wcells:
    if k in seen: continue
    st = [k]; seen.add(k); comp = []
    while st:
        q = st.pop(); comp.append(q)
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                n = (q[0] + dx, q[1] + dz)
                if n in wcells and n not in seen:
                    seen.add(n); st.append(n)
    comps.append(comp)

piers, girders, decks = [], [], []
def runs_of(offs, gap=2.5 * G):
    offs = sorted(offs); out = []
    for o in offs:
        if out and o - out[-1][1] <= gap: out[-1][1] = o
        else: out.append([o, o])
    return out
def local_axis(P, p, r):
    m = np.sum((P - p) ** 2, 1) < r * r
    Q = P[m]
    if len(Q) < 4: return None
    _, _, Vt = np.linalg.svd(Q - Q.mean(0), full_matrices=False)
    return Vt[0]
def water_run(p, d, lim):
    k = 0
    while k < lim and is_water(p[0] + d[0] * k, p[1] + d[1] * k): k += 4
    return k
# 거더: 칸을 z 줄마다 이어 붙인 상자 (상판 두께)
rowsg = {}
for (i, j), y in wcells.items(): rowsg.setdefault(j, []).append((i, y))
for j, lst in rowsg.items():
    lst.sort(); run = None
    for i, y in lst + [(10 ** 9, 0)]:
        if run and i == run[1] + 1: run[1] = i; run[2] = max(run[2], y); continue
        if run and run[2] >= -22: girders.append([run[0] * G, j * G, (run[1] + 1) * G, (j + 1) * G, round(run[2], 1)])
        run = [i, i, y]
for comp in comps:
    if len(comp) < 25:  # 100m² 미만 자투리는 무시
        continue
    P = np.array([((i + .5) * G, (j + .5) * G) for i, j in comp])
    Y = np.array([wcells[k] for k in comp])
    yTop = float(np.median(Y))
    if yTop < -22:  # 물 바로 위 얇은 줄(청크 경계 자투리)은 다리가 아님
        continue
    # 교각: 45m 간격으로 골고루 뽑은 자리마다 그 근처 띠 방향에 맞춰 세움
    picked = []
    order = np.argsort(P[:, 0] * 0.618 + P[:, 1])
    for idx in order:
        p = P[idx]
        if any((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < 45 * 45 for q in picked): continue
        picked.append(p)
    for p in picked:
        ax = local_axis(P, p, 30)
        if ax is None: continue
        pe = np.array([-ax[1], ax[0]])
        m = (np.abs((P - p) @ ax) < G * 1.2)
        offs = (P[m] - p) @ pe
        best = None
        for r0, r1 in runs_of(offs):
            if r0 - G <= 0 <= r1 + G: best = (r0, r1)
        if not best: continue
        wdt = best[1] - best[0] + G; mid = (best[0] + best[1]) / 2
        c = p + pe * mid
        if not is_water(c[0], c[1]): continue
        piers.append([round(c[0], 1), round(c[1], 1), round(yTop, 1), round(min(wdt, 40), 1), round(math.atan2(ax[0], ax[1]), 3)])
    # 끝이 한강 한가운데서 끊긴 띠는 맞은편 땅까지 이어 붙임 (지천 따라 길게 뻗는 건 막음)
    c0 = P.mean(0)
    _, _, Vt = np.linalg.svd(P - c0, full_matrices=False)
    t = (P - c0) @ Vt[0]
    for idx in (int(np.argmax(t)), int(np.argmin(t))):
        e0 = P[idx]
        ax = local_axis(P, e0, 70)
        if ax is None: continue
        if np.dot(ax, e0 - c0) < 0: ax = -ax
        near = P[np.sum((P - e0) ** 2, 1) < 70 * 70]
        e = near[np.argmax((near - c0) @ ax)]
        pe = np.array([-ax[1], ax[0]])
        offs = (P[np.abs((P - e) @ ax) < G * 2] - e) @ pe
        wdt = float(np.ptp(offs) + G) if len(offs) else 12.0
        if not is_water(e[0] + ax[0] * 10, e[1] + ax[1] * 10): continue
        # 자동으로 이으면 엉뚱한 방향(강 따라·옆 다리와 겹침)이 생겨서, 확인한 다리만 이음
        if not any(math.hypot(e[0] - mx, e[1] - mz) < 40 for mx, mz in MANUAL_EXTEND): continue
        d = water_run(e, ax, 600)
        if d >= 600: continue
        f = e + ax * (d + 24)
        decks.append([round(e[0], 1), round(e[1], 1), round(f[0], 1), round(f[1], 1), round(yTop, 1), round(min(wdt, 30), 1)])
        for i in range(1, int(d // 45) + 1):
            p = e + ax * (i * 45)
            piers.append([round(p[0], 1), round(p[1], 1), round(yTop, 1), round(min(wdt, 30), 1), round(math.atan2(ax[0], ax[1]), 3)])
        print('EXTEND', round(e[0]), round(e[1]), '->', round(f[0]), round(f[1]), 'len', d)
out = {'piers': piers, 'girders': girders, 'decks': decks}
if os.environ.get('DUMP_CELLS'):
    json.dump([[k[0], k[1]] for k in wcells], open(os.environ['DUMP_CELLS'], 'w'))
json.dump(out, open(os.path.join(TER, 'hanriver-bridge-piers.json'), 'w'), separators=(',', ':'))
print('PIERS', len(piers), 'GIRDERS', len(girders), 'DECKS', len(decks), 'COMPS', len([c for c in comps if len(c) >= 25]))
