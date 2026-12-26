#!/usr/bin/env python3
"""Fetch real DEM elevations and OSM footprints for Global + Japan Wave 2 cities,
plus extended Paris & London metropolitan surrounds.

Usage:
  python tools/world/fetch_world_cities.py [--only dubai-burj,sg-marina-bay,...] [--pack-surrounds]
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOLS_SEOUL = REPO_ROOT / "tools" / "seoul"
TOOLS_JAPAN = REPO_ROOT / "tools" / "japan"
for p in (str(TOOLS_SEOUL), str(TOOLS_JAPAN)):
    if p not in sys.path:
        sys.path.insert(0, p)

from fetch_japan_data import (  # noqa: E402
    decode_png_rgb_256,
    fetch_city_elev_gsi as fetch_gsi_elev,
    fetch_osm_city as fetch_jp_osm,
    http_req,
)
from fetch_overseas_data import (  # noqa: E402
    OVERPASS_ENDPOINTS,
    fetch_osm_api_tiled,
)

SCRATCH = Path(r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch")

# (key, lat0, lon0, half_ext_m, kind, city_label)
WORLD_WAVE2 = [
    ("dubai-burj", 25.1972, 55.2744, 1300.0, "world", "Dubai Downtown · Burj Khalifa"),
    ("sg-marina-bay", 1.2838, 103.8607, 1350.0, "world", "Singapore Marina Bay"),
    ("hk-victoria-harbour", 22.2880, 114.1640, 1500.0, "world", "Hong Kong Victoria Harbour"),
    ("tw-taipei-101", 25.0339, 121.5645, 1300.0, "world", "Taipei 101 · Xinyi"),
    ("es-sagrada-familia", 41.4036, 2.1744, 1150.0, "world", "Barcelona Sagrada Familia · Eixample"),
    ("us-golden-gate", 37.8199, -122.4783, 1800.0, "world", "San Francisco Golden Gate"),
    ("jp_tokyo_shinjuku", 35.6896, 139.6960, 1250.0, "japan", "Tokyo Shinjuku · TMG & Station"),
    ("jp_himeji_castle", 34.8394, 134.6939, 1200.0, "japan", "Himeji Castle White Heron"),
    ("jp_nara_todaiji", 34.6890, 135.8398, 1250.0, "japan", "Nara Todai-ji & Park"),
]

# Extended surrounds for existing Paris & London dioramas
SURROUND_EXTRAS = [
    ("paris-wide", 48.8584, 2.2945, 2950.0, "Paris Wider Basin (Eiffel - Louvre - Notre-Dame - Arc de Triomphe)"),
    ("london-wide", 51.5007, -0.1246, 3550.0, "London Wider Thames (Westminster - Shard - St. Paul's - Tower Bridge)"),
]

_TERRARIUM_CACHE: dict[tuple[int, int, int], list[tuple[int, int, int]] | None] = {}


def fetch_terrarium_elev(key: str, lat0: float, lon0: float, half_ext: float, n_grid: int = 32):
    safe_key = key.replace("-", "_")
    out_path = SCRATCH / f"elev_{safe_key}.json"
    if out_path.exists() and out_path.stat().st_size > 1200:
        print(f"CACHED ELEV {key}", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    gx0, gx1 = -half_ext - 80.0, half_ext + 80.0
    gy0, gy1 = -half_ext - 80.0, half_ext + 80.0
    z = 13

    def latlon_to_tile_px(lat: float, lon: float):
        n = 2**z
        lat_r = math.radians(max(-85.0, min(85.0, lat)))
        tx_f = (lon + 180.0) / 360.0 * n
        ty_f = (1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n
        tx, ty = int(tx_f), int(ty_f)
        px = min(255, max(0, int((tx_f - tx) * 256)))
        py = min(255, max(0, int((ty_f - ty) * 256)))
        return tx, ty, px, py

    elevs = []
    for j in range(n_grid):
        y = gy1 - (gy1 - gy0) * (j / (n_grid - 1))
        lat = lat0 + y / 111320.0
        for i in range(n_grid):
            x = gx0 + (gx1 - gx0) * (i / (n_grid - 1))
            lon = lon0 + x / (111320.0 * cos_lat)
            tx, ty, px, py = latlon_to_tile_px(lat, lon)
            ck = (z, tx, ty)
            if ck not in _TERRARIUM_CACHE:
                url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png"
                try:
                    raw = http_req(url, retries=2, timeout=30)
                    _TERRARIUM_CACHE[ck] = decode_png_rgb_256(raw)
                except Exception:
                    _TERRARIUM_CACHE[ck] = None
            pixels = _TERRARIUM_CACHE[ck]
            if pixels:
                r, g, b = pixels[py * 256 + px]
                h = (r * 256.0 + g + b / 256.0) - 32768.0
                if h < -120.0 or h > 8900.0:
                    h = 0.0
            else:
                h = 0.0
            elevs.append(round(h, 2))

    payload = {
        "lat0": lat0,
        "lon0": lon0,
        "x_min": gx0,
        "x_max": gx1,
        "y_min": gy0,
        "y_max": gy1,
        "nx": n_grid,
        "nz": n_grid,
        "elevations": elevs,
        "source": f"AWS Terrarium DEM z={z}",
    }
    out_path.write_text(json.dumps(payload), encoding="utf-8")
    c_val = elevs[(n_grid // 2) * n_grid + n_grid // 2]
    print(f"SAVED ELEV {key}: min={min(elevs):.1f}m max={max(elevs):.1f}m center={c_val:.1f}m", flush=True)


def fetch_osm_world(key: str, lat0: float, lon0: float, half_ext: float, roads_and_major_only: bool = False):
    safe_key = key.replace("-", "_")
    out_path = SCRATCH / f"osm_{safe_key}.json"
    if out_path.exists() and out_path.stat().st_size > 20000:
        print(f"CACHED OSM {key}: {out_path.stat().st_size // 1024} KB", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    pad = 240.0
    lon_min = lon0 - (half_ext + pad) / (111320.0 * cos_lat)
    lon_max = lon0 + (half_ext + pad) / (111320.0 * cos_lat)
    lat_min = lat0 - (half_ext + pad) / 111320.0
    lat_max = lat0 + (half_ext + pad) / 111320.0
    bbox = f"{lat_min:.6f},{lon_min:.6f},{lat_max:.6f},{lon_max:.6f}"

    if roads_and_major_only:
        query = (
            f"[out:json][timeout:110][bbox:{bbox}];("
            'way["building"];'
            'way["highway"~"motorway|trunk|primary|secondary|bridge"];'
            'way["natural"~"water|coastline|wood"];'
            'way["waterway"~"river|riverbank|canal"];'
            'way["water"];'
            'way["leisure"="park"];'
            'relation["building"];'
            'relation["waterway"="riverbank"];'
            'relation["natural"="water"];'
            ");out geom;"
        )
    else:
        query = (
            f"[out:json][timeout:110][bbox:{bbox}];("
            'way["building"];'
            'way["highway"];'
            'way["railway"~"rail|light_rail|monorail|subway|station"];'
            'way["natural"~"water|coastline|wood|sand|beach|scrub"];'
            'way["waterway"];'
            'way["water"];'
            'way["leisure"~"park|garden|pitch|recreation_ground"];'
            'way["landuse"~"grass|forest|meadow|recreation_ground"];'
            'way["man_made"~"bridge|pier|breakwater"];'
            'way["bridge"];'
            'relation["natural"="water"];'
            'relation["waterway"="riverbank"];'
            'relation["water"];'
            'relation["building"];'
            'relation["leisure"~"park|garden"];'
            ");out geom;"
        )
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")

    elements = None
    for ep in OVERPASS_ENDPOINTS:
        try:
            print(f"Fetching Overpass {key} via {ep.split('/')[2]} ...", flush=True)
            raw = http_req(ep, data=body, retries=2, timeout=115)
            txt = raw.decode("utf-8", errors="ignore").strip()
            if not txt.startswith("{"):
                raise RuntimeError(f"Non-JSON: {txt[:120]}")
            data = json.loads(txt)
            if "elements" in data and len(data["elements"]) > 0:
                elements = data["elements"]
                break
        except Exception as exc:
            print(f"  Endpoint {ep.split('/')[2]} failed: {exc}", flush=True)
            time.sleep(2.5)

    if elements is None and not roads_and_major_only:
        print(f"Falling back to 4x4 OSM API /map for {key} ...", flush=True)
        elements = fetch_osm_api_tiled(key, lon_min, lat_min, lon_max, lat_max, grid_n=4)

    if elements is None:
        raise RuntimeError(f"Failed all OSM sources for {key}")

    out_path.write_text(json.dumps({"elements": elements, "pois": []}, ensure_ascii=False), encoding="utf-8")
    print(f"SAVED OSM {key}: {len(elements)} elements ({out_path.stat().st_size // 1024} KB)", flush=True)
    time.sleep(1.5)


def pack_surround_js(key: str, out_js_name: str, export_prefix: str, lat0: float, lon0: float, half_ext: float, inner_box_half: float = 1040.0):
    """Pack wide OSM buildings outside inner GLB square + river centerline strips into compact JS."""
    safe_key = key.replace("-", "_")
    osm_path = SCRATCH / f"osm_{safe_key}.json"
    if not osm_path.exists():
        print(f"SKIP pack {key}: missing {osm_path}", flush=True)
        return
    data = json.loads(osm_path.read_text(encoding="utf-8"))
    cos_lat = math.cos(math.radians(lat0))

    def to_xz(lat: float, lon: float):
        # Three.js local: x east (+), z south (+ = -(lat - lat0))
        return (lon - lon0) * 111320.0 * cos_lat, -(lat - lat0) * 111320.0

    # [cx, cz, w, d, rot_cdeg, h_m, is_glass]
    bldgs = []
    # Parks polygons / simple disks or water river ribbons
    parks = []
    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        geom = el.get("geometry")
        if not geom and el.get("type") == "relation":
            outer = next((m.get("geometry") for m in el.get("members", []) if m.get("role") in ("outer", "") and m.get("geometry")), None)
            geom = outer
        if not geom or len(geom) < 3:
            continue
        pts = [to_xz(p["lat"], p["lon"]) for p in geom]
        xs = [p[0] for p in pts]
        zs = [p[1] for p in pts]
        min_x, max_x = min(xs), max(xs)
        min_z, max_z = min(zs), max(zs)
        cx = 0.5 * (min_x + max_x)
        cz = 0.5 * (min_z + max_z)
        if abs(cx) > half_ext or abs(cz) > half_ext:
            continue

        if "building" in tags:
            # Skip strictly inside inner GLB box where full 3D GLB geometry already lives
            if abs(cx) < inner_box_half and abs(cz) < inner_box_half:
                continue
            w = max(4.0, min(95.0, max_x - min_x))
            d = max(4.0, min(95.0, max_z - min_z))
            if w * d > 7500:
                continue
            # Estimate orientation from longest edge
            p0, p1 = pts[0], pts[1]
            ang = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
            lvls_raw = tags.get("building:levels") or "5"
            try:
                lvls = max(2.0, min(65.0, float(str(lvls_raw).split(";")[0].split("-")[0])))
            except Exception:
                lvls = 5.0
            h_raw = tags.get("height")
            if h_raw:
                try:
                    h = float(str(h_raw).replace("m", "").strip().split()[0])
                except Exception:
                    h = lvls * 3.4
            else:
                h = lvls * 3.4
            h = max(6.0, min(315.0, h))
            is_glass = 1 if (h >= 38.0 or tags.get("building") in ("office", "commercial", "skyscraper")) else 0
            bldgs.append([
                round(cx, 1), round(cz, 1),
                round(w, 1), round(d, 1),
                int(round(math.degrees(ang))),
                round(h, 1),
                is_glass,
            ])
        elif tags.get("leisure") == "park":
            if abs(cx) < inner_box_half - 80 and abs(cz) < inner_box_half - 80:
                continue
            w = max(20.0, min(900.0, max_x - min_x))
            d = max(20.0, min(900.0, max_z - min_z))
            if w >= 40 and d >= 40:
                parks.append([round(cx, 1), round(cz, 1), round(w, 1), round(d, 1)])

    # Cap evenly prioritizing taller/larger buildings so landmark skylines (Shard, Defense, skyscrapers) are always kept!
    if len(bldgs) > 4800:
        bldgs.sort(key=lambda b: -(b[5] * 3.0 + b[2] * 0.1 + b[3] * 0.1))
        bldgs = bldgs[:4800]

    # Flatten compact integer/fixed-1d arrays
    flat_b = []
    for b in bldgs:
        flat_b.extend(b)
    flat_p = []
    for p in parks[:140]:
        flat_p.extend(p)

    out_path = REPO_ROOT / "src" / "data" / out_js_name
    out_path.write_text(
        f"// Auto-generated wider city surround for {key} (coords = Three.js local m)\n"
        f"// Stride 7: [cx, cz, w, d, rotDeg, h, isGlass]\n"
        f"export const {export_prefix}_BLDGS = {json.dumps(flat_b, separators=(',', ':'))};\n"
        f"// Stride 4: [cx, cz, w, d]\n"
        f"export const {export_prefix}_PARKS = {json.dumps(flat_p, separators=(',', ':'))};\n",
        encoding="utf-8",
    )
    print(f"PACKED {out_path.name}: {len(bldgs)} bldgs, {len(parks[:140])} parks ({out_path.stat().st_size // 1024} KB)", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="", help="Comma-separated keys")
    parser.add_argument("--skip-surrounds", action="store_true")
    parser.add_argument("--pack-only", action="store_true")
    args = parser.parse_args()
    wanted = {k.strip() for k in args.only.split(",") if k.strip()} if args.only else None

    os.makedirs(SCRATCH, exist_ok=True)
    if not args.pack_only:
        if not args.skip_surrounds:
            for key, lat0, lon0, half_ext, _ in SURROUND_EXTRAS:
                if wanted and key not in wanted:
                    continue
                fetch_osm_world(key, lat0, lon0, half_ext, roads_and_major_only=True)
        for key, lat0, lon0, half_ext, kind, _ in WORLD_WAVE2:
            if wanted and key not in wanted:
                continue
            if kind == "japan":
                fetch_jp_osm(key, lat0, lon0, half_ext)
                fetch_gsi_elev(key, lat0, lon0, half_ext)
            else:
                fetch_osm_world(key, lat0, lon0, half_ext, roads_and_major_only=False)
                fetch_terrarium_elev(key, lat0, lon0, half_ext)

    if not args.skip_surrounds:
        if not wanted or "paris-wide" in wanted:
            pack_surround_js("paris-wide", "paris-surround.js", "PARIS", 48.8584, 2.2945, 2950.0)
        if not wanted or "london-wide" in wanted:
            pack_surround_js("london-wide", "london-surround.js", "LONDON", 51.5007, -0.1246, 3550.0)
    print("WORLD FETCH COMPLETE!", flush=True)


if __name__ == "__main__":
    main()
