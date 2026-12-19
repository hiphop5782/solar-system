"""city-bukhansan-dobong.glb 빌더 — Sprint 3 Chunk 1

북한산 백운대·인수봉·만경대 봉우리(고산 봉우리 바위 모두) 및
북한산성 동문·서문·북문 충사(고산 사적 add_ornate_joseon_gate), 등산로 고지대.

좌표 범위: x_east = -1880..2260, y_north = 8600..13600
인접 비교: 서쪽 은평북한산 y=8700 근처, 미아수유 y=8200 근처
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
    fetch_osm_buildings, fetch_osm_roads, fetch_osm_trails,
    build_terrain_mesh, build_road_mesh, build_trail_mesh,
    build_all_buildings, export_glb,
)
from seoul_arch_lib import create_building_palette, make_mat
from joseon_gates import make_gate_materials, add_ornate_joseon_gate

# ── 청크 경계 ────────────────────────────────────────────────────────────────
X_MIN, X_MAX = -1880.0, 2260.0
Y_MIN, Y_MAX = 8600.0, 13600.0
CELL = 30.0

CHUNK_NAME = "city-bukhansan-dobong"


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n{'='*60}")
    print(f"  Building {CHUNK_NAME}")
    print(f"  x=[{X_MIN}, {X_MAX}] y=[{Y_MIN}, {Y_MAX}]")
    print(f"{'='*60}\n")

    # 1. 고도 그리드 가져오기
    print("[1/7] Fetching elevation grid...")
    elev, xs, ys = fetch_elevation_grid(X_MIN, X_MAX, Y_MIN, Y_MAX, CELL)
    print(f"  Grid: {elev.shape}, elev range: {elev.min():.1f} ~ {elev.max():.1f} m ASL")

    # 2. 지형 메시 생성
    print("[2/7] Building terrain mesh...")
    terrain_mat = make_mat("TerrainMountain", (0.38, 0.46, 0.30), 0.02, 0.88)
    build_terrain_mesh(elev, xs, ys, terrain_name="TerrainGrid_BukhansanDobong",
                       terrain_mat=terrain_mat, cell=CELL)

    # 3. OSM 데이터 가져오기
    print("[3/7] Fetching OSM data...")
    buildings = fetch_osm_buildings(X_MIN, X_MAX, Y_MIN, Y_MAX)
    roads = fetch_osm_roads(X_MIN, X_MAX, Y_MIN, Y_MAX)
    trails = fetch_osm_trails(X_MIN, X_MAX, Y_MIN, Y_MAX)

    # 4. 건물 배치
    print("[4/7] Placing buildings...")
    palette = create_building_palette()
    build_all_buildings(buildings, elev, xs, ys, palette)

    # 5. 도로 메시
    print("[5/7] Building road mesh...")
    road_mat = make_mat("RoadAsphalt", (0.22, 0.24, 0.28), 0.04, 0.78)
    build_road_mesh(roads, elev, xs, ys, X_MIN, X_MAX, Y_MIN, Y_MAX,
                    obj_name="RoadMesh_BukhansanDobong", road_mat=road_mat)

    # 6. 등산로 메시 (북한산 고지대)
    print("[6/7] Building trail mesh...")
    trail_mat = make_mat("TrailDirt", (0.52, 0.44, 0.30), 0.02, 0.92)
    build_trail_mesh(trails, elev, xs, ys, X_MIN, X_MAX, Y_MIN, Y_MAX,
                     obj_name="TrailMesh_BukhansanDobong", trail_mat=trail_mat)

    # 7. 북한산성 사적 — 동문/서문/북문 (역사적 조선시대 성문)
    print("[7/7] Adding Bukhansan Fortress gates...")
    gate_mats = make_gate_materials()
    gate_mesh = bpy.data.meshes.new("BukhansanGates")
    gate_obj = bpy.data.objects.new("BukhansanGates", gate_mesh)
    bpy.context.collection.objects.link(gate_obj)
    for m in gate_mats:
        gate_mesh.materials.append(m)
    bm_gate = bmesh.new()

    # 북한산성 대동문 (Great East Gate) — 약 lat 37.658, lon 126.976
    # → x ≈ -1080, y ≈ 11880
    gx, gy = -1080.0, 11880.0
    gz_asl = sample_elev_at(elev, xs, ys, gx, gy)
    if gz_asl is None:
        gz_asl = 400.0
    gz = gz_asl - BASE_ELEV
    add_ornate_joseon_gate(bm_gate, gx, gy, gz, w=24.0, d=12.0, h_base=6.5,
                           yaw=math.radians(30), is_dongdaemun=False,
                           vertical_plaque=True, wing_walls=True)

    # 북한산성 북문 (North Gate/대성문) — 약 lat 37.666, lon 126.969
    # → x ≈ -1700, y ≈ 12770
    gx2, gy2 = -1700.0, 12770.0
    gz2_asl = sample_elev_at(elev, xs, ys, gx2, gy2)
    if gz2_asl is None:
        gz2_asl = 500.0
    gz2 = gz2_asl - BASE_ELEV
    add_ornate_joseon_gate(bm_gate, gx2, gy2, gz2, w=20.0, d=10.0, h_base=5.8,
                           yaw=math.radians(-15), is_dongdaemun=False,
                           vertical_plaque=True, wing_walls=True)

    # 북한산성 서문 (West Gate) — 약 lat 37.660, lon 126.960
    # → x ≈ -2490, y ≈ 12100 (범위 밖이므로 경계 근처로 조정)
    gx3, gy3 = -1870.0, 12100.0
    gz3_asl = sample_elev_at(elev, xs, ys, gx3, gy3)
    if gz3_asl is None:
        gz3_asl = 420.0
    gz3 = gz3_asl - BASE_ELEV
    add_ornate_joseon_gate(bm_gate, gx3, gy3, gz3, w=20.0, d=10.0, h_base=5.5,
                           yaw=math.radians(70), is_dongdaemun=False,
                           vertical_plaque=True, wing_walls=True)

    bm_gate.to_mesh(gate_mesh)
    bm_gate.free()
    gate_mesh.update()

    # ── 봉우리 바위 오브젝트 (백운대 836m, 인수봉 810m, 만경대 800m) ──
    # 이미 고도 그리드에 반영되어 있으므로 별도의 큰 바위 메시 추가
    print("  Adding peak rock formations...")
    rock_mat = make_mat("GraniteRock", (0.62, 0.60, 0.56), 0.08, 0.72)

    peaks = [
        ("Baegundae", 190.0, 12600.0, 836.0, 45.0),   # 백운대
        ("Insubong", 480.0, 12200.0, 810.0, 55.0),     # 인수봉
        ("Mangyeongdae", -300.0, 12800.0, 800.0, 35.0),  # 만경대
    ]
    for peak_name, px, py, peak_asl, rock_r in peaks:
        pz = peak_asl - BASE_ELEV
        rock_mesh = bpy.data.meshes.new(f"Rock_{peak_name}")
        rock_obj = bpy.data.objects.new(f"Rock_{peak_name}", rock_mesh)
        bpy.context.collection.objects.link(rock_obj)
        rock_mesh.materials.append(rock_mat)
        bm_r = bmesh.new()
        # 거친 화강암 봉우리 — 불규칙 원뿔형
        import random
        random.seed(hash(peak_name))
        segs = 12
        base_verts = []
        for k in range(segs):
            ang = k / segs * math.pi * 2
            r = rock_r * (0.75 + random.random() * 0.5)
            bx = px + math.cos(ang) * r
            by = py + math.sin(ang) * r
            bz_asl = sample_elev_at(elev, xs, ys, bx, by)
            if bz_asl is None:
                bz_asl = peak_asl - 60
            base_verts.append(bm_r.verts.new((bx, by, bz_asl - BASE_ELEV - 2.0)))
        # 중간 단
        mid_verts = []
        for k in range(segs):
            ang = k / segs * math.pi * 2
            r = rock_r * (0.45 + random.random() * 0.35)
            bx = px + math.cos(ang) * r
            by = py + math.sin(ang) * r
            mid_verts.append(bm_r.verts.new((bx, by, pz - rock_r * 0.3)))
        # 정상
        top_v = bm_r.verts.new((px + random.uniform(-3, 3), py + random.uniform(-3, 3), pz + rock_r * 0.15))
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

    # ── 내보내기 ──
    print("\nExporting GLB...")
    export_glb(f"{CHUNK_NAME}.glb")
    print(f"\n  {CHUNK_NAME}.glb DONE!")


if __name__ == "__main__":
    main()
