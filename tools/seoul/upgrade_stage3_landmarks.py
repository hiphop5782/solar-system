import math
import os
import bpy
import bmesh
from mathutils import Vector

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


def add_cyl(bm, mat_idx, cx, cy, r0, r1, z0, z1, segs=24, cap_bot=True, cap_top=True):
    pb = [(cx + r0 * math.cos(2 * math.pi * k / segs), cy + r0 * math.sin(2 * math.pi * k / segs), z0) for k in range(segs)]
    pt = [(cx + r1 * math.cos(2 * math.pi * k / segs), cy + r1 * math.sin(2 * math.pi * k / segs), z1) for k in range(segs)]
    add_prism_ring(bm, mat_idx, pb, pt, cap_bot=cap_bot, cap_top=cap_top)


def add_strut(bm, mat_idx, p0, p1, radius=0.55):
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    if dv.length < 1e-4:
        return
    z_axis = dv.normalized()
    up = Vector((0, 0, 1)) if abs(z_axis.z) < 0.92 else Vector((1, 0, 0))
    u_axis = z_axis.cross(up).normalized()
    v_axis = z_axis.cross(u_axis).normalized()
    segs = 6
    bot, top = [], []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        off = u_axis * (radius * math.cos(a)) + v_axis * (radius * math.sin(a))
        bot.append(v0 + off)
        top.append(v1 + off)
    add_prism_ring(bm, mat_idx, bot, top, cap_bot=True, cap_top=True)


def sample_terrain_z(terrain_obj, cx, cy, radius=45.0, fallback=-5.0):
    if terrain_obj is None:
        return fallback
    mw = terrain_obj.matrix_world
    zs = []
    best_z = fallback
    best_d = 1e9
    for v in terrain_obj.data.vertices:
        p = mw @ v.co
        d = math.hypot(p.x - cx, p.y - cy)
        if d < best_d:
            best_d = d
            best_z = p.z
        if d <= radius:
            zs.append(p.z)
    if not zs:
        return best_z
    zs.sort()
    # Use 60th-percentile height near structure center so adjacent ponds/road-cuts don't sink the plaza
    return zs[int(len(zs) * 0.60)]


def remove_faces_where(obj, pred):
    if obj is None:
        return 0
    mw = obj.matrix_world
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    to_del = []
    for f in bm.faces:
        cent = mw @ f.calc_center_median()
        fmax_z = max((mw @ v.co).z for v in f.verts)
        if pred(cent, fmax_z):
            to_del.append(f)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.normal_update()
        bm.to_mesh(obj.data)
        obj.data.update()
    bm.free()
    return len(to_del)


def apply_world_box_uvs(bm, mw=None, scale_u=22.0, scale_v=32.0):
    """Assign architectural box-projected UVs so ObsGlass / LobbyGlass night window maps tile cleanly per floor."""
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            p = (mw @ loop.vert.co) if mw is not None else loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x / scale_u, p.y / scale_u
            elif ax >= ay:
                u, v = p.y / scale_u, p.z / scale_v
            else:
                u, v = p.x / scale_u, p.z / scale_v
            loop[uv_layer].uv = (u, v)


def append_bmesh_to_obj(obj, nbm):
    mw = obj.matrix_world.copy()
    inv_mw = mw.inverted()
    for v in nbm.verts:
        v.co = inv_mw @ v.co
    me_tmp = bpy.data.meshes.new("_tmp_append")
    nbm.to_mesh(me_tmp)
    nbm.free()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.from_mesh(me_tmp)
    bpy.data.meshes.remove(me_tmp)
    bm.normal_update()
    apply_world_box_uvs(bm, mw=mw)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def export_draco(gpath):
    tmp_path = gpath + ".tmp.glb"
    bpy.ops.export_scene.gltf(
        filepath=tmp_path,
        export_format="GLB",
        export_apply=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
    )
    os.replace(tmp_path, gpath)
    mb = os.path.getsize(gpath) / (1024 * 1024)
    print(f"SAVED {os.path.basename(gpath)} ({mb:.2f} MB)", flush=True)


# ------------------------------------------------------------------------------
# 1. COEX Exhibition Hall + ASEM Tower + K-POP Plaza + Ttukseom Jabeolle
# ------------------------------------------------------------------------------
def upgrade_coex_asem_and_jabeolle():
    gpath = os.path.join(MODELS_DIR, "city-coex-samsung.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)

    terr = bpy.data.objects.get("NamsanHillBase_COEXSamsung_Terrain")
    bldgs = bpy.data.objects.get("NamsanHillBase_COEXSamsung_Bldgs")
    roofs = bpy.data.objects.get("NamsanHillBase_COEXSamsung_Roofs")
    l_obj = bpy.data.objects.get("COEXSamsung_Landmarks")
    if l_obj is None:
        raise RuntimeError("Missing COEXSamsung_Landmarks")

    # Preserve existing Trade Tower (6242..6338, -4450..-4360) and Jamsil Stadium (7000..7315, -4235..-3950)!
    def is_asem(c, _mz):
        return 6278.0 <= c.x <= 6364.0 and -4308.0 <= c.y <= -4200.0

    def is_coex_lowrise(c, fmax_z):
        # Leave surrounding towers (Westin Parnas x<6118, Oakwood z>60, Trade Tower x>=6242 y<=-4360) untouched!
        if 6240.0 <= c.x <= 6340.0 and -4452.0 <= c.y <= -4358.0:
            return False
        return 6118.0 <= c.x <= 6240.0 and -4442.0 <= c.y <= -4255.0 and fmax_z < 55.0

    def is_artium_lowrise(c, fmax_z):
        return 6406.0 <= c.x <= 6498.0 and -4618.0 <= c.y <= -4554.0 and fmax_z < 52.0

    def is_jabeolle(c, _mz):
        return 6764.0 <= c.x <= 6890.0 and -2382.0 <= c.y <= -2200.0

    for obj in (bldgs, roofs):
        n_rm = remove_faces_where(
            obj,
            lambda c, mz: is_asem(c, mz) or is_coex_lowrise(c, mz) or is_artium_lowrise(c, mz) or is_jabeolle(c, mz),
        )
        print(f"Cleared {n_rm} coarse faces in {obj.name}", flush=True)

    # Clear previous Stage 3 sculptures if re-run (keep Trade Tower & Jamsil Stadium!)
    n_lrm = remove_faces_where(
        l_obj,
        lambda c, mz: (is_asem(c, mz) or is_coex_lowrise(c, mz) or is_artium_lowrise(c, mz) or is_jabeolle(c, mz) or (6110.0 <= c.x <= 6242.0 and -4445.0 <= c.y <= -4255.0)),
    )
    print(f"Cleared {n_lrm} old Stage3 faces in COEXSamsung_Landmarks", flush=True)

    m_granite = get_or_create_mat(l_obj, "GraniteLight", (0.80, 0.78, 0.74, 1.0), 0.74, 0.05)
    m_silver = get_or_create_mat(l_obj, "SilverSteel", (0.84, 0.87, 0.92, 1.0), 0.22, 0.88)
    m_dark = get_or_create_mat(l_obj, "DarkSteel", (0.10, 0.13, 0.18, 1.0), 0.34, 0.78)
    m_glass = get_or_create_mat(l_obj, "ObsGlass", (0.12, 0.28, 0.46, 1.0), 0.10, 0.86, (0.08, 0.38, 0.78, 1.0), 0.32)
    m_lobby = get_or_create_mat(l_obj, "LobbyGlass", (0.20, 0.45, 0.65, 1.0), 0.12, 0.75, (0.95, 0.82, 0.52, 1.0), 0.55)
    m_warm = get_or_create_mat(l_obj, "NeonWarmSpot", (1.0, 0.86, 0.52, 1.0), 0.2, 0.1, (1.0, 0.80, 0.42, 1.0), 1.45)
    m_cyan = get_or_create_mat(l_obj, "NeonBridgeCyan", (0.26, 0.88, 0.98, 1.0), 0.2, 0.2, (0.22, 0.85, 0.98, 1.0), 1.5)
    m_red = get_or_create_mat(l_obj, "BeaconRed", (0.95, 0.18, 0.18, 1.0), 0.2, 0.2, (1.0, 0.12, 0.12, 1.0), 2.5)
    m_gold = get_or_create_mat(l_obj, "RoyalGold", (0.92, 0.76, 0.34, 1.0), 0.25, 0.88, (0.95, 0.78, 0.28, 1.0), 0.4)

    nbm = bmesh.new()

    # A. ASEM Tower (6315.3, -4245.7) — 42 stories, 176m sculpted elliptical-chamfered twin-wing glass tower
    ax, ay = 6315.3, -4245.7
    abz = sample_terrain_z(terr, ax, ay, 70.0, -9.0)
    a_ang = math.radians(20.0)
    add_box(nbm, m_granite, ax, ay, a_ang, -34.0, 34.0, -28.0, 28.0, abz - 4.0, abz + 1.5)
    add_box(nbm, m_lobby, ax, ay, a_ang, -29.0, 29.0, -23.0, 23.0, abz + 1.5, abz + 15.0)
    # Elliptical tapered tower with sweeping diagonal top roof
    segs = 24
    ring_levels = [
        (abz + 15.0, 26.0, 17.5, 0.0, m_glass),
        (abz + 65.0, 24.8, 16.5, 0.0, m_glass),
        (abz + 115.0, 23.0, 15.2, 0.0, m_glass),
        (abz + 155.0, 21.0, 13.8, 8.0, m_glass),
        (abz + 174.0, 18.5, 11.5, 11.0, m_silver),
    ]
    prev_r = None
    for z_val, rx, ry, tilt, mat_i in ring_levels:
        cur_r = []
        for k in range(segs):
            th = 2 * math.pi * k / segs
            lx = rx * math.cos(th)
            ly = ry * math.sin(th)
            dz = tilt * (lx / max(1.0, rx)) * 0.5
            cur_r.append(xform_pt(ax, ay, a_ang, lx, ly, z_val + dz))
        if prev_r is not None:
            add_prism_ring(nbm, m_glass, prev_r, cur_r, cap_bot=(prev_r == None))
            # Silver belt truss line at each setback
            belt_hi = [(p[0], p[1], p[2] + 0.9) for p in prev_r]
            add_prism_ring(nbm, m_silver, prev_r, belt_hi)
        prev_r = cur_r
    # Top sloped skylight deck & twin antenna masts
    add_prism_ring(nbm, m_warm, prev_r, [(p[0] * 0.65 + ax * 0.35, p[1] * 0.65 + ay * 0.35, p[2] + 2.8) for p in prev_r], cap_top=True)
    for k in range(0, segs, 3):
        add_strut(nbm, m_silver, xform_pt(ax, ay, a_ang, 25.5 * math.cos(2 * math.pi * k / segs), 17.0 * math.sin(2 * math.pi * k / segs), abz + 15.0), prev_r[k], radius=0.65)
    for mx_off in (-7.5, 7.5):
        add_box(nbm, m_silver, ax, ay, a_ang, mx_off - 0.8, mx_off + 0.8, -0.8, 0.8, abz + 178.0, abz + 196.0)
        add_box(nbm, m_red, ax, ay, a_ang, mx_off - 0.6, mx_off + 0.6, -0.6, 0.6, abz + 196.0, abz + 198.2)

    # B. COEX Convention & Exhibition Center + Wavy Skylight + Starfield Glowing Atrium (6178, -4345)
    cx_m, cy_m = 6178.0, -4348.0
    cbz = sample_terrain_z(terr, cx_m, cy_m, 95.0, -6.5)
    c_ang = math.radians(20.0)
    add_box(nbm, m_granite, cx_m, cy_m, c_ang, -56.0, 56.0, -82.0, 82.0, cbz - 5.0, cbz + 1.5)
    add_box(nbm, m_lobby, cx_m, cy_m, c_ang, -52.0, 52.0, -76.0, 76.0, cbz + 1.5, cbz + 15.5)
    # Warm golden Starfield Library glass atrium cube projecting East toward mall axis
    add_box(nbm, m_warm, cx_m, cy_m, c_ang, 18.0, 53.5, -26.0, 26.0, cbz + 2.5, cbz + 22.0)
    add_box(nbm, m_silver, cx_m, cy_m, c_ang, 17.5, 54.5, -27.5, 27.5, cbz + 21.8, cbz + 23.6)
    # Sculptural undulating silver wave barrel-vault exhibition halls (4 parallel waves!)
    for wy in (-54.0, -18.0, 18.0, 54.0):
        # Curved arch cross-section across X = -53 .. +53
        n_arc = 10
        r_prev = None
        for ai in range(n_arc + 1):
            t_x = -53.0 + 106.0 * (ai / n_arc)
            arch_z = cbz + 16.5 + 8.5 * math.sin(math.pi * (ai / n_arc))
            cur_pair = [
                xform_pt(cx_m, cy_m, c_ang, t_x, wy - 15.5, arch_z),
                xform_pt(cx_m, cy_m, c_ang, t_x, wy + 15.5, arch_z),
            ]
            if r_prev is not None:
                mat_bay = m_glass if (ai % 2 == 0) else m_silver
                add_prism_ring(nbm, mat_bay, r_prev, cur_pair)
                # Structural arch rib
                add_strut(nbm, m_silver, r_prev[0], r_prev[1], radius=0.45)
            r_prev = cur_pair

    # C. COEX K-POP Plaza & Artium Media Stage (6450.4, -4593.2)
    kx, ky = 6450.4, -4593.2
    kbz = sample_terrain_z(terr, kx, ky, 55.0, -9.5)
    k_ang = math.radians(20.0)
    add_box(nbm, m_granite, kx, ky, k_ang, -38.0, 38.0, -26.0, 26.0, kbz - 4.0, kbz + 1.2)
    add_box(nbm, m_dark, kx, ky, k_ang, -34.0, 34.0, -22.0, 22.0, kbz + 1.2, kbz + 17.0)
    # Iconic giant L-shaped glowing curved ANAMORPHIC 3D K-POP LED Screen hugging SW/SE facade
    add_box(nbm, m_cyan, kx, ky, k_ang, -34.8, 34.8, -22.8, -21.9, kbz + 4.0, kbz + 16.5)
    add_box(nbm, m_warm, kx, ky, k_ang, -34.9, -33.9, -22.8, 18.0, kbz + 4.0, kbz + 16.5)
    add_box(nbm, m_silver, kx, ky, k_ang, -36.0, 36.0, -23.5, 23.5, kbz + 17.0, kbz + 20.5)
    # Rooftop outdoor concert terrace light ring
    add_box(nbm, m_gold, kx, ky, k_ang, -28.0, 28.0, -16.0, 16.0, kbz + 20.5, kbz + 22.0)

    # D. Ttukseom Jabeolle ('뚝섬 자벌레', (6809.9, -2319.7)) — Sinuous elevated silver-glass worm pavilion
    jx, jy = 6810.0, -2320.0
    j_ang = math.radians(-115.0)  # Oriented toward Han River South-Southwest!
    n_ribs = 22
    rib_segs = 18
    prev_ring = None
    for ri in range(n_ribs):
        u = ri / (n_ribs - 1)  # 0 (park entrance) -> 1 (river overhang head bulb)
        # S-curve path from riverside embankment toward over-promenade viewing bulb
        s_x = -85.0 + 172.0 * u
        s_y = 14.0 * math.sin(u * math.pi * 1.35)
        s_z = -22.0 + 15.5 * (u ** 0.72)  # slopes up from -22m plaza to -6.5m elevated observation deck
        rad = 7.2 + 7.5 * (math.sin(u * math.pi) ** 0.8) + 4.5 * max(0.0, u - 0.65)
        ring_pts = []
        for k in range(rib_segs):
            th = 2 * math.pi * k / rib_segs
            ly = s_y + rad * math.cos(th)
            lz = s_z + (rad * 0.62) * math.sin(th)
            ring_pts.append(xform_pt(jx, jy, j_ang, s_x, ly, lz))
        if prev_ring is not None:
            mat_seg = m_glass if (ri % 2 == 1) else m_silver
            add_prism_ring(nbm, mat_seg, prev_ring, ring_pts, cap_bot=(ri == 1), cap_top=(ri == n_ribs - 1))
            if ri % 3 == 0:
                add_prism_ring(nbm, m_cyan, prev_ring, [((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5 + 0.15) for a, b in zip(prev_ring, ring_pts)])
        # Grounded support piers every 4 ribs down to -29m riverbed/embankment
        if ri in (3, 8, 14, 19):
            p_cent = xform_pt(jx, jy, j_ang, s_x, s_y, s_z - rad * 0.5)
            add_cyl(nbm, m_dark, p_cent[0], p_cent[1], 1.6, 1.3, -29.5, p_cent[2], segs=12)
        prev_ring = ring_pts
    # Interior glowing warm core inside glass worm tunnel so it shines softly at night
    add_box(nbm, m_warm, jx, jy, j_ang, -65.0, 72.0, -3.5, 3.5, -14.0, -10.5)

    append_bmesh_to_obj(l_obj, nbm)
    export_draco(gpath)


# ------------------------------------------------------------------------------
# 2. Magok Seoul Botanic Park Observatory Greenhouse (-13521.0, 2025.9)
# ------------------------------------------------------------------------------
def upgrade_magok_botanic():
    gpath = os.path.join(MODELS_DIR, "city-gangseo-magok.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)

    terr = bpy.data.objects.get("NamsanHillBase_GangseoMagok_Terrain")
    bldgs = bpy.data.objects.get("NamsanHillBase_GangseoMagok_Bldgs")
    roofs = bpy.data.objects.get("NamsanHillBase_GangseoMagok_Roofs")
    l_obj = bpy.data.objects.get("GangseoMagok_Landmarks")
    if l_obj is None:
        raise RuntimeError("Missing GangseoMagok_Landmarks")

    bx, by = -13521.0, 2025.9
    gz = max(-24.0, sample_terrain_z(terr, bx, by, 45.0, -23.5))
    print(f"Magok Botanic courtyard Z={gz:.2f} at ({bx}, {by})", flush=True)

    for obj in (bldgs, roofs, l_obj):
        remove_faces_where(obj, lambda c, _mz: (-13695.0 <= c.x <= -13430.0 and 1875.0 <= c.y <= 2210.0))

    m_granite = get_or_create_mat(l_obj, "GraniteLight", (0.82, 0.80, 0.76, 1.0), 0.72, 0.05)
    m_silver = get_or_create_mat(l_obj, "SilverSteel", (0.88, 0.90, 0.94, 1.0), 0.20, 0.85)
    m_etfe = get_or_create_mat(l_obj, "BotanicETFE", (0.64, 0.88, 0.94, 1.0), 0.12, 0.45, (0.38, 0.86, 0.72, 1.0), 0.55)
    m_warm = get_or_create_mat(l_obj, "NeonWarmSpot", (1.0, 0.88, 0.56, 1.0), 0.20, 0.10, (1.0, 0.84, 0.45, 1.0), 1.45)
    m_foliage = get_or_create_mat(l_obj, "BotanicFoliage", (0.14, 0.54, 0.22, 1.0), 0.85, 0.0)
    m_cyan = get_or_create_mat(l_obj, "NeonBridgeCyan", (0.26, 0.88, 0.98, 1.0), 0.20, 0.20, (0.22, 0.85, 0.98, 1.0), 1.35)

    nbm = bmesh.new()
    # Grounded foundation apron rooted down to -31m
    add_cyl(nbm, m_granite, bx, by, 62.0, 58.0, min(-30.0, gz - 6.0), gz + 2.5, segs=40)
    # Outer glass wall & sweeping upturned flower-dish / caldera rim
    segs = 40
    r_prof = [
        (56.0, gz + 2.5, m_silver),
        (58.0, gz + 11.5, m_etfe),
        (60.5, gz + 23.0, m_silver),   # Outer flared upper rim
        (52.0, gz + 27.5, m_etfe),     # Crest ridge of greenhouse flower
        (39.0, gz + 24.5, m_etfe),     # Sweeping inward dish slope
        (25.0, gz + 18.0, m_etfe),     # Concave center skylight bowl!
        (13.0, gz + 14.2, m_warm),     # Central glowing skylight oculus
    ]
    rings = []
    for rad, zval, _ in r_prof:
        rings.append([
            (
                bx + rad * math.cos(2 * math.pi * k / segs),
                by + rad * math.sin(2 * math.pi * k / segs),
                zval + (1.4 * math.cos(6 * (2 * math.pi * k / segs)) if rad > 45.0 else 0.0),
            )
            for k in range(segs)
        ])
    for ri in range(len(rings) - 1):
        add_prism_ring(nbm, r_prof[ri + 1][2], rings[ri], rings[ri + 1])
    # Center oculus cap + illuminated rim halo
    add_cyl(nbm, m_etfe, bx, by, 13.0, 1.0, gz + 14.2, gz + 15.2, segs=24, cap_bot=False, cap_top=True)
    # 20 radial steel petal diagrid ribs across the flared crater canopy
    for k in range(0, segs, 2):
        for ri in range(1, len(rings) - 1):
            add_strut(nbm, m_silver, rings[ri][k], rings[ri + 1][k], radius=0.45)
        # Exterior angled structural columns under perimeter rim
        add_strut(nbm, m_silver, rings[0][k], rings[2][k], radius=0.62)
    # Illuminated green-gold tropical palms & suspended skywalk glow ring inside the conservatory
    for pa in range(12):
        ang = 2 * math.pi * pa / 12.0
        px = bx + 26.0 * math.cos(ang)
        py = by + 26.0 * math.sin(ang)
        add_cyl(nbm, m_foliage, px, py, 5.2, 1.2, gz + 3.0, gz + 13.5, segs=10)
    add_cyl(nbm, m_cyan, bx, by, 58.6, 58.9, gz + 21.8, gz + 23.0, segs=40, cap_bot=False, cap_top=False)

    append_bmesh_to_obj(l_obj, nbm)
    export_draco(gpath)


# ------------------------------------------------------------------------------
# 3. Changdong Seoul Arena (4249.0, 11358.0) in city-dobong-sanggye.glb
# ------------------------------------------------------------------------------
def upgrade_seoul_arena():
    gpath = os.path.join(MODELS_DIR, "city-dobong-sanggye.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)

    terr = bpy.data.objects.get("TerrainGrid_DobongSanggye")
    sa = bpy.data.objects.get("SeoulArena")
    if sa is None:
        raise RuntimeError("Missing SeoulArena object")

    ax, ay = 4249.0, 11358.0
    gz = max(4.2, sample_terrain_z(terr, ax, ay, 55.0, 4.3))
    print(f"SeoulArena courtyard Z={gz:.2f} at ({ax}, {ay})", flush=True)

    # Clear coarse placeholder geometry in SeoulArena
    remove_faces_where(sa, lambda _c, _mz: True)

    m_plaza = get_or_create_mat(sa, "ArenaBase", (0.28, 0.30, 0.35, 1.0), 0.72, 0.08)
    m_steel = get_or_create_mat(sa, "ArenaSteel", (0.86, 0.89, 0.94, 1.0), 0.22, 0.88)
    m_glass = get_or_create_mat(sa, "ArenaGlass", (0.16, 0.38, 0.62, 1.0), 0.12, 0.82, (0.98, 0.82, 0.44, 1.0), 0.75)
    m_cyan = get_or_create_mat(sa, "NeonArenaCyan", (0.20, 0.86, 1.0, 1.0), 0.18, 0.2, (0.18, 0.86, 1.0, 1.0), 1.8)
    m_mag = get_or_create_mat(sa, "NeonArenaKPOP", (0.92, 0.28, 0.82, 1.0), 0.18, 0.2, (0.92, 0.26, 0.82, 1.0), 1.55)

    nbm = bmesh.new()
    ang = math.radians(-16.0)
    segs = 48
    rx, ry = 88.0, 66.0

    def arena_ring(sc, z_val, saddle_amp=0.0):
        pts = []
        for k in range(segs):
            th = 2 * math.pi * k / segs
            # Swooping saddle roof ridge along local X axis
            dz = saddle_amp * math.cos(2.0 * th)
            pts.append(xform_pt(ax, ay, ang, (rx * sc) * math.cos(th), (ry * sc) * math.sin(th), z_val + dz))
        return pts

    # Terraced K-POP concert fan plaza grounded well below terrain min
    r_plinth_b = arena_ring(1.16, gz - 5.0)
    r_plinth_t = arena_ring(1.12, gz + 3.2)
    add_prism_ring(nbm, m_plaza, r_plinth_b, r_plinth_t, cap_bot=True, cap_top=True)

    # Illuminated radial concourse glass drum + diagonal structural ribs
    r_wall_b = arena_ring(0.98, gz + 3.2)
    r_wall_t = arena_ring(1.03, gz + 22.0, saddle_amp=5.0)
    add_prism_ring(nbm, m_glass, r_wall_b, r_wall_t)

    # Twin K-POP neon horizon ribbons wrapping arena cornice
    add_prism_ring(nbm, m_cyan, arena_ring(1.04, gz + 21.4, 5.0), arena_ring(1.045, gz + 22.8, 5.0))
    add_prism_ring(nbm, m_mag, arena_ring(1.00, gz + 12.2, 2.2), arena_ring(1.005, gz + 13.2, 2.2))

    for k in range(0, segs, 2):
        add_strut(nbm, m_steel, arena_ring(1.06, gz + 3.0)[k], arena_ring(1.03, gz + 22.6, 5.0)[k], radius=0.72)

    # Layered sculptural acoustic wave roof dome (4 concentric vaulted shells!)
    roof_prof = [
        (1.06, gz + 22.6, 5.2, m_steel),
        (0.84, gz + 35.5, 4.2, m_steel),
        (0.56, gz + 43.0, 2.5, m_glass),
        (0.28, gz + 46.8, 1.0, m_steel),
    ]
    r_shells = [arena_ring(sc, zv, amp) for sc, zv, amp, _ in roof_prof]
    for ri in range(len(r_shells) - 1):
        add_prism_ring(nbm, roof_prof[ri + 1][3], r_shells[ri], r_shells[ri + 1])
    # Top acoustic crown cap
    add_prism_ring(nbm, m_steel, r_shells[-1], arena_ring(0.05, gz + 47.6, 0.0), cap_top=True)
    # Sweeping roof truss arches
    for k in range(0, segs, 4):
        for ri in range(len(r_shells) - 1):
            p0 = (r_shells[ri][k][0], r_shells[ri][k][1], r_shells[ri][k][2] + 0.35)
            p1 = (r_shells[ri + 1][k][0], r_shells[ri + 1][k][1], r_shells[ri + 1][k][2] + 0.35)
            add_strut(nbm, m_plaza, p0, p1, radius=0.55)

    append_bmesh_to_obj(sa, nbm)
    export_draco(gpath)


# ------------------------------------------------------------------------------
# 4. Seoul Arts Center Opera House & Music Hall (2078.6, -8037.7)
# ------------------------------------------------------------------------------
def upgrade_seocho_arts():
    gpath = os.path.join(MODELS_DIR, "city-seocho-arts.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)

    terr = bpy.data.objects.get("NamsanHillBase_SeochoArts_Terrain")
    bldgs = bpy.data.objects.get("NamsanHillBase_SeochoArts_Bldgs")
    roofs = bpy.data.objects.get("NamsanHillBase_SeochoArts_Roofs")
    l_obj = bpy.data.objects.get("SeochoArts_Landmarks")
    if l_obj is None:
        raise RuntimeError("Missing SeochoArts_Landmarks")

    ox, oy = 2078.6, -8037.7
    gz = 36.2
    print(f"SeochoArts plaza datum Z={gz:.2f} at ({ox}, {oy})", flush=True)

    # Clear coarse placeholder landmarks + overlapping coarse OSM boxes inside plaza bounds
    remove_faces_where(l_obj, lambda _c, _mz: True)
    for obj in (bldgs, roofs):
        remove_faces_where(obj, lambda c, mz: (1995.0 <= c.x <= 2235.0 and -8155.0 <= c.y <= -7965.0 and mz < 96.0))

    m_granite = get_or_create_mat(l_obj, "GraniteLight", (0.86, 0.83, 0.78, 1.0), 0.70, 0.05)
    m_silver = get_or_create_mat(l_obj, "SilverSteel", (0.85, 0.88, 0.92, 1.0), 0.24, 0.82)
    m_slate = get_or_create_mat(l_obj, "OperaGatRoof", (0.16, 0.20, 0.26, 1.0), 0.36, 0.70)
    m_warm = get_or_create_mat(l_obj, "NeonWarmSpot", (1.0, 0.86, 0.52, 1.0), 0.20, 0.10, (1.0, 0.80, 0.42, 1.0), 1.45)
    m_water = get_or_create_mat(l_obj, "NeonPlazaWater", (0.14, 0.76, 0.94, 1.0), 0.12, 0.25, (0.14, 0.78, 0.96, 1.0), 1.35)
    m_gold = get_or_create_mat(l_obj, "RoyalGold", (0.94, 0.76, 0.34, 1.0), 0.24, 0.88, (0.96, 0.78, 0.30, 1.0), 0.55)

    nbm = bmesh.new()
    # Grounded grand marble plaza deck aligned to North Front Courtyard clear of Mt. Umyeon slope
    add_box(nbm, m_granite, 2096.0, -8036.0, 0.0, -108.0, 108.0, -76.0, 74.0, gz - 12.0, gz + 2.5)

    # A. Opera House ('예술의전당 오페라극장' — cylindrical drum topped by iconic traditional Gat broad-brimmed roof)
    hx, hy = 2138.0, -8046.0
    add_cyl(nbm, m_granite, hx, hy, 44.0, 42.0, gz + 2.5, gz + 9.0, segs=36)
    add_cyl(nbm, m_warm, hx, hy, 35.5, 35.5, gz + 9.0, gz + 25.0, segs=36)  # Warm lit colonnade facade
    # Colonnade marble pillars around the Opera drum
    for k in range(24):
        th = 2 * math.pi * k / 24.0
        px, py = hx + 38.5 * math.cos(th), hy + 38.5 * math.sin(th)
        add_cyl(nbm, m_granite, px, py, 1.1, 0.95, gz + 9.0, gz + 25.5, segs=8)
    # Iconic Gat broad-brimmed upturned flying hat roof overhang!
    add_cyl(nbm, m_slate, hx, hy, 53.0, 34.0, gz + 25.5, gz + 29.0, segs=36)
    add_cyl(nbm, m_gold, hx, hy, 53.5, 53.5, gz + 25.0, gz + 26.2, segs=36, cap_bot=False, cap_top=False)
    # Upper recessed cylindrical lantern & finial crown (trad. Gat crown 'Cheongja/Moja')
    add_cyl(nbm, m_warm, hx, hy, 25.0, 24.0, gz + 29.0, gz + 38.5, segs=32)
    add_cyl(nbm, m_slate, hx, hy, 26.5, 22.0, gz + 38.5, gz + 46.5, segs=32)
    add_cyl(nbm, m_silver, hx, hy, 22.0, 1.0, gz + 46.5, gz + 50.0, segs=32)

    # B. Concert Hall ('음악당') West-Southwest stepped limestone & glass acoustic auditorium (2038, -8048)
    mx, my = 2038.0, -8048.0
    m_ang = math.radians(-10.0)
    add_box(nbm, m_granite, mx, my, m_ang, -33.0, 33.0, -29.0, 29.0, gz + 2.5, gz + 24.0)
    add_box(nbm, m_warm, mx, my, m_ang, 27.0, 34.2, -21.0, 21.0, gz + 4.0, gz + 20.5)
    add_box(nbm, m_silver, mx, my, m_ang, -23.0, 23.0, -19.0, 19.0, gz + 24.0, gz + 34.0)
    add_box(nbm, m_slate, mx, my, m_ang, -35.0, 35.0, -30.5, 30.5, gz + 23.5, gz + 25.2)

    # C. World Music Fountain Plaza ('세계음악분수' open front plaza clear of hillside at 2088, -7982)
    fx, fy = 2088.0, -7982.0
    add_cyl(nbm, m_granite, fx, fy, 25.5, 24.0, gz + 2.0, gz + 4.5, segs=36)
    add_cyl(nbm, m_water, fx, fy, 22.8, 22.8, gz + 4.4, gz + 5.1, segs=36)
    add_cyl(nbm, m_silver, fx, fy, 8.8, 6.2, gz + 4.8, gz + 7.2, segs=24)
    add_cyl(nbm, m_gold, fx, fy, 1.8, 0.8, gz + 7.2, gz + 12.5, segs=12)

    # D. Calligraphy Museum East Wing (2168, -7986)
    gx_m, gy_m = 2168.0, -7986.0
    add_box(nbm, m_granite, gx_m, gy_m, 0.0, -28.0, 28.0, -16.0, 16.0, gz + 2.5, gz + 17.5)
    add_box(nbm, m_warm, gx_m, gy_m, 0.0, -22.0, 22.0, 14.0, 16.8, gz + 4.5, gz + 14.5)
    add_box(nbm, m_slate, gx_m, gy_m, 0.0, -30.0, 30.0, -17.5, 17.5, gz + 17.5, gz + 19.8)

    append_bmesh_to_obj(l_obj, nbm)
    export_draco(gpath)


if __name__ == "__main__":
    upgrade_coex_asem_and_jabeolle()
    upgrade_magok_botanic()
    upgrade_seoul_arena()
    upgrade_seocho_arts()
