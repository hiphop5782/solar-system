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

KEY = "kr_andong_hahoe"
OUT_GLB = "kr-andong-hahoe.glb"
LAT0 = 36.5390
LON0 = 128.5180
X_MIN, X_MAX = -1060.0, 1060.0
Y_MIN, Y_MAX = -1060.0, 1060.0
BASE_ELEV = 74.0
WATER_Z = -3.2  # 70.8m Nakdong River level winding around the Hahoe S-bend plateau (~84m = +10m)

YANG_KEYWORDS = (
    "북촌", "남촌", "하동", "양진", "충효", "화경당", "원지", "빈연",
    "담연", "옥연", "화천", "겸암", "영모", "주일재", "염행당", "민현재",
    "후소당", "작천", "exhibition", "하중재", "상봉정", "연화사"
)


def _oriented_bbox(pts):
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    best_len = 0.0
    best_ang = 0.0
    for i in range(len(pts)):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % len(pts)]
        dx, dy = x1 - x0, y1 - y0
        ln = math.hypot(dx, dy)
        if ln > best_len:
            best_len = ln
            best_ang = math.atan2(dy, dx)
    ca, sa = math.cos(-best_ang), math.sin(-best_ang)
    lxs = [(p[0] - cx) * ca - (p[1] - cy) * sa for p in pts]
    lys = [(p[0] - cx) * sa + (p[1] - cy) * ca for p in pts]
    w = max(4.2, min(30.0, max(lxs) - min(lxs)))
    d = max(3.4, min(20.0, max(lys) - min(lys)))
    if d > w:
        w, d = d, w
        best_ang += math.pi * 0.5
    # Approximate polygon shoelace area
    area = 0.0
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        area += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1]
    area = abs(area) * 0.5
    return cx, cy, w, d, best_ang, area


def prepare_hahoe_osm_and_elev():
    """Extracts Hahoe's ~340 OSM village houses into Hanok (Giwa) & Choga (Straw) descriptors and strips coarse concrete OSM boxes."""
    osm_in = os.path.join(SCRATCH, f"osm_{KEY}.json")
    elev_in = os.path.join(SCRATCH, f"elev_{KEY}.json")
    osm_out = os.path.join(SCRATCH, f"osm_trad_{KEY}.json")
    elev_out = os.path.join(SCRATCH, f"elev_trad_{KEY}.json")

    cos_lat = math.cos(math.radians(LAT0))
    to_xy = lambda g: ((g["lon"] - LON0) * 111320.0 * cos_lat, (g["lat"] - LAT0) * 111320.0)

    with open(osm_in, "r", encoding="utf-8") as f:
        osm = json.load(f)

    def in_heritage_zone(cx, cy):
        return -780.0 <= cx <= 780.0 and -760.0 <= cy <= 860.0

    houses = []
    filtered = []
    for el in osm.get("elements", []):
        t = el.get("tags", {}) or {}
        if el.get("type") == "way" and t.get("building"):
            pts = [to_xy(g) for g in el.get("geometry", [])]
            if len(pts) >= 3:
                cx, cy, w, d, ang, area = _oriented_bbox(pts)
                if in_heritage_zone(cx, cy):
                    nm = t.get("name", "")
                    is_yangban = any(k in nm for k in YANG_KEYWORDS) or area >= 66.0 or w >= 10.6
                    houses.append({
                        "cx": cx, "cy": cy, "w": w, "d": d,
                        "ang": ang, "area": area, "name": nm,
                        "kind": "giwa" if is_yangban else "choga",
                    })
                    continue
        if el.get("type") == "relation" and t.get("building"):
            pts = [to_xy(g) for m in el.get("members", []) for g in m.get("geometry", [])]
            if len(pts) >= 3:
                cx, cy, w, d, ang, area = _oriented_bbox(pts)
                if in_heritage_zone(cx, cy):
                    houses.append({
                        "cx": cx, "cy": cy, "w": w, "d": d,
                        "ang": ang, "area": area, "name": t.get("name", ""),
                        "kind": "giwa",
                    })
                    continue
        filtered.append(el)

    with open(osm_out, "w", encoding="utf-8") as f:
        json.dump({"elements": filtered, "pois": []}, f, ensure_ascii=False)
    with open(elev_in, "r", encoding="utf-8") as f:
        ev = json.load(f)
    with open(elev_out, "w", encoding="utf-8") as f:
        json.dump(ev, f)

    print(f"Prepared Hahoe Village: converted {len(houses)} OSM buildings ({sum(h['kind']=='giwa' for h in houses)} Giwa, {sum(h['kind']=='choga' for h in houses)} Choga)", flush=True)
    return f"trad_{KEY}", houses


def sculpt_hahoe_terrain(ter_obj):
    """Carves smooth Nakdong River channel, preserves Mansongjeong white sandbar, levels Village plateau slightly, and sculpts sheer Buyongdae Cliff."""
    if not ter_obj or not ter_obj.data:
        return
    verts = ter_obj.data.vertices

    for v in verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 1. Sculpt iconic towering Buyongdae Cliff (부용대, (-145, 445)) facing south over Nakdong River!
        # Cliff rises steeply north of y = 390 to +52m peak around (-145, 465) and tapers north/west
        dx_b = (x - (-145.0)) / 125.0
        dy_b = (y - 475.0) / 85.0
        d2_cliff = dx_b * dx_b + dy_b * dy_b
        if y >= 375.0 and d2_cliff < 1.35:
            # Steep southern face wall ramping sharply upward between y=375..425!
            south_ramp = max(0.0, min(1.0, (y - 375.0) / 48.0))
            ridge_f = math.exp(-d2_cliff * 2.1)
            z = max(z, WATER_Z + 1.0 + 52.0 * ridge_f * south_ramp)

        # 2. Gentle flat village terrace core around Hahoe plateau (|x|<210, |y|<145)
        r_vil = math.hypot(x / 230.0, y / 160.0)
        if r_vil < 1.15 and z > WATER_Z + 2.0:
            w = max(0.0, min(1.0, (1.15 - r_vil) / 0.35))
            w = w * w * (3.0 - 2.0 * w)
            target_vil = 9.5 + (y * 0.005)
            z = z * (1.0 - 0.55 * w) + target_vil * (0.55 * w)

        # 3. Cleanly seat Nakdong Riverbed vertices well below WATER_Z (-3.2m -> deepen low z < -1.5m)
        # Excluding Mansongjeong Pine Grove sandy bank (-280..40, 130..235)
        in_sand = (-295.0 <= x <= 20.0 and 130.0 <= y <= 238.0)
        if not in_sand and z < WATER_Z + 1.6 and y < 378.0:
            z = min(z, WATER_Z - 2.8)
        elif in_sand:
            z = max(z, WATER_Z + 2.2)

        v.co.z = z
    ter_obj.data.update()


def ray_z(ter_obj, x, y, fallback=9.0):
    if not ter_obj:
        return fallback
    hit, loc, _n, _idx = ter_obj.ray_cast((x, y, 500.0), (0.0, 0.0, -1.0))
    return float(loc.z) if hit else fallback


def add_pine_or_zelkova(bm, uv_layer, cx, cy, z0, height=7.0, is_zelkova=False, lean=0.0):
    mat_foliage = 11  # HahoePineZelkovaFoliage
    if is_zelkova:
        # Ancient gnarled Samsindang Sacred Zelkova (삼신당 느티나무, 600-year giant multi-bough canopy)
        ktl.add_tapered_cylinder(bm, uv_layer, cx, cy, z0 - 0.5, z0 + height * 0.45, 0.85, 0.68, 0.78, 10, ktl.MAT_RED_PINE)
        for ang_b in (0.3, 1.8, 3.3, 4.9):
            bx = cx + math.cos(ang_b) * 3.8
            by = cy + math.sin(ang_b) * 3.8
            bz = z0 + height * 0.72
            ktl.add_strut(bm, uv_layer, (cx, cy, z0 + height * 0.38), (bx, by, bz), radius=0.38, mat_idx=ktl.MAT_RED_PINE, sides=7)
            ktl.add_tapered_cylinder(bm, uv_layer, bx, by, bz - 0.8, bz + 2.8, 3.6, 4.2, 1.8, 10, mat_foliage)
        ktl.add_tapered_cylinder(bm, uv_layer, cx, cy, z0 + height * 0.60, z0 + height * 1.05, 5.2, 6.2, 2.5, 12, mat_foliage)
        # Octagonal stone sacred shrine enclosure (`금줄 석단`)
        ktl.add_tapered_cylinder(bm, uv_layer, cx, cy, z0 - 0.3, z0 + 0.75, 4.6, 4.6, 4.5, 8, ktl.MAT_BULGUK_GRANITE)
    else:
        dx = math.cos(lean) * (height * 0.14)
        dy = math.sin(lean) * (height * 0.14)
        p0 = (cx, cy, z0 - 0.4)
        p1 = (cx + dx * 0.55, cy + dy * 0.55, z0 + height * 0.48)
        p2 = (cx + dx, cy + dy, z0 + height * 0.86)
        ktl.add_strut(bm, uv_layer, p0, p1, radius=0.22, mat_idx=ktl.MAT_RED_PINE, sides=6)
        ktl.add_strut(bm, uv_layer, p1, p2, radius=0.16, mat_idx=ktl.MAT_RED_PINE, sides=6)
        for off_h, r_c, h_c in ((0.65, 2.0, 0.9), (0.82, 1.65, 0.8), (0.96, 1.15, 0.65)):
            ktl.add_tapered_cylinder(bm, uv_layer, cx + dx * off_h, cy + dy * off_h, z0 + height * off_h - 0.3, z0 + height * off_h + h_c, r_c * 0.85, r_c, r_c * 0.35, 8, mat_foliage)


def add_doldam_wall(bm, uv_layer, ter_obj, p0, p1, h=1.85):
    """Authentic Korean earthen mud-and-stone village lane wall (돌담길) crowned with curving dark Giwa tile coping!"""
    n_segs = max(2, int(math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 8.0))
    for i in range(n_segs):
        u0, u1 = i / n_segs, (i + 1) / n_segs
        ax = p0[0] + (p1[0] - p0[0]) * u0
        ay = p0[1] + (p1[1] - p0[1]) * u0
        bx = p0[0] + (p1[0] - p0[0]) * u1
        by = p0[1] + (p1[1] - p0[1]) * u1
        mx, my = 0.5 * (ax + bx), 0.5 * (ay + by)
        hl = 0.5 * math.hypot(bx - ax, by - ay) + 0.12
        ang = math.atan2(by - ay, bx - ax)
        zm = ray_z(ter_obj, mx, my, 9.0)
        ktl.add_oriented_prism(bm, uv_layer, mx, my, zm - 0.8, zm + 0.45, hl, 0.34, ang, ktl.MAT_BOULDER_STONE, uv_scale=0.28)
        ktl.add_oriented_prism(bm, uv_layer, mx, my, zm + 0.45, zm + h, hl, 0.28, ang, ktl.MAT_PLASTER_WALL, uv_scale=0.28)
        ktl.add_oriented_prism(bm, uv_layer, mx, my, zm + h, zm + h + 0.24, hl + 0.08, 0.42, ang, ktl.MAT_GIWA_ROOF, uv_scale=0.35)


def add_wooden_ferryboat(bm, uv_layer, cx, cy, z_w, rot_z=0.3):
    """Traditional Nakdong River wooden ferryboat (`황포나룻배`) & wooden dock."""
    ktl.add_oriented_prism(bm, uv_layer, cx, cy, z_w - 0.25, z_w + 0.45, 3.6, 1.05, rot_z, ktl.MAT_RED_PINE, uv_scale=0.28)
    ktl.add_oriented_prism(bm, uv_layer, cx + 2.5 * math.cos(rot_z), cy + 2.5 * math.sin(rot_z), z_w + 0.45, z_w + 0.65, 1.2, 0.8, rot_z, ktl.MAT_RED_PINE, uv_scale=0.35)
    ktl.add_tapered_cylinder(bm, uv_layer, cx, cy, z_w + 0.35, z_w + 4.4, 0.09, 0.08, 0.06, 6, ktl.MAT_RED_PINE)
    ktl.add_oriented_prism(bm, uv_layer, cx, cy, z_w + 1.1, z_w + 3.9, 0.06, 1.5, rot_z + 0.25, ktl.MAT_CHOGA_ROOF, uv_scale=0.3)


def build_hahoe_heritage_complex(ter_obj, houses):
    mats = ktl.create_trad_pbr_materials()
    mat_foliage = st2.make_mat("HahoeForestLeaf", (0.11, 0.31, 0.14), 0.0, 0.86)
    mat_sand = st2.make_mat("MansongjeongSand", (0.76, 0.67, 0.50), 0.0, 0.94)
    mats.append(mat_foliage) # 11
    mats.append(mat_sand)    # 12

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # =========================================================================
    # 1. ALL ~300 OSM VILLAGE HOUSES -> AUTHENTIC GIWA MANORS & GOLDEN CHOGA COTTAGES!
    # =========================================================================
    for idx_h, h in enumerate(houses):
        cx, cy, w, d, ang, kind = h["cx"], h["cy"], h["w"], h["d"], h["ang"], h["kind"]
        z0 = ray_z(ter_obj, cx, cy, 9.5)
        if z0 < WATER_Z + 0.6:
            z0 = WATER_Z + 1.2
        if kind == "giwa":
            nx_b = max(2, min(6, int(round(w / 3.4))))
            ny_b = max(1, min(3, int(round(d / 3.4))))
            wall_h = 2.7 + (0.6 if w >= 14.0 else 0.0)
            roof_h = 2.4 + (w * 0.08)
            ktl.add_korean_hall(
                bm, uv, cx, cy, z0,
                width=w, depth=d, wall_h=wall_h, roof_h=roof_h,
                rot_z=ang, nx_bays=nx_b, ny_bays=ny_b, stylobate_h=0.55,
                double_roof=False, front_stairs=(w >= 13.0), add_rafters=(w >= 13.0),
            )
        else:
            ktl.add_choga_house(
                bm, uv, cx, cy, z0,
                width=w, depth=d, wall_h=2.2, roof_h=1.85 + (idx_h % 3) * 0.16, rot_z=ang
            )

    # =========================================================================
    # 2. HERO NATIONAL TREASURE MANORS, BUYONGDAE CLIFF PAVILION & OGYEONJEONGSA
    # =========================================================================
    # Buyongdae Cliff Natural Pine Crown (-142, 442) facing Nakdong River across emerald valley
    z_buyong = ray_z(ter_obj, -142.0, 442.0, WATER_Z + 48.0)
    ktl.add_korean_hall(bm, uv, -142.0, 442.0, z_buyong + 0.2, width=9.5, depth=7.2, wall_h=3.2, roof_h=3.4, rot_z=-0.22, nx_bays=3, ny_bays=2, stylobate_h=0.95)
    for k in range(14):
        ka = k * 0.9
        bx = -145.0 + math.cos(ka) * (18.0 + (k % 3) * 14.0)
        by = 452.0 + math.sin(ka) * (10.0 + (k % 2) * 12.0)
        if by > 410.0:
            bz = ray_z(ter_obj, bx, by, z_buyong)
            add_pine_or_zelkova(bm, uv, bx, by, bz, height=7.2 + (k % 3) * 1.1, is_zelkova=False, lean=ka)

    # Ogyeonjeongsa (옥연정사, (4.0, 494.1)) & Hwacheon Seowon (화천서원, (2.8, 633.3)) on the northern riverside bluff
    z_ok = ray_z(ter_obj, 4.0, 494.1, 12.0)
    ktl.add_korean_hall(bm, uv, 4.0, 494.1, z_ok, width=16.0, depth=10.5, wall_h=3.4, roof_h=3.6, rot_z=0.15, nx_bays=4, ny_bays=2, stylobate_h=1.4)
    z_hw = ray_z(ter_obj, 2.8, 633.3, 14.0)
    ktl.add_korean_hall(bm, uv, 2.8, 633.3, z_hw, width=22.0, depth=12.0, wall_h=3.8, roof_h=4.0, rot_z=0.05, nx_bays=5, ny_bays=2, stylobate_h=1.5)

    # =========================================================================
    # 3. TRADITIONAL DOLDAM VILLAGE WALLS, SAMSINDANG SACRED TREE & MANSONGJEONG PINES
    # =========================================================================
    # Signature Hahoe earthen walls along main historic lane (-80..+120)
    wall_runs = [
        ((-85, 28), (-25, 28)), ((-25, 28), (15, 62)), ((15, 62), (75, 58)),
        ((-65, -25), (15, -22)), ((15, -22), (82, -55)), ((82, -55), (118, -5)),
        ((-15, 68), (-15, 98)), ((-15, 98), (38, 98)), ((38, 98), (38, 64)),
    ]
    for p0, p1 in wall_runs:
        add_doldam_wall(bm, uv, ter_obj, p0, p1)

    # 600-year Samsindang Sacred Zelkova Tree (-50.4, 42.6) at exact heart of Hahoe
    z_sam = ray_z(ter_obj, -50.4, 42.6, 10.0)
    add_pine_or_zelkova(bm, uv, -50.4, 42.6, z_sam, height=13.5, is_zelkova=True)

    # Mansongjeong Pine Grove (만송정 송림) & White Nakdong Sandbar Bank (-260..-20, 138..228)
    for k in range(36):
        ang_k = (k / 35.0)
        px = -260.0 + ang_k * 245.0 + ((k % 3) - 1.0) * 14.0
        py = 165.0 + math.sin(ang_k * math.pi) * 42.0 + ((k % 4) - 1.5) * 11.0
        pz = ray_z(ter_obj, px, py, WATER_Z + 2.5)
        add_pine_or_zelkova(bm, uv, px, py, pz, height=7.8 + (k % 5) * 1.1, is_zelkova=False, lean=k * 0.9)

    # Mansongjeong golden-white river sandbar beach ribbon along NW & NE shoreline
    for sx, sy, hx_s, hy_s, ang_s in (
        (-165.0, 228.0, 95.0, 22.0, 0.25),
        (165.0, 260.0, 90.0, 20.0, -0.35),
        (-340.0, 85.0, 22.0, 95.0, 0.15),
    ):
        zs = ray_z(ter_obj, sx, sy, WATER_Z + 1.0)
        ktl.add_oriented_prism(bm, uv, sx, sy, WATER_Z - 1.8, min(WATER_Z + 1.1, zs + 0.3), hx_s, hy_s, ang_s, 12, uv_scale=0.08)

    # Traditional Wooden Pier & Hwangpo Ferryboats between Mansongjeong <-> Buyongdae
    ktl.add_oriented_prism(bm, uv, -162.0, 242.0, WATER_Z - 1.5, WATER_Z + 0.75, 4.0, 12.0, 0.15, ktl.MAT_RED_PINE, uv_scale=0.25)
    ktl.add_oriented_prism(bm, uv, -148.0, 382.0, WATER_Z - 1.5, WATER_Z + 0.75, 4.0, 10.0, 0.10, ktl.MAT_RED_PINE, uv_scale=0.25)
    add_wooden_ferryboat(bm, uv, -155.0, 312.0, WATER_Z, rot_z=1.35)
    add_wooden_ferryboat(bm, uv, -110.0, 338.0, WATER_Z, rot_z=0.55)

    bm.normal_update()
    mesh = bpy.data.meshes.new("HahoeVillageHeritageMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("HahoeHeritageVillage", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.scene.collection.objects.link(obj)
    print(f"Sculpted HahoeHeritageVillage: {len(mesh.vertices)} verts, {len(mesh.polygons)} polys", flush=True)


def build():
    trad_key, houses = prepare_hahoe_osm_and_elev()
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
    sculpt_hahoe_terrain(ter_obj)
    def _hahoe_biome(cx, cy, avg_z, z_span):
        if avg_z < WATER_Z + 0.05:
            return (0.04, 0.16, 0.28, 1.0)
        n = 0.015 * math.sin(cx * 0.05 + cy * 0.07)
        # Golden-white sandy river beaches along peninsula shores
        if avg_z < WATER_Z + 3.0 and (-380.0 <= cx <= 380.0 and -280.0 <= cy <= 360.0):
            return (0.74 + n, 0.66 + n, 0.50 + n, 1.0)
        # Rugged exposed grey/ochre granite cliff face on sheer Buyongdae bluff
        if -265.0 <= cx <= -25.0 and 382.0 <= cy <= 475.0 and z_span >= 4.2:
            return (0.44 + n, 0.41 + n, 0.37 + n, 1.0)
        # Warm traditional Korean yellow-clay earth alleys inside Hahoe Village core
        if math.hypot(cx / 285.0, cy / 195.0) <= 1.0:
            return (0.52 + n, 0.45 + n, 0.33 + n, 1.0)
        # Lush emerald hills, farms & Mansongjeong meadow
        return (0.15 + n, 0.40 + n, 0.17 + n, 1.0)
    ktl.paint_terrain_biomes(ter_obj, _hahoe_biome)
    build_hahoe_heritage_complex(ter_obj, houses)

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
