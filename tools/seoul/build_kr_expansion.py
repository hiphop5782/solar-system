import json
import math
import os
import sys
import numpy as np
import bpy
import bmesh

SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
TOOLS_SEOUL = os.path.abspath(os.path.dirname(__file__))
for d in (TOOLS_SEOUL, SCRATCH):
    if d not in sys.path:
        sys.path.insert(0, d)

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

OUT_DIR = r"c:\Users\PC\Documents\gemini-workspace\solar-system\src\assets\models"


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


def bm_add_cyl(bm, cx, cy, z0, r1, r2, h, segs=16, mat_idx=0):
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h)
    verts = ret["verts"]
    for v in verts:
        v.co = (cx + v.co.x, cy + v.co.y, z0 + h * 0.5 + v.co.z)
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat_idx


def bm_add_sphere(bm, cx, cy, cz, rx, ry, rz, u_segs=12, v_segs=8, mat_idx=0, smooth=False):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=1.0)
    verts = ret["verts"]
    for v in verts:
        v.co = (cx + v.co.x * rx, cy + v.co.y * ry, cz + v.co.z * rz)
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat_idx
            if smooth:
                f.smooth = True


def _pt_in_poly_vec(gx, gy, poly):
    """Vectorized point-in-polygon over (ny, nx) grid arrays gx, gy."""
    inside = np.zeros(gx.shape, dtype=bool)
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        cond = (y1 > gy) != (y2 > gy)
        denom = (y2 - y1) if abs(y2 - y1) > 1e-12 else 1e-12
        x_int = (x2 - x1) * (gy - y1) / denom + x1
        inside ^= cond & (gx < x_int)
    return inside


def build_smooth_water_mesh(key, x_min, x_max, y_min, y_max, water_z, water_polys, river_segs, coast_poly, mat_sea):
    """Build smooth contour water surface via 193x193 blurred field + Marching Squares; returns smoothed field for beach tapering."""
    rw = 193
    xs = np.linspace(x_min, x_max, rw, dtype=np.float32)
    ys = np.linspace(y_min, y_max, rw, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)
    mask = np.zeros((rw, rw), dtype=np.float32)

    if coast_poly is not None:
        mask[_pt_in_poly_vec(gx, gy, coast_poly)] = 1.0
    for poly in water_polys:
        mask[_pt_in_poly_vec(gx, gy, poly)] = 1.0
    for x1, y1, x2, y2, hw in river_segs:
        dx, dy = x2 - x1, y2 - y1
        ln2 = dx * dx + dy * dy
        if ln2 < 1e-6:
            d2 = (gx - x1) ** 2 + (gy - y1) ** 2
        else:
            t = np.clip(((gx - x1) * dx + (gy - y1) * dy) / ln2, 0.0, 1.0)
            qx, qy = x1 + t * dx, y1 + t * dy
            d2 = (gx - qx) ** 2 + (gy - qy) ** 2
        mask[d2 <= hw * hw] = 1.0

    # Two gentle separable blur passes create a smooth signed transition across shorelines
    k = np.array([0.20, 0.60, 0.20], dtype=np.float32)
    blurred = mask
    for _ in range(2):
        blurred = np.apply_along_axis(lambda m: np.convolve(np.pad(m, 1, mode="edge"), k, mode="valid"), 0, blurred)
        blurred = np.apply_along_axis(lambda m: np.convolve(np.pad(m, 1, mode="edge"), k, mode="valid"), 1, blurred)
    field = np.where(mask > 0.5, np.maximum(blurred, 0.62), blurred)
    # Place water boundary slightly shoreward (T=0.26) so gently sloping terrain slices a silky beach contour
    T = 0.26

    bm = bmesh.new()
    grid_verts = {}
    edge_verts = {}

    def get_gv(j, i):
        v = grid_verts.get((j, i))
        if v is None:
            v = bm.verts.new((float(xs[i]), float(ys[j]), water_z))
            grid_verts[(j, i)] = v
        return v

    def get_ev(pA, pB):
        ek = (pA, pB) if pA < pB else (pB, pA)
        v = edge_verts.get(ek)
        if v is None:
            vA = float(field[pA[0], pA[1]])
            vB = float(field[pB[0], pB[1]])
            denom = vB - vA
            t = 0.5 if abs(denom) < 1e-6 else max(0.02, min(0.98, (T - vA) / denom))
            x = float(xs[pA[1]] + (xs[pB[1]] - xs[pA[1]]) * t)
            y = float(ys[pA[0]] + (ys[pB[0]] - ys[pA[0]]) * t)
            v = bm.verts.new((x, y, water_z))
            edge_verts[ek] = v
        return v

    for j in range(rw - 1):
        for i in range(rw - 1):
            pts = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
            vals = [float(field[p[0], p[1]]) for p in pts]
            ins = [v >= T for v in vals]
            if not any(ins):
                continue
            if all(ins):
                try:
                    bm.faces.new([get_gv(p[0], p[1]) for p in pts])
                except ValueError:
                    pass
                continue
            if ins == [True, False, True, False] or ins == [False, True, False, True]:
                if 0.25 * sum(vals) < T:
                    if ins[0]:
                        tri1 = [get_ev(pts[3], pts[0]), get_gv(*pts[0]), get_ev(pts[0], pts[1])]
                        tri2 = [get_ev(pts[1], pts[2]), get_gv(*pts[2]), get_ev(pts[2], pts[3])]
                    else:
                        tri1 = [get_ev(pts[0], pts[1]), get_gv(*pts[1]), get_ev(pts[1], pts[2])]
                        tri2 = [get_ev(pts[2], pts[3]), get_gv(*pts[3]), get_ev(pts[3], pts[0])]
                    for tri in (tri1, tri2):
                        try:
                            bm.faces.new(tri)
                        except ValueError:
                            pass
                    continue
            ring = []
            for idx in range(4):
                pA, inA = pts[idx], ins[idx]
                pB, inB = pts[(idx + 1) % 4], ins[(idx + 1) % 4]
                if inA:
                    ring.append(get_gv(pA[0], pA[1]))
                if inA != inB:
                    ring.append(get_ev(pA, pB))
            if len(ring) >= 3:
                try:
                    bm.faces.new(ring)
                except ValueError:
                    pass

    bmesh.ops.triangulate(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    riv_mesh = bpy.data.meshes.new(key + "_WaterMesh")
    bm.to_mesh(riv_mesh)
    bm.free()
    riv_obj = bpy.data.objects.new(f"{key}_Water", riv_mesh)
    riv_obj.data.materials.append(mat_sea)
    bpy.context.collection.objects.link(riv_obj)
    return field, xs, ys


def build_kr_city(key, glb_name, x_min=-1060.0, x_max=1060.0, y_min=-1060.0, y_max=1060.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with open(os.path.join(SCRATCH, f"osm_{key}.json"), "r", encoding="utf-8") as f:
        osm = json.load(f)
    with open(os.path.join(SCRATCH, f"elev_{key}.json"), "r", encoding="utf-8") as f:
        elev_grid = json.load(f)

    lat0, lon0 = elev_grid["lat0"], elev_grid["lon0"]
    cos_lat = math.cos(math.radians(lat0))
    is_coastal = key == "kr_gangneung_gyeongpo"
    base_elev = 4.0 if is_coastal else min(elev_grid["elevations"])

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
    for el in osm.get("elements", []):
        t = el.get("tags", {})
        if t.get("natural") == "coastline" and len(el.get("geometry", [])) >= 2:
            cpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            if cpts[0] != cpts[-1]:
                coast_lines.append(cpts)
        if t.get("natural") == "water" or t.get("water") in ("river", "lake", "sea", "stream", "reservoir", "pond") or t.get("waterway") == "riverbank":
            geoms = [el.get("geometry", [])] if el.get("geometry") else [
                m.get("geometry", []) for m in el.get("members", []) if m.get("geometry") and m.get("role", "outer") == "outer"
            ]
            for geom in geoms:
                if len(geom) >= 4:
                    pts = [latlon_to_xy(g["lat"], g["lon"]) for g in geom]
                    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
                    if max(xs) >= x_min - 250 and min(xs) <= x_max + 250 and max(ys) >= y_min - 250 and min(ys) <= y_max + 250:
                        water_polys.append(pts)
        if t.get("waterway") in ("river", "stream") and len(el.get("geometry", [])) >= 2:
            rpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            rpts_clip = [p for p in rpts if x_min - 300 <= p[0] <= x_max + 300 and y_min - 300 <= p[1] <= y_max + 300]
            if len(rpts_clip) >= 2:
                rw_half = 24.0 if t.get("waterway") == "river" else 8.0
                for idx in range(len(rpts_clip) - 1):
                    river_segs.append((rpts_clip[idx][0], rpts_clip[idx][1], rpts_clip[idx + 1][0], rpts_clip[idx + 1][1], rw_half))

    east_sea_poly = None
    if key == "kr_gangneung_gyeongpo" and coast_lines:
        main_coast = max(coast_lines, key=len)
        east_sea_poly = main_coast + [(3600.0, main_coast[-1][1]), (3600.0, main_coast[0][1])]

    def _dist_seg_sq(px, py, x1, y1, x2, y2):
        dx, dy = x2 - x1, y2 - y1
        ln2 = dx * dx + dy * dy
        if ln2 < 1e-6:
            return (px - x1) ** 2 + (py - y1) ** 2
        t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / ln2))
        qx, qy = x1 + t * dx, y1 + t * dy
        return (px - qx) ** 2 + (py - qy) ** 2

    def in_sea_or_water(x, y):
        if east_sea_poly is not None and _pt_in_poly(x, y, east_sea_poly):
            return True
        for x1, y1, x2, y2, hw in river_segs:
            if _dist_seg_sq(x, y, x1, y1, x2, y2) <= hw * hw:
                return True
        for poly in water_polys:
            if _pt_in_poly(x, y, poly):
                return True
        return False

    has_water_mesh = is_coastal or bool(water_polys) or bool(river_segs)
    if is_coastal:
        water_z = 0.0
    elif key == "kr_jeonju_hanok":
        water_z = sample_elev(-350.0, -350.0) - 2.0
    else:
        water_z = sample_elev(0.0, 0.0) - 2.5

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
            key, x_min, x_max, y_min, y_max, water_z, water_polys, river_segs, east_sea_poly, mat_sea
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

    # High-res 160x160 Terrain grid (~13.2m spacing) tapered smoothly into water without blocky cliff quads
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
            n = 0.015 * math.sin(i * 1.7 + j * 2.3)
            if has_water_mesh and max_z < water_z + 0.02:
                vc = (0.04, 0.16, 0.28, 1.0)
            elif is_coastal and avg_z < 2.6:
                vc = (0.78 + n, 0.70 + n, 0.54 + n, 1.0)
            elif key == "kr_daegu_83tower" and avg_z > 25.0:
                vc = (0.14 + n, 0.36 + n, 0.15 + n, 1.0)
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

    def in_chunk(x, y):
        return x_min <= x <= x_max and y_min <= y <= y_max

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
            if ln < 0.05:
                continue
            nx, ny = -dy / ln * half_w, dx / ln * half_w
            vl, vr = bm.verts.new((x + nx, y + ny, z)), bm.verts.new((x - nx, y - ny, z))
            if prev_l is not None:
                try:
                    bm.faces.new((prev_l, prev_r, vr, vl))
                except ValueError:
                    pass
            prev_l, prev_r = vl, vr

    bm_roads, bm_trails, bm_bridges, bm_rails, bm_park, bm_bldg, bm_rooftop, bm_lines, bm_veh, bm_trunks, bm_leaves = (
        bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    )
    bldg_uv = bm_bldg.loops.layers.uv.new("UVMap")
    hero_mats = [mat_stone, mat_dark_steel, mat_silver, mat_obs_glass, mat_pond, mat_neon_warm, mat_neon_cyan, mat_fortress, mat_lawn]
    bm_hero, bm_gate = bmesh.new(), bmesh.new()
    gate_mats = make_gate_materials()

    def add_tree(tx, ty, sc=1.0):
        tz = safe_z(tx, ty)
        bm_add_cyl(bm_trunks, tx, ty, tz, 0.36 * sc, 0.24 * sc, 3.4 * sc, segs=7, mat_idx=0)
        bm_add_sphere(bm_leaves, tx, ty, tz + 4.8 * sc, 2.5 * sc, 2.5 * sc, 2.0 * sc, 8, 6, mat_idx=0)

    b_count, park_count, bldg_centroids = 0, 0, {}
    for el in osm.get("elements", []):
        tags = el.get("tags", {})
        geom = el.get("geometry", [])
        if len(geom) < 2:
            continue
        pts_xy = [latlon_to_xy(g["lat"], g["lon"]) for g in geom]
        if not any(in_chunk(x, y) for x, y in pts_xy):
            continue
        rw_tag = tags.get("railway")
        if tags.get("tunnel") == "yes" or (str(tags.get("layer", "0")).startswith("-") and rw_tag != "rail"):
            continue
        clipped = [(max(x_min, min(x_max, x)), max(y_min, min(y_max, y))) for x, y in pts_xy]

        hw_tag = tags.get("highway") or rw_tag
        if hw_tag:
            is_bridge = tags.get("bridge") == "yes"
            if rw_tag in ("rail", "light_rail"):
                for sp in clip_polyline_to_rect(pts_xy, x_min, x_max, y_min, y_max):
                    pts_xyz = [(x, y, safe_z(x, y) + (10.0 if is_bridge else 0.14)) for x, y in resample_polyline_2d(sp, 12.0)]
                    add_railway_track(bm_rails, pts_xyz, include_ballast=not is_bridge, add_catenary=not tags.get("service"))
                continue
            if rw_tag:
                continue
            if is_bridge:
                pts_xyz = [(x, y, max(safe_z(x, y) + 1.5, water_z + 11.5)) for x, y in clipped]
                add_ribbon(bm_bridges, pts_xyz, 6.0)
            elif hw_tag in ("footway", "path", "steps", "pedestrian", "track", "cycleway"):
                add_ribbon(bm_trails, [(x, y, safe_z(x, y) + 0.36) for x, y in clipped], 1.35)
            else:
                hw = 7.2 if hw_tag in ("primary", "trunk", "motorway") else (4.8 if hw_tag == "secondary" else (3.4 if hw_tag in ("tertiary", "unclassified", "residential") else 2.4))
                add_ribbon(bm_roads, [(x, y, safe_z(x, y) + 0.44) for x, y in clipped], hw)
            continue

        if tags.get("amenity") == "parking" and len(clipped) >= 3:
            poly = clipped[:-1]
            pts_xyz = [(x, y, safe_z(x, y) + 0.35) for x, y in poly]
            if len(pts_xyz) >= 3:
                cz = sum(p[2] for p in pts_xyz) / len(pts_xyz)
                try:
                    bm_park.faces.new([bm_park.verts.new((p[0], p[1], cz)) for p in pts_xyz])
                    populate_parking_vehicles(bm_lines, bm_veh, poly, cz, park_count)
                    park_count += 1
                except ValueError:
                    pass
            continue

        if tags.get("building") and len(pts_xy) >= 3:
            pts_base = pts_xy[:-1]
            if len(pts_base) < 3:
                continue
            cx, cy = sum(p[0] for p in pts_base) / len(pts_base), sum(p[1] for p in pts_base) / len(pts_base)
            if not (x_min <= cx < x_max and y_min <= cy < y_max):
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
            if key == "kr_jeonju_hanok" and -460 <= cx <= 480 and -460 <= cy <= 460:
                if levels <= 2 or "한옥" in nm or raw_h <= 8.0:
                    h = min(h, 4.6)
                    mat_i = 11  # CityBuildingHanok -> cream wall + timber beams + pitched dark Giwa roof (12)!
                else:
                    h = min(h, 11.0)
                    mat_i = pick_building_mat_index(tags, levels, h, b_count, nm)
            else:
                mat_i = pick_building_mat_index(tags, levels, h, b_count, nm)
            try:
                add_extruded_building(bm_bldg, bldg_uv, bm_rooftop, pts_base, cx, cy, cz, h, mat_i, roof_mat_i=6)
                b_count += 1
            except ValueError:
                pass

    # Hero Regional Monuments
    if key == "kr_jeonju_hanok":
        gz = safe_z(-140.0, 20.0)
        _bm_box(bm_hero, -140.0, 20.0, gz + 0.1, 110.0, 90.0, 0.4, 0)
        add_ornate_joseon_gate(bm_gate, -140.0, 20.0, gz + 0.5, w=32.0, d=16.0, h_base=2.5, yaw=0.0, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)
        pz = safe_z(-540.0, 50.0)
        add_ornate_joseon_gate(bm_gate, -540.0, 50.0, pz + 0.5, w=36.0, d=18.0, h_base=4.2, yaw=0.05, is_dongdaemun=True, vertical_plaque=False, wing_walls=True)
        for tx, ty in [(-80, 40), (-180, -30), (60, 120), (140, -140)]:
            add_tree(float(tx), float(ty), sc=1.2)

    elif key == "kr_daegu_83tower":
        dz = safe_z(0.0, 0.0)
        bm_add_cyl(bm_hero, 0.0, 0.0, dz, 24.0, 20.0, 12.0, segs=8, mat_idx=0)
        bm_add_cyl(bm_hero, 0.0, 0.0, dz + 12.0, 10.5, 5.2, 122.0, segs=8, mat_idx=2)
        bm_add_cyl(bm_hero, 0.0, 0.0, dz + 134.0, 7.5, 16.5, 14.0, segs=8, mat_idx=3)
        bm_add_cyl(bm_hero, 0.0, 0.0, dz + 148.0, 16.5, 15.0, 12.0, segs=8, mat_idx=6)
        bm_add_cyl(bm_hero, 0.0, 0.0, dz + 160.0, 15.0, 5.0, 10.0, segs=8, mat_idx=2)
        bm_add_cyl(bm_hero, 0.0, 0.0, dz + 170.0, 1.8, 0.35, 32.0, segs=8, mat_idx=5)
        for tx, ty in [(-120, 80), (140, -90), (-180, -140), (160, 150)]:
            add_tree(float(tx), float(ty), sc=1.35)

    elif key == "kr_gangneung_gyeongpo":
        gpz = safe_z(-420.0, -280.0)
        _bm_box(bm_hero, -420.0, -280.0, gpz + 0.1, 70.0, 50.0, 0.6, 0)
        add_ornate_joseon_gate(bm_gate, -420.0, -280.0, gpz + 0.8, w=28.0, d=14.0, h_base=1.8, yaw=0.45, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)
        for tx, ty in [(-380, -210), (-470, -320), (350, -320), (420, 210), (460, -80)]:
            add_tree(float(tx), float(ty), sc=1.4)

    elif key == "kr_gwangju_acc":
        az = safe_z(0.0, 0.0)
        _bm_box(bm_hero, 0.0, 0.0, az + 0.1, 180.0, 130.0, 0.5, 0)
        _bm_box(bm_hero, 0.0, 0.0, az + 0.6, 95.0, 65.0, 0.5, 8)
        for px, py, pw, pd in [(-65.0, 35.0, 48.0, 26.0), (55.0, -30.0, 52.0, 24.0), (0.0, 65.0, 64.0, 22.0)]:
            pz = safe_z(px, py)
            _bm_box(bm_hero, px, py, pz + 0.5, pw, pd, 12.0, 3)
            _bm_box(bm_hero, px, py, pz + 12.5, pw + 2.0, pd + 2.0, 1.4, 6)
        bm_add_cyl(bm_hero, -110.0, -45.0, az + 0.5, 3.2, 2.4, 18.0, segs=12, mat_idx=2)
        _bm_box(bm_hero, -110.0, -45.0, az + 18.5, 5.2, 5.2, 5.2, 5)
        bm_add_cyl(bm_hero, -110.0, 35.0, az + 0.6, 12.0, 11.5, 1.2, segs=20, mat_idx=4)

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
    print(f"EXPORTED KR {key} -> bldgs:{b_count} file:{out_path} size:{os.path.getsize(out_path)/1048576:.2f} MB", flush=True)


if __name__ == "__main__":
    for kr_key, out_f in [
        ("kr_jeonju_hanok", "kr-jeonju-hanok.glb"),
        ("kr_daegu_83tower", "kr-daegu-83tower.glb"),
        ("kr_gangneung_gyeongpo", "kr-gangneung-gyeongpo.glb"),
        ("kr_gwangju_acc", "kr-gwangju-acc.glb"),
    ]:
        build_kr_city(kr_key, out_f)
