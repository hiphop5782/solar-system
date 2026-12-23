#!/usr/bin/env python3
"""Blender 5.0 builder for Japan Major City 3D Diorama GLBs (Draco-compressed).

Builds historically & topographically authentic 3D dioramas from:
  - Geospatial Information Authority of Japan (GSI) 5m/10m DEM elevations
  - OpenStreetMap road, railway, building, moat, river, park & harbor footprints
  - Historically faithful hero architecture from tools/japan/japan_arch_lib.py
Plus upgrades existing tokyo-tower.glb with the 1622 Zojo-ji Sangedatsumon Gate & Daiden!

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.0\\blender.exe" -b -P tools/japan/build_japan_cities.py
  or pass --only jp_tokyo_asakusa,jp_kyoto_kiyomizu or --upgrade-tokyo-tower
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOLS_SEOUL = REPO_ROOT / "tools" / "seoul"
TOOLS_JAPAN = Path(__file__).resolve().parent
for p in (str(TOOLS_SEOUL), str(TOOLS_JAPAN)):
    if p not in sys.path:
        sys.path.insert(0, p)

SCRATCH = Path(r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch")
OUT_DIR = REPO_ROOT / "src" / "assets" / "models"

from seoul_arch_lib import (  # noqa: E402
    add_extruded_building,
    add_natural_city_tree,
    add_railway_track,
    clip_polyline_to_rect,
    create_building_palette,
    create_rail_palette,
    create_vehicle_palette,
    drape_osm_highways,
    make_mat,
    paint_smooth_terrain_bmesh,
    populate_parking_vehicles,
    resample_polyline_2d,
    _bm_box,
    _pt_in_poly,
)
from build_kr_expansion import bm_add_cyl, bm_add_sphere  # noqa: E402
from build_kr_stage2 import build_stage2_water_mesh, stitch_rings, _pt_in_poly_vec  # noqa: E402
from japan_arch_lib import (  # noqa: E402
    _add_local_box,
    _add_local_frustum,
    add_hiroshima_memorial_complex,
    add_japanese_castle_keep,
    add_japanese_gate,
    add_japanese_pagoda,
    add_japanese_temple_hall,
    add_kiyomizu_kakezukuri,
    add_sapporo_monuments,
    add_shibuya_landmarks,
    add_tokyo_skytree_tower,
    add_yokohama_landmarks,
    create_japan_arch_materials,
    pick_jp_building_mat_index,
)


# (key, glb_name, half_ext, is_coastal, base_elev, water_z, allow_perched_water, clear_zones)
JAPAN_SPECS = [
    (
        "jp_tokyo_asakusa",
        "jp-tokyo-asakusa.glb",
        1400.0,
        False,
        2.0,
        0.0,
        False,
        [(-643.3, -97.5, 22.0), (-620.0, 215.3, 28.0), (-676.4, 236.0, 20.0), (-620.0, 274.0, 42.0), (-287.2, -236.9, 44.0), (650.8, -216.0, 68.0)],
    ),
    (
        "jp_tokyo_shibuya",
        "jp-tokyo-shibuya.glb",
        1060.0,
        False,
        14.0,
        -5.0,
        False,
        [(0.0, 0.0, 24.0), (-32.0, 32.0, 22.0), (-156.7, 11.8, 30.0), (137.8, -114.0, 48.0), (267.0, -49.7, 42.0)],
    ),
    (
        "jp_yokohama_minato",
        "jp-yokohama-minato.glb",
        1250.0,
        True,
        0.0,
        0.0,
        False,
        [(-551.2, 8.6, 52.0), (-6.6, 346.3, 52.0), (465.9, -213.8, 42.0), (528.0, -262.3, 38.0), (-67.2, 70.1, 44.0)],
    ),
    (
        "jp_kyoto_kiyomizu",
        "jp-kyoto-kiyomizu.glb",
        1200.0,
        False,
        30.0,
        0.0,
        True,
        [(587.6, -224.6, 46.0), (485.1, -191.4, 20.0), (440.9, -151.3, 22.0), (66.9, 196.8, 22.0)],
    ),
    (
        "jp_osaka_castle",
        "jp-osaka-castle.glb",
        1250.0,
        False,
        2.0,
        0.0,
        True,
        [(-6.9, 1.4, 62.0), (-260.3, -247.8, 26.0), (513.1, 599.9, 44.0), (444.1, 668.6, 44.0)],
    ),
    (
        "jp_hiroshima_peace",
        "jp-hiroshima-peace.glb",
        1250.0,
        False,
        1.5,
        0.0,
        False,
        [(-11.4, 115.2, 32.0), (-87.0, -143.8, 36.0), (-98.0, -182.0, 22.0), (-139.6, -294.6, 58.0), (497.6, 910.9, 48.0)],
    ),
    (
        "jp_sapporo_odori",
        "jp-sapporo-odori.glb",
        1100.0,
        False,
        18.0,
        -5.0,
        False,
        [(-241.8, 274.1, 46.0), (210.9, 117.4, 24.0), (439.7, -40.8, 28.0)],
    ),
]


def _simplify_water_poly(p, x_min, x_max, y_min, y_max, pad=220.0):
    if len(p) < 3:
        return None
    xs = [pt[0] for pt in p]
    ys = [pt[1] for pt in p]
    if max(xs) < x_min - 40.0 or min(xs) > x_max + 40.0 or max(ys) < y_min - 40.0 or min(ys) > y_max + 40.0:
        return None
    if len(p) <= 140:
        return p
    out = []
    last_kept = None
    in_min_x, in_max_x = x_min - pad, x_max + pad
    in_min_y, in_max_y = y_min - pad, y_max + pad
    stride_far = max(2, len(p) // 90)
    for idx, pt in enumerate(p):
        inside = (in_min_x <= pt[0] <= in_max_x) and (in_min_y <= pt[1] <= in_max_y)
        if inside:
            if last_kept is None or math.hypot(pt[0] - last_kept[0], pt[1] - last_kept[1]) >= 8.5:
                out.append(pt)
                last_kept = pt
        elif idx % stride_far == 0:
            clamped = (max(in_min_x - 100.0, min(in_max_x + 100.0, pt[0])), max(in_min_y - 100.0, min(in_max_y + 100.0, pt[1])))
            if last_kept is None or math.hypot(clamped[0] - last_kept[0], clamped[1] - last_kept[1]) >= 18.0:
                out.append(clamped)
                last_kept = clamped
    return out if len(out) >= 3 else None


def build_japan_perched_water_mesh(
    key, x_min, x_max, y_min, y_max, outer_polys, inner_polys, river_segs, samp_raw_fn, base_elev, mat_sea
):
    """For Osaka perched castle moats & Kyoto sloped Kamogawa, assign local hydraulic water elevation per basin."""
    rw = 193
    xs = np.linspace(x_min, x_max, rw, dtype=np.float32)
    ys = np.linspace(y_min, y_max, rw, dtype=np.float32)
    dx_g = float(xs[1] - xs[0])
    dy_g = float(ys[1] - ys[0])
    gx, gy = np.meshgrid(xs, ys)
    mask_bool = np.zeros((rw, rw), dtype=bool)
    z_grid = np.zeros((rw, rw), dtype=np.float32)
    has_z = np.zeros((rw, rw), dtype=bool)

    for p in outer_polys:
        pxs, pys = [pt[0] for pt in p], [pt[1] for pt in p]
        c0 = max(0, int(math.floor((min(pxs) - x_min) / dx_g)) - 1)
        c1 = min(rw, int(math.ceil((max(pxs) - x_min) / dx_g)) + 2)
        r0 = max(0, int(math.floor((min(pys) - y_min) / dy_g)) - 1)
        r1 = min(rw, int(math.ceil((max(pys) - y_min) / dy_g)) + 2)
        if c1 <= c0 or r1 <= r0:
            continue
        p_in = _pt_in_poly_vec(gx[r0:r1, c0:c1], gy[r0:r1, c0:c1], p)
        if not np.any(p_in):
            continue
        edge_zs = [samp_raw_fn(px, py) - base_elev for px, py in p[:: max(1, len(p) // 16)]]
        if not edge_zs:
            continue
        edge_zs_s = sorted(edge_zs)
        rim_z = edge_zs_s[max(0, int(len(edge_zs_s) * 0.25))]
        poly_z = max(0.0, rim_z - 1.6)
        mask_bool[r0:r1, c0:c1] |= p_in
        z_grid[r0:r1, c0:c1] = np.where(p_in, np.float32(poly_z), z_grid[r0:r1, c0:c1])
        has_z[r0:r1, c0:c1] |= p_in

    for p in inner_polys:
        pxs, pys = [pt[0] for pt in p], [pt[1] for pt in p]
        c0 = max(0, int(math.floor((min(pxs) - x_min) / dx_g)) - 1)
        c1 = min(rw, int(math.ceil((max(pxs) - x_min) / dx_g)) + 2)
        r0 = max(0, int(math.floor((min(pys) - y_min) / dy_g)) - 1)
        r1 = min(rw, int(math.ceil((max(pys) - y_min) / dy_g)) + 2)
        if c1 <= c0 or r1 <= r0:
            continue
        p_in = _pt_in_poly_vec(gx[r0:r1, c0:c1], gy[r0:r1, c0:c1], p)
        mask_bool[r0:r1, c0:c1] &= ~p_in

    for ax, ay, bx, by, hw in river_segs:
        dx, dy = bx - ax, by - ay
        ln2 = dx * dx + dy * dy
        if ln2 > 1e-6:
            t = np.clip(((gx - ax) * dx + (gy - ay) * dy) / ln2, 0.0, 1.0)
            seg_m = ((gx - (ax + t * dx)) ** 2 + (gy - (ay + t * dy)) ** 2) <= hw * hw
            seg_z = max(0.0, 0.5 * (samp_raw_fn(ax, ay) + samp_raw_fn(bx, by)) - base_elev - 1.4)
            z_grid = np.where(seg_m & ~has_z, np.float32(seg_z), z_grid)
            has_z |= seg_m
            mask_bool |= seg_m

    mask = np.where(mask_bool, np.float32(1.0), np.float32(0.0))
    k = np.array([0.20, 0.60, 0.20], dtype=np.float32)
    blurred = mask
    for _ in range(2):
        blurred = np.apply_along_axis(lambda m: np.convolve(np.pad(m, 1, mode="edge"), k, mode="valid"), 0, blurred)
        blurred = np.apply_along_axis(lambda m: np.convolve(np.pad(m, 1, mode="edge"), k, mode="valid"), 1, blurred)
    field = np.where(mask > 0.5, np.maximum(blurred, 0.62), blurred)

    # Smooth water elevation softly across cells while propagating dry edge water heights outward
    filled_z = np.where(has_z, z_grid, np.float32(0.0))
    for _ in range(3):
        nxt_z = filled_z.copy()
        for r in range(1, rw - 1):
            for c in range(1, rw - 1):
                if mask_bool[r, c]:
                    continue
                nb = []
                for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    if has_z[r + dr, c + dc]:
                        nb.append(float(filled_z[r + dr, c + dc]))
                if nb:
                    nxt_z[r, c] = np.float32(sum(nb) / len(nb))
                    has_z[r, c] = True
        filled_z = nxt_z

    T = 0.26
    bm = bmesh.new()
    grid_verts = {}
    edge_verts = {}

    def wz_at(j, i):
        return float(filled_z[j, i])

    def get_gv(j, i):
        v = grid_verts.get((j, i))
        if v is None:
            v = bm.verts.new((float(xs[i]), float(ys[j]), wz_at(j, i)))
            grid_verts[(j, i)] = v
        return v

    def get_ev(pA, pB):
        ek = (pA, pB) if pA < pB else (pB, pA)
        v = edge_verts.get(ek)
        if v is None:
            vA, vB = float(field[pA[0], pA[1]]), float(field[pB[0], pB[1]])
            denom = vB - vA
            t = 0.5 if abs(denom) < 1e-6 else max(0.02, min(0.98, (T - vA) / denom))
            x = float(xs[pA[1]] + (xs[pB[1]] - xs[pA[1]]) * t)
            y = float(ys[pA[0]] + (ys[pB[0]] - ys[pA[0]]) * t)
            z = wz_at(pA[0], pA[1]) * (1.0 - t) + wz_at(pB[0], pB[1]) * t
            v = bm.verts.new((x, y, z))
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

    mesh = bpy.data.meshes.new(key + "_WaterMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(key + "_Water", mesh)
    obj.data.materials.append(mat_sea)
    bpy.context.collection.objects.link(obj)
    return field, filled_z


def build_japan_city(key, glb_name, half_ext, is_coastal, base_elev, water_z, allow_perched_water, clear_zones):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    osm = json.loads((SCRATCH / f"osm_{key}.json").read_text(encoding="utf-8"))
    elev_grid = json.loads((SCRATCH / f"elev_{key}.json").read_text(encoding="utf-8"))

    x_min, x_max = -half_ext, half_ext
    y_min, y_max = -half_ext, half_ext
    lat0, lon0 = elev_grid["lat0"], elev_grid["lon0"]
    cos_lat = math.cos(math.radians(lat0))

    # Clamp DEM spike under Osaka Castle keep roof radar bounce so Uemachi Hommaru plateau stays ~30m ASL
    el_raw = list(elev_grid["elevations"])
    if key == "jp_osaka_castle":
        nx_e, nz_e = elev_grid["nx"], elev_grid["nz"]
        for j in range(nz_e):
            yy = elev_grid["y_max"] - (elev_grid["y_max"] - elev_grid["y_min"]) * (j / (nz_e - 1))
            for i in range(nx_e):
                xx = elev_grid["x_min"] + (elev_grid["x_max"] - elev_grid["x_min"]) * (i / (nx_e - 1))
                if math.hypot(xx, yy) < 120.0 and el_raw[j * nx_e + i] > 32.0:
                    el_raw[j * nx_e + i] = 30.0

    def latlon_to_xy(lat, lon):
        return (lon - lon0) * 111320.0 * cos_lat, (lat - lat0) * 111320.0

    def sample_raw_elev(x, y):
        nx, nz = elev_grid["nx"], elev_grid["nz"]
        xmin, xmax = elev_grid["x_min"], elev_grid["x_max"]
        ymin, ymax = elev_grid["y_min"], elev_grid["y_max"]
        u = max(0.0, min(1.0, (x - xmin) / (xmax - xmin))) * (nx - 1)
        v = max(0.0, min(1.0, (ymax - y) / (ymax - ymin))) * (nz - 1)
        i0, j0 = min(nx - 2, int(u)), min(nz - 2, int(v))
        fx, fz = u - i0, v - j0
        return (el_raw[j0 * nx + i0] * (1 - fx) + el_raw[j0 * nx + i0 + 1] * fx) * (1 - fz) + (
            el_raw[(j0 + 1) * nx + i0] * (1 - fx) + el_raw[(j0 + 1) * nx + i0 + 1] * fx
        ) * fz

    def sample_elev(x, y):
        val = sample_raw_elev(x, y) - base_elev
        return max(0.0, val) if is_coastal else val

    coast_lines, outer_polys, inner_polys, river_segs, park_polys = [], [], [], [], []
    reclaimed_polys, land_pts = [], []
    seen_land_cells = set()
    for el in osm.get("elements", []):
        t = el.get("tags", {}) or {}
        if t.get("natural") == "coastline" and len(el.get("geometry", [])) >= 2:
            coast_lines.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])
        is_recl = (
            t.get("man_made") in ("pier", "quay", "breakwater")
            or t.get("landuse") in ("port",)
            or t.get("leisure") in ("park", "garden", "pitch")
        )
        if is_coastal and is_recl and len(el.get("geometry", [])) >= 4:
            rpts_p = _simplify_water_poly([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]], x_min, x_max, y_min, y_max)
            if rpts_p and t.get("leisure") != "marina":
                reclaimed_polys.append(rpts_p)
        if is_coastal and (("building" in t) or ("highway" in t and t.get("bridge") not in ("yes", "movable", "viaduct") and t.get("tunnel") != "yes")) and el.get("geometry"):
            hpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            step_s = max(1, len(hpts) // 4)
            for idx_p in range(0, len(hpts), step_s):
                px, py = hpts[idx_p]
                if x_min <= px <= x_max and y_min <= py <= y_max:
                    ck = (int(px // 18), int(py // 18))
                    if ck not in seen_land_cells:
                        seen_land_cells.add(ck)
                        land_pts.append((px, py))

        is_w = (t.get("natural") == "water" or t.get("waterway") == "riverbank" or t.get("water") == "moat")
        if is_w:
            if el.get("geometry"):
                pts = _simplify_water_poly([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]], x_min, x_max, y_min, y_max)
                if pts and len(pts) >= 4:
                    outer_polys.append(pts)
            elif el.get("members"):
                o_segs = [[latlon_to_xy(g["lat"], g["lon"]) for g in m["geometry"]] for m in el["members"] if m.get("geometry") and m.get("role", "outer") in ("outer", "")]
                i_segs = [[latlon_to_xy(g["lat"], g["lon"]) for g in m["geometry"]] for m in el["members"] if m.get("geometry") and m.get("role") == "inner"]
                for ring in stitch_rings(o_segs):
                    sp = _simplify_water_poly(ring, x_min, x_max, y_min, y_max)
                    if sp:
                        outer_polys.append(sp)
                for ring in stitch_rings(i_segs):
                    sp = _simplify_water_poly(ring, x_min, x_max, y_min, y_max)
                    if sp:
                        inner_polys.append(sp)
        if t.get("waterway") in ("river", "canal") and len(el.get("geometry", [])) >= 2:
            rpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            hw = 28.0 if t.get("waterway") == "river" else 10.0
            for idx in range(len(rpts) - 1):
                mx, my = 0.5 * (rpts[idx][0] + rpts[idx + 1][0]), 0.5 * (rpts[idx][1] + rpts[idx + 1][1])
                if (not allow_perched_water) and (not is_coastal) and sample_raw_elev(mx, my) > base_elev + 12.0:
                    continue
                river_segs.append((rpts[idx][0], rpts[idx][1], rpts[idx + 1][0], rpts[idx + 1][1], hw))
        if (t.get("leisure") in ("park", "garden") or t.get("natural") in ("wood", "grassland", "scrub") or t.get("landuse") in ("forest", "grass", "recreation_ground")) and el.get("geometry") and len(el.get("geometry", [])) >= 4:
            park_polys.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])

    mat_terrain = bpy.data.materials.new(name="JapanTerrainMat")
    mat_terrain.use_nodes = True
    _t_nt = mat_terrain.node_tree
    _t_bsdf = _t_nt.nodes.get("Principled BSDF")
    _t_bsdf.inputs["Roughness"].default_value = 0.94
    _t_attr = _t_nt.nodes.new("ShaderNodeVertexColor")
    _t_attr.layer_name = "Col"
    _t_nt.links.new(_t_attr.outputs["Color"], _t_bsdf.inputs["Base Color"])

    mat_asphalt = make_mat("RoadAsphalt", (0.14, 0.15, 0.18), 0.02, 0.84)
    mat_road_mark = make_mat("RoadMarking", (0.86, 0.86, 0.82), 0.0, 0.70)
    mat_trail = make_mat("TrailPath", (0.48, 0.42, 0.36), 0.0, 0.88)
    mat_bridge = make_mat("BridgeDeck", (0.30, 0.33, 0.38), 0.15, 0.65)
    mat_parking = make_mat("ParkingAsphalt", (0.20, 0.22, 0.26), 0.02, 0.84)
    mat_dark_steel = make_mat("DarkSteel", (0.09, 0.11, 0.15), 0.78, 0.30)
    mat_sea = make_mat("JapanWater", (0.04, 0.27, 0.46), 0.38, 0.11, (0.02, 0.15, 0.29), 0.28)
    mat_trunk = make_mat("TreeTrunk", (0.34, 0.24, 0.16), 0.0, 0.90)
    mat_leaf = make_mat("TreeCanopy1", (0.15, 0.43, 0.18), 0.0, 0.84)

    bldg_mats = create_building_palette()
    veh_mats = create_vehicle_palette()
    rail_mats = create_rail_palette()
    jp_hero_mats = create_japan_arch_materials()

    water_z_grid = None
    if allow_perched_water:
        water_field, water_z_grid = build_japan_perched_water_mesh(
            key, x_min, x_max, y_min, y_max, outer_polys, inner_polys, river_segs, sample_raw_elev, base_elev, mat_sea
        )
    else:
        water_field = build_stage2_water_mesh(
            key, x_min, x_max, y_min, y_max, water_z, is_coastal,
            coast_lines, outer_polys, inner_polys, river_segs, sample_raw_elev, base_elev, mat_sea,
            reclaimed_polys=reclaimed_polys, land_pts=land_pts,
        )

    def _samp_grid(grid_arr, x, y):
        nu, nv = grid_arr.shape[1], grid_arr.shape[0]
        u = max(0.0, min(1.0, (x - x_min) / (x_max - x_min))) * (nu - 1)
        v = max(0.0, min(1.0, (y - y_min) / (y_max - y_min))) * (nv - 1)
        i0, j0 = min(nu - 2, int(u)), min(nv - 2, int(v))
        fx, fy = u - i0, v - j0
        return float(
            (grid_arr[j0, i0] * (1 - fx) + grid_arr[j0, i0 + 1] * fx) * (1 - fy)
            + (grid_arr[j0 + 1, i0] * (1 - fx) + grid_arr[j0 + 1, i0 + 1] * fx) * fy
        )

    def sample_wf(x, y):
        return _samp_grid(water_field, x, y)

    def local_water_z(x, y):
        return _samp_grid(water_z_grid, x, y) if water_z_grid is not None else water_z

    def in_water(x, y):
        return sample_wf(x, y) >= 0.42

    # 160x160 Smooth Carved Terrain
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
            wz_l = local_water_z(x, y)
            s = max(0.0, min(1.0, (w - 0.30) / 0.38))
            carve = s * s * (3.0 - 2.0 * s)
            base_land = max(wz_l + 0.50, land_z)
            z = base_land * (1.0 - carve) + (wz_l - 2.5) * carve
            row.append(bm_ter.verts.new((x, y, z)))
        vgrid.append(row)
    bm_ter.verts.ensure_lookup_table()
    park_bboxes = [
        (min(p[0] for p in poly), max(p[0] for p in poly), min(p[1] for p in poly), max(p[1] for p in poly), poly)
        for poly in park_polys
    ]

    def _is_park_fast(px, py, _pz):
        for xmin_p, xmax_p, ymin_p, ymax_p, poly in park_bboxes:
            if xmin_p <= px <= xmax_p and ymin_p <= py <= ymax_p and _pt_in_poly(px, py, poly):
                return True
        return False

    paint_smooth_terrain_bmesh(
        bm_ter, col_layer, vgrid, sample_wf,
        _is_park_fast,
        water_z, is_coastal, blur_passes=2,
    )
    ter_mesh = bpy.data.meshes.new(key + "_TerrainMesh")
    bm_ter.to_mesh(ter_mesh)
    bm_ter.free()
    ter_obj = bpy.data.objects.new(f"{key}_Terrain", ter_mesh)
    ter_obj.data.materials.append(mat_terrain)
    bpy.context.collection.objects.link(ter_obj)

    bm_ter_bvh = bmesh.new()
    bm_ter_bvh.from_mesh(ter_mesh)
    ter_bvh = BVHTree.FromBMesh(bm_ter_bvh)
    bm_ter_bvh.free()

    def ter_z_max(x, y):
        zs = []
        for dx, dy in ((0.0, 0.0), (1.8, 0.0), (-1.8, 0.0), (0.0, 1.8), (0.0, -1.8)):
            loc, _, _, _ = ter_bvh.ray_cast(Vector((x + dx, y + dy, 2500.0)), Vector((0.0, 0.0, -1.0)), 5000.0)
            if loc is not None:
                zs.append(loc.z)
        return max(zs) if zs else None

    def safe_z(x, y):
        wz_l = local_water_z(x, y)
        if in_water(x, y):
            return wz_l + 0.4
        return max(wz_l + 0.55, sample_elev(x, y))

    # Bridges & highways draped smoothly above slopes & rivers
    bridge_abut_map = {}
    approach_pts = []

    def _compute_abut_z(ax, ay):
        tz = ter_z_max(ax, ay)
        tz_base = tz if tz is not None else safe_z(ax, ay)
        raw_base = max(local_water_z(ax, ay) + 0.65, sample_elev(ax, ay))
        return max(tz_base + 0.58, raw_base + 0.80), max(tz_base + 0.48, raw_base + 0.70)

    for el in osm.get("elements", []):
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        t = el.get("tags", {}) or {}
        if "highway" not in t or t.get("tunnel") == "yes":
            continue
        if t.get("bridge") not in ("yes", "movable", "viaduct"):
            continue
        pts2d = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        for seg in clip_polyline_to_rect(pts2d, x_min, x_max, y_min, y_max):
            if len(seg) < 2:
                continue
            for ax, ay in (seg[0], seg[-1]):
                z_r, z_t = _compute_abut_z(ax, ay)
                bridge_abut_map[(round(ax, 2), round(ay, 2))] = (z_r, z_t)
                approach_pts.append((ax, ay, z_r, z_t))

    def abutment_z_fn(x, y, is_road_type):
        kpt = (round(x, 2), round(y, 2))
        if kpt in bridge_abut_map:
            return bridge_abut_map[kpt][0 if is_road_type else 1]
        for ax, ay, zr, zt in approach_pts:
            if math.hypot(x - ax, y - ay) <= 2.2:
                return zr if is_road_type else zt
        return None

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
    bm_hero, bm_wheel = bmesh.new(), bmesh.new()
    uv_bldg = bm_bldg.loops.layers.uv.new("UVMap")
    uv_hero = bm_hero.loops.layers.uv.new("UVMap")
    uv_wheel = bm_wheel.loops.layers.uv.new("UVMap")
    rng_seed = abs(hash(key)) % 10000
    park_count = 0

    def in_chunk(x, y):
        return x_min <= x <= x_max and y_min <= y <= y_max

    def add_tree(x, y, sc=1.0):
        nonlocal rng_seed
        rng_seed += 1
        add_natural_city_tree(bm_trunks, bm_leaves, bm_add_cyl, bm_add_sphere, x, y, safe_z(x, y), sc=sc, seed=rng_seed)

    # Roads, Railways, Parking
    for el in osm.get("elements", []):
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        t = el.get("tags", {}) or {}
        pts2d = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]

        if "highway" in t:
            drape_osm_highways(
                t, pts2d, x_min, x_max, y_min, y_max,
                safe_z, sample_elev, water_z, add_ribbon,
                bm_roads, bm_trails, bm_bridges, bridge_min_clearance=7.5,
                abutment_z_fn=abutment_z_fn, approach_pts=approach_pts,
            )

        if t.get("railway") in ("rail", "light_rail", "monorail", "tram"):
            if t.get("tunnel") == "yes":
                continue
            for seg in clip_polyline_to_rect(pts2d, x_min, x_max, y_min, y_max):
                if len(seg) >= 2:
                    is_rbr = t.get("bridge") == "yes"
                    r_pts = [(x, y, (max(local_water_z(x, y) + 7.5, sample_elev(x, y)) if is_rbr else safe_z(x, y)) + 0.22) for x, y in resample_polyline_2d(seg, 14.0)]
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

    # Buildings (filter hero exclusion circles + cap vertex density cleanly)
    b_count = 0
    bldg_centroids = {}
    for el in osm.get("elements", []):
        tags = el.get("tags", {}) or {}
        if ("building" not in tags and "building:part" not in tags) or not el.get("geometry"):
            continue
        pts2d = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        if len(pts2d) < 3:
            continue
        pts_base = pts2d[:-1] if pts2d[0] == pts2d[-1] else pts2d
        if len(pts_base) < 3:
            continue
        cx = sum(p[0] for p in pts_base) / len(pts_base)
        cy = sum(p[1] for p in pts_base) / len(pts_base)
        if not (x_min <= cx < x_max and y_min <= cy < y_max):
            continue
        if in_water(cx, cy):
            continue
        if any(math.hypot(cx - kx, cy - ky) < kr for kx, ky, kr in clear_zones):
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
        h = max(4.2, min(310.0, raw_h if raw_h > 3.5 else (levels * 3.5 if levels > 0 else 12.5)))
        mat_i = pick_jp_building_mat_index(tags, levels, h, b_count, nm, key)
        try:
            add_extruded_building(bm_bldg, uv_bldg, bm_rooftop, pts_base, cx, cy, cz, h, mat_i, roof_mat_i=6)
            b_count += 1
        except ValueError:
            pass

    # Urban Park / Temple Grove Trees
    tree_n = 0
    for pp in park_polys:
        pxs, pys = [p[0] for p in pp], [p[1] for p in pp]
        if not pxs:
            continue
        step = 34.0 if key != "jp_kyoto_kiyomizu" else 28.0
        tx = max(x_min + 20, min(pxs))
        while tx <= min(x_max - 20, max(pxs)) and tree_n < 480:
            ty = max(y_min + 20, min(pys))
            while ty <= min(y_max - 20, max(pys)) and tree_n < 480:
                if _pt_in_poly(tx, ty, pp) and not in_water(tx, ty):
                    if not any(math.hypot(tx - kx, ty - ky) < 16.0 for kx, ky, _ in clear_zones):
                        add_tree(tx + ((tree_n * 7) % 11) - 5.0, ty + ((tree_n * 13) % 11) - 5.0, sc=1.05)
                        tree_n += 1
                ty += step
            tx += step

    # -----------------------------------------------------------------------
    # Build Historically Verified Hero Monuments per Japanese Major City!
    # -----------------------------------------------------------------------
    if key == "jp_tokyo_asakusa":
        # 1. Senso-ji Kaminarimon (11.4m x 6.1m x 11.7m, giant red chochin lantern) -> Hozomon -> Hondo -> Gojunoto
        kz = safe_z(-643.3, -97.5)
        add_japanese_gate(bm_hero, uv_hero, -643.3, -97.5, kz, yaw=0.04, w=11.4, d=6.8, total_h=11.7, mat_chochin=15, chochin_r=1.65, tiers=1)
        # Nakamise-dori Edo shopping colonnade (250m ceremonial avenue connecting Kaminarimon -> Hozomon)
        for st_y in range(-68, 185, 16):
            ny = float(st_y)
            nx = -640.0 + (ny + 97.0) * 0.068
            nz = safe_z(nx, ny)
            for side in (-1.0, 1.0):
                add_japanese_temple_hall(bm_hero, uv_hero, nx + side * 8.5, ny, nz, yaw=math.pi * 0.5, w=12.0, d=5.0, wall_h=3.6, roof_h=2.8, podium_h=0.4, mat_col=3, chidori_gable=False)
        hz = safe_z(-620.0, 215.3)
        add_japanese_gate(bm_hero, uv_hero, -620.0, 215.3, hz, yaw=0.04, w=21.0, d=8.2, total_h=22.7, mat_chochin=15, chochin_r=1.25, tiers=2)
        hdz = safe_z(-620.0, 274.0)
        add_japanese_temple_hall(bm_hero, uv_hero, -620.0, 274.0, hdz, yaw=0.04, w=34.5, d=32.7, wall_h=11.5, roof_h=13.5, mat_roof=5, podium_h=2.2)
        gz_p = safe_z(-676.4, 236.0)
        add_japanese_pagoda(bm_hero, uv_hero, -676.4, 236.0, gz_p, yaw=0.04, floors=5, base_w=10.5, total_h=53.32)

    # Asahi Beer Tower (amber mug + foam crown) & Super Dry Hall Flamm d'Or (-287.2, -236.9)
        az_b = safe_z(-287.2, -236.9)
        bm_x, bm_y = -252.0, -255.0
        _bm_base = safe_z(bm_x, bm_y)
        _add_local_box(bm_hero, uv_hero, bm_x, bm_y, _bm_base - 1.5, 0.25, 0.0, 0.0, 0.0, 26.0, 26.0, 74.0, 14)
        _add_local_box(bm_hero, uv_hero, bm_x, bm_y, _bm_base, 0.25, 0.0, 0.0, 72.5, 27.5, 27.5, 19.0, 2)
        _add_local_frustum(bm_hero, uv_hero, -287.2, -236.9, az_b - 1.0, 0.25, 0.0, 0.0, 0.0, 42.0, 28.0, 34.0, 22.0, 22.0, 16)
        _add_local_frustum(bm_hero, uv_hero, -287.2, -236.9, az_b, 0.25, -4.0, 0.0, 21.0, 9.0, 7.0, 26.0, 8.0, 12.0, 8)
        _add_local_frustum(bm_hero, uv_hero, -287.2, -236.9, az_b, 0.25, 18.0, 0.0, 24.0, 14.0, 5.5, 3.0, 2.0, 15.0, 8)

        # 3. Tokyo Skytree (634.0m!) at (+650.8, -216.0)
        sz_t = safe_z(650.8, -216.0)
        add_tokyo_skytree_tower(bm_hero, uv_hero, 650.8, -216.0, sz_t, total_h=634.0)

    elif key == "jp_tokyo_shibuya":
        add_shibuya_landmarks(bm_hero, uv_hero, safe_z)

    elif key == "jp_yokohama_minato":
        add_yokohama_landmarks(bm_hero, bm_wheel, uv_hero, uv_wheel, safe_z, water_z, shared_mats=jp_hero_mats)

    elif key == "jp_kyoto_kiyomizu":
        # 1. Kiyomizu-dera Hondo (1633) suspended via Kakezukuri scaffolding over Mt. Otowa drop
        kz_top = safe_z(587.6, -224.6)
        kz_bot = safe_z(587.6, -258.0)
        add_kiyomizu_kakezukuri(bm_hero, uv_hero, 587.6, -224.6, kz_top, kz_bot, yaw=math.radians(8.0))
        # Sanjunoto 3-story pagoda (31m, 1632) & Niomon entrance gate descending west path
        add_japanese_pagoda(bm_hero, uv_hero, 485.1, -191.4, safe_z(485.1, -191.4), yaw=0.1, floors=3, base_w=7.2, total_h=31.0)
        add_japanese_gate(bm_hero, uv_hero, 440.9, -151.3, safe_z(440.9, -151.3), yaw=0.35, w=15.0, d=7.0, total_h=14.0, tiers=2)
        # 2. Yasaka Pagoda / Hokan-ji Gojunoto (1440 Muromachi, 46m) rising cleanly above Higashiyama machiya!
        add_japanese_pagoda(bm_hero, uv_hero, 66.9, 196.8, safe_z(66.9, 196.8), yaw=0.05, floors=5, base_w=8.6, total_h=46.0)

    elif key == "jp_osaka_castle":
        # Osaka Castle Tenshukaku (54.8m over dual Ishigaki ramparts & Hommaru moat)
        moat_in = local_water_z(-31.6, 39.5)
        keep_top_ishi = max(safe_z(-6.9, 1.4), moat_in + 12.5)
        add_japanese_castle_keep(bm_hero, uv_hero, -6.9, 1.4, moat_in, keep_top_ishi, total_above_ishi=40.3, footprint=28.0, style="osaka")
        # Historic Otemon Gate (1628) southwest approach (-260.3, -247.8)
        add_japanese_gate(bm_hero, uv_hero, -260.3, -247.8, safe_z(-260.3, -247.8), yaw=0.15, w=22.0, d=9.0, total_h=15.0, mat_wall=2, mat_col=2, tiers=2)
        # OBP Twin 21 Diagonal Towers (157m twin stepped chamfered skyscrapers)
        for tx_o, ty_o in ((513.1, 599.9), (444.1, 668.6)):
            tz_o = safe_z(tx_o, ty_o)
            _add_local_box(bm_hero, uv_hero, tx_o, ty_o, tz_o - 2.0, math.radians(45.0), 0.0, 0.0, 0.0, 42.0, 42.0, 157.0, 10, tile_m=14.0)
            _add_local_box(bm_hero, uv_hero, tx_o, ty_o, tz_o, math.radians(45.0), 0.0, 0.0, 155.0, 38.0, 38.0, 4.0, 12)

    elif key == "jp_hiroshima_peace":
        add_hiroshima_memorial_complex(bm_hero, uv_hero, safe_z, water_z)

    elif key == "jp_sapporo_odori":
        add_sapporo_monuments(bm_hero, uv_hero, safe_z)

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
    finish(bm_hero, f"{key}_Landmarks", jp_hero_mats)
    finish(bm_trunks, f"{key}_TreeTrunks", [mat_trunk])
    finish(bm_leaves, f"{key}_TreeCanopies", [mat_leaf])

    w_obj = bpy.data.objects.get("CosmoClockWheel")
    if w_obj is not None and len(bm_wheel.verts) > 0:
        bm_wheel.to_mesh(w_obj.data)
    elif w_obj is not None:
        bpy.data.objects.remove(w_obj, do_unlink=True)
    bm_wheel.free()

    out_path = str(OUT_DIR / glb_name)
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
    print(f"EXPORTED {key} -> bldgs:{b_count} trees:{tree_n} file:{glb_name} size:{os.path.getsize(out_path)/1048576:.2f} MB", flush=True)


def upgrade_tokyo_tower_zojoji():
    """Patch existing tokyo-tower.glb with historically authentic 1622 Zojo-ji Sangedatsumon Gate & Daiden Hall."""
    gpath = str(OUT_DIR / "tokyo-tower.glb")
    if not os.path.exists(gpath):
        print("tokyo-tower.glb missing, skip Zojoji upgrade")
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=gpath)

    # Check Zojo-ji coordinates in existing tokyo-tower.glb local Y-up->Blender XY coords
    # Zojo-ji Daiden: (35.6574, 139.7482) relative to (35.6586, 139.7454) -> x=+253m, y=-133m
    # Sangedatsumon (1622): (35.6571, 139.7498) -> x=+398m, y=-166m
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    def ground_z(gx, gy):
        best = 3.0
        for m_obj in meshes:
            nm = (m_obj.name or "").lower()
            if "terrain" not in nm and "road" not in nm and "bldg" not in nm:
                continue
            mw = m_obj.matrix_world
            inv = mw.inverted()
            hit, loc, _n, _f = m_obj.ray_cast(inv @ Vector((gx, gy, 400.0)), (inv.to_3x3() @ Vector((0, 0, -1))).normalized())
            if hit:
                wz = (mw @ loc).z
                if -20.0 < wz < 80.0 and ("terrain" in nm or wz < best + 5.0):
                    best = wz if "terrain" in nm else best
        return best

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    mats = create_japan_arch_materials()

    # Clear generic OSM meshes near Sangedatsumon (+398, -166) or replace Zojoji Daiden (+253, -133) subtly elevated cleanly
    zd_z = ground_z(253.0, -133.0)
    sg_z = ground_z(398.0, -166.0)
    add_japanese_temple_hall(bm, uv, 253.0, -133.0, zd_z, yaw=math.radians(-78.0), w=42.0, d=30.0, wall_h=12.0, roof_h=12.0, podium_h=2.4)
    add_japanese_gate(bm, uv, 398.0, -166.0, sg_z, yaw=math.radians(-78.0), w=28.7, d=17.6, total_h=21.0, mat_wall=3, mat_col=3, tiers=2)

    mesh = bpy.data.meshes.new("ZojojiHistorical_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("tokyo_tower_Zojoji", mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)

    tmp_path = gpath + ".tmp.glb"
    bpy.ops.export_scene.gltf(
        filepath=tmp_path,
        export_format="GLB",
        export_apply=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_draco_color_quantization=10,
    )
    os.replace(tmp_path, gpath)
    print(f"UPGRADED tokyo-tower.glb with 1622 Zojoji Sangedatsumon ({os.path.getsize(gpath)/1048576:.2f} MB)", flush=True)


def main():
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    do_tokyo = ("--upgrade-tokyo-tower" in sys.argv) or (only is None)
    for args in JAPAN_SPECS:
        if only is None or args[0] in only:
            build_japan_city(*args)
    if do_tokyo:
        upgrade_tokyo_tower_zojoji()


if __name__ == "__main__":
    main()
