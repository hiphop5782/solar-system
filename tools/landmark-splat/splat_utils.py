"""Shared Blender 5.0 geometry & LSPL Gaussian Splat baking utilities."""
import gzip
import math
import os
import struct
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

from sculpt_admiral import to_bl, add_surface, add_loft, add_tube, add_ellipsoid, add_box

TAU = math.tau


def fbm_noise(x, y, z):
    n1 = np.sin(x * 3.1 + y * 1.7 + np.cos(z * 2.7)) * np.cos(z * 3.3 - y * 2.1)
    n2 = np.sin(x * 9.7 - y * 6.3 + z * 8.1)
    return 0.65 * n1 + 0.35 * n2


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

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    comp = gzip.compress(bytes(body), 9, mtime=0)
    with open(out_path, 'wb') as f:
        f.write(comp)
    print(f'Wrote {out_path}: {n} splats, {len(comp)/1e6:.2f} MB, span={span.round(2)}')


def add_beam(bm, p0, p1, r0, r1, mat_idx, uv_layer, sides=6):
    """Add a 3D prism beam between two Three.js points (p0 -> p1) without caps for fast lattice baking."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    d = v1 - v0
    if d.length < 1e-5:
        return
    t = d.normalized()
    u = t.orthogonal().normalized()
    v = t.cross(u).normalized()
    ring0, ring1 = [], []
    for k in range(sides):
        a = TAU * k / sides
        ca, sa = math.cos(a), math.sin(a)
        off0 = u * (ca * r0) + v * (sa * r0)
        off1 = u * (ca * r1) + v * (sa * r1)
        ring0.append(bm.verts.new(to_bl(*(v0 + off0))))
        ring1.append(bm.verts.new(to_bl(*(v1 + off1))))
    for k in range(sides):
        nk = (k + 1) % sides
        try:
            f = bm.faces.new((ring0[k], ring0[nk], ring1[nk], ring1[k]))
            f.material_index = mat_idx
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.5)
        except ValueError:
            pass


def add_rot_box(bm, cx, cy, cz, w, h, d, yaw, mat_idx, uv_layer, pitch=0.0, roll=0.0):
    """Add an oriented Three.js box in Blender bmesh."""
    eul = Matrix.Rotation(yaw, 4, 'Y') @ Matrix.Rotation(pitch, 4, 'X') @ Matrix.Rotation(roll, 4, 'Z')
    res = bmesh.ops.create_cube(bm, size=1.0)
    for v in res['verts']:
        p = eul @ Vector((v.co.x * w, v.co.y * h, v.co.z * d))
        v.co.x, v.co.y, v.co.z = to_bl(p.x + cx, p.y + cy, p.z + cz)
    for v in res['verts']:
        for f in v.link_faces:
            f.material_index = mat_idx
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.5)


def add_cyl_y(bm, cx, y0, y1, r_bot, r_top, mat_idx, uv_layer, segs=32, open_ended=False, phase=0.0):
    """Add vertical cylinder/frustum aligned along Three.js Y."""
    r0, r1 = [], []
    for i in range(segs):
        a = TAU * i / segs + phase
        sa, ca = math.sin(a), math.cos(a)
        r0.append(bm.verts.new(to_bl(cx[0] + r_bot * sa, y0, cx[1] + r_bot * ca)))
        r1.append(bm.verts.new(to_bl(cx[0] + r_top * sa, y1, cx[1] + r_top * ca)))
    for i in range(segs):
        ni = (i + 1) % segs
        try:
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = mat_idx
            f.smooth = True
            u0, u1 = i / segs, (i + 1) / segs
            for lp, uv in zip(f.loops, ((u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0))):
                lp[uv_layer].uv = uv
        except ValueError:
            pass
    if not open_ended:
        for cap in (list(reversed(r0)), r1):
            try:
                f = bm.faces.new(cap)
                f.material_index = mat_idx
                for lp in f.loops:
                    lp[uv_layer].uv = (0.5, 0.5)
            except ValueError:
                pass


def sample_bmesh_to_splats(bm, group_budgets, shade_fn, seed, ao_dist=2.5, sig_bounds=(0.018, 0.35), sig_mul=0.95):
    """Sample importance-weighted triangles per material budget with 10-ray BVH AO & tight tangent discs."""
    rng = np.random.default_rng(seed)
    uv_layer = bm.loops.layers.uv.active
    bvh = BVHTree.FromBMesh(bm)

    bm.faces.ensure_lookup_table()
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()

    buckets = {g_id: [] for g_id in group_budgets}
    for f in bm.faces:
        m_idx = f.material_index
        g_id = None
        for k, spec in group_budgets.items():
            if m_idx in spec[0]:
                g_id = k
                break
        if g_id is None:
            continue
        p0, p1, p2 = [v.co.copy() for v in f.verts]
        cr = (p1 - p0).cross(p2 - p0)
        area = cr.length * 0.5
        if area < 1e-8:
            continue
        nrm = cr.normalized()
        uvs = [lp[uv_layer].uv.copy() for lp in f.loops] if uv_layer else [Vector((0.5, 0.5))] * 3
        buckets[g_id].append((p0, p1, p2, nrm, area, m_idx, uvs[0], uvs[1], uvs[2]))

    pts_b, nrms_b, sigs, mats_out, uvs_out = [], [], [], [], []
    s_min, s_max = sig_bounds
    for g_id, spec in group_budgets.items():
        tris = buckets[g_id]
        target_n = spec[1]
        s_scale = spec[2] if len(spec) > 2 else sig_mul
        if not tris or target_n <= 0:
            continue
        areas = np.array([tr[4] for tr in tris], dtype=np.float64)
        tot_a = areas.sum()
        chosen = rng.choice(len(tris), size=target_n, p=areas / tot_a)
        avg_sp = math.sqrt(tot_a / target_n)
        sig_base = min(s_max, max(s_min, avg_sp * s_scale))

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

    dirs = []
    phi_golden = math.pi * (3.0 - math.sqrt(5.0))
    for k in range(10):
        zz = 0.16 + 0.80 * (k / 9.0)
        rr = math.sqrt(max(0.0, 1.0 - zz * zz))
        th = phi_golden * k
        dirs.append((math.cos(th) * rr, math.sin(th) * rr, zz))

    ao = np.ones(total_n, dtype=np.float32)
    eps_o = max(0.025, s_min * 1.2)
    for s_i in range(total_n):
        p = Vector(pos_b[s_i])
        n = Vector(nrm_b[s_i])
        u = n.orthogonal().normalized()
        v = n.cross(u).normalized()
        occ = 0
        orig = p + n * eps_o
        for dx, dy, dz in dirs:
            rd = u * dx + v * dy + n * dz
            if bvh.ray_cast(orig, rd, ao_dist)[0] is not None:
                occ += 1
        ao[s_i] = 0.36 + 0.64 * (1.0 - occ / 10.0)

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

    sig_n = np.clip(sig_t * 0.14, 0.004, 0.045)
    S = np.stack([sig_t, sig_t * rng.uniform(0.92, 1.08, total_n), sig_n], axis=1).astype(np.float32)

    rgb_out, emit_out = shade_fn(P, N, uv_all, mat_all, ao, rng)
    RGBA = np.empty((total_n, 4), dtype=np.uint8)
    RGBA[:, :3] = np.clip(np.round(rgb_out * 255.0), 0, 255).astype(np.uint8)
    RGBA[:, 3] = 255

    bm.free()
    return P, S, Q, RGBA, emit_out.astype(np.float32), N
