"""city-nowon-suraksan.glb 빌더 — Sprint 3 Chunk 3

노원/마들/상계가역, 수락산 서쪽 봉우리/등산로,
중앙전철 궤적 및 대규모 아파트 단지.

좌표 범위: x_east = 5360..9400, y_north = 12050..14600
인접 비교: 서쪽 도봉상계 x=5360, 남서쪽 노원태릉 y=12042
"""
import os
import sys
import math

TOOLS_SEOUL = os.path.abspath(os.path.dirname(__file__))
if TOOLS_SEOUL not in sys.path:
    sys.path.insert(0, TOOLS_SEOUL)

import bpy
import bmesh

from chunk_builder_common import (
    BASE_ELEV, fetch_elevation_grid, sample_elev_at,
    fetch_osm_buildings, fetch_osm_roads, fetch_osm_trails, fetch_osm_railways,
    build_terrain_mesh, build_road_mesh, build_trail_mesh,
    build_all_buildings, build_railways, export_glb,
)
from seoul_arch_lib import (
    create_building_palette, create_rail_palette, make_mat,
)

# ── 청크 경계 ────────────────────────────────────────────────────────────────
X_MIN, X_MAX = 5360.0, 9400.0
Y_MIN, Y_MAX = 12050.0, 14600.0
CELL = 30.0

CHUNK_NAME = "city-nowon-suraksan"


def _add_suraksan_peaks(elev, xs, ys):
    """수락산 주요 봉우리 화강암 바위 추가."""
    rock_mat = make_mat("GraniteRock", (0.60, 0.58, 0.54), 0.08, 0.74)

    peaks = [
        ("Suraksan_Main", 8650.0, 13400.0, 638.0, 40.0),   # 수락산 주봉 638m
        ("Suraksan_South", 8400.0, 12900.0, 580.0, 30.0),   # 남쪽 능선
        ("Bulam_Peak", 7200.0, 13800.0, 508.0, 28.0),       # 불암산 봉우리
    ]
    import random
    for peak_name, px, py, peak_asl, rock_r in peaks:
        pz = peak_asl - BASE_ELEV
        rock_mesh = bpy.data.meshes.new(f"Rock_{peak_name}")
        rock_obj = bpy.data.objects.new(f"Rock_{peak_name}", rock_mesh)
        bpy.context.collection.objects.link(rock_obj)
        rock_mesh.materials.append(rock_mat)
        bm_r = bmesh.new()

        random.seed(hash(peak_name))
        segs = 10
        base_verts = []
        for k in range(segs):
            ang = k / segs * math.pi * 2
            r = rock_r * (0.70 + random.random() * 0.55)
            bx = px + math.cos(ang) * r
            by = py + math.sin(ang) * r
            bz_asl = sample_elev_at(elev, xs, ys, bx, by)
            if bz_asl is None:
                bz_asl = peak_asl - 50
            base_verts.append(bm_r.verts.new((bx, by, bz_asl - BASE_ELEV - 2.0)))

        mid_verts = []
        for k in range(segs):
            ang = k / segs * math.pi * 2
            r = rock_r * (0.40 + random.random() * 0.30)
            bx = px + math.cos(ang) * r
            by = py + math.sin(ang) * r
            mid_verts.append(bm_r.verts.new((bx, by, pz - rock_r * 0.25)))

        top_v = bm_r.verts.new((px + random.uniform(-2, 2), py + random.uniform(-2, 2), pz + rock_r * 0.12))
        for k in range(segs):
            nk = (k + 1) % segs
            try:
                f = bm_r.faces.new((base_verts[k], base_verts[nk], mid_verts[nk], mid_verts[k]))
                f.material_index = 0
            except ValueError:
                pass
            try:
                f = bm_r.faces.new((mid_verts[k], mid_verts[nk], top_v))
                f.material_index = 0
            except ValueError:
                pass

        bm_r.to_mesh(rock_mesh)
        bm_r.free()
        rock_mesh.update()
    print(f"  Suraksan peaks placed: {len(peaks)}")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n{'='*60}")
    print(f"  Building {CHUNK_NAME}")
    print(f"  x=[{X_MIN}, {X_MAX}] y=[{Y_MIN}, {Y_MAX}]")
    print(f"{'='*60}\n")

    # 1. 고도
    print("[1/7] Fetching elevation grid...")
    elev, xs, ys = fetch_elevation_grid(X_MIN, X_MAX, Y_MIN, Y_MAX, CELL)
    print(f"  Grid: {elev.shape}, elev range: {elev.min():.1f} ~ {elev.max():.1f} m ASL")

    # 2. 지형
    print("[2/7] Building terrain mesh...")
    terrain_mat = make_mat("TerrainNowon", (0.40, 0.48, 0.32), 0.02, 0.86)
    build_terrain_mesh(elev, xs, ys, terrain_name="TerrainGrid_NowonSuraksan",
                       terrain_mat=terrain_mat, cell=CELL)

    # 3. OSM
    print("[3/7] Fetching OSM data...")
    buildings = fetch_osm_buildings(X_MIN, X_MAX, Y_MIN, Y_MAX)
    roads = fetch_osm_roads(X_MIN, X_MAX, Y_MIN, Y_MAX)
    trails = fetch_osm_trails(X_MIN, X_MAX, Y_MIN, Y_MAX)
    railways = fetch_osm_railways(X_MIN, X_MAX, Y_MIN, Y_MAX)

    # 4. 건물
    print("[4/7] Placing buildings...")
    palette = create_building_palette()
    build_all_buildings(buildings, elev, xs, ys, palette)

    # 5. 도로
    print("[5/7] Building road mesh...")
    road_mat = make_mat("RoadAsphalt", (0.22, 0.24, 0.28), 0.04, 0.78)
    build_road_mesh(roads, elev, xs, ys, X_MIN, X_MAX, Y_MIN, Y_MAX,
                    obj_name="RoadMesh_NowonSuraksan", road_mat=road_mat)

    # 6. 등산로 + 철도
    print("[6/7] Building trails and railways...")
    trail_mat = make_mat("TrailDirt", (0.52, 0.44, 0.30), 0.02, 0.92)
    build_trail_mesh(trails, elev, xs, ys, X_MIN, X_MAX, Y_MIN, Y_MAX,
                     obj_name="TrailMesh_NowonSuraksan", trail_mat=trail_mat)
    rail_palette = create_rail_palette()
    build_railways(railways, elev, xs, ys, X_MIN, X_MAX, Y_MIN, Y_MAX, rail_palette)

    # 7. 수락산 봉우리
    print("[7/7] Adding Suraksan/Bulam peaks...")
    _add_suraksan_peaks(elev, xs, ys)

    # ── 내보내기 ──
    print("\nExporting GLB...")
    export_glb(f"{CHUNK_NAME}.glb")
    print(f"\n  {CHUNK_NAME}.glb DONE!")


if __name__ == "__main__":
    main()
