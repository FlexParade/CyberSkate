#!/usr/bin/env python3
"""CyberSkate NPC + Rival Crew model generator (Pod 3 overflow, owner: 3D Environment & Prop Modeler).

Pure standard library (struct, json, math, pathlib, zlib). Re-run to rebuild everything:
    python3 models/npcs/generator/build_npc_models.py

Outputs (all under models/npcs/):
  glb/<id>.glb + glb/<id>_lod1.glb   skinned glTF 2.0, locked 16-bone humanoid (cyberskate_humanoid_16)
  textures/pal_<id>.png              64x64 palette (4x4 cells) matching TEXCOORD_0 slot hooks
  manifest.json                      detailed NPC manifest (bbox, sockets, tri counts, palettes, validation)

Conventions: right-handed, +Y up, -Z forward, 1 unit = 1 m, origin = ground between soles (bbox.min.y = 0).
Rest/bind pose = Pod 4 A-pose from rigging-motion/rigs/npc_<variant>_rig.json (exact TRS, arms 40 deg down).
"""
import json, math, struct, zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
NPC_DIR = HERE.parent
ROOT = NPC_DIR.parent.parent  # /workspace/CyberSkate
RIG_DIR = ROOT / "rigging-motion" / "rigs"
GLB_DIR = NPC_DIR / "glb"
TEX_DIR = NPC_DIR / "textures"
CORE = ["root", "hips", "chest", "head", "armL", "forearmL", "handL", "armR", "forearmR", "handR",
        "thighL", "shinL", "shoeL", "thighR", "shinR", "shoeR"]
SKELETON_ID = "cyberskate_humanoid_16"

# ---------------------------------------------------------------- palette slots (UV hooks)
SLOTS = ["skin", "hair", "primary", "secondary", "accent_a", "accent_b", "trim", "boots",
         "sole", "lens", "metal", "strap", "emissive_a", "emissive_b", "white", "ink"]
SLOT = {n: i for i, n in enumerate(SLOTS)}

def slot_uv(name):
    i = SLOT[name]
    return ((i % 4 + 0.5) / 4.0, (i // 4 + 0.5) / 4.0)

def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))

def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

# ---------------------------------------------------------------- math (row-major 4x4)
def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]

def mat_t(x, y, z):
    return [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]]

def mat_q(q):
    x, y, z, w = q
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0],
            [0, 0, 0, 1]]

def mat_euler(ex, ey, ez):  # degrees, THREE 'XYZ' order => Rx*Ry*Rz
    ax, ay, az = (math.radians(v) for v in (ex, ey, ez))
    rx = [[1, 0, 0, 0], [0, math.cos(ax), -math.sin(ax), 0], [0, math.sin(ax), math.cos(ax), 0], [0, 0, 0, 1]]
    ry = [[math.cos(ay), 0, math.sin(ay), 0], [0, 1, 0, 0], [-math.sin(ay), 0, math.cos(ay), 0], [0, 0, 0, 1]]
    rz = [[math.cos(az), -math.sin(az), 0, 0], [math.sin(az), math.cos(az), 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
    return mat_mul(mat_mul(rx, ry), rz)

def xform_p(m, p):
    return tuple(m[i][0] * p[0] + m[i][1] * p[1] + m[i][2] * p[2] + m[i][3] for i in range(3))

def xform_n(m, n):
    v = tuple(m[i][0] * n[0] + m[i][1] * n[1] + m[i][2] * n[2] for i in range(3))
    return norm(v)

def norm(v):
    l = math.sqrt(sum(c * c for c in v))
    return (0.0, 1.0, 0.0) if l < 1e-12 else tuple(c / l for c in v)

def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def dot(a, b): return sum(x * y for x, y in zip(a, b))

def mat_inv_rigid(m):  # rotation+translation inverse
    r = [[m[j][i] for j in range(3)] for i in range(3)]
    t = [m[0][3], m[1][3], m[2][3]]
    ti = [-sum(r[i][k] * t[k] for k in range(3)) for i in range(3)]
    return [[r[0][0], r[0][1], r[0][2], ti[0]], [r[1][0], r[1][1], r[1][2], ti[1]],
            [r[2][0], r[2][1], r[2][2], ti[2]], [0, 0, 0, 1]]

def col_major(m):
    return [m[r][c] for c in range(4) for r in range(4)]

# ---------------------------------------------------------------- rig
def load_rig(variant):
    data = json.loads((RIG_DIR / f"npc_{variant}_rig.json").read_text())
    bones = [b for b in data["bones"] if b["index"] < 16]
    assert [b["name"] for b in bones] == CORE, "core bone order mismatch vs RIG_SPEC"
    world = []
    for b in bones:
        local = mat_mul(mat_t(*b["translation"]), mat_q(b["rotation"]))
        world.append(local if b["parentIndex"] < 0 else mat_mul(world[b["parentIndex"]], local))
    sockets = [s for s in data["sockets"] if s["parent"] in CORE]
    return {"variant": variant, "data": data, "bones": bones, "world": world, "sockets": sockets,
            "scale": data["uniformScale"], "height": data["proportions"]["heightM"]}

def bone_segments(rig):
    w = rig["world"]; idx = {n: i for i, n in enumerate(CORE)}
    pos = lambda n: (w[idx[n]][0][3], w[idx[n]][1][3], w[idx[n]][2][3])
    s = rig["scale"]
    seg = {"hips": (pos("hips"), pos("chest")), "chest": (pos("chest"), pos("head")),
           "head": (pos("head"), tuple(a + b for a, b in zip(pos("head"), (0, 0.3 * s, 0))))}
    for side in "LR":
        seg["arm" + side] = (pos("arm" + side), pos("forearm" + side))
        seg["forearm" + side] = (pos("forearm" + side), pos("hand" + side))
        hp = pos("hand" + side)
        seg["hand" + side] = (hp, xform_p(w[idx["hand" + side]], (0, -0.1 * s, 0)))
        seg["thigh" + side] = (pos("thigh" + side), pos("shin" + side))
        seg["shin" + side] = (pos("shin" + side), pos("shoe" + side))
        sp = pos("shoe" + side)
        seg["shoe" + side] = (sp, (sp[0], sp[1] - 0.04 * s, sp[2] - 0.14 * s))
    return seg

NEIGH = {}
for i, n in enumerate(CORE):
    NEIGH.setdefault(n, set()).add(n)
for b_i, n in enumerate(CORE):
    pass
PARENT = {"hips": "root", "chest": "hips", "head": "chest", "armL": "chest", "forearmL": "armL", "handL": "forearmL",
          "armR": "chest", "forearmR": "armR", "handR": "forearmR", "thighL": "hips", "shinL": "thighL",
          "shoeL": "shinL", "thighR": "hips", "shinR": "thighR", "shoeR": "shinR"}
for c, p in PARENT.items():
    if p != "root":
        NEIGH[c].add(p); NEIGH[p].add(c)

def seg_dist(p, a, b):
    ab = sub(b, a); t = dot(sub(p, a), ab) / max(dot(ab, ab), 1e-12)
    t = max(0.0, min(1.0, t))
    q = tuple(a[i] + ab[i] * t for i in range(3))
    return math.sqrt(sum((p[i] - q[i]) ** 2 for i in range(3)))

def auto_weights(p, bone, segs, extra=()):
    cands = set(NEIGH[bone]) | set(extra)
    ws = []
    for c in cands:
        d = max(seg_dist(p, *segs[c]), 0.012)
        w = 1.0 / d ** 4
        if c == bone:
            w *= 3.0
        ws.append((w, c))
    ws.sort(reverse=True)
    ws = ws[:4]
    tot = sum(w for w, _ in ws)
    ws = [(w / tot, c) for w, c in ws if w / tot >= 0.02]
    tot = sum(w for w, _ in ws)
    return [(c, w / tot) for w, c in ws]

# ---------------------------------------------------------------- primitive geometry (local)
def loft(rings, segs, cap0=True, cap1=True, phase=0.0):
    """rings: list of (y, rx, rz[, cx, cz]); returns (positions, normals, tris) with smooth sides + flat caps."""
    P, T = [], []
    ring_idx = []
    for r in rings:
        y, rx, rz = r[0], r[1], r[2]
        cx = r[3] if len(r) > 3 else 0.0
        cz = r[4] if len(r) > 4 else 0.0
        if rx < 1e-6 and rz < 1e-6:
            ring_idx.append([len(P)]); P.append((cx, y, cz))
        else:
            ids = []
            for k in range(segs):
                a = 2 * math.pi * k / segs + phase
                ids.append(len(P)); P.append((cx + rx * math.sin(a), y, cz + rz * math.cos(a)))
            ring_idx.append(ids)
    up = rings[-1][0] >= rings[0][0]
    for a_ids, b_ids in zip(ring_idx, ring_idx[1:]):
        for k in range(segs):
            k1 = (k + 1) % segs
            if len(a_ids) == 1 and len(b_ids) == 1:
                continue
            if len(a_ids) == 1:
                tri = (a_ids[0], b_ids[k], b_ids[k1])
                T.append(tri if up else tri[::-1])
            elif len(b_ids) == 1:
                tri = (a_ids[k], b_ids[0], a_ids[k1])
                T.append(tri if up else tri[::-1])
            else:
                t1 = (a_ids[k], b_ids[k], b_ids[k1]); t2 = (a_ids[k], b_ids[k1], a_ids[k1])
                T.append(t1 if up else t1[::-1]); T.append(t2 if up else t2[::-1])
    # outward check: sides wound so that (b-a)x(c-a) points outward for CCW-from-outside
    N = smooth_normals(P, T)
    # caps (flat)
    def cap(ids, down):
        if len(ids) < 3:
            return
        base = len(P)
        nrm = (0.0, -1.0, 0.0) if down else (0.0, 1.0, 0.0)
        if not up:
            nrm = (0.0, -nrm[1], 0.0)
        cxs = sum(P[i][0] for i in ids) / len(ids); czs = sum(P[i][2] for i in ids) / len(ids)
        y = P[ids[0]][1]
        P.append((cxs, y, czs)); N.append(nrm)
        for i in ids:
            P.append(P[i]); N.append(nrm)
        for k in range(len(ids)):
            a, b = base + 1 + k, base + 1 + (k + 1) % len(ids)
            t = (base, b, a) if (nrm[1] < 0) else (base, a, b)
            T.append(t)
    if cap0: cap(ring_idx[0], True)
    if cap1: cap(ring_idx[-1], False)
    fix_winding(P, N, T)
    return P, N, T

def fix_winding(P, N, T):
    for i, (a, b, c) in enumerate(T):
        fn = cross(sub(P[b], P[a]), sub(P[c], P[a]))
        avg = tuple(N[a][j] + N[b][j] + N[c][j] for j in range(3))
        if dot(fn, avg) < 0:
            T[i] = (a, c, b)

def smooth_normals(P, T):
    acc = [[0.0, 0.0, 0.0] for _ in P]
    cen = tuple(sum(p[i] for p in P) / len(P) for i in range(3))
    for a, b, c in T:
        fn = cross(sub(P[b], P[a]), sub(P[c], P[a]))
        mid = tuple((P[a][i] + P[b][i] + P[c][i]) / 3 for i in range(3))
        out = sub(mid, (cen[0], mid[1], cen[2]))
        if dot(fn, out) < 0 and dot(out, out) > 1e-12:
            fn = tuple(-x for x in fn)
        for v in (a, b, c):
            for i in range(3):
                acc[v][i] += fn[i]
    out = []
    for i, n in enumerate(acc):
        if sum(x * x for x in n) < 1e-20:
            d = sub(P[i], cen); n = d if dot(d, d) > 1e-12 else (0, 1, 0)
        out.append(norm(n))
    return out

def ellipsoid(rx, ry, rz, segs, lat):
    rings = [(-ry, 0, 0)]
    for i in range(1, lat):
        th = math.pi * i / lat
        rings.append((-ry * math.cos(th), rx * math.sin(th), rz * math.sin(th)))
    rings.append((ry, 0, 0))
    P, T = [], []
    P, N, T = loft(rings, segs, cap0=False, cap1=False)
    # analytic normals for ellipsoids
    N = [norm((p[0] / (rx * rx), p[1] / (ry * ry), p[2] / (rz * rz))) for p in P]
    fix_winding(P, N, T)
    return P, N, T

def box(sx, sy, sz):
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    P, N, T = [], [], []
    faces = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, 1, 0), (0, 0, -1)),
             ((0, 1, 0), (0, 0, 1), (1, 0, 0)), ((0, -1, 0), (0, 0, -1), (1, 0, 0)),
             ((0, 0, 1), (1, 0, 0), (0, 1, 0)), ((0, 0, -1), (-1, 0, 0), (0, 1, 0))]
    for n, u, v in faces:
        base = len(P)
        for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            p = tuple(n[i] * (hx, hy, hz)[i] + u[i] * su * (hx, hy, hz)[i] + v[i] * sv * (hx, hy, hz)[i] for i in range(3))
            P.append(p); N.append(n)
        T += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
    fix_winding(P, N, T)
    return P, N, T

def cone(r, h, segs):
    return loft([(0, r, r), (h, 0, 0)], segs, cap0=True, cap1=False)

# ---------------------------------------------------------------- model builder
class Model:
    def __init__(self, rig, lod):
        self.rig, self.lod, self.s = rig, lod, rig["scale"]
        self.segs = bone_segments(rig)
        self.bidx = {n: i for i, n in enumerate(CORE)}
        self.verts = []  # (pos, nrm, uv, color, joints, weights)
        self.tris = {0: [], 1: []}
        self.palette = {}

    def S(self, v):
        return v * self.seg_q

    @property
    def seg_q(self):
        return 1.0

    def n(self, hi, lo):
        return hi if self.lod == 0 else lo

    def add(self, geom, bone, t=(0, 0, 0), r=(0, 0, 0), slot="primary", mat=0, rigid=False, extra=(), mirror=False):
        sides = [(bone, t, r)]
        if mirror:
            ob = bone[:-1] + ("R" if bone.endswith("L") else "L")
            sides.append((ob, (-t[0], t[1], t[2]), (r[0], -r[1], -r[2])))
        for bi, (bn, tt, rr) in enumerate(sides):
            P, N, T = geom
            if bi == 1:  # mirror geometry in X for the opposite side
                P = [(-p[0], p[1], p[2]) for p in P]; N = [(-q[0], q[1], q[2]) for q in N]
                T = [(a, c, b) for a, b, c in T]
            M = mat_mul(self.rig["world"][self.bidx[bn]], mat_mul(mat_t(*tt), mat_euler(*rr)))
            base = len(self.verts)
            uv = slot_uv(slot)
            col = self.palette[slot]
            for p, nn in zip(P, N):
                wp = xform_p(M, p); wn = xform_n(M, nn)
                if rigid:
                    jw = [(bn, 1.0)]
                else:
                    jw = auto_weights(wp, bn, self.segs, tuple(e[:-1] + ("R" if e.endswith("L") else "L") if (bi == 1 and e[-1] in "LR") else e for e in extra))
                self.verts.append((wp, wn, uv, col, jw))
            self.tris[mat] += [(a + base, b + base, c + base) for a, b, c in T]

    def tri_count(self):
        return len(self.tris[0]) + len(self.tris[1])

# ---------------------------------------------------------------- body kit
def body(m, st):
    """Shared stylized JSRF/BRC humanoid body. st = style dict."""
    s = m.s; q = m.n(12, 6); ql = m.n(8, 5)
    jb = st.get("jacket_bulk", 1.0); pb = st.get("pants_bulk", 1.0); bb = st.get("boot_bulk", 1.0)
    sw = m.rig["data"]["proportions"].get("shoulderWidth", 1.0)
    # pelvis
    m.add(loft([(-0.11 * s, 0.15 * s * pb, 0.11 * s * pb), (0.02 * s, 0.17 * s * pb, 0.12 * s * pb), (0.14 * s, 0.16 * s, 0.11 * s)], q), "hips", slot="secondary")
    # torso / jacket
    rings = [(-0.03 * s, 0.18 * s * jb, 0.125 * s * jb), (0.14 * s, 0.19 * s * jb, 0.13 * s * jb),
             (0.28 * s, 0.22 * s * jb * sw, 0.135 * s * jb), (0.37 * s, 0.17 * s * jb * sw, 0.11 * s * jb), (0.42 * s, 0.07 * s, 0.06 * s)]
    if m.lod: rings = [rings[0], rings[2], rings[4]]
    m.add(loft(rings, q), "chest", slot=st.get("torso_slot", "primary"))
    # jacket hem flare
    if st.get("hem", True):
        m.add(loft([(-0.02 * s, 0.195 * s * jb, 0.14 * s * jb), (0.05 * s, 0.195 * s * jb, 0.14 * s * jb)], q), "chest", t=(0, -0.0, 0), slot="trim")
    # neck + head
    m.add(loft([(-0.03 * s, 0.05 * s, 0.05 * s), (0.09 * s, 0.045 * s, 0.045 * s)], ql, cap0=False), "head", slot="skin")
    if not st.get("no_head", False):
        m.add(ellipsoid(0.105 * s, 0.15 * s, 0.115 * s, q, m.n(8, 5)), "head", t=(0, 0.19 * s, -0.005 * s), slot="skin", rigid=True)
    # arms
    m.add(loft([(0.04 * s, 0.07 * s * jb, 0.07 * s * jb), (-0.15 * s, 0.065 * s * jb, 0.065 * s * jb), (-0.31 * s, 0.055 * s * jb, 0.055 * s * jb)], ql), "armL", slot=st.get("sleeve_slot", "primary"), mirror=True)
    m.add(loft([(0.0, 0.055 * s * jb, 0.055 * s * jb), (-0.2 * s, 0.05 * s, 0.05 * s), (-0.25 * s, 0.058 * s * jb, 0.058 * s * jb), (-0.275 * s, 0.05 * s, 0.05 * s)] if m.lod == 0 else
                [(0.0, 0.055 * s * jb, 0.055 * s * jb), (-0.275 * s, 0.05 * s, 0.05 * s)], ql), "forearmL", slot=st.get("cuff_slot", "primary"), mirror=True)
    m.add(ellipsoid(0.045 * s, 0.065 * s, 0.032 * s, ql, m.n(5, 4)), "handL", t=(0, -0.055 * s, 0), slot=st.get("glove_slot", "strap"), mirror=True)
    # legs (baggy cargo pants)
    m.add(loft([(0.04 * s, 0.10 * s * pb, 0.10 * s * pb), (-0.2 * s, 0.095 * s * pb, 0.095 * s * pb), (-0.385 * s, 0.085 * s * pb, 0.085 * s * pb)], q), "thighL", slot="secondary", mirror=True)
    m.add(loft([(0.0, 0.085 * s * pb, 0.085 * s * pb), (-0.2 * s, 0.08 * s * pb, 0.08 * s * pb), (-0.29 * s, 0.085 * s * pb, 0.09 * s * pb)] if m.lod == 0 else
                [(0.0, 0.085 * s * pb, 0.085 * s * pb), (-0.29 * s, 0.085 * s * pb, 0.09 * s * pb)], q), "shinL", slot="secondary", mirror=True)
    if m.lod == 0 and st.get("cargo", True):
        m.add(box(0.05 * s, 0.11 * s, 0.09 * s), "thighL", t=(-0.09 * s * pb, -0.2 * s, 0), slot="accent_b", mirror=True)
    # chunky boots: sole + upper + toe cap + collar
    g = 0.06 * s  # ankle height
    m.add(box(0.125 * s * bb, 0.035 * s, 0.29 * s * bb), "shoeL", t=(0, -g + 0.0175 * s, -0.065 * s * bb), slot="sole", mirror=True)
    m.add(box(0.11 * s * bb, 0.075 * s, 0.25 * s * bb), "shoeL", t=(0, -g + 0.035 * s + 0.0375 * s, -0.055 * s * bb), slot="boots", mirror=True)
    if m.lod == 0:
        m.add(ellipsoid(0.056 * s * bb, 0.045 * s, 0.07 * s * bb, 8, 4), "shoeL", t=(0, -g + 0.06 * s, -0.17 * s * bb), slot="boots", mirror=True)
    m.add(loft([(0.0, 0.07 * s * bb, 0.075 * s * bb), (0.12 * s, 0.075 * s * bb, 0.08 * s * bb)], ql), "shoeL", t=(0, -0.0, 0.01 * s), slot=st.get("collar_slot", "boots"), mirror=True)

def neon_strip(m, bone, t, size, slot="emissive_a", r=(0, 0, 0), mirror=False):
    m.add(box(*size), bone, t=t, r=r, slot=slot, mat=1, rigid=True, mirror=mirror)

# ---------------------------------------------------------------- accessory kit
def hood(m, slot="primary"):
    s = m.s
    m.add(ellipsoid(0.13 * s, 0.09 * s, 0.09 * s, m.n(10, 6), m.n(5, 4)), "chest", t=(0, 0.40 * s, 0.10 * s), slot=slot)

def hood_up(m, slot="primary"):
    s = m.s
    m.add(ellipsoid(0.125 * s, 0.165 * s, 0.135 * s, m.n(12, 7), m.n(6, 4)), "head", t=(0, 0.2 * s, 0.02 * s), slot=slot, rigid=True)

def backpack(m, size=(0.28, 0.34, 0.13), slot="accent_a", straps=True):
    s = m.s
    m.add(box(size[0] * s, size[1] * s, size[2] * s), "chest", t=(0, 0.2 * s, 0.135 * s + size[2] * s / 2), slot=slot, rigid=True)
    if straps and m.lod == 0:
        m.add(box(0.035 * s, 0.32 * s, 0.025 * s), "chest", t=(-0.09 * s, 0.2 * s, -0.135 * s), r=(4, 0, 0), slot="strap", rigid=True, mirror=False)
        m.add(box(0.035 * s, 0.32 * s, 0.025 * s), "chest", t=(0.09 * s, 0.2 * s, -0.135 * s), r=(4, 0, 0), slot="strap", rigid=True)

def headphones(m, slot="accent_a", glow=True):
    s = m.s
    cup = loft([(-0.02 * s, 0.05 * s, 0.05 * s), (0.02 * s, 0.05 * s, 0.05 * s)], m.n(10, 6))
    m.add(cup, "head", t=(-0.115 * s, 0.19 * s, 0), r=(0, 0, 90), slot=slot, rigid=True)
    m.add(cup, "head", t=(0.115 * s, 0.19 * s, 0), r=(0, 0, 90), slot=slot, rigid=True)
    m.add(box(0.25 * s, 0.03 * s, 0.04 * s), "head", t=(0, 0.355 * s, 0), slot=slot, rigid=True)
    for sx in (-1, 1):
        m.add(box(0.03 * s, 0.13 * s, 0.04 * s), "head", t=(sx * 0.12 * s, 0.29 * s, 0), r=(0, 0, sx * -12), slot=slot, rigid=True)
    if glow and m.lod == 0:
        for sx in (-1, 1):
            neon_strip(m, "head", (sx * 0.138 * s, 0.19 * s, 0), (0.008 * s, 0.06 * s, 0.06 * s))

def visor(m, slot="lens", mat=1, w=0.22, h=0.06, z=-0.115, y=0.21):
    s = m.s
    m.add(box(w * s, h * s, 0.03 * s), "head", t=(0, y * s, z * s), r=(-6, 0, 0), slot=slot, mat=mat, rigid=True)

def helmet(m, slot="primary", visor_slot="emissive_a", r=1.12, open_face=True):
    s = m.s
    m.add(ellipsoid(0.105 * s * r, 0.15 * s * r * 0.95, 0.115 * s * r, m.n(14, 8), m.n(8, 5)), "head", t=(0, 0.205 * s, 0), slot=slot, rigid=True)
    m.add(box(0.2 * s * r, 0.07 * s, 0.05 * s), "head", t=(0, 0.19 * s, -0.115 * s * r), r=(-4, 0, 0), slot=visor_slot, mat=1, rigid=True)

def beanie(m, slot="accent_a"):
    s = m.s
    m.add(ellipsoid(0.112 * s, 0.11 * s, 0.122 * s, m.n(12, 7), m.n(5, 4)), "head", t=(0, 0.265 * s, 0), slot=slot, rigid=True)
    m.add(loft([(0, 0.117 * s, 0.127 * s), (0.04 * s, 0.117 * s, 0.127 * s)], m.n(12, 7)), "head", t=(0, 0.235 * s, 0), slot="trim", rigid=True)
    if m.lod == 0:
        m.add(ellipsoid(0.035 * s, 0.035 * s, 0.035 * s, 8, 4), "head", t=(0, 0.38 * s, 0), slot="trim", rigid=True)

def cap(m, slot="accent_a"):
    s = m.s
    m.add(ellipsoid(0.11 * s, 0.09 * s, 0.12 * s, m.n(12, 7), m.n(5, 4)), "head", t=(0, 0.27 * s, 0), slot=slot, rigid=True)
    m.add(box(0.17 * s, 0.015 * s, 0.11 * s), "head", t=(0, 0.25 * s, -0.15 * s), r=(-8, 0, 0), slot=slot, rigid=True)

def collar(m, slot="primary", flare=1.0, height=0.12):
    s = m.s
    m.add(loft([(0, 0.08 * s, 0.075 * s), (height * s, 0.10 * s * flare, 0.095 * s * flare)], m.n(12, 6), cap0=False), "chest", t=(0, 0.37 * s, 0.01 * s), slot=slot)

def long_coat(m, slot="primary", length=0.6, flare=1.0, split=False):
    s = m.s
    rings = [(0.08 * s, 0.185 * s, 0.135 * s), (-0.15 * s, 0.205 * s * flare, 0.155 * s * flare), (-(length) * s, 0.235 * s * flare, 0.18 * s * flare)]
    m.add(loft(rings, m.n(14, 8), cap0=False, cap1=True), "hips", slot=slot, extra=("thighL", "thighR"))

def shoulder_pads(m, slot="accent_a", size=1.0, trim=True):
    s = m.s
    m.add(ellipsoid(0.095 * s * size, 0.06 * s * size, 0.095 * s * size, m.n(10, 6), m.n(5, 4)), "armL", t=(-0.015 * s, 0.03 * s, 0), r=(0, 0, 0), slot=slot, mirror=True)
    if trim and m.lod == 0:
        neon_strip(m, "armL", (-0.02 * s, 0.0, -0.08 * s * size), (0.12 * s * size, 0.02 * s, 0.012 * s), slot="emissive_a", mirror=True)

def knee_pads(m, slot="accent_a"):
    s = m.s
    m.add(ellipsoid(0.065 * s, 0.07 * s, 0.045 * s, m.n(8, 6), m.n(5, 3)), "shinL", t=(0, 0.0, -0.075 * s), slot=slot, rigid=True, mirror=True)

def belt(m, slot="strap", pouches=2, buckle="metal"):
    s = m.s
    m.add(loft([(0.0, 0.175 * s, 0.125 * s), (0.05 * s, 0.175 * s, 0.125 * s)], m.n(12, 6), cap0=False, cap1=False), "hips", t=(0, 0.04 * s, 0), slot=slot)
    m.add(box(0.06 * s, 0.045 * s, 0.02 * s), "hips", t=(0, 0.065 * s, -0.13 * s), slot=buckle, rigid=True)
    if m.lod == 0:
        for i in range(pouches):
            x = (-0.15 + 0.3 * i / max(1, pouches - 1)) * s if pouches > 1 else 0.15 * s
            m.add(box(0.06 * s, 0.07 * s, 0.05 * s), "hips", t=(x, 0.04 * s, -0.08 * s), slot="accent_b", rigid=True)

def horns(m, slot="metal", n=2, length=0.16, spread=30, mat=0, y=0.3):
    s = m.s
    for sx in (-1, 1):
        m.add(cone(0.025 * s, length * s, m.n(6, 4)), "head", t=(sx * 0.08 * s, y * s, 0.0), r=(-25, 0, -sx * spread), slot=slot, mat=mat, rigid=True)

def antennae(m, tip_slot="emissive_b"):
    s = m.s
    for sx in (-1, 1):
        m.add(loft([(0, 0.008 * s, 0.008 * s), (0.2 * s, 0.006 * s, 0.006 * s)], m.n(6, 4)), "head", t=(sx * 0.09 * s, 0.3 * s, 0.02 * s), r=(0, 0, -sx * 12), slot="metal", rigid=True)
        m.add(ellipsoid(0.02 * s, 0.02 * s, 0.02 * s, m.n(6, 4), 3), "head", t=(sx * (0.09 + 0.2 * math.sin(math.radians(12))) * s, (0.3 + 0.2 * math.cos(math.radians(12))) * s, 0.02 * s), slot=tip_slot, mat=1, rigid=True)

def mohawk(m, slot="hair", n=5, h=0.12, mat=0, y0=0.34, zspan=0.2):
    s = m.s
    n = n if m.lod == 0 else max(3, n // 2)
    for i in range(n):
        z = (-zspan / 2 + zspan * i / (n - 1)) * s
        hh = h * s * (1.0 - 0.35 * abs(i - (n - 1) / 2) / ((n - 1) / 2))
        m.add(loft([(0, 0.03 * s, 0.045 * s), (hh, 0, 0)], 4), "head", t=(0, y0 * s - 0.02 * s, z), r=(-15 + 30 * i / (n - 1) * -1 + 15, 0, 0), slot=slot, mat=mat, rigid=True)

def spikes_hair(m, slot="hair", n=7):
    s = m.s
    n = n if m.lod == 0 else 4
    m.add(ellipsoid(0.112 * s, 0.1 * s, 0.123 * s, m.n(10, 6), m.n(4, 3)), "head", t=(0, 0.27 * s, 0.01 * s), slot=slot, rigid=True)
    for i in range(n):
        a = 2 * math.pi * i / n
        m.add(cone(0.04 * s, 0.14 * s, 4), "head", t=(math.sin(a) * 0.07 * s, 0.32 * s, math.cos(a) * 0.07 * s + 0.02 * s),
              r=(math.degrees(math.cos(a)) * 0.7, 0, -math.degrees(math.sin(a)) * 0.7), slot=slot, rigid=True)

def ponytail(m, slot="hair"):
    s = m.s
    rings = [(0, 0.045 * s, 0.045 * s), (-0.12 * s, 0.05 * s, 0.05 * s, 0, 0.04 * s), (-0.3 * s, 0.025 * s, 0.025 * s, 0, 0.1 * s), (-0.36 * s, 0, 0, 0, 0.12 * s)]
    m.add(loft(rings, m.n(8, 5), cap0=True, cap1=False), "head", t=(0, 0.36 * s, 0.09 * s), r=(-30, 0, 0), slot=slot, rigid=True)

def gas_mask(m):
    s = m.s
    m.add(loft([(0, 0.055 * s, 0.055 * s), (0.07 * s, 0.045 * s, 0.045 * s)], m.n(10, 6)), "head", t=(0, 0.12 * s, -0.1 * s), r=(-90, 0, 0), slot="metal", rigid=True)
    for sx in (-1, 1):
        m.add(loft([(0, 0.03 * s, 0.03 * s), (0.05 * s, 0.03 * s, 0.03 * s)], m.n(8, 5)), "head", t=(sx * 0.075 * s, 0.1 * s, -0.1 * s), r=(-90, 0, sx * 35), slot="accent_a", rigid=True)
        m.add(loft([(0, 0.032 * s, 0.032 * s), (0.03 * s, 0.032 * s, 0.032 * s)], m.n(10, 6)), "head", t=(sx * 0.045 * s, 0.23 * s, -0.1 * s), r=(-90, 0, 0), slot="lens", mat=1, rigid=True)

def wings(m, slot="emissive_a"):
    s = m.s
    for sx in (-1, 1):
        for k, (ang, ln) in enumerate(((35, 0.55), (15, 0.45), (55, 0.4))):
            if m.lod and k == 2:
                continue
            m.add(box(0.012 * s, ln * s, 0.13 * s), "chest", t=(sx * (0.12 + ln * 0.5 * math.sin(math.radians(ang))) * s, (0.28 + ln * 0.5 * math.cos(math.radians(ang))) * s, 0.2 * s),
                  r=(0, 0, -sx * ang), slot=slot, mat=1, rigid=True)

def battery_pack(m):
    s = m.s
    backpack(m, (0.26, 0.4, 0.15), slot="metal")
    cells = 3 if m.lod == 0 else 2
    for i in range(cells):
        y = (0.08 + 0.12 * i) * s
        for sx in ((-1, 1) if m.lod == 0 else (0,)):
            neon_strip(m, "chest", (sx * 0.065 * s, y, 0.29 * s), (0.09 * s, 0.08 * s, 0.03 * s), slot="emissive_a")

def satchel(m, slot="accent_b"):
    s = m.s
    m.add(box(0.22 * s, 0.16 * s, 0.07 * s), "hips", t=(0.2 * s, 0.03 * s, 0.03 * s), slot=slot, rigid=True)
    m.add(box(0.035 * s, 0.6 * s, 0.02 * s), "chest", t=(0.0, 0.2 * s, -0.14 * s), r=(0, 0, -38), slot="strap", rigid=True)

def wrist_guard(m, slot="metal"):
    s = m.s
    m.add(loft([(0, 0.06 * s, 0.06 * s), (0.09 * s, 0.062 * s, 0.062 * s)], m.n(10, 6)), "forearmL", t=(0, -0.26 * s, 0), slot=slot, mirror=True)

def oni_mask(m):
    s = m.s
    m.add(box(0.2 * s, 0.24 * s, 0.04 * s), "head", t=(0, 0.19 * s, -0.12 * s), slot="emissive_b", mat=1, rigid=True)
    horns(m, slot="emissive_b", length=0.14, spread=20, mat=1, y=0.32)

def crown_fins(m, slot="trim", big=False):
    s = m.s
    k = 1.4 if big else 1.0
    for sx in (-1, 1):
        m.add(box(0.02 * s, 0.16 * s * k, 0.08 * s), "head", t=(sx * 0.11 * s, 0.36 * s, 0.02 * s), r=(-20, 0, -sx * 30), slot=slot, rigid=True)
        if big and m.lod == 0:
            m.add(box(0.02 * s, 0.12 * s, 0.06 * s), "head", t=(sx * 0.06 * s, 0.42 * s, 0.04 * s), r=(-25, 0, -sx * 12), slot=slot, rigid=True)
    m.add(box(0.025 * s, 0.1 * s * k, 0.05 * s), "head", t=(0, 0.36 * s, -0.11 * s), r=(15, 0, 0), slot=slot, rigid=True)

def puffer_bands(m, slot="primary"):
    s = m.s
    for y in ((0.06, 0.2, 0.32) if m.lod == 0 else (0.2,)):
        m.add(loft([(0, 0.225 * s, 0.16 * s), (0.045 * s, 0.235 * s, 0.17 * s), (0.09 * s, 0.225 * s, 0.16 * s)], m.n(12, 7), cap0=False, cap1=False), "chest", t=(0, y * s, 0), slot=slot)

def coat_tails(m, slot="primary"):
    long_coat(m, slot=slot, length=0.72, flare=1.15)

# ---------------------------------------------------------------- roster
# NOTE ids: this kit is the instancing/LOD tier (<=2 materials, LOD0+LOD1, core-16 skin). The 3D Character &
# Gear Modeler ships hero-detail meshes in models/npcs/*.glb with ids npc_rival_<faction>_<role> /
# npc_police_enforcer / npc_pedestrian; our ids (npc_crew_*, npc_police_patrol, npc_civilian_*) never collide.
# Faction colorways = Pod 2 official palettes (assets/asset_manifest.json -> factions.*.palette)
FACTIONS = {
    "iron_tide": {"name": "Iron Tide", "tagline": "Dockyard Heavies", "concept": "assets/concepts/rival_iron_tide.jpg", "gear": "skateboard",
                  "colors": {"hazard_yellow": "#F4C40F", "crimson": "#9E1B24", "deep_navy": "#1A2E5A", "glowing_teal": "#00E5CC"}},
    "neon_phantoms": {"name": "Neon Phantoms", "tagline": "Phantoms", "concept": "assets/concepts/rival_neon_phantoms.jpg", "gear": "inline_skates",
                      "colors": {"obsidian_black": "#14161A", "electric_cyan": "#00D8FF", "hot_magenta": "#FF0084", "white": "#F8FAFC"}},
    "sky_reapers": {"name": "Sky Reapers", "tagline": "Reapers", "concept": "assets/concepts/rival_sky_reapers.jpg", "gear": "inline_skates",
                    "colors": {"royal_violet": "#5B2BE0", "crisp_white": "#F8FAFC", "metallic_gold": "#D4AF37", "midnight_indigo": "#17154A"}},
    "volt_vandals": {"name": "Volt Vandals", "tagline": "Vandals", "concept": "assets/concepts/rival_volt_vandals.jpg", "gear": "inline_skates",
                     "colors": {"acid_lime": "#B8FF00", "electric_orange": "#FF5E00", "gunmetal_grey": "#6D7278", "charcoal_black": "#17191C"}},
}

def pal(**kw):
    base = {"skin": "#C68A62", "hair": "#16141C", "primary": "#1C2838", "secondary": "#24182C", "accent_a": "#3DF0FF",
            "accent_b": "#2E3646", "trim": "#FF3D8A", "boots": "#F8FAFC", "sole": "#07090F", "lens": "#3DF0FF",
            "metal": "#5A6170", "strap": "#101318", "emissive_a": "#3DF0FF", "emissive_b": "#FF3D8A", "white": "#FFF1E0", "ink": "#07090F"}
    base.update(kw)
    return base

def b_civ_a(m):
    body(m, {"jacket_bulk": 1.12, "pants_bulk": 1.0})
    hood(m); backpack(m, slot="accent_b"); headphones(m, slot="trim")
    if m.lod == 0:
        m.add(box(0.12 * m.s, 0.02 * m.s, 0.01 * m.s), "chest", t=(0, 0.18 * m.s, -0.16 * m.s), slot="white", rigid=True)  # chest print

def b_civ_b(m):
    body(m, {"jacket_bulk": 1.0, "pants_bulk": 0.92, "hem": False})
    long_coat(m, slot="primary", length=0.58)
    collar(m, slot="primary", flare=1.15)
    visor(m, slot="emissive_a", w=0.23, h=0.05, y=0.215)
    satchel(m, slot="accent_b")
    if m.lod == 0:
        m.add(ellipsoid(0.11 * m.s, 0.09 * m.s, 0.12 * m.s, 10, 4), "head", t=(0, 0.28 * m.s, 0.01 * m.s), slot="hair", rigid=True)
        neon_strip(m, "chest", (0.0, 0.2 * m.s, -0.135 * m.s), (0.015 * m.s, 0.26 * m.s, 0.01 * m.s), slot="emissive_a")  # vest seam

def b_civ_c(m):
    body(m, {"jacket_bulk": 1.25, "pants_bulk": 1.18, "boot_bulk": 1.25})
    collar(m, slot="primary", flare=1.25, height=0.1)
    beanie(m, slot="accent_a")
    if m.lod == 0:
        m.add(box(0.2 * m.s, 0.12 * m.s, 0.02 * m.s), "chest", t=(0, 0.12 * m.s, -0.17 * m.s), slot="trim", rigid=True)  # coat patch pocket

def b_police(m):
    body(m, {"jacket_bulk": 1.15, "pants_bulk": 1.05, "boot_bulk": 1.15, "glove_slot": "strap"})
    helmet(m, slot="primary", visor_slot="emissive_a", r=1.15)
    shoulder_pads(m, slot="accent_b", size=1.25)
    belt(m, slot="strap", pouches=3)
    wrist_guard(m, slot="metal")
    knee_pads(m, slot="accent_b")
    s = m.s
    m.add(box(0.3 * s, 0.26 * s, 0.05 * s), "chest", t=(0, 0.19 * s, -0.135 * s), slot="accent_b")  # chest armor plate
    neon_strip(m, "chest", (0, 0.27 * s, -0.163 * s), (0.28 * s, 0.025 * s, 0.01 * s), slot="emissive_b")  # warning stripe
    if m.lod == 0:
        neon_strip(m, "head", (0, 0.36 * s, 0), (0.03 * s, 0.03 * s, 0.22 * s), slot="emissive_b")  # helmet light bar
        m.add(box(0.05 * s, 0.06 * s, 0.015 * s), "chest", t=(-0.1 * s, 0.3 * s, -0.165 * s), slot="metal", rigid=True)  # badge
        m.add(box(0.05 * s, 0.09 * s, 0.03 * s), "chest", t=(0.13 * s, 0.35 * s, -0.12 * s), slot="strap", rigid=True)  # radio

CREW = {
    ("iron_tide", "member"): lambda m: (body(m, {"jacket_bulk": 1.18, "pants_bulk": 1.15, "boot_bulk": 1.2}), hood(m, "secondary"), hood_up(m, "secondary"), gas_mask(m),
                                         knee_pads(m, "accent_b"), belt(m, pouches=2),
                                         neon_strip(m, "chest", (0, 0.3 * m.s, -0.15 * m.s), (0.3 * m.s, 0.02 * m.s, 0.01 * m.s), slot="emissive_a")),
    ("iron_tide", "leader"): lambda m: (body(m, {"jacket_bulk": 1.32, "pants_bulk": 1.2, "boot_bulk": 1.3, "sleeve_slot": "skin"}), collar(m, "primary", 1.45, 0.16),
                                         spikes_hair(m), gas_mask(m), shoulder_pads(m, "primary", 1.3, trim=False), knee_pads(m, "metal"),
                                         belt(m, pouches=3), wrist_guard(m, "metal"),
                                         neon_strip(m, "head", (0, 0.23 * m.s, -0.137 * m.s), (0.13 * m.s, 0.035 * m.s, 0.01 * m.s), slot="emissive_b"),
                                         neon_strip(m, "chest", (0, 0.3 * m.s, -0.17 * m.s), (0.36 * m.s, 0.025 * m.s, 0.01 * m.s), slot="emissive_a")),
    ("neon_phantoms", "member"): lambda m: (body(m, {"jacket_bulk": 1.1, "pants_bulk": 1.1}), hood(m), helmet(m, "primary", "emissive_a", 1.13),
                                             neon_strip(m, "chest", (0.0, 0.2 * m.s, -0.14 * m.s), (0.012 * m.s, 0.3 * m.s, 0.01 * m.s), slot="emissive_a"),
                                             neon_strip(m, "thighL", (-0.105 * m.s * 1.1, -0.2 * m.s, 0), (0.01 * m.s, 0.3 * m.s, 0.015 * m.s), slot="emissive_a", mirror=True)),
    ("neon_phantoms", "leader"): lambda m: (body(m, {"jacket_bulk": 1.12, "pants_bulk": 1.15, "hem": False}), coat_tails(m, "primary"), collar(m, "primary", 1.3, 0.14),
                                             oni_mask(m), ponytail(m, "trim"), belt(m, slot="trim", pouches=2),
                                             neon_strip(m, "chest", (0, 0.2 * m.s, -0.14 * m.s), (0.16 * m.s, 0.16 * m.s, 0.01 * m.s), slot="emissive_b"),
                                             neon_strip(m, "thighL", (-0.11 * m.s * 1.15, -0.2 * m.s, 0), (0.01 * m.s, 0.3 * m.s, 0.015 * m.s), slot="emissive_b", mirror=True)),
    ("sky_reapers", "member"): lambda m: (body(m, {"jacket_bulk": 1.05, "pants_bulk": 1.12, "boot_bulk": 1.15, "sleeve_slot": "primary"}),
                                           helmet(m, "white", "emissive_a", 1.12), crown_fins(m, "trim"), collar(m, "white", 1.2, 0.12), belt(m, slot="accent_a", pouches=0),
                                           m.add(box(0.36 * m.s, 0.1 * m.s, 0.27 * m.s), "chest", t=(0, 0.28 * m.s, 0), slot="white") if m.lod == 0 else None),
    ("sky_reapers", "leader"): lambda m: (body(m, {"jacket_bulk": 1.1, "pants_bulk": 1.15, "boot_bulk": 1.2}), helmet(m, "white", "emissive_a", 1.15),
                                           crown_fins(m, "trim", big=True), collar(m, "white", 1.35, 0.15), wings(m, "emissive_a"), belt(m, slot="trim", pouches=0),
                                           shoulder_pads(m, "white", 1.1), m.add(box(0.38 * m.s, 0.1 * m.s, 0.28 * m.s), "chest", t=(0, 0.28 * m.s, 0), slot="white")),
    ("volt_vandals", "member"): lambda m: (body(m, {"jacket_bulk": 1.15, "pants_bulk": 1.1, "boot_bulk": 1.15}), helmet(m, "secondary", "emissive_b", 1.13),
                                            antennae(m, "emissive_b"), mohawk(m, "hair", 5, 0.1, mat=0, y0=0.36), knee_pads(m, "accent_a"), belt(m, pouches=2),
                                            m.add(box(0.06 * m.s, 0.06 * m.s, 0.015 * m.s), "chest", t=(-0.1 * m.s, 0.28 * m.s, -0.17 * m.s), slot="accent_a", rigid=True) if m.lod == 0 else None),
    ("volt_vandals", "leader"): lambda m: (body(m, {"jacket_bulk": 1.38, "pants_bulk": 1.15, "boot_bulk": 1.25}), puffer_bands(m, "primary"), collar(m, "primary", 1.4, 0.13),
                                            helmet(m, "secondary", "emissive_b", 1.15), antennae(m, "emissive_b"), mohawk(m, "hair", 7, 0.16, mat=0, y0=0.36, zspan=0.26),
                                            battery_pack(m), belt(m, pouches=2),
                                            neon_strip(m, "thighL", (-0.1 * m.s * 1.15, -0.2 * m.s, 0), (0.01 * m.s, 0.34 * m.s, 0.015 * m.s), slot="emissive_a", mirror=True)),
}

FPAL = {
    ("iron_tide", "member"): pal(primary="#9E1B24", secondary="#1A2E5A", accent_a="#F4C40F", accent_b="#2A3A78", trim="#F4C40F", boots="#8E1A22", sole="#2A1A12",
                                 lens="#F4C40F", metal="#7A7F86", strap="#14161C", emissive_a="#F4C40F", emissive_b="#00E5CC", hair="#2A2A2A"),
    ("iron_tide", "leader"): pal(primary="#9E1B24", secondary="#1A2E5A", accent_a="#F4C40F", accent_b="#2A3A78", trim="#F4C40F", boots="#8E1A22", sole="#F4C40F",
                                 lens="#00E5CC", metal="#7A7F86", strap="#14161C", emissive_a="#F4C40F", emissive_b="#00E5CC", hair="#9E1B24", skin="#B07A55"),
    ("neon_phantoms", "member"): pal(primary="#14161A", secondary="#14161A", accent_a="#00D8FF", accent_b="#22222A", trim="#00D8FF", boots="#1A1A20", sole="#00D8FF",
                                     lens="#00D8FF", metal="#2A2A33", strap="#0B0B0E", emissive_a="#00D8FF", emissive_b="#FF0084"),
    ("neon_phantoms", "leader"): pal(primary="#14161A", secondary="#14161A", accent_a="#FF0084", accent_b="#22222A", trim="#FF0084", boots="#1A1A20", sole="#FF0084",
                                     lens="#FF0084", metal="#2A2A33", strap="#0B0B0E", emissive_a="#00D8FF", emissive_b="#FF0084", hair="#3A1030"),
    ("sky_reapers", "member"): pal(primary="#5B2BE0", secondary="#17154A", accent_a="#5B2BE0", accent_b="#F8FAFC", trim="#D4AF37", boots="#F8FAFC", sole="#5B2BE0",
                                   lens="#5B2BE0", metal="#D4AF37", strap="#5B2BE0", emissive_a="#8A5CFF", emissive_b="#D4AF37", white="#F8FAFC"),
    ("sky_reapers", "leader"): pal(primary="#5B2BE0", secondary="#17154A", accent_a="#5B2BE0", accent_b="#F8FAFC", trim="#D4AF37", boots="#F8FAFC", sole="#D4AF37",
                                   lens="#5B2BE0", metal="#D4AF37", strap="#5B2BE0", emissive_a="#A98BFF", emissive_b="#D4AF37", white="#F8FAFC"),
    ("volt_vandals", "member"): pal(primary="#6D7278", secondary="#55585D", accent_a="#B8FF00", accent_b="#3E4045", trim="#FF5E00", boots="#3A3C40", sole="#B8FF00",
                                    lens="#FF5E00", metal="#8A8D92", strap="#17191C", emissive_a="#B8FF00", emissive_b="#FF5E00", hair="#B8FF00"),
    ("volt_vandals", "leader"): pal(primary="#FF5E00", secondary="#17191C", accent_a="#B8FF00", accent_b="#2E3034", trim="#B8FF00", boots="#3A3C40", sole="#B8FF00",
                                    lens="#FF5E00", metal="#6D7278", strap="#17191C", emissive_a="#B8FF00", emissive_b="#FF5E00", hair="#B8FF00"),
}

ROSTER = [
    {"id": "npc_civilian_a", "role": "civilian", "faction": "civilian", "rig": "civilian", "build": b_civ_a, "instancing_group": "npc_crowd_civilian_a",
     "title": "Street commuter (hoodie, backpack, glowing headphones)", "budget": (3500, 1000),
     "palette": pal(primary="#2F6F8F", secondary="#2A3140", accent_b="#E0A23A", trim="#FF3D8A", boots="#F2F2F2", strap="#1A1F28", emissive_a="#FF3D8A", hair="#1A1410")},
    {"id": "npc_civilian_b", "role": "civilian", "faction": "civilian", "rig": "civilian", "build": b_civ_b, "instancing_group": "npc_crowd_civilian_b",
     "title": "Cyber-tech worker (trench coat, tech visor, satchel)", "budget": (3500, 1000),
     "palette": pal(primary="#3A3F4A", secondary="#1C2230", accent_b="#5A3A22", trim="#3DF0FF", boots="#202430", sole="#3DF0FF", emissive_a="#3DF0FF", skin="#E2B48E", hair="#4A2E1C")},
    {"id": "npc_civilian_c", "role": "civilian", "faction": "civilian", "rig": "civilian", "build": b_civ_c, "instancing_group": "npc_crowd_civilian_c",
     "title": "Night-market local (oversized street coat, beanie, chunky sneakers)", "budget": (3500, 1000),
     "palette": pal(primary="#8B3A2E", secondary="#2B2B33", accent_a="#FFB83D", trim="#8BFF3D", boots="#FFB83D", sole="#F2F2F2", skin="#8A5A3C")},
    {"id": "npc_police_patrol", "pairs_with": "npc_police_enforcer", "role": "police", "faction": "police", "rig": "police_enforcer", "build": b_police, "instancing_group": "npc_police_patrol",
     "title": "CyberSkate Police Enforcer (visor helmet, armored pads, tactical belt, baton wrist socket)", "budget": (3500, 1000),
     "palette": pal(primary="#1A2236", secondary="#161B28", accent_b="#2B3550", trim="#FFB83D", boots="#10131A", sole="#FFB83D", metal="#7A8394",
                    emissive_a="#FFB83D", emissive_b="#FF3B3B", lens="#FFB83D", strap="#0C0F15")},
]
for fac, info in FACTIONS.items():
    for role in ("member", "leader"):
        ROSTER.append({"id": f"npc_crew_{fac}_{role}", "pairs_with": f"npc_rival_{fac}_{role}", "role": f"rival_crew_{role}", "faction": fac,
                       "rig": "rival_skater", "build": CREW[(fac, role)], "palette": FPAL[(fac, role)],
                       "instancing_group": f"npc_crew_{fac}_member" if role == "member" else None,
                       "title": f"{info['name']} rival crew {role} ({info['tagline']}; concept {info['concept']})",
                       "budget": (3500, 1000) if role == "member" else (4500, 1200)})

# ---------------------------------------------------------------- GLB writer
def build(entry, rig, lod):
    m = Model(rig, lod)
    m.palette = {k: hexrgb(v) for k, v in entry["palette"].items()}
    entry["build"](m)
    return m

def write_glb(path, entry, m, rig, lod):
    bidx = m.bidx
    pos = [v[0] for v in m.verts]; nrm = [v[1] for v in m.verts]; uvs = [v[2] for v in m.verts]
    cols = [v[3] for v in m.verts]
    joints, weights = [], []
    for v in m.verts:
        jw = v[4] + [(None, 0.0)] * (4 - len(v[4]))
        joints.append([bidx[j] if j else 0 for j, _ in jw]); weights.append([w for _, w in jw])
    nv = len(pos)
    assert nv < 65536
    blob = bytearray(); views = []; accessors = []

    def add_view(data, target=None):
        while len(blob) % 4: blob.append(0)
        off = len(blob); blob.extend(data)
        v = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
        if target: v["target"] = target
        views.append(v); return len(views) - 1

    def add_acc(data, ctype, count, typ, target=None, mn=None, mx=None, normalized=False):
        a = {"bufferView": add_view(data, target), "componentType": ctype, "count": count, "type": typ}
        if mn is not None: a["min"], a["max"] = mn, mx
        if normalized: a["normalized"] = True
        accessors.append(a); return len(accessors) - 1

    mn = [min(p[i] for p in pos) for i in range(3)]; mx = [max(p[i] for p in pos) for i in range(3)]
    a_pos = add_acc(struct.pack(f"<{nv*3}f", *[c for p in pos for c in p]), 5126, nv, "VEC3", 34962, mn, mx)
    a_nrm = add_acc(struct.pack(f"<{nv*3}f", *[c for p in nrm for c in p]), 5126, nv, "VEC3", 34962)
    a_uv = add_acc(struct.pack(f"<{nv*2}f", *[c for p in uvs for c in p]), 5126, nv, "VEC2", 34962)
    a_col = add_acc(struct.pack(f"<{nv*4}f", *[c for p in cols for c in (srgb_to_lin(p[0]), srgb_to_lin(p[1]), srgb_to_lin(p[2]), 1.0)]), 5126, nv, "VEC4", 34962)
    a_j = add_acc(struct.pack(f"<{nv*4}B", *[c for p in joints for c in p]), 5121, nv, "VEC4", 34962)
    a_w = add_acc(struct.pack(f"<{nv*4}f", *[c for p in weights for c in p]), 5126, nv, "VEC4", 34962)
    prims = []
    used_mats = [k for k in (0, 1) if m.tris[k]]
    for k in used_mats:
        idx = [i for t in m.tris[k] for i in t]
        a_i = add_acc(struct.pack(f"<{len(idx)}H", *idx), 5123, len(idx), "SCALAR", 34963)
        prims.append({"attributes": {"POSITION": a_pos, "NORMAL": a_nrm, "TEXCOORD_0": a_uv, "COLOR_0": a_col, "JOINTS_0": a_j, "WEIGHTS_0": a_w},
                      "indices": a_i, "material": used_mats.index(k), "mode": 4})
    ibm = []
    for w in rig["world"]:
        ibm += col_major(mat_inv_rigid(w))
    a_ibm = add_acc(struct.pack(f"<{len(ibm)}f", *ibm), 5126, 16, "MAT4")

    pal_hook = f"cyberskate.npc.palette.{entry['faction']}" + ("" if entry["faction"] in ("civilian", "police") else f".{entry['role'].split('_')[-1]}")
    materials_all = [
        {"name": f"{entry['id']}_body", "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.0, "roughnessFactor": 0.85},
         "extras": {"hook": pal_hook, "shading": "cel_toon_ramp_3band", "ink_outline": {"color": "#07090F", "scale": 0.05},
                    "palette_texture": f"textures/pal_{entry['id']}.png", "palette_uv": "TEXCOORD_0 = palette cell center (4x4 grid)",
                    "vertex_colors": "COLOR_0 holds default colorway (linear)"}},
        {"name": f"{entry['id']}_neon", "doubleSided": True, "emissiveFactor": [srgb_to_lin(c) for c in m.palette["emissive_a"]],
         "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.0, "roughnessFactor": 1.0},
         "extensions": {"KHR_materials_unlit": {}},
         "extras": {"hook": pal_hook + ".emissive", "bloom": True, "slots": ["emissive_a", "emissive_b", "lens"]}},
    ]
    materials = [materials_all[k] for k in used_mats]
    nodes = []
    for b in rig["bones"]:
        n = {"name": b["name"], "translation": b["translation"], "rotation": b["rotation"]}
        nodes.append(n)
    for i, b in enumerate(rig["bones"]):
        ch = [j for j, c in enumerate(rig["bones"]) if c["parentIndex"] == i]
        if ch: nodes[i]["children"] = ch
    socket_names = entry.get("sockets") or SOCKETS[entry["role"]]
    for sk in rig["sockets"]:
        if sk["name"] in socket_names:
            nodes.append({"name": sk["name"], "translation": sk["translation"], "rotation": sk.get("rotation", [0, 0, 0, 1]), "extras": {"socket": True}})
            p = bidx[sk["parent"]]
            nodes[p].setdefault("children", []).append(len(nodes) - 1)
    mesh_node = len(nodes)
    nodes.append({"name": f"{entry['id']}_mesh" + ("_lod1" if lod else ""), "mesh": 0, "skin": 0})
    gltf = {
        "asset": {"version": "2.0", "generator": "CyberSkate build_npc_models.py (Pod 3 Environment & Prop Modeler)",
                  "extras": {"id": entry["id"], "lod": lod, "skeleton": SKELETON_ID, "rig_profile": f"npc_{rig['variant']}",
                             "units": "meters", "up": "+Y", "forward": "-Z", "pivot": "bottom-center Y=0", "rest_pose": "A-pose (Pod 4 RIG_SPEC)"}},
        "extensionsUsed": ["KHR_materials_unlit"] if 1 in used_mats else [],
        "scene": 0, "scenes": [{"name": entry["id"], "nodes": [0, mesh_node]}],
        "nodes": nodes,
        "skins": [{"name": SKELETON_ID, "joints": list(range(16)), "skeleton": 0, "inverseBindMatrices": a_ibm}],
        "meshes": [{"name": entry["id"], "primitives": prims}],
        "materials": materials,
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}],
    }
    if not gltf["extensionsUsed"]: del gltf["extensionsUsed"]
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    while len(blob) % 4: blob.append(0)
    total = 12 + 8 + len(js) + 8 + len(blob)
    out = struct.pack("<III", 0x46546C67, 2, total) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob)
    path.write_bytes(out)
    return {"bbox": {"min": [round(v, 4) for v in mn], "max": [round(v, 4) for v in mx]}, "verts": nv,
            "materials": [mt["name"] for mt in materials], "sockets": [n["name"] for n in nodes if n.get("extras", {}).get("socket")]}

SOCKETS = {
    "civilian": ["socket_hat", "socket_accessory_back", "socket_headphones", "socket_face", "socket_camera_target"],
    "police": ["socket_hat", "socket_face", "socket_police_badge", "socket_police_radio", "socket_baton", "socket_wrist_L", "socket_grip_R", "socket_grip_L", "socket_camera_target"],
    "rival_crew_member": ["socket_board", "socket_board_carry", "socket_board_back", "socket_blade_L", "socket_blade_R", "socket_grind_L", "socket_grind_R", "socket_spraycan_R", "socket_hat", "socket_face", "socket_camera_target"],
    "rival_crew_leader": ["socket_board", "socket_board_carry", "socket_board_back", "socket_blade_L", "socket_blade_R", "socket_grind_L", "socket_grind_R", "socket_spraycan_R", "socket_hat", "socket_face", "socket_accessory_back", "socket_vfx_aura", "socket_vfx_hand_L", "socket_vfx_hand_R", "socket_camera_target"],
}

# ---------------------------------------------------------------- PNG palette writer
def write_png(path, palette):
    W = H = 64
    rows = []
    for y in range(H):
        row = bytearray([0])
        for x in range(W):
            slot = (y // 16) * 4 + (x // 16)
            r, g, b = hexrgb(palette[SLOTS[slot]])
            row += bytes([round(r * 255), round(g * 255), round(b * 255)])
        rows.append(bytes(row))
    raw = b"".join(rows)
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)

# ---------------------------------------------------------------- validator (independent re-parse of the written GLB)
def validate_glb(path, rig, budget):
    errs = []
    b = path.read_bytes()
    magic, ver, length = struct.unpack_from("<III", b, 0)
    if magic != 0x46546C67: errs.append("bad magic")
    if ver != 2: errs.append("bad version")
    if length != len(b): errs.append("length mismatch")
    jl, jt = struct.unpack_from("<II", b, 12)
    if jt != 0x4E4F534A or jl % 4: errs.append("json chunk bad/unaligned")
    g = json.loads(b[20:20 + jl])
    bl, bt = struct.unpack_from("<II", b, 20 + jl)
    if bt != 0x004E4942 or bl % 4: errs.append("bin chunk bad/unaligned")
    binb = b[28 + jl:28 + jl + bl]
    if g["buffers"][0]["byteLength"] > bl: errs.append("buffer > bin chunk")
    fmt = {5126: ("f", 4), 5123: ("H", 2), 5121: ("B", 1)}
    ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    def read(ai):
        a = g["accessors"][ai]; v = g["bufferViews"][a["bufferView"]]
        f, sz = fmt[a["componentType"]]; n = a["count"] * ncomp[a["type"]]
        off = v["byteOffset"] + a.get("byteOffset", 0)
        if off % sz: errs.append(f"accessor {ai} misaligned")
        if off + n * sz > len(binb): errs.append(f"accessor {ai} out of range")
        vals = struct.unpack_from(f"<{n}{f}", binb, off); k = ncomp[a["type"]]
        return [vals[i:i + k] for i in range(0, n, k)]
    skin = g["skins"][0]
    names = [g["nodes"][j]["name"] for j in skin["joints"]]
    if names != CORE: errs.append("joint names/order != cyberskate_humanoid_16")
    for i, bone in enumerate(rig["bones"]):
        node = g["nodes"][skin["joints"][i]]
        if any(abs(x - y) > 1e-6 for x, y in zip(node["translation"], bone["translation"])): errs.append(f"{bone['name']} translation != rig")
        if any(abs(x - y) > 1e-6 for x, y in zip(node["rotation"], bone["rotation"])): errs.append(f"{bone['name']} rotation != rig")
        if bone["parentIndex"] >= 0 and i not in g["nodes"][skin["joints"][bone["parentIndex"]]].get("children", []): errs.append(f"{bone['name']} parent mismatch")
    if g["nodes"][skin["skeleton"]]["name"] != "root": errs.append("skin.skeleton != root")
    ibm = read(skin["inverseBindMatrices"])
    for i, w in enumerate(rig["world"]):
        prod = mat_mul([[ibm[i][c * 4 + r] for c in range(4)] for r in range(4)], w)
        if any(abs(prod[r][c] - (1.0 if r == c else 0.0)) > 1e-4 for r in range(4) for c in range(4)): errs.append(f"IBM {i} not inverse of bind")
    tris = 0; mats = set()
    for p in g["meshes"][0]["primitives"]:
        at = p["attributes"]
        P = read(at["POSITION"]); N = read(at["NORMAL"]); U = read(at["TEXCOORD_0"]); J = read(at["JOINTS_0"]); W = read(at["WEIGHTS_0"]); I = read(p["indices"])
        mats.add(p["material"])
        tris += len(I) // 3
        if len(I) % 3: errs.append("index count not multiple of 3")
        if any(i[0] >= len(P) for i in I): errs.append("index out of range")
        for arr, nm in ((P, "pos"), (N, "nrm"), (U, "uv"), (W, "w")):
            if any(not math.isfinite(c) for v in arr for c in v): errs.append(f"non-finite {nm}")
        if any(abs(math.sqrt(sum(c * c for c in n)) - 1) > 1e-3 for n in N): errs.append("non-unit normal")
        if any(abs(sum(w) - 1.0) > 1e-3 or min(w) < 0 for w in W): errs.append("weights not normalized")
        if any(j >= 16 for v in J for j in v): errs.append("joint index out of range")
        if any(J[k][c] == 0 and W[k][c] > 0 for k in range(len(J)) for c in range(4)): errs.append("weight on non-deform root")
        ymin = min(v[1] for v in P); ymax = max(v[1] for v in P)
        xs = [v[0] for v in P]; zs = [v[2] for v in P]
    if len(mats) > 2: errs.append(">2 materials")
    if abs(ymin) > 1e-4: errs.append(f"pivot: min Y {ymin:.4f} != 0")
    if abs((max(xs) + min(xs)) / 2) > 0.02: errs.append("not centered on X")
    if not (1.65 <= ymax <= 2.15): errs.append(f"height {ymax:.3f} out of range")
    if tris > budget: errs.append(f"tri budget {tris}>{budget}")
    return {"ok": not errs, "errors": sorted(set(errs)), "tri_count": tris, "height_m": round(ymax, 4), "materials": len(mats)}

# ---------------------------------------------------------------- main
def main():
    GLB_DIR.mkdir(parents=True, exist_ok=True); TEX_DIR.mkdir(parents=True, exist_ok=True)
    rigs = {}
    results = []
    for e in ROSTER:
        rig = rigs.setdefault(e["rig"], load_rig(e["rig"]))
        rec = {"id": e["id"], "title": e["title"], "role": e["role"], "faction": e["faction"], "pairs_with": e.get("pairs_with"),
               "rig_profile": f"npc_{e['rig']}", "rig_file": f"rigging-motion/rigs/npc_{e['rig']}_rig.glb", "rig_height_m": rig["height"],
               "instancing_group": e["instancing_group"], "palette": e["palette"], "palette_texture": f"npcs/textures/pal_{e['id']}.png", "lods": []}
        for lod in (0, 1):
            m = build(e, rig, lod)
            fn = GLB_DIR / (e["id"] + ("_lod1" if lod else "") + ".glb")
            info = write_glb(fn, e, m, rig, lod)
            val = validate_glb(fn, rig, e["budget"][lod])
            rec["lods"].append({"level": lod, "path": f"npcs/glb/{fn.name}", "tri_count": val["tri_count"], "budget": e["budget"][lod],
                                "verts": info["verts"], "bbox": info["bbox"], "materials": info["materials"], "sockets": info["sockets"],
                                "bytes": fn.stat().st_size, "validation": val})
            print(f"{fn.name:44s} tris={val['tri_count']:5d}/{e['budget'][lod]} h={val['height_m']:.3f} mats={val['materials']} {'OK' if val['ok'] else 'FAIL ' + str(val['errors'])}")
        write_png(TEX_DIR / f"pal_{e['id']}.png", e["palette"])
        results.append(rec)
    manifest = {
        "schema": "cyberskate.npc.manifest/1", "owner": "3D Environment & Prop Modeler (Pod 3 overflow, routed by Executive Producer)",
        "generator": "models/npcs/generator/build_npc_models.py", "skeleton": SKELETON_ID,
        "skeleton_source": ["rigging-motion/RIG_SPEC.md", "rigging-motion/skeleton-spec.json", "rigging-motion/rigs/npc_*_rig.json"],
        "core_bones": CORE, "conventions": {"handedness": "right", "up": "+Y", "forward": "-Z", "units": "m", "pivot": "bottom-center, bbox.min.y = 0", "rest_pose": "A-pose per RIG_SPEC (arms 40 deg)"},
        "palette_slots": SLOTS, "palette_uv_grid": "4x4 cells; slot i -> uv ((i%4+0.5)/4, (i//4+0.5)/4); textures 64x64 PNG, 16 px per cell",
        "factions": FACTIONS, "lod_distances_m": {"lod0": 35, "lod1": 90},
        "models": results,
        "all_valid": all(l["validation"]["ok"] for r in results for l in r["lods"]),
    }
    (NPC_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2))
    write_three_data(results, rigs)
    print("ALL VALID" if manifest["all_valid"] else "VALIDATION FAILURES")
    return manifest

def write_three_data(results, rigs):
    """Emit three/npc_data.js (generated) consumed by the hand-written three/index.js."""
    rig_out = {}
    for k, r in rigs.items():
        rig_out[f"npc_{k}"] = {"heightM": r["height"], "bones": [{"name": b["name"], "parent": b["parentIndex"], "t": b["translation"], "q": b["rotation"]} for b in r["bones"]],
                               "sockets": [{"name": so["name"], "parent": so["parent"], "t": so["translation"]} for so in r["sockets"]]}
    roster = []
    for r in results:
        roster.append({"id": r["id"], "pairsWith": r["pairs_with"], "role": r["role"], "faction": r["faction"], "rig": r["rig_profile"],
                       "instancingGroup": r["instancing_group"], "palette": r["palette"],
                       "lods": [{"level": l["level"], "file": l["path"].split("/")[-1], "triangles": l["tri_count"], "maxDistance": 35 if l["level"] == 0 else 90} for l in r["lods"]],
                       "bbox": r["lods"][0]["bbox"], "sockets": r["lods"][0]["sockets"]})
    js = ("// GENERATED by models/npcs/generator/build_npc_models.py - do not hand-edit.\n"
          f"export const SKELETON_ID = {json.dumps(SKELETON_ID)};\n"
          f"export const CORE_BONES = {json.dumps(CORE)};\n"
          f"export const PALETTE_SLOTS = {json.dumps(SLOTS)};\n"
          f"export const NPC_RIGS = {json.dumps(rig_out)};\n"
          f"export const NPC_FACTIONS = {json.dumps(FACTIONS)};\n"
          f"export const NPC_ROSTER = {json.dumps(roster)};\n")
    (NPC_DIR / "three" / "npc_data.js").write_text(js)

if __name__ == "__main__":
    main()
