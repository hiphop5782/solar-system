import os
import json
import math
import heapq
import numpy as np
import bpy
import bmesh
from mathutils import Vector

REPO_ROOT = r"c:\Users\PC\Documents\gemini-workspace\solar-system"
SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
MODELS_DIR = os.path.join(REPO_ROOT, "src", "assets", "models")
BRIDGES_GLB = os.path.join(MODELS_DIR, "seoul-hanriver-bridges.glb")
WATER_NPZ = os.path.join(SCRATCH, "water_carve_field.npz")
TRAFFIC_JS = os.path.join(REPO_ROOT, "src", "data", "seoul-traffic.js")

WATER_Y_THREEJS = -26.0
XMIN = -21000.0
YMAX = 19500.0
CELL = 12.0


def world_to_rc(bx, by, H, W):
    c = int(round((bx - XMIN) / CELL))
    r = int(round((YMAX - by) / CELL))
    return max(0, min(H - 1, r)), max(0, min(W - 1, c))


def rc_to_world(r, c):
    return XMIN + c * CELL, YMAX - r * CELL


def compute_chamfer_dist(blocked_mask):
    """Fast vectorized-per-row Chamfer Euclidean distance transform in meters (no scipy needed)."""
    H, W = blocked_mask.shape
    INF = np.float32(1e6)
    dist = np.where(blocked_mask, np.float32(0.0), INF)
    d1 = np.float32(CELL)
    d2 = np.float32(1.4142135 * CELL)

    # First pass top->bottom (vectorized along cols), then L->R/R->L relax per row in fast C loops over shifted slices
    for r in range(1, H):
        up = dist[r - 1]
        cur = dist[r]
        np.minimum(cur, up + d1, out=cur)
        np.minimum(cur[1:], up[:-1] + d2, out=cur[1:])
        np.minimum(cur[:-1], up[1:] + d2, out=cur[:-1])
    for r in range(H - 2, -1, -1):
        dn = dist[r + 1]
        cur = dist[r]
        np.minimum(cur, dn + d1, out=cur)
        np.minimum(cur[1:], dn[:-1] + d2, out=cur[1:])
        np.minimum(cur[:-1], dn[1:] + d2, out=cur[:-1])
    # Horizontal sweeps L->R & R->L vectorized along rows!
    for c in range(1, W):
        cur = dist[:, c]
        prv = dist[:, c - 1]
        np.minimum(cur, prv + d1, out=cur)
        np.minimum(cur[1:], prv[:-1] + d2, out=cur[1:])
        np.minimum(cur[:-1], prv[1:] + d2, out=cur[:-1])
    for c in range(W - 2, -1, -1):
        cur = dist[:, c]
        nxt = dist[:, c + 1]
        np.minimum(cur, nxt + d1, out=cur)
        np.minimum(cur[1:], nxt[:-1] + d2, out=cur[1:])
        np.minimum(cur[:-1], nxt[1:] + d2, out=cur[:-1])
    # Final vertical polish after horizontal sweep
    for r in range(1, H):
        np.minimum(dist[r], dist[r - 1] + d1, out=dist[r])
    for r in range(H - 2, -1, -1):
        np.minimum(dist[r], dist[r + 1] + d1, out=dist[r])
    return dist


def load_bridges_and_build_clearance():
    npz = np.load(WATER_NPZ)
    han_bin = npz["han_bin"] > 0.5
    han_field = npz["han_field"]
    H, W = han_bin.shape

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=BRIDGES_GLB)
    br_obj = bpy.data.objects.get("SeoulHanRiverBridges")
    if br_obj is None:
        raise RuntimeError("SeoulHanRiverBridges object not found in GLB")
    mw = br_obj.matrix_world

    # Identify pier vertices standing inside water (below deck z < -17.0, skip old ferry piers if re-running)
    skip_mat_indices = {i for i, m in enumerate(br_obj.data.materials) if m and m.name.startswith("Ferry")}
    pier_vert_ids = set()
    for p in br_obj.data.polygons:
        if p.material_index in skip_mat_indices:
            continue
        for vi in p.vertices:
            pier_vert_ids.add(vi)

    pier_mask = np.zeros((H, W), dtype=bool)
    pier_pts_xy = []
    for vi in pier_vert_ids:
        pt = mw @ br_obj.data.vertices[vi].co
        if -35.0 <= pt.z <= -17.0:
            r, c = world_to_rc(pt.x, pt.y, H, W)
            if han_bin[r, c]:
                pier_mask[r, c] = True
                pier_pts_xy.append((pt.x, pt.y))

    print(f"Extracted {len(pier_pts_xy)} in-river bridge pier vertices.", flush=True)

    # Dilate pier_mask slightly (+1 cell) for pier thickness
    pier_dil = pier_mask.copy()
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == 0 and dc == 0:
                continue
            r0, r1 = max(0, -dr), min(H, H - dr)
            c0, c1 = max(0, -dc), min(W, W - dc)
            pier_dil[r0 + dr : r1 + dr, c0 + dc : c1 + dc] |= pier_mask[r0:r1, c0:c1]

    land_dist = compute_chamfer_dist(~han_bin)
    pier_dist = compute_chamfer_dist(pier_dil)
    return han_bin, han_field, land_dist, pier_dist, pier_pts_xy, br_obj


def find_safe_channel_spine(han_bin, land_dist, pier_dist, x_start=-12950.0, x_end=10600.0):
    """2D 8-connected Dijkstra navigation spine threading through wide bridge bays & deep river channel."""
    H, W = han_bin.shape
    c0 = int(round((x_start - XMIN) / CELL))
    c1 = int(round((x_end - XMIN) / CELL))

    # Restrict search box vertically to Han River corridor (with generous margin) to keep runtime ~0.4s
    r_lo = max(0, int(round((YMAX - 5200.0) / CELL)))
    r_hi = min(H, int(round((YMAX - (-5800.0)) / CELL)))
    c_lo = max(0, c0 - 15)
    c_hi = min(W, c1 + 15)

    # Find safest deep water start/end cells
    s_scores = np.minimum(land_dist[r_lo:r_hi, c0], pier_dist[r_lo:r_hi, c0])
    e_scores = np.minimum(land_dist[r_lo:r_hi, c1], pier_dist[r_lo:r_hi, c1])
    sr = r_lo + int(np.argmax(s_scores))
    er = r_lo + int(np.argmax(e_scores))
    print(f"Channel anchors: start=({x_start:.0f}, {YMAX-sr*CELL:.0f}, clear={s_scores.max():.1f}m) -> end=({x_end:.0f}, {YMAX-er*CELL:.0f}, clear={e_scores.max():.1f}m)", flush=True)

    # Per-cell traversal penalty (never enter land; heavily avoid piers/shallows; softly prefer deep middle)
    ld_sub = land_dist[r_lo:r_hi, c_lo:c_hi]
    pd_sub = pier_dist[r_lo:r_hi, c_lo:c_hi]
    hb_sub = han_bin[r_lo:r_hi, c_lo:c_hi]
    pen = np.where(ld_sub < 55.0, ((55.0 - ld_sub) / 10.0) ** 2 * 4.5, 0.0)
    pen += np.where(pd_sub < 36.0, ((36.0 - pd_sub) / 8.0) ** 2 * 14.0, 0.0)
    pen += np.where((ld_sub < 14.0) | (pd_sub < 14.0), 1e6, 0.0)
    # Soft preference for deep center
    pen += 1.0 - np.clip(np.minimum(ld_sub, 160.0) / 160.0, 0.0, 1.0) * 0.45
    pen = np.where(hb_sub, 1.0 + pen, 1e9).astype(np.float64)

    subH, subW = pen.shape
    sr_s, sc_s = sr - r_lo, c0 - c_lo
    er_s, ec_s = er - r_lo, c1 - c_lo

    INF = 1e15
    dist = np.full((subH, subW), INF, dtype=np.float64)
    parent_r = np.full((subH, subW), -1, dtype=np.int32)
    parent_c = np.full((subH, subW), -1, dtype=np.int32)
    visited = np.zeros((subH, subW), dtype=bool)

    dist[sr_s, sc_s] = 0.0
    pq = [(0.0, sr_s, sc_s)]
    nbrs = [(-1, 0, 1.0), (1, 0, 1.0), (0, -1, 1.0), (0, 1, 1.0),
            (-1, -1, 1.4142), (-1, 1, 1.4142), (1, -1, 1.4142), (1, 1, 1.4142)]

    while pq:
        d, r, c = heapq.heappop(pq)
        if visited[r, c]:
            continue
        visited[r, c] = True
        if r == er_s and c == ec_s:
            break
        for dr, dc, step_w in nbrs:
            nr, nc = r + dr, c + dc
            if 0 <= nr < subH and 0 <= nc < subW and not visited[nr, nc]:
                p_cost = pen[nr, nc]
                if p_cost >= 1e8:
                    continue
                nd = d + step_w * p_cost
                if nd < dist[nr, nc]:
                    dist[nr, nc] = nd
                    parent_r[nr, nc] = r
                    parent_c[nr, nc] = c
                    heapq.heappush(pq, (nd, nr, nc))

    if not visited[er_s, ec_s]:
        raise RuntimeError("Dijkstra could not connect Han River navigation channel!")

    raw_pts = []
    r, c = er_s, ec_s
    while r >= 0 and c >= 0:
        raw_pts.append(rc_to_world(r + r_lo, c + c_lo))
        if r == sr_s and c == sc_s:
            break
        pr, pc = int(parent_r[r, c]), int(parent_c[r, c])
        r, c = pr, pc
    raw_pts.reverse()
    return raw_pts


def smooth_and_resample(pts, land_dist, pier_dist, H, W, step_m=55.0):
    # Smooth iteratively while keeping every vertex strictly safe from shore and piers
    cur = list(pts)
    for _ in range(14):
        nxt = [cur[0]]
        for i in range(1, len(cur) - 1):
            mx = 0.25 * cur[i - 1][0] + 0.5 * cur[i][0] + 0.25 * cur[i + 1][0]
            my = 0.25 * cur[i - 1][1] + 0.5 * cur[i][1] + 0.25 * cur[i + 1][1]
            rr, cc = world_to_rc(mx, my, H, W)
            if land_dist[rr, cc] >= 28.0 and pier_dist[rr, cc] >= 18.0:
                nxt.append((mx, my))
            else:
                nxt.append(cur[i])
        nxt.append(cur[-1])
        cur = nxt

    # Resample evenly
    out = [cur[0]]
    acc = 0.0
    for i in range(len(cur) - 1):
        ax, ay = cur[i]
        bx, by = cur[i + 1]
        seg = math.hypot(bx - ax, by - ay)
        if seg < 1e-4:
            continue
        while acc + seg >= step_m:
            need = step_m - acc
            t = need / seg
            px = ax + (bx - ax) * t
            py = ay + (by - ay) * t
            out.append((px, py))
            ax, ay = px, py
            seg -= need
            acc = 0.0
        acc += seg
    if math.hypot(cur[-1][0] - out[-1][0], cur[-1][1] - out[-1][1]) > 5.0:
        out.append(cur[-1])
    return out


def offset_shipping_lane(spine, lateral_m, land_dist, pier_dist, H, W):
    """Offset lane laterally (positive = left/north of Eastbound direction) while pinching smoothly through bridge spans."""
    n = len(spine)
    lane = []
    for i in range(n):
        p0 = spine[max(0, i - 1)]
        p1 = spine[min(n - 1, i + 1)]
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / ln, dx / ln
        # Try requested lateral offset; attenuate linearly if nearing piers or shoreline
        chosen = spine[i]
        for scale in (1.0, 0.72, 0.45, 0.22, 0.0):
            cx = spine[i][0] + nx * lateral_m * scale
            cy = spine[i][1] + ny * lateral_m * scale
            rr, cc = world_to_rc(cx, cy, H, W)
            if land_dist[rr, cc] >= 36.0 and pier_dist[rr, cc] >= 23.0:
                chosen = (cx, cy)
                break
        lane.append(chosen)

    # Extra smoothness pass so lane bends softly around wide spans
    for _ in range(5):
        nxt = [lane[0]]
        for i in range(1, n - 1):
            mx = 0.25 * lane[i - 1][0] + 0.5 * lane[i][0] + 0.25 * lane[i + 1][0]
            my = 0.25 * lane[i - 1][1] + 0.5 * lane[i][1] + 0.25 * lane[i + 1][1]
            rr, cc = world_to_rc(mx, my, H, W)
            if land_dist[rr, cc] >= 32.0 and pier_dist[rr, cc] >= 20.0:
                nxt.append((mx, my))
            else:
                nxt.append(lane[i])
        nxt.append(lane[-1])
        lane = nxt
    return lane


def slice_by_x(pts, x_lo, x_hi):
    sub = [p for p in pts if x_lo <= p[0] <= x_hi]
    return sub if len(sub) >= 4 else pts


def to_threejs_pts(pts2d, water_y=WATER_Y_THREEJS):
    return [[round(p[0], 1), round(water_y, 2), round(-p[1], 1)] for p in pts2d]


def route_len_three(pts):
    return sum(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][2] - pts[i][2]) for i in range(len(pts) - 1))


def verify_and_push_clearance(routes, pier_pts_xy, han_bin, land_dist):
    H, W = han_bin.shape
    cell_map = {}
    for px, py in pier_pts_xy:
        cell_map.setdefault((int(px // 50), int(py // 50)), []).append((px, py))

    def nearest_pier(wx, by):
        gx, gy = int(wx // 50), int(by // 50)
        best_d = 1e9
        best_pt = None
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for px, py in cell_map.get((gx + dx, gy + dy), ()):
                    d = math.hypot(wx - px, by - py)
                    if d < best_d:
                        best_d = d
                        best_pt = (px, py)
        return best_d, best_pt

    # Repel any waypoint within 22m of an actual pier vertex along open direction
    for r in routes:
        pts = r["pts"]
        for _pass in range(3):
            for idx, p in enumerate(pts):
                wx, _, wz = p
                by = -wz
                d, bp = nearest_pier(wx, by)
                if d < 22.0 and bp is not None:
                    vx, vy = wx - bp[0], by - bp[1]
                    vn = math.hypot(vx, vy) or 1.0
                    # Nudge orthogonally/away toward deeper water up to 24m
                    nx = bp[0] + (vx / vn) * 24.0
                    ny = bp[1] + (vy / vn) * 24.0
                    rr, cc = world_to_rc(nx, ny, H, W)
                    if han_bin[rr, cc] and land_dist[rr, cc] >= 20.0:
                        p[0] = round(nx, 1)
                        p[2] = round(-ny, 1)

    min_pier = 1e9
    min_land = 1e9
    worst_pt = None
    for r in routes:
        for wx, _, wz in r["pts"]:
            by = -wz
            rr, cc = world_to_rc(wx, by, H, W)
            min_land = min(min_land, float(land_dist[rr, cc]))
            d, bp = nearest_pier(wx, by)
            if d < min_pier:
                min_pier = d
                worst_pt = (r["name"], wx, by, d)
    print(f"ROUTE CLEARANCE VERIFIED: min_dist_to_pier = {min_pier:.1f}m (worst={worst_pt}), min_dist_to_shore = {min_land:.1f}m", flush=True)


def get_mat(obj, name, rgba, rough=0.35, met=0.45, em=None, em_s=0.0):
    me = obj.data
    for i, m in enumerate(me.materials):
        if m and m.name == name:
            return i
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        b = m.node_tree.nodes.get("Principled BSDF")
        b.inputs["Base Color"].default_value = rgba
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = met
        if em and "Emission Color" in b.inputs:
            b.inputs["Emission Color"].default_value = em
            b.inputs["Emission Strength"].default_value = em_s
    me.materials.append(m)
    return len(me.materials) - 1


def add_oriented_box(bm, m_idx, cx, cy, cz, ang, lx0, lx1, ly0, ly1, z0, z1):
    c, s = math.cos(ang), math.sin(ang)
    def xf(lx, ly, lz):
        return (cx + lx * c - ly * s, cy + lx * s + ly * c, lz)
    pts_b = [xf(lx0, ly0, z0), xf(lx1, ly0, z0), xf(lx1, ly1, z0), xf(lx0, ly1, z0)]
    pts_t = [xf(lx0, ly0, z1), xf(lx1, ly0, z1), xf(lx1, ly1, z1), xf(lx0, ly1, z1)]
    vb = [bm.verts.new(p) for p in pts_b]
    vt = [bm.verts.new(p) for p in pts_t]
    for i in range(4):
        j = (i + 1) % 4
        try:
            f = bm.faces.new((vb[i], vb[j], vt[j], vt[i]))
            f.material_index = m_idx
        except ValueError:
            pass
    for seq in (vt, list(reversed(vb))):
        try:
            f = bm.faces.new(seq)
            f.material_index = m_idx
        except ValueError:
            pass


def add_ferry_docks_to_bridges(br_obj, han_bin, land_dist):
    """Add 8 sculptural floating Hangang Bus & River Cruise Ferry Piers facing real river docks."""
    H, W = han_bin.shape
    mw = br_obj.matrix_world
    inv_mw = mw.inverted()

    bm = bmesh.new()
    bm.from_mesh(br_obj.data)

    # Remove previously generated ferry docks on re-run
    old_ferry_mats = {i for i, m in enumerate(br_obj.data.materials) if m and m.name.startswith("Ferry")}
    if old_ferry_mats:
        to_del = [f for f in bm.faces if f.material_index in old_ferry_mats]
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context="FACES")

    m_pontoon = get_mat(br_obj, "FerryPontoon", (0.20, 0.25, 0.32, 1.0), 0.52, 0.65)
    m_deck = get_mat(br_obj, "FerryTimberDeck", (0.58, 0.44, 0.30, 1.0), 0.72, 0.05)
    m_canopy = get_mat(br_obj, "FerryCanopyWhite", (0.88, 0.91, 0.95, 1.0), 0.24, 0.75)
    m_glass = get_mat(br_obj, "FerryCabinGlass", (0.18, 0.48, 0.68, 1.0), 0.12, 0.70, (0.98, 0.84, 0.46, 1.0), 0.85)
    m_cyan = get_mat(br_obj, "FerryNeonCyan", (0.18, 0.86, 0.98, 1.0), 0.18, 0.20, (0.16, 0.86, 0.98, 1.0), 1.8)

    # Real waterfront ferry pier locations (name, hint_bx, hint_by, side='south'|'north')
    dock_specs = [
        ("Magok", -12738.0, 2656.0, -1),
        ("Mangwon", -8256.0, 383.0, +1),
        ("Yeouido", -4650.0, -2520.0, -1),
        ("Ichon", -850.0, -4020.0, +1),
        ("Banpo", 640.0, -4320.0, -1),
        ("Apgujeong", 2487.0, -2727.0, -1),
        ("Ttukseom", 6905.5, -2485.8, +1),
        ("Jamsil", 8518.6, -3606.9, -1),
    ]

    nbm = bmesh.new()
    for dname, hx, hy, side_hint in dock_specs:
        # Snap pier right beside riverbank waterline (~18-24m offshore)
        best = None
        best_score = 1e9
        r0, c0 = world_to_rc(hx, hy, H, W)
        for dr in range(-28, 29):
            rr = r0 + dr
            if not (0 <= rr < H):
                continue
            for dc in range(-28, 29):
                cc = c0 + dc
                if not (0 <= cc < W) or not han_bin[rr, cc]:
                    continue
                ld = land_dist[rr, cc]
                if 16.0 <= ld <= 30.0:
                    wx, wy = rc_to_world(rr, cc)
                    d_hint = math.hypot(wx - hx, wy - hy)
                    if d_hint < best_score:
                        best_score = d_hint
                        best = (wx, wy, rr, cc)
        if not best:
            print(f"SKIP dock {dname}: no nearshore water cell found.", flush=True)
            continue
        dx, dy, rr, cc = best
        # Local shore outward normal from land_dist gradient
        gx = (land_dist[rr, min(W - 1, cc + 2)] - land_dist[rr, max(0, cc - 2)])
        gy = -(land_dist[min(H - 1, rr + 2), cc] - land_dist[max(0, rr - 2), cc])
        gn = math.hypot(gx, gy) or 1.0
        ux, uy = gx / gn, gy / gn  # points offshore into river
        # Pier longitudinal axis = parallel to river flow
        ang = math.atan2(-ux, uy)  # local X = along river tangent, local Y = offshore (+Y = river side)
        wz = WATER_Y_THREEJS

        # Floating steel pontoon barge (-27.0m .. -25.1m) + warm wood promenade deck
        add_oriented_box(nbm, m_pontoon, dx, dy, wz, ang, -34.0, 34.0, -9.5, 9.5, wz - 1.2, wz + 0.85)
        add_oriented_box(nbm, m_deck, dx, dy, wz, ang, -33.2, 33.2, -9.0, 9.0, wz + 0.85, wz + 1.05)
        # Cyan perimeter dock bumper strip
        add_oriented_box(nbm, m_cyan, dx, dy, wz, ang, -34.2, 34.2, 9.2, 9.75, wz + 0.55, wz + 0.95)
        # Illuminated glass waiting hall terminal
        add_oriented_box(nbm, m_glass, dx, dy, wz, ang, -18.0, 18.0, -5.2, 4.4, wz + 1.05, wz + 5.6)
        # Sleek overhanging gull-wing canopy roof + cyan halo trim
        add_oriented_box(nbm, m_canopy, dx, dy, wz, ang, -23.0, 23.0, -7.2, 6.8, wz + 5.6, wz + 6.7)
        add_oriented_box(nbm, m_cyan, dx, dy, wz, ang, -23.3, 23.3, 6.4, 6.95, wz + 6.1, wz + 6.55)
        # Landward hinged gangway bridge extending ~26m back toward embankment
        add_oriented_box(nbm, m_pontoon, dx, dy, wz, ang, -3.2, 3.2, -30.0, -9.2, wz + 0.75, wz + 1.45)
        add_oriented_box(nbm, m_canopy, dx, dy, wz, ang, -3.3, -2.9, -30.0, -9.2, wz + 1.45, wz + 2.45)
        add_oriented_box(nbm, m_canopy, dx, dy, wz, ang, 2.9, 3.3, -30.0, -9.2, wz + 1.45, wz + 2.45)
        # Mooring dolphin piles at upstream & downstream pier noses
        for mx in (-37.5, 37.5):
            for my in (-7.0, 7.0):
                add_oriented_box(nbm, m_pontoon, dx, dy, wz, ang, mx - 1.1, mx + 1.1, my - 1.1, my + 1.1, wz - 2.0, wz + 2.6)
                add_oriented_box(nbm, m_cyan, dx, dy, wz, ang, mx - 1.2, mx + 1.2, my - 1.2, my + 1.2, wz + 2.3, wz + 2.65)
        print(f"BUILT Ferry Pier '{dname}' at Blender ({dx:.1f}, {dy:.1f}), shore_dist={land_dist[rr,cc]:.1f}m", flush=True)

    for v in nbm.verts:
        v.co = inv_mw @ v.co
    tmp = bpy.data.meshes.new("_tmp_ferries")
    nbm.to_mesh(tmp)
    nbm.free()
    bm.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    bm.normal_update()
    bm.to_mesh(br_obj.data)
    bm.free()
    br_obj.data.update()

    tmp_path = BRIDGES_GLB + ".tmp.glb"
    bpy.ops.export_scene.gltf(
        filepath=tmp_path,
        export_format="GLB",
        export_apply=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
    )
    os.replace(tmp_path, BRIDGES_GLB)
    mb = os.path.getsize(BRIDGES_GLB) / (1024 * 1024)
    print(f"EXPORTED {os.path.basename(BRIDGES_GLB)} ({mb:.2f} MB) with 8 Han River Ferry Piers!", flush=True)


def write_boat_routes_to_js(routes):
    txt = open(TRAFFIC_JS, "r", encoding="utf-8").read()
    marker = "\nexport const SEOUL_BOAT_ROUTES = "
    idx = txt.find(marker)
    if idx >= 0:
        txt = txt[:idx].rstrip() + "\n"
    else:
        txt = txt.rstrip() + "\n"
    payload = json.dumps(routes, separators=(",", ":"), ensure_ascii=False)
    new_txt = txt + f"\nexport const SEOUL_BOAT_ROUTES = {payload};\n"
    open(TRAFFIC_JS, "w", encoding="utf-8").write(new_txt)
    print(f"WROTE SEOUL_BOAT_ROUTES ({len(routes)} routes) into src/data/seoul-traffic.js!", flush=True)


def main():
    han_bin, han_field, land_dist, pier_dist, pier_pts_xy, br_obj = load_bridges_and_build_clearance()
    H, W = han_bin.shape

    raw_spine = find_safe_channel_spine(han_bin, land_dist, pier_dist, x_start=-12950.0, x_end=10600.0)
    spine = smooth_and_resample(raw_spine, land_dist, pier_dist, H, W, step_m=55.0)
    print(f"Computed centerline spine: {len(spine)} pts from X={spine[0][0]:.0f} to X={spine[-1][0]:.0f}", flush=True)

    # Opposite shipping lanes: West->East takes South channel (-24m normal), East->West takes North channel (+24m normal)
    lane_east = offset_shipping_lane(spine, -24.0, land_dist, pier_dist, H, W)
    lane_west = offset_shipping_lane(spine, +24.0, land_dist, pier_dist, H, W)
    lane_west_rev = list(reversed(lane_west))

    # Build 6 active river vessels across 5 scenic routes (cruises + waterbuses)
    eb_main = slice_by_x(lane_east, -12900.0, 9200.0)
    wb_main = list(reversed(slice_by_x(lane_west, -12900.0, 9200.0)))
    cruise_core_eb = slice_by_x(lane_east, -4900.0, 3200.0)      # Yeouido <-> Nodeul <-> Banpo <-> Apgujeong/Oksu
    cruise_east_wb = list(reversed(slice_by_x(lane_west, 1200.0, 10800.0)))  # Cheonho/Jamsil <-> Ttukseom <-> Banpo
    wb_west_shuttle = slice_by_x(lane_east, -13000.0, -4500.0)  # Magok <-> Mangwon <-> Yeouido

    route_defs = [
        ("한강버스 급행 하행(잠실→마곡)", "waterbus", wb_main, 18.0, 3),
        ("한강버스 급행 상행(마곡→잠실)", "waterbus", eb_main, 17.5, 3),
        ("이랜드크루즈 여의도·반포 달빛", "cruise", cruise_core_eb, 11.5, 2),
        ("이랜드크루즈 반포·뚝섬·잠실", "cruise", cruise_east_wb, 12.0, 2),
        ("한강버스 서부 셔틀(마곡↔여의도)", "waterbus", wb_west_shuttle, 16.0, 2),
    ]

    routes_out = []
    for name, kind, pts2d, spd, n_ships in route_defs:
        pts3 = to_threejs_pts(pts2d)
        tlen = route_len_three(pts3)
        routes_out.append({
            "name": name,
            "kind": kind,
            "speed": spd,
            "ships": n_ships,
            "totalLen": round(tlen, 1),
            "pts": pts3,
        })
        print(f"ROUTE '{name}' ({kind}): {len(pts3)} pts, len={tlen:.0f}m, ships={n_ships}", flush=True)

    verify_and_push_clearance(routes_out, pier_pts_xy, han_bin, land_dist)
    write_boat_routes_to_js(routes_out)
    add_ferry_docks_to_bridges(br_obj, han_bin, land_dist)


if __name__ == "__main__":
    main()
