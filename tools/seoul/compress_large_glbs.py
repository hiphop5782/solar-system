import glob
import os
import bpy

MODELS_DIR = r"c:\Users\PC\Documents\gemini-workspace\solar-system\src\assets\models"
MIN_BYTES = 12 * 1024 * 1024


def main():
    candidates = sorted(
        glob.glob(os.path.join(MODELS_DIR, "city-*.glb"))
        + glob.glob(os.path.join(MODELS_DIR, "namsan-*.glb"))
        + glob.glob(os.path.join(MODELS_DIR, "kr-*.glb"))
    )
    targets = [p for p in candidates if os.path.getsize(p) >= MIN_BYTES]
    print(f"Draco-compressing {len(targets)} GLBs >= {MIN_BYTES // (1024*1024)} MB...", flush=True)
    total_before = 0
    total_after = 0
    for gpath in targets:
        orig_sz = os.path.getsize(gpath)
        total_before += orig_sz
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=gpath)
        tmp_path = gpath + ".tmp.glb"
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
        new_sz = os.path.getsize(tmp_path)
        if new_sz < orig_sz * 0.85:
            os.replace(tmp_path, gpath)
            total_after += new_sz
            print(
                f"COMPRESSED {os.path.basename(gpath):36s} {orig_sz/1048576:5.1f} MB -> {new_sz/1048576:5.1f} MB ({orig_sz/new_sz:.1f}x)",
                flush=True,
            )
        else:
            os.remove(tmp_path)
            total_after += orig_sz
            print(f"SKIPPED    {os.path.basename(gpath):36s} {orig_sz/1048576:5.1f} MB (no gain)", flush=True)
    print(f"DONE: total {total_before/1048576:.1f} MB -> {total_after/1048576:.1f} MB (saved {(total_before-total_after)/1048576:.1f} MB)", flush=True)


if __name__ == "__main__":
    main()
