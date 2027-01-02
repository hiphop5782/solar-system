"""Blender 5.0 offline photorealistic 3DGS baker for Wave 1 major landmarks:
  - src/assets/splats/landmarks/ny-liberty.bin.gz         (185,000 splats)
  - src/assets/splats/landmarks/tokyo-tower.bin.gz        (195,000 splats)
  - src/assets/splats/landmarks/seoul-namsan-tower.bin.gz (165,000 splats)

Usage: blender -b --factory-startup -P tools/landmark-splat/bake_wave1.py
"""
import sys
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from splat_utils import pack_lspl, fbm_noise, sample_bmesh_to_splats
from sculpt_wave1 import (
    build_liberty_monument,
    build_tokyo_tower_monument,
    build_nseoul_tower_monument,
)

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'src/assets/splats/landmarks'
NPZ_PATH = Path(r'C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch\wave_ref_textures.npz')


def load_liberty_detail_tile():
    if not NPZ_PATH.exists():
        return None
    pack = np.load(NPZ_PATH)
    return pack['liberty_detail'] if 'liberty_detail' in pack else None


LIB_DETAIL = load_liberty_detail_tile()


def shade_liberty(P, N, UV, mat, ao, rng):
    """Real Statue of Liberty verdigris copper patina + ashlar Connecticut granite + night floodlights."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.36, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.28, P[:, 1] * 0.28, P[:, 2] * 0.28)
    micro = rng.normal(0.0, 0.024, (n, 1)).astype(np.float32)

    # Copper Verdigris (mat 0) matching daylight w1_liberty_7 sage-mint bronze & vertical rain patina
    verd_light = np.array([0.47, 0.69, 0.60], dtype=np.float32)
    verd_crev = np.array([0.28, 0.48, 0.40], dtype=np.float32)
    patina_streak = 0.5 + 0.5 * np.sin(P[:, 0] * 1.45 + P[:, 2] * 1.35 + 0.4 * noise)
    m0 = mat == 0
    blend = np.clip(0.30 + 0.45 * np.clip(N[m0, 1] * 0.5 + 0.5, 0, 1) + 0.22 * patina_streak[m0], 0, 1)[:, None]
    rgb[m0] = verd_crev * (1.0 - blend) + verd_light * blend
    if LIB_DETAIL is not None and m0.any():
        dh, dw = LIB_DETAIL.shape
        iu = np.clip(np.round(((P[m0, 0] + 7.5) / 15.0) * (dw - 1)).astype(np.int32), 0, dw - 1)
        iv = np.clip(np.round((1.0 - (P[m0, 1] - 35.8) / 42.0) * (dh - 1)).astype(np.int32), 0, dh - 1)
        rgb[m0] *= LIB_DETAIL[iv, iu][:, None]
    emit[m0] = np.where(P[m0, 1] > 73.0, 0.72, 0.58)  # statue emerald-mint uplift at night

    # Bronze shadow / chains / torch trim (mat 1)
    m1 = mat == 1
    rgb[m1] = np.array([0.26, 0.38, 0.34], dtype=np.float32)
    emit[m1] = 0.34

    # Fort Wood Ashlar Granite Pedestal (mat 2) w/ 1.05m horizontal + staggered vertical mortar joints
    m2 = mat == 2
    course_y = np.floor(P[:, 1] / 1.05)
    horiz_seam = np.abs((P[:, 1] % 1.05) - 0.04) < 0.032
    perim_u = np.where(np.abs(N[:, 0]) > np.abs(N[:, 2]), P[:, 2], P[:, 0])
    vert_seam = np.abs(((perim_u + (course_y % 2) * 1.15) % 2.3) - 0.04) < 0.032
    is_mortar = (horiz_seam | vert_seam) & (P[:, 1] < 34.8)
    block_var = 0.97 + 0.03 * np.sin(course_y * 1.9 + np.floor(perim_u / 2.3) * 3.1)
    granite = np.array([0.75, 0.69, 0.62], dtype=np.float32) * block_var[:, None]
    granite[is_mortar] *= 0.82
    rgb[m2] = granite[m2]
    emit[m2] = np.where(P[m2, 1] > 23.0, 0.62, 0.42)

    # Torch flame golden glow (mat 3)
    m3 = mat == 3
    rgb[m3] = np.array([0.94, 0.76, 0.28], dtype=np.float32)
    emit[m3] = 0.98

    # Deep recessed loggia walls (mat 4) -> warm amber night uplight matching w1_liberty_2.jpg
    m4 = mat == 4
    rgb[m4] = np.array([0.40, 0.36, 0.33], dtype=np.float32)
    emit[m4] = 0.84

    rgb = rgb * (0.48 + 0.54 * ao[:, None]) * (1.0 + 0.018 * noise[:, None] + micro * 0.65)
    return np.clip(rgb, 0.05, 0.96), emit


def shade_tokyo_tower(P, N, UV, mat, ao, rng):
    """International Orange + Aviation White 3D steel lattice + glowing Landmark Light."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.50, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.14, P[:, 1] * 0.14, P[:, 2] * 0.14)
    micro = rng.normal(0.0, 0.020, (n, 1)).astype(np.float32)

    # International Orange steelwork (mat 0)
    m0 = mat == 0
    rgb[m0] = np.array([0.84, 0.29, 0.14], dtype=np.float32)
    # Warm night Landmark Light tapers softly up the lower & middle spire
    emit[m0] = 0.66 + 0.20 * np.exp(-np.maximum(0.0, P[m0, 1] - 40.0) / 145.0)

    # Aviation White steel bands (mat 1)
    m1 = mat == 1
    rgb[m1] = np.array([0.86, 0.86, 0.84], dtype=np.float32)
    emit[m1] = 0.72

    # Pier Concrete pads (mat 2)
    m2 = mat == 2
    rgb[m2] = np.array([0.75, 0.74, 0.72], dtype=np.float32)
    emit[m2] = 0.44

    # Observatory panoramic curtainwall (mat 3): crisp horizontal glass stories w/ sharp mullion mullions
    m3 = mat == 3
    horiz_u = np.where(np.abs(N[m3, 0]) > np.abs(N[m3, 2]), P[m3, 2], P[m3, 0])
    is_mull = (np.abs((horiz_u % 2.2) - 1.1) < 0.16) | (np.abs((P[m3, 1] - 147.8)) > 2.3) & (np.abs((P[m3, 1] - 155.0)) > 1.9)
    rgb[m3] = np.where(is_mull[:, None], np.array([0.22, 0.25, 0.30]), np.array([0.32, 0.40, 0.48]))
    emit[m3] = np.where(is_mull, 0.22, 0.94)

    # Red aviation beacons (mat 4)
    m4 = mat == 4
    rgb[m4] = np.array([0.96, 0.24, 0.22], dtype=np.float32)
    emit[m4] = 0.98

    rgb = rgb * (0.48 + 0.56 * ao[:, None]) * (1.0 + 0.03 * noise[:, None] + micro)
    return np.clip(rgb, 0.06, 0.96), emit


def shade_nseoul_tower(P, N, UV, mat, ao, rng):
    """Fluted off-white concrete shaft + ribbed funnel + striped broadcast mast."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.40, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.20, P[:, 1] * 0.20, P[:, 2] * 0.20)
    micro = rng.normal(0.0, 0.022, (n, 1)).astype(np.float32)

    # Concrete fluted shaft (mat 0)
    m0 = mat == 0
    seam = (np.abs((P[:, 1] % 4.0) - 0.08) < 0.06) & (P[:, 1] < 101.0)
    conc = np.array([0.81, 0.82, 0.81], dtype=np.float32) * (1.0 - 0.14 * seam[:, None])
    rgb[m0] = conc[m0]
    emit[m0] = 0.56

    # Aluminum white collars & 3D steel lattice mast (mat 1)
    m1 = mat == 1
    rgb[m1] = np.array([0.86, 0.87, 0.87], dtype=np.float32)
    emit[m1] = np.where(P[m1, 1] > 140.0, 0.68, 0.46)

    # Observatory glass bands (mat 2): crisp radial dark slate window panes separated by clean mullions
    m2 = mat == 2
    ang_m = np.arctan2(P[m2, 0], P[m2, 2]) * 12.0
    is_mull_ns = np.abs(np.cos(ang_m)) < 0.16
    rgb[m2] = np.where(is_mull_ns[:, None], np.array([0.18, 0.20, 0.24]), np.array([0.24, 0.32, 0.40]))
    emit[m2] = np.where(is_mull_ns, 0.22, 0.94)

    # Red aviation bands & beacons (mat 3)
    m3 = mat == 3
    is_beacon = P[m3, 1] > 235.0
    rgb[m3] = np.array([0.84, 0.20, 0.20], dtype=np.float32)
    emit[m3] = np.where(is_beacon, 0.98, 0.72)

    rgb = rgb * (0.48 + 0.56 * ao[:, None]) * (1.0 + 0.035 * noise[:, None] + micro)
    return np.clip(rgb, 0.06, 0.96), emit


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Statue of Liberty (205,000 crisp splats — tighter pedestal sigma!)
    bm_lib = build_liberty_monument()
    lib_budgets = {
        'statue': ({0, 1}, 110000, 0.88),
        'pedestal': ({2, 4}, 90000, 0.85),
        'flame': ({3}, 5000, 0.82),
    }
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        bm_lib, lib_budgets, shade_liberty, seed=501, ao_dist=3.0, sig_bounds=(0.055, 0.16)
    )
    pack_lspl(OUT_DIR / 'ny-liberty.bin.gz', P, S, Q, RGBA, emit, N)

    # 2. Tokyo Tower (195,000 crisp lattice splats — tighter steelwork sigma!)
    bm_tok = build_tokyo_tower_monument()
    tok_budgets = {
        'orange': ({0}, 115000, 0.84),
        'white': ({1}, 48000, 0.84),
        'base': ({2, 3, 4}, 32000, 0.88),
    }
    P2, S2, Q2, RGBA2, emit2, N2 = sample_bmesh_to_splats(
        bm_tok, tok_budgets, shade_tokyo_tower, seed=502, ao_dist=4.5, sig_bounds=(0.11, 0.26)
    )
    pack_lspl(OUT_DIR / 'tokyo-tower.bin.gz', P2, S2, Q2, RGBA2, emit2, N2)

    # 3. N Seoul Tower (165,000 splats)
    bm_ns = build_nseoul_tower_monument()
    ns_budgets = {
        'shaft': ({0}, 78000, 0.92),
        'pod_mast': ({1, 3}, 62000, 0.90),
        'glass': ({2}, 25000, 0.90),
    }
    P3, S3, Q3, RGBA3, emit3, N3 = sample_bmesh_to_splats(
        bm_ns, ns_budgets, shade_nseoul_tower, seed=503, ao_dist=3.5, sig_bounds=(0.11, 0.34)
    )
    pack_lspl(OUT_DIR / 'seoul-namsan-tower.bin.gz', P3, S3, Q3, RGBA3, emit3, N3)


if __name__ == '__main__':
    main()
