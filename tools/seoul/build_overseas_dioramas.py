import argparse
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

import build_kr_stage2 as st2

SCRATCH = r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch"
ORIG_DIR = os.path.join(SCRATCH, "overseas_orig")
MODELS_DIR = os.path.abspath(os.path.join(TOOLS_DIR, "../../src/assets/models"))

# (key, lat0, lon0, x_min, x_max, y_min, y_max, is_coastal, water_elev_hint)
OVERSEAS_SPECS = [
    ("paris-eiffel", 48.8584, 2.2945, -1060.0, 1060.0, -1060.0, 1060.0, False, 27.5),
    ("london-bigben", 51.5007, -0.1246, -1060.0, 1060.0, -1060.0, 1060.0, False, 2.0),
    ("tokyo-tower", 35.6586, 139.7454, -1060.0, 1060.0, -1060.0, 1060.0, False, 2.0),
    ("sydney-opera", -33.8568, 151.2153, -1060.0, 1060.0, -1060.0, 1060.0, True, 0.0),
    ("ny-liberty", 40.6892, -74.0445, -1060.0, 1060.0, -1060.0, 1060.0, True, 0.0),
    ("rome-colosseum", 41.8902, 12.4922, -1060.0, 1060.0, -1060.0, 1060.0, False, 15.0),
    ("agra-tajmahal", 27.1751, 78.0421, -1060.0, 1060.0, -1060.0, 1060.0, False, 152.0),
    ("giza-pyramid", 29.9792, 31.1342, -1060.0, 1060.0, -1060.0, 1060.0, False, 18.0),
    ("rio-christ", -22.9519, -43.2105, -1060.0, 1060.0, -1060.0, 1060.0, False, 0.0),
]

# Exclusion circles [(cx, cy, r), ...] where OSM buildings are removed so hero monuments stand cleanly
CLEAR_CIRCLES = {
    "paris-eiffel": [(0.0, 0.0, 88.0)],
    "london-bigben": [(0.0, 0.0, 26.0), (353.8, 289.4, 52.0)],
    "tokyo-tower": [(0.0, 0.0, 56.0)],
    "sydney-opera": [(0.0, 0.0, 96.0)],
    "ny-liberty": [(0.0, 0.0, 58.0)],
    "rome-colosseum": [(0.0, 0.0, 104.0)],
    "agra-tajmahal": [(0.0, 0.0, 74.0), (0.0, -45.0, 22.0)],
    "giza-pyramid": [(0.0, 0.0, 130.0), (-335.0, -355.0, 122.0), (-625.0, -745.0, 68.0), (330.0, -435.0, 52.0)],
    "rio-christ": [(-146.1, 48.7, 48.0), (0.0, 0.0, 32.0)],
}

DROP_OBJS = {
    "paris-eiffel": {"ParkBase", "ChampDeMarsPool"},
    "london-bigben": {"Ground", "ThamesRiver", "PalaceWing"},
    "tokyo-tower": {"Park"},
    "sydney-opera": {"Harbor"},
    "ny-liberty": {"HarborWater", "LibertyIsland"},
    "rome-colosseum": {"Piazza"},
    "agra-tajmahal": {"GardenBase"},
    "giza-pyramid": {"DesertBase"},
    "rio-christ": {"MountainBase"},
}


def median(vals):
    s = sorted(vals)
    return s[len(s) // 2] if s else 0.0


def prepare_filtered_osm_and_elev(key, lat0, lon0, water_hint):
    safe_key = key.replace("-", "_")
    ov_key = f"ov_{safe_key}"
    osm_in = os.path.join(SCRATCH, f"osm_{safe_key}.json")
    elev_in = os.path.join(SCRATCH, f"elev_{safe_key}.json")
    osm_out = os.path.join(SCRATCH, f"osm_{ov_key}.json")
    elev_out = os.path.join(SCRATCH, f"elev_{ov_key}.json")

    cos_lat = math.cos(math.radians(lat0))
    circles = CLEAR_CIRCLES.get(key, [])

    with open(osm_in, "r", encoding="utf-8") as f:
        osm_data = json.load(f)

    def to_xy(pt):
        return ((pt["lon"] - lon0) * 111320.0 * cos_lat, (pt["lat"] - lat0) * 111320.0)

    def in_clear(pts):
        if not pts:
            return False
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        for kx, ky, r in circles:
            if math.hypot(cx - kx, cy - ky) < r:
                return True
        return False

    filtered = []
    skipped = 0
    for el in osm_data.get("elements", []):
        t = el.get("tags", {}) or {}
        if el.get("type") == "way" and (t.get("building") or t.get("building:part")):
            pts = [to_xy(g) for g in el.get("geometry", [])]
            if in_clear(pts):
                skipped += 1
                continue
        if el.get("type") == "relation" and (t.get("building") or t.get("building:part")):
            mems = el.get("members", [])
            pts = [to_xy(g) for m in mems for g in m.get("geometry", [])]
            if in_clear(pts):
                skipped += 1
                continue
        filtered.append(el)

    with open(osm_out, "w", encoding="utf-8") as f:
        json.dump({"elements": filtered, "pois": []}, f, ensure_ascii=False)

    with open(elev_in, "r", encoding="utf-8") as f:
        ev = json.load(f)

    nx, nz = ev["nx"], ev["nz"]
    gx0, gx1 = ev["x_min"], ev["x_max"]
    gy0, gy1 = ev["y_min"], ev["y_max"]
    grid = list(ev["elevations"])

    # Smooth out SRTM30m tower/monument radar spikes on flat plateaus/parks
    if key in ("paris-eiffel", "tokyo-tower"):
        ring = []
        for j in range(nz):
            y = gy1 - (gy1 - gy0) * (j / (nz - 1))
            for i in range(nx):
                x = gx0 + (gx1 - gx0) * (i / (nx - 1))
                d = math.hypot(x, y)
                if 130.0 <= d <= 260.0:
                    ring.append(grid[j * nx + i])
        cap = median(ring) + 1.5
        for j in range(nz):
            y = gy1 - (gy1 - gy0) * (j / (nz - 1))
            for i in range(nx):
                x = gx0 + (gx1 - gx0) * (i / (nx - 1))
                if math.hypot(x, y) <= 135.0 and grid[j * nx + i] > cap:
                    grid[j * nx + i] = cap
    elif key == "agra-tajmahal":
        ring = []
        for j in range(nz):
            y = gy1 - (gy1 - gy0) * (j / (nz - 1))
            for i in range(nx):
                x = gx0 + (gx1 - gx0) * (i / (nx - 1))
                d = math.hypot(x, y)
                if 90.0 <= d <= 165.0:
                    ring.append(grid[j * nx + i])
        if ring:
            cap = median(ring) + 1.0
            for j in range(nz):
                y = gy1 - (gy1 - gy0) * (j / (nz - 1))
                for i in range(nx):
                    x = gx0 + (gx1 - gx0) * (i / (nx - 1))
                    if math.hypot(x, y) <= 72.0 and grid[j * nx + i] > cap:
                        grid[j * nx + i] = cap
    elif key == "giza-pyramid":
        # SRTM30m year-2000 radar includes the +138m limestone mass of Khufu & Khafre!
        # Clamp inside each pyramid's radius to the surrounding plateau bedrock median.
        pyramids = [(0.0, 0.0, 145.0, 165.0, 240.0), (-335.0, -355.0, 135.0, 155.0, 230.0), (-625.0, -745.0, 82.0, 100.0, 175.0)]
        for px, py, r_in, r_min, r_max in pyramids:
            ring = []
            for j in range(nz):
                y = gy1 - (gy1 - gy0) * (j / (nz - 1))
                for i in range(nx):
                    x = gx0 + (gx1 - gx0) * (i / (nx - 1))
                    d = math.hypot(x - px, y - py)
                    if r_min <= d <= r_max:
                        ring.append(grid[j * nx + i])
            if ring:
                cap = median(ring)
                for j in range(nz):
                    y = gy1 - (gy1 - gy0) * (j / (nz - 1))
                    for i in range(nx):
                        x = gx0 + (gx1 - gx0) * (i / (nx - 1))
                        if math.hypot(x - px, y - py) <= r_in and grid[j * nx + i] > cap:
                            grid[j * nx + i] = cap

    # Compute sensible diorama base elevation so terrain keeps natural height above water_z=0
    if key == "rio-christ" and grid:
        base_elev = max(0.0, max(grid) - 220.0)
    elif ev and grid:
        base_elev = water_hint
    else:
        base_elev = 0.0

    ev_out = dict(ev)
    ev_out["elevations"] = grid
    with open(elev_out, "w", encoding="utf-8") as f:
        json.dump(ev_out, f)

    print(f"Prepared {ov_key}: skipped {skipped} hero buildings, base_elev={base_elev:.1f}m", flush=True)
    return ov_key, base_elev


def ray_ground_z(ter_obj, x, y, fallback=1.0):
    if ter_obj is None:
        return fallback
    hit, loc, _n, _idx = ter_obj.ray_cast((x, y, 2500.0), (0.0, 0.0, -1.0))
    return float(loc.z) if hit else fallback


def ray_footprint_min_z(ter_obj, x, y, half_r, fallback=1.0):
    zs = [ray_ground_z(ter_obj, x, y, fallback)]
    for dx in (-half_r, 0.0, half_r):
        for dy in (-half_r, 0.0, half_r):
            zs.append(ray_ground_z(ter_obj, x + dx, y + dy, fallback))
    return min(zs)


def retint_terrain_giza(ter_obj):
    if not ter_obj or not ter_obj.data:
        return
    mesh = ter_obj.data
    verts = mesh.vertices
    loops = mesh.loops

    def sand_col(v):
        ripple = 0.045 * math.sin(v.co.x * 0.025 + v.co.y * 0.018)
        h_n = max(0.0, min(1.0, (v.co.z - 5.0) / 45.0))
        return (
            max(0.0, min(1.0, 0.84 + ripple * 0.6 + h_n * 0.08)),
            max(0.0, min(1.0, 0.70 + ripple * 0.5 + h_n * 0.06)),
            max(0.0, min(1.0, 0.44 + ripple * 0.3 + h_n * 0.04)),
            1.0,
        )

    for ca in mesh.color_attributes:
        if ca.domain == "CORNER":
            for li in range(len(ca.data)):
                ca.data[li].color = sand_col(verts[loops[li].vertex_index])
        else:
            for vi in range(min(len(ca.data), len(verts))):
                ca.data[vi].color = sand_col(verts[vi])

    mat = bpy.data.materials.new(name="DesertTerrainMat")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Roughness"].default_value = 0.94
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = mesh.color_attributes[0].name if len(mesh.color_attributes) > 0 else "Col"
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    ter_obj.data.materials.clear()
    ter_obj.data.materials.append(mat)


def add_colosseum_cornice_rings(cx, cy, base_z, rot_z):
    """Add solid Roman travertine attic cornice and gallery deck rings to unify the outer Colosseum silhouette."""
    mat_trav = bpy.data.materials.get("Travertine") or bpy.data.materials.new("Travertine")
    if not mat_trav.use_nodes:
        mat_trav.use_nodes = True
        bsdf = mat_trav.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (0.82, 0.75, 0.60, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.78

    bm = bmesh.new()
    n_seg = 48
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    rx, ry = 94.5, 78.0
    # 3 stepped travertine gallery/attic cornice rings + top parapet rim
    bands = [
        (0.84, 0.99, 14.5, 16.5),
        (0.85, 0.98, 29.8, 32.0),
        (0.86, 0.97, 45.2, 48.2),
    ]
    for f_in, f_out, z0_off, z1_off in bands:
        z0 = base_z + z0_off
        z1 = base_z + z1_off
        ring_v = []
        for s in range(n_seg):
            t = 2.0 * math.pi * s / n_seg
            ct, st = math.cos(t), math.sin(t)
            pts = []
            for f in (f_in, f_out):
                lx, ly = rx * f * ct, ry * f * st
                wx = cx + lx * ca - ly * sa
                wy = cy + lx * sa + ly * ca
                pts.append((wx, wy))
            v_ib = bm.verts.new((pts[0][0], pts[0][1], z0))
            v_ob = bm.verts.new((pts[1][0], pts[1][1], z0))
            v_ot = bm.verts.new((pts[1][0], pts[1][1], z1))
            v_it = bm.verts.new((pts[0][0], pts[0][1], z1))
            ring_v.append((v_ib, v_ob, v_ot, v_it))
        for s in range(n_seg):
            a = ring_v[s]
            b = ring_v[(s + 1) % n_seg]
            bm.faces.new((a[0], a[1], b[1], b[0]))
            bm.faces.new((a[1], a[2], b[2], b[1]))
            bm.faces.new((a[2], a[3], b[3], b[2]))
            bm.faces.new((a[3], a[0], b[0], b[3]))

    bm.normal_update()
    mesh = bpy.data.meshes.new("ColosseumRingsMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("ColosseumRings", mesh)
    obj.data.materials.append(mat_trav)
    bpy.context.scene.collection.objects.link(obj)


def build_sydney_harbour_bridge(ter_obj, water_z):
    """Build Sydney Harbour Bridge across Sydney Cove NW of the Opera House."""
    # Dawes Point (-560, 320) -> Milsons Point (-250, 700), total 503m main arch span
    p0 = Vector((-560.0, 320.0))
    p1 = Vector((-250.0, 700.0))
    chord = p1 - p0
    length = chord.length
    ang = math.atan2(chord.y, chord.x)
    mid = 0.5 * (p0 + p1)
    dir_v = chord.normalized()
    norm_v = Vector((-dir_v.y, dir_v.x))

    mat_pylon = st2.bpy.data.materials.new(name="HarbourPylonStone")
    mat_pylon.use_nodes = True
    bsdf = mat_pylon.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.68, 0.64, 0.56, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.82

    mat_steel = st2.bpy.data.materials.new(name="BridgeDarkSteel")
    mat_steel.use_nodes = True
    bsdf2 = mat_steel.node_tree.nodes.get("Principled BSDF")
    if bsdf2:
        bsdf2.inputs["Base Color"].default_value = (0.28, 0.32, 0.36, 1.0)
        bsdf2.inputs["Metallic"].default_value = 0.65
        bsdf2.inputs["Roughness"].default_value = 0.42

    mat_deck = st2.bpy.data.materials.get("BridgeDeck") or mat_steel

    bm = bmesh.new()
    deck_z = water_z + 49.0

    def add_box(cx, cy, z0, z1, hl, hw, a, mat_i):
        st2.bm_add_oriented_box(bm, cx, cy, z0, z1, a, hl, hw, mat_idx=mat_i)

    # 1. Twin granite pylons on both shores + abutment approaches
    for end_pt in (p0, p1):
        for side in (-1.0, 1.0):
            pc = end_pt + norm_v * (side * 20.0)
            add_box(pc.x, pc.y, water_z - 4.0, water_z + 89.0, 14.0, 7.5, ang, 0)
            add_box(pc.x, pc.y, water_z + 89.0, water_z + 93.0, 15.5, 8.8, ang, 0)
        add_box(end_pt.x, end_pt.y, water_z - 4.0, deck_z, 22.0, 26.0, ang, 0)

    # 2. Wide 8-lane Harbour Bridge Deck + Approach Viaducts
    add_box(mid.x, mid.y, deck_z - 3.0, deck_z + 1.2, length * 0.56, 20.0, ang, 2)
    for ext_sign in (-1.0, 1.0):
        ep = (p0 if ext_sign < 0 else p1) + dir_v * (ext_sign * 140.0)
        add_box(ep.x, ep.y, deck_z - 2.6, deck_z + 1.0, 145.0, 18.0, ang, 2)

    # 3. Iconic Twin Double-Chord Steel Parabolic Arch (cresting at +134m!) & Hanger Cables
    n_seg = 18
    for side in (-1.0, 1.0):
        prev_low, prev_up = None, None
        for s in range(n_seg + 1):
            u = s / n_seg
            base_xy = p0 + chord * u + norm_v * (side * 16.0)
            z_low = water_z + 16.0 + 78.0 * math.sin(math.pi * u)
            z_up = water_z + 44.0 + 90.0 * math.sin(math.pi * u)
            pt_low = (base_xy.x, base_xy.y, z_low)
            pt_up = (base_xy.x, base_xy.y, z_up)
            if prev_low is not None:
                st2.bm_add_strut(bm, prev_low, pt_low, radius=1.45, mat_idx=1)
                st2.bm_add_strut(bm, prev_up, pt_up, radius=1.35, mat_idx=1)
                st2.bm_add_strut(bm, prev_low, pt_up, radius=0.65, mat_idx=1)
            st2.bm_add_strut(bm, pt_low, pt_up, radius=0.75, mat_idx=1)
            if 1 <= s <= n_seg - 1 and z_low > deck_z + 2.0:
                st2.bm_add_strut(bm, (base_xy.x, base_xy.y, deck_z), pt_low, radius=0.35, mat_idx=1)
            prev_low, prev_up = pt_low, pt_up

        # Cross bracing every 2 segments
    for s in range(2, n_seg, 2):
        u = s / n_seg
        z_up = water_z + 44.0 + 90.0 * math.sin(math.pi * u)
        left_pt = p0 + chord * u - norm_v * 16.0
        right_pt = p0 + chord * u + norm_v * 16.0
        st2.bm_add_strut(bm, (left_pt.x, left_pt.y, z_up), (right_pt.x, right_pt.y, z_up), radius=0.65, mat_idx=1)

    bm.normal_update()
    m = bpy.data.meshes.new("SydneyHarbourBridgeMesh")
    bm.to_mesh(m)
    bm.free()
    obj = bpy.data.objects.new("SydneyHarbourBridge", m)
    for _m in (mat_pylon, mat_steel, mat_deck):
        obj.data.materials.append(_m)
    bpy.context.scene.collection.objects.link(obj)
    print("Added SydneyHarbourBridge architectural landmark", flush=True)


def bake_world_transforms(objs):
    """Apply world matrix into vertex coordinates on mesh objects cleanly without needing mode toggles."""
    for o in objs:
        if o.type != "MESH" or not o.data:
            continue
        mw = o.matrix_world.copy()
        o.data = o.data.copy()
        o.data.transform(mw)
        o.matrix_world.identity()


def center_object_origin(obj):
    if not obj or obj.type != "MESH" or not obj.data:
        return
    verts = obj.data.vertices
    if not verts:
        return
    c = Vector((0.0, 0.0, 0.0))
    for v in verts:
        c += v.co
    c /= len(verts)
    for v in verts:
        v.co -= c
    obj.location += c


def import_and_place_hero(key, ter_obj, water_z):
    orig_glb = os.path.join(ORIG_DIR, f"{key}.glb")
    if not os.path.exists(orig_glb):
        raise FileNotFoundError(f"Missing hero backup: {orig_glb}")

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=orig_glb)
    imported = [o for o in bpy.data.objects if o not in before]

    # Detach empties & remove dropped miniature bases
    drop_set = DROP_OBJS.get(key, set())
    kept_meshes = []
    for o in imported:
        if o.type != "MESH":
            continue
        if o.name in drop_set:
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        kept_meshes.append(o)

    for o in list(imported):
        if o in bpy.data.objects.values() and o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # Bake existing glTF root transforms into mesh vertices cleanly
    for o in kept_meshes:
        o.parent = None
    bake_world_transforms(kept_meshes)

    gz0 = ray_ground_z(ter_obj, 0.0, 0.0, 1.0)

    def place_group(objs, sx, sy, sz, rot_z=0.0, src_origin=(0.0, 0.0, 0.0), dst=(0.0, 0.0, 0.0), flip_keep_origin=False):
        ox0, oy0, oz0 = src_origin
        tx, ty, tz = dst
        ca, sa = math.cos(rot_z), math.sin(rot_z)
        for o in objs:
            mesh = o.data
            for v in mesh.vertices:
                vx = (v.co.x - ox0) * sx
                vy = (v.co.y - oy0) * sy
                vz = (v.co.z - oz0) * sz
                rx = vx * ca - vy * sa + tx
                ry = vx * sa + vy * ca + ty
                v.co.x = rx
                v.co.y = ry
                v.co.z = vz + tz
            mesh.update()

    if key == "paris-eiffel":
        base_z = max(water_z + 0.5, gz0) - 0.8
        place_group(kept_meshes, 10.05, 10.05, 10.05, rot_z=math.radians(-43.5), src_origin=(0.0, 0.0, 0.45), dst=(0.0, 0.0, base_z))
        center_object_origin(bpy.data.objects.get("Beacon"))

    elif key == "tokyo-tower":
        base_z = max(water_z + 0.5, gz0) - 0.9
        place_group(kept_meshes, 10.30, 10.30, 10.30, rot_z=0.0, src_origin=(0.0, 0.0, 0.40), dst=(0.0, 0.0, base_z))
        center_object_origin(bpy.data.objects.get("TopDeck"))

    elif key == "ny-liberty":
        base_z = max(water_z + 1.0, gz0) - 1.2
        place_group(kept_meshes, 3.87, 3.87, 3.87, rot_z=math.radians(-42.0), src_origin=(0.0, 0.0, 0.85), dst=(0.0, 0.0, base_z))
        center_object_origin(bpy.data.objects.get("TorchFlame"))

    elif key == "rome-colosseum":
        base_z = max(water_z + 0.5, gz0) - 1.0
        place_group(kept_meshes, 10.64, 8.85, 10.64, rot_z=math.radians(-24.0), src_origin=(0.0, 0.0, 0.43), dst=(0.0, 0.0, base_z))
        add_colosseum_cornice_rings(0.0, 0.0, base_z, math.radians(-24.0))

    elif key == "agra-tajmahal":
        base_z = max(water_z + 0.5, gz0) - 0.9
        place_group(kept_meshes, 5.40, 5.40, 5.40, rot_z=0.0, src_origin=(0.0, 3.0, 0.40), dst=(0.0, 0.0, base_z))

    elif key == "sydney-opera":
        base_z = max(water_z + 0.8, gz0) - 1.2
        place_group(kept_meshes, 12.0, 12.0, 12.0, rot_z=math.radians(90.0), src_origin=(0.0, 0.0, 0.20), dst=(0.0, 0.0, base_z))
        build_sydney_harbour_bridge(ter_obj, water_z)

    elif key == "rio-christ":
        # Place Christ the Redeemer atop the actual Corcovado mountain apex inside [-240..40, -60..160]
        pk_x, pk_y, pk_z = -146.1, 48.7, gz0
        if ter_obj and ter_obj.data:
            best_z = -1e9
            for v in ter_obj.data.vertices:
                if -240.0 <= v.co.x <= 40.0 and -60.0 <= v.co.y <= 160.0 and v.co.z > best_z:
                    best_z = float(v.co.z)
                    pk_x, pk_y = float(v.co.x), float(v.co.y)
            pk_z = ray_ground_z(ter_obj, pk_x, pk_y, best_z)
        min_z = ray_footprint_min_z(ter_obj, pk_x, pk_y, 16.0, pk_z)
        place_group(kept_meshes, 3.65, 3.65, 3.65, rot_z=math.radians(-18.0), src_origin=(0.0, 0.0, 9.50), dst=(pk_x, pk_y, max(min_z, pk_z - 3.5) - 1.2))
        print(f"Rio Corcovado summit placed at ({pk_x:.1f}, {pk_y:.1f}, z={max(min_z, pk_z - 3.5):.1f})", flush=True)

    elif key == "giza-pyramid":
        khufu = [o for o in kept_meshes if o.name.startswith("Khufu")]
        khafre = [o for o in kept_meshes if o.name.startswith("Khafre")]
        menkaure = [o for o in kept_meshes if o.name.startswith("Menkaure")]
        sphinx = [o for o in kept_meshes if o.name.startswith("Sphinx")]

        zk = ray_footprint_min_z(ter_obj, 0.0, 0.0, 105.0, gz0) - 2.0
        place_group(khufu, 11.3, 11.3, 16.1, rot_z=0.0, src_origin=(-2.5, 2.0, 0.50), dst=(0.0, 0.0, zk))

        zf = ray_footprint_min_z(ter_obj, -335.0, -355.0, 98.0, gz0) - 2.0
        place_group(khafre, 13.1, 13.1, 19.4, rot_z=0.0, src_origin=(6.2, -3.5, 0.50), dst=(-335.0, -355.0, zf))

        zm = ray_footprint_min_z(ter_obj, -625.0, -745.0, 48.0, gz0) - 1.5
        place_group(menkaure, 10.3, 10.3, 14.8, rot_z=0.0, src_origin=(-9.2, -5.5, 0.50), dst=(-625.0, -745.0, zm))

        zs = ray_footprint_min_z(ter_obj, 330.0, -435.0, 26.0, gz0) - 1.2
        place_group(sphinx, 12.0, 12.0, 12.0, rot_z=math.radians(90.0), src_origin=(5.5, 6.0, 0.50), dst=(330.0, -435.0, zs))

    elif key == "london-bigben":
        bigben = [o for o in kept_meshes if o.name.startswith(("BigBen", "Belfry", "Clock"))]
        eye_pillars = [o for o in kept_meshes if o.name.startswith("EyePillar")]
        eye_wheel_parts = [o for o in kept_meshes if o.name.startswith(("Pod_", "Spoke_", "Torus"))]

        # Place Big Ben centered cleanly at (0,0) on Westminster Embankment
        base_z = max(water_z + 1.0, gz0) - 0.8
        place_group(bigben, 4.64, 4.64, 4.64, rot_z=0.0, src_origin=(-4.5, 1.5, 0.60), dst=(0.0, 0.0, base_z))

        # Place full-scale 135m London Eye across the Thames on South Bank (51.5033, -0.1195)
        ex, ey = 353.8, 289.4
        eye_z = max(water_z + 1.2, ray_ground_z(ter_obj, ex, ey, gz0)) - 0.6
        eye_scale = 9.66
        hub_h = (7.50 + 0.05) * eye_scale

        mount = bpy.data.objects.new("LondonEyeMount", None)
        mount.location = (ex, ey, eye_z)
        mount.rotation_euler = (0.0, 0.0, math.radians(-108.0))
        bpy.context.scene.collection.objects.link(mount)

        wheel_hub = bpy.data.objects.new("LondonEyeWheel", None)
        wheel_hub.location = (0.0, 0.0, hub_h)
        bpy.context.scene.collection.objects.link(wheel_hub)
        wheel_hub.parent = mount

        # Pillars relative to mount
        place_group(eye_pillars, eye_scale, eye_scale, eye_scale, rot_z=0.0, src_origin=(5.80, -0.50, -0.05), dst=(0.0, 0.0, 0.0))
        for p in eye_pillars:
            p.parent = mount

        # Wheel rim, spokes & capsules centered at LondonEyeWheel hub (spins in Three.js Z = local XZ!)
        place_group(eye_wheel_parts, eye_scale, eye_scale, eye_scale, rot_z=0.0, src_origin=(5.80, -0.50, 7.50), dst=(0.0, 0.0, 0.0))
        for w in eye_wheel_parts:
            w.parent = wheel_hub

    print(f"Placed hero monuments for {key} ({len(kept_meshes)} meshes)", flush=True)


def build_one(key, lat0, lon0, x_min, x_max, y_min, y_max, is_coastal, water_hint):
    ov_key, base_elev = prepare_filtered_osm_and_elev(key, lat0, lon0, water_hint)

    # Point stage2 temporary export into SCRATCH so only the final assembled GLB lands in src/assets/models/
    orig_out_dir = st2.OUT_DIR
    st2.OUT_DIR = SCRATCH
    tmp_name = f"_tmp_{ov_key}.glb"
    try:
        st2.build_stage2_city(
            ov_key, tmp_name,
            x_min, x_max, y_min, y_max,
            is_coastal=is_coastal,
            base_elev=base_elev,
            water_z=0.0,
        )
    finally:
        st2.OUT_DIR = orig_out_dir

    tmp_path = os.path.join(SCRATCH, tmp_name)
    if os.path.exists(tmp_path):
        try:
            os.remove(tmp_path)
        except OSError:
            pass

    ter_obj = bpy.data.objects.get(f"{ov_key}_Terrain")
    if key == "giza-pyramid":
        retint_terrain_giza(ter_obj)

    import_and_place_hero(key, ter_obj, water_z=0.0)

    out_glb = os.path.join(MODELS_DIR, f"{key}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_apply=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
    )
    sz_mb = os.path.getsize(out_glb) / (1024.0 * 1024.0)
    print(f"EXPORTED {key}.glb: {sz_mb:.2f} MB", flush=True)


if __name__ == "__main__":
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="", help="Comma-separated keys or single key")
    args = parser.parse_args(argv)
    wanted = {k.strip() for k in args.only.split(",") if k.strip()} if args.only else None

    for spec in OVERSEAS_SPECS:
        if wanted and spec[0] not in wanted:
            continue
        build_one(*spec)
