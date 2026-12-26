"""Historically grounded Japanese architectural Blender geometry & material library.

Implements authentic structural typologies backed by historical records:
  - Buddhist & Shinto irimoya-zukuri (入母屋造) curving hip-and-gable roofs + pagodas
  - Kiyomizu-dera kakezukuri (懸造り) cliffside wooden pillar & nuki tie-beam scaffolding (1633)
  - Battered ogi-no-kobai (扇の勾配) granite ishigaki stone fortresses & multi-tier tenshukaku
  - Meiji Western-Japanese eclectic masonry (Akarenga red brick, Neo-Baroque cupolas, Clock Tower)
  - Modernist Kenzo Tange piloti + parabolic arch axis (Hiroshima 1955) & 634m Skytree diagrid
"""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOLS_SEOUL = REPO_ROOT / "tools" / "seoul"
if str(TOOLS_SEOUL) not in sys.path:
    sys.path.insert(0, str(TOOLS_SEOUL))

from seoul_arch_lib import _img_to_mat, make_mat  # noqa: E402


# ---------------------------------------------------------------------------
# Procedural Historical Japanese Masonry / Timber / Tile Textures
# ---------------------------------------------------------------------------

def _kawara_tile_tex(base_rgb=(0.16, 0.18, 0.22), ridge_amp=0.05):
    w, h = 256, 256
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    wave = np.sin(x * (2.0 * math.pi / 12.0)) * ridge_amp
    lap = ((y % 16) < 2).astype(np.float32) * -0.055
    arr = np.empty((h, w, 3), dtype=np.float32)
    for c_i in range(3):
        arr[:, :, c_i] = np.clip(base_rgb[c_i] + wave + lap, 0.02, 0.96)
    return arr


def _hiwada_bark_tex():
    """Layered Japanese hinoki cypress-bark thatch (檜皮葺) used on Kiyomizu-dera Hondo."""
    w, h = 256, 256
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    grain = 0.03 * np.sin(y * 1.4 + (x // 6) * 0.9) + 0.02 * np.cos(x * 0.7)
    course = ((y % 12) == 0).astype(np.float32) * -0.05
    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :, 0] = np.clip(0.24 + grain + course, 0.05, 0.6)
    arr[:, :, 1] = np.clip(0.17 + grain * 0.7 + course, 0.04, 0.5)
    arr[:, :, 2] = np.clip(0.12 + grain * 0.5 + course, 0.03, 0.4)
    return arr


def _ishigaki_masonry_tex():
    """Cyclopean interlocking granite boulders (打込接・扇の勾配石垣) texture."""
    w, h = 256, 256
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    row_idx = y // 28
    shift = (row_idx % 2) * 20 + ((row_idx * 7) % 13)
    col_idx = (x + shift) // 42
    ry = y % 28
    rx = (x + shift) % 42
    seam = (ry <= 1) | (rx <= 1)
    stone_var = 0.065 * np.sin(row_idx * 4.7 + col_idx * 9.1) + 0.025 * np.cos(x * 0.35 + y * 0.41)
    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :, 0] = np.clip(0.49 + stone_var, 0.18, 0.78)
    arr[:, :, 1] = np.clip(0.47 + stone_var, 0.18, 0.76)
    arr[:, :, 2] = np.clip(0.44 + stone_var, 0.16, 0.72)
    arr[seam] = (0.16, 0.15, 0.14)
    return arr


def _meiji_brick_tex():
    """Flemish-bond Meiji imperial red brick (横浜/札幌赤煉瓦, 1888–1913) with pale lime mortar."""
    w, h = 256, 256
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    row_b = y // 8
    rx_b = (x + (row_b % 2) * 12) % 24
    ry_b = y % 8
    tone = 0.05 * np.sin(row_b * 5.3 + (x // 24) * 11.7)
    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :, 0] = np.clip(0.58 + tone, 0.25, 0.85)
    arr[:, :, 1] = np.clip(0.24 + tone * 0.5, 0.10, 0.50)
    arr[:, :, 2] = np.clip(0.18 + tone * 0.4, 0.08, 0.42)
    mortar = (ry_b == 0) | (rx_b == 0)
    arr[mortar] = (0.78, 0.75, 0.70)
    return arr


def _machiya_lattice_tex():
    """Kyoto wooden machiya (町家・格子戸): aged dark cedar lattice + warm shoji paper bays."""
    w, h = 256, 256
    cw, ch = 64, 128
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    rx, ry = x % cw, y % ch
    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :] = (0.28, 0.20, 0.14)  # Dark cedar framing
    shoji = (rx >= 8) & (rx < cw - 8) & (ry >= 18) & (ry < ch - 18)
    arr[shoji] = (0.86, 0.81, 0.69)
    koshi = shoji & ((rx % 8 < 2) | (ry % 16 < 2))
    arr[koshi] = (0.34, 0.23, 0.15)
    plaster = (ry >= ch - 16)
    arr[plaster] = (0.82, 0.79, 0.72)
    return arr


def _shibuya_neon_tex():
    """Bright multi-signage Tokyo street retail / LED media facade texture."""
    w, h = 256, 256
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :] = (0.14, 0.17, 0.24)
    col = x // 64
    row = y // 64
    rx, ry = x % 64, y % 64
    panel = (rx >= 4) & (rx < 60) & (ry >= 6) & (ry < 58)
    palette = [
        (0.95, 0.28, 0.42),
        (0.22, 0.82, 0.98),
        (0.98, 0.76, 0.20),
        (0.45, 0.92, 0.48),
    ]
    for ci in range(4):
        for ri in range(4):
            m = panel & (col == ci) & (row == ri)
            c = palette[(ci + ri * 2) % 4]
            arr[m] = c
            glyph = m & (ry >= 20) & (ry < 44) & ((rx % 14) >= 3) & ((rx % 14) <= 10)
            arr[glyph] = (0.97, 0.97, 0.95)
    return arr


def _make_emissive_img_mat(name, arr_rgb, metallic=0.18, roughness=0.30, em_strength=1.15):
    mat = _img_to_mat(name, arr_rgb, metallic=metallic, roughness=roughness)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = next((n for n in nt.nodes if n.type == "TEX_IMAGE"), None)
    if bsdf and tex and "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = em_strength
    return mat


def create_japan_arch_materials():
    """Build 20 semantic historical/modern Japanese materials for hero landmarks."""
    return [
        # 0: JpGranitePlinth
        make_mat("JpGranitePlinth", (0.82, 0.80, 0.76), 0.04, 0.72),
        # 1: JpIshigakiStone (castle battered granite boulders)
        _img_to_mat("JpIshigakiStone", _ishigaki_masonry_tex(), metallic=0.03, roughness=0.88),
        # 2: JpShikkuiPlaster (white shikkui fortress/temple wall)
        make_mat("JpShikkuiPlaster", (0.93, 0.91, 0.87), 0.02, 0.76),
        # 3: JpShuVermilion (cinnabar vermilion shrine/temple lacquer)
        make_mat("JpShuVermilion", (0.74, 0.14, 0.10), 0.08, 0.42),
        # 4: JpKeyakiWood (aged zelkova/hinoki structural timber)
        make_mat("JpKeyakiWood", (0.31, 0.20, 0.13), 0.02, 0.78),
        # 5: JpIbushiKawara (Japanese charcoal-silver interlocking kawara roof tiles)
        _img_to_mat("JpIbushiKawara", _kawara_tile_tex((0.18, 0.20, 0.24), 0.045), metallic=0.22, roughness=0.46),
        # 6: JpHiwadaBark (Kiyomizu-dera hinoki cypress bark roof thatch)
        _img_to_mat("JpHiwadaBark", _hiwada_bark_tex(), metallic=0.02, roughness=0.88),
        # 7: JpCopperPatina (oxidized green copper roof / dome ribs)
        make_mat("JpCopperPatina", (0.24, 0.49, 0.42), 0.48, 0.42),
        # 8: JpGoldLeaf (Toyotomi shachihoko & temple brass/gold leaf)
        make_mat("JpGoldLeaf", (0.96, 0.78, 0.24), 0.92, 0.20, (0.96, 0.76, 0.22), 0.28),
        # 9: JpMeijiRedBrick (Akarenga 1888/1911/1915 Flemish red brick masonry)
        _img_to_mat("JpMeijiRedBrick", _meiji_brick_tex(), metallic=0.02, roughness=0.82),
        # 10: JpGlassCurtain (modern Japanese observation/skyline glass curtain wall)
        make_mat("JpGlassCurtain", (0.20, 0.39, 0.56), 0.84, 0.10, (0.14, 0.48, 0.78), 0.38),
        # 11: JpSkytreeWhite (Aijiro bluish-white Skytree structural steel)
        make_mat("JpSkytreeWhite", (0.85, 0.89, 0.93), 0.48, 0.34),
        # 12: JpSkytreeIkiCyan (Skytree Iki Sumida cyan night illumination)
        make_mat("JpSkytreeIkiCyan", (0.34, 0.90, 1.00), 0.20, 0.22, (0.28, 0.88, 1.00), 1.65),
        # 13: JpSkytreeMiyabiPurple (Skytree Miyabi purple & Shibuya violet highlight)
        make_mat("JpSkytreeMiyabiPurple", (0.72, 0.38, 0.98), 0.20, 0.22, (0.68, 0.34, 0.96), 1.50),
        # 14: JpWarmAmberGlow (temple floodlight & golden beer flame)
        make_mat("JpWarmAmberGlow", (1.00, 0.80, 0.34), 0.15, 0.25, (1.00, 0.76, 0.28), 1.45),
        # 15: JpRedChochinGlow (Kaminarimon & Dotonbori/Shibuya red paper lantern)
        make_mat("JpRedChochinGlow", (0.94, 0.16, 0.12), 0.05, 0.45, (0.98, 0.18, 0.12), 1.35),
        # 16: JpDarkClapboard (Hiroshima Castle / Toyotomi Osaka top tier black shitami-ita timber)
        make_mat("JpDarkClapboard", (0.11, 0.11, 0.13), 0.08, 0.68),
        # 17: JpConcreteBrut (Kenzo Tange Hiroshima Peace Museum architectural concrete)
        make_mat("JpConcreteBrut", (0.64, 0.65, 0.63), 0.04, 0.82),
        # 18: JpWhiteClapboard (Sapporo Clock Tower white American Colonial timber)
        make_mat("JpWhiteClapboard", (0.92, 0.91, 0.87), 0.02, 0.74),
        # 19: JpShibuyaNeon (Shibuya vibrant neon billboard matrix)
        _make_emissive_img_mat("JpShibuyaNeon", _shibuya_neon_tex(), metallic=0.18, roughness=0.30, em_strength=1.15),
    ]


def pick_jp_building_mat_index(tags, levels, h, b_count, name="", city_key=""):
    """Classify OpenStreetMap Japanese urban buildings into historically appropriate facades."""
    nm = (name or "").lower()
    b_type = tags.get("building", "yes")
    historic = tags.get("historic", "")
    amenity = tags.get("amenity", "")

    if b_type in ("temple", "shrine", "pagoda") or amenity == "place_of_worship" or historic in ("temple", "shrine", "castle"):
        return 11
    if city_key == "jp_kyoto_kiyomizu":
        # Historic Higashiyama wooden machiya district on gentle scale
        if h <= 13.5 and (b_count % 5 != 0 or any(k in nm for k in ("町家", "寺", "堂", "茶", "庵", "京"))):
            return 11 if b_count % 3 != 0 else 5
        return (17, 10, 5, 3)[b_count % 4]
    if b_type in ("industrial", "warehouse", "factory", "manufacture"):
        return 18
    if h >= 48.0 or levels >= 13:
        return (9, 14, 0, 1, 8, 10)[b_count % 6]
    if b_type in ("commercial", "office", "hotel", "retail", "department_store", "train_station") or levels >= 6 or h >= 22.0:
        return (9, 3, 0, 10, 14, 15, 17, 8)[b_count % 8]
    if b_type in ("apartments", "residential") or levels >= 4:
        return (4, 17, 10, 5, 3)[b_count % 5]
    return (17, 5, 3, 10, 13, 15)[b_count % 6]


# ---------------------------------------------------------------------------
# Low-level Transform / UV Helpers on bmesh
# ---------------------------------------------------------------------------

def _xform(cx, cy, gz, yaw, lx, ly, lz):
    ca, sa = math.cos(yaw), math.sin(yaw)
    return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, gz + lz)


def _add_local_box(bm, uv, cx, cy, gz, yaw, lx, ly, lz0, sx, sy, sz, mat_idx, tile_m=8.0):
    hx, hy = sx * 0.5, sy * 0.5
    bpts = [(lx - hx, ly - hy), (lx + hx, ly - hy), (lx + hx, ly + hy), (lx - hx, ly + hy)]
    bv = [bm.verts.new(_xform(cx, cy, gz, yaw, px, py, lz0)) for px, py in bpts]
    tv = [bm.verts.new(_xform(cx, cy, gz, yaw, px, py, lz0 + sz)) for px, py in bpts]
    for fvs in (tv, list(reversed(bv))):
        f = bm.faces.new(fvs)
        f.material_index = mat_idx
        for l in f.loops:
            l[uv].uv = (0.2, 0.2)
    for k in range(4):
        nk = (k + 1) % 4
        ew = sx if k % 2 == 0 else sy
        f = bm.faces.new((bv[k], bv[nk], tv[nk], tv[k]))
        f.material_index = mat_idx
        u1, v1 = ew / tile_m, sz / tile_m
        for l, c in zip(f.loops, ((0.0, 0.0), (u1, 0.0), (u1, v1), (0.0, v1))):
            l[uv].uv = c


def _add_local_frustum(bm, uv, cx, cy, gz, yaw, lx, ly, lz0, bw, bd, tw, td, h, mat_idx, tile_m=8.0):
    bp = [(-bw * 0.5, -bd * 0.5), (bw * 0.5, -bd * 0.5), (bw * 0.5, bd * 0.5), (-bw * 0.5, bd * 0.5)]
    tp = [(-tw * 0.5, -td * 0.5), (tw * 0.5, -td * 0.5), (tw * 0.5, td * 0.5), (-tw * 0.5, td * 0.5)]
    bv = [bm.verts.new(_xform(cx, cy, gz, yaw, lx + px, ly + py, lz0)) for px, py in bp]
    tv = [bm.verts.new(_xform(cx, cy, gz, yaw, lx + px, ly + py, lz0 + h)) for px, py in tp]
    for fvs in (tv, list(reversed(bv))):
        f = bm.faces.new(fvs)
        f.material_index = mat_idx
        for l in f.loops:
            l[uv].uv = (0.2, 0.2)
    for k in range(4):
        nk = (k + 1) % 4
        f = bm.faces.new((bv[k], bv[nk], tv[nk], tv[k]))
        f.material_index = mat_idx
        ew = bw if k % 2 == 0 else bd
        for l, c in zip(f.loops, ((0.0, 0.0), (ew / tile_m, 0.0), (tw / tile_m, h / tile_m), (0.0, h / tile_m))):
            l[uv].uv = c


def _add_local_cyl(bm, uv, cx, cy, gz, yaw, lx, ly, lz0, r1, r2, h, segs, mat_idx):
    bv, tv = [], []
    for k in range(segs):
        a = 2.0 * math.pi * k / segs
        ca, sa = math.cos(a), math.sin(a)
        bv.append(bm.verts.new(_xform(cx, cy, gz, yaw, lx + r1 * ca, ly + r1 * sa, lz0)))
        tv.append(bm.verts.new(_xform(cx, cy, gz, yaw, lx + r2 * ca, ly + r2 * sa, lz0 + h)))
    for fvs in (tv, list(reversed(bv))):
        f = bm.faces.new(fvs)
        f.material_index = mat_idx
        for l in f.loops:
            l[uv].uv = (0.5, 0.5)
    for k in range(segs):
        nk = (k + 1) % segs
        f = bm.faces.new((bv[k], bv[nk], tv[nk], tv[k]))
        f.material_index = mat_idx
        f.smooth = True
        for l in f.loops:
            l[uv].uv = (k / segs, 0.5)


def _add_local_strut(bm, uv, cx, cy, gz, yaw, p0, p1, radius, mat_idx, segs=6):
    v0 = Vector(_xform(cx, cy, gz, yaw, *p0))
    v1 = Vector(_xform(cx, cy, gz, yaw, *p1))
    dv = v1 - v0
    if dv.length < 1e-4:
        return
    z_ax = dv.normalized()
    up = Vector((0, 0, 1)) if abs(z_ax.z) < 0.92 else Vector((1, 0, 0))
    u_ax = z_ax.cross(up).normalized()
    w_ax = z_ax.cross(u_ax).normalized()
    bv, tv = [], []
    for k in range(segs):
        a = 2.0 * math.pi * k / segs
        off = u_ax * (radius * math.cos(a)) + w_ax * (radius * math.sin(a))
        bv.append(bm.verts.new(v0 + off))
        tv.append(bm.verts.new(v1 + off))
    for fvs in (tv, list(reversed(bv))):
        try:
            f = bm.faces.new(fvs)
            f.material_index = mat_idx
            for l in f.loops:
                l[uv].uv = (0.5, 0.5)
        except ValueError:
            pass
    for k in range(segs):
        nk = (k + 1) % segs
        try:
            f = bm.faces.new((bv[k], bv[nk], tv[nk], tv[k]))
            f.material_index = mat_idx
            for l in f.loops:
                l[uv].uv = (0.5, 0.5)
        except ValueError:
            pass


# ---------------------------------------------------------------------------
# Curving Japanese Irimoya-Zukuri Roofs & Architectural Modules
# ---------------------------------------------------------------------------

def add_japanese_irimoya_roof(
    bm, uv, cx, cy, gz, yaw, lx, ly, z_eave, w, d, roof_h, mat_roof, mat_trim=4, mat_gold=8, corner_curl=0.85, overhang=2.2
):
    """Curved sweeping Japanese irimoya-zukuri hip-and-gable roof with upturned sori corners and gable pediments."""
    hw = w * 0.5 + overhang
    hd = d * 0.5 + overhang
    ridge_hw = max(1.2, hw - hd * 0.62)
    mid_hw = hw * 0.72
    mid_hd = hd * 0.62

    # 3-ring stepped curve from outer flared eave corners -> curved mid skirt -> upper ridge!
    r0 = [
        (-hw, -hd, z_eave + corner_curl), (0.0, -hd, z_eave), (hw, -hd, z_eave + corner_curl),
        (hw, 0.0, z_eave), (hw, hd, z_eave + corner_curl), (0.0, hd, z_eave),
        (-hw, hd, z_eave + corner_curl), (-hw, 0.0, z_eave),
    ]
    z_mid = z_eave + roof_h * 0.42
    r1 = [
        (-mid_hw, -mid_hd, z_mid), (0.0, -mid_hd, z_mid), (mid_hw, -mid_hd, z_mid),
        (mid_hw, 0.0, z_mid), (mid_hw, mid_hd, z_mid), (0.0, mid_hd, z_mid),
        (-mid_hw, mid_hd, z_mid), (-mid_hw, 0.0, z_mid),
    ]
    v0 = [bm.verts.new(_xform(cx, cy, gz, yaw, lx + px, ly + py, pz)) for px, py, pz in r0]
    v1 = [bm.verts.new(_xform(cx, cy, gz, yaw, lx + px, ly + py, pz)) for px, py, pz in r1]

    for k in range(8):
        nk = (k + 1) % 8
        try:
            f = bm.faces.new((v0[k], v0[nk], v1[nk], v1[k]))
            f.material_index = mat_roof
            for l, c in zip(f.loops, ((0.0, 0.0), (1.2, 0.0), (1.2, 1.0), (0.0, 1.0))):
                l[uv].uv = c
        except ValueError:
            pass

    # Underside eave soffit (timber dark ceiling beneath deep Japanese overhang)
    v_in = [bm.verts.new(_xform(cx, cy, gz, yaw, lx + px * 0.65, ly + py * 0.65, z_eave - 0.1)) for px, py, _ in r0]
    for k in range(8):
        nk = (k + 1) % 8
        try:
            f = bm.faces.new((v_in[k], v_in[nk], v0[nk], v0[k]))
            f.material_index = mat_trim
            for l in f.loops:
                l[uv].uv = (0.2, 0.2)
        except ValueError:
            pass

    # Upper pitched gable cap converging onto ridge line (-ridge_hw..+ridge_hw, 0, z_eave + roof_h)
    z_top = z_eave + roof_h
    vr_l = bm.verts.new(_xform(cx, cy, gz, yaw, lx - ridge_hw, ly, z_top))
    vr_r = bm.verts.new(_xform(cx, cy, gz, yaw, lx + ridge_hw, ly, z_top))

    # Front/back main trapezoidal slopes & left/right irimoya triangular gable faces
    slopes = [
        (v1[0], v1[1], vr_l), (v1[1], v1[2], vr_r, vr_l),
        (v1[4], v1[5], vr_r), (v1[5], v1[6], vr_l, vr_r),
        (v1[2], v1[3], v1[4], vr_r),
        (v1[6], v1[7], v1[0], vr_l),
    ]
    for poly in slopes:
        try:
            f = bm.faces.new(poly)
            f.material_index = mat_roof
            for i, l in enumerate(f.loops):
                l[uv].uv = ((i % 2) * 1.4, (i // 2) * 1.2)
        except ValueError:
            pass

    # Horizontal Munagi ridgepole + flanking golden Shibi / End caps
    _add_local_box(bm, uv, cx, cy, gz, yaw, lx, ly, z_top - 0.1, ridge_hw * 2.15, 0.85, 0.85, mat_roof)
    if mat_gold is not None:
        for sx in (-1.0, 1.0):
            _add_local_box(bm, uv, cx, cy, gz, yaw, lx + sx * (ridge_hw * 1.05), ly, z_top + 0.3, 0.9, 1.05, 1.35, mat_gold)


def add_japanese_temple_hall(
    bm, uv, cx, cy, gz, yaw=0.0, w=32.0, d=24.0, wall_h=8.5, roof_h=9.5,
    mat_stone=0, mat_wall=2, mat_col=3, mat_roof=5, mat_trim=4, mat_gold=8, podium_h=1.8, chidori_gable=True
):
    """Authentic Japanese temple hall / palace gatehouse (Zojo-ji, Senso-ji Hondo, Niomon)."""
    # Granite podium + stepped front staircase
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, -1.5, w + 4.5, d + 4.5, podium_h + 1.5, mat_stone)
    for st in range(3):
        _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, -d * 0.5 - 2.6 - st * 0.7, -0.5, w * 0.42, 0.8, podium_h * (1.0 - st * 0.28) + 0.5, mat_stone)

    # Core plaster + timber colonnade bays
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, podium_h, w * 0.84, d * 0.76, wall_h, mat_wall)
    cols_x = max(4, int(round(w / 5.2)))
    cols_y = max(3, int(round(d / 5.2)))
    for i in range(cols_x):
        px = -w * 0.44 + (w * 0.88) * (i / max(1, cols_x - 1))
        for sy_s in (-1.0, 1.0):
            _add_local_cyl(bm, uv, cx, cy, gz, yaw, px, sy_s * d * 0.42, podium_h, 0.42, 0.36, wall_h, 8, mat_col)
    for j in range(1, cols_y - 1):
        py = -d * 0.38 + (d * 0.76) * (j / max(1, cols_y - 1))
        for sx_s in (-1.0, 1.0):
            _add_local_cyl(bm, uv, cx, cy, gz, yaw, sx_s * w * 0.44, py, podium_h, 0.42, 0.36, wall_h, 8, mat_col)

    # Dark timber beam frieze & kouran perimeter railing
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, podium_h + wall_h - 0.8, w * 0.92, d * 0.88, 0.9, mat_trim)
    add_japanese_irimoya_roof(
        bm, uv, cx, cy, gz, yaw, 0.0, 0.0, podium_h + wall_h, w, d, roof_h, mat_roof, mat_trim=mat_trim, mat_gold=mat_gold
    )

    if chidori_gable:
        # Front overhanging Ko-hai ceremonial entrance porch + curved gable dormer
        _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, -d * 0.50, podium_h + wall_h * 0.62, w * 0.38, 3.6, 0.8, mat_trim)
        add_japanese_irimoya_roof(
            bm, uv, cx, cy, gz, yaw, 0.0, -d * 0.48, podium_h + wall_h * 0.72, w * 0.38, 5.2, roof_h * 0.42, mat_roof, mat_trim=mat_trim, mat_gold=mat_gold, overhang=1.0, corner_curl=0.4
        )


def add_japanese_gate(
    bm, uv, cx, cy, gz, yaw=0.0, w=21.0, d=8.0, total_h=22.7,
    mat_stone=0, mat_wall=2, mat_col=3, mat_roof=5, mat_trim=4, mat_gold=8, mat_chochin=None, chochin_r=1.65, tiers=2
):
    """Vermilion multi-bay Buddhist gate (Kaminarimon 11.7m, Hozomon 22.7m, Zojo-ji Sangedatsumon 21m)."""
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, -1.2, w + 3.0, d + 3.0, 2.0, mat_stone)
    z0 = 0.8
    h_body = total_h * (0.48 if tiers == 2 else 0.56)
    bay_n = 5 if w >= 20.0 else 3
    for i in range(bay_n + 1):
        px = -w * 0.46 + (w * 0.92) * (i / bay_n)
        for py in (-d * 0.38, d * 0.38):
            _add_local_cyl(bm, uv, cx, cy, gz, yaw, px, py, z0, 0.48, 0.42, h_body, 8, mat_col)
    # Flanking alcove rooms left/right leaving open central passageway
    wing_w = w * 0.27
    for sx in (-1.0, 1.0):
        _add_local_box(bm, uv, cx, cy, gz, yaw, sx * (w * 0.35), 0.0, z0, wing_w, d * 0.72, h_body * 0.92, mat_wall)
    # Lower eave skirt when 2-story gate (Sangedatsumon / Hozomon)
    if tiers == 2:
        add_japanese_irimoya_roof(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, z0 + h_body * 0.52, w * 0.96, d * 0.96, h_body * 0.30, mat_roof, mat_trim=mat_trim, mat_gold=None, overhang=1.8, corner_curl=0.65)
        upper_z = z0 + h_body * 0.72
        upper_h = h_body * 0.46
        _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, upper_z, w * 0.82, d * 0.70, upper_h, mat_col)
        add_japanese_irimoya_roof(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, upper_z + upper_h, w * 0.92, d * 0.92, total_h - (upper_z + upper_h), mat_roof, mat_trim=mat_trim, mat_gold=mat_gold, overhang=2.2, corner_curl=0.85)
    else:
        add_japanese_irimoya_roof(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, z0 + h_body, w, d, total_h - (z0 + h_body), mat_roof, mat_trim=mat_trim, mat_gold=mat_gold, overhang=2.1, corner_curl=0.8)

    # Central glowing red paper chochin lantern (Kaminarimon 3.9m x 3.3m / Hozomon)
    if mat_chochin is not None:
        cz_l = z0 + h_body * (0.48 if tiers == 1 else 0.32)
        _add_local_cyl(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cz_l - chochin_r * 1.15, chochin_r * 0.82, chochin_r, chochin_r * 0.9, 12, mat_chochin)
        _add_local_cyl(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cz_l - chochin_r * 0.25, chochin_r, chochin_r * 0.82, chochin_r * 0.9, 12, mat_chochin)
        _add_local_cyl(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cz_l + chochin_r * 0.65, chochin_r * 0.85, chochin_r * 0.85, 0.35, 12, mat_trim)
        _add_local_cyl(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cz_l - chochin_r * 1.35, chochin_r * 0.72, chochin_r * 0.72, 0.30, 12, mat_gold)


def add_japanese_pagoda(
    bm, uv, cx, cy, gz, yaw=0.0, floors=5, base_w=10.2, total_h=53.32,
    mat_stone=0, mat_wall=2, mat_col=3, mat_roof=5, mat_trim=4, mat_gold=8
):
    """Historic Japanese multi-tier pagoda (Gojunoto 46m–53.32m / Sanjunoto 31m) with gold Sorin finial."""
    podium_h = 2.4
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, -1.8, base_w + 5.0, base_w + 5.0, podium_h + 1.8, mat_stone)
    body_h = (total_h - podium_h) * 0.76
    sorin_h = (total_h - podium_h) * 0.24
    tier_h = body_h / floors
    cur_z = podium_h
    for t in range(floors):
        scale = 1.0 - t * 0.068
        w = base_w * scale
        _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cur_z, w * 0.74, w * 0.74, tier_h * 0.68, mat_wall)
        # Corner & bay vermilion columns + kouran gallery trim
        for sx in (-1.0, 0.0, 1.0):
            for sy in (-1.0, 0.0, 1.0):
                if sx == 0.0 and sy == 0.0:
                    continue
                _add_local_cyl(bm, uv, cx, cy, gz, yaw, sx * w * 0.39, sy * w * 0.39, cur_z, 0.28, 0.25, tier_h * 0.68, 6, mat_col)
        _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cur_z + tier_h * 0.64, w * 0.92, w * 0.92, 0.38, mat_trim)
        # Broad upturned square roof eaves around each tier
        _add_local_frustum(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cur_z + tier_h * 0.68, w * 1.44, w * 1.44, w * 0.72, w * 0.72, tier_h * 0.44, mat_roof)
        cur_z += tier_h

    # Central bronze/gold Sorin pinnacle (相輪) with nine sacred rings + flaming jewel (宝珠)
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cur_z - 0.1, base_w * 0.36, base_w * 0.36, 0.9, mat_gold)
    _add_local_cyl(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, cur_z + 0.7, 0.42, 0.14, sorin_h, 10, mat_gold)
    for k in range(5):
        rz = cur_z + sorin_h * (0.28 + 0.10 * k)
        _add_local_cyl(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, rz, 0.65 - k * 0.05, 0.65 - k * 0.05, 0.24, 10, mat_gold)


# ---------------------------------------------------------------------------
# Hero Monument Typologies Across Japan's Major Cities
# ---------------------------------------------------------------------------

def add_kiyomizu_kakezukuri(bm, uv, cx, cy, z_cliff_top, z_cliff_bot, yaw=0.0):
    """1633 Kiyomizu-dera Hondo (33.5m x 32.2m) cantilevered onto Mt. Otowa on nail-less keyaki scaffolding."""
    # Rear stone foundation gripping high slope + forward 13m kakezukuri wooden cliffside piers
    drop = max(12.5, z_cliff_top - z_cliff_bot)
    w, d = 33.5, 32.2
    gz = z_cliff_top
    # Back stone retaining plinth where hall meets Mt. Otowa slope
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 6.5, -6.0, w + 3.0, 17.0, 6.2, 0)

    # Full 6 x 5 matrix of keyaki zelkova piers supporting overhanging veranda (towards -y canyon overlooking Kyoto!)
    nx, ny = 6, 5
    xs = [-w * 0.46 + (w * 0.92) * (i / (nx - 1)) for i in range(nx)]
    ys = [-d * 0.50 + (d * 0.56) * (j / (ny - 1)) for j in range(ny)]  # Front stage overhangs toward -y!
    pier_bot_z = -drop - 3.5
    for lx in xs:
        for ly in ys:
            _add_local_cyl(bm, uv, cx, cy, gz, yaw, lx, ly, pier_bot_z, 0.44, 0.38, -pier_bot_z + 0.3, 8, 4)
    # 3 tiers of interlocking horizontal nuki crossbeams binding all keyaki columns without nails
    for frac in (0.28, 0.58, 0.85):
        nz = -drop * frac
        for lx in xs:
            _add_local_box(bm, uv, cx, cy, gz, yaw, lx, ys[2], nz, 0.36, d * 0.56, 0.38, 4)
        for ly in ys:
            _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, ly, nz, w * 0.92, 0.36, 0.38, 4)

    # Famous hinoki wood planking stage ("清水の舞台") + perimeter timber balustrade (kouran)
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, -2.5, 0.0, w + 1.2, d + 2.0, 0.75, 4)
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, -d * 0.50 - 2.6, 0.75, w + 1.2, 0.45, 1.1, 4)
    for sx in (-1.0, 1.0):
        _add_local_box(bm, uv, cx, cy, gz, yaw, sx * (w * 0.5 + 0.4), -2.5, 0.75, 0.45, d + 1.6, 1.1, 4)

    # Sanctuary chamber behind front stage + Hinoki-bark Hiwada curving hip-and-gable roof (17.7m total height!)
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 3.8, 0.75, w * 0.84, 18.5, 6.2, 3)
    _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 3.8, 6.2, w * 0.86, 19.2, 0.85, 4)
    add_japanese_irimoya_roof(
        bm, uv, cx, cy, gz, yaw, 0.0, 0.2, 6.95, w + 2.5, d + 2.0, 10.75, mat_roof=6, mat_trim=4, mat_gold=8, corner_curl=0.95, overhang=2.8
    )


def add_japanese_castle_keep(bm, uv, cx, cy, moat_z, ishi_top_z, total_above_ishi=40.3, footprint=27.0, style="osaka", yaw=0.0):
    """Battered ogi-no-kobai stone ishigaki fortress + 5-tier Tenshukaku with hafu gables & gold shachihoko."""
    # Concave trapezoidal stone rampart rising cleanly from moat bottom
    ishi_h = max(6.0, ishi_top_z - (moat_z - 3.0))
    _add_local_frustum(bm, uv, cx, cy, moat_z - 3.0, yaw, 0.0, 0.0, 0.0, footprint * 1.48, footprint * 1.48, footprint * 1.12, footprint * 1.12, ishi_h * 0.55, 1, tile_m=10.0)
    _add_local_frustum(bm, uv, cx, cy, moat_z - 3.0, yaw, 0.0, 0.0, ishi_h * 0.55, footprint * 1.12, footprint * 1.12, footprint * 0.94, footprint * 0.94, ishi_h * 0.45, 1, tile_m=10.0)
    _add_local_box(bm, uv, cx, cy, moat_z - 3.0, yaw, 0.0, 0.0, ishi_h - 0.5, footprint * 0.96, footprint * 0.96, 0.6, 0)

    is_osaka = style == "osaka"
    is_himeji = style == "himeji"
    mat_wall_low = 2 if (is_osaka or is_himeji) else 16  # Himeji & Osaka crisp white shikkui; Hiroshima dark clapboard!
    mat_roof = 7 if is_osaka else 5      # Osaka weathered green copper tiles; Himeji & Hiroshima dark kawara!
    mat_top_wall = 2 if is_himeji else 16  # Himeji stays luminous white plaster all the way to the top watchtower!
    gz = ishi_top_z
    # 5 exterior receding castle tiers (8 interior floors)
    tier_defs = [
        (0.00, 0.25, 0.90, mat_wall_low),
        (0.24, 0.45, 0.74, mat_wall_low),
        (0.44, 0.62, 0.60, mat_wall_low),
        (0.61, 0.77, 0.47, mat_wall_low),
        (0.76, 1.00, 0.35, mat_top_wall),
    ]
    for f0, f1, wf, wmat in tier_defs:
        z0 = f0 * total_above_ishi * 0.84
        z1 = f1 * total_above_ishi * 0.84
        th = z1 - z0
        tw = footprint * wf
        _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, z0, tw, tw, th * 0.76, wmat)
        if is_osaka and wf < 0.40:
            # Toyotomi golden belt balustrade & crane/tiger gold leaf trim around top lookout!
            _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, z0 + th * 0.10, tw * 1.16, tw * 1.16, 0.85, 8)
            _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, z0 + th * 0.56, tw * 1.04, tw * 1.04, 1.05, 8)
        elif is_himeji and wf < 0.40:
            # Himeji dark lacquered timber veranda & lattice window balustrade around top floor
            _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, z0 + th * 0.08, tw * 1.12, tw * 1.12, 0.75, 4)
        is_top = wf < 0.40
        eave_w = tw * 1.44
        rh = th * (0.95 if is_top else 0.52)
        if is_top:
            ridge_trim = 11 if is_himeji else (8 if is_osaka else 4)
            add_japanese_irimoya_roof(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, z0 + th * 0.72, tw * 1.24, tw * 1.12, rh, mat_roof, mat_trim=4, mat_gold=ridge_trim, corner_curl=0.85, overhang=1.8)
            # Twin rooftop Shachihoko (grey ceramic dolphins on Himeji; gold leaf on Osaka/Hiroshima)
            r_top = z0 + th * 0.72 + rh
            shachi_mat = 5 if is_himeji else 8
            for sx in (-1.0, 1.0):
                _add_local_box(bm, uv, cx, cy, gz, yaw, sx * (tw * 0.46), 0.0, r_top + 0.6, 0.75, 0.75, 2.2, shachi_mat)
                _add_local_box(bm, uv, cx, cy, gz, yaw, sx * (tw * 0.52), 0.0, r_top + 2.2, 1.1, 0.65, 0.9, shachi_mat)
        else:
            _add_local_frustum(bm, uv, cx, cy, gz, yaw, 0.0, 0.0, z0 + th * 0.68, eave_w, eave_w, tw * 0.76, tw * 0.76, th * 0.36, mat_roof)
            # Decorative gold roof chidori-hafu gables on front/back faces of tiers 2 & 3
            if 0.42 <= wf <= 0.78:
                _add_local_frustum(bm, uv, cx, cy, gz, yaw, 0.0, -tw * 0.58, z0 + th * 0.55, tw * 0.36, 1.6, 0.6, 1.2, th * 0.48, mat_roof)
                _add_local_box(bm, uv, cx, cy, gz, yaw, 0.0, -tw * 0.62, z0 + th * 0.55, tw * 0.30, 0.4, th * 0.32, 2)


def add_tokyo_skytree_tower(bm, uv, cx, cy, gz, total_h=634.0):
    """Exact 634m Tokyo Skytree morphing triangular tripod base -> 600m circular white lattice + Tembo Deck/Galleria."""
    # Sample structural levels tapering cleanly with subtle sori curve
    levels = [
        (0.0, 39.0, 0.0),
        (55.0, 31.0, 0.15),
        (115.0, 24.5, 0.35),
        (175.0, 20.0, 0.58),
        (240.0, 16.5, 0.80),
        (305.0, 14.0, 0.96),
        (350.0, 13.0, 1.00),
        (415.0, 11.2, 1.00),
        (451.0, 10.2, 1.00),
        (495.0, 8.2, 1.00),
    ]
    n_pts = 12
    ring_pts = []
    for z_l, rad, circ_t in levels:
        pts_lvl = []
        for k in range(n_pts):
            a = 2.0 * math.pi * k / n_pts + math.radians(-90)
            # Triangle modulation with 3 corner lobes at harmonic cos(3*theta)
            r_tri = rad * (1.0 + 0.32 * math.cos(3.0 * (a + math.radians(90))))
            r = r_tri * (1.0 - circ_t) + rad * circ_t
            pts_lvl.append((r * math.cos(a), r * math.sin(a), z_l))
        ring_pts.append(pts_lvl)

    # Exterior structural diagrid steel truss legs & horizontal collar rings + translucent inner core!
    for li in range(len(ring_pts) - 1):
        ra = ring_pts[li]
        rb = ring_pts[li + 1]
        z_a = levels[li][0]
        pipe_r = 1.15 if z_a < 180.0 else (0.85 if z_a < 340.0 else 0.62)
        for k in range(n_pts):
            kn = (k + 1) % n_pts
            _add_local_strut(bm, uv, cx, cy, gz, 0.0, ra[k], rb[k], pipe_r, 11, segs=6)
            _add_local_strut(bm, uv, cx, cy, gz, 0.0, ra[k], ra[kn], pipe_r * 0.72, 11, segs=5)
            # Cross X-brace lattice along main triangular piers
            if k % 2 == 0:
                _add_local_strut(bm, uv, cx, cy, gz, 0.0, ra[k], rb[kn], pipe_r * 0.55, 11, segs=5)

    # Central Shinbashira seismic-damping core shaft (emissive Iki cyan + Miyabi violet night glow bands!)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 0.0, 6.2, 4.6, 345.0, 12, 10)
    for glow_z, gmat in ((85.0, 12), (210.0, 13), (385.0, 12)):
        _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, glow_z, 6.8, 6.8, 9.0, 12, gmat)

    # Tembo Deck (340–362m: 3-tier glazed panoramic platform)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 338.0, 14.5, 22.0, 5.5, 24, 11)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 343.5, 22.2, 23.0, 12.0, 24, 10)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 355.5, 23.0, 16.0, 6.0, 24, 12)

    # Tembo Galleria (442–455m sloped spiral skywalk corridor drum)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 442.0, 13.5, 15.2, 3.0, 20, 13)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 445.0, 15.4, 15.4, 7.5, 20, 10)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 452.5, 15.2, 11.5, 3.5, 20, 11)

    # Gain broadcast digital mast rising smoothly 495m -> exact 634m!
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 495.0, 5.2, 2.8, 70.0, 10, 11)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 565.0, 2.8, 0.9, 69.0, 8, 12)
    _add_local_cyl(bm, uv, cx, cy, gz, 0.0, 0.0, 0.0, 631.0, 1.2, 1.2, 4.0, 8, 15)


def add_yokohama_landmarks(bm_hero, bm_wheel, uv_hero, uv_wheel, safe_z_fn, water_z):
    """Yokohama Minato Mirai 21: 296.3m Landmark Tower, 1911 Red Brick Warehouses, InterContinental Sail, rotating Cosmo Clock."""
def add_yokohama_landmarks(bm_hero, bm_wheel, uv_hero, uv_wheel, safe_z_fn, water_z, shared_mats=None):
    """Yokohama Minato Mirai 21: 296.3m Landmark Tower, 1911 Red Brick Warehouses, InterContinental Sail, rotating Cosmo Clock."""
    # 1. Yokohama Landmark Tower (1993, 296.3m) at (-551.2, +8.6)
    lx, ly = -551.2, 8.6
    lz = safe_z_fn(lx, ly)
    yaw_lt = math.radians(32.0)
    # Podium plaza & 3 stepped castle-inspired setbacks
    _add_local_box(bm_hero, uv_hero, lx, ly, lz - 2.0, yaw_lt, 0.0, 0.0, 0.0, 68.0, 68.0, 26.0, 0)
    _add_local_frustum(bm_hero, uv_hero, lx, ly, lz, yaw_lt, 0.0, 0.0, 24.0, 54.0, 54.0, 46.0, 46.0, 88.0, 10, tile_m=14.0)
    _add_local_frustum(bm_hero, uv_hero, lx, ly, lz, yaw_lt, 0.0, 0.0, 112.0, 43.0, 43.0, 36.0, 36.0, 92.0, 10, tile_m=14.0)
    _add_local_frustum(bm_hero, uv_hero, lx, ly, lz, yaw_lt, 0.0, 0.0, 204.0, 33.5, 33.5, 29.0, 29.0, 74.0, 10, tile_m=14.0)
    # Corner concrete pylon fins + stepped observation crown + heliport parapet up to 296.3m
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            _add_local_frustum(bm_hero, uv_hero, lx, ly, lz, yaw_lt, sx * 19.5, sy * 19.5, 24.0, 7.5, 7.5, 4.2, 4.2, 256.0, 0)
    _add_local_box(bm_hero, uv_hero, lx, ly, lz, yaw_lt, 0.0, 0.0, 278.0, 27.0, 27.0, 14.0, 12)
    _add_local_box(bm_hero, uv_hero, lx, ly, lz, yaw_lt, 0.0, 0.0, 292.0, 18.0, 18.0, 4.3, 0)

    # 2. InterContinental Yokohama Grand Hotel (1991, 140m curved white yacht sail) at (-6.6, +346.3)
    ix, iy = -6.6, 346.3
    iz = safe_z_fn(ix, iy)
    yaw_ic = math.radians(-22.0)
    slices = 12
    for s in range(slices):
        u0 = s / slices
        u1 = (s + 1) / slices
        z0, z1 = u0 * 136.0, u1 * 136.0
        chord0 = 84.0 * math.sin(math.pi * (0.14 + 0.72 * u0)) + 10.0 * (1.0 - u0)
        chord1 = 84.0 * math.sin(math.pi * (0.14 + 0.72 * u1)) + 10.0 * (1.0 - u1)
        thick0 = 26.0 * (1.0 - 0.58 * u0)
        _add_local_frustum(bm_hero, uv_hero, ix, iy, iz - 1.5, yaw_ic, 0.0, 0.0, z0, thick0, chord0, thick0 * 0.94, chord1, z1 - z0 + 0.3, 2 if s < 11 else 12)

    # 3. Yokohama Akarenga Red Brick Warehouses #1 & #2 (1911–1913 by Tsumaki Yorinaka)
    yaw_ak = math.radians(-38.0)
    for wx, wy, len_w in ((465.9, -213.8, 76.0), (528.0, -262.3, 62.0)):
        wz = safe_z_fn(wx, wy)
        _add_local_box(bm_hero, uv_hero, wx, wy, wz - 1.5, yaw_ak, 0.0, 0.0, 0.0, 22.0, len_w, 13.5, 9, tile_m=12.0)
        # White granite foundation belt & Meiji corner pilasters + pitched slate roof
        _add_local_box(bm_hero, uv_hero, wx, wy, wz - 1.5, yaw_ak, 0.0, 0.0, 0.0, 22.8, len_w + 0.8, 2.2, 0)
        _add_local_frustum(bm_hero, uv_hero, wx, wy, wz, yaw_ak, 0.0, 0.0, 12.0, 23.4, len_w + 1.2, 3.0, len_w - 6.0, 5.5, 5)
        _add_local_box(bm_hero, uv_hero, wx, wy, wz, yaw_ak, 0.0, 0.0, 4.0, 22.3, len_w * 0.86, 0.4, 14)

    # 4. Cosmo Clock 21 Ferris Wheel (112.5m tall, 100m diameter) at (-67.2, +70.1)
    cx_w, cy_w = -67.2, 70.1
    cz_w = max(safe_z_fn(cx_w, cy_w), water_z + 1.0)
    hub_z = cz_w + 62.5
    yaw_cw = math.radians(48.0)
    _add_local_box(bm_hero, uv_hero, cx_w, cy_w, water_z - 2.0, yaw_cw, 0.0, 0.0, 0.0, 18.0, 26.0, (cz_w - water_z) + 4.5, 0)
    # Twin leaning A-frame white legs
    for side in (-7.5, 7.5):
        _add_local_strut(bm_hero, uv_hero, cx_w, cy_w, cz_w, yaw_cw, (side, -22.0, 1.5), (side, 0.0, 62.5), 1.45, 11)
        _add_local_strut(bm_hero, uv_hero, cx_w, cy_w, cz_w, yaw_cw, (side, 22.0, 1.5), (side, 0.0, 62.5), 1.45, 11)
    # Export rotating rim + illuminated spokes in separate object 'CosmoClockWheel' centered cleanly at (0,0,0) local
    w_obj = bpy.data.objects.new("CosmoClockWheel", bpy.data.meshes.new("CosmoClockWheelMesh"))
    bpy.context.collection.objects.link(w_obj)
    for mat_w in (shared_mats if shared_mats is not None else create_japan_arch_materials()):
        w_obj.data.materials.append(mat_w)
    # Place wheel object directly at world hub center so rotation around local axis spins cleanly!
    w_obj.location = (cx_w, cy_w, hub_z)
    w_obj.rotation_euler = (0.0, 0.0, yaw_cw)
    R_wheel = 50.0
    n_sp = 24
    for k in range(n_sp):
        a0 = 2.0 * math.pi * k / n_sp
        a1 = 2.0 * math.pi * (k + 1) / n_sp
        p0 = (0.0, R_wheel * math.cos(a0), R_wheel * math.sin(a0))
        p1 = (0.0, R_wheel * math.cos(a1), R_wheel * math.sin(a1))
        for dx_rim in (-2.6, 2.6):
            _add_local_strut(bm_wheel, uv_wheel, 0.0, 0.0, 0.0, 0.0, (dx_rim, p0[1], p0[2]), (dx_rim, p1[1], p1[2]), 0.75, 12 if k % 2 == 0 else 13)
        _add_local_strut(bm_wheel, uv_wheel, 0.0, 0.0, 0.0, 0.0, (-2.6, p0[1], p0[2]), (2.6, p0[1], p0[2]), 0.55, 11)
        _add_local_strut(bm_wheel, uv_wheel, 0.0, 0.0, 0.0, 0.0, (0.0, 0.0, 0.0), (0.0, p0[1], p0[2]), 0.30, 12 if k % 3 == 0 else 11)
        # Gondola cabin capsule at rim vertex
        _add_local_box(bm_wheel, uv_wheel, 0.0, 0.0, 0.0, 0.0, 0.0, p0[1], p0[2] - 2.2, 2.2, 2.4, 2.8, 10)
    # Central digital clock ring hub
    _add_local_box(bm_wheel, uv_wheel, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -7.5, 6.2, 15.0, 15.0, 14)


def add_hiroshima_memorial_complex(bm, uv, safe_z_fn, moat_z):
    """Hiroshima Peace Axis: 1915 Jan Letzel Genbaku Dome -> Kenzo Tange Cenotaph/Museum (1955) -> Castle."""
    # 1. Atomic Bomb Dome / Genbaku Dome (1915 Neo-Baroque ruin) at (-11.4, +115.2)
    dx, dy = -11.4, 115.2
    dz = safe_z_fn(dx, dy)
    _add_local_box(bm, uv, dx, dy, dz - 1.5, 0.0, 0.0, 0.0, 0.0, 42.0, 26.0, 1.5, 0)
    # Ruins 3-story brick main walls (open jagged upper profile + surviving window bays)
    for sx in (-1.0, 1.0):
        _add_local_box(bm, uv, dx, dy, dz, 0.0, sx * 13.5, 0.0, 0.0, 11.0, 18.0, 13.2, 9, tile_m=8.0)
        _add_local_box(bm, uv, dx, dy, dz, 0.0, sx * 6.5, -7.2, 0.0, 5.5, 3.2, 14.2, 9, tile_m=8.0)
    # Central cylindrical tower masonry drum + iconic skeletal oxidized-copper elliptical dome ribs (to +25.2m)!
    _add_local_cyl(bm, uv, dx, dy, dz, 0.0, 0.0, 0.0, 0.0, 7.6, 7.4, 15.8, 12, 9)
    _add_local_cyl(bm, uv, dx, dy, dz, 0.0, 0.0, 0.0, 15.8, 7.8, 7.8, 0.8, 12, 0)
    # 5 exposed meridian iron arch ribs forming famous elliptical dome skeleton
    n_ribs = 10
    for rk in range(n_ribs):
        ang = 2.0 * math.pi * rk / n_ribs
        ca_r, sa_r = math.cos(ang), math.sin(ang)
        prev = None
        for sk in range(7):
            phi = (math.pi * 0.5) * (sk / 6.0)
            rr = 7.1 * math.cos(phi)
            zz = 16.4 + 8.8 * math.sin(phi)
            pt = (rr * ca_r, rr * sa_r, zz)
            if prev is not None:
                _add_local_strut(bm, uv, dx, dy, dz, 0.0, prev, pt, 0.24, 7, segs=5)
            prev = pt
    # Horizontal iron dome latitude collar ring + night preservation uplights
    for h_phi in (0.45, 0.95):
        rr = 7.1 * math.cos(h_phi)
        zz = 16.4 + 8.8 * math.sin(h_phi)
        for k in range(12):
            a0, a1 = 2.0 * math.pi * k / 12, 2.0 * math.pi * (k + 1) / 12
            _add_local_strut(bm, uv, dx, dy, dz, 0.0, (rr * math.cos(a0), rr * math.sin(a0), zz), (rr * math.cos(a1), rr * math.sin(a1), zz), 0.20, 7, segs=5)
    _add_local_box(bm, uv, dx, dy, dz, 0.0, 0.0, -10.5, 0.1, 14.0, 0.5, 0.3, 14)

    # 2. Kenzo Tange Peace Memorial Axis (collinear along NNE 17.4 deg bearing from Museum -> Dome)
    ax_yaw = -math.radians(17.4)
    fx, fy = -87.0, -143.8
    fz = safe_z_fn(fx, fy)
    _add_local_box(bm, uv, fx, fy, fz, ax_yaw, 0.0, 0.0, -0.4, 24.0, 120.0, 0.6, 10)  # Reflecting Peace Pond
    _add_local_box(bm, uv, fx, fy, fz, ax_yaw, 0.0, 32.0, 0.2, 6.5, 4.5, 3.2, 17)
    _add_local_box(bm, uv, fx, fy, fz, ax_yaw, 0.0, 32.0, 3.4, 1.4, 1.2, 2.2, 14)  # Eternal Peace Flame

    # Cenotaph for A-Bomb Victims (-98.0, -182.0) — Parabolic haniwa saddle arch framing Genbaku Dome!
    cx_c, cy_c = -98.0, -182.0
    cz_c = safe_z_fn(cx_c, cy_c)
    _add_local_box(bm, uv, cx_c, cy_c, cz_c - 0.5, ax_yaw, 0.0, 0.0, 0.0, 14.0, 12.0, 0.8, 0)
    _add_local_box(bm, uv, cx_c, cy_c, cz_c, ax_yaw, 0.0, 0.0, 0.8, 2.4, 2.4, 1.8, 0)  # Stone chest
    for sk in range(10):
        u0 = -1.0 + 2.0 * (sk / 10.0)
        u1 = -1.0 + 2.0 * ((sk + 1) / 10.0)
        x0, x1 = u0 * 4.8, u1 * 4.8
        z_a0 = 6.8 * (1.0 - u0 * u0) + 0.8
        z_a1 = 6.8 * (1.0 - u1 * u1) + 0.8
        _add_local_strut(bm, uv, cx_c, cy_c, cz_c, ax_yaw, (x0, -2.8, z_a0), (x1, -2.8, z_a1), 0.45, 17)
        _add_local_strut(bm, uv, cx_c, cy_c, cz_c, ax_yaw, (x0, 2.8, z_a0), (x1, 2.8, z_a1), 0.45, 17)
        _add_local_strut(bm, uv, cx_c, cy_c, cz_c, ax_yaw, (x0, -2.8, z_a0), (x0, 2.8, z_a0), 0.42, 17)

    # Hiroshima Peace Memorial Museum Main Building (1955 Kenzo Tange piloti bar) at (-139.6, -294.6)
    mx, my = -139.6, -294.6
    mz = safe_z_fn(mx, my)
    for i in range(9):
        px = -42.0 + 84.0 * (i / 8.0)
        for sy in (-7.0, 7.0):
            _add_local_box(bm, uv, mx, my, mz - 1.0, ax_yaw, px, sy, 0.0, 1.35, 1.35, 7.8, 17)
    _add_local_box(bm, uv, mx, my, mz, ax_yaw, 0.0, 0.0, 6.8, 96.0, 19.5, 9.2, 17)
    _add_local_box(bm, uv, mx, my, mz, ax_yaw, 0.0, 0.0, 8.8, 92.0, 20.1, 4.6, 10)
    for lx_m in range(-44, 46, 6):
        _add_local_box(bm, uv, mx, my, mz, ax_yaw, float(lx_m), 0.0, 7.2, 0.55, 20.5, 8.6, 17)

    # 3. Hiroshima Castle (Carp Castle, 1589/1958 black shitami-ita wooden keep!) at (+497.6, +910.9)
    hcx, hcy = 497.6, 910.9
    hcz = safe_z_fn(hcx, hcy)
    add_japanese_castle_keep(bm, uv, hcx, hcy, moat_z, max(hcz + 4.5, moat_z + 9.0), total_above_ishi=26.6, footprint=22.0, style="hiroshima")


def add_sapporo_monuments(bm, uv, safe_z_fn):
    """Sapporo Historical Grid: 1888 Former Hokkaido Govt Akarenga, 1878 Clock Tower, 1957 TV Tower (147.2m)."""
    # 1. Former Hokkaido Government Office ("Akarenga", 1888 Neo-Baroque) at (-241.8, +274.1)
    ax, ay = -241.8, 274.1
    az = safe_z_fn(ax, ay)
    _add_local_box(bm, uv, ax, ay, az - 1.5, 0.0, 0.0, 0.0, 0.0, 66.0, 42.0, 2.5, 0)
    _add_local_box(bm, uv, ax, ay, az, 0.0, 0.0, 0.0, 1.0, 61.0, 22.0, 15.0, 9, tile_m=10.0)
    for sx in (-1.0, 1.0):
        _add_local_box(bm, uv, ax, ay, az, 0.0, sx * 22.5, 0.0, 1.0, 16.0, 36.0, 15.5, 9, tile_m=10.0)
        _add_local_frustum(bm, uv, ax, ay, az, 0.0, sx * 22.5, 0.0, 16.5, 17.5, 37.5, 2.0, 24.0, 5.5, 7)
    _add_local_frustum(bm, uv, ax, ay, az, 0.0, 0.0, 0.0, 16.0, 62.5, 23.5, 42.0, 2.0, 5.8, 7)
    # Central octagonal copper-domed lookout cupola (33m overall height!)
    _add_local_cyl(bm, uv, ax, ay, az, 0.0, 0.0, 0.0, 18.5, 5.2, 5.0, 7.5, 8, 9)
    _add_local_cyl(bm, uv, ax, ay, az, 0.0, 0.0, 0.0, 26.0, 5.4, 1.2, 5.2, 8, 7)
    _add_local_cyl(bm, uv, ax, ay, az, 0.0, 0.0, 0.0, 31.2, 0.45, 0.15, 2.2, 8, 8)
    _add_local_box(bm, uv, ax, ay, az, 0.0, 0.0, -32.0, 0.2, 40.0, 18.0, 0.4, 10)  # Ceremonial front pool

    # 2. Sapporo Clock Tower (1878 American Colonial white balloon-frame drill hall, 19.83m) at (+210.9, +117.4)
    tx, ty = 210.9, 117.4
    tz = safe_z_fn(tx, ty)
    _add_local_box(bm, uv, tx, ty, tz - 1.2, 0.0, 0.0, 0.0, 0.0, 14.0, 24.0, 10.2, 18)
    _add_local_frustum(bm, uv, tx, ty, tz, 0.0, 0.0, 0.0, 9.0, 15.2, 25.2, 0.8, 18.0, 4.5, 3)  # Classic red tin pitched roof
    _add_local_box(bm, uv, tx, ty, tz, 0.0, 0.0, -6.5, 11.5, 4.6, 4.6, 6.2, 18)
    _add_local_box(bm, uv, tx, ty, tz, 0.0, 0.0, -6.5, 15.0, 4.85, 4.85, 2.2, 14)  # Illuminated 4-faced clock drum!
    _add_local_frustum(bm, uv, tx, ty, tz, 0.0, 0.0, -6.5, 17.7, 5.2, 5.2, 0.4, 0.4, 2.8, 3)

    # 3. Sapporo TV Tower (1957 by Tachu Naito, 147.2m crimson lattice straddling Odori Park) at (+439.7, -40.8)
    sx_t, sy_t = 439.7, -40.8
    sz_t = safe_z_fn(sx_t, sy_t)
    # Four straddling arch piers + crimson lattice pyramid up to 90m observation deck
    tiers_t = [(0.0, 18.0), (28.0, 13.5), (60.0, 9.2), (88.0, 6.2)]
    for i in range(len(tiers_t) - 1):
        z0, w0 = tiers_t[i]
        z1, w1 = tiers_t[i + 1]
        for sx_c in (-1.0, 1.0):
            for sy_c in (-1.0, 1.0):
                _add_local_strut(bm, uv, sx_t, sy_t, sz_t, 0.0, (sx_c * w0, sy_c * w0, z0), (sx_c * w1, sy_c * w1, z1), 0.72, 3)
        _add_local_box(bm, uv, sx_t, sy_t, sz_t, 0.0, 0.0, 0.0, z1 - 0.4, w1 * 2.0, w1 * 2.0, 0.8, 3)
    # Observation deck + Digital clock crown at 90m + upper mast to 147.2m
    _add_local_box(bm, uv, sx_t, sy_t, sz_t, 0.0, 0.0, 0.0, 88.0, 18.5, 18.5, 6.5, 10)
    _add_local_box(bm, uv, sx_t, sy_t, sz_t, 0.0, 0.0, 0.0, 94.5, 19.2, 19.2, 2.2, 15)
    _add_local_frustum(bm, uv, sx_t, sy_t, sz_t, 0.0, 0.0, 0.0, 96.7, 7.5, 7.5, 1.4, 1.4, 42.0, 3)
    _add_local_cyl(bm, uv, sx_t, sy_t, sz_t, 0.0, 0.0, 0.0, 138.7, 0.9, 0.3, 8.5, 8, 18)


def add_shibuya_landmarks(bm, uv, safe_z_fn):
    """Shibuya Scramble Crossing (wet painted diagonal X-crosswalk, Hachiko plaza), 109 Drum, Scramble Square (229.7m)."""
    sz0 = safe_z_fn(0.0, 0.0)
    # 1. Scramble Crossing X-Zebra diagonal pedestrian bands at exact intersection center (0, 0)
    for ang_deg in (32.0, 118.0, -48.0, 74.0):
        ang = math.radians(ang_deg)
        for stripe in range(-4, 5):
            off = stripe * 1.45
            cx_s = -math.sin(ang) * off
            cy_s = math.cos(ang) * off
            _add_local_box(bm, uv, 0.0, 0.0, sz0 + 0.44, ang, cx_s, cy_s, 0.0, 38.0, 0.55, 0.08, 2)

    # Hachiko Square bronze dog pedestal (+42, -32) & QFRONT iconic curved giant LED facade (-38, +26)
    hx, hy = 38.0, -28.0
    hz = safe_z_fn(hx, hy)
    _add_local_box(bm, uv, hx, hy, hz, 0.0, 0.0, 0.0, 0.0, 4.2, 4.2, 1.4, 0)
    _add_local_box(bm, uv, hx, hy, hz, 0.0, 0.0, 0.0, 1.4, 1.2, 1.8, 1.5, 4)

    qx, qy = -32.0, 32.0
    qz = safe_z_fn(qx, qy)
    _add_local_box(bm, uv, qx, qy, qz - 1.5, math.radians(-26.0), 0.0, 0.0, 0.0, 30.0, 22.0, 36.0, 10)
    _add_local_box(bm, uv, qx, qy, qz, math.radians(-26.0), 0.0, -11.3, 14.0, 28.0, 0.8, 14.0, 19, tile_m=14.0)

    # 2. SHIBUYA 109 (Minoru Takeyama 1979 cylindrical drum at Dogenzaka fork (-156.7, +11.8))
    x109, y109 = -156.7, 11.8
    z109 = safe_z_fn(x109, y109)
    _add_local_box(bm, uv, x109, y109, z109 - 1.5, math.radians(-18.0), -8.0, 0.0, 0.0, 26.0, 28.0, 42.0, 18)
    _add_local_cyl(bm, uv, x109, y109, z109 - 1.5, 0.0, 8.0, 0.0, 0.0, 11.2, 11.2, 45.0, 20, 10)
    _add_local_cyl(bm, uv, x109, y109, z109, 0.0, 8.0, 0.0, 43.5, 11.6, 11.6, 4.5, 20, 15)  # Crimson 109 marquee crown
    _add_local_cyl(bm, uv, x109, y109, z109, 0.0, 8.0, 0.0, 48.0, 4.8, 4.8, 6.0, 16, 12)

    # 3. Shibuya Scramble Square (2019, 229.7m chamfered tower + open-air Shibuya Sky rooftop observatory) at (+137.8, -114.0)
    sx, sy = 137.8, -114.0
    sz_s = safe_z_fn(sx, sy)
    yaw_sq = math.radians(14.0)
    _add_local_box(bm, uv, sx, sy, sz_s - 2.0, yaw_sq, 0.0, 0.0, 0.0, 74.0, 56.0, 48.0, 10, tile_m=14.0)
    _add_local_box(bm, uv, sx, sy, sz_s, yaw_sq, 0.0, 0.0, 46.0, 62.0, 44.0, 178.0, 10, tile_m=14.0)
    # Recessed bright vertical atrium fins & glass sky-frame parapet on rooftop (Shibuya Sky 229.7m!)
    _add_local_box(bm, uv, sx, sy, sz_s, yaw_sq, 0.0, -22.2, 24.0, 3.2, 0.8, 204.0, 12)
    _add_local_box(bm, uv, sx, sy, sz_s, yaw_sq, 0.0, 0.0, 224.0, 60.0, 42.0, 5.7, 13)
    _add_local_box(bm, uv, sx, sy, sz_s, yaw_sq, 0.0, 0.0, 229.7, 56.0, 38.0, 0.8, 12)

    # 4. Shibuya Hikarie (2012, 182.5m stepped cantilevered blocks) at (+267.0, -49.7)
    hkx, hky = 267.0, -49.7
    hkz = safe_z_fn(hkx, hky)
    _add_local_box(bm, uv, hkx, hky, hkz - 2.0, yaw_sq, 0.0, 0.0, 0.0, 56.0, 48.0, 64.0, 17)
    _add_local_box(bm, uv, hkx, hky, hkz, yaw_sq, 4.0, -3.0, 64.0, 44.0, 36.0, 118.5, 10)
    _add_local_box(bm, uv, hkx, hky, hkz, yaw_sq, 4.0, -3.0, 56.0, 46.0, 38.0, 8.0, 14)
