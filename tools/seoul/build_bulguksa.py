import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

import build_kr_stage2 as st2
import korean_trad_lib as ktl

SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
OUT_DIR = os.path.abspath(os.path.join(TOOLS_DIR, "../../src/assets/models"))

KEY = "kr_gyeongju_bulguksa"
OUT_GLB = "kr-gyeongju-bulguksa.glb"
LAT0 = 35.7899
LON0 = 129.3321
X_MIN, X_MAX = -850.0, 850.0
Y_MIN, Y_MAX = -850.0, 850.0
BASE_ELEV = 225.0  # Courtyard terraces at +14.5m..+27.5m; approach avenues ~+4..+12m
AXIS_ANG = math.radians(9.4)  # True Silla temple East axis (+9.4 deg CCW from East)


def _rot(lx, ly, cx=0.0, cy=0.0, ang=AXIS_ANG):
    ca, sa = math.cos(ang), math.sin(ang)
    return cx + lx * ca - ly * sa, cy + lx * sa + ly * ca


def prepare_bulguksa_osm_and_elev():
    """Strips coarse OSM extrusions/paths across inner & forested sanctuary bounds so authentic sculpted Hanok/Silla geometry has zero boxy intrusions."""
    osm_in = os.path.join(SCRATCH, f"osm_{KEY}.json")
    elev_in = os.path.join(SCRATCH, f"elev_{KEY}.json")
    osm_out = os.path.join(SCRATCH, f"osm_trad_{KEY}.json")
    elev_out = os.path.join(SCRATCH, f"elev_trad_{KEY}.json")

    cos_lat = math.cos(math.radians(LAT0))
    to_xy = lambda g: ((g["lon"] - LON0) * 111320.0 * cos_lat, (g["lat"] - LAT0) * 111320.0)

    def is_sanctuary_core(cx, cy):
        return -340.0 <= cx <= 165.0 and -345.0 <= cy <= 320.0

    with open(osm_in, "r", encoding="utf-8") as f:
        osm = json.load(f)

    filtered = []
    skipped = 0
    for el in osm.get("elements", []):
        t = el.get("tags", {}) or {}
        if el.get("type") == "way":
            pts = [to_xy(g) for g in el.get("geometry", [])]
            if pts:
                cx = sum(p[0] for p in pts) / len(pts)
                cy = sum(p[1] for p in pts) / len(pts)
                if is_sanctuary_core(cx, cy) and (
                    t.get("building")
                    or t.get("historic")
                    or "교" in t.get("name", "")
                    or "문" in t.get("name", "")
                    or t.get("highway") in ("steps", "footway", "path", "track", "pedestrian")
                ):
                    skipped += 1
                    continue
        if el.get("type") == "relation" and t.get("building"):
            mems = el.get("members", [])
            pts = [to_xy(g) for m in mems for g in m.get("geometry", [])]
            if pts:
                cx = sum(p[0] for p in pts) / len(pts)
                cy = sum(p[1] for p in pts) / len(pts)
                if is_sanctuary_core(cx, cy):
                    skipped += 1
                    continue
        filtered.append(el)

    with open(osm_out, "w", encoding="utf-8") as f:
        json.dump({"elements": filtered, "pois": []}, f, ensure_ascii=False)

    with open(elev_in, "r", encoding="utf-8") as f:
        ev = json.load(f)

    with open(elev_out, "w", encoding="utf-8") as f:
        json.dump(ev, f)

    print(f"Prepared Bulguksa OSM/Elev: skipped {skipped} inner sanctuary placeholders", flush=True)
    return f"trad_{KEY}"


def sculpt_terrace_mesh_heights(ter_obj):
    """Aligns sculpted horizontal terraces around (0,0) rotated by AXIS_ANG plus flat garden pads for Banya Pond, Gates & Bell Pavilion."""
    if not ter_obj or not ter_obj.data:
        return
    ca, sa = math.cos(-AXIS_ANG), math.sin(-AXIS_ANG)

    def world_to_local(wx, wy):
        return wx * ca - wy * sa, wx * sa + wy * ca

    verts = ter_obj.data.vertices

    # Measure natural average ground height around garden pads so transitions remain organic
    pads = [
        ("pond", 26.0, -218.0, 26.0, 12.0),
        ("cheonwang", 30.6, -161.8, 12.0, 8.0),
        ("iljumun", 29.6, -301.7, 12.0, 8.0),
        ("bell", -97.2, -23.5, 11.0, 7.0),
    ]
    pad_targets = []
    for name, px, py, r_flat, r_fade in pads:
        zs = [v.co.z for v in verts if math.hypot(v.co.x - px, v.co.y - py) <= r_flat]
        z_avg = (sum(zs) / len(zs)) if zs else 8.0
        pad_targets.append((px, py, r_flat, r_fade, z_avg))

    # First blend local sanctuary garden pads & Bell Pavilion pocket
    for v in verts:
        for px, py, r_flat, r_fade, z_avg in pad_targets:
            d = math.hypot(v.co.x - px, v.co.y - py)
            if d < r_flat + r_fade:
                w = 1.0 if d <= r_flat else max(0.0, min(1.0, 1.0 - (d - r_flat) / r_fade))
                w = w * w * (3.0 - 2.0 * w)
                v.co.z = v.co.z * (1.0 - w) + z_avg * w

    # Then lock exact Silla courtyard terrace elevation tiers centered consistently around (0, 0)
    # Lower Forecourt: lx in [-66..32], ly in [-33..-9.2] -> 14.5m
    # Main Courtyard: lx in [-70..34], ly in [-9.2..56.0] -> 22.0m
    # Upper Sanctuary: lx in [-58..28], ly in [56.0..96.0] -> 27.5m
    for v in verts:
        lx, ly = world_to_local(v.co.x, v.co.y)
        if -86.0 <= lx <= 50.0 and -49.0 <= ly <= 112.0:
            if ly < -33.0:
                dx_in = min(lx - (-66.0), 32.0 - lx)
                dy_in = ly - (-33.0)
                edge_dist = min(dx_in, dy_in)
                target_z = 14.5
            elif ly < -9.2:
                dx_in = min(lx - (-66.0), 32.0 - lx)
                edge_dist = dx_in
                if ly < -11.5:
                    target_z = 14.5
                else:
                    t = (ly - (-11.5)) / 2.3
                    target_z = 14.5 * (1.0 - t) + 22.0 * t
            elif ly < 56.0:
                dx_in = min(lx - (-70.0), 34.0 - lx)
                edge_dist = dx_in
                if ly < 53.5:
                    target_z = 22.0
                else:
                    t = (ly - 53.5) / 2.5
                    target_z = 22.0 * (1.0 - t) + 27.5 * t
            else:
                dx_in = min(lx - (-58.0), 28.0 - lx)
                dy_in = 96.0 - ly
                edge_dist = min(dx_in, dy_in)
                target_z = 27.5

            blend = max(0.0, min(1.0, (edge_dist + 15.0) / 15.0))
            blend = blend * blend * (3.0 - 2.0 * blend)
            v.co.z = v.co.z * (1.0 - blend) + target_z * blend

    ter_obj.data.update()


def add_curved_stone_wall(bm, uv_layer, p0, p1, z_bot, z_top, thickness=1.4, add_greungi_boulders=True):
    """Builds a monumental Silla temple retaining wall (기단 석축) grounded deeply (-5.0m) with rugged Greungi bottom boulders & ashlar courses."""
    v0, v1 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
    d = v1 - v0
    length = d.length
    if length < 0.2:
        return
    ang = math.atan2(d.y, d.x)
    mid = 0.5 * (v0 + v1)

    if add_greungi_boulders:
        h_bould = (z_top - z_bot) * 0.44
        ktl.add_oriented_prism(bm, uv_layer, mid.x, mid.y, z_bot - 5.0, z_bot + h_bould, length * 0.5, thickness * 0.56, ang, ktl.MAT_BOULDER_STONE, uv_scale=0.22)
        ktl.add_oriented_prism(bm, uv_layer, mid.x, mid.y, z_bot + h_bould, z_top - 0.22, length * 0.5, thickness * 0.48, ang, ktl.MAT_BULGUK_GRANITE, uv_scale=0.20)
        ktl.add_oriented_prism(bm, uv_layer, mid.x, mid.y, z_top - 0.22, z_top + 0.14, length * 0.5, thickness * 0.54, ang, ktl.MAT_BULGUK_GRANITE, uv_scale=0.22)
    else:
        ktl.add_oriented_prism(bm, uv_layer, mid.x, mid.y, z_bot - 4.5, z_top, length * 0.5, thickness * 0.48, ang, ktl.MAT_BULGUK_GRANITE, uv_scale=0.20)


def ray_z(ter_obj, x, y, fallback=14.0):
    if not ter_obj:
        return fallback
    hit, loc, _n, _idx = ter_obj.ray_cast((x, y, 500.0), (0.0, 0.0, -1.0))
    return float(loc.z) if hit else fallback


def add_terrain_draped_path(bm, uv_layer, ter_obj, pts, half_w=3.8, z_off=0.35, step_m=3.2):
    """Drapes a continuous clean granite flagstone pilgrim road with dark curb borders flush onto the raycast terrain surface."""
    sampled = []
    for i in range(len(pts) - 1):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        d = math.hypot(bx - ax, by - ay)
        n = max(2, int(d / step_m))
        for k in range(n if i < len(pts) - 2 else n + 1):
            t = k / n
            x = ax + (bx - ax) * t
            y = ay + (by - ay) * t
            sampled.append((x, y))

    if len(sampled) < 2:
        return

    rings = []
    for i, (x, y) in enumerate(sampled):
        x0, y0 = sampled[max(0, i - 1)]
        x1, y1 = sampled[min(len(sampled) - 1, i + 1)]
        tx, ty = x1 - x0, y1 - y0
        tl = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / tl, tx / tl
        zl = ray_z(ter_obj, x - nx * half_w, y - ny * half_w, 8.0) + z_off
        zc = ray_z(ter_obj, x, y, 8.0) + z_off + 0.06
        zr = ray_z(ter_obj, x + nx * half_w, y + ny * half_w, 8.0) + z_off
        v_bl = bm.verts.new((x - nx * (half_w + 0.45), y - ny * (half_w + 0.45), zl - 0.65))
        v_tl = bm.verts.new((x - nx * half_w, y - ny * half_w, zl))
        v_tc = bm.verts.new((x, y, zc))
        v_tr = bm.verts.new((x + nx * half_w, y + ny * half_w, zr))
        v_br = bm.verts.new((x + nx * (half_w + 0.45), y + ny * (half_w + 0.45), zr - 0.65))
        rings.append((v_bl, v_tl, v_tc, v_tr, v_br))

    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        # Left curb skirt, left deck half, right deck half, right curb skirt
        for idx0, idx1, mat in (
            (0, 1, ktl.MAT_BOULDER_STONE),
            (1, 2, ktl.MAT_BULGUK_GRANITE),
            (2, 3, ktl.MAT_BULGUK_GRANITE),
            (3, 4, ktl.MAT_BOULDER_STONE),
        ):
            f = bm.faces.new((a[idx0], a[idx1], b[idx1], b[idx0]))
            f.material_index = mat

    bm.normal_update()
    ktl._set_box_uv(bm, uv_layer, [v for r in rings for v in r], 0.14)


def add_sculpted_pine_tree(bm, uv_layer, cx, cy, z0, height=7.5, lean_ang=0.0, seed=0.0):
    """Builds a gnarled authentic Korean Red Pine (소나무) with sinuous forked trunk & organic multi-cloud foliage."""
    ktl.add_natural_pine_tree(
        bm, uv_layer, cx, cy, z0,
        ktl.MAT_RED_PINE, 11, 13,
        height=height, lean_ang=lean_ang, seed=seed,
    )


def build_bulguksa_heritage_complex(ter_obj):
    mats = ktl.create_trad_pbr_materials()
    mat_pine_leaf = st2.make_mat("TemplePineFoliage", (0.10, 0.28, 0.13), 0.0, 0.86)
    mat_water_pond = bpy.data.materials.get("HanRiverWater") or st2.make_mat("HanRiverWater", (0.04, 0.34, 0.58), 0.25, 0.10)
    mat_pine_leaf_mid = st2.make_mat("TemplePineFoliageMid", (0.18, 0.42, 0.20), 0.0, 0.84)
    mats.append(mat_pine_leaf)     # 11
    mats.append(mat_water_pond)    # 12
    mats.append(mat_pine_leaf_mid) # 13

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    z_fore = 14.5
    z_main = 22.0
    z_upper = 27.5

    # =========================================================================
    # 1. ALIGNED SILLA GRANITE RETAINING WALLS & STONE COURTYARD PLINTHS
    # =========================================================================
    # South Grand Wall runs EXACTLY along local ly = -9.2 under Anyangmun / Beomyeongnu / Jahamun / Jwagyungnu
    # Clean portals ONLY at West Paradise Bridge (lx in [-47.8..-42.6]) and East Cheongungyo Bridge (lx in [-1.8..+4.0])
    add_curved_stone_wall(bm, uv, _rot(-70.0, -9.2), _rot(-47.8, -9.2), z_fore, z_main, thickness=2.0)
    add_curved_stone_wall(bm, uv, _rot(-42.6, -9.2), _rot(-1.8, -9.2), z_fore, z_main, thickness=2.0)
    add_curved_stone_wall(bm, uv, _rot(+4.0, -9.2), _rot(+34.0, -9.2), z_fore, z_main, thickness=2.0)

    # Side & Rear Retaining Walls framing Main Courtyard (lx in [-70..+34], ly in [-9.2..+56.0])
    add_curved_stone_wall(bm, uv, _rot(-70.0, -9.2), _rot(-70.0, 56.0), z_fore, z_main, thickness=1.8)
    add_curved_stone_wall(bm, uv, _rot(+34.0, -9.2), _rot(+34.0, 56.0), z_fore, z_main, thickness=1.8)

    # Upper Sanctuary Retaining Wall (ly = +56.0) with twin staircase openings [-44..-38] and [-17.5..-10.5]
    add_curved_stone_wall(bm, uv, _rot(-58.0, 56.0), _rot(-44.0, 56.0), z_main, z_upper, thickness=1.8)
    add_curved_stone_wall(bm, uv, _rot(-38.0, 56.0), _rot(-17.5, 56.0), z_main, z_upper, thickness=1.8)
    add_curved_stone_wall(bm, uv, _rot(-10.5, 56.0), _rot(+28.0, 56.0), z_main, z_upper, thickness=1.8)
    add_curved_stone_wall(bm, uv, _rot(-58.0, 56.0), _rot(-58.0, 96.0), z_main, z_upper, thickness=1.6)
    add_curved_stone_wall(bm, uv, _rot(+28.0, 56.0), _rot(+28.0, 96.0), z_main, z_upper, thickness=1.6)
    add_curved_stone_wall(bm, uv, _rot(-58.0, 96.0), _rot(+28.0, 96.0), z_upper, z_upper + 2.4, thickness=1.4, add_greungi_boulders=False)

    # Compact Forecourt Apron Enclosure (lx in [-66..+32], ly in [-33..-9.2]) with central approach opening [-3..+5.5]
    add_curved_stone_wall(bm, uv, _rot(-66.0, -33.0), _rot(-66.0, -9.2), z_fore - 3.5, z_fore + 0.55, thickness=1.2)
    add_curved_stone_wall(bm, uv, _rot(+32.0, -33.0), _rot(+32.0, -9.2), z_fore - 3.5, z_fore + 0.55, thickness=1.2)
    add_curved_stone_wall(bm, uv, _rot(-66.0, -33.0), _rot(-3.0, -33.0), z_fore - 3.5, z_fore + 0.55, thickness=1.2)
    add_curved_stone_wall(bm, uv, _rot(+5.5, -33.0), _rot(+32.0, -33.0), z_fore - 3.5, z_fore + 0.55, thickness=1.2)

    # Solid Granite Courtyard Plinth Slabs seated strictly INSIDE wall perimeters and extended downward (-4..5m)
    ktl.add_oriented_prism(bm, uv, *_rot(-18.0, 23.4), z_fore - 4.0, z_main + 0.08, 51.8, 32.4, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.14)
    ktl.add_oriented_prism(bm, uv, *_rot(-15.0, 76.0), z_main - 2.0, z_upper + 0.08, 42.8, 19.8, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.14)
    ktl.add_oriented_prism(bm, uv, *_rot(-17.0, -21.1), z_fore - 5.5, z_fore + 0.08, 48.8, 11.7, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.12)

    # =========================================================================
    # 2. NATIONAL TREASURE STONE BRIDGES (PROTRUDING PROUDLY FROM ly = -9.2 WALL)
    # =========================================================================
    # Cheongungyo & Baekungyo (East Grand Twin Bridge) straight into Jahamun (lx = +1.1, ly = -6.06)
    ktl.add_stone_bridge_stairs(bm, uv, *_rot(+1.1, -22.2), z_fore, 0.5 * (z_fore + z_main), width=5.0, length=8.8, rot_z=AXIS_ANG, n_steps=18)
    ktl.add_oriented_prism(bm, uv, *_rot(+1.1, -17.5), z_fore - 3.0, 0.5 * (z_fore + z_main), 2.72, 1.0, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.18)
    ktl.add_stone_bridge_stairs(bm, uv, *_rot(+1.1, -13.1), 0.5 * (z_fore + z_main), z_main, width=4.8, length=8.0, rot_z=AXIS_ANG, n_steps=16)

    # Yeonhwagyo & Chilbogyo (West Paradise Bridge) straight into Anyangmun (lx = -45.2, ly = -6.10)
    ktl.add_stone_bridge_stairs(bm, uv, *_rot(-45.2, -19.6), z_fore, 0.5 * (z_fore + z_main), width=4.2, length=6.8, rot_z=AXIS_ANG, n_steps=10)
    ktl.add_oriented_prism(bm, uv, *_rot(-45.2, -15.9), z_fore - 3.0, 0.5 * (z_fore + z_main), 2.32, 0.85, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.18)
    ktl.add_stone_bridge_stairs(bm, uv, *_rot(-45.2, -12.3), 0.5 * (z_fore + z_main), z_main, width=4.0, length=6.4, rot_z=AXIS_ANG, n_steps=8)

    # Upper Sanctuary Granite Staircases climbing through openings in ly = +56.0 wall
    ktl.add_stone_bridge_stairs(bm, uv, *_rot(-14.0, 56.0), z_main, z_upper, width=6.6, length=7.6, rot_z=AXIS_ANG, n_steps=14, arch=False)
    ktl.add_stone_bridge_stairs(bm, uv, *_rot(-41.0, 56.0), z_main, z_upper, width=5.6, length=7.6, rot_z=AXIS_ANG, n_steps=14, arch=False)

    # =========================================================================
    # 3. NATIONAL TREASURE PAGODAS: 다보탑 & 석가탑 + 석등
    # =========================================================================
    ktl.add_dabotap(bm, uv, 10.9, 10.7, z_main + 0.08, scale=1.08, rot_z=AXIS_ANG)
    ktl.add_seokgatap(bm, uv, -11.3, 7.1, z_main + 0.08, scale=1.06, rot_z=AXIS_ANG)
    for lx, ly in ((-0.2, 8.9), (-47.0, 1.0)):
        ktl.add_oriented_prism(bm, uv, lx, ly, z_main, z_main + 0.5, 0.75, 0.75, AXIS_ANG, ktl.MAT_PAGODA_GRANITE)
        ktl.add_tapered_cylinder(bm, uv, lx, ly, z_main + 0.5, z_main + 2.2, 0.25, 0.20, 0.35, 8, ktl.MAT_PAGODA_GRANITE)
        ktl.add_tapered_cylinder(bm, uv, lx, ly, z_main + 2.2, z_main + 3.0, 0.42, 0.42, 0.15, 8, ktl.MAT_HANJI_LATTICE)
        ktl.add_tapered_cylinder(bm, uv, lx, ly, z_main + 3.0, z_main + 3.65, 0.72, 0.55, 0.10, 8, ktl.MAT_PAGODA_GRANITE)

    # =========================================================================
    # 4. MAIN TEMPLE HALLS, GATES, OVERHANGING PAVILIONS & CLOISTERS
    # =========================================================================
    # 대웅전, 무설전 (nicely south of ly=56 wall), 자하문, 극락전, 안양문
    ktl.add_korean_hall(bm, uv, -4.5, 28.3, z_main, width=22.4, depth=15.8, wall_h=5.2, roof_h=6.8, rot_z=AXIS_ANG, nx_bays=5, ny_bays=3, stylobate_h=1.55, double_roof=True)
    ktl.add_korean_hall(bm, uv, *_rot(-1.5, 47.0), z_main, width=32.0, depth=10.5, wall_h=4.0, roof_h=4.6, rot_z=AXIS_ANG, nx_bays=7, ny_bays=2, stylobate_h=1.0, double_roof=False)
    ktl.add_korean_hall(bm, uv, 2.1, -5.8, z_main, width=15.2, depth=7.2, wall_h=3.8, roof_h=3.9, rot_z=AXIS_ANG, nx_bays=3, ny_bays=2, stylobate_h=0.6, double_roof=False, front_stairs=False)
    ktl.add_korean_hall(bm, uv, -48.6, 9.6, z_main, width=16.0, depth=12.6, wall_h=4.4, roof_h=4.9, rot_z=AXIS_ANG, nx_bays=3, ny_bays=3, stylobate_h=1.2, double_roof=False)
    ktl.add_korean_hall(bm, uv, -43.6, -13.4, z_main, width=11.5, depth=6.2, wall_h=3.5, roof_h=3.4, rot_z=AXIS_ANG, nx_bays=3, ny_bays=1, stylobate_h=0.5, double_roof=False, front_stairs=False)

    # 범영루 (Overhanging Sutra Pavilion on tall granite pillars!) & 좌경루 (East Drum Pavilion)
    for px_l, py_l in ((-19.5, -9.2), (21.5, -3.2)):
        for ox, oy in ((-2.7, -2.5), (2.7, -2.5), (-2.7, 1.5), (2.7, 1.5)):
            ktl.add_tapered_cylinder(bm, uv, px_l + ox, py_l + oy, z_fore - 1.5, z_main + 1.0, 0.42, 0.36, 0.32, 8, ktl.MAT_BULGUK_GRANITE)
        ktl.add_korean_hall(bm, uv, px_l, py_l, z_main + 0.15, width=8.6, depth=8.0, wall_h=3.4, roof_h=3.4, rot_z=AXIS_ANG, nx_bays=3, ny_bays=2, stylobate_h=0.6, double_roof=False, front_stairs=False)

    # Perimeter Cloisters (동·중·서 회랑)
    ktl.add_korean_hall(bm, uv, 19.5, 22.0, z_main, width=4.8, depth=26.0, wall_h=3.0, roof_h=2.4, rot_z=AXIS_ANG, nx_bays=1, ny_bays=6, stylobate_h=0.5, front_stairs=False)
    ktl.add_korean_hall(bm, uv, -23.0, 17.5, z_main, width=4.6, depth=26.0, wall_h=3.0, roof_h=2.4, rot_z=AXIS_ANG, nx_bays=1, ny_bays=6, stylobate_h=0.5, front_stairs=False)
    ktl.add_korean_hall(bm, uv, -61.5, 11.5, z_main, width=4.6, depth=25.0, wall_h=3.0, roof_h=2.4, rot_z=AXIS_ANG, nx_bays=1, ny_bays=6, stylobate_h=0.5, front_stairs=False)

    # =========================================================================
    # 5. UPPER SANCTUARY HALLS (관음전 · 비로전 · 나한전 · 종각 · 선원 한옥채)
    # =========================================================================
    ktl.add_korean_hall(bm, uv, *_rot(+13.0, 79.0), z_upper, width=15.0, depth=12.0, wall_h=4.2, roof_h=4.6, rot_z=AXIS_ANG, nx_bays=3, ny_bays=2, stylobate_h=1.1)
    ktl.add_korean_hall(bm, uv, *_rot(-14.0, 78.5), z_upper, width=18.0, depth=13.0, wall_h=4.4, roof_h=5.0, rot_z=AXIS_ANG, nx_bays=5, ny_bays=3, stylobate_h=1.2)
    ktl.add_korean_hall(bm, uv, *_rot(-41.0, 77.5), z_upper, width=15.0, depth=9.5, wall_h=3.6, roof_h=4.0, rot_z=AXIS_ANG, nx_bays=3, ny_bays=2, stylobate_h=0.9)

    # 범종각 (Bell Pavilion) seated flat on its sculpted ground pad
    z_bell = ray_z(ter_obj, -97.2, -23.5, z_fore + 3.0)
    ktl.add_korean_hall(bm, uv, -97.2, -23.5, z_bell, width=9.6, depth=9.6, wall_h=4.2, roof_h=4.0, rot_z=AXIS_ANG, nx_bays=2, ny_bays=2, stylobate_h=1.8, front_stairs=True)
    ktl.add_tapered_cylinder(bm, uv, -97.2, -23.5, z_bell + 2.4, z_bell + 4.8, 0.85, 0.72, 0.45, 12, ktl.MAT_BRONZE_GILT)

    # Traditional Giwa-roof Monastery Halls & Bulguksa Museum replacing OSM box buildings
    for hx_o, hy_o, hw_o, hd_o, rot_o in (
        (-76.9, 42.2, 18.0, 11.0, AXIS_ANG),
        (-90.7, -0.9, 16.0, 9.0, AXIS_ANG + math.pi * 0.5),
        (89.4, -9.8, 15.0, 8.5, AXIS_ANG + math.pi * 0.5),
        (-154.0, -48.0, 22.0, 11.0, AXIS_ANG),      # West Yosachae dormitory Hall 1
        (-138.0, -64.0, 18.0, 9.5, AXIS_ANG),       # West Yosachae dormitory Hall 2
        (-52.0, 256.0, 26.0, 12.0, AXIS_ANG),       # North Seonwon Meditation Hall
        (-80.0, 252.0, 18.0, 10.0, AXIS_ANG + 1.57),# North Seonwon Wing
        (102.6, -152.3, 24.0, 13.0, AXIS_ANG),      # Bulguksa Museum in Hanok style!
    ):
        zh = ray_z(ter_obj, hx_o, hy_o, z_main)
        ktl.add_korean_hall(bm, uv, hx_o, hy_o, zh, width=hw_o, depth=hd_o, wall_h=3.4, roof_h=3.4, rot_z=rot_o, nx_bays=4, ny_bays=2, stylobate_h=1.8)

    # =========================================================================
    # 6. ENTRANCE COMPLEX: 일주문 · 반야연지 + 해탈교 · 천왕문 · DRAPED PILGRIM AVENUE
    # =========================================================================
    # Banya Pond (반야연지) + Arched Haetal Bridge (해탈교) on level sculpted garden pad
    z_pond = ray_z(ter_obj, 26.0, -218.0, 8.5)
    # Stone pond embankment + deep emerald-teal water mirror
    ktl.add_oriented_prism(bm, uv, 20.0, -218.0, z_pond - 2.2, z_pond + 0.55, 16.5, 12.5, AXIS_ANG, ktl.MAT_BOULDER_STONE, uv_scale=0.18)
    ktl.add_oriented_prism(bm, uv, 20.0, -218.0, z_pond + 0.50, z_pond + 0.65, 14.5, 10.5, AXIS_ANG, 12, uv_scale=0.10)
    # Stream outlet channel running East under Haetalgyo Bridge (35.5, -218.0)
    ktl.add_oriented_prism(bm, uv, 35.5, -218.0, z_pond - 1.8, z_pond + 0.45, 5.2, 8.5, 0.0, 12, uv_scale=0.10)
    # Arched Stone Bridge Haetalgyo crossing stream northward along approach path
    ktl.add_stone_bridge_stairs(bm, uv, 34.5, -221.0, z_pond + 0.15, z_pond + 1.55, width=4.8, length=6.2, rot_z=0.0, n_steps=8, arch=False)
    ktl.add_stone_bridge_stairs(bm, uv, 34.5, -214.8, z_pond + 0.15, z_pond + 1.55, width=4.8, length=6.2, rot_z=math.pi, n_steps=8, arch=False)

    # Cheonwangmun (Four Heavenly Kings Gate) & Iljumun (One Pillar Gate) with deep stone stylobate
    z_ch = ray_z(ter_obj, 30.6, -161.8, 10.0)
    ktl.add_korean_hall(bm, uv, 30.6, -161.8, z_ch, width=13.5, depth=9.5, wall_h=4.2, roof_h=4.4, rot_z=AXIS_ANG, nx_bays=3, ny_bays=2, stylobate_h=1.4, front_stairs=False)

    z_il = ray_z(ter_obj, 29.6, -301.7, 6.0)
    ktl.add_korean_hall(bm, uv, 29.6, -301.7, z_il, width=10.5, depth=4.6, wall_h=4.2, roof_h=3.8, rot_z=AXIS_ANG, nx_bays=3, ny_bays=1, stylobate_h=1.2, front_stairs=False)

    # Continuous Terrain-Draped Granite Pilgrim Path from Iljumun -> Haetalgyo -> Cheonwangmun -> Forecourt Portal
    f_portal = _rot(+1.2, -33.0)
    add_terrain_draped_path(bm, uv, ter_obj, [(29.6, -301.7), (34.5, -260.0), (34.5, -225.0)], half_w=3.8, z_off=0.38)
    add_terrain_draped_path(bm, uv, ter_obj, [(34.5, -211.0), (30.6, -161.8), (18.0, -98.0), f_portal], half_w=3.8, z_off=0.38)

    # =========================================================================
    # 7. SCULPTED KOREAN RED PINE TREES
    # =========================================================================
    pine_coords = [
        (16.0, -308.0), (42.0, -306.0), (21.0, -290.0), (39.0, -292.0),
        (10.0, -280.0), (48.0, -282.0), (18.0, -272.0), (44.0, -270.0),
        (24.0, -255.0), (45.0, -252.0), (8.0, -245.0), (54.0, -242.0),
        (6.0, -228.0), (48.0, -226.0), (11.0, -205.0), (44.0, -195.0),
        (4.0, -185.0), (54.0, -182.0), (14.0, -172.0), (48.0, -170.0),
        (20.0, -140.0), (42.0, -138.0), (4.0, -120.0), (52.0, -118.0),
        (8.0, -90.0), (32.0, -88.0), (46.0, -84.0), (-18.0, -76.0),
        (-8.0, -56.0), (22.0, -56.0), (44.0, -54.0), (-58.0, -48.0),
        (-38.0, -44.0), (-26.0, -41.0), (38.0, -42.0), (-74.0, -24.0), (-74.0, -35.0),
        (40.0, -24.0), (44.0, -22.0), (56.0, -12.0),
        (-86.0, -10.0), (-92.0, 18.0), (-74.0, 26.0), (-82.0, 56.0),
        (44.0, 12.0), (56.0, 22.0), (46.0, 38.0), (58.0, 50.0),
        (48.0, 62.0), (36.0, 72.0), (48.0, 82.0), (-68.0, 62.0),
        (-64.0, 96.0), (-52.0, 108.0), (-42.0, 108.0), (-28.0, 114.0),
        (-14.0, 112.0), (4.0, 112.0), (22.0, 102.0), (38.0, 92.0),
        (-112.0, -20.0), (-118.0, -42.0), (-124.0, -4.0), (-106.0, 14.0),
        (-116.0, 38.0), (-104.0, 62.0), (-88.0, 86.0), (-72.0, 112.0),
        (64.0, -38.0), (66.0, 4.0), (62.0, 38.0), (54.0, 72.0),
    ]
    for idx_t, (px, py) in enumerate(pine_coords):
        pz = ray_z(ter_obj, px, py, z_main)
        add_sculpted_pine_tree(bm, uv, px, py, pz, height=7.0 + (idx_t % 4) * 1.15, lean_ang=idx_t * 1.15, seed=idx_t * 1.37)

    bm.normal_update()
    mesh = bpy.data.meshes.new("BulguksaHeritageMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("BulguksaHeritageHalls", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.scene.collection.objects.link(obj)
    print(f"Sculpted BulguksaHeritageHalls: {len(mesh.vertices)} verts, {len(mesh.polygons)} polys", flush=True)


def build():
    trad_key = prepare_bulguksa_osm_and_elev()
    orig_out = st2.OUT_DIR
    st2.OUT_DIR = SCRATCH
    tmp_glb = f"_tmp_{trad_key}.glb"
    try:
        st2.build_stage2_city(
            trad_key,
            tmp_glb,
            X_MIN, X_MAX, Y_MIN, Y_MAX,
            is_coastal=False,
            base_elev=BASE_ELEV,
            water_z=0.0,
        )
    finally:
        st2.OUT_DIR = orig_out

    tmp_path = os.path.join(SCRATCH, tmp_glb)
    if os.path.exists(tmp_path):
        try:
            os.remove(tmp_path)
        except OSError:
            pass

    ter_obj = bpy.data.objects.get(f"{trad_key}_Terrain")
    sculpt_terrace_mesh_heights(ter_obj)
    def _bulguk_biome(cx, cy, avg_z, z_span):
        if -380.0 <= cx <= 240.0 and -360.0 <= cy <= 320.0:
            n = 0.014 * math.sin(cx * 0.07 + cy * 0.09)
            if z_span > 3.2:
                return (0.28 + n, 0.33 + n, 0.22 + n, 1.0)
            return (0.14 + n, 0.38 + n, 0.16 + n, 1.0)
        return None
    ktl.paint_terrain_biomes(ter_obj, _bulguk_biome)
    build_bulguksa_heritage_complex(ter_obj)

    out_path = os.path.join(OUT_DIR, OUT_GLB)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_apply=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
    )
    mb = os.path.getsize(out_path) / (1024.0 * 1024.0)
    print(f"EXPORTED {OUT_GLB}: {mb:.2f} MB", flush=True)


if __name__ == "__main__":
    build()
