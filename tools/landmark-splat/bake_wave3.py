"""Blender 5.0 offline photorealistic 3DGS baker for Wave 3 Korean architectural landmarks:
  - src/assets/splats/landmarks/seoul-gwanghwamun.bin.gz (180,000 splats)
  - src/assets/splats/landmarks/seoul-station.bin.gz     (175,000 splats)
  - src/assets/splats/landmarks/seoul-myeongdong.bin.gz  (165,000 splats)
  - src/assets/splats/landmarks/busan-tower.bin.gz       (140,000 splats)

Usage: blender -b --factory-startup -P tools/landmark-splat/bake_wave3.py
"""
import sys
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from splat_utils import pack_lspl, fbm_noise, sample_bmesh_to_splats
from sculpt_wave3 import (
    build_gwanghwamun_monument,
    build_seoul_station_monument,
    build_myeongdong_cathedral_monument,
    build_busan_tower_monument,
)

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'src/assets/splats/landmarks'
NPZ_PATH = Path(r'C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch\wave_ref_textures.npz')
PACK = np.load(NPZ_PATH) if NPZ_PATH.exists() else {}


def shade_gwanghwamun(P, N, UV, mat, ao, rng):
    """Joseon fortress granite masonry + curved giwa tiles + polychrome dancheong + '門化光'."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.36, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.25, P[:, 1] * 0.25, P[:, 2] * 0.25)
    micro = rng.normal(0.0, 0.020, (n, 1)).astype(np.float32)

    m0 = mat == 0
    seam = np.abs((P[:, 1] % 0.88) - 0.03) < 0.025
    rgb[m0] = np.array([0.78, 0.75, 0.70], dtype=np.float32) * (1.0 - 0.16 * seam[m0, None])
    emit[m0] = np.where(np.abs(P[m0, 2]) < 8.6, 0.56, 0.40)

    m1 = mat == 1
    rib = 0.90 + 0.10 * np.sin(P[m1, 0] * 14.0)
    rgb[m1] = np.array([0.24, 0.26, 0.29], dtype=np.float32) * rib[:, None]
    emit[m1] = 0.34

    m2 = mat == 2
    danc_pat = np.sin(P[m2, 0] * 4.2 + P[m2, 2] * 4.2)
    rgb[m2] = np.where((danc_pat > 0.2)[:, None], np.array([0.20, 0.54, 0.44]),
                       np.where((danc_pat < -0.2)[:, None], np.array([0.74, 0.26, 0.22]), np.array([0.76, 0.62, 0.34])))
    emit[m2] = 0.54

    m3 = mat == 3
    rgb[m3] = np.array([0.56, 0.20, 0.15], dtype=np.float32)
    emit[m3] = 0.42

    m4 = mat == 4
    rgb[m4] = np.array([0.48, 0.36, 0.26], dtype=np.float32)
    emit[m4] = 0.80

    m5 = mat == 5
    if m5.any() and 'ghm_sign' in PACK:
        sg = PACK['ghm_sign']
        sh, sw, _ = sg.shape
        iu = np.clip(np.round(UV[m5, 0] * (sw - 1)).astype(np.int32), 0, sw - 1)
        iv = np.clip(np.round((1.0 - UV[m5, 1]) * (sh - 1)).astype(np.int32), 0, sh - 1)
        rgb[m5] = sg[iv, iu]
    else:
        rgb[m5] = np.array([0.92, 0.90, 0.85], dtype=np.float32)
    emit[m5] = 0.86

    rgb = rgb * (0.48 + 0.56 * ao[:, None]) * (1.0 + 0.025 * noise[:, None] + micro)
    return np.clip(rgb, 0.05, 0.97), emit


def shade_seoul_station(P, N, UV, mat, ao, rng):
    """Culture Station 284 smooth warm red brick + white granite quoins + verdigris emerald copper dome."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.36, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.22, P[:, 1] * 0.22, P[:, 2] * 0.22)
    micro = rng.normal(0.0, 0.012, (n, 1)).astype(np.float32)

    m0 = mat == 0
    # Smooth photographic brick masonry bond without high-frequency white mortar aliasing
    course = 0.94 + 0.06 * np.sin(P[m0, 1] * 6.5)
    brick_u = np.where(np.abs(N[m0, 0]) > np.abs(N[m0, 2]), P[m0, 2], P[m0, 0])
    var = 0.95 + 0.05 * np.sin(brick_u * 2.3 + P[m0, 1] * 1.4)
    rgb[m0] = np.array([0.64, 0.30, 0.22], dtype=np.float32) * (course * var)[:, None]
    emit[m0] = 0.44

    m1 = mat == 1
    seam = 0.95 + 0.05 * np.sin(P[m1, 1] * 5.0)
    rgb[m1] = np.array([0.85, 0.82, 0.77], dtype=np.float32) * seam[:, None]
    emit[m1] = 0.56

    m2 = mat == 2
    rgb[m2] = np.array([0.29, 0.58, 0.48], dtype=np.float32)  # authentic w3_seoulst_0 emerald copper patina!
    emit[m2] = 0.60

    m3 = mat == 3
    slate_rib = 0.93 + 0.07 * np.sin((P[m3, 0] + P[m3, 2]) * 4.0)
    rgb[m3] = np.array([0.23, 0.26, 0.29], dtype=np.float32) * slate_rib[:, None]
    emit[m3] = 0.28

    m4 = mat == 4
    rgb[m4] = np.array([0.22, 0.32, 0.28], dtype=np.float32)
    emit[m4] = 0.92

    m5 = mat == 5
    rgb[m5] = np.array([0.92, 0.89, 0.82], dtype=np.float32)
    emit[m5] = 0.94

    rgb = rgb * (0.48 + 0.56 * ao[:, None]) * (1.0 + 0.02 * noise[:, None] + micro)
    return np.clip(rgb, 0.05, 0.97), emit


def shade_myeongdong(P, N, UV, mat, ao, rng):
    """Polychrome 1898 Gothic red+grey brickwork + granite trim + weathered copper/slate spire."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.36, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.24, P[:, 1] * 0.24, P[:, 2] * 0.24)
    micro = rng.normal(0.0, 0.012, (n, 1)).astype(np.float32)

    m0 = mat == 0
    is_grey_band = np.abs((P[m0, 1] % 5.2) - 2.6) < 0.22
    brick_u = np.where(np.abs(N[m0, 0]) > np.abs(N[m0, 2]), P[m0, 2], P[m0, 0])
    bond = 0.94 + 0.06 * np.sin(P[m0, 1] * 6.2 + brick_u * 2.1)
    base_b = np.where(is_grey_band[:, None], np.array([0.50, 0.49, 0.48]), np.array([0.62, 0.30, 0.23]))
    rgb[m0] = base_b * bond[:, None]
    emit[m0] = 0.46

    m1 = mat == 1
    rgb[m1] = np.array([0.75, 0.72, 0.67], dtype=np.float32)
    emit[m1] = np.where(P[m1, 1] > 43.0, 0.94, 0.54)

    m2 = mat == 2
    seam_r = 0.94 + 0.06 * np.sin((P[m2, 0] + P[m2, 2]) * 5.0)
    rgb[m2] = np.array([0.29, 0.43, 0.39], dtype=np.float32) * seam_r[:, None]  # weathered green-slate nave & spire!
    emit[m2] = 0.36

    m3 = mat == 3
    rgb[m3] = np.array([0.20, 0.26, 0.38], dtype=np.float32)
    emit[m3] = 0.92

    rgb = rgb * (0.48 + 0.56 * ao[:, None]) * (1.0 + 0.02 * noise[:, None] + micro)
    return np.clip(rgb, 0.05, 0.97), emit


def shade_busan_tower(P, N, UV, mat, ao, rng):
    """Yongdusan fluted concrete shaft + Dabotap crown + golden finial + night tower LED glow."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.42, dtype=np.float32)
    noise = fbm_noise(P[:, 0] * 0.2, P[:, 1] * 0.2, P[:, 2] * 0.2)
    micro = rng.normal(0.0, 0.018, (n, 1)).astype(np.float32)

    m0 = mat == 0
    rgb[m0] = np.array([0.89, 0.88, 0.86], dtype=np.float32)
    emit[m0] = 0.64

    m1 = mat == 1
    rgb[m1] = np.array([0.76, 0.74, 0.69], dtype=np.float32)
    emit[m1] = 0.42

    m2 = mat == 2
    rgb[m2] = np.array([0.18, 0.32, 0.42], dtype=np.float32)
    emit[m2] = 0.92

    m3 = mat == 3
    rgb[m3] = np.array([0.82, 0.80, 0.76], dtype=np.float32)
    emit[m3] = 0.52

    m4 = mat == 4
    rgb[m4] = np.array([0.84, 0.70, 0.36], dtype=np.float32)
    emit[m4] = 0.84

    rgb = rgb * (0.48 + 0.56 * ao[:, None]) * (1.0 + 0.02 * noise[:, None] + micro)
    return np.clip(rgb, 0.06, 0.97), emit


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 9. Gwanghwamun Gate (180,000 splats)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_gwanghwamun_monument(),
        {'sign': ({5}, 6000, 1.05), 'roof': ({1, 2}, 62000, 1.12), 'gate': ({0, 3, 4}, 112000, 1.14)},
        shade_gwanghwamun, seed=701, ao_dist=3.0, sig_bounds=(0.06, 0.34),
    )
    pack_lspl(OUT_DIR / 'seoul-gwanghwamun.bin.gz', P, S, Q, RGBA, emit, N)

    # 10. Old Seoul Station (Culture Station Seoul 284, 200,000 splats)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_seoul_station_monument(),
        {'dome': ({2, 5}, 32000, 1.10), 'roof': ({3, 4}, 46000, 1.12), 'body': ({0, 1}, 122000, 1.18)},
        shade_seoul_station, seed=702, ao_dist=3.2, sig_bounds=(0.06, 0.38),
    )
    pack_lspl(OUT_DIR / 'seoul-station.bin.gz', P, S, Q, RGBA, emit, N)

    # 11. Myeongdong Cathedral (185,000 splats)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_myeongdong_cathedral_monument(),
        {'spire': ({2, 3}, 66000, 1.10), 'walls': ({0, 1}, 119000, 1.16)},
        shade_myeongdong, seed=703, ao_dist=2.8, sig_bounds=(0.06, 0.38),
    )
    pack_lspl(OUT_DIR / 'seoul-myeongdong.bin.gz', P, S, Q, RGBA, emit, N)

    # 12. Busan Diamond Tower (140,000 splats)
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(
        build_busan_tower_monument(),
        {'shaft': ({0, 1}, 82000, 1.12), 'crown': ({2, 3, 4}, 58000, 1.08)},
        shade_busan_tower, seed=704, ao_dist=3.0, sig_bounds=(0.06, 0.24),
    )
    pack_lspl(OUT_DIR / 'busan-tower.bin.gz', P, S, Q, RGBA, emit, N)


if __name__ == '__main__':
    main()
