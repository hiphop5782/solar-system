import json
import math
import os
import time
import urllib.request
import urllib.error
import xml.etree.ElementTree as ET

SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
UA = {"User-Agent": "SolarSystem3D/1.0"}

CITIES = [
    # key, lat0, lon0, x_min, x_max, y_min, y_max
    ("kr_busan_nampodong", 35.1045, 129.0415, -1350.0, 1750.0, -1300.0, 1650.0),
    ("kr_yeosu_expo", 34.7425, 127.7460, -1350.0, 1850.0, -1350.0, 1350.0),
    ("kr_chuncheon_lake", 37.8905, 127.7230, -1750.0, 1150.0, -1150.0, 1150.0),
    ("kr_andong_wolyeong", 36.5775, 128.7610, -1150.0, 1250.0, -1150.0, 1150.0),
]


def http_get(url, retries=3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=45) as resp:
                return resp.read()
        except Exception as e:
            print(f"  HTTP retry {attempt+1} for {url[:80]}...: {e}", flush=True)
            time.sleep(2.0 * (attempt + 1))
    raise RuntimeError(f"Failed GET {url}")


def parse_osm_xml_to_elements(xml_bytes, nodes_dict, ways_dict, rels_dict):
    root = ET.fromstring(xml_bytes)
    for el in root:
        if el.tag == "node":
            nid = int(el.attrib["id"])
            tags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
            nodes_dict[nid] = (float(el.attrib["lat"]), float(el.attrib["lon"]), tags)
        elif el.tag == "way":
            wid = int(el.attrib["id"])
            nds = [int(c.attrib["ref"]) for c in el if c.tag == "nd"]
            tags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
            ways_dict[wid] = (nds, tags)
        elif el.tag == "relation":
            rid = int(el.attrib["id"])
            members = [
                (c.attrib["type"], int(c.attrib["ref"]), c.attrib.get("role", ""))
                for c in el
                if c.tag == "member"
            ]
            tags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
            rels_dict[rid] = (members, tags)


def fetch_city_osm(key, lat0, lon0, x_min, x_max, y_min, y_max):
    out_path = os.path.join(SCRATCH, f"osm_{key}.json")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 50000:
        print(f"CACHED OSM {key}: {os.path.getsize(out_path)//1024} KB", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    # Add 250m buffer so perimeter water polygons & bridges close cleanly
    lon_min = lon0 + (x_min - 250.0) / (111320.0 * cos_lat)
    lon_max = lon0 + (x_max + 250.0) / (111320.0 * cos_lat)
    lat_min = lat0 + (y_min - 250.0) / 111320.0
    lat_max = lat0 + (y_max + 250.0) / 111320.0

    # Tile 2x2 cleanly to stay well under OSM API 50k node cap even in dense downtown Busan
    lon_mid = 0.5 * (lon_min + lon_max)
    lat_mid = 0.5 * (lat_min + lat_max)
    tiles = [
        (lon_min, lat_min, lon_mid + 0.0008, lat_mid + 0.0008),
        (lon_mid - 0.0008, lat_min, lon_max, lat_mid + 0.0008),
        (lon_min, lat_mid - 0.0008, lon_mid + 0.0008, lat_max),
        (lon_mid - 0.0008, lat_mid - 0.0008, lon_max, lat_max),
    ]

    nodes_dict, ways_dict, rels_dict = {}, {}, {}
    for ti, (w, s, e, n) in enumerate(tiles):
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w:.6f},{s:.6f},{e:.6f},{n:.6f}"
        print(f"Fetching OSM {key} tile {ti+1}/4 ...", flush=True)
        xb = http_get(url)
        parse_osm_xml_to_elements(xb, nodes_dict, ways_dict, rels_dict)
        time.sleep(1.1)

    elements = []
    # Named POIs from nodes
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


def fetch_city_elev(key, lat0, lon0, x_min, x_max, y_min, y_max):
    out_path = os.path.join(SCRATCH, f"elev_{key}.json")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 1000:
        print(f"CACHED ELEV {key}", flush=True)
        return

    cos_lat = math.cos(math.radians(lat0))
    nx, nz = 24, 24
    # Match slight margin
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
        raw = http_get(url)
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
    print(f"SAVED ELEV {key}: {len(elevs)} pts (min={min(elevs):.1f}m, max={max(elevs):.1f}m)", flush=True)


def inspect_city(key, lat0, lon0):
    osm = json.load(open(os.path.join(SCRATCH, f"osm_{key}.json"), encoding="utf-8"))
    cos_lat = math.cos(math.radians(lat0))
    def ll2xy(lat, lon):
        return (lon - lon0) * 111320.0 * cos_lat, (lat - lat0) * 111320.0
    named = []
    coast_n, water_n, river_n, bldg_n, bridge_n = 0, 0, 0, 0, 0
    for el in osm["elements"]:
        t = el.get("tags", {})
        if t.get("natural") == "coastline": coast_n += 1
        if t.get("natural") == "water" or t.get("waterway") == "riverbank": water_n += 1
        if t.get("waterway") in ("river", "stream"): river_n += 1
        if "building" in t: bldg_n += 1
        if t.get("bridge") == "yes": bridge_n += 1
        nm = t.get("name", "")
        if any(k in nm for k in ("타워", "용두산", "자갈치", "영도대교", "북항", "부산역", "오동도", "돌산", "거북선", "빅오", "Big", "케이블카", "소양강", "스카이워크", "춘천대교", "소양2교", "월영교", "안동댐", "민속")):
            pts = el.get("geometry") or ([el] if "lat" in el else [])
            if pts:
                xys = [ll2xy(p["lat"], p["lon"]) for p in pts]
                cx = sum(p[0] for p in xys) / len(xys)
                cy = sum(p[1] for p in xys) / len(xys)
                named.append((nm, el["type"], round(cx, 1), round(cy, 1)))
    print(f"SUMMARY {key}: bldgs={bldg_n} coast={coast_n} water={water_n} rivers={river_n} bridges={bridge_n}", flush=True)
    for it in sorted(set(named))[:24]:
        print("  POI:", it, flush=True)


if __name__ == "__main__":
    for spec in CITIES:
        key, lat0, lon0, x0, x1, y0, y1 = spec
        fetch_city_osm(key, lat0, lon0, x0, x1, y0, y1)
        fetch_city_elev(key, lat0, lon0, x0, x1, y0, y1)
        inspect_city(key, lat0, lon0)
