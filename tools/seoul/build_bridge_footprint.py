# 한강 전용 다리 모델(seoul-hanriver-bridges.glb, Gemini) 상판 자리를 4m 격자로 뽑음 (클로드)
#   "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --factory-startup --python tools/seoul/build_bridge_footprint.py
# 결과: src/assets/terrain/hanriver-bridge-decks.json — 청크의 납작한 다리 띠(OSM)가 전용 3D 다리와 겹치는 자리를 지울 때 씀.
# 좌표는 장면 좌표(x=동쪽, z=-북쪽). 청크·다리 GLB 는 같은 변환으로 놓임(city.js: scale≈0.9944, 위치 약간 이동).
import bpy, os, json, math
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
GLB = os.path.join(ROOT, 'src', 'assets', 'models', 'seoul-hanriver-bridges.glb')
OUT = os.path.join(ROOT, 'src', 'assets', 'terrain', 'hanriver-bridge-decks.json')
SC = 0.9944
PX, PY, PZ = 0.402, -2.478, -0.398
CELL = 4.0
DECK = ('BridgeAsphalt', 'BridgeDeck', 'BridgeConcrete')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
cells = {}
def w(v):
    return (v.x * SC + PX, v.z * SC + PY, -v.y * SC + PZ)
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    me = ob.data
    me.calc_loop_triangles()
    mw = ob.matrix_world
    nm = mw.to_3x3().inverted().transposed()
    mats = me.materials
    for tri in me.loop_triangles:
        mn = mats[tri.material_index].name if mats and tri.material_index < len(mats) and mats[tri.material_index] else ''
        if not any(k in mn for k in DECK):
            continue
        n = (nm @ tri.normal).normalized()
        if n.z < 0.6:  # 윗면만 (블렌더 z 가 위)
            continue
        a, b, c = (w(mw @ me.vertices[i].co) for i in tri.vertices)
        la = max(math.dist(a, b), math.dist(b, c), math.dist(c, a))
        steps = max(1, int(la / 1.5))
        for i in range(steps + 1):
            for j in range(steps + 1 - i):
                u, v = i / steps, j / steps
                x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v
                y = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v
                z = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v
                k = (int(math.floor(x / CELL)), int(math.floor(z / CELL)))
                cells[k] = max(cells.get(k, -1e9), y)
rows = {}
for (i, j), y in cells.items():
    rows.setdefault(j, []).append((i, y))
out = {'cell': CELL, 'rows': {}}
for j, lst in rows.items():
    lst.sort()
    runs = []
    for i, y in lst:
        if runs and runs[-1][1] == i - 1:
            runs[-1][1] = i
            runs[-1][2] = max(runs[-1][2], y)
        else:
            runs.append([i, i, y])
    out['rows'][str(j)] = [[r[0], r[1], round(r[2], 1)] for r in runs]
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print('FOOTPRINT', len(cells), 'cells ->', OUT, os.path.getsize(OUT))
