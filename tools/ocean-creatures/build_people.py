# 바닷속 사람(제주 해녀) GLB 생성기 (Blender 5.x)
#
#   "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --factory-startup \
#       --python tools/ocean-creatures/build_people.py -- <repo_root> [haenyeo]
#
# build_creatures.py 의 도우미와 좌표 규칙을 그대로 씀: Blender +Y 머리, +Z 등(위), X 오른쪽.
# 엎드려 헤엄치는 자세로 만들고, 팔은 앞으로 뻗은 모양(자맥질할 때 자세)·다리는 뒤로 곧게.
# 움직이는 부위는 이름 붙은 노드(armL·armR·legL·legR)로 내보내고 노드 원점이 관절(어깨·엉덩이)입니다.
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_creatures as B  # noqa: E402
from build_creatures import C, fbm, mix, smooth, clear_scene, tex, mt, up_of, loft, sphere, cone, fin, join, pivot, export, finish  # noqa: E402

B.BUILDERS.clear()
species = B.species
TAU = math.tau


def suit_tex(U, K, N):
    """검은 고무 잠수복: 고운 네오프렌 결 + 옆구리 이음선 + 무릎·팔꿈치가 조금 닳아 밝음."""
    h, w = U.shape
    fine = fbm(h, w, (60, 60), 7)
    col = mix(C('#101216'), C('#1c1f25'), N * 0.6 + fine * 0.4)
    seam = np.minimum(np.abs(U - 0.25), np.abs(U - 0.75))
    stitch = (seam < 0.006) & (np.sin(K * 900) > -0.2)
    col = np.where((seam < 0.012)[..., None], mix(col, C('#2c3038'), 0.8), col)
    col = np.where(stitch[..., None], C('#3a3f48'), col)
    return col


def face_tex(U, K, N):
    col = mix(C('#c48f70'), C('#d6a587'), N)
    cheek = smooth(0.25, 0.0, np.abs(U - 0.5)) * 0.15
    return mix(col, C('#d98a74'), cheek)


def place_along(obj, d, dist, center):
    """+Z 를 d 쪽으로 돌리고 center + d*dist 에 놓음."""
    q = Vector((0, 0, 1)).rotation_difference(Vector(d).normalized())
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = q
    obj.location = Vector(center) + Vector(d).normalized() * dist
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def cylinder(name, r, depth, verts=28):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth)
    o = bpy.context.active_object
    o.name = name
    return o


def torus(name, R, r, seg=40, ring=10):
    bpy.ops.mesh.primitive_torus_add(major_segments=seg, minor_segments=ring, major_radius=R, minor_radius=r)
    o = bpy.context.active_object
    o.name = name
    return o


@species
def build_haenyeo():
    suit = mt('haenyeo_suit', tex('haenyeo_suit', suit_tex, 512, seed=71, cells=(10, 18)), rough=0.42, spec=0.55)
    skin = mt('haenyeo_skin', tex('haenyeo_skin', face_tex, 128, seed=72), rough=0.6)
    rubber = mt('haenyeo_rubber', col='#2a2e35', rough=0.5)
    glass = mt('haenyeo_glass', col='#a9dcec', rough=0.04, spec=1.0, emit='#4fa9c2', emit_k=0.25)
    lips = mt('haenyeo_lips', col='#9c5a50', rough=0.5)
    glove = mt('haenyeo_glove', col='#3b3f46', rough=0.55)
    lead = mt('haenyeo_lead', col='#8d939a', rough=0.35, metal=0.75)
    belt = mt('haenyeo_belt', col='#1d2026', rough=0.6)
    fin_m = mt('haenyeo_fin', tex('haenyeo_fin', lambda U, K, N: mix(C('#e8861c'), C('#f2a23a'), N) * (0.85 + 0.15 * (np.sin(U * 40) > 0)[..., None]), 128, seed=73), rough=0.45)
    steel = mt('haenyeo_steel', col='#b9c1c9', rough=0.28, metal=0.9)

    # ---- 몸통: 목 → 어깨 → 가슴 → 허리 → 엉덩이 (가슴·배가 아래 -Z)
    # 어깨 너비 ≈ 엉덩이 너비, 허리는 잘록하게, 가슴·배 쪽(아래)이 등보다 도톰
    path = [(0, 0.63, 0.0), (0, 0.565, 0.0), (0, 0.47, -0.006), (0, 0.37, -0.01), (0, 0.26, -0.002), (0, 0.15, 0.004), (0, 0.06, 0.002), (0, 0.0, -0.004)]
    secs = [(0.055, 0.05, 0.052), (0.165, 0.072, 0.068), (0.178, 0.078, 0.1), (0.15, 0.072, 0.1), (0.118, 0.066, 0.075), (0.148, 0.084, 0.08), (0.158, 0.088, 0.078), (0.118, 0.066, 0.058)]
    torso = loft('torso', path, secs, 28, nexp=2.2)
    finish(torso, suit, sub=1)

    # ---- 머리: 고무 두건 + 얼굴 + 왕눈 물안경 + 고무줄
    hc = Vector((0, 0.74, 0.015))
    head = sphere('head', hc, (0.088, 0.1, 0.098), 28, 18)
    finish(head, suit)
    d = Vector((0, 0.55, -0.835)).normalized()  # 얼굴이 보는 쪽 (앞·아래)
    face = sphere('face', hc + d * 0.06, (0.062, 0.05, 0.062), 20, 14, rot=(math.atan2(d.y, -d.z), 0, 0))
    finish(face, skin)
    rim = place_along(cylinder('maskrim', 0.05, 0.03), d, 0.098, hc)
    finish(rim, rubber)
    lens = place_along(cylinder('masklens', 0.042, 0.01), d, 0.114, hc)
    finish(lens, glass, smooth_shade=False)
    strap_axis = d.cross(Vector((1, 0, 0))).normalized()
    strap = place_along(torus('strap', 0.09, 0.009), strap_axis, 0.0, hc)
    finish(strap, rubber)
    d2 = Vector((0, 0.2, -0.98)).normalized()
    mouth = sphere('mouth', hc + d2 * 0.085 + Vector((0, 0.02, 0)), (0.018, 0.008, 0.006), 12, 8)
    finish(mouth, lips)
    neck = loft('neck', [(0, 0.6, 0.0), (0, 0.67, 0.005)], [(0.054, 0.05, 0.052), (0.056, 0.05, 0.055)], 16, caps=(False, False))
    finish(neck, suit)

    # ---- 납벨트: 허리에 두른 띠 + 납덩이 네 개
    # 몸 단면을 그대로 따라 감싸는 띠 (허리 바로 아래, 몸보다 살짝 두툼)
    BW, BU, BL, BY = 0.121, 0.069, 0.078, 0.235
    band = loft('belt', [(0, BY + 0.028, -0.002), (0, BY - 0.028, -0.001)], [(BW, BU, BL), (BW + 0.004, BU + 0.002, BL + 0.002)], 32, nexp=2.2, caps=(False, False))
    finish(band, belt, solid=0.008)
    weights = []
    for i, a in enumerate((0.35, 1.1, math.pi - 1.1, math.pi - 0.35)):  # 등 쪽 둘레
        x = math.cos(a) * (BW + 0.01)
        z = math.sin(a) * (BU + 0.01)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, BY, z))
        w = bpy.context.active_object
        w.name = f'lead{i}'
        w.scale = (0.028, 0.032, 0.016)
        w.rotation_euler = (0, -a + math.pi / 2, 0)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        bev = w.modifiers.new('bev', 'BEVEL')
        bev.width = 0.004
        bev.segments = 2
        finish(w, lead)
        weights.append(w)

    body = join([torso, head, face, rim, lens, strap, mouth, neck, band, *weights], 'body')
    parts = [body]

    # ---- 팔: 어깨에서 앞으로 쭉 (팔꿈치 살짝 굽힘) + 장갑 낀 손
    for s, nm in ((1, 'R'), (-1, 'L')):
        sh = (s * 0.172, 0.53, 0.005)
        ap = [sh, (s * 0.184, 0.65, -0.012), (s * 0.19, 0.79, -0.03), (s * 0.184, 0.93, -0.038), (s * 0.178, 1.05, -0.04)]
        asec = [(0.055, 0.05, 0.05), (0.048, 0.044, 0.045), (0.036, 0.033, 0.034), (0.04, 0.035, 0.036), (0.029, 0.025, 0.026)]
        arm = loft(f'arm{nm}', ap, asec, 18)
        finish(arm, suit, sub=1)
        hp = [(s * 0.18, 1.045, -0.04), (s * 0.18, 1.090, -0.045), (s * 0.178, 1.140, -0.05), (s * 0.175, 1.180, -0.055)]
        hand = loft(f'hand{nm}', hp, [(0.03, 0.02, 0.021), (0.04, 0.017, 0.02), (0.038, 0.013, 0.015), (0.026, 0.009, 0.01)], 14)
        finish(hand, glove, sub=1)
        thumb = loft(f'thumb{nm}', [(s * 0.155, 1.070, -0.05), (s * 0.14, 1.110, -0.065), (s * 0.142, 1.140, -0.072)], [(0.012, 0.011, 0.011), (0.01, 0.009, 0.009), (0.007, 0.006, 0.006)], 10)
        finish(thumb, glove)
        cuff = loft(f'cuff{nm}', [(s * 0.18, 1.030, -0.04), (s * 0.18, 1.055, -0.04)], [(0.033, 0.029, 0.03), (0.033, 0.029, 0.03)], 16)
        finish(cuff, rubber)
        bits = [arm, hand, thumb, cuff]
        if s == 1:
            # 빗창: 손에 쥔 납작한 쇠막대, 끝이 살짝 휘고 손잡이에 고리
            bar = loft('bitchang', [(0.178, 1.110, -0.06), (0.178, 1.230, -0.068), (0.178, 1.350, -0.074), (0.178, 1.410, -0.07)],
                       [(0.012, 0.004, 0.004), (0.011, 0.0035, 0.0035), (0.012, 0.003, 0.003), (0.006, 0.002, 0.002)], 8)
            finish(bar, steel, smooth_shade=False)
            ring = torus('bitring', 0.022, 0.004, 20, 6)
            ring.rotation_euler = (0, math.pi / 2, 0)
            ring.location = (0.178, 1.095, -0.06)
            bpy.ops.object.select_all(action='DESELECT')
            ring.select_set(True)
            bpy.context.view_layer.objects.active = ring
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            finish(ring, steel)
            bits += [bar, ring]
        a = join(bits, f'arm{nm}')
        parts.append(pivot(a, sh))

    # ---- 다리: 엉덩이에서 뒤로, 무릎 살짝 굽힘 + 오리발
    for s, nm in ((1, 'R'), (-1, 'L')):
        hip = (s * 0.085, 0.04, 0.0)
        lp = [hip, (s * 0.092, -0.15, 0.004), (s * 0.088, -0.36, 0.014), (s * 0.084, -0.55, 0.004), (s * 0.078, -0.72, -0.006)]
        lsec = [(0.085, 0.078, 0.078), (0.078, 0.068, 0.07), (0.052, 0.05, 0.052), (0.056, 0.05, 0.056), (0.035, 0.032, 0.033)]
        leg = loft(f'leg{nm}', lp, lsec, 20)
        finish(leg, suit, sub=1)
        shoe = loft(f'shoe{nm}', [(s * 0.078, -0.710, -0.006), (s * 0.078, -0.780, -0.03), (s * 0.078, -0.860, -0.045)],
                    [(0.04, 0.035, 0.035), (0.045, 0.026, 0.03), (0.048, 0.016, 0.02)], 16)
        finish(shoe, fin_m, sub=1)
        x = s * 0.078
        blade = fin(f'blade{nm}', [(x - 0.045, -0.830, -0.045), (x - 0.1, -1.080, -0.05), (x - 0.105, -1.240, -0.052), (x, -1.210, -0.052), (x + 0.105, -1.240, -0.052), (x + 0.1, -1.080, -0.05), (x + 0.045, -0.830, -0.045)], fin_m, 0.012, 0, 2)
        rails = [loft(f'rail{nm}{k}', [(x + k * 0.05, -0.830, -0.045), (x + k * 0.1, -1.100, -0.05), (x + k * 0.104, -1.230, -0.052)],
                      [(0.007, 0.008, 0.008), (0.006, 0.007, 0.007), (0.004, 0.004, 0.004)], 8) for k in (-1, 1)]
        for r_ in rails:
            finish(r_, fin_m)
        g = join([leg, shoe, blade, *rails], f'leg{nm}')
        parts.append(pivot(g, hip))

    export('haenyeo', parts)


if __name__ == '__main__':
    for sid, fn in B.BUILDERS.items():
        if not B.ONLY or sid in B.ONLY:
            clear_scene()
            fn()
