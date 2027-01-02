"""Blender 5.0 high-poly photorealistic architectural & sculptural builders for Wave 2:
  4. LondonWestminsterHero (london-bigben.bin.gz)
  5. RomeColosseumHero (rome-colosseum.bin.gz)
  6. SydneyOperaHero (sydney-opera.bin.gz)
  7. AgraTajHero (agra-tajmahal.bin.gz)
  8. RioChrist (rio-christ.bin.gz)
"""
import json
import math
import struct
from pathlib import Path
import bmesh
from mathutils import Vector

from splat_utils import to_bl, add_surface, add_loft, add_tube, add_ellipsoid, add_box, add_beam, add_rot_box, add_cyl_y

TAU = math.tau
ROOT = Path(__file__).resolve().parents[2]


# =========================================================================
# 4. London Big Ben / Elizabeth Tower + Palace of Westminster (0 .. 98m)
# =========================================================================
def build_bigben_monument():
    """Materials:
    0: bath_stone (Bath limestone shafts, Gothic buttresses, Palace walls)
    1: gothic_trim (recessed lancet bays, carved Gothic mullions, stringcourses)
    2: slate_roof (steep Welsh slate mansard spire & Palace gables)
    3: gold_leaf (Big Ben clock frames, finials, crown cresting)
    4: clock_dial (4 circular faces mapped 0..1 UVs for real Big Ben dial)
    5: glow_glass (Ayrton beacon, glowing Palace arched traceries, belfry uplight slots)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # Main Elizabeth Tower Plinth & Shaft (y = 0 .. 57.2m)
    add_box(bm, 0, 4.0, 0, 14.0, 8.0, 14.0, 0, uv, 0.08)
    add_box(bm, 0, 32.5, 0, 12.2, 49.0, 12.2, 0, uv, 0.06)
    # Deep Gothic perpendicular shafts & corner buttress turrets across shaft height
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_box(bm, sx * 5.8, 29.0, sz * 5.8, 1.7, 58.0, 1.7, 1, uv, 0.04)
    for ry in (12.0, 18.0, 26.0, 34.0, 42.0, 49.5, 56.8):
        add_box(bm, 0, ry, 0, 13.1, 0.75, 13.1, 1, uv, 0.03)
    # 5 recessed vertical Gothic lancet bays per face (y = 10 .. 55m)
    for side in range(4):
        a = side * math.pi * 0.5
        nx, nz = math.sin(a), math.cos(a)
        tx, tz = math.cos(a), -math.sin(a)
        for k in range(-2, 3):
            for tier_y in (15.0, 22.0, 30.0, 38.0, 46.0, 53.0):
                px = nx * 6.08 + tx * k * 1.95
                pz = nz * 6.08 + tz * k * 1.95
                add_rot_box(bm, px, tier_y, pz, 0.95, 5.2, 0.35, a, 5, uv)
                add_rot_box(bm, px + tx * 0.98, tier_y, pz + tz * 0.98, 0.42, 6.2, 0.55, a, 1, uv)

    # Clock Storey (y = 57.2 .. 70.6m) & 4x Carved Clock Dials (radius 3.45m, UV mapped 0..1!)
    add_box(bm, 0, 63.8, 0, 14.0, 13.5, 14.0, 0, uv, 0.08)
    add_box(bm, 0, 57.2, 0, 14.6, 0.95, 14.6, 3, uv, 0.05)
    add_box(bm, 0, 70.6, 0, 14.8, 1.05, 14.8, 3, uv, 0.05)
    for side in range(4):
        a = side * math.pi * 0.5
        nx, nz = math.sin(a), math.cos(a)
        tx, tz = math.cos(a), -math.sin(a)
        # UV-mapped circular clock dial quad polygon flush outside face (7.14m -> zero z-fight)
        r_dial = 3.50
        n_seg = 24
        center_v = bm.verts.new(to_bl(nx * 7.16, 63.8, nz * 7.16))
        ring_v = []
        ring_uv = []
        for s_i in range(n_seg):
            pa = TAU * s_i / n_seg
            cs_d, sn_d = math.cos(pa), math.sin(pa)
            px = nx * 7.16 + tx * (sn_d * r_dial)
            py = 63.8 + cs_d * r_dial
            pz = nz * 7.16 + tz * (sn_d * r_dial)
            ring_v.append(bm.verts.new(to_bl(px, py, pz)))
            ring_uv.append((0.5 + 0.49 * sn_d, 0.5 + 0.49 * cs_d))
        for s_i in range(n_seg):
            ns = (s_i + 1) % n_seg
            try:
                f = bm.faces.new((center_v, ring_v[s_i], ring_v[ns]))
                f.material_index = 4
                for lp, uv_c in zip(f.loops, ((0.5, 0.5), ring_uv[s_i], ring_uv[ns])):
                    lp[uv].uv = uv_c
            except ValueError:
                pass
        # Ornate square Gothic spandrel frame around circular clock dial
        for oy in (-3.75, 3.75):
            add_rot_box(bm, nx * 7.08, 63.8 + oy, nz * 7.08, 8.2, 0.55, 0.45, a, 3, uv)
        for ox in (-3.75, 3.75):
            add_rot_box(bm, nx * 7.08 + tx * ox, 63.8, nz * 7.08 + tz * ox, 0.55, 8.2, 0.45, a, 3, uv)

    # Openwork Belfry Arcade & Emerald Night Uplights (y = 70.6 .. 80.6m)
    add_box(bm, 0, 75.5, 0, 11.4, 9.5, 11.4, 1, uv, 0.04)
    for side in range(4):
        a = side * math.pi * 0.5
        nx, nz = math.sin(a), math.cos(a)
        tx, tz = math.cos(a), -math.sin(a)
        for k in (-2.6, 0.0, 2.6):
            add_rot_box(bm, nx * 5.82 + tx * k, 75.4, nz * 5.82 + tz * k, 1.55, 6.4, 0.55, a, 5, uv)
            add_rot_box(bm, nx * 6.02 + tx * k * 1.3, 75.4, nz * 6.02 + tz * k * 1.3, 0.48, 7.6, 0.65, a, 0, uv)
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_box(bm, sx * 5.4, 76.2, sz * 5.4, 1.45, 11.0, 1.45, 1, uv, 0.03)
            add_cyl_y(bm, (sx * 5.4, sz * 5.4), 81.6, 86.2, 0.72, 0.06, 3, uv, segs=4, phase=math.pi / 4)

    # Lower Mansard Slate Roof, Ayrton Beacon Lantern, Top Spire & Cross Finial (80..98.5m)
    add_cyl_y(bm, (0, 0), 79.8, 88.2, 8.6, 2.4, 2, uv, segs=4, phase=math.pi / 4)
    add_box(bm, 0, 88.4, 0, 3.6, 3.2, 3.6, 3, uv, 0.04)
    add_ellipsoid(bm, 0, 88.6, 0, 1.25, 1.35, 1.25, 5, uv, 12, 8)
    add_cyl_y(bm, (0, 0), 89.2, 98.4, 2.7, 0.14, 2, uv, segs=4, phase=math.pi / 4)
    add_ellipsoid(bm, 0, 98.7, 0, 0.45, 0.65, 0.45, 3, uv, 8, 6)

    # Adjacent Westminster Palace Gothic Riverfront Wing (x = -24, z = 44, span 24 x 18 x 96m)
    add_box(bm, -24, 9.0, 44, 24.0, 18.0, 96.0, 0, uv, 0.06)
    add_box(bm, -24, 20.5, 44, 22.0, 4.4, 94.0, 2, uv, 0.05)  # raised slightly above wall top 18.0 so zero Z-fight!
    for zi in range(9):
        zp = 1.5 + zi * 10.6
        add_box(bm, -11.5, 11.2, zp, 1.85, 22.0, 1.85, 1, uv, 0.04)
        add_cyl_y(bm, (-11.5, zp), 22.0, 26.2, 0.85, 0.08, 3, uv, segs=4, phase=math.pi / 4)
        if zi < 8:
            # Gothic traceried riverfront windows between buttresses
            for sub in (2.8, 5.3, 7.8):
                add_box(bm, -11.8, 10.5, zp + sub, 0.45, 11.0, 1.35, 5, uv, 0.0)
                add_box(bm, -11.7, 10.5, zp + sub + 1.25, 0.55, 12.2, 0.42, 1, uv, 0.0)

    bm.normal_update()
    return bm


# =========================================================================
# 5. Rome Colosseum Amphitheater (clean non-overlapping open arched facade)
# =========================================================================
def build_colosseum_monument():
    """Materials:
    0: travertine (clean exterior Roman arched bays, cornices, cavea terraces)
    1: inner_brick (exposed interior terracotta brickwork & ring corridors)
    2: dark_vault (deep arched corridor shadows)
    3: inner_glow (warm golden nocturnal gallery arch lighting)
    4: arena_sand_timber (arena floor & hypogeum corridor walls)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    RX, RZ = 94.5, 78.0
    BAYS = 60
    TIER_H = 12.0

    # Elliptical arena sand disc & sunken Hypogeum corridor walls (no overlapping full ring floor)
    add_cyl_y(bm, (0, 0), 0.1, 0.85, 43.0, 43.0, 4, uv, segs=40)
    for r_s in (0.35, 0.58, 0.80):
        for k in range(16):
            a = TAU * (k + 0.4) / 16
            add_rot_box(bm, math.cos(a) * 40.0 * r_s, 2.3, math.sin(a) * 25.0 * r_s, 6.2 * r_s + 1.0, 3.4, 1.2, -a, 4, uv)

    # 60 Non-overlapping Elliptical Travertine Arcade Bays + Engaged Piers + True Extruded Arches
    for i in range(BAYS):
        a = TAU * i / BAYS
        intact = math.sin(a)
        tiers = 4 if intact > -0.15 else 3 if intact > -0.45 else 2
        cs, sn = math.cos(a), math.sin(a)
        yaw = -math.atan2(RX * sn, RZ * cs)
        tx, tz = math.cos(a + math.pi * 0.5), math.sin(a + math.pi * 0.5)
        bay_w = (TAU * math.hypot(RX * sn, RZ * cs) / BAYS) * 0.96
        xo, zo = cs * RX, sn * RZ

        for t in range(tiers):
            y0 = 1.0 + t * TIER_H
            if t == 3:
                # 4th Attic continuous storey w/ inset dark square attic bays
                add_rot_box(bm, xo, y0 + 5.2, zo, bay_w, 10.4, 2.4, yaw, 0, uv)
                if i % 2 == 0:
                    add_rot_box(bm, xo + cs * 1.32, y0 + 4.8, zo + sn * 1.32, 2.3, 2.7, 0.35, yaw, 2, uv)
                add_rot_box(bm, xo + cs * 0.3, y0 + 11.2, zo + sn * 0.3, bay_w + 0.2, 1.4, 3.8, yaw, 0, uv)
            else:
                # Open Roman Arcade Piers (non-overlapping height 0 .. 7.4m) + Upper Spandrel Lintel (7.4 .. 10.6m) + Cornice (10.6 .. 12.0m)
                pier_h = 7.4
                po = bay_w * 0.38
                for s in (-1, 1):
                    px, pz = xo + tx * (po * s), zo + tz * (po * s)
                    add_rot_box(bm, px, y0 + pier_h * 0.5, pz, 1.85, pier_h, 3.2, yaw, 0, uv)
                    add_cyl_y(bm, (px + cs * 1.65, pz + sn * 1.65), y0 + 0.2, y0 + pier_h, 0.52, 0.46, 0, uv, segs=8)
                # Curved Roman Arch Haunch & Upper Spandrel ABOVE pier_h
                add_rot_box(bm, xo, y0 + 9.2, zo, bay_w * 0.96, 2.8, 3.0, yaw, 0, uv)
                add_rot_box(bm, xo + cs * 0.3, y0 + 11.3, zo + sn * 0.3, bay_w + 0.2, 1.4, 4.1, yaw, 0, uv)
                # Set-back dark shadow wall & floor warm lantern Strip cleanly 6.5m behind outer arcade
                add_rot_box(bm, cs * (RX - 6.8), y0 + 5.0, sn * (RZ - 6.8), bay_w * 0.72, 9.6, 1.4, yaw, 2, uv)
                add_rot_box(bm, cs * (RX - 5.9), y0 + 2.2, sn * (RZ - 5.9), bay_w * 0.48, 3.0, 0.4, yaw, 3, uv)

        # Exposed Terracotta Roman Brick Interior Radial Vaults & Clean Stepped Cavea Seating
        cav_w = bay_w * 0.44
        add_rot_box(bm, cs * (RX * 0.73), 7.8, sn * (RZ * 0.73), cav_w, 11.5, 17.0, yaw, 1, uv, pitch=0.35)
        max_c = 3 if tiers == 4 else 2 if tiers == 3 else 1
        for c in range(max_c):
            f = 0.55 + c * 0.125
            add_rot_box(bm, cs * (RX * f), 6.8 + c * 6.4, sn * (RZ * f), bay_w * f * 0.92, 2.0, 5.6, yaw, 0, uv, pitch=0.30)

    bm.normal_update()
    return bm


# =========================================================================
# 6. Sydney Opera House (10 Interlocking Ceramic Sails + Concrete Ribs + Bronze Glass)
# =========================================================================
def build_sydney_opera_monument():
    """Materials:
    0: opera_tile_shell (curved precast vault exterior & open mouth trim clad in cream/white chevron tiles)
    1: shell_rib_concrete (exposed radial concrete ribs only from u=0.72..1.00 inside open shell mouth!)
    2: bronze_glass (fanned bronze-gold mullions & smoked glass auditorium openings)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    def add_sail(cx, cy, cz, yaw, h, w, d, tilt_x):
        seg_u, seg_v = 22, 16
        thick = 1.15
        cs, sn = math.cos(yaw), math.sin(yaw)
        ct, st = math.cos(tilt_x), math.sin(tilt_x)

        def spt(u, v, ts=1.0):
            spread = 0.06 + 0.94 * math.sin(u * math.pi * 0.56)
            lx = v * w * spread
            crease = 1.0 - 0.14 * abs(v) - 0.28 * v * v
            ly = h * (u ** 0.72) * crease
            lz = d * (u * 0.86 - 0.42) - (v * v) * d * 0.18 * u
            px = lx + v * 0.48 * ts * thick * 0.5
            py = ly + (1.0 - 0.18 * abs(v)) * ts * thick * 0.5
            ty = py * ct - lz * st
            tz = py * st + lz * ct
            return (px * cs + tz * sn + cx, ty + cy, -px * sn + tz * cs + cz)

        # Clean outer spherical ceramic shell surface (u = 0 .. 1) -> ZERO interior backface collision!
        rows = []
        for iu in range(seg_u + 1):
            u = iu / seg_u
            rows.append([spt(u, -1.0 + 2.0 * iv / (2 * seg_v), 1.0) for iv in range(2 * seg_v + 1)])
        add_surface(bm, rows, 0, uv, closed=False, caps=False, u_range=(0.0, 2.8), v_range=(0.0, 2.2))

        # Open shell front cantilever ceiling & concrete ribs ONLY from u=0.72..1.00 (in front of glass wall!)
        rows_in = []
        for iu in range(int(seg_u * 0.72), seg_u + 1):
            u = iu / seg_u
            rows_in.append([spt(u, -1.0 + 2.0 * iv / (2 * seg_v), -0.92) for iv in range(2 * seg_v + 1)])
        add_surface(bm, rows_in, 1, uv, closed=False, caps=False)
        r_out = [spt(1.0, -1.0 + 2.0 * iv / (2 * seg_v), 1.0) for iv in range(2 * seg_v + 1)]
        r_in = [spt(1.0, -1.0 + 2.0 * iv / (2 * seg_v), -0.92) for iv in range(2 * seg_v + 1)]
        add_surface(bm, [r_out, r_in], 1, uv, closed=False, caps=False)

        for v_rib in (-0.75, -0.45, -0.15, 0.15, 0.45, 0.75):
            pts = [spt(u_k, v_rib, -0.95) for u_k in (0.72, 0.84, 0.96)]
            add_tube(bm, pts, 0.28, 1, uv, n=6, caps=False)

        # Clean recessed bronze curtainwall closing auditorium mouth at u=0.70 (100% separate from inner overhang u>=0.72)
        base_m = list(spt(0.42, 0.0, 0.0))
        base_m[1] = cy
        g_bot, g_top = [], []
        for iv in range(2 * seg_v + 1):
            v_val = -1.0 + 2.0 * iv / (2 * seg_v)
            tp = spt(0.70, v_val, 0.15)
            bp = (tp[0] * 0.90 + base_m[0] * 0.10, cy, tp[2] * 0.90 + base_m[2] * 0.10)
            g_bot.append(bp)
            g_top.append(tp)
        add_surface(bm, [g_bot, g_top], 2, uv, closed=False, caps=False)

    for cx, cz, yaw, h, w, d, tilt in (
        (-21, -24, math.pi - 0.08, 42, 23, 28, 0.14),
        (-21, -46, math.pi - 0.08, 58, 27, 32, 0.10),
        (-21, -64, math.pi - 0.08, 46, 24, 28, -0.14),
        (-21, -2, 0.08, 30, 19, 24, 0.16),
        (21, -14, math.pi + 0.06, 36, 20, 26, 0.14),
        (21, -36, math.pi + 0.06, 50, 23, 30, 0.10),
        (21, -56, math.pi + 0.06, 38, 20, 24, -0.12),
        (21, 6, -0.06, 26, 16, 20, 0.16),
        (-5, 56, 0.45, 22, 15, 18, 0.16),
        (16, 52, -0.35, 20, 14, 17, 0.14),
    ):
        add_sail(cx, 7.0, cz, yaw, h, w, d, tilt)

    bm.normal_update()
    return bm


# =========================================================================
# 7. Agra Taj Mahal Mausoleum + 4 Minarets + Red Sandstone Jawab/Mosque (0 Z-fighting!)
# =========================================================================
def build_taj_monument():
    """Materials:
    0: white_marble (Makrana white marble podium, true single chamfered prism, onion dome, 4 minarets)
    1: iwan_shadow (recessed proud dark Mughal arch portals strictly outside wall face)
    2: sandstone_mosque (flanking Agra red sandstone Mosque & Jawab buildings only — floor in CharbaghPark!)
    3: gold_finial (crescent kalasha spires)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # Clean 95 x 95 x 7m white Makrana marble upper podium terrace (base sits at y=1.9m above Charbagh apron)
    add_box(bm, 0, 5.4, 0, 95.0, 7.0, 95.0, 0, uv, 0.10)
    add_box(bm, 0, 8.95, 0, 96.4, 0.85, 96.4, 0, uv, 0.06)

    # Single unified Chamfered Octagonal Mausoleum Prism (flat sides at +/-28.0m, 45-deg chamfers at |u|>17.5m -> ZERO self-intersection!)
    c_w, c_c = 28.0, 17.5
    oct_ring = [
        (-c_c, c_w), (c_c, c_w), (c_w, c_c), (c_w, -c_c),
        (c_c, -c_w), (-c_c, -c_w), (-c_w, -c_c), (-c_w, c_c)
    ]
    add_surface(bm, [[(x, 8.9, z) for x, z in oct_ring], [(x, 40.8, z) for x, z in oct_ring]], 0, uv, closed=True, caps=True)

    # 4 Protruding Central Pishtaq frames & strictly proud Iwan arch panels (+0.2m proud steps -> zero Z-fighting!)
    for side in range(4):
        a = side * math.pi * 0.5
        nx, nz = math.sin(a), math.cos(a)
        tx, tz = math.cos(a), -math.sin(a)
        # Pishtaq frame sits strictly proud outside +/-28.0m wall (back at 28.05, front at 30.85)
        add_rot_box(bm, nx * 29.45, 27.0, nz * 29.45, 22.8, 36.2, 2.8, a, 0, uv)
        # Dark recessed iwan panel sits proud on Pishtaq front (30.85..31.45)
        add_rot_box(bm, nx * 31.15, 21.5, nz * 31.15, 13.8, 23.0, 0.6, a, 1, uv)
        # Flanking stacked arched niches sit proud outside chamfered wall (+/-28.05..28.65)
        for s in (-1, 1):
            for yy in (16.5, 31.0):
                add_rot_box(bm, nx * 28.35 + tx * s * 14.4, yy, nz * 28.35 + tz * s * 14.4, 4.4, 8.2, 0.6, a, 1, uv)

    # Cylindrical Marble Drum & True Fluted Bulbous Onion Dome (40.8..95.5m)
    add_cyl_y(bm, (0, 0), 40.8, 52.4, 14.2, 13.8, 0, uv, segs=32)
    add_loft(bm, [
        (52.2, 13.6, 13.6, 0, 0),
        (56.5, 16.5, 16.5, 0, 0),
        (63.0, 17.4, 17.4, 0, 0),
        (70.5, 15.2, 15.2, 0, 0),
        (77.2, 10.2, 10.2, 0, 0),
        (82.5, 4.6, 4.6, 0, 0),
        (86.2, 1.2, 1.2, 0, 0),
    ], 0, uv, n=36, power=1.0)
    add_cyl_y(bm, (0, 0), 86.0, 95.5, 0.52, 0.14, 3, uv, segs=8)
    for gy in (88.2, 91.0, 93.4):
        add_ellipsoid(bm, 0, gy, 0, 1.15, 0.85, 1.15, 3, uv, 10, 6)

    # 4 Roof Chhatris & 4 Corner 41.6m Minarets
    for sx in (-1, 1):
        for sz in (-1, 1):
            cx, cz = sx * 19.5, sz * 19.5
            for dx in (-3.2, 3.2):
                for dz in (-3.2, 3.2):
                    add_cyl_y(bm, (cx + dx, cz + dz), 40.7, 46.9, 0.45, 0.42, 0, uv, segs=8)
            add_box(bm, cx, 47.0, cz, 9.2, 1.4, 9.2, 0, uv, 0.05)
            add_ellipsoid(bm, cx, 50.8, cz, 5.1, 5.4, 5.1, 0, uv, 18, 10)
            add_cyl_y(bm, (cx, cz), 55.6, 58.6, 0.25, 0.08, 3, uv, segs=6)

            mx, mz = sx * 43.0, sz * 43.0
            add_cyl_y(bm, (mx, mz), 8.8, 12.8, 4.4, 3.8, 0, uv, segs=8)
            add_cyl_y(bm, (mx, mz), 12.8, 48.8, 3.6, 2.1, 0, uv, segs=18)
            for by in (21.0, 33.0, 45.0):
                add_cyl_y(bm, (mx, mz), by - 0.6, by + 0.6, 3.65, 3.25, 0, uv, segs=14)
            add_ellipsoid(bm, mx, 50.8, mz, 2.6, 2.8, 2.6, 0, uv, 12, 8)
            add_cyl_y(bm, (mx, mz), 53.2, 55.6, 0.16, 0.06, 3, uv, segs=6)

    # Twin Flanking Red Agra Sandstone Mosque & Jawab (x = +/-108m, clean non-overlapping faces)
    for sx in (-1, 1):
        px = sx * 108.0
        add_box(bm, px, 10.6, 0, 22.0, 17.5, 52.0, 2, uv, 0.08)
        add_box(bm, px, 19.65, 0, 22.8, 1.3, 52.8, 0, uv, 0.06)
        for dz in (-14, 0, 14):
            iw_x = px - sx * 11.2
            add_box(bm, iw_x, 9.6 if dz == 0 else 7.8, dz, 0.8, 15.0 if dz == 0 else 11.2, 12.6 if dz == 0 else 8.4, 0, uv)
            add_box(bm, iw_x - sx * 0.45, 8.8 if dz == 0 else 7.2, dz, 0.5, 13.5 if dz == 0 else 9.8, 11.0 if dz == 0 else 7.2, 1, uv)
            dr_d = 7.0 if dz == 0 else 4.8
            add_ellipsoid(bm, px, 23.4 if dz == 0 else 21.6, dz, dr_d, dr_d * 1.18, dr_d, 0, uv, 14, 10)
            add_cyl_y(bm, (px, dz), 30.2 if dz == 0 else 26.5, 33.0 if dz == 0 else 28.6, 0.18, 0.06, 3, uv, 6)

    bm.normal_update()
    return bm


# =========================================================================
# 8. Rio Christ the Redeemer (extracted directly from rio-site.bin + chapel plinth)
# =========================================================================
def build_rio_christ_monument():
    """Materials:
    0: soapstone_mosaic (Christ statue body, outstretched arms, Art Deco geometric folds & face)
    1: granite_pedestal (8m octagonal chapel stone cladding & stepped base)
    2: chapel_door (rear recessed chapel doorway & frames)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # 8m Octagonal Stone Chapel Pedestal (y = 0 .. 8.02m, local front +Z)
    for a_sz, y0, y1 in ((5.0, 0.0, 0.5), (4.7, 0.5, 1.0), (4.25, 1.0, 7.1), (4.5, 7.1, 7.55), (4.1, 7.55, 8.02)):
        c = a_sz * 0.28
        oct_pts = [(-a_sz + c, a_sz), (a_sz - c, a_sz), (a_sz, a_sz - c), (a_sz, -a_sz + c),
                   (a_sz - c, -a_sz), (-a_sz + c, -a_sz), (-a_sz, -a_sz + c), (-a_sz, a_sz - c)]
        rows = [[(x, y0, z) for x, z in oct_pts], [(x, y1, z) for x, z in oct_pts]]
        add_surface(bm, rows, 1, uv, closed=True, caps=True)
    # Rear chapel door & stone trim (z = -4.28m)
    add_box(bm, 0, 2.5, -4.28, 1.7, 3.0, 0.3, 2, uv)
    add_box(bm, 0, 4.15, -4.3, 2.3, 0.3, 0.4, 1, uv)
    for s in (-1, 1):
        add_box(bm, s * 1.0, 2.55, -4.3, 0.28, 3.1, 0.4, 1, uv)

    # Extract high-detail Christ the Redeemer meshes directly from rio-site.bin!
    raw = (ROOT / 'src/assets/models/rio-site.bin').read_bytes()
    hl = struct.unpack_from('<I', raw, 0)[0]
    head = json.loads(raw[4:4 + hl])
    dtype_map = {'int16': '<i2', 'uint16': '<u2', 'int8': 'i1', 'uint8': 'u1'}
    import numpy as np

    def get_arr(k):
        off, count, dt, *_ = head[k]
        return np.frombuffer(raw, dtype=dtype_map[dt], count=count, offset=4 + hl + off)

    for part in ('body', 'head', 'handL', 'handR'):
        v_raw = get_arr(part + 'V').astype(np.float32).reshape(-1, 3) / 1000.0
        q_idx = get_arr(part + 'Q').reshape(-1, 4)
        bm_v = [bm.verts.new(to_bl(float(p[0]), float(p[1]) + 8.0, float(p[2]))) for p in v_raw]
        for a, b, c, d in q_idx:
            for tri in ((a, b, c), (a, c, d)):
                if tri[0] == tri[1] or tri[1] == tri[2] or tri[0] == tri[2]:
                    continue
                try:
                    f = bm.faces.new((bm_v[tri[0]], bm_v[tri[1]], bm_v[tri[2]]))
                    f.material_index = 0
                    f.smooth = True
                    for lp in f.loops:
                        lp[uv].uv = (0.5, 0.5)
                except ValueError:
                    pass

    from mathutils import Matrix
    # Transform local chapel + Christ sculpture into exact RioChrist scene anchor (SX=3.8, TERR=698.5, SZ=1.9, YAW=1.7315)
    m_rio = Matrix.Translation((3.8, -1.9, 698.5)) @ Matrix.Rotation(1.7315, 4, 'Z')
    bmesh.ops.transform(bm, matrix=m_rio, verts=bm.verts)
    bm.normal_update()
    return bm
