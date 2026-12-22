import glob
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(REPO_ROOT, "src", "assets", "models")


def find_terrain_objects(objs):
    res = []
    for o in objs:
        if o.type != "MESH" or not o.data or len(o.data.polygons) == 0:
            continue
        nm = o.name
        mnm = o.data.name
        if "Terrain" in nm or "Terrain" in mnm or nm == "NamsanHillBase":
            res.append(o)
    return res


def find_road_trail_objects(objs):
    res = []
    for o in objs:
        if o.type != "MESH" or not o.data or len(o.data.polygons) == 0:
            continue
        nm = o.name
        mnm = o.data.name
        if "Road" in nm or "Road" in mnm:
            res.append((o, 0.58))
        elif "Trail" in nm or "Trail" in mnm:
            res.append((o, 0.48))
    return res


def find_bridge_objects(objs):
    return [o for o in objs if o.type == "MESH" and o.data and len(o.data.polygons) > 0 and ("Bridge" in o.name or "Bridge" in o.data.name)]


def find_landmark_deck_tops(objs, anchors_xy, max_r=4.0, z_min=2.0, z_max=18.0):
    """For bespoke hero bridges (like Wolyeonggyo), infer deck surface elevation at anchor XY points."""
    out = {}
    lm_objs = [o for o in objs if o.type == "MESH" and o.data and len(o.data.polygons) > 0 and ("Landmark" in o.name or "Landmark" in o.data.name)]
    if not lm_objs:
        return out
    for ax, ay in anchors_xy:
        zs = []
        for o in lm_objs:
            mw = o.matrix_world
            for f in o.data.polygons:
                n = (mw.to_3x3() @ f.normal).normalized()
                if n.z < 0.75:
                    continue
                c = mw @ f.center
                if (c.x - ax) ** 2 + (c.y - ay) ** 2 <= max_r * max_r and z_min <= c.z <= z_max:
                    zs.append(c.z)
        if zs:
            # Take the modal/median upward face height (deck plank top rather than railing cap)
            zs.sort()
            out[(ax, ay)] = zs[len(zs) // 2]
    return out


def align_terminal_abutments(glb_path, rt_objs, br_objs, hero_anchors=None):
    """Stitches open quad-strip ends of Roads/Trails to flush bridge abutment ends without affecting mid-span overpasses."""
    if not rt_objs or (not br_objs and not hero_anchors):
        return 0

    def _end_edges(bm, mw):
        bm.edges.ensure_lookup_table()
        edges = []
        for e in bm.edges:
            if len(e.link_faces) != 1:
                continue
            v0, v1 = e.verts[0], e.verts[1]
            if len(v0.link_faces) == 1 and len(v1.link_faces) == 1:
                p0, p1 = mw @ v0.co, mw @ v1.co
                if (p0 - p1).length <= 24.0:
                    edges.append((v0, v1, p0, p1, 0.5 * (p0 + p1)))
        return edges

    bridge_entries = []
    for bo in br_objs:
        bm_b = bmesh.new()
        bm_b.from_mesh(bo.data)
        mw_b = bo.matrix_world
        inv_b = mw_b.inverted()
        e_list = _end_edges(bm_b, mw_b)
        bridge_entries.append((bo, bm_b, mw_b, inv_b, e_list))

    rt_entries = []
    for ro, _clr in rt_objs:
        bm_r = bmesh.new()
        bm_r.from_mesh(ro.data)
        mw_r = ro.matrix_world
        inv_r = mw_r.inverted()
        e_list = _end_edges(bm_r, mw_r)
        rt_entries.append((ro, bm_r, mw_r, inv_r, e_list))

    adjusted = 0
    for _bo, _bm_b, _mw_b, inv_b, b_edges in bridge_entries:
        for bv0, bv1, bp0, bp1, bmid in b_edges:
            best = None
            for _ro, _bm_r, _mw_r, inv_r, r_edges in rt_entries:
                for rv0, rv1, rp0, rp1, rmid in r_edges:
                    d = math.hypot(bmid.x - rmid.x, bmid.y - rmid.y)
                    dz = abs(bmid.z - rmid.z)
                    if d <= 2.6 and 0.015 < dz <= 7.5:
                        if best is None or d < best[0]:
                            best = (d, inv_r, rv0, rv1, rp0, rp1, rmid)
            if best is not None:
                _, inv_r, rv0, rv1, rp0, rp1, rmid = best
                target_z = max(bmid.z, rmid.z)
                for bv, bp in ((bv0, bp0), (bv1, bp1)):
                    if abs(bp.z - target_z) > 0.01:
                        bv.co = inv_b @ Vector((bp.x, bp.y, target_z))
                        adjusted += 1
                for rv, rp in ((rv0, rp0), (rv1, rp1)):
                    if abs(rp.z - target_z) > 0.01:
                        rv.co = inv_r @ Vector((rp.x, rp.y, target_z))
                        adjusted += 1

    if hero_anchors:
        for _ro, _bm_r, _mw_r, inv_r, r_edges in rt_entries:
            for rv0, rv1, rp0, rp1, rmid in r_edges:
                for (ax, ay), az in hero_anchors.items():
                    if math.hypot(rmid.x - ax, rmid.y - ay) <= 3.5:
                        for rv, rp in ((rv0, rp0), (rv1, rp1)):
                            if abs(rp.z - az) > 0.015:
                                rv.co = inv_r @ Vector((rp.x, rp.y, az))
                                adjusted += 1

    if adjusted > 0:
        for bo, bm_b, *_ in bridge_entries:
            bm_b.normal_update()
            bm_b.to_mesh(bo.data)
            bo.data.validate(verbose=False)
            bo.data.update()
            bm_b.free()
        for ro, bm_r, *_ in rt_entries:
            bm_r.normal_update()
            bm_r.to_mesh(ro.data)
            ro.data.validate(verbose=False)
            ro.data.update()
            bm_r.free()
    else:
        for _, bm_b, *_ in bridge_entries:
            bm_b.free()
        for _, bm_r, *_ in rt_entries:
            bm_r.free()
    return adjusted


def build_combined_terrain_bvh(ter_objs):
    bm_all = bmesh.new()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for o in ter_objs:
        bm_tmp = bmesh.new()
        bm_tmp.from_object(o, depsgraph)
        bm_tmp.transform(o.matrix_world)
        vmap = {}
        for v in bm_tmp.verts:
            vmap[v.index] = bm_all.verts.new(v.co)
        bm_all.verts.ensure_lookup_table()
        for f in bm_tmp.faces:
            try:
                bm_all.faces.new([vmap[v.index] for v in f.verts])
            except ValueError:
                pass
        bm_tmp.free()
    bm_all.normal_update()
    bvh = BVHTree.FromBMesh(bm_all)
    bm_all.free()
    return bvh


def ray_z(bvh, x, y):
    loc, _, _, _ = bvh.ray_cast(Vector((x, y, 2500.0)), Vector((0.0, 0.0, -1.0)), 5000.0)
    return loc.z if loc is not None else None


def fix_glb(glb_path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    all_objs = list(bpy.context.scene.objects)
    ter_objs = find_terrain_objects(all_objs)
    rt_objs = find_road_trail_objects(all_objs)
    if not ter_objs or not rt_objs:
        print(f"SKIP {os.path.basename(glb_path)}: ter={len(ter_objs)} rt={len(rt_objs)}")
        return

    bvh = build_combined_terrain_bvh(ter_objs)
    total_lifted = 0

    for obj, clearance in rt_objs:
        mw = obj.matrix_world
        inv_mw = mw.inverted()

        bm = bmesh.new()
        bm.from_mesh(obj.data)

        for _pass in range(3):
            long_edges = []
            for e in bm.edges:
                p0 = mw @ e.verts[0].co
                p1 = mw @ e.verts[1].co
                if (p0 - p1).length <= 16.0:
                    continue
                mid = (p0 + p1) * 0.5
                hz_m = ray_z(bvh, mid.x, mid.y)
                if hz_m is not None and (mid.z < hz_m + clearance + 1.2 or p0.z < hz_m + clearance or p1.z < hz_m + clearance):
                    long_edges.append(e)
            if not long_edges:
                break
            bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=1, use_grid_fill=False)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])

        bm.verts.ensure_lookup_table()
        for v in bm.verts:
            wco = mw @ v.co
            z_samples = []
            for dx, dy in ((0.0, 0.0), (1.8, 0.0), (-1.8, 0.0), (0.0, 1.8), (0.0, -1.8)):
                hz = ray_z(bvh, wco.x + dx, wco.y + dy)
                if hz is not None:
                    z_samples.append(hz)
            if z_samples:
                z_ground = max(z_samples)
                target_z = z_ground + clearance
                if wco.z < target_z:
                    wco.z = target_z
                    v.co = inv_mw @ wco
                    total_lifted += 1

        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            if len(f.verts) < 3:
                continue
            wc = sum((mw @ v.co for v in f.verts), Vector((0.0, 0.0, 0.0))) / len(f.verts)
            hz_c = ray_z(bvh, wc.x, wc.y)
            if hz_c is not None and wc.z < hz_c + clearance * 0.7:
                delta = (hz_c + clearance) - wc.z
                for v in f.verts:
                    wco = mw @ v.co
                    wco.z += delta
                    v.co = inv_mw @ wco
                total_lifted += 1

        bm.normal_update()
        bm.to_mesh(obj.data)
        obj.data.validate(verbose=False)
        obj.data.update()
        bm.free()

    br_objs = find_bridge_objects(all_objs)
    hero_anchors = None
    if os.path.basename(glb_path) == "kr-andong-wolyeong.glb":
        hero_anchors = find_landmark_deck_tops(all_objs, [(-182.3, -25.9), (161.1, -171.2)], max_r=4.2, z_min=2.0, z_max=18.0)
    total_lifted += align_terminal_abutments(glb_path, rt_objs, br_objs, hero_anchors=hero_anchors)

    if total_lifted > 0:
        tmp_path = glb_path + ".tmp.glb"
        bpy.ops.export_scene.gltf(
            filepath=tmp_path,
            export_format="GLB",
            export_apply=False,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
            export_draco_position_quantization=16,
            export_draco_normal_quantization=10,
            export_draco_texcoord_quantization=12,
            export_draco_color_quantization=10,
        )
        os.replace(tmp_path, glb_path)
        print(f"FIXED {os.path.basename(glb_path):34s} lifted_verts={total_lifted:5d} size={os.path.getsize(glb_path)}")
    else:
        print(f"CLEAN {os.path.basename(glb_path):34s} lifted_verts=0")


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if argv:
        targets = []
        for a in argv:
            p = a if os.path.isabs(a) else os.path.join(MODELS_DIR, a)
            targets.extend(sorted(glob.glob(p)))
    else:
        targets = sorted(
            glob.glob(os.path.join(MODELS_DIR, "seoul-tower.glb"))
            + glob.glob(os.path.join(MODELS_DIR, "namsan-*.glb"))
            + glob.glob(os.path.join(MODELS_DIR, "city-*.glb"))
            + glob.glob(os.path.join(MODELS_DIR, "kr-*.glb"))
        )
    print(f"Processing {len(targets)} GLB files in {MODELS_DIR}...")
    for p in targets:
        fix_glb(p)
    print("ALL GLB ROADS AUDITED & FIXED!")


if __name__ == "__main__":
    main()
