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
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
REPO = os.path.abspath(ARGS[0] if ARGS else '.')
ONLY = set(ARGS[1:])
OUT = os.path.join(REPO, 'src', 'assets', 'models', 'ocean')
TEX_TMP = os.path.join(os.environ.get('TEMP', '/tmp'), 'ocean-fish-tex')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TEX_TMP, exist_ok=True)

RNG = np.random.default_rng(7)

# 질감은 WebP(투명 지느러미 포함), 메시는 Draco 로 압축 (앱은 DRACOLoader 로 풂)
EXPORT_OPTS = dict(
    export_image_format='WEBP', export_image_quality=86,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12,
)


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
    'bluetang': dict(len=0.3, H=0.075, W=0.022, peak=0.38, ped=0.14, nose=0.8, belly=0.95, mouth=0.02, gapeK=0.045, eye=0.11, eyeK=0.13,
                     dorsal=[(0.18, 0), (0.25, 0.16), (0.55, 0.22), (0.8, 0.18), (0.88, 0)],
                     anal=[(0.45, 0), (0.52, 0.17), (0.78, 0.16), (0.87, 0)],
                     tail=[(0, -0.02), (0.18, 0.12), (0.14, 0.02), (0.14, -0.02), (0.18, -0.12), (0, 0.02)],
                     pect=(0.3, 0.07, 0.4), body=bluetang_body, fin=bluetang_fin, tex=512, iris='#1b2b4a'),
    'emperorangel': dict(len=0.38, H=0.12, W=0.03, peak=0.36, ped=0.16, nose=0.65, belly=1.0, mouth=0.01, gapeK=0.05, eye=0.08, eyeK=0.13,
                         dorsal=[(0.25, 0), (0.32, 0.12), (0.6, 0.2), (0.85, 0.24), (0.9, 0)],
                         anal=[(0.4, 0), (0.48, 0.12), (0.8, 0.2), (0.89, 0)],
                         tail=[(0, -0.02), (0.15, 0.09), (0.2, 0.0), (0.15, -0.09), (0, 0.02)],
                         pect=(0.3, 0.06, 0.45), body=angel_body, fin=angel_fin, tex=512, iris='#0d1530'),
    'butterfly': dict(len=0.2, H=0.065, W=0.012, peak=0.4, ped=0.18, nose=0.55, belly=1.0, mouth=0.012, gapeK=0.04, eye=0.1, eyeK=0.12,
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

# ---------------------------------------------------------------- 더 많은 종 (2차)
def C(h):
    return hexrgb(h)


def full(shape, col):
    return np.broadcast_to(col, shape + (3,)).astype(np.float32)


def fin_simple(base, edge=None, edge_at=0.8, rays=None):
    def f(slot, U, V):
        col = full(U.shape, C(base[slot] if isinstance(base, (list, tuple)) else base))
        if edge is not None:
            e = C(edge[slot] if isinstance(edge, (list, tuple)) else edge)
            col = mix(col, e, smooth(edge_at, edge_at + 0.08, V))
        return col
    return f


def scale_grid(K, U, nk, nu, width=0.12):
    fk = (K * nk + (np.floor(U * nu) % 2) * 0.5) % 1
    fu = (U * nu) % 1
    return (fk < width) | (np.abs(fu - 0.5) > 0.5 - width * 0.6)


def clown_body(U, K, up, side, N):
    col = full(K.shape, C('#f2640f'))
    col = mix(col, C('#ff8a2a'), smooth(-0.8, 0.2, -up) * 0.4)
    for c, wd in ((0.2, 0.055), (0.52, 0.06), (0.86, 0.04)):
        bend = c + up * 0.03 * (1 if c < 0.5 else -1)
        d = np.abs(K - bend)
        col = np.where((d < wd + 0.014)[..., None], C('#14110f'), col)
        col = np.where((d < wd)[..., None], C('#fbf8f2'), col)
    return col


def clown_fin(slot, U, V):
    col = full(U.shape, C('#f2640f'))
    col = mix(col, C('#fbf8f2'), smooth(0.78, 0.84, V) * (slot != 3))
    return mix(col, C('#14110f'), smooth(0.88, 0.93, V) * (slot != 3))


def parrot_body(U, K, up, side, N):
    col = mix(C('#1aa597'), C('#2ec4b0'), smooth(0.4, -0.6, up))
    col = np.where(scale_grid(K, U, 26, 44, 0.14)[..., None], mix(col, C('#f48cb8'), 0.75), col)
    col = mix(col, C('#8fe0cf'), smooth(0.16, 0.06, K))
    col = np.where((K < 0.045)[..., None], C('#e9efe6'), col)
    col = np.where(((np.abs(K - 0.09) < 0.006) & (up < 0.2))[..., None], C('#f48cb8'), col)
    return col


def parrot_fin(slot, U, V):
    col = full(U.shape, C('#18998c'))
    col = mix(col, C('#f48cb8'), (np.abs(V - 0.45) < 0.07) * 0.9)
    return mix(col, C('#2a6fd6'), smooth(0.82, 0.9, V))


def napoleon_body(U, K, up, side, N):
    col = mix(C('#2b7a70'), C('#3f9d8e'), smooth(0.4, -0.6, up))
    col = mix(col, C('#1d5b55'), (np.sin(K * 160) > 0.75) * 0.55)
    face = (K < 0.3)
    lines = np.sin(K * 70 + np.sin(up * 9) * 1.2) > 0.55
    col = np.where((face & lines)[..., None], C('#a3c25e'), col)
    col = np.where(((np.abs(K - 0.06) < 0.02) & (up < 0.1))[..., None], C('#d9c27a'), col)
    return col * (0.9 + 0.2 * N[..., None])


def moorish_body(U, K, up, side, N):
    col = full(K.shape, C('#f3f1e7'))
    b1 = (K - 0.25 + up * 0.04 > 0) & (K - 0.43 + up * 0.04 < 0)
    b2 = (K > 0.7) & (K < 0.86)
    col = np.where((((K > 0.45) & (K < 0.69)) & (up > -0.1))[..., None], C('#f6d21b'), col)
    col = np.where((b1 | b2)[..., None], C('#121216'), col)
    col = np.where(((K < 0.1) & (up > -0.2))[..., None], C('#f19a1c'), col)
    col = np.where((K < 0.035)[..., None], C('#121216'), col)
    return col


def moorish_fin(slot, U, V):
    if slot == 0:
        col = full(U.shape, C('#f3f1e7'))
        return np.where(((U > 0.15) & (U < 0.45))[..., None], C('#121216'), col)
    if slot == 2:
        return mix(full(U.shape, C('#121216')), C('#f3f1e7'), smooth(0.85, 0.92, V))
    if slot == 1:
        return mix(full(U.shape, C('#121216')), C('#f6d21b'), (U > 0.6) * 1.0)
    return full(U.shape, C('#f6d21b'))


def trigger_body(U, K, up, side, N):
    col = mix(C('#f2efe4'), C('#c9b48a'), smooth(-0.2, 0.5, up))
    wedge = (K > 0.34) & (K < 0.78) & (up < 0.25 - (K - 0.34) * 0.9) & (up > -0.55)
    col = np.where(wedge[..., None], C('#18181d'), col)
    for i, c in enumerate(('#2f6fd1', '#f3d23a', '#2f6fd1', '#18181d')):
        band = (np.abs(K - (0.14 + i * 0.025) - up * 0.04) < 0.009) & (up > -0.1)
        col = np.where(band[..., None], C(c), col)
    tri = (K > 0.8) & (np.abs(up) < 0.35 * (K - 0.8) / 0.2 + 0.05)
    col = np.where(tri[..., None], C('#18181d'), col)
    col = np.where((tri & (np.sin(up * 40) > 0.7))[..., None], C('#f2efe4'), col)
    col = np.where(((K < 0.06) & (up < 0) & (up > -0.3))[..., None], C('#f3a12a'), col)
    return col


def grouper_body(U, K, up, side, N):
    blot = fbm(K.shape[0], K.shape[1], (5, 9), seed=11)
    col = mix(C('#7a6a40'), C('#3c3322'), smooth(0.45, 0.65, blot))
    spots = np.sin(K * 120) * np.sin(U * 150) > 0.8
    col = np.where(spots[..., None], mix(col, C('#e8d690'), 0.7), col)
    return mix(col, C('#a89664'), smooth(-0.4, -0.9, up) * 0.6)


def grouper_fin(slot, U, V):
    col = full(U.shape, C('#b89a3a'))
    return np.where((np.sin(U * 50) * np.sin(V * 40) > 0.7)[..., None], C('#2c2516'), col)


def seabass_body(U, K, up, side, N):
    col = mix(C('#3a3a40'), C('#1f1f25'), smooth(-0.2, 0.6, up))
    blot = fbm(K.shape[0], K.shape[1], (6, 10), seed=21)
    col = np.where((blot > 0.62)[..., None], C('#101014'), col)
    return mix(col, C('#55565c'), smooth(-0.4, -0.9, up) * 0.5)


def silver_body(back, belly, mark=None):
    def f(U, K, up, side, N):
        col = mix(C(belly), C(back), smooth(-0.15, 0.45, up))
        col = mix(col, C('#ffffff'), smooth(-0.3, -0.9, up) * 0.35)
        if mark:
            col = mark(col, U, K, up, N)
        return col
    return f


def barracuda_mark(col, U, K, up, N):
    chev = (np.sin(K * 40 - np.abs(up) * 5) > 0.55) & (up > 0.05) & (K > 0.2) & (K < 0.9)
    col = np.where(chev[..., None], mix(col, C('#2c3640'), 0.75), col)
    return np.where(((N > 0.72) & (up < 0) & (K > 0.5))[..., None], C('#1b1f24'), col)


def trevally_mark(col, U, K, up, N):
    lateral = (K > 0.62) & (np.abs(up - 0.02 * np.sin(K * 20)) < 0.05)
    col = np.where(lateral[..., None], mix(col, C('#d9c45a'), 0.6), col)
    return np.where(((K < 0.12) & (up > 0.2))[..., None], C('#3a5a7a'), col)


def mackerel_mark(col, U, K, up, N):
    waves = (np.sin(K * 60 + np.sin(up * 14) * 1.6) > 0.45) & (up > 0.15)
    return np.where(waves[..., None], C('#14232c'), col)


def sardine_mark(col, U, K, up, N):
    dots = (np.abs(up - 0.1) < 0.06) & (np.sin(K * 70) > 0.75) & (K > 0.2) & (K < 0.55)
    return np.where(dots[..., None], C('#141a22'), col)


def rockfish_body(U, K, up, side, N):
    col = mix(C('#7a6450'), C('#3e3026'), smooth(-0.3, 0.6, up))
    bands = np.sin(K * 22 + N * 3) > 0.35
    col = np.where((bands & (up > -0.3))[..., None], mix(col, C('#2a1f19'), 0.6), col)
    return col * (0.9 + 0.2 * N[..., None])


def filefish_body(U, K, up, side, N):
    col = mix(C('#a49464'), C('#7e6f44'), smooth(-0.3, 0.6, up))
    blot = fbm(K.shape[0], K.shape[1], (6, 12), seed=31)
    col = np.where((blot > 0.6)[..., None], C('#5f5233'), col)
    return mix(col, C('#c9bd94'), smooth(-0.5, -0.95, up) * 0.6)


def sheephead_body(U, K, up, side, N):
    col = full(K.shape, C('#c7404f'))
    col = np.where((K < 0.27 + up * 0.03)[..., None], C('#1b1a1e'), col)
    col = np.where((K > 0.7 - up * 0.02)[..., None], C('#1b1a1e'), col)
    col = np.where(((K < 0.12) & (up < -0.35))[..., None], C('#f4f1ea'), col)
    return col * (0.92 + 0.16 * N[..., None])


def garibaldi_body(U, K, up, side, N):
    col = mix(C('#ff7a00'), C('#ff9a1e'), smooth(0.2, -0.8, up))
    return col * (0.95 + 0.1 * N[..., None])


def kobudai_body(U, K, up, side, N):
    col = mix(C('#c8706a'), C('#a8504e'), smooth(-0.2, 0.6, up))
    col = mix(col, C('#e8c9c0'), smooth(-0.3, -0.8, up) * 0.6)
    col = np.where(((K < 0.22) & (np.abs(up + 0.35) < 0.05))[..., None], C('#f6eee6'), col)
    return col * (0.93 + 0.14 * N[..., None])


def leopard_body(U, K, up, side, N):
    col = mix(C('#f0ece3'), C('#9a8e78'), smooth(-0.45, -0.15, up))
    saddle = (np.sin(K * 3.1415 * 11) > 0.55) & (up > 0.35) & (K > 0.1)
    col = np.where(saddle[..., None], C('#2c2620'), col)
    spots = (np.sin(K * 110 + up * 3) * np.sin(U * 130) > 0.8) & (up > -0.2) & ~saddle
    return np.where(spots[..., None], C('#3a3128'), col)


def hammer_body(U, K, up, side, N):
    col = mix(C('#eef2f5'), mix(C('#7d8a98'), C('#5a6b7d'), smooth(0.3, 0.9, up)), smooth(-0.45, -0.1, up))
    return col * (0.93 + 0.14 * N[..., None])


def damsel_body(U, K, up, side, N):
    col = mix(C('#6b6e6a'), C('#3a3f45'), smooth(-0.2, 0.6, up))
    col = np.where(((K > 0.6) & (K < 0.72) & (up > 0.4))[..., None], C('#e9ecef'), col)
    return col


def anthias_body(U, K, up, side, N):
    col = mix(C('#ff9a4a'), C('#ff6a3a'), smooth(-0.4, 0.6, up))
    stripe = (K < 0.3) & (np.abs(up - (-0.1 - K * 0.6)) < 0.04)
    return np.where(stripe[..., None], C('#b58ae6'), col)


TAIL_FORK = [(0, -0.02), (0.2, 0.14), (0.12, 0.02), (0.12, -0.02), (0.2, -0.14), (0, 0.02)]
TAIL_ROUND = [(0, -0.02), (0.12, 0.07), (0.16, 0.03), (0.17, -0.02), (0.13, -0.07), (0, 0.02)]
TAIL_SQUARE = [(0, -0.02), (0.15, 0.09), (0.17, 0.0), (0.15, -0.09), (0, 0.02)]
LOW = dict(ring=14, stations=16, cuts=0, eyeseg=(8, 6), school=True, tex=128)

SPECIES.update({
    'clownfish': dict(len=0.2, H=0.05, W=0.024, peak=0.38, ped=0.22, nose=0.9, belly=1.0, mouth=0.0, gapeK=0.06, eye=0.14, eyeK=0.12,
                      dorsal=[(0.25, 0), (0.3, 0.1), (0.42, 0.07), (0.5, 0.12), (0.78, 0.1), (0.84, 0)],
                      anal=[(0.55, 0), (0.6, 0.09), (0.8, 0.08), (0.84, 0)], tail=TAIL_ROUND, pect=(0.3, 0.035, 0.5),
                      body=clown_body, fin=clown_fin, tex=256, school=True, iris='#2a1606'),
    'parrotfish': dict(len=0.65, H=0.12, W=0.06, peak=0.4, ped=0.2, nose=0.9, belly=0.95, mouth=0.0, eye=0.08, eyeK=0.11,
                       dorsal=[(0.2, 0), (0.25, 0.07), (0.8, 0.07), (0.84, 0)], anal=[(0.6, 0), (0.64, 0.07), (0.82, 0.06), (0.85, 0)],
                       tail=[(0, -0.02), (0.17, 0.11), (0.13, 0.0), (0.17, -0.11), (0, 0.02)], pect=(0.3, 0.07, 0.4),
                       body=parrot_body, fin=parrot_fin, tex=512, school=True, iris='#6a3a10'),
    'napoleon': dict(len=1.4, H=0.27, W=0.13, peak=0.38, ped=0.22, nose=0.7, belly=0.95, mouth=0.02, hump=0.35, eye=0.05, eyeK=0.11,
                     dorsal=[(0.3, 0), (0.34, 0.06), (0.78, 0.08), (0.86, 0.12), (0.9, 0)], anal=[(0.6, 0), (0.64, 0.07), (0.84, 0.1), (0.88, 0)],
                     tail=TAIL_ROUND, pect=(0.3, 0.14, 0.5), body=napoleon_body,
                     fin=fin_simple('#2f8577', '#c9cf66', 0.82), tex=1024, iris='#c4a23a'),
    'moorishidol': dict(len=0.22, H=0.085, W=0.012, peak=0.42, ped=0.18, nose=0.4, belly=1.0, mouth=0.01, gapeK=0.04, eye=0.09, eyeK=0.16,
                        dorsal=[(0.3, 0), (0.34, 0.3), (0.38, 0.7), (0.43, 1.05), (0.47, 1.1), (0.46, 0.95), (0.43, 0.5), (0.6, 0.18), (0.82, 0.1), (0.86, 0)],
                        anal=[(0.4, 0), (0.48, 0.3), (0.62, 0.2), (0.85, 0.08), (0.87, 0)], tail=TAIL_SQUARE, pect=(0.32, 0.03, 0.4),
                        body=moorish_body, fin=moorish_fin, tex=256, school=True, iris='#121216'),
    'triggerfish': dict(len=0.3, H=0.08, W=0.03, peak=0.45, ped=0.18, nose=0.55, belly=1.0, mouth=0.0, gapeK=0.055, eye=0.08, eyeK=0.2,
                        dorsal=[(0.5, 0), (0.55, 0.12), (0.8, 0.07), (0.85, 0)], anal=[(0.52, 0), (0.57, 0.11), (0.8, 0.07), (0.85, 0)],
                        tail=TAIL_SQUARE, pect=(0.33, 0.03, 0.4), body=trigger_body,
                        fin=fin_simple(['#e9e4d2', '#e9e4d2', '#c9b48a', '#e9e4d2']), tex=512, iris='#1b1b20'),
    'grouper': dict(len=1.8, H=0.3, W=0.22, peak=0.36, ped=0.24, nose=0.75, belly=0.95, mouth=0.025, gapeK=0.115, gapeDepth=0.5, eye=0.05, eyeK=0.11,
                    dorsal=[(0.25, 0), (0.3, 0.06), (0.55, 0.05), (0.62, 0.09), (0.82, 0.08), (0.86, 0)],
                    anal=[(0.62, 0), (0.66, 0.08), (0.82, 0.07), (0.85, 0)], tail=TAIL_ROUND, pect=(0.3, 0.2, 0.5),
                    body=grouper_body, fin=grouper_fin, tex=1024, iris='#c9a23a', rough=0.55),
    'seabass': dict(len=1.8, H=0.3, W=0.22, peak=0.36, ped=0.24, nose=0.75, belly=0.95, mouth=0.025, eye=0.045, eyeK=0.11,
                    dorsal=[(0.25, 0), (0.3, 0.09), (0.5, 0.06), (0.56, 0.08), (0.82, 0.07), (0.86, 0)],
                    anal=[(0.62, 0), (0.66, 0.08), (0.82, 0.07), (0.85, 0)], tail=TAIL_SQUARE, pect=(0.3, 0.2, 0.5),
                    body=seabass_body, fin=fin_simple('#26262c'), tex=1024, iris='#1a1a1a', rough=0.55),
    'barracuda': dict(len=0.95, H=0.055, W=0.045, peak=0.45, ped=0.28, nose=0.35, belly=1.0, mouth=-0.01, eye=0.12, eyeK=0.09,
                      dorsal=[(0.4, 0), (0.43, 0.06), (0.47, 0.0)], anal=[(0.68, 0), (0.7, 0.04), (0.74, 0)], tail=TAIL_FORK,
                      pect=(0.27, 0.05, 0.4), body=silver_body('#5d6b78', '#d2dae0', barracuda_mark),
                      fin=fin_simple('#5d6b78', '#20262c', 0.7), tex=256, school=True, ring=24, stations=30, eyeseg=(10, 8), cuts=1, tailk=0.8, metal=0.55, rough=0.28, iris='#d8c67a'),
    'trevally': dict(len=0.6, H=0.12, W=0.04, peak=0.38, ped=0.12, nose=0.7, belly=1.0, mouth=0.0, eye=0.1, eyeK=0.11,
                     dorsal=[(0.38, 0), (0.42, 0.14), (0.5, 0.07), (0.8, 0.04), (0.84, 0)], anal=[(0.55, 0), (0.58, 0.1), (0.8, 0.04), (0.84, 0)],
                     tail=TAIL_FORK, pect=(0.3, 0.1, 0.3), body=silver_body('#3b5f7a', '#dce4ea', trevally_mark),
                     fin=fin_simple('#3a6fb0', '#9fc4ef', 0.85), tex=256, school=True, ring=24, stations=30, eyeseg=(10, 8), cuts=1, metal=0.6, rough=0.25, iris='#1b1f24'),
    'rockfish': dict(len=0.28, H=0.05, W=0.028, peak=0.36, ped=0.22, nose=0.7, belly=1.0, mouth=0.012, eye=0.18, eyeK=0.11,
                     dorsal=[(0.25, 0), (0.3, 0.1), (0.5, 0.05), (0.56, 0.08), (0.8, 0.07), (0.84, 0)],
                     anal=[(0.6, 0), (0.63, 0.07), (0.8, 0.06), (0.83, 0)], tail=TAIL_SQUARE, pect=(0.3, 0.05, 0.5),
                     body=rockfish_body, fin=fin_simple('#4a3a2c', '#2a1f19', 0.8), tex=256, school=True, iris='#c9a227'),
    'filefish': dict(len=0.32, H=0.09, W=0.014, peak=0.45, ped=0.2, nose=0.5, belly=1.0, mouth=0.012, gapeK=0.045, eye=0.08, eyeK=0.18,
                     dorsal=[(0.22, 0), (0.24, 0.14), (0.27, 0.0), (0.5, 0), (0.55, 0.06), (0.82, 0.06), (0.86, 0)],
                     anal=[(0.5, 0), (0.55, 0.06), (0.82, 0.06), (0.86, 0)], tail=TAIL_ROUND, pect=(0.32, 0.025, 0.4),
                     body=filefish_body, fin=fin_simple('#8f8050', '#5f5233', 0.85), tex=256, school=True, iris='#1a1a14'),
    'sheephead': dict(len=0.7, H=0.13, W=0.06, peak=0.36, ped=0.22, nose=0.75, belly=0.95, mouth=0.01, hump=0.15, eye=0.07, eyeK=0.11,
                      dorsal=[(0.25, 0), (0.3, 0.07), (0.82, 0.07), (0.86, 0)], anal=[(0.58, 0), (0.62, 0.07), (0.82, 0.06), (0.85, 0)],
                      tail=TAIL_SQUARE, pect=(0.3, 0.07, 0.4), body=sheephead_body,
                      fin=fin_simple(['#1b1a1e', '#1b1a1e', '#1b1a1e', '#c7404f']), tex=512, iris='#b0201a'),
    'garibaldi': dict(len=0.32, H=0.075, W=0.028, peak=0.38, ped=0.2, nose=0.85, belly=1.0, mouth=0.0, eye=0.11, eyeK=0.12,
                      dorsal=[(0.25, 0), (0.3, 0.08), (0.8, 0.1), (0.85, 0)], anal=[(0.58, 0), (0.62, 0.08), (0.82, 0.08), (0.85, 0)],
                      tail=TAIL_ROUND, pect=(0.3, 0.05, 0.4), body=garibaldi_body, fin=fin_simple('#ff8a10', '#ffb04a', 0.85),
                      tex=256, iris='#0e1a3a'),
    'kobudai': dict(len=0.95, H=0.17, W=0.08, peak=0.36, ped=0.22, nose=0.8, belly=0.95, mouth=0.015, hump=0.9, eye=0.06, eyeK=0.13,
                    dorsal=[(0.3, 0), (0.34, 0.06), (0.82, 0.07), (0.86, 0)], anal=[(0.6, 0), (0.64, 0.07), (0.82, 0.07), (0.85, 0)],
                    tail=TAIL_ROUND, pect=(0.3, 0.09, 0.45), body=kobudai_body, fin=fin_simple('#b0584f', '#6a2a28', 0.82),
                    tex=512, iris='#2a1414'),
    'leopardshark': dict(len=1.5, H=0.095, W=0.09, peak=0.32, ped=0.16, nose=1.2, belly=0.8, mouth=-0.02, eye=0.08, eyeK=0.09,
                         dorsal=[(0.34, 0), (0.4, 0.12), (0.45, 0.1), (0.47, 0.0)], anal=[(0.66, 0), (0.68, 0.05), (0.71, 0)],
                         tail=[(0, -0.01), (0.22, 0.12), (0.2, 0.08), (0.07, 0.01), (0.1, -0.05), (0.0, -0.02)],
                         pect=(0.26, 0.16, 0.9), body=leopard_body, fin=fin_simple('#8a7e68', '#3a3128', 0.85), tex=512,
                         iris='#3a3020', shark=True),
    'hammerhead': dict(len=2.6, H=0.17, W=0.14, peak=0.33, ped=0.15, nose=1.3, belly=0.8, mouth=-0.02, eye=0.05, eyeK=0.035,
                       hammer=0.3, dorsal=[(0.3, 0), (0.37, 0.26), (0.42, 0.24), (0.45, 0.0)], anal=[(0.68, 0), (0.7, 0.05), (0.73, 0)],
                       tail=[(0, -0.01), (0.22, 0.27), (0.2, 0.22), (0.07, 0.02), (0.12, -0.1), (0.0, -0.02)],
                       pect=(0.27, 0.3, 0.85), body=hammer_body, fin=fin_simple('#6f7f90'), tex=512, iris='#101418', shark=True,
                       school=True),
    'damsel': dict(len=0.15, H=0.04, W=0.018, peak=0.38, ped=0.2, nose=0.85, belly=1.0, mouth=0.0, eye=0.14, eyeK=0.12,
                   dorsal=[(0.25, 0), (0.3, 0.07), (0.8, 0.08), (0.85, 0)], anal=[(0.58, 0), (0.62, 0.07), (0.82, 0.06), (0.85, 0)],
                   tail=TAIL_FORK, pect=(0.3, 0.03, 0.4), body=damsel_body, fin=fin_simple('#3a3f45'), iris='#1a1a1a', **LOW),
    'anthias': dict(len=0.11, H=0.026, W=0.012, peak=0.4, ped=0.2, nose=0.8, belly=1.0, mouth=0.0, eye=0.16, eyeK=0.12,
                    dorsal=[(0.25, 0), (0.28, 0.18), (0.32, 0.08), (0.8, 0.08), (0.85, 0)], anal=[(0.58, 0), (0.62, 0.07), (0.82, 0.06), (0.85, 0)],
                    tail=[(0, -0.02), (0.3, 0.16), (0.14, 0.03), (0.14, -0.03), (0.3, -0.16), (0, 0.02)], pect=(0.3, 0.02, 0.4),
                    body=anthias_body, fin=fin_simple('#ff7a4a', '#ff4a7a', 0.7), iris='#4a1a40', **LOW),
    'mackerel': dict(len=0.35, H=0.04, W=0.032, peak=0.42, ped=0.22, nose=0.45, belly=1.0, mouth=0.0, eye=0.16, eyeK=0.09,
                     dorsal=[(0.3, 0), (0.33, 0.07), (0.4, 0.0)], anal=[(0.62, 0), (0.64, 0.04), (0.7, 0)], tail=TAIL_FORK,
                     pect=(0.27, 0.03, 0.35), body=silver_body('#2f6a6e', '#e4ebee', mackerel_mark), fin=fin_simple('#3a5a5e'), tailk=0.95,
                     metal=0.5, rough=0.3, iris='#141414', **LOW),
    'sardine': dict(len=0.2, H=0.022, W=0.014, peak=0.42, ped=0.22, nose=0.45, belly=1.0, mouth=0.0, eye=0.2, eyeK=0.09,
                    dorsal=[(0.4, 0), (0.44, 0.06), (0.52, 0.0)], anal=[(0.66, 0), (0.68, 0.03), (0.74, 0)], tail=TAIL_FORK,
                    pect=(0.27, 0.02, 0.35), body=silver_body('#2a5a8a', '#e8eef2', sardine_mark), fin=fin_simple('#9fb3c4'), tailk=0.95,
                    metal=0.6, rough=0.25, iris='#141414', **LOW),
})


# ---------------------------------------------------------------- 3차: 쏠배감펭·거북복·가시복·개복치
def lion_body(U, K, up, side, N):
    col = full(K.shape, C('#f7e8de'))
    band = np.sin(K * 3.1415 * 15 + up * 1.2 + N * 0.8) > 0.05
    col = np.where(band[..., None], mix(C('#9c2a1e'), C('#6e1a12'), smooth(0, 1, up) * 0.6), col)
    thin = np.abs(np.sin(K * 3.1415 * 15 + up * 1.2 + N * 0.8 + 1.57)) < 0.12
    col = np.where((thin & ~band)[..., None], C('#d88a74'), col)
    return mix(col, C('#fff6ee'), smooth(-0.5, -0.95, up) * 0.5)


def lion_fin(slot, U, V):
    col = full(U.shape, C('#f6e2d6'))
    bands = np.sin(V * 34 + U * 4) > 0.35
    col = np.where(bands[..., None], C('#a3301f'), col)
    if slot == 2:
        dots = np.sin(U * 60) * np.sin(V * 50) > 0.6
        col = np.where(dots[..., None], C('#7a2418'), full(U.shape, C('#f3e3d8')))
    return col


def box_body(U, K, up, side, N):
    col = mix(C('#f6d21b'), C('#e9b80c'), smooth(-0.3, 0.8, up) * 0.5)
    dots = ((np.sin(K * 42) * np.sin(U * 56 + 0.6) > 0.86) | (np.sin(K * 42 + 1.6) * np.sin(U * 56 + 2.2) > 0.9))
    col = np.where(dots[..., None], C('#15151a'), col)
    return col * (0.95 + 0.1 * N[..., None])


def puffer_body(U, K, up, side, N):
    col = mix(C('#b9a675'), C('#8f7d4f'), smooth(-0.2, 0.7, up))
    spots = (np.sin(K * 70) * np.sin(U * 90) > 0.55) & (up > -0.3)
    col = np.where(spots[..., None], C('#3d3423'), col)
    col = mix(col, C('#f2eee2'), smooth(-0.25, -0.6, up))
    return col * (0.92 + 0.16 * N[..., None])


def sunfish_body(U, K, up, side, N):
    col = mix(C('#d8dde2'), mix(C('#9aa3ad'), C('#7b8590'), smooth(0.2, 0.9, up)), smooth(-0.6, -0.1, up))
    blot = fbm(K.shape[0], K.shape[1], (5, 9), seed=41)
    col = np.where((blot > 0.62)[..., None], mix(col, C('#e8ecef'), 0.5), col)
    return col * (0.9 + 0.2 * N[..., None])


SPECIES.update({
    'lionfish': dict(len=0.36, H=0.068, W=0.04, peak=0.36, ped=0.2, nose=0.75, belly=1.0, mouth=0.01, eye=0.16, eyeK=0.12,
                     dorsal=[(0.14, 0), (0.15, 0.48), (0.17, 0.02), (0.21, 0.55), (0.23, 0.02), (0.27, 0.5), (0.29, 0.02), (0.33, 0.44),
                             (0.35, 0.02), (0.4, 0.36), (0.42, 0.02), (0.47, 0.25), (0.49, 0.02), (0.56, 0.17), (0.8, 0.14), (0.86, 0)],
                     anal=[(0.6, 0), (0.64, 0.12), (0.82, 0.1), (0.86, 0)], tail=TAIL_ROUND, pect=(0.3, 0.2, 1.0),
                     body=lion_body, fin=lion_fin, tex=512, iris='#7a1a10'),
    'boxfish': dict(len=0.24, H=0.05, W=0.052, peak=0.5, ped=0.3, nose=1.2, belly=1.0, mouth=-0.02, gapeK=0.035, eye=0.16, eyeK=0.18, nexp=5.0,
                    dorsal=[(0.7, 0), (0.73, 0.06), (0.78, 0.05), (0.8, 0)], anal=[(0.7, 0), (0.73, 0.05), (0.78, 0.04), (0.8, 0)],
                    tail=TAIL_ROUND, pect=(0.33, 0.03, 0.5), body=box_body, fin=fin_simple('#f2c814', '#d9a90a', 0.85),
                    tex=256, iris='#1a1a10'),
    'puffer': dict(len=0.55, H=0.15, W=0.16, peak=0.42, ped=0.18, nose=1.4, belly=1.0, mouth=0.0, gapeK=0.05, eye=0.13, eyeK=0.17,
                   dorsal=[(0.74, 0), (0.77, 0.06), (0.82, 0.05), (0.84, 0)], anal=[(0.74, 0), (0.77, 0.05), (0.82, 0.04), (0.84, 0)],
                   tail=TAIL_ROUND, pect=(0.36, 0.06, 0.5), body=puffer_body, fin=fin_simple('#a89665', '#6f6040', 0.85),
                   tex=512, iris='#20402a', spines=90, spineLen=0.07),
    'sunfish': dict(len=1.9, H=0.62, W=0.17, peak=0.42, ped=0.58, nose=0.9, belly=1.0, mouth=0.0, gapeK=0.04, eye=0.06, eyeK=0.12,
                    dorsal=[(0.62, 0), (0.7, 0.55), (0.8, 0.52), (0.86, 0)], anal=[(0.62, 0), (0.7, 0.5), (0.8, 0.48), (0.86, 0)],
                    tail=[(0, -0.36), (0.05, -0.38), (0.08, -0.25), (0.1, -0.1), (0.1, 0.1), (0.08, 0.25), (0.05, 0.38), (0, 0.36)],
                    tailk=1.0, pect=(0.32, 0.12, 0.4), body=sunfish_body, fin=fin_simple('#8f99a3', '#c9d0d6', 0.9),
                    tex=1024, iris='#1a1f24', rough=0.7, stiff=True),
})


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
    if sp.get('hump'):
        hu *= 1 + sp['hump'] * math.exp(-((k - 0.16) / 0.09) ** 2)
    hl = sp['H'] * env * sp['belly']
    w = sp['W'] * max(wenv, 0.0)
    cz = sp['mouth'] * sp['len'] * (1 - min(1, k / p)) ** 2
    return hu, hl, w, cz


def body_y(sp, k):
    L = sp['len']
    return L / 2 - k * L * BODY_FRAC


MOUTH_UP = -0.05  # 입선 높이 (단면 둘레의 up = sin(각도))


def has_mouth(sp):
    return not sp.get('shark') and not sp.get('nomouth') and sp.get('ring', 40) >= 24


def gape_k(sp):
    # 입꼬리 자리: 코끝에서 눈 앞까지 (종마다 gapeK 로 조절)
    return sp.get('gapeK', sp['eyeK'] * 0.62)


def ring_angle(j, RING, warp):
    # 옆구리(입선 높이)에 꼭짓점을 촘촘히 → 입 홈이 또렷하게. 등·배 쪽은 성글게
    th = -math.pi / 2 + 2 * math.pi * j / RING
    return th - warp * math.sin(2 * (th + math.pi / 2)) * 0.5 if warp else th


def build_body(sp, name):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rings = []
    n_exp = sp.get('nexp', 2.3)
    RING = sp.get('ring', 40)
    STATIONS = sp.get('stations', 56)
    mouth = has_mouth(sp)
    warp = 0.5 if mouth else 0.0
    mk = gape_k(sp)
    depth = sp.get('gapeDepth', 0.5)
    U = [(ring_angle(j, RING, warp) + math.pi / 2) / (2 * math.pi) for j in range(RING)] + [1.0]
    for s in range(1, STATIONS + 1):
        k = s / STATIONS
        hu, hl, w, cz = profile(sp, k)
        y = body_y(sp, k)
        ring = []
        t = max(0.0, 1 - k / mk) if mouth else 0.0
        for j in range(RING):
            a = ring_angle(j, RING, warp)
            c, sn = math.cos(a), math.sin(a)
            x = w * math.copysign(abs(c) ** (2 / n_exp), c)
            z = cz + (hu if sn > 0 else hl) * math.copysign(abs(sn) ** (2 / n_exp), sn)
            if t > 0:
                # 입 홈: 코끝에서 입꼬리까지 옆구리를 안쪽으로 파고, 홈 위아래는 입술처럼 살짝 도톰
                d = sn - MOUTH_UP
                tt = t ** 0.55
                g = math.exp(-(d / 0.09) ** 2)
                lip = math.exp(-((abs(d) - 0.17) / 0.07) ** 2)
                x *= 1 - depth * g * tt + 0.07 * lip * tt
                zm = cz + (hu if MOUTH_UP > 0 else hl) * math.copysign(abs(MOUTH_UP) ** (2 / n_exp), MOUTH_UP)
                z += (zm - z) * 0.25 * g * tt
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
            u0, u1 = U[j], U[j + 1]
            face([r0[j], r0[j2], r1[j2], r1[j]], [(u0, k0), (u1, k0), (u1, k1), (u0, k1)])
    k0, r0 = rings[0]
    for j in range(RING):
        j2 = (j + 1) % RING
        face([nose, r0[j2], r0[j]], [((U[j] + U[j + 1]) / 2, 0), (U[j + 1], k0), (U[j], k0)])
    k1, r1 = rings[-1]
    for j in range(RING):
        j2 = (j + 1) % RING
        face([r1[j], r1[j2], tail_pt], [(U[j], k1), (U[j + 1], k1), ((U[j] + U[j + 1]) / 2, 1)])
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------- 지느러미
def fin_object(name, pts3d, slot, thickness, cuts=2):
    """평면 다각형(3D 점) → 얇은 지느러미. UV 는 2x2 아틀라스의 slot 칸."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    vs = [bm.verts.new(p) for p in pts3d]
    f = bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=[f], quad_method='BEAUTY', ngon_method='BEAUTY')
    if cuts:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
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


def resample(P, n, smooth_=True):
    """점들을 지나는 매끈한 곡선(Catmull-Rom)을 길이 기준으로 n 개로 다시 나눔."""
    P = np.asarray(P, dtype=np.float64)
    if smooth_ and len(P) >= 3:
        ext = np.vstack([P[0] * 2 - P[1], P, P[-1] * 2 - P[-2]])
        dense = []
        for i in range(1, len(ext) - 2):
            p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
            for t in np.linspace(0, 1, 16, endpoint=False):
                t2, t3 = t * t, t * t * t
                dense.append(0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
        dense.append(P[-1])
        P = np.array(dense)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    acc = np.concatenate([[0], np.cumsum(seg)])
    target = np.linspace(0, acc[-1], n)
    return np.stack([np.interp(target, acc, P[:, d]) for d in range(3)], axis=1)


def fin_sheet(name, pts3d, slot, sp, root_fix=None, pleat=1.0, curl=0.0, fan=0.5, smooth_=True):
    """한 장짜리 얇은 지느러미막: 뿌리(첫 점~마지막 점)에서 가장자리로 지느러미살이 뻗고,
    살 사이가 살짝 접혀(주름) 빛을 받음. UV 는 2x2 아틀라스의 slot 칸 (U 살 순서, V 뿌리 0 → 끝 1)."""
    cuts = sp.get('cuts', 2)
    ns, nt = (12, 2) if cuts == 0 else (24, 4) if cuts == 1 else (44, 7)
    P = np.asarray(pts3d, dtype=np.float64)
    a, b = P[0], P[-1]
    E = resample(P, ns, smooth_)
    rootv = b - a
    rl = np.linalg.norm(rootv) + 1e-9
    proj = np.clip(((E - a) @ rootv) / rl / rl, 0, 1)
    proj = np.maximum.accumulate(proj)
    sarc = np.linspace(0, 1, ns)
    rs = proj * (1 - fan) + sarc * fan
    R = a[None, :] + rs[:, None] * rootv[None, :]
    if root_fix is not None:
        R = np.array([root_fix(r) for r in R])
    # 지느러미 면의 법선 (점들에 맞는 평면)
    c = P - P.mean(axis=0)
    nrm = np.linalg.svd(c)[2][-1]
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    grid = []
    for i in range(ns):
        ray = E[i] - R[i]
        ln = np.linalg.norm(ray)
        row = []
        for j in range(nt + 1):
            t = j / nt
            p = R[i] + ray * t
            # 살 사이 주름(살마다 한 번 접힘) + 끝으로 갈수록 살짝 휨
            p = p + nrm * (math.sin(i / (ns - 1) * math.pi * (ns - 1) / 2) * 0.035 * pleat * ln * t ** 0.8
                           + curl * ln * t * t * 0.12)
            row.append(bm.verts.new(p))
        grid.append(row)
    ox, oy = (slot % 2) * 0.5, (slot // 2) * 0.5
    for i in range(ns - 1):
        for j in range(nt):
            vs = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
            try:
                f = bm.faces.new(vs)
            except ValueError:
                continue
            for loop, (ii, jj) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                loop[uv].uv = (ox + 0.02 + ii / (ns - 1) * 0.46, oy + 0.02 + jj / nt * 0.46)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def build_fins(sp, name):
    """지느러미: 상어는 빳빳하고 불투명, 나머지는 얇은 막 + 지느러미살."""
    L = sp['len']
    shark = bool(sp.get('shark'))
    pl = 0.0 if shark or sp.get('stiff') else 1.0
    fins = []

    def k_of(y):
        return min(1.0, max(0.0, (L / 2 - y) / (L * BODY_FRAC)))

    def top_at(k, sign):
        hu, hl, w, cz = profile(sp, k)
        return cz + (hu * 0.86 if sign > 0 else -hl * 0.86)

    for slot, key, sign in ((0, 'dorsal', 1), (1, 'anal', -1)):
        pts = [(0.0, body_y(sp, k), top_at(k, sign) + sign * d * L) for k, d in sp[key]]
        fix = (lambda sg: (lambda r: np.array([0.0, r[1], top_at(k_of(r[1]), sg)])))(sign)
        fins.append(fin_sheet(f'{name}_{key}', pts, slot, sp, root_fix=fix, pleat=pl * (0.6 if key == 'anal' else 1),
                              fan=0.15, smooth_=sp.get('finSmooth', True)))
    root_y = body_y(sp, 1) + L * 0.02
    tk = sp.get('tailk', 1.0 if shark else 1.35)
    pts = [(0.0, root_y - dy * L * tk, dz * L * tk) for dy, dz in sp['tail']]
    fins.append(fin_sheet(f'{name}_tail', pts, 2, sp, pleat=pl * 0.8, fan=1.0))
    pk, plen, pspread = sp['pect']
    if not shark:
        plen *= 1.3  # 가슴지느러미가 너무 작아 안 보였음
    hu, hl, w, cz = profile(sp, pk)
    for s in (-1, 1):
        y0 = body_y(sp, pk)
        x0 = s * w * 0.88
        z0 = cz - hl * 0.25
        if shark:
            pts = [(x0, y0 + plen * 0.15, z0), (x0 + s * plen * 0.9, y0 - plen * 0.45, z0 - plen * 0.25),
                   (x0 + s * plen * 0.75, y0 - plen * 0.62, z0 - plen * 0.22), (x0, y0 - plen * 0.35, z0)]
        else:
            # 몸에 붙은 뿌리는 세로로 짧게, 끝은 뒤로 부채꼴
            pts = [(x0, y0 + plen * 0.05, z0 + plen * 0.12), (x0 + s * plen * pspread * 0.55, y0 - plen * 0.45, z0 + plen * 0.05),
                   (x0 + s * plen * pspread, y0 - plen * 0.85, z0 - plen * 0.08), (x0 + s * plen * pspread * 0.6, y0 - plen * 0.75, z0 - plen * 0.2),
                   (x0, y0 - plen * 0.1, z0 - plen * 0.1)]
        fins.append(fin_sheet(f'{name}_pect{s}', pts, 3, sp, pleat=pl * 0.7, curl=s * 0.0, fan=1.0))
        kk = pk + 0.12
        hu2, hl2, w2, cz2 = profile(sp, kk)
        y1 = body_y(sp, kk)
        pv = plen * 0.55
        pts = [(s * w2 * 0.3, y1, cz2 - hl2 * 0.9), (s * (w2 * 0.3 + pv * 0.35), y1 - pv * 0.8, cz2 - hl2 * 0.9 - pv * 0.5),
               (s * w2 * 0.3, y1 - pv * 0.6, cz2 - hl2 * 0.9)]
        fins.append(fin_sheet(f'{name}_pelv{s}', pts, 3, sp, pleat=pl * 0.5, fan=1.0))
    return fins


def build_fins_old(sp, name):
    L, H = sp['len'], sp['H']
    fins = []
    th = max(0.0015, L * 0.006)

    def top_at(k, sign):
        hu, hl, w, cz = profile(sp, k)
        return cz + (hu * 0.9 if sign > 0 else -hl * 0.9)

    # 등지느러미 / 뒷지느러미: (k, 높이비율 × len)
    for slot, key, sign in ((0, 'dorsal', 1), (1, 'anal', -1)):
        pts = [(0.0, body_y(sp, k), top_at(k, sign) + sign * d * L) for k, d in sp[key]]
        fins.append(fin_object(f'{name}_{key}', pts, slot, th, sp.get('cuts', 2)))
    # 꼬리: 꼬리자루 끝에서 (뒤로, 위아래) × len
    root_y = body_y(sp, 1) + L * 0.02
    tk = sp.get('tailk', 1.0 if sp.get('shark') else 1.35)
    pts = [(0.0, root_y - dy * L * tk, dz * L * tk) for dy, dz in sp['tail']]
    fins.append(fin_object(f'{name}_tail', pts, 2, th, sp.get('cuts', 2)))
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
        fins.append(fin_object(f'{name}_pect{s}', pts, 3, th, sp.get('cuts', 2)))
        kk = pk + 0.12
        hu2, hl2, w2, cz2 = profile(sp, kk)
        y1 = body_y(sp, kk)
        pl = plen * 0.55
        pts = [(s * w2 * 0.3, y1, cz2 - hl2 * 0.9), (s * (w2 * 0.3 + pl * 0.35), y1 - pl * 0.8, cz2 - hl2 * 0.9 - pl * 0.5),
               (s * w2 * 0.3, y1 - pl * 0.6, cz2 - hl2 * 0.9)]
        fins.append(fin_object(f'{name}_pelv{s}', pts, 3, th, sp.get('cuts', 2)))
    return fins


def build_eyes(sp, name, mat_white, mat_black):
    objs = []
    k = sp['eyeK']
    hu, hl, w, cz = profile(sp, k)
    r = sp['H'] * sp['eye'] * 1.45
    y = body_y(sp, k)
    n_exp = sp.get('nexp', 2.3)
    zf = 0.28
    sn = zf ** (n_exp / 2)
    xs = w * math.sqrt(max(0.0, 1 - sn * sn)) ** (2 / n_exp)  # 그 높이의 실제 몸 표면
    for s in (-1, 1):
        # 눈알 바깥 1/3 쯤이 몸 밖으로 볼록 나오게 (통통한 종은 예전 자리면 살 속에 묻혔음)
        x = s * max(w * 0.78, xs - r * 0.55 * 0.35)
        z = cz + hu * zf
        seg, rings_ = sp.get('eyeseg', (16, 10))
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings_, radius=r, location=(x, y, z))
        e = bpy.context.active_object
        e.scale = (0.55, 1, 1)
        e.data.materials.append(mat_white)
        objs.append(e)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=max(6, seg - 4), ring_count=max(4, rings_ - 2), radius=r * 0.56, location=(x + s * r * 0.34, y + r * 0.04, z))
        p = bpy.context.active_object
        p.scale = (0.5, 1, 1)
        p.data.materials.append(mat_black)
        objs.append(p)
    return objs


# ---------------------------------------------------------------- 질감·재질
def save_image(name, arr, alpha=None, data=False):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=alpha is not None)
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = np.clip(arr, 0, 1)
    if alpha is not None:
        rgba[..., 3] = np.clip(alpha, 0, 1)
    if data:
        img.colorspace_settings.name = 'Non-Color'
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
    col = col * (0.93 + 0.12 * N[..., None])
    col = mix(col, col * 1.12, smooth(-1, -0.6, up) * 0.4)
    h_map = skin_height(sp, U, K, up, side)
    if not sp.get('shark'):
        kop = gill_k(sp, up)
        # 아가미 뚜껑 가장자리(어두운 선 + 바로 앞 밝은 테), 입 선, 옆줄
        col = mix(col, col * 0.7, smooth(0.008, 0.0, np.abs(K - kop)) * smooth(0.85, 0.6, np.abs(up)))
        col = mix(col, col * 1.12, smooth(0.03, 0.0, kop - K) * (K < kop) * 0.5 * smooth(0.85, 0.6, np.abs(up)))
        if has_mouth(sp):
            # 입 홈 안쪽(턱이 벌어지면 보이는 곳)은 어둡게, 입꼬리로 갈수록 가늘게
            mk = gape_k(sp)
            tt = np.clip(1 - K / mk, 0, 1) ** 0.55
            dd = np.abs(up - MOUTH_UP)
            side_ok = (K < mk) * smooth(0.3, 0.55, np.abs(side))
            inside = smooth(0.075 * tt + 0.016, 0.035 * tt + 0.006, dd) * side_ok
            lips = smooth(0.24 * tt + 0.03, 0.15 * tt + 0.02, dd) * (1 - inside) * side_ok * tt
            col = mix(col, col * 0.72, lips * 0.6)  # 입술 테두리가 살짝 진하게
            col = mix(col, col * 0.12 + np.array([0.07, 0.015, 0.02], np.float32), inside)
        else:
            mouth = (K < 0.045) & (np.abs(up + 0.05) < 0.035) & (np.abs(side) > 0.6)
            col = mix(col, col * 0.35, mouth * smooth(0.045, 0.02, K))
        lat = (K > kop + 0.03) & (K < 0.92) & (np.abs(up - (0.42 - 0.3 * K)) < 0.012)
        col = mix(col, col * 1.25 + 0.04, lat * 0.6)
    # 몸 위쪽(등)은 진하게, 배는 밝게 — 물속 생물의 기본 그림자 색
    col = col * (1 + 0.1 * smooth(-1, 1, -up))[..., None] * (1 - 0.12 * smooth(0.3, 1, up))[..., None]
    nimg = None
    if n >= 256:
        nimg = save_image(f'{name}_nrm', height_to_normal(h_map, sp, n), data=True)
    return save_image(f'{name}_body', col), nimg


def gill_k(sp, up):
    # 아가미 뚜껑 뒤 가장자리: 눈 뒤쪽, 가운데가 뒤로 볼록
    return sp['eyeK'] + sp.get('gill', 0.075) + 0.075 * np.clip(1 - up * up, 0, 1) ** 0.7


def skin_height(sp, U, K, up, side):
    """비늘(겹친 물결 모양) 높이 지도. 상어는 비늘 대신 아주 고운 결."""
    if sp.get('shark'):
        return fbm(K.shape[0], K.shape[1], (24, 40), seed=5) * 0.25
    nk = sp.get('scalesK', max(26, int(46 * min(1.0, sp['len'] / 0.4) ** 0.25)))
    nu = sp.get('scalesU', int(nk * 1.15))
    row = K * nk
    fu = (U * nu + 0.5 * (np.floor(row) % 2)) % 1
    h = (row - 0.32 * np.cos(np.pi * (2 * fu - 1))) % 1
    h = smooth(0.0, 0.85, h) * smooth(1.0, 0.9, h)
    kop = gill_k(sp, up)
    body = smooth(kop - 0.005, kop + 0.03, K) * smooth(0.97, 0.9, K)
    head = (K < kop) * (0.35 + 0.15 * smooth(kop - 0.04, kop, K))  # 아가미 뚜껑이 살짝 올라와 있음
    return h * body * 0.6 + head + fbm(K.shape[0], K.shape[1], (10, 16), seed=9) * 0.12


def height_to_normal(h, sp, n):
    # 텍스처 한 칸의 실제 크기로 기울기를 구해 법선 지도로 (OpenGL +Y)
    L = sp['len'] * BODY_FRAC
    circ = math.pi * (sp['H'] * 2 + sp['W'] * 2) / 2
    depth = sp.get('scaleDepth', 0.0035 if not sp.get('shark') else 0.002) * min(1.0, sp['len'] / 0.4) ** 0.5
    du = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * depth / (2 * circ / n)
    dv = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * depth / (2 * L / n)
    dv[0] = dv[1]
    dv[-1] = dv[-2]
    nx, ny = -du, -dv
    nz = np.ones_like(nx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / ln, ny / ln, nz / ln], axis=-1) * 0.5 + 0.5


def fin_texture(sp, name):
    n = 512 if sp.get('cuts', 2) >= 2 else 256
    V, U = np.mgrid[0:n, 0:n].astype(np.float32)
    out = np.zeros((n, n, 3), np.float32)
    alpha = np.ones((n, n), np.float32)
    shark = bool(sp.get('shark') or sp.get('stiff'))  # 상어·개복치는 빳빳한 살 지느러미
    for slot in range(4):
        ox, oy = (slot % 2) * n // 2, (slot // 2) * n // 2
        uu = (U[oy:oy + n // 2, ox:ox + n // 2] - ox) / (n / 2)
        vv = (V[oy:oy + n // 2, ox:ox + n // 2] - oy) / (n / 2)
        uu = np.clip((uu - 0.04) / 0.92, 0, 1)
        vv = np.clip((vv - 0.04) / 0.92, 0, 1)
        col = sp['fin'](slot, uu, vv)
        if col.ndim == 1:
            col = np.broadcast_to(col, uu.shape + (3,))
        if shark:
            out[oy:oy + n // 2, ox:ox + n // 2] = col * (0.95 + 0.08 * smooth(0, 1, vv))[..., None]
            continue
        # 지느러미살: 살마다 한 줄, 살은 진하고 불투명, 살 사이 막은 밝고 비침
        nr = 22 if slot == 2 else 14 if slot == 3 else 18
        ray = np.abs(np.sin(uu * np.pi * nr)) ** 10
        col = col * (1.0 + 0.16 * (1 - ray))[..., None] * (1 - 0.28 * ray * smooth(0.03, 0.25, vv))[..., None]
        a = sp.get('finAlpha', 0.82) - 0.42 * smooth(0.35, 1.0, vv) + 0.3 * ray
        a = a * smooth(1.0, 0.94, vv) + 0.05
        out[oy:oy + n // 2, ox:ox + n // 2] = col
        alpha[oy:oy + n // 2, ox:ox + n // 2] = np.clip(a, 0.12, 1.0)
    return save_image(f'{name}_fins', out, None if shark else alpha)


def make_material(name, img=None, color=None, rough=0.45, metal=0.0, spec=0.5, nrm=None, nrm_strength=1.0):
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
        if img.alpha_mode != 'NONE' and img.depth == 32 and name.endswith('_fin'):
            nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
            m.surface_render_method = 'BLENDED'
    if nrm is not None:
        nt_ = nt.nodes.new('ShaderNodeTexImage')
        nt_.image = nrm
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = nrm_strength
        nt.links.new(nt_.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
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
    skin_img, nrm_img = body_texture(sp, species_id)
    body.data.materials.append(make_material(f'{species_id}_skin', skin_img, rough=sp.get('rough', 0.32 if not sp.get('shark') else 0.5),
                                             metal=sp.get('metal', 0.0), spec=0.65, nrm=nrm_img))

    fin_mat = make_material(f'{species_id}_fin', fin_texture(sp, species_id), rough=0.5, metal=sp.get('metal', 0.0) * 0.4)
    fins = build_fins(sp, species_id)
    for f in fins:
        apply_mods(f)
        f.data.materials.append(fin_mat)
        for p in f.data.polygons:
            p.use_smooth = True

    # 홍채: 종 고유색에 금빛을 섞어 동공과 구분되게
    iris = hexrgb(sp.get('iris', '#1b2433'))
    iris = iris * 0.55 + hexrgb(sp.get('irisRing', '#d8c48c')) * 0.45
    eye_w = make_material(f'{species_id}_iris', color='#%02x%02x%02x' % tuple(int(v * 255) for v in iris), rough=0.12, spec=0.9)
    eye_b = make_material(f'{species_id}_pupil', color='#020203', rough=0.03, spec=1.0)
    eyes = build_eyes(sp, species_id, eye_w, eye_b)
    for e in eyes:
        bpy.context.view_layer.objects.active = e
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for p in e.data.polygons:
            p.use_smooth = True

    extra = []
    if sp.get('hammer'):
        # 귀상어 머리: 납작하고 옆으로 긴 망치
        hk = 0.035
        y = body_y(sp, hk)
        hu, hl, w, cz = profile(sp, hk)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=10, radius=1, location=(0, y, cz))
        hm = bpy.context.active_object
        hm.scale = (sp['hammer'], sp['len'] * 0.06, sp['H'] * 0.32)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        hm.data.materials.append(make_material(f'{species_id}_hammer', color=sp.get('hammerColor', '#7d8996'), rough=0.55))
        for p in hm.data.polygons:
            p.use_smooth = True
        extra.append(hm)
        for e in eyes:  # 눈은 망치 양 끝으로
            for v in e.data.vertices:
                v.co.x += math.copysign(sp['hammer'] * 0.92, v.co.x) - math.copysign(abs(v.co.x) * 0, v.co.x)
    # 수염(잉어·메기): (자리 k, 높이 비율, 길이) 마다 양옆으로 한 쌍. trunk 는 코끼리고기처럼 아래로 굽은 코 하나
    strands = []
    for bk, bz, ln in sp.get('barbels', []):
        hu, hl, w, cz = profile(sp, bk)
        for s in (-1, 1):
            p = Vector((s * w * 0.75, body_y(sp, bk), cz + (hu if bz > 0 else hl) * bz))
            strands.append([p, p + Vector((s * ln * 0.45, ln * 0.3, -ln * 0.05)), p + Vector((s * ln * 0.8, 0, -ln * 0.18)), p + Vector((s * ln * 0.95, -ln * 0.45, -ln * 0.22)), sp['H'] * 0.05])
    if sp.get('trunk'):
        hu, hl, w, cz = profile(sp, 0.03)
        ln = sp['trunk']
        p = Vector((0, body_y(sp, 0.05), cz - hl * 0.2))
        strands.append([p, p + Vector((0, ln * 0.45, -ln * 0.12)), p + Vector((0, ln * 0.75, -ln * 0.42)), p + Vector((0, ln * 0.82, -ln * 0.72)), sp['H'] * 0.3])
    if strands:
        bm_ = make_material(f'{species_id}_barbel', color=sp.get('barbelColor', sp.get('trunkColor', '#6a5426')), rough=0.45)
        for *pts, r0 in strands:
            for i in range(3):
                a, b = pts[i], pts[i + 1]
                d = b - a
                bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r0 * (1 - i * 0.22), radius2=r0 * (1 - (i + 1) * 0.22), depth=d.length * 1.04, location=(a + b) / 2,
                                                rotation=Vector((0, 0, 1)).rotation_difference(d.normalized()).to_euler())
                o = bpy.context.active_object
                bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
                o.data.materials.append(bm_)
                for f in o.data.polygons:
                    f.use_smooth = True
                extra.append(o)
    if sp.get('spines'):
        # 가시복: 몸 표면에서 바깥으로 뻗은 가시
        sm = make_material(f'{species_id}_spine', color=sp.get('spineColor', '#d8cba4'), rough=0.6)
        n = sp['spines']
        for i in range(n):
            k = 0.1 + 0.75 * ((i * 0.618034) % 1)
            a = 2 * math.pi * ((i * 0.381966 + i / n) % 1)
            hu, hl, w, cz = profile(sp, k)
            c, sn = math.cos(a), math.sin(a)
            x, z = w * c, cz + (hu if sn > 0 else hl) * sn
            d = Vector((c / max(w, 1e-4), 0.15, sn / max(hu if sn > 0 else hl, 1e-4))).normalized()
            ln = sp['spineLen'] * (0.7 + 0.3 * ((i * 0.77) % 1))
            loc = Vector((x, body_y(sp, k), z)) + d * ln * 0.45
            bpy.ops.mesh.primitive_cone_add(vertices=5, radius1=ln * 0.14, radius2=0, depth=ln, location=loc,
                                            rotation=Vector((0, 0, 1)).rotation_difference(d).to_euler())
            sc = bpy.context.active_object
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            sc.data.materials.append(sm)
            extra.append(sc)
    bpy.ops.object.select_all(action='DESELECT')
    for o in [body, *fins, *eyes, *extra]:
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
        **EXPORT_OPTS,
    )
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    print(f'[ocean-fish] {species_id}: {tris} tris, {os.path.getsize(path) // 1024} KB')


if __name__ == '__main__':  # build_creatures.py 가 도우미만 가져다 쓸 때는 실행 안 함
    for sid, params in SPECIES.items():
        if ONLY and sid not in ONLY:
            continue
        build(sid, params)
