#!/usr/bin/env python3
"""Blender 5.0 builder for Global & Japan Wave 2 3D City GLBs (Draco-compressed).

Builds 9 new major cities from real DEM elevations + OSM footprints + authentic landmarks:
  Global: dubai-burj, sg-marina-bay, hk-victoria-harbour, tw-taipei-101,
          es-sagrada-familia, us-golden-gate
  Japan2: jp-tokyo-shinjuku, jp-himeji-castle, jp-nara-todaiji

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.0\\blender.exe" -b -P tools/world/build_world_cities.py
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOLS_SEOUL = REPO_ROOT / "tools" / "seoul"
TOOLS_JAPAN = REPO_ROOT / "tools" / "japan"
for p in (str(TOOLS_SEOUL), str(TOOLS_JAPAN)):
    if p not in sys.path:
        sys.path.insert(0, p)

SCRATCH = Path(r"C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch")
OUT_DIR = REPO_ROOT / "src" / "assets" / "models"

from seoul_arch_lib import (  # noqa: E402
    add_extruded_building,
    add_natural_city_tree,
    add_railway_track,
    clip_polyline_to_rect,
    create_building_palette,
    create_rail_palette,
    create_vehicle_palette,
    drape_osm_highways,
    make_mat,
    paint_smooth_terrain_bmesh,
    populate_parking_vehicles,
    resample_polyline_2d,
    _pt_in_poly,
)
from build_kr_expansion import bm_add_cyl, bm_add_sphere  # noqa: E402
from build_kr_stage2 import build_stage2_water_mesh, stitch_rings  # noqa: E402
from build_japan_cities import _simplify_water_poly, build_japan_perched_water_mesh  # noqa: E402
from japan_arch_lib import (  # noqa: E402
    _add_local_box,
    _add_local_frustum,
    add_japanese_castle_keep,
    add_japanese_gate,
    add_japanese_pagoda,
    add_japanese_temple_hall,
    create_japan_arch_materials,
    pick_jp_building_mat_index,
)

# Material indices returned by create_japan_arch_materials() (+ extras we append):
# 0 JpDarkTimberRoof, 1 JpHinokiWood, 2 JpShikkuiPlaster, 3 JpVermilionWood,
# 4 JpGoldLeaf, 5 JpCopperPatina, 6 JpGranitePlinth, 7 JpIshigakiStone,
# 8 JpSkytreeIkiCyan, 9 JpSkytreeMiyabiPurple, 10 JpGlassCurtain,
# 11 JpSteelTruss, 12 JpWarmAmberGlow, 13 JpAkarengaBrick, 14 JpConcreteModern, 15 JpRedChochinGlow


def create_world_arch_materials():
    mats = list(create_japan_arch_materials())  # 0..19 (20 materials)
    mats.append(make_mat("GoldCurtain", (0.78, 0.62, 0.28), 0.72, 0.22))             # 20
    mats.append(make_mat("MarbleWhite", (0.94, 0.92, 0.88), 0.05, 0.42))             # 21
    mats.append(make_mat("GoldenGateOrange", (0.78, 0.20, 0.09), 0.32, 0.46))        # 22
    mats.append(make_mat("SagradaSandstone", (0.78, 0.66, 0.50), 0.04, 0.86))        # 23
    mats.append(make_mat("BeaconRed", (0.95, 0.14, 0.14), 0.1, 0.25, (1.0, 0.16, 0.12), 1.4))  # 24
    return mats


MAT_GOLD_CURTAIN = 20
MAT_MARBLE_WHITE = 21
MAT_GOLDEN_GATE = 22
MAT_SAGRADA_SANDSTONE = 23
MAT_BEACON_RED = 24


def add_prism(bm, uv_layer, cx, cy, z0, n_sides, r_bot, r_top, h, mat_i=10, rot=0.0):
    bot_v = []
    top_v = []
    for k in range(n_sides):
        a = rot + (2.0 * math.pi * k / n_sides)
        ca, sa = math.cos(a), math.sin(a)
        bot_v.append(bm.verts.new((cx + r_bot * ca, cy + r_bot * sa, z0)))
        top_v.append(bm.verts.new((cx + r_top * ca, cy + r_top * sa, z0 + h)))
    for k in range(n_sides):
        kn = (k + 1) % n_sides
        try:
            f = bm.faces.new((bot_v[k], bot_v[kn], top_v[kn], top_v[k]))
            f.material_index = mat_i
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.5)
        except ValueError:
            pass
    for cap in (top_v, list(reversed(bot_v))):
        try:
            f = bm.faces.new(cap)
            f.material_index = mat_i
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.5)
        except ValueError:
            pass


def add_cable_strut(bm, p0, p1, rad, mat_i=18, segs=6):
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    if dv.length < 0.1:
        return
    z_ax = dv.normalized()
    up = Vector((0, 0, 1)) if abs(z_ax.z) < 0.92 else Vector((1, 0, 0))
    u_ax = z_ax.cross(up).normalized()
    w_ax = z_ax.cross(u_ax).normalized()
    vb, vt = [], []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        off = u_ax * (rad * math.cos(a)) + w_ax * (rad * math.sin(a))
        vb.append(bm.verts.new(v0 + off))
        vt.append(bm.verts.new(v1 + off))
    for k in range(segs):
        kn = (k + 1) % segs
        try:
            f = bm.faces.new((vb[k], vb[kn], vt[kn], vt[k]))
            f.material_index = mat_i
        except ValueError:
            pass


# (key, cache_stem, glb_name, half_ext, is_coastal, base_elev, water_z, allow_perched, clamp_sea_min, clear_zones)
WORLD_SPECS = [
    ("dubai-burj", "dubai_burj", "dubai-burj.glb", 1300.0, False, 0.0, -3.5, True, -4.0, [(0.0, 0.0, 95.0)]),
    ("sg-marina-bay", "sg_marina_bay", "sg-marina-bay.glb", 1350.0, True, 0.0, 0.0, False, -4.0, [(15.0, -45.0, 205.0), (-167.0, 278.0, 56.0), (367.0, -245.0, 140.0)]),
    ("hk-victoria-harbour", "hk_victoria_harbour", "hk-victoria-harbour.glb", 1500.0, True, 0.0, 0.0, False, -4.0, [(-590.0, -312.0, 56.0), (-257.0, -968.0, 46.0), (990.0, -890.0, 44.0), (567.0, 623.0, 28.0)]),
    ("tw-taipei-101", "tw_taipei_101", "tw-taipei-101.glb", 1300.0, False, 2.0, -3.0, True, -4.0, [(0.0, 0.0, 82.0)]),
    ("es-sagrada-familia", "es_sagrada_familia", "es-sagrada-familia.glb", 1150.0, False, 35.0, -5.0, False, -4.0, [(0.0, 0.0, 76.0)]),
    ("us-golden-gate", "us_golden_gate", "us-golden-gate.glb", 1800.0, True, 0.0, 0.0, False, -5.0, [(-88.0, 405.0, 45.0), (88.0, -405.0, 45.0)]),
    ("jp_tokyo_shinjuku", "jp_tokyo_shinjuku", "jp-tokyo-shinjuku.glb", 1250.0, False, 20.0, -4.0, True, None, [(-389.0, 0.0, 82.0), (90.0, 223.0, 38.0), (-470.0, -445.0, 74.0)]),
    ("jp_himeji_castle", "jp_himeji_castle", "jp-himeji-castle.glb", 1200.0, False, 12.0, 0.0, True, None, [(0.0, 0.0, 125.0), (-120.0, -30.0, 52.0)]),
    ("jp_nara_todaiji", "jp_nara_todaiji", "jp-nara-todaiji.glb", 1250.0, False, 72.0, 0.0, True, None, [(0.0, 0.0, 74.0), (0.0, -340.0, 34.0), (-980.0, -820.0, 34.0)]),
]


def build_hero_monuments(key, bm_hero, uv_hero, safe_z, local_water_z, water_z):
    if key == "dubai-burj":
        # Burj Khalifa (828.0m): 3 Y-wing setbacks spiraling up toward needle spire
        bz = safe_z(0.0, 0.0)
        add_prism(bm_hero, uv_hero, 0.0, 0.0, bz - 1.0, 6, 46.0, 42.0, 18.0, mat_i=0)
        add_prism(bm_hero, uv_hero, 0.0, 0.0, bz + 17.0, 6, 30.0, 14.0, 380.0, mat_i=10)
        # 26 Y-setback tiered wings spiraling upward
        wing_ang0 = math.radians(15.0)
        for s in range(18):
            frac = s / 18.0
            y0 = bz + 17.0 + frac * 545.0
            h_seg = 42.0 - frac * 14.0
            w_rad = max(2.2, 22.0 * (1.0 - frac * 0.88))
            w_arm = max(6.5, 40.0 * (1.0 - frac * 0.84))
            lobe_idx = s % 3
            for k_lobe in range(3):
                ang = wing_ang0 + k_lobe * (2.0 * math.pi / 3.0)
                arm_scale = 1.0 if k_lobe == lobe_idx else 0.72
                reach = w_arm * arm_scale
                wx = math.cos(ang) * reach * 0.52
                wy = math.sin(ang) * reach * 0.52
                _add_local_box(bm_hero, uv_hero, wx, wy, y0, ang, 0.0, 0.0, 0.0, reach, w_rad, h_seg, 10, tile_m=14.0)
                _add_local_box(bm_hero, uv_hero, wx, wy, y0, ang, 0.0, 0.0, h_seg - 0.8, reach * 1.02, w_rad * 1.02, 1.2, 11)
        # Upper telescopic silver glass shaft (560 -> 720m) & golden/white 108m spire (-> 828m)
        add_prism(bm_hero, uv_hero, 0.0, 0.0, bz + 555.0, 8, 8.2, 4.2, 165.0, mat_i=10)
        add_prism(bm_hero, uv_hero, 0.0, 0.0, bz + 718.0, 8, 3.0, 0.45, 110.0, mat_i=11)
        add_prism(bm_hero, uv_hero, 0.0, 0.0, bz + 825.0, 6, 1.2, 1.2, 4.0, mat_i=MAT_BEACON_RED)

    elif key == "sg-marina-bay":
        # Marina Bay Sands: 3 inclined twin-slab hotel towers (0, -45) carrying 340m SkyPark ship deck at z=200m
        gz = safe_z(0.0, -45.0)
        mbs_yaw = math.radians(18.0)
        cy, sy = math.cos(mbs_yaw), math.sin(mbs_yaw)
        for off_x in (-52.0, 0.0, 52.0):
            px = cy * off_x
            py = -45.0 + sy * off_x
            tz = safe_z(px, py)
            for tier in range(8):
                frac = tier / 8.0
                th = 24.5
                y_shift = (1.0 - frac) * 14.0 - frac * 4.0
                _add_local_box(bm_hero, uv_hero, px, py, tz + tier * th, mbs_yaw, 0.0, y_shift, 0.0, 38.0, 14.0 - frac * 2.5, th, 10, tile_m=12.0)
            _add_local_box(bm_hero, uv_hero, px, py, tz, mbs_yaw, 0.0, -4.0, 195.0, 42.0, 15.0, 5.0, 12)
        # 340m Cantilevered SkyPark Boat Hull Deck at +200m
        _add_local_box(bm_hero, uv_hero, 0.0, -45.0, gz + 200.0, mbs_yaw, 0.0, -4.0, 0.0, 290.0, 36.0, 9.0, 11)
        _add_local_box(bm_hero, uv_hero, cy * 165.0, -45.0 + sy * 165.0, gz + 201.5, mbs_yaw, 0.0, -4.0, 0.0, 68.0, 26.0, 7.5, MAT_GOLD_CURTAIN)
        _add_local_box(bm_hero, uv_hero, 0.0, -45.0, gz + 209.5, mbs_yaw, 0.0, -4.0, 0.0, 240.0, 26.0, 1.5, 8)
        # ArtScience Museum lotus petals (-167, +278)
        az = safe_z(-167.0, 278.0)
        add_prism(bm_hero, uv_hero, -167.0, 278.0, az - 1.0, 10, 22.0, 18.0, 8.0, mat_i=0)
        for p in range(10):
            ang = p * (2.0 * math.pi / 10.0)
            petal_h = 28.0 if p % 2 == 0 else 22.0
            _add_local_frustum(bm_hero, uv_hero, -167.0, 278.0, az + 6.0, ang, 12.0, 0.0, 0.0, 10.0, 6.0, 18.0, 4.5, petal_h, MAT_MARBLE_WHITE)
        # Gardens by the Bay Supertrees & Flower Dome (+367, -245)
        for idx_s, (sx, sy_pos, sh) in enumerate(((320.0, -210.0, 48.0), (370.0, -245.0, 52.0), (410.0, -195.0, 42.0), (350.0, -295.0, 38.0))):
            sz = safe_z(sx, sy_pos)
            add_prism(bm_hero, uv_hero, sx, sy_pos, sz - 0.5, 8, 5.2, 2.2, sh * 0.72, mat_i=11)
            add_prism(bm_hero, uv_hero, sx, sy_pos, sz + sh * 0.70, 12, 14.0, 17.5, 6.0, mat_i=13 if idx_s % 2 == 0 else 8)
            add_prism(bm_hero, uv_hero, sx, sy_pos, sz + sh * 0.82, 10, 3.0, 1.5, sh * 0.18, mat_i=12)

    elif key == "hk-victoria-harbour":
        # Two IFC (415.8m) at (-590, -312)
        iz = safe_z(-590.0, -312.0)
        for w, h, z0 in ((58.0, 180.0, 0.0), (50.0, 120.0, 180.0), (42.0, 82.0, 300.0), (34.0, 33.8, 382.0)):
            _add_local_box(bm_hero, uv_hero, -590.0, -312.0, iz + z0, 0.22, 0.0, 0.0, 0.0, w, w, h, 10, tile_m=14.0)
        for corner in ((16, 16), (-16, 16), (16, -16), (-16, -16)):
            _add_local_box(bm_hero, uv_hero, -590.0 + corner[0], -312.0 + corner[1], iz + 410.0, 0.22, 0.0, 0.0, 0.0, 3.0, 3.0, 16.0, 11)
        # Bank of China Tower (I.M. Pei 367.4m: 4 diagonal-cut faceted prisms + twin masts) at (-257, -968)
        bz = safe_z(-257.0, -968.0)
        add_prism(bm_hero, uv_hero, -257.0, -968.0, bz - 1.0, 4, 38.0, 38.0, 38.0, mat_i=0, rot=0.3)
        add_prism(bm_hero, uv_hero, -267.0, -958.0, bz + 37.0, 4, 24.0, 22.0, 145.0, mat_i=10, rot=0.3)
        add_prism(bm_hero, uv_hero, -247.0, -978.0, bz + 37.0, 4, 24.0, 22.0, 205.0, mat_i=10, rot=0.3)
        add_prism(bm_hero, uv_hero, -257.0, -968.0, bz + 37.0, 3, 21.0, 15.0, 278.0, mat_i=11, rot=0.8)
        add_cable_strut(bm_hero, (-262.0, -968.0, bz + 315.0), (-262.0, -968.0, bz + 367.4), 0.75, 11)
        add_cable_strut(bm_hero, (-252.0, -968.0, bz + 315.0), (-252.0, -968.0, bz + 367.4), 0.75, 11)
        # Central Plaza (374m gold-curtain prism tower) at (+990, -890)
        cz = safe_z(990.0, -890.0)
        add_prism(bm_hero, uv_hero, 990.0, -890.0, cz, 3, 36.0, 32.0, 308.0, mat_i=MAT_GOLD_CURTAIN, rot=0.4)
        add_prism(bm_hero, uv_hero, 990.0, -890.0, cz + 308.0, 3, 30.0, 2.0, 66.0, mat_i=12, rot=0.4)
        # Tsim Sha Tsui 1915 Clock Tower across harbor (+567, +623)
        tz_c = safe_z(567.0, 623.0)
        _add_local_box(bm_hero, uv_hero, 567.0, 623.0, tz_c, 0.1, 0.0, 0.0, 0.0, 9.0, 9.0, 36.0, 9)
        add_prism(bm_hero, uv_hero, 567.0, 623.0, tz_c + 36.0, 8, 5.2, 0.4, 8.5, mat_i=0)

    elif key == "tw-taipei-101":
        # Taipei 101 (508.2m): Podium + 8 flared jade glass pagoda segments + octagonal spire
        tz = safe_z(0.0, 0.0)
        _add_local_frustum(bm_hero, uv_hero, 0.0, 0.0, tz - 2.0, 0.0, 0.0, 0.0, 0.0, 64.0, 64.0, 50.0, 50.0, 114.0, 0)
        _add_local_box(bm_hero, uv_hero, 0.0, 0.0, tz + 112.0, 0.0, 0.0, 0.0, 0.0, 54.0, 54.0, 4.0, 8)
        seg_h = 33.6
        for k in range(8):
            y0 = tz + 114.0 + k * seg_h
            # Each inverted frustum flares outward (+5m bottom -> +10m top overhang) like Chinese ingot & bamboo
            _add_local_frustum(bm_hero, uv_hero, 0.0, 0.0, y0, 0.0, 0.0, 0.0, 0.0, 41.0, 41.0, 49.5, 49.5, seg_h - 1.2, 10)
            _add_local_box(bm_hero, uv_hero, 0.0, 0.0, y0 + seg_h - 1.8, 0.0, 0.0, 0.0, 0.0, 50.5, 50.5, 2.0, 8)
        # Upper crown & pinnacle spire (383m -> 508.2m)
        _add_local_frustum(bm_hero, uv_hero, 0.0, 0.0, tz + 382.8, 0.0, 0.0, 0.0, 0.0, 38.0, 38.0, 20.0, 20.0, 66.0, 10)
        add_prism(bm_hero, uv_hero, 0.0, 0.0, tz + 448.8, 8, 5.2, 0.6, 59.4, mat_i=11)
        add_prism(bm_hero, uv_hero, 0.0, 0.0, tz + 506.0, 6, 1.4, 1.4, 3.0, mat_i=MAT_BEACON_RED)

    elif key == "es-sagrada-familia":
        # Gaudí Sagrada Família at (0,0) rotated along Eixample grid (-45 deg)
        sz = safe_z(0.0, 0.0)
        yaw = math.radians(-45.0)
        # Cruciform nave & aisles (110m x 72m x 45m)
        _add_local_box(bm_hero, uv_hero, 0.0, 0.0, sz, yaw, 0.0, 0.0, 0.0, 46.0, 92.0, 45.0, MAT_SAGRADA_SANDSTONE)
        _add_local_box(bm_hero, uv_hero, 0.0, 0.0, sz, yaw, 0.0, 0.0, 0.0, 74.0, 34.0, 44.0, MAT_SAGRADA_SANDSTONE)
        # Passion & Nativity facade quartets of 100m paraboloid bell spires
        c, s = math.cos(yaw), math.sin(yaw)
        for lx, ly in ((-34.0, -9.0), (-34.0, -3.0), (-34.0, 3.0), (-34.0, 9.0),
                       (34.0, -9.0), (34.0, -3.0), (34.0, 3.0), (34.0, 9.0),
                       (-9.0, 42.0), (-3.0, 42.0), (3.0, 42.0), (9.0, 42.0)):
            wx = c * lx - s * ly
            wy = s * lx + c * ly
            add_prism(bm_hero, uv_hero, wx, wy, sz + 36.0, 8, 4.2, 1.35, 68.0, mat_i=MAT_SAGRADA_SANDSTONE)
            add_prism(bm_hero, uv_hero, wx, wy, sz + 104.0, 8, 1.8, 0.25, 11.0, mat_i=8)
        # 4 Evangelist towers (135m) + Tower of Virgin Mary (138m) + Central Tower of Jesus Christ (172.5m)
        for lx, ly, hh, fin_mat in ((-11.0, -11.0, 135.0, 8), (11.0, -11.0, 135.0, 8), (-11.0, 11.0, 135.0, 8), (11.0, 11.0, 135.0, 8), (0.0, -20.0, 138.0, 12), (0.0, 0.0, 172.5, 14)):
            wx = c * lx - s * ly
            wy = s * lx + c * ly
            add_prism(bm_hero, uv_hero, wx, wy, sz + 42.0, 10, 8.2 if hh > 160 else 5.2, 2.5 if hh > 160 else 1.7, hh - 42.0, mat_i=MAT_SAGRADA_SANDSTONE)
            add_prism(bm_hero, uv_hero, wx, wy, sz + hh - 8.0, 8, 3.2 if hh > 160 else 2.2, 0.3, 12.0, mat_i=fin_mat)
        # Giant 4-arm sunlit Cross atop Jesus Tower
        _add_local_box(bm_hero, uv_hero, 0.0, 0.0, sz + 172.0, yaw, 0.0, 0.0, 0.0, 3.2, 3.2, 14.0, 14)
        _add_local_box(bm_hero, uv_hero, 0.0, 0.0, sz + 178.0, yaw, 0.0, 0.0, 0.0, 10.5, 3.0, 3.0, 14)
        _add_local_box(bm_hero, uv_hero, 0.0, 0.0, sz + 178.0, yaw, 0.0, 0.0, 0.0, 3.0, 10.5, 3.0, 14)

    elif key == "us-golden-gate":
        # Golden Gate Bridge (1937, International Orange #C73317):
        pN = (-125.0, 580.0)
        pS = (125.0, -580.0)
        dx, dy = pN[0] - pS[0], pN[1] - pS[1]
        L_main = math.hypot(dx, dy)
        ux, uy = dx / L_main, dy / L_main
        nx, ny = -uy, ux # transverse across deck width
        yaw_b = math.atan2(dy, dx)
        DECK_Z = water_z + 67.0
        TOWER_H = 227.4
        HALF_W = 13.8

        # Extended deck spanning Marin (-1220..+1220) anchored cleanly to shore terrain elevation
        deck_pts = []
        n_d = 56
        for k in range(n_d + 1):
            s = -1220.0 + (2440.0 * k / n_d)
            wx, wy = ux * s, uy * s
            cam = 4.5 * max(0.0, 1.0 - (s / (L_main * 0.5)) ** 2)
            gz_shore = safe_z(wx, wy)
            if abs(s) > 900.0:
                blend_t = min(1.0, (abs(s) - 900.0) / 320.0)
                end_z = max(DECK_Z * 0.86, gz_shore + 1.8)
                dz_val = (DECK_Z + cam) * (1.0 - blend_t) + end_z * blend_t
            else:
                dz_val = DECK_Z + cam
            deck_pts.append((wx, wy, dz_val))
        for k in range(len(deck_pts) - 1):
            ax, ay, az = deck_pts[k]
            bx, by, bz = deck_pts[k + 1]
            mx, my, mz = 0.5 * (ax + bx), 0.5 * (ay + by), 0.5 * (az + bz)
            seg_l = math.hypot(bx - ax, by - ay) + 1.0
            _add_local_box(bm_hero, uv_hero, mx, my, mz - 3.0, yaw_b, 0.0, 0.0, 0.0, seg_l, HALF_W * 2.0, 4.2, MAT_GOLDEN_GATE)
            _add_local_box(bm_hero, uv_hero, mx, my, mz, yaw_b, 0.0, 0.0, 0.0, seg_l, HALF_W * 1.75, 0.8, 17)

        # Anchorages at South Presidio and North Marin ends
        for s_anch in (-1080.0, 1080.0):
            ax, ay = ux * s_anch, uy * s_anch
            az_s = safe_z(ax, ay)
            _add_local_box(bm_hero, uv_hero, ax, ay, min(az_s, DECK_Z - 4.0) - 4.0, yaw_b, 0.0, 0.0, 0.0, 56.0, HALF_W * 2.4, max(12.0, DECK_Z - az_s + 8.0), 0)

        # Dual Art Deco Stepped Orange Towers (North & South) with piers & cross portals
        for tx, ty in (pS, pN):
            # Concrete underwater fender / base
            add_prism(bm_hero, uv_hero, tx, ty, water_z - 3.0, 10, 30.0, 26.0, 16.0, mat_i=0)
            for side in (-1.0, 1.0):
                lx, ly = tx + nx * side * HALF_W, ty + ny * side * HALF_W
                for tier_z0, tier_h, rw in ((water_z + 10.0, 72.0, 9.5), (water_z + 82.0, 56.0, 8.0), (water_z + 138.0, 48.0, 6.6), (water_z + 186.0, 41.4, 5.2)):
                    _add_local_box(bm_hero, uv_hero, lx, ly, tier_z0, yaw_b, 0.0, 0.0, 0.0, rw * 1.45, rw, tier_h, MAT_GOLDEN_GATE)
                add_prism(bm_hero, uv_hero, lx, ly, water_z + TOWER_H, 6, 1.2, 1.2, 3.0, mat_i=MAT_BEACON_RED)
            # Horizontal Art Deco portal struts connecting legs
            for p_z in (water_z + 36.0, DECK_Z + 28.0, DECK_Z + 66.0, DECK_Z + 104.0, water_z + TOWER_H - 9.0):
                _add_local_box(bm_hero, uv_hero, tx, ty, p_z, yaw_b, 0.0, 0.0, 0.0, 7.2, HALF_W * 2.1, 7.8, MAT_GOLDEN_GATE)

        # Main parabolic suspension cables + vertical suspender ropes!
        t_half = L_main * 0.5
        s_end = 1040.0
        n_c = 52
        for side in (-1.0, 1.0):
            c_pts = []
            for k in range(n_c + 1):
                s = -s_end + (2.0 * s_end * k / n_c)
                if abs(s) <= t_half:
                    u = s / t_half
                    zc = DECK_Z + 5.0 + (water_z + TOWER_H - (DECK_Z + 5.0)) * (u * u)
                else:
                    u = (abs(s) - t_half) / (s_end - t_half)
                    zc = (water_z + TOWER_H) * (1.0 - u) + DECK_Z * u
                c_pts.append((ux * s + nx * side * HALF_W, uy * s + ny * side * HALF_W, zc))
            for k in range(len(c_pts) - 1):
                add_cable_strut(bm_hero, c_pts[k], c_pts[k + 1], 0.92, mat_i=MAT_GOLDEN_GATE, segs=6)
                if k % 2 == 1 and abs(-s_end + (2.0 * s_end * k / n_c)) < s_end - 35.0:
                    cx_r, cy_r, cz_r = c_pts[k]
                    add_cable_strut(bm_hero, (cx_r, cy_r, cz_r), (cx_r, cy_r, DECK_Z), 0.30, mat_i=MAT_GOLDEN_GATE, segs=4)

    elif key == "jp_tokyo_shinjuku":
        # Tokyo Metropolitan Government Building (Kenzo Tange 1991, 243.4m twin towers) at (-389, 0)
        mz = safe_z(-389.0, 0.0)
        _add_local_box(bm_hero, uv_hero, -389.0, 0.0, mz - 1.5, 0.04, 0.0, 0.0, 0.0, 92.0, 56.0, 145.0, 10, tile_m=14.0)
        # Twin upper observation towers (south & north Gothic-Modernist stepped granite towers)
        for dy_t in (-22.0, 22.0):
            _add_local_box(bm_hero, uv_hero, -389.0, dy_t, mz + 143.0, 0.04, 0.0, 0.0, 0.0, 42.0, 32.0, 82.0, 10, tile_m=12.0)
            _add_local_box(bm_hero, uv_hero, -389.0, dy_t, mz + 225.0, 0.04, 0.0, 0.0, 0.0, 30.0, 22.0, 18.4, 12)
        # Shinjuku Mode Gakuen Cocoon Tower (204m elliptical diagrid shell) at (+90, +223)
        cz_m = safe_z(90.0, 223.0)
        add_prism(bm_hero, uv_hero, 90.0, 223.0, cz_m - 1.0, 12, 24.0, 27.5, 115.0, mat_i=10)
        add_prism(bm_hero, uv_hero, 90.0, 223.0, cz_m + 114.0, 12, 27.5, 16.0, 90.0, mat_i=11)
        # Shinjuku Park Tower (235m stepped triple shafts) at (-470, -445)
        pz_s = safe_z(-470.0, -445.0)
        for dx_p, hh_p in ((-24.0, 180.0), (0.0, 235.0), (24.0, 210.0)):
            _add_local_box(bm_hero, uv_hero, -470.0 + dx_p, -445.0, pz_s - 1.0, 0.04, 0.0, 0.0, 0.0, 22.0, 38.0, hh_p, 10)
            add_prism(bm_hero, uv_hero, -470.0 + dx_p, -445.0, pz_s + hh_p - 1.0, 4, 16.0, 0.5, 12.0, mat_i=12)

    elif key == "jp_himeji_castle":
        # Himeji Castle (1609 UNESCO White Heron Keep) on Mt. Himeyama + nested Ko-Tenshu keeps
        moat_z = local_water_z(0.0, -180.0)
        keep_top_ishi = max(safe_z(0.0, 0.0), moat_z + 14.0)
        # Use white shikkui keep style with prominent tiered stone walls
        add_japanese_castle_keep(bm_hero, uv_hero, 0.0, 0.0, moat_z, keep_top_ishi, total_above_ishi=34.5, footprint=24.0, style="himeji")
        # Pair of smaller White Heron Ko-Tenshu corner keeps
        for kx, ky, kh in ((-36.0, -26.0, 19.0), (34.0, 28.0, 21.0)):
            add_japanese_castle_keep(bm_hero, uv_hero, kx, ky, moat_z, keep_top_ishi - 4.0, total_above_ishi=kh, footprint=14.5, style="himeji")
        # Otemon outer gate south
        add_japanese_gate(bm_hero, uv_hero, -120.0, -30.0, safe_z(-120.0, -30.0), yaw=0.3, w=20.0, d=8.5, total_h=14.5, mat_wall=2, mat_col=2, tiers=2)

    elif key == "jp_nara_todaiji":
        # Todai-ji Daibutsuden Hall (1709, 57.0m x 50.5m x 48.7m — world's monumental timber hall) at (0, 0)
        dz = safe_z(0.0, 0.0)
        add_japanese_temple_hall(bm_hero, uv_hero, 0.0, 0.0, dz, yaw=0.02, w=57.0, d=50.5, wall_h=24.0, roof_h=22.0, podium_h=2.7, mat_roof=5)
        # Golden twin Shibi (curved tail roof ornaments) flanking the 57m ridge!
        for sx in (-19.0, 19.0):
            _add_local_frustum(bm_hero, uv_hero, sx, 0.0, dz + 48.0, 0.02, 0.0, 0.0, 0.0, 2.8, 1.8, 1.2, 3.6, 5.2, 8)
        # Nandaimon Great South Gate (1199) at (0, -340)
        nz_g = safe_z(0.0, -340.0)
        add_japanese_gate(bm_hero, uv_hero, 0.0, -340.0, nz_g, yaw=0.02, w=28.8, d=10.6, total_h=25.4, mat_col=3, tiers=2)
        # Kofuku-ji Five-Story Pagoda (50.1m) at (-980, -820)
        kz_p = safe_z(-980.0, -820.0)
        add_japanese_pagoda(bm_hero, uv_hero, -980.0, -820.0, kz_p, yaw=0.0, floors=5, base_w=9.8, total_h=50.1)


def build_one_world_city(key, cache_stem, glb_name, half_ext, is_coastal, base_elev, water_z, allow_perched, clamp_sea_min, clear_zones):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    osm = json.loads((SCRATCH / f"osm_{cache_stem}.json").read_text(encoding="utf-8"))
    elev_grid = json.loads((SCRATCH / f"elev_{cache_stem}.json").read_text(encoding="utf-8"))

    x_min, x_max = -half_ext, half_ext
    y_min, y_max = -half_ext, half_ext
    lat0, lon0 = elev_grid["lat0"], elev_grid["lon0"]
    cos_lat = math.cos(math.radians(lat0))

    el_raw = list(elev_grid["elevations"])
    if clamp_sea_min is not None:
        el_raw = [max(clamp_sea_min, float(v)) for v in el_raw]

    def latlon_to_xy(lat, lon):
        return (lon - lon0) * 111320.0 * cos_lat, (lat - lat0) * 111320.0

    def sample_raw_elev(x, y):
        nx, nz = elev_grid["nx"], elev_grid["nz"]
        xmin, xmax = elev_grid["x_min"], elev_grid["x_max"]
        ymin, ymax = elev_grid["y_min"], elev_grid["y_max"]
        u = max(0.0, min(1.0, (x - xmin) / (xmax - xmin))) * (nx - 1)
        v = max(0.0, min(1.0, (ymax - y) / (ymax - ymin))) * (nz - 1)
        i0, j0 = min(nx - 2, int(u)), min(nz - 2, int(v))
        fx, fz = u - i0, v - j0
        return (el_raw[j0 * nx + i0] * (1 - fx) + el_raw[j0 * nx + i0 + 1] * fx) * (1 - fz) + (
            el_raw[(j0 + 1) * nx + i0] * (1 - fx) + el_raw[(j0 + 1) * nx + i0 + 1] * fx
        ) * fz

    def sample_elev(x, y):
        val = sample_raw_elev(x, y) - base_elev
        return max(0.0, val) if is_coastal else val

    coast_lines, outer_polys, inner_polys, river_segs, park_polys = [], [], [], [], []
    reclaimed_polys, land_pts = [], []
    seen_land_cells = set()
    for el in osm.get("elements", []):
        t = el.get("tags", {}) or {}
        if t.get("natural") == "coastline" and len(el.get("geometry", [])) >= 2:
            coast_lines.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])
        is_recl = (
            t.get("man_made") in ("pier", "quay", "breakwater")
            or t.get("landuse") in ("port",)
            or t.get("leisure") in ("park", "garden", "pitch")
        )
        if is_coastal and is_recl and len(el.get("geometry", [])) >= 4:
            rpts_p = _simplify_water_poly([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]], x_min, x_max, y_min, y_max)
            if rpts_p and t.get("leisure") != "marina":
                reclaimed_polys.append(rpts_p)
        if is_coastal and (("building" in t) or ("highway" in t and t.get("bridge") not in ("yes", "movable", "viaduct") and t.get("tunnel") != "yes")) and el.get("geometry"):
            hpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            step_s = max(1, len(hpts) // 4)
            for idx_p in range(0, len(hpts), step_s):
                px, py = hpts[idx_p]
                if x_min <= px <= x_max and y_min <= py <= y_max:
                    ck = (int(px // 18), int(py // 18))
                    if ck not in seen_land_cells:
                        seen_land_cells.add(ck)
                        land_pts.append((px, py))

        is_w = (t.get("natural") == "water" or t.get("waterway") == "riverbank" or t.get("water") == "moat")
        if is_w:
            if el.get("geometry"):
                pts = _simplify_water_poly([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]], x_min, x_max, y_min, y_max)
                if pts and len(pts) >= 4:
                    outer_polys.append(pts)
            elif el.get("members"):
                o_segs = [[latlon_to_xy(g["lat"], g["lon"]) for g in m["geometry"]] for m in el["members"] if m.get("geometry") and m.get("role", "outer") in ("outer", "")]
                i_segs = [[latlon_to_xy(g["lat"], g["lon"]) for g in m["geometry"]] for m in el["members"] if m.get("geometry") and m.get("role") == "inner"]
                for ring in stitch_rings(o_segs):
                    sp = _simplify_water_poly(ring, x_min, x_max, y_min, y_max)
                    if sp:
                        outer_polys.append(sp)
                for ring in stitch_rings(i_segs):
                    sp = _simplify_water_poly(ring, x_min, x_max, y_min, y_max)
                    if sp:
                        inner_polys.append(sp)
        if t.get("waterway") in ("river", "canal") and len(el.get("geometry", [])) >= 2:
            rpts = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
            hw = 28.0 if t.get("waterway") == "river" else 10.0
            for idx in range(len(rpts) - 1):
                mx, my = 0.5 * (rpts[idx][0] + rpts[idx + 1][0]), 0.5 * (rpts[idx][1] + rpts[idx + 1][1])
                if (not allow_perched) and (not is_coastal) and sample_raw_elev(mx, my) > base_elev + 12.0:
                    continue
                river_segs.append((rpts[idx][0], rpts[idx][1], rpts[idx + 1][0], rpts[idx + 1][1], hw))
        if (t.get("leisure") in ("park", "garden") or t.get("natural") in ("wood", "grassland", "scrub") or t.get("landuse") in ("forest", "grass", "recreation_ground")) and el.get("geometry") and len(el.get("geometry", [])) >= 4:
            park_polys.append([latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]])

    mat_terrain = bpy.data.materials.new(name="KoreaTerrainMat")
    mat_terrain.use_nodes = True
    _t_nt = mat_terrain.node_tree
    _t_bsdf = _t_nt.nodes.get("Principled BSDF")
    _t_bsdf.inputs["Roughness"].default_value = 0.94
    _t_attr = _t_nt.nodes.new("ShaderNodeVertexColor")
    _t_attr.layer_name = "Col"
    _t_nt.links.new(_t_attr.outputs["Color"], _t_bsdf.inputs["Base Color"])

    mat_asphalt = make_mat("RoadAsphalt", (0.14, 0.15, 0.18), 0.02, 0.84)
    mat_road_mark = make_mat("RoadMarking", (0.86, 0.86, 0.82), 0.0, 0.70)
    mat_trail = make_mat("TrailPath", (0.48, 0.42, 0.36), 0.0, 0.88)
    mat_bridge = make_mat("BridgeDeck", (0.30, 0.33, 0.38), 0.15, 0.65)
    mat_parking = make_mat("ParkingAsphalt", (0.20, 0.22, 0.26), 0.02, 0.84)
    mat_dark_steel = make_mat("DarkSteel", (0.09, 0.11, 0.15), 0.78, 0.30)
    mat_sea = make_mat("HanRiverWater", (0.04, 0.27, 0.46), 0.38, 0.11, (0.02, 0.15, 0.29), 0.28)
    mat_trunk = make_mat("TreeTrunk", (0.34, 0.24, 0.16), 0.0, 0.90)
    mat_leaf = make_mat("TreeCanopy1", (0.15, 0.43, 0.18), 0.0, 0.84)

    bldg_mats = create_building_palette()
    veh_mats = create_vehicle_palette()
    rail_mats = create_rail_palette()
    hero_mats = create_world_arch_materials()

    water_z_grid = None
    if allow_perched:
        water_field, water_z_grid = build_japan_perched_water_mesh(
            cache_stem, x_min, x_max, y_min, y_max, outer_polys, inner_polys, river_segs, sample_raw_elev, base_elev, mat_sea
        )
    else:
        water_field = build_stage2_water_mesh(
            cache_stem, x_min, x_max, y_min, y_max, water_z, is_coastal,
            coast_lines, outer_polys, inner_polys, river_segs, sample_raw_elev, base_elev, mat_sea,
            reclaimed_polys=reclaimed_polys, land_pts=land_pts,
        )

    def _samp_grid(grid_arr, x, y):
        nu, nv = grid_arr.shape[1], grid_arr.shape[0]
        u = max(0.0, min(1.0, (x - x_min) / (x_max - x_min))) * (nu - 1)
        v = max(0.0, min(1.0, (y - y_min) / (y_max - y_min))) * (nv - 1)
        i0, j0 = min(nu - 2, int(u)), min(nv - 2, int(v))
        fx, fy = u - i0, v - j0
        return float(
            (grid_arr[j0, i0] * (1 - fx) + grid_arr[j0, i0 + 1] * fx) * (1 - fy)
            + (grid_arr[j0 + 1, i0] * (1 - fx) + grid_arr[j0 + 1, i0 + 1] * fx) * fy
        )

    def sample_wf(x, y):
        return _samp_grid(water_field, x, y)

    def local_water_z(x, y):
        return _samp_grid(water_z_grid, x, y) if water_z_grid is not None else water_z

    def in_water(x, y):
        return sample_wf(x, y) >= 0.42

    gx = gy = 160
    bm_ter = bmesh.new()
    col_layer = bm_ter.loops.layers.color.new("Col")
    vgrid = []
    for j in range(gy):
        y = y_min + (y_max - y_min) * (j / (gy - 1))
        row = []
        for i in range(gx):
            x = x_min + (x_max - x_min) * (i / (gx - 1))
            land_z = sample_elev(x, y)
            w = sample_wf(x, y)
            wz_l = local_water_z(x, y)
            s = max(0.0, min(1.0, (w - 0.30) / 0.38))
            carve = s * s * (3.0 - 2.0 * s)
            base_land = max(wz_l + 0.50, land_z)
            z = base_land * (1.0 - carve) + (wz_l - 2.5) * carve
            row.append(bm_ter.verts.new((x, y, z)))
        vgrid.append(row)
    bm_ter.verts.ensure_lookup_table()
    park_bboxes = [(min(p[0] for p in poly), max(p[0] for p in poly), min(p[1] for p in poly), max(p[1] for p in poly), poly) for poly in park_polys]

    def _is_park_fast(px, py, _pz):
        for xmin_p, xmax_p, ymin_p, ymax_p, poly in park_bboxes:
            if xmin_p <= px <= xmax_p and ymin_p <= py <= ymax_p and _pt_in_poly(px, py, poly):
                return True
        return False

    paint_smooth_terrain_bmesh(bm_ter, col_layer, vgrid, sample_wf, _is_park_fast, water_z, is_coastal, blur_passes=2)
    ter_mesh = bpy.data.meshes.new(cache_stem + "_TerrainMesh")
    bm_ter.to_mesh(ter_mesh)
    bm_ter.free()
    ter_obj = bpy.data.objects.new(f"{cache_stem}_Terrain", ter_mesh)
    ter_obj.data.materials.append(mat_terrain)
    bpy.context.collection.objects.link(ter_obj)

    bm_ter_bvh = bmesh.new()
    bm_ter_bvh.from_mesh(ter_mesh)
    ter_bvh = BVHTree.FromBMesh(bm_ter_bvh)
    bm_ter_bvh.free()

    def ter_z_max(x, y):
        zs = []
        for dx, dy in ((0.0, 0.0), (1.8, 0.0), (-1.8, 0.0), (0.0, 1.8), (0.0, -1.8)):
            loc, _, _, _ = ter_bvh.ray_cast(Vector((x + dx, y + dy, 2500.0)), Vector((0.0, 0.0, -1.0)), 5000.0)
            if loc is not None:
                zs.append(loc.z)
        return max(zs) if zs else None

    def safe_z(x, y):
        wz_l = local_water_z(x, y)
        if in_water(x, y):
            return wz_l + 0.4
        return max(wz_l + 0.55, sample_elev(x, y))

    bridge_abut_map = {}
    approach_pts = []

    def _compute_abut_z(ax, ay):
        tz = ter_z_max(ax, ay)
        tz_base = tz if tz is not None else safe_z(ax, ay)
        raw_base = max(local_water_z(ax, ay) + 0.65, sample_elev(ax, ay))
        return max(tz_base + 0.58, raw_base + 0.80), max(tz_base + 0.48, raw_base + 0.70)

    for el in osm.get("elements", []):
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        t = el.get("tags", {}) or {}
        if "highway" not in t or t.get("tunnel") == "yes" or t.get("bridge") not in ("yes", "movable", "viaduct"):
            continue
        pts2d = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        for seg in clip_polyline_to_rect(pts2d, x_min, x_max, y_min, y_max):
            if len(seg) < 2:
                continue
            for ax, ay in (seg[0], seg[-1]):
                z_r, z_t = _compute_abut_z(ax, ay)
                bridge_abut_map[(round(ax, 2), round(ay, 2))] = (z_r, z_t)
                approach_pts.append((ax, ay, z_r, z_t))

    def abutment_z_fn(x, y, is_road_type):
        kpt = (round(x, 2), round(y, 2))
        if kpt in bridge_abut_map:
            return bridge_abut_map[kpt][0 if is_road_type else 1]
        for ax, ay, zr, zt in approach_pts:
            if math.hypot(x - ax, y - ay) <= 2.2:
                return zr if is_road_type else zt
        return None

    def add_ribbon(bm, pts_xyz, half_w):
        if len(pts_xyz) < 2:
            return
        prev_l = prev_r = None
        for idx, (x, y, z) in enumerate(pts_xyz):
            dx = (pts_xyz[idx + 1][0] - x) if idx < len(pts_xyz) - 1 else (x - pts_xyz[idx - 1][0])
            dy = (pts_xyz[idx + 1][1] - y) if idx < len(pts_xyz) - 1 else (y - pts_xyz[idx - 1][1])
            ln = math.hypot(dx, dy)
            if ln < 1e-4:
                continue
            nx, ny = -dy / ln * half_w, dx / ln * half_w
            vl = bm.verts.new((x + nx, y + ny, z))
            vr = bm.verts.new((x - nx, y - ny, z))
            if prev_l is not None:
                try:
                    bm.faces.new((prev_l, prev_r, vr, vl))
                except ValueError:
                    pass
            prev_l, prev_r = vl, vr

    bm_roads, bm_trails, bm_bridges, bm_rails = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    bm_park, bm_lines, bm_bldg, bm_rooftop = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    bm_veh, bm_trunks, bm_leaves, bm_hero = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    uv_bldg = bm_bldg.loops.layers.uv.new("UVMap")
    uv_hero = bm_hero.loops.layers.uv.new("UVMap")
    rng_seed = abs(hash(key)) % 10000
    park_count = 0

    for el in osm.get("elements", []):
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        t = el.get("tags", {}) or {}
        pts2d = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        if "highway" in t:
            # Skip Golden Gate Strait water-level duplicate bridges where our custom 67m suspension bridge spans
            if key == "us-golden-gate" and (t.get("bridge") or any(abs(p[0]) < 360.0 and abs(p[1]) < 1180.0 and in_water(p[0], p[1]) for p in pts2d)):
                continue
            drape_osm_highways(t, pts2d, x_min, x_max, y_min, y_max, safe_z, sample_elev, water_z, add_ribbon, bm_roads, bm_trails, bm_bridges, bridge_min_clearance=7.5, abutment_z_fn=abutment_z_fn, approach_pts=approach_pts)
        if t.get("railway") in ("rail", "light_rail", "monorail", "tram") and t.get("tunnel") != "yes":
            for seg in clip_polyline_to_rect(pts2d, x_min, x_max, y_min, y_max):
                if len(seg) >= 2:
                    is_rbr = t.get("bridge") == "yes"
                    r_pts = [(x, y, (max(local_water_z(x, y) + 7.5, sample_elev(x, y)) if is_rbr else safe_z(x, y)) + 0.22) for x, y in resample_polyline_2d(seg, 14.0)]
                    add_railway_track(bm_rails, r_pts, include_ballast=not is_rbr, add_catenary=not t.get("service"))
        if t.get("amenity") == "parking" and len(pts2d) >= 4:
            poly = pts2d[:-1] if pts2d[0] == pts2d[-1] else pts2d
            cx, cy = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
            if x_min <= cx <= x_max and y_min <= cy <= y_max and not in_water(cx, cy):
                pz = safe_z(cx, cy) + 0.35
                try:
                    bm_park.faces.new([bm_park.verts.new((p[0], p[1], pz)) for p in poly])
                    populate_parking_vehicles(bm_lines, bm_veh, poly, pz, park_count)
                    park_count += 1
                except ValueError:
                    pass

    # Filter & prioritize buildings cleanly (cap 11,500 buildings so GLBs stay light & crisp)
    cand_bldgs = []
    bldg_centroids = {}
    for el in osm.get("elements", []):
        tags = el.get("tags", {}) or {}
        if ("building" not in tags and "building:part" not in tags) or not el.get("geometry"):
            continue
        pts2d = [latlon_to_xy(g["lat"], g["lon"]) for g in el["geometry"]]
        if len(pts2d) < 3:
            continue
        pts_base = pts2d[:-1] if pts2d[0] == pts2d[-1] else pts2d
        if len(pts_base) < 3:
            continue
        cx = sum(p[0] for p in pts_base) / len(pts_base)
        cy = sum(p[1] for p in pts_base) / len(pts_base)
        if not (x_min <= cx < x_max and y_min <= cy < y_max) or in_water(cx, cy):
            continue
        if any(math.hypot(cx - kx, cy - ky) < kr for kx, ky, kr in clear_zones):
            continue
        b_xs, b_ys = [p[0] for p in pts_base], [p[1] for p in pts_base]
        bw, bh = max(b_xs) - min(b_xs), max(b_ys) - min(b_ys)
        if bw < 2.8 or bh < 2.8:
            continue
        gx_c, gy_c = int(cx // 6), int(cy // 6)
        if any((ox - cx) ** 2 + (oy - cy) ** 2 < 24.0 for ix in range(gx_c - 1, gx_c + 2) for iy in range(gy_c - 1, gy_c + 2) for ox, oy in bldg_centroids.get((ix, iy), ())):
            continue
        bldg_centroids.setdefault((gx_c, gy_c), []).append((cx, cy))
        try:
            levels = float(tags.get("building:levels", 0))
        except ValueError:
            levels = 0
        try:
            raw_h = float(str(tags.get("height", "0")).replace("m", "").strip())
        except ValueError:
            raw_h = 0.0
        h = max(4.2, min(420.0, raw_h if raw_h > 3.5 else (levels * 3.5 if levels > 0 else 12.5)))
        cand_bldgs.append((h * 2.0 + math.sqrt(bw * bh) * 0.25, pts_base, cx, cy, h, levels, tags))

    if len(cand_bldgs) > 11500:
        cand_bldgs.sort(key=lambda r: -r[0])
        cand_bldgs = cand_bldgs[:11500]

    b_count = 0
    for _, pts_base, cx, cy, h, levels, tags in cand_bldgs:
        nm = tags.get("name", "")
        cz = safe_z(cx, cy)
        mat_i = pick_jp_building_mat_index(tags, levels, h, b_count, nm, key)
        if key == "es-sagrada-familia" and h < 28.0:
            mat_i = (b_count % 3) and 2 or 3 # Eixample limestone & terracotta tones
        try:
            add_extruded_building(bm_bldg, uv_bldg, bm_rooftop, pts_base, cx, cy, cz, h, mat_i, roof_mat_i=6)
            b_count += 1
        except ValueError:
            pass

    tree_n = 0
    for pp in park_polys:
        pxs, pys = [p[0] for p in pp], [p[1] for p in pp]
        if not pxs:
            continue
        step = 34.0
        tx = max(x_min + 20, min(pxs))
        while tx <= min(x_max - 20, max(pxs)) and tree_n < 360:
            ty = max(y_min + 20, min(pys))
            while ty <= min(y_max - 20, max(pys)) and tree_n < 360:
                if _pt_in_poly(tx, ty, pp) and not in_water(tx, ty):
                    if not any(math.hypot(tx - kx, ty - ky) < 16.0 for kx, ky, _ in clear_zones):
                        rng_seed += 1
                        add_natural_city_tree(bm_trunks, bm_leaves, bm_add_cyl, bm_add_sphere, tx, ty, safe_z(tx, ty), sc=1.05, seed=rng_seed)
                        tree_n += 1
                ty += step
            tx += step

    build_hero_monuments(key, bm_hero, uv_hero, safe_z, local_water_z, water_z)

    def finish(bm, nm, mats):
        mesh = bpy.data.meshes.new(nm + "_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(nm, mesh)
        for m in mats:
            obj.data.materials.append(m)
        bpy.context.collection.objects.link(obj)
        return obj

    finish(bm_roads, f"{cache_stem}_Roads", [mat_asphalt])
    finish(bm_trails, f"{cache_stem}_Trails", [mat_trail])
    finish(bm_bridges, f"{cache_stem}_Bridges", [mat_bridge])
    finish(bm_rails, f"{cache_stem}_Rails", rail_mats)
    finish(bm_park, f"{cache_stem}_Parking", [mat_parking])
    finish(bm_bldg, f"{cache_stem}_Bldgs", bldg_mats)
    finish(bm_rooftop, f"{cache_stem}_Roofs", [mat_dark_steel])
    finish(bm_lines, f"{cache_stem}_ParkingLines", [mat_road_mark])
    finish(bm_veh, f"{cache_stem}_Vehicles", veh_mats)
    finish(bm_hero, f"{cache_stem}_Landmarks", hero_mats)
    finish(bm_trunks, f"{cache_stem}_TreeTrunks", [mat_trunk])
    finish(bm_leaves, f"{cache_stem}_TreeCanopies", [mat_leaf])

    out_path = str(OUT_DIR / glb_name)
    tmp_path = out_path + ".tmp.glb"
    bpy.ops.export_scene.gltf(
        filepath=tmp_path,
        export_format="GLB",
        export_apply=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_draco_color_quantization=10,
    )
    os.replace(tmp_path, out_path)
    print(f"EXPORTED {key} -> bldgs:{b_count} trees:{tree_n} file:{glb_name} size:{os.path.getsize(out_path)/1048576:.2f} MB", flush=True)


def main():
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    for spec in WORLD_SPECS:
        if only is None or spec[0] in only:
            build_one_world_city(*spec)


if __name__ == "__main__":
    main()
