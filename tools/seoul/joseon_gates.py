import bpy
import bmesh
import math

def make_gate_materials():
    def _mat(name, col, met=0.0, rough=0.5, em=None, em_s=0.0):
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        b = m.node_tree.nodes.get("Principled BSDF")
        b.inputs["Base Color"].default_value = (*col, 1.0)
        b.inputs["Metallic"].default_value = met
        b.inputs["Roughness"].default_value = rough
        if em is not None and "Emission Color" in b.inputs:
            b.inputs["Emission Color"].default_value = (*em, 1.0)
            b.inputs["Emission Strength"].default_value = em_s
        return m

    return [
        # 0: GateStone (light granite plinths, voussoirs, steps)
        _mat("GateStone", (0.81, 0.79, 0.74), 0.04, 0.68),
        # 1: GateFortress (rusticated fortress masonry & wing walls)
        _mat("GateFortress", (0.56, 0.54, 0.49), 0.03, 0.82),
        # 2: GateDancheongRed (vermilion lacquered pillars & walls)
        _mat("GateDancheongRed", (0.68, 0.12, 0.10), 0.05, 0.52),
        # 3: GateDancheongGrn (jade green & teal dancheong gongpo brackets)
        _mat("GateDancheongGrn", (0.11, 0.46, 0.36), 0.08, 0.48),
        # 4: GateGiwa (deep charcoal-slate glazed giwa roof tiles)
        _mat("GateGiwa", (0.14, 0.16, 0.21), 0.18, 0.44),
        # 5: GateGold (golden dragon finials, plaque borders, royal studs)
        _mat("GateGold", (0.93, 0.73, 0.20), 0.86, 0.22),
        # 6: HanjiWhite (illuminated traditional lattice transoms & sign backdrop)
        _mat("HanjiWhite", (0.93, 0.90, 0.82), 0.0, 0.72),
        # 7: DarkSteel (vault tunnel depth, sign lacquer board, iron doors)
        _mat("GateDarkLacquer", (0.07, 0.08, 0.11), 0.35, 0.35),
        # 8: NeonGateUplight (warm golden royal night floodlight bars)
        _mat("NeonGateUplight", (1.0, 0.84, 0.45), 0.1, 0.20, (1.0, 0.80, 0.38), 1.4),
        # 9: NeonCyanAccent (optional cool architectural accent)
        _mat("NeonGateGoldGlow", (1.0, 0.76, 0.28), 0.2, 0.25, (1.0, 0.72, 0.22), 1.2),
    ]

def add_ornate_joseon_gate(
    bm, cx, cy, gz, w=38.0, d=18.0, h_base=8.2, yaw=0.0,
    is_dongdaemun=False, vertical_plaque=True, wing_walls=True
):
    """
    Build an ornate two-tier Joseon Royal Gate (Sungnyemun / Heunginjimun) in local coordinates
    (x along gate width, y along gate pass-through direction, z up) then rotate by yaw around (cx, cy).
    """
    ca, sa = math.cos(yaw), math.sin(yaw)

    def to_world(lx, ly, lz):
        return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca, gz + lz)

    def add_lbox(lx, ly, lz0, sx, sy, sz, mat_idx, tilt_x=0.0, tilt_y=0.0, tilt_z=0.0):
        hx, hy = sx * 0.5, sy * 0.5
        corners = [
            (-hx, -hy, 0.0), (hx, -hy, 0.0), (hx, hy, 0.0), (-hx, hy, 0.0),
            (-hx, -hy, sz), (hx, -hy, sz), (hx, hy, sz), (-hx, hy, sz),
        ]
        crx, srx = math.cos(tilt_x), math.sin(tilt_x)
        cry, sry = math.cos(tilt_y), math.sin(tilt_y)
        crz, srz = math.cos(tilt_z), math.sin(tilt_z)
        vs = []
        for x, y, z in corners:
            zc = z - sz * 0.5
            y1, z1 = y * crx - zc * srx, y * srx + zc * crx
            x2, z2 = x * cry + z1 * sry, -x * sry + z1 * cry
            x3, y3 = x2 * crz - y1 * srz, x2 * srz + y1 * crz
            vs.append(bm.verts.new(to_world(lx + x3, ly + y3, lz0 + sz * 0.5 + z2)))
        for fvs in (
            (vs[4], vs[5], vs[6], vs[7]),
            (vs[3], vs[2], vs[1], vs[0]),
            (vs[0], vs[1], vs[5], vs[4]),
            (vs[1], vs[2], vs[6], vs[5]),
            (vs[2], vs[3], vs[7], vs[6]),
            (vs[3], vs[0], vs[4], vs[7]),
        ):
            f = bm.faces.new(fvs)
            f.material_index = mat_idx

    def add_lcyl(lx, ly, lz0, r1, r2, h, segs, mat_idx):
        bot_v = []
        top_v = []
        for k in range(segs):
            ang = (k / segs) * math.pi * 2.0
            ca_k, sa_k = math.cos(ang), math.sin(ang)
            bot_v.append(bm.verts.new(to_world(lx + ca_k * r1, ly + sa_k * r1, lz0)))
            top_v.append(bm.verts.new(to_world(lx + ca_k * r2, ly + sa_k * r2, lz0 + h)))
        for fvs in (top_v, list(reversed(bot_v))):
            f = bm.faces.new(fvs)
            f.material_index = mat_idx
        for k in range(segs):
            nk = (k + 1) % segs
            f = bm.faces.new((bot_v[k], bot_v[nk], top_v[nk], top_v[k]))
            f.material_index = mat_idx

    def add_lfrustum(lx, ly, lz0, bw, bd, tw, td, h, mat_idx):
        bpts = [(-bw * 0.5, -bd * 0.5), (bw * 0.5, -bd * 0.5), (bw * 0.5, bd * 0.5), (-bw * 0.5, bd * 0.5)]
        tpts = [(-tw * 0.5, -td * 0.5), (tw * 0.5, -td * 0.5), (tw * 0.5, td * 0.5), (-tw * 0.5, td * 0.5)]
        bv = [bm.verts.new(to_world(lx + px, ly + py, lz0)) for px, py in bpts]
        tv = [bm.verts.new(to_world(lx + px, ly + py, lz0 + h)) for px, py in tpts]
        for fvs in (tv, list(reversed(bv))):
            f = bm.faces.new(fvs)
            f.material_index = mat_idx
        for k in range(4):
            nk = (k + 1) % 4
            f = bm.faces.new((bv[k], bv[nk], tv[nk], tv[k]))
            f.material_index = mat_idx

    # -------------------------------------------------------------------------
    # 1. Monumental Granite Seokchuk Base + Vaulted Hongyemun Arched Tunnel
    # -------------------------------------------------------------------------
    arch_hw = 3.2  # Half-width of central arched opening
    arch_h = h_base * 0.72
    pier_w = (w - arch_hw * 2.0) * 0.5
    # Left & Right masonry stone piers flanking the Hongyemun tunnel
    for side in (-1, 1):
        px = side * (arch_hw + pier_w * 0.5)
        add_lbox(px, 0.0, -1.0, pier_w, d, h_base + 1.0, 1)
        # Beveled lower granite plinth molding & upper fortress cornice
        add_lbox(px, 0.0, -0.5, pier_w + 1.0, d + 1.2, 1.4, 0)
        add_lbox(px, 0.0, h_base - 0.65, pier_w + 0.6, d + 0.8, 0.65, 0)
    # Upper stone masonry wall spanning over the arch
    add_lbox(0.0, 0.0, arch_h, arch_hw * 2.0 + 0.2, d, h_base - arch_h, 1)
    add_lbox(0.0, 0.0, h_base - 0.65, arch_hw * 2.0 + 0.4, d + 0.8, 0.65, 0)
    # Dark cobblestone royal floor through archway & dark inner vault shadow walls
    add_lbox(0.0, 0.0, -0.1, arch_hw * 2.0 + 1.0, d + 4.0, 0.25, 0)
    add_lbox(0.0, 0.0, arch_h - 0.85, arch_hw * 2.0 - 0.2, d - 0.4, 0.9, 7)
    # Radial Granite Voussoirs (11-stone Hongye arch ring on both Front -y & Rear +y faces)
    for face_y in (-d * 0.5 - 0.12, d * 0.5 + 0.12):
        for k in range(11):
            ang = math.pi * (0.08 + 0.84 * (k / 10.0))
            ax = math.cos(ang) * (arch_hw + 0.45)
            az = (arch_h - arch_hw) + math.sin(ang) * (arch_hw + 0.45)
            if az > 1.2:
                add_lbox(ax, face_y, az - 0.45, 0.95, 0.75, 1.05, 0, tilt_y=-(ang - math.pi * 0.5))
    # Iron-studded twin gatehouse doors set inside vault shadow + warm archway glow
    add_lbox(0.0, 0.0, 0.15, arch_hw * 1.4, 0.5, 0.25, 8)
    # White granite Yeojang crenellated parapet along front & rear top of stone deck
    merlon_n = max(6, int(w // 4.2))
    for fy in (-d * 0.46, d * 0.46):
        for mi in range(merlon_n):
            mx = -w * 0.44 + (w * 0.88) * (mi / max(1, merlon_n - 1))
            add_lbox(mx, fy, h_base, 2.2, 0.9, 1.35, 0)
            add_lbox(mx, fy, h_base + 1.35, 2.4, 1.05, 0.25, 4)

    # Night architectural floodlight strips ringing the masonry base
    for fy in (-d * 0.55, d * 0.55):
        add_lbox(0.0, fy, 0.05, w * 0.92, 0.45, 0.28, 8)

    # -------------------------------------------------------------------------
    # 2. Ornate 2-Tier Dapo (다포) Dancheong Timber Pavilion + Royal Plaque
    # -------------------------------------------------------------------------
    def add_pavilion_tier(z0, bw, bd, bh, is_upper=False):
        # White granite terrace floor slab
        add_lbox(0.0, 0.0, z0, bw + 1.8, bd + 1.8, 0.45, 0)
        # Main red timber structure + illuminated Hanji lattice doors/transoms
        add_lbox(0.0, 0.0, z0 + 0.45, bw * 0.88, bd * 0.82, bh - 0.8, 6)
        add_lbox(0.0, 0.0, z0 + 0.45, bw * 0.90, bd * 0.84, bh * 0.36, 2)  # Lower red wall wainscoting
        # Wooden red columns on carved granite juchutdol plinths around perimeter
        nx_col = 6 if not is_upper else 5
        ny_col = 3
        for ix in range(nx_col):
            cx_l = -bw * 0.45 + (bw * 0.90) * (ix / (nx_col - 1))
            for iy in range(ny_col):
                if 0 < ix < nx_col - 1 and 0 < iy < ny_col - 1:
                    continue
                cy_l = -bd * 0.42 + (bd * 0.84) * (iy / (ny_col - 1))
                add_lbox(cx_l, cy_l, z0 + 0.42, 0.95, 0.95, 0.40, 0)  # Granite plinth
                add_lcyl(cx_l, cy_l, z0 + 0.80, 0.34, 0.30, bh - 0.8, 10, 2)  # Vermilion column
        # Intricate multi-layered Dapo Gongpo (green/gold/red) bracket bands beneath eaves!
        add_lbox(0.0, 0.0, z0 + bh - 0.75, bw * 0.96, bd * 0.90, 0.50, 3)  # Green dancheong lintel
        add_lbox(0.0, 0.0, z0 + bh - 0.35, bw * 1.04, bd * 0.98, 0.42, 3)  # Stepping gongpo overhang
        add_lbox(0.0, 0.0, z0 + bh + 0.05, bw * 1.08, bd * 1.02, 0.25, 5)  # Gold-trimmed bracket frieze
        # Individual projecting gongpo bracket corbels along front & back
        b_cnt = 10 if not is_upper else 8
        for bi in range(b_cnt):
            bx = -bw * 0.46 + (bw * 0.92) * (bi / (b_cnt - 1))
            for by_s in (-bd * 0.49, bd * 0.49):
                add_lbox(bx, by_s, z0 + bh - 0.55, 0.65, 1.15, 0.75, 3)
                add_lbox(bx, by_s, z0 + bh - 0.15, 0.50, 1.35, 0.22, 2)
        # Warm night uplight nested under the Dancheong bracket overhang
        for by_s in (-bd * 0.46, bd * 0.46):
            add_lbox(0.0, by_s, z0 + 0.50, bw * 0.86, 0.25, 0.22, 8)

    def add_curved_paljak_roof(z0, rw, rd, rh):
        # Sweeping concave 2-stage sloping roof skirt + upturned Cheoma corners + ridges + Japsang + Gold Finials!
        add_lfrustum(0.0, 0.0, z0, rw * 1.06, rd * 1.06, rw * 0.84, rd * 0.80, rh * 0.48, 4)
        add_lfrustum(0.0, 0.0, z0 + rh * 0.46, rw * 0.84, rd * 0.80, rw * 0.64, rd * 0.16, rh * 0.54, 4)
        # Upturned graceful winged Cheoma corner eaves on all 4 corners!
        for sx in (-1, 1):
            for sy in (-1, 1):
                add_lbox(
                    sx * rw * 0.50, sy * rd * 0.50, z0 + 0.25,
                    4.2, 4.2, 0.65, 4,
                    tilt_x=sy * -0.22, tilt_y=sx * 0.22
                )
                # Diagonal hip ridge beam ("추녀마루") + 4 miniature terracotta Japsang guardians!
                for ji in range(4):
                    t_j = 0.28 + ji * 0.16
                    jx = sx * (rw * 0.34 + (rw * 0.18) * t_j)
                    jy = sy * (rd * 0.12 + (rd * 0.38) * t_j)
                    jz = z0 + rh * (0.95 - t_j * 0.72)
                    add_lbox(jx, jy, jz, 0.45, 0.45, 0.55, 5 if ji == 0 else 4)
        # Heavy carved Yongmaru main ridge beam + Golden Yongdu / Chimi dragon finials!
        add_lbox(0.0, 0.0, z0 + rh * 0.96, rw * 0.65, 1.5, 1.05, 4)
        add_lbox(0.0, 0.0, z0 + rh * 0.96 + 1.02, rw * 0.63, 0.75, 0.32, 0)
        for end_x in (-rw * 0.32, rw * 0.32):
            add_lbox(end_x, 0.0, z0 + rh * 0.96 + 0.85, 1.35, 1.35, 1.65, 5)
            add_lbox(end_x, 0.0, z0 + rh * 0.96 + 2.45, 0.55, 0.55, 0.75, 5)

    # Tier 1 Pavilion + Sweeping Roof
    t1_z = h_base
    t1_w, t1_d, t1_h = w * 0.76, d * 0.68, 4.8
    add_pavilion_tier(t1_z, t1_w, t1_d, t1_h, is_upper=False)
    add_curved_paljak_roof(t1_z + t1_h + 0.15, w * 0.98, d * 0.96, 3.3)

    # Tier 2 Upper Pavilion + Sweeping Crown Roof
    t2_z = t1_z + t1_h + 2.35
    t2_w, t2_d, t2_h = w * 0.58, d * 0.52, 4.1
    add_pavilion_tier(t2_z, t2_w, t2_d, t2_h, is_upper=True)
    add_curved_paljak_roof(t2_z + t2_h + 0.15, w * 0.84, d * 0.82, 3.6)

    # Royal Gold-Framed Black-Lacquer Signboard Plaque (현판) on Tier 2 Front & Back
    plaque_y = -t2_d * 0.54
    plaque_y_back = t2_d * 0.54
    if vertical_plaque:
        # Sungnyemun iconic vertical plaque ("숭 례 문")
        for py in (plaque_y, plaque_y_back):
            add_lbox(0.0, py, t2_z + 1.1, 1.9, 0.36, 3.1, 5)  # Gold frame
            add_lbox(0.0, py + (0.08 if py > 0 else -0.08), t2_z + 1.3, 1.35, 0.25, 2.7, 7)  # Black lacquer
            for ch_i in range(3):
                add_lbox(0.0, py + (0.14 if py > 0 else -0.14), t2_z + 1.55 + ch_i * 0.78, 0.65, 0.16, 0.55, 5)
    else:
        # Heunginjimun iconic horizontal plaque ("흥 인 지 문")
        for py in (plaque_y, plaque_y_back):
            add_lbox(0.0, py, t2_z + 2.2, 4.6, 0.36, 1.6, 5)
            add_lbox(0.0, py + (0.08 if py > 0 else -0.08), t2_z + 2.38, 4.1, 0.25, 1.2, 7)
            for ch_i in range(4):
                add_lbox(-1.2 + ch_i * 0.8, py + (0.14 if py > 0 else -0.14), t2_z + 2.65, 0.52, 0.16, 0.65, 5)

    # -------------------------------------------------------------------------
    # 3. Dongdaemun Semi-Circular Ongseong OR Sungnyemun Fortress Wing Walls
    # -------------------------------------------------------------------------
    if is_dongdaemun:
        # Iconic Half-Moon Ongseong wrapping around Front (-y_local) or +y_local?
        # Look at Heunginjimun OSM geometry: center ~(1885, 2220), Ongseong bows toward +X (East),
        # and we pass yaw so -y_local (or +y_local) faces East! Let's orient Ongseong on +y_local side!
        ong_r_out = w * 0.48
        ong_r_in = ong_r_out - 3.6
        ong_h = h_base * 0.86
        seg_n = 16
        # Horseshoe crescent from angle -0.05 rad around +pi to +pi (leave NE entrance arch gap between k=3..4!)
        for k in range(seg_n):
            if k in (3, 4):
                # Outer Ongseong gateway portal opening on NE corner
                ang = math.pi * ((k + 0.5) / seg_n)
                ox = -math.cos(ang) * (ong_r_out - 1.8)
                oy = math.sin(ang) * (ong_r_out - 1.8) + d * 0.25
                add_lbox(ox, oy, -0.2, 4.8, 0.3, 0.25, 0, tilt_z=ang)
                continue
            ang = math.pi * ((k + 0.5) / seg_n)
            ox = -math.cos(ang) * (ong_r_out - 1.8)
            oy = math.sin(ang) * (ong_r_out - 1.8) + d * 0.25
            seg_len = (math.pi * ong_r_out / seg_n) * 1.15
            add_lbox(ox, oy, -0.6, seg_len, 3.6, ong_h + 0.6, 1, tilt_z=ang)
            add_lbox(ox, oy, ong_h, seg_len * 0.72, 0.9, 1.35, 0, tilt_z=ang)
            add_lbox(ox, oy, ong_h + 1.35, seg_len * 0.76, 1.05, 0.25, 4, tilt_z=ang)
            if k % 2 == 0:
                ox_lit = -math.cos(ang) * (ong_r_out + 0.3)
                oy_lit = math.sin(ang) * (ong_r_out + 0.3) + d * 0.25
                add_lbox(ox_lit, oy_lit, 0.05, seg_len * 0.8, 0.35, 0.22, 8, tilt_z=ang)
        # Paved outer courtyard inside the semi-circular Ongseong
        add_lcyl(0.0, d * 0.25, -0.15, ong_r_in + 1.0, ong_r_in + 1.0, 0.22, 18, 0)

    if wing_walls:
        # Flanking Hanyang City Fortress Walls with crenellated merlons & night uplight strips
        wing_len = 34.0 if not is_dongdaemun else 24.0
        for side in (-1, 1):
            wx = side * (w * 0.5 + wing_len * 0.5)
            add_lbox(wx, 0.0, -0.8, wing_len, 4.2, h_base * 0.76 + 0.8, 1)
            add_lbox(wx, 0.0, 0.05, wing_len * 0.9, 4.8, 0.22, 8)  # Wall night uplight
            m_cnt = max(4, int(wing_len // 4.5))
            for m in range(m_cnt):
                mx = side * (w * 0.5 + 2.8 + m * ((wing_len - 4.0) / max(1, m_cnt - 1)))
                add_lbox(mx, 0.0, h_base * 0.76, 2.8, 1.2, 1.4, 0)
                add_lbox(mx, 0.0, h_base * 0.76 + 1.4, 3.0, 1.35, 0.28, 4)
