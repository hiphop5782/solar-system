"""서울 바탕 지형 공통 설정 — 좌표는 Gemini 청크 스크립트와 같은 규칙.

x = (lon - LON0) * 111320 * cos(LAT0)   (동쪽 +)
y = (lat - LAT0) * 111320                (북쪽 +)
z = 해발고도 - BASE_ELEV                 (Blender z, glTF 에선 y)
"""
import math

LAT0 = 37.55117
LON0 = 126.98823
BASE_ELEV = 37.0
RIVER_ASL = 11.0  # 한강 수면 (청크 스크립트 RIVER_WATER_Z = -26 과 같음)
COS_LAT = math.cos(math.radians(LAT0))
M_PER_DEG_LAT = 111320.0
M_PER_DEG_LON = 111320.0 * COS_LAT

# 서울 분지 전체: 북한산~관악산, 김포공항 쪽~하남 쪽
X_MIN, X_MAX = -21000.0, 21000.0
Y_MIN, Y_MAX = -15000.0, 19500.0
CELL = 30.0
ZOOM = 12


def xy_to_latlon(x, y):
    return LAT0 + y / M_PER_DEG_LAT, LON0 + x / M_PER_DEG_LON


def latlon_to_xy(lat, lon):
    return (lon - LON0) * M_PER_DEG_LON, (lat - LAT0) * M_PER_DEG_LAT


_s, _w = xy_to_latlon(X_MIN, Y_MIN)
_n, _e = xy_to_latlon(X_MAX, Y_MAX)
BOX_LATLON = (_s, _w, _n, _e)
