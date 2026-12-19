# 바닷속 물고기 GLB 생성기 (Blender 5.x, 백그라운드 실행)
#
#   "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --factory-startup \
#       --python tools/ocean-creatures/build_fish.py -- <repo_root> [species ...]
#
# 몸통은 단면(타원)을 머리→꼬리로 이어 붙인 매끈한 메시 + 서브디비전, 무늬는 실제 종의 무늬를 본떠
# numpy 로 질감 이미지를 그려 입힘. 지느러미는 얇은 판(두께) + 지느러미살 무늬, 눈은 공 두 개.
# 좌표: Blender +Y 머리 쪽, +Z 위 → glTF 내보내기 후 Three.js 에서 -Z 가 머리, +Y 가 위 (ocean-models.js 와 같음).
# 단위 m. 꼬리 끝까지 길이 = len (앱의 헤엄 셰이더 uSwimLen 과 같은 값).
import math
import os
import sys

import bpy
import bmesh
import numpy as np

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
REPO = os.path.abspath(ARGS[0] if ARGS else '.')
ONLY = set(ARGS[1:])
OUT = os.path.join(REPO, 'src', 'assets', 'models', 'ocean')
TEX_TMP = os.path.join(os.environ.get('TEMP', '/tmp'), 'ocean-fish-tex')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TEX_TMP, exist_ok=True)

RNG = np.random.default_rng(7)


def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def value_noise(h, w, cells, seed=0):
    """부드러운 값 노이즈 (0~1), 가로 방향은 이어지게(몸통 둘레)."""
    r = np.random.default_rng(seed)
    gy, gx = cells
    grid = r.random((gy + 1, gx + 1)).astype(np.float32)
    grid[:, -1] = grid[:, 0]
    ys = np.linspace(0, gy, h, dtype=np.float32)
    xs = np.linspace(0, gx, w, dtype=np.float32)
    y0 = np.clip(ys.astype(int), 0, gy - 1)
    x0 = np.clip(xs.astype(int), 0, gx - 1)
    ty = (ys - y0)[:, None]
    tx = (xs - x0)[None, :]
    ty = ty * ty * (3 - 2 * ty)
    tx = tx * tx * (3 - 2 * tx)
    a = grid[y0][:, x0]
    b = grid[y0][:, x0 + 1]
    c = grid[y0 + 1][:, x0]
    d = grid[y0 + 1][:, x0 + 1]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty


def fbm(h, w, base=(4, 8), seed=0):
    return (value_noise(h, w, base, seed) * 0.55 + value_noise(h, w, (base[0] * 2, base[1] * 2), seed + 1) * 0.3
            + value_noise(h, w, (base[0] * 4, base[1] * 4), seed + 2) * 0.15)


def mix(a, b, t):
    t = np.asarray(t, dtype=np.float32)[..., None]
    return a * (1 - t) + b * t


# ---------------------------------------------------------------- 종별 설정
# 몸 좌표: k = 0(코) ~ 1(꼬리자루). 둘레 u = 0 배 → 0.25 오른쪽 → 0.5 등 → 0.75 왼쪽.
# 무늬 함수 body(U, K, up, side, N) → RGB 배열.  up: -1 배 ~ +1 등, side: -1 왼 ~ +1 오른
# 지느러미 함수 fin(slot, U, V) → RGB. slot 0 등지느러미, 1 뒷지느러미, 2 꼬리, 3 가슴·배지느러미. V 0 뿌리 ~ 1 끝

def bluetang_body(U, K, up, side, N):
    blue = hexrgb('#1748c9')
    deep = hexrgb('#0f2f8f')
    black = hexrgb('#0a0e1a')
    yellow = hexrgb('#ffd21a')
    col = mix(blue, deep, smooth(0.2, 0.9, up) * 0.6)
    # "팔레트" 무늬: 눈에서 꼬리로 이어지는 검은 띠 + 그 안의 파란 타원
    band = (np.abs(up - (0.55 - K * 0.35)) < 0.3 + 0.12 * np.sin(K * 3.1)) & (K > 0.12) & (K < 0.9)
    oval = ((K - 0.55) / 0.2) ** 2 + ((up - 0.45) / 0.18) ** 2 < 1
    col = np.where((band & ~oval)[..., None], black, col)
    col = np.where((K > 0.88)[..., None], yellow, col)
    col = mix(col, hexrgb('#2a62e8'), (N - 0.5) * 0.25 + 0.1)
    return col


def bluetang_fin(slot, U, V):
    if slot == 2:
        return mix(hexrgb('#ffd21a'), hexrgb('#0a0e1a'), smooth(0.8, 0.95, V) * (np.abs(U - 0.5) > 0.3))
    if slot in (0, 1):
        return mix(hexrgb('#1748c9'), hexrgb('#0a0e1a'), smooth(0.65, 0.85, V))
    return mix(hexrgb('#ffd21a'), hexrgb('#1748c9'), smooth(0.2, 0.6, V) * 0.6)


def angel_body(U, K, up, side, N):
    blue = hexrgb('#1a3fc4')
    yellow = hexrgb('#ffd83a')
    black = hexrgb('#0b0f1f')
    face = hexrgb('#a9c9f2')
    stripe = np.sin(up * 34 + K * 6 + N * 1.5) > 0.15
    col = np.where(stripe[..., None], yellow, blue)
    col = np.where((K < 0.16)[..., None], face, col)
    col = np.where((np.abs(K - 0.12 - up * 0.02) < 0.035)[..., None], black, col)  # 눈 가면
    col = np.where(((K > 0.18) & (K < 0.3) & (up > -0.3))[..., None], black, col)  # 아가미 뒤 검은 띠
    col = np.where(((K > 0.16) & (K < 0.33) & (np.abs(K - 0.18) < 0.012))[..., None], face, col)
    col = np.where((K > 0.92)[..., None], yellow, col)
    return col


def angel_fin(slot, U, V):
    if slot == 2:
        return hexrgb('#ffd83a') * np.ones(U.shape + (1,), np.float32)
    if slot in (0, 1):
        return mix(hexrgb('#1a3fc4'), hexrgb('#6fa8ff'), smooth(0.75, 0.95, V))
    return mix(hexrgb('#1a3fc4'), hexrgb('#ffd83a'), smooth(0.2, 0.8, V))


def butterfly_body(U, K, up, side, N):
    yellow = hexrgb('#ffd21a')
    white = hexrgb('#f5f3e7')
    black = hexrgb('#111318')
    col = mix(white, yellow, smooth(-0.2, 0.6, up + K * 0.6))
    col = np.where((np.abs(K - 0.14) < 0.035)[..., None], black, col)  # 눈 지나는 검은 띠
    # 가는 비스듬한 줄
    col = mix(col, hexrgb('#c9a40f'), (np.sin((K * 3 + up) * 26) > 0.6) * 0.35)
    spot = ((K - 0.78) / 0.07) ** 2 + ((up - 0.6) / 0.15) ** 2 < 1  # 꼬리 쪽 눈 모양 점
    col = np.where(spot[..., None], black, col)
    return col


def butterfly_fin(slot, U, V):
    if slot == 0:
        return mix(hexrgb('#ffd21a'), hexrgb('#111318'), smooth(0.8, 0.9, V) * 0.8)
    if slot == 2:
        return mix(hexrgb('#ffe680'), hexrgb('#f8f8f0'), smooth(0.5, 0.9, V))
    return hexrgb('#ffd21a') * np.ones(U.shape + (1,), np.float32)


def reefshark_body(U, K, up, side, N):
    top = hexrgb('#6f7880')
    mid = hexrgb('#8d969d')
    belly = hexrgb('#eef1f3')
    col = mix(belly, mix(mid, top, smooth(0.2, 0.8, up)), smooth(-0.45, -0.1, up))
    col = mix(col, col * 0.85, N * 0.3)
    # 아가미 구멍 5개
    gill = (K > 0.2) & (K < 0.3) & (np.abs(np.sin(K * 3.1415 * 50)) > 0.93) & (np.abs(up) < 0.25)
    col = np.where(gill[..., None], col * 0.6, col)
    return col


def reefshark_fin(slot, U, V):
    base = hexrgb('#737c84')
    tip = hexrgb('#f6f7f8')
    if slot in (0, 2):
        return mix(base, tip, smooth(0.78, 0.9, V))
    return mix(base, hexrgb('#c9ced2'), smooth(0.5, 1.0, V) * 0.5)


def whaleshark_body(U, K, up, side, N):
    dark = hexrgb('#2f3d52')
    belly = hexrgb('#e8edf0')
    col = mix(belly, dark, smooth(-0.5, -0.2, up))
    # 흰 점 격자 + 옅은 세로줄 (등 쪽만)
    gx = np.sin(K * 140) * np.sin(U * 260)
    spots = (gx > 0.82) & (up > -0.25)
    lines = (np.abs(np.sin(K * 70)) > 0.97) & (up > -0.2)
    ridges = (np.abs(np.abs(up) - 0.55) < 0.02) & (up > 0)
    col = np.where((lines | ridges)[..., None], mix(col, hexrgb('#b9c4cf'), 0.55), col)
    col = np.where(spots[..., None], hexrgb('#f3f6f8'), col)
    return col


def whaleshark_fin(slot, U, V):
    dark = hexrgb('#2f3d52')
    spots = (np.sin(U * 80) * np.sin(V * 60) > 0.85)
    return np.where(spots[..., None], hexrgb('#e9eef2'), dark * np.ones(U.shape + (1,), np.float32))


def stripedbeak_body(U, K, up, side, N):
    pale = hexrgb('#d8d6cf')
    black = hexrgb('#1b1f27')
    col = mix(pale, hexrgb('#b9b6ad'), smooth(0, 1, up) * 0.5)
    band = np.sin(K * 3.1415 * 7.2 + 0.7 + up * 0.25) > 0.35
    col = np.where((band & (K > 0.08))[..., None], black, col)
    col = np.where((K < 0.1)[..., None], black, col)
    return col


def stripedbeak_fin(slot, U, V):
    return mix(hexrgb('#2a2f38'), hexrgb('#4a505a'), V * 0.5)


SPECIES = {
    'bluetang': dict(len=0.3, H=0.075, W=0.022, peak=0.38, ped=0.14, nose=0.8, belly=0.95, mouth=0.02, eye=0.11, eyeK=0.13,
                     dorsal=[(0.18, 0), (0.25, 0.16), (0.55, 0.22), (0.8, 0.18), (0.88, 0)],
                     anal=[(0.45, 0), (0.52, 0.17), (0.78, 0.16), (0.87, 0)],
                     tail=[(0, -0.02), (0.18, 0.12), (0.14, 0.02), (0.14, -0.02), (0.18, -0.12), (0, 0.02)],
                     pect=(0.3, 0.07, 0.4), body=bluetang_body, fin=bluetang_fin, tex=512, iris='#1b2b4a'),
    'emperorangel': dict(len=0.38, H=0.12, W=0.03, peak=0.36, ped=0.16, nose=0.65, belly=1.0, mouth=0.01, eye=0.08, eyeK=0.13,
                         dorsal=[(0.25, 0), (0.32, 0.12), (0.6, 0.2), (0.85, 0.24), (0.9, 0)],
                         anal=[(0.4, 0), (0.48, 0.12), (0.8, 0.2), (0.89, 0)],
                         tail=[(0, -0.02), (0.15, 0.09), (0.2, 0.0), (0.15, -0.09), (0, 0.02)],
                         pect=(0.3, 0.06, 0.45), body=angel_body, fin=angel_fin, tex=512, iris='#0d1530'),
    'butterfly': dict(len=0.2, H=0.065, W=0.012, peak=0.4, ped=0.18, nose=0.55, belly=1.0, mouth=0.012, eye=0.1, eyeK=0.12,
                      dorsal=[(0.2, 0), (0.3, 0.12), (0.65, 0.13), (0.84, 0.1), (0.9, 0)],
                      anal=[(0.45, 0), (0.55, 0.1), (0.8, 0.1), (0.89, 0)],
                      tail=[(0, -0.02), (0.12, 0.07), (0.15, 0.0), (0.12, -0.07), (0, 0.02)],
                      pect=(0.3, 0.035, 0.4), body=butterfly_body, fin=butterfly_fin, tex=256, school=True, iris='#0b1020'),
    'reefshark': dict(len=1.6, H=0.17, W=0.15, peak=0.33, ped=0.16, nose=1.5, belly=0.8, mouth=-0.03, eye=0.06, eyeK=0.1,
                      dorsal=[(0.33, 0), (0.42, 0.22), (0.47, 0.2), (0.5, 0.0)],
                      anal=[(0.68, 0), (0.7, 0.05), (0.73, 0)],
                      tail=[(0, -0.01), (0.22, 0.28), (0.2, 0.22), (0.07, 0.02), (0.13, -0.11), (0.0, -0.02)],
                      pect=(0.27, 0.2, 0.9), body=reefshark_body, fin=reefshark_fin, tex=512, iris='#0e1418', shark=True),
    'whaleshark': dict(len=5.6, H=0.62, W=0.72, peak=0.3, ped=0.15, nose=0.35, belly=0.85, mouth=-0.04, eye=0.035, eyeK=0.06,
                       wfront=0.25, dorsal=[(0.42, 0), (0.5, 0.17), (0.55, 0.15), (0.58, 0.0)],
                       anal=[(0.72, 0), (0.74, 0.04), (0.77, 0)],
                       tail=[(0, -0.01), (0.2, 0.26), (0.17, 0.21), (0.06, 0.02), (0.15, -0.16), (0.0, -0.02)],
                       pect=(0.27, 0.5, 0.85), body=whaleshark_body, fin=whaleshark_fin, tex=1024, iris='#0b0f14', shark=True),
    'stripedbeak': dict(len=0.45, H=0.11, W=0.035, peak=0.35, ped=0.17, nose=0.7, belly=0.95, mouth=0.0, eye=0.1, eyeK=0.11,
                        dorsal=[(0.22, 0), (0.3, 0.12), (0.55, 0.13), (0.82, 0.16), (0.88, 0)],
                        anal=[(0.55, 0), (0.62, 0.12), (0.83, 0.12), (0.88, 0)],
                        tail=[(0, -0.02), (0.15, 0.09), (0.17, 0.0), (0.15, -0.09), (0, 0.02)],
                        pect=(0.3, 0.06, 0.4), body=stripedbeak_body, fin=stripedbeak_fin, tex=512, iris='#141820'),
}

# ---------------------------------------------------------------- 몸통 단면
BODY_FRAC = 0.8  # 몸통이 차지하는 길이 비율(나머지는 꼬리지느러미)
RING = 40
STATIONS = 56


def profile(sp, k):
    """k 위치의 (윗높이, 아랫높이, 너비, 중심높이)."""
    p, ped = sp['peak'], sp['ped']
    if k <= p:
        x = k / p
        env = (1 - (1 - x) ** 2) ** (0.5 / sp['nose'])
    else:
        x = (k - p) / (1 - p)
        env = ped + (1 - ped) * math.cos(math.pi / 2 * x) ** 1.25
    wfront = sp.get('wfront', 0)
    wenv = env if k > p else env * (1 - wfront) + wfront * min(1, k / p * 3)
    hu = sp['H'] * env
    hl = sp['H'] * env * sp['belly']
    w = sp['W'] * max(wenv, 0.0)
    cz = sp['mouth'] * sp['len'] * (1 - min(1, k / p)) ** 2
    return hu, hl, w, cz


def body_y(sp, k):
    L = sp['len']
    return L / 2 - k * L * BODY_FRAC


def build_body(sp, name):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rings = []
    n_exp = 2.3
    for s in range(1, STATIONS + 1):
        k = s / STATIONS
        hu, hl, w, cz = profile(sp, k)
        y = body_y(sp, k)
        ring = []
        for j in range(RING):
            a = -math.pi / 2 + 2 * math.pi * j / RING
            c, sn = math.cos(a), math.sin(a)
            x = w * math.copysign(abs(c) ** (2 / n_exp), c)
            z = cz + (hu if sn > 0 else hl) * math.copysign(abs(sn) ** (2 / n_exp), sn)
            ring.append(bm.verts.new((x, y, z)))
        rings.append((k, ring))
    nose = bm.verts.new((0, body_y(sp, 0), profile(sp, 0.0)[3]))
    tail_pt = bm.verts.new((0, body_y(sp, 1) - sp['len'] * 0.01, 0))

    def face(vs, uvs):
        f = bm.faces.new(vs)
        for loop, t in zip(f.loops, uvs):
            loop[uv].uv = t
        return f

    for (k0, r0), (k1, r1) in zip(rings, rings[1:]):
        for j in range(RING):
            j2 = (j + 1) % RING
            u0, u1 = j / RING, (j + 1) / RING
            face([r0[j], r0[j2], r1[j2], r1[j]], [(u0, k0), (u1, k0), (u1, k1), (u0, k1)])
    k0, r0 = rings[0]
    for j in range(RING):
        j2 = (j + 1) % RING
        face([nose, r0[j2], r0[j]], [((j + 0.5) / RING, 0), ((j + 1) / RING, k0), (j / RING, k0)])
    k1, r1 = rings[-1]
    for j in range(RING):
        j2 = (j + 1) % RING
        face([r1[j], r1[j2], tail_pt], [(j / RING, k1), ((j + 1) / RING, k1), ((j + 0.5) / RING, 1)])
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------- 지느러미
def fin_object(name, pts3d, slot, thickness):
    """평면 다각형(3D 점) → 얇은 지느러미. UV 는 2x2 아틀라스의 slot 칸."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    vs = [bm.verts.new(p) for p in pts3d]
    f = bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=[f], quad_method='BEAUTY', ngon_method='BEAUTY')
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    arr = np.array([v.co[:] for v in bm.verts])
    # 지느러미 평면 안 좌표: 뿌리 방향(첫 점→마지막 점)과 그에 수직
    a, b = np.array(pts3d[0]), np.array(pts3d[-1])
    axis = (b - a) / (np.linalg.norm(b - a) + 1e-9)
    nrm = np.cross(np.array(pts3d[1]) - a, b - a)
    nrm /= np.linalg.norm(nrm) + 1e-9
    perp = np.cross(nrm, axis)
    us = (arr - a) @ axis
    vsd = (arr - a) @ perp
    if vsd.mean() < 0:
        vsd = -vsd
    umin, umax = us.min(), us.max()
    vmax = max(vsd.max(), 1e-6)
    ox, oy = (slot % 2) * 0.5, (slot // 2) * 0.5
    for face_ in bm.faces:
        for loop in face_.loops:
            p = np.array(loop.vert.co[:])
            uu = ((p - a) @ axis - umin) / (umax - umin + 1e-9)
            vv = abs((p - a) @ perp) / vmax
            loop[uv].uv = (ox + 0.02 + uu * 0.46, oy + 0.02 + min(vv, 1) * 0.46)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    mod = obj.modifiers.new('thick', 'SOLIDIFY')
    mod.thickness = thickness
    mod.offset = 0
    return obj


def build_fins(sp, name):
    L, H = sp['len'], sp['H']
    fins = []
    th = max(0.0015, L * 0.006)

    def top_at(k, sign):
        hu, hl, w, cz = profile(sp, k)
        return cz + (hu * 0.9 if sign > 0 else -hl * 0.9)

    # 등지느러미 / 뒷지느러미: (k, 높이비율 × len)
    for slot, key, sign in ((0, 'dorsal', 1), (1, 'anal', -1)):
        pts = [(0.0, body_y(sp, k), top_at(k, sign) + sign * d * L) for k, d in sp[key]]
        fins.append(fin_object(f'{name}_{key}', pts, slot, th))
    # 꼬리: 꼬리자루 끝에서 (뒤로, 위아래) × len
    root_y = body_y(sp, 1) + L * 0.02
    tk = 1.0 if sp.get('shark') else 1.35
    pts = [(0.0, root_y - dy * L * tk, dz * L * tk) for dy, dz in sp['tail']]
    fins.append(fin_object(f'{name}_tail', pts, 2, th))
    # 가슴지느러미 좌우 + 배지느러미
    pk, plen, pspread = sp['pect']
    hu, hl, w, cz = profile(sp, pk)
    for s in (-1, 1):
        y0 = body_y(sp, pk)
        x0 = s * w * 0.9
        z0 = cz - hl * 0.25
        if sp.get('shark'):
            pts = [(x0, y0 + plen * 0.15, z0), (x0 + s * plen * 0.9, y0 - plen * 0.45, z0 - plen * 0.25),
                   (x0 + s * plen * 0.75, y0 - plen * 0.62, z0 - plen * 0.22), (x0, y0 - plen * 0.35, z0)]
        else:
            pts = [(x0, y0 + plen * 0.1, z0), (x0 + s * plen * pspread, y0 - plen * 0.5, z0 - plen * 0.1),
                   (x0 + s * plen * pspread * 0.6, y0 - plen * 0.95, z0 - plen * 0.15), (x0, y0 - plen * 0.3, z0)]
        fins.append(fin_object(f'{name}_pect{s}', pts, 3, th))
        kk = pk + 0.12
        hu2, hl2, w2, cz2 = profile(sp, kk)
        y1 = body_y(sp, kk)
        pl = plen * 0.55
        pts = [(s * w2 * 0.3, y1, cz2 - hl2 * 0.9), (s * (w2 * 0.3 + pl * 0.35), y1 - pl * 0.8, cz2 - hl2 * 0.9 - pl * 0.5),
               (s * w2 * 0.3, y1 - pl * 0.6, cz2 - hl2 * 0.9)]
        fins.append(fin_object(f'{name}_pelv{s}', pts, 3, th))
    return fins


def build_eyes(sp, name, mat_white, mat_black):
    objs = []
    k = sp['eyeK']
    hu, hl, w, cz = profile(sp, k)
    r = sp['H'] * sp['eye'] * 1.3
    y = body_y(sp, k)
    for s in (-1, 1):
        x = s * w * 0.78
        z = cz + hu * 0.28
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=r, location=(x, y, z))
        e = bpy.context.active_object
        e.scale = (0.55, 1, 1)
        e.data.materials.append(mat_white)
        objs.append(e)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=r * 0.62, location=(x + s * r * 0.3, y + r * 0.05, z))
        p = bpy.context.active_object
        p.scale = (0.5, 1, 1)
        p.data.materials.append(mat_black)
        objs.append(p)
    return objs


# ---------------------------------------------------------------- 질감·재질
def save_image(name, arr):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = np.clip(arr, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    path = os.path.join(TEX_TMP, f'{name}.png')
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    return img


def body_texture(sp, name):
    n = sp['tex']
    h, w = n, n
    V, U = np.mgrid[0:h, 0:w].astype(np.float32)
    U = (U + 0.5) / w
    K = (V + 0.5) / h
    up = -np.cos(2 * np.pi * U)
    side = np.sin(2 * np.pi * U)
    N = fbm(h, w, (6, 8), seed=hash(name) % 1000)
    col = sp['body'](U, K, up, side, N)
    # 비늘 결(아주 옅게) + 노이즈 얼룩 + 배 쪽 반사광
    scales = (np.sin(K * n * 0.45 + np.sin(U * n * 0.3) * 1.2) * np.sin(U * n * 0.42)) * 0.035
    col = col * (0.93 + 0.12 * N[..., None]) + scales[..., None]
    col = mix(col, col * 1.12, smooth(-1, -0.6, up) * 0.4)
    return save_image(f'{name}_body', col)


def fin_texture(sp, name):
    n = 256
    V, U = np.mgrid[0:n, 0:n].astype(np.float32)
    out = np.zeros((n, n, 3), np.float32)
    for slot in range(4):
        ox, oy = (slot % 2) * n // 2, (slot // 2) * n // 2
        uu = (U[oy:oy + n // 2, ox:ox + n // 2] - ox) / (n / 2)
        vv = (V[oy:oy + n // 2, ox:ox + n // 2] - oy) / (n / 2)
        uu = np.clip((uu - 0.04) / 0.92, 0, 1)
        vv = np.clip((vv - 0.04) / 0.92, 0, 1)
        col = sp['fin'](slot, uu, vv)
        if col.ndim == 1:
            col = np.broadcast_to(col, uu.shape + (3,))
        rays = (np.abs(np.sin(uu * np.pi * 16)) ** 6) * 0.18 * smooth(0.05, 0.3, vv)
        out[oy:oy + n // 2, ox:ox + n // 2] = col * (1 - rays[..., None])
    return save_image(f'{name}_fins', out)


def make_material(name, img=None, color=None, rough=0.45, metal=0.0, spec=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = spec
    if img is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    elif color is not None:
        bsdf.inputs['Base Color'].default_value = (*hexrgb(color), 1)
    return m


# ---------------------------------------------------------------- 조립·내보내기
def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(coll):
            coll.remove(item)


def apply_mods(obj):
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def build(species_id, sp):
    clear_scene()
    body = build_body(sp, f'{species_id}_body')
    if not sp.get('school'):
        sub = body.modifiers.new('sub', 'SUBSURF')
        sub.levels = sub.render_levels = 1
        apply_mods(body)
    for p in body.data.polygons:
        p.use_smooth = True
    body.data.materials.append(make_material(f'{species_id}_skin', body_texture(sp, species_id), rough=0.35 if not sp.get('shark') else 0.55, spec=0.6))

    fin_mat = make_material(f'{species_id}_fin', fin_texture(sp, species_id), rough=0.5)
    fins = build_fins(sp, species_id)
    for f in fins:
        apply_mods(f)
        f.data.materials.append(fin_mat)
        for p in f.data.polygons:
            p.use_smooth = True

    eye_w = make_material(f'{species_id}_iris', color=sp.get('iris', '#1b2433'), rough=0.15, spec=0.8)
    eye_b = make_material(f'{species_id}_pupil', color='#030405', rough=0.05, spec=1.0)
    eyes = build_eyes(sp, species_id, eye_w, eye_b)
    for e in eyes:
        bpy.context.view_layer.objects.active = e
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for p in e.data.polygons:
            p.use_smooth = True

    bpy.ops.object.select_all(action='DESELECT')
    for o in [body, *fins, *eyes]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body.name = species_id
    path = os.path.join(OUT, f'{species_id}.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='JPEG',
        export_jpeg_quality=88,
    )
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    print(f'[ocean-fish] {species_id}: {tris} tris, {os.path.getsize(path) // 1024} KB')


for sid, params in SPECIES.items():
    if ONLY and sid not in ONLY:
        continue
    build(sid, params)
