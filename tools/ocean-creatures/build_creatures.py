# 바닷속 물고기가 아닌 생물(거북·가오리·문어·해파리·포유류·갑각류·바닥 생물) GLB 생성기 (Blender 5.x)
#
#   "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --factory-startup \
#       --python tools/ocean-creatures/build_creatures.py -- <repo_root> [species ...]
#
# build_fish.py 의 질감·재질·지느러미 도우미를 가져다 씀. 좌표는 같음: Blender +Y 머리, +Z 위, X 오른쪽
# (Three.js 에서는 -Z 머리, +Y 위). 움직이는 부위(지느러미발·팔·껍데기 등)는 따로 이름 붙은 노드로 내보내고,
# 노드 원점이 관절(회전 중심)입니다. ocean-models.js 의 glbRig() 가 이름으로 찾아 움직입니다.
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_fish as F  # noqa: E402
from build_fish import hexrgb, smooth, fbm, mix, C, full, save_image, make_material, fin_object, clear_scene, apply_mods  # noqa: E402,F401

OUT = F.OUT
ONLY = F.ONLY
TAU = math.tau


# ---------------------------------------------------------------- 질감
def grid_uv(w, h=None, seed=0, cells=(6, 8)):
    h = h or w
    V, U = np.mgrid[0:h, 0:w].astype(np.float32)
    U = (U + 0.5) / w
    K = (V + 0.5) / h
    N = fbm(h, w, cells, seed)
    return U, K, N


def tex(name, fn, w=512, h=None, seed=0, cells=(6, 8)):
    """fn(U, K, N) → RGB. 튜브(loft)면 U 둘레(0 배 → 0.5 등), K 머리→꼬리. 평면 UV 면 U=x, K=y."""
    U, K, N = grid_uv(w, h, seed, cells)
    col = fn(U, K, N)
    if col.ndim == 1:
        col = np.broadcast_to(col, U.shape + (3,))
    return save_image(name, np.asarray(col, np.float32))


def up_of(U):
    return -np.cos(TAU * U)


def cells_pattern(U, K, centers, aspect=1.0):
    """보로노이 칸: (가장 가까운 거리, 두 번째 거리, 칸 번호). centers 는 (u, k) 목록."""
    d1 = np.full(U.shape, 1e9, np.float32)
    d2 = np.full(U.shape, 1e9, np.float32)
    idx = np.zeros(U.shape, np.int32)
    for i, (cu, ck) in enumerate(centers):
        d = np.sqrt(((U - cu) * aspect) ** 2 + (K - ck) ** 2)
        closer = d < d1
        d2 = np.where(closer, d1, np.minimum(d2, d))
        idx = np.where(closer, i, idx)
        d1 = np.where(closer, d, d1)
    return d1, d2, idx


def random_centers(n, seed, jitter=1.0):
    r = np.random.default_rng(seed)
    side = int(math.ceil(math.sqrt(n)))
    pts = []
    for i in range(side):
        for j in range(side):
            pts.append(((i + 0.5 + (r.random() - 0.5) * jitter) / side, (j + 0.5 + (r.random() - 0.5) * jitter) / side))
    # 가로 이음새가 이어지게 좌우로 한 벌씩 더
    return pts + [(u - 1, k) for u, k in pts] + [(u + 1, k) for u, k in pts]


def scales_tex(base, seam, n=60, seed=0, lighten=0.15):
    """다각형 비늘(거북 머리·지느러미발)."""
    cen = random_centers(n, seed)

    def f(U, K, N):
        d1, d2, idx = cells_pattern(U, K, cen)
        col = full(U.shape, C(base))
        col = col * (1 + lighten * (1 - smooth(0, 0.05, d1))[..., None]) * (0.9 + 0.2 * N[..., None])
        return np.where((d2 - d1 < 0.012)[..., None], C(seam), col)
    return f


# ---------------------------------------------------------------- 재질
def lin(h):
    """'#rrggbb'(sRGB) → Blender 재질 값(선형). 그대로 넣으면 색이 밝게 떠 보임."""
    c = hexrgb(h)
    return tuple(float(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c)


def mt(name, img=None, col=None, rough=0.5, metal=0.0, spec=0.5, emit=None, emit_k=0.0):
    m = make_material(name, img, None, rough=rough, metal=metal, spec=spec)
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if img is None and col is not None:
        bsdf.inputs['Base Color'].default_value = (*lin(col), 1)
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*lin(emit), 1)
        bsdf.inputs['Emission Strength'].default_value = emit_k
    return m


# ---------------------------------------------------------------- 메시 도우미
def new_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def catmull(points, n):
    """점 목록을 부드러운 곡선으로 n 개 점."""
    P = [Vector(p) for p in points]
    if len(P) < 3:
        return [P[0].lerp(P[-1], i / (n - 1)) for i in range(n)]
    out = []
    seg = len(P) - 1
    for i in range(n):
        t = i / (n - 1) * seg
        k = min(int(t), seg - 1)
        u = t - k
        p0 = P[max(k - 1, 0)]
        p1 = P[k]
        p2 = P[k + 1]
        p3 = P[min(k + 2, seg)]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u))
    return out


def lerp_list(vals, t):
    """vals: 고르게 놓인 값 목록, t 0~1 에서 부드럽게 보간 (튜플도 됨)."""
    n = len(vals) - 1
    x = min(max(t, 0), 1) * n
    i = min(int(x), n - 1)
    f = x - i
    f = f * f * (3 - 2 * f)
    a, b = vals[i], vals[i + 1]
    if isinstance(a, (tuple, list)):
        return tuple(a[j] * (1 - f) + b[j] * f for j in range(len(a)))
    return a * (1 - f) + b * f


def loft(name, path, secs, ring=24, nexp=2.0, ref_up=(0, 0, 1), caps=(True, True), cap_ext=(0.0, 0.0), radial=None):
    """path 를 따라 타원 단면을 이어 붙인 매끈한 튜브. secs[i] = (너비, 윗높이, 아랫높이[, 위아래 치우침]).
    radial(j_frac, k) → 반지름 배율(주름·혹). UV: U 둘레(0 배 → 0.5 등), K 경로 길이 비율."""
    P = [Vector(p) for p in path]
    n = len(P)
    T = []
    for i in range(n):
        T.append((P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized())
    up = Vector(ref_up)
    side = up.cross(T[0])
    if side.length < 1e-6:
        side = Vector((1, 0, 0))
    side.normalize()
    frames = []
    for i in range(n):
        if i:
            q = T[i - 1].rotation_difference(T[i])
            side = q @ side
        side = (side - side.dot(T[i]) * T[i]).normalized()
        nrm = T[i].cross(side).normalized()
        frames.append((side.copy(), nrm))
    L = [0.0]
    for i in range(1, n):
        L.append(L[-1] + (P[i] - P[i - 1]).length)
    total = L[-1] or 1
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rings = []
    for i in range(n):
        s = secs[i]
        w, hu, hl = s[0], s[1], s[2]
        dz = s[3] if len(s) > 3 else 0.0
        sd, nr = frames[i]
        k = L[i] / total
        rr = []
        for j in range(ring):
            a = -math.pi / 2 + TAU * j / ring
            c, sn = math.cos(a), math.sin(a)
            m = radial(j / ring, k) if radial else 1.0
            x = w * m * math.copysign(abs(c) ** (2 / nexp), c)
            z = dz + (hu if sn > 0 else hl) * m * math.copysign(abs(sn) ** (2 / nexp), sn)
            rr.append(bm.verts.new(P[i] + sd * x + nr * z))
        rings.append((k, rr))

    def face(vs, uvs):
        f = bm.faces.new(vs)
        for lp, t in zip(f.loops, uvs):
            lp[uv].uv = t
        return f

    for (k0, r0), (k1, r1) in zip(rings, rings[1:]):
        for j in range(ring):
            j2 = (j + 1) % ring
            face([r0[j], r0[j2], r1[j2], r1[j]], [(j / ring, k0), ((j + 1) / ring, k0), ((j + 1) / ring, k1), (j / ring, k1)])
    if caps[0]:
        k0, r0 = rings[0]
        tip = bm.verts.new(P[0] - T[0] * cap_ext[0])
        for j in range(ring):
            j2 = (j + 1) % ring
            face([tip, r0[j2], r0[j]], [((j + 0.5) / ring, 0), ((j + 1) / ring, k0), (j / ring, k0)])
    if caps[1]:
        k1, r1 = rings[-1]
        tip = bm.verts.new(P[-1] + T[-1] * cap_ext[1])
        for j in range(ring):
            j2 = (j + 1) % ring
            face([r1[j], r1[j2], tip], [(j / ring, k1), ((j + 1) / ring, k1), ((j + 0.5) / ring, 1)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def sphere(name, loc=(0, 0, 0), scale=(1, 1, 1), seg=24, rings=14, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=1, location=loc, rotation=rot, scale=scale)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def cone(name, base, tip, r0, r1=0.0, verts=6):
    base, tip = Vector(base), Vector(tip)
    d = tip - base
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r0, radius2=r1, depth=d.length, location=(base + tip) / 2,
                                    rotation=Vector((0, 0, 1)).rotation_difference(d.normalized()).to_euler())
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def surface(name, nu, nv, fn, wrap_u=False):
    """매개변수 면: fn(u, v) → (x, y, z), u·v 0~1. UV 는 (u, v)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    cols = nu if wrap_u else nu + 1
    grid = [[bm.verts.new(fn(i / nu, j / nv)) for j in range(nv + 1)] for i in range(cols)]
    for i in range(nu):
        i2 = (i + 1) % cols
        for j in range(nv):
            f = bm.faces.new([grid[i][j], grid[i2][j], grid[i2][j + 1], grid[i][j + 1]])
            for lp, t in zip(f.loops, [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]):
                lp[uv].uv = t
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def deform(obj, fn):
    for v in obj.data.vertices:
        v.co = Vector(fn(v.co.copy()))
    obj.data.update()


def planar_uv(obj, ax=0, ay=1, bounds=None):
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    co = np.array([v.co[:] for v in me.vertices])
    if bounds is None:
        bounds = (co[:, ax].min(), co[:, ax].max(), co[:, ay].min(), co[:, ay].max())
    x0, x1, y0, y1 = bounds
    layer = me.uv_layers.active.data
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            layer[li].uv = ((v[ax] - x0) / (x1 - x0 + 1e-9), (v[ay] - y0) / (y1 - y0 + 1e-9))


def finish(obj, *mats, sub=0, smooth_shade=True, solid=0.0):
    if solid:
        m = obj.modifiers.new('solid', 'SOLIDIFY')
        m.thickness = solid
        m.offset = 0
    if sub:
        m = obj.modifiers.new('sub', 'SUBSURF')
        m.levels = m.render_levels = sub
    if obj.modifiers:
        apply_mods(obj)
    for m in mats:
        obj.data.materials.append(m)
    if smooth_shade:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def mat_by(obj, fn):
    """면마다 재질 번호: fn(중심, 법선) → 번호."""
    for p in obj.data.polygons:
        p.material_index = fn(p.center, p.normal)


def fin(name, pts, mat, th=0.01, slot=0, cuts=2):
    o = fin_object(name, [tuple(p) for p in pts], slot, th, cuts)
    apply_mods(o)
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def fin_tex(name, fn):
    return F.fin_texture({'fin': fn}, name)


def eye(name, loc, r, iris='#1b1b1b', out=(1, 0, 0), pupil_shape=(0.55, 0.55, 0.55), mats=None):
    """눈: 홍채 공 + 바깥쪽으로 살짝 나온 동공."""
    mi, mp = mats or (mt(f'{name}_iris', col=iris, rough=0.15, spec=0.8), mt(f'{name}_pupil', col='#030405', rough=0.05, spec=1.0))
    e = sphere(name, loc, (r, r, r), 14, 10)
    e.data.materials.append(mi)
    o = Vector(out).normalized()
    p = sphere(name + 'p', Vector(loc) + o * r * 0.55, (r * pupil_shape[0], r * pupil_shape[1], r * pupil_shape[2]), 12, 8)
    p.data.materials.append(mp)
    for x in (e, p):
        for poly in x.data.polygons:
            poly.use_smooth = True
    return [e, p]


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    objs = [o for o in objs if o is not None]
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def pivot(obj, p):
    p = Vector(p)
    obj.data.transform(Matrix.Translation(-p))
    obj.location = p
    return obj


def export(sid, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    path = os.path.join(OUT, f'{sid}.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT',
        **F.EXPORT_OPTS,
    )
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts)
    print(f'[ocean-creature] {sid}: {tris} tris, {os.path.getsize(path) // 1024} KB, nodes={[o.name for o in parts]}')


def ray_disc(name, S, y_front, y_back, th_top, th_bot, nu=56, nv=18):
    """가오리 원반: 윗면·아랫면 두 장을 앞뒤 가장자리·날개 끝에서 붙임. u 날개(-1~1), c 앞(0)~뒤(1)."""
    def top(u, v):
        s = u * 2 - 1
        yf, yb = y_front(s), y_back(s)
        return (s * S, yf + (yb - yf) * v, th_top(s, v) * math.sqrt(max(v * (1 - v), 0)) * 2)

    def bot(u, v):
        s = u * 2 - 1
        yf, yb = y_front(s), y_back(s)
        return (s * S, yf + (yb - yf) * v, -th_bot(s, v) * math.sqrt(max(v * (1 - v), 0)) * 2)
    a = surface(name + '_t', nu, nv, top)
    b = surface(name + '_b', nu, nv, bot)
    o = join([a, b], name)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # 법선이 안쪽을 보면 뒤집음 (윗면 법선은 위로)
    if sum(f.normal.z * f.calc_center_median().z for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    return o


def spikes_on(obj, n, ln, r, mat, keep=lambda co, no: True, seed=0, verts=6):
    """메시 표면(꼭짓점 법선 방향)에 작은 돌기·가시를 n 개."""
    rng = np.random.default_rng(seed)
    vs = [(v.co.copy(), v.normal.copy()) for v in obj.data.vertices if keep(v.co, v.normal)]
    pick = rng.choice(len(vs), size=min(n, len(vs)), replace=False)
    res = []
    for i, idx in enumerate(pick):
        co, no = vs[idx]
        d = no.normalized()
        b = co - d * r * 0.6
        c = cone(f'{obj.name}_k{i}', b, b + d * ln * (0.7 + 0.6 * rng.random()), r, 0.0, verts)
        c.data.materials.append(mat)
        res.append(c)
    return res


# ================================================================ 종별 모델
BUILDERS = {}


def species(fn):
    BUILDERS[fn.__name__.replace('build_', '')] = fn
    return fn


# ---------------------------------------------------------------- 푸른바다거북
def turtle_shell_tex(U, K, N):
    # U = x(-0.8~0.8 → 0~1), K = y(-1~1 → 0~1). 가운데 등딱지 5칸, 양옆 4칸씩, 가장자리 작은 칸
    cen = [(0.5, 0.12 + 0.19 * i) for i in range(5)]
    for s in (-1, 1):
        cen += [(0.5 + s * 0.24, 0.22 + 0.19 * i) for i in range(4)]
    for i in range(26):
        a = TAU * i / 26
        cen.append((0.5 + 0.47 * math.sin(a), 0.5 + 0.49 * math.cos(a)))
    d1, d2, idx = cells_pattern(U, K, cen)
    rim = np.sqrt(((U - 0.5) / 0.5) ** 2 + ((K - 0.5) / 0.5) ** 2)
    streak = np.sin(np.arctan2(K - 0.5, U - 0.5) * 40 + N * 6) * 0.5 + 0.5
    base = mix(C('#5a4a26'), C('#9c7a38'), streak * smooth(0.03, 0.14, d1))
    base = mix(base, C('#2f2716'), smooth(0.05, 0.0, d1) * 0.3)
    base = base * (0.85 + 0.3 * N[..., None])
    col = np.where((d2 - d1 < 0.01)[..., None], C('#d8cba0'), base)
    return np.where((rim > 0.985)[..., None], C('#d8cba0'), col)


@species
def build_turtle():
    shell_img = tex('turtle_shell', turtle_shell_tex, 1024, seed=3)
    shell_m = mt('turtle_shell', shell_img, rough=0.45, spec=0.6)
    plast_m = mt('turtle_plastron', tex('turtle_plast', lambda U, K, N: mix(C('#efe1ae'), C('#d9c38a'), (np.abs(np.sin(K * 18)) < 0.08) * 0.8 + N * 0.2), 256), rough=0.6)
    skin_img = tex('turtle_skin', scales_tex('#7d6a3c', '#e6dcb8', 90, seed=4), 512)
    skin_m = mt('turtle_skin', skin_img, rough=0.55)
    shell = sphere('shell', (0, 0, 0), (0.8, 1.0, 0.34), 48, 24)
    deform(shell, lambda v: (v.x * (1 - max(0, -v.y) * 0.18), v.y, v.z * (0.32 if v.z < 0 else 1) + 0.03 * math.cos(v.x * 3) * (v.z > 0)))
    planar_uv(shell, 0, 1, (-0.82, 0.82, -1.02, 1.02))
    finish(shell, shell_m, plast_m)
    mat_by(shell, lambda c, n: 1 if c.z < -0.02 else 0)
    neck = loft('neck', [(0, 0.7, -0.02), (0, 0.95, 0.0), (0, 1.15, 0.03), (0, 1.32, 0.04), (0, 1.42, 0.03)],
                [(0.2, 0.13, 0.12), (0.17, 0.12, 0.11), (0.16, 0.13, 0.11), (0.13, 0.11, 0.09), (0.05, 0.05, 0.04)], 24, caps=(True, True))
    finish(neck, skin_m, sub=1)
    eyes = eye('eyeR', (0.12, 1.26, 0.08), 0.035, '#1a1208', (1, 0.3, 0.2)) + eye('eyeL', (-0.12, 1.26, 0.08), 0.035, '#1a1208', (-1, 0.3, 0.2))
    beak = cone('beak', (0, 1.36, 0.0), (0, 1.46, -0.03), 0.05, 0.01, 10)
    beak.data.materials.append(mt('turtle_beak', col='#3a3122', rough=0.4))
    body = join([shell, neck, beak, *eyes], 'body')
    flip_m = mt('turtle_flip', fin_tex('turtle_flip', lambda slot, U, V: scales_tex('#6f5e33', '#e9dfbc', 40, seed=5)(U, V, U * 0 + 0.5)), rough=0.5)
    parts = [body]
    for s, nm in ((1, 'R'), (-1, 'L')):
        fr = fin(f'flipF{nm}', [(s * 0.55, 0.72, 0), (s * 0.95, 0.62, 0.02), (s * 1.45, 0.18, 0), (s * 1.62, -0.22, -0.02),
                                (s * 1.35, -0.1, 0), (s * 0.95, 0.22, 0), (s * 0.55, 0.38, 0)], flip_m, 0.05, 0, 3)
        parts.append(pivot(fr, (s * 0.6, 0.55, 0)))
        bk = fin(f'flipB{nm}', [(s * 0.42, -0.72, 0), (s * 0.72, -0.84, 0), (s * 0.82, -1.12, 0), (s * 0.58, -1.08, 0), (s * 0.4, -0.9, 0)], flip_m, 0.04, 0, 2)
        parts.append(pivot(bk, (s * 0.45, -0.78, 0)))
    export('turtle', parts)


# ---------------------------------------------------------------- 쥐가오리(만타)
def manta_top(U, K, N):
    col = mix(C('#1b1f26'), C('#2a3038'), N)
    # 어깨의 흰 V 무늬
    for s in (-1, 1):
        d = ((U - 0.5 - s * 0.17) / 0.12) ** 2 + ((K - 0.66 + np.abs(U - 0.5) * 0.4) / 0.08) ** 2
        col = mix(col, C('#d9dde2'), smooth(1.0, 0.4, d + N * 0.4))
    return col


def manta_bot(U, K, N):
    col = full(U.shape, C('#eef1f4'))
    spots = (np.sin(U * 80) * np.sin(K * 60) > 0.86) & (np.abs(U - 0.5) < 0.2)
    col = np.where(spots[..., None], C('#3a4048'), col)
    edge = np.abs(U - 0.5) * 2
    col = mix(col, C('#2a3038'), smooth(0.75, 0.98, edge + (K < 0.35) * 0.05))
    return np.where(((K > 0.84) & (np.abs(U - 0.5) < 0.06))[..., None], C('#26292e'), col)  # 입


@species
def build_manta():
    S = 2.4
    disc = ray_disc('disc', S,
                    lambda s: 1.0 - 1.4 * abs(s) ** 1.15,
                    lambda s: -1.25 + 0.78 * abs(s) ** 0.7,
                    lambda s, v: 0.3 * (1 - s * s) ** 2.2 + 0.03 * (1 - s * s),
                    lambda s, v: 0.16 * (1 - s * s) ** 2.4 + 0.02 * (1 - s * s))
    planar_uv(disc, 0, 1, (-S, S, -1.3, 1.05))
    finish(disc, mt('manta_top', tex('manta_top', manta_top, 512, seed=8), rough=0.55), mt('manta_bot', tex('manta_bot', manta_bot, 512, seed=9), rough=0.6))
    mat_by(disc, lambda c, n: 0 if c.z >= 0 else 1)
    dark = mt('manta_dark', col='#1d2128', rough=0.55)
    lobes = [fin(f'lobe{s}', [(s * 0.28, 0.98, 0.02), (s * 0.48, 1.42, -0.06), (s * 0.4, 1.5, -0.08), (s * 0.22, 1.08, 0.0)], dark, 0.035, 0, 1) for s in (-1, 1)]
    tail = loft('tail', [(0, -1.15, 0.05), (0, -2.0, 0.03), (0, -3.2, 0.0)], [(0.04, 0.04, 0.04), (0.022, 0.022, 0.022), (0.006, 0.006, 0.006)], 8)
    finish(tail, dark)
    eyes = eye('eyeR', (0.52, 0.62, 0.06), 0.045, '#1a1a1a', (1, 0, 0.2)) + eye('eyeL', (-0.52, 0.62, 0.06), 0.045, '#1a1a1a', (-1, 0, 0.2))
    export('manta', [join([disc, *lobes, tail, *eyes], 'body')])


# ---------------------------------------------------------------- 가오리 3종
def ray_common(sid, S, y_front, y_back, th, top_fn, bot_col, tail_len, tail_col, round_=False, head=None, stripe=None):
    disc = ray_disc('disc', S, y_front, y_back, lambda s, v: th * (1 - s * s) ** (1.4 if round_ else 2.2) + th * 0.12 * (1 - s * s),
                    lambda s, v: th * 0.45 * (1 - s * s) ** 1.6)
    ys = [y_front(0), y_back(0)]
    planar_uv(disc, 0, 1, (-S, S, ys[1], ys[0]))
    finish(disc, mt(f'{sid}_top', tex(f'{sid}_top', top_fn, 512, seed=hash(sid) % 99), rough=0.5),
           mt(f'{sid}_bot', col=bot_col, rough=0.6))
    mat_by(disc, lambda c, n: 0 if c.z >= 0 else 1)
    tm = mt(f'{sid}_tail', tex(f'{sid}_tailtex', stripe, 128) if stripe else None, col=tail_col, rough=0.5)
    y0 = ys[1] + 0.05
    r0 = 0.05 * S if round_ else 0.025 * S
    tail = loft('tail', [(0, y0, 0.02), (0, y0 - tail_len * 0.5, 0.01), (0, y0 - tail_len, 0.0)], [(r0, r0 * 0.8, r0 * 0.6), (r0 * 0.5, r0 * 0.4, r0 * 0.3), (r0 * 0.1, r0 * 0.1, r0 * 0.1)], 8)
    finish(tail, tm)
    parts = [disc, tail]
    if head:
        parts.append(head())
    ex = 0.13 * S if round_ else 0.11 * S
    ey = ys[0] - (ys[0] - ys[1]) * 0.25
    ez = th * 1.3
    parts += eye('eyeR', (ex, ey, ez), 0.05 * S * (0.6 if not round_ else 1), '#3a2a10', (0.3, 0, 1)) + eye('eyeL', (-ex, ey, ez), 0.05 * S * (0.6 if not round_ else 1), '#3a2a10', (-0.3, 0, 1))
    export(sid, [join(parts, 'body')])


@species
def build_stingray():
    # 푸른점가오리: 황갈색 원반에 선명한 파란 점, 꼬리에 파란 줄 두 개
    def top(U, K, N):
        col = mix(C('#a07c45'), C('#c49a5a'), N)
        cen = random_centers(55, 12, 0.9)
        d1, d2, idx = cells_pattern(U, K, cen)
        return mix(col, C('#2f7bf0'), smooth(0.03, 0.018, d1))
    ray_common('stingray', 0.3, lambda s: 0.33 * math.sqrt(max(0, 1 - s * s)) ** 0.9, lambda s: -0.3 * math.sqrt(max(0, 1 - s * s)) ** 0.9,
               0.045, top, '#f1ece0', 0.5, '#9a7a48', round_=True,
               stripe=lambda U, K, N: np.where((np.abs(U - 0.25) < 0.06)[..., None] | (np.abs(U - 0.75) < 0.06)[..., None], C('#2f7bf0'), full(U.shape, C('#9a7a48'))))


@species
def build_eagleray():
    # 점박이매가오리: 남색 등에 흰 점, 오리부리 같은 주둥이, 아주 긴 꼬리
    def top(U, K, N):
        col = mix(C('#1c2433'), C('#2b3448'), N)
        cen = random_centers(140, 21, 0.8)
        d1, d2, idx = cells_pattern(U, K, cen, aspect=2.0)
        return mix(col, C('#f2f5f8'), smooth(0.016, 0.009, d1))

    def head():
        h = loft('head', [(0, 0.52, 0.02), (0, 0.68, 0.0), (0, 0.8, -0.02)], [(0.12, 0.08, 0.06), (0.09, 0.05, 0.04), (0.04, 0.02, 0.02)], 16)
        return finish(h, mt('eagle_head', col='#232c3d', rough=0.5), sub=1)
    ray_common('eagleray', 1.2, lambda s: 0.5 - 0.85 * abs(s) ** 1.1, lambda s: -0.62 + 0.3 * abs(s) ** 0.7, 0.12, top, '#f4f6f8', 2.6, '#1c2433', head=head)


@species
def build_batray():
    # 박쥐가오리: 짙은 갈색 몸에 머리가 볼록
    def top(U, K, N):
        return mix(C('#2e2924'), C('#463d33'), N) * (0.9 + 0.2 * (np.sin(U * 30 + K * 10) > 0.8)[..., None])

    def head():
        h = sphere('head', (0, 0.3, 0.012), (0.15, 0.15, 0.055), 20, 12)
        return finish(h, mt('bat_head', col='#2a2520', rough=0.6))
    ray_common('batray', 0.75, lambda s: 0.42 - 0.62 * abs(s) ** 1.1, lambda s: -0.45 + 0.25 * abs(s) ** 0.7, 0.1, top, '#ece6dc', 1.2, '#2e2924', head=head)


# ---------------------------------------------------------------- 대왕조개
def clam_shell_tex(U, K, N):
    ridge = np.abs(np.sin(U * math.pi * 5))
    col = mix(C('#b8ab8c'), C('#efe6cf'), smooth(0.2, 0.9, ridge))
    growth = (np.sin(K * 70 + N * 4) > 0.6)
    col = mix(col, C('#8c7f62'), growth * 0.35)
    return col * (0.88 + 0.24 * N[..., None])


def clam_mantle_tex(U, K, N):
    col = mix(C('#0e6a83'), C('#1b8ea6'), N)
    lines = np.sin(K * 60 + np.sin(U * 25) * 2) > 0.5
    col = np.where(lines[..., None], mix(col, C('#38b6c8'), 0.6), col)
    spots = np.sin(U * 120) * np.sin(K * 140) > 0.7
    col = np.where(spots[..., None], C('#a5f0ff'), col)
    return mix(col, C('#2a3f9a'), smooth(0.35, 0.5, np.abs(U - 0.5)) * 0.6)


@species
def build_giantclam():
    Rx, Rz, Ly = 0.32, 0.55, 0.62
    sm = mt('clam_shell', tex('clam_shell', clam_shell_tex, 512, seed=14), rough=0.75)
    parts = []
    for s, nm in ((1, 'R'), (-1, 'L')):
        def f(u, v, s=s):
            t = u * 2 - 1  # 길이 방향
            a = v  # 0 경첩 → 1 입구
            prof = math.sqrt(max(0, 1 - t * t)) ** 0.8
            zig = math.cos(t * math.pi * 5)
            zig = math.copysign(abs(zig) ** 0.6, zig)
            fold = 1 + 0.16 * zig * math.sin(math.pi * a) ** 0.6
            x = s * (0.02 + Rx * math.sin(math.pi * a * 0.92) * prof * fold)
            z = Rz * (1 - math.cos(math.pi * a * 0.92)) / 2 * prof * (1 + 0.16 * s * zig * a ** 3)
            return (x, t * Ly, z)
        v = surface(f'shell{nm}', 64, 14, f)
        finish(v, sm, solid=0.025)
        parts.append(pivot(v, (s * 0.02, 0, 0)))
    mantle = sphere('mantle', (0, 0, Rz * 0.84), (0.2, 0.56, 0.07), 40, 12)
    deform(mantle, lambda p: (p.x * (1 + 0.15 * math.sin(p.y * 30)), p.y, p.z))
    planar_uv(mantle, 0, 1)
    finish(mantle, mt('clam_mantle', tex('clam_mantle', clam_mantle_tex, 512, seed=15), rough=0.3, emit='#0b4f63', emit_k=0.35))
    parts.append(pivot(mantle, (0, 0, Rz * 0.86)))
    export('giantclam', parts)


# ---------------------------------------------------------------- 문어
def octo_skin(U, K, N):
    up = up_of(U)
    col = mix(C('#c9785a'), C('#9a4a32'), smooth(-0.3, 0.5, up))
    col = mix(col, C('#6e2f20'), smooth(0.55, 0.75, N) * 0.6)
    warts = np.sin(U * 160) * np.sin(K * 140) > 0.75
    col = np.where((warts & (up > -0.3))[..., None], mix(col, C('#e8b090'), 0.5), col)
    return col


def octo_arm(U, K, N):
    up = up_of(U)
    col = mix(C('#c9785a'), C('#9a4a32'), smooth(-0.2, 0.6, up))
    col = mix(col, C('#6e2f20'), smooth(0.55, 0.75, N) * 0.5)
    col = mix(col, C('#f0c8b0'), smooth(-0.35, -0.6, up))
    sucker = (np.abs(np.sin(K * 70)) > 0.6) & (up < -0.7)
    return np.where(sucker[..., None], C('#fbe4d6'), col)


@species
def build_octopus():
    skin = mt('octo_skin', tex('octo_skin', octo_skin, 512, seed=16), rough=0.6)
    arm_m = mt('octo_arm', tex('octo_arm', octo_arm, 256, 512, seed=17), rough=0.6)
    mantle = loft('mantle', [(0, -0.42, 0.52), (0, -0.3, 0.5), (0, -0.12, 0.42), (0, 0.02, 0.3), (0, 0.1, 0.2)],
                  [(0.02, 0.02, 0.02), (0.22, 0.2, 0.18), (0.27, 0.26, 0.22), (0.2, 0.18, 0.16), (0.16, 0.12, 0.1)], 28, caps=(True, False))
    head = sphere('head', (0, 0.12, 0.2), (0.19, 0.17, 0.13), 24, 14)
    finish(mantle, skin, sub=1)
    finish(head, skin)
    eyes = []
    for s in (1, -1):
        bump = sphere(f'lid{s}', (s * 0.13, 0.12, 0.28), (0.06, 0.06, 0.055), 14, 10)
        finish(bump, skin)
        eyes += [bump] + eye(f'eye{s}', (s * 0.16, 0.13, 0.3), 0.032, '#d8b040', (s, 0.2, 0.3), (0.2, 0.62, 0.22))
    body = pivot(join([mantle, head, *eyes], 'body'), (0, 0, 0.15))
    parts = [body]
    for i in range(8):
        a = (i / 8) * TAU + 0.2
        pts = []
        for k in range(14):
            t = k / 13
            r = 0.1 + t * 0.85
            curl = smooth(0.6, 1.0, t) * 1.6
            pts.append((math.sin(a + curl * 0.6) * r, math.cos(a + curl * 0.6) * r, 0.13 - min(t, 0.25) * 0.4 + smooth(0.7, 1, t) * 0.12))
        secs = [(0.055 * (1 - t * 0.9), 0.045 * (1 - t * 0.9), 0.04 * (1 - t * 0.9)) for t in (k / 13 for k in range(14))]
        arm = loft(f'arm{i}', catmull(pts, 26), [lerp_list(secs, j / 25) for j in range(26)], 10, caps=(False, True), ref_up=(0, 0, 1))
        finish(arm, arm_m)
        parts.append(pivot(arm, (0, 0, 0.12)))
    export('octopus', parts)


# ---------------------------------------------------------------- 보름달물해파리
def jelly_tex(U, K, N):
    # 평면 UV(위에서 본 모습): 가운데 네잎 생식소, 방사관, 가장자리
    x, y = U * 2 - 1, K * 2 - 1
    r = np.sqrt(x * x + y * y)
    th = np.arctan2(y, x)
    col = mix(C('#e6f4fb'), C('#cfe8f3'), N * 0.6)
    canals = np.abs(np.sin(th * 8)) < 0.05 + 0.02 * r
    col = np.where((canals & (r > 0.3))[..., None], C('#b8d6e6'), col)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        cx, cy = 0.2 * math.cos(a), 0.2 * math.sin(a)
        d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
        ring = np.abs(d - 0.11) < 0.035
        col = np.where((ring & (d < 0.16))[..., None], mix(C('#f3a6cf'), C('#e07ab0'), N), col)
    return mix(col, C('#f7fbfe'), smooth(0.85, 0.98, r))


@species
def build_moonjelly():
    m = mt('jelly_bell', tex('jelly_bell', jelly_tex, 512, seed=18), rough=0.15, emit='#9bd3e8', emit_k=0.25)
    R = 0.22

    def bell_fn(u, v):
        a = u * TAU
        ph = v * math.pi * 0.47
        lobe = 1 + 0.035 * math.cos(a * 16) * smooth(0.6, 1, v)
        r = R * math.sin(ph) * lobe
        z = R * 0.55 * math.cos(ph) - R * 0.12
        return (r * math.cos(a), r * math.sin(a), z)
    bell = surface('bell_s', 64, 14, bell_fn, wrap_u=True)
    planar_uv(bell, 0, 1, (-R * 1.05, R * 1.05, -R * 1.05, R * 1.05))
    finish(bell, m, solid=0.008)
    bell = pivot(bell, (0, 0, 0))
    bell.name = 'bell'
    tm = mt('jelly_tent', col='#eaf6fc', rough=0.2, emit='#9bd3e8', emit_k=0.2)
    pm = mt('jelly_arm', col='#f6d3e6', rough=0.25, emit='#d08ab0', emit_k=0.2)
    strands = []
    for i in range(48):
        a = TAU * i / 48
        x, y = R * 1.0 * math.cos(a), R * 1.0 * math.sin(a)
        pts = [(x, y, -R * 0.12), (x * 1.02 + 0.01 * math.sin(i), y * 1.02, -0.12), (x * 0.98, y * 0.98 + 0.01 * math.cos(i), -0.24)]
        t = loft(f't{i}', catmull(pts, 6), [(0.003, 0.003, 0.003)] * 5 + [(0.001, 0.001, 0.001)], 4, caps=(False, True))
        finish(t, tm, smooth_shade=False)
        strands.append(t)
    for i in range(4):
        a = TAU * i / 4 + math.pi / 4
        pts = [(0, 0, -0.02)]
        for k in range(1, 9):
            t = k / 8
            pts.append((math.cos(a) * (0.02 + t * 0.03) + 0.012 * math.sin(t * 9 + i), math.sin(a) * (0.02 + t * 0.03) + 0.012 * math.cos(t * 9 + i), -0.02 - t * 0.26))
        arm = loft(f'oral{i}', catmull(pts, 18), [(0.016 * (1 - j / 20), 0.005, 0.005) for j in range(18)], 6, caps=(True, True),
                   radial=lambda jf, k: 1 + 0.35 * math.sin(k * 60))
        finish(arm, pm)
        strands.append(arm)
    tent = join(strands, 'tent')
    export('moonjelly', [bell, tent])


# ---------------------------------------------------------------- 남방큰돌고래
def dolphin_tex(U, K, N):
    up = up_of(U)
    col = mix(C('#e8e4e4'), C('#8b97a3'), smooth(-0.55, -0.15, up))
    cape = up > 0.35 + 0.15 * np.sin(K * 7) - smooth(0.05, 0.25, K) * 0.3
    col = np.where(cape[..., None], mix(C('#5f6b78'), C('#4d5866'), N), col)
    col = mix(col, C('#6c7884'), smooth(0.25, 0.4, up) * (~cape) * 0.6)
    belly_spots = (np.sin(U * 200) * np.sin(K * 150) > 0.9) & (up < -0.5) & (K > 0.25) & (K < 0.6)
    col = np.where(belly_spots[..., None], C('#4a5560'), col)
    mouth = (K > 0.02) & (K < 0.11) & (np.abs(up + 0.15 + (K - 0.02) * 1.5) < 0.04)
    return np.where(mouth[..., None], C('#3a4450'), col * (0.95 + 0.1 * N[..., None]))


@species
def build_dolphin():
    skin = mt('dolphin_skin', tex('dolphin_skin', dolphin_tex, 512, seed=19), rough=0.28, spec=0.7)
    finm = mt('dolphin_fin', col='#56626f', rough=0.3)
    L = 2.4
    ks = [0, 0.04, 0.09, 0.13, 0.2, 0.32, 0.45, 0.6, 0.75, 0.88, 0.96, 1.0]
    sec = [(0.02, 0.02, 0.02), (0.05, 0.045, 0.045), (0.07, 0.06, 0.07), (0.15, 0.17, 0.12), (0.24, 0.27, 0.22), (0.3, 0.32, 0.29),
           (0.29, 0.31, 0.28), (0.22, 0.25, 0.22), (0.13, 0.17, 0.13), (0.06, 0.1, 0.07), (0.04, 0.06, 0.04), (0.02, 0.02, 0.02)]
    path = [(0, L / 2 - k * L * 0.94, (0.04 if k < 0.12 else 0) - (0.02 * k)) for k in ks]
    body = loft('torso', path, sec, 32)
    finish(body, skin, sub=1)
    dorsal = fin('dorsal', [(0, 0.05, 0.28), (0, -0.12, 0.6), (0, -0.25, 0.62), (0, -0.2, 0.5), (0, -0.4, 0.22)], finm, 0.035, 0, 2)
    fl = fin('fluke', [(0, -0.98, 0.0), (0.44, -1.2, 0.0), (0.4, -1.3, 0.0), (0.06, -1.22, 0), (0, -1.18, 0), (-0.06, -1.22, 0), (-0.4, -1.3, 0), (-0.44, -1.2, 0)], finm, 0.03, 0, 2)
    pects = [fin(f'pect{s}', [(s * 0.2, 0.45, -0.15), (s * 0.5, 0.25, -0.3), (s * 0.48, 0.18, -0.31), (s * 0.2, 0.3, -0.2)], finm, 0.03, 0, 2) for s in (-1, 1)]
    eyes = eye('eyeR', (0.17, 0.88, 0.02), 0.022, '#1a1410', (1, 0.1, 0)) + eye('eyeL', (-0.17, 0.88, 0.02), 0.022, '#1a1410', (-1, 0.1, 0))
    export('dolphin', [join([body, dorsal, fl, *pects, *eyes], 'body')])


# ---------------------------------------------------------------- 해마
@species
def build_seahorse():
    def tx(U, K, N):
        col = mix(C('#e0a810'), C('#f6c94a'), N)
        rings = np.abs(np.sin(K * math.pi * 26)) < 0.18
        col = np.where(rings[..., None], C('#b07a08'), col)
        dots = np.sin(U * 90) * np.sin(K * 120) > 0.8
        return np.where(dots[..., None], C('#fff1c0'), col)
    m = mt('seahorse_skin', tex('seahorse_skin', tx, 256, 512, seed=20), rough=0.5)
    spine = [(0, -0.02, 0.5), (0, -0.06, 0.44), (0, -0.05, 0.37), (0, -0.02, 0.3), (0, 0.0, 0.22), (0, -0.02, 0.15), (0, -0.05, 0.09),
             (0, -0.08, 0.04), (0, -0.07, 0.0), (0, -0.03, -0.02), (0, 0.0, 0.0), (0, -0.02, 0.03)]
    rad = [0.045, 0.045, 0.06, 0.075, 0.07, 0.055, 0.04, 0.03, 0.022, 0.017, 0.013, 0.008]
    pts = catmull(spine, 60)
    secs = [(lerp_list(rad, i / 59) * 0.8, lerp_list(rad, i / 59), lerp_list(rad, i / 59)) for i in range(60)]
    body = loft('trunk', pts, secs, 12, nexp=3.0, ref_up=(0, 1, 0), radial=lambda jf, k: 1 + 0.12 * abs(math.sin(k * math.pi * 26)))
    finish(body, m)
    head = sphere('head', (0, -0.01, 0.52), (0.034, 0.05, 0.04), 16, 10)
    snout = loft('snout', [(0, 0.02, 0.51), (0, 0.08, 0.495), (0, 0.13, 0.485)], [(0.016, 0.018, 0.018), (0.012, 0.013, 0.013), (0.014, 0.015, 0.015)], 10)
    crown = cone('crown', (0, -0.03, 0.55), (0, -0.035, 0.6), 0.018, 0.006, 6)
    for o in (head, snout, crown):
        finish(o, m)
    eyes = eye('eyeR', (0.03, 0.0, 0.53), 0.012, '#4a3a10', (1, 0.2, 0)) + eye('eyeL', (-0.03, 0.0, 0.53), 0.012, '#4a3a10', (-1, 0.2, 0))
    body = join([body, head, snout, crown, *eyes], 'body')
    fm = mt('seahorse_fin', col='#fde68a', rough=0.4)
    fn = fin('fin', [(0, -0.07, 0.24), (0, -0.12, 0.27), (0, -0.11, 0.32), (0, -0.065, 0.31)], fm, 0.004, 0, 1)
    export('seahorse', [body, pivot(fn, (0, -0.07, 0.27))])


# ---------------------------------------------------------------- 바다사자
def sealion_tex(U, K, N):
    up = up_of(U)
    col = mix(C('#a3826a'), C('#5a4334'), smooth(-0.5, 0.3, up))
    col = mix(col, C('#3e2c22'), smooth(0.4, 0.9, up) * 0.5)
    col = mix(col, C('#7a5c48'), smooth(0.0, 0.12, K) * 0 + (K < 0.12) * 0.3)
    return col * (0.92 + 0.16 * N[..., None])


@species
def build_sealion():
    skin = mt('sealion_skin', tex('sealion_skin', sealion_tex, 512, seed=22), rough=0.32, spec=0.7)
    flip = mt('sealion_flip', col='#2f241d', rough=0.45)
    L = 1.9
    ks = [0, 0.03, 0.08, 0.14, 0.22, 0.35, 0.5, 0.65, 0.8, 0.92, 1.0]
    sec = [(0.02, 0.02, 0.02), (0.06, 0.06, 0.05), (0.1, 0.1, 0.09), (0.12, 0.13, 0.11), (0.14, 0.15, 0.15), (0.26, 0.27, 0.27),
           (0.29, 0.3, 0.29), (0.24, 0.25, 0.24), (0.15, 0.15, 0.13), (0.08, 0.07, 0.06), (0.03, 0.03, 0.02)]
    path = [(0, L / 2 - k * L, 0.04 * math.sin(k * 6) if k < 0.3 else 0) for k in ks]
    body = loft('torso', path, sec, 28)
    finish(body, skin, sub=1)
    nose = sphere('nose', (0, 0.955, 0.01), (0.03, 0.02, 0.022), 10, 8)
    finish(nose, mt('sealion_nose', col='#1c1410', rough=0.3))
    ears = [cone(f'ear{s}', (s * 0.085, 0.78, 0.08), (s * 0.1, 0.74, 0.12), 0.012, 0.004, 5) for s in (-1, 1)]
    for e in ears:
        finish(e, flip)
    hind = [fin(f'hind{s}', [(s * 0.07, -0.78, -0.03), (s * 0.22, -1.2, -0.06), (s * 0.12, -1.26, -0.05), (s * 0.02, -0.92, -0.03)], flip, 0.03, 0, 2) for s in (-1, 1)]
    eyes = eye('eyeR', (0.09, 0.82, 0.07), 0.028, '#0b0b0b', (1, 0.4, 0.2)) + eye('eyeL', (-0.09, 0.82, 0.07), 0.028, '#0b0b0b', (-1, 0.4, 0.2))
    parts = [join([body, nose, *ears, *hind, *eyes], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        f = fin(f'flip{nm}', [(s * 0.2, 0.42, -0.12), (s * 0.68, 0.3, -0.2), (s * 0.62, 0.18, -0.2), (s * 0.2, 0.26, -0.12)], flip, 0.04, 0, 2)
        parts.append(pivot(f, (s * 0.22, 0.35, -0.12)))
    export('sealion', parts)


# ---------------------------------------------------------------- 해달 (배를 위로 하고 누워 떠 있음)
@species
def build_otter():
    def fur(U, K, N):
        up = up_of(U)
        col = mix(C('#4a3222'), C('#6b4a32'), N)
        streak = np.sin(K * 300 + N * 20) * 0.5 + 0.5
        col = col * (0.85 + 0.25 * streak[..., None])
        return mix(col, C('#7a5a40'), smooth(0.3, 0.9, up) * 0.4)  # 배(위로 누운 쪽) 조금 밝게
    fm = mt('otter_fur', tex('otter_fur', fur, 512, seed=23), rough=0.85)
    hm = mt('otter_head', tex('otter_head', lambda U, K, N: mix(C('#cdb898'), C('#e6d8c0'), N) * (0.9 + 0.15 * (np.sin(U * 200 + K * 80) > 0.5)[..., None]), 256, seed=24), rough=0.85)
    dark = mt('otter_dark', col='#2b1d12', rough=0.6)
    # 등이 아래(-Z), 배가 위(+Z): loft 기준 위쪽 법선을 아래로 두어 질감의 '등' 이 물속을 향하게
    body = loft('torso', [(0, 0.55, 0.0), (0, 0.35, 0.0), (0, 0.0, -0.01), (0, -0.35, 0.0), (0, -0.6, 0.0)],
                [(0.08, 0.08, 0.08), (0.17, 0.13, 0.13), (0.21, 0.15, 0.15), (0.17, 0.12, 0.12), (0.08, 0.06, 0.06)], 24, ref_up=(0, 0, -1))
    finish(body, fm, sub=1)
    head = sphere('head', (0, 0.66, 0.03), (0.13, 0.14, 0.11), 22, 14)
    finish(head, hm)
    muzzle = sphere('muzzle', (0, 0.79, 0.03), (0.06, 0.05, 0.045), 14, 10)
    finish(muzzle, hm)
    nose = sphere('nose', (0, 0.83, 0.06), (0.025, 0.015, 0.016), 10, 8)
    finish(nose, dark)
    tail = loft('tail', [(0, -0.55, 0.0), (0, -0.75, 0.01), (0, -0.95, 0.02)], [(0.06, 0.025, 0.025), (0.055, 0.022, 0.022), (0.02, 0.01, 0.01)], 12)
    finish(tail, fm)
    paws = [sphere(f'paw{s}', (s * 0.08, 0.33, 0.15), (0.045, 0.06, 0.035), 12, 8) for s in (-1, 1)]
    for p in paws:
        finish(p, dark)
    rock = sphere('rock', (0, 0.28, 0.19), (0.055, 0.04, 0.03), 12, 8)
    finish(rock, mt('otter_rock', col='#8b8b8b', rough=0.9))
    feet = [fin(f'foot{s}', [(s * 0.08, -0.45, 0.05), (s * 0.2, -0.6, 0.1), (s * 0.12, -0.68, 0.1), (s * 0.04, -0.55, 0.06)], dark, 0.02, 0, 1) for s in (-1, 1)]
    eyes = eye('eyeR', (0.06, 0.76, 0.1), 0.017, '#0b0b0b', (0.6, 0.3, 0.6)) + eye('eyeL', (-0.06, 0.76, 0.1), 0.017, '#0b0b0b', (-0.6, 0.3, 0.6))
    export('otter', [join([body, head, muzzle, nose, tail, *paws, rock, *feet, *eyes], 'body')])


# ---------------------------------------------------------------- 보라성게
@species
def build_urchin():
    bm = mt('urchin_test', tex('urchin_test', lambda U, K, N: np.where((np.sin(U * 120) * np.sin(K * 80) > 0.6)[..., None], C('#c084fc'), mix(C('#4c1d95'), C('#6b21a8'), N)), 256, seed=25), rough=0.5)
    sm = mt('urchin_spine', col='#5b21b6', rough=0.4, spec=0.7)
    body = sphere('test', (0, 0, 0.0), (0.07, 0.07, 0.055), 20, 12)
    finish(body, bm)
    spines = []
    n = 110
    for i in range(n):
        y = 1 - (i / (n - 1)) * 1.25
        r = math.sqrt(max(0, 1 - y * y))
        a = i * 2.39996
        d = Vector((math.cos(a) * r, math.sin(a) * r, max(-0.15, y))).normalized()
        base = Vector((d.x * 0.065, d.y * 0.065, d.z * 0.05))
        ln = 0.11 + 0.03 * math.sin(i * 1.7)
        c = cone(f's{i}', base, base + d * ln, 0.0055, 0.0, 5)
        c.data.materials.append(sm)
        spines.append(c)
    export('urchin', [join([body, *spines], 'body')])


# ---------------------------------------------------------------- 혹등고래
def humpback_tex(U, K, N):
    up = up_of(U)
    col = mix(C('#262b31'), C('#343a42'), N)
    pleats = (up < -0.35) & (K < 0.45)
    col = np.where(pleats[..., None], np.where((np.abs(np.sin(U * 220)) < 0.35)[..., None], C('#c9cdd2'), C('#eef0f2')), col)
    blot = (fbm(U.shape[0], U.shape[1], (8, 6), seed=31) > 0.62) & (up < -0.1)
    col = np.where(blot[..., None], mix(col, C('#e6e9ec'), 0.7), col)
    knobs = (np.sin(U * 120) * np.sin(K * 90) > 0.85) & (K < 0.12) & (up > 0)
    return np.where(knobs[..., None], C('#4a5058'), col)


@species
def build_humpback():
    skin = mt('humpback_skin', tex('humpback_skin', humpback_tex, 1024, seed=26), rough=0.5)
    finm = mt('humpback_fin', tex('humpback_fin', lambda U, K, N: mix(C('#e8ebee'), C('#2e343b'), smooth(0.3, 0.7, U + N * 0.3 - 0.15)), 256, seed=27), rough=0.5)
    dark = mt('humpback_dark', col='#2b3138', rough=0.5)
    L = 12
    ks = [0, 0.03, 0.08, 0.15, 0.25, 0.35, 0.5, 0.65, 0.78, 0.88, 0.95, 1.0]
    sec = [(0.25, 0.15, 0.2), (0.6, 0.35, 0.5), (0.95, 0.6, 0.85), (1.25, 0.95, 1.2), (1.45, 1.2, 1.45), (1.5, 1.3, 1.45),
           (1.35, 1.25, 1.25), (1.0, 0.95, 0.9), (0.6, 0.65, 0.55), (0.32, 0.4, 0.3), (0.2, 0.25, 0.18), (0.1, 0.1, 0.08)]
    path = [(0, L / 2 - k * L * 0.93, -0.25 * math.sin(k * math.pi)) for k in ks]
    body = loft('torso', path, sec, 36)
    finish(body, skin, sub=1)
    dorsal = fin('dorsal', [(0, -1.0, 1.05), (0, -1.5, 1.45), (0, -1.9, 1.4), (0, -2.0, 1.0)], dark, 0.12, 0, 2)
    fl = fin('fluke', [(0, -4.9, -0.1), (1.0, -5.3, -0.1), (2.0, -5.6, -0.05), (1.8, -6.0, -0.05), (1.2, -5.8, -0.1), (0.6, -6.1, -0.1), (0, -5.85, -0.1),
                       (-0.6, -6.1, -0.1), (-1.2, -5.8, -0.1), (-1.8, -6.0, -0.05), (-2.0, -5.6, -0.05), (-1.0, -5.3, -0.1)], dark, 0.14, 0, 2)
    knobs = []
    for i in range(16):
        y = 5.6 - (i // 2) * 0.32
        x = (0.25 + (i % 2) * 0.25) * (1 if i % 4 < 2 else -1)
        k = sphere(f'k{i}', (x, y, 0.38 + 0.05 * (i // 2)), (0.07, 0.07, 0.05), 8, 6)
        finish(k, dark)
        knobs.append(k)
    eyes = eye('eyeR', (1.02, 3.6, -0.15), 0.07, '#1a1410', (1, 0, 0)) + eye('eyeL', (-1.02, 3.6, -0.15), 0.07, '#1a1410', (-1, 0, 0))
    parts = [join([body, dorsal, fl, *knobs, *eyes], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        pts = [(s * 1.1, 2.8, -0.6)]
        for i in range(9):  # 앞 가장자리의 혹(울퉁불퉁)
            t = (i + 1) / 9
            pts.append((s * (1.1 + t * 3.1), 2.8 - t * 1.0 + (0.08 if i % 2 else -0.02), -0.6 - t * 0.3))
        pts += [(s * 4.1, 1.6, -0.9), (s * 2.5, 1.85, -0.75), (s * 1.1, 2.0, -0.6)]
        f = fin(f'fin{nm}', pts, finm, 0.14, 0, 2)
        parts.append(pivot(f, (s * 1.15, 2.4, -0.65)))
    export('humpback', parts)


# ---------------------------------------------------------------- 곰치 (바위 구멍에서 머리만)
@species
def build_moray():
    def rock_tx(U, K, N):
        col = mix(C('#5d564b'), C('#7a7062'), N)
        return mix(col, C('#4f6b3a'), smooth(0.55, 0.8, K + N * 0.3) * 0.6)

    def eel_tx(U, K, N):
        up = up_of(U)
        cen = random_centers(260, 33, 0.9)
        d1, d2, idx = cells_pattern(U, K * 3, [(u, k * 3) for u, k in cen])
        col = mix(C('#6b7a35'), C('#8a9440'), N)
        col = np.where((d2 - d1 < 0.04)[..., None], C('#2a3118'), col)
        return mix(col, C('#b5b878'), smooth(-0.4, -0.9, up) * 0.5)
    rock = bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=1, location=(0, 0, 0))
    rock = bpy.context.active_object
    rock.name = 'rock'
    deform(rock, lambda p: (p.x * 0.75 * (1 + 0.12 * math.sin(p.y * 5 + p.z * 3)), p.y * 0.62 * (1 + 0.1 * math.sin(p.x * 6)), max(p.z, -0.3) * 0.48 * (1 + 0.15 * math.sin(p.x * 4 + p.y * 7))))
    deform(rock, lambda p: (p.x, p.y - 0.25, p.z + 0.18))
    planar_uv(rock, 0, 2)
    finish(rock, mt('moray_rock', tex('moray_rock', rock_tx, 512, seed=34), rough=0.95))
    cave = sphere('cave', (0, 0.12, 0.3), (0.12, 0.08, 0.1), 14, 10)
    finish(cave, mt('moray_cave', col='#151512', rough=1.0))
    pts = catmull([(0, -0.1, 0.25), (0, 0.06, 0.45), (0, 0.22, 0.58), (0, 0.38, 0.62), (0, 0.5, 0.62)], 30)
    secs = [(0.055, 0.07, 0.07)] * 24 + [(0.05, 0.065, 0.06), (0.045, 0.06, 0.05), (0.04, 0.05, 0.04), (0.03, 0.035, 0.03), (0.02, 0.02, 0.02), (0.008, 0.008, 0.008)]
    eel = loft('eelbody', pts, secs, 16, caps=(False, True), ref_up=(0, 0, 1))
    finish(eel, mt('moray_skin', tex('moray_skin', eel_tx, 256, 512, seed=35), rough=0.35, spec=0.7))
    jaw = loft('jaw', [(0, 0.36, 0.585), (0, 0.44, 0.575), (0, 0.5, 0.585)], [(0.04, 0.012, 0.01), (0.032, 0.01, 0.01), (0.01, 0.005, 0.005)], 10)
    finish(jaw, mt('moray_mouth', col='#e9dfc0', rough=0.5))
    eyes = eye('eyeR', (0.04, 0.44, 0.66), 0.014, '#e0c020', (1, 0.3, 0.3)) + eye('eyeL', (-0.04, 0.44, 0.66), 0.014, '#e0c020', (-1, 0.3, 0.3))
    eel = pivot(join([eel, jaw, *eyes], 'eel'), (0, -0.1, 0.3))
    export('moray', [join([rock, cave], 'rock'), eel])


# ---------------------------------------------------------------- 점박이 정원장어 (한 마리; 앱에서 여러 마리로)
@species
def build_gardeneel():
    def tx(U, K, N):
        col = mix(C('#efe8d4'), C('#ddd3b8'), N)
        cen = random_centers(90, 36, 0.9)
        d1, d2, idx = cells_pattern(U, K * 4, [(u, k * 4) for u, k in cen])
        col = np.where((d1 < 0.06)[..., None], C('#26241f'), col)
        return col
    m = mt('gardeneel_skin', tex('gardeneel_skin', tx, 128, 512, seed=37), rough=0.45)
    pts = catmull([(0, 0, 0), (0, -0.01, 0.2), (0, 0.01, 0.36), (0, 0.04, 0.44), (0, 0.08, 0.46)], 24)
    secs = [(0.012, 0.012, 0.012)] * 20 + [(0.011, 0.012, 0.011), (0.009, 0.01, 0.009), (0.006, 0.006, 0.006), (0.002, 0.002, 0.002)]
    body = loft('eel', pts, secs, 8, caps=(False, True))
    finish(body, m)
    eyes = eye('eyeR', (0.009, 0.07, 0.465), 0.006, '#1a1a1a', (1, 0.5, 0.2)) + eye('eyeL', (-0.009, 0.07, 0.465), 0.006, '#1a1a1a', (-1, 0.5, 0.2))
    export('gardeneel', [join([body, *eyes], 'body')])


# ---------------------------------------------------------------- 갑오징어
@species
def build_cuttlefish():
    def mantle_tx(U, K, N):
        up = up_of(U)
        col = mix(C('#d9c4a0'), C('#8a6a48'), smooth(-0.3, 0.5, up))
        zebra = (np.sin(K * 70 + np.abs(U - 0.5) * 30 + N * 3) > 0.35) & (up > 0.1)
        col = np.where(zebra[..., None], C('#4f3626'), col)
        spots = (np.sin(U * 140) * np.sin(K * 120) > 0.82) & (up > 0)
        return np.where(spots[..., None], C('#f3ecdc'), col)
    m = mt('cuttle_skin', tex('cuttle_skin', mantle_tx, 512, seed=38), rough=0.45)
    arm_m = mt('cuttle_arm', col='#b8946a', rough=0.5)
    mantle = loft('mantle', [(0, -0.27, 0.0), (0, -0.18, 0.0), (0, 0.0, 0.0), (0, 0.15, 0.0), (0, 0.22, 0.0)],
                  [(0.02, 0.015, 0.015), (0.09, 0.055, 0.045), (0.11, 0.07, 0.055), (0.1, 0.065, 0.05), (0.075, 0.05, 0.04)], 24, caps=(True, False))
    finish(mantle, m, sub=1)
    head = sphere('head', (0, 0.25, 0.0), (0.075, 0.07, 0.05), 18, 12)
    finish(head, m)
    eyes = []
    for s in (1, -1):
        eyes += eye(f'eye{s}', (s * 0.065, 0.25, 0.025), 0.026, '#cdb070', (s, 0.1, 0.4), (0.18, 0.5, 0.3))
    arms = []
    for i in range(8):
        a = TAU * i / 8
        b = (math.cos(a) * 0.03, 0.28, math.sin(a) * 0.022)
        tip = (math.cos(a) * 0.05, 0.42 + 0.02 * math.sin(i), math.sin(a) * 0.035 - 0.01)
        c = loft(f'arm{i}', catmull([b, ((b[0] + tip[0]) / 2, 0.35, (b[2] + tip[2]) / 2 - 0.005), tip], 8), [(0.014 * (1 - j / 8), 0.012 * (1 - j / 8), 0.012 * (1 - j / 8)) for j in range(8)], 6, caps=(False, True))
        finish(c, arm_m)
        arms.append(c)
    body = join([mantle, head, *eyes, *arms], 'body')
    skirt = sphere('skirt', (0, -0.03, 0.0), (0.135, 0.255, 0.008), 40, 6)
    deform(skirt, lambda p: (p.x, p.y, p.z + 0.006 * math.sin(math.atan2(p.y, p.x) * 18)))
    planar_uv(skirt, 0, 1)
    finish(skirt, mt('cuttle_skirt', tex('cuttle_skirt', lambda U, K, N: mix(C('#9a7a5a'), C('#f1e6cf'), smooth(0.3, 0.45, np.sqrt((U - 0.5) ** 2 + ((K - 0.5) * 0.55) ** 2))), 256), rough=0.4))
    export('cuttlefish', [body, pivot(skirt, (0, -0.03, 0))])


# ---------------------------------------------------------------- 오징어 (무리용 한 마리)
@species
def build_squid():
    def tx(U, K, N):
        col = mix(C('#f6e2d6'), C('#e8b8a0'), N)
        dots = np.sin(U * 110 + N * 4) * np.sin(K * 160) > 0.6
        return np.where(dots[..., None], C('#a8402a'), col)
    m = mt('squid_skin', tex('squid_skin', tx, 256, seed=39), rough=0.3, spec=0.7)
    mantle = loft('mantle', [(0, -0.3, 0), (0, -0.2, 0), (0, 0.0, 0), (0, 0.1, 0)], [(0.005, 0.005, 0.005), (0.035, 0.035, 0.035), (0.055, 0.055, 0.05), (0.05, 0.05, 0.045)], 16, caps=(True, False))
    finish(mantle, m, sub=1)
    fins_ = [fin(f'fin{s}', [(0, -0.3, 0), (s * 0.12, -0.2, 0), (0, -0.1, 0)], mt('squid_fin', col='#f0c7b4', rough=0.35), 0.006, 0, 1) for s in (-1, 1)]
    head = sphere('head', (0, 0.13, 0), (0.042, 0.05, 0.038), 14, 10)
    finish(head, m)
    eyes = eye('eyeR', (0.04, 0.14, 0.01), 0.02, '#cfd8ff', (1, 0, 0)) + eye('eyeL', (-0.04, 0.14, 0.01), 0.02, '#cfd8ff', (-1, 0, 0))
    arm_m = mt('squid_arm', col='#e9b8a4', rough=0.4)
    arms = []
    for i in range(10):
        a = TAU * i / 8
        ln = 0.3 if i >= 8 else 0.18
        b = (math.cos(a) * 0.02 if i < 8 else (0.012 if i == 8 else -0.012), 0.17, math.sin(a) * 0.02 if i < 8 else -0.01)
        t = (b[0] * 1.6, 0.17 + ln, b[2] * 1.6)
        c = loft(f'arm{i}', catmull([b, ((b[0] + t[0]) / 2, 0.17 + ln / 2, (b[2] + t[2]) / 2), t], 6), [(0.007 * (1 - j / 6), 0.007 * (1 - j / 6), 0.007 * (1 - j / 6)) for j in range(6)], 5, caps=(False, True))
        finish(c, arm_m)
        arms.append(c)
    export('squid', [join([mantle, *fins_, head, *eyes, *arms], 'body')])


# ---------------------------------------------------------------- 갯민숭달팽이 3마리 (색이 다름)
@species
def build_nudibranch():
    variants = [('#3a3fd0', '#f97316', '#fde68a'), ('#f8fafc', '#f97316', '#a855f7'), ('#1d3fb8', '#facc15', '#f8fafc')]
    parts = []
    for n, (body_c, gill_c, rim_c) in enumerate(variants):
        def tx(U, K, N, body_c=body_c, rim_c=rim_c, n=n):
            up = up_of(U)
            col = full(U.shape, C(body_c))
            col = mix(col, C(rim_c), smooth(0.05, -0.1, up) * (up > -0.6))
            if n == 2:
                col = np.where((np.sin(U * 90) * np.sin(K * 70) > 0.8)[..., None] & (up > 0)[..., None], C('#facc15'), col)
            if n == 0:
                col = np.where((np.abs(U - 0.5) < 0.015)[..., None], C('#f8fafc'), col)
            return mix(col, C('#ffffff'), smooth(-0.85, -1.0, up) * 0.5)
        m = mt(f'nudi{n}', tex(f'nudi{n}', tx, 256, seed=40 + n), rough=0.35, spec=0.7)
        gm = mt(f'nudi{n}_gill', col=gill_c, rough=0.4)
        body = loft(f'b{n}', [(0, 0.085, 0.01), (0, 0.06, 0.016), (0, 0.0, 0.018), (0, -0.06, 0.014), (0, -0.09, 0.008)],
                    [(0.012, 0.008, 0.006), (0.03, 0.017, 0.008), (0.034, 0.02, 0.008), (0.028, 0.015, 0.007), (0.008, 0.005, 0.004)], 20,
                    radial=lambda jf, k: 1 + 0.12 * math.sin(k * 40) * (abs(math.cos(jf * TAU)) > 0.6))
        finish(body, m, sub=1)
        rh = [cone(f'rh{n}{s}', (s * 0.01, 0.06, 0.03), (s * 0.013, 0.07, 0.055), 0.0045, 0.0015, 6) for s in (-1, 1)]
        gills = []
        for i in range(8):
            a = TAU * i / 8
            gills.append(cone(f'g{n}{i}', (math.cos(a) * 0.006, -0.05 + math.sin(a) * 0.006, 0.03), (math.cos(a) * 0.018, -0.05 + math.sin(a) * 0.018, 0.05), 0.004, 0.001, 5))
        for o in rh + gills:
            o.data.materials.append(gm)
        parts.append(join([body, *rh, *gills], f'n{n}'))
    export('nudibranch', parts)


# ---------------------------------------------------------------- 게
@species
def build_crab():
    def shell_tx(U, K, N):
        col = mix(C('#c2410c'), C('#9a3412'), smooth(0.3, 0.7, N))
        spots = np.sin(U * 70) * np.sin(K * 60) > 0.75
        col = np.where(spots[..., None], C('#f59e5b'), col)
        return mix(col, C('#fdba74'), smooth(0.4, 0.5, np.abs(U - 0.5)) * 0)
    sm = mt('crab_shell', tex('crab_shell', shell_tx, 256, seed=43), rough=0.45, spec=0.6)
    lm = mt('crab_leg', col='#c2410c', rough=0.5)
    tm = mt('crab_tip', col='#2a1a10', rough=0.4)
    cara = sphere('cara', (0, 0, 0.1), (0.16, 0.12, 0.055), 32, 16)
    deform(cara, lambda p: (p.x * (1 + 0.15 * max(0, p.y - 0.1) / 0.12), p.y + 0.02 * (1 - (p.x / 0.18) ** 2), (p.z - 0.1) * (0.4 if p.z < 0.1 else 1) + 0.1))
    planar_uv(cara, 0, 1)
    finish(cara, sm)
    parts = [cara]
    for s in (-1, 1):
        for i in range(4):
            y = 0.04 - i * 0.045
            pts = [(s * 0.13, y, 0.09), (s * 0.22, y - 0.005, 0.14), (s * 0.3, y - 0.01, 0.06), (s * 0.33, y - 0.015, 0.0)]
            leg = loft(f'leg{s}{i}', catmull(pts, 10), [(0.014, 0.012, 0.012)] * 6 + [(0.011, 0.01, 0.01), (0.008, 0.007, 0.007), (0.005, 0.005, 0.005), (0.002, 0.002, 0.002)], 6, caps=(False, True))
            finish(leg, lm)
            parts.append(leg)
        arm = loft(f'arm{s}', catmull([(s * 0.1, 0.09, 0.1), (s * 0.17, 0.15, 0.12), (s * 0.13, 0.22, 0.11)], 8), [(0.02, 0.018, 0.018)] * 8, 8, caps=(False, False))
        finish(arm, lm)
        palm = sphere(f'palm{s}', (s * 0.12, 0.26, 0.11), (0.045, 0.06, 0.035), 16, 10)
        finish(palm, sm)
        f1 = cone(f'fa{s}', (s * 0.105, 0.3, 0.12), (s * 0.095, 0.36, 0.115), 0.014, 0.003, 8)
        f2 = cone(f'fb{s}', (s * 0.135, 0.3, 0.1), (s * 0.115, 0.355, 0.1), 0.012, 0.003, 8)
        for o in (f1, f2):
            o.data.materials.append(tm)
        stalk = cone(f'st{s}', (s * 0.035, 0.1, 0.13), (s * 0.04, 0.11, 0.165), 0.007, 0.006, 6)
        stalk.data.materials.append(lm)
        parts += [arm, palm, f1, f2, stalk] + eye(f'eye{s}', (s * 0.04, 0.11, 0.17), 0.011, '#111111', (0, 0, 1))
    export('crab', [join(parts, 'body')])


# ---------------------------------------------------------------- 닭새우 (스파이니 랍스터)
@species
def build_lobster():
    def tx(U, K, N):
        up = up_of(U)
        col = mix(C('#7a2a14'), C('#9a3a1e'), N)
        bands = np.abs(np.sin(K * math.pi * 7)) < 0.12
        col = np.where((bands & (K > 0.4))[..., None], C('#f3d9a8'), col)
        spots = (np.sin(U * 90) * np.sin(K * 90) > 0.75) & (up > -0.2)
        col = np.where(spots[..., None], C('#f6e3b8'), col)
        return mix(col, C('#d9a070'), smooth(-0.4, -0.9, up) * 0.6)
    m = mt('lobster_shell', tex('lobster_shell', tx, 256, 512, seed=44), rough=0.45, spec=0.6)
    lm = mt('lobster_leg', col='#a34a26', rough=0.5)
    ks = [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]
    sec = [(0.03, 0.03, 0.025), (0.07, 0.065, 0.05), (0.085, 0.075, 0.055), (0.08, 0.065, 0.05), (0.07, 0.055, 0.045), (0.065, 0.05, 0.04),
           (0.06, 0.045, 0.035), (0.052, 0.04, 0.03), (0.045, 0.032, 0.025), (0.03, 0.02, 0.018)]
    path = [(0, 0.22 - k * 0.6, 0.08 - 0.02 * k) for k in ks]
    body = loft('shell', path, sec, 20, radial=lambda jf, k: 1 + (0.08 * abs(math.sin(k * math.pi * 7)) if k > 0.4 else 0))
    finish(body, m, sub=1)
    fan = fin('fan', [(0, -0.36, 0.06), (0.09, -0.44, 0.06), (0.05, -0.48, 0.06), (0, -0.46, 0.06), (-0.05, -0.48, 0.06), (-0.09, -0.44, 0.06)], lm, 0.008, 0, 1)
    spines = []
    for i in range(10):
        x = (0.03 + 0.03 * (i % 3)) * (1 if i % 2 else -1)
        y = 0.2 - (i // 2) * 0.04
        c = cone(f'sp{i}', (x, y, 0.13), (x * 1.2, y + 0.02, 0.16), 0.008, 0.0, 5)
        c.data.materials.append(lm)
        spines.append(c)
    horns = [cone(f'h{s}', (s * 0.03, 0.2, 0.12), (s * 0.05, 0.26, 0.17), 0.015, 0.002, 6) for s in (-1, 1)]
    for h in horns:
        h.data.materials.append(m)
    legs = []
    for s in (-1, 1):
        for i in range(5):
            y = 0.12 - i * 0.045
            lg = loft(f'leg{s}{i}', catmull([(s * 0.06, y, 0.06), (s * 0.15, y + 0.01, 0.08), (s * 0.21, y + 0.02, 0.0)], 8), [(0.008, 0.008, 0.008)] * 6 + [(0.005, 0.005, 0.005), (0.002, 0.002, 0.002)], 5, caps=(False, True))
            finish(lg, lm)
            legs.append(lg)
    eyes = eye('eyeR', (0.035, 0.2, 0.13), 0.012, '#111111', (1, 0.3, 0.2)) + eye('eyeL', (-0.035, 0.2, 0.13), 0.012, '#111111', (-1, 0.3, 0.2))
    body = join([body, fan, *spines, *horns, *legs, *eyes], 'body')
    am = mt('lobster_ant', tex('lobster_ant', lambda U, K, N: np.where((np.abs(np.sin(K * 90)) < 0.25)[..., None], C('#f3d9a8'), full(U.shape, C('#8a3418'))), 64, 256), rough=0.45)
    ants = []
    for s in (-1, 1):
        a = loft(f'ant{s}', catmull([(s * 0.035, 0.22, 0.12), (s * 0.12, 0.5, 0.2), (s * 0.28, 0.8, 0.18), (s * 0.4, 1.05, 0.1)], 24),
                 [(0.022 * (1 - j / 24) + 0.002,) * 3 for j in range(24)], 8, caps=(False, True))
        finish(a, am)
        ants.append(a)
    export('lobster', [body, pivot(join(ants, 'ant'), (0, 0.22, 0.12))])


# ---------------------------------------------------------------- 해삼
@species
def build_seacucumber():
    def tx(U, K, N):
        up = up_of(U)
        col = mix(C('#3a2a1c'), C('#5a4028'), N)
        col = mix(col, C('#9a7a5a'), smooth(-0.3, -0.7, up))
        tips = (np.sin(U * 60) * np.sin(K * 50) > 0.82) & (up > -0.2)
        return np.where(tips[..., None], C('#d8a868'), col)
    m = mt('cuke_skin', tex('cuke_skin', tx, 256, 512, seed=45), rough=0.8)
    pm = mt('cuke_papilla', col='#6a4a30', rough=0.8)
    pts = catmull([(0, 0.27, 0.04), (0.02, 0.1, 0.05), (-0.01, -0.1, 0.05), (0, -0.27, 0.04)], 30)
    secs = [(0.03 + 0.04 * math.sin(math.pi * (i / 29)) ** 0.6, 0.025 + 0.035 * math.sin(math.pi * (i / 29)) ** 0.6, 0.02 + 0.02 * math.sin(math.pi * (i / 29)) ** 0.6) for i in range(30)]
    body = loft('cuke', pts, secs, 20, radial=lambda jf, k: 1 + 0.08 * max(0, math.sin(jf * 70) * math.sin(k * 60)))
    finish(body, m, sub=1)
    paps = spikes_on(body, 46, 0.022, 0.008, pm, lambda co, no: no.z > 0.25, seed=45)
    export('seacucumber', [join([body, *paps], 'body')])


# ---------------------------------------------------------------- 전복
@species
def build_abalone():
    def tx(U, K, N):
        x, y = U - 0.72, K - 0.5
        r = np.sqrt(x * x + y * y)
        th = np.arctan2(y, x)
        spiral = np.sin(r * 90 + th * 2)
        col = mix(C('#6b5a3a'), C('#8a7a4a'), spiral * 0.5 + 0.5)
        col = mix(col, C('#4f6a4a'), smooth(0.55, 0.8, N) * 0.5)
        holes = (np.abs(U - 0.25) < 0.04) & (np.abs(np.sin(K * 45)) > 0.85)
        return np.where(holes[..., None], C('#1a1612'), col)
    m = mt('abalone_shell', tex('abalone_shell', tx, 256, seed=46), rough=0.6)
    shell = sphere('shell', (0, 0, 0), (0.11, 0.15, 0.045), 32, 12)
    deform(shell, lambda p: (p.x + 0.02 * (p.z / 0.045) * (p.x > 0), p.y, max(p.z, 0.0) * (1 + 0.4 * max(0, p.x / 0.11))))
    planar_uv(shell, 0, 1)
    finish(shell, m)
    foot = sphere('foot', (0, 0, 0.004), (0.116, 0.156, 0.012), 32, 6)
    planar_uv(foot, 0, 1)
    finish(foot, mt('abalone_foot', tex('abalone_foot', lambda U, K, N: np.where((np.sin(np.arctan2(K - 0.5, U - 0.5) * 60) > 0)[..., None], C('#2f2a20'), full(U.shape, C('#d6c9a0'))), 128), rough=0.6))
    export('abalone', [join([shell, foot], 'body')])


# ---------------------------------------------------------------- 멍게 (한 개; 앱에서 무리로)
@species
def build_seasquirt():
    def tx(U, K, N):
        col = mix(C('#d9481a'), C('#f26a24'), N)
        col = mix(col, C('#b22a14'), smooth(0.4, 0.0, K) * 0.6)
        return col
    m = mt('squirt_skin', tex('squirt_skin', tx, 256, seed=47), rough=0.55)
    km = mt('squirt_knob', col='#d9501e', rough=0.55)
    body = sphere('bulb', (0, 0, 0.075), (0.06, 0.06, 0.08), 24, 16)
    deform(body, lambda p: (p.x * (0.7 + 0.3 * (p.z / 0.15)), p.y * (0.7 + 0.3 * (p.z / 0.15)), p.z))
    finish(body, m)
    knobs = spikes_on(body, 50, 0.012, 0.0095, km, lambda co, no: co.z > 0.02 and co.z < 0.14, seed=47)
    sip = []
    for s, h in ((1, 0.165), (-1, 0.158)):
        c = loft(f'siph{s}', [(s * 0.018, 0, 0.135), (s * 0.02, 0, h), (s * 0.021, 0, h + 0.008)], [(0.01, 0.01, 0.01), (0.009, 0.009, 0.009), (0.007, 0.007, 0.007)], 8,
                 caps=(False, True), ref_up=(1, 0, 0), radial=lambda jf, k: 1 + 0.3 * math.cos(jf * TAU * 4) * k)
        finish(c, mt(f'squirt_siph{s}', col='#ee6a2a', rough=0.5))
        sip.append(c)
    export('seasquirt', [join([body, *knobs, *sip], 'body')])


# ---------------------------------------------------------------- 바다이구아나 (갈라파고스)
@species
def build_marineiguana():
    def skin(U, K, N):
        up = up_of(U)
        col = mix(C('#2a2a28'), C('#3b3a35'), N)
        # 섬마다 다른 붉은빛·초록빛 얼룩 (번식기 수컷처럼 살짝)
        blot = smooth(0.55, 0.8, N) * smooth(0.12, 0.3, K) * smooth(0.75, 0.5, K)
        col = mix(col, C('#7a3a2c'), blot * 0.55 * smooth(-0.6, 0.2, up))
        col = mix(col, C('#4f5a36'), smooth(0.35, 0.15, N) * 0.35)
        # 머리 위에 하얗게 말라붙은 소금 (코로 소금을 내뿜어서)
        col = mix(col, C('#d8d3c8'), smooth(0.13, 0.04, K) * smooth(0.1, 0.7, up) * (0.6 + 0.4 * N))
        grain = (np.sin(U * 900) * np.sin(K * 700) > 0.6)[..., None] * 0.08
        return col * (0.9 + 0.2 * N[..., None]) + grain
    sk = mt('iguana_skin', tex('iguana_skin', skin, 1024, seed=61), rough=0.75)
    dark = mt('iguana_dark', col='#1d1c1a', rough=0.7)
    claw = mt('iguana_claw', col='#4a453c', rough=0.5)
    L = 1.25
    ks = [0, 0.03, 0.07, 0.12, 0.17, 0.22, 0.3, 0.4, 0.48, 0.55, 0.65, 0.75, 0.86, 1.0]
    # 너비, 윗높이, 아랫높이: 뭉툭한 머리 → 굵은 몸 → 옆으로 납작한 긴 꼬리
    sec = [(0.02, 0.02, 0.015), (0.045, 0.04, 0.03), (0.06, 0.055, 0.04), (0.065, 0.06, 0.045), (0.055, 0.05, 0.045), (0.08, 0.06, 0.055),
           (0.11, 0.075, 0.07), (0.115, 0.08, 0.07), (0.09, 0.07, 0.06), (0.06, 0.07, 0.055), (0.04, 0.065, 0.05), (0.028, 0.055, 0.04),
           (0.018, 0.04, 0.03), (0.006, 0.01, 0.008)]
    path = [(0.02 * math.sin(k * 9) * (k > 0.45), 0.42 - k * L, 0.01 * (k < 0.2)) for k in ks]
    body = loft('torso', path, sec, 26)
    finish(body, sk, sub=1)
    # 등의 가시 볏
    crest = []
    for i in range(26):
        k = 0.1 + i * 0.026
        y = 0.42 - k * L
        hgt = 0.035 * (1 - abs(k - 0.32) * 1.6) + 0.012
        hgt = max(0.01, hgt)
        top = 0.06 + 0.02 * (k > 0.2) - 0.01 * max(0, k - 0.5) * 3
        crest.append(cone(f'spike{i}', (0, y, top), (0, y - 0.01, top + hgt), 0.011, 0.0, 4))
    for c in crest:
        finish(c, dark, smooth_shade=False)
    eyes = eye('eyeR', (0.045, 0.36, 0.035), 0.012, '#5a3a20', (1, 0.3, 0.3)) + eye('eyeL', (-0.045, 0.36, 0.035), 0.012, '#5a3a20', (-1, 0.3, 0.3))
    nos = [sphere(f'nos{s}', (s * 0.015, 0.42, 0.02), (0.006, 0.005, 0.005), 8, 6) for s in (-1, 1)]
    for n in nos:
        finish(n, dark)
    parts = [join([body, *crest, *eyes, *nos], 'body')]
    # 다리 4개: 헤엄칠 땐 몸에 붙이고 꼬리로만 나아감
    for s, nm in ((1, 'R'), (-1, 'L')):
        for fy, tag in ((0.16, 'F'), (-0.12, 'B')):
            hip = (s * 0.09, fy, -0.02)
            leg = loft(f'leg{tag}{nm}', [hip, (s * 0.17, fy - 0.04, -0.05), (s * 0.22, fy - 0.1, -0.06)],
                       [(0.03, 0.025, 0.025), (0.022, 0.02, 0.02), (0.016, 0.012, 0.012)], 10, ref_up=(0, 0, 1))
            finish(leg, sk, sub=1)
            claws = [cone(f'claw{tag}{nm}{j}', (s * 0.22, fy - 0.1, -0.06), (s * (0.24 + 0.012 * j), fy - 0.15 - 0.01 * abs(j - 2), -0.065), 0.006, 0.0, 4) for j in range(5)]
            for c in claws:
                finish(c, claw)
            parts.append(pivot(join([leg, *claws], f'leg{tag}{nm}'), hip))
    export('marineiguana', parts)


# ---------------------------------------------------------------- 갈라파고스펭귄
@species
def build_penguin():
    def feathers(U, K, N):
        up = up_of(U)
        black = C('#17191c')
        white = C('#eef0f2')
        col = mix(white, black, smooth(-0.35, -0.1, up))
        # 머리는 검고, 눈 뒤에서 목까지 하얀 줄이 휘어 내려감
        head = smooth(0.24, 0.2, K)
        col = mix(col, black, head)
        stripe_k = 0.13 + 0.1 * smooth(0.6, -0.9, up)
        stripe = smooth(0.016, 0.006, np.abs(K - stripe_k)) * smooth(0.75, 0.4, up)
        col = mix(col, white, stripe)
        # 가슴을 가로지르는 검은 띠와 배의 검은 점
        band = smooth(0.02, 0.008, np.abs(K - 0.31)) * smooth(-0.1, -0.4, up)
        col = mix(col, black, band)
        dots = (np.sin(U * 260 + N * 9) * np.sin(K * 210) > 0.93) * smooth(-0.2, -0.6, up) * (K > 0.36) * (K < 0.8)
        col = mix(col, black, dots * 0.8)
        return col * (0.94 + 0.1 * N[..., None])
    fm = mt('penguin_feather', tex('penguin_feather', feathers, 1024, seed=62), rough=0.55, spec=0.4)
    dark = mt('penguin_dark', col='#121314', rough=0.45)
    beak_m = mt('penguin_beak', col='#1c1c1e', rough=0.35)
    pink = mt('penguin_pink', col='#c9858a', rough=0.5)
    L = 0.52
    ks = [0, 0.05, 0.12, 0.2, 0.28, 0.4, 0.55, 0.7, 0.82, 0.92, 1.0]
    sec = [(0.02, 0.02, 0.02), (0.04, 0.042, 0.038), (0.05, 0.052, 0.048), (0.052, 0.05, 0.05), (0.07, 0.065, 0.07), (0.095, 0.085, 0.095),
           (0.1, 0.088, 0.1), (0.088, 0.075, 0.085), (0.06, 0.05, 0.055), (0.035, 0.028, 0.03), (0.008, 0.006, 0.006)]
    path = [(0, 0.26 - k * L, 0.01 * math.sin(k * 3)) for k in ks]
    body = loft('torso', path, sec, 28)
    finish(body, fm, sub=1)
    beak = cone('beak', (0, 0.255, 0.01), (0, 0.33, 0.0), 0.016, 0.002, 10)
    finish(beak, beak_m)
    base = sphere('beakbase', (0, 0.248, -0.002), (0.014, 0.01, 0.008), 10, 8)
    finish(base, pink)
    eyes = eye('eyeR', (0.032, 0.235, 0.025), 0.008, '#3a1a12', (1, 0.3, 0.3)) + eye('eyeL', (-0.032, 0.235, 0.025), 0.008, '#3a1a12', (-1, 0.3, 0.3))
    feet = [fin(f'foot{s}', [(s * 0.02, -0.2, -0.04), (s * 0.06, -0.28, -0.05), (s * 0.03, -0.3, -0.05), (s * 0.0, -0.26, -0.045)], pink, 0.008, 0, 1) for s in (-1, 1)]
    tail = cone('tail', (0, -0.24, 0.0), (0, -0.3, 0.01), 0.025, 0.003, 8)
    finish(tail, dark)
    parts = [join([body, beak, base, *eyes, *feet, tail], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        f = fin(f'flip{nm}', [(s * 0.085, 0.12, 0.01), (s * 0.2, 0.06, 0.0), (s * 0.24, -0.04, -0.005), (s * 0.21, -0.05, -0.005), (s * 0.09, 0.02, 0.0)], dark, 0.012, 0, 2)
        parts.append(pivot(f, (s * 0.088, 0.09, 0.01)))
    export('penguin', parts)


# ================================================================
if __name__ == '__main__':
    for sid, fn in BUILDERS.items():
        if ONLY and sid not in ONLY:
            continue
        clear_scene()
        fn()
