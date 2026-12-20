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
SKIP_MATS = (
    "Catenary",
    "BridgeSilverSteel",
    "BridgeRedArch",
    "BridgeCyanSteel",
    "BridgeWhitePylon",
    "BridgeGoldCap",
    "BridgeLampGlow",
    "BridgeCable",
    "BridgeRailing",
    "RainbowCyanGlow",
    "RainbowPinkGlow",
)


def ll2xz(lat, lon):
    return (lon - LON0) * 111320.0 * COS_LAT, -(lat - LAT0) * 111320.0


def dir_vec(a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    ln = math.hypot(dx, dz)
    return (dx / ln, dz / ln) if ln > 1e-4 else (1.0, 0.0)


def plen(pts):
    return sum(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) for i in range(len(pts) - 1))


def load_osm_expressways():
    targets = ("강변북로", "올림픽대로", "동부간선로", "내부순환로")
    by_name = {k: {} for k in targets}
    for f in sorted(glob.glob(os.path.join(SCRATCH, "osm_*.json"))):
        if "osm_kr_" in os.path.basename(f):
            continue
        d = json.load(open(f, encoding="utf-8"))
        for el in d.get("elements", []):
            if el.get("type") != "way":
                continue
            t = el.get("tags", {})
            nm = t.get("name", "") or ""
            if nm not in by_name:
                continue
            if t.get("tunnel") == "yes" or str(t.get("layer", "0")).startswith("-"):
                continue
            pts = [ll2xz(g["lat"], g["lon"]) for g in el.get("geometry", [])]
            if len(pts) >= 2:
                by_name[nm][el["id"]] = pts
    return by_name


def stitch_directed(segs):
    pool = [list(s) for s in segs]
    chains = []
    while pool:
        cur = pool.pop(0)
        changed = True
        while changed:
            changed = False
            d_end = dir_vec(cur[-2], cur[-1])
            d_beg = dir_vec(cur[0], cur[1])
            best = None
            best_score = -1.0
            for idx, s in enumerate(pool):
                # Directed: end of cur -> start of s with smooth collinear angle
                if math.hypot(cur[-1][0] - s[0][0], cur[-1][1] - s[0][1]) < 6.0:
                    dn = dir_vec(s[0], s[1])
                    dot = d_end[0] * dn[0] + d_end[1] * dn[1]
                    if dot > 0.72 and dot > best_score:
                        best_score = dot
                        best = (idx, "append")
                # Directed: end of s -> start of cur
                if math.hypot(s[-1][0] - cur[0][0], s[-1][1] - cur[0][1]) < 6.0:
                    dn = dir_vec(s[-2], s[-1])
                    dot = d_beg[0] * dn[0] + d_beg[1] * dn[1]
                    if dot > 0.72 and dot > best_score:
                        best_score = dot
                        best = (idx, "prepend")
            if best:
                idx, mode = best
                s = pool.pop(idx)
                cur = (cur + s[1:]) if mode == "append" else (s[:-1] + cur)
                changed = True
        chains.append(cur)
    return chains


def resample_2d(pts, step=45.0):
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


def in_carved_water(x, z_south):
    i = int(round((x - XMIN) / CCELL))
    j = int(round((YMAX + z_south) / CCELL))
    ny, nx = HAN_CARVE.shape
    if 0 <= i < nx and 0 <= j < ny:
        return bool(HAN_CARVE[j, i] > 0 or STREAM_CARVE[j, i] > 0)
    return False


def load_road_surfaces():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for fn in sorted(os.listdir(MODELS_DIR)):
        if (fn.startswith("city-") or fn == "seoul-hanriver-bridges.glb") and fn.endswith(".glb"):
            bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS_DIR, fn))
    surfaces = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        if any(k in o.name for k in ("Roads", "Bridges", "Terrain", "SeoulHanRiver")):
            surfaces.append(o)
    return surfaces


def sample_road_y(objs, x, z_south):
    bx, by = x, -z_south
    best_road = None
    best_bridge = None
    best_terr = None
    for o in objs:
        inv = o.matrix_world.inverted()
        direc = (inv.to_3x3() @ Vector((0, 0, -1.0))).normalized()
        mats = o.data.materials
        is_road = "Roads" in o.name
        is_bridge = ("Bridge" in o.name) or ("SeoulHanRiver" in o.name)
        zs = 350.0
        for _ in range(8):
            ok, loc, _, fidx = o.ray_cast(inv @ Vector((bx, by, zs)), direc)
            if not ok:
                break
            wz = (o.matrix_world @ loc).z
            mname = (
                mats[o.data.polygons[fidx].material_index].name
                if (fidx < len(o.data.polygons) and o.data.polygons[fidx].material_index < len(mats) and mats[o.data.polygons[fidx].material_index])
                else ""
            )
            if any(k in mname for k in SKIP_MATS):
                zs = wz - 0.25
                continue
            if is_road:
                if best_road is None or wz > best_road:
                    best_road = wz
            elif is_bridge:
                if best_bridge is None or wz > best_bridge:
                    best_bridge = wz
            else:
                if best_terr is None or wz > best_terr:
                    best_terr = wz
            break
    if best_road is not None and best_road > -24.5:
        return best_road + 0.14
    if best_bridge is not None and best_bridge > -24.5:
        return best_bridge + 0.18
    if best_terr is not None and best_terr > -24.5:
        return best_terr + 0.25
    return None


def smooth_expressway_pts(pts2d, objs):
    raw = []
    waters = []
    for x, z in pts2d:
        y = sample_road_y(objs, x, z)
        raw.append(y)
        waters.append(in_carved_water(x, z))
    valid = [i for i, v in enumerate(raw) if v is not None]
    if len(valid) < 8:
        return []
    ys = list(raw)
    n = len(ys)
    for i in range(n):
        if ys[i] is not None:
            continue
        p = max((v for v in valid if v < i), default=None)
        q = min((v for v in valid if v > i), default=None)
        if p is not None and q is not None:
            t = (i - p) / (q - p)
            ys[i] = ys[p] * (1.0 - t) + ys[q] * t
        elif p is not None:
            ys[i] = ys[p]
        else:
            ys[i] = ys[q]
        if waters[i] and ys[i] < -23.2:
            ys[i] = -21.5

    # Reject crossing bridge ramps spiking abruptly > 3.8m above local lower envelope
    clean = list(ys)
    for i in range(n):
        lo, hi = max(0, i - 5), min(n, i + 6)
        win = sorted(ys[lo:hi])
        env = win[max(0, len(win) // 4)]
        if clean[i] > env + 3.8:
            clean[i] = env + 1.0

    # Highway max vertical slope clamp (~3.5% max) + 5-tap smooth
    for _ in range(3):
        for i in range(1, n):
            d = math.hypot(pts2d[i][0] - pts2d[i - 1][0], pts2d[i][1] - pts2d[i - 1][1])
            md = max(0.4, min(2.2, 0.035 * d))
            clean[i] = max(clean[i - 1] - md, min(clean[i - 1] + md, clean[i]))
        for i in range(n - 2, -1, -1):
            d = math.hypot(pts2d[i + 1][0] - pts2d[i][0], pts2d[i + 1][1] - pts2d[i][1])
            md = max(0.4, min(2.2, 0.035 * d))
            clean[i] = max(clean[i + 1] - md, min(clean[i + 1] + md, clean[i]))

    w = [0.1, 0.2, 0.4, 0.2, 0.1]
    sm = list(clean)
    for _ in range(2):
        prev = list(sm)
        for i in range(n):
            acc = wsum = 0.0
            for k, wt in enumerate(w):
                j = i + k - 2
                if 0 <= j < n:
                    acc += prev[j] * wt
                    wsum += wt
            val = acc / wsum
            if waters[i]:
                val = max(val, -23.0)
            sm[i] = val

    return [[round(pts2d[i][0], 2), round(sm[i], 2), round(pts2d[i][1], 2)] for i in range(n)]


def main():
    by_name = load_osm_expressways()
    objs = load_road_surfaces()
    print(f"Loaded {len(objs)} road/bridge surfaces.", flush=True)

    quotas = [("강변북로", 7), ("올림픽대로", 7), ("동부간선로", 3), ("내부순환로", 3)]
    added = []
    seen = set()
    for nm, limit in quotas:
        chains = [c for c in stitch_directed(by_name[nm].values()) if plen(c) >= 1800]
        chains.sort(key=plen, reverse=True)
        picked = 0
        for c in chains:
            if picked >= limit:
                break
            clipped = [p for p in c if -16800 <= p[0] <= 14800 and -13000 <= p[1] <= 10000]
            if len(clipped) < 3:
                continue
            pts2d = resample_2d(clipped, step=45.0)
            snapped = smooth_expressway_pts(pts2d, objs)
            if len(snapped) < 20:
                continue
            sig = (round(snapped[0][0], -2), round(snapped[0][2], -2), round(snapped[-1][0], -2), round(snapped[-1][2], -2))
            if sig in seen:
                continue
            seen.add(sig)
            tlen = sum(math.hypot(snapped[i + 1][0] - snapped[i][0], snapped[i + 1][2] - snapped[i][2]) for i in range(len(snapped) - 1))
            if tlen < 1600:
                continue
            added.append(snapped)
            picked += 1
            print(f"ADDED EXPRESSWAY {nm}: pts={len(snapped)} len={tlen:.0f}m minY={min(p[1] for p in snapped):.2f} maxY={max(p[1] for p in snapped):.2f}", flush=True)

    js_path = os.path.join(REPO_ROOT, "src", "data", "seoul-traffic.js")
    txt = open(js_path, "r", encoding="utf-8").read()
    m_tr = "export const SEOUL_TRAFFIC_ROUTES = "
    m_rn = "export const SEOUL_TRAIN_ROUTES = "
    i0 = txt.index(m_tr) + len(m_tr)
    i1 = txt.index(m_rn)
    tr_str = txt[i0:i1].strip()
    if tr_str.endswith(";"):
        tr_str = tr_str[:-1]
    existing_tr = json.loads(tr_str)
    base_tr = existing_tr[:250]
    merged_tr = base_tr + added
    new_txt = txt[:i0] + json.dumps(merged_tr, separators=(",", ":")) + ";\n\n" + txt[i1:]
    open(js_path, "w", encoding="utf-8").write(new_txt)
    print(f"UPDATED SEOUL_TRAFFIC_ROUTES: {len(base_tr)} -> {len(merged_tr)} routes!", flush=True)


if __name__ == "__main__":
    main()
