"""공통 청크 빌더 유틸리티 — 고도 fetching, OSM 쿼리, 지형/도로 메시 생성.

모든 city-*.glb 빌더 스크립트에서 import하여 사용.
"""
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

import struct
import zlib

import bpy
import bmesh
import numpy as np

# ── 좌표계 상수 ──────────────────────────────────────────────────────────────
LAT0 = 37.55117
LON0 = 126.98823
COS_LAT = math.cos(math.radians(LAT0))
M_PER_DEG_LAT = 111320.0
M_PER_DEG_LON = 111320.0 * COS_LAT
BASE_ELEV = 37.0
RIVER_WATER_Z = -26.0

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(REPO_ROOT, "src", "assets", "models")
TOOLS_SEOUL = os.path.dirname(os.path.abspath(__file__))
if TOOLS_SEOUL not in sys.path:
    sys.path.insert(0, TOOLS_SEOUL)


def xy_to_latlon(x, y):
    return LAT0 + y / M_PER_DEG_LAT, LON0 + x / M_PER_DEG_LON


def latlon_to_xy(lat, lon):
    return (lon - LON0) * M_PER_DEG_LON, (lat - LAT0) * M_PER_DEG_LAT


# ── HTTP 유틸 ────────────────────────────────────────────────────────────────
UA = {"User-Agent": "solar-system-terrain-builder/1.0"}


def http_get(url, data=None, tries=8):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=240) as r:
                return r.read()
        except Exception as exc:
            wait = 5 * (k + 1)
            print(f"  retry {k + 1}/{tries}: {exc} (wait {wait}s)", flush=True)
            time.sleep(wait)
    raise RuntimeError(f"Failed after {tries} attempts: {url}")


# ── AWS Terrarium 고도 ───────────────────────────────────────────────────────
ZOOM = 12


def _tile_xy(lat, lon, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def _read_png_rgb(path):
    """Pure-Python PNG reader (no PIL) — returns (H, W, 3) uint8 NumPy array.
    Supports 8-bit RGB or RGBA PNGs (the kind AWS Terrarium tiles use).
    """
    with open(path, "rb") as f:
        sig = f.read(8)
        assert sig == b'\x89PNG\r\n\x1a\n', "Not a PNG file"
        width = height = bit_depth = color_type = 0
        idat_chunks = []
        while True:
            hdr = f.read(8)
            if len(hdr) < 8:
                break
            length, ctype = struct.unpack(">I4s", hdr)
            data = f.read(length)
            f.read(4)  # CRC
            if ctype == b'IHDR':
                width, height, bit_depth, color_type = struct.unpack(">IIBB", data[:10])
            elif ctype == b'IDAT':
                idat_chunks.append(data)
            elif ctype == b'IEND':
                break

    raw = zlib.decompress(b''.join(idat_chunks))
    channels = 4 if color_type == 6 else 3  # RGBA or RGB
    stride = 1 + width * channels
    img = np.zeros((height, width, 3), dtype=np.uint8)
    prev_row = np.zeros(width * channels, dtype=np.uint8)
    for row in range(height):
        offset = row * stride
        filt = raw[offset]
        scanline = np.frombuffer(raw, dtype=np.uint8, count=width * channels, offset=offset + 1).copy()
        if filt == 1:  # Sub
            for i in range(channels, len(scanline)):
                scanline[i] = (scanline[i] + scanline[i - channels]) & 0xFF
        elif filt == 2:  # Up
            scanline = (scanline + prev_row) & 0xFF
        elif filt == 3:  # Average
            for i in range(len(scanline)):
                left = int(scanline[i - channels]) if i >= channels else 0
                scanline[i] = (scanline[i] + (left + int(prev_row[i])) // 2) & 0xFF
        elif filt == 4:  # Paeth
            for i in range(len(scanline)):
                a = int(scanline[i - channels]) if i >= channels else 0
                b = int(prev_row[i])
                c = int(prev_row[i - channels]) if i >= channels else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                scanline[i] = (scanline[i] + pr) & 0xFF
        prev_row = scanline.copy()
        for x in range(width):
            base = x * channels
            img[row, x, 0] = scanline[base]
            img[row, x, 1] = scanline[base + 1]
            img[row, x, 2] = scanline[base + 2]
    return img


def fetch_elevation_grid(x_min, x_max, y_min, y_max, cell=30.0):
    """AWS Terrarium 타일에서 고도 그리드를 가져온다.
    Returns: elev[ny, nx] (meters ASL), xs[nx], ys[ny] (로컬 좌표)
    """
    margin = 120.0
    lat_s, lon_w = xy_to_latlon(x_min - margin, y_min - margin)
    lat_n, lon_e = xy_to_latlon(x_max + margin, y_max + margin)

    x0f, y0f = _tile_xy(lat_n, lon_w, ZOOM)
    x1f, y1f = _tile_xy(lat_s, lon_e, ZOOM)
    tx0, ty0 = int(x0f), int(y0f)
    tx1, ty1 = int(x1f), int(y1f)

    cache_dir = os.path.join(REPO_ROOT, "tools", "seoul-terrain", "_tile_cache")
    os.makedirs(cache_dir, exist_ok=True)

    W = (tx1 - tx0 + 1) * 256
    H = (ty1 - ty0 + 1) * 256
    mosaic = np.zeros((H, W), np.float32)

    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            cache_path = os.path.join(cache_dir, f"{ZOOM}_{tx}_{ty}.png")
            if not os.path.exists(cache_path):
                url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{tx}/{ty}.png"
                print(f"  fetch tile {tx},{ty}", flush=True)
                raw = http_get(url)
                with open(cache_path, "wb") as f:
                    f.write(raw)
            a = _read_png_rgb(cache_path).astype(np.float32)
            e = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
            oy, ox = (ty - ty0) * 256, (tx - tx0) * 256
            mosaic[oy:oy + 256, ox:ox + 256] = e

    # 그리드 샘플링
    nx = int(round((x_max - x_min) / cell)) + 1
    ny = int(round((y_max - y_min) / cell)) + 1
    xs = x_min + np.arange(nx) * cell
    ys = y_min + np.arange(ny) * cell  # south → north
    X, Y = np.meshgrid(xs, ys)
    LAT, LON = LAT0 + Y / M_PER_DEG_LAT, LON0 + X / M_PER_DEG_LON

    n = 2 ** ZOOM
    px = ((LON + 180) / 360 * n - tx0) * 256 - 0.5
    py = ((1 - np.arcsinh(np.tan(np.radians(LAT))) / math.pi) / 2 * n - ty0) * 256 - 0.5
    x0i = np.clip(np.floor(px).astype(int), 0, mosaic.shape[1] - 2)
    y0i = np.clip(np.floor(py).astype(int), 0, mosaic.shape[0] - 2)
    fx = np.clip(px - x0i, 0, 1)
    fy = np.clip(py - y0i, 0, 1)
    a = mosaic[y0i, x0i] * (1 - fx) + mosaic[y0i, x0i + 1] * fx
    b = mosaic[y0i + 1, x0i] * (1 - fx) + mosaic[y0i + 1, x0i + 1] * fx
    elev_asl = a * (1 - fy) + b * fy
    return elev_asl, xs, ys


def sample_elev_at(elev_grid, xs, ys, px, py):
    """단일 (px, py) 좌표의 보간 고도를 반환 (ASL meters)."""
    if px < xs[0] or px > xs[-1] or py < ys[0] or py > ys[-1]:
        return None
    cell_x = xs[1] - xs[0]
    cell_y = ys[1] - ys[0]
    fi = (px - xs[0]) / cell_x
    fj = (py - ys[0]) / cell_y
    i0, j0 = int(fi), int(fj)
    i0 = min(i0, len(xs) - 2)
    j0 = min(j0, len(ys) - 2)
    fx, fy = fi - i0, fj - j0
    a = elev_grid[j0, i0] * (1 - fx) + elev_grid[j0, i0 + 1] * fx
    b = elev_grid[j0 + 1, i0] * (1 - fx) + elev_grid[j0 + 1, i0 + 1] * fx
    return float(a * (1 - fy) + b * fy)


# ── OSM Overpass 쿼리 ────────────────────────────────────────────────────────
def fetch_osm_buildings(x_min, x_max, y_min, y_max):
    """OSM 건물 폴리곤 목록을 가져온다. returns list of dict(tags, pts_xy, cx, cy, levels, h, name)."""
    lat_s, lon_w = xy_to_latlon(x_min, y_min)
    lat_n, lon_e = xy_to_latlon(x_max, y_max)
    bbox = f"{lat_s},{lon_w},{lat_n},{lon_e}"
    query = f"""[out:json][timeout:300];
(
  way["building"]({bbox});
  relation["building"]({bbox});
);
out body geom;"""
    body = urllib.parse.urlencode({"data": query}).encode()
    raw = http_get("https://overpass-api.de/api/interpreter", data=body)
    data = json.loads(raw)
    buildings = []
    for el in data.get("elements", []):
        tags = el.get("tags", {})
        if el["type"] == "way" and "geometry" in el:
            pts = [(g["lat"], g["lon"]) for g in el["geometry"]]
            if len(pts) < 4 or pts[0] != pts[-1]:
                continue
            pts_xy = [latlon_to_xy(la, lo) for la, lo in pts[:-1]]
        elif el["type"] == "relation":
            outer_ways = [m for m in el.get("members", [])
                          if m.get("type") == "way" and m.get("role") in ("outer", "") and "geometry" in m]
            if not outer_ways:
                continue
            pts = [(g["lat"], g["lon"]) for g in outer_ways[0]["geometry"]]
            if len(pts) < 4:
                continue
            pts_xy = [latlon_to_xy(la, lo) for la, lo in pts]
            if pts_xy[0] == pts_xy[-1]:
                pts_xy = pts_xy[:-1]
        else:
            continue

        if len(pts_xy) < 3:
            continue
        # Clip to bounding box (centroid check)
        cx_b = sum(p[0] for p in pts_xy) / len(pts_xy)
        cy_b = sum(p[1] for p in pts_xy) / len(pts_xy)
        if not (x_min <= cx_b <= x_max and y_min <= cy_b <= y_max):
            continue

        try:
            levels = int(tags.get("building:levels", 0))
        except (ValueError, TypeError):
            levels = 0
        try:
            h = float(tags.get("height", 0))
        except (ValueError, TypeError):
            h = 0.0
        name = tags.get("name", tags.get("name:ko", ""))
        if h == 0 and levels > 0:
            h = levels * 3.2
        if h == 0:
            h = 8.0  # default small building

        buildings.append({
            "tags": tags,
            "pts_xy": pts_xy,
            "cx": cx_b,
            "cy": cy_b,
            "levels": levels,
            "h": h,
            "name": name,
        })
    print(f"  OSM buildings fetched: {len(buildings)}", flush=True)
    return buildings


def fetch_osm_roads(x_min, x_max, y_min, y_max, highway_types=None):
    """OSM 도로 폴리라인 목록. returns list of dict(tags, pts_xy, highway)."""
    if highway_types is None:
        highway_types = "motorway|trunk|primary|secondary|tertiary|residential|service|living_street"
    lat_s, lon_w = xy_to_latlon(x_min, y_min)
    lat_n, lon_e = xy_to_latlon(x_max, y_max)
    bbox = f"{lat_s},{lon_w},{lat_n},{lon_e}"
    query = f"""[out:json][timeout:300];
way["highway"~"^({highway_types})$"]({bbox});
out geom;"""
    body = urllib.parse.urlencode({"data": query}).encode()
    raw = http_get("https://overpass-api.de/api/interpreter", data=body)
    data = json.loads(raw)
    roads = []
    for el in data.get("elements", []):
        if el.get("type") != "way" or "geometry" not in el:
            continue
        tags = el.get("tags", {})
        if tags.get("tunnel") == "yes" or tags.get("bridge") == "yes":
            continue
        pts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        if len(pts) < 2:
            continue
        roads.append({
            "tags": tags,
            "pts_xy": pts,
            "highway": tags.get("highway", ""),
        })
    print(f"  OSM roads fetched: {len(roads)}", flush=True)
    return roads


def fetch_osm_trails(x_min, x_max, y_min, y_max):
    """OSM 등산로/산책로 폴리라인."""
    lat_s, lon_w = xy_to_latlon(x_min, y_min)
    lat_n, lon_e = xy_to_latlon(x_max, y_max)
    bbox = f"{lat_s},{lon_w},{lat_n},{lon_e}"
    query = f"""[out:json][timeout:300];
way["highway"~"^(path|footway|track|cycleway|steps)$"]({bbox});
out geom;"""
    body = urllib.parse.urlencode({"data": query}).encode()
    raw = http_get("https://overpass-api.de/api/interpreter", data=body)
    data = json.loads(raw)
    trails = []
    for el in data.get("elements", []):
        if el.get("type") != "way" or "geometry" not in el:
            continue
        tags = el.get("tags", {})
        if tags.get("tunnel") == "yes":
            continue
        pts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        if len(pts) < 2:
            continue
        trails.append({"tags": tags, "pts_xy": pts})
    print(f"  OSM trails fetched: {len(trails)}", flush=True)
    return trails


def fetch_osm_railways(x_min, x_max, y_min, y_max):
    """OSM 철도 궤적."""
    lat_s, lon_w = xy_to_latlon(x_min, y_min)
    lat_n, lon_e = xy_to_latlon(x_max, y_max)
    bbox = f"{lat_s},{lon_w},{lat_n},{lon_e}"
    query = f"""[out:json][timeout:300];
way["railway"~"^(rail|light_rail|subway)$"]({bbox});
out geom;"""
    body = urllib.parse.urlencode({"data": query}).encode()
    raw = http_get("https://overpass-api.de/api/interpreter", data=body)
    data = json.loads(raw)
    rails = []
    for el in data.get("elements", []):
        if el.get("type") != "way" or "geometry" not in el:
            continue
        tags = el.get("tags", {})
        if tags.get("tunnel") == "yes":
            continue
        pts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        if len(pts) < 2:
            continue
        rails.append({"tags": tags, "pts_xy": pts})
    print(f"  OSM railways fetched: {len(rails)}", flush=True)
    return rails


# ── 지형 메시 생성 ───────────────────────────────────────────────────────────
def build_terrain_mesh(elev_grid, xs, ys, terrain_name="TerrainGrid",
                       terrain_mat=None, cell=30.0):
    """고도 그리드로 Blender 지형 메시를 생성한다."""
    ny, nx = elev_grid.shape
    mesh = bpy.data.meshes.new(terrain_name)
    obj = bpy.data.objects.new(terrain_name, mesh)
    bpy.context.collection.objects.link(obj)

    if terrain_mat is None:
        from seoul_arch_lib import make_mat
        terrain_mat = make_mat("TerrainGround", (0.42, 0.52, 0.34), 0.02, 0.86)
    mesh.materials.append(terrain_mat)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    verts = [[None] * nx for _ in range(ny)]
    for j in range(ny):
        for i in range(nx):
            z = float(elev_grid[j, i]) - BASE_ELEV
            verts[j][i] = bm.verts.new((xs[i], ys[j], z))

    for j in range(ny - 1):
        for i in range(nx - 1):
            try:
                f = bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
                f.material_index = 0
                for loop, uv in zip(f.loops, [(i / nx, j / ny), ((i + 1) / nx, j / ny),
                                                ((i + 1) / nx, (j + 1) / ny), (i / nx, (j + 1) / ny)]):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return obj


# ── 도로 메시 생성 ───────────────────────────────────────────────────────────
ROAD_WIDTHS = {
    "motorway": 14.0, "trunk": 11.0, "primary": 9.0, "secondary": 7.0,
    "tertiary": 5.5, "residential": 4.5, "service": 3.5, "living_street": 3.5,
}


def build_road_mesh(road_data, elev_grid, xs, ys, x_min, x_max, y_min, y_max,
                    obj_name="RoadMesh", road_mat=None):
    """도로 폴리라인들을 하나의 도로 메시로 생성 (고도 맵핑 포함)."""
    from seoul_arch_lib import clip_polyline_to_rect, resample_polyline_2d

    mesh = bpy.data.meshes.new(obj_name)
    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.collection.objects.link(obj)

    if road_mat is None:
        from seoul_arch_lib import make_mat
        road_mat = make_mat("RoadAsphalt", (0.22, 0.24, 0.28), 0.04, 0.78)
    mesh.materials.append(road_mat)

    bm = bmesh.new()

    for rd in road_data:
        hw = rd["highway"]
        half_w = ROAD_WIDTHS.get(hw, 4.0) * 0.5
        pieces = clip_polyline_to_rect(rd["pts_xy"], x_min, x_max, y_min, y_max)
        for piece in pieces:
            pts_2d = resample_polyline_2d(piece, max_step=12.0)
            if len(pts_2d) < 2:
                continue
            prev_l = prev_r = None
            for idx in range(len(pts_2d)):
                px, py = pts_2d[idx]
                z_asl = sample_elev_at(elev_grid, xs, ys, px, py)
                if z_asl is None:
                    z_asl = BASE_ELEV
                z = z_asl - BASE_ELEV + 0.35

                if idx < len(pts_2d) - 1:
                    dx = pts_2d[idx + 1][0] - px
                    dy = pts_2d[idx + 1][1] - py
                else:
                    dx = px - pts_2d[idx - 1][0]
                    dy = py - pts_2d[idx - 1][1]
                ln = math.hypot(dx, dy)
                if ln < 0.01:
                    continue
                nx_d, ny_d = -dy / ln, dx / ln

                vl = bm.verts.new((px + nx_d * half_w, py + ny_d * half_w, z))
                vr = bm.verts.new((px - nx_d * half_w, py - ny_d * half_w, z))

                if prev_l is not None and prev_r is not None:
                    try:
                        bm.faces.new((prev_l, vl, vr, prev_r))
                    except ValueError:
                        pass
                prev_l, prev_r = vl, vr

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return obj


def build_trail_mesh(trail_data, elev_grid, xs, ys, x_min, x_max, y_min, y_max,
                     obj_name="TrailMesh", trail_mat=None):
    """등산로/산책로 메시 생성."""
    from seoul_arch_lib import clip_polyline_to_rect, resample_polyline_2d

    mesh = bpy.data.meshes.new(obj_name)
    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.collection.objects.link(obj)

    if trail_mat is None:
        from seoul_arch_lib import make_mat
        trail_mat = make_mat("TrailDirt", (0.48, 0.42, 0.32), 0.02, 0.90)
    mesh.materials.append(trail_mat)

    bm = bmesh.new()

    for tr in trail_data:
        pieces = clip_polyline_to_rect(tr["pts_xy"], x_min, x_max, y_min, y_max)
        for piece in pieces:
            pts_2d = resample_polyline_2d(piece, max_step=10.0)
            if len(pts_2d) < 2:
                continue
            half_w = 1.2
            prev_l = prev_r = None
            for idx in range(len(pts_2d)):
                px, py = pts_2d[idx]
                z_asl = sample_elev_at(elev_grid, xs, ys, px, py)
                if z_asl is None:
                    z_asl = BASE_ELEV
                z = z_asl - BASE_ELEV + 0.25

                if idx < len(pts_2d) - 1:
                    dx = pts_2d[idx + 1][0] - px
                    dy = pts_2d[idx + 1][1] - py
                else:
                    dx = px - pts_2d[idx - 1][0]
                    dy = py - pts_2d[idx - 1][1]
                ln = math.hypot(dx, dy)
                if ln < 0.01:
                    continue
                nx_d, ny_d = -dy / ln, dx / ln

                vl = bm.verts.new((px + nx_d * half_w, py + ny_d * half_w, z))
                vr = bm.verts.new((px - nx_d * half_w, py - ny_d * half_w, z))

                if prev_l is not None and prev_r is not None:
                    try:
                        bm.faces.new((prev_l, vl, vr, prev_r))
                    except ValueError:
                        pass
                prev_l, prev_r = vl, vr

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return obj


# ── 건물 일괄 배치 ──────────────────────────────────────────────────────────
def build_all_buildings(buildings, elev_grid, xs, ys, palette, skip_names=None):
    """건물 목록을 배치하고 (BuildingMesh, RooftopMesh) 반환."""
    from seoul_arch_lib import pick_building_mat_index, add_extruded_building

    mesh_bldg = bpy.data.meshes.new("BuildingMesh")
    obj_bldg = bpy.data.objects.new("BuildingMesh", mesh_bldg)
    bpy.context.collection.objects.link(obj_bldg)
    for m in palette:
        mesh_bldg.materials.append(m)

    mesh_roof = bpy.data.meshes.new("RooftopMesh")
    obj_roof = bpy.data.objects.new("RooftopMesh", mesh_roof)
    bpy.context.collection.objects.link(obj_roof)
    from seoul_arch_lib import make_mat
    roof_mat = make_mat("RooftopEquipment", (0.52, 0.56, 0.62), 0.35, 0.60)
    mesh_roof.materials.append(roof_mat)

    bm_bldg = bmesh.new()
    bldg_uv = bm_bldg.loops.layers.uv.new("UVMap")
    bm_roof = bmesh.new()

    b_count = 0
    for bld in buildings:
        name = bld["name"]
        if skip_names and name in skip_names:
            continue
        cx_b, cy_b = bld["cx"], bld["cy"]
        z_asl = sample_elev_at(elev_grid, xs, ys, cx_b, cy_b)
        if z_asl is None:
            z_asl = BASE_ELEV
        cz = z_asl - BASE_ELEV

        mat_i = pick_building_mat_index(bld["tags"], bld["levels"], bld["h"], b_count, name)
        add_extruded_building(bm_bldg, bldg_uv, bm_roof, bld["pts_xy"],
                              cx_b, cy_b, cz, bld["h"], mat_i)
        b_count += 1

    bm_bldg.to_mesh(mesh_bldg)
    bm_bldg.free()
    mesh_bldg.update()

    bm_roof.to_mesh(mesh_roof)
    bm_roof.free()
    mesh_roof.update()

    print(f"  Buildings placed: {b_count}", flush=True)
    return obj_bldg, obj_roof


# ── 철도 배치 ────────────────────────────────────────────────────────────────
def build_railways(rail_data, elev_grid, xs, ys, x_min, x_max, y_min, y_max, rail_palette):
    """철도 궤적을 하나의 메시로 생성."""
    from seoul_arch_lib import clip_polyline_to_rect, resample_polyline_2d, add_railway_track

    mesh = bpy.data.meshes.new("RailwayMesh")
    obj = bpy.data.objects.new("RailwayMesh", mesh)
    bpy.context.collection.objects.link(obj)
    for m in rail_palette:
        mesh.materials.append(m)

    bm = bmesh.new()
    for rl in rail_data:
        pieces = clip_polyline_to_rect(rl["pts_xy"], x_min, x_max, y_min, y_max)
        for piece in pieces:
            pts_2d = resample_polyline_2d(piece, max_step=10.0)
            if len(pts_2d) < 2:
                continue
            pts_xyz = []
            for px, py in pts_2d:
                z_asl = sample_elev_at(elev_grid, xs, ys, px, py)
                if z_asl is None:
                    z_asl = BASE_ELEV
                pts_xyz.append((px, py, z_asl - BASE_ELEV + 0.15))
            is_surface = rl["tags"].get("tunnel") != "yes"
            add_railway_track(bm, pts_xyz, add_catenary=is_surface)

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return obj


# ── GLB 내보내기 ─────────────────────────────────────────────────────────────
def export_glb(filename):
    """MODELS_DIR에 GLB로 안전하게 내보내기 (.tmp.glb + os.replace)."""
    out_path = os.path.join(MODELS_DIR, filename)
    tmp_path = out_path + ".tmp.glb"
    bpy.ops.export_scene.gltf(
        filepath=tmp_path,
        export_format="GLB",
        export_apply=False,
    )
    os.replace(tmp_path, out_path)
    size_mb = os.path.getsize(out_path) / 1e6
    print(f"  EXPORTED {filename}: {size_mb:.2f} MB", flush=True)
    return out_path
