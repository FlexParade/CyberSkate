"""mesh_prims.py - sculpted primitive library for the CyberSkate GLB pipeline.

All meshes are triangle lists in metres (Y-up, -Z forward). Every primitive
is oriented so faces wind CCW seen from outside and normals point outward.
"""
import numpy as np

TAU = 2.0 * np.pi
V = lambda *a: np.array(a, dtype=np.float64)
QUALITY = 1.0  # global tessellation multiplier (auto-tuned per model against its tri budget)


def q(n, lo=4):
    return max(lo, int(round(n * QUALITY)))


class Mesh:
    def __init__(self, pos, idx, uv=None, nrm=None):
        self.pos = np.asarray(pos, np.float64).reshape(-1, 3)
        self.idx = np.asarray(idx, np.int64).reshape(-1, 3)
        self.uv = np.zeros((len(self.pos), 2)) if uv is None else np.asarray(uv, np.float64).reshape(-1, 2)
        self.nrm = None if nrm is None else np.asarray(nrm, np.float64).reshape(-1, 3)
        self.joints = None
        self.weights = None

    def face_normals(self):
        p, f = self.pos, self.idx
        return np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])

    def orient(self, ref=None, center=None):
        """Flip whole mesh so faces point along per-vertex `ref` dirs (or away from centre)."""
        fn = self.face_normals()
        if ref is None:
            c = self.pos.mean(0) if center is None else np.asarray(center, float)
            r = self.pos[self.idx].mean(1) - c
        else:
            r = np.asarray(ref, float)[self.idx].mean(1)
        if np.einsum('ij,ij->', fn, r) < 0:
            self.idx = self.idx[:, ::-1].copy()
        return self

    def smooth(self, weld=True, crease=None):
        """Area-weighted smooth normals, welded across seams; optional crease angle (deg) keeps hard edges."""
        fn = self.face_normals()
        f = self.idx
        if crease is not None:
            return self._smooth_crease(fn, crease)
        if weld:
            key = np.round(self.pos / 1e-5).astype(np.int64)
            _, inv = np.unique(key, axis=0, return_inverse=True)
            inv = inv.reshape(-1)
            acc = np.zeros((inv.max() + 1, 3))
            for k in range(3):
                np.add.at(acc, inv[f[:, k]], fn)
            n = acc[inv]
        else:
            n = np.zeros_like(self.pos)
            for k in range(3):
                np.add.at(n, f[:, k], fn)
        self.nrm = _normalize(n)
        return self

    def _smooth_crease(self, fn, crease):
        key = np.round(self.pos / 1e-5).astype(np.int64)
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        fu = _normalize(fn)
        own = np.zeros_like(self.pos)
        for k in range(3):
            np.add.at(own, self.idx[:, k], fn)
        own = _normalize(own)
        inc_v = self.idx.ravel(); inc_f = np.repeat(np.arange(len(self.idx)), 3)
        order = np.argsort(inv[inc_v], kind='stable')
        g_of = inv[inc_v][order]; f_sorted = inc_f[order]
        starts = np.searchsorted(g_of, np.arange(inv.max() + 1))
        ends = np.searchsorted(g_of, np.arange(inv.max() + 1), side='right')
        cosc = np.cos(np.radians(crease))
        out = np.zeros_like(self.pos)
        for v in range(len(self.pos)):
            g = inv[v]
            fs = np.unique(f_sorted[starts[g]:ends[g]])
            ok = fs[fu[fs] @ own[v] >= cosc]
            out[v] = fn[ok].sum(0) if len(ok) else own[v]
        self.nrm = _normalize(out)
        return self

    def align_winding(self):
        """Per-triangle: make geometric normal agree with the vertex normals."""
        fn = self.face_normals()
        vn = self.nrm[self.idx].sum(1)
        bad = np.einsum('ij,ij->i', fn, vn) < 0
        self.idx[bad] = self.idx[bad][:, ::-1]
        return self

    def xf(self, M):
        M = np.asarray(M, float)
        R = M[:3, :3]
        out = Mesh(self.pos @ R.T + M[:3, 3], self.idx.copy(), self.uv.copy())
        out.nrm = _normalize(self.nrm @ np.linalg.inv(R)) if self.nrm is not None else None
        if np.linalg.det(R) < 0:
            out.idx = out.idx[:, ::-1].copy()
        return out

    def tris(self):
        return len(self.idx)


def _normalize(n):
    l = np.linalg.norm(n, axis=1, keepdims=True)
    out = n / np.where(l < 1e-12, 1.0, l)
    out[l[:, 0] < 1e-12] = (0.0, 1.0, 0.0)
    return out


def merge(meshes):
    meshes = [m for m in meshes if m is not None and len(m.idx)]
    pos, idx, uv, nrm, off = [], [], [], [], 0
    for m in meshes:
        pos.append(m.pos); uv.append(m.uv); nrm.append(m.nrm); idx.append(m.idx + off)
        off += len(m.pos)
    return Mesh(np.vstack(pos), np.vstack(idx), np.vstack(uv), np.vstack(nrm))


# ---------------------------------------------------------------- transforms
def T(x, y=0.0, z=0.0):
    M = np.eye(4)
    M[:3, 3] = np.ravel([x, y, z]) if np.ndim(x) else (x, y, z)
    return M


def S(x, y=None, z=None):
    if np.ndim(x):
        x, y, z = x
    return np.diag([x, x if y is None else y, x if z is None else z, 1.0])


def R_axis(axis, a):
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    x, y, z = axis
    c, s, C = np.cos(a), np.sin(a), 1 - np.cos(a)
    M = np.eye(4)
    M[:3, :3] = [[c + x*x*C, x*y*C - z*s, x*z*C + y*s],
                 [y*x*C + z*s, c + y*y*C, y*z*C - x*s],
                 [z*x*C - y*s, z*y*C + x*s, c + z*z*C]]
    return M


Rx = lambda a: R_axis((1, 0, 0), a)
Ry = lambda a: R_axis((0, 1, 0), a)
Rz = lambda a: R_axis((0, 0, 1), a)


def align_y(d):
    """Rotation taking +Y onto direction d."""
    d = np.asarray(d, float); d = d / np.linalg.norm(d)
    y = V(0, 1, 0)
    c = np.dot(y, d)
    if c > 0.99999:
        return np.eye(4)
    if c < -0.99999:
        return Rx(np.pi)
    return R_axis(np.cross(y, d), np.arccos(np.clip(c, -1, 1)))


def place(mesh, a, b):
    """Map a mesh built along +Y (0..1 unit length) onto segment a->b (length taken from geometry)."""
    return mesh.xf(T(*a) @ align_y(np.subtract(b, a)))


# ---------------------------------------------------------------- primitives
def lathe(profile, seg=16, a0=0.0, a1=TAU, closed_profile=False):
    """Revolve [(r, y), ...] about +Y. theta=0 -> +Z (back), theta=pi -> -Z (front)."""
    seg = q(seg, 6)
    prof = np.asarray(profile, float)
    if closed_profile:
        prof = np.vstack([prof, prof[:1]])
    n, th = len(prof), np.linspace(a0, a1, seg + 1)
    r, y = prof[:, 0][:, None], prof[:, 1][:, None]
    pos = np.stack([r * np.sin(th), np.repeat(y, seg + 1, 1), r * np.cos(th)], -1).reshape(-1, 3)
    uv = np.stack(np.meshgrid(th / TAU, np.linspace(0, 1, n)), -1).reshape(-1, 2)
    idx = _grid_idx(n, seg + 1)
    m = Mesh(pos, idx, uv)
    if closed_profile:
        m.orient()
    else:
        m.orient(ref=pos * V(1, 0, 1) + V(0, 1e-6, 0) * 0)
    return m.smooth()


def _lathe_raw(profile, seg):
    global QUALITY
    old, QUALITY = QUALITY, 1.0
    try:
        return lathe(profile, seg)
    finally:
        QUALITY = old


def _grid_idx(rows, cols, wrap=False):
    i, j = np.meshgrid(np.arange(rows - 1), np.arange(cols - (0 if wrap else 1)), indexing='ij')
    i, j = i.ravel(), j.ravel()
    j2 = (j + 1) % cols
    a, b, c, d = i * cols + j, (i + 1) * cols + j, (i + 1) * cols + j2, i * cols + j2
    return np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])


def sphere(r=1.0, seg=16, rings=10, center=(0, 0, 0), scale=(1, 1, 1)):
    a = np.linspace(-np.pi / 2, np.pi / 2, q(rings, 4) + 1)
    m = lathe(np.stack([np.cos(a), np.sin(a)], 1) * r, seg)
    return m.xf(T(*center) @ S(*scale))


def cylinder(r0, r1, h, seg=16, caps=True, rings=1):
    seg = q(seg, 6)
    ys = np.linspace(0, h, rings + 1)
    side = _lathe_raw(np.stack([np.linspace(r0, r1, rings + 1), ys], 1), seg)
    parts = [side]
    if caps:
        parts += [disc(r0, seg, 0.0, -1), disc(r1, seg, h, +1)]
    return merge(parts)


def disc(r, seg, y, up):
    th = np.linspace(0, TAU, seg, endpoint=False)
    pos = np.vstack([[0, y, 0], np.stack([r * np.sin(th), np.full(seg, y), r * np.cos(th)], 1)])
    idx = np.array([[0, 1 + k, 1 + (k + 1) % seg] for k in range(seg)])
    uv = np.vstack([[0.5, 0.5], np.stack([0.5 + 0.5 * np.sin(th), 0.5 + 0.5 * np.cos(th)], 1)])
    m = Mesh(pos, idx, uv, np.tile([0, up, 0], (seg + 1, 1)))
    return m.align_winding()


def rounded_box(size, r=0.01, center=(0, 0, 0), small=None):
    H = np.asarray(size, float) / 2
    if small is None:
        small = H.max() < 0.04
    r = float(min(r, H.min() * 0.95))
    h = H - r
    pos, nrm, idx, uv, off = [], [], [], [], 0
    for ax in range(3):
        u, v = [k for k in range(3) if k != ax]
        if small:
            cu, cv = [-H[u], -h[u], h[u], H[u]], [-H[v], -h[v], h[v], H[v]]
        else:
            cu = [-H[u], -h[u] - 0.5 * r, -h[u], h[u], h[u] + 0.5 * r, H[u]]
            cv = [-H[v], -h[v] - 0.5 * r, -h[v], h[v], h[v] + 0.5 * r, H[v]]
        nc = len(cu)
        for sgn in (-1, 1):
            g = np.zeros((nc, nc, 3))
            g[..., ax] = sgn * H[ax]
            g[..., u] = np.array(cu)[:, None]
            g[..., v] = np.array(cv)[None, :]
            q = g.reshape(-1, 3)
            p_in = np.clip(q, -h, h)
            n = _normalize(q - p_in)
            pos.append(p_in + r * n); nrm.append(n)
            uv.append(np.stack([(q[:, u] / H[u] + 1) / 2, (q[:, v] / H[v] + 1) / 2], 1))
            idx.append(_grid_idx(nc, nc) + off); off += nc * nc
    m = Mesh(np.vstack(pos) + center, np.vstack(idx), np.vstack(uv), np.vstack(nrm))
    return m.align_winding()


def _frames(pts):
    t = np.gradient(pts, axis=0)
    t = _normalize(t)
    up = V(0, 0, 1) if abs(t[0][1]) > 0.9 else V(0, 1, 0)
    n = np.cross(t[0], up); n /= np.linalg.norm(n)
    N = [n]
    for k in range(1, len(pts)):
        n = N[-1] - np.dot(N[-1], t[k]) * t[k]
        n = n / max(np.linalg.norm(n), 1e-9)
        N.append(n)
    N = np.array(N)
    return t, N, np.cross(t, N)


def tube(points, radii, seg=10, caps=True, flat=1.0):
    """Tube along polyline; radii scalar or per-point; flat squashes the binormal axis."""
    P = np.asarray(points, float)
    rad = np.broadcast_to(np.asarray(radii, float), (len(P),))
    seg = q(seg, 5)
    t, N, B = _frames(P)
    th = np.linspace(0, TAU, seg + 1)
    ring = np.cos(th)[None, :, None] * N[:, None] + flat * np.sin(th)[None, :, None] * B[:, None]
    pos = (P[:, None] + rad[:, None, None] * ring).reshape(-1, 3)
    uv = np.stack(np.meshgrid(th / TAU, np.linspace(0, 1, len(P))), -1).reshape(-1, 2)
    side = Mesh(pos, _grid_idx(len(P), seg + 1), uv)
    side.orient(ref=(ring * np.ones((len(P), 1, 1))).reshape(-1, 3)).smooth()
    parts = [side]
    if caps:
        for k, sgn in ((0, -1), (len(P) - 1, 1)):
            if rad[k] > 1e-5:
                c = Mesh(np.vstack([P[k], pos.reshape(len(P), seg + 1, 3)[k, :seg]]),
                         [[0, 1 + i, 1 + (i + 1) % seg] for i in range(seg)],
                         None, np.tile(sgn * t[k], (seg + 1, 1)))
                parts.append(c.align_winding())
    return merge(parts)


def spline(points, n):
    """Centripetal-ish Catmull-Rom through points, n samples (smooth curves for limbs/hair)."""
    P = np.asarray(points, float)
    if len(P) < 3:
        t = np.linspace(0, 1, n)[:, None]
        return P[0] + (P[-1] - P[0]) * t
    G = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for u in np.linspace(0, len(P) - 1, n):
        i = min(int(u), len(P) - 2); t = u - i
        p0, p1, p2, p3 = G[i], G[i + 1], G[i + 2], G[i + 3]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                          (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return np.array(out)


def spike(base, tip, r, seg=8, bend=None, rings=6, power=0.85):
    """Smooth, rounded, gently curved tapered strand (hair spikes, horns, bristles)."""
    base, tip = np.asarray(base, float), np.asarray(tip, float)
    L = np.linalg.norm(tip - base)
    mid = (base + tip) / 2 + (np.zeros(3) if bend is None else np.asarray(bend, float) * L)
    t = np.linspace(0, 1, q(rings, 4))[:, None]
    pts = (1 - t) ** 2 * base + 2 * (1 - t) * t * mid + t ** 2 * tip
    tt = t[:, 0]
    rad = r * np.maximum((1 - tt) ** power, 0.0) * (1 + 0.15 * np.sin(np.pi * tt))
    rad[-1] = r * 0.04
    return tube(pts, rad, max(seg, 6), caps=True)


def cone(base, tip, r, seg=8):
    return spike(base, tip, r, seg)


def shell(fn, th0, th1, nth=24, nt=8, center=(0, 0, 0)):
    """Open cloth surface: fn(theta[], t[]) -> (r, y). theta=0 is +Z (back)."""
    nth, nt = q(nth, 6), q(nt, 3)
    th, tt = np.meshgrid(np.linspace(th0, th1, nth + 1), np.linspace(0, 1, nt + 1))
    r, y = fn(th, tt)
    pos = np.stack([r * np.sin(th), y, r * np.cos(th)], -1).reshape(-1, 3) + center
    uv = np.stack([(th - th0) / (th1 - th0), tt], -1).reshape(-1, 2)
    m = Mesh(pos, _grid_idx(nt + 1, nth + 1), uv)
    ref = np.stack([np.sin(th), np.zeros_like(th), np.cos(th)], -1).reshape(-1, 3)
    return m.orient(ref=ref).smooth()


def loft(sections, caps=True, crease=None):
    """Closed loops (K, N, 3) joined in order; flat caps at the ends; optional crease angle."""
    L = np.asarray(sections, float)
    K, N = L.shape[:2]
    pos = np.concatenate([L, L[:, :1]], 1).reshape(-1, 3)
    uv = np.stack(np.meshgrid(np.linspace(0, 1, N + 1), np.linspace(0, 1, K)), -1).reshape(-1, 2)
    side = Mesh(pos, _grid_idx(K, N + 1), uv)
    ctr = L.mean(1)
    side.orient(ref=(L - ctr[:, None]).reshape(K * N, 3)[np.concatenate(
        [np.arange(N), [0]])[None, :].repeat(K, 0).ravel() + np.repeat(np.arange(K) * N, N + 1)])
    side.smooth(crease=crease)
    parts = [side]
    if caps:
        for k, sgn in ((0, -1), (K - 1, 1)):
            d = ctr[min(k + 1, K - 1) if sgn < 0 else k] - ctr[max(k - 1, 0) if sgn > 0 else k]
            d = (ctr[1] - ctr[0]) if sgn < 0 else (ctr[-1] - ctr[-2])
            d = sgn * d / max(np.linalg.norm(d), 1e-9)
            c = Mesh(np.vstack([ctr[k], L[k]]), [[0, 1 + i, 1 + (i + 1) % N] for i in range(N)],
                     None, np.tile(d, (N + 1, 1)))
            parts.append(c.align_winding())
    return merge(parts)


def superellipse(hw, hd, n=2.5, N=20, y=0.0, cz=0.0):
    a = np.linspace(0, TAU, N, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    return np.stack([hw * np.sign(c) * np.abs(c) ** (2 / n), np.full(N, y),
                     cz + hd * np.sign(s) * np.abs(s) ** (2 / n)], 1)


def torus(R, r, seg=20, sides=8, a0=0.0, a1=TAU):
    a = np.linspace(0, TAU, q(max(sides, 6), 5), endpoint=False)
    return lathe(np.stack([R + r * np.cos(a), r * np.sin(a)], 1), seg, a0, a1, closed_profile=True)


def wheel_x(radius, width, seg=18, hub=0.6):
    """Rounded wheel spinning about X, centred at origin."""
    w = width / 2
    a = np.linspace(-np.pi / 2, np.pi / 2, 7)
    rr = 0.22 * radius
    tire = [(radius - rr * (1 - np.cos(x)), w * 0.92 * np.sin(x)) for x in a]
    prof = [(radius * hub, -w * 0.8), (radius * 0.8, -w * 0.95)] + tire + [(radius * 0.8, w * 0.95), (radius * hub, w * 0.8)]
    m = lathe(prof, seg, closed_profile=True)
    return m.xf(Rz(np.pi / 2))


def _ear_clip(poly):
    pts = [tuple(p) for p in poly]
    area = _area(poly)
    order = list(range(len(pts)))
    if area < 0:
        order.reverse()
    tris, guard = [], 0
    while len(order) > 3 and guard < 10000:
        guard += 1
        for k in range(len(order)):
            i0, i1, i2 = order[k - 1], order[k], order[(k + 1) % len(order)]
            a, b, c = np.array(pts[i0]), np.array(pts[i1]), np.array(pts[i2])
            if _cr(b - a, c - b) <= 1e-12:
                continue
            if any(_in_tri(np.array(pts[j]), a, b, c) for j in order if j not in (i0, i1, i2)):
                continue
            tris.append((i0, i1, i2)); order.pop(k); break
        else:
            break
    if len(order) == 3:
        tris.append(tuple(order))
    return tris


def _cr(u, v):
    return u[0] * v[1] - u[1] * v[0]


def _area(poly):
    P = np.asarray(poly, float)
    return 0.5 * float(np.sum(np.roll(P[:, 0], 1) * P[:, 1] - P[:, 0] * np.roll(P[:, 1], 1)))


def _in_tri(p, a, b, c):
    d1, d2, d3 = _cr(b - a, p - a), _cr(c - b, p - b), _cr(a - c, p - c)
    return (d1 >= 0) and (d2 >= 0) and (d3 >= 0)


def extrude(poly_xz, depth, y0=0.0):
    """Extrude a 2D polygon (x, z) upward from y0 by depth (decals, bolts, glyphs)."""
    P = np.asarray(poly_xz, float)
    n = len(P)
    tris = _ear_clip(P)
    top = Mesh(np.c_[P[:, 0], np.full(n, y0 + depth), P[:, 1]], tris, P, np.tile([0, 1, 0], (n, 1)))
    bot = Mesh(np.c_[P[:, 0], np.full(n, y0), P[:, 1]], tris, P, np.tile([0, -1, 0], (n, 1)))
    parts = [top.align_winding(), bot.align_winding()]
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]
        e = b - a
        nn = _normalize(np.array([[e[1], 0, -e[0]]]))[0]
        q = np.array([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + depth, b[1]], [a[0], y0 + depth, a[1]]])
        parts.append(Mesh(q, [[0, 1, 2], [0, 2, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]], np.tile(nn, (4, 1))))
    m = merge(parts)
    if _area(P) < 0:  # CW input -> side normals computed inward
        m.nrm[len(top.pos) * 2:] *= -1
    return m.align_winding()


def shoe_shell(length, width, height, heel_z=0.0, K=14, N=20, toe_drop=0.55, n=3.0):
    """Sculpted sneaker/boot upper: lofted rounded sections heel(+Z) -> toe(-Z), flat sole at y=0."""
    K, N = q(K, 8), q(N, 10)
    t = np.linspace(0, 1, K)
    u = (1 - np.cos(np.pi * t)) / 2
    secs = []
    for ui in u:
        w = width / 2 * (0.8 + 0.2 * np.sin(np.pi * min(ui * 1.35, 1.0)))
        h = height * (1 - toe_drop * np.clip((ui - 0.3) / 0.65, 0, 1) ** 1.5)
        e = 1.0
        if ui < 0.1:
            e = np.sqrt(max(1 - ((0.1 - ui) / 0.1) ** 2, 0.04))
        if ui > 0.78:
            e = np.sqrt(max(1 - ((ui - 0.78) / 0.22) ** 2, 0.04))
        a = np.linspace(0, TAU, N, endpoint=False)
        c, s_ = np.cos(a), np.sin(a)
        x = w * e * np.sign(c) * np.abs(c) ** (2 / n)
        y = h / 2 * (1 + np.sign(s_) * np.abs(s_) ** (2 / (n + 1.5)))
        y = h / 2 + (y - h / 2) * (0.6 + 0.4 * e)
        secs.append(np.stack([x, y, np.full(N, heel_z - ui * length)], 1))
    return loft(secs)
