import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from fetch_stage2_kr_data import parse_osm_xml_to_elements

SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
UA = {"User-Agent": "SolarSystem3D/1.0"}

TRAD_SITES = [
    # key, lat0, lon0, x_min, x_max, y_min, y_max
    ("kr_gyeongju_bulguksa", 35.7899, 129.3321, -850.0, 850.0, -850.0, 850.0),
    ("kr_andong_hahoe", 36.5390, 128.5180, -1060.0, 1060.0, -1060.0, 1060.0),
    ("kr_hapcheon_haeinsa", 35.8013, 128.0981, -850.0, 850.0, -850.0, 850.0),
    ("kr_buyeo_gungnamji", 36.2795, 126.9110, -1400.0, 1400.0, -1400.0, 1400.0),
]

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]


def http_req(url, data=None, retries=3, timeout=75):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:
            print(f"  HTTP retry {attempt+1} for {url[:64]}...: {e}", flush=True)
            time.sleep(2.5 * (attempt + 1))
    raise RuntimeError(f"Failed request {url}")


def fetch_osm(key, lat0, lon0, x_min, x_max, y_min, y_max):
    out_path = os.path.join(SCRATCH, f"osm_{key}.json")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 10000:
        print(f"CACHED OSM {key}: {os.path.getsize(out_path)//1024} KB", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    lon_min = lon0 + (x_min - 220.0) / (111320.0 * cos_lat)
    lon_max = lon0 + (x_max + 220.0) / (111320.0 * cos_lat)
    lat_min = lat0 + (y_min - 220.0) / 111320.0
    lat_max = lat0 + (y_max + 220.0) / 111320.0

    # Use official OSM /api/0.6/map in 2x2 tiles (keeps all POIs, walls, shrines, trees cleanly under node limit)
    lon_mid = 0.5 * (lon_min + lon_max)
    lat_mid = 0.5 * (lat_min + lat_max)
    tiles = [
        (lon_min, lat_min, lon_mid + 0.0005, lat_mid + 0.0005),
        (lon_mid - 0.0005, lat_min, lon_max, lat_mid + 0.0005),
        (lon_min, lat_mid - 0.0005, lon_mid + 0.0005, lat_max),
        (lon_mid - 0.0005, lat_mid - 0.0005, lon_max, lat_max),
    ]
    nodes_dict, ways_dict, rels_dict = {}, {}, {}
    for ti, (w, s, e, n) in enumerate(tiles):
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w:.6f},{s:.6f},{e:.6f},{n:.6f}"
        print(f"Fetching OSM {key} tile {ti+1}/4 ...", flush=True)
        xb = http_req(url, retries=3, timeout=60)
        parse_osm_xml_to_elements(xb, nodes_dict, ways_dict, rels_dict)
        time.sleep(0.9)

    elements = []
    for nid, (lat, lon, tags) in nodes_dict.items():
        if tags:
            elements.append({"type": "node", "id": nid, "lat": lat, "lon": lon, "tags": tags})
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

    payload = {"elements": elements, "pois": []}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
    print(f"SAVED OSM {key}: {len(elements)} elements ({os.path.getsize(out_path)//1024} KB)", flush=True)


def fetch_elev(key, lat0, lon0, x_min, x_max, y_min, y_max):
    out_path = os.path.join(SCRATCH, f"elev_{key}.json")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 1000:
        print(f"CACHED ELEV {key}", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    nx, nz = 28, 28
    gx0, gx1 = x_min - 50.0, x_max + 50.0
    gy0, gy1 = y_min - 50.0, y_max + 50.0

    locs = []
    for j in range(nz):
        y = gy1 - (gy1 - gy0) * (j / (nz - 1))
        lat = lat0 + y / 111320.0
        for i in range(nx):
            x = gx0 + (gx1 - gx0) * (i / (nx - 1))
            lon = lon0 + x / (111320.0 * cos_lat)
            locs.append(f"{lat:.6f},{lon:.6f}")

    elevs = []
    total_b = math.ceil(len(locs) / 100)
    for b in range(0, len(locs), 100):
        chunk = "|".join(locs[b : b + 100])
        url = f"https://api.opentopodata.org/v1/srtm30m?locations={chunk}"
        print(f"Fetching SRTM {key} batch {b//100+1}/{total_b} ...", flush=True)
        raw = http_req(url, retries=4, timeout=45)
        res = json.loads(raw.decode("utf-8"))
        for r in res.get("results", []):
            ev = r.get("elevation")
            elevs.append(float(ev) if ev is not None else 0.0)
        time.sleep(1.15)

    payload = {
        "lat0": lat0,
        "lon0": lon0,
        "x_min": gx0,
        "x_max": gx1,
        "y_min": gy0,
        "y_max": gy1,
        "nx": nx,
        "nz": nz,
        "elevations": elevs,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f)
    print(f"SAVED ELEV {key}: min={min(elevs):.1f}m max={max(elevs):.1f}m center={elevs[(nz//2)*nx + nx//2]:.1f}m", flush=True)


if __name__ == "__main__":
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument("--only", default="")
    args = p.parse_args()
    wanted = {x.strip() for x in args.only.split(",") if x.strip()} if args.only else None
    os.makedirs(SCRATCH, exist_ok=True)
    for row in TRAD_SITES:
        if wanted and row[0] not in wanted:
            continue
        fetch_osm(*row)
        fetch_elev(*row)
    print("TRADITIONAL SITES FETCH COMPLETE!")
