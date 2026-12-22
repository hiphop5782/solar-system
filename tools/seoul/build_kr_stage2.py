import json
import math
import os
import sys
from collections import deque
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
for p in (SCRATCH, TOOLS_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)
if TOOLS_DIR in sys.path:
    sys.path.remove(TOOLS_DIR)
sys.path.insert(0, TOOLS_DIR)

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
    drape_osm_highways,
    compute_shoreline_terrain_color,
    add_natural_city_tree,
    _bm_box,
    _pt_in_poly,
)
from joseon_gates import make_gate_materials, add_ornate_joseon_gate
from build_kr_expansion import (
    make_mat,
    bm_add_cyl,
    bm_add_sphere,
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
    for seq in (vt, list(reversed(vb))):
        try:
            f = bm.faces.new(seq)
            f.material_index = mat_idx
        except ValueError:
            pass


def bm_add_oriented_box(bm, cx, cy, z0, z1, ang, hl, hw, mat_idx=0):
    c, s = math.cos(ang), math.sin(ang)
    def xf(lx, ly, lz):
        return (cx + lx * c - ly * s, cy + lx * s + ly * c, lz)
    vb = [bm.verts.new(xf(px, py, z0)) for px, py in ((-hl, -hw), (hl, -hw), (hl, hw), (-hl, hw))]
    vt = [bm.verts.new(xf(px, py, z1)) for px, py in ((-hl, -hw), (hl, -hw), (hl, hw), (-hl, hw))]
    for i in range(4):
        j = (i + 1) % 4
        try:
            f = bm.faces.new((vb[i], vb[j], vt[j], vt[i]))
            f.material_index = mat_idx
        except ValueError:
            pass
    for seq in (vt, list(reversed(vb))):
        try:
            f = bm.faces.new(seq)
            f.material_index = mat_idx
        except ValueError:
            pass


def stitch_rings(segments, tol=2.0):
    pool = [list(s) for s in segments if len(s) >= 2]
    rings = []
    while pool:
        cur = pool.pop(0)
        changed = True
        while changed and pool:
            changed = False
            for i, s in enumerate(pool):
                if math.hypot(cur[-1][0] - s[0][0], cur[-1][1] - s[0][1]) <= tol:
                    cur.extend(s[1:]); pool.pop(i); changed = True; break
                if math.hypot(cur[-1][0] - s[-1][0], cur[-1][1] - s[-1][1]) <= tol:
                    cur.extend(list(reversed(s[:-1]))); pool.pop(i); changed = True; break
                if math.hypot(s[-1][0] - cur[0][0], s[-1][1] - cur[0][1]) <= tol:
                    cur = s[:-1] + cur; pool.pop(i); changed = True; break
                if math.hypot(s[0][0] - cur[0][0], s[0][1] - cur[0][1]) <= tol:
                    cur = list(reversed(s[1:])) + cur; pool.pop(i); changed = True; break
        if len(cur) >= 3:
            rings.append(cur)
    return rings


def _pt_in_poly_vec(gx, gy, poly):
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


def build_stage2_water_mesh(key, x_min, x_max, y_min, y_max, water_z, is_coastal, coast_lines, outer_polys, inner_polys, river_segs, samp_raw_fn, base_elev, mat_sea, reclaimed_polys=None, land_pts=None):
    """Build silky 193x193 Marching Squares water mesh supporting multi-island coastal harbors & multipolygon rivers."""
    rw = 193
    xs = np.linspace(x_min, x_max, rw, dtype=np.float32)
    ys = np.linspace(y_min, y_max, rw, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)
    dx_g = float(xs[1] - xs[0])
    dy_g = float(ys[1] - ys[0])

    mask_bool = np.zeros((rw, rw), dtype=bool)
    if is_coastal and coast_lines:
        wall = np.zeros((rw, rw), dtype=bool)
        highland = np.zeros((rw, rw), dtype=bool)
        for r in range(rw):
            for c in range(rw):
                if samp_raw_fn(float(xs[c]), float(ys[r])) - base_elev > 8.5:
                    highland[r, c] = True
        sea_seed = np.zeros((rw, rw), dtype=bool)
        land_seed = np.zeros((rw, rw), dtype=bool)

        def to_rc(x, y):
            return int(round((y - y_min) / dy_g)), int(round((x - x_min) / dx_g))

        for poly in coast_lines:
            for i in range(len(poly) - 1):
                x0, y0 = poly[i]
                x1, y1 = poly[i + 1]
                if max(x0, x1) < x_min - 250 or min(x0, x1) > x_max + 250 or max(y0, y1) < y_min - 250 or min(y0, y1) > y_max + 250:
                    continue
                seg_len = math.hypot(x1 - x0, y1 - y0)
                if seg_len < 1e-3:
                    continue
                lx, ly = -(y1 - y0) / seg_len, (x1 - x0) / seg_len
                steps = max(2, int(math.ceil(seg_len / (min(dx_g, dy_g) * 0.45))))
                for s in range(steps + 1):
                    u = s / steps
                    px, py = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
                    r, c = to_rc(px, py)
                    if 0 <= r < rw and 0 <= c < rw:
                        wall[r, c] = True
                    sr, sc = to_rc(px - lx * dx_g * 0.85, py - ly * dy_g * 0.85)
                    if 0 <= sr < rw and 0 <= sc < rw and (samp_raw_fn(float(xs[sc]), float(ys[sr])) - base_elev) <= 4.5:
                        sea_seed[sr, sc] = True
                    lr, lc = to_rc(px + lx * dx_g * 0.85, py + ly * dy_g * 0.85)
                    if 0 <= lr < rw and 0 <= lc < rw:
                        land_seed[lr, lc] = True

        sea_seed &= ~(wall | land_seed | highland)
        q = deque()
        for r, c in zip(*np.where(sea_seed)):
            mask_bool[r, c] = True
            q.append((int(r), int(c)))
        while q:
            r, c = q.popleft()
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nr, nc = r + dr, c + dc
                if 0 <= nr < rw and 0 <= nc < rw and not mask_bool[nr, nc] and not wall[nr, nc] and not land_seed[nr, nc] and not highland[nr, nc]:
                    mask_bool[nr, nc] = True
                    q.append((nr, nc))

        # Reclaimed waterfront piers, quays, port parks, and onshore streets sit on solid harbor fill
        if reclaimed_polys:
            for rp in reclaimed_polys:
                mask_bool &= ~_pt_in_poly_vec(gx, gy, rp)
        if land_pts:
            r2_land = 13.5 * 13.5
            for lx, ly in land_pts:
                if abs(lx - x_min) < 4000.0:
                    mask_bool &= (((gx - lx) ** 2 + (gy - ly) ** 2) > r2_land)

    for p in outer_polys:
        p_in = _pt_in_poly_vec(gx, gy, p)
        if not is_coastal:
            elev_sample = [samp_raw_fn(float(gx[r, c]), float(gy[r, c])) for r, c in list(zip(*np.where(p_in)))[::12]]
            if elev_sample and min(elev_sample) > base_elev + 10.0:
                continue
        mask_bool |= p_in
    for p in inner_polys:
        mask_bool &= ~_pt_in_poly_vec(gx, gy, p)
    for ax, ay, bx, by, hw in river_segs:
        dx, dy = bx - ax, by - ay
        ln2 = dx * dx + dy * dy
        if ln2 > 1e-6:
            t = np.clip(((gx - ax) * dx + (gy - ay) * dy) / ln2, 0.0, 1.0)
            mask_bool |= ((gx - (ax + t * dx)) ** 2 + (gy - (ay + t * dy)) ** 2 <= hw * hw)

    if not is_coastal:
        elev_grid = np.array([[samp_raw_fn(float(xs[c]), float(ys[r])) for c in range(rw)] for r in range(rw)])
        mask_bool &= (elev_grid <= base_elev + 16.0)

    mask = np.where(mask_bool, np.float32(1.0), np.float32(0.0))
    k = np.array([0.20, 0.60, 0.20], dtype=np.float32)
    blurred = mask
    for _ in range(2):
        blurred = np.apply_along_axis(lambda m: np.convolve(np.pad(m, 1, mode="edge"), k, mode="valid"), 0, blurred)
        blurred = np.apply_along_axis(lambda m: np.convolve(np.pad(m, 1, mode="edge"), k, mode="valid"), 1, blurred)
    field = np.where(mask > 0.5, np.maximum(blurred, 0.62), blurred)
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
            vA, vB = float(field[pA[0], pA[1]]), float(field[pB[0], pB[1]])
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

    mesh = bpy.data.meshes.new(key + "_WaterMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(key + "_Water", mesh)
    obj.data.materials.append(mat_sea)
    bpy.context.collection.objects.link(obj)
    return field


def build_stage2_city(key, glb_name, x_min, x_max, y_min, y_max, is_coastal, base_elev, water_z):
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

    def sample_elev(x, y):
        val = sample_raw_elev(x, y) - base_elev
        if key == "kr_andong_wolyeong":
            # Smooth out 30m SRTM bluff bleed at Wolyeonggyo east lakeside trail so promenade meets bridge evenly
            d2 = (x - 160.0) ** 2 + (y + 170.0) ** 2
            if d2 < 90.0 * 90.0:
                w_b = math.exp(-d2 / (2.0 * 28.0 * 28.0))
                val = val * (1.0 - 0.85 * w_b) + 10.8 * (0.85 * w_b)
        return max(0.0, val) if is_coastal else val

    coast_lines, outer_polys, inner_polys, river_segs, park_polys = [], [], [], [], []
    reclaimed_polys, land_pts = [], []
    for el in osm.get("elements", []):
        t = el.get("tags", {})
        if t.get("natural") == "coastline" and len(el.get("geometry", [])) >= 2:
            coast_lines.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])
        is_recl = (
            t.get("man_made") in ("pier", "quay", "breakwater")
            or t.get("landuse") in ("port", "industrial", "commercial", "residential", "construction", "grass", "flowerbed", "recreation_ground")
            or t.get("leisure") in ("park", "garden", "pitch")
        )
        if is_coastal and is_recl and len(el.get("geometry", [])) >= 4:
            rpts_p = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            if not t.get("leisure") == "marina":
                reclaimed_polys.append(rpts_p)
        if is_coastal and (("building" in t) or ("highway" in t and t.get("bridge") not in ("yes", "movable", "viaduct") and t.get("tunnel") != "yes")) and el.get("geometry"):
            hpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            step_s = max(1, len(hpts) // 8)
            for idx_p in range(0, len(hpts), step_s):
                px, py = hpts[idx_p]
                if x_min <= px <= x_max and y_min <= py <= y_max:
                    land_pts.append((px, py))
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
            hw = 28.0 if t.get("waterway") == "river" else 7.0
            for idx in range(len(rpts) - 1):
                mx, my = 0.5 * (rpts[idx][0] + rpts[idx + 1][0]), 0.5 * (rpts[idx][1] + rpts[idx + 1][1])
                if not is_coastal and sample_raw_elev(mx, my) > base_elev + 12.0:
                    continue
                if is_coastal and t.get("waterway") == "stream":
                    continue
                river_segs.append((rpts[idx][0], rpts[idx][1], rpts[idx + 1][0], rpts[idx + 1][1], hw))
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
    mat_lawn = make_mat("PlazaLawn", (0.16, 0.46, 0.19), 0.0, 0.88)
    mat_red = make_mat("BridgeRedArch", (0.82, 0.16, 0.14), 0.45, 0.30, (0.85, 0.15, 0.12), 0.35)
    mat_wood = make_mat("BridgeCedarWood", (0.58, 0.38, 0.22), 0.02, 0.78)
    mat_trunk = make_mat("TreeTrunk", (0.34, 0.24, 0.16), 0.0, 0.90)
    mat_leaf = make_mat("TreeCanopy1", (0.15, 0.44, 0.17), 0.0, 0.84)

    bldg_mats = create_building_palette()
    veh_mats = create_vehicle_palette()
    rail_mats = create_rail_palette()

    water_field = build_stage2_water_mesh(
        key, x_min, x_max, y_min, y_max, water_z, is_coastal,
        coast_lines, outer_polys, inner_polys, river_segs, sample_raw_elev, base_elev, mat_sea,
        reclaimed_polys=reclaimed_polys, land_pts=land_pts,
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

    # 160x160 smooth carved Terrain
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
            is_park = any(_pt_in_poly(cx_f, cy_f, p) for p in park_polys)
            vc = compute_shoreline_terrain_color(sample_wf(cx_f, cy_f), avg_z, max_z, water_z, is_coastal, is_park, n)
            for loop in f.loops:
                loop[col_layer] = vc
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
        if in_water(x, y):
            return water_z + 0.4
        return max(water_z + 0.6, sample_elev(x, y))

    WOLYEONGGYO_OSM_SKIP = {76992426, 76992419, 76992429} if key == "kr_andong_wolyeong" else set()
    bridge_abut_map = {}
    approach_pts = []

    def _compute_abut_z(ax, ay):
        tz = ter_z_max(ax, ay)
        tz_base = tz if tz is not None else safe_z(ax, ay)
        raw_base = max(water_z + 0.65, sample_elev(ax, ay))
        z_r = max(tz_base + 0.58, raw_base + 0.80)
        z_t = max(tz_base + 0.48, raw_base + 0.70)
        return z_r, z_t

    for el in osm.get("elements", []):
        if el.get("type") != "way" or el.get("id") in WOLYEONGGYO_OSM_SKIP:
            continue
        t = el.get("tags", {})
        if "highway" not in t or t.get("tunnel") == "yes" or not el.get("geometry"):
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

    if key == "kr_andong_wolyeong":
        for wx_w, wy_w in ((-182.3, -25.9), (161.1, -171.2)):
            z_r, z_t = _compute_abut_z(wx_w, wy_w)
            bridge_abut_map[(round(wx_w, 2), round(wy_w, 2))] = (z_r, z_t)
            approach_pts.append((wx_w, wy_w, z_r, z_t))

    def abutment_z_fn(x, y, is_road_type):
        key_pt = (round(x, 2), round(y, 2))
        if key_pt in bridge_abut_map:
            return bridge_abut_map[key_pt][0 if is_road_type else 1]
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
        add_natural_city_tree(bm_trunks, bm_leaves, bm_add_cyl, bm_add_sphere, x, y, safe_z(x, y), sc=sc, seed=rng_seed)

    for el in osm.get("elements", []):
        if el.get("type") != "way" or el.get("id") in WOLYEONGGYO_OSM_SKIP:
            continue
        t = el.get("tags", {})
        if not el.get("geometry"):
            continue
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
                    r_pts = [(x, y, (max(water_z + 7.5, sample_elev(x, y)) if is_rbr else safe_z(x, y)) + 0.18) for x, y in resample_polyline_2d(seg, 14.0)]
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
            # Clear footprint boxes where hero monuments replace generic extrusions
            if key == "kr_busan_nampodong" and ((-885 <= cx <= -795 and -395 <= cy <= -315) or (260 <= cx <= 460 and 500 <= cy <= 690)):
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
    # STAGE 2 HERO MONUMENTS
    # --------------------------------------------------------------------------
    if key == "kr_busan_nampodong":
        # 1. Yongdusan Busan Tower (-844.0, -356.6)
        bx, by = -844.0, -356.6
        bz = safe_z(bx, by)
        bm_add_cyl(bm_hero, bx, by, bz - 4.0, 42.0, 38.0, 10.0, segs=16, mat_idx=0)
        bm_add_cyl(bm_hero, bx, by, bz + 6.0, 14.0, 11.5, 16.0, segs=8, mat_idx=0)
        bm_add_cyl(bm_hero, bx, by, bz + 22.0, 7.6, 5.8, 72.0, segs=8, mat_idx=2)
        bm_add_cyl(bm_hero, bx, by, bz + 94.0, 12.5, 14.8, 12.0, segs=8, mat_idx=3)
        bm_add_cyl(bm_hero, bx, by, bz + 98.0, 15.2, 15.2, 3.0, segs=8, mat_idx=5)
        bm_add_cyl(bm_hero, bx, by, bz + 106.0, 14.2, 6.2, 9.0, segs=8, mat_idx=2)
        bm_add_cyl(bm_hero, bx, by, bz + 115.0, 1.8, 0.35, 18.0, segs=8, mat_idx=9)
        add_ornate_joseon_gate(bm_gate, bx + 38.0, by - 28.0, bz + 5.8, w=16.0, d=12.0, h_base=1.8, yaw=0.3, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)

        # 2. Busan Port Opera House (North Port Harborfront, (356.0, 596.0)) — half-shell vaults resting flush above plinth
        ox, oy = 356.0, 596.0
        oz = safe_z(ox, oy)
        _bm_box(bm_hero, ox, oy, oz - 3.0, 130.0, 96.0, 5.0, 0)
        for sx_off, sy_off, rx_s, ry_s, rz_s, m_s in [(-18.0, 0.0, 44.0, 32.0, 26.0, 2), (22.0, 6.0, 36.0, 26.0, 21.0, 3)]:
            bm_add_sphere(bm_hero, ox + sx_off, oy + sy_off, oz + 2.0, rx_s, ry_s, rz_s, u_segs=20, v_segs=10, mat_idx=m_s, smooth=True)
        for v in bm_hero.verts:
            if (ox - 75.0) <= v.co.x <= (ox + 75.0) and (oy - 60.0) <= v.co.y <= (oy + 60.0) and v.co.z < oz + 1.8:
                v.co.z = oz + 1.8
        _bm_box(bm_hero, ox, oy - 38.0, oz + 2.2, 96.0, 16.0, 1.2, 7)

        # 3. Yeongdo Drawbridge (-421.5, -1087.6) steel girders & bascule leaf + beacon towers
        yx, yy = -421.5, -1087.6
        bm_add_oriented_box(bm_hero, yx, yy, water_z + 5.5, water_z + 8.5, math.radians(-18.0), 75.0, 13.0, 9)
        for sd in (-1, 1):
            bm_add_oriented_box(bm_hero, yx + sd * 14.0, yy + sd * 5.0, water_z + 8.5, water_z + 18.0, math.radians(-18.0), 2.5, 13.5, 2)

        # 4. Busan Harbor (Bukhang) Bridge Diamond Cable-Stayed Pylon across North Port Ship Channel!
        px_b, py_b = 1650.0, -355.0
        b_ang = math.radians(46.0)
        # Twin diamond-shaped pylons (190m) straddling ship fairway
        for sign_p in (-1, 1):
            off_d = sign_p * 175.0
            cx_p = px_b + off_d * math.cos(b_ang)
            cy_p = py_b + off_d * math.sin(b_ang)
            nx, ny = -math.sin(b_ang) * 18.0, math.cos(b_ang) * 18.0
            deck_z = water_z + 24.0
            # Wide highway deck segment + illuminated guardrails + piers
            bm_add_oriented_box(bm_hero, px_b, py_b, deck_z - 2.2, deck_z, b_ang, 310.0, 14.5, 6)
            bm_add_oriented_box(bm_hero, px_b, py_b, deck_z, deck_z + 0.65, b_ang, 310.0, 14.8, 2)
            bm_add_oriented_box(bm_hero, px_b, py_b, deck_z + 0.65, deck_z + 1.15, b_ang, 308.0, 15.0, 7)
            for leg in (-1, 1):
                bm_add_strut(bm_hero, (cx_p + leg * nx, cy_p + leg * ny, water_z - 3.0), (cx_p + leg * nx * 1.1, cy_p + leg * ny * 1.1, deck_z + 24.0), radius=3.2, mat_idx=0)
                bm_add_strut(bm_hero, (cx_p + leg * nx * 1.1, cy_p + leg * ny * 1.1, deck_z + 24.0), (cx_p, cy_p, deck_z + 162.0), radius=2.6, mat_idx=2)
            # Diamond crossbeams + neon cyan crown lighting
            bm_add_strut(bm_hero, (cx_p - nx * 1.05, cy_p - ny * 1.05, deck_z + 24.0), (cx_p + nx * 1.05, cy_p + ny * 1.05, deck_z + 24.0), radius=1.8, mat_idx=7)
            for k in range(1, 9):
                sp = k * 21.0
                hz = deck_z + 45.0 + k * 14.0
                for d_s in (-1, 1):
                    anch = (cx_p + d_s * sp * math.cos(b_ang) + nx * 0.72, cy_p + d_s * sp * math.sin(b_ang) + ny * 0.72, deck_z)
                    anch2 = (cx_p + d_s * sp * math.cos(b_ang) - nx * 0.72, cy_p + d_s * sp * math.sin(b_ang) - ny * 0.72, deck_z)
                    bm_add_strut(bm_hero, anch, (cx_p, cy_p, hz), radius=0.35, mat_idx=7)
                    bm_add_strut(bm_hero, anch2, (cx_p, cy_p, hz), radius=0.35, mat_idx=7)

        # 5. Busan KTX Station Arched Concourse (-128.0, 1270.0)
        kx, ky = -128.0, 1270.0
        kz = safe_z(kx, ky)
        _bm_box(bm_hero, kx, ky, kz, 68.0, 130.0, 18.0, 3)
        bm_add_sphere(bm_hero, kx, ky, kz + 18.0, 32.0, 62.0, 9.0, u_segs=16, v_segs=6, mat_idx=2, smooth=True)
        _bm_box(bm_hero, kx + 40.0, ky, kz + 1.0, 26.0, 96.0, 1.2, 5)

        for tx, ty in [(-880, -320), (-790, -390), (-820, -450), (310, 520), (410, 530)]:
            add_tree(float(tx), float(ty), sc=1.25)

    elif key == "kr_yeosu_expo":
        # 1. Expo Big-O Ring Sculpture (297.6, 641.2) + Expo Sky Tower Twin Silos (156.7, 850.4)
        bx, by = 297.6, 641.2
        _bm_box(bm_hero, bx, by, water_z - 2.0, 52.0, 52.0, 3.2, 0)
        ring_segs = 28
        o_ang = math.radians(32.0)
        for k in range(ring_segs):
            a0 = 2 * math.pi * k / ring_segs
            a1 = 2 * math.pi * (k + 1) / ring_segs
            def opt(a):
                lx = 22.0 * math.cos(a)
                lz = water_z + 25.0 + 22.0 * math.sin(a)
                return (bx + lx * math.cos(o_ang), by + lx * math.sin(o_ang), lz)
            bm_add_strut(bm_hero, opt(a0), opt(a1), radius=2.1, mat_idx=2)
            bm_add_strut(bm_hero, opt(a0), opt(a1), radius=2.3, mat_idx=7)
        # Expo Sky Tower (twin organ-pipe silos)
        sx, sy = 156.7, 850.4
        sz = safe_z(sx, sy)
        for ox in (-10.0, 10.0):
            bm_add_cyl(bm_hero, sx + ox, sy, sz, 9.5, 9.5, 58.0, segs=18, mat_idx=2)
            bm_add_cyl(bm_hero, sx + ox, sy, sz + 58.0, 10.2, 10.2, 5.5, segs=18, mat_idx=5)

        # 2. Geobukseon Cable-Stayed Bridge ((316.6, -588.1) -> (126.9, -1310.0))
        g0, g1 = Vector((316.6, -588.1)), Vector((126.9, -1310.0))
        g_dir = (g1 - g0).normalized()
        g_norm = Vector((-g_dir.y, g_dir.x))
        deck_z = water_z + 22.0
        for frac in (0.30, 0.70):
            pc = g0.lerp(g1, frac)
            bm_add_strut(bm_hero, (pc.x + g_norm.x * 13, pc.y + g_norm.y * 13, water_z - 3), (pc.x + g_norm.x * 3, pc.y + g_norm.y * 3, deck_z + 78), radius=2.2, mat_idx=0)
            bm_add_strut(bm_hero, (pc.x - g_norm.x * 13, pc.y - g_norm.y * 13, water_z - 3), (pc.x - g_norm.x * 3, pc.y - g_norm.y * 3, deck_z + 78), radius=2.2, mat_idx=0)
            bm_add_strut(bm_hero, (pc.x + g_norm.x * 3.5, pc.y + g_norm.y * 3.5, deck_z + 78), (pc.x - g_norm.x * 3.5, pc.y - g_norm.y * 3.5, deck_z + 78), radius=1.8, mat_idx=7)
            for k in range(1, 7):
                df = (k / 7.0) * 0.19
                for sg in (-1, 1):
                    pa = g0.lerp(g1, frac + sg * df)
                    bm_add_strut(bm_hero, (pa.x + g_norm.x * 9, pa.y + g_norm.y * 9, deck_z), (pc.x, pc.y, deck_z + 50 + k * 4.5), radius=0.32, mat_idx=7)
                    bm_add_strut(bm_hero, (pa.x - g_norm.x * 9, pa.y - g_norm.y * 9, deck_z), (pc.x, pc.y, deck_z + 50 + k * 4.5), radius=0.32, mat_idx=7)

        # 3. Dolsan Red Trapezoid Steel Cable-Stayed Bridge ((-1259, -1290) .. (-811, -1313))
        d0, d1 = Vector((-1259.0, -1290.0)), Vector((-811.0, -1313.0))
        d_dir = (d1 - d0).normalized()
        d_norm = Vector((-d_dir.y, d_dir.x))
        for frac in (0.28, 0.72):
            pc = d0.lerp(d1, frac)
            bm_add_strut(bm_hero, (pc.x + d_norm.x * 10, pc.y + d_norm.y * 10, water_z - 3), (pc.x + d_norm.x * 6, pc.y + d_norm.y * 6, deck_z + 56), radius=2.0, mat_idx=9)
            bm_add_strut(bm_hero, (pc.x - d_norm.x * 10, pc.y - d_norm.y * 10, water_z - 3), (pc.x - d_norm.x * 6, pc.y - d_norm.y * 6, deck_z + 56), radius=2.0, mat_idx=9)
            bm_add_strut(bm_hero, (pc.x + d_norm.x * 6.5, pc.y + d_norm.y * 6.5, deck_z + 55), (pc.x - d_norm.x * 6.5, pc.y - d_norm.y * 6.5, deck_z + 55), radius=1.5, mat_idx=9)
            for k in range(1, 6):
                df = (k / 6.0) * 0.21
                for sg in (-1, 1):
                    pa = d0.lerp(d1, frac + sg * df)
                    bm_add_strut(bm_hero, (pa.x, pa.y, deck_z - 2.0), (pc.x, pc.y, deck_z + 36 + k * 3.8), radius=0.28, mat_idx=2)

        # 4. Yeosu Maritime Cable Car (625.3, -257.3) -> (-394.8, -1298.2) + Crystal Gondolas!
        ca = Vector((625.3, -257.3, max(28.0, safe_z(625.3, -257.3) + 12.0)))
        cb = Vector((-394.8, -1298.2, max(44.0, safe_z(-394.8, -1298.2) + 14.0)))
        _bm_box(bm_hero, ca.x, ca.y, safe_z(ca.x, ca.y), 26.0, 22.0, 14.0, 2)
        _bm_box(bm_hero, cb.x, cb.y, safe_z(cb.x, cb.y), 28.0, 24.0, 16.0, 2)
        c_pts = []
        for s_i in range(21):
            u = s_i / 20.0
            p = ca.lerp(cb, u)
            p.z -= 16.0 * math.sin(math.pi * u)  # gentle catenary sag high above strait
            c_pts.append(p)
        for s_i in range(len(c_pts) - 1):
            bm_add_strut(bm_hero, c_pts[s_i], c_pts[s_i + 1], radius=0.35, mat_idx=6)
        for g_i in (2, 5, 8, 11, 14, 17):
            gp = c_pts[g_i]
            g_mat = 9 if (g_i % 2 == 0) else 7
            bm_add_strut(bm_hero, gp, (gp.x, gp.y, gp.z - 4.2), radius=0.18, mat_idx=6)
            _bm_box(bm_hero, gp.x, gp.y, gp.z - 7.8, 3.8, 3.2, 3.6, g_mat)

        # 5. Hamel Red Lighthouse (95.0, -675.6) + breakwater pier apron + Odongdo Lighthouse + Turtle Ship
        hz = safe_z(95.0, -675.6)
        _bm_box(bm_hero, 95.0, -675.6, water_z - 3.0, 22.0, 22.0, 5.2, 0)
        bm_add_oriented_box(bm_hero, 65.0, -648.0, water_z - 2.0, water_z + 2.0, math.radians(-42.0), 46.0, 8.0, 0)
        bm_add_cyl(bm_hero, 95.0, -675.6, water_z + 2.2, 4.5, 3.5, 16.0, segs=12, mat_idx=9)
        bm_add_cyl(bm_hero, 95.0, -675.6, water_z + 18.2, 4.2, 4.2, 2.5, segs=12, mat_idx=5)
        oz = safe_z(1670.0, 250.0)
        bm_add_cyl(bm_hero, 1670.0, 250.0, oz, 5.5, 4.2, 25.0, segs=8, mat_idx=2)
        bm_add_cyl(bm_hero, 1670.0, 250.0, oz + 25.0, 5.0, 5.0, 3.5, segs=8, mat_idx=5)
        tz = safe_z(-937.5, -393.3)
        _bm_box(bm_hero, -937.5, -393.3, tz, 34.0, 12.0, 4.2, 10)
        bm_add_sphere(bm_hero, -937.5, -393.3, tz + 4.2, 14.0, 5.5, 4.2, u_segs=12, v_segs=6, mat_idx=1, smooth=True)

        for tx, ty in [(1630, 210), (1690, 290), (-900, -340), (-980, -380)]:
            add_tree(float(tx), float(ty), sc=1.25)

    elif key == "kr_chuncheon_lake":
        # 1. Soyanggang Skywalk: continuous shore-to-tip translucent glass pier -> circular observatory deck!
        sw_a = Vector((-12.0, 318.0))   # Anchored directly into riverside embankment!
        sw_b = Vector((98.0, 498.0))    # Circular deck center out over Soyang River
        sw_dir = (sw_b - sw_a).normalized()
        sw_ang = math.atan2(sw_dir.y, sw_dir.x)
        sw_len = (sw_b - sw_a).length
        sw_mid = sw_a.lerp(sw_b, 0.5)
        bm_add_oriented_box(bm_hero, sw_a.x, sw_a.y, water_z - 3.0, water_z + 6.5, sw_ang, 12.0, 10.0, 0)
        bm_add_oriented_box(bm_hero, sw_mid.x, sw_mid.y, water_z + 5.0, water_z + 6.2, sw_ang, sw_len * 0.52, 5.2, 3)
        bm_add_oriented_box(bm_hero, sw_mid.x, sw_mid.y, water_z + 5.8, water_z + 6.5, sw_ang, sw_len * 0.52, 5.6, 7)
        for pf in (0.28, 0.58, 0.85):
            pp = sw_a.lerp(sw_b, pf)
            bm_add_cyl(bm_hero, pp.x, pp.y, water_z - 3.0, 1.4, 1.2, 8.2, segs=10, mat_idx=0)
        # Circular glass observatory horseshoe deck centered cleanly at sw_b (98, 498)
        bm_add_cyl(bm_hero, sw_b.x, sw_b.y, water_z + 4.8, 22.0, 22.0, 1.8, segs=24, mat_idx=3)
        bm_add_cyl(bm_hero, sw_b.x, sw_b.y, water_z + 6.2, 23.0, 23.0, 0.8, segs=24, mat_idx=7)
        bm_add_cyl(bm_hero, sw_b.x, sw_b.y, water_z - 3.0, 3.2, 2.8, 8.0, segs=12, mat_idx=0)
        # Twin soaring fish/wing monument spires anchored inside circular deck + Soyanggang Maiden Statue (201.8, 380.4)
        bm_add_strut(bm_hero, (108.0, 504.0, water_z + 6.4), (118.0, 512.0, water_z + 28.0), radius=1.1, mat_idx=2)
        bm_add_strut(bm_hero, (88.0, 512.0, water_z + 6.4), (98.0, 520.0, water_z + 24.0), radius=0.95, mat_idx=7)
        mz = safe_z(201.8, 380.4)
        bm_add_cyl(bm_hero, 201.8, 380.4, mz, 7.5, 6.2, 4.5, segs=12, mat_idx=0)
        bm_add_cyl(bm_hero, 201.8, 380.4, mz + 4.5, 2.8, 1.2, 11.0, segs=10, mat_idx=5)

        # 2. Chuncheon Bridge Circular White Arch Ring Pylon ((-822.3, -458.6) -> (-1650.0, 10.0))
        c0, c1 = Vector((-822.3, -458.6)), Vector((-1650.0, 10.0))
        c_dir = (c1 - c0).normalized()
        c_norm = Vector((-c_dir.y, c_dir.x))
        cp = c0.lerp(c1, 0.45)  # center of circular arch over open Uiam channel!
        arch_z = water_z + 10.0
        # Dramatic giant circular ring arch leaning perpendicular to bridge deck
        ring_n = 32
        R_arch = 36.0
        for k in range(ring_n):
            a0 = 2 * math.pi * k / ring_n
            a1 = 2 * math.pi * (k + 1) / ring_n
            def rpt(a):
                off_w = R_arch * math.cos(a)
                hz = arch_z + 26.0 + R_arch * math.sin(a)
                return (cp.x + c_norm.x * off_w, cp.y + c_norm.y * off_w, hz)
            p_a, p_b = rpt(a0), rpt(a1)
            if p_a[2] >= water_z - 2.0 and p_b[2] >= water_z - 2.0:
                bm_add_strut(bm_hero, p_a, p_b, radius=2.2, mat_idx=2)
                bm_add_strut(bm_hero, p_a, p_b, radius=2.4, mat_idx=7)
        # Radial cables fanning out from top arch rim along deck
        apex_pt = (cp.x, cp.y, arch_z + 26.0 + R_arch)
        for k in range(1, 10):
            off_d = (k - 5) * 45.0
            if off_d == 0:
                continue
            deck_p = (cp.x + c_dir.x * off_d, cp.y + c_dir.y * off_d, water_z + 9.5)
            bm_add_strut(bm_hero, deck_p, (cp.x + c_norm.x * 8.0, cp.y + c_norm.y * 8.0, arch_z + 52.0), radius=0.35, mat_idx=7)
            bm_add_strut(bm_hero, deck_p, (cp.x - c_norm.x * 8.0, cp.y - c_norm.y * 8.0, arch_z + 52.0), radius=0.35, mat_idx=7)

        # 3. Soyang 2 Bridge Twin Cyan/Silver Tied Arches ((360, 386) -> (469, 923))
        s0, s1 = Vector((360.0, 386.0)), Vector((469.0, 923.0))
        s_dir = (s1 - s0).normalized()
        s_norm = Vector((-s_dir.y, s_dir.x))
        for sp_a, sp_b in [(0.15, 0.48), (0.52, 0.85)]:
            for side in (-1, 1):
                prev_a = None
                for k in range(13):
                    u = k / 12.0
                    pt2 = s0.lerp(s1, sp_a + (sp_b - sp_a) * u)
                    hz = water_z + 10.0 + 26.0 * math.sin(math.pi * u)
                    cur_a = (pt2.x + side * s_norm.x * 10.0, pt2.y + side * s_norm.y * 10.0, hz)
                    if prev_a is not None:
                        bm_add_strut(bm_hero, prev_a, cur_a, radius=1.1, mat_idx=2)
                    if k % 2 == 1:
                        bm_add_strut(bm_hero, (cur_a[0], cur_a[1], water_z + 10.0), cur_a, radius=0.22, mat_idx=7)
                    prev_a = cur_a

    elif key == "kr_andong_wolyeong":
        # 1. Wolyeonggyo 387m Wooden Moon Bridge following real curve ((-182.3,-25.9) -> (-78.5,-46.9) -> mid (-10.6,-98.6) -> (66.6,-152.1) -> (161.1,-171.2))
        w0, w1 = Vector((-182.3, -25.9)), Vector((161.1, -171.2))
        _, z0_abut = _compute_abut_z(w0.x, w0.y)
        _, z1_abut = _compute_abut_z(w1.x, w1.y)
        ctrl = [w0, Vector((-78.5, -46.9)), Vector((-10.6, -98.6)), Vector((66.6, -152.1)), w1]
        pts_padded = [ctrl[0] + (ctrl[0] - ctrl[1])] + ctrl + [ctrl[-1] + (ctrl[-1] - ctrl[-2])]

        def _catmull(p0, p1, p2, p3, t):
            t2, t3 = t * t, t * t * t
            return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)

        n_spans = len(ctrl) - 1
        sub_per_span = 12
        spine = []
        for s_idx in range(n_spans):
            for k in range(sub_per_span + (1 if s_idx == n_spans - 1 else 0)):
                t = k / sub_per_span
                u = (s_idx + t) / n_spans
                p = _catmull(pts_padded[s_idx], pts_padded[s_idx + 1], pts_padded[s_idx + 2], pts_padded[s_idx + 3], t)
                arch_z = z0_abut * (1.0 - u) + z1_abut * u + 1.85 * math.sin(math.pi * u)
                if 0.10 < u < 0.90:
                    arch_z = max(arch_z, water_z + 7.5)
                spine.append((p, arch_z, u))

        # Extrude smooth continuous wooden bridge deck & continuous left/right railings (zero stepped seams)
        prev_deck_ring = None
        prev_rail_rings = [None, None]
        n_st = len(spine)
        for i, (p, dz, u) in enumerate(spine):
            nxt = spine[min(n_st - 1, i + 1)][0]
            prv = spine[max(0, i - 1)][0]
            tang = (nxt - prv)
            if tang.length < 1e-4:
                tang = (w1 - w0)
            tang.normalize()
            norm = Vector((-tang.y, tang.x))
            half_dw = 3.9
            ring = [
                bm_hero.verts.new((p.x + norm.x * half_dw, p.y + norm.y * half_dw, dz - 0.65)),
                bm_hero.verts.new((p.x - norm.x * half_dw, p.y - norm.y * half_dw, dz - 0.65)),
                bm_hero.verts.new((p.x - norm.x * half_dw, p.y - norm.y * half_dw, dz)),
                bm_hero.verts.new((p.x + norm.x * half_dw, p.y + norm.y * half_dw, dz)),
            ]
            if prev_deck_ring is not None:
                for q in range(4):
                    qn = (q + 1) % 4
                    try:
                        f = bm_hero.faces.new((prev_deck_ring[q], ring[q], ring[qn], prev_deck_ring[qn]))
                        f.material_index = 10
                    except ValueError:
                        pass
            else:
                try:
                    bm_hero.faces.new(list(reversed(ring))).material_index = 10
                except ValueError:
                    pass
            if i == n_st - 1:
                try:
                    bm_hero.faces.new(ring).material_index = 10
                except ValueError:
                    pass
            prev_deck_ring = ring

            for s_idx, sd in enumerate((-1.0, 1.0)):
                rc = p + norm * (sd * 3.65)
                rw = 0.22
                rring = [
                    bm_hero.verts.new((rc.x + norm.x * rw, rc.y + norm.y * rw, dz)),
                    bm_hero.verts.new((rc.x - norm.x * rw, rc.y - norm.y * rw, dz)),
                    bm_hero.verts.new((rc.x - norm.x * rw, rc.y - norm.y * rw, dz + 1.15)),
                    bm_hero.verts.new((rc.x + norm.x * rw, rc.y + norm.y * rw, dz + 1.15)),
                ]
                if prev_rail_rings[s_idx] is not None:
                    for q in range(4):
                        qn = (q + 1) % 4
                        try:
                            f = bm_hero.faces.new((prev_rail_rings[s_idx][q], rring[q], rring[qn], prev_rail_rings[s_idx][qn]))
                            f.material_index = 10
                        except ValueError:
                            pass
                prev_rail_rings[s_idx] = rring

            if i % 3 == 0:
                for sd in (-1.0, 1.0):
                    rx, ry = p.x + sd * norm.x * 3.55, p.y + sd * norm.y * 3.55
                    bm_add_strut(bm_hero, (rx, ry, water_z - 3.0), (rx, ry, dz), radius=0.52, mat_idx=0)
                    bm_add_cyl(bm_hero, rx, ry, dz + 1.15, 0.24, 0.24, 1.35, segs=6, mat_idx=5)

        # Stone masonry abutments under West w0 & East w1 landing thresholds so bridge locks visibly into bank
        for ep, ep_dir, ez in ((w0, (ctrl[1] - ctrl[0]).normalized(), z0_abut), (w1, (ctrl[-1] - ctrl[-2]).normalized(), z1_abut)):
            ep_ang = math.atan2(ep_dir.y, ep_dir.x)
            bm_add_oriented_box(bm_hero, ep.x, ep.y, water_z - 3.0, ez - 0.15, ep_ang, 4.2, 4.6, 0)
            bm_add_oriented_box(bm_hero, ep.x, ep.y, ez - 0.25, ez + 0.02, ep_ang, 2.8, 4.1, 10)

        # Two scenic cedar lakeside viewing wing decks matching OSM spurs (76992419 & 76992429)
        for bx, by, ax, ay, wing_u in ((-78.5, -46.9, -74.0, -31.5, 0.25), (66.6, -152.1, 58.0, -168.7, 0.75)):
            wz = z0_abut * (1.0 - wing_u) + z1_abut * wing_u + 1.85 * math.sin(math.pi * wing_u)
            wz = max(wz, water_z + 7.5)
            w_d = Vector((ax - bx, ay - by))
            wa = math.atan2(w_d.y, w_d.x)
            mx_w, my_w = 0.5 * (bx + ax), 0.5 * (by + ay)
            bm_add_oriented_box(bm_hero, mx_w, my_w, wz - 0.65, wz, wa, 0.55 * w_d.length, 3.2, 10)
            bm_add_cyl(bm_hero, ax, ay, water_z - 3.0, 0.9, 0.85, (wz - (water_z - 3.0)), segs=10, mat_idx=0)
            bm_add_cyl(bm_hero, ax, ay, wz - 0.65, 5.2, 5.2, 0.65, segs=12, mat_idx=10)

        # Iconic Wolyeongjeong Central Octagonal Pavilion standing mid-bridge
        mid_w = Vector((-10.6, -98.6))
        mid_z = max(z0_abut * 0.5 + z1_abut * 0.5 + 1.85, water_z + 7.5)
        w_ang = math.atan2(w1.y - w0.y, w1.x - w0.x)
        bm_add_oriented_box(bm_hero, mid_w.x, mid_w.y, mid_z - 1.4, mid_z + 0.3, w_ang, 12.0, 12.0, 10)
        bm_add_cyl(bm_hero, mid_w.x, mid_w.y, water_z - 3.0, 5.0, 4.6, mid_z - (water_z - 3.0) - 1.2, segs=12, mat_idx=0)
        add_ornate_joseon_gate(bm_gate, mid_w.x, mid_w.y, mid_z + 0.3, w=15.0, d=15.0, h_base=1.8, yaw=w_ang, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)

        # Concrete bridge abutment piers for InletBr & UpstreamBr so road bridges rest solidly into riverbanks
        for bx0, by0, bx1, by1 in ((-365.9, -212.8, -329.9, -146.1), (215.7, 444.9, 400.1, 273.3)):
            zr0, _ = _compute_abut_z(bx0, by0)
            zr1, _ = _compute_abut_z(bx1, by1)
            for px_a, py_a, pz_a in ((bx0, by0, zr0), (bx1, by1, zr1)):
                _bm_box(bm_hero, px_a, py_a, water_z - 3.0, 10.5, 10.5, max(2.0, pz_a - (water_z - 3.0) - 0.15), 0)
            for frac in (0.33, 0.67):
                mx_p = bx0 * (1.0 - frac) + bx1 * frac
                my_p = by0 * (1.0 - frac) + by1 * frac
                mz_p = max(water_z + 7.4, zr0 * (1.0 - frac) + zr1 * frac)
                bm_add_cyl(bm_hero, mx_p, my_p, water_z - 3.0, 1.8, 1.5, max(2.0, mz_p - (water_z - 3.0) - 0.15), segs=10, mat_idx=0)

        # 2. Andong Rockfill Dam & Concrete Spillway Gates ((1095.0, 584.7))
        dx_m, dy_m = 1095.0, 584.7
        d_ang = math.radians(-35.0)
        bm_add_oriented_box(bm_hero, dx_m, dy_m, water_z - 2.0, water_z + 52.0, d_ang, 28.0, 160.0, 1)
        bm_add_oriented_box(bm_hero, dx_m - 22.0, dy_m - 24.0, water_z - 2.0, water_z + 48.0, d_ang, 16.0, 46.0, 0)
        bm_add_oriented_box(bm_hero, dx_m - 22.0, dy_m - 24.0, water_z + 46.0, water_z + 49.0, d_ang, 18.0, 48.0, 5)

        # 3. Andong Folk Museum & Village Courtyard ((508.9, 215.5))
        mz = safe_z(508.9, 215.5)
        for ox, oy in [(0.0, 0.0), (-36.0, 28.0), (42.0, -18.0)]:
            add_ornate_joseon_gate(bm_gate, 508.9 + ox, 215.5 + oy, mz + 0.4, w=18.0, d=12.0, h_base=1.2, yaw=0.2, is_dongdaemun=False, vertical_plaque=False, wing_walls=False)
        for tx, ty in [(460, 180), (540, 260), (-210, 15), (-195, -55), (185, -190)]:
            add_tree(float(tx), float(ty), sc=1.35)

    # Box UVs on bm_hero so ObsGlass & textures map accurately!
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
    print(f"EXPORTED STAGE2 {key} -> bldgs:{b_count} file:{out_path} size:{os.path.getsize(out_path)/1048576:.2f} MB", flush=True)


if __name__ == "__main__":
    import sys as _sys
    only = set(_sys.argv[_sys.argv.index("--only") + 1].split(",")) if "--only" in _sys.argv else None
    specs = [
        ("kr_busan_nampodong", "kr-busan-nampodong.glb", -1350.0, 1750.0, -1300.0, 1650.0, True, 5.0, 0.0),
        ("kr_yeosu_expo", "kr-yeosu-expo.glb", -1350.0, 1850.0, -1350.0, 1350.0, True, 5.0, 0.0),
        ("kr_chuncheon_lake", "kr-chuncheon-lake.glb", -1750.0, 1150.0, -1150.0, 1150.0, False, 72.0, 0.5),
        ("kr_andong_wolyeong", "kr-andong-wolyeong.glb", -1150.0, 1250.0, -1150.0, 1150.0, False, 94.0, 0.8),
    ]
    for args in specs:
        if only is None or args[0] in only:
            build_stage2_city(*args)
