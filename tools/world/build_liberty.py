# 자유의 여신상 동상 GLB 생성기 (Blender 5.x, 클로드)
#
#   "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --factory-startup \
#       --python tools/world/build_liberty.py -- <repo_root>
#
# → src/assets/models/liberty-statue.glb (받침대 위 동상만, 발바닥 = 원점, 단위 m)
# 실제 치수: 발뒤꿈치~머리 꼭대기 33.9m, 횃불 끝 46m, 머리(턱~정수리) 5.3m, 오른팔 12.8m, 서판 7.2×4.1×0.6m.
# 좌표: Blender +Z 위, -Y 앞(얼굴 쪽), +X 여신상의 왼쪽 (Three.js 로 내보내면 +Z 앞, -X 오른손).
# 겉옷은 매개변수 면 하나에 주름(세로 골)·망토(팔라: 왼어깨에서 오른허리로 비스듬히 둘러 왼쪽 뒤로 흘러내림)를 변위로 새김.
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'ocean-creatures'))
import build_fish as F  # noqa: E402
from build_fish import fbm, mix, C, smooth, clear_scene, apply_mods  # noqa: E402
from build_creatures import tex, mt, loft, sphere, cone, finish, join  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
REPO = os.path.abspath(ARGS[0] if ARGS else '.')
OUT = os.path.join(REPO, 'src', 'assets', 'models', 'liberty-statue.glb')
TAU = math.tau


def sm(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- 질감
def patina(U, K, N, base='#7fbaa3', dark='#4b8774', light='#9fd2bd'):
    """구리 녹청: 빗물에 씻겨 내린 세로 줄 + 얼룩. K 아래(0)→위(1)."""
    h, w = U.shape
    streak = fbm(h, w, (64, 3), 11)
    blot = fbm(h, w, (8, 8), 12)
    col = mix(C(base), C(dark), np.clip(streak * 0.9 - 0.3, 0, 1) * 0.55)
    col = mix(col, C(light), np.clip(blot * 1.6 - 0.9, 0, 1) * 0.6)
    col = mix(col, C('#3e6f61'), np.clip(N - 0.6, 0, 1))
    return col


def gold(U, K, N):
    return mix(C('#e8b84a'), C('#f6d77e'), N)


# ---------------------------------------------------------------- 매개변수 면 (정점색: 골 어둡게)
def surface_c(name, nu, nv, fn, wrap_u=True, close_top=False):
    """fn(u, v) → ((x, y, z), 어두움 0~1). UV (u, v)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    colL = bm.loops.layers.color.new('Col')
    cols = nu if wrap_u else nu + 1
    grid = []
    shade = []
    for i in range(cols):
        row = []
        srow = []
        for j in range(nv + 1):
            p, s = fn(i / nu, j / nv)
            row.append(bm.verts.new(p))
            srow.append(s)
        grid.append(row)
        shade.append(srow)
    for i in range(nu):
        i2 = (i + 1) % cols
        for j in range(nv):
            idx = [(i, j), (i2, j), (i2, j + 1), (i, j + 1)]
            f = bm.faces.new([grid[a][b] for a, b in idx])
            uvs = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]
            for lp, t, (a, b) in zip(f.loops, uvs, idx):
                lp[uv].uv = t
                g = 1.0 - 0.32 * shade[a][b]
                lp[colL] = (g, g, g, 1.0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def vc_material(name, img, rough=0.6, metal=0.25):
    """질감 × 정점색(골 그늘)."""
    m = mt(name, img, rough=rough, metal=metal, spec=0.45)
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    timg = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
    va = nt.nodes.new('ShaderNodeVertexColor')
    va.layer_name = 'Col'
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(timg.outputs['Color'], mul.inputs['A'])
    nt.links.new(va.outputs['Color'], mul.inputs['B'])
    nt.links.new(mul.outputs['Result'], bsdf.inputs['Base Color'])
    return m


# ---------------------------------------------------------------- 겉옷
# (높이, 좌우 반폭, 앞뒤 반깊이, 앞쪽 치우침)
PROFILE = [
    (0.0, 6.1, 5.1, 0.25), (0.6, 6.0, 5.0, 0.2), (1.6, 5.6, 4.7, 0.1), (4.0, 5.2, 4.3, 0.0), (8.0, 4.85, 4.0, 0.0),
    (12.0, 4.6, 3.8, 0.05), (15.5, 4.45, 3.55, 0.1), (18.0, 4.5, 3.45, 0.15), (20.5, 4.85, 3.5, 0.2), (23.0, 5.0, 3.45, 0.2),
    (25.0, 4.85, 3.25, 0.15), (26.4, 4.2, 2.9, 0.1), (27.4, 3.0, 2.3, 0.05), (28.1, 1.9, 1.75, 0.0), (28.4, 1.55, 1.5, 0.0)
]
TOP = PROFILE[-1][0]


def prof(y):
    for (y0, a0, b0, f0), (y1, a1, b1, f1) in zip(PROFILE, PROFILE[1:]):
        if y <= y1:
            t = (y - y0) / (y1 - y0)
            t = t * t * (3 - 2 * t)
            return a0 + (a1 - a0) * t, b0 + (b1 - b0) * t, f0 + (f1 - f0) * t
    return PROFILE[-1][1:]


def mantle_mask(xn, fr, y):
    """망토(팔라)가 덮는 정도 0~1. xn: -1 오른쪽 ~ +1 왼쪽, fr: +1 앞 ~ -1 뒤."""
    hem = 12.6 - 2.4 * xn            # 앞: 오른쪽 높고(15) 왼쪽 낮게(10.2)
    top = 21.0 + 4.6 * xn            # 앞: 왼어깨(25.6)에서 오른허리(16.4)로
    front = sm(hem - 0.25, hem + 0.25, y) * (1 - sm(top - 0.25, top + 0.25, y))
    back = sm(4.6, 5.2, y) * (1 - sm(26.3, 26.9, y))     # 등: 어깨에서 발목까지 흘러내림
    left = sm(2.8, 3.4, y) * (1 - sm(27.0, 27.6, y))     # 왼쪽 옆구리
    wb = sm(0.15, -0.35, fr)                              # 뒤쪽일수록
    wl = sm(0.35, 0.75, xn)
    return max(front * (1 - wb), back * wb, left * wl)


def robe_point(u, v):
    th = TAU * u
    y = v * TOP
    a, b, fo = prof(y)
    s, c = math.sin(th), math.cos(th)
    xn = s
    fr = c
    # 기본 단면 (초타원 2.3)
    e = 2 / 2.3
    x0 = a * math.copysign(abs(s) ** e, s)
    yb0 = -(b * math.copysign(abs(c) ** e, c)) - fo
    rad = math.hypot(x0, yb0 + fo) + 1e-6
    # 속옷(키톤) 세로 주름: 밑으로 갈수록 깊고 굵음, 뾰족한 골
    g = (1 - y / TOP) ** 0.8
    ph = y * 0.045
    rid = 0.0
    for k, p, w in ((7, 0.3, 0.5), (11, 1.7, 0.35), (17, 4.1, 0.2), (26, 2.2, 0.12)):
        rid += w * (0.5 - abs(math.sin(k * th / 2 + p + ph * k * 0.3)))
    d = (0.18 + 0.62 * g) * rid * (0.35 + 0.65 * sm(27.5, 22.0, y))
    shade = sm(0.05, -0.18, rid)
    # 발치: 옷자락이 바닥에 물결치듯 고임
    if y < 1.4:
        d += 0.35 * (1.4 - y) / 1.4 * math.sin(9 * th + 0.7)
    # 망토: 0.5m 두께로 덧대고 비스듬한 굵은 주름
    m = mantle_mask(xn, fr, y)
    if m > 0:
        mf = 0.5 - abs(math.sin(5.5 * th + y * 0.32 + 0.4)) + 0.4 * (0.5 - abs(math.sin(9 * th - y * 0.21 + 1.3)))
        d = d * (1 - m) + m * (0.5 + 0.38 * mf)
        shade = shade * (1 - m) + m * sm(0.1, -0.25, mf)
    # 가슴 (앞 위, 망토 위로 살짝)
    for sx in (-1.55, 1.55):
        dd = ((x0 - sx) / 1.5) ** 2 + ((y - 22.6) / 1.5) ** 2
        d += 0.42 * math.exp(-dd) * sm(0.2, 0.7, fr)
    # 무릎: 오른다리를 살짝 굽혀 앞으로 (오른쪽 앞 무릎 높이)
    dd = ((x0 + 1.6) / 1.4) ** 2 + ((y - 10.5) / 2.2) ** 2
    d += 0.5 * math.exp(-dd) * sm(0.3, 0.8, fr)
    # 오른어깨: 팔을 들어 옷이 끌려 올라감
    dd = ((x0 + 3.6) / 1.6) ** 2 + ((y - 25.6) / 1.4) ** 2
    d += 0.5 * math.exp(-dd)
    k = (rad + d) / rad
    return (x0 * k, (yb0 + fo) * k - fo, y), shade


# ---------------------------------------------------------------- 머리
HEAD_C = Vector((0, -0.25, 31.25))
HR = 2.62


def head_deform(p):
    q = p - HEAD_C
    fx, fz, fr = q.x / HR, q.z / HR, -q.y / HR
    # 기본 모양: 갸름하게, 턱 쪽 좁게
    sx = 0.84 * (1 - 0.2 * sm(0.0, -0.85, fz))
    q.x *= sx
    q.z *= 1.12
    q.y *= 0.98
    out = Vector((q.x, q.y, q.z)).normalized()
    face = sm(0.25, 0.65, fr)
    d = 0.0
    # 코 (1.5m): 콧등 선 + 끝
    d += face * 0.34 * math.exp(-(fx / 0.1) ** 2) * sm(0.2, -0.05, fz) * sm(-0.36, -0.2, fz) * (0.6 + 0.5 * sm(0.15, -0.25, fz))
    # 눈썹 뼈, 눈두덩
    d += face * 0.09 * math.exp(-((fz - 0.2) / 0.08) ** 2) * sm(0.65, 0.35, abs(fx))
    for sx_ in (-0.32, 0.32):
        d -= face * 0.12 * math.exp(-(((fx - sx_) / 0.14) ** 2 + ((fz - 0.06) / 0.09) ** 2))
        d += face * 0.05 * math.exp(-(((fx - sx_) / 0.12) ** 2 + ((fz - 0.02) / 0.05) ** 2))   # 눈알
    # 입술 (윗·아랫입술, 사이 골)
    d += face * 0.07 * math.exp(-((fx / 0.17) ** 2 + ((fz + 0.37) / 0.035) ** 2))
    d += face * 0.08 * math.exp(-((fx / 0.15) ** 2 + ((fz + 0.45) / 0.04) ** 2))
    d -= face * 0.05 * math.exp(-((fx / 0.18) ** 2 + ((fz + 0.41) / 0.015) ** 2))
    # 턱, 광대
    d += face * 0.12 * math.exp(-((fx / 0.22) ** 2 + ((fz + 0.66) / 0.1) ** 2))
    for sx_ in (-0.42, 0.42):
        d += face * 0.06 * math.exp(-(((fx - sx_) / 0.16) ** 2 + ((fz + 0.12) / 0.14) ** 2))
    # 머리카락: 얼굴 밖 옆·뒤로 물결, 이마 위는 가운데 가르마
    hair = (1 - sm(0.35, 0.6, fr)) * sm(-0.45, -0.2, fz) + sm(0.42, 0.55, fz) * face
    wave = math.sin(fz * 16 + math.atan2(q.x, q.y) * 3) * 0.5 + 0.5
    d += hair * (0.05 + 0.07 * wave) - (1 - face) * 0.05 * sm(-0.1, 0.3, fz)
    shade = hair * (1 - wave) * 0.6
    return HEAD_C + q + out * d * HR, shade


def build_head(mat):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=72, v_segments=52, radius=HR)
    uv = bm.loops.layers.uv.new('UVMap')
    colL = bm.loops.layers.color.new('Col')
    sh = {}
    for v in bm.verts:
        p, s = head_deform(Vector(v.co) + HEAD_C)
        v.co = p
        sh[v.index] = s
    for f in bm.faces:
        for lp in f.loops:
            co = lp.vert.co - HEAD_C
            lp[uv].uv = (0.5 + math.atan2(co.x, -co.y) / TAU, 0.5 + co.z / (HR * 2.4))
            g = 1.0 - 0.5 * sh[lp.vert.index]
            lp[colL] = (g, g, g, 1.0)
    me = bpy.data.meshes.new('head')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('head', me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def obj_mat(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def tube(name, pts, radii, mat, ring=20):
    return finish(loft(name, pts, [(r, r, r) for r in radii], ring), mat)


def lathe(name, base, axis, prof_pts, mat, seg=32, lobes=0, lobe_k=0.0):
    """axis 방향으로 (반지름, 높이) 단면을 돌림. lobes 개 불꽃 골."""
    axis = Vector(axis).normalized()
    side = axis.cross(Vector((0, 1, 0)))
    if side.length < 1e-4:
        side = axis.cross(Vector((1, 0, 0)))
    side.normalize()
    fw = axis.cross(side).normalized()
    bm = bmesh.new()
    rings = []
    for r, h in prof_pts:
        row = []
        for j in range(seg):
            a = TAU * j / seg
            rr = r * (1 + lobe_k * math.sin(lobes * a + h * 1.3)) if lobes else r
            row.append(bm.verts.new(Vector(base) + axis * h + (side * math.cos(a) + fw * math.sin(a)) * rr))
        rings.append(row)
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(seg):
            j2 = (j + 1) % seg
            bm.faces.new([r0[j], r0[j2], r1[j2], r1[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return obj_mat(o, mat)


def box_between(name, a, b, w, d, mat, n_hint=(0, -1, 0)):
    a, b = Vector(a), Vector(b)
    ax = (b - a)
    L = ax.length
    ax.normalize()
    nrm = Vector(n_hint)
    nrm = (nrm - ax * nrm.dot(ax)).normalized()
    wd = ax.cross(nrm).normalized()
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object
    o.name = name
    o.scale = (w, d, L)
    bpy.ops.object.transform_apply(scale=True)
    M = Matrix((wd, nrm, ax)).transposed().to_4x4()
    M.translation = (a + b) / 2
    o.matrix_world = M
    bpy.ops.object.transform_apply(location=True, rotation=True)
    return obj_mat(o, mat), (wd, nrm, ax)


def build():
    clear_scene()
    robe_img = tex('lib_patina', patina, 1024, seed=61, cells=(10, 10))
    skin_img = tex('lib_skin', lambda U, K, N: patina(U, K, N, '#86c1aa', '#5c9a86', '#a7d7c3'), 512, seed=62, cells=(6, 6))
    dark_img = tex('lib_dark', lambda U, K, N: patina(U, K, N, '#67a38c', '#3f7563', '#87bea8'), 512, seed=63, cells=(6, 6))
    robe = vc_material('lib_robe', robe_img)
    skin = vc_material('lib_skin', skin_img, rough=0.55)
    bronze = mt('lib_bronze', dark_img, rough=0.6, metal=0.25, spec=0.45)
    goldm = mt('lib_flame', tex('lib_gold', gold, 128, seed=64), rough=0.22, metal=0.9, spec=0.8, emit='#ffb02e', emit_k=0.6)
    inset = mt('lib_inset', col='#2c4b41', rough=0.8)

    parts = []
    # 1) 겉옷
    body = surface_c('robe', 160, 120, robe_point)
    obj_mat(body, robe)
    parts.append(body)
    # 목
    parts.append(tube('neck', [(0, -0.05, 27.6), (0, -0.15, 28.8), (0, -0.25, 29.6)], [1.55, 1.42, 1.38], skin))
    # 2) 머리 + 쪽머리
    parts.append(build_head(skin))
    bun = sphere('bun', (0, 1.85, 30.2), (1.05, 0.95, 1.15), 20, 14)
    parts.append(obj_mat(bun, bronze))
    # 3) 왕관: 띠 + 창문 25개 + 빛살 7개
    band = lathe('crown_band', (0, -0.35, 32.55), (0, 0.05, 1), [(2.55, 0), (2.62, 0.3), (2.58, 0.75), (2.45, 0.9)], bronze, 48)
    parts.append(band)
    for i in range(25):
        a = -1.25 + 2.5 * i / 24
        p = Vector((math.sin(a) * 2.6, -0.35 - math.cos(a) * 2.6, 32.95))
        w_, _ = box_between(f'cwin{i}', p - Vector((0, 0, 0.18)), p + Vector((0, 0, 0.18)), 0.14, 0.12, inset, (math.sin(a), -math.cos(a), 0))
        parts.append(w_)
    for i in range(7):
        a = -1.35 + 2.7 * i / 6
        dirv = Vector((math.sin(a) * 0.82, -math.cos(a) * 0.82, 0.5)).normalized()
        base = Vector((math.sin(a) * 2.45, -0.35 - math.cos(a) * 2.45, 33.3))
        r = cone(f'ray{i}', base, base + dirv * 3.2, 0.52, 0.03, 4)
        r.rotation_euler = (0, 0, 0)
        parts.append(obj_mat(r, bronze))
    # 4) 오른팔: 높이 든 횃불 (팔뚝은 맨살, 소매는 어깨로 흘러내림)
    S = Vector((-3.75, -0.1, 26.2))
    E = Vector((-4.45, -0.55, 31.7))
    W = Vector((-4.75, -0.95, 36.7))
    parts.append(tube('uparm', [S, S.lerp(E, 0.5) + Vector((-0.15, 0, 0)), E], [1.45, 1.3, 1.1], skin))
    parts.append(tube('forearm', [E, E.lerp(W, 0.45) + Vector((-0.08, 0, 0)), W], [1.12, 1.0, 0.78], skin))

    def sleeve_r(j, k):
        return 1 + 0.12 * math.sin(j * TAU * 7 + k * 4) + 0.06 * math.sin(j * TAU * 13)
    sl = loft('sleeve', [E + Vector((0, 0, -0.6)), E.lerp(S, 0.45) + Vector((-0.2, 0.1, 0)), S + Vector((0.2, 0.15, -0.6))],
              [(1.4, 1.4, 1.4), (1.7, 1.7, 1.7), (1.95, 1.95, 1.95)], 28, caps=(False, False), radial=sleeve_r)
    parts.append(finish(sl, robe, solid=0.18))
    # 주먹 + 엄지
    fist = sphere('fist', W + Vector((0, 0, 0.85)), (1.0, 0.92, 1.05), 18, 12)
    parts.append(obj_mat(fist, skin))
    for k in range(4):
        kn = sphere(f'knuckle{k}', W + Vector((-0.25 + k * 0.17, -0.85, 0.45 + k * 0.3)), (0.32, 0.3, 0.3), 10, 8)
        parts.append(obj_mat(kn, skin))
    parts.append(tube('thumb', [W + Vector((0.6, -0.5, 0.7)), W + Vector((0.55, -0.85, 1.25))], [0.3, 0.24], skin, 10))
    # 횃불: 손잡이(띠 3) → 잔 → 난간 발코니 → 금박 불꽃
    T0 = W + Vector((0, -0.05, 1.6))
    up = Vector((0.02, -0.04, 1)).normalized()
    parts.append(tube('handle', [T0 - up * 1.2, T0 + up * 1.4], [0.5, 0.6], bronze, 16))
    for h in (-0.9, 0.2, 1.2):
        parts.append(lathe(f'hband{h}', T0 + up * h, up, [(0.66, 0), (0.7, 0.12), (0.66, 0.24)], bronze, 20))
    T1 = T0 + up * 1.4
    parts.append(lathe('cup', T1, up, [(0.6, 0), (1.0, 0.45), (1.55, 1.0), (1.9, 1.55), (1.95, 1.7), (1.8, 1.85)], bronze, 32))
    T2 = T1 + up * 1.85
    parts.append(lathe('balcony', T2, up, [(1.6, -0.05), (2.45, -0.05), (2.5, 0.12), (1.6, 0.18)], bronze, 40))
    rail = lathe('rail', T2 + up * 1.05, up, [(2.36, 0), (2.42, 0.08), (2.36, 0.16)], bronze, 40)
    parts.append(rail)
    for i in range(16):
        a = TAU * i / 16
        p = T2 + Vector((math.cos(a) * 2.38, math.sin(a) * 2.38, 0.1))
        parts.append(tube(f'post{i}', [p, p + up * 1.0], [0.07, 0.07], bronze, 6))
    flame = lathe('flame', T2 + up * 0.15, up, [(1.4, 0), (1.62, 0.45), (1.55, 1.1), (1.25, 1.8), (0.85, 2.5), (0.42, 3.15), (0.12, 3.6), (0.01, 3.8)],
                  goldm, 40, lobes=7, lobe_k=0.13)
    parts.append(flame)
    # 5) 왼팔 + 서판 (옆구리에 비스듬히, 위 끝이 어깨 앞)
    LS = Vector((3.85, 0.1, 25.9))
    LE = Vector((5.25, -0.2, 20.6))
    LH = Vector((5.05, -2.35, 19.3))
    parts.append(tube('luparm', [LS, LS.lerp(LE, 0.5) + Vector((0.25, 0, 0)), LE], [1.5, 1.35, 1.2], robe))
    parts.append(tube('lforearm', [LE, LE.lerp(LH, 0.5), LH], [1.15, 1.0, 0.85], skin))
    B0 = Vector((5.15, -2.75, 18.2))
    B1 = Vector((4.55, -1.15, 25.35))
    tab, (wd, nrm, ax) = box_between('tablet', B0, B1, 4.14, 0.61, bronze, (0.72, -0.69, 0))
    parts.append(tab)
    # 손가락이 서판 밑을 감쌈
    for k in range(4):
        f_ = sphere(f'lfinger{k}', B0.lerp(B1, 0.12) + wd * (-1.2 + k * 0.7) + nrm * 0.45, (0.3, 0.34, 0.45), 10, 8)
        parts.append(obj_mat(f_, skin))
    # 서판 글자: JULY IV MDCCLXXVI (1776년 7월 4일)
    bpy.ops.object.text_add()
    t = bpy.context.active_object
    t.data.body = 'JULY IV\nMDCCLXXVI'
    t.data.align_x = 'CENTER'
    t.data.align_y = 'CENTER'
    t.data.size = 0.62
    t.data.extrude = 0.05
    bpy.ops.object.convert(target='MESH')
    t.name = 'tablet_text'
    M = Matrix((wd, ax, nrm)).transposed().to_4x4()
    M.translation = B0.lerp(B1, 0.5) + nrm * 0.33
    t.matrix_world = M
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    parts.append(obj_mat(t, inset))
    # 6) 발: 왼발 끝이 옷자락 밑으로, 끊어진 쇠사슬과 족쇄
    parts.append(tube('lfoot', [(1.5, -4.3, 0.35), (1.55, -5.55, 0.3), (1.55, -6.2, 0.22)], [0.75, 0.62, 0.38], skin, 14))
    parts.append(tube('rheel', [(-1.7, 3.6, 1.6), (-1.75, 4.9, 0.8), (-1.75, 5.4, 0.3)], [0.7, 0.6, 0.45], skin, 14))
    for k in range(9):
        p = Vector((-1.8 + k * 0.62, -5.4 - 0.25 * math.sin(k * 0.9), 0.32))
        bpy.ops.mesh.primitive_torus_add(major_segments=14, minor_segments=6, major_radius=0.34, minor_radius=0.1, location=p,
                                         rotation=(math.pi / 2 * (k % 2), 0, 0.15 * k))
        lk = bpy.context.active_object
        lk.scale = (1.4, 1, 1)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        parts.append(obj_mat(lk, bronze))

    # 정점색이 없는 부품은 흰색으로 채워야 합칠 때 검게 안 됨
    for o in parts:
        ca = o.data.color_attributes
        if 'Col' not in ca:
            a = ca.new('Col', 'FLOAT_COLOR', 'CORNER')
            for d in a.data:
                d.color = (1, 1, 1, 1)
    statue = join(parts, 'LibertyStatue')
    for p in statue.data.polygons:
        p.use_smooth = True
    flame_ = None
    bpy.ops.object.select_all(action='DESELECT')
    statue.select_set(True)
    bpy.context.view_layer.objects.active = statue
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT',
        **F.EXPORT_OPTS,
    )
    tris = sum(len(p.vertices) - 2 for p in statue.data.polygons)
    print(f'[liberty] {tris} tris, {os.path.getsize(OUT) // 1024} KB')


build()
