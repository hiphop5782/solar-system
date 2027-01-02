"""High-poly photorealistic Blender bmesh geometry for Gwanghwamun Admiral Yi Sun-sin
(local Three.js frame: pedestal 0..9.55m with ship-prow monolith & wave relief,
bronze figure 9.55..16.55m matching real Gwanghwamun silhouette: sword in right, left akimbo).
"""
import math
import bmesh
from mathutils import Vector

TAU = math.tau


def to_bl(x, y, z):
    # Three.js (+Y up, +Z front) -> Blender (+Z up, -Y front)
    return (x, -z, y)


def add_surface(bm, rows, mat_idx, uv_layer, closed=True, caps=True, u_range=(0.0, 1.0), v_range=(0.0, 1.0)):
    n_r = len(rows)
    n_c = len(rows[0])
    v_grid = [[bm.verts.new(to_bl(*p)) for p in row] for row in rows]
    for j in range(n_r - 1):
        v0 = v_range[0] + (v_range[1] - v_range[0]) * (j / max(1, n_r - 1))
        v1 = v_range[0] + (v_range[1] - v_range[0]) * ((j + 1) / max(1, n_r - 1))
        for i in range(n_c if closed else n_c - 1):
            ni = (i + 1) % n_c
            u0 = u_range[0] + (u_range[1] - u_range[0]) * (i / max(1, n_c))
            u1 = u_range[0] + (u_range[1] - u_range[0]) * ((i + 1) / max(1, n_c))
            verts = (v_grid[j][i], v_grid[j][ni], v_grid[j + 1][ni], v_grid[j + 1][i])
            try:
                f = bm.faces.new(verts)
                f.material_index = mat_idx
                f.smooth = True
                uvs = ((u0, v0), (u1, v0), (u1, v1), (u0, v1))
                for loop, uv in zip(f.loops, uvs):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass
    if caps and n_c >= 3:
        for cap_verts in (list(reversed(v_grid[0])), v_grid[-1]):
            try:
                f = bm.faces.new(cap_verts)
                f.material_index = mat_idx
                for loop in f.loops:
                    loop[uv_layer].uv = (0.5, 0.5)
            except ValueError:
                pass


def add_loft(bm, profile, mat_idx, uv_layer, n=48, power=1.0, fold_freq=0, fold_amp=0.0):
    rows = []
    for y, w, d, cx, cz in profile:
        row = []
        for i in range(n):
            a = TAU * i / n
            sa = math.sin(a)
            ca = math.cos(a)
            px = sa * (abs(sa) ** (power - 1.0)) if sa else 0.0
            pz = ca * (abs(ca) ** (power - 1.0)) if ca else 0.0
            f = 1.0 + fold_amp * (math.sin(fold_freq * a + 0.7 * y) + 0.35 * math.sin(2 * fold_freq * a - 0.8 * y)) if fold_freq else 1.0
            row.append((cx + w * f * px, y, cz + d * f * pz))
        rows.append(row)
    add_surface(bm, rows, mat_idx, uv_layer, closed=True, caps=True)


def add_tube(bm, pts, radii, mat_idx, uv_layer, n=16, caps=True):
    vecs = [Vector(p) for p in pts]
    rows = []
    u_prev = None
    for i, p in enumerate(vecs):
        p0 = vecs[max(0, i - 1)]
        p1 = vecs[min(len(vecs) - 1, i + 1)]
        t = (p1 - p0)
        if t.length < 1e-6:
            t = Vector((0, 1, 0))
        else:
            t.normalize()
        if u_prev is None:
            u = t.orthogonal().normalized()
        else:
            u = (u_prev - t * u_prev.dot(t))
            u = u.normalized() if u.length > 1e-5 else t.orthogonal().normalized()
        v = t.cross(u).normalized()
        u_prev = u
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        row = []
        for j in range(n):
            a = TAU * j / n
            off = u * (math.cos(a) * r) + v * (math.sin(a) * r)
            row.append((p.x + off.x, p.y + off.y, p.z + off.z))
        rows.append(row)
    add_surface(bm, rows, mat_idx, uv_layer, closed=True, caps=caps)


def add_ellipsoid(bm, cx, cy, cz, rx, ry, rz, mat_idx, uv_layer, nu=20, nv=12):
    rows = []
    for j in range(nv + 1):
        lat = -0.495 * math.pi + (0.99 * math.pi) * j / nv
        cl = math.cos(lat)
        sl = math.sin(lat)
        row = []
        for i in range(nu):
            lon = TAU * i / nu
            row.append((cx + rx * cl * math.sin(lon), cy + ry * sl, cz + rz * cl * math.cos(lon)))
        rows.append(row)
    add_surface(bm, rows, mat_idx, uv_layer, closed=True, caps=True)


def add_box(bm, cx, cy, cz, w, h, d, mat_idx, uv_layer, bevel=0.0):
    hw, hh, hd = w * 0.5, h * 0.5, d * 0.5
    if bevel <= 1e-4:
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res['verts']:
            tx = v.co.x * w + cx
            ty = v.co.y * h + cy
            tz = v.co.z * d + cz
            v.co.x, v.co.y, v.co.z = to_bl(tx, ty, tz)
        for v in res['verts']:
            for f in v.link_faces:
                f.material_index = mat_idx
                for lp in f.loops:
                    lp[uv_layer].uv = (0.5, 0.5)
        return
    # Beveled lofted block
    add_loft(
        bm,
        [(cy - hh, hw * 0.96, hd * 0.96, cx, cz),
         (cy - hh + bevel, hw, hd, cx, cz),
         (cy + hh - bevel, hw, hd, cx, cz),
         (cy + hh, hw * 0.96, hd * 0.96, cx, cz)],
        mat_idx, uv_layer, n=28, power=0.14
    )


def build_admiral_monument():
    """Materials:
    0: dark_bronze_armor (main weathered dark charcoal-bronze statue + scabbard)
    1: bronze_patina_highlight (verdigris-kissed bronze crests, belt, armor ridges, turtle ship)
    2: granite_monolith (tapered stone column + sweeping prow + side waves)
    3: granite_front_plaque (front column face mapped 0..1 UVs for Hanja calligraphy texture)
    4: granite_dark_plinth (cornice caps, rear plaques, base curb)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    # --- 1. Ship-prow Gwanghwamun Granite Monolith (y = 0 .. 9.55m) ---
    # Dark granite curb ring + lower curved ship prow (z from -1.80 to +3.35)
    for step, (y0, y1, scale_xz, mat) in enumerate([
        (0.0, 0.34, 1.03, 4),
        (0.34, 2.38, 1.00, 2),
    ]):
        ny = 10 if step else 3
        nu = 52
        rows = []
        for j in range(ny):
            y = y0 + (y1 - y0) * j / (ny - 1)
            row = []
            for i in range(nu):
                t = i / nu
                ang = TAU * t
                # Prow superellipse: rectangular rear + semicircle rounded prow (+Z)
                sx = math.sin(ang)
                cz = math.cos(ang)
                if cz >= 0:
                    px = (1.88 * scale_xz) * math.copysign(abs(sx) ** 0.72, sx)
                    pz = (1.35 + 1.98 * (cz ** 0.78)) * scale_xz
                else:
                    px = (1.88 * scale_xz) * math.copysign(abs(sx) ** 0.25, sx)
                    pz = (-1.75 * scale_xz) * (abs(cz) ** 0.25)
                row.append((px, y, pz))
            rows.append(row)
        add_surface(bm, rows, mat, uv, closed=True, caps=True)

    # Uniform rounded-box perimeter sampler so flat center walls have crisp ~22cm resolution!
    def box_perim(idx, n_total, hw, fz, bz, bevel_p=0.06):
        side_n = n_total // 4
        s_i = idx // side_n
        u = (idx % side_n) / side_n  # [0..1) along each side CCW from front-left -> front-right -> back
        # Soften sharp corners slightly along perimeter ends
        def chamfer(t, half_len):
            return (-1.0 + 2.0 * t) * half_len
        if s_i == 0:    # front wall (+Z): -hw -> +hw
            x = chamfer(u, hw)
            c = 1.0 - max(0.0, (abs(u - 0.5) * 2.0 - (1.0 - bevel_p * 2)))
            return x, fz * (0.96 + 0.04 * c)
        elif s_i == 1:  # right wall (+X): +fz -> -bz
            z = fz + u * (-bz - fz)
            c = 1.0 - max(0.0, (abs(u - 0.5) * 2.0 - (1.0 - bevel_p * 2)))
            return hw * (0.96 + 0.04 * c), z
        elif s_i == 2:  # back wall (-Z): +hw -> -hw
            x = -chamfer(u, hw)
            c = 1.0 - max(0.0, (abs(u - 0.5) * 2.0 - (1.0 - bevel_p * 2)))
            return x, -bz * (0.96 + 0.04 * c)
        else:           # left wall (-X): -bz -> +fz
            z = -bz + u * (fz + bz)
            c = 1.0 - max(0.0, (abs(u - 0.5) * 2.0 - (1.0 - bevel_p * 2)))
            return -hw * (0.96 + 0.04 * c), z

    ny_col = 40
    nu_col = 64  # 16 segments per face!
    rows_col = []
    for j in range(ny_col):
        t = j / (ny_col - 1)
        y = 2.38 + (9.15 - 2.38) * t
        half_w = 1.84 - 0.30 * t
        back_z = 1.68 - 0.24 * t
        if y < 4.05:
            u = (y - 2.38) / (4.05 - 2.38)
            curve = (1.0 - u) ** 2.2
            front_z = (1.52 - 0.22 * t) + 1.48 * curve
        else:
            front_z = 1.52 - 0.24 * t
        row = []
        for i in range(nu_col):
            px, pz = box_perim(i, nu_col, half_w, front_z, back_z)
            course_pos = ((y - 2.4) % 0.84)
            if 0.0 < course_pos < 0.032 and 2.55 < y < 9.05:
                px *= 0.993
                pz *= 0.993
            row.append((px, y, pz))
        rows_col.append(row)
    # Build monolith surface directly (Reverse CCW winding vs angle -> ensure outward normals!)
    v_col = [[bm.verts.new(to_bl(*p)) for p in row] for row in rows_col]
    for j in range(ny_col - 1):
        for i in range(nu_col):
            ni = (i + 1) % nu_col
            verts = (v_col[j][i], v_col[j][ni], v_col[j + 1][ni], v_col[j + 1][i])
            try:
                f = bm.faces.new(verts)
                f.smooth = False
                cx_t = sum(v.co.x for v in verts) / 4.0
                cy_t = sum(v.co.z for v in verts) / 4.0
                cz_t = sum(-v.co.y for v in verts) / 4.0
                is_front_callig = (cz_t > 1.15) and (abs(cx_t) <= 0.48) and (4.20 <= cy_t <= 8.85)
                is_rear_plaque = (cz_t < -1.15) and (
                    (abs(cx_t) <= 0.72 and 3.05 <= cy_t <= 4.25) or
                    (abs(cx_t) <= 0.48 and 1.85 <= cy_t <= 2.48)
                )
                f.material_index = 3 if is_front_callig else (4 if is_rear_plaque else 2)
                for v_pt, lp in zip(verts, f.loops):
                    if is_front_callig:
                        u_c = (v_pt.co.x + 0.48) / 0.96
                        v_c = (v_pt.co.z - 4.20) / (8.85 - 4.20)
                        lp[uv].uv = (max(0.0, min(1.0, u_c)), max(0.0, min(1.0, v_c)))
                    else:
                        lp[uv].uv = (0.5, 0.5)
            except ValueError:
                pass
    for cap_verts in (list(reversed(v_col[0])), v_col[-1]):
        try:
            f = bm.faces.new(cap_verts)
            f.material_index = 2
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.5)
        except ValueError:
            pass

    # Side 3D sculpted stone wave relief crests along lower flanks (y = 0.55 .. 4.75m)
    for side in (-1, 1):
        for w_idx in range(6):
            by = 0.75 + w_idx * 0.64
            bz = 1.65 - w_idx * 0.42
            pts = [
                (side * 1.80, by - 0.15, bz + 0.75),
                (side * 1.94, by + 0.12, bz + 0.22),
                (side * 1.92, by + 0.34, bz - 0.38),
                (side * 1.76, by + 0.48, bz - 0.92),
            ]
            add_tube(bm, pts, [0.06, 0.16, 0.14, 0.05], 2, uv, n=10)

    # Stepped granite & bronze-slate top cornice caps supporting boots (y = 9.15 .. 9.55m)
    add_box(bm, 0.0, 9.27, -0.05, 3.36, 0.24, 2.92, 4, uv, 0.04)
    add_box(bm, 0.0, 9.47, -0.03, 2.86, 0.16, 2.48, 4, uv, 0.03)

    # Black-bronze Turtle Ship (거북선) on forward granite prow (y = 2.38 .. 3.42, z = +1.95 .. +3.18)
    tx, ty, tz = 0.0, 2.66, 2.52
    add_ellipsoid(bm, tx, ty + 0.10, tz, 0.54, 0.28, 0.86, 0, uv, 24, 14)  # hull
    add_ellipsoid(bm, tx, ty + 0.30, tz - 0.04, 0.46, 0.24, 0.74, 1, uv, 20, 12)  # iron shell
    add_tube(bm, [(tx, ty + 0.26, tz + 0.65), (tx, ty + 0.52, tz + 0.86), (tx, ty + 0.66, tz + 0.98)],
             [0.14, 0.10, 0.08], 1, uv, n=10)  # dragon neck & head
    add_ellipsoid(bm, tx, ty + 0.70, tz + 1.03, 0.12, 0.10, 0.15, 1, uv, 12, 8)
    for row_z in (-0.42, -0.20, 0.02, 0.24, 0.44):
        for sx in (-0.28, -0.14, 0.0, 0.14, 0.28):
            add_ellipsoid(bm, tx + sx, ty + 0.53 - 0.25 * (sx * sx), tz + row_z, 0.028, 0.075, 0.028, 1, uv, 6, 5)
    add_box(bm, tx, ty + 0.36, tz - 0.80, 0.08, 0.34, 0.22, 0, uv, 0.02)

    # --- 2. Admiral Yi Sun-sin Bronze Sculpture (y = 9.55 .. 16.55m, 7.0m) ---
    base_y = 9.55
    # Heroic wide stride boots (right foot forward at -X/+Z, left foot grounded +X)
    add_ellipsoid(bm, -0.62, base_y + 0.18, 0.28, 0.25, 0.18, 0.48, 0, uv, 16, 10)
    add_ellipsoid(bm, 0.58, base_y + 0.18, -0.04, 0.25, 0.18, 0.46, 0, uv, 16, 10)

    # Sweeping dramatic Joseon military coat & armored skirt (asymmetrical fold flare)
    skirt_profile = [
        (base_y + 0.25, 1.38, 0.82, -0.02, 0.04),
        (base_y + 0.85, 1.24, 0.74, 0.0, 0.04),
        (base_y + 1.65, 1.08, 0.66, 0.0, 0.02),
        (base_y + 2.45, 0.94, 0.58, 0.0, 0.0),
        (base_y + 3.15, 0.78, 0.52, 0.0, 0.0),
    ]
    add_loft(bm, skirt_profile, 0, uv, n=84, power=0.88, fold_freq=7, fold_amp=0.065)

    # Subtle front coat folds unified in weathered dark bronze (no bright cartoon V-stripes)
    for s_fold in (-1, 1):
        pts_coat = [
            (s_fold * 0.20, base_y + 3.05, 0.48),
            (s_fold * 0.45, base_y + 2.25, 0.66),
            (s_fold * 0.72, base_y + 1.20, 0.78),
            (s_fold * 0.88, base_y + 0.34, 0.80),
        ]
        add_tube(bm, pts_coat, [0.16, 0.20, 0.22, 0.16], 0, uv, n=12)

    # Billowing rear military cape (visible in real front & back silhouettes!)
    for cx_off in (-0.55, 0.0, 0.55):
        pts_cape = [
            (cx_off * 0.85, base_y + 4.75, -0.35),
            (cx_off * 1.15, base_y + 3.60, -0.68),
            (cx_off * 1.32, base_y + 2.00, -0.86),
            (cx_off * 1.40, base_y + 0.48, -0.88),
        ]
        add_tube(bm, pts_cape, [0.24, 0.34, 0.40, 0.32], 0, uv, n=12)

    # Armored upper torso & chest cuirass (두정갑)
    torso_profile = [
        (base_y + 3.00, 0.76, 0.52, 0.0, 0.0),
        (base_y + 3.55, 0.86, 0.56, 0.0, 0.02),
        (base_y + 4.25, 1.02, 0.62, 0.0, 0.02),
        (base_y + 4.80, 0.96, 0.54, 0.0, 0.0),
        (base_y + 5.15, 0.42, 0.36, 0.0, -0.02),
    ]
    add_loft(bm, torso_profile, 0, uv, n=72, power=0.82, fold_freq=4, fold_amp=0.022)

    # Raised bronze armor belt, low-relief chest roundel (not protruding orb!) & shoulder straps
    add_loft(bm, [(base_y + 3.16, 0.83, 0.57, 0.0, 0.01), (base_y + 3.42, 0.85, 0.58, 0.0, 0.01)], 0, uv, n=48, power=0.85)
    add_box(bm, 0.0, base_y + 3.29, 0.58, 0.40, 0.22, 0.10, 1, uv, 0.04)
    add_ellipsoid(bm, 0.0, base_y + 4.05, 0.60, 0.24, 0.24, 0.06, 0, uv, 24, 12)
    for s in (-1, 1):
        add_tube(bm, [(s * 0.58, base_y + 4.82, 0.28), (s * 0.36, base_y + 4.44, 0.55), (0.0, base_y + 4.10, 0.62)],
                 0.056, 0, uv, n=10)
        # Layered shoulder armor pauldrons (견갑)
        for p_i in range(3):
            py = base_y + 4.52 - p_i * 0.20
            add_ellipsoid(bm, s * (1.02 + p_i * 0.03), py, 0.02, 0.38, 0.18, 0.46, 1 if p_i == 0 else 0, uv, 18, 10)

    # LEFT ARM (+X): Iconic Heroic Akimbo Pose (bent sharply outward to elbow, gloved hand on hip!)
    left_arm_pts = [
        (0.98, base_y + 4.46, 0.02),
        (1.48, base_y + 4.02, -0.02),
        (1.74, base_y + 3.55, 0.02),  # prominent angled elbow!
        (1.42, base_y + 3.26, 0.24),
        (0.88, base_y + 3.22, 0.32),  # hand pressed firmly on left belt/hip
    ]
    add_tube(bm, left_arm_pts, [0.30, 0.28, 0.25, 0.21, 0.17], 0, uv, n=20)
    add_ellipsoid(bm, 0.86, base_y + 3.22, 0.35, 0.18, 0.16, 0.18, 1, uv, 14, 10)

    # RIGHT ARM (-X): Reaching outward & up to clasp tall vertical Great Sword (장검)!
    right_arm_pts = [
        (-0.98, base_y + 4.44, 0.04),
        (-1.28, base_y + 3.92, 0.12),
        (-1.35, base_y + 3.68, 0.28),
        (-1.24, base_y + 4.04, 0.56),
        (-1.12, base_y + 4.42, 0.72),  # raised gripping chest/shoulder height!
    ]
    add_tube(bm, right_arm_pts, [0.30, 0.27, 0.24, 0.22, 0.18], 0, uv, n=20)
    add_ellipsoid(bm, -1.12, base_y + 4.45, 0.75, 0.18, 0.20, 0.18, 1, uv, 14, 10)

    # Long Two-Handed Great Sword (resting at plinth -0.82, rising past head/cheek at -1.19!)
    sword_pts = [
        (-0.84, base_y + 0.06, 0.72),
        (-0.96, base_y + 1.80, 0.74),
        (-1.08, base_y + 3.60, 0.75),
        (-1.13, base_y + 4.45, 0.75),  # grip point
        (-1.18, base_y + 5.25, 0.74),
        (-1.21, base_y + 5.72, 0.73),  # tall towering scabbard hilt/pommel!
    ]
    add_tube(bm, sword_pts, [0.065, 0.085, 0.095, 0.105, 0.092, 0.075], 0, uv, n=16)
    add_ellipsoid(bm, -1.15, base_y + 4.65, 0.75, 0.22, 0.06, 0.16, 1, uv, 14, 8)  # cross-guard tsuba
    add_ellipsoid(bm, -1.21, base_y + 5.74, 0.73, 0.11, 0.07, 0.11, 1, uv, 12, 8)  # pommel cap
    # Dangling scabbard cord loop visible in crop_yi_statue.jpg
    add_tube(bm, [(-1.08, base_y + 3.90, 0.75), (-1.34, base_y + 2.95, 0.68), (-0.98, base_y + 2.05, 0.74)],
             0.032, 0, uv, n=8)

    # Dignified Face, Neck & Cheek Armor Guards, Flowing Beard & Trident Finial Helmet (y = base + 5.0 .. 7.0m)
    # Sculpted neck + stern gaze slightly turned left/down (-6 deg)
    yaw = 0.08
    sy, cy_r = math.sin(yaw), math.cos(yaw)
    def hx(lx, lz):
        return (lx * cy_r + lz * sy, lz * cy_r - lx * sy)

    # Head core
    add_ellipsoid(bm, 0.03, base_y + 5.54, 0.05, 0.42, 0.50, 0.44, 0, uv, 28, 18)
    # Cheekbones, brow ridge, resolute nose & jaw
    nx, nz = hx(0.0, 0.48)
    add_ellipsoid(bm, nx, base_y + 5.52, nz, 0.09, 0.18, 0.11, 1, uv, 12, 10)
    for s in (-1, 1):
        ex, ez = hx(s * 0.16, 0.42)
        add_ellipsoid(bm, ex, base_y + 5.65, ez, 0.13, 0.055, 0.08, 1, uv, 10, 8)
        cx_k, cz_k = hx(s * 0.22, 0.36)
        add_ellipsoid(bm, cx_k, base_y + 5.46, cz_k, 0.13, 0.11, 0.10, 0, uv, 10, 8)
    # Pointed flowing long beard draped down collar
    bx, bz = hx(0.0, 0.42)
    add_tube(bm, [(bx, base_y + 5.34, bz), (bx, base_y + 5.05, bz + 0.04), (bx, base_y + 4.72, bz + 0.02)],
             [0.18, 0.14, 0.04], 1, uv, n=14)

    # Joseon Commander Helmet (투구) + sweeping wide cheek/neck flaps + trident finial
    helm_prof = [
        (base_y + 5.75, 0.49, 0.51, 0.0, 0.0),
        (base_y + 5.96, 0.46, 0.48, 0.0, 0.0),
        (base_y + 6.22, 0.35, 0.37, 0.0, 0.0),
        (base_y + 6.42, 0.18, 0.19, 0.0, 0.0),
        (base_y + 6.50, 0.06, 0.06, 0.0, 0.0),
    ]
    add_loft(bm, helm_prof, 0, uv, n=48, power=0.95)
    # Sweeping helmet brim & triangular flaring ear/neck-guards
    add_ellipsoid(bm, 0.0, base_y + 5.78, 0.16, 0.55, 0.06, 0.48, 1, uv, 28, 8)
    for s in (-1, 1):
        add_tube(bm, [
            (s * 0.46, base_y + 5.76, -0.05),
            (s * 0.56, base_y + 5.32, -0.10),
            (s * 0.70, base_y + 4.86, -0.12),
        ], [0.15, 0.21, 0.25], 0, uv, n=14)
    # Trident helmet crest spire (y = base + 6.50 .. 7.00m)
    add_tube(bm, [(0.0, base_y + 6.46, 0.0), (0.0, base_y + 6.72, 0.0), (0.0, base_y + 6.98, 0.0)],
             [0.09, 0.045, 0.02], 1, uv, n=10)
    for sp in (-0.11, 0.11):
        add_tube(bm, [(0.0, base_y + 6.68, 0.0), (sp, base_y + 6.82, 0.0), (sp * 1.15, base_y + 6.93, 0.0)],
                 [0.035, 0.025, 0.015], 1, uv, n=8)

    bm.normal_update()
    return bm
