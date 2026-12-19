"""hair_parts.py - hair styles and headwear for CyberSkate riders. Hair that has a
secondary chain in skeleton-spec.json (ponytail, twin tails, locs, braids, back
hair, bangs, witch-hat tip, cat ears) is built along that chain so it skins to it.
"""
import numpy as np
from mesh_prims import V, T, S, Rx, Ry, Rz, tube, cone, sphere, shell, lathe, rounded_box, torus, extrude, TAU, spike, spline


def _ring(c, rows, th0, th1, nth=24, center=(0, 0, 0)):
    """Elliptical open surface; rows = [(y, rx, rz), ...] top->bottom."""
    from outfit_parts import ring_shell
    return ring_shell(rows, th0, th1, nth, center=center)


def cap(c, key, front=0.42, back=-0.85, scale=1.07, side=-0.25):
    hc, hr = c.hc, c.hr * scale

    def fn(th, t):
        cth = np.cos(th)
        lo = np.where(cth > 0, side + (back - side) * cth, side + (front - side) * (-cth))
        phi = lo + t * (np.pi / 2 - lo)
        return np.cos(phi), np.sin(phi)

    m = shell(fn, -np.pi, np.pi, c.n(34), c.n(14))
    c.add(m.xf(T(*hc) @ S(*hr)), key, ['head'])


def spikes(c, key, n=9, length=0.11, tip_key=None, back_bias=0.6, up=0.5, radius=0.034, seed=3):
    rng = np.random.default_rng(seed)
    hc, hr, k = c.hc, c.hr, c.k
    for i in range(n):
        az = (i / max(n - 1, 1) - 0.5) * 2.4 * np.pi * 0.5 + np.pi  # spread around back/top
        az += rng.uniform(-0.15, 0.15)
        el = rng.uniform(0.25, 1.1)
        d = V(np.sin(az) * np.cos(el), np.sin(el), np.cos(az) * np.cos(el))
        base = hc + d * hr * 0.92
        out = d * (1 - back_bias) + V(0, up, 0) + V(0, 0, back_bias) * 0.6
        out = out / np.linalg.norm(out)
        L = length * k * rng.uniform(0.75, 1.2)
        tip = base + out * L
        bend = (V(0, -0.35, 0) + d * 0.3) * 0.3
        c.add(spike(base - out * 0.012 * k, tip, radius * k, c.n(10), bend=bend, rings=7), key, ['head'])
        if tip_key:
            mid = base + out * L * 0.6 + bend * L * 0.45
            c.add(spike(mid, tip + out * 0.004, radius * k * 0.42, 8, bend=bend * 0.3, rings=4), tip_key, ['head'])


def fringe(c, key, n=5, length=0.07, tip_key=None):
    hc, hr, k = c.hc, c.hr, c.k
    for i in range(n):
        x = (i / max(n - 1, 1) - 0.5) * 1.5
        base = hc + V(x * hr[0] * 0.7, hr[1] * 0.62, -hr[2] * 0.72)
        tip = base + V(x * 0.03, -length, -0.035) * k
        bend = V(0, 0.05, -0.22)
        c.add(spike(base, tip, 0.03 * k, c.n(10), bend=bend, rings=6), key, ['head'] + c.chain_names('hairFringe'))
        if tip_key and i % 2 == 0:
            c.add(spike(base + (tip - base) * 0.6, tip, 0.013 * k, 8, rings=3), tip_key, ['head'])


def chain_tube(c, prefix, key, r0, r1, tip_key=None, tip_frac=0.3, flat=1.0, braid=False, cuffs=None, sub=4):
    if not c.has(prefix):
        return
    P = c.chain_pts(prefix)
    Q = np.array(spline(P, max(6, (len(P) - 1) * (sub + 2) + 1)))
    t = np.linspace(0, 1, len(Q))
    r = (r0 + (r1 - r0) * t ** 0.8) * c.k
    r[-1] *= 0.55
    r[-2] *= 0.85
    if braid:
        r = r * (1 + 0.22 * np.abs(np.sin(t * np.pi * 7)))
    cands = ['head', 'chest'] + c.chain_names(prefix)
    cut = int(len(Q) * (1 - tip_frac)) if tip_key else len(Q)
    c.add(tube(Q[:cut + 1], r[:cut + 1], c.n(12), flat=flat), key, cands)
    if tip_key and cut < len(Q) - 1:
        c.add(tube(Q[cut:], r[cut:], c.n(12), flat=flat), tip_key, cands)
    if cuffs:
        for f in (0.35, 0.8):
            i = int(f * (len(Q) - 1))
            d = Q[min(i + 1, len(Q) - 1)] - Q[i]
            c.add(tube([Q[i] - d * 0.25, Q[i] + d * 0.25], r[i] * 1.35, 8), cuffs, cands)


def hair(c):
    h = c.cfg.get('hair', {})
    key, k2 = 'hair', ('hair2' if 'hair2' in c.cfg.get('_mats', {}) else None)
    style = h.get('style', [])
    if 'cap' in style:
        cap(c, key, **h.get('cap', {}))
    if 'spikes' in style:
        spikes(c, key, tip_key=k2 if h.get('tips') else None, **h.get('spikes', {}))
    if 'fringe' in style:
        fringe(c, key, tip_key=k2 if h.get('tips') else None, **h.get('fringe', {}))
    if 'twintails' in style:
        for p in ('hairTwinL', 'hairTwinR'):
            chain_tube(c, p, key, 0.04, 0.012, tip_key=k2, tip_frac=0.35)
    if 'ponytail' in style:
        chain_tube(c, 'hairTail', key, 0.06, 0.022, tip_key=k2 if h.get('tips') else None, flat=0.8)
    if 'locs' in style:
        for p in ('hairLocA', 'hairLocB', 'hairLocC', 'hairLocD', 'hairLocE'):
            split = h.get('split')  # Zeno: left (-X) platinum, right (+X) black-red
            kk = key
            if split:
                kk = split[0] if p in ('hairLocA', 'hairLocB') else split[1] if p in ('hairLocD', 'hairLocE') else key
            chain_tube(c, p, kk, 0.022, 0.016, cuffs=h.get('cuffs'),
                       tip_key=(k2 if h.get('tips') else None))
    if 'locs_split' in style:  # Zeno: left (-X) platinum, right (+X) black-red, shoulder length
        lk, rk = h.get('split', (key, key))
        for p in ('hairLocLA', 'hairLocLB', 'hairLocLC'):
            chain_tube(c, p, lk, 0.024, 0.017)
        for p in ('hairLocRA', 'hairLocRB', 'hairLocRC'):
            chain_tube(c, p, rk, 0.024, 0.017)
    if 'braids' in style:
        for p in ('hairBraidL', 'hairBraidR'):
            chain_tube(c, p, key, 0.03, 0.016, braid=True, cuffs=h.get('cuffs'))
    if 'long_back' in style:
        chain_tube(c, 'hairBack', key, 0.085, 0.05, flat=0.45, tip_key=k2, tip_frac=0.3)
        for sg, col in ((-1, k2 or key), (1, key)):
            base = c.hc + V(sg * 0.085, 0.0, 0.02) * c.k
            c.add(tube([base, base + V(sg * 0.01, -0.16, 0.03) * c.k], [0.03 * c.k, 0.012 * c.k], 8), col, ['head'])
    if 'mane' in style:
        for p in ('hairManeL', 'hairManeR'):
            chain_tube(c, p, key, 0.05, 0.01)
        spikes(c, key, n=12, length=0.1, back_bias=0.7, up=0.5, radius=0.042, seed=7)
    if 'wavy' in style:
        chain_tube(c, 'hairBangs', key, 0.05, 0.03, flat=0.5)
        for i in range(9):
            a = np.pi + (i / 8 - 0.5) * 3.6
            p = c.hc + V(np.sin(a) * c.hr[0] * 0.98, -0.05 * c.k + 0.012 * c.k * (i % 2), np.cos(a) * c.hr[2] * 0.98)
            c.add(sphere(0.034 * c.k, 14, 10, center=p), key, ['head'])


def headwear(c):
    f = c.cfg.get('features', {})
    k, hc, hr = c.k, c.hc, c.hr
    if 'witch_hat' in f:
        hj = c.J('head')
        y = hj[1] + 0.27 * k
        prof = [(0.11 * k, -0.006 * k), (0.31 * k, -0.01 * k), (0.32 * k, 0.0), (0.12 * k, 0.012 * k)]
        c.add(lathe(prof, c.n(28), closed_profile=True).xf(T(hj[0], y, hj[2] + 0.01 * k)), 'hat', ['head'])
        pts = [V(hj[0], y, hj[2] + 0.01 * k)] + list(c.chain_pts('hatTip')) if c.has('hatTip') else \
            [V(hj[0], y, 0), V(hj[0], y + 0.35 * k, 0.12 * k)]
        rr = np.linspace(0.12, 0.004, len(pts)) * k
        c.add(tube(pts, rr, c.n(12)), 'hat', ['head'] + c.chain_names('hatTip'))
        c.add(torus(0.118 * k, 0.012 * k, c.n(20), 6).xf(T(hj[0], y + 0.025 * k, hj[2] + 0.012 * k)),
              f['witch_hat'], ['head'])
    if 'visor' in f:
        y = hc[1] + 0.005 * k
        rows = [(y + 0.03 * k, hr[0] * 1.12, hr[2] * 1.12), (y - 0.025 * k, hr[0] * 1.13, hr[2] * 1.14)]
        from outfit_parts import ring_shell
        c.add(ring_shell(rows, np.pi - 1.25, np.pi + 1.25, c.n(16), sub=2, center=V(hc[0], 0, hc[2])),
              f['visor'], ['head'])
    if 'mask' in f:
        from outfit_parts import ring_shell
        rows = [(hc[1] - 0.025 * k, hr[0] * 1.05, hr[2] * 1.08), (hc[1] - 0.095 * k, hr[0] * 0.85, hr[2] * 0.95)]
        c.add(ring_shell(rows, np.pi - 1.7, np.pi + 1.7, c.n(16), sub=3, center=V(hc[0], 0, hc[2])),
              f['mask'], ['head'])
    if 'hood_up' in f:
        from outfit_parts import ring_shell
        hj = c.J('head')
        rows = [(hj[1] + 0.36 * k, 0.03 * k, 0.03 * k), (hj[1] + 0.31 * k, hr[0] * 1.15, hr[2] * 1.15),
                (hj[1] + 0.17 * k, hr[0] * 1.32, hr[2] * 1.3), (hj[1] + 0.02 * k, hr[0] * 1.35, hr[2] * 1.25)]
        c.add(ring_shell(rows, -np.pi + 0.95, np.pi - 0.95, c.n(22), sub=3, center=V(hc[0], 0, hc[2] + 0.01 * k)),
              f['hood_up'], ['head', 'chest'])
    if 'headphones' in f:
        key, led = f['headphones']
        for sg in (-1, 1):
            p = hc + V(sg * (hr[0] + 0.012 * k), 0.0, 0.005 * k)
            cup = tube([p - V(sg * 0.02 * k, 0, 0), p + V(sg * 0.022 * k, 0, 0)], 0.042 * k, c.n(14))
            c.add(cup, key, ['head'])
            heart = [(0, -0.018), (0.02, 0.0), (0.016, 0.014), (0.006, 0.016), (0, 0.008), (-0.006, 0.016),
                     (-0.016, 0.014), (-0.02, 0.0)]
            hm = extrude(np.array(heart) * k / 0.02 * 0.02, 0.004 * k)
            c.add(hm.xf(T(*(p + V(sg * 0.023 * k, 0, 0))) @ Rz(-sg * np.pi / 2)), led, ['head'])
        band = torus(hr[0] * 1.15, 0.011 * k, c.n(18), 6, 0.5 * np.pi, 1.5 * np.pi)
        c.add(band.xf(T(*(hc + V(0, 0.01 * k, 0))) @ Rx(np.pi / 2)), key, ['head'])
        for p in ('catEarL', 'catEarR'):
            if c.has(p):
                P = c.chain_pts(p)
                c.add(cone(P[0] - (P[1] - P[0]) * 0.5, P[-1] + (P[1] - P[0]) * 0.4, 0.035 * k, 4), key,
                      ['head'] + c.chain_names(p))
                c.add(cone(P[0] - (P[1] - P[0]) * 0.1 + V(0, 0, -0.012 * k), P[-1] + V(0, 0, -0.012 * k),
                           0.018 * k, 4), led, ['head'] + c.chain_names(p))
    if 'headband' in f:
        c.add(torus(1.0, 0.1, c.n(22), 6).xf(T(*(hc + V(0, 0.055 * k, 0.005 * k))) @ S(hr[0] * 1.03, hr[1] * 0.15,
                                                                                   hr[2] * 1.03)),
              f['headband'], ['head'])
    if 'ribbon' in f and c.has('hairTail'):
        p0 = c.chain_pts('hairTail')[0]
        for sg in (-1, 1):
            c.add(rounded_box(V(0.07, 0.035, 0.012) * k, 0.006 * k,
                              center=p0 + V(sg * 0.035, 0.01, 0.01) * k), f['ribbon'], ['head', 'hairTail01'])
    if 'cheek_marks' in f:
        for sg in (-1, 1):
            for j in range(2):
                p = hc + V(sg * 0.062, -0.035 - 0.012 * j, -0.078) * k
                c.add(rounded_box(V(0.026, 0.004, 0.006) * k, 0.0015 * k, center=p), f['cheek_marks'], ['head'])
    if 'nose_bandage' in f:
        c.add(rounded_box(V(0.05, 0.012, 0.014) * k, 0.004 * k, center=hc + V(0, -0.02, -0.108) * k),
              f['nose_bandage'], ['head'])
    if 'helmet' in f:
        key, visor = f['helmet']
        cap(c, key, front=0.2, back=-0.55, scale=1.2, side=-0.35)
        from outfit_parts import ring_shell
        y = hc[1]
        rows = [(y + 0.05 * k, hr[0] * 1.2, hr[2] * 1.22), (y - 0.04 * k, hr[0] * 1.16, hr[2] * 1.2)]
        c.add(ring_shell(rows, np.pi - 1.35, np.pi + 1.35, c.n(16), sub=2, center=V(hc[0], 0, hc[2])),
              visor, ['head'])
    if 'beanie' in f:
        cap(c, f['beanie'], front=0.35, back=-0.25, scale=1.14, side=0.0)
        c.add(torus(1.0, 0.12, c.n(20), 6).xf(T(*(hc + V(0, 0.04 * k, 0))) @ S(hr[0] * 1.16, hr[1] * 0.3,
                                                                          hr[2] * 1.16)), f['beanie'], ['head'])
    if 'ball_cap' in f:
        cap(c, f['ball_cap'], front=0.45, back=0.1, scale=1.1, side=0.25)
        brim = lathe([(0.0, 0.0), (0.09 * k, 0.0)], 12, np.pi - 1.1, np.pi + 1.1)
        c.add(brim.xf(T(*(hc + V(0, 0.06 * k, -0.07 * k))) @ S(1, 1, 1.0)), f['ball_cap'], ['head'])
