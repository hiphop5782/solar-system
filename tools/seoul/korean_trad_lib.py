import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector

# Material slot indices returned by create_trad_pbr_materials()
MAT_GIWA_ROOF = 0
MAT_GIWA_RIDGE = 1
MAT_RED_PINE = 2
MAT_DANCHEONG = 3
MAT_PLASTER_WALL = 4
MAT_HANJI_LATTICE = 5
MAT_BULGUK_GRANITE = 6
MAT_PAGODA_GRANITE = 7
MAT_BOULDER_STONE = 8
MAT_BRONZE_GILT = 9
MAT_CHOGA_ROOF = 10


def _pack_pbr_material(name, diffuse_rgb, normal_rgb=None, rough_val=0.65, rough_arr=None, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0):
    """Creates a glTF-ready PBR material with packed Diffuse, NormalMap, and Roughness textures."""
    h, w, _ = diffuse_rgb.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(diffuse_rgb, 0.0, 1.0)
    img_diff = bpy.data.images.new(name + "_Diffuse", width=w, height=h)
    img_diff.pixels.foreach_set(rgba.ravel())
    img_diff.pack()

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough_val
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    tex_d = nt.nodes.new("ShaderNodeTexImage")
    tex_d.image = img_diff
    nt.links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

    if normal_rgb is not None:
        nh, nw, _ = normal_rgb.shape
        nrgba = np.ones((nh, nw, 4), dtype=np.float32)
        nrgba[:, :, :3] = np.clip(normal_rgb, 0.0, 1.0)
        img_n = bpy.data.images.new(name + "_Normal", width=nw, height=nh)
        img_n.colorspace_settings.name = "Non-Color"
        img_n.pixels.foreach_set(nrgba.ravel())
        img_n.pack()
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_n
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.85
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if rough_arr is not None:
        rh, rw = rough_arr.shape
        rrgba = np.ones((rh, rw, 4), dtype=np.float32)
        rc = np.clip(rough_arr, 0.08, 0.98)
        rrgba[:, :, 0] = rc
        rrgba[:, :, 1] = rc
        rrgba[:, :, 2] = rc
        img_r = bpy.data.images.new(name + "_Rough", width=rw, height=rh)
        img_r.colorspace_settings.name = "Non-Color"
        img_r.pixels.foreach_set(rrgba.ravel())
        img_r.pack()
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = img_r
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    return mat


def _height_to_normal(height_2d, strength=3.0):
    """Sobel heightmap -> tangent-space RGB normal map [0..1]."""
    dy = np.roll(height_2d, -1, axis=0) - np.roll(height_2d, 1, axis=0)
    dx = np.roll(height_2d, -1, axis=1) - np.roll(height_2d, 1, axis=1)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height_2d)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.empty((height_2d.shape[0], height_2d.shape[1], 3), dtype=np.float32)
    rgb[:, :, 0] = (nx * inv_l) * 0.5 + 0.5
    rgb[:, :, 1] = (ny * inv_l) * 0.5 + 0.5
    rgb[:, :, 2] = (nz * inv_l) * 0.5 + 0.5
    return rgb


def create_trad_pbr_materials():
    """Creates 11 museum-grade procedural PBR materials packed cleanly into the GLB."""
    w, h = 512, 512
    yy, xx = np.meshgrid(np.arange(h, dtype=np.float32), np.arange(w, dtype=np.float32), indexing="ij")

    # 0. Giwa Roof Tiles (charcoal slate clay + 16-px barrel-and-pan tile ribs + 24-px course steps + slight lichen)
    u_tile = (xx % 24.0) / 24.0
    v_course = (yy % 28.0) / 28.0
    tile_arch = np.maximum(0.0, np.cos((u_tile - 0.5) * math.pi * 1.45)) * 0.72 + (1.0 - v_course) * 0.35
    tile_jitter = 0.03 * np.sin((xx // 24.0) * 11.7 + (yy // 28.0) * 5.3)
    lap_shadow = (v_course > 0.88).astype(np.float32) * -0.06
    giwa_d = np.empty((h, w, 3), dtype=np.float32)
    giwa_d[:, :, 0] = 0.165 + tile_arch * 0.065 + tile_jitter + lap_shadow
    giwa_d[:, :, 1] = 0.180 + tile_arch * 0.070 + tile_jitter + lap_shadow
    giwa_d[:, :, 2] = 0.210 + tile_arch * 0.080 + tile_jitter + lap_shadow
    # Subtle moss tint in deepest valleys
    moss_mask = (np.abs(u_tile - 0.5) > 0.34) & (np.sin(xx * 0.13 + yy * 0.17) > 0.55)
    giwa_d[moss_mask, 1] += 0.045
    giwa_n = _height_to_normal(tile_arch, strength=4.2)
    giwa_r = 0.54 - tile_arch * 0.14 + tile_jitter

    # 1. Giwa Ridge Caps (stacked lime & charcoal ridge tiles)
    ridge_band = ((yy % 16.0) < 3.0).astype(np.float32)
    ridge_d = np.empty((h, w, 3), dtype=np.float32)
    ridge_d[:, :, 0] = 0.24 - ridge_band * 0.05
    ridge_d[:, :, 1] = 0.25 - ridge_band * 0.05
    ridge_d[:, :, 2] = 0.28 - ridge_band * 0.04
    ridge_n = _height_to_normal(1.0 - ridge_band * 0.5, strength=2.6)

    # 2. Korean Aged Red Pine (columns, rafters, beams, maru wood deck)
    wood_grain = np.sin(xx * 0.42 + np.sin(yy * 0.045) * 3.4) * 0.045 + np.sin(xx * 1.1) * 0.015
    plank_seam = ((xx % 64.0) < 2.0).astype(np.float32)
    pine_d = np.empty((h, w, 3), dtype=np.float32)
    pine_d[:, :, 0] = 0.45 + wood_grain - plank_seam * 0.14
    pine_d[:, :, 1] = 0.22 + wood_grain * 0.65 - plank_seam * 0.08
    pine_d[:, :, 2] = 0.13 + wood_grain * 0.45 - plank_seam * 0.05
    pine_n = _height_to_normal(wood_grain * 1.8 - plank_seam * 0.4, strength=2.5)
    pine_r = 0.52 + wood_grain * 0.5

    # 3. Korean Dancheong Painted Eaves & Gongpo Brackets (celadon green, crimson, ochre-gold, indigo bands + lotus rings)
    cw, ch = 128, 128
    rx, ry = xx % cw, yy % ch
    dan_d = np.empty((h, w, 3), dtype=np.float32)
    # Celadon mineral green (뇌록) ground
    dan_d[:, :] = (0.14, 0.44, 0.34)
    # Horizontal crimson & deep indigo architrave stripes
    crimson = (ry < 18) | (ry >= ch - 18) | ((ry >= 54) & (ry < 74))
    dan_d[crimson] = (0.68, 0.15, 0.12)
    indigo = (ry >= 18) & (ry < 26) | (ry >= ch - 26) & (ry < ch - 18)
    dan_d[indigo] = (0.12, 0.22, 0.48)
    gold_line = (np.abs(ry - 27) <= 2) | (np.abs(ry - (ch - 27)) <= 2) | (np.abs(ry - 52) <= 2) | (np.abs(ry - 76) <= 2)
    dan_d[gold_line] = (0.86, 0.68, 0.22)
    # Rhythmic circular lotus & cloud medallions (머리초)
    dist_c = np.sqrt((rx - cw * 0.5) ** 2 + (ry - ch * 0.5) ** 2)
    ang_c = np.arctan2(ry - ch * 0.5, rx - cw * 0.5)
    petals = dist_c + 4.5 * np.cos(8.0 * ang_c)
    med_outer = (petals >= 22) & (petals <= 33)
    med_mid = (petals >= 12) & (petals < 22)
    med_core = petals < 12
    dan_d[med_outer] = (0.16, 0.32, 0.66)
    dan_d[med_mid] = (0.88, 0.34, 0.22)
    dan_d[med_core] = (0.94, 0.78, 0.26)
    # Crisp white pearl outline
    pearl = np.abs(petals - 33) <= 1.8
    dan_d[pearl] = (0.95, 0.93, 0.88)
    dan_n = _height_to_normal((med_outer | med_mid).astype(np.float32) * 0.25, strength=1.8)

    # 4. Warm Lime Plaster Wall (회벽 with dark timber trim bands)
    pl_noise = 0.025 * np.sin(xx * 0.09) * np.cos(yy * 0.11) + 0.015 * np.sin((xx + yy) * 0.27)
    pl_d = np.empty((h, w, 3), dtype=np.float32)
    pl_d[:, :, 0] = 0.87 + pl_noise
    pl_d[:, :, 1] = 0.83 + pl_noise
    pl_d[:, :, 2] = 0.74 + pl_noise
    pl_n = _height_to_normal(pl_noise * 2.0, strength=1.6)

    # 5. Translucent Hanji Mulberry Paper & Pine Lattice Screen (꽃살창/격자창)
    cw_l, ch_l = 64, 64
    rx_l, ry_l = xx % cw_l, yy % ch_l
    hanji_d = np.empty((h, w, 3), dtype=np.float32)
    hanji_d[:, :] = (0.92, 0.88, 0.76)  # Warm cream Hanji backing
    lattice = (rx_l < 6) | (rx_l >= cw_l - 6) | (ry_l < 6) | (ry_l >= ch_l - 6) | (np.abs(rx_l - 32) <= 2) | (np.abs(ry_l - 32) <= 2)
    hanji_d[lattice] = (0.28, 0.15, 0.10)
    hanji_n = _height_to_normal(lattice.astype(np.float32) * 0.4, strength=2.4)

    # 6. Bulguksa Dressed Ashlar Granite (장대석 / 청운교)
    row_g = (yy // 32.0).astype(np.int32)
    rx_g = (xx + (row_g % 2) * 48.0) % 96.0
    ry_g = yy % 32.0
    speckle = 0.035 * np.sin(xx * 0.83) * np.cos(yy * 0.91) + 0.025 * np.sin(xx * 0.17 + yy * 0.23)
    block_tint = 0.03 * np.sin(row_g * 5.7 + ((xx + (row_g % 2) * 48.0) // 96.0) * 11.3)
    seam_g = (ry_g < 2.2) | (rx_g < 2.2)
    gran_d = np.empty((h, w, 3), dtype=np.float32)
    gran_d[:, :, 0] = 0.72 + speckle + block_tint - seam_g * 0.18
    gran_d[:, :, 1] = 0.71 + speckle + block_tint - seam_g * 0.18
    gran_d[:, :, 2] = 0.68 + speckle + block_tint - seam_g * 0.17
    gran_n = _height_to_normal(speckle * 0.8 - seam_g.astype(np.float32) * 0.65, strength=3.0)
    gran_r = 0.82 + seam_g * 0.10

    # 7. Ancient Pagoda Granite (Dabotap & Seokgatap — warmer aged ivory-silver patina)
    speck_p = 0.035 * np.sin(xx * 0.71 + yy * 0.37) + 0.02 * np.cos(xx * 0.14 - yy * 0.19)
    pag_d = np.empty((h, w, 3), dtype=np.float32)
    pag_d[:, :, 0] = 0.76 + speck_p
    pag_d[:, :, 1] = 0.74 + speck_p
    pag_d[:, :, 2] = 0.69 + speck_p * 0.8
    pag_n = _height_to_normal(speck_p, strength=2.6)

    # 8. Rugged Greungi Fieldstone Boulders (자연석 허튼층쌓기 하부 석축)
    stone_wave = np.sin(xx * 0.08 + np.sin(yy * 0.07) * 2.0) + np.sin(yy * 0.09 + np.cos(xx * 0.06) * 2.0)
    bould_seam = (np.abs(stone_wave) < 0.25).astype(np.float32)
    bld_tint = 0.06 * np.sin(np.floor(xx * 0.04) * 3.1 + np.floor(yy * 0.04) * 7.4)
    bld_d = np.empty((h, w, 3), dtype=np.float32)
    bld_d[:, :, 0] = 0.56 + bld_tint + speckle * 0.8 - bould_seam * 0.22
    bld_d[:, :, 1] = 0.55 + bld_tint + speckle * 0.8 - bould_seam * 0.20
    bld_d[:, :, 2] = 0.50 + bld_tint + speckle * 0.7 - bould_seam * 0.18
    bld_n = _height_to_normal(stone_wave * 0.25 - bould_seam * 0.75, strength=3.4)

    # 9. Temple Gilt Bronze / Finials / Brahma Bell
    bronze_d = np.full((64, 64, 3), (0.76, 0.59, 0.22), dtype=np.float32)

    # 10. Korean Straw Thatched Roof (초가지붕 for Hahoe/Folk villages)
    straw = 0.065 * np.sin(yy * 0.8 + np.sin(xx * 0.2) * 1.4) + 0.03 * np.sin(xx * 0.55)
    choga_d = np.empty((h, w, 3), dtype=np.float32)
    choga_d[:, :, 0] = 0.68 + straw
    choga_d[:, :, 1] = 0.57 + straw * 0.85
    choga_d[:, :, 2] = 0.34 + straw * 0.55
    choga_n = _height_to_normal(straw * 2.0, strength=3.2)

    return [
        _pack_pbr_material("TradGiwaRoof", giwa_d, giwa_n, rough_arr=giwa_r, metallic=0.06, coat=0.12),
        _pack_pbr_material("TradGiwaRidge", ridge_d, ridge_n, rough_val=0.58, metallic=0.05),
        _pack_pbr_material("TradRedPine", pine_d, pine_n, rough_arr=pine_r, metallic=0.02),
        _pack_pbr_material("TradDancheong", dan_d, dan_n, rough_val=0.44, metallic=0.05, coat=0.15),
        _pack_pbr_material("TradPlasterWall", pl_d, pl_n, rough_val=0.88, metallic=0.0),
        _pack_pbr_material("TradHanjiLattice", hanji_d, hanji_n, rough_val=0.72, metallic=0.02, emission=(1.0, 0.82, 0.45), emission_strength=0.08),
        _pack_pbr_material("TradBulgukGranite", gran_d, gran_n, rough_arr=gran_r, metallic=0.02),
        _pack_pbr_material("TradPagodaGranite", pag_d, pag_n, rough_val=0.80, metallic=0.02),
        _pack_pbr_material("TradBoulderStone", bld_d, bld_n, rough_val=0.90, metallic=0.0),
        _pack_pbr_material("TradBronzeGilt", bronze_d, None, rough_val=0.28, metallic=0.88, emission=(0.95, 0.72, 0.25), emission_strength=0.06),
        _pack_pbr_material("TradChogaRoof", choga_d, choga_n, rough_val=0.94, metallic=0.0),
    ]


def _set_box_uv(bm, uv_layer, verts_list, scale=0.18):
    for f in set(f for v in verts_list for f in v.link_faces):
        f.normal_update()
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            p = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (p.x * scale, p.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (p.y * scale, p.z * scale)
            else:
                loop[uv_layer].uv = (p.x * scale, p.z * scale)


def _uv_faces(faces, uv_layer, scale=0.18):
    for f in faces:
        f.normal_update()
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            p = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (p.x * scale, p.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (p.y * scale, p.z * scale)
            else:
                loop[uv_layer].uv = (p.x * scale, p.z * scale)


def _rot_pt(lx, ly, cx, cy, ca, sa):
    return cx + lx * ca - ly * sa, cy + lx * sa + ly * ca


def add_oriented_prism(bm, uv_layer, cx, cy, z0, z1, hx, hy, rot_z=0.0, mat_idx=0, uv_scale=0.16):
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    corners = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
    bot = [bm.verts.new((*_rot_pt(x, y, cx, cy, ca, sa), z0)) for x, y in corners]
    top = [bm.verts.new((*_rot_pt(x, y, cx, cy, ca, sa), z1)) for x, y in corners]
    faces = [
        bm.faces.new((bot[0], bot[3], bot[2], bot[1])),
        bm.faces.new((top[0], top[1], top[2], top[3])),
    ]
    for i in range(4):
        ni = (i + 1) % 4
        faces.append(bm.faces.new((bot[i], bot[ni], top[ni], top[i])))
    for f in faces:
        f.material_index = mat_idx
    _uv_faces(faces, uv_layer, uv_scale)
    return faces


def add_tapered_cylinder(bm, uv_layer, cx, cy, z0, z1, r_bot, r_mid, r_top, segs=10, mat_idx=0, rot_z=0.0, uv_scale=0.25):
    """Builds a Baehullim (entasis) column or circular finial pedestal using stacked rings."""
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    rings_def = [
        (z0, r_bot),
        (z0 + (z1 - z0) * 0.35, r_mid),
        (z1, r_top),
    ]
    rings = []
    for zv, rv in rings_def:
        ring = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs + rot_z
            ring.append(bm.verts.new((cx + rv * math.cos(a), cy + rv * math.sin(a), zv)))
        rings.append(ring)
    created = []
    for r_i in range(len(rings) - 1):
        ra, rb = rings[r_i], rings[r_i + 1]
        for s in range(segs):
            ns = (s + 1) % segs
            f = bm.faces.new((ra[s], ra[ns], rb[ns], rb[s]))
            f.material_index = mat_idx
            created.append(f)
    fb = bm.faces.new(list(reversed(rings[0])))
    ft = bm.faces.new(rings[-1])
    fb.material_index = mat_idx
    ft.material_index = mat_idx
    created.extend([fb, ft])
    _uv_faces(created, uv_layer, uv_scale)
    return created


def add_strut(bm, uv_layer, p0, p1, radius=0.14, mat_idx=MAT_RED_PINE, sides=6, uv_scale=0.35):
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    if d.length < 1e-4:
        return
    z_axis = d.normalized()
    up = Vector((0.0, 0.0, 1.0)) if abs(z_axis.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    x_axis = up.cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    r0, r1 = [], []
    for s in range(sides):
        a = 2.0 * math.pi * s / sides
        off = (x_axis * math.cos(a) + y_axis * math.sin(a)) * radius
        r0.append(bm.verts.new(v0 + off))
        r1.append(bm.verts.new(v1 + off))
    s_faces = []
    for s in range(sides):
        ns = (s + 1) % sides
        f = bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
        f.material_index = mat_idx
        s_faces.append(f)
    fb = bm.faces.new(list(reversed(r0)))
    ft = bm.faces.new(r1)
    fb.material_index = mat_idx
    ft.material_index = mat_idx
    s_faces.extend([fb, ft])
    _uv_faces(s_faces, uv_layer, uv_scale)


def add_curved_paljak_roof(bm, uv_layer, cx, cy, z_eave, hx, hy, roof_h, rot_z=0.0, mat_roof=MAT_GIWA_ROOF, mat_ridge=MAT_GIWA_RIDGE, mat_plaster=MAT_PLASTER_WALL, mat_rafter=MAT_RED_PINE, overhang=1.8, add_rafters=True, mat_dancheong=MAT_DANCHEONG):
    """Builds an authentic Korean curved hip-and-gable roof (Paljak-jibung) with upturned corners, gable triangles, ridges, chidu finials & 3D eaves rafters."""
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    rx = hx + overhang
    ry = hy + overhang
    # Central main ridge (용마루) runs along long local axis (swap if hy > hx)
    ridge_half_x = max(1.2, hx * 0.56)
    ridge_half_y = 0.0
    ridge_z = z_eave + roof_h

    def pt3(lx, ly, lz):
        wx, wy = _rot_pt(lx, ly, cx, cy, ca, sa)
        return Vector((wx, wy, lz))

    # Parametric smooth curved roof surface sampled on rings u in [0..1] (0 = ridge/gable core, 1 = outer flared eave)
    n_u = 7
    # Build Perimeter loop of 16 segments along each side + 4 hip diagonals
    ring_steps = 8  # points per side edge

    def boundary_xy(u_side, side_idx):
        t = u_side * 2.0 - 1.0  # -1..1
        if side_idx == 0:   # Front (-Y)
            return rx * t, -ry
        elif side_idx == 1: # Right (+X)
            return rx, ry * t
        elif side_idx == 2: # Back (+Y)
            return -rx * t, ry
        else:               # Left (-X)
            return -rx, -ry * t

    def core_xy(u_side, side_idx):
        t = u_side * 2.0 - 1.0
        # Top inner core: ridge line along [-ridge_half_x..ridge_half_x] for Front/Back, gable triangle ridge for Left/Right!
        if side_idx == 0:
            return ridge_half_x * t, 0.0
        elif side_idx == 1:
            return ridge_half_x, 0.0
        elif side_idx == 2:
            return -ridge_half_x * t, 0.0
        else:
            return -ridge_half_x, 0.0

    # Sample curved profile z(frac, corner_flare)
    rings_v = []
    for iu in range(n_u):
        f = iu / (n_u - 1)  # 0 at ridge -> 1 at outer eave
        # Classic Korean concave catenary sag: sharp descent from ridge then flattens smoothly
        z_sag = (1.0 - f) ** 1.75
        ring = []
        for s_i in range(4):
            for k in range(ring_steps):
                u_s = k / ring_steps
                cx0, cy0 = core_xy(u_s, s_i)
                bx1, by1 = boundary_xy(u_s, s_i)
                lx = cx0 + (bx1 - cx0) * f
                ly = cy0 + (by1 - cy0) * f
                # Upturned corner flare (귀솟음 / 추녀 치올림)
                edge_dist = max(abs(u_s * 2.0 - 1.0), 0.0)
                flare = (0.48 * (f ** 2.2) * (edge_dist ** 2.4)) + (0.14 * (f ** 2.0) * (1.0 - abs(ly) / max(ry, 1.0)))
                lz = z_eave + roof_h * z_sag + flare * (1.2 + roof_h * 0.22)
                ring.append(bm.verts.new(pt3(lx, ly, lz)))
        rings_v.append(ring)

    tot_p = 4 * ring_steps
    for iu in range(n_u - 1):
        ra, rb = rings_v[iu], rings_v[iu + 1]
        for p in range(tot_p):
            np_i = (p + 1) % tot_p
            face = bm.faces.new((ra[p], ra[np_i], rb[np_i], rb[p]))
            face.material_index = mat_roof
            face.smooth = True

    # Bottom eave fascia rim & soffit ceiling cover so looking up never reveals hollow shell
    eave_ring = rings_v[-1]
    soffit_ring = [bm.verts.new(v.co - Vector((0.0, 0.0, 0.26))) for v in eave_ring]
    center_sof = bm.verts.new(pt3(0.0, 0.0, z_eave + 0.15))
    for p in range(tot_p):
        np_i = (p + 1) % tot_p
        bm.faces.new((eave_ring[np_i], eave_ring[p], soffit_ring[p], soffit_ring[np_i])).material_index = mat_ridge
        bm.faces.new((soffit_ring[p], soffit_ring[np_i], center_sof)).material_index = mat_rafter

    # Paljak Gable Triangles (합각부) cleanly sculpted on +-X ends!
    gable_x = ridge_half_x * 1.15
    gable_peak_z = z_eave + roof_h * 0.92
    gable_bot_z = z_eave + roof_h * 0.42
    gable_hy = hy * 0.44
    for sign_x in (-1.0, 1.0):
        gx_out = sign_x * (gable_x + 0.22)
        gx_in = sign_x * (gable_x - 0.15)
        gp = [
            bm.verts.new(pt3(gx_out, -gable_hy, gable_bot_z)),
            bm.verts.new(pt3(gx_out, gable_hy, gable_bot_z)),
            bm.verts.new(pt3(gx_out, 0.0, gable_peak_z)),
            bm.verts.new(pt3(gx_in, -gable_hy, gable_bot_z)),
            bm.verts.new(pt3(gx_in, gable_hy, gable_bot_z)),
            bm.verts.new(pt3(gx_in, 0.0, gable_peak_z)),
        ]
        if sign_x > 0:
            bm.faces.new((gp[0], gp[1], gp[2])).material_index = mat_plaster
        else:
            bm.faces.new((gp[1], gp[0], gp[2])).material_index = mat_plaster
        # Exposed Red Pine Bargeboards (풍판 / 박공널) + Chidu center ornaments
        add_strut(bm, uv_layer, pt3(gx_out + sign_x * 0.08, -gable_hy - 0.15, gable_bot_z - 0.1), pt3(gx_out + sign_x * 0.08, 0.0, gable_peak_z + 0.15), radius=0.14, mat_idx=mat_dancheong)
        add_strut(bm, uv_layer, pt3(gx_out + sign_x * 0.08, gable_hy + 0.15, gable_bot_z - 0.1), pt3(gx_out + sign_x * 0.08, 0.0, gable_peak_z + 0.15), radius=0.14, mat_idx=mat_dancheong)

    # 3D Central Ridge (용마루) + Curved Finial Tips (취두/용두)
    add_strut(bm, uv_layer, pt3(-ridge_half_x - 0.25, 0.0, ridge_z + 0.18), pt3(ridge_half_x + 0.25, 0.0, ridge_z + 0.18), radius=0.22, mat_idx=mat_ridge, sides=6)
    for sx in (-1.0, 1.0):
        # Sweeping upturned ridge finials at both ridge ends
        p_end = pt3(sx * (ridge_half_x + 0.22), 0.0, ridge_z + 0.20)
        p_tip = pt3(sx * (ridge_half_x + 0.52), 0.0, ridge_z + 0.65)
        add_strut(bm, uv_layer, p_end, p_tip, radius=0.18, mat_idx=mat_ridge, sides=6)
        # 4 Hip Ridges (추녀마루 + 내림마루) terminating on corner upturned eaves
        for sy in (-1.0, 1.0):
            p_hip_top = pt3(sx * ridge_half_x, sy * 0.1, ridge_z + 0.10)
            p_hip_mid = pt3(sx * (ridge_half_x + rx) * 0.5, sy * ry * 0.54, z_eave + roof_h * 0.36)
            p_hip_tip = pt3(sx * (rx + 0.15), sy * (ry + 0.15), z_eave + 0.55 + roof_h * 0.12)
            add_strut(bm, uv_layer, p_hip_top, p_hip_mid, radius=0.14, mat_idx=mat_ridge)
            add_strut(bm, uv_layer, p_hip_mid, p_hip_tip, radius=0.14, mat_idx=mat_ridge)

    # Exposed 3D Red Pine & Dancheong Rafters (서까래) beneath all 4 eaves
    if add_rafters:
        n_raf_x = max(8, int(rx * 2.0 / 0.72))
        for i in range(n_raf_x + 1):
            lx = -rx * 0.92 + (1.84 * rx) * (i / n_raf_x)
            for sy in (-1.0, 1.0):
                p_in = pt3(lx, sy * max(0.5, hy - 0.15), z_eave + 0.22)
                p_out = pt3(lx, sy * (ry - 0.10), z_eave - 0.20)
                add_strut(bm, uv_layer, p_in, p_out, radius=0.075, mat_idx=mat_rafter, sides=5)
        n_raf_y = max(6, int(ry * 2.0 / 0.72))
        for j in range(n_raf_y + 1):
            ly = -ry * 0.90 + (1.80 * ry) * (j / n_raf_y)
            for sx in (-1.0, 1.0):
                p_in = pt3(sx * max(0.5, hx - 0.15), ly, z_eave + 0.22)
                p_out = pt3(sx * (rx - 0.10), ly, z_eave - 0.20)
                add_strut(bm, uv_layer, p_in, p_out, radius=0.075, mat_idx=mat_rafter, sides=5)

    # Planar-top UV projection over curved Giwa slope so tile flutes run naturally down every slope face!
    for iu in range(n_u):
        for p in range(tot_p):
            v = rings_v[iu][p]
            for f in v.link_faces:
                if f.material_index == mat_roof:
                    for loop in f.loops:
                        co = loop.vert.co
                        dx_w, dy_w = co.x - cx, co.y - cy
                        lx = dx_w * ca + dy_w * sa
                        ly = -dx_w * sa + dy_w * ca
                        # Pick dominant slope orientation for tile ribs running downslope toward eaves
                        if abs(ly) / max(ry, 1.0) >= abs(lx) / max(rx, 1.0):
                            loop[uv_layer].uv = (lx * 0.45, ly * 0.45)
                        else:
                            loop[uv_layer].uv = (ly * 0.45, lx * 0.45)


def add_korean_hall(bm, uv_layer, cx, cy, z_ground, width, depth, wall_h, roof_h, rot_z=0.0, nx_bays=3, ny_bays=2, stylobate_h=1.1, double_roof=False, front_stairs=True, add_rafters=True):
    """Builds a full traditional Korean pavilion/temple hall with stylobate, stone plinths, Baehullim columns, Gongpo brackets, lattice doors & curved Paljak roof."""
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    hx, hy = width * 0.5, depth * 0.5

    def pt3(lx, ly, lz):
        wx, wy = _rot_pt(lx, ly, cx, cy, ca, sa)
        return Vector((wx, wy, lz))

    # 1. Granite Stylobate Terrace (기단) extending well below ground for slope seating
    stylo_x = hx + 1.45
    stylo_y = hy + 1.45
    z_floor = z_ground + stylobate_h
    add_oriented_prism(bm, uv_layer, cx, cy, z_ground - 2.2, z_floor - 0.12, stylo_x, stylo_y, rot_z, MAT_BULGUK_GRANITE)
    # Trim cornice stone step around stylobate top
    add_oriented_prism(bm, uv_layer, cx, cy, z_floor - 0.14, z_floor, stylo_x + 0.18, stylo_y + 0.18, rot_z, MAT_BULGUK_GRANITE)

    if front_stairs and stylobate_h >= 0.45:
        n_steps = max(3, int(round(stylobate_h / 0.25)))
        st_w = min(2.6, width * 0.28)
        for sx_off in (0.0,) if width < 14.0 else (-width * 0.24, width * 0.24):
            scx, scy = _rot_pt(sx_off, -stylo_y - 0.85, cx, cy, ca, sa)
            for s in range(n_steps):
                frac = s / n_steps
                sz = z_ground + frac * stylobate_h
                sy_off = -stylo_y - (1.4 - frac * 1.1)
                step_cx, step_cy = _rot_pt(sx_off, sy_off, cx, cy, ca, sa)
                add_oriented_prism(bm, uv_layer, step_cx, step_cy, z_ground - 1.2, sz + 0.22, st_w * 0.5, 0.35, rot_z, MAT_BULGUK_GRANITE)
            # Sloped cheek-stones (소맷돌)
            for side in (-1.0, 1.0):
                ch_x, ch_y = _rot_pt(sx_off + side * (st_w * 0.5 + 0.18), -stylo_y - 0.72, cx, cy, ca, sa)
                add_oriented_prism(bm, uv_layer, ch_x, ch_y, z_ground - 0.6, z_floor + 0.18, 0.16, 0.82, rot_z, MAT_BULGUK_GRANITE)

    # 2. Inner Wood Maru Deck + Core Plaster Walls + Lattice Doors (인방/창방/분합문)
    wall_hx = max(1.0, hx - 0.35)
    wall_hy = max(1.0, hy - 0.35)
    add_oriented_prism(bm, uv_layer, cx, cy, z_floor, z_floor + 0.18, wall_hx + 0.55, wall_hy + 0.55, rot_z, MAT_RED_PINE)
    # Recessed lower plaster & upper hanji lattice facade
    add_oriented_prism(bm, uv_layer, cx, cy, z_floor + 0.18, z_floor + wall_h * 0.32, wall_hx, wall_hy, rot_z, MAT_PLASTER_WALL)
    add_oriented_prism(bm, uv_layer, cx, cy, z_floor + wall_h * 0.32, z_floor + wall_h * 0.78, wall_hx * 0.99, wall_hy * 0.99, rot_z, MAT_HANJI_LATTICE, uv_scale=0.32)
    # Dancheong upper architrave band under eaves
    add_oriented_prism(bm, uv_layer, cx, cy, z_floor + wall_h * 0.78, z_floor + wall_h, wall_hx + 0.38, wall_hy + 0.38, rot_z, MAT_DANCHEONG, uv_scale=0.35)

    # 3. Carved Granite Plinths (주초석) + Baehullim Columns (배흘림 기둥) + Gongpo Brackets (공포)
    col_x = [-hx + (2.0 * hx * i / nx_bays) for i in range(nx_bays + 1)]
    col_y = [-hy + (2.0 * hy * j / ny_bays) for j in range(ny_bays + 1)]
    z_col_top = z_floor + wall_h
    for ix, lx in enumerate(col_x):
        for jy, ly in enumerate(col_y):
            if 0 < ix < nx_bays and 0 < jy < ny_bays:
                continue  # exterior perimeter colonnade
            px, py = _rot_pt(lx, ly, cx, cy, ca, sa)
            add_tapered_cylinder(bm, uv_layer, px, py, z_floor, z_floor + 0.28, 0.42, 0.40, 0.32, segs=8, mat_idx=MAT_BULGUK_GRANITE, rot_z=rot_z)
            add_tapered_cylinder(bm, uv_layer, px, py, z_floor + 0.26, z_col_top, 0.22, 0.26, 0.19, segs=8, mat_idx=MAT_RED_PINE)
            # Gongpo 2-tier bracket head stepping outwards
            add_oriented_prism(bm, uv_layer, px, py, z_col_top - 0.15, z_col_top + 0.25, 0.38, 0.38, rot_z, MAT_DANCHEONG, uv_scale=0.4)
            add_oriented_prism(bm, uv_layer, px, py, z_col_top + 0.25, z_col_top + 0.58, 0.58, 0.58, rot_z, MAT_DANCHEONG, uv_scale=0.4)

    # Intermediate bracket blocks between bays (다포)
    for ix in range(nx_bays):
        mx = 0.5 * (col_x[ix] + col_x[ix + 1])
        for ly in (-hy, hy):
            px, py = _rot_pt(mx, ly, cx, cy, ca, sa)
            add_oriented_prism(bm, uv_layer, px, py, z_col_top + 0.1, z_col_top + 0.55, 0.46, 0.46, rot_z, MAT_DANCHEONG, uv_scale=0.4)

    # 4. Flagship Curved Paljak Roof (single or Chungcheong/2-tier double roof!)
    if double_roof:
        add_curved_paljak_roof(bm, uv_layer, cx, cy, z_col_top + 0.45, hx, hy, roof_h * 0.52, rot_z, overhang=2.1, add_rafters=add_rafters)
        z_upper = z_col_top + roof_h * 0.40 + 0.9
        add_oriented_prism(bm, uv_layer, cx, cy, z_col_top + 0.6, z_upper, hx * 0.68, hy * 0.68, rot_z, MAT_DANCHEONG, uv_scale=0.32)
        add_curved_paljak_roof(bm, uv_layer, cx, cy, z_upper, hx * 0.70, hy * 0.70, roof_h * 0.72, rot_z, overhang=1.8, add_rafters=add_rafters)
    else:
        add_curved_paljak_roof(bm, uv_layer, cx, cy, z_col_top + 0.45, hx, hy, roof_h, rot_z, overhang=1.85, add_rafters=add_rafters)


def add_dabotap(bm, uv_layer, cx, cy, z0, scale=1.0, rot_z=0.0):
    """National Treasure No. 20: Dabotap (다보탑) — 10.3m sculptural granite pagoda with 4 stairs, square piers, stone lion, octagonal lotus balcony & octagonal canopy roof."""
    s = scale
    ca, sa = math.cos(rot_z), math.sin(rot_z)

    def pt2(lx, ly):
        return _rot_pt(lx * s, ly * s, cx, cy, ca, sa)

    # Base foundation stone & main stylobate platform (4.4m x 4.4m, height 1.7m)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 - 1.2 * s, z0 + 0.25 * s, 2.55 * s, 2.55 * s, rot_z, MAT_BULGUK_GRANITE)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 + 0.25 * s, z0 + 1.65 * s, 2.20 * s, 2.20 * s, rot_z, MAT_PAGODA_GRANITE)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 + 1.65 * s, z0 + 1.85 * s, 2.38 * s, 2.38 * s, rot_z, MAT_PAGODA_GRANITE)

    # 4 cardinal granite staircases with side balustrade cheek walls!
    for dir_i in range(4):
        da = rot_z + dir_i * (math.pi * 0.5)
        dca, dsa = math.cos(da), math.sin(da)
        for st_i in range(5):
            r_step = (2.25 + (4 - st_i) * 0.22) * s
            sz = z0 + 0.25 * s + (st_i + 1) * 0.28 * s
            sx_w, sy_w = cx + r_step * dca, cy + r_step * dsa
            add_oriented_prism(bm, uv_layer, sx_w, sy_w, z0, sz, 0.22 * s, 0.72 * s, da, MAT_PAGODA_GRANITE)
        for side_y in (-0.82 * s, 0.82 * s):
            ch_x = cx + 2.68 * s * dca - side_y * dsa
            ch_y = cy + 2.68 * s * dsa + side_y * dca
            add_oriented_prism(bm, uv_layer, ch_x, ch_y, z0, z0 + 1.92 * s, 0.55 * s, 0.14 * s, da, MAT_PAGODA_GRANITE)

    # Corner square pillars (4 outer columns) + central square pier + stone lion statue!
    z_col0 = z0 + 1.85 * s
    z_col1 = z_col0 + 2.25 * s
    add_oriented_prism(bm, uv_layer, cx, cy, z_col0, z_col1, 0.52 * s, 0.52 * s, rot_z, MAT_PAGODA_GRANITE)
    for sx in (-1.32, 1.32):
        for sy in (-1.32, 1.32):
            px, py = pt2(sx, sy)
            add_oriented_prism(bm, uv_layer, px, py, z_col0, z_col0 + 0.22 * s, 0.34 * s, 0.34 * s, rot_z, MAT_PAGODA_GRANITE)
            add_oriented_prism(bm, uv_layer, px, py, z_col0 + 0.22 * s, z_col1 - 0.22 * s, 0.24 * s, 0.24 * s, rot_z, MAT_PAGODA_GRANITE)
            # Bracket stone cap (두공 받침)
            add_oriented_prism(bm, uv_layer, px, py, z_col1 - 0.22 * s, z_col1, 0.42 * s, 0.42 * s, rot_z, MAT_PAGODA_GRANITE)

    # Crouching Stone Lion statue facing South (-Y) inside open 1st tier
    lx_lion, ly_lion = pt2(0.0, -1.25)
    add_oriented_prism(bm, uv_layer, lx_lion, ly_lion, z_col0, z_col0 + 0.55 * s, 0.28 * s, 0.34 * s, rot_z, MAT_PAGODA_GRANITE)
    add_tapered_cylinder(bm, uv_layer, lx_lion, ly_lion, z_col0 + 0.50 * s, z_col0 + 0.92 * s, 0.22 * s, 0.24 * s, 0.16 * s, 8, MAT_PAGODA_GRANITE)

    # 2nd tier square stone roof platform & carved square balustrade (난간)
    add_oriented_prism(bm, uv_layer, cx, cy, z_col1, z_col1 + 0.42 * s, 2.02 * s, 2.02 * s, rot_z, MAT_PAGODA_GRANITE)
    z_bal = z_col1 + 0.42 * s
    for side_i in range(4):
        ra = rot_z + side_i * (math.pi * 0.5)
        rx_b = cx + 1.55 * s * math.cos(ra)
        ry_b = cy + 1.55 * s * math.sin(ra)
        add_oriented_prism(bm, uv_layer, rx_b, ry_b, z_bal, z_bal + 0.62 * s, 0.11 * s, 1.55 * s, ra, MAT_PAGODA_GRANITE)

    # Octagonal bamboo-joint core + Lotus pedestal + Octagonal balustrade + 8 octagonal pillars + Octagonal Canopy Roof!
    z_oct0 = z_bal
    add_tapered_cylinder(bm, uv_layer, cx, cy, z_oct0, z_oct0 + 0.65 * s, 1.05 * s, 0.95 * s, 1.18 * s, 8, MAT_PAGODA_GRANITE, rot_z)
    z_oct1 = z_oct0 + 0.65 * s
    add_tapered_cylinder(bm, uv_layer, cx, cy, z_oct1, z_oct1 + 0.48 * s, 1.38 * s, 1.44 * s, 1.35 * s, 8, MAT_PAGODA_GRANITE, rot_z)
    z_oct_p0 = z_oct1 + 0.48 * s
    z_oct_p1 = z_oct_p0 + 1.35 * s
    add_tapered_cylinder(bm, uv_layer, cx, cy, z_oct_p0, z_oct_p1, 0.45 * s, 0.42 * s, 0.40 * s, 8, MAT_PAGODA_GRANITE, rot_z)
    for k in range(8):
        a = rot_z + k * (math.pi * 0.25)
        opx, opy = cx + 0.98 * s * math.cos(a), cy + 0.98 * s * math.sin(a)
        add_tapered_cylinder(bm, uv_layer, opx, opy, z_oct_p0, z_oct_p1, 0.13 * s, 0.14 * s, 0.12 * s, 6, MAT_PAGODA_GRANITE)

    # Octagonal Lotus Stone Roof (팔각 옥개석) + Upper Finial Spire (상륜부 노반/복발/보주)
    add_tapered_cylinder(bm, uv_layer, cx, cy, z_oct_p1, z_oct_p1 + 0.36 * s, 1.05 * s, 1.32 * s, 1.48 * s, 8, MAT_PAGODA_GRANITE, rot_z)
    add_tapered_cylinder(bm, uv_layer, cx, cy, z_oct_p1 + 0.36 * s, z_oct_p1 + 1.10 * s, 1.48 * s, 0.98 * s, 0.45 * s, 8, MAT_PAGODA_GRANITE, rot_z)
    z_fin = z_oct_p1 + 1.10 * s
    add_tapered_cylinder(bm, uv_layer, cx, cy, z_fin, z_fin + 0.32 * s, 0.48 * s, 0.45 * s, 0.38 * s, 8, MAT_PAGODA_GRANITE, rot_z)
    add_tapered_cylinder(bm, uv_layer, cx, cy, z_fin + 0.32 * s, z_fin + 1.65 * s, 0.28 * s, 0.20 * s, 0.06 * s, 8, MAT_PAGODA_GRANITE, rot_z)


def add_seokgatap(bm, uv_layer, cx, cy, z0, scale=1.0, rot_z=0.0):
    """National Treasure No. 21: Seokgatap (석가탑) — 10.8m classic Silla 3-story granite pagoda with 2-tier stylobate, 5-step roof cornices & carved spire."""
    s = scale
    # Double Silla stylobate (하층기단 + 상층기단 with pilaster bands)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 - 1.2 * s, z0 + 0.30 * s, 2.35 * s, 2.35 * s, rot_z, MAT_BULGUK_GRANITE)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 + 0.30 * s, z0 + 1.15 * s, 2.02 * s, 2.02 * s, rot_z, MAT_PAGODA_GRANITE)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 + 1.15 * s, z0 + 1.38 * s, 2.12 * s, 2.12 * s, rot_z, MAT_PAGODA_GRANITE)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 + 1.38 * s, z0 + 2.65 * s, 1.52 * s, 1.52 * s, rot_z, MAT_PAGODA_GRANITE)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 + 2.65 * s, z0 + 2.95 * s, 1.72 * s, 1.72 * s, rot_z, MAT_PAGODA_GRANITE)

    z_cur = z0 + 2.95 * s
    # Three Stories (옥신 + 5-stepped Okgaeseok roof stones!)
    stories = [
        (1.05, 1.38, 1.88, 0.72),
        (0.84, 0.96, 1.56, 0.62),
        (0.68, 0.80, 1.30, 0.56),
    ]
    for core_h, body_h, roof_h, _unused in stories:
        # Pagoda body (탑신부)
        add_oriented_prism(bm, uv_layer, cx, cy, z_cur, z_cur + body_h * s, core_h * s, core_h * s, rot_z, MAT_PAGODA_GRANITE)
        z_cur += body_h * s
        # 5 carved stepped eaves corbels under each roof stone (옥개석 5단 층급받침)
        for step_k in range(5):
            st_r = (core_h * 0.92 + step_k * 0.14) * s
            add_oriented_prism(bm, uv_layer, cx, cy, z_cur, z_cur + 0.09 * s, st_r, st_r, rot_z, MAT_PAGODA_GRANITE)
            z_cur += 0.09 * s
        # Broad sloping granite roof slab (낙수면 with crisp taper)
        eave_r = roof_h * s
        top_r = core_h * 0.82 * s
        ca, sa = math.cos(rot_z), math.sin(rot_z)
        c_pts = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        b_v = [bm.verts.new((*_rot_pt(x * eave_r, y * eave_r, cx, cy, ca, sa), z_cur)) for x, y in c_pts]
        # Slightly raised eave tips
        m_v = [bm.verts.new((*_rot_pt(x * (eave_r * 1.03), y * (eave_r * 1.03), cx, cy, ca, sa), z_cur + 0.14 * s)) for x, y in c_pts]
        t_v = [bm.verts.new((*_rot_pt(x * top_r, y * top_r, cx, cy, ca, sa), z_cur + 0.52 * s)) for x, y in c_pts]
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((b_v[i], b_v[ni], m_v[ni], m_v[i])).material_index = MAT_PAGODA_GRANITE
            bm.faces.new((m_v[i], m_v[ni], t_v[ni], t_v[i])).material_index = MAT_PAGODA_GRANITE
        bm.faces.new(t_v).material_index = MAT_PAGODA_GRANITE
        z_cur += 0.52 * s

    # Carved Silla Sangnyunbu Finial (노반 -> 복발 -> 앙화 -> 보륜 -> 보개 -> 수연/용차 -> 보주)
    add_oriented_prism(bm, uv_layer, cx, cy, z_cur, z_cur + 0.28 * s, 0.56 * s, 0.56 * s, rot_z, MAT_PAGODA_GRANITE)
    z_cur += 0.28 * s
    finial_tiers = [
        (0.32, 0.42, 0.40, 0.26),  # Bokbal
        (0.26, 0.24, 0.36, 0.42),  # Anghwa
        (0.85, 0.34, 0.32, 0.26),  # Boryun stack
        (0.25, 0.42, 0.40, 0.20),  # Bogae
        (0.55, 0.16, 0.22, 0.04),  # Boju tip
    ]
    for dh, r0, rm, r1 in finial_tiers:
        add_tapered_cylinder(bm, uv_layer, cx, cy, z_cur, z_cur + dh * s, r0 * s, rm * s, r1 * s, 10, MAT_PAGODA_GRANITE)
        z_cur += dh * s


def add_stone_bridge_stairs(bm, uv_layer, cx, cy, z_bot, z_top, width, length, rot_z=0.0, n_steps=18, arch=True):
    """Builds Bulguksa's iconic arched stone staircase bridges (청운교·백운교 / 연화교·칠보교 / 해탈교)."""
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    hx = width * 0.5
    hy = length * 0.5

    def pt3(lx, ly, lz):
        wx, wy = _rot_pt(lx, ly, cx, cy, ca, sa)
        return Vector((wx, wy, lz))

    # Left & Right sloped stone stringers (홍예 석축 측벽) grounded deeply (-3.0m) so no gap ever hovers
    for side in (-1.0, 1.0):
        lx_wall = side * (hx + 0.22)
        z_floor = z_bot - 3.0
        p_bl = bm.verts.new(pt3(lx_wall - 0.22, -hy, z_floor))
        p_br = bm.verts.new(pt3(lx_wall - 0.22, hy, z_floor))
        p_tr = bm.verts.new(pt3(lx_wall - 0.22, hy, z_top + 0.58))
        p_tl = bm.verts.new(pt3(lx_wall - 0.22, -hy, z_bot + 0.78))

        q_bl = bm.verts.new(pt3(lx_wall + 0.22, -hy, z_floor))
        q_br = bm.verts.new(pt3(lx_wall + 0.22, hy, z_floor))
        q_tr = bm.verts.new(pt3(lx_wall + 0.22, hy, z_top + 0.58))
        q_tl = bm.verts.new(pt3(lx_wall + 0.22, -hy, z_bot + 0.78))

        for f in (
            bm.faces.new((p_bl, p_br, p_tr, p_tl)),
            bm.faces.new((q_br, q_bl, q_tl, q_tr)),
            bm.faces.new((p_tl, p_tr, q_tr, q_tl)),
            bm.faces.new((q_bl, p_bl, p_tl, q_tl)),
            bm.faces.new((p_br, q_br, q_tr, p_tr)),
        ):
            f.material_index = MAT_BULGUK_GRANITE

        # Turned granite balustrade posts along staircase edge
        for pk in range(0, n_steps + 1, max(2, n_steps // 4)):
            pf = pk / n_steps
            py_l = -hy + length * pf
            pz_l = z_bot + (z_top - z_bot) * pf + 0.58
            px_w, py_w = _rot_pt(lx_wall, py_l, cx, cy, ca, sa)
            add_tapered_cylinder(bm, uv_layer, px_w, py_w, pz_l, pz_l + 0.78, 0.14, 0.12, 0.15, 6, MAT_BULGUK_GRANITE)

    # Solid sloped abutment core + upper stepped treads (eliminates dark hollow underside gaps)
    step_d = length / n_steps
    step_h = (z_top - z_bot) / n_steps
    for k in range(n_steps):
        ly = -hy + (k + 0.5) * step_d
        lz = z_bot + (k + 1) * step_h
        # Keep graceful arch opening under upper-mid section when height diff >= 1.5m
        step_base = z_bot - 2.4
        if arch and (z_top - z_bot) >= 1.5 and 0.25 * n_steps <= k <= 0.65 * n_steps:
            frac = abs((k / n_steps) - 0.45) / 0.20
            arch_clear = z_bot + max(0.0, 1.35 * (1.0 - frac * frac))
            step_base = min(lz - step_h * 1.4, arch_clear)
        scx, scy = _rot_pt(0.0, ly, cx, cy, ca, sa)
        add_oriented_prism(bm, uv_layer, scx, scy, step_base, lz, hx, step_d * 0.54, rot_z, MAT_BULGUK_GRANITE)


def add_choga_house(bm, uv_layer, cx, cy, z0, width=7.5, depth=5.2, wall_h=2.3, roof_h=2.1, rot_z=0.0):
    """Builds an authentic Korean thatched-roof cottage (초가집) with rounded golden rice-straw mushroom/saddle dome."""
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    hx = width * 0.5
    hy = depth * 0.5
    # Mud-and-fieldstone low foundation
    add_oriented_prism(bm, uv_layer, cx, cy, z0 - 1.2, z0 + 0.28, hx + 0.35, hy + 0.35, rot_z, MAT_BOULDER_STONE, uv_scale=0.22)
    z_fl = z0 + 0.28
    # Whitewashed earthen plaster walls + warm Hanji window paper panels + pine posts
    w_hx = max(1.2, hx - 0.18)
    w_hy = max(1.0, hy - 0.18)
    add_oriented_prism(bm, uv_layer, cx, cy, z_fl, z_fl + wall_h, w_hx, w_hy, rot_z, MAT_PLASTER_WALL, uv_scale=0.25)
    add_oriented_prism(bm, uv_layer, cx, cy, z_fl + 0.45, z_fl + wall_h * 0.72, w_hx + 0.04, w_hy - 0.35, rot_z, MAT_HANJI_LATTICE, uv_scale=0.45)
    # Four corner & mid wooden veranda posts + raised narrow Maru deck
    for sx in (-1.0, 0.0, 1.0):
        for sy in (-1.0, 1.0):
            px, py = _rot_pt(sx * w_hx, sy * w_hy, cx, cy, ca, sa)
            add_tapered_cylinder(bm, uv_layer, px, py, z_fl, z_fl + wall_h, 0.11, 0.10, 0.10, 6, MAT_RED_PINE)
    # Layered billowing golden rice-straw dome roof (이엉 초가지붕 — smoothly domed rounded hip saddle!)
    ov = 0.85
    rx = hx + ov
    ry = hy + ov
    z_eave = z_fl + wall_h - 0.15
    ridge_x = max(0.4, (hx - hy) * 0.58)
    n_u = 6
    ring_steps = 8

    def _p3(lx, ly, lz):
        wx, wy = _rot_pt(lx, ly, cx, cy, ca, sa)
        return Vector((wx, wy, lz))

    # Perimeter points (oval-rounded corners for authentic woven thatch bulge!)
    edge_pts = []
    for k in range(ring_steps):
        t = k / ring_steps
        edge_pts.append((-rx + 2.0 * rx * t, -ry))
    for k in range(ring_steps):
        t = k / ring_steps
        edge_pts.append((rx, -ry + 2.0 * ry * t))
    for k in range(ring_steps):
        t = k / ring_steps
        edge_pts.append((rx - 2.0 * rx * t, ry))
    for k in range(ring_steps):
        t = k / ring_steps
        edge_pts.append((-rx, ry - 2.0 * ry * t))

    rings = []
    for u_i in range(n_u):
        u = u_i / (n_u - 1)
        # Dome profile sin(pi/2 * (1 - u)) produces soft bulbous straw thatch silhouette
        drop = (1.0 - math.sin(max(0.0, 1.0 - u) * math.pi * 0.5)) * roof_h
        ring = []
        for ex, ey in edge_pts:
            tx = ex * (ridge_x / max(rx, 0.5)) if abs(ex) > 0.01 else 0.0
            tx = max(-ridge_x, min(ridge_x, tx))
            # Slightly soften sharp square corners toward oval (factor 0.90 at diagonals)
            corner_soft = 1.0 - 0.12 * (abs(ex / max(rx, 0.1)) * abs(ey / max(ry, 0.1)))
            lx = tx + (ex * corner_soft - tx) * u
            ly = 0.0 + (ey * corner_soft) * u
            ring.append(bm.verts.new(_p3(lx, ly, z_eave + roof_h - drop)))
        rings.append(ring)

    created = []
    n_p = len(edge_pts)
    for r_i in range(n_u - 1):
        ra, rb = rings[r_i], rings[r_i + 1]
        for j in range(n_p):
            nj = (j + 1) % n_p
            f = bm.faces.new((ra[j], rb[j], rb[nj], ra[nj]))
            f.material_index = MAT_CHOGA_ROOF
            created.append(f)
    # Thick straw eave cuff downward so thatch looks cushioned & solid
    eave_ring = rings[-1]
    bot_ring = [bm.verts.new((v.co.x, v.co.y, v.co.z - 0.28)) for v in eave_ring]
    for j in range(n_p):
        nj = (j + 1) % n_p
        f = bm.faces.new((eave_ring[j], bot_ring[j], bot_ring[nj], eave_ring[nj]))
        f.material_index = MAT_CHOGA_ROOF
        created.append(f)
    # Ridge woven straw braid cap (`용마름`)
    add_oriented_prism(bm, uv_layer, cx, cy, z_eave + roof_h - 0.08, z_eave + roof_h + 0.34, ridge_x + 0.35, 0.34, rot_z, MAT_CHOGA_ROOF, uv_scale=0.35)
    _uv_faces(created, uv_layer, 0.30)


def add_janggyeong_hall(bm, uv_layer, cx, cy, z0, width=54.0, depth=9.5, wall_h=4.6, roof_h=4.2, rot_z=0.0):
    """Builds Haeinsa Janggyeong Panjeon (UNESCO Tripitaka Koreana) with signature natural-ventilation wooden louvers (살창)."""
    add_korean_hall(
        bm, uv_layer, cx, cy, z0,
        width=width, depth=depth, wall_h=wall_h, roof_h=roof_h,
        rot_z=rot_z, nx_bays=15, ny_bays=2, stylobate_h=1.1, double_roof=False, front_stairs=True
    )
    # Signature asymmetric wide-and-narrow pine wooden slatted louver grilles along both long facades
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    n_louvers = max(8, int(width / 3.4))
    z_fl = z0 + 1.1
    for i in range(n_louvers):
        lx = -width * 0.44 + width * 0.88 * ((i + 0.5) / n_louvers)
        slat_w = 1.15 if (i % 2 == 0) else 0.72
        for side in (-1.0, 1.0):
            ly = side * (depth * 0.48)
            wx, wy = _rot_pt(lx, ly, cx, cy, ca, sa)
            add_oriented_prism(bm, uv_layer, wx, wy, z_fl + 0.55, z_fl + wall_h - 0.55, slat_w * 0.5, 0.14, rot_z, MAT_RED_PINE, uv_scale=0.4)


def add_jeongnimsa_pagoda(bm, uv_layer, cx, cy, z0, scale=1.0, rot_z=0.0):
    """Builds Buyeo Jeongnimsaji 5-Story Stone Pagoda (National Treasure #9) with slim tapering Baekje piers & broad thin eaves."""
    s = scale
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    # Low 1-tier broad Baekje stone stylobate platform with stepped perimeter curb
    add_oriented_prism(bm, uv_layer, cx, cy, z0 - 0.8 * s, z0 + 0.85 * s, 2.75 * s, 2.75 * s, rot_z, MAT_PAGODA_GRANITE)
    add_oriented_prism(bm, uv_layer, cx, cy, z0 + 0.85 * s, z0 + 1.25 * s, 2.45 * s, 2.45 * s, rot_z, MAT_PAGODA_GRANITE)

    z_cur = z0 + 1.25 * s
    # Ground story is characteristically tall with tapered wooden-style corner piers (민흘림 우주)
    stories = [
        (1.38, 2.25, 2.55, 1.28),
        (1.12, 1.05, 2.22, 1.02),
        (0.92, 0.88, 1.92, 0.84),
        (0.75, 0.76, 1.66, 0.68),
        (0.60, 0.64, 1.42, 0.52),
    ]
    for idx_s, (core_h, body_h, roof_h, top_r) in enumerate(stories):
        # Main stone core tapering subtly toward top (`배흘림` entasis feel via upper inset)
        add_oriented_prism(bm, uv_layer, cx, cy, z_cur, z_cur + body_h * s, core_h * s, core_h * s, rot_z, MAT_PAGODA_GRANITE)
        # Signature protruding corner pillar reliefs (우주) on each face of 1st-5th stories
        if idx_s == 0:
            for sx in (-1.0, 1.0):
                for sy in (-1.0, 1.0):
                    px, py = _rot_pt(sx * core_h * s * 0.96, sy * core_h * s * 0.96, cx, cy, ca, sa)
                    add_tapered_cylinder(bm, uv_layer, px, py, z_cur, z_cur + body_h * s, 0.16 * s, 0.14 * s, 0.12 * s, 6, MAT_PAGODA_GRANITE)
        z_cur += body_h * s
        # Subtle thin 3-stepped Baekje corbel under wide slender roof stone (`옥개석`)
        for c_step in range(3):
            sr = (core_h * 0.92 + c_step * 0.18) * s
            add_oriented_prism(bm, uv_layer, cx, cy, z_cur, z_cur + 0.09 * s, sr, sr, rot_z, MAT_PAGODA_GRANITE)
            z_cur += 0.09 * s
        # Wide, paper-thin flat Baekje roof slab with gentle upturned tips
        eave_r = roof_h * s
        pts_u = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        vb = [bm.verts.new((*_rot_pt(x * eave_r, y * eave_r, cx, cy, ca, sa), z_cur)) for x, y in pts_u]
        vm = [bm.verts.new((*_rot_pt(x * eave_r * 1.05, y * eave_r * 1.05, cx, cy, ca, sa), z_cur + 0.14 * s)) for x, y in pts_u]
        vt = [bm.verts.new((*_rot_pt(x * top_r * s, y * top_r * s, cx, cy, ca, sa), z_cur + 0.36 * s)) for x, y in pts_u]
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((vb[i], vb[ni], vm[ni], vm[i])).material_index = MAT_PAGODA_GRANITE
            bm.faces.new((vm[i], vm[ni], vt[ni], vt[i])).material_index = MAT_PAGODA_GRANITE
        bm.faces.new(vt).material_index = MAT_PAGODA_GRANITE
        z_cur += 0.36 * s

    # Remaining lotus finial pedestal (`노반`)
    add_oriented_prism(bm, uv_layer, cx, cy, z_cur, z_cur + 0.42 * s, 0.38 * s, 0.38 * s, rot_z, MAT_PAGODA_GRANITE)


def add_arched_wooden_bridge(bm, uv_layer, p0, p1, z0, z1, arch_lift=1.8, width=3.2, n_segs=14):
    """Builds a continuous gracefully arched Korean wooden garden bridge with pine handrails and timber piers (`궁남지 목교`)."""
    ax, ay = p0
    bx, by = p1
    dx, dy = bx - ax, by - ay
    ln = math.hypot(dx, dy)
    if ln < 0.5:
        return
    tx, ty = dx / ln, dy / ln
    nx, ny = -ty, tx
    hw = width * 0.5
    ang = math.atan2(dy, dx)

    rings = []
    for k in range(n_segs + 1):
        u = k / n_segs
        cx = ax + dx * u
        cy = ay + dy * u
        z_top = z0 + (z1 - z0) * u + math.sin(u * math.pi) * arch_lift
        z_bot = z_top - 0.28
        # 4 verts forming solid cross-section plank ring
        rings.append((
            bm.verts.new((cx - nx * hw, cy - ny * hw, z_bot)),
            bm.verts.new((cx - nx * hw, cy - ny * hw, z_top)),
            bm.verts.new((cx + nx * hw, cy + ny * hw, z_top)),
            bm.verts.new((cx + nx * hw, cy + ny * hw, z_bot)),
        ))
        # Supporting wooden piers & vertical handrail posts every 2 segments
        if k % 2 == 0:
            for side in (-1.0, 1.0):
                px = cx + side * nx * (hw - 0.14)
                py = cy + side * ny * (hw - 0.14)
                if 0 < k < n_segs:
                    add_tapered_cylinder(bm, uv_layer, px, py, min(z0, z1) - 1.8, z_bot + 0.05, 0.14, 0.13, 0.12, 6, MAT_RED_PINE)
                add_tapered_cylinder(bm, uv_layer, px, py, z_top, z_top + 0.85, 0.11, 0.10, 0.12, 6, MAT_RED_PINE)

    b_faces = []
    for k in range(n_segs):
        a, b = rings[k], rings[k + 1]
        for i0, i1 in ((0, 1), (1, 2), (2, 3), (3, 0)):
            f = bm.faces.new((a[i0], b[i0], b[i1], a[i1]))
            f.material_index = MAT_RED_PINE
            b_faces.append(f)
        # Continuous handrail bars along top of left & right posts
        ca_x, ca_y = ax + dx * (k / n_segs), ay + dy * (k / n_segs)
        cb_x, cb_y = ax + dx * ((k + 1) / n_segs), ay + dy * ((k + 1) / n_segs)
        za = z0 + (z1 - z0) * (k / n_segs) + math.sin((k / n_segs) * math.pi) * arch_lift + 0.78
        zb = z0 + (z1 - z0) * ((k + 1) / n_segs) + math.sin(((k + 1) / n_segs) * math.pi) * arch_lift + 0.78
        for side in (-1.0, 1.0):
            add_strut(bm, uv_layer, (ca_x + side * nx * (hw - 0.14), ca_y + side * ny * (hw - 0.14), za), (cb_x + side * nx * (hw - 0.14), cb_y + side * ny * (hw - 0.14), zb), radius=0.065, mat_idx=MAT_RED_PINE, sides=5)
    _uv_faces(b_faces, uv_layer, 0.25)


def paint_terrain_biomes(ter_obj, pick_rgb_fn):
    """Repaints terrain per-vertex with neighbor smoothing and smooth polygon normals to eliminate flat grid tiles."""
    if not ter_obj or not ter_obj.data:
        return
    mesh = ter_obj.data
    col_attr = mesh.color_attributes.active_color or mesh.color_attributes.get("Col")
    if not col_attr:
        return
    verts = mesh.vertices
    n_verts = len(verts)
    vert_cols = [None] * n_verts
    neighbors = [set() for _ in range(n_verts)]
    is_wet = [False] * n_verts

    for poly in mesh.polygons:
        poly.use_smooth = True
        v_ids = poly.vertices
        n_v = len(v_ids)
        zs = [verts[i].co.z for i in v_ids]
        z_span = max(zs) - min(zs)
        for k, vi in enumerate(v_ids):
            neighbors[vi].add(v_ids[(k + 1) % n_v])
            neighbors[vi].add(v_ids[(k - 1) % n_v])
            if vert_cols[vi] is None:
                co = verts[vi].co
                rgba = pick_rgb_fn(co.x, co.y, co.z, z_span)
                vert_cols[vi] = tuple(rgba) if rgba is not None else (0.16, 0.36, 0.17, 1.0)
                if rgba is not None and rgba[2] > rgba[0] * 1.6 and rgba[0] < 0.12:
                    is_wet[vi] = True

    for _ in range(2):
        nxt = list(vert_cols)
        for vi in range(n_verts):
            c = vert_cols[vi]
            if c is None or is_wet[vi] or not neighbors[vi]:
                continue
            ar = ag = ab = cnt = 0.0
            for ni in neighbors[vi]:
                nc = vert_cols[ni]
                if nc is not None and not is_wet[ni]:
                    ar += nc[0]; ag += nc[1]; ab += nc[2]; cnt += 1.0
            if cnt > 0.0:
                nxt[vi] = (c[0] * 0.55 + (ar / cnt) * 0.45, c[1] * 0.55 + (ag / cnt) * 0.45, c[2] * 0.55 + (ab / cnt) * 0.45, c[3])
        vert_cols = nxt

    cols = col_attr.data
    for poly in mesh.polygons:
        for vi, li in zip(poly.vertices, poly.loop_indices):
            if vert_cols[vi] is not None:
                cols[li].color = vert_cols[vi]
    mesh.update()


def _add_organic_foliage_cloud(bm, uv_layer, cx, cy, cz, rx, ry, rz, mat_idx=0, seed=0.0, u_segs=8, v_segs=5):
    """Creates a ruffled organic foliage canopy cluster (flat-bottomed windswept pine/leaf puff) in O(1)."""
    rings = []
    # Bottom apex
    z_bot = cz - rz * 0.55
    v_bot = bm.verts.new((cx, cy, z_bot))
    for iv in range(1, v_segs):
        phi = -math.pi * 0.5 + math.pi * (iv / v_segs)
        cp, sp = math.cos(phi), math.sin(phi)
        # Squashed underside for natural Korean umbrella pine / zelkova silhouette
        z_mod = sp * rz * (0.58 if sp < 0.0 else 1.0)
        ring = []
        for iu in range(u_segs):
            th = 2.0 * math.pi * iu / u_segs + seed * 0.35
            wob = 1.0 + 0.18 * math.sin(th * 3.0 + seed * 1.9 + iv * 1.2) + 0.10 * math.cos(th * 5.0 - seed)
            vx = cx + math.cos(th) * cp * rx * wob
            vy = cy + math.sin(th) * cp * ry * wob
            vz = cz + z_mod * (0.94 + 0.08 * math.sin(th * 2.0 + seed))
            ring.append(bm.verts.new((vx, vy, vz)))
        rings.append(ring)
    v_top = bm.verts.new((cx, cy, cz + rz * 0.96))

    faces = []
    # Bottom fan
    r0 = rings[0]
    for iu in range(u_segs):
        ni = (iu + 1) % u_segs
        f = bm.faces.new((v_bot, r0[ni], r0[iu]))
        f.material_index = mat_idx
        faces.append(f)
    # Side quads
    for ir in range(len(rings) - 1):
        ra, rb = rings[ir], rings[ir + 1]
        for iu in range(u_segs):
            ni = (iu + 1) % u_segs
            f = bm.faces.new((ra[iu], ra[ni], rb[ni], rb[iu]))
            f.material_index = mat_idx
            faces.append(f)
    # Top cap
    rt = rings[-1]
    for iu in range(u_segs):
        ni = (iu + 1) % u_segs
        f = bm.faces.new((rt[iu], rt[ni], v_top))
        f.material_index = mat_idx
        faces.append(f)
    for f in faces:
        f.smooth = True
    _uv_faces(faces, uv_layer, 0.25)


def add_natural_pine_tree(bm, uv_layer, cx, cy, z0, mat_bark, mat_leaf_dark, mat_leaf_mid=None, height=7.6, lean_ang=0.0, seed=0.0):
    """Builds a sculpted sinuous Korean Red Pine (구부러진 소나무) with forked boughs and layered undulating foliage pads."""
    if mat_leaf_mid is None:
        mat_leaf_mid = mat_leaf_dark
    dx = math.cos(lean_ang) * (height * 0.16)
    dy = math.sin(lean_ang) * (height * 0.16)
    # Root flare & 3-segment sinuous trunk
    add_tapered_cylinder(bm, uv_layer, cx, cy, z0 - 0.5, z0 + 0.55, 0.44, 0.34, 0.28, 7, mat_bark)
    p0 = (cx, cy, z0 + 0.35)
    p1 = (cx + dx * 0.35, cy + dy * 0.35, z0 + height * 0.36)
    p2 = (cx + dx * 0.95 - dy * 0.22, cy + dy * 0.95 + dx * 0.22, z0 + height * 0.64)
    p3 = (cx + dx * 0.72, cy + dy * 0.72, z0 + height * 0.86)
    add_strut(bm, uv_layer, p0, p1, radius=0.25, mat_idx=mat_bark, sides=6)
    add_strut(bm, uv_layer, p1, p2, radius=0.19, mat_idx=mat_bark, sides=6)
    add_strut(bm, uv_layer, p2, p3, radius=0.13, mat_idx=mat_bark, sides=5)

    # Asymmetric side branches spreading into broad umbrella needle pads
    ba1 = lean_ang + 1.15
    ba2 = lean_ang - 1.35
    b1 = (p1[0] + math.cos(ba1) * (height * 0.26), p1[1] + math.sin(ba1) * (height * 0.26), p1[2] + height * 0.18)
    b2 = (p2[0] + math.cos(ba2) * (height * 0.22), p2[1] + math.sin(ba2) * (height * 0.22), p2[2] + height * 0.12)
    add_strut(bm, uv_layer, p1, b1, radius=0.11, mat_idx=mat_bark, sides=5)
    add_strut(bm, uv_layer, p2, b2, radius=0.09, mat_idx=mat_bark, sides=5)

    sc = height / 7.5
    clusters = [
        (b1[0], b1[1], b1[2] + 0.35 * sc, 2.0 * sc, 1.85 * sc, 0.95 * sc, mat_leaf_dark, seed + 0.4),
        (b2[0], b2[1], b2[2] + 0.35 * sc, 1.85 * sc, 1.7 * sc, 0.90 * sc, mat_leaf_mid, seed + 1.7),
        (p2[0] + 0.5 * math.cos(lean_ang), p2[1] + 0.5 * math.sin(lean_ang), p2[2] + 0.5 * sc, 2.15 * sc, 1.95 * sc, 1.0 * sc, mat_leaf_dark, seed + 2.9),
        (p3[0] - 0.35 * math.cos(lean_ang), p3[1] - 0.35 * math.sin(lean_ang), p3[2] + 0.35 * sc, 1.95 * sc, 1.85 * sc, 0.95 * sc, mat_leaf_mid, seed + 4.1),
        (p3[0], p3[1], p3[2] + 0.88 * sc, 1.45 * sc, 1.4 * sc, 0.82 * sc, mat_leaf_mid, seed + 5.3),
    ]
    for fx, fy, fz, rx, ry, rz, m_i, sd in clusters:
        _add_organic_foliage_cloud(bm, uv_layer, fx, fy, fz, rx, ry, rz, mat_idx=m_i, seed=sd)


def add_natural_zelkova_tree(bm, uv_layer, cx, cy, z0, mat_bark, mat_leaf_dark, mat_leaf_mid, mat_stone=MAT_BULGUK_GRANITE, height=13.5):
    """Builds a monumental 600-year Samsindang Sacred Zelkova tree (느티나무 당산목) with buttress trunk, wide limbs & billowy crown."""
    add_tapered_cylinder(bm, uv_layer, cx, cy, z0 - 0.6, z0 + height * 0.42, 1.15, 0.82, 0.95, 10, mat_bark)
    # Stone sacred altar ring around roots
    add_tapered_cylinder(bm, uv_layer, cx, cy, z0 - 0.3, z0 + 0.72, 4.7, 4.7, 4.6, 10, mat_stone)
    z_fork = z0 + height * 0.36
    # 5 primary gnarled limbs & 10 lush undulating leaf clusters
    for k in range(5):
        a = k * (2.0 * math.pi / 5.0) + 0.25
        bx = cx + math.cos(a) * 4.5
        by = cy + math.sin(a) * 4.5
        bz = z0 + height * (0.68 + (k % 2) * 0.08)
        add_strut(bm, uv_layer, (cx, cy, z_fork), (bx, by, bz), radius=0.38, mat_idx=mat_bark, sides=6)
        _add_organic_foliage_cloud(bm, uv_layer, bx, by, bz + 0.6, 3.6, 3.4, 2.3, mat_idx=mat_leaf_dark, seed=k * 1.4)
        _add_organic_foliage_cloud(bm, uv_layer, bx * 0.7 + cx * 0.3, by * 0.7 + cy * 0.3, bz + 2.1, 3.1, 3.0, 2.0, mat_idx=mat_leaf_mid, seed=k * 1.4 + 0.8)
    _add_organic_foliage_cloud(bm, uv_layer, cx, cy, z0 + height * 0.92, 4.8, 4.6, 2.8, mat_idx=mat_leaf_mid, seed=9.1)
