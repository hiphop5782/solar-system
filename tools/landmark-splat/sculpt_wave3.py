"""Blender 5.0 high-poly photorealistic architectural builders for Wave 3 (Korea):
  9.  GwanghwamunGateHero (seoul-gwanghwamun.bin.gz)
  10. SeoulStationHero (seoul-station.bin.gz — Culture Station Seoul 284 in exact chunk coords)
  11. MyeongdongCathedralHero (seoul-myeongdong.bin.gz — aligned to local cathedral frame)
  12. BusanTowerHero (busan-tower.bin.gz — aligned to TOWER=(0, 0, 0) local base)
"""
import math
import bmesh

from splat_utils import to_bl, add_surface, add_loft, add_ellipsoid, add_box, add_rot_box, add_cyl_y

TAU = math.tau


def _add_curved_roof(bm, We, De, Wi, Di, y_out, y_in, lift, mat_roof, mat_eave, uv, seg_a=24, seg_s=8, cx=0.0, cz=0.0, power=1.45):
    """Build sweeping traditional Korean hip-and-gable / hipped curved giwa roof surfaces."""
    def rpt(a, s):
        # Superellipse-ish rectangle perimeter interpolation -> straight/slight curved corners
        ca, sa = math.cos(a), math.sin(a)
        ax, az = abs(ca), abs(sa)
        denom = max(ax, az, 1e-5)
        rx_e = (ca / denom) * (We * 0.5)
        rz_e = (sa / denom) * (De * 0.5)
        rx_i = (ca / denom) * (Wi * 0.5)
        rz_i = (sa / denom) * (Di * 0.5)
        x = rx_e * (1.0 - s) + rx_i * s
        z = rz_e * (1.0 - s) + rz_i * s
        # Corner up-sweep flare
        flare = 1.0 + (0.055 if lift > 0 else 0.0) * (1.0 - s) * (1.0 - s) * (min(ax, az) / denom)
        y = y_out + (y_in - y_out) * (s ** power) + lift * ((1.0 - s) ** 2) * (0.25 + 0.75 * min(ax, az) / denom)
        return (cx + x * flare, y, cz + z * flare)

    rows_top = []
    for js in range(seg_s + 1):
        s = js / seg_s
        rows_top.append([rpt(TAU * ia / seg_a, s) for ia in range(seg_a)])
    rows_top.reverse()  # Ensure +Y outward roof normals (instead of pointing into attic)
    add_surface(bm, rows_top, mat_roof, uv, closed=True, caps=False, u_range=(0.0, 4.0), v_range=(0.0, 1.0))

    # Underside eave / rafter band along outer perimeter (s=0, facing outward/down)
    outer_ring = [rpt(TAU * ia / seg_a, 0.0) for ia in range(seg_a)]
    inner_eave = [(cx + (p[0] - cx) * 0.96, p[1] - 0.42, cz + (p[2] - cz) * 0.96) for p in outer_ring]
    add_surface(bm, [outer_ring, inner_eave], mat_eave, uv, closed=True, caps=False)


def _add_perimeter_trim(bm, cx, cy, cz, w, h, d, thick, mat, uv):
    """Build 4 protruding facade belt/cornice rails instead of a huge hidden interior slab."""
    hw, hd = w * 0.5, d * 0.5
    ht = thick * 0.5
    add_box(bm, cx + hw - ht, cy, cz, thick, h, d, mat, uv)
    add_box(bm, cx - hw + ht, cy, cz, thick, h, d, mat, uv)
    add_box(bm, cx, cy, cz - hd + ht, max(0.2, w - thick * 1.9), h, thick, mat, uv)
    add_box(bm, cx, cy, cz + hd - ht, max(0.2, w - thick * 1.9), h, thick, mat, uv)


def _add_gable_prism(bm, x0, x1, cz, half_w, y_base, y_ridge, mat_slope, mat_gable, uv):
    """Build a closed rectangular pitched gable prism extruded along X with outward-recalculated normals."""
    v = [
        bm.verts.new(to_bl(x0, y_base, cz - half_w)),
        bm.verts.new(to_bl(x0, y_base, cz + half_w)),
        bm.verts.new(to_bl(x0, y_ridge, cz)),
        bm.verts.new(to_bl(x1, y_base, cz - half_w)),
        bm.verts.new(to_bl(x1, y_base, cz + half_w)),
        bm.verts.new(to_bl(x1, y_ridge, cz)),
    ]
    face_specs = (
        ((v[0], v[2], v[5], v[3]), mat_slope),
        ((v[1], v[4], v[5], v[2]), mat_slope),
        ((v[0], v[3], v[4], v[1]), mat_slope),
        ((v[0], v[1], v[2]), mat_gable),
        ((v[3], v[5], v[4]), mat_gable),
    )
    created = []
    for fverts, mat in face_specs:
        try:
            f = bm.faces.new(fverts)
            f.material_index = mat
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.5)
            created.append(f)
        except ValueError:
            pass
    if created:
        bmesh.ops.recalc_face_normals(bm, faces=created)


def _add_lean_roof_prism(bm, x0, x1, z_hi, z_lo, y_hi_top, y_lo_top, mat_roof, uv, thickness=0.35):
    """Build a closed sloped lean-to aisle roof wedge extruded along X with outward normals."""
    v = [
        bm.verts.new(to_bl(x0, y_hi_top, z_hi)),
        bm.verts.new(to_bl(x0, y_hi_top - thickness, z_hi)),
        bm.verts.new(to_bl(x0, y_lo_top - thickness, z_lo)),
        bm.verts.new(to_bl(x0, y_lo_top, z_lo)),
        bm.verts.new(to_bl(x1, y_hi_top, z_hi)),
        bm.verts.new(to_bl(x1, y_hi_top - thickness, z_hi)),
        bm.verts.new(to_bl(x1, y_lo_top - thickness, z_lo)),
        bm.verts.new(to_bl(x1, y_lo_top, z_lo)),
    ]
    created = []
    for fverts in (
        (v[0], v[3], v[7], v[4]),
        (v[1], v[5], v[6], v[2]),
        (v[0], v[4], v[5], v[1]),
        (v[2], v[6], v[7], v[3]),
        (v[0], v[1], v[2], v[3]),
        (v[4], v[7], v[6], v[5]),
    ):
        try:
            f = bm.faces.new(fverts)
            f.material_index = mat_roof
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.5)
            created.append(f)
        except ValueError:
            pass
    if created:
        bmesh.ops.recalc_face_normals(bm, faces=created)


# =========================================================================
# 9. Gwanghwamun Gate (Seoul — 63m fortress wall + 3 arched tunnels + 2-tier wood gatehouse)
# =========================================================================
def build_gwanghwamun_monument():
    """Materials:
    0: ghm_granite (fortress stone blocks, tunnel arch voussoirs, battlement walls)
    1: ghm_giwa_roof (dark traditional curved Korean giwa ceramic tiles, ridge caps, chwidus)
    2: ghm_dancheong (polychrome beams, brackets gongpo, rafters under eaves)
    3: ghm_column_red (vermilion wood columns, open wooden tunnel doors, warm floor deck)
    4: ghm_lattice (recessed changho lattice doors/windows glowing warm amber at night)
    5: ghm_signboard (UV-mapped 0..1 '門化光' calligraphy signboard proud on upper facade)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    BW, BD, BH = 63.0, 18.0, 10.0
    # Non-overlapping pier segments between the 3 vaulted Hongyemun arches!
    # Arches: x=0 w=6.6 (spring 5.2, r=3.3 -> [-3.3..3.3]); x=-14 w=5.2 ([-16.6..-11.4]); x=+14 w=5.2 ([11.4..16.6])
    PIERS = [(-31.5, -16.6), (-11.4, -3.3), (3.3, 11.4), (16.6, 31.5)]
    for x0, x1 in PIERS:
        add_box(bm, (x0 + x1) * 0.5, BH * 0.5, 0.0, x1 - x0, BH, BD, 0, uv, 0.04)

    # Lintels + true semicircular curved stone arches above each of the 3 tunnels!
    for cx, aw, sp in ((0.0, 6.6, 5.2), (-14.0, 5.2, 4.6), (14.0, 5.2, 4.6)):
        r = aw * 0.5
        # Solid masonry fill cleanly ABOVE top of semicircle? We make wedge voussoir strips from curve to y=BH!
        n_seg = 12
        for k in range(n_seg):
            a0 = math.pi * (k / n_seg)
            a1 = math.pi * ((k + 1) / n_seg)
            # Front to back tunnel barrel arch voussoirs (non-overlapping with piers!)
            x_a0, y_a0 = cx - r * math.cos(a0), sp + r * math.sin(a0)
            x_a1, y_a1 = cx - r * math.cos(a1), sp + r * math.sin(a1)
            # Fill from arch intrados up to y = BH (10.0)
            v00 = bm.verts.new(to_bl(x_a0, y_a0, -BD * 0.5))
            v01 = bm.verts.new(to_bl(x_a0, y_a0, BD * 0.5))
            v11 = bm.verts.new(to_bl(x_a1, y_a1, BD * 0.5))
            v10 = bm.verts.new(to_bl(x_a1, y_a1, -BD * 0.5))
            vt0 = bm.verts.new(to_bl(x_a0, BH, -BD * 0.5))
            vt1 = bm.verts.new(to_bl(x_a0, BH, BD * 0.5))
            vt2 = bm.verts.new(to_bl(x_a1, BH, BD * 0.5))
            vt3 = bm.verts.new(to_bl(x_a1, BH, -BD * 0.5))
            for fverts in ((v00, v01, v11, v10), (v01, vt1, vt2, v11), (v10, vt3, vt0, v00), (vt0, vt1, vt2, vt3)):
                try:
                    f = bm.faces.new(fverts)
                    f.material_index = 0
                    for lp in f.loops:
                        lp[uv].uv = (0.5, 0.5)
                except ValueError:
                    pass
        # Open dark vermilion timber doors inside rear of each tunnel
        for s in (-1, 1):
            add_box(bm, cx + s * (r - 0.18), 2.1, -BD * 0.5 + 3.5, 0.25, 4.2, r, 3, uv)

    # Battlement stone parapets (여장) cleanly above y = 10.0 .. 11.55m
    add_box(bm, 0.0, 10.65, BD * 0.5 - 0.45, BW - 1.2, 1.3, 0.85, 0, uv, 0.02)
    add_box(bm, 0.0, 10.65, -BD * 0.5 + 0.45, BW - 1.2, 1.3, 0.85, 0, uv, 0.02)
    add_box(bm, -BW * 0.5 + 0.45, 10.65, 0.0, 0.85, 1.3, BD - 1.6, 0, uv, 0.02)
    add_box(bm, BW * 0.5 - 0.45, 10.65, 0.0, 0.85, 1.3, BD - 1.6, 0, uv, 0.02)
    add_box(bm, 0.0, 11.42, BD * 0.5 - 0.45, BW - 1.0, 0.26, 1.05, 1, uv)
    add_box(bm, 0.0, 11.42, -BD * 0.5 + 0.45, BW - 1.0, 0.26, 1.05, 1, uv)

    # Gatehouse Wooden Floor & Lower Storey (y = 10.45 .. 17.5m)
    y1, W1, D1, ch1 = 10.45, 34.0, 12.0, 5.4
    add_box(bm, 0, 10.22, 0, 38.0, 0.45, 15.0, 3, uv)
    for x in (-17.0, -5.6, 5.6, 17.0):
        for z in (-6.0, 0.0, 6.0):
            if abs(z) > 0.1 or abs(x) == 17.0:
                add_box(bm, x, y1 + 0.25, z, 1.25, 0.5, 1.25, 0, uv)
                add_cyl_y(bm, (x, z), y1 + 0.5, y1 + ch1, 0.48, 0.44, 3, uv, segs=12)
    add_box(bm, 0, y1 + ch1 * 0.5, 0, W1 - 0.8, ch1 - 0.9, D1 - 0.8, 4, uv)
    # Polychrome Dancheong lintel beam + Gongpo bracket layer
    by1 = y1 + ch1 - 0.5
    add_box(bm, 0, by1 + 0.35, 0, W1 + 1.2, 0.7, D1 + 1.2, 2, uv)
    add_box(bm, 0, by1 + 1.25, 0, W1 + 2.4, 1.1, D1 + 2.4, 2, uv)

    # Lower Skirt Giwa Roof (y = 17.0 .. 19.3m)
    W2, D2 = 30.0, 9.6
    yr1 = by1 + 1.85
    _add_curved_roof(bm, W1 + 8.4, D1 + 7.6, W2 + 0.4, D2 + 0.4, yr1, yr1 + 2.2, 1.15, 1, 2, uv, seg_a=24, seg_s=6)

    # Upper Storey (y = 18.8 .. 24.8m)
    y2, ch2 = yr1 + 1.65, 4.2
    add_box(bm, 0, y2 - 0.2, 0, W2 + 1.4, 0.4, D2 + 1.4, 3, uv)
    for x in (-15.0, -5.2, 5.2, 15.0):
        for z in (-4.8, 0.0, 4.8):
            if abs(z) > 0.1 or abs(x) == 15.0:
                add_box(bm, x, y2 + 0.2, z, 1.1, 0.4, 1.1, 0, uv)
                add_cyl_y(bm, (x, z), y2 + 0.4, y2 + ch2, 0.42, 0.38, 3, uv, segs=10)
    add_box(bm, 0, y2 + ch2 * 0.5, 0, W2 - 0.7, ch2 - 0.8, D2 - 0.7, 4, uv)
    by2 = y2 + ch2 - 0.45
    add_box(bm, 0, by2 + 0.32, 0, W2 + 1.0, 0.65, D2 + 1.0, 2, uv)
    add_box(bm, 0, by2 + 1.35, 0, W2 + 2.6, 1.4, D2 + 2.6, 2, uv)

    # UV-mapped Front Calligraphy Signboard '門化光' proud on upper center bay
    v0 = bm.verts.new(to_bl(-2.8, by2 - 1.65, D2 * 0.5 + 0.72))
    v1 = bm.verts.new(to_bl(2.8, by2 - 1.65, D2 * 0.5 + 0.72))
    v2 = bm.verts.new(to_bl(2.8, by2 + 0.70, D2 * 0.5 + 0.44))
    v3 = bm.verts.new(to_bl(-2.8, by2 + 0.70, D2 * 0.5 + 0.44))
    f_sign = bm.faces.new((v0, v1, v2, v3))
    f_sign.material_index = 5
    for lp, uvc in zip(f_sign.loops, ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
        lp[uv].uv = uvc

    # Upper Hipped-and-Gabled Sweeping Giwa Roof + Yongmaru Ridge + Chwidu + Japsang
    yr2 = by2 + 2.05
    We, De, rise = W2 + 10.6, D2 + 10.6, 6.6
    _add_curved_roof(bm, We, De, We - De, 0.1, yr2, yr2 + rise, 1.75, 1, 2, uv, seg_a=28, seg_s=8)
    rlen = We - De
    add_box(bm, 0, yr2 + rise + 0.45, 0, rlen + 1.4, 1.15, 1.15, 1, uv, 0.04)
    for s in (-1, 1):
        add_box(bm, s * (rlen * 0.5 + 0.4), yr2 + rise + 1.1, 0, 1.2, 2.0, 1.35, 1, uv, 0.05)

    bm.normal_update()
    return bm


# =========================================================================
# 10. Old Seoul Station (Culture Station Seoul 284, anchored in exact chunk coords)
# =========================================================================
def build_seoul_station_monument():
    """Materials:
    0: sst_brick (terracotta red historic brickwork w/ subtle Flemish bond coursing)
    1: sst_granite (Seoul white-grey granite base, corner quoins, lintels, portico, pediment)
    2: sst_copper_dome (weathered emerald-verdigris oxidized copper central dome & cupolas!)
    3: sst_slate_roof (charcoal slate mansard wing hipped roofs)
    4: sst_window (green/dark historic multi-pane sash windows w/ warm amber interior glow)
    5: sst_clock (station facade pediment clock face)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    G = -7.6
    OX_W, OX_E = -1481.0, -1459.0
    OZ_N, OZ_S, CZ, C_HALF = -561.0, -467.0, -524.0, 16.0
    PORT_E = -1452.5
    ANNEX_N = -605.0
    WING_TOP, CORE_TOP = G + 12.5, G + 15.5
    cx_m = (OX_W + OX_E) * 0.5

    # Exterior granite plinth apron + Wing bodies + perimeter cornice rails (no hidden slabs!)
    _add_perimeter_trim(bm, cx_m, G + 0.5, (OZ_N + OZ_S) * 0.5, 23.2, 2.2, OZ_S - OZ_N + 1.2, 1.2, 1, uv)
    for z0, z1 in ((OZ_N, CZ - C_HALF - 0.15), (CZ + C_HALF + 0.15, OZ_S)):
        zc = (z0 + z1) * 0.5
        zd = z1 - z0
        add_box(bm, cx_m, (G + 1.6 + WING_TOP) * 0.5, zc, 22.0, WING_TOP - G - 1.6, zd, 0, uv)
        _add_perimeter_trim(bm, cx_m, G + 7.0, zc, 22.5, 0.48, zd + 0.4, 0.55, 1, uv)
        _add_perimeter_trim(bm, cx_m, WING_TOP + 0.15, zc, 23.1, 0.55, zd + 1.0, 0.85, 1, uv)
        _add_curved_roof(bm, 22.9, zd + 0.9, 12.2, max(1.0, zd - 9.0), WING_TOP + 0.65, WING_TOP + 5.2, 0.0, 3, 3, uv, seg_a=16, seg_s=5, cx=cx_m, cz=zc, power=1.05)

    # Central Baroque Pavilion Block + Corner Stone Quoins + Byzantine Emerald Dome
    add_box(bm, cx_m + 1.0, (G + 1.6 + CORE_TOP) * 0.5, CZ, 24.0, CORE_TOP - G - 1.6, C_HALF * 2.0, 0, uv)
    _add_perimeter_trim(bm, cx_m + 1.0, CORE_TOP + 0.3, CZ, 25.0, 0.8, C_HALF * 2.0 + 1.0, 0.9, 1, uv)
    _add_perimeter_trim(bm, cx_m + 1.0, G + 7.0, CZ, 24.5, 0.48, C_HALF * 2.0 + 0.5, 0.55, 1, uv)
    for zq in (OZ_N, CZ - C_HALF, CZ + C_HALF, OZ_S):
        add_box(bm, OX_W, (G + 1.6 + WING_TOP) * 0.5, zq, 1.05, WING_TOP - G - 1.6, 1.05, 1, uv)
        add_box(bm, OX_E, (G + 1.6 + WING_TOP) * 0.5, zq, 1.05, WING_TOP - G - 1.6, 1.05, 1, uv)

    DX = cx_m + 1.0
    add_cyl_y(bm, (DX, CZ), CORE_TOP + 1.0, CORE_TOP + 5.2, 7.9, 7.6, 1, uv, segs=12)
    add_cyl_y(bm, (DX, CZ), CORE_TOP + 1.9, CORE_TOP + 4.3, 8.0, 8.0, 4, uv, segs=12)
    add_cyl_y(bm, (DX, CZ), CORE_TOP + 5.2, CORE_TOP + 5.7, 8.2, 8.2, 1, uv, segs=12)
    add_ellipsoid(bm, DX, CORE_TOP + 5.7, CZ, 7.5, 7.2, 7.5, 2, uv, 24, 12)
    add_cyl_y(bm, (DX, CZ), CORE_TOP + 12.6, CORE_TOP + 15.2, 1.7, 1.5, 1, uv, segs=8)
    add_ellipsoid(bm, DX, CORE_TOP + 15.2, CZ, 1.65, 1.65, 1.65, 2, uv, 12, 8)
    add_cyl_y(bm, (DX, CZ), CORE_TOP + 16.6, CORE_TOP + 19.0, 0.14, 0.06, 1, uv, segs=6)

    # Twin corner baroque mini-domes
    for tz in (CZ - C_HALF + 2.4, CZ + C_HALF - 2.4):
        tx = OX_E - 1.2
        add_box(bm, tx, CORE_TOP + 2.0, tz, 4.6, 4.0, 4.6, 0, uv)
        add_box(bm, tx, CORE_TOP + 4.2, tz, 5.2, 0.5, 5.2, 1, uv)
        add_ellipsoid(bm, tx, CORE_TOP + 4.4, tz, 2.5, 3.1, 2.5, 2, uv, 14, 8)
        add_cyl_y(bm, (tx, tz), CORE_TOP + 7.4, CORE_TOP + 9.0, 0.1, 0.05, 1, uv, segs=6)

    # East 3-Arch Portico strictly ending at PORT_E (-1452.5) + proud Arches & Clock Pediment
    PORT_X0 = OX_E + 1.4
    add_box(bm, (PORT_X0 + PORT_E) * 0.5, G + 5.75, CZ, PORT_E - PORT_X0, 11.5, 20.0, 1, uv)
    add_box(bm, PORT_E + 0.65, G + 0.15, CZ, 1.4, 0.6, 21.0, 1, uv)
    for dz in (-6.0, 0.0, 6.0):
        add_box(bm, PORT_E + 0.18, G + 3.6, CZ + dz, 0.36, 5.4, 3.8, 4, uv)
        add_ellipsoid(bm, PORT_E + 0.16, G + 6.3, CZ + dz, 0.34, 1.9, 1.9, 4, uv, 14, 8)
        add_box(bm, PORT_E + 0.12, G + 8.55, CZ + dz, 0.32, 0.4, 4.4, 1, uv)
    _add_gable_prism(bm, PORT_E - 1.8, PORT_E + 0.02, CZ, 10.2, G + 11.45, G + 15.8, 1, 1, uv)
    add_ellipsoid(bm, PORT_E + 0.24, G + 13.1, CZ, 0.28, 1.65, 1.65, 5, uv, 18, 10)

    # Exterior historic sash windows on east/west facades
    for z0, z1 in ((OZ_N + 0.4, CZ - C_HALF - 0.5), (CZ + C_HALF + 0.5, OZ_S - 0.4)):
        n_w = int((z1 - z0 - 2.6) / 3.6)
        for i in range(n_w):
            zw = z0 + 2.0 + i * 3.6
            for yf, hw in ((G + 4.3, 3.4), (G + 9.6, 3.2)):
                add_box(bm, OX_E + 0.14, yf, zw, 0.26, hw, 1.6, 4, uv)
                add_box(bm, OX_W - 0.14, yf, zw, 0.26, hw, 1.6, 4, uv)
                add_box(bm, OX_E + 0.18, yf + hw * 0.5 + 0.28, zw, 0.34, 0.4, 2.2, 1, uv)

    # North 1.5-story Annex
    anx_cz = (ANNEX_N + OZ_N - 0.2) * 0.5
    anx_zd = (OZ_N - 0.2) - ANNEX_N
    add_box(bm, OX_W + 7.0, G + 3.1, anx_cz, 14.0, 6.2, anx_zd, 0, uv)
    _add_perimeter_trim(bm, OX_W + 7.0, G + 6.3, anx_cz, 14.6, 0.45, anx_zd + 0.6, 0.6, 1, uv)
    _add_curved_roof(bm, 14.4, anx_zd + 0.5, 8.2, max(1.0, anx_zd - 6.0), G + 6.65, G + 9.4, 0.0, 3, 3, uv, seg_a=16, seg_s=4, cx=OX_W + 7.0, cz=anx_cz, power=1.05)

    bm.normal_update()
    return bm


# =========================================================================
# 11. Myeongdong Cathedral (local s=0..45m along +X, G=0)
# =========================================================================
def build_myeongdong_cathedral_monument():
    """Materials:
    0: mdc_brick (1898 Gothic terracotta-red & polychrome grey brick bands)
    1: mdc_stone_trim (Gothic granite buttress finials, portal frame, stringcourses, spires)
    2: mdc_copper_slate_roof (weathered green copper/grey slate aisle/nave & octagonal spire!)
    3: mdc_stained_glass (pointed Gothic lancet windows & rose window luminous at night)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    L_NAVE, HALF, NAVE_HALF = 33.5, 15.2, 6.2
    AISLE_H, CLER_H, RIDGE_H = 10.5, 17.5, 23.0
    T0, T1, TW, TOWER_TOP, SPIRE_TOP = L_NAVE, 44.2, 5.6, 28.0, 45.0

    # Nave lower aisle block & higher clerestory central volume + stone belt courses
    add_box(bm, L_NAVE * 0.5, AISLE_H * 0.5 - 1.0, 0.0, L_NAVE, AISLE_H + 2.0, HALF * 2.0, 0, uv)
    add_box(bm, L_NAVE * 0.5, (CLER_H + AISLE_H) * 0.5, 0.0, L_NAVE, CLER_H - AISLE_H + 0.2, NAVE_HALF * 2.0, 0, uv)
    add_box(bm, L_NAVE * 0.5, AISLE_H - 0.1, 0.0, L_NAVE + 0.3, 0.45, HALF * 2.0 + 0.6, 1, uv)
    add_box(bm, L_NAVE * 0.5, CLER_H - 0.1, 0.0, L_NAVE + 0.3, 0.4, NAVE_HALF * 2.0 + 0.5, 1, uv)

    # Semicircular Rear Apse (s <= 0)
    add_cyl_y(bm, (0.0, 0.0), -2.0, AISLE_H, HALF, HALF, 0, uv, segs=24)
    add_cyl_y(bm, (0.0, 0.0), -2.0, CLER_H, NAVE_HALF, NAVE_HALF, 0, uv, segs=20)
    add_ellipsoid(bm, 0.0, CLER_H + 0.15, 0.0, NAVE_HALF + 0.5, RIDGE_H - CLER_H + 0.1, NAVE_HALF + 0.5, 2, uv, 20, 8)
    add_cyl_y(bm, (0.0, 0.0), AISLE_H + 0.15, AISLE_H + 3.3, HALF + 0.4, NAVE_HALF + 0.2, 2, uv, segs=20)

    # Pitched Main Nave & Bilateral Lean-To Side Aisle Slate Roofs (true rectangular prisms!)
    _add_gable_prism(bm, -0.3, L_NAVE + 0.3, 0.0, NAVE_HALF + 0.72, CLER_H + 0.22, RIDGE_H + 0.45, 2, 0, uv)
    for sg in (-1, 1):
        _add_lean_roof_prism(bm, -0.25, L_NAVE + 0.25, sg * (NAVE_HALF - 0.1), sg * (HALF + 0.55), AISLE_H + 3.4, AISLE_H + 0.22, 2, uv, thickness=0.35)
        # Buttresses, Pinnacle cones, and Pointed Gothic Lancet Windows along 6 Bays!
        bay = L_NAVE / 6.0
        for i in range(7):
            s = min(L_NAVE - 0.6, max(0.6, i * bay))
            add_box(bm, s, (AISLE_H + 1.5) * 0.5 - 1.0, sg * (HALF + 0.7), 1.1, AISLE_H + 3.5, 1.4, 0, uv)
            add_cyl_y(bm, (s, sg * (HALF + 0.7)), AISLE_H + 1.5, AISLE_H + 3.7, 0.72, 0.08, 1, uv, segs=4, phase=math.pi / 4)
            if i < 6:
                c = i * bay + bay * 0.5
                add_box(bm, c, 5.5, sg * (HALF + 0.14), 1.65, 6.2, 0.26, 3, uv)
                add_box(bm, c - 0.9, AISLE_H + 5.1, sg * (NAVE_HALF + 0.14), 0.85, 3.0, 0.26, 3, uv)
                add_box(bm, c + 0.9, AISLE_H + 5.1, sg * (NAVE_HALF + 0.14), 0.85, 3.0, 0.26, 3, uv)

    # Front Monumental Bell Tower & 45m Weathered Copper-Green Spire (ko_myeongdong_sheet #7/#9/#11!)
    TC, TD = (T0 + T1) * 0.5, T1 - T0
    add_box(bm, TC, TOWER_TOP * 0.5 - 1.0, 0.0, TD, TOWER_TOP + 2.0, TW * 2.0, 0, uv)
    for ds in (-1, 1):
        for dt in (-1, 1):
            add_box(bm, TC + ds * (TD * 0.5 + 0.2), (TOWER_TOP + 1.0) * 0.5 - 1.0, dt * (TW + 0.2), 1.5, TOWER_TOP + 3.0, 1.5, 0, uv)
            add_cyl_y(bm, (TC + ds * (TD * 0.5 + 0.2), dt * (TW + 0.2)), TOWER_TOP + 1.0, TOWER_TOP + 5.5, 0.88, 0.08, 1, uv, segs=4, phase=math.pi / 4)
    add_box(bm, TC, TOWER_TOP, 0.0, TD + 0.8, 0.6, TW * 2.0 + 0.8, 1, uv)
    # Front Gothic Portal, Rose Window & Belfry Twin Lancets
    add_box(bm, T1 + 0.18, 4.0, 0.0, 0.4, 7.6, 4.2, 3, uv)
    add_ellipsoid(bm, T1 + 0.18, 10.2, 0.0, 0.25, 2.2, 2.2, 3, uv, 16, 10)
    add_ellipsoid(bm, T1 + 0.18, 16.4, 0.0, 0.2, 1.5, 1.5, 1, uv, 16, 10)
    for dt in (-1.3, 1.3):
        add_box(bm, T1 + 0.18, 22.2, dt, 0.3, 5.5, 1.5, 3, uv)
        add_box(bm, TC + dt, 22.2, TW + 0.18, 1.5, 5.5, 0.3, 3, uv)
        add_box(bm, TC + dt, 22.2, -TW - 0.18, 1.5, 5.5, 0.3, 3, uv)
    add_cyl_y(bm, (TC, 0.0), TOWER_TOP + 0.3, SPIRE_TOP - 1.2, TW * 0.94, 0.25, 2, uv, segs=8, phase=math.pi / 8)
    add_box(bm, TC, SPIRE_TOP + 0.6, 0.0, 0.28, 3.0, 0.28, 1, uv)
    add_box(bm, TC, SPIRE_TOP + 1.2, 0.0, 0.28, 0.28, 1.55, 1, uv)

    bm.normal_update()
    return bm


# =========================================================================
# 12. Busan Yongdusan Diamond Tower (local y = 0 .. 120m centered at (0,0))
# =========================================================================
def build_busan_tower_monument():
    """Materials:
    0: bt_white (ribbed white concrete shaft, observation drum collar, upper eaves steps)
    1: bt_stone (octagonal two-tier stone podium plinth & shaft trim bands)
    2: bt_glass (2-tier panoramic dark glass observatory rings glowing golden at night)
    3: bt_roof (traditional Gyeongju Dabotap-style layered observatory roofs)
    4: bt_gold (golden pinnacle rings & beacon needle up to 120m)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # Two-tier octagonal Yongdusan terrace base (0..9.5m)
    add_cyl_y(bm, (0, 0), 0.0, 4.5, 14.0, 13.0, 1, uv, segs=8, phase=math.pi / 8)
    add_cyl_y(bm, (0, 0), 4.5, 9.5, 10.5, 9.5, 0, uv, segs=8, phase=math.pi / 8)
    add_cyl_y(bm, (0, 0), 5.8, 7.4, 10.6, 10.6, 2, uv, segs=8, phase=math.pi / 8)

    # Fluted 16-sided tapered concrete shaft (9.5 .. 88m)
    add_loft(bm, [(9.5, 4.15, 4.15, 0, 0), (45.0, 3.65, 3.65, 0, 0), (88.0, 3.12, 3.12, 0, 0)],
             0, uv, n=32, power=1.0, fold_freq=16, fold_amp=0.022)
    for ty in (24.0, 44.0, 64.0):
        rt = 3.92 - (ty - 10.0) * 0.012
        add_cyl_y(bm, (0, 0), ty - 0.3, ty + 0.3, rt + 0.14, rt + 0.14, 1, uv, segs=16)

    # Flared Observatory Core + Dual Glass Decks + 3-Tier Dabotap Flared Roof Crown
    add_cyl_y(bm, (0, 0), 88.0, 92.5, 3.2, 8.2, 0, uv, segs=24)
    add_cyl_y(bm, (0, 0), 92.5, 96.7, 8.2, 8.4, 2, uv, segs=24)
    add_cyl_y(bm, (0, 0), 96.7, 97.3, 9.2, 9.2, 0, uv, segs=24)
    add_cyl_y(bm, (0, 0), 97.3, 100.5, 7.4, 7.4, 2, uv, segs=24)

    cy = 100.5
    for r0, r1, h in ((10.2, 6.2, 1.6), (7.6, 4.6, 1.4), (5.4, 3.2, 1.2)):
        add_cyl_y(bm, (0, 0), cy, cy + h, r0, r1, 3, uv, segs=24)
        add_cyl_y(bm, (0, 0), cy + h, cy + h + 1.6, r1 * 0.85, r1 * 0.85, 0, uv, segs=16)
        cy += h + 1.6

    # Golden Top Rings & Aviation Spire (up to 120m)
    add_cyl_y(bm, (0, 0), cy, cy + 3.0, 0.9, 0.5, 4, uv, segs=12)
    for k in range(5):
        ry = cy + 3.4 + k * 1.3
        rr = 1.4 - k * 0.18
        add_cyl_y(bm, (0, 0), ry - 0.18, ry + 0.18, rr, rr, 4, uv, segs=16)
    add_ellipsoid(bm, 0, cy + 10.4, 0, 0.9, 0.9, 0.9, 4, uv, 12, 8)
    add_cyl_y(bm, (0, 0), cy + 11.0, 120.0, 0.30, 0.08, 4, uv, segs=8)

    bm.normal_update()
    return bm
