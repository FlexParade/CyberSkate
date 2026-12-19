#!/usr/bin/env python3
"""build_chrom_sculpt_proto.py (v2 Sculpted Pass) - High-fidelity sculpted anime Chrom prototype GLB.

Benchmark targets:
  - /workspace/CyberSkate/meshy/outputs/chrom_3d_preview.png (sculpted anime 3D clay)
  - /workspace/CyberSkate/meshy/inputs/chrom_clean.png       (official concept & palette)

Produces:
  - /workspace/CyberSkate/models/characters/chrom_sculpt_proto.glb
    Y-up, -Z forward, meters, 1.75m height, feet on Y=0, skinned to canonical 24-bone
    skeleton from rigging-motion/skeleton-spec.json.
"""
import os
import sys
import math
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rig_spec
from glb_builder import GLB

OUT_PATH = "/workspace/CyberSkate/models/characters/chrom_sculpt_proto.glb"


# =============================================================================
# 1. SCULPTING MESH KERNEL (Auto-Outward Normals, Welded Smooth, Solidify, Splines)
# =============================================================================
class SculptMesh:
    def __init__(self, pos, idx, uv=None, nrm=None):
        self.pos = np.asarray(pos, dtype=np.float64).reshape(-1, 3)
        self.idx = np.asarray(idx, dtype=np.int32).reshape(-1, 3)
        if uv is None:
            self.uv = np.zeros((len(self.pos), 2), dtype=np.float64)
        else:
            self.uv = np.asarray(uv, dtype=np.float64).reshape(-1, 2)
        if nrm is None:
            self.nrm = compute_smooth_normals(self.pos, self.idx)
        else:
            self.nrm = np.asarray(nrm, dtype=np.float64).reshape(-1, 3)
        self.joints = None
        self.weights = None


def compute_smooth_normals(pos, idx):
    v0 = pos[idx[:, 0]]
    v1 = pos[idx[:, 1]]
    v2 = pos[idx[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    nrm = np.zeros_like(pos)
    np.add.at(nrm, idx[:, 0], fn)
    np.add.at(nrm, idx[:, 1], fn)
    np.add.at(nrm, idx[:, 2], fn)
    lens = np.linalg.norm(nrm, axis=1, keepdims=True)
    bad = lens[:, 0] < 1e-12
    nrm[~bad] /= lens[~bad]
    nrm[bad] = [0.0, 1.0, 0.0]
    return nrm


def ensure_outward(mesh, center=None):
    """Guarantee outward-facing triangle winding & normals relative to centroid or center."""
    if len(mesh.idx) == 0:
        return mesh
    c = mesh.pos.mean(axis=0) if center is None else np.asarray(center, dtype=np.float64)
    v0 = mesh.pos[mesh.idx[:, 0]]
    v1 = mesh.pos[mesh.idx[:, 1]]
    v2 = mesh.pos[mesh.idx[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    fc = (v0 + v1 + v2) / 3.0 - c
    signed = float(np.sum(fn * fc))
    if signed < 0.0:
        mesh.idx = mesh.idx[:, [0, 2, 1]].copy()
        mesh.nrm = compute_smooth_normals(mesh.pos, mesh.idx)
    return mesh


def weld_and_smooth(mesh, tol=1e-5, taubin_iters=0, lam=0.35, mu=-0.36):
    pos, idx, uv = mesh.pos, mesh.idx, mesh.uv
    key = np.round(pos / tol).astype(np.int64)
    _, uniq_i, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    wpos = pos[uniq_i].copy()
    wuv = uv[uniq_i].copy()
    widx = inv[idx]
    good = (widx[:, 0] != widx[:, 1]) & (widx[:, 1] != widx[:, 2]) & (widx[:, 2] != widx[:, 0])
    widx = widx[good]
    if taubin_iters > 0 and len(widx) > 0:
        n = len(wpos)
        edges = np.vstack([widx[:, [0, 1]], widx[:, [1, 2]], widx[:, [2, 0]]])
        edges = np.vstack([edges, edges[:, ::-1]])
        deg = np.maximum(np.bincount(edges[:, 0], minlength=n).astype(np.float64), 1.0)[:, None]
        for _ in range(taubin_iters):
            for factor in (lam, mu):
                avg = np.zeros_like(wpos)
                np.add.at(avg, edges[:, 0], wpos[edges[:, 1]])
                avg /= deg
                wpos = wpos + factor * (avg - wpos)
    return SculptMesh(wpos, widx, wuv)


def merge_meshes(meshes):
    meshes = [m for m in meshes if m is not None and len(m.idx) > 0]
    if not meshes:
        return None
    pos, nrm, uv, idx = [], [], [], []
    off = 0
    for m in meshes:
        pos.append(m.pos)
        nrm.append(m.nrm)
        uv.append(m.uv)
        idx.append(m.idx + off)
        off += len(m.pos)
    return SculptMesh(np.vstack(pos), np.vstack(idx), np.vstack(uv), np.vstack(nrm))


def grid_to_mesh(P, wrap_u=False, wrap_v=False, flip=False):
    Nu, Nv, _ = P.shape
    u_coords = np.linspace(0.0, 1.0, Nu)
    v_coords = np.linspace(0.0, 1.0, Nv)
    UU, VV = np.meshgrid(u_coords, v_coords, indexing='ij')
    uv = np.stack([UU, VV], axis=-1).reshape(-1, 2)
    pos = P.reshape(-1, 3)

    u_max = Nu if wrap_u else Nu - 1
    v_max = Nv if wrap_v else Nv - 1
    i = np.arange(u_max)[:, None]
    j = np.arange(v_max)[None, :]
    i1 = (i + 1) % Nu
    j1 = (j + 1) % Nv

    a = (i * Nv + j).ravel()
    b = (i1 * Nv + j).ravel()
    c = (i1 * Nv + j1).ravel()
    d = (i * Nv + j1).ravel()

    if flip:
        t1 = np.stack([a, c, b], axis=-1)
        t2 = np.stack([a, d, c], axis=-1)
    else:
        t1 = np.stack([a, b, c], axis=-1)
        t2 = np.stack([a, c, d], axis=-1)
    idx = np.vstack([t1, t2])
    v0, v1, v2 = pos[idx[:, 0]], pos[idx[:, 1]], pos[idx[:, 2]]
    area = np.linalg.norm(np.cross(v1 - v0, v2 - v0), axis=1)
    idx = idx[area > 1e-11]
    return SculptMesh(pos, idx, uv)


def solidify_grid(P_outer, thickness, wrap_u=False, bevel=True, return_separate=False, outward_ref=None):
    """Turn an open (Nu, Nv, 3) surface grid into a real thick double-sided shell
    with guaranteed outward outer-normals and beveled perimeter edges.
    """
    Nu, Nv, _ = P_outer.shape
    m_out = grid_to_mesh(P_outer, wrap_u=wrap_u, flip=False)
    if outward_ref is not None:
        # Check if normals point away from outward_ref
        ref = np.asarray(outward_ref, dtype=np.float64)
        dots = np.sum(m_out.nrm * (m_out.pos - ref), axis=1)
        if float(np.mean(dots)) < 0.0:
            m_out = grid_to_mesh(P_outer, wrap_u=wrap_u, flip=True)
    N_out = m_out.nrm.reshape(Nu, Nv, 3)
    P_in = P_outer - N_out * thickness

    # Inner shell has opposite winding to outer shell
    out_flipped = (m_out.idx[0, 1] > m_out.idx[0, 2]) if len(m_out.idx) else False
    m_in = grid_to_mesh(P_in, wrap_u=wrap_u, flip=not out_flipped)
    # Ensure inner normals point strictly opposite to N_out
    if float(np.mean(np.sum(m_in.nrm * N_out.reshape(-1, 3), axis=1))) > 0.0:
        m_in.idx = m_in.idx[:, [0, 2, 1]].copy()
        m_in.nrm = compute_smooth_normals(m_in.pos, m_in.idx)

    rim_meshes = []

    def stitch_border(A, B, n_dir):
        if bevel:
            mid = 0.5 * (A + B) + n_dir * (thickness * 0.38)
            strip = np.stack([A, mid, B], axis=0)
        else:
            strip = np.stack([A, B], axis=0)
        rm = grid_to_mesh(strip, wrap_u=False, wrap_v=False, flip=False)
        # Ensure rim normals point along n_dir!
        n_avg = rm.nrm.reshape(strip.shape[0], strip.shape[1], 3).mean(axis=0)
        if float(np.mean(np.sum(n_avg * n_dir, axis=1))) < 0.0:
            rm.idx = rm.idx[:, [0, 2, 1]].copy()
            rm.nrm = compute_smooth_normals(rm.pos, rm.idx)
        return rm

    # Bottom border (j = 0)
    t_bot = P_outer[:, 0] - P_outer[:, 1]
    t_bot /= np.maximum(np.linalg.norm(t_bot, axis=1, keepdims=True), 1e-9)
    rim_meshes.append(stitch_border(P_outer[:, 0], P_in[:, 0], t_bot))
    # Top border (j = Nv - 1)
    t_top = P_outer[:, -1] - P_outer[:, -2]
    t_top /= np.maximum(np.linalg.norm(t_top, axis=1, keepdims=True), 1e-9)
    rim_meshes.append(stitch_border(P_in[:, -1], P_outer[:, -1], t_top))

    if not wrap_u:
        t_l = P_outer[0, :] - P_outer[1, :]
        t_l /= np.maximum(np.linalg.norm(t_l, axis=1, keepdims=True), 1e-9)
        rim_meshes.append(stitch_border(P_in[0, :], P_outer[0, :], t_l))
        t_r = P_outer[-1, :] - P_outer[-2, :]
        t_r /= np.maximum(np.linalg.norm(t_r, axis=1, keepdims=True), 1e-9)
        rim_meshes.append(stitch_border(P_outer[-1, :], P_in[-1, :], t_r))

    m_rim = merge_meshes(rim_meshes)
    if return_separate:
        return m_out, m_in, m_rim
    return merge_meshes([m_out, m_in, m_rim])


def catmull_rom(pts, n_samples=24):
    pts = np.asarray(pts, dtype=np.float64)
    if len(pts) < 2:
        return pts
    if len(pts) == 2:
        t = np.linspace(0, 1, n_samples)[:, None]
        return pts[0] * (1 - t) + pts[1] * t
    ext = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    segs = len(pts) - 1
    out = []
    for s in range(segs):
        p0, p1, p2, p3 = ext[s], ext[s + 1], ext[s + 2], ext[s + 3]
        k = max(2, int(round(n_samples / segs)))
        ts = np.linspace(0.0, 1.0, k, endpoint=(s == segs - 1))[:, None]
        t2, t3 = ts * ts, ts * ts * ts
        c = 0.5 * ((2 * p1) + (-p0 + p2) * ts + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
        out.append(c)
    return np.vstack(out)


def parallel_transport_frames(spine, up_hint=None):
    n = len(spine)
    T = np.zeros_like(spine)
    T[0] = spine[1] - spine[0]
    T[-1] = spine[-1] - spine[-2]
    if n > 2:
        T[1:-1] = spine[2:] - spine[:-2]
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)

    if up_hint is None:
        up_hint = np.array([0.0, 0.0, -1.0])
    up_hint = np.asarray(up_hint, dtype=np.float64)
    if abs(np.dot(T[0], up_hint)) > 0.92:
        up_hint = np.array([1.0, 0.0, 0.0])
    N = np.zeros_like(spine)
    B = np.zeros_like(spine)
    N[0] = np.cross(up_hint, T[0])
    N[0] /= np.maximum(np.linalg.norm(N[0]), 1e-9)
    B[0] = np.cross(T[0], N[0])

    for i in range(1, n):
        v = np.cross(T[i - 1], T[i])
        s = np.linalg.norm(v)
        if s < 1e-7:
            N[i] = N[i - 1]
        else:
            axis = v / s
            ang = math.acos(np.clip(np.dot(T[i - 1], T[i]), -1.0, 1.0))
            n_prev = N[i - 1]
            N[i] = (n_prev * math.cos(ang)
                    + np.cross(axis, n_prev) * math.sin(ang)
                    + axis * np.dot(axis, n_prev) * (1.0 - math.cos(ang)))
        N[i] -= T[i] * np.dot(N[i], T[i])
        N[i] /= np.maximum(np.linalg.norm(N[i]), 1e-9)
        B[i] = np.cross(T[i], N[i])
    return T, N, B


def sculpt_hair_lock(ctrl_pts, width=0.038, thick=0.016, n_len=16, roll=0.0,
                     root_scale=0.72, peak_t=0.25, head_center=(0.0, 1.56, 0.004)):
    """Broad, sculpted, crescent-ridged anime hair ribbon-lock tapering to a crisp curved point.
    Oriented so its broad face lies tangent to the scalp (never edge-on!).
    """
    spine = catmull_rom(ctrl_pts, n_len)
    hc = np.asarray(head_center, dtype=np.float64)
    n = len(spine)
    T = np.zeros_like(spine)
    T[0] = spine[1] - spine[0]
    T[-1] = spine[-1] - spine[-2]
    if n > 2:
        T[1:-1] = spine[2:] - spine[:-2]
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)

    # Orient local B (thickness axis) strictly outward from head_center at every station!
    B = np.zeros_like(spine)
    N = np.zeros_like(spine)
    for j in range(n):
        out_v = spine[j] - hc
        out_v -= T[j] * np.dot(out_v, T[j])
        ol = np.linalg.norm(out_v)
        if ol < 1e-5:
            out_v = np.array([0.0, 1.0, 0.0])
            out_v -= T[j] * np.dot(out_v, T[j])
            ol = np.linalg.norm(out_v)
        B[j] = out_v / max(ol, 1e-9)
        N[j] = np.cross(B[j], T[j])
        N[j] /= max(np.linalg.norm(N[j]), 1e-9)

    # Sculpted 10-point anime hair lock cross-section:
    # Smooth convex outer dome with subtle center ridge + soft bevel edges + concave inner cup
    prof_w = np.array([0.0,  0.38,  0.76,  1.0,   0.72,  0.0,  -0.72, -1.0,  -0.76, -0.38])
    prof_h = np.array([1.0,  0.82,  0.42, -0.05, -0.45, -0.25, -0.45, -0.05,  0.42,  0.82])
    n_p = len(prof_w)

    ts = np.linspace(0.0, 1.0, n)
    scale = np.where(
        ts < peak_t,
        root_scale + (1.0 - root_scale) * np.sin((ts / max(peak_t, 1e-4)) * math.pi * 0.5),
        np.power(np.clip(1.0 - (ts - peak_t) / max(1.0 - peak_t, 1e-4), 0.0, 1.0), 0.72)
    )
    scale[-1] = 0.0005

    cr, sr = math.cos(roll), math.sin(roll)
    P = np.zeros((n_p, n, 3), dtype=np.float64)
    for j in range(n):
        nn = N[j] * cr + B[j] * sr
        bb = -N[j] * sr + B[j] * cr
        P[:, j, :] = spine[j] + np.outer(prof_w * width * scale[j], nn) + np.outer(prof_h * thick * scale[j], bb)

    m = weld_and_smooth(grid_to_mesh(P, wrap_u=True, flip=False), tol=1e-5)
    return ensure_outward(m, center=spine.mean(axis=0))


def sculpt_tube(ctrl_pts, radii, n_len=20, n_rad=18, cap_start=True, cap_end=True,
                squash=None, up_hint=None):
    spine = catmull_rom(ctrl_pts, n_len)
    T, N, B = parallel_transport_frames(spine, up_hint=up_hint)
    if np.isscalar(radii):
        r = np.full(len(spine), float(radii))
    else:
        r = np.interp(np.linspace(0, 1, len(spine)), np.linspace(0, 1, len(radii)), radii)
    sx = np.full(len(spine), 1.0 if squash is None else squash[0])
    sy = np.full(len(spine), 1.0 if squash is None else squash[1])

    angs = np.linspace(0.0, 2.0 * math.pi, n_rad, endpoint=False)
    ca, sa = np.cos(angs), np.sin(angs)
    P = np.zeros((n_rad, len(spine), 3), dtype=np.float64)
    for j in range(len(spine)):
        P[:, j, :] = (spine[j]
                      + np.outer(ca * r[j] * sx[j], N[j])
                      + np.outer(sa * r[j] * sy[j], B[j]))
    parts = [grid_to_mesh(P, wrap_u=True, flip=False)]
    if cap_start:
        c0 = spine[0] - T[0] * (r[0] * 0.22)
        cap = np.zeros((n_rad, 2, 3))
        cap[:, 0, :] = c0
        cap[:, 1, :] = P[:, 0, :]
        parts.append(grid_to_mesh(cap, wrap_u=True, flip=False))
    if cap_end:
        c1 = spine[-1] + T[-1] * (r[-1] * 0.22)
        cap = np.zeros((n_rad, 2, 3))
        cap[:, 0, :] = P[:, -1, :]
        cap[:, 1, :] = c1
        parts.append(grid_to_mesh(cap, wrap_u=True, flip=False))
    m = weld_and_smooth(merge_meshes(parts), tol=1e-5)
    return ensure_outward(m, center=spine.mean(axis=0))


def sculpt_lathe(profile_rz, center=(0, 0, 0), axis='y', n_seg=24):
    prof = np.asarray(profile_rz, dtype=np.float64)
    angs = np.linspace(0.0, 2.0 * math.pi, n_seg, endpoint=False)
    ca, sa = np.cos(angs), np.sin(angs)
    P = np.zeros((n_seg, len(prof), 3), dtype=np.float64)
    for j, (r, h) in enumerate(prof):
        if axis == 'y':
            P[:, j, 0] = center[0] + r * ca
            P[:, j, 1] = center[1] + h
            P[:, j, 2] = center[2] + r * sa
        elif axis == 'x':
            P[:, j, 0] = center[0] + h
            P[:, j, 1] = center[1] + r * ca
            P[:, j, 2] = center[2] + r * sa
        else:
            P[:, j, 0] = center[0] + r * ca
            P[:, j, 1] = center[1] + r * sa
            P[:, j, 2] = center[2] + h
    m = weld_and_smooth(grid_to_mesh(P, wrap_u=True, flip=True), tol=1e-5)
    return ensure_outward(m, center=center)


def beveled_box(size, bevel=0.004, center=(0, 0, 0), rot_xyz=(0, 0, 0)):
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    p = max(2.2, min(8.0, min(hx, hy, hz) / max(bevel, 1e-4) * 1.4))
    nu, nv = 24, 14
    u = np.linspace(0, 2 * math.pi, nu, endpoint=False)
    v = np.linspace(-math.pi * 0.5, math.pi * 0.5, nv)
    UU, VV = np.meshgrid(u, v, indexing='ij')

    def spow(x, e):
        return np.sign(x) * np.power(np.abs(x), e)

    e = 2.0 / p
    P = np.zeros((nu, nv, 3), dtype=np.float64)
    P[..., 0] = hx * spow(np.cos(VV), e) * spow(np.cos(UU), e)
    P[..., 1] = hy * spow(np.sin(VV), e)
    P[..., 2] = hz * spow(np.cos(VV), e) * spow(np.sin(UU), e)

    if any(abs(a) > 1e-6 for a in rot_xyz):
        rx, ry, rz = rot_xyz
        Rx = np.array([[1, 0, 0], [0, math.cos(rx), -math.sin(rx)], [0, math.sin(rx), math.cos(rx)]])
        Ry = np.array([[math.cos(ry), 0, math.sin(ry)], [0, 1, 0], [-math.sin(ry), 0, math.cos(ry)]])
        Rz = np.array([[math.cos(rz), -math.sin(rz), 0], [math.sin(rz), math.cos(rz), 0], [0, 0, 1]])
        P = P @ (Rz @ Ry @ Rx).T
    P += np.asarray(center, dtype=np.float64)
    m = weld_and_smooth(grid_to_mesh(P, wrap_u=True, flip=False), tol=1e-5)
    return ensure_outward(m, center=center)


def gauss(x, mu, sig):
    return np.exp(-0.5 * ((x - mu) / sig) ** 2)


# =============================================================================
# 2. HEROIC ANIME PROPORTIONS (v2: Tighter Neck/Head Seat, Balanced Heroic Scale)
# =============================================================================
LM = {
    "wheel_r": 0.036,
    "ankle_y": 0.145,
    "knee_y": 0.490,
    "crotch_y": 0.855,
    "hip_y": 0.900,
    "waist_y": 1.005,
    "chest_y": 1.240,
    "shoulder_y": 1.335,
    "neck_base_y": 1.385,
    "chin_y": 1.448,     # seated cleanly right inside the high V-collar!
    "head_cy": 1.552,
    "crown_y": 1.690,    # sculpted hair volume peaks at ~1.750m!
    # Sleek heroic anime A-pose
    "hip_x": 0.094,
    "knee_x": 0.104,
    "ankle_x": 0.114,
    "shoulder_x": 0.178,
    "elbow_x": 0.252,
    "elbow_y": 1.075,
    "wrist_x": 0.312,
    "wrist_y": 0.855,
    "hand_x": 0.330,
    "hand_y": 0.770,
}


# =============================================================================
# 3. SCULPTED ANIME HEAD, FACE, EYES, EARS, BANDAGE & EARRINGS (Fixed Normals!)
# =============================================================================
def build_anime_head():
    out = []
    Nu, Nv = 68, 48
    u = np.linspace(-math.pi, math.pi, Nu, endpoint=False)
    v = np.linspace(-math.pi * 0.5, math.pi * 0.5, Nv)
    UU, VV = np.meshgrid(u, v, indexing='ij')

    rx, ry, rz = 0.090, 0.114, 0.100
    cx = np.cos(VV) * np.sin(UU)
    cy = np.sin(VV)
    cz = -np.cos(VV) * np.cos(UU)  # -Z forward

    X = rx * cx
    Y = ry * cy
    Z = rz * cz

    # 1. Crisp Anime V-Jawline & Pointed Chin
    lower = np.clip(-VV / (math.pi * 0.5), 0.0, 1.0)
    front_mask = np.clip(np.cos(UU), 0.0, 1.0)
    jaw_taper = 1.0 - 0.50 * (lower ** 1.30) * (0.45 + 0.55 * front_mask)
    X *= jaw_taper
    chin_w = gauss(UU, 0.0, 0.40) * gauss(VV, -0.78, 0.32)
    Y -= 0.018 * chin_w
    Z -= 0.013 * chin_w
    back_bot = np.clip(-np.cos(UU), 0.0, 1.0) * (lower ** 1.45)
    Y += 0.022 * back_bot
    Z += 0.015 * back_bot

    # 2. Cheekbones & Delicate Lower Cheek Taper
    cheek = (gauss(UU, 0.50, 0.24) + gauss(UU, -0.50, 0.24)) * gauss(VV, -0.18, 0.20)
    Z -= 0.0050 * cheek
    X += np.sign(X) * 0.0038 * cheek

    # 3. Brow Ridge & Recessed Orbital Eye Sockets
    brow = gauss(UU, 0.0, 0.62) * gauss(VV, 0.18, 0.13)
    Z -= 0.0060 * brow
    eye_sock = (gauss(UU, 0.33, 0.16) + gauss(UU, -0.33, 0.16)) * gauss(VV, -0.02, 0.12)
    Z += 0.0090 * eye_sock

    # 4. Sculpted Anime Nose Bridge & Delicate Pointed Tip
    nose_bridge = gauss(UU, 0.0, 0.080) * gauss(VV, -0.05, 0.13)
    nose_tip = gauss(UU, 0.0, 0.072) * gauss(VV, -0.22, 0.072)
    Z -= 0.010 * nose_bridge + 0.016 * nose_tip
    Y -= 0.002 * nose_tip

    # 5. Subtle Sculpted Anime Lips / Mouth Plane
    upper_lip = gauss(UU, 0.0, 0.15) * gauss(VV, -0.44, 0.050)
    mouth_crease = gauss(UU, 0.0, 0.16) * gauss(VV, -0.50, 0.030)
    lower_lip = gauss(UU, 0.0, 0.14) * gauss(VV, -0.56, 0.050)
    Z -= 0.0038 * upper_lip + 0.0032 * lower_lip
    Z += 0.0028 * mouth_crease

    # 6. Back Cranium Volume
    cranium = gauss(VV, 0.52, 0.36) * (0.4 + 0.6 * np.clip(-np.cos(UU), 0.0, 1.0))
    Z += 0.010 * cranium
    Y += 0.006 * cranium

    head_c = np.array([0.0, LM["head_cy"], -0.005])
    P = np.stack([X + head_c[0], Y + head_c[1], Z + head_c[2]], axis=-1)
    head_mesh = ensure_outward(
        weld_and_smooth(grid_to_mesh(P, wrap_u=True, flip=True), tol=1e-5, taubin_iters=1),
        center=head_c
    )
    out.append((head_mesh, "skin", ["head"]))

    # Sculpted Neck (shorter, well-proportioned, blends into high turtleneck)
    neck_pts = [
        [0.0, LM["neck_base_y"] - 0.015, 0.004],
        [0.0, LM["chin_y"] - 0.005, 0.002],
        [0.0, LM["chin_y"] + 0.035, 0.002],
    ]
    out.append((sculpt_tube(neck_pts, [0.052, 0.047, 0.049], n_len=12, n_rad=20,
                            cap_start=False, cap_end=False, squash=(0.96, 1.04)),
                "skin", ["chest", "head"]))

    # Sculpted Ears + Dangling Gold Earrings
    for sx in (-1.0, 1.0):
        eu = np.linspace(0, math.pi, 14)
        ev = np.linspace(-1.0, 1.0, 12)
        EU, EV = np.meshgrid(eu, ev, indexing='ij')
        ear_x = sx * (0.086 + 0.015 * np.sin(EU) * (1.0 - 0.35 * EV ** 2))
        ear_y = LM["head_cy"] - 0.012 + 0.027 * EV - 0.004 * np.cos(EU)
        ear_z = 0.002 + 0.014 * np.cos(EU) + 0.008 * np.sin(EU)
        ear_x -= sx * 0.004 * gauss(EU, math.pi * 0.5, 0.45) * gauss(EV, 0.0, 0.45)
        EP = np.stack([ear_x, ear_y, ear_z], axis=-1)
        out.append((solidify_grid(EP, 0.0045, wrap_u=False, bevel=True, outward_ref=head_c), "skin", ["head"]))

        ec = np.array([sx * 0.094, LM["head_cy"] - 0.048, 0.003])
        ring = sculpt_lathe([(0.004, -0.002), (0.006, 0.0), (0.004, 0.002)], center=ec + [0, 0.010, 0], axis='z', n_seg=10)
        drop = sculpt_lathe([(0.0005, -0.013), (0.0068, -0.002), (0.0026, 0.008), (0.0005, 0.010)],
                            center=ec, axis='y', n_seg=6)
        out.append((merge_meshes([ring, drop]), "gold", ["head"]))

    # Crisp Anime Eyes (seated cleanly flush on sculpted eye sockets!)
    for sx in (-1.0, 1.0):
        ex = sx * 0.031
        ey = LM["head_cy"] - 0.006
        ez = -0.0985

        def eye_patch(w, h, z_off):
            nu_e, nv_e = 18, 12
            a = np.linspace(-1.0, 1.0, nu_e)
            b = np.linspace(-1.0, 1.0, nv_e)
            AA, BB = np.meshgrid(a, b, indexing='ij')
            almond = np.sqrt(np.clip(1.0 - AA ** 2, 0.0, 1.0))
            lx = AA * w
            ly = BB * h * (0.28 + 0.72 * almond)
            lz = (AA ** 2) * 0.0070 + (BB ** 2) * 0.0032 - z_off
            yaw = -sx * 0.28
            cy_, sy_ = math.cos(yaw), math.sin(yaw)
            wx = ex + lx * cy_ + lz * sy_
            wy = ey + ly
            wz = ez - lx * sy_ + lz * cy_
            m = grid_to_mesh(np.stack([wx, wy, wz], axis=-1), wrap_u=False, flip=False)
            # Ensure eye faces -Z (front)
            if float(np.mean(m.nrm[:, 2])) > 0.0:
                m.idx = m.idx[:, [0, 2, 1]].copy()
                m.nrm = compute_smooth_normals(m.pos, m.idx)
            return m

        out.append((eye_patch(0.0205, 0.0102, 0.0015), "eye_white", ["head"]))
        out.append((eye_patch(0.0112, 0.0094, 0.0032), "eye_violet", ["head"]))
        out.append((eye_patch(0.0048, 0.0048, 0.0045), "eye_dark", ["head"]))
        out.append((beveled_box((0.0044, 0.0038, 0.0022), bevel=0.001,
                                center=(ex + sx * 0.0032, ey + 0.0032, ez - 0.0058)),
                    "eye_white", ["head"]))

        # Crisp dark upper eyelash arch
        lash_pts = [
            [ex - sx * 0.020, ey - 0.001, ez + 0.0035],
            [ex - sx * 0.008, ey + 0.0095, ez - 0.0024],
            [ex + sx * 0.008, ey + 0.0102, ez - 0.0016],
            [ex + sx * 0.021, ey + 0.0038, ez + 0.0068],
        ]
        out.append((sculpt_tube(lash_pts, [0.0018, 0.0036, 0.0038, 0.0022], n_len=12, n_rad=8),
                    "eye_dark", ["head"]))
        low_pts = [
            [ex - sx * 0.014, ey - 0.0082, ez + 0.0025],
            [ex + sx * 0.002, ey - 0.0095, ez - 0.0005],
            [ex + sx * 0.016, ey - 0.0065, ez + 0.0045],
        ]
        out.append((sculpt_tube(low_pts, [0.0010, 0.0015, 0.0010], n_len=8, n_rad=6),
                    "eye_dark", ["head"]))

        # Expressive anime eyebrow
        brow_pts = [
            [ex - sx * 0.018, ey + 0.019, ez + 0.0005],
            [ex + sx * 0.000, ey + 0.022, ez - 0.0032],
            [ex + sx * 0.022, ey + 0.024, ez + 0.0055],
        ]
        out.append((sculpt_tube(brow_pts, [0.0022, 0.0028, 0.0013], n_len=10, n_rad=8),
                    "brow", ["head"]))

    # Signature White Nose-Bridge Bandage (hugging the sculpted nose bridge)
    bu = np.linspace(-0.22, 0.22, 16)
    bv = np.linspace(-0.0060, 0.0060, 6)
    BU, BV = np.meshgrid(bu, bv, indexing='ij')
    nb_z = -0.1075 - 0.0115 * gauss(BU, 0.0, 0.078) + 0.018 * (BU ** 2)
    nb_x = 0.072 * np.sin(BU)
    nb_y = LM["head_cy"] - 0.022 + BV
    BP = np.stack([nb_x, nb_y, nb_z], axis=-1)
    out.append((solidify_grid(BP, 0.0018, wrap_u=False, bevel=False, outward_ref=head_c), "bandage", ["head"]))

    return out


# =============================================================================
# 4. COHESIVE SCULPTED LAYERED ANIME HAIR (Broad Swept Sheets — No "Pineapple"!)
# =============================================================================
def build_anime_hair():
    """Cohesive, broad, layered sculpted anime hair matching chrom_3d_preview.png:
    - Full sculpted inner hair-volume dome (zero bald gaps!)
    - Broad overlapping swept bangs framing the eyes cleanly (eyes & nose visible!)
    - Swept layered crown volume (no sticking-up pineapple spikes!)
    - Crisp fanned spiky side & nape locks framing the cheeks and collar!
    """
    locks = []
    hc = np.array([0.0, LM["head_cy"] + 0.014, 0.004])

    # 1. Full Sculpted Hair Volume Dome (cohesive base mass)
    Nu, Nv = 40, 24
    u = np.linspace(-math.pi, math.pi, Nu, endpoint=False)
    v = np.linspace(-0.32, math.pi * 0.5, Nv)
    UU, VV = np.meshgrid(u, v, indexing='ij')
    # Lift hairline cleanly over the forehead/eyes so face is exposed!
    front_lift = 0.50 * np.power(np.clip(np.cos(UU), 0.0, 1.0), 1.6) * np.clip(1.0 - np.sin(VV), 0.0, 1.0)
    v_eff = np.clip(VV + front_lift, -0.32, math.pi * 0.5)
    # Sculpted slight wave fullness around crown & sides
    fluff = 1.0 + 0.04 * np.cos(UU * 5.0) * np.cos(v_eff)
    SX = 0.104 * fluff * np.cos(v_eff) * np.sin(UU)
    SY = hc[1] + 0.118 * np.sin(v_eff) + 0.008 * np.clip(np.sin(v_eff), 0.0, 1.0)
    SZ = hc[2] - 0.108 * fluff * np.cos(v_eff) * np.cos(UU) + 0.014 * np.clip(-np.cos(UU), 0.0, 1.0)
    dome = ensure_outward(
        weld_and_smooth(grid_to_mesh(np.stack([SX, SY, SZ], axis=-1), wrap_u=True, flip=True)),
        center=hc
    )
    locks.append(dome)

    def add_lock(pts_rel, w=0.040, t=0.016, roll=0.0, n_len=16, peak_t=0.26, root_scale=0.78):
        pts = [hc + np.asarray(p, dtype=np.float64) for p in pts_rel]
        locks.append(sculpt_hair_lock(pts, width=w, thick=t, n_len=n_len, roll=roll,
                                      peak_t=peak_t, root_scale=root_scale, head_center=hc))

    # --- Layer A: Swept Anime Bangs (Framing eyes cleanly, diagonal sweep from right-crown to left!) ---
    # Signature central swooping lock sweeping gently between the eyes (NOT covering both eyes!)
    add_lock([[0.025, 0.122, -0.020], [0.015, 0.085, -0.108], [0.002, 0.032, -0.116], [-0.006, -0.020, -0.108]],
             w=0.030, t=0.014, peak_t=0.22)
    # Right-of-center swept bang arching over right eyebrow
    add_lock([[0.045, 0.118, -0.015], [0.056, 0.082, -0.098], [0.068, 0.032, -0.100], [0.072, -0.022, -0.088]],
             w=0.036, t=0.015, peak_t=0.26)
    # Left-of-center swept bang arching over left eyebrow (iconic diagonal sweep!)
    add_lock([[0.005, 0.124, -0.020], [-0.032, 0.086, -0.106], [-0.064, 0.036, -0.102], [-0.082, -0.018, -0.086]],
             w=0.040, t=0.016, peak_t=0.26)
    # Outer left forehead sweep
    add_lock([[-0.025, 0.118, -0.015], [-0.068, 0.078, -0.088], [-0.098, 0.026, -0.080], [-0.108, -0.035, -0.060]],
             w=0.038, t=0.016, peak_t=0.26)
    # Outer right forehead sweep
    add_lock([[0.062, 0.110, -0.010], [0.088, 0.068, -0.078], [0.104, 0.016, -0.072], [0.106, -0.042, -0.054]],
             w=0.036, t=0.015, peak_t=0.26)
    # Upper layered forehead crest locks (giving rich 3D depth like chrom_3d_preview.png!)
    add_lock([[0.035, 0.132, 0.005], [-0.010, 0.112, -0.102], [-0.054, 0.068, -0.116], [-0.088, 0.022, -0.104]],
             w=0.042, t=0.017, peak_t=0.28)
    add_lock([[0.042, 0.130, 0.008], [0.074, 0.104, -0.084], [0.104, 0.056, -0.088], [0.118, 0.006, -0.072]],
             w=0.038, t=0.016, peak_t=0.28)
    # Cheek-framing side locks (tapered inward toward jaw)
    for sx in (-1.0, 1.0):
        add_lock([[sx * 0.086, 0.068, -0.005], [sx * 0.110, 0.012, -0.046], [sx * 0.106, -0.046, -0.052], [sx * 0.084, -0.092, -0.042]],
                 w=0.028, t=0.013, peak_t=0.24)
        add_lock([[sx * 0.094, 0.052, 0.020], [sx * 0.124, -0.002, -0.012], [sx * 0.128, -0.054, -0.018], [sx * 0.112, -0.096, -0.008]],
                 w=0.030, t=0.014, peak_t=0.24)

    # --- Layer B: Smooth Swept Crown Volume Sheets (NO sticking-up pineapple spikes!) ---
    crown_sheets = [
        # Broad overlapping sheets sweeping from right-crown smoothly across top & sides
        ([0.030, 0.125, 0.025], [-0.018, 0.146, -0.025], [-0.078, 0.122, -0.068], [-0.128, 0.070, -0.062], 0.046, 0.018),
        ([0.035, 0.126, 0.030], [ 0.012, 0.154, -0.010], [-0.042, 0.150, -0.065], [-0.095, 0.118, -0.088], 0.044, 0.017),
        ([0.032, 0.128, 0.028], [ 0.068, 0.144, -0.008], [ 0.112, 0.110, -0.045], [ 0.144, 0.056, -0.048], 0.044, 0.017),
        ([0.020, 0.128, 0.035], [-0.035, 0.144,  0.030], [-0.096, 0.114,  0.028], [-0.148, 0.058,  0.024], 0.046, 0.018),
        ([0.025, 0.128, 0.035], [ 0.074, 0.140,  0.032], [ 0.122, 0.104,  0.034], [ 0.152, 0.048,  0.030], 0.046, 0.018),
        ([0.015, 0.126, 0.045], [-0.018, 0.148,  0.078], [-0.054, 0.128,  0.118], [-0.084, 0.078,  0.142], 0.046, 0.018),
        ([0.020, 0.126, 0.045], [ 0.048, 0.146,  0.078], [ 0.086, 0.122,  0.116], [ 0.114, 0.072,  0.138], 0.046, 0.018),
        ([0.018, 0.124, 0.052], [ 0.012, 0.142,  0.098], [ 0.010, 0.112,  0.138], [ 0.008, 0.058,  0.156], 0.048, 0.018),
        # Two crisp signature anime crest flicks right at the top (matching chrom_clean.png!)
        ([0.025, 0.132, 0.015], [ 0.010, 0.168, -0.012], [-0.022, 0.184, -0.036], [-0.055, 0.172, -0.055], 0.034, 0.015),
        ([0.032, 0.132, 0.022], [ 0.055, 0.164,  0.005], [ 0.088, 0.168, -0.018], [ 0.118, 0.148, -0.032], 0.032, 0.014),
    ]
    for p0, p1, p2, p3, w, t in crown_sheets:
        add_lock([p0, p1, p2, p3], w=w, t=t, n_len=16, peak_t=0.28)

    # --- Layer C: Layered Side & Back Spiky Anime Fan (Broad cohesive overlapping tiers!) ---
    # Upper-back fanned tier (10 broad locks)
    for k in range(10):
        ang = -math.pi * 0.68 + k * (math.pi * 1.36 / 9.0)
        sa, ca = math.sin(ang), math.cos(ang)
        jit = 0.010 * math.sin(k * 2.1)
        add_lock([
            [0.068 * sa, 0.072 + jit, 0.070 * ca],
            [0.118 * sa, 0.052 + jit, 0.122 * ca],
            [0.154 * sa, 0.006,       0.152 * ca],
            [0.162 * sa, -0.044,      0.152 * ca],
        ], w=0.040, t=0.016, n_len=14, peak_t=0.26)

    # Mid-back flared spiky tier (10 locks sweeping smoothly outward behind ears & collar)
    for k in range(10):
        ang = -math.pi * 0.64 + k * (math.pi * 1.28 / 9.0) + 0.06
        sa, ca = math.sin(ang), math.cos(ang)
        fl = 1.0 + 0.10 * math.cos(k * 1.8)
        add_lock([
            [0.070 * sa, 0.028, 0.072 * ca],
            [0.120 * sa, -0.004, 0.122 * ca],
            [0.150 * sa * fl, -0.050, 0.144 * ca * fl],
            [0.158 * sa * fl, -0.092, 0.144 * ca * fl],
        ], w=0.038, t=0.015, n_len=14, peak_t=0.24)

    # Lower nape spikes (7 locks framing the back of the standing collar)
    for k in range(7):
        ang = -math.pi * 0.48 + k * (math.pi * 0.96 / 6.0)
        sa, ca = math.sin(ang), math.cos(ang)
        add_lock([
            [0.076 * sa, -0.018, 0.082 * ca],
            [0.106 * sa, -0.052, 0.110 * ca],
            [0.118 * sa, -0.088, 0.118 * ca],
            [0.112 * sa, -0.118, 0.110 * ca],
        ], w=0.032, t=0.013, n_len=12, peak_t=0.22)

    return [(merge_meshes(locks), "hair", ["head"])]


# =============================================================================
# 5. ANATOMICAL TORSO, INNER TURTLENECK & CHEST CHEVRON TRIM
# =============================================================================
def torso_surface_point(y, ang, expand=0.0):
    rows = [
        (0.840, 0.132, 0.092, 0.002, 2.3),
        (0.910, 0.144, 0.098, 0.003, 2.4),
        (1.005, 0.126, 0.088, 0.002, 2.3),
        (1.115, 0.142, 0.098, 0.000, 2.4),
        (1.235, 0.170, 0.110, -0.004, 2.5),
        (1.325, 0.180, 0.100, -0.002, 2.4),
        (1.378, 0.122, 0.076, 0.002, 2.2),
        (1.402, 0.060, 0.058, 0.003, 2.0),
        (1.452, 0.054, 0.052, 0.002, 2.0),  # snug turtleneck up to jaw!
    ]
    ys = [r[0] for r in rows]
    y_c = np.clip(y, ys[0], ys[-1])
    i = int(np.clip(np.searchsorted(ys, y_c) - 1, 0, len(rows) - 2))
    a, b = rows[i], rows[i + 1]
    t = (y_c - a[0]) / max(b[0] - a[0], 1e-6)
    t = t * t * (3.0 - 2.0 * t)
    hw = a[1] + (b[1] - a[1]) * t + expand
    hd = a[2] + (b[2] - a[2]) * t + expand
    zc = a[3] + (b[3] - a[3]) * t
    p = a[4] + (b[4] - a[4]) * t

    s = np.sin(ang)
    c = -np.cos(ang)
    x = hw * np.sign(s) * np.power(np.abs(s), 2.0 / p)
    z = zc + hd * np.sign(c) * np.power(np.abs(c), 2.0 / p)

    pec = (gauss(ang, 0.42, 0.28) + gauss(ang, -0.42, 0.28)) * gauss(y_c, 1.24, 0.055)
    sternum = gauss(ang, 0.0, 0.14) * gauss(y_c, 1.23, 0.055)
    z = z - 0.007 * pec + 0.003 * sternum
    spine_g = (gauss(ang, math.pi, 0.16) + gauss(ang, -math.pi, 0.16)) * gauss(y_c, 1.15, 0.14)
    z = z - 0.005 * spine_g
    return x, y_c, z


def build_torso_and_turtleneck():
    out = []
    Nu, Nv = 48, 36
    angs = np.linspace(-math.pi, math.pi, Nu, endpoint=False)
    ys = np.linspace(0.845, 1.452, Nv)
    P = np.zeros((Nu, Nv, 3), dtype=np.float64)
    for j, y in enumerate(ys):
        x, yc, z = torso_surface_point(y, angs, expand=0.0)
        P[:, j, 0] = x
        P[:, j, 1] = yc
        P[:, j, 2] = z
    torso_m = ensure_outward(weld_and_smooth(grid_to_mesh(P, wrap_u=True, flip=True)), center=(0, 1.15, 0))
    out.append((torso_m, "turtleneck", ["hips", "chest"]))

    def surface_ribbon(ang_y_pts, width=0.005, thick=0.0035, expand=0.0030):
        pts = []
        for ang, y in ang_y_pts:
            x, yc, z = torso_surface_point(y, np.array([ang]), expand=expand)
            pts.append([float(x[0]), float(yc), float(z[0])])
        return sculpt_tube(pts, width, n_len=16, n_rad=8, squash=(1.0, thick / max(width, 1e-4)))

    out.append((surface_ribbon([(-0.54, 1.365), (-0.36, 1.285), (0.0, 1.188), (0.36, 1.285), (0.54, 1.365)],
                               width=0.0055, expand=0.0085), "gold", ["chest"]))
    out.append((surface_ribbon([(-0.50, 1.225), (-0.19, 1.142)], width=0.0045, expand=0.0075), "cyan_glow", ["chest"]))
    out.append((surface_ribbon([(0.50, 1.225), (0.19, 1.142)], width=0.0045, expand=0.0075), "cyan_glow", ["chest"]))
    out.append((surface_ribbon([(-0.56, 1.110), (-0.10, 1.155), (0.42, 1.205)], width=0.0034, expand=0.0028), "gold", ["chest"]))
    out.append((surface_ribbon([(-0.48, 1.018), (0.02, 1.068), (0.46, 1.112)], width=0.0034, expand=0.0028), "gold", ["hips", "chest"]))

    return out


# =============================================================================
# 6. THICK LAYERED OPEN CYBER TRENCH COAT (Seamless Shoulders, Sharp Lapels, Rich Folds)
# =============================================================================
def build_cyber_trench_coat():
    out = []
    Nu, Nv = 60, 44
    vs = np.linspace(0.0, 1.0, Nv)
    ys = 0.305 + vs * (1.355 - 0.305)
    P = np.zeros((Nu, Nv, 3), dtype=np.float64)

    for j, (v, y) in enumerate(zip(vs, ys)):
        if y < LM["waist_y"]:
            t_low = (LM["waist_y"] - y) / (LM["waist_y"] - 0.305)
            open_ang = 0.44 + 0.56 * (t_low ** 0.90)
            flare = 0.018 + 0.250 * (t_low ** 1.35)
            hem_drop = 0.045 * (t_low ** 2.0)
        else:
            t_hi = (y - LM["waist_y"]) / (1.355 - LM["waist_y"])
            open_ang = 0.44 - 0.04 * math.sin(t_hi * math.pi)
            flare = 0.018 + 0.010 * t_hi
            hem_drop = 0.0

        max_phi = math.pi - open_ang
        phis = np.linspace(-max_phi, max_phi, Nu)
        angs = np.where(phis >= 0, math.pi - phis, -math.pi - phis)

        y_ref = max(y, 0.88)
        bx, _, bz = torso_surface_point(y_ref, angs, expand=0.014)

        rad = np.sqrt(bx * bx + bz * bz) + 1e-9
        rx_dir, rz_dir = bx / rad, bz / rad

        # Richer sculpted vertical drapery folds!
        t_fold = np.clip((LM["waist_y"] + 0.05 - y) / (LM["waist_y"] + 0.05 - 0.305), 0.0, 1.0)
        folds = (
            0.020 * np.cos(phis * 5.0)
            + 0.012 * np.sin(phis * 9.0 + 0.6)
            + 0.006 * np.cos(phis * 13.0)
        ) * (t_fold ** 1.35)

        fx = bx + rx_dir * (flare * 1.12 + folds)
        fz = bz + rz_dir * (flare * 0.82 + folds) + 0.050 * (t_fold ** 1.55) * np.clip(np.cos(phis), 0.0, 1.0)
        edge_prox = np.power(np.abs(phis) / max(max_phi, 1e-4), 4.0)
        fy = y - hem_drop * edge_prox

        P[:, j, 0] = fx
        P[:, j, 1] = fy
        P[:, j, 2] = fz

    coat_out, coat_in, coat_rim = solidify_grid(
        P, thickness=0.011, wrap_u=False, bevel=True, return_separate=True, outward_ref=(0, 0.85, 0)
    )
    coat_cands = ["hips", "chest", "thighL", "thighR"]
    out.append((coat_out, "coat_navy", coat_cands))
    out.append((coat_in, "coat_violet", coat_cands))
    out.append((coat_rim, "gold", coat_cands))

    # Crisp glowing cyan piping inset slightly along the front coat edges
    for edge_i in (0, Nu - 1):
        edge_pts = P[edge_i, 2:-2:2, :].copy()
        out_dir = edge_pts.copy()
        out_dir[:, 1] = 0.0
        out_dir /= np.maximum(np.linalg.norm(out_dir, axis=1, keepdims=True), 1e-9)
        edge_pts += out_dir * 0.0032
        out.append((sculpt_tube(edge_pts, 0.0030, n_len=28, n_rad=8), "cyan_glow", coat_cands))

    # --- Sharp Tailored Royal-Violet Notch Lapels (flat & crisp, NOT round sausages!) ---
    for sx in (-1.0, 1.0):
        lu, lv = 10, 18
        P_lap = np.zeros((lu, lv, 3), dtype=np.float64)
        for j, t in enumerate(np.linspace(0.0, 1.0, lv)):
            y = 1.070 + t * (1.365 - 1.070)
            # Crisp angular trench lapel silhouette: widens sharply to peak at t=0.78 then tapers to collar
            lw = (0.010 + 0.056 * (t / 0.78)) if t < 0.78 else (0.066 * (1.0 - 0.35 * ((t - 0.78) / 0.22)))
            ang0 = sx * (0.43 - 0.04 * t)
            for i, s in enumerate(np.linspace(0.0, 1.0, lu)):
                ang = ang0 + sx * s * (lw / 0.145)
                x, yc, z = torso_surface_point(y, np.array([ang]), expand=0.042 + 0.004 * s)
                P_lap[i, j] = [float(x[0]), float(yc), float(z[0])]
        if sx < 0:
            P_lap = P_lap[::-1]
        lap_m = solidify_grid(P_lap, thickness=0.006, wrap_u=False, bevel=True, outward_ref=(0, 1.22, 0))
        out.append((lap_m, "coat_violet", ["chest"]))

    # --- High Flared Standing V-Collar (Seamless seat onto shoulders!) ---
    Cu, Cv = 40, 16
    P_col = np.zeros((Cu, Cv, 3), dtype=np.float64)
    for j, t in enumerate(np.linspace(0.0, 1.0, Cv)):
        y = 1.338 + t * 0.132  # seats deeply into shoulder yoke, rises cleanly to jaw/ear!
        flare_c = 0.014 + 0.058 * (t ** 1.30)
        open_c = 0.44 + 0.18 * t
        max_phi = math.pi - open_c
        phis = np.linspace(-max_phi, max_phi, Cu)
        rx_c = 0.078 + flare_c * 1.15
        rz_c = 0.072 + flare_c * 0.92
        P_col[:, j, 0] = rx_c * np.sin(phis)
        P_col[:, j, 1] = y - 0.012 * (np.abs(phis) / max_phi) ** 2 * t
        P_col[:, j, 2] = 0.006 + rz_c * np.cos(phis)
    col_out, col_in, col_rim = solidify_grid(
        P_col, thickness=0.0085, wrap_u=False, bevel=True, return_separate=True, outward_ref=(0, 1.40, 0)
    )
    out.append((col_out, "coat_navy", ["chest", "head"]))
    out.append((col_in, "coat_violet", ["chest", "head"]))
    out.append((col_rim, "gold", ["chest", "head"]))

    # --- Seamless Tailored Shoulder Yoke Mantle (wraps smoothly over clavicles & deltoids!) ---
    for sx in (-1.0, 1.0):
        yu, yv = 16, 16
        P_y = np.zeros((yu, yv, 3), dtype=np.float64)
        for i, u_t in enumerate(np.linspace(0.0, 1.0, yu)):
            for j, v_t in enumerate(np.linspace(-1.0, 1.0, yv)):
                # Smooth rounded elliptical shoulder mantle hugging the deltoid
                v_taper = math.sqrt(max(0.15, 1.0 - 0.58 * (v_t ** 2)))
                x = sx * (0.072 + u_t * 0.140 * v_taper)
                y = 1.368 - 0.044 * (u_t ** 1.55) - 0.046 * (v_t ** 2) * (0.50 + 0.50 * u_t)
                z = 0.002 + v_t * (0.086 - 0.026 * u_t)
                P_y[i, j] = [x, y, z]
        if sx < 0:
            P_y = P_y[::-1]
        yoke_out, yoke_in, yoke_rim = solidify_grid(
            P_y, thickness=0.008, wrap_u=False, bevel=True, return_separate=True, outward_ref=(0, 1.24, 0)
        )
        out.append((merge_meshes([yoke_out, yoke_in]), "coat_navy", ["chest", "armR" if sx > 0 else "armL"]))
        out.append((yoke_rim, "gold", ["chest", "armR" if sx > 0 else "armL"]))

    return out


# =============================================================================
# 7. ARMS, 3/4 COAT SLEEVES, BUCKLE RINGS, UNDERSLEEVES & HEROIC FINGERLESS GLOVES
# =============================================================================
def build_arms_and_gloves():
    out = []
    for sx, sd in ((-1.0, "L"), (1.0, "R")):
        arm_b, fore_b, hand_b = "arm" + sd, "forearm" + sd, "hand" + sd
        sh = np.array([sx * LM["shoulder_x"], LM["shoulder_y"], -0.004])
        el = np.array([sx * LM["elbow_x"], LM["elbow_y"], 0.010])
        wr = np.array([sx * LM["wrist_x"], LM["wrist_y"], -0.012])

        cuff_pt = el + (wr - el) * 0.44
        slv_pts = [
            sh + np.array([-sx * 0.025, 0.012, 0.0]),
            sh + np.array([sx * 0.016, -0.022, 0.002]),
            sh + (el - sh) * 0.55 + np.array([sx * 0.005, 0.0, 0.005]),
            el + np.array([sx * 0.004, 0.005, 0.004]),
            cuff_pt,
        ]
        out.append((sculpt_tube(slv_pts, [0.064, 0.062, 0.055, 0.052, 0.054], n_len=24, n_rad=22,
                                cap_start=True, cap_end=False),
                    "coat_navy", ["chest", arm_b, fore_b]))

        d_fore = wr - el
        d_fore /= np.linalg.norm(d_fore)
        cuff_pts = [cuff_pt - d_fore * 0.036, cuff_pt - d_fore * 0.016, cuff_pt + d_fore * 0.008]
        out.append((sculpt_tube(cuff_pts, [0.057, 0.060, 0.057], n_len=10, n_rad=22),
                    "coat_violet", [fore_b]))
        for off in (-0.034, 0.005):
            out.append((sculpt_tube([cuff_pt + d_fore * (off - 0.004), cuff_pt + d_fore * (off + 0.004)],
                                    [0.0605, 0.0605], n_len=4, n_rad=22), "gold", [fore_b]))

        # Signature 2 Sculpted Buckle Strap Rings on LEFT Upper Sleeve
        if sx < 0:
            d_up = el - sh
            d_up /= np.linalg.norm(d_up)
            for frac in (0.34, 0.56):
                bp = sh + (el - sh) * frac
                out.append((sculpt_tube([bp - d_up * 0.009, bp + d_up * 0.009], [0.060, 0.060], n_len=5, n_rad=22),
                            "metal_dark", [arm_b]))
                clasp_c = bp + np.array([sx * 0.057, 0.0, -0.012])
                out.append((beveled_box((0.016, 0.022, 0.024), bevel=0.003, center=clasp_c), "silver", [arm_b]))
                out.append((beveled_box((0.018, 0.009, 0.009), bevel=0.002, center=clasp_c + [sx * 0.002, 0, 0]),
                            "cyan_glow", [arm_b]))

        fore_pts = [cuff_pt - d_fore * 0.015, cuff_pt + (wr - cuff_pt) * 0.45, wr + d_fore * 0.006]
        out.append((sculpt_tube(fore_pts, [0.042, 0.037, 0.032], n_len=14, n_rad=20),
                    "silver_light" if sx > 0 else "skin", [fore_b, hand_b]))

        # Wrist Cuff + Gold Trim
        out.append((sculpt_tube([wr - d_fore * 0.018, wr + d_fore * 0.012], [0.038, 0.038], n_len=6, n_rad=20),
                    "coat_navy", [fore_b, hand_b]))
        out.append((sculpt_tube([wr - d_fore * 0.020, wr - d_fore * 0.014], [0.0395, 0.0395], n_len=4, n_rad=20),
                    "gold", [fore_b, hand_b]))

        # Heroic Articulated Fingerless Gloves (+15% stronger hand read!)
        hc = wr + d_fore * 0.048
        out.append((beveled_box((0.042, 0.076, 0.070), bevel=0.012, center=hc, rot_xyz=(0.08, 0.0, sx * 0.22)),
                    "glove_dark", [hand_b]))
        out.append((beveled_box((0.016, 0.050, 0.054), bevel=0.004,
                                center=hc + np.array([sx * 0.018, 0.004, 0.0]), rot_xyz=(0.08, 0.0, sx * 0.22)),
                    "silver_light", [hand_b]))

        for fi, z_off in enumerate((-0.023, -0.008, 0.008, 0.022)):
            flen = (0.055, 0.062, 0.058, 0.048)[fi]
            f0 = hc + np.array([sx * 0.007, -0.030, z_off])
            f1 = f0 + np.array([sx * 0.003, -flen * 0.50, -0.004])
            f2 = f1 + np.array([-sx * 0.015, -flen * 0.45, -0.004])
            out.append((sculpt_tube([f0, f1], [0.0098, 0.0086], n_len=6, n_rad=10), "glove_dark", [hand_b, "fingers" + sd]))
            out.append((sculpt_tube([f1, f2], [0.0082, 0.0066], n_len=6, n_rad=10), "skin", [hand_b, "fingers" + sd]))

        t0 = hc + np.array([-sx * 0.006, -0.010, -0.032])
        t1 = t0 + np.array([-sx * 0.018, -0.024, -0.016])
        t2 = t1 + np.array([-sx * 0.007, -0.022, -0.006])
        out.append((sculpt_tube([t0, t1], [0.0108, 0.0092], n_len=6, n_rad=10), "glove_dark", [hand_b, "thumb" + sd]))
        out.append((sculpt_tube([t1, t2], [0.0088, 0.0070], n_len=6, n_rad=10), "skin", [hand_b, "thumb" + sd]))

    return out


# =============================================================================
# 8. SCULPTED WAIST BELT, CRISP METALLIC BUCKLES & LEFT-HIP CYBER POUCH
# =============================================================================
def build_belt_and_pouch():
    out = []
    Nu, Nv = 44, 8
    angs = np.linspace(-math.pi, math.pi, Nu, endpoint=False)
    P = np.zeros((Nu, Nv, 3), dtype=np.float64)
    for j, dv in enumerate(np.linspace(-0.026, 0.026, Nv)):
        y_ring = 0.985 + dv - 0.012 * np.sin(angs)
        x, yc, z = torso_surface_point(0.985, angs, expand=0.013)
        P[:, j, 0] = x
        P[:, j, 1] = y_ring
        P[:, j, 2] = z
    out.append((solidify_grid(P, thickness=0.009, wrap_u=True, bevel=True, outward_ref=(0, 0.985, 0)),
                "metal_dark", ["hips"]))

    # Crisp forward-popping Silver Rectangular Main Buckle
    bx, _, bz = torso_surface_point(0.985, np.array([0.14]), expand=0.023)
    out.append((beveled_box((0.060, 0.056, 0.020), bevel=0.004,
                            center=(float(bx[0]), 0.983, float(bz[0])), rot_xyz=(0, -0.14, 0)),
                "silver", ["hips"]))
    # Circular Glowing-Cyan Tech Buckle Node beside it
    nx, _, nz = torso_surface_point(0.985, np.array([-0.24]), expand=0.024)
    node_c = (float(nx[0]), 0.978, float(nz[0]))
    out.append((sculpt_lathe([(0.001, -0.009), (0.024, -0.009), (0.026, 0.0), (0.024, 0.009), (0.001, 0.009)],
                             center=node_c, axis='z', n_seg=20), "silver", ["hips"]))
    out.append((sculpt_lathe([(0.001, -0.011), (0.015, -0.011), (0.015, 0.011), (0.001, 0.011)],
                             center=node_c, axis='z', n_seg=18), "cyan_glow", ["hips"]))

    # Left-Hip Cyber Holster / Pouch + Curved Hanging Neon Loops
    pouch_c = np.array([-0.142, 0.805, -0.072])
    out.append((beveled_box((0.055, 0.148, 0.078), bevel=0.008, center=pouch_c, rot_xyz=(0.10, 0.38, 0.24)),
                "pouch_indigo", ["hips", "thighL"]))
    out.append((beveled_box((0.014, 0.058, 0.056), bevel=0.003,
                            center=pouch_c + [-0.024, 0.018, -0.012], rot_xyz=(0.10, 0.38, 0.24)),
                "cyan_glow", ["hips", "thighL"]))
    loop1 = [[-0.032, 0.970, -0.112], [-0.090, 0.910, -0.122], [-0.145, 0.905, -0.096], [-0.165, 0.955, -0.035]]
    loop2 = [[-0.028, 0.958, -0.110], [-0.094, 0.880, -0.124], [-0.155, 0.878, -0.094], [-0.168, 0.940, -0.025]]
    out.append((sculpt_tube(loop1, 0.0075, n_len=18, n_rad=10), "coat_navy", ["hips", "thighL"]))
    out.append((sculpt_tube(loop2, 0.0040, n_len=18, n_rad=8), "cyan_glow", ["hips", "thighL"]))

    return out


# =============================================================================
# 9. CONTOURED TECH-PANTS, FACETED KNEE ARMOR PLATES & SHIN STRAPS
# =============================================================================
def build_legs_and_armor():
    out = []
    # Smooth sculpted pelvis / hip pants (tapers cleanly into thighs with no flat bottom shelf!)
    Nu, Nv = 40, 18
    angs = np.linspace(-math.pi, math.pi, Nu, endpoint=False)
    P_pel = np.zeros((Nu, Nv, 3), dtype=np.float64)
    for j, v_t in enumerate(np.linspace(0.0, 1.0, Nv)):
        y_bot = 0.805 + 0.058 * (np.abs(np.sin(angs)) ** 1.4)
        y_ring = y_bot + v_t * (0.985 - y_bot)
        x, _, z = torso_surface_point(float(0.840 + v_t * (0.985 - 0.840)), angs, expand=0.005)
        t_low = np.clip(1.0 - v_t * 2.2, 0.0, 1.0)
        z = z * (1.0 - 0.30 * (t_low ** 1.5))
        P_pel[:, j] = np.stack([x, y_ring, z], axis=-1)
    pel_m = ensure_outward(weld_and_smooth(grid_to_mesh(P_pel, wrap_u=True, flip=True)), center=(0, 0.90, 0))
    out.append((pel_m, "pants", ["hips", "thighL", "thighR"]))

    for sx, sd in ((-1.0, "L"), (1.0, "R")):
        th_b, sh_b = "thigh" + sd, "shin" + sd
        stations = [
            (0.905, sx * 0.084,  0.002, 0.082, 0.086),
            (0.790, sx * 0.094, -0.004, 0.076, 0.080),
            (0.665, sx * 0.099, -0.006, 0.067, 0.071),
            (0.555, sx * 0.102, -0.002, 0.057, 0.059),
            (0.490, sx * 0.104, -0.004, 0.053, 0.056),
            (0.425, sx * 0.106,  0.002, 0.051, 0.055),
            (0.350, sx * 0.109,  0.009, 0.056, 0.061),  # sculpted calf muscle bulge!
            (0.260, sx * 0.112,  0.004, 0.047, 0.050),
            (0.185, sx * 0.114,  0.000, 0.042, 0.044),
            (0.135, sx * 0.114,  0.000, 0.040, 0.042),
        ]
        Nu_l, Nv_l = 32, 36
        angs_l = np.linspace(0, 2 * math.pi, Nu_l, endpoint=False)
        ys_s = [s[0] for s in stations][::-1]
        cxs = [s[1] for s in stations][::-1]
        czs = [s[2] for s in stations][::-1]
        rxs = [s[3] for s in stations][::-1]
        rzs = [s[4] for s in stations][::-1]

        ys_q = np.linspace(ys_s[0], ys_s[-1], Nv_l)
        P_leg = np.zeros((Nu_l, Nv_l, 3), dtype=np.float64)
        for j, y in enumerate(ys_q):
            cx = float(np.interp(y, ys_s, cxs))
            cz = float(np.interp(y, ys_s, czs))
            rx = float(np.interp(y, ys_s, rxs))
            rz = float(np.interp(y, ys_s, rzs))
            wrinkle = 1.0 + 0.028 * math.sin(y * 92.0) * (gauss(y, 0.54, 0.045) + gauss(y, 0.23, 0.045))
            P_leg[:, j, 0] = cx + rx * wrinkle * np.cos(angs_l)
            P_leg[:, j, 1] = y
            P_leg[:, j, 2] = cz + rz * wrinkle * np.sin(angs_l)
        leg_m = ensure_outward(weld_and_smooth(grid_to_mesh(P_leg, wrap_u=True, flip=False)),
                               center=(sx * 0.10, 0.50, 0.0))
        out.append((leg_m, "pants", ["hips", th_b, sh_b]))

        seam_pts = [
            [sx * 0.168, 0.80, -0.015],
            [sx * 0.165, 0.66, -0.020],
            [sx * 0.157, 0.52, -0.018],
            [sx * 0.164, 0.35, -0.008],
            [sx * 0.157, 0.22, -0.012],
        ]
        out.append((sculpt_tube(seam_pts, 0.0026, n_len=20, n_rad=6), "cyan_glow", [th_b, sh_b]))

        # Sculpted Faceted Metallic Silver Knee Armor Plate + Backing Pad
        kc = np.array([sx * LM["knee_x"], LM["knee_y"], -0.058])
        out.append((beveled_box((0.088, 0.106, 0.030), bevel=0.010, center=kc + [0, 0, 0.012]),
                    "metal_dark", [th_b, sh_b]))
        ku, kv = 12, 10
        P_kn = np.zeros((ku, kv, 3), dtype=np.float64)
        for i, u_t in enumerate(np.linspace(-1.0, 1.0, ku)):
            for j, v_t in enumerate(np.linspace(-1.0, 1.0, kv)):
                w_k = 0.044 * (1.0 - 0.24 * abs(v_t))
                x = kc[0] + u_t * w_k
                y = kc[1] + v_t * 0.050
                z = kc[2] - 0.013 * (1.0 - abs(u_t) ** 1.4) + 0.022 * (u_t ** 2) + 0.012 * (v_t ** 2)
                P_kn[i, j] = [x, y, z]
        out.append((solidify_grid(P_kn, thickness=0.007, wrap_u=False, bevel=True, outward_ref=(kc[0], kc[1], 0.0)),
                    "silver", [th_b, sh_b]))

        sc = np.array([sx * 0.108, 0.390, 0.004])
        out.append((sculpt_lathe([(0.057, -0.016), (0.061, -0.012), (0.061, 0.012), (0.057, 0.016)],
                                 center=sc, axis='y', n_seg=22), "metal_dark", [sh_b]))
        out.append((beveled_box((0.044, 0.032, 0.016), bevel=0.004, center=sc + [0, 0, -0.059]),
                    "silver", [sh_b]))

    return out


# =============================================================================
# 10. CHUNKY SCULPTED CYBER INLINE SKATES (Sleek Dark Boot + Crisp Thin Neon Trim!)
# =============================================================================
def build_inline_skates():
    out = []
    wheel_r = LM["wheel_r"]

    for sx, sd in ((-1.0, "L"), (1.0, "R")):
        sh_b, sk_b, toe_b = "shin" + sd, "shoe" + sd, "toe" + sd
        cx = sx * LM["ankle_x"]

        # Ergonomic High-Top Cyber Skate Boot Shell (fixed outward normals!)
        slices = [
            (0.082,  0.072, -0.174, 0.054),
            (0.100,  0.076, -0.184, 0.058),
            (0.122,  0.074, -0.178, 0.057),
            (0.146,  0.068, -0.144, 0.054),
            (0.172,  0.062, -0.092, 0.052),
            (0.200,  0.058, -0.066, 0.051),
            (0.228,  0.054, -0.056, 0.052),
        ]
        Nu_b, Nv_b = 32, 24
        angs = np.linspace(0, 2 * math.pi, Nu_b, endpoint=False)
        ys_s = [s[0] for s in slices]
        zbs = [s[1] for s in slices]
        zfs = [s[2] for s in slices]
        hws = [s[3] for s in slices]

        ys_q = np.linspace(ys_s[0], ys_s[-1], Nv_b)
        P_boot = np.zeros((Nu_b, Nv_b, 3), dtype=np.float64)
        for j, y in enumerate(ys_q):
            zb = float(np.interp(y, ys_s, zbs))
            zf = float(np.interp(y, ys_s, zfs))
            hw = float(np.interp(y, ys_s, hws))
            zc = 0.5 * (zb + zf)
            hz = 0.5 * (zb - zf)
            ca, sa = np.cos(angs), np.sin(angs)
            P_boot[:, j, 0] = cx + hw * np.sign(ca) * np.power(np.abs(ca), 0.78)
            P_boot[:, j, 1] = y
            P_boot[:, j, 2] = zc + hz * np.sign(sa) * np.power(np.abs(sa), 0.80)

        boot_m = ensure_outward(weld_and_smooth(grid_to_mesh(P_boot, wrap_u=True, flip=False)),
                                center=(cx, 0.145, -0.050))
        sole_cap = beveled_box((0.114, 0.022, 0.256), bevel=0.008, center=(cx, 0.090, -0.054))
        out.append((merge_meshes([boot_m, sole_cap]), "coat_navy", [sk_b, toe_b]))

        # Razor-sharp Cyan Sole Underglow Welt (stays strictly at sole level Y=0.080!)
        out.append((beveled_box((0.118, 0.008, 0.260), bevel=0.003, center=(cx, 0.080, -0.054)),
                    "cyan_glow", [sk_b, toe_b]))

        # 3 Tight Sculpted Buckle Straps hugging the vamp & ankle
        straps = [
            (0.132, -0.100, 0.057, 0.056, 0.26),
            (0.168, -0.030, 0.055, 0.064, 0.12),
            (0.208, -0.002, 0.055, 0.060, 0.02),
        ]
        for sy, sz, sw, sd_z, tilt in straps:
            out.append((beveled_box((sw * 2.02, 0.019, sd_z * 1.92), bevel=0.005,
                                    center=(cx, sy, sz), rot_xyz=(tilt, 0, 0)),
                        "metal_dark", [sh_b, sk_b]))
            out.append((beveled_box((0.015, 0.021, 0.026), bevel=0.003,
                                    center=(cx + sx * (sw + 0.003), sy, sz - 0.008), rot_xyz=(tilt, 0, 0)),
                        "silver", [sh_b, sk_b]))

        # Glowing cyan side emblem on heel
        out.append((beveled_box((0.007, 0.024, 0.024), bevel=0.004,
                                center=(cx + sx * 0.056, 0.132, 0.026)),
                    "cyan_glow", [sk_b]))

        # Sculpted Metallic Inline Frame Chassis + Sleek Front Neon Bumper
        for fx in (-0.026, 0.026):
            out.append((beveled_box((0.010, 0.044, 0.258), bevel=0.003, center=(cx + fx, 0.058, -0.050)),
                        "silver", [sk_b, toe_b]))
        out.append((beveled_box((0.058, 0.022, 0.032), bevel=0.006, center=(cx, 0.052, -0.184)),
                    "lavender_glow", [sk_b, toe_b]))
        out.append((beveled_box((0.062, 0.010, 0.036), bevel=0.003, center=(cx, 0.041, -0.184)),
                    "cyan_glow", [sk_b, toe_b]))

        # 4 Thick Rounded Inline Wheels with Glowing Cyan & Lavender Hubs at Y=0.000m!
        for wi, wz in enumerate((-0.156, -0.084, -0.012, 0.060)):
            wc = (cx, wheel_r, wz)
            tire_prof = [
                (0.018, -0.015), (0.030, -0.015), (0.035, -0.010),
                (wheel_r, 0.0),
                (0.035,  0.010), (0.030,  0.015), (0.018,  0.015),
            ]
            out.append((sculpt_lathe(tire_prof, center=wc, axis='x', n_seg=22), "tire_dark", [sk_b, toe_b]))
            hub_prof = [
                (0.001, -0.017), (0.018, -0.017), (0.020, -0.012),
                (0.020,  0.012), (0.018,  0.017), (0.001,  0.017),
            ]
            out.append((sculpt_lathe(hub_prof, center=wc, axis='x', n_seg=18),
                        "cyan_glow" if wi in (0, 2) else "lavender_glow", [sk_b, toe_b]))

    return out


# =============================================================================
# 11. CANONICAL 24-BONE SKELETON & SKINNED GLB EXPORT
# =============================================================================
def build_aligned_skeleton(glb):
    entry = rig_spec.char_entry("chrom")
    sk = rig_spec.skeleton(entry["proportions"])
    G_target = {b[0]: sk["G"][b[0]].copy() for b in sk["bones"]}
    overrides = {
        "hips":          [0.0, LM["hip_y"], 0.0],
        "chest":         [0.0, 1.03, 0.0],
        "head":          [0.0, LM["neck_base_y"], 0.0],
        "armL":          [-LM["shoulder_x"], LM["shoulder_y"], -0.004],
        "forearmL":      [-LM["elbow_x"],    LM["elbow_y"],     0.010],
        "handL":         [-LM["wrist_x"],    LM["wrist_y"],    -0.012],
        "forearmTwistL": [-(LM["elbow_x"] + LM["wrist_x"]) * 0.5, (LM["elbow_y"] + LM["wrist_y"]) * 0.5, 0.0],
        "fingersL":      [-LM["hand_x"],     LM["hand_y"],     -0.014],
        "thumbL":        [-(LM["hand_x"] - 0.018), LM["hand_y"] + 0.03, -0.045],
        "armR":          [ LM["shoulder_x"], LM["shoulder_y"], -0.004],
        "forearmR":      [ LM["elbow_x"],    LM["elbow_y"],     0.010],
        "handR":         [ LM["wrist_x"],    LM["wrist_y"],    -0.012],
        "forearmTwistR": [ (LM["elbow_x"] + LM["wrist_x"]) * 0.5, (LM["elbow_y"] + LM["wrist_y"]) * 0.5, 0.0],
        "fingersR":      [ LM["hand_x"],     LM["hand_y"],     -0.014],
        "thumbR":        [ (LM["hand_x"] - 0.018), LM["hand_y"] + 0.03, -0.045],
        "thighL":        [-LM["hip_x"],      LM["hip_y"],       0.0],
        "shinL":         [-LM["knee_x"],     LM["knee_y"],      0.0],
        "shoeL":         [-LM["ankle_x"],    LM["ankle_y"],     0.0],
        "toeL":          [-LM["ankle_x"],    0.040,            -0.145],
        "thighR":        [ LM["hip_x"],      LM["hip_y"],       0.0],
        "shinR":         [ LM["knee_x"],     LM["knee_y"],      0.0],
        "shoeR":         [ LM["ankle_x"],    LM["ankle_y"],     0.0],
        "toeR":          [ LM["ankle_x"],    0.040,            -0.145],
    }
    for name, p in overrides.items():
        G_target[name][:3, :3] = np.eye(3)
        G_target[name][:3, 3] = np.asarray(p, dtype=np.float64)

    node_idx, G_final = {}, {}
    for name, parent, _, _ in sk["bones"]:
        lt = G_target[name][:3, 3] if parent is None else G_target[name][:3, 3] - G_target[parent][:3, 3]
        node_idx[name] = glb.node(name, lt, (0, 0, 0, 1),
                                  parent=None if parent is None else node_idx[parent],
                                  extras={"bone": True})
        G_final[name] = G_target[name].copy()

    for so_name, so_par, so_t, so_r in rig_spec.sockets(sk):
        if so_par in node_idx:
            node_idx[so_name] = glb.node(so_name, so_t, so_r, parent=node_idx[so_par], extras={"socket": True})

    joint_names = [b[0] for b in sk["bones"]]
    ibms = [np.linalg.inv(G_final[n]) for n in joint_names]
    return node_idx, joint_names, ibms, G_final


def build_chrom_proto():
    glb = GLB("chrom_sculpt_proto", extras={
        "character": "chrom",
        "style": "sculpted_anime_proto_v2",
        "benchmark": "meshy/outputs/chrom_3d_preview.png + meshy/inputs/chrom_clean.png",
        "coordinateSystem": "Y-up, -Z forward, meters",
    })

    # Balanced cel-shaded / stylized PBR Chrom palette (lifted dark navies so folds read cleanly!)
    mats = {
        "skin":          glb.material("mat_skin",          "#F4D7C5", metal=0.00, rough=0.60),
        "hair":          glb.material("mat_hair",          "#EBF0FA", metal=0.03, rough=0.45),
        "brow":          glb.material("mat_brow",          "#505870", metal=0.00, rough=0.65),
        "eye_white":     glb.material("mat_eye_white",     "#FAFCFF", metal=0.00, rough=0.32),
        "eye_violet":    glb.material("mat_eye_violet",    "#7A5CFF", metal=0.05, rough=0.32, emissive="#5838E0", strength=0.45),
        "eye_dark":      glb.material("mat_eye_dark",      "#141624", metal=0.00, rough=0.35),
        "bandage":       glb.material("mat_bandage",       "#F2F4F8", metal=0.00, rough=0.72),
        "turtleneck":    glb.material("mat_turtleneck",    "#1E243B", metal=0.04, rough=0.58),
        "coat_navy":     glb.material("mat_coat_navy",     "#222B48", metal=0.06, rough=0.52),
        "coat_violet":   glb.material("mat_coat_violet",   "#6A44C6", metal=0.05, rough=0.48),
        "pants":         glb.material("mat_pants",         "#1F263F", metal=0.05, rough=0.55),
        "pouch_indigo":  glb.material("mat_pouch_indigo",  "#3042B2", metal=0.10, rough=0.46),
        "glove_dark":    glb.material("mat_glove_dark",    "#222842", metal=0.08, rough=0.52),
        "metal_dark":    glb.material("mat_metal_dark",    "#323B56", metal=0.42, rough=0.38),
        "silver":        glb.material("mat_silver",        "#D2DCEF", metal=0.74, rough=0.25),
        "silver_light":  glb.material("mat_silver_light",  "#DDE5F2", metal=0.25, rough=0.40),
        "gold":          glb.material("mat_gold",          "#E2BC5E", metal=0.68, rough=0.28),
        "tire_dark":     glb.material("mat_tire_dark",     "#22283A", metal=0.05, rough=0.62),
        "cyan_glow":     glb.material("mat_cyan_glow",     "#1CE0FF", metal=0.10, rough=0.25, emissive="#14D4FF", strength=1.05),
        "lavender_glow": glb.material("mat_lavender_glow", "#9C7AFF", metal=0.10, rough=0.25, emissive="#825CFF", strength=0.95),
    }

    parts = []
    parts.extend(build_anime_head())
    parts.extend(build_anime_hair())
    parts.extend(build_torso_and_turtleneck())
    parts.extend(build_cyber_trench_coat())
    parts.extend(build_arms_and_gloves())
    parts.extend(build_belt_and_pouch())
    parts.extend(build_legs_and_armor())
    parts.extend(build_inline_skates())

    all_y = np.concatenate([m.pos[:, 1] for m, _, _ in parts])
    min_y, max_y = float(all_y.min()), float(all_y.max())
    raw_h = max_y - min_y
    scale = 1.750 / raw_h
    print(f"Raw bounds Y: [{min_y:.4f}, {max_y:.4f}] (height={raw_h:.4f}m) -> scale={scale:.5f}")
    for m, _, _ in parts:
        m.pos[:, 1] -= min_y
        m.pos *= scale
        m.nrm = compute_smooth_normals(m.pos, m.idx)

    node_idx, joint_names, ibms, G_final = build_aligned_skeleton(glb)
    joint_lut = {n: i for i, n in enumerate(joint_names)}
    segs = rig_spec.segments(G_final, joint_names)

    skinned_parts = []
    for m, mat_key, cands in parts:
        J, W = rig_spec.weights_for(m.pos, cands, segs, joint_lut, power=5.0)
        m.joints = J
        m.weights = W
        skinned_parts.append((m, mats[mat_key]))

    mesh_id = glb.add_mesh("chrom_sculpt_mesh", skinned_parts, skinned=True)
    skin_id = glb.add_skin("chrom_skeleton", [node_idx[n] for n in joint_names], ibms, node_idx["root"])
    glb.node("chrom_mesh_node", mesh=mesh_id, skin=skin_id)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    size_bytes = glb.write(OUT_PATH)
    total_verts = sum(len(m.pos) for m, _, _ in parts)
    total_tris = glb.tri_count()
    print(f"Wrote {OUT_PATH}: {total_tris:,} tris, {total_verts:,} verts, {len(glb.materials)} mats, {size_bytes/1024:.1f} KB")


if __name__ == "__main__":
    build_chrom_proto()
