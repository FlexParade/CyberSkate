#!/usr/bin/env python3
"""generate_props.py - CyberSkate modular gameplay & street props pack (Pod 3 overflow).

Author : Audio Director (Assets Pod) - overflow for Pod 3 / 3D Models, routed by Executive Producer.
Spec   : docs/VISION_AND_SPECS.md v1.4 (JSRF / Bomb Rush Cyberfunk north star) + section 2D.

Deterministic, dependency-light (numpy only) binary glTF 2.0 writer. For every prop it emits
  models/props/glb/<id>.glb        LOD0 (hero, < 25-35 m)
  models/props/glb/<id>_lod1.glb   LOD1 (mid range)
matching the models/environment convention (<id>.glb + <id>_lod1.glb, lod_levels[] in the manifest).

Conventions (identical to models/environment/manifest.json):
  right-handed, +Y up, -Z forward, 1 unit = 1 m,
  pivot = base centre: bbox min Y = 0, bbox centred on X and Z.
Cel / ink-outline friendly: flat-shaded facets with hard edges between bands, vibrant vertex-colour
palette on ONE shared "body" material + ONE emissive "neon" material (<= 2 materials => GPU instancing
ready per section 2D). Gameplay metadata is embedded in node extras.cyberskate
(GLTFLoader -> object.userData.cyberskate) and mirrored in models/props/manifest.json.

Does NOT touch models/environment/ or models/scripts/.
Usage: python3 models/props/generate_props.py [--out models/props]
"""
import argparse
import json
import math
import os
import struct

import numpy as np

VERSION = "1.0.0"
GENERATOR = "models/props/generate_props.py v" + VERSION
TAU = math.tau

# ----------------------------------------------------------------------------- palette
PAL = {
    "ink": "#07090F", "slate": "#2A3242", "slate_dark": "#1B2130", "steel": "#8A94A6",
    "steel_light": "#C3CBD8", "white": "#F2F5FF", "cyan": "#00E5FF", "magenta": "#FF2BD6",
    "yellow": "#FFD400", "orange": "#FF6A1A", "lime": "#7CFF4F", "red": "#FF2A4D",
    "violet": "#8A3BFF", "gold": "#FFB800", "tar": "#232831", "rust": "#B4532A",
    "teal": "#14B8A6",
}


def srgb_to_linear(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin(hexstr):
    h = hexstr.lstrip("#")
    return [round(float(v), 6) for v in srgb_to_linear([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])]


# ----------------------------------------------------------------------------- transforms
def mat_T(x=0.0, y=0.0, z=0.0):
    m = np.eye(4); m[:3, 3] = (x, y, z); return m


def mat_S(x, y=None, z=None):
    y = x if y is None else y; z = x if z is None else z
    return np.diag([x, y, z, 1.0])


def mat_R(axis, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a); m = np.eye(4)
    if axis == "x": m[1:3, 1:3] = [[c, -s], [s, c]]
    elif axis == "y": m[0, 0], m[0, 2], m[2, 0], m[2, 2] = c, s, -s, c
    else: m[0:2, 0:2] = [[c, -s], [s, c]]
    return m


def chain(*ms):
    out = np.eye(4)
    for m in ms:
        out = out @ m
    return out


# ----------------------------------------------------------------------------- mesh accumulator
class Part:
    """Triangle soup for one material with per-vertex position / normal / colour."""

    def __init__(self):
        self.p, self.n, self.c, self.i = [], [], [], []

    def add(self, P, N, C, I):
        base = len(self.p)
        self.p.extend(P); self.n.extend(N); self.c.extend(C)
        self.i.extend([base + k for k in I])


class Model:
    def __init__(self):
        self.parts = {"body": Part(), "neon": Part()}

    def emit(self, mat, P, N, I, color, M=None):
        P = np.asarray(P, float); N = np.asarray(N, float)
        if M is not None:
            P = (np.c_[P, np.ones(len(P))] @ M.T)[:, :3]
            NM = np.linalg.inv(M[:3, :3]).T
            N = N @ NM.T
        ln = np.linalg.norm(N, axis=1, keepdims=True); ln[ln < 1e-12] = 1
        N = N / ln
        col = lin(color) if isinstance(color, str) else color
        self.parts[mat].add(P.tolist(), N.tolist(), [col] * len(P), list(I))

    # ---- primitives (all flat or banded => crisp cel edges) -------------------------------
    def box(self, mat, color, size, M=None, center=(0, 0, 0)):
        hx, hy, hz = (s / 2 for s in size); cx, cy, cz = center
        faces = [((1, 0, 0), [(1, -1, 1), (1, -1, -1), (1, 1, -1), (1, 1, 1)]),
                 ((-1, 0, 0), [(-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)]),
                 ((0, 1, 0), [(-1, 1, 1), (1, 1, 1), (1, 1, -1), (-1, 1, -1)]),
                 ((0, -1, 0), [(-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)]),
                 ((0, 0, 1), [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]),
                 ((0, 0, -1), [(1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)])]
        P, N, I = [], [], []
        for n, quad in faces:
            b = len(P)
            for sx, sy, sz in quad:
                P.append((cx + sx * hx, cy + sy * hy, cz + sz * hz)); N.append(n)
            I += [b, b + 1, b + 2, b, b + 2, b + 3]
        self.emit(mat, P, N, I, color, M)

    def prism(self, mat, color, poly, y0, y1, M=None, top_scale=1.0, top_offset=(0.0, 0.0)):
        """Convex polygon (XZ, CCW seen from +Y) extruded y0..y1, optional tapered top (bevel)."""
        poly = [tuple(p) for p in poly]
        if _area(poly) < 0: poly = poly[::-1]
        cx = sum(p[0] for p in poly) / len(poly); cz = sum(p[1] for p in poly) / len(poly)
        top = [(cx + (x - cx) * top_scale + top_offset[0], cz + (z - cz) * top_scale + top_offset[1]) for x, z in poly]
        P, N, I = [], [], []
        k = len(poly)
        for j in range(k):  # sides
            a, b = poly[j], poly[(j + 1) % k]; ta, tb = top[j], top[(j + 1) % k]
            q = [(a[0], y0, a[1]), (b[0], y0, b[1]), (tb[0], y1, tb[1]), (ta[0], y1, ta[1])]
            n = _tri_normal(q[0], q[2], q[1])
            base = len(P); P += q; N += [n] * 4
            I += [base, base + 2, base + 1, base, base + 3, base + 2]
        base = len(P)  # top cap
        for x, z in top: P.append((x, y1, z)); N.append((0, 1, 0))
        for j in range(1, k - 1): I += [base, base + j + 1, base + j]
        base = len(P)  # bottom cap
        for x, z in poly: P.append((x, y0, z)); N.append((0, -1, 0))
        for j in range(1, k - 1): I += [base, base + j, base + j + 1]
        self.emit(mat, P, N, _fix_winding(P, N, I), color, M)

    def lathe(self, mat, color, profile, seg=16, M=None, smooth=True):
        """Revolve [(r, y), ...] about +Y. Each profile band gets its own vertices (hard band edges)."""
        P, N, I = [], [], []
        for (r0, y0), (r1, y1) in zip(profile[:-1], profile[1:]):
            dr, dy = r1 - r0, y1 - y0
            ln = math.hypot(dr, dy) or 1.0
            nr, ny = dy / ln, -dr / ln  # outward normal in (r, y)
            base = len(P)
            for s in range(seg + 1):
                a = TAU * (s % seg) / seg; ca, sa = math.cos(a), math.sin(a)
                am = TAU * (s % seg + 0.5) / seg
                for r, y in ((r0, y0), (r1, y1)):
                    P.append((r * ca, y, -r * sa))
                    if smooth: N.append((nr * ca, ny, -nr * sa))
                    else: N.append((nr * math.cos(am), ny, -nr * math.sin(am)))
            for s in range(seg):
                a0, b0, a1, b1 = base + 2 * s, base + 2 * s + 1, base + 2 * s + 2, base + 2 * s + 3
                if r0 > 1e-9: I += [a0, a1, b1]
                if r1 > 1e-9: I += [a0, b1, b0]
        if not smooth:  # rebuild as true flat facets
            P2, N2, I2 = [], [], []
            for t in range(0, len(I), 3):
                tri = [P[I[t]], P[I[t + 1]], P[I[t + 2]]]
                n = _tri_normal(*tri); b = len(P2); P2 += tri; N2 += [n] * 3; I2 += [b, b + 1, b + 2]
            P, N, I = P2, N2, I2
        self.emit(mat, P, N, _fix_winding(P, N, I), color, M)

    def cylinder(self, mat, color, r, h, seg=16, M=None, r_top=None, y0=0.0, smooth=True):
        rt = r if r_top is None else r_top
        self.lathe(mat, color, [(0, y0), (r, y0), (rt, y0 + h), (0, y0 + h)], seg, M, smooth)

    def torus(self, mat, color, R, r, seg=24, sides=6, M=None):
        P, N, I = [], [], []
        for i in range(seg + 1):
            u = TAU * (i % seg) / seg; cu, su = math.cos(u), math.sin(u)
            for j in range(sides + 1):
                v = TAU * (j % sides) / sides; cv, sv = math.cos(v), math.sin(v)
                P.append(((R + r * cv) * cu, r * sv, -(R + r * cv) * su)); N.append((cv * cu, sv, -cv * su))
        w = sides + 1
        for i in range(seg):
            for j in range(sides):
                a, b, c, d = i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1
                I += [a, b, c, a, c, d]
        self.emit(mat, P, N, _fix_winding(P, N, I), color, M)

    def tri_count(self):
        return sum(len(p.i) // 3 for p in self.parts.values())

    def vert_count(self):
        return sum(len(p.p) for p in self.parts.values())

    def bbox(self):
        pts = np.array([v for p in self.parts.values() for v in p.p])
        return pts.min(0), pts.max(0)

    def recenter(self):
        mn, mx = self.bbox()
        off = np.array([-(mn[0] + mx[0]) / 2, -mn[1], -(mn[2] + mx[2]) / 2])
        for p in self.parts.values():
            if p.p: p.p = (np.array(p.p) + off).tolist()
        return off


def _area(poly):
    return 0.5 * sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly)))


def _tri_normal(a, b, c):
    a, b, c = map(np.asarray, (a, b, c)); n = np.cross(b - a, c - a); l = np.linalg.norm(n)
    return tuple((n / l).tolist()) if l > 1e-12 else (0.0, 1.0, 0.0)


def _fix_winding(P, N, I):
    """Ensure CCW triangles face along their vertex normals (glTF front face)."""
    out = []
    for t in range(0, len(I), 3):
        a, b, c = I[t:t + 3]
        fn = np.cross(np.subtract(P[b], P[a]), np.subtract(P[c], P[a]))
        if np.linalg.norm(fn) < 1e-14: continue
        vn = np.add(np.add(N[a], N[b]), N[c])
        out += [a, c, b] if np.dot(fn, vn) < 0 else [a, b, c]
    return out


def chevron(m, mat, color, cx, cz, w, depth, thick, y0, y1, M=None):
    """Forward (-Z) pointing chevron made of two convex parallelograms (clean ink silhouette)."""
    hw = w / 2
    left = [(cx - hw, cz + depth / 2), (cx - hw + thick, cz + depth / 2), (cx + thick / 2, cz - depth / 2), (cx - thick / 2, cz - depth / 2)]
    right = [(cx + hw - thick, cz + depth / 2), (cx + hw, cz + depth / 2), (cx + thick / 2, cz - depth / 2), (cx - thick / 2, cz - depth / 2)]
    m.prism(mat, color, left, y0, y1, M)
    m.prism(mat, color, right, y0, y1, M)


def octagon(hw, hd, ch):
    return [(-hw + ch, -hd), (hw - ch, -hd), (hw, -hd + ch), (hw, hd - ch), (hw - ch, hd), (-hw + ch, hd), (-hw, hd - ch), (-hw, -hd + ch)]


def rect(hw, hd, cx=0.0, cz=0.0):
    return [(cx - hw, cz - hd), (cx + hw, cz - hd), (cx + hw, cz + hd), (cx - hw, cz + hd)]


# ----------------------------------------------------------------------------- prop builders
# Each builder(lod) -> (Model, neon_hex, meta). lod 0 = hero, lod 1 = reduced (fewer segments, details dropped).

def b_spray_can(lod, body_col="cyan", label_col="magenta", neon="cyan", variant="standard"):
    m = Model(); seg = 20 if lod == 0 else 8
    # hover pickup pad (hex plinth with bevelled top + neon rim)
    hexp = [(0.42 * math.cos(TAU * k / 6 + TAU / 12), -0.42 * math.sin(TAU * k / 6 + TAU / 12)) for k in range(6)]
    m.prism("body", PAL["slate_dark"], hexp, 0.0, 0.07, top_scale=0.86)
    m.cylinder("body", PAL["ink"], 0.31, 0.012, seg=seg, y0=0.06)  # inset well
    m.torus("neon", PAL[neon], 0.30, 0.022, seg=seg + 4, sides=6 if lod == 0 else 3, M=chain(mat_T(0, 0.075, 0), mat_S(1, 0.6, 1)))  # neon rim ring
    # can (floats above the pad: lowest point y=0.42)
    cy = 0.42
    prof = [(0, cy), (0.085, cy), (0.095, cy + 0.015), (0.095, cy + 0.27), (0.07, cy + 0.32), (0.035, cy + 0.335), (0, cy + 0.335)]
    m.lathe("body", PAL[body_col], prof, seg)
    m.cylinder("body", PAL[label_col], 0.098, 0.11, seg=seg, y0=cy + 0.09)  # label band
    m.cylinder("body", PAL["white"], 0.03, 0.04, seg=max(6, seg // 2), y0=cy + 0.335)  # cap
    m.box("body", PAL["ink"], (0.02, 0.018, 0.035), center=(0, cy + 0.385, -0.02))  # nozzle (sprays -Z)
    # halo ring orbiting the can (pickup read at distance)
    m.torus("neon", PAL[neon], 0.24, 0.018, seg=28 if lod == 0 else 10, sides=6 if lod == 0 else 3, M=chain(mat_T(0, cy + 0.17, 0), mat_R("x", 18)))
    if lod == 0:
        for k in range(4):  # sparkle diamonds
            a = TAU * k / 4 + TAU / 8
            m.box("neon", PAL[neon], (0.04, 0.04, 0.04), M=chain(mat_T(0.3 * math.cos(a), cy + 0.36, -0.3 * math.sin(a)), mat_R("y", 45), mat_R("x", 45)))
    refill = {"standard": 0.40, "magenta": 0.40, "gold": 1.00}[variant]
    meta = {
        "pickup": {"type": "paint_refill", "paintTankRefill": refill, "respawnSec": 20 if variant != "gold" else 90,
                   "hoverAnim": {"bobAmplitudeM": 0.06, "bobHz": 0.8, "spinDegPerSec": 120, "node": "can+halo"},
                   "audioCue": "spray_can_shake", "collectCue": "combo_up"},
        "colliders": [{"type": "box", "colliderType": "Trigger", "center": [0.0, 0.6, 0.0], "size": [0.9, 1.2, 0.9], "yaw": 0.0}],
    }
    return m, PAL[neon], meta


def b_boost_pad(lod):
    m = Model()
    W, L = 2.0, 3.0
    m.prism("body", PAL["slate_dark"], octagon(W / 2, L / 2, 0.18), 0.0, 0.07, top_scale=0.94)  # bevelled plate
    m.prism("body", PAL["ink"], octagon(W / 2 - 0.16, L / 2 - 0.16, 0.12), 0.07, 0.085)  # recessed field
    n = 3 if lod == 0 else 2
    for k in range(n):
        cz = 0.85 - k * (1.7 / max(1, n - 1))
        chevron(m, "neon", PAL["cyan"], 0.0, cz, 1.3, 0.55, 0.2, 0.085, 0.105)
    if lod == 0:  # side neon rails + corner bolts
        for sx in (-1, 1):
            m.box("neon", PAL["magenta"], (0.05, 0.03, L - 0.6), center=(sx * (W / 2 - 0.09), 0.085, 0))
            for sz in (-1, 1):
                m.cylinder("body", PAL["steel"], 0.04, 0.02, seg=6, y0=0.07, M=mat_T(sx * 0.72, 0, sz * 1.22))
    meta = {
        "boost": {"type": "speed_boost", "direction": [0.0, 0.0, -1.0], "addSpeedMps": 8.0, "maxSpeedMps": 24.0,
                  "durationSec": 0.6, "boostTankRefill": 0.15, "audioCue": "boost", "fxAlias": "boost"},
        "colliders": [{"type": "box", "colliderType": "Static", "center": [0.0, 0.04, 0.0], "size": [W, 0.08, L], "yaw": 0.0},
                      {"type": "box", "colliderType": "Trigger", "center": [0.0, 0.35, 0.0], "size": [W, 0.6, L], "yaw": 0.0}],
    }
    return m, PAL["cyan"], meta


def b_jump_pad(lod):
    m = Model()
    W, L, H = 2.0, 2.4, 0.6
    # kicker wedge ascending toward -Z: side profile is a right triangle (+Z low lip, -Z high lip)
    hw = W / 2
    P = [(-hw, 0, L / 2), (hw, 0, L / 2), (hw, 0, -L / 2), (-hw, 0, -L / 2), (-hw, H, -L / 2), (hw, H, -L / 2)]
    faces = [((0, 1, 2, 3), "slate_dark"), ((3, 2, 5, 4), "slate"), ((0, 3, 4), "slate"), ((1, 5, 2), "slate"), ((0, 4, 5, 1), "magenta")]
    for idx, col in faces:
        pts = [P[i] for i in idx]
        tris = [0, 1, 2] if len(idx) == 3 else [0, 1, 2, 0, 2, 3]
        n = _tri_normal(pts[0], pts[1], pts[2])
        cen = np.mean(pts, 0); 
        if np.dot(n, cen - np.array([0, H / 3, 0])) < 0: n = tuple(-np.array(n))
        m.emit("body", pts, [n] * len(pts), _fix_winding(pts, [n] * len(pts), tris), PAL[col])
    slope = math.degrees(math.atan2(H, L))
    sm = chain(mat_T(0, 0, L / 2), mat_R("x", slope), mat_T(0, 0.004, 0))  # slope frame: local -Z up the ramp
    n = 3 if lod == 0 else 2
    ramp_len = math.hypot(L, H)
    for k in range(n):
        cz = -(0.45 + k * ((ramp_len - 0.9) / max(1, n - 1)))
        chevron(m, "neon", PAL["yellow"], 0.0, cz, 1.2, 0.45, 0.18, 0.0, 0.02, M=sm)
    m.box("neon", PAL["cyan"], (W, 0.06, 0.08), center=(0, H - 0.03, -L / 2 + 0.04))  # neon coping lip
    if lod == 0:
        m.box("body", PAL["steel_light"], (W + 0.02, 0.05, 0.05), center=(0, 0.025, L / 2 - 0.025))  # entry plate
        for sx in (-1, 1):
            m.box("body", PAL["ink"], (0.04, H * 0.8, 0.06), center=(sx * (hw + 0.005), H * 0.45, -L / 2 + 0.2))
    nvec = [0.0, round(math.cos(math.radians(slope)), 5), round(math.sin(math.radians(slope)), 5)]
    meta = {
        "rampSurfaces": [{"name": "jump_pad_surface", "type": "linear", "width": W,
                          "samples": [{"p": [0.0, 0.0, L / 2], "n": nvec}, {"p": [0.0, H, -L / 2], "n": nvec}],
                          "height": H, "length": L, "slopeDeg": round(slope, 2), "ascendDir": [0.0, 0, -1.0]}],
        "launch": {"type": "jump_pad", "launchVelocityMps": [0.0, 9.5, -6.0], "airTimeSec": 1.1, "trickWindow": True,
                   "audioCue": "jump", "landCue": "land"},
        "colliders": [{"type": "box", "colliderType": "Trigger", "center": [0.0, H + 0.25, -L / 2 + 0.2], "size": [W, 0.5, 0.5], "yaw": 0.0}],
    }
    return m, PAL["yellow"], meta


RAIL_Y = 0.55  # VISION_AND_SPECS canonical rail height


def b_rail_cap(lod, kind):
    m = Model(); seg = 16 if lod == 0 else 6
    neon = PAL["lime"] if kind == "entry" else PAL["red"]
    m.prism("body", PAL["slate_dark"], octagon(0.24, 0.24, 0.07), 0.0, 0.05, top_scale=0.85)  # base plate
    m.prism("body", PAL["steel"], octagon(0.07, 0.07, 0.02), 0.05, RAIL_Y - 0.07)  # stanchion
    m.box("body", PAL["yellow"], (0.15, 0.06, 0.15), center=(0, RAIL_Y - 0.12, 0))  # hazard collar
    # rail stub along -Z (rail continues toward -Z for entry, toward +Z for exit)
    d = -1 if kind == "entry" else 1
    rail_len = 0.6
    rm = chain(mat_T(0, RAIL_Y, 0), mat_R("x", 90 * d))  # +Y lathe axis -> rail direction
    m.cylinder("body", PAL["steel_light"], 0.05, rail_len, seg=seg, M=rm)
    # bevelled end-cap housing on the open end (toward +Z for entry, -Z for exit)
    cm = chain(mat_T(0, RAIL_Y, 0), mat_R("x", -90 * d))
    m.lathe("body", PAL["ink"], [(0, 0), (0.075, 0), (0.075, 0.06), (0.055, 0.1), (0, 0.11)], seg, M=cm)
    m.cylinder("neon", neon, 0.078, 0.025, seg=seg, y0=0.015, M=cm)  # neon tip ring
    if kind == "entry":  # forward arrow on top of housing, pointing along the rail (-Z)
        chevron(m, "neon", neon, 0.0, -0.02, 0.12, 0.08, 0.035, RAIL_Y + 0.07, RAIL_Y + 0.085)
    else:  # spark deflector fins flaring out of the exit cap
        for sx in (-1, 1):
            m.box("body", PAL["orange"], (0.02, 0.09, 0.12), M=chain(mat_T(sx * 0.07, RAIL_Y, -0.05), mat_R("y", sx * 20)))
    if lod == 0:
        for k in range(4):
            a = TAU * k / 4 + TAU / 8
            m.cylinder("body", PAL["steel_light"], 0.018, 0.02, seg=6, y0=0.05, M=mat_T(0.17 * math.cos(a), 0, 0.17 * math.sin(a)))
    # spline runs in travel direction (-Z): entry cap tip -> rail stub end; exit rail stub start -> cap tip
    z0, z1 = (0.0, -rail_len) if kind == "entry" else (rail_len, 0.0)
    meta = {
        "railCap": {"role": kind, "railHeightM": RAIL_Y, "railRadiusM": 0.05, "connectsAlong": [0.0, 0.0, float(d)],
                    "connectorPoint": [0.0, RAIL_Y, round(d * rail_len, 4)], "snapToAssets": ["rail_straight_flat", "rail_straight_tall", "rail_neon_plaza", "rail_curved_arc", "rail_stair_kinked"],
                    "audioCue": "rail_land" if kind == "entry" else "rail_spark", "sparkFx": kind == "exit"},
        "grindSplines": [{"name": f"cap_{kind}", "kind": "rail", "points": [[0.0, RAIL_Y, z0], [0.0, RAIL_Y, z1]],
                          "radius": 0.05, "contactOffsetY": 0.05, "length": rail_len, "snapRadius": 1.35, "grindSpeed": 14.0,
                          "closed": False, "interpolation": "linear"}],
        "colliders": [{"type": "box", "colliderType": "Static", "center": [0.0, (RAIL_Y - 0.05) / 2, 0.0], "size": [0.48, RAIL_Y - 0.05, 0.48], "yaw": 0.0},
                      {"type": "capsuleChain", "colliderType": "GrindRail", "spline": f"cap_{kind}", "radius": 0.05}],
    }
    return m, neon, meta


def b_cone(lod):
    m = Model(); seg = 16 if lod == 0 else 6
    m.prism("body", PAL["ink"], octagon(0.2, 0.2, 0.06), 0.0, 0.035)
    m.lathe("body", PAL["orange"], [(0, 0.035), (0.15, 0.035), (0.035, 0.72), (0.022, 0.74), (0, 0.74)], seg)
    # two retro-reflective neon bands (slightly proud of the cone surface)
    def r_at(y): return 0.15 + (0.035 - 0.15) * (y - 0.035) / (0.72 - 0.035)
    bands = [(0.22, 0.30), (0.44, 0.50)] if lod == 0 else [(0.22, 0.30)]
    for ya, yb in bands:
        m.lathe("neon", PAL["cyan"], [(0, ya), (r_at(ya) + 0.006, ya), (r_at(yb) + 0.006, yb), (0, yb)], seg)
    meta = {"physics": {"type": "dynamic_knockable", "massKg": 2.5, "knockImpulse": 4.0, "respawnSec": 15, "audioCue": "bail"},
            "colliders": [{"type": "box", "colliderType": "Dynamic", "center": [0.0, 0.37, 0.0], "size": [0.32, 0.74, 0.32], "yaw": 0.0}]}
    return m, PAL["cyan"], meta


def b_barricade(lod):
    m = Model()
    W, H = 1.8, 1.05
    for sx in (-1, 1):  # A-frame legs + feet
        x = sx * (W / 2 - 0.15)
        m.box("body", PAL["slate_dark"], (0.12, 0.08, 0.6), center=(x, 0.04, 0))
        for sz in (-1, 1):
            m.box("body", PAL["steel"], (0.06, H - 0.02, 0.06), M=chain(mat_T(x, 0.0, sz * 0.22), mat_R("x", sz * 12), mat_T(0, (H - 0.02) / 2, 0)))
    # hazard-striped top board (alternating yellow / ink segments - crisp diagonal-free stripes)
    nseg = 9 if lod == 0 else 3
    sw = W / nseg
    for k in range(nseg):
        col = PAL["yellow"] if (k % 2 == 0) else PAL["ink"]
        m.box("body", col, (sw, 0.26, 0.05), center=(-W / 2 + sw * (k + 0.5), H - 0.17, 0))
    m.box("neon", PAL["magenta"], (W - 0.1, 0.06, 0.06), center=(0, H - 0.36, 0))  # neon strip
    if lod == 0:
        m.box("body", PAL["white"], (W - 0.2, 0.12, 0.04), center=(0, 0.5, 0))  # lower cross board
        for sx in (-1, 1):
            m.cylinder("neon", PAL["red"], 0.05, 0.06, seg=10, y0=H - 0.04, M=mat_T(sx * (W / 2 - 0.15), 0, 0))  # warning lamps
    meta = {"physics": {"type": "dynamic_knockable", "massKg": 18.0, "knockImpulse": 9.0, "respawnSec": 20, "audioCue": "land_heavy",
                        "policeLinked": True, "policeHeatOnKnock": 1},
            "grindSplines": [{"name": "barricade_top", "kind": "ledge", "points": [[-W / 2, H, 0.0], [W / 2, H, 0.0]], "radius": 0.0,
                              "contactOffsetY": 0.0, "length": W, "snapRadius": 1.35, "grindSpeed": 14.0, "closed": False, "interpolation": "linear"}],
            "colliders": [{"type": "box", "colliderType": "Dynamic", "center": [0.0, H / 2, 0.0], "size": [W, H, 0.55], "yaw": 0.0},
                          {"type": "capsuleChain", "colliderType": "GrindRail", "spline": "barricade_top", "radius": 0.03}]}
    return m, PAL["magenta"], meta


def b_ac_unit(lod):
    m = Model(); seg = 20 if lod == 0 else 8
    W, H, D = 1.6, 1.0, 1.2
    for sx in (-1, 1):  # roof skid rails
        m.box("body", PAL["slate_dark"], (0.12, 0.1, D + 0.1), center=(sx * (W / 2 - 0.15), 0.05, 0))
    m.prism("body", PAL["steel"], octagon(W / 2, D / 2, 0.06), 0.1, 0.1 + H, top_scale=0.97)  # housing (bevelled)
    top = 0.1 + H
    m.cylinder("body", PAL["slate_dark"], 0.42, 0.04, seg=seg, y0=top)  # fan shroud
    m.cylinder("body", PAL["ink"], 0.36, 0.01, seg=seg, y0=top + 0.04)  # fan well
    nb = 5 if lod == 0 else 3
    for k in range(nb):  # fan blades (strong silhouette from above)
        m.box("body", PAL["steel_light"], (0.3, 0.015, 0.1), M=chain(mat_T(0, top + 0.06, 0), mat_R("y", 360 * k / nb + 15), mat_T(0.17, 0, 0), mat_R("x", 18)))
    m.cylinder("body", PAL["steel_light"], 0.06, 0.03, seg=max(6, seg // 2), y0=top + 0.05)  # hub
    if lod == 0:
        m.torus("body", PAL["slate_dark"], 0.39, 0.012, seg=seg, sides=4, M=mat_T(0, top + 0.08, 0))  # grille ring
        for k in range(6):  # front (-Z) vent louvres
            m.box("body", PAL["slate_dark"], (W - 0.3, 0.04, 0.04), center=(0, 0.3 + k * 0.11, -D / 2 - 0.01))
        for sz in (-0.25, 0.25):  # side refrigerant pipes (+X)
            m.cylinder("body", PAL["rust"], 0.035, 0.5, seg=8, M=chain(mat_T(W / 2, 0.45, sz), mat_R("z", -90)))
    m.box("neon", PAL["cyan"], (W - 0.3, 0.04, 0.02), center=(0, 0.1 + H - 0.08, -D / 2 - 0.006))  # status strip
    m.box("neon", PAL["lime"], (0.06, 0.06, 0.02), center=(W / 2 - 0.2, 0.2, -D / 2 - 0.006))  # LED
    meta = {"skate": {"grindableEdges": True, "ledgeHeightM": round(top, 3)},
            "ambient": {"audioCue": "steam_vent", "loopEmitter": True, "radiusM": 8.0},
            "grindSplines": [{"name": "ac_front_edge", "kind": "ledge", "points": [[-W / 2 + 0.06, top, -D / 2], [W / 2 - 0.06, top, -D / 2]], "radius": 0.0,
                              "contactOffsetY": 0.0, "length": W - 0.12, "snapRadius": 1.35, "grindSpeed": 14.0, "closed": False, "interpolation": "linear"}],
            "colliders": [{"type": "box", "colliderType": "Static", "center": [0.0, (0.1 + H) / 2, 0.0], "size": [W, 0.1 + H, D], "yaw": 0.0},
                          {"type": "capsuleChain", "colliderType": "GrindRail", "spline": "ac_front_edge", "radius": 0.03}]}
    return m, PAL["cyan"], meta


def b_antenna(lod):
    m = Model(); seg = 10 if lod == 0 else 5
    m.prism("body", PAL["tar"], octagon(0.8, 0.8, 0.15), 0.0, 0.15, top_scale=0.93)  # ballast slab
    masts = [(-0.35, 0.2, 4.0, 0.05), (0.45, -0.3, 2.4, 0.04)]
    for x, z, h, r in masts:
        m.cylinder("body", PAL["steel"], r * 1.6, 0.12, seg=6, y0=0.15, M=mat_T(x, 0, z))  # mast foot
        m.cylinder("body", PAL["steel_light"], r, h - 0.15, seg=seg, r_top=r * 0.6, y0=0.15, M=mat_T(x, 0, z))
        m.cylinder("neon", PAL["red"], r * 1.8, 0.1, seg=seg, y0=h, M=mat_T(x, 0, z))  # beacon
        n_bars = 3 if lod == 0 else 1
        for k in range(n_bars):  # cross-bar dipoles
            y = h * (0.55 + 0.13 * k); bw = 0.7 - 0.15 * k
            m.box("body", PAL["steel"], (bw, 0.025, 0.025), center=(x, y, z))
            if lod == 0:
                m.box("body", PAL["steel"], (0.025, 0.025, bw * 0.6), center=(x, y + 0.05, z))
    # satellite dish on bracket, facing -Z and tilted up 25 deg
    dm = chain(mat_T(0.35, 1.05, 0.35), mat_R("x", -(90 - 25)))
    m.box("body", PAL["slate_dark"], (0.08, 0.9, 0.08), center=(0.35, 0.6, 0.45))
    dish_seg = 18 if lod == 0 else 8
    m.lathe("body", PAL["white"], [(0, -0.02), (0.18, 0.0), (0.32, 0.06), (0.4, 0.14), (0.4, 0.16), (0.0, 0.05)], dish_seg, M=dm)
    m.cylinder("body", PAL["ink"], 0.015, 0.35, seg=5, y0=0.05, M=dm)  # feed arm
    m.cylinder("neon", PAL["magenta"], 0.04, 0.05, seg=seg, y0=0.38, M=dm)  # LNB glow
    if lod == 0:
        for x, z, h, r in masts[:1]:  # guy struts
            for a in (30, 150, 270):
                ax, az = math.cos(math.radians(a)) * 0.6, math.sin(math.radians(a)) * 0.6
                top_ = np.array([x, h * 0.6, z]); bot = np.array([x + ax, 0.15, z + az])
                dvec = top_ - bot; length = float(np.linalg.norm(dvec)); dn = dvec / length
                yaw = math.degrees(math.atan2(dn[0], dn[2])); pitch = math.degrees(math.acos(dn[1]))
                m.cylinder("body", PAL["ink"], 0.008, length, seg=4, M=chain(mat_T(*bot), mat_R("y", yaw), mat_R("x", pitch)))
    meta = {"skyline": {"silhouetteRole": "rooftop_skyline_accent", "beaconBlinkHz": 0.7, "beaconColor": PAL["red"]},
            "colliders": [{"type": "box", "colliderType": "Static", "center": [0.0, 0.075, 0.0], "size": [1.6, 0.15, 1.6], "yaw": 0.0},
                          {"type": "box", "colliderType": "Static", "center": [-0.35, 2.0, 0.2], "size": [0.2, 4.0, 0.2], "yaw": 0.0}]}
    return m, PAL["red"], meta


PROPS = [
    # id, title, category, budget class, districts, instancing group, lod1 switch distance, builder
    ("spray_can_pickup", "Graffiti spray-can pickup (cyan, hover halo pad)", "pickup", "street_prop", ["downtown", "harbor", "industrial", "rooftops", "nightmarket"], "inst_props_pickups", 25, lambda l: b_spray_can(l)),
    ("spray_can_pickup_magenta", "Graffiti spray-can pickup (magenta variant)", "pickup", "street_prop", ["downtown", "harbor", "industrial", "rooftops", "nightmarket"], "inst_props_pickups", 25, lambda l: b_spray_can(l, "magenta", "cyan", "magenta", "magenta")),
    ("spray_can_pickup_gold", "Graffiti spray-can pickup (gold full-refill rare)", "pickup", "street_prop", ["downtown", "harbor", "industrial", "rooftops", "nightmarket"], "inst_props_pickups", 25, lambda l: b_spray_can(l, "gold", "ink", "yellow", "gold")),
    ("boost_pad", "Neon chevron boost pad (2 x 3 m, launches along -Z)", "gameplay_pad", "street_prop", ["downtown", "harbor", "industrial", "rooftops"], "inst_props_pads", 35, b_boost_pad),
    ("jump_pad", "Kicker jump pad (2 x 2.4 m, 0.6 m lip toward -Z)", "gameplay_pad", "rail_ramp", ["downtown", "harbor", "industrial", "rooftops"], "inst_props_pads", 35, b_jump_pad),
    ("rail_cap_entry", "Grind-rail entry cap / spark stanchion (0.55 m rail)", "rail_cap", "rail_ramp", ["downtown", "harbor", "industrial", "rooftops"], "inst_props_railcaps", 30, lambda l: b_rail_cap(l, "entry")),
    ("rail_cap_exit", "Grind-rail exit cap with spark deflectors (0.55 m rail)", "rail_cap", "rail_ramp", ["downtown", "harbor", "industrial", "rooftops"], "inst_props_railcaps", 30, lambda l: b_rail_cap(l, "exit")),
    ("street_cone", "Cyber traffic cone (hazard orange + neon bands)", "street_furniture", "street_prop", ["downtown", "harbor", "industrial"], "inst_props_street", 25, b_cone),
    ("rooftop_antenna_cluster", "Rooftop antenna mast + dish cluster (skyline accent)", "rooftop", "street_prop", ["rooftops", "industrial"], "inst_props_rooftop", 60, b_antenna),
]

# Dedup audit (Pod 3 Environment & Prop Modeler, Dec 11 2026): these old IDs duplicate models/environment kit assets and are no longer built.
DEDUPLICATED_TO_ENVIRONMENT = {
    "street_barricade": {"replacedBy": "prop_jersey_barrier", "lods": {"0": "environment/glb/prop_jersey_barrier.glb", "1": "environment/glb/prop_jersey_barrier_lod1.glb"},
                         "reason": "hazard-striped street barricade; env 3 m hazard jersey barrier covers the role (grindable top, instancing_group static_props)"},
    "rooftop_ac_unit": {"replacedBy": "prop_vent_unit", "lods": {"0": "environment/glb/prop_vent_unit.glb", "1": "environment/glb/prop_vent_unit_lod1.glb"},
                        "reason": "rooftop HVAC box with vent fan; env rooftop/alley HVAC vent unit covers the role"},
}

BUDGETS = {"street_prop": {"lod0_max": 2000, "lod1_max": 400}, "rail_ramp": {"lod0_max": 1500, "lod1_max": 600}}


# ----------------------------------------------------------------------------- GLB writer
def uv_for(P, N):
    """Box-projected world-metre UVs (1 UV = 1 m) like models/environment."""
    P = np.asarray(P); N = np.abs(np.asarray(N))
    ax = N.argmax(1)
    u = np.where(ax == 0, P[:, 2], P[:, 0]); v = np.where(ax == 1, P[:, 2], P[:, 1])
    return np.c_[u, v]


def write_glb(path, name, model, neon_hex, extras_node):
    bin_ = bytearray(); views, accessors, prims, materials = [], [], [], []

    def add_view(data, target):
        while len(bin_) % 4: bin_.append(0)
        off = len(bin_); bin_.extend(data)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(views) - 1

    def add_acc(arr, ctype, typ, target, minmax=False):
        arr = np.ascontiguousarray(arr)
        v = add_view(arr.tobytes(), target)
        a = {"bufferView": v, "componentType": ctype, "count": int(arr.shape[0]), "type": typ}
        if minmax:
            a["min"] = [float(x) for x in arr.min(0)]; a["max"] = [float(x) for x in arr.max(0)]  # exact float32 bounds (Khronos)
        accessors.append(a); return len(accessors) - 1

    mat_defs = {
        "body": {"name": "props_body_vcol", "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "metallicFactor": 0.15, "roughnessFactor": 0.62},
                 "extras": {"cyberskateHook": "cyberskate.mat.props_body_vcol", "celShaded": True, "inkOutline": PAL["ink"], "vertexColors": True}},
        "neon": {"name": "props_neon", "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.35},
                 "emissiveFactor": lin(neon_hex), "extensions": {"KHR_materials_emissive_strength": {"emissiveStrength": 2.5}},
                 "extras": {"cyberskateHook": "cyberskate.mat.props_neon", "celShaded": True, "inkOutline": False, "bloom": True, "vertexColors": True}},
    }
    for key in ("body", "neon"):
        part = model.parts[key]
        if not part.i: continue
        P = np.array(part.p, np.float32); N = np.array(part.n, np.float32)
        C = np.c_[np.array(part.c, np.float32), np.ones(len(P), np.float32)]
        UV = uv_for(P, N).astype(np.float32)
        I = np.array(part.i, np.uint16 if len(P) < 65536 else np.uint32)
        materials.append(mat_defs[key])
        prims.append({"attributes": {"POSITION": add_acc(P, 5126, "VEC3", 34962, True), "NORMAL": add_acc(N, 5126, "VEC3", 34962),
                                     "COLOR_0": add_acc(C, 5126, "VEC4", 34962), "TEXCOORD_0": add_acc(UV, 5126, "VEC2", 34962)},
                      "indices": add_acc(I.reshape(-1, 1)[:, 0], 5123 if I.dtype == np.uint16 else 5125, "SCALAR", 34963),
                      "material": len(materials) - 1, "mode": 4})
    gl = {
        "asset": {"version": "2.0", "generator": "CyberSkate " + GENERATOR, "extras": {"units": "meters", "upAxis": "Y", "forward": "-Z", "pivot": "base-center"}},
        "extensionsUsed": ["KHR_materials_emissive_strength"],
        "scene": 0, "scenes": [{"name": name, "nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0, "extras": {"cyberskate": extras_node}}],
        "meshes": [{"name": name, "primitives": prims}],
        "materials": materials, "accessors": accessors, "bufferViews": views,
        "buffers": [{"byteLength": len(bin_)}],
    }
    while len(bin_) % 4: bin_.append(0)
    gl["buffers"][0]["byteLength"] = len(bin_)
    js = json.dumps(gl, separators=(",", ":"), sort_keys=False).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_)
    out = struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(bin_), b"BIN\x00") + bytes(bin_)
    with open(path, "wb") as f:
        f.write(out)
    return len(out)


def verify_glb(path):
    """Structural glTF 2.0 check: header, chunks, JSON, accessor bounds, pivot."""
    d = open(path, "rb").read(); errs = []
    magic, ver, length = struct.unpack("<4sII", d[:12])
    if magic != b"glTF": errs.append("bad magic")
    if ver != 2: errs.append("version != 2")
    if length != len(d): errs.append("length mismatch")
    jl, jt = struct.unpack("<I4s", d[12:20])
    if jt != b"JSON": errs.append("first chunk not JSON")
    gl = json.loads(d[20:20 + jl])
    bl, bt = struct.unpack("<I4s", d[20 + jl:28 + jl])
    if bt != b"BIN\x00": errs.append("second chunk not BIN")
    if bl != gl["buffers"][0]["byteLength"]: errs.append("BIN length mismatch")
    mn = np.full(3, np.inf); mx = np.full(3, -np.inf); tris = verts = 0
    for pr in gl["meshes"][0]["primitives"]:
        a = gl["accessors"][pr["attributes"]["POSITION"]]
        mn = np.minimum(mn, a["min"]); mx = np.maximum(mx, a["max"]); verts += a["count"]
        tris += gl["accessors"][pr["indices"]]["count"] // 3
        for v in gl["bufferViews"]:
            if v["byteOffset"] + v["byteLength"] > bl: errs.append("bufferView out of range")
    if abs(mn[1]) > 1e-4: errs.append(f"minY={mn[1]:.5f} != 0")
    if abs(mn[0] + mx[0]) > 2e-3 or abs(mn[2] + mx[2]) > 2e-3: errs.append("bbox not centred on X/Z")
    if tris <= 0 or verts <= 0: errs.append("empty mesh")
    return {"ok": not errs, "errors": errs, "triangles": int(tris), "vertices": int(verts),
            "bbox": {"min": [round(float(x), 4) for x in mn], "max": [round(float(x), 4) for x in mx],
                     "size": [round(float(x), 4) for x in (mx - mn)]}, "materials": len(gl["materials"])}


def shift_meta(meta, off):
    """Apply the recenter offset to all positional metadata."""
    o = np.asarray(off)
    def sh(p): return [round(float(v), 4) for v in (np.asarray(p) + o)]
    for c in meta.get("colliders", []):
        if "center" in c: c["center"] = sh(c["center"])
    for g in meta.get("grindSplines", []):
        g["points"] = [sh(p) for p in g["points"]]
    for r in meta.get("rampSurfaces", []):
        for s in r["samples"]: s["p"] = sh(s["p"])
    if "railCap" in meta: meta["railCap"]["connectorPoint"] = sh(meta["railCap"]["connectorPoint"])
    return meta


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", default=os.path.dirname(os.path.abspath(__file__)))
    args = ap.parse_args()
    out = args.out; gdir = os.path.join(out, "glb"); os.makedirs(gdir, exist_ok=True)
    assets, ok_all, violations = [], True, []
    for pid, title, cat, bclass, districts, group, lod1_dist, builder in PROPS:
        lods, meta0, mats = [], None, None
        for lod in (0, 1):
            model, neon, meta = builder(lod)
            off = model.recenter()
            meta = shift_meta(meta, off)
            if lod == 0: meta0 = meta
            fname = f"{pid}.glb" if lod == 0 else f"{pid}_lod1.glb"
            node_extras = dict(meta, assetId=pid, lod=lod, category=cat, districts=districts, district=districts[0] if len(districts) == 1 else "shared",
                               instancingGroup=group, gpuInstancing=True)
            nbytes = write_glb(os.path.join(gdir, fname), f"{pid}_LOD{lod}", model, neon, node_extras)
            v = verify_glb(os.path.join(gdir, fname))
            ok_all &= v["ok"]
            lods.append({"level": lod, "path": f"props/glb/{fname}", "tri_count": v["triangles"], "vertices": v["vertices"],
                         "switch_distance_m": 0 if lod == 0 else lod1_dist, "bytes": nbytes, "bbox": v["bbox"],
                         "role": "hero" if lod == 0 else "reduced", "validation": {"ok": v["ok"], "errors": v["errors"]}})
            mats = v["materials"]
        b = BUDGETS[bclass]
        within = lods[0]["tri_count"] <= b["lod0_max"] and lods[1]["tri_count"] <= b["lod1_max"]
        if not within: violations.append(pid)
        bb = lods[0]["bbox"]
        assets.append({
            "id": pid, "pod": "pod3-props-unique", "owner": "Audio Director (Assets Pod) - Pod 3 overflow; deduped by 3D Environment & Prop Modeler", "type": "prop",
            "district": "shared" if len(districts) > 1 else districts[0], "districts": districts, "category": cat, "title": title,
            "path": lods[0]["path"], "glb": lods[0]["path"], "tri_count": lods[0]["tri_count"], "vertices": lods[0]["vertices"],
            "lod_levels": [{k: l[k] for k in ("level", "path", "tri_count", "switch_distance_m", "bytes", "role")} for l in lods],
            "instancing_group": group, "gpu_instancing": {"enabled": True, "materialCount": mats, "glbMaterials": ["props_body_vcol", "props_neon"][:mats],
                                                          "sharedGeometry": True, "atlas": False, "vertexColors": True},
            "material_count": mats, "materials": ["props_body_vcol", "props_neon"][:mats],
            "bbox": bb, "bbox_size_m": bb["size"],
            "pivot": {"convention": "base-center", "minY": bb["min"][1], "centerX": round((bb["min"][0] + bb["max"][0]) / 2, 4),
                      "centerZ": round((bb["min"][2] + bb["max"][2]) / 2, 4), "verified": lods[0]["validation"]["ok"] and lods[1]["validation"]["ok"]},
            "snap_grid_m": 0.5 if cat in ("pickup", "rail_cap") else 1,
            "budget": {"class": bclass, **b, "within": within},
            "three_builder": f"props/CyberSkateProps.js#{pid}",
            "gameplay": {k: v for k, v in meta0.items() if k not in ("colliders", "grindSplines", "rampSurfaces")},
            "grindSplines": meta0.get("grindSplines", []), "rampSurfaces": meta0.get("rampSurfaces", []),
            "colliders": meta0.get("colliders", []),
            "validation": {"ok": all(l["validation"]["ok"] for l in lods), "errors": [e for l in lods for e in l["validation"]["errors"]]},
        })
        print(f"  {pid:26s} LOD0 {lods[0]['tri_count']:5d} tris  LOD1 {lods[1]['tri_count']:4d} tris  size {bb['size']}  {'OK' if assets[-1]['validation']['ok'] else 'FAIL'}")
    manifest = {
        "schema": "cyberskate.props.manifest/1",
        "fragmentOf": "models/model_manifest.json (merge assets[] - paths are relative to models/)",
        "generator": GENERATOR, "pod": "Pod 3 - 3D Models (overflow by Audio Director, Assets Pod)",
        "spec": "docs/VISION_AND_SPECS.md v1.4 (JSRF/BRC north star) section 2D",
        "root": "models/",
        "conventions": {"units": "meters (1 unit = 1 m)", "upAxis": "+Y", "forward": "-Z", "handedness": "right-handed (glTF / Three.js)",
                        "pivot": "base centre: bbox min Y = 0, bbox centred on X and Z",
                        "lodNaming": "<id>.glb = LOD0, <id>_lod1.glb = LOD1 (matches models/environment)",
                        "materials": "max 2 per prop: props_body_vcol (COLOR_0 palette) + props_neon (emissive, KHR_materials_emissive_strength)",
                        "celShading": "flat facets / hard band edges; ink outline #07090F inverted hull 4.5-7% applied at runtime",
                        "gameplayMetadata": "embedded in each GLB node extras.cyberskate (GLTFLoader -> object.userData.cyberskate)",
                        "uv0": "box-projected world-metre UVs (1.0 UV = 1 m)"},
        "palette": PAL,
        "three": {"module": "props/CyberSkateProps.js", "global": "window.CyberSkateProps"},
        "summary": {"assets": len(assets), "glbFiles": 2 * len(assets), "triangles_lod0": sum(a["tri_count"] for a in assets),
                    "triangles_lod1": sum(a["lod_levels"][1]["tri_count"] for a in assets), "allValid": bool(ok_all), "budgetViolations": violations},
        "deduplicated_to_environment": DEDUPLICATED_TO_ENVIRONMENT,
        "assets": assets,
    }
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    print(f"props: {len(assets)} assets, {2 * len(assets)} GLBs, allValid={ok_all}, budgetViolations={violations}")
    return 0 if ok_all and not violations else 1


if __name__ == "__main__":
    raise SystemExit(main())
