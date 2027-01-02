"""Blender 5.0 offline photorealistic 3DGS baker for Wave 2 world monuments:
  - src/assets/splats/landmarks/london-bigben.bin.gz     (180,000 splats)
  - src/assets/splats/landmarks/rome-colosseum.bin.gz    (195,000 splats)
  - src/assets/splats/landmarks/sydney-opera.bin.gz      (185,000 splats)
  - src/assets/splats/landmarks/agra-tajmahal.bin.gz     (190,000 splats)
  - src/assets/splats/landmarks/rio-christ.bin.gz        (155,000 splats)

Usage: blender -b --factory-startup -P tools/landmark-splat/bake_wave2.py
"""
import sys
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from splat_utils import pack_lspl, fbm_noise, sample_bmesh_to_splats
from sculpt_wave2 import (
    build_bigben_monument,
    build_colosseum_monument,
    build_sydney_opera_monument,
    build_taj_monument,
    build_rio_christ_monument,
)

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'src/assets/splats/landmarks'
NPZ_PATH = Path(r'C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch\wave_ref_textures.npz')
PACK = np.load(NPZ_PATH) if NPZ_PATH.exists() else {}


def shade_bigben(P, N, UV, mat, ao, rng):
    """Restored Big Ben clock dial + Bath limestone Gothic traceries + Ayrton emerald belfry wash."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.36, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.2, P[:, 1] * 0.2, P[:, 2] * 0.2)
    micro = rng.normal(0.0, 0.020, (n, 1)).astype(np.float32)

    m0 = mat == 0
    seam = (np.abs((P[:, 1] % 1.1) - 0.04) < 0.03)
    rgb[m0] = np.array([0.78, 0.69, 0.54], dtype=np.float32) * (1.0 - 0.14 * seam[m0, None])
    emit[m0] = np.where(P[m0, 1] > 55.0, 0.68, 0.44)

    m1 = mat == 1
    rgb[m1] = np.array([0.65, 0.56, 0.42], dtype=np.float32)
    emit[m1] = np.where(P[m1, 1] > 55.0, 0.54, 0.32)

    m2 = mat == 2
    rgb[m2] = np.array([0.24, 0.29, 0.35], dtype=np.float32)
    emit[m2] = 0.26

    m3 = mat == 3
    rgb[m3] = np.array([0.87, 0.68, 0.28], dtype=np.float32)
    emit[m3] = 0.80

    m4 = mat == 4
    if m4.any() and 'bigben_clock' in PACK:
        ct = PACK['bigben_clock']
        ch, cw, _ = ct.shape
        iu = np.clip(np.round(UV[m4, 0] * (cw - 1)).astype(np.int32), 0, cw - 1)
        iv = np.clip(np.round((1.0 - UV[m4, 1]) * (ch - 1)).astype(np.int32), 0, ch - 1)
        rgb[m4] = ct[iv, iu]
    else:
        rgb[m4] = np.array([0.92, 0.89, 0.82], dtype=np.float32)
    emit[m4] = 0.96

    m5 = mat == 5
    is_belfry = P[m5, 1] > 70.0
    rgb[m5] = np.where(is_belfry[:, None], np.array([0.34, 0.78, 0.56]), np.array([0.74, 0.64, 0.44]))
    emit[m5] = np.where(P[m5, 1] > 86.0, 0.98, 0.90)

    rgb = rgb * (0.46 + 0.56 * ao[:, None]) * (1.0 + 0.025 * noise[:, None] + micro)
    return np.clip(rgb, 0.05, 0.96), emit


def shade_colosseum(P, N, UV, mat, ao, rng):
    """Roman travertine arcade stonework + exposed interior terracotta brickwork + nocturnal gallery glow."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.34, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.14, P[:, 1] * 0.14, P[:, 2] * 0.14)
    micro = rng.normal(0.0, 0.024, (n, 1)).astype(np.float32)

    m0 = mat == 0
    seam = np.abs((P[:, 1] % 1.2) - 0.05) < 0.04
    trav = np.array([0.80, 0.70, 0.57], dtype=np.float32) * (1.0 - 0.16 * seam[:, None])
    rgb[m0] = trav[m0]
    emit[m0] = 0.48

    m1 = mat == 1
    rgb[m1] = np.array([0.65, 0.41, 0.28], dtype=np.float32)
    emit[m1] = 0.32

    m2 = mat == 2
    rgb[m2] = np.array([0.24, 0.19, 0.16], dtype=np.float32)
    emit[m2] = 0.22

    m3 = mat == 3
    rgb[m3] = np.array([0.74, 0.55, 0.32], dtype=np.float32)
    emit[m3] = 0.95

    m4 = mat == 4
    is_floor = P[m4, 1] < 1.05
    rgb[m4] = np.where(is_floor[:, None], np.array([0.72, 0.62, 0.47]), np.array([0.52, 0.41, 0.30]))
    emit[m4] = 0.28

    rgb = rgb * (0.44 + 0.60 * ao[:, None]) * (1.0 + 0.035 * noise[:, None] + micro)
    return np.clip(rgb, 0.05, 0.96), emit


def shade_sydney_opera(P, N, UV, mat, ao, rng):
    """Chevron cream/white Swedish ceramic tile shells + concrete inner ribs + bronze glass curtainwall."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.40, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.16, P[:, 1] * 0.16, P[:, 2] * 0.16)
    micro = rng.normal(0.0, 0.018, (n, 1)).astype(np.float32)

    m0 = mat == 0
    chevron = (np.sin((UV[m0, 1] * 14.0 + np.abs(UV[m0, 0] - 1.4) * 18.0)) > 0.0)
    grid_line = (np.abs(((UV[m0, 1] * 28.0) % 1.0) - 0.5) < 0.08)
    tile_rgb = np.where(chevron[:, None], np.array([0.93, 0.90, 0.84]), np.array([0.85, 0.82, 0.75]))
    tile_rgb[grid_line] *= 0.90
    rgb[m0] = tile_rgb
    emit[m0] = 0.62

    m1 = mat == 1
    rgb[m1] = np.array([0.75, 0.70, 0.62], dtype=np.float32)
    emit[m1] = 0.66

    m2 = mat == 2
    rgb[m2] = np.array([0.36, 0.30, 0.25], dtype=np.float32)
    emit[m2] = 0.92

    m3 = mat == 3
    seam = np.abs((P[m3, 1] % 1.0) - 0.04) < 0.03
    rgb[m3] = np.array([0.73, 0.62, 0.57], dtype=np.float32) * (1.0 - 0.15 * seam[:, None])
    emit[m3] = 0.42

    rgb = rgb * (0.48 + 0.56 * ao[:, None]) * (1.0 + 0.02 * noise[:, None] + micro)
    return np.clip(rgb, 0.06, 0.97), emit


def shade_taj_mahal(P, N, UV, mat, ao, rng):
    """Gleaming Makrana marble + pietra dura iwan inlay frames + Agra red sandstone flankings."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.38, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.14, P[:, 1] * 0.14, P[:, 2] * 0.14)
    micro = rng.normal(0.0, 0.016, (n, 1)).astype(np.float32)

    m0 = mat == 0
    seam = np.abs((P[m0, 1] % 1.35) - 0.04) < 0.03
    marble = np.array([0.92, 0.89, 0.84], dtype=np.float32) * (1.0 - 0.09 * seam[:, None])
    # Subtle pietra dura dark stone inlay borders along central Pishtaq portal spandrels
    is_pishtaq = ((np.abs(P[m0, 0]) < 12.2) & (np.abs(P[m0, 2]) > 27.5)) | ((np.abs(P[m0, 2]) < 12.2) & (np.abs(P[m0, 0]) > 27.5))
    is_band = is_pishtaq & ((np.abs(P[m0, 1] - 39.5) < 0.5) | (np.abs(P[m0, 0]) > 9.5) & (np.abs(P[m0, 0]) < 10.1))
    marble[is_band] = np.array([0.38, 0.34, 0.30], dtype=np.float32)
    rgb[m0] = marble
    emit[m0] = np.where(P[m0, 1] > 42.0, 0.56, 0.44)

    m1 = mat == 1
    rgb[m1] = np.array([0.28, 0.23, 0.20], dtype=np.float32)
    emit[m1] = 0.86

    m2 = mat == 2
    seam_s = np.abs((P[m2, 1] % 1.1) - 0.04) < 0.03
    rgb[m2] = np.array([0.62, 0.32, 0.25], dtype=np.float32) * (1.0 - 0.14 * seam_s[:, None])
    emit[m2] = 0.38

    m3 = mat == 3
    rgb[m3] = np.array([0.90, 0.74, 0.28], dtype=np.float32)
    emit[m3] = 0.88

    rgb = rgb * (0.48 + 0.56 * ao[:, None]) * (1.0 + 0.02 * noise[:, None] + micro)
    return np.clip(rgb, 0.06, 0.97), emit


def shade_rio_christ(P, N, UV, mat, ao, rng):
    """Art Deco 0.16m soapstone mosaic triangles + dark chapel plinth & warm Corcovado uplighting."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.40, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.35, P[:, 1] * 0.35, P[:, 2] * 0.35)
    micro = rng.normal(0.0, 0.022, (n, 1)).astype(np.float32)

    m0 = mat == 0
    tile_chk = 0.95 + 0.05 * np.sin(P[m0, 0] * 18.0 + P[m0, 1] * 14.0) * np.cos(P[m0, 2] * 18.0 - P[m0, 1] * 12.0)
    rgb[m0] = np.array([0.81, 0.81, 0.76], dtype=np.float32) * tile_chk[:, None]
    # Iconic upward Corcovado night floodlighting on east-facing chest, arms, face (+X after YAW=1.7315)
    emit[m0] = np.where(P[m0, 0] > 3.2, 0.88, 0.52)

    m1 = mat == 1
    rgb[m1] = np.array([0.44, 0.41, 0.38], dtype=np.float32)
    emit[m1] = 0.46

    m2 = mat == 2
    rgb[m2] = np.array([0.34, 0.24, 0.17], dtype=np.float32)
    emit[m2] = 0.24

    rgb = rgb * (0.46 + 0.58 * ao[:, None]) * (1.0 + 0.025 * noise[:, None] + micro)
    return np.clip(rgb, 0.05, 0.96), emit


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 4. London Big Ben / Westminster (180,000 splats)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_bigben_monument(),
        {'clock': ({4}, 14000, 0.80), 'tower': ({0, 1, 3}, 118000, 0.88), 'roof': ({2, 5}, 48000, 0.88)},
        shade_bigben, seed=601, ao_dist=3.0, sig_bounds=(0.06, 0.24),
    )
    pack_lspl(OUT_DIR / 'london-bigben.bin.gz', P, S, Q, RGBA, emit, N)

    # 5. Rome Colosseum (225,000 crisp splats on clean exterior arches & cavea)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_colosseum_monument(),
        {'outer': ({0}, 158000, 1.05), 'inner': ({1, 2, 3}, 45000, 1.05), 'arena': ({4}, 22000, 1.05)},
        shade_colosseum, seed=602, ao_dist=4.0, sig_bounds=(0.18, 0.56),
    )
    pack_lspl(OUT_DIR / 'rome-colosseum.bin.gz', P, S, Q, RGBA, emit, N)

    # 6. Sydney Opera House (190,000 silky chevron sails + bronze mullions — podium stays in PBR!)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_sydney_opera_monument(),
        {'shells': ({0}, 135000, 1.15), 'ribs': ({1, 2}, 55000, 1.15)},
        shade_sydney_opera, seed=603, ao_dist=3.5, sig_bounds=(0.18, 0.56),
    )
    pack_lspl(OUT_DIR / 'sydney-opera.bin.gz', P, S, Q, RGBA, emit, N)

    # 7. Agra Taj Mahal (195,000 crisp Makrana marble splats — sandstone apron stays in TajPark!)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_taj_monument(),
        {'marble': ({0, 3}, 135000, 1.12), 'iwan': ({1}, 25000, 1.10), 'sand': ({2}, 35000, 1.12)},
        shade_taj_mahal, seed=604, ao_dist=4.0, sig_bounds=(0.16, 0.48),
    )
    pack_lspl(OUT_DIR / 'agra-tajmahal.bin.gz', P, S, Q, RGBA, emit, N)

    # 8. Rio Christ the Redeemer (155,000 splats)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_rio_christ_monument(),
        {'statue': ({0}, 118000, 0.85), 'pedestal': ({1, 2}, 37000, 0.85)},
        shade_rio_christ, seed=605, ao_dist=2.5, sig_bounds=(0.04, 0.14),
    )
    pack_lspl(OUT_DIR / 'rio-christ.bin.gz', P, S, Q, RGBA, emit, N)


if __name__ == '__main__':
    main()
