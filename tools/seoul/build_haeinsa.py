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

KEY = "kr_hapcheon_haeinsa"
OUT_GLB = "kr-hapcheon-haeinsa.glb"
LAT0 = 35.8013
LON0 = 128.0981
X_MIN, X_MAX = -850.0, 850.0
Y_MIN, Y_MAX = -850.0, 850.0
BASE_ELEV = 610.0  # Gatehouse ~+10m, Courtyards +20..+36m, Janggyeong Panjeon +43.5m
WATER_Z = -60.0
AXIS_ANG = math.radians(32.0)  # True Gayasan temple sacred ascent vector (+32 deg CCW from East)


def _rot(lx, ly, cx=0.0, cy=0.0, ang=AXIS_ANG):
    ca, sa = math.cos(ang), math.sin(ang)
    return cx + lx * ca - ly * sa, cy + lx * sa + ly * ca


def _oriented_bbox(pts):
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    bl, ba = 0.0, 0.0
    for i in range(len(pts)):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % len(pts)]
        ln = math.hypot(x1 - x0, y1 - y0)
        if ln > bl:
            bl, ba = ln, math.atan2(y1 - y0, x1 - x0)
    ca, sa = math.cos(-ba), math.sin(-ba)
    lxs = [(p[0] - cx) * ca - (p[1] - cy) * sa for p in pts]
    lys = [(p[0] - cx) * sa + (p[1] - cy) * ca for p in pts]
    w = max(5.0, min(66.0, max(lxs) - min(lxs)))
    d = max(4.2, min(28.0, max(lys) - min(lys)))
    if d > w:
        w, d = d, w
        ba += math.pi * 0.5
    return cx, cy, w, d, ba


def prepare_haeinsa_osm_and_elev():
    """Extracts temple halls inside Haeinsa sanctuary & strips coarse OSM boxes so stepped stone terraces + Dancheong halls shine cleanly."""
    osm_in = os.path.join(SCRATCH, f"osm_{KEY}.json")
    elev_in = os.path.join(SCRATCH, f"elev_{KEY}.json")
    osm_out = os.path.join(SCRATCH, f"osm_trad_{KEY}.json")
    elev_out = os.path.join(SCRATCH, f"elev_trad_{KEY}.json")

    cos_lat = math.cos(math.radians(LAT0))
    to_xy = lambda g: ((g["lon"] - LON0) * 111320.0 * cos_lat, (g["lat"] - LAT0) * 111320.0)

    def in_sanctuary(cx, cy):
        return -520.0 <= cx <= 420.0 and -420.0 <= cy <= 460.0

    with open(osm_in, "r", encoding="utf-8") as f:
        osm = json.load(f)

    side_halls = []
    hero_names = ("대적광전", "장경판전", "구광루", "해탈문", "봉황문", "일주문", "대비로전", "종각", "명부전", "관음전")
    filtered = []
    skipped = 0
    for el in osm.get("elements", []):
        t = el.get("tags", {}) or {}
        if el.get("type") == "way":
            pts = [to_xy(g) for g in el.get("geometry", [])]
            if pts:
                cx = sum(p[0] for p in pts) / len(pts)
                cy = sum(p[1] for p in pts) / len(pts)
                if in_sanctuary(cx, cy) and t.get("building") and len(pts) >= 3:
                    nm = t.get("name", "")
                    if not any(hk in nm for hk in hero_names) and (-200.0 <= cx <= 165.0 and -230.0 <= cy <= 210.0):
                        ocx, ocy, ow, od, oang = _oriented_bbox(pts)
                        side_halls.append({"cx": ocx, "cy": ocy, "w": ow, "d": od, "ang": oang, "name": nm})
                    skipped += 1
                    continue
                if in_sanctuary(cx, cy) and (t.get("historic") or t.get("highway") in ("steps", "footway", "path")):
                    skipped += 1
                    continue
        if el.get("type") == "relation" and t.get("building"):
            pts = [to_xy(g) for m in el.get("members", []) for g in m.get("geometry", [])]
            if pts:
                cx = sum(p[0] for p in pts) / len(pts)
                cy = sum(p[1] for p in pts) / len(pts)
                if in_sanctuary(cx, cy):
                    skipped += 1
                    continue
        filtered.append(el)

    with open(osm_out, "w", encoding="utf-8") as f:
        json.dump({"elements": filtered, "pois": []}, f, ensure_ascii=False)
    with open(elev_in, "r", encoding="utf-8") as f:
        ev = json.load(f)
    with open(elev_out, "w", encoding="utf-8") as f:
        json.dump(ev, f)

    print(f"Prepared Haeinsa OSM: skipped {skipped} sanctuary boxes, captured {len(side_halls)} side Hanok pavilions", flush=True)
    return f"trad_{KEY}", side_halls


def sculpt_haeinsa_terraces(ter_obj):
    """Sculpts Haeinsa's 4 ascending Gayasan terraces along AXIS_ANG = +32 deg NE cleanly into the 160x160 terrain grid."""
    if not ter_obj or not ter_obj.data:
        return
    # Local axis rotated +32 deg (u = ascending NE along mountain ridge; v = across NW-SE hall frontage)
    ca, sa = math.cos(-AXIS_ANG), math.sin(-AXIS_ANG)

    def to_uv(wx, wy):
        # Origin placed right near Daejeokgwangjeon center (17.2, 8.8) -> u=0..60 climbs into Janggyeong Panjeon!
        dx, dy = wx - 17.2, wy - 8.8
        return dx * ca - dy * sa, dx * sa + dy * ca

    # Terrace tiers along u axis:
    # u in [-132..-92]: Bonghwangmun/Haetalmun entrance terrace (+22.5m)
    # u in [-92..-42]: Gugwangnu Middle Courtyard (+27.5m)
    # u in [-42..+26]: Daejeokgwangjeon Grand Courtyard (+35.5m)
    # u in [+26..+78]: Janggyeong Panjeon Sacred UNESCO Terrace (+43.0m)
    for v in ter_obj.data.vertices:
        u, lat_v = to_uv(v.co.x, v.co.y)
        if -146.0 <= u <= 92.0 and -66.0 <= lat_v <= 66.0:
            edge_v = min(lat_v - (-56.0), 56.0 - lat_v)
            edge_u = min(u - (-134.0), 80.0 - u)
            edge_d = min(edge_v, edge_u)
            blend = max(0.0, min(1.0, (edge_d + 12.0) / 12.0))
            blend = blend * blend * (3.0 - 2.0 * blend)

            if u < -94.0:
                tz = 22.5
            elif u < -90.0:
                t = (u + 94.0) / 4.0
                tz = 22.5 * (1.0 - t) + 27.5 * t
            elif u < -44.0:
                tz = 27.5
            elif u < -40.0:
                t = (u + 44.0) / 4.0
                tz = 27.5 * (1.0 - t) + 35.5 * t
            elif u < 24.0:
                tz = 35.5
            elif u < 28.0:
                t = (u - 24.0) / 4.0
                tz = 35.5 * (1.0 - t) + 43.0 * t
            else:
                tz = 43.0
            v.co.z = v.co.z * (1.0 - blend) + tz * blend

    ter_obj.data.update()


def ray_z(ter_obj, x, y, fallback=20.0):
    if not ter_obj:
        return fallback
    hit, loc, _n, _idx = ter_obj.ray_cast((x, y, 500.0), (0.0, 0.0, -1.0))
    return float(loc.z) if hit else fallback


def add_stone_wall(bm, uv_layer, p0, p1, z_bot, z_top, thick=1.8):
    v0, v1 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
    d = v1 - v0
    if d.length < 0.2:
        return
    ang = math.atan2(d.y, d.x)
    mid = 0.5 * (v0 + v1)
    h_b = (z_top - z_bot) * 0.45
    ktl.add_oriented_prism(bm, uv_layer, mid.x, mid.y, z_bot - 4.5, z_bot + h_b, d.length * 0.5, thick * 0.55, ang, ktl.MAT_BOULDER_STONE, uv_scale=0.22)
    ktl.add_oriented_prism(bm, uv_layer, mid.x, mid.y, z_bot + h_b, z_top + 0.12, d.length * 0.5, thick * 0.48, ang, ktl.MAT_BULGUK_GRANITE, uv_scale=0.20)


def add_draped_path(bm, uv_layer, ter_obj, pts, half_w=3.4, z_off=0.35):
    sampled = []
    for i in range(len(pts) - 1):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        n = max(2, int(math.hypot(bx - ax, by - ay) / 3.5))
        for k in range(n if i < len(pts) - 2 else n + 1):
            t = k / n
            sampled.append((ax + (bx - ax) * t, ay + (by - ay) * t))
    rings = []
    for i, (x, y) in enumerate(sampled):
        x0, y0 = sampled[max(0, i - 1)]
        x1, y1 = sampled[min(len(sampled) - 1, i + 1)]
        tx, ty = x1 - x0, y1 - y0
        tl = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / tl, tx / tl
        zl = ray_z(ter_obj, x - nx * half_w, y - ny * half_w, 12.0) + z_off
        zc = ray_z(ter_obj, x, y, 12.0) + z_off + 0.06
        zr = ray_z(ter_obj, x + nx * half_w, y + ny * half_w, 12.0) + z_off
        rings.append((
            bm.verts.new((x - nx * (half_w + 0.4), y - ny * (half_w + 0.4), zl - 0.65)),
            bm.verts.new((x - nx * half_w, y - ny * half_w, zl)),
            bm.verts.new((x, y, zc)),
            bm.verts.new((x + nx * half_w, y + ny * half_w, zr)),
            bm.verts.new((x + nx * (half_w + 0.4), y + ny * (half_w + 0.4), zr - 0.65)),
        ))
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for idx0, idx1, mat in ((0, 1, ktl.MAT_BOULDER_STONE), (1, 2, ktl.MAT_BULGUK_GRANITE), (2, 3, ktl.MAT_BULGUK_GRANITE), (3, 4, ktl.MAT_BOULDER_STONE)):
            f = bm.faces.new((a[idx0], a[idx1], b[idx1], b[idx0]))
            f.material_index = mat
    bm.normal_update()
    ktl._set_box_uv(bm, uv_layer, [v for r in rings for v in r], 0.14)


def add_pine(bm, uv_layer, cx, cy, z0, height=7.8, lean=0.0, seed=0.0):
    ktl.add_natural_pine_tree(
        bm, uv_layer, cx, cy, z0,
        ktl.MAT_RED_PINE, 11, 12,
        height=height, lean_ang=lean, seed=seed,
    )


def build_haeinsa_heritage_complex(ter_obj, side_halls):
    mats = ktl.create_trad_pbr_materials()
    mat_leaf = st2.make_mat("GayasanPineFoliage", (0.10, 0.28, 0.13), 0.0, 0.86)
    mat_leaf_mid = st2.make_mat("GayasanPineFoliageMid", (0.17, 0.41, 0.19), 0.0, 0.84)
    mats.append(mat_leaf)     # 11
    mats.append(mat_leaf_mid) # 12

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # Coordinate frame around Daejeokgwangjeon (17.2, 8.8) aligned to +32 deg NE ascent
    OX, OY = 17.2, 8.8
    HALL_ANG = AXIS_ANG + math.pi * 0.5  # Facade faces SW (-148 deg) overlooking stepped courtyards!
    def hpt(u, v):
        return _rot(u, v, OX, OY, AXIS_ANG)

    z1, z2, z3, z4 = 22.5, 27.5, 35.5, 43.0

    # =========================================================================
    # 1. FOUR STEPPED GAYASAN STONE TERRACE RETAINING WALLS & FLAGSTONE SLABS
    # =========================================================================
    # Terrace 4 front wall (u = +26, ascending from Daejeokgwangjeon z3=35.5 -> Janggyeong Panjeon z4=43.0)
    add_stone_wall(bm, uv, hpt(26.0, -48.0), hpt(26.0, -5.0), z3, z4, thick=1.8)
    add_stone_wall(bm, uv, hpt(26.0, +5.0), hpt(26.0, +48.0), z3, z4, thick=1.8)
    add_stone_wall(bm, uv, hpt(26.0, -48.0), hpt(74.0, -48.0), z3, z4, thick=1.6)
    add_stone_wall(bm, uv, hpt(26.0, +48.0), hpt(74.0, +48.0), z3, z4, thick=1.6)
    add_stone_wall(bm, uv, hpt(74.0, -48.0), hpt(74.0, +48.0), z4, z4 + 2.5, thick=1.4)
    ktl.add_oriented_prism(bm, uv, *hpt(50.0, 0.0), z3 - 2.0, z4 + 0.08, 24.0, 47.8, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.14)
    ktl.add_stone_bridge_stairs(bm, uv, *hpt(26.0, 0.0), z3, z4, width=7.5, length=8.5, rot_z=AXIS_ANG - math.pi * 0.5, n_steps=16, arch=False)

    # Terrace 3 front wall (u = -42, ascending from Gugwangnu z2=27.5 -> Daejeokgwangjeon Courtyard z3=35.5)
    add_stone_wall(bm, uv, hpt(-42.0, -54.0), hpt(-42.0, -5.0), z2, z3, thick=2.0)
    add_stone_wall(bm, uv, hpt(-42.0, +5.0), hpt(-42.0, +54.0), z2, z3, thick=2.0)
    add_stone_wall(bm, uv, hpt(-42.0, -54.0), hpt(26.0, -54.0), z2, z3, thick=1.8)
    add_stone_wall(bm, uv, hpt(-42.0, +54.0), hpt(26.0, +54.0), z2, z3, thick=1.8)
    ktl.add_oriented_prism(bm, uv, *hpt(-8.0, 0.0), z2 - 2.5, z3 + 0.08, 33.8, 53.8, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.14)
    ktl.add_stone_bridge_stairs(bm, uv, *hpt(-42.0, 0.0), z2, z3, width=7.8, length=9.5, rot_z=AXIS_ANG - math.pi * 0.5, n_steps=18, arch=False)

    # Terrace 2 front wall (u = -92, Bonghwangmun/Haetalmun z1=22.5 -> Gugwangnu yard z2=27.5)
    add_stone_wall(bm, uv, hpt(-92.0, -52.0), hpt(-92.0, -4.5), z1, z2, thick=1.8)
    add_stone_wall(bm, uv, hpt(-92.0, +4.5), hpt(-92.0, +52.0), z1, z2, thick=1.8)
    ktl.add_oriented_prism(bm, uv, *hpt(-67.0, 0.0), z1 - 3.0, z2 + 0.08, 24.8, 51.8, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.14)
    ktl.add_stone_bridge_stairs(bm, uv, *hpt(-92.0, 0.0), z1, z2, width=7.2, length=7.8, rot_z=AXIS_ANG - math.pi * 0.5, n_steps=12, arch=False)

    # Terrace 1 entrance apron (u = -130..-92, z1=22.5)
    add_stone_wall(bm, uv, hpt(-130.0, -42.0), hpt(-130.0, -4.5), z1 - 4.5, z1 + 0.4, thick=1.5)
    add_stone_wall(bm, uv, hpt(-130.0, +4.5), hpt(-130.0, +42.0), z1 - 4.5, z1 + 0.4, thick=1.5)
    ktl.add_oriented_prism(bm, uv, *hpt(-111.0, 0.0), z1 - 4.5, z1 + 0.08, 18.8, 41.8, AXIS_ANG, ktl.MAT_BULGUK_GRANITE, uv_scale=0.14)

    # =========================================================================
    # 2. UNESCO TRIPITAKA KOREANA REPOSITORY: 장경판전 4동 (살창 통풍 루버!)
    # =========================================================================
    # South Sudarajang (수다라장) & North Beopbojeon (법보전) + East/West Saganpanjeon enclosing courtyard!
    ktl.add_janggyeong_hall(bm, uv, *hpt(38.0, 0.0), z4, width=54.0, depth=10.5, wall_h=4.6, roof_h=4.2, rot_z=HALL_ANG)
    ktl.add_janggyeong_hall(bm, uv, *hpt(63.0, 0.0), z4, width=54.0, depth=10.5, wall_h=4.6, roof_h=4.2, rot_z=HALL_ANG)
    ktl.add_janggyeong_hall(bm, uv, *hpt(50.5, -31.5), z4, width=15.0, depth=6.2, wall_h=3.6, roof_h=3.0, rot_z=AXIS_ANG)
    ktl.add_janggyeong_hall(bm, uv, *hpt(50.5, +31.5), z4, width=15.0, depth=6.2, wall_h=3.6, roof_h=3.0, rot_z=AXIS_ANG)

    # =========================================================================
    # 3. DAEJEOKGWANGJEON MAIN COURTYARD, GUGWANGNU, HAETALMUN, BONGHWANGMUN, ILJUMUN
    # =========================================================================
    # Grand Main Buddha Hall (대적광전) at Terrace 3 center!
    ktl.add_korean_hall(bm, uv, 17.2, 8.8, z3, width=28.0, depth=19.5, wall_h=5.4, roof_h=6.6, rot_z=HALL_ANG, nx_bays=5, ny_bays=3, stylobate_h=1.4, double_roof=True)
    # Three-Story Stone Pagoda (`정중삼층석탑`) & Stone Lantern right in center courtyard!
    pag_x, pag_y = hpt(-14.0, 0.0)
    ktl.add_seokgatap(bm, uv, pag_x, pag_y, z3 + 0.08, scale=0.88, rot_z=AXIS_ANG)
    lan_x, lan_y = hpt(-4.0, 0.0)
    ktl.add_tapered_cylinder(bm, uv, lan_x, lan_y, z3, z3 + 2.6, 0.36, 0.24, 0.42, 8, ktl.MAT_PAGODA_GRANITE)
    ktl.add_tapered_cylinder(bm, uv, lan_x, lan_y, z3 + 2.6, z3 + 3.4, 0.50, 0.48, 0.14, 8, ktl.MAT_HANJI_LATTICE)

    # Flank halls on Terrace 3 (`명부전`, `대비로전`, `관음전`) + `구광루` gate pavilion at edge of Terrace 2/3
    ktl.add_korean_hall(bm, uv, 46.4, -12.8, z3, width=12.5, depth=9.5, wall_h=4.0, roof_h=4.0, rot_z=HALL_ANG, nx_bays=3, ny_bays=2, stylobate_h=0.9)
    ktl.add_korean_hall(bm, uv, 3.2, 39.9, z3, width=17.5, depth=13.5, wall_h=4.3, roof_h=4.8, rot_z=HALL_ANG, nx_bays=3, ny_bays=2, stylobate_h=1.0)
    ktl.add_korean_hall(bm, uv, 10.4, -43.1, z3, width=30.0, depth=16.0, wall_h=4.0, roof_h=4.4, rot_z=AXIS_ANG, nx_bays=7, ny_bays=3, stylobate_h=0.9)
    ktl.add_korean_hall(bm, uv, -32.5, -25.7, z2, width=26.0, depth=12.5, wall_h=4.2, roof_h=4.4, rot_z=HALL_ANG, nx_bays=5, ny_bays=2, stylobate_h=0.8, front_stairs=False)

    # Bell Pavilion (`종각`), 해탈문, 봉황문, 일주문 (One-Pillar Gate at Forest Entrance)
    ktl.add_korean_hall(bm, uv, -70.2, -10.1, z2, width=13.5, depth=10.5, wall_h=4.2, roof_h=4.0, rot_z=AXIS_ANG, nx_bays=3, ny_bays=2, stylobate_h=0.8)
    ktl.add_tapered_cylinder(bm, uv, -70.2, -10.1, z2 + 1.8, z2 + 4.2, 0.85, 0.72, 0.45, 12, ktl.MAT_BRONZE_GILT)
    ktl.add_korean_hall(bm, uv, -67.3, -58.6, z2, width=18.0, depth=9.2, wall_h=4.0, roof_h=4.2, rot_z=HALL_ANG, nx_bays=3, ny_bays=2, stylobate_h=0.6, front_stairs=False)
    ktl.add_korean_hall(bm, uv, -87.0, -79.8, z1, width=9.6, depth=7.5, wall_h=3.8, roof_h=3.8, rot_z=HALL_ANG, nx_bays=3, ny_bays=1, stylobate_h=0.6, front_stairs=False)

    z_il = ray_z(ter_obj, -149.9, -138.0, 11.0)
    ktl.add_korean_hall(bm, uv, -149.9, -138.0, z_il, width=11.0, depth=4.8, wall_h=4.4, roof_h=3.8, rot_z=HALL_ANG, nx_bays=3, ny_bays=1, stylobate_h=1.2, front_stairs=False)

    # All companion monastery wings converted faithfully from OSM footprints (`보경당`, `수월당`, `퇴설당`, `청화당`, etc.)
    for h in side_halls:
        zh = ray_z(ter_obj, h["cx"], h["cy"], z2)
        ktl.add_korean_hall(
            bm, uv, h["cx"], h["cy"], zh,
            width=h["w"], depth=h["d"], wall_h=3.5, roof_h=3.6,
            rot_z=h["ang"], nx_bays=max(2, min(6, int(h["w"] / 4.2))), ny_bays=2, stylobate_h=1.1
        )

    # Draped Stone Pilgrim Road ascending from lower entrance past Iljumun (-150,-138) -> Terrace 1 Portal
    add_draped_path(bm, uv, ter_obj, [(-215.0, -210.0), (-149.9, -138.0), hpt(-130.0, 0.0)], half_w=3.5, z_off=0.38)

    # Framing Gayasan Red Pines flanking stone courtyards & Iljumun entrance road
    for k in range(96):
        ang_k = k * 0.42
        dist = 74.0 + (k % 8) * 19.0
        px = 10.0 + math.cos(ang_k) * dist * 1.16
        py = -18.0 + math.sin(ang_k) * dist * 0.96
        if -120.0 <= px <= 82.0 and -75.0 <= py <= 75.0:
            continue
        pz = ray_z(ter_obj, px, py, z2)
        add_pine(bm, uv, px, py, pz, height=7.4 + (k % 5) * 1.15, lean=ang_k, seed=k * 1.23)
    for k in range(24):
        t = k / 23.0
        side_off = (-1.0 if k % 2 == 0 else 1.0) * (9.5 + (k % 3) * 4.2)
        px = -220.0 + t * 98.0 - side_off * 0.65
        py = -215.0 + t * 98.0 + side_off * 0.65
        pz = ray_z(ter_obj, px, py, z1)
        add_pine(bm, uv, px, py, pz, height=7.8 + (k % 4) * 1.1, lean=k * 0.85, seed=100.0 + k * 1.17)

    bm.normal_update()
    mesh = bpy.data.meshes.new("HaeinsaHeritageMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("HaeinsaHeritageHalls", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.scene.collection.objects.link(obj)
    print(f"Sculpted HaeinsaHeritageHalls: {len(mesh.vertices)} verts, {len(mesh.polygons)} polys", flush=True)


def build():
    trad_key, side_halls = prepare_haeinsa_osm_and_elev()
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
    # Remove subterranean dummy Water plane on mountain terrain so GLB min.y sits accurately on terrain base
    wat_obj = bpy.data.objects.get(f"{trad_key}_Water")
    if wat_obj:
        bpy.data.objects.remove(wat_obj, do_unlink=True)
    sculpt_haeinsa_terraces(ter_obj)
    def _haeinsa_biome(cx, cy, avg_z, z_span):
        if -480.0 <= cx <= 420.0 and -420.0 <= cy <= 420.0:
            n = 0.014 * math.sin(cx * 0.07 + cy * 0.09)
            return (0.12 + n, 0.35 + n, 0.14 + n, 1.0)
        return None
    ktl.paint_terrain_biomes(ter_obj, _haeinsa_biome)
    build_haeinsa_heritage_complex(ter_obj, side_halls)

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
