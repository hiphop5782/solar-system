# 남극·강(한강, 나일강, 아마존강)에 사는 동물 GLB 생성기 (Blender 5.x)
#
#   "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --factory-startup \
#       --python tools/ocean-creatures/build_world2.py -- <repo_root> [species ...]
#
# build_fish.py(물고기 틀)와 build_creatures.py(부위별 모델 도우미)를 그대로 가져다 씀. 좌표·이름 규칙도 같음.
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_creatures as B  # noqa: E402
from build_creatures import (  # noqa: E402
    F, C, fbm, mix, smooth, clear_scene, tex, mt, up_of, cells_pattern, random_centers, loft, sphere, cone, fin,
    eye, join, pivot, export, finish, deform, planar_uv, ray_common)

B.BUILDERS.clear()
species = B.species
fin_simple = F.fin_simple
TAIL_FORK, TAIL_ROUND, TAIL_SQUARE = F.TAIL_FORK, F.TAIL_ROUND, F.TAIL_SQUARE


def fin(name, pts, mat, th=0.01, slot=0, cuts=2):
    """둥근 외곽선 + 가장자리로 갈수록 얇아지는 지느러미 (첫 점~마지막 점이 몸에 붙는 뿌리)."""
    P = F.resample([tuple(p) for p in pts], 22)
    o = B.fin(name, [tuple(p) for p in P], mat, th, slot, 1)
    a = P[0]
    nrm = np.zeros(3)
    for i in range(1, len(P) - 1):
        nrm += np.cross(P[i] - a, P[i + 1] - a)
    nrm /= np.linalg.norm(nrm) + 1e-9
    seg = P[1:] - P[:-1]
    ll = (seg ** 2).sum(1) + 1e-12
    size = np.linalg.norm(P - a, axis=1).max()
    for v in o.data.vertices:
        p = np.array(v.co[:])
        h = float(np.dot(p - a, nrm))
        q = p - nrm * h
        t = np.clip(((q - P[:-1]) * seg).sum(1) / ll, 0, 1)
        d = np.linalg.norm(q - (P[:-1] + seg * t[:, None]), axis=1).min()
        k = 0.12 + 0.88 * min(1.0, d / (size * 0.16)) ** 0.6
        # 뿌리는 두께를 그대로 둠
        r = np.linalg.norm(q - (P[0] + P[-1]) / 2)
        k = max(k, 1 - r / (size * 0.35))
        v.co = q + nrm * h * k
    return o


MID = dict(ring=20, stations=24, cuts=1, eyeseg=(10, 8), school=True, tex=256)


def scale_net(U, K, nu, nk, w=0.12):
    """엇갈린 비늘 그물: 0(비늘 가운데) ~ 1(비늘 테두리)."""
    row = np.floor(K * nk)
    fu = (U * nu + (row % 2) * 0.5) % 1 - 0.5
    fk = (K * nk) % 1
    d = np.sqrt((fu * 1.7) ** 2 + (1 - fk) ** 2)
    return smooth(0.8 - w, 0.95, d)


# ================================================================ 물고기
def icefish_body(U, K, up, side, N):
    col = mix(C('#dfe8ea'), C('#a9b9bd'), smooth(-0.2, 0.7, up))
    bars = smooth(0.35, 0.75, np.sin(K * 26 + N * 3)) * smooth(-0.3, 0.3, up)
    col = mix(col, C('#5d6f74'), bars * 0.65)
    return col * (0.92 + 0.14 * N[..., None])


def carp_body(U, K, up, side, N):
    col = mix(C('#e8cf8a'), mix(C('#b08a35'), C('#5e4f22'), smooth(0.2, 0.95, up)), smooth(-0.7, 0.1, up))
    net = scale_net(U, K, 34, 30) * smooth(0.2, 0.26, K)
    return mix(col, C('#3c3215'), net * 0.55) * (0.93 + 0.14 * N[..., None])


def ssogari_body(U, K, up, side, N):
    col = mix(C('#efe0b0'), mix(C('#d2a544'), C('#8f6a24'), smooth(0.3, 0.95, up)), smooth(-0.6, 0.0, up))
    d1, d2, idx = cells_pattern(U, K, random_centers(260, 5, 0.9))
    spots = smooth(0.026, 0.016, d1) * smooth(-0.55, -0.2, up)
    col = mix(col, C('#2f2210'), spots * 0.9)
    stripe = (K < 0.24) & (np.abs(up - 0.62 + K * 1.4) < 0.07)
    return np.where(stripe[..., None], C('#3a2a12'), col)


def catfish_body(U, K, up, side, N):
    col = mix(C('#d8d2b8'), mix(C('#5c5a40'), C('#33321f'), smooth(0.1, 0.8, up)), smooth(-0.55, -0.15, up))
    blot = fbm(K.shape[0], K.shape[1], (8, 14), seed=71)
    return mix(col, C('#23230f'), smooth(0.52, 0.64, blot) * smooth(-0.3, 0.1, up) * 0.6)


def chub_body(U, K, up, side, N):
    col = mix(C('#f1f4f2'), C('#5f7f7c'), smooth(0.1, 0.8, up))
    bars = smooth(0.1, 0.5, np.sin(K * 44 + up * 1.2)) * smooth(0.75, 0.4, np.abs(up)) * (K > 0.2)
    col = mix(col, C('#1f9aa0'), bars * 0.85)
    return mix(col, C('#f2885a'), smooth(-0.1, -0.5, up) * smooth(-0.95, -0.6, up) * 0.75)


def tilapia_body(U, K, up, side, N):
    col = mix(C('#dcd8c8'), mix(C('#8d9488'), C('#56604f'), smooth(0.2, 0.9, up)), smooth(-0.6, 0.0, up))
    col = mix(col, C('#3f483f'), smooth(0.35, 0.8, np.sin(K * 48)) * smooth(-0.6, -0.1, up) * 0.5)
    return mix(col, C('#3f443a'), scale_net(U, K, 24, 22) * 0.35)


def nileperch_body(U, K, up, side, N):
    col = mix(C('#eef0ee'), mix(C('#a9b4b8'), C('#5d6a70'), smooth(0.3, 0.95, up)), smooth(-0.4, 0.2, up))
    return mix(col, C('#6b777c'), scale_net(U, K, 40, 40) * 0.35) * (0.94 + 0.12 * N[..., None])


def elephant_body(U, K, up, side, N):
    col = mix(C('#c4b7a8'), mix(C('#6e6258'), C('#453d38'), smooth(0.1, 0.9, up)), smooth(-0.7, 0.0, up))
    return col * (0.9 + 0.2 * N[..., None])


def piranha_body(U, K, up, side, N):
    col = mix(C('#8f9aa0'), C('#48535c'), smooth(0.1, 0.9, up))
    red = smooth(0.0, -0.45, up + K * 0.35) * smooth(0.95, 0.6, K)
    col = mix(col, C('#d8391d'), red)
    glit = (np.sin(U * 170 + N * 8) * np.sin(K * 150) > 0.72) & (up > -0.2)
    return np.where(glit[..., None], C('#d7e2e4'), col)


def arapaima_body(U, K, up, side, N):
    col = mix(C('#cfc9b4'), mix(C('#6f7a66'), C('#3b463c'), smooth(0.1, 0.8, up)), smooth(-0.7, -0.1, up))
    net = scale_net(U, K, 22, 34, 0.18) * smooth(0.16, 0.22, K)
    col = mix(col, C('#2d362e'), net * 0.6)
    return mix(col, C('#c8321f'), smooth(0.4, 0.95, K) * net * 0.95 + smooth(0.86, 0.97, K) * 0.5)


def tetra_body(U, K, up, side, N):
    col = mix(C('#d9d4c4'), C('#6b5f42'), smooth(0.2, 0.8, up))
    col = mix(col, C('#e0201c'), smooth(0.22, 0.02, up) * smooth(-0.95, -0.6, up))
    return np.where((np.abs(up - 0.3) < 0.17)[..., None], C('#23c8f0'), col)


FISH = {
    'icefish': dict(len=0.45, H=0.036, W=0.036, peak=0.28, ped=0.2, nose=0.55, belly=0.9, mouth=0.02, eye=0.26, eyeK=0.13,
                    dorsal=[(0.3, 0), (0.33, 0.1), (0.42, 0.06), (0.46, 0.02), (0.52, 0.07), (0.86, 0.04), (0.9, 0)],
                    anal=[(0.5, 0), (0.54, 0.05), (0.86, 0.035), (0.9, 0)], tail=TAIL_ROUND, pect=(0.3, 0.09, 1.0), body=icefish_body,
                    fin=fin_simple('#9fb0b4', '#4f6066', 0.75), tex=512, iris='#c9b25a'),
    'carp': dict(len=0.75, H=0.105, W=0.062, peak=0.38, ped=0.26, nose=0.7, belly=0.95, mouth=-0.012, eye=0.09, eyeK=0.1,
                 dorsal=[(0.34, 0), (0.38, 0.12), (0.46, 0.07), (0.76, 0.05), (0.8, 0)], anal=[(0.7, 0), (0.73, 0.08), (0.8, 0.05), (0.83, 0)],
                 tail=TAIL_FORK, tailk=0.95, pect=(0.27, 0.07, 0.6), body=carp_body, fin=fin_simple('#9a7434', '#5a3f1a', 0.85), tex=1024,
                 iris='#c08a2a', barbels=[(0.02, -0.25, 0.05)]),
    'mandarinfish': dict(len=0.5, H=0.075, W=0.036, peak=0.38, ped=0.24, nose=0.6, belly=0.95, mouth=0.014, gapeK=0.045, eye=0.11, eyeK=0.12,
                         dorsal=[(0.26, 0), (0.3, 0.09), (0.36, 0.06), (0.4, 0.09), (0.46, 0.055), (0.52, 0.08), (0.58, 0.05), (0.66, 0.1), (0.8, 0.09), (0.85, 0)],
                         anal=[(0.62, 0), (0.66, 0.09), (0.8, 0.07), (0.84, 0)], tail=TAIL_ROUND, pect=(0.3, 0.06, 0.6), body=ssogari_body,
                         fin=fin_simple('#d8ad4e', '#4a3516', 0.8), tex=1024, iris='#c98a1a'),
    'catfish': dict(len=0.85, H=0.065, W=0.075, peak=0.2, ped=0.2, nose=1.1, belly=0.95, mouth=0.012, eye=0.06, eyeK=0.075,
                    dorsal=[(0.3, 0), (0.32, 0.05), (0.36, 0.045), (0.37, 0)], anal=[(0.42, 0), (0.46, 0.05), (0.9, 0.045), (0.95, 0)],
                    tail=TAIL_ROUND, tailk=0.6, pect=(0.22, 0.08, 0.9), body=catfish_body, fin=fin_simple('#3a3a26', '#24240f', 0.9), tex=1024,
                    iris='#6a5a20', rough=0.22, barbels=[(0.015, 0.25, 0.26), (0.03, -0.55, 0.09)], barbelColor='#33321f'),
    'palechub': dict(len=0.16, H=0.021, W=0.011, peak=0.38, ped=0.24, nose=0.55, belly=1.0, mouth=0.0, eye=0.2, eyeK=0.1,
                     dorsal=[(0.42, 0), (0.45, 0.09), (0.55, 0.06), (0.57, 0)], anal=[(0.58, 0), (0.62, 0.13), (0.76, 0.12), (0.8, 0)], tail=TAIL_FORK,
                     pect=(0.27, 0.022, 0.4), body=chub_body, fin=fin_simple('#f0a070', '#c84a3a', 0.8), metal=0.35, rough=0.28, iris='#c83a2a', **MID),
    'tilapia': dict(len=0.4, H=0.082, W=0.03, peak=0.4, ped=0.25, nose=0.75, belly=0.95, mouth=0.004, eye=0.1, eyeK=0.12,
                    dorsal=[(0.26, 0), (0.3, 0.08), (0.62, 0.09), (0.76, 0.13), (0.84, 0)], anal=[(0.62, 0), (0.66, 0.07), (0.78, 0.1), (0.84, 0)],
                    tail=TAIL_SQUARE, pect=(0.3, 0.06, 0.4), body=tilapia_body, fin=fin_simple('#6d7466', '#b0483a', 0.85), iris='#b8902a', **MID),
    'nileperch': dict(len=1.7, H=0.25, W=0.13, peak=0.38, ped=0.25, nose=0.5, belly=0.95, mouth=0.02, hump=0.3, eye=0.07, eyeK=0.12,
                      dorsal=[(0.32, 0), (0.37, 0.12), (0.46, 0.06), (0.55, 0.02), (0.6, 0.08), (0.78, 0.06), (0.83, 0)],
                      anal=[(0.66, 0), (0.7, 0.08), (0.8, 0.05), (0.84, 0)], tail=TAIL_ROUND, pect=(0.3, 0.15, 0.5), body=nileperch_body,
                      fin=fin_simple('#6d787c', '#3f474a', 0.9), tex=1024, metal=0.3, rough=0.32, iris='#e0a81e', irisRing='#ffc845'),
    'elephantfish': dict(len=0.6, H=0.07, W=0.03, peak=0.42, ped=0.13, nose=0.9, belly=0.95, mouth=0.0, gapeK=0.03, eye=0.05, eyeK=0.12,
                         dorsal=[(0.34, 0), (0.38, 0.06), (0.8, 0.04), (0.84, 0)], anal=[(0.66, 0), (0.69, 0.06), (0.8, 0.04), (0.84, 0)],
                         tail=TAIL_FORK, tailk=0.8, pect=(0.27, 0.06, 0.5), body=elephant_body, fin=fin_simple('#5a4f47', '#38312d', 0.9), tex=512,
                         iris='#1a1512', trunk=0.13, trunkColor='#38302a'),
    'piranha': dict(len=0.28, H=0.07, W=0.024, peak=0.38, ped=0.18, nose=0.95, belly=1.0, mouth=0.006, eye=0.11, eyeK=0.13,
                    dorsal=[(0.42, 0), (0.46, 0.13), (0.58, 0.07), (0.6, 0)], anal=[(0.58, 0), (0.62, 0.12), (0.8, 0.04), (0.84, 0)],
                    tail=TAIL_FORK, tailk=0.9, pect=(0.29, 0.04, 0.4), body=piranha_body, fin=fin_simple('#5a4a48', '#b83320', 0.9), metal=0.35,
                    rough=0.3, iris='#c81e10', **MID),
    'arapaima': dict(len=2.4, H=0.2, W=0.16, peak=0.35, ped=0.22, nose=0.55, belly=0.95, mouth=0.03, eye=0.045, eyeK=0.075,
                     dorsal=[(0.7, 0), (0.74, 0.07), (0.92, 0.05), (0.95, 0)], anal=[(0.7, 0), (0.74, 0.07), (0.92, 0.05), (0.95, 0)],
                     tail=TAIL_ROUND, tailk=0.6, pect=(0.17, 0.2, 0.5), body=arapaima_body, fin=fin_simple('#39433a', '#8a2a1c', 0.92), tex=1024,
                     iris='#c89a2a', rough=0.35),
    'cardinaltetra': dict(len=0.08, H=0.0105, W=0.006, peak=0.38, ped=0.24, nose=0.7, belly=1.0, mouth=0.0, gapeK=0.06, eye=0.26, eyeK=0.12,
                          dorsal=[(0.42, 0), (0.46, 0.1), (0.55, 0.05), (0.57, 0)], anal=[(0.6, 0), (0.63, 0.08), (0.8, 0.04), (0.84, 0)],
                          tail=TAIL_FORK, pect=(0.3, 0.012, 0.4), body=tetra_body, fin=fin_simple('#cfc8b4', '#e0dcd0', 0.6), iris='#1a1a1a', **F.LOW),
}


# ================================================================ 남극
@species
def build_gentoo():
    def feathers(U, K, N):
        up = up_of(U)
        black, white = C('#15181c'), C('#f2f4f5')
        col = mix(white, black, smooth(-0.3, -0.08, up))
        col = mix(col, black, smooth(0.235, 0.2, K))
        # 눈 위에서 정수리를 지나는 하얀 머리띠
        cap = smooth(0.03, 0.014, np.abs(K - 0.125)) * smooth(0.1, 0.35, up)
        return mix(col, white, cap) * (0.95 + 0.1 * N[..., None])
    fm = mt('gentoo_feather', tex('gentoo_feather', feathers, 1024, seed=81), rough=0.5, spec=0.4)
    dark = mt('gentoo_dark', col='#121417', rough=0.45)
    orange = mt('gentoo_orange', col='#e8662a', rough=0.4)
    L = 0.72
    ks = [0, 0.05, 0.12, 0.2, 0.28, 0.4, 0.55, 0.7, 0.82, 0.92, 1.0]
    sec = [(0.02, 0.02, 0.02), (0.05, 0.052, 0.047), (0.062, 0.064, 0.06), (0.066, 0.062, 0.064), (0.095, 0.085, 0.095), (0.128, 0.112, 0.128),
           (0.134, 0.116, 0.134), (0.116, 0.1, 0.112), (0.08, 0.066, 0.072), (0.045, 0.035, 0.038), (0.01, 0.008, 0.008)]
    body = loft('torso', [(0, 0.36 - k * L, 0.012 * math.sin(k * 3)) for k in ks], sec, 28)
    finish(body, fm, sub=1)
    beak = cone('beak', (0, 0.35, 0.012), (0, 0.45, -0.002), 0.017, 0.003, 10)
    finish(beak, orange)
    eyes = eye('eyeR', (0.045, 0.3, 0.03), 0.009, '#3a2010', (1, 0.3, 0.3)) + eye('eyeL', (-0.045, 0.3, 0.03), 0.009, '#3a2010', (-1, 0.3, 0.3))
    feet = [fin(f'foot{s}', [(s * 0.025, -0.28, -0.05), (s * 0.085, -0.4, -0.065), (s * 0.04, -0.43, -0.065), (s * 0.0, -0.37, -0.06)], orange, 0.01, 0, 1) for s in (-1, 1)]
    tail = [cone(f'tail{i}', ((i - 1) * 0.015, -0.33, 0), ((i - 1) * 0.045, -0.5, 0.01), 0.018, 0.002, 6) for i in range(3)]
    for t in tail:
        finish(t, dark)
    parts = [join([body, beak, *eyes, *feet, *tail], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        f = fin(f'flip{nm}', [(s * 0.11, 0.17, 0.01), (s * 0.27, 0.09, 0.0), (s * 0.34, -0.05, -0.005), (s * 0.3, -0.07, -0.005), (s * 0.12, 0.03, 0.0)], dark, 0.014, 0, 2)
        parts.append(pivot(f, (s * 0.115, 0.13, 0.01)))
    export('gentoo', parts)


@species
def build_weddellseal():
    def coat(U, K, N):
        up = up_of(U)
        col = mix(C('#cfd0cc'), mix(C('#7d8188'), C('#4c5058'), smooth(0.2, 0.9, up)), smooth(-0.6, 0.1, up))
        d1, d2, idx = cells_pattern(U, K, random_centers(170, 9, 1.0))
        spot = smooth(0.03, 0.016, d1 + 0.012 * N)
        dark = (idx % 3) > 0
        col = mix(col, C('#3a3d44'), spot * dark * 0.75 * (K > 0.12))
        return mix(col, C('#e4e4de'), spot * (~dark) * 0.75 * (K > 0.12))
    skin = mt('weddell_skin', tex('weddell_skin', coat, 1024, seed=82), rough=0.36, spec=0.6)
    flip = mt('weddell_flip', col='#474b53', rough=0.45)
    dark = mt('weddell_dark', col='#17181b', rough=0.3)
    L = 2.9
    ks = [0, 0.02, 0.05, 0.09, 0.14, 0.22, 0.35, 0.5, 0.65, 0.8, 0.92, 1.0]
    sec = [(0.03, 0.03, 0.03), (0.085, 0.075, 0.075), (0.125, 0.115, 0.105), (0.155, 0.15, 0.135), (0.2, 0.19, 0.2), (0.34, 0.31, 0.34), (0.49, 0.43, 0.48),
           (0.52, 0.45, 0.5), (0.42, 0.36, 0.38), (0.25, 0.21, 0.21), (0.12, 0.1, 0.09), (0.05, 0.05, 0.04)]
    body = loft('torso', [(0, L / 2 - k * L, 0.05 * math.sin(k * 5) if k < 0.3 else 0.02) for k in ks], sec, 32)
    finish(body, skin, sub=1)
    nose = sphere('nose', (0, 1.455, 0.03), (0.04, 0.02, 0.022), 10, 8)
    finish(nose, dark)
    hind = [fin(f'hind{s}', [(s * 0.04, -1.32, 0.0), (s * 0.2, -1.72, 0.03), (s * 0.13, -1.8, 0.02), (s * 0.02, -1.5, 0.0)], flip, 0.04, 0, 2) for s in (-1, 1)]
    eyes = eye('eyeR', (0.11, 1.3, 0.1), 0.036, '#0b0b0b', (1, 0.5, 0.3)) + eye('eyeL', (-0.11, 1.3, 0.1), 0.036, '#0b0b0b', (-1, 0.5, 0.3))
    parts = [join([body, nose, *hind, *eyes], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        f = fin(f'flip{nm}', [(s * 0.32, 0.68, -0.22), (s * 0.6, 0.45, -0.32), (s * 0.58, 0.34, -0.32), (s * 0.34, 0.46, -0.24)], flip, 0.045, 0, 2)
        parts.append(pivot(f, (s * 0.34, 0.58, -0.22)))
    export('weddellseal', parts)


@species
def build_orca():
    def paintwork(U, K, N):
        x = np.abs(U - 0.5) * 2  # 0 등 ~ 1 배
        black, white = C('#101318'), C('#f3f5f4')
        belly = 0.8 - 0.1 * np.sin(K * 7) - 0.14 * smooth(0.12, 0.02, K)
        col = mix(black, white, smooth(belly - 0.015, belly + 0.015, x) * smooth(0.96, 0.9, K))
        # 옆구리로 뻗은 하얀 물결 무늬, 눈 뒤 하얀 점, 등지느러미 뒤 회색 안장
        flank = ((K - 0.68 - (0.8 - x) * 0.2) / 0.07) ** 2 + ((x - 0.7) / 0.17) ** 2
        col = mix(col, white, smooth(1.1, 0.9, flank))
        patch = ((K - 0.135 - (0.53 - x) * 0.12) / 0.036) ** 2 + ((x - 0.52) / 0.07) ** 2
        col = mix(col, white, smooth(1.1, 0.9, patch))
        saddle = ((K - 0.55) / 0.07) ** 2 + ((x - 0.16) / 0.2) ** 2
        return mix(col, C('#8b949d'), smooth(1.2, 0.6, saddle) * 0.75)
    skin = mt('orca_skin', tex('orca_skin', paintwork, 1024, seed=83), rough=0.24, spec=0.7)
    finm = mt('orca_fin', col='#101318', rough=0.28)
    L = 5.6
    ks = [0, 0.02, 0.05, 0.1, 0.17, 0.28, 0.4, 0.55, 0.7, 0.83, 0.93, 1.0]
    sec = [(0.05, 0.05, 0.05), (0.2, 0.2, 0.17), (0.33, 0.35, 0.28), (0.46, 0.5, 0.42), (0.58, 0.63, 0.57), (0.7, 0.73, 0.71), (0.71, 0.73, 0.72),
           (0.56, 0.6, 0.57), (0.36, 0.43, 0.37), (0.18, 0.27, 0.21), (0.09, 0.16, 0.12), (0.04, 0.05, 0.04)]
    body = loft('torso', [(0, L / 2 - k * L * 0.95, -0.03 * math.sin(k * 3)) for k in ks], sec, 40)
    finish(body, skin, sub=1)
    dorsal = fin('dorsal', [(0, 0.55, 0.62), (0, 0.18, 1.3), (0, -0.12, 1.72), (0, -0.2, 1.66), (0, -0.18, 1.2), (0, -0.4, 0.58)], finm, 0.09, 0, 2)
    fl = fin('fluke', [(0, -2.25, 0), (0.95, -2.65, 0), (1.05, -2.86, 0), (0.2, -2.74, 0), (0, -2.66, 0), (-0.2, -2.74, 0), (-1.05, -2.86, 0), (-0.95, -2.65, 0)], finm, 0.08, 0, 2)
    pects = [fin(f'pect{s}', [(s * 0.45, 1.45, -0.4), (s * 0.95, 1.2, -0.62), (s * 1.18, 0.75, -0.7), (s * 0.95, 0.55, -0.68), (s * 0.5, 0.95, -0.46)], finm, 0.08, 0, 2) for s in (-1, 1)]
    eyes = eye('eyeR', (0.43, 2.2, 0.0), 0.035, '#1c1712', (1, 0.2, 0)) + eye('eyeL', (-0.43, 2.2, 0.0), 0.035, '#1c1712', (-1, 0.2, 0))
    export('orca', [join([body, dorsal, fl, *pects, *eyes], 'body')])


# ================================================================ 강
def web_foot(name, s, hip, reach, back, mat, th=0.02):
    x, y, z = hip
    return pivot(fin(name, [(x, y + 0.04, z), (x + s * reach, y - back * 0.3, z - 0.02), (x + s * reach * 1.05, y - back, z - 0.03),
                            (x + s * reach * 0.5, y - back * 1.05, z - 0.02), (x, y - 0.06, z)], mat, th, 0, 2), hip)


@species
def build_riverotter():
    def fur(U, K, N):
        up = up_of(U)
        col = mix(C('#5a3f2a'), C('#3d2919'), N)
        col = col * (0.86 + 0.24 * (np.sin(K * 260 + N * 26 + U * 30) * 0.5 + 0.5)[..., None])
        return mix(col, C('#c9b294'), smooth(-0.3, -0.75, up) * smooth(0.7, 0.45, K) * 0.85)
    fm = mt('riverotter_fur', tex('riverotter_fur', fur, 1024, seed=84), rough=0.8)
    dark = mt('riverotter_dark', col='#1d130c', rough=0.5)
    pale = mt('riverotter_pale', col='#cbb698', rough=0.85)
    pts = [(0.62, 0.0), (0.58, 0.01), (0.5, 0.02), (0.42, 0.02), (0.32, 0.0), (0.15, -0.01), (-0.1, 0.0), (-0.3, 0.0), (-0.44, 0.0), (-0.65, 0.0), (-0.88, 0.0)]
    sec = [(0.02, 0.018, 0.018), (0.05, 0.04, 0.036), (0.078, 0.06, 0.055), (0.076, 0.062, 0.06), (0.078, 0.07, 0.07), (0.105, 0.09, 0.095), (0.112, 0.092, 0.1),
           (0.095, 0.08, 0.085), (0.055, 0.05, 0.05), (0.032, 0.026, 0.026), (0.008, 0.007, 0.007)]
    body = loft('torso', [(0, y, z) for y, z in pts], sec, 28)
    finish(body, fm, sub=1)
    muz = sphere('muz', (0, 0.6, -0.012), (0.045, 0.035, 0.026), 16, 10)
    finish(muz, pale)
    nose = sphere('nose', (0, 0.632, 0.012), (0.018, 0.012, 0.012), 10, 8)
    finish(nose, dark)
    ears = [sphere(f'ear{s}', (s * 0.068, 0.47, 0.058), (0.016, 0.01, 0.016), 10, 8) for s in (-1, 1)]
    for e in ears:
        finish(e, fm)
    eyes = eye('eyeR', (0.045, 0.572, 0.036), 0.011, '#0b0b0b', (0.7, 0.5, 0.4)) + eye('eyeL', (-0.045, 0.572, 0.036), 0.011, '#0b0b0b', (-0.7, 0.5, 0.4))
    parts = [join([body, muz, nose, *ears, *eyes], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        parts.append(web_foot(f'legF{nm}', s, (s * 0.075, 0.24, -0.05), 0.12, 0.12, dark))
        parts.append(web_foot(f'legB{nm}', s, (s * 0.075, -0.3, -0.04), 0.13, 0.17, dark))
    export('riverotter', parts)


@species
def build_softshell():
    def shell(U, K, N):
        r = np.sqrt(((U - 0.5) * 2) ** 2 + ((K - 0.5) * 2) ** 2)
        col = mix(C('#6d6a42'), C('#4a4a2c'), N)
        d1, d2, idx = cells_pattern(U, K, random_centers(120, 11, 1.0))
        col = mix(col, C('#2d2e1a'), smooth(0.022, 0.012, d1) * 0.6)
        col = mix(col, C('#c9b46a'), smooth(0.03, 0.018, d1) * (idx % 4 == 0) * 0.6)
        return mix(col, C('#d8c98a'), smooth(0.93, 0.97, r))
    sm = mt('softshell_shell', tex('softshell_shell', shell, 512, seed=85), rough=0.35, spec=0.6)
    bm = mt('softshell_belly', col='#ece2c6', rough=0.5)
    skin = mt('softshell_skin', tex('softshell_skin', lambda U, K, N: mix(C('#e2d8ae'), mix(C('#6e6c44'), C('#4d4c2e'), N), smooth(-0.4, 0.0, up_of(U))), 256, seed=86), rough=0.45)
    flip = mt('softshell_flip', col='#67653f', rough=0.5)
    s0 = sphere('shell', (0, 0, 0), (0.2, 0.235, 0.055), 40, 20)
    deform(s0, lambda v: (v.x, v.y, v.z * (0.45 if v.z < 0 else 1) - 0.012 * ((v.x / 0.2) ** 2 + (v.y / 0.235) ** 2)))
    planar_uv(s0, 0, 1, (-0.2, 0.2, -0.235, 0.235))
    finish(s0, sm, bm)
    B.mat_by(s0, lambda c, n: 1 if n.z < -0.2 else 0)
    # 긴 목과 빨대 같은 코
    neck = loft('neck', [(0, 0.19, 0), (0, 0.26, 0.012), (0, 0.32, 0.028), (0, 0.365, 0.034), (0, 0.395, 0.03), (0, 0.418, 0.028)],
                [(0.045, 0.03, 0.03), (0.036, 0.028, 0.028), (0.036, 0.029, 0.027), (0.028, 0.023, 0.02), (0.011, 0.01, 0.009), (0.008, 0.007, 0.007)], 18)
    finish(neck, skin, sub=1)
    eyes = eye('eyeR', (0.022, 0.362, 0.05), 0.0085, '#b0a040', (0.7, 0.3, 0.6)) + eye('eyeL', (-0.022, 0.362, 0.05), 0.0085, '#b0a040', (-0.7, 0.3, 0.6))
    tail = cone('tail', (0, -0.21, -0.005), (0, -0.29, -0.01), 0.018, 0.003, 8)
    finish(tail, skin)
    parts = [join([s0, neck, tail, *eyes], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        parts.append(web_foot(f'flipF{nm}', s, (s * 0.135, 0.14, -0.012), 0.13, 0.1, flip, 0.018))
        parts.append(web_foot(f'flipB{nm}', s, (s * 0.125, -0.13, -0.012), 0.12, 0.12, flip, 0.018))
    export('softshell', parts)


@species
def build_hippo():
    def hide(U, K, N):
        up = up_of(U)
        col = mix(C('#c08a80'), mix(C('#75635f'), C('#54474a'), smooth(0.0, 0.9, up)), smooth(-0.75, -0.1, up))
        col = mix(col, C('#a8766c'), smooth(0.6, 0.8, N) * 0.35)
        fold = smooth(0.2, 0.0, np.abs(np.sin(K * 60 + np.sin(U * 12) * 2))) * smooth(0.28, 0.32, K) * smooth(0.42, 0.36, K)
        return mix(col, C('#3d3234'), fold * 0.22) * (0.9 + 0.2 * N[..., None])

    def headskin(U, K, N):
        up = up_of(U)
        col = mix(C('#cf9a8c'), mix(C('#7d6864'), C('#5a4c4e'), smooth(0.2, 0.9, up)), smooth(-0.35, 0.2, up))
        return col * (0.9 + 0.2 * N[..., None])
    skin = mt('hippo_skin', tex('hippo_skin', hide, 1024, seed=87), rough=0.45, spec=0.5)
    hm = mt('hippo_head', tex('hippo_head', headskin, 512, seed=88), rough=0.45, spec=0.5)
    dark = mt('hippo_dark', col='#2a2224', rough=0.5)
    pink = mt('hippo_pink', col='#c78f84', rough=0.55)
    ys = [1.16, 0.92, 0.6, 0.25, -0.15, -0.6, -0.95, -1.18, -1.28]
    sec = [(0.27, 0.27, 0.26), (0.41, 0.4, 0.41), (0.56, 0.5, 0.54), (0.66, 0.56, 0.62), (0.7, 0.58, 0.66), (0.66, 0.58, 0.58), (0.52, 0.5, 0.44), (0.28, 0.28, 0.24), (0.08, 0.08, 0.07)]
    body = loft('torso', [(0, y, 0.02 if y > 0.7 else 0.06) for y in ys], sec, 36, nexp=2.2)
    finish(body, skin, sub=1)
    # 머리: 좁은 눈 자리 → 네모지고 넓은 주둥이
    hy = [0.9, 1.08, 1.25, 1.42, 1.58, 1.74, 1.86, 1.91]
    hs = [(0.31, 0.29, 0.29), (0.32, 0.29, 0.29), (0.28, 0.25, 0.26), (0.24, 0.2, 0.24), (0.29, 0.2, 0.27), (0.34, 0.22, 0.29), (0.29, 0.18, 0.23), (0.14, 0.09, 0.11)]
    head = loft('head', [(0, y, 0.1 - 0.12 * max(0, y - 1.1)) for y in hy], hs, 32, nexp=2.6)
    finish(head, hm, sub=1)
    bits = []
    for s in (-1, 1):
        ear = sphere(f'ear{s}', (s * 0.22, 1.02, 0.41), (0.05, 0.025, 0.07), 12, 8, (0, s * 0.4, 0))
        finish(ear, pink)
        brow = sphere(f'brow{s}', (s * 0.18, 1.25, 0.3), (0.075, 0.09, 0.07), 14, 10)
        finish(brow, hm)
        nos = sphere(f'nos{s}', (s * 0.13, 1.76, 0.235), (0.065, 0.07, 0.045), 14, 10)
        finish(nos, hm)
        hole = sphere(f'hole{s}', (s * 0.135, 1.79, 0.268), (0.028, 0.034, 0.014), 10, 8)
        finish(hole, dark)
        bits += [ear, brow, nos, hole] + eye(f'eye{s}', (s * 0.225, 1.28, 0.315), 0.034, '#4a2c1a', (s, 0.35, 0.25))
    tail = loft('tail', [(0, -1.22, 0.12), (0, -1.36, 0.0), (0, -1.4, -0.16)], [(0.05, 0.04, 0.04), (0.035, 0.025, 0.025), (0.015, 0.01, 0.01)], 10)
    finish(tail, skin)
    parts = [join([body, head, tail, *bits], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        for fy, tag in ((0.55, 'F'), (-0.72, 'B')):
            hip = (s * 0.36, fy, -0.18)
            leg = loft(f'leg{tag}{nm}', [hip, (s * 0.38, fy, -0.55), (s * 0.385, fy + 0.01, -0.8), (s * 0.38, fy + 0.03, -0.93)],
                       [(0.22, 0.3, 0.3), (0.185, 0.215, 0.215), (0.14, 0.15, 0.15), (0.16, 0.18, 0.15)], 18, ref_up=(0, 1, 0))
            finish(leg, skin, sub=1)
            toes = [sphere(f't{tag}{nm}{i}', (s * 0.38 + (i - 1.5) * 0.075, fy + 0.18 - abs(i - 1.5) * 0.03, -0.9), (0.035, 0.035, 0.035), 10, 8) for i in range(4)]
            for t in toes:
                finish(t, dark)
            parts.append(pivot(join([leg, *toes], f'leg{tag}{nm}'), hip))
    export('hippo', parts)


@species
def build_crocodile():
    def hide(U, K, N):
        up = up_of(U)
        col = mix(C('#ddd3a4'), mix(C('#7f7a4c'), C('#55532f'), smooth(0.1, 0.8, up)), smooth(-0.55, -0.2, up))
        plate = np.minimum(np.abs(np.sin(K * 95)), np.abs(np.sin(U * 62)))
        col = mix(col, C('#2f2f1a'), smooth(0.25, 0.08, plate) * 0.55)
        band = smooth(0.4, 0.8, np.sin(K * 40 + N * 4)) * smooth(-0.2, 0.3, up) * smooth(0.25, 0.4, K)
        return mix(col, C('#2c2d18'), band * 0.55) * (0.9 + 0.2 * N[..., None])
    skin = mt('crocodile_skin', tex('crocodile_skin', hide, 1024, seed=89), rough=0.55)
    dark = mt('crocodile_dark', col='#4d4a2a', rough=0.6)
    ivory = mt('crocodile_tooth', col='#efe8d0', rough=0.35)
    pts = [(1.62, -0.02), (1.58, -0.02), (1.42, -0.01), (1.22, 0.0), (1.05, 0.02), (0.88, 0.03), (0.7, 0.01), (0.45, 0.0), (0.1, 0.0), (-0.25, 0.0), (-0.5, 0.0),
           (-0.8, 0.0), (-1.15, 0.0), (-1.5, 0.0), (-1.8, 0.0)]
    sec = [(0.06, 0.02, 0.02), (0.105, 0.05, 0.045), (0.1, 0.046, 0.046), (0.128, 0.056, 0.058), (0.168, 0.088, 0.08), (0.185, 0.1, 0.095), (0.16, 0.1, 0.1), (0.24, 0.14, 0.15),
           (0.29, 0.16, 0.18), (0.26, 0.15, 0.16), (0.17, 0.13, 0.12), (0.11, 0.13, 0.1), (0.07, 0.13, 0.09), (0.035, 0.1, 0.06), (0.01, 0.02, 0.015)]
    body = loft('torso', [(0, y, z) for y, z in pts], sec, 30, nexp=2.3)
    finish(body, skin, sub=1)
    bits = []
    # 등의 골판과 꼬리 돛
    for i in range(24):
        y = 0.55 - i * 0.095
        zt = float(np.interp(-y, [-0.6, -0.1, 0.5, 1.15, 1.7], [0.13, 0.16, 0.13, 0.13, 0.05]))
        rows = (-0.1, -0.035, 0.035, 0.1) if y > -0.5 else ((-0.03, 0.03) if y > -1.1 else (0,))
        for x in rows:
            h = 0.012 if y > -0.5 else 0.045
            b = cone(f'sc{i}{x}', (x, y, zt - 0.02 - abs(x) * 0.15), (x * 1.05, y - 0.03, zt + h), 0.036, 0.004, 5)
            finish(b, dark, smooth_shade=False)
            bits.append(b)
    for s in (-1, 1):
        for i in range(11):
            y = 1.1 + i * 0.046
            w = float(np.interp(y, [1.05, 1.22, 1.42, 1.58], [0.166, 0.126, 0.099, 0.1]))
            t = cone(f'tooth{s}{i}', (s * w, y, -0.005), (s * (w + 0.008), y, -0.035 - 0.012 * (i % 3 == 0)), 0.009, 0.001, 5)
            finish(t, ivory)
            bits.append(t)
        brow = sphere(f'brow{s}', (s * 0.085, 0.98, 0.115), (0.035, 0.055, 0.035), 12, 8)
        finish(brow, skin)
        nos = sphere(f'nos{s}', (s * 0.03, 1.56, 0.025), (0.02, 0.026, 0.016), 10, 8)
        finish(nos, dark)
        bits += [brow, nos] + eye(f'eye{s}', (s * 0.1, 0.99, 0.122), 0.026, '#c8a820', (s, 0.25, 0.35), (0.25, 0.4, 0.62))
    parts = [join([body, *bits], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        for fy, tag, k in ((0.42, 'F', 1), (-0.35, 'B', 1.25)):
            hip = (s * 0.2, fy, -0.06)
            leg = loft(f'leg{tag}{nm}', [hip, (s * (0.2 + 0.14 * k), fy - 0.06, -0.1), (s * (0.2 + 0.2 * k), fy - 0.2 * k, -0.13)],
                       [(0.07, 0.06, 0.06), (0.05, 0.045, 0.045), (0.032, 0.026, 0.026)], 14)
            finish(leg, skin, sub=1)
            toes = [cone(f'toe{tag}{nm}{j}', (s * (0.2 + 0.2 * k), fy - 0.19 * k, -0.13), (s * (0.2 + 0.2 * k) + (j - 1.5) * 0.04, fy - 0.33 * k, -0.15), 0.016, 0.003, 6) for j in range(4)]
            for t in toes:
                finish(t, dark)
            parts.append(pivot(join([leg, *toes], f'leg{tag}{nm}'), hip))
    export('crocodile', parts)


@species
def build_boto():
    def skinfn(U, K, N):
        up = up_of(U)
        col = mix(C('#f6c3bd'), mix(C('#e39a99'), C('#b07f86'), smooth(0.4, 0.95, up)), smooth(-0.6, 0.2, up))
        col = mix(col, C('#8f7880'), smooth(0.62, 0.8, N) * smooth(0.1, 0.8, up) * 0.45)
        mouth = (K > 0.015) & (K < 0.14) & (np.abs(up + 0.1) < 0.05)
        return np.where(mouth[..., None], C('#9a5f64'), col)
    skin = mt('boto_skin', tex('boto_skin', skinfn, 512, seed=90), rough=0.3, spec=0.6)
    finm = mt('boto_fin', col='#d48c8d', rough=0.35)
    L = 2.3
    ks = [0, 0.03, 0.08, 0.14, 0.17, 0.21, 0.27, 0.36, 0.48, 0.62, 0.76, 0.88, 0.96, 1.0]
    sec = [(0.015, 0.015, 0.015), (0.03, 0.026, 0.026), (0.036, 0.032, 0.035), (0.055, 0.055, 0.055), (0.12, 0.17, 0.1), (0.165, 0.21, 0.155), (0.2, 0.2, 0.2), (0.25, 0.25, 0.26),
           (0.27, 0.27, 0.28), (0.22, 0.24, 0.22), (0.13, 0.17, 0.13), (0.06, 0.1, 0.07), (0.04, 0.055, 0.04), (0.02, 0.02, 0.02)]
    body = loft('torso', [(0, L / 2 - k * L * 0.94, 0.0) for k in ks], sec, 32)
    finish(body, skin, sub=1)
    ridge = fin('ridge', [(0, 0.1, 0.24), (0, -0.2, 0.36), (0, -0.45, 0.33), (0, -0.62, 0.16)], finm, 0.05, 0, 2)
    fl = fin('fluke', [(0, -0.92, 0), (0.42, -1.14, 0), (0.4, -1.24, 0), (0.06, -1.16, 0), (0, -1.12, 0), (-0.06, -1.16, 0), (-0.4, -1.24, 0), (-0.42, -1.14, 0)], finm, 0.03, 0, 2)
    pects = [fin(f'pect{s}', [(s * 0.17, 0.5, -0.12), (s * 0.5, 0.36, -0.24), (s * 0.58, 0.16, -0.28), (s * 0.42, 0.1, -0.26), (s * 0.18, 0.3, -0.16)], finm, 0.035, 0, 2) for s in (-1, 1)]
    eyes = eye('eyeR', (0.15, 0.68, 0.04), 0.014, '#1a1410', (1, 0.2, 0)) + eye('eyeL', (-0.15, 0.68, 0.04), 0.014, '#1a1410', (-1, 0.2, 0))
    export('boto', [join([body, ridge, fl, *pects, *eyes], 'body')])


@species
def build_manatee():
    def hide(U, K, N):
        up = up_of(U)
        col = mix(C('#7e8183'), C('#55595d'), N)
        fold = smooth(0.25, 0.0, np.abs(np.sin(K * 75 + np.sin(U * 14) * 1.5)))
        col = mix(col, C('#3e4246'), fold * 0.4)
        # 아마존매너티의 분홍빛 배 무늬
        patch = ((K - 0.42) / 0.16) ** 2 + ((up + 0.95) / 0.45) ** 2
        return mix(col, C('#e6c2bb'), smooth(1.1, 0.7, patch + N * 0.2) * 0.9)
    skin = mt('manatee_skin', tex('manatee_skin', hide, 1024, seed=91), rough=0.6)
    dark = mt('manatee_dark', col='#2a2c2f', rough=0.5)
    flip = mt('manatee_flip', col='#5c6064', rough=0.6)
    L = 2.5
    ks = [0, 0.03, 0.08, 0.14, 0.2, 0.3, 0.42, 0.55, 0.68, 0.78, 0.86, 0.93, 1.0]
    sec = [(0.07, 0.06, 0.09), (0.13, 0.1, 0.13), (0.16, 0.14, 0.15), (0.17, 0.17, 0.16), (0.23, 0.22, 0.23), (0.37, 0.33, 0.35), (0.44, 0.38, 0.4), (0.4, 0.34, 0.35),
           (0.27, 0.23, 0.22), (0.18, 0.12, 0.11), (0.28, 0.05, 0.05), (0.33, 0.03, 0.03), (0.14, 0.012, 0.012)]
    body = loft('torso', [(0, L / 2 - k * L, -0.06 * (1 - min(k / 0.1, 1))) for k in ks], sec, 32)
    finish(body, skin, sub=1)
    nos = [sphere(f'nos{s}', (s * 0.035, 1.235, 0.0), (0.014, 0.01, 0.012), 8, 6) for s in (-1, 1)]
    for n in nos:
        finish(n, dark)
    eyes = eye('eyeR', (0.15, 1.05, 0.06), 0.016, '#15100c', (1, 0.3, 0.2)) + eye('eyeL', (-0.15, 1.05, 0.06), 0.016, '#15100c', (-1, 0.3, 0.2))
    parts = [join([body, *nos, *eyes], 'body')]
    for s, nm in ((1, 'R'), (-1, 'L')):
        f = fin(f'flip{nm}', [(s * 0.24, 0.72, -0.16), (s * 0.44, 0.62, -0.3), (s * 0.55, 0.4, -0.38), (s * 0.46, 0.34, -0.37), (s * 0.28, 0.54, -0.22)], flip, 0.05, 0, 2)
        parts.append(pivot(f, (s * 0.26, 0.64, -0.17)))
    export('manatee', parts)


@species
def build_electriceel():
    def hide(U, K, N):
        up = up_of(U)
        col = mix(C('#d8813c'), mix(C('#5a5440'), C('#36342a'), smooth(0.0, 0.8, up)), smooth(-0.5, -0.1, up))
        return mix(col, C('#c9b98a'), smooth(0.68, 0.8, N) * 0.3)
    skin = mt('electriceel_skin', tex('electriceel_skin', hide, 512, seed=92), rough=0.25, spec=0.6)
    finm = mt('electriceel_fin', col='#6a5a42', rough=0.5)
    L = 1.9
    ks = [0, 0.015, 0.04, 0.08, 0.14, 0.3, 0.5, 0.7, 0.88, 1.0]
    sec = [(0.025, 0.02, 0.02), (0.05, 0.03, 0.03), (0.065, 0.045, 0.045), (0.066, 0.058, 0.055), (0.06, 0.062, 0.065), (0.055, 0.065, 0.075), (0.046, 0.058, 0.07), (0.034, 0.046, 0.055),
           (0.018, 0.03, 0.03), (0.004, 0.006, 0.006)]
    body = loft('torso', [(0, L / 2 - k * L, 0) for k in ks], sec, 22)
    finish(body, skin, sub=1)
    ribbon = fin('ribbon', [(0, 0.66, -0.055), (0, 0.55, -0.105), (0, 0.0, -0.125), (0, -0.6, -0.1), (0, -0.92, -0.03), (0, -0.9, 0.0), (0, 0.0, -0.05)], finm, 0.008, 0, 3)
    pects = [fin(f'pect{s}', [(s * 0.055, 0.76, 0), (s * 0.11, 0.72, 0), (s * 0.1, 0.68, 0), (s * 0.055, 0.7, 0)], finm, 0.008, 0, 1) for s in (-1, 1)]
    eyes = eye('eyeR', (0.05, 0.89, 0.025), 0.008, '#2a2a30', (0.8, 0.2, 0.5)) + eye('eyeL', (-0.05, 0.89, 0.025), 0.008, '#2a2a30', (-0.8, 0.2, 0.5))
    export('electriceel', [join([body, ribbon, *pects, *eyes], 'body')])


@species
def build_motoro():
    def top(U, K, N):
        col = mix(C('#8a6f45'), C('#6d5534'), N)
        d1, d2, idx = cells_pattern(U, K, random_centers(48, 13, 0.7))
        col = mix(col, C('#2a1f10'), smooth(0.055, 0.045, d1))
        return mix(col, C('#f0a63a'), smooth(0.036, 0.028, d1))
    ray_common('motoro', 0.32, lambda s: 0.34 * math.sqrt(max(0, 1 - s * s)) ** 0.9, lambda s: -0.32 * math.sqrt(max(0, 1 - s * s)) ** 0.9,
               0.05, top, '#efe8da', 0.42, '#6d5534', round_=True)


if __name__ == '__main__':
    for sid, params in FISH.items():
        if not B.ONLY or sid in B.ONLY:
            F.build(sid, params)
    for sid, fn in B.BUILDERS.items():
        if not B.ONLY or sid in B.ONLY:
            clear_scene()
            fn()
