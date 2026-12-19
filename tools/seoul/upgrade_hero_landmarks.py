import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

MODELS_DIR = r"c:\Users\PC\Documents\gemini-workspace\solar-system\src\assets\models"


def get_or_create_mat(obj, name, rgba, roughness=0.45, metallic=0.2, emission=None, em_str=0.0):
    me = obj.data
    for idx, m in enumerate(me.materials):
        if m and m.name == name:
            return idx
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = em_str
    me.materials.append(mat)
    return len(me.materials) - 1


def xform_pt(cx, cy, ang, lx, ly, lz):
    c, s = math.cos(ang), math.sin(ang)
    return (cx + lx * c - ly * s, cy + lx * s + ly * c, lz)


def add_prism_ring(bm, mat_idx, pts_bot, pts_top, cap_bot=False, cap_top=False):
    n = len(pts_bot)
    vb = [bm.verts.new(p) for p in pts_bot]
    vt = [bm.verts.new(p) for p in pts_top]
    for i in range(n):
        j = (i + 1) % n
        try:
            f = bm.faces.new((vb[i], vb[j], vt[j], vt[i]))
            f.material_index = mat_idx
        except ValueError:
            pass
    if cap_top and n >= 3:
        try:
            f = bm.faces.new(vt)
            f.material_index = mat_idx
        except ValueError:
            pass
    if cap_bot and n >= 3:
        try:
            f = bm.faces.new(list(reversed(vb)))
            f.material_index = mat_idx
        except ValueError:
            pass
    return vb, vt


def add_box(bm, mat_idx, cx, cy, ang, lx0, lx1, ly0, ly1, z0, z1):
    bot = [
        xform_pt(cx, cy, ang, lx0, ly0, z0),
        xform_pt(cx, cy, ang, lx1, ly0, z0),
        xform_pt(cx, cy, ang, lx1, ly1, z0),
        xform_pt(cx, cy, ang, lx0, ly1, z0),
    ]
    top = [
        xform_pt(cx, cy, ang, lx0, ly0, z1),
        xform_pt(cx, cy, ang, lx1, ly0, z1),
        xform_pt(cx, cy, ang, lx1, ly1, z1),
        xform_pt(cx, cy, ang, lx0, ly1, z1),
    ]
    add_prism_ring(bm, mat_idx, bot, top, cap_bot=True, cap_top=True)


def add_cyl(bm, mat_idx, cx, cy, z0, z1, r0, r1, segs=12, cap_top=True):
    bot = [(cx + r0 * math.cos(2 * math.pi * k / segs), cy + r0 * math.sin(2 * math.pi * k / segs), z0) for k in range(segs)]
    top = [(cx + r1 * math.cos(2 * math.pi * k / segs), cy + r1 * math.sin(2 * math.pi * k / segs), z1) for k in range(segs)]
    add_prism_ring(bm, mat_idx, bot, top, cap_bot=True, cap_top=cap_top)


def add_cone(bm, mat_idx, cx, cy, z0, z1, r0, segs=12):
    bot = [bm.verts.new((cx + r0 * math.cos(2 * math.pi * k / segs), cy + r0 * math.sin(2 * math.pi * k / segs), z0)) for k in range(segs)]
    apex = bm.verts.new((cx, cy, z1))
    for k in range(segs):
        try:
            f = bm.faces.new((bot[k], bot[(k + 1) % segs], apex))
            f.material_index = mat_idx
        except ValueError:
            pass


def add_strut(bm, mat_idx, p0, p1, radius=0.45):
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    ln = d.length
    if ln < 0.05:
        return
    z_dir = d / ln
    up = Vector((0, 0, 1)) if abs(z_dir.z) < 0.9 else Vector((1, 0, 0))
    x_dir = up.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()
    segs = 6
    pb, pt = [], []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        off = (x_dir * math.cos(a) + y_dir * math.sin(a)) * radius
        pb.append(tuple(v0 + off))
        pt.append(tuple(v1 + off))
    add_prism_ring(bm, mat_idx, pb, pt, cap_bot=True, cap_top=True)


def remove_faces_where(bm, mw, pred):
    del_faces = [f for f in bm.faces if pred(mw @ f.calc_center_median())]
    if del_faces:
        bmesh.ops.delete(bm, geom=del_faces, context="FACES")


def rounded_square_ring(cx, cy, ang, half_w, chamfer, z, segs_corner=2):
    # Base corner centers
    inner = max(0.2, half_w - chamfer)
    corners = [
        (inner, -inner, -math.pi / 2, 0.0),
        (inner, inner, 0.0, math.pi / 2),
        (-inner, inner, math.pi / 2, math.pi),
        (-inner, -inner, math.pi, 3 * math.pi / 2),
    ]
    pts = []
    for ccx, ccy, a0, a1 in corners:
        for s in range(segs_corner + 1):
            a = a0 + (a1 - a0) * (s / segs_corner)
            lx = ccx + chamfer * math.cos(a)
            ly = ccy + chamfer * math.sin(a)
            pts.append(xform_pt(cx, cy, ang, lx, ly, z))
    return pts


def upgrade_lotte_and_magic_island():
    gpath = os.path.join(MODELS_DIR, "city-jamsil-lotte.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)
    obj = bpy.data.objects["JamsilLotte_Landmarks"]
    mw = obj.matrix_world.copy()
    inv_mw = mw.inverted()

    m_granite = get_or_create_mat(obj, "GraniteLight", (0.72, 0.72, 0.71, 1.0), 0.72, 0.05)
    m_steel = get_or_create_mat(obj, "SilverSteel", (0.76, 0.80, 0.85, 1.0), 0.25, 0.85)
    m_glass = get_or_create_mat(obj, "ObsGlass", (0.14, 0.28, 0.42, 1.0), 0.10, 0.65)
    m_blue = get_or_create_mat(obj, "CheongwadaeBlue", (0.08, 0.28, 0.56, 1.0), 0.32, 0.25)
    m_cyan = get_or_create_mat(obj, "NeonBridgeCyan", (0.18, 0.78, 0.96, 1.0), 0.25, 0.15, (0.18, 0.78, 0.96, 1.0), 1.4)
    m_warm = get_or_create_mat(obj, "NeonWarmSpot", (0.98, 0.84, 0.50, 1.0), 0.25, 0.10, (0.98, 0.84, 0.50, 1.0), 1.6)
    m_red = get_or_create_mat(obj, "BeaconRed", (0.95, 0.12, 0.12, 1.0), 0.3, 0.2, (0.95, 0.10, 0.10, 1.0), 2.5)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    # Remove old Lotte World Tower shaft/crown & old Magic Island castle
    cx_t, cy_t, base_z = 10085.0, -4305.0, -16.9
    cx_m, cy_m, m_z = 9975.0, -4545.0, -9.8
    remove_faces_where(
        bm,
        mw,
        lambda c: (math.hypot(c.x - cx_t, c.y - cy_t) < 42.0 and c.z > -18.0)
        or (math.hypot(c.x - cx_m, c.y - cy_m) < 34.0 and c.z > -19.5),
    )

    # Helper bm to build in world XY, then transform via inv_mw before merging
    nbm = bmesh.new()

    # --- 1. LOTTE WORLD TOWER (555m, smooth convex taper + diagrid + V-split lantern crown) ---
    ang_t = 0.32
    H_TOTAL = 555.0
    z_split = base_z + 458.0  # 441.1
    z_top = base_z + H_TOTAL  # 538.1
    levels = 24
    ring_prev = None
    prev_z = base_z
    for k in range(levels + 1):
        t = (k / levels) * (458.0 / H_TOTAL)  # 0..0.825
        z = base_z + t * H_TOTAL
        half_w = 34.5 * (1.0 - 0.68 * (t ** 1.08))
        chamfer = half_w * (0.24 + 0.10 * t)
        ring = rounded_square_ring(cx_t, cy_t, ang_t, half_w, chamfer, z, segs_corner=2)
        if ring_prev is not None:
            # Main glass curtain-wall tier
            mat_tier = m_cyan if k in (19, 20, 22) else m_glass
            add_prism_ring(nbm, mat_tier, ring_prev, ring, cap_bot=(k == 1), cap_top=False)
            # Horizontal mechanical/diagrid steel belt every 3 tiers
            if k % 3 == 0:
                belt_b = rounded_square_ring(cx_t, cy_t, ang_t, half_w + 0.55, chamfer, z - 1.4, segs_corner=2)
                belt_t = rounded_square_ring(cx_t, cy_t, ang_t, half_w + 0.55, chamfer, z + 1.4, segs_corner=2)
                add_prism_ring(nbm, m_steel, belt_b, belt_t, cap_bot=True, cap_top=True)
            # Exterior vertical steel diagrid ribs connecting corner pairs
            n_r = len(ring)
            for ri in range(0, n_r, 3):
                rj = (ri + (1 if k % 2 == 0 else -1)) % n_r
                add_strut(nbm, m_steel, ring_prev[ri], ring[rj], radius=0.48)
                add_strut(nbm, m_granite, ring_prev[ri], ring[ri], radius=0.38)
        ring_prev = ring
        prev_z = z

    # Glowing V-split twin-blade lantern crown (458m .. 555m)
    w_split = 34.5 * (1.0 - 0.68 * ((458.0 / H_TOTAL) ** 1.08))
    c_rings = 7
    for side in (-1, 1):
        prev_pts = None
        for k in range(c_rings + 1):
            u = k / c_rings
            zc = z_split + u * (z_top - z_split)
            # Blade narrows inward toward tip while gap widens centrally
            lx_out = side * (w_split * (1.0 - 0.62 * u))
            lx_in = side * (1.4 + 4.8 * u)
            ly_h = w_split * (1.0 - 0.68 * u)
            x0, x1 = (lx_out, lx_in) if side < 0 else (lx_in, lx_out)
            pts = [
                xform_pt(cx_t, cy_t, ang_t, x0, -ly_h, zc),
                xform_pt(cx_t, cy_t, ang_t, x1, -ly_h * 0.72, zc),
                xform_pt(cx_t, cy_t, ang_t, x1, ly_h * 0.72, zc),
                xform_pt(cx_t, cy_t, ang_t, x0, ly_h, zc),
            ]
            if prev_pts is not None:
                add_prism_ring(nbm, m_glass if k < c_rings - 1 else m_cyan, prev_pts, pts, cap_bot=(k == 1), cap_top=(k == c_rings))
                for ci in range(4):
                    add_strut(nbm, m_steel, prev_pts[ci], pts[ci], radius=0.45)
                add_strut(nbm, m_steel, prev_pts[0], pts[1], radius=0.32)
                add_strut(nbm, m_steel, prev_pts[3], pts[2], radius=0.32)
            prev_pts = pts
        # Twin summit aviation beacons
        bx, by, bz = xform_pt(cx_t, cy_t, ang_t, side * 5.2, 0.0, z_top + 1.5)
        add_cyl(nbm, m_red, bx, by, z_top, bz + 2.5, 0.85, 0.35, segs=8)

    # Central glowing Seoul Sky core shaft inside crown
    add_box(nbm, m_warm, cx_t, cy_t, ang_t, -2.2, 2.2, -2.2, 2.2, z_split - 4.0, z_split + 42.0)

    # Curved granite podium skirt at ground base
    p_b = rounded_square_ring(cx_t, cy_t, ang_t, 41.0, 10.0, base_z - 1.5, segs_corner=2)
    p_t = rounded_square_ring(cx_t, cy_t, ang_t, 38.0, 9.5, base_z + 11.0, segs_corner=2)
    add_prism_ring(nbm, m_granite, p_b, p_t, cap_bot=True, cap_top=True)

    # --- 2. MAGIC ISLAND CASTLE ON SEOKCHON LAKE ---
    # Bastion island rim wall above lake water (-26m -> -9m)
    add_cyl(nbm, m_granite, cx_m, cy_m, -25.0, m_z + 0.8, 32.0, 30.5, segs=24)
    add_cyl(nbm, m_warm, cx_m, cy_m, m_z + 0.5, m_z + 1.4, 29.5, 29.5, segs=24)
    # Castle main stone keep
    add_box(nbm, m_granite, cx_m, cy_m, 0.0, -11.5, 11.5, -11.5, 11.5, m_z, m_z + 12.5)
    add_box(nbm, m_granite, cx_m, cy_m, 0.0, -6.8, 6.8, -6.8, 6.8, m_z + 12.5, m_z + 20.5)
    # Glowing gothic windows on keep
    for s in (-1, 1):
        add_box(nbm, m_warm, cx_m, cy_m, 0.0, s * 4.5 - 1.2, s * 4.5 + 1.2, -11.8, 11.8, m_z + 4.0, m_z + 9.5)
    # Central tall cobalt spire
    add_cyl(nbm, m_granite, cx_m, cy_m, m_z + 20.5, m_z + 26.0, 4.2, 3.6, segs=12)
    add_cone(nbm, m_blue, cx_m, cy_m, m_z + 26.0, m_z + 38.0, 4.6, segs=12)
    add_cyl(nbm, m_warm, cx_m, cy_m, m_z + 37.5, m_z + 40.2, 0.45, 0.15, segs=8)
    # 4 Corner Gothic turrets
    for sx in (-10.8, 10.8):
        for sy in (-10.8, 10.8):
            add_cyl(nbm, m_granite, cx_m + sx, cy_m + sy, m_z, m_z + 16.5, 2.8, 2.5, segs=10)
            add_cone(nbm, m_blue, cx_m + sx, cy_m + sy, m_z + 16.5, m_z + 25.0, 3.3, segs=10)
    # Entrance stone bridge north toward Lotte World
    add_box(nbm, m_granite, cx_m, cy_m, 0.0, -4.5, 4.5, 28.0, 62.0, -25.0, m_z + 0.6)

    # Transform new geometry into obj local space and merge
    for v in nbm.verts:
        v.co = inv_mw @ v.co
    me_tmp = bpy.data.meshes.new("_tmp_lotte")
    nbm.to_mesh(me_tmp)
    nbm.free()
    bm.from_mesh(me_tmp)
    bpy.data.meshes.remove(me_tmp)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    tmp_path = gpath + ".tmp.glb"
    bpy.ops.export_scene.gltf(filepath=tmp_path, export_format="GLB", export_apply=False)
    os.replace(tmp_path, gpath)
    print(f"UPGRADED LotteTower + MagicIsland in {os.path.basename(gpath)}: faces={len(obj.data.polygons)}", flush=True)


def upgrade_63_building():
    gpath = os.path.join(MODELS_DIR, "city-yeouido-63-mapo.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)
    obj = bpy.data.objects["YeouidoEast_Landmarks"]
    mw = obj.matrix_world.copy()
    inv_mw = mw.inverted()

    m_gold = get_or_create_mat(obj, "Seoul63Gold", (0.86, 0.68, 0.22, 1.0), 0.14, 0.90)
    m_steel = get_or_create_mat(obj, "SilverSteel", (0.76, 0.80, 0.85, 1.0), 0.25, 0.85)
    m_granite = get_or_create_mat(obj, "GraniteLight", (0.72, 0.72, 0.71, 1.0), 0.72, 0.05)
    m_glass = get_or_create_mat(obj, "ObsGlass", (0.14, 0.28, 0.42, 1.0), 0.10, 0.65)
    m_warm = get_or_create_mat(obj, "NeonWarmSpot", (0.98, 0.84, 0.50, 1.0), 0.25, 0.10, (0.98, 0.84, 0.50, 1.0), 1.5)
    m_red = get_or_create_mat(obj, "BeaconRed", (0.95, 0.12, 0.12, 1.0), 0.3, 0.2, (0.95, 0.10, 0.10, 1.0), 2.5)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    cx, cy, base_z = -4237.2, -3489.5, -21.0
    ang = math.atan2(11.0, 30.1)  # ~0.35 rad facing Hangang
    remove_faces_where(bm, mw, lambda c: math.hypot(c.x - cx, c.y - cy) < 42.0)

    nbm = bmesh.new()

    # Tapered golden prism shaft (Z = -21 .. +222m, 243m height + 9m crown = 252m)
    # 63 Building has broad golden facade ~64m x 26m at ground tapering to ~44m x 11m at top,
    # with stepped side wedge setbacks at the narrow edges
    h_shaft = 243.0
    z_top = base_z + h_shaft
    tiers = 22
    prev_ring = None
    for k in range(tiers + 1):
        t = k / tiers
        z = base_z + t * h_shaft
        hw = 32.0 * (1.0 - 0.30 * t)
        hd = 13.0 * (1.0 - 0.58 * t)
        cham = 2.6 * (1.0 - 0.4 * t)
        # Octagonal chamfered prism tapering upward smoothly
        pts_local = [
            (-hw + cham, -hd),
            (hw - cham, -hd),
            (hw, -hd + cham * 0.6),
            (hw, hd - cham * 0.6),
            (hw - cham, hd),
            (-hw + cham, hd),
            (-hw, hd - cham * 0.6),
            (-hw, -hd + cham * 0.6),
        ]
        ring = [xform_pt(cx, cy, ang, lx, ly, z) for lx, ly in pts_local]
        if prev_ring is not None:
            mat_t = m_warm if k == tiers - 1 else m_gold
            add_prism_ring(nbm, mat_t, prev_ring, ring, cap_bot=(k == 1), cap_top=(k == tiers))
            # Horizontal gold/steel spandrel bands
            b0 = [xform_pt(cx, cy, ang, lx * 1.012, ly * 1.02, z - 0.7) for lx, ly in pts_local]
            b1 = [xform_pt(cx, cy, ang, lx * 1.012, ly * 1.02, z + 0.7) for lx, ly in pts_local]
            add_prism_ring(nbm, m_steel, b0, b1, cap_bot=True, cap_top=True)
        prev_ring = ring

    # Vertical silver curtain-wall mullions along broad facades
    for mx_frac in (-0.72, -0.44, -0.16, 0.16, 0.44, 0.72):
        for sy in (-1.0, 1.0):
            p0 = xform_pt(cx, cy, ang, 32.0 * mx_frac, sy * 13.15, base_z)
            p1 = xform_pt(cx, cy, ang, 32.0 * 0.70 * mx_frac, sy * 13.0 * 0.42 * 1.02, z_top)
            add_strut(nbm, m_steel, p0, p1, radius=0.35)

    # Rooftop 63 Sky Art gallery terrace + helipad + spire
    add_box(nbm, m_steel, cx, cy, ang, -16.0, 16.0, -4.5, 4.5, z_top, z_top + 4.2)
    add_box(nbm, m_warm, cx, cy, ang, -14.5, 14.5, -3.5, 3.5, z_top + 1.0, z_top + 3.2)
    add_cyl(nbm, m_steel, cx, cy, z_top + 4.2, z_top + 10.5, 0.55, 0.25, segs=8)
    add_cyl(nbm, m_red, cx, cy, z_top + 10.5, z_top + 12.2, 0.65, 0.45, segs=8)

    # Stepped granite & glass entrance podium wing (Aquarium / Convention)
    add_box(nbm, m_granite, cx, cy, ang, -35.5, 35.5, -18.5, 18.5, base_z - 1.5, base_z + 9.0)
    add_box(nbm, m_glass, cx, cy, ang, -24.0, 24.0, 14.0, 24.0, base_z - 1.0, base_z + 11.5)

    for v in nbm.verts:
        v.co = inv_mw @ v.co
    me_tmp = bpy.data.meshes.new("_tmp_63")
    nbm.to_mesh(me_tmp)
    nbm.free()
    bm.from_mesh(me_tmp)
    bpy.data.meshes.remove(me_tmp)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    tmp_path = gpath + ".tmp.glb"
    bpy.ops.export_scene.gltf(filepath=tmp_path, export_format="GLB", export_apply=False)
    os.replace(tmp_path, gpath)
    print(f"UPGRADED 63Building in {os.path.basename(gpath)}: faces={len(obj.data.polygons)}", flush=True)


def upgrade_worldcup_stadium():
    gpath = os.path.join(MODELS_DIR, "city-sangam-dmc.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)
    obj = bpy.data.objects["SangamDMC_Landmarks"]
    mw = obj.matrix_world.copy()
    inv_mw = mw.inverted()

    m_granite = get_or_create_mat(obj, "GraniteLight", (0.72, 0.72, 0.71, 1.0), 0.72, 0.05)
    m_steel = get_or_create_mat(obj, "SilverSteel", (0.76, 0.80, 0.85, 1.0), 0.25, 0.85)
    m_glass = get_or_create_mat(obj, "ObsGlass", (0.14, 0.28, 0.42, 1.0), 0.10, 0.65)
    m_lawn = get_or_create_mat(obj, "PlazaLawn", (0.16, 0.48, 0.18, 1.0), 0.88, 0.0)
    m_red = get_or_create_mat(obj, "Parc1Red", (0.78, 0.16, 0.16, 1.0), 0.45, 0.2)
    m_cyan = get_or_create_mat(obj, "NeonBridgeCyan", (0.18, 0.78, 0.96, 1.0), 0.25, 0.15, (0.18, 0.78, 0.96, 1.0), 1.3)
    m_warm = get_or_create_mat(obj, "NeonWarmSpot", (0.98, 0.84, 0.50, 1.0), 0.25, 0.10, (0.98, 0.84, 0.50, 1.0), 1.6)
    m_roof = get_or_create_mat(obj, "HanjiWhite", (0.94, 0.95, 0.97, 1.0), 0.55, 0.05, (0.85, 0.90, 0.98, 1.0), 0.18)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    cx, cy, base_z = -8030.0, 1907.0, -7.8
    remove_faces_where(bm, mw, lambda c: -8160.0 <= c.x <= -7900.0 and 1795.0 <= c.y <= 2020.0)

    nbm = bmesh.new()
    segs = 48
    rx_out, ry_out = 118.0, 98.0
    rx_mid, ry_mid = 88.0, 70.0
    rx_in, ry_in = 58.0, 42.0

    def ell_ring(rx, ry, z, kite_bump=0.0):
        pts = []
        for k in range(segs):
            a = 2 * math.pi * k / segs
            # 방패연 subtle octagonal-diamond contour accent
            mod = 1.0 + kite_bump * abs(math.cos(2 * a))
            pts.append((cx + rx * mod * math.cos(a), cy + ry * mod * math.sin(a), z))
        return pts

    # Concourse concrete deck + glowing facade wall
    r_base = ell_ring(rx_out, ry_out, base_z - 1.5)
    r_wall_top = ell_ring(rx_out * 0.98, ry_out * 0.98, base_z + 18.0)
    add_prism_ring(nbm, m_granite, r_base, r_wall_top, cap_bot=True, cap_top=False)
    r_gl_b = ell_ring(rx_out * 0.99, ry_out * 0.99, base_z + 5.0)
    r_gl_t = ell_ring(rx_out * 0.99, ry_out * 0.99, base_z + 13.0)
    add_prism_ring(nbm, m_cyan, r_gl_b, r_gl_t)

    # Outer radial buttress pillars (24 pillars)
    for k in range(0, segs, 2):
        a = 2 * math.pi * k / segs
        p0 = (cx + (rx_out + 2.5) * math.cos(a), cy + (ry_out + 2.5) * math.sin(a), base_z - 1.0)
        p1 = (cx + (rx_out - 2.0) * math.cos(a), cy + (ry_out - 2.0) * math.sin(a), base_z + 22.0)
        add_strut(nbm, m_steel, p0, p1, radius=1.1)

    # Green turf pitch inside stadium floor + crisp white pitch lines
    add_box(nbm, m_lawn, cx, cy, 0.0, -54.0, 54.0, -35.0, 35.0, base_z - 0.6, base_z + 0.4)
    add_box(nbm, m_roof, cx, cy, 0.0, -0.5, 0.5, -34.0, 34.0, base_z + 0.42, base_z + 0.55)
    add_box(nbm, m_roof, cx, cy, 0.0, -52.0, 52.0, -34.5, -33.5, base_z + 0.42, base_z + 0.55)
    add_box(nbm, m_roof, cx, cy, 0.0, -52.0, 52.0, 33.5, 34.5, base_z + 0.42, base_z + 0.55)
    add_box(nbm, m_roof, cx, cy, 0.0, -52.5, -51.5, -34.0, 34.0, base_z + 0.42, base_z + 0.55)
    add_box(nbm, m_roof, cx, cy, 0.0, 51.5, 52.5, -34.0, 34.0, base_z + 0.42, base_z + 0.55)

    # 2-tier sloped spectator seating bowl (lower tier + red/concrete upper tier)
    r_pitch = ell_ring(rx_in, ry_in, base_z + 0.5)
    r_mid = ell_ring(rx_mid, ry_mid, base_z + 10.5)
    r_upper = ell_ring(rx_out * 0.96, ry_out * 0.96, base_z + 22.0)
    add_prism_ring(nbm, m_red, r_pitch, r_mid)
    add_prism_ring(nbm, m_granite, r_mid, r_upper)

    # 방패연 (Shield-Kite) tensile white PTFE canopy ring + 16 iconic outward masts + tension cables
    roof_out = []
    roof_in = []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        # Gentle arched wave along East/West main grandstands (higher along N/S? Actually S/N grandstands arch up!)
        arch = 5.5 * (math.sin(a) ** 2)
        roof_out.append((cx + (rx_out * 1.02) * math.cos(a), cy + (ry_out * 1.02) * math.sin(a), base_z + 26.5 + arch * 0.4))
        roof_in.append((cx + (rx_in * 1.08) * math.cos(a), cy + (ry_in * 1.12) * math.sin(a), base_z + 32.0 + arch))

    # Double-sided kite canopy skin + inner glow truss ring
    add_prism_ring(nbm, m_roof, roof_out, roof_in)
    add_prism_ring(nbm, m_roof, roof_in, roof_out)
    r_truss_low = [(p[0], p[1], p[2] - 1.2) for p in roof_in]
    add_prism_ring(nbm, m_warm, r_truss_low, roof_in)

    # 16 angled steel A-frame masts + white tension cables supporting the inner canopy rim
    for k in range(0, segs, 3):
        a = 2 * math.pi * k / segs
        m_base = (cx + (rx_out + 6.0) * math.cos(a), cy + (ry_out + 6.0) * math.sin(a), base_z)
        m_tip = (cx + (rx_out - 4.0) * math.cos(a), cy + (ry_out - 4.0) * math.sin(a), base_z + 45.0)
        add_strut(nbm, m_steel, m_base, m_tip, radius=0.95)
        add_strut(nbm, m_steel, m_tip, roof_in[k], radius=0.35)
        add_strut(nbm, m_steel, m_tip, roof_out[k], radius=0.35)

    for v in nbm.verts:
        v.co = inv_mw @ v.co
    me_tmp = bpy.data.meshes.new("_tmp_wc")
    nbm.to_mesh(me_tmp)
    nbm.free()
    bm.from_mesh(me_tmp)
    bpy.data.meshes.remove(me_tmp)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    tmp_path = gpath + ".tmp.glb"
    bpy.ops.export_scene.gltf(filepath=tmp_path, export_format="GLB", export_apply=False)
    os.replace(tmp_path, gpath)
    print(f"UPGRADED WorldCupStadium in {os.path.basename(gpath)}: faces={len(obj.data.polygons)}", flush=True)


if __name__ == "__main__":
    upgrade_lotte_and_magic_island()
    upgrade_63_building()
    upgrade_worldcup_stadium()
