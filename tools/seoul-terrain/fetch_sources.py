"""서울 바탕 지형에 쓸 원본 자료를 받아 캐시 폴더에 저장.

- 고도: AWS Open Data 'Terrain Tiles' (terrarium PNG, z12 ≈ 30m)
- 물·숲: OpenStreetMap (Overpass API)

사용: python fetch_sources.py <cache_dir>
"""
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

from common import BOX_LATLON, ZOOM

UA = {"User-Agent": "solar-system-terrain-builder/1.0"}


def get(url, data=None, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except Exception as exc:  # noqa: BLE001
            print(f"  retry {k + 1}: {exc}", flush=True)
            time.sleep(4 * (k + 1))
    raise RuntimeError(url)


def tile_xy(lat, lon, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def main(cache):
    os.makedirs(os.path.join(cache, "tiles"), exist_ok=True)
    s, w, n, e = BOX_LATLON
    x0, y0 = tile_xy(n, w, ZOOM)
    x1, y1 = tile_xy(s, e, ZOOM)
    for ty in range(int(y0), int(y1) + 1):
        for tx in range(int(x0), int(x1) + 1):
            p = os.path.join(cache, "tiles", f"{ZOOM}_{tx}_{ty}.png")
            if os.path.exists(p):
                continue
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{tx}/{ty}.png"
            print("tile", tx, ty, flush=True)
            open(p, "wb").write(get(url))

    bbox = f"{s},{w},{n},{e}"
    queries = {
        "water": f"""[out:json][timeout:300];
(
  way["natural"="water"]({bbox});
  relation["natural"="water"]({bbox});
  way["waterway"="riverbank"]({bbox});
  relation["waterway"="riverbank"]({bbox});
);
out geom;""",
        "green": f"""[out:json][timeout:300];
(
  way["landuse"~"^(forest|grass|meadow)$"]({bbox});
  relation["landuse"~"^(forest|grass|meadow)$"]({bbox});
  way["natural"~"^(wood|scrub|heath|grassland)$"]({bbox});
  relation["natural"~"^(wood|scrub|heath|grassland)$"]({bbox});
  way["leisure"~"^(park|golf_course)$"]({bbox});
  relation["leisure"~"^(park|golf_course)$"]({bbox});
);
out geom;""",
        "roads": f"""[out:json][timeout:300];
way["highway"~"^(motorway|trunk|primary|secondary)$"]({bbox});
out geom;""",
    }
    for name, q in queries.items():
        p = os.path.join(cache, f"osm_{name}.json")
        if os.path.exists(p):
            continue
        print("overpass", name, flush=True)
        body = urllib.parse.urlencode({"data": q}).encode()
        raw = get("https://overpass-api.de/api/interpreter", data=body)
        json.loads(raw)  # 깨진 응답 거르기
        open(p, "wb").write(raw)
        print(f"  {len(raw) / 1e6:.1f} MB", flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
