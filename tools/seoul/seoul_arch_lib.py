import bpy
import bmesh
import math
import numpy as np


def make_mat(name, base_color, metallic=0.0, roughness=0.5, emission=None, emission_strength=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def _img_to_mat(name, arr_rgb, metallic=0.15, roughness=0.5, coat=0.0):
    """Packs a (H, W, 3) float32 [0..1] NumPy array into a Blender GLTF Principled BSDF image material."""
    h, w, _ = arr_rgb.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(arr_rgb, 0.0, 1.0)
    img = bpy.data.images.new(name + "_Tex", width=w, height=h)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def _curtain_wall_tex(wall_rgb, glass_top_rgb, glass_bot_rgb, spandrel_rgb, cols=8, rows=8, pier_w=4, sp_h=10, glass_stripe=False):
    w, h = 512, 512
    cw, ch = w // cols, h // rows
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    row = y // ch
    col = x // cw
    ry = y % ch
    rx = x % cw

    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :] = wall_rgb

    # Recessed spandrel floor divider band
    sp_mask = (ry < sp_h) | (ry >= ch - 4)
    arr[sp_mask] = spandrel_rgb

    # Glass pane gradient (sky reflection top-to-bottom within each window)
    win_y = (ry >= sp_h + 2) & (ry < ch - 6)
    win_x = (rx >= pier_w) & (rx < cw - pier_w)
    win_mask = win_y & win_x
    t_pane = np.clip((ry - (sp_h + 2)) / max(1.0, (ch - sp_h - 8)), 0.0, 1.0)
    # Faint curtain-wall variation across adjacent panes
    pane_shift = 0.04 * np.sin(row * 2.1 + col * 3.7)
    for c_i in range(3):
        grad_c = glass_bot_rgb[c_i] * (1.0 - t_pane) + glass_top_rgb[c_i] * t_pane + pane_shift
        arr[:, :, c_i] = np.where(win_mask, grad_c, arr[:, :, c_i])

    # Crisp thin vertical central mullion inside wide panes
    if cw >= 48:
        mul_mask = win_y & (np.abs(rx - cw // 2) <= 1)
        arr[mul_mask] = (wall_rgb[0] * 0.72, wall_rgb[1] * 0.72, wall_rgb[2] * 0.72)

    if glass_stripe:
        stripe = (ry >= sp_h + 1) & (ry <= sp_h + 3)
        arr[stripe] = (min(1.0, wall_rgb[0] * 1.18), min(1.0, wall_rgb[1] * 1.18), min(1.0, wall_rgb[2] * 1.18))
    return arr


def _korean_apt_tex():
    """High-rise Korean apartment complex: light concrete flanks, wide sliding veranda glazing, railings & floor ledges."""
    w, h = 512, 512
    cols, rows = 4, 8
    cw, ch = w // cols, h // rows
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    rx = x % cw
    ry = y % ch

    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :] = (0.86, 0.87, 0.88)  # Crisp bright concrete exterior

    # Vertical concrete shear-wall pillars flanking balcony bays
    bal_x = (rx >= 14) & (rx < cw - 14)
    # Recessed ceiling shadow under upper slab & dark glass veranda
    slab_ledge = (ry < 7) | (ry >= ch - 4)
    arr[slab_ledge] = (0.64, 0.66, 0.69)

    veranda_glass = bal_x & (ry >= 22) & (ry < ch - 6)
    arr[veranda_glass] = (0.16, 0.22, 0.29)
    # Balcony railing & concrete parapet wall on lower half of floor
    railing_wall = bal_x & (ry >= 7) & (ry < 22)
    arr[railing_wall] = (0.76, 0.78, 0.81)
    rail_bar = bal_x & ((ry == 20) | (ry == 21) | ((ry >= 9) & (ry <= 18) & ((rx % 8) == 0)))
    arr[rail_bar] = (0.34, 0.37, 0.42)
    # Center sliding-door frame
    mid_div = veranda_glass & (np.abs(rx - cw // 2) <= 1)
    arr[mid_div] = (0.45, 0.48, 0.52)
    return arr


def _brick_villa_tex():
    """Korean running-bond red/ochre brick facade with framed residential windows."""
    w, h = 512, 512
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    row_b = y // 8
    rx_b = (x + (row_b % 2) * 12) % 24
    ry_b = y % 8

    arr = np.empty((h, w, 3), dtype=np.float32)
    brick_jitter = 0.045 * np.sin((row_b * 7.3 + (x // 24) * 13.1))
    arr[:, :, 0] = 0.54 + brick_jitter
    arr[:, :, 1] = 0.30 + brick_jitter * 0.6
    arr[:, :, 2] = 0.23 + brick_jitter * 0.4
    mortar = (ry_b == 0) | (rx_b == 0)
    arr[mortar] = (0.64, 0.60, 0.55)

    # 6x4 clean white-framed casement windows
    cw, ch = w // 6, h // 4
    rx, ry = x % cw, y % ch
    win_frame = (rx >= 14) & (rx < cw - 14) & (ry >= 22) & (ry < ch - 22)
    arr[win_frame] = (0.80, 0.80, 0.78)
    win_pane = (rx >= 18) & (rx < cw - 18) & (ry >= 26) & (ry < ch - 26)
    arr[win_pane] = (0.14, 0.19, 0.26)
    mull = win_pane & (np.abs(rx - cw // 2) <= 1)
    arr[mull] = (0.76, 0.76, 0.74)
    return arr


def _retail_ground_tex():
    """Korean street-level ground floor: wide glass storefronts + stone piers + colorful shop signboard strip."""
    w, h = 512, 512
    cols = 4
    cw = w // cols
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    col = x // cw
    rx = x % cw

    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :] = (0.68, 0.66, 0.62)  # Granite pier framing

    # Wide plate-glass showcase windows (lower 65%)
    shop_x = (rx >= 8) & (rx < cw - 8)
    glass_y = (y >= 24) & (y < 340)
    glass_mask = shop_x & glass_y
    arr[glass_mask] = (0.28, 0.31, 0.36)
    # Warm indoor shop interior sheen band
    warm_in = shop_x & (y >= 50) & (y < 290)
    arr[warm_in] = (0.44, 0.40, 0.34)
    # Dark door/window mullions
    mull = glass_mask & ((rx % 38 <= 1) | (y == 339))
    arr[mull] = (0.14, 0.15, 0.18)

    # Upper Korean commercial signboard fascia strip (y = 355..445)
    sign_colors = [
        (0.14, 0.26, 0.44),  # Deep navy signboard
        (0.56, 0.20, 0.18),  # Warm cafe/restaurant sign
        (0.16, 0.38, 0.28),  # Pharmacy / mart green
        (0.24, 0.25, 0.29),  # Modern boutique slate
    ]
    sign_y = (y >= 355) & (y < 445) & (rx >= 6) & (rx < cw - 6)
    for c_idx, sc in enumerate(sign_colors):
        m = sign_y & (col == c_idx)
        arr[m] = sc
        # Crisp bright lettering blocks on signboard
        letters = m & (y >= 384) & (y < 416) & ((rx % 18) >= 4) & ((rx % 18) <= 13) & (rx >= 20) & (rx < cw - 20)
        arr[letters] = (0.94, 0.93, 0.88)
    return arr


def _hanok_wall_tex():
    """Traditional Korean Hanok: white-cream plaster wall, dark timber columns, sliding wood lattice doors."""
    w, h = 512, 512
    cols, rows = 4, 2
    cw, ch = w // cols, h // rows
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    rx, ry = x % cw, y % ch

    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :] = (0.86, 0.82, 0.73)  # Traditional warm cream plaster wall

    # Dark timber posts & beams
    beam = (ry < 22) | (ry >= ch - 20) | (rx < 10) | (rx >= cw - 10)
    arr[beam] = (0.24, 0.16, 0.11)
    # Hanji paper lattice window panel
    win = (rx >= 26) & (rx < cw - 26) & (ry >= 45) & (ry < ch - 42)
    arr[win] = (0.91, 0.88, 0.79)
    lat = win & ((rx % 16 < 2) | (ry % 16 < 2))
    arr[lat] = (0.30, 0.20, 0.13)
    return arr


def _hanok_roof_tex():
    """Traditional Korean dark charcoal curved Giwa roof tile ridges."""
    w, h = 512, 512
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    ridge = np.sin(x * (2.0 * math.pi / 16.0)) * 0.045
    tier = ((y % 24) < 3).astype(np.float32) * -0.05
    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :, 0] = 0.17 + ridge + tier
    arr[:, :, 1] = 0.19 + ridge + tier
    arr[:, :, 2] = 0.23 + ridge + tier
    return arr


def _exposed_concrete_tex():
    """Exposed architectural concrete (Beton Brut) with formwork tie holes & tall dark loft windows."""
    w, h = 512, 512
    cols, rows = 4, 4
    cw, ch = w // cols, h // rows
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    rx, ry = x % cw, y % ch
    arr = np.empty((h, w, 3), dtype=np.float32)
    seam = (ry < 4) | (rx < 3)
    noise = 0.025 * np.sin((x // 8) * 1.9 + (y // 8) * 2.7)
    arr[:, :, 0] = 0.62 + noise
    arr[:, :, 1] = 0.62 + noise
    arr[:, :, 2] = 0.61 + noise
    arr[seam] = (0.48, 0.48, 0.47)
    win = (rx >= 16) & (rx < cw - 16) & (ry >= 14) & (ry < ch - 18)
    arr[win] = (0.14, 0.17, 0.22)
    mull = win & ((np.abs(rx - cw // 2) <= 1) | (ry == ch // 2))
    arr[mull] = (0.28, 0.30, 0.34)
    return arr


def _industrial_rib_tex():
    """Corrugated metal R&D / warehouse cladding with upper clerestory ribbon windows."""
    w, h = 512, 512
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    rib = 0.035 * np.sin(x * (2.0 * math.pi / 12.0))
    arr = np.empty((h, w, 3), dtype=np.float32)
    arr[:, :, 0] = 0.46 + rib
    arr[:, :, 1] = 0.49 + rib
    arr[:, :, 2] = 0.54 + rib
    ry = y % 128
    win = (ry >= 84) & (ry < 112) & ((x % 32) >= 3) & ((x % 32) < 29)
    arr[win] = (0.18, 0.25, 0.34)
    band = (ry >= 78) & (ry < 84)
    arr[band] = (0.24, 0.27, 0.31)
    return arr


def create_building_palette():
    # 19 rich Korean architectural materials (indices 0..12 preserve 100% backwards compatibility!)
    return [
        # 0: Steel-Blue Glass Curtain Wall
        _img_to_mat("CityBuildingCyan", _curtain_wall_tex((0.46, 0.52, 0.58), (0.28, 0.50, 0.70), (0.14, 0.30, 0.48), (0.26, 0.32, 0.40), 8, 8, 3, 12, True), metallic=0.68, roughness=0.16, coat=0.45),
        # 1: Deep Obsidian Charcoal Mirror Skyscraper
        _img_to_mat("CityBuildingObsidian", _curtain_wall_tex((0.18, 0.20, 0.24), (0.12, 0.20, 0.30), (0.06, 0.10, 0.16), (0.10, 0.12, 0.16), 8, 8, 3, 10, False), metallic=0.78, roughness=0.12, coat=0.55),
        # 2: Warm Copper-Bronze Pier & Smoked Glass (Seoul Square / Kyobo style)
        _img_to_mat("CityBuildingCopper", _curtain_wall_tex((0.52, 0.30, 0.21), (0.18, 0.19, 0.23), (0.11, 0.12, 0.15), (0.38, 0.22, 0.15), 8, 8, 6, 12, False), metallic=0.34, roughness=0.36),
        # 3: Grand Cream Limestone Civic / Corporate Building (Sejong Center / Govt complex style)
        _img_to_mat("CityBuildingStone", _curtain_wall_tex((0.81, 0.78, 0.71), (0.20, 0.26, 0.33), (0.13, 0.18, 0.24), (0.68, 0.65, 0.58), 8, 6, 8, 16, False), metallic=0.04, roughness=0.72),
        # 4: Korean High-Rise Apartment Slab (Concrete flanks + veranda glazing + railings)
        _img_to_mat("CityBuildingApt", _korean_apt_tex(), metallic=0.06, roughness=0.68),
        # 5: Low/Mid-Rise Red Brick Villa & Neighborhood Building
        _img_to_mat("CityBuildingBrick", _brick_villa_tex(), metallic=0.02, roughness=0.84),
        # 6: Textured Concrete Roof Slate
        make_mat("CityBuildingRoof", (0.26, 0.28, 0.32), 0.08, 0.88),
        # 7: Korean Street-Level Retail Ground Storefront (Show windows + Korean signboard band)
        _img_to_mat("CityBuildingRetailGround", _retail_ground_tex(), metallic=0.22, roughness=0.38),
        # 8: Emerald / Teal Glass Skyscraper (Gangnam / Yeouido curtain wall)
        _img_to_mat("CityBuildingEmerald", _curtain_wall_tex((0.44, 0.54, 0.52), (0.19, 0.45, 0.46), (0.10, 0.28, 0.30), (0.20, 0.34, 0.34), 8, 8, 3, 12, True), metallic=0.68, roughness=0.16, coat=0.45),
        # 9: Titanium Silver Ribbon Grid Skyscraper (Samsung / Lotte / IFC style)
        _img_to_mat("CityBuildingSilverGrid", _curtain_wall_tex((0.72, 0.75, 0.80), (0.22, 0.34, 0.46), (0.12, 0.20, 0.30), (0.58, 0.62, 0.68), 8, 8, 4, 16, True), metallic=0.72, roughness=0.22),
        # 10: Warm Sandstone Horizontal Ribbon Office
        _img_to_mat("CityBuildingSandstone", _curtain_wall_tex((0.68, 0.64, 0.56), (0.18, 0.24, 0.31), (0.12, 0.16, 0.22), (0.58, 0.54, 0.46), 6, 8, 3, 16, False), metallic=0.08, roughness=0.64),
        # 11: Traditional Korean Hanok Plaster & Timber Lattice
        _img_to_mat("CityBuildingHanok", _hanok_wall_tex(), metallic=0.02, roughness=0.82),
        # 12: Traditional Korean Giwa Roof Tiles
        _img_to_mat("CityBuildingHanokRoof", _hanok_roof_tex(), metallic=0.12, roughness=0.58),
        # 13: Terracotta Panel Modern Boutique / Creative Office
        _img_to_mat("CityBuildingTerracotta", _curtain_wall_tex((0.70, 0.43, 0.31), (0.21, 0.26, 0.32), (0.13, 0.17, 0.22), (0.54, 0.32, 0.23), 6, 8, 6, 14, False), metallic=0.08, roughness=0.62),
        # 14: Bright Sky-Blue Low-Iron Glass Curtain Tower
        _img_to_mat("CityBuildingSkyGlass", _curtain_wall_tex((0.64, 0.76, 0.86), (0.36, 0.64, 0.88), (0.18, 0.42, 0.66), (0.50, 0.64, 0.76), 10, 8, 2, 8, True), metallic=0.74, roughness=0.11, coat=0.58),
        # 15: Exposed Architectural Concrete Gallery / Cultural Hub
        _img_to_mat("CityBuildingConcreteMod", _exposed_concrete_tex(), metallic=0.06, roughness=0.76),
        # 16: Champagne-Gold Luxury Reflective Tower
        _img_to_mat("CityBuildingGoldCurtain", _curtain_wall_tex((0.72, 0.62, 0.42), (0.48, 0.39, 0.23), (0.26, 0.21, 0.12), (0.56, 0.46, 0.29), 8, 8, 3, 10, True), metallic=0.82, roughness=0.14, coat=0.50),
        # 17: Crisp White Stucco & Dark Mullion Townhouse / Campus Hall
        _img_to_mat("CityBuildingStucco", _curtain_wall_tex((0.88, 0.87, 0.84), (0.17, 0.22, 0.29), (0.11, 0.14, 0.20), (0.76, 0.75, 0.71), 6, 6, 7, 16, False), metallic=0.02, roughness=0.78),
        # 18: Industrial / R&D Ribbed Metal & Clerestory Facility
        _img_to_mat("CityBuildingIndustrial", _industrial_rib_tex(), metallic=0.45, roughness=0.46),
    ]


def pick_building_mat_index(tags, levels, h, b_count, name=""):
    nm = name.lower()
    if "서울스퀘어" in name or "교보" in name:
        return 2
    if "더플라자" in name or "플라자" in name or ("kt" in nm and "east" in nm):
        return 1
    if "삼성" in name or "포스코" in name or "트레이드" in name or "아셈" in name:
        return 9
    if "정부" in name or "세종문화" in name or "역사박물관" in name or "대사관" in name or "법원" in name or "청사" in name:
        return 3
    if "갤러리" in name or "미술관" in name or "박물관" in name or "아트" in name or "문화" in name:
        return 15 if b_count % 2 == 0 else 3
    if "한옥" in name or tags.get("building") in ("temple", "shrine", "palace", "hanok"):
        return 11
    if any(k in name for k in ("아파트", "래미안", "자이", "힐스테이트", "푸르지오", "아이파크", "롯데캐슬", "타운", "파크리오", "아크로", "디에이치")):
        return (4, 4, 4, 17, 10)[b_count % 5]

    b_type = tags.get("building", "yes")
    if b_type in ("industrial", "warehouse", "factory", "manufacture", "hangar"):
        return 18 if b_count % 3 != 0 else 15
    if h >= 42.0 or levels >= 12:
        return (14, 0, 8, 9, 1, 16, 2, 10)[b_count % 8]
    if b_type in ("commercial", "office", "hotel", "public", "university", "civic", "train_station", "retail") or levels >= 6 or h >= 20.0:
        return (0, 3, 9, 13, 14, 10, 15, 8, 2, 1, 16)[b_count % 11]
    if b_type in ("apartments", "residential") or levels >= 4:
        return (4, 4, 17, 10, 13, 5)[b_count % 6]
    if b_type in ("house", "detached") and h <= 9.0 and b_count % 3 == 0:
        return 11
    return (5, 17, 13, 3, 4, 15, 10)[b_count % 7]


def _add_pitched_roof(bm_bldg, bldg_uv, top_verts, pts_base, cx, cy, z_top, ridge_h, roof_mat_i, overhang=0.55):
    """Creates a clean pitched ridge/pyramid roof with slight overhang eaves."""
    over_pts = [(cx + (p[0] - cx) * (1.0 + overhang / max(3.5, math.hypot(p[0] - cx, p[1] - cy))),
                 cy + (p[1] - cy) * (1.0 + overhang / max(3.5, math.hypot(p[0] - cx, p[1] - cy)))) for p in pts_base]
    eave_v = [bm_bldg.verts.new((p[0], p[1], z_top - 0.15)) for p in over_pts]
    peak_v = bm_bldg.verts.new((cx, cy, z_top + ridge_h))
    n = len(eave_v)
    for k in range(n):
        nk = (k + 1) % n
        try:
            f = bm_bldg.faces.new((eave_v[k], eave_v[nk], peak_v))
            f.material_index = roof_mat_i
            for loop, uv in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (0.5, 0.95)]):
                loop[bldg_uv].uv = uv
        except ValueError:
            pass


def add_extruded_building(bm_bldg, bldg_uv, bm_rooftop, pts_base, cx, cy, cz, h, wall_mat_i, roof_mat_i=6):
    n_pts = len(pts_base)
    has_retail_ground = wall_mat_i in (0, 1, 2, 3, 5, 8, 9, 10, 13, 14, 15, 16, 17) and h >= 12.0
    effective_roof = 12 if wall_mat_i == 11 else roof_mat_i
    seed_h = int(abs(cx * 3.1 + cy * 7.3))
    avg_rad = sum(math.hypot(p[0] - cx, p[1] - cy) for p in pts_base) / max(1, n_pts)
    has_podium_setback = (h >= 44.0 and avg_rad >= 11.0 and wall_mat_i not in (4, 11, 18))

    if has_podium_setback:
        gf_h = 4.5
        pod_h = min(15.5, h * 0.28)
        bot0 = [bm_bldg.verts.new((p[0], p[1], cz - 2.0)) for p in pts_base]
        mid0 = [bm_bldg.verts.new((p[0], p[1], cz + gf_h)) for p in pts_base]
        pod_top = [bm_bldg.verts.new((p[0], p[1], cz + pod_h)) for p in pts_base]
        shaft_pts = [(cx + (p[0] - cx) * 0.82, cy + (p[1] - cy) * 0.82) for p in pts_base]
        sh_bot = [bm_bldg.verts.new((p[0], p[1], cz + pod_h - 0.1)) for p in shaft_pts]
        top = [bm_bldg.verts.new((p[0], p[1], cz + h)) for p in shaft_pts]

        fp = bm_bldg.faces.new(pod_top)
        fp.material_index = roof_mat_i
        for loop in fp.loops:
            loop[bldg_uv].uv = (0.04, 0.04)
        ft = bm_bldg.faces.new(top)
        ft.material_index = effective_roof
        for loop in ft.loops:
            loop[bldg_uv].uv = (0.04, 0.04)

        u_acc = 0.0
        for k in range(n_pts):
            nk = (k + 1) % n_pts
            elen = math.hypot(pts_base[nk][0] - pts_base[k][0], pts_base[nk][1] - pts_base[k][1])
            ug0, ug1 = u_acc / 18.0, (u_acc + elen) / 18.0
            fg = bm_bldg.faces.new((bot0[k], bot0[nk], mid0[nk], mid0[k]))
            fg.material_index = 7
            for loop, uv in zip(fg.loops, [(ug0, 0.0), (ug1, 0.0), (ug1, 1.0), (ug0, 1.0)]):
                loop[bldg_uv].uv = uv
            u0, u1 = u_acc / 24.0, (u_acc + elen) / 24.0
            fpw = bm_bldg.faces.new((mid0[k], mid0[nk], pod_top[nk], pod_top[k]))
            fpw.material_index = wall_mat_i
            for loop, uv in zip(fpw.loops, [(u0, 0.0), (u1, 0.0), (u1, (pod_h - gf_h) / 24.0), (u0, (pod_h - gf_h) / 24.0)]):
                loop[bldg_uv].uv = uv
            elen_s = math.hypot(shaft_pts[nk][0] - shaft_pts[k][0], shaft_pts[nk][1] - shaft_pts[k][1])
            us0, us1 = (u_acc * 0.82) / 24.0, (u_acc * 0.82 + elen_s) / 24.0
            vs1 = (h - pod_h) / 24.0
            fw = bm_bldg.faces.new((sh_bot[k], sh_bot[nk], top[nk], top[k]))
            fw.material_index = wall_mat_i
            for loop, uv in zip(fw.loops, [(us0, 0.0), (us1, 0.0), (us1, vs1), (us0, vs1)]):
                loop[bldg_uv].uv = uv
            u_acc += elen
        pts_crown_src = shaft_pts
    elif has_retail_ground:
        gf_h = 4.2
        bot0 = [bm_bldg.verts.new((p[0], p[1], cz - 2.0)) for p in pts_base]
        mid0 = [bm_bldg.verts.new((p[0], p[1], cz + gf_h)) for p in pts_base]
        top = [bm_bldg.verts.new((p[0], p[1], cz + h)) for p in pts_base]
        f_top = bm_bldg.faces.new(top)
        f_top.material_index = effective_roof
        for loop in f_top.loops:
            loop[bldg_uv].uv = (0.04, 0.04)

        u_acc = 0.0
        for k in range(n_pts):
            nk = (k + 1) % n_pts
            edge_len = math.hypot(pts_base[nk][0] - pts_base[k][0], pts_base[nk][1] - pts_base[k][1])
            ug0, ug1 = u_acc / 18.0, (u_acc + edge_len) / 18.0
            fg = bm_bldg.faces.new((bot0[k], bot0[nk], mid0[nk], mid0[k]))
            fg.material_index = 7
            for loop, uv in zip(fg.loops, [(ug0, 0.0), (ug1, 0.0), (ug1, 1.0), (ug0, 1.0)]):
                loop[bldg_uv].uv = uv

            u0, u1 = u_acc / 24.0, (u_acc + edge_len) / 24.0
            v1 = (h - gf_h) / 24.0
            fw = bm_bldg.faces.new((mid0[k], mid0[nk], top[nk], top[k]))
            fw.material_index = wall_mat_i
            for loop, uv in zip(fw.loops, [(u0, 0.0), (u1, 0.0), (u1, v1), (u0, v1)]):
                loop[bldg_uv].uv = uv
            u_acc += edge_len
        pts_crown_src = pts_base
    else:
        bot = [bm_bldg.verts.new((p[0], p[1], cz - 2.0)) for p in pts_base]
        top = [bm_bldg.verts.new((p[0], p[1], cz + h)) for p in pts_base]
        use_pitched = (wall_mat_i == 11) or (wall_mat_i in (5, 10, 13, 17) and h <= 14.5 and n_pts <= 8 and (seed_h % 2 == 0))
        if not use_pitched:
            f_top = bm_bldg.faces.new(top)
            f_top.material_index = effective_roof
            for loop in f_top.loops:
                loop[bldg_uv].uv = (0.04, 0.04) if effective_roof == 6 else (0.5, 0.5)
        u_acc = 0.0
        tile_m = 16.0 if wall_mat_i == 11 else 24.0
        for k in range(n_pts):
            nk = (k + 1) % n_pts
            edge_len = math.hypot(pts_base[nk][0] - pts_base[k][0], pts_base[nk][1] - pts_base[k][1])
            u0, u1, v1 = u_acc / tile_m, (u_acc + edge_len) / tile_m, (h + 2.0) / tile_m
            u_acc += edge_len
            fw = bm_bldg.faces.new((bot[k], bot[nk], top[nk], top[k]))
            fw.material_index = wall_mat_i
            for loop, uv in zip(fw.loops, [(u0, 0.0), (u1, 0.0), (u1, v1), (u0, v1)]):
                loop[bldg_uv].uv = uv
        if use_pitched:
            ridge_h = min(3.8, max(1.6, avg_rad * 0.30))
            _add_pitched_roof(bm_bldg, bldg_uv, top, pts_base, cx, cy, cz + h, ridge_h, 12 if wall_mat_i in (11, 5) else effective_roof)
        pts_crown_src = pts_base

    # Stepped Architectural Crown, Rooftop Mechanical Penthouse, Parapet & Spires
    if h >= 34.0 and wall_mat_i != 11:
        crown_scale = 0.66 if (seed_h % 2 == 0) else 0.76
        cr_pts = [(cx + (p[0] - cx) * crown_scale, cy + (p[1] - cy) * crown_scale) for p in pts_crown_src]
        cr_h = min(11.5, h * 0.14)
        cb = [bm_bldg.verts.new((p[0], p[1], cz + h - 0.2)) for p in cr_pts]
        ct = [bm_bldg.verts.new((p[0], p[1], cz + h + cr_h)) for p in cr_pts]
        ft = bm_bldg.faces.new(ct)
        ft.material_index = roof_mat_i
        for loop in ft.loops:
            loop[bldg_uv].uv = (0.04, 0.04)
        for k in range(n_pts):
            nk = (k + 1) % n_pts
            fc = bm_bldg.faces.new((cb[k], cb[nk], ct[nk], ct[k]))
            fc.material_index = wall_mat_i
            for loop, uv in zip(fc.loops, [(0.0, 0.0), (0.6, 0.0), (0.6, 0.4), (0.0, 0.4)]):
                loop[bldg_uv].uv = uv
        _bm_box(bm_rooftop, cx, cy, cz + h + cr_h, 4.4, 4.4, 2.8, 0)
        if h >= 68.0:
            _bm_box(bm_rooftop, cx, cy, cz + h + cr_h + 2.8, 0.65, 0.65, min(14.0, h * 0.12), 0)
    elif h >= 12.0 and wall_mat_i != 11 and avg_rad >= 5.0:
        if seed_h % 4 == 0:
            # Stepped penthouse mezzanine cap for richer mid-rise skyline silhouette
            ph_scale = 0.56
            ph_pts = [(cx + (p[0] - cx) * ph_scale, cy + (p[1] - cy) * ph_scale) for p in pts_crown_src]
            ph_h = min(3.8, h * 0.16)
            pb = [bm_bldg.verts.new((p[0], p[1], cz + h - 0.15)) for p in ph_pts]
            pt = [bm_bldg.verts.new((p[0], p[1], cz + h + ph_h)) for p in ph_pts]
            fp_ph = bm_bldg.faces.new(pt)
            fp_ph.material_index = roof_mat_i
            for loop in fp_ph.loops:
                loop[bldg_uv].uv = (0.04, 0.04)
            for k in range(n_pts):
                nk = (k + 1) % n_pts
                fc = bm_bldg.faces.new((pb[k], pb[nk], pt[nk], pt[k]))
                fc.material_index = wall_mat_i
                for loop, uv in zip(fc.loops, [(0.0, 0.0), (0.5, 0.0), (0.5, 0.25), (0.0, 0.25)]):
                    loop[bldg_uv].uv = uv
        _bm_box(bm_rooftop, cx - 1.4, cy, cz + h, 3.0, 2.6, 2.2, 0)
        _bm_box(bm_rooftop, cx + 1.9, cy + 0.7, cz + h, 1.8, 1.7, 1.4, 0)
        if seed_h % 3 == 0:
            _bm_box(bm_rooftop, cx, cy - 2.0, cz + h, 2.2, 1.3, 1.3, 0)


def create_vehicle_palette():
    return [
        make_mat("CarWhite", (0.91, 0.92, 0.94), 0.30, 0.25),
        make_mat("CarSilver", (0.58, 0.62, 0.68), 0.55, 0.24),
        make_mat("CarBlack", (0.12, 0.14, 0.18), 0.45, 0.26),
        make_mat("CarRed", (0.76, 0.16, 0.16), 0.35, 0.28),
        make_mat("CarNavy", (0.14, 0.24, 0.48), 0.40, 0.26),
        make_mat("TourBusGreen", (0.14, 0.58, 0.28), 0.25, 0.34),
        make_mat("TourBusBlue", (0.16, 0.44, 0.80), 0.30, 0.32),
        make_mat("VehicleGlass", (0.12, 0.24, 0.36), 0.80, 0.10),
    ]


def _pt_in_poly(x, y, poly):
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def _bm_box(bm, cx, cy, z0, sx, sy, sz, mat_idx, yaw=0.0):
    hx, hy = sx * 0.5, sy * 0.5
    ca, sa = math.cos(yaw), math.sin(yaw)
    pts = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
    bot = [bm.verts.new((cx + px * ca - py * sa, cy + px * sa + py * ca, z0)) for px, py in pts]
    top = [bm.verts.new((cx + px * ca - py * sa, cy + px * sa + py * ca, z0 + sz)) for px, py in pts]
    for fvs in (top, (bot[3], bot[2], bot[1], bot[0])):
        f = bm.faces.new(fvs)
        f.material_index = mat_idx
    for k in range(4):
        nk = (k + 1) % 4
        f = bm.faces.new((bot[k], bot[nk], top[nk], top[k]))
        f.material_index = mat_idx


def populate_parking_vehicles(bm_lines, bm_veh, poly_xy, elev_z, seed_idx):
    xs = [p[0] for p in poly_xy]
    ys = [p[1] for p in poly_xy]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    w, h = max_x - min_x, max(ys) - min_y
    if w < 6.0 or h < 6.0:
        return 0
    horiz = w >= h
    count = 0
    step_u = 3.4
    step_v = 7.8
    u0, u1 = (min_x + 2.6, max_x - 2.6) if horiz else (min_y + 2.6, max_y - 2.6)
    v0, v1 = (min_y + 3.0, max_y - 3.0) if horiz else (min_x + 3.0, max_x - 3.0)
    u = u0
    row_i = 0
    while u <= u1:
        v = v0
        col_i = 0
        while v <= v1:
            px, py = (u, v) if horiz else (v, u)
            if _pt_in_poly(px, py, poly_xy) and _pt_in_poly(px + 1.4, py + 1.4, poly_xy) and _pt_in_poly(px - 1.4, py - 1.4, poly_xy):
                yaw = math.pi * 0.5 if horiz else 0.0
                _bm_box(bm_lines, px - (1.5 if horiz else 0.0), py - (0.0 if horiz else 1.5), elev_z + 0.04, 0.14, 4.4, 0.06, 0, yaw=yaw)
                slot_hash = (seed_idx * 17 + row_i * 7 + col_i * 13) % 10
                if slot_hash < 7:
                    is_bus = (w > 18.0 and h > 16.0 and row_i == 0 and col_i % 3 == 0)
                    if is_bus:
                        b_mat = 5 if (slot_hash % 2 == 0) else 6
                        _bm_box(bm_veh, px, py, elev_z + 0.25, 8.2, 2.4, 2.5, b_mat, yaw=yaw)
                        _bm_box(bm_veh, px, py, elev_z + 1.45, 7.8, 2.46, 0.95, 7, yaw=yaw)
                    else:
                        c_mat = (seed_idx + row_i + col_i) % 5
                        _bm_box(bm_veh, px, py, elev_z + 0.18, 4.3, 1.85, 0.85, c_mat, yaw=yaw)
                        _bm_box(bm_veh, px - (0.2 if not horiz else 0.0), py - (0.2 if horiz else 0.0), elev_z + 1.0, 2.3, 1.58, 0.58, 7, yaw=yaw)
                    count += 1
            v += step_v
            col_i += 1
        u += step_u
        row_i += 1
    return count


def create_rail_palette():
    return [
        make_mat("RailBallast", (0.24, 0.22, 0.20), 0.04, 0.94),
        make_mat("RailSleeper", (0.31, 0.23, 0.16), 0.02, 0.88),
        make_mat("RailSteel", (0.82, 0.86, 0.92), 0.92, 0.16),
        make_mat("PlatformConcrete", (0.64, 0.65, 0.67), 0.02, 0.82),
        make_mat("PlatformYellowLine", (0.94, 0.76, 0.12), 0.04, 0.55),
        make_mat("PlatformCanopy", (0.76, 0.82, 0.88), 0.65, 0.30),
        make_mat("CatenarySteel", (0.22, 0.26, 0.32), 0.78, 0.34),
    ]


def clip_polyline_to_rect(pts_xy, x_min, x_max, y_min, y_max):
    if len(pts_xy) < 2:
        return []

    def clip_seg(x0, y0, x1, y1):
        dx, dy = x1 - x0, y1 - y0
        t0, t1 = 0.0, 1.0
        for p, q in ((-dx, x0 - x_min), (dx, x_max - x0), (-dy, y0 - y_min), (dy, y_max - y0)):
            if abs(p) < 1e-12:
                if q < 0.0:
                    return None
            else:
                r = q / p
                if p < 0.0:
                    if r > t1:
                        return None
                    if r > t0:
                        t0 = r
                else:
                    if r < t0:
                        return None
                    if r < t1:
                        t1 = r
        return (x0 + t0 * dx, y0 + t0 * dy), (x0 + t1 * dx, y0 + t1 * dy), t0, t1

    pieces = []
    cur = []
    for i in range(len(pts_xy) - 1):
        res = clip_seg(pts_xy[i][0], pts_xy[i][1], pts_xy[i + 1][0], pts_xy[i + 1][1])
        if res is None:
            if len(cur) >= 2:
                pieces.append(cur)
            cur = []
            continue
        p_start, p_end, t0, t1 = res
        if not cur:
            cur = [p_start, p_end]
        else:
            if t0 > 1e-4 or math.hypot(p_start[0] - cur[-1][0], p_start[1] - cur[-1][1]) > 0.05:
                if len(cur) >= 2:
                    pieces.append(cur)
                cur = [p_start, p_end]
            else:
                cur.append(p_end)
        if t1 < 1.0 - 1e-4:
            if len(cur) >= 2:
                pieces.append(cur)
            cur = []
    if len(cur) >= 2:
        pieces.append(cur)
    return pieces


def resample_polyline_2d(pts_xy, max_step=12.0):
    if len(pts_xy) < 2:
        return pts_xy
    out = [pts_xy[0]]
    for i in range(len(pts_xy) - 1):
        x0, y0 = pts_xy[i]
        x1, y1 = pts_xy[i + 1]
        d = math.hypot(x1 - x0, y1 - y0)
        if d > max_step:
            n = int(math.ceil(d / max_step))
            for k in range(1, n):
                t = k / n
                out.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))
        out.append((x1, y1))
    return out


def _extrude_rail_profile(bm, pts_xyz, offset_x, rail_half_w, z_bot, z_top, mat_idx):
    prev_ring = None
    for idx, (x, y, z) in enumerate(pts_xyz):
        dx = (pts_xyz[idx + 1][0] - x) if idx < len(pts_xyz) - 1 else (x - pts_xyz[idx - 1][0])
        dy = (pts_xyz[idx + 1][1] - y) if idx < len(pts_xyz) - 1 else (y - pts_xyz[idx - 1][1])
        ln = math.hypot(dx, dy)
        if ln < 0.05:
            continue
        nx, ny = -dy / ln, dx / ln
        cx, cy = x + nx * offset_x, y + ny * offset_x
        ox, oy = nx * rail_half_w, ny * rail_half_w
        bl = bm.verts.new((cx + ox, cy + oy, z + z_bot))
        br = bm.verts.new((cx - ox, cy - oy, z + z_bot))
        tr = bm.verts.new((cx - ox, cy - oy, z + z_top))
        tl = bm.verts.new((cx + ox, cy + oy, z + z_top))
        ring = (bl, br, tr, tl)
        if prev_ring is not None:
            for a0, a1 in ((3, 2), (0, 3), (2, 1)):
                try:
                    f = bm.faces.new((prev_ring[a0], prev_ring[a1], ring[a1], ring[a0]))
                    f.material_index = mat_idx
                except ValueError:
                    pass
        prev_ring = ring


def add_railway_track(bm_rail, pts_xyz, mat_ballast=0, mat_tie=1, mat_rail=2, include_ballast=True, mat_catenary=6, add_catenary=False):
    if len(pts_xyz) < 2:
        return
    if include_ballast:
        prev_b = None
        for idx, (x, y, z) in enumerate(pts_xyz):
            dx = (pts_xyz[idx + 1][0] - x) if idx < len(pts_xyz) - 1 else (x - pts_xyz[idx - 1][0])
            dy = (pts_xyz[idx + 1][1] - y) if idx < len(pts_xyz) - 1 else (y - pts_xyz[idx - 1][1])
            ln = math.hypot(dx, dy)
            if ln < 0.05:
                continue
            nx, ny = -dy / ln, dx / ln
            bl = bm_rail.verts.new((x + nx * 2.35, y + ny * 2.35, z - 0.72))
            tl = bm_rail.verts.new((x + nx * 1.62, y + ny * 1.62, z + 0.24))
            tr = bm_rail.verts.new((x - nx * 1.62, y - ny * 1.62, z + 0.24))
            br = bm_rail.verts.new((x - nx * 2.35, y - ny * 2.35, z - 0.72))
            ring = (bl, tl, tr, br)
            if prev_b is not None:
                for a0, a1 in ((1, 2), (0, 1), (2, 3)):
                    try:
                        f = bm_rail.faces.new((prev_b[a0], prev_b[a1], ring[a1], ring[a0]))
                        f.material_index = mat_ballast
                    except ValueError:
                        pass
            prev_b = ring

    tie_step = 1.30
    acc = 0.0
    for idx in range(len(pts_xyz) - 1):
        x0, y0, z0 = pts_xyz[idx]
        x1, y1, z1 = pts_xyz[idx + 1]
        dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
        seg_l = math.hypot(dx, dy)
        if seg_l < 0.2:
            continue
        yaw = math.atan2(dy, dx)
        pos = tie_step - acc if acc > 0.01 else 0.0
        while pos <= seg_l:
            t = pos / seg_l
            _bm_box(bm_rail, x0 + dx * t, y0 + dy * t, z0 + dz * t + 0.22, 0.36, 2.58, 0.18, mat_tie, yaw=yaw)
            pos += tie_step
        acc = (acc + seg_l) % tie_step

    for rail_side in (-0.76, 0.76):
        _extrude_rail_profile(bm_rail, pts_xyz, rail_side, 0.10, z_bot=0.38, z_top=0.58, mat_idx=mat_rail)

    if add_catenary:
        pole_step = 58.0
        p_acc = 18.0
        for idx in range(len(pts_xyz) - 1):
            x0, y0, z0 = pts_xyz[idx]
            x1, y1, z1 = pts_xyz[idx + 1]
            dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
            seg_l = math.hypot(dx, dy)
            if seg_l < 0.2:
                continue
            ln = seg_l
            nx, ny = -dy / ln, dx / ln
            yaw = math.atan2(dy, dx)
            pos = pole_step - p_acc if p_acc > 0.01 else 0.0
            while pos <= seg_l:
                t = pos / seg_l
                px, py, pz = x0 + dx * t, y0 + dy * t, z0 + dz * t
                _bm_box(bm_rail, px + nx * 2.15, py + ny * 2.15, pz - 0.15, 0.24, 0.24, 6.4, mat_catenary, yaw=yaw)
                _bm_box(bm_rail, px + nx * 0.65, py + ny * 0.65, pz + 5.85, 0.18, 3.2, 0.18, mat_catenary, yaw=yaw)
                pos += pole_step
            p_acc = (p_acc + seg_l) % pole_step


def add_station_platform(bm_rail, pts_xy, z_ground, add_canopy=False, mat_conc=3, mat_yellow=4, mat_canopy=5):
    if len(pts_xy) < 3:
        return
    try:
        bot = [bm_rail.verts.new((p[0], p[1], z_ground - 0.45)) for p in pts_xy]
        top = [bm_rail.verts.new((p[0], p[1], z_ground + 1.32)) for p in pts_xy]
        f_top = bm_rail.faces.new(top)
        f_top.material_index = mat_conc
        n = len(pts_xy)
        for k in range(n):
            nk = (k + 1) % n
            fw = bm_rail.faces.new((bot[k], bot[nk], top[nk], top[k]))
            fw.material_index = mat_conc
            dx, dy = pts_xy[nk][0] - pts_xy[k][0], pts_xy[nk][1] - pts_xy[k][1]
            elen = math.hypot(dx, dy)
            if elen >= 15.0:
                cx_e = (pts_xy[k][0] + pts_xy[nk][0]) * 0.5
                cy_e = (pts_xy[k][1] + pts_xy[nk][1]) * 0.5
                _bm_box(bm_rail, cx_e, cy_e, z_ground + 1.31, elen - 0.6, 0.36, 0.08, mat_yellow, yaw=math.atan2(dy, dx))
    except ValueError:
        return

    if add_canopy:
        xs = [p[0] for p in pts_xy]
        ys = [p[1] for p in pts_xy]
        w_p, l_p = max(xs) - min(xs), max(ys) - min(ys)
        cx_p, cy_p = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5
        if l_p >= 60.0 and w_p >= 4.0:
            if min(ys) < 405.0:
                y0_c, y1_c = min(ys) + 10.0, min(max(ys) - 10.0, 405.0)
                if y1_c - y0_c >= 40.0:
                    cw = min(11.0, w_p * 0.84)
                    cy_mid = (y0_c + y1_c) * 0.5
                    cl = y1_c - y0_c
                    _bm_box(bm_rail, cx_p, cy_mid, z_ground + 5.6, cw, cl, 0.35, mat_canopy)
                    for py in range(int(y0_c + 18), int(y1_c - 12), 28):
                        _bm_box(bm_rail, cx_p, float(py), z_ground + 1.15, 0.55, 0.55, 4.5, mat_canopy)


ALL_ROAD_WIDTHS = {
    "motorway": 8.2,
    "motorway_link": 5.2,
    "trunk": 7.6,
    "trunk_link": 5.0,
    "primary": 6.6,
    "primary_link": 4.6,
    "secondary": 5.2,
    "secondary_link": 4.0,
    "tertiary": 3.8,
    "tertiary_link": 3.2,
    "residential": 2.8,
    "living_street": 2.6,
    "unclassified": 2.6,
    "service": 2.2,
    "road": 3.0,
}

TRAIL_HIGHWAY_TYPES = {"footway", "pedestrian", "path", "steps", "cycleway", "track"}


def drape_osm_highways(
    tags,
    pts2d,
    x_min,
    x_max,
    y_min,
    y_max,
    safe_z_fn,
    sample_elev_fn,
    water_z,
    add_ribbon_fn,
    bm_roads,
    bm_trails,
    bm_bridges,
    bridge_min_clearance=6.5,
    abutment_z_fn=None,
    approach_pts=None,
):
    """Clips, finely resamples, drapes above lateral wheel slopes, and bridges OSM roads without discontinuities."""
    if "highway" not in tags or tags.get("tunnel") == "yes" or str(tags.get("layer", "0")).startswith("-"):
        return
    hw = tags["highway"]
    is_road_type = hw in ALL_ROAD_WIDTHS
    is_trail_type = hw in TRAIL_HIGHWAY_TYPES
    if not (is_road_type or is_trail_type):
        return
    is_br = tags.get("bridge") in ("yes", "movable", "viaduct")
    segs = clip_polyline_to_rect(pts2d, x_min, x_max, y_min, y_max)

    def _safe_wheel_z(x, y, nx_d, ny_d, half_w, offset):
        z_c = safe_z_fn(x, y)
        z_l = safe_z_fn(x + nx_d * half_w * 0.65, y + ny_d * half_w * 0.65)
        z_r = safe_z_fn(x - nx_d * half_w * 0.65, y - ny_d * half_w * 0.65)
        return max(z_c, z_l, z_r) + offset

    def _abut_end_z(x, y, nx_d, ny_d, half_w, offset):
        if abutment_z_fn is not None:
            az = abutment_z_fn(x, y, is_road_type)
            if az is not None:
                return az
        base = max(safe_z_fn(x, y), sample_elev_fn(x, y))
        if is_road_type:
            return max(_safe_wheel_z(x, y, nx_d, ny_d, half_w, offset), base + offset)
        return base + offset

    def _blend_approach_end(pts_xyz):
        if not approach_pts or len(pts_xyz) < 2:
            return pts_xyz
        endpoints = [(pts_xyz[0][0], pts_xyz[0][1]), (pts_xyz[-1][0], pts_xyz[-1][1])]
        matched = []
        for is_end, (ex, ey) in enumerate(endpoints):
            best = None
            for ax, ay, az_r, az_t in approach_pts:
                d = math.hypot(ex - ax, ey - ay)
                if d <= 2.2:
                    az = az_r if is_road_type else az_t
                    if best is None or d < best[0]:
                        best = (d, ax, ay, az)
            if best is not None:
                matched.append((is_end, best[1], best[2], best[3]))
        if not matched:
            return pts_xyz
        out = [list(p) for p in pts_xyz]
        n_s = len(out)
        # Measure cumulative arc length from the matched end(s) for a smooth 32m ramp
        for is_end, ax, ay, az in matched:
            ramp_len = 32.0
            dist = 0.0
            indices = range(n_s) if is_end == 0 else range(n_s - 1, -1, -1)
            prev_x, prev_y = None, None
            for idx in indices:
                x, y, z = out[idx]
                if prev_x is not None:
                    dist += math.hypot(x - prev_x, y - prev_y)
                prev_x, prev_y = x, y
                if dist > ramp_len:
                    break
                if idx == (0 if is_end == 0 else n_s - 1):
                    out[idx][2] = az
                else:
                    t = max(0.0, 1.0 - dist / ramp_len)
                    w = t * t * (3.0 - 2.0 * t)
                    out[idx][2] = z * (1.0 - w) + az * w
        return [tuple(p) for p in out]

    for seg in segs:
        if len(seg) < 2:
            continue
        seg_r = resample_polyline_2d(seg, 8.5)
        n_s = len(seg_r)
        if is_br:
            half_w = ALL_ROAD_WIDTHS[hw] if is_road_type else 1.65
            offset = 0.36 if is_road_type else 0.30
            dx0, dy0 = seg_r[1][0] - seg_r[0][0], seg_r[1][1] - seg_r[0][1]
            ln0 = math.hypot(dx0, dy0) or 1.0
            dx1, dy1 = seg_r[-1][0] - seg_r[-2][0], seg_r[-1][1] - seg_r[-2][1]
            ln1 = math.hypot(dx1, dy1) or 1.0
            z0 = _abut_end_z(seg_r[0][0], seg_r[0][1], -dy0 / ln0, dx0 / ln0, half_w, offset)
            z1 = _abut_end_z(seg_r[-1][0], seg_r[-1][1], -dy1 / ln1, dx1 / ln1, half_w, offset)
            arch = 0.0
            for idx in range(1, n_s - 1):
                u = idx / (n_s - 1)
                x, y = seg_r[idx]
                z_lin = z0 * (1.0 - u) + z1 * u
                req = max(water_z + bridge_min_clearance, sample_elev_fn(x, y) + 1.35)
                if req > z_lin:
                    arch = max(arch, min(14.0, (req - z_lin) / max(0.32, math.sin(math.pi * u))))
            br_pts = []
            for idx, (x, y) in enumerate(seg_r):
                u = idx / max(1, n_s - 1)
                deck_z = z0 * (1.0 - u) + z1 * u + arch * math.sin(math.pi * u)
                if 0 < idx < n_s - 1:
                    deck_z = max(deck_z, sample_elev_fn(x, y) + 1.15)
                br_pts.append((x, y, deck_z))
            add_ribbon_fn(bm_bridges, br_pts, half_w)
        elif is_road_type:
            half_w = ALL_ROAD_WIDTHS[hw]
            rd_pts = []
            for idx, (x, y) in enumerate(seg_r):
                dx = (seg_r[idx + 1][0] - x) if idx < n_s - 1 else (x - seg_r[idx - 1][0])
                dy = (seg_r[idx + 1][1] - y) if idx < n_s - 1 else (y - seg_r[idx - 1][1])
                ln = math.hypot(dx, dy) or 1.0
                nx_d, ny_d = -dy / ln, dx / ln
                rd_pts.append((x, y, _safe_wheel_z(x, y, nx_d, ny_d, half_w, 0.36)))
            rd_pts = _blend_approach_end(rd_pts)
            add_ribbon_fn(bm_roads, rd_pts, half_w)
        else:
            tr_pts = [(x, y, safe_z_fn(x, y) + 0.28) for x, y in seg_r]
            tr_pts = _blend_approach_end(tr_pts)
            add_ribbon_fn(bm_trails, tr_pts, 1.45)


def compute_shoreline_terrain_color(w, avg_z, max_z, water_z, is_coastal, is_park, n):
    """Returns blended linear vertex color smoothly feathering shore sand/pebbles/moss/forest without stepped seams."""
    if max_z < water_z + 0.02 and w >= 0.42:
        return (0.04, 0.16, 0.28, 1.0)
    if w >= 0.18:
        bank_t = max(0.0, min(1.0, (w - 0.18) / 0.26))
        wet_sand = (0.48 + n if is_coastal else 0.34 + n, 0.43 + n if is_coastal else 0.33 + n, 0.34 + n if is_coastal else 0.27 + n)
        shallow_bed = (0.08 + n, 0.22 + n, 0.27 + n)
        r = wet_sand[0] * (1.0 - bank_t) + shallow_bed[0] * bank_t
        g = wet_sand[1] * (1.0 - bank_t) + shallow_bed[1] * bank_t
        b = wet_sand[2] * (1.0 - bank_t) + shallow_bed[2] * bank_t
        return (max(0.02, r), max(0.04, g), max(0.06, b), 1.0)

    urban = (0.21 + n, 0.23 + n, 0.25 + n)
    park_green = (0.14 + n, 0.41 + n, 0.17 + n)
    forest_green = (0.14 + n, 0.36 + n, 0.16 + n)

    if is_park:
        base_r, base_g, base_b = park_green
    else:
        # Smooth continuous hill transition from urban valley up into green hillside forest (zero 20m cliff step)
        ht = max(0.0, min(1.0, (avg_z - 12.0) / 11.0))
        ht = ht * ht * (3.0 - 2.0 * ht)
        base_r = urban[0] * (1.0 - ht) + forest_green[0] * ht
        base_g = urban[1] * (1.0 - ht) + forest_green[1] * ht
        base_b = urban[2] * (1.0 - ht) + forest_green[2] * ht

    if is_coastal and avg_z < 4.5:
        sand_t = max(0.0, min(1.0, (4.5 - avg_z) / 2.8))
        sand_t = sand_t * sand_t * (3.0 - 2.0 * sand_t)
        sand = (0.74 + n, 0.67 + n, 0.52 + n)
        base_r = base_r * (1.0 - sand_t) + sand[0] * sand_t
        base_g = base_g * (1.0 - sand_t) + sand[1] * sand_t
        base_b = base_b * (1.0 - sand_t) + sand[2] * sand_t

    return (max(0.02, base_r), max(0.03, base_g), max(0.03, base_b), 1.0)


def paint_smooth_terrain_bmesh(bm_ter, col_layer, vgrid, water_fn, is_park_fn, water_z, is_coastal, blur_passes=2, color_override_fn=None):
    """Paints shared per-vertex colors, smooth-shades every quad, and blurs dry land softly to erase grid tiles."""
    gy = len(vgrid)
    gx = len(vgrid[0]) if gy else 0
    cols = [[None] * gx for _ in range(gy)]
    is_wet = [[False] * gx for _ in range(gy)]

    for j in range(gy):
        for i in range(gx):
            co = vgrid[j][i].co
            x, y, z = co.x, co.y, co.z
            # Continuous low-frequency world noise (never grid-indexed sin(i*1.7+j*2.3))
            n = 0.010 * math.sin(x * 0.029 + y * 0.021) + 0.006 * math.cos(x * 0.017 - y * 0.025)
            wf = water_fn(x, y)
            if z < water_z + 0.02 and wf >= 0.42:
                is_wet[j][i] = True
            ov = color_override_fn(x, y, z, wf, n) if color_override_fn is not None else None
            if ov is not None:
                cols[j][i] = ov
            else:
                cols[j][i] = compute_shoreline_terrain_color(wf, z, z, water_z, is_coastal, is_park_fn(x, y, z), n)

    for _ in range(blur_passes):
        nxt = [[cols[j][i] for i in range(gx)] for j in range(gy)]
        for j in range(gy):
            for i in range(gx):
                if is_wet[j][i]:
                    continue
                acc_r = acc_g = acc_b = w_sum = 0.0
                for dj, di in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nj, ni = j + dj, i + di
                    if 0 <= nj < gy and 0 <= ni < gx and not is_wet[nj][ni]:
                        c = cols[nj][ni]
                        acc_r += c[0]
                        acc_g += c[1]
                        acc_b += c[2]
                        w_sum += 1.0
                if w_sum > 0.0:
                    sc = cols[j][i]
                    nxt[j][i] = (
                        sc[0] * 0.50 + (acc_r / w_sum) * 0.50,
                        sc[1] * 0.50 + (acc_g / w_sum) * 0.50,
                        sc[2] * 0.50 + (acc_b / w_sum) * 0.50,
                        1.0,
                    )
        cols = nxt

    vert_col_map = {vgrid[j][i].index: cols[j][i] for j in range(gy) for i in range(gx)}
    for j in range(gy - 1):
        for i in range(gx - 1):
            v00, v10, v11, v01 = vgrid[j][i], vgrid[j][i + 1], vgrid[j + 1][i + 1], vgrid[j + 1][i]
            f = bm_ter.faces.new((v00, v10, v11, v01))
            f.smooth = True
            for loop in f.loops:
                loop[col_layer] = vert_col_map[loop.vert.index]


def add_natural_city_tree(bm_trunks, bm_leaves, bm_add_cyl_fn, bm_add_sphere_fn, x, y, z0, sc=1.0, seed=0):
    """Adds a sculpted urban street/park tree with leaning bark trunk and 3 smooth undulating crown lobes."""
    h = (4.2 + (seed % 5) * 0.72) * sc
    ang = (seed * 1.618) % (2.0 * math.pi)
    lean = 0.28 * sc
    lx, ly = math.cos(ang) * lean, math.sin(ang) * lean
    bm_add_cyl_fn(bm_trunks, x, y, z0 - 0.3, 0.34 * sc, 0.22 * sc, h * 0.52, segs=6, mat_idx=0)
    # 3 smooth overlapping organic foliage clusters
    bm_add_sphere_fn(bm_leaves, x + lx * 0.8, y + ly * 0.8, z0 + h * 0.74, 2.35 * sc, 2.25 * sc, 1.85 * sc, u_segs=8, v_segs=6, mat_idx=0, smooth=True)
    bm_add_sphere_fn(bm_leaves, x - lx * 1.2 + 0.55 * sc, y - ly * 1.2, z0 + h * 0.64, 1.95 * sc, 1.85 * sc, 1.55 * sc, u_segs=7, v_segs=5, mat_idx=0, smooth=True)
    bm_add_sphere_fn(bm_leaves, x, y + 0.25 * sc, z0 + h * 0.92, 1.65 * sc, 1.60 * sc, 1.45 * sc, u_segs=7, v_segs=5, mat_idx=0, smooth=True)
