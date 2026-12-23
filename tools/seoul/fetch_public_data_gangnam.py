#!/usr/bin/env python3
"""Public-data coordinate importer for Seoul / Gangnam Station high-detail blocks.

Converts Korean public geospatial datasets (EPSG:4326 WGS84 or EPSG:5186 Korea 2000
Central Belt) into SolarSystem3D Seoul diorama coordinates centered on N Seoul Tower
(from src/assets/terrain/seoul-terrain.json), emitting normalized building footprints,
floor counts, roof types, and street furniture POIs (subway exits, BIS bus stops)
for downstream Blender GLB chunk rebuilds.

Supported public data sources:
  1. V-World 2D/3D Building WFS / Data API (requires env VWORLD_API_KEY)
       --vworld
  2. Public Data Portal (data.go.kr) Architecture Hub Building Ledger
     (국토교통부 건축물대장정보 서비스, requires env DATA_GO_KR_KEY)
       --sigungu-cd 11680 --bjdong-cd 10100 --bun 0825 --ji 0001
  3. Local V-World / NSDI GIS건물통합정보 SHP or GeoJSON export
       --input path/to/AL_D010_11_2025.shp (or .geojson)
  4. Seoul Open Data Plaza (서울 열린데이터광장) subway exit / bus stop JSON
       --seoul-open path/to/gangnam_poi.json

Usage examples:
  python tools/seoul/fetch_public_data_gangnam.py --vworld --out tools/seoul/gangnam_public_data.json
  python tools/seoul/fetch_public_data_gangnam.py --input gis_buildings_gangnam.geojson --crs epsg:5186
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
TERRAIN_META_PATH = REPO_ROOT / "src" / "assets" / "terrain" / "seoul-terrain.json"
DEFAULT_OUT_PATH = Path(__file__).resolve().parent / "gangnam_public_data.json"

# Gangnam Station Exit 11 & Teheran-ro block (~350m radius around (37.4981, 127.0276))
DEFAULT_BBOX_WGS84 = {
    "min_lat": 37.4948,
    "max_lat": 37.5015,
    "min_lon": 127.0235,
    "max_lon": 127.0320,
}


def load_origin_meta(meta_path: Path = TERRAIN_META_PATH) -> tuple[float, float, float]:
    """Load N Seoul Tower origin (lat0, lon0) and cos(lat0) scale factor."""
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        lat0 = float(meta["lat0"])
        lon0 = float(meta["lon0"])
    else:
        lat0, lon0 = 37.55117, 126.98823
    return lat0, lon0, math.cos(math.radians(lat0))


LAT0, LON0, COS_LAT0 = load_origin_meta()


def wgs84_to_seoul_xz(lat: float, lon: float) -> tuple[float, float]:
    """Project WGS84 (lat, lon) degrees to Seoul local (x, z) meters."""
    x = (lon - LON0) * 111320.0 * COS_LAT0
    z = -(lat - LAT0) * 111320.0
    return round(x, 3), round(z, 3)


def tm5186_to_wgs84(x_tm: float, y_tm: float) -> tuple[float, float]:
    """Convert EPSG:5186 (Korea 2000 / Central Belt 2010: lat0=38, lon0=127, FE=200000, FN=600000) to WGS84.

    Uses pyproj if installed, or an accurate Transverse Mercator GRS80 series fallback.
    """
    try:
        from pyproj import Transformer  # type: ignore

        transformer = Transformer.from_crs("EPSG:5186", "EPSG:4326", always_xy=True)
        lon, lat = transformer.transform(x_tm, y_tm)
        return float(lat), float(lon)
    except ImportError:
        pass

    # GRS80 ellipsoid & Korea 2000 Central Belt parameters (EPSG:5186)
    a = 6378137.0
    f = 1.0 / 298.257222101
    e2 = 2 * f - f * f
    ep2 = e2 / (1.0 - e2)
    k0 = 1.0
    lat0_r = math.radians(38.0)
    lon0_r = math.radians(127.0)
    fe = 200000.0
    fn = 600000.0

    def meridional_arc(phi: float) -> float:
        e4 = e2 * e2
        e6 = e4 * e2
        return a * (
            (1.0 - e2 / 4.0 - 3.0 * e4 / 64.0 - 5.0 * e6 / 256.0) * phi
            - (3.0 * e2 / 8.0 + 3.0 * e4 / 32.0 + 45.0 * e6 / 1024.0) * math.sin(2.0 * phi)
            + (15.0 * e4 / 256.0 + 45.0 * e6 / 1024.0) * math.sin(4.0 * phi)
            - (35.0 * e6 / 3072.0) * math.sin(6.0 * phi)
        )

    m0 = meridional_arc(lat0_r)
    m = m0 + (y_tm - fn) / k0
    mu = m / (a * (1.0 - e2 / 4.0 - 3.0 * e2 * e2 / 64.0 - 5.0 * (e2 ** 3) / 256.0))
    e1 = (1.0 - math.sqrt(1.0 - e2)) / (1.0 + math.sqrt(1.0 - e2))
    phi1 = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * (e1 ** 3) / 32.0) * math.sin(2.0 * mu)
        + (21.0 * e1 * e1 / 16.0 - 55.0 * (e1 ** 4) / 32.0) * math.sin(4.0 * mu)
        + (151.0 * (e1 ** 3) / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * (e1 ** 4) / 512.0) * math.sin(8.0 * mu)
    )
    sin_p = math.sin(phi1)
    cos_p = math.cos(phi1)
    tan_p = math.tan(phi1)
    n1 = a / math.sqrt(1.0 - e2 * sin_p * sin_p)
    t1 = tan_p * tan_p
    c1 = ep2 * cos_p * cos_p
    r1 = a * (1.0 - e2) / ((1.0 - e2 * sin_p * sin_p) ** 1.5)
    d = (x_tm - fe) / (n1 * k0)

    lat_r = phi1 - (n1 * tan_p / r1) * (
        d * d / 2.0
        - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * ep2) * (d ** 4) / 24.0
        + (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1 - 252.0 * ep2 - 3.0 * c1 * c1)
        * (d ** 6)
        / 720.0
    )
    lon_r = lon0_r + (
        d
        - (1.0 + 2.0 * t1 + c1) * (d ** 3) / 6.0
        + (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * ep2 + 24.0 * t1 * t1)
        * (d ** 5)
        / 120.0
    ) / cos_p
    return math.degrees(lat_r), math.degrees(lon_r)


def normalize_coord_pair(pt: list[float] | tuple[float, ...], crs_hint: str) -> tuple[float, float]:
    """Normalize a 2D/3D coordinate pair from GeoJSON/SHP to (x, z) Seoul diorama meters."""
    x_raw, y_raw = float(pt[0]), float(pt[1])
    if crs_hint.lower() == "epsg:5186" or (abs(x_raw) > 1000.0 and abs(y_raw) > 1000.0):
        lat, lon = tm5186_to_wgs84(x_raw, y_raw)
    else:
        lon, lat = x_raw, y_raw
    return wgs84_to_seoul_xz(lat, lon)


def extract_rings_xz(geometry: dict[str, Any], crs_hint: str) -> list[list[list[float]]]:
    """Extract outer polygon rings from Polygon or MultiPolygon into [[x, z], ...]."""
    gtype = (geometry or {}).get("type", "")
    coords = (geometry or {}).get("coordinates", [])
    rings_out: list[list[list[float]]] = []
    if gtype == "Polygon" and coords:
        rings_out.append([[*normalize_coord_pair(p, crs_hint)] for p in coords[0]])
    elif gtype == "MultiPolygon":
        for poly in coords:
            if poly and poly[0]:
                rings_out.append([[*normalize_coord_pair(p, crs_hint)] for p in poly[0]])
    return rings_out


def normalize_building_feature(props: dict[str, Any], geometry: dict[str, Any], crs_hint: str) -> dict[str, Any]:
    """Normalize V-World / NSDI / 건축물대장 attributes into SolarSystem3D building schema."""
    floors_above = int(
        props.get("GRND_FLR")
        or props.get("grndFlrCnt")
        or props.get("BD_FLOORS")
        or props.get("A16")
        or 5
    )
    height_m = float(
        props.get("HEIT")
        or props.get("heit")
        or props.get("HEIGHT")
        or props.get("A17")
        or max(3.6, floors_above * 3.85)
    )
    usage = str(
        props.get("MAIN_PURPS")
        or props.get("mainPurpsCdNm")
        or props.get("BDTYP_CD")
        or props.get("A8")
        or "업무/근린생활시설"
    )
    name = str(props.get("BLD_NM") or props.get("bldNm") or props.get("A24") or "").strip()
    rings = extract_rings_xz(geometry, crs_hint)
    return {
        "name": name,
        "usage": usage,
        "floorsAbove": floors_above,
        "heightM": round(height_m, 2),
        "ringsXZ": rings,
        "glassFacade": any(k in usage for k in ("업무", "금융", "판매", "근린", "office", "commercial")),
    }


def fetch_vworld_buildings(bbox: dict[str, float], api_key: str) -> list[dict[str, Any]]:
    """Query V-World 2D Data API (LT_C_BULD or building GIS layer) within WGS84 bbox."""
    # V-World Data API v2.0 LP_PA_CBND / LT_C_BLDG_INFO (domain parameter should match registered key domain)
    geom_filter = (
        f"BOX({bbox['min_lon']},{bbox['min_lat']},{bbox['max_lon']},{bbox['max_lat']})"
    )
    params = urllib.parse.urlencode(
        {
            "service": "data",
            "request": "GetFeature",
            "data": "LT_C_SPBD",
            "key": api_key,
            "format": "json",
            "size": "1000",
            "crs": "EPSG:4326",
            "geomFilter": geom_filter,
            "domain": os.environ.get("VWORLD_DOMAIN", "localhost"),
        }
    )
    url = f"https://api.vworld.kr/req/data?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": "SolarSystem3D-PublicDataImporter/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    features = (
        payload.get("response", {})
        .get("result", {})
        .get("featureCollection", {})
        .get("features", [])
    )
    return [
        normalize_building_feature(f.get("properties", {}), f.get("geometry", {}), "epsg:4326")
        for f in features
    ]


def fetch_data_go_kr_ledger(
    service_key: str, sigungu_cd: str, bjdong_cd: str, bun: str, ji: str
) -> list[dict[str, Any]]:
    """Query data.go.kr 국토교통부 건축물대장 총괄표제부/표제부 (BldRgstHubService)."""
    params = urllib.parse.urlencode(
        {
            "serviceKey": service_key,
            "sigunguCd": sigungu_cd,
            "bjdongCd": bjdong_cd,
            "bun": bun.zfill(4),
            "ji": ji.zfill(4),
            "numOfRows": "100",
            "pageNo": "1",
            "_type": "json",
        }
    )
    url = f"https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": "SolarSystem3D-PublicDataImporter/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    items = (
        payload.get("response", {})
        .get("body", {})
        .get("items", {})
        .get("item", [])
    )
    if isinstance(items, dict):
        items = [items]
    out: list[dict[str, Any]] = []
    for item in items:
        out.append(
            {
                "name": str(item.get("bldNm", "")).strip(),
                "usage": str(item.get("mainPurpsCdNm", "")).strip(),
                "floorsAbove": int(item.get("grndFlrCnt") or 0),
                "floorsBelow": int(item.get("ugrndFlrCnt") or 0),
                "heightM": float(item.get("heit") or 0.0),
                "roof": str(item.get("roofCdNm", "")).strip(),
                "structure": str(item.get("strctCdNm", "")).strip(),
                "lotAddress": str(item.get("platPlc", "")).strip(),
            }
        )
    return out


def load_local_gis_file(path: Path, crs_hint: str) -> list[dict[str, Any]]:
    """Load local GeoJSON or Shapefile (.shp via pyshp/fiona if available)."""
    suffix = path.suffix.lower()
    if suffix in (".json", ".geojson"):
        fc = json.loads(path.read_text(encoding="utf-8"))
        features = fc.get("features", [])
        return [
            normalize_building_feature(f.get("properties", {}), f.get("geometry", {}), crs_hint)
            for f in features
        ]
    if suffix == ".shp":
        try:
            import shapefile  # type: ignore  # pyshp

            reader = shapefile.Reader(str(path))
            fields = [f[0] for f in reader.fields[1:]]
            out: list[dict[str, Any]] = []
            for sr in reader.shapeRecords():
                props = dict(zip(fields, sr.record))
                geom = sr.shape.__geo_interface__
                out.append(normalize_building_feature(props, geom, crs_hint))
            return out
        except ImportError as exc:
            raise RuntimeError(
                "Reading .shp requires 'pyshp' (`pip install pyshp`), or export to .geojson first."
            ) from exc
    raise ValueError(f"Unsupported local GIS file extension: {path.suffix}")


def convert_seoul_open_pois(path: Path) -> list[dict[str, Any]]:
    """Convert Seoul Open Data subway/bus POI JSON records into Seoul (x, z) coordinates."""
    raw = json.loads(path.read_text(encoding="utf-8"))
    rows = raw if isinstance(raw, list) else raw.get("DATA", raw.get("rows", []))
    pois: list[dict[str, Any]] = []
    for r in rows:
        lat = r.get("LAT") or r.get("YCRD") or r.get("lat") or r.get("y")
        lon = r.get("LOT") or r.get("XCRD") or r.get("lon") or r.get("x")
        if lat is None or lon is None:
            continue
        x, z = wgs84_to_seoul_xz(float(lat), float(lon))
        pois.append(
            {
                "name": str(r.get("STTN_NM") or r.get("EXIT_NO") or r.get("name") or "").strip(),
                "kind": str(r.get("KIND") or r.get("ARS_ID") or "poi"),
                "lat": float(lat),
                "lon": float(lon),
                "seoulXZ": [x, z],
            }
        )
    return pois


def main() -> int:
    parser = argparse.ArgumentParser(description="Import Korean public GIS/building data into Seoul diorama coordinates.")
    parser.add_argument("--vworld", action="store_true", help="Fetch V-World building features using VWORLD_API_KEY")
    parser.add_argument("--sigungu-cd", default="", help="5-digit 법정동 시군구 코드 (e.g. 11680 for 강남구)")
    parser.add_argument("--bjdong-cd", default="", help="5-digit 법정동 읍면동 코드 (e.g. 10100 for 역삼동)")
    parser.add_argument("--bun", default="0825", help="번지 (4 digits)")
    parser.add_argument("--ji", default="0001", help="지 (4 digits)")
    parser.add_argument("--input", type=Path, default=None, help="Local GeoJSON or SHP path (e.g. GIS건물통합정보)")
    parser.add_argument("--crs", default="auto", choices=["auto", "epsg:4326", "epsg:5186"], help="Input CRS")
    parser.add_argument("--seoul-open", type=Path, default=None, help="Local Seoul Open Data POI JSON path")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_PATH, help="Output normalized JSON path")
    args = parser.parse_args()

    result: dict[str, Any] = {
        "origin": {"lat0": LAT0, "lon0": LON0, "cosLat0": round(COS_LAT0, 8)},
        "gangnamBboxWgs84": DEFAULT_BBOX_WGS84,
        "anchorLocalXZ": list(wgs84_to_seoul_xz(37.4981, 127.0276)),
        "buildings": [],
        "ledgerRecords": [],
        "pois": [],
    }

    if args.vworld:
        key = os.environ.get("VWORLD_API_KEY", "").strip()
        if not key:
            print("[ERROR] --vworld requires VWORLD_API_KEY environment variable.", file=sys.stderr)
            return 2
        result["buildings"].extend(fetch_vworld_buildings(DEFAULT_BBOX_WGS84, key))

    if args.sigungu_cd and args.bjdong_cd:
        key = os.environ.get("DATA_GO_KR_KEY", "").strip()
        if not key:
            print("[ERROR] 건축물대장 query requires DATA_GO_KR_KEY environment variable.", file=sys.stderr)
            return 2
        result["ledgerRecords"].extend(
            fetch_data_go_kr_ledger(key, args.sigungu_cd, args.bjdong_cd, args.bun, args.ji)
        )

    if args.input:
        result["buildings"].extend(load_local_gis_file(args.input, args.crs))

    if args.seoul_open:
        result["pois"].extend(convert_seoul_open_pois(args.seoul_open))

    if not (args.vworld or (args.sigungu_cd and args.bjdong_cd) or args.input or args.seoul_open):
        # Dry-run summary when invoked without network keys or local dumps
        print("Public-data importer ready. Gangnam Station (37.4981, 127.0276) -> Seoul local XZ:", result["anchorLocalXZ"])
        print("Pass --vworld (with VWORLD_API_KEY), --sigungu-cd/--bjdong-cd (with DATA_GO_KR_KEY), or --input <file.geojson/.shp>.")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"Wrote {args.out} (buildings={len(result['buildings'])}, ledger={len(result['ledgerRecords'])}, pois={len(result['pois'])})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
