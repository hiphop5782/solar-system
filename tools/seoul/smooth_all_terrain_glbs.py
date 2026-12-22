"""Batch-smooths split flat-colored Terrain meshes across all diorama GLBs to remove grid squares."""
import glob
import os
import sys
import bpy
import bmesh

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(REPO_ROOT, "src", "assets", "models")


def is_terrain_obj(obj):
    if obj.type != "MESH" or not obj.data or len(obj.data.polygons) < 64:
        return False
    nm = obj.name
    mnm = obj.data.name
    if "Terrain" in nm or "Terrain" in mnm or nm.startswith("TerrainGrid"):
        return True
    return any(m and "Terrain" in m.name for m in obj.data.materials)


def smooth_terrain_glb(glb_path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    ter_objs = [o for o in bpy.context.scene.objects if is_terrain_obj(o)]
    if not ter_objs:
        return

    changed = False
    is_seoul = os.path.basename(glb_path).startswith(("city-", "seoul-", "namsan-"))
    blur_passes = 1 if is_seoul else 2

    for obj in ter_objs:
        mesh = obj.data
        bm = bmesh.new()
        bm.from_mesh(mesh)
        col_layer = bm.loops.layers.color.active or bm.loops.layers.color.get("Col")

        orig_vert_cols = {}
        if col_layer is not None:
            sums = {}
            for v in bm.verts:
                pk = (round(v.co.x, 3), round(v.co.y, 3), round(v.co.z, 3))
                for loop in v.link_loops:
                    c = loop[col_layer]
                    if pk not in sums:
                        sums[pk] = [0.0, 0.0, 0.0, 0.0, 0]
                    sums[pk][0] += c[0]
                    sums[pk][1] += c[1]
                    sums[pk][2] += c[2]
                    sums[pk][3] += c[3]
                    sums[pk][4] += 1
            for pk, s in sums.items():
                n = s[4] or 1
                orig_vert_cols[pk] = (s[0] / n, s[1] / n, s[2] / n, s[3] / n)

        before_v = len(bm.verts)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
        after_v = len(bm.verts)
        if after_v < before_v:
            changed = True

        for f in bm.faces:
            if not f.smooth:
                f.smooth = True
                changed = True

        if col_layer is not None and orig_vert_cols:
            bm.verts.ensure_lookup_table()
            vcols = []
            is_wet = []
            for v in bm.verts:
                pk = (round(v.co.x, 3), round(v.co.y, 3), round(v.co.z, 3))
                c = orig_vert_cols.get(pk)
                if c is None and v.link_loops:
                    lc = v.link_loops[0][col_layer]
                    c = (lc[0], lc[1], lc[2], lc[3])
                if c is None:
                    c = (0.20, 0.30, 0.20, 1.0)
                vcols.append(c)
                is_wet.append(c[2] > c[0] * 1.55 and c[0] < 0.12)

            for _ in range(blur_passes):
                nxt = list(vcols)
                for vi, v in enumerate(bm.verts):
                    if is_wet[vi]:
                        continue
                    ar = ag = ab = cnt = 0.0
                    for e in v.link_edges:
                        ov = e.other_vert(v)
                        oi = ov.index
                        if not is_wet[oi]:
                            nc = vcols[oi]
                            ar += nc[0]; ag += nc[1]; ab += nc[2]; cnt += 1.0
                    if cnt > 0.0:
                        sc = vcols[vi]
                        nxt[vi] = (
                            sc[0] * 0.55 + (ar / cnt) * 0.45,
                            sc[1] * 0.55 + (ag / cnt) * 0.45,
                            sc[2] * 0.55 + (ab / cnt) * 0.45,
                            sc[3],
                        )
                vcols = nxt

            for v in bm.verts:
                c = vcols[v.index]
                for loop in v.link_loops:
                    loop[col_layer] = c
            changed = True

        bm.normal_update()
        bm.to_mesh(mesh)
        mesh.validate(verbose=False)
        mesh.update()
        bm.free()

    if changed:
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
        print(f"SMOOTHED {os.path.basename(glb_path):34s} size={os.path.getsize(glb_path)}", flush=True)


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
    print(f"Smoothing terrain across {len(targets)} GLB files...", flush=True)
    for p in targets:
        smooth_terrain_glb(p)
    print("ALL TERRAIN GLBS SMOOTHED!", flush=True)


if __name__ == "__main__":
    main()
