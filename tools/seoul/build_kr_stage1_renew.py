import json
import math
import os
import sys
import bpy
import bmesh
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
from build_kr_expansion import make_mat, bm_add_cyl, bm_add_sphere, OUT_DIR
from build_kr_stage2 import bm_add_strut, bm_add_oriented_box, stitch_rings, build_stage2_water_mesh


def clean_banpo_static_rainbow_cards():
    """Remove static rectangular RainbowCyanGlow/RainbowPinkGlow cards at Banpo Bridge so animated fountain arcs stay crystal-clear."""
    gpath = os.path.join(OUT_DIR, "seoul-hanriver-bridges.glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)
    br = bpy.data.objects.get("SeoulHanRiverBridges")
    if br is None:
        return
    mw = br.matrix_world
    rainbow_mats = {i for i, m in enumerate(br.data.materials) if m and "Rainbow" in m.name}
    if not rainbow_mats:
        print("BANPO CLEANUP: no Rainbow*Glow materials found.", flush=True)
        return
    bm = bmesh.new()
    bm.from_mesh(br.data)
    to_del = []
    for f in bm.faces:
        if f.material_index in rainbow_mats:
            c = mw @ f.calc_center_median()
            if 510.0 <= c.x <= 840.0 and -4380.0 <= c.y <= -3490.0:
                to_del.append(f)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.normal_update()
        bm.to_mesh(br.data)
        br.data.update()
        tmp = gpath + ".tmp.glb"
        bpy.ops.export_scene.gltf(
            filepath=tmp,
            export_format="GLB",
            export_apply=False,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
            export_draco_position_quantization=16,
        )
        os.replace(tmp, gpath)
    bm.free()
    print(f"REMOVED {len(to_del)} static Banpo Rainbow card faces in {os.path.basename(gpath)} ({os.path.getsize(gpath)/1048576:.2f} MB)", flush=True)


def build_stage1_renew_city(key, glb_name, x_min=-1060.0, x_max=1060.0, y_min=-1060.0, y_max=1060.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    osm = json.load(open(os.path.join(SCRATCH, f"osm_{key}.json"), encoding="utf-8"))
    elev_grid = json.load(open(os.path.join(SCRATCH, f"elev_{key}.json"), encoding="utf-8"))

    lat0, lon0 = elev_grid["lat0"], elev_grid["lon0"]
    cos_lat = math.cos(math.radians(lat0))

    def latlon_to_xy(lat, lon):
        return (lon - lon0) * 111320.0 * cos_lat, (lat - lat0) * 111320.0

    def sample_raw_elev(x, y):
        nx, nz = elev_grid["nx"], elev_grid["nz"]
        xmin, xmax = elev_grid["x_min"], elev_grid["x_max"]
        ymin, ymax = elev_grid["y_min"], elev_grid["y_max"]
        el = elev_grid["elevations"]
        u = max(0.0, min(1.0, (x - xmin) / (xmax - xmin))) * (nx - 1)
        v = max(0.0, min(1.0, (ymax - y) / (ymax - ymin))) * (nz - 1)
        i0, j0 = min(nx - 2, int(u)), min(nz - 2, int(v))
        fx, fz = u - i0, v - j0
        return (el[j0 * nx + i0] * (1 - fx) + el[j0 * nx + i0 + 1] * fx) * (1 - fz) + (
            el[(j0 + 1) * nx + i0] * (1 - fx) + el[(j0 + 1) * nx + i0 + 1] * fx
        ) * fz

    is_coastal = key in ("kr_incheon_songdo", "kr_jeju_seongsan")
    if key == "kr_jeju_seongsan":
        base_elev, water_z = 2.0, 0.0
    elif key == "kr_incheon_songdo":
        base_elev, water_z = 4.0, 0.0
    elif key == "kr_suwon_hwaseong":
        base_elev, water_z = 38.0, 4.0
    elif key == "kr_gyeongju_historic":
        base_elev, water_z = 30.0, 3.0
    elif key == "kr_daejeon_expo":
        base_elev, water_z = 31.0, 2.0
    else:
        base_elev, water_z = min(elev_grid["elevations"]), 0.5

    def sample_elev(x, y):
        val = sample_raw_elev(x, y) - base_elev
        return max(0.0, val) if is_coastal else val

    coast_lines, outer_polys, inner_polys, river_segs, park_polys = [], [], [], [], []
    fortress_walls = []
    for el in osm.get("elements", []):
        t = el.get("tags", {})
        if t.get("natural") == "coastline" and len(el.get("geometry", [])) >= 2:
            coast_lines.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])
        is_w = (t.get("natural") == "water" or t.get("waterway") == "riverbank")
        if is_w:
            if el.get("geometry"):
                pts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
                if len(pts) >= 4:
                    outer_polys.append(pts)
            elif el.get("members"):
                o_segs = [[latlon_to_xy(g["lat"], g["lon"]) for g in m["geometry"]] for m in el["members"] if m.get("geometry") and m.get("role", "outer") in ("outer", "")]
                i_segs = [[latlon_to_xy(g["lat"], g["lon"]) for g in m["geometry"]] for m in el["members"] if m.get("geometry") and m.get("role") == "inner"]
                outer_polys.extend(stitch_rings(o_segs))
                inner_polys.extend(stitch_rings(i_segs))
        if t.get("waterway") in ("river", "stream") and len(el.get("geometry", [])) >= 2:
            rpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            hw = 28.0 if (t.get("waterway") == "river" or key == "kr_daejeon_expo") else 9.0
            for idx in range(len(rpts) - 1):
                mx, my = 0.5 * (rpts[idx][0] + rpts[idx + 1][0]), 0.5 * (rpts[idx][1] + rpts[idx + 1][1])
                if not is_coastal and sample_raw_elev(mx, my) > base_elev + 16.0:
                    continue
                river_segs.append((rpts[idx][0], rpts[idx][1], rpts[idx + 1][0], rpts[idx + 1][1], hw))
        if t.get("historic") in ("city_gate", "fort", "citywalls") or t.get("barrier") == "city_wall":
            if el.get("geometry") and len(el["geometry"]) >= 2:
                fortress_walls.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])
        if (
            (t.get("leisure") in ("park", "garden") or t.get("natural") in ("wood", "grassland", "scrub") or t.get("landuse") in ("forest", "grass", "recreation_ground"))
            and el.get("geometry")
            and len(el.get("geometry", [])) >= 4
        ):
            park_polys.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])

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
    mat_silver = make_mat("SilverSteel", (0.86, 0.89, 0.94), 0.88, 0.18)
    mat_sea = make_mat("HanRiverWater", (0.04, 0.29, 0.52), 0.35, 0.12, (0.02, 0.16, 0.32), 0.32)
    mat_pond = make_mat("NeonPlazaWater", (0.08, 0.56, 0.84), 0.25, 0.10, (0.06, 0.45, 0.75), 0.35)
    mat_stone = make_mat("GraniteLight", (0.82, 0.80, 0.76), 0.04, 0.70)
    mat_fortress = make_mat("FortressStone", (0.48, 0.46, 0.43), 0.02, 0.86)
    mat_obs_glass = make_mat("ObsGlass", (0.16, 0.34, 0.54), 0.85, 0.08, (0.12, 0.48, 0.84), 0.42)
    mat_neon_warm = make_mat("NeonWarmSpot", (1.0, 0.86, 0.52), 0.1, 0.2, (1.0, 0.80, 0.42), 1.45)
    mat_neon_cyan = make_mat("NeonBridgeCyan", (0.28, 0.88, 0.98), 0.2, 0.2, (0.22, 0.85, 0.98), 1.50)
    mat_lawn = make_mat("PlazaLawn", (0.16, 0.48, 0.20), 0.0, 0.88)
    mat_red = make_mat("BridgeRedArch", (0.82, 0.16, 0.14), 0.45, 0.30, (0.85, 0.15, 0.12), 0.35)
    mat_wood = make_mat("BridgeCedarWood", (0.58, 0.38, 0.22), 0.02, 0.78)
    mat_trunk = make_mat("TreeTrunk", (0.34, 0.24, 0.16), 0.0, 0.90)
    mat_leaf = make_mat("TreeCanopy1", (0.15, 0.44, 0.17), 0.0, 0.84)

    bldg_mats = create_building_palette()
    veh_mats = create_vehicle_palette()
    rail_mats = create_rail_palette()

    water_field = build_stage2_water_mesh(
        key, x_min, x_max, y_min, y_max, water_z, is_coastal,
        coast_lines, outer_polys, inner_polys, river_segs, sample_raw_elev, base_elev, mat_sea
    )

    def sample_wf(x, y):
        nu, nv = water_field.shape[1], water_field.shape[0]
        u = max(0.0, min(1.0, (x - x_min) / (x_max - x_min))) * (nu - 1)
        v = max(0.0, min(1.0, (y - y_min) / (y_max - y_min))) * (nv - 1)
        i0, j0 = min(nu - 2, int(u)), min(nv - 2, int(v))
        fx, fy = u - i0, v - j0
        return float(
            (water_field[j0, i0] * (1 - fx) + water_field[j0, i0 + 1] * fx) * (1 - fy)
            + (water_field[j0 + 1, i0] * (1 - fx) + water_field[j0 + 1, i0 + 1] * fx) * fy
        )

    def in_water(x, y):
        return sample_wf(x, y) >= 0.42

    # High-res 160x160 Terrain tapered cleanly into Marching Squares water/sea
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
            w = sample_wf(x, y)
            s = max(0.0, min(1.0, (w - 0.30) / 0.38))
            carve = s * s * (3.0 - 2.0 * s)
            base_land = max(water_z + 0.50, land_z)
            z = base_land * (1.0 - carve) + (water_z - 2.6) * carve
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
            if max_z < water_z + 0.02:
                vc = (0.04, 0.16, 0.28, 1.0)
            elif is_coastal and avg_z < 1.8 and key == "kr_jeju_seongsan":
                vc = (0.34 + n, 0.32 + n, 0.30 + n, 1.0)  # Jeju dark volcanic coastal basalt shoreline!
            elif is_coastal and avg_z < 2.2:
                vc = (0.76 + n, 0.69 + n, 0.54 + n, 1.0)
            elif any(_pt_in_poly(cx_f, cy_f, p) for p in park_polys):
                vc = (0.14 + n, 0.42 + n, 0.17 + n, 1.0)
            elif key == "kr_jeju_seongsan" and avg_z > 8.0:
                vc = (0.15 + n, 0.40 + n, 0.16 + n, 1.0)
            elif avg_z > 20.0:
                vc = (0.14 + n, 0.36 + n, 0.16 + n, 1.0)
            else:
                vc = (0.21 + n, 0.23 + n, 0.26 + n, 1.0)
            for loop in f.loops:
                loop[col_layer] = vc
    ter_mesh = bpy.data.meshes.new(key + "_TerrainMesh")
    bm_ter.to_mesh(ter_mesh)
    bm_ter.free()
    ter_obj = bpy.data.objects.new(f"{key}_Terrain", ter_mesh)
    ter_obj.data.materials.append(mat_terrain)
    bpy.context.collection.objects.link(ter_obj)

    def safe_z(x, y):
        if in_water(x, y):
            return water_z + 0.4
        return max(water_z + 0.6, sample_elev(x, y))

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
    hero_mats = [mat_stone, mat_fortress, mat_silver, mat_obs_glass, mat_pond, mat_neon_warm, mat_dark_steel, mat_neon_cyan, mat_lawn, mat_red, mat_wood]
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
                        br_pts = [(x, y, max(water_z + 6.2, sample_elev(x, y) + 1.4)) for x, y in seg_r]
                        add_ribbon(bm_bridges, br_pts, ROAD_W[hw])
                    else:
                        rd_pts = [(x, y, safe_z(x, y) + 0.14) for x, y in seg_r]
                        add_ribbon(bm_roads, rd_pts, ROAD_W[hw])
                elif hw in TRAIL_T:
                    tr_pts = [(x, y, (max(water_z + 5.6, sample_elev(x, y) + 0.9) if is_br else safe_z(x, y) + 0.10)) for x, y in seg_r]
                    add_ribbon(bm_trails, tr_pts, 1.45)

        if t.get("railway") in ("rail", "light_rail", "monorail", "tram"):
            if t.get("tunnel") == "yes":
                continue
            for seg in clip_polyline_to_rect(pts2d, x_min, x_max, y_min, y_max):
                if len(seg) >= 2:
                    is_rbr = t.get("bridge") == "yes"
                    r_pts = [(x, y, (max(water_z + 6.8, sample_elev(x, y)) if is_rbr else safe_z(x, y)) + 0.18) for x, y in resample_polyline_2d(seg, 14.0)]
                    add_railway_track(bm_rails, r_pts, include_ballast=not is_rbr, add_catenary=not t.get("service"))

        if t.get("amenity") == "parking" and len(pts2d) >= 4:
            poly = pts2d[:-1] if pts2d[0] == pts2d[-1] else pts2d
            cx, cy = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
            if in_chunk(cx, cy) and not in_water(cx, cy):
                pz = safe_z(cx, cy) + 0.35
                try:
                    bm_park.faces.new([bm_park.verts.new((p[0], p[1], pz)) for p in poly])
                    populate_parking_vehicles(bm_lines, bm_veh, poly, pz, park_count)
                    park_count += 1
                except ValueError:
                    pass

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
            if in_water(cx, cy):
                continue
            # Clear OSM building boxes directly beneath signature hero icons so sculpted monuments have zero z-fighting
            if key == "kr_incheon_songdo" and (-470 <= cx <= -370 and 70 <= cy <= 170):
                continue
            if key == "kr_daejeon_expo" and (-60 <= cx <= 60 and 75 <= cy <= 165):
                continue
            if key == "kr_suwon_hwaseong" and (-80 <= cx <= 80 and -65 <= cy <= 65):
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

    # --------------------------------------------------------------------------
    # RENEWED SIGNATURE HERO MONUMENTS
    # --------------------------------------------------------------------------
    if key == "kr_incheon_songdo":
        # 1. Posco Tower-Songdo (-420, 120) — 305m tapered triangular-chamfered landmark + illuminated crown beacon!
        px, py = -420.0, 120.0
        pz = safe_z(px, py)
        _bm_box(bm_hero, px, py, pz - 2.0, 96.0, 96.0, 4.5, 0)
        bm_add_cyl(bm_hero, px, py, pz + 2.5, 36.0, 29.0, 110.0, segs=6, mat_idx=3)
        bm_add_cyl(bm_hero, px, py, pz + 112.5, 29.0, 22.0, 110.0, segs=6, mat_idx=3)
        bm_add_cyl(bm_hero, px, py, pz + 222.5, 22.0, 13.5, 76.0, segs=6, mat_idx=2)
        bm_add_cyl(bm_hero, px, py, pz + 298.5, 14.0, 14.0, 5.0, segs=6, mat_idx=7)
        bm_add_cyl(bm_hero, px, py, pz + 303.5, 3.0, 0.5, 12.0, segs=6, mat_idx=2)

        # 2. Songdo Tri-Bowl (-64.0, -155.0) — 3 iconic inverted truncated aluminum shells in reflecting canal pool!
        tx, ty = -64.0, -155.0
        _bm_box(bm_hero, tx, ty, water_z - 1.5, 115.0, 72.0, 2.2, 4)
        for ox, oy, r0, r1, h_tb in [(-32.0, 0.0, 8.5, 23.0, 16.0), (0.0, 12.0, 9.5, 25.0, 18.0), (32.0, -4.0, 8.0, 21.0, 15.0)]:
            bm_add_cyl(bm_hero, tx + ox, ty + oy, water_z + 0.7, r0, r1, h_tb, segs=20, mat_idx=2)
            bm_add_cyl(bm_hero, tx + ox, ty + oy, water_z + 0.7 + h_tb, r1 * 0.96, r1 * 0.96, 1.2, segs=20, mat_idx=7)

        # 3. Central Park Illuminated Pedestrian Footbridges across Canal
        for cx_b in (-220.0, 120.0):
            for sgn in (-1, 1):
                prev_a = None
                for k in range(13):
                    u = k / 12.0
                    by = -185.0 + 95.0 * u
                    bz = water_z + 5.0 + 11.0 * math.sin(math.pi * u)
                    pt = (cx_b + sgn * 4.5, by, bz)
                    if prev_a is not None:
                        bm_add_strut(bm_hero, prev_a, pt, radius=0.55, mat_idx=7)
                    prev_a = pt

    elif key == "kr_suwon_hwaseong":
        # 1. Hwaseong Haenggung Palace Courtyard + Royal Main Hall at (0, 0)
        hz = safe_z(0.0, 0.0)
        _bm_box(bm_hero, 0.0, 0.0, hz - 2.0, 140.0, 110.0, 2.5, 0)
        add_ornate_joseon_gate(bm_gate, 0.0, 0.0, hz + 0.5, w=34.0, d=18.0, h_base=2.6, yaw=0.0, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)
        add_ornate_joseon_gate(bm_gate, 0.0, -48.0, hz + 0.5, w=24.0, d=12.0, h_base=2.0, yaw=0.0, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)

        # 2. Historic Hwaseong Fortress Stone Curtain Walls draped accurately along SRTM terrain!
        wall_chains = fortress_walls if fortress_walls else [
            [(-520.0, 420.0), (0.0, 420.0), (460.0, 420.0), (460.0, -240.0)]
        ]
        for ch in wall_chains:
            for seg in clip_polyline_to_rect(ch, x_min + 20, x_max - 20, y_min + 20, y_max - 20):
                if len(seg) < 2:
                    continue
                res = resample_polyline_2d(seg, 16.0)
                for idx in range(len(res) - 1):
                    p0, p1 = res[idx], res[idx + 1]
                    mid = (0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1]))
                    ang = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
                    hl = max(2.0, math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * 0.54)
                    wz = safe_z(mid[0], mid[1]) - 1.5
                    bm_add_oriented_box(bm_hero, mid[0], mid[1], wz, wz + 8.5, ang, hl, 2.4, 1)
                    bm_add_oriented_box(bm_hero, mid[0], mid[1], wz + 8.5, wz + 9.2, ang, hl, 2.6, 5)
        # Janganmun North Gate & Paldalmun South Gatehouses + Hwahongmun Water Gate
        for gx_p, gy_p, gm_name in [(0.0, 420.0, True), (360.0, 420.0, False)]:
            gz_p = safe_z(gx_p, gy_p)
            add_ornate_joseon_gate(bm_gate, gx_p, gy_p, gz_p + 0.5, w=32.0, d=16.0, h_base=4.2, yaw=0.0, is_dongdaemun=gm_name, vertical_plaque=False, wing_walls=True)

        for tx, ty in [(-65, -20), (65, 25), (-120, 140), (140, -140), (280, 310)]:
            add_tree(float(tx), float(ty), sc=1.25)

    elif key == "kr_gyeongju_historic":
        # 1. Cheomseongdae Curved Stone Bottle Astronomical Observatory at (0, 0)
        cz = safe_z(0.0, 0.0)
        _bm_box(bm_hero, 0.0, 0.0, cz - 1.5, 48.0, 48.0, 2.2, 8)
        bm_add_cyl(bm_hero, 0.0, 0.0, cz + 0.7, 7.6, 7.6, 1.4, segs=16, mat_idx=0)
        # Iconic smooth parabolic curved granite bottle silhouette (9 tiers -> 18m tall landmark visibility!)
        tiers_ch = [(0.7, 6.2, 5.4, 2.4), (3.1, 5.4, 4.7, 2.4), (5.5, 4.7, 4.1, 2.4), (7.9, 4.1, 3.7, 2.4), (10.3, 3.7, 3.5, 2.4), (12.7, 3.5, 3.6, 2.0)]
        for z_off, r0, r1, dh in tiers_ch:
            bm_add_cyl(bm_hero, 0.0, 0.0, cz + 1.4 + z_off, r0, r1, dh, segs=24, mat_idx=0)
        _bm_box(bm_hero, 0.0, 0.0, cz + 16.2, 7.8, 7.8, 2.2, 5)

        # 2. Daereungwon Royal Silla Burial Mounds (smooth lush emerald dome hills around (-215, 160))
        for mx, my, rx, rz in [(-210.0, 155.0, 46.0, 23.0), (-295.0, 110.0, 38.0, 19.0), (-140.0, 225.0, 34.0, 17.0), (-260.0, 235.0, 32.0, 16.0), (-135.0, 95.0, 28.0, 14.0)]:
            tz = safe_z(mx, my)
            bm_add_sphere(bm_hero, mx, my, tz - 1.5, rx, rx * 0.88, rz, u_segs=24, v_segs=12, mat_idx=8, smooth=True)

        # 3. Woljeonggyo Roofed Bridge across Namcheon River (-120.0, -480.0)
        bm_add_oriented_box(bm_hero, -120.0, -480.0, water_z - 2.0, water_z + 5.8, 0.0, 68.0, 14.0, 0)
        add_ornate_joseon_gate(bm_gate, -120.0, -480.0, water_z + 5.8, w=58.0, d=14.0, h_base=2.2, yaw=0.0, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)

        for tx, ty in [(-60, 40), (-110, 175), (-320, 180), (-180, 280), (90, -120), (140, 110)]:
            add_tree(float(tx), float(ty), sc=1.3)

    elif key == "kr_jeju_seongsan":
        # 1. Seongsan Ilchulbong Volcanic Crater Rim Tuff Pinnacles ('99 peaks crown' atop green SRTM caldera!)
        for k in range(28):
            ang = 2 * math.pi * k / 28.0
            rad = 185.0 + 18.0 * math.sin(ang * 3.0)
            px, py = 12.0 + rad * math.cos(ang), 6.0 + rad * math.sin(ang)
            tz = sample_elev(px, py)
            ph = 14.0 + 11.0 * abs(math.sin(ang * 5.0 + 0.7))
            bm_add_cyl(bm_hero, px, py, tz - 4.0, 16.0, 3.2, ph, segs=7, mat_idx=1)
        # Crater Observation Boardwalk Deck on NW rim + Coastal Sea Jetty Pier
        oz_deck = sample_elev(-165.0, 75.0)
        _bm_box(bm_hero, -165.0, 75.0, oz_deck, 28.0, 18.0, 2.5, 10)
        _bm_box(bm_hero, -165.0, 75.0, oz_deck + 2.5, 29.0, 19.0, 0.8, 5)
        for tx, ty in [(-390, -120), (-440, 40), (-360, 180), (-460, -210)]:
            add_tree(float(tx), float(ty), sc=1.25)

    elif key == "kr_daejeon_expo":
        # 1. Hanbit Tower (0, 120) — 93m Space Age truncated granite cone tower + glowing UFO ring + lattice spire!
        hx, hy = 0.0, 120.0
        hz = safe_z(hx, hy)
        bm_add_cyl(bm_hero, hx, hy, hz - 3.0, 36.0, 32.0, 6.0, segs=24, mat_idx=0)
        bm_add_cyl(bm_hero, hx, hy, hz + 3.0, 16.5, 9.2, 42.0, segs=16, mat_idx=0)
        # Iconic glowing tilted/flying saucer observation deck ring!
        bm_add_cyl(bm_hero, hx, hy, hz + 45.0, 22.0, 24.0, 7.5, segs=24, mat_idx=3)
        bm_add_cyl(bm_hero, hx, hy, hz + 48.0, 24.8, 24.8, 2.2, segs=24, mat_idx=7)
        bm_add_cyl(bm_hero, hx, hy, hz + 52.5, 18.0, 6.5, 12.0, segs=24, mat_idx=2)
        bm_add_cyl(bm_hero, hx, hy, hz + 64.5, 6.5, 3.2, 24.0, segs=12, mat_idx=2)
        bm_add_cyl(bm_hero, hx, hy, hz + 88.5, 3.6, 0.4, 14.0, segs=12, mat_idx=5)

        # 2. Expo Bridge Twin Inclined Arches spanning Gapcheon River (X=0, Y=-282..-8)
        ex, y0, y1 = 0.0, -282.0, -8.0
        bm_add_oriented_box(bm_hero, ex, 0.5 * (y0 + y1), water_z + 10.0, water_z + 12.0, math.pi / 2, 142.0, 11.0, 6)
        # Twin inclined red/cyan parabolic steel arches straddling bridge deck!
        for sd, m_arch in [(-1, 9), (1, 7)]:
            prev_p = None
            for k in range(19):
                u = k / 18.0
                py_a = y0 + (y1 - y0) * u
                arc_h = 46.0 * math.sin(math.pi * u)
                px_a = ex + sd * (10.5 - 6.5 * math.sin(math.pi * u))
                cur_p = (px_a, py_a, water_z + 12.0 + arc_h)
                if prev_p is not None:
                    bm_add_strut(bm_hero, prev_p, cur_p, radius=1.55, mat_idx=m_arch)
                if k % 2 == 1:
                    bm_add_strut(bm_hero, (ex + sd * 9.5, py_a, water_z + 11.5), cur_p, radius=0.25, mat_idx=2)
                prev_p = cur_p

        for tx, ty in [(-80, 140), (85, 130), (-140, 220), (130, 240)]:
            add_tree(float(tx), float(ty), sc=1.2)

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
    print(f"EXPORTED STAGE1 RENEW {key} -> bldgs:{b_count} file:{out_path} size:{os.path.getsize(out_path)/1048576:.2f} MB", flush=True)


if __name__ == "__main__":
    clean_banpo_static_rainbow_cards()
    for key, glb in [
        ("kr_incheon_songdo", "kr-incheon-songdo.glb"),
        ("kr_suwon_hwaseong", "kr-suwon-hwaseong.glb"),
        ("kr_gyeongju_historic", "kr-gyeongju-historic.glb"),
        ("kr_jeju_seongsan", "kr-jeju-seongsan.glb"),
        ("kr_daejeon_expo", "kr-daejeon-expo.glb"),
    ]:
        build_stage1_renew_city(key, glb)
