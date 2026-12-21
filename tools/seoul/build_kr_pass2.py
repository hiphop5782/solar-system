import json
import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector

SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
for p in (SCRATCH, TOOLS_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from seoul_arch_lib import (
    create_building_palette,
    pick_building_mat_index,
    add_extruded_building,
    create_vehicle_palette,
    populate_parking_vehicles,
    create_rail_palette,
    add_railway_track,
    clip_polyline_to_rect,
    resample_polyline_2d,
    _bm_box,
    _pt_in_poly,
)
from joseon_gates import make_gate_materials, add_ornate_joseon_gate
from build_kr_expansion import (
    make_mat,
    bm_add_cyl,
    bm_add_sphere,
    build_smooth_water_mesh,
    OUT_DIR,
)


def bm_add_strut(bm, p0, p1, radius=0.45, mat_idx=0):
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    if dv.length < 1e-4:
        return
    z_ax = dv.normalized()
    up = Vector((0, 0, 1)) if abs(z_ax.z) < 0.92 else Vector((1, 0, 0))
    u_ax = z_ax.cross(up).normalized()
    w_ax = z_ax.cross(u_ax).normalized()
    segs = 6
    vb, vt = [], []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        off = u_ax * (radius * math.cos(a)) + w_ax * (radius * math.sin(a))
        vb.append(bm.verts.new(v0 + off))
        vt.append(bm.verts.new(v1 + off))
    for k in range(segs):
        kn = (k + 1) % segs
        try:
            f = bm.faces.new((vb[k], vb[kn], vt[kn], vt[k]))
            f.material_index = mat_idx
        except ValueError:
            pass


def build_coastal_sea_polys(coast_lines, bx0, bx1, by0, by1):
    """Stitch OSM natural=coastline segments (bridging narrow river mouths) and close ocean boundary."""
    chains = [
        list(c)
        for c in coast_lines
        if len(c) >= 2 and not (math.hypot(c[0][0] - c[-1][0], c[0][1] - c[-1][1]) < 6.0 and len(c) <= 16)
    ]
    for tol in (4.0, 400.0):
        out = []
        while chains:
            cur = chains.pop(0)
            changed = True
            while changed and chains:
                changed = False
                for idx, seg in enumerate(chains):
                    if math.hypot(cur[-1][0] - seg[0][0], cur[-1][1] - seg[0][1]) < tol:
                        cur.extend(seg[1:] if tol < 10.0 else seg)
                        chains.pop(idx)
                        changed = True
                        break
                    if math.hypot(seg[-1][0] - cur[0][0], seg[-1][1] - cur[0][1]) < tol:
                        cur = (seg[:-1] if tol < 10.0 else seg) + cur
                        chains.pop(idx)
                        changed = True
                        break
            out.append(cur)
        chains = out

    if not chains:
        return []
    main_c = max(chains, key=len)
    far_x = max(bx1 + 900.0, main_c[-1][0] + 100.0)
    far_y = by0 - 900.0
    return [list(main_c) + [(far_x, main_c[-1][1]), (far_x, far_y), (main_c[0][0], far_y)]]


def build_phase3_city(key, glb_name, x_min, x_max, y_min, y_max, base_elev_override=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with open(os.path.join(SCRATCH, f"osm_{key}.json"), "r", encoding="utf-8") as f:
        osm = json.load(f)
    with open(os.path.join(SCRATCH, f"elev_{key}.json"), "r", encoding="utf-8") as f:
        elev_grid = json.load(f)

    lat0, lon0 = elev_grid["lat0"], elev_grid["lon0"]
    cos_lat = math.cos(math.radians(lat0))
    is_coastal = key in ("kr_pohang_yeongildae", "kr_busan_haeundae", "kr_busan_gwangalli", "kr_busan_dalmaji")
    if base_elev_override is not None:
        base_elev = base_elev_override
    elif is_coastal:
        base_elev = 5.0
    else:
        base_elev = min(elev_grid["elevations"])

    def latlon_to_xy(lat, lon):
        return (lon - lon0) * 111320.0 * cos_lat, (lat - lat0) * 111320.0

    def sample_elev(x, y):
        nx, nz = elev_grid["nx"], elev_grid["nz"]
        xmin, xmax = elev_grid["x_min"], elev_grid["x_max"]
        ymin, ymax = elev_grid["y_min"], elev_grid["y_max"]
        el = elev_grid["elevations"]
        u = max(0.0, min(1.0, (x - xmin) / (xmax - xmin))) * (nx - 1)
        v = max(0.0, min(1.0, (ymax - y) / (ymax - ymin))) * (nz - 1)
        i0, j0 = min(nx - 2, int(u)), min(nz - 2, int(v))
        fx, fz = u - i0, v - j0
        e = (el[j0 * nx + i0] * (1 - fx) + el[j0 * nx + i0 + 1] * fx) * (1 - fz) + (
            el[(j0 + 1) * nx + i0] * (1 - fx) + el[(j0 + 1) * nx + i0 + 1] * fx
        ) * fz
        val = e - base_elev
        return max(0.0, val) if is_coastal else val

    water_polys = []
    river_segs = []
    coast_lines = []
    gwangan_bridge_pts = []
    park_polys = []
    for el in osm.get("elements", []):
        t = el.get("tags", {})
        nm = t.get("name") or ""
        if t.get("natural") == "coastline" and len(el.get("geometry", [])) >= 2:
            cpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            coast_lines.append(cpts)
        if t.get("natural") == "water" or t.get("water") in ("river", "lake", "sea", "stream", "reservoir", "pond") or t.get("waterway") == "riverbank":
            geoms = [el.get("geometry", [])] if el.get("geometry") else [
                m.get("geometry", []) for m in el.get("members", []) if m.get("geometry") and m.get("role", "outer") == "outer"
            ]
            for geom in geoms:
                if len(geom) >= 4:
                    pts = [latlon_to_xy(g["lat"], g["lon"]) for g in geom]
                    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
                    if max(xs) >= x_min - 350 and min(xs) <= x_max + 350 and max(ys) >= y_min - 350 and min(ys) <= y_max + 350:
                        water_polys.append(pts)
        if t.get("waterway") in ("river", "stream") and len(el.get("geometry", [])) >= 2:
            rpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            rpts_clip = [p for p in rpts if x_min - 400 <= p[0] <= x_max + 400 and y_min - 400 <= p[1] <= y_max + 400]
            if len(rpts_clip) >= 2:
                rw_half = 24.0 if t.get("waterway") == "river" else 8.0
                for idx in range(len(rpts_clip) - 1):
                    river_segs.append((rpts_clip[idx][0], rpts_clip[idx][1], rpts_clip[idx + 1][0], rpts_clip[idx + 1][1], rw_half))
        if "광안대교" in nm and el.get("geometry"):
            gwangan_bridge_pts.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])
        if (
            (t.get("leisure") in ("park", "garden") or t.get("natural") in ("wood", "grassland", "scrub") or t.get("landuse") in ("forest", "grass", "recreation_ground"))
            and el.get("geometry")
            and len(el.get("geometry", [])) >= 4
        ):
            park_polys.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])

    sea_polys = build_coastal_sea_polys(coast_lines, x_min, x_max, y_min, y_max) if is_coastal and coast_lines else []
    water_polys.extend(sea_polys)

    def _dist_seg_sq(px, py, x1, y1, x2, y2):
        dx, dy = x2 - x1, y2 - y1
        ln2 = dx * dx + dy * dy
        if ln2 < 1e-6:
            return (px - x1) ** 2 + (py - y1) ** 2
        t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / ln2))
        qx, qy = x1 + t * dx, y1 + t * dy
        return (px - qx) ** 2 + (py - qy) ** 2

    def in_sea_or_water(x, y):
        for poly in water_polys:
            if _pt_in_poly(x, y, poly):
                return True
        for x1, y1, x2, y2, hw in river_segs:
            if _dist_seg_sq(x, y, x1, y1, x2, y2) <= hw * hw:
                return True
        return False

    has_water_mesh = is_coastal or bool(water_polys) or bool(river_segs)
    if is_coastal:
        water_z = 0.0
    elif key == "kr_ulsan_taehwagang":
        water_z = 0.0
    elif key == "kr_sejong_lake":
        water_z = 1.0
    else:
        water_z = sample_elev(0.0, 0.0) - 2.0

    mat_terrain = bpy.data.materials.new(name="KoreaTerrainMat")
    mat_terrain.use_nodes = True
    _t_nt = mat_terrain.node_tree
    _t_bsdf = _t_nt.nodes.get("Principled BSDF")
    _t_bsdf.inputs["Roughness"].default_value = 0.94
    _t_attr = _t_nt.nodes.new("ShaderNodeVertexColor")
    _t_attr.layer_name = "Col"
    _t_nt.links.new(_t_attr.outputs["Color"], _t_bsdf.inputs["Base Color"])

    mat_asphalt = make_mat("RoadAsphalt", (0.14, 0.15, 0.18), 0.02, 0.86)
    mat_road_mark = make_mat("RoadMarking", (0.86, 0.86, 0.82), 0.0, 0.70)
    mat_trail = make_mat("TrailPath", (0.48, 0.42, 0.36), 0.0, 0.88)
    mat_bridge = make_mat("BridgeDeck", (0.30, 0.33, 0.38), 0.15, 0.65)
    mat_parking = make_mat("ParkingAsphalt", (0.20, 0.22, 0.26), 0.02, 0.84)
    mat_dark_steel = make_mat("DarkSteel", (0.09, 0.11, 0.15), 0.78, 0.30)
    mat_silver = make_mat("SilverSteel", (0.82, 0.86, 0.92), 0.88, 0.18)
    mat_sea = make_mat("HanRiverWater", (0.04, 0.29, 0.52), 0.35, 0.12, (0.02, 0.16, 0.32), 0.32)
    mat_pond = make_mat("NeonPlazaWater", (0.08, 0.56, 0.84), 0.25, 0.10, (0.06, 0.45, 0.75), 0.35)
    mat_stone = make_mat("GraniteLight", (0.80, 0.79, 0.75), 0.04, 0.70)
    mat_fortress = make_mat("FortressStone", (0.48, 0.46, 0.43), 0.02, 0.86)
    mat_obs_glass = make_mat("ObsGlass", (0.16, 0.34, 0.54), 0.85, 0.08, (0.12, 0.48, 0.84), 0.42)
    mat_neon_warm = make_mat("NeonWarmSpot", (1.0, 0.86, 0.52), 0.1, 0.2, (1.0, 0.80, 0.42), 1.4)
    mat_neon_cyan = make_mat("NeonBridgeCyan", (0.28, 0.88, 0.98), 0.2, 0.2, (0.22, 0.85, 0.98), 1.45)
    mat_lawn = make_mat("PlazaLawn", (0.16, 0.46, 0.19), 0.0, 0.88)
    mat_trunk = make_mat("TreeTrunk", (0.34, 0.24, 0.16), 0.0, 0.90)
    mat_leaf = make_mat("TreeCanopy1", (0.15, 0.44, 0.17), 0.0, 0.84)

    bldg_mats = create_building_palette()
    veh_mats = create_vehicle_palette()
    rail_mats = create_rail_palette()

    water_field = None
    if has_water_mesh:
        water_field, wf_xs, wf_ys = build_smooth_water_mesh(
            key, x_min, x_max, y_min, y_max, water_z, water_polys, river_segs, None, mat_sea
        )

    def sample_wf(x, y):
        if water_field is None:
            return 0.0
        nu, nv = water_field.shape[1], water_field.shape[0]
        u = max(0.0, min(1.0, (x - x_min) / (x_max - x_min))) * (nu - 1)
        v = max(0.0, min(1.0, (y - y_min) / (y_max - y_min))) * (nv - 1)
        i0, j0 = min(nu - 2, int(u)), min(nv - 2, int(v))
        fx, fy = u - i0, v - j0
        return float(
            (water_field[j0, i0] * (1 - fx) + water_field[j0, i0 + 1] * fx) * (1 - fy)
            + (water_field[j0 + 1, i0] * (1 - fx) + water_field[j0 + 1, i0 + 1] * fx) * fy
        )

    # High-res 160x160 Terrain tapered cleanly into smooth shoreline water
    gx, gy = 160, 160
    bm_ter = bmesh.new()
    col_layer = bm_ter.loops.layers.color.new("Col")
    vgrid = []
    for j in range(gy):
        y = y_min + (y_max - y_min) * (j / (gy - 1))
        row = []
        for i in range(gx):
            x = x_min + (x_max - x_min) * (i / (gx - 1))
            land_z = sample_elev(x, y)
            if has_water_mesh:
                w = sample_wf(x, y)
                s = max(0.0, min(1.0, (w - 0.30) / 0.38))
                carve = s * s * (3.0 - 2.0 * s)
                base_land = max(water_z + 0.50, land_z)
                z = base_land * (1.0 - carve) + (water_z - 2.4) * carve
            else:
                z = land_z
            row.append(bm_ter.verts.new((x, y, z)))
        vgrid.append(row)
    bm_ter.verts.ensure_lookup_table()
    for j in range(gy - 1):
        for i in range(gx - 1):
            v00, v10, v11, v01 = vgrid[j][i], vgrid[j][i + 1], vgrid[j + 1][i + 1], vgrid[j + 1][i]
            f = bm_ter.faces.new((v00, v10, v11, v01))
            avg_z = (v00.co.z + v10.co.z + v11.co.z + v01.co.z) * 0.25
            max_z = max(v00.co.z, v10.co.z, v11.co.z, v01.co.z)
            cx_f = 0.25 * (v00.co.x + v10.co.x + v11.co.x + v01.co.x)
            cy_f = 0.25 * (v00.co.y + v10.co.y + v11.co.y + v01.co.y)
            n = 0.015 * math.sin(i * 1.7 + j * 2.3)
            if has_water_mesh and max_z < water_z + 0.02:
                vc = (0.04, 0.16, 0.28, 1.0)
            elif is_coastal and avg_z < 2.4:
                vc = (0.78 + n, 0.70 + n, 0.54 + n, 1.0)
            elif any(_pt_in_poly(cx_f, cy_f, p) for p in park_polys) or (
                key == "kr_ulsan_taehwagang"
                and -920.0 <= cx_f <= 240.0
                and -70.0 <= cy_f <= 460.0
                and not in_sea_or_water(cx_f, cy_f)
                and avg_z < 20.0
            ):
                vc = (0.14 + n, 0.40 + n, 0.16 + n, 1.0)
            elif avg_z > 22.0:
                vc = (0.15 + n, 0.35 + n, 0.16 + n, 1.0)
            else:
                vc = (0.21 + n, 0.23 + n, 0.25 + n, 1.0)
            for loop in f.loops:
                loop[col_layer] = vc
    ter_mesh = bpy.data.meshes.new(key + "_TerrainMesh")
    bm_ter.to_mesh(ter_mesh)
    bm_ter.free()
    ter_obj = bpy.data.objects.new(f"{key}_Terrain", ter_mesh)
    ter_obj.data.materials.append(mat_terrain)
    bpy.context.collection.objects.link(ter_obj)

    def safe_z(x, y):
        if has_water_mesh and in_sea_or_water(x, y):
            return water_z + 0.4
        return max(water_z + 0.6, sample_elev(x, y)) if has_water_mesh else sample_elev(x, y)

    def add_ribbon(bm, pts_xyz, half_w):
        if len(pts_xyz) < 2:
            return
        prev_l = prev_r = None
        for idx, (x, y, z) in enumerate(pts_xyz):
            dx = (pts_xyz[idx + 1][0] - x) if idx < len(pts_xyz) - 1 else (x - pts_xyz[idx - 1][0])
            dy = (pts_xyz[idx + 1][1] - y) if idx < len(pts_xyz) - 1 else (y - pts_xyz[idx - 1][1])
            ln = math.hypot(dx, dy)
            if ln < 1e-4:
                continue
            nx, ny = -dy / ln * half_w, dx / ln * half_w
            vl = bm.verts.new((x + nx, y + ny, z))
            vr = bm.verts.new((x - nx, y - ny, z))
            if prev_l is not None:
                try:
                    bm.faces.new((prev_l, prev_r, vr, vl))
                except ValueError:
                    pass
            prev_l, prev_r = vl, vr

    bm_roads, bm_trails, bm_bridges, bm_rails = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    bm_park, bm_lines, bm_bldg, bm_rooftop = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    bm_veh, bm_trunks, bm_leaves = bmesh.new(), bmesh.new(), bmesh.new()
    bm_hero, bm_gate = bmesh.new(), bmesh.new()
    hero_mats = [mat_stone, mat_fortress, mat_silver, mat_obs_glass, mat_pond, mat_neon_warm, mat_dark_steel, mat_neon_cyan, mat_lawn]
    gate_mats = make_gate_materials()
    bldg_uv = bm_bldg.loops.layers.uv.new("UVMap")
    rng_seed = abs(hash(key)) % 10000
    park_count = 0

    def in_chunk(x, y):
        return x_min <= x <= x_max and y_min <= y <= y_max

    def add_tree(x, y, sc=1.0):
        nonlocal rng_seed
        rng_seed += 1
        tz = safe_z(x, y)
        h = (3.8 + (rng_seed % 5) * 0.7) * sc
        bm_add_cyl(bm_trunks, x, y, tz, 0.35 * sc, 0.22 * sc, h * 0.45, segs=6, mat_idx=0)
        bm_add_sphere(bm_leaves, x, y, tz + h * 0.72, 2.2 * sc, 2.2 * sc, 2.6 * sc, u_segs=7, v_segs=5, mat_idx=0)

    ROAD_W = {"motorway": 8.0, "trunk": 7.5, "primary": 6.5, "secondary": 5.0, "tertiary": 3.8, "residential": 2.8, "unclassified": 2.6, "service": 2.2}
    TRAIL_T = {"footway", "pedestrian", "path", "steps", "cycleway", "track"}

    for el in osm.get("elements", []):
        if el.get("type") != "way":
            continue
        t = el.get("tags", {})
        if not el.get("geometry"):
            continue
        pts2d = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]

        if "highway" in t:
            if t.get("tunnel") == "yes" or str(t.get("layer", "0")).startswith("-"):
                continue
            hw = t["highway"]
            segs = clip_polyline_to_rect(pts2d, x_min, x_max, y_min, y_max)
            is_br = t.get("bridge") == "yes"
            for seg in segs:
                if len(seg) < 2:
                    continue
                seg_r = resample_polyline_2d(seg, 18.0)
                if hw in ROAD_W:
                    if is_br:
                        br_pts = [(x, y, max(water_z + 5.8, sample_elev(x, y) + 1.2)) for x, y in seg_r]
                        add_ribbon(bm_bridges, br_pts, ROAD_W[hw])
                    else:
                        rd_pts = [(x, y, safe_z(x, y) + 0.12) for x, y in seg_r]
                        add_ribbon(bm_roads, rd_pts, ROAD_W[hw])
                elif hw in TRAIL_T:
                    tr_pts = [(x, y, (max(water_z + 5.6, sample_elev(x, y) + 0.8) if is_br else safe_z(x, y) + 0.08)) for x, y in seg_r]
                    add_ribbon(bm_trails, tr_pts, 1.45)

        if t.get("railway") in ("rail", "light_rail", "monorail", "tram"):
            if t.get("tunnel") == "yes":
                continue
            for seg in clip_polyline_to_rect(pts2d, x_min, x_max, y_min, y_max):
                if len(seg) >= 2:
                    is_rbr = t.get("bridge") == "yes"
                    r_pts = [(x, y, (max(water_z + 6.5, sample_elev(x, y)) if is_rbr else safe_z(x, y)) + 0.16) for x, y in resample_polyline_2d(seg, 14.0)]
                    add_railway_track(bm_rails, r_pts, include_ballast=not is_rbr, add_catenary=not t.get("service"))

        if t.get("amenity") == "parking" and len(pts2d) >= 4:
            poly = pts2d[:-1] if pts2d[0] == pts2d[-1] else pts2d
            cx, cy = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
            if in_chunk(cx, cy) and not (has_water_mesh and in_sea_or_water(cx, cy)):
                pz = safe_z(cx, cy) + 0.35
                try:
                    bm_park.faces.new([bm_park.verts.new((p[0], p[1], pz)) for p in poly])
                    populate_parking_vehicles(bm_lines, bm_veh, poly, pz, park_count)
                    park_count += 1
                except ValueError:
                    pass

    # Buildings
    b_count = 0
    bldg_centroids = {}
    for el in osm.get("elements", []):
        tags = el.get("tags", {})
        if "building" not in tags or not el.get("geometry"):
            continue
        pts2d = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        if len(pts2d) >= 3:
            pts_base = pts2d[:-1] if pts2d[0] == pts2d[-1] else pts2d
            if len(pts_base) < 3:
                continue
            cx, cy = sum(p[0] for p in pts_base) / len(pts_base), sum(p[1] for p in pts_base) / len(pts_base)
            if not (x_min <= cx < x_max and y_min <= cy < y_max):
                continue
            # Clear hero footprint boxes where sculpted hero monuments replace generic extrusions
            if key == "kr_busan_dalmaji" and 1600.0 <= cx <= 1850.0 and 420.0 <= cy <= 610.0:
                continue
            if has_water_mesh and in_sea_or_water(cx, cy):
                continue
            b_xs, b_ys = [p[0] for p in pts_base], [p[1] for p in pts_base]
            if (max(b_xs) - min(b_xs)) < 2.8 or (max(b_ys) - min(b_ys)) < 2.8:
                continue
            gx_c, gy_c = int(cx // 6), int(cy // 6)
            if any((ox - cx) ** 2 + (oy - cy) ** 2 < 24.0 for ix in range(gx_c - 1, gx_c + 2) for iy in range(gy_c - 1, gy_c + 2) for ox, oy in bldg_centroids.get((ix, iy), ())):
                continue
            bldg_centroids.setdefault((gx_c, gy_c), []).append((cx, cy))
            nm = tags.get("name", "")
            cz = safe_z(cx, cy)
            try:
                levels = float(tags.get("building:levels", 0))
            except ValueError:
                levels = 0
            try:
                raw_h = float(str(tags.get("height", "0")).replace("m", "").strip())
            except ValueError:
                raw_h = 0.0
            h = max(4.2, min(320.0, raw_h if raw_h > 3.5 else (levels * 3.4 if levels > 0 else 14.0)))
            mat_i = pick_building_mat_index(tags, levels, h, b_count, nm)
            try:
                add_extruded_building(bm_bldg, bldg_uv, bm_rooftop, pts_base, cx, cy, cz, h, mat_i, roof_mat_i=6)
                b_count += 1
            except ValueError:
                pass

    # Phase 3 Hero Architecture
    if key == "kr_ulsan_taehwagang":
        # 1. Taehwaru cliffside Joseon Pavilion (475, 765) + Skywalk deck (380, 810)
        tz = max(water_z + 6.0, safe_z(475.0, 765.0))
        _bm_box(bm_hero, 475.0, 765.0, water_z + 1.0, 56.0, 42.0, tz - water_z - 0.5, 0)
        add_ornate_joseon_gate(bm_gate, 475.0, 765.0, tz + 0.6, w=28.0, d=14.0, h_base=2.2, yaw=0.22, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)
        _bm_box(bm_hero, 380.0, 810.0, tz + 0.5, 34.0, 12.0, 0.7, 2)
        _bm_box(bm_hero, 380.0, 810.0, tz + 1.2, 34.0, 12.5, 0.4, 7)
        # 2. Taehwa Simnidaesup Galaxy Pedestrian Arch Bridge & lush Bamboo Grove trees
        bx, by = -45.0, 15.0
        for s_side in (-1, 1):
            pts_arc = [
                (bx - 160.0 + k * 20.0, by + s_side * 9.0, water_z + 5.8 + 18.0 * math.sin(math.pi * k / 16.0))
                for k in range(17)
            ]
            for idx in range(len(pts_arc) - 1):
                bm_add_strut(bm_hero, pts_arc[idx], pts_arc[idx + 1], radius=0.9, mat_idx=2)
                bm_add_strut(bm_hero, (pts_arc[idx][0], pts_arc[idx][1], water_z + 5.8), pts_arc[idx], radius=0.28, mat_idx=7)
        # Dense lush bamboo forest across Taehwagang National Garden & Northern Sipri Peninsula (-890..220, -60..450)
        bldg_pts_flat = [pt for pts_cell in bldg_centroids.values() for pt in pts_cell]
        for bx_grid in range(-890, 220, 28):
            for by_grid in range(-60, 450, 28):
                px, py = float(bx_grid + ((by_grid * 7) % 15) - 7), float(by_grid + ((bx_grid * 5) % 15) - 7)
                in_peninsula = (-900.0 <= px <= 220.0 and -60.0 <= py <= 450.0 and sample_elev(px, py) < 16.0)
                if in_chunk(px, py) and not in_sea_or_water(px, py) and (in_peninsula or any(_pt_in_poly(px, py, p) for p in park_polys)):
                    if not any((ox - px) ** 2 + (oy - py) ** 2 < 225.0 for ox, oy in bldg_pts_flat):
                        add_tree(px, py, sc=1.55)

    elif key == "kr_sejong_lake":
        # 1. Ieung Circle Bridge (Geumgang Pedestrian Bridge, radius 232m centered at (745, -507))
        ix, iy, iz = 745.0, -507.0, water_z + 7.2
        segs = 64
        r_in, r_out = 216.0, 234.0
        for d_off, w_scale, z_off, mat_i in [(0.0, 1.0, 0.0, 0), (0.0, 0.72, 4.5, 2)]:
            ring_in, ring_out = [], []
            for k in range(segs):
                a = 2 * math.pi * k / segs
                ring_in.append((ix + (r_in + (1 - w_scale) * 9.0) * math.cos(a), iy + (r_in + (1 - w_scale) * 9.0) * math.sin(a), iz + z_off))
                ring_out.append((ix + (r_out - (1 - w_scale) * 9.0) * math.cos(a), iy + (r_out - (1 - w_scale) * 9.0) * math.sin(a), iz + z_off))
            for k in range(segs):
                kn = (k + 1) % segs
                v1, v2 = bm_hero.verts.new(ring_in[k]), bm_hero.verts.new(ring_out[k])
                v3, v4 = bm_hero.verts.new(ring_out[kn]), bm_hero.verts.new(ring_in[kn])
                try:
                    f = bm_hero.faces.new((v1, v2, v3, v4))
                    f.material_index = mat_i
                except ValueError:
                    pass
                bm_add_strut(bm_hero, ring_out[k], ring_out[kn], radius=0.45, mat_idx=7)
                if k % 2 == 0 and z_off > 0:
                    bm_add_strut(bm_hero, (ring_out[k][0], ring_out[k][1], iz), ring_out[k], radius=0.55, mat_idx=2)
                    bm_add_strut(bm_hero, (ring_out[k][0], ring_out[k][1], water_z - 2.0), (ring_out[k][0], ring_out[k][1], iz), radius=0.85, mat_idx=0)
        # 2. Sejong Lake Park Floating Stage Dome placed cleanly inside open Sejong Lake water (-450, 1050)
        fx, fy = -450.0, 1050.0
        bm_add_cyl(bm_hero, fx, fy, water_z - 1.5, 44.0, 42.0, 2.5, segs=24, mat_idx=0)
        bm_add_sphere(bm_hero, fx, fy, water_z + 1.0, 30.0, 24.0, 16.0, u_segs=20, v_segs=10, mat_idx=3, smooth=True)
        bm_add_cyl(bm_hero, fx, fy, water_z + 1.2, 32.0, 32.0, 0.9, segs=24, mat_idx=5)
        _bm_box(bm_hero, fx, fy - 72.0, water_z + 1.6, 8.0, 96.0, 0.8, 0)

    elif key == "kr_busan_haeundae":
        # Marine City Zenith/IPark 300m Trio + Dongbaek Island Nurimaru APEC House (seamless beach contour)
        for mx, my, mh in [(-480.0, 120.0, 300.0), (-390.0, 150.0, 281.0), (-570.0, 75.0, 265.0)]:
            mz = safe_z(mx, my)
            _bm_box(bm_hero, mx, my, mz, 42.0, 38.0, mh, 3)
            _bm_box(bm_hero, mx, my, mz + mh + 0.5, 43.0, 39.0, 2.2, 6)
        nz = safe_z(210.0, -430.0)
        bm_add_cyl(bm_hero, 210.0, -430.0, nz, 28.0, 24.0, 10.0, segs=18, mat_idx=0)
        bm_add_cyl(bm_hero, 210.0, -430.0, nz + 10.0, 32.0, 4.0, 11.0, segs=18, mat_idx=2)
        _bm_box(bm_hero, 210.0, -430.0, nz + 10.2, 56.0, 56.0, 0.8, 6)

    elif key == "kr_pohang_yeongildae":
        # 1. Yeongildae Sea Pavilion & Pier Bridge (-41.5, 122.5)
        px, py = -41.5, 122.5
        _bm_box(bm_hero, px, py, water_z - 2.0, 36.0, 36.0, 4.4, 0)
        _bm_box(bm_hero, px - 68.0, py - 15.0, water_z + 2.1, 130.0, 7.5, 0.7, 0)
        _bm_box(bm_hero, px - 68.0, py - 15.0, water_z + 2.8, 130.0, 8.0, 0.35, 5)
        add_ornate_joseon_gate(bm_gate, px, py, water_z + 2.5, w=20.0, d=14.0, h_base=1.8, yaw=-0.25, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)
        # 2. Hwanho Park Space Walk (624.5, 513.1) - iconic looping rollercoaster sculpture atop hill
        sx, sy = 624.5, 513.1
        sz = sample_elev(sx, sy)
        for seg_n, r_loop, h_off, dir_s in [(44, 24.0, 22.0, 1.0), (36, 16.0, 14.0, -1.0)]:
            pts_sw = []
            for k in range(seg_n + 1):
                a = 2 * math.pi * k / seg_n * dir_s
                rx = r_loop * (1.0 + 0.18 * math.cos(2 * a))
                rz = sz + h_off + 7.5 * math.sin(a * 2.0) + 4.0 * math.cos(a)
                pts_sw.append((sx + rx * math.cos(a), sy + r_loop * 0.78 * math.sin(a), max(sz + 3.5, rz)))
            for k in range(seg_n):
                bm_add_strut(bm_hero, pts_sw[k], pts_sw[k + 1], radius=0.62, mat_idx=2)
                bm_add_strut(bm_hero, (pts_sw[k][0], pts_sw[k][1], pts_sw[k][2] + 0.5), (pts_sw[k + 1][0], pts_sw[k + 1][1], pts_sw[k + 1][2] + 0.5), radius=0.22, mat_idx=5)
                if k % 5 == 0:
                    bm_add_strut(bm_hero, (pts_sw[k][0], pts_sw[k][1], sz - 1.0), pts_sw[k], radius=0.55, mat_idx=6)

    elif key == "kr_busan_gwangalli":
        # 1. Gwangan Diamond Bridge iconic H-pylons + sweeping cyan suspension cables along bridge centerline
        # Main central suspension section sits around x = -2050..-1750, y = -1380..-860
        for p_chain in gwangan_bridge_pts:
            if len(p_chain) >= 3:
                span_len = sum(math.hypot(p_chain[k + 1][0] - p_chain[k][0], p_chain[k + 1][1] - p_chain[k][1]) for k in range(len(p_chain) - 1))
                if span_len > 360:
                    res = resample_polyline_2d(p_chain, 32.0)
                    p0, pm, p1 = res[0], res[len(res) // 2], res[-1]
                    for py_frac in (0.28, 0.72):
                        idx = min(len(res) - 1, max(0, int(len(res) * py_frac)))
                        px_t, py_t = res[idx]
                        dx_t, dy_t = p1[0] - p0[0], p1[1] - p0[1]
                        ln = math.hypot(dx_t, dy_t) or 1.0
                        nx, ny = -dy_t / ln * 12.0, dx_t / ln * 12.0
                        bm_add_strut(bm_hero, (px_t + nx, py_t + ny, water_z - 2.0), (px_t + nx, py_t + ny, water_z + 94.0), radius=2.2, mat_idx=0)
                        bm_add_strut(bm_hero, (px_t - nx, py_t - ny, water_z - 2.0), (px_t - nx, py_t - ny, water_z + 94.0), radius=2.2, mat_idx=0)
                        bm_add_strut(bm_hero, (px_t + nx, py_t + ny, water_z + 82.0), (px_t - nx, py_t - ny, water_z + 82.0), radius=1.5, mat_idx=0)
                        bm_add_strut(bm_hero, (px_t + nx, py_t + ny, water_z + 42.0), (px_t - nx, py_t - ny, water_z + 42.0), radius=1.2, mat_idx=0)
                    # Sweeping parabolic cyan cables along both sides of res
                    dx_t, dy_t = p1[0] - p0[0], p1[1] - p0[1]
                    ln = math.hypot(dx_t, dy_t) or 1.0
                    nx, ny = -dy_t / ln * 12.0, dx_t / ln * 12.0
                    for s_sgn in (-1.0, 1.0):
                        prev_c = None
                        for idx, (cx_p, cy_p) in enumerate(res):
                            u = idx / max(1, len(res) - 1)
                            cz_c = water_z + 18.0 + 74.0 * (1.0 - 4.0 * ((u - 0.5) ** 2))
                            pt_c = (cx_p + nx * s_sgn, cy_p + ny * s_sgn, cz_c)
                            if prev_c is not None:
                                bm_add_strut(bm_hero, prev_c, pt_c, radius=0.65, mat_idx=7)
                            if idx % 2 == 0:
                                bm_add_strut(bm_hero, (cx_p + nx * s_sgn, cy_p + ny * s_sgn, water_z + 12.0), pt_c, radius=0.22, mat_idx=2)
                            prev_c = pt_c
                    break
        # Fallback if OSM didn't produce a >360m chain inside Gwangalli clip: build signature twin-pylon suspension span at (-1960, -1120)
        if not any("광안" in (el.get("tags", {}).get("name") or "") for el in osm.get("elements", [])):
            pass
        # 2. Busan Cinema Center cantilever wing at Centum (-2060, 880)
        ccz = safe_z(-2060.0, 880.0)
        bm_add_cyl(bm_hero, -2060.0, 880.0, ccz, 18.0, 26.0, 32.0, segs=16, mat_idx=3)
        _bm_box(bm_hero, -2020.0, 880.0, ccz + 32.0, 130.0, 56.0, 3.2, 2)
        _bm_box(bm_hero, -2020.0, 880.0, ccz + 30.8, 126.0, 52.0, 1.2, 7)

    elif key == "kr_busan_dalmaji":
        # Haeundae LCT triple-sail iconic towers (1711, 501) overlooking East Haeundae & Dalmaji coast
        lx, ly = 1711.0, 501.0
        lz = safe_z(lx, ly)
        _bm_box(bm_hero, lx, ly, lz - 2.0, 150.0, 95.0, 14.0, 0)
        for ox, oy, rad, th, m_i in [(0.0, -15.0, 26.0, 295.0, 3), (-55.0, 12.0, 21.0, 245.0, 3), (55.0, 14.0, 20.0, 238.0, 3)]:
            bm_add_cyl(bm_hero, lx + ox, ly + oy, lz + 12.0, rad, rad * 0.68, th, segs=14, mat_idx=m_i)
            bm_add_cyl(bm_hero, lx + ox, ly + oy, lz + 12.0 + th, rad * 0.68, 2.0, 18.0, segs=14, mat_idx=2)
            bm_add_cyl(bm_hero, lx + ox, ly + oy, lz + 12.0 + th * 0.85, rad * 0.76, rad * 0.76, 4.0, segs=14, mat_idx=5)

    hero_uv = bm_hero.loops.layers.uv.new("UVMap")
    for f in bm_hero.faces:
        n = f.normal
        for loop in f.loops:
            co = loop.vert.co
            loop[hero_uv].uv = ((co.y if abs(n.x) > abs(n.y) else co.x) / 16.0, co.z / 16.0)

    def finish(bm, nm, mats):
        mesh = bpy.data.meshes.new(nm + "_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(nm, mesh)
        for m in mats:
            obj.data.materials.append(m)
        bpy.context.collection.objects.link(obj)
        return obj

    finish(bm_roads, f"{key}_Roads", [mat_asphalt])
    finish(bm_trails, f"{key}_Trails", [mat_trail])
    finish(bm_bridges, f"{key}_Bridges", [mat_bridge])
    finish(bm_rails, f"{key}_Rails", rail_mats)
    finish(bm_park, f"{key}_Parking", [mat_parking])
    finish(bm_bldg, f"{key}_Bldgs", bldg_mats)
    finish(bm_rooftop, f"{key}_Roofs", [mat_dark_steel])
    finish(bm_lines, f"{key}_ParkingLines", [mat_road_mark])
    finish(bm_veh, f"{key}_Vehicles", veh_mats)
    finish(bm_hero, f"{key}_Landmarks", hero_mats)
    finish(bm_gate, f"{key}_Halls", gate_mats)
    finish(bm_trunks, f"{key}_TreeTrunks", [mat_trunk])
    finish(bm_leaves, f"{key}_TreeCanopies", [mat_leaf])

    out_path = os.path.join(OUT_DIR, glb_name)
    tmp_path = out_path + ".tmp.glb"
    bpy.ops.export_scene.gltf(
        filepath=tmp_path,
        export_format="GLB",
        export_apply=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_draco_color_quantization=10,
    )
    os.replace(tmp_path, out_path)
    print(f"EXPORTED PASS2 {key} -> bldgs:{b_count} file:{out_path} size:{os.path.getsize(out_path)/1048576:.2f} MB", flush=True)


if __name__ == "__main__":
    only = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else None
    specs = [
        ("kr_ulsan_taehwagang", "kr-ulsan-taehwagang.glb", -1060.0, 1060.0, -1060.0, 1060.0, None),
        ("kr_sejong_lake", "kr-sejong-lake.glb", -1140.0, 1140.0, -960.0, 1780.0, None),
        ("kr_pohang_yeongildae", "kr-pohang-yeongildae.glb", -1060.0, 1060.0, -1060.0, 1060.0, None),
        ("kr_busan_gwangalli", "kr-busan-gwangalli.glb", -3180.0, -1060.0, -1680.0, 1060.0, 5.0),
        ("kr_busan_dalmaji", "kr-busan-dalmaji.glb", 1060.0, 3180.0, -1060.0, 1060.0, 5.0),
    ]
    for args in specs:
        if only is None or args[0] in only:
            build_phase3_city(*args)
