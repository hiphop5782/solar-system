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

KEY = "kr_buyeo_gungnamji"
OUT_GLB = "kr-buyeo-gungnamji.glb"
LAT0 = 36.2795
LON0 = 126.9110
X_MIN, X_MAX = -1280.0, 1280.0
Y_MIN, Y_MAX = -1280.0, 1560.0
BASE_ELEV = 6.0
WATER_Z = -0.8  # ~5.2m Geumgang (Baekmagang River) surface sweeping NW across Busosanseong


def prepare_buyeo_osm_and_elev():
    """Preserves outer Buyeo townscape while clearing OSM boxes at Gungnamji, Jeongnimsaji & Busosan Nakhwaam for hero Baekje architecture."""
    osm_in = os.path.join(SCRATCH, f"osm_{KEY}.json")
    elev_in = os.path.join(SCRATCH, f"elev_{KEY}.json")
    osm_out = os.path.join(SCRATCH, f"osm_trad_{KEY}.json")
    elev_out = os.path.join(SCRATCH, f"elev_trad_{KEY}.json")

    cos_lat = math.cos(math.radians(LAT0))
    to_xy = lambda g: ((g["lon"] - LON0) * 111320.0 * cos_lat, (g["lat"] - LAT0) * 111320.0)

    def in_hero_zone(cx, cy):
        if math.hypot(cx - 105.0, cy - (-1095.0)) <= 165.0:
            return True  # Gungnamji & Poryongjeong island
        if 125.0 <= cx <= 315.0 and -95.0 <= cy <= 105.0:
            return True  # Jeongnimsaji 5-Story Pagoda sacred temple precinct
        if -40.0 <= cx <= 310.0 and 1260.0 <= cy <= 1550.0:
            return True  # Busosan Baekhwajeong / Nakhwaam / Goransa
        return False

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
                if in_hero_zone(cx, cy) and (t.get("building") or t.get("historic") or t.get("natural") == "water"):
                    skipped += 1
                    continue
        if el.get("type") == "relation" and t.get("building"):
            pts = [to_xy(g) for m in el.get("members", []) for g in m.get("geometry", [])]
            if pts:
                cx = sum(p[0] for p in pts) / len(pts)
                cy = sum(p[1] for p in pts) / len(pts)
                if in_hero_zone(cx, cy):
                    skipped += 1
                    continue
        filtered.append(el)

    with open(osm_out, "w", encoding="utf-8") as f:
        json.dump({"elements": filtered, "pois": []}, f, ensure_ascii=False)
    with open(elev_in, "r", encoding="utf-8") as f:
        ev = json.load(f)
    with open(elev_out, "w", encoding="utf-8") as f:
        json.dump(ev, f)

    print(f"Prepared Buyeo OSM: cleared {skipped} hero-zone placeholders", flush=True)
    return f"trad_{KEY}"


def sculpt_buyeo_terrain(ter_obj):
    """Levels Gungnamji basin (+2.8m) & Jeongnimsaji plaza (+12.8m), deepens Geumgang riverbed, and sculpts steep sheer Nakhwaam Cliff (+39m)."""
    if not ter_obj or not ter_obj.data:
        return
    for v in ter_obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 1. Level Gungnamji Lotus Pond park pocket around (105, -1095) -> +2.8m
        d_gn = math.hypot(x - 105.0, y - (-1095.0))
        if d_gn < 155.0:
            w = max(0.0, min(1.0, (155.0 - d_gn) / 45.0))
            w = w * w * (3.0 - 2.0 * w)
            z = z * (1.0 - w) + 2.8 * w

        # 2. Level Jeongnimsaji Historic Temple Courtyard around (204, 15) -> +12.8m
        dx_j = (x - 208.0) / 88.0
        dy_j = (y - 12.0) / 88.0
        d_j = math.hypot(dx_j, dy_j)
        if d_j < 1.25:
            w = max(0.0, min(1.0, (1.25 - d_j) / 0.35))
            w = w * w * (3.0 - 2.0 * w)
            z = z * (1.0 - w) + 12.8 * w

        # 3. Sculpt Sheer Nakhwaam Rocky Precipice (85, 1395) overlooking Baekmagang river north of y=1442!
        dx_n = (x - 105.0) / 115.0
        dy_n = (y - 1375.0) / 70.0
        d2_n = dx_n * dx_n + dy_n * dy_n
        if y <= 1448.0 and d2_n < 1.4:
            # Drops precipitously past y=1428 down toward Baekmagang River!
            north_drop = max(0.0, min(1.0, (1446.0 - y) / 28.0))
            ridge_f = math.exp(-d2_n * 1.9)
            z = max(z, WATER_Z + 1.5 + 39.0 * ridge_f * north_drop)

        # 4. Deepen Geumgang / Baekmagang riverbed where below WATER_Z + 0.8 (avoid clipping North edge!)
        if y > 620.0 and z < WATER_Z + 0.75:
            z = min(z, WATER_Z - 2.4)

        v.co.z = z
    ter_obj.data.update()


def ray_z(ter_obj, x, y, fallback=10.0):
    if not ter_obj:
        return fallback
    hit, loc, _n, _idx = ter_obj.ray_cast((x, y, 500.0), (0.0, 0.0, -1.0))
    return float(loc.z) if hit else fallback


def add_pine(bm, uv_layer, cx, cy, z0, height=7.2, lean=0.0):
    dx, dy = math.cos(lean) * (height * 0.14), math.sin(lean) * (height * 0.14)
    p0, p1, p2 = (cx, cy, z0 - 0.4), (cx + dx * 0.6, cy + dy * 0.6, z0 + height * 0.45), (cx + dx, cy + dy, z0 + height * 0.85)
    ktl.add_strut(bm, uv_layer, p0, p1, radius=0.22, mat_idx=ktl.MAT_RED_PINE, sides=6)
    ktl.add_strut(bm, uv_layer, p1, p2, radius=0.16, mat_idx=ktl.MAT_RED_PINE, sides=6)
    for f, r, h in ((0.65, 2.2, 0.9), (0.82, 1.8, 0.8), (0.96, 1.25, 0.65)):
        ktl.add_tapered_cylinder(bm, uv_layer, cx + dx * f, cy + dy * f, z0 + height * f - 0.3, z0 + height * f + h, r * 0.85, r, r * 0.4, 8, 11)


def add_hwangpo_sailboat(bm, uv_layer, cx, cy, z_w, rot_z=0.35):
    """Traditional Baekmagang River Hwangpo Dotbae wooden sightseeing boat with golden slatted sails!"""
    ktl.add_oriented_prism(bm, uv_layer, cx, cy, z_w - 0.3, z_w + 0.85, 6.2, 1.75, rot_z, ktl.MAT_RED_PINE, uv_scale=0.22)
    ktl.add_oriented_prism(bm, uv_layer, cx + 4.2 * math.cos(rot_z), cy + 4.2 * math.sin(rot_z), z_w + 0.8, z_w + 1.15, 2.0, 1.2, rot_z, ktl.MAT_RED_PINE, uv_scale=0.25)
    ktl.add_tapered_cylinder(bm, uv_layer, cx, cy, z_w + 0.7, z_w + 7.2, 0.14, 0.12, 0.08, 6, ktl.MAT_RED_PINE)
    # Golden straw-yellow rectangle sail (황포 돛)!
    ktl.add_oriented_prism(bm, uv_layer, cx, cy, z_w + 2.0, z_w + 6.4, 0.08, 2.35, rot_z + 0.25, ktl.MAT_CHOGA_ROOF, uv_scale=0.28)


def build_buyeo_heritage_complex(ter_obj):
    mats = ktl.create_trad_pbr_materials()
    mat_leaf = st2.make_mat("BuyeoLotusPineLeaf", (0.11, 0.32, 0.15), 0.0, 0.86)
    mat_lotus = st2.make_mat("BuyeoLotusPink", (0.94, 0.36, 0.56), 0.0, 0.65, emission=(0.9, 0.3, 0.5), emission_strength=0.12)
    mat_pond = bpy.data.materials.get("HanRiverWater") or st2.make_mat("HanRiverWater", (0.04, 0.34, 0.58), 0.25, 0.10)
    mats.append(mat_leaf)   # 11
    mats.append(mat_lotus)  # 12
    mats.append(mat_pond)   # 13

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # =========================================================================
    # 1. SOUTH HERITAGE ZONE: 궁남지 연못 · 포룡정 · 버드나무 목교 · 연꽃 정원
    # =========================================================================
    gx, gy = 105.0, -1095.0
    zg = ray_z(ter_obj, gx, gy, 2.8)
    # Octagonal dressed granite stone lake rim + shimmering pond water surface inside park basin
    ktl.add_tapered_cylinder(bm, uv, gx, gy, zg - 1.8, zg + 0.58, 76.0, 76.0, 75.0, 24, ktl.MAT_BOULDER_STONE)
    ktl.add_tapered_cylinder(bm, uv, gx, gy, zg + 0.32, zg + 0.48, 73.2, 73.2, 73.2, 24, 13)
    # Central Sacred Island (`방지 중도`) supported by fieldstone ashlar bank (`z = zg + 1.15`)
    ktl.add_tapered_cylinder(bm, uv, gx, gy, zg - 1.2, zg + 1.15, 19.5, 18.8, 18.2, 16, ktl.MAT_BULGUK_GRANITE)

    # Poryongjeong Octagonal-Feel Double-Winged Baekje Royal Pond Pavilion on central island!
    ktl.add_korean_hall(bm, uv, gx, gy, zg + 1.15, width=10.5, depth=10.5, wall_h=3.6, roof_h=4.2, rot_z=0.35, nx_bays=3, ny_bays=3, stylobate_h=0.95, double_roof=True)

    # Graceful Seamless Curved Wooden Bridges (`버드나무 목교`) linking outer rim (74m) -> central island (18m)
    for dir_s in (-1.0, 1.0):
        p_outer = (gx + dir_s * 10.5, gy + dir_s * 73.5)
        p_inner = (gx + dir_s * 2.6, gy + dir_s * 17.5)
        ktl.add_arched_wooden_bridge(bm, uv, p_outer, p_inner, zg + 0.58, zg + 1.18, arch_lift=1.85, width=3.4, n_segs=14)

    # Floating Gungnamji Lotus Pads & Pink Blossoms + Weeping Willows around banks
    for k in range(42):
        a = k * 0.78
        rr = 28.0 + (k % 5) * 8.2
        lx = gx + math.cos(a) * rr
        ly = gy + math.sin(a) * rr
        ktl.add_tapered_cylinder(bm, uv, lx, ly, zg + 0.45, zg + 0.55, 2.4, 2.6, 2.4, 8, 11)
        if k % 2 == 0:
            ktl.add_tapered_cylinder(bm, uv, lx + 0.6, ly - 0.4, zg + 0.55, zg + 1.05, 0.35, 0.65, 0.25, 6, 12)
    for k in range(18):
        a = k * (2.0 * math.pi / 18.0)
        px = gx + math.cos(a) * 84.0
        py = gy + math.sin(a) * 84.0
        pz = ray_z(ter_obj, px, py, zg)
        add_pine(bm, uv, px, py, pz, height=6.5 + (k % 3) * 1.1, lean=a)

    # =========================================================================
    # 2. CENTRAL HERITAGE ZONE: 부여 정림사지 오층석탑 (국보 제9호) & 강당지 · 담장
    # =========================================================================
    jx, jy = 204.2, -18.4
    zj = ray_z(ter_obj, jx, jy, 12.8)
    # Ceremonial Baekje Stone Temple Courtyard Apron (`정림사지 금당·중문지 석축 축대`) + perimeter enclosure walls
    ktl.add_oriented_prism(bm, uv, 204.0, 8.0, zj - 2.5, zj + 0.16, 42.0, 56.0, 0.0, ktl.MAT_BULGUK_GRANITE, uv_scale=0.14)
    # Stepped granite & earthen tile-capped precinct enclosure (`정림사지 담장`)
    for wx, wy, whx, why in (
        (162.5, 8.0, 0.55, 56.0), (245.5, 8.0, 0.55, 56.0), (204.0, 63.5, 42.0, 0.55),
        (181.0, -47.5, 19.0, 0.55), (227.0, -47.5, 19.0, 0.55),
    ):
        ktl.add_oriented_prism(bm, uv, wx, wy, zj, zj + 1.8, whx, why, 0.0, ktl.MAT_BOULDER_STONE, uv_scale=0.22)
        ktl.add_oriented_prism(bm, uv, wx, wy, zj + 1.8, zj + 2.15, whx + 0.16, why + 0.16, 0.0, ktl.MAT_GIWA_ROOF, uv_scale=0.35)
    # Flagship Jeongnimsaji 5-Story Stone Pagoda (`국보 9호`) + Stone Seated Buddha Pavilion (`석불좌상`) + Flank Pine Trees!
    ktl.add_jeongnimsa_pagoda(bm, uv, jx, jy, zj + 0.16, scale=1.18, rot_z=0.0)
    ktl.add_korean_hall(bm, uv, 202.2, 42.0, zj + 0.16, width=18.5, depth=12.5, wall_h=4.2, roof_h=4.8, rot_z=0.0, nx_bays=5, ny_bays=3, stylobate_h=1.1)
    for k_p, (px_j, py_j) in enumerate(((172, -32), (236, -32), (172, 18), (236, 18), (154, -20), (154, 24), (254, 24))):
        add_pine(bm, uv, px_j, py_j, ray_z(ter_obj, px_j, py_j, zj), height=6.8 + (k_p % 3) * 0.9, lean=k_p * 0.8)
    # Dangganjiju flagpoles at South Gate approach + Flanking Hanok Exhibition Pavilions (`정림사지 박물관`)
    for side in (-1.0, 1.0):
        ktl.add_oriented_prism(bm, uv, jx + side * 2.4, jy - 34.0, zj, zj + 4.4, 0.35, 0.35, 0.0, ktl.MAT_PAGODA_GRANITE)
    ktl.add_korean_hall(bm, uv, 258.0, -22.0, zj + 0.1, width=22.0, depth=12.0, wall_h=3.6, roof_h=3.8, rot_z=1.57, nx_bays=5, ny_bays=2, stylobate_h=0.9)

    # =========================================================================
    # 3. NORTH HERITAGE ZONE: 부소산 낙화암 절벽 · 백화정 · 고란사 · 백마강 황포돛배
    # =========================================================================
    # Rugged limestone bluff contours forming Nakhwaam overlooking Baekmagang (blended rock strata + pines)
    z_na = ray_z(ter_obj, 85.0, 1408.0, 38.0)
    # Hexagonal cliff-top Baekhwajeong Pavilion (백화정, 81.1, 1411.5)
    ktl.add_korean_hall(bm, uv, 81.1, 1411.5, z_na + 0.4, width=8.5, depth=8.5, wall_h=3.4, roof_h=3.8, rot_z=0.35, nx_bays=2, ny_bays=2, stylobate_h=0.8)

    # Cliffside Goransa Sanctuary & Waterfront Ferry Pier on Baekmagang shore (193.3, 1462.5)
    z_go = ray_z(ter_obj, 193.3, 1462.5, 16.0)
    ktl.add_korean_hall(bm, uv, 193.3, 1462.5, z_go, width=15.0, depth=10.0, wall_h=3.6, roof_h=3.8, rot_z=-0.25, nx_bays=3, ny_bays=2, stylobate_h=1.4)
    ktl.add_oriented_prism(bm, uv, 246.3, 1502.0, WATER_Z - 2.0, WATER_Z + 0.9, 6.0, 14.0, 0.1, ktl.MAT_RED_PINE, uv_scale=0.22)

    # Traditional Yellow-Sailed Hwangpo Boats sailing right across visible Baekmagang bend beside Nakhwaam!
    for bx_s, by_s, ba_s in ((15.0, 1518.0, 0.25), (125.0, 1525.0, -0.15), (210.0, 1502.0, -0.32), (-85.0, 1498.0, 0.45)):
        ktl.add_oriented_prism(bm, uv, bx_s, by_s, WATER_Z - 0.3, WATER_Z + 1.1, 8.2, 2.2, ba_s, ktl.MAT_RED_PINE, uv_scale=0.20)
        ktl.add_tapered_cylinder(bm, uv, bx_s, by_s, WATER_Z + 0.9, WATER_Z + 9.2, 0.16, 0.14, 0.10, 6, ktl.MAT_RED_PINE)
        ktl.add_oriented_prism(bm, uv, bx_s, by_s, WATER_Z + 2.4, WATER_Z + 8.4, 0.10, 3.1, ba_s + 0.22, ktl.MAT_CHOGA_ROOF, uv_scale=0.25)

    # Pine grove wrapping Busosanseong hilltop & Goransa cliff trail
    for k in range(22):
        a = k * 0.65
        px = 135.0 + math.cos(a) * (45.0 + (k % 4) * 28.0)
        py = 1365.0 + math.sin(a) * (35.0 + (k % 3) * 22.0)
        if py > 1425.0:
            py -= 65.0
        pz = ray_z(ter_obj, px, py, 22.0)
        if pz > WATER_Z + 2.0:
            add_pine(bm, uv, px, py, pz, height=7.2 + (k % 3) * 1.1, lean=a)

    bm.normal_update()
    mesh = bpy.data.meshes.new("BuyeoHeritageMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("BuyeoHeritageComplex", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.scene.collection.objects.link(obj)
    print(f"Sculpted BuyeoHeritageComplex: {len(mesh.vertices)} verts, {len(mesh.polygons)} polys", flush=True)


def build():
    trad_key = prepare_buyeo_osm_and_elev()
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
            water_z=WATER_Z,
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
    sculpt_buyeo_terrain(ter_obj)
    def _buyeo_biome(cx, cy, avg_z, z_span):
        if avg_z < WATER_Z + 0.05:
            return (0.04, 0.16, 0.28, 1.0)
        n = 0.015 * math.sin(cx * 0.05 + cy * 0.07)
        d_cliff = math.hypot((cx - 95.0) / 72.0, (cy - 1425.0) / 28.0) + 0.16 * math.sin(cx * 0.09)
        if d_cliff < 1.0 and z_span >= 5.2 and cy >= 1395.0:
            return (0.45 + n, 0.42 + n, 0.37 + n, 1.0)  # Organic steep Nakhwaam rock ledges only!
        if math.hypot(cx - 105.0, cy - (-1095.0)) <= 240.0:
            return (0.15 + n, 0.43 + n, 0.17 + n, 1.0)  # Lush Gungnamji park lawn
        if math.hypot(cx - 208.0, cy - 12.0) <= 155.0:
            return (0.15 + n, 0.41 + n, 0.17 + n, 1.0)  # Jeongnimsaji sanctuary grass
        if cy >= 900.0:
            if avg_z < WATER_Z + 2.2:
                return (0.72 + n, 0.65 + n, 0.50 + n, 1.0)  # Geumgang riverside sand
            return (0.14 + n, 0.39 + n, 0.16 + n, 1.0)      # Busosanseong mountain greens
        return None
    ktl.paint_terrain_biomes(ter_obj, _buyeo_biome)
    build_buyeo_heritage_complex(ter_obj)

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
