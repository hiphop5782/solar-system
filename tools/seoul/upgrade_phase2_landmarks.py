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


def remove_faces_where(bm, mw, pred):
    to_del = []
    for f in bm.faces:
        cent = mw @ f.calc_center_median()
        if pred(cent):
            to_del.append(f)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")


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


def upgrade_coex_and_jamsil():
    gpath = os.path.join(MODELS_DIR, "city-coex-samsung.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)
    obj = bpy.data.objects.get("COEXSamsung_Landmarks")
    if obj is None:
        raise RuntimeError("Missing COEXSamsung_Landmarks")
    mw = obj.matrix_world.copy()
    inv_mw = mw.inverted()

    m_granite = get_or_create_mat(obj, "GraniteLight", (0.80, 0.78, 0.74, 1.0), 0.74, 0.05)
    m_silver = get_or_create_mat(obj, "SilverSteel", (0.84, 0.87, 0.92, 1.0), 0.22, 0.88)
    m_dark_steel = get_or_create_mat(obj, "DarkSteel", (0.10, 0.13, 0.18, 1.0), 0.34, 0.78)
    m_glass = get_or_create_mat(obj, "ObsGlass", (0.12, 0.28, 0.46, 1.0), 0.10, 0.86, (0.08, 0.38, 0.78, 1.0), 0.30)
    m_lobby = get_or_create_mat(obj, "LobbyGlass", (0.20, 0.45, 0.65, 1.0), 0.12, 0.75, (0.95, 0.82, 0.52, 1.0), 0.45)
    m_gold = get_or_create_mat(obj, "RoyalGold", (0.92, 0.76, 0.34, 1.0), 0.25, 0.88, (0.95, 0.78, 0.28, 1.0), 0.35)
    m_warm = get_or_create_mat(obj, "NeonWarmSpot", (1.0, 0.86, 0.52, 1.0), 0.2, 0.1, (1.0, 0.80, 0.42, 1.0), 1.4)
    m_cyan = get_or_create_mat(obj, "NeonBridgeCyan", (0.26, 0.88, 0.98, 1.0), 0.2, 0.2, (0.22, 0.85, 0.98, 1.0), 1.4)
    m_red_beac = get_or_create_mat(obj, "BeaconRed", (0.95, 0.18, 0.18, 1.0), 0.2, 0.2, (1.0, 0.12, 0.12, 1.0), 2.5)
    m_lawn = get_or_create_mat(obj, "PlazaLawn", (0.14, 0.46, 0.18, 1.0), 0.88, 0.0)
    m_track = get_or_create_mat(obj, "GateDancheongRed", (0.64, 0.22, 0.17, 1.0), 0.82, 0.05)

    bm = bmesh.new()
    bm.from_mesh(obj.data)

    # Clear coarse Trade Tower (6245..6335, -4448..-4362) & coarse Jamsil Olympic Stadium (7000..7310, -4230..-3950)
    remove_faces_where(
        bm,
        mw,
        lambda c: (6242.0 <= c.x <= 6338.0 and -4450.0 <= c.y <= -4360.0)
        or (7000.0 <= c.x <= 7315.0 and -4235.0 <= c.y <= -3950.0),
    )

    nbm = bmesh.new()

    # 1. Korea Trade Tower (Samsung-dong, 228m iconic 4-corner stepped silhouette)
    tx, ty, bz = 6290.0, -4405.0, -4.5
    ang = math.radians(24.0)
    # Granite plaza plinth + illuminated sunken concourse base
    add_box(nbm, m_granite, tx, ty, ang, -34.0, 34.0, -34.0, 34.0, bz - 4.0, bz + 1.5)
    add_box(nbm, m_lobby, tx, ty, ang, -27.5, 27.5, -27.5, 27.5, bz + 1.5, bz + 12.0)

    # Four iconic tapering setback tiers with extruded cruciform glass fins
    tiers = [
        (bz + 12.0, bz + 68.0, 24.5, 23.0),
        (bz + 68.0, bz + 124.0, 21.0, 19.6),
        (bz + 124.0, bz + 178.0, 17.5, 16.2),
        (bz + 178.0, bz + 216.0, 13.8, 12.4),
    ]
    for z0, z1, r0, r1 in tiers:
        # Chamfered octagonal-stepped curtain glass body
        pts_b = []
        pts_t = []
        for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
            c0, w0 = r0 * 0.94, r0 * 0.56
            c1, w1 = r1 * 0.94, r1 * 0.56
            if (sx, sy) == (1, 1):
                pts_b += [xform_pt(tx, ty, ang, c0, w0, z0), xform_pt(tx, ty, ang, w0, c0, z0)]
                pts_t += [xform_pt(tx, ty, ang, c1, w1, z1), xform_pt(tx, ty, ang, w1, c1, z1)]
            elif (sx, sy) == (-1, 1):
                pts_b += [xform_pt(tx, ty, ang, -w0, c0, z0), xform_pt(tx, ty, ang, -c0, w0, z0)]
                pts_t += [xform_pt(tx, ty, ang, -w1, c1, z1), xform_pt(tx, ty, ang, -c1, w1, z1)]
            elif (sx, sy) == (-1, -1):
                pts_b += [xform_pt(tx, ty, ang, -c0, -w0, z0), xform_pt(tx, ty, ang, -w0, -c0, z0)]
                pts_t += [xform_pt(tx, ty, ang, -c1, -w1, z1), xform_pt(tx, ty, ang, -w1, -c1, z1)]
            else:
                pts_b += [xform_pt(tx, ty, ang, w0, -c0, z0), xform_pt(tx, ty, ang, c0, -w0, z0)]
                pts_t += [xform_pt(tx, ty, ang, w1, -c1, z1), xform_pt(tx, ty, ang, c1, -w1, z1)]
        add_prism_ring(nbm, m_glass, pts_b, pts_t, cap_bot=True, cap_top=True)
        # Signature stepped white/silver horizontal belt mullions & glowing setback deck bands
        add_box(nbm, m_silver, tx, ty, ang, -r0 * 0.96, r0 * 0.96, -r0 * 0.96, r0 * 0.96, z0 - 0.8, z0 + 0.8)
        for mid_z in range(int(z0) + 14, int(z1), 16):
            t_frac = (mid_z - z0) / max(1.0, z1 - z0)
            rm = r0 * (1.0 - t_frac) + r1 * t_frac
            add_box(nbm, m_dark_steel, tx, ty, ang, -rm * 0.94, rm * 0.94, -rm * 0.94, rm * 0.94, mid_z - 0.4, mid_z + 0.4)
        # Vertical metallic corner ribs
        for ox, oy in ((r0 * 0.72, 0), (-r0 * 0.72, 0), (0, r0 * 0.72), (0, -r0 * 0.72)):
            add_box(nbm, m_silver, tx, ty, ang, ox - 1.2, ox + 1.2, oy - 1.2, oy + 1.2, z0, z1)

    # Illuminated penthouse sky crown + diamond cap + architectural spire
    add_box(nbm, m_warm, tx, ty, ang, -11.5, 11.5, -11.5, 11.5, bz + 216.0, bz + 221.0)
    add_box(nbm, m_silver, tx, ty, ang, -9.5, 9.5, -9.5, 9.5, bz + 221.0, bz + 226.5)
    add_box(nbm, m_silver, tx, ty, ang, -1.6, 1.6, -1.6, 1.6, bz + 226.5, bz + 236.0)
    add_box(nbm, m_red_beac, tx, ty, ang, -1.1, 1.1, -1.1, 1.1, bz + 236.0, bz + 238.5)

    # 2. Jamsil Olympic Stadium (Joseon white porcelain lotus-bowl silhouette)
    sx, sy, sbz = 7156.0, -4090.0, -18.0
    s_ang = math.radians(-18.0)
    segs = 48
    rx_o, ry_o = 124.0, 102.0
    rx_m, ry_m = 92.0, 72.0
    rx_i, ry_i = 62.0, 44.0

    def stadium_ring(rx, ry, z, wave=0.0):
        out = []
        for k in range(segs):
            a = 2 * math.pi * k / segs
            dz = wave * (0.5 - 0.5 * math.cos(2 * a))
            out.append(xform_pt(sx, sy, s_ang, rx * math.cos(a), ry * math.sin(a), z + dz))
        return out

    # Apron plinth down to -23m so slopes never leave gap
    add_prism_ring(
        nbm,
        m_granite,
        stadium_ring(rx_o * 1.03, ry_o * 1.03, sbz - 6.0),
        stadium_ring(rx_o * 0.99, ry_o * 0.99, sbz + 17.5, wave=5.0),
        cap_bot=True,
        cap_top=False,
    )
    # 400m terracotta athletic running track & green soccer pitch inside
    add_prism_ring(
        nbm,
        m_track,
        stadium_ring(rx_i * 1.02, ry_i * 1.02, sbz + 0.5),
        stadium_ring(rx_i * 0.86, ry_i * 0.86, sbz + 0.8),
        cap_bot=True,
        cap_top=True,
    )
    add_box(nbm, m_lawn, sx, sy, s_ang, -50.0, 50.0, -31.0, 31.0, sbz + 0.6, sbz + 1.0)

    # Sloped upper & lower spectator concourse tiers
    add_prism_ring(nbm, m_dark_steel, stadium_ring(rx_i, ry_i, sbz + 0.9), stadium_ring(rx_m, ry_m, sbz + 10.5))
    add_prism_ring(nbm, m_granite, stadium_ring(rx_m, ry_m, sbz + 10.5), stadium_ring(rx_o * 0.96, ry_o * 0.96, sbz + 23.0, wave=6.0))

    # Sweeping porcelain lotus roof canopy + 24 sculptural curved concrete piers + warm interior stadium lights
    roof_outer = stadium_ring(rx_o * 1.06, ry_o * 1.06, sbz + 27.5, wave=8.0)
    roof_inner = stadium_ring(rx_m * 0.92, ry_m * 0.92, sbz + 32.0, wave=9.5)
    add_prism_ring(nbm, m_silver, roof_outer, roof_inner)
    add_prism_ring(nbm, m_silver, roof_inner, roof_outer)
    add_prism_ring(nbm, m_warm, stadium_ring(rx_m * 0.92, ry_m * 0.92, sbz + 30.8, wave=9.5), roof_inner)
    for k in range(0, segs, 2):
        add_strut(nbm, m_granite, stadium_ring(rx_o * 1.04, ry_o * 1.04, sbz - 1.0)[k], roof_outer[k], radius=1.25)

    for v in nbm.verts:
        v.co = inv_mw @ v.co
    me_tmp = bpy.data.meshes.new("_tmp_coex")
    nbm.to_mesh(me_tmp)
    nbm.free()
    bm.from_mesh(me_tmp)
    bpy.data.meshes.remove(me_tmp)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    export_draco(gpath)
    print(f"UPGRADED Trade Tower & Jamsil Olympic Stadium in {os.path.basename(gpath)}: faces={len(obj.data.polygons)}", flush=True)


def upgrade_gocheok_skydome():
    gpath = os.path.join(MODELS_DIR, "city-mokdong-gocheok.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)
    obj = bpy.data.objects.get("MokdongGocheok_Landmarks")
    if obj is None:
        raise RuntimeError("Missing MokdongGocheok_Landmarks")
    mw = obj.matrix_world.copy()
    inv_mw = mw.inverted()

    m_granite = get_or_create_mat(obj, "GraniteLight", (0.80, 0.79, 0.75, 1.0), 0.72, 0.05)
    m_silver = get_or_create_mat(obj, "SilverSteel", (0.86, 0.89, 0.94, 1.0), 0.18, 0.88)
    m_dark = get_or_create_mat(obj, "DarkSteel", (0.14, 0.17, 0.23, 1.0), 0.34, 0.78)
    m_glass = get_or_create_mat(obj, "ObsGlass", (0.14, 0.35, 0.56, 1.0), 0.08, 0.88, (0.12, 0.52, 0.92, 1.0), 0.42)
    m_cyan = get_or_create_mat(obj, "NeonBridgeCyan", (0.26, 0.88, 0.98, 1.0), 0.2, 0.2, (0.22, 0.85, 0.98, 1.0), 1.5)
    m_warm = get_or_create_mat(obj, "NeonWarmSpot", (1.0, 0.86, 0.54, 1.0), 0.2, 0.1, (1.0, 0.80, 0.42, 1.0), 1.45)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    remove_faces_where(bm, mw, lambda c: -10795.0 <= c.x <= -10585.0 and -6005.0 <= c.y <= -5755.0)

    nbm = bmesh.new()
    gx, gy, gbz = -10690.0, -5880.0, -21.0
    gang = math.radians(15.0)
    segs = 48
    rx, ry = 94.0, 108.0

    def dome_ring(rad_scale, z_val, tilt=0.0):
        out = []
        for k in range(segs):
            a = 2 * math.pi * k / segs
            # Asymmetric teardrop dome swell slightly higher near home plate / infield (-Y)
            swell = tilt * (-math.sin(a))
            out.append(xform_pt(gx, gy, gang, (rx * rad_scale) * math.cos(a), (ry * rad_scale) * math.sin(a), z_val + swell))
        return out

    # Stadium plaza podium rooted down to -26m + lit glass facade apron
    add_prism_ring(nbm, m_granite, dome_ring(1.02, gbz - 5.0), dome_ring(1.00, gbz + 9.0), cap_bot=True, cap_top=False)
    add_prism_ring(nbm, m_glass, dome_ring(0.99, gbz + 9.0), dome_ring(0.98, gbz + 19.5))
    add_prism_ring(nbm, m_cyan, dome_ring(0.995, gbz + 19.5), dome_ring(0.995, gbz + 21.0))
    add_prism_ring(nbm, m_warm, dome_ring(0.985, gbz + 7.8), dome_ring(0.985, gbz + 9.0))

    # Diagonal structural facade struts
    for k in range(0, segs, 3):
        p0 = dome_ring(1.02, gbz - 1.0)[k]
        p1 = dome_ring(0.97, gbz + 22.0)[k]
        add_strut(nbm, m_dark, p0, p1, radius=0.95)

    # Smooth streamlined dome roof shell built from 8 concentric domed rings + skylights
    dome_profiles = [
        (0.98, gbz + 21.0, 2.0, m_silver),
        (0.86, gbz + 34.0, 3.5, m_silver),
        (0.70, gbz + 43.0, 4.5, m_glass),   # Iconic curved skylight ribbon
        (0.52, gbz + 49.5, 4.0, m_silver),
        (0.32, gbz + 53.5, 2.5, m_silver),
        (0.14, gbz + 55.2, 1.0, m_silver),
    ]
    rings = [dome_ring(sc, zv, tl) for sc, zv, tl, _ in dome_profiles]
    for r_i in range(len(rings) - 1):
        add_prism_ring(nbm, dome_profiles[r_i + 1][3], rings[r_i], rings[r_i + 1])
    # Smooth apex dome cap
    apex = nbm.verts.new(xform_pt(gx, gy, gang, 0.0, 0.0, gbz + 56.2))
    top_ring = [nbm.verts.new(p) for p in rings[-1]]
    for k in range(segs):
        try:
            f = nbm.faces.new((top_ring[k], top_ring[(k + 1) % segs], apex))
            f.material_index = m_silver
        except ValueError:
            pass
    # Structural roof arch ribs across dome top (longitudinal steel trusses)
    for k in range(0, segs // 2, 4):
        pts_arc = [r[k] for r in rings] + [xform_pt(gx, gy, gang, 0, 0, gbz + 56.2)] + [r[(k + segs // 2) % segs] for r in reversed(rings)]
        for a_i in range(len(pts_arc) - 1):
            p_a = (pts_arc[a_i][0], pts_arc[a_i][1], pts_arc[a_i][2] + 0.45)
            p_b = (pts_arc[a_i + 1][0], pts_arc[a_i + 1][1], pts_arc[a_i + 1][2] + 0.45)
            add_strut(nbm, m_dark, p_a, p_b, radius=0.58)

    for v in nbm.verts:
        v.co = inv_mw @ v.co
    me_tmp = bpy.data.meshes.new("_tmp_gc")
    nbm.to_mesh(me_tmp)
    nbm.free()
    bm.from_mesh(me_tmp)
    bpy.data.meshes.remove(me_tmp)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    export_draco(gpath)
    print(f"UPGRADED Gocheok Sky Dome in {os.path.basename(gpath)}: faces={len(obj.data.polygons)}", flush=True)


if __name__ == "__main__":
    upgrade_coex_and_jamsil()
    upgrade_gocheok_skydome()
