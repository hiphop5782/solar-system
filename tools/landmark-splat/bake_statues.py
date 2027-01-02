"""Blender 5.0 offline Gwanghwamun hero statue Photorealistic Gaussian Splat baker -> LSPL (.bin.gz)
Generates bespoke high-poly real-reference sculptures matching Gwanghwamun Plaza landmarks,
projects 4K Wikimedia Commons reference photography + carved calligraphy stone textures +
12-ray BVHTree Ambient Occlusion, and packs importance-weighted LSPL splat files:
  - src/assets/splats/landmarks/seoul-yi-sunsin.bin.gz (165,000 micro-splats)
  - src/assets/splats/landmarks/seoul-sejong.bin.gz    (170,000 micro-splats)

Usage: blender -b --factory-startup -P tools/landmark-splat/bake_statues.py
"""
import gzip
import math
import os
import struct
import sys
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from sculpt_admiral import build_admiral_monument
from sculpt_sejong import build_sejong_monument

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'src/assets/splats/landmarks'
TEX_NPZ = Path(r'C:\Users\PC\.gemini\antigravity\brain\a5a376d1-2ff8-409f-91a1-22400ccad6d5\scratch\statue_ref_textures.npz')
TEX_PACK = np.load(TEX_NPZ)


def pack_lspl(out_path, P, S, Q, RGBA, emit, N):
    n = len(P)
    lo = P.min(0).astype(np.float32)
    span = np.maximum(np.ptp(P, 0), 1e-3).astype(np.float32)
    U = np.clip(np.round((P - lo) / span * 65535.0), 0, 65535).astype('<u2')

    code = np.zeros(n, dtype=np.uint64)
    for b in range(10):
        for a in range(3):
            code |= ((U[:, a].astype(np.uint64) >> (6 + b)) & np.uint64(1)) << np.uint64(3 * b + a)
    order = np.argsort(code)
    U, S, Q, RGBA, emit, N = U[order], S[order], Q[order], RGBA[order], emit[order], N[order]

    flip = Q[:, 0] < 0
    Q[flip] *= -1.0

    u8 = lambda arr: np.clip(np.round(arr), 0, 255).astype(np.uint8)
    s_enc = u8((np.log(np.clip(S, 2e-4, 4.5)) + 8.5) / 10.0 * 255.0)
    q_enc = u8((Q[:, 1:4] * 0.5 + 0.5) * 255.0)
    n_enc = u8((N * 0.5 + 0.5) * 255.0)
    e_enc = u8(emit * 255.0)

    header = struct.pack('<4sII6f', b'LSPL', n, 1, *lo.tolist(), *span.tolist())
    body = bytearray(header)
    for col in range(3):
        body.extend(U[:, col].tobytes())
    for col in range(3):
        body.extend(s_enc[:, col].tobytes())
    for col in range(3):
        body.extend(q_enc[:, col].tobytes())
    for col in range(4):
        body.extend(RGBA[:, col].tobytes())
    body.extend(e_enc.tobytes())
    for col in range(3):
        body.extend(n_enc[:, col].tobytes())

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    comp = gzip.compress(bytes(body), 9, mtime=0)
    with open(out_path, 'wb') as f:
        f.write(comp)
    print(f'Wrote {out_path}: {n} splats, {len(comp)/1e6:.2f} MB, span={span.round(2)}')


def fbm_noise(x, y, z):
    n1 = np.sin(x * 3.1 + y * 1.7 + np.cos(z * 2.7)) * np.cos(z * 3.3 - y * 2.1)
    n2 = np.sin(x * 9.7 - y * 6.3 + z * 8.1)
    return 0.65 * n1 + 0.35 * n2


def sample_bmesh_to_splats(bm, group_budgets, shade_fn, seed):
    """Sample importance-weighted triangles per material budget with 12-ray BVH AO & tight tangent discs."""
    rng = np.random.default_rng(seed)
    uv_layer = bm.loops.layers.uv.active
    bvh = BVHTree.FromBMesh(bm)

    bm.faces.ensure_lookup_table()
    # Collect triangulated faces via bmesh.ops.triangulate
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()

    # Bucket triangles by group id
    buckets = {g_id: [] for g_id in group_budgets}
    for f in bm.faces:
        m_idx = f.material_index
        g_id = None
        for k, (mats, _) in group_budgets.items():
            if m_idx in mats:
                g_id = k
                break
        if g_id is None:
            continue
        p0, p1, p2 = [v.co.copy() for v in f.verts]
        e1 = p1 - p0
        e2 = p2 - p0
        cr = e1.cross(e2)
        area = cr.length * 0.5
        if area < 1e-8:
            continue
        nrm = cr.normalized()
        uvs = [lp[uv_layer].uv.copy() for lp in f.loops] if uv_layer else [Vector((0.5, 0.5))] * 3
        buckets[g_id].append((p0, p1, p2, nrm, area, m_idx, uvs[0], uvs[1], uvs[2]))

    # Sample per group with tailored surface density & tight sigmas
    pts_b, nrms_b, sigs, mats_out, uvs_out = [], [], [], [], []
    for g_id, (_, target_n) in group_budgets.items():
        tris = buckets[g_id]
        if not tris or target_n <= 0:
            continue
        areas = np.array([tr[4] for tr in tris], dtype=np.float64)
        tot_a = areas.sum()
        probs = areas / tot_a
        chosen = rng.choice(len(tris), size=target_n, p=probs)
        avg_sp = math.sqrt(tot_a / target_n)
        # Tight adaptive radius: statues ~1.8-3.0cm, stone ~4.2-6.2cm (clean solid walls, zero blur)
        sig_base = min(0.068, max(0.015, avg_sp * 0.94))

        r1 = np.sqrt(rng.random(target_n, dtype=np.float32))
        r2 = rng.random(target_n, dtype=np.float32)
        w0 = 1.0 - r1
        w1 = r1 * (1.0 - r2)
        w2 = r1 * r2

        v0 = np.array([tris[i][0] for i in chosen], dtype=np.float32)
        v1 = np.array([tris[i][1] for i in chosen], dtype=np.float32)
        v2 = np.array([tris[i][2] for i in chosen], dtype=np.float32)
        n_arr = np.array([tris[i][3] for i in chosen], dtype=np.float32)
        m_arr = np.array([tris[i][5] for i in chosen], dtype=np.int32)
        uv0 = np.array([tris[i][6] for i in chosen], dtype=np.float32)
        uv1 = np.array([tris[i][7] for i in chosen], dtype=np.float32)
        uv2 = np.array([tris[i][8] for i in chosen], dtype=np.float32)

        pts_b.append(w0[:, None] * v0 + w1[:, None] * v1 + w2[:, None] * v2)
        nrms_b.append(n_arr)
        uvs_out.append(w0[:, None] * uv0 + w1[:, None] * uv1 + w2[:, None] * uv2)
        mats_out.append(m_arr)
        sigs.append(np.full(target_n, sig_base, dtype=np.float32))

    pos_b = np.concatenate(pts_b, axis=0)
    nrm_b = np.concatenate(nrms_b, axis=0)
    uv_all = np.concatenate(uvs_out, axis=0)
    mat_all = np.concatenate(mats_out, axis=0)
    sig_t = np.concatenate(sigs, axis=0)
    total_n = len(pos_b)

    # 12-ray BVH hemisphere Ambient Occlusion
    dirs = []
    phi_golden = math.pi * (3.0 - math.sqrt(5.0))
    for k in range(12):
        zz = 0.14 + 0.82 * (k / 11.0)
        rr = math.sqrt(max(0.0, 1.0 - zz * zz))
        th = phi_golden * k
        dirs.append((math.cos(th) * rr, math.sin(th) * rr, zz))

    ao = np.ones(total_n, dtype=np.float32)
    for s_i in range(total_n):
        p = Vector(pos_b[s_i])
        n = Vector(nrm_b[s_i])
        u = n.orthogonal().normalized()
        v = n.cross(u).normalized()
        occ = 0
        orig = p + n * 0.020
        for dx, dy, dz in dirs:
            rd = u * dx + v * dy + n * dz
            if bvh.ray_cast(orig, rd, 2.0)[0] is not None:
                occ += 1
        ao[s_i] = 0.34 + 0.66 * (1.0 - occ / 12.0)

    # Blender (+Z up, -Y front) -> Three.js (+Y up, +Z front)
    P = np.stack([pos_b[:, 0], pos_b[:, 2], -pos_b[:, 1]], axis=1).astype(np.float32)
    N = np.stack([nrm_b[:, 0], nrm_b[:, 2], -nrm_b[:, 1]], axis=1).astype(np.float32)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-5)

    Q = np.zeros((total_n, 4), dtype=np.float32)
    for i in range(total_n):
        nv = Vector(N[i])
        ref = Vector((0, 1, 0)) if abs(nv.y) < 0.9 else Vector((1, 0, 0))
        tv = nv.cross(ref).normalized()
        bv = nv.cross(tv).normalized()
        rm = Matrix(((tv.x, bv.x, nv.x), (tv.y, bv.y, nv.y), (tv.z, bv.z, nv.z)))
        q = rm.to_quaternion()
        Q[i] = (q.w, q.x, q.y, q.z)

    sig_n = np.clip(sig_t * 0.14, 0.0025, 0.012)
    S = np.stack([sig_t, sig_t * rng.uniform(0.92, 1.08, total_n), sig_n], axis=1).astype(np.float32)

    rgb_out, emit_out = shade_fn(P, N, uv_all, mat_all, ao, rng)
    RGBA = np.empty((total_n, 4), dtype=np.uint8)
    RGBA[:, :3] = np.clip(np.round(rgb_out * 255.0), 0, 255).astype(np.uint8)
    RGBA[:, 3] = 255

    bm.free()
    return P, S, Q, RGBA, emit_out.astype(np.float32), N


def shade_admiral(P, N, UV, mat, ao, rng):
    """Real weathered charcoal-bronze + rainwater verdigris patina + Seoul granite masonry + Hanja calligraphy."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.36, dtype=np.float32)
    noise = fbm_noise(P[:, 0], P[:, 1], P[:, 2])
    micro = rng.normal(0.0, 0.032, (n, 1)).astype(np.float32)
    c_tex, c_mask = TEX_PACK['yi_c_tex'], TEX_PACK['yi_c_mask']
    th, tw, _ = c_tex.shape

    # Dark charcoal weathered bronze (mat 0) & highlight/verdigris crest (mat 1)
    up_patina = np.clip((N[:, 1] * 0.55 + 0.35 + 0.25 * noise), 0.0, 1.0)
    dark_bronze = np.array([0.28, 0.29, 0.26], dtype=np.float32)
    verdigris = np.array([0.39, 0.48, 0.42], dtype=np.float32)
    warm_crest = np.array([0.46, 0.43, 0.36], dtype=np.float32)

    m0 = mat == 0
    rgb[m0] = dark_bronze + (verdigris - dark_bronze) * (up_patina[m0, None] * 0.45)
    emit[m0] = np.where(P[m0, 2] > 0.0, 0.46, 0.24)

    m1 = mat == 1
    rgb[m1] = dark_bronze * 0.65 + warm_crest * 0.55 + (verdigris - dark_bronze) * (up_patina[m1, None] * 0.35)
    emit[m1] = np.where(P[m1, 2] > 0.0, 0.52, 0.28)

    # Tapered granite column & sculpted side wave relief (mat 2)
    m2 = mat == 2
    seam = np.abs(((P[:, 1] - 2.40) % 0.84) - 0.015) < 0.016
    rain_streak = 0.90 + 0.08 * np.sin(P[:, 0] * 7.5 + P[:, 2] * 7.5)
    granite_col = np.array([0.70, 0.69, 0.66], dtype=np.float32) * rain_streak[:, None]
    granite_col[seam & (P[:, 1] > 2.5)] *= 0.72
    rgb[m2] = granite_col[m2]
    emit[m2] = np.where(P[m2, 2] > -0.2, 0.64, 0.38)

    # Front calligraphy plaque '忠武公李舜臣將軍像' (mat 3)
    m3 = mat == 3
    if m3.any():
        iu = np.clip(np.round(UV[m3, 0] * (tw - 1)).astype(np.int32), 0, tw - 1)
        iv = np.clip(np.round((1.0 - UV[m3, 1]) * (th - 1)).astype(np.int32), 0, th - 1)
        rgb[m3] = c_tex[iv, iu]
        is_glyph = c_mask[iv, iu]
        emit[m3] = np.where(is_glyph, 0.82, 0.64)

    # Dark slate plinth / rear bronze commemorative plaques (mat 4)
    m4 = mat == 4
    is_rear_plaque = m4 & (P[:, 2] < -1.3) & (P[:, 1] > 1.2) & (P[:, 1] < 4.5)
    rgb[m4] = np.array([0.46, 0.45, 0.43], dtype=np.float32)
    rgb[is_rear_plaque] = np.array([0.27, 0.25, 0.21], dtype=np.float32)
    emit[m4] = 0.40

    # Apply subtle bronze patina grain + crisp BVH AO
    rgb = rgb * (0.45 + 0.62 * ao[:, None]) * (1.0 + 0.05 * noise[:, None] + micro)
    return np.clip(rgb, 0.04, 0.96), emit


def shade_sejong(P, N, UV, mat, ao, rng):
    """Real 4K Wikimedia photo-projected antique brass-bronze + sloped Seoul white granite + '세종대왕'."""
    n = len(P)
    rgb = np.zeros((n, 3), dtype=np.float32)
    emit = np.full(n, 0.36, dtype=np.float32)
    noise = fbm_noise(P[:, 0], P[:, 1], P[:, 2])
    micro = rng.normal(0.0, 0.028, (n, 1)).astype(np.float32)

    photo = TEX_PACK['sejong_photo']
    sign_tex, sign_mask = TEX_PACK['sj_s_tex'], TEX_PACK['sj_s_mask']
    sh, sw, _ = sign_tex.shape

    # Side & back antique bronze matching Retinex-equalized sejong_real_5 hue (pure warm amber-gold!)
    bronze_mid = np.array([0.74, 0.55, 0.28], dtype=np.float32)
    bronze_dark = np.array([0.48, 0.34, 0.17], dtype=np.float32)

    m0 = mat == 0
    rgb[m0] = bronze_mid * (0.90 + 0.12 * np.clip(N[m0, 1:2], -0.4, 1.0))
    if photo is not None and m0.any():
        ph, pw, _ = photo.shape
        px, py = P[m0, 0], P[m0, 1]
        u_ph = 0.506 + (px / 2.24) * 0.174
        v_ph = 0.971 - ((py - 4.20) / 6.38) * 0.673
        ix = np.clip(np.round(u_ph * (pw - 1)).astype(np.int32), 0, pw - 1)
        iy = np.clip(np.round(v_ph * (ph - 1)).astype(np.int32), 0, ph - 1)
        sampled_photo = photo[iy, ix]
        # Front-facing projection blend weights cleanly toward side/back antique bronze
        w_front = np.clip((N[m0, 2] - 0.08) / 0.45, 0.0, 1.0)[:, None]
        rgb[m0] = sampled_photo * w_front + rgb[m0] * (1.0 - w_front)
    emit[m0] = np.where(P[m0, 2] > -0.2, 0.56, 0.28)

    m1 = mat == 1
    rgb[m1] = bronze_dark
    emit[m1] = 0.26

    # Sloped white-grey granite wall + ashlar joints (mat 2)
    m2 = mat == 2
    seam_h = np.abs((P[:, 1] % 0.78) - 0.025) < 0.018
    gran = np.array([0.79, 0.78, 0.75], dtype=np.float32) + 0.03 * noise[:, None]
    gran[seam_h & (P[:, 1] > 0.15) & (P[:, 1] < 3.15)] *= 0.76
    rgb[m2] = gran[m2]
    # Night floor uplight wash along lower slope (matching real sejong_real_3_69413302.jpg!)
    emit[m2] = 0.26 + 0.46 * np.exp(-np.maximum(0.0, P[m2, 1]) * 0.72)

    # Sloped front sign plate '세 종 대 왕' & recessed niche (mat 3)
    m3 = mat == 3
    if m3.any():
        iu = np.clip(np.round(UV[m3, 0] * (sw - 1)).astype(np.int32), 0, sw - 1)
        iv = np.clip(np.round((1.0 - UV[m3, 1]) * (sh - 1)).astype(np.int32), 0, sh - 1)
        rgb[m3] = sign_tex[iv, iu]
        is_glyph = sign_mask[iv, iu]
        emit[m3] = np.where(is_glyph, 0.22, 0.34 + 0.40 * np.exp(-np.maximum(0.0, P[m3, 1]) * 0.72))

    # Side Hangul glyph frieze panels (mat 4)
    m4 = mat == 4
    frieze_stripe = (np.sin(P[:, 2] * 9.0) * np.cos(P[:, 1] * 14.0)) > 0.32
    rgb[m4] = np.where(frieze_stripe[m4, None], np.array([0.36, 0.34, 0.30]), np.array([0.52, 0.50, 0.47]))
    emit[m4] = 0.44

    # Upper granite tier & perimeter curb (mat 5)
    m5 = mat == 5
    rgb[m5] = np.array([0.58, 0.57, 0.55], dtype=np.float32)
    emit[m5] = np.where(P[m5, 1] < 0.25, 0.74, 0.38)

    # Use full 3D BVH AO cleanly now that photo highlights/shadows are Retinex-equalized!
    ao_weight = (0.34 + 0.68 * ao)[:, None]
    rgb = rgb * ao_weight * (1.0 + micro)
    return np.clip(rgb, 0.04, 0.96), emit


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Admiral Yi Sun-sin Monument (165,000 crisp splats)
    bm_yi = build_admiral_monument()
    yi_budgets = {
        'statue': ({0, 1}, 92000),      # includes statue armor/cape/sword/turtle-ship/plaques
        'callig': ({3}, 18000),          # crisp gilded calligraphy front window (single mesh)
        'granite': ({2, 4}, 55000),      # ship-prow granite monolith & plinths
    }
    P, S, Q, RGBA, emit, N = sample_bmesh_to_splats(bm_yi, yi_budgets, shade_admiral, seed=303)
    pack_lspl(OUT_DIR / 'seoul-yi-sunsin.bin.gz', P, S, Q, RGBA, emit, N)

    # 2. King Sejong Monument (170,000 crisp splats)
    bm_sj = build_sejong_monument()
    sj_budgets = {
        'statue': ({0, 1}, 102000),     # 4K photo-projected bronze King + dragon throne + 4 panels
        'sign': ({3, 4}, 22000),        # '세종대왕' sloped front wall + recessed alcove + side friezes
        'granite': ({2, 5}, 46000),     # sloped ashlar granite monolith & caps
    }
    P2, S2, Q2, RGBA2, emit2, N2 = sample_bmesh_to_splats(bm_sj, sj_budgets, shade_sejong, seed=404)
    pack_lspl(OUT_DIR / 'seoul-sejong.bin.gz', P2, S2, Q2, RGBA2, emit2, N2)


if __name__ == '__main__':
    main()
