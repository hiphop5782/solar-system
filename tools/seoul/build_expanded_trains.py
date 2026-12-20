import glob
import json
import math
import os
import bpy
import numpy as np
from mathutils import Vector

REPO_ROOT = r"c:\Users\PC\Documents\gemini-workspace\solar-system"
SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
MODELS_DIR = os.path.join(REPO_ROOT, "src", "assets", "models")
META = json.load(open(os.path.join(REPO_ROOT, "src", "assets", "terrain", "seoul-terrain.json"), encoding="utf-8"))
LAT0, LON0 = META["lat0"], META["lon0"]
COS_LAT = math.cos(math.radians(LAT0))
XMIN, YMAX, CCELL = META["xMin"], META["yMax"], META["coverCell"]
CARVE_NPZ = np.load(os.path.join(SCRATCH, "water_carve_field.npz"))
HAN_CARVE = CARVE_NPZ["han_carve"]
STREAM_CARVE = CARVE_NPZ["stream_carve"]
SKIP_BRIDGE_MATS = (
    "Catenary",
    "BridgeSilverSteel",
    "BridgeRedArch",
    "BridgeCyanSteel",
    "BridgeWhitePylon",
    "BridgeGoldCap",
    "BridgeLampGlow",
    "BridgeCable",
    "BridgeRailing",
    "BridgeDarkSteel",
    "RainbowCyanGlow",
    "RainbowPinkGlow",
)


def ll2xz(lat, lon):
    return (lon - LON0) * 111320.0 * COS_LAT, -(lat - LAT0) * 111320.0


def load_osm_rails():
    by_line = {}
    for f in sorted(glob.glob(os.path.join(SCRATCH, "osm_*.json"))):
        if "osm_kr_" in os.path.basename(f):
            continue
        d = json.load(open(f, encoding="utf-8"))
        for el in d.get("elements", []):
            if el.get("type") != "way":
                continue
            t = el.get("tags", {})
            if t.get("railway") not in ("rail", "subway"):
                continue
            if t.get("service") in ("yard", "siding", "spur", "crossover"):
                continue
            if t.get("tunnel") == "yes" or str(t.get("layer", "0")).startswith("-"):
                continue
            nm = t.get("name", "") or ""
            pts = [ll2xz(g["lat"], g["lon"]) for g in el.get("geometry", [])]
            if len(pts) >= 2:
                by_line.setdefault(nm, {})[el["id"]] = pts
    return by_line


def dir_vec(a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    ln = math.hypot(dx, dz)
    return (dx / ln, dz / ln) if ln > 1e-4 else (1.0, 0.0)


def stitch_smooth(segs):
    pool = [list(s) for s in segs]
    chains = []
    while pool:
        cur = pool.pop(0)
        changed = True
        while changed:
            changed = False
            d_end = dir_vec(cur[-2], cur[-1])
            d_beg = dir_vec(cur[1], cur[0])
            best = None
            best_score = -1.0
            for idx, s in enumerate(pool):
                # End -> s[0]
                if math.hypot(cur[-1][0] - s[0][0], cur[-1][1] - s[0][1]) < 4.5:
                    dn = dir_vec(s[0], s[1])
                    dot = d_end[0] * dn[0] + d_end[1] * dn[1]
                    if dot > 0.65 and dot > best_score:
                        best_score = dot
                        best = (idx, "end_fwd")
                # End -> s[-1] reversed
                if math.hypot(cur[-1][0] - s[-1][0], cur[-1][1] - s[-1][1]) < 4.5:
                    dn = dir_vec(s[-1], s[-2])
                    dot = d_end[0] * dn[0] + d_end[1] * dn[1]
                    if dot > 0.65 and dot > best_score:
                        best_score = dot
                        best = (idx, "end_rev")
                # s[-1] -> Beg
                if math.hypot(cur[0][0] - s[-1][0], cur[0][1] - s[-1][1]) < 4.5:
                    dn = dir_vec(s[-2], s[-1])
                    dot = (-d_beg[0]) * dn[0] + (-d_beg[1]) * dn[1]
                    if dot > 0.65 and dot > best_score:
                        best_score = dot
                        best = (idx, "beg_fwd")
                # s[0] reversed -> Beg
                if math.hypot(cur[0][0] - s[0][0], cur[0][1] - s[0][1]) < 4.5:
                    dn = dir_vec(s[1], s[0])
                    dot = (-d_beg[0]) * dn[0] + (-d_beg[1]) * dn[1]
                    if dot > 0.65 and dot > best_score:
                        best_score = dot
                        best = (idx, "beg_rev")
            if best:
                idx, mode = best
                s = pool.pop(idx)
                if mode == "end_fwd":
                    cur.extend(s[1:])
                elif mode == "end_rev":
                    cur.extend(list(reversed(s[:-1])))
                elif mode == "beg_fwd":
                    cur = s[:-1] + cur
                elif mode == "beg_rev":
                    cur = list(reversed(s[1:])) + cur
                changed = True
        chains.append(cur)
    return chains


def resample_2d(pts, step=35.0):
    out = [pts[0]]
    for i in range(len(pts) - 1):
        x0, z0 = pts[i]
        x1, z1 = pts[i + 1]
        d = math.hypot(x1 - x0, z1 - z0)
        if d < 1.0:
            continue
        n = max(1, int(math.ceil(d / step)))
        for k in range(1, n + 1):
            t = k / n
            out.append((x0 + (x1 - x0) * t, z0 + (z1 - z0) * t))
    return out


def plen(pts):
    return sum(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) for i in range(len(pts) - 1))


def load_raycast_surfaces():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    needed_glbs = [
        "seoul-hanriver-bridges.glb",
        "city-jamsil-lotte.glb",
        "city-gwangjin-walkerhill.glb",
        "city-seongsu-forest.glb",
        "city-wangsimni-oksu.glb",
        "city-cheongnyangni-koreauniv.glb",
        "city-jungnang-sangbong.glb",
        "city-nowon-taereung.glb",
        "city-dobong-sanggye.glb",
        "city-coex-samsung.glb",
        "city-sinsa-apgujeong.glb",
        "city-banpo-sevit.glb",
        "city-dongjak-sadang.glb",
        "city-museum-ichon.glb",
        "city-yongsan-nodeul-hangang.glb",
        "city-yeouido-63-mapo.glb",
        "city-yeouido-west-assembly.glb",
        "city-hongdae-yeonnam.glb",
        "city-sangam-dmc.glb",
        "city-gangseo-magok.glb",
        "city-mapo-hapjeong-west.glb",
        "city-yeongdeungpo-guro.glb",
        "city-guro-gasan.glb",
        "city-mokdong-gocheok.glb",
    ]
    surfaces = []
    for gn in needed_glbs:
        p = os.path.join(MODELS_DIR, gn)
        if os.path.exists(p):
            bpy.ops.import_scene.gltf(filepath=p)
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        if any(k in o.name for k in ("Bridge", "Terrain", "Rails")):
            surfaces.append(o)
    return surfaces


def in_carved_water(x, z_south):
    i = int(round((x - XMIN) / CCELL))
    j = int(round((YMAX + z_south) / CCELL))
    ny, nx = HAN_CARVE.shape
    if 0 <= i < nx and 0 <= j < ny:
        return bool(HAN_CARVE[j, i] > 0 or STREAM_CARVE[j, i] > 0)
    return False


def _ray_sample_at(objs, x, z_south):
    # Remember in Blender: X = x_east, Y = -z_south, Z = y_up
    bx, by = x, -z_south
    best_rail_z = None
    best_bridge_z = None
    best_terr_z = None
    for o in objs:
        inv = o.matrix_world.inverted()
        direc = (inv.to_3x3() @ Vector((0, 0, -1.0))).normalized()
        mats = o.data.materials
        is_rails = "Rails" in o.name
        is_bridge = ("Bridge" in o.name)
        is_han_bridge = ("SeoulHanRiverBridges" in o.name)
        z_start = 350.0
        for _ in range(10):
            ok, loc, _, fidx = o.ray_cast(inv @ Vector((bx, by, z_start)), direc)
            if not ok:
                break
            wz = (o.matrix_world @ loc).z
            mname = (
                mats[o.data.polygons[fidx].material_index].name
                if (fidx < len(o.data.polygons) and o.data.polygons[fidx].material_index < len(mats) and mats[o.data.polygons[fidx].material_index])
                else ""
            )
            if any(k in mname for k in SKIP_BRIDGE_MATS):
                z_start = wz - 0.25
                continue
            if is_han_bridge and not any(k in mname for k in ("BridgeAsphalt", "BridgeConcrete", "BridgeDeck")):
                z_start = wz - 0.25
                continue
            if is_rails:
                if best_rail_z is None or wz > best_rail_z:
                    best_rail_z = wz
            elif is_bridge:
                if best_bridge_z is None or wz > best_bridge_z:
                    best_bridge_z = wz
            else:
                if best_terr_z is None or wz > best_terr_z:
                    best_terr_z = wz
            break
    return best_rail_z, best_bridge_z, best_terr_z


def sample_rail_y(objs, x, z_south, tx=1.0, tz=0.0):
    # Probe center plus tiny perpendicular offsets so narrow decks/tracks don't miss rays
    px, pz = -tz, tx
    rails, bridges, terrs = [], [], []
    for off in (0.0, 3.0, -3.0):
        r, b, t = _ray_sample_at(objs, x + px * off, z_south + pz * off)
        if r is not None:
            rails.append(r)
        if b is not None:
            bridges.append(b)
        if t is not None:
            terrs.append(t)
        if off == 0.0 and (r is not None or b is not None):
            break

    over_water = in_carved_water(x, z_south)
    # Hangang Railway Bridge crosses Nodeul Island (-3580..-2740, 2950..3900) overhead on viaduct; keep bridge deck
    on_hangang_rail_viaduct = (-3580.0 <= x <= -2740.0 and 2950.0 <= z_south <= 3900.0)
    if (over_water or on_hangang_rail_viaduct) and bridges:
        return max(bridges) + 0.25, True
    if bridges and rails:
        # Elevated rail viaduct above deck vs crossing road overpass: prefer rail if within 2m of bridge or below high road overpass
        br = max(bridges)
        rl = min(rails)
        if abs(br - rl) < 2.2:
            return max(br + 0.25, rl + 0.16), True
        return rl + 0.16, False
    if rails:
        return max(rails) + 0.16, bool(over_water)
    if over_water and bridges:
        return max(bridges) + 0.25, True
    if over_water:
        return None, True
    if terrs:
        ty = min(terrs)
        if ty < -24.5:
            return None, True
        return ty + 0.36, False
    return None, False


def build_smoothed_pts(pts2d, objs, fallback_ys=None):
    n = len(pts2d)
    raw = []
    anchors = []
    over_waters = []
    for idx, (x, z) in enumerate(pts2d):
        if idx < n - 1:
            tx, tz = dir_vec(pts2d[idx], pts2d[idx + 1])
        else:
            tx, tz = dir_vec(pts2d[idx - 1], pts2d[idx])
        y, is_anchor = sample_rail_y(objs, x, z, tx, tz)
        if y is None and in_carved_water(x, z):
            # Missing single bridge span ray over water -> fill cleanly between deck anchors or bridge level
            y = None
        elif y is None and fallback_ys is not None:
            y = fallback_ys[idx]
        raw.append(y)
        anchors.append(is_anchor)
        over_waters.append(in_carved_water(x, z))

    # Fill None entries (over water seams or chunk borders) by nearest-valid linear interpolation
    valid_idxs = [i for i, v in enumerate(raw) if v is not None]
    if not valid_idxs:
        return []
    ys = list(raw)
    for i in range(n):
        if ys[i] is not None:
            continue
        prev_i = max((v for v in valid_idxs if v < i), default=None)
        next_i = min((v for v in valid_idxs if v > i), default=None)
        if prev_i is not None and next_i is not None:
            t = (i - prev_i) / (next_i - prev_i)
            y_interp = ys[prev_i] * (1.0 - t) + ys[next_i] * t
        elif prev_i is not None:
            y_interp = ys[prev_i]
        else:
            y_interp = ys[next_i]
        if over_waters[i] and y_interp < -16.5:
            y_interp = -13.0
        ys[i] = y_interp

    # Over water, keep bridge deck at or above -13.2 if rays only grazed piers
    for i in range(n):
        if over_waters[i] and ys[i] < -17.5:
            ys[i] = -13.0

    # Suppress isolated hill/crossing-overpass upward spikes (non-bridge anomalies sticking > 3.5m above local lower envelope)
    clean_ys = list(ys)
    for i in range(n):
        if anchors[i] or over_waters[i]:
            continue
        lo, hi = max(0, i - 6), min(n, i + 7)
        win = sorted(ys[lo:hi])
        base_env = win[max(0, len(win) // 4)]
        if clean_ys[i] > base_env + 3.5:
            clean_ys[i] = base_env + 1.2

    # Symmetric maximum railway grade clamping (max 0.85m per ~40m step ~= 2.1% slope), preserving bridge anchors over water
    for _ in range(3):
        for i in range(1, n):
            d = math.hypot(pts2d[i][0] - pts2d[i - 1][0], pts2d[i][1] - pts2d[i - 1][1])
            max_dy = max(0.35, min(1.8, 0.025 * d))
            if clean_ys[i] > clean_ys[i - 1] + max_dy and not anchors[i]:
                clean_ys[i] = clean_ys[i - 1] + max_dy
            elif clean_ys[i] < clean_ys[i - 1] - max_dy:
                clean_ys[i] = clean_ys[i - 1] - max_dy
        for i in range(n - 2, -1, -1):
            d = math.hypot(pts2d[i + 1][0] - pts2d[i][0], pts2d[i + 1][1] - pts2d[i][1])
            max_dy = max(0.35, min(1.8, 0.025 * d))
            if clean_ys[i] > clean_ys[i + 1] + max_dy and not anchors[i]:
                clean_ys[i] = clean_ys[i + 1] + max_dy
            elif clean_ys[i] < clean_ys[i + 1] - max_dy:
                clean_ys[i] = clean_ys[i + 1] - max_dy

    # 5-tap gentle smoothing pass
    smoothed = list(clean_ys)
    weights = [0.1, 0.2, 0.4, 0.2, 0.1]
    for _ in range(2):
        prev = list(smoothed)
        for i in range(n):
            acc = 0.0
            wsum = 0.0
            for k, w in enumerate(weights):
                j = i + k - 2
                if 0 <= j < n:
                    acc += prev[j] * w
                    wsum += w
            val = acc / wsum
            # Ensure trains crossing bridges don't sag below deck surface
            if anchors[i] or over_waters[i]:
                val = max(val, ys[i] - 0.15)
            smoothed[i] = val

    return [[round(pts2d[i][0], 2), round(smoothed[i], 2), round(pts2d[i][1], 2)] for i in range(n)]


def resample_route_3d(pts, step=40.0):
    pts2d = []
    fbs = []
    for i in range(len(pts) - 1):
        x0, y0, z0 = pts[i]
        x1, y1, z1 = pts[i + 1]
        d = math.hypot(x1 - x0, z1 - z0)
        if d < 1.0:
            continue
        kmax = max(1, int(math.ceil(d / step)))
        start_k = 0 if not pts2d else 1
        for k in range(start_k, kmax + 1):
            t = k / kmax
            pts2d.append((x0 + (x1 - x0) * t, z0 + (z1 - z0) * t))
            fbs.append(y0 + (y1 - y0) * t)
    return pts2d, fbs


def main():
    by_line = load_osm_rails()
    objs = load_raycast_surfaces()
    print(f"Loaded {len(objs)} bridge/terrain surfaces for height snapping.", flush=True)

    # Targets: (osm_names, livery, speed, cars, filter_fn, label)
    targets = [
        (["2호선", "성수지선"], "metro2", 26, 6, lambda c: plen(c) > 2200 and any(p[0] > 4000 for p in c), "Line2_East_JamsilBridge"),
        (["2호선"], "metro2", 25, 6, lambda c: plen(c) > 2200 and any(-7800 < p[0] < -4500 for p in c), "Line2_West_DangsanBridge"),
        (["3호선"], "metro3", 25, 6, lambda c: plen(c) > 1800 and any(p[1] > 500 for p in c), "Line3_DonghoBridge"),
        (["4호선"], "metro4", 26, 6, lambda c: plen(c) > 1800 and any(-1500 < p[0] < 500 and p[1] > 2000 for p in c), "Line4_DongjakBridge"),
        (["4호선"], "metro4", 25, 6, lambda c: plen(c) > 2200 and any(p[1] < -8000 for p in c), "Line4_Nowon_Changdong"),
        (["7호선"], "metro7", 25, 6, lambda c: plen(c) > 1800, "Line7_CheongdamBridge"),
        (["경원선", "중앙선"], "gyeongui", 26, 6, lambda c: plen(c) > 4500, "Gyeongwon_Jungang"),
        (["경의선"], "gyeongui", 26, 5, lambda c: plen(c) > 3500 and any(p[0] < -4000 for p in c), "Gyeongui_West_DMC"),
        (["경부선", "경인선"], "metro1", 27, 6, lambda c: plen(c) > 5000, "Gyeongbu_Gyeongin_Line1"),
        (["인천국제공항선"], "arex", 29, 6, lambda c: plen(c) > 2500, "AREX_MagokBridge"),
    ]

    new_routes = []
    seen_sigs = set()
    for osm_names, livery, speed, cars, pred, label in targets:
        segs = []
        for nm in osm_names:
            segs.extend(by_line.get(nm, {}).values())
        chains = [c for c in stitch_smooth(segs) if pred(c)]
        chains.sort(key=plen, reverse=True)
        picked = 0
        for c in chains[:3]:
            clipped = [p for p in c if -17200 <= p[0] <= 15200 and -13200 <= p[1] <= 10200]
            if len(clipped) < 2:
                continue
            pts2d = resample_2d(clipped, step=40.0)
            snapped = build_smoothed_pts(pts2d, objs)
            if len(snapped) < 12:
                continue
            tlen = sum(math.hypot(snapped[i + 1][0] - snapped[i][0], snapped[i + 1][2] - snapped[i][2]) for i in range(len(snapped) - 1))
            if tlen < 1200:
                continue
            sig = (round(snapped[0][0], -2), round(snapped[0][2], -2), round(snapped[-1][0], -2), round(snapped[-1][2], -2))
            if sig in seen_sigs:
                continue
            seen_sigs.add(sig)
            new_routes.append({
                "mode": "pingpong",
                "pts": snapped,
                "livery": livery,
                "speed": speed,
                "cars": cars,
                "initDist": round(tlen * (0.2 + 0.25 * picked), 1),
                "totalLen": round(tlen, 1),
            })
            picked += 1
            print(f"ADDED {label}: livery={livery} len={tlen:.0f}m pts={len(snapped)} start={snapped[0]} end={snapped[-1]}", flush=True)

    # Smooth & bridge-resample existing base routes (0..7) so Hangang Railway Bridge & Sinchon portal have zero spikes
    js_path = os.path.join(REPO_ROOT, "src", "data", "seoul-traffic.js")
    txt = open(js_path, "r", encoding="utf-8").read()
    marker = "export const SEOUL_TRAIN_ROUTES = "
    idx = txt.index(marker) + len(marker)
    arr_str = txt[idx:].strip()
    if arr_str.endswith(";"):
        arr_str = arr_str[:-1]
    existing = json.loads(arr_str)
    base_routes = []
    for bi, br in enumerate(existing[:8]):
        pts = list(br["pts"])
        # Trim Gyeongui/Metro1/Mugunghwa Seoul Station -> Sinchon runs before the underground hill tunnel northwest of Seosomun crossing
        if bi in (4, 6):
            pts = [p for p in pts if not (p[0] < -1660.0 and p[2] < -1115.0)]
        pts2d, fbs = resample_route_3d(pts, step=40.0)
        snapped = build_smoothed_pts(pts2d, objs, fallback_ys=fbs) if len(pts2d) >= 4 else pts
        tlen = sum(math.hypot(snapped[i + 1][0] - snapped[i][0], snapped[i + 1][2] - snapped[i][2]) for i in range(len(snapped) - 1))
        nbr = dict(br)
        nbr["pts"] = snapped
        nbr["totalLen"] = round(tlen, 1)
        if nbr.get("initDist", 0) > tlen * 0.85:
            nbr["initDist"] = round(tlen * 0.35, 1)
        base_routes.append(nbr)
        print(f"SMOOTHED BASE {bi} ({nbr['livery']}): pts={len(snapped)} len={tlen:.0f}m", flush=True)

    merged = base_routes + new_routes
    new_txt = txt[:idx] + json.dumps(merged, separators=(",", ":")) + ";\n"
    open(js_path, "w", encoding="utf-8").write(new_txt)
    print(f"UPDATED {js_path}: {len(base_routes)} -> {len(merged)} total train routes!", flush=True)


if __name__ == "__main__":
    main()
