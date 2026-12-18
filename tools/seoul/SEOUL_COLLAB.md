# 서울 지형 · 3D 도시 공동 구현 가이드 (Gemini × Claude 협업)

이 문서는 Gemini와 Claude가 **같은 좌표계·지형 높이·13종 한국형 PBR 건물 재질·야경 규칙·청크 스트리밍 규격**을 어긋남 없이 공유하며 서울(및 대한민국) 3D 지형을 함께 확장하기 위한 협업 규약입니다.

---

## 1. 좌표계 및 기준점 (절대 변경 금지)

모든 서울 청크 GLB는 **N서울타워**를 원점으로 하는 미터 단위 로컬 직교좌표를 사용합니다 (`tools/seoul/seoul_coords.json` 참조).

- **원점 (N서울타워)**: `LAT0 = 37.55117`, `LON0 = 126.98823`
- **표고 기준 (`BASE_ELEV`)**: `37.0 m` (모든 해발고도에서 `37.0`을 빼서 로컬 높이로 사용)
- **한강 수면 높이 (`RIVER_WATER_Z`)**: `-26.0 m` (실제 해발 약 `11.0 m`)
- **투영 공식 (Python / Blender)**:
  ```python
  import math
  LAT0, LON0, BASE_ELEV = 37.55117, 126.98823, 37.0
  COS_LAT = math.cos(math.radians(LAT0))  # 0.792809545
  x_east = (lon - LON0) * 111320.0 * COS_LAT
  y_north = (lat - LAT0) * 111320.0
  z_up = elev_m - BASE_ELEV
  ```
- **Blender ↔ Three.js 축 매핑**:
  - Blender: `(+X 동쪽, +Y 북쪽, +Z 위)`
  - Three.js: `x = Blender X`, `y = Blender Z`, `z = -Blender Y`
  - `bpy.ops.export_scene.gltf(..., export_format="GLB", export_apply=False)`로 내보내면 glTF 변환기가 자동으로 `+Z up → +Y up` 회전을 수행합니다.
  - 따라서 `src/city.js`의 `SEOUL_STREAM_CHUNKS` 및 `CITY_FAST_SPOTS`에서 **`cz = -blender_y_center`**, **`ty = blender_z`** 입니다.

---

## 2. 공용 Blender 라이브러리 (`tools/seoul/`)

새 청크를 생성할 때는 반드시 아래 공용 모듈을 import해서 **기존 서울 34개 청크와 동일한 시각 품질·야경 호환성**을 맞추세요.

```python
import os, sys
TOOLS_SEOUL = os.path.abspath("tools/seoul")
if TOOLS_SEOUL not in sys.path:
    sys.path.insert(0, TOOLS_SEOUL)

from seoul_arch_lib import (
    create_building_palette,   # 13종 한국형 512x512 PBR 재질 팔레트 생성
    pick_building_mat_index,   # OSM 태그·높이·이름 기반 재질 인덱스 자동 선택
    add_extruded_building,     # 12m↑ 상업/오피스 1층 상가(mat 7) 분리, 한옥 지붕(mat 12), 24m UV 매핑, 옥상 설비
    create_vehicle_palette,    # 주차 차량 팔레트
    populate_parking_vehicles, # 야외 주차장 차량 배치
    create_rail_palette,       # 자갈·침목·레일·전차선·승강장 팔레트
    add_railway_track,
    add_station_platform,
    clip_polyline_to_rect,
    resample_polyline_2d,
)
from joseon_gates import make_gate_materials, add_ornate_joseon_gate
```

### 중요 규약
1. **재질 이름 계약 (`src/city.js` 야경 매핑 연동)**
   - `create_building_palette()`가 생성하는 `CityBuildingCyan`, `CityBuildingObsidian`, `CityBuildingCopper`, `CityBuildingStone`, `CityBuildingApt`, `CityBuildingBrick`, `CityBuildingRoof`, `CityBuildingRetailGround`, `CityBuildingEmerald`, `CityBuildingSilverGrid`, `CityBuildingSandstone`, `CityBuildingHanok`, `CityBuildingHanokRoof` 이름을 그대로 써야 `city.js`의 `createNightWindowEmissiveMap`이 밤 모드에서 1층 상가·창호·어두운 지붕을 자동 매칭합니다.
2. **지형 · 도로 오브젝트 네이밍 (`fix_all_buried_roads.py` 연동)**
   - 지형 메시는 이름에 `"Terrain"` 포함 (`TerrainGrid_...`)
   - 도로 메시는 `"Road"`, 산책로/등산로는 `"Trail"` 포함
   - GLB 저장 후 반드시 도로 매립 검증/스냅 스크립트 실행:
     ```powershell
     & "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --python tools/seoul/fix_all_buried_roads.py -- city-<new-chunk>.glb
     ```
3. **Windows 대용량 GLB 저장 시 `OSError [Errno 22]` 방지**
   - 10MB 이상 GLB를 덮어쓸 때는 반드시 임시 파일 `.tmp.glb`로 export한 뒤 `os.replace(tmp_path, out_path)`로 교체하세요.
4. **기존 청크와 지형 겹침(Z-fighting) 방지 & 경계 블렌딩**
   - `tools/seoul/seoul_coords.json`의 `covered_elevation_grids` 바운딩 박스와 겹치지 않게 새 청크의 `x_min..x_max`, `y_min..y_max`를 설정하세요.
   - 인접 청크와 맞닿는 경계(약 `40m` 마진)는 인접 청크 표고 그리드와 선형 보간(blend)하여 이음새 틈이나 단차를 없애세요.
   - `Terrain`, `RiverWater`, `Road` 메시만 클리핑(`clip_polyline_to_rect`)하고, 건물 폴리곤은 centroid 기준으로 소유 청크에만 한 번 배치해 중복 생성을 방지하세요.
5. **청크 회전/변환 및 바탕 지형 정합 규약**
   - 새 청크는 가능하면 Blender 오브젝트 로컬 변환을 항등(identity, 회전 `0`)으로 export해 사각 바운딩 박스가 서울 바탕 지형(`src/seoul-terrain.js`)의 축 정렬 경계 블렌딩(`COLOR_0`)과 정확히 일치하도록 유지하세요.
   - GLTF 노드에 회전/스케일/이동이 포함된 경우에도 `seoul-terrain.js`의 `addChunk`는 `modelInv * o.matrixWorld`로 `model`-local 공간을 계산해야 합니다.

---

## 3. Git & 파일 충돌 방지 (Gemini 주도 CLI 협업 규약)

1. **별도 브랜치/워크트리 + Gemini 통합**:
   - Claude는 `seoul-terrain` 전용 워크트리(`../solar-system-ocean`, 브랜치 `seoul-terrain`)에서 작업하며, Gemini가 CLI로 Claude 작업을 지휘·취합한 뒤 `main` 통합, 브라우저 검수, `deploy` 배포를 담당합니다.
2. **기존 GLB 파일 소유권**:
   - 기존 `src/assets/models/` 내 Gemini 관리 GLB(`seoul-tower.glb`, `namsan-*.glb`, `kr-*.glb` 및 기존 `city-*.glb`)는 사전 합의 없이 덮어쓰지 않습니다.
   - 새 지역은 새 청크 파일 `src/assets/models/city-<region>-<district>.glb` 로 추가하세요.
3. **`src/city.js`·`index.html`·`src/main.js` 수정 일원화**:
   - Claude는 새 청크 GLB 및 `src/seoul-terrain.js`만 수정·커밋하고, `SEOUL_STREAM_CHUNKS`·`CITY_FAST_SPOTS` 등록과 캐시 무효화 쿼리(`?v=134` → `?v=137` 등)는 통합 단계에서 Gemini가 일괄 반영합니다.
4. **최종 검증 필수**:
   - `node --check src/city.js` 및 `node --check src/main.js`
   - 로컬 HTTP 서버(`python -m http.server`)로 새 청크 주간·야간 로딩 및 콘솔 에러 0건, 도로 매립 0건 확인.
