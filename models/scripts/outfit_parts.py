"""outfit_parts.py - garments & accessories: coats, poncho, cape, skirt, hoods,
puffer rings, vest studs, chains, knee guards, cargo straps, cuffs, decals and
police kit. Cloth panels follow the spec's secondary chains for skinning.
"""
import numpy as np
from mesh_prims import (spline, Mesh, V, T, S, Rx, Ry, Rz, tube, sphere, rounded_box, torus, extrude, cylinder,
                        _grid_idx, _normalize)


def _sclip(v, e=0.12):
    """Smooth max(v, 0) - avoids creases in hem curves."""
    return (v + np.sqrt(v * v + e * e)) / 2 - e / 2


def ring_shell(rows, th0, th1, nth=24, sub=3, center=(0, 0, 0), drop=None, rmod=None):
    """Elliptical open surface through rows [(y, rx, rz)] (top->bottom). theta=0 is +Z (back).
    drop(theta)->extra y offset applied progressively towards the last row; rmod(theta)->radius mult."""
    R = np.asarray(rows, float)
    tt = np.linspace(0, 1, (len(R) - 1) * sub + 1)
    if len(R) >= 3:
        Rs = np.array(spline(R, len(tt)))      # Catmull-Rom through the rows: no kinks between bands
        ys, rx, rz = Rs[:, 0], Rs[:, 1], Rs[:, 2]
    else:
        ys = np.interp(tt, np.linspace(0, 1, len(R)), R[:, 0])
        rx = np.interp(tt, np.linspace(0, 1, len(R)), R[:, 1])
        rz = np.interp(tt, np.linspace(0, 1, len(R)), R[:, 2])
    th = np.linspace(th0, th1, nth + 1)
    TT, TH = np.meshgrid(tt, th, indexing='ij')
    Y = ys[:, None] + (drop(TH) * TT if drop else np.zeros_like(TH))
    m_ = rmod(TH) ** TT if rmod else 1.0
    X = rx[:, None] * np.sin(TH) * m_
    Z = rz[:, None] * np.cos(TH) * m_
    pos = np.stack([X, Y, Z], -1).reshape(-1, 3) + center
    uv = np.stack([(TH - th0) / (th1 - th0), TT], -1).reshape(-1, 2)
    m = Mesh(pos, _grid_idx(len(tt), nth + 1), uv)
    ref = np.stack([np.sin(TH), np.zeros_like(TH), np.cos(TH)], -1).reshape(-1, 3)
    return m.orient(ref=ref).smooth()


def _rows(c, spec, bulk=1.0):
    """spec rows in hips-relative metres: (y, extra_x, extra_z) added to torso dims."""
    out = []
    for y, ex, ez in spec:
        hw, hd = c.torso_dims(min(max(y, -0.10), 0.585), bulk)
        out.append((c.hy(y), hw + ex * c.s, hd + ez * c.s))
    return out


def _knee_y(c):
    return (c.J('shinL')[1] - c.J('hips')[1]) / c.s


def coat(c, key, lining=None, gap=0.32, collar=None, trim=None, circuit=None, length=1.0):
    ky = _knee_y(c) * length
    spec = [(0.47, 0.035, 0.03), (0.30, 0.04, 0.035), (0.10, 0.05, 0.04), (-0.05, 0.06, 0.05),
            (ky * 0.5, 0.10, 0.09), (ky - 0.04, 0.15, 0.13)]
    rows = _rows(c, spec, c.cfg.get('torso_bulk', 1.0))
    cands = ['chest', 'hips'] + c.chain_names('coatBackL', 'coatBackR', 'coatFrontL', 'coatFrontR', 'coatCollar')
    th0, th1 = -np.pi + gap, np.pi - gap
    c.add(ring_shell(rows, th0, th1, c.n(40), 4), key, cands)
    if lining:
        rows_in = [(y, rx * 0.975, rz * 0.97) for y, rx, rz in rows]
        c.add(ring_shell(rows_in, th0, th1, c.n(40), 4), lining, cands)
    if collar:
        cy = c.hy(0.50)
        crow = [(cy + 0.16 * c.s, 0.085 * c.s, 0.085 * c.s), (cy, 0.11 * c.s, 0.095 * c.s)]
        c.add(ring_shell(crow, -np.pi + 0.5, np.pi - 0.5, c.n(26), 3), collar, ['chest', 'head'] +
              c.chain_names('coatCollar'))
    big = [(y, rx * 1.012, rz * 1.012) for y, rx, rz in rows]
    if trim:
        for a in (th0, th1 - 0.07):
            c.add(ring_shell(big, a, a + 0.07, 2, 3), trim, cands)
    if circuit:
        for a in (-2.2, -1.2, -0.35, 0.35, 1.2, 2.2):
            c.add(ring_shell(big[1:], a, a + 0.035, 1, 3), circuit, cands)
        for i in (2, 4):
            seg = [(big[i][0] + 0.008 * c.s, big[i][1], big[i][2]), (big[i][0] - 0.008 * c.s, big[i][1], big[i][2])]
            c.add(ring_shell(seg, th0 + 0.3, th1 - 0.3, c.n(24), 1), circuit, cands)


def coat_tails(c, key, edge1=None, edge2=None):
    ky = _knee_y(c)
    rows = _rows(c, [(0.06, 0.03, 0.03), (-0.1, 0.05, 0.06), (ky * 0.6, 0.08, 0.1), (ky + 0.02, 0.1, 0.13)])
    cands = ['hips', 'chest'] + c.chain_names('coatTailL', 'coatTailR')
    for a0, a1 in ((-0.85, -0.08), (0.08, 0.85)):
        c.add(ring_shell(rows, a0, a1, c.n(8), 3), key, cands)
        big = [(y, rx * 1.01, rz * 1.01) for y, rx, rz in rows]
        if edge1:
            c.add(ring_shell(big, a0, a0 + 0.1, 2, 3), edge1, cands)
        if edge2:
            c.add(ring_shell(big, a1 - 0.1, a1, 2, 3), edge2, cands)


def poncho(c, key, glow=None):
    spec = [(0.56, 0.03, 0.03), (0.47, 0.11, 0.08), (0.36, 0.13, 0.10), (0.15, 0.13, 0.10), (0.0, 0.12, 0.1)]
    rows = _rows(c, spec)
    drop = lambda th: -0.22 * c.s * _sclip(-np.sin(th)) + 0.06 * c.s * _sclip(np.sin(th))
    cands = ['chest', 'hips'] + c.chain_names('ponchoFront', 'ponchoBack', 'ponchoL', 'ponchoR')
    c.add(ring_shell(rows, -np.pi, np.pi, c.n(44), 4, drop=drop), key, cands)
    if glow:
        p, _ = c.torso_point(0.30, 0.0, out=0.13 * c.s)
        for a in (np.pi / 4, -np.pi / 4):
            bar = rounded_box(V(0.018, 0.12, 0.008) * c.s, 0.004 * c.s)
            c.add(bar.xf(T(*p) @ Rz(a)), glow, cands)
        q, _ = c.torso_point(0.22, np.pi * 0.75, out=0.145 * c.s)
        c.add(rounded_box(V(0.06, 0.012, 0.012) * c.s, 0.004 * c.s, center=q), glow, cands)


def cape(c, key, scarf=None):
    ky = _knee_y(c)
    rows = _rows(c, [(0.47, 0.03, 0.04), (0.3, 0.06, 0.07), (0.0, 0.1, 0.1), (ky, 0.14, 0.16)])
    drop = lambda th: -0.035 * c.s * (1 - np.cos(th * 9.0)) * (0.7 + 0.3 * np.cos(th))
    cands = ['chest', 'hips'] + c.chain_names('capeL', 'capeC', 'capeR')
    c.add(ring_shell(rows, -1.25, 1.25, c.n(48), 4, drop=drop), key, cands)
    if scarf:
        y = c.hy(0.53)
        c.add(torus(1.0, 0.35, c.n(18), 8).xf(T(0, y, 0.005 * c.s) @ S(0.11 * c.s, 0.11 * c.s, 0.1 * c.s)),
              scarf, ['chest', 'head'])
        if c.has('scarfTail'):
            P = c.chain_pts('scarfTail')
            c.add(tube(P, np.linspace(0.035, 0.012, len(P)) * c.s, 8, flat=0.35), scarf,
                  ['chest'] + c.chain_names('scarfTail'))


def skirt(c, key):
    rows = _rows(c, [(0.02, 0.012, 0.012), (-0.10, 0.04, 0.05), (-0.22, 0.09, 0.1)])
    rmod = lambda th: 1.0 + 0.06 * np.sign(np.sin(th * 12))
    cands = ['hips', 'thighL', 'thighR'] + c.chain_names('skirtF', 'skirtFL', 'skirtBL', 'skirtB', 'skirtBR', 'skirtFR')
    c.add(ring_shell(rows, -np.pi, np.pi, c.n(56), 4, rmod=rmod), key, cands)


def hood_back(c, key):
    if c.has('hood'):
        P = c.chain_pts('hood')
        ctr = P[0] + V(0, -0.05, -0.02) * c.s
        c.add(sphere(1.0, c.n(12), c.n(8), center=ctr, scale=V(0.12, 0.08, 0.05) * c.s), key,
              ['chest'] + c.chain_names('hood'))
    else:
        p, _ = c.torso_point(0.5, np.pi, out=0.02 * c.s)
        c.add(sphere(1.0, 10, 8, center=p, scale=V(0.12, 0.06, 0.05) * c.s), key, ['chest'])


def rings(c, key, ys, bulk, out=0.012):
    for y in ys:
        hw, hd = c.torso_dims(y, bulk)
        c.add(torus(1.0, 0.03, c.n(22), 6).xf(T(0, c.hy(y), 0) @ S(hw + out * c.s, 0.9 * c.s, hd + out * c.s)),
              key, ['hips', 'chest'])


def studs(c, key, bulk=1.0):
    for y in (0.44, 0.38, 0.32):
        for a in (-0.35, -0.2, 0.2, 0.35, np.pi * 0.7, -np.pi * 0.7):
            p, _ = c.torso_point(y, a, bulk, out=0.004 * c.s)
            c.add(sphere(0.008 * c.s, 6, 4, center=p), key, ['chest'])


def lines(c, key, pts_list, w=0.008, bulk=1.0):
    """Glowing seams/veins: list of [(y, ang), ...] polylines on the torso surface."""
    for pl in pts_list:
        P = [c.torso_point(y, a, bulk, out=0.004 * c.s)[0] for y, a in pl]
        c.add(tube(P, w * c.s, 5, caps=True, flat=0.4), key, ['chest', 'hips'])


def leg_straps(c, key, ts=(0.25, 0.42, 0.78), pockets=None):
    bulk = c.cfg.get('leg_bulk', 1.0)
    for side in 'LR':
        a, b, d = c.J('thigh' + side) + V(0, 0.06 * c.s, 0), c.J('shin' + side), c.J('shoe' + side)
        for t in ts:
            p = a + (b - a) * (t / 0.5) if t <= 0.5 else b + (d - b) * ((t - 0.5) / 0.5)
            r = (0.088 - 0.03 * t / 0.5 if t < 0.5 else 0.057 - 0.017 * (t - 0.5) / 0.5) * c.s * bulk
            c.add(torus(r + 0.006 * c.s, 0.009 * c.s, c.n(16), 6).xf(T(*p)), key,
                  ['thigh' + side, 'shin' + side])
        if pockets:
            sg = -1 if side == 'L' else 1
            p = a + (b - a) * 0.55 + V(sg * (0.085 * c.s * bulk), 0, 0)
            c.add(rounded_box(V(0.035, 0.11, 0.1) * c.s, 0.012 * c.s, center=p), pockets, ['thigh' + side])


def cargo_straps(c, key):
    for p in ('strapL', 'strapR'):
        if c.has(p):
            P = c.chain_pts(p)
            c.add(tube(P, 0.012 * c.s, 6, flat=0.35), key, ['hips'] + c.chain_names(p))


def knee_guards(c, key):
    for side in 'LR':
        p = c.J('shin' + side) + V(0, -0.02, -0.06 * c.cfg.get('leg_bulk', 1.0)) * c.s
        c.add(sphere(1.0, 16, 12, center=p, scale=V(0.058, 0.068, 0.03) * c.s), key, ['shin' + side, 'thigh' + side])


def wrist_band(c, key, side, w=0.02, out=0.006, t=0.92):
    f, h = c.J('forearm' + side), c.J('hand' + side)
    p = f + (h - f) * t
    from mesh_prims import align_y
    r = 0.034 * c.s * c.cfg.get('arm_bulk', 1.0) + out * c.s
    c.add(cylinder(r, r, w * c.s, c.n(14)).xf(T(*p) @ align_y(h - f) @ T(0, -w * c.s / 2, 0)), key,
          ['forearm' + side, 'hand' + side])


def chest_decal(c, key, poly, y=0.32, ang=0.0, size=0.1, bulk=1.0):
    p, d = c.torso_point(y, ang, bulk, out=0.003 * c.s)
    m = extrude(np.asarray(poly, float) * size * c.s, 0.004 * c.s)
    c.add(m.xf(T(*p) @ Ry(np.arctan2(-d[0], -d[2])) @ Rx(-np.pi / 2) @ S(-1, 1, 1)), key, ['chest'])


def necklace(c, key, pendant=None):
    y = c.hy(0.5)
    c.add(torus(1.0, 0.06, c.n(22), 6, np.pi * 0.55, np.pi * 1.45).xf(T(0, y, 0) @ S(0.12 * c.s, 0.12 * c.s, 0.105 * c.s)
                                                                     @ Rx(-0.35)), key, ['chest'])
    if pendant:
        p, _ = c.torso_point(0.40, 0.0, out=0.01 * c.s)
        c.add(rounded_box(V(0.03, 0.04, 0.008) * c.s, 0.004 * c.s, center=p), pendant, ['chest'])


def wallet_chains(c, key):
    for p in ('chainL', 'chainR'):
        if c.has(p):
            P = c.chain_pts(p)
            c.add(tube(P, 0.006 * c.s, 5), key, ['hips'] + c.chain_names(p))


def belt(c, key, buckle=None, buckle_poly=None):
    hw, hd = c.torso_dims(0.03)
    c.add(torus(1.0, 0.25, c.n(28), 6).xf(T(0, c.hy(0.03), 0) @ S(hw + 0.006 * c.s, 0.06 * c.s, hd + 0.006 * c.s)),
          key, ['hips'])
    if buckle:
        chest_decal(c, buckle, buckle_poly, y=0.03, size=0.035)


def star(n=5, r0=1.0, r1=0.42):
    a = np.linspace(0, 2 * np.pi, 2 * n, endpoint=False) + np.pi / 2
    r = np.where(np.arange(2 * n) % 2 == 0, r0, r1)
    return np.stack([r * np.cos(a), r * np.sin(a)], 1)


BOLT = np.array([(0.15, 1.0), (-0.35, 0.05), (0.02, 0.05), (-0.2, -1.0), (0.38, 0.12), (0.02, 0.12)])
SMILEY = np.stack([np.cos(np.linspace(0, 6.283, 12, endpoint=False)), np.sin(np.linspace(0, 6.283, 12, endpoint=False))], 1)
