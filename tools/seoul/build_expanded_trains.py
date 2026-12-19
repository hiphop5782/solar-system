import glob
import json
import math
import os
import bpy
from mathutils import Vector

REPO_ROOT = r"c:\Users\PC\Documents\gemini-workspace\solar-system"
SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
MODELS_DIR = os.path.join(REPO_ROOT, "src", "assets", "models")
META = json.load(open(os.path.join(REPO_ROOT, "src", "assets", "terrain", "seoul-terrain.json"), encoding="utf-8"))
LAT0, LON0 = META["lat0"], META["lon0"]
COS_LAT = math.cos(math.radians(LAT0))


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


def sample_rail_y(objs, x, z_south):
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
        is_bridge = "Bridge" in o.name
        z_start = 350.0
        for _ in range(4):
            ok, loc, _, fidx = o.ray_cast(inv @ Vector((bx, by, z_start)), direc)
            if not ok:
                break
            wz = (o.matrix_world @ loc).z
            mname = mats[o.data.polygons[fidx].material_index].name if (fidx < len(o.data.polygons) and o.data.polygons[fidx].material_index < len(mats) and mats[o.data.polygons[fidx].material_index]) else ""
            if "Catenary" in mname:
                z_start = wz - 0.15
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
    if best_rail_z is not None:
        return best_rail_z + 0.15
    if best_bridge_z is not None:
        return best_bridge_z + 0.30
    if best_terr_z is not None:
        return best_terr_z + 0.36
    return None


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
            pts2d = resample_2d(c, step=40.0)
            # Clip strictly within loaded Seoul domain [-17000..15000, -13000..10500]
            snapped = []
            for x, z in pts2d:
                if not (-17200 <= x <= 15200 and -13200 <= z <= 10200):
                    continue
                y = sample_rail_y(objs, x, z)
                if y is None:
                    continue
                # If elevated metro line (2/3/4/7) dips near river water (-26m) where bridge wasn't hit, clamp above bridge deck
                if y < -22.0:
                    y = -13.5
                snapped.append([round(x, 2), round(y, 2), round(z, 2)])
            if len(snapped) < 12:
                continue
            # Smooth Y vertically so bridge transitions are silky
            ys = [p[1] for p in snapped]
            for i in range(len(snapped)):
                lo, hi = max(0, i - 1), min(len(ys), i + 2)
                snapped[i][1] = round(sum(ys[lo:hi]) / (hi - lo), 2)
            # Compute cumulative len
            tlen = sum(math.hypot(snapped[i+1][0]-snapped[i][0], snapped[i+1][2]-snapped[i][2]) for i in range(len(snapped)-1))
            if tlen < 1200:
                continue
            sig = (round(snapped[0][0], -2), round(snapped[0][2], -2), round(snapped[-1][0], -2), round(snapped[-1][2], -2))
            if sig in seen_sigs:
                continue
            seen_sigs.add(sig)
            # Add opposing train on same route in reverse direction if very long or Han River crossing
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

    # Append cleanly to src/data/seoul-traffic.js (preserving existing 8 routes)
    js_path = os.path.join(REPO_ROOT, "src", "data", "seoul-traffic.js")
    txt = open(js_path, "r", encoding="utf-8").read()
    marker = "export const SEOUL_TRAIN_ROUTES = "
    idx = txt.index(marker) + len(marker)
    arr_str = txt[idx:].strip()
    if arr_str.endswith(";"):
        arr_str = arr_str[:-1]
    existing = json.loads(arr_str)
    # Keep original 8 routes (strip any previously added >8 if re-running cleanly)
    base_routes = existing[:8]
    merged = base_routes + new_routes
    new_txt = txt[:idx] + json.dumps(merged, separators=(",", ":")) + ";\n"
    open(js_path, "w", encoding="utf-8").write(new_txt)
    print(f"UPDATED {js_path}: {len(base_routes)} -> {len(merged)} total train routes!", flush=True)


if __name__ == "__main__":
    main()
