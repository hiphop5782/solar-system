"""받아 둔 원본으로 서울 바탕 지형 파일 두 장을 만든다.

- src/assets/terrain/seoul-height.png : 30m 격자 높이. R*256+G = (해발+50)*10
- src/assets/terrain/seoul-cover.png  : 12m 격자 땅 덮개. R=숲(255)·공원·풀밭(150), G=물, B=큰길
- src/assets/terrain/seoul-terrain.json : 범위·해상도 등

사용: python build_backdrop.py <cache_dir> <repo_root>
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from common import (BASE_ELEV, CELL, LAT0, LON0, RIVER_ASL, X_MAX, X_MIN, Y_MAX, Y_MIN, ZOOM,
                    latlon_to_xy, xy_to_latlon)

COVER_CELL = 12.0
H_OFFSET = 50.0


def load_dem(cache):
    tiles = {}
    for f in os.listdir(os.path.join(cache, "tiles")):
        z, tx, ty = map(int, f[:-4].split("_"))
        tiles[(tx, ty)] = f
    xs = [k[0] for k in tiles]
    ys = [k[1] for k in tiles]
    tx0, ty0 = min(xs), min(ys)
    W = (max(xs) - tx0 + 1) * 256
    H = (max(ys) - ty0 + 1) * 256
    mosaic = np.zeros((H, W), np.float32)
    for (tx, ty), f in tiles.items():
        a = np.asarray(Image.open(os.path.join(cache, "tiles", f)).convert("RGB"), np.float32)
        e = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        mosaic[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = e
    return mosaic, tx0, ty0


def sample_dem(mosaic, tx0, ty0, lat, lon):
    n = 2 ** ZOOM
    px = ((lon + 180) / 360 * n - tx0) * 256 - 0.5
    py = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n - ty0) * 256 - 0.5
    x0 = np.clip(np.floor(px).astype(int), 0, mosaic.shape[1] - 2)
    y0 = np.clip(np.floor(py).astype(int), 0, mosaic.shape[0] - 2)
    fx = np.clip(px - x0, 0, 1)
    fy = np.clip(py - y0, 0, 1)
    a = mosaic[y0, x0] * (1 - fx) + mosaic[y0, x0 + 1] * fx
    b = mosaic[y0 + 1, x0] * (1 - fx) + mosaic[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


def grid(cell):
    nx = int(round((X_MAX - X_MIN) / cell)) + 1
    ny = int(round((Y_MAX - Y_MIN) / cell)) + 1
    return nx, ny


def to_px(cell, x, y):
    # 이미지 행 0 = 북쪽 끝(Y_MAX)
    return ((x - X_MIN) / cell, (Y_MAX - y) / cell)


def stitch_rings(ways):
    """닫히지 않은 멤버 길들을 끝점끼리 이어 고리로 만든다."""
    rings, open_ = [], [list(w) for w in ways if len(w) >= 2]
    while open_:
        cur = open_.pop()
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, w in enumerate(open_):
                if w[0] == cur[-1]:
                    cur += w[1:]
                elif w[-1] == cur[-1]:
                    cur += w[::-1][1:]
                elif w[-1] == cur[0]:
                    cur = w[:-1] + cur
                elif w[0] == cur[0]:
                    cur = w[::-1][:-1] + cur
                else:
                    continue
                open_.pop(i)
                changed = True
                break
        if len(cur) >= 4:
            rings.append(cur)
    return rings


def polygons(osm):
    """OSM out geom 결과 → (태그, 바깥 고리들, 안쪽 고리들) 목록. 좌표는 (x, y) 미터."""
    out = []
    for el in osm["elements"]:
        tags = el.get("tags", {})
        if el["type"] == "way" and "geometry" in el:
            pts = [(g["lat"], g["lon"]) for g in el["geometry"]]
            if pts[0] == pts[-1] and len(pts) >= 4:
                out.append((tags, [pts], []))
        elif el["type"] == "relation":
            outer = [[(g["lat"], g["lon"]) for g in m["geometry"]] for m in el.get("members", [])
                     if m.get("type") == "way" and m.get("role") in ("outer", "") and "geometry" in m]
            inner = [[(g["lat"], g["lon"]) for g in m["geometry"]] for m in el.get("members", [])
                     if m.get("type") == "way" and m.get("role") == "inner" and "geometry" in m]
            out.append((tags, stitch_rings(outer), stitch_rings(inner)))
    res = []
    for tags, outer, inner in out:
        conv = lambda r: [latlon_to_xy(la, lo) for la, lo in r]
        res.append((tags, [conv(r) for r in outer], [conv(r) for r in inner]))
    return res


def draw_poly(draw, cell, outer, inner, fill):
    for r in outer:
        draw.polygon([to_px(cell, x, y) for x, y in r], fill=fill)
    for r in inner:
        draw.polygon([to_px(cell, x, y) for x, y in r], fill=0)


def is_han(tags):
    return tags.get("name") == "한강" or tags.get("name:en", "").startswith("Han River")


def main(cache, repo):
    out_dir = os.path.join(repo, "src", "assets", "terrain")
    os.makedirs(out_dir, exist_ok=True)
    mosaic, tx0, ty0 = load_dem(cache)

    # --- 높이 (30m) ---
    nx, ny = grid(CELL)
    xs = X_MIN + np.arange(nx) * CELL
    ys = Y_MAX - np.arange(ny) * CELL
    X, Y = np.meshgrid(xs, ys)
    lat, lon = xy_to_latlon(X, Y)
    asl = sample_dem(mosaic, tx0, ty0, lat, lon).astype(np.float32)
    print("height grid", nx, ny, "min/max", float(asl.min()), float(asl.max()))

    water = polygons(json.load(open(os.path.join(cache, "osm_water.json"), encoding="utf-8")))
    han = [p for p in water if is_han(p[0])]
    print("water polys", len(water), "han", len(han), [p[0].get("name") for p in han][:4])

    # 물 높이: 한강은 11m, 다른 물은 그 안 고도의 낮은 쪽
    han_img = Image.new("L", (nx, ny), 0)
    d = ImageDraw.Draw(han_img)
    for tags, o, i in han:
        draw_poly(d, CELL, o, i, 255)
    han_mask = np.asarray(han_img) > 127
    other_level = np.full(asl.shape, np.nan, np.float32)
    for tags, o, i in water:
        if is_han(tags) or not o:
            continue
        img = Image.new("L", (nx, ny), 0)
        draw_poly(ImageDraw.Draw(img), CELL, o, i, 255)
        m = (np.asarray(img) > 127) & ~han_mask
        if m.sum() == 0:
            continue
        lvl = float(np.percentile(asl[m], 20))
        other_level[m] = np.fmin(other_level[m], lvl) if np.any(~np.isnan(other_level[m])) else lvl
    land = ~han_mask & np.isnan(other_level)
    # 한강 둔치: 땅은 수면보다 조금 높게
    asl = np.where(land, np.maximum(asl, RIVER_ASL + 0.6), asl)
    asl = np.where(han_mask, RIVER_ASL, asl)
    asl = np.where(~np.isnan(other_level), np.minimum(asl, other_level), asl)

    v = np.clip(np.round((asl + H_OFFSET) * 10), 0, 65535).astype(np.uint16)
    rgb = np.zeros((ny, nx, 3), np.uint8)
    rgb[..., 0] = v >> 8
    rgb[..., 1] = v & 255
    Image.fromarray(rgb, "RGB").save(os.path.join(out_dir, "seoul-height.png"), optimize=True)

    # --- 땅 덮개 (12m) ---
    cx, cy = grid(COVER_CELL)
    veg = Image.new("L", (cx, cy), 0)
    dv = ImageDraw.Draw(veg)
    green = polygons(json.load(open(os.path.join(cache, "osm_green.json"), encoding="utf-8")))
    forest_kinds = {"forest", "wood", "scrub", "heath"}
    for pass_forest in (False, True):
        for tags, o, i in green:
            kind = tags.get("landuse") or tags.get("natural") or tags.get("leisure")
            if (kind in forest_kinds) != pass_forest:
                continue
            for r in o:
                dv.polygon([to_px(COVER_CELL, x, y) for x, y in r], fill=255 if pass_forest else 150)
    # 안쪽 구멍은 마지막에 비움
    for tags, o, i in green:
        for r in i:
            dv.polygon([to_px(COVER_CELL, x, y) for x, y in r], fill=0)

    wat = Image.new("L", (cx, cy), 0)
    dw = ImageDraw.Draw(wat)
    for tags, o, i in water:
        draw_poly(dw, COVER_CELL, o, i, 255)

    roads = Image.new("L", (cx, cy), 0)
    dr = ImageDraw.Draw(roads)
    widths = {"motorway": 34, "trunk": 28, "primary": 22, "secondary": 15}
    osm_roads = json.load(open(os.path.join(cache, "osm_roads.json"), encoding="utf-8"))
    for el in osm_roads["elements"]:
        if el.get("type") != "way" or "geometry" not in el:
            continue
        if el.get("tags", {}).get("bridge") or el.get("tags", {}).get("tunnel"):
            continue
        w = widths.get(el["tags"].get("highway"), 14)
        pts = [to_px(COVER_CELL, *latlon_to_xy(g["lat"], g["lon"])) for g in el["geometry"]]
        dr.line(pts, fill=255, width=max(1, int(round(w / COVER_CELL))), joint="curve")
    roads = roads.filter(ImageFilter.GaussianBlur(0.6))

    cover = Image.merge("RGB", (veg, wat, roads))
    cover.save(os.path.join(out_dir, "seoul-cover.png"), optimize=True)

    meta = {
        "lat0": LAT0, "lon0": LON0, "baseElev": BASE_ELEV, "riverAsl": RIVER_ASL,
        "xMin": X_MIN, "xMax": X_MAX, "yMin": Y_MIN, "yMax": Y_MAX,
        "heightCell": CELL, "heightSize": [nx, ny], "heightOffset": H_OFFSET, "heightScale": 10,
        "coverCell": COVER_CELL, "coverSize": [cx, cy],
        "sources": "Elevation: AWS Terrain Tiles (SRTM 등). Water/green/roads: © OpenStreetMap contributors (ODbL)",
    }
    json.dump(meta, open(os.path.join(out_dir, "seoul-terrain.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for f in ("seoul-height.png", "seoul-cover.png"):
        print(f, round(os.path.getsize(os.path.join(out_dir, f)) / 1e6, 2), "MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
