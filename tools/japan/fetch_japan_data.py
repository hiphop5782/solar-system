#!/usr/bin/env python3
"""Fetch real OpenStreetMap, GSI Japan DEM PNG tiles, and MLIT PLATEAU metadata for major Japanese cities.

Data sources:
  1. Geospatial Information Authority of Japan (国土地理院 / GSI) Elevation PNG Tiles:
       - dem5a_png (z=15, 5m airborne laser mesh) -> dem5b_png -> dem_png (z=14, 10m national DEM)
       - Fallback: opentopodata.org/v1/srtm30m if offshore or tile missing.
       Pure-Python PNG decoder via zlib + struct (zero external dependencies).
  2. OpenStreetMap Overpass mirrors / official api.openstreetmap.org/api/0.6/map tiled fallback:
       - Real building footprints, levels, heights, roads, bridges, railways, waterways, moats, coastlines, parks.
  3. MLIT Project PLATEAU Data Catalog (https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets):
       - Records municipal CityGML / 3D Tiles catalog entries per municipality code.
"""

from __future__ import annotations

import json
import math
import os
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOLS_SEOUL = REPO_ROOT / "tools" / "seoul"
if str(TOOLS_SEOUL) not in sys.path:
    sys.path.insert(0, str(TOOLS_SEOUL))

from fetch_stage2_kr_data import parse_osm_xml_to_elements

SCRATCH = Path(r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch")
OUT_META_PATH = Path(__file__).resolve().parent / "japan_plateau_catalog.json"
UA = {"User-Agent": "SolarSystem3D-JapanHistorySim/1.0"}

# (key, lat0, lon0, half_extent_m, muni_code, city_label)
JAPAN_CITIES = [
    ("jp_tokyo_asakusa", 35.7120, 139.8035, 1400.0, "13106", "Tokyo Taito/Sumida (Asakusa & Skytree)"),
    ("jp_tokyo_shibuya", 35.6595, 139.7006, 1060.0, "13113", "Tokyo Shibuya (Scramble & Sky)"),
    ("jp_yokohama_minato", 35.4545, 139.6375, 1250.0, "14100", "Yokohama (Minato Mirai & Akarenga)"),
    ("jp_kyoto_kiyomizu", 34.9968, 135.7785, 1200.0, "26100", "Kyoto (Kiyomizu-dera & Higashiyama)"),
    ("jp_osaka_castle", 34.6873, 135.5259, 1250.0, "27100", "Osaka (Osaka Castle & OBP)"),
    ("jp_hiroshima_peace", 34.3945, 132.4536, 1250.0, "34100", "Hiroshima (Peace Park, Genbaku Dome & Castle)"),
    ("jp_sapporo_odori", 43.0615, 141.3510, 1100.0, "01100", "Sapporo (Odori Park, Akarenga & Clock Tower)"),
]

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

_GSI_TILE_CACHE: dict[tuple[str, int, int, int], list[float] | None] = {}


def http_req(url: str, data: bytes | None = None, retries: int = 3, timeout: int = 60) -> bytes:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as exc:
            last_err = exc
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"HTTP failed ({url[:80]}): {last_err}")


def decode_png_rgb_256(png_bytes: bytes) -> list[tuple[int, int, int]] | None:
    """Minimal pure-Python decoder for GSI 256x256 8-bit RGB/RGBA elevation PNG tiles."""
    if not png_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return None
    pos = 8
    width = height = bit_depth = color_type = 0
    idat = bytearray()
    while pos + 8 <= len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        ctype = png_bytes[pos + 4 : pos + 8]
        chunk = png_bytes[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack(">IIBBBBB", chunk)
            if width != 256 or height != 256 or bit_depth != 8 or interlace != 0:
                return None
        elif ctype == b"IDAT":
            idat.extend(chunk)
        elif ctype == b"IEND":
            break
    if color_type == 2:
        bpp = 3
    elif color_type == 6:
        bpp = 4
    else:
        return None
    raw = zlib.decompress(bytes(idat))
    stride = width * bpp
    recon = bytearray(height * stride)
    in_idx = 0
    for y in range(height):
        filt = raw[in_idx]
        in_idx += 1
        row_off = y * stride
        prev_off = (y - 1) * stride
        for x in range(stride):
            v = raw[in_idx]
            in_idx += 1
            a = recon[row_off + x - bpp] if x >= bpp else 0
            b = recon[prev_off + x] if y > 0 else 0
            c = recon[prev_off + x - bpp] if (y > 0 and x >= bpp) else 0
            if filt == 0:
                r = v
            elif filt == 1:
                r = (v + a) & 0xFF
            elif filt == 2:
                r = (v + b) & 0xFF
            elif filt == 3:
                r = (v + ((a + b) >> 1)) & 0xFF
            elif filt == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                r = (v + pr) & 0xFF
            else:
                return None
            recon[row_off + x] = r

    pixels: list[tuple[int, int, int]] = []
    if bpp == 3:
        for i in range(0, len(recon), 3):
            pixels.append((recon[i], recon[i + 1], recon[i + 2]))
    else:
        for i in range(0, len(recon), 4):
            pixels.append((recon[i], recon[i + 1], recon[i + 2]))
    return pixels


def gsi_decode_tile_elevations(layer: str, z: int, tx: int, ty: int) -> list[float] | None:
    ck = (layer, z, tx, ty)
    if ck in _GSI_TILE_CACHE:
        return _GSI_TILE_CACHE[ck]
    url = f"https://cyberjapandata.gsi.go.jp/xyz/{layer}/{z}/{tx}/{ty}.png"
    try:
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = resp.read()
    except Exception:
        _GSI_TILE_CACHE[ck] = None
        return None
    pixels = decode_png_rgb_256(data)
    if not pixels:
        _GSI_TILE_CACHE[ck] = None
        return None
    vals: list[float] = []
    for r, g, b in pixels:
        if r == 128 and g == 0 and b == 0:
            vals.append(float("nan"))
        else:
            x = (r << 16) + (g << 8) + b
            h = x * 0.01 if x < (1 << 23) else (x - (1 << 24)) * 0.01
            vals.append(h)
    _GSI_TILE_CACHE[ck] = vals
    return vals


def latlon_to_tile_px(lat: float, lon: float, z: int) -> tuple[int, int, int, int]:
    n = 1 << z
    xf = ((lon + 180.0) / 360.0) * n
    lat_r = math.radians(lat)
    yf = (1.0 - math.asinh(math.tan(lat_r)) / math.pi) * 0.5 * n
    tx = int(math.floor(xf))
    ty = int(math.floor(yf))
    px = min(255, max(0, int((xf - tx) * 256.0)))
    py = min(255, max(0, int((yf - ty) * 256.0)))
    return tx, ty, px, py


def sample_gsi_elevation(lat: float, lon: float) -> tuple[float | None, str]:
    for layer, z in (("dem5a_png", 15), ("dem5b_png", 15), ("dem_png", 14)):
        tx, ty, px, py = latlon_to_tile_px(lat, lon, z)
        vals = gsi_decode_tile_elevations(layer, z, tx, ty)
        if vals is None:
            continue
        h = vals[py * 256 + px]
        if not math.isnan(h):
            return h, f"GSI:{layer}@z{z}"
    return None, "missing"


def fetch_city_elev_gsi(key: str, lat0: float, lon0: float, half_ext: float) -> None:
    out_path = SCRATCH / f"elev_{key}.json"
    if out_path.exists() and out_path.stat().st_size > 1500:
        print(f"CACHED ELEV {key}", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    nx = nz = 32
    gx0, gx1 = -half_ext - 80.0, half_ext + 80.0
    gy0, gy1 = -half_ext - 80.0, half_ext + 80.0

    elevs: list[float] = []
    missing_pts: list[tuple[int, float, float]] = []
    src_counts: dict[str, int] = {}

    for j in range(nz):
        y = gy1 - (gy1 - gy0) * (j / (nz - 1))
        lat = lat0 + y / 111320.0
        for i in range(nx):
            x = gx0 + (gx1 - gx0) * (i / (nx - 1))
            lon = lon0 + x / (111320.0 * cos_lat)
            h, src = sample_gsi_elevation(lat, lon)
            src_counts[src] = src_counts.get(src, 0) + 1
            if h is None:
                missing_pts.append((len(elevs), lat, lon))
                elevs.append(0.0)
            else:
                elevs.append(round(h, 3))

    if missing_pts:
        # Query OpenTopoData SRTM30m only for points where GSI tile has no coverage (e.g. open bay water -> 0m)
        for b in range(0, len(missing_pts), 100):
            chunk = missing_pts[b : b + 100]
            locs = "|".join(f"{lat:.6f},{lon:.6f}" for _, lat, lon in chunk)
            try:
                raw = http_req(f"https://api.opentopodata.org/v1/srtm30m?locations={locs}", retries=2, timeout=30)
                res = json.loads(raw.decode("utf-8")).get("results", [])
                for (idx_e, _, _), r in zip(chunk, res):
                    ev = r.get("elevation")
                    if ev is not None:
                        elevs[idx_e] = round(float(ev), 3)
            except Exception:
                pass
            time.sleep(1.05)

    payload = {
        "lat0": lat0,
        "lon0": lon0,
        "x_min": gx0,
        "x_max": gx1,
        "y_min": gy0,
        "y_max": gy1,
        "nx": nx,
        "nz": nz,
        "sources": src_counts,
        "elevations": elevs,
    }
    out_path.write_text(json.dumps(payload), encoding="utf-8")
    print(
        f"SAVED GSI ELEV {key}: {nx}x{nz} min={min(elevs):.1f}m max={max(elevs):.1f}m center={elevs[(nz//2)*nx + nx//2]:.1f}m srcs={src_counts}",
        flush=True,
    )


def fetch_osm_api_tiled(key: str, lon_min: float, lat_min: float, lon_max: float, lat_max: float, grid_n: int = 4) -> list[dict]:
    nodes_dict, ways_dict, rels_dict = {}, {}, {}
    total = grid_n * grid_n
    for gy in range(grid_n):
        s = lat_min + (lat_max - lat_min) * (gy / grid_n) - 0.0004
        n = lat_min + (lat_max - lat_min) * ((gy + 1) / grid_n) + 0.0004
        for gx in range(grid_n):
            w = lon_min + (lon_max - lon_min) * (gx / grid_n) - 0.0005
            e = lon_min + (lon_max - lon_min) * ((gx + 1) / grid_n) + 0.0005
            idx = gy * grid_n + gx + 1
            url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w:.6f},{s:.6f},{e:.6f},{n:.6f}"
            print(f"  OSM API tile {key} {idx}/{total} ...", flush=True)
            xb = http_req(url, retries=3, timeout=60)
            parse_osm_xml_to_elements(xb, nodes_dict, ways_dict, rels_dict)
            time.sleep(0.6)

    elements = []
    for wid, (nds, tags) in ways_dict.items():
        if not tags:
            continue
        geom = [{"lat": nodes_dict[r][0], "lon": nodes_dict[r][1]} for r in nds if r in nodes_dict]
        if len(geom) >= 2:
            elements.append({"type": "way", "id": wid, "tags": tags, "geometry": geom})
    for rid, (members, tags) in rels_dict.items():
        if not tags:
            continue
        mem_out = []
        for mt, mr, role in members:
            if mt == "way" and mr in ways_dict:
                nds, _ = ways_dict[mr]
                geom = [{"lat": nodes_dict[r][0], "lon": nodes_dict[r][1]} for r in nds if r in nodes_dict]
                if len(geom) >= 2:
                    mem_out.append({"type": "way", "ref": mr, "role": role, "geometry": geom})
        if mem_out:
            elements.append({"type": "relation", "id": rid, "tags": tags, "members": mem_out})
    return elements


def fetch_osm_city(key: str, lat0: float, lon0: float, half_ext: float) -> None:
    out_path = SCRATCH / f"osm_{key}.json"
    if out_path.exists() and out_path.stat().st_size > 25000:
        print(f"CACHED OSM {key}: {out_path.stat().st_size // 1024} KB", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    pad = 280.0
    lon_min = lon0 - (half_ext + pad) / (111320.0 * cos_lat)
    lon_max = lon0 + (half_ext + pad) / (111320.0 * cos_lat)
    lat_min = lat0 - (half_ext + pad) / 111320.0
    lat_max = lat0 + (half_ext + pad) / 111320.0
    bbox = f"{lat_min:.6f},{lon_min:.6f},{lat_max:.6f},{lon_max:.6f}"

    query = (
        f"[out:json][timeout:85][bbox:{bbox}];("
        'way["building"];'
        'way["building:part"];'
        'way["highway"];'
        'way["railway"];'
        'way["natural"~"water|coastline|wood|sand|beach|scrub"];'
        'way["waterway"];'
        'way["water"];'
        'way["leisure"~"park|garden|pitch|recreation_ground"];'
        'way["landuse"~"grass|forest|meadow|recreation_ground|village_green|port|commercial|industrial|residential"];'
        'way["man_made"~"bridge|pier|breakwater"];'
        'way["bridge"];'
        'way["historic"~"castle|citywalls|monument|memorial|temple|shrine"];'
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
            raw = http_req(ep, data=body, retries=2, timeout=85)
            txt = raw.decode("utf-8", errors="ignore").strip()
            if not txt.startswith("{"):
                raise RuntimeError(f"Non-JSON: {txt[:100]}")
            data = json.loads(txt)
            if data.get("elements"):
                elements = data["elements"]
                break
        except Exception as exc:
            print(f"  {ep.split('/')[2]} failed: {exc}", flush=True)
            time.sleep(1.5)

    if elements is None:
        print(f"Fallback to 4x4 OSM API /map for {key} ...", flush=True)
        elements = fetch_osm_api_tiled(key, lon_min, lat_min, lon_max, lat_max, grid_n=4)

    out_path.write_text(json.dumps({"elements": elements, "pois": []}, ensure_ascii=False), encoding="utf-8")
    print(f"SAVED OSM {key}: {len(elements)} elements ({out_path.stat().st_size // 1024} KB)", flush=True)
    time.sleep(1.0)


def fetch_plateau_catalog_summary() -> None:
    if OUT_META_PATH.exists() and OUT_META_PATH.stat().st_size > 1000:
        return
    try:
        raw = http_req("https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets", retries=2, timeout=25)
        payload = json.loads(raw.decode("utf-8"))
        datasets = payload.get("datasets", payload if isinstance(payload, list) else [])
        wanted = {muni: [] for _, _, _, _, muni, _ in JAPAN_CITIES}
        for ds in datasets:
            cc = str(ds.get("city_code") or ds.get("ward_code") or "")
            # Also match 5-digit prefectural/city code prefix for Kyoto (26100->26105), Osaka (27100->27102/27140), Hiroshima (34100->34101), Sapporo (01100->01101)
            pref = cc[:3]
            for target_cc in list(wanted.keys()):
                if cc == target_cc or (target_cc.endswith("00") and cc.startswith(target_cc[:3]) and target_cc in ("26100", "27100", "34100", "01100", "14100")):
                    if len(wanted[target_cc]) < 6:
                        wanted[target_cc].append(
                            {
                                "id": ds.get("id"),
                                "name": ds.get("name"),
                                "ward": ds.get("ward"),
                                "ward_code": ds.get("ward_code"),
                                "city": ds.get("city"),
                                "city_code": ds.get("city_code"),
                                "type_en": ds.get("type_en"),
                            }
                        )
        OUT_META_PATH.write_text(json.dumps(wanted, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"SAVED PLATEAU catalog summary -> {OUT_META_PATH}", flush=True)
    except Exception as exc:
        print(f"PLATEAU catalog lookup skipped: {exc}", flush=True)


def main() -> int:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))

    fetch_plateau_catalog_summary()
    for key, lat0, lon0, half_ext, muni_code, label in JAPAN_CITIES:
        if only and key not in only:
            continue
        print(f"=== {label} ({key}, muni={muni_code}) ===", flush=True)
        fetch_city_elev_gsi(key, lat0, lon0, half_ext)
        fetch_osm_city(key, lat0, lon0, half_ext)
    print("ALL JAPAN DATA FETCH COMPLETE!", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
