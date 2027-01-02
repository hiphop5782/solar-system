"""Blender 5.0 high-poly architectural builders for Wave 1 major landmarks:
  1. Ov_Liberty (ny-liberty.bin.gz) — imports liberty-statue.glb + Fort Wood ashlar loggia pedestal
  2. Ov_TokyoTower (tokyo-tower.bin.gz) — genuine 3D steel lattice + 2-tier Main Deck + Top Deck
  3. Ov_NSeoulTower (seoul-namsan-tower.bin.gz) — fluted shaft + ribbed funnel + 3D lattice mast
All geometry built cleanly in local Three.js (+Y up, +Z front) frame matching LANDMARK_SPLAT_MANIFEST.
"""
import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

from splat_utils import to_bl, add_surface, add_loft, add_tube, add_ellipsoid, add_box, add_beam, add_rot_box, add_cyl_y

TAU = math.tau
ROOT = Path(__file__).resolve().parents[2]


def _tri_to_uv(f, uv_layer):
    for lp in f.loops:
        lp[uv_layer].uv = (0.5, 0.5)


# =========================================================================
# 1. Statue of Liberty (Ov_Liberty, y = 0 .. 81.3m, origin at pedestal base)
# =========================================================================
def build_liberty_monument():
    """Materials:
    0: copper_verdigris (statue drapery, face, tablet, crown)
    1: bronze_shadow (shackles, recessed robe/crown shadow bays, dark balcony trim)
    2: pedestal_granite (Fort Wood masonry plinth, colonnade, corner shields, cornice)
    3: torch_flame_gold (gilded flame + torch rim glow)
    4: granite_recess (deep recessed colonnade interior shadows for warm night uplight)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # --- Fort Wood Granite Pedestal (y = 0 .. 35.8m) ---
    # Stepped ashlar foundation plinths
    add_box(bm, 0, 1.5, 0, 28.0, 3.0, 28.0, 2, uv, 0.12)
    add_box(bm, 0, 5.5, 0, 25.0, 5.0, 25.0, 2, uv, 0.12)
    add_box(bm, 0, 8.6, 0, 22.5, 1.2, 22.5, 2, uv, 0.08)

    # Main tapered shaft with ashlar horizontal joints every 1.1m (y = 9.2 .. 24.2m)
    ny_shaft = 15
    shaft_rows = []
    for j in range(ny_shaft):
        t = j / (ny_shaft - 1)
        y = 9.2 + 15.0 * t
        hw = 10.3 - 1.3 * t
        if j % 2 == 1 and 0 < j < ny_shaft - 1:
            hw *= 0.992
        row = []
        n_per = 32
        sn = n_per // 4
        for i in range(n_per):
            s = i // sn
            u = (i % sn) / sn
            if s == 0:
                px, pz = (-1 + 2 * u) * hw, hw
            elif s == 1:
                px, pz = hw, (1 - 2 * u) * hw
            elif s == 2:
                px, pz = (1 - 2 * u) * hw, -hw
            else:
                px, pz = -hw, (-1 + 2 * u) * hw
            row.append((px, y, pz))
        shaft_rows.append(row)
    add_surface(bm, shaft_rows, 2, uv, closed=True, caps=True)

    # Classical recessed colonnade loggia (y = 24.2 .. 29.6m) on all 4 facades
    add_box(bm, 0, 26.9, 0, 17.8, 5.4, 17.8, 4, uv, 0.0)
    add_box(bm, 0, 24.6, 0, 19.8, 0.9, 19.8, 2, uv, 0.06)
    add_box(bm, 0, 29.4, 0, 19.8, 0.9, 19.8, 2, uv, 0.06)
    for side in range(4):
        a = side * math.pi * 0.5
        nx, nz = math.sin(a), math.cos(a)
        tx, tz = math.cos(a), -math.sin(a)
        # Corner piers
        for sp in (-1, 1):
            px = nx * 9.3 + tx * sp * 8.6
            pz = nz * 9.3 + tz * sp * 8.6
            add_box(bm, px, 27.0, pz, 2.2, 5.0, 2.2, 2, uv, 0.05)
        # 5 Free-standing Classical stone columns in loggia (crisp cylindrical radii for 3DGS)
        for k in range(-2, 3):
            cx = nx * 9.65 + tx * k * 2.55
            cz = nz * 9.65 + tz * k * 2.55
            add_cyl_y(bm, (cx, cz), 24.8, 29.2, 0.56, 0.48, 2, uv, segs=12)
        # 4 Carved State Heraldic Shield medallions across middle band (y = 20.5m)
        for k in (-1.5, -0.5, 0.5, 1.5):
            sx = nx * 9.45 + tx * k * 3.1
            sz = nz * 9.45 + tz * k * 3.1
            add_rot_box(bm, sx, 20.6, sz, 1.65, 2.1, 0.45, a, 2, uv)
        # Heavy bracketed dentil blocks under cornice (y = 29.8m)
        for k in range(-5, 6):
            bx = nx * 10.1 + tx * k * 1.65
            bz = nz * 10.1 + tz * k * 1.65
            add_rot_box(bm, bx, 29.85, bz, 0.55, 0.65, 0.65, a, 2, uv)

    # Upper cornice, balcony gallery, attic block & sub-plinth (y = 29.6 .. 35.8m)
    add_box(bm, 0, 30.4, 0, 21.4, 1.2, 21.4, 2, uv, 0.08)
    add_box(bm, 0, 32.6, 0, 18.6, 3.2, 18.6, 2, uv, 0.06)
    add_box(bm, 0, 34.4, 0, 19.6, 0.65, 19.6, 2, uv, 0.05)
    add_box(bm, 0, 35.3, 0, 9.6, 1.1, 9.6, 1, uv, 0.05)

    # --- Import real sculpted Statue GLB mesh into bmesh (mounted at y = 35.8m!) ---
    glb_path = str(ROOT / 'src/assets/models/liberty-statue.glb')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in before]

    bm_stat = bmesh.new()
    for obj in imported:
        if obj.type == 'MESH':
            me = obj.data
            # Transform vertices to global Blender coords and shift Z += 35.8
            bm_tmp = bmesh.new()
            bm_tmp.from_mesh(me)
            bmesh.ops.transform(bm_tmp, matrix=obj.matrix_world, verts=bm_tmp.verts)
            mat_names = [(ms.material.name if ms.material else '') for ms in obj.material_slots]
            vert_map = {}
            for v in bm_tmp.verts:
                nv = bm.verts.new((v.co.x, v.co.y, v.co.z + 35.8))
                vert_map[v] = nv
            for f in bm_tmp.faces:
                mname = mat_names[f.material_index] if f.material_index < len(mat_names) else ''
                c = f.calc_center_median()
                z_gl = c.z + 35.8
                if 'flame' in mname.lower() or (z_gl > 77.2 and c.x < -2.2):
                    m_idx = 3
                elif z_gl > 75.5 and z_gl < 77.4 and c.x < -2.0:
                    m_idx = 1  # torch balcony & cup trim
                else:
                    m_idx = 0
                try:
                    nf = bm.faces.new([vert_map[v] for v in f.verts])
                    nf.material_index = m_idx
                    nf.smooth = f.smooth
                    _tri_to_uv(nf, uv)
                except ValueError:
                    pass
            bm_tmp.free()
        bpy.data.objects.remove(obj, do_unlink=True)
    bm_stat.free()

    # Broken shackles at feet & glowing torch flame crown detail
    for k in range(6):
        add_rot_box(bm, 1.3 + k * 0.72, 36.1, 3.6 - k * 0.14, 0.72, 0.25, 0.45, k * 0.5, 1, uv)

    bm.normal_update()
    return bm


# =========================================================================
# 2. Tokyo Tower (Ov_TokyoTower, y = 0 .. 333m, genuine 3D steel lattice!)
# =========================================================================
def _tokyo_hw(h):
    if h >= 300.0:
        return 2.5 - 1.6 * ((h - 300.0) / 33.0)
    return 2.5 + 37.5 * ((1.0 - h / 300.0) ** 2)


def build_tokyo_tower_monument():
    """Materials:
    0: tokyo_orange (International Orange 3D tubular lattice girders & ribs)
    1: tokyo_white (aviation stripe white steel bays & under-deck trusses)
    2: pier_concrete (4 corner concrete pier pads)
    3: deck_glass (Main Deck & Top Deck dark glazed curtainwall w/ night glow)
    4: beacon_red (aviation warning lights)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # 4 heavy parabolic main corner box legs (0..326m) + corner concrete pier pads
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_box(bm, sx * 40.0, 1.6, sz * 40.0, 6.8, 3.2, 6.8, 2, uv, 0.15)
            hs = list(range(0, 145, 12)) + list(range(159, 250, 10)) + list(range(255, 327, 8))
            for idx in range(len(hs) - 1):
                h0, h1 = hs[idx], hs[idx + 1]
                if h0 < 143 and h1 > 143:
                    continue
                if h0 < 248 and h1 > 248:
                    continue
                w0, w1 = _tokyo_hw(h0), _tokyo_hw(h1)
                mat = 1 if (96 <= h0 < 112 or 160 <= h0 < 176 or 192 <= h0 < 208 or 224 <= h0 < 248 or 268 <= h0 < 280 or 292 <= h0 < 304 or h0 >= 316) else 0
                r0 = max(0.32, 1.18 - h0 * 0.0028)
                r1 = max(0.28, 1.18 - h1 * 0.0028)
                add_beam(bm, (sx * w0, h0, sz * w0), (sx * w1, h1, sz * w1), r0, r1, mat, uv, sides=6)

    # Lower monumental 4-way arch portal bay (y = 0 .. 48m)
    # Draw wide arched girder skirt + upper diagonal lattice cross-bracing on all 4 facades
    for side in range(4):
        ang = side * math.pi * 0.5
        cs, sn = math.cos(ang), math.sin(ang)

        def rot_pt(u, y, w_depth):
            return (u * cs - w_depth * sn, y, u * sn + w_depth * cs)

        # Arch curve from (-40, 2) to (+40, 2) cresting at y = 34m
        n_arch = 16
        for k in range(n_arch):
            t0, t1 = k / n_arch, (k + 1) / n_arch
            u0 = (-1 + 2 * t0)
            u1 = (-1 + 2 * t1)
            y0 = 33.5 * math.sqrt(max(0.02, 1.0 - u0 * u0))
            y1 = 33.5 * math.sqrt(max(0.02, 1.0 - u1 * u1))
            w0 = _tokyo_hw(y0)
            w1 = _tokyo_hw(y1)
            add_beam(bm, rot_pt(u0 * w0, y0, w0), rot_pt(u1 * w1, y1, w1), 0.72, 0.72, 0, uv, 6)
            # Radial lattice struts up to y=48 chord
            if k % 2 == 0 and k > 0:
                yu = 48.0
                wu = _tokyo_hw(yu)
                add_beam(bm, rot_pt(u0 * w0, y0, w0), rot_pt(u0 * wu, yu, wu), 0.34, 0.34, 0, uv, 5)
                if k + 2 < n_arch:
                    u2 = -1 + 2 * ((k + 2) / n_arch)
                    y2 = 33.5 * math.sqrt(max(0.02, 1.0 - u2 * u2))
                    w2 = _tokyo_hw(y2)
                    add_beam(bm, rot_pt(u0 * w0, y0, w0), rot_pt(u2 * wu, yu, wu), 0.28, 0.28, 0, uv, 4)
                    add_beam(bm, rot_pt(u2 * w2, y2, w2), rot_pt(u0 * wu, yu, wu), 0.28, 0.28, 0, uv, 4)

    # Tiered steel X-braced truss bands (48..143m, 160..248m, 256..326m)
    BANDS = [
        (48, 72, 0, 3, 4), (72, 96, 0, 3, 4), (96, 112, 1, 2, 3), (112, 143, 0, 3, 4),
        (160, 176, 1, 2, 3), (176, 192, 0, 2, 3), (192, 208, 1, 2, 3), (208, 224, 0, 2, 2),
        (224, 248, 1, 3, 2), (256, 272, 0, 2, 2), (272, 288, 1, 2, 2), (288, 304, 0, 2, 1),
        (304, 316, 1, 2, 1), (316, 326, 0, 2, 1),
    ]
    for y_lo, y_hi, mat_id, ny_sub, nx_sub in BANDS:
        br = max(0.16, 0.44 - y_lo * 0.00085)
        for j in range(ny_sub):
            ya = y_lo + (y_hi - y_lo) * (j / ny_sub)
            yb = y_lo + (y_hi - y_lo) * ((j + 1) / ny_sub)
            wa, wb = _tokyo_hw(ya), _tokyo_hw(yb)
            # Single clean open exterior steel lattice so sky shows sharply between diagonal X-trusses
            for side in range(4):
                ang = side * math.pi * 0.5
                cs, sn = math.cos(ang), math.sin(ang)

                def pt(u, y, w):
                    s_u = (-1 + 2 * u) * w
                    return (s_u * cs - w * sn, y, s_u * sn + w * cs)

                add_beam(bm, pt(0, ya, wa), pt(1, ya, wa), br * 1.10, br * 1.10, mat_id, uv, 5)
                for i in range(nx_sub):
                    u0, u1 = i / nx_sub, (i + 1) / nx_sub
                    add_beam(bm, pt(u0, ya, wa), pt(u1, yb, wb), br, br, mat_id, uv, 4)
                    add_beam(bm, pt(u1, ya, wa), pt(u0, yb, wb), br, br, mat_id, uv, 4)
                    if nx_sub >= 2:
                        add_beam(bm, pt(u0, ya, wa), pt(u0, yb, wb), br * 0.78, br * 0.78, mat_id, uv, 4)

    # Under-deck flared white cantilevers + 2-Story Main Deck (143 .. 160m)
    dw = 15.8
    add_box(bm, 0, 143.6, 0, dw * 2.08, 1.5, dw * 2.08, 1, uv, 0.08)
    add_box(bm, 0, 147.8, 0, dw * 1.98, 6.8, dw * 1.98, 3, uv, 0.04)  # lower Main Deck glass
    # Dark vertical window mullions around Main Deck tier 1 & 2
    for side in range(4):
        ang = side * math.pi * 0.5
        nx, nz = math.sin(ang), math.cos(ang)
        tx, tz = math.cos(ang), -math.sin(ang)
        for k in range(-6, 7):
            add_rot_box(bm, nx * (dw * 0.995) + tx * k * 2.4, 147.8, nz * (dw * 0.995) + tz * k * 2.4, 0.35, 6.6, 0.45, ang, 1, uv)
            add_rot_box(bm, nx * ((dw - 1.5) * 0.995) + tx * k * 2.2, 155.0, nz * ((dw - 1.5) * 0.995) + tz * k * 2.2, 0.32, 5.4, 0.45, ang, 1, uv)
        # Under-deck angled white V-struts from shaft up to Main Deck overhang
        for k in (-3, -1, 1, 3):
            add_beam(bm, (nx * 11.5 + tx * k * 3.0, 136.0, nz * 11.5 + tz * k * 3.0),
                     (nx * 16.0 + tx * k * 3.5, 143.2, nz * 16.0 + tz * k * 3.5), 0.32, 0.28, 1, uv, 5)
    add_box(bm, 0, 151.7, 0, dw * 2.04, 1.1, dw * 2.04, 1, uv, 0.06)
    add_box(bm, 0, 155.0, 0, dw * 1.82, 5.4, dw * 1.82, 3, uv, 0.04)  # upper Main Deck glass
    add_box(bm, 0, 158.4, 0, dw * 1.92, 1.3, dw * 1.92, 1, uv, 0.08)

    # Top Deck (248 .. 256m) + dense communications equipment cylinder collar (256 .. 272m)
    add_box(bm, 0, 248.0, 0, 14.8, 1.1, 14.8, 1, uv, 0.08)
    add_cyl_y(bm, (0, 0), 248.5, 255.0, 6.9, 6.9, 3, uv, segs=16, phase=math.pi / 8)
    for k in range(16):
        a = TAU * k / 16
        add_rot_box(bm, math.sin(a) * 6.95, 251.8, math.cos(a) * 6.95, 0.32, 6.4, 0.35, a, 1, uv)
    add_box(bm, 0, 255.5, 0, 13.8, 1.1, 13.8, 1, uv, 0.08)
    # Iconic corrugated red & white upper drum collar from Special Observatory close-up!
    add_cyl_y(bm, (0, 0), 256.2, 261.5, 5.4, 5.1, 1, uv, segs=20)
    add_cyl_y(bm, (0, 0), 261.5, 267.0, 4.9, 4.7, 0, uv, segs=20)
    add_cyl_y(bm, (0, 0), 326.0, 333.2, 0.72, 0.22, 1, uv, segs=10)

    # Aviation Warning Beacons
    for by, bz in ((333.4, 0.0), (252.0, 7.3), (151.7, 16.5)):
        add_ellipsoid(bm, 0, by, bz, 0.72, 0.72, 0.72, 4, uv, 10, 6)

    bm.normal_update()
    return bm


# =========================================================================
# 3. N Seoul Tower (Ov_NSeoulTower, y = 0 .. 237m above mountaintop terrace)
# =========================================================================
def build_nseoul_tower_monument():
    """Materials:
    0: concrete_shaft (vertically fluted off-white tower shaft & base skirt + funnel cone)
    1: pod_white (aluminum observatory collars, stepped crown rings, mast collars)
    2: pod_glass (2-tier octagonal glazed observatory curtainwalls)
    3: red_mast (red aviation stripes + red mast beacons)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # Fluted Concrete Skirt (y = 0 .. 7.5m) + Fluted Main Concrete Shaft (y = 7.5 .. 101.5m)
    # Sculpted subtle longitudinal vertical architectural grooves (16 ribs matching real concrete formwork!)
    add_loft(bm, [
        (0.0, 9.85, 9.85, 0, 0),
        (1.5, 9.30, 9.30, 0, 0),
        (4.2, 8.20, 8.20, 0, 0),
        (7.5, 7.52, 7.52, 0, 0),
        (42.0, 7.05, 7.05, 0, 0),
        (70.0, 6.72, 6.72, 0, 0),
        (101.5, 6.45, 6.45, 0, 0),
    ], 0, uv, n=48, power=1.0, fold_freq=16, fold_amp=0.016)
    # Mid-shaft elevator mechanical band (70 .. 73m) & formwork horizontal relief bands
    for fy in range(16, 100, 12):
        r_f = 7.52 - 1.07 * ((fy - 7.5) / 94.0)
        add_cyl_y(bm, (0, 0), fy - 0.2, fy + 0.2, r_f + 0.14, r_f + 0.14, 1, uv, segs=32)
    add_loft(bm, [(70.0, 6.95, 6.95, 0, 0), (70.6, 7.45, 7.45, 0, 0), (72.2, 7.45, 7.45, 0, 0), (72.8, 6.90, 6.90, 0, 0)], 1, uv, n=40)

    # Ribbed Cantilever Funnel Base (y = 101.5 .. 106.6m)
    add_loft(bm, [(101.5, 6.45, 6.45, 0, 0), (103.0, 7.35, 7.35, 0, 0), (105.2, 11.6, 11.6, 0, 0), (106.6, 14.8, 14.8, 0, 0)], 1, uv, n=48)
    for k in range(16):
        a = TAU * k / 16
        add_beam(bm, (math.sin(a) * 6.5, 101.5, math.cos(a) * 6.5),
                 (math.sin(a) * 14.6, 106.4, math.cos(a) * 14.6), 0.32, 0.26, 0, uv, 4)

    # 2-Tier Panoramic Observation Pod (y = 106.6 .. 129.6m)
    add_cyl_y(bm, (0, 0), 106.6, 114.6, 14.9, 15.4, 2, uv, segs=48)
    add_loft(bm, [(114.6, 15.0, 15.0, 0, 0), (115.0, 16.2, 16.2, 0, 0), (116.6, 16.2, 16.2, 0, 0), (117.0, 15.5, 15.5, 0, 0)], 1, uv, n=48)
    add_cyl_y(bm, (0, 0), 117.0, 123.6, 15.5, 14.5, 2, uv, segs=48)
    # Dark anodized vertical mullions around observation decks
    for k in range(24):
        a = TAU * k / 24
        add_beam(bm, (math.sin(a) * 15.1, 106.7, math.cos(a) * 15.1), (math.sin(a) * 15.5, 114.5, math.cos(a) * 15.5), 0.16, 0.16, 1, uv, 4)
        add_beam(bm, (math.sin(a) * 15.6, 117.1, math.cos(a) * 15.6), (math.sin(a) * 14.6, 123.5, math.cos(a) * 14.6), 0.16, 0.16, 1, uv, 4)

    # Terraced Observatory Crown & Machinery Drum (y = 123.6 .. 140.3m)
    add_loft(bm, [(123.6, 14.5, 14.5, 0, 0), (124.2, 15.1, 15.1, 0, 0), (125.4, 14.6, 14.6, 0, 0), (127.2, 11.4, 11.4, 0, 0), (128.6, 8.6, 8.6, 0, 0), (129.6, 5.2, 5.2, 0, 0)], 1, uv, n=48)
    add_cyl_y(bm, (0, 0), 129.6, 138.6, 5.0, 4.6, 1, uv, segs=24)
    add_loft(bm, [(138.6, 5.4, 5.4, 0, 0), (139.2, 6.2, 6.2, 0, 0), (140.3, 4.2, 4.2, 0, 0)], 1, uv, n=24)

    # True 3D Open Steel Antenna Truss Tower (y = 140.3 .. 180.0m, half-width 3.6 -> 1.7m)
    n_bays = 6
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_beam(bm, (sx * 3.6, 140.3, sz * 3.6), (sx * 1.7, 180.0, sz * 1.7), 0.28, 0.18, 1, uv, 6)
    for j in range(n_bays):
        ya = 140.3 + 39.7 * (j / n_bays)
        yb = 140.3 + 39.7 * ((j + 1) / n_bays)
        wa = 3.6 - 1.9 * (j / n_bays)
        wb = 3.6 - 1.9 * ((j + 1) / n_bays)
        for side in range(4):
            a = side * math.pi * 0.5
            cs, sn = math.cos(a), math.sin(a)
            p_la = (-wa * cs - wa * sn, ya, -wa * sn + wa * cs)
            p_ra = (wa * cs - wa * sn, ya, wa * sn + wa * cs)
            p_lb = (-wb * cs - wb * sn, yb, -wb * sn + wb * cs)
            p_rb = (wb * cs - wb * sn, yb, wb * sn + wb * cs)
            add_beam(bm, p_la, p_ra, 0.16, 0.16, 1, uv, 4)
            add_beam(bm, p_la, p_rb, 0.13, 0.13, 1, uv, 4)
            add_beam(bm, p_ra, p_lb, 0.13, 0.13, 1, uv, 4)
        if j in (0, 2, 4):
            add_box(bm, 0, ya, 0, wa * 2.15, 0.45, wa * 2.15, 1, uv, 0.04)
    add_box(bm, 0, 180.0, 0, 3.8, 0.5, 3.8, 1, uv, 0.04)

    # 8-Band Striped Red/White Broadcast Spire (180 .. 233.5m) + Aviation Beacons
    for i in range(8):
        y0 = 180.0 + 53.5 * (i / 8.0)
        y1 = 180.0 + 53.5 * ((i + 1) / 8.0)
        r0 = 1.55 - 1.1 * (i / 8.0)
        r1 = 1.55 - 1.1 * ((i + 1) / 8.0)
        add_cyl_y(bm, (0, 0), y0, y1, r0, r1, 3 if i % 2 == 0 else 1, uv, segs=12)
    add_cyl_y(bm, (0, 0), 233.5, 236.9, 0.25, 0.08, 1, uv, segs=8)
    for by, bz in ((237.1, 0.0), (200.0, 1.9), (160.0, 2.3)):
        add_ellipsoid(bm, 0, by, bz, 0.65, 0.65, 0.65, 3, uv, 10, 6)

    bm.normal_update()
    return bm
