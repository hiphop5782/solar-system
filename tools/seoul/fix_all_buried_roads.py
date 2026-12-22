import glob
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
