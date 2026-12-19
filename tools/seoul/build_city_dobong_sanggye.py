"""city-dobong-sanggye.glb 빌더 — Sprint 3 Chunk 2

창동역/도봉역/서울아레나 공연장 구조물(x≈4249, y≈11358 부근 x<=5400 구역),
방학동/도봉동역/북한산 지역, 중앙전철/감천 역사, 고층 아파트 단지 + 19종 건물.

좌표 범위: x_east = 2300..5360, y_north = 10630..14400
인접 비교: 서쪽 미아수유 y=10624, 동쪽 노원 x=5365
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
    create_vehicle_palette, populate_parking_vehicles,
)

# ── 청크 경계 ────────────────────────────────────────────────────────────────
X_MIN, X_MAX = 2300.0, 5360.0
Y_MIN, Y_MAX = 10630.0, 14400.0
CELL = 30.0

CHUNK_NAME = "city-dobong-sanggye"


def _add_seoul_arena(elev, xs, ys):
    """서울아레나 공연장 — 대형 돔형 구조물 (x≈4249, y≈11358)."""
    ax, ay = 4249.0, 11358.0
    z_asl = sample_elev_at(elev, xs, ys, ax, ay)
    if z_asl is None:
        z_asl = 55.0
    az = z_asl - BASE_ELEV

    arena_mat = make_mat("ArenaSteel", (0.72, 0.76, 0.82), 0.65, 0.22)
    arena_glass = make_mat("ArenaGlass", (0.28, 0.42, 0.58), 0.78, 0.12)
    arena_base = make_mat("ArenaBase", (0.56, 0.58, 0.62), 0.08, 0.68)

    mesh = bpy.data.meshes.new("SeoulArena")
    obj = bpy.data.objects.new("SeoulArena", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(arena_mat)   # 0
    mesh.materials.append(arena_glass)  # 1
    mesh.materials.append(arena_base)   # 2

    bm = bmesh.new()

    # 타원형 기단 (직사각 근사)
    base_w, base_d, base_h = 180.0, 120.0, 8.0
    hx, hy = base_w * 0.5, base_d * 0.5
    bot = [
        bm.verts.new((ax - hx, ay - hy, az - 1.5)),
        bm.verts.new((ax + hx, ay - hy, az - 1.5)),
        bm.verts.new((ax + hx, ay + hy, az - 1.5)),
        bm.verts.new((ax - hx, ay + hy, az - 1.5)),
    ]
    top = [
        bm.verts.new((ax - hx, ay - hy, az + base_h)),
        bm.verts.new((ax + hx, ay - hy, az + base_h)),
        bm.verts.new((ax + hx, ay + hy, az + base_h)),
        bm.verts.new((ax - hx, ay + hy, az + base_h)),
    ]
    f = bm.faces.new(top)
    f.material_index = 2
    for k in range(4):
        nk = (k + 1) % 4
        f = bm.faces.new((bot[k], bot[nk], top[nk], top[k]))
        f.material_index = 2

    # 돔 지붕 (반원형 타원)
    dome_h = 32.0
    segs_lat = 8
    segs_lon = 16
    rings = []
    for i in range(segs_lat + 1):
        phi = (i / segs_lat) * (math.pi * 0.5)
        rw = hx * 0.92 * math.cos(phi)
        rd = hy * 0.92 * math.cos(phi)
        ring_z = az + base_h + dome_h * math.sin(phi)
        ring = []
        for j in range(segs_lon):
            theta = (j / segs_lon) * math.pi * 2
            vx = ax + rw * math.cos(theta)
            vy = ay + rd * math.sin(theta)
            ring.append(bm.verts.new((vx, vy, ring_z)))
        rings.append(ring)

    for i in range(segs_lat):
        for j in range(segs_lon):
            nj = (j + 1) % segs_lon
            if i < segs_lat - 1:
                try:
                    f = bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][nj], rings[i + 1][j]))
                    f.material_index = 0 if i < segs_lat - 2 else 1
                except ValueError:
                    pass
            else:
                # 꼭대기 삼각형
                try:
                    f = bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][0]))
                    f.material_index = 0
                except ValueError:
                    pass

    # 유리 커튼월 대형 입구 (남측)
    ent_w, ent_h = 40.0, 14.0
    eb = [
        bm.verts.new((ax - ent_w / 2, ay - hy + 1.0, az + 1.0)),
        bm.verts.new((ax + ent_w / 2, ay - hy + 1.0, az + 1.0)),
        bm.verts.new((ax + ent_w / 2, ay - hy + 1.0, az + ent_h)),
        bm.verts.new((ax - ent_w / 2, ay - hy + 1.0, az + ent_h)),
    ]
    f = bm.faces.new(eb)
    f.material_index = 1

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    print("  Seoul Arena placed at (4249, 11358)")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n{'='*60}")
    print(f"  Building {CHUNK_NAME}")
    print(f"  x=[{X_MIN}, {X_MAX}] y=[{Y_MIN}, {Y_MAX}]")
    print(f"{'='*60}\n")

    # 1. 고도
    print("[1/8] Fetching elevation grid...")
    elev, xs, ys = fetch_elevation_grid(X_MIN, X_MAX, Y_MIN, Y_MAX, CELL)
    print(f"  Grid: {elev.shape}, elev range: {elev.min():.1f} ~ {elev.max():.1f} m ASL")

    # 2. 지형
    print("[2/8] Building terrain mesh...")
    terrain_mat = make_mat("TerrainUrbanHill", (0.42, 0.50, 0.34), 0.02, 0.86)
    build_terrain_mesh(elev, xs, ys, terrain_name="TerrainGrid_DobongSanggye",
                       terrain_mat=terrain_mat, cell=CELL)

    # 3. OSM
    print("[3/8] Fetching OSM data...")
    buildings = fetch_osm_buildings(X_MIN, X_MAX, Y_MIN, Y_MAX)
    roads = fetch_osm_roads(X_MIN, X_MAX, Y_MIN, Y_MAX)
    trails = fetch_osm_trails(X_MIN, X_MAX, Y_MIN, Y_MAX)
    railways = fetch_osm_railways(X_MIN, X_MAX, Y_MIN, Y_MAX)

    # 4. 건물
    print("[4/8] Placing buildings...")
    palette = create_building_palette()
    build_all_buildings(buildings, elev, xs, ys, palette)

    # 5. 도로
    print("[5/8] Building road mesh...")
    road_mat = make_mat("RoadAsphalt", (0.22, 0.24, 0.28), 0.04, 0.78)
    build_road_mesh(roads, elev, xs, ys, X_MIN, X_MAX, Y_MIN, Y_MAX,
                    obj_name="RoadMesh_DobongSanggye", road_mat=road_mat)

    # 6. 등산로
    print("[6/8] Building trail mesh...")
    trail_mat = make_mat("TrailDirt", (0.52, 0.44, 0.30), 0.02, 0.92)
    build_trail_mesh(trails, elev, xs, ys, X_MIN, X_MAX, Y_MIN, Y_MAX,
                     obj_name="TrailMesh_DobongSanggye", trail_mat=trail_mat)

    # 7. 철도 (1호선, 7호선, 중앙선 등)
    print("[7/8] Building railway mesh...")
    rail_palette = create_rail_palette()
    build_railways(railways, elev, xs, ys, X_MIN, X_MAX, Y_MIN, Y_MAX, rail_palette)

    # 8. 서울아레나
    print("[8/8] Adding Seoul Arena...")
    _add_seoul_arena(elev, xs, ys)

    # ── 내보내기 ──
    print("\nExporting GLB...")
    export_glb(f"{CHUNK_NAME}.glb")
    print(f"\n  {CHUNK_NAME}.glb DONE!")


if __name__ == "__main__":
    main()
