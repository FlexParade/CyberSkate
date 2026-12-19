"""body_parts.py - anatomy for rig-ready CyberSkate riders (torso, limbs, hands,
footwear, head & face). Geometry is built in bind space (A-pose, facing -Z) on the
joint positions from rig_spec.skeleton(), so every vertex sits on its bone.
"""
import numpy as np
import rig_spec
import mesh_prims
from mesh_prims import (Mesh, V, T, S, merge, tube, sphere, rounded_box, loft, superellipse,
                        cone, spike, spline, align_y, Rx, lathe, q, shoe_shell)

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
        f = f * f * (3 - 2 * f)  # smoothstep: no kinks between profile rows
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
    N = q(26, 12)
    for bi, (y0, y1, key) in enumerate(bands):
        n = max(3, int(round((y1 - y0) / 0.035)) + 1)
        ys = np.linspace(y0, y1, n)
        secs = [_torso_loop(c, y, bulk, N) for y in ys]
        m = loft(secs, caps=True)
        cands = ['hips', 'chest', 'thighL', 'thighR'] if y0 < 0.1 else ['hips', 'chest', 'armL', 'armR', 'head']
        c.add(m, key, cands)


def _torso_loop(c, y, bulk, N):
    """Anatomical cross-section: superellipse with chest/glute fullness and a softly rounded neck."""
    hw, hd = c.torso_dims(y, bulk)
    loop = superellipse(hw, hd, n=2.25, N=N, y=c.hy(y))
    front = loop[:, 2] < 0
    chest = np.exp(-((y - 0.33) / 0.09) ** 2) * 0.012 * c.s * c.cfg.get('chest', 1.0)
    glute = np.exp(-((y + 0.05) / 0.06) ** 2) * 0.012 * c.s
    blade = np.exp(-((y - 0.40) / 0.07) ** 2) * 0.006 * c.s
    loop[front, 2] -= chest * (np.abs(loop[front, 0]) < hw * 0.8)
    loop[~front, 2] += glute + blade
    return loop


def shoulders(c, key, bulk=1.0):
    for side, sg in (('L', -1), ('R', 1)):
        a = c.J('arm' + side)
        start = V(sg * 0.15 * c.s * c.p['shoulderWidth'], a[1] + 0.005 * c.s, a[2])
        mid = (start + a) / 2 + V(0, 0.012 * c.s, 0)
        c.add(tube(spline([start, mid, a], 6), np.array([0.058, 0.064, 0.067, 0.067, 0.066, 0.064]) * c.s * bulk, 16),
              key, ['chest', 'arm' + side])
        c.add(sphere(0.064 * c.s * bulk, 18, 12, center=a + V(0, -0.002, 0) * c.s), key,
              ['chest', 'arm' + side, 'forearm' + side])


def _polyline(P, ts):
    """Sample a 3-point limb (0..0.5..1) at params ts."""
    out = []
    for t in ts:
        if t <= 0.5:
            out.append(P[0] + (P[1] - P[0]) * (t / 0.5))
        else:
            out.append(P[1] + (P[2] - P[1]) * ((t - 0.5) / 0.5))
    return np.array(out)


def _limb(c, P, rad_fn, bands, cands, seg=14):
    seg = max(seg, 14)
    tt = np.linspace(0, 1, 61)
    r_all = np.array([rad_fn(t) for t in tt])
    k = np.array([1, 2, 3, 2, 1], float); k /= k.sum()
    r_s = np.convolve(np.pad(r_all, 2, mode='edge'), k, mode='valid')  # soften elbow/knee kinks
    for t0, t1, key in bands:
        n = max(4, int((t1 - t0) * 14) + 3)
        ts = np.linspace(t0, t1, n)
        r = np.interp(ts, tt, r_s)
        c.add(tube(_polyline(P, ts), r, seg), key, cands)


def _muscle(t, a, b, w):
    return np.exp(-((t - a) / w) ** 2) * b


def arms(c):
    cfg = c.cfg
    bulk = cfg.get('arm_bulk', 1.0)
    bands = cfg.get('arm_bands', [(0.0, 0.5, 'top'), (0.5, 1.0, 'top')])
    def rad(t):
        base = 0.054 - 0.018 * t if t < 0.5 else 0.043 - 0.012 * (t - 0.5) / 0.5
        base += _muscle(t, 0.0, 0.012, 0.07) + _muscle(t, 0.22, 0.006, 0.12) + _muscle(t, 0.62, 0.005, 0.1) - _muscle(t, 0.5, 0.003, 0.05)
        return c.s * bulk * base * (1 + cfg.get('cuff_flare', 0.0) * max(0, t - 0.85) / 0.15)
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
    sp = spline(pts[:3], 6)
    c.add(tube(sp, np.array([0.031, 0.036, 0.04, 0.041, 0.039, 0.037]) * c.s, 14, flat=0.62), glove,
          ['forearm' + side, 'hand' + side, 'fingers' + side])
    fp = spline([pts[2], (pts[2] + pts[3]) / 2, pts[3]], 5)
    c.add(tube(fp, np.array([0.037, 0.035, 0.031, 0.025, 0.012]) * c.s, 14, flat=0.6),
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
        r = 0.09 - 0.032 * t / 0.5 if t < 0.5 else 0.056 - 0.018 * (t - 0.5) / 0.5
        r += _muscle(t, 0.18, 0.006, 0.12) + _muscle(t, 0.68, 0.007, 0.09) - _muscle(t, 0.5, 0.002, 0.05)
        b = bulk if t < 0.88 else bulk * (1 - cuff) + cuff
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
    c.add(shoe_shell(0.262 * s, 0.108 * s, 0.092 * s, heel_z=0.073 * s).xf(T(x, 0.008 * s, 0)), key, cands)
    c.add(shoe_shell(0.274 * s, 0.118 * s, 0.026 * s, heel_z=0.079 * s, toe_drop=0.2).xf(T(x, 0, 0)), sole, cands)
    c.add(tube(spline([V(x, 0.07 * s, 0.045 * s), V(x, 0.09 * s, 0.0), V(x, 0.085 * s, -0.04 * s)], 6),
               np.array([0.05, 0.052, 0.05, 0.045, 0.04, 0.034]) * s, 16, flat=0.7), key, cands)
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


def skull(c, scale=1.0, seg=26, rings=20):
    """Anime-stylised cranium: oval skull, tapered jaw + pointed chin, soft brow and cheek contour."""
    m = sphere(1.0, seg, rings)
    p = m.pos.copy()
    y = p[:, 1]
    f = np.clip((0.05 - y) / 1.05, 0, 1)
    p[:, 0] *= 1 - 0.34 * f ** 1.15
    p[:, 2] *= 1 - 0.14 * f
    p[:, 1] -= 0.10 * f ** 2
    front = p[:, 2] < 0
    p[front, 2] -= 0.05 * f[front] ** 2 * np.exp(-(p[front, 0] / 0.35) ** 2)          # chin
    p[(p[:, 2] > 0) & (y > -0.2), 2] *= 1.07                                       # occipital
    brow = np.exp(-((y - 0.27) / 0.09) ** 2) * (np.abs(p[:, 0]) < 0.75)
    p[front, 2] -= 0.025 * brow[front]
    cheek = np.exp(-((y + 0.18) / 0.15) ** 2) * np.exp(-((np.abs(p[:, 0]) - 0.62) / 0.2) ** 2)
    p[:, 0] += np.sign(p[:, 0]) * 0.02 * cheek
    m.pos = p
    m.smooth()
    return m.xf(T(*c.hc) @ S(*(c.hr * scale)))


def head(c):
    k, hc, hr = c.k, c.hc, c.hr
    hj = c.J('head')
    skin = 'skin'
    neck = spline([hj - V(0, 0.03 * c.s, 0), hj + V(0, 0.05 * k, 0.0), hj + V(0, 0.11 * k, 0.012 * k)], 6)
    c.add(tube(neck, np.array([0.05 * c.s, 0.046 * c.s, 0.043 * k, 0.042 * k, 0.043 * k, 0.045 * k]), 16),
          c.cfg.get('neck', skin), ['chest', 'head'])
    c.add(skull(c), skin, ['head'])
    c.add(sphere(1.0, 12, 8, center=hc + V(0, -0.03, -0.103) * k, scale=V(0.011, 0.022, 0.014) * k), skin, ['head'])
    for sg in (-1, 1):
        c.add(sphere(1.0, 12, 8, center=hc + V(sg * 0.091, -0.012, 0.008) * k, scale=V(0.011, 0.026, 0.017) * k),
              skin, ['head'])
        e = hc + V(sg * 0.037, 0.004, -0.088) * k
        c.add(sphere(1.0, 16, 10, center=e, scale=V(0.021, 0.026, 0.012) * k), 'eye_white', ['head'])
        c.add(sphere(1.0, 14, 8, center=e + V(0, -0.002, -0.009) * k, scale=V(0.011, 0.016, 0.006) * k),
              c.cfg.get('iris', 'iris'), ['head'])
        bp = [e + V(-sg * 0.018, 0.03, -0.006) * k, e + V(0, 0.037, -0.008) * k, e + V(sg * 0.02, 0.031, -0.003) * k]
        c.add(tube(spline(bp, 6), np.array([0.0025, 0.0035, 0.004, 0.004, 0.0032, 0.002]) * k, 8, flat=0.5),
              'hair', ['head'])
    mp = [hc + V(-0.014, -0.07, -0.094) * k, hc + V(0, -0.073, -0.097) * k, hc + V(0.014, -0.07, -0.094) * k]
    c.add(tube(spline(mp, 5), 0.0018 * k, 6, flat=0.6), 'ink', ['head'])


def build_body(c):
    torso(c)
    arms(c)
    legs(c)
    head(c)
