"""body_parts.py - anatomy for rig-ready CyberSkate riders (torso, limbs, hands,
footwear, head & face). Geometry is built in bind space (A-pose, facing -Z) on the
joint positions from rig_spec.skeleton(), so every vertex sits on its bone.
"""
import numpy as np
import rig_spec
from mesh_prims import (Mesh, V, T, S, merge, tube, sphere, rounded_box, loft, superellipse,
                        cone, align_y, Rx)

# hips-relative torso profile (metres @1.75 m): y, half-width, half-depth, width-driver
TORSO = [(-0.10, 0.150, 0.100, 'hip'), (-0.02, 0.165, 0.108, 'hip'), (0.08, 0.150, 0.098, 'mid'),
         (0.18, 0.150, 0.100, 'mid'), (0.30, 0.172, 0.112, 'sh'), (0.40, 0.200, 0.108, 'sh'),
         (0.46, 0.196, 0.098, 'sh'), (0.52, 0.115, 0.074, 'sh'), (0.585, 0.052, 0.048, 'neck')]


class Ctx:
    """Collects (mesh, material_key, weight_candidates) for one character."""

    def __init__(self, sk, chain_list, cfg, quality=1.0):
        self.sk, self.chains, self.cfg, self.q = sk, chain_list, cfg, quality
        self.s, self.hs = sk['s'], sk['hs']
        self.k = self.s * self.hs
        self.p = sk['props']
        self.parts = []
        self.prefixes = {c[4] for c in chain_list}
        self.hc = self.J('head') + V(0, 0.17, -0.005) * self.k
        self.hr = V(0.092, 0.118, 0.102) * self.k

    def J(self, n):
        return rig_spec.pos(self.sk, n)

    def add(self, mesh, key, cands):
        if mesh is not None:
            self.parts.append((mesh, key, list(cands)))

    def n(self, x):
        return max(5, int(round(x * self.q)))

    def hy(self, y):
        return self.J('hips')[1] + y * self.s

    def has(self, prefix):
        return prefix in self.prefixes

    def chain_pts(self, prefix, extra=1):
        return rig_spec.chain_points(self.chains, prefix, extra)

    def chain_names(self, *prefixes):
        return [c[0] for c in self.chains if c[4] in prefixes]

    def torso_dims(self, y, bulk=1.0):
        ys = [r[0] for r in TORSO]
        i = int(np.clip(np.searchsorted(ys, y) - 1, 0, len(TORSO) - 2))
        a, b = TORSO[i], TORSO[i + 1]
        f = float(np.clip((y - a[0]) / (b[0] - a[0]), 0, 1))
        drv = {'hip': self.p['hipWidth'], 'mid': 0.5 * (self.p['hipWidth'] + self.p['shoulderWidth']),
               'sh': self.p['shoulderWidth'], 'neck': 1.0}
        wa, wb = a[1] * drv[a[3]], b[1] * drv[b[3]]
        hw = (wa + (wb - wa) * f) * self.s
        hd = (a[2] + (b[2] - a[2]) * f) * self.s
        bk = bulk if y < 0.53 else 1.0 + (bulk - 1.0) * 0.4
        return hw * bk, hd * bk

    def torso_point(self, y, ang, bulk=1.0, out=0.0):
        """Point on torso surface at hips-relative y; ang=0 front(-Z), +pi/2 right(+X)."""
        hw, hd = self.torso_dims(y, bulk)
        c, s_ = -np.cos(ang), np.sin(ang)
        n = 2.5
        x = hw * np.sign(s_) * abs(s_) ** (2 / n)
        z = hd * np.sign(c) * abs(c) ** (2 / n)
        d = V(x, 0, z); d = d / max(np.linalg.norm(d), 1e-9)
        return V(x, self.hy(y), z) + d * out, d


def torso(c):
    cfg = c.cfg
    bands = cfg.get('torso_bands', [(-0.10, 0.05, 'pants'), (0.05, 0.585, 'top')])
    bulk = cfg.get('torso_bulk', 1.0)
    ys_all = [r[0] for r in TORSO]
    N = c.n(22)
    for bi, (y0, y1, key) in enumerate(bands):
        ys = sorted(set([y0, y1] + [y for y in ys_all if y0 < y < y1] + list(np.linspace(y0, y1, 3))))
        secs = [superellipse(*c.torso_dims(y, bulk), n=2.5, N=N, y=c.hy(y)) for y in ys]
        m = loft(secs, caps=True)
        cands = ['hips', 'chest', 'thighL', 'thighR'] if y0 < 0.1 else ['hips', 'chest', 'armL', 'armR', 'head']
        c.add(m, key, cands)


def shoulders(c, key, bulk=1.0):
    for side, sg in (('L', -1), ('R', 1)):
        a = c.J('arm' + side)
        start = V(sg * 0.15 * c.s * c.p['shoulderWidth'], a[1] + 0.005 * c.s, a[2])
        c.add(tube([start, a], [0.068 * c.s * bulk, 0.066 * c.s * bulk], c.n(12)), key, ['chest', 'arm' + side])
        c.add(sphere(0.066 * c.s * bulk, c.n(12), c.n(8), center=a), key, ['chest', 'arm' + side, 'forearm' + side])


def _polyline(P, ts):
    """Sample a 3-point limb (0..0.5..1) at params ts."""
    out = []
    for t in ts:
        if t <= 0.5:
            out.append(P[0] + (P[1] - P[0]) * (t / 0.5))
        else:
            out.append(P[1] + (P[2] - P[1]) * ((t - 0.5) / 0.5))
    return np.array(out)


def _limb(c, P, rad_fn, bands, cands, seg=12):
    for t0, t1, key in bands:
        ts = np.linspace(t0, t1, max(3, int((t1 - t0) * 10) + 2))
        c.add(tube(_polyline(P, ts), [rad_fn(t) for t in ts], c.n(seg)), key, cands)


def arms(c):
    cfg = c.cfg
    bulk = cfg.get('arm_bulk', 1.0)
    bands = cfg.get('arm_bands', [(0.0, 0.5, 'top'), (0.5, 1.0, 'top')])
    rad = lambda t: c.s * bulk * (0.052 - 0.02 * t if t < 0.5 else 0.042 - 0.018 * (t - 0.5) / 0.5) \
        * (1 + cfg.get('cuff_flare', 0.0) * max(0, t - 0.85) / 0.15)
    shoulders(c, bands[0][2], bulk)
    for side in 'LR':
        P = [c.J('arm' + side), c.J('forearm' + side), c.J('hand' + side)]
        _limb(c, P, rad, bands, ['chest', 'arm' + side, 'forearm' + side, 'hand' + side])
        hand(c, side)


def hand(c, side):
    h, f = c.J('hand' + side), c.J('forearm' + side)
    d = (h - f) / np.linalg.norm(h - f)
    L = 0.1 * c.s * c.p['armLength']
    pts = [h - d * 0.01 * c.s, h + d * 0.035 * L / 0.1, h + d * 0.07 * L / 0.1, h + d * L]
    glove = c.cfg.get('glove', 'skin')
    c.add(tube(pts[:3], [0.031 * c.s, 0.04 * c.s, 0.037 * c.s], c.n(10), flat=0.62), glove,
          ['forearm' + side, 'hand' + side, 'fingers' + side])
    c.add(tube(pts[2:], [0.036 * c.s, 0.022 * c.s], c.n(10), flat=0.6),
          c.cfg.get('fingers', 'skin'), ['hand' + side, 'fingers' + side])
    th = c.J('thumb' + side)
    c.add(cone(h + d * 0.02 * c.s, th + (th - h) * 0.6, 0.016 * c.s, c.n(6)), glove,
          ['hand' + side, 'thumb' + side])


def legs(c):
    cfg = c.cfg
    bulk = cfg.get('leg_bulk', 1.0)
    bands = cfg.get('leg_bands', [(0.0, 1.0, 'pants')])
    cuff = cfg.get('leg_cuff', 0.0)

    def rad(t):
        r = 0.088 - 0.03 * t / 0.5 if t < 0.5 else 0.057 - 0.017 * (t - 0.5) / 0.5
        b = bulk if t < 0.9 else bulk * (1 - cuff) + cuff
        return r * c.s * b

    for side in 'LR':
        P = [c.J('thigh' + side) + V(0, 0.06 * c.s, 0), c.J('shin' + side), c.J('shoe' + side) + V(0, 0.02 * c.s, 0)]
        _limb(c, P, rad, bands, ['hips', 'thigh' + side, 'shin' + side, 'shoe' + side], 14)
        footwear(c, side)


def footwear(c, side):
    cfg, s = c.cfg, c.s
    a = c.J('shoe' + side)
    x, style = a[0], cfg.get('shoe_style', 'sneaker')
    key, sole = cfg.get('shoe', 'shoes'), cfg.get('sole', 'sole')
    cands = ['shin' + side, 'shoe' + side, 'toe' + side]
    c.add(rounded_box(V(0.108, 0.072, 0.262) * s, 0.03 * s, center=V(x, 0.052 * s, -0.058 * s)), key, cands)
    c.add(rounded_box(V(0.114, 0.024, 0.272) * s, 0.01 * s, center=V(x, 0.012 * s, -0.058 * s)), sole, cands)
    c.add(rounded_box(V(0.09, 0.05, 0.08) * s, 0.02 * s, center=V(x, 0.07 * s, 0.03 * s)), key, cands)
    if style in ('boot', 'tall_boot'):
        top = 0.26 if style == 'boot' else 0.46
        sh, kn = c.J('shoe' + side), c.J('shin' + side)
        pts = [sh + V(0, 0.01 * s, 0.01 * s), sh + (kn - sh) * (top / 0.355 * 0.5), sh + (kn - sh) * (top / 0.355)]
        pts = [p for p in pts if p[1] <= kn[1] + 0.12 * s]
        c.add(tube(pts, [0.06 * s, 0.056 * s, 0.062 * s][:len(pts)], c.n(12)), key, cands + ['thigh' + side])
        if cfg.get('buckles'):
            for f in (0.3, 0.6, 0.9):
                p = sh + (pts[-1] - sh) * f
                c.add(rounded_box(V(0.124, 0.016, 0.124) * s, 0.006 * s, center=p), cfg['buckles'], cands)


def head(c):
    k, hc, hr = c.k, c.hc, c.hr
    hj = c.J('head')
    skin = 'skin'
    c.add(tube([hj - V(0, 0.03 * c.s, 0), hj + V(0, 0.1 * k, 0.005)], [0.048 * c.s, 0.043 * k], c.n(12)),
          c.cfg.get('neck', skin), ['chest', 'head'])
    c.add(sphere(1.0, c.n(22), c.n(14), center=hc, scale=hr), skin, ['head'])
    c.add(sphere(1.0, c.n(14), c.n(8), center=hc + V(0, -0.055, -0.022) * k, scale=V(0.072, 0.07, 0.078) * k),
          skin, ['head'])
    c.add(cone(hc + V(0, -0.02, -0.095) * k, hc + V(0, -0.035, -0.118) * k, 0.012 * k, 6), skin, ['head'])
    for sg in (-1, 1):
        c.add(sphere(1.0, 8, 6, center=hc + V(sg * 0.09, -0.01, 0.005) * k, scale=V(0.012, 0.026, 0.018) * k),
              skin, ['head'])
        e = hc + V(sg * 0.037, 0.004, -0.088) * k
        c.add(sphere(1.0, c.n(10), 6, center=e, scale=V(0.021, 0.026, 0.012) * k), 'eye_white', ['head'])
        c.add(sphere(1.0, c.n(10), 6, center=e + V(0, -0.002, -0.009) * k, scale=V(0.011, 0.016, 0.006) * k),
              c.cfg.get('iris', 'iris'), ['head'])
        c.add(rounded_box(V(0.034, 0.006, 0.01) * k, 0.002 * k, center=e + V(0, 0.034, -0.004) * k),
              'hair', ['head'])
    c.add(rounded_box(V(0.03, 0.004, 0.006) * k, 0.0015 * k, center=hc + V(0, -0.072, -0.093) * k), 'ink', ['head'])


def build_body(c):
    torso(c)
    arms(c)
    legs(c)
    head(c)
