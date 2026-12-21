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

# Symmetric [-1060..1060] around landmark center (lat0, lon0) so GLB bbox center == (0, elev, 0)
OVERSEAS_CITIES = [
    ("paris-eiffel", 48.8584, 2.2945, -1060.0, 1060.0, -1060.0, 1060.0),
    ("london-bigben", 51.5007, -0.1246, -1060.0, 1060.0, -1060.0, 1060.0),
    ("tokyo-tower", 35.6586, 139.7454, -1060.0, 1060.0, -1060.0, 1060.0),
    ("sydney-opera", -33.8568, 151.2153, -1060.0, 1060.0, -1060.0, 1060.0),
    ("ny-liberty", 40.6892, -74.0445, -1060.0, 1060.0, -1060.0, 1060.0),
    ("rome-colosseum", 41.8902, 12.4922, -1060.0, 1060.0, -1060.0, 1060.0),
    ("agra-tajmahal", 27.1751, 78.0421, -1060.0, 1060.0, -1060.0, 1060.0),
    ("giza-pyramid", 29.9792, 31.1342, -1060.0, 1060.0, -1060.0, 1060.0),
    ("rio-christ", -22.9519, -43.2105, -1060.0, 1060.0, -1060.0, 1060.0),
]

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]


def http_req(url, data=None, retries=3, timeout=75):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:
            print(f"  HTTP retry {attempt+1} for {url[:64]}...: {e}", flush=True)
            time.sleep(3.0 * (attempt + 1))
    raise RuntimeError(f"Failed request {url}")


def fetch_osm_api_tiled(key, lon_min, lat_min, lon_max, lat_max, grid_n=4):
    """Fallback to official api.openstreetmap.org/api/0.6/map in NxN micro-tiles."""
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
            print(f"  Fetching OSM API {key} tile {idx}/{total} ...", flush=True)
            xb = http_req(url, retries=3, timeout=60)
            parse_osm_xml_to_elements(xb, nodes_dict, ways_dict, rels_dict)
            time.sleep(0.8)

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


def fetch_osm_overpass(key, lat0, lon0, x_min, x_max, y_min, y_max):
    safe_key = key.replace("-", "_")
    out_path = os.path.join(SCRATCH, f"osm_{safe_key}.json")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 15000:
        print(f"CACHED OSM {key}: {os.path.getsize(out_path)//1024} KB", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    lon_min = lon0 + (x_min - 280.0) / (111320.0 * cos_lat)
    lon_max = lon0 + (x_max + 280.0) / (111320.0 * cos_lat)
    lat_min = lat0 + (y_min - 280.0) / 111320.0
    lat_max = lat0 + (y_max + 280.0) / 111320.0
    bbox = f"{lat_min:.6f},{lon_min:.6f},{lat_max:.6f},{lon_max:.6f}"

    query = (
        f"[out:json][timeout:85][bbox:{bbox}];("
        'way["building"];'
        'way["highway"];'
        'way["natural"~"water|coastline|wood|sand|beach|scrub"];'
        'way["waterway"];'
        'way["water"];'
        'way["leisure"~"park|garden|pitch|recreation_ground"];'
        'way["landuse"~"grass|forest|meadow|recreation_ground|village_green"];'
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
            raw = http_req(ep, data=body, retries=2, timeout=95)
            txt = raw.decode("utf-8", errors="ignore").strip()
            if not txt.startswith("{"):
                raise RuntimeError(f"Non-JSON response: {txt[:120]}")
            data = json.loads(txt)
            if "elements" in data and len(data["elements"]) > 0:
                elements = data["elements"]
                break
        except Exception as e:
            print(f"  Endpoint {ep.split('/')[2]} failed: {e}", flush=True)
            time.sleep(2.0)

    if elements is None:
        print(f"Falling back to 4x4 OSM API /map for {key} ...", flush=True)
        elements = fetch_osm_api_tiled(key, lon_min, lat_min, lon_max, lat_max, grid_n=4)

    payload = {"elements": elements, "pois": []}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
    print(f"SAVED OSM {key}: {len(elements)} elements ({os.path.getsize(out_path)//1024} KB)", flush=True)
    time.sleep(1.5)


def fetch_city_elev(key, lat0, lon0, x_min, x_max, y_min, y_max):
    safe_key = key.replace("-", "_")
    out_path = os.path.join(SCRATCH, f"elev_{safe_key}.json")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 1000:
        print(f"CACHED ELEV {key}", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    nx, nz = 24, 24
    gx0, gx1 = x_min - 60.0, x_max + 60.0
    gy0, gy1 = y_min - 60.0, y_max + 60.0

    locs = []
    for j in range(nz):
        y = gy1 - (gy1 - gy0) * (j / (nz - 1))
        lat = lat0 + y / 111320.0
        for i in range(nx):
            x = gx0 + (gx1 - gx0) * (i / (nx - 1))
            lon = lon0 + x / (111320.0 * cos_lat)
            locs.append(f"{lat:.6f},{lon:.6f}")

    elevs = []
    for b in range(0, len(locs), 100):
        chunk = "|".join(locs[b : b + 100])
        url = f"https://api.opentopodata.org/v1/srtm30m?locations={chunk}"
        print(f"Fetching SRTM {key} batch {b//100+1}/6 ...", flush=True)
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
    os.makedirs(SCRATCH, exist_ok=True)
    for row in OVERSEAS_CITIES:
        fetch_osm_overpass(*row)
        fetch_city_elev(*row)
    print("ALL OVERSEAS FETCH COMPLETE!")
