"""High-poly photorealistic Blender bmesh geometry for Gwanghwamun King Sejong
(local Three.js frame: sloped trapezoidal white-grey granite monolith 0..4.20m
with recessed '세종대왕' niche + side Hangul frieze; seated King Sejong + carved
Dragon-Head Throne & 4 square footstool reliefs 4.20..10.60m matching sejong_real_5).
"""
import math
import bmesh
from mathutils import Vector

from sculpt_admiral import to_bl, add_surface, add_loft, add_tube, add_ellipsoid, add_box

TAU = math.tau


def build_sejong_monument():
    """Materials:
    0: sejong_bronze_photo (statue + front-facing throne sculpted mesh: blended w/ 4K Wikimedia photo)
    1: sejong_bronze_dark (throne rear/sides, recesses, underside shadows, armor/boots)
    2: granite_sloped_wall (sloped trapezoidal light-grey Seoul granite monolith w/ ashlar joints)
    3: granite_front_sign (sloped front monolith plane mapped 0..1 UVs for recessed niche + '세종대왕')
    4: granite_side_frieze (left/right horizontal recessed Hangul frieze planes)
    5: granite_dark_plinth (upper pedestal cap tiers 3.25..4.20m + bottom uplight curb)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # --- 1. Sloped Trapezoidal Light-Grey Granite Monolith (y = 0 .. 4.20m) ---
    # Uniform perimeter distribution so front alcove & '세종대왕' wall have crisp regular cells!
    def sj_perim(idx, n_total, hw, hd):
        side_n = n_total // 4
        s_i = idx // side_n
        u = (idx % side_n) / side_n
        if s_i == 0:    # front (+Z): -hw -> +hw
            return (-1.0 + 2.0 * u) * hw, hd, True
        elif s_i == 1:  # right (+X): +hd -> -hd
            return hw, hd - 2.0 * u * hd, False
        elif s_i == 2:  # back (-Z): +hw -> -hw
            return (1.0 - 2.0 * u) * hw, -hd, False
        else:           # left (-X): -hd -> +hd
            return -hw, -hd + 2.0 * u * hd, False

    ny = 26
    nu = 128  # 32 even columns per face!
    rows = []
    for j in range(ny):
        t = j / (ny - 1)
        y = 0.0 + 3.25 * t
        hw = 7.0 - 1.90 * t
        hd = 5.9 - 1.90 * t
        row = []
        for i in range(nu):
            px, pz, is_fwall = sj_perim(i, nu, hw, hd)
            if is_fwall and abs(px) < 2.15 and 0.18 < y < 1.32:
                pz -= 0.34
            c_mod = (y % 0.78)
            if 0.01 < c_mod < 0.04 and 0.15 < y < 3.15:
                px *= 0.994
                pz *= 0.994
            row.append((px, y, pz))
        rows.append(row)

    v_mon = [[bm.verts.new(to_bl(*p)) for p in row] for row in rows]
    for j in range(ny - 1):
        for i in range(nu):
            ni = (i + 1) % nu
            verts = (v_mon[j][i], v_mon[j][ni], v_mon[j + 1][ni], v_mon[j + 1][i])
            try:
                f = bm.faces.new(verts)
                f.smooth = False
                cx_t = sum(v.co.x for v in verts) / 4.0
                cy_t = sum(v.co.z for v in verts) / 4.0
                cz_t = sum(-v.co.y for v in verts) / 4.0
                is_front = (cz_t > 2.8) and (abs(cx_t) <= 4.35) and (0.20 <= cy_t <= 3.15)
                is_frieze = (abs(cx_t) > 4.2) and (abs(cz_t) < 3.5) and (1.05 <= cy_t <= 1.92)
                is_rear_frieze = (cz_t < -3.0) and (abs(cx_t) <= 3.8) and (0.95 <= cy_t <= 2.25)
                if is_front:
                    f.material_index = 3
                    for v_pt, lp in zip(verts, f.loops):
                        u_s = (v_pt.co.x + 4.35) / 8.70
                        v_s = (v_pt.co.z - 0.20) / (3.15 - 0.20)
                        lp[uv].uv = (max(0.0, min(1.0, u_s)), max(0.0, min(1.0, v_s)))
                elif is_frieze or is_rear_frieze:
                    f.material_index = 4
                    for lp in f.loops:
                        lp[uv].uv = (0.5, 0.5)
                else:
                    f.material_index = 2
                    for lp in f.loops:
                        lp[uv].uv = (0.5, 0.5)
            except ValueError:
                pass
    for cap_verts in (list(reversed(v_mon[0])), v_mon[-1]):
        try:
            f = bm.faces.new(cap_verts)
            f.material_index = 2
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.5)
        except ValueError:
            pass

    # Bottom granite uplight curb step (y = 0 .. 0.20m) + crisp bevel lintel framing doorway
    add_box(bm, 0.0, 0.10, 0.0, 14.3, 0.20, 12.1, 5, uv, 0.02)
    add_box(bm, 0.0, 1.34, 4.92, 4.56, 0.14, 0.42, 2, uv, 0.02)  # crisp doorway stone lintel

    # Upper darker granite stepped pedestal plateau (y = 3.25 .. 4.20m)
    add_box(bm, 0.0, 3.55, -0.15, 9.6, 0.60, 7.6, 5, uv, 0.05)
    add_box(bm, 0.0, 4.02, -0.22, 7.8, 0.36, 6.0, 5, uv, 0.04)

    # --- 2. King Sejong Seated Sculpture + Carved Dragon Throne (y = 4.20 .. 10.60m) ---
    # Scaled cleanly matching sejong_grid.jpg (statue width +-2.22m, height 6.38m -> y=4.20..10.58)
    by = 4.20
    cz = -0.35

    # Throne base platform + stepped footstool (4 square dragon relief panels on front!)
    add_box(bm, 0.0, by + 0.16, cz + 0.15, 4.46, 0.32, 3.40, 1, uv, 0.03)
    # Front footstool (족좌대) projecting to z = cz + 1.62 -> height y = by + 0.32 .. by + 0.92
    add_box(bm, 0.0, by + 0.60, cz + 1.05, 3.05, 0.56, 1.30, 0, uv, 0.03)
    for k in range(4):
        px = -1.11 + k * 0.74
        add_box(bm, px, by + 0.60, cz + 1.72, 0.60, 0.44, 0.08, 0, uv, 0.02)
        add_ellipsoid(bm, px, by + 0.60, cz + 1.76, 0.18, 0.14, 0.06, 0, uv, 12, 8)

    # Throne side armrests, carved side pilasters, and backrest (note: real throne stops at shoulders y ~ by+3.2!)
    add_box(bm, 0.0, by + 1.68, cz - 0.85, 4.08, 2.75, 1.35, 1, uv, 0.05)  # seat & rear casing
    add_box(bm, 0.0, by + 2.00, cz - 1.48, 4.28, 3.25, 0.34, 1, uv, 0.04)  # sculpted backrest up to y=7.8
    add_box(bm, 0.0, by + 3.64, cz - 1.48, 4.44, 0.16, 0.46, 0, uv, 0.03)  # backrest molding crest
    for s in (-1, 1):
        # Armrest pillars & protruding carved Dragon Head Finials (용두!)
        add_box(bm, s * 2.04, by + 1.50, cz + 0.05, 0.44, 2.40, 2.15, 0, uv, 0.04)
        add_box(bm, s * 2.10, by + 2.58, cz + 0.32, 0.52, 0.24, 2.45, 0, uv, 0.04)
        # Front throne corner posts w/ dragon relief frames
        add_box(bm, s * 1.98, by + 1.38, cz + 1.36, 0.48, 2.24, 0.44, 0, uv, 0.03)
        # Carved dragon head curving outward & forward on each armrest!
        add_tube(bm, [
            (s * 2.08, by + 2.66, cz + 1.35),
            (s * 2.24, by + 2.78, cz + 1.58),
            (s * 2.38, by + 2.86, cz + 1.72),
        ], [0.16, 0.14, 0.11], 0, uv, n=12)
        add_ellipsoid(bm, s * 2.42, by + 2.88, cz + 1.78, 0.15, 0.13, 0.19, 0, uv, 12, 10)
        # Vertical side relief medallions
        for m_i in range(4):
            add_box(bm, s * 1.98, by + 0.65 + m_i * 0.52, cz + 1.59, 0.34, 0.40, 0.06, 0, uv, 0.02)

    # Seated King Sejong Boots resting neatly above footstool (y = by + 0.90 .. 1.25)
    for s in (-1, 1):
        add_ellipsoid(bm, s * 0.96, by + 1.06, cz + 1.48, 0.28, 0.18, 0.44, 1, uv, 14, 10)

    # --- Natural Asymmetric Draped Gonryongpo Skirt across Both Knees (sejong_real_5!) ---
    # Notice in real sejong_real_5: smooth sweeping curtain spanning knee to knee w/ diagonal V fold!
    ny_r = 30
    nu_r = 76
    rows_robe = []
    for j in range(ny_r):
        t = j / (ny_r - 1)
        y = by + 0.98 + 2.65 * t  # by+0.98 .. by+3.63
        # Lap projects forward around mid-skirt (knees at y = by + 2.05)
        knee_bump = math.exp(-((t - 0.44) / 0.26) ** 2)
        w_half = 1.62 - 0.52 * max(0.0, (t - 0.55) / 0.45) + 0.16 * (1.0 - t)
        d_front = 0.64 + 0.94 * knee_bump + 0.66 * (1.0 - t) * (1.0 - 0.55 * t)
        d_back = 0.68
        z_shift = cz + 0.20 + 0.32 * (1.0 - t)
        row = []
        for i in range(nu_r):
            ang = TAU * i / nu_r
            sx, ca = math.sin(ang), math.cos(ang)
            px = w_half * math.copysign(abs(sx) ** 0.78, sx)
            pz = z_shift + (d_front if ca >= 0 else d_back) * math.copysign(abs(ca) ** 0.80, ca)
            if ca > 0.15:
                # Smooth natural sweeping V-drapery & rounded knees (clean silhouette, zero harsh ribs)
                knee_bulge = 0.095 * (math.exp(-((px - 0.95) / 0.48) ** 2) + math.exp(-((px + 0.95) / 0.48) ** 2))
                center_u_dip = -0.10 * math.exp(-((px - 0.04 + 0.14 * t) / 0.56) ** 2) * (1.0 - 0.45 * t)
                diag_wave = 0.022 * math.sin(3.8 * sx - 2.8 * t + 0.6) * (1.0 - t * 0.4)
                pz += knee_bulge + center_u_dip + diag_wave
            row.append((px, y, pz))
        rows_robe.append(row)
    add_surface(bm, rows_robe, 0, uv, closed=True, caps=True)

    # Flowing side pleats cascading down outside knees cleanly onto throne bench
    for s in (-1, 1):
        add_tube(bm, [
            (s * 1.48, by + 2.15, cz + 1.05),
            (s * 1.66, by + 1.60, cz + 1.08),
            (s * 1.68, by + 1.02, cz + 1.02),
        ], [0.22, 0.24, 0.18], 0, uv, n=12)

    # Upper Royal Torso, Belt (옥대) & Chest Dragon Medallion (흉배) (y = by + 2.95 .. by + 4.85)
    torso_prof = [
        (by + 2.90, 1.08, 0.72, 0.0, cz + 0.12),
        (by + 3.45, 1.18, 0.74, 0.0, cz + 0.10),
        (by + 4.05, 1.24, 0.70, 0.0, cz + 0.06),
        (by + 4.55, 0.92, 0.54, 0.0, cz + 0.02),
        (by + 4.85, 0.44, 0.40, 0.0, cz + 0.00),
    ]
    add_loft(bm, torso_prof, 0, uv, n=64, power=0.82, fold_freq=5, fold_amp=0.018)

    # Jade Belt (옥대) with square royal jade plaques
    add_loft(bm, [(by + 2.96, 1.14, 0.77, 0.0, cz + 0.13), (by + 3.22, 1.16, 0.78, 0.0, cz + 0.13)], 0, uv, n=48, power=0.82)
    for k in range(-3, 4):
        a = k * 0.24
        add_box(bm, 1.15 * math.sin(a), by + 3.09, cz + 0.13 + 0.78 * math.cos(a), 0.22, 0.22, 0.08, 0, uv, 0.02)

    # Circular Chest Dragon Medallion (용보) + Left/Right Shoulder Dragon Roundels
    add_ellipsoid(bm, 0.0, by + 3.74, cz + 0.80, 0.52, 0.52, 0.11, 0, uv, 28, 12)
    for s in (-1, 1):
        add_ellipsoid(bm, s * 1.12, by + 4.18, cz + 0.36, 0.34, 0.36, 0.14, 0, uv, 18, 10)
        # Silk robe V-collar trim
        add_tube(bm, [(s * 0.40, by + 4.66, cz + 0.28), (s * 0.26, by + 4.42, cz + 0.54), (0.0, by + 4.24, cz + 0.64)],
                 0.06, 0, uv, n=10)

    # RIGHT ARM (-X, viewer's left): Natural shoulder silhouette curving forward into open hand
    r_sleeve_pts = [
        (-0.98, by + 4.18, cz + 0.08),
        (-1.24, by + 3.65, cz + 0.24),
        (-1.28, by + 3.24, cz + 0.65),
        (-1.28, by + 3.56, cz + 1.15),
    ]
    add_tube(bm, r_sleeve_pts, [0.38, 0.42, 0.40, 0.22], 0, uv, n=22)
    add_ellipsoid(bm, -1.28, by + 2.92, cz + 0.80, 0.28, 0.48, 0.34, 0, uv, 16, 12)
    # Open right blessing palm & 5 curved gentle fingers facing viewer/inward
    rx_h, ry_h, rz_h = -1.26, by + 3.74, cz + 1.38
    add_ellipsoid(bm, rx_h, ry_h, rz_h, 0.12, 0.17, 0.16, 0, uv, 14, 10)
    add_tube(bm, [(rx_h + 0.06, ry_h + 0.05, rz_h + 0.06), (rx_h + 0.10, ry_h + 0.24, rz_h + 0.14)], [0.052, 0.032], 0, uv, n=8)
    for fi in range(4):
        fy_o = (fi - 1.5) * 0.075
        add_tube(bm, [
            (rx_h - 0.01, ry_h + 0.15 + fy_o * 0.15, rz_h + 0.05),
            (rx_h + 0.03 + 0.015 * abs(fi - 1.5), ry_h + 0.34 + fy_o * 0.2, rz_h + 0.08 + fi * 0.03),
            (rx_h + 0.06, ry_h + 0.44 - abs(fi - 1.5) * 0.05, rz_h + 0.06 + fi * 0.035),
        ], [0.044, 0.036, 0.022], 0, uv, n=8)

    # LEFT ARM (+X, viewer's right): Tucked natural shoulder holding open 'Hunminjeongeum' book
    l_sleeve_pts = [
        (0.98, by + 4.18, cz + 0.08),
        (1.26, by + 3.66, cz + 0.24),
        (1.28, by + 3.16, cz + 0.72),
        (1.16, by + 2.98, cz + 1.24),
    ]
    add_tube(bm, l_sleeve_pts, [0.38, 0.42, 0.38, 0.20], 0, uv, n=22)
    add_ellipsoid(bm, 1.28, by + 2.78, cz + 0.74, 0.26, 0.42, 0.32, 0, uv, 16, 12)
    add_ellipsoid(bm, 1.14, by + 2.92, cz + 1.32, 0.17, 0.12, 0.16, 0, uv, 12, 8)

    # Sculpted Open Tilted Book (『훈민정음』 - tilted toward viewer across left arm!)
    book_rows = []
    for j in range(10):
        # spine to fore-edge along Z, tilted upward in back so pages catch sunlight & face viewer
        vt = j / 9.0
        bz = cz + 0.88 + 0.78 * vt
        row = []
        for i in range(16):
            ut = i / 15.0  # -1..+1 across open book spread (~1.32m wide)
            s_u = (ut - 0.5) * 2.0
            bx = 1.15 + s_u * 0.66
            arch = 0.12 * math.sin(abs(s_u) * math.pi)
            tilt_y = -0.07 * s_u + 0.24 * (1.0 - vt)
            by_p = by + 2.98 + arch + tilt_y
            row.append((bx, by_p, bz))
        book_rows.append(row)
    add_surface(bm, book_rows, 0, uv, closed=False, caps=False)
    # Warm bronze thickness backing under book (matching statue alloy)
    add_box(bm, 1.15, by + 2.96, cz + 1.24, 1.28, 0.08, 0.72, 0, uv, 0.02)

    # --- King Sejong Benign Portrait & Slender Ikseongwan Crown (y = by + 4.75 .. by + 6.40) ---
    hy = by + 5.22
    hz = cz + 0.14
    add_ellipsoid(bm, 0.0, hy, hz, 0.41, 0.48, 0.43, 0, uv, 28, 18)
    # Calm cheekbones, brows, gentle nose & serene beard
    add_ellipsoid(bm, 0.0, hy - 0.01, hz + 0.45, 0.085, 0.16, 0.10, 0, uv, 12, 10)
    for s in (-1, 1):
        add_ellipsoid(bm, s * 0.15, hy + 0.10, hz + 0.40, 0.12, 0.045, 0.07, 0, uv, 10, 8)
        add_ellipsoid(bm, s * 0.40, hy - 0.03, hz + 0.02, 0.08, 0.14, 0.09, 0, uv, 10, 8)  # ears
    # Royal beard (slim pointed beard visible in sejong_real_5)
    add_tube(bm, [(0.0, hy - 0.25, hz + 0.36), (0.0, hy - 0.50, hz + 0.40), (0.0, hy - 0.78, hz + 0.38)],
             [0.16, 0.13, 0.05], 0, uv, n=12)

    # Slender Two-Tiered Ikseongwan Hat + Small Twin Curved Wings (익선, matches sejong_grid y=0.30..0.36!)
    crown_prof = [
        (by + 5.56, 0.42, 0.44, 0.0, hz - 0.02),
        (by + 5.84, 0.41, 0.42, 0.0, hz - 0.04),
        (by + 5.92, 0.35, 0.37, 0.0, hz - 0.07),
        (by + 6.26, 0.31, 0.33, 0.0, hz - 0.08),
        (by + 6.32, 0.22, 0.24, 0.0, hz - 0.08),
    ]
    add_loft(bm, crown_prof, 0, uv, n=48, power=0.88)
    for s in (-1, 1):
        # Twin small Ikseon wings curving gracefully behind crown top
        add_tube(bm, [
            (s * 0.22, by + 6.12, hz - 0.22),
            (s * 0.30, by + 6.28, hz - 0.26),
            (s * 0.26, by + 6.40, hz - 0.28),
            (s * 0.15, by + 6.32, hz - 0.30),
        ], [0.055, 0.072, 0.058, 0.032], 0, uv, n=10)

    bm.normal_update()
    return bm
